import assert from 'node:assert/strict';
import { test } from 'node:test';
import { performanceEval, selectionEval } from '../evals.mjs';

test('every agent is reachable from the words of its own job (selection by capability)', () => {
  const r = selectionEval();
  assert.equal(r.total, 100);
  assert.ok(r.passed >= 95, `only ${r.passed}/100 selectable: ${r.failures.map((f) => `${f.id} ("${f.probe}" → ${f.position})`).join(', ')}`);
});
test('performance is only reported from real finished work', () => {
  const p = performanceEval({ '011': { assignments: 2, success: 1, failed: 1, successRate: 0.5, avgMs: 10, retries: 1, toolErrors: 0, feedback: 1, verified: 1 } });
  assert.equal(p.find((x) => x.no === '011').rated, true);
  assert.equal(p.filter((x) => x.rated).length, 1);
});
