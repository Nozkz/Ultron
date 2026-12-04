// The HUD around ULTRON's core (2D canvas): concentric segmented rings turning at their own speeds, tick scales,
// a radar sweep, cardinal markers, outer spokes with nodes, and live readouts (state, CPU, RAM, uptime) set by the
// app (UltronHUD.setReadouts). Everything moves with the real state (UltronHUD.setState). Without WebGL it also draws
// a lighter particle sphere in the middle, so the core never disappears.
(() => {
  const STATES = {
    idle:        { spd: 0.25, glow: 0.55, sweep: 0.0, fps: 30, label: 'STANDBY' },
    listening:   { spd: 0.6,  glow: 0.9,  sweep: 0.0, fps: 60, label: 'LISTENING' },
    thinking:    { spd: 1.0,  glow: 1.0,  sweep: 1.0, fps: 60, label: 'PROCESSING' },
    planning:    { spd: 0.8,  glow: 0.95, sweep: 0.7, fps: 60, label: 'PLANNING' },
    researching: { spd: 0.7,  glow: 0.85, sweep: 1.0, fps: 60, label: 'RESEARCHING' },
    executing:   { spd: 1.4,  glow: 1.0,  sweep: 0.6, fps: 60, label: 'EXECUTING' },
    agents:      { spd: 0.9,  glow: 0.9,  sweep: 0.5, fps: 60, label: 'AGENTS ACTIVE' },
    speaking:    { spd: 0.7,  glow: 0.95, sweep: 0.0, fps: 60, label: 'SPEAKING' },
    waiting:     { spd: 0.3,  glow: 0.8,  sweep: 0.0, fps: 30, label: 'AWAITING INPUT' },
    paused:      { spd: 0.06, glow: 0.35, sweep: 0.0, fps: 20, label: 'PAUSED' },
    sleep:       { spd: 0.03, glow: 0.2,  sweep: 0.0, fps: 15, label: 'SLEEP' },
    error:       { spd: 0.1,  glow: 0.45, sweep: 0.0, fps: 30, label: 'ATTENTION' },
  };
  const NUM = ['spd', 'glow', 'sweep'];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let canvas, ctx, w = 0, h = 0, dpr = 1, raf = 0, last = 0, t = 0, name = 'idle', goal = STATES.idle;
  const cur = { ...STATES.idle };
  let read = { cpu: null, ram: null, up: null, model: '' };
  const T = () => window.UltronTheme.current, C = (c, a) => window.UltronTheme.rgba(c, a);
  // Ring layout (radius as a share of the core radius R): [radius, segments, fill share, speed, width, colour]
  const RINGS = [
    [1.18, 64, 0.55, 0.20, 1.2, 'p'], [1.30, 3, 0.26, -0.35, 5, 'p'], [1.38, 120, 0.3, 0.08, 1, 'a'],
    [1.52, 24, 0.7, -0.12, 2, 'p'], [1.62, 1, 1, 0, 0.8, 'p'], [1.70, 9, 0.18, 0.22, 3, 'a'], [1.86, 180, 0.5, -0.04, 1, 'p'],
  ];
  // 2D fallback sphere (only when there is no WebGL core).
  let dots = null;
  const fib = (n) => Array.from({ length: n }, (_, i) => { const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r]; });

  // ---- Intake: the core only flares when real information comes in (tokens, memories, research, actions). ----
  let act = 0, actGoal = 0, intakeLabel = '';
  const motes = []; // particles falling into the core, one burst per real intake event
  function intake(amount, label) {
    actGoal = Math.min(1, actGoal + amount); if (label) intakeLabel = label;
    const n = Math.round(6 + 40 * Math.min(1, amount));
    for (let i = 0; i < n && motes.length < 260; i++) motes.push({ a: Math.random() * Math.PI * 2, r: 2.6 + Math.random() * 0.8, v: 0.6 + Math.random() * 0.9 });
    start();
  }
  // Original glyphs: strokes on a 3x3 grid, generated from a fixed seed (no real script is copied).
  let seedN = 7; const rnd = () => ((seedN = (seedN * 16807) % 2147483647) / 2147483647);
  const GLYPHS = Array.from({ length: 48 }, () => Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => [Math.floor(rnd() * 3), Math.floor(rnd() * 3), Math.floor(rnd() * 3), Math.floor(rnd() * 3)]));
  function glyph(x, y, ang, size, gi, col) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.beginPath();
    for (const [a, b, c, d] of GLYPHS[gi % GLYPHS.length]) { ctx.moveTo((a - 1) * size, (b - 1) * size); ctx.lineTo((c - 1) * size, (d - 1) * size); }
    ctx.strokeStyle = col; ctx.lineWidth = 1.3; ctx.lineCap = 'round'; ctx.stroke(); ctx.restore();
  }
  function arc(cx, cy, r, a0, a1, width, col) { ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.lineWidth = width; ctx.strokeStyle = col; ctx.stroke(); }
  function draw(dt) {
    for (const k of NUM) cur[k] += (goal[k] - cur[k]) * Math.min(1, dt * 3);
    t += dt * cur.spd;
    ctx.clearRect(0, 0, w, h);
    const th = T(), P = th.primary, A = th.accent;
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.2;
    const g = cur.glow;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    // soft bloom behind
    const bl = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 2.1);
    bl.addColorStop(0, C(P, 0.10 * g)); bl.addColorStop(0.6, C(P, 0.04 * g)); bl.addColorStop(1, C(P, 0));
    ctx.fillStyle = bl; ctx.fillRect(0, 0, w, h);
    // rings
    RINGS.forEach(([rr, n, fill, sp, lw, ck], ri) => {
      const col = ck === 'a' ? A : P, rad = R * rr, rot = t * sp * 1.6;
      if (n === 1) { arc(cx, cy, rad, 0, Math.PI * 2, lw, C(col, 0.25 * g)); return; }
      const step = (Math.PI * 2) / n;
      for (let k = 0; k < n; k++) {
        const a0 = rot + k * step, lit = name === 'planning' ? ((Math.floor(t * 8) + ri) % n) === k : false;
        arc(cx, cy, rad, a0, a0 + step * fill, lw, C(lit ? th.hot : col, (lit ? 0.95 : 0.35 + 0.25 * ((k * 7 + ri) % 3 === 0)) * g));
      }
    });
    // intake level eases toward its goal and decays on its own: no information, no flare
    actGoal *= Math.pow(0.55, dt); act += (actGoal - act) * Math.min(1, dt * 4);
    const busy = cur.sweep > 0.02 ? 0.25 : 0, E = Math.min(1, act + busy * 0.6);
    // radiant rays from the core: few and faint at rest, a burst while taking information in
    const nRays = 18 + Math.round(54 * E);
    for (let k = 0; k < nRays; k++) {
      const a = k * 2.399963 + t * 0.05 * (k % 2 ? 1 : -1), flick = 0.55 + 0.45 * Math.sin(t * 7 + k * 1.7);
      const r0 = R * 0.35, r1 = R * (1.1 + (0.4 + 1.3 * E) * ((k * 53) % 11) / 11) * (0.85 + 0.15 * flick);
      const gr = ctx.createLinearGradient(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      gr.addColorStop(0, C(th.hot, (0.10 + 0.35 * E) * flick)); gr.addColorStop(1, C(P, 0));
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineWidth = 0.8 + 1.6 * E * ((k % 5) === 0); ctx.strokeStyle = gr; ctx.stroke();
    }
    // the core's inner burst
    const cb = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * (0.5 + 0.5 * E));
    cb.addColorStop(0, C(th.hot, 0.25 + 0.45 * E)); cb.addColorStop(0.35, C(P, 0.12 + 0.25 * E)); cb.addColorStop(1, C(P, 0));
    ctx.fillStyle = cb; ctx.beginPath(); ctx.arc(cx, cy, R * (0.5 + 0.5 * E), 0, Math.PI * 2); ctx.fill();
    // two counter-rotating glyph rings; glyphs light in a travelling wave while information comes in
    [[2.18, 56, 0.06, R * 0.045], [1.0 * 1.24, 40, -0.09, R * 0.035]].forEach(([rr, n, sp, sz], ri) => {
      const rad = R * rr, rot = t * sp * (1 + 2 * E);
      arc(cx, cy, rad - sz * 1.9, 0, Math.PI * 2, 0.8, C(P, 0.25 * g + 0.3 * E)); arc(cx, cy, rad + sz * 1.9, 0, Math.PI * 2, 0.8, C(P, 0.25 * g + 0.3 * E));
      for (let k = 0; k < n; k++) {
        const a = rot + k * (Math.PI * 2 / n), wave = Math.max(0, Math.sin(k * 0.45 - t * 6 * (ri ? -1 : 1)));
        const lit = 0.22 + 0.35 * g * 0.5 + E * 0.9 * wave;
        glyph(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, a + Math.PI / 2, sz, k * 5 + ri * 17, C(lit > 0.8 ? th.hot : P, Math.min(1, lit)));
      }
    });
    // motes: each one is a piece of real intake travelling into the core
    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i]; m.r -= dt * m.v * (1 + E); if (m.r < 0.35) { motes.splice(i, 1); continue; }
      const x = cx + Math.cos(m.a) * R * m.r, y = cy + Math.sin(m.a) * R * m.r, tl = R * 0.12 * m.v;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(m.a) * tl, y + Math.sin(m.a) * tl); ctx.lineWidth = 1.6; ctx.strokeStyle = C(th.hot, Math.min(0.9, m.r < 1 ? m.r : 0.9)); ctx.stroke();
    }
    // tick scale on the outer ring
    for (let k = 0; k < 120; k++) {
      const a = k * Math.PI / 60 - t * 0.05, long = k % 10 === 0, r0 = R * 1.95, r1 = r0 + (long ? 10 : 4);
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineWidth = 1; ctx.strokeStyle = C(long ? A : P, (long ? 0.6 : 0.25) * g); ctx.stroke();
    }
    // outer spokes with nodes
    for (let k = 0; k < 28; k++) {
      const a = k * (Math.PI * 2 / 28) + 0.07 + Math.sin(k * 3.1) * 0.05, len = R * (0.18 + 0.22 * ((k * 37) % 7) / 7), r0 = R * 2.08;
      const x0 = cx + Math.cos(a) * r0, y0 = cy + Math.sin(a) * r0, x1 = cx + Math.cos(a) * (r0 + len), y1 = cy + Math.sin(a) * (r0 + len);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineWidth = 0.8; ctx.strokeStyle = C(k % 3 ? A : P, 0.35 * g); ctx.stroke();
      const pulse = 0.5 + 0.5 * Math.sin(t * 3 + k);
      ctx.fillStyle = C(k % 3 ? A : P, (0.5 + 0.4 * pulse) * g); ctx.beginPath(); ctx.arc(x1, y1, 1.8, 0, Math.PI * 2); ctx.fill();
    }
    // cardinal markers (chevrons)
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + t * 0.12, r = R * 1.45, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(-7, 4); ctx.lineTo(0, -6); ctx.lineTo(7, 4); ctx.lineWidth = 1.5; ctx.strokeStyle = C(P, 0.8 * g); ctx.stroke(); ctx.restore();
    }
    // radar sweep while working
    if (cur.sweep > 0.02) {
      const a = t * 2.2, grad = ctx.createConicGradient ? ctx.createConicGradient(a - 0.6, cx, cy) : null;
      if (grad) { grad.addColorStop(0, C(P, 0)); grad.addColorStop(0.09, C(P, 0.22 * cur.sweep)); grad.addColorStop(0.1, C(P, 0)); grad.addColorStop(1, C(P, 0));
        ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy, R * 1.9, 0, Math.PI * 2); ctx.arc(cx, cy, R * 1.12, 0, Math.PI * 2, true); ctx.fill('evenodd'); }
    }
    // voice band (listening / speaking)
    if (name === 'listening' || name === 'speaking') {
      for (let k = 0; k < 96; k++) {
        const a = k * Math.PI * 2 / 96, amp = (0.5 + 0.5 * Math.sin(t * 9 + k * 0.7) * Math.cos(t * 4.3 + k * 0.31)) * R * 0.12, r0 = R * 1.06;
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * (r0 + amp), cy + Math.sin(a) * (r0 + amp));
        ctx.lineWidth = 2; ctx.strokeStyle = C(P, 0.6); ctx.stroke();
      }
    }
    // 2D particle sphere only without the WebGL core
    if (!window.UltronHUD.cored) {
      dots ??= fib(500);
      const ry = t * 0.6;
      for (const [x, y, z] of dots) {
        const X = x * Math.cos(ry) + z * Math.sin(ry), Z = -x * Math.sin(ry) + z * Math.cos(ry), s = R * 0.95 * (1 + 0.03 * Math.sin(t * 3 + y * 5));
        ctx.fillStyle = C(Z > 0 ? th.hot : P, (0.25 + 0.6 * (Z + 1) / 2) * g); ctx.fillRect(cx + X * s - 1, cy + y * s - 1, 2, 2);
      }
    }
    ctx.restore();
    // readouts: live numbers only (— when unknown)
    if (w > 420) {
      ctx.font = `600 ${Math.max(10, R * 0.075)}px "Cascadia Mono", Consolas, monospace`; ctx.textAlign = 'center';
      ctx.fillStyle = C(P, 0.9); ctx.fillText(goal.label, cx, cy + R * 2.42);
      if (act > 0.06 && intakeLabel) { ctx.fillStyle = C(th.hot, Math.min(0.9, act * 2)); ctx.fillText(`INTAKE · ${intakeLabel}`, cx, cy + R * 2.6); }
      ctx.font = `500 ${Math.max(9, R * 0.06)}px "Cascadia Mono", Consolas, monospace`;
      const items = [['CPU', read.cpu == null ? '—' : `${Math.round(read.cpu)}%`], ['RAM', read.ram == null ? '—' : `${Math.round(read.ram)}%`], ['UP', read.up ?? '—']];
      items.forEach(([k, v], i) => { const a = -Math.PI / 2 - 0.5 + i * 0.5, r = R * 2.3; ctx.fillStyle = C(A, 0.85); ctx.fillText(`${k} ${v}`, cx + Math.cos(a) * r, cy + Math.sin(a) * r); });
    }
  }
  function frame(now) {
    raf = 0;
    if (document.hidden || !canvas.isConnected) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    const fps = motes.length || act > 0.05 ? 60 : goal.fps;
    if (dt === 0 || dt >= 1 / fps - 0.002) { draw(dt); last = now; }
    if (!reduce.matches || motes.length) raf = requestAnimationFrame(frame);
  }
  const start = () => { if (!raf && canvas && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };
  function resize() { const r = canvas.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2); w = r.width; h = r.height; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); draw(0); }
  window.UltronHUD = {
    STATES, cored: false,
    mount(el) { canvas = el; ctx = el.getContext('2d'); new ResizeObserver(resize).observe(el); document.addEventListener('visibilitychange', start); window.UltronTheme.on(() => draw(0)); resize(); start(); },
    setState(s) { name = STATES[s] ? s : 'idle'; goal = STATES[name]; window.UltronCore?.setState(name); start(); },
    setReadouts(r) { read = { ...read, ...r }; },
    intake(amount, label) { intake(amount, label); window.UltronCore?.intake?.(amount); },
    get activity() { return act; },
    get state() { return name; },
  };
})();
