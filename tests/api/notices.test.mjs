// The notices of the bell, the check for a newer Claude Code (with a fake npm: no network),
// the list of programs of the computer and the diary route.
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { boot, skipStarterSkills } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  // A recent version, older than the 99.1.2 the fake npm announces.
  app = await boot({ npm: true, version: '9.9.9 (fake)', prepare: skipStarterSkills });
  // Nothing below may run if the CLI the API found is not the fake.
  const claude = await app.assertFakeClaude();
  assert.equal(claude.version, '9.9.9 (fake)');
});
after(() => app.close());

const notices = async () => (await app.call('GET', 'notices')).json;
const dayOf = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// The day on this machine's clock, as the app counts it.
const today = () => dayOf(Date.now());

describe('a newer Claude Code', () => {
  let first;
  before(async () => {
    first = await notices();
  });

  test('the owner is told the two versions and gets the command to copy', () => {
    const n = first.find((x) => x.id.startsWith('cc-'));
    assert.ok(n, 'there is a notice about the version');
    assert.equal(n.id, 'cc-99.1.2');
    assert.equal(n.level, 'warn');
    assert.equal(n.title, 'There is a new version of Claude Code');
    assert.ok(n.text.includes('9.9.9') && n.text.includes('99.1.2'));
    assert.ok(!n.text.includes('(fake)'), 'only the number of the installed version is shown');
    assert.deepEqual(n.action, { label: 'Copy "claude update"', copy: 'claude update' });
  });

  test('the registry was asked once, for the public package and nothing else', () => {
    assert.deepEqual(app.fake.lines('npm-calls.jsonl'), [{ argv: ['view', '@anthropic-ai/claude-code', 'version'] }]);
  });

  test('the answer is kept on disk and the registry is not asked again', async () => {
    const kept = app.readJson('latest-claude.json');
    assert.equal(kept.version, '99.1.2');
    assert.ok(Math.abs(kept.at - Date.now()) < 120_000);
    for (let i = 0; i < 3; i++) assert.ok((await notices()).some((x) => x.id === 'cc-99.1.2'));
    await app.state();
    await app.run({ bot: 'lupa', task: 'A task does not ask the registry' });
    assert.equal(app.fake.lines('npm-calls.jsonl').length, 1);
  });

  test('the notice has the same id every time, so "seen" sticks', async () => {
    assert.deepEqual((await notices()).map((x) => x.id), first.map((x) => x.id));
  });
});

describe('the other notices', () => {
  test('a fresh company: no warning about the coordinator or the action log', () => {
    return notices().then((list) => {
      assert.ok(!list.some((x) => x.id === 'no-boss' || x.id === 'no-diary' || x.id.startsWith('budget-') || x.id.startsWith('review-')));
      for (const n of list) {
        assert.ok(n.id && n.title && n.text && n.icon, JSON.stringify(n));
        assert.ok(['info', 'warn'].includes(n.level));
        assert.ok(n.action?.label, 'every notice offers what to do');
      }
    });
  });

  test('programs that are missing are listed by name, in one notice', async () => {
    const tools = (await app.call('GET', 'tools')).json;
    const missing = tools.filter((x) => !x.found && ['uvx', 'ffmpeg', 'ollama'].includes(x.id));
    const n = (await notices()).find((x) => x.id.startsWith('tools-'));
    if (!missing.length) return assert.equal(n, undefined);
    assert.equal(n.id, `tools-${missing.map((x) => x.id).join('-')}`);
    assert.equal(n.title, 'Some features are off on this computer');
    assert.equal(n.text, `Missing: ${missing.map((x) => x.label).join(', ')}. Without them, some of the audio, video and image features do not work.`);
    assert.deepEqual(n.action, { label: "See what's missing", view: 'settings', arg: 'computer' });
  });

  test('with the action log off the owner is told', async () => {
    await app.call('PUT', 'settings', { recipes: { guard: true } });
    const n = (await notices()).find((x) => x.id === 'no-diary');
    assert.equal(n.title, 'The action log is off');
    assert.deepEqual(n.action, { label: 'Turn on in Settings', view: 'settings', arg: 'auto' });
    await app.call('PUT', 'settings', { recipes: { guard: true, log: true } });
    assert.ok(!(await notices()).some((x) => x.id === 'no-diary'));
  });

  test('with no coordinator the owner is told', async () => {
    const boss = (await app.state()).settings.orchestrator;
    assert.ok(boss);
    await app.call('PUT', 'settings', { orchestrator: '' });
    const n = (await notices()).find((x) => x.id === 'no-boss');
    assert.equal(n.title, 'No bot coordinates the team');
    assert.deepEqual(n.action, { label: 'Choose', view: 'bots' });
    await app.call('PUT', 'settings', { orchestrator: boss });
    assert.ok(!(await notices()).some((x) => x.id === 'no-boss'));
  });

  test('tasks waiting in two projects become one notice that opens the first', async () => {
    const make = async (name, statuses) => {
      const p = (await app.call('POST', 'projects', { name, proposal: `# ${name}` })).json;
      const res = await app.call('POST', `projects/${p.id}/tasks`, { tasks: statuses.map((status, i) => ({ title: `${name} ${i}`, bot: 'lupa', status })) });
      assert.equal(res.status, 200);
      return p;
    };
    const a = await make('Alpha', ['review', 'blocked', 'todo', 'done']);
    const b = await make('Beta', ['review', 'doing']);
    const list = (await notices()).filter((x) => x.id.startsWith('review-'));
    assert.equal(list.length, 1);
    const [n] = list;
    assert.equal(n.title, '3 task(s) waiting for you to review');
    assert.ok(n.text.includes('Alpha: 2') && n.text.includes('Beta: 1'));
    assert.equal(n.action.view, 'project');
    assert.ok([a.id, b.id].includes(n.action.arg));
    assert.equal(n.id, `review-3-${n.action.arg}`);
  });

  test('the notices never carry a path of the computer', async () => {
    const text = JSON.stringify(await notices());
    assert.ok(!text.toLowerCase().includes(app.home.toLowerCase().replaceAll('\\', '\\\\')) && !/[A-Za-z]:\\\\/.test(text));
  });
});

describe('the programs of the computer', () => {
  test('ten programs, each with what it is for and whether it was found', async () => {
    const { status, json } = await app.call('GET', 'tools');
    assert.equal(status, 200);
    assert.deepEqual(json.map((x) => x.id), ['node', 'git', 'python', 'uvx', 'ffmpeg', 'ollama', 'pnpm', 'gh', 'gcloud', 'docker']);
    for (const tool of json) {
      assert.equal(typeof tool.found, 'boolean', tool.id);
      assert.ok(tool.label && tool.why, tool.id);
      if (tool.url) assert.match(tool.url, /^https:\/\//);
      assert.deepEqual(Object.keys(tool).filter((k) => !['id', 'label', 'why', 'url', 'found'].includes(k)), [], 'presence only: no path, no version');
    }
  });

  test('the reasons follow the language of the app', async () => {
    const en = (await app.call('GET', 'tools')).json.find((x) => x.id === 'git').why;
    await app.call('PUT', 'settings', { locale: 'pt' });
    const pt = (await app.call('GET', 'tools')).json.find((x) => x.id === 'git').why;
    await app.call('PUT', 'settings', { locale: 'en' });
    assert.equal(pt, 'guardar versões do trabalho dos bots');
    assert.notEqual(en, pt);
  });
});

describe('the diary route', () => {
  const file = () => path.join(app.home, 'vault', 'Registro', `${today()}.md`);

  test('it answers with text even before anything was written', async () => {
    const { status, json } = await app.call('GET', 'diary');
    assert.equal(status, 200);
    assert.equal(typeof json.text, 'string');
  });

  test('what the owner excludes shows up there', async () => {
    await app.call('POST', 'notes', { title: 'Diary probe', text: '# Diary probe' });
    assert.equal((await app.call('DELETE', `note?path=${encodeURIComponent('Diary probe.md')}`)).status, 200);
    assert.match((await app.call('GET', 'diary')).json.text, /Diary probe/);
  });

  test('only the last 400 lines of the day are sent', async () => {
    mkdirSync(path.dirname(file()), { recursive: true });
    appendFileSync(file(), Array.from({ length: 600 }, (_, i) => `- 00:00:00 line ${i + 1}`).join('\n') + '\n');
    const { text } = (await app.call('GET', 'diary')).json;
    const lines = text.split('\n');
    assert.ok(lines.length <= 400);
    assert.ok(text.includes('line 600') && !text.includes('line 100\n'));
  });

  test('the diary of another day is not sent', async () => {
    writeFileSync(path.join(path.dirname(file()), '2001-01-01.md'), '- 00:00:00 ANCIENT-LINE\n');
    assert.ok(!(await app.call('GET', 'diary')).json.text.includes('ANCIENT-LINE'));
  });
});

describe('a recent Claude Code and the model choice', () => {
  after(() => app.call('PUT', 'settings', { model: 'kb-auto' }));

  test('with "default of Claude Code" no model flag is sent, in a draft or in a task', async () => {
    await app.call('PUT', 'settings', { model: '' });
    app.fake.reset();
    app.fake.script([{ match: 'DRAFT-DEFAULT', json: { name: 'Nina', role: 'Support' } }]);
    assert.equal((await app.call('POST', 'draft', { description: 'DRAFT-DEFAULT' })).status, 200);
    const r = await app.run({ bot: 'lupa', task: 'RUN-DEFAULT' });
    assert.equal(r.done.ok, true);
    const calls = app.fake.calls();
    assert.equal(calls.length, 2);
    for (const c of calls) assert.ok(!c.has('--model'), c.argv.join(' '));
  });
});
