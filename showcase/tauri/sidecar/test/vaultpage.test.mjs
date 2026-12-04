// Memory Vault page requests: list, search, history, pin, forget, add (secrets refused), export, backup. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openVault } from '../vault.mjs';
import { vaultMessage } from '../vaultpage.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ultron-vaultpage-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const v = openVault(path.join(TMP, 'v.db'));
const io = { exportDir: path.join(TMP, 'exports'), writeFile: async (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); } };

assert.equal(await vaultMessage(v, { type: 'something_else' }, io), null);
let r = await vaultMessage(v, { type: 'vault_remember', content: 'The bot trades ES futures', key: 'bot instrument', memKind: 'project' }, io);
assert.equal(r.note, 'Saved.');
r = await vaultMessage(v, { type: 'vault_remember', content: 'The bot trades NQ futures', key: 'bot instrument', memKind: 'project' }, io);
assert.match(r.note, /older version is kept/);
r = await vaultMessage(v, { type: 'vault_remember', content: 'password: hunter2' }, io);
assert.ok(r.bad); assert.match(r.note, /never stores secrets/);
r = await vaultMessage(v, { type: 'vault_query', q: '' }, io);
assert.equal(r.items.length, 1, 'current only');
r = await vaultMessage(v, { type: 'vault_query', q: 'futures', history: true }, io);
assert.equal(r.items.length, 2);
const id = r.items.find((x) => !x.validTo).id;
r = await vaultMessage(v, { type: 'vault_history', key: 'bot instrument' }, io);
assert.deepEqual(r.items.map((x) => x.content), ['The bot trades ES futures', 'The bot trades NQ futures']);
r = await vaultMessage(v, { type: 'vault_pin', id, pinned: true }, io);
assert.equal(r.items[0].pinned, true);
r = await vaultMessage(v, { type: 'vault_query', q: '', kind: 'semantic' }, io);
assert.equal(r.items.length, 0, 'kind filter');
r = await vaultMessage(v, { type: 'vault_export' }, io);
assert.equal(r.exported.length, 2);
const md = fs.readFileSync(r.exported[1], 'utf8');
assert.match(md, /~~The bot trades ES futures~~/); assert.match(md, /## Project/);
r = await vaultMessage(v, { type: 'vault_backup' }, io);
assert.match(r.note, /Backup saved/);
r = await vaultMessage(v, { type: 'vault_forget', id }, io);
assert.match(r.note, /Forgot 2 entries/);
assert.equal((await vaultMessage(null, { type: 'vault_query' }, io)).error, 'The Memory Vault is not available.');
v.close();
console.log('vault page tests: passed');
{
  const v2 = openVault(':memory:');
  v2.addClaim({ topic: 'moon tides', claim: 'The Moon drives most of the ocean tides', url: 'https://nasa.gov/a' });
  v2.addClaim({ topic: 'moon tides', claim: 'Tides would be about a third as strong without it', url: 'https://noaa.gov/b' });
  const k = await vaultMessage(v2, { type: 'knowledge_topics' }, io);
  assert.equal(k.topics[0].topic, 'moon tides'); assert.equal(k.topics[0].findings, 2); assert.equal(k.topics[0].publishers, 2);
  const tpc = await vaultMessage(v2, { type: 'knowledge_topic', topic: 'Moon Tides' }, io);
  assert.equal(tpc.claims.length, 2); assert.equal(tpc.singleSource, false); assert.match(tpc.report, /Sources:/);
  v2.close();
  console.log('knowledge page tests: passed');
}
