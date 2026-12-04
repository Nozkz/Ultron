// ULTRON CORE for the panel: an original mechanical core (abstract concentric rings — metallic rings, crimson
// segments, orbital lines, a scanner, an inner energy source). It shows the app's real state only: setState is
// called from the panel's state, which the sidecar sends. One SVG is built once and reused across re-renders,
// so its animations never restart.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const C = 260;
  const LOOK = {
    idle:        { spd: 80, spd2: 120, breath: 6,   glow: 0.45, seg: 0.55 },
    thinking:    { spd: 12, spd2: 18,  breath: 1.4, glow: 0.95, seg: 1 },
    researching: { spd: 20, spd2: 26,  breath: 2.4, glow: 0.8,  seg: 0.9, scan: true },
    executing:   { spd: 10, spd2: 14,  breath: 0.9, glow: 1,    seg: 1, pulse: true },
    agents:      { spd: 16, spd2: 22,  breath: 2,   glow: 0.85, seg: 0.95 },
    error:       { spd: 200, spd2: 300, breath: 3,  glow: 0.3,  seg: 0.25, warn: true },
  };
  const polar = (r, deg) => { const a = ((deg - 90) * Math.PI) / 180; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  const arc = (r, a0, a1) => { const [x0, y0] = polar(r, a0), [x1, y1] = polar(r, a1); return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  const mk = (tag, attrs = {}, kids = []) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); kids.forEach((k) => n.append(k)); return n; };

  let root = null, svg = null, parts = null, current = null;
  function build() {
    root = document.createElement('div');
    root.className = 'ucore';
    svg = mk('svg', { viewBox: '0 0 520 520', 'aria-hidden': 'true' });
    const stop = (o, c, a) => mk('stop', { offset: o, 'stop-color': c, 'stop-opacity': a });
    const defs = mk('defs', {}, [
      mk('radialGradient', { id: 'uc-energy' }, [stop('0%', '#fff4f4', 0.95), stop('22%', '#ff3b4e', 0.9), stop('60%', '#7a0a1c', 0.55), stop('100%', '#050506', 0)]),
      mk('radialGradient', { id: 'uc-halo' }, [stop('55%', '#ff3b4e', 0), stop('72%', '#ff3b4e', 0.14), stop('100%', '#ff3b4e', 0)]),
      mk('linearGradient', { id: 'uc-metal', x1: 0, y1: 0, x2: 1, y2: 1 }, [stop('0%', '#f2f4f8', 1), stop('30%', '#8b9099', 1), stop('55%', '#2a2d33', 1), stop('80%', '#a7adb6', 1), stop('100%', '#3a3d44', 1)]),
      mk('linearGradient', { id: 'uc-dark', x1: 1, y1: 0, x2: 0, y2: 1 }, [stop('0%', '#5d626b', 1), stop('50%', '#15171b', 1), stop('100%', '#6b7079', 1)]),
      mk('linearGradient', { id: 'uc-scan', x1: 0, y1: 0, x2: 1, y2: 0 }, [stop('0%', '#ff3b4e', 0), stop('100%', '#ff3b4e', 0.45)]),
      mk('filter', { id: 'uc-bloom', x: '-50%', y: '-50%', width: '200%', height: '200%' }, [mk('feGaussianBlur', { stdDeviation: 6, result: 'b' }), mk('feMerge', {}, [mk('feMergeNode', { in: 'b' }), mk('feMergeNode', { in: 'SourceGraphic' })])]),
    ]);
    svg.append(defs, mk('circle', { cx: C, cy: C, r: 258, fill: 'url(#uc-halo)', class: 'uc-breathe' }));
    const ticks = mk('g', { class: 'uc-spin', opacity: 0.8 }, [mk('circle', { cx: C, cy: C, r: 236, fill: 'none', stroke: 'rgba(201,206,214,0.18)' })]);
    for (let a = 0; a < 360; a += 3) { const long = a % 30 === 0, [x0, y0] = polar(236, a), [x1, y1] = polar(long ? 222 : 230, a); ticks.append(mk('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: long ? 'rgba(230,233,238,0.55)' : 'rgba(201,206,214,0.22)', 'stroke-width': long ? 1.6 : 1 })); }
    const segs = mk('g', { class: 'uc-spin-rev', filter: 'url(#uc-bloom)' });
    for (let i = 0; i < 12; i++) segs.append(mk('path', { d: arc(206, i * 30 + 3, i * 30 + (i % 3 === 0 ? 22 : 12)), fill: 'none', stroke: '#ff3b4e', 'stroke-width': 5, 'stroke-linecap': 'round', class: i % 3 === 0 ? 'uc-seg uc-seg-hi' : 'uc-seg' }));
    const metal = mk('g', { class: 'uc-spin' }, [
      mk('circle', { cx: C, cy: C, r: 182, fill: 'none', stroke: 'url(#uc-metal)', 'stroke-width': 14 }),
      mk('circle', { cx: C, cy: C, r: 189, fill: 'none', stroke: 'rgba(255,255,255,0.25)', 'stroke-width': 0.8 }),
    ]);
    for (let a = 0; a < 360; a += 15) { const [x0, y0] = polar(176, a), [x1, y1] = polar(188, a); metal.append(mk('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: '#0b0c0f', 'stroke-width': 3 })); }
    const orbit = mk('g', { class: 'uc-spin-rev', opacity: 0.9 }, [
      mk('ellipse', { cx: C, cy: C, rx: 158, ry: 58, fill: 'none', stroke: 'rgba(201,206,214,0.16)', transform: `rotate(28 ${C} ${C})` }),
      mk('ellipse', { cx: C, cy: C, rx: 158, ry: 58, fill: 'none', stroke: 'rgba(201,206,214,0.12)', transform: `rotate(-34 ${C} ${C})` }),
      mk('circle', { cx: C + 158 * Math.cos(0.5), cy: C + 58 * Math.sin(0.5), r: 3, fill: '#ff3b4e', transform: `rotate(28 ${C} ${C})` }),
      mk('circle', { cx: C - 158 * Math.cos(1.1), cy: C - 58 * Math.sin(1.1), r: 2.4, fill: '#e6e9ee', transform: `rotate(-34 ${C} ${C})` }),
    ]);
    const scan = mk('g', { class: 'uc-sweep' }, [mk('path', { d: `M ${C} ${C} L ${C + 146} ${C} A 146 146 0 0 0 ${polar(146, 50)[0]} ${polar(146, 50)[1]} Z`, fill: 'url(#uc-scan)' })]);
    const energy = mk('g', { class: 'uc-breathe' }, [mk('circle', { cx: C, cy: C, r: 96, fill: 'url(#uc-energy)' })]);
    const warn = mk('g', { class: 'uc-warn' }, [
      mk('path', { d: `M ${C} ${C - 30} L ${C + 28} ${C + 20} L ${C - 28} ${C + 20} Z`, fill: 'none', stroke: '#ffb547', 'stroke-width': 3, 'stroke-linejoin': 'round' }),
      mk('line', { x1: C, y1: C - 12, x2: C, y2: C + 4, stroke: '#ffb547', 'stroke-width': 3, 'stroke-linecap': 'round' }),
      mk('circle', { cx: C, cy: C + 12, r: 2, fill: '#ffb547' }),
    ]);
    const pulse = mk('circle', { cx: C, cy: C, r: 150, fill: 'none', stroke: '#ff3b4e', 'stroke-width': 3, class: 'uc-pulse' });
    svg.append(ticks, segs, metal, orbit,
      mk('circle', { cx: C, cy: C, r: 150, fill: '#08090b' }), mk('circle', { cx: C, cy: C, r: 150, fill: 'none', stroke: 'url(#uc-dark)', 'stroke-width': 6 }),
      mk('circle', { cx: C, cy: C, r: 122, fill: 'none', stroke: 'rgba(255,255,255,0.06)', 'stroke-dasharray': '1 5', class: 'uc-spin-rev' }),
      scan, energy,
      mk('circle', { cx: C, cy: C, r: 34, fill: 'none', stroke: '#ff3b4e', 'stroke-opacity': 0.8, 'stroke-width': 2, filter: 'url(#uc-bloom)', class: 'uc-ring' }),
      mk('circle', { cx: C, cy: C, r: 10, fill: '#fff', class: 'uc-heart' }),
      mk('path', { d: arc(150, 290, 350), fill: 'none', stroke: 'rgba(255,255,255,0.35)', 'stroke-width': 1.5, 'stroke-linecap': 'round' }),
      pulse, warn);
    root.append(svg);
    parts = { scan, warn, pulse };
  }

  // Map the app's real status to a core state. busy text comes from what the agent is actually doing.
  function stateFrom(s) {
    if (!s) return 'error';
    if (s.status?.state === 'off' || !s.model) return 'error';
    if (!s.busy && s.status?.state !== 'busy') return 'idle';
    const t = String(s.status?.text ?? '').toLowerCase();
    if (/search|web|research|read|look/.test(t)) return 'researching';
    if (/click|open|typ|run|writ|edit|draw|press/.test(t)) return 'executing';
    if (/agent|job|routine/.test(t)) return 'agents';
    return 'thinking';
  }

  function setState(name) {
    if (!root) build();
    if (name === current) return;
    current = name;
    const L = LOOK[name] ?? LOOK.idle;
    root.dataset.state = name;
    root.style.setProperty('--spd', `${L.spd}s`); root.style.setProperty('--spd2', `${L.spd2}s`);
    root.style.setProperty('--breath', `${L.breath}s`); root.style.setProperty('--glow', L.glow); root.style.setProperty('--seg', L.seg);
    parts.scan.style.display = L.scan ? '' : 'none';
    parts.warn.style.display = L.warn ? '' : 'none';
    parts.pulse.style.display = L.pulse ? '' : 'none';
  }

  window.UltronCore = {
    node(appState) { setState(stateFrom(appState)); return root; },
    stateFrom,
  };
})();
