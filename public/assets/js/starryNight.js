// Modern Celestial Sky Canvas: deep field parallax, multi-layer twinkling stars, nebula clouds, and smooth orbital meteors
(function () {
  const canvas = document.getElementById('starryNight');
  const cometCanvas = document.getElementById('cometNight');
  const foregroundCanvas = document.getElementById('starryForeground');
  if (!canvas || !cometCanvas || !foregroundCanvas) return;

  const ctx = canvas.getContext('2d');
  const cometCtx = cometCanvas.getContext('2d');
  const foregroundCtx = foregroundCanvas.getContext('2d');

  // Exactly two foreground populations share one canvas and two parallax speeds.
  const DEPTH_STARS = [[], []];
  const DEPTH_COUNTS = [15, 9];
  const DEPTH_COLORS = ['#8FB8DE', '#C8A45C'];   // page signal / brass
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

  // Star catalog
  const STARS = [];
  const STAR_COUNT = 320;
  const COMETS = [];

  // Colours come from the page's own tokens so the sky belongs to the design
  // rather than sitting on top of it.
  const PALETTE = [
    '#F4EFE3', // ivory
    '#C8A45C', // brass
    '#8FB8DE', // signal
    '#F4EFE3',
  ];

  /* Runtime-mutable: the sky must stop moving the moment the preference
     changes, without a reload. */
  const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let REDUCE = mqReduced.matches;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    cometCanvas.width = Math.floor(width * dpr);
    cometCanvas.height = Math.floor(height * dpr);
    cometCanvas.style.width = `${width}px`;
    cometCanvas.style.height = `${height}px`;
    cometCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    foregroundCanvas.width = Math.floor(width * dpr);
    foregroundCanvas.height = Math.floor(height * dpr);
    foregroundCanvas.style.width = `${width}px`;
    foregroundCanvas.style.height = `${height}px`;
    foregroundCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (STARS.length === 0) initStars();
    initDepthStars();
  }

  function initStars() {
    STARS.length = 0;
    for (let i = 0; i < STAR_COUNT; i++) {
      const layer = Math.random() < 0.65 ? 0 : Math.random() < 0.88 ? 1 : 2;
      STARS.push({
        x: Math.random() * width,
        y: Math.random() * height,
        baseRadius: layer === 0 ? 0.65 : layer === 1 ? 1.1 : 1.8,
        layer: layer, // 0: distant (slow parallax), 1: mid, 2: close
        color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
        twinkleSpeed: 0.0004 + Math.random() * 0.0008,
        twinklePhase: Math.random() * Math.PI * 2,
        twinkleAmp: 0.06 + Math.random() * 0.1,
      });
    }
  }

  // Smooth meteor/comet engine
  const COMET_CAP = 18;                 // defensive: never let trails accumulate

  function spawnComet(forcedSpeed, originX, originY) {
    if (REDUCE || document.hidden) return;      // never spawn into a paused scene
    if (COMETS.length >= COMET_CAP) return;     // bounded population
    const startX = originX !== undefined ? originX : Math.random() * (width * 0.8);
    const startY = originY !== undefined ? originY : Math.random() * (height * 0.35);
    const angle = 0.58 + (Math.random() - 0.5) * 0.25; // ~33 degrees
    const speed = forcedSpeed || (440 + Math.random() * 240); // px per second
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

  // Periodic meteor shower: exactly every 1 minute (60,000 ms)
  const SHOWER_INTERVAL = 60000;
  let nextShowerTime = performance.now() + SHOWER_INTERVAL;

  /* Shower timeouts are OWNED. A staggered shower can otherwise keep firing
     after the user hides the tab or enables reduced motion, so every handle is
     tracked and cancelled together. */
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
        if (at >= 0) SHOWER_TIMERS.splice(at, 1);      // fired: release the handle
        if (!REDUCE && !document.hidden) spawnComet(560 + Math.random() * 220);
      }, i * 280 + Math.random() * 320);
      SHOWER_TIMERS.push(handle);
    }
    return true;
  };

  // Click interaction: spawns exactly 1 meteor/comet originating near click point with a 1.5s cooldown
  let lastClickTime = 0;
  const CLICK_COOLDOWN = 1500;

  document.addEventListener('click', (event) => {
    if (REDUCE) return;
    if (event.target.closest('a, button, input, textarea, select, audio, .chrono-interactive')) return;
    const now = performance.now();
    if (now - lastClickTime < CLICK_COOLDOWN) return;
    lastClickTime = now;
    
    // Spawn 1 meteor near the click location with slight upward-left trajectory origin
    const originX = Math.max(0, event.clientX - (80 + Math.random() * 60));
    const originY = Math.max(0, event.clientY - (60 + Math.random() * 40));
    spawnComet(520 + Math.random() * 180, originX, originY);
  }, { passive: true });

  // Render loop
  let lastTime = performance.now();
  let nextAmbientComet = performance.now() + 6000 + Math.random() * 7000;

  function render(time) {
    const dt = Math.min((time - lastTime) / 1000, 0.1);
    lastTime = time;

    // Trigger scheduled meteor shower every 1 minute
    if (!REDUCE && time >= nextShowerTime) {
      window.createMeteorShower(8);
      nextShowerTime = time + SHOWER_INTERVAL;
    }

    // Occasional subtle ambient comet between showers
    if (!REDUCE && time > nextAmbientComet) {
      spawnComet();
      nextAmbientComet = time + 14000 + Math.random() * 16000;
    }

    // Dynamic scroll offset
    const scrollY = window.scrollY || 0;

    // Clear sky
    ctx.clearRect(0, 0, width, height);

    // Subtle celestial gradient haze
    const haze = ctx.createRadialGradient(width * 0.5, height * 0.18, 50, width * 0.5, height * 0.35, width * 0.7);
    haze.addColorStop(0, 'rgba(38, 56, 94, 0.28)');
    haze.addColorStop(0.5, 'rgba(18, 25, 49, 0.14)');
    haze.addColorStop(1, 'rgba(7, 10, 23, 0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < STARS.length; i++) {
      const s = STARS[i];
      const factor = s.layer === 0 ? 0.03 : s.layer === 1 ? 0.08 : 0.16;
      const currentY = (s.y - scrollY * factor) % height;
      const drawY = currentY < 0 ? currentY + height : currentY;

      const alpha = Math.max(0.45, Math.min(0.9, 0.68 + Math.sin(time * s.twinkleSpeed + s.twinklePhase) * s.twinkleAmp));
      ctx.fillStyle = s.color;
      ctx.globalAlpha = alpha;

      ctx.beginPath();
      ctx.arc(s.x, drawY, s.baseRadius, 0, Math.PI * 2);
      ctx.fill();

      if (s.layer === 2 && alpha > 0.7) {
        ctx.fillStyle = s.color;
        ctx.globalAlpha = (alpha - 0.7) * 0.35;
        ctx.beginPath();
        ctx.arc(s.x, drawY, s.baseRadius * 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Foreground depth: stars drift FASTER than the scrolling DOM (parallax > 1),
    // so the overlay visually overtakes text rather than sitting behind it.
    foregroundCtx.clearRect(0, 0, width, height);
    for (let layerIndex = 0; layerIndex < DEPTH_STARS.length; layerIndex++) {
      const stars = DEPTH_STARS[layerIndex];
      const factor = DEPTH_PARALLAX[layerIndex];
      foregroundCtx.fillStyle = DEPTH_COLORS[layerIndex];
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const currentY = (s.y - scrollY * factor) % height;
        const drawY = currentY < 0 ? currentY + height : currentY;
        const alpha = 0.28 + 0.52 * (0.7 + 0.3 * Math.sin(time * 0.0018 + s.phase));
        foregroundCtx.globalAlpha = alpha;
        foregroundCtx.beginPath();
        foregroundCtx.arc(s.x, drawY, s.r, 0, Math.PI * 2);
        foregroundCtx.fill();
        foregroundCtx.globalAlpha = alpha * 0.18;
        foregroundCtx.beginPath();
        foregroundCtx.arc(s.x, drawY, s.r * 1.9, 0, Math.PI * 2);
        foregroundCtx.fill();
      }
    }
    foregroundCtx.globalAlpha = 1;

    // Draw comets
    cometCtx.clearRect(0, 0, width, height);
    for (let i = COMETS.length - 1; i >= 0; i--) {
      const c = COMETS[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.alpha -= c.decay * dt;

      if (c.alpha <= 0 || c.x > width + 120 || c.y > height + 120) {
        COMETS.splice(i, 1);
        continue;
      }

      const tailX = c.x - (c.vx / Math.hypot(c.vx, c.vy)) * c.length;
      const tailY = c.y - (c.vy / Math.hypot(c.vx, c.vy)) * c.length;

      const grad = cometCtx.createLinearGradient(c.x, c.y, tailX, tailY);
      grad.addColorStop(0, `rgba(255, 255, 255, ${c.alpha})`);
      grad.addColorStop(0.2, c.color === '#C8A45C' ? `rgba(200, 164, 92, ${c.alpha * 0.85})` : `rgba(143, 184, 222, ${c.alpha * 0.85})`);
        grad.addColorStop(1, 'rgba(7, 10, 18, 0)');

      cometCtx.lineWidth = 1.6;
      cometCtx.strokeStyle = grad;
      cometCtx.beginPath();
      cometCtx.moveTo(c.x, c.y);
      cometCtx.lineTo(tailX, tailY);
      cometCtx.stroke();

      // Core head
      cometCtx.fillStyle = `rgba(255, 255, 255, ${c.alpha})`;
      cometCtx.beginPath();
      cometCtx.arc(c.x, c.y, 1.5, 0, Math.PI * 2);
      cometCtx.fill();
    }
  }

  /* ── Lifecycle ────────────────────────────────────────────────────────────
     This renderer previously re-armed its own RAF unconditionally and ignored
     prefers-reduced-motion completely: measured 39,235 sky paints over 2s with
     reduced motion ON, which is MORE than the 23,637 it does when allowed to
     animate. It also repainted the full sky at full rate while scrolled out of
     view (23,637 -> 24,634). Both are fixed here.

     The sky is ambient: when motion is unwelcome, paint one honest static frame
     and stop. No twinkle, no comets, no showers, no endless loop. */
  let rafId = 0;
  let running = false;

  /* One static frame, drawn with a fixed time so twinkle resolves to a stable
     pattern rather than an arbitrary instant. */
  /* Fixed timestamp so the twinkle resolves to one stable pattern: the sky looks
     intentionally still rather than frozen at an arbitrary instant. */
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
    lastTime = performance.now();        // fresh baseline: no huge delta on resume
    rafId = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stop(); cancelShowers(); } else start();
  });

  /* Resizing an initialised canvas resets its bitmap, and under reduced motion no
     loop is running to repaint it: measured sky coverage 99.69% -> 0% after one
     resize. Re-paint the static frame whenever the sky is idle. */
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
      COMETS.length = 0;                 // drop in-flight trails
      paintStatic();
    } else {
      start();
    }
  };
  if (mqReduced.addEventListener) mqReduced.addEventListener('change', onPrefChange);
  else if (mqReduced.addListener) mqReduced.addListener(onPrefChange);

  start();
})();
