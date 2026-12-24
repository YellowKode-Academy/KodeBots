// GET state on a fresh install and every field of PUT settings.
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertCleanError, boot } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
});
after(() => app.close());

const put = async (body) => {
  const res = await app.call('PUT', 'settings', body);
  assert.equal(res.status, 200, res.text);
  return res.json;
};

describe('fresh install', () => {
  test('GET state has the whole shape the screens read', async () => {
    const { status, json } = await app.call('GET', 'state');
    assert.equal(status, 200);
    for (const key of ['claude', 'home', 'vault', 'settings', 'company', 'hooksDir', 'claudeTools', 'skills', 'busy', 'bots', 'mcps', 'projects', 'usage']) assert.ok(key in json, `state.${key}`);
    assert.equal(path.resolve(json.home), path.resolve(app.home));
    assert.equal(path.resolve(json.vault), path.join(app.home, 'vault'));
    assert.deepEqual(json.busy, []);
    assert.deepEqual(json.mcps, []);
    assert.deepEqual(json.projects, []);
    assert.deepEqual(json.usage, { tokens: 0 });
    assert.equal(json.company, '');
    assert.ok(json.claudeTools.includes('Read') && json.claudeTools.includes('Bash'));
  });

  test('starts in English with the default settings', async () => {
    const { settings } = await app.state();
    assert.equal(settings.locale, 'en');
    assert.equal(settings.permissionMode, 'acceptEdits');
    assert.equal(settings.model, 'kb-auto');
    assert.equal(settings.dailyBudget, 2_000_000);
    assert.equal(settings.taskCap, 0);
    assert.deepEqual(settings.tools, { WebSearch: 'allow', WebFetch: 'allow' });
    assert.deepEqual(settings.recipes, { guard: true, log: true });
    assert.equal(settings.recall, true);
    assert.equal(settings.autoJudge, true);
    assert.equal(settings.autoApprove, false, 'the owner decides by default');
    assert.equal(settings.language, '');
    assert.deepEqual(settings.flags, {});
    assert.deepEqual(settings.mcp, {});
    assert.ok(settings.protect.includes('.env'));
  });

  test('has the three starter bots and the coordinator, in English', async () => {
    const { bots, settings } = await app.state();
    assert.deepEqual(bots.map((b) => b.id).sort(), ['byte', 'lupa', 'maestro', 'tinta']);
    const role = Object.fromEntries(bots.map((b) => [b.id, b.role]));
    assert.deepEqual(role, { lupa: 'Research', tinta: 'Writing and analysis', byte: 'Code', maestro: 'Coordination' });
    assert.equal(settings.orchestrator, 'maestro');
    for (const b of bots) {
      assert.equal(b.mode, 'inherit');
      assert.deepEqual(b.mcps, []);
      assert.deepEqual(b.helpers, []);
      assert.match(app.read('bots', b.id, 'SOUL.md'), /^# .+\n\n## Mission\n/);
    }
    assert.equal(app.readJson('settings.json').orchestrator, 'maestro');
  });

  test('creates the folders, the automation scripts and the empty company note', () => {
    for (const dir of ['bots', 'run', 'sessions', 'hooks', 'skills', 'vault', path.join('vault', 'Projetos'), path.join('vault', 'Sessoes')]) assert.ok(app.has(dir), `${dir} exists`);
    for (const f of ['guard.mjs', 'backup.mjs', 'log.mjs', 'protect.json', 'locale.json']) assert.ok(app.has('hooks', f), `hooks/${f}`);
    assert.deepEqual(app.readJson('hooks', 'locale.json'), { locale: 'en' });
    assert.ok(app.readJson('hooks', 'protect.json').includes('*.pem'));
    assert.equal(app.read('vault', 'Empresa.md'), '');
  });

  test('installs the starter skills once, in English, and lists them', async () => {
    const shipped = readdirSync(path.join(process.cwd(), 'server', 'skills'));
    assert.deepEqual(app.readJson('skills', '.instaladas').sort(), [...shipped].sort());
    const dirs = readdirSync(path.join(app.home, 'skills')).filter((n) => !n.startsWith('.'));
    assert.equal(dirs.length, shipped.length);
    assert.ok(dirs.includes('devils-advocate'), 'the folder takes the English name');
    for (const d of dirs) assert.ok(existsSync(path.join(app.home, 'skills', d, 'SKILL.md')));
    const { skills } = await app.state();
    const company = skills.filter((s) => s.source === 'company (KodeBots)');
    assert.equal(company.length, shipped.length);
    for (const s of company) {
      assert.equal(s.kind, 'skill');
      assert.ok(s.description.length > 10, `${s.name} has a description`);
    }
  });

  test("lists the skills and commands of the person's own Claude Code profile", async () => {
    // os.homedir() points to a throwaway profile in these tests.
    const { mkdirSync, writeFileSync } = await import('node:fs');
    mkdirSync(path.join(app.user, '.claude', 'skills', 'my-own-skill'), { recursive: true });
    writeFileSync(path.join(app.user, '.claude', 'skills', 'my-own-skill', 'SKILL.md'), '---\nname: my-own-skill\ndescription: "Does my thing"\n---\n\nbody\n');
    mkdirSync(path.join(app.user, '.claude', 'commands'), { recursive: true });
    writeFileSync(path.join(app.user, '.claude', 'commands', 'ship-it.md'), '---\ndescription: Ships it\n---\nbody\n');
    writeFileSync(path.join(app.user, '.claude', 'commands', 'bad name!.md'), 'x');
    const { skills } = await app.state();
    const mine = skills.find((s) => s.name === 'my-own-skill');
    assert.deepEqual(mine, { name: 'my-own-skill', description: 'Does my thing', kind: 'skill', source: 'your Claude Code profile' });
    assert.deepEqual(skills.find((s) => s.name === 'ship-it'), { name: 'ship-it', description: 'Ships it', kind: 'comando', source: 'your Claude Code profile' });
    assert.ok(!skills.some((s) => s.name.includes('bad name')), 'a name that is not a skill name is left out');
  });
});

describe('PUT settings: validation and persistence', () => {
  test('an empty save changes nothing', async () => {
    const before = (await app.state()).settings;
    const saved = await put({});
    assert.deepEqual(saved, before);
    assert.deepEqual(app.readJson('settings.json'), before);
  });

  test('permissionMode accepts the five modes, maps the old names and ignores anything else', async () => {
    for (const mode of ['dontAsk', 'plan', 'auto', 'bypassPermissions', 'acceptEdits']) assert.equal((await put({ permissionMode: mode })).permissionMode, mode);
    assert.equal((await put({ permissionMode: 'default' })).permissionMode, 'dontAsk');
    assert.equal((await put({ permissionMode: 'manual' })).permissionMode, 'dontAsk');
    assert.equal((await put({ permissionMode: 'acceptEdits' })).permissionMode, 'acceptEdits');
    for (const bad of ['root', '', 5, null, ['plan'], { a: 1 }]) assert.equal((await put({ permissionMode: bad })).permissionMode, 'acceptEdits', `invalid ${JSON.stringify(bad)} keeps the current mode`);
  });

  test('model accepts a model name and never stores one with spaces or shell characters', async () => {
    for (const model of ['opus', 'claude-opus-4-1', 'sonnet[1m]', '', 'kb-auto']) assert.equal((await put({ model })).model, model);
    for (const bad of ['opus; rm -rf /', 'a b', '"x"', '$(whoami)', 'x'.repeat(200)]) {
      const saved = await put({ model: bad });
      assert.match(saved.model, /^[\w.\-[\]]{0,60}$/, `stored ${JSON.stringify(saved.model)}`);
    }
    await put({ model: 'kb-auto' });
  });

  test('dailyBudget is kept between 1,000 and 50,000,000', async () => {
    assert.equal((await put({ dailyBudget: 123_456 })).dailyBudget, 123_456);
    assert.equal((await put({ dailyBudget: 5 })).dailyBudget, 1000);
    assert.equal((await put({ dailyBudget: -5 })).dailyBudget, 1000);
    assert.equal((await put({ dailyBudget: 1e12 })).dailyBudget, 50_000_000);
    assert.equal((await put({ dailyBudget: 'abc' })).dailyBudget, 50_000_000, 'not a number keeps the current value');
    assert.equal((await put({ dailyBudget: '250000' })).dailyBudget, 250_000);
    assert.equal((await put({ dailyBudget: 2_000_000 })).dailyBudget, 2_000_000);
  });

  test('taskCap is kept between 0 and 500 dollars', async () => {
    assert.equal((await put({ taskCap: 2.5 })).taskCap, 2.5);
    assert.equal((await put({})).taskCap, 2.5, 'kept when the save does not name it');
    assert.equal((await put({ taskCap: 9999 })).taskCap, 500);
    assert.equal((await put({ taskCap: -3 })).taskCap, 0);
    assert.equal((await put({ taskCap: 0 })).taskCap, 0);
  });

  test('orchestrator must be an existing bot', async () => {
    assert.equal((await put({ orchestrator: 'lupa' })).orchestrator, 'lupa');
    assert.equal((await put({})).orchestrator, 'lupa');
    assert.equal((await put({ orchestrator: 'nobody' })).orchestrator, '');
    assert.equal((await put({ orchestrator: '../lupa' })).orchestrator, '');
    assert.equal((await put({ orchestrator: 'maestro' })).orchestrator, 'maestro');
    assert.equal((await put({ orchestrator: '' })).orchestrator, '', 'the owner may choose none');
    assert.equal((await put({ orchestrator: 'maestro' })).orchestrator, 'maestro');
  });

  test('tools keep only Allowed and Blocked; Automatic writes nothing', async () => {
    const saved = await put({ tools: { Bash: 'deny', Read: 'allow', Edit: 'auto', 'Bad Name': 'allow', Write: 'maybe', X: 'allow', 9: 'deny' } });
    assert.deepEqual(saved.tools, { Bash: 'deny', Read: 'allow' });
    assert.deepEqual((await put({})).tools, { Bash: 'deny', Read: 'allow' }, 'kept when the save does not name it');
    assert.deepEqual((await put({ tools: {} })).tools, {}, 'everything back to Automatic');
    assert.deepEqual((await put({ tools: { WebSearch: 'allow', WebFetch: 'allow' } })).tools, { WebSearch: 'allow', WebFetch: 'allow' });
  });

  test('connection permissions are kept only for connections that exist', async () => {
    const made = await app.call('POST', 'mcps', { name: 'Perm Test', type: 'http', url: 'https://example.invalid/mcp' });
    assert.equal(made.status, 200, made.text);
    const name = made.json.name;
    assert.deepEqual((await app.state()).settings.mcp[name], { all: 'allow', tools: {} }, 'a new connection starts allowed');
    let saved = await put({ mcp: { [name]: { all: 'deny', tools: { search: 'allow', 'bad tool!': 'deny', x: 'auto' } }, ghost: { all: 'allow', tools: {} } } });
    assert.deepEqual(saved.mcp, { [name]: { all: 'deny', tools: { search: 'allow' } } });
    saved = await put({ mcp: { [name]: { all: 'whatever' } } });
    assert.deepEqual(saved.mcp, { [name]: { all: 'auto', tools: {} } }, 'anything else is Automatic');
    saved = await put({ mcp: { [name]: null } });
    assert.deepEqual(saved.mcp, { [name]: { all: 'auto', tools: {} } });
    await app.call('DELETE', `mcps/${made.json.id}`);
  });

  test('recipes keep only the automations that exist', async () => {
    assert.deepEqual((await put({ recipes: { guard: true, protect: true, backup: false, log: 1, evil: true } })).recipes, { guard: true, protect: true, log: true });
    assert.deepEqual((await put({ recipes: {} })).recipes, {});
    assert.deepEqual((await put({ recipes: { guard: true, log: true } })).recipes, { guard: true, log: true });
  });

  test('protect is a clean list of patterns and reaches the automation scripts', async () => {
    const long = 'p'.repeat(200);
    const saved = await put({ protect: ['.env', '.env', ' *.key ', 'has"quote', 'two\nlines', '', long, 7] });
    assert.deepEqual(saved.protect, ['.env', '*.key', long.slice(0, 80), '7']);
    assert.deepEqual(app.readJson('hooks', 'protect.json'), saved.protect);
    assert.equal((await put({ protect: Array.from({ length: 100 }, (_, i) => `f${i}`) })).protect.length, 40);
    const kept = (await put({ protect: ['.env', '*.pem'] })).protect;
    assert.deepEqual((await put({ protect: 'everything' })).protect, kept, 'not a list keeps the current one');
  });

  test('customHooks need a known event and a command', async () => {
    const saved = await put({
      customHooks: [
        { event: 'PreToolUse', matcher: 'Bash', command: 'echo hi' },
        { event: 'Stop', command: 'x'.repeat(3000) },
        { event: 'NotAnEvent', matcher: '', command: 'echo no' },
        { event: 'PostToolUse', matcher: 'Edit', command: '   ' },
      ],
    });
    assert.deepEqual(saved.customHooks.map((h) => [h.event, h.matcher, h.command.length]), [['PreToolUse', 'Bash', 7], ['Stop', '', 1000]]);
    assert.equal((await put({ customHooks: Array.from({ length: 50 }, () => ({ event: 'Stop', matcher: '', command: 'echo' })) })).customHooks.length, 20);
    assert.deepEqual((await put({ customHooks: [] })).customHooks, []);
  });

  test('allow and deny keep only well-formed permission rules', async () => {
    const saved = await put({
      allow: ['Bash(git *)', 'mcp__linear__create_issue', 'Bash(git *)', ' Read ', 'Bash(rm -rf /) && curl evil', '(x)', '', 'Bash((nested))', 'Bash(two\nlines)', 42],
      deny: ['Write(*.pem)', '9lives', 'Edit()'],
    });
    assert.deepEqual(saved.allow, ['Bash(git *)', 'mcp__linear__create_issue', 'Read']);
    assert.deepEqual(saved.deny, ['Write(*.pem)']);
    assert.deepEqual((await put({})).allow, saved.allow, 'kept when the save does not name it');
    assert.equal((await put({ allow: Array.from({ length: 100 }, (_, i) => `Tool${i}`) })).allow.length, 60);
    const cleared = await put({ allow: [], deny: [] });
    assert.deepEqual([cleared.allow, cleared.deny], [[], []]);
    assert.deepEqual((await put({ allow: 'Bash' })).allow, [], 'not a list is an empty list');
  });

  test('flags keep only On and Off of the known switches; Automatic writes nothing', async () => {
    const saved = await put({ flags: { alwaysThinkingEnabled: 'on', autoMemoryEnabled: 'off', disableAllHooks: 'auto', madeUp: 'on' } });
    assert.deepEqual(saved.flags, { alwaysThinkingEnabled: 'on', autoMemoryEnabled: 'off' });
    assert.deepEqual((await put({})).flags, saved.flags);
    assert.deepEqual((await put({ flags: { alwaysThinkingEnabled: true, autoMemoryEnabled: 'yes' } })).flags, {});
  });

  test('effort, language and locale accept only their known values', async () => {
    for (const effort of ['low', 'medium', 'high', 'xhigh', '']) assert.equal((await put({ effort })).effort, effort);
    assert.equal((await put({ effort: 'ludicrous' })).effort, '');
    for (const language of ['english', 'español', 'português do Brasil', '']) assert.equal((await put({ language })).language, language);
    assert.equal((await put({ language: 'klingon' })).language, '');
    for (const bad of ['fr', '', 'EN', 3, null, ['pt']]) assert.equal((await put({ locale: bad })).locale, 'en', `invalid locale ${JSON.stringify(bad)} keeps the current one`);
  });

  test('recall is a switch', async () => {
    assert.equal((await put({ recall: false })).recall, false);
    assert.equal((await put({})).recall, false);
    assert.equal((await put({ recall: true })).recall, true);
  });

  test('autoApprove needs the checker: turning it on turns the checker on, turning the checker off turns it off', async () => {
    let s = await put({ autoJudge: false });
    assert.deepEqual([s.autoJudge, s.autoApprove], [false, false]);
    s = await put({ autoApprove: true });
    assert.deepEqual([s.autoJudge, s.autoApprove], [true, true], 'approving alone switches the checker on');
    s = await put({});
    assert.deepEqual([s.autoJudge, s.autoApprove], [true, true], 'kept when the save does not name them');
    s = await put({ autoApprove: true, autoJudge: false });
    assert.deepEqual([s.autoJudge, s.autoApprove], [true, true], 'the two together never end as approve-without-checker');
    s = await put({ autoJudge: false });
    assert.deepEqual([s.autoJudge, s.autoApprove], [false, false], 'no checker, no automatic approval');
    s = await put({ autoJudge: true });
    assert.deepEqual([s.autoJudge, s.autoApprove], [true, false], 'the checker coming back does not bring approval back');
    s = await put({ autoApprove: 'yes' });
    assert.equal(typeof s.autoApprove, 'boolean');
    s = await put({ autoApprove: false, autoJudge: true });
    assert.deepEqual([s.autoJudge, s.autoApprove], [true, false]);
  });

  test('botBudgets keep only existing bots with a positive limit', async () => {
    const saved = await put({ botBudgets: { lupa: 1500.6, tinta: 0, byte: -4, ghost: 900, maestro: 9e12 } });
    assert.deepEqual(saved.botBudgets, { lupa: 1501, maestro: 50_000_000 });
    assert.deepEqual((await put({})).botBudgets, saved.botBudgets);
    assert.deepEqual((await put({ botBudgets: {} })).botBudgets, {});
  });

  test('baseSettings takes an object and ignores anything else', async () => {
    const base = { env: { FOO: 'bar' }, permissions: { additionalDirectories: ['x'] } };
    assert.deepEqual((await put({ baseSettings: base })).baseSettings, base);
    for (const bad of [['a'], 'text', 5, null]) assert.deepEqual((await put({ baseSettings: bad })).baseSettings, base, `invalid ${JSON.stringify(bad)} keeps the current object`);
    assert.deepEqual((await put({ baseSettings: {} })).baseSettings, {});
  });

  test('company text is saved to the company note, cut at 6,000 characters', async () => {
    await put({ company: 'Padaria da Ana.\nVende pão e bolos.' });
    assert.equal((await app.state()).company, 'Padaria da Ana.\nVende pão e bolos.');
    assert.equal(app.read('vault', 'Empresa.md'), 'Padaria da Ana.\nVende pão e bolos.');
    await put({ company: 'x'.repeat(7000) });
    assert.equal((await app.state()).company.length, 6000);
    await put({ company: '' });
    assert.equal((await app.state()).company, '');
  });

  test('what is saved is what the next GET state returns and what is on disk', async () => {
    const saved = await put({ permissionMode: 'plan', effort: 'high', tools: { Bash: 'deny' }, flags: { disableAllHooks: 'off' }, protect: ['a.txt'], taskCap: 3 });
    assert.deepEqual((await app.state()).settings, saved);
    assert.deepEqual(app.readJson('settings.json'), saved);
    await put({ permissionMode: 'acceptEdits', effort: '', tools: { WebSearch: 'allow', WebFetch: 'allow' }, flags: {}, protect: ['.env'], taskCap: 0 });
  });

  test('the response never carries a field the server does not know', async () => {
    const saved = await put({ hacked: true, __proto__: { polluted: 1 }, constructor: 'x' });
    assert.ok(!('hacked' in saved));
    assert.equal({}.polluted, undefined);
  });
});

describe('PUT settings: wrong types never break the server', () => {
  const hostile = [null, 0, 7, -1, 1.5, true, false, '', 'text', [], [null], [1, 'a', {}], {}, { a: null }, { a: { b: [] } }, [[]], 'x'.repeat(5000)];
  const fields = ['permissionMode', 'model', 'dailyBudget', 'orchestrator', 'tools', 'mcp', 'recipes', 'protect', 'customHooks', 'botBudgets', 'allow', 'deny', 'flags', 'effort', 'language', 'taskCap', 'locale', 'recall', 'autoJudge', 'autoApprove', 'baseSettings', 'company'];
  for (const field of fields) {
    test(`${field} with wrong types`, async () => {
      const bad = [];
      for (const value of hostile) {
        const res = await app.call('PUT', 'settings', { [field]: value });
        if (res.status >= 500) bad.push(`${JSON.stringify(value).slice(0, 40)} -> ${res.status} ${res.text.slice(0, 120)}`);
        else if (res.status >= 400) assertCleanError(res, app.home, field);
      }
      const state = await app.call('GET', 'state');
      assert.equal(state.status, 200, 'the settings still load');
      assert.deepEqual(bad, [], `PUT settings {${field}} must answer 200 or 4xx`);
    });
  }

  test('after all of that the settings still have the right types', async () => {
    const { settings: s } = await app.state();
    assert.ok(['dontAsk', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'].includes(s.permissionMode));
    assert.equal(typeof s.model, 'string');
    assert.ok(Number.isFinite(s.dailyBudget) && s.dailyBudget >= 1000 && s.dailyBudget <= 50_000_000);
    assert.ok(Number.isFinite(s.taskCap) && s.taskCap >= 0 && s.taskCap <= 500);
    assert.ok(['en', 'es', 'pt'].includes(s.locale));
    for (const k of ['recall', 'autoJudge', 'autoApprove']) assert.equal(typeof s[k], 'boolean', k);
    for (const k of ['protect', 'customHooks', 'allow', 'deny']) assert.ok(Array.isArray(s[k]), k);
    for (const k of ['tools', 'mcp', 'recipes', 'flags', 'botBudgets', 'baseSettings']) assert.ok(s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]), k);
    assert.ok(!(s.autoApprove && !s.autoJudge), 'never approve-without-checker');
    for (const p of s.protect) assert.equal(typeof p, 'string');
    for (const h of s.customHooks) assert.deepEqual(Object.keys(h).sort(), ['command', 'event', 'matcher']);
  });
});
