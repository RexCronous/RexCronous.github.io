/*
 * WebGL comet pointer trail.
 *
 * The visual target is the original CRONOUS comet, not a field of dots: a
 * Catmull-Rom smoothed, tapered ribbon with a warm white-blue head, a thin
 * centre line, a few frozen spark comets, and a soft halo. The geometry is
 * still built on the CPU because a cursor trail is tiny; the GPU does the
 * expensive part — the per-pixel falloff, gradient and additive bloom.
 *
 * Renderer order: WebGL2 (matching Canvas UI's WebGL build), WebGL1 fallback,
 * then the original Canvas 2D ribbon for machines with no usable GL context.
 * The effect remains dependency-free. It is an overlay, not Canvas UI's
 * html-in-canvas capture path, so it does not need a DOM texture or WebGPU.
 *
 * Pointer speed is measured in CSS pixels per millisecond. Slow movement does
 * not ignite the comet; once lit it has hysteresis so it does not flicker at
 * the threshold. The tail is frozen after emission and, when the pointer
 * stops, loses light from the far tail back toward the head.
 */
(function () {
  'use strict';

  var canvas = document.getElementById('cursorComet');
  if (!canvas) return;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var coarse = window.matchMedia('(pointer: coarse)');
  if (coarse.matches || reduced.matches) {
    canvas.hidden = true;
    return;
  }

  var W = 0;
  var H = 0;
  var DPR = 1;
  var MAX_DPR = 1.6;

  /* The trail is spatially capped, but stores enough points for high-refresh
     pointers so the old 360 px ribbon still looks smooth at 120–240 Hz. */
  var TRAIL_MAX = 96;
  var TRAIL_MAX_DISTANCE = 360;
  var TRAIL_STEP = 4;
  var SPARK_MAX = 48;

  var SPEED_START = 0.10;
  var SPEED_KEEP = 0.04;
  var TRAIL_DECAY_MOVE = 0.62;
  var TRAIL_DECAY_STOP = 1.8;
  var TRAIL_DECAY_STAGGER = 3.2;
  var SPARK_INTERVAL = 46;
  var SPARK_CHANCE = 0.34;
  var SPARK_SIDE_CHANCE = 0.08;

  var MAX_MESH_VERTS = 12000;
  var MAX_POINTS = 512;
  var RIBBON_LAYERS = [
    { scale: 4.4, alpha: 0.06 },
    { scale: 2.6, alpha: 0.12 },
    { scale: 1.0, alpha: 0.80 }
  ];

  var TRAIL = [];
  var SPARKS = [];
  var head = {
    x: 0,
    y: 0,
    active: false,
    alpha: 0
  };

  var running = false;
  var raf = 0;
  var lastFrame = 0;
  var lastMove = 0;
  var lastSpark = 0;
  var lastX = 0;
  var lastY = 0;
  var lastTrailX = 0;
  var lastTrailY = 0;

  var gl = null;
  var isGL2 = false;
  var meshProgram = null;
  var pointProgram = null;
  var meshBuffer = null;
  var pointBuffer = null;
  var meshAttribs = null;
  var pointAttribs = null;
  var meshUniforms = null;
  var pointUniforms = null;
  var meshData = new Float32Array(MAX_MESH_VERTS * 7);
  var pointData = new Float32Array(MAX_POINTS * 7);
  var meshCount = 0;
  var pointCount = 0;
  var ctx2d = null;

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function fit() {
    DPR = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';

    if (gl) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (meshProgram) {
        gl.useProgram(meshProgram);
        gl.uniform2f(meshUniforms.res, W, H);
      }
      if (pointProgram) {
        gl.useProgram(pointProgram);
        gl.uniform2f(pointUniforms.res, W, H);
        gl.uniform1f(pointUniforms.dpr, DPR);
      }
    } else if (ctx2d) {
      ctx2d.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
  }

  function setupWebGL() {
    var options = {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true
    };
    var context = canvas.getContext('webgl2', options);
    var nextIsGL2 = !!context;
    if (!context) context = canvas.getContext('webgl', options);
    if (!context) return false;

    var meshVertex2 = [
      '#version 300 es',
      'in vec2 a_pos;',
      'in float a_edge;',
      'in vec4 a_color;',
      'uniform vec2 u_res;',
      'out vec4 v_color;',
      'out float v_edge;',
      'void main() {',
      '  vec2 p = a_pos / u_res;',
      '  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);',
      '  v_color = a_color;',
      '  v_edge = a_edge;',
      '}'
    ].join('\n');

    var meshFragment2 = [
      '#version 300 es',
      'precision mediump float;',
      'in vec4 v_color;',
      'in float v_edge;',
      'out vec4 outColor;',
      'void main() {',
      '  float edge = 1.0 - smoothstep(0.58, 1.0, abs(v_edge));',
      '  float a = v_color.a * edge;',
      '  outColor = vec4(v_color.rgb * a, a);',
      '}'
    ].join('\n');

    var pointVertex2 = [
      '#version 300 es',
      'in vec2 a_pos;',
      'in float a_size;',
      'in vec4 a_color;',
      'uniform vec2 u_res;',
      'uniform float u_dpr;',
      'out vec4 v_color;',
      'void main() {',
      '  vec2 p = a_pos / u_res;',
      '  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);',
      '  gl_PointSize = a_size * u_dpr;',
      '  v_color = a_color;',
      '}'
    ].join('\n');

    var pointFragment2 = [
      '#version 300 es',
      'precision mediump float;',
      'in vec4 v_color;',
      'out vec4 outColor;',
      'void main() {',
      '  vec2 uv = gl_PointCoord * 2.0 - 1.0;',
      '  float r = length(uv);',
      '  if (r > 1.0) discard;',
      '  float core = exp(-r * r * 7.5);',
      '  float halo = exp(-r * r * 2.15) * 0.42;',
      '  float alpha = (core + halo) * v_color.a;',
      '  outColor = vec4(v_color.rgb * alpha, alpha);',
      '}'
    ].join('\n');

    var meshVertex1 = [
      'attribute vec2 a_pos;',
      'attribute float a_edge;',
      'attribute vec4 a_color;',
      'uniform vec2 u_res;',
      'varying vec4 v_color;',
      'varying float v_edge;',
      'void main() {',
      '  vec2 p = a_pos / u_res;',
      '  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);',
      '  v_color = a_color;',
      '  v_edge = a_edge;',
      '}'
    ].join('\n');

    var meshFragment1 = [
      'precision mediump float;',
      'varying vec4 v_color;',
      'varying float v_edge;',
      'void main() {',
      '  float edge = 1.0 - smoothstep(0.58, 1.0, abs(v_edge));',
      '  float a = v_color.a * edge;',
      '  gl_FragColor = vec4(v_color.rgb * a, a);',
      '}'
    ].join('\n');

    var pointVertex1 = [
      'attribute vec2 a_pos;',
      'attribute float a_size;',
      'attribute vec4 a_color;',
      'uniform vec2 u_res;',
      'uniform float u_dpr;',
      'varying vec4 v_color;',
      'void main() {',
      '  vec2 p = a_pos / u_res;',
      '  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);',
      '  gl_PointSize = a_size * u_dpr;',
      '  v_color = a_color;',
      '}'
    ].join('\n');

    var pointFragment1 = [
      'precision mediump float;',
      'varying vec4 v_color;',
      'void main() {',
      '  vec2 uv = gl_PointCoord * 2.0 - 1.0;',
      '  float r = length(uv);',
      '  if (r > 1.0) discard;',
      '  float core = exp(-r * r * 7.5);',
      '  float halo = exp(-r * r * 2.15) * 0.42;',
      '  float alpha = (core + halo) * v_color.a;',
      '  gl_FragColor = vec4(v_color.rgb * alpha, alpha);',
      '}'
    ].join('\n');

    function compile(type, source) {
      var shader = context.createShader(type);
      context.shaderSource(shader, source);
      context.compileShader(shader);
      if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) {
        context.deleteShader(shader);
        return null;
      }
      return shader;
    }

    function link(vertexSource, fragmentSource) {
      var vertex = compile(context.VERTEX_SHADER, vertexSource);
      var fragment = compile(context.FRAGMENT_SHADER, fragmentSource);
      if (!vertex || !fragment) {
        if (vertex) context.deleteShader(vertex);
        if (fragment) context.deleteShader(fragment);
        return null;
      }
      var next = context.createProgram();
      context.attachShader(next, vertex);
      context.attachShader(next, fragment);
      context.linkProgram(next);
      context.deleteShader(vertex);
      context.deleteShader(fragment);
      if (!context.getProgramParameter(next, context.LINK_STATUS)) {
        context.deleteProgram(next);
        return null;
      }
      return next;
    }

    var nextMeshProgram = link(nextIsGL2 ? meshVertex2 : meshVertex1, nextIsGL2 ? meshFragment2 : meshFragment1);
    var nextPointProgram = link(nextIsGL2 ? pointVertex2 : pointVertex1, nextIsGL2 ? pointFragment2 : pointFragment1);
    if (!nextMeshProgram || !nextPointProgram) {
      if (nextMeshProgram) context.deleteProgram(nextMeshProgram);
      if (nextPointProgram) context.deleteProgram(nextPointProgram);
      return false;
    }

    var nextMeshAttribs = {
      pos: context.getAttribLocation(nextMeshProgram, 'a_pos'),
      edge: context.getAttribLocation(nextMeshProgram, 'a_edge'),
      color: context.getAttribLocation(nextMeshProgram, 'a_color')
    };
    var nextPointAttribs = {
      pos: context.getAttribLocation(nextPointProgram, 'a_pos'),
      size: context.getAttribLocation(nextPointProgram, 'a_size'),
      color: context.getAttribLocation(nextPointProgram, 'a_color')
    };
    if (nextMeshAttribs.pos < 0 || nextMeshAttribs.edge < 0 || nextMeshAttribs.color < 0 ||
        nextPointAttribs.pos < 0 || nextPointAttribs.size < 0 || nextPointAttribs.color < 0) {
      context.deleteProgram(nextMeshProgram);
      context.deleteProgram(nextPointProgram);
      return false;
    }

    var nextMeshBuffer = context.createBuffer();
    context.bindBuffer(context.ARRAY_BUFFER, nextMeshBuffer);
    context.bufferData(context.ARRAY_BUFFER, meshData.byteLength, context.DYNAMIC_DRAW);

    var nextPointBuffer = context.createBuffer();
    context.bindBuffer(context.ARRAY_BUFFER, nextPointBuffer);
    context.bufferData(context.ARRAY_BUFFER, pointData.byteLength, context.DYNAMIC_DRAW);

    context.disable(context.DEPTH_TEST);
    context.disable(context.CULL_FACE);
    context.enable(context.BLEND);
    context.blendEquation(context.FUNC_ADD);
    context.blendFunc(context.ONE, context.ONE);
    context.clearColor(0, 0, 0, 0);

    gl = context;
    isGL2 = nextIsGL2;
    meshProgram = nextMeshProgram;
    pointProgram = nextPointProgram;
    meshBuffer = nextMeshBuffer;
    pointBuffer = nextPointBuffer;
    meshAttribs = nextMeshAttribs;
    pointAttribs = nextPointAttribs;
    meshUniforms = { res: context.getUniformLocation(nextMeshProgram, 'u_res') };
    pointUniforms = {
      res: context.getUniformLocation(nextPointProgram, 'u_res'),
      dpr: context.getUniformLocation(nextPointProgram, 'u_dpr')
    };
    return true;
  }

  function pushMeshVertex(x, y, edge, color, alpha) {
    if (meshCount >= MAX_MESH_VERTS) return;
    var i = meshCount * 7;
    meshData[i] = x;
    meshData[i + 1] = y;
    meshData[i + 2] = edge;
    meshData[i + 3] = color[0];
    meshData[i + 4] = color[1];
    meshData[i + 5] = color[2];
    meshData[i + 6] = alpha;
    meshCount++;
  }

  function pushPoint(x, y, size, color, alpha) {
    if (pointCount >= MAX_POINTS) return;
    var i = pointCount * 7;
    pointData[i] = x;
    pointData[i + 1] = y;
    pointData[i + 2] = size;
    pointData[i + 3] = color[0];
    pointData[i + 4] = color[1];
    pointData[i + 5] = color[2];
    pointData[i + 6] = alpha;
    pointCount++;
  }

  /* Same four-stop ramp as the original comet: transparent deep blue at the
     tail, brighter blue in the body, white-blue at the head. */
  function rampColor(t) {
    var stops = [
      [0.00, 0.063, 0.180, 0.569, 0.00],
      [0.30, 0.173, 0.412, 0.922, 0.20],
      [0.72, 0.467, 0.725, 1.000, 0.64],
      [1.00, 0.910, 0.969, 1.000, 0.92]
    ];
    t = clamp(t, 0, 1);
    for (var i = 0; i < stops.length - 1; i++) {
      var a = stops[i];
      var b = stops[i + 1];
      if (t <= b[0]) {
        var k = (t - a[0]) / Math.max(0.0001, b[0] - a[0]);
        return [
          a[1] + (b[1] - a[1]) * k,
          a[2] + (b[2] - a[2]) * k,
          a[3] + (b[3] - a[3]) * k,
          a[4] + (b[4] - a[4]) * k
        ];
      }
    }
    return [stops[3][1], stops[3][2], stops[3][3], stops[3][4]];
  }

  function smoothPoints(points) {
    if (points.length < 2) return points.slice();
    var out = [];
    for (var i = 0; i < points.length - 1; i++) {
      var p0 = points[i > 0 ? i - 1 : i];
      var p1 = points[i];
      var p2 = points[i + 1];
      var p3 = points[i < points.length - 2 ? i + 2 : i + 1];
      for (var step = 0; step < 4; step++) {
        var t = step / 4;
        var t2 = t * t;
        var t3 = t2 * t;
        out.push({
          x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
          life: p1.life + (p2.life - p1.life) * t
        });
      }
    }
    var last = points[points.length - 1];
    out.push({ x: last.x, y: last.y, life: last.life });
    return out;
  }

  function normalsFor(points) {
    var normals = [];
    for (var i = 0; i < points.length; i++) {
      var prev = points[i > 0 ? i - 1 : i];
      var next = points[i < points.length - 1 ? i + 1 : i];
      var dx = next.x - prev.x;
      var dy = next.y - prev.y;
      var len = Math.hypot(dx, dy) || 1;
      normals.push({ x: -dy / len, y: dx / len });
    }
    return normals;
  }

  function buildRibbon(points, scale, alpha, fixedHalfWidth) {
    if (points.length < 2) return;
    var normals = normalsFor(points);
    var n = points.length;
    for (var i = 0; i < n - 1; i++) {
      var p = points[i];
      var q = points[i + 1];
      var t0 = i / (n - 1);
      var t1 = (i + 1) / (n - 1);
      var w0 = fixedHalfWidth !== null ? fixedHalfWidth : Math.pow(t0, 1.45) * 6.6 * scale;
      var w1 = fixedHalfWidth !== null ? fixedHalfWidth : Math.pow(t1, 1.45) * 6.6 * scale;
      var c0 = rampColor(t0);
      var c1 = rampColor(t1);
      var a0 = alpha * c0[3] * clamp(p.life, 0, 1);
      var a1 = alpha * c1[3] * clamp(q.life, 0, 1);
      if (a0 <= 0.001 && a1 <= 0.001) continue;

      var n0 = normals[i];
      var n1 = normals[i + 1];
      var l0x = p.x + n0.x * w0;
      var l0y = p.y + n0.y * w0;
      var r0x = p.x - n0.x * w0;
      var r0y = p.y - n0.y * w0;
      var l1x = q.x + n1.x * w1;
      var l1y = q.y + n1.y * w1;
      var r1x = q.x - n1.x * w1;
      var r1y = q.y - n1.y * w1;

      pushMeshVertex(l0x, l0y, 1, c0, a0);
      pushMeshVertex(r0x, r0y, -1, c0, a0);
      pushMeshVertex(l1x, l1y, 1, c1, a1);

      pushMeshVertex(r0x, r0y, -1, c0, a0);
      pushMeshVertex(r1x, r1y, -1, c1, a1);
      pushMeshVertex(l1x, l1y, 1, c1, a1);
    }
  }

  function pushSparkQuad(x, y, tailX, tailY, halfWidth, headColor, headAlpha, tailColor, tailAlpha) {
    var dx = tailX - x;
    var dy = tailY - y;
    var len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len;
    var ny = dx / len;

    var hlx = x + nx * halfWidth;
    var hly = y + ny * halfWidth;
    var hrx = x - nx * halfWidth;
    var hry = y - ny * halfWidth;
    var tlx = tailX + nx * halfWidth;
    var tly = tailY + ny * halfWidth;
    var trx = tailX - nx * halfWidth;
    var tryy = tailY - ny * halfWidth;

    pushMeshVertex(hlx, hly, 1, headColor, headAlpha);
    pushMeshVertex(hrx, hry, -1, headColor, headAlpha);
    pushMeshVertex(tlx, tly, 1, tailColor, tailAlpha);

    pushMeshVertex(hrx, hry, -1, headColor, headAlpha);
    pushMeshVertex(trx, tryy, -1, tailColor, tailAlpha);
    pushMeshVertex(tlx, tly, 1, tailColor, tailAlpha);
  }

  function buildSpark(s) {
    var speed = Math.hypot(s.vx, s.vy) || 1;
    var len = 10 + speed * 0.075;
    var tailX = s.x - (s.vx / speed) * len;
    var tailY = s.y - (s.vy / speed) * len;
    var life = clamp(s.life, 0, 1);
    if (life <= 0.01) return;

    /* The old comet used a wide translucent glow plus a narrow gradient core. */
    pushSparkQuad(s.x, s.y, tailX, tailY, s.size * 3.2,
      [0.25, 0.54, 1.0], life * 0.16,
      [0.08, 0.22, 0.72], 0);
    pushSparkQuad(s.x, s.y, tailX, tailY, s.size,
      [0.96, 0.99, 1.0], life * 0.95,
      [0.10, 0.28, 0.70], 0);
  }

  function buildTrailPoints(points) {
    var n = points.length;
    var step = Math.max(6, Math.round(n / 16));
    for (var i = 1; i < n - 1; i += step) {
      var p = points[i];
      var t = i / (n - 1);
      var life = clamp(p.life, 0, 1);
      if (life <= 0.01) continue;
      var radius = 0.8 + (1 - t) * 1.3;
      var color = i > n - step ? [0.95, 0.99, 1.0] : [0.46, 0.71, 1.0];
      pushPoint(p.x, p.y, radius * 2, color, (0.16 + (1 - t) * 0.44) * life);
    }
  }

  function pushTrail(x, y) {
    if (TRAIL.length >= TRAIL_MAX) TRAIL.shift();
    TRAIL.push({ x: x, y: y, life: 1 });
    while (
      TRAIL.length > 3 &&
      Math.hypot(TRAIL[0].x - x, TRAIL[0].y - y) > TRAIL_MAX_DISTANCE
    ) {
      TRAIL.shift();
    }
  }

  function spawnSpark(x, y, vx, vy, now, side) {
    if (SPARKS.length >= SPARK_MAX) return;
    var magnitude = Math.hypot(vx, vy);
    var spread = 0.32 + Math.random() * 0.5;
    var angle = Math.atan2(vy, vx) + (Math.random() - 0.5) * spread;
    var speed = Math.min(560, magnitude * (0.16 + Math.random() * 0.17));
    SPARKS.push({
      x: x,
      y: y,
      vx: Math.cos(angle) * speed * (side ? 1.35 : 1),
      vy: Math.sin(angle) * speed * (side ? 1.35 : 1),
      life: 0.7 + Math.random() * 0.55,
      decay: 1.2 + Math.random() * 0.7,
      size: 1.4 + Math.random() * 1.4,
      seed: Math.random() * Math.PI * 2,
      born: now
    });
  }

  function onPointerMove(event) {
    if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;

    var now = performance.now();
    var x = event.clientX;
    var y = event.clientY;
    var elapsed = Math.max(8, now - (lastMove || now));
    var dx = x - lastX;
    var dy = y - lastY;
    var distance = Math.hypot(dx, dy);
    var speed = distance / elapsed;
    var vx = dx / (elapsed / 1000);
    var vy = dy / (elapsed / 1000);

    /* A pointer jump is not a stroke. Do not bridge it with a ribbon. */
    if (distance > 420) {
      head.active = false;
      head.alpha = 0;
      TRAIL.length = 0;
      SPARKS.length = 0;
      lastX = x;
      lastY = y;
      lastTrailX = x;
      lastTrailY = y;
      lastMove = now;
      if (particlesAlive()) ensureLoop();
      return;
    }

    var threshold = head.active ? SPEED_KEEP : SPEED_START;
    if (distance > 1 && speed >= threshold) {
      if (!head.active) {
        head.active = true;
        head.alpha = 1;
        head.x = x;
        head.y = y;
        lastX = x;
        lastY = y;
        lastTrailX = x;
        lastTrailY = y;
        lastMove = now;
        ensureLoop();
        return;
      }

      head.x = x;
      head.y = y;
      head.alpha = 1;

      if (Math.hypot(x - lastTrailX, y - lastTrailY) >= TRAIL_STEP) {
        pushTrail(x, y);
        lastTrailX = x;
        lastTrailY = y;
      }

      if (now - lastSpark > SPARK_INTERVAL && distance > 4) {
        var len = Math.hypot(dx, dy) || 1;
        var normalX = -dy / len;
        var normalY = dx / len;
        if (Math.random() < SPARK_CHANCE) spawnSpark(x, y, vx, vy, now, false);
        if (Math.random() < SPARK_SIDE_CHANCE) {
          spawnSpark(x + normalX * 4, y + normalY * 4, vx, vy, now, true);
        }
        lastSpark = now;
      }

      lastX = x;
      lastY = y;
      lastMove = now;
      ensureLoop();
      return;
    }

    if (head.active) head.active = false;
    lastX = x;
    lastY = y;
    lastMove = now;
    if (particlesAlive()) ensureLoop();
  }

  function particlesAlive() {
    return TRAIL.length > 0 || SPARKS.length > 0 || head.alpha > 0.01;
  }

  function onPointerLeave() {
    head.active = false;
    head.alpha = 0;
    lastMove = 0;
    if (particlesAlive()) ensureLoop();
  }

  function update(dt, now) {
    if (lastMove && now - lastMove > 110) head.active = false;

    var target = head.active ? 1 : 0;
    if (head.alpha < target) head.alpha = Math.min(target, head.alpha + dt * 12);
    else if (head.alpha > target) head.alpha = Math.max(target, head.alpha - dt * 5.5);

    var n = TRAIL.length;
    for (var i = n - 1; i >= 0; i--) {
      var p = TRAIL[i];
      var fromTail = n > 1 ? i / (n - 1) : 0;
      var decay = head.active
        ? TRAIL_DECAY_MOVE
        : TRAIL_DECAY_STOP + (1 - fromTail) * TRAIL_DECAY_STAGGER;
      p.life -= dt * decay;
      if (p.life <= 0) TRAIL.splice(i, 1);
    }

    var extraFade = head.active ? 1 : 1.9;
    for (var j = SPARKS.length - 1; j >= 0; j--) {
      var s = SPARKS[j];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx += Math.sin(s.y * 0.018 + now * 0.0018 + s.seed) * dt * 42;
      s.vy += Math.cos(s.x * 0.014 - now * 0.0015 + s.seed) * dt * 34;
      s.vx *= Math.pow(0.08, dt);
      s.vy *= Math.pow(0.08, dt);
      s.life -= s.decay * extraFade * dt;
      if (s.life <= 0) SPARKS.splice(j, 1);
    }
  }

  function bindMeshAttribs() {
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
    gl.enableVertexAttribArray(meshAttribs.pos);
    gl.vertexAttribPointer(meshAttribs.pos, 2, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(meshAttribs.edge);
    gl.vertexAttribPointer(meshAttribs.edge, 1, gl.FLOAT, false, 28, 8);
    gl.enableVertexAttribArray(meshAttribs.color);
    gl.vertexAttribPointer(meshAttribs.color, 4, gl.FLOAT, false, 28, 12);
  }

  function bindPointAttribs() {
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
    gl.enableVertexAttribArray(pointAttribs.pos);
    gl.vertexAttribPointer(pointAttribs.pos, 2, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(pointAttribs.size);
    gl.vertexAttribPointer(pointAttribs.size, 1, gl.FLOAT, false, 28, 8);
    gl.enableVertexAttribArray(pointAttribs.color);
    gl.vertexAttribPointer(pointAttribs.color, 4, gl.FLOAT, false, 28, 12);
  }

  function renderGL(now) {
    gl.clear(gl.COLOR_BUFFER_BIT);
    meshCount = 0;
    pointCount = 0;

    if (TRAIL.length >= 2) {
      var points = smoothPoints(TRAIL);
      for (var i = 0; i < RIBBON_LAYERS.length; i++) {
        var layer = RIBBON_LAYERS[i];
        buildRibbon(points, layer.scale, layer.alpha, null);
      }
      /* Crisp old centre line: 1.15 px total width. */
      buildRibbon(points, 0, 0.88, 0.575);
      buildTrailPoints(points);

      var headPoint = points[points.length - 1];
      var headLife = clamp(headPoint.life, 0, 1);
      if (headLife > 0.01) {
        var gradientHead = rampColor(1);
        pushPoint(headPoint.x, headPoint.y, 8.8, gradientHead, 0.82 * headLife);
      }
    }

    for (var j = 0; j < SPARKS.length; j++) {
      var s = SPARKS[j];
      buildSpark(s);
      var life = clamp(s.life, 0, 1);
      if (life > 0.01) {
        pushPoint(s.x, s.y, s.size * 1.44, [0.96, 0.99, 1.0], life * 0.9);
      }
    }

    if (head.alpha > 0.01) {
      var pulse = 1 + Math.sin(now * 0.006) * 0.08;
      pushPoint(head.x, head.y, 68 * pulse, [0.42, 0.62, 1.0], head.alpha * 0.42);
      pushPoint(head.x, head.y, 3.4, [1.0, 1.0, 1.0], head.alpha * 0.92);
    }

    if (meshCount) {
      gl.useProgram(meshProgram);
      bindMeshAttribs();
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, meshData.subarray(0, meshCount * 7));
      gl.drawArrays(gl.TRIANGLES, 0, meshCount);
    }

    if (pointCount) {
      gl.useProgram(pointProgram);
      bindPointAttribs();
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pointData.subarray(0, pointCount * 7));
      gl.drawArrays(gl.POINTS, 0, pointCount);
    }
  }

  function render2D() {
    ctx2d.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx2d.clearRect(0, 0, W, H);
    ctx2d.globalCompositeOperation = 'source-over';
    ctx2d.globalAlpha = 1;
    drawTrail2D();
    drawSparks2D();
    drawHead2D();
    ctx2d.globalAlpha = 1;
    ctx2d.globalCompositeOperation = 'source-over';
  }

  function drawTrail2D() {
    if (TRAIL.length < 2) return;
    var points = smoothPoints(TRAIL);
    var headPoint = points[points.length - 1];
    var tailPoint = points[0];
    var grad = ctx2d.createLinearGradient(headPoint.x, headPoint.y, tailPoint.x, tailPoint.y);
    grad.addColorStop(0, 'rgba(232, 247, 255, 0.92)');
    grad.addColorStop(0.28, 'rgba(119, 185, 255, 0.64)');
    grad.addColorStop(0.7, 'rgba(44, 105, 235, 0.2)');
    grad.addColorStop(1, 'rgba(16, 46, 145, 0)');

    ctx2d.globalCompositeOperation = 'lighter';

    function ribbon(scale, alpha) {
      var left = [];
      var right = [];
      for (var i = 0; i < points.length; i++) {
        var p = points[i];
        var prev = points[i > 0 ? i - 1 : i];
        var next = points[i < points.length - 1 ? i + 1 : i];
        var dx = next.x - prev.x;
        var dy = next.y - prev.y;
        var len = Math.hypot(dx, dy) || 1;
        var t = i / (points.length - 1);
        var width = Math.pow(t, 1.45) * 6.6 * scale;
        var nx = -dy / len;
        var ny = dx / len;
        left.push({ x: p.x + nx * width, y: p.y + ny * width });
        right.push({ x: p.x - nx * width, y: p.y - ny * width });
      }

      ctx2d.fillStyle = grad;
      for (var j = 0; j < left.length - 1; j++) {
        var life = Math.min(points[j].life, points[j + 1].life);
        if (life <= 0.01) continue;
        ctx2d.globalAlpha = alpha * life;
        ctx2d.beginPath();
        ctx2d.moveTo(left[j].x, left[j].y);
        ctx2d.lineTo(left[j + 1].x, left[j + 1].y);
        ctx2d.lineTo(right[j + 1].x, right[j + 1].y);
        ctx2d.lineTo(right[j].x, right[j].y);
        ctx2d.closePath();
        ctx2d.fill();
      }
    }

    ribbon(4.4, 0.06);
    ribbon(2.6, 0.12);
    ribbon(1, 0.8);

    ctx2d.strokeStyle = grad;
    ctx2d.lineWidth = 1.15;
    for (var i = points.length - 1; i > 0; i--) {
      var life = Math.min(points[i].life, points[i - 1].life);
      if (life <= 0.01) continue;
      ctx2d.globalAlpha = 0.88 * life;
      ctx2d.beginPath();
      ctx2d.moveTo(points[i].x, points[i].y);
      ctx2d.lineTo(points[i - 1].x, points[i - 1].y);
      ctx2d.stroke();
    }

    var headLife = Math.min(1, headPoint.life);
    if (headLife > 0.01) {
      ctx2d.globalAlpha = 0.82 * headLife;
      ctx2d.fillStyle = grad;
      ctx2d.beginPath();
      ctx2d.arc(headPoint.x, headPoint.y, 4.4, 0, Math.PI * 2);
      ctx2d.fill();
    }

    for (var j = 1; j < points.length; j += 6) {
      var p = points[j];
      var t = j / points.length;
      if (p.life <= 0.01) continue;
      ctx2d.globalAlpha = (0.16 + (1 - t) * 0.44) * p.life;
      ctx2d.fillStyle = j === points.length - 1 ? '#F2FBFF' : '#75B6FF';
      ctx2d.beginPath();
      ctx2d.arc(p.x, p.y, 0.8 + (1 - t) * 1.3, 0, Math.PI * 2);
      ctx2d.fill();
    }
  }

  function drawSparks2D() {
    ctx2d.globalCompositeOperation = 'lighter';
    for (var i = 0; i < SPARKS.length; i++) {
      var s = SPARKS[i];
      if (s.life <= 0) continue;
      var speed = Math.hypot(s.vx, s.vy) || 1;
      var tailX = s.x - (s.vx / speed) * (10 + speed * 0.075);
      var tailY = s.y - (s.vy / speed) * (10 + speed * 0.075);
      var grad = ctx2d.createLinearGradient(s.x, s.y, tailX, tailY);
      var alpha = clamp(s.life, 0, 1);
      grad.addColorStop(0, 'rgba(244, 252, 255, ' + (alpha * 0.95).toFixed(3) + ')');
      grad.addColorStop(0.3, 'rgba(100, 171, 255, ' + (alpha * 0.7).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(26, 71, 180, 0)');

      ctx2d.globalAlpha = alpha * 0.16;
      ctx2d.strokeStyle = 'rgba(64, 137, 255, 1)';
      ctx2d.lineWidth = s.size * 3.2;
      ctx2d.beginPath();
      ctx2d.moveTo(s.x, s.y);
      ctx2d.lineTo(tailX, tailY);
      ctx2d.stroke();

      ctx2d.globalAlpha = alpha;
      ctx2d.strokeStyle = grad;
      ctx2d.lineWidth = s.size;
      ctx2d.beginPath();
      ctx2d.moveTo(s.x, s.y);
      ctx2d.lineTo(tailX, tailY);
      ctx2d.stroke();

      ctx2d.globalAlpha = alpha * 0.9;
      ctx2d.fillStyle = '#F4FBFF';
      ctx2d.beginPath();
      ctx2d.arc(s.x, s.y, s.size * 0.72, 0, Math.PI * 2);
      ctx2d.fill();
    }
  }

  function drawHead2D() {
    if (!head.active && head.alpha <= 0.01) return;
    var pulse = 1 + Math.sin(performance.now() * 0.006) * 0.08;
    var radius = 34 * pulse;
    var glow = ctx2d.createRadialGradient(head.x, head.y, 0, head.x, head.y, radius);
    glow.addColorStop(0, 'rgba(232, 248, 255, ' + (head.alpha * 0.42).toFixed(3) + ')');
    glow.addColorStop(0.28, 'rgba(92, 163, 255, ' + (head.alpha * 0.2).toFixed(3) + ')');
    glow.addColorStop(0.68, 'rgba(40, 91, 220, ' + (head.alpha * 0.08).toFixed(3) + ')');
    glow.addColorStop(1, 'rgba(30, 72, 190, 0)');

    ctx2d.globalCompositeOperation = 'lighter';
    ctx2d.globalAlpha = 1;
    ctx2d.fillStyle = glow;
    ctx2d.beginPath();
    ctx2d.arc(head.x, head.y, radius, 0, Math.PI * 2);
    ctx2d.fill();

    ctx2d.globalAlpha = head.alpha * 0.92;
    ctx2d.fillStyle = '#F4FBFF';
    ctx2d.beginPath();
    ctx2d.arc(head.x, head.y, 1.7, 0, Math.PI * 2);
    ctx2d.fill();
  }

  function render(now) {
    if (gl) renderGL(now);
    else if (ctx2d) render2D();
  }

  function ensureLoop() {
    if (running || reduced.matches || coarse.matches || document.hidden) return;
    running = true;
    lastFrame = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function stopLoop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (gl) {
      gl.clear(gl.COLOR_BUFFER_BIT);
    } else if (ctx2d) {
      ctx2d.clearRect(0, 0, W, H);
    }
  }

  function frame(now) {
    if (!running) return;
    if (reduced.matches || coarse.matches || document.hidden) {
      stopLoop();
      return;
    }

    var dt = Math.min(0.04, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    update(dt, now);
    render(now);

    if (!head.active && head.alpha <= 0.01 && !TRAIL.length && !SPARKS.length) {
      stopLoop();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  if (!setupWebGL()) {
    ctx2d = canvas.getContext('2d', { alpha: true });
    if (!ctx2d) {
      canvas.hidden = true;
      return;
    }
    canvas.setAttribute('data-renderer', 'canvas2d');
  } else {
    canvas.setAttribute('data-renderer', isGL2 ? 'webgl2' : 'webgl');
  }

  fit();
  window.addEventListener('resize', fit, { passive: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', onPointerLeave, { passive: true });
  window.addEventListener('blur', onPointerLeave);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stopLoop();
  });

  function motionChanged() {
    if (reduced.matches || coarse.matches) {
      stopLoop();
      canvas.hidden = true;
    } else {
      canvas.hidden = false;
      fit();
    }
  }
  if (reduced.addEventListener) reduced.addEventListener('change', motionChanged);
  else if (reduced.addListener) reduced.addListener(motionChanged);
  if (coarse.addEventListener) coarse.addEventListener('change', motionChanged);
  else if (coarse.addListener) coarse.addListener(motionChanged);
})();
