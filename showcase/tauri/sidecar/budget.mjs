// Daily spend guard (directive B4), in tokens because a sign-in plan has no per-call price and API prices change:
// off by default; once set, a warning at 80 % and a hard stop at 100 % for cloud models. Local models are never
// stopped (they cost nothing per call). Resets at local midnight with the usage log's day.
export const WARN_AT = 0.8;
/** → { level: 'ok' | 'warn' | 'stop', used, budget, pct } */
export function budgetCheck(todayTokens, budget, { provider = '' } = {}) {
  if (!budget || budget <= 0) return { level: 'ok', used: todayTokens, budget: null, pct: null };
  const pct = todayTokens / budget;
  if (provider === 'local') return { level: 'ok', used: todayTokens, budget, pct };
  return { level: pct >= 1 ? 'stop' : pct >= WARN_AT ? 'warn' : 'ok', used: todayTokens, budget, pct };
}
const fmt = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
export function budgetLine(c, address = 'Sir') {
  if (c.level === 'stop') return `Daily budget reached, ${address}: ${fmt(c.used)} of ${fmt(c.budget)} tokens. Cloud models are paused until midnight. Raise the budget, or switch to a local model to keep going.`;
  if (c.level === 'warn') return `${Math.round(c.pct * 100)}% of today's budget is used (${fmt(c.used)} of ${fmt(c.budget)} tokens).`;
  return c.budget ? `${fmt(c.used)} of ${fmt(c.budget)} tokens used today.` : `${fmt(c.used)} tokens used today; no daily budget set.`;
}
