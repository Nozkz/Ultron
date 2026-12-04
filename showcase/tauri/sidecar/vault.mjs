// ULTRON Memory Vault: one SQLite file (node:sqlite, built into Node) with FTS5 keyword search.
// Facts are bi-temporal: when a fact with the same `key` changes, the old row is closed (valid_to, superseded_by)
// instead of deleted, so the vault knows what WAS true and what IS true. Forget deletes for real.
// Every row carries provenance: source (turn id, file, URL), who stated it (user / inferred / imported), confidence.
// Secrets are never stored: text that looks like a key, password or card number is refused.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export const KINDS = ['semantic', 'episodic', 'procedural', 'preference', 'project', 'research'];
export const STATED_BY = ['user', 'inferred', 'imported'];

const SECRET = [
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/, // API keys
  /\bAKIA[0-9A-Z]{16}\b/, // AWS
  /\bgh[pousr]_[A-Za-z0-9]{20,}/, // GitHub tokens
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:\d[ -]?){13,19}\b/, // card-like numbers
  /\bpass(?:word|wd|code)\s*[:=]\s*\S+/i,
];
export const looksSecret = (t) => SECRET.some((r) => r.test(String(t ?? '')));

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  key TEXT,
  content TEXT NOT NULL,
  project TEXT,
  source TEXT,
  stated_by TEXT NOT NULL DEFAULT 'user',
  confidence REAL NOT NULL DEFAULT 1,
  importance REAL NOT NULL DEFAULT 0.5,
  pinned INTEGER NOT NULL DEFAULT 0,
  valid_from INTEGER NOT NULL,
  valid_to INTEGER,
  recorded_at INTEGER NOT NULL,
  superseded_by TEXT
);
CREATE INDEX IF NOT EXISTS memories_key ON memories(key, valid_to);
CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(content, key, project, content='memories', content_rowid='rowid');
CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
  INSERT INTO memories_fts(rowid, content, key, project) VALUES (new.rowid, new.content, new.key, new.project);
END;
CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
  INSERT INTO memories_fts(memories_fts, rowid, content, key, project) VALUES ('delete', old.rowid, old.content, old.key, old.project);
END;
CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
  INSERT INTO memories_fts(memories_fts, rowid, content, key, project) VALUES ('delete', old.rowid, old.content, old.key, old.project);
  INSERT INTO memories_fts(rowid, content, key, project) VALUES (new.rowid, new.content, new.key, new.project);
END;
CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  claim TEXT NOT NULL,
  url TEXT NOT NULL,
  publisher TEXT,
  published TEXT,
  retrieved INTEGER NOT NULL,
  quote TEXT,
  confidence REAL NOT NULL DEFAULT 0.6,
  stance TEXT NOT NULL DEFAULT 'supports',
  review_by INTEGER
);
CREATE INDEX IF NOT EXISTS claims_topic ON claims(topic);
CREATE VIRTUAL TABLE IF NOT EXISTS claims_fts USING fts5(claim, topic, publisher, content='claims', content_rowid='rowid');
CREATE TRIGGER IF NOT EXISTS claims_ai AFTER INSERT ON claims BEGIN
  INSERT INTO claims_fts(rowid, claim, topic, publisher) VALUES (new.rowid, new.claim, new.topic, new.publisher);
END;
CREATE TRIGGER IF NOT EXISTS claims_ad AFTER DELETE ON claims BEGIN
  INSERT INTO claims_fts(claims_fts, rowid, claim, topic, publisher) VALUES ('delete', old.rowid, old.claim, old.topic, old.publisher);
END;
CREATE TABLE IF NOT EXISTS audit (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  detail TEXT,
  prev TEXT NOT NULL,
  hash TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'the audit log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'the audit log is append-only'); END;
CREATE TABLE IF NOT EXISTS projects (
  name TEXT PRIMARY KEY,
  path TEXT,
  goal TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  opened INTEGER
);
CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY,
  module TEXT NOT NULL,
  kind TEXT NOT NULL,
  data TEXT NOT NULL,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS records_mk ON records(module, kind, created);
CREATE TABLE IF NOT EXISTS outcomes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  request TEXT,
  model TEXT,
  ms INTEGER,
  tools_ok INTEGER NOT NULL DEFAULT 0,
  tools_failed INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  error TEXT,
  feedback INTEGER
);
CREATE INDEX IF NOT EXISTS outcomes_at ON outcomes(at);
CREATE TABLE IF NOT EXISTS relations (
  from_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  PRIMARY KEY (from_id, to_id, type)
);
`;

const newId = () => `m_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
const normKey = (k) => (k ? String(k).trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 120) : null);
// FTS5 query from free text: each word quoted, OR'd, so punctuation never breaks the query.
export const ftsQuery = (q) => String(q ?? '').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)?.slice(0, 16).map((w) => `"${w}"`).join(' OR ') ?? '';

export function openVault(file) {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const now = () => Date.now();

  const get = (id) => db.prepare('SELECT * FROM memories WHERE id = ?').get(id) ?? null;
  const currentByKey = (key) => db.prepare('SELECT * FROM memories WHERE key = ? AND valid_to IS NULL').get(key) ?? null;

  /** Save a memory. Same key as a current fact → the old one is closed and points to the new one. */
  function remember({ content, kind = 'semantic', key = null, project = null, source = null, statedBy = 'user', confidence, importance = 0.5, pinned = false, at } = {}) {
    const text = String(content ?? '').trim();
    if (text.length < 2) throw new Error('Nothing to remember.');
    if (text.length > 2000) throw new Error('Too long for one memory (2000 characters at most).');
    if (looksSecret(text)) throw new Error('That looks like a password, key or card number. The vault never stores secrets.');
    if (!KINDS.includes(kind)) throw new Error(`kind must be one of ${KINDS.join(', ')}.`);
    if (!STATED_BY.includes(statedBy)) throw new Error(`statedBy must be one of ${STATED_BY.join(', ')}.`);
    const k = normKey(key), t = at ?? now();
    // Inferences start below stated facts and are never promoted without the user.
    const conf = confidence ?? (statedBy === 'user' ? 1 : statedBy === 'imported' ? 0.8 : 0.5);
    const old = k ? currentByKey(k) : null;
    if (old && old.content === text) return { memory: old, superseded: null, unchanged: true };
    const id = newId();
    db.exec('BEGIN');
    try {
      db.prepare(`INSERT INTO memories (id, kind, key, content, project, source, stated_by, confidence, importance, pinned, valid_from, recorded_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, kind, k, text, project, source, statedBy, conf, importance, pinned ? 1 : 0, t, now());
      if (old) db.prepare('UPDATE memories SET valid_to = ?, superseded_by = ? WHERE id = ?').run(t, id, old.id);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { memory: get(id), superseded: old ? get(old.id) : null, unchanged: false };
  }

  /** Delete a memory and its whole history (every version with the same key). Returns what was removed. */
  function forget(id) {
    const m = get(id);
    if (!m) return [];
    const rows = m.key ? db.prepare('SELECT * FROM memories WHERE key = ?').all(m.key) : [m];
    const del = db.prepare('DELETE FROM memories WHERE id = ?');
    db.exec('BEGIN');
    try { for (const r of rows) del.run(r.id); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    return rows;
  }

  /** Hybrid ranking: FTS5 bm25 + recency + importance + confidence + pin + current-project boost. */
  function search(query, { limit = 8, project = null, history = false, kind = null } = {}) {
    const q = ftsQuery(query);
    const where = [history ? '1' : 'm.valid_to IS NULL', kind ? 'm.kind = ?' : '1'].join(' AND ');
    const args = kind ? [kind] : [];
    const rows = q
      ? db.prepare(`SELECT m.*, bm25(memories_fts) AS rank FROM memories_fts JOIN memories m ON m.rowid = memories_fts.rowid
          WHERE memories_fts MATCH ? AND ${where} ORDER BY rank LIMIT 200`).all(q, ...args)
      : db.prepare(`SELECT m.*, 0 AS rank FROM memories m WHERE ${where} ORDER BY m.recorded_at DESC LIMIT 200`).all(...args);
    const t = now(), DAY = 86_400_000;
    const scored = rows.map((r) => {
      const text = q ? Math.min(1, -r.rank / 5) : 0; // bm25 is negative; smaller = better
      const recency = Math.exp(-(t - r.valid_from) / (90 * DAY));
      const score = 0.55 * text + 0.15 * recency + 0.15 * r.importance + 0.1 * r.confidence + (r.pinned ? 0.2 : 0)
        + (project && r.project === project ? 0.15 : 0) - (r.valid_to ? 0.3 : 0);
      return { ...r, rank: undefined, score: +score.toFixed(4) };
    });
    return scored.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  /** Every version of a key, oldest first: what was true when. */
  const history = (key) => db.prepare('SELECT * FROM memories WHERE key = ? ORDER BY valid_from').all(normKey(key));
  const current = ({ limit = 50 } = {}) => db.prepare('SELECT * FROM memories WHERE valid_to IS NULL ORDER BY pinned DESC, importance DESC, recorded_at DESC LIMIT ?').all(limit);
  function relate(fromId, toId, type) {
    if (!get(fromId) || !get(toId)) throw new Error('Both memories must exist.');
    db.prepare('INSERT OR IGNORE INTO relations (from_id, to_id, type) VALUES (?, ?, ?)').run(fromId, toId, String(type).slice(0, 40));
  }
  /** One hop through the relation graph, both directions. */
  const related = (id) => db.prepare(`SELECT m.*, r.type FROM relations r JOIN memories m ON m.id = CASE WHEN r.from_id = ? THEN r.to_id ELSE r.from_id END
    WHERE r.from_id = ? OR r.to_id = ?`).all(id, id, id);
  const exportAll = () => ({ version: 1, exported: new Date(now()).toISOString(), memories: db.prepare('SELECT * FROM memories ORDER BY recorded_at').all(), relations: db.prepare('SELECT * FROM relations').all(), claims: db.prepare('SELECT * FROM claims ORDER BY retrieved').all(), records: db.prepare('SELECT * FROM records ORDER BY created').all() });
  function importAll(data) {
    const ins = db.prepare(`INSERT OR IGNORE INTO memories (id, kind, key, content, project, source, stated_by, confidence, importance, pinned, valid_from, valid_to, recorded_at, superseded_by)
      VALUES (@id, @kind, @key, @content, @project, @source, @stated_by, @confidence, @importance, @pinned, @valid_from, @valid_to, @recorded_at, @superseded_by)`);
    let n = 0;
    db.exec('BEGIN');
    try {
      for (const m of data?.memories ?? []) { if (!looksSecret(m.content) && ins.run(m).changes) n++; }
      for (const r of data?.relations ?? []) db.prepare('INSERT OR IGNORE INTO relations VALUES (?, ?, ?)').run(r.from_id, r.to_id, r.type);
      const ic = db.prepare('INSERT OR IGNORE INTO claims (id, topic, claim, url, publisher, published, retrieved, quote, confidence, stance, review_by) VALUES (@id, @topic, @claim, @url, @publisher, @published, @retrieved, @quote, @confidence, @stance, @review_by)');
      for (const c of data?.claims ?? []) if (!looksSecret(c.claim)) ic.run(c);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return n;
  }

  // ---- research claims: one row per sourced finding; topics group them for cross-checking ----
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return null; } };
  function addClaim({ topic, claim, url, publisher = null, published = null, quote = null, confidence = 0.6, stance = 'supports', reviewDays = 30, at } = {}) {
    const t = String(topic ?? '').trim().toLowerCase().slice(0, 120), c = String(claim ?? '').trim().slice(0, 600);
    if (!t || c.length < 8) throw new Error('A claim needs a topic and a sentence.');
    if (!/^https?:\/\//i.test(String(url ?? '')) || !host(url)) throw new Error('A claim needs the source URL (http or https).');
    if (looksSecret(c) || looksSecret(quote)) throw new Error('That looks like a secret; not stored.');
    if (!['supports', 'contradicts', 'context'].includes(stance)) throw new Error('stance must be supports, contradicts or context.');
    const q = quote ? String(quote).split(/(?<=[.!?])\s/)[0].slice(0, 300) : null; // one sentence at most
    const dup = db.prepare('SELECT * FROM claims WHERE topic = ? AND url = ? AND claim = ?').get(t, url, c);
    if (dup) return { claim: dup, duplicate: true };
    const id = `c_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`, now0 = at ?? now();
    db.prepare('INSERT INTO claims (id, topic, claim, url, publisher, published, retrieved, quote, confidence, stance, review_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, t, c, url, publisher ?? host(url), published, now0, q, Math.max(0, Math.min(1, confidence)), stance, now0 + reviewDays * 86_400_000);
    return { claim: db.prepare('SELECT * FROM claims WHERE id = ?').get(id), duplicate: false };
  }
  const topicClaims = (topic) => db.prepare('SELECT * FROM claims WHERE topic = ? ORDER BY retrieved DESC').all(String(topic).trim().toLowerCase());
  function findClaims(query, { limit = 30 } = {}) {
    const q = ftsQuery(query); if (!q) return [];
    return db.prepare('SELECT c.* FROM claims_fts JOIN claims c ON c.rowid = claims_fts.rowid WHERE claims_fts MATCH ? ORDER BY bm25(claims_fts) LIMIT ?').all(q, limit);
  }
  /** A topic's evidence: independent sources (distinct hosts), contradictions, stale claims. */
  function topicEvidence(topic, { at = now() } = {}) {
    const rows = topicClaims(topic);
    const hosts = new Set(rows.filter((r) => r.stance === 'supports').map((r) => host(r.url)));
    return { topic: String(topic).trim().toLowerCase(), claims: rows, sources: hosts.size, singleSource: hosts.size < 2,
      contradictions: rows.filter((r) => r.stance === 'contradicts'), stale: rows.filter((r) => r.review_by && r.review_by < at) };
  }
  const claimTopics = ({ limit = 100 } = {}) => db.prepare("SELECT topic, COUNT(*) AS findings, COUNT(DISTINCT publisher) AS publishers, SUM(stance = 'contradicts') AS contradictions, MAX(retrieved) AS latest FROM claims GROUP BY topic ORDER BY latest DESC LIMIT ?").all(limit);
  const dueForReview = ({ at = now(), limit = 50 } = {}) => db.prepare('SELECT * FROM claims WHERE review_by < ? ORDER BY review_by LIMIT ?').all(at, limit);

  // ---- audit log: append-only (triggers refuse updates and deletes) and hash-chained, so a gap or an edit shows ----
  const auditHash = (prev, at, kind, name, detail) => createHash('sha256').update(`${prev}|${at}|${kind}|${name}|${detail ?? ''}`).digest('hex');
  function appendAudit({ kind, name, detail = null, at } = {}) {
    const k = String(kind ?? '').slice(0, 40), n = String(name ?? '').slice(0, 200), d = detail == null ? null : String(detail).slice(0, 500);
    if (!k || !n) throw new Error('An audit entry needs a kind and a name.');
    if (looksSecret(n) || looksSecret(d)) throw new Error('Audit entries never hold secrets.');
    const prev = db.prepare('SELECT hash FROM audit ORDER BY seq DESC LIMIT 1').get()?.hash ?? 'genesis', t = at ?? now();
    const hash = auditHash(prev, t, k, n, d);
    db.prepare('INSERT INTO audit (at, kind, name, detail, prev, hash) VALUES (?, ?, ?, ?, ?, ?)').run(t, k, n, d, prev, hash);
    return hash;
  }
  const auditRecent = ({ limit = 30, kind = null } = {}) => (kind ? db.prepare('SELECT * FROM audit WHERE kind = ? ORDER BY seq DESC LIMIT ?').all(kind, limit) : db.prepare('SELECT * FROM audit ORDER BY seq DESC LIMIT ?').all(limit));
  /** Walks the whole chain: → { ok, entries, brokenAt } */
  function verifyAudit() {
    let prev = 'genesis', n = 0;
    for (const r of db.prepare('SELECT * FROM audit ORDER BY seq').iterate()) {
      n++;
      if (r.prev !== prev || r.hash !== auditHash(r.prev, r.at, r.kind, r.name, r.detail)) return { ok: false, entries: n, brokenAt: r.seq };
      prev = r.hash;
    }
    return { ok: true, entries: n, brokenAt: null };
  }

  // ---- projects: one row per project; its decisions, tasks, issues and progress are memories tagged with it ----
  const projName = (n) => String(n ?? '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 80);
  function upsertProject({ name, path: p = undefined, goal = undefined, status = undefined } = {}) {
    const n = projName(name); if (!n) throw new Error('A project needs a name.');
    if (status !== undefined && !['active', 'paused', 'done'].includes(status)) throw new Error('status must be active, paused or done.');
    const t = now(), had = db.prepare('SELECT * FROM projects WHERE name = ?').get(n);
    if (!had) db.prepare('INSERT INTO projects (name, path, goal, status, created, updated) VALUES (?, ?, ?, ?, ?, ?)').run(n, p ?? null, goal ?? null, status ?? 'active', t, t);
    else db.prepare('UPDATE projects SET path = ?, goal = ?, status = ?, updated = ? WHERE name = ?').run(p === undefined ? had.path : p, goal === undefined ? had.goal : goal, status ?? had.status, t, n);
    return db.prepare('SELECT * FROM projects WHERE name = ?').get(n);
  }
  const getProject = (name) => db.prepare('SELECT * FROM projects WHERE name = ?').get(projName(name)) ?? null;
  const listProjects = ({ status = null } = {}) => (status ? db.prepare('SELECT * FROM projects WHERE status = ? ORDER BY updated DESC').all(status) : db.prepare('SELECT * FROM projects ORDER BY updated DESC').all());
  const NOTE_KINDS = ['decision', 'task', 'issue', 'progress', 'note'];
  function projectNote(name, { text, type = 'note', key = null, statedBy = 'user' } = {}) {
    const pr = getProject(name); if (!pr) throw new Error(`No project "${name}". Create it with project_set first.`);
    if (!NOTE_KINDS.includes(type)) throw new Error(`type must be one of ${NOTE_KINDS.join(', ')}.`);
    const r = remember({ content: String(text ?? ''), kind: 'project', project: pr.name, key: key ? `${pr.name}: ${key}` : null, source: `project ${type}`, statedBy, importance: type === 'decision' ? 0.8 : 0.6 });
    db.prepare('UPDATE projects SET updated = ? WHERE name = ?').run(now(), pr.name);
    return r;
  }
  /** Everything needed to pick a project back up: goal, path, and its latest decisions, tasks, issues and progress. */
  function projectBrief(name, { per = 5 } = {}) {
    const pr = getProject(name); if (!pr) return null;
    db.prepare('UPDATE projects SET opened = ? WHERE name = ?').run(now(), pr.name);
    const notes = db.prepare('SELECT * FROM memories WHERE project = ? AND valid_to IS NULL ORDER BY pinned DESC, recorded_at DESC LIMIT 80').all(pr.name);
    const by = {}; for (const k of NOTE_KINDS) by[k] = notes.filter((m) => (m.source ?? '') === `project ${k}`).slice(0, per);
    by.other = notes.filter((m) => !String(m.source ?? '').startsWith('project ')).slice(0, per);
    return { project: pr, notes: by };
  }
  /** Projects named in a piece of text (a window title, a request): by name or by the last folder of their path. */
  function projectsIn(text) {
    const t = String(text ?? '').toLowerCase(); if (!t) return [];
    return listProjects().filter((p) => (p.name.length >= 3 && t.includes(p.name)) || (p.path && (() => { const b = String(p.path).replace(/[\\/]+$/, '').split(/[\\/]/).pop()?.toLowerCase(); return b && b.length >= 3 && t.includes(b); })()));
  }

  // ---- module records: each domain module keeps its own typed rows (JSON) in its own scope ----
  const recRow = (r) => (r ? { ...r, data: JSON.parse(r.data) } : null);
  function recordAdd(module, kind, data) {
    const txt = JSON.stringify(data ?? {});
    if (looksSecret(txt)) throw new Error('That looks like a secret; not stored.');
    if (txt.length > 20_000) throw new Error('Record too large.');
    const id = `r_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`, t = now();
    db.prepare('INSERT INTO records (id, module, kind, data, created, updated) VALUES (?, ?, ?, ?, ?, ?)').run(id, module, kind, txt, t, t);
    return recRow(db.prepare('SELECT * FROM records WHERE id = ?').get(id));
  }
  function recordUpdate(module, id, patch) {
    const r = db.prepare('SELECT * FROM records WHERE id = ? AND module = ?').get(id, module); if (!r) return null;
    const data = { ...JSON.parse(r.data), ...patch }, txt = JSON.stringify(data);
    if (looksSecret(txt)) throw new Error('That looks like a secret; not stored.');
    db.prepare('UPDATE records SET data = ?, updated = ? WHERE id = ?').run(txt, now(), id);
    return recRow(db.prepare('SELECT * FROM records WHERE id = ?').get(id));
  }
  const recordList = (module, kind, { limit = 100 } = {}) => db.prepare('SELECT * FROM records WHERE module = ? AND kind = ? ORDER BY created DESC LIMIT ?').all(module, kind, limit).map(recRow);
  const recordRemove = (module, id) => db.prepare('DELETE FROM records WHERE id = ? AND module = ?').run(id, module).changes > 0;
  const setPinned = (id, on) => db.prepare('UPDATE memories SET pinned = ? WHERE id = ?').run(on ? 1 : 0, id).changes > 0;
  const stats = () => db.prepare('SELECT COUNT(*) AS total, SUM(valid_to IS NULL) AS current, SUM(valid_to IS NOT NULL) AS past FROM memories').get();
  /** Consistent copy of the whole vault to `file` (works while open). */
  const backup = (file) => { mkdirSync(path.dirname(file), { recursive: true }); db.exec(`VACUUM INTO '${String(file).replace(/'/g, "''")}'`); return file; };


  /** Every finished request leaves one row: the base for learning from what worked and what failed. */
  function recordOutcome({ request = '', model = null, ms = null, toolsOk = 0, toolsFailed = 0, status, error = null, at } = {}) {
    if (!['completed', 'failed', 'cancelled'].includes(status)) throw new Error('status must be completed, failed or cancelled.');
    const req = looksSecret(request) ? '[withheld: looked like a secret]' : String(request).slice(0, 500);
    const r = db.prepare('INSERT INTO outcomes (at, request, model, ms, tools_ok, tools_failed, status, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(at ?? now(), req, model, ms, toolsOk, toolsFailed, status, error ? String(error).slice(0, 300) : null);
    return Number(r.lastInsertRowid);
  }
  const rateOutcome = (id, good) => db.prepare('UPDATE outcomes SET feedback = ? WHERE id = ?').run(good ? 1 : -1, id).changes > 0;
  const outcomes = ({ limit = 20 } = {}) => db.prepare('SELECT * FROM outcomes ORDER BY at DESC, id DESC LIMIT ?').all(limit);
  /** Success rate and speed over a window (default 7 days), for the Command Center and the nightly review. */
  function outcomeStats({ since = now() - 7 * 86_400_000 } = {}) {
    const r = db.prepare(`SELECT COUNT(*) AS total, SUM(status = 'completed') AS completed, SUM(status = 'failed') AS failed,
      SUM(status = 'cancelled') AS cancelled, AVG(ms) AS avgMs, SUM(tools_failed) AS toolFailures, SUM(feedback = 1) AS liked, SUM(feedback = -1) AS disliked
      FROM outcomes WHERE at >= ?`).get(since);
    const done = (r.completed ?? 0) + (r.failed ?? 0);
    return { total: r.total, completed: r.completed ?? 0, failed: r.failed ?? 0, cancelled: r.cancelled ?? 0, successRate: done ? (r.completed ?? 0) / done : null,
      avgMs: r.avgMs == null ? null : Math.round(r.avgMs), toolFailures: r.toolFailures ?? 0, liked: r.liked ?? 0, disliked: r.disliked ?? 0 };
  }
  /** Removes every version stored under a key (used when a mirrored legacy fact is forgotten). */
  function forgetKey(key) {
    const k = normKey(key); if (!k) return 0;
    return db.prepare('DELETE FROM memories WHERE key = ?').run(k).changes;
  }
  /** One-time copy of the older facts file into the vault; safe to run again (keys make it idempotent). */
  function importLegacyFacts(facts = []) {
    let n = 0;
    for (const f of facts) {
      if (!f?.id || !f?.text || looksSecret(f.text)) continue;
      const r = remember({ content: f.text, kind: 'semantic', key: `fact:${f.id}`, source: 'legacy-memory', statedBy: 'imported', confidence: 0.85, at: f.createdAt });
      if (!r.unchanged) n++;
    }
    return n;
  }

  const raw = db; // for tests that try to tamper; never used by the app
  return { _db: raw, claimTopics, recordAdd, recordUpdate, recordList, recordRemove, upsertProject, getProject, listProjects, projectNote, projectBrief, projectsIn, appendAudit, auditRecent, verifyAudit, addClaim, topicClaims, findClaims, topicEvidence, dueForReview, setPinned, recordOutcome, rateOutcome, outcomes, outcomeStats, forgetKey, importLegacyFacts, remember, forget, search, history, current, relate, related, get, exportAll, importAll, stats, backup, close: () => db.close() };
}

/** One line per memory for the model's context, with provenance the user can see. */
export const vaultLine = (m) => `${m.id} [${m.kind}${m.stated_by !== 'user' ? `, ${m.stated_by}` : ''}${m.valid_to ? `, until ${new Date(m.valid_to).toISOString().slice(0, 10)}` : ''}] ${m.content}`;

/** The whole vault as Markdown, grouped by kind, current facts first, history marked. */
export function vaultMarkdown(dump) {
  const by = new Map();
  for (const m of dump.memories) { if (!by.has(m.kind)) by.set(m.kind, []); by.get(m.kind).push(m); }
  const day = (t) => (t ? new Date(t).toISOString().slice(0, 10) : '');
  const out = [`# ULTRON Memory Vault`, ``, `Exported ${dump.exported}. ${dump.memories.length} memories.`, ``];
  for (const [kind, rows] of [...by.entries()].sort()) {
    out.push(`## ${kind[0].toUpperCase()}${kind.slice(1)}`, '');
    for (const m of rows.sort((a, b) => (a.valid_to != null) - (b.valid_to != null) || b.recorded_at - a.recorded_at)) {
      out.push(`- ${m.valid_to ? '~~' : ''}${m.content}${m.valid_to ? '~~' : ''} — ${m.stated_by}, confidence ${m.confidence}, from ${day(m.valid_from)}${m.valid_to ? ` to ${day(m.valid_to)}` : ''}${m.source ? `, source ${m.source}` : ''}${m.pinned ? ', pinned' : ''}`);
    }
    out.push('');
  }
  return out.join('\n');
}

/** A cited report from a topic's evidence: numbered sources, single-source and contradiction warnings, review dates. */
export function evidenceReport(ev) {
  if (!ev.claims.length) return `No saved research on "${ev.topic}".`;
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  const srcs = [], idx = new Map();
  const ref = (r) => { if (!idx.has(r.url)) { srcs.push(r); idx.set(r.url, srcs.length); } return idx.get(r.url); };
  const lines = [`Research: ${ev.topic}`, ev.singleSource ? `Warning: only ${ev.sources} independent source${ev.sources === 1 ? '' : 's'} support this; treat as single-source.` : `${ev.sources} independent sources.`];
  for (const r of ev.claims.filter((c) => c.stance !== 'contradicts')) lines.push(`- ${r.claim} [${ref(r)}]${r.stance === 'context' ? ' (context)' : ''}`);
  if (ev.contradictions.length) { lines.push('Contradicting evidence:'); for (const r of ev.contradictions) lines.push(`- ${r.claim} [${ref(r)}]`); }
  if (ev.stale.length) lines.push(`${ev.stale.length} claim(s) are past their review date; re-check before relying on them.`);
  lines.push('Sources:');
  srcs.forEach((r, i) => lines.push(`[${i + 1}] ${r.publisher ?? ''} ${r.url}${r.published ? ` (published ${r.published})` : ''}, retrieved ${day(r.retrieved)}`));
  return lines.join('\n');
}

export function projectBriefText(b) {
  if (!b) return 'No such project.';
  const p = b.project, day = (t) => new Date(t).toISOString().slice(0, 10);
  const out = [`Project ${p.name} (${p.status})${p.path ? ` at ${p.path}` : ''}${p.goal ? ` — goal: ${p.goal}` : ''}; updated ${day(p.updated)}.`];
  const sec = (title, rows) => { if (rows.length) out.push(`${title}:\n${rows.map((m) => `- ${m.content} (${day(m.recorded_at)})`).join('\n')}`); };
  sec('Decisions', b.notes.decision); sec('Open tasks', b.notes.task); sec('Issues', b.notes.issue); sec('Progress', b.notes.progress); sec('Notes', [...b.notes.note, ...b.notes.other]);
  return out.join('\n');
}
