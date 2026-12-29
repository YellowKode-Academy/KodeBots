// game/logic.ts: the rules of the game, with no screen. Nobody can play inside a test, so every
// rule a player would feel (what a right call gives, what a wrong one costs, when the week ends)
// is pinned here, and long random sessions check that the state never leaves its bounds.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';
import { dice, idle, masher, person, playOut } from '../helpers/game-players.mjs';

let app;
let G;
before(async () => {
  app = await startApp();
  G = await app.load('/game/logic.ts');
});
after(() => app.close());

const DT = 1 / 60;
const run = (s, seconds) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) G.step(s, DT);
};
const types = (s) => s.events.map((e) => e.type);
/** A game already in the middle of Monday, with the plan the test wants. */
function playing(plan, { day = 0 } = {}) {
  const s = G.createGame(1);
  G.start(s);
  s.day = day;
  s.plan = plan.map((p) => ({ at: 0, type: 'task', ...p }));
  s.next = 0;
  while (s.phase === 'intro') G.step(s, DT);
  G.step(s, DT);
  s.events.length = 0;
  return s;
}
const task = (kind, at = 0) => ({ at, type: 'task', cells: [kind] });
/** Something far in the future, so the day does not end while the test looks at the track. */
const later = { at: 999, type: 'task', cells: [0] };

describe('before the game starts', () => {
  test('a new game waits: time, presses and pauses change nothing', () => {
    const s = G.createGame(5);
    const before = JSON.stringify(s);
    run(s, 5);
    assert.equal(G.press(s, 0), false);
    assert.equal(G.press(s, 'maestro'), false);
    G.setPaused(s, true);
    assert.equal(JSON.stringify(s), before);
    assert.equal(s.phase, 'ready');
  });

  test('starting opens Monday with its banner, and a started game cannot start again', () => {
    const s = G.createGame(5);
    assert.equal(G.start(s), true);
    assert.deepEqual([s.phase, s.day, s.pieces.length], ['intro', 0, 0]);
    assert.deepEqual(types(s), ['day']);
    const plan = JSON.stringify(s.plan);
    assert.equal(G.start(s), false);
    assert.equal(JSON.stringify(s.plan), plan);
  });

  test('nothing arrives and nothing can be answered during the banner', () => {
    const s = G.createGame(5);
    G.start(s);
    run(s, G.RULES.intro - 0.1);
    assert.equal(s.phase, 'intro');
    assert.equal(s.pieces.length, 0);
    assert.equal(G.press(s, 0), false);
    run(s, 0.2);
    assert.equal(s.phase, 'play');
  });

  test('a seed that is not a number still gives a game', () => {
    for (const seed of [NaN, Infinity, undefined, 1.7, -3, 2 ** 40]) {
      const s = G.createGame(seed);
      assert.ok(Number.isInteger(s.rng), String(seed));
      G.start(s);
      assert.ok(s.plan.length > 3);
    }
  });
});

describe('the same seed gives the same game', () => {
  const script = (seed) => {
    const s = G.createGame(seed);
    G.start(s);
    const rand = dice(99);
    const log = [];
    for (let i = 0; i < 60 * 70; i++) {
      if (i % 23 === 0) G.press(s, Math.floor(rand() * 3));
      if (i % 400 === 0) G.press(s, 'maestro');
      G.step(s, DT);
      log.push(...s.events.splice(0).map((e) => e.type));
    }
    return JSON.stringify({ s, log });
  };

  test('two runs with the same seed and the same presses are identical, event by event', () => {
    assert.equal(script(42), script(42));
  });

  test('another seed sends other work', () => {
    assert.notEqual(script(42), script(43));
  });

  test('the random source stays inside [0, 1) and is spread out', () => {
    const s = { rng: 123 };
    const seen = [0, 0, 0];
    for (let i = 0; i < 30000; i++) {
      const r = G.random(s);
      assert.ok(r >= 0 && r < 1);
      seen[Math.floor(r * 3)]++;
    }
    for (const n of seen) assert.ok(n > 9500 && n < 10500, String(seen));
  });
});

describe('what the inbox sends each day', () => {
  test('every day has the jobs of its rule, well spaced, and ends with the deadline', () => {
    for (let day = 0; day < G.DAYS.length; day++) {
      const rule = G.DAYS[day];
      for (let seed = 1; seed <= 200; seed++) {
        const st = { rng: seed * 7919 };
        const plan = G.planDay(day, () => G.random(st));
        const last = plan[plan.length - 1];
        assert.equal(last.type, 'deadline');
        assert.equal(last.cells.length, rule.boss);
        const body = plan.slice(0, -1);
        assert.ok(body.every((p) => p.type !== 'deadline'), 'one deadline a day');
        assert.equal(body.reduce((n, p) => n + p.cells.length, 0), rule.cells);
        for (const p of plan) {
          assert.ok(p.cells.length >= 1 && p.cells.every((k) => k === 0 || k === 1 || k === 2), JSON.stringify(p));
          if (p.type === 'task') assert.equal(p.cells.length, 1);
          if (p.type === 'sheet') assert.ok(p.cells.length >= 3 && p.cells.length <= rule.sheetMax, `day ${day}: sheet of ${p.cells.length}`);
        }
        for (let i = 1; i < plan.length; i++) {
          const gap = plan[i].at - plan[i - 1].at;
          // Pieces never touch: the track always has room between two of them.
          assert.ok(gap >= G.RULES.minGap * rule.travel - 1e-9, `day ${day} seed ${seed}: gap ${gap}`);
        }
        if (day === 0) assert.ok(body.every((p) => p.type === 'task'), 'Monday has no spreadsheet');
      }
    }
  });

  test('the first three pieces of the week show the three bots, one each', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const s = G.createGame(seed);
      G.start(s);
      assert.deepEqual(s.plan.slice(0, 3).map((p) => [p.type, p.cells]), [['task', [0]], ['task', [1]], ['task', [2]]]);
    }
  });

  test('the three kinds of work come about as often as each other', () => {
    const seen = [0, 0, 0];
    for (let seed = 1; seed <= 300; seed++) {
      const st = { rng: seed };
      for (const p of G.planDay(3, () => G.random(st))) for (const k of p.cells) seen[k]++;
    }
    const total = seen[0] + seen[1] + seen[2];
    for (const n of seen) assert.ok(n / total > 0.3 && n / total < 0.37, String(seen));
  });

  test('each day asks for more than the one before', () => {
    for (let d = 1; d < G.DAYS.length; d++) {
      const [a, b] = [G.DAYS[d - 1], G.DAYS[d]];
      assert.ok(b.rate > a.rate && b.cells > a.cells && b.boss > a.boss && b.travel < a.travel && b.sheet >= a.sheet, `day ${d}`);
    }
    assert.equal(G.DAYS.length, 5);
  });

  test('a day number out of range falls on a real day', () => {
    for (const day of [-1, 99, NaN, 2.5]) assert.ok(G.planDay(day, () => 0.5).length > 3);
  });
});

describe('answering work', () => {
  test('the right bot clears the job at the front and scores', () => {
    const s = playing([task(1), later]);
    assert.equal(G.front(s).kind, 1);
    assert.equal(G.press(s, 1), true);
    assert.deepEqual([s.score, s.combo, s.hits, s.pieces.length], [10, 1, 1, 0]);
    const e = s.events.find((x) => x.type === 'hit');
    assert.deepEqual([e.kind, e.points, e.combo, e.by, e.finished], [1, 10, 1, 'player', true]);
  });

  test('the wrong bot scores nothing, breaks the streak and confuses the team for a moment', () => {
    const s = playing([task(1), task(1), later]);
    G.press(s, 1);
    assert.equal(s.combo, 1);
    assert.equal(G.press(s, 2), false);
    assert.deepEqual([s.score, s.combo, s.wrongs, s.pieces.length], [10, 0, 1, 1]);
    assert.equal(s.lock, G.RULES.lock);
    assert.ok(types(s).includes('wrong'));
    // While confused even the right call is ignored, without a second penalty.
    assert.equal(G.press(s, 1), false);
    assert.equal(G.press(s, 0), false);
    assert.deepEqual([s.wrongs, s.pieces.length], [1, 1]);
    run(s, G.RULES.lock + 0.05);
    assert.equal(s.lock, 0);
    assert.equal(G.press(s, 1), true);
  });

  test('the confusion lasts long enough that hitting every button does not pay', () => {
    // Measured with the simulated players: with a shorter confusion, someone hitting eight buttons
    // a second gets deep into the week. This length is a rule of the game, not a dial of difficulty.
    assert.ok(G.RULES.lock >= 0.45, `lock ${G.RULES.lock}`);
    const s = playing([task(1), task(1), later]);
    G.press(s, 2);
    G.step(s, 0.1);
    G.step(s, 0.1);
    G.step(s, 0.1);
    G.step(s, 0.1);
    G.step(s, 0.04);
    assert.equal(G.press(s, 1), false, '0.44 s after the wrong call the bots are still confused');
    G.step(s, 0.02);
    assert.equal(G.press(s, 1), true, 'and at 0.46 s they answer again');
  });

  test('only the piece at the front can be answered', () => {
    const s = playing([task(0), task(2), later]);
    assert.equal(s.pieces.length, 2);
    assert.equal(G.press(s, 2), false, 'the second piece is of kind 2, but it is not its turn');
    assert.equal(s.pieces.length, 2);
  });

  test('a call with nothing on the track costs nothing', () => {
    const s = playing([later]);
    assert.equal(G.press(s, 0), false);
    assert.deepEqual([s.wrongs, s.lock, s.combo, s.events.length], [0, 0, 0, 0]);
  });

  test('anything that is not a bot or Maestro is ignored', () => {
    const s = playing([task(0), later]);
    const before = JSON.stringify(s);
    for (const bad of [3, -1, '0', 'lupa', null, undefined, NaN, {}, [], 1.5, true]) assert.equal(G.press(s, bad), false, String(bad));
    assert.equal(JSON.stringify(s), before);
  });

  test('the multiplier climbs one step every eight right calls, up to five times', () => {
    assert.deepEqual([0, 7, 8, 15, 16, 31, 32, 500, -4].map((c) => G.multiplier(c)), [1, 1, 2, 2, 3, 4, 5, 5, 1]);
    const s = playing([...Array.from({ length: 40 }, () => task(0)), later]);
    let total = 0;
    for (let i = 1; i <= 40; i++) {
      G.press(s, 0);
      total += 10 * G.multiplier(i);
    }
    assert.equal(s.score, total);
    assert.equal(s.bestCombo, 40);
  });

  test('a spreadsheet is answered job by job, in order, and pays a bonus when it is done', () => {
    const s = playing([{ type: 'sheet', cells: [2, 0, 1] }, later]);
    assert.equal(G.press(s, 0), false, 'the first job is of kind 2');
    run(s, G.RULES.lock + 0.05);
    assert.equal(G.press(s, 2), true);
    assert.deepEqual([s.pieces.length, s.pieces[0].done, G.front(s).kind], [1, 1, 0]);
    G.press(s, 0);
    G.press(s, 1);
    assert.equal(s.pieces.length, 0);
    assert.equal(s.score, 10 + 10 + 10 + G.RULES.sheetBonus);
    assert.deepEqual(s.events.filter((e) => e.type === 'hit').map((e) => e.finished), [false, false, true]);
  });

  test('beating the deadline pays more each day', () => {
    for (const day of [0, 4]) {
      const s = playing([{ type: 'deadline', cells: [0, 0] }], { day });
      G.press(s, 0);
      G.press(s, 0);
      assert.equal(s.score, 20 + G.RULES.deadlineBonus * (day + 1), `day ${day}`);
    }
  });
});

describe('work that reaches the desk', () => {
  test('a job that nobody answers lands on the pile and breaks the streak', () => {
    const s = playing([task(0), task(1), later]);
    G.press(s, 0);
    assert.equal(s.combo, 1);
    run(s, G.DAYS[0].travel + 0.1);
    assert.deepEqual([s.pile, s.combo, s.landed, s.pieces.length], [1, 0, 1, 0]);
    const e = s.events.find((x) => x.type === 'land');
    assert.deepEqual([e.piece, e.weight, e.pile], ['task', 1, 1]);
  });

  test('a spreadsheet weighs two, one when only its last job is left, and the deadline weighs three', () => {
    const weigh = (piece, answer = []) => {
      const s = playing([piece, later]);
      for (const k of answer) G.press(s, k);
      run(s, 10);
      return s.pile;
    };
    assert.equal(weigh({ type: 'sheet', cells: [0, 1, 2] }), 2);
    assert.equal(weigh({ type: 'sheet', cells: [0, 1, 2] }, [0]), 2);
    assert.equal(weigh({ type: 'sheet', cells: [0, 1, 2] }, [0, 1]), 1);
    assert.equal(weigh({ type: 'deadline', cells: [0, 1, 2, 0] }), 3);
  });

  test('a full pile ends the game, and an ended game does not move', () => {
    const s = playing([...Array.from({ length: 10 }, (_, i) => task(0, i * 0.9)), later]);
    run(s, 30);
    assert.equal(s.phase, 'over');
    assert.equal(s.pile, G.RULES.pileMax);
    assert.equal(s.events.filter((e) => e.type === 'over').length, 1);
    const frozen = JSON.stringify(s);
    run(s, 5);
    G.press(s, 0);
    G.press(s, 'maestro');
    G.setPaused(s, true);
    assert.equal(JSON.stringify(s), frozen);
    assert.equal(G.summary(s).won, false);
  });

  test('the pile never goes over its top, even when the deadline lands on a nearly full desk', () => {
    const s = playing([{ type: 'deadline', cells: [0, 0, 0] }]);
    s.pile = G.RULES.pileMax - 1;
    run(s, 12);
    assert.equal(s.pile, G.RULES.pileMax);
    assert.equal(s.phase, 'over');
  });

  test('twenty right calls in a row take one piece off the pile', () => {
    const s = playing([...Array.from({ length: 45 }, () => task(0)), later]);
    s.pile = 3;
    for (let i = 0; i < 19; i++) G.press(s, 0);
    assert.equal(s.pile, 3);
    G.press(s, 0);
    assert.equal(s.pile, 2);
    assert.ok(types(s).includes('relief'));
    for (let i = 0; i < 20; i++) G.press(s, 0);
    assert.equal(s.pile, 1);
  });
});

describe('Maestro', () => {
  const charged = (plan) => {
    const s = playing(plan);
    s.charge = 1;
    return s;
  };

  test('fills up with right calls and says so once', () => {
    const s = playing([...Array.from({ length: 60 }, () => task(0)), later]);
    for (let i = 0; i < G.RULES.chargeHits - 1; i++) G.press(s, 0);
    assert.ok(s.charge < 1);
    assert.ok(!types(s).includes('charged'));
    G.press(s, 0);
    assert.equal(s.charge, 1);
    for (let i = 0; i < 10; i++) G.press(s, 0);
    assert.equal(s.charge, 1);
    assert.equal(s.events.filter((e) => e.type === 'charged').length, 1);
  });

  test('called before he is ready, he does nothing and nothing is lost', () => {
    const s = playing([task(0), later]);
    s.charge = 0.9;
    assert.equal(G.press(s, 'maestro'), false);
    assert.deepEqual([s.charge, s.pieces.length, s.wrongs, s.combo, s.lock], [0.9, 1, 0, 0, 0]);
    assert.deepEqual(types(s), ['notReady']);
  });

  test('hands out six jobs from the front, across pieces, whatever their kind', () => {
    const s = charged([task(2), { type: 'sheet', cells: [0, 1, 2] }, task(1), task(0), task(2), later]);
    assert.equal(G.press(s, 'maestro'), true);
    assert.equal(s.charge, 0);
    assert.deepEqual(s.pieces.map((p) => p.cells), [[2]], 'the seventh job is left');
    assert.deepEqual([s.combo, s.delegated, s.hits], [6, 6, 0]);
    const hits = s.events.filter((e) => e.type === 'hit');
    assert.deepEqual(hits.map((e) => [e.by, e.order]), [0, 1, 2, 3, 4, 5].map((i) => ['maestro', i]));
    assert.equal(s.events[0].type, 'maestro');
    assert.equal(s.events[0].cells, 6);
    assert.equal(s.score, 60 + G.RULES.sheetBonus);
  });

  test('takes a bite out of the deadline', () => {
    const s = charged([{ type: 'deadline', cells: [0, 1, 2, 0, 1, 2, 0, 1] }]);
    G.press(s, 'maestro');
    assert.deepEqual([s.pieces[0].done, s.pieces[0].cells.length], [6, 8]);
  });

  test('does not charge himself, and keeps the streak going', () => {
    const s = charged([...Array.from({ length: 9 }, () => task(0)), later]);
    G.press(s, 0);
    G.press(s, 0);
    s.charge = 1;
    G.press(s, 'maestro');
    assert.equal(s.charge, 0);
    assert.equal(s.combo, 8);
  });

  test('with nothing on the track he keeps his charge', () => {
    const s = charged([later]);
    assert.equal(G.press(s, 'maestro'), false);
    assert.equal(s.charge, 1);
  });

  test('gets the team out of a confusion', () => {
    const s = charged([task(0), task(1), later]);
    G.press(s, 2);
    assert.ok(s.lock > 0);
    assert.equal(G.press(s, 'maestro'), true);
    assert.deepEqual([s.lock, s.pieces.length], [0, 0]);
  });
});

describe('the days and the week', () => {
  test('a day ends when the deadline is dealt with: clean desk and perfect day are paid, the pile shrinks', () => {
    const s = playing([task(0), { at: 0.2, type: 'deadline', cells: [1] }]);
    s.pile = 3;
    G.press(s, 0);
    run(s, 0.3);
    G.press(s, 1);
    assert.equal(s.phase, 'play', 'the day closes on the next tick of the clock');
    G.step(s, DT);
    assert.equal(s.phase, 'dayEnd');
    const e = s.events.find((x) => x.type === 'dayEnd');
    assert.deepEqual([e.day, e.clean, e.perfect, e.relieved], [0, G.RULES.cleanDesk * 3, G.RULES.perfectDay, G.RULES.relief]);
    assert.equal(s.pile, 3 - G.RULES.relief);
    assert.equal(s.perfectDays, 1);
    assert.equal(s.score, 20 + G.RULES.deadlineBonus + e.clean + e.perfect);
  });

  test('a wrong call or a landing takes the perfect day away', () => {
    const wrong = playing([task(0), { at: 0.2, type: 'deadline', cells: [1] }]);
    G.press(wrong, 1);
    run(wrong, 0.6);
    G.press(wrong, 0);
    G.press(wrong, 1);
    G.step(wrong, DT);
    assert.equal(wrong.events.find((x) => x.type === 'dayEnd').perfect, 0);
    const landed = playing([task(0), { at: 8, type: 'deadline', cells: [1] }]);
    run(landed, 8.2);
    G.press(landed, 1);
    G.step(landed, DT);
    assert.equal(landed.events.find((x) => x.type === 'dayEnd').perfect, 0);
  });

  test('a deadline that reached the desk was missed: the day ends with no bonus and says so', () => {
    const s = playing([task(0), { at: 0.2, type: 'deadline', cells: [1, 2] }]);
    G.press(s, 0);
    const before = s.score;
    run(s, G.DAYS[0].bossTravel + 0.5);
    assert.equal(s.phase, 'dayEnd');
    assert.deepEqual([s.pile + G.RULES.relief, s.late], [3, true], 'three on the pile, one tidied overnight');
    const e = s.events.find((x) => x.type === 'dayEnd');
    assert.deepEqual([e.late, e.clean, e.perfect], [true, 0, 0]);
    assert.equal(s.score, before, 'nothing is paid for a desk that just got the deadline on it');
    // A job that lands is another matter: the day is still delivered if the deadline is beaten.
    const jobs = playing([task(0), { at: 8, type: 'deadline', cells: [1] }]);
    run(jobs, 8.2);
    G.press(jobs, 1);
    G.step(jobs, DT);
    const ok = jobs.events.find((x) => x.type === 'dayEnd');
    assert.deepEqual([ok.late, ok.clean, ok.perfect], [false, G.RULES.cleanDesk * (G.RULES.pileMax - 1), 0]);
    // And the next day starts with a clean record.
    run(s, G.RULES.dayEnd + 0.05);
    assert.deepEqual([s.phase, s.late], ['intro', false]);
  });

  test('the next day starts after the banner, with a new plan and the streak kept', () => {
    const s = playing([{ type: 'deadline', cells: [1] }]);
    s.combo = 11;
    G.press(s, 1);
    G.step(s, DT);
    assert.equal(s.phase, 'dayEnd');
    assert.equal(G.press(s, 0), false);
    run(s, G.RULES.dayEnd + 0.05);
    assert.deepEqual([s.phase, s.day, s.next, s.combo], ['intro', 1, 0, 12]);
    assert.equal(s.plan[s.plan.length - 1].cells.length, G.DAYS[1].boss);
  });

  test('Friday delivered is the end of the week: the game is won and stays won', () => {
    const s = playing([{ type: 'deadline', cells: [1] }], { day: 4 });
    G.press(s, 1);
    G.step(s, DT);
    const before = s.score;
    run(s, G.RULES.dayEnd + 0.05);
    assert.equal(s.phase, 'won');
    assert.equal(s.score, before + G.RULES.win);
    assert.equal(s.events.filter((e) => e.type === 'won').length, 1);
    const frozen = JSON.stringify(s);
    run(s, 5);
    G.press(s, 0);
    assert.equal(JSON.stringify(s), frozen);
    assert.deepEqual([G.summary(s).won, G.summary(s).day], [true, 4]);
  });
});

describe('pause', () => {
  test('a paused game is frozen: time and presses change nothing at all', () => {
    // During the banner, with work on the track, and with work already on the pile.
    for (const at of [1, 4, 9, 13]) {
      const s = G.createGame(77);
      G.start(s);
      run(s, at);
      G.setPaused(s, true);
      assert.equal(s.paused, true);
      const frozen = JSON.stringify(s);
      for (let i = 0; i < 2000; i++) {
        G.step(s, DT);
        if (i % 7 === 0) G.press(s, i % 3);
        if (i % 50 === 0) G.press(s, 'maestro');
      }
      assert.equal(JSON.stringify(s), frozen, `paused at ${at}s`);
      G.setPaused(s, false);
      G.step(s, DT);
      assert.notEqual(JSON.stringify(s), frozen, 'and it goes on from where it was');
    }
  });

  test('coming back from a pause, the work moves at once but calls wait a beat', () => {
    const s = playing([task(1), task(2), later]);
    s.charge = 1;
    run(s, 0.5);
    assert.equal(G.hidden(s), false);
    G.setPaused(s, true);
    assert.equal(G.hidden(s), true, 'a stopped game is not to be read');
    G.setPaused(s, false);
    assert.deepEqual([G.hidden(s), s.ready], [false, G.RULES.resume]);
    assert.ok(G.RULES.resume >= 0.5 && G.RULES.resume <= 1, 'long enough to cost something, short enough not to annoy');
    const pos = s.pieces[0].pos;
    const frozen = JSON.stringify({ ...s, events: [] });
    // Right and wrong calls, and Maestro: nothing happens, and nothing is held against the player.
    assert.equal(G.press(s, 1), false);
    assert.equal(G.press(s, 0), false);
    assert.equal(G.press(s, 'maestro'), false);
    assert.equal(JSON.stringify({ ...s, events: [] }), frozen);
    assert.deepEqual(s.events, []);
    run(s, G.RULES.resume - 0.05);
    assert.ok(s.pieces[0].pos > pos, 'the work did not wait');
    assert.equal(G.press(s, 1), false, 'still inside the beat');
    run(s, 0.1);
    assert.equal(s.ready, 0);
    assert.equal(G.press(s, 1), true);
    // Pausing again in the middle of the beat starts it over: there is no way round it.
    G.setPaused(s, true);
    G.setPaused(s, false);
    run(s, G.RULES.resume / 2);
    G.setPaused(s, true);
    G.setPaused(s, false);
    assert.equal(s.ready, G.RULES.resume);
    // Un-pausing a game that was not paused costs nothing.
    run(s, 1);
    G.setPaused(s, false);
    assert.equal(s.ready, 0);
  });

  test('pausing and resuming changes nothing of how the game unfolds', () => {
    const straight = G.createGame(9);
    const stopped = G.createGame(9);
    G.start(straight);
    G.start(stopped);
    for (let i = 0; i < 1500; i++) {
      G.step(straight, DT);
      if (i % 100 === 50) {
        G.setPaused(stopped, true);
        run(stopped, 3);
        G.setPaused(stopped, false);
      }
      G.step(stopped, DT);
    }
    assert.equal(JSON.stringify({ ...stopped, events: [] }), JSON.stringify({ ...straight, events: [] }));
  });
});

describe('the clock handed to the game', () => {
  test('a step that is not a positive, finite time is ignored', () => {
    const s = G.createGame(3);
    G.start(s);
    run(s, 3);
    const before = JSON.stringify(s);
    for (const dt of [0, -1, NaN, Infinity, -Infinity, undefined, null, '0.1']) G.step(s, dt);
    assert.equal(JSON.stringify(s), before);
  });

  test('a step that is too long is cut: a tab that slept does not jump the game forward', () => {
    const s = G.createGame(3);
    G.start(s);
    G.step(s, 3600);
    assert.equal(s.time, G.RULES.maxDt);
    assert.equal(s.phase, 'intro');
  });

  test('the game plays the same at 30, 60 and 144 frames a second', () => {
    const lasts = [30, 60, 144].map((fps) => {
      const s = G.createGame(5);
      G.start(s);
      let t = 0;
      while (s.phase !== 'over' && t < 60) {
        G.step(s, 1 / fps);
        t += 1 / fps;
      }
      return t;
    });
    for (const t of lasts) assert.ok(Math.abs(t - lasts[1]) < 0.25, String(lasts));
  });
});

describe('memory', () => {
  test('events nobody collects are dropped, oldest first', () => {
    const s = G.createGame(3);
    G.start(s);
    for (let i = 0; i < 60 * 20; i++) {
      G.press(s, i % 3);
      G.press(s, 'maestro');
      G.step(s, DT);
      assert.ok(s.events.length <= G.RULES.maxEvents);
    }
    assert.equal(s.events.length, G.RULES.maxEvents);
  });
});

describe('long sessions with every kind of player', () => {
  const players = {
    idle: () => idle(),
    masher: (r) => masher({ rate: 15 }, r),
    novice: (r) => person({ interval: 0.65, error: 0.14 }, r),
    good: (r) => person({ interval: 0.3, error: 0.04 }, r),
    sloppy: (r) => person({ interval: 0.25, error: 0.5 }, r),
  };

  for (const [name, make] of Object.entries(players)) {
    test(`${name}: the state stays sane on every step of 40 games`, () => {
      let steps = 0;
      for (let seed = 1; seed <= 40; seed++) {
        let lastScore = 0;
        const out = playOut(G, seed * 104729, make(dice(seed)), {
          watch(s) {
            steps++;
            for (const key of ['time', 'phaseTime', 'score', 'combo', 'bestCombo', 'pile', 'charge', 'lock', 'ready', 'hits', 'wrongs', 'landed', 'delegated', 'rng', 'next', 'nextId']) {
              assert.ok(Number.isFinite(s[key]), `${key} = ${s[key]}`);
            }
            assert.ok(Number.isInteger(s.score) && s.score >= lastScore, 'the score is whole and never goes down');
            lastScore = s.score;
            assert.ok(s.pile >= 0 && s.pile <= G.RULES.pileMax);
            assert.ok(s.charge >= 0 && s.charge <= 1);
            assert.ok(s.lock >= 0 && s.lock <= G.RULES.lock);
            assert.ok(s.combo >= 0 && s.combo <= s.bestCombo);
            assert.ok(s.day >= 0 && s.day < G.DAYS.length);
            // Bounded lists: what is on the track, and what waits for the screen.
            assert.ok(s.pieces.length <= 14, `${s.pieces.length} pieces on the track`);
            assert.ok(s.plan.length <= 80);
            let ahead = Infinity;
            for (const p of s.pieces) {
              // Nothing is ever outside the track, and the list is in the order of the track.
              assert.ok(p.pos >= 0 && p.pos < 1, `pos ${p.pos}`);
              assert.ok(p.pos <= ahead, 'a piece overtook another');
              ahead = p.pos;
              assert.ok(p.done >= 0 && p.done < p.cells.length, 'a finished piece is still on the track');
              assert.ok(p.speed > 0 && Number.isFinite(p.speed));
            }
            // Between days the track is empty. (A lost game keeps what was on it, for the last picture.)
            if (s.phase !== 'play' && s.phase !== 'over') assert.equal(s.pieces.length, 0, `pieces during ${s.phase}`);
          },
        });
        assert.ok(out.phase === 'over' || out.phase === 'won', `${name} seed ${seed}: the game ended (${out.phase})`);
        assert.ok(out.seconds <= 240, `a game never lasts more than four minutes: ${out.seconds}s`);
      }
      assert.ok(steps > 10000);
    });
  }
});

describe('what the end screen and the device keep', () => {
  test('the summary says how the game went', () => {
    const s = playing([task(0), task(1), task(2), later]);
    G.press(s, 0);
    G.press(s, 0);
    run(s, 1);
    G.press(s, 1);
    assert.deepEqual(G.summary(s), { score: 20, won: false, day: 0, bestCombo: 1, accuracy: 67, seconds: Math.round(s.time) });
    assert.equal(G.summary(G.createGame(1)).accuracy, 0);
  });

  test('the best score read from the device is a sane whole number or nothing', () => {
    assert.deepEqual(['0', '12340', '999999999'].map(G.parseBest), [0, 12340, 999999999]);
    for (const bad of [null, undefined, '', ' 12', '12 ', '-5', '1.5', '1e9', 'NaN', 'Infinity', '0x10', '<b>9</b>', '1234567890', 42, {}, '١٢٣']) {
      assert.equal(G.parseBest(bad), 0, String(bad));
    }
  });
});
