// Stand-ins for the browser, for the game's tests: a canvas that draws nothing but checks every
// call the way a real one would punish it (a NaN draws nothing, a negative radius throws, an
// alpha outside 0..1 is silently ignored), and a page with just enough of a window and a document
// for the game to start, be clicked and be watched frame by frame.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './app.mjs';

const BAD_TEXT = /NaN|undefined|Infinity|\[object|null/;

/** A 2D context. `problems` fills with what a browser would have drawn wrong or thrown on. */
export function fakeCanvas() {
  const problems = [];
  const texts = [];
  let depth = 0;
  let calls = 0;
  /** While a test watches, every call is kept with the colors and the font it was made with. */
  let ops = null;
  const bad = (what) => {
    if (problems.length < 20) problems.push(what);
  };
  const props = { globalAlpha: 1, lineWidth: 1, font: '10px sans-serif', fillStyle: '#000', strokeStyle: '#000', textAlign: 'start', textBaseline: 'alphabetic', lineCap: 'butt', lineJoin: 'miter', lineDashOffset: 0 };
  const fontSize = () => Number(/(\d+(?:\.\d+)?)px/.exec(props.font)?.[1] ?? 10);
  const numbers = (name, args) => {
    args.forEach((a, i) => {
      if (typeof a === 'number' && !Number.isFinite(a)) bad(`${name}(): argument ${i} is ${a}`);
      if (Array.isArray(a)) a.forEach((v) => (typeof v !== 'number' || !Number.isFinite(v) || v < 0) && bad(`${name}(): list holds ${v}`));
    });
  };
  const special = {
    save: () => void depth++,
    restore: () => void (depth > 0 ? depth-- : bad('restore() without save()')),
    arc: (x, y, r) => r < 0 && bad(`arc(): radius ${r}`),
    ellipse: (x, y, rx, ry) => (rx < 0 || ry < 0) && bad(`ellipse(): radii ${rx}, ${ry}`),
    roundRect: (x, y, w, h, r) => typeof r === 'number' && r < 0 && bad(`roundRect(): radius ${r}`),
    fillText: (text) => void (typeof text !== 'string' || BAD_TEXT.test(text) ? bad(`fillText(${JSON.stringify(text)})`) : texts.push(text)),
    strokeText: (text) => void ((typeof text !== 'string' || BAD_TEXT.test(text)) && bad(`strokeText(${JSON.stringify(text)})`)),
    measureText: (text) => ({ width: String(text).length * fontSize() * 0.56 }),
    createRadialGradient: () => ({ addColorStop: (at, color) => ((at < 0 || at > 1 || !Number.isFinite(at)) && bad(`addColorStop(${at})`), BAD_TEXT.test(String(color)) && bad(`gradient color ${color}`)) }),
    createLinearGradient: () => ({ addColorStop() {} }),
    getLineDash: () => [],
  };
  const ctx = new Proxy(props, {
    get(target, key) {
      if (key in target) return target[key];
      if (typeof key !== 'string') return undefined;
      return (...args) => {
        calls++;
        numbers(key, args);
        ops?.push({ op: key, args, fill: props.fillStyle, stroke: props.strokeStyle, alpha: props.globalAlpha, font: props.font });
        return special[key]?.(...args);
      };
    },
    set(target, key, value) {
      if (typeof value === 'number' && !Number.isFinite(value)) bad(`${key} = ${value}`);
      if (key === 'globalAlpha' && (value < -1e-9 || value > 1 + 1e-9)) bad(`globalAlpha = ${value}`);
      if (key === 'lineWidth' && !(value > 0)) bad(`lineWidth = ${value}`);
      if (typeof value === 'string' && BAD_TEXT.test(value)) bad(`${key} = ${JSON.stringify(value)}`);
      if (key === 'font' && !(Number(/(\d+(?:\.\d+)?)px/.exec(value)?.[1]) > 0)) bad(`font = ${JSON.stringify(value)}`);
      target[key] = value;
      return true;
    },
  });
  return {
    ctx,
    problems,
    /** Every text drawn since the last call. */
    takeTexts: () => texts.splice(0),
    depth: () => depth,
    calls: () => calls,
    /** Starts keeping every call; returns the list, which goes on filling until `unwatch()`. */
    watch: () => (ops = []),
    unwatch: () => void (ops = null),
  };
}

/** The ids and the text keys of game/index.html, so the stand-in page has what the real one has. */
export function readPage() {
  const html = readFileSync(path.join(ROOT, 'game', 'index.html'), 'utf8');
  const tags = [...html.matchAll(/<([a-z0-9]+)\b([^>]*)>/gi)].map((m) => {
    const attr = (name) => new RegExp(`\\b${name}="([^"]*)"`).exec(m[2])?.[1] ?? null;
    return { tag: m[1].toUpperCase(), id: attr('id'), k: attr('data-k'), label: attr('data-k-label'), hidden: /\bhidden\b/.test(m[2]), attrs: m[2] };
  });
  return { html, tags };
}

/**
 * A page with the game's own elements and a window around it. Nothing here moves by itself: the
 * test calls `frame(ms)` to let that much time pass and draw once.
 */
export function fakePage({ search = '', languages = ['en-US'], storage = {}, width = 360, height = 640, host = '127.0.0.1', protocol = null, audio = true, share = null, clipboard = null, brokenStorage = false, fineMouse = false, lessMotion = false, card = null } = {}) {
  const canvas = fakeCanvas();
  const { tags } = readPage();
  // `raf` holds every frame callback asked for and not yet run: a page with one loop has exactly one.
  const page = { now: 1000, raf: [], mostFrames: 0, focused: null, writes: [], timers: [], network: [], audio: { made: 0, notes: 0, suspended: 0, resumed: 0, problems: [] }, shared: [], copied: [] };
  const listen = () => {
    const map = {};
    return { map, addEventListener: (type, fn) => void (map[type] ??= []).push(fn), fire: (type, e = {}) => (map[type] ?? []).forEach((fn) => fn(e)) };
  };

  const elements = new Map();
  const make = (t) => {
    const l = listen();
    const classes = new Set();
    const attrs = { 'data-k': t.k, 'data-k-label': t.label };
    const el = {
      tagName: t.tag,
      id: t.id,
      hidden: t.hidden,
      disabled: false,
      textContent: '',
      width: 0,
      height: 0,
      clientWidth: width,
      clientHeight: height,
      classList: { toggle: (name, on) => void (on ? classes.add(name) : classes.delete(name)), contains: (name) => classes.has(name) },
      getAttribute: (name) => attrs[name] ?? null,
      setAttribute: (name, value) => void (attrs[name] = String(value)),
      addEventListener: l.addEventListener,
      fire: l.fire,
      focus: () => void (page.focused = t.id),
      /** A click the way a browser gives it: a disabled button does not get one. */
      click: () => void (!el.disabled && !el.hidden && l.fire('click', {})),
      /** A finger or a mouse: the press comes first, the click a moment later. */
      tap: ({ click = true } = {}) => {
        if (el.disabled || el.hidden) return;
        l.fire('pointerdown', { button: 0, preventDefault() {} });
        if (click) l.fire('click', { detail: 1 });
      },
      getContext: () => canvas.ctx,
      // The start card sits where the test says; everything else fills the page.
      getBoundingClientRect: () => (t.id === 'title-card' && card ? { left: card.x, top: card.y, width: card.w, height: card.h } : { left: 0, top: 0, width, height }),
      toDataURL: () => 'data:image/png;base64,AAAA',
    };
    return el;
  };
  const all = tags.filter((t) => t.id || t.k || t.label).map((t) => ({ t, el: make(t) }));
  for (const { t, el } of all) if (t.id) elements.set(t.id, el);

  const docEvents = listen();
  const doc = {
    hidden: false,
    title: '',
    documentElement: { lang: '' },
    getElementById: (id) => elements.get(id) ?? null,
    querySelectorAll: (sel) => all.filter(({ t }) => (sel === '[data-k]' ? t.k : sel === '[data-k-label]' ? t.label : false)).map(({ el }) => el),
    createElement: (tag) => make({ tag: tag.toUpperCase(), id: null, k: null, label: null, hidden: false }),
    addEventListener: docEvents.addEventListener,
  };

  // Sound: counts what is made and checks the numbers a real AudioContext would throw on.
  const param = (name) => ({
    value: 1,
    setValueAtTime: (v, at) => void ((!Number.isFinite(v) || !(at >= 0)) && page.audio.problems.push(`${name}.setValueAtTime(${v}, ${at})`)),
    exponentialRampToValueAtTime: (v, at) => void ((!(v > 0) || !Number.isFinite(v) || !(at >= 0)) && page.audio.problems.push(`${name}.exponentialRamp(${v}, ${at})`)),
    setTargetAtTime: (v, at) => void ((!Number.isFinite(v) || !(at >= 0)) && page.audio.problems.push(`${name}.setTargetAtTime(${v}, ${at})`)),
  });
  class FakeAudio {
    constructor() {
      page.audio.made++;
      this.state = 'running';
      this.destination = {};
    }
    get currentTime() {
      return page.now / 1000;
    }
    createGain() {
      return { gain: param('gain'), connect() {} };
    }
    createOscillator() {
      page.audio.notes++;
      return { type: 'sine', frequency: param('frequency'), connect() {}, start: (at) => void (!(at >= 0) && page.audio.problems.push(`start(${at})`)), stop: (at) => void (!(at >= 0) && page.audio.problems.push(`stop(${at})`)) };
    }
    async suspend() {
      page.audio.suspended++;
      this.state = 'suspended';
    }
    async resume() {
      page.audio.resumed++;
      this.state = 'running';
    }
  }

  const winEvents = listen();
  const store = { ...storage };
  /** Anything that would leave the page is recorded and refused. */
  const refuse = (name) =>
    function refused() {
      page.network.push(name);
      throw new Error(`the game tried to use ${name}`);
    };
  const navigator = { languages, language: languages[0], sendBeacon: refuse('sendBeacon') };
  if (share) navigator.share = async (data) => void page.shared.push(data);
  if (clipboard) navigator.clipboard = { writeText: async (text) => void page.copied.push(text) };
  let intervals = 0;
  // What the device says about itself; `page.media()` changes an answer and tells who listens.
  const media = new Map();
  const ask = (query) => {
    if (!media.has(query)) {
      const l = listen();
      const matches = (fineMouse && query.includes('pointer: fine')) || (lessMotion && query.includes('prefers-reduced-motion'));
      media.set(query, { matches, media: query, addEventListener: l.addEventListener, fire: l.fire });
    }
    return media.get(query);
  };
  const win = {
    innerWidth: width,
    innerHeight: height,
    devicePixelRatio: 2,
    navigator,
    location: { search, protocol: protocol ?? (host === '127.0.0.1' ? 'http:' : 'https:'), hostname: host, origin: `${protocol ?? (host === '127.0.0.1' ? 'http:' : 'https:')}//${host}`, pathname: '/play/index.html' },
    performance: { now: () => page.now },
    localStorage: {
      getItem: (key) => {
        if (brokenStorage) throw new Error('storage is blocked');
        return Object.hasOwn(store, key) ? store[key] : null;
      },
      setItem: (key, value) => {
        if (brokenStorage) throw new Error('storage is blocked');
        page.writes.push([key, value]);
        store[key] = String(value);
      },
    },
    matchMedia: ask,
    addEventListener: winEvents.addEventListener,
    requestAnimationFrame: (fn) => (page.raf.push(fn), (page.mostFrames = Math.max(page.mostFrames, page.raf.length)), page.raf.length),
    setTimeout: (fn, ms) => page.timers.push({ fn, at: page.now + ms }),
    setInterval: (fn, ms) => (page.timers.push({ fn, at: page.now + ms, every: ms, id: ++intervals }), intervals),
    clearInterval: (id) => void (page.timers = page.timers.filter((t) => t.id !== id)),
    AudioContext: audio ? FakeAudio : undefined,
    fetch: refuse('fetch'),
    XMLHttpRequest: refuse('XMLHttpRequest'),
    WebSocket: refuse('WebSocket'),
    EventSource: refuse('EventSource'),
    open: refuse('window.open'),
  };

  return Object.assign(page, {
    win,
    doc,
    canvas,
    store,
    el: (id) => elements.get(id),
    texts: () => Object.fromEntries(all.filter(({ t }) => t.k).map(({ t, el }) => [t.k, el.textContent])),
    labels: () => Object.fromEntries(all.filter(({ t }) => t.label).map(({ t, el }) => [t.label, el.getAttribute('aria-label')])),
    /** Lets `ms` pass, runs the timers that came due and draws one frame. */
    frame(ms = 1000 / 60) {
      page.now += ms;
      for (const t of [...page.timers]) {
        if (t.at > page.now) continue;
        if (t.every) t.at += t.every;
        else page.timers.splice(page.timers.indexOf(t), 1);
        t.fn();
      }
      for (const fn of page.raf.splice(0)) fn(page.now);
    },
    /** The device changes an answer (less motion turned on or off) while the page is open. */
    media(part, matches) {
      for (const [query, m] of media) {
        if (!query.includes(part)) continue;
        m.matches = matches;
        m.fire('change', { matches });
      }
    },
    /** Sound loops still running. */
    loops: () => page.timers.filter((t) => t.every).length,
    frames(n, ms) {
      for (let i = 0; i < n; i++) page.frame(ms);
    },
    key(code, extra = {}) {
      let stopped = false;
      winEvents.fire('keydown', { code, target: { tagName: 'CANVAS' }, preventDefault: () => (stopped = true), ...extra });
      return stopped;
    },
    touch(x, y) {
      elements.get('field').fire('pointerdown', { clientX: x, clientY: y, preventDefault() {} });
    },
    /** A key pressed while a button of the page has the keyboard. Returns true when the page took the key for itself. */
    keyOn(id, code) {
      let stopped = false;
      winEvents.fire('keydown', { code, target: elements.get(id), preventDefault: () => (stopped = true) });
      return stopped;
    },
    blur: () => winEvents.fire('blur'),
    resize(w, h) {
      width = win.innerWidth = w;
      height = win.innerHeight = h;
      for (const { el } of all) Object.assign(el, { clientWidth: w, clientHeight: h });
      winEvents.fire('resize');
    },
    hide(on) {
      doc.hidden = on;
      docEvents.fire('visibilitychange');
    },
  });
}
