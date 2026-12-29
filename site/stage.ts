// The office at the top of the site: the four starter bots, drawn by the same code as the app,
// who act out a task the visitor picks. Nothing here talks to a model or to a server.
import { Bot, makeDef } from '../src/bot';
import type { Key } from './texts';

const CAST = [
  { id: 'lupa', name: 'Lupa', color: '#2ec4b6', shape: 'blob', x: 0.14 },
  { id: 'byte', name: 'Byte', color: '#ffc93c', shape: 'hex', x: 0.38 },
  { id: 'maestro', name: 'Maestro', color: '#6b4eff', shape: 'squircle', x: 0.62 },
  { id: 'tinta', name: 'Tinta', color: '#ff6f91', shape: 'squircle', x: 0.86 },
] as const;
const [LUPA, BYTE, MAESTRO, TINTA] = [0, 1, 2, 3];
const POKES: Key[] = ['poke1', 'poke2', 'poke3', 'poke4'];

export interface Stage {
  run(play: number): void;
  hush(): void;
}

interface Parts {
  hero: HTMLElement;
  canvas: HTMLCanvasElement;
  /** The empty stretch of floor the bots stand on: the drawing follows its place on the page. */
  floor: HTMLElement;
  bubbles: HTMLElement;
  /** Read aloud by a screen reader. */
  live: HTMLElement;
  text: (key: Key) => string;
}

export function mountStage({ hero, canvas, floor, bubbles, live, text }: Parts): Stage {
  const ctx = canvas.getContext('2d')!;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const bots = CAST.map((c) => new Bot(makeDef({ id: c.id, name: c.name, role: '', color: c.color, shape: c.shape }, [c.x, 0.5])));
  bots[MAESTRO].crown = true;
  const said = CAST.map(() => {
    const el = document.createElement('div');
    el.className = 'bubble';
    el.hidden = true;
    bubbles.append(el);
    return el;
  });

  let w = 0;
  let h = 0;
  let R = 0;
  let feet = 0;
  let horizon = 0;
  let mouse: { x: number; y: number } | null = null;
  /** Each play has a number; a newer one silences whatever the older one still had to say. */
  let turn = 0;
  let clock = 0;

  const measure = () => {
    const box = hero.getBoundingClientRect();
    const spot = floor.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = box.width;
    h = box.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    R = Math.min(spot.height * 0.27, w * 0.088, 108);
    feet = spot.bottom - box.top - R * 0.5;
    horizon = feet - R * 0.95;
    for (const b of bots) b.y = feet / h;
    bots.forEach((b, i) => void b.moveTo(CAST[i].x, feet / h));
  };

  const box = (x: number, y: number, bw: number, bh: number, r: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, r);
    ctx.fill();
  };

  function room() {
    // The wall is one flat color behind the words, with the light of a window falling across it.
    ctx.fillStyle = '#f3e3c3';
    ctx.fillRect(0, 0, w, horizon);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, horizon);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 250, 235, 0.55)';
    const lean = horizon * 0.42;
    const pane = Math.max(90, w * 0.13);
    for (let i = 0; i < 2; i++) {
      const x = w * 0.6 + i * (pane + 16);
      for (const [a, b] of [[0, 0.46], [0.49, 1]]) {
        ctx.beginPath();
        ctx.moveTo(x + lean * (1 - a), horizon * a);
        ctx.lineTo(x + pane + lean * (1 - a), horizon * a);
        ctx.lineTo(x + pane + lean * (1 - b), horizon * b);
        ctx.lineTo(x + lean * (1 - b), horizon * b);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.fillStyle = '#fff8e8';
    ctx.fillRect(0, horizon - R * 0.12, w, R * 0.12);

    ctx.fillStyle = '#dcb583';
    ctx.fillRect(0, horizon, w, h - horizon);
    ctx.strokeStyle = 'rgba(120, 78, 36, 0.16)';
    ctx.lineWidth = 1.5;
    const rows = Math.ceil((h - horizon) / (R * 0.5));
    for (let i = 1; i <= rows; i++) {
      const y = horizon + i * R * 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      for (let x = ((i * 137) % 190) - 60; x < w; x += 230) {
        ctx.moveTo(x, y - R * 0.5);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    bots.forEach((b, i) => {
      const x = CAST[i].x * w;
      ctx.fillStyle = b.def.light;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.ellipse(x, feet, R * 1.35, R * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      desk(b, x);
    });
  }

  function desk(b: Bot, x: number) {
    const top = horizon - R * 0.62;
    const dw = R * 2.3;
    box(x - R * 0.72, top - R * 1.02, R * 1.44, R * 0.88, R * 0.1, '#3a3346');
    const busy = b.mood === 'work';
    box(x - R * 0.63, top - R * 0.93, R * 1.26, R * 0.7, R * 0.05, busy ? '#fffdf8' : '#56506a');
    ctx.fillStyle = busy ? b.def.color : 'rgba(255, 255, 255, 0.16)';
    for (let i = 0; i < 4; i++) {
      const tall = busy ? 0.2 + 0.3 * Math.abs(Math.sin(clock * 2.2 + i * 1.3)) : 0.12 + i * 0.07;
      ctx.fillRect(x - R * 0.48 + i * R * 0.26, top - R * 0.3 - tall * R, R * 0.17, tall * R);
    }
    box(x - R * 0.08, top - R * 0.14, R * 0.16, R * 0.16, 0, '#3a3346');
    box(x - dw / 2, top, dw, R * 0.17, R * 0.05, '#fffaf0');
    box(x - dw / 2 + R * 0.12, top + R * 0.17, dw - R * 0.24, R * 0.6, 0, '#c98f56');
  }

  function place(i: number) {
    const el = said[i];
    if (el.hidden) return;
    const half = el.offsetWidth / 2;
    const x = Math.max(half + 10, Math.min(w - half - 10, bots[i].x * w));
    el.style.transform = `translate(${Math.round(x - half)}px, ${Math.round(feet - R * (i === MAESTRO ? 2.6 : 2.35) - el.offsetHeight)}px)`;
    el.style.setProperty('--tail', `${Math.round(bots[i].x * w - x + half)}px`);
  }

  const quiet = (i: number) => {
    said[i].hidden = true;
    bots[i].talking = false;
  };
  const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

  async function say(i: number, key: Key, mine: number, ms = 2600) {
    if (mine !== turn) return;
    const words = text(key);
    said[i].replaceChildren(words);
    said[i].hidden = false;
    live.textContent = `${CAST[i].name}: ${words}`;
    bots[i].talking = true;
    place(i);
    await wait(Math.min(900, ms));
    if (mine !== turn) return;
    bots[i].talking = false;
    await wait(ms - Math.min(900, ms));
    if (mine === turn) quiet(i);
  }

  /** The bot's own question, with the two buttons the app has. */
  function ask(i: number, key: Key, mine: number) {
    return new Promise<boolean | null>((answer) => {
      if (mine !== turn) return answer(null);
      const watch = setInterval(() => {
        if (mine === turn) return;
        clearInterval(watch);
        answer(null);
      }, 200);
      const buttons = (['approve', 'deny'] as const).map((id) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = id;
        b.textContent = text(id);
        b.onclick = () => {
          clearInterval(watch);
          quiet(i);
          answer(id === 'approve');
        };
        return b;
      });
      const row = document.createElement('div');
      row.append(...buttons);
      said[i].replaceChildren(text(key), row);
      said[i].hidden = false;
      live.textContent = `${CAST[i].name}: ${text(key)}`;
      bots[i].mood = 'wait';
      place(i);
    });
  }

  function hush() {
    turn++;
    bots.forEach((b, i) => {
      quiet(i);
      b.mood = 'idle';
      b.look = null;
      void b.moveTo(CAST[i].x, feet / h);
    });
  }

  async function work(i: number, ms: number, mine: number) {
    if (mine !== turn) return;
    bots[i].look = null;
    bots[i].mood = 'think';
    await wait(700);
    if (mine !== turn) return;
    bots[i].mood = 'work';
    await wait(ms);
  }

  async function finish(i: number, key: Key, mine: number, ms?: number) {
    if (mine !== turn) return;
    bots[i].mood = 'happy';
    if (!calm.matches) bots[i].hop();
    await say(i, key, mine, ms);
    if (mine === turn) bots[i].mood = 'idle';
  }

  /** Maestro walks up to a bot (when motion is welcome) and hands the job over. */
  async function hand(i: number, key: Key, mine: number) {
    const b = bots[MAESTRO];
    bots[i].look = { x: b.x * w, y: feet - R };
    if (!calm.matches) {
      const side = CAST[i].x < CAST[MAESTRO].x ? 1 : -1;
      const near = CAST[i].x + side * Math.min(0.2, (R * 2.1) / w);
      if (Math.abs(near - b.x) > 0.02) await b.moveTo(near, feet / h);
    }
    if (mine !== turn) return;
    await say(MAESTRO, key, mine, 1700);
    if (mine === turn) void b.moveTo(CAST[MAESTRO].x, feet / h);
  }

  async function run(play: number) {
    hush();
    const mine = turn;
    if (play === 0) {
      await hand(LUPA, 's1a', mine);
      await work(LUPA, 1900, mine);
      await finish(LUPA, 's1b', mine, 4200);
    } else if (play === 1) {
      await hand(TINTA, 's2a', mine);
      await work(TINTA, 1900, mine);
      await finish(TINTA, 's2b', mine, 3800);
    } else if (play === 2) {
      await hand(BYTE, 's3a', mine);
      await work(BYTE, 1500, mine);
      const yes = await ask(BYTE, 's3b', mine);
      if (yes === null || mine !== turn) return;
      if (yes) await work(BYTE, 1400, mine);
      if (mine === turn && !yes) bots[BYTE].mood = 'idle';
      await (yes ? finish(BYTE, 's3yes', mine, 3600) : say(BYTE, 's3no', mine, 4200));
    } else {
      if (!calm.matches) bots[MAESTRO].hop();
      await say(MAESTRO, 's4a', mine, 1900);
      await Promise.all([
        work(LUPA, 1200, mine).then(() => finish(LUPA, 's4b', mine, 2000)),
        work(TINTA, 2500, mine).then(() => finish(TINTA, 's4d', mine, 2000)),
        work(BYTE, 3800, mine).then(() => finish(BYTE, 's4c', mine, 2200)),
      ]);
      await finish(MAESTRO, 's4e', mine, 3400);
    }
  }

  const at = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const hit = (p: { x: number; y: number }) => bots.findIndex((b) => Math.hypot(b.x * w - p.x, feet - R - p.y) < R * 1.15);
  hero.addEventListener('pointermove', (e) => {
    mouse = at(e);
    hero.style.cursor = e.target === canvas || e.target === floor ? (hit(mouse) < 0 ? '' : 'pointer') : '';
  });
  hero.addEventListener('pointerleave', () => (mouse = null));
  hero.addEventListener('click', (e) => {
    if (e.target !== canvas && e.target !== floor) return;
    const i = hit(at(e as PointerEvent));
    if (i < 0) return;
    hush();
    if (!calm.matches) bots[i].hop();
    void say(i, POKES[i], turn, 2400);
  });

  let shown = true;
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (shown && w) {
      clock += calm.matches ? 0 : dt;
      room();
      for (const b of bots) {
        b.update(calm.matches ? 0 : dt, w, h);
        b.draw(ctx, w, h, R, mouse);
      }
      said.forEach((_, i) => place(i));
    }
    requestAnimationFrame(frame);
  };
  new IntersectionObserver(([e]) => (shown = e.isIntersecting)).observe(hero);
  new ResizeObserver(measure).observe(hero);
  measure();
  requestAnimationFrame(frame);
  return { run: (play) => void run(play), hush };
}
