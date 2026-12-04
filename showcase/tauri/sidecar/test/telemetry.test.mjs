import { test } from 'node:test';
import assert from 'node:assert/strict';
import { telemetry } from '../telemetry.mjs';

test('telemetry reports real numbers and never fakes a missing GPU', async () => {
  const fake = (_c, _a, _o, cb) => { const e = new Error('nope'); e.code = 'ENOENT'; cb(e, ''); };
  const t1 = await telemetry({ run: fake });
  assert.equal(t1.cpu.pct, null, 'first sample has no CPU delta yet: null, not 0');
  await new Promise((r) => setTimeout(r, 50));
  const t2 = await telemetry({ run: fake });
  assert.ok(t2.cpu.pct >= 0 && t2.cpu.pct <= 100);
  assert.ok(t2.ram.totalGb > 0 && t2.ram.pct > 0);
  assert.equal(t2.gpu.available, false);
  assert.match(t2.gpu.reason, /nvidia-smi/);
});
