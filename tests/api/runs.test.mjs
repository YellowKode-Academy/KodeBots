// POST run with the fake CLI: the stream, the flags, the model chosen, the history,
// failures, stopping, and runs at the same time.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertCleanError, boot, skipStarterSkills } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  // The starter skills are copied to the bot on every run; these tests do not need them.
  app = await boot({ prepare: skipStarterSkills });
  // Nothing below may run if the CLI the API found is not the fake.
  await app.assertFakeClaude();
});
after(() => app.close());

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const lastCall = () => app.fake.calls().at(-1);
const settings = (body) => app.call('PUT', 'settings', body);

describe('a plain run', () => {
  let r;
  let call;
  before(async () => {
    app.fake.reset();
    app.fake.script([{ match: 'PLAIN', text: 'Here is your answer.', usage: { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 3, cache_read_input_tokens: 9999 }, cost: 0.0123 }]);
    r = await app.run({ bot: 'lupa', task: 'PLAIN hello ção' });
    call = lastCall();
  });

  test('streams NDJSON events in order, ending with done', () => {
    assert.equal(r.status, 200);
    assert.deepEqual(r.events.map((e) => e.t), ['session', 'start', 'route', 'init', 'say', 'botdone', 'done']);
    const [session, start, route, init, say, botdone, done] = r.events;
    assert.match(session.id, UUID);
    assert.deepEqual({ team: session.team, project: session.project }, { team: false, project: '' });
    assert.deepEqual(start, { t: 'start', bot: 'lupa', mode: 'acceptEdits' });
    assert.deepEqual(route, { t: 'route', bot: 'lupa', model: 'Haiku', why: 'small task' });
    assert.deepEqual(init, { t: 'init', bot: 'lupa', model: 'claude-haiku-fake' });
    assert.deepEqual(say, { t: 'say', bot: 'lupa', text: 'Here is your answer.' });
    assert.deepEqual(botdone, { t: 'botdone', bot: 'lupa', ok: true, tokens: 123, denials: 0, denied: [] });
    assert.deepEqual(done, { t: 'done', bot: 'lupa', ok: true, result: 'Here is your answer.', tokens: 123, denials: 0 });
  });

  test('tokens are input + output + cache creation; cache reads are not counted', () => {
    assert.equal(r.done.tokens, 100 + 20 + 3);
  });

  test('the prompt goes through stdin, never on the command line', () => {
    assert.equal(call.stdin, 'PLAIN hello ção');
    assert.ok(!call.argv.join(' ').includes('PLAIN'));
  });

  test('the CLI runs headless in the folder of the bot with exactly the expected flags', () => {
    assert.equal(path.resolve(call.cwd), path.join(app.home, 'bots', 'lupa'));
    assert.deepEqual(call.argv, [
      '-p',
      '--output-format', 'stream-json',
      '--verbose',
      '--permission-mode', 'acceptEdits',
      '--strict-mcp-config',
      '--mcp-config', path.join(app.home, 'run', 'lupa.mcp.json'),
      '--settings', path.join(app.home, 'run', 'lupa.settings.json'),
      '--add-dir', path.join(app.home, 'vault'),
      '--model', 'haiku',
      '--fallback-model', 'sonnet',
      '--session-id', r.sessionId,
    ]);
    for (const flag of ['--dangerously-skip-permissions', '--continue', '--max-budget-usd']) assert.ok(!call.has(flag), flag);
  });

  test('the child does not inherit the markers of a parent Claude Code session', () => {
    assert.deepEqual(call.markers, { CLAUDECODE: 'not set', CLAUDE_CODE_ENTRYPOINT: 'not set', CLAUDE_CODE_SSE_PORT: 'not set' });
  });

  test('the Node.js that runs KodeBots is the last place the bot looks for node', () => {
    // On a computer with no Node.js of its own, an automation written as "node script" still finds one.
    assert.ok(call.nodeAt.at >= 0, 'it is on the search path');
    // Where the system's own folder holds Node.js (a Linux with Node.js from its packages) it was there already, in its own place.
    const system = process.platform === 'win32' ? [] : ['/usr/bin', '/bin'];
    if (!system.includes(path.dirname(process.execPath))) assert.equal(call.nodeAt.at, call.nodeAt.of - 1);
  });

  test('the run is stored in the history', async () => {
    const list = (await app.call('GET', 'sessions')).json;
    const s = list.find((x) => x.id === r.sessionId);
    assert.deepEqual({ botId: s.botId, botName: s.botName, projectId: s.projectId, title: s.title, tokens: s.tokens, team: s.team, turns: s.turns, last: s.last }, { botId: 'lupa', botName: 'Lupa', projectId: '', title: 'PLAIN hello ção', tokens: 123, team: false, turns: 1, last: 'Here is your answer.' });
    assert.ok(s.updated >= s.created);
    const full = await app.call('GET', `sessions/${r.sessionId}`);
    assert.equal(full.status, 200);
    assert.equal(full.json.turns.length, 1);
    const [turn] = full.json.turns;
    assert.deepEqual({ task: turn.task, steps: turn.steps, result: turn.result, ok: turn.ok, tokens: turn.tokens }, { task: 'PLAIN hello ção', steps: [{ bot: 'lupa', kind: 'say', text: 'Here is your answer.' }], result: 'Here is your answer.', ok: true, tokens: 123 });
  });

  test('and mirrored as a readable note in the notebook', async () => {
    const s = (await app.call('GET', `sessions/${r.sessionId}`)).json;
    assert.match(s.note, /^\d{4}-\d\d-\d\d Lupa - PLAIN hello ção \([0-9a-f]{4}\)\.md$/);
    const text = readFileSync(path.join(app.home, 'vault', 'Sessoes', s.note), 'utf8');
    assert.match(text, /^---\nbot: Lupa\nprojeto: \ninicio: .+\ntokens: 123\ntags: \[kodebots, sessao\]\n---\n# PLAIN hello ção\n/);
    assert.match(text, /## Request \(.+\)\n\nPLAIN hello ção\n/);
    assert.match(text, /### What happened\n\n- \*\*Lupa\*\*: Here is your answer\./);
    assert.match(text, /### Answer\n\nHere is your answer\./);
    const note = await app.call('GET', `note?path=${encodeURIComponent(`Sessoes/${s.note}`)}`);
    assert.equal(note.status, 200, 'the owner can open it in the Notebook');
  });

  test('usage shows the tokens and the cost of the run', async () => {
    assert.equal((await app.state()).usage.tokens, 123);
    const { bots, days, models } = (await app.call('GET', 'usage')).json;
    assert.deepEqual(bots.lupa, { today: 123, week: 123, month: 123, cost: 0.0123, runs: 1, tools: {} });
    assert.deepEqual(Object.values(days), [{ tokens: 123, cost: 0.0123 }]);
    assert.equal(models.haiku.runs, 1);
    assert.equal(models.haiku.failed, 0);
    assert.ok(models.haiku.ms > 0);
  });

  test('the bot is free again', async () => {
    assert.deepEqual((await app.state()).busy, []);
  });
});

describe('what is refused before anything runs', () => {
  test('unknown bot, empty task', async () => {
    app.fake.reset();
    for (const [body, status] of [
      [{ bot: 'ghost', task: 'x' }, 404],
      [{ task: 'x' }, 404],
      [{ bot: '../lupa', task: 'x' }, 404],
      [{ bot: 'LUPA', task: 'x' }, 404],
      [{ bot: ['lupa'], task: 'x' }, 200],
      [{ bot: 'lupa' }, 400],
      [{ bot: 'lupa', task: '' }, 400],
      [{ bot: 'lupa', task: '   \n ' }, 400],
      [{ bot: 'lupa', task: null }, 400],
      [{}, 404],
    ]) {
      const res = await app.run(body);
      assert.equal(res.status, status, JSON.stringify(body));
      if (status !== 200) assertCleanError(res, app.home, JSON.stringify(body));
    }
    assert.equal(app.fake.calls().length, 1, 'only the valid request reached the CLI');
  });

  test('a task longer than 20,000 characters is cut', async () => {
    app.fake.reset();
    await app.run({ bot: 'lupa', task: 'z'.repeat(30_000) });
    assert.equal(lastCall().stdin.length, 20_000);
  });

  test('wrong types in the other fields do not break the run', async () => {
    for (const extra of [{ project: 7, session: 7, taskId: 7 }, { project: ['x'], session: {}, taskId: {} }, { project: '../..', session: '../../settings', taskId: '../x' }, { project: null, session: null, taskId: null }]) {
      const res = await app.run({ bot: 'lupa', task: 'types', ...extra });
      assert.equal(res.status, 200, JSON.stringify(extra));
      assert.equal(res.done?.ok, true, JSON.stringify(extra));
    }
  });
});

describe('permission mode and spending cap', () => {
  test('the mode of the settings travels on the command line; a bot with its own mode uses it', async () => {
    await settings({ permissionMode: 'plan' });
    let r = await app.run({ bot: 'lupa', task: 'mode' });
    assert.equal(lastCall().arg('--permission-mode'), 'plan');
    assert.equal(r.of('start')[0].mode, 'plan');
    const made = (await app.call('POST', 'bots', { name: 'Livre', mode: 'bypassPermissions' })).json;
    r = await app.run({ bot: made.id, task: 'mode' });
    assert.equal(lastCall().arg('--permission-mode'), 'bypassPermissions');
    assert.equal(r.of('start')[0].mode, 'bypassPermissions');
    await settings({ permissionMode: 'acceptEdits' });
  });

  test('the per-task spending cap becomes --max-budget-usd, and is absent when there is none', async () => {
    await settings({ taskCap: 2.5 });
    await app.run({ bot: 'lupa', task: 'cap' });
    assert.equal(lastCall().arg('--max-budget-usd'), '2.5');
    await settings({ taskCap: 0 });
    await app.run({ bot: 'lupa', task: 'cap' });
    assert.ok(!lastCall().has('--max-budget-usd'));
  });
});

describe('which model runs the task', () => {
  const route = async (task, bot = 'lupa') => {
    const r = await app.run({ bot, task });
    const c = lastCall();
    return { model: c.arg('--model'), fallback: c.arg('--fallback-model'), route: r.of('route')[0], init: r.of('init')[0] };
  };

  test('"economic automatic" sends a small task to Haiku', async () => {
    const x = await route('What time is it in Lisbon?');
    assert.deepEqual([x.model, x.fallback, x.route.model, x.route.why], ['haiku', 'sonnet', 'Haiku', 'small task']);
  });

  test('a writing or research task goes to Sonnet', async () => {
    for (const task of ['Write a post about our new cake', 'Pesquise os concorrentes da padaria', 'Redacta un correo para el cliente']) {
      const x = await route(task);
      assert.deepEqual([x.model, x.fallback, x.route.model, x.route.why], ['sonnet', undefined, 'Sonnet', 'medium task'], task);
    }
  });

  test('a long request goes to Sonnet and a very long one to Opus', async () => {
    assert.equal((await route('hello '.repeat(60))).model, 'sonnet');
    assert.equal((await route('hello '.repeat(300))).model, 'opus');
  });

  test('a hard task goes to Opus, with Sonnet as the fallback', async () => {
    for (const task of ['Refactor the database code', 'Crie um site para a loja', 'Haz una auditoría de seguridad']) {
      const x = await route(task);
      assert.deepEqual([x.model, x.fallback, x.route.model, x.route.why], ['opus', 'sonnet', 'Opus', 'hard or long task'], task);
    }
  });

  test('what the owner rules out does not count as the task', async () => {
    assert.equal((await route('Say hi, no code and without research please')).model, 'haiku');
  });

  test('the notes KodeBots appends to the prompt do not change the size of the task', async () => {
    const p = (await app.call('POST', 'projects', { name: 'Database migration strategy' })).json;
    const r = await app.run({ bot: 'lupa', task: 'Say hi', project: p.id });
    assert.equal(lastCall().arg('--model'), 'haiku');
    assert.match(lastCall().stdin, /Database migration strategy/);
    assert.equal(r.of('route')[0].model, 'Haiku');
  });

  test('a bot with its own model uses it and no route is announced', async () => {
    const made = (await app.call('POST', 'bots', { name: 'Fixo', model: 'opus' })).json;
    const r = await app.run({ bot: made.id, task: 'hi' });
    assert.deepEqual([lastCall().arg('--model'), lastCall().arg('--fallback-model')], ['opus', 'sonnet']);
    assert.deepEqual(r.of('route'), []);
  });

  test('a model fixed in the settings is used for every bot without one', async () => {
    await settings({ model: 'sonnet' });
    let x = await route('Refactor the database code');
    assert.deepEqual([x.model, x.fallback, x.route], ['sonnet', undefined, undefined]);
    await settings({ model: 'claude-opus-4-1' });
    x = await route('hi');
    assert.deepEqual([x.model, x.fallback], ['claude-opus-4-1', 'sonnet']);
  });

  test('"Claude Code default" on an old CLI falls back to an alias it accepts', async () => {
    // The fake reports version 0.0.0, older than the first CLI that accepts the newest default.
    await settings({ model: '' });
    const x = await route('hi');
    assert.deepEqual([x.model, x.fallback], ['sonnet', undefined]);
    await settings({ model: 'kb-auto' });
  });
});

describe('conversations', () => {
  let first;
  before(async () => {
    app.fake.script([{ match: 'CONV', text: 'ok', usage: { input_tokens: 7, output_tokens: 3 } }]);
    first = await app.run({ bot: 'tinta', task: 'CONV  first   message\nwith a second line that makes the title longer than seventy characters for sure' });
  });

  test('the title is the first 70 characters of the request, on one line', async () => {
    const s = (await app.call('GET', `sessions/${first.sessionId}`)).json;
    assert.equal(s.title, 'CONV first message with a second line that makes the title longer than');
    assert.equal(s.title.length, 70);
  });

  test('a follow-up resumes the same session of the CLI and is added to the same conversation', async () => {
    const again = await app.run({ bot: 'tinta', task: 'CONV second', session: first.sessionId });
    assert.equal(again.sessionId, first.sessionId);
    const c = lastCall();
    assert.equal(c.arg('--resume'), first.sessionId);
    assert.ok(!c.has('--session-id'));
    const s = (await app.call('GET', `sessions/${first.sessionId}`)).json;
    assert.deepEqual(s.turns.map((t) => t.task.slice(0, 11)), ['CONV  first', 'CONV second']);
    assert.equal(s.tokens, 20);
    assert.equal(s.title.slice(0, 10), 'CONV first', 'the title stays');
    assert.equal(readdirSync(path.join(app.home, 'vault', 'Sessoes')).filter((n) => n.includes(first.sessionId.slice(0, 4))).length, 1, 'one note, updated');
    assert.equal((await app.call('GET', 'sessions')).json.find((x) => x.id === first.sessionId).turns, 2);
  });

  test('a follow-up is never a small task: it goes at least to Sonnet', async () => {
    await app.run({ bot: 'tinta', task: 'CONV ok', session: first.sessionId });
    assert.equal(lastCall().arg('--model'), 'sonnet');
  });

  test("the session of another bot, or one that does not exist, starts a new conversation", async () => {
    for (const session of [first.sessionId, '00000000-0000-0000-0000-000000000000', 'not-a-uuid', '../../settings']) {
      const r = await app.run({ bot: 'byte', task: 'CONV other', session });
      assert.notEqual(r.sessionId, first.sessionId);
      assert.match(r.sessionId, UUID);
      assert.equal(lastCall().arg('--session-id'), r.sessionId);
      assert.ok(!lastCall().has('--resume'));
    }
    assert.equal((await app.call('GET', `sessions/${first.sessionId}`)).json.turns.length, 3, 'the conversation of the first bot is untouched');
  });

  test('a title full of path characters still becomes a note inside the conversations folder', async () => {
    const before = readdirSync(path.join(app.home, 'vault'));
    const r = await app.run({ bot: 'byte', task: 'CONV ..\\..\\x/../../y: *?"<>|#^[] end' });
    const s = (await app.call('GET', `sessions/${r.sessionId}`)).json;
    assert.ok(!/[\\/:*?"<>|#^[\]]/.test(s.note), s.note);
    assert.ok(existsSync(path.join(app.home, 'vault', 'Sessoes', s.note)));
    assert.deepEqual(readdirSync(path.join(app.home, 'vault')), before, 'nothing new beside the conversations folder');
  });

  test('GET sessions/:id with an unknown or malformed id is a 404', async () => {
    for (const id of ['00000000-0000-0000-0000-000000000000', 'nope', 'UPPER', first.sessionId.toUpperCase(), `${first.sessionId}.json`, '%2e%2e']) {
      const res = await app.call('GET', `sessions/${id}`);
      assert.equal(res.status, 404, id);
      assertCleanError(res, app.home, id);
    }
  });

  test('a deleted conversation goes to the trash, with its note, and is written in the diary', async () => {
    const r = await app.run({ bot: 'byte', task: 'CONV to delete' });
    const s = (await app.call('GET', `sessions/${r.sessionId}`)).json;
    const res = await app.call('DELETE', `sessions/${r.sessionId}`);
    assert.deepEqual([res.status, res.json], [200, { ok: true }]);
    assert.equal((await app.call('GET', `sessions/${r.sessionId}`)).status, 404);
    assert.ok(!(await app.call('GET', 'sessions')).json.some((x) => x.id === r.sessionId));
    assert.ok(!existsSync(path.join(app.home, 'vault', 'Sessoes', s.note)));
    const trash = app.trash();
    assert.ok(trash.includes(`${r.sessionId}.json`) && trash.includes(s.note));
    assert.equal(JSON.parse(readFileSync(path.join(app.home, 'trash', `${r.sessionId}.json`), 'utf8')).turns[0].task, 'CONV to delete');
    const line = app.diary().split('\n').find((l) => l.includes(`${r.sessionId}.json`));
    assert.match(line, /\*\*owner\*\* deleted the conversation "CONV to delete" \(Byte\); copy in trash\//);
    assert.equal((await app.call('DELETE', `sessions/${r.sessionId}`)).status, 404, 'deleting twice');
    for (const id of ['nope', '..', 'settings']) assert.equal((await app.call('DELETE', `sessions/${id}`)).status, 404);
  });
});
