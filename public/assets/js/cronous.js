(function () {
  'use strict';

  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduce = mqReduce.matches;
  var reduceSubs = [];
  function onReduceChange(ev) {
    if (reduce === ev.matches) return;
    reduce = ev.matches;
    for (var i = 0; i < reduceSubs.length; i++) {
      try { reduceSubs[i](reduce); } catch (e) {  }
    }
  }
  function onReduce(fn) { if (typeof fn === 'function') reduceSubs.push(fn); }
  if (mqReduce.addEventListener) mqReduce.addEventListener('change', onReduceChange);
  else if (mqReduce.addListener) mqReduce.addListener(onReduceChange);

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var RAD2DEG = 180 / Math.PI;

  function nudgeScroll() {
    window.requestAnimationFrame(function () { window.dispatchEvent(new Event('scroll')); });
  }

  function cancelRaf(id) {
    if (id) window.cancelAnimationFrame(id);
    return 0;
  }

  function createPreloader() {
  function initLoader() {
    var el = $('#loader');
    if (!el) return;

    window.__chronoClaimed = true;

    var count = $('#loader-count');
    var tail = $('#loader-tail');
    var done = false;

    var navType = 'navigate';
    try {
      var navEntry = performance.getEntriesByType('navigation')[0] || null;
      if (navEntry && navEntry.type) navType = navEntry.type;
    } catch (e) {}

    function nowMs() {
      return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    }

    var RETURNING = readReturnIntent();
    var REPLAY = (navType === 'back_forward');
    var pendingHash = window.__cronousHash || '';
    var NAV_ARRIVAL = readWarpIntent();
    if (pendingHash === '#top') pendingHash = '';

    var PLAY = !(RETURNING || REPLAY || NAV_ARRIVAL);

    var WARP_DELAY_MS = 1400;
    var WARP_JUMP_MS = 300;
    var WARP_MS = 1100;
    var WARP_DRIFT = 2.4;
    var WARP_TAIL = 0.34;
    var WARP_FOCUS_X = 0.5;
    var WARP_FOCUS_Y = 0.44;
    var WARP_FADE_START = 0.65;
    var WARP_VEIL = 0.62;
    var WARP_NAV_MS = 600;
    var WARP_CLEAR_MS = 80;
    var WARP_REVEAL_LEAD_MS = 100;
    var WARP_GLOW_BASE = 0.12;
    var WARP_GLOW_RUSH = 0.22;
    var WARP_GLOW_ALPHA = 0.09;
    var WARP_GAIN_BASE = 0.6;
    var WARP_GAIN_RADIUS = 0.9;
    var WARP_GAIN_TWINKLE = 0.8;
    var WARP_ALPHA_MAX = 0.65;
    var WARP_ALPHA_BASE = 0.08;
    var WARP_ALPHA_RADIUS = 0.16;
    var WARP_ALPHA_RUSH = 1.6;
    var WARP_ALPHA_HALO = 0.35;
    var WARP_STROKE_MIN = 0.6;
    var WARP_STROKE_RADIUS = 0.8;
    var WARP_STROKE_MIX = 0.4;
    var WARP_HALO_MIN = 1.6;
    var WARP_HALO_SCALE = 2.4;
    var WARP_HEAD_MIN = 0.9;
    var WARP_HEAD_SCALE = 1.2;
    var WARP_HEAD_ALPHA = 1.45;
    var WARP_TAIL_MIN = 2;
    var WARP_CHROMA = 3.8;
    var WARP_CHROMA_ALPHA = 0.38;
    var WARP_CHROMA_GAIN = 0.6;
    var WARP_VERTICAL_TRAVEL = 0.44;
    var WARP_VERTICAL_TAIL = 0.24;
    var WARP_SPEED = [1, 4, 5, 2];
    var WARP_SPEED_SPAN = WARP_SPEED.length - 1;
    var WARP_SPEED_TOTAL = (function () {
      var total = 0;
      for (var i = 0; i < WARP_SPEED_SPAN; i++) {
        total += (WARP_SPEED[i] + WARP_SPEED[i + 1]) * 0.5 / WARP_SPEED_SPAN;
      }
      return total;
    })();

    var warpEl = $('#warp');

    function jumpTo(hash) {
      var t = null;
      if (hash) { try { t = document.querySelector(hash); } catch (e) { t = null; } }
      var prev = document.documentElement.style.scrollBehavior;
      document.documentElement.style.scrollBehavior = 'auto';
      if (t) {

        var top = 0;
        var n = t;
        while (n) { top += n.offsetTop; n = n.offsetParent; }
        var margin = parseFloat(window.getComputedStyle(t).scrollMarginTop) || 0;
        window.scrollTo(0, Math.max(0, top - margin));
      } else {
        window.scrollTo(0, 0);
      }
      document.documentElement.style.scrollBehavior = prev;
      if (hash) { try { history.replaceState(null, '', hash); } catch (e) {} }

      document.dispatchEvent(new CustomEvent('cronous:jump'));
      nudgeScroll();
    }

    function warpEase(t) {
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      var span = WARP_SPEED_SPAN;
      var segment = Math.min(span - 1, Math.floor(t * span));
      var local = t * span - segment;
      var area = 0;
      for (var i = 0; i < segment; i++) {
        area += (WARP_SPEED[i] + WARP_SPEED[i + 1]) * 0.5 / span;
      }
      var from = WARP_SPEED[segment];
      var to = WARP_SPEED[segment + 1];
      area += (from * local + (to - from) * local * local * 0.5) / span;
      return area / WARP_SPEED_TOTAL;
    }

    function currentSection() {
      var focus = window.innerHeight * WARP_FOCUS_Y;
      var sections = $$('main > section');
      for (var i = 0; i < sections.length; i++) {
        var box = sections[i].getBoundingClientRect();
        if (box.top <= focus && box.bottom > focus) return sections[i];
      }
      return null;
    }

    function markWarpOrigin(target) {
      var origin = currentSection();
      $$('.is-warp-origin').forEach(function (el) { el.classList.remove('is-warp-origin'); });
      if (!origin) return null;
      if (target && (origin === target || origin.contains(target))) return null;
      origin.classList.add('is-warp-origin');
      return origin;
    }

    function markWarpEnter(target) {
      var section = target && target.closest ? target.closest('main > section') : null;
      $$('.is-warp-enter').forEach(function (el) { el.classList.remove('is-warp-enter'); });
      if (!section) return null;
      section.classList.add('is-warp-enter');
      return section;
    }

    function initWarp() {
      if (!warpEl || warpEl.tagName !== 'CANVAS') return null;
      var surface = warpEl.getContext('2d');
      if (!surface) return null;
      var flying = false;
      var raf = 0;
      var started = 0;
      var vertical = false;
      var verticalDir = 1;
      var W = 0;
      var H = 0;
      var scrollY = 0;

      function fit() {
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        W = window.innerWidth;
        H = window.innerHeight;
        warpEl.width = Math.floor(W * dpr);
        warpEl.height = Math.floor(H * dpr);
        surface.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      function stop() {
        flying = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        surface.clearRect(0, 0, W, H);
      }

      function frame(now) {
        if (!flying) return;
        var t = Math.min(1, (now - started) / WARP_MS);
        var p = warpEase(t);
        var rush = p;
        var fade = p < WARP_FADE_START ? p / WARP_FADE_START : (1 - (p - WARP_FADE_START) / (1 - WARP_FADE_START));
        var chroma = Math.sin(Math.PI * p) * WARP_CHROMA * (0.8 + Math.min(1, W / 2400) * WARP_CHROMA_GAIN);
        var vx = W * WARP_FOCUS_X;
        var vy = H * WARP_FOCUS_Y;
        var stars = window.__cronousStars || [];
        scrollY = window.scrollY || 0;

        surface.clearRect(0, 0, W, H);
        surface.fillStyle = 'rgba(7, 10, 18, ' + (WARP_VEIL * Math.sin(Math.PI * p)).toFixed(3) + ')';
        surface.fillRect(0, 0, W, H);
        surface.globalCompositeOperation = 'lighter';

        var glowR = Math.max(W, H) * (WARP_GLOW_BASE + rush * WARP_GLOW_RUSH);
        var glow = surface.createRadialGradient(vx, vy, 0, vx, vy, glowR);
        glow.addColorStop(0, 'rgba(206, 224, 255, ' + (WARP_GLOW_ALPHA * Math.sin(Math.PI * p)).toFixed(3) + ')');
        glow.addColorStop(1, 'rgba(120, 160, 220, 0)');
        surface.fillStyle = glow;
        surface.fillRect(0, 0, W, H);

        for (var i = 0; i < stars.length; i++) {
          var star = stars[i];
          var sy = (star.y - scrollY * star.parallax) % H;
          if (sy < 0) sy += H;
          var dx = star.x - vx;
          var dy = sy - vy;
          var base = Math.sqrt(dx * dx + dy * dy) || 1;
          var ux = dx / base;
          var uy = dy / base;
          var gain = WARP_GAIN_BASE + star.baseRadius * WARP_GAIN_RADIUS + (Math.sin(star.twinklePhase) * 0.5 + 0.5) * WARP_GAIN_TWINKLE;
          var alpha = Math.min(WARP_ALPHA_MAX, (WARP_ALPHA_BASE + star.baseRadius * WARP_ALPHA_RADIUS) * (0.5 + rush * WARP_ALPHA_RUSH)) * fade;
          var ax = 0;
          var ay = 0;
          var bx = 0;
          var by = 0;

          if (vertical) {
            var travel = H * WARP_VERTICAL_TRAVEL * rush;
            var verticalTail = Math.max(WARP_TAIL_MIN, H * WARP_VERTICAL_TAIL * rush * gain);
            ay = sy + verticalDir * travel;
            by = ay - verticalDir * verticalTail;
            ax = bx = star.x;
          } else {
            var radius = base * (1 + rush * WARP_DRIFT);
            var tail = Math.max(WARP_TAIL_MIN, base * rush * WARP_TAIL * gain);
            ax = vx + ux * (radius - tail);
            ay = vy + uy * (radius - tail);
            bx = vx + ux * radius;
            by = vy + uy * radius;
          }

          if (chroma > 0.25 && (star.layer === 2 || i % 4 === 0)) {
            var ghostWidth = Math.max(0.45, WARP_STROKE_MIN + star.baseRadius * WARP_STROKE_RADIUS * (WARP_STROKE_MIN + gain * WARP_STROKE_MIX));
            surface.globalAlpha = Math.min(1, alpha * WARP_CHROMA_ALPHA);
            surface.lineWidth = ghostWidth;
            surface.strokeStyle = 'rgba(255, 64, 112, 0.82)';
            surface.beginPath();
            surface.moveTo(ax - chroma, ay);
            surface.lineTo(bx - chroma, by);
            surface.stroke();
            surface.strokeStyle = 'rgba(44, 190, 255, 0.78)';
            surface.beginPath();
            surface.moveTo(ax + chroma, ay);
            surface.lineTo(bx + chroma, by);
            surface.stroke();

            if (star.layer === 2) {
              surface.globalAlpha = Math.min(0.9, alpha * 0.72);
              surface.fillStyle = 'rgba(255, 64, 112, 0.76)';
              surface.beginPath();
              surface.arc(bx - chroma, by, Math.max(WARP_HEAD_MIN, star.baseRadius * WARP_HEAD_SCALE) * 0.72, 0, Math.PI * 2);
              surface.fill();
              surface.fillStyle = 'rgba(44, 190, 255, 0.72)';
              surface.beginPath();
              surface.arc(bx + chroma, by, Math.max(WARP_HEAD_MIN, star.baseRadius * WARP_HEAD_SCALE) * 0.72, 0, Math.PI * 2);
              surface.fill();
            }
          }

          surface.strokeStyle = star.color;
          surface.beginPath();
          surface.moveTo(ax, ay);
          surface.lineTo(bx, by);
          surface.globalAlpha = alpha;
          surface.lineWidth = WARP_STROKE_MIN + star.baseRadius * WARP_STROKE_RADIUS * (WARP_STROKE_MIN + gain * WARP_STROKE_MIX);
          surface.stroke();
          surface.globalAlpha = alpha * WARP_ALPHA_HALO;
          surface.lineWidth = Math.max(WARP_HALO_MIN, star.baseRadius * WARP_HALO_SCALE);
          surface.stroke();
          surface.globalAlpha = Math.min(1, alpha * WARP_HEAD_ALPHA);
          surface.fillStyle = star.color;
          surface.beginPath();
          surface.arc(vertical ? star.x : bx, vertical ? ay : by, Math.max(WARP_HEAD_MIN, star.baseRadius * WARP_HEAD_SCALE), 0, Math.PI * 2);
          surface.fill();
        }

        surface.globalAlpha = 1;
        surface.globalCompositeOperation = 'source-over';
        if (t < 1) raf = requestAnimationFrame(frame);
        else stop();
      }

      return {
        play: function (options) {
          fit();
          if (raf) cancelAnimationFrame(raf);
          vertical = !!(options && options.vertical);
          verticalDir = options && options.direction < 0 ? -1 : 1;
          flying = true;
          started = performance.now();
          raf = requestAnimationFrame(frame);
        },
        stop: stop
      };
    }

    var warp = initWarp();

    function warpTo(hash, options) {
      if (!hash) return;
      if (!warp || reduce || !(window.__cronousStars && window.__cronousStars.length)) { jumpTo(hash); return; }
      var target = null;
      try { target = document.querySelector(hash); } catch (e) { target = null; }
      var targetSection = target && target.closest ? target.closest('main > section') : null;
      var visibleSection = currentSection();
      var origin = markWarpOrigin(target);
      var enter = targetSection && targetSection !== visibleSection ? markWarpEnter(target) : null;
      document.dispatchEvent(new CustomEvent('cronous:warp-start'));
      warpEl.classList.add('is-flying');
      warp.play({
        vertical: !!(options && options.vertical),
        direction: options && options.direction < 0 ? -1 : 1
      });
      window.setTimeout(function () {
        jumpTo(hash);
        document.dispatchEvent(new CustomEvent('cronous:warp-land', {
          detail: { hash: hash, revealIn: Math.max(0, WARP_MS - WARP_JUMP_MS - WARP_REVEAL_LEAD_MS) }
        }));
      }, WARP_JUMP_MS);
      window.setTimeout(function () {
        warpEl.classList.remove('is-flying');
        if (origin) origin.classList.remove('is-warp-origin');
        if (enter) enter.classList.remove('is-warp-enter');
      }, WARP_MS + WARP_CLEAR_MS);
    }

    var navPending = false;

    function warpToHref(href) {
      if (!href || navPending) return;
      if (window.cronousPageNav && typeof window.cronousPageNav.navigate === 'function') {
        var routerHref = href;
        try {
          var routerUrl = new URL(href, window.location.href);
          if (routerUrl.origin === window.location.origin) {

            window.cronousPageNav.navigate(routerHref);
            return;
          }
        } catch (e) {}
        if (window.cronousPageNav.navigate(routerHref)) return;
      }
      navPending = true;
      if (!warp || reduce || !(window.__cronousStars && window.__cronousStars.length)) {
        window.location.assign(href);
        return;
      }
      warpEl.classList.add('is-flying');
      warp.play();

      document.dispatchEvent(new CustomEvent('cronous:warp-start', { detail: { crossDocument: true } }));
      window.setTimeout(function () { window.location.assign(href); }, WARP_NAV_MS);
    }

    window.cronousWarp = warpTo;
    window.cronousWarpHref = warpToHref;

    window.addEventListener('pageshow', function (ev) {
      if (!ev.persisted || !warp) return;
      navPending = false;
      warpEl.classList.remove('is-flying');
      warp.stop();
    });

    if (!PLAY) {
      if (RETURNING) consumeReturnIntent();
      document.documentElement.classList.add('skip-intro');
      document.documentElement.classList.add('booted');
      document.documentElement.classList.add('sky-open');

      if (pendingHash) jumpTo(pendingHash);

      window.__cronousReveal = nowMs() - 6000;
      if (window.__chrono) window.__chrono.finish();

      el.setAttribute('aria-hidden', 'true');
      document.body.classList.add('is-revealed');
      document.documentElement.style.overflow = '';

      if (RETURNING && pendingHash) window.setTimeout(function () { jumpTo(pendingHash); }, 120);
      nudgeScroll();
      if (window.__chrono) window.__chrono.start();

      window.addEventListener('popstate', function () {
        var h = window.location.hash;
        if (!h || h.length < 2) return;
        var section = null;
        try { section = document.querySelector(h); } catch (e) { section = null; }
        if (section) nudgeScroll();
      });
      return;
    }

    document.documentElement.style.overflow = 'hidden';

    var prevBehavior = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = 'auto';

    var pin = 0;
    (function pinTop() {
      window.scrollTo(0, 0);
      if (++pin < 8) requestAnimationFrame(pinTop);
      else document.documentElement.style.scrollBehavior = prevBehavior;
    })();

    if (window.__chrono) window.__chrono.start();

    function reveal() {
      if (done) return;
      done = true;
      window.__cronousReveal = nowMs();
      document.body.classList.add('is-revealed');
      document.documentElement.classList.add('booted');
      document.documentElement.style.overflow = '';
      el.setAttribute('aria-hidden', 'true');
      document.dispatchEvent(new CustomEvent('cronous:revealed'));

      document.removeEventListener('keydown', onKey);
      if (pendingHash) window.setTimeout(function () { warpTo(pendingHash); }, reduce ? 0 : WARP_DELAY_MS);
    }

    function onKey() { reveal(); }

    var heroItems = document.querySelectorAll('.hero-inner > *');
    Array.prototype.forEach.call(heroItems, function (node, i) {
      node.style.setProperty('--i', String(i));
    });

    if (reduce) {
      if (count) count.textContent = '360';
      if (tail) tail.textContent = ' · assembled';
      window.setTimeout(reveal, 200);
      return;
    }

    document.addEventListener('keydown', onKey);

    var total = 360;
    var announced = false;
    var shown = -1;
    var skyOpen = false;

    function step() {
      if (done) return;
      var p = (typeof window.__cronousAssemble === 'number') ? window.__cronousAssemble : 0;
      if (!skyOpen && p >= 0.5) {
        skyOpen = true;
        document.documentElement.classList.add('sky-open');
      }
      var n = Math.round(p * total);
      if (n !== shown) {
        shown = n;
        if (count) count.textContent = String(n);
        el.setAttribute('aria-valuenow', String(n));
      }
      if (!announced && p >= 0.999) {
        announced = true;
        if (count) count.textContent = '360';
        el.setAttribute('aria-valuenow', '360');
        if (tail) tail.textContent = ' · assembled';
        window.setTimeout(reveal, 260);
      }
      if (!announced) window.requestAnimationFrame(step);
    }
    window.requestAnimationFrame(step);

    var STALL_MS = 1200;
    var HARD_DEADLINE_MS = 4000;
    var lastSeen = -1;
    var lastChange = Date.now();

    window.setTimeout(function () {
      if (!done) reveal();
    }, HARD_DEADLINE_MS);

    window.setInterval(function () {
      if (done) return;
      var val = (typeof window.__cronousAssemble === 'number') ? window.__cronousAssemble : -1;
      if (val !== lastSeen) { lastSeen = val; lastChange = Date.now(); return; }
      if (Date.now() - lastChange >= STALL_MS) reveal();
    }, 250);

    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      if (document.documentElement.classList.contains('booted')) return;
      reveal();
    });
  }

    return { init: initLoader };
  }

  function createNavReveal() {
  function initNavReveal() {
    var rail = document.querySelector('.meridian');
    if (!rail) return;

    var heroEl = document.querySelector('.meridian-hero');
    if (!heroEl) { rail.classList.add('is-shown'); return; }

    if (reduce) { rail.classList.add('is-shown'); return; }

    var shown = false;
    function check() {
      if (document.body.classList.contains('dossier-body')) {
        rail.classList.add('is-shown');
        return;
      }
      var threshold = heroEl.offsetHeight * 0.55;
      var past = window.scrollY > threshold;

      if (past) {
        shown = true;
        rail.classList.add('is-shown');
      } else if (shown) {
        shown = false;
        rail.classList.remove('is-shown');
      }
    }
    check();
    window.addEventListener('scroll', check, { passive: true });
  }

    return { init: initNavReveal };
  }

  function createClock() {
  function initClock() {
    var el = $('#chrono-time');
    var jdEl = $('#jd-value');
    var lstEl = $('#lst-value');
    if (!el) return;

    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    var LAT_LON = 112.7521;

    var MS_PER_DAY = 86400000;
    var UNIX_EPOCH_JD = 2440587.5;
    var J2000_JD = 2451545.0;
    var JULIAN_CENTURY_DAYS = 36525;
    var SIDEREAL_DEG_PER_DAY = 360.98564736629;
    var GST_QUAD = 0.000387933;
    var GST_CUBIC_DIV = 38710000;
    var DEG_PER_HOUR = 15;
    var DEG_FULL = 360;

    var jdOf = function (d) { return d.getTime() / MS_PER_DAY + UNIX_EPOCH_JD; };
    var gmstOf = function (d) {
      var j = jdOf(d);
      var t = (j - J2000_JD) / JULIAN_CENTURY_DAYS;
      var g = 280.46061837 + SIDEREAL_DEG_PER_DAY * (j - J2000_JD)
        + GST_QUAD * t * t - (t * t * t) / GST_CUBIC_DIV;
      return ((g % DEG_FULL) + 360) % DEG_FULL;
    };

    var paint = function () {
      var d = new Date();
      el.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());

      if (jdEl) jdEl.textContent = jdOf(d).toFixed(5);

      if (lstEl) {
        var lst = (((gmstOf(d) + LAT_LON) % DEG_FULL) + 360) % DEG_FULL / DEG_PER_HOUR;
        lstEl.textContent =
          pad(Math.floor(lst)) + 'h ' + pad(Math.floor((lst % 1) * 60)) + 'm';
      }
    };
    paint();
    window.setInterval(paint, 1000);
  }

    return { init: initClock };
  }

  function createDisclosure() {
  function initDisclosure() {
    $$('[data-toggle]').forEach(function (btn) {
      var panel = document.getElementById(btn.getAttribute('data-toggle'));
      if (!panel) return;
      var sign = $('.sign', btn);
      var label = btn.querySelector('span:last-child');
      btn.addEventListener('click', function () {
        var open = panel.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (sign) sign.textContent = open ? '−' : '+';
        if (label) label.textContent = open ? 'Close record' : 'Open record';
      });
    });
  }

    return { init: initDisclosure };
  }

  function createReveals() {
  function initReveals() {
    var els = $$('.skill-col, .about-record, .contact-rows, .sec-head');
    els.forEach(function (el) { el.classList.add('rise'); });

    $$('.skill-col').forEach(function (col, ci) {
      col.style.setProperty('--ci', String(ci));
      Array.prototype.forEach.call(col.querySelectorAll('.skill-list > li'), function (li, lix) {
        li.style.setProperty('--li', String(lix));
      });
    });

    if (reduce || !('IntersectionObserver' in window)) {
      els.forEach(function (el) { el.classList.add('is-in'); });
      return;
    }

    var armed = false;
    var warpHold = false;
    var held = [];
    var io = null;
    var sio = null;
    var releaseTimer = 0;
    var skillCols = $$('.skill-col');
    var STAGGER_MS = 60;
    var STAGGER_MAX = 6;

    function delayFor(el) {
      var parent = el.parentElement;
      if (!parent) return '0ms';
      var i = Math.min(Array.prototype.indexOf.call(parent.children, el), STAGGER_MAX);
      return (i * STAGGER_MS) + 'ms';
    }

    function show(el) {
      el.style.setProperty('--d', delayFor(el));
      el.classList.add('is-in');
      if (io) io.unobserve(el);
      if (sio) sio.unobserve(el);
      var at = held.indexOf(el);
      if (at >= 0) held.splice(at, 1);
    }

    function showWarp(el, order) {
      el.style.setProperty('--d', (Math.min(order, STAGGER_MAX) * STAGGER_MS) + 'ms');
      el.classList.add('is-warp-in');
      el.classList.add('is-in');
      if (io) io.unobserve(el);
      if (sio) sio.unobserve(el);
      el.addEventListener('animationend', function () {
        el.classList.remove('is-warp-in');
      }, { once: true });
    }

    function releaseWarp() {
      warpHold = false;
      var pending = held.slice();
      held.length = 0;
      pending.forEach(function (el, i) { showWarp(el, i); });
    }

    function onIntersect(entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        if (warpHold) {
          if (held.indexOf(e.target) < 0) held.push(e.target);
          return;
        }
        show(e.target);
      });
    }

    function arm() {
      if (armed) return;
      armed = true;

      io = new IntersectionObserver(onIntersect, { threshold: 0.08, rootMargin: '0px 0px -8% 0px' });
      els.forEach(function (el) { io.observe(el); });

      if (skillCols.length) {
        sio = new IntersectionObserver(onIntersect, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
        skillCols.forEach(function (el) { sio.observe(el); });
      }
    }

    if (document.body.classList.contains('is-revealed')) arm();
    else document.addEventListener('cronous:revealed', arm, { once: true });

    document.addEventListener('cronous:warp-start', function () {
      warpHold = true;
    });

    document.addEventListener('cronous:warp-land', function (ev) {
      var wait = (ev.detail && typeof ev.detail.revealIn === 'number') ? ev.detail.revealIn : 0;
      window.clearTimeout(releaseTimer);
      releaseTimer = window.setTimeout(releaseWarp, wait);
    });
  }

    return { init: initReveals };
  }

  function createNavState() {
  function initNavState() {
    var links = $$('.epoch[data-nav]');
    if (!links.length) return;

    var byId = {};
    links.forEach(function (a) {
      var href = a.getAttribute('data-nav') || '';
      var at = href.indexOf('#');
      if (at >= 0 && href.length > at + 1) byId[href.slice(at + 1)] = a;
    });

    var sections = Object.keys(byId)
      .map(function (id) { return document.getElementById(id); })
      .filter(Boolean);
    if (!sections.length) return;

    function setActive(id) {
      links.forEach(function (a) {
        var href = a.getAttribute('data-nav') || '';
        var frag = href.indexOf('#') >= 0 ? href.slice(href.indexOf('#')) : '';
        var on = frag === '#' + id;
        a.setAttribute('aria-current', on ? 'true' : 'false');
        a.classList.toggle('is-active', on);
      });
      if (id) {
        for (var i = 0; i < sections.length; i++) {
          if (sections[i].id === id) { current = sections[i]; break; }
        }
        activeName = id.charAt(0).toUpperCase() + id.slice(1);
        syncNeedle();
        document.body.classList.toggle('is-vellum', id === 'journey');
        if (stripName) stripName.textContent = activeName;
      }
    }

    var LINE = 0.38;
    var HYST = 8;
    var current = null;
    var ticking = false;

    function smoothHashNav(ev, href) {
      if (ev.defaultPrevented) return false;
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return false;
      if (document.body.classList.contains('dossier-body')) return false;
      var at = href.indexOf('#');
      if (at < 0 || at === href.length - 1) return false;
      var id = href.slice(at + 1);
      var target = document.getElementById(id);
      if (!target) return false;
      ev.preventDefault();
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) {
        target.scrollIntoView({ behavior: 'auto', block: 'start' });
      } else if (id === 'top') {
        lockNav('');
        try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
      } else {
        lockNav(id);
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      try { history.pushState({ cronous: true, scrollY: window.scrollY || 0 }, '', '#' + id); } catch (e) {}
      return true;
    }

  function measure() {
      ticking = false;
      if (document.body.classList.contains('dossier-body')) return;
      var line = window.innerHeight * LINE;
      var idx = 0;
      for (var j = 0; j < sections.length; j++) {
        var top = sections[j].getBoundingClientRect().top;
        if (top <= line) idx = j;
      }
      if (current !== null) {
        var cur = sections.indexOf(current);
        if (cur !== -1) {
          var curRect = current.getBoundingClientRect();
          var stillInside = curRect.top <= line && curRect.bottom > line - HYST;
          var next = sections[cur + 1];
          if (stillInside && (next ? next.getBoundingClientRect().top > line + HYST : true)) {
            idx = cur;
          }
        }
      }
      var chosen = sections[idx];

      if (navLock != null) return;

      if (chosen === current) {

        document.body.classList.toggle('is-vellum', chosen.id === 'journey');
        return;
      }
      setActive(chosen.id);
    }

    function schedule() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(measure);
    }

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('popstate', schedule);
    window.addEventListener('hashchange', schedule);
    window.addEventListener('resize', function () { hubCentre = null; syncNeedle(); });
    window.addEventListener('load', function () { hubCentre = null; syncNeedle(); });
    document.addEventListener('visibilitychange', schedule);
    links.forEach(function (a) {
      a.addEventListener('click', function (ev) {
        var href = a.getAttribute('data-nav') || '';
        var at = href.indexOf('#');
        if (at >= 0) setActive(href.slice(at + 1));

        if (smoothHashNav(ev, href)) return;

        var n = 0;
        var iv = window.setInterval(function () {
          schedule();
          if (++n > 30) { window.clearInterval(iv); schedule(); }
        }, 40);
      });
    });

    var brand = document.querySelector('.meridian-brand');
    if (brand) {
      brand.addEventListener('click', function (ev) {
        smoothHashNav(ev, brand.getAttribute('href') || '');
      });
    }

    var heroCue = document.querySelector('.hero-cue');
    if (heroCue) {
      heroCue.addEventListener('click', function (ev) {
        smoothHashNav(ev, heroCue.getAttribute('href') || '');
      });
    }

    var activeName = '';
    var stripName = document.querySelector('.radial-strip-name');

    var navEl = document.querySelector('#meridian');
    var pointerEl = document.querySelector('.radial-engine');

    var hubCentre = null;
    function readHub() {
      if (hubCentre) return hubCentre;
      var rim = document.querySelector('.radial-hub-rim');
      if (!rim) return null;
      var cx = parseFloat(rim.getAttribute('cx'));
      var cy = parseFloat(rim.getAttribute('cy'));
      if (!isFinite(cx) || !isFinite(cy)) return null;
      hubCentre = { x: cx, y: cy };
      return hubCentre;
    }

    function stationAngle(id) {
      var link = byId[id];
      if (!link) return null;
      var slot = link.closest ? link.closest('.radial-slot') : null;
      if (!slot) return null;
      var hub = readHub();
      if (!hub) return null;
      var sx = parseFloat(slot.style.getPropertyValue('--x'));
      var sy = parseFloat(slot.style.getPropertyValue('--y'));
      if (!isFinite(sx) || !isFinite(sy)) return null;
      var dx = sx - hub.x, dy = sy - hub.y;
      if (!dx && !dy) return null;
      return Math.atan2(dy, dx) * RAD2DEG;
    }

    var navLock = null;
    var navLockTimer = 0;

    function lockNav(id) {
      navLock = id;
      if (navLockTimer) window.clearTimeout(navLockTimer);
      navLockTimer = window.setTimeout(releaseNavLock, 1600);
    }

    function releaseNavLock() {
      if (navLockTimer) { window.clearTimeout(navLockTimer); navLockTimer = 0; }
      if (navLock == null) return;
      navLock = null;
      schedule();
    }

    window.addEventListener('scrollend', releaseNavLock, { passive: true });

    function paintNeedle(id) {
      if (!pointerEl) return;
      var ang = stationAngle(id);
      if (ang === null) return;
      pointerEl.style.setProperty('--needle-angle', ang.toFixed(2) + 'deg');
    }

    function syncNeedle() {
      paintNeedle(activeName ? slugOf(activeName) : '');
    }

    function slugOf(name) {
      for (var k in byId) {
        if (byId[k].getAttribute('aria-label') === name) return k;
      }
      return '';
    }

    function preview(id) {
      if (navEl) {
        if (id) navEl.setAttribute('data-reveal', labelOfId(id));
        else navEl.removeAttribute('data-reveal');
      }
    }
    function labelOfId(id) {
      var a = byId[id];
      return a ? (a.getAttribute('aria-label') || '') : '';
    }

    if (navEl) {
      var stationFrom = function (ev) {
        var a = ev.target.closest && ev.target.closest('.radial-node');
        if (!a) return null;
        var href = a.getAttribute('data-nav') || '';
        var at = href.indexOf('#');
        return at >= 0 ? href.slice(at + 1) : null;
      };
      navEl.addEventListener('pointerover', function (ev) {
        var id = stationFrom(ev);
        if (id) preview(id);
      });
      navEl.addEventListener('pointerout', function (ev) {
        var id = stationFrom(ev);
        if (id) preview('');
      });
      navEl.addEventListener('focusin', function (ev) {
        var id = stationFrom(ev);
        if (id) preview(id);
      });
      navEl.addEventListener('focusout', function () { preview(''); });
    }

    function reconcile() { current = null; measure(); }

    var seed = (window.location.hash || '').slice(1);
    setActive(byId[seed] ? seed : sections[0].id);
    measure();

    if (document.readyState === 'complete') {
      reconcile();
    } else {
      window.addEventListener('load', reconcile);
    }
    if (window.requestAnimationFrame) {
      window.requestAnimationFrame(function () {
        window.setTimeout(reconcile, 160);
      });
    }
  }

    return { init: initNavState };
  }

  function createConstellation() {
  function initConstellation() {
    var root = $('#constellation');
    if (!root) return;

    var stageEl = $('.constellation-stage', root);
    var stars = $$('.con-star', root);
    var tip = $('#con-tip', root);
    var popup = $('#star-popup', root);
    var closeBtn = $('#star-popup-close', root);
    if (!stars.length || !popup) return;

    var cards = $$('[data-card]', popup);
    var current = null;
    var closeTimer = null;
    var exitTimer = null;
    var lastTrigger = null;
    var restoring = false;
    var EXIT_MS = 160;
    var GUTTER = 10;
    var SHEET_GAP = 14;
    var canHover = !window.matchMedia || window.matchMedia('(hover: hover)').matches;

    var suppressHover = false;
    var hoverIntent = null;
    var lastPointerX = 0;
    var lastPointerY = 0;

    var cam = { x: 0, y: 0 };
    var vel = { x: 0, y: 0 };
    var camRaf = 0;
    var MAXV = 1.7;

    // Half-extent of the authored star field, in stage pixels. Measured by
    // layoutStars from the world coordinates it is about to draw.
    var fieldHalf = { x: 0, y: 0 };

    var OPT_INNER = 0.62;
    var OPT_END = 0.99;

    function optical(y, x, w, h) {
      if (!w || !h) return 1;
      var nx = (x - w / 2) / (w / 2);
      var ny = (y - h / 2) / (h / 2);
      var r = Math.sqrt(nx * nx + ny * ny);
      if (r <= OPT_INNER) return 1 - (r / OPT_INNER) * 0.04;
      var t = (r - OPT_INNER) / (OPT_END - OPT_INNER);
      if (t > 1) t = 1;
      var e = t * t * (3 - 2 * t);
      return 0.96 * (1 - e);
    }

    // Panning is bounded by the field itself. A star drawn at world offset wx
    // reaches the centre when the camera has travelled exactly wx, so clamping
    // the camera at the field's own half-extent is both the tightest useful
    // limit and the one that guarantees every edge star can be brought to the
    // middle. Past that point there is nothing left to uncover.
    function camMove(dx, dy) {
      cam.x += dx;
      cam.y += dy;
      if (fieldHalf.x > 0) {
        if (cam.x > fieldHalf.x) cam.x = fieldHalf.x;
        else if (cam.x < -fieldHalf.x) cam.x = -fieldHalf.x;
      }
      if (fieldHalf.y > 0) {
        if (cam.y > fieldHalf.y) cam.y = fieldHalf.y;
        else if (cam.y < -fieldHalf.y) cam.y = -fieldHalf.y;
      }
    }

    function stopCam() {
      camRaf = cancelRaf(camRaf);
      vel.x = 0; vel.y = 0;
    }

    function camTick() {
      camRaf = 0;
      if (vel.x || vel.y) {
        camMove(vel.x, vel.y);
        vel.x *= 0.86; vel.y *= 0.86;
        if (Math.abs(vel.x) < 0.12) vel.x = 0;
        if (Math.abs(vel.y) < 0.12) vel.y = 0;
      }
      layoutStars();
      if (vel.x || vel.y) camRaf = window.requestAnimationFrame(camTick);
    }

    function kickCam() {
      if (camRaf) return;
      camRaf = window.requestAnimationFrame(camTick);
    }

    function goHome(instant) {
      if (instant || reduce) {
        cam.x = 0; cam.y = 0; stopCam(); layoutStars(); return;
      }
      stopCam();

      cam.x *= 0.8; cam.y *= 0.8;
      layoutStars();
      if (Math.abs(cam.x) > 0.5 || Math.abs(cam.y) > 0.5) {
        window.requestAnimationFrame(function () { goHome(false); });
      } else if (cam.x || cam.y) {
        cam.x = 0; cam.y = 0; layoutStars();
      }
    }

    function cancelClose() {
      if (closeTimer) { window.clearTimeout(closeTimer); closeTimer = null; }
    }

    function layoutStars() {
      if (!stageEl) return;
      var w = stageEl.clientWidth;
      var h = stageEl.clientHeight;
      if (!w || !h) return;
      var box = stageEl.getBoundingClientRect();
      var vh = window.innerHeight || 1;
      var scrollY = window.scrollY || 0;
      var cx = w / 2;
      var cy = h / 2;

      if (window.innerWidth > vh) {
        var sec = root.closest('section');
        var secTop = sec ? sec.getBoundingClientRect().top + scrollY : box.top + scrollY;
        var max = Math.max(0, document.documentElement.scrollHeight - vh);
        var anchor = Math.max(0, Math.min(max, Math.round(secTop)));
        var viewCentre = vh / 2 + anchor - (box.top + scrollY);
        if (viewCentre > h * 0.34 && viewCentre < h * 0.66) cy = viewCentre;
      }

      cx -= cam.x;
      cy -= cam.y;
      var ex = 0, ey = 0, i;
      var data = [];
      var maxWX = 0, maxWY = 0;
      for (i = 0; i < stars.length; i++) {
        var s = stars[i];
        var wx = parseFloat(s.getAttribute('data-wx')) || 0;
        var wy = parseFloat(s.getAttribute('data-wy')) || 0;
        var lab = s.querySelector('.con-name');
        var lw = lab ? lab.offsetWidth : 0;
        var lh = lab ? lab.offsetHeight : 0;
        data.push({ el: s, wx: wx, wy: wy, lw: lw });
        ex = Math.max(ex, Math.abs(wx) + lw / 2 + 12);
        ey = Math.max(ey, Math.abs(wy) + lh + 34);
        if (Math.abs(wx) > maxWX) maxWX = Math.abs(wx);
        if (Math.abs(wy) > maxWY) maxWY = Math.abs(wy);
      }
      var pad = w < 520 ? 26 : 44;

      // The field is a map, not an illustration. Scaling it down to fit every
      // star defeats the pan gesture entirely: everything would always be on
      // screen and dragging would reveal nothing. Stars that fall outside the
      // stage are simply off-map until dragged into view, which is the point.
      // The floor keeps a pathological coordinate list from shrinking the whole
      // map into an unreadable knot.
      // No auto-fit at all. Any fit factor — even floored — rescales the whole
      // map so that it still lands inside the stage, which is exactly the
      // behaviour that made dragging pointless. The map is authored at the size
      // it should appear at 1x, and whatever falls outside the stage is reached
      // by panning. Small screens get a modest downscale so the field is not
      // just one star per screen.
      var scale = w < 700 ? 0.72 : 1;

      // The drag limit is the field's own half-extent, plus a small margin. The
      // margin exists so the outermost star can be dragged PAST the centre rather
      // than arriving exactly as the camera hits its stop — at a bare maxWX the
      // edge star lands on the centre pixel at the same instant the drag locks,
      // which reads as hitting a wall. Overshoot is capped so the camera still
      // never wanders into empty space.
      var DRAG_MARGIN = 1.12;
      fieldHalf.x = maxWX * scale * DRAG_MARGIN;
      fieldHalf.y = maxWY * scale * DRAG_MARGIN;

      for (i = 0; i < data.length; i++) {
        var d = data[i];
        var x = cx + d.wx * scale;
        var y = cy + d.wy * scale;
        d.el.style.transform = 'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px)';

        d.el.style.setProperty('--falloff', optical(y, x, w, h).toFixed(3));
        // No --lab-shift clamp here. Pinning a label to the stage edge made the
        // name detach from its star and ride the container wall while the star
        // panned away. The label is a child of the star, so it simply leaves the
        // frame with it.
        d.sx = x;
        d.sy = y;
      }
      drawLinks(data, w, h);
    }

    // ── Connections ────────────────────────────────────────────────────────
    // Each star links to at most LINKS_PER_STAR others. A candidate is rejected
    // when it sits within MIN_SEPARATION degrees of an already-chosen one, so
    // the lines radiate instead of bunching into a single bright direction.
    // Opacity falls off toward the middle of the field: the centre is where the
    // eye already is, and a bright web there would compete with the stars.
    var LINKS_PER_STAR = 6;
    var MIN_SEPARATION = 60;

    var lineSvg = null;
    var lineGroup = null;
    var lineDefs = null;

    // Along-line opacity profile. Each connection is brightest at the two stars
    // and dimmest where it crosses the middle of the field, so the web reads as
    // depth rather than as a uniform net. Fixed by design, not computed.
    var LINK_STOPS = [
      { off: '0%', op: 1 },
      { off: '25%', op: 0.5 },
      { off: '50%', op: 0.3 },
      { off: '75%', op: 0.5 },
      { off: '100%', op: 1 }
    ];
    var LINK_OPACITY = 0.5;

    function ensureLines(w, h) {
      if (!lineSvg) {
        var NS0 = 'http://www.w3.org/2000/svg';
        lineSvg = document.createElementNS(NS0, 'svg');
        lineSvg.setAttribute('class', 'con-lines');
        lineSvg.setAttribute('aria-hidden', 'true');
        lineDefs = document.createElementNS(NS0, 'defs');
        lineSvg.appendChild(lineDefs);
        lineGroup = document.createElementNS(NS0, 'g');
        lineSvg.appendChild(lineGroup);
        // Must hang off the stage, not the cluster: .con-cluster is a 0x0
        // anchor, so any child of it inherits a zero-width containing block and
        // the SVG collapses even when its width attribute is set.
        stageEl.insertBefore(lineSvg, stageEl.firstChild);
      }
      // An absolutely-positioned SVG with percentage sizing has no intrinsic
      // size to resolve against and lays out 0x0, so the viewport box is set in
      // real pixels on every pass.
      lineSvg.setAttribute('width', w);
      lineSvg.setAttribute('height', h);
      lineSvg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      return;
    }

    function drawLinks(data, w, h) {
      ensureLines(w, h);
      if (!lineGroup) return;

      var n = data.length;
      if (!n) return;

      // Every candidate pair, nearest first.
      var pairs = [];
      var i, j;
      for (i = 0; i < n; i++) {
        for (j = i + 1; j < n; j++) {
          var dx = data[j].sx - data[i].sx;
          var dy = data[j].sy - data[i].sy;
          var d2 = dx * dx + dy * dy;
          if (d2 > 0) pairs.push({ a: i, b: j, d: d2 });
        }
      }
      pairs.sort(function (p, q) { return p.d - q.d; });

      // Greedy global acceptance. An edge is only taken when the angle it would
      // make at BOTH ends clears MIN_SEPARATION against every edge already
      // accepted there, and neither end has reached LINKS_PER_STAR. Checking one
      // side only is what let a 26.9-degree pair through: star A would honour the
      // rule among its own picks while B silently accumulated edges from several
      // different neighbours that were never compared with each other.
      var adj = [];
      for (i = 0; i < n; i++) adj.push([]);

      for (i = 0; i < pairs.length; i++) {
        var p = pairs[i];
        if (adj[p.a].length >= LINKS_PER_STAR || adj[p.b].length >= LINKS_PER_STAR) continue;

        var angA = Math.atan2(data[p.b].sy - data[p.a].sy, data[p.b].sx - data[p.a].sx);
        var angB = Math.atan2(data[p.a].sy - data[p.b].sy, data[p.a].sx - data[p.b].sx);

        if (!clears(adj[p.a], angA) || !clears(adj[p.b], angB)) continue;
        adj[p.a].push({ to: p.b, ang: angA, d: data[p.a] });
        adj[p.b].push({ to: p.a, ang: angB, d: data[p.b] });
      }

      function clears(list, ang) {
        for (var k = 0; k < list.length; k++) {
          var diff = Math.abs(ang - list[k].ang);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
          if (diff < MIN_SEPARATION * Math.PI / 180) return false;
        }
        return true;
      }

      var out = [];
      for (i = 0; i < n; i++) {
        for (j = 0; j < adj[i].length; j++) {
          if (adj[i][j].to > i) out.push([i, adj[i][j].to]);
        }
      }

      // Nodes are reused across frames; only the overflow is trimmed, at the end.
      var NS = 'http://www.w3.org/2000/svg';

      for (i = 0; i < out.length; i++) {
        var pa = data[out[i][0]], pb = data[out[i][1]];
        var node = lineGroup.childNodes[i];
        if (!node) {
          node = document.createElementNS(NS, 'line');
          node.setAttribute('class', 'con-link');
          lineGroup.appendChild(node);
        }
        // sx/sy are already stage-space pixels, and the SVG box is the stage.
        node.setAttribute('x1', pa.sx.toFixed(1));
        node.setAttribute('y1', pa.sy.toFixed(1));
        node.setAttribute('x2', pb.sx.toFixed(1));
        node.setAttribute('y2', pb.sy.toFixed(1));

        // A gradient cannot be shared between two lines, so each connection
        // carries its own, pinned to the line's own endpoints in user space.
        // objectBoundingBox units are unusable here: a perfectly horizontal or
        // vertical line has a zero-area bounding box, and the spec says such an
        // element is not rendered at all, so those connections would vanish.
        var gid = 'con-grad-' + i;
        var grad = lineDefs.childNodes[i];
        if (!grad) {
          grad = document.createElementNS(NS, 'linearGradient');
          grad.setAttribute('id', gid);
          grad.setAttribute('gradientUnits', 'userSpaceOnUse');
          for (var q = 0; q < LINK_STOPS.length; q++) {
            var st = document.createElementNS(NS, 'stop');
            st.setAttribute('offset', LINK_STOPS[q].off);
            // Presentation attributes are not CSS declarations, so var() does
            // not resolve here. The token's literal value is used instead.
            st.setAttribute('stop-color', '#7E9CC0');
            st.setAttribute('stop-opacity', String(LINK_STOPS[q].op));
            grad.appendChild(st);
          }
          lineDefs.appendChild(grad);
        }
        grad.setAttribute('x1', pa.sx.toFixed(1));
        grad.setAttribute('y1', pa.sy.toFixed(1));
        grad.setAttribute('x2', pb.sx.toFixed(1));
        grad.setAttribute('y2', pb.sy.toFixed(1));
        node.setAttribute('stroke', 'url(#' + gid + ')');
        node.setAttribute('stroke-opacity', String(LINK_OPACITY));
      }
      while (lineDefs.childNodes.length > out.length) {
        lineDefs.removeChild(lineDefs.lastChild);
      }
      while (lineGroup.childNodes.length > out.length) {
        lineGroup.removeChild(lineGroup.lastChild);
      }
    }

    var tipTimer = 0;
    var tipShown = false;

    function hideTip() {
      if (tipTimer) { window.clearTimeout(tipTimer); tipTimer = 0; }
      if (tip) tip.classList.remove('is-on');
    }

    function showTip() {
      if (!tip || tipShown) return;
      tipShown = true;
      window.setTimeout(function () { tip.classList.add('is-on'); }, reduce ? 0 : 900);
      tipTimer = window.setTimeout(hideTip, 10000);
    }

    function intro() {
      if (reduce || !('IntersectionObserver' in window)) {
        root.classList.add('con-in');
        showTip();
        return;
      }
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          root.classList.add('con-in');
          showTip();
          io.disconnect();
        });
      }, { threshold: 0.15 });
      io.observe(root);

      onReduce(function (isReduced) {
        if (!isReduced) return;
        io.disconnect();
        root.classList.add('con-in');
        showTip();
      });
    }

    function paint(name) {
      root.classList.toggle('has-sel', !!name);
      stars.forEach(function (s) {
        var me = s.getAttribute('data-star') === name;
        s.classList.toggle('is-active', me);
        s.classList.toggle('is-dim', !!name && !me);
        s.setAttribute('aria-expanded', me ? 'true' : 'false');
      });
      cards.forEach(function (c) {
        c.hidden = c.getAttribute('data-card') !== name;
      });
    }

    function navigateFromStar(el) {
      var href = el.getAttribute('data-href');
      if (!href || el.__navPending) return;
      el.__navPending = true;
      if (window.cronousWarpHref) window.cronousWarpHref(href);
      else window.location.assign(href);
      window.setTimeout(function () { el.__navPending = false; }, 900);
    }

    function boxOf(el) { return el.getBoundingClientRect(); }

    function overlap(a, b) {
      var x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      var y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return x > 0 && y > 0 ? x * y : 0;
    }

    function isSheet() {
      return !!window.matchMedia && window.matchMedia('(max-width: 700px)').matches;
    }

    function placeSheet(el) {
      var vh = window.innerHeight;
      var mer = document.querySelector('#meridian');
      var mb = mer ? mer.getBoundingClientRect() : null;
      var stageBox = boxOf(stageEl);

      var railRight = 0, navH = 0;
      if (mb) {
        if (mb.top > vh / 2) navH = vh - mb.top;
        else if (mb.left <= 1) railRight = mb.right;
      }

      var floor = Math.min(stageBox.bottom, vh - navH) - GUTTER;
      var ceil = Math.max(stageBox.top, 0) + GUTTER;

      var sb = el ? el.getBoundingClientRect() : null;
      var labEl = el ? el.querySelector('.con-name') : null;
      var lb = labEl ? labEl.getBoundingClientRect() : null;

      var band = { top: sb ? Math.min(sb.top, lb ? lb.top : sb.top) : ceil,
                   bottom: sb ? Math.max(sb.bottom, lb ? lb.bottom : sb.bottom) : ceil };

      popup.style.removeProperty('max-height');
      popup.style.left = (stageBox.left - boxOf(root).left + stageBox.width / 2) + 'px';
      if (railRight) popup.style.maxWidth = Math.max(200, stageBox.right - railRight - 2 * GUTTER) + 'px';

      var ph = popup.offsetHeight;
      var d;

      var belowRoom = floor - (band.bottom + SHEET_GAP);
      var aboveRoom = (band.top - SHEET_GAP) - ceil;

      if (belowRoom >= ph) {
        d = { top: band.bottom + SHEET_GAP, clampTo: null };
      } else if (aboveRoom >= ph) {
        d = { top: band.top - SHEET_GAP - ph, clampTo: null };
      } else if (belowRoom >= aboveRoom) {
        d = { top: band.bottom + SHEET_GAP, clampTo: belowRoom };
      } else {
        d = { top: band.top - SHEET_GAP - ph, clampTo: aboveRoom };
      }

      var height = popup.offsetHeight;
      var cap = Math.floor(floor - ceil);
      if (cap > 0 && height > cap) { popup.style.maxHeight = cap + 'px'; height = popup.offsetHeight; }
      if (!popup.style.maxHeight) {
        var room = d.clampTo;
        if (room != null && height > room) { popup.style.maxHeight = Math.floor(Math.max(96, room)) + 'px'; height = popup.offsetHeight; }
      }

      var top = d.top;
      if (top + height > floor) top = floor - height;
      if (top < ceil) top = ceil;

      popup.style.top = (top - boxOf(root).top) + 'px';
      popup.setAttribute('data-side', 'sheet');
    }

    function place(el) {
      popup.hidden = false;
      reveal();
      if (isSheet()) { placeSheet(el); return; }
      var stageBox = boxOf(stageEl);
      var frameBox = boxOf(root);

      var pw = popup.offsetWidth;
      var ph = popup.offsetHeight;
      var vw = window.innerWidth, vh = window.innerHeight;

      var sb = el.getBoundingClientRect();
      var star = { left: sb.left, right: sb.right, top: sb.top, bottom: sb.bottom };
      var labEl = el.querySelector('.con-name');
      var lb = labEl ? labEl.getBoundingClientRect() : star;
      var label = { left: lb.left, right: lb.right, top: lb.top, bottom: lb.bottom };

      var railRight = 0;
      var mer = document.querySelector('#meridian');
      if (mer) {
        var mb = mer.getBoundingClientRect();
        if (mb.left <= 1 && mb.height > window.innerHeight * 0.6) railRight = mb.right;
      }
      var limLeft = Math.max(stageBox.left, railRight) + GUTTER;
      var limRight = Math.min(stageBox.right, vw) - GUTTER;
      var limTop = Math.max(stageBox.top, 0) + GUTTER;
      var limBottom = Math.min(stageBox.bottom, vh) - GUTTER;

      var midY = star.top + (star.bottom - star.top) / 2 - ph / 2;
      var midX = star.left + (star.right - star.left) / 2 - pw / 2;
      var clearR = Math.max(star.right, label.right);
      var clearL = Math.min(star.left, label.left);

      var GAPS = [14, 18, 24, 32, 44, 60, 84];
      var cands = [];
      for (var gi = 0; gi < GAPS.length; gi++) {
        var g = GAPS[gi];
        cands.push({ id: 'right', left: clearR + g, top: midY });
        cands.push({ id: 'left', left: clearL - g - pw, top: midY });
        cands.push({ id: 'below', left: midX, top: label.bottom + g });
        cands.push({ id: 'above', left: midX, top: star.top - g - ph });
        cands.push({ id: 'below-right', left: clearR + g, top: label.bottom + g });
        cands.push({ id: 'below-left', left: clearL - g - pw, top: label.bottom + g });
        cands.push({ id: 'above-right', left: clearR + g, top: star.top - g - ph });
        cands.push({ id: 'above-left', left: clearL - g - pw, top: star.top - g - ph });
      }

      var best = null;
      for (var i = 0; i < cands.length; i++) {
        var c = cands[i];
        var L = Math.min(Math.max(c.left, limLeft), limRight - pw);
        var T = Math.min(Math.max(c.top, limTop), limBottom - ph);
        if (limRight - limLeft < pw || limBottom - limTop < ph) return hardPlace(el, pw, ph, sb, lb, limLeft, limTop, limRight, limBottom);
        var r = { left: L, right: L + pw, top: T, bottom: T + ph };

        var starOv = overlap(r, star);
        var labOv = overlap(r, label);
        var tier = starOv > 0 ? 2 : (labOv > 0 ? 1 : 0);

        var gapX = Math.max(clearL - r.right, r.left - clearR, 0);
        var gapY = Math.max(label.top - r.bottom, r.top - label.bottom, 0);
        var dist = (gapX > 0 && gapY > 0) ? Math.sqrt(gapX * gapX + gapY * gapY)
                                          : Math.max(gapX, gapY);

        var rank = {
          tier: tier,
          dist: Math.round(dist * 10) / 10,
          side: (c.id === 'right' || c.id === 'left') ? 0 : 1,
          clamp: Math.abs(c.left - L) + Math.abs(c.top - T),
        };
        var better = !best ||
          rank.tier < best.rank.tier ||
          (rank.tier === best.rank.tier && (
            rank.dist < best.rank.dist - 1e-6 ||
            (Math.abs(rank.dist - best.rank.dist) <= 1e-6 && (
              rank.side < best.rank.side ||
              (rank.side === best.rank.side && rank.clamp < best.rank.clamp)
            ))
          ));
        if (better) best = { rank: rank, r: r, id: c.id };
      }

      popup.style.left = (best.r.left - frameBox.left + pw / 2) + 'px';
      popup.style.top = (best.r.top - frameBox.top + ph / 2) + 'px';
      popup.setAttribute('data-side', best.id);
    }

    function hardPlace(el, pw, ph, sb, lb, limLeft, limTop, limRight, limBottom) {
      var frameBox = boxOf(root);
      var T = limBottom - ph;
      popup.style.left = ((limLeft + limRight) / 2 - frameBox.left) + 'px';
      popup.style.top = (T - frameBox.top + ph / 2) + 'px';
      popup.setAttribute('data-side', 'pin');
    }

    function open(el) {
      cancelClose();
      if (restoring) return;
      if (popup.hidden) lastTrigger = el;
      current = el.getAttribute('data-star');
      paint(current);
      place(el);
      popup.setAttribute('aria-label', current + ' record');
    }

    function cancelExit() {
      if (exitTimer) { window.clearTimeout(exitTimer); exitTimer = null; }
    }

    function reveal() {
      cancelExit();
      popup.classList.remove('is-leaving');
      popup.removeAttribute('aria-hidden');
    }

    function dismiss() {
      cancelExit();
      popup.classList.remove('is-leaving');
      popup.removeAttribute('aria-hidden');
      if (reduce) { popup.hidden = true; return; }
      popup.classList.add('is-leaving');
      popup.setAttribute('aria-hidden', 'true');
      exitTimer = window.setTimeout(function () {
        popup.hidden = true;
        popup.classList.remove('is-leaving');
        popup.removeAttribute('aria-hidden');
        exitTimer = null;
      }, EXIT_MS);
    }

    function scheduleClose() {
      cancelClose();
      closeTimer = window.setTimeout(function () {
        current = null;
        paint(null);
        dismiss();
        closeTimer = null;
      }, 260);
    }

    function hoverDismiss() {
      cancelClose();
      current = null;
      paint(null);
      dismiss();
    }

    function mountHover() {
      if (!canHover || !window.CronousHoverIntent) return;
      hoverIntent = window.CronousHoverIntent.mount({
        triggers: stars,
        panel: popup,
        openDelay: function () { return reduce ? 0 : 170; },
        checkMs: 50,
        bleed: 6,
        rectPad: 2,
        closeOnPointerDown: false,
        onOpen: function (trigger) {
          if (suppressHover) { if (hoverIntent) hoverIntent.cancel(); return; }
          hideTip();
          open(trigger);
        },
        onClose: hoverDismiss,
      });
    }

    function restoreFocus() {
      var el = lastTrigger;
      lastTrigger = null;
      if (!el || !el.isConnected || typeof el.focus !== 'function') return;
      restoring = true;
      try { el.focus(); } catch (e) {  }
      restoring = false;
    }

    function closeNow(opts) {
      if (hoverIntent) hoverIntent.cancel();
      cancelClose();
      current = null;
      paint(null);
      dismiss();
      if (opts && opts.restore === false) { lastTrigger = null; return; }
      restoreFocus();
    }

    function wireStars() {
      stars.forEach(function (s) {
        if (canHover) {
          var moveOpen = 0;
          var clearMoveOpen = function () {
            if (moveOpen) { window.clearTimeout(moveOpen); moveOpen = 0; }
          };

          s.addEventListener('pointermove', function () {
            if (suppressHover || current || !hoverIntent || hoverIntent.isActive()) { clearMoveOpen(); return; }
            if (!s.matches(':hover')) return;
            if (moveOpen) return;
            moveOpen = window.setTimeout(function () {
              moveOpen = 0;
              if (!suppressHover && !current && s.matches(':hover') && hoverIntent) hoverIntent.open(s);
            }, 120);
          });
          s.addEventListener('pointerleave', clearMoveOpen);
          s.addEventListener('focus', function () {
            hideTip();
            open(s);
          });
          s.addEventListener('blur', function () {
            clearMoveOpen();
            if (!popup.matches(':hover')) scheduleClose();
          });
        }

        s.addEventListener('click', function (ev) {
          ev.stopPropagation();
          suppressHover = true;
          lastPointerX = ev.clientX;
          lastPointerY = ev.clientY;
          closeNow({ restore: false });
          navigateFromStar(s);
        });

        s.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar') {
            ev.preventDefault();
            closeNow({ restore: false });
            navigateFromStar(s);
            return;
          }
          if (ev.key === 'Escape') { closeNow(); }
          else if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
            ev.preventDefault();
            var i = stars.indexOf(s);
            var next = ev.key === 'ArrowRight'
              ? (i + 1) % stars.length
              : (i - 1 + stars.length) % stars.length;
            stars[next].focus();
          }
        });
      });
    }

    function wirePopup() {
      popup.addEventListener('focusin', cancelClose);
      popup.addEventListener('focusout', function () {
        if (!popup.matches(':hover')) scheduleClose();
      });
      if (closeBtn) closeBtn.addEventListener('click', function () { closeNow(); });
    }

    function wireDismiss() {
      document.addEventListener('pointermove', function (ev) {
        if (!suppressHover) {
          lastPointerX = ev.clientX;
          lastPointerY = ev.clientY;
          return;
        }
        if (Math.abs(ev.clientX - lastPointerX) > 2 || Math.abs(ev.clientY - lastPointerY) > 2) {
          suppressHover = false;
        }
        lastPointerX = ev.clientX;
        lastPointerY = ev.clientY;
      }, true);
      document.addEventListener('pointerdown', function (ev) {
        if (popup.hidden || !ev.target || !ev.target.closest) return;
        if (ev.target.closest('#star-popup') || ev.target.closest('.con-star')) return;
        closeNow({ restore: false });
      }, true);
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && current) closeNow();
      });
      function resetForRoute() {
        suppressHover = true;
        closeNow({ restore: false });
      }
      window.addEventListener('popstate', resetForRoute);
      window.addEventListener('pageshow', function (ev) {
        if (ev.persisted) resetForRoute();
        else closeNow({ restore: false });
      });
      document.addEventListener('cronous:jump', resetForRoute);
      document.addEventListener('cronous:close-star-popup', resetForRoute);
    }

    function wireReposition() {
      window.addEventListener('resize', function () {
        if (!current) return;
        var el = stars.filter(function (s) { return s.getAttribute('data-star') === current; })[0];
        if (el) place(el);
      });
    }

    function wirePan() {
      if (!stageEl) return;
      var dragging = false;
      var drag = null;

      function isStar(node) {
        while (node && node !== stageEl) {
          if (node.getAttribute && node.getAttribute('data-star')) return true;
          node = node.parentNode;
        }
        return false;
      }

      function onDown(ev) {
        if (ev.button !== undefined && ev.button !== 0) return;
        try { stageEl.focus({ preventScroll: true }); } catch (e) { stageEl.focus(); }

        var startedOnStar = isStar(ev.target);
        if (startedOnStar && ev.pointerType !== 'touch') return;

        dragging = true;
        drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: 0, captured: false };
        if (ev.pointerType === 'touch' && stageEl.setPointerCapture) {
          stageEl.setPointerCapture(ev.pointerId);
          drag.captured = true;
        }
        stopCam();
        stageEl.classList.add('is-panning');
      }

      function onMove(ev) {
        if (!dragging || !drag || ev.pointerId !== drag.id) return;
        var dx = ev.clientX - drag.x;
        var dy = ev.clientY - drag.y;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        if (!drag.captured && drag.moved > 6) {
          drag.captured = true;
          try { stageEl.setPointerCapture(ev.pointerId); } catch (e) {}
        }
        if (!drag.captured) return;

        closeNow({ restore: false });
        camMove(-dx, -dy);

        var sv = Math.hypot(dx, dy) * 0.55;
        var sc = sv > MAXV ? MAXV / sv : 1;
        vel.x = -dx * 0.55 * sc;
        vel.y = -dy * 0.55 * sc;
        drag.x = ev.clientX;
        drag.y = ev.clientY;
        layoutStars();
      }

      function onUp(ev) {
        if (!dragging) return;
        var travelled = drag ? drag.moved : 0;
        dragging = false;
        drag = null;
        stageEl.classList.remove('is-panning');

        if (travelled > 6) {
          var swallow = function (e) { e.stopPropagation(); e.preventDefault(); };
          stageEl.addEventListener('click', swallow, { capture: true, once: true });
          window.setTimeout(function () {
            stageEl.removeEventListener('click', swallow, true);
          }, 400);
        }
        if (reduce) { stopCam(); layoutStars(); return; }
        var speed = Math.hypot(vel.x, vel.y);
        if (speed > MAXV) { vel.x = vel.x / speed * MAXV; vel.y = vel.y / speed * MAXV; }
        if (vel.x || vel.y) kickCam(); else layoutStars();
      }

      stageEl.addEventListener('pointerdown', onDown);
      stageEl.addEventListener('pointermove', onMove);
      stageEl.addEventListener('pointerup', onUp);
      stageEl.addEventListener('pointercancel', onUp);

      document.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Home' || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
        var t = ev.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        if (t && t.closest && t.closest('#star-popup, #palette')) return;
        var pp = document.getElementById('star-popup');
        if (pp && !pp.hidden) return;
        ev.preventDefault();
        goHome(false);
      });
    }

    mountHover();
    wireStars();
    wirePopup();
    wireDismiss();
    wireReposition();
    wirePan();
    layoutStars();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(layoutStars);
    window.addEventListener('resize', layoutStars);
    intro();
  }

    return { init: initConstellation };
  }

  function createTimeline() {
  function initTimeline() {
    var root = $('#pq');
    if (!root) return;

    var track = $('#pq-track', root);
    var row = $('#pq-row', root);
    var graph = $('#pq-graph', root);
    var scrub = $('#pq-scrub', root);
    var thumb = $('#pq-thumb', root);
    if (!track || !row) return;

    var panels = $$('.pq-panel', row);
    if (!panels.length) return;

    var index = 0;
    var offset = 0;

    var raf = 0;
    var graphLive = false;
    var graphKey = '';
    var prevCur = -1;

    function maxOffset() {
      var last = panels[panels.length - 1];
      var travel = last.offsetLeft + last.offsetWidth - track.clientWidth;
      return Math.max(0, travel);
    }

    function geomNow() {

      var gh = graph ? graph.clientHeight : track.clientHeight;
      return { w: track.clientWidth, h: gh || track.clientHeight, offset: offset };
    }

    function contentOrigin() {
      return panels.length ? panels[0].offsetLeft : 0;
    }

    function structureKey(geom) {
      var parts = [geom.w, geom.h, panels.length];
      var o0 = contentOrigin();
      panels.forEach(function (p) {
        parts.push(p.offsetLeft - o0, p.offsetWidth, p.dataset.branch || 'main',
                   panelLane(p), p.classList.contains('pq-panel--pruned') ? 1 : 0);
      });
      return parts.join(',');
    }

    function paintGraph() {
      if (!graph) return;
      var geom = geomNow();
      var key = structureKey(geom);

      if (!graphLive || key !== graphKey) {
        renderBranchGraph(graph, panels, index, geom);
        graphKey = key;
        graphLive = true;
        prevCur = index;
      } else {
        var shift = graph.querySelector('.pq-shift');
        if (shift) shift.setAttribute('transform', 'translate(' + (-offset) + ',0)');

        if (prevCur !== index) {
          var prev = graph.querySelector('.pq-node.is-cur');
          if (prev) prev.classList.remove('is-cur');
          var next = graph.querySelector('[data-node="' + index + '"]');
          if (next) next.classList.add('is-cur');
          prevCur = index;
        }
      }
    }

    function cancelFrame() {
      raf = cancelRaf(raf);
    }

    function scheduleGraph() {
      if (raf) return;
      raf = window.requestAnimationFrame(function () {
        raf = 0;
        if (!graphLive && !graph.isConnected) return;
        paintGraph();
      });
    }

    function onTeardown() { cancelFrame(); }

    function apply(px, forceIndex) {
      offset = Math.max(0, Math.min(maxOffset(), px));
      row.style.transform = 'translate3d(' + (-offset) + 'px,0,0)';

      var centre = offset + track.clientWidth * 0.34;
      var nearest = 0;
      var best = Infinity;
      panels.forEach(function (p, i) {
        var d = Math.abs(p.offsetLeft + p.offsetWidth / 2 - centre);
        if (d < best) { best = d; nearest = i; }
      });

      index = (typeof forceIndex === 'number') ? forceIndex : nearest;
      syncState();
      scheduleGraph();
    }

    function syncState() {
      panels.forEach(function (p, i) {
        p.classList.toggle('is-cur', i === index);
        p.classList.toggle('is-near', Math.abs(i - index) === 1);
      });

      if (scrub) {
        scrub.setAttribute('aria-valuenow', String(index));
        scrub.setAttribute('aria-valuetext', panels[index].dataset.pq || '');
      }
      if (thumb) {
        var pct = maxOffset() ? (offset / maxOffset()) * 100 : 0;
        thumb.style.left = pct + '%';
      }
    }

    function goTo(i) {
      i = Math.max(0, Math.min(panels.length - 1, i));
      var p = panels[i];
      var target = p.offsetLeft + p.offsetWidth / 2 - track.clientWidth * 0.34;
      apply(target, i);
    }

    function wireWheel() {
      track.addEventListener('wheel', function (ev) {
        var d = Math.abs(ev.deltaY) > Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX;
        if (!d) return;
        if ((d < 0 && offset <= 1) || (d > 0 && offset >= maxOffset() - 1)) return;
        ev.preventDefault();
        apply(offset + d);
      }, { passive: false });
    }

    function wireDrag() {
      var dragging = false, startX = 0, startOffset = 0, moved = 0;

      track.addEventListener('pointerdown', function (ev) {
        if (ev.target.closest('a,button')) return;
        dragging = true;
        moved = 0;
        startX = ev.clientX;
        startOffset = offset;
        track.classList.add('is-dragging');
        track.setPointerCapture(ev.pointerId);
      });
      track.addEventListener('pointermove', function (ev) {
        if (!dragging) return;
        var dx = ev.clientX - startX;
        moved = Math.max(moved, Math.abs(dx));
        apply(startOffset - dx);
      });
      function endDrag(ev) {
        if (!dragging) return;
        dragging = false;
        track.classList.remove('is-dragging');
        try { track.releasePointerCapture(ev.pointerId); } catch (e) {}
        goTo(index);
      }
      track.addEventListener('pointerup', endDrag);
      track.addEventListener('pointercancel', endDrag);

      panels.forEach(function (p, i) {
        p.addEventListener('click', function () {
          if (moved > 6) return;
          if (i !== index) goTo(i);
        });
      });
    }

    function wireScrub() {
      if (!scrub) return;
      scrub.addEventListener('click', function (ev) {
        var r = scrub.getBoundingClientRect();
        var pct = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
        apply(pct * maxOffset());
      });
      scrub.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowRight') { ev.preventDefault(); goTo(index + 1); }
        else if (ev.key === 'ArrowLeft') { ev.preventDefault(); goTo(index - 1); }
        else if (ev.key === 'Home') { ev.preventDefault(); goTo(0); }
        else if (ev.key === 'End') { ev.preventDefault(); goTo(panels.length - 1); }
      });
    }

    function wireResize() {
      var resizeTimer = null;
      window.addEventListener('resize', function () {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(function () { apply(offset); }, 180);
      }, { passive: true });
    }

    panels.forEach(function (p) { p.setAttribute('tabindex', '-1'); });

    wireWheel();
    wireDrag();
    wireScrub();
    wireResize();

    window.addEventListener('pagehide', onTeardown);

    apply(0, 0);
  }

  function panelLane(p) { return Number(p.dataset.lane || 0); }

  function renderBranchGraph(graph, panels, current, geom) {
    var h = geom.h;
    graph.setAttribute('viewBox', '0 0 ' + geom.w + ' ' + h);
    graph.setAttribute('preserveAspectRatio', 'none');

    var NODE_Q = 6.5, NODE_HALF = 13, NODE_R = 9, PRUNE_MARK = 5;
    var ARC_RUN = 80;

    var LANE_GAP_MAX = 78, LANE_GAP_RATIO = 0.80;
    var WAVELENGTH = 190, SAMPLE_STEP = 8;

    var RANGE_MIN = 380, RANGE_MAX = 1500;
    var RANGE_FIXED = 1150;
    var PEEL_LEN = 190;
    var END_FADE = 240;

    var contentW = 0;
    panels.forEach(function (p) {
      contentW = Math.max(contentW, p.offsetLeft + p.offsetWidth);
    });

    var byBranch = {};
    panels.forEach(function (p) {
      var b = p.dataset.branch || 'main';
      var key = b === 'main' ? 'lane:' + panelLane(p) : b;
      (byBranch[key] = byBranch[key] || []).push(p);
    });

    var threads = Object.keys(byBranch).map(function (b) {
      var group = byBranch[b].slice().sort(function (a, c) {
        return Number(a.dataset.i) - Number(c.dataset.i);
      });
      var lastP = group[group.length - 1];
      return {
        key: b, group: group, lane: panelLane(group[0]),
        pruned: group[0].classList.contains('pq-panel--pruned'),
        contentEnd: lastP.offsetLeft + lastP.offsetWidth
      };
    }).filter(function (t) { return t.lane !== 0; });

    var nowX = contentW;
    (function () {
      var first = panels[0], lastP = panels[panels.length - 1];
      if (!first || !lastP) return;

      var t0 = parseFloat(first.dataset.ty0);
      var t1 = parseFloat(lastP.dataset.ty0);
      if (!isFinite(t0) || !isFinite(t1)) return;
      var x0 = first.offsetLeft, x1 = lastP.offsetLeft;
      if (x1 - x0 < 40) return;
      var perYear = (x1 - x0) / Math.max(0.001, t1 - t0);
      var now = new Date();
      var nowYear = now.getUTCFullYear() + (now - Date.UTC(now.getUTCFullYear(), 0, 1)) /
        (Date.UTC(now.getUTCFullYear() + 1, 0, 1) - Date.UTC(now.getUTCFullYear(), 0, 1));
      var cand = x1 + (nowYear - t1) * perYear;

      nowX = Math.max(x1 + 80, Math.min(cand, x1 + 900));
    })();

    var STAR_X0 = Math.max(20, (panels.length ? panels[0].offsetLeft : 0) * 0.40);

    var seedOf = function (str) {
      var v = 0, i;
      for (i = 0; i < str.length; i++) v = (v * 31 + str.charCodeAt(i)) | 0;
      return Math.abs(v);
    };
    var rangeFor = function (key) {
      var q = seedOf(String(key));

      var frac = ((q % 997) / 997 + ((q >> 10) % 991) / 991) * 0.5;
      return RANGE_MIN + frac * (RANGE_MAX - RANGE_MIN);
    };

    var ARC_HEAD = Math.max(120, LANE_GAP_MAX * 1.9);
    threads.forEach(function (t) {
      t.cardX = t.group[0].offsetLeft;

      t.startX = Math.max(t.cardX - ARC_HEAD, STAR_X0 + 54);
      t.authSide = t.lane < 0 ? -1 : 1;
      t.rangeLen = rangeFor(t.key);
      t.arcRun = ARC_RUN;
      t.laneStart = t.startX + ARC_RUN * 0.66;
      t.spanEnd0 = 0;
    });

    (function () {
      var sorted = threads.slice().sort(function (a, b) { return a.startX - b.startX; });
      threads.forEach(function (t) {
        var climb0 = Math.max(LANE_GAP_MAX * Math.abs(t.lane), 1);
        var want = Math.max(ARC_RUN, climb0 / 0.55);

        want = Math.min(want, ARC_RUN * 3.2);
        var limit = Infinity;
        for (var i = 0; i < sorted.length; i++) {
          if (sorted[i] !== t && sorted[i].startX > t.startX) { limit = sorted[i].startX - 12; break; }
        }
        if (t.startX + want * 0.66 > limit) {
          want = Math.max(ARC_RUN * 0.5, (limit - t.startX) / 0.66);
        }
        t.arcRun = want;
        t.laneStart = t.startX + want * 0.66;
      });
    })();

    var STAR_X0 = Math.max(20, (panels.length ? panels[0].offsetLeft : 0) * 0.40);

    var seedOf = function (str) {
      var v = 0, i;
      for (i = 0; i < str.length; i++) v = (v * 31 + str.charCodeAt(i)) | 0;
      return Math.abs(v);
    };
    var rangeFor = function (key) {
      if (RANGE_FIXED != null) return RANGE_FIXED;
      var q = seedOf(String(key));
      var frac = ((q % 997) / 997 + ((q >> 10) % 991) / 991) * 0.5;
      return RANGE_MIN + frac * (RANGE_MAX - RANGE_MIN);
    };

    var TRUNK_END = nowX;

    threads.forEach(function (t) {
      t.startX = Math.max(t.group[0].offsetLeft - 44, STAR_X0 + 54);
      t.authSide = t.lane < 0 ? -1 : 1;
      t.rangeLen = rangeFor(t.key);
      t.resX1 = t.startX;

      var ls = t.cardX;
      var rightX = t.pruned
        ? Math.max(ls + 40, t.contentEnd - 20)
        : Math.min(TRUNK_END, ls + t.rangeLen) + 0;
      if (!t.pruned) rightX = Math.min(rightX + PEEL_LEN, TRUNK_END);
      t.resX2 = Math.max(Math.min(rightX, TRUNK_END), t.resX1 + 60);
    });

    var SLOTS = [];
    var LANE_PAD = Math.max(18, h * 0.05);

    var arcWindowFor = function (mag) {
      return Math.max(ARC_RUN, (LANE_GAP_MAX * mag) / 0.55) * 0.66;
    };

    var order = threads.slice().sort(function (a, b) { return a.startX - b.startX; });
    var MAX_LANE = Math.max(3, Math.min(6, order.length));
    var NODE_BUDGET = 60000;
    var nodes = 0;
    var best = null;

    var clash = function (placed, side, mag, x1, x2) {
      var i, k, sl, win;
      for (i = 0; i < placed.length; i++) {
        sl = placed[i];
        if (sl.side !== side || sl.mag !== mag) continue;
        if (Math.min(x2, sl.x2) + LANE_PAD > Math.max(x1, sl.x1)) return true;
      }

      win = arcWindowFor(mag);
      for (k = 1; k < mag; k++) {
        for (i = 0; i < placed.length; i++) {
          sl = placed[i];
          if (sl.side !== side || sl.mag !== k) continue;
          if (sl.x2 > x1 - LANE_PAD && sl.x1 < x1 + win) return true;
        }
      }
      return false;
    };

    (function solve(i, placed) {
      if (nodes++ > NODE_BUDGET) return false;
      if (i >= order.length) { best = placed.slice(); return true; }
      var t = order[i], mag, side, pass;

      for (mag = 1; mag <= MAX_LANE; mag++) {
        for (pass = 0; pass < 2; pass++) {
          side = pass === 0 ? t.authSide : -t.authSide;
          if (clash(placed, side, mag, t.resX1, t.resX2)) continue;
          placed.push({ side: side, mag: mag, x1: t.resX1, x2: t.resX2, t: t });
          if (solve(i + 1, placed)) return true;
          placed.pop();
        }
      }
      return false;
    })(0, []);

    var assigned = {};
    (best || []).forEach(function (sl) { assigned[sl.t.key] = sl; });

    threads.forEach(function (t) {
      var sl = assigned[t.key];
      if (!sl) {

        var deep = 0, i;
        for (i = 0; i < SLOTS.length; i++) {
          if (SLOTS[i].side === t.authSide) deep = Math.max(deep, SLOTS[i].mag);
        }
        sl = { side: t.authSide, mag: deep + 1 };
      }
      t.lane = sl.side * sl.mag;
      t.laneMag = sl.mag;
      t.side = sl.side;
      t.arcFrom = t.startX;
      SLOTS.push({ side: sl.side, mag: sl.mag, x1: t.resX1, x2: t.resX2 });
    });

    threads.forEach(function (t) {
      t.laneStart = t.cardX;
      t.arcFrom = t.startX;
      t.arcRun = Math.max(8, (t.cardX - t.startX) / 0.66);
    });

    threads.forEach(function (t) {
      if (t.pruned) {
        t.spanEnd = Math.min(TRUNK_END, Math.max(t.laneStart + 40, t.contentEnd - 20));
      } else {
        t.spanEnd = Math.min(TRUNK_END,
          Math.min(nowX - END_FADE * 0.4, t.laneStart + t.rangeLen) + PEEL_LEN);
      }
    });

    var maxAbs = 0;
    threads.forEach(function (t) { maxAbs = Math.max(maxAbs, Math.abs(t.lane)); });

    var span = Math.max(1, maxAbs * 2);
    var LANE_GAP_MIN = Math.max(13, h * 0.058);
    var gap = Math.min(LANE_GAP_MAX, Math.max(LANE_GAP_MIN, (h * LANE_GAP_RATIO) / span));
    var mid = h / 2;
    var yOf = function (lane) { return mid + lane * gap; };

    var TRUNK_AMP = Math.min(6, h * 0.014);
    var TRUNK_WL = 640;
    var trunkAt = function (x) {
      return mid + Math.sin((x / TRUNK_WL) * Math.PI * 2) * TRUNK_AMP;
    };

    var PAD = panels.length ? panels[0].offsetLeft : 0;
    var starX = Math.max(20, PAD * 0.40);
    var fadeHead = Math.max(starX + 54, PAD * 0.88);

    var waveY = function (x, baseY, amp, phase0) {
      return baseY + Math.sin(phase0 + (x / WAVELENGTH) * Math.PI * 2) * amp;
    };
    var sample = function (x1, x2, fn, step) {
      var d = '', n = Math.max(2, Math.round(Math.abs(x2 - x1) / (step || SAMPLE_STEP)));
      for (var i = 0; i <= n; i++) {
        var x = x1 + ((x2 - x1) * i) / n;
        d += (i === 0 ? 'M ' : ' L ') + x.toFixed(2) + ' ' + fn(x).toFixed(2);
      }
      return d;
    };

    var out = '';
    var trunkD = sample(starX, nowX, trunkAt, 10);
    var headStop = Math.max(0.0001, Math.min(0.5, fadeHead / Math.max(1, nowX)));
    var tailStop = Math.max(headStop + 0.01, 1 - END_FADE / Math.max(1, nowX));

    out += '<defs><linearGradient id="pq-trunk-fade" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="#fff" stop-opacity="0"/>' +
      '<stop offset="' + headStop.toFixed(4) + '" stop-color="#fff" stop-opacity="1"/>' +
      '<stop offset="' + tailStop.toFixed(4) + '" stop-color="#fff" stop-opacity="1"/>' +
      '<stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<mask id="pq-trunk-mask"><rect x="0" y="0" width="' + nowX + '" height="' + h +
      '" fill="url(#pq-trunk-fade)"/></mask></defs>';

    out += '<g mask="url(#pq-trunk-mask)">' +
      '<path d="' + trunkD + '" fill="none" stroke="var(--tl-trunk-glow)" stroke-width="20" opacity="0.26"/>' +
      '<path d="' + trunkD + '" fill="none" stroke="var(--tl-trunk-glow)" stroke-width="9" opacity="0.42"/>' +
      '<path d="' + trunkD + '" fill="none" stroke="var(--tl-trunk)" stroke-width="3.6"/></g>';

    var sy = trunkAt(starX);
    out += '<g opacity="0.95"><circle cx="' + starX.toFixed(2) + '" cy="' + sy.toFixed(2) +
      '" r="11" fill="var(--tl-trunk-halo)" opacity="0.35"/>' +
      '<path d="M ' + starX.toFixed(2) + ' ' + (sy - 9).toFixed(2) +
      ' L ' + (starX + 2.1).toFixed(2) + ' ' + (sy - 2.1).toFixed(2) +
      ' L ' + (starX + 9).toFixed(2) + ' ' + sy.toFixed(2) +
      ' L ' + (starX + 2.1).toFixed(2) + ' ' + (sy + 2.1).toFixed(2) +
      ' L ' + starX.toFixed(2) + ' ' + (sy + 9).toFixed(2) +
      ' L ' + (starX - 2.1).toFixed(2) + ' ' + (sy + 2.1).toFixed(2) +
      ' L ' + (starX - 9).toFixed(2) + ' ' + sy.toFixed(2) +
      ' L ' + (starX - 2.1).toFixed(2) + ' ' + (sy - 2.1).toFixed(2) +
      ' Z" fill="var(--tl-trunk)"/></g>';

    var uid = 0;
    threads.forEach(function (t) {
      var dir = t.lane < 0 ? -1 : 1;
      var stroke = t.pruned ? 'var(--tl-branch-pruned)' : 'var(--tl-branch)';
      var startX = t.arcFrom != null ? t.arcFrom : t.startX;
      var laneStart = t.laneStart;
      var runEnd, peelTo = null, peelY = null;

      if (t.pruned) {
        runEnd = Math.min(TRUNK_END, Math.max(laneStart + 40, t.contentEnd - 20));
      } else {
        runEnd = Math.min(TRUNK_END, Math.min(nowX - END_FADE * 0.4, laneStart + t.rangeLen));
        peelTo = Math.min(TRUNK_END, runEnd + PEEL_LEN);
        peelTo = Math.max(peelTo, runEnd);
      }
      var spanEnd = peelTo || runEnd;

      t.runEnd = runEnd;
      t.peelRunEnd = runEnd;
      t.spanEnd = spanEnd;

      var y = yOf(t.lane);

      if (!t.pruned) peelY = y + dir * Math.min(gap * 0.42, 18);

      var phase0 = -(laneStart / WAVELENGTH) * Math.PI * 2;
      var amp = Math.min(6, gap * 0.20);
      var baseY = trunkAt(startX);
      var joinY = waveY(laneStart, y, amp, phase0);

      out += '<path d="M ' + startX.toFixed(2) + ' ' + baseY.toFixed(2) +
        ' C ' + startX.toFixed(2) + ' ' + (baseY + (y - baseY) * 0.55).toFixed(2) +
        ', ' + (startX + (t.arcRun || ARC_RUN) * 0.34).toFixed(2) + ' ' + y.toFixed(2) +
        ', ' + laneStart.toFixed(2) + ' ' + joinY.toFixed(2) + '" fill="none" stroke="' +
        stroke + '" stroke-width="2.2" stroke-linecap="round"/>';

      var gid = 'pq-tf' + (uid++);
      out += '<defs><linearGradient id="' + gid + '" gradientUnits="userSpaceOnUse" x1="' +
        Math.max(0, spanEnd - END_FADE).toFixed(2) + '" y1="0" x2="' + spanEnd.toFixed(2) +
        '" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="1"/>' +
        '<stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
        '<mask id="' + gid + 'm"><rect x="' + Math.max(0, laneStart - 10).toFixed(2) +
        '" y="0" width="' + (spanEnd - laneStart + 20).toFixed(2) + '" height="' + h +
        '" fill="url(#' + gid + ')"/></mask></defs>';

      var laneFn = function (x) { return waveY(x, y, amp, phase0); };
      out += '<path d="' + sample(laneStart, runEnd, laneFn) + '" fill="none" stroke="' + stroke +
        '" stroke-width="2.2" stroke-linecap="round"' +
        (t.pruned ? ' stroke-dasharray="5 5" opacity="0.8"/>' : ' mask="url(#' + gid + 'm)"/>');

      if (t.pruned) {
        out += '<line x1="' + (runEnd - PRUNE_MARK) + '" y1="' + (y - PRUNE_MARK) +
          '" x2="' + (runEnd + PRUNE_MARK) + '" y2="' + (y + PRUNE_MARK) +
          '" stroke="var(--tl-branch-pruned)" stroke-width="2.4"/>' +
          '<line x1="' + (runEnd - PRUNE_MARK) + '" y1="' + (y + PRUNE_MARK) +
          '" x2="' + (runEnd + PRUNE_MARK) + '" y2="' + (y - PRUNE_MARK) +
          '" stroke="var(--tl-branch-pruned)" stroke-width="2.4"/>';
      } else {
        var peelFn = function (x) {
          var k = Math.min(1, Math.max(0, (x - runEnd) / PEEL_LEN));
          return waveY(x, y, amp, phase0) + (peelY - y) * (k * k * (3 - 2 * k));
        };
        out += '<path d="' + sample(runEnd, peelTo, peelFn) + '" fill="none" stroke="' + stroke +
          '" stroke-width="2.2" stroke-linecap="round" opacity="0.8" mask="url(#' + gid + 'm)"/>';
      }
    });

    panels.forEach(function (p, i) {
      var x = p.offsetLeft;
      var resolved = panelLane(p);
      var owner = null;
      threads.forEach(function (t) {
        if (t.group.indexOf(p) > -1) { resolved = t.lane; owner = t; }
      });

      var y;
      if (resolved === 0) {
        y = trunkAt(x);
      } else if (owner) {
        var oPhase = -(owner.laneStart / WAVELENGTH) * Math.PI * 2;
        var oAmp = Math.min(6, gap * 0.20);
        var oY = yOf(owner.lane);
        if (owner.pruned || x <= owner.peelRunEnd) {
          y = waveY(x, oY, oAmp, oPhase);
        } else {
          var oK = Math.min(1, Math.max(0, (x - owner.peelRunEnd) / PEEL_LEN));
          var oPeelY = oY + (owner.lane < 0 ? -1 : 1) * Math.min(gap * 0.42, 18);
          y = waveY(x, oY, oAmp, oPhase) + (oPeelY - oY) * (oK * oK * (3 - 2 * oK));
        }
      } else {
        y = yOf(resolved);
      }
      var closed = p.classList.contains('pq-panel--pruned');
      var onTrunk = resolved === 0;

      out += '<g class="pq-node' + (i === current ? ' is-cur' : '') + '" data-node="' + i + '">' +
        '<circle cx="' + x.toFixed(2) + '" cy="' + y.toFixed(2) + '" r="' + (NODE_R + 5) +
        '" fill="var(--tl-trunk-halo)" opacity="' + (onTrunk ? 0.5 : 0.28) + '"/>' +
        '<rect x="' + (x - NODE_Q).toFixed(2) + '" y="' + (y - NODE_Q).toFixed(2) +
        '" width="' + NODE_HALF + '" height="' + NODE_HALF + '" transform="rotate(45 ' +
        x.toFixed(2) + ' ' + y.toFixed(2) + ')" fill="' +
        (closed ? 'var(--tl-branch-pruned)' : (onTrunk ? 'var(--tl-trunk)' : 'var(--tl-branch)')) + '"/>' +
        '<circle cx="' + x.toFixed(2) + '" cy="' + y.toFixed(2) + '" r="' + NODE_R +
        '" fill="none" stroke="' + (onTrunk ? 'var(--tl-trunk)' : 'var(--tl-branch)') +
        '" stroke-width="1"/></g>';
    });

    graph.innerHTML = '<g class="pq-shift" transform="translate(' + (-geom.offset) + ',0)">' + out + '</g>';
  }

    return { init: initTimeline };
  }

  function createPalette() {
  function initPalette() {
    var root = $('#palette');
    var input = $('#palette-input');
    var list = $('#palette-list');
    var openBtn = $('#palette-open');
    var dataEl = $('#palette-data');
    if (!root || !input || !list || !dataEl) return;

    var items = [];
    try { items = JSON.parse(dataEl.textContent || '[]'); } catch (e) { items = []; }
    if (!items.length) return;

    var cursor = 0;
    var filtered = items.slice();
    var opener = null;
    var optionId = function (i) { return 'palette-opt-' + i; };

    var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), ' +
                    '[tabindex]:not([tabindex="-1"])';
    function focusables() {
      return $$(FOCUSABLE, root).filter(function (el) {
        return el.offsetParent !== null || el === document.activeElement;
      });
    }

    function render() {
      list.innerHTML = '';
      filtered.forEach(function (it, i) {
        var li = document.createElement('li');
        li.className = 'palette-item' + (i === cursor ? ' is-cur' : '');
        li.id = optionId(i);
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', i === cursor ? 'true' : 'false');
        li.innerHTML = '<span class="palette-label">' + it.label + '</span>' +
                       '<span class="palette-kind">' + it.kind + '</span>';
        li.addEventListener('click', function () { choose(it); });
        list.appendChild(li);
      });
      if (!filtered.length) {
        var empty = document.createElement('li');
        empty.className = 'palette-empty';
        empty.textContent = 'nothing matches';
        list.appendChild(empty);
      }
      syncActiveDescendant();
    }

    function syncActiveDescendant() {
      if (filtered.length) {
        input.setAttribute('aria-activedescendant', optionId(cursor));
        input.setAttribute('aria-expanded', 'true');
      } else {
        input.removeAttribute('aria-activedescendant');
        input.setAttribute('aria-expanded', 'false');
      }
    }

    function moveCursor(next) {
      var prev = cursor;
      cursor = next;
      if (prev === cursor) return;
      var prevEl = document.getElementById(optionId(prev));
      var nextEl = document.getElementById(optionId(cursor));
      if (prevEl) {
        prevEl.classList.remove('is-cur');
        prevEl.setAttribute('aria-selected', 'false');
      }
      if (nextEl) {
        nextEl.classList.add('is-cur');
        nextEl.setAttribute('aria-selected', 'true');
        nextEl.scrollIntoView({ block: 'nearest' });
      }
      syncActiveDescendant();
    }

    function choose(it) {
      close();
      if (it.href && it.href.charAt(0) === '#') {
        var target = document.querySelector(it.href);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          history.replaceState(null, '', it.href);
        }
      } else if (it.href) {
        if (window.cronousWarpHref) window.cronousWarpHref(it.href);
        else window.location.href = it.href;
      }
    }

    function open() {
      if (document.body.classList.contains('dossier-body')) return;
      opener = document.activeElement && document.activeElement !== document.body
        ? document.activeElement : openBtn;
      root.classList.add('is-open');
      input.value = '';
      filtered = items.slice();
      cursor = 0;
      render();
      window.setTimeout(function () { input.focus(); }, 20);
    }

    function close() {
      if (!root.classList.contains('is-open')) return;
      root.classList.remove('is-open');
      input.removeAttribute('aria-activedescendant');
      input.setAttribute('aria-expanded', 'false');
      input.blur();
      var candidates = [opener, openBtn];
      for (var i = 0; i < candidates.length; i++) {
        var c = candidates[i];
        if (!c || !c.isConnected || !c.focus) continue;
        c.focus();
        if (document.activeElement === c) break;
      }
      opener = null;
    }

    function wireFilter() {
      input.addEventListener('input', function () {
        var q = input.value.trim().toLowerCase();
        filtered = !q ? items.slice() : items.filter(function (it) {
          return (it.label + ' ' + it.kind).toLowerCase().indexOf(q) !== -1;
        });
        cursor = 0;
        render();
      });
    }

    function wireKeys() {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          moveCursor(Math.min(filtered.length - 1, cursor + 1));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          moveCursor(Math.max(0, cursor - 1));
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (filtered[cursor]) choose(filtered[cursor]);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          close();
        } else if (e.key === 'Tab') {
          var f = focusables();
          if (!f.length) return;
          var first = f[0];
          var last = f[f.length - 1];
          var active = document.activeElement;
          if (e.shiftKey) {
            if (active === first || !root.contains(active)) {
              e.preventDefault();
              last.focus();
            }
          } else if (active === last || !root.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      });
    }

    function wireOpeners() {
      root.addEventListener('click', function (e) {
        if (e.target === root) close();
      });
      if (openBtn) openBtn.addEventListener('click', open);
      document.addEventListener('keydown', function (e) {
        var meta = e.metaKey || e.ctrlKey;
        if (meta && (e.key === 'k' || e.key === 'K')) {
          e.preventDefault();
          root.classList.contains('is-open') ? close() : open();
        } else if (e.key === 'Escape' && root.classList.contains('is-open')) {
          close();
        }
      });
    }

    wireFilter();
    wireKeys();
    wireOpeners();
  }

    return { init: initPalette };
  }

  function readReturnIntent() {
    var raw;
    try { raw = window.sessionStorage.getItem('cronous:return'); } catch (e) { return false; }
    if (!raw) return false;
    var at = parseInt(raw, 10);
    if (!isFinite(at)) { try { window.sessionStorage.removeItem('cronous:return'); } catch (e) {} return false; }
    return (Date.now() - at) < 8000;
  }

  function readWarpIntent() {
    var raw;
    try { raw = window.sessionStorage.getItem('cronous:page-warp'); } catch (e) { return false; }
    if (!raw) return false;
    if (raw === '1') {

      try { window.sessionStorage.removeItem('cronous:page-warp'); } catch (e) {}
      return false;
    }
    var at = parseInt(raw, 10);
    if (!isFinite(at)) return false;
    return (Date.now() - at) < 15000;
  }

  function consumeReturnIntent() {
    try { window.sessionStorage.removeItem('cronous:return'); } catch (e) {}
  }

  function stampReturnIntent() {
    try { window.sessionStorage.setItem('cronous:return', String(Date.now())); } catch (e) {}
  }

  function initReturnIntentLinks() {
    if (!document.body.classList.contains('dossier-body')) return;
    var links = document.querySelectorAll('a[href$="/#catalogue"], a[href="/#catalogue"]');
    Array.prototype.forEach.call(links, function (a) {
      a.addEventListener('click', function () { stampReturnIntent(); });
    });
  }

  function createSectionSnap() {
    function init() {
      if (document.body.classList.contains('dossier-body')) return;
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
      var sections = $$('main > section');
      if (sections.length < 3) return;
      var scroller = document.scrollingElement || document.documentElement;
      var idle = 0;
      var frame = 0;
      var startY = 0;
      var lastY = 0;
      var tracking = false;
      var guiding = false;
      var savedBehavior = null;
      var GUIDE_MS = 420;

      function maxScroll() {
        return Math.max(0, scroller.scrollHeight - window.innerHeight);
      }

      function points() {
        var vh = window.innerHeight || 1;
        var y = window.scrollY || 0;
        var list = [];
        sections.forEach(function (s) {
          var r = s.getBoundingClientRect();
          var top = r.top + y;
          var margin = parseFloat(window.getComputedStyle(s).scrollMarginTop) || 0;
          list.push(top - margin);

          if (r.height > vh + 120) list.push(top + r.height - vh);
        });
        var foot = document.querySelector('footer');
        if (foot) list.push(foot.getBoundingClientRect().bottom + y - vh);
        list.push(maxScroll());
        list = list.map(function (v) {
          return Math.max(0, Math.min(maxScroll(), Math.round(v)));
        });
        list.sort(function (a, b) { return a - b; });
        var out = [];
        list.forEach(function (v) {
          if (!out.length || v - out[out.length - 1] > 2) out.push(v);
        });
        return out;
      }

      function endGlide() {
        guiding = false;
        lastY = window.scrollY || 0;
        if (savedBehavior !== null) {
          scroller.style.scrollBehavior = savedBehavior;
          savedBehavior = null;
        }
      }

      function glide(target) {
        var start = window.scrollY || 0;
        var delta = Math.round(target - start);
        if (Math.abs(delta) < 2) return;
        guiding = true;
        cancelAnimationFrame(frame);

        if (savedBehavior === null) {
          savedBehavior = scroller.style.scrollBehavior;
          scroller.style.scrollBehavior = 'auto';
        }
        var begun = 0;
        function step(now) {
          if (!begun) begun = now;
          var p = Math.min(1, (now - begun) / GUIDE_MS);
          var e = 1 - Math.pow(1 - p, 3);
          scroller.scrollTop = Math.round(start + delta * e);
          if (p < 1) {
            frame = requestAnimationFrame(step);
          } else {
            endGlide();
          }
        }
        frame = requestAnimationFrame(step);
      }

      function wantsGuide(a, b, list) {
        if (Math.abs(b - a) < 2) return null;
        if (b <= 2 || b >= maxScroll() - 2) return null;
        var vh = window.innerHeight || 1;
        var R = Math.max(140, Math.min(240, vh * 0.22));
        var i;
        if (b > a) {
          var crossed = null;
          for (i = 0; i < list.length; i++) {
            if (list[i] > a + 2 && list[i] <= b + 1) crossed = list[i];
          }
          if (crossed != null) return (b - crossed <= R) ? crossed : null;
          for (i = 0; i < list.length; i++) {
            if (list[i] >= b - 1) return (list[i] - b <= R) ? list[i] : null;
          }
          return null;
        }
        var crossedUp = null;
        for (i = list.length - 1; i >= 0; i--) {
          if (list[i] < a - 2 && list[i] >= b - 1) crossedUp = list[i];
        }
        if (crossedUp != null) return (crossedUp - b <= R) ? crossedUp : null;
        for (i = list.length - 1; i >= 0; i--) {
          if (list[i] <= b + 1) return (b - list[i] <= R) ? list[i] : null;
        }
        return null;
      }

      function settle() {
        if (document.body.classList.contains('dossier-body')) { tracking = false; return; }
        if (reduce || guiding) { tracking = false; return; }
        var pal = document.getElementById('palette');
        if (pal && pal.classList.contains('is-open')) { tracking = false; return; }
        var a = startY;
        var b = window.scrollY || 0;
        tracking = false;
        var target = wantsGuide(a, b, points());
        if (target == null) return;
        glide(target);
      }

      function onScroll() {
        if (document.body.classList.contains('dossier-body')) { tracking = false; return; }
        var y = window.scrollY || 0;
        if (guiding) { lastY = y; return; }
        if (!tracking) { tracking = true; startY = lastY; }
        lastY = y;
        window.clearTimeout(idle);
        idle = window.setTimeout(settle, 180);
      }

      function cancel() {
        if (!guiding) return;
        cancelAnimationFrame(frame);
        endGlide();
        tracking = false;
      }

      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('wheel', cancel, { passive: true });
      window.addEventListener('touchstart', cancel, { passive: true });
      window.addEventListener('pointerdown', cancel, { passive: true });
      window.addEventListener('keydown', cancel);
      document.addEventListener('cronous:jump', function () {
        cancel();
        tracking = false;
        startY = lastY = window.scrollY || 0;
      });
      onReduce(function (on) {
        if (!on) return;
        cancel();
        window.clearTimeout(idle);
      });
    }
    return { init: init };
  }

  function boot() {
    initReturnIntentLinks();
    createPreloader().init();
    createNavReveal().init();
    createClock().init();
    createDisclosure().init();
    createReveals().init();
    createNavState().init();
    createConstellation().init();
    createTimeline().init();
    createPalette().init();
    createSectionSnap().init();
    window.__cronousHomeBooted = !!document.getElementById('top');
  }

  window.cronousBoot = boot;

  function autoBoot() {
    if (!document.getElementById('top')) return;
    boot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoBoot);
  } else {
    autoBoot();
  }
})();

(function initOrbit() {
  var stage = document.getElementById('orbit-stage');
  var camera = document.getElementById('orbit-camera');
  var deck = document.getElementById('orbit-deck');
  var portrait = document.getElementById('orbit-portrait');
  var block = document.getElementById('orbit');
  var trackPath = document.getElementById('orbit-track-path');
  var trackG = document.getElementById('orbit-track-g');
  if (!stage || !camera || !deck) return;

  var panels = [].slice.call(deck.querySelectorAll('.orbit-panel'));
  var n = panels.length;
  if (!n) return;

  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  var probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;';
  stage.appendChild(probe);
  function px(prop, fallback) {
    probe.style.width = 'var(' + prop + ')';
    var v = parseFloat(getComputedStyle(probe).width);
    return isNaN(v) ? fallback : v;
  }

  var TILT = (typeof innerWidth !== 'undefined' && innerWidth < 760) ? 30 : 24;
  var AZ = 40;
  var RADIUS = 520;

  var DRIFT = reduceMotion ? 0 : 0.00109;
  var DRAG_SENS = 0.006;
  var FRICTION = 0.94;
  var MAX_VEL = 0.075;

  var BODY = panels.map(function (_, i) {
    var f = ((i + 1) * 0.61803398875) % 1;
    return {
      phase: i / n * Math.PI * 2,
      phaseJitter: (f - 0.5) * 0.016,
      elev: (f - 0.5) * 5,

      radiusScale: 1,
      bob: (f - 0.5) * 0.02,
      bobRate: 0.9 + f * 0.5
    };
  });

  function project(t, radius) {
    var R = radius || RADIUS;
    var lx = Math.cos(t) * R;
    var lz = Math.sin(t) * R;
    var th = TILT * Math.PI / 180, ph = AZ * Math.PI / 180;

    var y1 = lz * Math.sin(th);
    var z1 = lz * Math.cos(th);

    var x2 = lx * Math.cos(ph) - y1 * Math.sin(ph);
    var y2 = lx * Math.sin(ph) + y1 * Math.cos(ph);
    return { x: x2, y: y2, z: z1 };
  }

  var spin = 0, vel = 0;
  var dragging = false, lastX = 0;
  var PORT_OFF_X = 0;
  var PORT_OFF_Y = 0;

  var AR_FULL = 1800 / 655;
  var PORTRAIT_AR = AR_FULL;
  var PORTRAIT_W = 300;
  var PORTRAIT_H = Math.round(PORTRAIT_W * PORTRAIT_AR);

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function distributePhases() {
    var SAMP = 360;
    var pts = [], i, t, prev = null, total = 0;
    for (i = 0; i <= SAMP; i++) {
      t = (i / SAMP) * Math.PI * 2;
      var p = project(t);
      if (prev) total += Math.hypot(p.x - prev.x, p.y - prev.y);
      pts.push({ t: t, s: total });
      prev = p;
    }
    if (total <= 0) return;

    var goals = [], k;
    for (k = 0; k < n; k++) goals.push(total * (k / n));

    var cursor = 0;
    for (k = 0; k < n; k++) {
      while (cursor < pts.length - 1 && pts[cursor].s < goals[k]) cursor++;
      BODY[k].phase = pts[cursor].t;
    }
  }

  function measure() {
    var stageRect = stage.getBoundingClientRect();

    deck.style.removeProperty('--panel-w');

    var cardCap = Math.max(150, Math.min(Math.round(innerWidth * 0.155), 300));
    var cardW = panels[0] ? Math.min(panels[0].offsetWidth, cardCap) : 236;
    if (panels[0] && panels[0].offsetWidth > cardCap) {
      deck.style.setProperty('--panel-w', cardW + 'px');
    }
    var maxCardH = 0, i;
    for (i = 0; i < n; i++) {
      maxCardH = Math.max(maxCardH, panels[i].firstElementChild.offsetHeight);
    }

    var th = TILT * Math.PI / 180, ph = AZ * Math.PI / 180;
    var P = 1500;

    var minR = (n * cardW) / (2 * Math.PI) * 1.55;

    var hFactor = Math.abs(Math.cos(ph)) + Math.abs(Math.sin(ph) * Math.sin(th));

    var blockRect = block ? block.getBoundingClientRect() : stageRect;
    var centreX = blockRect.left + blockRect.width / 2;
    var roomL = centreX;
    var roomR = innerWidth - centreX;
    var halfRoom = Math.max(110, Math.min(roomL, roomR) - 10);
    var widthCap = (halfRoom - cardW / 2 - 8) / hFactor;

    var vFactor = Math.sqrt(Math.sin(ph) * Math.sin(ph) +
                            Math.cos(ph) * Math.cos(ph) * Math.sin(th) * Math.sin(th));

    var vBudget = Math.round(innerHeight * 0.86);

    function heightCapFor(r) {
      var gain = 1 + (r / P) * 0.25;
      return (vBudget / 2 - maxCardH * 0.5 * gain) / vFactor;
    }

    var desired = px('--orbit-rx', 520);
    RADIUS = Math.min(desired, widthCap, heightCapFor(desired));
    if (window.__orbitDebug) {
      window.__orbitDebug = {desired: Math.round(desired), widthCap: Math.round(widthCap),
        heightCap: Math.round(heightCapFor(desired)), RADIUS: Math.round(RADIUS),
        halfRoom: Math.round(halfRoom), cardW: Math.round(cardW),
        hFactor: +hFactor.toFixed(3), vFactor: +vFactor.toFixed(3),
        maxCardH: Math.round(maxCardH), minR: Math.round(minR)};
    }

    var clearX = PORTRAIT_W * 0.5 + cardW * 0.42;

    if (RADIUS < minR) {
      var room = Math.min(widthCap, heightCapFor(minR));
      if (room > 130) {
        var shrink = room / minR;
        var newW = Math.max(116, Math.round(cardW * shrink));
        deck.style.setProperty('--panel-w', newW + 'px');
        cardW = newW;
        widthCap = (halfRoom - cardW / 2 - 8) / hFactor;
        RADIUS = Math.min(desired, widthCap, heightCapFor(widthCap));
      }
    }

    var ringHalfX = RADIUS * hFactor;
    if (ringHalfX < clearX) {
      RADIUS = Math.min(widthCap, clearX / hFactor);
      ringHalfX = RADIUS * hFactor;
    }

    if (RADIUS > widthCap) RADIUS = widthCap;
    if (RADIUS < 95) RADIUS = 95;

    if (block) block.style.height = Math.round(vBudget) + 'px';
    if (deck) deck.style.transform = '';

    drawTrack();
    fitRing();
  }

  function fitRing() {
    if (!block || !deck) return;

    deck.style.transform = '';
    var deckOrigin = deck.getBoundingClientRect();
    var originX = deckOrigin.left, originY = deckOrigin.top;

    function setDeckAt(cx, cy) {
      deck.style.transform =
        'translate(' + (cx - originX).toFixed(1) + 'px,' +
        (cy - originY).toFixed(1) + 'px) scale(' + fit.toFixed(4) + ')';
    }

    deck.style.transform = '';

    var spinSaved = spin;
    var i, s, minT, maxB, minL, maxR2;

    function sweep() {
      minT = Infinity; maxB = -Infinity; minL = Infinity; maxR2 = -Infinity;
      for (s = 0; s < 10; s++) {
        spin = spinSaved + (s / 10) * Math.PI * 2;
        place(performance.now());
        for (i = 0; i < n; i++) {
          var r = panels[i].getBoundingClientRect();
          if (r.top < minT) minT = r.top;
          if (r.bottom > maxB) maxB = r.bottom;
          if (r.left < minL) minL = r.left;
          if (r.right > maxR2) maxR2 = r.right;
        }
      }
      spin = spinSaved;
    }

    var blockH = Math.max(400, Math.round(innerHeight * 0.74));
    block.style.height = Math.round(blockH) + 'px';

    sweep();

    var ringH = maxB - minT;
    var ringW = maxR2 - minL;

    var availH = Math.max(240, Math.round(innerHeight * 0.74) - 20);
    var availW = innerWidth - 28;
    var fit = 1;
    if (ringH > availH) fit = Math.min(fit, availH / ringH);
    if (ringW > availW) fit = Math.min(fit, availW / ringW);
    fit = Math.max(0.35, fit * 0.99);

    var bx0 = block.getBoundingClientRect();
    var cy0 = bx0.top + bx0.height / 2;
    var cx0 = bx0.left + bx0.width / 2;

    var tx = cx0 - originX;
    var ty = cy0 - originY;
    setDeckAt(cx0, cy0);

    var arcPerCardProj = (2 * Math.PI * RADIUS / n) * Math.min(1, RADIUS / Math.max(1, RADIUS));
    arcPerCardProj = (2 * Math.PI * RADIUS / n) * 0.72;
    var maxDiag = arcPerCardProj * 0.80;
    var cardAspect = 1.34;
    var wFromArc = maxDiag / Math.sqrt(1 + (1 / (cardAspect * cardAspect)));

    var viewportCap = Math.round(innerWidth * 0.185);
    var stageCap = Math.round(block.getBoundingClientRect().width * 0.215);
    var hardCap = Math.max(132, Math.min(viewportCap, stageCap, 268));
    var targetOnScreen = Math.max(120, Math.min(hardCap, wFromArc));
    var cssW = Math.round(targetOnScreen / fit);
    var curCssW = panels[0] ? parseFloat(getComputedStyle(panels[0]).width) : 236;
    if (Math.abs(cssW - curCssW) > 3) {
      deck.style.setProperty('--panel-w', cssW + 'px');
      drawTrack();
      sweep();
      var ringH2 = maxB - minT, ringW2 = maxR2 - minL;
      var fit2 = 1;
      var availH2 = blockH - 58, availW2 = innerWidth - 28;
      if (ringH2 > availH2) fit2 = Math.min(fit2, availH2 / ringH2);
      if (ringW2 > availW2) fit2 = Math.min(fit2, availW2 / ringW2);
      fit = Math.max(0.35, Math.min(fit, fit2) * 0.99);
      var bx1 = block.getBoundingClientRect();
      var cy1 = bx1.top + bx1.height / 2, cx1 = bx1.left + bx1.width / 2;
      tx = cx1 - originX;
      ty = cy1 - originY;
      setDeckAt(cx1, cy1);
    }

    (function clampCardWidth() {
      if (!panels.length) return;

      place(performance.now());
      var widest = 0;
      for (var ci = 0; ci < panels.length; ci++) {
        var rr = panels[ci].getBoundingClientRect().width;
        if (rr > widest) widest = rr;
      }
      var ceiling = Math.max(150, Math.min(Math.round(innerWidth * 0.155), 300));
      if (widest > ceiling + 2) {
        var curW = parseFloat(getComputedStyle(panels[0]).width) || cssW;
        var nextW = Math.max(120, Math.round(curW * (ceiling / widest)));
        deck.style.setProperty('--panel-w', nextW + 'px');
        drawTrack();
        sweep();
        place(performance.now());
      }
    })();

    sweep();
    var finalRingH = maxB - minT;

    var viewBudget = Math.round(innerHeight - 168);
    var ringNeedH = Math.round(Math.min(innerHeight * 0.74, finalRingH + 92));
    var finalBlockH = Math.round(Math.min(Math.max(ringNeedH, 420), Math.max(420, viewBudget)));
    block.style.height = finalBlockH + 'px';

    (function publishClipBox() {
      var figRect = portrait ? portrait.getBoundingClientRect() : null;
      var figTop = figRect ? figRect.top : minT;
      var figBot = figRect ? figRect.bottom : maxB;
      var top = Math.min(minT, figTop);
      var bot = Math.max(maxB, figBot);
      var pad = 18;
      var h = Math.round((bot - top) + pad * 2);
      var cap = Math.round(innerHeight * 0.98);
      if (h > cap) h = cap;
      block.style.setProperty('--orbit-clip-h', Math.max(320, h) + 'px');
    })();

    var ringSpan = maxB - minT;
    var roomBelow = innerHeight * 0.86;
    var neededBelow = ringSpan + 24;
    if (neededBelow > roomBelow && neededBelow > 0) {
      var kShrink = roomBelow / neededBelow;
      var newH = Math.round(Math.min(innerHeight * 0.86, ringSpan * kShrink + 92));
      block.style.height = Math.max(400, newH) + 'px';
      sweep();
      var bxAdjust = block.getBoundingClientRect();
      var cyA = bxAdjust.top + bxAdjust.height / 2;
      var cxA = bxAdjust.left + bxAdjust.width / 2;
      tx = cxA - originX;
      ty = cyA - originY;
      setDeckAt(cxA, cyA);
    }

    var bx3 = block.getBoundingClientRect();
    var cy3 = bx3.top + bx3.height / 2;
    var cx3 = bx3.left + bx3.width / 2;
    tx = cx3 - originX;
    ty = cy3 - originY;
    setDeckAt(cx3, cy3);

    if (trackG) {

      trackG.setAttribute('transform',
        'translate(' + tx.toFixed(2) + ',' + ty.toFixed(2) + ') scale(' + fit.toFixed(5) + ')');
    }

    var heroEl = block.closest('section') || block;
    var heroNow = heroEl.getBoundingClientRect();

    var wantOnScreen = Math.round(Math.min(heroNow.height * 0.85,
                                           innerHeight * 0.88));

    var blockCap = Math.max(240, block.getBoundingClientRect().height - 56);
    var bodyTargetH = Math.min(wantOnScreen, blockCap);
    var bodyDeckH = bodyTargetH / fit;

    PORTRAIT_H = Math.round(bodyDeckH);
    PORTRAIT_W = Math.round(PORTRAIT_H / PORTRAIT_AR);
    if (portrait) {

      portrait.style.setProperty('--portrait-w', PORTRAIT_W + 'px');
    }

    PORT_OFF_X = 0;
    PORT_OFF_Y = 0;

    if (portrait) {
      place(performance.now());
      var blkM = block.getBoundingClientRect();
      var figM = portrait.getBoundingClientRect();
      if (figM.height > 0) {
        var wantTop = blkM.top + Math.max(4, (blkM.height - figM.height) / 2);
        var corr = wantTop - figM.top;

        var roomUp = figM.top - blkM.top - 4;
        if (corr < -roomUp) corr = -Math.max(0, roomUp);
        PORT_OFF_Y = corr;
      }
    }

    distributePhases();
    place(performance.now());
  }

  var trackEcho = document.getElementById('orbit-track-echo');

  function drawTrack() {
    if (!trackPath) return;

    var P = 1100;
    var d = '';
    for (var i2 = 0; i2 <= 180; i2++) {
      var q = project(i2 / 180 * Math.PI * 2);
      var k = P / Math.max(1, P - q.z);
      d += (i2 ? 'L' : 'M') + (q.x * k).toFixed(1) + ',' + (q.y * k).toFixed(1);
    }
    d += 'Z';
    trackPath.setAttribute('d', d);

    if (trackEcho) trackEcho.setAttribute('d', d);
  }

  measure();

  var resizeTimer;
  addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { measure(); place(performance.now()); }, 150);
  });

  stage.addEventListener('pointerdown', function (e) {
    dragging = true; lastX = e.clientX; vel = 0;
    stage.classList.add('is-dragging');
    if (stage.setPointerCapture) stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var step = (e.clientX - lastX) * DRAG_SENS;
    lastX = e.clientX;
    spin += step;
    vel = clamp(step, -MAX_VEL, MAX_VEL);
  });
  function release() {
    if (!dragging) return;
    dragging = false;
    stage.classList.remove('is-dragging');
  }
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);

  stage.addEventListener('wheel', function (e) {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      e.preventDefault();
      vel = clamp(vel + e.deltaX * 0.0005, -MAX_VEL, MAX_VEL);
    }
  }, { passive: false });

  stage.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') { spin -= 0.2; e.preventDefault(); }
    else if (e.key === 'ArrowRight') { spin += 0.2; e.preventDefault(); }
  });

  function place(now) {
    for (var i = 0; i < n; i++) {
      var b = BODY[i];
      var t = spin + b.phase + b.phaseJitter;
      var p = project(t, RADIUS * b.radiusScale);

      var depth = (p.z / RADIUS + 1) / 2;

      var bobY = 0;

      var el = panels[i];

      var norm = p.x / RADIUS;
      var yaw = norm * 6.5 * (0.55 + depth * 0.45);
      var pitch = (1 - depth) * -3.2;
      el.style.transform =
        'translate3d(' + p.x.toFixed(1) + 'px,' + (p.y + b.elev + bobY).toFixed(1) + 'px,' + p.z.toFixed(1) + 'px) ' +
        'rotateY(' + yaw.toFixed(2) + 'deg) rotateX(' + pitch.toFixed(2) + 'deg) ' +
        'translate(-50%,-50%)';
      el.style.zIndex = String(Math.round(depth * 1000));
      el.style.opacity = (0.8 + depth * 0.2).toFixed(3);

      var behind = p.z < 0 ? Math.min(1, -p.z / (RADIUS * 0.55)) : 0;
      if (behind > 0.02) {
        var base = 0.8 + depth * 0.2;
        el.style.opacity = Math.max(0.42, base * (0.78 - behind * 0.28)).toFixed(3);
        el.style.filter = behind > 0.35 ? 'blur(' + (behind * 1.1).toFixed(2) + 'px)' : '';
      } else {
        el.style.filter = '';
      }
    }

    if (portrait) {

      portrait.style.transform =
        'translate3d(' + PORT_OFF_X.toFixed(1) + 'px,' +
        PORT_OFF_Y.toFixed(2) + 'px,0) ' +
        'translate(-50%,-50%) translateZ(0)';
    }
  }

  place(performance.now());

  var onScreen = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      es.forEach(function (en) { onScreen = en.isIntersecting; });
    }, { threshold: 0 }).observe(stage);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!onScreen) return;
    if (!dragging) {
      spin += DRIFT + vel;
      vel *= FRICTION;
      if (Math.abs(vel) < 0.00006) vel = 0;
    }

    camera.style.transform = '';
    place(now || performance.now());
  }

  requestAnimationFrame(frame);
})();
