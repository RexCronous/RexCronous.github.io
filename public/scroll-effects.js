// Scroll-reactive cosmic background + reveal animations (portfolio layer).
// Depends on global starryNight.js (createMeteorShower) if present; degrades gracefully.
(function () {
  const sky = document.querySelector('.starrySky');
  const heroClock = document.querySelector('.clock-wrap .clock');
  const firedSections = new Set();

  // Reveal on scroll
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && revealEls.length) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('active');
            // Meteor burst the first time the projects section enters view.
            const section = entry.target.closest('#projects');
            if (section && !firedSections.has('projects')) {
              firedSections.add('projects');
              try {
                if (typeof window.createMeteorShower === 'function') window.createMeteorShower(6);
              } catch (_) { /* cosmetic only */ }
            }
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: '0px 0px -8% 0px' }
    );
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('active'));
  }

  // Scroll-reactive background: parallax + deepening + clock drift.
  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = window.scrollY || 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.min(1, y / max);
      if (sky) {
        sky.style.transform = `translateY(${y * 0.12}px) scale(${1 + progress * 0.06})`;
        sky.style.filter = `brightness(${1 - progress * 0.35}) saturate(${1 + progress * 0.25})`;
      }
      if (heroClock) {
        heroClock.style.translate = `0 ${y * -0.06}px`;
      }
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Portfolio preloader: the legacy script gates dismissal behind Pace +
  // a click. Treat the veil as dismissible chrome instead: any click
  // dismisses it, with a timed fallback so CDN/headless clients can never
  // trap content behind a transparent overlay (the "gold emblem" collision).
  const preloader = document.getElementById('preloader');
  if (preloader) {
    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      preloader.classList.add('preload-hidden');
      window.setTimeout(() => { preloader.style.display = 'none'; }, 600);
    };
    preloader.addEventListener('click', dismiss);
    window.setTimeout(dismiss, 4000);
  }
})();
