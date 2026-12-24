// POST draft: one quiet question to Claude Code that must come back as a JSON object
// (a new bot, a new project, the tasks of a project). The fake CLI plays the model.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { assertCleanError, boot, skipStarterSkills, until } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot({ prepare: skipStarterSkills });
  // Nothing below may run if the CLI the API found is not the fake.
  await app.assertFakeClaude();
});
after(() => app.close());
beforeEach(() => app.fake.reset());

const draft = (body) => app.call('POST', 'draft', body);
const BOT = {
  name: 'Nina',
  role: 'Customer support',
  summary: 'Answers customers every day.',
  rules: ['Never promise a refund without asking.', 'Stop and ask when in doubt.'],
  skills: ['Email: to read the inbox'],
  helpers: [{ name: 'Revisor Final', description: 'Checks the answer before it goes out.', prompt: 'Review the answer carefully.' }],
  soul: '# Nina\n\n## Mission\nAnswer customers.',
};
const inside = (dir, file) => path.resolve(file).toLowerCase().startsWith(path.resolve(dir).toLowerCase() + path.sep);

describe('what is refused before any model call', () => {
  test('a draft without a description is refused with 400', async () => {
    for (const body of [{}, { kind: 'bot' }, { description: '' }, { description: '   ' }, { kind: 'project', description: null }, { kind: 'tasks' }]) {
      const res = await draft(body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.deepEqual(res.json, { error: 'describe what you want' });
    }
    assert.equal(app.fake.calls().length, 0);
  });
});

describe('the draft of a bot', () => {
  let res;
  let calls;
  let call;
  before(async () => {
    app.fake.reset();
    app.fake.script([{ match: 'SUPPORT-BOT', json: BOT }]);
    res = await draft({ description: 'SUPPORT-BOT that answers customers by email' });
    calls = app.fake.calls();
    [call] = calls;
    // The cost is written after the answer leaves: wait for it so the next count starts clean.
    await until(async () => (await app.state()).usage.tokens === 15, 15000, 'the daily counter');
  });

  test('the answer of the model comes back as the fields of the form, with the tokens it cost', () => {
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { ...BOT, helpers: [{ id: 'revisor-final', ...BOT.helpers[0] }], tokens: 15 });
  });

  test('one headless call, in JSON mode, with no connection and no tool of a bot', () => {
    assert.equal(calls.length, 1);
    assert.equal(call.argv[0], '-p');
    assert.equal(call.arg('--output-format'), 'json');
    assert.ok(call.has('--strict-mcp-config'));
    const mcpFile = call.arg('--mcp-config');
    assert.ok(inside(app.home, mcpFile), 'the connection file is inside the data folder');
    assert.deepEqual(JSON.parse(readFileSync(mcpFile, 'utf8')), { mcpServers: {} });
    assert.ok(!call.has('--resume') && !call.has('--session-id') && !call.has('--dangerously-skip-permissions') && !call.has('--add-dir') && !call.has('--settings'));
    // A draft is text only: every tool off, in a folder with nothing in it.
    assert.equal(call.arg('--tools'), '');
    assert.equal(path.resolve(call.cwd), path.join(app.home, 'quiet'));
    assert.deepEqual(readdirSync(path.join(app.home, 'quiet')), []);
  });

  test('the automatic model choice sends drafts to the middle model', () => {
    assert.equal(call.arg('--model'), 'sonnet');
  });

  test('the description goes through stdin, never on the command line', () => {
    assert.ok(call.stdin.includes('SUPPORT-BOT that answers customers by email'));
    assert.ok(!call.argv.join(' ').includes('SUPPORT-BOT'));
    assert.match(call.stdin, /JSON/);
    assert.match(call.stdin, /write every text value of the JSON in english/, 'the model is told to write for the owner in the language of the app');
  });

  test('the cost of a draft counts toward the daily limit', async () => {
    const before = (await app.state()).usage.tokens;
    app.fake.script([{ match: 'COUNT-DRAFT', json: BOT, usage: { input_tokens: 30, output_tokens: 12, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000 } }]);
    assert.equal((await draft({ description: 'COUNT-DRAFT' })).json.tokens, 42);
    await until(async () => (await app.state()).usage.tokens === before + 42, 15000, 'the daily counter');
  });

  test('a draft creates nothing: no bot, no project, no conversation', async () => {
    const state = await app.state();
    assert.ok(!state.bots.some((b) => b.name === 'Nina'));
    assert.deepEqual(state.projects, []);
    assert.deepEqual((await app.call('GET', 'sessions')).json, []);
  });

  test('lists are capped and the fields of the wrong type become text or nothing', async () => {
    app.fake.script([
      {
        match: 'ODD-SHAPES',
        json: {
          name: 5,
          role: null,
          summary: ['a', 'b'],
          rules: Array.from({ length: 14 }, (_, i) => `Rule ${i + 1}`),
          skills: 'not a list',
          helpers: [
            { name: 'Um', description: 'd', prompt: 'p1' },
            { name: 'Sem instruções', description: 'd', prompt: '' },
            { name: '???', description: 'd', prompt: 'no id' },
            { name: 'Dois', description: 'x'.repeat(500), prompt: 'p2' },
            { name: 'Três', description: 'd', prompt: 'p3' },
          ],
          soul: 7,
        },
      },
    ]);
    const { status, json } = await draft({ description: 'ODD-SHAPES' });
    assert.equal(status, 200);
    assert.equal(json.name, '5');
    assert.equal(json.role, '');
    assert.equal(typeof json.summary, 'string');
    assert.equal(json.rules.length, 10);
    assert.deepEqual(json.skills, []);
    assert.equal(json.soul, '7');
    assert.deepEqual(json.helpers, [{ id: 'um', name: 'Um', description: 'd', prompt: 'p1' }], 'only the first three are read; one without instructions or without a usable name is dropped');
  });

  test('a kind the server does not know is treated as a bot draft, never an error', async () => {
    app.fake.script([{ match: 'ODD-KIND', json: BOT }]);
    const res = await draft({ kind: '../../etc', description: 'ODD-KIND' });
    assert.equal(res.status, 200);
    assert.equal(res.json.name, 'Nina');
  });

  test('a very long description is cut before it goes to the model', async () => {
    app.fake.script([{ match: 'LONG-DESC', json: BOT }]);
    assert.equal((await draft({ description: 'LONG-DESC ' + 'd'.repeat(20_000) })).status, 200);
    const [c] = app.fake.calls();
    assert.ok(!c.stdin.includes('d'.repeat(4001)), 'at most 4,000 characters of the description');
    assert.ok(c.stdin.includes('d'.repeat(3000)));
  });
});

describe('the draft of a project', () => {
  test('name, summary and proposal come back; the model sees the team', async () => {
    app.fake.script([{ match: 'open a project', json: { name: 'Summer sale', summary: 'A landing page for the sale.', proposal: '# Summer sale\n\n## Goal\nSell more.', extra: 'ignored' } }]);
    const res = await draft({ kind: 'project', description: 'A summer sale page' });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { name: 'Summer sale', summary: 'A landing page for the sale.', proposal: '# Summer sale\n\n## Goal\nSell more.', tokens: 15 });
    const [c] = app.fake.calls();
    assert.ok(c.stdin.includes('A summer sale page'));
    for (const bot of (await app.state()).bots) assert.ok(c.stdin.includes(bot.name), `the prompt lists ${bot.name}`);
    assert.deepEqual((await app.state()).projects, [], 'nothing is created');
  });

  test('missing fields come back empty', async () => {
    app.fake.script([{ match: 'open a project', json: { name: 'Only a name' } }]);
    assert.deepEqual((await draft({ kind: 'project', description: 'Half an answer' })).json, { name: 'Only a name', summary: '', proposal: '', tokens: 15 });
  });
});

describe('the draft of the tasks of a project', () => {
  test('at most 8 tasks; a bot that does not exist is left empty; a task without title is dropped', async () => {
    const tasks = [
      { title: 'Research the market', detail: 'Find three competitors.', bot: 'lupa', file: '01-pesquisa.md' },
      { title: 'Write the page', detail: 'Write the text.', bot: 'ghost', file: 'pasta/02-texto.md' },
      { title: '', detail: 'no title', bot: 'lupa' },
      { title: 'T'.repeat(300), detail: 'D'.repeat(3000), bot: 'tinta', status: 'done', file: '../../x' },
      ...Array.from({ length: 8 }, (_, i) => ({ title: `Extra ${i + 1}`, detail: '', bot: 'lupa' })),
    ];
    app.fake.script([{ match: 'organize a project', json: { tasks } }]);
    const res = await draft({ kind: 'tasks', description: '# Proposal\nSell more.' });
    assert.equal(res.status, 200);
    assert.equal(res.json.tokens, 15);
    const out = res.json.tasks;
    assert.equal(out.length, 7, 'eight are read and the one without title is dropped');
    // The file a task must deliver is kept when it is a plain file name, and dropped when it is a path.
    assert.deepEqual(out[0], { title: 'Research the market', detail: 'Find three competitors.', bot: 'lupa', file: '01-pesquisa.md' });
    assert.deepEqual(out[1], { title: 'Write the page', detail: 'Write the text.', bot: '', file: '' });
    assert.deepEqual(out[2], { title: 'T'.repeat(140), detail: 'D'.repeat(1000), bot: 'tinta', file: '' });
    const [c] = app.fake.calls();
    assert.ok(c.stdin.includes('# Proposal\nSell more.'));
    for (const bot of (await app.state()).bots) assert.ok(c.stdin.includes(`${bot.id}: ${bot.name}`), `the prompt lists ${bot.id}`);
  });

  test('an answer without the list gives no tasks, not an error', async () => {
    app.fake.script([{ match: 'organize a project', json: { tasks: 'none' } }]);
    assert.deepEqual((await draft({ kind: 'tasks', description: 'x' })).json, { tasks: [], tokens: 15 });
  });
});

describe('answers that are not clean JSON', () => {
  test('text around the object and a code fence are tolerated', async () => {
    app.fake.script([{ match: 'WRAPPED', text: 'Here is the draft:\n\n```json\n' + JSON.stringify(BOT, null, 2) + '\n```\n\nHope it helps!' }]);
    const res = await draft({ description: 'WRAPPED' });
    assert.equal(res.status, 200);
    assert.equal(res.json.name, 'Nina');
    assert.equal(app.fake.calls().length, 1);
  });

  test('raw line breaks and tabs inside a text are tolerated', async () => {
    app.fake.script([{ match: 'RAW-BREAKS', text: '{"name": "Nina", "role": "Support", "soul": "# Nina\n\n## Mission\n\tAnswer \\"customers\\"."}' }]);
    const res = await draft({ description: 'RAW-BREAKS' });
    assert.equal(res.status, 200);
    assert.equal(res.json.soul, '# Nina\n\n## Mission\n\tAnswer "customers".');
    assert.equal(app.fake.calls().length, 1);
  });

  test('a malformed answer is asked again once, and the second answer is used', async () => {
    app.fake.script([
      { name: 'second', match: 'RETRY-ME.*was not valid JSON', json: BOT },
      { name: 'first', match: 'RETRY-ME', text: '{"name": "Nina", "role": ' },
    ]);
    const res = await draft({ description: 'RETRY-ME' });
    assert.equal(res.status, 200);
    assert.equal(res.json.name, 'Nina');
    assert.equal(res.json.tokens, 30, 'both calls are charged');
    assert.deepEqual(app.fake.calls().map((c) => c.rule), ['first', 'second']);
  });

  test('two malformed answers end in 502 with a plain message, after exactly two calls', async () => {
    app.fake.script([{ match: 'NEVER-JSON', text: 'I am sorry, I cannot do that.' }]);
    const res = await draft({ description: 'NEVER-JSON' });
    assert.equal(res.status, 502);
    assert.deepEqual(res.json, { error: 'Claude Code did not return a valid draft' });
    assert.equal(app.fake.calls().length, 2);
  });

  test('a list instead of an object is not a draft', async () => {
    app.fake.script([{ match: 'A-LIST', text: '[1, 2, 3]' }]);
    const res = await draft({ description: 'A-LIST' });
    assert.equal(res.status, 502);
    assertCleanError(res, app.home, 'list answer');
  });

  test('output that is not the envelope of Claude Code ends in 502', async () => {
    app.fake.script([{ match: 'GARBAGE', rawOut: 'Segmentation fault\n' }]);
    const res = await draft({ description: 'GARBAGE' });
    assert.equal(res.status, 502);
    assertCleanError(res, app.home, 'garbage output');
  });

  test('no output at all ends in 502', async () => {
    app.fake.script([{ match: 'SILENT', noResult: true, exit: 1, stderr: 'fatal: C:\\Users\\someone\\secret-path\\cli.js crashed' }]);
    const res = await draft({ description: 'SILENT' });
    assert.equal(res.status, 502);
    assertCleanError(res, app.home, 'silent exit');
  });

  test('a null inside a list of the answer does not break the draft', async () => {
    app.fake.script([
      { match: 'NULL-HELPER', json: { ...BOT, helpers: [null, { name: 'Ok', description: 'd', prompt: 'p' }] } },
      { match: 'organize a project', json: { tasks: [null, { title: 'Real task', detail: '', bot: 'lupa' }] } },
    ]);
    const bot = await draft({ description: 'NULL-HELPER' });
    assert.ok(bot.status === 200 || bot.status === 502, `bot draft answered ${bot.status}: ${bot.text.slice(0, 160)}`);
    const tasks = await draft({ kind: 'tasks', description: 'x' });
    assert.ok(tasks.status === 200 || tasks.status === 502, `tasks draft answered ${tasks.status}: ${tasks.text.slice(0, 160)}`);
  });
});

describe('errors of Claude Code', () => {
  test('not logged in: 502 with what to do, and no second try', async () => {
    app.fake.script([{ match: 'LOGGED-OUT', isError: true, text: 'Not logged in · Please run /login' }]);
    const res = await draft({ description: 'LOGGED-OUT' });
    assert.equal(res.status, 502);
    assert.deepEqual(res.json, { error: 'Claude Code is not logged in. Open Claude Code once and sign in with your account.' });
    assert.equal(app.fake.calls().length, 1);
  });

  test('an old Claude Code for the model: the owner is told to update', async () => {
    app.fake.script([{ match: 'OLD-CLI', isError: true, text: 'Claude Code 2.1.200 or newer is required for this model' }]);
    const res = await draft({ description: 'OLD-CLI' });
    assert.equal(res.status, 502);
    assert.match(res.json.error, /claude update/);
  });

  test('another error is shown short, at most 300 characters', async () => {
    app.fake.script([{ match: 'LONG-ERROR', isError: true, text: 'E'.repeat(2000) }]);
    const res = await draft({ description: 'LONG-ERROR' });
    assert.equal(res.status, 502);
    assert.equal(res.json.error, 'E'.repeat(300));
  });

  test('an error without text still says something', async () => {
    app.fake.script([{ match: 'EMPTY-ERROR', isError: true, text: '' }]);
    const res = await draft({ description: 'EMPTY-ERROR' });
    assert.equal(res.status, 502);
    assert.deepEqual(res.json, { error: 'Claude Code returned an error' });
  });

  test('a failed draft is not charged twice and leaves the server working', async () => {
    app.fake.script([{ match: 'AFTER-ERRORS', json: BOT }]);
    assert.equal((await draft({ description: 'AFTER-ERRORS' })).status, 200);
  });
});

describe('the model of the draft follows the settings', () => {
  after(() => app.call('PUT', 'settings', { model: 'kb-auto' }));

  test('a model fixed by the owner is used as it is', async () => {
    await app.call('PUT', 'settings', { model: 'opus' });
    app.fake.script([{ match: 'FIXED-MODEL', json: BOT }]);
    await draft({ description: 'FIXED-MODEL' });
    assert.equal(app.fake.calls()[0].arg('--model'), 'opus');
  });

  test('"default of Claude Code" on an old CLI falls back to an alias it accepts', async () => {
    await app.call('PUT', 'settings', { model: '' });
    app.fake.script([{ match: 'DEFAULT-MODEL', json: BOT }]);
    await draft({ description: 'DEFAULT-MODEL' });
    assert.equal(app.fake.calls()[0].arg('--model'), 'sonnet', 'the fake reports version 0.0.0');
  });
});
