// Ultron's 3D core: an original chrome robot head (egg helmet, dark visor with two red eye lights, ear discs and
// an antenna), ray-marched in one WebGL fragment shader. Drag to turn it; it idles, looks at the cursor, blinks and
// pulses. No dependencies. panel.js shows it on the "3D Core" page; the same canvas is reused across re-renders.
(() => {
  const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FS = `precision highp float;
uniform vec2 res;uniform float t;uniform vec2 ang;uniform float blink;uniform float pulse;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float sdEll(vec3 p,vec3 r){float k0=length(p/r),k1=length(p/(r*r));return k0*(k0-1.)/k1;}
float sdCyl(vec3 p,float r,float h){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h);return min(max(d.x,d.y),0.)+length(max(d,0.));}
float sdTorus(vec3 p,vec2 t2){vec2 q=vec2(length(p.xz)-t2.x,p.y);return length(q)-t2.y;}
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
// material: 1 chrome, 2 visor glass, 3 eye light, 4 dark metal, 5 red trim
vec2 map(vec3 p){
  p.y-=.06*sin(t*1.3)*.3;
  vec3 q=p; q.xz=rot(ang.x)*q.xz; q.yz=rot(ang.y)*q.yz;
  float head=sdEll(q-vec3(0.,.08,0.),vec3(.78,.92,.82));
  vec2 r=vec2(head,1.);
  // visor: a recessed band across the front
  vec3 v=q-vec3(0.,.12,.05);
  float band=max(abs(v.y)-.17,-(v.z-.25));
  float visor=max(sdEll(v,vec3(.74,.40,.80)),band);
  if(visor<r.x) r=vec2(visor,2.);
  // eyes
  for(int i=0;i<2;i++){vec3 e=q-vec3(i==0?-.27:.27,.13,.74);e.y/=max(.08,1.-blink);float d=sdEll(e,vec3(.13,.055,.05));if(d<r.x)r=vec2(d,3.);}
  // ear discs with red rings
  vec3 s=q;s.x=abs(s.x)-.8;s.y-=.06;s.xy=rot(1.5708)*s.xy;
  float ear=sdCyl(s,.2,.07);if(ear<r.x)r=vec2(ear,4.);
  float ring=sdTorus(s-vec3(0.,.07,0.),vec2(.15,.022));if(ring<r.x)r=vec2(ring,5.);
  // antenna
  float ant=sdCyl(q-vec3(.0,1.08,-.05),.025,.16);if(ant<r.x)r=vec2(ant,4.);
  float tip=length(q-vec3(0.,1.28,-.05))-.06;if(tip<r.x)r=vec2(tip,3.);
  // neck and collar
  float neck=sdCyl(q-vec3(0.,-.95,0.),.3,.2);if(neck<r.x)r=vec2(neck,4.);
  float col=sdTorus(q-vec3(0.,-1.02,0.),vec2(.42,.07));if(col<r.x)r=vec2(col,1.);
  return r;}
vec3 nor(vec3 p){vec2 e=vec2(.0015,0.);return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x));}
vec3 env(vec3 d){
  float y=d.y;vec3 c=mix(vec3(.05,.01,.015),vec3(.75,.77,.82),smoothstep(-.1,.9,y));
  c+=vec3(1.,.12,.08)*exp(-abs(y+.05)*9.)*.9;
  c+=vec3(2.2)*pow(max(0.,dot(d,normalize(vec3(-.6,.7,.5)))),40.);
  c+=vec3(1.4)*pow(max(0.,dot(d,normalize(vec3(.8,.3,.4)))),18.);
  return c;}
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*res)/res.y;
  vec3 ro=vec3(0.,.05,4.4),rd=normalize(vec3(uv,-1.6));
  float d=0.;vec2 h;bool hit=false;
  for(int i=0;i<110;i++){h=map(ro+rd*d);if(h.x<.0008){hit=true;break;}d+=h.x;if(d>8.)break;}
  vec3 bg=mix(vec3(.04,.01,.012),vec3(.14,.02,.03),1.-length(uv));
  vec3 col=bg;
  if(hit){
    vec3 p=ro+rd*d,n=nor(p),rf=reflect(rd,n);
    float fr=pow(1.-max(0.,dot(n,-rd)),4.);
    vec3 L=normalize(vec3(-.5,.7,.6));float dif=max(0.,dot(n,L));
    float m=h.y;
    if(m<1.5) col=env(rf)*vec3(.92,.94,1.)*(.55+.45*dif)+fr*.4;
    else if(m<2.5) col=env(rf)*.18+vec3(.02,.0,.01)+fr*.3;
    else if(m<3.5) col=vec3(1.,.12,.08)*(2.2+1.2*pulse);
    else if(m<4.5) col=env(rf)*.35*vec3(.6,.62,.7)+vec3(.04)*dif;
    else col=vec3(.9,.05,.05)*(1.+.8*pulse)+env(rf)*.2;
  }
  // red glow around the eyes and a soft vignette
  vec2 ep=vec2(sin(ang.x)*-.3,.04+ang.y*.2);
  col+=vec3(1.,.1,.07)*.25*(1.+pulse)*exp(-length((uv-ep)*vec2(1.,2.6))*5.)*(1.-blink);
  col*=1.-.35*dot(uv,uv);
  col=col/(1.+col);col=pow(col,vec3(.85));
  gl_FragColor=vec4(col,1.);}`;

  let box = null;
  function build() {
    box = document.createElement('div');
    box.className = 'core3d';
    box.style.cssText = 'position:relative;width:100%;aspect-ratio:4/3;max-height:420px;background:#0d0405;border:2px solid #5c0a10;cursor:grab;touch-action:none';
    const cv = document.createElement('canvas');
    cv.style.cssText = 'width:100%;height:100%;display:block';
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Ultron, a chrome robot head with glowing red eyes, in 3D');
    box.append(cv);
    const gl = cv.getContext('webgl', { antialias: true });
    if (!gl) { box.textContent = 'This computer could not start 3D graphics.'; return; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('[core3d]', gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = (n) => gl.getUniformLocation(pr, n);
    const uRes = U('res'), uT = U('t'), uAng = U('ang'), uBlink = U('blink'), uPulse = U('pulse');
    let yaw = 0.35, pitch = 0.05, tYaw = 0.35, tPitch = 0.05, drag = null, look = [0, 0], nextBlink = 2;
    box.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: tYaw, pitch: tPitch }; box.setPointerCapture(e.pointerId); box.style.cursor = 'grabbing'; });
    box.addEventListener('pointermove', (e) => {
      const r = box.getBoundingClientRect();
      look = [((e.clientX - r.left) / r.width - 0.5) * 2, ((e.clientY - r.top) / r.height - 0.5) * 2];
      if (drag) { tYaw = drag.yaw + (e.clientX - drag.x) * 0.01; tPitch = Math.max(-0.6, Math.min(0.6, drag.pitch + (e.clientY - drag.y) * 0.006)); }
    });
    const up = () => { drag = null; box.style.cursor = 'grab'; };
    box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    const t0 = performance.now();
    const frame = (now) => {
      if (!box.isConnected) { requestAnimationFrame(frame); return; }
      const t = (now - t0) / 1000;
      const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
      if (w && h && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
      if (!drag) { tYaw += (look[0] * 0.5 + Math.sin(t * 0.4) * 0.15 - tYaw) * 0.02; tPitch += (look[1] * -0.25 - tPitch) * 0.03; }
      yaw += (tYaw - yaw) * 0.12; pitch += (tPitch - pitch) * 0.12;
      let blink = 0; const b = t - nextBlink;
      if (b > 0 && b < 0.16) blink = Math.sin((b / 0.16) * Math.PI); else if (b >= 0.16) nextBlink = t + 2.5 + Math.random() * 3;
      gl.uniform2f(uRes, cv.width, cv.height); gl.uniform1f(uT, t); gl.uniform2f(uAng, yaw, pitch);
      gl.uniform1f(uBlink, blink); gl.uniform1f(uPulse, 0.5 + 0.5 * Math.sin(t * 2.2));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  window.UltronCore3D = { node() { if (!box) build(); return box; } };
})();
