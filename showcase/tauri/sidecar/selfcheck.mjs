// ULTRON knowing itself: a capability registry checked against the real system, and a review of its own
// recorded outcomes. Nothing here guesses: every capability's status comes from a check that ran, and every
// review line comes from rows in the vault's outcomes table.

const STATUS = ['working', 'degraded', 'missing'];
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`check timed out after ${ms} ms`)), ms))]);

/**
 * checks: [{ id, name, category, run: async () => ({ status, detail }) }]
 * → [{ id, name, category, status, detail, ms, checkedAt }], each check isolated (a throw = missing, with the reason).
 */
export async function runSelfCheck(checks, { timeoutMs = 4000, now = () => Date.now() } = {}) {
  return Promise.all(checks.map(async (c) => {
    const t0 = now();
    try {
      const r = await withTimeout(Promise.resolve().then(c.run), timeoutMs);
      const status = STATUS.includes(r?.status) ? r.status : 'missing';
      return { id: c.id, name: c.name, category: c.category, status, detail: String(r?.detail ?? ''), ms: now() - t0, checkedAt: now() };
    } catch (e) {
      return { id: c.id, name: c.name, category: c.category, status: 'missing', detail: e?.message ?? String(e), ms: now() - t0, checkedAt: now() };
    }
  }));
}

export function selfCheckText(results) {
  if (!results?.length) return 'No capability checks ran.';
  const mark = { working: 'OK', degraded: 'DEGRADED', missing: 'MISSING' };
  const order = { missing: 0, degraded: 1, working: 2 };
  return results.slice().sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name))
    .map((r) => `- [${mark[r.status]}] ${r.name}${r.detail ? `: ${r.detail}` : ''}`).join('\n');
}

// Errors grouped by their shape, not their exact text: numbers, paths, quotes and ids are folded away.
export const errorShape = (e) => String(e ?? '').toLowerCase()
  .replace(/[a-z]:\\[^\s'"]+|\/[^\s'"]+/g, '<path>')
  .replace(/https?:\/\/\S+/g, '<url>')
  .replace(/"[^"]*"|'[^']*'/g, '<text>')
  .replace(/\b[0-9a-f]{8,}\b/g, '<id>')
  .replace(/\d+(\.\d+)?/g, '<n>')
  .replace(/\s+/g, ' ').trim().slice(0, 120);

// Known failure shapes and what to do about them. Matching is on the folded error text.
const ADVICE = [
  [/stalled|timed? ?out|timeout/, 'Requests are stalling: try a lower effort level or a faster model for chat, and keep heavy work for background agents.'],
  [/rate.?limit|usage limit|429|quota/, 'Hitting provider limits: turn on backup models (Model page) so work moves to the next free model.'],
  [/enoent|no such file|not found/, 'Files or programs not found: check the paths given, or that the app or helper is installed.'],
  [/eacces|permission|not permitted|denied/, 'Permission errors: the folder or app needs access granted, or Allow File Edits & Commands is off.'],
  [/fetch failed|network|econn|enotfound|getaddrinfo/, 'Network failures: the connection or a provider endpoint was unreachable; check the internet connection or the provider status.'],
  [/sign.?in|unauthori[sz]ed|401|api key|invalid key/, 'Sign-in or key problems: re-sign in or re-enter the key on the Model page.'],
];
export const adviceFor = (shape) => ADVICE.find(([re]) => re.test(shape))?.[1] ?? null;

/** Reads the vault's outcomes over `days` and says what went wrong most and what to change. */
export function reviewOutcomes(vault, { days = 7, now = Date.now(), limit = 500 } = {}) {
  const since = now - days * 86_400_000;
  const rows = vault.outcomes({ limit }).filter((r) => r.at >= since);
  const stats = vault.outcomeStats({ since });
  const groups = new Map();
  for (const r of rows) {
    if (r.status !== 'failed' && !(r.tools_failed > 0)) continue;
    const shape = r.status === 'failed' ? errorShape(r.error || 'failed without an error message') : 'a tool call failed inside a finished request';
    const g = groups.get(shape) ?? { shape, count: 0, examples: [] };
    g.count++;
    if (g.examples.length < 3 && r.request) g.examples.push(r.request.slice(0, 80));
    groups.set(shape, g);
  }
  const top = [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 5).map((g) => ({ ...g, advice: adviceFor(g.shape) }));
  const disliked = rows.filter((r) => r.feedback === -1).slice(0, 5).map((r) => r.request?.slice(0, 80));
  return { days, stats, top, disliked };
}

export function reviewText(rev) {
  const s = rev.stats;
  if (!s.total) return `No requests recorded in the last ${rev.days} days, so there is nothing to review yet.`;
  const pct = s.successRate == null ? 'n/a' : `${Math.round(s.successRate * 100)}%`;
  const lines = [`Last ${rev.days} days: ${s.total} requests, ${s.completed} completed, ${s.failed} failed, ${s.cancelled} cancelled (success ${pct}); average ${s.avgMs == null ? 'n/a' : `${(s.avgMs / 1000).toFixed(1)} s`}; ${s.toolFailures} tool failures; feedback +${s.liked} / -${s.disliked}.`];
  if (rev.top.length) {
    lines.push('Most common problems:');
    for (const g of rev.top) lines.push(`- ${g.count}x ${g.shape}${g.examples.length ? ` (e.g. "${g.examples[0]}")` : ''}${g.advice ? `\n  Fix: ${g.advice}` : ''}`);
  } else lines.push('No failures recorded.');
  if (rev.disliked.length) lines.push(`Marked wrong by the user: ${rev.disliked.map((t) => `"${t}"`).join(', ')}`);
  return lines.join('\n');
}
