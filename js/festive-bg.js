/* ============================================================
   festive-bg.js — New Year 2027 wallpapers for PlayEmulator 3
   Three distinct festive backgrounds with the exact caption
   "С НАСТУПАЮЩИМ 2027 ГОДОМ!" rendered on an offscreen canvas.
   Data URLs keep WebGL textures untainted and work offline.
   ============================================================ */
(function (global) {
  'use strict';

  const CAPTION = 'С НАСТУПАЮЩИМ 2027 ГОДОМ!';
  const W = 1920, H = 1080;
  const cache = Object.create(null);

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function radial(ctx, x, y, r, inner, outer) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function stars(ctx, rand, count, color) {
    ctx.save();
    for (let i = 0; i < count; i++) {
      const x = rand() * W, y = rand() * H * 0.85;
      const r = 0.5 + rand() * 1.5;
      ctx.globalAlpha = 0.25 + rand() * 0.65;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function bokeh(ctx, rand, count, colors, maxR) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < count; i++) {
      const x = rand() * W, y = rand() * H;
      const r = 10 + rand() * maxR;
      const c = colors[Math.floor(rand() * colors.length)];
      radial(ctx, x, y, r, c.replace('ALPHA', (0.10 + rand() * 0.22).toFixed(3)), c.replace('ALPHA', '0'));
    }
    ctx.restore();
  }

  function snow(ctx, rand, count) {
    ctx.save();
    for (let i = 0; i < count; i++) {
      const x = rand() * W, y = rand() * H;
      const r = 0.8 + rand() * 2.4;
      ctx.globalAlpha = 0.18 + rand() * 0.55;
      radial(ctx, x, y, r * 3.2, 'rgba(255,255,255,0.55)', 'rgba(255,255,255,0)');
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function pineForest(ctx, rand, baseY, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    for (let layer = 0; layer < 2; layer++) {
      const yBase = baseY + layer * 45;
      ctx.fillStyle = layer === 0 ? '#081322' : '#030811';
      for (let x = -60; x < W + 80; x += 34 + rand() * 42) {
        const h = (90 + rand() * 170) * (layer === 0 ? 0.75 : 1.1);
        const w = h * (0.28 + rand() * 0.1);
        ctx.beginPath();
        ctx.moveTo(x, yBase - h);
        ctx.lineTo(x - w, yBase);
        ctx.lineTo(x + w, yBase);
        ctx.closePath();
        ctx.fill();
        // snow on top tiers
        ctx.fillStyle = 'rgba(220,238,255,0.22)';
        ctx.beginPath();
        ctx.moveTo(x, yBase - h);
        ctx.lineTo(x - w * 0.42, yBase - h * 0.58);
        ctx.lineTo(x + w * 0.42, yBase - h * 0.58);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = layer === 0 ? '#081322' : '#030811';
      }
    }
    ctx.restore();
  }

  function firework(ctx, rand, x, y, size, colors) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    radial(ctx, x, y, size * 0.9, 'rgba(255,225,150,0.16)', 'rgba(255,200,90,0)');
    const rays = 46 + Math.floor(rand() * 24);
    for (let i = 0; i < rays; i++) {
      const ang = (i / rays) * Math.PI * 2 + (rand() - 0.5) * 0.06;
      const len = size * (0.55 + rand() * 0.55);
      const col = colors[Math.floor(rand() * colors.length)];
      const g = ctx.createLinearGradient(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.45, col);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1 + rand() * 1.8;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(ang) * size * 0.08, y + Math.sin(ang) * size * 0.08);
      ctx.quadraticCurveTo(
        x + Math.cos(ang) * len * 0.55 + (rand() - 0.5) * 8,
        y + Math.sin(ang) * len * 0.55 + (rand() - 0.5) * 8,
        x + Math.cos(ang) * len, y + Math.sin(ang) * len
      );
      ctx.stroke();
      radial(ctx, x + Math.cos(ang) * len, y + Math.sin(ang) * len, 4 + rand() * 5,
        'rgba(255,250,225,0.85)', 'rgba(255,210,120,0)');
    }
    ctx.restore();
  }

  function snowflake(ctx, x, y, r, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = `rgba(225,248,255,${alpha})`;
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r); ctx.stroke();
      for (const d of [0.45, 0.72]) {
        const yy = -r * d, br = r * (1 - d) * 0.55;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(-br, yy - br * 0.8);
        ctx.moveTo(0, yy);
        ctx.lineTo(br, yy - br * 0.8);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawGold(ctx, rand) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#030817');
    sky.addColorStop(0.42, '#0d2250');
    sky.addColorStop(0.72, '#1a3568');
    sky.addColorStop(1, '#050a18');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    radial(ctx, W * 0.5, H * 0.78, W * 0.55, 'rgba(255,190,80,0.18)', 'rgba(255,150,40,0)');
    radial(ctx, W * 0.18, H * 0.45, W * 0.35, 'rgba(70,120,220,0.16)', 'rgba(40,80,180,0)');
    stars(ctx, rand, 220, '#fff4da');
    const gold = ['rgba(255,214,110,0.75)', 'rgba(255,243,200,0.85)', 'rgba(255,166,72,0.65)', 'rgba(255,215,145,0.7)'];
    firework(ctx, rand, 320, 360, 165, gold);
    firework(ctx, rand, 1560, 310, 195, gold);
    firework(ctx, rand, 1010, 480, 130, gold);
    firework(ctx, rand, 660, 620, 105, gold);
    firework(ctx, rand, 1780, 590, 110, gold);
    bokeh(ctx, rand, 55, ['rgba(255,208,110,ALPHA)', 'rgba(255,246,210,ALPHA)', 'rgba(140,190,255,ALPHA)'], 42);
    pineForest(ctx, rand, H + 15, 0.72);
    snow(ctx, rand, 150);
  }

  function drawFrost(ctx, rand) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#020b15');
    sky.addColorStop(0.38, '#073149');
    sky.addColorStop(0.68, '#0c5969');
    sky.addColorStop(1, '#03121d');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    stars(ctx, rand, 260, '#dffaff');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.filter = 'blur(26px)';
    const bands = [
      { y: 330, h: 210, c1: 'rgba(45,235,190,0.00)', c2: 'rgba(80,245,205,0.34)', c3: 'rgba(100,180,255,0.00)' },
      { y: 460, h: 250, c1: 'rgba(90,210,255,0.00)', c2: 'rgba(120,225,255,0.28)', c3: 'rgba(155,130,255,0.00)' },
      { y: 260, h: 160, c1: 'rgba(60,255,200,0.00)', c2: 'rgba(130,255,215,0.22)', c3: 'rgba(80,160,255,0.00)' },
    ];
    bands.forEach((b, k) => {
      const g = ctx.createLinearGradient(0, b.y, W, b.y + b.h);
      g.addColorStop(0, b.c1); g.addColorStop(0.45 + k * 0.05, b.c2); g.addColorStop(1, b.c3);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-100, b.y + b.h);
      ctx.bezierCurveTo(W * 0.25, b.y - 80 + k * 40, W * 0.65, b.y + b.h + 90, W + 100, b.y - 40);
      ctx.lineTo(W + 100, b.y + b.h + 180);
      ctx.bezierCurveTo(W * 0.6, b.y + b.h * 1.8, W * 0.25, b.y + b.h * 0.6, -100, b.y + b.h * 1.6);
      ctx.closePath(); ctx.fill();
    });
    ctx.restore();
    radial(ctx, W * 0.79, 315, 220, 'rgba(220,250,255,0.30)', 'rgba(160,220,255,0)');
    radial(ctx, W * 0.79, 315, 52, 'rgba(255,255,255,0.92)', 'rgba(225,248,255,0)');
    bokeh(ctx, rand, 48, ['rgba(160,240,255,ALPHA)', 'rgba(225,255,255,ALPHA)', 'rgba(120,200,255,ALPHA)'], 36);
    for (let i = 0; i < 24; i++) {
      snowflake(ctx, rand() * W, rand() * H * 0.9, 7 + rand() * 18, 0.18 + rand() * 0.35);
    }
    pineForest(ctx, rand, H + 15, 0.82);
    snow(ctx, rand, 210);
  }

  function drawCrimson(ctx, rand) {
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.35, 80, W * 0.5, H * 0.5, W * 0.75);
    bg.addColorStop(0, '#7d182e');
    bg.addColorStop(0.45, '#430b1b');
    bg.addColorStop(1, '#120307');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    radial(ctx, W * 0.25, H * 0.35, 480, 'rgba(255,185,80,0.16)', 'rgba(255,140,50,0)');
    radial(ctx, W * 0.78, H * 0.5, 520, 'rgba(255,170,90,0.14)', 'rgba(255,120,50,0)');
    stars(ctx, rand, 160, '#ffe8b8');
    // Golden garlands with glowing bulbs
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const garlands = [
      { x0: -60, y0: 290, x1: 1980, y1: 250, sag: 210 },
      { x0: -60, y0: 450, x1: 1980, y1: 430, sag: 260 },
    ];
    garlands.forEach((g, gi) => {
      ctx.strokeStyle = 'rgba(210,165,75,0.42)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(g.x0, g.y0);
      ctx.quadraticCurveTo(W * 0.5, (g.y0 + g.y1) / 2 + g.sag, g.x1, g.y1);
      ctx.stroke();
      for (let i = 0; i <= 34; i++) {
        const t = i / 34;
        const x = (1 - t) * (1 - t) * g.x0 + 2 * (1 - t) * t * (W * 0.5) + t * t * g.x1;
        const y = (1 - t) * (1 - t) * g.y0 + 2 * (1 - t) * t * ((g.y0 + g.y1) / 2 + g.sag) + t * t * g.y1;
        const r = 7 + (i % 3) * 2;
        const warm = (i + gi) % 3 === 0 ? '255,235,175' : '255,198,95';
        radial(ctx, x, y + 10, r * 5, `rgba(${warm},0.34)`, `rgba(${warm},0)`);
        ctx.fillStyle = `rgba(${warm},0.95)`;
        ctx.beginPath(); ctx.arc(x, y + 10, r * 0.55, 0, Math.PI * 2); ctx.fill();
      }
    });
    // Hanging golden baubles
    const baubles = [[210, 120, 30], [420, 80, 22], [1490, 95, 34], [1720, 130, 24], [960, 60, 20]];
    baubles.forEach(([x, y, r]) => {
      ctx.strokeStyle = 'rgba(235,190,105,0.5)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y); ctx.stroke();
      radial(ctx, x, y + r, r * 2.6, 'rgba(255,200,95,0.28)', 'rgba(255,180,70,0)');
      const g = ctx.createRadialGradient(x - r * 0.35, y + r * 0.55, 2, x, y + r, r);
      g.addColorStop(0, '#fff6d2'); g.addColorStop(0.35, '#e8b64f'); g.addColorStop(1, '#7a4a10');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y + r, r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
    bokeh(ctx, rand, 65, ['rgba(255,205,110,ALPHA)', 'rgba(255,235,185,ALPHA)', 'rgba(235,110,90,ALPHA)'], 44);
    snow(ctx, rand, 130);
  }

  function drawCaption(ctx, variant) {
    const styles = {
      'ny2027-gold':   { top: '#fffbe8', bot: '#f4c45c', glow: 'rgba(255,205,95,0.75)', line: 'rgba(255,220,140,0.65)' },
      'ny2027-frost':  { top: '#ffffff', bot: '#96e9ff', glow: 'rgba(120,230,255,0.75)', line: 'rgba(175,240,255,0.65)' },
      'ny2027-crimson':{ top: '#fff4d2', bot: '#f0b75a', glow: 'rgba(255,185,85,0.72)', line: 'rgba(255,210,130,0.65)' },
    };
    const st = styles[variant] || styles['ny2027-gold'];
    const y = 156;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 66px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '5px';
    // Dark halo for legibility over bright artwork
    ctx.shadowColor = 'rgba(0,0,0,0.92)';
    ctx.shadowBlur = 26;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(CAPTION, W / 2, y + 2);
    // Colored glow
    ctx.shadowColor = st.glow;
    ctx.shadowBlur = 34;
    const g = ctx.createLinearGradient(0, y - 42, 0, y + 42);
    g.addColorStop(0, st.top);
    g.addColorStop(1, st.bot);
    ctx.fillStyle = g;
    ctx.fillText(CAPTION, W / 2, y);
    ctx.shadowBlur = 0;
    // Decorative divider lines
    ctx.strokeStyle = st.line;
    ctx.lineWidth = 1.5;
    const tw = Math.min(1380, ctx.measureText(CAPTION).width);
    ctx.beginPath();
    ctx.moveTo(W / 2 - tw / 2 - 120, y);
    ctx.lineTo(W / 2 - tw / 2 - 34, y);
    ctx.moveTo(W / 2 + tw / 2 + 34, y);
    ctx.lineTo(W / 2 + tw / 2 + 120, y);
    ctx.stroke();
    ctx.restore();
  }

  function build(id) {
    if (cache[id]) return cache[id];
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const seed = id === 'ny2027-frost' ? 202701 : id === 'ny2027-crimson' ? 202702 : 202703;
    const rand = rng(seed);
    if (id === 'ny2027-frost') drawFrost(ctx, rand);
    else if (id === 'ny2027-crimson') drawCrimson(ctx, rand);
    else drawGold(ctx, rand);

    // Bottom darkening for XMB legibility + soft edge vignette
    const shade = ctx.createLinearGradient(0, H * 0.52, 0, H);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.56)');
    ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, W * 0.68);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);

    drawCaption(ctx, id);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    cache[id] = { dataUrl, aspect: W / H, caption: CAPTION };
    return cache[id];
  }

  global.XMBFestiveBackgrounds = {
    caption: CAPTION,
    get: function (id) {
      if (!id || id.indexOf('ny2027-') !== 0) return null;
      return build(id);
    },
  };
})(window);
