(function () {
  'use strict';

  let canvas = document.getElementById('starryNight');
  const cometCanvas = document.getElementById('cometNight');
  const foregroundCanvas = document.getElementById('starryForeground');
  if (!canvas || !cometCanvas || !foregroundCanvas) return;

  /*
   * The main star field is GPU-accelerated when a WebGL context is available.
   * A few hundred twinkling discs are cheap on a GPU, but they are expensive
   * when Canvas 2D has to rebuild and rasterise every path at 2× DPR. The
   * foreground depth layer and comets stay on Canvas 2D: they are small,
   * sparse, and benefit from its gradients and line joins.
   */
  const starRenderer = createStarRenderer(canvas);
  let ctx = null;
  if (starRenderer) {
    canvas.setAttribute('data-renderer', 'webgl');
  } else {
    try {
      ctx = canvas.getContext('2d');
    } catch (e) {
      ctx = null;
    }
    if (!ctx) {
      /* A failed WebGL setup can leave the original canvas permanently unable
         to provide a 2D context. Replace it so the fallback still works. */
      const replacement = canvas.cloneNode(false);
      replacement.removeAttribute('data-renderer');
      canvas.replaceWith(replacement);
      canvas = replacement;
      try {
        ctx = canvas.getContext('2d');
      } catch (e) {
        ctx = null;
      }
    }
    if (ctx) canvas.setAttribute('data-renderer', 'canvas2d');
    else canvas.hidden = true;
  }

  const cometCtx = cometCanvas.getContext('2d');
  const foregroundCtx = foregroundCanvas.getContext('2d');
  cometCanvas.setAttribute('data-renderer', 'canvas2d');
  foregroundCanvas.setAttribute('data-renderer', 'canvas2d');

  const DEPTH_STARS = [[], []];
  const DEPTH_COUNTS = [15, 9];
  const DEPTH_COLORS = ['#8FB8DE', '#C8A45C'];
  const DEPTH_PARALLAX = [1.35, 1.85];
  function circlePath(g, x, y, r) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
  }

  function initDepthStars() {
    DEPTH_STARS.forEach((layer, layerIndex) => {
      layer.length = 0;
      for (let i = 0; i < DEPTH_COUNTS[layerIndex]; i++) {
        layer.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r: layerIndex ? 1.6 + Math.random() * 0.9 : 1.1 + Math.random() * 0.7,
          phase: Math.random() * Math.PI * 2,
        });
      }
    });
  }

  let width = 0;
  let height = 0;
  let dpr = 1;

  const MAX_DPR = 2;
  const MAX_FRAME_DT = 0.1;

  const LAYER_SPLIT_A = 0.65;
  const LAYER_SPLIT_B = 0.88;
  const LAYER_RADII = [0.65, 1.1, 1.8];
  const LAYER_PARALLAX = [0.03, 0.08, 0.16];

  const STAR_ALPHA_MIN = 0.45;
  const STAR_ALPHA_MAX = 0.9;
  const STAR_ALPHA_BASE = 0.68;
  const STAR_HALO_ABOVE = 0.7;
  const STAR_HALO_RADIUS = 2.8;
  const STAR_HALO_GAIN = 0.35;

  /* Scroll velocity drives trail length only; star heads keep their base size. */
  const SCROLL_WARP_START = 80;
  const SCROLL_WARP_FULL = 12000;
  const SCROLL_WARP_SMOOTH = 12;
  const SCROLL_STREAK_MIN = 12;
  const SCROLL_STREAK_RADIUS = 22;
  const SCROLL_STREAK_FLOOR = 0.35;
  const SCROLL_STREAK_GAIN = 0.65;
  const SCROLL_STREAK_ALPHA = 0.55;
  const SCROLL_STREAK_WIDTH = 0.55;
  const SCROLL_DEPTH_STREAK_MIN = 16;
  const SCROLL_DEPTH_STREAK_RADIUS = 16;

  const DEPTH_ALPHA_BASE = 0.28;
  const DEPTH_ALPHA_AMP = 0.52;
  const DEPTH_PULSE_BASE = 0.7;
  const DEPTH_PULSE_AMP = 0.3;
  const DEPTH_PULSE_SPEED = 0.0018;
  const DEPTH_HALO_RADIUS = 1.9;
  const DEPTH_HALO_ALPHA = 0.18;

  const COMET_OFFSCREEN_MARGIN = 120;
  const COMET_TAIL_WIDTH = 1.6;
  const COMET_HEAD_RADIUS = 1.5;
  const COMET_TAIL_STOP = 0.2;
  const COMET_TAIL_TINT = 0.85;

  const SPEED_AMBIENT = 440;
  const SPEED_AMBIENT_JITTER = 240;
  const SPEED_CLICK = 520;
  const SPEED_CLICK_JITTER = 180;
  const SPEED_SHOWER = 560;
  const SPEED_SHOWER_JITTER = 220;

  const AMBIENT_DELAY_MS = 6000;
  const AMBIENT_DELAY_JITTER_MS = 7000;
  const AMBIENT_GAP_MS = 14000;
  const AMBIENT_GAP_JITTER_MS = 16000;

  const STARS = [];
  const STAR_COUNT = 320;
  const COMETS = [];

  const PALETTE = [
    '#F4EFE3',
    '#C8A45C',
    '#8FB8DE',
    '#F4EFE3',
  ];

  const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let REDUCE = mqReduced.matches;

  function fitCanvas(element, surface) {
    element.width = Math.floor(width * dpr);
    element.height = Math.floor(height * dpr);
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
    surface.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    width = window.innerWidth;
    height = window.innerHeight;

    if (starRenderer) starRenderer.resize(width, height, dpr);
    else if (ctx) fitCanvas(canvas, ctx);

    fitCanvas(cometCanvas, cometCtx);
    fitCanvas(foregroundCanvas, foregroundCtx);
    cometCtx.lineCap = 'round';
    foregroundCtx.lineCap = 'round';
    if (ctx) {
      ctx.lineCap = 'round';
    }

    if (STARS.length === 0) initStars();
    window.__cronousStars = STARS;
    initDepthStars();
  }

  function initStars() {
    STARS.length = 0;
    for (let i = 0; i < STAR_COUNT; i++) {
      const layer = Math.random() < LAYER_SPLIT_A ? 0
        : Math.random() < LAYER_SPLIT_B ? 1 : 2;
      STARS.push({
        x: Math.random() * width,
        y: Math.random() * height,
        baseRadius: LAYER_RADII[layer],
        layer: layer,
        parallax: LAYER_PARALLAX[layer],
        color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
        twinkleSpeed: 0.0004 + Math.random() * 0.0008,
        twinklePhase: Math.random() * Math.PI * 2,
        twinkleAmp: 0.06 + Math.random() * 0.1,
      });
    }
  }

  const COMET_CAP = 18;

  function spawnComet(forcedSpeed, originX, originY) {
    if (REDUCE || document.hidden) return;
    if (COMETS.length >= COMET_CAP) return;
    const startX = originX !== undefined ? originX : Math.random() * (width * 0.8);
    const startY = originY !== undefined ? originY : Math.random() * (height * 0.35);
    const angle = 0.58 + (Math.random() - 0.5) * 0.25;
    const speed = forcedSpeed || (SPEED_AMBIENT + Math.random() * SPEED_AMBIENT_JITTER);
    const length = 90 + Math.random() * 110;

    COMETS.push({
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      length: length,
      alpha: 1,
      decay: 0.85 + Math.random() * 0.45,
      color: Math.random() < 0.45 ? '#f1c66b' : '#a9c9ed',
    });
  }

  const SHOWER_INTERVAL = 60000;
  let nextShowerTime = performance.now() + SHOWER_INTERVAL;

  const SHOWER_TIMERS = [];
  function cancelShowers() {
    while (SHOWER_TIMERS.length) clearTimeout(SHOWER_TIMERS.pop());
  }

  window.createMeteorShower = function (count) {
    if (REDUCE || document.hidden) return false;
    const total = Math.min(count || 7, 14);
    for (let i = 0; i < total; i++) {
      const handle = setTimeout(() => {
        const at = SHOWER_TIMERS.indexOf(handle);
        if (at >= 0) SHOWER_TIMERS.splice(at, 1);
        if (!REDUCE && !document.hidden) spawnComet(SPEED_SHOWER + Math.random() * SPEED_SHOWER_JITTER);
      }, i * 280 + Math.random() * 320);
      SHOWER_TIMERS.push(handle);
    }
    return true;
  };

  let lastClickTime = 0;
  const CLICK_COOLDOWN = 1500;

  document.addEventListener('click', (event) => {
    if (REDUCE) return;
    if (event.target.closest('a, button, input, textarea, select, audio, .chrono-interactive')) return;
    const now = performance.now();
    if (now - lastClickTime < CLICK_COOLDOWN) return;
    lastClickTime = now;

    const originX = Math.max(0, event.clientX - (80 + Math.random() * 60));
    const originY = Math.max(0, event.clientY - (60 + Math.random() * 40));
    spawnComet(SPEED_CLICK + Math.random() * SPEED_CLICK_JITTER, originX, originY);
  }, { passive: true });

  let lastTime = performance.now();
  let lastScrollY = window.scrollY || 0;
  let scrollSpeed = 0;
  let nextAmbientComet = performance.now() + AMBIENT_DELAY_MS + Math.random() * AMBIENT_DELAY_JITTER_MS;

  function drawMain2D(time, scrollY, warp, warpSign) {
    ctx.clearRect(0, 0, width, height);

    const haze = ctx.createRadialGradient(width * 0.5, height * 0.18, 50, width * 0.5, height * 0.35, width * 0.7);
    haze.addColorStop(0, 'rgba(38, 56, 94, 0.28)');
    haze.addColorStop(0.5, 'rgba(18, 25, 49, 0.14)');
    haze.addColorStop(1, 'rgba(7, 10, 23, 0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < STARS.length; i++) {
      const s = STARS[i];
      const factor = LAYER_PARALLAX[s.layer];
      const currentY = (s.y - scrollY * factor) % height;
      const drawY = currentY < 0 ? currentY + height : currentY;

      const alpha = Math.max(STAR_ALPHA_MIN, Math.min(STAR_ALPHA_MAX,
        STAR_ALPHA_BASE + Math.sin(time * s.twinkleSpeed + s.twinklePhase) * s.twinkleAmp));
      const streak = warp * (SCROLL_STREAK_MIN + s.baseRadius * SCROLL_STREAK_RADIUS)
        * (SCROLL_STREAK_FLOOR + (factor / LAYER_PARALLAX[2]) * SCROLL_STREAK_GAIN);
      ctx.fillStyle = s.color;

      if (streak > 0) {
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = alpha * SCROLL_STREAK_ALPHA;
        ctx.lineWidth = SCROLL_STREAK_WIDTH + s.baseRadius * SCROLL_STREAK_WIDTH;
        ctx.beginPath();
        ctx.moveTo(s.x, drawY + warpSign * streak);
        ctx.lineTo(s.x, drawY);
        ctx.stroke();
      }

      ctx.globalAlpha = alpha;
      circlePath(ctx, s.x, drawY, s.baseRadius);
      ctx.fill();

      if (s.layer === 2 && alpha > STAR_HALO_ABOVE) {
        ctx.fillStyle = s.color;
        ctx.globalAlpha = (alpha - STAR_HALO_ABOVE) * STAR_HALO_GAIN;
        circlePath(ctx, s.x, drawY, s.baseRadius * STAR_HALO_RADIUS);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function render(time) {
    const dt = Math.min((time - lastTime) / 1000, MAX_FRAME_DT);
    lastTime = time;

    if (!REDUCE && time >= nextShowerTime) {
      window.createMeteorShower(8);
      nextShowerTime = time + SHOWER_INTERVAL;
    }

    if (!REDUCE && time > nextAmbientComet) {
      spawnComet();
      nextAmbientComet = time + AMBIENT_GAP_MS + Math.random() * AMBIENT_GAP_JITTER_MS;
    }

    const scrollY = window.scrollY || 0;
    const rawSpeed = dt > 0 ? (scrollY - lastScrollY) / dt : 0;
    const blend = Math.min(1, dt * SCROLL_WARP_SMOOTH);
    scrollSpeed += (rawSpeed - scrollSpeed) * blend;
    lastScrollY = scrollY;
    const warp = REDUCE ? 0 : Math.min(1, Math.max(0,
      (Math.abs(scrollSpeed) - SCROLL_WARP_START) / (SCROLL_WARP_FULL - SCROLL_WARP_START)));
    const warpSign = scrollSpeed >= 0 ? 1 : -1;

    if (starRenderer) starRenderer.render(time, scrollY, warp, warpSign);
    else if (ctx) drawMain2D(time, scrollY, warp, warpSign);

    foregroundCtx.clearRect(0, 0, width, height);
    for (let layerIndex = 0; layerIndex < DEPTH_STARS.length; layerIndex++) {
      const stars = DEPTH_STARS[layerIndex];
      const factor = DEPTH_PARALLAX[layerIndex];
      foregroundCtx.fillStyle = DEPTH_COLORS[layerIndex];
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const currentY = (s.y - scrollY * factor) % height;
        const drawY = currentY < 0 ? currentY + height : currentY;
        const alpha = DEPTH_ALPHA_BASE + DEPTH_ALPHA_AMP
          * (DEPTH_PULSE_BASE + DEPTH_PULSE_AMP * Math.sin(time * DEPTH_PULSE_SPEED + s.phase));
        const streak = warp * (SCROLL_DEPTH_STREAK_MIN + s.r * SCROLL_DEPTH_STREAK_RADIUS)
          * (SCROLL_STREAK_FLOOR + (factor / DEPTH_PARALLAX[1]) * SCROLL_STREAK_GAIN);

        if (streak > 0) {
          foregroundCtx.strokeStyle = DEPTH_COLORS[layerIndex];
          foregroundCtx.globalAlpha = alpha * SCROLL_STREAK_ALPHA;
          foregroundCtx.lineWidth = SCROLL_STREAK_WIDTH + s.r * SCROLL_STREAK_WIDTH;
          foregroundCtx.beginPath();
          foregroundCtx.moveTo(s.x, drawY + warpSign * streak);
          foregroundCtx.lineTo(s.x, drawY);
          foregroundCtx.stroke();
        }

        foregroundCtx.globalAlpha = alpha;
        circlePath(foregroundCtx, s.x, drawY, s.r);
        foregroundCtx.fill();
        foregroundCtx.globalAlpha = alpha * DEPTH_HALO_ALPHA;
        circlePath(foregroundCtx, s.x, drawY, s.r * DEPTH_HALO_RADIUS);
        foregroundCtx.fill();
      }
    }
    foregroundCtx.globalAlpha = 1;

    cometCtx.clearRect(0, 0, width, height);
    for (let i = COMETS.length - 1; i >= 0; i--) {
      const c = COMETS[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.alpha -= c.decay * dt;

      if (c.alpha <= 0 || c.x > width + COMET_OFFSCREEN_MARGIN || c.y > height + COMET_OFFSCREEN_MARGIN) {
        COMETS.splice(i, 1);
        continue;
      }

      const tailX = c.x - (c.vx / Math.hypot(c.vx, c.vy)) * c.length;
      const tailY = c.y - (c.vy / Math.hypot(c.vx, c.vy)) * c.length;

      const grad = cometCtx.createLinearGradient(c.x, c.y, tailX, tailY);
      grad.addColorStop(0, `rgba(255, 255, 255, ${c.alpha})`);
      grad.addColorStop(COMET_TAIL_STOP, c.color === '#C8A45C'
        ? `rgba(200, 164, 92, ${c.alpha * COMET_TAIL_TINT})`
        : `rgba(143, 184, 222, ${c.alpha * COMET_TAIL_TINT})`);
      grad.addColorStop(1, 'rgba(7, 10, 18, 0)');

      cometCtx.lineWidth = COMET_TAIL_WIDTH;
      cometCtx.strokeStyle = grad;
      cometCtx.beginPath();
      cometCtx.moveTo(c.x, c.y);
      cometCtx.lineTo(tailX, tailY);
      cometCtx.stroke();

      cometCtx.fillStyle = `rgba(255, 255, 255, ${c.alpha})`;
      circlePath(cometCtx, c.x, c.y, COMET_HEAD_RADIUS);
      cometCtx.fill();
    }
  }

  let rafId = 0;
  let running = false;

  const STATIC_TIME = 42000;

  function paintStatic() {
    const saved = REDUCE;
    REDUCE = true;
    render(STATIC_TIME);
    REDUCE = saved;
  }

  function loop(t) {
    if (!running) return;
    render(t);
    rafId = requestAnimationFrame(loop);
  }

  function start() {
    if (running) return;
    if (document.hidden) return;
    if (REDUCE) { paintStatic(); return; }
    running = true;
    lastTime = performance.now();
    lastScrollY = window.scrollY || 0;
    scrollSpeed = 0;
    rafId = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stop(); cancelShowers(); } else start();
  });

  window.addEventListener('resize', () => {
    resize();
    if (!running) paintStatic();
  }, { passive: true });
  resize();

  const onPrefChange = () => {
    REDUCE = mqReduced.matches;
    stop();
    if (REDUCE) {
      cancelShowers();
      COMETS.length = 0;
      paintStatic();
    } else {
      start();
    }
  };
  if (mqReduced.addEventListener) mqReduced.addEventListener('change', onPrefChange);
  else if (mqReduced.addListener) mqReduced.addListener(onPrefChange);

  start();

  /*
   * Minimal WebGL renderer for the main star field.
   *
   * The GPU does the per-pixel part: a flat anti-aliased disc for each star,
   * a larger low-alpha disc for the rare foreground stars, and alpha-blended
   * vertical quads for the scroll streaks. The static haze is uploaded as a
   * texture once per resize. Geometry is rebuilt on the CPU only because these
   * are a few hundred sprites; the expensive path/raster work is gone.
   */
  function createStarRenderer(element) {
    let gl = null;
    try {
      gl = element.getContext('webgl', {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        powerPreference: 'low-power'
      });
    } catch (e) {
      gl = null;
    }
    if (!gl) return null;

    /* Software WebGL is slower than Canvas 2D for a handful of sprites on
       several machines, so keep the fallback when the browser is clearly
       using a software rasteriser. Hardware drivers are not affected. */
    let rendererName = '';
    try {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      rendererName = debugInfo
        ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
        : '';
    } catch (e) {
      rendererName = '';
    }
    if (/swiftshader|llvmpipe|software|basic render/i.test(rendererName)) {
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return null;
    }

    function compile(type, source) {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    }

    function link(vertexSource, fragmentSource) {
      const vertex = compile(gl.VERTEX_SHADER, vertexSource);
      const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
      if (!vertex || !fragment) {
        if (vertex) gl.deleteShader(vertex);
        if (fragment) gl.deleteShader(fragment);
        return null;
      }
      const program = gl.createProgram();
      if (!program) {
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        return null;
      }
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        return null;
      }
      return program;
    }

    const pointVertex = [
      'attribute vec2 a_pos;',
      'attribute float a_size;',
      'attribute vec4 a_color;',
      'uniform vec2 u_res;',
      'uniform float u_dpr;',
      'varying vec4 v_color;',
      'void main() {',
      '  vec2 p = a_pos / u_res;',
      '  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);',
      '  gl_PointSize = max(1.0, a_size * u_dpr);',
      '  v_color = a_color;',
      '}'
    ].join('\n');

    const pointFragment = [
      'precision mediump float;',
      'varying vec4 v_color;',
      'void main() {',
      '  vec2 uv = gl_PointCoord * 2.0 - 1.0;',
      '  float d = length(uv);',
      '  float edge = 1.0 - smoothstep(0.82, 1.0, d);',
      '  if (edge <= 0.001) discard;',
      '  float alpha = v_color.a * edge;',
      '  gl_FragColor = vec4(v_color.rgb * alpha, alpha);',
      '}'
    ].join('\n');

    const lineVertex = [
      'attribute vec2 a_pos;',
      'attribute vec4 a_color;',
      'uniform vec2 u_res;',
      'varying vec4 v_color;',
      'void main() {',
      '  vec2 p = a_pos / u_res;',
      '  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);',
      '  v_color = a_color;',
      '}'
    ].join('\n');

    const lineFragment = [
      'precision mediump float;',
      'varying vec4 v_color;',
      'void main() {',
      '  gl_FragColor = vec4(v_color.rgb * v_color.a, v_color.a);',
      '}'
    ].join('\n');

    const hazeVertex = [
      'attribute vec2 a_pos;',
      'attribute vec2 a_uv;',
      'varying vec2 v_uv;',
      'void main() {',
      '  gl_Position = vec4(a_pos, 0.0, 1.0);',
      '  v_uv = a_uv;',
      '}'
    ].join('\n');

    const hazeFragment = [
      'precision mediump float;',
      'uniform sampler2D u_tex;',
      'varying vec2 v_uv;',
      'void main() {',
      '  gl_FragColor = texture2D(u_tex, v_uv);',
      '}'
    ].join('\n');

    const pointProgram = link(pointVertex, pointFragment);
    const lineProgram = link(lineVertex, lineFragment);
    const hazeProgram = link(hazeVertex, hazeFragment);
    if (!pointProgram || !lineProgram || !hazeProgram) {
      if (pointProgram) gl.deleteProgram(pointProgram);
      if (lineProgram) gl.deleteProgram(lineProgram);
      if (hazeProgram) gl.deleteProgram(hazeProgram);
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return null;
    }

    const pointAttribs = {
      pos: gl.getAttribLocation(pointProgram, 'a_pos'),
      size: gl.getAttribLocation(pointProgram, 'a_size'),
      color: gl.getAttribLocation(pointProgram, 'a_color')
    };
    const lineAttribs = {
      pos: gl.getAttribLocation(lineProgram, 'a_pos'),
      color: gl.getAttribLocation(lineProgram, 'a_color')
    };
    const hazeAttribs = {
      pos: gl.getAttribLocation(hazeProgram, 'a_pos'),
      uv: gl.getAttribLocation(hazeProgram, 'a_uv')
    };
    const pointUniforms = {
      res: gl.getUniformLocation(pointProgram, 'u_res'),
      dpr: gl.getUniformLocation(pointProgram, 'u_dpr')
    };
    const lineUniforms = { res: gl.getUniformLocation(lineProgram, 'u_res') };
    const hazeUniforms = { tex: gl.getUniformLocation(hazeProgram, 'u_tex') };
    if (pointAttribs.pos < 0 || pointAttribs.size < 0 || pointAttribs.color < 0 ||
        lineAttribs.pos < 0 || lineAttribs.color < 0 ||
        hazeAttribs.pos < 0 || hazeAttribs.uv < 0 ||
        !pointUniforms.res || !pointUniforms.dpr || !lineUniforms.res || !hazeUniforms.tex) {
      gl.deleteProgram(pointProgram);
      gl.deleteProgram(lineProgram);
      gl.deleteProgram(hazeProgram);
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return null;
    }

    const MAX_POINTS = 1024;
    const MAX_LINE_VERTS = 2048;
    const pointData = new Float32Array(MAX_POINTS * 7);
    const lineData = new Float32Array(MAX_LINE_VERTS * 6);
    const hazeQuad = new Float32Array([
      -1, -1, 0, 0,
       1, -1, 1, 0,
      -1,  1, 0, 1,
      -1,  1, 0, 1,
       1, -1, 1, 0,
       1,  1, 1, 1
    ]);

    function makeBuffer(data, usage) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
      return buffer;
    }

    const pointBuffer = makeBuffer(pointData.byteLength, gl.DYNAMIC_DRAW);
    const lineBuffer = makeBuffer(lineData.byteLength, gl.DYNAMIC_DRAW);
    const hazeBuffer = makeBuffer(hazeQuad, gl.STATIC_DRAW);
    const hazeTexture = gl.createTexture();
    let hazeCanvas = null;
    let hazeCtx = null;

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    let viewWidth = 1;
    let viewHeight = 1;
    let viewDpr = 1;
    let pointCount = 0;
    let lineCount = 0;

    const colorCache = Object.create(null);
    function rgbFor(color) {
      let rgb = colorCache[color];
      if (rgb) return rgb;
      const hex = color.replace('#', '');
      const value = hex.length === 3
        ? hex.split('').map((part) => parseInt(part + part, 16)).join('')
        : hex;
      rgb = [
        parseInt(value.slice(0, 2), 16) / 255,
        parseInt(value.slice(2, 4), 16) / 255,
        parseInt(value.slice(4, 6), 16) / 255
      ];
      colorCache[color] = rgb;
      return rgb;
    }

    function pushPoint(x, y, size, rgb, alpha) {
      if (pointCount >= MAX_POINTS) return;
      const i = pointCount * 7;
      pointData[i] = x;
      pointData[i + 1] = y;
      pointData[i + 2] = size;
      pointData[i + 3] = rgb[0];
      pointData[i + 4] = rgb[1];
      pointData[i + 5] = rgb[2];
      pointData[i + 6] = alpha;
      pointCount++;
    }

    function pushLineQuad(x, y0, y1, width, rgb, alpha) {
      if (lineCount + 6 > MAX_LINE_VERTS) return;
      const half = width * 0.5;
      const left = x - half;
      const right = x + half;
      let i = lineCount * 6;
      function vertex(px, py) {
        lineData[i++] = px;
        lineData[i++] = py;
        lineData[i++] = rgb[0];
        lineData[i++] = rgb[1];
        lineData[i++] = rgb[2];
        lineData[i++] = alpha;
      }
      vertex(left, y0);
      vertex(right, y0);
      vertex(left, y1);
      vertex(right, y0);
      vertex(right, y1);
      vertex(left, y1);
      lineCount += 6;
    }

    function updateHaze() {
      if (!hazeTexture) return;
      const hw = Math.max(1, Math.floor(viewWidth * 0.5));
      const hh = Math.max(1, Math.floor(viewHeight * 0.5));
      if (!hazeCanvas) {
        hazeCanvas = document.createElement('canvas');
        hazeCtx = hazeCanvas.getContext('2d');
      }
      hazeCanvas.width = hw;
      hazeCanvas.height = hh;
      const sx = hw / viewWidth;
      const sy = hh / viewHeight;
      hazeCtx.setTransform(sx, 0, 0, sy, 0, 0);
      hazeCtx.clearRect(0, 0, viewWidth, viewHeight);
      const haze = hazeCtx.createRadialGradient(
        viewWidth * 0.5, viewHeight * 0.18, 50,
        viewWidth * 0.5, viewHeight * 0.35, viewWidth * 0.7
      );
      haze.addColorStop(0, 'rgba(38, 56, 94, 0.28)');
      haze.addColorStop(0.5, 'rgba(18, 25, 49, 0.14)');
      haze.addColorStop(1, 'rgba(7, 10, 23, 0)');
      hazeCtx.fillStyle = haze;
      hazeCtx.fillRect(0, 0, viewWidth, viewHeight);

      gl.bindTexture(gl.TEXTURE_2D, hazeTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, hazeCanvas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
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

    function bindLineAttribs() {
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
      gl.enableVertexAttribArray(lineAttribs.pos);
      gl.vertexAttribPointer(lineAttribs.pos, 2, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(lineAttribs.color);
      gl.vertexAttribPointer(lineAttribs.color, 4, gl.FLOAT, false, 24, 8);
    }

    function render(time, scrollY, warp, warpSign) {
      if (!gl || gl.isContextLost()) return;
      if (viewWidth < 1 || viewHeight < 1) return;

      gl.viewport(0, 0, element.width, element.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      pointCount = 0;
      lineCount = 0;

      for (let i = 0; i < STARS.length; i++) {
        const s = STARS[i];
        const factor = LAYER_PARALLAX[s.layer];
        const currentY = (s.y - scrollY * factor) % viewHeight;
        const drawY = currentY < 0 ? currentY + viewHeight : currentY;
        const alpha = Math.max(STAR_ALPHA_MIN, Math.min(STAR_ALPHA_MAX,
          STAR_ALPHA_BASE + Math.sin(time * s.twinkleSpeed + s.twinklePhase) * s.twinkleAmp));
        const rgb = rgbFor(s.color);
        const streak = warp * (SCROLL_STREAK_MIN + s.baseRadius * SCROLL_STREAK_RADIUS)
          * (SCROLL_STREAK_FLOOR + (factor / LAYER_PARALLAX[2]) * SCROLL_STREAK_GAIN);

        if (streak > 0) {
          pushLineQuad(
            s.x,
            drawY,
            drawY + warpSign * streak,
            SCROLL_STREAK_WIDTH + s.baseRadius * SCROLL_STREAK_WIDTH,
            rgb,
            alpha * SCROLL_STREAK_ALPHA
          );
        }

        pushPoint(s.x, drawY, s.baseRadius * 2, rgb, alpha);

        if (s.layer === 2 && alpha > STAR_HALO_ABOVE) {
          pushPoint(
            s.x,
            drawY,
            s.baseRadius * 2 * STAR_HALO_RADIUS,
            rgb,
            (alpha - STAR_HALO_ABOVE) * STAR_HALO_GAIN
          );
        }
      }

      /* Haze first; it is opaque only in the middle and therefore blends over
         the page background without hiding the stars. */
      gl.useProgram(hazeProgram);
      gl.bindBuffer(gl.ARRAY_BUFFER, hazeBuffer);
      gl.enableVertexAttribArray(hazeAttribs.pos);
      gl.vertexAttribPointer(hazeAttribs.pos, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(hazeAttribs.uv);
      gl.vertexAttribPointer(hazeAttribs.uv, 2, gl.FLOAT, false, 16, 8);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, hazeTexture);
      gl.uniform1i(hazeUniforms.tex, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (lineCount) {
        gl.useProgram(lineProgram);
        bindLineAttribs();
        gl.uniform2f(lineUniforms.res, viewWidth, viewHeight);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineData.subarray(0, lineCount * 6));
        gl.drawArrays(gl.TRIANGLES, 0, lineCount);
      }

      if (pointCount) {
        gl.useProgram(pointProgram);
        bindPointAttribs();
        gl.uniform2f(pointUniforms.res, viewWidth, viewHeight);
        gl.uniform1f(pointUniforms.dpr, viewDpr);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, pointData.subarray(0, pointCount * 7));
        gl.drawArrays(gl.POINTS, 0, pointCount);
      }
    }

    function resize(nextWidth, nextHeight, nextDpr) {
      viewWidth = Math.max(1, nextWidth);
      viewHeight = Math.max(1, nextHeight);
      viewDpr = Math.max(1, nextDpr);
      element.width = Math.floor(viewWidth * viewDpr);
      element.height = Math.floor(viewHeight * viewDpr);
      element.style.width = `${viewWidth}px`;
      element.style.height = `${viewHeight}px`;
      if (!gl || gl.isContextLost()) return;
      gl.viewport(0, 0, element.width, element.height);
      updateHaze();
    }

    return { render: render, resize: resize };
  }
})();
