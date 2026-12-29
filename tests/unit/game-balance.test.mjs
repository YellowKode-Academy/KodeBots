// How hard the game is, measured with simulated players (tests/helpers/game-players.mjs): a
// person cannot play inside a test, so players of several speeds play many whole games. What is
// checked is what the game is meant to be, in ranges wide enough to survive a retuning: someone
// new can win it after a few tries, hitting every button cannot, and a week lasts a few minutes.
// The exact numbers of today's tuning are printed, not pinned.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';
import { dice, idle, masher, pauser, person, playOut } from '../helpers/game-players.mjs';

let app;
let G;
/** results[name] = one entry per game */
const results = {};
const GAMES = 120;

// Seconds between two calls and share of wrong calls. Someone on a first game is near `first`;
// on the third or fourth, near `beginner`; `quick` and `ace` have played a lot.
const PLAYERS = {
  ace: (r) => person({ interval: 0.24, error: 0.02 }, r),
  quick: (r) => person({ interval: 0.32, error: 0.04 }, r),
  average: (r) => person({ interval: 0.45, error: 0.08, warmup: 2 }, r),
  steady: (r) => person({ interval: 0.6, error: 0.1, warmup: 3 }, r),
  beginner: (r) => person({ interval: 0.7, error: 0.12, warmup: 4 }, r),
  first: (r) => person({ interval: 0.8, error: 0.15, warmup: 5 }, r),
  slow: (r) => person({ interval: 0.9, error: 0.2, warmup: 6 }, r),
  averageAlone: (r) => person({ interval: 0.45, error: 0.08, warmup: 2, maestro: false }, r),
  beginnerAlone: (r) => person({ interval: 0.7, error: 0.12, warmup: 4, maestro: false }, r),
  // Never wrong and never in a hurry: the pace a pause for every job imposes, without the pauses.
  careful: (r) => person({ interval: 0.85, error: 0 }, r),
  pauser: () => pauser({ look: 0.25 }),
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
const won = (name) => share(name, (r) => r.won);
const score = (name) => avg(name, (r) => r.score);
/** Days delivered: 5 for a won week, else the day the pile won (0 = Monday). */
const delivered = (r) => (r.won ? 5 : r.day);
const pct = (n) => `${Math.round(n * 100)}%`;

describe('difficulty, measured', () => {
  test('the numbers (shown with --test-reporter=spec)', (t) => {
    for (const name of Object.keys(PLAYERS)) {
      const days = [0, 0, 0, 0, 0, 0];
      for (const r of results[name]) days[delivered(r)]++;
      t.diagnostic(`${name.padEnd(13)} won ${pct(won(name)).padStart(4)}  ended Mon/Tue/Wed/Thu/Fri/won ${days.join('/')}  ${Math.round(avg(name, (r) => r.seconds))}s  score ${Math.round(score(name))}  streak ${Math.round(avg(name, (r) => r.bestCombo))}`);
    }
  });

  test('nobody at the controls loses on Monday, in well under half a minute', () => {
    for (const r of results.idle) {
      assert.deepEqual([r.phase, r.day, r.score], ['over', 0, 0]);
      assert.ok(r.seconds >= 8 && r.seconds <= 25, `${r.seconds}s`);
    }
  });

  test('hitting buttons without looking never wins and seldom sees Friday', () => {
    for (const name of ['masher', 'fastMasher']) {
      assert.equal(won(name), 0, name);
      assert.ok(share(name, (r) => delivered(r) >= 4) <= 0.05, `${name}: on Friday ${pct(share(name, (r) => delivered(r) >= 4))} of the time`);
      assert.ok(share(name, (r) => delivered(r) <= 2) >= 0.75, `${name}: mostly gone by Wednesday`);
      assert.ok(score(name) < score('slow'), `${name} scores less than the slowest person who looks`);
      assert.ok(score(name) < score('beginner') / 3, `${name} is nowhere near someone who is learning`);
    }
  });

  test('a beginner can win: about half the time by the third or fourth game', () => {
    const w = won('beginner');
    assert.ok(w >= 0.3 && w <= 0.9, `a beginner won ${pct(w)}`);
    assert.equal(share('beginner', (r) => delivered(r) >= 2), 1, 'and never falls before Wednesday');
    assert.ok(share('beginner', (r) => delivered(r) >= 4) >= 0.9, 'Friday is nearly always seen');
  });

  test('a first game ends in the second half of the week, seldom with the week delivered', () => {
    const w = won('first');
    assert.ok(w <= 0.2, `a first game won ${pct(w)}`);
    assert.ok(share('first', (r) => delivered(r) >= 3) >= 0.85, 'Thursday is reached');
    assert.ok(avg('first', (r) => r.seconds) >= 100, 'and it lasts long enough to be a game');
    assert.ok(won('slow') <= 0.02, 'someone who does not speed up at all does not finish');
    assert.ok(share('slow', (r) => delivered(r) >= 1) >= 0.9, 'but gets past Monday');
  });

  test('a little practice is what makes the difference', () => {
    const steps = ['slow', 'first', 'beginner', 'steady', 'average'].map(won);
    for (let i = 1; i < steps.length; i++) assert.ok(steps[i] >= steps[i - 1], steps.map(pct).join(' <= '));
    assert.ok(won('steady') >= 0.9 && won('steady') > won('beginner') + 0.1, `steady ${pct(won('steady'))}`);
    for (const name of ['average', 'quick', 'ace']) assert.ok(won(name) >= 0.97, `${name} ${pct(won(name))}`);
  });

  test('a week lasts two to four minutes, and no game is longer than that', () => {
    for (const name of Object.keys(PLAYERS)) {
      for (const r of results[name]) {
        assert.ok(r.seconds <= 240, `${name}: ${r.seconds}s`);
        if (r.won) assert.ok(r.seconds >= 120, `${name}: a week in ${r.seconds}s`);
      }
    }
  });

  test('skill pays: faster and more accurate players score more', () => {
    const order = ['ace', 'quick', 'average', 'steady', 'beginner', 'first', 'slow'].map(score);
    for (let i = 1; i < order.length; i++) assert.ok(order[i - 1] > order[i] * 1.05, order.map(Math.round).join(' > '));
    assert.ok(order[0] > order[4] * 1.5, 'winning slowly and winning fast are far apart on the score');
    assert.ok(avg('ace', (r) => r.bestCombo) > avg('average', (r) => r.bestCombo) * 1.5);
  });

  test('Maestro helps everyone and decides it for a beginner, without being the only way to finish', () => {
    assert.ok(score('average') > score('averageAlone'));
    assert.ok(won('averageAlone') >= 0.5);
    assert.ok(won('beginner') > won('beginnerAlone') + 0.2, `with ${pct(won('beginner'))}, without ${pct(won('beginnerAlone'))}`);
    assert.ok(avg('quick', (r) => r.state.delegated) >= 8, 'a quick player calls him several times a week');
  });

  test('pausing for every job is no better than playing without hurry, and far from playing fast', () => {
    assert.ok(won('pauser') <= won('careful') + 0.05, `pausing won ${pct(won('pauser'))}, playing calmly ${pct(won('careful'))}`);
    assert.ok(score('pauser') <= score('careful') * 1.05, `${Math.round(score('pauser'))} against ${Math.round(score('careful'))}`);
    assert.ok(score('pauser') < score('ace'));
    assert.ok(won('pauser') < won('quick'));
  });

  test('the track stays readable: never more than a dozen pieces on it', () => {
    for (const name of Object.keys(PLAYERS)) for (const r of results[name]) assert.ok(r.most <= 12, `${name}: ${r.most} pieces at once`);
    assert.ok(avg('quick', (r) => r.most) <= 8);
  });
});
