/*
 * CronousHoverIntent
 * Five-point hover path + 50 ms grace check.
 *
 * API:
 *   var hover = CronousHoverIntent.mount({
 *     triggers: [el, ...],   // or `trigger: el`
 *     panel: el,
 *     openDelay: 170,        // number or function; 0 opens immediately
 *     checkMs: 50,
 *     bleed: 5,
 *     rectPad: 2,
 *     closeOnPointerDown: true,
 *     onOpen: function (trigger) {},
 *     onClose: function (trigger, reason) {}
 *   });
 *
 * Returns { cancel, close, destroy, isActive }.
 *
 * The path is rebuilt when the pointer leaves a trigger or the panel:
 * the last point inside that element plus the four corners of the
 * destination. It is checked every 50 ms; leaving that polygon closes
 * the menu. No arbitrary close delay is used.
 */
(function (window, document) {
  'use strict';

  var DEFAULTS = {
    openDelay: 170,
    checkMs: 50,
    bleed: 5,
    rectPad: 2,
  };

  function noop() {}

  function rectOf(el) {
    if (!el || !el.getBoundingClientRect) return null;
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return {
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    };
  }

  function pointOf(event) {
    return { x: event.clientX, y: event.clientY };
  }

  function centerOf(el) {
    var rect = rectOf(el);
    if (!rect) return null;
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  function pointInRect(point, rect, pad) {
    if (!point || !rect) return false;
    var p = pad || 0;
    return point.x >= rect.left - p && point.x <= rect.right + p &&
           point.y >= rect.top - p && point.y <= rect.bottom + p;
  }

  function pointInPolygon(point, polygon) {
    var inside = false;
    for (var i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      var xi = polygon[i].x;
      var yi = polygon[i].y;
      var xj = polygon[j].x;
      var yj = polygon[j].y;
      if (((yi > point.y) !== (yj > point.y)) &&
          (point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function quadFor(rect, point) {
    var topLeft = { x: rect.left, y: rect.top };
    var topRight = { x: rect.right, y: rect.top };
    var bottomRight = { x: rect.right, y: rect.bottom };
    var bottomLeft = { x: rect.left, y: rect.bottom };
    var cx = rect.left + rect.width / 2;
    var cy = rect.top + rect.height / 2;
    var dx = point.x - cx;
    var dy = point.y - cy;

    if (Math.abs(dx) >= Math.abs(dy)) {
      return dx < 0
        ? [topLeft, topRight, bottomRight, bottomLeft]
        : [topRight, topLeft, bottomLeft, bottomRight];
    }
    return dy < 0
      ? [topLeft, topRight, bottomRight, bottomLeft]
      : [bottomLeft, bottomRight, topRight, topLeft];
  }

  function bleedPoint(point, rect, amount) {
    if (!amount) return { x: point.x, y: point.y };
    var cx = rect.left + rect.width / 2;
    var cy = rect.top + rect.height / 2;
    var dx = cx - point.x;
    var dy = cy - point.y;

    /* Move the apex away from the destination, widening the corridor. */
    if (Math.abs(dx) >= Math.abs(dy)) {
      return { x: point.x + (dx > 0 ? -amount : amount), y: point.y };
    }
    return { x: point.x, y: point.y + (dy > 0 ? -amount : amount) };
  }

  function polygonFor(point, rect, bleed) {
    var apex = bleedPoint(point, rect, bleed);
    return [apex].concat(quadFor(rect, point));
  }

  function mount(options) {
    options = options || {};
    var triggers = options.triggers || (options.trigger ? [options.trigger] : []);
    triggers = Array.prototype.slice.call(triggers).filter(Boolean);
    var panel = options.panel;
    var disabled = !!options.disabled;
    var canHover = !window.matchMedia || window.matchMedia('(hover: hover)').matches;
    var checkMs = Number(options.checkMs);
    var bleed = Number(options.bleed);
    var rectPad = Number(options.rectPad);

    if (!triggers.length || !panel || disabled || !canHover) {
      return { cancel: noop, close: noop, destroy: noop, isActive: function () { return false; }, open: noop };
    }

    checkMs = isFinite(checkMs) ? Math.max(16, checkMs) : DEFAULTS.checkMs;
    bleed = isFinite(bleed) ? Math.max(0, bleed) : DEFAULTS.bleed;
    rectPad = isFinite(rectPad) ? Math.max(0, rectPad) : DEFAULTS.rectPad;

    var active = null;
    var openTimer = 0;
    var checkTimer = 0;
    var grace = null;
    var lastPoint = null;
    var triggerPoint = null;
    var panelPoint = null;
    var destroyed = false;

    function delay() {
      var d = options.openDelay;
      if (typeof d === 'function') {
        try { d = d(); } catch (e) { d = 0; }
      }
      d = Number(d);
      return isFinite(d) ? Math.max(0, d) : DEFAULTS.openDelay;
    }

    function clearOpen() {
      if (openTimer) { window.clearTimeout(openTimer); openTimer = 0; }
    }

    function clearGrace() {
      if (checkTimer) { window.clearInterval(checkTimer); checkTimer = 0; }
      grace = null;
    }

    function close(reason) {
      clearOpen();
      clearGrace();
      triggerPoint = null;
      panelPoint = null;
      if (!active) return;
      var trigger = active;
      active = null;
      if (options.onClose) options.onClose(trigger, reason || 'leave');
    }

    function cancel() {
      clearOpen();
      clearGrace();
      triggerPoint = null;
      panelPoint = null;
      active = null;
    }

    function openNow(trigger) {
      if (destroyed || !trigger || !trigger.isConnected) return;
      clearOpen();
      clearGrace();
      if (active === trigger) return;
      active = trigger;
      if (options.onOpen) options.onOpen(trigger);
    }

    function beginGrace(trigger, anchor, event, pathPoint) {
      if (!trigger || !anchor) return;
      var anchorRect = rectOf(anchor);
      var triggerRect = rectOf(trigger);
      var panelRect = rectOf(panel);
      if (!anchorRect) return;

      var point = pointOf(event);
      var from = pathPoint || centerOf(trigger) || point;
      clearGrace();
      lastPoint = point;
      grace = {
        trigger: trigger,
        polygon: polygonFor(from, anchorRect, bleed),
        triggerRect: triggerRect,
        panelRect: panelRect,
      };
      checkTimer = window.setInterval(function () {
        if (!grace || !lastPoint) return;
        if (pointInRect(lastPoint, grace.triggerRect, rectPad) ||
            pointInRect(lastPoint, grace.panelRect, rectPad) ||
            pointInPolygon(lastPoint, grace.polygon)) {
          return;
        }
        close('path');
      }, checkMs);
    }

    function onTriggerEnter(event) {
      var trigger = event.currentTarget;
      clearGrace();
      clearOpen();
      triggerPoint = pointOf(event);
      lastPoint = triggerPoint;
      if (active === trigger) return;
      var wait = delay();
      if (wait > 0) {
        openTimer = window.setTimeout(function () {
          openTimer = 0;
          openNow(trigger);
        }, wait);
        return;
      }
      openNow(trigger);
    }

    function onTriggerMove(event) {
      triggerPoint = pointOf(event);
      lastPoint = triggerPoint;
    }

    function onTriggerLeave(event) {
      var trigger = event.currentTarget;
      var pathPoint = triggerPoint;
      triggerPoint = null;
      clearOpen();
      if (active === trigger) {
        beginGrace(trigger, panel, event, pathPoint);
        return;
      }
      /* Leaving a non-active trigger: keep the active card readable only
         while the pointer is still moving toward its panel. */
      if (active) beginGrace(active, panel, event, pathPoint);
    }

    function onPanelEnter(event) {
      clearGrace();
      clearOpen();
      panelPoint = pointOf(event);
      lastPoint = panelPoint;
    }

    function onPanelMove(event) {
      panelPoint = pointOf(event);
      lastPoint = panelPoint;
    }

    function onPanelLeave(event) {
      var pathPoint = panelPoint;
      panelPoint = null;
      if (!active) return;
      beginGrace(active, active, event, pathPoint);
    }

    function onPointerMove(event) {
      lastPoint = { x: event.clientX, y: event.clientY };
    }

    function onViewportLeave() {
      close('viewport');
    }

    function onWindowBlur() {
      close('blur');
    }

    function onPointerDown(event) {
      if (!active || options.closeOnPointerDown === false) return;
      if (panel.contains(event.target)) return;
      for (var i = 0; i < triggers.length; i++) {
        if (triggers[i].contains(event.target)) return;
      }
      close('pointerdown');
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      cancel();
      triggers.forEach(function (trigger) {
        trigger.removeEventListener('pointerenter', onTriggerEnter);
        trigger.removeEventListener('pointermove', onTriggerMove);
        trigger.removeEventListener('pointerleave', onTriggerLeave);
      });
      panel.removeEventListener('pointerenter', onPanelEnter);
      panel.removeEventListener('pointermove', onPanelMove);
      panel.removeEventListener('pointerleave', onPanelLeave);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.documentElement.removeEventListener('pointerleave', onViewportLeave);
      window.removeEventListener('blur', onWindowBlur);
    }

    triggers.forEach(function (trigger) {
      trigger.addEventListener('pointerenter', onTriggerEnter);
      trigger.addEventListener('pointermove', onTriggerMove);
      trigger.addEventListener('pointerleave', onTriggerLeave);
    });
    panel.addEventListener('pointerenter', onPanelEnter);
    panel.addEventListener('pointermove', onPanelMove);
    panel.addEventListener('pointerleave', onPanelLeave);
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerdown', onPointerDown, true);
    document.documentElement.addEventListener('pointerleave', onViewportLeave, { passive: true });
    window.addEventListener('blur', onWindowBlur);

    return {
      cancel: cancel,
      close: close,
      destroy: destroy,
      isActive: function () { return !!active; },
      open: openNow,
    };
  }

  window.CronousHoverIntent = {
    mount: mount,
    pointInPolygon: pointInPolygon,
  };
})(window, document);
