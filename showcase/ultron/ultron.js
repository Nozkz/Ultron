// ULTRON's own window: Face Mode and the Command Center. Same channel as the settings panel: it asks the sidecar
// for the state ({type:'panel_open'}), gets window.__panel({kind:'state'|'telemetry'}) back, and sends the same
// menu actions ({type:'menu', id}). Nothing here is made up: a tile with no data says so. Opened in a plain
// browser it shows clearly labelled sample data (PREVIEW in the bar) so the design can be checked.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const TAURI = window.__TAURI__?.core?.invoke;
  const invoke = TAURI ?? (async () => {});
  const send = (msg) => invoke('sidecar_send', { msg }).catch(() => {});
  const hide = () => invoke('panel_hide').catch(() => {});
  const act = (id, away = false) => { if (away) hide(); send({ type: 'menu', id }); };
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.flat().filter((k) => k != null)); return n; };
  const body = document.body;
  let state = null, tele = null, mode = 'face';
  try { mode = localStorage.getItem('ultron.mode') === 'command' ? 'command' : 'face'; } catch {}

  // The app's state → one face state. Same reading as the settings panel's core.
  function faceState(s) {
    if (!s) return 'idle';
    if (s.status?.state === 'off' || !s.model) return 'error';
    if (s.paused || s.status?.state === 'paused') return 'paused';
    if (s.waiting || s.status?.state === 'ask') return 'waiting';
    if (s.listening || s.status?.state === 'listening') return 'listening';
    if (s.speaking || s.status?.state === 'speaking') return 'speaking';
    if (!s.busy && s.status?.state !== 'busy') return 'idle';
    const t = String(s.status?.text ?? '').toLowerCase();
    if (/search|web|research|read|look/.test(t)) return 'researching';
    if (/click|open|typ|run|writ|edit|draw|press/.test(t)) return 'executing';
    if (/agent|job|routine/.test(t)) return 'agents';
    if (/plan|step/.test(t)) return 'planning';
    return 'thinking';
  }

  const ago = (at) => { const s = Math.max(0, (Date.now() - at) / 1000); return s < 60 ? 'now' : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`; };
  const fmtK = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n ?? 0));
  const empty = (text) => el('li', { className: 'empty', textContent: text });

  function render() {
    const s = state;
    const fs = faceState(s);
    window.UltronFace?.setState(fs);
    window.UltronEnv?.setState(fs === 'listening' || fs === 'speaking' || fs === 'waiting' ? 'thinking' : fs);
    body.dataset.state = fs;
    $('state-label').textContent = window.UltronFace?.STATES[fs]?.label ?? fs;
    $('model-label').textContent = s?.model?.name ?? 'No model signed in';
    $('caption').textContent = s?.busy ? (s.status?.text ?? '') : s?.status?.state === 'off' ? (s.status?.text || 'Not connected. Open Settings to sign in.') : '';
    $('d-new').querySelector('span').textContent = s?.busy ? 'Stop' : 'New chat';
    $('d-new').disabled = !s?.busy && !s?.canNew;
    $('d-snap').hidden = !(s?.snap ?? s?.os === 'mac');
    if (mode !== 'command' || !s) return;

    $('feed').replaceChildren(...((s.recent ?? []).slice(0, 8).map((r) => el('li', { className: `ev ${r.kind}` },
      el('span', { className: 'when', textContent: ago(r.at) }), el('span', { className: 'what', textContent: r.kind === 'ask' ? `“${r.text}”` : r.text, title: r.text }))) || []));
    if (!(s.recent ?? []).length) $('feed').replaceChildren(empty('Nothing yet today.'));

    const vs = s.vault, oc = vs?.outcomes;
    $('vault-stat').textContent = vs ? `${vs.current ?? 0} in vault${vs.past ? ` · ${vs.past} past` : ''}` : 'Vault offline';
    $('brain-stat').textContent = oc?.total ? `${oc.total} requests · ${oc.successRate == null ? '—' : `${Math.round(oc.successRate * 100)}% ok`}${oc.avgMs ? ` · ${(oc.avgMs / 1000).toFixed(1)}s avg` : ''}` : 'No requests recorded yet';
    const facts = s.facts ?? [];
    $('facts').replaceChildren(...(facts.length ? facts.slice(0, 6).map((f) => el('li', {}, el('span', { textContent: f.text }),
      el('button', { className: 'x', type: 'button', ariaLabel: `Forget: ${f.text}`, textContent: 'Forget', onclick: () => send({ type: 'chat_forget', id: f.id }) }))) : [empty('No facts saved yet.')]));

    const tasks = s.commitments ?? [];
    $('tasks').replaceChildren(...(tasks.length ? tasks.slice(0, 6).map((c) => el('li', { className: c.overdue ? 'late' : '' },
      el('span', { textContent: c.text }), el('span', { className: 'meta', textContent: c.when ?? '' }))) : [empty('No open tasks.')]));

    const jobs = s.jobs ?? [];
    $('jobs').replaceChildren(...(jobs.length ? jobs.slice(0, 5).map((j) => el('li', { className: j.bad ? 'late' : '' },
      el('span', { textContent: j.title }), el('span', { className: 'meta', textContent: j.paused ? 'Paused' : j.next }))) : [empty('No routines scheduled.')]));

    const caps = s.capabilities ?? [];
    const capRows = caps.map((c) => el('li', { title: c.detail }, el('span', { textContent: c.name }), el('span', { className: `chip cap-${c.status}`, textContent: c.status === 'working' ? 'ok' : c.status })));
    const conns = s.connections ?? [];
    $('conns').replaceChildren(...capRows, ...(conns.length ? conns.slice(0, 6).map((c) => el('li', {},
      el('span', { textContent: c.name }), el('span', { className: `chip ${c.state}`, textContent: c.state === 'connected' ? `${c.toolCount} tools` : c.state.replace('-', ' ') }))) : (capRows.length ? [] : [empty('No connections yet.')])));

    const u = s.usage, hist = s.usageHistory ?? [], max = Math.max(1, ...hist.map((d) => d.tokens));
    $('usage').replaceChildren(
      el('div', { className: 'big' }, el('span', { textContent: fmtK(s.usageTotals?.week?.tokens ?? u?.tokens) }), el('small', { textContent: s.usageTotals ? 'tokens this week' : 'tokens this session' })),
      el('div', { className: 'bars', ariaHidden: 'true' }, hist.slice(-14).map((d) => el('i', { style: `height:${Math.max(3, (d.tokens / max) * 100)}%`, title: `${d.day}: ${fmtK(d.tokens)}` }))),
    );
  }

  function setMode(m, animate = true) {
    mode = m; try { localStorage.setItem('ultron.mode', m); } catch {}
    const go = () => { body.classList.toggle('mode-command', m === 'command'); body.classList.toggle('mode-face', m === 'face'); $('command').hidden = m !== 'command'; $('d-mode').setAttribute('aria-pressed', String(m === 'command')); $('d-mode').querySelector('span').textContent = m === 'command' ? 'Face' : 'Command'; render(); };
    if (animate && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(go); else go();
  }

  // Actions.
  $('d-ask').onclick = () => act('ask', true);
  $('d-snap').onclick = () => act('snap', true);
  $('d-list').onclick = () => act('list', true);
  $('d-new').onclick = () => act(state?.busy ? 'stop' : 'new');
  $('d-mode').onclick = () => setMode(mode === 'command' ? 'face' : 'command');
  $('to-settings').onclick = () => { location.href = `../panel/index.html${TAURI ? '' : location.search}`; };
  $('close').onclick = hide;
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
    else if ((e.ctrlKey || e.metaKey) && e.key === '.') setMode(mode === 'command' ? 'face' : 'command');
  });

  // Telemetry for the bar, every 2 s while visible.
  setInterval(() => { if (state && !document.hidden) send({ type: 'telemetry' }); }, 2000);
  const setTele = () => {
    $('cpu').textContent = tele?.cpu?.pct == null ? '—' : `${Math.round(tele.cpu.pct)}%`;
    $('ram').textContent = tele?.ram?.pct == null ? '—' : `${Math.round(tele.ram.pct)}%`;
  };

  window.__panel = (m) => {
    if (m.kind === 'telemetry') { tele = m.t; setTele(); }
    else if (m.kind === 'state') { state = m.state; render(); }
  };
  window.__panelOpen = () => { body.classList.remove('shut'); };
  window.__panelShut = () => { body.classList.add('shut'); };

  window.UltronFace?.mount($('face'));
  setMode(mode, false);
  send({ type: 'panel_open' });
  window.__panelOpen();

  // Plain browser: labelled sample data so the design can be reviewed. Never shown inside the app.
  if (!TAURI) {
    $('preview-tag').hidden = false;
    const q = new URLSearchParams(location.search), at = Date.now();
    const st = q.get('state') ?? 'idle';
    const busy = !['idle', 'error', 'listening', 'speaking', 'waiting'].includes(st);
    const text = { researching: 'Searching the web', executing: 'Opening VS Code', agents: 'Agent running tests', thinking: 'Working on it' }[st] ?? 'Ready';
    window.__panel({ kind: 'state', state: {
      os: 'win', busy, canNew: true, status: { state: st === 'error' ? 'off' : busy ? 'busy' : st, text },
      listening: st === 'listening', speaking: st === 'speaking', waiting: st === 'waiting',
      model: st === 'error' ? null : { name: 'Claude Opus 5.5' },
      recent: [{ at: at - 40e3, kind: 'did', text: 'Saved to memory' }, { at: at - 3e5, kind: 'ask', text: 'is the backtest done?' }, { at: at - 9e5, kind: 'did', text: 'Ran the test suite: 143 passed' }],
      facts: [{ id: 'f1', text: 'Prefers to be called Sir' }, { id: 'f2', text: 'Trading bot paper-trades NQ futures' }],
      commitments: [{ id: 'c1', text: 'Review ULTRON vault patch', when: 'Today 18:00' }],
      jobs: [{ id: 'j1', title: 'Nightly memory maintenance', next: '03:00', paused: false }],
      connections: [{ name: 'github', state: 'needs-login', toolCount: 0 }, { name: 'files', state: 'connected', toolCount: 12 }],
      capabilities: [{ name: 'Memory Vault', status: 'working', detail: '12 current memories' }, { name: 'Chat model', status: 'working' }, { name: 'Claude Code harness', status: 'missing', detail: 'needs a Claude sign-in' }, { name: 'Voice (speech in)', status: 'degraded', detail: 'speech model downloading' }],
      vault: { total: 14, current: 12, past: 2, outcomes: { total: 37, successRate: 0.92, avgMs: 4100 } },
      usage: { tokens: 31240 }, usageTotals: { week: { tokens: 1_420_000 } },
      usageHistory: [8, 0, 12, 41, 27, 5, 0, 19, 64, 38, 22, 0, 47, 31].map((k, i) => ({ day: `d${i}`, tokens: k * 1000 })),
    } });
    window.__panel({ kind: 'telemetry', t: { cpu: { pct: 7 }, ram: { pct: 41 } } });
    if (q.get('mode')) setMode(q.get('mode'), false);
  }
})();
