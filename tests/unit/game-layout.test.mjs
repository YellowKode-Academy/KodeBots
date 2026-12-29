// game/layout.ts: where everything sits on any screen, and what a key or a touch means. The
// drawing and the input both read this, so a mistake here is a button drawn in one place and
// answering in another, or a game that does not fit a phone.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';

let app;
let L;
before(async () => {
  app = await startApp();
  L = await app.load('/game/layout.ts');
});
after(() => app.close());

// Phones upright and lying down, small and large; tablets; laptops; a big monitor; odd windows.
const SCREENS = [
  [360, 640], [320, 568], [375, 667], [390, 844], [412, 915], [360, 740],
  [640, 360], [568, 320], [667, 375], [844, 390], [915, 412], [740, 360],
  [768, 1024], [1024, 768], [820, 1180], [1280, 720], [1366, 700], [1366, 768], [1536, 864], [1920, 1080], [2560, 1440], [3840, 2160],
  [500, 500], [1000, 400], [400, 1000], [520, 519], [600, 521], [300, 300], [240, 240], [2000, 300], [200, 900], [280, 500],
];
const name = ([w, h]) => `${w}x${h}`;
const flat = (v) => (typeof v === 'number' ? [v] : Array.isArray(v) ? v.flatMap(flat) : v && typeof v === 'object' ? Object.values(v).flatMap(flat) : []);

describe('every screen', () => {
  for (const size of SCREENS) {
    test(`${name(size)}: everything fits`, () => {
      const [w, h] = size;
      const l = L.layout(w, h);
      for (const v of flat(l)) assert.ok(Number.isFinite(v), JSON.stringify(l));
      // A real screen is used as it is; a window too small for the game gets the picture scaled.
      const small = Math.min(w, h) < 320 || Math.max(w, h) < 480;
      if (small) assert.ok(l.w > w && Math.abs(l.w / l.h - w / h) < 1e-9, 'same shape, larger');
      else assert.deepEqual([l.w, l.h], [w, h]);
      const u = l.unit;
      assert.ok(u >= 26 && u <= 64, `unit ${u}`);

      // The four buttons: on the screen, side by side, big enough for a thumb.
      assert.equal(l.pads.length, 4);
      l.pads.forEach((r, i) => {
        assert.ok(r.x >= -0.001 && r.x + r.w <= l.w + 0.001 && r.y >= l.top && r.y + r.h <= l.h + 0.001, `pad ${i} is on the screen`);
        assert.ok(r.w >= 44 && r.h >= 44, `pad ${i} is ${r.w}x${r.h}`);
        if (i) assert.ok(Math.abs(l.pads[i - 1].x + l.pads[i - 1].w - r.x) < 0.001, 'no gap and no overlap between two buttons');
      });
      assert.ok(l.botR * 2 <= l.pads[0].h * 0.6 && l.botR * 2.3 <= l.pads[0].w, 'a bot fits in its button, arms included');

      // The track: clear of the top bar and of the buttons, and long enough to read ahead.
      const floor = l.pads[0].y;
      const { x0, y0, x1, y1 } = l.track;
      for (const [x, y] of [[x0, y0], [x1, y1]]) assert.ok(x > 0 && x < l.w && y > l.top && y < floor);
      assert.ok(L.trackLength(l) >= u * 6.4, `track of ${(L.trackLength(l) / u).toFixed(1)} pieces`);
      assert.equal(l.vertical, x0 === x1);
      assert.ok(l.vertical ? y1 > y0 : x1 > x0, 'work moves down, or to the right');

      // The largest thing on the track (the deadline, with its jobs around it) stays on the screen.
      const big = u * 1.6;
      if (l.vertical) assert.ok(x0 - big >= 0 && x0 + big <= l.w);
      else assert.ok(y0 - big >= l.top - u * 0.2 && y0 + big <= floor);
      // The inbox and the desk are drawn whole.
      assert.ok(x0 - u * 0.95 >= 0 && y0 - u * 0.8 >= l.top - u * 0.45, 'the inbox');
      assert.ok(x1 - u * 1.35 >= 0 && x1 + u * 1.35 <= l.w && y1 + u * 1.2 <= floor + 0.001, 'the desk and the marks under it');

      // The streak is written on the screen and away from the track.
      assert.ok(l.combo.x > l.combo.size && l.combo.x < l.w - l.combo.size * 0.9 && l.combo.y > 0 && l.combo.y < floor);
      if (l.vertical) assert.ok(Math.abs(l.combo.x - x0) >= u * 1.9, 'beside the track');
      else assert.ok(l.combo.y + l.combo.size / 2 <= l.top, 'in the top bar');
      assert.ok(l.banner.x > 0 && l.banner.x < l.w && l.banner.y > l.top && l.banner.y < floor);
    });
  }

  test('a phone upright and a laptop get a track from top to bottom; a phone lying down, from left to right', () => {
    const vertical = (w, h) => L.layout(w, h).vertical;
    assert.deepEqual([[360, 640], [1366, 700], [768, 1024], [1920, 1080]].map((s) => vertical(...s)), [true, true, true, true]);
    assert.deepEqual([[640, 360], [844, 390], [915, 412]].map((s) => vertical(...s)), [false, false, false]);
  });

  test('on a very wide window the track stays over the bots instead of running from wall to wall', () => {
    for (const [w, h] of [[2560, 500], [1366, 500], [2000, 300], [3000, 400]]) {
      const l = L.layout(w, h);
      assert.equal(l.vertical, false, `${w}x${h}`);
      const row = l.pads[3].x + l.pads[3].w - l.pads[0].x;
      assert.ok(L.trackLength(l) <= row + l.unit * 1.6, `${w}x${h}: a track of ${Math.round(L.trackLength(l))} over a row of ${Math.round(row)}`);
      assert.ok(l.track.x0 >= l.pads[0].x - l.unit * 1.5 && l.track.x1 <= l.pads[3].x + l.pads[3].w + l.unit * 1.5, 'between the first bot and the last');
    }
    // A phone lying down is narrower than that: its track still uses the width it has.
    const phone = L.layout(640, 360);
    assert.ok(L.trackLength(phone) >= 640 - phone.unit * 3);
  });

  test('the score and the week are written larger on a large screen, and as on a phone on a phone', () => {
    for (const [w, h] of [[360, 640], [320, 568], [640, 360], [844, 390], [412, 915]]) assert.deepEqual([L.layout(w, h).hud, L.layout(w, h).top], [1, 52], `${w}x${h}`);
    // In the order of their shorter side, which is what decides.
    const sizes = [[1366, 700], [768, 1024], [1920, 1080], [3840, 2160]].map(([w, h]) => L.layout(w, h).hud);
    for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] >= sizes[i - 1] && sizes[i] > 1, String(sizes));
    assert.ok(sizes[2] >= 1.5 && sizes[3] <= 1.75, String(sizes));
    for (const [w, h] of [[1920, 1080], [3840, 2160]]) assert.equal(L.layout(w, h).top, 52 * L.layout(w, h).hud, 'the room kept for it grows with it');
  });

  test('the example jobs of the start screen keep clear of the start card', () => {
    const below = (p, cover) => p.y - p.r >= cover.y + cover.h;
    for (const [w, h] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1366, 700]]) {
      const l = L.layout(w, h);
      const usual = L.exampleSpots(l, null);
      assert.equal(usual.length, 3);
      for (const p of usual) assert.equal(p.r, l.unit * 0.38);
      assert.ok(usual[0].y < usual[1].y && usual[1].y < usual[2].y && usual[2].y < L.trackPoint(l, 0.9).y, 'in a row, before the desk');
      // A card that ends above them changes nothing.
      assert.deepEqual(L.exampleSpots(l, { x: 10, y: 58, w: l.w - 20, h: 40 }), usual);
      // A card that comes down over the first one pushes the three below it, smaller if need be.
      const cover = { x: 10, y: 58, w: l.w - 20, h: usual[0].y + 10 - 58 };
      const moved = L.exampleSpots(l, cover);
      for (const p of moved) assert.ok(below(p, cover) && p.r >= l.unit * 0.22 && p.r <= l.unit * 0.38, `${w}x${h}`);
      assert.ok(moved[2].y <= usual[2].y + 0.001, 'never past the desk');
      for (let i = 1; i < 3; i++) assert.ok(moved[i].y - moved[i - 1].y >= moved[i].r * 2, 'and they do not touch');
      // A card beside the track is not in the way.
      assert.deepEqual(L.exampleSpots(l, { x: 0, y: 0, w: l.track.x0 - l.unit, h: l.h }), usual);
    }
    // Lying down: a strip above the track leaves them where they are; a card that reaches the track sends them to its right.
    const l = L.layout(844, 390);
    const usual = L.exampleSpots(l, null);
    assert.deepEqual(L.exampleSpots(l, { x: 60, y: 52, w: 720, h: l.track.y0 - 52 - l.unit * 0.5 }), usual);
    const side = { x: 14, y: 52, w: 380, h: 300 };
    for (const p of L.exampleSpots(l, side)) assert.ok(p.x - p.r >= side.x + side.w && p.x < L.trackPoint(l, 0.9).x);
    // A card over everything, or numbers that are not numbers: the usual places, never a crash.
    for (const cover of [{ x: 0, y: 0, w: 9999, h: 9999 }, { x: NaN, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: -5, h: 10 }, {}]) assert.deepEqual(L.exampleSpots(l, cover), usual);
  });

  test('a size that makes no sense still gives a layout', () => {
    for (const [w, h] of [[0, 0], [NaN, 500], [500, undefined], [-300, -300], [Infinity, 100], [1e9, 1e9], ['360', '640']]) {
      const l = L.layout(w, h);
      for (const v of flat(l)) assert.ok(Number.isFinite(v), `${w}x${h}`);
      assert.ok(Math.min(l.w, l.h) >= 320 && Math.max(l.w, l.h) >= 480, `${l.w}x${l.h}`);
    }
  });
});

describe('a touch', () => {
  test('the middle of each button calls its bot, in the order Lupa, Byte, Tinta, Maestro', () => {
    for (const [w, h] of SCREENS) {
      const l = L.layout(w, h);
      assert.deepEqual(l.pads.map((r) => L.hit(l, r.x + r.w / 2, r.y + r.h / 2)), [0, 1, 2, 'maestro'], name([w, h]));
    }
    assert.deepEqual([...L.PAD_ORDER], [0, 1, 2, 'maestro']);
  });

  test('every point of the row of buttons belongs to exactly one, and nothing else on the screen is a button', () => {
    for (const [w, h] of [[360, 640], [640, 360], [1366, 700]]) {
      const l = L.layout(w, h);
      const row = { x: l.pads[0].x, y: l.pads[0].y, right: l.pads[3].x + l.pads[3].w };
      for (let x = -5; x <= w + 5; x += 3.7) {
        for (let y = -5; y <= h + 5; y += 4.3) {
          const inRow = x >= row.x && x < row.right && y >= row.y && y <= h;
          const got = L.hit(l, x, y);
          assert.equal(got !== null, inRow, `${name([w, h])} at ${x},${y}`);
          if (got !== null) assert.equal(got, L.PAD_ORDER[Math.min(3, Math.floor((x - row.x) / l.pads[0].w))]);
        }
      }
    }
  });

  test('a touch that is not a point is nothing', () => {
    const l = L.layout(360, 640);
    for (const [x, y] of [[NaN, 600], [100, NaN], [Infinity, 600], [undefined, undefined], ['100', '600']]) assert.equal(L.hit(l, x, y), null);
  });
});

describe('the track', () => {
  test('0 is the inbox, 1 is the desk, and anything else is brought back onto the track', () => {
    const l = L.layout(360, 640);
    assert.deepEqual(L.trackPoint(l, 0), { x: l.track.x0, y: l.track.y0 });
    assert.deepEqual(L.trackPoint(l, 1), { x: l.track.x1, y: l.track.y1 });
    assert.deepEqual(L.trackPoint(l, 7), L.trackPoint(l, 1));
    assert.deepEqual(L.trackPoint(l, -2), L.trackPoint(l, 0));
    assert.deepEqual(L.trackPoint(l, NaN), L.trackPoint(l, 0));
    const mid = L.trackPoint(l, 0.5);
    assert.ok(Math.abs(mid.y - (l.track.y0 + l.track.y1) / 2) < 1e-9);
  });
});

describe('the keyboard', () => {
  test('arrows, WASD and the digits call the bots; space calls Maestro', () => {
    const press = (code) => L.keyCommand(code)?.press;
    assert.deepEqual(['ArrowLeft', 'KeyA', 'Digit1', 'Numpad1'].map(press), [0, 0, 0, 0]);
    assert.deepEqual(['ArrowDown', 'KeyS', 'Digit2', 'Numpad2'].map(press), [1, 1, 1, 1]);
    assert.deepEqual(['ArrowRight', 'KeyD', 'Digit3', 'Numpad3'].map(press), [2, 2, 2, 2]);
    assert.deepEqual(['Space', 'ArrowUp', 'KeyW', 'Digit4', 'Numpad4'].map(press), Array(5).fill('maestro'));
  });

  test('P and Escape pause, M is the sound, L is the language, Enter starts', () => {
    assert.deepEqual(['KeyP', 'Escape', 'KeyM', 'KeyL', 'Enter', 'NumpadEnter'].map((c) => L.keyCommand(c)), ['pause', 'pause', 'mute', 'lang', 'go', 'go']);
  });

  test('any other key is nothing, including names every object has', () => {
    for (const code of ['KeyQ', 'Tab', 'F5', '', 'space', 'constructor', 'toString', '__proto__', 'hasOwnProperty', null, undefined, 1, {}]) assert.equal(L.keyCommand(code), null, String(code));
  });

  test('each button shows one key', () => {
    assert.equal(L.KEY_HINTS.length, 4);
  });
});
