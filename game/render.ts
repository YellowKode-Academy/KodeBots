/**
 * Draws one frame. It only reads the game, the layout and the effects; nothing here decides
 * anything. The bots are the ones of the office (src/bot.ts), so they look and move the same.
 */
import { Bot, makeDef } from '../src/bot';
import { BOT_COLORS, BOT_NAMES, botSpot, INK, type Fx } from './fx';
import { exampleSpots, KEY_HINTS, trackPoint, type Layout, type Rect } from './layout';
import { DAYS, front, hidden, multiplier, RULES, toCome, type Kind, type Piece, type State } from './logic';
import { LANG_TAG, say, type Lang } from './texts';

const FONT = '"Nunito Variable", system-ui, -apple-system, "Segoe UI", sans-serif';
const DARK: readonly string[] = ['#20897f', '#b38d2a', '#b34e66', '#4b37b3'];
const PAPER = '#fffdf8';
const RED = '#e5484d';
/** The wall behind everything. */
export const WALL = '#f5efe4';
/**
 * Colors of the small writing: each one reads at 4.5 to 1 or better where it is used (the first
 * four on the wall, the last two under white letters). tests/unit/game-screen.test.mjs measures it.
 */
export const TEXT = { ink: INK, muted: '#5d5568', violet: '#5a3ff0', gold: '#8a6200', green: '#25774b', badge: '#c2353b' } as const;
const SHAPES = ['blob', 'hex', 'squircle', 'squircle'] as const;
const IDS = ['lupa', 'byte', 'tinta', 'maestro'];
const TAU = Math.PI * 2;

type Ctx = CanvasRenderingContext2D;

export interface View {
  lang: Lang;
  /** Show the key of each bot: someone is playing with a keyboard. */
  keys: boolean;
  bots: Bot[];
  /** Hops already given to each bot. */
  hops: number[];
  /** Screen size the bots were last placed for. */
  placed: string;
  /** The part of the picture under the start card, so the example jobs are drawn clear of it. */
  cover: Rect | null;
}

export function createView(lang: Lang): View {
  const bots = IDS.map((id, i) => {
    const bot = new Bot(makeDef({ id, name: BOT_NAMES[i], role: '', color: BOT_COLORS[i], shape: SHAPES[i] }, [0.5, 0.5]));
    bot.crown = i === 3;
    return bot;
  });
  return { lang, keys: false, bots, hops: [0, 0, 0, 0], placed: '', cover: null };
}

/**
 * Rounded rectangles for a browser that does not draw them yet (phones a few years old). The
 * bots of the office use them too, so without this the game would be a blank page there.
 */
export function ensureRoundRect(c: Ctx) {
  if (typeof c.roundRect === 'function') return;
  const proto = Object.getPrototypeOf(c) as { roundRect?: unknown };
  proto.roundRect = function (this: Ctx, x: number, y: number, w: number, h: number, radii: number | number[] = 0) {
    const list = (Array.isArray(radii) ? radii : [radii]).map((r) => (typeof r === 'number' && r > 0 ? r : 0));
    // One value for all corners, or top-left, top-right, bottom-right, bottom-left, as the standard says.
    const [tl, tr, br, bl] = list.length >= 4 ? list : list.length === 3 ? [list[0], list[1], list[2], list[1]] : list.length === 2 ? [list[0], list[1], list[0], list[1]] : [list[0] ?? 0, list[0] ?? 0, list[0] ?? 0, list[0] ?? 0];
    const k = Math.min(1, Math.abs(w) / (Math.max(tl + tr, bl + br) || 1), Math.abs(h) / (Math.max(tl + bl, tr + br) || 1));
    this.moveTo(x + tl * k, y);
    this.arcTo(x + w, y, x + w, y + h, tr * k);
    this.arcTo(x + w, y + h, x, y + h, br * k);
    this.arcTo(x, y + h, x, y, bl * k);
    this.arcTo(x, y, x + w, y, tl * k);
    this.closePath();
  };
}

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

/** Sets the font so that `text` fits in `max` pixels, and returns the size used. */
function fit(c: Ctx, text: string, max: number, size: number, weight = 800, family = FONT): number {
  let px = Math.max(6, size);
  c.font = `${weight} ${px}px ${family}`;
  const wide = c.measureText(text).width;
  if (wide > max && wide > 0) {
    px = Math.max(6, (px * max) / wide);
    c.font = `${weight} ${px}px ${family}`;
  }
  return px;
}

/** Text with a light edge, readable over anything. */
function label(c: Ctx, text: string, x: number, y: number, color: string, edge = PAPER) {
  c.lineJoin = 'round';
  c.strokeStyle = edge;
  c.strokeText(text, x, y);
  c.fillStyle = color;
  c.fillText(text, x, y);
}

function jobPath(c: Ctx, x: number, y: number, r: number, kind: Kind) {
  c.beginPath();
  if (kind === 0) {
    c.arc(x, y, r, 0, TAU);
  } else if (kind === 1) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 6;
      const px = x + Math.cos(a) * r * 1.1;
      const py = y + Math.sin(a) * r * 1.1;
      if (i) c.lineTo(px, py);
      else c.moveTo(px, py);
    }
    c.closePath();
  } else {
    c.roundRect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, r * 0.5);
  }
}

/** The mark of each kind of work: a magnifier, code brackets, a pen. */
function jobIcon(c: Ctx, x: number, y: number, r: number, kind: Kind) {
  c.strokeStyle = INK;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.lineWidth = r * 0.17;
  c.beginPath();
  if (kind === 0) {
    c.arc(x - r * 0.1, y - r * 0.1, r * 0.32, 0, TAU);
    c.moveTo(x + r * 0.14, y + r * 0.14);
    c.lineTo(x + r * 0.46, y + r * 0.46);
  } else if (kind === 1) {
    c.moveTo(x - r * 0.18, y - r * 0.32);
    c.lineTo(x - r * 0.5, y);
    c.lineTo(x - r * 0.18, y + r * 0.32);
    c.moveTo(x + r * 0.18, y - r * 0.32);
    c.lineTo(x + r * 0.5, y);
    c.lineTo(x + r * 0.18, y + r * 0.32);
  } else {
    c.moveTo(x - r * 0.38, y + r * 0.22);
    c.lineTo(x + r * 0.3, y - r * 0.42);
    c.moveTo(x - r * 0.42, y + r * 0.5);
    c.lineTo(x + r * 0.42, y + r * 0.5);
  }
  c.stroke();
}

/** One job: the shape and the color of its bot, with the mark of its kind. */
function drawJob(c: Ctx, x: number, y: number, r: number, kind: Kind, next = false, t = 0) {
  if (next) {
    // The ring says "this one is next".
    const pulse = 1 + 0.08 * Math.sin(t * 9);
    c.strokeStyle = INK;
    c.lineWidth = r * 0.16;
    c.beginPath();
    c.arc(x, y, r * 1.42 * pulse, 0, TAU);
    c.stroke();
    c.strokeStyle = PAPER;
    c.lineWidth = r * 0.08;
    c.stroke();
  }
  c.fillStyle = DARK[kind];
  jobPath(c, x, y + r * 0.14, r, kind);
  c.fill();
  c.fillStyle = BOT_COLORS[kind];
  jobPath(c, x, y, r, kind);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,0.35)';
  c.beginPath();
  c.ellipse(x - r * 0.3, y - r * 0.5, r * 0.3, r * 0.14, -0.5, 0, TAU);
  c.fill();
  jobIcon(c, x, y, r, kind);
}

function eyes(c: Ctx, x: number, y: number, r: number, gap: number, angry: boolean, lx = 0, ly = 0) {
  for (const side of [-1, 1]) {
    const ex = x + side * gap;
    c.fillStyle = '#fff';
    c.beginPath();
    c.ellipse(ex, y, r, r * 1.2, 0, 0, TAU);
    c.fill();
    c.fillStyle = INK;
    c.beginPath();
    c.arc(ex + lx * r * 0.4, y + ly * r * 0.5, r * 0.5, 0, TAU);
    c.fill();
    if (angry) {
      c.strokeStyle = INK;
      c.lineCap = 'round';
      c.lineWidth = r * 0.5;
      c.beginPath();
      c.moveTo(ex + side * r * 1.2, y - r * 2);
      c.lineTo(ex - side * r * 0.9, y - r * 1.2);
      c.stroke();
    }
  }
}

function drawBackground(c: Ctx, l: Layout, fx: Fx) {
  c.fillStyle = WALL;
  c.fillRect(0, 0, l.w, l.h);
  // The floor where the bots stand.
  const floor = l.pads[0].y;
  c.fillStyle = '#ece2d0';
  c.fillRect(0, floor, l.w, l.h - floor);
  c.fillStyle = 'rgba(42, 34, 51, 0.06)';
  c.fillRect(0, floor, l.w, 2);

  // The track, with marks that crawl towards the desk.
  const { x0, y0, x1, y1 } = l.track;
  const u = l.unit;
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(42, 34, 51, 0.055)';
  c.lineWidth = u * 1.02;
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.stroke();
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const dx = (x1 - x0) / len;
  const dy = (y1 - y0) / len;
  c.strokeStyle = 'rgba(42, 34, 51, 0.09)';
  c.lineWidth = u * 0.07;
  const gap = u * 0.9;
  for (let d = (fx.t * u * 0.6) % gap; d < len - u * 0.4; d += gap) {
    const px = x0 + dx * d;
    const py = y0 + dy * d;
    c.beginPath();
    c.moveTo(px - dy * u * 0.16 - dx * u * 0.12, py + dx * u * 0.16 - dy * u * 0.12);
    c.lineTo(px, py);
    c.lineTo(px + dy * u * 0.16 - dx * u * 0.12, py - dx * u * 0.16 - dy * u * 0.12);
    c.stroke();
  }
}

/** On a wide screen the sides would be bare wall: a window and a plant on each, as in the office. */
function drawDecor(c: Ctx, l: Layout, fx: Fx) {
  if (!l.vertical || l.w < 900) return;
  const u = l.unit;
  const floor = l.pads[0].y;
  for (const side of [-1, 1]) {
    const x = l.w / 2 + side * Math.min(l.w * 0.36, l.w / 2 - u * 2.4);
    const ww = u * 3;
    const wh = u * 2.2;
    const wy = l.top + u * 1.3;
    c.fillStyle = PAPER;
    rr(c, x - ww / 2 - u * 0.12, wy - u * 0.12, ww + u * 0.24, wh + u * 0.24, u * 0.16);
    c.fill();
    c.fillStyle = '#cfe9f8';
    rr(c, x - ww / 2, wy, ww, wh, u * 0.08);
    c.fill();
    // A cloud that drifts across the pane and comes back.
    const drift = ((fx.t * 0.02 + (side > 0 ? 0.5 : 0)) % 1) * (ww - u * 1.2);
    c.save();
    rr(c, x - ww / 2, wy, ww, wh, u * 0.08);
    c.clip();
    c.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (const [dx, dy, r] of [[0, 0, 0.3], [0.34, -0.08, 0.36], [0.7, 0.02, 0.26]]) {
      c.beginPath();
      c.arc(x - ww / 2 + u * 0.3 + drift + dx * u, wy + wh * 0.4 + dy * u, r * u, 0, TAU);
      c.fill();
    }
    c.restore();
    c.fillStyle = PAPER;
    c.fillRect(x - u * 0.05, wy, u * 0.1, wh);
    c.fillRect(x - ww / 2, wy + wh / 2 - u * 0.05, ww, u * 0.1);

    // The plant, on the floor line, swaying a little.
    const px = x + side * u * 0.4;
    for (let i = -1; i <= 1; i++) {
      c.save();
      c.translate(px, floor - u * 0.75);
      c.rotate(i * 0.5 + Math.sin(fx.t * 1.1 + i + side) * 0.04);
      c.fillStyle = i === 0 ? '#4f9d69' : '#3f8a5a';
      c.beginPath();
      c.ellipse(0, -u * 0.55, u * 0.24, u * 0.62, 0, 0, TAU);
      c.fill();
      c.restore();
    }
    c.fillStyle = '#c9704a';
    c.beginPath();
    c.moveTo(px - u * 0.42, floor - u * 0.8);
    c.lineTo(px + u * 0.42, floor - u * 0.8);
    c.lineTo(px + u * 0.3, floor - u * 0.02);
    c.lineTo(px - u * 0.3, floor - u * 0.02);
    c.closePath();
    c.fill();
    c.fillStyle = '#b55f3c';
    rr(c, px - u * 0.47, floor - u * 0.86, u * 0.94, u * 0.16, u * 0.05);
    c.fill();
  }
}

/** The inbox that never empties: a tray with a temper and a count of what is still to come. */
function drawInbox(c: Ctx, l: Layout, s: State, fx: Fx) {
  const u = l.unit;
  const x = l.track.x0;
  const y = l.track.y0 + Math.sin(fx.t * 3) * u * 0.02;
  const w = u * 1.7;
  const h = u * 1.05;
  // Paper sticking out.
  c.fillStyle = PAPER;
  c.strokeStyle = 'rgba(42, 34, 51, 0.18)';
  c.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    rr(c, x - w * 0.36 + i * u * 0.07, y - h * 0.72 + i * u * 0.07, w * 0.66, h * 0.5, u * 0.05);
    c.fill();
    c.stroke();
  }
  c.fillStyle = '#3a3346';
  rr(c, x - w / 2, y - h * 0.42, w, h * 0.92, u * 0.2);
  c.fill();
  c.fillStyle = '#56506a';
  rr(c, x - w / 2, y - h * 0.42, w, h * 0.3, u * 0.2);
  c.fill();
  const f = hidden(s) ? null : front(s);
  const look = f ? trackPoint(l, f.piece.pos) : trackPoint(l, 1);
  const d = Math.hypot(look.x - x, look.y - y) || 1;
  eyes(c, x, y - h * 0.04, u * 0.13, u * 0.3, true, (look.x - x) / d, (look.y - y) / d);
  // The mouth opens to spit the next piece.
  const open = Math.min(1, fx.mouth * 5);
  c.fillStyle = '#1d1826';
  rr(c, x - u * 0.34, y + h * 0.2, u * 0.68, u * (0.09 + 0.16 * open), u * 0.06);
  c.fill();
  const n = toCome(s);
  if (n > 0) {
    const bx = x + w * 0.46;
    const by = y - h * 0.44;
    c.fillStyle = TEXT.badge;
    c.beginPath();
    c.arc(bx, by, u * 0.29, 0, TAU);
    c.fill();
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    fit(c, String(n), u * 0.46, Math.max(11, u * 0.32), 900);
    c.fillText(String(n), bx, by + u * 0.01);
  }
}

/** The owner at the desk, and the pile that grows in front of them until it covers the face. */
function drawDesk(c: Ctx, l: Layout, s: State, fx: Fx) {
  const u = l.unit;
  const { x, y } = trackPoint(l, 1);
  const stress = s.pile / RULES.pileMax;
  const flinch = Math.min(1, fx.ouch * 2);
  const hy = y - u * 0.28 + flinch * u * 0.06;

  // Shoulders and head.
  c.fillStyle = '#8fb8de';
  rr(c, x - u * 0.62, hy + u * 0.3, u * 1.24, u * 0.8, u * 0.3);
  c.fill();
  c.fillStyle = '#f2c9a0';
  c.beginPath();
  c.ellipse(x, hy, u * 0.42, u * (0.42 - flinch * 0.04), 0, 0, TAU);
  c.fill();
  c.fillStyle = '#5b3a29';
  c.beginPath();
  c.ellipse(x, hy - u * 0.14, u * 0.44, u * 0.32, 0, Math.PI, TAU);
  c.fill();
  c.strokeStyle = INK;
  c.fillStyle = INK;
  c.lineCap = 'round';
  c.lineWidth = u * 0.05;
  for (const side of [-1, 1]) {
    const ex = x + side * u * 0.15;
    c.beginPath();
    if (flinch > 0.2 || s.phase === 'over') {
      c.moveTo(ex - side * u * 0.05, hy - u * 0.03);
      c.lineTo(ex + side * u * 0.05, hy + u * 0.02);
      c.lineTo(ex - side * u * 0.05, hy + u * 0.07);
      c.stroke();
    } else {
      c.arc(ex, hy + u * 0.02, u * 0.045, 0, TAU);
      c.fill();
    }
  }
  c.beginPath();
  if (s.phase === 'won' || stress < 0.3) c.arc(x, hy + u * 0.14, u * 0.11, Math.PI * 0.15, Math.PI * 0.85);
  else if (stress < 0.6) {
    c.moveTo(x - u * 0.09, hy + u * 0.21);
    c.lineTo(x + u * 0.09, hy + u * 0.21);
  } else c.ellipse(x, hy + u * 0.22, u * 0.07, u * 0.09, 0, 0, TAU);
  c.stroke();
  if (stress >= 0.5 && s.phase !== 'won') {
    // Sweat.
    c.fillStyle = '#7cc4f5';
    for (let i = 0; i < 2; i++) {
      const p = (fx.t * 1.3 + i * 0.5) % 1;
      c.globalAlpha = 1 - p;
      c.beginPath();
      c.arc(x + (i ? 1 : -1) * u * 0.46, hy - u * 0.1 + p * u * 0.3, u * 0.045, 0, TAU);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  // The desk.
  const top = y + u * 0.42;
  c.fillStyle = '#a97c50';
  rr(c, x - u * 1.35, top, u * 2.7, u * 0.5, u * 0.12);
  c.fill();
  c.fillStyle = '#c89b6d';
  rr(c, x - u * 1.35, top, u * 2.7, u * 0.26, u * 0.12);
  c.fill();

  // The pile: one layer for each piece of work that landed.
  for (let i = 0; i < s.pile; i++) {
    const lift = i === s.pile - 1 ? fx.relief * u * 0.1 : 0;
    const px = x + Math.sin(i * 2.4) * u * 0.1;
    const py = top - (i + 1) * u * 0.215 - lift;
    c.save();
    c.translate(px, py + u * 0.1);
    c.rotate(Math.sin(i * 1.7) * 0.05);
    c.fillStyle = PAPER;
    c.strokeStyle = 'rgba(42, 34, 51, 0.25)';
    c.lineWidth = 1;
    rr(c, -u * 0.72, -u * 0.1, u * 1.44, u * 0.2, u * 0.04);
    c.fill();
    c.stroke();
    c.fillStyle = BOT_COLORS[i % 3];
    c.fillRect(-u * 0.6, -u * 0.03, u * 0.3, u * 0.06);
    c.restore();
  }

  // How full the pile is, said plainly: six marks under the desk.
  const mw = u * 0.3;
  const total = RULES.pileMax * mw + (RULES.pileMax - 1) * u * 0.07;
  for (let i = 0; i < RULES.pileMax; i++) {
    const on = i < s.pile;
    c.fillStyle = on ? (s.pile >= RULES.pileMax - 2 ? RED : '#f0a53a') : 'rgba(42, 34, 51, 0.12)';
    rr(c, x - total / 2 + i * (mw + u * 0.07), top + u * 0.6, mw, u * 0.13, u * 0.06);
    c.fill();
  }
}

/** A spreadsheet: its jobs lie across the track, and are answered from the first to the last. */
function drawSheet(c: Ctx, l: Layout, p: Piece, x: number, y: number, isFront: boolean, t: number) {
  const u = l.unit;
  const n = p.cells.length;
  // Each job is large enough to read from the other end of the track, on a phone too.
  const pitch = u * 0.66;
  const long = n * pitch + u * 0.3;
  const short = u * 0.94;
  const w = l.vertical ? long : short;
  const h = l.vertical ? short : long;
  c.fillStyle = 'rgba(42, 34, 51, 0.16)';
  rr(c, x - w / 2, y - h / 2 + u * 0.08, w, h, u * 0.1);
  c.fill();
  c.fillStyle = PAPER;
  c.strokeStyle = '#2f8f5b';
  c.lineWidth = u * 0.05;
  rr(c, x - w / 2, y - h / 2, w, h, u * 0.1);
  c.fill();
  c.stroke();
  // The grid of a spreadsheet.
  c.strokeStyle = 'rgba(47, 143, 91, 0.3)';
  c.lineWidth = 1;
  c.beginPath();
  for (let i = 1; i < n; i++) {
    const d = (i / n - 0.5) * (long - u * 0.3);
    if (l.vertical) {
      c.moveTo(x + d, y - h / 2);
      c.lineTo(x + d, y + h / 2);
    } else {
      c.moveTo(x - w / 2, y + d);
      c.lineTo(x + w / 2, y + d);
    }
  }
  c.stroke();
  for (let i = 0; i < n; i++) {
    const d = (i - (n - 1) / 2) * pitch;
    const cx = l.vertical ? x + d : x;
    const cy = l.vertical ? y : y + d;
    if (i < p.done) {
      // Done: a tick where the job was.
      c.strokeStyle = '#2f8f5b';
      c.lineWidth = u * 0.06;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(cx - u * 0.08, cy);
      c.lineTo(cx - u * 0.02, cy + u * 0.07);
      c.lineTo(cx + u * 0.1, cy - u * 0.08);
      c.stroke();
    } else {
      drawJob(c, cx, cy, u * (i === p.done ? 0.3 : 0.26), p.cells[i], isFront && i === p.done, t);
    }
  }
}

/** The deadline: an alarm clock with its jobs around the dial. The hand points to the next one. */
function drawDeadline(c: Ctx, l: Layout, p: Piece, x: number, y: number, isFront: boolean, t: number) {
  const u = l.unit;
  const r = u * 0.72;
  const n = p.cells.length;
  const ring = u * 1.34;
  const angle = (i: number) => -Math.PI / 2 + (i / n) * TAU;
  const shake = Math.sin(t * 30) * u * 0.015 * (0.4 + p.pos);
  c.save();
  c.translate(x + shake, y);
  // Bells and feet.
  c.fillStyle = '#b3373b';
  for (const side of [-1, 1]) {
    c.beginPath();
    c.arc(side * r * 0.62, -r * 0.86, r * 0.3, 0, TAU);
    c.fill();
    c.beginPath();
    c.ellipse(side * r * 0.55, r * 0.96, r * 0.2, r * 0.1, 0, 0, TAU);
    c.fill();
  }
  c.fillStyle = 'rgba(42, 34, 51, 0.16)';
  c.beginPath();
  c.arc(0, r * 0.12, r, 0, TAU);
  c.fill();
  c.fillStyle = RED;
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.fill();
  c.fillStyle = PAPER;
  c.beginPath();
  c.arc(0, 0, r * 0.76, 0, TAU);
  c.fill();
  eyes(c, 0, -r * 0.14, r * 0.13, r * 0.3, true, 0, 0.6);
  c.strokeStyle = INK;
  c.lineWidth = r * 0.08;
  c.lineCap = 'round';
  c.beginPath();
  c.arc(0, r * 0.52, r * 0.2, Math.PI * 1.15, Math.PI * 1.85);
  c.stroke();
  // The hand, on the next job.
  if (p.done < n) {
    const a = angle(p.done);
    c.strokeStyle = RED;
    c.lineWidth = r * 0.1;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
    c.stroke();
  }
  c.restore();
  for (let i = n - 1; i >= p.done; i--) {
    const a = angle(i);
    drawJob(c, x + Math.cos(a) * ring, y + Math.sin(a) * ring, u * (i === p.done ? 0.3 : 0.24), p.cells[i], isFront && i === p.done, t);
  }
}

function drawPieces(c: Ctx, l: Layout, s: State, fx: Fx) {
  const u = l.unit;
  // From the back to the front, so the piece to answer is never hidden.
  for (let i = s.pieces.length - 1; i >= 0; i--) {
    const p = s.pieces[i];
    const { x, y } = trackPoint(l, p.pos);
    const grow = Math.min(1, 0.25 + p.pos * 14);
    const isFront = i === 0;
    c.save();
    c.translate(x, y);
    c.scale(grow, grow);
    c.translate(-x, -y);
    if (p.type === 'task') {
      const wob = Math.sin(fx.t * 5 + p.id * 1.3) * u * 0.03;
      drawJob(c, x + (l.vertical ? wob : 0), y + (l.vertical ? 0 : wob), u * 0.38, p.cells[0], isFront, fx.t);
    } else if (p.type === 'sheet') drawSheet(c, l, p, x, y, isFront, fx.t);
    else drawDeadline(c, l, p, x, y, isFront, fx.t);
    c.restore();
  }
  for (const g of fx.ghosts) drawJob(c, g.x, g.y, u * 0.3, g.kind);
}

/** A dotted line from a job to its bot: the whole rule of the game in one stroke. */
function drawHint(c: Ctx, l: Layout, from: { x: number; y: number }, kind: number, t: number) {
  const to = botSpot(l, kind);
  const ty = to.y - l.botR * 2.3;
  c.save();
  c.strokeStyle = DARK[kind];
  c.globalAlpha = 0.75;
  c.lineWidth = Math.max(2, l.unit * 0.07);
  c.lineCap = 'round';
  c.setLineDash([l.unit * 0.02, l.unit * 0.2]);
  c.lineDashOffset = -t * l.unit * 0.9;
  c.beginPath();
  c.moveTo(from.x, from.y);
  c.quadraticCurveTo((from.x + to.x) / 2 + (to.x - from.x) * 0.2, (from.y + ty) / 2, to.x, ty);
  c.stroke();
  c.restore();
}

function drawHints(c: Ctx, l: Layout, s: State, fx: Fx, view: View) {
  if (s.phase === 'ready') {
    // Before the first game: one job of each kind, each tied to its bot.
    exampleSpots(l, view.cover).forEach((p, k) => {
      drawJob(c, p.x, p.y, p.r, k as Kind);
      drawHint(c, l, p, k, fx.t);
    });
    return;
  }
  const f = front(s);
  if (s.phase !== 'play' || !f) return;
  if (s.day === 0 && s.hits + s.delegated < 5) drawHint(c, l, trackPoint(l, f.piece.pos), f.kind, fx.t);
  // Until Maestro has been called once in this game, the line points at him whenever he is ready:
  // without him the last days are too much for someone new.
  else if (s.charge >= 1 && s.delegated === 0) drawHint(c, l, trackPoint(l, f.piece.pos), 3, fx.t);
}

function drawPads(c: Ctx, l: Layout, s: State, fx: Fx, view: View, dt: number) {
  const u = l.unit;
  // While the work is hidden nothing may give the front of the line away: not a look, not a glow.
  const f = hidden(s) ? null : front(s);
  const target = f ? trackPoint(l, f.piece.pos) : null;
  const size = `${l.w}x${l.h}`;
  const confused = s.phase === 'play' && (s.lock > 0 || s.ready > 0);
  for (let i = 0; i < 4; i++) {
    const r = l.pads[i];
    const bot = view.bots[i];
    const spot = botSpot(l, i);
    const R = l.botR;
    const wobble = Math.sin(fx.t * 50) * fx.bad[i] * 4;
    const wanted = !!f && s.phase === 'play' && f.kind === i && s.day === 0 && s.hits + s.delegated < 5;
    const ready = i === 3 && s.charge >= 1 && s.phase === 'play';
    const m = 5 - fx.pad[i] * 2;

    c.save();
    c.translate(wobble, 0);
    c.globalAlpha = confused && fx.angry[i] <= 0 ? 0.6 : 1;
    c.fillStyle = BOT_COLORS[i];
    c.globalAlpha *= 0.16 + fx.pad[i] * 0.3 + (wanted || ready ? 0.14 + 0.1 * Math.sin(fx.t * 7) : 0);
    rr(c, r.x + m, r.y + m, r.w - m * 2, r.h - m * 2, 18);
    c.fill();
    c.globalAlpha = confused && fx.angry[i] <= 0 ? 0.5 : 1;
    c.strokeStyle = ready ? '#ffc93c' : DARK[i];
    c.lineWidth = ready ? 3.5 : 2;
    c.stroke();
    if (fx.bad[i] > 0) {
      c.fillStyle = RED;
      c.globalAlpha = fx.bad[i] * 0.3;
      c.fill();
    }
    c.globalAlpha = 1;

    const cy = spot.y - R;
    if (i === 3) {
      // Maestro's charge, around him.
      c.lineCap = 'round';
      c.lineWidth = R * 0.16;
      c.strokeStyle = 'rgba(42, 34, 51, 0.1)';
      // The ring never leaves the button, however short the button is.
      const ringR = Math.max(R * 1.2, Math.min(R * 1.55, cy - r.y - m - 4));
      c.beginPath();
      c.arc(spot.x, cy, ringR, 0, TAU);
      c.stroke();
      if (s.charge > 0) {
        c.strokeStyle = ready ? '#ffc93c' : BOT_COLORS[3];
        c.globalAlpha = ready ? 0.75 + 0.25 * Math.sin(fx.t * 8) : 1;
        c.beginPath();
        c.arc(spot.x, cy, ringR, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, s.charge));
        c.stroke();
        c.globalAlpha = 1;
      }
    } else {
      // The kind of work this bot takes, as it looks on the track.
      const k = Math.min(u * 0.2, r.w * 0.13);
      drawJob(c, r.x + m + k * 1.7, r.y + m + k * 1.7, k, i as Kind);
    }

    // The bot of the office, standing in its button.
    if (view.placed !== size) {
      bot.x = spot.x / l.w;
      bot.y = spot.y / l.h;
      void bot.moveTo(bot.x, bot.y);
    }
    if (view.hops[i] < fx.hops[i]) {
      view.hops[i] = fx.hops[i];
      bot.hop();
    }
    bot.mood = fx.angry[i] > 0 ? 'angry' : fx.happy[i] > 0 ? 'happy' : s.phase === 'over' ? 'sleep' : confused ? 'wait' : 'idle';
    bot.look = target;
    bot.update(dt, l.w, l.h);
    bot.draw(c, l.w, l.h, R, null);

    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    const word = say(view.lang, i === 3 ? 'maestro' : `kind${i}`);
    const px = fit(c, word, r.w - m * 2 - 8, Math.max(11, Math.min(15 * l.hud, r.h * 0.11)), 800);
    c.fillStyle = INK;
    c.globalAlpha = 0.88;
    c.fillText(word, r.x + r.w / 2, r.y + r.h - m - Math.max(5, px * 0.5));
    c.globalAlpha = 1;

    if (view.keys) {
      const k = Math.max(18, Math.min(24 * l.hud, r.w * 0.2));
      c.fillStyle = 'rgba(255, 253, 248, 0.9)';
      c.strokeStyle = 'rgba(42, 34, 51, 0.25)';
      c.lineWidth = 1;
      rr(c, r.x + r.w - m - k - 6, r.y + m + 6, k, k, 5);
      c.fill();
      c.stroke();
      c.fillStyle = INK;
      c.textBaseline = 'middle';
      // Arrows are not in the game typeface: the system one draws the four keys alike.
      c.font = `800 ${k * 0.62}px system-ui, sans-serif`;
      c.fillText(KEY_HINTS[i], r.x + r.w - m - k / 2 - 6, r.y + m + 6 + k / 2 + 1);
    }
    c.restore();
  }
  view.placed = size;

  if (fx.bubble > 0) {
    // Maestro says what he just did, in the player's language. (In the real product the
    // orchestrator ends an answer with a `delegar` block; here a plain word says it.)
    const spot = botSpot(l, 3);
    const text = say(view.lang, 'handed');
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const px = fit(c, text, l.pads[3].w * 1.3, Math.max(12, u * 0.28), 900);
    const bw = c.measureText(text).width + px * 1.2;
    const bx = Math.min(l.w - bw / 2 - 6, spot.x);
    const by = l.pads[3].y - px * 0.9;
    c.globalAlpha = Math.min(1, fx.bubble * 3);
    c.fillStyle = INK;
    rr(c, bx - bw / 2, by - px, bw, px * 2, px * 0.6);
    c.fill();
    c.fillStyle = PAPER;
    c.fillText(text, bx, by + 1);
    c.globalAlpha = 1;
  }

  if (s.ready > 0 && !s.paused && s.phase !== 'over' && s.phase !== 'won') {
    // Back from a pause: the work already moves, and this says when the calls count again.
    const text = say(view.lang, 'ready');
    const y = l.pads[0].y;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const px = fit(c, text, l.w - 48, Math.max(14, u * 0.34), 900);
    const bw = c.measureText(text).width + px * 1.6;
    const left = Math.max(0, Math.min(1, s.ready / RULES.resume));
    c.fillStyle = INK;
    rr(c, l.w / 2 - bw / 2, y - px * 1.05, bw, px * 2.1, px * 1.05);
    c.fill();
    c.fillStyle = BOT_COLORS[1];
    rr(c, l.w / 2 - bw / 2 + px * 0.6, y + px * 0.62, (bw - px * 1.2) * left, px * 0.16, px * 0.08);
    c.fill();
    c.fillStyle = PAPER;
    c.fillText(text, l.w / 2, y - px * 0.08);
  }
}

function drawEffects(c: Ctx, l: Layout, fx: Fx) {
  const u = l.unit;
  c.lineCap = 'round';
  for (const b of fx.beams) {
    if (b.delay > 0) continue;
    const k = b.life / b.max;
    c.globalAlpha = k;
    c.strokeStyle = b.color;
    c.lineWidth = u * 0.16 * k + 1;
    c.beginPath();
    c.moveTo(b.x0, b.y0);
    c.lineTo(b.x1, b.y1);
    c.stroke();
    c.strokeStyle = '#fff';
    c.lineWidth = u * 0.05 * k + 0.5;
    c.stroke();
  }
  for (const p of fx.particles) {
    if (p.delay > 0) continue;
    c.globalAlpha = Math.min(1, (p.life / p.max) * 1.6);
    c.fillStyle = p.color;
    if (p.paper) {
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.fillRect(-p.size, -p.size * 0.7, p.size * 2, p.size * 1.4);
      c.strokeStyle = 'rgba(42, 34, 51, 0.2)';
      c.lineWidth = 1;
      c.strokeRect(-p.size, -p.size * 0.7, p.size * 2, p.size * 1.4);
      c.restore();
    } else {
      c.beginPath();
      c.arc(p.x, p.y, Math.max(1, p.size), 0, TAU);
      c.fill();
    }
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const f of fx.floaters) {
    if (f.delay > 0) continue;
    c.globalAlpha = Math.min(1, (f.life / f.max) * 2);
    c.font = `900 ${Math.max(10, f.size)}px ${FONT}`;
    c.lineWidth = Math.max(2, f.size * 0.22);
    label(c, f.text, f.x, f.y, f.color);
  }
  c.globalAlpha = 1;
}

function drawHud(c: Ctx, l: Layout, s: State, fx: Fx, view: View) {
  const tag = LANG_TAG[view.lang];
  // Everything here grows with the screen: what reads well on a phone is a speck on a monitor.
  const k = l.hud;
  const x0 = 14 * k;
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.fillStyle = TEXT.muted;
  c.font = `800 ${12 * k}px ${FONT}`;
  c.fillText(say(view.lang, 'score').toUpperCase(), x0, 18 * k);
  c.fillStyle = INK;
  const score = s.score.toLocaleString(tag);
  c.font = `900 ${26 * k}px ${FONT}`;
  c.fillText(score, x0, 43 * k);
  const mult = multiplier(s.combo);
  if (mult > 1) {
    const x = x0 + c.measureText(score).width + 8 * k;
    c.fillStyle = TEXT.violet;
    rr(c, x, 24 * k, 36 * k, 22 * k, 11 * k);
    c.fill();
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.font = `900 ${14 * k}px ${FONT}`;
    c.fillText(`×${mult}`, x + 18 * k, 40 * k);
  }

  // The week: five squares, ticked as the days are delivered.
  const box = 18 * k;
  // On a phone the start card lies over the week: half-hidden squares would only look broken.
  const cv = s.phase === 'ready' ? view.cover : null;
  const under = !!cv && cv.x < x0 + DAYS.length * (box + 3 * k) && cv.x + cv.w > x0 && cv.y < l.top + 2 + box && cv.y + cv.h > l.top + 2;
  for (let i = 0; i < DAYS.length && !under; i++) {
    const x = x0 + i * (box + 3 * k);
    const y = l.top + 2;
    const done = i < s.day || s.phase === 'won' || (i === s.day && s.phase === 'dayEnd');
    const now = i === s.day && s.phase !== 'ready' && !done;
    c.fillStyle = done ? TEXT.green : now ? TEXT.violet : 'rgba(42, 34, 51, 0.1)';
    rr(c, x, y, box, box, 5 * k);
    c.fill();
    c.fillStyle = done || now ? '#fff' : TEXT.muted;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 ${11 * k}px ${FONT}`;
    c.fillText(done ? '✓' : say(view.lang, `short${i}`), x + box / 2, y + box / 2 + 0.5);
  }

  if (s.combo >= 3 && s.phase !== 'ready') {
    const pop = 1 + fx.comboPop * 0.25;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 ${l.combo.size * pop}px ${FONT}`;
    c.lineWidth = l.combo.size * 0.2;
    label(c, String(s.combo), l.combo.x, l.combo.y, mult > 1 ? TEXT.violet : INK);
  }
}

function drawBanner(c: Ctx, l: Layout, fx: Fx, view: View) {
  const b = fx.banner;
  if (!b) return;
  const u = l.unit;
  const age = b.max - b.life;
  const alpha = Math.max(0, Math.min(1, age * 7, b.life * 3));
  const scale = 1 + Math.max(0, 0.25 - age) * 1.2;
  const day = say(view.lang, `day${b.day}`);
  // A day whose deadline reached the desk is over, not delivered: the banner says so, with no bonus.
  const missed = b.kind === 'dayEnd' && b.late;
  const text = b.kind === 'day' ? day : b.kind !== 'dayEnd' ? say(view.lang, 'deadline') : missed ? say(view.lang, 'missed', { day }) : say(view.lang, 'delivered', { day });
  c.save();
  c.globalAlpha = alpha;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const px = fit(c, text, l.w - 32, u * (b.kind === 'deadline' || missed ? 0.62 : 0.9) * scale, 900);
  c.lineWidth = px * 0.22;
  label(c, text, l.banner.x, l.banner.y, b.kind === 'deadline' || missed ? TEXT.badge : INK);
  if (b.kind === 'dayEnd' && !missed) {
    const extra = `+${b.bonus.toLocaleString(LANG_TAG[view.lang])}${b.perfect ? `  ${say(view.lang, 'perfect')}` : ''}`;
    const p2 = fit(c, extra, l.w - 32, u * 0.42, 900);
    c.lineWidth = p2 * 0.22;
    label(c, extra, l.banner.x, l.banner.y + px * 0.85, b.perfect ? TEXT.gold : TEXT.green);
  }
  c.restore();
}

/** One frame. `dt` only moves the bots' own little animations (blinking, hopping). */
export function draw(c: Ctx, s: State, l: Layout, fx: Fx, view: View, dt: number) {
  c.globalAlpha = 1;
  drawBackground(c, l, fx);
  c.save();
  // fx.shake is already 0 for someone who asked for less motion (game/fx.ts).
  if (fx.shake > 0) {
    const a = fx.shake * fx.shake * l.unit * 0.2;
    c.translate(Math.sin(fx.t * 71) * a, Math.cos(fx.t * 53) * a);
  }
  drawDecor(c, l, fx);
  drawDesk(c, l, s, fx);
  drawInbox(c, l, s, fx);
  // A stopped game shows no work: a pause is a rest, not time to read the line.
  if (!hidden(s)) {
    drawPieces(c, l, s, fx);
    drawHints(c, l, s, fx, view);
  }
  drawPads(c, l, s, fx, view, dt);
  drawEffects(c, l, fx);
  c.restore();
  drawHud(c, l, s, fx, view);
  drawBanner(c, l, fx, view);
  if (fx.flash > 0) {
    c.fillStyle = `rgba(229, 72, 77, ${(fx.flash * 0.22).toFixed(3)})`;
    c.fillRect(0, 0, l.w, l.h);
  }
  if (fx.glow > 0) {
    c.fillStyle = `rgba(107, 78, 255, ${(fx.glow * 0.16).toFixed(3)})`;
    c.fillRect(0, 0, l.w, l.h);
  }
}
