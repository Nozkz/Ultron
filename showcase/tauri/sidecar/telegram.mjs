// Phone gateway over a Telegram bot (directive B13). Long polling, so nothing listens on the PC. Only chats that
// paired with the one-time code shown in ULTRON get answers; everyone else is ignored and logged. "ULTRON" (or
// /status) returns the status report; anything else becomes a request to the same brain, under the remote policy
// (no approvals from the phone: anything that would ask first is refused). The PC must be on and ULTRON running.
import { randomInt } from 'node:crypto';

const API = 'https://api.telegram.org';
export const MAX_MSG = 4000;
export const newPairCode = () => String(randomInt(100000, 1000000));

/** Splits a long reply on line breaks into Telegram-sized messages. */
export function chunks(text, max = MAX_MSG) {
  const out = []; let cur = '';
  for (const line of String(text ?? '').split('\n')) {
    if ((cur + '\n' + line).length > max) { if (cur) out.push(cur); cur = line.length > max ? '' : line; if (line.length > max) for (let i = 0; i < line.length; i += max) out.push(line.slice(i, i + max)); }
    else cur = cur ? `${cur}\n${line}` : line;
  }
  if (cur) out.push(cur);
  return out.length ? out : ['(empty)'];
}

/** What to do with one incoming message. Pure: → { kind: 'ignore'|'pair'|'pair_bad'|'status'|'request'|'help', ... } */
export function route(update, { allowed, pairCode }) {
  const m = update?.message;
  if (!m?.chat?.id || typeof m.text !== 'string') return { kind: 'ignore', why: 'not a text message' };
  const chat = String(m.chat.id), text = m.text.trim();
  if (m.chat.type !== 'private') return { kind: 'ignore', chat, why: 'not a private chat' };
  const pair = text.match(/^\/pair\s+(\d{6})$/i) || text.match(/^\/start\s+(\d{6})$/i);
  if (!allowed.includes(chat)) {
    if (pair && pairCode && pair[1] === pairCode) return { kind: 'pair', chat };
    if (pair) return { kind: 'pair_bad', chat };
    return { kind: 'ignore', chat, why: 'unknown sender' };
  }
  if (/^\/?(ultron|status)\W*$/i.test(text)) return { kind: 'status', chat };
  if (/^\/(start|help)$/i.test(text)) return { kind: 'help', chat };
  return { kind: 'request', chat, text: text.slice(0, 4000) };
}

export function createTelegram({ token, fetchImpl = fetch, getAllowed, getPairCode, onPair, onStatus, onRequest, log = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let offset = 0, running = false, stopped = false, ctl = null;
  const call = async (method, body, signal) => {
    const r = await fetchImpl(`${API}/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}), signal });
    const j = await r.json().catch(() => ({ ok: false, description: `HTTP ${r.status}` }));
    if (!j.ok) throw new Error(`Telegram ${method}: ${j.description ?? 'failed'}`);
    return j.result;
  };
  const say = async (chat, text) => { for (const part of chunks(text)) await call('sendMessage', { chat_id: chat, text: part, disable_web_page_preview: true }); };

  async function handle(update) {
    const r = route(update, { allowed: getAllowed(), pairCode: getPairCode() });
    log('telegram', { kind: r.kind, why: r.why });
    if (r.kind === 'ignore') return r;
    if (r.kind === 'pair') { await onPair(r.chat); await say(r.chat, 'Paired. This chat can now reach ULTRON. Send "ULTRON" for a status report.'); return r; }
    if (r.kind === 'pair_bad') { await say(r.chat, 'That code is not valid.'); return r; }
    if (r.kind === 'help') { await say(r.chat, 'Send "ULTRON" for a status report, or ask anything. Actions that need your approval are refused from the phone.'); return r; }
    if (r.kind === 'status') { await say(r.chat, await onStatus()); return r; }
    await call('sendChatAction', { chat_id: r.chat, action: 'typing' }).catch(() => {});
    let reply;
    try { reply = await onRequest(r.text, r.chat); } catch (e) { reply = `That failed: ${e.message}`; }
    await say(r.chat, reply || 'Done, with nothing to report.');
    return r;
  }

  async function loop() {
    let backoff = 2000;
    while (!stopped) {
      ctl = new AbortController();
      try {
        const updates = await call('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] }, ctl.signal);
        backoff = 2000;
        for (const u of updates) { offset = u.update_id + 1; await handle(u).catch((e) => log('telegram_error', { error: e.message })); }
      } catch (e) {
        if (stopped) break;
        log('telegram_error', { error: e.message });
        if (/401|unauthorized|not found/i.test(e.message)) { stopped = true; break; } // a bad token: stop instead of hammering
        await wait(backoff); backoff = Math.min(backoff * 2, 60_000);
      }
    }
    running = false;
  }
  return {
    handle, say,
    async check() { const me = await call('getMe'); return `@${me.username}`; },
    start() { if (running) return; running = true; stopped = false; loop(); },
    stop() { stopped = true; ctl?.abort(); },
    get running() { return running && !stopped; },
  };
}
