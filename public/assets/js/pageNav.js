/*
 * Client-side navigation for the two CRONOUS page types.
 *
 * This is deliberately a small, dependency-free AJAX router, not a framework.
 * The persistent chrome (the three sky canvases, the cursor comet, the warp
 * canvas and the meridian nav) never leaves the document. Only <main> and the
 * dossier-only dialogs swap.
 *
 * The home document is cached in a detached node while a dossier is open, so
 * cronous.js keeps its listeners and the astronomical clock keeps its canvas.
 * Returning home is a re-attach, not a rebuild. A cold dossier load has no
 * cached home, so it fetches the home document once and loads the home-only
 * scripts on demand.
 */
(function () {
  'use strict';

  if (window.cronousPageNav) return;

  var shell = document.querySelector('.shell');
  if (!shell) return;

  var reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  var state = {
    busy: false,
    token: 0,
    controller: null,
    homeMain: null,
    homePalette: null,
    homeScroll: 0,
    assetsPromise: null,
    lightboxFocus: null,
    pagePath: ''
  };

  var NAV_IDS = { catalogue: 1, journey: 1, arsenal: 1, limits: 1, contact: 1 };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function currentMain() {
    for (var i = 0; i < shell.children.length; i++) {
      if (shell.children[i].tagName === 'MAIN') return shell.children[i];
    }
    return null;
  }

  function currentPath() {
    return window.location.pathname + window.location.search;
  }

  function sameDocument(url) {
    return url.pathname + url.search === currentPath();
  }

  function isHomeMain(main) {
    return !!main && main.id === 'top';
  }

  function isAllowed(url) {
    if (!url || url.origin !== window.location.origin) return false;
    if (url.pathname === '/') return true;
    return url.pathname.indexOf('/projects/') === 0;
  }

  function asUrl(href) {
    try { return new URL(href, window.location.href); }
    catch (e) { return null; }
  }

  function setMeta(doc) {
    if (doc.title) document.title = doc.title;
    var pairs = [
      ['meta[name="description"]', 'content'],
      ['meta[property="og:title"]', 'content'],
      ['meta[property="og:description"]', 'content'],
      ['meta[property="og:type"]', 'content']
    ];
    pairs.forEach(function (pair) {
      var source = doc.querySelector(pair[0]);
      var target = document.querySelector(pair[0]);
      if (source && target) target.setAttribute(pair[1], source.getAttribute(pair[1]) || '');
    });
  }

  function normalizeBrandHref() {
    var brand = $('.meridian-brand');
    if (brand) brand.setAttribute('href', '/#top');
  }

  function activeIdFromHash(hash) {
    var id = (hash || '').replace(/^#/, '');
    return NAV_IDS[id] ? id : 'catalogue';
  }

  function syncNav(id, showRail) {
    var active = NAV_IDS[id] ? id : 'catalogue';
    var links = $$('.epoch[data-nav]');
    var label = '';
    links.forEach(function (link) {
      var href = link.getAttribute('data-nav') || '';
      var at = href.indexOf('#');
      var frag = at >= 0 ? href.slice(at + 1) : '';
      var on = frag === active;
      link.setAttribute('aria-current', on ? 'true' : 'false');
      link.classList.toggle('is-active', on);
      if (on) label = link.getAttribute('data-label') || '';
    });
    var strip = $('.radial-strip-name');
    if (strip && label) strip.textContent = label;
    var rail = $('#meridian');
    if (rail && showRail) rail.classList.add('is-shown');
  }

  function showPalette() {
    var palette = $('#palette');
    if (!palette) return;
    palette.hidden = false;
    palette.removeAttribute('aria-hidden');
  }

  function hidePalette() {
    var palette = $('#palette');
    if (!palette) return;
    palette.classList.remove('is-open');
    palette.hidden = true;
    palette.setAttribute('aria-hidden', 'true');
  }

  function showSkip() {
    var skip = $('.skip');
    if (skip) skip.hidden = false;
  }

  function hideSkip() {
    var skip = $('.skip');
    if (skip) skip.hidden = true;
  }

  function closeDialogs() {
    $$('dialog[open]').forEach(function (dlg) {
      try { dlg.close(); } catch (e) {}
    });
    var img = $('#lightbox-img');
    if (img) img.removeAttribute('src');
  }

  function insertPalette(doc) {
    if ($('#palette')) return;
    var palette = doc.getElementById('palette');
    var data = doc.getElementById('palette-data');
    var before = $('#warp') || $('#pageWarp');
    if (palette) {
      var copy = document.importNode(palette, true);
      copy.hidden = true;
      if (before && before.parentNode) before.parentNode.insertBefore(copy, before);
      else document.body.appendChild(copy);
    }
    if (data) {
      var dataCopy = document.importNode(data, true);
      if (before && before.parentNode) before.parentNode.insertBefore(dataCopy, before);
      else document.body.appendChild(dataCopy);
    }
  }

  function insertSkip(doc) {
    if ($('.skip')) return;
    var skip = doc.querySelector('.skip');
    if (!skip) return;
    var copy = document.importNode(skip, true);
    document.body.insertBefore(copy, document.body.firstChild);
  }

  /*
   * A cold dossier load only has the compact dossier navbar. When the first
   * return-to-home happens, bring the full home meridian across as well so the
   * palette button and the section epochs are present on the restored page.
   */
  function insertHomeNav(doc) {
    if ($('#palette-open')) return;
    var incoming = doc.getElementById('meridian');
    if (!incoming) return;
    var current = $('#meridian');
    var copy = document.importNode(incoming, true);
    if (current && current.parentNode) current.parentNode.replaceChild(copy, current);
    else document.body.appendChild(copy);
  }

  /*
   * A route change is not a reader scroll. Use an instant write even when the
   * page stylesheet has `scroll-behavior: smooth`; otherwise a star click from
   * a deep home position visibly rides the old scroll offset down the new
   * dossier before the arrival leg begins.
   */
  function setScroll(y) {
    var root = document.documentElement;
    var prev = root.style.scrollBehavior;
    var top = Math.max(0, y || 0);
    root.style.scrollBehavior = 'auto';
    try {
      var scroller = document.scrollingElement || root;
      scroller.scrollTop = top;
      window.scrollTo(0, top);
    } catch (e) {}
    root.style.scrollBehavior = prev;
  }

  function jumpToHash(hash) {
    if (!hash || hash === '#' || hash === '#top') {
      setScroll(0);
      return;
    }
    var id = hash.charAt(0) === '#' ? hash.slice(1) : hash;
    var target = null;
    try { target = document.getElementById(id); } catch (e) { target = null; }
    if (!target) return;

    var top = 0;
    var node = target;
    while (node) {
      top += node.offsetTop || 0;
      node = node.offsetParent;
    }
    var margin = parseFloat(window.getComputedStyle(target).scrollMarginTop) || 0;
    setScroll(top - margin);
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = src;
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error('Unable to load ' + src)); };
      document.body.appendChild(script);
    });
  }

  /*
   * A direct dossier load has no home DOM and no cronous.js. Load the clock and
   * the home controller only when the reader actually returns home. The return
   * intent marker makes the loader skip its opening assembly and land on the
   * requested section immediately.
   */
  function ensureHomeAssets(hash) {
    window.__cronousHash = hash || '';
    try { window.sessionStorage.setItem('cronous:return', String(Date.now())); } catch (e) {}

    if (window.cronousBoot) {
      if (!window.__cronousHomeBooted && document.getElementById('top')) window.cronousBoot();
      return Promise.resolve();
    }
    if (state.assetsPromise) return state.assetsPromise;

    document.documentElement.classList.add('skip-intro', 'booted', 'sky-open');
    document.body.classList.add('is-revealed');

    state.assetsPromise = loadScript('/assets/js/chronometer.js')
      .then(function () { return loadScript('/assets/js/cronous.js'); })
      .then(function () {
        if (window.cronousBoot && !window.__cronousHomeBooted && document.getElementById('top')) {
          window.cronousBoot();
        }
      })
      .catch(function () {
        /* The content is already usable; controls can retry on the next visit. */
        state.assetsPromise = null;
      });
    return state.assetsPromise;
  }

  function resetStarPopup() {
    var popup = document.getElementById('star-popup');
    if (popup) {
      popup.hidden = true;
      popup.classList.remove('is-leaving');
      popup.removeAttribute('aria-hidden');
    }
    var root = document.getElementById('constellation');
    if (root) root.classList.remove('has-sel');
    var active = document.querySelectorAll('.con-star.is-active, .con-star.is-dim, .con-star[aria-expanded="true"]');
    for (var i = 0; i < active.length; i++) {
      active[i].classList.remove('is-active', 'is-dim');
      active[i].setAttribute('aria-expanded', 'false');
    }
    try { document.dispatchEvent(new Event('cronous:close-star-popup')); } catch (e) {}
  }

  function resetTransientUI() {
    var palette = $('#palette');
    if (palette && palette.classList.contains('is-open')) {
      palette.classList.remove('is-open');
      var input = palette.querySelector('#palette-input');
      if (input) {
        input.setAttribute('aria-expanded', 'false');
        input.blur();
      }
    }
  }

  function swap(doc, url) {
    var targetMain = doc.querySelector('main');
    if (!targetMain) throw new Error('Destination has no main element');
    var targetHome = isHomeMain(targetMain);
    var current = currentMain();
    if (!targetHome && !targetMain.classList.contains('dossier')) throw new Error('Unsupported page shape');

    resetTransientUI();
    closeDialogs();
    /* Cancel the home rail's guidance glide before the route changes, so it
       cannot keep writing scrollTop over the incoming dossier. */
    try { document.dispatchEvent(new Event('cronous:jump')); } catch (e) {}

    if (targetHome) {
      if (current && current !== state.homeMain) current.remove();
      if (!state.homeMain) {
        state.homeMain = document.importNode(targetMain, true);
        state.homePalette = doc.getElementById('palette');
        insertPalette(doc);
        insertSkip(doc);
        insertHomeNav(doc);
      }
      if (!state.homeMain.parentNode) shell.appendChild(state.homeMain);
      var starsInHome = state.homeMain.querySelectorAll('.con-star');
      for (var si = 0; si < starsInHome.length; si++) starsInHome[si].__navPending = false;

      document.body.classList.remove('dossier-body');
      document.body.classList.add('is-revealed');
      document.documentElement.classList.add('booted', 'sky-open');
      showPalette();
      showSkip();
      syncNav(activeIdFromHash(url.hash), false);
      var homeRail = $('#meridian');
      if (homeRail) homeRail.classList.remove('is-shown');

      if (!window.cronousBoot) ensureHomeAssets(url.hash);
      else if (!window.__cronousHomeBooted) window.cronousBoot();
    } else {
      if (state.homeMain && state.homeMain.parentNode) {
        state.homeScroll = window.scrollY || 0;
        state.homeMain.remove();
      } else if (current) {
        current.remove();
      }
      var copy = document.importNode(targetMain, true);
      shell.appendChild(copy);

      document.body.classList.add('dossier-body', 'is-revealed');
      document.body.classList.remove('is-vellum');
      hidePalette();
      hideSkip();
      syncNav('catalogue', true);
    }

    resetStarPopup();
    setMeta(doc);
    normalizeBrandHref();

    if (targetHome) {
      if (url.hash) jumpToHash(url.hash);
      else {
        var restore = (state.homeMain && state.homeMain.parentNode) ? state.homeScroll : 0;
        setScroll(restore || 0);
      }
    } else {
      setScroll(0);
    }

    window.requestAnimationFrame(function () {
      if (!targetHome) setScroll(0);
      window.dispatchEvent(new Event('scroll'));
      if (targetHome) window.dispatchEvent(new Event('resize'));
      if (targetHome && url.hash) jumpToHash(url.hash);
    });
  }

  function pushHistory(url) {
    try {
      history.pushState({ cronous: true, scrollY: 0 }, '', url.href);
    } catch (e) {}
  }

  function saveScroll() {
    try {
      var next = history.state && typeof history.state === 'object' ? history.state : {};
      next.cronous = true;
      next.scrollY = window.scrollY || 0;
      history.replaceState(next, '', window.location.href);
    } catch (e) {}
  }

  function navigate(href, options) {
    options = options || {};
    if (state.busy) return false;
    var url = asUrl(href);
    if (!url || !isAllowed(url)) return false;
    if (!options.pop && sameDocument(url)) {
      if (url.hash) {
        jumpToHash(url.hash);
        return true;
      }
      return false;
    }

    state.busy = true;
    var token = ++state.token;
    var push = options.history !== 'none';
    if (push && !options.pop) saveScroll();

    if (options.pop && typeof options.restore === 'number' && !url.hash) {
      setScroll(options.restore);
    }

    var warp = window.cronousPageWarp;
    var departure = new Promise(function (resolve) {
      if (warp && typeof warp.depart === 'function' && !reduceMq.matches) warp.depart(resolve);
      else resolve();
    });

    var controller = new AbortController();
    state.controller = controller;
    var request = fetch(url.href, {
      signal: controller.signal,
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'cronous-navigation' }
    }).then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      var type = response.headers.get('content-type') || '';
      if (type.indexOf('text/html') < 0) throw new Error('Not an HTML document');
      return response.text();
    }).then(function (html) {
      var parser = new DOMParser();
      var doc = parser.parseFromString(html, 'text/html');
      return doc;
    });

    Promise.all([departure, request]).then(function (parts) {
      if (token !== state.token) return;
      var doc = parts[1];
      swap(doc, url);
      state.pagePath = url.pathname + url.search;
      if (push) pushHistory(url);
      state.busy = false;
      state.controller = null;

      var warpAfter = window.cronousPageWarp;
      if (warpAfter && typeof warpAfter.arrive === 'function' && !reduceMq.matches) warpAfter.arrive();
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      if (token !== state.token) return;
      state.busy = false;
      state.controller = null;
      var warpNow = window.cronousPageWarp;
      if (warpNow && typeof warpNow.finish === 'function') warpNow.finish();
      try { window.location.assign(url.href); } catch (e) {}
    });

    return true;
  }

  function onDocumentClick(event) {
    if (state.busy) return;
    if (event.defaultPrevented) return;
    if (event.button !== undefined && event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var target = event.target;
    if (!target || !target.closest) return;

    /* The home nav uses a palette button; on a dossier it should act as the
       same "jump to the constellation" control as the project nav link. */
    var paletteButton = target.closest('#palette-open');
    if (paletteButton && document.body.classList.contains('dossier-body')) {
      event.preventDefault();
      event.stopPropagation();
      navigate('/#catalogue', { history: 'push' });
      return;
    }

    var anchor = target.closest('a[href]');
    if (!anchor) return;
    if (anchor.target && anchor.target !== '_self') return;
    if (anchor.hasAttribute('download')) return;
    var href = anchor.getAttribute('href');
    if (!href || href.indexOf('mailto:') === 0 || href.indexOf('tel:') === 0) return;

    /* A dossier still shows the home meridian. Its local hash links must route
       back to the home document, not die as an unmatched hash on the dossier. */
    if (href.charAt(0) === '#' && document.body.classList.contains('dossier-body')) {
      event.preventDefault();
      event.stopPropagation();
      navigate('/' + href, { history: 'push' });
      return;
    }
    if (href.charAt(0) === '#') return;

    var url = asUrl(href);
    if (!url || !isAllowed(url)) return;
    if (sameDocument(url)) return;

    event.preventDefault();
    event.stopPropagation();
    navigate(url.href, { history: 'push' });
  }

  function onPopState(event) {
    var url = asUrl(window.location.href);
    if (!url || !isAllowed(url)) return;
    if (state.pagePath === url.pathname + url.search) {
      if (url.hash) jumpToHash(url.hash);
      return;
    }
    if (state.busy) {
      /* A history move wins over an in-flight fetch: abort it so the URL and
         the rendered document cannot disagree. */
      state.token++;
      if (state.controller) {
        try { state.controller.abort(); } catch (e) {}
      }
      state.busy = false;
      state.controller = null;
      var warp = window.cronousPageWarp;
      if (warp && typeof warp.finish === 'function') warp.finish();
    }
    var restore = event.state && typeof event.state.scrollY === 'number' ? event.state.scrollY : 0;
    navigate(window.location.href, { history: 'none', pop: true, restore: restore });
  }

  function wireLightbox() {
    document.addEventListener('click', function (event) {
      var target = event.target;
      if (!target || !target.closest) return;

      var trigger = target.closest('.dossier-figure-trigger');
      if (trigger) {
        var dlg = document.getElementById('lightbox');
        if (!dlg || typeof dlg.showModal !== 'function') return;
        var img = document.getElementById('lightbox-img');
        var cap = document.getElementById('lightbox-caption');
        var kind = document.getElementById('lightbox-kind');
        state.lightboxFocus = trigger;
        if (img) {
          img.setAttribute('src', trigger.getAttribute('data-lightbox-src') || '');
          img.setAttribute('alt', trigger.getAttribute('data-lightbox-alt') || '');
        }
        if (cap) cap.textContent = trigger.getAttribute('data-lightbox-caption') || '';
        if (kind) kind.textContent = trigger.getAttribute('data-lightbox-kind') || '';
        try { dlg.showModal(); } catch (e) {}
        return;
      }

      if (target.closest('#lightbox-close')) {
        var open = document.getElementById('lightbox');
        if (open && open.open) open.close();
        return;
      }

      var dialog = target.closest('dialog.lightbox');
      if (dialog && target === dialog && dialog.open) dialog.close();
    });

    document.addEventListener('close', function (event) {
      var dlg = event.target;
      if (!dlg || !dlg.classList || !dlg.classList.contains('lightbox')) return;
      var img = document.getElementById('lightbox-img');
      if (img) img.removeAttribute('src');
      var focus = state.lightboxFocus;
      state.lightboxFocus = null;
      if (focus && document.contains(focus) && typeof focus.focus === 'function') {
        try { focus.focus(); } catch (e) {}
      }
    }, true);
  }

  function init() {
    history.scrollRestoration = 'manual';
    state.pagePath = window.location.pathname + window.location.search;
    try {
      if (!history.state || !history.state.cronous) {
        history.replaceState({ cronous: true, scrollY: window.scrollY || 0 }, '', window.location.href);
      }
    } catch (e) {}

    var main = currentMain();
    if (main && main.id === 'top') {
      state.homeMain = main;
      state.homeScroll = window.scrollY || 0;
    }
    normalizeBrandHref();
    wireLightbox();

    document.addEventListener('click', onDocumentClick, true);
    window.addEventListener('popstate', onPopState);

    window.cronousPageNav = {
      navigate: function (href, options) { return navigate(href, options || {}); },
      refresh: function () {
        var current = currentMain();
        if (current && current.id === 'top') {
          state.homeMain = current;
          state.homeScroll = window.scrollY || 0;
        }
      }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
