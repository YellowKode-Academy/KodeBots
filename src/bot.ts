import type { BotRec, Shape } from './api';

export type Mood = 'idle' | 'think' | 'work' | 'angry' | 'happy' | 'wait' | 'sleep';

export interface BotDef {
  id: string;
  name: string;
  role: string;
  color: string;
  dark: string;
  light: string;
  shape: Shape;
  /** Home position, normalized to the stage (feet point). */
  home: [number, number];
}

function mix(hex: string, target: number, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (target - c) * amount));
  return '#' + ch.map((c) => c.toString(16).padStart(2, '0')).join('');
}

export function makeDef(rec: Pick<BotRec, 'id' | 'name' | 'role' | 'color' | 'shape'>, home: [number, number] = [0.5, 0.5]): BotDef {
  return { id: rec.id, name: rec.name, role: rec.role, color: rec.color, shape: rec.shape, dark: mix(rec.color, 0, 0.3), light: mix(rec.color, 255, 0.58), home };
}

const INK = '#2a2233';

function shapeRadius(shape: Shape, a: number): number {
  if (shape === 'squircle') {
    const n = 4;
    return 0.94 / Math.pow(Math.abs(Math.cos(a)) ** n + Math.abs(Math.sin(a)) ** n, 1 / n);
  }
  if (shape === 'hex') {
    const seg = (Math.PI * 2) / 6;
    const m = ((((a + Math.PI / 2) % seg) + seg) % seg) - seg / 2;
    const poly = Math.cos(Math.PI / 6) / Math.cos(m);
    return (0.6 * poly + 0.4) * 1.08;
  }
  return 1 + 0.05 * Math.sin(2 * a + 1);
}

export class Bot {
  x: number;
  y: number;
  mood: Mood = 'idle';
  talking = false;
  /** Point to look at, in stage pixels. Falls back to the mouse. */
  look: { x: number; y: number } | null = null;
  /** Holding a coffee cup. */
  cup = false;
  /** The team's orchestrator wears a crown. */
  crown = false;
  /** Small symbol floating over the head for a moment. */
  emote: string | null = null;
  /** Helpers (subagents) working for this bot right now. */
  helpers: string[] = [];

  private tx: number;
  private ty: number;
  private t = Math.random() * 10;
  private blink = 0;
  private nextBlink = 1 + Math.random() * 3;
  private moving = false;
  private squash = 0;
  private squashV = 0;
  private walkPhase = 0;
  private arrive: (() => void) | null = null;

  constructor(public def: BotDef) {
    [this.x, this.y] = def.home;
    this.tx = this.x;
    this.ty = this.y;
  }

  get isMoving() {
    return this.moving;
  }

  /** Small hop on the spot. */
  hop() {
    this.squashV += 2.4;
  }

  moveTo(x: number, y: number): Promise<void> {
    this.arrive?.();
    this.tx = x;
    this.ty = y;
    return new Promise((resolve) => (this.arrive = resolve));
  }

  update(dt: number, w: number, h: number) {
    this.t += dt;

    const dx = (this.tx - this.x) * w;
    const dy = (this.ty - this.y) * h;
    const d = Math.hypot(dx, dy);
    if (d > 1.5) {
      const max = 0.42 * Math.min(w, h);
      const step = Math.min(d, max * dt * Math.min(1, d / 70 + 0.3));
      this.x += ((dx / d) * step) / w;
      this.y += ((dy / d) * step) / h;
      this.walkPhase += dt * 11;
      this.moving = true;
    } else {
      if (this.moving) this.squashV += 1.6; // landing squash
      this.moving = false;
      this.x = this.tx;
      this.y = this.ty;
      if (this.arrive) {
        const done = this.arrive;
        this.arrive = null;
        done();
      }
    }

    // Spring for squash and stretch.
    const target = this.moving ? -0.05 : 0;
    this.squashV += (-140 * (this.squash - target) - 11 * this.squashV) * dt;
    this.squash += this.squashV * dt;

    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blink = 0.14;
      this.nextBlink = 1.8 + Math.random() * 3.5;
    }
    if (this.blink > 0) this.blink -= dt;
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, R: number, mouse: { x: number; y: number } | null) {
    const { def, t } = this;
    const shake = this.mood === 'angry' ? Math.sin(t * 42) * R * 0.025 : 0;
    const px = this.x * w + shake;
    const py = this.y * h;
    const hop = this.moving ? Math.abs(Math.sin(this.walkPhase)) * R * 0.2 : 0;
    const breath = Math.sin(t * (this.mood === 'sleep' ? 1.1 : 2.1)) * (this.mood === 'sleep' ? 0.03 : 0.016);
    const sx = 1 + this.squash + breath;
    const sy = 1 - this.squash - breath;
    const cx = px;
    const cy = py - R * 0.98 * sy - hop;

    // Shadow.
    ctx.fillStyle = 'rgba(70, 45, 20, 0.16)';
    ctx.beginPath();
    ctx.ellipse(px, py + R * 0.04, R * (0.85 - hop / (R * 2)), R * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Feet.
    ctx.fillStyle = def.dark;
    for (const side of [-1, 1]) {
      const lift = this.moving ? Math.max(0, Math.sin(this.walkPhase + (side > 0 ? Math.PI : 0))) * R * 0.16 : 0;
      ctx.beginPath();
      ctx.ellipse(px + side * R * 0.4, py - R * 0.04 - lift, R * 0.24, R * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(cx, cy);
    if (this.talking) ctx.rotate(Math.sin(t * 8) * 0.035);

    // Body.
    // Little arms, behind the body.
    const busy = this.talking || (this.mood === 'work' && !this.moving);
    for (const side of [-1, 1]) {
      const swing = this.moving ? Math.sin(this.walkPhase + (side > 0 ? 0 : Math.PI)) * 0.5 : busy ? Math.sin(t * 9 + side) * 0.3 : Math.sin(t * 1.6 + side) * 0.06;
      const raise = this.mood === 'happy' ? -0.9 : 0;
      ctx.save();
      ctx.translate(side * R * 0.86 * sx, R * 0.18);
      ctx.rotate(side * (0.5 + raise) + swing * side);
      ctx.fillStyle = def.dark;
      ctx.beginPath();
      ctx.ellipse(side * R * 0.12, R * 0.1, R * 0.15, R * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    const grad = ctx.createRadialGradient(-R * 0.35, -R * 0.5, R * 0.1, 0, 0, R * 1.25);
    grad.addColorStop(0, def.light);
    grad.addColorStop(0.5, def.color);
    grad.addColorStop(1, def.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    const N = 72;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const r = R * shapeRadius(def.shape, a) * (1 + 0.018 * Math.sin(3 * a + t * 1.7));
      const x = Math.cos(a) * r * sx;
      const y = Math.sin(a) * r * sy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = def.dark;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = R * 0.05;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Highlights.
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.42, -R * 0.56, R * 0.24, R * 0.12, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-R * 0.66, -R * 0.3, R * 0.05, 0, Math.PI * 2);
    ctx.fill();

    this.drawFace(ctx, R, cx, cy, mouse);
    ctx.restore();

    if (this.mood === 'work' && !this.moving) this.drawLaptop(ctx, px, py, R);
    if (this.mood === 'think') this.drawThinkDots(ctx, cx, cy, R);
    if (this.mood === 'wait') this.drawMark(ctx, cx, cy, R, '?');
    if (this.mood === 'angry') this.drawMark(ctx, cx, cy, R, '!');
    if (this.mood === 'sleep') this.drawZzz(ctx, cx, cy, R);
    if (this.crown) this.drawCrown(ctx, cx, cy - R * sy, R);
    if (this.cup) this.drawCup(ctx, px + R * 0.78, py - R * 0.62 - hop, R);
    if (this.emote) {
      ctx.font = `${R * 0.55}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(this.emote, cx, cy - R * 1.35 + Math.sin(t * 4) * R * 0.05);
    }
    this.helpers.forEach((_, i) => this.drawHelper(ctx, px, py, R, i));
  }

  private drawHelper(ctx: CanvasRenderingContext2D, px: number, py: number, R: number, i: number) {
    const side = i % 2 === 0 ? 1 : -1;
    const r = R * 0.3;
    const hx = px + side * (R * 1.45 + Math.floor(i / 2) * r * 2.3);
    const hy = py - r - Math.abs(Math.sin(this.t * 5 + i * 1.7)) * R * 0.14;
    ctx.fillStyle = 'rgba(70, 45, 20, 0.14)';
    ctx.beginPath();
    ctx.ellipse(hx, py + R * 0.03, r * 0.8, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = this.def.light;
    ctx.strokeStyle = this.def.dark;
    ctx.lineWidth = R * 0.045;
    ctx.beginPath();
    ctx.arc(hx, hy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    for (const e of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(hx + e * r * 0.35 - side * r * 0.12, hy - r * 0.1, r * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawCup(ctx: CanvasRenderingContext2D, x: number, y: number, R: number) {
    const w = R * 0.3;
    const hgt = R * 0.3;
    ctx.strokeStyle = '#fffdf8';
    ctx.lineWidth = R * 0.06;
    ctx.beginPath();
    ctx.arc(x + w / 2, y + hgt * 0.45, hgt * 0.26, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    ctx.fillStyle = '#fffdf8';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y, w, hgt, [R * 0.03, R * 0.03, R * 0.1, R * 0.1]);
    ctx.fill();
    ctx.fillStyle = '#7b4a2d';
    ctx.fillRect(x - w / 2 + R * 0.03, y + R * 0.03, w - R * 0.06, R * 0.05);
    // Steam.
    ctx.strokeStyle = 'rgba(42, 34, 51, 0.25)';
    ctx.lineWidth = R * 0.03;
    for (let i = 0; i < 2; i++) {
      const p = (this.t * 0.7 + i * 0.5) % 1;
      ctx.globalAlpha = 1 - p;
      ctx.beginPath();
      ctx.arc(x - w * 0.15 + i * w * 0.3, y - p * R * 0.35, R * 0.05, 0, Math.PI);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawCrown(ctx: CanvasRenderingContext2D, cx: number, top: number, R: number) {
    const w = R * 0.62;
    const y = top - R * 0.02;
    ctx.fillStyle = '#ffc93c';
    ctx.strokeStyle = '#b8860b';
    ctx.lineWidth = R * 0.035;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, y);
    ctx.lineTo(cx - w / 2, y - R * 0.3);
    ctx.lineTo(cx - w / 4, y - R * 0.14);
    ctx.lineTo(cx, y - R * 0.38);
    ctx.lineTo(cx + w / 4, y - R * 0.14);
    ctx.lineTo(cx + w / 2, y - R * 0.3);
    ctx.lineTo(cx + w / 2, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  private drawZzz(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number) {
    ctx.fillStyle = this.def.dark;
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const p = (this.t * 0.45 + i * 0.33) % 1;
      ctx.globalAlpha = Math.sin(p * Math.PI);
      ctx.font = `900 ${R * (0.22 + p * 0.22)}px "Nunito Variable", system-ui, sans-serif`;
      ctx.fillText('z', cx + R * (0.6 + p * 0.5), cy - R * (0.7 + p * 0.9));
    }
    ctx.globalAlpha = 1;
  }

  private drawFace(ctx: CanvasRenderingContext2D, R: number, cx: number, cy: number, mouse: { x: number; y: number } | null) {
    const { t, mood } = this;
    let lx = 0;
    let ly = 0;
    const target = this.look ?? mouse;
    if (mood === 'think') {
      lx = -0.6;
      ly = -0.8;
    } else if (mood === 'work' && !this.look) {
      lx = Math.sin(t * 3) * 0.5;
      ly = 0.9;
    } else if (target) {
      const dx = target.x - cx;
      const dy = target.y - cy;
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / (R * 3));
      lx = (dx / d) * k;
      ly = (dy / d) * k;
    }

    const eyeY = -R * 0.14;
    const eyeDX = R * 0.31;
    const blinkScale = this.blink > 0 ? Math.max(0.08, Math.abs(1 - (this.blink / 0.14) * 2)) : 1;

    // Cheeks.
    ctx.fillStyle = 'rgba(255, 90, 120, 0.22)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * R * 0.56, R * 0.16, R * 0.13, R * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const ex = side * eyeDX + lx * R * 0.05;
      const ey = eyeY + ly * R * 0.04;
      if (mood === 'sleep') {
        ctx.strokeStyle = INK;
        ctx.lineWidth = R * 0.07;
        ctx.beginPath();
        ctx.arc(ex, ey, R * 0.13, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
        continue;
      }
      if (mood === 'happy') {
        ctx.strokeStyle = INK;
        ctx.lineWidth = R * 0.075;
        ctx.beginPath();
        ctx.arc(ex, ey + R * 0.06, R * 0.14, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        continue;
      }
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(ex, ey, R * 0.175, R * 0.22 * blinkScale, 0, 0, Math.PI * 2);
      ctx.fill();
      if (blinkScale > 0.4) {
        const pxo = ex + lx * R * 0.075;
        const pyo = ey + ly * R * 0.1;
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(pxo, pyo, R * 0.095, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(pxo - R * 0.03, pyo - R * 0.035, R * 0.03, 0, Math.PI * 2);
        ctx.fill();
      }
      // Brows.
      if (mood === 'angry' || mood === 'think') {
        ctx.strokeStyle = INK;
        ctx.lineWidth = R * 0.07;
        ctx.beginPath();
        if (mood === 'angry') {
          // Outer end high, inner end low.
          ctx.moveTo(ex + side * R * 0.2, ey - R * 0.4);
          ctx.lineTo(ex - side * R * 0.12, ey - R * 0.25);
        } else {
          const lift = side < 0 ? R * 0.08 : 0;
          ctx.moveTo(ex - R * 0.15, ey - R * 0.34 - lift);
          ctx.lineTo(ex + R * 0.15, ey - R * 0.34 - lift);
        }
        ctx.stroke();
      }
    }

    // Mouth.
    const my = R * 0.3;
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineWidth = R * 0.065;
    ctx.beginPath();
    if (this.talking) {
      ctx.ellipse(0, my, R * 0.13, R * (0.04 + 0.1 * Math.abs(Math.sin(t * 13))), 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (mood === 'angry') {
      ctx.arc(0, my + R * 0.16, R * 0.16, Math.PI * 1.2, Math.PI * 1.8);
      ctx.stroke();
    } else if (mood === 'happy') {
      ctx.arc(0, my - R * 0.04, R * 0.19, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
    } else if (mood === 'wait') {
      ctx.arc(0, my, R * 0.06, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.arc(0, my - R * 0.1, R * 0.17, Math.PI * 0.2, Math.PI * 0.8);
      ctx.stroke();
    }
  }

  private drawLaptop(ctx: CanvasRenderingContext2D, px: number, py: number, R: number) {
    const lw = R * 1.15;
    const lh = R * 0.62;
    ctx.fillStyle = '#3a3346';
    ctx.beginPath();
    ctx.roundRect(px - lw / 2, py - lh - R * 0.02, lw, lh, R * 0.1);
    ctx.fill();
    ctx.fillStyle = '#56506a';
    ctx.beginPath();
    ctx.roundRect(px - lw * 0.6, py - R * 0.06, lw * 1.2, R * 0.09, R * 0.04);
    ctx.fill();
    ctx.fillStyle = this.def.light;
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(this.t * 6);
    ctx.beginPath();
    ctx.arc(px, py - lh / 2 - R * 0.02, R * 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private drawThinkDots(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number) {
    for (let i = 0; i < 3; i++) {
      const p = (this.t * 1.4 + i * 0.33) % 1;
      ctx.globalAlpha = Math.sin(p * Math.PI);
      ctx.fillStyle = this.def.dark;
      ctx.beginPath();
      ctx.arc(cx - R * 0.5 + i * R * 0.24, cy - R * 1.2 - i * R * 0.14 - p * R * 0.1, R * (0.06 + i * 0.025), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, mark: string) {
    const bob = Math.sin(this.t * 5) * R * 0.05;
    ctx.fillStyle = mark === '!' ? '#e5484d' : this.def.dark;
    ctx.font = `900 ${R * 0.6}px "Nunito Variable", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(mark, cx + R * 0.85, cy - R * 0.85 + bob);
  }
}

const avatars = new Set<{ canvas: HTMLCanvasElement; bot: Bot }>();
let avatarLoop = false;

/** Draws a live, breathing portrait of a bot on a small canvas. */
export function mountAvatar(canvas: HTMLCanvasElement, def: BotDef): Bot {
  const bot = new Bot({ ...def, home: [0.5, 0.94] });
  avatars.add({ canvas, bot });
  if (!avatarLoop) {
    avatarLoop = true;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      for (const a of avatars) {
        if (!a.canvas.isConnected) {
          if (now - (a.canvas as unknown as { born?: number }).born! > 2000) avatars.delete(a);
          continue;
        }
        const dpr = window.devicePixelRatio || 1;
        const size = a.canvas.clientWidth || 96;
        if (a.canvas.width !== Math.round(size * dpr)) a.canvas.width = a.canvas.height = Math.round(size * dpr);
        const ctx = a.canvas.getContext('2d')!;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);
        a.bot.update(dt, size, size);
        a.bot.draw(ctx, size, size, size * 0.4, null);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  (canvas as unknown as { born?: number }).born = performance.now();
  return bot;
}
