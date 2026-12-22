
(function initPortraitPlate() {
  var figure = document.getElementById('orbit-portrait');
  var aeonCv = document.getElementById('orbit-cosmic');
  var flameCv = document.getElementById('orbit-flames');
  var img = document.getElementById('orbit-portrait-img');
  if (!figure || !aeonCv || !flameCv || !img) return;

  var actx = aeonCv.getContext('2d');
  var fctx = flameCv.getContext('2d');
  if (!actx || !fctx) return;

  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  var PLATE = 3.2;
  var W = 0, H = 0;
  var FIGW = 0, FIGH = 0, OFFX = 0, OFFY = 0;
  var srcW = 0, srcH = 0;
  var RENDER_DPR = 1;
  var srcReady = false;

  var EYES = {
    full: { L: { x: 331 / 655, y: 165 / 1800 }, R: { x: 397 / 655, y: 153 / 1800 } },
    half: { L: { x: 333 / 655, y: 164 / 785 }, R: { x: 384 / 655, y: 154 / 785 } }
  };
  var EYE_MODE = 'full';

  var CFG = {
    count: 1500,
    size: 0.6,
    radius: 145,
    strength: 0.35,
    swirl: 0.50,
    spring: 0.35,
    damping: 0.35,
    drift: 0.75
  };

  var PUSH_SCALE = 150;

  var PALETTE = [
    [96, 150, 214], [130, 178, 232], [198, 214, 236], [226, 226, 232],
    [206, 168, 58], [232, 206, 150], [138, 116, 186], [74, 102, 168],
    [46, 68, 116]
  ];

  var N = 0;
  var hx, hy, px_, py_, vx, vy, pcol, psize, pseed, pdepth;
  var alphaMap = null, toneData = null;

  var CURSOR = { x: -1e4, y: -1e4, inside: false, overStage: false };
  var running = true;
  var lastT = 0, now_s = 0;
  var flameT = 0, pulsePhase = 0, pulseAmt = 0;
  var revealLevel = 0, revealHeld = 0, lastMask = null;
  var DBG = { drew: 0, masked: 0, photoNull: 0, lastMean: 0 };
  var FLAMEPROBE = { prox: 0, dEye: 0, eyeR: 0, wipe: 0 };

  var CSSW_CACHE = 0;
  var LAST_PUSH = { ok: false, mw: 0, mh: 0, sx: 0, sy: 0,
                    sum: null, count: null, pushPx: 0 };

  function rand(seed) {
    var x = Math.sin(seed * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  }

  function figSize() {
    var w = figure.offsetWidth, h = figure.offsetHeight;
    if (!w || !h) {
      var r = figure.getBoundingClientRect();
      w = r.width; h = r.height;
    }
    return { w: Math.round(w), h: Math.round(h) };
  }

  function allocParticles(n) {
    N = n;
    hx = new Float32Array(n); hy = new Float32Array(n);
    px_ = new Float32Array(n); py_ = new Float32Array(n);
    vx = new Float32Array(n); vy = new Float32Array(n);
    pcol = new Float32Array(n * 3);
    psize = new Float32Array(n);
    pseed = new Float32Array(n);
    pdepth = new Float32Array(n);
  }

  function sampleSource() {
    if (!img.naturalWidth) return false;
    srcW = img.naturalWidth;
    srcH = img.naturalHeight;

    var off = document.createElement('canvas');
    off.width = srcW; off.height = srcH;
    var o = off.getContext('2d');
    o.clearRect(0, 0, srcW, srcH);
    o.drawImage(img, 0, 0);

    var d;
    try { d = o.getImageData(0, 0, srcW, srcH).data; }
    catch (e) { return false; }

    toneData = d;
    alphaMap = new Float32Array(srcW * srcH);
    for (var i = 0, p = 3; i < alphaMap.length; i++, p += 4) {
      alphaMap[i] = d[p] / 255;
    }
    srcReady = true;
    return true;
  }

  function buildHomes() {
    var made = 0, tries = 0, maxTries = N * 80;
    var kx = FIGW / srcW, ky = FIGH / srcH;

    while (made < N && tries < maxTries) {
      tries++;
      var ix = (Math.random() * srcW) | 0;
      var iy = (Math.random() * srcH) | 0;
      if (alphaMap[iy * srcW + ix] < 0.5) continue;

      var s = made++;
      hx[s] = OFFX + ix * kx;
      hy[s] = OFFY + iy * ky;
      px_[s] = hx[s]; py_[s] = hy[s];
      vx[s] = 0; vy[s] = 0;
      pdepth[s] = Math.random() * 2 - 1;

      if (Math.random() < 0.62) {
        var pal = PALETTE[(Math.random() * PALETTE.length) | 0];
        pcol[s*3] = pal[0]; pcol[s*3+1] = pal[1]; pcol[s*3+2] = pal[2];
      } else {
        var ti = (iy * srcW + ix) * 4;
        var tr = toneData ? toneData[ti] : 120;
        var tg = toneData ? toneData[ti+1] : 130;
        var tb = toneData ? toneData[ti+2] : 150;
        var lum = (tr*0.299 + tg*0.587 + tb*0.114) / 255;
        var lift = 0.42 + lum * 0.55;
        pcol[s*3]   = Math.min(255, tr*(0.35+lift) + 46);
        pcol[s*3+1] = Math.min(255, tg*(0.35+lift) + 58);
        pcol[s*3+2] = Math.min(255, tb*(0.35+lift) + 84);
      }

      var r = rand(s * 1.7);
      psize[s] = CFG.size * (0.45 + r * r * 1.9);
      pseed[s] = Math.random() * Math.PI * 2;
    }
    N = made;
  }

  var photoCv = null, blotCv = null;
  var scratchCv = null, scratchCtx = null;
  var punchCv = null, punchCtx = null;
  var maskCv = null, maskCtx = null, maskData = null;
  var maskBlur = null, maskBlurCtx = null, maskRaw = null;
  var MW = 128, MH = 0;
  var sumDispBuf = null, countBuf = null;

  function buildLayers() {
    photoCv = document.createElement('canvas');
    photoCv.width = W; photoCv.height = H;
    var pg = photoCv.getContext('2d');
    pg.clearRect(0, 0, W, H);
    pg.drawImage(img, OFFX, OFFY, FIGW, FIGH);

    try {
      var srcAlpha = pg.getImageData(0, 0, W, H);
      var ad = srcAlpha.data;
      for (var ai = 3; ai < ad.length; ai += 4) {

        ad[ai] = ad[ai] > 24 ? 255 : 0;
      }
      pg.putImageData(srcAlpha, 0, 0);
    } catch (e) {  }

    try {
      var ow = W, oh = H;
      var sharp = pg.getImageData(0, 0, ow, oh);
      var softCv = document.createElement('canvas');
      softCv.width = ow; softCv.height = oh;
      var sc = softCv.getContext('2d');
      sc.filter = 'blur(3px)';
      sc.drawImage(photoCv, 0, 0);

      var softData = sc.getImageData(0, 0, ow, oh).data;
      var out = sharp.data;

      for (var pi = 3; pi < out.length; pi += 4) {
        var hard = out[pi];
        if (hard === 255) continue;
        var a2 = softData[pi];
        out[pi] = hard > 0 ? Math.max(hard, a2) : a2;
      }
      pg.putImageData(sharp, 0, 0);
    } catch (e) {}

    blotCv = document.createElement('canvas');
    blotCv.width = W; blotCv.height = H;
    var b = blotCv.getContext('2d');
    b.drawImage(img, OFFX, OFFY, FIGW, FIGH);
    b.globalCompositeOperation = 'source-in';

    var tg = b.createLinearGradient(0, OFFY, 0, OFFY + FIGH);
    tg.addColorStop(0.00, 'rgba(20,32,58,1)');
    tg.addColorStop(0.22, 'rgba(15,25,48,1)');
    tg.addColorStop(0.55, 'rgba(9,15,32,1)');
    tg.addColorStop(0.82, 'rgba(11,18,36,1)');
    tg.addColorStop(1.00, 'rgba(14,23,44,1)');
    b.fillStyle = tg;
    b.fillRect(0, 0, W, H);
    b.globalCompositeOperation = 'source-over';

    scratchCv = null;
  }

  function ensureMask() {
    MH = Math.max(8, Math.round(MW * (H / W)));
    if (!maskCv || maskCv.width !== MW || maskCv.height !== MH) {
      maskCv = document.createElement('canvas');
      maskCv.width = MW; maskCv.height = MH;
      maskCtx = maskCv.getContext('2d');
      maskData = maskCtx.createImageData(MW, MH);
      maskRaw = maskData.data;

      maskBlur = document.createElement('canvas');
      maskBlur.width = MW; maskBlur.height = MH;
      maskBlurCtx = maskBlur.getContext('2d');
    }
  }

  function resize() {
    var s = figSize();
    if (!s.w || !s.h) return;

    var cssW = figure.offsetWidth || s.w;
    var cssH = figure.offsetHeight || s.h;

    FIGW = cssW;
    FIGH = cssH;

    var dpr = Math.min(devicePixelRatio || 1, 1.5) * QUAL.scale;
    RENDER_DPR = dpr;
    CSSW_CACHE = 0;

    var deckPlateW = FIGW * PLATE;
    var deckPlateH = FIGH * PLATE;

    W = Math.round(deckPlateW * dpr);
    H = Math.round(deckPlateH * dpr);

    OFFX = (W - FIGW * dpr) / 2;
    OFFY = (H - FIGH * dpr) / 2;

    FIGW = FIGW * dpr;
    FIGH = FIGH * dpr;

    [aeonCv, flameCv].forEach(function (c) {
      c.width = W;
      c.height = H;
      c.style.width = Math.round(deckPlateW) + 'px';
      c.style.height = Math.round(deckPlateH) + 'px';
    });

    actx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.setTransform(1, 0, 0, 1, 0, 0);

    if (!sampleSource()) return;
    buildLayers();
    bodyLayer = null;
    allocParticles(CFG.count);
    buildHomes();
    if (!SPRITES) buildSprites();
    assignSlots();
  }

  function figSize() {
    var w = figure.offsetWidth, h = figure.offsetHeight;
    if (!w || !h) {
      var r = figure.getBoundingClientRect();
      w = r.width; h = r.height;
    }
    return { w: Math.round(w), h: Math.round(h) };
  }

  function allocParticles(n) {
    N = n;
    hx = new Float32Array(n); hy = new Float32Array(n);
    px_ = new Float32Array(n); py_ = new Float32Array(n);
    vx = new Float32Array(n); vy = new Float32Array(n);
    pcol = new Float32Array(n * 3);
    psize = new Float32Array(n);
    pseed = new Float32Array(n);
    pdepth = new Float32Array(n);
  }

  function ensureMask() {
    MH = Math.max(8, Math.round(MW * (H / W)));
    if (!maskCv || maskCv.width !== MW || maskCv.height !== MH) {
      maskCv = document.createElement('canvas');
      maskCv.width = MW; maskCv.height = MH;
      maskCtx = maskCv.getContext('2d');
      maskData = maskCtx.createImageData(MW, MH);
      maskRaw = maskData.data;

      maskBlur = document.createElement('canvas');
      maskBlur.width = MW; maskBlur.height = MH;
      maskBlurCtx = maskBlur.getContext('2d');
    }
  }

  function toLocal(e) {
    var r = figure.getBoundingClientRect();
    if (!r.width) return null;
    return {
      x: (e.clientX - r.left) * (FIGW / r.width) + OFFX,
      y: (e.clientY - r.top) * (FIGH / r.height) + OFFY
    };
  }

  function onMove(e) {
    var p = toLocal(e);
    if (!p) return;
    CURSOR.x = p.x;
    CURSOR.y = p.y;

    CURSOR.inside = p.x >= OFFX && p.y >= OFFY &&
      p.x <= OFFX + FIGW && p.y <= OFFY + FIGH;

    var pad = FIGW * 1.2;
    CURSOR.overStage = p.x >= OFFX - pad && p.y >= OFFY - pad &&
      p.x <= OFFX + FIGW + pad && p.y <= OFFY + FIGH + pad;
  }
  function onLeave() {
    CURSOR.inside = false;
    CURSOR.overStage = false;

    if (CURSOR.x < -1000 || CURSOR.y < -1000) {
      CURSOR.x = -W || -1;
      CURSOR.y = -H || -1;
    }

    lastMask = null;
    LAST_PUSH.ok = false;
  }

  document.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerleave', onLeave);
  document.addEventListener('pointercancel', onLeave);

  figure.addEventListener('touchstart', function (ev) {
    if (ev.touches && ev.touches[0]) onMove(ev.touches[0]);
  }, { passive: true });
  figure.addEventListener('touchmove', function (ev) {
    if (ev.touches && ev.touches[0]) onMove(ev.touches[0]);
  }, { passive: true });
  figure.addEventListener('touchend', onLeave);
  figure.addEventListener('touchcancel', onLeave);
  figure.addEventListener('focusin', function () {
    CURSOR.inside = true;
    CURSOR.overStage = true;
    CURSOR.x = OFFX + FIGW * 0.5;
    CURSOR.y = OFFY + FIGH * 0.35;
  });
  figure.addEventListener('focusout', onLeave);

  function step(dt) {
    var stiffness = 60 * Math.max(CFG.spring, 0.05);
    var decay = Math.exp(-(3 + 12 * CFG.damping) * dt);
    var pushAccel = 26 * CFG.strength * PUSH_SCALE;
    var swirl = Math.min(Math.max(CFG.swirl, 0), 2);

    var canvasCssW = aeonCv.getBoundingClientRect().width || (W / (RENDER_DPR || 1));
    var R = CFG.radius * (W / canvasCssW);
    var R2 = R * R;

    var pushing = CURSOR.inside && CFG.strength > 0 && !reduceMotion;
    var ox = CURSOR.x, oy = CURSOR.y;

    for (var i = 0; i < N; i++) {
      if (pushing) {
        var wx = px_[i] - ox, wy = py_[i] - oy;
        var d2 = wx * wx + wy * wy;
        if (d2 < R2) {
          var d = Math.sqrt(d2);
          var inv = 1 / Math.max(d, 1e-4);
          var ux = wx * inv, uy = wy * inv;
          var fall = 1 - d / R;
          var f = fall * fall * dt * 60;

          vx[i] += (ux - uy * swirl) * pushAccel * f;
          vy[i] += (uy + ux * swirl) * pushAccel * f;
        }
      }

      vx[i] += (hx[i] - px_[i]) * stiffness * dt;
      vy[i] += (hy[i] - py_[i]) * stiffness * dt;

      if (CFG.drift > 0 && !reduceMotion) {
        var sd = pseed[i];

        vx[i] += Math.sin(now_s * 0.7 + sd) * CFG.drift * 1.6 * dt;
        vy[i] += Math.cos(now_s * 0.55 + sd * 1.7) * CFG.drift * 1.6 * dt;
      }

      vx[i] *= decay; vy[i] *= decay;
      px_[i] += vx[i] * dt;
      py_[i] += vy[i] * dt;
    }
  }

  var fieldCv = null, fieldCtx = null;
  var bodyLayer = null;
  function buildBodyLayer() {

    bodyLayer = document.createElement('canvas');
    bodyLayer.width = W;
    bodyLayer.height = H;
    var realCtx = actx;

    actx = bodyLayer.getContext('2d');
    drawBodyInto();
    actx = realCtx;
  }

  function drawBody() {
    if (!bodyLayer || bodyLayer.width !== W || bodyLayer.height !== H) buildBodyLayer();
    actx.drawImage(bodyLayer, 0, 0);
  }

  function drawBodyInto() {

    actx.save();
    actx.globalAlpha = 0.80;
    actx.drawImage(blotCv, 0, 0, W, H);
    actx.restore();

    actx.save();
    actx.globalCompositeOperation = 'lighter';
    var cores = [
      [0.50, 0.11, 0.10, [92, 140, 220], 0.30],
      [0.50, 0.30, 0.15, [66, 104, 186], 0.24],
      [0.48, 0.50, 0.13, [88, 74, 168], 0.18],
      [0.52, 0.72, 0.14, [48, 80, 150], 0.16]
    ];
    for (var i = 0; i < cores.length; i++) {
      var co = cores[i];
      var bx = OFFX + FIGW * co[0], by = OFFY + FIGH * co[1], br = FIGW * co[2];
      var ng = actx.createRadialGradient(bx, by, 0, bx, by, br);
      var rgb = co[3][0] + ',' + co[3][1] + ',' + co[3][2];
      ng.addColorStop(0, 'rgba(' + rgb + ',' + co[4] + ')');
      ng.addColorStop(0.55, 'rgba(' + rgb + ',' + (co[4] * 0.34).toFixed(3) + ')');
      ng.addColorStop(1, 'rgba(' + rgb + ',0)');
      actx.fillStyle = ng;
      actx.beginPath(); actx.arc(bx, by, br, 0, 6.2832); actx.fill();
    }
    actx.restore();

    actx.save();
    actx.globalCompositeOperation = 'lighter';
    var kx = FIGW / srcW, ky = FIGH / srcH;
    for (var s = 0; s < 300; s++) {
      var t = rand(s * 3.1), u = rand(s * 7.7 + 1.3);
      var ix = (t * srcW) | 0, iy = (u * srcH) | 0;
      if (alphaMap[iy * srcW + ix] < 0.6) continue;
      var sx = OFFX + ix * kx, sy = OFFY + iy * ky;
      var rr = 0.45 + rand(s * 11.3) * 1.15;
      var br2 = 0.42 + rand(s * 5.5) * 0.55;
      actx.fillStyle = 'rgba(198,220,250,' + br2.toFixed(2) + ')';
      actx.beginPath(); actx.arc(sx, sy, rr * (W / 620), 0, 6.2832); actx.fill();
      if (rand(s * 17.1) > 0.94) {
        actx.strokeStyle = 'rgba(226,238,255,' + (br2 * 0.6).toFixed(2) + ')';
        actx.lineWidth = Math.max(0.6, W / 1400);
        var fl = 3.2 * (W / 620);
        actx.beginPath();
        actx.moveTo(sx - fl, sy); actx.lineTo(sx + fl, sy);
        actx.moveTo(sx, sy - fl); actx.lineTo(sx, sy + fl);
        actx.stroke();
      }
    }
    actx.restore();

    actx.save();
    actx.globalCompositeOperation = 'lighter';
    actx.lineWidth = Math.max(0.7, W / 900);
    for (var q = 0; q < 900; q++) {
      var ix2 = (rand(q * 2.3) * srcW) | 0;
      var iy2 = (rand(q * 5.9 + 3.7) * srcH) | 0;
      if (alphaMap[iy2 * srcW + ix2] < 0.9) continue;
      var edge =
        (ix2 + 2 < srcW && alphaMap[iy2 * srcW + ix2 + 2] < 0.4) ||
        (ix2 - 2 >= 0 && alphaMap[iy2 * srcW + ix2 - 2] < 0.4) ||
        (iy2 + 2 < srcH && alphaMap[(iy2 + 2) * srcW + ix2] < 0.4) ||
        (iy2 - 2 >= 0 && alphaMap[(iy2 - 2) * srcW + ix2] < 0.4);
      if (!edge) continue;
      var gx = OFFX + ix2 * kx, gy = OFFY + iy2 * ky;
      actx.strokeStyle = 'rgba(170,208,255,' +
        (0.08 + rand(q * 7.3) * 0.34).toFixed(3) + ')';
      var seg = (2 + rand(q * 4.1) * 7) * (W / 620);
      actx.beginPath();
      actx.moveTo(gx, gy);
      actx.lineTo(gx + (rand(q * 9.7) - 0.5) * seg, gy + seg * 0.6);
      actx.stroke();
    }
    actx.restore();
  }

  var rimLayer = null;
  var RIM_DRAWN = 0, RIM_CANDIDATES = 0;

  function buildRimLayer() {
    rimLayer = document.createElement('canvas');
    rimLayer.width = W;
    rimLayer.height = H;
    var g = rimLayer.getContext('2d');
    if (!alphaMap) return;
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';

    var kx = FIGW / srcW, ky = FIGH / srcH;

    var em = new Uint8Array(srcW * srcH);
    for (var iy = 2; iy < srcH - 2; iy++) {
      for (var ix = 2; ix < srcW - 2; ix++) {
        if (alphaMap[iy * srcW + ix] < 0.50) continue;
        if (alphaMap[iy * srcW + ix - 4] < 0.40 ||
            alphaMap[iy * srcW + ix + 4] < 0.40 ||
            alphaMap[(iy - 4) * srcW + ix] < 0.40 ||
            alphaMap[(iy + 4) * srcW + ix] < 0.40) {
          em[iy * srcW + ix] = 1;
        }
      }
    }

    var colMin = new Int16Array(srcH), colMax = new Int16Array(srcH);
    for (var ry = 0; ry < srcH; ry++) {
      var lo = -1, hi = -1;
      for (var rx = 0; rx < srcW; rx++) {
        if (alphaMap[ry * srcW + rx] >= 0.50) { if (lo < 0) lo = rx; hi = rx; }
      }
      colMin[ry] = lo; colMax[ry] = hi;
    }

    function zoneAt(iy2, ix2) {
      var fy = iy2 / srcH;
      var rl = colMin[iy2], rr = colMax[iy2];
      if (rl < 0 || rr - rl < 6) return 0;
      var rel = (ix2 - rl) / (rr - rl);

      if (fy > 0.045 && fy < 0.150) return 1.00;
      if (fy >= 0.175 && fy < 0.285) {
        return (rel < 0.34 || rel > 0.66) ? 1.00 : 0.20;
      }
      if (fy >= 0.285 && fy < 0.470) {
        return (rel < 0.30 || rel > 0.70) ? 0.95 : 0.0;
      }
      if (fy >= 0.470 && fy < 0.550) {
        return (rel > 0.55 && rel < 0.72) ? 0.70 : 0.0;
      }
      if (fy >= 0.550 && fy < 0.635) {
        return (rel < 0.26 || rel > 0.74) ? 0.40 : 0.0;
      }
      if (fy >= 0.635 && fy < 0.900) {
        if (rel < 0.24 || rel > 0.76) return 0.88;
        return 0.0;
      }
      if (fy >= 0.900) return 0.55;
      return 0;
    }

    var cand = [];
    for (var cy2 = 3; cy2 < srcH - 3; cy2++) {
      for (var cx2 = 3; cx2 < srcW - 3; cx2++) {
        if (!em[cy2 * srcW + cx2]) continue;
        var zw0 = zoneAt(cy2, cx2);
        if (zw0 <= 0) continue;
        cand.push(cy2 * srcW + cx2);
      }
    }
    RIM_CANDIDATES = cand.length;
    if (!cand.length) return;

    var TRIED = new Uint8Array(srcW * srcH);
    var segs = [];
    var SEEDS = Math.min(520, cand.length);

    var seedStride = Math.max(1, Math.floor(cand.length / SEEDS));

    var order = [];
    for (var pg = 0; pg < seedStride; pg++) {
      for (var q2 = pg; q2 < cand.length; q2 += seedStride) order.push(q2);
    }
    for (var t = 0; t < order.length && segs.length < SEEDS; t++) {
      var idx = cand[order[t]];
      var sx = idx % srcW, sy = (idx / srcW) | 0;
      if (TRIED[idx]) continue;
      var zw = zoneAt(sy, sx);
      if (zw <= 0) continue;

      var path = [], px2 = sx, py2 = sy, stuck = 0;
      var maxSteps = 8 + ((rand(t * 4.9) * 14) | 0);
      for (var st = 0; st < maxSteps; st++) {
        path.push([px2, py2]);
        TRIED[py2 * srcW + px2] = 1;
        py2 += 1;
        if (py2 >= srcH - 3) break;
        if (em[py2 * srcW + px2]) { stuck = 0; continue; }
        var found = false;
        for (var dd = 1; dd <= 3; dd++) {
          if (px2 + dd < srcW - 2 && em[py2 * srcW + px2 + dd]) { px2 += dd; found = true; break; }
          if (px2 - dd >= 2 && em[py2 * srcW + px2 - dd]) { px2 -= dd; found = true; break; }
        }
        if (!found) { if (++stuck > 1) break; py2 += 1; } else stuck = 0;
      }
      if (path.length < 5) continue;
      segs.push({ path: path, zw: zw });
    }

    var MAX_SEG = 150;
    var segOut = Math.min(MAX_SEG, segs.length);
    var sStride = Math.max(1, Math.floor(segs.length / Math.max(1, segOut)));

    var BANDS = [
      { rgb: '238,246,255', small: 0.44 },
      { rgb: '170,208,255', small: 0.34 },
      { rgb: '190,170,238', small: 0.12 },
      { rgb: '214,184,128', small: 0.10 }
    ];

    var drawn = 0;

    var headCap = Math.max(14, Math.round(segOut * 0.16));
    var headDrawn = 0;

    function inHead(sg2) {
      return sg2.path[0][1] / srcH < 0.150;
    }

    for (var hk = 0; hk < segs.length && headDrawn < headCap; hk++) {
      var sh = segs[hk];
      if (!inHead(sh)) continue;
      headDrawn++;
      drawSeg(sh, 1.25);
    }

    for (var k2 = 0; k2 < segs.length && drawn < segOut; k2 += sStride) {
      var sg = segs[k2];
      if (inHead(sg)) continue;
      drawn++;

      drawSeg(sg, 1.0);
    }
    RIM_DRAWN = drawn + headDrawn;

    function drawSeg(sg, boost) {
      var pick = rand(sg.path[0][0] * 0.37 + sg.path[0][1] * 0.71);
      var band = pick > 0.90 ? BANDS[3] : pick > 0.78 ? BANDS[2]
               : pick > 0.44 ? BANDS[1] : BANDS[0];

      var x0 = OFFX + sg.path[0][0] * kx, y0 = OFFY + sg.path[0][1] * ky;
      var pN = sg.path[sg.path.length - 1];
      var x1 = OFFX + pN[0] * kx, y1 = OFFY + pN[1] * ky;

      var lg = g.createLinearGradient(x0, y0, x1, y1);
      var peak = (0.44 + rand(sg.path[0][1] * 3.1) * 0.40) * sg.zw * (boost || 1);
      lg.addColorStop(0.00, 'rgba(' + band.rgb + ',' + (peak * 0.10).toFixed(3) + ')');
      lg.addColorStop(0.26, 'rgba(' + band.rgb + ',' + Math.min(0.86, peak).toFixed(3) + ')');
      lg.addColorStop(0.62, 'rgba(' + band.rgb + ',' + (peak * 0.34).toFixed(3) + ')');
      lg.addColorStop(1.00, 'rgba(' + band.rgb + ',0)');
      g.strokeStyle = lg;

      g.lineWidth = (1.1 + rand(sg.path[0][0] * 1.7) * 1.3) * (W / 1120);
      g.lineCap = 'round';
      g.lineJoin = 'round';

      g.beginPath();
      for (var pi = 0; pi < sg.path.length; pi++) {
        var gx = OFFX + sg.path[pi][0] * kx;
        var gy = OFFY + sg.path[pi][1] * ky;
        if (pi === 0) g.moveTo(gx, gy); else g.lineTo(gx, gy);
      }
      g.stroke();
    }
  }

  function drawRim() {
    if (!rimLayer || rimLayer.width !== W || rimLayer.height !== H) buildRimLayer();
    actx.save();
    actx.globalCompositeOperation = 'lighter';
    actx.drawImage(rimLayer, 0, 0);
    actx.restore();
  }

  var SPRITE = 24, SPRITES = null, SPRITE_CSS = null, pslot = null;

  function buildSprites() {
    SPRITES = [];
    SPRITE_CSS = [];
    var shades = [0.70, 1.0];
    for (var sh = 0; sh < shades.length; sh++) {
      for (var i = 0; i < PALETTE.length; i++) {
        var c = PALETTE[i];
        var cv = document.createElement('canvas');
        cv.width = SPRITE; cv.height = SPRITE;
        var g = cv.getContext('2d');
        var r = SPRITE / 2;
        var grad = g.createRadialGradient(r, r, 0, r, r, r);
        var v = shades[sh];
        grad.addColorStop(0, 'rgba(' + (c[0] * v | 0) + ',' + (c[1] * v | 0) + ',' +
                              (c[2] * v | 0) + ',1)');
        grad.addColorStop(0.45, 'rgba(' + (c[0] * v | 0) + ',' + (c[1] * v | 0) + ',' +
                                 (c[2] * v | 0) + ',0.55)');
        grad.addColorStop(1, 'rgba(' + (c[0] * v | 0) + ',' + (c[1] * v | 0) + ',' +
                              (c[2] * v | 0) + ',0)');
        g.fillStyle = grad;
        g.beginPath();
        g.arc(r, r, r, 0, 6.2832);
        g.fill();
        SPRITES.push(cv);
        SPRITE_CSS.push('rgb(' + (c[0] * v | 0) + ',' + (c[1] * v | 0) + ',' +
                        (c[2] * v | 0) + ')');
      }
    }
  }

  function assignSlots() {
    pslot = new Uint8Array(N);
    for (var i = 0; i < N; i++) {
      var best = 0, bestD = Infinity;
      for (var s2 = 0; s2 < PALETTE.length; s2++) {
        var c = PALETTE[s2];
        var dr = pcol[i*3] - c[0], dg = pcol[i*3+1] - c[1], db = pcol[i*3+2] - c[2];
        var d2 = dr*dr + dg*dg + db*db;
        if (d2 < bestD) { bestD = d2; best = s2; }
      }

      pslot[i] = best * 2 + (pdepth[i] > 0 ? 1 : 0);
    }
  }

  function buildRevealMask() {
    ensureMask();
    var sx = MW / W, sy = MH / H;

    if (!CSSW_CACHE) CSSW_CACHE = aeonCv.getBoundingClientRect().width || (W / (RENDER_DPR || 1));
    var canvasCssW2 = CSSW_CACHE;
    var pushPx = CFG.radius * (W / canvasCssW2);

    if (!sumDispBuf || sumDispBuf.length !== MW * MH) {
      sumDispBuf = new Float32Array(MW * MH);
      countBuf = new Float32Array(MW * MH);
    }

    var sumDisp = sumDispBuf;
    var count = countBuf;
    sumDisp.fill(0);
    count.fill(0);

    for (var i = 0; i < N; i++) {
      var mx = (hx[i] * sx) | 0;
      var my = (hy[i] * sy) | 0;
      if (mx < 0 || my < 0 || mx >= MW || my >= MH) continue;
      var ci = my * MW + mx;
      var ddx = px_[i] - hx[i], ddy = py_[i] - hy[i];
      sumDisp[ci] += Math.sqrt(ddx * ddx + ddy * ddy);
      count[ci] += 1;
    }

    var lo = pushPx * 0.045;
    var hi = pushPx * 0.26;

    var mcx = CURSOR.x * sx, mcy = CURSOR.y * sy;
    var rCells = pushPx * sx;
    var d = maskData.data;
    for (var c = 0; c < MW * MH; c++) {
      var cxm = (c % MW) + 0.5, cym = ((c / MW) | 0) + 0.5;
      var dist = Math.sqrt((cxm - mcx) * (cxm - mcx) + (cym - mcy) * (cym - mcy));
      var reveal = 0;
      if (dist < rCells) {
        var t2 = 1 - dist / rCells;

        var edge = Math.min(1, t2 / 0.30);
        reveal = edge * edge * (3 - 2 * edge);
      }
      d[c*4] = 255; d[c*4+1] = 255; d[c*4+2] = 255;
      d[c*4+3] = (reveal * 255) | 0;
    }
    maskCtx.putImageData(maskData, 0, 0);

    LAST_PUSH.mw = MW; LAST_PUSH.mh = MH; LAST_PUSH.sx = sx; LAST_PUSH.sy = sy;
    LAST_PUSH.sum = sumDisp; LAST_PUSH.count = count; LAST_PUSH.ok = true;
    LAST_PUSH.pushPx = pushPx;

    maskBlurCtx.clearRect(0, 0, MW, MH);
    maskBlurCtx.filter = 'blur(2.2px)';
    maskBlurCtx.drawImage(maskCv, 0, 0);
    maskBlurCtx.filter = 'none';
    return maskBlur;
  }

  function drawParticlesAndReveal() {

    actx.save();
    actx.globalCompositeOperation = 'lighter';

    var fw = Math.max(1, Math.round(W * 0.55));
    var fh = Math.max(1, Math.round(H * 0.55));
    if (!fieldCv || fieldCv.width !== fw || fieldCv.height !== fh) {
      fieldCv = document.createElement('canvas');
      fieldCv.width = fw; fieldCv.height = fh;
      fieldCtx = fieldCv.getContext('2d');
    }
    var fsc = fw / W;
    fieldCtx.setTransform(1, 0, 0, 1, 0, 0);
    fieldCtx.clearRect(0, 0, fw, fh);
    fieldCtx.globalCompositeOperation = 'lighter';
    for (var g2i = 0; g2i < N; g2i += 3) {
      var gr = psize[g2i] * 3.6 * fsc;
      fieldCtx.globalAlpha = 0.075;
      fieldCtx.drawImage(SPRITES[pslot[g2i]],
        px_[g2i] * fsc - gr, py_[g2i] * fsc - gr, gr * 2, gr * 2);
    }
    for (var i = 0; i < N; i++) {
      var r2 = psize[i] * 2.2 * fsc;
      fieldCtx.globalAlpha = 0.34 + (pdepth[i] + 1) * 0.13;
      fieldCtx.drawImage(SPRITES[pslot[i]],
        px_[i] * fsc - r2, py_[i] * fsc - r2, r2 * 2, r2 * 2);
    }

    if (revealLevel > 0.01 && punchCv) {
      fieldCtx.save();
      fieldCtx.globalCompositeOperation = 'destination-out';
      fieldCtx.globalAlpha = Math.min(1, revealLevel);
      fieldCtx.imageSmoothingEnabled = true;
      fieldCtx.drawImage(punchCv, 0, 0, punchCv.width, punchCv.height, 0, 0, fw, fh);
      fieldCtx.restore();
    }
    actx.save();
    actx.globalCompositeOperation = 'lighter';
    actx.imageSmoothingEnabled = true;
    actx.imageSmoothingQuality = 'low';
    actx.drawImage(fieldCv, 0, 0, fw, fh, 0, 0, W, H);
    actx.restore();

    if (photoCv && revealLevel > 0.002) {
      var blurred = lastMask;
      if (!blurred) {  }
      else {

      var pushPx2 = CFG.radius * (W / (CSSW_CACHE || W));
      var padR = Math.ceil(pushPx2 * 1.25) + 4;
      var rx0 = Math.max(0, Math.floor(CURSOR.x) - padR);
      var ry0 = Math.max(0, Math.floor(CURSOR.y) - padR);
      var rx1 = Math.min(W, Math.ceil(CURSOR.x) + padR);
      var ry1 = Math.min(H, Math.ceil(CURSOR.y) + padR);
      var rw = Math.max(1, rx1 - rx0), rh = Math.max(1, ry1 - ry0);
      if (!scratchCv || scratchCv.width !== rw || scratchCv.height !== rh) {
        scratchCv = document.createElement('canvas');
        scratchCv.width = rw; scratchCv.height = rh;
        scratchCtx = scratchCv.getContext('2d');
      }
      scratchCtx.setTransform(1, 0, 0, 1, 0, 0);
      scratchCtx.clearRect(0, 0, rw, rh);

      scratchCtx.drawImage(photoCv, rx0, ry0, rw, rh, 0, 0, rw, rh);
      scratchCtx.globalCompositeOperation = 'destination-in';
      scratchCtx.imageSmoothingEnabled = true;
      scratchCtx.imageSmoothingQuality = 'low';

      var mkx = rx0 * (MW / W), mky = ry0 * (MH / H);
      var mkw = rw * (MW / W), mkh = rh * (MH / H);
      scratchCtx.drawImage(blurred, mkx, mky, mkw, mkh, 0, 0, rw, rh);

      scratchCtx.globalCompositeOperation = 'source-over';

      actx.save();
      actx.globalCompositeOperation = 'destination-out';
      actx.globalAlpha = Math.min(1, revealLevel);
      actx.imageSmoothingEnabled = true;
      actx.drawImage(punchCv,
        rx0 * (punchCv.width / W), ry0 * (punchCv.height / H),
        rw * (punchCv.width / W), rh * (punchCv.height / H),
        rx0, ry0, rw, rh);
      actx.restore();

      actx.save();
      actx.globalAlpha = Math.min(1, revealLevel * 1.25);
      actx.imageSmoothingEnabled = true;

      actx.imageSmoothingQuality = 'medium';

      actx.drawImage(scratchCv, 0, 0, rw, rh, rx0, ry0, rw, rh);
      actx.restore();
      DBG.drew++;
      }
    }
  }

  var BURST_MS = 720;
  var burst = { L: 1, R: 1 };
  var flameT = 0;

  var FLAME_SPR = {};
  function moteSprite(rgb) {
    var c = FLAME_SPR[rgb];
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = 64;
    var g2 = c.getContext('2d');
    var rg = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0.00, 'rgba(' + rgb + ',1)');
    rg.addColorStop(0.34, 'rgba(' + rgb + ',0.86)');
    rg.addColorStop(0.62, 'rgba(' + rgb + ',0.42)');
    rg.addColorStop(0.84, 'rgba(' + rgb + ',0.13)');
    rg.addColorStop(1.00, 'rgba(' + rgb + ',0)');
    g2.fillStyle = rg;
    g2.fillRect(0, 0, 64, 64);
    FLAME_SPR[rgb] = c;
    return c;
  }

  function drawFlames(dt) {
    flameT += dt;
    pulsePhase += dt;
    var pt = (pulsePhase % 4.2) / 4.2;
    pulseAmt = pt < 0.25 ? Math.sin(pt / 0.25 * Math.PI) : 0;

    fctx.clearRect(0, 0, W, H);
    if (!srcReady) return;

    var flameAlpha = 1;
    fctx.save();
    fctx.globalAlpha = flameAlpha;

    var e = EYES[EYE_MODE] || EYES.full;

    var flameUnit = FIGW * 0.058;

    function eye(exFrac, eyFrac, dir, seed, sizeMul) {
      var cx = OFFX + exFrac * FIGW;
      var cy = OFFY + eyFrac * FIGH;

      if (!isFinite(cx) || !isFinite(cy) || cx < -2000 || cy < -2000) return;
      var S = flameUnit * (sizeMul || 1);

      var AX = dir * 0.90, AY = -0.44;
      var L = Math.hypot(AX, AY); AX /= L; AY /= L;
      var NX = -AY, NY = AX;

      var pushFrac = 0;
      if (LAST_PUSH.ok && LAST_PUSH.count) {
        var emx = cx * LAST_PUSH.sx;
        var emy = cy * LAST_PUSH.sy;
        var nR = LAST_PUSH.pushPx * LAST_PUSH.sx;
        var moved = 0, seen = 0;
        var c0x = Math.max(0, Math.floor(emx - nR)), c1x = Math.min(LAST_PUSH.mw - 1, Math.ceil(emx + nR));
        var c0y = Math.max(0, Math.floor(emy - nR)), c1y = Math.min(LAST_PUSH.mh - 1, Math.ceil(emy + nR));
        var thr = LAST_PUSH.pushPx * 0.045;
        for (var gy = c0y; gy <= c1y; gy++) {
          for (var gx = c0x; gx <= c1x; gx++) {
            var ddx2 = (gx + 0.5 - emx), ddy2 = (gy + 0.5 - emy);
            if (ddx2 * ddx2 + ddy2 * ddy2 > nR * nR) continue;
            var ci2 = gy * LAST_PUSH.mw + gx;
            seen++;
            if (LAST_PUSH.count[ci2] > 0 &&
                (LAST_PUSH.sum[ci2] / LAST_PUSH.count[ci2]) > thr) moved++;
          }
        }
        if (seen > 0) pushFrac = moved / seen;
      }

      var eyeR = CFG.radius * (W / (CSSW_CACHE || (W / (RENDER_DPR || 1))));
      var dEyeL2 = Math.hypot(CURSOR.x - cx, CURSOR.y - cy);
      var nearEye = 1 - Math.min(1, dEyeL2 / (eyeR * 1.15));

      var maskA = 0;
      try {

        if (lastMask && CURSOR.inside) {
          var mmx = Math.max(0, Math.min(MW - 1, Math.round(cx * (MW / W))));
          var mmy = Math.max(0, Math.min(MH - 1, Math.round(cy * (MH / H))));
          maskA = lastMask.getContext('2d').getImageData(mmx, mmy, 1, 1).data[3] / 255;
        }
      } catch (e) { maskA = 0; }

      var exting = Math.max(pushFrac / 0.55, nearEye * 0.55, maskA);
      exting = Math.max(0, Math.min(1, exting));

      FLAMEPROBE.pushFrac = +pushFrac.toFixed(3);
      FLAMEPROBE.dEye = Math.round(dEyeL2);
      FLAMEPROBE.eyeR = Math.round(eyeR);
      FLAMEPROBE.near = +nearEye.toFixed(3);
      FLAMEPROBE.exting = +exting.toFixed(3);
      FLAMEPROBE.maskA = +maskA.toFixed(3);
      FLAMEPROBE.cursor = { x: Math.round(CURSOR.x), y: Math.round(CURSOR.y) };

      var sside = (dir < 0) ? 'L' : 'R';
      if (exting > 0.35) {
        burst[sside] = Math.max(0, burst[sside] - dt / (BURST_MS / 1000));
      } else {
        burst[sside] = Math.min(1, burst[sside] + dt / 0.55);
      }
      var consume = 1 - burst[sside];
      FLAMEPROBE['burst' + sside] = +burst[sside].toFixed(3);

      var flameGrow = 0.10 + 0.90 * burst[sside];

      fctx.save();
      fctx.globalCompositeOperation = 'lighter';
      fctx.translate(cx, cy);
      fctx.scale(1.0, 1.0);
      fctx.translate(-cx, -cy);

      var gw = S * 1.35, gh = S * 0.95;
      var glowA = 1 - consume;
      if (glowA > 0.02) {
        fctx.save();
        fctx.translate(cx, cy);
        fctx.rotate(Math.atan2(AY, AX) + Math.PI / 2);
        var og = fctx.createRadialGradient(0, -gh * 0.30, 0, 0, 0, gh * flameGrow);
        og.addColorStop(0, 'rgba(198,236,255,' + (0.15 * glowA).toFixed(4) + ')');
        og.addColorStop(0.38, 'rgba(96,168,255,' + (0.075 * glowA).toFixed(4) + ')');
        og.addColorStop(0.72, 'rgba(88,74,220,' + (0.05 * glowA).toFixed(4) + ')');
        og.addColorStop(1, 'rgba(60,44,170,0)');
        fctx.fillStyle = og;
        fctx.beginPath();
        fctx.ellipse(0, -gh * 0.26, gw, gh, 0, 0, 6.2832);
        fctx.fill();
        fctx.restore();
      }

      var NT = 4;
      for (var k = 0; k < NT; k++) {
        var sd = seed + k * 2.399;

        var strandC = Math.max(0, Math.min(1, (consume - (k / NT) * 0.55) / 0.45));
        if (strandC >= 1) continue;
        var strSurv = 1 - strandC;
        var r1 = rand(sd), r2 = rand(sd + 4.7), r3 = rand(sd + 9.1), r4 = rand(sd + 12.9);

        var base = (k / (NT - 1) - 0.5) * 2;

        var dev = base * 0.46 + (r1 - 0.5) * 0.20;

        var centreK = 1 - Math.abs(base) * 0.55;

        var lenBase = S * (2.15 + r2 * 0.95) * centreK * (1 + pulseAmt * 0.16);
        var len = lenBase * flameGrow;

        var ca = Math.cos(dev), sa = Math.sin(dev);
        var ax2 = AX * ca - AY * sa;
        var ay2 = AX * sa + AY * ca;

        var outward = dir * Math.abs(base) * 0.55;
        var off = ((r3 - 0.5) * 0.45 + outward) * S * flameGrow * 0.9;
        var bx = cx + NX * off, by = cy + NY * off;

        var sgn = r4 > 0.5 ? 1 : -1;
        var wob = len * (0.10 + r1 * 0.16) * sgn;

        var tipX = bx + ax2 * len + NX * (wob * 0.55);
        var tipY = by + ay2 * len + NY * (wob * 0.55);
        var p1x = bx + ax2 * len * 0.34 + NX * (wob * 0.23);
        var p1y = by + ay2 * len * 0.34 + NY * (wob * 0.23);
        var p2x = bx + ax2 * len * 0.70 + NX * (wob * 0.88);
        var p2y = by + ay2 * len * 0.70 + NY * (wob * 0.88);

        var wRoot = S * (0.34 + r2 * 0.14) * centreK;
        wRoot *= (0.35 + 0.65 * strSurv);
        var wMid = wRoot * (0.60 + r3 * 0.14);

        var flick = (0.60 + Math.sin(flameT * (2.4 + r1 * 1.8) + sd) * 0.18) * strSurv;

        var NSAMP = 34;
        for (var s5 = NSAMP; s5 >= 0; s5--) {
          var u5 = s5 / NSAMP, iu5 = 1 - u5;
          var sx5 = iu5*iu5*iu5*bx + 3*iu5*iu5*u5*p1x + 3*iu5*u5*u5*p2x + u5*u5*u5*tipX;
          var sy5 = iu5*iu5*iu5*by + 3*iu5*iu5*u5*p1y + 3*iu5*u5*u5*p2y + u5*u5*u5*tipY;

          var wu5 = wRoot + (wMid - wRoot) * Math.min(1, u5 / 0.34);
          if (u5 > 0.34) wu5 = wMid * Math.pow(1 - (u5 - 0.34) / 0.66, 0.68);
          wu5 *= (0.94 + Math.sin(u5 * 3.1 + sd) * 0.06);

          var bandCol, bandA;
          if (u5 < 0.16) { bandCol = '255,255,255'; bandA = 0.85; }
          else if (u5 < 0.44) { bandCol = '178,236,255'; bandA = 0.80; }
          else if (u5 < 0.74) { bandCol = '96,178,252'; bandA = 0.62; }
          else { bandCol = '104,104,238'; bandA = 0.44 * (1 - (u5 - 0.74) / 0.26 * 0.45); }

          var spr = moteSprite(bandCol);
          var rad5 = Math.max(1.0, wu5 * 1.62);
          fctx.globalAlpha = Math.min(1, bandA * flick);
          fctx.drawImage(spr, sx5 - rad5, sy5 - rad5, rad5 * 2, rad5 * 2);
        }
        fctx.globalAlpha = 1;

        if (consume > 0.05 && consume < 0.99) {
          var nB = 4;
          for (var qb = 0; qb < nB; qb++) {
            var sb = sd + qb * 7.3;
            var birth = (qb / nB) * 0.55;
            var age = (consume - birth) / (1 - birth);
            if (age <= 0 || age >= 1) continue;
            var eAng = (rand(sb) - 0.5) * 2.4;
            var eDirX = ax2 * Math.cos(eAng) - ay2 * Math.sin(eAng);
            var eDirY = ax2 * Math.sin(eAng) + ay2 * Math.cos(eAng);
            var eDist = lenBase * (0.35 + age * 1.35) * flameGrow;
            var ebx = bx + eDirX * eDist + NX * (rand(sb + 2.1) - 0.5) * S * 1.8 * age;
            var eby = by + eDirY * eDist + NY * (rand(sb + 2.1) - 0.5) * S * 1.8 * age;
            var ebR = S * (0.10 + rand(sb + 3.3) * 0.16) * (1 - age * 0.75) * flameGrow;
            var ebA = (1 - age) * (1 - age) * 0.85;
            fctx.fillStyle = 'rgba(' + (176 + age * 60 | 0) + ',' +
                             (216 + age * 34 | 0) + ',255,' + ebA.toFixed(3) + ')';
            fctx.beginPath();
            fctx.ellipse(ebx, eby, Math.max(0.5, ebR),
                         Math.max(0.5, ebR * (1.5 + rand(sb + 5.5))),
                         Math.atan2(eDirY, eDirX) + rand(sb + 8.8) * 2, 0, 6.2832);
            fctx.fill();
          }
        }

        if (strSurv > 0.55 && r4 > 0.45) {
          var wu2 = (flameT * 0.5 + r2) % 1;
          var wx = bx + ax2 * len * (0.55 + wu2 * 0.7) + NX * (wob * 1.15);
          var wy = by + ay2 * len * (0.55 + wu2 * 0.7) + NY * (wob * 1.15);
          var wr = wRoot * 0.30 * (1 - wu2 * 0.5);
          fctx.fillStyle = 'rgba(150,206,255,' + (0.22 * (1 - wu2)).toFixed(3) + ')';
          fctx.beginPath();
          fctx.ellipse(wx, wy, wr, wr * 1.7,
                       Math.atan2(ay2, ax2) + wob * 0.02, 0, 6.2832);
          fctx.fill();
        }

      }

      var coreA = 1 - consume;
      if (coreA > 0.02) {
        var coreR = S * 0.26 * (0.30 + 0.70 * flameGrow);
        var cg = fctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
        cg.addColorStop(0, 'rgba(255,255,255,' + coreA.toFixed(3) + ')');
        cg.addColorStop(0.28, 'rgba(246,254,255,' + (0.99 * coreA).toFixed(3) + ')');
        cg.addColorStop(0.56, 'rgba(196,234,255,' + (0.86 * coreA).toFixed(3) + ')');
        cg.addColorStop(0.80, 'rgba(112,180,252,' + (0.44 * coreA).toFixed(3) + ')');
        cg.addColorStop(1, 'rgba(70,132,244,0)');
        fctx.fillStyle = cg;
        fctx.beginPath(); fctx.arc(cx, cy, coreR, 0, 6.2832); fctx.fill();

        fctx.save();
        fctx.translate(cx, cy);
        fctx.rotate(Math.atan2(AY, AX) + Math.PI / 2);
        var ng = fctx.createRadialGradient(0, 0, 0, 0, 0, coreR * 0.72);
        ng.addColorStop(0, 'rgba(255,255,255,' + coreA.toFixed(3) + ')');
        ng.addColorStop(0.6, 'rgba(238,250,255,' + (0.85 * coreA).toFixed(3) + ')');
        ng.addColorStop(1, 'rgba(190,228,255,0)');
        fctx.fillStyle = ng;
        fctx.beginPath();

        fctx.ellipse(0, -coreR * 0.85, coreR * 0.46, coreR * 1.45, 0, 0, 6.2832);
        fctx.fill();
        fctx.restore();
      }

      fctx.restore();

    }

    eye(e.L.x, e.L.y, -1, 0.7, 0.86);
    eye(e.R.x, e.R.y, +1, 11.3, 1.10);

    fctx.restore();

  }

  var QUAL = { step: 0, cost: 16.7, slow: 0, scale: 1 };
  function governFrame(costMs) {
    QUAL.cost = QUAL.cost * 0.92 + costMs * 0.08;
    if (QUAL.cost > 18.5) {
      if (++QUAL.slow >= 45 && QUAL.step < 2) {
        QUAL.step++; QUAL.slow = 0;

        QUAL.scale = QUAL.step >= 2 ? 0.62 : 0.78;
        resize();
      }
    } else if (QUAL.cost < 15.5) {
      QUAL.slow = 0;
    }
  }

  var PROF = { body: 0, step: 0, particles: 0, flames: 0, total: 0, n: 0 };
  function mark() { return performance.now(); }

  function frame(t) {
    if (!running) return;
    var dt = lastT ? Math.min((t - lastT) / 1000, 1 / 30) : 0.016;
    lastT = t;
    now_s += dt;

    var frameStart = performance.now();
    if (W && H && srcReady) {

      if (CURSOR.inside) {
        revealHeld = 1;
        revealLevel += (1 - revealLevel) * Math.min(1, dt * 5.0);
      } else {
        revealLevel *= Math.exp(-dt * 3.4);
        if (revealLevel < 0.004) revealLevel = 0;
      }

      if (revealLevel > 0.002 && CURSOR.inside) {
        lastMask = buildRevealMask();
      } else if (revealLevel <= 0.002) {
        lastMask = null;

        LAST_PUSH.ok = false;
      }

      if (lastMask) {
        var pw2 = Math.max(1, W >> 2), ph2 = Math.max(1, H >> 2);
        if (!punchCv || punchCv.width !== pw2 || punchCv.height !== ph2) {
          punchCv = document.createElement('canvas');
          punchCv.width = pw2; punchCv.height = ph2;
          punchCtx = punchCv.getContext('2d');
        }
        punchCtx.setTransform(1, 0, 0, 1, 0, 0);
        punchCtx.globalCompositeOperation = 'source-over';
        punchCtx.clearRect(0, 0, pw2, ph2);
        punchCtx.drawImage(photoCv, 0, 0, pw2, ph2);
        punchCtx.globalCompositeOperation = 'destination-in';
        punchCtx.imageSmoothingEnabled = true;
        punchCtx.drawImage(lastMask, 0, 0, MW, MH, 0, 0, pw2, ph2);
        punchCtx.globalCompositeOperation = 'source-over';
      }

      var t0 = mark();
      actx.clearRect(0, 0, W, H);

      drawBody();
      drawRim();
      var c = mark();
      step(dt);
      var d = mark();
      drawParticlesAndReveal();
      var e2 = mark();
      drawFlames(dt);
      var f2 = mark();

      PROF.body += c - t0;
      PROF.step += d - c;
      PROF.particles += e2 - d;
      PROF.flames += f2 - e2;
      PROF.total += f2 - t0;
      PROF.n++;
      governFrame(f2 - frameStart);
    }
    requestAnimationFrame(frame);
  }

  function detectMode() {
    if (!img.naturalWidth || !img.naturalHeight) return;
    EYE_MODE = (img.naturalHeight / img.naturalWidth) < 1.6 ? 'half' : 'full';
  }

  var rzTimer;
  addEventListener('resize', function () {
    clearTimeout(rzTimer);
    rzTimer = setTimeout(function () {
      detectMode();
      resize();
    }, 160);
  });

  document.addEventListener('plate-resample', function () {
    detectMode();
    resize();
  });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        running = en.isIntersecting;
        if (running) { lastT = 0; requestAnimationFrame(frame); }
      });
    }, { threshold: 0 }).observe(figure);
  }

  function boot() {
    detectMode();
    resize();
    requestAnimationFrame(frame);
  }
  if (img.complete && img.naturalWidth) boot();
  else {
    img.addEventListener('load', boot);
    img.addEventListener('error', boot);
  }

  window.__aeonBench = function (n) {
    n = n || 60;
    var res = {};
    function timeIt(name, fn) {
      fn(); fn();
      var t0 = performance.now();
      for (var k = 0; k < n; k++) fn();
      res[name] = +((performance.now() - t0) / n).toFixed(3);
    }
    if (!W || !srcReady) return 'not-ready';
    timeIt('clear', function () { actx.clearRect(0, 0, W, H); });
    timeIt('body', function () { drawBody(); });
    timeIt('step', function () { step(1 / 60); });
    timeIt('particles', function () { drawParticlesAndReveal(); });
    timeIt('flames', function () { drawFlames(1 / 60); });
    var t1 = performance.now();
    for (var q = 0; q < n; q++) {
      actx.clearRect(0, 0, W, H);
      drawBody(); step(1 / 60);
      drawParticlesAndReveal(); drawFlames(1 / 60);
    }
    res.frame = +((performance.now() - t1) / n).toFixed(3);
    res.dpr = RENDER_DPR; res.canvas = W + 'x' + H;
    return res;
  };

  window.__portraitPlate = function () {
    var e = EYES[EYE_MODE] || EYES.full;
    return {
      w: W, h: H, figW: FIGW, figH: FIGH, plate: PLATE,
      cursor: { x: Math.round(CURSOR.x), y: Math.round(CURSOR.y), inside: CURSOR.inside },
      mode: EYE_MODE, srcW: srcW, srcH: srcH,
      particles: N, cfg: CFG,
      dbg: function () { return DBG; },
      punch: function () {
        if (!punchCv) return { exists: false };
        var g2 = punchCv.getContext('2d');
        var dd = g2.getImageData(0, 0, punchCv.width, punchCv.height).data;
        var nn = 0, mx = 0;
        for (var i2 = 3; i2 < dd.length; i2 += 4) { if (dd[i2] > 12) nn++; if (dd[i2] > mx) mx = dd[i2]; }
        return { exists: true, w: punchCv.width, h: punchCv.height,
                 lit: nn, maxAlpha: mx, reveal: +revealLevel.toFixed(3),
                 hasMask: !!lastMask };
      },
      flame: function () { return FLAMEPROBE; },
      quality: function () {
        return { step: QUAL.step, meanFrameCostMs: +QUAL.cost.toFixed(2),
                 slowStreak: QUAL.slow,
                 impliedFpsCap: QUAL.cost > 0 ? Math.round(1000 / QUAL.cost) : 0 };
      },
      disp: function () {
        var mx = 0, sum = 0;
        for (var i = 0; i < N; i++) {
          var d = Math.hypot(px_[i] - hx[i], py_[i] - hy[i]);
          if (d > mx) mx = d;
          sum += d;
        }
        return { max: +mx.toFixed(1), mean: +(sum / N).toFixed(1), n: N };
      },
      eyeL: { x: +(OFFX + e.L.x * FIGW).toFixed(1),
              y: +(OFFY + e.L.y * FIGH).toFixed(1) },
      eyeR: { x: +(OFFX + e.R.x * FIGW).toFixed(1),
              y: +(OFFY + e.R.y * FIGH).toFixed(1) },
      cursor: { x: Math.round(CURSOR.x), y: Math.round(CURSOR.y),
                inside: CURSOR.inside },
      src: !!srcReady,

      prof: (function () {
        var n = PROF.n || 1;
        return {
          frames: PROF.n,
          body: +(PROF.body / n).toFixed(2),
          step: +(PROF.step / n).toFixed(2),
          particles: +(PROF.particles / n).toFixed(2),
          flames: +(PROF.flames / n).toFixed(2),
          total: +(PROF.total / n).toFixed(2)
        };
      })(),
      rimDump: function () { return rimLayer ? rimLayer.toDataURL('image/png') : null; },
      reveal: function () {
        return { level: +revealLevel.toFixed(4),
                 overStage: CURSOR.overStage, inside: CURSOR.inside };
      },
      rimSegs: RIM_DRAWN,
      rimSegCandidates: RIM_CANDIDATES,
      maskCov: (window.__aeonWantMask && (function () {
        if (!maskBlur) return -1;
        try {
          var d = maskBlurCtx.getImageData(0, 0, MW, MH).data;
          var lit = 0;
          for (var k = 3; k < d.length; k += 4) if (d[k] > 8) lit++;
          return +(lit / (MW * MH)).toFixed(4);
        } catch (e) { return -2; }
      })) || -1
    };
  };
})();
