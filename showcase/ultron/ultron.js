// ULTRON's own window: Face Mode and the Command Center. Same channel as the settings panel: it asks the sidecar
// for the state ({type:'panel_open'}), gets window.__panel({kind:'state'|'telemetry'}) back, and sends the same
// menu actions ({type:'menu', id}). Nothing here is made up: a tile with no data says so. Opened in a plain
// browser it shows clearly labelled sample data (PREVIEW in the bar) so the design can be checked.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const TAURI = window.__TAURI__?.core?.invoke;
  const invoke = TAURI ?? (async () => {});
  const send = (msg) => (!TAURI && /^(vault|knowledge|net)_/.test(String(msg?.type)) ? window.__previewVault?.(msg) : invoke('sidecar_send', { msg }).catch(() => {}));
  const hide = () => invoke('panel_hide').catch(() => {});
  const act = (id, away = false) => { if (away) hide(); send({ type: 'menu', id }); };
  const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k.includes('-')) n.setAttribute(k, v); else n[k] = v; } n.append(...kids.flat().filter((k) => k != null)); return n; };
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
    window.UltronHUD?.setState(fs);
    window.UltronEnv?.setState(fs === 'listening' || fs === 'speaking' || fs === 'waiting' ? 'thinking' : fs);
    body.dataset.state = fs;
    $('state-label').textContent = (window.UltronHUD?.STATES[fs]?.label ?? fs).toLowerCase().replace(/^./, (c) => c.toUpperCase());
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

    const projs = (s.projects ?? []).map((p) => el('li', { className: 'proj', title: p.goal ?? '' }, el('span', { textContent: p.name }), el('span', { className: `chip ${p.status === 'active' ? 'connected' : ''}`, textContent: p.status })));
    const tasks = s.commitments ?? [];
    $('tasks').replaceChildren(...projs, ...(tasks.length ? tasks.slice(0, 6).map((c) => el('li', { className: c.overdue ? 'late' : '' },
      el('span', { textContent: c.text }), el('span', { className: 'meta', textContent: c.when ?? '' }))) : (projs.length ? [] : [empty('No projects or open tasks.')])));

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
    const go = () => { body.classList.toggle('mode-command', m === 'command'); body.classList.toggle('mode-face', m === 'face'); $('command').hidden = m !== 'command'; $('d-mode').setAttribute('aria-pressed', String(m === 'command')); $('d-mode').querySelector('span').textContent = m === 'command' ? 'Core' : 'Command'; render(); };
    if (animate && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(go); else go();
  }

  // ---------------------------------------------------------------- Memory Vault page
  const KINDS = ['all', 'semantic', 'preference', 'project', 'episodic', 'procedural', 'research'];
  const vp = { q: '', kind: 'all', history: false, open: false };
  const vsend = (type, extra = {}) => send({ type, q: vp.q, kind: vp.kind === 'all' ? null : vp.kind, history: vp.history, ...extra });
  const day = (t) => (t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  $('vp-kinds').replaceChildren(...KINDS.map((k) => el('button', { type: 'button', className: 'kind', textContent: k, ariaPressed: String(k === 'all'), onclick: () => { vp.kind = k; for (const b of $('vp-kinds').children) b.ariaPressed = String(b.textContent === k); vsend('vault_query'); } })));
  let qTimer = 0;
  $('vp-q').addEventListener('input', (e) => { vp.q = e.target.value; clearTimeout(qTimer); qTimer = setTimeout(() => vsend('vault_query'), 180); });
  $('vp-history').addEventListener('change', (e) => { vp.history = e.target.checked; vsend('vault_query'); });
  $('vp-add').addEventListener('submit', (e) => { e.preventDefault(); const c = $('vp-new').value.trim(); if (!c) return; vsend('vault_remember', { content: c, key: $('vp-key').value.trim() || null, memKind: vp.kind === 'all' ? 'semantic' : vp.kind }); $('vp-new').value = ''; $('vp-key').value = ''; });
  $('vp-export').onclick = () => vsend('vault_export');
  $('vp-backup').onclick = () => vsend('vault_backup');
  function renderVault(r) {
    if (r.error) { $('vp-note').textContent = r.error; $('vp-note').className = 'vp-note bad'; return; }
    if (r.note) { $('vp-note').textContent = r.note; $('vp-note').className = `vp-note${r.bad ? ' bad' : ''}`; }
    const st = r.stats; if (st) $('vp-stat').textContent = `${st.current ?? 0} current · ${st.past ?? 0} history`;
    const items = r.items ?? [];
    $('vp-list').replaceChildren(...(items.length ? items.map((m) => el('li', { className: `mem${m.validTo ? ' past' : ''}${m.pinned ? ' pinned' : ''}` },
      el('div', { className: 'mem-top' },
        el('span', { className: `tag k-${m.kind}`, textContent: m.kind }),
        m.statedBy !== 'user' ? el('span', { className: 'tag dim', textContent: m.statedBy }) : null,
        el('span', { className: 'conf', title: 'Confidence', textContent: `${Math.round(m.confidence * 100)}%` }),
        el('span', { className: 'when', textContent: m.validTo ? `${day(m.validFrom)} → ${day(m.validTo)}` : day(m.validFrom) })),
      el('p', { className: 'mem-text', textContent: m.content }),
      el('div', { className: 'mem-foot' },
        el('span', { className: 'src', textContent: [m.key && `label: ${m.key}`, m.source && `from ${m.source}`, m.project && `project ${m.project}`].filter(Boolean).join(' · ') }),
        m.validTo ? null : el('button', { type: 'button', className: 'x', textContent: m.pinned ? 'Unpin' : 'Pin', onclick: () => vsend('vault_pin', { id: m.id, pinned: !m.pinned }) }),
        el('button', { type: 'button', className: 'x danger', textContent: 'Forget', ariaLabel: `Forget: ${m.content}`, onclick: () => vsend('vault_forget', { id: m.id }) }))))
      : [el('li', { className: 'empty', textContent: vp.q ? 'Nothing in the vault matches.' : 'The vault is empty.' })]));
  }
  // Pages over the stage: vault or knowledge (one at a time).
  let page = null;
  const smooth = (go) => (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition(go) : go());
  function setPage(p) {
    page = p; vp.open = p === 'vault';
    $('vaultpage').hidden = p !== 'vault'; $('knowpage').hidden = p !== 'knowledge';
    $('agentpage').hidden = p !== 'agents'; $('d-agents').setAttribute('aria-pressed', String(p === 'agents'));
    if (p === 'agents') send({ type: 'net_state' });
    $('d-vault').setAttribute('aria-pressed', String(p === 'vault')); $('d-know').setAttribute('aria-pressed', String(p === 'knowledge'));
    body.classList.toggle('vault-open', !!p);
    if (p === 'vault') { vsend('vault_query'); setTimeout(() => $('vp-q').focus(), 50); }
    if (p === 'knowledge') send({ type: 'knowledge_topics' });
  }
  const setVault = (open) => setPage(open ? 'vault' : null);
  $('d-vault').onclick = () => smooth(() => setPage(page === 'vault' ? null : 'vault'));
  $('d-know').onclick = () => smooth(() => setPage(page === 'knowledge' ? null : 'knowledge'));
  $('d-agents').onclick = () => smooth(() => setPage(page === 'agents' ? null : 'agents'));
  // ---- Agent network page: renders only what the engine reports ----
  const ap = { net: null, sel: null, div: '' };
  const DOT = { working: 'w', queued: 'q', awaiting_approval: 'a', idle: 'i', disabled: 'd' };
  const fmtMs = (ms) => (ms == null ? '—' : ms < 60e3 ? `${Math.round(ms / 1000)}s` : `${Math.round(ms / 60e3)}m`);
  function renderNet(m) {
    if (m.error) $('ap-stat').textContent = m.error;
    const n = m.state; if (!n) return; ap.net = n;
    const working = n.agents.filter((a) => a.status === 'working').length, queued = n.agents.filter((a) => a.status === 'queued').length;
    $('ap-stat').textContent = `${n.agents.length} agents · ${n.agents.filter((a) => a.enabled).length} enabled · ${working} working · ${queued} queued · ${n.usage.tokens.toLocaleString()} tokens · ${n.memory.verified}/${n.memory.total} knowledge verified${n.preview ? ' · PREVIEW' : ''}`;
    $('ap-pause').textContent = n.paused ? 'Resume' : 'Pause';
    const divs = [...new Set(n.agents.map((a) => a.division))];
    $('ap-divs').replaceChildren(el('button', { type: 'button', className: `chip${ap.div ? '' : ' on'}`, textContent: 'All', onclick: () => { ap.div = ''; renderNet({ state: ap.net }); } }),
      ...divs.map((d) => { const ag = n.agents.filter((a) => a.division === d), w = ag.filter((a) => a.status === 'working').length;
        return el('button', { type: 'button', className: `chip${ap.div === d ? ' on' : ''}`, onclick: () => { ap.div = ap.div === d ? '' : d; renderNet({ state: ap.net }); } }, el('span', { textContent: d }), el('b', { textContent: w ? ` ${w}●` : ` ${ag.length}` })); }));
    const q = $('ap-q').value.trim().toLowerCase(), st = $('ap-status').value;
    const list = n.agents.filter((a) => (!ap.div || a.division === ap.div) && (!st || a.status === st) && (!q || `${a.no} ${a.name} ${a.description} ${a.taskTypes.join(' ')} ${a.assignment?.title ?? ''}`.toLowerCase().includes(q)));
    $('ap-grid').replaceChildren(...(list.length ? list.map((a) => el('li', {}, el('button', { type: 'button', className: `ap-card s-${DOT[a.status]}${ap.sel === a.no ? ' on' : ''}`, onclick: () => { ap.sel = a.no; send({ type: 'net_agent', agent: a.no }); renderNet({ state: ap.net }); } },
      el('span', { className: 'no', textContent: a.no }), el('span', { className: 'nm', textContent: a.name }), el('span', { className: 'dv', textContent: a.assignment ? a.assignment.title : a.division })))) : [el('li', { className: 'empty', textContent: 'No agent matches.' })]));
    $('ap-objs').replaceChildren(...(n.objectives.length ? n.objectives.map((o) => el('li', { className: `ap-obj o-${o.status}` },
      el('div', { className: 'oh' }, el('b', { textContent: `#${o.id} ${o.status}` }), el('span', { textContent: o.text.slice(0, 90) }), o.status === 'running' ? el('button', { type: 'button', className: 'chip', textContent: 'Cancel', onclick: () => send({ type: 'net_cancel', objective: o.id }) }) : ''),
      netGraph(o, n),
      ...o.tasks.filter((t) => t.status === 'awaiting_approval').map((t) => el('div', { className: 'gate' }, el('span', { textContent: `Task ${t.id} needs your approval: ${t.summary ?? t.title}` }),
        el('button', { type: 'button', className: 'chip on', textContent: 'Approve', onclick: () => send({ type: 'net_approve', task: t.id, yes: true }) }), el('button', { type: 'button', className: 'chip', textContent: 'Decline', onclick: () => send({ type: 'net_approve', task: t.id, yes: false }) }))))) : [el('li', { className: 'empty', textContent: 'No objectives yet. Give the network one above.' })]));
    $('ap-msgs').replaceChildren(...(n.messages.length ? n.messages.slice(0, 14).map((x) => el('li', {}, el('span', { className: 'when', textContent: ago(x.at) }), el('span', { className: 'what', textContent: `${x.sender} → ${x.recipient} · ${x.type}${x.confidence != null ? ` · ${Math.round(x.confidence * 100)}%` : ''}: ${x.context.slice(0, 120)}` }))) : [el('li', { className: 'empty', textContent: 'No messages yet.' })]));
    $('ap-errs').replaceChildren(...(n.errors.length ? n.errors.map((e) => el('li', {}, el('span', { className: 'what', textContent: `#${e.objective} · ${e.agent} ${e.title}: ${e.error}` }))) : [el('li', { className: 'empty', textContent: 'None.' })]));
    if (m.agent) renderAgent(m.agent);
  }
  // Collaboration network: tasks as nodes, dependencies as lines, coloured by real status.
  function netGraph(o, n) {
    const ts = o.tasks; if (!ts.length) return '';
    const W = 300, H = 40 + 18 * Math.ceil(ts.length / 4), pos = new Map();
    const depth = (t) => (t.deps.length ? 1 + Math.max(...t.deps.map((d) => depth(ts.find((x) => x.id === d) ?? { deps: [] }))) : 0);
    const cols = new Map(); ts.forEach((t) => { const d = depth(t); cols.set(d, [...(cols.get(d) ?? []), t]); });
    const nc = cols.size; [...cols].forEach(([d, list]) => list.forEach((t, i) => pos.set(t.id, [20 + (d * (W - 40)) / Math.max(1, nc - 1), 18 + (i * (H - 30)) / Math.max(1, list.length - 1 || 1)])));
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.classList.add('ap-graph');
    for (const t of ts) for (const d of t.deps) { const a = pos.get(d), b = pos.get(t.id); if (!a || !b) continue; const l = document.createElementNS(ns, 'line'); l.setAttribute('x1', a[0]); l.setAttribute('y1', a[1]); l.setAttribute('x2', b[0]); l.setAttribute('y2', b[1]); svg.append(l); }
    for (const t of ts) { const [x, y] = pos.get(t.id), c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', 6); c.setAttribute('class', `t-${t.status}`);
      const ti = document.createElementNS(ns, 'title'); ti.textContent = `${n.agents.find((a) => a.no === t.agent)?.name ?? t.agent}: ${t.title} (${t.status})`; c.append(ti); svg.append(c); }
    return svg;
  }
  function renderAgent(a) {
    const m = a.metrics, p = a.profile ?? {};
    $('ap-profile').replaceChildren(el('h3', { textContent: `${a.no} · ${a.name}` }), el('p', { className: 'sub', textContent: `${a.division} · ${a.status}` }),
      el('p', { textContent: p.mission ?? a.description }),
      el('p', { className: 'kv', textContent: `Does: ${(a.taskTypes ?? []).join(', ')} · Models: ${(a.models ?? []).join(' → ')} · Timeout ${fmtMs(p.timeoutMs)} · Retries ${p.retry?.max ?? 0}` }),
      el('p', { className: 'kv', textContent: `Tools: ${(a.tools ?? []).join(', ')}` }),
      el('p', { className: 'kv', textContent: m ? `${m.assignments} assignments · ${m.success} done · ${m.failed} failed · avg ${fmtMs(m.avgMs)} · ${m.retries} retries · ${m.tokens.toLocaleString()} tokens · feedback ${m.feedback >= 0 ? '+' : ''}${m.feedback} · ${m.verified} verified` : 'No finished work yet, so no metrics.' }),
      el('div', { className: 'row' }, el('button', { type: 'button', className: 'chip', textContent: a.enabled ? 'Disable' : 'Enable', onclick: () => send({ type: 'net_enable', agent: a.no, on: !a.enabled }) })),
      el('ul', { className: 'hist' }, ...((a.history ?? []).length ? a.history.map((h) => el('li', { textContent: `#${h.objective} · ${h.title} · ${h.status}${h.error ? `: ${h.error}` : ''}` })) : [el('li', { className: 'empty', textContent: 'No history yet.' })])));
  }
  $('ap-q').addEventListener('input', () => ap.net && renderNet({ state: ap.net }));
  $('ap-status').addEventListener('change', () => ap.net && renderNet({ state: ap.net }));
  $('ap-pause').onclick = () => send({ type: ap.net?.paused ? 'net_resume' : 'net_pause' });
  $('ap-form').addEventListener('submit', (e) => { e.preventDefault(); const t = $('ap-obj').value.trim(); if (!t) return; send({ type: 'net_submit', objective: t, mode: $('ap-mode').value }); $('ap-obj').value = ''; });
  // ---------------------------------------------------------------- Knowledge page
  let kTopic = null;
  function renderTopics(r) {
    $('kp-stat').textContent = `${r.topics.length} topic${r.topics.length === 1 ? '' : 's'}${r.due ? ` · ${r.due} due for re-check` : ''}`;
    $('kp-topics').replaceChildren(...(r.topics.length ? r.topics.map((t) => el('li', {}, el('button', { type: 'button', className: `kp-topic${t.topic === kTopic ? ' on' : ''}`, onclick: () => { kTopic = t.topic; send({ type: 'knowledge_topic', topic: t.topic }); for (const b of $('kp-topics').querySelectorAll('.kp-topic')) b.classList.toggle('on', b.dataset.t === t.topic); }, 'data-t': t.topic },
      el('span', { className: 'kt-name', textContent: t.topic }),
      el('span', { className: 'kt-meta', textContent: `${t.findings} finding${t.findings === 1 ? '' : 's'} · ${t.publishers} source${t.publishers === 1 ? '' : 's'}${t.contradictions ? ` · ${t.contradictions} contra` : ''}` }))))
      : [el('li', { className: 'empty', textContent: 'No research saved yet. Ask ULTRON to research something, or wait for the World briefing.' })]));
  }
  function renderTopic(r) {
    const day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    $('kp-detail').replaceChildren(
      el('h3', { textContent: r.topic }),
      el('p', { className: `kp-badge${r.singleSource ? ' warn' : ''}`, textContent: r.singleSource ? `Single source: only ${r.sources} independent source${r.sources === 1 ? '' : 's'}` : `${r.sources} independent sources` }),
      el('ul', { className: 'kp-claims' }, r.claims.map((c) => el('li', { className: `claim ${c.stance}${c.stale ? ' stale' : ''}` },
        el('p', { textContent: c.claim }),
        el('div', { className: 'claim-foot' },
          el('span', { textContent: [c.publisher, c.published && `published ${c.published}`, `retrieved ${day(c.retrieved)}`, c.stance !== 'supports' && c.stance, c.stale && 'needs re-check'].filter(Boolean).join(' · ') }),
          el('a', { href: c.url, rel: 'noreferrer', textContent: 'Source', onclick: (e) => { if (TAURI) { e.preventDefault(); send({ type: 'open_url', url: c.url }); } } }))))));
  }
  // ---------------------------------------------------------------- Command palette (Ctrl+K)
  const COMMANDS = [
    ['Core view', () => { setPage(null); setMode('face'); }], ['Command Center', () => { setPage(null); setMode('command'); }],
    ['Memory Vault', () => setPage('vault')], ['Knowledge', () => setPage('knowledge')], ['Agent network', () => setPage('agents')],
    ['Ask ULTRON', () => act('ask', true)], ['Look at an area', () => act('snap', true)], ['Show my list', () => act('list', true)],
    ['New chat', () => act('new')], ['Stop', () => act('stop')], ['Run self-check', () => send({ type: 'self_check' })],
    ['Theme: Arc (teal and amber)', () => window.UltronTheme.set('arc')], ['Theme: Crimson', () => window.UltronTheme.set('crimson')],
    ['Settings', () => { location.href = '../panel/index.html'; }],
  ];
  let palSel = 0, palItems = [];
  function palRender() {
    const q = $('pal-q').value.trim().toLowerCase();
    palItems = COMMANDS.filter(([n]) => n.toLowerCase().includes(q));
    if (q.length > 1) palItems.push([`Search memories for "${$('pal-q').value.trim()}"`, () => { setPage('vault'); vp.q = $('pal-q').value.trim(); $('vp-q').value = vp.q; vsend('vault_query'); }]);
    palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
    $('pal-list').replaceChildren(...palItems.map(([n, fn], i) => el('li', { role: 'option', ariaSelected: String(i === palSel), className: i === palSel ? 'sel' : '', textContent: n, onclick: () => { palClose(); fn(); } })));
  }
  const palOpen = () => { $('palette').hidden = false; $('pal-q').value = ''; palSel = 0; palRender(); $('pal-q').focus(); };
  const palClose = () => { $('palette').hidden = true; };
  $('pal-q').addEventListener('input', () => { palSel = 0; palRender(); });
  $('pal-q').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { palSel = Math.min(palSel + 1, palItems.length - 1); palRender(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { palSel = Math.max(palSel - 1, 0); palRender(); e.preventDefault(); }
    else if (e.key === 'Enter') { const it = palItems[palSel]; palClose(); it?.[1](); }
    else if (e.key === 'Escape') { palClose(); e.stopPropagation(); }
  });
  $('palette').addEventListener('click', (e) => { if (e.target === $('palette')) palClose(); });

  // Actions.
  $('d-ask').onclick = () => act('ask', true);
  $('d-snap').onclick = () => act('snap', true);
  $('d-list').onclick = () => act('list', true);
  $('d-new').onclick = () => act(state?.busy ? 'stop' : 'new');
  $('d-mode').onclick = () => setMode(mode === 'command' ? 'face' : 'command');
  $('to-settings').onclick = () => { location.href = `../panel/index.html${TAURI ? '' : location.search}`; };
  $('close').onclick = hide;
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if ($('palette').hidden) palOpen(); else palClose(); return; }
    if (e.key === 'Escape') { if (!$('palette').hidden) palClose(); else if (page) setPage(null); else hide(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === '.') setMode(mode === 'command' ? 'face' : 'command');
  });

  window.UltronActions = { ask: () => act('ask', true), toggleMode: () => setMode(mode === 'command' ? 'face' : 'command') };
  // Telemetry for the bar, every 2 s while visible.
  setInterval(() => { if (state && !document.hidden) send({ type: 'telemetry' }); }, 2000);
  const setTele = () => {
    window.UltronHUD?.setReadouts({ cpu: tele?.cpu?.pct ?? null, ram: tele?.ram?.pct ?? null, up: tele?.appUptimeS != null ? `${Math.floor(tele.appUptimeS / 3600)}h${String(Math.floor(tele.appUptimeS / 60) % 60).padStart(2, '0')}` : null });
    $('cpu').textContent = tele?.cpu?.pct == null ? '—' : `${Math.round(tele.cpu.pct)}%`;
    $('ram').textContent = tele?.ram?.pct == null ? '—' : `${Math.round(tele.ram.pct)}%`;
  };

  // Intake: translate real changes in the app's state into the core's flare. Nothing here is invented:
  // each pulse is a measured delta (tokens used, memories saved, research topics, actions logged).
  const seen = { tokens: null, mem: null, recent: null, topics: null, status: '' };
  const pulse = (amt, label) => window.UltronHUD?.intake?.(amt, label);
  function intakeFrom(s) {
    const tok = s.usage?.tokens ?? null, mem = s.vault?.total ?? null, rec = s.recent?.[0]?.at ?? null, st = s.busy ? String(s.status?.text ?? '') : '';
    if (seen.tokens != null && tok > seen.tokens) pulse(Math.min(0.8, (tok - seen.tokens) / 4000), `${tok - seen.tokens} tokens`);
    if (seen.mem != null && mem > seen.mem) pulse(0.6, `${mem - seen.mem} new memor${mem - seen.mem === 1 ? 'y' : 'ies'}`);
    if (seen.recent != null && rec && rec !== seen.recent) pulse(0.35, (s.recent[0].text || 'activity').slice(0, 40));
    if (st && st !== seen.status) pulse(0.25, st.slice(0, 40));
    Object.assign(seen, { tokens: tok, mem, recent: rec, status: st });
  }
  window.__panel = (m) => {
    if (m.kind === 'telemetry') { tele = m.t; setTele(); }
    else if (m.kind === 'vault') renderVault(m);
    else if (m.kind === 'knowledge') { if (seen.topics != null && m.topics?.length > seen.topics) pulse(0.7, 'new research'); seen.topics = m.topics?.length ?? 0; renderTopics(m); }
    else if (m.kind === 'knowledge_topic') renderTopic(m);
    else if (m.kind === 'network') renderNet(m);
    else if (m.kind === 'state') { state = m.state; intakeFrom(state); render(); }
  };
  window.__panelOpen = () => { body.classList.remove('shut'); };
  window.__panelShut = () => { body.classList.add('shut'); };

  window.UltronHUD?.mount($('face'));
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
      projects: [{ name: 'trading bot', status: 'active', goal: 'Paper trading on NQ' }, { name: 'what if channel', status: 'paused' }],
      commitments: [{ id: 'c1', text: 'Review ULTRON vault patch', when: 'Today 18:00' }],
      jobs: [{ id: 'j1', title: 'Nightly memory maintenance', next: '03:00', paused: false }],
      connections: [{ name: 'github', state: 'needs-login', toolCount: 0 }, { name: 'files', state: 'connected', toolCount: 12 }],
      capabilities: [{ name: 'Memory Vault', status: 'working', detail: '12 current memories' }, { name: 'Chat model', status: 'working' }, { name: 'Claude Code harness', status: 'missing', detail: 'needs a Claude sign-in' }, { name: 'Voice (speech in)', status: 'degraded', detail: 'speech model downloading' }],
      vault: { total: 14, current: 12, past: 2, outcomes: { total: 37, successRate: 0.92, avgMs: 4100 } },
      usage: { tokens: 31240 }, usageTotals: { week: { tokens: 1_420_000 } },
      usageHistory: [8, 0, 12, 41, 27, 5, 0, 19, 64, 38, 22, 0, 47, 31].map((k, i) => ({ day: `d${i}`, tokens: k * 1000 })),
    } });
    window.__panel({ kind: 'telemetry', t: { cpu: { pct: 7 }, ram: { pct: 41 }, appUptimeS: 7260 } });
    if (q.get('mode')) setMode(q.get('mode'), false);
    const sample = [{ id: 'm1', kind: 'preference', content: 'Prefers to be called Sir', statedBy: 'user', confidence: 1, validFrom: at - 864e5 * 3, pinned: true, key: 'address', source: 'chat' },
      { id: 'm2', kind: 'project', content: 'The trading bot paper-trades NQ futures', statedBy: 'user', confidence: 1, validFrom: at - 864e5, key: 'bot instrument', source: 'chat', project: 'trading-bot' },
      { id: 'm3', kind: 'project', content: 'The trading bot paper-trades ES futures', statedBy: 'user', confidence: 1, validFrom: at - 864e5 * 9, validTo: at - 864e5, key: 'bot instrument', source: 'chat' },
      { id: 'm4', kind: 'research', content: 'Example finding with its publisher, URL and date', statedBy: 'inferred', confidence: 0.5, validFrom: at - 36e5, source: 'World briefing' }];
    const realSend = send;
    const ktopics = [{ topic: 'news 2026-12-04 chip export rules', findings: 3, publishers: 2, contradictions: 0 }, { topic: 'nq futures margin', findings: 2, publishers: 1, contradictions: 1 }];
    window.__previewVault = (msg) => {
      if (msg.type?.startsWith('net_')) { import('../tauri/sidecar/legion.mjs').then(({ LEGION }) => window.__panel({ kind: 'network', state: { preview: true, paused: false, agents: LEGION.map((a) => ({ no: a.no, id: a.id, name: a.label, division: a.division, description: a.description, enabled: true, taskTypes: a.taskTypes, tools: a.tools, models: a.models, status: 'idle', assignment: null, metrics: null })), objectives: [], messages: [], errors: [], usage: { tokens: 0, tasks: 0 }, memory: { total: 0, verified: 0 } }, ...(msg.type === 'net_agent' ? { agent: (() => { const a = LEGION.find((x) => x.no === msg.agent); return { no: a.no, name: a.label, division: a.division, status: 'idle', enabled: true, taskTypes: a.taskTypes, tools: a.tools, models: a.models, metrics: null, profile: a, history: [] }; })() } : {}) })); return; }
      if (msg.type === 'knowledge_topics') return window.__panel({ kind: 'knowledge', topics: ktopics, due: 1 });
      if (msg.type === 'knowledge_topic') return window.__panel({ kind: 'knowledge_topic', topic: msg.topic, sources: 1, singleSource: true, claims: [{ claim: 'Example finding saved by the research engine', url: 'https://example.com', publisher: 'example.com', published: '2026-12-03', retrieved: at, stance: 'supports' }, { claim: 'An example of a contradicting source', url: 'https://example.org', publisher: 'example.org', retrieved: at - 864e5 * 40, stance: 'contradicts', stale: true }] }); const items = sample.filter((m) => (msg.history || !m.validTo) && (!msg.kind || m.kind === msg.kind) && (!msg.q || m.content.toLowerCase().includes(msg.q.toLowerCase()))); window.__panel({ kind: 'vault', items, stats: { current: 3, past: 1 }, note: msg.type === 'vault_query' ? '' : 'Preview only: nothing was changed.' }); };
    if (q.get('vault')) setVault(true);
    if (q.get('page')) setPage(q.get('page'));
  }
})();
