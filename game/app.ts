/**
 * The game on a page: reads the keyboard and the touches, moves the rules with the screen's clock, draws,
 * plays the sounds and shows the three small screens (start, pause, end). It talks to nothing
 * outside the page: no request of any kind, and only two things are kept on the device, the best
 * score and the sound choice.
 */
import { Sound } from './audio';
import { createFx, fxEvent, fxStep, type Fx } from './fx';
import { hit, keyCommand, layout, type Layout } from './layout';
import { createGame, parseBest, press, setPaused, start, step, summary, type Action, type State, type Summary } from './logic';
import { createView, draw, ensureRoundRect } from './render';
import { LANG_TAG, nextLang, pickLang, say, type Lang } from './texts';

export const PROJECT_URL = 'https://github.com/YellowKode-Academy/KodeBots';
export const BEST_KEY = 'kodebots.game.best';
export const MUTE_KEY = 'kodebots.game.mute';
/** How long the ending screen ignores keys and taps: the last frantic call must not restart the game. */
const END_GUARD = 700;

type Screen = 'title' | 'play' | 'paused' | 'end';

export interface Game {
  /** For the tests: the state the page is running. */
  state(): State;
  screen(): Screen;
}

export function mount(win: Window & typeof globalThis, doc: Document): Game | null {
  const $ = <T extends HTMLElement>(id: string) => doc.getElementById(id) as T;
  const canvas = $<HTMLCanvasElement>('field');
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return null;
  ensureRoundRect(ctx);

  const store = {
    get(key: string): string | null {
      try {
        return win.localStorage.getItem(key);
      } catch {
        return null; // storage blocked: the game still plays, it just forgets
      }
    },
    set(key: string, value: string) {
      try {
        win.localStorage.setItem(key, value);
      } catch {
        // same
      }
    },
  };

  const asked = (() => {
    try {
      return new URLSearchParams(win.location.search).get('lang');
    } catch {
      return null;
    }
  })();
  let lang: Lang = pickLang([asked, ...(win.navigator.languages ?? []), win.navigator.language]);
  let best = parseBest(store.get(BEST_KEY));
  let muted = store.get(MUTE_KEY) === '1';
  let game: State = createGame(1);
  let fx: Fx = createFx();
  let l: Layout = layout(win.innerWidth, win.innerHeight);
  let shown: Screen | null = null;
  let ended: { result: Summary; record: boolean; at: number } | null = null;
  let last = 0;
  let clock = 0;
  /** Someone who asked their device for less motion gets no shake and no flashes. */
  let calm = false;

  const view = createView(lang);
  const sound = new Sound(win);
  sound.setMuted(muted);
  try {
    view.keys = win.matchMedia('(hover: hover) and (pointer: fine)').matches;
    calm = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    view.keys = false;
  }

  const els = {
    title: $('title'),
    paused: $('paused'),
    end: $('end'),
    play: $<HTMLButtonElement>('play'),
    resume: $<HTMLButtonElement>('resume'),
    restart: $<HTMLButtonElement>('restart'),
    again: $<HTMLButtonElement>('again'),
    share: $<HTMLButtonElement>('share'),
    lang: $<HTMLButtonElement>('lang'),
    mute: $<HTMLButtonElement>('mute'),
    pause: $<HTMLButtonElement>('pause'),
    endTitle: $('end-title'),
    endScore: $('end-score'),
    endBest: $('end-best'),
    endCombo: $('end-combo'),
  };

  const fmt = (n: number) => n.toLocaleString(LANG_TAG[lang]);
  const screen = (): Screen => (game.phase === 'ready' ? 'title' : game.phase === 'over' || game.phase === 'won' ? 'end' : game.paused ? 'paused' : 'play');

  function texts() {
    doc.documentElement.lang = LANG_TAG[lang];
    doc.title = say(lang, 'pageTitle');
    for (const el of doc.querySelectorAll<HTMLElement>('[data-k]')) el.textContent = say(lang, el.getAttribute('data-k') ?? '');
    for (const el of doc.querySelectorAll<HTMLElement>('[data-k-label]')) {
      const text = say(lang, el.getAttribute('data-k-label') ?? '');
      el.setAttribute('aria-label', text);
      el.setAttribute('title', text);
    }
    els.lang.textContent = lang.toUpperCase();
    els.mute.setAttribute('aria-pressed', String(muted));
    els.mute.classList.toggle('off', muted);
    view.lang = lang;
    if (ended) {
      const { result, record } = ended;
      els.endTitle.textContent = result.won ? say(lang, 'wonTitle') : say(lang, 'overTitle', { day: say(lang, `day${result.day}`) });
      els.endScore.textContent = fmt(result.score);
      els.endBest.textContent = record ? say(lang, 'newBest') : `${say(lang, 'best')}: ${fmt(best)}`;
      els.endBest.classList.toggle('record', record);
      els.endCombo.textContent = say(lang, 'comboBest', { n: result.bestCombo });
    }
  }

  function resize() {
    const w = canvas.clientWidth || win.innerWidth;
    const h = canvas.clientHeight || win.innerHeight;
    const dpr = Math.min(2.5, Math.max(1, win.devicePixelRatio || 1));
    l = layout(w, h);
    const pw = Math.round(l.w * dpr);
    const ph = Math.round(l.h * dpr);
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    // The drawing uses the size the layout settled on: on a tiny window that is larger than the
    // page, and the whole picture is drawn smaller.
    ctx!.setTransform((canvas.width / l.w) || 1, 0, 0, (canvas.height / l.h) || 1, 0, 0);
  }

  /** Shows the screen the game is in. Runs on every frame; only acts when it changed. */
  function sync() {
    const now = screen();
    if (now === shown) return;
    shown = now;
    els.title.hidden = now !== 'title';
    els.paused.hidden = now !== 'paused';
    els.end.hidden = now !== 'end';
    els.pause.hidden = now !== 'play' && now !== 'paused';
    els.pause.classList.toggle('on', now === 'paused');
    if (now === 'title') els.play.focus();
    else if (now === 'paused') els.resume.focus();
    else if (now === 'play') canvas.focus();
    else {
      els.again.disabled = true;
      win.setTimeout(() => {
        els.again.disabled = false;
        if (shown === 'end') els.again.focus();
      }, END_GUARD);
    }
  }

  function begin() {
    sound.unlock();
    game = createGame((Date.now() ^ Math.floor(Math.random() * 0x100000000)) | 0);
    fx = createFx();
    view.hops = [0, 0, 0, 0];
    ended = null;
    start(game);
    sound.hold(false);
    sync();
  }

  function pause(on: boolean) {
    if (on === game.paused) return;
    setPaused(game, on);
    sound.hold(game.paused);
    sync();
  }

  function finish() {
    const result = summary(game);
    const record = result.score > best;
    if (record) {
      best = result.score;
      store.set(BEST_KEY, String(best));
    }
    ended = { result, record, at: clock };
    sound.music(false);
    texts();
  }

  function act(action: Action) {
    if (screen() !== 'play') return;
    press(game, action);
    collect();
  }

  /** Hands what just happened in the rules to the effects and to the sound. */
  function collect() {
    for (const e of game.events.splice(0)) {
      fxEvent(fx, e, l);
      if (calm) fx.shake = fx.flash = fx.glow = 0;
      if (e.type === 'day') sound.music(true, e.day);
      else if (e.type === 'hit') sound.hit(e.kind, e.combo, e.by === 'maestro' ? 0.12 + e.order * 0.07 : 0);
      else if (e.type === 'wrong') sound.wrong();
      else if (e.type === 'land') sound.land(e.piece === 'deadline');
      else if (e.type === 'maestro') sound.maestro();
      else if (e.type === 'charged') sound.charged();
      else if (e.type === 'spawn' && e.piece === 'deadline') sound.deadline();
      else if (e.type === 'dayEnd') sound.dayEnd();
      else if (e.type === 'over') {
        sound.over();
        finish();
      } else if (e.type === 'won') {
        sound.won();
        finish();
      }
    }
  }

  function frame(now: number) {
    const dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0;
    last = now;
    clock = now;
    if (!doc.hidden) {
      const frozen = game.paused;
      if (!frozen) {
        // One step per frame, as long as the frame took: smooth on any screen, and a frame that
        // took too long is cut short (the game slows down, it never jumps forward).
        step(game, dt);
        collect();
        fxStep(fx, dt, l);
      }
      sync();
      draw(ctx!, game, l, fx, view, frozen ? 0 : dt);
    }
    win.requestAnimationFrame(frame);
  }

  function setLang(next: Lang) {
    lang = next;
    texts();
  }

  function setMuted(on: boolean) {
    muted = on;
    store.set(MUTE_KEY, on ? '1' : '0');
    sound.setMuted(on);
    texts();
  }

  /** The link worth sending: the game itself when it is on the web, the project otherwise. */
  function shareUrl(): string {
    try {
      const { protocol, hostname, origin, pathname } = win.location;
      const local = /^(localhost$|127\.|0\.0\.0\.0$|\[?::1\]?$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname) || hostname.endsWith('.local');
      if ((protocol === 'https:' || protocol === 'http:') && hostname && !local) return origin + pathname;
    } catch {
      // fall through
    }
    return PROJECT_URL;
  }

  async function share() {
    if (!ended) return;
    const text = say(lang, 'shareText', { score: fmt(ended.result.score) });
    const url = shareUrl();
    const nav = win.navigator;
    if (typeof nav.share === 'function') {
      try {
        await nav.share({ text, url });
      } catch {
        // The person closed the share sheet: nothing to say.
      }
      return;
    }
    try {
      await nav.clipboard.writeText(`${text} ${url}`);
      els.share.textContent = say(lang, 'copied');
      win.setTimeout(() => (els.share.textContent = say(lang, 'share')), 1600);
    } catch {
      // No clipboard either: the button does nothing.
    }
  }

  const guarded = () => !!ended && clock - ended.at < END_GUARD;

  win.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const cmd = keyCommand(e.code);
    if (!cmd) return;
    sound.unlock();
    view.keys = true;
    const now = screen();
    const tag = (e.target as HTMLElement | null)?.tagName;
    const onControl = tag === 'BUTTON' || tag === 'A';
    const confirm = cmd === 'go' || (typeof cmd === 'object' && cmd.press === 'maestro' && e.code === 'Space');
    if (now === 'play') {
      if (cmd === 'pause') pause(true);
      else if (cmd === 'mute') setMuted(!muted);
      else if (typeof cmd === 'object') act(cmd.press);
      e.preventDefault();
      return;
    }
    if (cmd === 'mute') return setMuted(!muted);
    // Enter or space on a button already presses it: leave that to the browser.
    if (onControl && confirm) return;
    if (now === 'paused' && (cmd === 'pause' || confirm)) {
      pause(false);
      e.preventDefault();
    } else if ((now === 'title' || now === 'end') && confirm && !guarded()) {
      begin();
      e.preventDefault();
    }
  });

  canvas.addEventListener('pointerdown', (e: PointerEvent) => {
    sound.unlock();
    const box = canvas.getBoundingClientRect();
    // The layout may be larger than the page when the page is tiny: scale the touch the same way.
    const x = ((e.clientX - box.left) / (box.width || l.w)) * l.w;
    const y = ((e.clientY - box.top) / (box.height || l.h)) * l.h;
    const action = hit(l, x, y);
    if (action !== null) act(action);
    e.preventDefault();
  });
  canvas.addEventListener('contextmenu', (e: Event) => e.preventDefault());

  els.play.addEventListener('click', begin);
  els.again.addEventListener('click', () => {
    if (!guarded()) begin();
  });
  els.restart.addEventListener('click', begin);
  els.resume.addEventListener('click', () => pause(false));
  els.pause.addEventListener('click', () => {
    pause(!game.paused);
    if (!game.paused) canvas.focus();
  });
  els.mute.addEventListener('click', () => {
    sound.unlock();
    setMuted(!muted);
    if (screen() === 'play') canvas.focus();
  });
  els.lang.addEventListener('click', () => {
    setLang(nextLang(lang));
    if (screen() === 'play') canvas.focus();
  });
  els.share.addEventListener('click', () => void share());
  els.share.hidden = !(typeof win.navigator.share === 'function' || typeof win.navigator.clipboard?.writeText === 'function');

  // A hidden tab or a window that lost the keyboard stops the game; coming back never restarts it by itself.
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) {
      pause(true);
      sound.hold(true);
    } else {
      last = 0;
      if (!game.paused) sound.hold(false);
    }
  });
  win.addEventListener('blur', () => pause(true));
  win.addEventListener('resize', resize);
  win.addEventListener('orientationchange', resize);
  // The toolbar of a phone's browser comes and goes without telling the window: watch the canvas itself.
  const Watch = (win as unknown as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
  if (Watch) new Watch(resize).observe(canvas);

  // The tab icon is drawn here, so the page needs no image file.
  try {
    const icon = doc.createElement('canvas');
    icon.width = icon.height = 64;
    const c = icon.getContext('2d');
    const link = doc.getElementById('icon');
    if (c && link) {
      c.fillStyle = '#6b4eff';
      c.beginPath();
      c.roundRect(0, 0, 64, 64, 20);
      c.fill();
      c.fillStyle = '#fff';
      for (const x of [18, 36]) {
        c.beginPath();
        c.roundRect(x, 22, 10, 20, 5);
        c.fill();
      }
      link.setAttribute('href', icon.toDataURL('image/png'));
    }
  } catch {
    // No icon, no harm.
  }

  resize();
  texts();
  sync();
  win.requestAnimationFrame(frame);
  return { state: () => game, screen };
}
