// Audit log: append-only, hash-chained, tamper shows, secrets refused.
import assert from 'node:assert/strict';
import { openVault } from '../vault.mjs';

const v = openVault(':memory:');
assert.deepEqual(v.verifyAudit(), { ok: true, entries: 0, brokenAt: null });
v.appendAudit({ kind: 'tool', name: 'open', detail: 'ok, 120 ms' });
v.appendAudit({ kind: 'approval', name: 'Run `npm test`?', detail: 'allowed' });
v.appendAudit({ kind: 'model', name: 'claude-opus-5-5', detail: 'in 1200, out 300' });
assert.equal(v.verifyAudit().ok, true);
assert.equal(v.auditRecent({ kind: 'approval' })[0].detail, 'allowed');
assert.throws(() => v.appendAudit({ kind: 'tool', name: 'x', detail: 'key sk-ant-abcdefghijklmnopqrstu' }), /never hold secrets/);
assert.throws(() => v._db.prepare("UPDATE audit SET detail = 'denied' WHERE seq = 2").run(), /append-only/);
assert.throws(() => v._db.prepare('DELETE FROM audit WHERE seq = 1').run(), /append-only/);
// Even with the guard removed, an edit breaks the chain.
v._db.exec('DROP TRIGGER audit_no_update');
v._db.prepare("UPDATE audit SET detail = 'denied' WHERE seq = 2").run();
assert.deepEqual(v.verifyAudit(), { ok: false, entries: 2, brokenAt: 2 });
v.close();
console.log('audit tests: passed');
