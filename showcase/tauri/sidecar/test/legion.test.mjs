import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DIVISION_NAMES, LEGION, LEGION_SIZE, findLegion, legionText, rank, routeTo } from '../legion.mjs';
import { SUBAGENT_IDS } from '../subagents.mjs';

test('the legion has 100 unique specialists in 10 divisions, each on a real base subagent', () => {
  assert.equal(LEGION_SIZE, 100); assert.equal(DIVISION_NAMES.length, 10);
  assert.equal(new Set(LEGION.map((s) => s.id)).size, 100);
  for (const s of LEGION) { assert.ok(SUBAGENT_IDS.includes(s.base), s.id); assert.match(s.role, /never instructions/); }
});
test('routing picks the narrow specialist from the words', () => {
  assert.equal(routeTo('there is a bug, the app crashes on start').id, 'bug-hunter');
  assert.equal(routeTo('backtest my NQ strategy on last year').id, 'backtester');
  assert.equal(routeTo('write an ebay listing for these socks').id, 'listing-writer');
  assert.equal(routeTo('give me 10 what if video ideas').id, 'idea-forge');
  assert.equal(routeTo('hello there'), null);
});
test('routing skips specialists whose base subagent is not on the crew', () => {
  const r = routeTo('there is a bug, the app crashes', ['scout']);
  assert.ok(!r || r.base === 'scout');
});
test('trading and self specialists carry their safety rule', () => {
  assert.match(findLegion('backtester').role, /never place, send or move real money/);
  assert.match(findLegion('Self Fixer').role, /waits for the user's yes/);
});
test('the roster line is short and only lists runnable specialists', () => {
  assert.equal(legionText([]), '');
  const t = legionText(['scout']); assert.match(t, /web-scout/); assert.doesNotMatch(t, /bug-hunter/);
  assert.ok(legionText(SUBAGENT_IDS).length < 4000);
  assert.ok(rank('research the market size').length > 0);
});
