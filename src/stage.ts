import type { BotRec } from './api';
import { Bot, makeDef } from './bot';
import { drawRoom } from './room';

/** More than this would not be readable on one screen. */
const MAX_BOTS = 40;
/** Height kept free at the bottom for the task bar. */
const ASK_SPACE = 150;

export class Stage {
  bots = new Map<string, Bot>();
  w = 0;
  h = 0;
  R = 40;
  mouse: { x: number; y: number } | null = null;
  onFrame: (() => void) | null = null;
  /** Where two bots stand when they debate, normalized to the stage. */
  meeting: { center: [number, number]; spots: [number, number][]; visible: boolean } = {
    center: [0.5, 0.74],
    spots: [
      [0.41, 0.75],
      [0.59, 0.75],
    ],
    visible: true,
  };

  /** Where a bot stands to get coffee. Hidden when the office has two rows of desks. */
  coffee: { spot: [number, number]; visible: boolean } = { spot: [0.2, 0.83], visible: true };

  private ctx: CanvasRenderingContext2D;
  private last = performance.now();
  private recs: BotRec[] = [];
  private loungeY: number | null = null;
  private time = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private host: HTMLElement,
  ) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();

    host.addEventListener('pointermove', (e) => {
      const r = host.getBoundingClientRect();
      this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
    });
    host.addEventListener('pointerleave', () => (this.mouse = null));

    requestAnimationFrame((t) => this.frame(t));
  }

  /** Syncs the stage with the saved bots, keeping the ones already on screen. */
  setBots(recs: BotRec[]) {
    this.recs = recs.slice(0, MAX_BOTS);
    const keep = new Set(this.recs.map((r) => r.id));
    for (const id of [...this.bots.keys()]) if (!keep.has(id)) this.bots.delete(id);
    this.resize();
  }

  /**
   * Places desks in as many rows as needed and picks the largest size that fits.
   * Up to five bots keep the roomy single row; more than that become a grid with a lounge below.
   */
  private layout() {
    const { w, h } = this;
    const n = this.recs.length;
    if (!w || !h) return;
    const cap = Math.min(w, h) * 0.078;
    let cols = Math.max(1, n);
    let rows = 1;
    let R = Math.max(22, Math.min(cap, (w * 0.8) / Math.max(1, n) / 3.7));
    if (n > 5) {
      R = 0;
      for (let c = 3; c <= 12; c++) {
        const r = Math.ceil(n / c);
        const size = Math.min(cap, (w * 0.94) / c / 3.9, (h - ASK_SPACE) / (5.3 + 5.0 * (r - 1) + 3.5));
        if (size > R) [R, cols, rows] = [size, c, r];
      }
      R = Math.max(13, R);
    }
    this.R = R;
    const lounge = (5.3 * R + (rows - 1) * 5.0 * R + 2.1 * R) / h;
    if (rows === 1) {
      this.meeting.center = [0.5, 0.74];
      this.meeting.spots = [[0.41, 0.75], [0.59, 0.75]];
      this.coffee.spot = [0.2, 0.83];
      this.loungeY = null;
    } else {
      const gap = (R * 2.3) / w;
      this.meeting.center = [0.58, lounge];
      this.meeting.spots = [[0.58 - gap, lounge + (R * 0.3) / h], [0.58 + gap, lounge + (R * 0.3) / h]];
      this.coffee.spot = [Math.max(0.14, (R * 3.4) / w), lounge + (R * 0.7) / h];
      this.loungeY = lounge * h;
    }
    this.recs.forEach((rec, i) => {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const inRow = row === rows - 1 ? n - row * cols : cols;
      let x: number;
      let y: number;
      if (rows === 1) {
        x = 0.1 + (0.8 * (col + 0.5)) / inRow;
        y = 0.44 + (col % 2 === 1 ? -0.035 : 0);
      } else {
        x = 0.5 + (col - (inRow - 1) / 2) * (0.94 / cols);
        y = (5.3 * R + row * 5.0 * R) / h;
      }
      const existing = this.bots.get(rec.id);
      if (!existing) return void this.bots.set(rec.id, new Bot(makeDef(rec, [x, y])));
      const [ox, oy] = existing.def.home;
      existing.def = makeDef(rec, [x, y]);
      if (Math.abs(ox - x) > 0.001 || Math.abs(oy - y) > 0.001) void existing.moveTo(x, y);
    });
  }

  bot(id: string): Bot {
    const b = this.bots.get(id);
    if (!b) throw new Error(`unknown bot ${id}`);
    return b;
  }

  /** Centre of a bot's face in stage pixels. */
  facePos(id: string) {
    const b = this.bot(id);
    return { x: b.x * this.w, y: b.y * this.h - this.R };
  }

  /** Bot under a stage pixel, if any. */
  hit(x: number, y: number): Bot | null {
    for (const b of this.bots.values()) {
      if (Math.hypot(x - b.x * this.w, y - (b.y * this.h - this.R)) < this.R * 1.1) return b;
    }
    return null;
  }

  private resize() {
    const r = this.host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = window.devicePixelRatio || 1;
    this.w = r.width;
    this.h = r.height;
    this.layout();
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private frame(now: number) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    const { ctx, w, h, R } = this;

    if (w && h) {
      ctx.clearRect(0, 0, w, h);
      this.drawScene();
      const sorted = [...this.bots.values()].sort((a, b) => a.y - b.y);
      for (const b of sorted) {
        b.update(dt, w, h);
        b.draw(ctx, w, h, R, this.mouse);
      }
      this.onFrame?.();
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  private drawScene() {
    const { ctx, w, h, R } = this;
    const homes = [...this.bots.values()].map((b) => b.def.home[1]);
    const horizon = homes.length ? Math.max(h * 0.14, Math.min(...homes) * h - R * 2.62) : h * 0.3;
    drawRoom({
      ctx,
      w,
      h,
      R,
      t: this.time,
      horizon,
      desks: [...this.bots.values()].map((b) => ({ def: b.def, mood: b.mood, x: b.def.home[0] * w, y: b.def.home[1] * h })),
      meeting: this.meeting.visible ? { x: this.meeting.center[0] * w, y: this.meeting.center[1] * h } : null,
      loungeY: this.loungeY,
      coffee: this.coffee.visible ? { x: this.coffee.spot[0] * w, y: this.coffee.spot[1] * h } : null,
    });
  }
}
