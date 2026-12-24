// server/routines.ts: the rules of work that repeats by itself. The latest moment a routine is
// owed, the next one, and whether one is due now. Every moment is on this computer's clock.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';

let app;
let R;
before(async () => {
  app = await startApp();
  R = await app.load('/server/routines.ts');
});
after(() => app.close());

/** A moment on the local clock. Months count from 1 here. */
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const routine = (over = {}) => ({ id: 'ro1', name: 'Morning', bot: 'lupa', task: 'Do it', project: '', every: 'day', time: '08:00', weekday: 1, monthDay: 1, on: true, catchUp: true, since: 0, claimed: 0, last: null, ...over });

describe('cleanTime', () => {
  test('an hour of the day is written with two digits each side', () => {
    assert.deepEqual(['8:5', '08:05', '23:59', '0:00'].map(R.cleanTime), ['08:05', '08:05', '23:59', '00:00']);
  });

  test('what is not an hour of the day is empty', () => {
    for (const bad of ['', '24:00', '12:60', '8', 'noon', '8:00:00', '-1:00', null, undefined, 800]) assert.equal(R.cleanTime(bad), '', String(bad));
  });
});

describe('lastSlot and nextSlot', () => {
  test('every day: today when the hour has passed, yesterday before it', () => {
    const r = routine();
    assert.equal(R.lastSlot(r, at(2026, 3, 10, 9, 0)), at(2026, 3, 10, 8, 0));
    assert.equal(R.lastSlot(r, at(2026, 3, 10, 7, 59)), at(2026, 3, 9, 8, 0));
    assert.equal(R.lastSlot(r, at(2026, 3, 10, 8, 0)), at(2026, 3, 10, 8, 0), 'the exact minute counts');
    assert.equal(R.nextSlot(r, at(2026, 3, 10, 8, 0)), at(2026, 3, 11, 8, 0));
    assert.equal(R.nextSlot(r, at(2026, 3, 10, 7, 0)), at(2026, 3, 10, 8, 0));
  });

  test('Monday to Friday skips the weekend', () => {
    const r = routine({ every: 'weekdays' });
    // 14 March 2026 is a Saturday.
    assert.equal(new Date(at(2026, 3, 14)).getDay(), 6);
    assert.equal(R.lastSlot(r, at(2026, 3, 14, 12, 0)), at(2026, 3, 13, 8, 0));
    assert.equal(R.lastSlot(r, at(2026, 3, 15, 12, 0)), at(2026, 3, 13, 8, 0));
    assert.equal(R.nextSlot(r, at(2026, 3, 13, 9, 0)), at(2026, 3, 16, 8, 0));
  });

  test('once a week works on its day only', () => {
    const r = routine({ every: 'week', weekday: 5, time: '17:00' });
    assert.equal(R.lastSlot(r, at(2026, 3, 14, 12, 0)), at(2026, 3, 13, 17, 0));
    assert.equal(R.lastSlot(r, at(2026, 3, 13, 16, 0)), at(2026, 3, 6, 17, 0));
    assert.equal(R.nextSlot(r, at(2026, 3, 13, 17, 0)), at(2026, 3, 20, 17, 0));
  });

  test('once a month on its day; a shorter month uses its last day', () => {
    const first = routine({ every: 'month', monthDay: 1, time: '09:00' });
    assert.equal(R.lastSlot(first, at(2026, 3, 10, 12, 0)), at(2026, 3, 1, 9, 0));
    assert.equal(R.nextSlot(first, at(2026, 3, 10, 12, 0)), at(2026, 4, 1, 9, 0));
    const last = routine({ every: 'month', monthDay: 31, time: '09:00' });
    assert.equal(R.lastSlot(last, at(2026, 3, 10, 12, 0)), at(2026, 2, 28, 9, 0), 'February has 28 days in 2026');
    assert.equal(R.nextSlot(last, at(2026, 4, 1, 0, 0)), at(2026, 4, 30, 9, 0), 'April has 30 days');
    assert.equal(R.nextSlot(last, at(2028, 2, 1, 0, 0)), at(2028, 2, 29, 9, 0), 'a leap year');
  });

  test('the year turns without losing a day', () => {
    const r = routine();
    assert.equal(R.nextSlot(r, at(2026, 12, 31, 9, 0)), at(2027, 1, 1, 8, 0));
    assert.equal(R.lastSlot(r, at(2027, 1, 1, 7, 0)), at(2026, 12, 31, 8, 0));
  });
});

describe('dueSlot', () => {
  const now = at(2026, 3, 10, 8, 2);
  const slot = at(2026, 3, 10, 8, 0);

  test('due when its moment came and nobody took it', () => {
    assert.equal(R.dueSlot(routine(), now), slot);
  });

  test('not due when it is off', () => {
    assert.equal(R.dueSlot(routine({ on: false }), now), 0);
  });

  test('the same moment is never handed twice', () => {
    assert.equal(R.dueSlot(routine({ claimed: slot }), now), 0);
    assert.equal(R.dueSlot(routine({ claimed: slot }), at(2026, 3, 11, 8, 0)), at(2026, 3, 11, 8, 0), 'the next day is a new moment');
  });

  test('a routine made after the hour owes nothing from before it existed', () => {
    assert.equal(R.dueSlot(routine({ since: at(2026, 3, 10, 8, 1) }), now), 0);
    assert.equal(R.dueSlot(routine({ since: at(2026, 3, 10, 7, 0) }), now), slot);
  });

  test('a moment missed while closed is done once on opening, the latest only', () => {
    const late = at(2026, 3, 17, 14, 0);
    assert.equal(R.dueSlot(routine({ claimed: at(2026, 3, 9, 8, 0) }), late), at(2026, 3, 17, 8, 0));
  });

  test('without catching up, a moment that passed long ago is skipped', () => {
    const r = routine({ catchUp: false });
    assert.equal(R.dueSlot(r, at(2026, 3, 10, 8, 14)), slot, 'still inside the tolerance');
    assert.equal(R.dueSlot(r, at(2026, 3, 10, 8, 16)), 0);
    assert.equal(R.dueSlot(r, at(2026, 3, 10, 14, 0)), 0);
  });
});

describe('shapeRoutine and storedRoutine', () => {
  test('what the owner did not say gets a safe value', () => {
    const s = R.shapeRoutine({ bot: 'lupa', task: '  Read the   orders\nand answer  ', time: '7:30' });
    assert.deepEqual(s, { name: 'Read the orders and answer', bot: 'lupa', task: 'Read the   orders\nand answer', project: '', every: 'day', time: '07:30', weekday: 1, monthDay: 1, on: true, catchUp: true });
  });

  test('values out of range fall back instead of going through', () => {
    const s = R.shapeRoutine({ bot: 'lupa', task: 'x', time: '08:00', every: 'hourly', weekday: 9, monthDay: 40, on: false, catchUp: false });
    assert.deepEqual([s.every, s.weekday, s.monthDay, s.on, s.catchUp], ['day', 1, 1, false, false]);
  });

  test('a record that is not a routine is refused', () => {
    for (const bad of [null, 'text', [], {}, { id: 'ro1', bot: 'lupa', task: 'x' }, { id: '../x', bot: 'lupa', task: 'x', time: '08:00' }, { id: 'ro1', bot: '', task: 'x', time: '08:00' }]) assert.equal(R.storedRoutine(bad), null, JSON.stringify(bad));
  });

  test('a good record keeps how its last run went', () => {
    const r = R.storedRoutine({ id: 'ro1', bot: 'lupa', task: 'x', time: '08:00', since: 5, claimed: 7, last: { at: 9, ok: true, session: 's', summary: 'fine', waiting: false, extra: 1 } });
    assert.deepEqual([r.since, r.claimed, r.last], [5, 7, { at: 9, ok: true, session: 's', summary: 'fine', waiting: false }]);
  });
});

describe('rescheduled', () => {
  test('only the day and the hour count', () => {
    const a = routine();
    assert.equal(R.rescheduled(a, routine({ name: 'Other', task: 'Else', on: false })), false);
    for (const change of [{ time: '09:00' }, { every: 'week' }, { weekday: 3 }, { monthDay: 9 }]) assert.equal(R.rescheduled(a, routine(change)), true, JSON.stringify(change));
  });
});
