// Modern Celestial Sky Canvas: deep field parallax, multi-layer twinkling stars, nebula clouds, and smooth orbital meteors
(function () {
  const canvas = document.getElementById('starryNight');
  const cometCanvas = document.getElementById('cometNight');
  if (!canvas || !cometCanvas) return;

  const ctx = canvas.getContext('2d');
  const cometCtx = cometCanvas.getContext('2d');

  let width = 0;
  let height = 0;
  let dpr = 1;

  // Star catalog
  const STARS = [];
  const STAR_COUNT = 320;
  const COMETS = [];

  // Star definition: depth layer (0 = distant, 1 = mid, 2 = near), spectral color, coordinates, pulse phase
  const PALETTE = [
    '#ffffff', // Crisp white
    '#f7e8b6', // Warm celestial gold
    '#c8dbf8', // Distant starlight cyan
    '#dfc7ff', // Soft violet
  ];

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

    if (STARS.length === 0) initStars();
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
  function spawnComet(forcedSpeed) {
    const startX = Math.random() * (width * 0.8);
    const startY = Math.random() * (height * 0.3);
    const angle = 0.58 + (Math.random() - 0.5) * 0.25; // ~33 degrees
    const speed = forcedSpeed || (420 + Math.random() * 260); // px per second
    const length = 90 + Math.random() * 110;

    COMETS.push({
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      length: length,
      alpha: 1,
      decay: 0.85 + Math.random() * 0.45, // fades out per second
      color: Math.random() < 0.4 ? '#f1c66b' : '#a9c9ed',
    });
  }

  let lastManualShower = 0;
  const manualCooldown = 4000;

  window.createMeteorShower = function (count) {
    const now = performance.now();
    if (now - lastManualShower < manualCooldown) return false;
    lastManualShower = now;
    const total = Math.min(count || 6, 12);
    for (let i = 0; i < total; i++) {
      setTimeout(() => spawnComet(540 + Math.random() * 200), i * 320 + Math.random() * 400);
    }
    return true;
  };

  // A quiet click summons a small, rate-limited shower. Interactive controls remain untouched.
  document.addEventListener('click', (event) => {
    if (event.target.closest('a, button, input, textarea, select, audio')) return;
    window.createMeteorShower(5);
  }, { passive: true });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target === document.body) window.createMeteorShower(5);
  });

  // Render loop
  let lastTime = performance.now();
  let nextCometTime = performance.now() + 4000 + Math.random() * 6000;

  function render(time) {
    requestAnimationFrame(render);
    const dt = Math.min((time - lastTime) / 1000, 0.1);
    lastTime = time;

    // Auto comet spawner
    if (time > nextCometTime) {
      spawnComet();
      nextCometTime = time + 9000 + Math.random() * 14000;
    }

    // Dynamic scroll offset without jerking or clipping
    const scrollY = window.scrollY || 0;

    // Draw deep stars
    ctx.clearRect(0, 0, width, height);

    // Subtle celestial gradient haze at center-top
    const haze = ctx.createRadialGradient(width * 0.5, height * 0.15, 40, width * 0.5, height * 0.35, width * 0.7);
    haze.addColorStop(0, 'rgba(38, 56, 94, 0.28)');
    haze.addColorStop(0.5, 'rgba(18, 25, 49, 0.14)');
    haze.addColorStop(1, 'rgba(7, 10, 23, 0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < STARS.length; i++) {
      const s = STARS[i];
      // Parallax factor depends strictly on depth layer
      const factor = s.layer === 0 ? 0.03 : s.layer === 1 ? 0.08 : 0.16;
      // Wrap coordinates gracefully so stars never vanish on deep scroll
      const currentY = (s.y - scrollY * factor) % height;
      const drawY = currentY < 0 ? currentY + height : currentY;

      const alpha = Math.max(0.45, Math.min(0.9, 0.68 + Math.sin(time * s.twinkleSpeed + s.twinklePhase) * s.twinkleAmp));
      ctx.fillStyle = s.color;
      ctx.globalAlpha = alpha;

      ctx.beginPath();
      ctx.arc(s.x, drawY, s.baseRadius, 0, Math.PI * 2);
      ctx.fill();

      // Halo for the largest primary stars
      if (s.layer === 2 && alpha > 0.7) {
        ctx.fillStyle = s.color;
        ctx.globalAlpha = (alpha - 0.7) * 0.35;
        ctx.beginPath();
        ctx.arc(s.x, drawY, s.baseRadius * 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Draw comets
    cometCtx.clearRect(0, 0, width, height);
    for (let i = COMETS.length - 1; i >= 0; i--) {
      const c = COMETS[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.alpha -= c.decay * dt;

      if (c.alpha <= 0 || c.x > width + 100 || c.y > height + 100) {
        COMETS.splice(i, 1);
        continue;
      }

      const tailX = c.x - (c.vx / Math.hypot(c.vx, c.vy)) * c.length;
      const tailY = c.y - (c.vy / Math.hypot(c.vx, c.vy)) * c.length;

      const grad = cometCtx.createLinearGradient(c.x, c.y, tailX, tailY);
      grad.addColorStop(0, `rgba(255, 255, 255, ${c.alpha})`);
      grad.addColorStop(0.2, c.color === '#f1c66b' ? `rgba(241, 198, 107, ${c.alpha * 0.85})` : `rgba(169, 201, 237, ${c.alpha * 0.85})`);
      grad.addColorStop(1, 'rgba(7, 10, 23, 0)');

      cometCtx.lineWidth = 1.6;
      cometCtx.strokeStyle = grad;
      cometCtx.beginPath();
      cometCtx.moveTo(c.x, c.y);
      cometCtx.lineTo(tailX, tailY);
      cometCtx.stroke();

      // Head
      cometCtx.fillStyle = `rgba(255, 255, 255, ${c.alpha})`;
      cometCtx.beginPath();
      cometCtx.arc(c.x, c.y, 1.4, 0, Math.PI * 2);
      cometCtx.fill();
    }
  }

  window.addEventListener('resize', resize, { passive: true });
  resize();
  requestAnimationFrame(render);
})();
