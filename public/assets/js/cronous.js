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

    var count = $('#loader-count');
    var state = $('#loader-state');
    var done = false;

    var navType = 'navigate';
    try {
      var navEntry = performance.getEntriesByType('navigation')[0];
      if (navEntry && navEntry.type) navType = navEntry.type;
    } catch (e) {}

    var RETURNING = readReturnIntent();
    var REPLAY = (navType === 'back_forward');

    if (RETURNING || REPLAY) {
      if (RETURNING) consumeReturnIntent();

      el.classList.add('is-done');
      el.setAttribute('aria-hidden', 'true');
      document.body.classList.add('is-revealed');
      document.documentElement.classList.add('booted');
      document.documentElement.style.overflow = '';

      var jump = function () {
        var h = window.location.hash;
        var t = null;
        if (h && h.length > 1) { try { t = document.querySelector(h); } catch (e) { t = null; } }
        var prev = document.documentElement.style.scrollBehavior;
        document.documentElement.style.scrollBehavior = 'auto';
        if (t) t.scrollIntoView({ block: 'start' });
        document.documentElement.style.scrollBehavior = prev;
        nudgeScroll();
      };

      if (RETURNING) {
        jump();
        window.setTimeout(jump, 120);
      } else if (window.location.hash && window.location.hash.length > 1) {
        jump();
      } else {
        nudgeScroll();
      }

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

    function reveal() {
      if (done) return;
      done = true;
      el.classList.add('is-done');
      document.body.classList.add('is-revealed');
      document.documentElement.classList.add('booted');
      document.documentElement.style.overflow = '';
      document.documentElement.classList.remove('boot-locked');

      document.removeEventListener('keydown', onKey);
      el.removeAttribute('role');
      el.removeAttribute('aria-valuenow');
      if (state) state.textContent = '376 · assembled';

      var hash = window.location.hash;
      if (hash && hash.length > 1) {
        var target = null;
        try { target = document.querySelector(hash); } catch (e) { target = null; }
        if (target) {
          var prevBehavior = document.documentElement.style.scrollBehavior;
          document.documentElement.style.scrollBehavior = 'auto';
          target.scrollIntoView({ block: 'start' });
          document.documentElement.style.scrollBehavior = prevBehavior;
          nudgeScroll();
        }
      } else {
        window.scrollTo(0, 0);
      }
    }

    function onKey() { reveal(); }

    el.addEventListener('click', reveal);
    var skip = $('#loader-skip');
    if (skip) {
      skip.addEventListener('click', function (e) { e.stopPropagation(); reveal(); });
      skip.focus({ preventScroll: true });
    }

    var heroItems = document.querySelectorAll('.hero-inner > *');
    Array.prototype.forEach.call(heroItems, function (node, i) {
      node.style.setProperty('--i', String(i));
    });

    if (reduce) {
      if (count) count.textContent = '360';
      window.setTimeout(reveal, 200);
      return;
    }

    document.addEventListener('keydown', onKey);

    var total = 360;
    var announced = false;

    function step() {
      if (done) return;
      var p = (typeof window.__cronousAssemble === 'number') ? window.__cronousAssemble : 0;
      var n = Math.round(p * total);
      if (count) count.textContent = String(n);
      if (!announced && p >= 0.999) {
        announced = true;
        if (state) state.textContent = '376 · assembled';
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




  function createHeroTilt() {
  function initHeroTilt() {
    var stage = document.querySelector('.hero-grid > .chrono-stage');
    if (!stage) return;

    var fine = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
    var TILT_MAX = 2.4;
    var PULL = 6;

    var raf = 0, tx = 0, ty = 0, queued = false;

    var active = !!(fine && fine.matches) && !reduce;

    function sync() {
      active = !!(fine && fine.matches) && !reduce;
      if (!active) reset();
    }

    if (fine) {
      if (fine.addEventListener) fine.addEventListener('change', sync);
      else if (fine.addListener) fine.addListener(sync);
    }
    onReduce(sync);

    function reset() {
      raf = cancelRaf(raf);
      queued = false;
      tx = ty = 0;
      stage.style.transform = '';
    }

    function write() {
      raf = 0;
      if (!queued) return;
      queued = false;
      stage.style.transform =
        'perspective(900px) rotateX(' + ty.toFixed(3) + 'deg) rotateY(' +
        tx.toFixed(3) + 'deg) translate3d(' +
        (tx * (PULL / TILT_MAX)).toFixed(2) + 'px,' +
        (ty * (PULL / TILT_MAX)).toFixed(2) + 'px, 0)';
    }

    stage.addEventListener('pointermove', function (ev) {
      if (!active || ev.pointerType !== 'mouse') return;
      var r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var nx = (ev.clientX - r.left) / r.width  - 0.5;
      var ny = (ev.clientY - r.top)  / r.height - 0.5;
      tx = -nx * 2 * TILT_MAX;
      ty =  ny * 2 * TILT_MAX;
      queued = true;
      if (!raf) raf = window.requestAnimationFrame(write);
    }, { passive: true });

    stage.addEventListener('pointerleave', reset);
    window.addEventListener('scroll', reset, { passive: true });
    window.addEventListener('resize', reset, { passive: true });
  }

    return { init: initHeroTilt };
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
      var threshold = heroEl.offsetHeight * 0.55;
      var past = window.scrollY > threshold;
      if (past && !shown) {
        shown = true;
        rail.classList.add('is-shown');
      } else if (!past && shown) {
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

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          var siblings = Array.prototype.slice.call(e.target.parentElement.children);
          var i = Math.min(siblings.indexOf(e.target), 6);
          e.target.style.setProperty('--d', i * 60 + 'ms');
          e.target.classList.add('is-in');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -8% 0px' });

    els.forEach(function (el) { io.observe(el); });

    var skillCols = $$('.skill-col');
    if (skillCols.length) {
      if (reduce || !('IntersectionObserver' in window)) {
        skillCols.forEach(function (el) { el.classList.add('is-in'); });
      } else {
        var sio = new IntersectionObserver(function (entries) {
          entries.forEach(function (e) {
            if (!e.isIntersecting) return;
            e.target.classList.add('is-in');
            sio.unobserve(e.target);
          });
        }, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
        skillCols.forEach(function (el) { sio.observe(el); });
      }
    }

    window.setTimeout(function () {
      els.forEach(function (el) { el.classList.add('is-in'); });
      skillCols.forEach(function (el) { el.classList.add('is-in'); });
    }, 1600);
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

    function measure() {
      ticking = false;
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

      if (typeof syncStationTone === 'function') syncStationTone();

      if (chosen === current) return;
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
      a.addEventListener('click', function () {
        var href = a.getAttribute('data-nav') || '';
        var at = href.indexOf('#');
        if (at >= 0) setActive(href.slice(at + 1));

        var n = 0;
        var iv = window.setInterval(function () {
          schedule();
          if (++n > 30) { window.clearInterval(iv); schedule(); }
        }, 40);
      });
    });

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

    var previewId = '';

    function paintNeedle(id) {
      if (!pointerEl) return;
      var ang = stationAngle(id);
      if (ang === null) return;
      pointerEl.style.setProperty('--needle-angle', ang.toFixed(2) + 'deg');
    }

    function relLum(c) {
      function ch(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
      return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2]);
    }

    var VELLUM_BAND = 88;

    function vellumExtent() {
      var el = document.getElementById('journey');
      if (!el) return null;
      var r = el.getBoundingClientRect();
      return { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY };
    }

    var _bandsPainted = null;
    var _stops = null;
    function gradientBandsPainted() {
      if (_bandsPainted !== null) return _bandsPainted;
      var j = document.getElementById('journey');
      if (!j) return (_bandsPainted = false);
      var after = getComputedStyle(j, '::after');
      _bandsPainted = after.display !== 'none' && after.height !== '0px' && after.backgroundImage !== 'none';
      return _bandsPainted;
    }

    function groundLumAt(x, y) {
      var stack = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [document.elementFromPoint(x, y)];
      var journey = document.getElementById('journey');
      if (journey) {
        var r = journey.getBoundingClientRect();
        if (x >= r.left && x <= r.right) {
          if (y >= r.top && y <= r.bottom) return LUM_PAPER;
          var d = y > r.bottom ? (y - r.bottom) : (r.top - y);
          if (d < VELLUM_BAND) {
            if (!gradientBandsPainted()) return LUM_MIDNIGHT;
            var a = bandAlphaAt(d / VELLUM_BAND);
            return lumMix(a);
          }
        }
      }
      var lum = null;
      for (var i = 0; i < stack.length; i++) {
        var el = stack[i];
        if (!el || el.closest('#meridian')) continue;
        var bg = getComputedStyle(el).backgroundColor;
        var m = bg && bg.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
        if (m) {
          var alpha = m[4] === undefined ? 1 : parseFloat(m[4]);
          if (alpha > 0.35) { lum = relLum([+m[1], +m[2], +m[3]]); break; }
        }
      }
      return lum === null ? LUM_MIDNIGHT : lum;
    }

    var _stops = null;
    function bandStops() {
      if (_stops) return _stops;
      var j = document.getElementById('journey');
      if (!j) return (_stops = null);
      var img = getComputedStyle(j, '::after').backgroundImage || '';
      var re = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s\/]+([\d.]+))?\s*\)\s*([\d.]+)%/g;
      var out = [], m;
      while ((m = re.exec(img))) {
        out.push({ a: m[4] === undefined ? 1 : parseFloat(m[4]), p: parseFloat(m[5]) / 100 });
      }
      if (out.length < 2) return (_stops = null);
      out.sort(function (x, y) { return x.p - y.p; });
      _stops = out;
      return _stops;
    }

    function bandAlphaAt(t) {
      var stops = bandStops();
      if (!stops) return 0.78 * (1 - t);
      var p = 1 - Math.max(0, Math.min(1, t));
      for (var i = 0; i < stops.length - 1; i++) {
        if (p >= stops[i].p && p <= stops[i + 1].p) {
          var span = stops[i + 1].p - stops[i].p;
          var k = span === 0 ? 0 : (p - stops[i].p) / span;
          return stops[i].a + (stops[i + 1].a - stops[i].a) * k;
        }
      }
      return p <= stops[0].p ? stops[0].a : stops[stops.length - 1].a;
    }

    var LUM_PAPER = 0.7959;
    var LUM_MIDNIGHT = 0.0034;
    var PAPER_RGB = [239, 230, 210];
    var MIDNIGHT_RGB = [7, 10, 18];
    function lumMix(alpha) {
      var r = PAPER_RGB[0] * alpha + MIDNIGHT_RGB[0] * (1 - alpha);
      var g = PAPER_RGB[1] * alpha + MIDNIGHT_RGB[1] * (1 - alpha);
      var b = PAPER_RGB[2] * alpha + MIDNIGHT_RGB[2] * (1 - alpha);
      return relLum([r, g, b]);
    }

    function toneFor(el, extent) {
      if (!extent) return 'dark';
      var r = el.getBoundingClientRect();
      var cy = r.top + r.height / 2;
      var cx = r.left + r.width / 2;
      var L = groundLumAt(cx, cy);
      return L > 0.179167 ? 'light' : 'dark';
    }

    function syncStationTone() {
      var nodes = $$('.meridian.radial .radial-node');
      if (!nodes.length) return;
      _bandsPainted = null;
      var extent = vellumExtent();
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].setAttribute('data-tone', toneFor(nodes[i], extent));
      }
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
      previewId = id || '';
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



var GUTTER = 10;
var SHEET_GAP = 14;

function createCelestialField() {
  var CLUSTER_HALF = 220;
  var CLUSTER_W = CLUSTER_HALF * 2;
  var EDGE_PAD = 44;

  var CHUNK = 512;
  var PER_CHUNK = 0;
  var HOME_THRESHOLD = 420;

  function hash2(ix, iy, salt) {
    var h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
    h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function chunkStars(ix, iy) {
    var out = [];
    for (var i = 0; i < PER_CHUNK; i++) {
      var a = hash2(ix, iy, i * 7 + 1);
      var b = hash2(ix, iy, i * 7 + 2);
      var c = hash2(ix, iy, i * 7 + 3);
      var d = hash2(ix, iy, i * 7 + 4);
      out.push({
        x: ix * CHUNK + a * CHUNK,
        y: iy * CHUNK + b * CHUNK,
        tier: c < 0.6 ? 0 : c < 0.9 ? 1 : 2,
        r: c < 0.6 ? (0.32 + d * 0.40) : c < 0.9 ? (0.65 + d * 0.65) : (1.05 + d * 0.85),
        alpha: c < 0.6 ? (0.14 + d * 0.26) : c < 0.9 ? (0.26 + d * 0.36) : (0.50 + d * 0.34),
        brass: d > 0.9
      });
    }
    return out;
  }

  function initCelestialField() {
    var root = $('#constellation');
    if (!root) return;
    var stage = $('.constellation-stage', root);
    var sky = $('.con-sky', root);
    var cluster = $('.con-cluster', root);
    if (!stage || !cluster) return;

    var ctx = sky && sky.getContext ? sky.getContext('2d') : null;

    var cam = { ix: 0, iy: 0, ox: 0, oy: 0 };
    var vel = { x: 0, y: 0 };
    var zoom = 1;
    var extentX = CLUSTER_W / 2;
    var extentY = CLUSTER_HALF;
    function measureExtent() {
      var mx = CLUSTER_W / 2, my = CLUSTER_HALF;
      for (var i = 0; i < stars.length; i++) {
        var wx = Math.abs(parseFloat(stars[i].getAttribute('data-wx')) || 0);
        var wy = Math.abs(parseFloat(stars[i].getAttribute('data-wy')) || 0);
        var lab = stars[i].querySelector('.con-name');
        var lw = lab ? lab.offsetWidth : 0;
        var lh = lab ? lab.offsetHeight : 0;
        mx = Math.max(mx, wx + lw / 2 + 10);
        my = Math.max(my, wy + lh + 34);
      }
      extentX = mx; extentY = my;
    }
    function fitScale(w, h) {
      var needX = extentX * 2 + 2 * EDGE_PAD;
      var needY = extentY * 2 + 2 * EDGE_PAD;
      var sx = w >= needX ? 1 : w / needX;
      var sy = (h && h >= needY) ? 1 : (h ? h / needY : 1);
      return Math.min(1, Math.min(sx, sy));
    }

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
    var target = null;
    var reduced = reduce;
    var raf = 0;
    var engaged = false;
    var dragging = false;
    var drag = null;

    var MAXV = 1.7;

    var homeBtn = $('#con-home', root);

    function absX() { return cam.ix * CHUNK + cam.ox; }
    function absY() { return cam.iy * CHUNK + cam.oy; }

    var TOUCH_CAP = 260;
    var boundTouch = false;

    function clampTouch() {
      if (!boundTouch) return;
      var cx0 = cam.ix * CHUNK + cam.ox;
      var cy0 = cam.iy * CHUNK + cam.oy;
      var d = Math.hypot(cx0, cy0);
      if (d <= TOUCH_CAP) return;
      var f = TOUCH_CAP / d;
      var nx = cx0 * f, ny = cy0 * f;
      cam.ix = 0; cam.iy = 0; cam.ox = nx; cam.oy = ny;
    }

    function moveBy(dx, dy) {
      cam.ox += dx; cam.oy += dy;
      while (cam.ox >= CHUNK) { cam.ox -= CHUNK; cam.ix++; }
      while (cam.ox < 0)      { cam.ox += CHUNK; cam.ix--; }
      while (cam.oy >= CHUNK) { cam.oy -= CHUNK; cam.iy++; }
      while (cam.oy < 0)      { cam.oy += CHUNK; cam.iy--; }
      clampTouch();
    }

    function sizeSky() {
      if (!sky || !ctx) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = stage.clientWidth, h = stage.clientHeight;
      sky.width = Math.round(w * dpr) || 1;
      sky.height = Math.round(h * dpr) || 1;
      sky.style.width = w + 'px';
      sky.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    var stars = $$('.con-star', cluster);
    var lines = $$('.con-line', root);

    function render() {
      var w = stage.clientWidth, h = stage.clientHeight;
      var cx = absX(), cy = absY();
      var ox = w / 2, oy = h / 2;
      zoom = fitScale(w, h);

      if (ctx) {
        ctx.clearRect(0, 0, w, h);
        var halfW = ox / zoom, halfH = oy / zoom;
        var left = cx - halfW, top = cy - halfH, right = cx + halfW, bottom = cy + halfH;
        var gx0 = Math.floor(left / CHUNK), gx1 = Math.floor(right / CHUNK);
        var gy0 = Math.floor(top / CHUNK), gy1 = Math.floor(bottom / CHUNK);
        for (var gy = gy0; gy <= gy1; gy++) {
          for (var gx = gx0; gx <= gx1; gx++) {
            var list = chunkStars(gx, gy);
            for (var i = 0; i < list.length; i++) {
              var s = list[i];
              var sxp = (s.x - cx) * zoom + ox;
              var syp = (s.y - cy) * zoom + oy;
              if (sxp < -4 || sxp > w + 4 || syp < -4 || syp > h + 4) continue;
              ctx.beginPath();
              ctx.arc(sxp, syp, s.r, 0, 6.28318);
              ctx.fillStyle = s.brass
                ? 'rgba(200,164,92,' + s.alpha.toFixed(3) + ')'
                : 'rgba(214,226,240,' + s.alpha.toFixed(3) + ')';
              ctx.fill();
            }
          }
        }
      }


      for (var k = 0; k < stars.length; k++) {
        var el = stars[k];
        var wx = parseFloat(el.getAttribute('data-wx'));
        var wy = parseFloat(el.getAttribute('data-wy'));
        var px = (wx - cx) * zoom + ox, py = (wy - cy) * zoom + oy;
        el.style.transform = 'translate(' + px.toFixed(2) + 'px,' + py.toFixed(2) + 'px)';
        var vis = px > -140 && px < w + 140 && py > -140 && py < h + 140;
        el.style.visibility = vis ? '' : 'hidden';
        el.style.setProperty('--falloff', optical(py, px, w, h).toFixed(3));

        var lab = el.querySelector('.con-name');
        if (lab && lab.offsetWidth) {
          var half = lab.offsetWidth / 2;
          var shift = 0;
          if (px - half < 6) shift = 6 - (px - half);
          else if (px + half > w - 6) shift = (w - 6) - (px + half);
          el.style.setProperty('--lab-shift', shift.toFixed(1) + 'px');
        }
      }


      if (homeBtn) {
        var dist = Math.hypot(cx, cy);
        homeBtn.hidden = dist <= HOME_THRESHOLD;
      }
    }

    function tick() {
      raf = 0;

      if (target) {
        var rx = -absX(), ry = -absY();
        if (Math.abs(rx) < 1 && Math.abs(ry) < 1) {
          cam.ix = 0; cam.iy = 0; cam.ox = 0; cam.oy = 0;
          target = null;
          vel.x = 0; vel.y = 0;
          render();
          return;
        }
        moveBy(rx * 0.16, ry * 0.16);
        render();
        raf = window.requestAnimationFrame(tick);
        return;
      }

      if (vel.x || vel.y) {
        moveBy(vel.x, vel.y);
        vel.x *= 0.86; vel.y *= 0.86;
        if (Math.abs(vel.x) < 0.12) vel.x = 0;
        if (Math.abs(vel.y) < 0.12) vel.y = 0;
      }
      render();
      if (vel.x || vel.y) raf = window.requestAnimationFrame(tick);
    }

    function kick() {
      if (raf) return;
      raf = window.requestAnimationFrame(tick);
    }

    function stop() {
      raf = cancelRaf(raf);
      vel.x = 0; vel.y = 0;
      target = null;
    }

    function goHome() {
      if (reduced) {
        cam.ix = 0; cam.iy = 0; cam.ox = 0; cam.oy = 0;
        target = null;
        stop(); render();
        return;
      }
      target = true;
      kick();
    }

    function isStar(node) {
      while (node && node !== stage) {
        if (node.getAttribute && node.getAttribute('data-star')) return true;
        node = node.parentNode;
      }
      return false;
    }

    function onDown(ev) {
      if (ev.button !== undefined && ev.button !== 0) return;
      try { stage.focus({ preventScroll: true }); } catch (e) { stage.focus(); }
      var startedOnStar = isStar(ev.target);
      if (startedOnStar && ev.pointerType !== 'touch') return;

      dragging = true;
      var isTouch = ev.pointerType === 'touch' || ev.pointerType === 'pen';
      boundTouch = isTouch;
      drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: 0, captured: false };
      if (isTouch && stage.setPointerCapture) {
        stage.setPointerCapture(ev.pointerId);
        drag.captured = true;
      }
      stop();
      root.classList.add('is-dragging');
    }

    function onMove(ev) {
      if (!dragging || !drag || ev.pointerId !== drag.id) return;
      var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (!drag.captured && drag.moved > 6) {
        drag.captured = true;
        stage.setPointerCapture && stage.setPointerCapture(ev.pointerId);
      }
      if (!drag.captured) return;
      moveBy(-dx, -dy);
      var sv = Math.hypot(dx, dy) * 0.55;
      var sc = sv > MAXV ? MAXV / sv : 1;
      vel.x = -dx * 0.55 * sc; vel.y = -dy * 0.55 * sc;
      drag.x = ev.clientX; drag.y = ev.clientY;
      render();
    }

    function onUp(ev) {
      if (!dragging) return;
      var travelled = drag ? drag.moved : 0;
      dragging = false;
      drag = null;
      root.classList.remove('is-dragging');
      if (travelled > 6) {
        var swallow = function (e) { e.stopPropagation(); e.preventDefault(); };
        stage.addEventListener('click', swallow, { capture: true, once: true });
        window.setTimeout(function () { stage.removeEventListener('click', swallow, true); }, 400);
      }
      if (reduced) { stop(); render(); return; }
      var speed = Math.hypot(vel.x, vel.y);
      if (speed > MAXV) { vel.x = vel.x / speed * MAXV; vel.y = vel.y / speed * MAXV; }
      if (vel.x || vel.y) kick(); else render();
    }

    function onKey(ev) {
      if (!engaged) return;
      var t = ev.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === 'Home') { ev.preventDefault(); ev.stopPropagation(); goHome(); }
    }

    var hovering = false;
    function engage() { engaged = true; root.classList.add('is-live'); }
    function disengage() {
      if (hovering || stage.contains(document.activeElement)) return;
      engaged = false;
      root.classList.remove('is-live');
      stop();
    }

    sizeSky();
    measureExtent();
    render();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { measureExtent(); render(); });
    }

    stage.addEventListener('pointerenter', function () { hovering = true; engage(); });
    stage.addEventListener('pointerleave', function () { hovering = false; if (!dragging) disengage(); });
    stage.addEventListener('pointerdown', onDown);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerup', onUp);
    stage.addEventListener('pointercancel', onUp);
    stage.addEventListener('keydown', onKey);
    stage.setAttribute('tabindex', '0');
    stage.addEventListener('focusin', engage);
    stage.addEventListener('focusout', function (ev) {
      var to = ev.relatedTarget;
      if (to && stage.contains(to)) return;
      disengage();
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Home' || !engaged) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
      var t = ev.target;
      var inStage = t === document.body || t === document.documentElement || (t && stage.contains(t));
      if (!inStage) return;
      var pp = document.getElementById('star-popup');
      if (pp && !pp.hidden) return;
      ev.preventDefault();
      goHome();
    });


    if (homeBtn) homeBtn.addEventListener('click', function (e) { e.preventDefault(); goHome(); });

    onReduce(function (isReduced) {
      reduced = isReduced;
      if (isReduced) stop();
    });

    var onResize = function () { sizeSky(); measureExtent(); render(); };
    window.addEventListener('resize', onResize);

    return {
      panTo: function (x, y) {
        target = null;
        cam.ix = Math.floor(x / CHUNK); cam.ox = x - cam.ix * CHUNK;
        cam.iy = Math.floor(y / CHUNK); cam.oy = y - cam.iy * CHUNK;
        stop(); render();
      },
      centreOn: function (wx, wy) { this.panTo(wx, wy); },
      home: goHome,
      get camera() { return { x: absX(), y: absY(), ix: cam.ix, iy: cam.iy, ox: cam.ox, oy: cam.oy }; },
      get chunk() { return CHUNK; },
      chunkStars: chunkStars,
      hash2: hash2,
    };
  }

  return { init: initCelestialField };
}

  function createConstellation() {
  function initConstellation() {
    var root = $('#constellation');
    if (!root) return;

    var popup = $('#star-popup', root);
    var closeBtn = $('#star-popup-close', root);
    if (!popup) return;
    var stageEl = $('.constellation-stage', root);

    var stars = $$('.con-star', root);
    var cards = $$('[data-card]', popup);
    var lines = $$('.con-line', root);
    var current = null;
    var closeTimer = null;
    var lastTrigger = null;
    var restoring = false;

    var canHover = !window.matchMedia || window.matchMedia('(hover: hover)').matches;

    function intro() {
      if (reduce || !('IntersectionObserver' in window)) {
        root.classList.add('con-in');
        return;
      }
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          root.classList.add('con-in');
          io.disconnect();
        });
      }, { threshold: 0.15 });
      io.observe(root);

      onReduce(function (isReduced) {
        if (!isReduced) return;
        io.disconnect();
        root.classList.add('con-in');
      });
    }

    function cancelClose() {
      if (closeTimer) { window.clearTimeout(closeTimer); closeTimer = null; }
    }

    function paint(name) {
      root.classList.toggle('has-sel', !!name);
      lines.forEach(function (l) {
        var pair = (l.getAttribute('data-edge') || '').split('|');
        var on = !!name && (pair[0] === name || pair[1] === name);
        l.classList.toggle('is-lit', on);
      });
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

    function navigateFromStar(el) {
      var href = el.getAttribute('data-href');
      if (!href) return;
      if (el.__navPending) return;
      el.__navPending = true;
      window.requestAnimationFrame(function () { window.location.assign(href); });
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

    var exitTimer = null;
    var EXIT_MS = 160;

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

    function restoreFocus() {
      var el = lastTrigger;
      lastTrigger = null;
      if (!el || !el.isConnected || typeof el.focus !== 'function') return;
      restoring = true;
      try { el.focus(); } catch (e) {  }
      restoring = false;
    }

    function closeNow(opts) {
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
          s.addEventListener('mouseenter', function () { open(s); });
          s.addEventListener('mousemove', cancelClose);
          s.addEventListener('mouseleave', scheduleClose);
        }

        s.addEventListener('focus', function () { open(s); });
        s.addEventListener('blur', function () {
          if (!popup.matches(':hover')) scheduleClose();
        });

        s.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var name = s.getAttribute('data-star');
          if (canHover && current === name && !popup.hidden && ev.detail !== 0 && !s.__navPending) {
            closeNow({ restore: false });
            return;
          }
          if (!canHover && !popup.hidden && current === name) {
            navigateFromStar(s);
            return;
          }
          open(s);
          if (canHover) navigateFromStar(s);
        });

        s.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar') {
            ev.preventDefault();
            open(s);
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
      if (canHover) {
        popup.addEventListener('mouseenter', cancelClose);
        popup.addEventListener('mousemove', cancelClose);
        popup.addEventListener('mouseleave', scheduleClose);
      }
      if (closeBtn) closeBtn.addEventListener('click', function () { closeNow(); });
    }

    function wireDismiss() {
      var wasOpenAtPress = false;
      var sawPress = false;
      function notePress() { wasOpenAtPress = !popup.hidden; sawPress = true; }

      root.addEventListener('pointerdown', notePress, true);
      root.addEventListener('touchstart', notePress, { capture: true, passive: true });

      root.addEventListener('click', function (ev) {
        if (ev.target.closest('.con-star') || ev.target.closest('.star-popup')) return;
        if (sawPress && !wasOpenAtPress && !popup.hidden) { sawPress = false; return; }
        sawPress = false;
        closeNow({ restore: false });
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && current) closeNow();
      });
    }

    function wireReposition() {
      window.addEventListener('resize', function () {
        if (!current) return;
        var el = stars.filter(function (s) { return s.getAttribute('data-star') === current; })[0];
        if (el) place(el);
      });
    }

    wireStars();
    wirePopup();
    wireDismiss();
    wireReposition();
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
      return { w: track.clientWidth, h: track.clientHeight, offset: offset };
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


  function laneCount(panels) {
    var max = 0;
    panels.forEach(function (p) { max = Math.max(max, panelLane(p)); });
    return max + 1;
  }

  function renderBranchGraph(graph, panels, current, geom) {
    var w = geom.w;
    var h = geom.h;
    graph.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    graph.setAttribute('preserveAspectRatio', 'none');

    var NODE_INSET = 26;
    var NODE_HALF = NODE_INSET / 2;
    var NODE_QUARTER = NODE_INSET / 4;
    var NODE_RING_R = 9;
    var PRUNE_MARK = 5;
    var BRANCH_MIN_SPAN = 6;
    var BRANCH_FALLBACK = 90;
    var RIGHT_EDGE_PAD = 12;
    var LANE_GAP_MAX = 30;
    var LANE_GAP_RATIO = 0.62;

    var n = Math.max(1, laneCount(panels));
    var gap = Math.min(LANE_GAP_MAX, (h * LANE_GAP_RATIO) / n);
    var top = h / 2 - ((n - 1) * gap) / 2;

    var yOf = function (lane) { return top + lane * gap; };

    var o0 = panels.length ? panels[0].offsetLeft : 0;
    var contentW = 0;
    panels.forEach(function (p) {
      contentW = Math.max(contentW, p.offsetLeft - o0 + p.offsetWidth);
    });

    var out = '';

    var trunkY = yOf(0);
    out += '<line x1="0" y1="' + trunkY + '" x2="' + contentW + '" y2="' + trunkY +
           '" style="stroke:var(--vellum-brass)" stroke-width="3" opacity="0.75"/>';


    var rightEdge = contentW - RIGHT_EDGE_PAD;
    var byBranch = {};
    panels.forEach(function (p) {
      var b = p.dataset.branch || 'main';
      (byBranch[b] = byBranch[b] || []).push(p);
    });

    Object.keys(byBranch).forEach(function (b) {
      var group = byBranch[b].sort(function (a, c) {
        return Number(a.dataset.i) - Number(c.dataset.i);
      });
      var lane = panelLane(group[0]);
      var y = yOf(lane);
      var trunk = yOf(0);

      var opened = group[0].offsetLeft - o0 - NODE_INSET;
      var isPruned = group[0].classList.contains('pq-panel--pruned');
      var last = group[group.length - 1];
      var closed = last.offsetLeft - o0 - NODE_INSET;

      var end = isPruned ? closed : rightEdge;
      if (end - opened < BRANCH_MIN_SPAN) end = opened + BRANCH_FALLBACK;

      out += '<line x1="' + opened + '" y1="' + y + '" x2="' + end + '" y2="' + y +
             '" stroke="' + (isPruned ? 'var(--vellum-signal)' : 'var(--vellum-line)') +
             '" stroke-width="2.4"' +
             (isPruned ? ' stroke-dasharray="5 5"' : '') + '/>';

      if (lane !== 0) {
        out += '<path d="M ' + (opened - NODE_INSET) + ' ' + trunk +
               ' C ' + (opened - NODE_HALF) + ' ' + trunk + ', ' + (opened - NODE_HALF) + ' ' + y +
               ', ' + opened + ' ' + y + '" fill="none" style="stroke:var(--vellum-line)" stroke-width="2"/>';
      }

      if (isPruned) {
        out += '<line x1="' + (end - PRUNE_MARK) + '" y1="' + (y - PRUNE_MARK) + '" x2="' + (end + PRUNE_MARK) + '" y2="' + (y + PRUNE_MARK) + '" style="stroke:var(--vellum-signal)" stroke-width="2.6"/>';
        out += '<line x1="' + (end - PRUNE_MARK) + '" y1="' + (y + PRUNE_MARK) + '" x2="' + (end + PRUNE_MARK) + '" y2="' + (y - PRUNE_MARK) + '" style="stroke:var(--vellum-signal)" stroke-width="2.6"/>';
      } else if (lane !== 0) {
        out += '<path d="M ' + end + ' ' + y + ' C ' + (end + NODE_HALF) + ' ' + y +
               ', ' + (end + NODE_HALF) + ' ' + trunk + ', ' + (end + NODE_INSET) + ' ' + trunk +
               '" fill="none" style="stroke:var(--vellum-line)" stroke-width="2"/>';
      }
    });

    panels.forEach(function (p, i) {
      var x = p.offsetLeft - o0 - NODE_INSET;
      var y = yOf(panelLane(p));
      var isCur = i === current;
      var closed = p.classList.contains('pq-panel--pruned');

      out += '<g class="pq-node' + (isCur ? ' is-cur' : '') + '" data-node="' + i + '">';
      out += '<rect x="' + (x - NODE_QUARTER) + '" y="' + (y - NODE_QUARTER) +
             '" width="' + NODE_HALF + '" height="' + NODE_HALF + '" ' +
             'transform="rotate(45 ' + x + ' ' + y + ')" ' +
             'style="fill:' + (closed ? 'var(--vellum-signal)' : 'var(--vellum-brass)') + '"/>';
      out += '<circle cx="' + x + '" cy="' + y + '" r="' + NODE_RING_R + '" fill="none" ' +
             'style="stroke:var(--vellum-brass)" stroke-width="1"/>';
      out += '</g>';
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
        window.location.href = it.href;
      }
    }

    function open() {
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



  function boot() {
    initReturnIntentLinks();
    createPreloader().init();
    createNavReveal().init();
    createClock().init();
    createDisclosure().init();
    createHeroTilt().init();
    createReveals().init();
    createNavState().init();
    createCelestialField().init();
    createConstellation().init();
    createTimeline().init();
    createPalette().init();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
