// ULTRON environment: the living layer behind the glass (layer 1 of 3: environment, ULTRON, interface).
// Slow drifting light fields, sparse luminous particles with depth, gentle pointer parallax and faint crimson
// reflections, drawn on one 2D canvas. It follows the app's real state only (UltronEnv.setState, called from the
// same place the core gets its state): calmer and dimmer at idle, a little faster and warmer when working,
// desaturated on error. Cheap by design: 30 fps when idle, 60 when active, paused when the window is hidden,
// a still frame under reduced motion.
(() => {
  const MOODS = {
    idle:        { speed: 0.35, glow: 0.55, warm: 0.55, fps: 30 },
    thinking:    { speed: 1.0,  glow: 0.85, warm: 0.8,  fps: 60 },
    researching: { speed: 0.8,  glow: 0.75, warm: 0.7,  fps: 60 },
    executing:   { speed: 1.2,  glow: 0.95, warm: 0.9,  fps: 60 },
    agents:      { speed: 0.9,  glow: 0.8,  warm: 0.75, fps: 60 },
    error:       { speed: 0.2,  glow: 0.35, warm: 0.15, fps: 30 },
  };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas');
  canvas.className = 'uenv';
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d', { alpha: false });
  let w = 0, h = 0, dpr = 1, t = 0, last = 0, raf = 0;
  let mood = MOODS.idle, target = MOODS.idle;
  const px = { x: 0, y: 0, tx: 0, ty: 0 };

  // Light fields: big soft blobs on slow Lissajous paths. Hue 350 = crimson, 220 = cold steel.
  const FIELDS = [
    { hue: 352, sat: 85, r: 0.55, ax: 0.32, ay: 0.22, fx: 0.07, fy: 0.05, ph: 0, a: 0.20 },
    { hue: 220, sat: 12, r: 0.65, ax: 0.40, ay: 0.30, fx: 0.04, fy: 0.06, ph: 2, a: 0.08 },
    { hue: 345, sat: 90, r: 0.40, ax: 0.25, ay: 0.35, fx: 0.06, fy: 0.03, ph: 4, a: 0.14 },
    { hue: 0,   sat: 0,  r: 0.30, ax: 0.35, ay: 0.20, fx: 0.05, fy: 0.08, ph: 1, a: 0.05 },
  ];
  // Particles in 3 depth layers; deeper ones are smaller, dimmer, slower and move less with the pointer.
  let dots = [];
  const seed = () => {
    const n = Math.round(Math.min(140, (w * h) / 9000));
    dots = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), z: [0.3, 0.6, 1][Math.floor(Math.random() * 3)], tw: Math.random() * 6.28, red: Math.random() < 0.18 }));
  };
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = innerWidth; h = innerHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seed(); if (reduce.matches) draw(0);
  };

  const lerp = (a, b, k) => a + (b - a) * k;
  function draw(dt) {
    for (const k of ['speed', 'glow', 'warm']) mood[k] = lerp(mood[k], target[k], Math.min(1, dt * 1.5));
    t += dt * mood.speed;
    px.x = lerp(px.x, px.tx, Math.min(1, dt * 2)); px.y = lerp(px.y, px.ty, Math.min(1, dt * 2));
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#050506'; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    const m = Math.max(w, h);
    const th = window.UltronTheme?.current;
    for (const f of FIELDS) {
      const hue = th ? (f.hue === 352 || f.hue === 345 ? th.hue : f.hue === 220 ? th.accentHue : f.hue) : f.hue;
      const cx = w * (0.5 + f.ax * Math.sin(t * f.fx * 6.28 + f.ph)) - px.x * 18;
      const cy = h * (0.5 + f.ay * Math.cos(t * f.fy * 6.28 + f.ph)) - px.y * 18;
      const sat = f.sat * mood.warm, a = f.a * mood.glow;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, f.r * m);
      g.addColorStop(0, `hsla(${hue},${sat}%,45%,${a})`); g.addColorStop(1, `hsla(${hue},${sat}%,20%,0)`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    // A thin horizon of reflected light that slowly sweeps, like light across brushed metal.
    const sweep = h * (0.62 + 0.04 * Math.sin(t * 0.3));
    const s = ctx.createLinearGradient(0, sweep - 60, 0, sweep + 60);
    const hc = th ? th.primary.join(',') : '255,40,60';
    s.addColorStop(0, `rgba(${hc},0)`); s.addColorStop(0.5, `rgba(${hc},${0.05 * mood.glow * mood.warm})`); s.addColorStop(1, `rgba(${hc},0)`);
    ctx.fillStyle = s; ctx.fillRect(0, sweep - 60, w, 120);
    // Fine perspective grid on the floor and a slow light sweep across it: the space ULTRON sits in.
    ctx.globalCompositeOperation = 'source-over';
    const hz = h * 0.66, vx = w / 2 - px.x * 24;
    ctx.strokeStyle = `rgba(200,205,215,${0.035 * mood.glow})`; ctx.lineWidth = 1;
    for (let i = -12; i <= 12; i++) { ctx.beginPath(); ctx.moveTo(vx + i * w * 0.02, hz); ctx.lineTo(vx + i * w * 0.22, h); ctx.stroke(); }
    for (let j = 1; j <= 8; j++) { const y = hz + (h - hz) * Math.pow(j / 8, 2.2); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    const sx = ((t * 0.04) % 1.6 - 0.3) * w;
    const sg = ctx.createLinearGradient(sx - 120, 0, sx + 120, 0);
    sg.addColorStop(0, `rgba(${hc},0)`); sg.addColorStop(0.5, `rgba(${hc},${0.012 * mood.glow})`); sg.addColorStop(1, `rgba(${hc},0)`);
    ctx.fillStyle = sg; ctx.fillRect(sx - 120, hz, 240, h - hz);
    ctx.globalCompositeOperation = 'lighter';
    for (const d of dots) {
      d.y -= dt * 0.006 * d.z * mood.speed; if (d.y < -0.02) { d.y = 1.02; d.x = Math.random(); }
      const x = d.x * w + px.x * 30 * d.z, y = d.y * h + px.y * 30 * d.z;
      const a = (0.25 + 0.45 * d.z) * (0.6 + 0.4 * Math.sin(t * 2 + d.tw)) * mood.glow;
      ctx.fillStyle = d.red ? (th ? `rgba(${th.primary.join(',')},${a})` : `rgba(255,70,90,${a})`) : `rgba(220,226,235,${a * 0.8})`;
      const r = 0.5 + d.z * 1.1;
      ctx.fillRect(x - r / 2, y - r / 2, r, r);
    }
  }
  function frame(now) {
    raf = 0;
    if (document.hidden || reduce.matches) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    if (dt === 0 || dt >= 1 / target.fps - 0.002) { draw(dt); last = now; }
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (!raf && !document.hidden && !reduce.matches) { last = 0; raf = requestAnimationFrame(frame); } };

  addEventListener('resize', resize);
  addEventListener('pointermove', (e) => { px.tx = e.clientX / innerWidth - 0.5; px.ty = e.clientY / innerHeight - 0.5; }, { passive: true });
  document.addEventListener('visibilitychange', start);
  reduce.addEventListener?.('change', () => { resize(); start(); });
  const mount = () => { document.body.prepend(canvas); resize(); start(); };
  if (document.body) mount(); else addEventListener('DOMContentLoaded', mount);

  window.UltronEnv = { setState(name) { target = MOODS[name] ?? MOODS.idle; mood = { ...mood, fps: target.fps }; start(); } };
})();
