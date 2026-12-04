import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { LEGION, byNo, findLegion } from '../legion.mjs';
import { checkResult, openNetwork } from '../network.mjs';
import { devPlan, pickModel, plan, reviewer, capsOf } from '../coordinator.mjs';

const tick = () => new Promise((r) => setTimeout(r, 5));
const until = async (f, n = 400) => { for (let i = 0; i < n; i++) { if (f()) return; await tick(); } throw new Error('timed out waiting'); };
const ok = (summary, extra = {}) => ({ status: 'done', summary, findings: [{ claim: `${summary} (finding)`, confidence: 0.8, refs: ['https://example.com'] }], references: ['https://example.com'], confidence: 0.8, tokens: 100, ...extra });
function net(run, opts = {}) { const db = new DatabaseSync(':memory:'); return { db, n: openNetwork(db, { run, ...opts }) }; }

test('all 100 agents register with ids 001-100 and every required field', () => {
  assert.equal(LEGION.length, 100);
  LEGION.forEach((a, i) => {
    assert.equal(a.no, String(i + 1).padStart(3, '0'));
    for (const k of ['name', 'division', 'description', 'mission', 'responsibilities', 'expertise', 'taskTypes', 'models', 'tools', 'memory', 'triggers', 'outputSchema', 'timeoutMs', 'retry', 'metrics', 'enabled']) assert.ok(a[k] != null && a[k] !== '', `${a.no} ${k}`);
  });
  assert.equal(byNo(1).id, 'executive-intelligence');
  assert.equal(findLegion('017').no, '017');
});

test('agents receive tasks, return structured results, and dependencies run in order', async () => {
  const order = [];
  const { n } = net(async (a, t, ctx) => { order.push(a.id); if (a.id === 'code-reviewer') assert.equal(ctx.inputs.length, 1); return ok(`${a.id} did ${t.title}`); });
  const obj = n.submit('build a script', [{ agent: 'code-builder', title: 'build' }, { agent: 'code-reviewer', title: 'check', deps: [0] }]);
  await until(() => n.objective(obj).status === 'done');
  assert.deepEqual(order, ['code-builder', 'code-reviewer']);
  const r = n.objective(obj).result; assert.equal(r.parts.length, 2); assert.equal(r.parts[1].status, 'done');
  assert.ok(n.messages({ objective: obj }).some((m) => m.type === 'result' && m.sender === findLegion('code-reviewer').no));
});

test('independent assignments run in parallel, up to the cap; file locks serialise conflicting edits', async () => {
  let now = 0, peak = 0, sameFile = 0, holding = false;
  const { n } = net(async (a, t) => { now++; peak = Math.max(peak, now); if (t.files.includes('a.js')) { if (holding) sameFile++; holding = true; } await tick(); await tick(); if (t.files.includes('a.js')) holding = false; now--; return ok('ok'); }, { limits: { running: 2 } });
  const obj = n.submit('x', [{ agent: 'web-scout' }, { agent: 'news-desk' }, { agent: 'code-builder', files: ['a.js'] }, { agent: 'bug-hunter', files: ['a.js'] }]);
  await until(() => n.objective(obj).status === 'done');
  assert.equal(peak, 2); assert.equal(sameFile, 0);
});

test('failures retry per policy, then fail; dependents are blocked', async () => {
  let calls = 0;
  const { n } = net(async () => { calls++; throw new Error('tool crashed'); });
  const obj = n.submit('x', [{ agent: 'web-scout' }, { agent: 'fact-checker', deps: [0] }]);
  await until(() => ['failed', 'done'].includes(n.objective(obj).status), 2000);
  const [a, b] = n.tasksOf(obj);
  assert.equal(calls, 2); assert.equal(a.status, 'failed'); assert.equal(b.status, 'blocked');
  assert.equal(n.metrics('web-scout').retries, 1);
});

test('malformed results are rejected by the output schema', () => {
  assert.throws(() => checkResult({ status: 'great', summary: 'x' }));
  assert.throws(() => checkResult({ status: 'done', summary: '' }));
  assert.throws(() => checkResult({ status: 'done', summary: 'x', confidence: 3 }));
  assert.equal(checkResult(ok('fine')).findings.length, 1);
});

test('cancel stops running work safely; timeouts end hung agents', async () => {
  let aborted = false;
  const { n } = net((a, t, ctx) => new Promise((_, rej) => ctx.signal.addEventListener('abort', () => { aborted = true; rej(new Error('stopped')); })));
  const obj = n.submit('x', [{ agent: 'web-scout' }]);
  await until(() => n.tasksOf(obj)[0].status === 'running');
  n.cancel({ objective: obj });
  await until(() => aborted);
  assert.equal(n.tasksOf(obj)[0].status, 'cancelled'); assert.equal(n.objective(obj).status, 'cancelled');
  const slow = LEGION.map((a) => ({ ...a, timeoutMs: 20, retry: { max: 0 } }));
  const { n: n2 } = net((a, t, ctx) => new Promise((_, rej) => ctx.signal.addEventListener('abort', () => rej(new Error('x')))), { registry: slow });
  const o2 = n2.submit('x', [{ agent: 'web-scout' }]);
  await until(() => n2.tasksOf(o2)[0].status === 'failed');
  assert.match(n2.tasksOf(o2)[0].error, /timed out/);
});

test('interrupted tasks resume after a restart; memory and history persist', async () => {
  const db = new DatabaseSync(':memory:');
  const n1 = openNetwork(db, { run: () => new Promise(() => {}) });
  const obj = n1.submit('x', [{ agent: 'web-scout' }]);
  await until(() => n1.tasksOf(obj)[0].status === 'running');
  n1.remember({ kind: 'decision', content: 'Use paper trading only', author: '001' });
  n1.shutdown();
  assert.equal(n1.tasksOf(obj)[0].status, 'interrupted');
  const n2 = openNetwork(db, { run: async () => ok('resumed') });
  n2.tick();
  await until(() => n2.objective(obj).status === 'done');
  assert.equal(n2.recall(findLegion('web-scout'), 'paper trading decision')[0].content, 'Use paper trading only');
});

test('messages are structured and capped; unverified knowledge stays unverified until a check passes', async () => {
  const { n } = net(async () => ok('x'), { limits: { messagesPerTask: 2 } });
  const obj = n.submit('x', [{ agent: 'web-scout' }]);
  await until(() => n.objective(obj).status === 'done');
  const t = n.tasksOf(obj)[0];
  assert.throws(() => n.message({ objective: obj, task: t.id, sender: '011', recipient: '001', type: 'finding' }), /limit/);
  assert.throws(() => n.message({ sender: '011', recipient: '001', type: 'gossip' }), /type/);
  assert.equal(n.state().memory.verified, 0);
});

test('the coordinator picks the smallest effective team with a check, and re-works a failed check once', async () => {
  const p = plan('there is a bug: the app crashes when I open settings');
  assert.ok(p.assignments.length >= 2 && p.assignments.length <= 4);
  assert.equal(p.assignments[0].agent, 'bug-hunter');
  assert.equal(p.assignments.at(-1).agent, 'code-reviewer');
  assert.ok(plan('backtest my NQ strategy').assignments.some((a) => a.agent === 'risk-manager'));
  let checks = 0, promoted = 0;
  const { n } = net(async (a) => { if (a.id === 'code-reviewer') return ++checks === 1 ? { status: 'failed', summary: 'null pointer on line 4', findings: [{ claim: 'crash on empty config' }] } : ok('clean', { confidence: 0.9 }); return ok(`${a.id} fixed it`); });
  n.onReview(reviewer(n, { promote: () => promoted++ }));
  const obj = n.submit('fix crash', p.assignments);
  await until(() => n.objective(obj).status !== 'running', 2000);
  assert.equal(checks, 2); assert.equal(promoted, 1);
  assert.ok(n.tasksOf(obj).some((t) => t.title.startsWith('Rework')));
});

test('the development workflow runs all eight stages and stops for the user', async () => {
  const d = devPlan('voice wake word');
  assert.deepEqual(d.assignments.map((a) => a.agent), ['capability-discovery', 'web-scout', 'software-architect', 'code-builder', 'test-writer', 'security-auditor', 'self-improvement', 'final-auditor']);
  const { n } = net(async (a) => ok(a.id));
  const obj = n.submit('dev', d.assignments, { kind: 'develop' });
  await until(() => n.tasksOf(obj).at(-1).status === 'awaiting_approval');
  assert.equal(n.objective(obj).status, 'running');
  n.approve(n.tasksOf(obj).at(-1).id);
  await until(() => n.objective(obj).status === 'done');
});

test('unauthorised tools are blocked, disabled agents get no work, the dashboard state is real', async () => {
  const { n } = net(async () => ok('x'));
  assert.equal(n.authorize('web-scout', 'web_search'), true);
  assert.equal(n.authorize('web-scout', 'run_command'), false);
  assert.equal(n.authorize('editor', 'write_file'), false);
  n.setEnabled('news-desk', false);
  assert.equal(n.authorize('news-desk', 'web_search'), false);
  const obj = n.submit('x', [{ agent: 'news-desk' }]);
  await until(() => n.objective(obj).status !== 'running');
  assert.match(n.tasksOf(obj)[0].error, /disabled/);
  const s = n.state();
  assert.equal(s.agents.length, 100); assert.equal(s.agents.find((a) => a.id === 'news-desk').status, 'disabled');
  assert.equal(s.agents.filter((a) => a.status === 'working').length, 0);
});

test('model routing matches capability, skips unavailable models and respects budget', () => {
  const builder = findLegion('code-builder');
  const c = [{ spec: 'anthropic:haiku', caps: capsOf('claude-haiku-5-5'), ok: true }, { spec: 'anthropic:opus', caps: capsOf('claude-opus-5-5'), ok: false }, { spec: 'anthropic:sonnet', caps: capsOf('claude-sonnet-5-5'), ok: true }];
  const r = pickModel(builder, c);
  assert.equal(r.model.spec, 'anthropic:sonnet'); assert.ok(r.fallbacks.some((f) => /unavailable/.test(f)));
  assert.equal(pickModel(builder, [{ spec: 'x', caps: ['code'], ok: true, costPer1k: 10 }], { budgetLeft: 1, need: 5000 }).model, null);
  assert.ok(capsOf('llama3', 'local').includes('local'));
});
