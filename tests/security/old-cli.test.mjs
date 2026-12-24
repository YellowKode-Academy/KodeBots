// The owner may have an older Claude Code. KodeBots asks it what it knows (--version, --help)
// and keeps working: the automations start through the terminal line, as before, and the
// background questions refuse the tools one by one when "no tools at all" does not exist yet.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { boot } from './helpers/harness.mjs';

let app;
before(async () => {
  app = await boot({
    version: '2.1.150 (fake)',
    help: 'old',
    prepare(home) {
      writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ locale: 'pt', recall: false, recipes: { guard: true } }));
      mkdirSync(path.join(home, 'skills'));
    },
  });
  await app.call('POST', 'bots', { name: 'Lupa', role: 'Pesquisa' });
});
after(() => app.close());

test('the guard is written as a terminal line, without the fields a newer CLI understands', async () => {
  await app.run({ bot: 'lupa', task: 'oi' });
  const hook = app.readJson('run', 'lupa.settings.json').hooks.PreToolUse[0].hooks[0];
  assert.deepEqual(Object.keys(hook).sort(), ['command', 'type']);
  assert.match(hook.command, / ".*\/hooks\/guard\.mjs" cmd$/);
  const node = hook.command.slice(0, hook.command.indexOf(' "'));
  // A full path only when it can be pasted into any terminal without quotes; otherwise the bare name.
  assert.ok(node === 'node' || (node === process.execPath.replaceAll('\\', '/') && /^[\w./:~-]+$/.test(node)), node);
});

test('a background question refuses every tool by name', async () => {
  app.fake.reset();
  app.fake.script([{ text: '{"name":"Padeiro","role":"Pães","soul":"# Padeiro"}' }]);
  assert.equal((await app.call('POST', 'draft', { kind: 'bot', description: 'um bot que faz pão' })).status, 200);
  const { argv, cwd } = app.fake.calls().at(-1);
  assert.equal(argv.includes('--tools'), false);
  const tools = argv[argv.indexOf('--disallowedTools') + 1].split(',');
  for (const tool of ['Bash', 'Read', 'Write', 'Edit', 'WebFetch']) assert.ok(tools.includes(tool), tool);
  assert.equal(path.resolve(cwd).toLowerCase(), app.file('quiet').toLowerCase());
});
