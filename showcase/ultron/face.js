// The ULTRON face: an original faceted metallic mask, built from 3D points and drawn on a 2D canvas with real
// perspective, per-facet lighting and painter's ordering. Crimson slit eyes, a forehead core, a centre seam,
// an orbit of pixel points and a scan band. Every motion is tied to a state from the app (UltronFace.setState):
// idle, listening, thinking, researching, executing, agents, speaking, waiting, error. Each state differs by
// motion and shape, not by colour alone. 30 fps idle, 60 active, paused when hidden, still under reduced motion.
(() => {
  // Half a face (x >= 0); the other half is mirrored. [x, y, z], y down, z towards the viewer.
  const H = [
    [0, -1.0, 0.35], [0.38, -0.92, 0.18], [0.64, -0.58, 0.02], [0, -0.56, 0.6], [0.3, -0.44, 0.44],
    [0.7, -0.18, -0.06], [0, -0.16, 0.72], [0.26, -0.12, 0.46], [0.52, 0.12, 0.3], [0.63, 0.36, -0.06],
    [0, 0.24, 0.8], [0.18, 0.32, 0.52], [0.43, 0.6, 0.14], [0, 0.55, 0.58], [0.2, 0.84, 0.3], [0, 1.0, 0.34],
  ];
  const T = [[0, 1, 3], [1, 4, 3], [1, 2, 4], [2, 5, 4], [3, 4, 6], [4, 7, 6], [4, 5, 7], [5, 8, 7], [5, 9, 8],
    [6, 7, 10], [7, 8, 11], [7, 11, 10], [8, 9, 12], [8, 12, 11], [10, 11, 13], [11, 12, 14], [11, 14, 13], [13, 14, 15]];
  const P = [...H, ...H.map(([x, y, z]) => [-x, y, z])];
  const M = (i) => (H[i][0] === 0 ? i : i + H.length); // mirrored index (centre points are shared)
  const TRIS = [...T, ...T.map(([a, b, c]) => [M(a), M(c), M(b)])];
  const EYE = [[0.11, -0.29, 0.52], [0.43, -0.35, 0.4], [0.47, -0.25, 0.4], [0.15, -0.2, 0.52]];
  const MOUTH = [[-0.17, 0.47, 0.58], [0.17, 0.47, 0.58]];

  const STATES = {
    idle:        { yaw: 0.10, spd: 0.25, eye: 0.55, eyeH: 1,    core: 0.4, scan: 0,   orbit: 0.15, fps: 30, label: 'Idle' },
    listening:   { yaw: 0.04, spd: 0.6,  eye: 1,    eyeH: 1.5,  core: 0.8, scan: 0,   orbit: 0.5,  fps: 60, label: 'Listening' },
    thinking:    { yaw: 0.14, spd: 0.9,  eye: 0.85, eyeH: 0.75, core: 1,   scan: 1,   orbit: 0.9,  fps: 60, label: 'Thinking' },
    researching: { yaw: 0.22, spd: 0.7,  eye: 0.8,  eyeH: 0.9,  core: 0.8, scan: 0.6, orbit: 1.3,  fps: 60, label: 'Researching' },
    executing:   { yaw: 0.06, spd: 1.2,  eye: 1,    eyeH: 0.6,  core: 1,   scan: 0.3, orbit: 1.6,  fps: 60, label: 'Executing' },
    agents:      { yaw: 0.12, spd: 0.8,  eye: 0.85, eyeH: 0.9,  core: 0.9, scan: 0.4, orbit: 1.1,  fps: 60, label: 'Agents working' },
    speaking:    { yaw: 0.08, spd: 0.7,  eye: 0.95, eyeH: 1.1,  core: 0.9, scan: 0,   orbit: 0.6,  fps: 60, label: 'Speaking' },
    planning:    { yaw: 0.08, spd: 0.8,  eye: 0.9,  eyeH: 0.8,  core: 0.95, scan: 0.5, orbit: 0.8,  fps: 60, label: 'Planning' },
    paused:      { yaw: 0.0,  spd: 0.08, eye: 0.4,  eyeH: 0.7,  core: 0.3, scan: 0,   orbit: 0.05, fps: 30, label: 'Paused' },
    sleep:       { yaw: 0.0,  spd: 0.05, eye: 0.12, eyeH: 0.35, core: 0.15, scan: 0,  orbit: 0.02, fps: 15, label: 'Asleep' },
    waiting:     { yaw: 0.02, spd: 0.4,  eye: 0.9,  eyeH: 1.2,  core: 0.7, scan: 0,   orbit: 0.3,  fps: 30, label: 'Waiting for you' },
    error:       { yaw: 0.0,  spd: 0.15, eye: 0.2,  eyeH: 0.5,  core: 0.15, scan: 0,  orbit: 0.05, fps: 30, label: 'Needs attention' },
  };
  const NUM = ['yaw', 'spd', 'eye', 'eyeH', 'core', 'scan', 'orbit'];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let canvas, ctx, w = 0, h = 0, dpr = 1, raf = 0, last = 0, t = 0, name = 'idle';
  let cur = { ...STATES.idle }, goal = STATES.idle;
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  const ORBIT = Array.from({ length: 64 }, (_, i) => ({ a: (i / 64) * Math.PI * 2, r: 1.18 + (i % 3) * 0.05, s: 0.6 + (i % 5) * 0.15 }));

  function project(p, yaw, pitch, S, cx, cy) {
    let [x, y, z] = p;
    const cY = Math.cos(yaw), sY = Math.sin(yaw), cP = Math.cos(pitch), sP = Math.sin(pitch);
    [x, z] = [x * cY + z * sY, -x * sY + z * cY];
    [y, z] = [y * cP - z * sP, y * sP + z * cP];
    const k = 3.2 / (3.2 - z); // perspective
    return [cx + x * S * k, cy + y * S * k, z];
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const rot = (p, yaw, pitch) => { let [x, y, z] = p; [x, z] = [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)]; [y, z] = [y * Math.cos(pitch) - z * Math.sin(pitch), y * Math.sin(pitch) + z * Math.cos(pitch)]; return [x, y, z]; };

  function draw(dt) {
    for (const k of NUM) cur[k] += (goal[k] - cur[k]) * Math.min(1, dt * 3);
    t += dt * cur.spd;
    look.x += (look.tx - look.x) * Math.min(1, dt * 2.5); look.y += (look.ty - look.y) * Math.min(1, dt * 2.5);
    ctx.clearRect(0, 0, w, h);
    const S = Math.min(w, h) * 0.34, cx = w / 2, cy = h / 2 + S * 0.02;
    const yaw = Math.sin(t * 0.8) * cur.yaw + look.x * 0.35 + (name === 'error' ? Math.sin(t * 40) * 0.004 : 0);
    const pitch = Math.sin(t * 0.55) * 0.05 + look.y * 0.2 + (name === 'waiting' ? 0.06 : 0);
    const light = norm([-0.4 + Math.sin(t * 0.3) * 0.3, -0.6, 0.8]);

    // Halo behind the head.
    const halo = ctx.createRadialGradient(cx, cy, S * 0.2, cx, cy, S * 1.6);
    halo.addColorStop(0, `rgba(200,16,46,${0.10 + 0.12 * cur.core})`); halo.addColorStop(1, 'rgba(200,16,46,0)');
    ctx.fillStyle = halo; ctx.fillRect(0, 0, w, h);


    // Segmented rings: three tilted ellipses behind the head, each turning at its own speed.
    const RINGS = [[1.32, 0.34, 1, 28], [1.48, 0.3, -0.6, 44], [1.62, 0.26, 0.35, 64]];
    RINGS.forEach(([R, tilt, dir, n], ri) => {
      for (let k = 0; k < n; k++) {
        const a0 = (k / n) * Math.PI * 2 + t * dir * 0.5 * (0.4 + cur.orbit), a1 = a0 + (Math.PI * 2 / n) * 0.62;
        const lit = name === 'planning' ? ((Math.floor(t * 6) + ri * 3) % n) === k : (k % (5 + ri)) === 0;
        ctx.beginPath();
        for (let j = 0; j <= 4; j++) {
          const a = a0 + (a1 - a0) * (j / 4);
          const p = rot([Math.cos(a) * R, Math.sin(a) * R * tilt, Math.sin(a) * R * 0.6], yaw * 0.4, 0.3);
          const x = cx + p[0] * S, y = cy + p[1] * S + S * 0.05;
          j ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.strokeStyle = lit ? `rgba(255,59,78,${0.35 + 0.5 * cur.core})` : `rgba(200,205,215,${0.08 + 0.06 * cur.orbit})`;
        ctx.lineWidth = lit ? 2 : 1.2; ctx.stroke();
      }
    });
    // Orbit of pixel points (behind half first, front half after the face).
    const orbitPts = ORBIT.map((o) => {
      const a = o.a + t * o.s * cur.orbit;
      const p = rot([Math.cos(a) * o.r, Math.sin(a) * o.r * 0.28 - 0.05, Math.sin(a) * o.r * 0.5], yaw * 0.5, 0.35);
      return [cx + p[0] * S, cy + p[1] * S, p[2]];
    });
    const dot = ([x, y, z]) => { const a = (0.25 + 0.5 * (z + 0.6)) * (0.3 + cur.orbit * 0.5); ctx.fillStyle = `rgba(255,${80 + 60 * (z > 0)},96,${Math.max(0, a)})`; const s = z > 0 ? 2 : 1.3; ctx.fillRect(x - s / 2, y - s / 2, s, s); };
    orbitPts.filter((p) => p[2] <= 0).forEach(dot);

    if (window.UltronFace.headless) { orbitPts.filter((p) => p[2] > 0).forEach(dot); drawVoice(); return; }
    // Facets.
    const pr = P.map((p) => project(p, yaw, pitch, S, cx, cy));
    const scanY = ((t * 0.35) % 1) * 2.4 - 1.2; // in face units
    const faces = TRIS.map((tri) => {
      const [a, b, c] = tri.map((i) => rot(P[i], yaw, pitch));
      const n = norm(cross(sub(b, a), sub(c, a)));
      const z = (a[2] + b[2] + c[2]) / 3, my = (P[tri[0]][1] + P[tri[1]][1] + P[tri[2]][1]) / 3;
      return { tri, n, z, my };
    }).sort((p, q) => p.z - q.z);
    for (const f of faces) {
      const lam = Math.max(0, f.n[0] * light[0] + f.n[1] * light[1] + f.n[2] * light[2]);
      const spec = Math.pow(lam, 18);
      const base = 12 + lam * 92 + spec * 150;
      const band = cur.scan * Math.max(0, 1 - Math.abs(f.my - scanY) * 5);
      const [A, B, C] = f.tri.map((i) => pr[i]);
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(C[0], C[1]); ctx.closePath();
      ctx.fillStyle = `rgb(${Math.min(255, base + band * 70) | 0},${Math.min(255, base * 1.03 + band * 8) | 0},${Math.min(255, base * 1.1 + band * 12) | 0})`;
      ctx.fill();
      ctx.strokeStyle = band > 0.05 ? `rgba(255,60,80,${0.25 + band * 0.6})` : 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1; ctx.stroke();
    }
    // Centre seam: crimson light running down the mask.
    const seam = [0, 3, 6, 10, 13, 15].map((i) => pr[i]);
    ctx.beginPath(); seam.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = `rgba(255,59,78,${0.25 + 0.35 * cur.core})`; ctx.lineWidth = 1.2; ctx.stroke();

    // Eyes: angular slits; height and brightness follow the state, with a slow blink at idle.
    const blink = name === 'idle' && (t % 7) < 0.12 ? 0.15 : 1;
    for (const side of [1, -1]) {
      const cyE = (EYE[0][1] + EYE[1][1] + EYE[2][1] + EYE[3][1]) / 4;
      const pts = EYE.map(([x, y, z]) => project([x * side, cyE + (y - cyE) * cur.eyeH * blink, z], yaw, pitch, S, cx, cy));
      ctx.save();
      ctx.shadowColor = 'rgba(255,40,60,0.9)'; ctx.shadowBlur = 18 * cur.eye;
      ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
      const g = ctx.createLinearGradient(pts[0][0], pts[0][1], pts[2][0], pts[2][1]);
      g.addColorStop(0, `rgba(255,235,238,${cur.eye})`); g.addColorStop(0.4, `rgba(255,59,78,${cur.eye})`); g.addColorStop(1, `rgba(140,8,24,${cur.eye * 0.9})`);
      ctx.fillStyle = g; ctx.fill(); ctx.restore();
    }
    // Mouth seam: pulses while speaking, a steady thin line otherwise.
    const [m0, m1] = MOUTH.map((p) => project(p, yaw, pitch, S, cx, cy));
    const talk = name === 'speaking' ? 0.5 + 0.5 * Math.abs(Math.sin(t * 9)) : 0.2;
    ctx.beginPath(); ctx.moveTo(m0[0], m0[1]); ctx.lineTo(m1[0], m1[1]);
    ctx.strokeStyle = `rgba(255,59,78,${talk})`; ctx.lineWidth = 1 + talk * 2; ctx.stroke();

    // Forehead core: a small diamond of light.
    const c = project([0, -0.62, 0.62], yaw, pitch, S, cx, cy), r = S * (0.03 + 0.012 * Math.sin(t * 3) * cur.core);
    ctx.save(); ctx.shadowColor = 'rgba(255,59,78,1)'; ctx.shadowBlur = 24 * cur.core;
    ctx.beginPath(); ctx.moveTo(c[0], c[1] - r * 1.6); ctx.lineTo(c[0] + r, c[1]); ctx.lineTo(c[0], c[1] + r * 1.6); ctx.lineTo(c[0] - r, c[1]); ctx.closePath();
    ctx.fillStyle = `rgba(255,${120 + 100 * cur.core},${130 + 90 * cur.core},${0.4 + 0.6 * cur.core})`; ctx.fill(); ctx.restore();

    orbitPts.filter((p) => p[2] > 0).forEach(dot);

    drawVoice();
  }
  // Voice band under the chin: active only while listening or speaking (driven by the app's voice state).
  function drawVoice() {
    const S = Math.min(w, h) * 0.34, cx = w / 2, cy = h / 2 + S * 0.02;
    if (name === 'listening' || name === 'speaking') {
      const y0 = cy + S * 1.32, wv = S * 1.1;
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const x = cx - wv / 2 + (wv * i) / 64, env = Math.sin((i / 64) * Math.PI);
        const amp = env * S * 0.05 * (0.5 + 0.5 * Math.sin(t * 7 + i * 0.6) * Math.cos(t * 3.1 + i * 0.23));
        i ? ctx.lineTo(x, y0 + amp) : ctx.moveTo(x, y0 + amp);
      }
      ctx.strokeStyle = 'rgba(255,59,78,0.7)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }

  function frame(now) {
    raf = 0;
    if (document.hidden || reduce.matches || !canvas.isConnected) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    if (dt === 0 || dt >= 1 / goal.fps - 0.002) { draw(dt); last = now; }
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (!raf && canvas && !document.hidden && !reduce.matches) { last = 0; raf = requestAnimationFrame(frame); } else if (reduce.matches && canvas) draw(1); };
  function resize() {
    if (!canvas) return;
    const r = canvas.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2);
    w = r.width; h = r.height; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); draw(0);
  }
  window.UltronFace = {
    STATES,
    mount(el) {
      canvas = el; ctx = el.getContext('2d');
      new ResizeObserver(resize).observe(el);
      addEventListener('pointermove', (e) => { look.tx = e.clientX / innerWidth - 0.5; look.ty = e.clientY / innerHeight - 0.5; }, { passive: true });
      document.addEventListener('visibilitychange', start);
      reduce.addEventListener?.('change', start);
      resize(); start();
    },
    setState(s) { name = STATES[s] ? s : 'idle'; goal = STATES[name]; window.UltronHead?.setState(name); start(); },
    get state() { return name; },
  };
})();
