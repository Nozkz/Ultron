// The agent network's execution engine. It keeps objectives, tasks, messages, working memory and feedback in SQLite (the
// vault's database file), runs ready tasks through an injected `run(agent, task, ctx)`, and enforces the rules:
// dependencies, a concurrency cap, file locks, timeouts, retries, cancellation, message and follow-up limits, resource
// and budget gates. Interrupted work (app closed mid-task) is put back in the queue on the next start.
// Nothing here calls a model: `run` does (sidekick.mjs wires it to background agents). Tested in test/network.test.mjs.
import { LEGION, findLegion } from './legion.mjs';

export const STATUSES = ['queued', 'running', 'done', 'failed', 'cancelled', 'blocked', 'awaiting_approval', 'interrupted'];
export const MSG_TYPES = ['assignment', 'request_info', 'finding', 'review_request', 'blocker', 'result', 'note'];
export const LIMITS = { running: 3, messagesPerObjective: 200, messagesPerTask: 20, followUps: 6, tasksPerObjective: 16, tokensPerObjective: 400_000 };
const DONE = new Set(['done', 'failed', 'cancelled', 'blocked']);
const J = (v, d) => { try { return v == null ? d : JSON.parse(v); } catch { return d; } };
const clip = (s, n) => String(s ?? '').slice(0, n);

/** Check a result against the output schema; returns a clean result (unknown fields dropped) or throws. */
export function checkResult(r) {
  if (!r || typeof r !== 'object') throw new Error('result is not an object');
  if (!['done', 'failed', 'blocked'].includes(r.status)) throw new Error(`result status "${r.status}" is not done, failed or blocked`);
  if (!String(r.summary ?? '').trim()) throw new Error('result summary is empty');
  const conf = r.confidence == null ? null : Number(r.confidence);
  if (conf != null && !(conf >= 0 && conf <= 1)) throw new Error('confidence must be 0..1');
  const findings = (Array.isArray(r.findings) ? r.findings : []).slice(0, 20).map((f) => ({ claim: clip(f?.claim, 600), confidence: f?.confidence == null ? null : Math.max(0, Math.min(1, Number(f.confidence))), refs: (Array.isArray(f?.refs) ? f.refs : []).slice(0, 8).map((x) => clip(x, 500)) })).filter((f) => f.claim);
  return { status: r.status, summary: clip(r.summary, 400), findings, references: (Array.isArray(r.references) ? r.references : []).slice(0, 20).map((x) => clip(x, 500)), confidence: conf,
    files: (Array.isArray(r.files) ? r.files : []).slice(0, 20).map((x) => clip(x, 500)), next: r.next ? clip(r.next, 300) : null, tokens: Number(r.tokens) || 0, toolErrors: Number(r.toolErrors) || 0, model: r.model ? clip(r.model, 120) : null };
}

export function openNetwork(db, { registry = LEGION, run, now = () => Date.now(), limits = {}, resources = () => ({ ok: true }), budget = () => ({ ok: true }), log = () => {}, onChange = () => {}, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const L = { ...LIMITS, ...limits };
  db.exec(`
    CREATE TABLE IF NOT EXISTS net_objectives (id INTEGER PRIMARY KEY, text TEXT NOT NULL, kind TEXT, status TEXT NOT NULL, intent TEXT, result TEXT, followups INTEGER DEFAULT 0, created INTEGER, updated INTEGER);
    CREATE TABLE IF NOT EXISTS net_tasks (id INTEGER PRIMARY KEY, objective INTEGER NOT NULL, agent TEXT NOT NULL, title TEXT, brief TEXT, deps TEXT, files TEXT, gate INTEGER DEFAULT 0,
      status TEXT NOT NULL, attempts INTEGER DEFAULT 0, created INTEGER, started INTEGER, ended INTEGER, result TEXT, error TEXT, tokens INTEGER DEFAULT 0, model TEXT, ms INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS net_tasks_obj ON net_tasks(objective);
    CREATE TABLE IF NOT EXISTS net_messages (id INTEGER PRIMARY KEY, objective INTEGER, task INTEGER, sender TEXT, recipient TEXT, type TEXT, context TEXT, findings TEXT, refs TEXT, confidence REAL, action TEXT, at INTEGER);
    CREATE TABLE IF NOT EXISTS net_memory (id INTEGER PRIMARY KEY, scope TEXT NOT NULL, kind TEXT NOT NULL, content TEXT NOT NULL, refs TEXT, author TEXT NOT NULL, objective INTEGER, task INTEGER, verified INTEGER DEFAULT 0, verified_by TEXT, at INTEGER);
    CREATE TABLE IF NOT EXISTS net_feedback (id INTEGER PRIMARY KEY, task INTEGER NOT NULL, rating INTEGER NOT NULL, note TEXT, at INTEGER);
    CREATE TABLE IF NOT EXISTS net_agents (no TEXT PRIMARY KEY, enabled INTEGER NOT NULL);
  `);
  const q = (sql) => db.prepare(sql);
  const agentOf = (key) => registry.find((a) => a.no === key || a.id === key) ?? findLegion(key);
  const disabled = new Set(q('SELECT no FROM net_agents WHERE enabled = 0').all().map((r) => r.no));
  const enabledAgent = (a) => a && a.enabled !== false && !disabled.has(a.no);
  const live = new Map(); // task id → { abort, timer }
  let paused = false, stopped = false;

  const row2task = (r) => r && { ...r, deps: J(r.deps, []), files: J(r.files, []), result: J(r.result, null), gate: !!r.gate };
  const task = (id) => row2task(q('SELECT * FROM net_tasks WHERE id = ?').get(id));
  const tasksOf = (obj) => q('SELECT * FROM net_tasks WHERE objective = ? ORDER BY id').all(obj).map(row2task);
  const objective = (id) => { const o = q('SELECT * FROM net_objectives WHERE id = ?').get(id); return o && { ...o, intent: J(o.intent, null), result: J(o.result, null) }; };
  const setTask = (id, f) => { const keys = Object.keys(f); q(`UPDATE net_tasks SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => (typeof f[k] === 'object' && f[k] !== null ? JSON.stringify(f[k]) : f[k])), id); };
  const setObj = (id, f) => { const keys = Object.keys(f); q(`UPDATE net_objectives SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated = ? WHERE id = ?`).run(...keys.map((k) => (typeof f[k] === 'object' && f[k] !== null ? JSON.stringify(f[k]) : f[k])), now(), id); };

  // ---- messages: structured, capped so agents can't talk forever ----
  function message({ objective: obj = null, task: tid = null, sender, recipient, type, context = '', findings = [], refs = [], confidence = null, action = '' }) {
    if (!MSG_TYPES.includes(type)) throw new Error(`message type must be one of ${MSG_TYPES.join(', ')}`);
    if (obj != null && q('SELECT COUNT(*) n FROM net_messages WHERE objective = ?').get(obj).n >= L.messagesPerObjective) throw new Error('message limit for this objective reached');
    if (tid != null && q('SELECT COUNT(*) n FROM net_messages WHERE task = ?').get(tid).n >= L.messagesPerTask) throw new Error('message limit for this task reached');
    return Number(q('INSERT INTO net_messages (objective, task, sender, recipient, type, context, findings, refs, confidence, action, at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(obj, tid, clip(sender, 60), clip(recipient, 60), type, clip(context, 2000), JSON.stringify(findings), JSON.stringify(refs), confidence, clip(action, 300), now()).lastInsertRowid);
  }
  const messages = (where = {}) => q(`SELECT * FROM net_messages ${where.objective != null ? 'WHERE objective = ?' : where.task != null ? 'WHERE task = ?' : ''} ORDER BY id DESC LIMIT ?`)
    .all(...[where.objective ?? where.task].filter((v) => v != null), where.limit ?? 50).map((m) => ({ ...m, findings: J(m.findings, []), refs: J(m.refs, []) }));

  // ---- working + shared memory, with provenance; unverified entries stay unverified until a reviewer confirms ----
  function remember({ scope = 'shared', kind, content, refs = [], author, objective: obj = null, task: tid = null }) {
    if (!['discovery', 'decision', 'failure', 'procedure', 'reference', 'history'].includes(kind)) throw new Error('unknown memory kind');
    return Number(q('INSERT INTO net_memory (scope, kind, content, refs, author, objective, task, verified, at) VALUES (?,?,?,?,?,?,?,0,?)').run(scope, kind, clip(content, 2000), JSON.stringify(refs), author, obj, tid, now()).lastInsertRowid);
  }
  function recall(agent, text, limit = agent?.memory?.recallLimit ?? 8) {
    const words = [...new Set(String(text ?? '').toLowerCase().match(/[a-z0-9]{4,}/g) ?? [])].slice(0, 12);
    const rows = q('SELECT * FROM net_memory WHERE scope IN (?, ?) ORDER BY verified DESC, id DESC LIMIT 400').all('shared', `agent:${agent.id}`);
    return rows.map((r) => ({ ...r, refs: J(r.refs, []), score: words.reduce((s, w) => s + (r.content.toLowerCase().includes(w) ? 1 : 0), 0) + (r.verified ? 0.5 : 0) + (r.scope !== 'shared' ? 0.3 : 0) }))
      .filter((r) => r.score >= 1).sort((a, b) => b.score - a.score || b.id - a.id).slice(0, limit);
  }
  const verifyMemory = (obj, by) => q('UPDATE net_memory SET verified = 1, verified_by = ? WHERE objective = ? AND kind = ? AND verified = 0').run(by, obj, 'discovery').changes;

  // ---- objectives and tasks ----
  function submit(text, plan, { kind = 'task', intent = null } = {}) {
    if (!Array.isArray(plan) || !plan.length) throw new Error('a plan needs at least one assignment');
    if (plan.length > L.tasksPerObjective) throw new Error(`at most ${L.tasksPerObjective} assignments per objective`);
    const t0 = now(), obj = Number(q('INSERT INTO net_objectives (text, kind, status, intent, created, updated) VALUES (?,?,?,?,?,?)').run(clip(text, 4000), kind, 'running', JSON.stringify(intent), t0, t0).lastInsertRowid);
    const ids = [];
    plan.forEach((p, i) => {
      const a = agentOf(p.agent); if (!a) throw new Error(`no agent "${p.agent}"`);
      const deps = (p.deps ?? []).map((d) => { if (!(d >= 0 && d < i)) throw new Error(`assignment ${i} depends on ${d}, which is not an earlier assignment`); return ids[d]; });
      ids.push(Number(q('INSERT INTO net_tasks (objective, agent, title, brief, deps, files, gate, status, created) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(obj, a.no, clip(p.title ?? a.label, 120), clip(p.brief ?? text, 8000), JSON.stringify(deps), JSON.stringify(p.files ?? []), p.gate ? 1 : 0, 'queued', t0).lastInsertRowid));
      message({ objective: obj, task: ids[i], sender: '001', recipient: a.no, type: 'assignment', context: clip(p.brief ?? text, 600), action: p.title ?? 'do the assignment' });
    });
    onChange(); tick();
    return obj;
  }
  /** Add one more assignment to a running objective (the coordinator's follow-ups); capped per objective. */
  function addTask(obj, p) {
    const o = objective(obj); if (!o || DONE.has(o.status)) throw new Error('objective is not running');
    if (o.followups >= L.followUps) throw new Error('follow-up limit reached for this objective');
    if (tasksOf(obj).length >= L.tasksPerObjective) throw new Error('task limit reached for this objective');
    const a = agentOf(p.agent); if (!a) throw new Error(`no agent "${p.agent}"`);
    const id = Number(q('INSERT INTO net_tasks (objective, agent, title, brief, deps, files, gate, status, created) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(obj, a.no, clip(p.title ?? a.label, 120), clip(p.brief, 8000), JSON.stringify(p.deps ?? []), JSON.stringify(p.files ?? []), p.gate ? 1 : 0, 'queued', now()).lastInsertRowid);
    setObj(obj, { followups: o.followups + 1 });
    message({ objective: obj, task: id, sender: '001', recipient: a.no, type: 'assignment', context: clip(p.brief, 600), action: p.title ?? 'follow-up' });
    onChange(); tick();
    return id;
  }

  const lockedFiles = () => new Set(q("SELECT files FROM net_tasks WHERE status = 'running'").all().flatMap((r) => J(r.files, [])));
  function ready(t, locks) {
    if (t.status !== 'queued') return false;
    const deps = t.deps.map(task);
    if (deps.some((d) => !d || d.status !== 'done')) return false;
    return !t.files.some((f) => locks.has(f));
  }

  /** Start whatever can run now. Returns the ids started. */
  function tick() {
    if (paused || stopped || !run) return [];
    const started = [];
    // blocked: a dependency failed, was cancelled or blocked
    for (const t of q("SELECT * FROM net_tasks WHERE status = 'queued'").all().map(row2task)) {
      if (t.deps.map(task).some((d) => d && ['failed', 'cancelled', 'blocked'].includes(d.status))) { setTask(t.id, { status: 'blocked', error: 'a task it depends on did not finish', ended: now() }); settle(t.objective); }
    }
    const res = resources(); if (!res.ok) { log('net_wait', { why: res.why }); return []; }
    for (const t of q("SELECT * FROM net_tasks WHERE status = 'queued' ORDER BY id").all().map(row2task)) {
      if (live.size >= L.running) break;
      const a = agentOf(t.agent);
      if (!enabledAgent(a)) { setTask(t.id, { status: 'blocked', error: `${a?.label ?? t.agent} is disabled`, ended: now() }); settle(t.objective); continue; }
      if (!ready(t, lockedFiles())) continue;
      const spent = q('SELECT COALESCE(SUM(tokens),0) n FROM net_tasks WHERE objective = ?').get(t.objective).n;
      if (spent >= L.tokensPerObjective) { setTask(t.id, { status: 'blocked', error: 'token budget for this objective is used up', ended: now() }); settle(t.objective); continue; }
      const b = budget(); if (!b.ok) { log('net_wait', { why: b.why }); break; }
      begin(t, a); started.push(t.id);
    }
    if (started.length) onChange();
    return started;
  }

  function begin(t, a) {
    const attempt = t.attempts + 1, ac = new AbortController();
    setTask(t.id, { status: 'running', attempts: attempt, started: now(), error: null });
    const ctx = {
      signal: ac.signal, attempt, objective: objective(t.objective),
      memory: recall(a, `${t.title} ${t.brief}`),
      inputs: t.deps.map(task).map((d) => ({ agent: d.agent, title: d.title, result: d.result })), // what earlier agents found
      messages: messages({ task: t.id, limit: 10 }),
      say: (m) => message({ ...m, objective: t.objective, task: t.id, sender: a.no }),
    };
    const timer = setTimer(() => { ac.abort(new Error('timed out')); }, a.timeoutMs ?? 15 * 60_000);
    live.set(t.id, { ac, timer });
    const t0 = now();
    Promise.resolve().then(() => run(a, task(t.id), ctx)).then(checkResult).then(
      (r) => end(t.id, a, r, null, now() - t0),
      (e) => end(t.id, a, null, ac.signal.aborted ? (ac.signal.reason?.message ?? 'stopped') : String(e?.message ?? e), now() - t0),
    );
  }

  function end(id, a, r, err, ms) {
    const l = live.get(id); if (l) { clearTimer(l.timer); live.delete(id); }
    const t = task(id); if (!t || t.status !== 'running') { tick(); return; } // cancelled or shut down meanwhile
    if (r && r.status !== 'failed') {
      const status = r.status === 'blocked' ? 'blocked' : t.gate ? 'awaiting_approval' : 'done';
      setTask(id, { status, result: r, ended: now(), tokens: t.tokens + r.tokens, model: r.model, ms: t.ms + ms, error: r.status === 'blocked' ? r.next ?? r.summary : null });
      message({ objective: t.objective, task: id, sender: a.no, recipient: '001', type: r.status === 'blocked' ? 'blocker' : 'result', context: r.summary, findings: r.findings, refs: r.references, confidence: r.confidence, action: r.next ?? '' });
      for (const f of r.findings) remember({ kind: 'discovery', content: f.claim, refs: f.refs, author: a.no, objective: t.objective, task: id });
      remember({ scope: `agent:${a.id}`, kind: 'history', content: `${t.title}: ${r.summary}`, author: a.no, objective: t.objective, task: id });
    } else {
      const why = err ?? r?.summary ?? 'failed', retry = a.retry ?? { max: 0 };
      remember({ scope: `agent:${a.id}`, kind: 'failure', content: `${t.title}: ${why}`, author: a.no, objective: t.objective, task: id });
      // A crash or timeout is retried; a returned 'failed' is the agent's verdict and stands.
      if (!r && t.attempts <= retry.max && !/stopped|cancel/i.test(why)) {
        setTask(id, { status: 'queued', error: `attempt ${t.attempts} failed: ${why}`, ms: t.ms + ms });
        log('net_retry', { task: id, why });
        const timer = setTimer(() => tick(), retry.backoffMs ?? 0); void timer;
        onChange(); settle(t.objective); return;
      }
      setTask(id, { status: 'failed', error: clip(why, 500), ended: now(), ms: t.ms + ms, result: r });
      message({ objective: t.objective, task: id, sender: a.no, recipient: '001', type: 'blocker', context: clip(why, 500) });
    }
    onChange(); settle(t.objective); tick();
  }

  // When every task of an objective has ended, the objective ends; the coordinator hook can add follow-ups first.
  let review = null;
  function settle(obj) {
    const o = objective(obj); if (!o || DONE.has(o.status)) return;
    const ts = tasksOf(obj);
    if (ts.some((t) => !DONE.has(t.status))) return;
    if (review) { const added = review(o, ts); if (added) return; }
    const failed = ts.filter((t) => t.status !== 'done');
    setObj(obj, { status: failed.length ? (failed.length === ts.length ? 'failed' : 'done') : 'done', result: aggregate(ts) });
    onChange();
  }
  const aggregate = (ts) => ({ parts: ts.map((t) => ({ agent: t.agent, title: t.title, status: t.status, summary: t.result?.summary ?? t.error ?? '', confidence: t.result?.confidence ?? null })), references: [...new Set(ts.flatMap((t) => t.result?.references ?? []))].slice(0, 30) });

  function cancel({ objective: obj = null, task: tid = null }) {
    const ids = tid != null ? [tid] : tasksOf(obj).map((t) => t.id);
    let n = 0;
    for (const id of ids) {
      const t = task(id); if (!t || DONE.has(t.status)) continue;
      const l = live.get(id); if (l) { l.ac.abort(new Error('cancelled')); clearTimer(l.timer); live.delete(id); }
      setTask(id, { status: 'cancelled', ended: now(), error: 'cancelled' }); n++;
    }
    if (obj != null) setObj(obj, { status: 'cancelled' }); else if (tid != null) settle(task(tid).objective);
    onChange(); tick();
    return n;
  }
  function approve(tid, yes = true) {
    const t = task(tid); if (!t || t.status !== 'awaiting_approval') throw new Error('that task is not waiting for approval');
    setTask(tid, { status: yes ? 'done' : 'cancelled', error: yes ? null : 'declined by the user' });
    onChange(); settle(t.objective); tick();
  }
  function feedback(tid, rating, note = '') {
    if (![-1, 1].includes(rating)) throw new Error('rating is 1 (good) or -1 (bad)');
    if (!task(tid)) throw new Error('no such task');
    q('INSERT INTO net_feedback (task, rating, note, at) VALUES (?,?,?,?)').run(tid, rating, clip(note, 500), now());
  }
  function setEnabled(key, on) {
    const a = agentOf(key); if (!a) throw new Error(`no agent "${key}"`);
    q('INSERT INTO net_agents (no, enabled) VALUES (?, ?) ON CONFLICT(no) DO UPDATE SET enabled = excluded.enabled').run(a.no, on ? 1 : 0);
    if (on) disabled.delete(a.no); else disabled.add(a.no);
    onChange();
  }

  // ---- metrics from real task rows (nothing estimated) ----
  function metrics(key = null) {
    const rows = q(`SELECT t.agent, t.status, t.attempts, t.ms, t.tokens, t.result, (SELECT COALESCE(SUM(rating),0) FROM net_feedback f WHERE f.task = t.id) fb,
      (SELECT COUNT(*) FROM net_memory m WHERE m.task = t.id AND m.verified = 1) ver FROM net_tasks t ${key ? 'WHERE t.agent = ?' : ''}`).all(...(key ? [agentOf(key).no] : []));
    const by = new Map();
    for (const r of rows) {
      const m = by.get(r.agent) ?? { assignments: 0, success: 0, failed: 0, ms: 0, ended: 0, retries: 0, tokens: 0, toolErrors: 0, feedback: 0, verified: 0 };
      m.assignments++; if (r.status === 'done') m.success++; if (r.status === 'failed') m.failed++;
      if (['done', 'failed'].includes(r.status)) { m.ms += r.ms; m.ended++; }
      m.retries += Math.max(0, r.attempts - 1); m.tokens += r.tokens; m.toolErrors += J(r.result, null)?.toolErrors ?? 0; m.feedback += r.fb; m.verified += r.ver ? 1 : 0;
      by.set(r.agent, m);
    }
    const out = Object.fromEntries([...by].map(([k, m]) => [k, { ...m, avgMs: m.ended ? Math.round(m.ms / m.ended) : null, successRate: m.ended ? m.success / m.ended : null }]));
    return key ? out[agentOf(key).no] ?? null : out;
  }

  /** Everything the dashboard shows, from the database and the live map. */
  function state() {
    const running = q("SELECT * FROM net_tasks WHERE status IN ('running','queued','awaiting_approval') ORDER BY id").all().map(row2task);
    const m = metrics();
    return {
      paused, limits: L, live: live.size,
      agents: registry.map((a) => {
        const mine = running.filter((t) => t.agent === a.no);
        return { no: a.no, id: a.id, name: a.label, division: a.division, description: a.description, enabled: enabledAgent(a), taskTypes: a.taskTypes, tools: a.tools, models: a.models,
          status: !enabledAgent(a) ? 'disabled' : mine.some((t) => t.status === 'running') ? 'working' : mine.some((t) => t.status === 'awaiting_approval') ? 'awaiting_approval' : mine.length ? 'queued' : 'idle',
          assignment: mine[0] ? { task: mine[0].id, title: mine[0].title, objective: mine[0].objective } : null, metrics: m[a.no] ?? null };
      }),
      objectives: q('SELECT * FROM net_objectives ORDER BY id DESC LIMIT 20').all().map((o) => ({ ...o, intent: J(o.intent, null), result: J(o.result, null), tasks: tasksOf(o.id).map((t) => ({ id: t.id, agent: t.agent, title: t.title, status: t.status, deps: t.deps, attempts: t.attempts, error: t.error, tokens: t.tokens, model: t.model, ms: t.ms, summary: t.result?.summary ?? null })) })),
      messages: messages({ limit: 40 }),
      errors: q("SELECT id, objective, agent, title, error, ended FROM net_tasks WHERE status IN ('failed','blocked') ORDER BY id DESC LIMIT 20").all(),
      usage: q('SELECT COALESCE(SUM(tokens),0) tokens, COUNT(*) tasks FROM net_tasks').get(),
      memory: q('SELECT COUNT(*) total, COALESCE(SUM(verified),0) verified FROM net_memory').get(),
    };
  }

  // ---- lifecycle ----
  function resumeInterrupted() {
    const n = q("UPDATE net_tasks SET status = 'queued', error = 'resumed after ULTRON restarted' WHERE status IN ('running','interrupted')").run().changes;
    if (n) log('net_resume', { tasks: n });
    return n;
  }
  function shutdown() {
    stopped = true;
    for (const [id, l] of live) { l.ac.abort(new Error('ULTRON closed')); clearTimer(l.timer); setTask(id, { status: 'interrupted', error: 'ULTRON closed; resumes on next start' }); }
    live.clear();
  }
  resumeInterrupted();

  return {
    submit, addTask, tick, cancel, approve, feedback, setEnabled, message, messages, remember, recall, verifyMemory, metrics, state, shutdown, resumeInterrupted,
    task, tasksOf, objective, agentOf,
    history: (key, limit = 30) => { const a = agentOf(key); return a ? q('SELECT id, objective, title, status, attempts, ms, tokens, error, ended FROM net_tasks WHERE agent = ? ORDER BY id DESC LIMIT ?').all(a.no, limit) : []; },
    pause() { paused = true; onChange(); }, resume() { paused = false; onChange(); tick(); }, get paused() { return paused; },
    onReview(fn) { review = fn; },
    authorize: (key, tool) => { const a = agentOf(key); return !!a && enabledAgent(a) && a.tools.includes(tool); },
  };
}
