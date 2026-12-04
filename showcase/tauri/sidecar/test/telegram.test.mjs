// Phone gateway: pairing, unknown senders ignored, status keyword, requests, long replies split, bad token stops.
import assert from 'node:assert/strict';
import { chunks, createTelegram, newPairCode, route } from '../telegram.mjs';

const msg = (id, text, type = 'private') => ({ update_id: 1, message: { chat: { id, type }, text } });
assert.match(newPairCode(), /^\d{6}$/);
assert.equal(route(msg(5, 'hi'), { allowed: [], pairCode: '123456' }).kind, 'ignore');
assert.equal(route(msg(5, '/pair 123456'), { allowed: [], pairCode: '123456' }).kind, 'pair');
assert.equal(route(msg(5, '/pair 999999'), { allowed: [], pairCode: '123456' }).kind, 'pair_bad');
assert.equal(route(msg(5, '/pair 123456'), { allowed: [], pairCode: null }).kind, 'pair_bad', 'no pairing open');
assert.equal(route(msg(5, 'ULTRON'), { allowed: ['5'] }).kind, 'status');
assert.equal(route(msg(5, 'ultron?'), { allowed: ['5'] }).kind, 'status');
assert.equal(route(msg(5, 'ultron, is the backtest done'), { allowed: ['5'] }).kind, 'request');
assert.equal(route(msg(5, 'hi', 'group'), { allowed: ['5'] }).kind, 'ignore', 'groups never');
assert.equal(route({ update_id: 2 }, { allowed: ['5'] }).kind, 'ignore');

const long = Array.from({ length: 300 }, (_, i) => `line ${i} ${'x'.repeat(30)}`).join('\n');
const parts = chunks(long);
assert.ok(parts.length > 1 && parts.every((p) => p.length <= 4000));
assert.equal(parts.join('\n'), long);
assert.ok(chunks('y'.repeat(9000)).every((p) => p.length <= 4000));

// Against a fake Telegram API.
const sent = [];
let allowed = [], paired = null;
const fakeFetch = async (url, init) => {
  const method = url.split('/').pop(), body = JSON.parse(init.body);
  if (method === 'sendMessage') sent.push(body);
  if (url.includes('/botBAD/')) return { status: 401, json: async () => ({ ok: false, description: 'Unauthorized' }) };
  return { status: 200, json: async () => ({ ok: true, result: method === 'getMe' ? { username: 'ultron_bot' } : true }) };
};
const tg = createTelegram({ token: 'T', fetchImpl: fakeFetch, getAllowed: () => allowed, getPairCode: () => '111111',
  onPair: async (c) => { paired = c; allowed = [c]; }, onStatus: async () => 'All systems nominal.', onRequest: async (t) => `You said: ${t}` });
assert.equal(await tg.check(), '@ultron_bot');
await tg.handle(msg(7, 'hello')); assert.equal(sent.length, 0, 'strangers get nothing');
await tg.handle(msg(7, '/pair 111111')); assert.equal(paired, '7'); assert.match(sent.at(-1).text, /Paired/);
await tg.handle(msg(7, 'ULTRON')); assert.equal(sent.at(-1).text, 'All systems nominal.');
await tg.handle(msg(7, 'open notepad')); assert.equal(sent.at(-1).text, 'You said: open notepad');
const bad = createTelegram({ token: 'BAD', fetchImpl: fakeFetch, getAllowed: () => [], getPairCode: () => null, onPair: async () => {}, onStatus: async () => '', onRequest: async () => '', wait: async () => {} });
bad.start(); await new Promise((r) => setTimeout(r, 20));
assert.equal(bad.running, false, 'a bad token stops the loop');
console.log('telegram tests: passed');
