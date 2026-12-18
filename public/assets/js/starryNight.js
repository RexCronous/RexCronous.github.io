(function () {
  const canvas = document.getElementById('starryNight');
  const cometCanvas = document.getElementById('cometNight');
  const foregroundCanvas = document.getElementById('starryForeground');
  if (!canvas || !cometCanvas || !foregroundCanvas) return;

  const ctx = canvas.getContext('2d');
  const cometCtx = cometCanvas.getContext('2d');
  const foregroundCtx = foregroundCanvas.getContext('2d');

  const DEPTH_STARS = [[], []];
  const DEPTH_COUNTS = [15, 9];
  const DEPTH_COLORS = ['#8FB8DE', '#C8A45C'];
  const DEPTH_PARALLAX = [1.35, 1.85];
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

    fitCanvas(canvas, ctx);
    fitCanvas(cometCanvas, cometCtx);
    fitCanvas(foregroundCanvas, foregroundCtx);

    if (STARS.length === 0) initStars();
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
  let nextAmbientComet = performance.now() + AMBIENT_DELAY_MS + Math.random() * AMBIENT_DELAY_JITTER_MS;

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
      ctx.fillStyle = s.color;
      ctx.globalAlpha = alpha;

      ctx.beginPath();
      ctx.arc(s.x, drawY, s.baseRadius, 0, Math.PI * 2);
      ctx.fill();

      if (s.layer === 2 && alpha > STAR_HALO_ABOVE) {
        ctx.fillStyle = s.color;
        ctx.globalAlpha = (alpha - STAR_HALO_ABOVE) * STAR_HALO_GAIN;
        ctx.beginPath();
        ctx.arc(s.x, drawY, s.baseRadius * STAR_HALO_RADIUS, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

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
        foregroundCtx.globalAlpha = alpha;
        foregroundCtx.beginPath();
        foregroundCtx.arc(s.x, drawY, s.r, 0, Math.PI * 2);
        foregroundCtx.fill();
        foregroundCtx.globalAlpha = alpha * DEPTH_HALO_ALPHA;
        foregroundCtx.beginPath();
        foregroundCtx.arc(s.x, drawY, s.r * DEPTH_HALO_RADIUS, 0, Math.PI * 2);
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
      cometCtx.beginPath();
      cometCtx.arc(c.x, c.y, COMET_HEAD_RADIUS, 0, Math.PI * 2);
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
})();
