/* Constellation 3D: interactive star map for the Cronous System.
   Canvas 2D orthographic projection of a slowly precessing celestial sphere.
   cronous.my.id is the polar apex; four subdomain nodes orbit beneath it.
   Drag to rotate (inertia), hover to target, click a star to open. */
(function () {
  const canvas = document.getElementById('constellation3D');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const wrap = canvas.closest('.constellation-wrap');
  const hint = document.getElementById('constellationHint');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  wrap.classList.add('constellation-3d-on');

  const D2R = Math.PI / 180;
  const norm = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  // ponytail: fixed unit-sphere layout; upgrade to data-driven coords when nodes exceed ~8.
  const NODES = [
    { id: 'apex', name: 'CRONOUS.MY.ID', sub: 'APEX · THE OBSERVATORY', desc: 'THE OBSERVATORY PRIMARY', url: 'https://cronous.my.id', self: true, main: true, pos: norm([0, 0.95, 0.18]), r: 7 },
    { id: 'play', name: 'PLAY', sub: 'play.cronous.my.id', desc: 'Create 6.0 World Engine · /map', url: 'https://play.cronous.my.id', pos: norm([-0.78, 0.18, 0.38]), r: 4.5 },
    { id: 'music', name: 'MUSIC', sub: 'music.cronous.my.id', desc: 'Navidrome Audio Streamer', url: 'https://music.cronous.my.id', pos: norm([0.78, 0.18, -0.38]), r: 4.5 },
    { id: 'mindmap', name: 'MINDMAP', sub: 'mindmap.cronous.my.id', desc: 'Visual Knowledge Graph', url: 'https://mindmap.cronous.my.id', pos: norm([-0.44, -0.72, 0.32]), r: 4.5 },
    { id: 'metabase', name: 'METABASE', sub: 'metabase.cronous.my.id', desc: 'Observatory Telemetry & BI', url: 'https://metabase.cronous.my.id', pos: norm([0.44, -0.72, -0.32]), r: 4.5 },
  ];
  const LINKS = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 3], [2, 4], [3, 4]];

  let W = 0, H = 0, dpr = 1, R = 0, CX = 0, CY = 0;
  let yaw = -0.5, pitch = 0.32, vyaw = 0, vpitch = 0;
  let dragging = false, moved = false, px = 0, py = 0, hovered = -1, visible = true, lastMove = 0;
  const screen = [];

  function resize() {
    const rect = wrap.getBoundingClientRect();
    W = Math.max(300, Math.min(rect.width || 900, 980));
    H = W < 560 ? 400 : Math.round(W * 0.52);
    dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    R = Math.min(W, H) * 0.36;
    CX = W / 2; CY = H / 2;
  }
  addEventListener('resize', resize, { passive: true });
  resize();

  const rot = (p) => {
    const [x, y, z] = p;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
  };
  const proj = (p) => {
    const [x, y, z] = rot(p);
    const t = (z + 1) / 2; // 0 rear → 1 front
    return [CX + x * R, CY - y * R, t];
  };

  function cagePath(fn, n, dash) {
    ctx.save();
    ctx.setLineDash(dash);
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const [sx, sy, t] = proj(fn(i / n));
      i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
    }
    ctx.strokeStyle = 'rgba(214,154,58,0.11)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
  function drawCage() {
    for (let k = 0; k < 3; k++) {
      const a = (k * 60) * D2R;
      cagePath((f) => [Math.cos(f * Math.PI * 2) * Math.cos(a), Math.sin(f * Math.PI * 2), Math.cos(f * Math.PI * 2) * Math.sin(a)], 120, [2, 7]);
    }
    [-0.55, 0, 0.55].forEach((h) => {
      const rr = Math.sqrt(Math.max(0, 1 - h * h));
      cagePath((f) => [Math.cos(f * Math.PI * 2) * rr, h, Math.sin(f * Math.PI * 2) * rr], 120, [2, 7]);
    });
  }

  function drawLinks() {
    LINKS.forEach(([a, b]) => {
      const A = screen[a], B = screen[b];
      if (!A || !B) return;
      const hot = hovered === a || hovered === b;
      const t = (A[2] + B[2]) / 2;
      ctx.save();
      ctx.setLineDash([3, 8]);
      ctx.beginPath();
      ctx.moveTo(A[0], A[1]);
      ctx.lineTo(B[0], B[1]);
      ctx.strokeStyle = hot ? 'rgba(241,198,107,0.95)' : `rgba(214,154,58,${0.2 + 0.45 * t})`;
      ctx.lineWidth = hot ? 1.4 : 1;
      ctx.stroke();
      ctx.restore();
    });
  }

  function drawNode(n, idx) {
    const [sx, sy, t] = screen[idx];
    const hot = hovered === idx;
    const s = (0.65 + 0.55 * t) * dpr;
    const alpha = 0.3 + 0.7 * t;
    const r = n.r * s + (hot ? 2 : 0);

    const g = ctx.createRadialGradient(sx * dpr, sy * dpr, 0, sx * dpr, sy * dpr, r * 4);
    const brass = n.main || hot;
    g.addColorStop(0, brass ? `rgba(255,249,214,${0.85 * alpha})` : `rgba(241,198,107,${0.7 * alpha})`);
    g.addColorStop(0.4, brass ? `rgba(241,198,107,${0.4 * alpha})` : `rgba(169,201,237,${0.3 * alpha})`);
    g.addColorStop(1, 'rgba(169,201,237,0)');
    ctx.save();
    ctx.scale(1 / dpr, 1 / dpr);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx * dpr, sy * dpr, r * 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = n.main ? '#f1c66b' : '#a9c9ed';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(1, r * 0.35), 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    if (n.main || hot) {
      ctx.save();
      ctx.strokeStyle = 'rgba(241,198,107,0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 7, 0, Math.PI * 2);
      ctx.stroke();
      if (n.main) {
        ctx.save();
        ctx.setLineDash([2, 7]);
        ctx.strokeStyle = 'rgba(169,201,237,0.4)';
        ctx.beginPath();
        ctx.arc(sx, sy, r + 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.restore();

    // Labels: name always; sub/desc for apex or targeted node (declutter).
    ctx.save();
    ctx.textAlign = 'center';
    ctx.globalAlpha = Math.max(alpha, 0.55);
    ctx.fillStyle = '#f1c66b';
    ctx.font = `${n.main ? '15px' : '12px'} 'Lilliput Steps', sans-serif`;
    ctx.fillText(n.name, sx, sy + r + 18);
    if (n.main || hot) {
      ctx.fillStyle = '#dbe7f7';
      ctx.font = `11px ui-monospace, Consolas, monospace`;
      ctx.fillText(n.sub, sx, sy + r + 33);
      if (n.desc) {
        ctx.fillStyle = '#f4e9c9';
        ctx.font = `10px ui-monospace, Consolas, monospace`;
        ctx.fillText(n.desc, sx, sy + r + 47);
      }
    }
    ctx.restore();
  }

  function frame() {
    requestAnimationFrame(frame);
    if (!visible) return;
    if (!dragging) {
      yaw += vyaw;
      pitch = Math.max(-1.1, Math.min(1.1, pitch + vpitch));
      vyaw *= 0.95; vpitch *= 0.95;
      if (!reduceMotion && performance.now() - lastMove > 2500 && hovered < 0) yaw += 0.0016;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < NODES.length; i++) screen[i] = proj(NODES[i].pos);
    drawCage();
    drawLinks();
    const order = NODES.map((_, i) => i).sort((a, b) => screen[a][2] - screen[b][2]);
    order.forEach((i) => drawNode(NODES[i], i));
  }

  function pick(mx, my) {
    let best = -1, bd = 30;
    for (let i = 0; i < NODES.length; i++) {
      const s = screen[i];
      if (!s) continue;
      const d = Math.hypot(s[0] - mx, s[1] - my);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function evtPos(e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; moved = false; px = e.clientX; py = e.clientY;
    vyaw = vpitch = 0;
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    lastMove = performance.now();
    if (dragging) {
      const dx = e.clientX - px, dy = e.clientY - py;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      yaw += dx * 0.005;
      pitch = Math.max(-1.1, Math.min(1.1, pitch + dy * 0.003));
      vyaw = dx * 0.0006;
      vpitch = dy * 0.0003;
      px = e.clientX; py = e.clientY;
    } else {
      const [mx, my] = evtPos(e);
      const h = pick(mx, my);
      if (h !== hovered) {
        hovered = h;
        canvas.style.cursor = h >= 0 ? 'pointer' : 'grab';
        if (hint) hint.textContent = h >= 0
          ? `◉ ${NODES[h].name} — ${NODES[h].sub} — click to open`
          : 'Drag to rotate · Hover to target · Click a star to open';
      }
    }
  });
  const endDrag = () => { dragging = false; canvas.style.cursor = hovered >= 0 ? 'pointer' : 'grab'; };
  canvas.addEventListener('pointerup', () => {
    endDrag();
    if (!moved && hovered >= 0) {
      const n = NODES[hovered];
      window.open(n.url, n.self ? '_self' : '_blank', 'noopener');
    }
  });
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => { hovered = -1; });
  canvas.style.cursor = 'grab';
  canvas.tabIndex = 0;
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && hovered >= 0) {
      const n = NODES[hovered];
      window.open(n.url, n.self ? '_self' : '_blank', 'noopener');
    }
    if (e.key.startsWith('Arrow')) {
      yaw += e.key === 'ArrowLeft' ? -0.08 : e.key === 'ArrowRight' ? 0.08 : 0;
      pitch += e.key === 'ArrowUp' ? -0.05 : e.key === 'ArrowDown' ? 0.05 : 0;
      lastMove = performance.now();
      e.preventDefault();
    }
  });

  new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(canvas);
  frame();
})();
