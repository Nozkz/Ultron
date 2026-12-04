// ULTRON's head in real 3D (three.js, WebGL): the sculpted model in assets/ultron-head.glb with physical metal
// materials, emissive crimson eyes, core and seam, a scan line that travels the face while thinking, and lighting
// driven by the app's state. The 2D canvas (face.js) keeps the rings, orbit and voice band around it. If WebGL or
// the model is unavailable, nothing changes: face.js draws the whole face as before.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const LOOK = {
  idle:        { eye: 2.2, seam: 0.6, scan: 0,   sway: 0.12, spd: 0.25, rim: 3,  fps: 30 },
  listening:   { eye: 4.5, seam: 1.0, scan: 0,   sway: 0.05, spd: 0.6,  rim: 6,  fps: 60 },
  thinking:    { eye: 3.6, seam: 1.4, scan: 1,   sway: 0.10, spd: 0.9,  rim: 7,  fps: 60 },
  planning:    { eye: 3.4, seam: 1.6, scan: 0.7, sway: 0.08, spd: 0.8,  rim: 6,  fps: 60 },
  researching: { eye: 3.0, seam: 1.2, scan: 0.6, sway: 0.18, spd: 0.7,  rim: 6,  fps: 60 },
  executing:   { eye: 5.0, seam: 2.0, scan: 0.3, sway: 0.04, spd: 1.2,  rim: 9,  fps: 60 },
  agents:      { eye: 3.2, seam: 1.2, scan: 0.4, sway: 0.10, spd: 0.8,  rim: 6,  fps: 60 },
  speaking:    { eye: 4.0, seam: 1.0, scan: 0,   sway: 0.08, spd: 0.7,  rim: 6,  fps: 60 },
  waiting:     { eye: 3.0, seam: 0.8, scan: 0,   sway: 0.02, spd: 0.4,  rim: 4,  fps: 30 },
  paused:      { eye: 1.0, seam: 0.3, scan: 0,   sway: 0.0,  spd: 0.1,  rim: 2,  fps: 20 },
  sleep:       { eye: 0.4, seam: 0.1, scan: 0,   sway: 0.0,  spd: 0.05, rim: 1,  fps: 15 },
  error:       { eye: 0.8, seam: 0.2, scan: 0,   sway: 0.0,  spd: 0.15, rim: 1.5, fps: 30 },
};
const NUM = ['eye', 'seam', 'scan', 'sway', 'spd', 'rim'];

export async function mountHead(canvas, { url = 'assets/ultron-head.glb' } = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' }); }
  catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  camera.position.set(0, 0.05, 6.4);

  const key = new THREE.DirectionalLight(0xdfe6ff, 1.6); key.position.set(-3, 3, 4); scene.add(key);
  const rim = new THREE.PointLight(0xff1530, 6, 12, 2); rim.position.set(2.4, 0.6, -2.2); scene.add(rim);
  const rim2 = new THREE.PointLight(0xff2040, 3, 12, 2); rim2.position.set(-2.6, -0.4, -1.8); scene.add(rim2);
  scene.add(new THREE.AmbientLight(0x404858, 0.25));

  // Scan line: a thin emissive band in world height, added to the metal shaders.
  const scanU = { uScanY: { value: 10 }, uScanAmt: { value: 0 } };
  const scanned = (m) => {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, scanU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWY;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWY;\nuniform float uScanY;\nuniform float uScanAmt;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.08, 0.14) * uScanAmt * smoothstep(0.035, 0.0, abs(vWY - uScanY)) * 1.6;');
    };
    return m;
  };
  // One physical material for the head; its panels, joints, eyes, core and seams are masks of the original sphere
  // direction (aDir), so every edge is crisp. Emissive strengths come from the state.
  const headU = { uEye: { value: 3 }, uSeam: { value: 1 } };
  const headMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.18, envMapIntensity: 0.45 });
  headMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, scanU, headU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aDir;\nvarying vec2 vDir;\nvarying vec3 vLoc;\nvarying float vWY;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvDir = aDir; vLoc = position; vWY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vDir; varying vec3 vLoc; varying float vWY;
uniform float uScanY, uScanAmt, uEye, uSeam;
float band(float v, float a, float b, float e) { return smoothstep(a - e, a, v) * (1.0 - smoothstep(b, b + e, v)); }
float line(float v, float at, float w, float e) { return 1.0 - smoothstep(w, w + e, abs(v - at)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float dx = vDir.x, dz = vDir.y, ax = abs(dx);
float e = max(fwidth(dz), fwidth(dx)) * 1.2;
float front = smoothstep(0.02, 0.18, vLoc.z);
float lim = 0.56 - 0.26 * smoothstep(-0.25, -0.85, dz) - 0.06 * smoothstep(0.30, 0.47, dz);
float plate = front * (1.0 - smoothstep(lim - e, lim, ax)) * band(dz, -0.86, 0.47, e);
float socket = front * (1.0 - smoothstep(0.075, 0.10, length(vec2(ax - 0.29, (dz - 0.125) * 1.35))));
float joints = front * (line(ax, lim + 0.012, 0.006, e) * band(dz, -0.86, 0.48, e) + line(dz, 0.482, 0.005, e) * band(ax, -1.0, 0.58, e)
  + line(dz, -0.36 - 0.25 * ax, 0.004, e) * band(ax, 0.25, 0.56, e));
joints += line(dz, 0.74, 0.004, e) + line(dz, -0.2, 0.004, e) * (1.0 - front);
float ez = 0.112 + 0.14 * (ax - 0.17);
float hh = max(0.0, 0.034 - 0.030 * pow(abs(ax - 0.285) / 0.15, 2.0));
float eyes = front * band(ax, 0.13, 0.44, e) * (1.0 - smoothstep(hh - e, hh, abs(dz - ez)));
float dd = ax / 0.032 + abs(dz - 0.405) / 0.055;
float core = front * (1.0 - smoothstep(1.0 - 0.18, 1.0, dd));
float seam = line(ax, 0.0, 0.0035, e) * (smoothstep(0.47, 0.5, dz) + (1.0 - smoothstep(-0.62, -0.58, dz))) * step(0.0, vLoc.z + 0.6);
float dots = line(dz, 0.66, 0.006, e) * step(0.6, fract(dx * 38.0)) * front * band(ax, 0.2, 0.5, e);
vec3 graphite = vec3(0.012, 0.013, 0.016), silver = vec3(0.22, 0.23, 0.26);
diffuseColor.rgb = mix(graphite, silver, plate * (1.0 - socket * 0.85));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.004), clamp(joints, 0.0, 1.0));
float glowMask = clamp(eyes + core, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.0, 0.01), glowMask);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.30, 0.20, plate) + socket * 0.2 + clamp(joints, 0.0, 1.0) * 0.4;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += vec3(1.0, 0.015, 0.05) * (eyes * uEye * 1.6 + core * uEye * 0.9 + seam * uSeam + dots * uSeam * 0.6);
totalEmissiveRadiance += vec3(1.0, 0.08, 0.14) * uScanAmt * smoothstep(0.03, 0.0, abs(vWY - uScanY)) * 1.4 * (0.4 + plate);`);
  };
  const neckMat = scanned(new THREE.MeshPhysicalMaterial({ color: 0x0c0d10, metalness: 1, roughness: 0.42, clearcoat: 0.4 }));
  let head;
  try {
    const gltf = await new GLTFLoader().loadAsync(url);
    head = gltf.scene;
  } catch { renderer.dispose(); return null; }
  head.traverse((o) => {
    if (!o.isMesh) return;
    if (o.geometry.attributes.uv) {
      // glTF stores v flipped (1 - v): undo it to get the sphere direction (x, z) back.
      const uv = o.geometry.attributes.uv.array, d = new Float32Array(uv.length);
      for (let i = 0; i < uv.length; i += 2) { d[i] = uv[i]; d[i + 1] = 1 - uv[i + 1]; }
      o.geometry.setAttribute('aDir', new THREE.BufferAttribute(d, 2)); o.material = headMat;
    }
    else o.material = neckMat;
    o.geometry.computeVertexNormals();
  });
  const pivot = new THREE.Group(); pivot.add(head); scene.add(pivot);
  pivot.position.y = 0.12;

  let w = 0, h = 0;
  const resize = () => { const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return; w = r.width; h = r.height; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe(canvas); resize();

  let name = 'idle', goal = LOOK.idle; const cur = { ...LOOK.idle };
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => { look.tx = e.clientX / innerWidth - 0.5; look.ty = e.clientY / innerHeight - 0.5; }, { passive: true });
  let t = 0, last = 0, raf = 0;
  function draw(dt) {
    for (const k of NUM) cur[k] += (goal[k] - cur[k]) * Math.min(1, dt * 3);
    t += dt * cur.spd;
    look.x += (look.tx - look.x) * Math.min(1, dt * 2.5); look.y += (look.ty - look.y) * Math.min(1, dt * 2.5);
    pivot.rotation.y = Math.sin(t * 0.8) * cur.sway + look.x * 0.45 + (name === 'error' ? Math.sin(t * 60) * 0.004 : 0);
    pivot.rotation.x = Math.sin(t * 0.55) * 0.03 + look.y * 0.18 + (name === 'waiting' ? 0.05 : 0) + (name === 'sleep' ? 0.12 : 0);
    const blink = name === 'idle' && (t % 7) < 0.1 ? 0.15 : 1;
    const talk = name === 'speaking' ? 0.75 + 0.25 * Math.abs(Math.sin(t * 9)) : 1;
    headU.uEye.value = cur.eye * blink * talk;
    headU.uSeam.value = cur.seam * (name === 'planning' ? 0.7 + 0.3 * Math.sin(t * 6) : 1);
    rim.intensity = cur.rim; rim2.intensity = cur.rim * 0.5;
    scanU.uScanAmt.value = cur.scan;
    scanU.uScanY.value = 1.35 - ((t * 0.35) % 1) * 2.9;
    renderer.render(scene, camera);
  }
  function frame(now) {
    raf = 0;
    if (document.hidden || !canvas.isConnected) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    if (dt === 0 || dt >= 1 / goal.fps - 0.002) { draw(dt); last = now; }
    if (!reduce.matches) raf = requestAnimationFrame(frame);
  }
  const start = () => { if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };
  document.addEventListener('visibilitychange', start);
  start();
  return {
    setState(s) { name = LOOK[s] ? s : 'idle'; goal = LOOK[name]; start(); },
    get state() { return name; },
  };
}
