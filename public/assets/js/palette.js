(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function createPalette() {
    function init() {
      var root = $('#palette');
      var input = $('#palette-input');
      var list = $('#palette-list');
      var openBtn = $('#palette-open');
      var dataEl = $('#palette-data');
      if (!root || !input || !list || !dataEl) return;

      var items = [];
      try { items = JSON.parse(dataEl.textContent || '[]'); } catch (e) { items = []; }
      if (!items.length) return;

      var GROUPS = ['This page', 'This site', 'Work', 'Services'];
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

      function esc(s) {
        return String(s).replace(/[&<>"]/g, function (c) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        });
      }

      function mark(text, q) {
        if (!q) return esc(text);
        var lower = text.toLowerCase();
        var at = lower.indexOf(q);
        if (at === -1) return esc(text);
        return esc(text.slice(0, at)) +
               '<mark>' + esc(text.slice(at, at + q.length)) + '</mark>' +
               esc(text.slice(at + q.length));
      }

      function render() {
        list.innerHTML = '';
        var q = input.value.trim().toLowerCase();
        var lastGroup = null;

        filtered.forEach(function (it, i) {
          if (it.group && it.group !== lastGroup) {
            var head = document.createElement('li');
            head.className = 'palette-group';
            head.setAttribute('role', 'presentation');
            head.textContent = it.group;
            list.appendChild(head);
            lastGroup = it.group;
          }
          var li = document.createElement('li');
          li.className = 'palette-item' + (i === cursor ? ' is-cur' : '');
          li.id = optionId(i);
          li.setAttribute('role', 'option');
          li.setAttribute('aria-selected', i === cursor ? 'true' : 'false');
          li.innerHTML =
            '<span class="palette-label">' + mark(it.label, q) + '</span>' +
            '<span class="palette-meta">' + mark(it.meta || '', q) + '</span>';
          li.addEventListener('click', function () { choose(it); });
          list.appendChild(li);
        });

        if (!filtered.length) {
          var empty = document.createElement('li');
          empty.className = 'palette-empty';
          empty.textContent = 'No match for “' + input.value.trim() + '”.';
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
        cursor = Math.max(0, Math.min(filtered.length - 1, next));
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
            return (it.label + ' ' + (it.meta || '') + ' ' + (it.group || ''))
              .toLowerCase().indexOf(q) !== -1;
          });
          cursor = 0;
          render();
        });
      }

      function wireKeys() {
        input.addEventListener('keydown', function (e) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            moveCursor(cursor + 1);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            moveCursor(cursor - 1);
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

    return { init: init };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { createPalette().init(); });
  } else {
    createPalette().init();
  }
})();
