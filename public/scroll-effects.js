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

  // Scroll and continuous armillary ring engine
  // Combines scroll position with smooth ambient idle drift, rotating back & front arcs simultaneously
  const ringABack = document.querySelector('.ring-a');
  const ringAFront = document.querySelector('.ring-a-front');
  const ringBBack = document.querySelector('.ring-b');
  const ringBFront = document.querySelector('.ring-b-front');
  const ringC = document.querySelector('.ring-c');
  const chronoVessel = document.getElementById('chronoVessel');

  let scrollProgress = 0;

  function updateArmillary() {
    const time = performance.now();
    // Gentle idle precession (even without scrolling)
    const idleA = (time * 0.008) % 360;
    const idleB = (time * -0.006) % 360;
    const idleC = Math.sin(time * 0.0008) * 8;

    // Scroll-derived rotation (immediate response to scroll position)
    const scrollDegA = scrollProgress * 140;
    const scrollDegB = scrollProgress * -110;
    const scrollDegC = scrollProgress * 50;

    const totalA = 27 + idleA + scrollDegA;
    const totalB = -38 + idleB + scrollDegB;
    const totalC = 16 + idleC + scrollDegC;

    // Both front and back arcs rotate at identical angles to form one continuous ring that weaves
    if (ringABack) ringABack.style.transform = `rotate(${totalA}deg) scaleX(0.64)`;
    if (ringAFront) ringAFront.style.transform = `rotate(${totalA}deg) scaleX(0.64)`;

    if (ringBBack) ringBBack.style.transform = `rotate(${totalB}deg) scaleY(0.56)`;
    if (ringBFront) ringBFront.style.transform = `rotate(${totalB}deg) scaleY(0.56)`;

    if (ringC) ringC.style.transform = `rotate(${totalC}deg) scaleX(0.85)`;
    if (chronoVessel) chronoVessel.style.transform = `rotate(${scrollProgress * 6}deg)`;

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
