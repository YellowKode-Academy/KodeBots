// A stop that arrives while no program of the run is going: before the bot's program started, or
// while the orchestrator waits for a colleague that is busy. Nothing may start after the stop: a
// program started then has nobody to stop it, runs to its own end and spends the day's limit.
// The waits below are far shorter than the time the fake program would take, so a run that ends
// inside them ended because of the stop, on a slow computer too.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import { boot, skipStarterSkills, until } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot({ prepare: skipStarterSkills });
  // Nothing below may run if the CLI the API found is not the fake.
  await app.assertFakeClaude();
  // Each task is alone in what the bot receives: no excerpt of an earlier conversation.
  await app.call('PUT', 'settings', { recall: false });
});
after(() => app.close());

/** The fake program would take this long. Nothing here waits that long. */
const LONG = 45_000;
const WAIT = 25_000;
const busy = async () => (await app.state()).busy;
const block = (name, value) => '```' + name + '\n' + JSON.stringify(value) + '\n```';
const started = (text) => app.fake.calls().filter((c) => c.stdin.includes(text)).length;
/** The conversation with that title once it has a turn, or null: a run keeps it when it ends. */
async function kept(title) {
  const found = (await app.call('GET', 'sessions')).json.find((x) => x.title === title);
  const whole = found ? (await app.call('GET', `sessions/${found.id}`)).json : null;
  return whole?.turns?.length ? whole : null;
}
/** Asks for a run and hangs up as soon as the request has left: the server gets it whole, and the stop with it. */
function askAndHangUp(body) {
  const u = new URL(app.url);
  const text = JSON.stringify(body);
  return new Promise((resolve) => {
    const req = http.request({ host: u.hostname, port: u.port, method: 'POST', path: '/api/run', headers: { Origin: app.url, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } });
    req.on('error', () => undefined);
    req.end(text, () => {
      req.destroy();
      resolve();
    });
  });
}

describe('a stop before the program of the bot started', () => {
  test('the bot is free at once, and the conversation says the task was stopped', async () => {
    app.fake.script([{ match: 'never finished', text: 'I ran to the end.', delayMs: LONG }]);
    const controller = new AbortController();
    const at = Date.now();
    // The first thing the server says, before it prepares the bot's folder and starts the program.
    const run = await app.run({ bot: 'tinta', task: 'A task that is never finished' }, { signal: controller.signal, onEvent: (ev) => ev.t === 'session' && controller.abort() });
    await until(async () => !(await busy()).includes('tinta'), WAIT, 'the bot to be free');
    assert.ok(Date.now() - at < LONG, 'it ended because of the stop, not because the program ran to its end');
    const session = await until(() => kept('A task that is never finished'), WAIT, 'the conversation to be kept');
    assert.deepEqual([session.id, session.turns[0].ok, session.turns[0].result], [run.sessionId, false, 'Stopped by you.']);
    // The bot takes the next task right away.
    app.fake.script([{ match: 'next one', text: 'Done.' }]);
    assert.equal((await app.run({ bot: 'tinta', task: 'The next one' })).done.result, 'Done.');
  });

  test('a stop that arrives before the server is listening for it is not lost: no program is started', async () => {
    // The window that asked is gone (closed, reloaded, or the owner pressed stop) before the run was set up.
    app.fake.script([{ match: 'hung up', text: 'I ran to the end.', delayMs: 3000 }]);
    await askAndHangUp({ bot: 'byte', task: 'A task whose asker hung up' });
    const session = await until(() => kept('A task whose asker hung up'), WAIT, 'the run to end');
    assert.deepEqual([session.turns[0].ok, session.turns[0].result], [false, 'Stopped by you.'], 'nobody was there to read the answer: the bot did not work for nobody');
    assert.equal(started('hung up'), 0, 'no program was started');
    assert.ok(!(await busy()).includes('byte'));
  });
});

describe('a stop while the orchestrator waits for a busy colleague', () => {
  test('the colleague is not given the task, and stays busy with the one it already had', async () => {
    app.fake.script([
      { match: 'count the boxes', text: 'Counted: 12 boxes.' },
      { match: 'ask the team', text: `I will ask Lupa.\n\n${block('delegar', [{ bot: 'lupa', tarefa: 'Please count the boxes.' }])}` },
      { match: 'my own long task', text: 'My own task is done.', delayMs: LONG },
    ]);
    // Lupa is in the middle of a task of its own.
    const own = new AbortController();
    const ownRun = app.run({ bot: 'lupa', task: 'This is my own long task' }, { signal: own.signal });
    await until(async () => started('my own long task') === 1, WAIT, 'the colleague to be working');
    // The orchestrator hands Lupa a task and waits for it to be free. The owner stops the orchestrator there.
    const boss = new AbortController();
    const run = await app.run({ bot: 'maestro', task: 'Please ask the team' }, { signal: boss.signal, onEvent: (ev) => ev.t === 'handoff' && boss.abort() });
    assert.equal(run.of('handoff').length, 1);
    await until(async () => !(await busy()).includes('maestro'), WAIT, 'the orchestrator to be free');
    assert.ok((await busy()).includes('lupa'), 'the colleague is still busy with its own task: the stop of another run did not free it');
    assert.equal(started('count the boxes'), 0, 'and no program was started for the task that was handed over');
    // A direct task for Lupa is still refused while it works.
    assert.equal((await app.run({ bot: 'lupa', task: 'One more for Lupa' })).status, 409);
    own.abort();
    await ownRun;
    await until(async () => !(await busy()).includes('lupa'), WAIT, 'the colleague to be free');
    assert.equal(started('count the boxes'), 0, 'not later either');
  });
});
