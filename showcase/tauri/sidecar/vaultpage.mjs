// The Memory Vault page's requests, from the ULTRON window to the vault. Pure (vault and file writer passed in),
// so it is tested without the app. Every reply is the vault's real content; nothing is invented for display.
import path from 'node:path';
import { evidenceReport, KINDS, vaultMarkdown } from './vault.mjs';

const pick = (m) => ({ id: m.id, kind: m.kind, key: m.key, content: m.content, project: m.project, source: m.source, statedBy: m.stated_by,
  confidence: m.confidence, importance: m.importance, pinned: !!m.pinned, validFrom: m.valid_from, validTo: m.valid_to, recordedAt: m.recorded_at, score: m.score });

/** → { kind: 'vault', ... } to send back to the window, or null for a message that isn't for the vault. */
export async function vaultMessage(v, m, { exportDir, writeFile, now = Date.now } = {}) {
  if (!v) return { kind: 'vault', error: 'The Memory Vault is not available.' };
  const list = (q = '', o = {}) => {
    const kind = KINDS.includes(o.kind) ? o.kind : null;
    const items = q.trim() ? v.search(q, { limit: 60, history: !!o.history, kind }) : v.current({ limit: 200 }).filter((x) => !kind || x.kind === kind);
    return { kind: 'vault', q, filter: kind, history: !!o.history, items: items.map(pick), stats: v.stats() };
  };
  switch (m.type) {
    case 'vault_query': return list(String(m.q ?? '').slice(0, 300), m);
    case 'vault_history': return { kind: 'vault_history', key: m.key, items: v.history(String(m.key ?? '')).map(pick) };
    case 'vault_forget': { const gone = v.forget(String(m.id)); return { ...list(m.q ?? '', m), note: gone.length ? `Forgot ${gone.length} entr${gone.length > 1 ? 'ies' : 'y'}.` : 'Already gone.' }; }
    case 'vault_pin': { v.setPinned(String(m.id), !!m.pinned); return list(m.q ?? '', m); }
    case 'vault_remember': {
      try {
        const r = v.remember({ content: String(m.content ?? ''), kind: KINDS.includes(m.memKind) ? m.memKind : 'semantic', key: m.key || null, source: 'vault-page', statedBy: 'user' });
        return { ...list(m.q ?? '', m), note: r.unchanged ? 'Already in the vault.' : r.superseded ? 'Saved; the older version is kept as history.' : 'Saved.' };
      } catch (e) { return { ...list(m.q ?? '', m), note: e.message, bad: true }; }
    }
    case 'vault_export': {
      const dump = v.exportAll(), stamp = new Date(now()).toISOString().slice(0, 10);
      const json = path.join(exportDir, `ultron-vault-${stamp}.json`), md = path.join(exportDir, `ultron-vault-${stamp}.md`);
      await writeFile(json, JSON.stringify(dump, null, 2)); await writeFile(md, vaultMarkdown(dump));
      return { ...list(m.q ?? '', m), note: `Exported ${dump.memories.length} memories to ${md} and ${path.basename(json)}.`, exported: [json, md] };
    }
    case 'vault_backup': { const f = v.backup(path.join(exportDir, `ultron-vault-backup-${new Date(now()).toISOString().replace(/[:.]/g, '-')}.db`)); return { ...list(m.q ?? '', m), note: `Backup saved: ${f}` }; }
    case 'knowledge_topics': return { kind: 'knowledge', topics: v.claimTopics(), due: v.dueForReview({ limit: 200 }).length };
    case 'knowledge_topic': { const ev = v.topicEvidence(String(m.topic ?? '')); return { kind: 'knowledge_topic', topic: ev.topic, report: evidenceReport(ev), claims: ev.claims.map((c) => ({ id: c.id, claim: c.claim, url: c.url, publisher: c.publisher, published: c.published, retrieved: c.retrieved, stance: c.stance, confidence: c.confidence, stale: c.review_by < now() })), sources: ev.sources, singleSource: ev.singleSource }; }
    default: return null;
  }
}
