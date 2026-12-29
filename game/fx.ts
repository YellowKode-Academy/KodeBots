/**
 * What the screen adds on top of the rules: sparks, flying numbers, the shake when work lands.
 * It reads what happened in the game and never changes it. No drawing here either, so the lists
 * can be checked for size and for sane numbers without a screen.
 */
import { trackPoint, type Layout } from './layout';
import type { GameEvent, Kind } from './logic';

/** The colors of Lupa, Byte, Tinta and Maestro, the same as in the office. */
export const BOT_COLORS: readonly string[] = ['#2ec4b6', '#ffc93c', '#ff6f91', '#6b4eff'];
export const BOT_NAMES: readonly string[] = ['Lupa', 'Byte', 'Tinta', 'Maestro'];
export const INK = '#2a2233';
/** Maestro's color, a shade darker: small numbers in it still read on the wall. */
export const VIOLET_TEXT = '#5a3ff0';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  rot: number;
  spin: number;
  delay: number;
  /** A sheet of paper instead of a spark: it falls slower and tumbles. */
  paper: boolean;
}

export interface Floater {
  x: number;
  y: number;
  text: string;
  life: number;
  max: number;
  color: string;
  size: number;
  delay: number;
}

export interface Beam {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  life: number;
  max: number;
  color: string;
  delay: number;
}

/** A job Maestro has already handed out, shown until its bot gets to it a moment later. */
export interface Ghost {
  x: number;
  y: number;
  kind: Kind;
  life: number;
}

export interface Banner {
  kind: 'day' | 'dayEnd' | 'deadline';
  day: number;
  life: number;
  max: number;
  bonus: number;
  perfect: boolean;
  /** The day ended with its deadline on the desk: nothing to celebrate. */
  late: boolean;
}

export interface Fx {
  /** Seconds of animation. It stands still for someone who asked their device for less motion. */
  t: number;
  /** Less motion: no shake, no flashes, no confetti, and nothing that pulses or crawls. */
  calm: boolean;
  particles: Particle[];
  floaters: Floater[];
  beams: Beam[];
  ghosts: Ghost[];
  banner: Banner | null;
  /** 0 to 1, fading. */
  shake: number;
  flash: number;
  glow: number;
  /** Per bot: the button was pressed, the call was wrong, seconds of joy, seconds of annoyance, hops asked. */
  pad: number[];
  bad: number[];
  happy: number[];
  angry: number[];
  hops: number[];
  comboPop: number;
  /** The inbox opens its mouth, the owner flinches, a paper leaves the pile, Maestro speaks. */
  mouth: number;
  ouch: number;
  relief: number;
  bubble: number;
  /** Seconds of confetti (a delivered week) or of falling paper (a lost one) still to come. */
  confetti: number;
  paperRain: number;
}

export const FX_CAPS = { particles: 220, floaters: 24, beams: 16, ghosts: 16 } as const;

export function createFx(): Fx {
  return {
    t: 0,
    calm: false,
    particles: [],
    floaters: [],
    beams: [],
    ghosts: [],
    banner: null,
    shake: 0,
    flash: 0,
    glow: 0,
    pad: [0, 0, 0, 0],
    bad: [0, 0, 0, 0],
    happy: [0, 0, 0, 0],
    angry: [0, 0, 0, 0],
    hops: [0, 0, 0, 0],
    comboPop: 0,
    mouth: 0,
    ouch: 0,
    relief: 0,
    bubble: 0,
    confetti: 0,
    paperRain: 0,
  };
}

/** Where a bot stands inside its button: the point its feet touch. */
export function botSpot(l: Layout, i: number): { x: number; y: number } {
  const r = l.pads[Math.max(0, Math.min(l.pads.length - 1, i))];
  return { x: r.x + r.w / 2, y: r.y + r.h * 0.5 + l.botR * 0.85 };
}

function trim<T>(list: T[], cap: number) {
  if (list.length > cap) list.splice(0, list.length - cap);
}

function burst(fx: Fx, x: number, y: number, color: string, n: number, power: number, delay: number, rand: () => number, paper = false) {
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const v = power * (0.35 + rand() * 0.65);
    const max = (paper ? 0.9 : 0.45) + rand() * 0.35;
    fx.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - power * 0.35, life: max, max, size: power * (paper ? 0.05 : 0.022) * (0.6 + rand() * 0.8), color, rot: rand() * 6.28, spin: (rand() - 0.5) * 12, delay, paper });
  }
  trim(fx.particles, FX_CAPS.particles);
}

/** Turns one thing that happened in the game into what the screen shows for it. */
export function fxEvent(fx: Fx, e: GameEvent, l: Layout, rand: () => number = Math.random) {
  const u = l.unit;
  const desk = trackPoint(l, 1);
  switch (e.type) {
    case 'day':
      fx.banner = { kind: 'day', day: e.day, life: 1.8, max: 1.8, bonus: 0, perfect: false, late: false };
      break;
    case 'spawn':
      fx.mouth = 0.28;
      if (e.piece === 'deadline') {
        fx.banner = { kind: 'deadline', day: 0, life: 1.3, max: 1.3, bonus: 0, perfect: false, late: false };
        fx.shake = Math.max(fx.shake, 0.35);
      }
      break;
    case 'hit': {
      const p = trackPoint(l, e.pos);
      const from = botSpot(l, e.kind);
      const delay = e.by === 'maestro' ? 0.12 + e.order * 0.07 : 0;
      const color = BOT_COLORS[e.kind];
      fx.beams.push({ x0: from.x, y0: from.y - l.botR, x1: p.x, y1: p.y, life: 0.2, max: 0.2, color, delay });
      trim(fx.beams, FX_CAPS.beams);
      burst(fx, p.x, p.y, color, e.finished ? 9 : 5, u * (e.piece === 'deadline' && e.finished ? 9 : 5), delay, rand);
      if (e.piece === 'deadline' && e.finished) burst(fx, p.x, p.y, '#e5484d', 16, u * 10, delay, rand, true);
      fx.floaters.push({ x: p.x + (rand() - 0.5) * u * 0.5, y: p.y - u * 0.4, text: `+${e.points}`, life: 0.8, max: 0.8, color: e.mult > 1 ? VIOLET_TEXT : INK, size: u * (0.3 + Math.min(4, e.mult - 1) * 0.035), delay });
      trim(fx.floaters, FX_CAPS.floaters);
      if (delay > 0) {
        fx.ghosts.push({ x: p.x, y: p.y, kind: e.kind, life: delay });
        trim(fx.ghosts, FX_CAPS.ghosts);
      }
      fx.pad[e.kind] = 1;
      fx.happy[e.kind] = 0.45 + delay;
      fx.hops[e.kind]++;
      fx.comboPop = 1;
      break;
    }
    case 'wrong':
      fx.bad[e.kind] = 1;
      fx.angry[e.kind] = 0.5;
      fx.happy[e.kind] = 0;
      fx.shake = Math.max(fx.shake, 0.3);
      break;
    case 'land':
      fx.shake = Math.max(fx.shake, e.piece === 'deadline' ? 1 : 0.6);
      fx.flash = 1;
      fx.ouch = 0.9;
      burst(fx, desk.x, desk.y, '#fffdf8', 4 + e.weight * 3, u * 6, 0, rand, true);
      break;
    case 'maestro':
      fx.glow = 1;
      fx.pad[3] = 1;
      fx.happy[3] = 0.9;
      fx.hops[3]++;
      fx.bubble = 1.5;
      break;
    case 'notReady':
      fx.bad[3] = Math.max(fx.bad[3], 0.6);
      break;
    case 'charged': {
      const m = botSpot(l, 3);
      fx.hops[3]++;
      burst(fx, m.x, m.y - l.botR, '#ffc93c', 10, u * 4, 0, rand);
      break;
    }
    case 'relief':
      fx.relief = 1;
      burst(fx, desk.x, desk.y - u * 0.3, '#fffdf8', 3, u * 5, 0, rand, true);
      break;
    case 'dayEnd':
      fx.banner = { kind: 'dayEnd', day: e.day, life: 2.4, max: 2.4, bonus: e.clean + e.perfect, perfect: e.perfect > 0, late: e.late };
      if (!e.late) for (let i = 0; i < 4; i++) burst(fx, l.banner.x + (rand() - 0.5) * u * 4, l.banner.y, BOT_COLORS[i], 6, u * 7, 0, rand);
      break;
    case 'over':
      fx.shake = 1;
      fx.banner = null;
      fx.paperRain = 2.5;
      break;
    case 'won':
      fx.banner = null;
      fx.confetti = 5;
      for (let i = 0; i < 4; i++) {
        fx.happy[i] = 600;
        fx.hops[i]++;
      }
      break;
  }
  if (fx.calm) fx.shake = fx.flash = fx.glow = fx.confetti = fx.paperRain = 0;
}

/** Moves the effects `dt` seconds forward and throws away what has finished. */
export function fxStep(fx: Fx, dt: number, l: Layout, rand: () => number = Math.random) {
  if (!(dt > 0) || !Number.isFinite(dt)) return;
  dt = Math.min(dt, 0.1);
  if (!fx.calm) fx.t += dt;
  const fade = (v: number, per: number) => Math.max(0, v - dt * per);
  fx.shake = fade(fx.shake, 3);
  fx.flash = fade(fx.flash, 2.5);
  fx.glow = fade(fx.glow, 1.6);
  fx.comboPop = fade(fx.comboPop, 5);
  fx.mouth = fade(fx.mouth, 1);
  fx.ouch = fade(fx.ouch, 1);
  fx.relief = fade(fx.relief, 2);
  fx.bubble = fade(fx.bubble, 1);
  for (let i = 0; i < 4; i++) {
    fx.pad[i] = fade(fx.pad[i], 6);
    fx.bad[i] = fade(fx.bad[i], 3);
    fx.happy[i] = fade(fx.happy[i], 1);
    fx.angry[i] = fade(fx.angry[i], 1);
  }
  if (fx.banner && (fx.banner.life -= dt) <= 0) fx.banner = null;

  if (fx.confetti > 0) {
    fx.confetti -= dt;
    for (let i = 0; i < 2; i++) {
      const max = 1.6 + rand();
      fx.particles.push({ x: rand() * l.w, y: -10, vx: (rand() - 0.5) * l.unit * 3, vy: l.unit * (1 + rand() * 2), life: max, max, size: l.unit * (0.1 + rand() * 0.1), color: BOT_COLORS[Math.floor(rand() * 4) % 4], rot: rand() * 6.28, spin: (rand() - 0.5) * 10, delay: 0, paper: true });
    }
  }
  if (fx.paperRain > 0) {
    fx.paperRain -= dt;
    const desk = trackPoint(l, 1);
    const max = 1.2 + rand();
    fx.particles.push({ x: desk.x + (rand() - 0.5) * l.unit * 5, y: desk.y - l.unit * (4 + rand() * 2), vx: (rand() - 0.5) * l.unit, vy: l.unit * (2 + rand() * 2), life: max, max, size: l.unit * (0.22 + rand() * 0.12), color: '#fffdf8', rot: rand() * 6.28, spin: (rand() - 0.5) * 6, delay: 0, paper: true });
  }
  trim(fx.particles, FX_CAPS.particles);

  const gravity = l.unit * 14;
  for (const p of fx.particles) {
    if (p.delay > 0) {
      p.delay -= dt;
      continue;
    }
    p.life -= dt;
    p.vy += gravity * (p.paper ? 0.35 : 1) * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.spin * dt;
  }
  for (const f of fx.floaters) {
    if (f.delay > 0) {
      f.delay -= dt;
      continue;
    }
    f.life -= dt;
    f.y -= l.unit * 1.3 * dt;
  }
  for (const b of fx.beams) {
    if (b.delay > 0) b.delay -= dt;
    else b.life -= dt;
  }
  for (const g of fx.ghosts) g.life -= dt;
  fx.particles = fx.particles.filter((p) => p.life > 0);
  fx.floaters = fx.floaters.filter((f) => f.life > 0);
  fx.beams = fx.beams.filter((b) => b.life > 0);
  fx.ghosts = fx.ghosts.filter((g) => g.life > 0);
}
