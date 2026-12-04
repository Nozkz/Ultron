// ULTRON's core in WebGL (three.js): a holographic sphere of particles joined into a living wireframe (plexus),
// an inner lattice, a bright heart, orbit arcs and data streams that flow in while ULTRON works. Motion, density
// of light and deformation follow the app's state. Colours come from theme.js.
import * as THREE from 'three';

const LOOK = {
  idle:        { spd: 0.18, wave: 0.03, heart: 0.8, lines: 0.35, streams: 0,   fps: 30 },
  listening:   { spd: 0.35, wave: 0.09, heart: 1.2, lines: 0.5,  streams: 0,   fps: 60 },
  thinking:    { spd: 0.7,  wave: 0.06, heart: 1.5, lines: 0.75, streams: 1,   fps: 60 },
  planning:    { spd: 0.55, wave: 0.05, heart: 1.3, lines: 0.85, streams: 0.6, fps: 60 },
  researching: { spd: 0.5,  wave: 0.05, heart: 1.2, lines: 0.6,  streams: 1,   fps: 60 },
  executing:   { spd: 0.9,  wave: 0.07, heart: 1.8, lines: 0.7,  streams: 0.8, fps: 60 },
  agents:      { spd: 0.6,  wave: 0.05, heart: 1.3, lines: 0.6,  streams: 0.6, fps: 60 },
  speaking:    { spd: 0.4,  wave: 0.11, heart: 1.4, lines: 0.55, streams: 0,   fps: 60 },
  waiting:     { spd: 0.2,  wave: 0.04, heart: 1.0, lines: 0.45, streams: 0,   fps: 30 },
  paused:      { spd: 0.04, wave: 0.01, heart: 0.4, lines: 0.2,  streams: 0,   fps: 20 },
  sleep:       { spd: 0.02, wave: 0.01, heart: 0.2, lines: 0.12, streams: 0,   fps: 15 },
  error:       { spd: 0.08, wave: 0.02, heart: 0.5, lines: 0.25, streams: 0,   fps: 30 },
};
const NUM = ['spd', 'wave', 'heart', 'lines', 'streams'];

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function mountCore(canvas, { count = 2400 } = {}) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' }); } catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50); camera.position.z = 4.2;
  scene.fog = new THREE.Fog(0x000000, 3.6, 6.2); // the back of the sphere fades: real depth
  const col = () => { const p = window.UltronTheme.current; return { p: new THREE.Color(`rgb(${p.primary.join(',')})`), a: new THREE.Color(`rgb(${p.accent.join(',')})`), h: new THREE.Color(`rgb(${p.hot.join(',')})`) }; };
  const group = new THREE.Group(); scene.add(group);
  const tex = glowTexture();

  // Particles on a Fibonacci sphere; each keeps its base direction for the deformation.
  const base = new Float32Array(count * 3), pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963 + (Math.random() - 0.5) * 0.35;
    const j = 1 + (Math.random() - 0.5) * 0.04;
    base.set([Math.cos(a) * r * j, y * j, Math.sin(a) * r * j], i * 3); seed[i] = Math.random() * 6.28;
  }
  const pCol = new Float32Array(count * 3);
  const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.045, map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.95, vertexColors: true, fog: true });
  group.add(new THREE.Points(pGeo, pMat));

  // Plexus: pairs of near neighbours, found once from the base layout (each point to its 3 nearest).
  const pairs = [];
  for (let i = 0; i < count; i++) {
    const best = [];
    for (let j = 0; j < count; j++) {
      if (j === i) continue;
      const dx = base[i * 3] - base[j * 3], dy = base[i * 3 + 1] - base[j * 3 + 1], dz = base[i * 3 + 2] - base[j * 3 + 2], d = dx * dx + dy * dy + dz * dz;
      if (best.length < 2) { best.push([d, j]); best.sort((a, b) => a[0] - b[0]); } else if (d < best[1][0]) { best[1] = [d, j]; best.sort((a, b) => a[0] - b[0]); }
    }
    for (const [, j] of best) if (i < j && Math.random() < 0.75) pairs.push(i, j);
  }
  const lPos = new Float32Array(pairs.length * 3);
  const lGeo = new THREE.BufferGeometry(); lGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3));
  const lMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
  group.add(new THREE.LineSegments(lGeo, lMat));

  // Inner lattice and heart.
  const lattice = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.42, 1)), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending }));
  group.add(lattice);
  const heart = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); heart.scale.setScalar(0.9); scene.add(heart);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35 })); halo.scale.setScalar(2.2); scene.add(halo);

  // Orbit arcs: three tilted dashed rings.
  const orbits = [0.0, 1.1, -0.7].map((tilt, k) => {
    const pts = []; for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * (1.28 + k * 0.07), 0, Math.sin(a) * (1.28 + k * 0.07))); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ dashSize: 0.06 + k * 0.03, gapSize: 0.05, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending }));
    l.computeLineDistances(); l.rotation.set(tilt, k * 0.6, tilt * 0.4); scene.add(l); return l;
  });

  // Data streams: short-lived particles flowing from the shell into the heart while working.
  const SN = 120, sPos = new Float32Array(SN * 3), sLife = new Float32Array(SN).map(() => Math.random()), sDir = Array.from({ length: SN }, () => new THREE.Vector3().randomDirection());
  const sGeo = new THREE.BufferGeometry(); sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const sMat = new THREE.PointsMaterial({ size: 0.05, map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  scene.add(new THREE.Points(sGeo, sMat));

  let pc = col();
  const paint = () => { const c = pc = col(); pMat.color.set(0xffffff); lMat.color.copy(c.p); lattice.material.color.copy(c.a); heart.material.color.copy(c.h); halo.material.color.copy(c.p); orbits.forEach((o, k) => o.material.color.copy(k === 1 ? c.a : c.p)); sMat.color.copy(c.h); };
  paint(); window.UltronTheme.on(paint);

  let w = 0, h = 0;
  const resize = () => { const r = canvas.getBoundingClientRect(); if (!r.width) return; w = r.width; h = r.height; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe(canvas); resize();

  let name = 'idle', goal = LOOK.idle; const cur = { ...LOOK.idle };
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => { look.tx = e.clientX / innerWidth - 0.5; look.ty = e.clientY / innerHeight - 0.5; }, { passive: true });
  // ---- interaction: drag to spin (with momentum), hover glow, click ripple, wheel zoom ----
  const spin = { vx: 0, vy: 0, drag: false, lx: 0, ly: 0, moved: 0 }, hover = new THREE.Vector3(), ripples = [];
  let hovering = false, zoom = 0, zoomGoal = 0;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), inv = new THREE.Matrix4();
  // Where a screen point meets the (unit) sphere, in the sphere's own space; null if it misses.
  function hit(e) {
    const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction, b = o.dot(d), c = o.lengthSq() - 1.08, disc = b * b - c;
    if (disc < 0) return null;
    const p = o.clone().addScaledVector(d, -b - Math.sqrt(disc));
    inv.copy(group.matrixWorld).invert(); return p.applyMatrix4(inv).normalize();
  }
  canvas.style.pointerEvents = 'auto'; canvas.style.cursor = 'grab'; canvas.title = 'Click to talk to ULTRON · drag to spin · double-click for the Command Center';
  canvas.addEventListener('pointerdown', (e) => { spin.drag = true; spin.lx = e.clientX; spin.ly = e.clientY; spin.moved = 0; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; });
  canvas.addEventListener('pointermove', (e) => {
    if (spin.drag) { const dx = e.clientX - spin.lx, dy = e.clientY - spin.ly; spin.vx = dx * 0.006; spin.vy = dy * 0.006; group.rotation.y += spin.vx; group.rotation.x += spin.vy; spin.lx = e.clientX; spin.ly = e.clientY; spin.moved += Math.abs(dx) + Math.abs(dy); }
    const p = hit(e); hovering = !!p; if (p) hover.copy(p); start();
  });
  canvas.addEventListener('pointerleave', () => { hovering = false; });
  canvas.addEventListener('pointerup', (e) => {
    spin.drag = false; canvas.style.cursor = 'grab';
    if (spin.moved < 6) { const p = hit(e); if (p) { ripples.push({ at: p.clone(), t0: performance.now() }); if (ripples.length > 4) ripples.shift(); } canvas.dispatchEvent(new CustomEvent('core-activate', { bubbles: true })); }
    start();
  });
  canvas.addEventListener('dblclick', () => canvas.dispatchEvent(new CustomEvent('core-open', { bubbles: true })));
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomGoal = Math.max(-0.9, Math.min(0.9, zoomGoal + e.deltaY * -0.0015)); start(); }, { passive: false });
  let t = 0, last = 0, raf = 0, surge = 0; // surge: real intake, decays on its own

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function draw(dt) {
    for (const k of NUM) cur[k] += (goal[k] - cur[k]) * Math.min(1, dt * 3);
    t += dt * (0.4 + cur.spd);
    look.x += (look.tx - look.x) * Math.min(1, dt * 2); look.y += (look.ty - look.y) * Math.min(1, dt * 2);
    const nowMs = performance.now();
    while (ripples.length && nowMs - ripples[0].t0 > 1800) ripples.shift();
    const P = pc.p, H = pc.h;
    for (let i = 0; i < count; i++) {
      const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
      const n = 0.6 * Math.sin(bx * 2.2 + t * 1.1 + seed[i] * 0.15) * Math.cos(by * 1.9 - t * 0.9) + 0.4 * Math.sin(seed[i] + t * 2.3);
      let r = 1 + cur.wave * 0.6 * n + (name === 'speaking' ? 0.04 * Math.sin(t * 12 + by * 6) : 0), glow = 0.8 + 0.3 * Math.sin(seed[i] * 3 + t * 2) + surge * 0.9 * Math.max(0, Math.sin(by * 9 - t * 8));
      for (const rp of ripples) {
        const age = (nowMs - rp.t0) / 1000, ang = Math.acos(Math.max(-1, Math.min(1, bx * rp.at.x + by * rp.at.y + bz * rp.at.z)));
        const front = Math.exp(-(((ang - age * 2.4) / 0.18) ** 2)) * Math.max(0, 1 - age / 1.8);
        r += 0.16 * front; glow += 2.6 * front;
      }
      if (hovering) { const d = (bx - hover.x) ** 2 + (by - hover.y) ** 2 + (bz - hover.z) ** 2; const hv = Math.exp(-d / 0.06); r += 0.09 * hv; glow += 2.2 * hv; }
      pos[i * 3] = bx * r; pos[i * 3 + 1] = by * r; pos[i * 3 + 2] = bz * r;
      const k = Math.min(1, glow), hot = Math.max(0, glow - 1);
      pCol[i * 3] = P.r * k + H.r * hot; pCol[i * 3 + 1] = P.g * k + H.g * hot; pCol[i * 3 + 2] = P.b * k + H.b * hot;
    }
    pGeo.attributes.color.needsUpdate = true;
    for (let k = 0; k < pairs.length; k++) { const s = pairs[k] * 3; lPos[k * 3] = pos[s]; lPos[k * 3 + 1] = pos[s + 1]; lPos[k * 3 + 2] = pos[s + 2]; }
    pGeo.attributes.position.needsUpdate = true; lGeo.attributes.position.needsUpdate = true;
    lMat.opacity = Math.min(1, cur.lines * 0.9);
    if (!spin.drag) { spin.vx *= Math.pow(0.04, dt); spin.vy *= Math.pow(0.04, dt); group.rotation.y += spin.vx + dt * cur.spd * 0.6; group.rotation.x += spin.vy; group.rotation.x += (look.y * 0.3 - group.rotation.x) * Math.min(1, dt * 0.6); }
    group.rotation.z = look.x * -0.12;
    zoom += (zoomGoal - zoom) * Math.min(1, dt * 6); camera.position.z = 4.2 - zoom;
    lattice.rotation.x -= dt * cur.spd; lattice.rotation.y += dt * cur.spd * 1.3;
    const beat = 1 + 0.08 * Math.sin(t * (name === 'executing' ? 9 : 3));
    surge *= Math.pow(0.5, dt); group.rotation.y += dt * surge * 2.5;
    heart.scale.setScalar(0.55 * cur.heart * beat * (1 + surge * 1.2)); heart.material.opacity = Math.min(1, 0.5 + 0.35 * cur.heart);
    halo.material.opacity = 0.28 + 0.16 * cur.heart;
    orbits.forEach((o, k) => { o.rotation.y += dt * cur.spd * (k % 2 ? -0.5 : 0.7); });
    for (let i = 0; i < SN; i++) {
      sLife[i] -= dt * (0.4 + Math.random() * 0.3);
      if (sLife[i] <= 0) { sLife[i] = 1; sDir[i].randomDirection(); }
      const r = cur.streams > 0.02 ? 1.3 * sLife[i] : 0;
      sPos[i * 3] = sDir[i].x * r; sPos[i * 3 + 1] = sDir[i].y * r; sPos[i * 3 + 2] = sDir[i].z * r;
    }
    sGeo.attributes.position.needsUpdate = true; sMat.opacity = cur.streams;
    renderer.render(scene, camera);
  }
  function frame(now) {
    raf = 0;
    if (document.hidden || !canvas.isConnected) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    const fps = surge > 0.03 || spin.drag || hovering || ripples.length || Math.abs(spin.vx) > 1e-4 ? 60 : goal.fps;
    if (dt === 0 || dt >= 1 / fps - 0.002) { draw(dt); last = now; }
    if (!reduce.matches) raf = requestAnimationFrame(frame);
  }
  const start = () => { if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };
  document.addEventListener('visibilitychange', start); start();
  return { intake(a) { surge = Math.min(1.5, surge + a); start(); }, setState(s) { name = LOOK[s] ? s : 'idle'; goal = LOOK[name]; start(); }, get state() { return name; } };
}
