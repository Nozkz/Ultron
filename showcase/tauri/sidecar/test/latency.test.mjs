import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLatency, latencyText } from '../latency.mjs';

test('traces stages from the end of speech, first time only, and reports percentiles against budget', () => {
  let t = 0; const L = createLatency({ now: () => t });
  for (const [h, th, v] of [[300, 900, 1800], [500, 1200, 2200], [700, 2000, 3100]]) {
    t = 1000; L.spoke(); t += h; L.mark('heard'); L.mark('heard'); t = 1000 + th; L.mark('thought'); t = 1000 + v; L.mark('voiced');
  }
  const s = L.stats();
  assert.equal(s.turns, 3); assert.equal(s.stages.heard.p50, 500); assert.equal(s.stages.voiced.p95, 3100); assert.equal(s.stages.voiced.over, 1);
  assert.match(latencyText(s), /First spoken audio: median 2200 ms/);
});
test('text-only turns and barge-ins are recorded without inventing voice times', () => {
  let t = 0; const L = createLatency({ now: () => t });
  L.spoke(); t = 400; L.mark('heard'); L.end('text');
  L.spoke(); L.bargeIn();
  L.mark('voiced'); // no open turn: ignored
  const s = L.stats();
  assert.equal(s.stages.voiced.n, 0); assert.equal(s.bargeIns, 1); assert.equal(s.turns, 2);
  assert.match(latencyText(s), /First spoken audio: not measured/);
  assert.equal(latencyText(createLatency().stats()), 'No spoken turns measured yet.');
});
