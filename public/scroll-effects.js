// Chronometer Observatory runtime: epoch tracking, clock driver, scroll-reactive container
(function () {
  const railFill = document.getElementById('hudTrackerFill');
  const sectorLabel = document.getElementById('clockSectorLabel');
  const epochItems = document.querySelectorAll('.epoch-rail li');

  // Chronometer horology clock driver (smooth, high-precision astronomical time)
  const hHand = document.getElementById('chronoHour');
  const mHand = document.getElementById('chronoMin');
  const sHand = document.getElementById('chronoSec');

  function tickClock() {
    const now = new Date();
    const ms = now.getMilliseconds();
    const s = now.getSeconds() + ms / 1000;
    const m = now.getMinutes() + s / 60;
    const h = (now.getHours() % 12) + m / 60;

    if (sHand) sHand.style.transform = `translateX(-50%) rotate(${s * 6}deg)`;
    if (mHand) mHand.style.transform = `translateX(-50%) rotate(${m * 6}deg)`;
    if (hHand) hHand.style.transform = `translateX(-50%) rotate(${h * 30}deg)`;

    requestAnimationFrame(tickClock);
  }
  tickClock();

  // Scroll reveal
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && revealEls.length) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('active');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -4% 0px' });
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('active'));
  }

  // Epoch observer for rail + dome caption
  const epochs = document.querySelectorAll('section[data-hud-id]');
  if ('IntersectionObserver' in window && epochs.length) {
    const epochObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const id = entry.target.getAttribute('data-hud-id');
          const name = entry.target.getAttribute('data-hud-name');
          const secId = entry.target.id;
          if (sectorLabel) {
            sectorLabel.textContent = `DIAL ${id} · SECTOR ${name.toUpperCase()} · ALIGNED`;
          }
          epochItems.forEach((li) => {
            if (li.getAttribute('data-epoch') === secId) {
              li.style.color = '#f1c66b';
            } else {
              li.style.color = '';
            }
          });
        }
      });
    }, { threshold: 0.35 });
    epochs.forEach((ep) => epochObserver.observe(ep));
  }

  // Scroll-driven armillary engine. The front/back arcs use identical transforms;
  // only their clip-path differs, so the visible ring stays geometrically aligned.
  const ringABack = document.querySelector('.ring-a');
  const ringAFront = document.querySelector('.ring-a-front');
  const ringBBack = document.querySelector('.ring-b');
  const ringBFront = document.querySelector('.ring-b-front');
  const ringC = document.querySelector('.ring-c');
  const orbA = document.getElementById('orbA');
  const orbB = document.getElementById('orbB');
  const orbC = document.getElementById('orbC');

  let scrollProgress = 0;
  const ringState = { a: 27, b: -38, c: 16 };
  const instrument = document.querySelector('.chrono-instrument-container');
  const SQ_A = parseFloat(getComputedStyle(instrument).getPropertyValue('--sq-a')) || 0.66;
  const SQ_B = parseFloat(getComputedStyle(instrument).getPropertyValue('--sq-b')) || 0.58;

  function setPair(back, front, transform) {
    if (back) back.style.transform = transform;
    if (front) front.style.transform = transform;
  }

  // Point on the visible ellipse: circle -> squash -> rotate (same order as CSS).
  // Also resolves orb depth: rear half drops behind the dial (z 1, dimmed,
  // shrunk) with a smooth fade across the seam instead of a hard flip.
  function orbDepth(orb, y0, R, sy, rearWhenNegative) {
    const edge = Math.max(-1, Math.min(1, y0 / Math.max(1, R * sy)));
    const t = Math.min(1, Math.abs(edge) / 0.18);
    const smooth = t * t * (3 - 2 * t);
    const rear = rearWhenNegative ? y0 < 0 : y0 > 0;
    orb.style.zIndex = rear ? '1' : '5';
    orb.style.opacity = (rear ? 0.45 + 0.4 * smooth : 0.9 + 0.1 * smooth).toFixed(2);
    return rear ? 0.8 + 0.2 * smooth : 0.95 + 0.05 * smooth;
  }

  function placeOrb(orb, angleDeg, R, sx, sy, rotDeg, rearWhenNegative, alwaysFront) {
    if (!orb) return;
    const t = angleDeg * Math.PI / 180;
    const r = rotDeg * Math.PI / 180;
    const x0 = R * Math.cos(t) * sx;
    const y0 = R * Math.sin(t) * sy;
    const x = x0 * Math.cos(r) - y0 * Math.sin(r);
    const y = x0 * Math.sin(r) + y0 * Math.cos(r);
    let s = 1;
    if (alwaysFront) {
      orb.style.zIndex = '5';
      orb.style.opacity = '1';
    } else {
      s = orbDepth(orb, y0, R, sy, rearWhenNegative);
    }
    orb.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${s.toFixed(3)})`;
  }

  function updateArmillary() {
    const time = performance.now();
    const idleA = (time * 0.008) % 360;
    const idleB = (time * -0.006) % 360;
    const idleC = Math.sin(time * 0.0008) * 8;
    ringState.a = 27 + idleA + scrollProgress * 140;
    ringState.b = -38 + idleB + scrollProgress * -110;
    ringState.c = 16 + idleC + scrollProgress * 50;

    // CSS vars are the single source of truth for both arc layers.
    if (instrument) {
      instrument.style.setProperty('--rot-a', `${ringState.a}deg`);
      instrument.style.setProperty('--rot-b', `${ringState.b}deg`);
      instrument.style.setProperty('--rot-c', `${ringState.c}deg`);
    }
    setPair(ringABack, ringAFront, `rotate(${ringState.a}deg) scaleX(${SQ_A})`);
    setPair(ringBBack, ringBFront, `rotate(${ringState.b}deg) scaleY(${SQ_B})`);
    if (ringC) ringC.style.transform = `rotate(${ringState.c}deg) scaleX(.88)`;

    // Orbital particles ride the visible ellipses. Radii measured from the rendered
    // ring boxes (offsetWidth ignores transforms), so CSS scale-ups and media queries
    // stay in sync automatically. Rear half => behind the dial, front half => over it.
    const box = instrument ? instrument.getBoundingClientRect() : null;
    const R = box ? Math.min(box.width, box.height) / 2 : 180;
    const RA = ringABack ? ringABack.offsetWidth / 2 : R;
    const RB = ringBBack ? ringBBack.offsetWidth / 2 : R;
    const RC = ringC ? ringC.offsetWidth / 2 : R * 0.9;
    placeOrb(orbA, (time * 0.02 + scrollProgress * 140) % 360, RA, SQ_A, 1, ringState.a, true, false);
    placeOrb(orbB, (time * -0.016 - scrollProgress * 110 + 145) % 360, RB, 1, SQ_B, ringState.b, false, false);
    placeOrb(orbC, (time * 0.011 + scrollProgress * 50 + 220) % 360, RC, 0.88, 1, ringState.c, true, true);

    requestAnimationFrame(updateArmillary);
  }
  requestAnimationFrame(updateArmillary);

  // Continuous scroll listener
  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = window.scrollY || 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollProgress = Math.min(1, Math.max(0, y / max));

      if (railFill) railFill.style.height = `${scrollProgress * 100}%`;
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Mobile menu
  const menuBtn = document.getElementById('mobileMenuBtn');
  const drawer = document.getElementById('mobileDrawer');
  const closeBtn = document.getElementById('mobileDrawerClose');
  const links = document.querySelectorAll('.drawer-item');

  function open() { if (drawer) { drawer.classList.add('drawer-open'); drawer.setAttribute('aria-hidden', 'false'); } }
  function close() { if (drawer) { drawer.classList.remove('drawer-open'); drawer.setAttribute('aria-hidden', 'true'); } }

  if (menuBtn) menuBtn.addEventListener('click', open);
  if (closeBtn) closeBtn.addEventListener('click', close);
  links.forEach((l) => l.addEventListener('click', close));

  // Self-contained preloader dismissal
  const pre = document.getElementById('preloader');
  if (pre) {
    let gone = false;
    const dismiss = () => {
      if (gone) return;
      gone = true;
      pre.classList.add('preload-hidden');
      window.setTimeout(() => { pre.style.display = 'none'; }, 600);
    };
    pre.addEventListener('click', dismiss);
    pre.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dismiss(); } });
    const delay = navigator.webdriver ? 30 : 600;
    window.setTimeout(dismiss, delay);
  }

  // BGM Player
  const audio = document.getElementById('bgmAudio');
  const playBtn = document.getElementById('bgmPlayBtn');
  const infoBtn = document.getElementById('bgmInfoBtn');
  const pWrap = document.getElementById('bgmProgressWrap');
  const pBar = document.getElementById('bgmProgress');
  const pComp = document.getElementById('bgmPlayerComponent');

  if (audio && playBtn) {
    playBtn.addEventListener('click', () => {
      if (audio.paused) {
        audio.play().then(() => { if (pComp) pComp.classList.add('bgm-play'); }).catch(() => {});
      } else {
        audio.pause();
        if (pComp) pComp.classList.remove('bgm-play');
      }
    });
    audio.addEventListener('timeupdate', () => {
      if (pBar && audio.duration) {
        pBar.style.width = `${(audio.currentTime / audio.duration) * 100}%`;
      }
    });
  }
  if (infoBtn && pComp) {
    infoBtn.addEventListener('click', () => { pComp.classList.toggle('info-opened'); });
  }
  if (pWrap && audio) {
    pWrap.addEventListener('click', (e) => {
      const r = pWrap.getBoundingClientRect();
      const x = e.clientX - r.left;
      if (audio.duration && r.width > 0) audio.currentTime = (x / r.width) * audio.duration;
    });
  }
})();
