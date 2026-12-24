// Small rules that each closed a doubt found while testing: a suggestion written by Claude is
// counted and obeys the daily limit, a bot is edited field by field, an old file is not taken
// for a new delivery, a bot that asks for a person stops its task, and the newest version of
// Claude Code that was seen is remembered while the computer is offline.
import assert from 'node:assert/strict';
import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertClientError, boot, skipStarterSkills, until } from '../helpers/api/harness.mjs';

let app;
let pid;
let dir;
before(async () => {
  app = await boot({
    version: '9.9.9 (fake)',
    prepare(home) {
      skipStarterSkills(home);
      // What an earlier day learned from the registry. No npm is on the PATH of this file: it is "offline".
      writeFileSync(path.join(home, 'latest-claude.json'), JSON.stringify({ at: Date.now() - 13 * 3_600_000, version: '99.0.0' }));
    },
  });
  await app.assertFakeClaude();
  pid = (await app.call('POST', 'projects', { name: 'Pontas' })).json.id;
  dir = path.join(app.home, 'vault', 'Projetos', pid);
});
after(() => app.close());

const usage = async () => (await app.call('GET', 'usage')).json;
const settings = (body) => app.call('PUT', 'settings', body);
const CHECKER = '^You are the checker';
const checkerCalls = () => app.fake.calls().filter((c) => c.stdin.startsWith('You are the checker'));
let n = 0;
async function boardTask({ file = '', rules, bot = 'lupa' }) {
  const id = `p-${++n}`;
  await app.call('POST', `projects/${pid}/tasks`, { id, title: `Ponta ${n}`, file, bot });
  app.fake.reset();
  app.fake.script(rules);
  const r = await app.run({ bot, project: pid, taskId: id, task: `LOOSE ${id}` });
  const task = (await app.call('GET', `projects/${pid}/tasks`)).json.find((t) => t.id === id);
  return { r, task };
}

describe('offline, the newest Claude Code that was seen is remembered', () => {
  test('the notice still names the version learned before, and the file is not emptied', async () => {
    const list = (await app.call('GET', 'notices')).json;
    assert.ok(list.some((x) => x.id === 'cc-99.0.0'), list.map((x) => x.id).join(', '));
    assert.equal(app.readJson('latest-claude.json').version, '99.0.0');
  });

  test('looking again right away does not ask again and keeps the same answer', async () => {
    const before = Date.now();
    for (let i = 0; i < 3; i++) assert.ok((await app.call('GET', 'notices')).json.some((x) => x.id === 'cc-99.0.0'));
    assert.ok(Date.now() - before < 15_000, 'no 20 second wait for a registry that does not answer at each look');
  });
});

describe('a bot is edited field by field', () => {
  test('a field left out keeps its value', async () => {
    const before = (await app.call('GET', 'bots/tinta')).json;
    const res = await app.call('PUT', 'bots/tinta', { role: 'Only the role changed' });
    assert.equal(res.status, 200, res.text);
    const after = (await app.call('GET', 'bots/tinta')).json;
    assert.deepEqual(after, { ...before, role: 'Only the role changed' });
    assert.equal(app.read('bots', 'tinta', 'SOUL.md'), before.soul, 'the text of the bot is untouched');
  });

  test('an empty edit changes nothing', async () => {
    const before = (await app.call('GET', 'bots/tinta')).json;
    assert.equal((await app.call('PUT', 'bots/tinta', {})).status, 200);
    assert.deepEqual((await app.call('GET', 'bots/tinta')).json, before);
  });

  test('a bot is not created without a name', async () => {
    const before = (await app.state()).bots.length;
    for (const body of [{}, { name: '' }, { name: '   ' }, { role: 'no name' }]) {
      const res = await app.call('POST', 'bots', body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assertClientError(res, app.home);
    }
    assert.equal((await app.state()).bots.length, before);
  });
});

describe('an old file is not a new delivery', () => {
  test('the file was already there and the bot did not touch it: the owner is told, and no model is asked', async () => {
    mkdirSync(dir, { recursive: true });
    const old = path.join(dir, '01-antigo.md');
    writeFileSync(old, '# From last month\n');
    const past = new Date(Date.now() - 3_600_000);
    utimesSync(old, past, past);
    const { task, r } = await boardTask({ file: '01-antigo.md', rules: [{ match: CHECKER, json: { aprovado: true, motivo: 'fine' } }, { match: 'LOOSE', text: 'Done, the file is there.' }] });
    assert.equal(task.status, 'review', 'it waits for the owner');
    assert.match(task.check, /^ajuste: The file 01-antigo\.md already existed and was not changed in this task\./);
    assert.equal(checkerCalls().length, 0, 'a rule in code decided');
    assert.deepEqual(r.of('judged').map((e) => e.ok), [false]);
  });

  test('not even "approve on its own" sends it to Done', async () => {
    await settings({ autoApprove: true });
    const old = path.join(dir, '02-antigo.md');
    writeFileSync(old, '# Old\n');
    const past = new Date(Date.now() - 3_600_000);
    utimesSync(old, past, past);
    const { task } = await boardTask({ file: '02-antigo.md', rules: [{ match: CHECKER, json: { aprovado: true, motivo: 'fine' } }, { match: 'LOOSE', text: 'Done.' }] });
    assert.equal(task.status, 'review');
    await settings({ autoApprove: false });
  });

  test('the same file written again in the task is a delivery', async () => {
    const { task } = await boardTask({ file: '01-antigo.md', rules: [{ match: CHECKER, json: { aprovado: true, motivo: 'Good.' } }, { match: 'LOOSE', text: 'Rewritten.', writes: [{ file: path.join(dir, '01-antigo.md'), text: '# New this time\n' }] }] });
    assert.equal(task.status, 'review');
    assert.equal(task.check, 'ok: Good.');
  });
});

describe('a bot that asks for a person stops its task', () => {
  test('the card goes to Blocked with the reason, even with "approve on its own" on, and the checker is not asked', async () => {
    await settings({ autoApprove: true });
    const { task, r } = await boardTask({ rules: [{ match: CHECKER, json: { aprovado: true, motivo: 'fine' } }, { match: 'LOOSE', text: 'I could not go on.\n```ajuda\n{"motivo":"The site asks for a login","o_que_fazer":"Sign in to the supplier site"}\n```' }] });
    assert.equal(task.status, 'blocked');
    assert.match(task.note, /^The bot stopped because it needs you: The site asks for a login/);
    assert.equal(checkerCalls().length, 0);
    assert.deepEqual(r.of('needhelp').map((e) => e.reason), ['The site asks for a login']);
    await settings({ autoApprove: false });
  });
});

describe('a suggestion written by Claude is work that counts', () => {
  const BOT = { name: 'Nina', role: 'Vendas', soul: '# Nina\n\nVende.', color: '#ff8800', shape: 'round', helpers: [] };

  test('its tokens enter the usage of the day under their own name', async () => {
    const before = (await usage()).bots.rascunho?.today ?? 0;
    app.fake.reset();
    app.fake.script([{ match: 'COUNT-ME', json: BOT, usage: { input_tokens: 700, output_tokens: 300, cache_creation_input_tokens: 0 } }]);
    const res = await app.call('POST', 'draft', { description: 'COUNT-ME a bot that sells' });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.tokens, 1000);
    // The row is written right after the answer leaves.
    await until(async () => ((await usage()).bots.rascunho?.today ?? 0) > before, 5000, 'the suggestion to be counted');
    const after = await usage();
    assert.equal(after.bots.rascunho.today - before, 1000);
    assert.equal(after.bots.rascunho.runs, 1);
  });

  test('with the limit of the day reached, no suggestion is written and Claude Code is not called', async () => {
    assert.equal((await settings({ dailyBudget: 1000 })).status, 200);
    app.fake.reset();
    app.fake.script([{ match: 'COUNT-ME', json: BOT }]);
    for (const body of [{ description: 'COUNT-ME again' }, { kind: 'project', description: 'COUNT-ME' }, { kind: 'tasks', description: 'COUNT-ME' }, { kind: 'golden', description: 'lupa' }]) {
      const res = await app.call('POST', 'draft', body);
      assert.equal(res.status, 429, `${JSON.stringify(body)}: ${res.text}`);
      assertClientError(res, app.home);
    }
    assert.equal(app.fake.calls().length, 0);
    assert.equal((await settings({ dailyBudget: 2_000_000 })).status, 200);
  });
});
