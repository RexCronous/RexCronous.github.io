/* Chronometer WebGL: true 3D armillary. Depth buffer resolves occlusion —
   rear ring fragments fail depth vs the opaque dial, front fragments pass.
   No paint-order tricks, no seam fades. Raw WebGL, zero dependencies. */
(function () {
  const canvas = document.getElementById('chronoGL');
  if (!canvas) return;
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true })
    || canvas.getContext('experimental-webgl');
  if (!gl) { // fallback to 2D canvas renderer
    const s = document.createElement('script');
    s.src = '/chronometer-canvas.js'; s.defer = true;
    const c = document.createElement('canvas');
    c.id = 'chronoCanvas';
    canvas.replaceWith(c);
    document.head.appendChild(s);
    return;
  }
  const D2R = Math.PI / 180;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- shaders ----------
  // Key light falls from above (matching the page's top glow), rim picks up
  // starlight so ring edges melt into the night instead of clipping against it.
  const VS = `attribute vec3 p;attribute vec3 n;attribute vec2 uv;
uniform mat4 mvp;uniform mat4 model;varying vec3 vN;varying vec2 vUv;varying vec3 vW;
void main(){vec4 w=model*vec4(p,1.0);vW=w.xyz;vN=mat3(model)*n;vUv=uv;gl_Position=mvp*vec4(p,1.0);}`;
  const FS = `precision mediump float;varying vec3 vN;varying vec2 vUv;varying vec3 vW;
uniform vec3 color;uniform vec3 rimColor;uniform float alpha;
uniform sampler2D tex;uniform float useTex;uniform float useGlow;uniform vec3 cam;
void main(){
if(useGlow>0.5){vec4 t=texture2D(tex,vUv);gl_FragColor=vec4(t.rgb,t.a*alpha);return;}
vec4 t=texture2D(tex,vUv);if(useTex>0.5){if(t.a<0.5) discard;
gl_FragColor=vec4(t.rgb,1.0);return;}
vec3 N=normalize(vN);vec3 L=normalize(vec3(0.15,0.85,0.55));vec3 V=normalize(cam-vW);
float dif=max(dot(N,L),0.0);vec3 H=normalize(L+V);float spec=pow(max(dot(N,H),0.0),48.0);
float rim=pow(1.0-max(dot(N,V),0.0),2.5);
vec3 fog=vec3(0.027,0.039,0.090);
float fogK=smoothstep(3.2,6.5,distance(cam,vW))*0.55;
vec3 rgb=color*(0.30+0.70*dif)+rimColor*rim*0.55+vec3(1.0)*spec*0.16;
rgb=mix(rgb,fog,fogK);
gl_FragColor=vec4(rgb,alpha);}`;
  function shader(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog); gl.useProgram(prog);
  const A = (n) => gl.getAttribLocation(prog, n);
  const U = (n) => gl.getUniformLocation(prog, n);
  const aP = A('p'), aN = A('n'), aUv = A('uv');
  const uMvp = U('mvp'), uModel = U('model'), uColor = U('color'),
    uRim = U('rimColor'), uAlpha = U('alpha'),
    uTex = U('tex'), uUseTex = U('useTex'), uUseGlow = U('useGlow'), uCam = U('cam');

  // ---------- minimal mat4 ----------
  const M4 = {
    ident() { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; },
    mul(a, b) { const o = new Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c*4+r] = a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3]; }
      return o; },
    persp(fov, asp, n, f) { const t = 1/Math.tan(fov/2);
      return [t/asp,0,0,0, 0,t,0,0, 0,0,(f+n)/(n-f),-1, 0,0,2*f*n/(n-f),0]; },
    trans(x, y, z) { return [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]; },
    rotX(a) { const c = Math.cos(a), s = Math.sin(a);
      return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; },
    rotY(a) { const c = Math.cos(a), s = Math.sin(a);
      return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; },
    rotZ(a) { const c = Math.cos(a), s = Math.sin(a);
      return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; },
  };
  const euler = (rx, ry, rz) => M4.mul(M4.mul(M4.rotZ(rz), M4.rotY(ry)), M4.rotX(rx));

  // ---------- geometry builders ----------
  function torus(R, tube, tub, rad) {
    const pos = [], nor = [], uv = [], idx = [];
    for (let i = 0; i <= tub; i++) {
      const u = i/tub * Math.PI*2, cu = Math.cos(u), su = Math.sin(u);
      for (let j = 0; j <= rad; j++) {
        const v = j/rad * Math.PI*2, cv = Math.cos(v), sv = Math.sin(v);
        pos.push((R+tube*cv)*cu, (R+tube*cv)*su, tube*sv);
        nor.push(cu*cv, su*cv, sv); uv.push(i/tub, j/rad);
      }
    }
    for (let i = 0; i < tub; i++) for (let j = 0; j < rad; j++) {
      const a = i*(rad+1)+j, b = a+rad+1;
      idx.push(a, b, a+1, b, b+1, a+1);
    }
    return { pos, nor, uv, idx };
  }
  function sphere(r, lat, lon) {
    const pos = [], nor = [], uv = [], idx = [];
    for (let i = 0; i <= lat; i++) {
      const th = i/lat*Math.PI, st = Math.sin(th), ct = Math.cos(th);
      for (let j = 0; j <= lon; j++) {
        const ph = j/lon*Math.PI*2;
        pos.push(r*st*Math.cos(ph), r*st*Math.sin(ph), r*ct);
        nor.push(st*Math.cos(ph), st*Math.sin(ph), ct); uv.push(j/lon, i/lat);
      }
    }
    for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) {
      const a = i*(lon+1)+j, b = a+lon+1;
      idx.push(a, b, a+1, b, b+1, a+1);
    }
    return { pos, nor, uv, idx };
  }
  function quad(s) {
    return { pos: [-s,-s,0, s,-s,0, s,s,0, -s,s,0],
      nor: [0,0,1, 0,0,1, 0,0,1, 0,0,1], uv: [0,0, 1,0, 1,1, 0,1], idx: [0,1,2, 0,2,3] };
  }
  function mesh(g) {
    const vao = gl.createBuffer(), nbo = gl.createBuffer(),
      tvo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vao);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.pos), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, nbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.nor), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, tvo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.uv), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(g.idx), gl.STATIC_DRAW);
    return { vao, nbo, tvo, ibo, n: g.idx.length };
  }
  function draw(m, model, mvp, color, useTex, rimColor, alpha, useGlow) {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vao);
    gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.nbo);
    gl.enableVertexAttribArray(aN); gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.tvo);
    gl.enableVertexAttribArray(aUv); gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo);
    gl.uniformMatrix4fv(uModel, false, new Float32Array(model));
    gl.uniformMatrix4fv(uMvp, false, new Float32Array(mvp));
    gl.uniform3fv(uColor, color || [0,0,0]);
    gl.uniform3fv(uRim, rimColor || [0.4, 0.6, 0.9]);
    gl.uniform1f(uAlpha, typeof alpha === 'number' ? alpha : 1.0);
    gl.uniform1f(uUseTex, useTex || 0);
    gl.uniform1f(uUseGlow, useGlow || 0);
    gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
  }

  // ---------- scene objects ----------
  // Dial radius 0.62; ring radii clear it in 3D so nothing pierces the face.
  const RINGS = [
    { tiltX: 74, tiltY: 22, base: 27, idle: 4.5, scroll: 140, color: [0.64,0.46,0.22], rim: [0.95,0.68,0.30], alpha: 0.92, mesh: mesh(torus(0.92, 0.014, 220, 12)) },
    { tiltX: 64, tiltY: -26, base: -38, idle: -3.5, scroll: -110, color: [0.30,0.46,0.65], rim: [0.55,0.76,0.98], alpha: 0.72, mesh: mesh(torus(0.84, 0.011, 220, 10)) },
    { tiltX: 90, tiltY: 8, base: 0, idle: 1.2, scroll: 50, color: [0.44,0.29,0.11], rim: [0.78,0.48,0.16], alpha: 0.46, mesh: mesh(torus(1.02, 0.006, 200, 8)) },
  ];
  const ORBS = [
    { ring: 0, speed: 12, dir: 1, phase: 0, size: 0.045, color: [1.0,0.82,0.45], rim: [1.0,0.9,0.6] },
    { ring: 1, speed: 9, dir: -1, phase: 145, size: 0.045, color: [0.55,0.72,0.95], rim: [0.7,0.85,1.0] },
    { ring: 2, speed: 6, dir: 1, phase: 220, size: 0.032, color: [0.80,0.55,0.25], rim: [1.0,0.75,0.4] },
  ].map((o) => ({ ...o, mesh: mesh(sphere(o.size, 12, 16)) }));
  const dialMesh = mesh(quad(0.62));
  const bezelMesh = mesh(torus(0.62, 0.022, 180, 14));
  const bezelInnerMesh = mesh(torus(0.575, 0.007, 180, 8));
  const haloMesh = mesh(quad(1.18));

  // Soft radial sprite texture for halos / orb glow (additive, fades to night).
  function radialTex(stops, size) {
    const c = document.createElement('canvas'); c.width = c.height = size || 256;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(c.width/2, c.height/2, 0, c.width/2, c.height/2, c.width/2);
    for (const [at, col] of stops) g.addColorStop(at, col);
    x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    return t;
  }
  const haloTex = radialTex([[0,'rgba(214,154,58,0.20)'],[0.45,'rgba(40,40,120,0.10)'],[0.7,'rgba(7,10,23,0.0)'],[1,'rgba(7,10,23,0.0)']]);
  const orbGlowTex = radialTex([[0,'rgba(255,244,214,0.85)'],[0.25,'rgba(255,244,214,0.28)'],[0.6,'rgba(255,244,214,0.0)'],[1,'rgba(255,244,214,0.0)']]);

  // Dial texture: offscreen 2D canvas redrawn when hands move (1s cadence is enough).
  const ROMAN = ['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
  const dCan = document.createElement('canvas'); dCan.width = dCan.height = 768;
  const d2 = dCan.getContext('2d');
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(uTex, 0);
  function paintDial(now) {
    const S = 768, c = S/2, R = S/2 - 8;
    d2.clearRect(0, 0, S, S);
    const g = d2.createRadialGradient(c, c, R*0.1, c, c, R);
    g.addColorStop(0, '#141c3a'); g.addColorStop(0.78, '#0a0e20'); g.addColorStop(1, '#070a17');
    d2.fillStyle = g; d2.beginPath(); d2.arc(c, c, R, 0, 7); d2.fill();
    d2.lineWidth = 10; d2.strokeStyle = 'rgba(241,198,107,0.9)';
    d2.beginPath(); d2.arc(c, c, R-5, 0, 7); d2.stroke();
    for (let i = 0; i < 60; i++) {
      const a = i*6*Math.PI/180, maj = i%5 === 0;
      d2.strokeStyle = maj ? '#f1c66b' : 'rgba(244,233,201,0.4)';
      d2.lineWidth = maj ? 7 : 3;
      d2.beginPath();
      d2.moveTo(c+(R*(maj?0.88:0.93))*Math.sin(a), c-(R*(maj?0.88:0.93))*Math.cos(a));
      d2.lineTo(c+R*0.97*Math.sin(a), c-R*0.97*Math.cos(a)); d2.stroke();
    }
    d2.fillStyle = '#f1c66b'; d2.textAlign = 'center'; d2.textBaseline = 'middle';
    d2.font = `${R*0.115}px Cherotta, serif`;
    for (let i = 0; i < 12; i++) {
      const a = i*30*Math.PI/180;
      d2.fillText(ROMAN[i], c+R*0.74*Math.sin(a), c-R*0.74*Math.cos(a));
    }
    d2.strokeStyle = 'rgba(214,154,58,0.35)'; d2.lineWidth = 3;
    d2.beginPath(); d2.arc(c, c, R*0.52, 0, 7); d2.stroke();
    d2.fillStyle = 'rgba(169,201,237,0.8)'; d2.font = `34px 'Lilliput Steps', sans-serif`;
    d2.fillText('CRONOUS // UTC+07', c, c+R*0.30);
    const s = now.getSeconds()+now.getMilliseconds()/1000,
      m = now.getMinutes()+s/60, h = (now.getHours()%12)+m/60;
    const hand = (deg, len, w, col) => {
      const a = deg*Math.PI/180;
      d2.strokeStyle = col; d2.lineWidth = w; d2.lineCap = 'round';
      d2.beginPath(); d2.moveTo(c-len*0.12*Math.sin(a), c+len*0.12*Math.cos(a));
      d2.lineTo(c+len*Math.sin(a), c-len*Math.cos(a)); d2.stroke();
    };
    hand(h*30, R*0.48, 16, '#f1c66b'); hand(m*6, R*0.68, 10, '#f1c66b'); hand(s*6, R*0.80, 5, '#a9c9ed');
    d2.fillStyle = '#f1c66b'; d2.beginPath(); d2.arc(c, c, 20, 0, 7); d2.fill();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, dCan);
  }

  // ---------- resize / scroll ----------
  let scrollP = 0;
  addEventListener('scroll', () => {
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    scrollP = Math.min(1, Math.max(0, scrollY / max));
  }, { passive: true });
  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const css = Math.max(280, Math.min(rect.width || 440, 560));
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(css*dpr); canvas.height = Math.round(css*dpr);
    canvas.style.width = css+'px'; canvas.style.height = css+'px';
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  addEventListener('resize', resize, { passive: true }); resize();

  // Same orientation math as the 2D build, reused for orb placement.
  function orient(x, y, z, tx, ty, sp) {
    tx *= D2R; ty *= D2R; sp *= D2R;
    const y1 = y*Math.cos(tx)-z*Math.sin(tx), z1 = y*Math.sin(tx)+z*Math.cos(tx);
    const x2 = x*Math.cos(ty)+z1*Math.sin(ty), z2 = -x*Math.sin(ty)+z1*Math.cos(ty);
    return [x2*Math.cos(sp)-y1*Math.sin(sp), x2*Math.sin(sp)+y1*Math.cos(sp), z2];
  }

  // ---------- frame ----------
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);
  gl.uniform3fv(uCam, [0, 0, 3.6]);
  const CAM = [0, 0, 3.6];
  let lastPaint = 0;
  function frame(t) {
    const now = new Date();
    if (t - lastPaint > (reduceMotion ? 1e9 : 120)) { paintDial(now); lastPaint = t; }
    const ts = reduceMotion ? 0 : t/1000;
    const asp = canvas.width/canvas.height;
    const proj = M4.persp(35*D2R, asp, 0.1, 20);
    const view = M4.trans(-CAM[0], -CAM[1], -CAM[2]);
    const vp = M4.mul(proj, view);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    // 0) Ambient halo behind the whole instrument (no depth write).
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.bindTexture(gl.TEXTURE_2D, haloTex);
    draw(haloMesh, M4.ident(), M4.mul(vp, M4.ident()), [0,0,0], 0, [0,0,0], 0.9, 1);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    // Dial first (opaque, writes depth; rear ring fragments behind it fail test).
    draw(dialMesh, M4.ident(), M4.mul(vp, M4.ident()), [0,0,0], 1, [0,0,0], 1, 0);
    // 3D bezel: outer brass rim + inner hairline, same plane as the dial.
    draw(bezelMesh, M4.ident(), M4.mul(vp, M4.ident()), [0.42,0.28,0.12], 0, [0.95,0.72,0.35], 1, 0);
    draw(bezelInnerMesh, M4.ident(), M4.mul(vp, M4.ident()), [0.55,0.38,0.16], 0, [1.0,0.82,0.45], 0.85, 0);
    const spins = RINGS.map((r) => r.base + ts*r.idle + scrollP*r.scroll);
    RINGS.forEach((r, i) => {
      const model = euler(r.tiltX*D2R, r.tiltY*D2R, spins[i]*D2R);
      draw(r.mesh, model, M4.mul(vp, model), r.color, 0, r.rim, r.alpha, 0);
    });
    // Orbs: solid core (depth-tested) + soft additive-style glow sprite.
    gl.depthMask(false);
    ORBS.forEach((o) => {
      const r = RINGS[o.ring];
      const a = (ts*o.speed*o.dir + o.phase + scrollP*r.scroll*0.25)*D2R;
      const R = [0.92, 0.84, 1.02][o.ring];
      const [x, y, z] = orient(R*Math.cos(a), R*Math.sin(a), 0, r.tiltX, r.tiltY, spins[o.ring]);
      const model = M4.trans(x, y, z);
      gl.depthMask(true);
      draw(o.mesh, model, M4.mul(vp, model), o.color, 0, o.rim, 1, 0);
      gl.depthMask(false);
      const gs = o.size * 7.0;
      const glowModel = M4.mul(M4.trans(x, y, z + 0.01), [gs,0,0,0, 0,gs,0,0, 0,0,1,0, 0,0,0,1]);
      gl.bindTexture(gl.TEXTURE_2D, orbGlowTex);
      draw(haloMesh, glowModel, M4.mul(vp, glowModel), [0,0,0], 0, [0,0,0], z < 0 ? 0.35 : 0.75, 1);
      gl.bindTexture(gl.TEXTURE_2D, tex);
    });
    gl.depthMask(true);
    if (!reduceMotion) requestAnimationFrame(frame);
  }
  paintDial(new Date());
  requestAnimationFrame(frame);
})();
