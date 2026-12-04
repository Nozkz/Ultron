// Memory Vault: remember, supersede (bi-temporal), forget, search ranking, secrets refused, relations,
// export/import, and persistence across reopen (scenarios A and B). Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openVault, looksSecret, ftsQuery, vaultLine } from '../vault.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ultron-vault-test-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const FILE = path.join(TMP, 'vault.db');

// A: remember, reopen, recall with provenance.
let v = openVault(FILE);
const a = v.remember({ content: 'Sir prefers dark mode in every app', kind: 'preference', key: 'ui theme', source: 'turn:1' });
assert.equal(a.memory.stated_by, 'user');
assert.equal(a.memory.confidence, 1);
v.close();
v = openVault(FILE);
let hits = v.search('which theme does he prefer dark');
assert.equal(hits[0].id, a.memory.id, 'recalled after reopen');
assert.equal(hits[0].source, 'turn:1');

// B: supersede keeps history; search returns only the current one by default.
const b = v.remember({ content: 'Sir prefers light mode now', kind: 'preference', key: 'UI  Theme', at: Date.now() + 1 });
assert.equal(b.superseded.id, a.memory.id);
assert.equal(b.superseded.superseded_by, b.memory.id);
assert.ok(b.superseded.valid_to);
hits = v.search('mode prefers');
assert.deepEqual(hits.map((h) => h.id), [b.memory.id]);
assert.equal(v.search('mode prefers', { history: true }).length, 2);
assert.deepEqual(v.history('ui theme').map((m) => m.id), [a.memory.id, b.memory.id]);
assert.equal(v.remember({ content: 'Sir prefers light mode now', key: 'ui theme', kind: 'preference' }).unchanged, true);

// Inferences start lower and say so.
const inf = v.remember({ content: 'Sir probably codes at night', statedBy: 'inferred' });
assert.equal(inf.memory.confidence, 0.5);
assert.match(vaultLine(inf.memory), /inferred/);

// Secrets are refused.
for (const s of ['my key is sk-ant-abcdefghijklmnopqrstu', 'card 4111 1111 1111 1111', 'password: hunter2', 'ghp_abcdefghijklmnopqrstuvwxyz12']) {
  assert.ok(looksSecret(s), s);
  assert.throws(() => v.remember({ content: s }), /never stores secrets/);
}
assert.ok(!looksSecret('the trading bot uses NQ futures'));
assert.throws(() => v.remember({ content: 'x', kind: 'semantic' }), /Nothing/);
assert.throws(() => v.remember({ content: 'fine text', kind: 'bogus' }), /kind/);

// Punctuation never breaks FTS.
assert.equal(ftsQuery('what\'s "NQ" (futures)?'), '"what" OR "nq" OR "futures"');
assert.doesNotThrow(() => v.search('AND OR NOT "*'));

// Project boost and relations.
const bot = v.remember({ content: 'Trading bot backtests on NQ futures', kind: 'project', project: 'trading-bot', key: 'bot instrument' });
const yt = v.remember({ content: 'YouTube channel makes What If videos about futures of humanity', kind: 'project', project: 'youtube' });
assert.equal(v.search('futures', { project: 'trading-bot' })[0].id, bot.memory.id);
v.relate(bot.memory.id, yt.memory.id, 'mentioned_with');
assert.equal(v.related(yt.memory.id)[0].id, bot.memory.id);

// Forget removes every version of the key.
assert.equal(v.forget(b.memory.id).length, 2);
assert.equal(v.history('ui theme').length, 0);
assert.equal(v.search('mode prefers', { history: true }).length, 0);
assert.deepEqual(v.forget('nope'), []);

// Export/import round trip and backup.
const dump = v.exportAll();
const bak = v.backup(path.join(TMP, 'backups', 'v.db'));
v.close();
const w = openVault(':memory:');
assert.equal(w.importAll(dump), dump.memories.length);
assert.equal(w.stats().total, dump.memories.length);
const restored = openVault(bak);
assert.equal(restored.stats().total, dump.memories.length);
restored.close(); w.close();

console.log('vault tests: passed');

// Outcomes (learning from results), legacy import, forgetKey.
{
  const o = openVault(':memory:');
  const id = o.recordOutcome({ request: 'open VS Code', model: 'm', ms: 1200, toolsOk: 2, status: 'completed' });
  o.recordOutcome({ request: 'read budget.xlsx', model: 'm', ms: 3000, toolsFailed: 1, status: 'failed', error: 'ENOENT' });
  o.recordOutcome({ request: 'card 4111 1111 1111 1111', status: 'cancelled' });
  assert.equal(o.outcomes()[0].request, '[withheld: looked like a secret]');
  assert.ok(o.rateOutcome(id, true));
  const st = o.outcomeStats();
  assert.deepEqual([st.total, st.completed, st.failed, st.cancelled, st.successRate, st.avgMs, st.liked], [3, 1, 1, 1, 0.5, 2100, 1]);
  assert.throws(() => o.recordOutcome({ status: 'weird' }), /status/);
  assert.equal(o.importLegacyFacts([{ id: 'f1', text: 'Has a cat called Miso', createdAt: 1 }, { id: 'f2', text: 'password: x1' }]), 1);
  assert.equal(o.importLegacyFacts([{ id: 'f1', text: 'Has a cat called Miso', createdAt: 1 }]), 0, 'idempotent');
  assert.equal(o.search('cat Miso')[0].stated_by, 'imported');
  assert.equal(o.forgetKey('fact:f1'), 1);
  assert.equal(o.search('cat Miso').length, 0);
  o.close();
  console.log('vault outcomes tests: passed');
}
