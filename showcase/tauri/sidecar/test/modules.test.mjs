// Domain modules: trading (paper only), reselling, content studio, against a real vault.
import assert from 'node:assert/strict';
import { openVault } from '../vault.mjs';
import { MODULES, moduleTools } from '../modules/index.mjs';
import { DISCLAIMER, paperStats, tradePnl } from '../modules/trading.mjs';
import { profit } from '../modules/reselling.mjs';

const v = openVault(':memory:');
const tools = Object.fromEntries(moduleTools(v).map((t) => [t.name, t]));
assert.deepEqual(MODULES.map((m) => m.id), ['trading', 'reselling', 'content']);
assert.ok(!Object.keys(tools).some((n) => /order|buy|sell_live|transfer|withdraw/.test(n)), 'no tool can place an order or move money');
for (const t of Object.values(tools)) assert.ok(t.parameters && typeof t.execute === 'function', t.name);

// Trading: P&L with point values, stats, disclaimer on every answer.
assert.equal(tradePnl({ symbol: 'NQ', side: 'long', entry: 100, exit: 110, qty: 1 }), 200);
assert.equal(tradePnl({ symbol: 'mnq', side: 'short', entry: 100, exit: 90, qty: 2, fees: 1.5 }), 38.5);
assert.equal(tradePnl({ symbol: 'NQ', side: 'long', entry: 100 }), null);
let out = await tools.paper_trade_log.execute({ symbol: 'NQ', side: 'long', entry: 21000, exit: 21010 });
assert.match(out, /P&L \+\$200/); assert.ok(out.includes(DISCLAIMER));
out = await tools.paper_trade_log.execute({ symbol: 'NQ', side: 'short', entry: 21000 });
const openId = out.match(/(r_\w+)/)[1];
out = await tools.paper_trade_log.execute({ id: openId, exit: 21020 });
assert.match(out, /P&L -\$400/);
await assert.rejects(tools.paper_trade_log.execute({ symbol: 'NQ' }), /needs symbol, side and entry/);
await tools.trading_journal_add.execute({ text: 'Avoid trading the first 5 minutes' });
out = await tools.paper_trading_report.execute({});
assert.match(out, /2 closed, 0 open\. Net -\$200; win rate 50%/); assert.match(out, /Avoid trading/);
const st = paperStats([{ symbol: 'NQ', side: 'long', entry: 0, exit: 10 }, { symbol: 'NQ', side: 'long', entry: 0, exit: -20 }]);
assert.equal(st.profitFactor, 0.5);

// Reselling.
out = await tools.inventory_add.execute({ brand: 'Supreme', item: 'Box logo beanie', size: 'OS', cost: 40 });
const item = out.match(/(r_\w+)/)[1];
out = await tools.inventory_update.execute({ id: item, status: 'sold', soldPrice: 95, fees: 12, shipping: 5 });
assert.match(out, /profit \$38/);
assert.equal(profit({ cost: 40, soldPrice: 95, fees: 12, shipping: 5 }), 38);
out = await tools.inventory_report.execute({});
assert.match(out, /1 sold\. Stock cost \$0\.00; profit on sold \$38\.00/);

// Content studio.
out = await tools.video_pack_update.execute({ premise: 'What if the Moon disappeared?', hook: 'Tonight, the sky goes dark.' });
const vid = out.match(/(r_\w+)/)[1];
out = await tools.content_board.execute({});
assert.match(out, /needs outline, script, shots, titles, thumbnails, sources/);
await tools.video_pack_update.execute({ id: vid, status: 'scripting', outline: ['tides'], script: 'x', shots: ['sky'], titles: ['t'], thumbnails: ['th'], sources: ['https://nasa.gov'] });
assert.match(await tools.content_board.execute({}), /\[scripting\].*complete/);
await assert.rejects(tools.video_pack_update.execute({ id: 'r_none', status: 'idea' }), /No video/);
v.close();
console.log('modules tests: passed');
