export const W = 1600;
export const H = 900;
export const RING_R = 380;
export const VIEW = { x: 800, y: 566, sx: 1.17, sy: 0.68 };
export const ROUND_TIME = 60;

export const COLORS = {
  pink: {
    main: '#ff5fa2', dark: '#c7246b', light: '#ffc0dc', deep: '#7c1748',
    glow: '255,95,162', name: 'Пупа Розовый', short: 'РОЗОВЫЙ',
  },
  blue: {
    main: '#4fb3ff', dark: '#1d6ed3', light: '#b7e2ff', deep: '#123f7e',
    glow: '79,179,255', name: 'Пупа Голубой', short: 'ГОЛУБОЙ',
  },
};

const DISPLAY_FONT = "'Russo One', 'Arial Black', Impact, 'DejaVu Sans', sans-serif";
const BODY_FONT = "'Nunito', 'Segoe UI', 'DejaVu Sans', sans-serif";
const TAU = Math.PI * 2;

export function worldToScreen(x, y) {
  return [VIEW.x + x * VIEW.sx, VIEW.y + y * VIEW.sy];
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ellipsePath(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawStar(ctx, x, y, outer, inner, points, rotation = 0) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rotation + (i * Math.PI) / points - Math.PI / 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

const CROWD = (() => {
  const rng = mulberry32(20261217);
  const list = [];
  const skins = ['#7c4e66', '#8a586e', '#643f61', '#93627a', '#6f4660'];
  const clothes = ['#3d174d', '#5a1a4b', '#253b68', '#47205a', '#6a1f3d'];
  const glowColors = ['#ffd24a', '#ff5fa2', '#4fb3ff', '#fff3c4'];
  const rows = [
    { y: 228, r: 12, n: 30, gap: 56 },
    { y: 266, r: 14, n: 28, gap: 61 },
    { y: 308, r: 16, n: 26, gap: 66 },
    { y: 354, r: 18, n: 24, gap: 72 },
    { y: 404, r: 21, n: 22, gap: 78 },
  ];
  rows.forEach((row, ri) => {
    for (let i = 0; i < row.n; i++) {
      const x = (W - (row.n - 1) * row.gap) / 2 + i * row.gap + (rng() - 0.5) * 22;
      const hasGlow = rng() < 0.34;
      list.push({
        x,
        y: row.y + (rng() - 0.5) * 12,
        r: row.r + (rng() - 0.5) * 3,
        skin: skins[Math.floor(rng() * skins.length)],
        cloth: clothes[Math.floor(rng() * clothes.length)],
        phase: rng() * TAU,
        speed: 2.4 + rng() * 2.2,
        amp: 2 + rng() * 4,
        glow: hasGlow,
        glowColor: glowColors[Math.floor(rng() * glowColors.length)],
        glowSide: rng() < 0.5 ? -1 : 1,
        hair: rng() < 0.45,
        row: ri,
      });
    }
  });
  return list;
})();

const MAT_STROKES = (() => {
  const rng = mulberry32(4242);
  const arr = [];
  for (let i = 0; i < 58; i++) {
    const a = rng() * TAU;
    const rr = Math.sqrt(rng()) * 0.92;
    arr.push({
      x: VIEW.x + Math.cos(a) * rr * 438,
      y: VIEW.y + Math.sin(a) * rr * 250,
      len: 18 + rng() * 44,
      rot: (rng() - 0.5) * 1.2,
      alpha: 0.05 + rng() * 0.08,
    });
  }
  return arr;
})();

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  render(v) {
    const ctx = this.ctx;
    ctx.save();
    ctx.clearRect(0, 0, W, H);

    const shake = v.shake || 0;
    if (shake > 0.2) {
      const sx = (Math.random() - 0.5) * shake * 2;
      const sy = (Math.random() - 0.5) * shake * 1.4;
      ctx.translate(sx, sy);
    }

    this.drawBackground(ctx, v.t);
    this.drawFloor(ctx, v.t);
    this.drawRing(ctx, v.t);
    this.drawToys(ctx, v.t);

    const players = [v.players.pink, v.players.blue].sort((a, b) => a.y - b.y);
    for (const p of players) this.drawAura(ctx, p, v.t);
    for (const p of players) {
      const other = p.id === 'pink' ? v.players.blue : v.players.pink;
      this.drawPup(ctx, p, other, v.t, v.state);
    }
    for (const p of players) this.drawDbBubble(ctx, p, v.t);
    for (const p of players) this.drawPopupLabel(ctx, p, v.t);

    this.drawParticles(ctx, v.particles);
    this.drawPopups(ctx, v.popups);

    ctx.restore();

    // Виньетка и вспышка поверх всего
    const vg = ctx.createRadialGradient(W / 2, H * 0.48, H * 0.28, W / 2, H * 0.5, H * 0.86);
    vg.addColorStop(0, 'rgba(8,2,18,0)');
    vg.addColorStop(1, 'rgba(8,2,18,.62)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    if (v.flash > 0.01) {
      ctx.fillStyle = `rgba(255,246,225,${Math.min(0.75, v.flash)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  // ---------- Фон арены ----------

  drawBackground(ctx, t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d0419');
    g.addColorStop(0.3, '#1c0731');
    g.addColorStop(0.52, '#421038');
    g.addColorStop(0.62, '#1f092d');
    g.addColorStop(1, '#0b0415');
    ctx.fillStyle = g;
    ctx.fillRect(-40, -40, W + 80, H + 80);

    // Вращающиеся лучи софитов
    ctx.save();
    ctx.translate(W / 2, 70);
    ctx.rotate(t * 0.045);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 18; i++) {
      const a0 = (i / 18) * TAU;
      const a1 = a0 + TAU / 36;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a0) * 1400, Math.sin(a0) * 1400);
      ctx.lineTo(Math.cos(a1) * 1400, Math.sin(a1) * 1400);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,120,170,.055)' : 'rgba(80,140,255,.045)';
      ctx.fill();
    }
    ctx.restore();

    // Конусы прожекторов
    this.spot(ctx, 250, -40, 520, 800, 280, '255,214,120', 0.11 + Math.sin(t * 1.3) * 0.02);
    this.spot(ctx, 1350, -40, 1080, 800, 280, '110,190,255', 0.11 + Math.sin(t * 1.1 + 2) * 0.02);
    this.spot(ctx, 800, -60, 800, 760, 340, '255,110,170', 0.09 + Math.sin(t * 1.7 + 1) * 0.015);

    // Трибуны
    for (const c of CROWD) {
      const bob = Math.sin(t * c.speed + c.phase) * c.amp;
      const y = c.y - bob;
      ctx.fillStyle = c.cloth;
      roundRect(ctx, c.x - c.r * 1.45, y + c.r * 0.55, c.r * 2.9, c.r * 3.6, c.r * 0.9);
      ctx.fill();
      if (c.glow) {
        ctx.save();
        ctx.strokeStyle = c.glowColor;
        ctx.lineWidth = Math.max(3, c.r * 0.3);
        ctx.lineCap = 'round';
        ctx.shadowColor = c.glowColor;
        ctx.shadowBlur = 14;
        const wave = Math.sin(t * c.speed * 1.6 + c.phase) * c.r * 0.9;
        ctx.beginPath();
        ctx.moveTo(c.x + c.glowSide * c.r * 0.9, y + c.r * 1.2);
        ctx.lineTo(c.x + c.glowSide * c.r * 0.9 + wave, y - c.r * 0.9);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = c.skin;
      ellipsePath(ctx, c.x, y, c.r, c.r * 1.08);
      ctx.fill();
      if (c.hair) {
        ctx.fillStyle = 'rgba(20,8,30,.55)';
        ctx.beginPath();
        ctx.ellipse(c.x, y - c.r * 0.55, c.r * 0.95, c.r * 0.55, 0, Math.PI, 0);
        ctx.fill();
      }
    }

    // Барьер арены
    const wall = ctx.createLinearGradient(0, 438, 0, 492);
    wall.addColorStop(0, '#2a0c2f');
    wall.addColorStop(0.45, '#6a1d45');
    wall.addColorStop(0.55, '#34103a');
    wall.addColorStop(1, '#14061f');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 438, W, 56);
    ctx.fillStyle = 'rgba(255,210,74,.35)';
    ctx.fillRect(0, 439, W, 3);
    for (let x = 36; x < W; x += 72) {
      ctx.fillStyle = 'rgba(255,255,255,.09)';
      ctx.fillRect(x, 444, 3, 48);
    }

    // Неоновые вывески по бокам
    this.neon(ctx, 'КРИЧИ!', 128, 322, -0.075, '#ffd76a', '255,150,60', 58, t);
    this.neon(ctx, 'ГРОМЧЕ!', 1472, 322, 0.075, '#9be0ff', '70,160,255', 52, t);
  }

  spot(ctx, x0, y0, x1, y1, width, rgb, alpha) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len;
    const ny = dx / len;
    const grd = ctx.createLinearGradient(x0, y0, x1, y1);
    grd.addColorStop(0, `rgba(${rgb},${alpha * 1.8})`);
    grd.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(x0 - 14, y0);
    ctx.lineTo(x0 + 14, y0);
    ctx.lineTo(x1 + nx * width, y1 + ny * width);
    ctx.lineTo(x1 - nx * width, y1 - ny * width);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  neon(ctx, text, x, y, rot, color, rgb, size, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    const flick = 0.86 + Math.sin(t * 17 + x) * 0.05 + (Math.random() < 0.03 ? -0.35 : 0);
    ctx.globalAlpha = Math.max(0.25, flick);
    ctx.font = `${size}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = `rgba(${rgb},1)`;
    ctx.shadowBlur = 34;
    ctx.lineWidth = 9;
    ctx.strokeStyle = `rgba(${rgb},.55)`;
    ctx.strokeText(text, 0, 0);
    ctx.shadowBlur = 14;
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff';
    ctx.globalAlpha = 0.5;
    ctx.strokeText(text, 0, 0);
    ctx.restore();
  }

  drawFloor(ctx, t) {
    const g = ctx.createLinearGradient(0, 470, 0, H);
    g.addColorStop(0, '#2a0b30');
    g.addColorStop(0.35, '#1d0828');
    g.addColorStop(1, '#07030e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 490, W, H - 490);

    // Перспективные линии пола
    ctx.save();
    ctx.strokeStyle = 'rgba(255,170,210,.09)';
    ctx.lineWidth = 2;
    for (let i = -10; i <= 10; i++) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + i * 48, 492);
      ctx.lineTo(W / 2 + i * 190, H);
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const y = 505 + i * i * 9 + i * 22;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.restore();

    // Световое пятно под рингом
    const halo = ctx.createRadialGradient(W / 2, 610, 120, W / 2, 620, 560);
    halo.addColorStop(0, 'rgba(255,130,90,.22)');
    halo.addColorStop(0.6, 'rgba(160,40,120,.10)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 470, W, 430);
  }

  drawRing(ctx, t) {
    const cx = VIEW.x, cy = VIEW.y;

    // Тень и основание
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ellipsePath(ctx, cx, cy + 52, 512, 292);
    ctx.fill();

    ctx.fillStyle = '#2b1014';
    ellipsePath(ctx, cx, cy + 34, 492, 288);
    ctx.fill();

    const side = ctx.createLinearGradient(0, cy - 10, 0, cy + 315);
    side.addColorStop(0, '#a55a34');
    side.addColorStop(0.5, '#6d3420');
    side.addColorStop(1, '#2c1114');
    ctx.fillStyle = side;
    ellipsePath(ctx, cx, cy + 26, 488, 284);
    ctx.fill();

    // Верхняя глиняная площадка
    const top = ctx.createRadialGradient(cx - 130, cy - 100, 50, cx, cy, 520);
    top.addColorStop(0, '#f0b276');
    top.addColorStop(0.55, '#cf8550');
    top.addColorStop(1, '#8a4a2e');
    ctx.fillStyle = top;
    ellipsePath(ctx, cx, cy, 482, 280);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#3a1a16';
    ctx.stroke();

    // Рабочая поверхность дохё
    const surface = ctx.createRadialGradient(cx - 70, cy - 46, 36, cx, cy, 470);
    surface.addColorStop(0, '#e3a468');
    surface.addColorStop(0.6, '#c47a48');
    surface.addColorStop(1, '#a25a36');
    ctx.fillStyle = surface;
    ellipsePath(ctx, cx, cy + 2, 452, 262);
    ctx.fill();

    // Текстура глины
    ctx.save();
    ellipsePath(ctx, cx, cy + 2, 450, 260);
    ctx.clip();
    ctx.lineCap = 'round';
    for (const s of MAT_STROKES) {
      ctx.strokeStyle = `rgba(70,25,15,${s.alpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x + Math.cos(s.rot) * s.len, s.y + Math.sin(s.rot) * s.len * 0.55);
      ctx.stroke();
    }
    // Стартовые линии
    ctx.strokeStyle = 'rgba(255,246,225,.5)';
    ctx.lineWidth = 6;
    for (const startX of [-100, 100]) {
      const [sx, sy] = worldToScreen(startX, 0);
      ctx.beginPath();
      ctx.moveTo(sx - 12, sy - 50);
      ctx.lineTo(sx + 12, sy + 50);
      ctx.stroke();
    }
    ctx.restore();

    // Круг, за которым начинается ринг-аут
    ctx.save();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,244,220,.72)';
    ctx.shadowColor = 'rgba(255,244,220,.55)';
    ctx.shadowBlur = 8;
    ellipsePath(ctx, cx, cy, RING_R * VIEW.sx, RING_R * VIEW.sy);
    ctx.stroke();
    ctx.restore();

    // Соломенные тюки по краю
    const count = 58;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU;
      const bx = cx + Math.cos(a) * 466;
      const by = cy + Math.sin(a) * 272;
      const tang = Math.atan2(272 * Math.cos(a), -466 * Math.sin(a));
      const front = Math.sin(a) > 0;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(tang);
      ctx.fillStyle = front ? '#e9c07c' : '#d2a766';
      ctx.strokeStyle = '#6b3f24';
      ctx.lineWidth = 3;
      roundRect(ctx, -17, front ? -9 : -8, 34, front ? 19 : 16, 8);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(103,60,30,.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, -6);
      ctx.lineTo(-6, 6);
      ctx.moveTo(6, -6);
      ctx.lineTo(6, 6);
      ctx.stroke();
      ctx.restore();
    }

    // Соляные горки у ринга
    this.saltPile(ctx, cx - 556, cy + 132, 1);
    this.saltPile(ctx, cx + 556, cy + 132, -1);

    // Жаровни с огнём
    this.brazier(ctx, cx - 640, cy + 10, t, 0);
    this.brazier(ctx, cx + 640, cy + 10, t, 2.1);
  }

  // ---------- Игрушки и соски вокруг арены ----------

  drawToys(ctx, t) {
    const wob = (p) => Math.sin(t * 1.6 + p) * 0.03;
    // Соски
    this.toyPacifier(ctx, 100, 806, 1.15, -0.3 + wob(1), '#ff7aa8', '#ffd24a');
    this.toyPacifier(ctx, 1500, 812, 1.15, 0.28 + wob(2), '#5ab4ff', '#ffd24a');
    this.toyPacifier(ctx, 344, 874, 1.0, 0.35, '#ff7aa8', '#fff9f0');
    this.toyPacifier(ctx, 1258, 878, 1.0, -0.25, '#5ab4ff', '#fff9f0');
    this.toyPacifier(ctx, 690, 884, 0.95, 0.12, '#ffd24a', '#5ab4ff');
    this.toyPacifier(ctx, 942, 884, 0.95, -0.14, '#8be08a', '#ff7aa8');
    // Мишки
    this.toyBear(ctx, 126, 746, 1.0, '#b5794a', '#f3d9b5', 0.06);
    this.toyBear(ctx, 1464, 772, 0.82, '#8d6fc2', '#efe0fb', -0.08);
    // Кубики
    this.toyBlock(ctx, 252, 840, 0.95, 0.05, '#ff7aa8', 'А');
    this.toyBlock(ctx, 240, 800, 0.82, -0.12, '#ffd24a', 'Б');
    this.toyBlock(ctx, 1372, 842, 0.95, -0.06, '#5ab4ff', 'В');
    this.toyBlock(ctx, 1408, 802, 0.82, 0.14, '#8be08a', 'Г');
    // Мячики
    this.toyBall(ctx, 362, 872, 25, '#ff7aa8', '#fff2d9');
    this.toyBall(ctx, 1228, 852, 21, '#5ab4ff', '#fff2d9');
    // Уточка и бутылочка
    this.toyDuck(ctx, 1522, 640, 1.05, -0.08 + wob(3));
    this.toyBottle(ctx, 58, 662, 1.0, -0.1, '#8fd3ff');
    // Пирамидка
    this.toyPyramid(ctx, 1190, 884, 0.92);
  }

  toyPacifier(ctx, x, y, s, rot, color, light) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ellipsePath(ctx, 2, 14, 24, 7);
    ctx.fill();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#3f1a31';
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.arc(0, 3, 15, Math.PI * 0.1, Math.PI * 0.9);
    ctx.stroke();
    ctx.strokeStyle = light;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 3, 15, Math.PI * 0.1, Math.PI * 0.9);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.strokeStyle = '#3f1a31';
    ctx.lineWidth = 4;
    ellipsePath(ctx, 0, -6, 21, 15);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.38)';
    ellipsePath(ctx, -8, -11, 7, 4);
    ctx.fill();
    ctx.fillStyle = light;
    ctx.strokeStyle = '#3f1a31';
    ctx.lineWidth = 3.5;
    ellipsePath(ctx, 0, -13, 9, 7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  toyBlock(ctx, x, y, s, rot, color, letter) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ellipsePath(ctx, 2, 20, 24, 7);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.strokeStyle = '#3f1a31';
    ctx.lineWidth = 4;
    roundRect(ctx, -19, -19, 38, 38, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.3)';
    roundRect(ctx, -14, -15, 28, 8, 3);
    ctx.fill();
    ctx.font = `24px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#3f1a31';
    ctx.strokeText(letter, 0, 3);
    ctx.fillStyle = '#fff9f0';
    ctx.fillText(letter, 0, 3);
    ctx.restore();
  }

  toyBall(ctx, x, y, r, c1, c2) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ellipsePath(ctx, 2, r * 0.86, r * 0.95, r * 0.3);
    ctx.fill();
    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.clip();
    ctx.fillStyle = c2;
    ellipsePath(ctx, 0, 0, r * 0.36, r * 1.1);
    ctx.fill();
    ellipsePath(ctx, -r, 0, r * 0.32, r * 1.1);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.4)';
    ellipsePath(ctx, -r * 0.38, -r * 0.45, r * 0.24, r * 0.15);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#3f1a31';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  toyDuck(ctx, x, y, s, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ellipsePath(ctx, 2, 19, 28, 8);
    ctx.fill();
    ctx.fillStyle = '#ffd24a';
    ctx.strokeStyle = '#3f1a31';
    ctx.lineWidth = 4.5;
    ellipsePath(ctx, 0, 2, 25, 17);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(14, -16, 14, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff8c2e';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(25, -19);
    ctx.lineTo(39, -14);
    ctx.lineTo(25, -9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffbe2e';
    ctx.strokeStyle = 'rgba(63,26,49,.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(-5, 4, 13, 9, -0.3, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2a1226';
    ellipsePath(ctx, 17, -20, 3, 3.4);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ellipsePath(ctx, 18, -21.5, 1.1, 1.3);
    ctx.fill();
    ctx.restore();
  }

  toyBottle(ctx, x, y, s, rot, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ellipsePath(ctx, 2, 30, 18, 6);
    ctx.fill();
    ctx.fillStyle = '#f6c9a8';
    ctx.strokeStyle = '#3f1a31';
    ctx.lineWidth = 4;
    ellipsePath(ctx, 0, -30, 7, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    roundRect(ctx, -14, -22, 28, 9, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff7ea';
    roundRect(ctx, -13, -14, 26, 44, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    roundRect(ctx, -9, 4, 18, 22, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(63,26,49,.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-8, -6);
    ctx.lineTo(0, -6);
    ctx.moveTo(-8, 0);
    ctx.lineTo(-2, 0);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    roundRect(ctx, -9, -11, 4, 34, 2);
    ctx.fill();
    ctx.restore();
  }

  toyPyramid(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ellipsePath(ctx, 2, 8, 34, 9);
    ctx.fill();
    ctx.strokeStyle = '#3f1a31';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(0, -42);
    ctx.stroke();
    const rings = [
      [0, '#ff7aa8', 30], [-11, '#ffd24a', 24], [-22, '#5ab4ff', 18], [-33, '#8be08a', 12],
    ];
    for (const [ry, col, rw] of rings) {
      ctx.fillStyle = col;
      ctx.strokeStyle = '#3f1a31';
      ctx.lineWidth = 3.5;
      ellipsePath(ctx, 0, ry, rw, rw * 0.34);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ellipsePath(ctx, -rw * 0.35, ry - rw * 0.1, rw * 0.28, rw * 0.1);
      ctx.fill();
    }
    ctx.fillStyle = '#ff5a6e';
    ctx.strokeStyle = '#3f1a31';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, -47, 8, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  toyBear(ctx, x, y, s, fur, belly, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(s, s);
    const ol = '#3f1a31';
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ellipsePath(ctx, 2, 27, 40, 10);
    ctx.fill();
    // Уши
    ctx.fillStyle = fur;
    ctx.strokeStyle = ol;
    ctx.lineWidth = 4.5;
    for (const ex of [-21, 21]) {
      ctx.beginPath();
      ctx.arc(ex, -44, 11, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = belly;
      ctx.beginPath();
      ctx.arc(ex, -44, 5.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = fur;
    }
    // Лапы
    for (const [fx, fr] of [[-17, 0.15], [17, -0.15]]) {
      ctx.save();
      ctx.translate(fx, 22);
      ctx.rotate(fr);
      ctx.fillStyle = fur;
      ctx.strokeStyle = ol;
      ctx.lineWidth = 4.5;
      ellipsePath(ctx, 0, 0, 12, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = belly;
      ellipsePath(ctx, 0, 1, 5.5, 4);
      ctx.fill();
      ctx.restore();
    }
    // Туловище
    ctx.fillStyle = fur;
    ctx.strokeStyle = ol;
    ctx.lineWidth = 4.5;
    ellipsePath(ctx, 0, 4, 27, 23);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = belly;
    ellipsePath(ctx, 0, 8, 16, 14);
    ctx.fill();
    // Ручки
    for (const ax of [-26, 26]) {
      ctx.fillStyle = fur;
      ctx.strokeStyle = ol;
      ctx.lineWidth = 4.5;
      ellipsePath(ctx, ax, 4, 9, 13);
      ctx.fill();
      ctx.stroke();
    }
    // Голова
    ctx.fillStyle = fur;
    ctx.strokeStyle = ol;
    ctx.lineWidth = 4.5;
    ellipsePath(ctx, 0, -24, 25, 22);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = belly;
    ellipsePath(ctx, 0, -17, 11, 8);
    ctx.fill();
    ctx.fillStyle = '#3f1a31';
    ellipsePath(ctx, 0, -21, 4.5, 3.5);
    ctx.fill();
    ctx.strokeStyle = '#3f1a31';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(0, -14);
    ctx.moveTo(-5, -13);
    ctx.quadraticCurveTo(0, -10, 5, -13);
    ctx.stroke();
    ctx.fillStyle = '#2a1226';
    for (const ex of [-10, 10]) {
      ellipsePath(ctx, ex, -30, 3.2, 3.6);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ellipsePath(ctx, ex + 1, -31.2, 1.2, 1.3);
      ctx.fill();
      ctx.fillStyle = '#2a1226';
    }
    ctx.restore();
  }

  saltPile(ctx, x, y, dir) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ellipsePath(ctx, 0, 16, 48, 12);
    ctx.fill();
    ctx.fillStyle = '#f5eee2';
    ctx.strokeStyle = '#b9a48e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-42, 12);
    ctx.quadraticCurveTo(-18, -8, 0, -36);
    ctx.quadraticCurveTo(20, -8, 42, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath();
    ctx.moveTo(-4, -34);
    ctx.quadraticCurveTo(-16, -10, -26, 8);
    ctx.quadraticCurveTo(-10, -2, -4, -34);
    ctx.fill();
    ctx.fillStyle = 'rgba(160,140,120,.45)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(-24 + i * 12 * dir, 6 + (i % 2) * 4, 2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  brazier(ctx, x, y, t, phase) {
    ctx.save();
    ctx.translate(x, y);
    const flick = Math.sin(t * 11 + phase) * 0.5 + Math.sin(t * 17 + phase * 2) * 0.5;

    // Свет
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, -62, 4, 0, -62, 150 + flick * 12);
    g.addColorStop(0, 'rgba(255,190,80,.5)');
    g.addColorStop(0.5, 'rgba(255,110,40,.18)');
    g.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-170, -230, 340, 340);
    ctx.restore();

    // Подставка
    ctx.fillStyle = '#241320';
    ctx.strokeStyle = '#0f0714';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-26, 42);
    ctx.lineTo(26, 42);
    ctx.lineTo(15, -18);
    ctx.lineTo(-15, -18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3b2030';
    roundRect(ctx, -34, 38, 68, 12, 5);
    ctx.fill();
    ctx.stroke();

    // Чаша
    ctx.fillStyle = '#5b3040';
    ctx.beginPath();
    ctx.moveTo(-44, -34);
    ctx.quadraticCurveTo(0, 6, 44, -34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffcf6a';
    ctx.beginPath();
    ctx.ellipse(0, -34, 44, 10, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#7a3c1e';
    ctx.stroke();

    // Пламя
    const flames = [
      { dx: 0, h: 76, w: 27, c: '#ff7a2a' },
      { dx: -14, h: 52, w: 18, c: '#ff9d3a' },
      { dx: 15, h: 56, w: 18, c: '#ff9d3a' },
      { dx: 2, h: 44, w: 14, c: '#ffe27a' },
    ];
    flames.forEach((f, i) => {
      const sway = Math.sin(t * (9 + i) + phase + i) * (5 + i);
      const hh = f.h + flick * 7;
      ctx.fillStyle = f.c;
      ctx.beginPath();
      ctx.moveTo(f.dx - f.w, -32);
      ctx.quadraticCurveTo(f.dx - f.w * 1.1 + sway * 0.4, -32 - hh * 0.55, f.dx + sway, -32 - hh);
      ctx.quadraticCurveTo(f.dx + f.w * 1.1 + sway * 0.4, -32 - hh * 0.5, f.dx + f.w, -32);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  }

  // ---------- Персонажи ----------

  drawAura(ctx, p, t) {
    if (p.level < 0.45 || p.out) return;
    const [sx, sy] = worldToScreen(p.x, p.y);
    const c = COLORS[p.id];
    const k = Math.min(1, (p.level - 0.45) / 0.55);
    const scale = this.pupScale(p);
    const cy = sy - 82 * scale;
    const r = (118 + k * 52 + Math.sin(t * 8 + (p.id === 'pink' ? 0 : 2)) * 4) * scale;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(sx, cy, 10, sx, cy, r);
    g.addColorStop(0, `rgba(${c.glow},${0.5 * k})`);
    g.addColorStop(0.55, `rgba(${c.glow},${0.22 * k})`);
    g.addColorStop(1, `rgba(${c.glow},0)`);
    ctx.fillStyle = g;
    ellipsePath(ctx, sx, cy, r, r * 1.12);
    ctx.fill();

    // Всполохи энергии
    ctx.strokeStyle = `rgba(${c.glow},${0.75 * k})`;
    ctx.lineWidth = 5 * scale;
    ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const a = t * (2.2 + i * 0.13) + i * 0.9;
      const rr = r * (0.72 + 0.18 * Math.sin(t * 7 + i));
      const len = 20 + 20 * Math.sin(t * 9 + i * 2);
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 1.05);
      ctx.lineTo(sx + Math.cos(a + 0.12) * (rr + len), cy + Math.sin(a + 0.12) * (rr + len) * 1.05);
      ctx.stroke();
    }
    ctx.restore();
  }

  pupScale(p) {
    let s = 1 + (p.y / 300) * 0.07;
    if (p.out) s *= Math.max(0.45, 1 - p.z / 520);
    return s;
  }

  drawPup(ctx, p, other, t, state) {
    const c = COLORS[p.id];
    const [sx, sy] = worldToScreen(p.x, p.y);
    const scale = this.pupScale(p);
    const dir = other.x >= p.x ? 1 : -1;
    const lvl = p.level;
    const celebrating = state === 'result' && p.celebrate;
    const bob = p.out ? 0 : Math.sin(t * (celebrating ? 7 : 2.2 + lvl * 2.5) + (p.id === 'pink' ? 0 : 1.9)) * (1.0 + lvl * 1.0);
    const drawY = sy + (p.out ? p.z * 0.8 : 0);

    // Тень
    ctx.save();
    ctx.globalAlpha = p.out ? Math.max(0, 0.34 - p.z / 520) : 0.36;
    ctx.fillStyle = '#24100f';
    ellipsePath(ctx, sx, sy + 5, 58 * scale, 16 * scale);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(sx, drawY + bob * 0.25);
    const lean = p.out ? p.rot : (p.vx * dir) * 0.0009 + Math.sin(t * 4 + lvl * 3) * 0.008 * lvl;
    ctx.rotate(lean);
    ctx.scale(dir * scale, scale);
    if (celebrating) ctx.translate(0, -Math.abs(Math.sin(t * 8)) * 14);

    const outline = '#3f1a31';
    const skin = p.id === 'pink' ? '#ffd4b8' : '#ffd0b0';
    const skinShade = '#f0a98d';

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Ноги-ступни
    for (const [fx, frx, fry] of [[-24, 21, 12], [23, 23, 13]]) {
      ctx.fillStyle = skin;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 5;
      ellipsePath(ctx, fx, -5, frx, fry);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(180,100,80,.5)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(fx + fx * 0.12 - 5, -7);
      ctx.lineTo(fx + fx * 0.12 - 3, 0);
      ctx.stroke();
    }

    // Дальняя рука
    this.arm(ctx, 28, -66, 50 + lvl * 8, -84 - lvl * 8, skin, outline, skinShade);

    // Туловище
    ctx.fillStyle = skin;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 5.5;
    ellipsePath(ctx, 0, -50, 51, 48);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    ellipsePath(ctx, 14, -72, 25, 15);
    ctx.fill();

    // Подгузник
    ctx.beginPath();
    ctx.moveTo(-50, -58);
    ctx.quadraticCurveTo(-64, -28, -46, -6);
    ctx.quadraticCurveTo(0, 8, 46, -6);
    ctx.quadraticCurveTo(64, -28, 50, -58);
    ctx.quadraticCurveTo(0, -70, -50, -58);
    ctx.closePath();
    ctx.fillStyle = c.main;
    ctx.fill();
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = outline;
    ctx.stroke();

    // Блик на подгузнике
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-50, -58);
    ctx.quadraticCurveTo(-64, -28, -46, -6);
    ctx.quadraticCurveTo(0, 8, 46, -6);
    ctx.quadraticCurveTo(64, -28, 50, -58);
    ctx.quadraticCurveTo(0, -70, -50, -58);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.26)';
    ellipsePath(ctx, -30, -40, 26, 30);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.12)';
    ellipsePath(ctx, 36, -24, 34, 40);
    ctx.fill();
    ctx.restore();

    // Пояс подгузника
    ctx.strokeStyle = '#fff9f0';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(-48, -56);
    ctx.quadraticCurveTo(0, -71, 48, -56);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(63,26,49,.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-47, -52);
    ctx.quadraticCurveTo(0, -66, 47, -52);
    ctx.stroke();

    // Липучки
    for (const tx of [-25, 25]) {
      ctx.fillStyle = '#fff9f0';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 3.5;
      ellipsePath(ctx, tx, -47, 9, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = c.dark;
      ellipsePath(ctx, tx, -47, 3.5, 3.5);
      ctx.fill();
    }

    // Звёздочка на подгузнике
    drawStar(ctx, 1, -28, 12, 5.5, 5, 0.15);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.65)';
    ellipsePath(ctx, -31, -22, 4.5, 4.5);
    ctx.fill();
    ellipsePath(ctx, 33, -25, 4, 4);
    ctx.fill();

    // Ближняя рука: открытая ладонь упирается в соперника и вытягивается при крике
    const reach = 12 + lvl * 28;
    this.arm(ctx, 20, -62, 58 + reach, -72 - lvl * 10, skin, outline, skinShade, c);

    // Голова: крупные младенческие ушки
    ctx.fillStyle = skin;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 5;
    ellipsePath(ctx, -52, -116, 13, 14);
    ctx.fill();
    ctx.stroke();
    ellipsePath(ctx, 69, -116, 12, 13);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = skinShade;
    ctx.globalAlpha *= 0.55;
    ellipsePath(ctx, -51, -115, 6, 7);
    ctx.fill();
    ellipsePath(ctx, 68, -115, 5.5, 6.5);
    ctx.fill();
    ctx.globalAlpha /= 0.55;

    // Хвостики повязки (сзади)
    ctx.fillStyle = c.main;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-48, -152);
    ctx.quadraticCurveTo(-82, -170, -98, -150);
    ctx.quadraticCurveTo(-78, -150, -64, -136);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-48, -146);
    ctx.quadraticCurveTo(-80, -138, -92, -116);
    ctx.quadraticCurveTo(-68, -126, -50, -134);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Большая круглая голова младенца
    ctx.fillStyle = skin;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 5.5;
    ellipsePath(ctx, 7, -127, 61, 59);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ellipsePath(ctx, 28, -166, 26, 10);
    ctx.fill();

    // Завиток-чубчик на лбу
    ctx.strokeStyle = '#8a4a2a';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(38, -168);
    ctx.quadraticCurveTo(52, -180, 59, -168);
    ctx.quadraticCurveTo(63, -157, 50, -159);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(50, -159);
    ctx.quadraticCurveTo(45, -162, 47, -168);
    ctx.stroke();

    // Пухлые румяные щёчки
    ctx.fillStyle = 'rgba(255,105,130,.42)';
    ellipsePath(ctx, 19, -100, 15, 10);
    ctx.fill();
    ellipsePath(ctx, 66, -101, 11, 8.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ellipsePath(ctx, 13, -104, 4, 2.5);
    ctx.fill();
    ellipsePath(ctx, 62, -105, 3, 2);
    ctx.fill();

    // Большие младенческие глаза
    const squeeze = Math.max(lvl, p.hurt || 0);
    if (squeeze > 0.42) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(11, -135);
      ctx.lineTo(29, -126);
      ctx.lineTo(12, -118);
      ctx.moveTo(45, -136);
      ctx.lineTo(63, -127);
      ctx.lineTo(46, -119);
      ctx.stroke();
    } else {
      for (const [ex, ey, erx, ery] of [[21, -127, 13, 15], [55, -128, 11, 14]]) {
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 3.5;
        ellipsePath(ctx, ex, ey, erx, ery);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#2a1226';
        ellipsePath(ctx, ex + 4, ey + 3, erx * 0.48, ery * 0.5);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ellipsePath(ctx, ex + 7, ey - 2, 2.6, 3);
        ctx.fill();
        ellipsePath(ctx, ex + 1, ey + 5, 1.4, 1.6);
        ctx.fill();
      }
    }

    // Брови
    ctx.strokeStyle = '#2a1226';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(6, -148);
    ctx.lineTo(32, -140);
    ctx.moveTo(43, -141);
    ctx.lineTo(68, -149);
    ctx.stroke();

    // Рот: спокойный младенец сосёт пустышку, кричащий — открывает рот
    if (lvl > 0.32) {
      const mrx = 8 + lvl * 11;
      const mry = 4 + lvl * 15;
      ctx.fillStyle = '#5a1630';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 4;
      ellipsePath(ctx, 39, -100, mrx, mry);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff7b9c';
      ellipsePath(ctx, 39, -100 + mry * 0.45, mrx * 0.62, mry * 0.42);
      ctx.fill();
      if (lvl > 0.78) {
        ctx.fillStyle = '#fff';
        roundRect(ctx, 39 - mrx * 0.55, -100 - mry + 1, mrx * 1.1, 5, 2);
        ctx.fill();
      }
    } else if (!p.out) {
      // Колечко пустышки
      ctx.lineCap = 'round';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.arc(40, -93, 10, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();
      ctx.strokeStyle = c.light;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(40, -93, 10, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();
      // Щиток и сосочек
      ctx.fillStyle = c.main;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 4.5;
      ellipsePath(ctx, 40, -101, 16, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.38)';
      ellipsePath(ctx, 33, -106, 6, 3.5);
      ctx.fill();
      ctx.fillStyle = c.light;
      ctx.lineWidth = 3.5;
      ellipsePath(ctx, 40, -99, 7, 5.5);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#6a2438';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(29, -99);
      ctx.quadraticCurveTo(39, -93, 49, -99);
      ctx.stroke();
    }

    // Пот, когда пупса сносит
    if ((p.hurt || 0) > 0.35 && !p.out) {
      ctx.fillStyle = '#a9e1ff';
      ctx.strokeStyle = '#2b6fa8';
      ctx.lineWidth = 2.5;
      const dy = Math.sin(t * 14 + p.x) * 3;
      for (const [dx, yy] of [[-26, -162 + dy], [-38, -138 - dy]]) {
        ctx.beginPath();
        ctx.moveTo(dx, yy - 10);
        ctx.quadraticCurveTo(dx + 8, yy + 2, dx, yy + 7);
        ctx.quadraticCurveTo(dx - 8, yy + 2, dx, yy - 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Повязка на голове
    ctx.strokeStyle = outline;
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.arc(7, -127, 57, Math.PI * 1.13, Math.PI * 1.87);
    ctx.stroke();
    ctx.strokeStyle = c.main;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(7, -127, 57, Math.PI * 1.13, Math.PI * 1.87);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(7, -127, 59, Math.PI * 1.25, Math.PI * 1.7);
    ctx.stroke();

    // Бантик/узел повязки
    const bowX = -47, bowY = -152;
    ctx.fillStyle = c.main;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(bowX, bowY);
    ctx.quadraticCurveTo(bowX - 24, bowY - 22, bowX - 30, bowY - 4);
    ctx.quadraticCurveTo(bowX - 20, bowY + 6, bowX, bowY + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bowX, bowY);
    ctx.quadraticCurveTo(bowX + 16, bowY - 26, bowX + 22, bowY - 8);
    ctx.quadraticCurveTo(bowX + 14, bowY + 3, bowX, bowY + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = c.light;
    ellipsePath(ctx, bowX - 2, bowY, 8, 8);
    ctx.fill();
    ctx.stroke();

    // Сумо-пучок на макушке
    ctx.fillStyle = '#2a1226';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 5;
    ellipsePath(ctx, 7, -196, 17, 18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd24a';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3.5;
    roundRect(ctx, -2, -187, 18, 10, 4);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(3, -199, 10, Math.PI * 1.05, Math.PI * 1.55);
    ctx.stroke();

    ctx.restore();
  }

  arm(ctx, x1, y1, x2, y2, skin, outline, shade, color) {
    const ang = Math.atan2(y2 - y1, x2 - x1);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 25;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = skin;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Открытая ладонь, которой пупс упирается в соперника
    ctx.save();
    ctx.translate(x2, y2);
    ctx.rotate(ang);
    if (color) {
      ctx.strokeStyle = '#fff9f0';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-10, -12);
      ctx.lineTo(-10, 12);
      ctx.stroke();
    }
    ctx.fillStyle = skin;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 5;
    roundRect(ctx, -4, -13, 28, 26, 11);
    ctx.fill();
    ctx.stroke();

    // Линии пальцев
    ctx.strokeStyle = 'rgba(150,80,65,.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(15, -7);
    ctx.lineTo(15, 7);
    ctx.moveTo(20, -5);
    ctx.lineTo(20, 5);
    ctx.stroke();

    // Большой палец
    ctx.fillStyle = skin;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4.5;
    ctx.save();
    ctx.translate(2, -14);
    ctx.rotate(-0.35);
    ellipsePath(ctx, 0, 0, 8, 6.5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Тень на ладони
    ctx.fillStyle = shade;
    ctx.globalAlpha *= 0.5;
    ellipsePath(ctx, 2, 6, 7, 5);
    ctx.fill();
    ctx.restore();
  }

  drawDbBubble(ctx, p, t) {
    if (p.out || p.level < 0.3) return;
    const c = COLORS[p.id];
    const [sx, sy] = worldToScreen(p.x, p.y);
    const scale = this.pupScale(p);
    const pop = Math.min(1, (p.level - 0.3) / 0.25);
    const bx = sx + (p.id === 'pink' ? -10 : 10);
    const by = sy - 244 * scale - Math.sin(t * 10 + (p.id === 'pink' ? 0 : 1)) * 1.5;
    const db = Math.round(p.db || 70);
    const label = `${db} ДБ`;

    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(pop, pop);
    ctx.rotate((p.id === 'pink' ? -1 : 1) * 0.05);
    ctx.font = `26px ${DISPLAY_FONT}`;
    const w = Math.max(104, ctx.measureText(label).width + 34);
    ctx.fillStyle = c.main;
    ctx.strokeStyle = '#2b0f28';
    ctx.lineWidth = 6;
    roundRect(ctx, -w / 2, -25, w, 48, 16);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-12, 21);
    ctx.lineTo(0, 38);
    ctx.lineTo(13, 21);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-10, 22);
    ctx.lineTo(11, 22);
    ctx.strokeStyle = c.main;
    ctx.lineWidth = 7;
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(43,15,40,.75)';
    ctx.strokeText(label, 0, -1);
    ctx.fillText(label, 0, -1);
    ctx.restore();
  }

  drawPopupLabel(ctx, p, t) {
    if (!p.callout || p.callout.life <= 0) return;
    const c = p.callout;
    const a = Math.max(0, c.life / c.maxLife);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(c.x, c.y - (1 - a) * 40);
    const s = 1 + (1 - a) * 0.35;
    ctx.scale(s, s);
    ctx.font = `${c.size || 40}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#2a0d28';
    ctx.strokeText(c.text, 0, 0);
    ctx.fillStyle = c.color || '#fff';
    ctx.fillText(c.text, 0, 0);
    ctx.restore();
  }

  // ---------- Частицы ----------

  drawParticles(ctx, particles) {
    for (const p of particles) {
      const a = Math.max(0, p.life / p.maxLife);
      if (p.type === 'dust') {
        ctx.save();
        ctx.globalAlpha = a * 0.5;
        ctx.fillStyle = p.color || '#ffe3c4';
        ellipsePath(ctx, p.x, p.y, p.size * (1.6 - a * 0.6), p.size * 0.72 * (1.6 - a * 0.6));
        ctx.fill();
        ctx.restore();
      } else if (p.type === 'star') {
        ctx.save();
        ctx.globalAlpha = Math.min(1, a * 1.6);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        drawStar(ctx, 0, 0, p.size, p.size * 0.42, p.points || 4, 0);
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.restore();
      } else if (p.type === 'confetti') {
        ctx.save();
        ctx.globalAlpha = Math.min(1, a * 2);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
        ctx.restore();
      } else if (p.type === 'ring') {
        ctx.save();
        ctx.globalAlpha = a * 0.8;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 6 * a + 1;
        ellipsePath(ctx, p.x, p.y, p.size * (1.8 - a), p.size * 0.62 * (1.8 - a));
        ctx.stroke();
        ctx.restore();
      } else if (p.type === 'spark') {
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * 0.45;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  drawPopups(ctx, popups) {
    for (const p of popups) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = Math.min(1, a * 1.8);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      const s = p.scale0 + (1 - a) * 0.25;
      ctx.scale(s, s);
      ctx.font = `${p.size}px ${DISPLAY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 12;
      ctx.strokeStyle = '#2a0d28';
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
  }
}
