// Asking a bot for a task from the phone and reading the result there. The phone only asks: the
// server keeps the line where no bot writes, hands each task to one open window, and the run
// itself tells the phone how it went. Sending tasks has its own switch, off until the owner
// turns it on at the computer.
import assert from 'node:assert/strict';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertClientError, boot, skipStarterSkills, until } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot({ prepare: skipStarterSkills });
  // Nothing below may run if the CLI the API found is not the fake.
  await app.assertFakeClaude();
});
after(() => app.close());

const TASK_ID = /^pt[0-9a-f]{12}$/;
const file = () => path.join(app.home, 'config', 'phone-tasks.json');
const phone = async () => (await app.call('GET', 'phone')).json;
const get = (url, headers = {}) => fetch(url, { headers });
const post = (url, body, headers = { 'Content-Type': 'application/json' }) => fetch(url, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
const sendOn = (on) => app.call('PUT', 'phone-tasks', { on });

/** A clean start: the door opened again (it forgets what was sent), an empty line, sending tasks on. Returns the address. */
async function fresh() {
  await app.call('PUT', 'settings', { phone: false });
  rmSync(file(), { force: true });
  await app.call('PUT', 'settings', { phone: true });
  assert.equal((await sendOn(true)).status, 200);
  return (await phone()).url;
}
const view = async (url) => (await get(`${url}/tasks`)).json();
const ask = async (url, bot, task) => {
  const res = await post(`${url}/tasks`, { bot, task });
  return { status: res.status, json: await res.json().catch(() => undefined) };
};
/** What an open window does: reads the line and takes what it can. */
const windowReads = async () => (await app.call('GET', 'phone-tasks')).json;
const claim = async (id) => (await app.call('POST', `phone-tasks/${id}/claim`, {})).json;
/** The whole way of one task: asked on the phone, taken by a window, run to the end. */
async function through(url, bot, task) {
  const { json } = await ask(url, bot, task);
  const got = await claim(json.id);
  assert.equal(got.taken, true, 'the window takes it');
  const run = await app.run({ bot: got.task.bot, task: got.task.task, phoneTask: got.task.id });
  return { id: json.id, run };
}
const one = async (url, id) => (await get(`${url}/tasks/${id}`)).json();

describe('the switch', () => {
  test('sending tasks is off until the owner turns it on, even with approval on', async () => {
    assert.equal((await app.state()).settings.phoneTasks, false);
    await app.call('PUT', 'settings', { phone: true });
    const { url } = await phone();
    assert.equal((await app.state()).settings.phoneTasks, false, 'approval alone does not bring it');
    for (const res of [await get(`${url}/tasks`), await get(`${url}/tasks/pt000000000000`), await post(`${url}/tasks`, { bot: 'lupa', task: 'Do it' })]) {
      assert.equal(res.status, 404);
      assert.equal(await res.text(), '', 'the same empty answer as any address the door does not know');
    }
    assert.equal(existsSync(file()), false, 'nothing was kept');
    assert.deepEqual(await windowReads(), { on: false, waiting: [] });
    assert.equal((await get(url)).status, 200, 'the approval page is there as before');
    assert.deepEqual(await (await get(`${url}/list`)).json(), []);
  });

  test('it cannot be turned on while approval is off, and the answer must be yes or no', async () => {
    await app.call('PUT', 'settings', { phone: false });
    const res = await sendOn(true);
    assertClientError(res, app.home, 'on with the door closed');
    assert.equal((await app.state()).settings.phoneTasks, false);
    await app.call('PUT', 'settings', { phone: true });
    for (const body of [{}, { on: 'true' }, { on: 1 }, { on: null }]) assertClientError(await app.call('PUT', 'phone-tasks', body), app.home, JSON.stringify(body));
    assert.equal((await app.state()).settings.phoneTasks, false);
  });

  test('turning it on is said in the diary, and the phone gets the form', async () => {
    await app.call('PUT', 'settings', { phone: true });
    const res = await sendOn(true);
    assert.deepEqual([res.status, res.json], [200, { on: true }]);
    assert.equal((await app.state()).settings.phoneTasks, true);
    assert.match(app.diary(), /\*\*owner\*\* turned on sending tasks from the phone/);
    const { url } = await phone();
    assert.equal((await get(`${url}/tasks`)).status, 200);
    // No window has read the line yet: the phone is told KodeBots is not open. A window that reads it changes that.
    assert.equal((await view(url)).open, false);
    assert.deepEqual(await windowReads(), { on: true, waiting: [] });
    assert.equal((await view(url)).open, true);
    assert.deepEqual((await sendOn(false)).json, { on: false });
    assert.match(app.diary(), /\*\*owner\*\* turned off sending tasks from the phone/);
    assert.equal((await get(`${url}/tasks`)).status, 404);
  });

  test('saving the settings never turns it on: only its own call does', async () => {
    await app.call('PUT', 'settings', { phone: true });
    await sendOn(false);
    // A window that read the settings while it was on, saving them again later.
    const stale = { ...(await app.state()).settings, phoneTasks: true };
    assert.equal((await app.call('PUT', 'settings', stale)).status, 200);
    assert.equal((await app.state()).settings.phoneTasks, false);
    assert.equal((await app.call('PUT', 'settings', { phoneTasks: true })).json.phoneTasks, false);
    await sendOn(true);
    assert.equal((await app.call('PUT', 'settings', { dailyBudget: 3_000_000 })).json.phoneTasks, true, 'and another save does not turn it off');
  });

  test('turning approval off turns it off too, and it stays off when approval comes back', async () => {
    const url = await fresh();
    await ask(url, 'lupa', 'Still waiting when the door closes');
    assert.equal((await app.call('PUT', 'settings', { phone: false })).json.phoneTasks, false);
    assert.match(app.diary(), /turned off sending tasks from the phone/);
    assert.equal((await app.call('PUT', 'settings', { phone: true })).json.phoneTasks, false);
    const now = (await phone()).url;
    assert.equal((await get(`${now}/tasks`)).status, 404, 'the bigger access has to be given again on purpose');
    await sendOn(true);
    const [left] = (await view(now)).tasks;
    assert.equal(left.state, 'failed', 'what waited is not started later');
    assert.equal(left.result, 'Sending tasks from the phone was turned off on the computer before the task started.');
  });
});

describe('asking from the phone', () => {
  let url;
  before(async () => {
    url = await fresh();
  });

  test('the phone sees the bots it may ask, the orchestrator first, and nothing else about them', async () => {
    const v = await view(url);
    assert.deepEqual(Object.keys(v).sort(), ['bots', 'max', 'open', 'tasks']);
    assert.equal(v.bots[0].id, 'maestro');
    assert.deepEqual(v.bots.map((b) => b.id).sort(), (await app.state()).bots.map((b) => b.id).sort());
    for (const b of v.bots) assert.deepEqual(Object.keys(b).sort(), ['id', 'name', 'role'], 'no permissions, no connections, no model');
    assert.deepEqual([v.max, v.tasks, typeof v.open], [2000, [], 'boolean']);
  });

  test('a task is left in the line, kept where no bot writes, and said in the diary', async () => {
    const res = await ask(url, 'lupa', '  Do the weekly report\r\nand send me the numbers.  ');
    assert.equal(res.status, 200);
    assert.match(res.json.id, TASK_ID);
    assert.deepEqual(Object.keys(res.json), ['id']);
    const [kept] = app.readJson('config', 'phone-tasks.json');
    assert.deepEqual([kept.id, kept.bot, kept.botName, kept.task, kept.state], [res.json.id, 'lupa', 'Lupa', 'Do the weekly report\nand send me the numbers.', 'waiting']);
    for (const place of ['bots', 'vault']) assert.ok(!existsSync(path.join(app.home, place, 'phone-tasks.json')), `nothing in ${place}`);
    assert.match(app.diary(), /a task arrived from the phone for Lupa: Do the weekly report and send me the numbers\./);
    const [mine] = (await view(url)).tasks;
    assert.deepEqual(Object.keys(mine).sort(), ['at', 'bot', 'ended', 'id', 'more', 'result', 'state', 'task']);
    assert.deepEqual([mine.id, mine.bot, mine.state, mine.result, mine.more], [res.json.id, 'Lupa', 'waiting', '', false]);
    assert.deepEqual(await one(url, res.json.id), mine);
  });

  test('a window that reads the line gets the task, and only what it needs to run it', async () => {
    const line = await windowReads();
    assert.equal(line.on, true);
    assert.deepEqual(Object.keys(line.waiting[0]).sort(), ['bot', 'id', 'task']);
    assert.equal((await view(url)).open, true);
  });

  test('a task that is not one is refused in a word the page understands', async () => {
    const before = app.readJson('config', 'phone-tasks.json').length;
    for (const [bot, task, status, error] of [
      ['lupa', '   \n\t ', 400, 'empty'],
      ['lupa', 'x'.repeat(2001), 413, 'long'],
      ['nobody', 'Do it', 404, 'bot'],
      ['../../config', 'Do it', 404, 'bot'],
      ['', 'Do it', 404, 'bot'],
    ]) {
      const res = await ask(url, bot, task);
      assert.deepEqual([res.status, res.json], [status, { error }], JSON.stringify([bot, task.slice(0, 10)]));
    }
    assert.equal(app.readJson('config', 'phone-tasks.json').length, before, 'none of them was kept');
    assert.equal((await ask(url, 'lupa', 'y'.repeat(2000))).status, 200, 'the longest task allowed is accepted');
  });
});

describe('the computer runs it', () => {
  let url;
  before(async () => {
    url = await fresh();
  });

  test('a window takes the task, the bot works, and the phone reads the result', async () => {
    app.fake.reset();
    app.fake.script([{ match: 'weekly report', text: '## Weekly report\n\n- Sales: 12\n- Returns: 1', delayMs: 1200 }]);
    const { json } = await ask(url, 'lupa', 'Do the weekly report');
    const line = await windowReads();
    assert.deepEqual(line.waiting.map((p) => p.id), [json.id]);
    const got = await claim(json.id);
    assert.deepEqual(got, { taken: true, task: { id: json.id, bot: 'lupa', task: 'Do the weekly report' } });
    assert.equal((await view(url)).tasks[0].state, 'working', 'taken: no longer waiting');
    assert.deepEqual((await windowReads()).waiting, [], 'and not offered to another window');
    const running = app.run({ bot: 'lupa', task: got.task.task, phoneTask: json.id });
    await until(async () => (await app.state()).busy.includes('lupa'), 8000, 'the bot to start');
    assert.equal((await view(url)).tasks[0].state, 'working');
    const run = await running;
    assert.equal(run.done.ok, true);
    const [done] = (await view(url)).tasks;
    assert.deepEqual([done.state, done.result, done.more], ['done', '## Weekly report\n\n- Sales: 12\n- Returns: 1', false]);
    assert.ok(done.ended >= done.at);
    const [call] = app.fake.calls();
    assert.match(call.stdin, /^Do the weekly report/);
    assert.equal(app.readJson('config', 'phone-tasks.json')[0].session, run.sessionId, 'the conversation is in the history of the computer');
    assert.equal((await app.call('GET', `sessions/${run.sessionId}`)).json.turns[0].task, 'Do the weekly report');
  });

  test('what runs is what the phone asked, whatever the window sends along, and in a conversation of its own', async () => {
    app.fake.reset();
    app.fake.script([{ match: 'asked on the phone', text: 'Right.' }]);
    const earlier = await app.run({ bot: 'lupa', task: 'An earlier conversation at the computer' });
    const { json } = await ask(url, 'lupa', 'This was asked on the phone');
    await claim(json.id);
    const run = await app.run({ bot: 'lupa', task: 'Something else entirely', phoneTask: json.id, session: earlier.sessionId });
    assert.match(app.fake.calls().at(-1).stdin, /^This was asked on the phone/);
    assert.notEqual(run.sessionId, earlier.sessionId);
    assert.equal((await one(url, json.id)).result, 'Right.');
  });

  test('a long answer is shown by its beginning in the list and whole when it is opened', async () => {
    const long = `Start. ${'word '.repeat(200)}End.`;
    app.fake.script([{ match: 'long answer', text: long }]);
    const { id } = await through(url, 'lupa', 'Give me a long answer');
    const inList = (await view(url)).tasks.find((p) => p.id === id);
    assert.equal(inList.more, true);
    assert.equal(inList.result, long.slice(0, 280));
    const whole = await one(url, id);
    assert.deepEqual([whole.result, whole.more], [long.trim(), false]);
  });

  test('an answer longer than what is kept is cut, and says where the whole of it is', async () => {
    app.fake.script([{ match: 'endless', text: 'A'.repeat(40_000) }]);
    const { id } = await through(url, 'lupa', 'An endless answer');
    const whole = await one(url, id);
    assert.ok(whole.result.length <= 16_000, `kept ${whole.result.length}`);
    assert.match(whole.result, /^A+\n\nThe answer is long and was cut here\. The whole text is in the conversation, on the computer\.$/);
  });

  test('a run that fails is told to the phone in plain words', async () => {
    app.fake.script([{ match: 'will fail', text: 'not logged in', isError: true }]);
    const { id } = await through(url, 'lupa', 'This will fail');
    const p = await one(url, id);
    assert.equal(p.state, 'failed');
    assert.match(p.result, /Claude Code is not logged in/);
  });

  test('a bot that is busy keeps its task in the line until it is free', async () => {
    app.fake.script([{ match: 'SLOW', text: 'slow done', delayMs: 1800 }, { match: 'after the slow one', text: 'now done' }]);
    const slow = app.run({ bot: 'tinta', task: 'SLOW work at the computer' });
    await until(async () => (await app.state()).busy.includes('tinta'), 8000, 'the bot to be busy');
    const { json } = await ask(url, 'tinta', 'Do this after the slow one');
    assert.deepEqual(await claim(json.id), { taken: false });
    assert.equal((await one(url, json.id)).state, 'waiting');
    await slow;
    await until(async () => !(await app.state()).busy.includes('tinta'), 8000, 'the bot to be free');
    const got = await claim(json.id);
    assert.equal(got.taken, true);
    await app.run({ bot: 'tinta', task: got.task.task, phoneTask: json.id });
    assert.deepEqual([(await one(url, json.id)).state, (await one(url, json.id)).result], ['done', 'now done']);
  });

  test('a run refused because the bot became busy sends the task back to the line', async () => {
    app.fake.script([{ match: 'SLOW', text: 'slow done', delayMs: 1500 }, { match: 'comes back', text: 'ran once' }]);
    const { json } = await ask(url, 'tinta', 'This one comes back');
    assert.equal((await claim(json.id)).taken, true);
    const slow = app.run({ bot: 'tinta', task: 'SLOW again' });
    await until(async () => (await app.state()).busy.includes('tinta'), 8000, 'the bot to be busy');
    const refused = await app.run({ bot: 'tinta', task: 'x', phoneTask: json.id });
    assert.equal(refused.status, 409);
    assert.equal((await one(url, json.id)).state, 'waiting');
    await slow;
    await until(async () => !(await app.state()).busy.includes('tinta'), 8000, 'the bot to be free');
    assert.equal((await claim(json.id)).taken, true);
    await app.run({ bot: 'tinta', task: 'x', phoneTask: json.id });
    assert.equal((await one(url, json.id)).result, 'ran once');
  });

  test('the limit of the day stops a task from the phone like any other, and the phone reads why', async () => {
    url = await fresh();
    app.fake.script([{ match: 'expensive', text: 'spent', usage: { input_tokens: 5000, output_tokens: 0, cache_creation_input_tokens: 0 } }]);
    await app.run({ bot: 'lupa', task: 'An expensive task at the computer' });
    await app.call('PUT', 'settings', { dailyBudget: 1000 });
    const { json } = await ask(url, 'lupa', 'One more after the limit');
    await claim(json.id);
    const calls = app.fake.calls().length;
    const run = await app.run({ bot: 'lupa', task: 'x', phoneTask: json.id });
    assert.equal(run.status, 429);
    assert.equal(app.fake.calls().length, calls, 'nothing ran');
    const p = await one(url, json.id);
    assert.deepEqual([p.state, p.result], ['failed', run.json.error]);
    await app.call('PUT', 'settings', { dailyBudget: 50_000_000 });
  });

  test('a bot deleted after the task was asked: the task ends saying so, at the next reading of the line', async () => {
    await app.call('POST', 'bots', { name: 'Passageiro', role: 'Visitor' });
    const { json } = await ask(url, 'passageiro', 'Do it before you go');
    await app.call('DELETE', 'bots/passageiro');
    assert.deepEqual((await windowReads()).waiting.filter((p) => p.id === json.id), []);
    assert.deepEqual(await claim(json.id), { taken: false });
    const p = await one(url, json.id);
    assert.deepEqual([p.state, p.bot, p.result], ['failed', 'Passageiro', 'The bot of this task no longer exists.']);
    assert.deepEqual((await ask(url, 'passageiro', 'Again')).json, { error: 'bot' }, 'a bot in the trash cannot be asked');
    assert.ok(!(await view(url)).bots.some((b) => b.id === 'passageiro'));
  });
});

describe('one task, one run', () => {
  let url;
  before(async () => {
    url = await fresh();
  });

  test('two windows ask for the same task: one gets it', async () => {
    const { json } = await ask(url, 'lupa', 'Only once please');
    const [a, b] = await Promise.all([claim(json.id), claim(json.id)]);
    assert.deepEqual([a.taken, b.taken].sort(), [false, true]);
    assert.deepEqual(await claim(json.id), { taken: false });
  });

  test('two runs of the same task: one runs, the other is refused and changes nothing', async () => {
    app.fake.reset();
    app.fake.script([{ match: 'Only once', text: 'Done once.', delayMs: 600 }]);
    const [{ id }] = app.readJson('config', 'phone-tasks.json').filter((p) => p.task === 'Only once please');
    // The same bot in both, and another bot too: neither a second window nor a mistaken one runs it again.
    const [a, b] = await Promise.all([app.run({ bot: 'lupa', task: 'x', phoneTask: id }), app.run({ bot: 'lupa', task: 'x', phoneTask: id })]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    const other = await app.run({ bot: 'tinta', task: 'x', phoneTask: id });
    assert.equal(other.status, 409);
    const again = await app.run({ bot: 'lupa', task: 'x', phoneTask: id });
    assert.equal(again.status, 409, 'not after it ended either');
    assertClientError(again, app.home, 'a second run');
    assert.equal(app.fake.calls().length, 1, 'Claude Code was started once');
    assert.equal((await one(url, id)).result, 'Done once.');
  });

  test('a run that names a task nobody took, or no task at all, runs nothing and changes nothing', async () => {
    app.fake.reset();
    const { json } = await ask(url, 'lupa', 'Not taken yet');
    for (const phoneTask of [json.id, 'pt000000000000']) {
      const res = await app.run({ bot: 'lupa', task: 'x', phoneTask });
      assert.equal(res.status, 409, phoneTask);
    }
    assert.equal(app.fake.calls().length, 0);
    assert.equal((await one(url, json.id)).state, 'waiting');
    // What is not the id of a task is no link at all: an ordinary run, and the line is not touched.
    const before = app.read('config', 'phone-tasks.json');
    for (const phoneTask of ['../../mcps', 'r123', 7, { id: json.id }]) assert.equal((await app.run({ bot: 'lupa', task: 'An ordinary task', phoneTask })).status, 200);
    assert.equal(app.read('config', 'phone-tasks.json'), before);
  });

  test('a task typed at the computer never shows on the phone', async () => {
    app.fake.script([{ match: 'private', text: 'Private answer at the computer.' }]);
    await app.run({ bot: 'lupa', task: 'A private task at the computer' });
    const text = await (await get(`${url}/tasks`)).text();
    assert.ok(!text.includes('private') && !text.includes('Private answer'));
  });
});

describe('when KodeBots closes or the owner changes things', () => {
  test('a task that was being worked on when the app closed ends, and is not run again', async () => {
    const url = await fresh();
    const { json } = await ask(url, 'lupa', 'Interrupted by a restart');
    // The file as an app that closed in the middle of the run left it: taken, begun, never ended.
    const now = Date.now();
    writeFileSync(file(), JSON.stringify(app.readJson('config', 'phone-tasks.json').map((p) => ({ ...p, state: 'working', claimed: now - 60_000, started: now - 59_000 }))), 'utf8');
    const p = await one(url, json.id);
    assert.deepEqual([p.state, p.result], ['failed', 'KodeBots was closed on the computer while the bot was working on this task. Send it again.']);
    assert.deepEqual((await windowReads()).waiting, []);
    assert.deepEqual(await claim(json.id), { taken: false });
    app.fake.reset();
    assert.equal((await app.run({ bot: 'lupa', task: 'x', phoneTask: json.id })).status, 409);
    assert.equal(app.fake.calls().length, 0);
  });

  test('a task a window took and never started waits again after a moment, and is taken once', async () => {
    const url = await fresh();
    const { json } = await ask(url, 'lupa', 'Taken by a window that closed');
    const now = Date.now();
    writeFileSync(file(), JSON.stringify(app.readJson('config', 'phone-tasks.json').map((p) => ({ ...p, state: 'working', claimed: now - 5 * 60_000 }))), 'utf8');
    assert.equal((await one(url, json.id)).state, 'waiting');
    const [a, b] = await Promise.all([claim(json.id), claim(json.id)]);
    assert.deepEqual([a.taken, b.taken].sort(), [false, true]);
  });

  test('a task nobody took for half a day is not started the next morning', async () => {
    const url = await fresh();
    const { json } = await ask(url, 'lupa', 'Asked last night');
    writeFileSync(file(), JSON.stringify(app.readJson('config', 'phone-tasks.json').map((p) => ({ ...p, created: Date.now() - 13 * 3_600_000 }))), 'utf8');
    assert.deepEqual((await windowReads()).waiting, []);
    const p = await one(url, json.id);
    assert.deepEqual([p.state, p.result], ['failed', 'KodeBots was not open on the computer and the task never started. Send it again.']);
    assert.deepEqual(await claim(json.id), { taken: false });
  });

  test('a new address ends what waited under the old one, with the reason', async () => {
    await fresh();
    const old = (await phone()).url;
    const { json } = await ask(old, 'lupa', 'Left by whoever had the old address');
    await app.call('POST', 'phone', {});
    const now = (await phone()).url;
    assert.equal((await get(`${old}/tasks`)).status, 404);
    assert.equal((await post(`${old}/tasks`, { bot: 'lupa', task: 'x' })).status, 404);
    assert.equal((await app.state()).settings.phoneTasks, true, 'the owner did not turn it off');
    const p = await one(now, json.id);
    assert.deepEqual([p.state, p.result], ['failed', 'The address of this page was changed on the computer before the task started. Send it again.']);
    assert.deepEqual(await claim(json.id), { taken: false });
  });
});

describe('a task that needs the owner', () => {
  let url;
  before(async () => {
    url = await fresh();
  });

  test('an action the permissions refused leaves it waiting for the owner, who approves on the same page', async () => {
    app.fake.script([
      { match: 'Access released', text: 'Found: the supplier is open on Saturdays.' },
      { match: 'opening hours', text: 'I could not search the web.', denials: [{ tool_name: 'WebSearch' }] },
    ]);
    const { id, run } = await through(url, 'lupa', 'Find the opening hours of the supplier');
    const stopped = await one(url, id);
    assert.deepEqual([stopped.state, stopped.result], ['needs', 'I could not search the web.']);
    // The window asks the owner, as after any task; the question is on the phone like any other.
    const req = (await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what: 'WebSearch', label: 'Search the web', title: 'Allow "Search the web"?', detail: 'I tried and was refused.', session: run.sessionId })).json;
    assert.deepEqual((await (await get(`${url}/list`)).json()).map((r) => r.id), [req.id]);
    assert.equal((await post(`${url}/answer`, { id: req.id, yes: true })).status, 200);
    assert.equal((await one(url, id)).state, 'needs', 'until the computer picks the work up again');
    // The window carries the answer out: the same conversation goes on.
    assert.equal((await app.call('DELETE', `requests/${req.id}`)).json.taken, true);
    const more = await app.run({ bot: 'lupa', task: 'Access released to "Search the web". Go on from where you stopped.', session: run.sessionId });
    assert.equal(more.sessionId, run.sessionId);
    const end = await one(url, id);
    assert.deepEqual([end.state, end.result], ['done', 'Found: the supplier is open on Saturdays.']);
  });

  test('with a no the task is over, with what the bot had answered', async () => {
    app.fake.script([{ match: 'price list', text: 'I could not open the page.', denials: [{ tool_name: 'WebFetch' }] }]);
    const { id, run } = await through(url, 'lupa', 'Read the price list of the supplier');
    const req = (await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what: 'WebFetch', label: 'Read pages', title: 'Allow "Read pages"?', session: run.sessionId })).json;
    assert.equal((await post(`${url}/answer`, { id: req.id, yes: false })).status, 200);
    const end = await one(url, id);
    assert.deepEqual([end.state, end.result], ['done', 'I could not open the page.']);
    // The conversation going on at the computer later is not this task any more.
    app.fake.script([{ match: 'later', text: 'A later answer at the computer.' }]);
    await app.run({ bot: 'lupa', task: 'Something later, at the computer', session: run.sessionId });
    assert.equal((await one(url, id)).result, 'I could not open the page.');
  });

  test('a bot that stops to ask for a person leaves the task waiting, with the reason when it wrote nothing else', async () => {
    app.fake.script([{ match: 'store panel', text: '```ajuda\n{"motivo":"The store asks for a login.","o_que_fazer":"Log in and tell me."}\n```' }]);
    const { id } = await through(url, 'lupa', 'Open the store panel');
    const p = await one(url, id);
    assert.deepEqual([p.state, p.result], ['needs', 'The store asks for a login.']);
    assert.ok(!p.result.includes('ajuda') && !p.result.includes('motivo'), 'the block of the protocol is not shown');
  });

  test('a task the owner stopped at the computer is over', async () => {
    app.fake.script([{ match: 'stopped halfway', text: 'never', delayMs: 4000 }]);
    const { json } = await ask(url, 'lupa', 'This is stopped halfway');
    await claim(json.id);
    const controller = new AbortController();
    const running = app.run({ bot: 'lupa', task: 'x', phoneTask: json.id }, { signal: controller.signal });
    await until(async () => (await app.state()).busy.includes('lupa'), 8000, 'the bot to start');
    controller.abort();
    await running;
    const p = await until(async () => {
      const now = await one(url, json.id);
      return now.state === 'working' ? null : now;
    }, 8000, 'the task to end');
    assert.deepEqual([p.state, p.result], ['failed', 'The task was stopped on the computer before it finished.']);
  });
});

describe('the page', () => {
  test('is in the language of the owner, and carries no task: they come as data', async () => {
    const url = await fresh();
    await ask(url, 'lupa', 'A task that must not be in the page itself');
    const en = await (await get(url)).text();
    assert.match(en, /Ask a bot for a task/);
    assert.match(en, /KodeBots has to be open on the computer\./);
    assert.ok(!en.includes('must not be in the page itself'));
    await app.call('PUT', 'settings', { locale: 'pt' });
    const pt = await (await get(url)).text();
    assert.match(pt, /Pedir uma tarefa a um bot/);
    assert.match(pt, /<html lang="pt-BR">/);
    await app.call('PUT', 'settings', { locale: 'es' });
    assert.match(await (await get(url)).text(), /Pedir una tarea a un bot/);
    await app.call('PUT', 'settings', { locale: 'en' });
  });
});
