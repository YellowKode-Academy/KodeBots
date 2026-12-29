// The game on the screen (game/fx.ts, game/render.ts, game/app.ts), without a browser. A canvas
// that checks and records every call stands in for the real one, and a page with the game's own
// elements is clicked, typed on and watched frame by frame (tests/helpers/game-screen.mjs).
//
// Nothing here depends on how hard the game is: the scenes that are drawn are built by hand
// (`scene`, `TOUR`), so the speed of a day or the size of a deadline can change without one of
// these tests noticing. What this cannot tell is whether the picture is pretty; it can tell that
// it never breaks, and that the things a player reads (the shape of a job, the ring on the next
// one, the marks of the pile) are really drawn.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { ROOT, startApp } from '../helpers/app.mjs';
import { dice } from '../helpers/game-players.mjs';
import { fakeCanvas, fakePage, readPage } from '../helpers/game-screen.mjs';

let app;
let G;
let L;
let FX;
let R;
let A;
let T;
before(async () => {
  app = await startApp();
  G = await app.load('/game/logic.ts');
  L = await app.load('/game/layout.ts');
  FX = await app.load('/game/fx.ts');
  R = await app.load('/game/render.ts');
  A = await app.load('/game/app.ts');
  T = await app.load('/game/texts.ts');
});
after(() => app.close());

const DT = 1 / 60;
const finite = (list) => list.every((o) => Object.values(o).every((v) => typeof v !== 'number' || Number.isFinite(v)));
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const px = (font) => Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 0);

/** A piece of work put on the track by hand. */
const piece = (id, type, cells, pos, done = 0) => ({ id, type, cells, done, pos, speed: 0.1 });
/** A game in the state a test wants: Monday, playing, nothing on the track unless it says so. */
function scene(over = {}) {
  const s = G.createGame(1);
  G.start(s);
  Object.assign(s, { phase: 'play', phaseTime: 5, time: 7, plan: [], next: 0, pieces: [], events: [] }, over);
  return s;
}
/** A view whose bots blink at the same moments every time, so two pictures can be compared. */
function steadyView(lang = 'en') {
  const real = Math.random;
  Math.random = dice(42);
  try {
    return R.createView(lang);
  } finally {
    Math.random = real;
  }
}

/** One of everything the rules can say happened, made up: the drawing must cope with each. */
const EVENTS = [
  { type: 'day', day: 2 },
  { type: 'spawn', id: 1, piece: 'task' },
  { type: 'spawn', id: 2, piece: 'deadline' },
  { type: 'hit', id: 1, piece: 'task', kind: 0, pos: 0.4, points: 10, combo: 1, mult: 1, by: 'player', finished: true, order: 0 },
  { type: 'hit', id: 2, piece: 'sheet', kind: 1, pos: 0.7, points: 60, combo: 9, mult: 2, by: 'player', finished: true, order: 0 },
  { type: 'hit', id: 3, piece: 'deadline', kind: 2, pos: 0.9, points: 550, combo: 41, mult: 5, by: 'maestro', finished: true, order: 5 },
  { type: 'wrong', kind: 1, pos: 0.5 },
  { type: 'land', piece: 'task', weight: 1, pile: 1 },
  { type: 'land', piece: 'deadline', weight: 3, pile: 5 },
  { type: 'maestro', cells: 6 },
  { type: 'notReady' },
  { type: 'charged' },
  { type: 'relief', pile: 2 },
  { type: 'dayEnd', day: 1, clean: 200, perfect: 150, relieved: 1, late: false },
  { type: 'dayEnd', day: 3, clean: 0, perfect: 0, relieved: 1, late: true },
  { type: 'over', day: 3 },
  { type: 'won' },
];

/** Every kind of picture the game can show, each with the events that lead to it. */
function tour() {
  const line = [piece(1, 'task', [0], 0.93), piece(2, 'sheet', [1, 2, 0, 1], 0.74, 1), piece(3, 'task', [2], 0.6), piece(4, 'sheet', [0, 0, 2], 0.42), piece(5, 'task', [1], 0.3), piece(6, 'deadline', [0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0], 0.12, 4), piece(7, 'task', [0], 0.004)];
  const crowd = Array.from({ length: 14 }, (_, i) => piece(20 + i, i % 5 === 0 ? 'sheet' : 'task', i % 5 === 0 ? [0, 1, 2] : [i % 3], 0.99 - i * 0.07));
  return [
    [G.createGame(1), []],
    [scene({ phase: 'intro', phaseTime: 0.2 }), [EVENTS[0]]],
    ...[0, 1, 2].map((k) => [scene({ pieces: [piece(1, 'task', [k], 0.5)], hits: k * 3 }), [EVENTS[1], EVENTS[3]]]),
    [scene({ pieces: line, plan: Array(40).fill(0), next: 7, combo: 2 }), [EVENTS[2], EVENTS[4]]],
    [scene({ pieces: line, day: 3, score: 123456, combo: 41, bestCombo: 41, pile: 5, charge: 1, hits: 60 }), [EVENTS[5], EVENTS[9], EVENTS[11]]],
    [scene({ pieces: [piece(9, 'deadline', [2, 1, 0, 2, 1], 0.97, 4)], day: 4, pile: 3, lock: 0.3, charge: 0.5, combo: 0, wrongs: 2 }), [EVENTS[6], EVENTS[7], EVENTS[10]]],
    [scene({ pieces: crowd, day: 2, pile: 6, combo: 19, charge: 1, delegated: 6 }), [EVENTS[8], EVENTS[12]]],
    [scene({ pieces: line, ready: 0.4, day: 1, pile: 2 }), []],
    [scene({ pieces: line, paused: true, day: 1, pile: 2 }), []],
    [scene({ phase: 'dayEnd', phaseTime: 0.1, day: 1, pile: 1, score: 2400 }), [EVENTS[13]]],
    [scene({ phase: 'dayEnd', phaseTime: 0.1, day: 3, pile: 4, late: true }), [EVENTS[14]]],
    [scene({ phase: 'over', day: 3, pile: 6, pieces: line.slice(2) }), [EVENTS[8], EVENTS[15]]],
    [scene({ phase: 'won', day: 4, score: 15870, combo: 77 }), [EVENTS[16]]],
  ];
}

describe('the effects', () => {
  test('minutes of everything happening at once never grows past its limits', () => {
    for (const [w, h] of [[360, 640], [640, 360], [1366, 700]]) {
      const l = L.layout(w, h);
      const fx = FX.createFx();
      const rand = dice(5);
      const most = { particles: 0, floaters: 0, beams: 0, ghosts: 0 };
      for (let i = 0; i < 60 * 200; i++) {
        // A few events on most frames, picked by the dice: far more than a game ever sends.
        for (let n = Math.floor(rand() * 4); n > 0; n--) FX.fxEvent(fx, EVENTS[Math.floor(rand() * EVENTS.length)], l, rand);
        FX.fxStep(fx, DT, l, rand);
        for (const key of Object.keys(most)) {
          most[key] = Math.max(most[key], fx[key].length);
          assert.ok(fx[key].length <= FX.FX_CAPS[key], `${key}: ${fx[key].length}`);
          assert.ok(finite(fx[key]), `${key} holds a number that is not a number`);
        }
        for (const key of ['shake', 'flash', 'glow', 'comboPop', 'mouth', 'ouch', 'relief', 'bubble']) assert.ok(fx[key] >= 0 && fx[key] <= 1.5, `${key} = ${fx[key]}`);
      }
      assert.ok(most.particles > 20 && most.floaters > 1 && most.beams > 0 && most.ghosts > 0, JSON.stringify(most));
      // Left alone, the confetti and the paper fall for a few seconds and then the lists empty out.
      fx.happy.fill(0);
      for (let i = 0; i < 60 * 12; i++) FX.fxStep(fx, DT, l, rand);
      assert.deepEqual([fx.particles.length, fx.floaters.length, fx.beams.length, fx.ghosts.length, fx.banner], [0, 0, 0, 0, null]);
    }
  });

  test('a flood of events is trimmed, not kept', () => {
    const l = L.layout(360, 640);
    const fx = FX.createFx();
    for (let i = 0; i < 5000; i++) {
      FX.fxEvent(fx, { type: 'hit', id: i, piece: 'deadline', kind: i % 3, pos: 0.5, points: 10, combo: i, mult: 5, by: 'maestro', finished: true, order: i % 6 }, l);
      FX.fxEvent(fx, { type: 'land', piece: 'deadline', weight: 3, pile: 3 }, l);
      FX.fxEvent(fx, { type: 'charged' }, l);
    }
    for (const key of Object.keys(FX.FX_CAPS)) assert.ok(fx[key].length <= FX.FX_CAPS[key], key);
  });

  test('time that is not a time does not move the effects', () => {
    const l = L.layout(360, 640);
    const fx = FX.createFx();
    FX.fxEvent(fx, { type: 'land', piece: 'task', weight: 1, pile: 1 }, l);
    const before = JSON.stringify(fx);
    for (const dt of [0, -1, NaN, Infinity, undefined]) FX.fxStep(fx, dt, l);
    assert.equal(JSON.stringify(fx), before);
  });

  test('each bot stands inside its own button', () => {
    for (const [w, h] of [[360, 640], [320, 568], [640, 360], [1366, 700], [2560, 1440]]) {
      const l = L.layout(w, h);
      l.pads.forEach((r, i) => {
        const spot = FX.botSpot(l, i);
        assert.ok(spot.x - l.botR * 1.15 >= r.x && spot.x + l.botR * 1.15 <= r.x + r.w, `${w}x${h}: bot ${i} sideways`);
        assert.ok(spot.y - l.botR * 2.4 >= r.y - 1 && spot.y + 12 <= r.y + r.h, `${w}x${h}: bot ${i}, crown to feet, with room for its name`);
      });
    }
  });

  test('a day that missed its deadline gets a plain banner and no burst of joy', () => {
    const l = L.layout(360, 640);
    const fine = FX.createFx();
    FX.fxEvent(fine, EVENTS[13], l);
    assert.deepEqual([fine.banner.kind, fine.banner.late, fine.banner.bonus, fine.banner.perfect], ['dayEnd', false, 350, true]);
    assert.ok(fine.particles.length > 0);
    const late = FX.createFx();
    FX.fxEvent(late, EVENTS[14], l);
    assert.deepEqual([late.banner.kind, late.banner.late, late.banner.bonus, late.particles.length], ['dayEnd', true, 0, 0]);
  });

  test('for someone who asked for less motion nothing shakes, flashes, glows, rains or crawls', () => {
    const l = L.layout(360, 640);
    const fx = FX.createFx();
    fx.calm = true;
    for (const e of EVENTS) {
      FX.fxEvent(fx, e, l);
      assert.deepEqual([fx.shake, fx.flash, fx.glow, fx.confetti, fx.paperRain], [0, 0, 0, 0, 0], e.type);
      FX.fxStep(fx, DT, l);
    }
    for (let i = 0; i < 600; i++) FX.fxStep(fx, DT, l);
    assert.equal(fx.t, 0, 'the clock of the pulsing ring and of the crawling track marks stands still');
    assert.equal(fx.particles.length, 0, 'and nothing keeps falling');
    // The same events move a screen that did not ask.
    const lively = FX.createFx();
    FX.fxEvent(lively, EVENTS[8], l);
    FX.fxEvent(lively, EVENTS[16], l);
    FX.fxStep(lively, DT, l);
    assert.ok(lively.shake > 0 && lively.flash > 0 && lively.confetti > 0 && lively.t > 0);
  });
});

describe('the drawing', () => {
  const SCREENS = [[360, 640], [320, 568], [390, 844], [640, 360], [844, 390], [768, 1024], [1366, 700], [1920, 1080], [2560, 1440], [2560, 500], [240, 240]];

  for (const [w, h] of SCREENS) {
    test(`${w}x${h}: every kind of picture is drawn without one bad call`, () => {
      const c = fakeCanvas();
      const l = L.layout(w, h);
      const view = R.createView('en');
      view.keys = w > 1000;
      view.cover = { x: l.w * 0.1, y: l.top, w: l.w * 0.8, h: l.h * 0.3 };
      let scenes = 0;
      for (const calm of [false, true]) {
        for (const [s, events] of tour()) {
          const fx = FX.createFx();
          fx.calm = calm;
          for (const e of events) FX.fxEvent(fx, e, l);
          // The very frame it happens on, then the fades and the falls, then long after.
          for (let i = 0; i < 48; i++) {
            view.lang = T.LANGS[(scenes + i) % 3];
            R.draw(c.ctx, s, l, fx, view, DT);
            assert.equal(c.depth(), 0, 'every save() has its restore()');
            assert.deepEqual(c.problems, [], `scene ${scenes}, frame ${i}`);
            FX.fxStep(fx, i < 30 ? DT : 0.1, l);
          }
          scenes++;
        }
      }
      assert.ok(scenes >= 30 && c.calls() > 100000);
    });
  }

  test('the three kinds of work are three shapes: a circle, a hexagon and a rounded square', () => {
    for (const [w, h] of [[360, 640], [640, 360], [1366, 700]]) {
      const l = L.layout(w, h);
      const r = l.unit * 0.38;
      const at = L.trackPoint(l, 0.5);
      const shapes = [0, 1, 2].map((kind) => {
        const c = fakeCanvas();
        const ops = c.watch();
        // Second in the line, so the ring of the next job is not part of the picture.
        R.draw(c.ctx, scene({ pieces: [piece(1, 'task', [(kind + 1) % 3], 0.95), piece(2, 'task', [kind], 0.5)], hits: 9 }), l, FX.createFx(), steadyView(), DT);
        const around = (o, k) => near(o.args[0] + (k ? o.args[2] / 2 : 0), at.x, r * 0.2) && near(o.args[1] + (k ? o.args[3] / 2 : 0), at.y, r * 0.25);
        return {
          circle: ops.some((o) => o.op === 'arc' && around(o, 0) && near(o.args[2], r, r * 0.05)),
          hexagon: ops.filter((o) => (o.op === 'moveTo' || o.op === 'lineTo') && near(Math.hypot(o.args[0] - at.x, o.args[1] - at.y), r * 1.1, r * 0.1)).length >= 6,
          square: ops.some((o) => o.op === 'roundRect' && around(o, 1) && near(o.args[2], r * 1.8, r * 0.05) && near(o.args[3], r * 1.8, r * 0.05)),
          color: ops.some((o) => o.op === 'fill' && o.fill === FX.BOT_COLORS[kind]),
        };
      });
      assert.deepEqual(shapes, [
        { circle: true, hexagon: false, square: false, color: true },
        { circle: false, hexagon: true, square: false, color: true },
        { circle: false, hexagon: false, square: true, color: true },
      ], `${w}x${h}`);
    }
  });

  test('the job to answer next wears a ring, and no other job does', () => {
    const l = L.layout(360, 640);
    const r = l.unit * 0.38;
    const rings = (s, pos) => {
      const c = fakeCanvas();
      const ops = c.watch();
      R.draw(c.ctx, s, l, FX.createFx(), steadyView(), DT);
      const at = L.trackPoint(l, pos);
      return ops.filter((o) => o.op === 'arc' && near(o.args[0], at.x, r * 0.2) && near(o.args[1], at.y, r * 0.2) && o.args[2] > r * 1.25 && o.args[2] < r * 1.6).length;
    };
    const two = scene({ pieces: [piece(1, 'task', [2], 0.8), piece(2, 'task', [2], 0.4)], hits: 9 });
    assert.ok(rings(two, 0.8) >= 1, 'the front job');
    assert.equal(rings(two, 0.4), 0, 'the one behind it');
    // Inside a spreadsheet and around the deadline the ring is on the first job not yet answered.
    const sheet = scene({ pieces: [piece(1, 'sheet', [0, 1, 2], 0.5, 1)], hits: 9 });
    const c = fakeCanvas();
    const ops = c.watch();
    R.draw(c.ctx, sheet, l, FX.createFx(), steadyView(), DT);
    const mid = L.trackPoint(l, 0.5);
    const next = l.unit * 0.3;
    const ringed = ops.filter((o) => o.op === 'arc' && o.args[2] > next * 1.25 && o.args[2] < next * 1.6 && near(o.args[1], mid.y, 2));
    assert.ok(ringed.length >= 1 && ringed.every((o) => near(o.args[0], mid.x, 2)), 'the middle job of three, the first one being done');
  });

  test('the pile is said plainly: six marks under the desk, one lit for each piece that landed', () => {
    for (const [w, h] of [[360, 640], [640, 360]]) {
      const l = L.layout(w, h);
      const desk = L.trackPoint(l, 1);
      for (let pile = 0; pile <= G.RULES.pileMax; pile++) {
        const c = fakeCanvas();
        const ops = c.watch();
        R.draw(c.ctx, scene({ pile }), l, FX.createFx(), steadyView(), DT);
        const marks = ops.filter((o) => o.op === 'roundRect' && near(o.args[1], desk.y + l.unit * 1.02, 0.01) && near(o.args[2], l.unit * 0.3, 0.01) && near(o.args[3], l.unit * 0.13, 0.01));
        assert.equal(marks.length, G.RULES.pileMax, `${w}x${h}: six marks`);
        assert.equal(marks.filter((o) => !o.fill.startsWith('rgba')).length, pile, `${w}x${h}: ${pile} lit`);
        assert.equal(new Set(marks.map((o) => o.args[0])).size, G.RULES.pileMax, 'side by side');
      }
    }
  });

  test('a paused game shows nothing of the line: the picture is the same whatever is on the track', () => {
    const l = L.layout(390, 844);
    const picture = (s) => {
      const c = fakeCanvas();
      const ops = c.watch();
      R.draw(c.ctx, s, l, FX.createFx(), steadyView(), 0);
      assert.deepEqual(c.problems, []);
      return JSON.stringify(ops);
    };
    // The first calls of Monday, when the game also lights the right bot and ties the job to it.
    const one = { pieces: [piece(1, 'task', [0], 0.7), piece(2, 'sheet', [1, 2, 0], 0.4)], plan: Array(9).fill(0), next: 2 };
    const other = { pieces: [piece(1, 'deadline', [2, 1, 2, 0, 1], 0.2, 2)], plan: Array(9).fill(0), next: 2 };
    assert.notEqual(picture(scene(one)), picture(scene(other)), 'running, the two games look different');
    assert.equal(picture(scene({ ...one, paused: true })), picture(scene({ ...other, paused: true })), 'paused, nobody can tell them apart');
    assert.equal(picture(scene({ ...one, paused: true })), picture(scene({ pieces: [], plan: Array(9).fill(0), next: 2, paused: true })), 'not even from an empty track');
    assert.equal(G.hidden(scene({ paused: true })), true);
  });

  test('back from a pause the work shows again and a sign says the calls do not count yet', () => {
    for (const lang of T.LANGS) {
      const l = L.layout(360, 640);
      const c = fakeCanvas();
      const ops = c.watch();
      const s = scene({ pieces: [piece(1, 'task', [0], 0.5)], hits: 9, ready: 0.4 });
      R.draw(c.ctx, s, l, FX.createFx(), steadyView(lang), DT);
      assert.ok(c.takeTexts().includes(T.say(lang, 'ready')), lang);
      const at = L.trackPoint(l, 0.5);
      assert.ok(ops.some((o) => o.op === 'arc' && near(o.args[0], at.x, 3) && near(o.args[1], at.y, 3) && near(o.args[2], l.unit * 0.38, 1)), 'the job is in sight again');
      s.ready = 0;
      R.draw(c.ctx, s, l, FX.createFx(), steadyView(lang), DT);
      assert.ok(!c.takeTexts().includes(T.say(lang, 'ready')));
    }
  });

  test('what is written on the canvas is in the language chosen, and never smaller than a person reads', () => {
    for (const lang of T.LANGS) {
      for (const [w, h] of [[360, 640], [320, 568], [640, 360], [1366, 700], [1920, 1080]]) {
        const c = fakeCanvas();
        const ops = c.watch();
        const l = L.layout(w, h);
        const view = R.createView(lang);
        view.keys = true;
        const all = [];
        for (const [s, events] of tour()) {
          const fx = FX.createFx();
          for (const e of events) FX.fxEvent(fx, e, l);
          FX.fxStep(fx, 0.3, l);
          R.draw(c.ctx, s, l, fx, view, DT);
          all.push(...c.takeTexts());
        }
        for (const key of ['score', 'kind0', 'kind1', 'kind2', 'maestro', 'day2', 'short0', 'short4', 'handed', 'ready', 'deadline']) {
          const want = key === 'score' ? T.say(lang, key).toUpperCase() : T.say(lang, key);
          assert.ok(all.includes(want), `${lang} ${w}x${h}: "${want}"`);
        }
        assert.ok(all.includes(T.say(lang, 'delivered', { day: T.say(lang, 'day1') })) && all.includes(T.say(lang, 'missed', { day: T.say(lang, 'day3') })));
        assert.ok(all.includes('123.456') || all.includes('123,456'), 'the score, with the thousands of the language');
        assert.ok(!all.some((t) => /[`{}]/.test(t)), `${lang}: plain words only, no code and no empty slot`);
        // (The little "z" of a sleeping bot is part of the office's own drawing of the bots, not a text to read.)
        const small = ops.filter((o) => o.op === 'fillText' && o.args[0] !== 'z' && px(o.font) < 10.9);
        assert.deepEqual(small.map((o) => `${o.args[0]} at ${px(o.font)}px`), [], `${lang} ${w}x${h}`);
      }
    }
  });

  test('a day that missed its deadline is not called delivered and shows no bonus', () => {
    const l = L.layout(360, 640);
    const c = fakeCanvas();
    const fx = FX.createFx();
    FX.fxEvent(fx, EVENTS[14], l);
    FX.fxStep(fx, 0.3, l);
    R.draw(c.ctx, scene({ phase: 'dayEnd', day: 3, late: true }), l, fx, R.createView('en'), DT);
    const texts = c.takeTexts();
    assert.ok(texts.includes('Thursday: deadline missed'));
    assert.ok(!texts.some((t) => /delivered|^\+/.test(t)), JSON.stringify(texts));
  });

  test('on a large screen the score is written larger', () => {
    const size = (w, h) => {
      const c = fakeCanvas();
      const ops = c.watch();
      R.draw(c.ctx, scene({ score: 4200 }), L.layout(w, h), FX.createFx(), R.createView('en'), DT);
      return ['SCORE', '4,200', 'W'].map((text) => px(ops.find((o) => o.op === 'fillText' && o.args[0] === text).font));
    };
    const phone = size(360, 640);
    const monitor = size(1920, 1080);
    assert.ok(phone[0] >= 12 && phone[1] >= 26 && phone[2] >= 11, String(phone));
    phone.forEach((v, i) => assert.ok(monitor[i] >= v * 1.5, `${monitor[i]} against ${v}`));
    assert.ok(size(640, 360).every((v, i) => v === phone[i]), 'a phone lying down reads like a phone upright');
  });

  test('the small writing reads against what is behind it (4.5 to 1 or better)', () => {
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const lum = (c) => {
      const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a, b) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const over = (top, alpha, under) => top.map((v, i) => v * alpha + under[i] * (1 - alpha));
    const wall = rgb(R.WALL);
    const white = [255, 255, 255];
    // On the canvas: the word "score", the numbers that fly, the bonus of a day.
    for (const name of ['ink', 'muted', 'violet', 'gold', 'green', 'badge']) assert.ok(ratio(rgb(R.TEXT[name]), wall) >= 4.5, `${name} on the wall: ${ratio(rgb(R.TEXT[name]), wall).toFixed(2)}`);
    // The letter of a day still to come, on its square (a tenth of ink over the wall).
    assert.ok(ratio(rgb(R.TEXT.muted), over(rgb(R.TEXT.ink), 0.1, wall)) >= 4.5);
    // White letters: a day done, today, the multiplier, the count on the inbox.
    for (const name of ['green', 'violet', 'badge']) assert.ok(ratio(white, rgb(R.TEXT[name])) >= 4.5, `white on ${name}: ${ratio(white, rgb(R.TEXT[name])).toFixed(2)}`);
    assert.equal(FX.VIOLET_TEXT, R.TEXT.violet);
    // On the cards of the page.
    const css = readFileSync(path.join(ROOT, 'game', 'style.css'), 'utf8');
    const color = (name) => rgb(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`).exec(css)[1]);
    const record = rgb(/\.stats \.record\s*\{\s*color:\s*(#[0-9a-f]{6})/.exec(css)[1]);
    for (const [what, a, b] of [['muted on the card', color('muted'), color('card')], ['muted on the wall', color('muted'), color('paper')], ['the link', color('accent'), color('card')], ['the main button', white, color('accent')], ['a new best score', record, color('card')], ['ink', color('ink'), color('card')]]) {
      assert.ok(ratio(a, b) >= 4.5, `${what}: ${ratio(a, b).toFixed(2)}`);
    }
    assert.deepEqual(color('paper'), wall, 'the page and the picture have the same wall');
  });

  test('the example jobs of the start screen are drawn clear of the start card', () => {
    for (const [w, h] of [[320, 568], [360, 640], [390, 844]]) {
      const l = L.layout(w, h);
      const cover = { x: 14, y: 58, w: w - 28, h: h * 0.36 };
      const c = fakeCanvas();
      const ops = c.watch();
      const view = steadyView();
      view.cover = cover;
      R.draw(c.ctx, G.createGame(1), l, FX.createFx(), view, DT);
      const spots = L.exampleSpots(l, cover);
      assert.equal(spots.length, 3);
      spots.forEach((p, k) => {
        assert.ok(p.y - p.r >= cover.y + cover.h, `${w}x${h}: example ${k} is below the card`);
        assert.ok(ops.some((o) => o.op === 'quadraticCurveTo' ) && ops.some((o) => (o.op === 'arc' || o.op === 'roundRect' || o.op === 'moveTo') && near(o.args[1] + (o.op === 'roundRect' ? o.args[3] / 2 : 0), p.y, p.r * 1.3)), `${w}x${h}: example ${k} is drawn there`);
      });
    }
  });

  test('the week is not drawn half-hidden under the start card, and is drawn wherever the card leaves it free', () => {
    const letters = (w, h, cover, started) => {
      const c = fakeCanvas();
      const ops = c.watch();
      const view = steadyView();
      view.cover = cover;
      const s = G.createGame(1);
      if (started) G.start(s);
      R.draw(c.ctx, s, L.layout(w, h), FX.createFx(), view, DT);
      const week = [0, 1, 2, 3, 4].map((i) => T.say(view.lang, `short${i}`));
      return ops.filter((o) => o.op === 'fillText' && week.includes(o.args[0])).length;
    };
    // A phone: the card starts right under the score, over the week.
    assert.equal(letters(390, 844, { x: 14, y: 58, w: 362, h: 220 }, false), 0);
    assert.equal(letters(320, 568, { x: 14, y: 58, w: 292, h: 230 }, false), 0);
    // A monitor: the card is in the middle, far from the week in the corner.
    assert.equal(letters(1366, 700, { x: 463, y: 58, w: 440, h: 230 }, false), 5);
    // No card, or a game that has begun: the week is always there.
    assert.equal(letters(390, 844, null, false), 5);
    assert.equal(letters(390, 844, { x: 14, y: 58, w: 362, h: 220 }, true), 5);
  });

  test('a browser that cannot draw rounded rectangles yet is taught to', () => {
    const calls = [];
    const proto = { moveTo: (...a) => calls.push(['moveTo', ...a]), arcTo: (...a) => calls.push(['arcTo', ...a]), closePath: () => calls.push(['closePath']) };
    const c = Object.create(proto);
    R.ensureRoundRect(c);
    c.roundRect(10, 20, 100, 50, 8);
    assert.deepEqual(calls, [['moveTo', 18, 20], ['arcTo', 110, 20, 110, 70, 8], ['arcTo', 110, 70, 10, 70, 8], ['arcTo', 10, 70, 10, 20, 8], ['arcTo', 10, 20, 110, 20, 8], ['closePath']]);
    // A radius larger than the box is cut to fit, the way the real one does.
    calls.length = 0;
    c.roundRect(0, 0, 10, 10, 50);
    assert.deepEqual(calls.filter((x) => x[0] === 'arcTo').map((x) => x[5]), [5, 5, 5, 5]);
    // Four radii: top-left, top-right, bottom-right, bottom-left (the coffee cup of the office bots).
    calls.length = 0;
    c.roundRect(0, 0, 100, 100, [1, 2, 3, 4]);
    assert.deepEqual([calls[0], calls.filter((x) => x[0] === 'arcTo').map((x) => x[5])], [['moveTo', 1, 0], [2, 3, 4, 1]]);
    // Nonsense radii draw a plain rectangle and never throw.
    for (const r of [-5, NaN, undefined, [], [NaN, -1], 'x']) {
      calls.length = 0;
      c.roundRect(0, 0, 10, 10, r);
      assert.ok(calls.flat().every((v) => typeof v === 'string' || Number.isFinite(v)), String(r));
    }
    // A browser that has its own keeps it.
    const own = { roundRect: () => 'native' };
    R.ensureRoundRect(own);
    assert.equal(own.roundRect(), 'native');
  });

  test('the bots are the four of the office, with their colors, and only Maestro wears the crown', () => {
    const view = R.createView('en');
    assert.deepEqual(view.bots.map((b) => [b.def.name, b.def.color, b.def.shape, b.crown]), [
      ['Lupa', '#2ec4b6', 'blob', false],
      ['Byte', '#ffc93c', 'hex', false],
      ['Tinta', '#ff6f91', 'squircle', false],
      ['Maestro', '#6b4eff', 'squircle', true],
    ]);
  });
});

describe('the page', () => {
  const boot = (options) => {
    const page = fakePage(options);
    const game = A.mount(page.win, page.doc);
    assert.ok(game, 'the game started');
    return Object.assign(page, { game });
  };
  const KEYS = ['ArrowLeft', 'ArrowDown', 'ArrowRight'];
  /** Presses the right key for the job at the front, as a person looking at the screen would. */
  const answer = (page) => {
    const f = G.front(page.game.state());
    if (f) page.key(KEYS[f.kind]);
    return !!f;
  };
  /** Lets the game run until there is work on the track. */
  const untilWork = (page) => {
    for (let i = 0; i < 60 * 20 && !G.front(page.game.state()); i++) page.frame();
    assert.ok(G.front(page.game.state()), 'work arrived');
  };
  /** Nobody plays: the pile wins. Returns once the game is over (the card comes a moment later). */
  const untilOver = (page) => {
    for (let i = 0; i < 60 * 120 && page.game.state().phase !== 'over'; i++) page.frame();
    assert.equal(page.game.state().phase, 'over');
  };
  const untilCard = (page) => {
    untilOver(page);
    page.frames(Math.ceil(A.END_DELAY / (1000 / 60)) + 2);
    assert.equal(page.game.screen(), 'end');
  };
  const clean = (page) => {
    assert.deepEqual(page.canvas.problems, []);
    assert.deepEqual(page.network, [], 'nothing left the page');
    assert.deepEqual(page.audio.problems, []);
    assert.equal(page.mostFrames, 1, 'one frame loop, never two');
    assert.ok(page.loops() <= 1, 'one music loop at most');
  };

  test('the page has every element the game looks for, each one only once', () => {
    const { tags } = readPage();
    const ids = tags.map((t) => t.id).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, 'no id twice');
    for (const id of ['field', 'bar', 'lang', 'mute', 'pause', 'title', 'title-card', 'play', 'paused', 'resume', 'restart', 'end', 'end-title', 'end-score', 'end-best', 'end-combo', 'end-tip', 'again', 'share', 'link', 'icon', 'boot', 'announce']) assert.ok(ids.includes(id), id);
    assert.deepEqual(tags.filter((t) => t.tag === 'BUTTON').filter((t) => !/type="button"/.test(t.attrs)), [], 'every button says it is a button');
  });

  test('every link that leaves the page opens apart and tells the other site nothing', () => {
    const links = readPage().tags.filter((t) => t.tag === 'A');
    assert.ok(links.length >= 2);
    for (const a of links) {
      assert.match(a.attrs, /href="https:\/\/github\.com\/YellowKode-Academy\/KodeBots"/);
      assert.match(a.attrs, /target="_blank"/);
      const rel = /rel="([^"]*)"/.exec(a.attrs)?.[1].split(/\s+/) ?? [];
      assert.ok(rel.includes('noopener') && rel.includes('noreferrer'), `${a.id}: rel="${rel.join(' ')}"`);
    }
  });

  test('the cards and the result are said to a screen reader', () => {
    const { tags } = readPage();
    const tag = (id) => tags.find((t) => t.id === id).attrs;
    for (const [id, title] of [['end', 'end-title'], ['paused', 'paused-title']]) {
      assert.match(tag(id), /role="dialog"/);
      assert.match(tag(id), new RegExp(`aria-labelledby="${title}"`));
    }
    assert.match(tag('announce'), /role="status"/);
    assert.match(tag('announce'), /aria-live="polite"/);
    const page = boot();
    page.el('play').click();
    untilWork(page);
    answer(page);
    assert.equal(page.el('announce').textContent, '', 'silent during the game');
    untilCard(page);
    assert.equal(page.el('announce').textContent, 'Monday: the pile won. Score: 10.');
  });

  test('it opens on the start screen and does nothing until someone asks', () => {
    const page = boot();
    assert.equal(page.game.screen(), 'title');
    assert.deepEqual([page.el('title').hidden, page.el('paused').hidden, page.el('end').hidden, page.el('pause').hidden], [false, true, true, true]);
    assert.equal(page.el('boot').hidden, true, 'the line that says the game did not start is gone');
    assert.equal(page.el('bar').hidden, false, 'and the buttons at the top, which waited hidden, are there');
    assert.equal(page.focused, 'play');
    page.frames(600);
    assert.equal(page.game.state().phase, 'ready');
    assert.equal(page.game.state().time, 0);
    assert.deepEqual(page.writes, [], 'nothing is kept on the device before the player does something');
    assert.equal(page.audio.made, 0, 'and no sound exists before the first touch or key');
    assert.equal(page.loops(), 0);
    assert.ok(page.canvas.calls() > 1000, 'the bots are drawn, waiting');
    clean(page);
  });

  test('a page whose program never ran says so, in a line the program takes away', () => {
    const { html, tags } = readPage();
    const line = tags.find((t) => t.id === 'boot');
    assert.ok(line && !line.hidden, 'in sight until the program hides it');
    // Nothing else of the page shows without the program: no button that would do nothing.
    assert.equal(tags.find((t) => t.id === 'bar').hidden, true);
    for (const id of ['paused', 'end']) assert.equal(tags.find((t) => t.id === id).hidden, true, id);
    assert.match(html, /<p id="boot">[^<]*did not start[^<]*web address[^<]*<a /);
    const css = readFileSync(path.join(ROOT, 'game', 'style.css'), 'utf8');
    // With no JavaScript at all, the other line speaks instead: it lies over this one and hides it.
    assert.match(html, /<noscript>\s*<p class="noscript"/);
    const over = /\.noscript\s*\{[^}]*\}/.exec(css)[0];
    const under = /#boot\s*\{[^}]*\}/.exec(css)[0];
    assert.ok(Number(/z-index:\s*(\d+)/.exec(over)[1]) > Number(/z-index:\s*(\d+)/.exec(under)[1]));
    assert.match(over, /background:\s*var\(--paper\)/);
    for (const side of ['top', 'right', 'bottom', 'left']) assert.match(over, new RegExp(`\\b${side}:\\s*0`), side);
    // No style written inside the page: the page has one style sheet, and the builder trips on a second.
    assert.ok(!/<style\b/i.test(html));
    // It waits before it shows, so a page that is only loading never flashes it.
    const rule = /#boot\s*\{[^}]*\}/.exec(css)[0];
    assert.match(rule, /visibility:\s*hidden/);
    assert.match(rule, /animation:\s*late 0s 2s forwards/);
  });

  test('the texts follow the browser, the address wins over it, and anything else is English', () => {
    const lang = (options) => boot(options).doc.documentElement.lang;
    assert.equal(lang({ languages: ['pt-BR', 'en'] }), 'pt-BR');
    assert.equal(lang({ languages: ['es-AR'] }), 'es');
    assert.equal(lang({ languages: ['fr-FR', 'de'] }), 'en');
    assert.equal(lang({ languages: ['fr-FR', 'es'] }), 'es');
    assert.equal(lang({ languages: ['pt-BR'], search: '?lang=es' }), 'es');
    assert.equal(lang({ languages: ['pt-BR'], search: '?lang=en' }), 'en');
    assert.equal(lang({ languages: ['pt-BR'], search: '?lang=%3Cscript%3E' }), 'pt-BR');
    assert.equal(lang({ languages: ['en'], search: '?lang=pt-BR&lang=es' }), 'pt-BR');
    assert.equal(lang({ languages: [] }), 'en');
  });

  test('every text of the page is filled in, in the language shown, and the button and the L key change it', () => {
    const page = boot({ languages: ['en-US'] });
    for (const [lang, change] of [['en', () => page.el('lang').click()], ['es', () => page.key('KeyL')], ['pt', () => page.el('lang').tap()], ['en', () => {}]]) {
      const texts = page.texts();
      for (const [key, text] of Object.entries(texts)) assert.equal(text, T.say(lang, key), `${lang}.${key}`);
      for (const [key, text] of Object.entries(page.labels())) assert.equal(text, T.say(lang, key), `${lang}: label ${key}`);
      assert.equal(page.doc.title, T.say(lang, 'pageTitle'));
      assert.equal(page.el('lang').textContent, lang.toUpperCase());
      change();
    }
    assert.deepEqual(page.writes, [], 'the language is not kept: it follows the browser every time');
    clean(page);
  });

  test('Play starts Monday; the right keys and the right touches score', () => {
    const page = boot();
    page.el('play').click();
    assert.equal(page.game.screen(), 'play');
    assert.equal(page.audio.made, 1, 'the click is what allows sound');
    page.frame();
    assert.deepEqual([page.el('title').hidden, page.el('pause').hidden, page.focused], [true, false, 'field']);
    untilWork(page);
    const s = page.game.state();
    assert.equal(s.phase, 'play');
    assert.ok(answer(page));
    assert.equal(s.score, 10);
    page.frames(10);
    untilWork(page);
    // A touch on the bot of the job at the front.
    const l = L.layout(360, 640);
    const pad = l.pads[G.front(s).kind];
    page.touch(pad.x + pad.w / 2, pad.y + pad.h / 2);
    assert.equal(s.score, 20);
    // A touch on the track is not a call.
    page.touch(180, 300);
    assert.deepEqual([s.score, s.wrongs], [20, 0]);
    assert.ok(page.audio.notes > 2);
    clean(page);
  });

  test('on a page smaller than the game is drawn for, a touch still lands on the button under the finger', () => {
    const page = boot({ width: 240, height: 240 });
    const l = L.layout(240, 240);
    assert.ok(l.w > 240, 'the picture is laid out larger and drawn smaller');
    page.el('play').click();
    const s = page.game.state();
    // Each of the three bots in turn, the one at the far side first: a touch read without the
    // shrinking would fall on a neighbour there, even if it still found the first button.
    for (const kind of [2, 1, 0, 2]) {
      for (let i = 0; i < 400; i++) {
        untilWork(page);
        if (G.front(s).kind === kind && G.front(s).piece.type === 'task') break;
        answer(page);
      }
      assert.equal(G.front(s).kind, kind, 'a job of this kind came up');
      const pad = l.pads[kind];
      const before = [s.hits, s.wrongs];
      // Where the button is on the glass: the picture's own place, shrunk with the picture.
      page.touch(((pad.x + pad.w / 2) * 240) / l.w, ((pad.y + pad.h / 2) * 240) / l.h);
      assert.deepEqual([s.hits, s.wrongs], [before[0] + 1, before[1]], `the bot number ${kind + 1} was the one called`);
    }
    // And a touch above the buttons, where they would be on a page of the full size, calls nobody.
    untilWork(page);
    const hits = s.hits;
    page.touch(120, ((l.pads[0].y + l.pads[0].h / 2) * 240) / l.h / 2);
    assert.deepEqual([s.hits, s.wrongs], [hits, 0]);
    clean(page);
  });

  test('keys held down, keys with Ctrl and keys of no use do nothing', () => {
    const page = boot();
    page.key('Enter');
    untilWork(page);
    const s = page.game.state();
    const kind = G.front(s).kind;
    const wrong = KEYS[(kind + 1) % 3];
    assert.equal(page.key(wrong, { repeat: true }), false);
    assert.equal(page.key(wrong, { ctrlKey: true }), false);
    assert.equal(page.key(wrong, { metaKey: true }), false);
    assert.equal(page.key(wrong, { altKey: true }), false);
    assert.equal(page.key('KeyQ'), false);
    assert.deepEqual([s.wrongs, s.score], [0, 0]);
    assert.equal(page.key(wrong), true, 'a key of the game does not scroll the page');
    assert.equal(s.wrongs, 1);
  });

  test('on the start screen only Enter and space start; the bots’ keys wait', () => {
    const page = boot();
    for (const code of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'KeyP', 'Escape', 'Digit1']) page.key(code);
    assert.equal(page.game.screen(), 'title');
    // Space on a button is the browser's click: the page must not start a second game on top of it.
    page.keyOn('play', 'Space');
    assert.equal(page.game.screen(), 'title');
    page.key('Space');
    assert.equal(page.game.screen(), 'play');
  });

  test('in the middle of a game, Enter and space on a small button are left to that button', () => {
    const page = boot();
    page.el('play').click();
    untilWork(page);
    const s = page.game.state();
    s.charge = 1;
    for (const id of ['pause', 'mute', 'lang']) {
      for (const code of ['Space', 'Enter', 'NumpadEnter']) assert.equal(page.keyOn(id, code), false, `${code} on ${id} is the browser's to turn into a click`);
    }
    assert.deepEqual([s.charge, s.delegated, page.game.screen()], [1, 0, 'play'], 'Maestro was not called by a key meant for a button');
    // The same key with the game itself in focus is Maestro's.
    assert.equal(page.key('Space'), true);
    assert.equal(s.charge, 0);
    // A bot's key works wherever the keyboard is.
    page.frames(40);
    untilWork(page);
    const before = s.hits;
    assert.equal(page.keyOn('mute', KEYS[G.front(s).kind]), true);
    assert.equal(s.hits, before + 1);
  });

  test('the three small buttons answer the finger going down, once, and still answer a click alone', () => {
    const page = boot();
    page.el('play').click();
    page.frames(30);
    const mute = page.el('mute');
    mute.tap();
    assert.deepEqual(page.writes, [['kodebots.game.mute', '1']], 'a press and its click are one tap');
    mute.tap({ click: false });
    assert.equal(page.writes.length, 2, 'a press whose click never came still counts');
    page.frames(60);
    mute.click();
    assert.equal(page.writes.length, 3, 'a click with no press before it (keyboard, screen reader) counts');
    page.el('pause').tap();
    assert.equal(page.game.screen(), 'paused');
    page.frames(60);
    page.el('pause').tap();
    assert.equal(page.game.screen(), 'play');
    page.el('lang').tap();
    assert.equal(page.el('lang').textContent, 'ES');
    // A mouse press on them does not take the keyboard away from the game.
    for (const id of ['pause', 'mute', 'lang']) {
      let kept = false;
      page.el(id).fire('mousedown', { preventDefault: () => (kept = true) });
      assert.ok(kept, id);
    }
    clean(page);
  });

  test('pause freezes everything, on the button and on the key, and only the player resumes', () => {
    const page = boot();
    page.el('play').click();
    untilWork(page);
    answer(page);
    page.frames(30);
    page.key('KeyP');
    assert.equal(page.game.screen(), 'paused');
    page.frame();
    assert.deepEqual([page.el('paused').hidden, page.focused], [false, 'resume']);
    const frozen = JSON.stringify(page.game.state());
    const drawn = page.canvas.calls();
    page.frames(600);
    for (const code of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'Digit4']) page.key(code);
    page.touch(45, 600);
    assert.equal(JSON.stringify(page.game.state()), frozen, 'ten seconds later nothing has moved');
    assert.ok(page.canvas.calls() > drawn, 'the picture is still drawn');
    assert.equal(page.audio.suspended, 1, 'the sound stops with the game');
    page.el('resume').click();
    assert.equal(page.game.screen(), 'play');
    page.frames(10);
    assert.notEqual(JSON.stringify(page.game.state()), frozen);
    page.el('pause').click();
    assert.equal(page.game.screen(), 'paused');
    page.key('Escape');
    assert.equal(page.game.screen(), 'play');
    clean(page);
  });

  test('a pause is not thinking time: the work is not drawn, and coming back the calls wait a beat', () => {
    const page = boot();
    page.el('play').click();
    untilWork(page);
    for (let i = 0; i < 6; i++) {
      answer(page);
      page.frames(10);
      untilWork(page);
    }
    const s = page.game.state();
    const l = L.layout(360, 640);
    /** Jobs drawn on the track in the next frame: each one has a small shine, up and to the left of its middle. */
    const jobs = () => {
      const ops = page.canvas.watch();
      page.frame();
      page.canvas.unwatch();
      const to = L.trackPoint(l, 0.9);
      return ops.filter((o) => o.op === 'ellipse' && o.fill === 'rgba(255,255,255,0.35)' && near(o.args[0], l.track.x0, l.unit) && o.args[1] > l.track.y0 - l.unit && o.args[1] < to.y).length;
    };
    assert.ok(jobs() > 0, 'running, the front job is drawn');
    page.key('KeyP');
    assert.equal(jobs(), 0, 'paused, nothing is drawn where it is');
    const [score, hits, wrongs] = [s.score, s.hits, s.wrongs];
    page.key('KeyP');
    assert.equal(page.game.screen(), 'play');
    // Right away, and for the whole beat, a call does nothing at all: not right, not wrong.
    const kind = G.front(s).kind;
    page.key(KEYS[kind]);
    page.key(KEYS[(kind + 1) % 3]);
    page.frames(Math.floor(G.RULES.resume * 60) - 2);
    page.key(KEYS[G.front(s).kind]);
    assert.deepEqual([s.score, s.hits, s.wrongs, s.lock], [score, hits, wrongs, 0]);
    assert.ok(jobs() > 0, 'while the work is already in sight again, and moving');
    page.frames(4);
    assert.ok(answer(page));
    assert.equal(s.hits, hits + 1, 'after the beat the calls count');
    clean(page);
  });

  test('a hidden tab or a window that lost the keyboard pauses the game, and coming back does not restart it', () => {
    const page = boot();
    page.el('play').click();
    page.frames(60 * 3);
    page.hide(true);
    assert.equal(page.game.screen(), 'paused');
    const frozen = JSON.stringify(page.game.state());
    const drawn = page.canvas.calls();
    page.frames(300, 1000);
    assert.equal(page.canvas.calls(), drawn, 'a hidden tab draws nothing');
    page.hide(false);
    page.frames(300);
    assert.equal(page.game.screen(), 'paused');
    assert.equal(JSON.stringify(page.game.state()), frozen);
    page.el('resume').click();
    page.frames(5);
    page.blur();
    assert.equal(page.game.screen(), 'paused');
    // On the start screen there is nothing to pause.
    const idle = boot();
    idle.blur();
    idle.hide(true);
    idle.hide(false);
    assert.equal(idle.game.screen(), 'title');
  });

  test('a second of the clock is a second of the game, whatever the screen: 144, 60, 30 or 5 pictures a second', () => {
    for (const hz of [144, 60, 30, 10, 5]) {
      const page = boot();
      page.el('play').click();
      page.frame();
      const from = page.game.state().time;
      page.frames(hz * 6, 1000 / hz);
      assert.ok(near(page.game.state().time - from, 6, 0.01), `${hz} Hz: ${page.game.state().time - from} s of game in 6 s of clock`);
      clean(page);
    }
    // And the same game comes out: the same week, with nobody playing, ends at the same moment on any of them.
    const sameWeek = (fn) => {
      const [now, random] = [Date.now, Math.random];
      Date.now = () => 1234567;
      Math.random = () => 0.25;
      try {
        fn();
      } finally {
        Date.now = now;
        Math.random = random;
      }
    };
    const ends = [144, 60, 30, 5].map((hz) => {
      const page = boot();
      sameWeek(() => page.el('play').click());
      for (let i = 0; i < hz * 120 && page.game.state().phase !== 'over'; i++) page.frame(1000 / hz);
      return page.game.state().time;
    });
    for (const t of ends) assert.ok(near(t, ends[0], 0.21), `ended at ${ends.map((v) => v.toFixed(2)).join(', ')}`);
  });

  test('a frame that took very long does not jump the game forward', () => {
    const page = boot();
    page.el('play').click();
    page.frame();
    page.frame(60000);
    assert.ok(page.game.state().time <= 0.3, String(page.game.state().time));
    page.frames(10, 2000);
    assert.ok(page.game.state().time <= 0.3 * 11, 'a device slower than four pictures a second slows down instead');
  });

  test('one frame loop and one music loop, however many games are started', () => {
    const page = boot();
    for (let i = 0; i < 6; i++) {
      if (i % 3 === 0) page.el(i ? 'again' : 'play').click();
      else {
        page.key('KeyP');
        page.el('restart').click();
      }
      assert.equal(page.game.screen(), 'play');
      page.frames(90);
      assert.equal(page.raf.length, 1, 'one frame asked for');
      assert.equal(page.loops(), 1, 'one music loop');
      if (i % 3 === 2) {
        untilCard(page);
        page.frames(60);
      }
    }
    assert.equal(page.audio.made, 1, 'one sound context for all of them');
    clean(page);
  });

  test('the music stops when the game ends, and a new day does not start a second one', () => {
    const page = boot();
    page.el('play').click();
    page.frames(60);
    assert.equal(page.loops(), 1);
    untilOver(page);
    assert.equal(page.loops(), 0, 'no loop left running behind the end card');
    const notes = page.audio.notes;
    page.frames(60 * 10);
    assert.ok(page.audio.notes - notes <= 6, 'only the few notes of the ending are heard');
    // A week played to Tuesday: the day changed, the loop is still one.
    const week = boot();
    week.el('play').click();
    for (let i = 0; i < 60 * 120 && week.game.state().day < 1; i++) {
      week.frame();
      const s = week.game.state();
      if (i % 6 === 0 && s.phase === 'play' && s.lock <= 0) answer(week);
    }
    assert.equal(week.game.state().day, 1);
    week.frames(120);
    assert.equal(week.loops(), 1);
    clean(week);
  });

  test('the end card waits a moment, so what landed is seen, and then shows the result and keeps the best score', () => {
    const page = boot({ storage: { 'kodebots.game.best': '120' } });
    page.el('play').click();
    untilWork(page);
    answer(page);
    untilOver(page);
    assert.deepEqual([page.game.screen(), page.el('end').hidden, page.el('pause').hidden], ['ending', true, true], 'the desk is in sight, with nothing over it');
    page.frames(Math.floor(A.END_DELAY / (1000 / 60)) - 3);
    assert.equal(page.el('end').hidden, true);
    page.frames(6);
    assert.equal(page.game.screen(), 'end');
    assert.deepEqual([page.el('end').hidden, page.el('pause').hidden], [false, true]);
    assert.equal(page.el('end-title').textContent, T.say('en', 'overTitle', { day: 'Monday' }));
    assert.equal(page.el('end-score').textContent, '10');
    assert.equal(page.el('end-best').textContent, 'Best: 120');
    assert.equal(page.el('end-combo').textContent, 'Longest streak: 1');
    assert.equal(page.el('end-tip').hidden, true, 'someone who scored knows the rule');
    assert.deepEqual(page.writes, [], 'a score under the best one changes nothing on the device');
    // The end screen is in the language of the button, like the rest.
    page.el('lang').click();
    assert.equal(page.el('end-title').textContent, T.say('es', 'overTitle', { day: 'Lunes' }));
    assert.equal(page.el('end-best').textContent, 'Récord: 120');
    clean(page);
  });

  test('a game that scored nothing ends with the one rule repeated on the card', () => {
    const page = boot({ languages: ['pt-BR'] });
    page.el('play').click();
    untilCard(page);
    assert.equal(page.el('end-score').textContent, '0');
    assert.equal(page.el('end-tip').hidden, false);
    assert.equal(page.el('end-tip').textContent, T.say('pt', 'tip'));
    // And it goes away for the next game that scores.
    page.frames(60);
    page.el('again').click();
    untilWork(page);
    answer(page);
    untilCard(page);
    assert.equal(page.el('end-tip').hidden, true);
  });

  test('a new best score is kept, and only the best score and the sound choice are ever written', () => {
    const page = boot({ storage: { 'kodebots.game.best': '5' } });
    page.el('play').click();
    untilWork(page);
    for (let i = 0; i < 4; i++) {
      answer(page);
      page.frames(10);
      untilWork(page);
    }
    page.key('KeyM');
    untilCard(page);
    const score = page.game.state().score;
    assert.ok(score >= 30);
    assert.equal(page.el('end-best').textContent, 'New best!');
    assert.ok(page.el('end-best').classList.contains('record'));
    assert.deepEqual(page.writes, [['kodebots.game.mute', '1'], ['kodebots.game.best', String(score)]]);
    assert.deepEqual([A.BEST_KEY, A.MUTE_KEY], ['kodebots.game.best', 'kodebots.game.mute']);
    // The next visit starts from what was kept.
    const again = boot({ storage: page.store });
    assert.equal(again.el('mute').classList.contains('off'), true);
    again.el('play').click();
    untilCard(again);
    assert.equal(again.el('end-best').textContent, `Best: ${score.toLocaleString('en')}`);
    assert.equal(again.audio.notes, 0, 'muted is silent');
  });

  test('the last frantic key or tap does not skip the end screen', () => {
    const page = boot();
    page.el('play').click();
    untilOver(page);
    // Before the card: nothing restarts.
    page.key('Enter');
    page.key('Space');
    page.el('again').click();
    assert.equal(page.game.state().phase, 'over');
    page.frames(Math.ceil(A.END_DELAY / (1000 / 60)) + 2);
    assert.equal(page.game.screen(), 'end');
    assert.equal(page.el('again').disabled, true);
    page.key('Enter');
    page.key('Space');
    page.el('again').click();
    assert.equal(page.game.screen(), 'end', 'the card just came up: it stays');
    page.frames(Math.ceil(A.END_GUARD / (1000 / 60)) + 2);
    assert.equal(page.el('again').disabled, false);
    assert.equal(page.focused, 'again');
    page.el('again').click();
    assert.equal(page.game.screen(), 'play');
    assert.deepEqual([page.game.state().score, page.game.state().pile, page.game.state().day], [0, 0, 0], 'a new game starts clean');
    untilCard(page);
    page.key('Enter');
    assert.equal(page.game.screen(), 'end', 'the guard is there on every game, not only the first');
    page.frames(60);
    page.key('Enter');
    assert.equal(page.game.screen(), 'play');
    clean(page);
  });

  test('Start over, in the pause, begins a new week', () => {
    const page = boot();
    page.el('play').click();
    for (let i = 0; i < 60 * 60 && page.game.state().pile === 0; i++) page.frame();
    assert.ok(page.game.state().pile > 0);
    page.key('KeyP');
    page.el('restart').click();
    assert.equal(page.game.screen(), 'play');
    assert.deepEqual([page.game.state().pile, page.game.state().time, page.game.state().paused, page.game.state().ready], [0, 0, false, 0]);
  });

  test('a whole week played on the page, on a phone turned twice, never draws a bad frame', () => {
    const page = boot({ languages: ['pt-BR'] });
    const rand = dice(4);
    page.el('play').click();
    let wait = 0;
    for (let i = 0; i < 60 * 300 && page.game.state().phase !== 'won' && page.game.state().phase !== 'over'; i++) {
      page.frame();
      wait -= DT;
      const s = page.game.state();
      if (wait <= 0 && s.phase === 'play' && s.lock <= 0) {
        // Maestro is kept for the large jobs: a spreadsheet or the deadline.
        if (s.charge >= 1 && s.pieces[0] && s.pieces[0].type !== 'task') page.key('Space');
        else if (rand() < 0.03) page.key('ArrowLeft');
        else answer(page);
        wait = 0.2;
      }
      if (i === 2000) page.resize(640, 360);
      if (i === 5000) page.resize(360, 640);
      if (page.canvas.problems.length) break;
    }
    assert.equal(page.game.state().phase, 'won', 'a player who answers five jobs a second delivers any week');
    page.frames(90);
    clean(page);
    assert.equal(page.el('end-title').textContent, 'Semana entregue!');
    assert.ok(page.game.state().delegated >= 6, 'Maestro was called from the keyboard');
    assert.deepEqual(page.writes.map(([key]) => key), ['kodebots.game.best']);
    assert.equal(page.canvas.depth(), 0);
  });

  test('what the device kept is never trusted', () => {
    for (const best of ['NaN', '-40', '1e400', '<img src=x onerror=alert(1)>', '99999999999999999999', '', '12.5']) {
      const page = boot({ storage: { 'kodebots.game.best': best, 'kodebots.game.mute': 'yes' } });
      assert.equal(page.el('mute').classList.contains('off'), false);
      page.el('play').click();
      untilCard(page);
      assert.equal(page.el('end-best').textContent, 'Best: 0', best);
      clean(page);
    }
  });

  test('with storage blocked the game still plays, it just forgets', () => {
    const page = boot({ brokenStorage: true });
    page.el('mute').click();
    page.el('play').click();
    untilCard(page);
    assert.deepEqual(page.writes, []);
    clean(page);
  });

  test('with no sound on the device the game plays the same', () => {
    const page = boot({ audio: false });
    page.el('play').click();
    untilWork(page);
    assert.ok(answer(page));
    page.el('mute').click();
    page.key('KeyP');
    page.key('KeyP');
    untilCard(page);
    clean(page);
  });

  test('the sound button and the M key mute and say so: pressed means the sound is on', () => {
    const page = boot();
    const mute = page.el('mute');
    assert.deepEqual([mute.getAttribute('aria-pressed'), mute.getAttribute('aria-label'), mute.classList.contains('off')], ['true', 'Sound (M)', false]);
    mute.click();
    assert.deepEqual([mute.getAttribute('aria-pressed'), mute.classList.contains('off')], ['false', true]);
    page.key('KeyM');
    assert.deepEqual([mute.getAttribute('aria-pressed'), mute.classList.contains('off')], ['true', false]);
    assert.deepEqual(page.writes, [['kodebots.game.mute', '1'], ['kodebots.game.mute', '0']]);
  });

  test('someone who asked their device for less motion gets none, also when they ask with the game open', () => {
    const l = L.layout(360, 640);
    /** Plays nobody's game until work lands, and says what the screen did in the next half second. */
    const landing = (page) => {
      const s = page.game.state();
      for (let i = 0; i < 60 * 60 && s.landed === 0; i++) page.frame();
      const from = s.landed;
      const ops = page.canvas.watch();
      for (let i = 0; i < 60 * 30 && s.landed === from; i++) page.frame();
      page.frames(30);
      page.canvas.unwatch();
      // The little arrows of the track: their tips are on its middle line, in their own faint color.
      const marks = ops.filter((o) => o.op === 'lineTo' && o.args[0] === l.track.x0 && o.stroke === 'rgba(42, 34, 51, 0.09)').map((o) => o.args[1].toFixed(2));
      return {
        flash: ops.some((o) => o.op === 'fillRect' && String(o.fill).startsWith('rgba(229, 72, 77') && o.args[2] === l.w),
        shake: ops.some((o) => o.op === 'translate' && o.args.length === 2 && Math.abs(o.args[0]) > 0 && Math.abs(o.args[0]) < 12 && Math.abs(o.args[1]) < 12 && o.args[1] !== 0),
        crawl: new Set(marks).size > 30,
      };
    };
    const lively = boot();
    lively.el('play').click();
    assert.deepEqual(landing(lively), { flash: true, shake: true, crawl: true });
    const calm = boot({ lessMotion: true });
    calm.el('play').click();
    assert.deepEqual(landing(calm), { flash: false, shake: false, crawl: false });
    // Asked in the middle of a game: from then on, none. Turned off again: it comes back.
    lively.media('prefers-reduced-motion', true);
    assert.deepEqual(landing(lively), { flash: false, shake: false, crawl: false });
    lively.media('prefers-reduced-motion', false);
    assert.equal(landing(lively).flash, true);
    // It holds for the next game too.
    untilCard(calm);
    calm.frames(60);
    calm.el('again').click();
    assert.deepEqual(landing(calm), { flash: false, shake: false, crawl: false });
    clean(calm);
    clean(lively);
  });

  test('the link sent with a score is the game only when it is a public page, and the project otherwise', () => {
    const at = (href) => {
      const u = new URL(href);
      return A.shareUrl({ protocol: u.protocol, hostname: u.hostname, origin: u.origin, pathname: u.pathname });
    };
    for (const href of ['https://example.org/play/index.html?lang=pt#x', 'https://games.example.co.uk/a/b/', 'https://yellowkode-academy.github.io/delegate/']) assert.equal(at(href), href.split(/[?#]/)[0], href);
    for (const href of [
      'http://example.org/play/', // not https
      'http://office-pc:5186/some/path/', 'https://office-pc/game/', 'https://intranet/game/', // a bare machine name
      'http://127.0.0.1:5179/game/index.html', 'https://127.0.0.1/game/', 'http://localhost:5183/game/', 'https://localhost/game/',
      'https://192.168.0.12/game/', 'https://10.0.0.5/game/', 'https://172.20.1.1/game/', 'https://169.254.10.10/game/', 'https://100.64.0.9/game/', 'https://8.8.8.8/game/',
      'https://[::1]/game/', 'https://[fe80::1]/game/', 'https://[2001:db8::1]/game/',
      'https://app.localhost/game/', 'https://nas.local/game/', 'https://wiki.corp/game/', 'https://git.internal/game/', 'https://printer.lan/game/', 'https://box.home/game/', 'https://x.test/game/',
      'file:///C:/games/index.html',
    ]) {
      assert.equal(at(href), A.PROJECT_URL, href);
    }
    for (const loc of [null, undefined, {}, { protocol: 'https:' }, { protocol: 'https:', hostname: 'example.org' }, { protocol: 'https:', hostname: 'ex ample.org', origin: 'x', pathname: '/' }, { protocol: 'https:', hostname: '-bad-.org', origin: 'x', pathname: '/' }]) assert.equal(A.shareUrl(loc), A.PROJECT_URL);
    assert.equal(A.PROJECT_URL, 'https://github.com/YellowKode-Academy/KodeBots');
  });

  test('Share hands over the score sentence and that link, or copies them where there is no share sheet', async () => {
    const finish = (page) => {
      page.el('play').click();
      untilCard(page);
      page.el('share').click();
      return new Promise((done) => setImmediate(done));
    };
    const local = boot({ share: true });
    assert.equal(local.el('share').hidden, false);
    await finish(local);
    assert.deepEqual(local.shared, [{ text: T.say('en', 'shareText', { score: '0' }), url: A.PROJECT_URL }]);
    const hosted = boot({ share: true, host: 'example.org', languages: ['es'] });
    await finish(hosted);
    assert.deepEqual(hosted.shared, [{ text: T.say('es', 'shareText', { score: '0' }), url: 'https://example.org/play/index.html' }]);
    const office = boot({ share: true, host: 'office-pc', protocol: 'http:' });
    await finish(office);
    assert.equal(office.shared[0].url, A.PROJECT_URL, 'an address of the office is never sent');
    const copy = boot({ clipboard: true });
    await finish(copy);
    assert.deepEqual(copy.copied, [`${T.say('en', 'shareText', { score: '0' })} ${A.PROJECT_URL}`]);
    assert.equal(copy.el('share').textContent, 'Copied!');
    copy.frames(120);
    assert.equal(copy.el('share').textContent, 'Share');
    for (const page of [local, hosted, office, copy]) clean(page);
  });

  test('where nothing can be shared the button is not offered', () => {
    assert.equal(boot().el('share').hidden, true);
  });

  test('the drawing follows the window when it changes size', () => {
    const page = boot();
    const field = page.el('field');
    assert.deepEqual([field.width, field.height], [720, 1280], 'sharp on a screen with two pixels per point');
    page.resize(640, 360);
    page.frame();
    assert.deepEqual([field.width, field.height], [1280, 720]);
    // A touch lands on the button drawn at the new place.
    page.el('play').click();
    untilWork(page);
    const s = page.game.state();
    const pad = L.layout(640, 360).pads[G.front(s).kind];
    page.touch(pad.x + pad.w / 2, pad.y + pad.h / 2);
    assert.equal(s.score, 10);
    clean(page);
  });

  test('the start card tells the picture where it is, so the example jobs are drawn below it', () => {
    const card = { x: 14, y: 58, w: 332, h: 230 };
    const page = boot({ card });
    const ops = page.canvas.watch();
    page.frames(3);
    page.canvas.unwatch();
    const l = L.layout(360, 640);
    const spots = L.exampleSpots(l, card);
    assert.ok(spots[0].y - spots[0].r >= card.y + card.h);
    // The first example is the research job, a circle: it is drawn where the layout said.
    assert.ok(ops.some((o) => o.op === 'arc' && near(o.args[0], spots[0].x, 1) && near(o.args[1], spots[0].y, 1) && near(o.args[2], spots[0].r, 0.5)));
    // Once a game is on, the card is gone and so is its shadow on the picture.
    page.el('play').click();
    page.frames(3);
    clean(page);
  });

  test('a page without its canvas does not start, and does not throw', () => {
    const page = fakePage();
    const real = page.doc.getElementById;
    page.doc.getElementById = (id) => (id === 'field' ? null : real(id));
    assert.equal(A.mount(page.win, page.doc), null);
  });
});

describe('the style sheet, for thumbs and for older phones', () => {
  // Without the comments, which talk about the very things looked for here.
  const css = readFileSync(path.join(ROOT, 'game', 'style.css'), 'utf8').split('/*').map((part, i) => (i ? part.slice(part.indexOf('*/') + 2) : part)).join('');
  /** Every block written for a selector, also inside the rules for small or low screens. */
  const blocks = (selector) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').some((s) => s.trim() === selector)).map((m) => m[2]);
  const px = (block, prop) => {
    const m = new RegExp(`(?:^|[;\\s])${prop}:\\s*([\\d.]+)px`).exec(block);
    return m ? Number(m[1]) : null;
  };

  test('the three buttons at the top are 44 by 44 on every screen', () => {
    const rules = blocks('#bar button');
    assert.ok(rules.length >= 1);
    assert.deepEqual([px(rules[0], 'width'), px(rules[0], 'height')], [44, 44]);
    // No rule for a small screen makes them smaller.
    for (const rule of rules) for (const prop of ['width', 'height']) assert.ok((px(rule, prop) ?? 44) >= 44, rule);
    for (const m of css.matchAll(/#(?:bar|pause|mute|lang)\b[^{},]*\{([^{}]*)\}/g)) assert.ok(!/transform:\s*scale\(0?\./.test(m[1]), m[0]);
  });

  test('the link to the project is as tall as a thumb needs', () => {
    const rules = blocks('#link');
    assert.ok(px(rules[0], 'min-height') >= 44);
    assert.match(rules[0], /display:\s*inline-flex/, 'a link in a line of text would ignore the height');
    for (const rule of rules) assert.ok((px(rule, 'min-height') ?? 44) >= 44, rule);
  });

  test('the four sides are written out: older Safari does not know the short form', () => {
    assert.ok(!/(?:^|[;{\s])inset(?:-inline|-block)?\s*:/.test(css));
    for (const selector of ['#game', '.screen', '.noscript', '#boot']) {
      const rule = blocks(selector)[0];
      for (const side of ['top', 'right', 'bottom', 'left']) assert.match(rule, new RegExp(`(?:^|[;\\s])${side}:\\s*\\S`), `${selector}: ${side}`);
    }
  });
});
