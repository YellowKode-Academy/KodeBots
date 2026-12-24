// Routines: work that repeats by itself. The server keeps the hours where a bot cannot write,
// hands each moment to one window only, and is told by the run itself how it went.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertClientError, boot } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
});
after(() => app.close());

const file = () => path.join(app.home, 'config', 'routines.json');
const onDisk = () => JSON.parse(readFileSync(file(), 'utf8'));
const list = async () => (await app.call('GET', 'routines')).json;
const make = async (over = {}) => {
  const res = await app.call('POST', 'routines', { bot: 'lupa', task: 'Read the orders and say which need an answer today.', every: 'day', time: '08:00', ...over });
  assert.equal(res.status, 200, res.text);
  return res.json;
};
/** Makes a routine owe its latest moment, as if it had existed since long ago. */
const makeOwed = (id) => writeFileSync(file(), JSON.stringify(onDisk().map((r) => (r.id === id ? { ...r, since: 0, claimed: 0 } : r))), 'utf8');
const remove = (id) => app.call('DELETE', `routines/${id}`);

describe('creating and listing', () => {
  test('no routines is an empty list', async () => {
    assert.deepEqual(await list(), []);
  });

  test('a new routine is kept in the config folder, with its next moment told', async () => {
    const made = await make({ name: 'Morning orders' });
    assert.match(made.id, /^ro[0-9a-f-]{10}$/);
    assert.deepEqual([made.name, made.bot, made.every, made.time, made.on, made.catchUp, made.due, made.last], ['Morning orders', 'lupa', 'day', '08:00', true, true, false, null]);
    assert.ok(made.next > Date.now() && made.next - Date.now() <= 24 * 3_600_000 + 60_000, 'the next moment is within a day');
    assert.equal(new Date(made.next).getHours(), 8);
    assert.ok(existsSync(file()));
    assert.equal(onDisk()[0].id, made.id);
    for (const place of ['bots', 'vault']) assert.ok(!existsSync(path.join(app.home, place, 'routines.json')), `nothing in ${place}`);
    assert.match(app.diary(), /created the routine: Morning orders/);
    await remove(made.id);
  });

  test('a routine with no name is called by the start of its task', async () => {
    const made = await make();
    assert.equal(made.name, 'Read the orders and say which need an answer today.');
    await remove(made.id);
  });

  test('a routine just made does not owe the hour that already passed today', async () => {
    const made = await make({ time: '00:00' });
    assert.equal((await list()).find((r) => r.id === made.id).due, false);
    await remove(made.id);
  });
});

describe('what is refused', () => {
  test('an unknown bot, an empty task and an hour that does not exist', async () => {
    for (const [label, body] of [
      ['unknown bot', { bot: 'nobody', task: 'x', time: '08:00' }],
      ['empty task', { bot: 'lupa', task: '   ', time: '08:00' }],
      ['no hour', { bot: 'lupa', task: 'x' }],
      ['bad hour', { bot: 'lupa', task: 'x', time: '25:00' }],
    ]) {
      const res = await app.call('POST', 'routines', body);
      assertClientError(res, app.home, label);
    }
    assert.deepEqual(await list(), []);
  });

  test('changing or deleting a routine that does not exist', async () => {
    assertClientError(await app.call('PUT', 'routines/ro0000000000', { on: false }), app.home, 'PUT');
    assertClientError(await remove('ro0000000000'), app.home, 'DELETE');
    assert.deepEqual((await app.call('POST', 'routines/ro0000000000/claim', {})).json, { taken: false });
  });

  test('a project that does not exist is left out, not kept', async () => {
    const made = await make({ project: 'no-such-project' });
    assert.equal(made.project, '');
    await remove(made.id);
  });

  test('there is a most allowed number of routines', async () => {
    const ids = [];
    for (let i = 0; i < 40; i++) ids.push((await make({ name: `R${i}` })).id);
    const res = await app.call('POST', 'routines', { bot: 'lupa', task: 'one more', time: '08:00' });
    assertClientError(res, app.home, 'the 41st');
    assert.match(res.json.error, /40 routines/);
    for (const id of ids) await remove(id);
    assert.deepEqual(await list(), []);
  });
});

describe('changing', () => {
  test('a change sends only what changed', async () => {
    const made = await make({ name: 'Keep me', every: 'week', weekday: 5, time: '17:00', catchUp: false });
    const res = await app.call('PUT', `routines/${made.id}`, { on: false });
    assert.equal(res.status, 200);
    const now = (await list()).find((r) => r.id === made.id);
    assert.deepEqual([now.name, now.every, now.weekday, now.time, now.catchUp, now.on, now.next], ['Keep me', 'week', 5, '17:00', false, false, 0]);
    await remove(made.id);
  });

  test('turned on again or given a new hour, it owes nothing from before', async () => {
    const made = await make({ time: '00:00' });
    makeOwed(made.id);
    assert.equal((await list())[0].due, true);
    await app.call('PUT', `routines/${made.id}`, { on: false });
    assert.equal((await list())[0].due, false, 'off is never due');
    await app.call('PUT', `routines/${made.id}`, { on: true });
    assert.equal((await list())[0].due, false, 'turned on after the hour');
    makeOwed(made.id);
    await app.call('PUT', `routines/${made.id}`, { time: '00:01' });
    assert.equal((await list())[0].due, false, 'a new hour starts from now');
    makeOwed(made.id);
    await app.call('PUT', `routines/${made.id}`, { name: 'Only the name' });
    assert.equal((await list())[0].due, true, 'a new name changes no moment');
    await remove(made.id);
  });
});

describe('the moment of a routine', () => {
  test('is handed to one asker only', async () => {
    const made = await make({ time: '00:00', name: 'Once only' });
    makeOwed(made.id);
    const [a, b] = await Promise.all([app.call('POST', `routines/${made.id}/claim`, {}), app.call('POST', `routines/${made.id}/claim`, {})]);
    assert.deepEqual([a.json.taken, b.json.taken].sort(), [false, true]);
    assert.equal((a.json.routine ?? b.json.routine).id, made.id);
    assert.equal((await list())[0].due, false);
    assert.equal((await app.call('POST', `routines/${made.id}/claim`, {})).json.taken, false);
    assert.match(app.diary(), /The time of the routine "Once only" came and it was handed to Lupa\./);
    await remove(made.id);
  });

  test('a routine whose bot is gone is told so and is never due', async () => {
    await app.call('POST', 'bots', { name: 'Passageiro' });
    const made = await make({ bot: 'passageiro', time: '00:00' });
    makeOwed(made.id);
    await app.call('DELETE', 'bots/passageiro');
    const now = (await list())[0];
    assert.deepEqual([now.botGone, now.due, now.next], [true, false, 0]);
    assert.equal((await app.call('POST', `routines/${made.id}/claim`, {})).json.taken, false);
    await remove(made.id);
  });
});

describe('a run of a routine', () => {
  test('tells the routine how it went and where the conversation is', async () => {
    const made = await make({ name: 'Reported' });
    app.fake.script([{ match: 'Read the orders', text: 'Two orders need an answer today.' }]);
    const r = await app.run({ bot: 'lupa', task: made.task, routine: made.id });
    const done = r.events.find((e) => e.t === 'done');
    assert.equal(done.ok, true);
    const { last } = (await list())[0];
    assert.equal(last.ok, true);
    assert.equal(last.waiting, false);
    assert.equal(last.summary, 'Two orders need an answer today.');
    assert.equal(last.session, r.events.find((e) => e.t === 'session').id);
    assert.ok(Math.abs(last.at - Date.now()) < 60_000);
    await remove(made.id);
  });

  test('a bot that stops to ask for the owner leaves the routine waiting', async () => {
    const made = await make({ name: 'Needs me' });
    app.fake.script([{ match: 'Read the orders', text: 'I cannot go on.\n\n```ajuda\n{"motivo":"The store asks for a login.","o_que_fazer":"Log in and tell me."}\n```' }]);
    await app.run({ bot: 'lupa', task: made.task, routine: made.id });
    const { last } = (await list())[0];
    assert.equal(last.waiting, true);
    assert.equal(last.summary, 'The store asks for a login.');
    await remove(made.id);
  });

  test('a run that could not start is told too, in plain words', async () => {
    const made = await make({ name: 'Refused' });
    const r = await app.run({ bot: 'nobody', task: made.task, routine: made.id });
    assert.equal(r.status, 404);
    const { last } = (await list())[0];
    assert.deepEqual([last.ok, last.session, last.waiting], [false, '', false]);
    assert.equal(last.summary, r.json.error);
    await remove(made.id);
  });

  test('a run that names no routine, or one that does not exist, changes none', async () => {
    const made = await make({ name: 'Untouched' });
    app.fake.script([{ match: 'Read the orders', text: 'done' }]);
    await app.run({ bot: 'lupa', task: made.task });
    await app.run({ bot: 'lupa', task: made.task, routine: 'ro0000000000' });
    await app.run({ bot: 'lupa', task: made.task, routine: '../../mcps' });
    assert.equal((await list())[0].last, null);
    await remove(made.id);
  });
});

describe('deleting', () => {
  test('goes to the trash with a trace, and comes back turned off', async () => {
    const made = await make({ name: 'Comes back', time: '06:30' });
    assert.equal((await remove(made.id)).status, 200);
    assert.deepEqual(await list(), []);
    assert.match(app.diary(), /deleted the routine: Comes back \(it is in the trash as rotina-/);
    const entry = (await app.call('GET', 'trash')).json.find((e) => e.kind === 'routine');
    assert.deepEqual([entry.label, entry.restorable], ['Comes back', true]);
    const back = await app.call('POST', 'trash', { name: entry.name });
    assert.equal(back.status, 200);
    assert.deepEqual([back.json.label, back.json.view], ['Comes back', 'routines']);
    const [now] = await list();
    assert.deepEqual([now.id, now.name, now.time, now.on], [made.id, 'Comes back', '06:30', false]);
    assert.ok(!app.trash().includes(entry.name));
    await remove(made.id);
  });
});

describe('a file written by hand', () => {
  test('records that are not routines are left out instead of breaking the list', async () => {
    const good = await make({ name: 'Good' });
    writeFileSync(file(), JSON.stringify([...onDisk(), null, 'text', { id: '../x', bot: 'lupa', task: 'x', time: '08:00' }, { id: 'ro2', bot: 'lupa', task: '', time: '08:00' }]), 'utf8');
    assert.deepEqual((await list()).map((r) => r.name), ['Good']);
    writeFileSync(file(), '{not json', 'utf8');
    assert.deepEqual(await list(), []);
  });
});
