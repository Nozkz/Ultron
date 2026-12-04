// Trading research module (directive B15): journal, paper trades and their P&L. Research and paper trading only:
// there is no tool here, or anywhere in ULTRON, that places a live order or moves money.
import { z } from 'zod';
export const DISCLAIMER = 'Paper trading and research only: no live orders. Past results and backtests do not guarantee future results, and ULTRON is not a licensed financial advisor.';
const POINT_VALUE = { NQ: 20, MNQ: 2, ES: 50, MES: 5, YM: 5, MYM: 0.5, RTY: 50, M2K: 5, CL: 1000, GC: 100 }; // $ per index point
export const money = (n) => `${n < 0 ? '-' : n > 0 ? '+' : ''}$${Math.abs(n).toFixed(2).replace(/\.00$/, '')}`;
export function tradePnl(t) {
  if (t.exit == null) return null;
  const dir = t.side === 'short' ? -1 : 1, pv = POINT_VALUE[String(t.symbol).toUpperCase()] ?? 1;
  return +((t.exit - t.entry) * dir * pv * (t.qty ?? 1) - (t.fees ?? 0)).toFixed(2);
}
export function paperStats(trades) {
  const closed = trades.filter((t) => t.exit != null), pnl = closed.map(tradePnl);
  const wins = pnl.filter((p) => p > 0), losses = pnl.filter((p) => p <= 0);
  let peak = 0, eq = 0, dd = 0;
  for (const p of [...pnl].reverse()) { eq += p; peak = Math.max(peak, eq); dd = Math.min(dd, eq - peak); }
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  return { trades: closed.length, open: trades.length - closed.length, net: +sum(pnl).toFixed(2), winRate: closed.length ? wins.length / closed.length : null,
    avgWin: wins.length ? +(sum(wins) / wins.length).toFixed(2) : null, avgLoss: losses.length ? +(sum(losses) / losses.length).toFixed(2) : null,
    profitFactor: losses.length && sum(losses) !== 0 ? +(sum(wins) / Math.abs(sum(losses))).toFixed(2) : null, maxDrawdown: +dd.toFixed(2) };
}
export const tools = (v) => [
  { name: 'trading_journal_add', description: `Add an entry to the trading research journal (ideas, strategy notes, lessons, market observations). ${DISCLAIMER}`,
    parameters: z.object({ text: z.string().min(3).max(2000), tags: z.array(z.string().max(30)).max(8).optional() }),
    execute: async ({ text, tags = [] }) => { const r = v.recordAdd('trading', 'journal', { text, tags }); return `Journal entry ${r.id} saved.`; } },
  { name: 'paper_trade_log', description: `Log a PAPER trade (simulated, e.g. from TradingView paper or a backtest) or close one: give id + exit to close. symbol like NQ, MNQ, ES. ${DISCLAIMER}`,
    parameters: z.object({ id: z.string().optional(), symbol: z.string().max(12).optional(), side: z.enum(['long', 'short']).optional(), qty: z.number().positive().max(1000).optional(), entry: z.number().optional(), exit: z.number().optional(), fees: z.number().min(0).optional(), note: z.string().max(500).optional() }),
    execute: async ({ id, ...t }) => {
      if (id) { const r = v.recordUpdate('trading', id, Object.fromEntries(Object.entries(t).filter(([, x]) => x != null))); if (!r) throw new Error(`No paper trade ${id}.`); const p = tradePnl(r.data); return `Paper trade ${id} updated${p != null ? `: P&L ${money(p)}` : ''}. ${DISCLAIMER}`; }
      if (!t.symbol || !t.side || t.entry == null) throw new Error('A new paper trade needs symbol, side and entry.');
      const r = v.recordAdd('trading', 'paper', { qty: 1, ...t }); const p = tradePnl(r.data);
      return `Paper trade ${r.id} logged${p != null ? `: P&L ${money(p)}` : ' (open)'}. ${DISCLAIMER}`;
    } },
  { name: 'paper_trading_report', description: `Paper trading statistics: closed trades, net P&L, win rate, average win/loss, profit factor, max drawdown, plus the latest journal entries. ${DISCLAIMER}`,
    parameters: z.object({}),
    execute: async () => { const tr = v.recordList('trading', 'paper', { limit: 1000 }).map((r) => r.data), s = paperStats(tr), j = v.recordList('trading', 'journal', { limit: 5 });
      return `Paper trades: ${s.trades} closed, ${s.open} open. Net ${money(s.net)}; win rate ${s.winRate == null ? 'n/a' : `${Math.round(s.winRate * 100)}%`}; avg win ${s.avgWin ?? 'n/a'}, avg loss ${s.avgLoss ?? 'n/a'}; profit factor ${s.profitFactor ?? 'n/a'}; max drawdown ${money(s.maxDrawdown)}.${j.length ? `\nRecent journal:\n${j.map((r) => `- ${r.data.text}`).join('\n')}` : ''}\n${DISCLAIMER}`; } },
];
