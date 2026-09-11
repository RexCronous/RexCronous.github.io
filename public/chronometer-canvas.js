/* Canvas Chronometer: true 3D armillary with per-segment z-sorting.
   Single <canvas> owns dial + rings + orbs, so front/rear occlusion is
   resolved by depth, not by DOM clip-path halves. */
(function () {
  const canvas = document.getElementById('chronoCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const container = canvas.parentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ROMAN = ['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
  const D2R = Math.PI / 180;
  const FOCAL = 4.0; // perspective strength; larger = weaker (keeps front arcs inside canvas)

  const RINGS = [
    { key: 'a', kind: 'brass', r: 0.9, tiltX: 12, tiltY: 48, base: 27, idle: 0.008, scroll: 140, width: 2, dash: null,
      front: 'rgba(241,198,107,0.95)', back: 'rgba(241,198,107,0.45)' },
    { key: 'b', kind: 'star', r: 0.86, tiltX: 54, tiltY: -18, base: -38, idle: -0.006, scroll: -110, width: 1.5, dash: [6, 5],
      front: 'rgba(169,201,237,0.9)', back: 'rgba(169,201,237,0.38)' },
    { key: 'c', kind: 'gauge', r: 0.96, tiltX: 8, tiltY: 28, base: 16, idle: 0, scroll: 50, width: 1, dash: null,
      front: 'rgba(214,154,58,0.5)', back: 'rgba(214,154,58,0.3)' },
  ];
  const ORBS = [
    { ring: 'a', speed: 0.02, dir: 1, phase: 0, size: 5, glow: '241,198,107' },
    { ring: 'b', speed: 0.016, dir: -1, phase: 145, size: 5, glow: '169,201,237' },
    { ring: 'c', speed: 0.011, dir: 1, phase: 220, size: 3.5, glow: '214,154,58' },
  ];

  let W = 0, H = 0, S = 0, dpr = 1;
  let scrollProgress = window.__chronoScroll || 0;
  window.addEventListener('chrono:scroll', (e) => {
    if (typeof e.detail === 'number') scrollProgress = e.detail;
  });

  function resize() {
    const rect = container.getBoundingClientRect();
    const css = Math.max(280, Math.min(rect.width || 440, 520));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    S = css;
    W = H = Math.round(css * dpr);
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = css + 'px';
    canvas.style.height = css + 'px';
  }
  window.addEventListener('resize', resize, { passive: true });
  resize();

  function onScroll() {
    const y = window.scrollY || 0;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scrollProgress = Math.min(1, Math.max(0, y / max));
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Rotate point p by tiltX, tiltY, then spin around Z.
  function orient(x, y, z, tiltX, tiltY, spin) {
    const tx = tiltX * D2R, ty = tiltY * D2R, sp = spin * D2R;
    let y1 = y * Math.cos(tx) - z * Math.sin(tx);
    let z1 = y * Math.sin(tx) + z * Math.cos(tx);
    let x1 = x, z2 = z1;
    let x2 = x1 * Math.cos(ty) + z2 * Math.sin(ty);
    z2 = -x1 * Math.sin(ty) + z2 * Math.cos(ty);
    const x3 = x2 * Math.cos(sp) - y1 * Math.sin(sp);
    const y3 = x2 * Math.sin(sp) + y1 * Math.cos(sp);
    return [x3, y3, z2];
  }

  function project(x, y, z, cx, cy, half) {
    const s = FOCAL / (FOCAL + z / half * 0.5);
    return [cx + x * s, cy + y * s, s, z];
  }

  function ringPoints(ring, spin, half) {
    const N = 160;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2;
      const R = ring.r * half;
      const [x, y, z] = orient(R * Math.cos(t), R * Math.sin(t), 0, ring.tiltX, ring.tiltY, spin);
      pts.push({ t, x, y, z });
    }
    return pts;
  }

  function strokeRingPass(pts, ring, cx, cy, half, frontPass) {
    ctx.save();
    ctx.lineWidth = ring.width * dpr;
    if (ring.dash) ctx.setLineDash(ring.dash.map((v) => v * dpr));
    ctx.lineCap = 'round';
    let started = false;
    for (const p of pts) {
      const isFront = p.z >= 0;
      if (isFront !== frontPass) { started = false; continue; }
      const [sx, sy] = project(p.x, p.y, p.z, cx, cy, half);
      // Smooth seam: fade alpha + thin near z~0 so halves blend, never pop.
      const edge = Math.min(1, Math.abs(p.z) / (half * 0.12));
      const k = edge * edge * (3 - 2 * edge);
      const col = frontPass ? ring.front : ring.back;
      ctx.strokeStyle = col;
      ctx.globalAlpha = frontPass ? 0.55 + 0.45 * k : 0.35 + 0.35 * k;
      if (!started) { ctx.beginPath(); ctx.moveTo(sx, sy); started = true; }
      else { ctx.lineTo(sx, sy); ctx.stroke(); ctx.beginPath(); ctx.moveTo(sx, sy); }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawDial(cx, cy, dialR, now) {
    // Bezel glow + face
    const g = ctx.createRadialGradient(cx, cy, dialR * 0.1, cx, cy, dialR);
    g.addColorStop(0, 'rgba(20,28,58,0.98)');
    g.addColorStop(0.78, 'rgba(10,14,32,0.98)');
    g.addColorStop(1, 'rgba(7,10,23,1)');
    ctx.save();
    ctx.shadowColor = 'rgba(214,154,58,0.45)';
    ctx.shadowBlur = 24 * dpr;
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, dialR, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.lineWidth = 2 * dpr;
    ctx.strokeStyle = 'rgba(241,198,107,0.9)';
    ctx.beginPath(); ctx.arc(cx, cy, dialR, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1 * dpr;
    ctx.strokeStyle = 'rgba(241,198,107,0.25)';
    ctx.beginPath(); ctx.arc(cx, cy, dialR * 0.94, 0, Math.PI * 2); ctx.stroke();

    // Ticks
    for (let i = 0; i < 60; i++) {
      const a = i * 6 * D2R;
      const major = i % 5 === 0;
      const r1 = dialR * (major ? 0.88 : 0.93);
      const r2 = dialR * 0.97;
      ctx.strokeStyle = major ? 'rgba(241,198,107,0.95)' : 'rgba(244,233,201,0.4)';
      ctx.lineWidth = (major ? 2 : 1) * dpr;
      ctx.beginPath();
      ctx.moveTo(cx + r1 * Math.sin(a), cy - r1 * Math.cos(a));
      ctx.lineTo(cx + r2 * Math.sin(a), cy - r2 * Math.cos(a));
      ctx.stroke();
    }

    // Roman chapters
    ctx.fillStyle = '#f1c66b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fs = Math.max(11 * dpr, dialR * 0.105);
    ctx.font = `${fs}px Cherotta, serif`;
    ctx.shadowColor = 'rgba(214,154,58,0.5)';
    ctx.shadowBlur = 6 * dpr;
    for (let i = 0; i < 12; i++) {
      const a = i * 30 * D2R;
      const r = dialR * 0.76;
      ctx.fillText(ROMAN[i], cx + r * Math.sin(a), cy - r * Math.cos(a));
    }
    ctx.shadowBlur = 0;

    // Subdial reticle
    ctx.strokeStyle = 'rgba(214,154,58,0.35)';
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath(); ctx.arc(cx, cy, dialR * 0.52, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([4 * dpr, 4 * dpr]);
    ctx.strokeStyle = 'rgba(169,201,237,0.3)';
    ctx.beginPath(); ctx.arc(cx, cy, dialR * 0.46, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(214,154,58,0.22)';
    ctx.beginPath();
    ctx.moveTo(cx - dialR * 0.44, cy); ctx.lineTo(cx + dialR * 0.44, cy);
    ctx.moveTo(cx, cy - dialR * 0.44); ctx.lineTo(cx, cy + dialR * 0.44);
    ctx.stroke();
    ctx.fillStyle = 'rgba(169,201,237,0.75)';
    ctx.font = `${Math.max(8 * dpr, dialR * 0.062)}px 'Lilliput Steps', sans-serif`;
    ctx.fillText('CRONOUS // UTC+07', cx, cy + dialR * 0.3);

    // Hands (smooth local time)
    const ms = now.getMilliseconds();
    const s = now.getSeconds() + ms / 1000;
    const m = now.getMinutes() + s / 60;
    const h = (now.getHours() % 12) + m / 60;
    hand(cx, cy, dialR, h * 30, dialR * 0.48, 4 * dpr, '#f1c66b', 'rgba(241,198,107,0.5)');
    hand(cx, cy, dialR, m * 6, dialR * 0.68, 2.5 * dpr, '#f1c66b', 'rgba(241,198,107,0.6)');
    hand(cx, cy, dialR, s * 6, dialR * 0.8, 1.2 * dpr, '#a9c9ed', '#a9c9ed');
    ctx.fillStyle = '#f1c66b';
    ctx.strokeStyle = '#070a17';
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath(); ctx.arc(cx, cy, 6 * dpr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  function hand(cx, cy, dialR, degA, len, w, color, glow) {
    const a = degA * D2R;
    ctx.save();
    ctx.shadowColor = glow;
    ctx.shadowBlur = 10 * dpr;
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - len * 0.12 * Math.sin(a), cy + len * 0.12 * Math.cos(a));
    ctx.lineTo(cx + len * Math.sin(a), cy - len * Math.cos(a));
    ctx.stroke();
    ctx.restore();
  }

  function drawOrb(px, py, size, glow, depthK, behind) {
    const r = size * dpr * depthK;
    ctx.save();
    ctx.globalAlpha = behind ? 0.45 + 0.25 * depthK : 0.95;
    const g = ctx.createRadialGradient(px, py, 0, px, py, r * 1.9);
    g.addColorStop(0, `rgba(255,255,255,0.95)`);
    g.addColorStop(0.35, `rgba(${glow},0.9)`);
    g.addColorStop(1, `rgba(${glow},0)`);
    ctx.fillStyle = g;
    ctx.shadowColor = `rgba(${glow},0.9)`;
    ctx.shadowBlur = (behind ? 4 : 10) * dpr;
    ctx.beginPath(); ctx.arc(px, py, r * 1.9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function frame(time) {
    const now = new Date();
    const t = reduceMotion ? 0 : time;
    const half = (S * dpr) / 2;
    const cx = half, cy = half;
    const dialR = half * 0.6;

    const spins = {};
    for (const ring of RINGS) {
      const idle = ring.key === 'c'
        ? Math.sin(t * 0.0008) * 8
        : (t * ring.idle) % 360;
      spins[ring.key] = ring.base + idle + scrollProgress * ring.scroll;
    }

    ctx.clearRect(0, 0, W, H);

    // 1) Rear halves of all rings (z < 0)
    const cache = {};
    for (const ring of RINGS) {
      const pts = ringPoints(ring, spins[ring.key], half);
      cache[ring.key] = pts;
      const proj = pts.map((p) => ({ ...p, s: project(p.x, p.y, p.z, cx, cy, half) }));
      cache[ring.key + '_p'] = proj;
      strokeRingPass(pts.map((p, i) => ({ ...p, sx: proj[i].s[0], sy: proj[i].s[1] })), ring, cx, cy, half, false);
    }

    // 1b) Rear orbs (behind the dial => occluded naturally, drawn before dial)
    const orbDraws = [];
    for (const o of ORBS) {
      const ring = RINGS.find((r) => r.key === o.ring);
      const ang = (t * o.speed * o.dir + o.phase + scrollProgress * ring.scroll * 0.25) * D2R;
      const R = ring.r * half;
      const [x, y, z] = orient(R * Math.cos(ang), R * Math.sin(ang), 0, ring.tiltX, ring.tiltY, spins[ring.key]);
      const [sx, sy, s] = project(x, y, z, cx, cy, half);
      orbDraws.push({ o, sx, sy, s, z, behind: z < 0 });
      if (z < 0) drawOrb(sx, sy, o.size * 0.85, o.glow, s, true);
    }

    // 2) Dial (opaque => covers rear geometry)
    drawDial(cx, cy, dialR, now);

    // 3) Front halves of all rings (z >= 0)
    for (const ring of RINGS) {
      const pts = cache[ring.key];
      strokeRingPass(pts, ring, cx, cy, half, true);
    }

    // 3b) Front orbs
    for (const d of orbDraws) {
      if (!d.behind) drawOrb(d.sx, d.sy, d.o.size, d.o.glow, d.s, false);
    }

    if (!reduceMotion) requestAnimationFrame(frame);
  }

  if (reduceMotion) {
    frame(0);
  } else {
    requestAnimationFrame(frame);
  }
})();
