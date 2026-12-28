// server/phone-tasks.ts: the rules of a task asked from the phone. What is accepted as a task,
// how many may wait, what time alone changes, and that a task goes through each moment once.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { startApp, tempHome } from '../helpers/app.mjs';

let app;
let P;
before(async () => {
  app = await startApp();
  P = await app.load('/server/phone-tasks.ts');
});
after(() => app.close());

const NOW = new Date(2026, 4, 12, 20, 0).getTime();
const MIN = 60_000;
const HOUR = 3_600_000;
let n = 0;
const task = (over = {}) => ({ id: `pt${String(++n).padStart(12, '0')}`, bot: 'lupa', botName: 'Lupa', task: 'Do the weekly report', created: NOW, state: 'waiting', claimed: 0, started: 0, ended: 0, ok: false, why: '', result: '', session: '', ...over });
const SESSION = '11111111-2222-3333-4444-555555555555';
const store = () => {
  const file = path.join(tempHome('kodebots-phone-'), 'config', 'phone-tasks.json');
  return { file, line: new P.PhoneTaskStore(file), disk: () => JSON.parse(readFileSync(file, 'utf8')) };
};

describe('the text of a task', () => {
  test('is plain text: line breaks and tabs stay, the invisible rest goes', () => {
    assert.equal(P.cleanAsk('  Do this:\r\n- one\r- two\n\tthree  '), 'Do this:\n- one\n- two\n\tthree');
    assert.equal(P.cleanAsk('a\u0000b\u0007c\u001bd\u007fe\u0085f'), 'abcdef');
    assert.equal(P.cleanAsk('pay \u202eecioffo\u202c now\u2066x\u2069\u200f\ufeff'), 'pay ecioffo nowx', 'no text is shown in another order than written');
    assert.equal(P.cleanAsk('line\u2028sep\u2029para'), 'line\nsep\npara', 'the other ways of breaking a line become a plain line break');
  });

  test('what is not text is empty', () => {
    for (const bad of [null, undefined, 7, true, ['do it'], { task: 'do it' }, '', '   \n\t ']) assert.equal(P.cleanAsk(bad), '', JSON.stringify(bad));
  });
});

describe('a record read from the file', () => {
  test('is kept only when it is a task, and nothing in it is trusted as written', () => {
    const good = task({ state: 'done', ok: true, result: 'x'.repeat(P.RESULT_MAX + 500), session: SESSION, botName: ' Lupa \n the  second ', why: 'nonsense' });
    const read = P.storedTask(JSON.parse(JSON.stringify(good)));
    assert.equal(read.result.length, P.RESULT_MAX);
    assert.deepEqual([read.botName, read.why, read.session, read.ok], ['Lupa the second', '', SESSION, true]);
    for (const bad of [null, 'text', [], {}, { ...good, id: '../x' }, { ...good, id: 'pt123' }, { ...good, bot: '../../config' }, { ...good, bot: 'Has Space' }, { ...good, task: '' }, { ...good, task: 7 }, { ...good, state: 'running' }, { ...good, created: 'yesterday' }, { ...good, created: -5 }]) {
      assert.equal(P.storedTask(bad), null, JSON.stringify(bad)?.slice(0, 80));
    }
    assert.equal(P.storedTask({ ...good, session: '../../sessions/x' }).session, '', 'a session that is not one is dropped');
    assert.equal(P.storedTask({ ...good, ok: 'yes' }).ok, false);
  });
});

describe('how many may be asked', () => {
  test('no more than the limit may wait at once, counting the ones a window took and has not begun', () => {
    const waiting = Array.from({ length: P.MAX_WAITING - 1 }, () => task({ created: NOW - 2 * HOUR }));
    assert.equal(P.canAsk(waiting, NOW), '');
    assert.equal(P.canAsk([...waiting, task({ created: NOW - 2 * HOUR, state: 'working', claimed: NOW })], NOW), 'full');
    assert.equal(P.canAsk([...waiting, task({ created: NOW - 2 * HOUR, state: 'working', claimed: NOW, started: NOW })], NOW), '', 'one that began left the line');
    assert.equal(P.canAsk([...waiting, task({ created: NOW - 2 * HOUR, state: 'done' })], NOW), '');
  });

  test('no more than the limit in any stretch of one hour, whatever became of them', () => {
    const done = Array.from({ length: P.MAX_HOUR }, (_, i) => task({ created: NOW - 59 * MIN + i, state: i % 2 ? 'done' : 'failed' }));
    assert.equal(P.canAsk(done, NOW), 'hour');
    assert.equal(P.canAsk(done.slice(1), NOW), '');
    assert.equal(P.canAsk(done, NOW + 2 * MIN), '', 'the oldest one left the hour');
  });

  test('what is remembered is always more than what the hour allows, so the limit cannot be forgotten', () => {
    assert.ok(P.KEEP > P.MAX_HOUR);
    assert.ok(P.MAX_WAITING <= P.MAX_HOUR);
  });
});

describe('what time alone changes', () => {
  const none = new Set();

  test('a task nobody took in half a day is not started later by surprise', () => {
    const [fresh, old] = P.sweep([task({ created: NOW - P.WAIT_MS + MIN }), task({ created: NOW - P.WAIT_MS - MIN })], NOW, none).sort((a, b) => b.created - a.created);
    assert.equal(fresh.state, 'waiting');
    assert.deepEqual([old.state, old.why, old.ended], ['failed', 'expired', NOW]);
  });

  test('a task a window took and never started goes back to the line', () => {
    const [soon, late] = P.sweep([task({ state: 'working', claimed: NOW - P.CLAIM_MS + 1000 }), task({ state: 'working', claimed: NOW - P.CLAIM_MS - 1000, created: NOW - 1 })], NOW, none).sort((a, b) => b.created - a.created);
    assert.equal(soon.state, 'working');
    assert.deepEqual([late.state, late.claimed, late.started], ['waiting', 0, 0]);
  });

  test('a task that says it is being worked on, with no run going on, ended when the app closed', () => {
    const a = task({ state: 'working', claimed: NOW - HOUR, started: NOW - HOUR });
    const b = task({ state: 'working', claimed: NOW - HOUR, started: NOW - HOUR, created: NOW - 1 });
    const out = P.sweep([a, b], NOW, new Set([b.id]));
    assert.deepEqual(out.map((p) => [p.id, p.state, p.why]).sort(), [[a.id, 'failed', 'closed'], [b.id, 'working', '']].sort());
    assert.equal(out.find((p) => p.id === a.id).started > 0, true, 'it never goes back to the line: it must not run twice');
  });

  test('old tasks are forgotten, the newest stay, and one that waits or works is never dropped', () => {
    const week = P.KEEP_MS;
    const old = task({ created: NOW - week - MIN, state: 'done' });
    const many = Array.from({ length: P.KEEP + 5 }, (_, i) => task({ created: NOW - HOUR * 24 + i, state: 'done' }));
    const out = P.sweep([old, ...many], NOW, none);
    assert.equal(out.length, P.KEEP);
    assert.ok(!out.some((p) => p.id === old.id));
    assert.equal(out.at(-1).id, many.at(-1).id);
  });
});

describe('the line on disk', () => {
  test('an empty line writes no file; a task asked is kept where it was told', async () => {
    const { file, line, disk } = store();
    assert.deepEqual(await line.list(NOW), []);
    assert.equal(existsSync(file), false);
    const made = await line.ask('lupa', 'Lupa', 'Do the weekly report', NOW);
    assert.match(made.id, P.PHONE_TASK_ID);
    assert.deepEqual(disk(), [{ id: made.id, bot: 'lupa', botName: 'Lupa', task: 'Do the weekly report', created: NOW, state: 'waiting', claimed: 0, started: 0, ended: 0, ok: false, why: '', result: '', session: '' }]);
  });

  test('past the limits a task is refused and nothing is written', async () => {
    const { file, line, disk } = store();
    for (let i = 0; i < P.MAX_WAITING; i++) assert.equal(typeof (await line.ask('lupa', 'Lupa', `task ${i}`, NOW + i)), 'object');
    const before = readFileSync(file, 'utf8');
    assert.equal(await line.ask('lupa', 'Lupa', 'one more', NOW + 10), 'full');
    assert.equal(P.canAsk((await line.peek(NOW + 10)).list, NOW + 10), 'full');
    assert.equal(readFileSync(file, 'utf8'), before);
    assert.equal(disk().length, P.MAX_WAITING);
  });

  test('a task is handed to one asker, begins once and ends once', async () => {
    const { line } = store();
    const made = await line.ask('lupa', 'Lupa', 'Do it', NOW);
    assert.equal(await line.begin(made.id, 'lupa', NOW), false, 'not before a window took it');
    const [a, b] = [await line.claim(made.id, NOW + 1), await line.claim(made.id, NOW + 2)];
    assert.deepEqual([a?.id, b], [made.id, null]);
    assert.equal(await line.taken(made.id, 'tinta', NOW + 3), null, 'only for the bot it was asked of');
    assert.equal((await line.taken(made.id, 'lupa', NOW + 3)).task, 'Do it');
    assert.equal(await line.begin(made.id, 'tinta', NOW + 3), false);
    assert.equal(await line.begin(made.id, 'lupa', NOW + 3), true);
    assert.equal(await line.begin(made.id, 'lupa', NOW + 4), false, 'a second start is refused');
    assert.equal(await line.taken(made.id, 'lupa', NOW + 4), null);
    await line.finish(made.id, { ok: true, result: 'Here it is.', session: SESSION, needs: false }, NOW + 5);
    const [done] = await line.list(NOW + 6);
    assert.deepEqual([done.state, done.ok, done.result, done.session, done.ended], ['done', true, 'Here it is.', SESSION, NOW + 5]);
    await line.finish(made.id, { ok: false, result: 'again', session: SESSION, needs: false }, NOW + 7);
    assert.equal((await line.list(NOW + 8))[0].result, 'Here it is.', 'a second ending changes nothing');
    assert.equal(await line.claim(made.id, NOW + 9), null, 'and it is never taken again');
  });

  test('a run that never began cannot report: an id alone is not enough', async () => {
    const { line } = store();
    const made = await line.ask('lupa', 'Lupa', 'Do it', NOW);
    await line.finish(made.id, { ok: true, result: 'planted', session: SESSION, needs: false }, NOW + 1);
    assert.deepEqual([(await line.list(NOW + 2))[0].state, (await line.list(NOW + 2))[0].result], ['waiting', '']);
    await line.claim(made.id, NOW + 3);
    await line.finish(made.id, { ok: true, result: 'planted', session: SESSION, needs: false }, NOW + 4);
    assert.equal((await line.list(NOW + 5))[0].result, '');
  });

  test('a task taken and not begun goes back when the reason passes, and ends when it does not', async () => {
    const { line } = store();
    const a = await line.ask('lupa', 'Lupa', 'First', NOW);
    const b = await line.ask('lupa', 'Lupa', 'Second', NOW + 1);
    await line.claim(a.id, NOW + 2);
    await line.claim(b.id, NOW + 2);
    await line.release(a.id, NOW + 3);
    await line.refuse(b.id, 'The limit of today was reached.', NOW + 3);
    const [first, second] = await line.list(NOW + 4);
    assert.deepEqual([first.state, first.claimed], ['waiting', 0]);
    assert.deepEqual([second.state, second.result, second.why], ['failed', 'The limit of today was reached.', '']);
    await line.refuse(a.id, 'bot', NOW + 5);
    assert.deepEqual([(await line.list(NOW + 6))[0].why, (await line.list(NOW + 6))[0].result], ['bot', '']);
  });

  test('a run that began is not sent back to the line or ended by a refusal', async () => {
    const { line } = store();
    const made = await line.ask('lupa', 'Lupa', 'Do it', NOW);
    await line.claim(made.id, NOW);
    await line.begin(made.id, 'lupa', NOW);
    await line.release(made.id, NOW + 1);
    await line.refuse(made.id, 'no', NOW + 1);
    await line.cancelWaiting('off', NOW + 1);
    assert.deepEqual([(await line.list(NOW + 2))[0].state, (await line.list(NOW + 2))[0].started], ['working', NOW]);
  });

  test('a task that stopped for the owner follows its conversation: it goes on with a yes and ends with a no', async () => {
    const { line } = store();
    const made = await line.ask('lupa', 'Lupa', 'Search it', NOW);
    await line.claim(made.id, NOW);
    await line.begin(made.id, 'lupa', NOW);
    await line.finish(made.id, { ok: true, result: 'I was refused the search.', session: SESSION, needs: true }, NOW + 1);
    assert.equal((await line.list(NOW + 2))[0].state, 'needs');
    assert.equal(await line.resume('99999999-2222-3333-4444-555555555555', NOW + 3), '', 'another conversation is not this task');
    assert.equal(await line.resume('', NOW + 3), '');
    assert.equal(await line.resume(SESSION, NOW + 3), made.id);
    assert.equal((await line.list(NOW + 4))[0].state, 'working');
    assert.equal(await line.resume(SESSION, NOW + 4), '', 'only while it waits for the owner');
    await line.finish(made.id, { ok: true, result: 'Found it.', session: SESSION, needs: true }, NOW + 5);
    await line.settle(['other', SESSION], NOW + 6);
    const [end] = await line.list(NOW + 7);
    assert.deepEqual([end.state, end.result], ['done', 'Found it.']);
    assert.equal(await line.resume(SESSION, NOW + 8), '', 'a finished task is not opened again by its conversation');
  });

  test('what still waits is ended when the owner turns the tasks off or changes the address', async () => {
    const { line } = store();
    const a = await line.ask('lupa', 'Lupa', 'First', NOW);
    await line.ask('lupa', 'Lupa', 'Second', NOW + 1);
    await line.claim(a.id, NOW + 2);
    await line.cancelWaiting('address', NOW + 3);
    assert.deepEqual((await line.list(NOW + 4)).map((p) => [p.state, p.why]), [['failed', 'address'], ['failed', 'address']]);
    assert.equal(await line.begin(a.id, 'lupa', NOW + 5), false, 'the window that took one cannot start it any more');
  });

  test('a waiting task whose bot is gone ends saying so; the others are what a window is offered', async () => {
    const { line } = store();
    await line.ask('lupa', 'Lupa', 'Stays', NOW);
    await line.ask('ghost', 'Ghost', 'Goes', NOW + 1);
    const waiting = await line.dropFor((bot) => bot === 'ghost', NOW + 2);
    assert.deepEqual(waiting.map((p) => p.task), ['Stays']);
    assert.deepEqual((await line.list(NOW + 3)).map((p) => [p.state, p.why]), [['waiting', ''], ['failed', 'bot']]);
  });

  test('an app that closed in the middle: the task ends as closed and is not run again', async () => {
    const { file, line } = store();
    const made = await line.ask('lupa', 'Lupa', 'Long work', NOW);
    await line.claim(made.id, NOW);
    await line.begin(made.id, 'lupa', NOW);
    // The same file read by an app that just started: no run is going on in it.
    const next = new P.PhoneTaskStore(file);
    const [p] = await next.list(NOW + 10 * MIN);
    assert.deepEqual([p.state, p.why, p.ended], ['failed', 'closed', NOW + 10 * MIN]);
    assert.equal(await next.claim(made.id, NOW + 11 * MIN), null);
    assert.equal(await next.begin(made.id, 'lupa', NOW + 11 * MIN), false);
    await next.finish(made.id, { ok: true, result: 'late', session: SESSION, needs: false }, NOW + 12 * MIN);
    assert.equal((await next.list(NOW + 13 * MIN))[0].result, '');
  });

  test('an app that closed after a window took a task and before it began: the task waits again, once', async () => {
    const { file, line } = store();
    const made = await line.ask('lupa', 'Lupa', 'Not begun', NOW);
    await line.claim(made.id, NOW);
    const next = new P.PhoneTaskStore(file);
    assert.equal((await next.list(NOW + 1000))[0].state, 'working', 'still the first window\'s for a moment');
    assert.equal((await next.list(NOW + P.CLAIM_MS + 1000))[0].state, 'waiting');
    assert.equal((await next.claim(made.id, NOW + P.CLAIM_MS + 2000)).id, made.id);
    assert.equal(await next.claim(made.id, NOW + P.CLAIM_MS + 3000), null);
  });

  test('looking at the line writes nothing, and says when time changed what is on disk', async () => {
    const { file, line } = store();
    assert.deepEqual(await line.peek(NOW), { list: [], stale: false });
    assert.equal(existsSync(file), false);
    const made = await line.ask('lupa', 'Lupa', 'Look at me', NOW);
    const before = readFileSync(file, 'utf8');
    const now = await line.peek(NOW + 1000);
    assert.deepEqual([now.list.map((p) => p.id), now.stale], [[made.id], false]);
    const later = await line.peek(NOW + P.WAIT_MS + 1000);
    assert.deepEqual([later.list[0].state, later.list[0].why, later.stale], ['failed', 'expired', true]);
    assert.equal(readFileSync(file, 'utf8'), before, 'not written by a look');
    await line.list(NOW + P.WAIT_MS + 1000);
    assert.equal((await line.peek(NOW + P.WAIT_MS + 2000)).stale, false, 'kept by the next change, with the moment it ended');
    assert.equal(JSON.parse(readFileSync(file, 'utf8'))[0].ended, NOW + P.WAIT_MS + 1000);
    assert.deepEqual(readdirSync(path.dirname(file)), ['phone-tasks.json'], 'no half-written file is left beside it');
  });

  test('a file that is not a list of tasks is an empty line, and nothing in it is started', async () => {
    const { file, line } = store();
    await line.ask('lupa', 'Lupa', 'Real', NOW);
    writeFileSync(file, '{not json', 'utf8');
    assert.deepEqual(await line.list(NOW), []);
    writeFileSync(file, JSON.stringify([null, 'x', { id: '../../mcps', bot: 'lupa', task: 'x', state: 'waiting', created: NOW }, { id: 'pt0000000000aa', bot: 'lupa', task: 'ok', state: 'waiting', created: NOW }]), 'utf8');
    assert.deepEqual((await line.list(NOW)).map((p) => p.id), ['pt0000000000aa']);
  });

  test('a window is open only while it keeps reading the line', () => {
    const { line } = store();
    assert.equal(line.windowOpen(NOW), false);
    line.sawWindow(NOW);
    assert.equal(line.windowOpen(NOW + P.WINDOW_MS - 1), true);
    assert.equal(line.windowOpen(NOW + P.WINDOW_MS + 1), false);
  });
});
