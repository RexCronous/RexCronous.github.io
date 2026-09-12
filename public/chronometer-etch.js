/* Chronometer Etch: flat engraved astrolabe. 1px hairlines, no tubes, no bloom.
   Depth from layering + opacity only. Palette matches portfolio.css tokens. */
(function () {
  const canvas = document.getElementById('chronoGL');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ROMAN = ['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
  const D2R = Math.PI / 180;
  const FOCAL = 6.0;

  // r + tilts chosen so minor axes clear dial (0.48) + bezel (~0.51).
  // frgb/brgb + fa/ba pairs drive the horizon gradient: each segment lerps
  // between rear etch and front line, so no hard layering cut at z=0.
  const RINGS = [
    { key: 'a', kind: 'brass', r: 0.78, tiltX: 14, tiltY: 26, base: 27,
      idle: 4.5, scroll: 140, width: 1.5,
      frgb: [241,198,107], fa: 0.88, brgb: [214,154,58], ba: 0.30 },
    { key: 'b', kind: 'star', r: 0.70, tiltX: 20, tiltY: -16, base: -38,
      idle: -3.2, scroll: -110, width: 1,
      frgb: [169,201,237], fa: 0.80, brgb: [169,201,237], ba: 0.28 },
    { key: 'c', kind: 'meridian', r: 0.86, tiltX: 0, tiltY: 0, base: 0,
      idle: 0, scroll: 0, width: 1,
      frgb: [214,154,58], fa: 0.30, brgb: [214,154,58], ba: 0.30 },
  ];
  const ORBS = [
    { ring: 'a', speed: 11, dir: 1, phase: 0, size: 3.5 },
    { ring: 'b', speed: 8, dir: -1, phase: 145, size: 3.5 },
    { ring: 'c', speed: 5, dir: 1, phase: 220, size: 2.5 },
  ];

  let S = 0, dpr = 1;
  let scrollP = window.__chronoScroll || 0;
  addEventListener('chrono:scroll', (e) => {
    if (typeof e.detail === 'number') scrollP = e.detail;
  });
  addEventListener('scroll', () => {
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    scrollP = Math.min(1, Math.max(0, scrollY / max));
  }, { passive: true });

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const css = Math.max(280, Math.min(rect.width || 760, 760));
    dpr = Math.min(2, devicePixelRatio || 1);
    S = css;
    canvas.width = Math.round(css * dpr);
    canvas.height = Math.round(css * dpr);
    canvas.style.width = css + 'px';
    canvas.style.height = css + 'px';
  }
  addEventListener('resize', resize, { passive: true });
  resize();

  function orient(x, y, z, tx, ty, sp) {
    tx *= D2R; ty *= D2R; sp *= D2R;
    const y1 = y * Math.cos(tx) - z * Math.sin(tx);
    const z1 = y * Math.sin(tx) + z * Math.cos(tx);
    const x2 = x * Math.cos(ty) + z1 * Math.sin(ty);
    const z2 = -x * Math.sin(ty) + z1 * Math.cos(ty);
    return [x2 * Math.cos(sp) - y1 * Math.sin(sp), x2 * Math.sin(sp) + y1 * Math.cos(sp), z2];
  }
  function project(x, y, z, cx, cy, half) {
    const s = FOCAL / (FOCAL + (z / half) * 0.5);
    return [cx + x * s, cy + y * s, z];
  }
  function ringPoints(ring, spin, half) {
    const N = 360, pts = [];
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2;
      const R = ring.r * half;
      const [x, y, z] = orient(R * Math.cos(t), R * Math.sin(t), 0, ring.tiltX, ring.tiltY, spin);
      pts.push({ x, y, z });
    }
    return pts;
  }

  // Depth range of a tilted ring: max |z| over the loop is
  // R * sqrt(sin²ty + sin²tx·cos²ty). Used to normalize the gradient.
  function ringMaxZ(ring, half) {
    const sx = Math.sin(ring.tiltX * D2R), sy = Math.sin(ring.tiltY * D2R);
    const m = Math.sqrt(sy * sy + sx * sx * (1 - sy * sy));
    return Math.max(ring.r * half * m, ring.r * half * 0.08);
  }

  // Continuous gradient line along ring loop. For each segment between pts[i]
  // and pts[i+1], opacity and color are computed from average depth z.
  // z in [-maxZ, +maxZ] -> smoothstep t in [0, 1], so the front dissolves
  // into the rear with no visible seam. frontOnly (the pass drawn over the
  // dial) additionally fades alpha to zero across a small band around the
  // horizon, so its ends melt into the full loop underneath instead of
  // ending in a cut.
  function strokeGradRing(pts, ring, cx, cy, half, frontOnly, maxZ) {
    const N = pts.length - 1;
    const BAND = 0.18; // horizon fade half-width, as a fraction of maxZ
    const BINS = 24; // ponytail: 24 depth tones preserve the etched gradient without 360 strokes
    const buckets = Array.from({ length: BINS }, () => []);
    const [fr, fg, fb] = ring.frgb, [br, bg, bb] = ring.brgb;
    const dR = fr - br, dG = fg - bg, dB = fb - bb, dA = ring.fa - ring.ba;

    for (let i = 0; i < N; i++) {
      const p1 = pts[i], p2 = pts[i + 1];
      const avgZ = (p1.z + p2.z) * 0.5;
      const norm = Math.max(0, Math.min(1, (avgZ + maxZ) / (2 * maxZ)));
      const t = norm * norm * (3 - 2 * norm);
      let a = ring.ba + dA * t;
      if (frontOnly) {
        const f = Math.max(0, Math.min(1, (avgZ + BAND * maxZ) / (2 * BAND * maxZ)));
        const fs = f * f * (3 - 2 * f);
        if (fs <= 0.01) continue;
        a *= fs;
      }
      const bin = Math.min(BINS - 1, Math.floor(t * BINS));
      buckets[bin].push({ p1, p2, r: Math.round(br + dR * t), g: Math.round(bg + dG * t), b: Math.round(bb + dB * t), a });
    }

    ctx.save();
    ctx.lineWidth = ring.width * dpr;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    if (ring.kind === 'meridian') ctx.setLineDash([5 * dpr, 6 * dpr]);
    for (const bucket of buckets) {
      if (!bucket.length) continue;
      const sample = bucket[0];
      ctx.strokeStyle = `rgba(${sample.r},${sample.g},${sample.b},${sample.a.toFixed(3)})`;
      ctx.beginPath();
      for (const segment of bucket) {
        const [x1, y1] = project(segment.p1.x, segment.p1.y, segment.p1.z, cx, cy, half);
        const [x2, y2] = project(segment.p2.x, segment.p2.y, segment.p2.z, cx, cy, half);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Brass etched scale: 60 hairline ticks riding just inside the brass loop.
  function brassScale(pts, cx, cy, half) {
    ctx.save();
    ctx.strokeStyle = 'rgba(214,154,58,0.30)';
    ctx.lineWidth = 1 * dpr;
    for (let i = 0; i < 60; i++) {
      const idx = Math.floor((i / 60) * (pts.length - 1));
      const p = pts[idx], q = pts[Math.min(idx + 1, pts.length - 1)];
      const [sx, sy] = project(p.x, p.y, p.z, cx, cy, half);
      const [qx, qy] = project(q.x, q.y, q.z, cx, cy, half);
      let dx = qx - sx, dy = qy - sy;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      // inward normal toward center
      let nx = cx - sx, ny = cy - sy;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl; ny /= nl;
      const maj = i % 5 === 0;
      const L = (maj ? 7 : 4) * dpr;
      ctx.globalAlpha = p.z < 0 ? 0.35 : 0.8;
      ctx.beginPath();
      ctx.moveTo(sx + nx * 3 * dpr, sy + ny * 3 * dpr);
      ctx.lineTo(sx + nx * (3 * dpr + L), sy + ny * (3 * dpr + L));
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // Star stations: 12 small diamonds on the star loop.
  function starStations(pts, cx, cy, half) {
    ctx.save();
    for (let i = 0; i < 12; i++) {
      const p = pts[Math.floor((i / 12) * (pts.length - 1))];
      const [sx, sy] = project(p.x, p.y, p.z, cx, cy, half);
      const r = 3.2 * dpr;
      ctx.globalAlpha = p.z < 0 ? 0.35 : 0.85;
      ctx.strokeStyle = 'rgba(169,201,237,0.8)';
      ctx.lineWidth = 1 * dpr;
      ctx.beginPath();
      ctx.moveTo(sx, sy - r); ctx.lineTo(sx + r, sy);
      ctx.lineTo(sx, sy + r); ctx.lineTo(sx - r, sy);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawDial(cx, cy, dialR, now) {
    const g = ctx.createRadialGradient(cx, cy, dialR * 0.1, cx, cy, dialR);
    g.addColorStop(0, '#0c1223');
    g.addColorStop(0.75, '#0a0e20');
    g.addColorStop(1, '#070a17');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, dialR, 0, Math.PI * 2); ctx.fill();
    // dial bezel: outer brass + inner hairline
    ctx.lineWidth = 2 * dpr;
    ctx.strokeStyle = 'rgba(214,154,58,0.9)';
    ctx.beginPath(); ctx.arc(cx, cy, dialR, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1 * dpr;
    ctx.strokeStyle = 'rgba(214,154,58,0.42)';
    ctx.beginPath(); ctx.arc(cx, cy, dialR * 0.93, 0, Math.PI * 2); ctx.stroke();

    // minute + hour track: full 60 ticks, majors longer/brass
    for (let i = 0; i < 60; i++) {
      const a = i * 6 * D2R, maj = i % 5 === 0;
      ctx.strokeStyle = maj ? 'rgba(241,198,107,0.95)' : 'rgba(244,233,201,0.38)';
      ctx.lineWidth = (maj ? 2 : 1) * dpr;
      ctx.beginPath();
      ctx.moveTo(cx + dialR * (maj ? 0.87 : 0.92) * Math.sin(a), cy - dialR * (maj ? 0.87 : 0.92) * Math.cos(a));
      ctx.lineTo(cx + dialR * 0.96 * Math.sin(a), cy - dialR * 0.96 * Math.cos(a));
      ctx.stroke();
    }

    // dual-track divider: separates outer minute ring from hour numeral ring
    ctx.strokeStyle = 'rgba(214,154,58,0.30)';
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath(); ctx.arc(cx, cy, dialR * 0.85, 0, Math.PI * 2); ctx.stroke();

    // hour ring: Roman numerals centered on their own track
    ctx.fillStyle = '#f1c66b';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${dialR * 0.12}px Cherotta, serif`;
    for (let i = 0; i < 12; i++) {
      const a = i * 30 * D2R;
      ctx.fillText(ROMAN[i], cx + dialR * 0.72 * Math.sin(a), cy - dialR * 0.72 * Math.cos(a));
    }
    // reticle + telemetry
    ctx.strokeStyle = 'rgba(214,154,58,0.35)';
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath(); ctx.arc(cx, cy, dialR * 0.52, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(169,201,237,0.75)';
    ctx.font = `${Math.max(9 * dpr, dialR * 0.065)}px 'Lilliput Steps', sans-serif`;
    ctx.fillText('CRONOUS // UTC+07', cx, cy + dialR * 0.30);
    // hands
    const s = now.getSeconds() + now.getMilliseconds() / 1000;
    const m = now.getMinutes() + s / 60;
    const h = (now.getHours() % 12) + m / 60;
    hand(cx, cy, h * 30, dialR * 0.46, 4 * dpr, '#f1c66b');
    hand(cx, cy, m * 6, dialR * 0.66, 2.5 * dpr, '#f1c66b');
    hand(cx, cy, s * 6, dialR * 0.78, 1.2 * dpr, '#a9c9ed');
    ctx.fillStyle = '#f1c66b';
    ctx.beginPath(); ctx.arc(cx, cy, 5 * dpr, 0, Math.PI * 2); ctx.fill();
  }
  function hand(cx, cy, deg, len, w, col) {
    const a = deg * D2R;
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - len * 0.12 * Math.sin(a), cy + len * 0.12 * Math.cos(a));
    ctx.lineTo(cx + len * Math.sin(a), cy - len * Math.cos(a));
    ctx.stroke();
  }

  // Flat dot + small halo. Glow/opacity/size lerp continuously with depth t
  // (0 = deepest rear, 1 = closest front), so crossing layers never pops.
  function drawOrb(sx, sy, size, glow, t) {
    const r = size * (0.85 + 0.15 * t) * dpr;
    ctx.save();
    const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 3.4);
    halo.addColorStop(0, `rgba(${glow},${(0.25 + 0.30 * t).toFixed(3)})`);
    halo.addColorStop(1, `rgba(${glow},0)`);
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(sx, sy, r * 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.4 + 0.55 * t;
    ctx.fillStyle = `rgba(${glow},1)`;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,249,214,0.9)';
    ctx.beginPath(); ctx.arc(sx - r * 0.25, sy - r * 0.25, r * 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  // Depth t for an orb z on its ring (same normalization as the ring gradient).
  function orbT(z, maxZ) {
    const norm = Math.max(0, Math.min(1, (z + maxZ) / (2 * maxZ)));
    return norm * norm * (3 - 2 * norm);
  }

  function frame(t) {
    const now = new Date();
    const ts = reduceMotion ? 0 : t / 1000;
    const half = (S * dpr) / 2;
    const cx = half, cy = half;
    const dialR = half * 0.48;
    const spins = {};
    for (const r of RINGS) spins[r.key] = r.base + ts * r.idle + scrollP * r.scroll;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // rear geometry first
    const cache = {}, zmax = {};
    for (const r of RINGS) {
      cache[r.key] = ringPoints(r, spins[r.key], half);
      zmax[r.key] = ringMaxZ(r, half);
    }
    // brass scale + stations ride behind too (etched into the loop)
    brassScale(cache.a, cx, cy, half);
    starStations(cache.b, cx, cy, half);
    for (const r of RINGS) {
      // Full gradient loop; the dial below will occlude its rear half.
      strokeGradRing(cache[r.key], r, cx, cy, half, false, zmax[r.key]);
    }
    // rear orbs (occluded by dial)
    const draws = [];
    const glowOf = { a: '241,198,107', b: '169,201,237', c: '214,154,58' };
    for (const o of ORBS) {
      const r = RINGS.find((k) => k.key === o.ring);
      const a = (ts * o.speed * o.dir + o.phase + scrollP * r.scroll * 0.25) * D2R;
      const R = r.r * half;
      const [x, y, z] = orient(R * Math.cos(a), R * Math.sin(a), 0, r.tiltX, r.tiltY, spins[r.key]);
      const [sx, sy] = project(x, y, z, cx, cy, half);
      const t = orbT(z, zmax[r.key]);
      draws.push({ o, sx, sy, z, t });
      if (z < 0) drawOrb(sx, sy, o.size, glowOf[o.ring], t);
    }
    // dial occludes rear
    drawDial(cx, cy, dialR, now);
    // front gradient arcs (depth-lerped; no hard cuts at z=0)
    for (const r of RINGS) {
      if (r.kind === 'meridian') continue;
      strokeGradRing(cache[r.key], r, cx, cy, half, true, zmax[r.key]);
    }
    for (const d of draws) {
      if (d.z >= 0) drawOrb(d.sx, d.sy, d.o.size, glowOf[d.o.ring], d.t);
    }
    if (!reduceMotion) requestAnimationFrame(frame);
  }
  if (reduceMotion) frame(0);
  else requestAnimationFrame(frame);
})();
