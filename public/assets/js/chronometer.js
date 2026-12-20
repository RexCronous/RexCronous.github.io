(function () {
  const canvas = document.getElementById('chronoCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const container = canvas.parentElement;
  const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = mqReduced.matches;

  const D2R = Math.PI / 180;
  const DEG_FULL = 360;
  const DEG_HALF = 180;
  const FOCAL = 6.0;

  const MS_PER_SECOND = 1000;
  const MS_PER_DAY = 86400000;
  const UNIX_EPOCH_JD = 2440587.5;
  const J2000_JD = 2451545.0;
  const JULIAN_CENTURY_DAYS = 36525;
  const OBLIQUITY_MEAN_DEG = 23.44;
  const SYNODIC_MONTH_DAYS = 29.530588;
  const SIDEREAL_DEG_PER_DAY = 360.985647;
  const MINUTES_PER_DAY = 1440;
  const MOON_MAX_DECL_DEG = 5.14;
  const MOON_HA_DRIFT = 0.95;
  const MOON_HA_OFFSET_DEG = 12;
  const LENS_RATIO = 0.60;

  const MAX_DPR = 2;
  const SIZE_MIN = 240;
  const SIZE_FALLBACK = 440;
  const RING_SEGMENTS = 512;

  const TAU = Math.PI * 2;

  function pathTo(g, x, y, first) {
    if (first) g.moveTo(x, y); else g.lineTo(x, y);
  }

  function circlePath(g, x, y, r) {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
  }

  function strokeSpiral(g, cx, cy, spec) {
    g.beginPath();
    for (let i = 0; i <= spec.steps; i++) {
      const u = i / spec.steps;
      const a = (spec.phase || 0) + u * spec.turns * Math.PI * 2;
      const rr = spec.r0 + (spec.r1 - spec.r0) * u;
      pathTo(g, cx + Math.sin(a) * rr, cy - Math.cos(a) * rr, i === 0);
    }
    g.stroke();
  }

  const INK_BRASS  = '241,198,107';
  const INK_AMBER  = '214,154,58';
  const INK_STELLAR = '169,201,237';
  const INK_IVORY  = '239,230,210';

  const RINGS = [
    { key: 'a', kind: 'brass', r: 0.78, tiltX: 14, tiltY: 26, base: 27, idle: 0.008, scroll: 140, width: 2,
      frontInk: INK_BRASS, midInk: '198,162,104', backInk: '138,112,78',
      frontAlpha: 0.95, midAlpha: 0.74, backAlpha: 0.52 },
    { key: 'b', kind: 'star', r: 0.70, tiltX: 20, tiltY: -16, base: -38, idle: -0.006, scroll: -110, width: 1.6,
      frontInk: INK_STELLAR, midInk: '126,158,194', backInk: '82,108,142',
      frontAlpha: 0.95, midAlpha: 0.72, backAlpha: 0.52 },
    { key: 'c', kind: 'meridian', r: 0.86, tiltX: 0, tiltY: 0, base: 0, idle: 0, scroll: 0, width: 1,
      frontInk: INK_AMBER, midInk: INK_AMBER, backInk: INK_AMBER,
      frontAlpha: 0.4, midAlpha: 0.4, backAlpha: 0.4 },
  ];
  const ORBS = [
    { ring: 'a', speed: 0.02, dir: 1, phase: 0, size: 5, glow: INK_BRASS },
    { ring: 'b', speed: 0.016, dir: -1, phase: 145, size: 5, glow: INK_STELLAR },
    { ring: 'c', speed: 0.011, dir: 1, phase: 220, size: 3.5, glow: INK_AMBER },
  ];

  let W = 0, H = 0, S = 0, dpr = 1;

  let guiLayers = null;
  let guiSide = 0;
  let guiKey = '';

  function makeGuillocheSurface(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function invalidateGuilloche() { guiKey = ''; }

  const GUILLOCHE_INNER = 0.445;
  const GUILLOCHE_WAVES = 76;
  const GUILLOCHE_AMP = 0.011;
  const GUILLOCHE_STEPS = 84;
  const GUILLOCHE_WARP = 34;
  const GUILLOCHE_SWIRL = 6;
  const GUILLOCHE_WIDTH = 0.0026;
  const GUILLOCHE_PHASE = Math.PI / 2;
  const GUILLOCHE_PAD = 6;
  const GUILLOCHE_SPIN_BRASS = 0.055;
  const GUILLOCHE_SPIN_STELLAR = -0.037;

  function strokeWaveBand(g, cx, cy, R, spec) {
    const r0 = R * GUILLOCHE_INNER;
    g.strokeStyle = spec.strokeStyle;
    g.lineWidth = Math.max(0.6, R * GUILLOCHE_WIDTH);
    g.beginPath();
    for (let k = 0; k < GUILLOCHE_WAVES; k++) {
      const ph = (k / GUILLOCHE_WAVES) * Math.PI * 2 + spec.phase;
      for (let s = 0; s <= GUILLOCHE_STEPS; s++) {
        const u = s / GUILLOCHE_STEPS;
        const rr = r0 + (R - r0) * u;
        const warp = spec.warp((rr / R) * GUILLOCHE_WARP + ph * 3) * ((R * GUILLOCHE_AMP) / rr) * GUILLOCHE_SWIRL;
        const a = ph + warp;
        pathTo(g, cx + Math.sin(a) * rr, cy - Math.cos(a) * rr, s === 0);
      }
    }
    g.stroke();
  }

  function guillocheBands() {
    return [
      {
        phase: 0, warp: Math.sin, spin: GUILLOCHE_SPIN_BRASS,
        strokeStyle: `rgba(${INK_BRASS},0.17)`,
      },
      {
        phase: GUILLOCHE_PHASE, warp: Math.cos, spin: GUILLOCHE_SPIN_STELLAR,
        strokeStyle: `rgba(${INK_STELLAR},0.095)`,
      },
    ];
  }

  // Each band is baked once per size; animating the plate is then two transformed
  // blits per frame instead of ~13k trig calls plus ~13k path segments.
  function ensureGuilloche(R) {
    const side = Math.ceil(2 * R + 2 * GUILLOCHE_PAD);
    const key = side + '@' + dpr;
    if (key === guiKey && guiLayers) return;
    const px = Math.ceil(side * dpr);
    const c = side / 2;
    guiLayers = guillocheBands().map((spec) => {
      const surface = makeGuillocheSurface(px, px);
      const g = surface.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, side, side);
      g.save();
      circlePath(g, c, c, R);
      g.clip();
      strokeWaveBand(g, c, c, R, spec);
      g.restore();
      return { surface, spin: spec.spin };
    });
    guiSide = side;
    guiKey = key;
  }

  function paintGuilloche(ctx, cx, cy, R, seconds) {
    ensureGuilloche(R);
    for (const layer of guiLayers) {
      const angle = seconds * layer.spin;
      ctx.save();
      ctx.imageSmoothingQuality = 'high';
      ctx.translate(cx, cy);
      if (angle) ctx.rotate(angle);
      ctx.drawImage(layer.surface, -guiSide / 2, -guiSide / 2, guiSide, guiSide);
      ctx.restore();
    }
  }
  let scrollProgress = 0;

  function resize() {
    const rect = container.getBoundingClientRect();
    const css = Math.max(SIZE_MIN, rect.width || SIZE_FALLBACK);
    dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    S = css;
    W = H = Math.round(css * dpr);
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = css + 'px';
    canvas.style.height = css + 'px';
    invalidateGuilloche();
  }
  window.addEventListener('resize', () => {
    resize();
    queueMicrotask(() => { if (!running) frame(0); });
  }, { passive: true });
  resize();

  function onScroll() {
    const y = window.scrollY || 0;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scrollProgress = Math.min(1, Math.max(0, y / max));
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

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

  function project(x, y, z, face) {
    const s = FOCAL / (FOCAL + z / face.half * 0.5);
    return [face.cx + x * s, face.cy + y * s, s, z];
  }

  function ringPoints(ring, spin, face) {
    const N = RING_SEGMENTS;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2;
      const R = ring.r * face.half;
      const [x, y, z] = orient(R * Math.cos(t), R * Math.sin(t), 0, ring.tiltX, ring.tiltY, spin);
      pts.push({ t, x, y, z });
    }
    return pts;
  }

  function strokeRing(pts, ring, face, alpha) {
    const n = pts.length - 1;
    const proj = new Array(n + 1);
    for (let i = 0; i <= n; i++) {
      proj[i] = project(pts[i].x, pts[i].y, pts[i].z, face);
    }

    let zMin = Infinity, zMax = -Infinity, zMinPt = null, zMaxPt = null;
    for (let i = 0; i < n; i++) {
      if (pts[i].z < zMin) { zMin = pts[i].z; zMinPt = proj[i]; }
      if (pts[i].z > zMax) { zMax = pts[i].z; zMaxPt = proj[i]; }
    }

    ctx.save();
    ctx.lineWidth = ring.width * dpr;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 1;

    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      pathTo(ctx, proj[i][0], proj[i][1], i === 0);
    }
    ctx.closePath();

    // z grows with distance from the viewer, so zMax is the far/back edge and
    // zMin is the near/front edge. Put the ramp on that axis so the front half
    // is brightest and the back half is dimmest.
    if (zMinPt && zMaxPt && zMax - zMin > 1e-6) {
      const grad = ctx.createLinearGradient(zMaxPt[0], zMaxPt[1], zMinPt[0], zMinPt[1]);
      const stops = [
        [0.00, ring.backInk, ring.backAlpha],
        [0.50, ring.midInk, ring.midAlpha],
        [1.00, ring.frontInk, ring.frontAlpha],
      ];
      for (const [at, ink, a] of stops) {
        grad.addColorStop(at, `rgba(${ink},${a * alpha})`);
      }
      ctx.strokeStyle = grad;
    } else {
      ctx.strokeStyle = `rgba(${ring.frontInk},${ring.frontAlpha * alpha})`;
    }
    ctx.stroke();
    ctx.restore();
  }


  const LAT = -7.2575;
  const LON = 112.7521;

  function sunPosition(date) {
    const jd = date.getTime() / MS_PER_DAY + UNIX_EPOCH_JD;
    const T = (jd - J2000_JD) / JULIAN_CENTURY_DAYS;
    const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % DEG_FULL;
    const M = 357.52911 + T * (35999.05029 - T * 0.0001537);
    const e = 0.016708634 - T * (0.000042037 + T * 0.0000001267);
    const Mr = M * D2R;
    const C = Math.sin(Mr) * (1.914602 - T * (0.004817 + T * 0.000014))
            + Math.sin(2 * Mr) * (0.019993 - T * 0.000101)
            + Math.sin(3 * Mr) * 0.000289;
    const trueLong = L0 + C;
    const omega = 125.04 - 1934.136 * T;
    const lambda = trueLong - 0.00569 - 0.00478 * Math.sin(omega * D2R);
    const eps0 = 23 + (26 + (21.448 - 2775.4379 * T) / 60) / 60;
    const eps = eps0 + 0.00256 * Math.cos(omega * D2R);
    const decl = Math.asin(Math.sin(eps * D2R) * Math.sin(lambda * D2R)) / D2R;

    const y = Math.tan((eps / 2) * D2R); const y2 = y * y;
    const eot = 4 / D2R * (
      y2 * Math.sin(2 * L0 * D2R)
      - 2 * e * Math.sin(Mr)
      + 4 * e * y2 * Math.sin(Mr) * Math.cos(2 * L0 * D2R)
      - 0.5 * y2 * y2 * Math.sin(4 * L0 * D2R)
      - 1.25 * e * e * Math.sin(2 * Mr)) / 60;

    const utcMin = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
    const solarMin = (utcMin + eot + 4 * LON) % MINUTES_PER_DAY;
    const ha = (solarMin / 4 - 180);

    const haR = ha * D2R, latR = LAT * D2R, dR = decl * D2R;
    const sinAlt = Math.sin(latR) * Math.sin(dR) + Math.cos(latR) * Math.cos(dR) * Math.cos(haR);
    const alt = Math.asin(sinAlt) / D2R;
    const cosAz = (Math.sin(dR) - Math.sin(latR) * sinAlt) / (Math.cos(latR) * Math.cos(Math.asin(sinAlt)));
    let az = Math.acos(Math.max(-1, Math.min(1, cosAz))) / D2R;
    if (ha > 0) az = 360 - az;
    return { alt, az, decl, ha };
  }

  function equationOfTime(date) {
    const dayOfYear = Math.floor((date - new Date(date.getFullYear(), 0, 0)) / MS_PER_DAY);
    const b = (2 * Math.PI * (dayOfYear - 81)) / 364;
    return 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  }

  const PLATE = {
    rOfDec(d) { return Math.tan(((90 + d) / 2) * D2R) / Math.tan(((90 + OBLIQUITY_MEAN_DEG) / 2) * D2R); },
  };
  const ZODIAC = ['\u2648','\u2649','\u264A','\u264B','\u264C','\u264D','\u264E','\u264F','\u2650','\u2651','\u2652','\u2653'];
  const R_CANCER = 1.0;
  const R_EQUATOR = 0.6564;
  const R_CAPRICORN = 0.4308;

  function altRadiusAt(altDeg, Hdeg) {
    const H = Hdeg * D2R, latr = LAT * D2R, ar = altDeg * D2R;
    const A = Math.sin(latr), B = Math.cos(latr) * Math.cos(H), C = Math.sin(ar);
    const R0 = Math.hypot(A, B);
    if (R0 === 0) return null;
    const phi = Math.atan2(A, B);
    const cosTerm = C / R0;
    if (Math.abs(cosTerm) > 1) return null;
    const d1 = Math.acos(cosTerm) - phi;
    const d2 = -Math.acos(cosTerm) - phi;
    const dec = Math.abs(d1) < Math.abs(d2) ? d1 : d2;
    return { dec: dec / D2R, r: PLATE.rOfDec(dec / D2R) };
  }

  function spinXY(x, y, deg) {
    const a = deg * D2R, c = Math.cos(a), s = Math.sin(a);
    return [x * c - y * s, x * s + y * c];
  }

  function plateXY(decl, haDeg, R) {
    const r = PLATE.rOfDec(decl) * R;
    const [x, y] = spinXY(0, -r, haDeg);
    return [x, y, r];
  }

  function drawGearRing(cx, cy, r, teeth, spin, alpha, spokes) {
    const rRoot = r * 0.90, rRimIn = r * 0.78, rHub = r * 0.15;
    const halfTip = (Math.PI / teeth) * 0.30, halfRoot = (Math.PI / teeth) * 0.52;
    const P = (rad, ang) => [cx + Math.sin(ang) * rad, cy - Math.cos(ang) * rad];

    ctx.save();
    circlePath(ctx, cx, cy, rRoot * 0.995);
    ctx.arc(cx, cy, rRimIn, 0, Math.PI * 2, true);
    ctx.fillStyle = `rgba(14,20,34,${Math.min(0.42, alpha * 0.62)})`;
    ctx.fill('evenodd');

    ctx.strokeStyle = `rgba(${INK_BRASS},${alpha})`;
    ctx.lineWidth = Math.max(1.1, r * 0.022);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a = spin + (i / teeth) * Math.PI * 2;
      const p0 = P(rRoot, a - halfRoot), p1 = P(r, a - halfTip);
      const p2 = P(r, a + halfTip), p3 = P(rRoot, a + halfRoot);
      pathTo(ctx, p0[0], p0[1], i === 0);
      ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]);
    }
    ctx.closePath();
    ctx.stroke();

    circlePath(ctx, cx, cy, rRimIn);
    ctx.stroke();
    ctx.beginPath();
    for (let k = 0; k < spokes; k++) {
      const a = spin + (k / spokes) * Math.PI * 2;
      const q0 = P(rHub, a), q1 = P(rRimIn, a);
      ctx.moveTo(q0[0], q0[1]); ctx.lineTo(q1[0], q1[1]);
    }
    ctx.stroke();
    circlePath(ctx, cx, cy, rHub);
    ctx.stroke();
    ctx.restore();
  }



  function drawKnurl(cx, cy, r, count, alpha) {
    ctx.save();
    ctx.lineWidth = Math.max(0.6, r * 0.006);
    ctx.strokeStyle = `rgba(${INK_BRASS},${alpha})`;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      ctx.moveTo(cx + Math.sin(a) * r * 0.985, cy - Math.cos(a) * r * 0.985);
      ctx.lineTo(cx + Math.sin(a) * r, cy - Math.cos(a) * r);
    }
    ctx.stroke();
    ctx.restore();
  }

  let assemble = 1;
  const ASSEMBLE_MS = 2100;
  let assembleStart = 0;

  const FACE_FROM = 0.58, FACE_TO = 0.92;

  const smoothstep = (t) => t * t * (3 - 2 * t);
  function faceAlpha(a) {
    if (a <= FACE_FROM) return 0;
    if (a >= FACE_TO) return 1;
    return smoothstep((a - FACE_FROM) / (FACE_TO - FACE_FROM));
  }

  const ORBIT_LINE_MS = 1100;
  const ORBIT_ORB_DELAY_MS = 320;
  const ORBIT_ORB_MS = 900;

  function drawDial(cx, cy, dialR, now, seconds) {
    const sun = sunPosition(now);
    const R = dialR;

    ctx.save();
    circlePath(ctx, cx, cy, dialR); ctx.clip();

    const onionPlate = faceAlpha(assemble);

    const faceIris = false;

    const traceAlt = (altDeg, steps) => {
      const pts = [];
      let started = false;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const H = -DEG_HALF + (i / steps) * DEG_FULL;
        const s1 = altRadiusAt(altDeg, H);
        if (!s1 || s1.r > 1.02) { started = false; continue; }
        const [x, y] = spinXY(0, -s1.r * R, H);
        pathTo(ctx, cx + x, cy + y, !started);
        started = true;
      }
    };

    if (onionPlate > 0) {
      ctx.save(); ctx.globalAlpha = onionPlate;
      ctx.fillStyle = 'rgba(5,8,18,1)';
      ctx.fillRect(cx - dialR, cy - dialR, dialR * 2, dialR * 2);
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = onionPlate;

    const altK = Math.max(0, Math.sin(Math.max(0, sun.alt) * D2R));
    const skyA = 0.62 + 0.34 * altK;
    const skyG = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.70);
    skyG.addColorStop(0, `rgba(66,140,226,${skyA})`);
    skyG.addColorStop(1, `rgba(24,62,124,${skyA * 0.78})`);
    traceAlt(0, 180);
    ctx.closePath();
    ctx.fillStyle = skyG;
    ctx.fill();

    traceAlt(-18, 180);
    ctx.closePath();
    ctx.fillStyle = 'rgba(4,6,16,0.92)';
    ctx.fill();

    ctx.strokeStyle = `rgba(${INK_AMBER},0.48)`;
    ctx.lineWidth = Math.max(1, R * 0.0045);
    traceAlt(0, 180); ctx.stroke();
    ctx.setLineDash([Math.max(2, R * 0.012), Math.max(3, R * 0.018)]);
    ctx.strokeStyle = `rgba(${INK_STELLAR},0.36)`;
    ctx.lineWidth = Math.max(0.8, R * 0.003);
    traceAlt(-18, 180); ctx.stroke();
    ctx.setLineDash([]);

    const circle = (r, alpha, w) => {
      ctx.strokeStyle = `rgba(${INK_BRASS},${alpha})`;
      ctx.lineWidth = Math.max(0.8, R * w);
      circlePath(ctx, cx, cy, r * R); ctx.stroke();
    };
    circle(R_CANCER, 0.90, 0.008);
    drawKnurl(cx, cy, R * R_CANCER, 132, 0.30);
    circle(R_EQUATOR, 0.30, 0.0035);
    circle(R_CANCER, 0.30, 0.0035);

    if (onionPlate > 0) {
      ctx.save();
      circlePath(ctx, cx, cy, R * 1.000); ctx.clip();
      paintGuilloche(ctx, cx, cy, R, seconds);
      ctx.restore();
    }

    const zc = (R_CANCER + R_CAPRICORN) / 2 * R;
    const zOff = (R_CANCER - R_CAPRICORN) / 2 * R;
    const ringHourAngle = (((now.getTime() / MS_PER_DAY) * 360) % DEG_FULL);
    const za = ringHourAngle * D2R;
    const zcx = cx + Math.sin(za) * zOff, zcy = cy - Math.cos(za) * zOff;
    const zr = zc;

    ctx.save();
    ctx.strokeStyle = `rgba(${INK_BRASS},0.85)`;
    ctx.lineWidth = Math.max(1.2, R * 0.011);
    circlePath(ctx, zcx, zcy, zr); ctx.stroke();
    ctx.strokeStyle = `rgba(${INK_BRASS},0.35)`;
    ctx.lineWidth = Math.max(0.6, R * 0.003);
    circlePath(ctx, zcx, zcy, zr - R * 0.028); ctx.stroke();
    circlePath(ctx, zcx, zcy, zr + R * 0.028); ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = za + (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(zcx + Math.sin(a) * (zr - R * 0.028), zcy - Math.cos(a) * (zr - R * 0.028));
      ctx.lineTo(zcx + Math.sin(a) * (zr + R * 0.028), zcy - Math.cos(a) * (zr + R * 0.028));
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.fillStyle = `rgba(${INK_IVORY},0.62)`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.max(6, Math.round(R * 0.050))}px serif`;
    for (let i = 0; i < 12; i++) {
      const a = za + (i / 12) * Math.PI * 2 + Math.PI / 12;
      const rr = zr;
      ctx.fillText(ZODIAC[i], zcx + Math.sin(a) * rr, zcy - Math.cos(a) * rr);
    }
    ctx.restore();

    const [sx0, sy0, sr] = plateXY(sun.decl, sun.ha, R);
    const sx = cx + sx0, sy = cy + sy0;
    ctx.save();
    const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 0.055);
    sg.addColorStop(0, 'rgba(255,248,222,1)');
    sg.addColorStop(0.42, `rgba(${INK_BRASS},0.92)`);
    sg.addColorStop(1, `rgba(${INK_BRASS},0)`);
    ctx.fillStyle = sg;
    circlePath(ctx, sx, sy, R * 0.055); ctx.fill();
    ctx.fillStyle = `rgba(${INK_BRASS},1)`;
    circlePath(ctx, sx, sy, R * 0.018); ctx.fill();
    ctx.restore();

    const synodic = ((now.getTime() / MS_PER_DAY) % SYNODIC_MONTH_DAYS);
    const moonDecl = MOON_MAX_DECL_DEG * Math.sin((synodic / SYNODIC_MONTH_DAYS) * Math.PI * 2);
    const [mx0, my0] = plateXY(moonDecl, sun.ha * MOON_HA_DRIFT + MOON_HA_OFFSET_DEG, R);
    const mx = cx + mx0, my = cy + my0;
    ctx.save();
    ctx.fillStyle = `rgba(${INK_STELLAR},0.92)`;
    circlePath(ctx, mx, my, R * 0.019); ctx.fill();
    ctx.fillStyle = 'rgba(4,7,16,0.80)';
    const ph = (synodic / SYNODIC_MONTH_DAYS) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(mx, my, R * 0.019, -Math.PI / 2 + ph, -Math.PI / 2 + ph + Math.PI); ctx.fill();
    ctx.restore();

    const gst = (((now.getTime() / MS_PER_DAY) * SIDEREAL_DEG_PER_DAY) % DEG_FULL);
    const [tx, ty] = spinXY(0, -R_CANCER * R * 0.955, gst);
    ctx.save();
    ctx.fillStyle = `rgba(${INK_STELLAR},0.95)`;
    ctx.strokeStyle = `rgba(${INK_STELLAR},0.55)`;
    ctx.lineWidth = Math.max(0.7, R * 0.003);
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      ctx.moveTo(cx + tx, cy + ty);
      ctx.lineTo(cx + tx + Math.sin(a) * R * 0.030, cy + ty - Math.cos(a) * R * 0.030);
    }
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    const seg = (e0, e1) => Math.max(0, Math.min(1, (assemble - e0) / (e1 - e0)));
    const ease = (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const chainSecs = now.getTime() / MS_PER_SECOND;
    const baseOmega = (2 * Math.PI) / 40;

    const M = {
      barrel:  { x: +0.194, y: +0.450, r: 0.285, teeth: 64, rate: -0.30, spokes: 6 },
      centre:  { x: +0.000, y: +0.000, r: 0.205, teeth: 48, rate: +1.00, spokes: 5 },
      third:   { x: -0.336, y: +0.114, r: 0.150, teeth: 36, rate: -1.42, spokes: 5 },
      fourth:  { x: -0.582, y: -0.006, r: 0.124, teeth: 30, rate: +1.85, spokes: 4 },
      escape:  { x: -0.650, y: -0.198, r: 0.080, teeth: 20, rate: -2.60, spokes: 0 },
      balance: { x: -0.523, y: -0.465, r: 0.215, teeth: 0,  rate: 0,     spokes: 0 },
    };
    const at = (w) => [cx + w.x * R, cy + w.y * R];

    {
      const pB = ease(seg(0.26, 0.46));
      if (pB > 0) {
      const [bx, by] = at(M.barrel);
      const br = M.barrel.r * R;
      drawGearRing(bx, by, br * 0.97, M.barrel.teeth,
                   M.barrel.rate * baseOmega * chainSecs, 0.60, 6);
      circlePath(ctx, bx, by, br * 0.52);
      ctx.fillStyle = `rgba(12,18,31,0.55)`; ctx.fill();
      drawKnurl(bx, by, br * 0.34, 26, 0.55);
      drawGearRing(bx, by, br * 0.30, 22, chainSecs * 0.56, 0.5, 0);
      ctx.strokeStyle = `rgba(${INK_BRASS},0.30)`;
      ctx.lineWidth = Math.max(0.8, br * 0.018);
      strokeSpiral(ctx, bx, by, { steps: 150, turns: 5.2, r0: br * 0.30, r1: br * 0.92, phase: Math.PI / 2 });
      }
    }

    ["centre", "third", "fourth", "escape"].forEach((nm, i) => {
      const w = M[nm], [wx, wy] = at(w);
      const p = ease(seg(0.30 + i * 0.055, 0.52 + i * 0.055));
      if (p <= 0) return;
      ctx.save();
      ctx.globalAlpha = p;
      const grow = 0.90 + 0.10 * p;
      drawGearRing(wx, wy, w.r * R * grow, w.teeth, w.rate * baseOmega * chainSecs,
                   0.58, w.spokes);
      ctx.restore();
    });

    {
      const pEsc = ease(seg(0.30 + 3 * 0.055, 0.52 + 3 * 0.055));
      const [ex, ey] = at(M.escape), er = M.escape.r * R;
      if (pEsc > 0) {
      ctx.save();
      ctx.globalAlpha = pEsc;
      ctx.strokeStyle = `rgba(${INK_BRASS},0.70)`;
      ctx.lineWidth = Math.max(1, er * 0.09);
      ctx.beginPath();
      for (let i = 0; i < 20; i++) {
        const a0 = (i / 20) * Math.PI * 2 + chainSecs * 0.02;
        const a1 = a0 + (Math.PI * 2 / 20) * 0.62;
        ctx.moveTo(ex + Math.sin(a0) * er * 0.80, ey - Math.cos(a0) * er * 0.80);
        ctx.lineTo(ex + Math.sin(a1) * er * 1.14, ey - Math.cos(a1) * er * 1.14);
      }
      ctx.stroke();
      ctx.restore();
      }
    }

    {
      const pBal = ease(seg(0.56, 0.76));
      if (pBal > 0) {
      ctx.save();
      ctx.globalAlpha = pBal;
      const [bx, by] = at(M.balance), br = M.balance.r * R;
      circlePath(ctx, bx, by, br);
      ctx.strokeStyle = `rgba(${INK_BRASS},0.62)`;
      ctx.lineWidth = Math.max(1.4, br * 0.055); ctx.stroke();
      ctx.beginPath();
      for (let k = 0; k < 2; k++) {
        const a = (k / 2) * Math.PI * 2 + chainSecs * 2.2;
        ctx.moveTo(bx + Math.sin(a) * br * 0.14, by - Math.cos(a) * br * 0.14);
        ctx.lineTo(bx + Math.sin(a) * br * 0.97, by - Math.cos(a) * br * 0.97);
      }
      ctx.lineWidth = Math.max(1.1, br * 0.035); ctx.stroke();
      ctx.strokeStyle = `rgba(${INK_STELLAR},0.34)`;
      ctx.lineWidth = Math.max(0.7, br * 0.014);
      strokeSpiral(ctx, bx, by, { steps: 120, turns: 3.6, r0: br * 0.16, r1: br * 0.68, phase: Math.PI / 2 });
      for (let k = 0; k < 8; k++) {
        const sa = (k / 8) * Math.PI * 2 + chainSecs * 2.2;
        const sx2 = bx + Math.sin(sa) * br * 0.88;
        const sy2 = by - Math.cos(sa) * br * 0.88;
        circlePath(ctx, sx2, sy2, Math.max(1.1, br * 0.045));
        ctx.fillStyle = `rgba(${INK_BRASS},0.85)`; ctx.fill();
        ctx.strokeStyle = 'rgba(6,10,19,0.9)';
        ctx.lineWidth = Math.max(0.5, br * 0.016); ctx.stroke();
      }
      ctx.restore();
      }
    }

    {
      const pFork = ease(seg(0.56, 0.76));
      if (pFork > 0) {
      const [ex, ey] = at(M.escape), [bx, by] = at(M.balance);
      const fx = (ex + bx) / 2, fy = (ey + by) / 2;
      const ang = Math.atan2(by - ey, bx - ex);
      const swing = Math.sin(chainSecs * Math.PI) * 0.10;
      const L = Math.hypot(bx - ex, by - ey) * 0.42;
      ctx.save();
      ctx.globalAlpha = pFork;
      ctx.translate(fx, fy); ctx.rotate(ang + swing);
      ctx.strokeStyle = `rgba(${INK_BRASS},0.66)`;
      ctx.lineWidth = Math.max(1.2, L * 0.10);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-L * 0.52, 0); ctx.lineTo(L * 0.52, 0);
      ctx.moveTo(-L * 0.52, 0); ctx.lineTo(-L * 0.52, -L * 0.22);
      ctx.moveTo(-L * 0.52, 0); ctx.lineTo(-L * 0.52, +L * 0.22);
      ctx.moveTo(L * 0.52, 0); ctx.lineTo(L * 0.52, 0);
      ctx.stroke();
      circlePath(ctx, 0, 0, Math.max(1.6, L * 0.11));
      ctx.fillStyle = `rgba(9,13,24,0.9)`; ctx.fill();
      ctx.strokeStyle = `rgba(${INK_BRASS},0.7)`; ctx.stroke();
      ctx.restore();
      }
    }

    const bridge = (names, width, alpha) => {
      const pts = names.map((n) => at(M[n]));
      ctx.save();
      ctx.strokeStyle = `rgba(${INK_BRASS},${alpha})`;
      ctx.lineWidth = width * R;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      ctx.stroke();

      ctx.strokeStyle = `rgba(10,15,26,${alpha * 0.55})`;
      ctx.lineWidth = width * R * 0.52;
      ctx.stroke();
      ctx.restore();
    };
    const pBr = ease(seg(0.60, 0.78));
    if (pBr > 0) {
      ctx.save(); ctx.globalAlpha = pBr;
      bridge(["barrel", "centre"], 0.052, 0.40);
      bridge(["centre", "third", "fourth", "escape"], 0.044, 0.44);
      ctx.restore();
    }

    const pJ = ease(seg(0.76, 0.90));
    Object.keys(M).forEach((nm) => {
      if (pJ <= 0) return;
      const [jx, jy] = at(M[nm]);
      const jr = Math.max(2.2, M[nm].r * R * (nm === "balance" ? 0.085 : 0.105));
      ctx.save(); ctx.globalAlpha = pJ;
      const g = ctx.createRadialGradient(jx - jr * 0.3, jy - jr * 0.3, jr * 0.1, jx, jy, jr);
      g.addColorStop(0, 'rgba(226,120,120,0.95)');
      g.addColorStop(0.55, 'rgba(168,58,72,0.92)');
      g.addColorStop(1, 'rgba(74,22,34,0.95)');
      circlePath(ctx, jx, jy, jr);
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = `rgba(${INK_BRASS},0.75)`;
      ctx.lineWidth = Math.max(0.8, jr * 0.30); ctx.stroke();
      circlePath(ctx, jx - jr * 0.28, jy - jr * 0.28, jr * 0.26);
      ctx.fillStyle = 'rgba(255,214,214,0.75)'; ctx.fill();
      ctx.restore();
    });

    ctx.restore();

    const numerals = ['XXIV','I','II','III','IV','V','VI','VII','VIII','IX','X','XI',
                      'XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX','XXI','XXII','XXIII'];
    const ringR = R * 1.005, ringW = R * 0.125;
    const hoursNow = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;

    const pRing = ease(seg(0.80, 0.96)) * onionPlate;
    ctx.save();
    ctx.globalAlpha = pRing;
    circlePath(ctx, cx, cy, ringR + ringW / 2);
    ctx.arc(cx, cy, ringR - ringW / 2, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(6,10,19,0.96)';
    ctx.fill('evenodd');
    ctx.strokeStyle = `rgba(${INK_BRASS},0.55)`;
    ctx.lineWidth = Math.max(1, R * 0.004);
    circlePath(ctx, cx, cy, ringR + ringW / 2); ctx.stroke();
    circlePath(ctx, cx, cy, ringR - ringW / 2); ctx.stroke();

    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const isHour = i % 4 === 0;
      const r0 = ringR - ringW / 2, r1 = r0 + ringW * (isHour ? 0.30 : 0.15);
      ctx.strokeStyle = `rgba(${INK_BRASS},${isHour ? 0.62 : 0.26})`;
      ctx.lineWidth = Math.max(0.7, R * (isHour ? 0.0038 : 0.0022));
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
      ctx.lineTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1);
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.max(9, Math.round(R * 0.082))}px Instrument, Georgia, serif`;
    for (let hh = 0; hh < 24; hh++) {
      const a = (hh / 24) * Math.PI * 2;
      const rr = ringR;
      const nx = cx + Math.sin(a) * rr, ny = cy - Math.cos(a) * rr;
      const isNow = Math.floor(hoursNow) % 24 === hh;
      ctx.lineWidth = Math.max(3, R * 0.038);
      ctx.strokeStyle = 'rgba(4,7,15,0.92)';
      ctx.save();
      ctx.translate(nx, ny);
      /* Centre-facing: the glyph's top points away from the hub on every hour,
         matching the reference dial (no upright-bottom flip). */
      ctx.rotate(a);
      ctx.strokeText(numerals[hh], 0, 0);
      ctx.fillStyle = isNow ? `rgba(241,198,107,1)` : `rgba(${INK_IVORY},0.95)`;
      ctx.fillText(numerals[hh], 0, 0);
      ctx.restore();
    }
    ctx.restore();


    const pDrum = ease(seg(0.26, 0.46));
    if (pDrum > 0) {
    const barrelX = cx - R * 0.415, barrelY = cy + R * 0.205,
          barrelR = R * 0.175 * (0.55 + 0.45 * pDrum);
    ctx.save();
    ctx.globalAlpha = pDrum;
    circlePath(ctx, barrelX, barrelY, barrelR);
    ctx.fillStyle = 'rgba(11,16,28,0.94)'; ctx.fill();
    ctx.strokeStyle = `rgba(${INK_BRASS},0.70)`;
    ctx.lineWidth = Math.max(1.2, R * 0.009);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${INK_AMBER},0.52)`;
    ctx.lineWidth = Math.max(0.8, R * 0.005);
    strokeSpiral(ctx, barrelX, barrelY, {
      steps: 220, turns: 3.2, r0: barrelR * 0.20, r1: barrelR * 0.82,
    });
    circlePath(ctx, barrelX, barrelY, barrelR * 0.14);
    ctx.fillStyle = 'rgba(9,13,24,0.95)'; ctx.fill();
    ctx.strokeStyle = `rgba(${INK_BRASS},0.85)`;
    ctx.lineWidth = Math.max(0.9, R * 0.005); ctx.stroke();
    ctx.restore();
    }

    const screw = (x, y) => {
      if (pDrum <= 0) return;
      ctx.save();
      ctx.globalAlpha = pDrum;
      circlePath(ctx, x, y, Math.max(2, R * 0.016));
      ctx.fillStyle = 'rgba(12,17,30,0.95)'; ctx.fill();
      ctx.strokeStyle = `rgba(${INK_BRASS},0.55)`;
      ctx.lineWidth = Math.max(0.8, R * 0.004); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - R * 0.009, y); ctx.lineTo(x + R * 0.009, y);
      ctx.strokeStyle = `rgba(${INK_BRASS},0.70)`; ctx.stroke();
      ctx.restore();
    };
    screw(cx + R * 0.455, cy - R * 0.225);
    screw(cx + R * 0.130, cy + R * 0.470);
    screw(cx - R * 0.475, cy - R * 0.130);
    screw(cx - R * 0.115, cy - R * 0.490);

    const mpX = cx + R * 0.417, mpY = cy - R * 0.350, mpR = R * 0.175;
    const lensR = mpR * LENS_RATIO;
    ctx.save();
    ctx.globalAlpha = onionPlate;
    circlePath(ctx, mpX, mpY, mpR);
    ctx.fillStyle = 'rgba(7,10,20,0.96)'; ctx.fill();
    ctx.strokeStyle = `rgba(${INK_BRASS},0.72)`;
    ctx.lineWidth = Math.max(1.2, R * 0.008); ctx.stroke();
    circlePath(ctx, mpX, mpY, mpR * 0.92);
    ctx.strokeStyle = `rgba(${INK_BRASS},0.26)`; ctx.stroke();

    const lunT = ((now.getTime() / MS_PER_DAY) % SYNODIC_MONTH_DAYS) / SYNODIC_MONTH_DAYS;
    const lcx = mpX, lcy = mpY;
    ctx.save();
    circlePath(ctx, lcx, lcy, lensR); ctx.clip();
    ctx.fillStyle = `rgba(6,9,18,1)`;
    circlePath(ctx, lcx, lcy, lensR); ctx.fill();
    ctx.fillStyle = `rgba(${INK_IVORY},0.80)`;
    ctx.beginPath(); ctx.arc(lcx, lcy, lensR, -Math.PI/2, Math.PI/2); ctx.fill();
    ctx.translate(lcx, lcy); ctx.rotate(lunT * Math.PI * 2); ctx.translate(-lcx, -lcy);
    ctx.fillStyle = `rgba(6,9,18,1)`;
    ctx.beginPath(); ctx.arc(lcx, lcy, lensR, -Math.PI/2, Math.PI/2); ctx.fill();
    ctx.restore();
    circlePath(ctx, lcx, lcy, lensR);
    ctx.strokeStyle = `rgba(${INK_BRASS},0.55)`;
    ctx.lineWidth = Math.max(0.8, R * 0.004); ctx.stroke();
    ctx.restore();

    const eotX = cx - R * 0.560, eotY = cy + R * 0.070;
    const eot = equationOfTime(now);
    ctx.save();
    ctx.globalAlpha = onionPlate;
    ctx.strokeStyle = `rgba(${INK_BRASS},0.34)`;
    ctx.lineWidth = Math.max(0.9, R * 0.004);
    ctx.beginPath();
    ctx.arc(eotX, eotY, R * 0.105, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    for (let i = 0; i <= 8; i++) {
      const a = -Math.PI * 0.42 + (i / 8) * Math.PI * 0.84;
      const r0 = R * 0.105, r1 = r0 + (i % 4 === 0 ? R * 0.020 : R * 0.011);
      ctx.beginPath();
      ctx.moveTo(eotX + Math.sin(a) * r0, eotY + Math.cos(a) * r0);
      ctx.lineTo(eotX + Math.sin(a) * r1, eotY + Math.cos(a) * r1);
      ctx.stroke();
    }
    const ea = (eot / 16) * Math.PI * 0.40;
    ctx.strokeStyle = `rgba(${INK_AMBER},0.88)`;
    ctx.lineWidth = Math.max(1.1, R * 0.006);
    ctx.beginPath();
    ctx.moveTo(eotX, eotY);
    ctx.lineTo(eotX + Math.sin(ea) * R * 0.088, eotY + Math.cos(ea) * R * 0.088);
    ctx.stroke();
    circlePath(ctx, eotX, eotY, Math.max(1.6, R * 0.011));
    ctx.fillStyle = `rgba(${INK_BRASS},0.9)`; ctx.fill();
    ctx.restore();
    const pHands = ease(seg(0.86, 1.0)) * onionPlate;
    ctx.save();
    ctx.globalAlpha = pHands;
    const ms = now.getMilliseconds();
    const s = now.getSeconds() + ms / 1000;
    const m = now.getMinutes() + s / 60;
    const h = (now.getHours() % 12) + m / 60;
    hand({ cx, cy }, { degA: h * 30, len: R * 0.52, w: R * 0.028, color: '#F1C66B', glow: `rgba(${INK_BRASS},0.5)`, blade: 'spade' });
    hand({ cx, cy }, { degA: m * 6, len: R * 0.74, w: R * 0.017, color: '#F1C66B', glow: `rgba(${INK_BRASS},0.6)`, blade: 'leaf' });
    hand({ cx, cy }, { degA: s * 6, len: R * 0.86, w: Math.max(1, R * 0.007), color: '#a9c9ed', glow: '#a9c9ed', blade: 'needle' });

    ctx.restore();

    ctx.save();
    ctx.globalAlpha = onionPlate;
    ctx.fillStyle = '#f1c66b';
    ctx.strokeStyle = '#04070f';
    ctx.lineWidth = Math.max(1.2, R * 0.006);
    circlePath(ctx, cx, cy, Math.max(3, R * 0.026)); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#04070f';
    circlePath(ctx, cx, cy, Math.max(1, R * 0.009)); ctx.fill();
    ctx.restore();

    if (faceIris) ctx.restore();
  }

  function hand(at, spec) {
    const cx = at.cx, cy = at.cy, a = spec.degA * D2R;
    const len = spec.len, w = spec.w, tail = len * 0.19;
    const sa = Math.sin(a), ca = Math.cos(a);
    const ux = sa, uy = -ca;
    const px = ca, py = sa;

    ctx.save();
    ctx.shadowColor = spec.glow;
    ctx.shadowBlur = 10 * dpr;
    ctx.fillStyle = spec.color;
    ctx.strokeStyle = spec.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const tipX = cx + ux * len, tipY = cy + uy * len;
    const tailX = cx - ux * tail, tailY = cy - uy * tail;

    if (spec.blade === 'spade') {
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(cx + ux * len * 0.52 + px * w * 0.34, cy + uy * len * 0.52 + py * w * 0.34);
      ctx.quadraticCurveTo(cx + ux * len * 0.86 + px * w * 0.95, cy + uy * len * 0.86 + py * w * 0.95, tipX, tipY);
      ctx.quadraticCurveTo(cx + ux * len * 0.86 - px * w * 0.95, cy + uy * len * 0.86 - py * w * 0.95, cx + ux * len * 0.52 - px * w * 0.34, cy + uy * len * 0.52 - py * w * 0.34);
      ctx.closePath();
      ctx.fill();
    } else if (spec.blade === 'leaf') {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(cx + ux * len * 0.60, cy + uy * len * 0.60);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + ux * len * 0.60, cy + uy * len * 0.60);
      ctx.quadraticCurveTo(cx + ux * len * 0.84 + px * w * 0.85, cy + uy * len * 0.84 + py * w * 0.85, tipX, tipY);
      ctx.quadraticCurveTo(cx + ux * len * 0.84 - px * w * 0.85, cy + uy * len * 0.84 - py * w * 0.85, cx + ux * len * 0.60 - px * w * 0.42, cy + uy * len * 0.60 - py * w * 0.42);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    }

    if (spec.blade !== 'needle') {
      circlePath(ctx, tailX, tailY, w * 0.52);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawOrb(at, glow, behind, alpha, birth = 1) {
    const px = at.x, py = at.y, r = at.size * dpr * at.depthK;
    let glare = 1;
    if (birth < 1) {
      const b = Math.max(0, Math.min(1, birth));
      glare = 0.45 + 0.55 * (b * b * (3 - 2 * b));
    }

    ctx.save();
    ctx.globalAlpha = (behind ? 0.45 + 0.25 * at.depthK : 0.95) * alpha * glare;
    const g = ctx.createRadialGradient(px, py, 0, px, py, r * 1.9);
    g.addColorStop(0, `rgba(255,255,255,0.95)`);
    g.addColorStop(0.35, `rgba(${glow},0.9)`);
    g.addColorStop(1, `rgba(${glow},0)`);
    ctx.fillStyle = g;
    ctx.shadowColor = `rgba(${glow},0.9)`;
    ctx.shadowBlur = (behind ? 4 : 10) * dpr;
    circlePath(ctx, px, py, r * 1.9); ctx.fill();
    ctx.restore();
  }

  function frame(time) {
    const nowMs = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (assemble < 1) {
      assemble = Math.min(1, (nowMs - assembleStart) / ASSEMBLE_MS);
    }
    window.__cronousAssemble = assemble;
    const now = new Date();
    const t = reduceMotion ? 0 : time;
    const half = (S * dpr) / 2;
    const face = { cx: half, cy: half, half };
    const dialR = half * 0.60;

    const spins = {};
    for (const ring of RINGS) {
      const idle = ring.key === 'c'
        ? Math.sin(t * 0.0008) * 8
        : (t * ring.idle) % DEG_FULL;
      spins[ring.key] = ring.base + idle + scrollProgress * ring.scroll;
    }

    ctx.clearRect(0, 0, W, H);

    const faceA = faceAlpha(assemble);
    const revealAt = (typeof window.__cronousReveal === 'number') ? window.__cronousReveal : null;
    const sinceReveal = revealAt === null ? -1 : nowMs - revealAt;
    const lineA = reduceMotion ? 1 : (sinceReveal < 0 ? 0 : smoothstep(Math.min(1, sinceReveal / ORBIT_LINE_MS)));
    const orbA = reduceMotion ? 1 : (sinceReveal < 0 ? 0 : smoothstep(Math.max(0, Math.min(1, (sinceReveal - ORBIT_ORB_DELAY_MS) / ORBIT_ORB_MS))));

    const cache = {};
    for (const ring of RINGS) {
      const pts = ringPoints(ring, spins[ring.key], face);
      cache[ring.key] = pts;
    }

    ctx.restore();

    const orbDraws = [];
    for (const o of ORBS) {
      const ring = RINGS.find((r) => r.key === o.ring);
      const ang = (t * o.speed * o.dir + o.phase + scrollProgress * ring.scroll * 0.25) * D2R;
      const R = ring.r * half;
      const [x, y, z] = orient(R * Math.cos(ang), R * Math.sin(ang), 0, ring.tiltX, ring.tiltY, spins[ring.key]);
      const [sx, sy, s] = project(x, y, z, face);
      orbDraws.push({ o, sx, sy, s, z, behind: z < 0 });
      if (z < 0) drawOrb({ x: sx, y: sy, size: o.size * 0.85, depthK: s }, o.glow, true, orbA, orbA);
    }

    drawDial(face.cx, face.cy, dialR, now, t / 1000);

    for (const ring of RINGS) {
      const pts = cache[ring.key];
      strokeRing(pts, ring, face, faceA * lineA);
    }

    for (const d of orbDraws) {
      if (!d.behind) drawOrb({ x: d.sx, y: d.sy, size: d.o.size, depthK: d.s }, d.o.glow, false, orbA, orbA);
    }

  }

  assembleStart = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  assemble = 0;

  let rafId = 0;
  let idleId = 0;
  let running = false;
  let inView = true;

  function loop(t) {
    if (!running) return;
    frame(t);
    rafId = requestAnimationFrame(loop);
  }

  function startIdleClock() {
    if (idleId) return;
    idleId = setInterval(() => { if (!document.hidden && inView) frame(0); }, 1000);
  }
  function stopIdleClock() {
    if (idleId) { clearInterval(idleId); idleId = 0; }
  }

  let primed = false;
  function start() {
    if (!primed) {
      primed = true;
      assembleStart = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    }
    if (running) return;
    if (document.hidden || !inView) return;
    if (reduceMotion) { frame(0); startIdleClock(); return; }
    running = true;
    rafId = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    stopIdleClock();
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  function apply() {
    if (document.hidden || !inView) stop();
    else start();
  }

  document.addEventListener('visibilitychange', apply);

  if (typeof IntersectionObserver !== 'undefined') {
    new IntersectionObserver((entries) => {
      for (const e of entries) inView = e.isIntersecting;
      apply();
    }, { threshold: 0 }).observe(canvas);
  }

  const onPrefChange = () => {
    reduceMotion = mqReduced.matches;
    stop();
    if (reduceMotion && assemble < 1) assemble = 1;
    apply();
  };
  if (mqReduced.addEventListener) mqReduced.addEventListener('change', onPrefChange);
  else if (mqReduced.addListener) mqReduced.addListener(onPrefChange);

  if (reduceMotion) assemble = 1;

  function finish() {
    assemble = 1;
    window.__cronousAssemble = 1;
    if (typeof window.__cronousReveal !== 'number') {
      window.__cronousReveal = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - 6000;
    }
    frame(typeof performance !== 'undefined' ? performance.now() : Date.now());
  }

  window.__chrono = { start: start, finish: finish };

  function arm() {
    window.setTimeout(function () {
      if (!window.__chronoClaimed) start();
    }, 120);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arm);
  else arm();
})();
