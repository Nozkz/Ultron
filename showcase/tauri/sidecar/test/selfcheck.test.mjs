// Self-knowledge: capability checks (isolated, timed out, never faked) and the outcome review. Run: npm test
import assert from 'node:assert/strict';
import { adviceFor, errorShape, reviewOutcomes, reviewText, runSelfCheck, selfCheckText } from '../selfcheck.mjs';
import { openVault } from '../vault.mjs';

const res = await runSelfCheck([
  { id: 'a', name: 'Works', category: 'core', run: () => ({ status: 'working', detail: 'fine' }) },
  { id: 'b', name: 'Throws', category: 'core', run: () => { throw new Error('boom'); } },
  { id: 'c', name: 'Hangs', category: 'core', run: () => new Promise(() => {}) },
  { id: 'd', name: 'Bad status', category: 'core', run: () => ({ status: 'great' }) },
], { timeoutMs: 50 });
assert.deepEqual(res.map((r) => r.status), ['working', 'missing', 'missing', 'missing']);
assert.match(res[1].detail, /boom/);
assert.match(res[2].detail, /timed out/);
const txt = selfCheckText(res);
assert.ok(txt.indexOf('[MISSING]') < txt.indexOf('[OK]'), 'problems listed first');

assert.equal(errorShape('ENOENT: no such file C:\\Users\\x\\a.txt (code 2)'), errorShape('ENOENT: no such file C:\\Users\\y\\b.txt (code 7)'));
assert.match(adviceFor(errorShape('429 rate limit reached')), /backup models/);
assert.equal(adviceFor('something odd'), null);

const v = openVault(':memory:');
assert.match(reviewText(reviewOutcomes(v)), /nothing to review/);
const now = Date.now();
v.recordOutcome({ request: 'read budget.xlsx', status: 'failed', error: 'ENOENT: no such file /a/b.xlsx', at: now - 1000 });
v.recordOutcome({ request: 'read notes.xlsx', status: 'failed', error: 'ENOENT: no such file /c/d.xlsx', at: now - 900 });
v.recordOutcome({ request: 'summarise news', status: 'completed', ms: 2000, at: now - 800 });
v.recordOutcome({ request: 'very old', status: 'failed', error: 'x', at: now - 30 * 86_400_000 });
const rev = reviewOutcomes(v, { now });
assert.equal(rev.top[0].count, 2, 'same error shape grouped');
assert.match(rev.top[0].advice, /not found/);
const t = reviewText(rev);
assert.match(t, /3 requests, 1 completed, 2 failed/);
assert.match(t, /2x/);
v.close();
console.log('selfcheck tests: passed');
