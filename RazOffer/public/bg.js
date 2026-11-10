// Живой фон: молнии / звёзды / чистый чёрный. Цвет = акцент интерфейса.
const BG = (() => {
  const cv = document.getElementById('bg'), cx = cv.getContext('2d');
  let W, H, dpr, cfg = { type: 'bolts', color: '#ffc2dc', power: 1 }, bolts = [], stars = [], raf;
  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stars = Array.from({ length: Math.round(W * H / 9000) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.4 + .2, s: Math.random() * .3 + .05, p: Math.random() * 6 }));
  }
  function path(x, y, len, ang, depth) {
    const pts = [[x, y]], branches = [];
    for (let i = 0; i < len; i++) {
      ang += (Math.random() - .5) * .9;
      x += Math.cos(ang) * (12 + Math.random() * 16); y += Math.sin(ang) * (12 + Math.random() * 16);
      pts.push([x, y]);
      if (depth < 2 && Math.random() < .12) branches.push(path(x, y, Math.floor(len * .4), ang + (Math.random() - .5) * 1.6, depth + 1));
      if (y > H) break;
    }
    return { pts, branches, w: depth ? 1 : 2 };
  }
  function spawn() {
    const b = path(Math.random() * W, -10, 28 + Math.random() * 20, Math.PI / 2 + (Math.random() - .5) * .6, 0);
    b.life = 1; b.flash = .06 * cfg.power; bolts.push(b);
  }
  function stroke(b, a) {
    cx.globalAlpha = a; cx.lineWidth = b.w;
    cx.beginPath(); b.pts.forEach(([x, y], i) => i ? cx.lineTo(x, y) : cx.moveTo(x, y)); cx.stroke();
    b.branches.forEach(s => stroke(s, a * .7));
  }
  function frame(t) {
    cx.globalAlpha = 1; cx.shadowBlur = 0;
    cx.fillStyle = cfg.type === 'bolts' ? 'rgba(0,0,0,.25)' : '#000'; cx.fillRect(0, 0, W, H);
    if (cfg.type === 'bolts') {
      if (Math.random() < .012 * cfg.power) spawn();
      cx.strokeStyle = cfg.color; cx.shadowColor = cfg.color; cx.shadowBlur = 16; cx.lineJoin = 'round';
      for (const b of bolts) {
        if (b.flash > 0) { cx.shadowBlur = 0; cx.globalAlpha = b.flash; cx.fillStyle = cfg.color; cx.fillRect(0, 0, W, H); b.flash -= .02; cx.shadowBlur = 16; }
        stroke(b, b.life * (.6 + Math.random() * .4)); b.life -= .035;
      }
      bolts = bolts.filter(b => b.life > 0);
    } else if (cfg.type === 'stars') {
      cx.fillStyle = cfg.color;
      for (const s of stars) {
        s.y -= s.s * cfg.power; if (s.y < 0) { s.y = H; s.x = Math.random() * W; }
        cx.globalAlpha = .25 + .75 * Math.abs(Math.sin(t / 1400 + s.p));
        cx.beginPath(); cx.arc(s.x, s.y, s.r, 0, 7); cx.fill();
      }
    }
    raf = requestAnimationFrame(frame);
  }
  addEventListener('resize', size); size(); raf = requestAnimationFrame(frame);
  return {
    set(c) { cfg = { ...cfg, ...c }; document.documentElement.style.setProperty('--acc', cfg.color); if (cfg.type !== 'bolts') bolts = []; },
    get: () => cfg,
  };
})();
