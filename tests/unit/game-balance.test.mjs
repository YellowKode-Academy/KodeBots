// How hard the game is, measured with simulated players (tests/helpers/game-players.mjs): a
// person cannot play inside a test, so players of several speeds play many whole games and the
// numbers the game was tuned for are pinned. A change to the rules that makes the week trivial,
// impossible or too long fails here.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';
import { dice, idle, masher, person, playOut } from '../helpers/game-players.mjs';

let app;
let G;
/** results[name] = one entry per game */
const results = {};
const GAMES = 120;

// Seconds between two calls and share of wrong calls. A person new to the game is closer to the
// last lines; someone on the third or fourth game, to the middle ones.
const PLAYERS = {
  ace: (r) => person({ interval: 0.24, error: 0.02 }, r),
  good: (r) => person({ interval: 0.32, error: 0.04 }, r),
  average: (r) => person({ interval: 0.45, error: 0.08, warmup: 2 }, r),
  learning: (r) => person({ interval: 0.58, error: 0.12, warmup: 3 }, r),
  novice: (r) => person({ interval: 0.68, error: 0.14, warmup: 4 }, r),
  slow: (r) => person({ interval: 0.9, error: 0.2, warmup: 6 }, r),
  averageAlone: (r) => person({ interval: 0.45, error: 0.08, warmup: 2, maestro: false }, r),
  masher: (r) => masher({ rate: 8 }, r),
  fastMasher: (r) => masher({ rate: 20, maestro: false }, r),
  idle: () => idle(),
};

before(async () => {
  app = await startApp();
  G = await app.load('/game/logic.ts');
  for (const [name, make] of Object.entries(PLAYERS)) {
    results[name] = [];
    for (let i = 0; i < GAMES; i++) {
      let most = 0;
      const out = playOut(G, 1000 + i * 7919, make(dice(i + 1)), { watch: (s) => (most = Math.max(most, s.pieces.length)) });
      results[name].push({ ...out, most });
    }
  }
});
after(() => app.close());

const avg = (name, f) => results[name].reduce((n, r) => n + f(r), 0) / results[name].length;
const share = (name, f) => results[name].filter(f).length / results[name].length;
/** Days delivered: 5 for a won week, else the day the pile won (0 = Monday). */
const delivered = (r) => (r.won ? 5 : r.day);

describe('difficulty, measured', () => {
  test('the numbers (shown with --test-reporter=spec)', (t) => {
    for (const name of Object.keys(PLAYERS)) {
      const days = [0, 0, 0, 0, 0, 0];
      for (const r of results[name]) days[delivered(r)]++;
      t.diagnostic(`${name.padEnd(13)} won ${Math.round(share(name, (r) => r.won) * 100)}%  ended Mon/Tue/Wed/Thu/Fri/won ${days.join('/')}  ${Math.round(avg(name, (r) => r.seconds))}s  score ${Math.round(avg(name, (r) => r.score))}  streak ${Math.round(avg(name, (r) => r.bestCombo))}`);
    }
  });

  test('nobody at the controls loses on Monday, in about a quarter of a minute', () => {
    for (const r of results.idle) {
      assert.deepEqual([r.phase, r.day, r.score], ['over', 0, 0]);
      assert.ok(r.seconds >= 12 && r.seconds <= 20, `${r.seconds}s`);
    }
  });

  test('hitting buttons without looking does not work', () => {
    for (const name of ['masher', 'fastMasher']) {
      assert.equal(share(name, (r) => r.won), 0, name);
      assert.ok(share(name, (r) => r.day <= 2) >= 0.95, `${name}: gone by Wednesday`);
      assert.ok(avg(name, (r) => r.bestCombo) < 10, `${name}: no streak to speak of`);
      assert.ok(avg(name, (r) => r.score) < avg('slow', (r) => r.score), `${name} scores less than the slowest person who looks`);
    }
  });

  test('someone who plays well delivers the week, in two and a half to three and a half minutes', () => {
    for (const name of ['ace', 'good']) {
      assert.ok(share(name, (r) => r.won) >= 0.97, name);
      for (const r of results[name].filter((x) => x.won)) assert.ok(r.seconds >= 150 && r.seconds <= 210, `${r.seconds}s`);
    }
  });

  test('an average player gets through several days, and usually to the end', () => {
    assert.equal(share('average', (r) => delivered(r) >= 4), 1, 'always reaches Friday');
    assert.ok(share('average', (r) => r.won) >= 0.8);
  });

  test('a player still learning sees most of the week but seldom finishes it', () => {
    assert.equal(share('learning', (r) => delivered(r) >= 3), 1, 'always past Wednesday');
    const won = share('learning', (r) => r.won);
    assert.ok(won > 0 && won < 0.6, `won ${won}`);
  });

  test('a first game gets past the first days and ends before Friday is over', () => {
    assert.equal(share('novice', (r) => delivered(r) >= 2), 1, 'always past Tuesday');
    assert.ok(share('novice', (r) => r.won) <= 0.02);
    assert.ok(avg('novice', (r) => r.seconds) >= 100, 'and it lasts long enough to be a game');
    assert.equal(share('slow', (r) => r.won), 0);
    assert.ok(share('slow', (r) => delivered(r) >= 1) >= 0.9, 'even a slow player gets past Monday');
  });

  test('every game fits in four minutes', () => {
    for (const name of Object.keys(PLAYERS)) for (const r of results[name]) assert.ok(r.seconds <= 240, `${name}: ${r.seconds}s`);
  });

  test('skill pays: faster and more accurate players score more', () => {
    const order = ['ace', 'good', 'average', 'learning', 'novice', 'slow'].map((n) => avg(n, (r) => r.score));
    for (let i = 1; i < order.length; i++) assert.ok(order[i - 1] > order[i] * 1.08, order.map(Math.round).join(' > '));
    assert.ok(avg('ace', (r) => r.bestCombo) > avg('average', (r) => r.bestCombo) * 1.5);
  });

  test('Maestro helps, without being the only way to finish', () => {
    assert.ok(avg('average', (r) => r.score) > avg('averageAlone', (r) => r.score));
    assert.ok(share('averageAlone', (r) => r.won) >= 0.5);
    assert.ok(avg('good', (r) => r.state.delegated) >= 12, 'a good player calls him several times a week');
  });

  test('the track stays readable: never more than a dozen pieces on it', () => {
    for (const name of Object.keys(PLAYERS)) for (const r of results[name]) assert.ok(r.most <= 12, `${name}: ${r.most} pieces at once`);
    assert.ok(avg('good', (r) => r.most) <= 8);
  });
});
