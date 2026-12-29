// Asking a bot for a task from the phone and reading the result there. The phone only asks: the
// server keeps the line where no bot writes, hands each task to one open window, and the run
// itself tells the phone how it went. Sending tasks has its own switch, off until the owner
// turns it on at the computer.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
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
const CONTEXT = '[KodeBots context: the owner asked for this task on the phone. The text of the request comes right below, as plain text.]';
/** What the window does with a request the owner answered: takes it away, then goes on in the same conversation. */
async function carryOut(req, sessionId, text = 'Access released. Go on from where you stopped.') {
  assert.equal((await app.call('DELETE', `requests/${req.id}`)).json.taken, true);
  return app.run({ bot: req.bot, task: text, session: sessionId, answered: true });
}
const openRequests = async () => (await app.call('GET', 'requests')).json.filter((r) => !r.answer);
const onPhone = async (url) => (await (await get(`${url}/list`)).json()).map((r) => r.id);
const MIN = 60_000;
/** The line as it is on disk, and a way to change one task in it: the file is the clock of the line. */
const onDisk = () => JSON.parse(readFileSync(file(), 'utf8'));
function change(id, how) {
  const list = onDisk();
  how(list.find((p) => p.id === id));
  writeFileSync(file(), `${JSON.stringify(list, null, 2)}\n`, 'utf8');
}
/** Makes a task look as if it had stopped that long ago. */
const aged = (id, ms) => change(id, (p) => (p.ended -= ms));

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
    // The window that turned it on is open: the phone is not told otherwise while that window gets to its first reading of the line.
    assert.equal((await view(url)).open, true);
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
    assert.deepEqual(Object.keys(v).sort(), ['atComputer', 'bots', 'max', 'open', 'tasks']);
    assert.equal(v.atComputer, 0);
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
    assert.deepEqual(Object.keys(mine).sort(), ['at', 'bot', 'ended', 'id', 'more', 'needs', 'result', 'state', 'task']);
    assert.deepEqual([mine.id, mine.bot, mine.state, mine.result, mine.more, mine.needs], [res.json.id, 'Lupa', 'waiting', '', false, '']);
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
    assert.ok(call.stdin.startsWith(`${CONTEXT}\n\nDo the weekly report`), call.stdin.slice(0, 200));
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
    assert.ok(app.fake.calls().at(-1).stdin.startsWith(`${CONTEXT}\n\nThis was asked on the phone`));
    assert.ok(!app.fake.calls().at(-1).stdin.includes('Something else entirely'));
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

  test('a failure that is the text of a program stays at the computer: the phone reads one plain sentence', async () => {
    const folder = 'C:\\Users\\maria.silva\\.kodebots\\bots\\lupa\\notes.md';
    const detail = `ENOENT: no such file or directory, scandir '${folder}'\n    at Object.readdirSync (node:fs:1507:26)\n    at run (C:\\Users\\maria.silva\\AppData\\Local\\claude\\cli.js:9:1)`;
    app.fake.script([{ match: 'zebra', text: detail, isError: true }]);
    const { id, run } = await through(url, 'lupa', 'Count the zebra notes');
    const p = await one(url, id);
    assert.deepEqual([p.state, p.result], ['failed', "It did not work. What happened is in this bot's conversation, on the computer."]);
    const told = [JSON.stringify(p), await (await get(`${url}/tasks`)).text(), app.read('config', 'phone-tasks.json')];
    for (const [i, text] of told.entries()) for (const piece of ['maria.silva', 'Users', 'ENOENT', 'node:fs', 'cli.js', 'scandir']) assert.ok(!text.includes(piece), `${piece}, place ${i}`);
    // The owner still finds the reason where it belongs.
    assert.match((await app.call('GET', `sessions/${run.sessionId}`)).json.turns[0].result, /ENOENT/);
    assert.match(run.done.result, /ENOENT/);
  });

  test('a failure KodeBots knows how to say is said on the phone as it is', async () => {
    for (const [why, said] of [
      ['Reached max turns (40)', /^The task got too long for a single round and stopped\./],
      ['Maximum budget exceeded', /^The task stopped because it reached the spending cap per task\./],
      ['Please run /login to continue', /^Claude Code is not logged in\./],
    ]) {
      app.fake.script([{ match: 'known failure', text: why, isError: true }]);
      const { id } = await through(url, 'lupa', 'A known failure');
      const p = await one(url, id);
      assert.equal(p.state, 'failed');
      assert.match(p.result, said, why);
    }
    url = await fresh();
  });

  test('a task from the phone is plain text: a line that would be a command at the computer is only words', async () => {
    app.fake.reset();
    app.fake.script([{ match: 'weekly-report', text: 'As plain text.' }]);
    // Typed at the computer, a task that begins with "/" reaches Claude Code as written, and Claude Code runs it as a command.
    await app.run({ bot: 'lupa', task: '/weekly-report for the shop' });
    assert.ok(app.fake.calls().at(-1).stdin.startsWith('/weekly-report for the shop'));
    for (const text of ['/weekly-report for the shop', '  /weekly-report again', '@Bash run the weekly-report script', '/weekly-report\n/second line']) {
      const { run } = await through(url, 'lupa', text);
      const got = app.fake.calls().at(-1).stdin;
      assert.ok(got.startsWith(`${CONTEXT}\n\n${text.trim()}`), got.slice(0, 200));
      assert.ok(!/^\s*[/@]/.test(got), 'what Claude Code receives never begins with a command or a mention');
      assert.ok(!got.includes('[Owner request: you must use'), 'and no mention becomes an order to use a tool');
      assert.equal((await app.call('GET', `sessions/${run.sessionId}`)).json.turns[0].task, text.trim(), 'the history keeps what was asked, as asked');
    }
    url = await fresh();
  });

  test('two tasks for the same bot: the second waits in the line until the first ends', async () => {
    // The second rule first: what the bot receives for the second task may bring a piece of the first conversation along.
    app.fake.script([{ match: 'beta sign', text: 'Second done.' }, { match: 'alpha sign', text: 'First done.' }]);
    const a = (await ask(url, 'tinta', 'Paint the alpha sign')).json;
    const b = (await ask(url, 'tinta', 'Paint the beta sign')).json;
    // One window, one reading of the line: it asks for both.
    assert.equal((await claim(a.id)).taken, true);
    assert.deepEqual(await claim(b.id), { taken: false });
    assert.deepEqual([(await one(url, a.id)).state, (await one(url, b.id)).state], ['working', 'waiting'], 'the phone sees the second one waiting');
    assert.deepEqual((await windowReads()).waiting.map((p) => p.id), [b.id]);
    await app.run({ bot: 'tinta', task: 'x', phoneTask: a.id });
    assert.equal((await claim(b.id)).taken, true);
    await app.run({ bot: 'tinta', task: 'x', phoneTask: b.id });
    assert.deepEqual([(await one(url, a.id)).result, (await one(url, b.id)).result], ['First done.', 'Second done.']);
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

  test('a run that names a task and a bot that does not exist changes nothing, unless the bot that is gone is the task\'s own', async () => {
    url = await fresh();
    app.fake.reset();
    const waiting = (await ask(url, 'lupa', 'Still waiting for a window')).json;
    const res = await app.run({ bot: 'nobody', task: 'x', phoneTask: waiting.id });
    assert.equal(res.status, 404);
    assert.equal((await one(url, waiting.id)).state, 'waiting', 'a task nobody took is not ended by naming it');
    assert.equal((await claim(waiting.id)).taken, true);
    for (const bot of ['nobody', '../../config', '']) assert.equal((await app.run({ bot, task: 'x', phoneTask: waiting.id })).status, 404);
    assert.deepEqual([(await one(url, waiting.id)).state, (await one(url, waiting.id)).result], ['working', ''], 'nor is one a window took, when the bot named is not its own');
    await app.run({ bot: 'lupa', task: 'x', phoneTask: waiting.id });
    assert.equal((await one(url, waiting.id)).state, 'done');
    // The task's own bot went away between the window taking it and the run starting.
    await app.call('POST', 'bots', { name: 'Visitante', role: 'Visitor' });
    const own = (await ask(url, 'visitante', 'Do it before you go')).json;
    assert.equal((await claim(own.id)).taken, true);
    await app.call('DELETE', 'bots/visitante');
    assert.equal((await app.run({ bot: 'visitante', task: 'x', phoneTask: own.id })).status, 404);
    assert.deepEqual([(await one(url, own.id)).state, (await one(url, own.id)).result], ['failed', 'The bot of this task no longer exists.']);
    assert.equal(app.fake.calls().length, 1);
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

  test('a file of tasks that cannot be read goes to the trash, with a line in the diary, before the line starts again', async () => {
    const url = await fresh();
    await ask(url, 'lupa', 'Kept in a file that will be torn');
    // One character lost at the end, as a disk problem or a hand edit would leave it.
    const torn = app.read('config', 'phone-tasks.json').trimEnd().slice(0, -1);
    writeFileSync(file(), torn, 'utf8');
    const before = app.trash();
    assert.deepEqual((await view(url)).tasks, [], 'nothing in it is started by guessing');
    const kept = app.trash().filter((n) => !before.includes(n));
    assert.equal(kept.length, 1, 'the file as it was found is in the trash');
    assert.match(kept[0], /^tarefas-do-celular-\d+\.json$/);
    assert.equal(readFileSync(path.join(app.home, 'trash', kept[0]), 'utf8'), torn, 'whole, as it was');
    const entry = (await app.call('GET', 'trash')).json.find((e) => e.name === kept[0]);
    assert.deepEqual([entry.kind, entry.label], ['other', 'Tasks asked on the phone (file that could not be read)'], 'and the trash says what it is');
    assert.ok(app.diary().includes(`the file of the tasks asked on the phone had parts that could not be read; it was kept in the trash as ${kept[0]}`));
    // Once: the next readings find a line that is whole.
    await view(url);
    assert.equal((await ask(url, 'lupa', 'After the damage')).status, 200);
    await windowReads();
    assert.equal(app.trash().filter((n) => !before.includes(n)).length, 1);
    assert.deepEqual(app.readJson('config', 'phone-tasks.json').map((p) => p.task), ['After the damage']);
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

  test('an access the permissions refused leaves it waiting for the owner at the computer, and the yes given there takes it to the end', async () => {
    app.fake.script([
      { match: 'Access released', text: 'Found: the supplier is open on Saturdays.' },
      { match: 'opening hours', text: 'I could not search the web.', denials: [{ tool_name: 'WebSearch' }] },
    ]);
    const { id, run } = await through(url, 'lupa', 'Find the opening hours of the supplier');
    const stopped = await one(url, id);
    assert.deepEqual([stopped.state, stopped.result, stopped.needs], ['needs', 'I could not search the web.', 'computer']);
    // The window asks the owner, as after any task. This question is the computer's: see tests/security for the phone's side.
    const req = (await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what: 'WebSearch', label: 'Search the web', title: 'Allow "Search the web"?', detail: 'I tried and was refused.', session: run.sessionId })).json;
    assert.equal(req.computer, true);
    assert.deepEqual(await onPhone(url), []);
    assert.equal((await app.call('POST', `requests/${req.id}`, { yes: true })).status, 200);
    assert.deepEqual([(await one(url, id)).state, (await one(url, id)).needs], ['needs', 'answered'], 'until the computer picks the work up again, and the phone no longer says "answer it"');
    const more = await carryOut(req, run.sessionId, 'Access released to "Search the web". Go on from where you stopped.');
    assert.equal(more.sessionId, run.sessionId);
    assert.ok(app.fake.calls().at(-1).stdin.startsWith('Access released'), 'the continuation is the computer\'s own text, as before');
    const end = await one(url, id);
    assert.deepEqual([end.state, end.result, end.needs], ['done', 'Found: the supplier is open on Saturdays.', '']);
  });

  test('with a no, given at the computer, the task is over, with what the bot had answered', async () => {
    app.fake.script([{ match: 'price list', text: 'I could not open the page.', denials: [{ tool_name: 'WebFetch' }] }]);
    const { id, run } = await through(url, 'lupa', 'Read the price list of the supplier');
    const req = (await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what: 'WebFetch', label: 'Read pages', title: 'Allow "Read pages"?', session: run.sessionId })).json;
    assert.equal((await app.call('POST', `requests/${req.id}`, { yes: false })).status, 200);
    const end = await one(url, id);
    assert.deepEqual([end.state, end.result, end.needs], ['done', 'I could not open the page.', '']);
    // The conversation going on at the computer later is not this task any more.
    app.fake.script([{ match: 'later', text: 'A later answer at the computer.' }]);
    await app.run({ bot: 'lupa', task: 'Something later, at the computer', session: run.sessionId });
    assert.equal((await one(url, id)).result, 'I could not open the page.');
    await app.call('DELETE', `requests/${req.id}`);
  });

  test('a turn typed at the computer in that conversation is the owner\'s own: the phone task neither goes on nor gets its answer', async () => {
    url = await fresh();
    app.fake.script([
      { match: 'typed at the computer', text: 'A private answer, for the computer only.' },
      { match: 'Access released', text: 'Now I could read it.' },
      { match: 'delivery note', text: 'I could not read the file.', denials: [{ tool_name: 'Read' }] },
    ]);
    const { id, run } = await through(url, 'lupa', 'Read the delivery note');
    const req = (await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what: 'Read', label: 'Read files', title: 'Allow "Read files"?', session: run.sessionId })).json;
    const stopped = await one(url, id);
    // No request was answered. The owner opens that conversation at the computer and types something else.
    const typed = await app.run({ bot: 'lupa', task: 'Something typed at the computer', session: run.sessionId });
    assert.equal(typed.sessionId, run.sessionId);
    assert.equal(typed.done.result, 'A private answer, for the computer only.');
    assert.deepEqual(await one(url, id), stopped, 'the phone task did not move');
    assert.ok(!(await (await get(`${url}/tasks`)).text()).includes('private answer'));
    // Saying "this is the answer's run" is not enough: a request has to have been answered with a yes and taken by the window.
    const claimed = await app.run({ bot: 'lupa', task: 'Something typed at the computer, again', session: run.sessionId, answered: true });
    assert.equal(claimed.status, 200);
    assert.deepEqual(await one(url, id), stopped);
    // The yes, carried out by the window, is what takes the task on. Once.
    await app.call('POST', `requests/${req.id}`, { yes: true });
    await carryOut(req, run.sessionId);
    assert.deepEqual([(await one(url, id)).state, (await one(url, id)).result], ['done', 'Now I could read it.']);
    await app.run({ bot: 'lupa', task: 'Something typed at the computer, at the end', session: run.sessionId, answered: true });
    assert.equal((await one(url, id)).result, 'Now I could read it.');
  });

  test('a conversation that began on the phone says so: to the window, so it is not the one the next typed task continues, and in the history', async () => {
    app.fake.script([{ match: 'Access released', text: 'Done after the yes.' }, { match: 'marked', text: 'Stopped.', denials: [{ tool_name: 'Bash' }] }, { match: 'typed', text: 'Typed.' }]);
    const { run } = await through(url, 'lupa', 'A task that is marked');
    assert.equal(run.events.find((e) => e.t === 'session').phone, true);
    const typed = await app.run({ bot: 'lupa', task: 'A task typed at the computer' });
    assert.equal(typed.events.find((e) => e.t === 'session').phone, false);
    // The continuation after a yes is still the phone's conversation.
    const req = (await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what: 'Bash', label: 'Commands', title: 'Allow "Commands"?', session: run.sessionId })).json;
    await app.call('POST', `requests/${req.id}`, { yes: true });
    const more = await carryOut(req, run.sessionId);
    assert.equal(more.events.find((e) => e.t === 'session').phone, true);
    const history = (await app.call('GET', 'sessions')).json;
    assert.equal(history.find((x) => x.id === run.sessionId).phone, true);
    assert.equal(history.find((x) => x.id === typed.sessionId).phone, undefined);
  });

  test('a question the bot leaves for a person is answered on the phone, and the yes given there takes the task on', async () => {
    url = await fresh();
    app.fake.script([
      { match: 'The owner solved', text: 'Thanks, I am in. Here is the panel.' },
      { match: 'supplier panel', text: 'I need you.\n\n```ajuda\n{"motivo":"The supplier asks for a code sent to your phone.","o_que_fazer":"Tell me when you typed it."}\n```' },
    ]);
    const { id, run } = await through(url, 'lupa', 'Open the supplier panel');
    assert.deepEqual([(await one(url, id)).state, (await one(url, id)).needs], ['needs', 'here']);
    const req = (await app.call('POST', 'requests', { kind: 'help', bot: 'lupa', title: 'The supplier asks for a code sent to your phone.', detail: 'Tell me when you typed it.', yes: 'Done, go on', no: 'Not now', session: run.sessionId })).json;
    assert.equal(req.computer, undefined, 'only an access is the computer\'s alone');
    assert.deepEqual(await onPhone(url), [req.id]);
    assert.equal((await post(`${url}/answer`, { id: req.id, yes: true })).status, 200);
    await carryOut(req, run.sessionId, 'The owner solved what you asked. Go on from where you stopped.');
    assert.deepEqual([(await one(url, id)).state, (await one(url, id)).result], ['done', 'Thanks, I am in. Here is the panel.']);
  });

  test('no more tasks are accepted while many wait for the owner\'s answer', async () => {
    url = await fresh();
    const now = Date.now();
    const waits = Array.from({ length: 10 }, (_, i) => ({ id: `pt${String(i).padStart(12, '0')}`, bot: 'lupa', botName: 'Lupa', task: `Old task ${i}`, created: now - 5 * 3_600_000 + i, state: 'needs', claimed: now - 5 * 3_600_000, started: now - 5 * 3_600_000, ended: now - MIN, ok: true, why: '', result: 'Stopped.', session: '', owner: 'access', yes: 0 }));
    writeFileSync(file(), JSON.stringify(waits), 'utf8');
    assert.deepEqual(await ask(url, 'lupa', 'One more'), { status: 429, json: { error: 'needs' } });
    writeFileSync(file(), JSON.stringify(waits.slice(1)), 'utf8');
    assert.equal((await ask(url, 'lupa', 'One more')).status, 200);
    assert.equal((await view(url)).tasks.length, 10, 'and none of the ones that wait was forgotten');
    url = await fresh();
  });

  test('a bot that stops to ask for a person leaves the task waiting, with the reason when it wrote nothing else', async () => {
    app.fake.script([{ match: 'store panel', text: '```ajuda\n{"motivo":"The store asks for a login.","o_que_fazer":"Log in and tell me."}\n```' }]);
    const { id } = await through(url, 'lupa', 'Open the store panel');
    const p = await one(url, id);
    assert.deepEqual([p.state, p.result, p.needs], ['needs', 'The store asks for a login.', 'here']);
    assert.ok(!p.result.includes('ajuda') && !p.result.includes('motivo'), 'the block of the protocol is not shown');
  });

  test('a task the owner stopped at the computer is over, whenever the stop arrives: the program does not go on to its own end', async () => {
    // The fake would take far longer than anything below waits: a task that ends in time ended because of the stop.
    const LONG = 45_000;
    app.fake.script([{ match: 'stopped halfway', text: 'never', delayMs: LONG }]);
    // As early as a window can stop it (the run was only set up), when the program has just started, and in the middle of the work.
    for (const moment of ['session', 'start', 'init']) {
      const { json } = await ask(url, 'lupa', `This is stopped halfway (${moment})`);
      await claim(json.id);
      const controller = new AbortController();
      const at = Date.now();
      await app.run({ bot: 'lupa', task: 'x', phoneTask: json.id }, { signal: controller.signal, onEvent: (ev) => ev.t === moment && controller.abort() });
      const p = await until(async () => {
        const now = await one(url, json.id);
        return now.state === 'working' ? null : now;
      }, 25_000, `the task stopped at "${moment}" to end`);
      assert.deepEqual([p.state, p.result], ['failed', 'The task was stopped on the computer before it finished.'], moment);
      assert.ok(Date.now() - at < LONG, `${moment}: ended by the stop, not by the program`);
      await until(async () => !(await app.state()).busy.includes('lupa'), 25_000, 'the bot to be free');
    }
  });

  test('the window hung up the moment it started a task from the phone: the task ends as stopped and no program runs', async () => {
    app.fake.script([{ match: 'hung up', text: 'I ran to the end.', delayMs: 3000 }]);
    const { json } = await ask(url, 'tinta', 'A task whose window hung up');
    await claim(json.id);
    const text = JSON.stringify({ bot: 'tinta', task: 'x', phoneTask: json.id });
    const u = new URL(app.url);
    await new Promise((resolve) => {
      const req = http.request({ host: u.hostname, port: u.port, method: 'POST', path: '/api/run', headers: { Origin: app.url, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } });
      req.on('error', () => undefined);
      // The request leaves whole, and the connection closes behind it: the stop is there before the run is set up.
      req.end(text, () => {
        req.destroy();
        resolve();
      });
    });
    const p = await until(async () => {
      const now = await one(url, json.id);
      return now.state === 'working' ? null : now;
    }, 25_000, 'the task to end');
    assert.deepEqual([p.state, p.result], ['failed', 'The task was stopped on the computer before it finished.']);
    assert.equal(app.fake.calls().filter((c) => c.stdin.includes('hung up')).length, 0, 'no program was started for it');
  });
});

describe('a task that waits with nothing at the computer to answer', () => {
  let url;
  before(async () => {
    url = await fresh();
  });
  const access = async (bot, what, session) => (await app.call('POST', 'requests', { kind: 'access', bot, what, label: what, title: 'Allow "' + what + '"?', detail: 'I tried and was refused.', session })).json;
  /** Ten tasks that say they wait for the owner, stopped that long ago, in no conversation. */
  const tenWaiting = (ago) => {
    const now = Date.now();
    return Array.from({ length: 10 }, (_, i) => ({ id: 'pt' + String(i).padStart(12, '0'), bot: 'lupa', botName: 'Lupa', task: 'Old task ' + i, created: now - 2 * 3_600_000 + i, state: 'needs', claimed: now - 2 * 3_600_000, started: now - 2 * 3_600_000, ended: now - ago, ok: true, why: '', result: 'Stopped.', session: '', owner: 'access', yes: 0 }));
  };

  test('what a clone was refused is told to the window by name, so the request is raised and the task waits for it', async () => {
    app.fake.script([
      { match: 'shadow clones have finished', text: 'All parts joined. Here is the whole answer.' },
      { match: 'Your part', text: 'Part done another way; one command was refused.', denials: [{ tool_name: 'Bash' }] },
      { match: 'inventory in parts', text: 'I will split.\n```clones\n[{"tarefa":"count the shelves"},{"tarefa":"count the stock room"}]\n```' },
    ]);
    const { id, run } = await through(url, 'lupa', 'Do the inventory in parts');
    assert.equal(run.of('clone').filter((e) => e.on).length, 2, 'the bot did split in two');
    assert.deepEqual(run.of('botdone').flatMap((e) => e.denied), [], 'the end of a clone is not sent to the screen: the names are not there');
    assert.deepEqual([run.done.denials, run.done.denied], [2, ['Bash']], 'the end of the run carries them');
    const p = await one(url, id);
    assert.deepEqual([p.state, p.needs, p.result], ['needs', 'computer', 'All parts joined. Here is the whole answer.']);
    // The window raises the request from those names, as after any refusal.
    const req = await access('lupa', run.done.denied[0], run.sessionId);
    assert.equal(req.computer, true);
    aged(id, 20 * MIN);
    assert.equal((await one(url, id)).state, 'needs', 'with a request at the computer it waits as long as it takes');
    assert.equal((await app.call('POST', 'requests/' + req.id, { yes: false })).status, 200);
    assert.deepEqual([(await one(url, id)).state, (await one(url, id)).needs], ['done', '']);
    await app.call('DELETE', 'requests/' + req.id);
  });

  test('a refusal that names no tool, or one no request can carry, raises no request: the task does not wait for one', async () => {
    app.fake.script([
      { match: 'nameless refusal', text: 'I did it another way.', denials: [{}] },
      { match: 'strange refusal', text: 'I did that another way too.', denials: [{ tool_name: 'not a tool name!' }] },
    ]);
    const first = await through(url, 'lupa', 'A task with a nameless refusal');
    assert.deepEqual([first.run.done.denials, first.run.done.denied], [1, undefined], 'the refusal is counted, and there is no name to send');
    const a = await one(url, first.id);
    assert.deepEqual([a.state, a.needs, a.result], ['done', '', 'I did it another way.']);
    const second = await through(url, 'lupa', 'A task with a strange refusal');
    assert.equal(second.run.done.denied, undefined, 'the window could not ask for it');
    assert.equal((await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what: 'not a tool name!', title: 'Allow?', session: second.run.sessionId })).status, 400);
    assert.deepEqual([(await one(url, second.id)).state, (await one(url, second.id)).needs], ['done', '']);
  });

  test('a yes the window took and never carried out (it was reloaded): the phone says the answer was given, and the task ends when that stops counting', async () => {
    app.fake.script([{ match: 'customs form', text: 'I could not read the form.', denials: [{ tool_name: 'Read' }] }]);
    const { id, run } = await through(url, 'lupa', 'Read the customs form');
    const req = await access('lupa', 'Read', run.sessionId);
    await app.call('POST', 'requests/' + req.id, { yes: true });
    assert.equal((await app.call('DELETE', 'requests/' + req.id)).json.taken, true);
    assert.deepEqual(await openRequests(), [], 'nothing is left at the computer to answer');
    const kept = onDisk().find((p) => p.id === id);
    assert.ok(kept.yes > Date.now() + 20 * MIN && kept.yes <= Date.now() + 30 * MIN, 'the yes is written on the task, with the moment it stops counting');
    aged(id, 20 * MIN);
    const waits = await one(url, id);
    assert.deepEqual([waits.state, waits.needs], ['needs', 'answered'], 'while the yes counts the task waits for its run');
    // Half an hour later no run came for it.
    change(id, (p) => (p.yes = Date.now() - 1));
    const end = await one(url, id);
    assert.deepEqual([end.state, end.needs, end.result], ['done', '', 'I could not read the form.']);
    assert.equal(onDisk().find((p) => p.id === id).yes, 0);
  });

  test('the run that would carry the yes out is refused by the limit of the day: the task ends there', async () => {
    app.fake.script([
      { match: 'expensive', text: 'spent', usage: { input_tokens: 5000, output_tokens: 0, cache_creation_input_tokens: 0 } },
      { match: 'warranty terms', text: 'I could not read the terms.', denials: [{ tool_name: 'Read' }] },
    ]);
    const { id, run } = await through(url, 'lupa', 'Read the warranty terms');
    const req = await access('lupa', 'Read', run.sessionId);
    await app.call('POST', 'requests/' + req.id, { yes: true });
    await app.run({ bot: 'lupa', task: 'An expensive task at the computer' });
    await app.call('PUT', 'settings', { dailyBudget: 1000 });
    const refused = await carryOut(req, run.sessionId);
    await app.call('PUT', 'settings', { dailyBudget: 50_000_000 });
    assert.equal(refused.status, 429);
    const end = await one(url, id);
    assert.deepEqual([end.state, end.needs, end.result], ['done', '', 'I could not read the terms.'], 'the window does not try again, so the phone is not told to wait');
  });

  test('a run that only says it carries a yes out ends no task: there has to be a yes that a window took', async () => {
    app.fake.script([{ match: 'insurance policy', text: 'I could not read the policy.', denials: [{ tool_name: 'Read' }] }]);
    const { id, run } = await through(url, 'lupa', 'Read the insurance policy');
    const req = await access('lupa', 'Read', run.sessionId);
    await app.call('PUT', 'settings', { dailyBudget: 1000 });
    const refused = await app.run({ bot: 'lupa', task: 'Go on', session: run.sessionId, answered: true });
    await app.call('PUT', 'settings', { dailyBudget: 50_000_000 });
    assert.equal(refused.status, 429);
    assert.deepEqual([(await one(url, id)).state, (await one(url, id)).needs], ['needs', 'computer']);
    await app.call('POST', 'requests/' + req.id, { yes: false });
    await app.call('DELETE', 'requests/' + req.id);
  });

  test('the bot is excluded while its task waits: nobody can answer for it any more, and the task ends', async () => {
    assert.equal((await app.call('POST', 'bots', { name: 'Viajante', role: 'Visitor' })).status, 200);
    app.fake.script([{ match: 'before leaving', text: 'I could not search.', denials: [{ tool_name: 'WebSearch' }] }]);
    const { id, run } = await through(url, 'viajante', 'Search it before leaving');
    const req = await access('viajante', 'WebSearch', run.sessionId);
    aged(id, 20 * MIN);
    assert.equal((await view(url)).atComputer, 1);
    assert.equal((await one(url, id)).state, 'needs');
    await app.call('DELETE', 'bots/viajante');
    const v = await view(url);
    assert.equal(v.atComputer, 0, 'the computer shows no card for a bot that is gone');
    const end = v.tasks.find((p) => p.id === id);
    assert.deepEqual([end.state, end.bot, end.result], ['done', 'Viajante', 'I could not search.']);
    await app.call('DELETE', 'requests/' + req.id);
  });

  test('more conversations than one request can name: the one left out is not kept waiting', async () => {
    url = await fresh();
    const now = Date.now();
    const sessions = Array.from({ length: 13 }, (_, i) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0'));
    writeFileSync(file(), JSON.stringify(sessions.map((session, i) => ({ id: 'pt' + String(i).padStart(12, '0'), bot: 'lupa', botName: 'Lupa', task: 'Joined task ' + i, created: now - 30 * MIN + i, state: 'needs', claimed: now - 30 * MIN, started: now - 30 * MIN, ended: now - 20 * MIN, ok: true, why: '', result: 'Stopped.', session, owner: 'access', yes: 0 }))), 'utf8');
    let req;
    for (const session of sessions) req = await access('lupa', 'Bash', session);
    assert.equal(req.resumes.length, 12, 'one request names twelve conversations');
    const v = await view(url);
    assert.deepEqual(v.tasks.filter((p) => p.state !== 'needs').map((p) => [p.task, p.state, p.result]), [['Joined task 12', 'done', 'Stopped.']]);
    assert.equal(v.tasks.filter((p) => p.state === 'needs').length, 12);
    assert.equal(v.atComputer, 1);
    await app.call('DELETE', 'requests/' + req.id);
  });

  test('ten tasks that wait for nothing do not close the phone to new tasks', async () => {
    url = await fresh();
    writeFileSync(file(), JSON.stringify(tenWaiting(MIN)), 'utf8');
    assert.deepEqual(await ask(url, 'lupa', 'One more'), { status: 429, json: { error: 'needs' } }, 'for a few minutes they count: the window may be raising their requests');
    writeFileSync(file(), JSON.stringify(tenWaiting(6 * MIN)), 'utf8');
    assert.equal((await ask(url, 'lupa', 'One more')).status, 200);
    const v = await view(url);
    assert.deepEqual(v.tasks.filter((p) => p.task.startsWith('Old task')).map((p) => [p.state, p.result, p.needs]), Array(10).fill(['done', 'Stopped.', '']));
  });

  test('the window reading the line ends them too, and one that left no answer says what happened', async () => {
    url = await fresh();
    writeFileSync(file(), JSON.stringify(tenWaiting(6 * MIN).map((p, i) => (i ? p : { ...p, result: '' }))), 'utf8');
    await windowReads();
    assert.deepEqual(onDisk().map((p) => [p.state, p.why]), [['failed', 'lost'], ...Array(9).fill(['done', ''])]);
    assert.equal((await one(url, 'pt000000000000')).result, 'The bot stopped before finishing, and the request it made to you is no longer on the computer. Send the task again.');
    url = await fresh();
  });
});

describe('what the request at the computer says about a task from the phone', () => {
  let url;
  before(async () => {
    url = await fresh();
  });

  test('a request raised by a task from the phone carries what was asked there, on one line and cut', async () => {
    app.fake.script([{ match: 'quarterly', text: 'I could not open it.', denials: [{ tool_name: 'Read' }] }]);
    const { run } = await through(url, 'lupa', 'Read   the quarterly\nnumbers ' + 'and tell me more '.repeat(40));
    const req = (await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what: 'Read', label: 'Read files', title: 'Allow "Read files"?', session: run.sessionId })).json;
    assert.ok(req.asked.startsWith('Read the quarterly numbers and tell me more and tell me more'), 'as asked, on one line');
    assert.ok(req.asked.endsWith('…') && req.asked.length === 301, 'the beginning of a long task');
    assert.equal(req.computer, true);
    assert.equal((await openRequests()).find((r) => r.id === req.id).asked, req.asked, 'the window reads it with the request');
    await app.call('DELETE', 'requests/' + req.id);
  });

  test('a question for a person asked by a task from the phone says so too, and stays answerable on the phone', async () => {
    app.fake.script([{ match: 'bank panel', text: 'I need you.\n```ajuda\n{"motivo":"The bank asks for a code.","o_que_fazer":"Tell me when you typed it."}\n```' }]);
    const { run } = await through(url, 'lupa', 'Open the bank panel');
    const req = (await app.call('POST', 'requests', { kind: 'help', bot: 'lupa', title: 'The bank asks for a code.', detail: 'Tell me when you typed it.', session: run.sessionId })).json;
    assert.deepEqual([req.asked, req.computer], ['Open the bank panel', undefined]);
    assert.deepEqual(await onPhone(url), [req.id]);
    await app.call('DELETE', 'requests/' + req.id);
  });

  test('a request of a task typed at the computer says nothing about the phone, until a task from the phone joins it', async () => {
    app.fake.script([
      { match: 'stock sheet', text: 'I could not run it.', denials: [{ tool_name: 'Bash' }] },
      { match: 'typed here', text: 'I could not run it either.', denials: [{ tool_name: 'Bash' }] },
    ]);
    const typed = await app.run({ bot: 'lupa', task: 'A task typed here' });
    const req = (await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what: 'Bash', label: 'Commands', title: 'Allow "Commands"?', session: typed.sessionId })).json;
    assert.deepEqual(['asked' in req, 'computer' in req], [false, false]);
    const { run } = await through(url, 'lupa', 'Update the stock sheet');
    const joined = (await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what: 'Bash', label: 'Commands', title: 'Allow "Commands"?', session: run.sessionId })).json;
    assert.deepEqual([joined.id, joined.asked, joined.computer, joined.resumes.length], [req.id, 'Update the stock sheet', true, 2]);
    await app.call('DELETE', 'requests/' + req.id);
  });

  test('what was asked is still known after the line forgot the task: the conversation keeps it', async () => {
    app.fake.script([{ match: 'old ledger', text: 'I could not read it.', denials: [{ tool_name: 'Read' }] }]);
    const { run } = await through(url, 'lupa', 'Read the old ledger');
    rmSync(file(), { force: true });
    const req = (await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what: 'Read', label: 'Read files', title: 'Allow "Read files"?', session: run.sessionId })).json;
    assert.deepEqual([req.asked, req.computer], ['Read the old ledger', true]);
    await app.call('DELETE', 'requests/' + req.id);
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
