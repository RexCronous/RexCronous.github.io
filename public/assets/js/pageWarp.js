/*
 * Cross-document warp transition.
 *
 * A compact canvas flourish for real page navigation: the current page is
 * accelerated into the star field, then the next page decelerates out of it.
 * It deliberately uses a short-lived fixed canvas so it cannot affect layout
 * or the page's own scripts. No dependency, no View Transition API required.
 */
(function () {
  'use strict';

  var canvas = document.getElementById('pageWarp');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'pageWarp';
    canvas.className = 'warp';
    canvas.setAttribute('aria-hidden', 'true');
    (document.body || document.documentElement).appendChild(canvas);
  }
  var ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduced.matches) return;

  var KEY = 'cronous:page-warp';
  var MARKER_TTL = 15000;
  var BASE_DEPART_MS = 380;
  var BASE_ARRIVE_MS = 520;
  var MIN_DURATION = 260;
  var MAX_DURATION = 2100;
  var departMs = BASE_DEPART_MS;
  var arriveMs = BASE_ARRIVE_MS;
  var finishTimer = 0;
  var MAX_DPR = 1.8;
  var W = 0;
  var H = 0;
  var DPR = 1;
  var STARS = [];
  var raf = 0;
  var running = false;
  var started = 0;
  var mode = '';
  var navLock = false;
  var legDone = null;

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  /*
   * The warp doubles as a tiny loading screen. A slow link gets a longer
   * departure, and the destination keeps its veil up longer when the document
   * itself took a while to arrive. The Network Information API is advisory;
   * when it is absent we stay with the original timing.
   */
  function connectionFactor() {
    var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    var factor = 1;
    if (!c) return factor;
    var type = c.effectiveType || '';
    if (type === 'slow-2g') factor = 3.4;
    else if (type === '2g') factor = 2.7;
    else if (type === '3g') factor = 1.85;
    if (c.saveData) factor = Math.max(factor, 2.5);
    if (typeof c.rtt === 'number' && c.rtt > 0) {
      factor = Math.max(factor, 1 + (c.rtt - 80) / 240);
    }
    if (typeof c.downlink === 'number' && c.downlink > 0) {
      factor = Math.max(factor, 1 + (2.4 - c.downlink) / 3.2);
    }
    return clamp(factor, 1, 3.4);
  }

  function pageLoadFactor() {
    var elapsed = 0;
    try { elapsed = performance.now(); } catch (e) {}
    return clamp(1 + Math.max(0, elapsed - 420) / 800, 1, 2.4);
  }

  function scaleDuration(base, factor) {
    return Math.round(clamp(base * factor, MIN_DURATION, MAX_DURATION));
  }

  function fit() {
    DPR = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.lineCap = 'round';
  }

  function seed() {
    var span = Math.max(W, H);
    STARS.length = 0;
    for (var i = 0; i < 150; i++) {
      var angle = Math.random() * Math.PI * 2;
      STARS.push({
        angle: angle,
        radius: 12 + Math.random() * span * 0.34,
        speed: span * (0.28 + Math.random() * 0.62),
        width: 0.55 + Math.random() * 1.25,
        alpha: 0.24 + Math.random() * 0.7,
        color: Math.random() < 0.35 ? 'rgba(200,164,92,1)' : 'rgba(143,184,222,1)'
      });
    }
  }

  function draw(progress, visibility, starVisibility, veilProgress) {
    var p = progress < 0.5
      ? 2 * progress * progress
      : 1 - Math.pow(-2 * progress + 2, 2) / 2;
    var veilP = veilProgress === undefined ? progress : veilProgress;
    var vp = veilP < 0.5
      ? 2 * veilP * veilP
      : 1 - Math.pow(-2 * veilP + 2, 2) / 2;
    var cx = W * 0.5;
    var cy = H * 0.44;
    var maxR = Math.max(W, H);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over';

    var veil = (0.14 + vp * 0.8) * visibility;
    ctx.fillStyle = 'rgba(7, 10, 18, ' + veil.toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);

    var glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR * (0.12 + p * 0.3));
    glow.addColorStop(0, 'rgba(143, 184, 222, ' + (0.2 * visibility).toFixed(3) + ')');
    glow.addColorStop(0.36, 'rgba(55, 108, 190, ' + (0.12 * visibility).toFixed(3) + ')');
    glow.addColorStop(1, 'rgba(7, 10, 18, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < STARS.length; i++) {
      var star = STARS[i];
      var r = star.radius + p * star.speed;
      var tail = 12 + p * star.speed * 0.28;
      var x = cx + Math.cos(star.angle) * r;
      var y = cy + Math.sin(star.angle) * r * 0.86;
      var tx = cx + Math.cos(star.angle) * (r - tail);
      var ty = cy + Math.sin(star.angle) * (r - tail) * 0.86;
      var starFade = mode === 'arrive' ? (0.5 + 0.5 * p) : (0.14 + 0.86 * p);
      ctx.globalAlpha = star.alpha * starFade * starVisibility;
      ctx.strokeStyle = star.color;
      ctx.lineWidth = star.width;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function show() {
    /* Paint before the class toggle so the first visible frame is already dark.
       Departure starts as a light veil; arrival starts with the destination
       already behind a veil and a faint star field, so there is no black gap
       before the deceleration becomes readable. */
    draw(0, 1, mode === 'arrive' ? 0.72 : 0, mode === 'arrive' ? 1 : 0);
    canvas.style.transition = 'none';
    canvas.style.opacity = '1';
    canvas.classList.add('is-flying');
  }

  function finish() {
    running = false;
    if (finishTimer) {
      clearTimeout(finishTimer);
      finishTimer = 0;
    }
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    canvas.classList.remove('is-flying');
    canvas.style.opacity = '';
    canvas.style.transition = '';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function frame(now) {
    if (!running) return;
    var duration = mode === 'depart' ? departMs : arriveMs;
    var t = Math.max(0, Math.min(1, (now - started) / duration));
    /* Both legs travel outward: the destination is not a rewind. */
    var progress = t;
    var visibility = mode === 'depart' ? 1 : Math.max(0, 1 - t * 1.12);
    /* No hard star-pattern swap at the document boundary: both sides go dark.
       The arrival opens with a faint field already present, then brightens as
       the stars decelerate outward; a pure sin() would make the first frames
       of the destination look black. */
    var starVisibility = visibility * (mode === 'arrive'
      ? 0.55 + 0.45 * Math.sin(Math.PI * t)
      : 0.15 + 0.85 * Math.sin(Math.PI * t));
    draw(progress, visibility, starVisibility, mode === 'depart' ? t : 1 - t);

    if (t < 1) {
      raf = requestAnimationFrame(frame);
      return;
    }
    var done = legDone;
    legDone = null;
    if (mode === 'arrive') finish();
    else running = false;
    if (done) done();
  }

  function readMarker() {
    try {
      var raw = window.sessionStorage.getItem(KEY);
      if (!raw) return false;
      if (raw === '1') {
        /* Pre-fix releases wrote a bare flag. It cannot prove that the
           navigation is recent, so retire it instead of letting it suppress
           a later ctrl+r preload. */
        window.sessionStorage.removeItem(KEY);
        return false;
      }
      var at = parseInt(raw, 10);
      if (!isFinite(at)) return false;
      return (Date.now() - at) < MARKER_TTL;
    } catch (e) { return false; }
  }

  function writeMarker() {
    try { window.sessionStorage.setItem(KEY, String(Date.now())); }
    catch (e) {}
  }

  function clearMarker() {
    try { window.sessionStorage.removeItem(KEY); }
    catch (e) {}
  }

  function playLeg(nextMode, duration, done) {
    if (finishTimer) {
      clearTimeout(finishTimer);
      finishTimer = 0;
    }
    if (raf) cancelAnimationFrame(raf);
    fit();
    seed();
    if (nextMode === 'depart') departMs = duration;
    else arriveMs = duration;
    legDone = typeof done === 'function' ? done : null;
    started = performance.now();
    mode = nextMode;
    running = true;
    show();
    raf = requestAnimationFrame(frame);
    if (nextMode === 'arrive') {
      /* Belt-and-braces cleanup: never leave a dark overlay if rAF is throttled. */
      finishTimer = window.setTimeout(function () {
        var cb = legDone;
        legDone = null;
        finish();
        if (cb) cb();
      }, duration + 100);
    }
  }

  function startArrival() {
    if (!readMarker()) return;
    clearMarker();
    if (reduced.matches) return;
    arriveMs = scaleDuration(BASE_ARRIVE_MS, connectionFactor() * pageLoadFactor());
    playLeg('arrive', arriveMs);
  }

  function startDeparture(href) {
    if (navLock || !href) return;
    navLock = true;
    writeMarker();
    departMs = scaleDuration(BASE_DEPART_MS, connectionFactor());
    playLeg('depart', departMs, function () { window.location.assign(href); });
  }

  function internalHref(anchor) {
    if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return '';
    var href = anchor.getAttribute('href');
    if (!href || href.charAt(0) === '#' || href.indexOf('mailto:') === 0 || href.indexOf('tel:') === 0) return '';
    var url;
    try { url = new URL(href, window.location.href); }
    catch (e) { return ''; }
    if (url.origin !== window.location.origin) return '';
    if (url.pathname === window.location.pathname && url.search === window.location.search) return '';
    if (url.pathname.indexOf('/assets/') === 0) return '';
    if (/\.(pdf|png|jpe?g|webp|gif|svg|zip|txt|xml|json|woff2?|css|js)$/i.test(url.pathname)) return '';
    return url.href;
  }

  function onWarpStart(event) {
    if (event && event.detail && event.detail.crossDocument) writeMarker();
  }

  document.addEventListener('cronous:warp-start', onWarpStart, { passive: true });

  document.addEventListener('click', function (event) {
    if (window.cronousPageNav) return;
    if (reduced.matches || navLock || event.defaultPrevented) return;
    if (event.button !== undefined && event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var anchor = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!anchor) return;
    var href = internalHref(anchor);
    if (!href) return;
    /* Subpage navigation is intentionally immediate: the navbar is a map, not
       a loading screen. Mark the destination so its arrival leg still fires,
       but let the browser navigate now instead of waiting for departMs. */
    if (anchor.closest('[data-warp-skip]')) {
      writeMarker();
      return;
    }
    event.preventDefault();
    startDeparture(href);
  });

  window.addEventListener('resize', function () {
    fit();
    if (!running) seed();
  }, { passive: true });

  window.addEventListener('pagehide', function () {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    running = false;
  });

  window.addEventListener('pageshow', function (event) {
    if (event.persisted) {
      navLock = false;
      clearMarker();
      finish();
    }
  });

  /*
   * Programmatic legs for the AJAX router. Unlike the click fallback below,
   * these never write a cross-document marker and never navigate: the router
   * swaps the page while the curtain is down, then asks for the arrival leg.
   */
  window.cronousPageWarp = {
    reduced: !!reduced.matches,
    depart: function (done) {
      if (reduced.matches) {
        if (typeof done === 'function') done();
        return;
      }
      playLeg('depart', scaleDuration(BASE_DEPART_MS, connectionFactor()), done);
    },
    arrive: function (done) {
      if (reduced.matches) {
        if (typeof done === 'function') done();
        return;
      }
      playLeg('arrive', scaleDuration(BASE_ARRIVE_MS, connectionFactor() * pageLoadFactor()), done);
    },
    finish: finish
  };

  startArrival();
})();
