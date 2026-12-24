import type { BotDef, Mood } from './bot';
import { t } from './i18n';

/** Everything the room needs to paint one frame. Sizes are in stage pixels. */
export interface RoomEnv {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  R: number;
  /** Seconds since the office opened, for the small animations. */
  t: number;
  /** Where the wall meets the floor. */
  horizon: number;
  desks: { def: BotDef; mood: Mood; x: number; y: number }[];
  meeting: { x: number; y: number } | null;
  coffee: { x: number; y: number } | null;
  /** Set when desks fill several rows: the strip below them with the table, the coffee and the plant. */
  loungeY: number | null;
}

const FONT = '"Nunito Variable", system-ui, sans-serif';
// Signs painted on the floor: looked up once, the room is drawn every frame.
const SIGN_MEETING = t('SALA DE DEBATE');
const SIGN_COFFEE = t('CAFÉ');
const rnd = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const hex = (c: string) => (c.startsWith('rgb') ? c.slice(4, -1).split(',').map(Number) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
const lerp = (a: string, b: string, k: number) => {
  const [x, y] = [hex(a), hex(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',')})`;
};

/** 0 during the day, 1 at night, in between at dawn and dusk. Follows the computer's clock. */
function nightAmount(date = new Date()) {
  const hour = date.getHours() + date.getMinutes() / 60;
  if (hour < 5.5 || hour >= 19.5) return 1;
  if (hour < 7) return (7 - hour) / 1.5;
  if (hour >= 18) return (hour - 18) / 1.5;
  return 0;
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[], fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawRoom(env: RoomEnv) {
  const { ctx, w, h, R, t, horizon } = env;
  const night = nightAmount();
  const day = 1 - night;

  // ---- wall ----
  const wall = ctx.createLinearGradient(0, 0, 0, horizon);
  wall.addColorStop(0, '#fbeedd');
  wall.addColorStop(1, '#f3dfc6');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, horizon);
  const railY = horizon * 0.7;
  ctx.fillStyle = '#ecd3b3';
  ctx.fillRect(0, railY, w, horizon - railY);
  ctx.fillStyle = '#dcbf9a';
  ctx.fillRect(0, railY, w, Math.max(2, R * 0.06));
  ctx.strokeStyle = 'rgba(150, 105, 60, 0.13)';
  ctx.lineWidth = 1.5;
  for (let x = R * 0.9; x < w; x += R * 1.7) {
    ctx.beginPath();
    ctx.moveTo(x, railY + R * 0.16);
    ctx.lineTo(x, horizon - R * 0.2);
    ctx.stroke();
  }

  // ---- wall decor ----
  const slots = Math.max(2, Math.min(7, Math.floor(w / (R * 4.6))));
  const windows: number[] = [];
  const decorTop = horizon * 0.1;
  const decorH = horizon * 0.52;
  for (let i = 0; i < slots; i++) {
    const cx = (w * (i + 0.5)) / slots;
    if (i % 2 === 0) {
      windows.push(cx);
      drawWindow(ctx, cx, decorTop, Math.min(R * 2.7, (w / slots) * 0.72), decorH, R, t, night, i);
    } else {
      const kind = ((i - 1) / 2) % 3;
      if (kind === 0) drawShelf(ctx, cx, decorTop + decorH * 0.62, R, i);
      else if (kind === 1) drawClock(ctx, cx, decorTop + decorH * 0.5, Math.min(R * 0.62, decorH * 0.42), R);
      else drawPoster(ctx, cx, decorTop + decorH * 0.05, R, decorH * 0.9);
    }
  }

  // ---- floor ----
  const floor = ctx.createLinearGradient(0, horizon, 0, h);
  floor.addColorStop(0, '#ecd2a8');
  floor.addColorStop(1, '#dfbf90');
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizon, w, h - horizon);
  const plank = R * 0.7;
  ctx.lineWidth = 1.5;
  for (let row = 0, y = horizon; y < h; row++, y += plank) {
    ctx.strokeStyle = 'rgba(120, 75, 30, 0.11)';
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120, 75, 30, 0.08)';
    for (let x = -rnd(row) * R * 3.4; x < w; x += R * 3.4) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + plank);
      ctx.stroke();
    }
  }
  // Baseboard and the shadow the wall throws on the floor.
  ctx.fillStyle = '#c9a57c';
  ctx.fillRect(0, horizon - R * 0.14, w, R * 0.14);
  const fall = ctx.createLinearGradient(0, horizon, 0, horizon + R * 0.8);
  fall.addColorStop(0, 'rgba(70, 40, 10, 0.18)');
  fall.addColorStop(1, 'rgba(70, 40, 10, 0)');
  ctx.fillStyle = fall;
  ctx.fillRect(0, horizon, w, R * 0.8);

  // ---- daylight coming through the windows ----
  if (day > 0.05) {
    for (const cx of windows) {
      const ww = R * 1.2;
      const reach = Math.min(h - horizon, R * 5.5);
      const shaft = ctx.createLinearGradient(0, horizon, 0, horizon + reach);
      shaft.addColorStop(0, `rgba(255, 250, 225, ${0.3 * day})`);
      shaft.addColorStop(1, 'rgba(255, 250, 225, 0)');
      ctx.fillStyle = shaft;
      ctx.beginPath();
      ctx.moveTo(cx - ww, horizon);
      ctx.lineTo(cx + ww, horizon);
      ctx.lineTo(cx + ww + R * 2.6, horizon + reach);
      ctx.lineTo(cx - ww + R * 1.2, horizon + reach);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (env.meeting) drawMeeting(ctx, env.meeting.x, env.meeting.y, R);

  // ---- night: dim the room, the lamps and screens light it back ----
  if (night > 0.02) {
    ctx.fillStyle = `rgba(30, 22, 70, ${0.2 * night})`;
    ctx.fillRect(0, 0, w, h);
    for (const d of env.desks) {
      const glow = ctx.createRadialGradient(d.x, d.y - R * 2.2, R * 0.2, d.x, d.y - R * 2.2, R * 3.6);
      glow.addColorStop(0, `rgba(255, 220, 150, ${0.3 * night})`);
      glow.addColorStop(1, 'rgba(255, 220, 150, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(d.x - R * 3.6, d.y - R * 5.8, R * 7.2, R * 7.2);
    }
  }

  // ---- furniture ----
  drawPlant(ctx, w - R * 1.15, env.loungeY ? env.loungeY + R * 1.1 : Math.min(h - R * 1.4, horizon + (h - horizon) * 0.72), R * 1.15, t, 1);
  if (!env.loungeY) drawPlant(ctx, R * 0.75, horizon + R * 0.75, R * 0.8, t, 2);
  if (env.coffee) drawCoffee(ctx, env.coffee.x, env.coffee.y, R, t);
  if (env.meeting) drawVacuum(ctx, w, env.loungeY ? env.loungeY + R * 1.3 : horizon + (h - horizon) * 0.36, R, t);
  env.desks.forEach((d, i) => drawDesk(ctx, d, R, t, i));

  // ---- dust in the light ----
  if (day > 0.3) {
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 16; i++) {
      const x = (rnd(i) * w + t * (6 + rnd(i + 50) * 8)) % w;
      const y = horizon * 0.4 + rnd(i + 20) * (h - horizon * 0.4) * 0.8 + Math.sin(t * 0.5 + i) * R * 0.3;
      ctx.globalAlpha = 0.22 * day * (0.5 + 0.5 * Math.sin(t * 0.8 + i * 2.1));
      ctx.beginPath();
      ctx.arc(x, y, 1.6 + rnd(i + 9) * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ---- soft vignette ----
  const vig = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.45, w / 2, h * 0.45, Math.max(w, h) * 0.8);
  vig.addColorStop(0, 'rgba(60, 35, 10, 0)');
  vig.addColorStop(1, 'rgba(60, 35, 10, 0.16)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

function drawWindow(ctx: CanvasRenderingContext2D, cx: number, top: number, ww: number, wh: number, R: number, t: number, night: number, seed: number) {
  const x = cx - ww / 2;
  const f = Math.max(4, R * 0.1);
  box(ctx, x - f + 3, top - f + 5, ww + f * 2, wh + f * 2, R * 0.22, 'rgba(90, 55, 20, 0.14)');
  box(ctx, x - f, top - f, ww + f * 2, wh + f * 2, R * 0.22, '#fffdf8');
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, top, ww, wh, R * 0.12);
  ctx.clip();
  const hour = new Date().getHours() + new Date().getMinutes() / 60;
  const dusk = Math.max(0, 1 - Math.abs(hour - 18.3) / 1.6) + Math.max(0, 1 - Math.abs(hour - 6.3) / 1.2);
  const sky = ctx.createLinearGradient(0, top, 0, top + wh);
  sky.addColorStop(0, lerp('#7cc6ff', '#12163a', night));
  sky.addColorStop(1, lerp(lerp('#e3f5ff', '#3d417d', night), '#ffb48a', Math.min(1, dusk) * 0.8));
  ctx.fillStyle = sky;
  ctx.fillRect(x, top, ww, wh);
  if (night > 0.5) {
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 9; i++) {
      ctx.globalAlpha = (night - 0.5) * 2 * (0.4 + 0.6 * Math.abs(Math.sin(t * 0.9 + i * 1.9 + seed)));
      ctx.beginPath();
      ctx.arc(x + rnd(i + seed * 7) * ww, top + rnd(i + seed * 13) * wh * 0.8, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (seed === 0) {
      oval(ctx, x + ww * 0.72, top + wh * 0.3, R * 0.24, R * 0.24, '#fdf6d8');
      oval(ctx, x + ww * 0.72 + R * 0.1, top + wh * 0.3 - R * 0.06, R * 0.2, R * 0.2, lerp('#7cc6ff', '#12163a', night));
    }
  } else {
    if (seed === 0) {
      oval(ctx, x + ww * 0.74, top + wh * 0.3, R * 0.4, R * 0.4, 'rgba(255, 236, 160, 0.45)');
      oval(ctx, x + ww * 0.74, top + wh * 0.3, R * 0.25, R * 0.25, '#ffe58a');
    }
    for (let i = 0; i < 2; i++) {
      const span = ww + R * 2.4;
      const px = x - R * 1.2 + ((t * (5 + i * 3) + rnd(seed * 3 + i) * span) % span);
      const py = top + wh * (0.28 + i * 0.3);
      const s = R * (0.26 + i * 0.07);
      ctx.fillStyle = `rgba(255, 255, 255, ${0.92 - night})`;
      for (const [dx, dy, k] of [[-1, 0.1, 0.8], [0, -0.25, 1.1], [1, 0.05, 0.9], [0.1, 0.25, 1.3]] as const) {
        ctx.beginPath();
        ctx.ellipse(px + dx * s, py + dy * s, s * k, s * 0.62 * k, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Rooftops far away.
  ctx.fillStyle = lerp('#b9d6ea', '#20244f', night);
  for (let i = 0; i < 6; i++) {
    const bw = ww / 5;
    const bh = wh * (0.12 + rnd(i + seed * 5) * 0.2);
    ctx.fillRect(x + i * bw * 0.9 - bw * 0.2, top + wh - bh, bw * 0.85, bh);
  }
  if (night > 0.5) {
    ctx.fillStyle = 'rgba(255, 214, 120, 0.85)';
    for (let i = 0; i < 8; i++) if (rnd(i + seed * 31) > 0.45) ctx.fillRect(x + rnd(i + seed) * ww * 0.94, top + wh - 4 - rnd(i * 3 + seed) * wh * 0.16, 2.5, 3);
  }
  // Glass reflection.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.beginPath();
  ctx.moveTo(x + ww * 0.08, top);
  ctx.lineTo(x + ww * 0.3, top);
  ctx.lineTo(x + ww * 0.1, top + wh);
  ctx.lineTo(x - ww * 0.12, top + wh);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(cx - f * 0.35, top, f * 0.7, wh);
  ctx.fillRect(x, top + wh * 0.46, ww, f * 0.7);
  box(ctx, x - f * 1.8, top + wh + f * 0.6, ww + f * 3.6, f * 1.2, f * 0.5, '#f1e2cc');
}

function drawShelf(ctx: CanvasRenderingContext2D, cx: number, y: number, R: number, seed: number) {
  const sw = R * 2.3;
  const colors = ['#ff6f91', '#6b4eff', '#2ec4b6', '#ffc93c', '#4dabf7', '#ff922b', '#51cf66'];
  let x = cx - sw / 2 + R * 0.14;
  for (let i = 0; i < 7; i++) {
    const bw = R * (0.14 + rnd(seed * 9 + i) * 0.1);
    const bh = R * (0.5 + rnd(seed * 5 + i) * 0.3);
    if (x + bw > cx + sw * 0.18) break;
    box(ctx, x, y - bh, bw, bh, 2, colors[(i + seed) % colors.length]);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(x + bw * 0.25, y - bh * 0.8, bw * 0.5, 2);
    x += bw + 2;
  }
  // A little pot and a trophy.
  box(ctx, cx + sw * 0.22, y - R * 0.3, R * 0.34, R * 0.3, [2, 2, R * 0.1, R * 0.1], '#d98b5f');
  oval(ctx, cx + sw * 0.22 + R * 0.08, y - R * 0.46, R * 0.14, R * 0.2, '#4fae7b');
  oval(ctx, cx + sw * 0.22 + R * 0.26, y - R * 0.5, R * 0.14, R * 0.24, '#63c08d');
  box(ctx, cx - sw / 2 + 3, y + 4, sw, R * 0.13, R * 0.05, 'rgba(90, 55, 20, 0.14)');
  box(ctx, cx - sw / 2, y, sw, R * 0.13, R * 0.05, '#c79a6b');
}

function drawClock(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, R: number) {
  oval(ctx, cx + 3, cy + 5, r, r, 'rgba(90, 55, 20, 0.14)');
  oval(ctx, cx, cy, r, r, '#3a3346');
  oval(ctx, cx, cy, r * 0.86, r * 0.86, '#fffdf8');
  ctx.strokeStyle = '#3a3346';
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.lineWidth = i % 3 === 0 ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.66, cy + Math.sin(a) * r * 0.66);
    ctx.lineTo(cx + Math.cos(a) * r * 0.76, cy + Math.sin(a) * r * 0.76);
    ctx.stroke();
  }
  const now = new Date();
  const hand = (turn: number, len: number, width: number, color: string) => {
    const a = turn * Math.PI * 2 - Math.PI / 2;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r * len, cy + Math.sin(a) * r * len);
    ctx.stroke();
  };
  hand(((now.getHours() % 12) + now.getMinutes() / 60) / 12, 0.42, Math.max(2.5, R * 0.06), '#3a3346');
  hand((now.getMinutes() + now.getSeconds() / 60) / 60, 0.62, Math.max(2, R * 0.045), '#3a3346');
  hand((now.getSeconds() + now.getMilliseconds() / 1000) / 60, 0.68, 1.4, '#ff6f91');
  oval(ctx, cx, cy, r * 0.07, r * 0.07, '#ff6f91');
}

function drawPoster(ctx: CanvasRenderingContext2D, cx: number, top: number, R: number, ph: number) {
  const pw = Math.min(R * 1.7, ph * 0.8);
  box(ctx, cx - pw / 2 + 3, top + 5, pw, ph, R * 0.08, 'rgba(90, 55, 20, 0.14)');
  box(ctx, cx - pw / 2, top, pw, ph, R * 0.08, '#fffdf8');
  const g = ctx.createLinearGradient(0, top, 0, top + ph);
  g.addColorStop(0, '#8a72ff');
  g.addColorStop(1, '#6b4eff');
  box(ctx, cx - pw / 2 + pw * 0.07, top + pw * 0.07, pw * 0.86, ph - pw * 0.14, R * 0.05, g as unknown as string);
  const fy = top + ph * 0.42;
  oval(ctx, cx - pw * 0.15, fy, pw * 0.07, pw * 0.1, '#fff');
  oval(ctx, cx + pw * 0.15, fy, pw * 0.07, pw * 0.1, '#fff');
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = Math.max(2, pw * 0.04);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, fy + pw * 0.12, pw * 0.13, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = `900 ${Math.max(8, pw * 0.13)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('KODEBOTS', cx, top + ph * 0.84);
}

function drawMeeting(ctx: CanvasRenderingContext2D, x: number, y: number, R: number) {
  oval(ctx, x, y + R * 0.06, R * 4.4, R * 1.42, 'rgba(70, 40, 10, 0.10)');
  oval(ctx, x, y, R * 4.4, R * 1.4, '#cfc4ff');
  oval(ctx, x, y, R * 4.0, R * 1.24, '#ded6ff');
  ctx.strokeStyle = 'rgba(107, 78, 255, 0.35)';
  ctx.lineWidth = 2;
  ctx.setLineDash([3, 9]);
  ctx.beginPath();
  ctx.ellipse(x, y, R * 3.6, R * 1.08, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // Round table: shadow, leg, side and top.
  oval(ctx, x, y + R * 0.3, R * 0.95, R * 0.3, 'rgba(70, 40, 10, 0.18)');
  box(ctx, x - R * 0.1, y - R * 0.1, R * 0.2, R * 0.42, 3, '#b98a5c');
  oval(ctx, x, y - R * 0.08, R * 0.95, R * 0.36, '#cfa273');
  oval(ctx, x, y - R * 0.2, R * 0.95, R * 0.36, '#f6e0bd');
  oval(ctx, x - R * 0.25, y - R * 0.26, R * 0.3, R * 0.1, 'rgba(255,255,255,0.5)');
  ctx.fillStyle = 'rgba(86, 60, 210, 0.75)';
  ctx.font = `800 ${Math.max(10, R * 0.23)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(SIGN_MEETING, x, y + R * 0.98);
}

function drawPlant(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, seed: number) {
  oval(ctx, x, y + s * 0.02, s * 0.5, s * 0.14, 'rgba(70, 40, 10, 0.18)');
  const sway = Math.sin(t * 0.9 + seed) * 0.05;
  const leaves: [number, number, number, string][] = [
    [-0.55, -1.25, -0.5, '#3f9b6c'],
    [0.5, -1.3, 0.5, '#4fae7b'],
    [-0.2, -1.7, -0.15, '#63c08d'],
    [0.22, -1.62, 0.2, '#3f9b6c'],
    [0, -1.95, 0, '#57b783'],
  ];
  for (const [dx, dy, rot, color] of leaves) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x + dx * s * 0.8, y + dy * s * 0.72, s * 0.2, s * 0.5, rot + sway, 0, Math.PI * 2);
    ctx.fill();
  }
  box(ctx, x - s * 0.36, y - s * 0.62, s * 0.72, s * 0.62, [s * 0.05, s * 0.05, s * 0.2, s * 0.2], '#d98b5f');
  box(ctx, x - s * 0.4, y - s * 0.66, s * 0.8, s * 0.14, s * 0.06, '#e59c70');
}

function drawCoffee(ctx: CanvasRenderingContext2D, spotX: number, y: number, R: number, t: number) {
  const x = spotX - R * 1.7;
  const cw = R * 2.1;
  oval(ctx, x, y + R * 0.05, cw * 0.56, R * 0.2, 'rgba(70, 40, 10, 0.18)');
  // Counter: front, then top.
  box(ctx, x - cw / 2, y - R * 0.95, cw, R * 0.95, [0, 0, R * 0.12, R * 0.12], '#f4e6d2');
  box(ctx, x - cw / 2 + R * 0.12, y - R * 0.78, cw / 2 - R * 0.18, R * 0.62, R * 0.06, '#ead7bd');
  box(ctx, x + R * 0.06, y - R * 0.78, cw / 2 - R * 0.18, R * 0.62, R * 0.06, '#ead7bd');
  oval(ctx, x - R * 0.12, y - R * 0.47, R * 0.04, R * 0.04, '#b98a5c');
  oval(ctx, x + R * 0.18, y - R * 0.47, R * 0.04, R * 0.04, '#b98a5c');
  box(ctx, x - cw / 2 - R * 0.06, y - R * 1.2, cw + R * 0.12, R * 0.28, R * 0.08, '#c79a6b');
  box(ctx, x - cw / 2 - R * 0.06, y - R * 1.2, cw + R * 0.12, R * 0.1, R * 0.08, '#d9b084');
  // Machine.
  const mx = x - R * 0.35;
  box(ctx, mx - R * 0.48, y - R * 2.2, R * 0.96, R * 1.02, R * 0.14, '#3a3346');
  box(ctx, mx - R * 0.48, y - R * 2.2, R * 0.96, R * 0.3, [R * 0.14, R * 0.14, 0, 0], '#ff6f91');
  box(ctx, mx - R * 0.32, y - R * 1.78, R * 0.64, R * 0.5, R * 0.06, '#221c2e');
  box(ctx, mx - R * 0.06, y - R * 1.78, R * 0.12, R * 0.14, 2, '#8b8499');
  oval(ctx, mx + R * 0.3, y - R * 2.05, R * 0.06, R * 0.06, '#7dffb0');
  box(ctx, mx - R * 0.13, y - R * 1.5, R * 0.26, R * 0.22, [0, 0, R * 0.06, R * 0.06], '#fffdf8');
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = R * 0.04;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.45 + i / 3) % 1;
    ctx.globalAlpha = Math.sin(p * Math.PI) * 0.8;
    ctx.beginPath();
    const sx = mx + (i - 1) * R * 0.12 + Math.sin(p * 6 + i) * R * 0.05;
    ctx.moveTo(sx, y - R * 2.25 - p * R * 0.5);
    ctx.quadraticCurveTo(sx + R * 0.1, y - R * 2.35 - p * R * 0.5, sx, y - R * 2.45 - p * R * 0.5);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Cups and a cookie jar.
  for (let i = 0; i < 3; i++) box(ctx, x + R * 0.32 + i * R * 0.04, y - R * 1.38 - i * R * 0.1, R * 0.26, R * 0.18, [0, 0, R * 0.05, R * 0.05], i % 2 ? '#ffe3ea' : '#fffdf8');
  box(ctx, x + R * 0.68, y - R * 1.62, R * 0.3, R * 0.42, R * 0.08, 'rgba(255,255,255,0.65)');
  oval(ctx, x + R * 0.83, y - R * 1.36, R * 0.09, R * 0.06, '#c98a4b');
  oval(ctx, x + R * 0.78, y - R * 1.27, R * 0.09, R * 0.06, '#b9783d');
  box(ctx, x + R * 0.66, y - R * 1.68, R * 0.34, R * 0.09, R * 0.04, '#ff6f91');
  ctx.fillStyle = 'rgba(123, 74, 45, 0.85)';
  ctx.font = `800 ${Math.max(10, R * 0.23)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(SIGN_COFFEE, x, y + R * 0.48);
}

/** A small robot vacuum that wanders the floor. Pure decoration. */
function drawVacuum(ctx: CanvasRenderingContext2D, w: number, baseY: number, R: number, t: number) {
  const x = w * (0.5 + 0.4 * Math.sin(t * 0.11));
  const y = baseY + R * 0.3 * Math.sin(t * 0.37);
  const r = R * 0.3;
  oval(ctx, x, y + r * 0.2, r * 1.05, r * 0.42, 'rgba(70, 40, 10, 0.2)');
  oval(ctx, x, y, r, r * 0.42, '#3a3346');
  oval(ctx, x, y - r * 0.1, r, r * 0.42, '#56506a');
  oval(ctx, x, y - r * 0.12, r * 0.5, r * 0.2, '#6b6580');
  oval(ctx, x + Math.cos(t * 0.11) * r * 0.6, y - r * 0.12, r * 0.09, r * 0.06, Math.sin(t * 4) > 0 ? '#7dffb0' : '#2e8a58');
}

function drawDesk(ctx: CanvasRenderingContext2D, d: RoomEnv['desks'][number], R: number, t: number, index: number) {
  const { def, mood } = d;
  const px = d.x;
  const py = d.y;
  const dw = R * 3.5;
  const top = py - R * 3.25;
  const topH = R * 0.42;
  const frontH = R * 0.56;
  const legBottom = py - R * 1.78;

  // Floor mat where the bot stands.
  oval(ctx, px, py, R * 2.1, R * 0.8, def.light);
  ctx.strokeStyle = def.color;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(px, py, R * 1.85, R * 0.68, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Desk shadow, legs, front and top.
  oval(ctx, px, legBottom + R * 0.03, dw * 0.52, R * 0.2, 'rgba(70, 40, 10, 0.2)');
  for (const side of [-1, 1]) box(ctx, px + side * (dw / 2 - R * 0.3) - R * 0.09, top + topH, R * 0.18, legBottom - top - topH, [0, 0, 3, 3], '#b98a5c');
  box(ctx, px - dw / 2 + R * 0.08, top + topH, dw - R * 0.16, frontH, [0, 0, R * 0.1, R * 0.1], '#e3bf92');
  box(ctx, px - dw / 2 + R * 0.08, top + topH, dw - R * 0.16, R * 0.1, 0, 'rgba(120, 75, 30, 0.14)');
  ctx.fillStyle = '#f8e4c4';
  ctx.beginPath();
  ctx.moveTo(px - dw / 2 + R * 0.2, top);
  ctx.lineTo(px + dw / 2 - R * 0.2, top);
  ctx.quadraticCurveTo(px + dw / 2, top, px + dw / 2, top + topH * 0.8);
  ctx.lineTo(px + dw / 2, top + topH);
  ctx.lineTo(px - dw / 2, top + topH);
  ctx.lineTo(px - dw / 2, top + topH * 0.8);
  ctx.quadraticCurveTo(px - dw / 2, top, px - dw / 2 + R * 0.2, top);
  ctx.fill();
  box(ctx, px - dw / 2, top + topH - R * 0.07, dw, R * 0.09, R * 0.04, '#d6ae7f');

  // Name plate.
  ctx.font = `800 ${Math.max(10, R * 0.22)}px ${FONT}`;
  let label = def.role.toUpperCase();
  while (label.length > 4 && ctx.measureText(label).width > dw * 0.7) label = label.slice(0, -2).trimEnd() + '…';
  const lw = ctx.measureText(label).width + R * 0.44;
  box(ctx, px - lw / 2, top + topH + R * 0.14, lw, R * 0.32, R * 0.16, def.color);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, px, top + topH + R * 0.31);
  ctx.textBaseline = 'alphabetic';

  // Monitor.
  const sw = R * 1.55;
  const sh = R * 0.98;
  const sy = top - sh - R * 0.12;
  box(ctx, px - R * 0.09, top - R * 0.2, R * 0.18, R * 0.32, 2, '#56506a');
  oval(ctx, px, top + R * 0.14, R * 0.36, R * 0.09, '#3a3346');
  box(ctx, px - sw / 2 - R * 0.08, sy - R * 0.08, sw + R * 0.16, sh + R * 0.16, R * 0.14, '#3a3346');
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(px - sw / 2, sy, sw, sh, R * 0.07);
  ctx.clip();
  drawScreen(ctx, px - sw / 2, sy, sw, sh, R, t, def, mood, index);
  ctx.restore();
  // The screen lights the desk a little.
  const lit = mood === 'sleep' ? 0.08 : 0.3;
  const glow = ctx.createRadialGradient(px, top + topH * 0.4, 0, px, top + topH * 0.4, R * 1.2);
  glow.addColorStop(0, `rgba(255, 255, 255, ${lit})`);
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - R * 1.2, top, R * 2.4, topH);

  // Keyboard and the things each bot keeps on the desk.
  box(ctx, px - R * 0.5, top + topH * 0.48, R * 1.0, R * 0.16, R * 0.04, '#fffdf8');
  ctx.fillStyle = 'rgba(42, 34, 51, 0.18)';
  for (let i = 0; i < 7; i++) ctx.fillRect(px - R * 0.44 + i * R * 0.13, top + topH * 0.48 + R * 0.05, R * 0.08, R * 0.05);
  const lx = px - dw / 2 + R * 0.42;
  box(ctx, lx - R * 0.13, top - R * 0.08, R * 0.26, R * 0.28, [2, 2, R * 0.07, R * 0.07], def.color);
  ctx.strokeStyle = def.color;
  ctx.lineWidth = R * 0.05;
  ctx.beginPath();
  ctx.arc(lx + R * 0.13, top + R * 0.05, R * 0.08, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  const rx = px + dw / 2 - R * 0.45;
  const kind = index % 4;
  if (kind === 0) {
    box(ctx, rx - R * 0.16, top - R * 0.06, R * 0.32, R * 0.26, [2, 2, R * 0.08, R * 0.08], '#d98b5f');
    for (const [dx, rot] of [[-0.14, -0.5], [0.14, 0.5], [0, 0]] as const) {
      ctx.fillStyle = dx === 0 ? '#63c08d' : '#4fae7b';
      ctx.beginPath();
      ctx.ellipse(rx + dx * R, top - R * 0.26, R * 0.09, R * 0.24, rot + Math.sin(t + index) * 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 1) {
    oval(ctx, rx, top + R * 0.16, R * 0.2, R * 0.06, '#3a3346');
    ctx.strokeStyle = '#3a3346';
    ctx.lineWidth = R * 0.06;
    ctx.beginPath();
    ctx.moveTo(rx, top + R * 0.14);
    ctx.lineTo(rx + R * 0.1, top - R * 0.3);
    ctx.lineTo(rx - R * 0.12, top - R * 0.5);
    ctx.stroke();
    ctx.fillStyle = '#ffc93c';
    ctx.beginPath();
    ctx.moveTo(rx - R * 0.3, top - R * 0.42);
    ctx.lineTo(rx - R * 0.02, top - R * 0.6);
    ctx.lineTo(rx - R * 0.14, top - R * 0.34);
    ctx.closePath();
    ctx.fill();
    oval(ctx, rx - R * 0.25, top + R * 0.08, R * 0.34, R * 0.1, 'rgba(255, 220, 130, 0.35)');
  } else if (kind === 2) {
    const books = ['#ff6f91', '#4dabf7', '#51cf66'];
    books.forEach((c, i) => box(ctx, rx - R * 0.26 + i * R * 0.03, top + R * 0.1 - i * R * 0.11, R * 0.5, R * 0.1, 2, c));
  } else {
    oval(ctx, rx, top + R * 0.06, R * 0.17, R * 0.13, '#ffd43b');
    oval(ctx, rx + R * 0.08, top - R * 0.08, R * 0.1, R * 0.1, '#ffd43b');
    oval(ctx, rx + R * 0.19, top - R * 0.06, R * 0.06, R * 0.03, '#ff922b');
    oval(ctx, rx + R * 0.1, top - R * 0.1, R * 0.02, R * 0.02, '#2a2233');
  }
}

function drawScreen(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, R: number, t: number, def: BotDef, mood: Mood, index: number) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  if (mood === 'work') {
    ctx.fillStyle = '#241d33';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#3a3150';
    ctx.fillRect(x, y, w, h * 0.16);
    ['#ff6f91', '#ffc93c', '#51cf66'].forEach((c, i) => oval(ctx, x + R * 0.1 + i * R * 0.1, y + h * 0.08, R * 0.03, R * 0.03, c));
    const lh = h * 0.13;
    const scroll = (t * 1.6 + index) % 1;
    const palette = ['#c9bfff', def.light, '#7dffb0', '#ffd6a5'];
    for (let i = -1; i < 7; i++) {
      const row = Math.floor(t * 1.6 + index) + i;
      const ly = y + h * 0.22 + (i - scroll + 1) * lh;
      if (ly < y + h * 0.17) continue;
      const indent = Math.floor(rnd(row) * 3) * w * 0.07;
      ctx.fillStyle = palette[Math.floor(rnd(row + 3) * palette.length)];
      ctx.globalAlpha = 0.9;
      ctx.fillRect(x + w * 0.08 + indent, ly, w * (0.2 + rnd(row + 7) * 0.5), lh * 0.42);
    }
    ctx.globalAlpha = 1;
    return;
  }
  if (mood === 'sleep') {
    ctx.fillStyle = '#2b2540';
    ctx.fillRect(x, y, w, h);
    oval(ctx, cx, cy, h * 0.2, h * 0.2, 'rgba(253, 246, 216, 0.7)');
    oval(ctx, cx + h * 0.09, cy - h * 0.05, h * 0.17, h * 0.17, '#2b2540');
    return;
  }
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, def.light);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = def.dark;
  ctx.strokeStyle = def.dark;
  ctx.lineCap = 'round';
  ctx.textAlign = 'center';
  if (mood === 'think') {
    for (let i = 0; i < 3; i++) oval(ctx, cx + (i - 1) * w * 0.17, cy + Math.sin(t * 5 - i * 0.9) * h * 0.08, h * 0.07, h * 0.07, def.color);
  } else if (mood === 'happy') {
    ctx.lineWidth = h * 0.1;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.16, cy);
    ctx.lineTo(cx - w * 0.04, cy + h * 0.16);
    ctx.lineTo(cx + w * 0.18, cy - h * 0.16);
    ctx.stroke();
  } else if (mood === 'wait' || mood === 'angry') {
    ctx.font = `900 ${h * 0.6}px ${FONT}`;
    ctx.fillText(mood === 'wait' ? '?' : '!', cx, cy + h * 0.2);
  } else {
    // Idle: a tiny chart that breathes.
    for (let i = 0; i < 5; i++) {
      const bh = h * (0.18 + 0.3 * Math.abs(Math.sin(t * 0.7 + i * 1.3 + index)));
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = i % 2 ? def.color : def.dark;
      ctx.beginPath();
      ctx.roundRect(x + w * (0.16 + i * 0.145), y + h * 0.82 - bh, w * 0.1, bh, 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Shine.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w * 0.4, y);
  ctx.lineTo(x + w * 0.12, y + h);
  ctx.lineTo(x, y + h);
  ctx.fill();
}
