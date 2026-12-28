/**
 * Where everything sits on a screen of any size, and what a key or a touch means. Pure numbers:
 * the drawing and the input read the same answer, so a button is always where it is drawn.
 */
import type { Action } from './logic';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  /**
   * The size everything below is measured in. It is the size of the screen, except on a window
   * too small to hold the game: then it is larger, and the page draws the whole picture smaller.
   */
  w: number;
  h: number;
  /** The track runs top to bottom (phones upright, laptops) or left to right (phones lying down). */
  vertical: boolean;
  /** Distance between two pieces at their closest: every size in the drawing derives from it. */
  unit: number;
  /** Height kept free at the top for the score and the buttons of the page. */
  top: number;
  /** From the inbox (0) to the desk (1). */
  track: { x0: number; y0: number; x1: number; y1: number };
  /** The four bots, in the order Lupa, Byte, Tinta, Maestro. Each rectangle is the button. */
  pads: Rect[];
  /** Radius of a bot's body. */
  botR: number;
  /** Where the streak is written, clear of the track, and how tall. */
  combo: { x: number; y: number; size: number };
  /** Where the banners of the days are written. */
  banner: { x: number; y: number };
}

export const PAD_ORDER: readonly Action[] = [0, 1, 2, 'maestro'];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const size = (v: number) => (Number.isFinite(v) ? clamp(v, 1, 8000) : 320);
/** The smallest screen the game is laid out for: a small phone, upright or lying down. */
const MIN_SHORT = 320;
const MIN_LONG = 480;

export function layout(width: number, height: number): Layout {
  const sw = size(width);
  const sh = size(height);
  const grow = Math.max(1, MIN_SHORT / Math.min(sw, sh), MIN_LONG / Math.max(sw, sh));
  const w = sw * grow;
  const h = sh * grow;
  const top = 52;
  // Lying down and short: a track from top to bottom would be too short to read ahead.
  const vertical = !(w > h * 1.15 && h < 520);
  const padH = vertical ? clamp(h * 0.21, 92, 170) : clamp(h * 0.28, 84, 120);
  const rowW = Math.min(w, vertical ? 680 : 760);
  const padW = rowW / 4;
  const rowX = (w - rowW) / 2;
  const rowY = h - padH;
  const pads = PAD_ORDER.map((_, i) => ({ x: rowX + i * padW, y: rowY, w: padW, h: padH }));
  const botR = Math.max(14, Math.min(padW * 0.31, padH * 0.27));
  const field = rowY - top;

  if (vertical) {
    const unit = clamp(Math.min(Math.min(w, 680) / 7.5, field / 9.5), 26, 64);
    const x = w / 2;
    const track = { x0: x, y0: top + unit * 0.9, x1: x, y1: rowY - unit * 1.35 };
    const side = Math.min(w / 2 - unit * 0.4, unit * 3.4);
    return { w, h, vertical, unit, top, track, pads, botR, combo: { x: x + side * 0.72, y: top + field * 0.45, size: unit * 0.62 }, banner: { x, y: top + field * 0.42 } };
  }
  const unit = clamp(Math.min(field / 3.4, w / 10.2), 26, 60);
  const y = top + field * 0.5;
  const track = { x0: unit * 1.2, y0: y, x1: w - unit * 1.75, y1: y };
  return { w, h, vertical, unit, top, track, pads, botR, // Lying down there is no room beside the track: the streak goes up with the score.
  combo: { x: w / 2, y: top * 0.52, size: Math.min(30, unit * 0.62) }, banner: { x: w / 2, y } };
}

/** The point of the track at `pos` (0 = inbox, 1 = desk). */
export function trackPoint(l: Layout, pos: number): { x: number; y: number } {
  const p = Number.isFinite(pos) ? clamp(pos, 0, 1) : 0;
  return { x: l.track.x0 + (l.track.x1 - l.track.x0) * p, y: l.track.y0 + (l.track.y1 - l.track.y0) * p };
}

export function trackLength(l: Layout): number {
  return Math.hypot(l.track.x1 - l.track.x0, l.track.y1 - l.track.y0);
}

/** The bot under a point of the screen, if any. */
export function hit(l: Layout, x: number, y: number): Action | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  for (let i = 0; i < l.pads.length; i++) {
    const r = l.pads[i];
    if (x >= r.x && x < r.x + r.w && y >= r.y && y <= r.y + r.h) return PAD_ORDER[i];
  }
  return null;
}

export type Command = { press: Action } | 'pause' | 'mute' | 'go';

const KEYS: Record<string, Command> = {
  ArrowLeft: { press: 0 },
  KeyA: { press: 0 },
  Digit1: { press: 0 },
  Numpad1: { press: 0 },
  ArrowDown: { press: 1 },
  KeyS: { press: 1 },
  Digit2: { press: 1 },
  Numpad2: { press: 1 },
  ArrowRight: { press: 2 },
  KeyD: { press: 2 },
  Digit3: { press: 2 },
  Numpad3: { press: 2 },
  Space: { press: 'maestro' },
  ArrowUp: { press: 'maestro' },
  KeyW: { press: 'maestro' },
  Digit4: { press: 'maestro' },
  Numpad4: { press: 'maestro' },
  KeyP: 'pause',
  Escape: 'pause',
  KeyM: 'mute',
  Enter: 'go',
  NumpadEnter: 'go',
};

/** What a key of the keyboard means, by its position on the keyboard (`KeyboardEvent.code`). */
export function keyCommand(code: unknown): Command | null {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(KEYS, code) ? KEYS[code] : null;
}

/** The key written on each bot's button, for someone with a keyboard. */
export const KEY_HINTS: readonly string[] = ['←', '↓', '→', '␣'];
