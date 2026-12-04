// ULTRON Memory Vault: one SQLite file (node:sqlite, built into Node) with FTS5 keyword search.
// Facts are bi-temporal: when a fact with the same `key` changes, the old row is closed (valid_to, superseded_by)
// instead of deleted, so the vault knows what WAS true and what IS true. Forget deletes for real.
// Every row carries provenance: source (turn id, file, URL), who stated it (user / inferred / imported), confidence.
// Secrets are never stored: text that looks like a key, password or card number is refused.
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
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
  const exportAll = () => ({ version: 1, exported: new Date(now()).toISOString(), memories: db.prepare('SELECT * FROM memories ORDER BY recorded_at').all(), relations: db.prepare('SELECT * FROM relations').all() });
  function importAll(data) {
    const ins = db.prepare(`INSERT OR IGNORE INTO memories (id, kind, key, content, project, source, stated_by, confidence, importance, pinned, valid_from, valid_to, recorded_at, superseded_by)
      VALUES (@id, @kind, @key, @content, @project, @source, @stated_by, @confidence, @importance, @pinned, @valid_from, @valid_to, @recorded_at, @superseded_by)`);
    let n = 0;
    db.exec('BEGIN');
    try {
      for (const m of data?.memories ?? []) { if (!looksSecret(m.content) && ins.run(m).changes) n++; }
      for (const r of data?.relations ?? []) db.prepare('INSERT OR IGNORE INTO relations VALUES (?, ?, ?)').run(r.from_id, r.to_id, r.type);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return n;
  }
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

  return { setPinned, recordOutcome, rateOutcome, outcomes, outcomeStats, forgetKey, importLegacyFacts, remember, forget, search, history, current, relate, related, get, exportAll, importAll, stats, backup, close: () => db.close() };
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
