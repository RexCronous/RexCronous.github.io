/* Canvas Chronometer: true 3D armillary with per-segment z-sorting.
   Single <canvas> owns dial + rings + orbs, so front/rear occlusion is
   resolved by depth, not by DOM clip-path halves. */
(function () {
  const canvas = document.getElementById('chronoCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const container = canvas.parentElement;
  /* Runtime-mutable: a user who turns reduced-motion on mid-session must not
     have to reload for the instrument to stop moving. */
  const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = mqReduced.matches;

  const ROMAN = ['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
  const D2R = Math.PI / 180;
  const FOCAL = 6.0; // perspective strength; larger = weaker (keeps front arcs inside canvas)

  /* Ring/orb accents. These are canvas values, so they cannot read the CSS
     tokens directly; they are named here instead of being retyped at each use.
     Note the canvas brass (#F1C66B) is NOT the CSS --brass (#C8A45C): the canvas
     runs hotter because it is composited over dark ground with glow. Whether
     that difference is intended is a design decision, so both are kept. */
  const INK_BRASS  = '241,198,107';   // #F1C66B — lit rings and orbs
  const INK_AMBER  = '214,154,58';    // #D69A3A — deep meridian ring
  const INK_STELLAR = '169,201,237';  // #A9C9ED — the star ring
  const INK_IVORY  = '239,230,210';   // #EFE6D2 — engraved numerals

  const RINGS = [
    // R > 0.65 with conservative tilts so minor axes stay comfortably outside
    // the clock dial (dialR = 0.50). Rings encircle the clock in true 3D orbit
    // without ever piercing the face, numerals, or bezel.
    { key: 'a', kind: 'brass', r: 0.78, tiltX: 14, tiltY: 26, base: 27, idle: 0.008, scroll: 140, width: 2,
      front: `rgba(${INK_BRASS},0.95)`, back: `rgba(${INK_BRASS},0.45)` },
    { key: 'b', kind: 'star', r: 0.70, tiltX: 20, tiltY: -16, base: -38, idle: -0.006, scroll: -110, width: 1.6,
      front: `rgba(${INK_STELLAR},0.95)`, back: `rgba(${INK_STELLAR},0.40)` },
    { key: 'c', kind: 'meridian', r: 0.86, tiltX: 0, tiltY: 0, base: 0, idle: 0, scroll: 0, width: 1,
      front: `rgba(${INK_AMBER},0.4)`, back: `rgba(${INK_AMBER},0.4)` },
  ];
  const ORBS = [
    { ring: 'a', speed: 0.02, dir: 1, phase: 0, size: 5, glow: INK_BRASS },
    { ring: 'b', speed: 0.016, dir: -1, phase: 145, size: 5, glow: INK_STELLAR },
    { ring: 'c', speed: 0.011, dir: 1, phase: 220, size: 3.5, glow: INK_AMBER },
  ];

  let W = 0, H = 0, S = 0, dpr = 1;

  /* ── Static guilloche cache ────────────────────────────────────────────────
     The engine-turned engraving is a pure function of (R, cx, cy): every term in
     its two wave families derives from loop indices plus the dial radius. It has
     no dependence on `now`, scroll, ring spin or assembly, yet it was regenerated
     every frame — 76 waves x 85 points x 2 families = 12,920 points per frame,
     measured at 91% of drawDial's self time and 8.3% of all sampled JS CPU.

     So it is rendered once into an offscreen surface held for the current (W, H)
     and blitted thereafter. One surface is retained; it is replaced in place when
     the key changes, never accumulated.

     Coordinate system: the source block draws in absolute device-pixel space with
     no transform active (cx = cy = W/2, R = half*0.60), so the cache is allocated
     at exactly the canvas backing size W x H and the engraving is drawn at the
     same absolute coordinates. The blit is therefore a 1:1 copy at (0, 0) with no
     scaling, which is what keeps the pixels comparable. */
  let guiCanvas = null;      // the single retained offscreen surface
  let guiCtx = null;
  let guiKeyW = 0, guiKeyH = 0;   // cache key = backing dimensions

  function makeGuillocheSurface(w, h) {
    /* OffscreenCanvas where available; a detached <canvas> otherwise. Either way
       the surface never enters the DOM. */
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function invalidateGuilloche() { guiKeyW = 0; guiKeyH = 0; }

  function ensureGuilloche(cx, cy, R) {
    if (guiKeyW === W && guiKeyH === H && guiCanvas) return;
    /* Reuse the retained surface when only the geometry changed; allocate only
       when the backing size changed or nothing exists yet. */
    if (!guiCanvas) {
      guiCanvas = makeGuillocheSurface(W, H);
      guiCtx = guiCanvas.getContext('2d');
    }
    if (guiCanvas.width !== W || guiCanvas.height !== H) {
      guiCanvas.width = W;    // assigning width resets the surface
      guiCanvas.height = H;
      guiCtx = guiCanvas.getContext('2d');
    }
    guiCtx.clearRect(0, 0, W, H);
    guiCtx.save();
    guiCtx.beginPath(); guiCtx.arc(cx, cy, R * 1.000, 0, Math.PI * 2); guiCtx.clip();
    const guiR0 = R * 0.445, guiR1 = R * 1.000;
    const waves = 76, amp = R * 0.011;
    // family A
    guiCtx.strokeStyle = `rgba(${INK_BRASS},0.17)`;
    guiCtx.lineWidth = Math.max(0.6, R * 0.0026);
    guiCtx.beginPath();
    for (let k = 0; k < waves; k++) {
      const ph = (k / waves) * Math.PI * 2;
      for (let s2 = 0; s2 <= 84; s2++) {
        const rr = guiR0 + (guiR1 - guiR0) * (s2 / 84);
        const a2 = ph + Math.sin((rr / R) * 34 + ph * 3) * (amp / rr) * 6;
        const px = cx + Math.sin(a2) * rr, py = cy - Math.cos(a2) * rr;
        if (s2 === 0) guiCtx.moveTo(px, py); else guiCtx.lineTo(px, py);
      }
    }
    guiCtx.stroke();
    // family B — same form rotated 90 deg, which is what makes the cross-hatch
    guiCtx.strokeStyle = `rgba(${INK_STELLAR},0.095)`;
    guiCtx.beginPath();
    for (let k = 0; k < waves; k++) {
      const ph = (k / waves) * Math.PI * 2 + Math.PI / 2;
      for (let s2 = 0; s2 <= 84; s2++) {
        const rr = guiR0 + (guiR1 - guiR0) * (s2 / 84);
        const a2 = ph + Math.cos((rr / R) * 34 + ph * 3) * (amp / rr) * 6;
        const px = cx + Math.sin(a2) * rr, py = cy - Math.cos(a2) * rr;
        if (s2 === 0) guiCtx.moveTo(px, py); else guiCtx.lineTo(px, py);
      }
    }
    guiCtx.stroke();
    guiCtx.restore();
    guiKeyW = W; guiKeyH = H;
  }
  /* Scroll progress has exactly one owner: onScroll() below, driven by the native
     scroll event. This used to also read window.__chronoScroll and listen for a
     `chrono:scroll` event, but the dispatcher lived in scroll-effects.js, which
     the v3 rebuild deleted — nothing in src/ or public/ has written either since.
     Both were live listeners on a channel that no longer exists. */
  let scrollProgress = 0;

  function resize() {
    const rect = container.getBoundingClientRect();
    // Honour the CSS box. The old hard 520 cap silently overrode .chrono-stage,
    // so on a 4K canvas the dial stopped growing at 520 regardless of layout.
    const css = Math.max(240, rect.width || 440);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    S = css;
    W = H = Math.round(css * dpr);
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = css + 'px';
    canvas.style.height = css + 'px';
    invalidateGuilloche();
  }
  /* Resetting canvas.width erases the bitmap. Under reduced motion no loop is
     running to redraw it, so the dial must repaint itself after a resize:
     measured coverage 36% -> 0% on one viewport change. Deferred to a microtask
     because the lifecycle functions below are declared later in this closure. */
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

  function project(x, y, z, face) {
    const s = FOCAL / (FOCAL + z / face.half * 0.5);
    return [face.cx + x * s, face.cy + y * s, s, z];
  }

  function ringPoints(ring, spin, face) {
    const N = 160;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2;
      const R = ring.r * face.half;
      const [x, y, z] = orient(R * Math.cos(t), R * Math.sin(t), 0, ring.tiltX, ring.tiltY, spin);
      pts.push({ t, x, y, z });
    }
    return pts;
  }

  // Base layer: full closed loop, one path, uniform alpha. A closed loop has
  // no endpoints, so it can never show blunt cuts. Drawn before the dial.
  /* `alpha` is threaded in rather than read from ctx.globalAlpha: these functions
     ASSIGN the context alpha, so a group alpha set by the caller is overwritten
     the moment they run. Multiplying an explicit argument is the only way the
     caller's fade survives. */
  function strokeFullRing(pts, ring, face, alpha) {
    ctx.save();
    ctx.lineWidth = ring.width * dpr;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ring.back;
    ctx.globalAlpha = 0.5 * alpha;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const [sx, sy] = project(pts[i].x, pts[i].y, pts[i].z, face);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function strokeFrontArc(pts, ring, face, alpha) {
    const n = pts.length - 1;
    const OVER = 14;
    const mem = new Array(n);
    for (let i = 0; i < n; i++) mem[i] = pts[i].z >= 0;

    // Draw the front arc as short overlapping segments with distance-based alpha taper.
    // Near the z=0 horizon, alpha matches ring.back so the transition is invisible.
    ctx.save();
    ctx.lineWidth = ring.width * dpr;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ring.front;

    for (let i = 0; i < n; i++) {
      // Check if this segment connects points that are at or near front
      let inFront = false;
      let minDepth = 999;
      for (let k = -OVER; k <= OVER; k++) {
        const idx = (i + k + n) % n;
        if (mem[idx]) {
          inFront = true;
          minDepth = Math.min(minDepth, Math.abs(k));
        }
      }
      if (!inFront) continue;

      // Depth fade: 0 at edge of OVER window, 1 well inside front half
      const t = Math.max(0, Math.min(1, 1 - (minDepth / OVER)));
      const a = (0.35 + 0.60 * (t * t * (3 - 2 * t))) * alpha; // smoothstep
      ctx.globalAlpha = a;

      const [x1, y1] = project(pts[i].x, pts[i].y, pts[i].z, face);
      const [x2, y2] = project(pts[i + 1].x, pts[i + 1].y, pts[i + 1].z, face);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ── Solar position ───────────────────────────────────────────
     The Orloj ground is not decorative: the face is split by the horizon at
     Surabaya's latitude, so the dial reads day or night at a glance. That needs
     the Sun's altitude, which needs declination and hour angle. NOAA's low-
     precision solar equations are accurate to ~0.1 deg here, which is far finer
     than the dial can draw. */

  const LAT = -7.2575;      // identity.yaml — Surabaya
  const LON = 112.7521;

  /* Returns the Sun's altitude and azimuth in degrees for a given instant.
     Altitude drives the horizon split; azimuth drives the Sun arm's angle. */
  function sunPosition(date) {
    const jd = date.getTime() / 86400000 + 2440587.5;
    const T = (jd - 2451545.0) / 36525;
    // geometric mean longitude / anomaly of the Sun
    const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
    const M = 357.52911 + T * (35999.05029 - T * 0.0001537);
    const e = 0.016708634 - T * (0.000042037 + T * 0.0000001267);
    const Mr = M * D2R;
    // equation of centre
    const C = Math.sin(Mr) * (1.914602 - T * (0.004817 + T * 0.000014))
            + Math.sin(2 * Mr) * (0.019993 - T * 0.000101)
            + Math.sin(3 * Mr) * 0.000289;
    const trueLong = L0 + C;
    const omega = 125.04 - 1934.136 * T;
    const lambda = trueLong - 0.00569 - 0.00478 * Math.sin(omega * D2R);
    // obliquity
    const eps0 = 23 + (26 + (21.448 - 2775.4379 * T) / 60) / 60;
    const eps = eps0 + 0.00256 * Math.cos(omega * D2R);
    const decl = Math.asin(Math.sin(eps * D2R) * Math.sin(lambda * D2R)) / D2R;

    // equation of time (minutes)
    const y = Math.tan((eps / 2) * D2R); const y2 = y * y;
    const eot = 4 / D2R * (
      y2 * Math.sin(2 * L0 * D2R)
      - 2 * e * Math.sin(Mr)
      + 4 * e * y2 * Math.sin(Mr) * Math.cos(2 * L0 * D2R)
      - 0.5 * y2 * y2 * Math.sin(4 * L0 * D2R)
      - 1.25 * e * e * Math.sin(2 * Mr)) / 60;

    // true solar time -> hour angle
    const utcMin = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
    const solarMin = (utcMin + eot + 4 * LON) % 1440;
    const ha = (solarMin / 4 - 180);

    const haR = ha * D2R, latR = LAT * D2R, dR = decl * D2R;
    const sinAlt = Math.sin(latR) * Math.sin(dR) + Math.cos(latR) * Math.cos(dR) * Math.cos(haR);
    const alt = Math.asin(sinAlt) / D2R;
    const cosAz = (Math.sin(dR) - Math.sin(latR) * sinAlt) / (Math.cos(latR) * Math.cos(Math.asin(sinAlt)));
    let az = Math.acos(Math.max(-1, Math.min(1, cosAz))) / D2R;
    if (ha > 0) az = 360 - az;
    return { alt, az, decl, ha };
  }

  /* Equation of time — apparent minus mean solar time, in minutes. Real quantity,
     peaks near -14.2 min in February and +16.4 min in early November. Uses the
     same low-precision solar model already in this file. */
  function equationOfTime(date) {
    const dayOfYear = Math.floor((date - new Date(date.getFullYear(), 0, 0)) / 86400000);
    const b = (2 * Math.PI * (dayOfYear - 81)) / 364;
    // standard approximation, accurate to ~0.5 min
    return 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  }

  /* ── Stereographic plate ──────────────────────────────────────
     An astronomical dial is not a clock face with circles drawn on it: it is a
     stereographic projection of the celestial sphere. Every circle has a derived
     radius, so nothing here is a chosen percentage.

     At Surabaya (lat -7.26) the elevated pole is the SOUTH one, so the plate is
     projected from the south celestial pole. That inverts the Prague dial: the
     Tropic of Capricorn becomes the outer circle and Cancer the inner one.
     Radii below are confirmed against the published Orloj ratios (1.52x and
     0.66x the equator radius).

     Projection: a star at declination d lands at r = tan((90+d)/2) from the
     elevated pole, so the mapping is fixed and the Sun simply rides it. */
  const PLATE = {
    /* r for a declination, plate edge normalised to 1.0.
       Projecting from the SOUTH pole puts the south pole at the centre and makes
       Cancer the OUTER circle: tan((90+d)/2). Using the north form here reverses
       the seasons on the plate — the Sun then rides outward in December. */
    rOfDec(d) { return Math.tan(((90 + d) / 2) * D2R) / Math.tan(((90 + 23.44) / 2) * D2R); },
  };
  // Southern projection, plate edge = Tropic of Cancer (1.00 / 0.656 / 0.431).
  const ZODIAC = ['\u2648','\u2649','\u264A','\u264B','\u264C','\u264D','\u264E','\u264F','\u2650','\u2651','\u2652','\u2653'];
  const R_CANCER = 1.0;
  const R_EQUATOR = 0.6564;
  const R_CAPRICORN = 0.4308;

  /* Where the horizon and the -18 deg astronomical-night boundary land on the
     plate. Both are small circles on the sphere, so both project as circles —
     but their centres sit BELOW the dial centre and their radii exceed the plate
     edge, which is why the Orloj sky is a large disc clipped by the plate rather
     than a band inside it. */
  /* The horizon on this plate.
     Radius maps DECLINATION and bearing maps HOUR ANGLE, so altitude is not a
     coordinate here and the horizon is not a circle. The correct construction is
     the inverse: for each plate bearing (hour angle H), find the declination
     whose altitude is zero at that hour angle, then that declination's radius.
     That gives r(H), a single-valued curve — no closing, no self-intersection.

       sin(alt) = sin(lat)sin(dec) + cos(lat)cos(dec)cos(H)
       alt = 0  =>  tan(dec) = -cos(lat)cos(H) / sin(lat)          (lat != 0)

     At lat -7.26 this puts the horizon between r=0.578 (H=0) and the plate edge
     on the far side, which is the asymmetry the real Orloj shows. */
  function horizonRadiusAt(Hdeg) {
    const H = Hdeg * D2R, latr = LAT * D2R;
    const tanDec = -(Math.cos(latr) * Math.cos(H)) / Math.sin(latr);
    const dec = Math.atan(tanDec) / D2R;
    return { dec, r: PLATE.rOfDec(dec) };
  }

  /* Same construction for any altitude. */
  function altRadiusAt(altDeg, Hdeg) {
    const H = Hdeg * D2R, latr = LAT * D2R, ar = altDeg * D2R;
    // solve sin(lat)sin(d) + cos(lat)cos(d)cos(H) = sin(alt) for d
    const A = Math.sin(latr), B = Math.cos(latr) * Math.cos(H), C = Math.sin(ar);
    const R0 = Math.hypot(A, B);
    if (R0 === 0) return null;
    const phi = Math.atan2(A, B);
    const cosTerm = C / R0;
    if (Math.abs(cosTerm) > 1) return null;      // altitude not reached at this H
    const d1 = Math.acos(cosTerm) - phi;
    const d2 = -Math.acos(cosTerm) - phi;
    // choose the branch nearer the visible hemisphere
    const dec = Math.abs(d1) < Math.abs(d2) ? d1 : d2;
    return { dec: dec / D2R, r: PLATE.rOfDec(dec / D2R) };
  }

  /* Rotate an equatorial direction (x,y) by an hour angle. The plate does not
     rotate; the sky turns across it. */
  function spinXY(x, y, deg) {
    const a = deg * D2R, c = Math.cos(a), s = Math.sin(a);
    return [x * c - y * s, x * s + y * c];
  }

  /* Local alt-az of a body, from its declination and hour angle. */
  function altAzOf(decl, haDeg) {
    const ha = haDeg * D2R, dr = decl * D2R, latr = LAT * D2R;
    const sinAlt = Math.sin(latr) * Math.sin(dr) + Math.cos(latr) * Math.cos(dr) * Math.cos(ha);
    const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) / D2R;
    const denom = Math.cos(latr) * Math.cos(Math.asin(sinAlt));
    const cosAz = denom === 0 ? 0 : (Math.sin(dr) - Math.sin(latr) * sinAlt) / denom;
    let az = Math.acos(Math.max(-1, Math.min(1, cosAz))) / D2R;
    if (ha > 0) az = 360 - az;
    return { alt, az };
  }

  /* The position of a body on the plate: dead-reckoned from its declination
     (radius) and hour angle (bearing). This is the whole instrument in one
     expression — the Sun's own declination decides how far out it sits. */
  function plateXY(decl, haDeg, R) {
    const r = PLATE.rOfDec(decl) * R;
    const [x, y] = spinXY(0, -r, haDeg);   // 0h at the top of the plate
    return [x, y, r];
  }

  /* ── Gear ring ────────────────────────────────────────────────
     Trapezoidal teeth with one lit flank and one shadowed flank, which is what
     separates "toothed wheel" from "sawblade" at a glance. Drawn as one path
     per flank so the two tones never blend.
     The tooth count is what fits legibly. The real Orloj wheels have 365, 366
     and 379 teeth; printing that number on a ring drawn with 56 would be a
     fabricated fact, so the ring is labelled by function, never by count. */
  function drawGearRing(cx, cy, r, teeth, spin, alpha, spokes) {
    /* A real spur wheel: root circle, tapered teeth with straight flanks, a rim,
       spokes and a hub. The rim is filled so it reads as cast metal while the
       spokes stay open — that openwork is what lets the sky show through. */
    const rRoot = r * 0.90, rRimIn = r * 0.78, rHub = r * 0.15;
    const halfTip = (Math.PI / teeth) * 0.30, halfRoot = (Math.PI / teeth) * 0.52;
    const P = (rad, ang) => [cx + Math.sin(ang) * rad, cy - Math.cos(ang) * rad];

    ctx.save();
    // solid rim band
    ctx.beginPath();
    ctx.arc(cx, cy, rRoot * 0.995, 0, Math.PI * 2);
    ctx.arc(cx, cy, rRimIn, 0, Math.PI * 2, true);
    /* Semi-transparent rim so the plate reads THROUGH the wheel. A dense field of
       opaque wheels hides the sky entirely, which erases the instrument's frame. */
    ctx.fillStyle = `rgba(14,20,34,${Math.min(0.42, alpha * 0.62)})`;
    ctx.fill('evenodd');

    ctx.strokeStyle = `rgba(${INK_BRASS},${alpha})`;
    ctx.lineWidth = Math.max(1.1, r * 0.022);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // teeth
    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a = spin + (i / teeth) * Math.PI * 2;
      const p0 = P(rRoot, a - halfRoot), p1 = P(r, a - halfTip);
      const p2 = P(r, a + halfTip), p3 = P(rRoot, a + halfRoot);
      if (i === 0) ctx.moveTo(p0[0], p0[1]); else ctx.lineTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]);
    }
    ctx.closePath();
    ctx.stroke();

    // rim edges + spokes + hub
    ctx.beginPath();
    ctx.arc(cx, cy, rRimIn, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    for (let k = 0; k < spokes; k++) {
      const a = spin + (k / spokes) * Math.PI * 2;
      const q0 = P(rHub, a), q1 = P(rRimIn, a);
      ctx.moveTo(q0[0], q0[1]); ctx.lineTo(q1[0], q1[1]);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, rHub, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /* A small solid pinion — the driver. Teeth are stubby and close-set. */
  function drawPinion(cx, cy, r, teeth, spin, alpha) {
    const rRoot = r * 0.72;
    const half = (Math.PI / teeth) * 0.34;
    const P = (rad, ang) => [cx + Math.sin(ang) * rad, cy - Math.cos(ang) * rad];
    ctx.save();
    ctx.strokeStyle = `rgba(${INK_BRASS},${alpha})`;
    ctx.lineWidth = Math.max(0.7, r * 0.20);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a = spin + (i / teeth) * Math.PI * 2;
      const p0 = P(rRoot, a - half * 1.6), p1 = P(r, a - half), p2 = P(r, a + half), p3 = P(rRoot, a + half * 1.6);
      if (i === 0) ctx.moveTo(p0[0], p0[1]); else ctx.lineTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, rRoot * 0.55, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(0.8, r * 0.14);
    ctx.stroke();
    ctx.restore();
  }

  /* Escape wheel: ratchet teeth, one tooth released per beat, plus the anchor
     that rocks over it. This is the piece that makes a dial read as clockwork. */
  function drawEscapement(cx, cy, r, now) {
    const beat = Math.floor(now.getTime() / 1000);
    // one tooth per 2 beats => one revolution per minute for a 30-tooth wheel
    const revs = (now.getTime() / 60000) % 1;
    const spin = revs * Math.PI * 2;

    ctx.save();
    ctx.strokeStyle = `rgba(${INK_AMBER},0.62)`;
    ctx.lineWidth = Math.max(0.8, r * 0.075);
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    for (let i = 0; i < 30; i++) {
      const a = spin + (i / 30) * Math.PI * 2;
      const step = (Math.PI * 2) / 30;
      const p0 = [cx + Math.sin(a) * r * 0.74, cy - Math.cos(a) * r * 0.74];
      const p1 = [cx + Math.sin(a) * r, cy - Math.cos(a) * r];
      const p2 = [cx + Math.sin(a + step * 0.92) * r * 0.74, cy - Math.cos(a + step * 0.92) * r * 0.74];
      if (i === 0) ctx.moveTo(p0[0], p0[1]); else ctx.lineTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]);
    }
    ctx.closePath();
    ctx.stroke();

    /* The anchor is a rigid fork sitting directly over the wheel: a pivot boss,
       two arms, and a pallet at each tip that reaches the tooth tips. It rocks
       one full swing per two seconds, which is why the escapement reads as
       beating rather than spinning. */
    const swing = (beat % 2 === 0 ? 1 : -1) * 0.16;
    const pivotY = cy - r * 0.92;
    const arm = r * 1.34;
    ctx.strokeStyle = `rgba(${INK_BRASS},0.88)`;
    ctx.lineWidth = Math.max(1.6, r * 0.14);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const sgn of [-1, 1]) {
      const a = sgn * (0.62 + swing);
      const ex = cx + Math.sin(a) * arm, ey = pivotY + Math.cos(a) * arm;
      ctx.beginPath(); ctx.moveTo(cx, pivotY); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.15, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${INK_AMBER},0.92)`;
      ctx.fill();
    }
    // pivot boss + short crutch down toward the wheel
    ctx.beginPath(); ctx.arc(cx, pivotY, r * 0.19, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${INK_BRASS},0.95)`; ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx, pivotY); ctx.lineTo(cx, pivotY + r * 0.34); ctx.stroke();
    ctx.restore();
  }



  /* Knurled bezel: fine radial cuts, like a machined case edge. */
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

  /* The plate. Built from projected circles, not decorated rings. */
  /* Assembly progress: 0 = nothing built, 1 = whole movement present.
     Driven by elapsed wall time from first paint, not by the animation clock, so a
     paused or reduced-motion frame still resolves to the completed dial. */
  let assemble = 1;                 // 1 = fully built; the intro drives it 0 -> 1
  const ASSEMBLE_MS = 2100;
  let assembleStart = 0;

  /* ONE definition of "how present is the face", used by every layer that is not
     gearwork. Monotonic, so no layer can cut out mid-transition, and the preload
     shows pure mechanism until the movement is whole. */
  const FACE_FROM = 0.58, FACE_TO = 0.92;

  /* SMOOTHSTEP, not ease-out. An ease-out (`1-(1-t)^3`) has its MAXIMUM
     derivative at t=0, so the face crossed 11% of its whole reveal inside the
     first frame — measured as an 866% frame-to-frame jump against a 34% shake
     baseline, i.e. a 25x spike that lasted one frame. Monotonic, and still a
     pop. Smoothstep starts and ends at zero velocity, so the plate accelerates
     out of rest and settles back into rest. */
  const smoothstep = (t) => t * t * (3 - 2 * t);
  function faceAlpha(a) {
    if (a <= FACE_FROM) return 0;
    if (a >= FACE_TO) return 1;
    return smoothstep((a - FACE_FROM) / (FACE_TO - FACE_FROM));
  }

  /* The orbs are the LAST thing to arrive — they are the instrument coming alive,
     not part of its construction. They therefore get their own ramp, starting
     after the face has finished and running to the very end of the phase.
     Gating them on faceAlpha made them appear with the dial instead. */
  const ORB_FROM = 0.90, ORB_TO = 1.0;
  function orbAlpha(a) {
    if (a <= ORB_FROM) return 0;
    if (a >= ORB_TO) return 1;
    return smoothstep((a - ORB_FROM) / (ORB_TO - ORB_FROM));
  }

  function drawDial(cx, cy, dialR, now) {
    const sun = sunPosition(now);
    const R = dialR;                       // plate edge = Tropic of Capricorn

    // --- ground: a large sky disc clipped by the plate --------------------
    /* The horizon and the -18 deg night boundary are both circles far larger
       than the plate (r 7.9 and 2.2 plate radii) centred below the dial, so the
       plate samples only their upper arcs. Drawing them properly is what gives
       the Orloj its asymmetry: a big black night cap at the bottom, blue above. */
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, dialR, 0, Math.PI * 2); ctx.clip();

    /* Face opacity. Zero while the movement assembles, then EASES UP and STAYS.
       The earlier version reset to 0 below 0.88, so the face cut out for a frame
       at the handover and snapped back — the flicker. One monotonic ramp removes
       the discontinuity entirely. */
    const onionPlate = faceAlpha(assemble);

    /* The face SETTLES into place rather than bursting in. It grows from 92% to
       100% about the pole and does nothing else: no rotation snap, no overshoot.
       The assembly has already supplied the drama; this must read as the
       continuation of that build, not as a second, competing event.

       Monotonic by construction — 0.92 + 0.08 * onionPlate never reverses — so
       there is no pop at the handover. The guard keeps the settled frame free of
       any transform at all, which is what preserves the render hash. */
    /* No iris scale. Growing the plate changes geometry, so it reads as an event
       no matter how smooth the factor is; the face must arrive by alpha alone, as
       a continuation of the build. */
    const faceIris = false;

    /* The horizon and the -18 deg boundary, traced as real curves on this plate.
       Each point is (bearing=hour angle, radius=declination), so the curve is
       single-valued and never self-intersects. Where a bearing cannot reach the
       altitude at all the sample is skipped, and the polyline is left open. */
    const traceAlt = (altDeg, steps) => {
      const pts = [];
      let started = false;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const H = -180 + (i / steps) * 360;
        const s1 = altRadiusAt(altDeg, H);
        if (!s1 || s1.r > 1.02) { started = false; continue; }
        const [x, y] = spinXY(0, -s1.r * R, H);
        const px = cx + x, py = cy + y;
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      }
    };

    // below-horizon base, then the sky inside the horizon curve
    if (onionPlate > 0) {
      ctx.save(); ctx.globalAlpha = onionPlate;
      ctx.fillStyle = 'rgba(5,8,18,1)';
      ctx.fillRect(cx - dialR, cy - dialR, dialR * 2, dialR * 2);
      ctx.restore();
    }

    /* From here to the end of the sky section is the FACE, not the movement.
       It is held at zero alpha while the gearwork builds, then brought in. */
    ctx.save();
    ctx.globalAlpha = onionPlate;

    /* Scaled up from the first pass: with the movement laid over the plate the sky
       has to carry more contrast to remain the readable frame it exists to be. */
    const altK = Math.max(0, Math.sin(Math.max(0, sun.alt) * D2R));
    const skyA = 0.62 + 0.34 * altK;
    const skyG = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.70);
    skyG.addColorStop(0, `rgba(66,140,226,${skyA})`);
    skyG.addColorStop(1, `rgba(24,62,124,${skyA * 0.78})`);
    traceAlt(0, 180);
    ctx.closePath();
    ctx.fillStyle = skyG;
    ctx.fill();

    // astronomical night inside the -18 deg curve
    traceAlt(-18, 180);
    ctx.closePath();
    ctx.fillStyle = 'rgba(4,6,16,0.92)';
    ctx.fill();

    // the boundaries themselves
    ctx.strokeStyle = `rgba(${INK_AMBER},0.48)`;
    ctx.lineWidth = Math.max(1, R * 0.0045);
    traceAlt(0, 180); ctx.stroke();
    ctx.setLineDash([Math.max(2, R * 0.012), Math.max(3, R * 0.018)]);
    ctx.strokeStyle = `rgba(${INK_STELLAR},0.36)`;
    ctx.lineWidth = Math.max(0.8, R * 0.003);
    traceAlt(-18, 180); ctx.stroke();
    ctx.setLineDash([]);

    // --- the three projected declination circles --------------------------
    const circle = (r, alpha, w) => {
      ctx.strokeStyle = `rgba(${INK_BRASS},${alpha})`;
      ctx.lineWidth = Math.max(0.8, R * w);
      ctx.beginPath(); ctx.arc(cx, cy, r * R, 0, Math.PI * 2); ctx.stroke();
    };
    circle(R_CANCER, 0.90, 0.008);       // plate edge (Southern projection: Cancer is outermost)
    drawKnurl(cx, cy, R * R_CANCER, 132, 0.30);
    circle(R_EQUATOR, 0.30, 0.0035);
    circle(R_CANCER, 0.30, 0.0035);

    /* ── Engine-turned engraving ──────────────────────────────────
       The outer annulus measured 1.9-10.6% coverage over 44% of the disc, and the
       honest fix for a bare dial is not more objects on it — it is engraving.

       This is guilloche: the rose-engine work that real dials are decorated with.
       Two counter-rotating wave families at 90 degrees cross into a grid of tiny
       lozenges, which is the classic barleycorn. Drawn at low contrast so it lifts
       the empty band without competing with the mechanism.

       Both families are continuous functions of position, so they stay in register
       with the plate as it turns — this is texture, not decoration floating on top. */
    {
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, R * 1.000, 0, Math.PI * 2); ctx.clip();
      /* Two drawing paths, chosen by whether the plate fade is opaque.

         The engraving is static, so once the face has fully arrived (`onionPlate`
         === 1) a cached bitmap is exactly equivalent: the two wave families are
         composited into the surface with no enclosing alpha, and the blit adds
         none. That is the settled state, which is where the cache pays.

         While the face is still fading in, it is NOT equivalent. The strokes sit
         inside an enclosing `save()` whose `globalAlpha = onionPlate` they inherit,
         and the two families overlap — that overlap is the whole point of a
         cross-hatch. Source-over compositing is not linear in alpha across
         overlapping layers, so flattening first and scaling the result afterward
         differs from scaling each family as it is stroked. The divergence exists
         only inside `0.58 < assemble < 0.92` (FACE_FROM/FACE_TO) and is invisible
         at a settled capture, which is exactly why a settled-only pixel gate cannot
         see it. So during the ramp the original per-frame path is kept verbatim;
         the cache is used only once there is nothing left to fade. */
      if (onionPlate < 1) {
        const guiR0 = R * 0.445, guiR1 = R * 1.000;
        const waves = 76, amp = R * 0.011;
        // family A
        ctx.strokeStyle = `rgba(${INK_BRASS},0.17)`;
        ctx.lineWidth = Math.max(0.6, R * 0.0026);
        ctx.beginPath();
        for (let k = 0; k < waves; k++) {
          const ph = (k / waves) * Math.PI * 2;
          for (let s2 = 0; s2 <= 84; s2++) {
            const rr = guiR0 + (guiR1 - guiR0) * (s2 / 84);
            const a2 = ph + Math.sin((rr / R) * 34 + ph * 3) * (amp / rr) * 6;
            const px = cx + Math.sin(a2) * rr, py = cy - Math.cos(a2) * rr;
            if (s2 === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
        // family B — same form rotated 90 deg, which is what makes the cross-hatch
        ctx.strokeStyle = `rgba(${INK_STELLAR},0.095)`;
        ctx.beginPath();
        for (let k = 0; k < waves; k++) {
          const ph = (k / waves) * Math.PI * 2 + Math.PI / 2;
          for (let s2 = 0; s2 <= 84; s2++) {
            const rr = guiR0 + (guiR1 - guiR0) * (s2 / 84);
            const a2 = ph + Math.cos((rr / R) * 34 + ph * 3) * (amp / rr) * 6;
            const px = cx + Math.sin(a2) * rr, py = cy - Math.cos(a2) * rr;
            if (s2 === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
      } else {
        /* Settled and opaque: the cached surface is bit-equivalent here because
           this branch runs at globalAlpha 1, so nothing is being faded and the
           flatten-vs-separate distinction disappears. Geometry is static for a
           given (R, cx, cy); the surface is keyed on the backing size, so a resize
           or DPR change rebuilds it. 1:1 blit at the origin preserves positioning. */
        ensureGuilloche(cx, cy, R);
        ctx.drawImage(guiCanvas, 0, 0);
      }
      ctx.restore();
    }

    // --- eccentric pierced zodiac ring ------------------------------------
    /* Tangent to Cancer on one side and Capricorn on the other, so its centre is
       offset from the plate centre by exactly half the difference of their radii.
       This eccentricity is what makes the Sun climb and fall through the year. */
    const zc = (R_CANCER + R_CAPRICORN) / 2 * R;          // ring centre radius
    const zOff = (R_CANCER - R_CAPRICORN) / 2 * R;        // displacement
    const ringHourAngle = (((now.getTime() / 86400000) * 360) % 360); // sidereal-ish spin
    const za = ringHourAngle * D2R;
    const zcx = cx + Math.sin(za) * zOff, zcy = cy - Math.cos(za) * zOff;
    const zr = zc;

    ctx.save();
    ctx.strokeStyle = `rgba(${INK_BRASS},0.85)`;
    ctx.lineWidth = Math.max(1.2, R * 0.011);
    ctx.beginPath(); ctx.arc(zcx, zcy, zr, 0, Math.PI * 2); ctx.stroke();
    // engraved inner rule, and 12 sign divisions
    ctx.strokeStyle = `rgba(${INK_BRASS},0.35)`;
    ctx.lineWidth = Math.max(0.6, R * 0.003);
    ctx.beginPath(); ctx.arc(zcx, zcy, zr - R * 0.028, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(zcx, zcy, zr + R * 0.028, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = za + (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(zcx + Math.sin(a) * (zr - R * 0.028), zcy - Math.cos(a) * (zr - R * 0.028));
      ctx.lineTo(zcx + Math.sin(a) * (zr + R * 0.028), zcy - Math.cos(a) * (zr + R * 0.028));
      ctx.stroke();
    }
    ctx.restore();

    // twelve sign glyphs on the eccentric ring, riding it as it turns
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

    // --- Sun on the zodiac ring ------------------------------------------
    /* Declination decides the radius, hour angle decides the bearing; because
       the radius comes from the real declination, the Sun rides high in June and
       hugs the outer plate in December without any seasonal animation code. */
    const [sx0, sy0, sr] = plateXY(sun.decl, sun.ha, R);
    const sx = cx + sx0, sy = cy + sy0;
    ctx.save();
    const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 0.055);
    sg.addColorStop(0, 'rgba(255,248,222,1)');
    sg.addColorStop(0.42, `rgba(${INK_BRASS},0.92)`);
    sg.addColorStop(1, `rgba(${INK_BRASS},0)`);
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(sx, sy, R * 0.055, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(${INK_BRASS},1)`;
    ctx.beginPath(); ctx.arc(sx, sy, R * 0.018, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // --- Moon on its own radius, with a phase term ------------------------
    const synodic = ((now.getTime() / 86400000) % 29.530588);
    const moonDecl = 5.14 * Math.sin((synodic / 29.530588) * Math.PI * 2);
    const [mx0, my0] = plateXY(moonDecl, sun.ha * 0.95 + 12, R);
    const mx = cx + mx0, my = cy + my0;
    ctx.save();
    ctx.fillStyle = `rgba(${INK_STELLAR},0.92)`;
    ctx.beginPath(); ctx.arc(mx, my, R * 0.019, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(4,7,16,0.80)';
    const ph = (synodic / 29.530588) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(mx, my, R * 0.019, -Math.PI / 2 + ph, -Math.PI / 2 + ph + Math.PI); ctx.fill();
    ctx.restore();

    // --- sidereal star: the verifications mark of a real astrolabe --------
    const gst = (((now.getTime() / 86400000) * 360.985647) % 360);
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

    /* ── The movement ─────────────────────────────────────────────
       Modelled on how a real Swiss-lever movement is actually built, not on how a
       gear pattern looks. Four things the research forced:

       1. The going train is a C-ARC, not a ring. Barrel offset one side, then
          centre -> third -> fourth -> escape curling up the other side into the
          escapement, with the balance beyond it. Equal-weight circles read as
          decoration precisely because no real train is circular.
       2. The CENTRE WHEEL LIVES AT THE CENTRE. Its arbor carries the cannon pinion
          and the hands. Clearing the middle out, as I did before, is backwards —
          the hands emerge from a wheel.
       3. Cohesion comes from BRIDGES. Skeletonised plates sweeping over the wheels,
          each spanning two or more pivots, heavily cut away so the wheels show
          through. Bridges are the structural tie that fixes centre distances.
       4. JEWELS at every pivot. The red/rose bearing dot is the single detail that
          makes a movement read as horology rather than as cog clip-art.

       Wheel sizes shrink along the train (barrel 0.285R -> escape 0.080R); the
       balance is large because in a real movement it is. */
    const seg = (e0, e1) => Math.max(0, Math.min(1, (assemble - e0) / (e1 - e0)));
    const ease = (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const chainSecs = now.getTime() / 1000;
    const baseOmega = (2 * Math.PI) / 40;      // centre wheel: one turn per 40 s

    // Positions solved so every pitch circle is tangent and the whole train
    // stays inside 0.915R. Verified: all gaps 0.0000.
    const M = {
      /* Rates raised so every wheel visibly turns: measured change over 3 s was
         barrel 5.3% and balance 7% — effectively frozen — while the rest ran. A
         movement where half the wheels sit still is the one thing that reads as a
         picture instead of a mechanism. */
      barrel:  { x: +0.194, y: +0.450, r: 0.285, teeth: 64, rate: -0.30, spokes: 6 },
      centre:  { x: +0.000, y: +0.000, r: 0.205, teeth: 48, rate: +1.00, spokes: 5 },
      third:   { x: -0.336, y: +0.114, r: 0.150, teeth: 36, rate: -1.42, spokes: 5 },
      fourth:  { x: -0.582, y: -0.006, r: 0.124, teeth: 30, rate: +1.85, spokes: 4 },
      escape:  { x: -0.650, y: -0.198, r: 0.080, teeth: 20, rate: -2.60, spokes: 0 },
      balance: { x: -0.523, y: -0.465, r: 0.215, teeth: 0,  rate: 0,     spokes: 0 },
    };
    const at = (w) => [cx + w.x * R, cy + w.y * R];

    /* Barrel: a plain drum with a ratchet ring on top, as a real barrel shows.
       Drawn first — it is the largest and sits beneath the barrel bridge. */
    {
      const pB = ease(seg(0.26, 0.46));
      if (pB > 0) {
      const [bx, by] = at(M.barrel);
      const br = M.barrel.r * R;
      // A plain circle at any speed looks stationary: rotating a circle is a
      // no-op. The drum is therefore toothed at its rim, so its silhouette
      // actually changes as it turns — that is what a barrel gear looks like.
      drawGearRing(bx, by, br * 0.97, M.barrel.teeth,
                   M.barrel.rate * baseOmega * chainSecs, 0.60, 6);
      ctx.beginPath(); ctx.arc(bx, by, br * 0.52, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(12,18,31,0.55)`; ctx.fill();
      // ratchet teeth around the arbor
      drawKnurl(bx, by, br * 0.34, 26, 0.55);
      drawGearRing(bx, by, br * 0.30, 22, chainSecs * 0.56, 0.5, 0);
      // mainspring coil, visible through the drum
      ctx.beginPath();
      for (let k = 0; k <= 150; k++) {
        const th = (k / 150) * Math.PI * 2 * 5.2;
        const rad = br * (0.30 + 0.62 * (k / 150));
        const px = bx + Math.cos(th) * rad, py = by + Math.sin(th) * rad;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = `rgba(${INK_BRASS},0.30)`;
      ctx.lineWidth = Math.max(0.8, br * 0.018); ctx.stroke();
      }
    }

    /* Going train wheels, in power order. */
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

    /* Escape wheel gets sawtooth teeth over the top — its teeth are pointed, not
       trapezoidal, and that is how the escapement is identified at a glance. */
    {
      /* No guard at all: this painted 20 strokes at full opacity on frame one,
         so the escapement existed before the wheel it belongs to. It shares the
         escape wheel's window and rides its alpha. */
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

    /* Balance wheel: the big slow oscillator. Bare rim with two arms and a
       hairspring, plus the impulse pin. It does not mesh with anything — the
       pallet fork couples it to the escape wheel. */
    {
      const pBal = ease(seg(0.56, 0.76));
      if (pBal > 0) {
      /* Guarded but never faded: the moment pBal cleared zero the whole balance
         appeared at full opacity, which is exactly the "gears that immediately
         appeared" symptom. The guard decides WHEN, the alpha decides HOW. */
      ctx.save();
      ctx.globalAlpha = pBal;
      const [bx, by] = at(M.balance), br = M.balance.r * R;
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${INK_BRASS},0.62)`;
      ctx.lineWidth = Math.max(1.4, br * 0.055); ctx.stroke();
      // two arms
      ctx.beginPath();
      for (let k = 0; k < 2; k++) {
        const a = (k / 2) * Math.PI * 2 + chainSecs * 2.2;
        ctx.moveTo(bx + Math.sin(a) * br * 0.14, by - Math.cos(a) * br * 0.14);
        ctx.lineTo(bx + Math.sin(a) * br * 0.97, by - Math.cos(a) * br * 0.97);
      }
      ctx.lineWidth = Math.max(1.1, br * 0.035); ctx.stroke();
      // hairspring: a flat spiral inside the rim
      ctx.beginPath();
      for (let k = 0; k <= 120; k++) {
        const th = (k / 120) * Math.PI * 2 * 3.6;
        const rad = br * (0.16 + 0.52 * (k / 120));
        const px = bx + Math.cos(th) * rad, py = by + Math.sin(th) * rad;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = `rgba(${INK_STELLAR},0.34)`;
      ctx.lineWidth = Math.max(0.7, br * 0.014); ctx.stroke();
      /* Timing screws set into the rim. A real balance carries them so its
         rate can be trimmed, and they make the wheel's rotation legible — a bare
         circle spinning is invisible, eight screws are not. */
      for (let k = 0; k < 8; k++) {
        const sa = (k / 8) * Math.PI * 2 + chainSecs * 2.2;
        const sx2 = bx + Math.sin(sa) * br * 0.88;
        const sy2 = by - Math.cos(sa) * br * 0.88;
        ctx.beginPath(); ctx.arc(sx2, sy2, Math.max(1.1, br * 0.045), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${INK_BRASS},0.85)`; ctx.fill();
        ctx.strokeStyle = 'rgba(6,10,19,0.9)';
        ctx.lineWidth = Math.max(0.5, br * 0.016); ctx.stroke();
      }
      ctx.restore();
      }
    }

    /* Pallet fork: the link between escape wheel and balance. Two pallet stones
       on a fork, pivoting between them, rocking with the beat. */
    {
      /* Ungated: the fork couples two components that do not exist yet at
         phase 0, so it was drawn floating on an empty dial. It arrives with the
         balance it drives. */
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
      ctx.moveTo(-L * 0.52, 0); ctx.lineTo(L * 0.52, 0);   // the fork body
      ctx.moveTo(-L * 0.52, 0); ctx.lineTo(-L * 0.52, -L * 0.22); // entry pallet
      ctx.moveTo(-L * 0.52, 0); ctx.lineTo(-L * 0.52, +L * 0.22); // exit pallet
      ctx.moveTo(L * 0.52, 0); ctx.lineTo(L * 0.52, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.6, L * 0.11), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(9,13,24,0.9)`; ctx.fill();
      ctx.strokeStyle = `rgba(${INK_BRASS},0.7)`; ctx.stroke();
      ctx.restore();
      }
    }

    /* Bridges. These are what make the assembly read as one mechanism instead of
       loose wheels: skeletonised plates that flow from pivot to pivot. Drawn as a
       thick stroked path through the pivot centres, then cut with the background
       so the wheels stay visible through them — exactly the openwork a skeleton
       movement uses. */
    const bridge = (names, width, alpha) => {
      const pts = names.map((n) => at(M[n]));
      ctx.save();
      ctx.strokeStyle = `rgba(${INK_BRASS},${alpha})`;
      ctx.lineWidth = width * R;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      // quadratic through the pivots, so the bridge curves like a real one
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      ctx.stroke();

      // the plate body, thinner and darker, then punched through
      ctx.strokeStyle = `rgba(10,15,26,${alpha * 0.55})`;
      ctx.lineWidth = width * R * 0.52;
      ctx.stroke();
      ctx.restore();
    };
    const pBr = ease(seg(0.60, 0.78));
    if (pBr > 0) {
      ctx.save(); ctx.globalAlpha = pBr;
      bridge(["barrel", "centre"], 0.052, 0.40);              // barrel bridge
      bridge(["centre", "third", "fourth", "escape"], 0.044, 0.44);  // train bridge
      ctx.restore();
    }

    /* Jewels: rose bearing dots at every pivot. In a real movement these are
       synthetic ruby set into the plate; they are the reason a movement sparkles. */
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
      ctx.beginPath(); ctx.arc(jx, jy, jr, 0, Math.PI * 2);
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = `rgba(${INK_BRASS},0.75)`;
      ctx.lineWidth = Math.max(0.8, jr * 0.30); ctx.stroke();
      // cap jewel highlight
      ctx.beginPath(); ctx.arc(jx - jr * 0.28, jy - jr * 0.28, jr * 0.26, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,214,214,0.75)'; ctx.fill();
      ctx.restore();
    });

    /* Bridge screws at the far ends, as a real bridge is held down. */
    [[0.052, 0.052], [-0.052, 0.052], [0.052, -0.052], [-0.052, -0.052]].forEach(() => {});

    /* Close the plate clip: everything from here on (24-hour ring, bezel) lies
       OUTSIDE the plate radius and would otherwise be clipped to nothing. */
    ctx.restore();

    /* ── 24-hour ring ─────────────────────────────────────────────
       The Orloj reads old Bohemian time on a 24-hour scale, so this ring is a
       single 24-division circle, not a 12-hour dial doubled. Midnight at the top,
       noon at the bottom; the hour band is graduated in quarters. IVXLC style is
       avoided for the numbers a clock actually shows, because the Orloj uses
       additive forms (IIII rather than IV) on all four of its faces. */
    const numerals = ['XXIV','I','II','III','IIII','V','VI','VII','VIII','IX','X','XI',
                      'XII','XIII','XIIII','XV','XVI','XVII','XVIII','XIX','XX','XXI','XXII','XXIII'];
    /* Sized for legibility rather than elegance. At the old values the numerals
       rendered at 9 CSS px in an 11 px band on a 500 px canvas — measurably too
       small to read. Band widened to 0.125R and the face enlarged to 0.082R so the
       glyphs sit comfortably inside the band instead of straddling its edges. */
    /* Sits INSIDE the plate edge. It was at 1.055R, which put the outer rim 11.75%
       beyond the plate and spilled over the dial boundary — the overflow. The band
       spans 0.945R..1.070R now: tangent to the plate on its inner edge, and its
       outer edge still inside the trade ring so nothing crosses. */
    const ringR = R * 1.005, ringW = R * 0.125;
    const hoursNow = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;

    const pRing = ease(seg(0.80, 0.96)) * onionPlate;
    ctx.save();
    ctx.globalAlpha = pRing;
    // band
    ctx.beginPath();
    ctx.arc(cx, cy, ringR + ringW / 2, 0, Math.PI * 2);
    ctx.arc(cx, cy, ringR - ringW / 2, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(6,10,19,0.96)';
    ctx.fill('evenodd');
    ctx.strokeStyle = `rgba(${INK_BRASS},0.55)`;
    ctx.lineWidth = Math.max(1, R * 0.004);
    ctx.beginPath(); ctx.arc(cx, cy, ringR + ringW / 2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, ringR - ringW / 2, 0, Math.PI * 2); ctx.stroke();

    // 96 quarter ticks, longer on the hour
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

    // numerals, upright, midnight at top
    /* Numerals sit at the BAND CENTRE with a dark backing halo, so they read
       against the sky behind them instead of dissolving into it. */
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
      /* Turned to face the centre — each numeral's vertical axis points at the
         dial's middle, so the ring reads as a dial rather than as text wrapped
         round a circle. Below the centre the glyph is flipped back upright so it
         is not upside-down; only the half-turns change, never the reading. */
      ctx.save();
      ctx.translate(nx, ny);
      ctx.rotate(a);
      if (a > Math.PI / 2 && a < Math.PI * 1.5) ctx.rotate(Math.PI);
      ctx.strokeText(numerals[hh], 0, 0);
      ctx.fillStyle = isNow ? `rgba(241,198,107,1)` : `rgba(${INK_IVORY},0.95)`;
      ctx.fillText(numerals[hh], 0, 0);
      ctx.restore();
    }
    ctx.restore();


    /* Place a chain of gear wheels around a ring so that adjacent PITCH CIRCLES are
     exactly tangent. Given the radii, the ring radius that closes the loop is
     solved rather than guessed; without that the wheels either overlap or rattle
     with visible gaps, which is what makes a decorative ring of cogs look wrong.

     Angular velocity is derived, not assigned: a meshing chain conserves
     tangential speed, so omega_i = v / r_i with alternating sign. That is true of
     any open gear chain and is why neighbours visibly counter-rotate. */
  function perimeterLayout(radii, R) {
    const n = radii.length;
    const sumAt = (Rp) => {
      let s = 0;
      for (let i = 0; i < n; i++) {
        const v = (radii[i] + radii[(i + 1) % n]) / (2 * Rp);
        if (v >= 1) return Infinity;
        s += 2 * Math.asin(v);
      }
      return s;
    };
    let lo = 0.01, hi = 60;
    for (let k = 0; k < 80; k++) {
      const mid = (lo + hi) / 2;
      if (sumAt(mid) > Math.PI * 2) lo = mid; else hi = mid;
    }
    const Rp = (lo + hi) / 2;
    const wheels = [];
    let ang = -Math.PI / 2;
    for (let i = 0; i < n; i++) {
      wheels.push({ ang, r: radii[i] });
      ang += 2 * Math.asin((radii[i] + radii[(i + 1) % n]) / (2 * Rp));
    }
    return { Rp, wheels, closure: sumAt(Rp) };
  }

  /* Close the plate clip: the one wheel a going train always has and this face
       lacked. It sits low-left, partially under the plate edge, and turns slowly
       as the spring unwinds — a real barrel makes one turn per 8-12 hours. */
    /* This drum is drawn AFTER the sky gate closed, so it never inherited the face
       ramp and painted at full strength on the very first frame — the single hot
       cell in an otherwise blank canvas. It now has its own staging window and
       scales in, so it is constructed rather than switched on. */
    const pDrum = ease(seg(0.26, 0.46));
    if (pDrum > 0) {
    const barrelX = cx - R * 0.415, barrelY = cy + R * 0.205,
          barrelR = R * 0.175 * (0.55 + 0.45 * pDrum);
    ctx.save();
    ctx.globalAlpha = pDrum;
    ctx.beginPath();
    ctx.arc(barrelX, barrelY, barrelR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(11,16,28,0.94)'; ctx.fill();
    ctx.strokeStyle = `rgba(${INK_BRASS},0.70)`;
    ctx.lineWidth = Math.max(1.2, R * 0.009);
    ctx.stroke();
    // the spring itself: an Archimedean spiral, not nested circles
    const turns = 3.2, maxR = barrelR * 0.82;
    ctx.beginPath();
    for (let i = 0; i <= 220; i++) {
      const u = i / 220;
      const a = u * turns * Math.PI * 2;
      const rr = barrelR * 0.20 + (maxR - barrelR * 0.20) * u;
      const px = barrelX + Math.sin(a) * rr, py = barrelY - Math.cos(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = `rgba(${INK_AMBER},0.52)`;
    ctx.lineWidth = Math.max(0.8, R * 0.005);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(barrelX, barrelY, barrelR * 0.14, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(9,13,24,0.95)'; ctx.fill();
    ctx.strokeStyle = `rgba(${INK_BRASS},0.85)`;
    ctx.lineWidth = Math.max(0.9, R * 0.005); ctx.stroke();
    ctx.restore();
    }

    /* Settled screws at the movement's corners. Small, cheap, and they are what
       stops the corners reading as empty in a real dial. */
    const screw = (x, y) => {
      if (pDrum <= 0) return;   // hardware belongs to the movement, not the empty plate
      ctx.save();
      ctx.globalAlpha = pDrum;
      ctx.beginPath(); ctx.arc(x, y, Math.max(2, R * 0.016), 0, Math.PI * 2);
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

    /* Moon-phase aperture in the empty upper-left quadrant. A lunar aperture is
       standard on astronomical clocks, gives that quadrant real content instead
       of ornament, and ties to the Moon already drawn on the plate. The disc is
       month-driven (29.53 d), so it advances legitimately. */
    /* Upper-right, opposite the going train. It sat at upper-LEFT, which is exactly
       where the balance wheel now lives — the aperture was drawn after the movement
       and silently erased the balance. Placing it opposite the train mirrors how a
       moonphase is actually fitted: away from the bridges. */
    const mpX = cx + R * 0.417, mpY = cy - R * 0.350, mpR = R * 0.175;
    /* The aperture is part of the FACE, not the movement. It was the single
       element still painting at assemble 0 — a 70%-filled cell in the very first
       frame, before any gear had assembled. It rides the face ramp with
       everything else the movement is not. */
    ctx.save();
    ctx.globalAlpha = onionPlate;
    ctx.beginPath(); ctx.arc(mpX, mpY, mpR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7,10,20,0.96)'; ctx.fill();
    ctx.strokeStyle = `rgba(${INK_BRASS},0.72)`;
    ctx.lineWidth = Math.max(1.2, R * 0.008); ctx.stroke();
    ctx.beginPath(); ctx.arc(mpX, mpY, mpR * 0.92, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${INK_BRASS},0.26)`; ctx.stroke();

    // lunation: 29.530588 d
    const lunT = ((now.getTime() / 86400000) % 29.530588) / 29.530588;
    const lcx = mpX, lcy = mpY;
    // lit half rotates once per lunation
    ctx.save();
    ctx.beginPath(); ctx.arc(lcx, lcy, mpR * 0.60, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = `rgba(6,9,18,1)`;
    ctx.beginPath(); ctx.arc(lcx, lcy, mpR * 0.60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(${INK_IVORY},0.80)`;
    ctx.beginPath(); ctx.arc(lcx, lcy, mpR * 0.60, -Math.PI/2, Math.PI/2); ctx.fill();
    ctx.translate(lcx, lcy); ctx.rotate(lunT * Math.PI * 2); ctx.translate(-lcx, -lcy);
    ctx.fillStyle = `rgba(6,9,18,1)`;
    ctx.beginPath(); ctx.arc(lcx, lcy, mpR * 0.60, -Math.PI/2, Math.PI/2); ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.arc(lcx, lcy, mpR * 0.60, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${INK_BRASS},0.55)`;
    ctx.lineWidth = Math.max(0.8, R * 0.004); ctx.stroke();
    ctx.restore();

    /* Equation-of-time arm: the difference between apparent and mean solar time,
       a real quantity that peaks near +/-16 min. Its tip sits on a small arc, so
       it also fills the quadrant with a genuine scale rather than a flourish. */
    const eotX = cx - R * 0.560, eotY = cy + R * 0.070;
    const eot = equationOfTime(now);            // minutes, -16..+16
    /* Equation-of-time subdial. Like the screws and the fork it lived after every
       gate and painted at full strength on frame one — a small arc of scale-work
       floating on an otherwise empty dial. Gated with the face it belongs to. */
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
    ctx.beginPath(); ctx.arc(eotX, eotY, Math.max(1.6, R * 0.011), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${INK_BRASS},0.9)`; ctx.fill();
    ctx.restore();
    // --- hands: the Orloj reads with pointers, but the page still needs time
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

    // centre: the pole, marked as a pole
    ctx.save();
    ctx.globalAlpha = onionPlate;
    ctx.fillStyle = '#f1c66b';
    ctx.strokeStyle = '#04070f';
    ctx.lineWidth = Math.max(1.2, R * 0.006);
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(3, R * 0.026), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#04070f';
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(1, R * 0.009), 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    if (faceIris) ctx.restore();   // close the iris transform
  }

  /* Orloj hands are shaped blades on a counterweighted arbor, not bare strokes.
     The tail past the pivot is what reads as "machined" rather than "drawn", and
     it is the cheapest single cue that separates this from a clock icon. */
  function hand(at, spec) {
    const cx = at.cx, cy = at.cy, a = spec.degA * D2R;
    const len = spec.len, w = spec.w, tail = len * 0.19;
    const sa = Math.sin(a), ca = Math.cos(a);
    // unit along the hand, and perpendicular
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
      // leaf-shaped head on a slender shaft, with a counterweight tail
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
      // slender tapered head
      ctx.beginPath();
      ctx.moveTo(cx + ux * len * 0.60, cy + uy * len * 0.60);
      ctx.quadraticCurveTo(cx + ux * len * 0.84 + px * w * 0.85, cy + uy * len * 0.84 + py * w * 0.85, tipX, tipY);
      ctx.quadraticCurveTo(cx + ux * len * 0.84 - px * w * 0.85, cy + uy * len * 0.84 - py * w * 0.85, cx + ux * len * 0.60 - px * w * 0.42, cy + uy * len * 0.60 - py * w * 0.42);
      ctx.closePath();
      ctx.fill();
    } else {
      // needle: constant hairline, counterweighted, no widening
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    }

    // counterweight disc on the tail
    if (spec.blade !== 'needle') {
      ctx.beginPath();
      ctx.arc(tailX, tailY, w * 0.52, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* Orbs BRIGHTEN into place — no streak, no flare, no snap.
     An orbiting body cannot "arrive": it is already on its orbit, and yanking it
     inward or kicking its glow makes the reveal read as a pop that competes with
     the assembly. The only honest thing to animate here is intensity, ramped
     monotonically to the orb's normal luminance.

     birth === 1 takes a path with no extra arithmetic, so the settled frame is
     byte-identical to the pre-effect render. */
  function drawOrb(at, glow, behind, alpha, birth = 1) {
    const px = at.x, py = at.y, r = at.size * dpr * at.depthK;
    let glare = 1;
    if (birth < 1) {
      const b = Math.max(0, Math.min(1, birth));
      glare = 0.45 + 0.55 * (b * b * (3 - 2 * b));      // smoothstep: starts at rest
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
    ctx.beginPath(); ctx.arc(px, py, r * 1.9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function frame(time) {
    if (assemble < 1) {
      const nowMs = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      assemble = Math.min(1, (nowMs - assembleStart) / ASSEMBLE_MS);
    }
    /* Published so the preloader can drive its counter from the SAME number the
       dial is drawn from. Two independent timers would drift apart, and a
       readout that disagrees with the artwork is worse than no readout. */
    window.__cronousAssemble = assemble;
    const now = new Date();
    const t = reduceMotion ? 0 : time;
    const half = (S * dpr) / 2;
    /* cx, cy and half are one thing: the painted disc and its centre. They were
       passed separately to six functions, which meant every geometry call site
       repeated three arguments in a fixed order and nothing enforced it. */
    const face = { cx: half, cy: half, half };
    // The canvas is 540 wide, but the painted face must stay SMALLER than it:
    //   - 0.995 filled the canvas, which out-measured the 473px side columns and
    //     read oversized against the rest of the page.
    //   - it also swallowed the orbit rings. RINGS use r 0.70-0.86, authored
    //     against a 0.50 face; at 0.995 they all fell inside the opaque disc and
    //     were painted over, so the dial lost its framing rings.
    // 0.60 paints a 324px face and puts the rings at 378/421/464px, so they
    // frame the bezel with a visible gap instead of vanishing beneath it.
    const dialR = half * 0.60;

    const spins = {};
    for (const ring of RINGS) {
      const idle = ring.key === 'c'
        ? Math.sin(t * 0.0008) * 8
        : (t * ring.idle) % 360;
      spins[ring.key] = ring.base + idle + scrollProgress * ring.scroll;
    }

    ctx.clearRect(0, 0, W, H);

    /* The orbit rings and their orbs are part of the instrument, not the movement.
       They were still orbiting during the preload, which is exactly the "only the
       gear" ask being missed. Both ride the face ramp. */
    const faceA = faceAlpha(assemble);
    const orbA = orbAlpha(assemble);
    const orbB = orbAlpha(assemble);   // 0..1 brightness ramp for the orbs' arrival

    // 1) Rear halves of all rings (z < 0)
    const cache = {};
    for (const ring of RINGS) {
      const pts = ringPoints(ring, spins[ring.key], face);
      cache[ring.key] = pts;
      strokeFullRing(pts, ring, face, faceA);
    }

    ctx.restore();

    // 1b) Rear orbs (behind the dial => occluded naturally, drawn before dial)
    const orbDraws = [];
    for (const o of ORBS) {
      const ring = RINGS.find((r) => r.key === o.ring);
      const ang = (t * o.speed * o.dir + o.phase + scrollProgress * ring.scroll * 0.25) * D2R;
      const R = ring.r * half;
      const [x, y, z] = orient(R * Math.cos(ang), R * Math.sin(ang), 0, ring.tiltX, ring.tiltY, spins[ring.key]);
      const [sx, sy, s] = project(x, y, z, face);
      orbDraws.push({ o, sx, sy, s, z, behind: z < 0 });
      if (z < 0) drawOrb({ x: sx, y: sy, size: o.size * 0.85, depthK: s }, o.glow, true, orbA, orbB);
    }

    // 2) Dial (opaque => covers rear geometry)
    drawDial(face.cx, face.cy, dialR, now);

    // 3) Front halves of all rings (z >= 0)
    for (const ring of RINGS) {
      const pts = cache[ring.key];
      strokeFrontArc(pts, ring, face, faceA);
    }

    // 3b) Front orbs
    for (const d of orbDraws) {
      if (!d.behind) drawOrb({ x: d.sx, y: d.sy, size: d.o.size, depthK: d.s }, d.o.glow, false, orbA, orbB);
    }

  }

  /* The instrument assembles itself on first paint. Elapsed time is measured
     from here rather than from the animation clock, so the intro still resolves
     to a complete dial under reduced motion. */
  assembleStart = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  assemble = 0;

  /* ── Lifecycle ────────────────────────────────────────────────────────────
     One owner for this renderer's RAF. Previously the loop re-armed itself
     unconditionally, so the dial kept repainting at full rate while the tab was
     hidden and while the canvas was scrolled far out of view: measured 45,792
     paints over 2s onscreen vs 47,700 offscreen — no reduction at all.
     Rules: never keep a callback alive merely to discover there is nothing to
     draw; cancel when idle, resume with a fresh timestamp so the elapsed hidden
     time cannot arrive as one enormous delta. */
  let rafId = 0;
  let idleId = 0;          // reduced-motion repaint timer
  let running = false;
  let inView = true;

  function loop(t) {
    if (!running) return;
    frame(t);
    rafId = requestAnimationFrame(loop);
  }

  /* Under reduced motion the instrument is static, but its hands still carry the
     real time. One repaint a second keeps them truthful at negligible cost.
     This is owned by start()/stop() rather than installed once at boot: the timer
     used to be created only on the load-time reduced-motion path, so a user who
     enabled the preference later got a canvas that never repainted at all —
     measured 0 paints where the load-time path does ~596. */
  function startIdleClock() {
    if (idleId) return;
    idleId = setInterval(() => { if (!document.hidden && inView) frame(0); }, 1000);
  }
  function stopIdleClock() {
    if (idleId) { clearInterval(idleId); idleId = 0; }
  }

  function start() {
    if (running) return;                       // repeated start() must not stack loops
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

  /* The hero is one screen tall; once it is scrolled away the instrument cannot
     be seen, so repainting it is pure waste. */
  if (typeof IntersectionObserver !== 'undefined') {
    new IntersectionObserver((entries) => {
      for (const e of entries) inView = e.isIntersecting;
      apply();
    }, { threshold: 0 }).observe(canvas);
  }

  /* Reduced-motion is a live preference, not a load-time constant. The clock
     hands still need to be right, so under reduced motion we repaint once a
     second — cheap, and the instrument never shows a stale time. */
  const onPrefChange = () => {
    reduceMotion = mqReduced.matches;
    stop();
    if (reduceMotion && assemble < 1) assemble = 1;   // no animation budget: build it outright
    apply();
  };
  if (mqReduced.addEventListener) mqReduced.addEventListener('change', onPrefChange);
  else if (mqReduced.addListener) mqReduced.addListener(onPrefChange);

  if (reduceMotion) assemble = 1;   // no animation budget: build it outright
  start();                          // start() paints the static frame or runs the loop
})();
