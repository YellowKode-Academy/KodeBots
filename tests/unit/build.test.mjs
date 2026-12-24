// shared/build.ts: the function that turns the choices on the Settings screen into the
// settings.json Claude Code reads. A wrong rule here silently widens or narrows what a bot can do.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { ROOT, startApp } from '../helpers/app.mjs';

let app;
let build;
before(async () => {
  app = await startApp();
  build = await app.load('/shared/build.ts');
});
after(() => app.close());

/** Everything on "Automático". */
const input = (over = {}) => ({ tools: {}, mcp: {}, allow: [], deny: [], flags: {}, recipes: {}, customHooks: [], effort: '', language: '', baseSettings: {}, ...over });
const HOOKS = 'C:\\Users\\dona\\.kodebots\\hooks';
const run = (over, connections = []) => build.buildSettings(input(over), connections, HOOKS);

/** Fails when the object is not something Claude Code accepts as settings.json (the parts KodeBots writes). */
function assertSettingsShape(out) {
  assert.equal(typeof out, 'object');
  assert.deepEqual(JSON.parse(JSON.stringify(out)), out, 'plain JSON, nothing lost when written to disk');
  if ('permissions' in out) {
    assert.ok(out.permissions && typeof out.permissions === 'object' && !Array.isArray(out.permissions), 'permissions is an object');
    for (const key of ['allow', 'deny']) {
      if (!(key in out.permissions)) continue;
      assert.ok(Array.isArray(out.permissions[key]), `permissions.${key} is a list`);
      for (const rule of out.permissions[key]) assert.ok(typeof rule === 'string' && rule.trim(), `rule in ${key} is a non-empty string`);
      assert.equal(new Set(out.permissions[key]).size, out.permissions[key].length, `no repeated rule in ${key}`);
    }
  }
  if ('hooks' in out) {
    assert.ok(out.hooks && typeof out.hooks === 'object' && !Array.isArray(out.hooks), 'hooks is an object');
    for (const [event, entries] of Object.entries(out.hooks)) {
      // The base file may name events KodeBots does not offer, so only the form of the name is checked.
      assert.match(event, /^[A-Z][A-Za-z]+$/, `"${event}" looks like a hook event`);
      assert.ok(Array.isArray(entries), `hooks.${event} is a list`);
      for (const entry of entries) {
        assert.ok(entry && typeof entry === 'object', `hooks.${event} entry is an object`);
        if ('matcher' in entry) assert.equal(typeof entry.matcher, 'string');
        assert.ok(Array.isArray(entry.hooks) && entry.hooks.length > 0, 'entry has its hooks list');
        for (const hook of entry.hooks) {
          assert.equal(hook.type, 'command');
          assert.ok(typeof hook.command === 'string' && hook.command.trim());
          if ('args' in hook) assert.ok(Array.isArray(hook.args) && hook.args.every((a) => typeof a === 'string' && a), 'args is a list of texts');
          if ('onFailure' in hook) assert.equal(hook.onFailure, 'block');
          assert.deepEqual(Object.keys(hook).filter((k) => !['type', 'command', 'args', 'onFailure'].includes(k)), [], 'no unknown key in a hook');
        }
      }
    }
  }
  for (const key of build.FLAG_KEYS) if (key in out) assert.equal(typeof out[key], 'boolean');
}

describe('three states', () => {
  test('everything on automatic writes an empty file', () => {
    assert.deepEqual(run(), {});
  });

  test('an empty object does not crash and writes nothing', () => {
    assert.deepEqual(build.buildSettings({}, [], HOOKS), {});
  });

  test('a tool: allowed goes to allow, blocked goes to deny, automatic writes nothing', () => {
    const out = run({ tools: { Read: 'allow', Bash: 'deny', Write: 'auto' } });
    assert.deepEqual(out, { permissions: { allow: ['Read'], deny: ['Bash'] } });
  });

  test('every built-in tool obeys the three states', () => {
    for (const tool of build.BUILTIN_TOOLS) {
      assert.deepEqual(run({ tools: { [tool]: 'allow' } }), { permissions: { allow: [tool] } }, `${tool} allowed`);
      assert.deepEqual(run({ tools: { [tool]: 'deny' } }), { permissions: { deny: [tool] } }, `${tool} blocked`);
      assert.deepEqual(run({ tools: { [tool]: 'auto' } }), {}, `${tool} automatic`);
    }
  });

  test('the list of built-in tools has no repeated name', () => {
    assert.equal(new Set(build.BUILTIN_TOOLS).size, build.BUILTIN_TOOLS.length);
  });

  test('a value that is not one of the three states is ignored', () => {
    assert.deepEqual(run({ tools: { Read: 'maybe', Bash: '', Edit: null, Write: true } }), {});
  });

  test('each switch: on writes true, off writes false, automatic writes nothing', () => {
    for (const key of build.FLAG_KEYS) {
      assert.deepEqual(run({ flags: { [key]: 'on' } }), { [key]: true });
      assert.deepEqual(run({ flags: { [key]: 'off' } }), { [key]: false });
      assert.deepEqual(run({ flags: { [key]: 'auto' } }), {});
    }
  });

  test('a switch KodeBots does not know never reaches the file', () => {
    assert.deepEqual(run({ flags: { apiKeyHelper: 'on', skipDangerousModePermissionPrompt: 'on', env: 'on' } }), {});
  });

  test('effort and language are written only when chosen', () => {
    assert.deepEqual(run({ effort: 'high', language: 'español' }), { effortLevel: 'high', language: 'español' });
    assert.deepEqual(run({ effort: '', language: '' }), {});
    assert.deepEqual(run({ language: undefined }), {});
  });
});

describe('permission rules', () => {
  test('rules typed by the owner are kept exactly, wildcards included', () => {
    const allow = ['Bash(git *)', 'Bash(npm run *)', 'Read(~/Documents/**)', 'Edit(//C:/Trabalho/**)', 'WebFetch(domain:*.gov.br)', 'mcp__linear__*'];
    const deny = ['Read(./.env)', 'Bash(rm *)'];
    assert.deepEqual(run({ allow, deny }), { permissions: { allow, deny } });
  });

  test('order is stable: base file, then tools, then connections, then typed rules', () => {
    const out = run(
      { baseSettings: { permissions: { allow: ['Base'], deny: ['BaseNo'] } }, tools: { Read: 'allow', Bash: 'deny' }, mcp: { crm: { all: 'allow', tools: { apagar: 'deny' } } }, allow: ['Typed'], deny: ['TypedNo'] },
      ['crm'],
    );
    assert.deepEqual(out.permissions.allow, ['Base', 'Read', 'mcp__crm__*', 'Typed']);
    assert.deepEqual(out.permissions.deny, ['BaseNo', 'Bash', 'mcp__crm__apagar', 'TypedNo']);
  });

  test('a repeated rule is written once', () => {
    const out = run({ tools: { Read: 'allow' }, allow: ['Read', 'Read', 'Bash(git *)', 'Bash(git *)'], deny: ['Bash', 'Bash'], baseSettings: { permissions: { allow: ['Read'], deny: ['Bash'] } } });
    assert.deepEqual(out.permissions, { allow: ['Read', 'Bash(git *)'], deny: ['Bash'] });
  });

  test('a rule both allowed and blocked stays in the block list (Claude Code gives deny the last word)', () => {
    const out = run({ tools: { Bash: 'allow' }, deny: ['Bash'] });
    assert.ok(out.permissions.deny.includes('Bash'));
  });

  test('the permission mode never comes from the base file when there are rules', () => {
    const out = run({ tools: { Read: 'allow' }, baseSettings: { permissions: { defaultMode: 'bypassPermissions', additionalDirectories: ['C:/x'] } } });
    assert.deepEqual(out.permissions, { additionalDirectories: ['C:/x'], allow: ['Read'] });
  });

  test('the permission mode never comes from the base file when there is no other rule', () => {
    // The mode travels on the command line; a defaultMode left in the file would be a second source of truth.
    const out = run({ baseSettings: { permissions: { defaultMode: 'bypassPermissions' } } });
    assert.equal(out.permissions?.defaultMode, undefined, JSON.stringify(out));
  });
});

describe('connections', () => {
  const crm = (perm) => run({ mcp: { crm: perm } }, ['crm']);

  test('automatic writes nothing', () => {
    assert.deepEqual(crm({ all: 'auto', tools: {} }), {});
    assert.deepEqual(crm({ all: 'auto', tools: { ler: 'auto' } }), {});
  });

  test('"allow every tool of the connection" becomes one wildcard rule', () => {
    assert.deepEqual(crm({ all: 'allow', tools: {} }), { permissions: { allow: ['mcp__crm__*'] } });
  });

  test('blocking the connection becomes one wildcard deny', () => {
    assert.deepEqual(crm({ all: 'deny', tools: {} }), { permissions: { deny: ['mcp__crm__*'] } });
  });

  test('a blocked connection wins over tools allowed inside it', () => {
    const out = crm({ all: 'deny', tools: { ler: 'allow', criar: 'allow', apagar: 'deny' } });
    assert.deepEqual(out, { permissions: { deny: ['mcp__crm__*'] } });
  });

  test('a tool blocked inside an allowed connection is still blocked', () => {
    const out = crm({ all: 'allow', tools: { apagar: 'deny', ler: 'allow' } });
    assert.deepEqual(out, { permissions: { allow: ['mcp__crm__*'], deny: ['mcp__crm__apagar'] } });
  });

  test('per-tool choices while the connection is on automatic', () => {
    const out = crm({ all: 'auto', tools: { ler: 'allow', apagar: 'deny', listar: 'auto' } });
    assert.deepEqual(out, { permissions: { allow: ['mcp__crm__ler'], deny: ['mcp__crm__apagar'] } });
  });

  test('only the connections of the bot are considered', () => {
    const mcp = { crm: { all: 'allow', tools: {} }, banco: { all: 'deny', tools: { saldo: 'allow' } } };
    assert.deepEqual(run({ mcp }, ['crm']), { permissions: { allow: ['mcp__crm__*'] } });
    assert.deepEqual(run({ mcp }, []), {});
    assert.deepEqual(run({ mcp }, ['banco', 'crm']), { permissions: { allow: ['mcp__crm__*'], deny: ['mcp__banco__*'] } });
  });

  test('a connection with no saved choice, or listed twice, does not crash or repeat rules', () => {
    assert.deepEqual(run({ mcp: {} }, ['crm']), {});
    assert.deepEqual(run({ mcp: { crm: null } }, ['crm']), {});
    assert.deepEqual(run({ mcp: { crm: { all: 'allow' } } }, ['crm', 'crm']), { permissions: { allow: ['mcp__crm__*'] } });
  });
});

describe('automations', () => {
  test('nothing switched on writes no hooks', () => {
    assert.equal('hooks' in run({ recipes: { guard: false, protect: false, backup: false, log: false } }), false);
  });

  test('each ready-made automation points to its script with the right event and matcher', () => {
    const dir = 'C:/Users/dona/.kodebots/hooks';
    const expected = {
      guard: ['PreToolUse', `node "${dir}/guard.mjs" cmd`],
      protect: ['PreToolUse', `node "${dir}/guard.mjs" files`],
      backup: ['PreToolUse', `node "${dir}/backup.mjs"`],
      log: ['PostToolUse', `node "${dir}/log.mjs"`],
    };
    assert.deepEqual(Object.keys(build.RECIPES).sort(), Object.keys(expected).sort(), 'a new automation needs its expectation here');
    for (const [id, [event, command]] of Object.entries(expected)) {
      const matcher = build.RECIPES[id].matcher;
      const entry = { ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command }] };
      assert.deepEqual(run({ recipes: { [id]: true } }).hooks, { [event]: [entry] }, id);
    }
  });

  test('every automation script exists in server/hooks', () => {
    for (const [id, r] of Object.entries(build.RECIPES)) {
      assert.ok(existsSync(path.join(ROOT, 'server', 'hooks', r.script.split(' ')[0])), `${id}: ${r.script}`);
      assert.ok(build.HOOK_EVENTS.includes(r.event), `${id}: event ${r.event}`);
    }
  });

  test('the guard runs before both terminals, and the file protection before every tool that opens a file', () => {
    const tools = (id) => build.RECIPES[id].matcher.split('|');
    assert.deepEqual(tools('guard').sort(), ['Bash', 'PowerShell'], 'the command guard runs for the two terminals and nothing else');
    for (const shell of ['Bash', 'PowerShell']) assert.ok(tools('protect').includes(shell), shell);
    // Each part is used by Claude Code as a pattern over the tool name: it must be a valid one.
    for (const id of Object.keys(build.RECIPES)) for (const part of tools(id)) assert.doesNotThrow(() => new RegExp(`^(?:${part})$`), `${id}: ${part}`);
    for (const tool of ['Read', 'Edit', 'Write', 'NotebookEdit', 'Grep', 'Glob']) assert.ok(tools('protect').includes(tool), tool);
    for (const tool of ['Edit', 'Write', 'NotebookEdit']) assert.ok(tools('backup').includes(tool), tool);
    assert.equal(build.RECIPES.log.matcher, '', 'the diary sees every action');
  });

  test('the script path survives a folder with spaces and Windows separators', () => {
    const out = build.buildSettings(input({ recipes: { guard: true } }), [], 'C:\\Users\\Maria da Silva\\.kodebots\\hooks');
    assert.equal(out.hooks.PreToolUse[0].hooks[0].command, 'node "C:/Users/Maria da Silva/.kodebots/hooks/guard.mjs" cmd');
  });

  test('all four together keep their order and an unknown name is ignored', () => {
    const out = run({ recipes: { guard: true, protect: true, backup: true, log: true, formatDisk: true } });
    assert.deepEqual(out.hooks.PreToolUse.map((e) => e.matcher), [build.RECIPES.guard.matcher, build.RECIPES.protect.matcher, build.RECIPES.backup.matcher]);
    assert.equal(out.hooks.PostToolUse.length, 1);
    assertSettingsShape(out);
  });

  test('a hand-written automation is trimmed, and an empty matcher is left out', () => {
    const out = run({ customHooks: [{ event: 'Stop', matcher: '  ', command: '  node avisar.js  ' }, { event: 'PreToolUse', matcher: ' Bash ', command: 'echo oi' }] });
    assert.deepEqual(out.hooks, {
      Stop: [{ hooks: [{ type: 'command', command: 'node avisar.js' }] }],
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo oi' }] }],
    });
  });

  test('a hand-written automation with an unknown event or a blank command is dropped', () => {
    const out = run({ customHooks: [{ event: 'OnFire', matcher: '', command: 'echo x' }, { event: 'Stop', matcher: '', command: '   ' }, { event: 'constructor', matcher: '', command: 'echo x' }] });
    assert.deepEqual(out, {});
  });

  test('every event offered on the screen is accepted', () => {
    for (const event of build.HOOK_EVENTS) {
      const out = run({ customHooks: [{ event, matcher: '', command: 'echo x' }] });
      assert.deepEqual(out, { hooks: { [event]: [{ hooks: [{ type: 'command', command: 'echo x' }] }] } });
    }
  });

  test('ready-made automations come before the hand-written ones of the same event', () => {
    const out = run({ recipes: { guard: true }, customHooks: [{ event: 'PreToolUse', matcher: 'Bash', command: 'echo depois' }] });
    assert.deepEqual(out.hooks.PreToolUse.map((e) => e.hooks[0].command), [`node "C:/Users/dona/.kodebots/hooks/guard.mjs" cmd`, 'echo depois']);
  });

  test('hooks already in the base file are kept, and the base object is not changed', () => {
    const baseSettings = { hooks: { PreToolUse: [{ matcher: 'Read', hooks: [{ type: 'command', command: 'echo base' }] }] } };
    const copy = structuredClone(baseSettings);
    const out = run({ baseSettings, recipes: { guard: true } });
    assert.equal(out.hooks.PreToolUse.length, 2);
    assert.equal(out.hooks.PreToolUse[0].hooks[0].command, 'echo base');
    assert.deepEqual(baseSettings, copy, 'building twice must not pile hooks on the saved settings');
  });

  test('a hand-written automation missing a field is skipped instead of crashing the run', () => {
    assert.doesNotThrow(() => run({ customHooks: [{ event: 'Stop' }, { event: 'Stop', command: 'echo x' }] }));
    // The entry that is whole still goes out, with or without a matcher.
    const out = run({ customHooks: [null, {}, { event: 'Stop' }, { command: 'echo x' }, { event: 'Stop', command: 42 }, { event: 'Stop', command: 'echo x' }, { event: 'PreToolUse', matcher: null, command: 'echo y' }] });
    assert.deepEqual(out, { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo x' }] }], PreToolUse: [{ hooks: [{ type: 'command', command: 'echo y' }] }] } });
  });
});

describe('base file and odd input', () => {
  test('keys of the base file that KodeBots does not manage are kept', () => {
    const baseSettings = { env: { TZ: 'America/Sao_Paulo' }, cleanupPeriodDays: 30, alwaysThinkingEnabled: true };
    assert.deepEqual(run({ baseSettings }), baseSettings);
  });

  test('a choice on the screen wins over the same key in the base file', () => {
    const out = run({ baseSettings: { alwaysThinkingEnabled: true, effortLevel: 'low', language: 'english' }, flags: { alwaysThinkingEnabled: 'off' }, effort: 'high', language: 'español' });
    assert.deepEqual(out, { alwaysThinkingEnabled: false, effortLevel: 'high', language: 'español' });
  });

  test('same input, same output, and the input is left untouched', () => {
    const make = () =>
      input({
        tools: { Read: 'allow', Bash: 'deny' },
        mcp: { crm: { all: 'auto', tools: { ler: 'allow', apagar: 'deny' } } },
        allow: ['Bash(git *)'],
        deny: ['Read(./.env)'],
        flags: { autoMemoryEnabled: 'off' },
        recipes: { guard: true, log: true },
        customHooks: [{ event: 'Stop', matcher: '', command: 'echo fim' }],
        effort: 'medium',
        baseSettings: { permissions: { allow: ['Glob'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo base' }] }] } },
      });
    const a = make();
    const first = build.buildSettings(a, ['crm'], HOOKS);
    const second = build.buildSettings(a, ['crm'], HOOKS);
    const third = build.buildSettings(make(), ['crm'], HOOKS);
    assert.equal(JSON.stringify(first), JSON.stringify(second));
    assert.equal(JSON.stringify(first), JSON.stringify(third));
    assert.deepEqual(a, make(), 'the input object is not mutated');
    assertSettingsShape(first);
  });

  test('missing sections are treated as empty', () => {
    assert.deepEqual(build.buildSettings({ tools: { Read: 'allow' } }, ['crm'], HOOKS), { permissions: { allow: ['Read'] } });
    assert.deepEqual(build.buildSettings({ baseSettings: undefined, mcp: undefined, flags: undefined, recipes: undefined, customHooks: undefined }, ['crm'], HOOKS), {});
  });

  // The base file is free JSON typed by the owner and saved without a shape check (server/api.ts, "baseSettings").
  // A typo there must not stop every bot, nor write a settings.json Claude Code rejects (which would drop the deny rules and the guard).
  for (const baseSettings of [{ hooks: { Stop: null } }, { hooks: { Stop: 'echo fim' } }, { hooks: 'echo fim' }, { hooks: [] }, { permissions: 'tudo' }, { permissions: null }, { permissions: { allow: 'Bash', deny: 'Read' } }]) {
    test(`a malformed base file is survived and still gives a valid settings.json: ${JSON.stringify(baseSettings)}`, () => {
      let out;
      assert.doesNotThrow(() => (out = run({ baseSettings, tools: { Read: 'allow' }, recipes: { guard: true } })));
      assertSettingsShape(out);
      assert.ok(out.permissions.allow.includes('Read'), 'the choices of the screen are still written');
      assert.equal(out.hooks.PreToolUse.at(-1).hooks[0].command, 'node "C:/Users/dona/.kodebots/hooks/guard.mjs" cmd', 'the guard is still wired');
    });
  }
});

describe('protected files become deny rules too', () => {
  // The automation looks at names; the rules are what keeps a whole-folder search away from those files.
  test('each pattern gives a Read and an Edit rule, anywhere on the disk, only while the automation is on', () => {
    const protect = ['.env', '*.pem', '*senha*', 'contratos/*'];
    const on = run({ recipes: { protect: true }, protect });
    assert.deepEqual(on.permissions.deny, ['Read(//**/.env)', 'Edit(//**/.env)', 'Read(//**/*.pem)', 'Edit(//**/*.pem)', 'Read(//**/*senha*)', 'Edit(//**/*senha*)', 'Read(//**/contratos/*)', 'Edit(//**/contratos/*)']);
    assert.equal('permissions' in run({ recipes: { protect: false }, protect }), false, 'switched off: no rule');
    assert.equal('permissions' in run({ recipes: { guard: true }, protect }), false, 'another automation does not switch the rules on');
    assertSettingsShape(on);
  });

  test('the automation on with an empty or missing list writes no rule', () => {
    assert.equal('permissions' in run({ recipes: { protect: true }, protect: [] }), false);
    assert.equal('permissions' in run({ recipes: { protect: true } }), false);
  });

  test('a pattern that would break the rule syntax is left to the automation instead of writing a broken rule', () => {
    assert.deepEqual(build.protectDeny(['nota (1).txt', 'a"b', 'linha\nquebrada', '', 'x'.repeat(81), 'ok.key']), ['Read(//**/ok.key)', 'Edit(//**/ok.key)']);
    for (const rule of build.protectDeny(['.env', '*.pem', 'a b.txt', 'ação.md'])) assert.match(rule, /^(Read|Edit)\(\/\/\*\*\/[^()]+\)$/);
  });

  test('the rules join the ones the owner typed, without repeats', () => {
    const out = run({ recipes: { protect: true }, protect: ['.env'], deny: ['Read(//**/.env)', 'Bash(rm *)'] });
    assert.deepEqual(out.permissions.deny, ['Read(//**/.env)', 'Bash(rm *)', 'Edit(//**/.env)']);
  });

  test('a folder pattern typed with backslashes still gives a rule that can match', () => {
    for (const rule of build.protectDeny(['C:\\Fiscal\\*', 'contratos\\*'])) assert.equal(rule.includes('\\'), false, rule);
    // The same rules as the pattern typed with forward slashes: a full path starts at the disk, a loose one holds anywhere.
    assert.deepEqual(build.protectDeny(['C:\\Fiscal\\*', 'contratos\\*', 'D:\\Dados\\cofre\\**']), build.protectDeny(['C:/Fiscal/*', 'contratos/*', 'D:/Dados/cofre/**']));
    assert.deepEqual(build.protectDeny(['C:\\Fiscal\\*', 'contratos\\*']), ['Read(//c/Fiscal/*)', 'Edit(//c/Fiscal/*)', 'Read(//**/contratos/*)', 'Edit(//**/contratos/*)']);
  });
});

describe('paths written the way a permission rule wants them', () => {
  test('a Windows path starts with // and the drive letter in lower case', () => {
    assert.equal(build.rulePath('C:\\Users\\ana\\.kodebots'), '//c/Users/ana/.kodebots');
    assert.equal(build.rulePath('D:/Dados/Loja/'), '//d/Dados/Loja');
    assert.equal(build.rulePath('c:\\'), '//c/');
  });

  test('a Unix path starts with // too', () => {
    assert.equal(build.rulePath('/home/ana/.kodebots'), '//home/ana/.kodebots');
    assert.equal(build.rulePath('/home/ana/.kodebots///'), '//home/ana/.kodebots');
  });

  test('wildcard characters that are part of a folder name are escaped', () => {
    assert.equal(build.rulePath('C:\\Users\\ana [trabalho]\\loja*?'), '//c/Users/ana \\[trabalho\\]/loja\\*\\?');
  });

  test("KodeBots' own settings and credentials are closed to the file tools of a bot", () => {
    const rules = build.ownFilesDeny('C:\\Users\\ana\\.kodebots');
    for (const part of ['mcps.json', 'settings.json', 'run/**', 'config/**', 'hooks/**']) {
      assert.ok(rules.includes(`Read(//c/Users/ana/.kodebots/${part})`), `Read ${part}`);
      assert.ok(rules.includes(`Edit(//c/Users/ana/.kodebots/${part})`), `Edit ${part}`);
    }
    assert.equal(rules.length, 10);
    // The notebook, the bots' folders and the projects stay open: that is where the bots work.
    for (const open of ['vault', 'bots', 'projects', 'skills']) assert.equal(rules.some((r) => r.includes(`/.kodebots/${open}`)), false, open);
  });
});

describe('what the server adds when it writes the file for a run', () => {
  const NODE = 'C:\\Program Files\\nodejs\\node.exe';
  const all = { guard: true, protect: true, backup: true, log: true };
  const commands = (out) => Object.values(out.hooks).flat().map((e) => e.hooks[0]);

  test('without it, the preview on the screen is exactly what it was', () => {
    assert.deepEqual(build.buildSettings(input({ recipes: all }), [], HOOKS, {}), build.buildSettings(input({ recipes: all }), [], HOOKS));
  });

  test('a full path to Node without spaces replaces the bare "node"', () => {
    const out = build.buildSettings(input({ recipes: { guard: true } }), [], HOOKS, { node: 'C:\\nodejs\\node.exe' });
    assert.equal(commands(out)[0].command, 'C:/nodejs/node.exe "C:/Users/dona/.kodebots/hooks/guard.mjs" cmd');
  });

  test('a path to Node with spaces is never pasted unquoted into a terminal line', () => {
    const out = build.buildSettings(input({ recipes: { guard: true } }), [], HOOKS, { node: NODE });
    assert.equal(commands(out)[0].command, 'node "C:/Users/dona/.kodebots/hooks/guard.mjs" cmd');
  });

  test('a path to Node with shell characters is never pasted into a terminal line', () => {
    for (const node of ['C:\\node.exe & calc', 'node; rm -rf /', '$(evil)', '`evil`', 'a|b', 'node" "x', "node' 'x", 'node\nx']) {
      const out = build.buildSettings(input({ recipes: { guard: true } }), [], HOOKS, { node });
      assert.equal(commands(out)[0].command, 'node "C:/Users/dona/.kodebots/hooks/guard.mjs" cmd', node);
    }
  });

  test('started directly, the script and its arguments travel as a list, with no terminal in between', () => {
    const out = build.buildSettings(input({ recipes: all }), [], HOOKS, { node: NODE, direct: true });
    assert.deepEqual(commands(out), [
      { type: 'command', command: 'C:/Program Files/nodejs/node.exe', args: ['C:/Users/dona/.kodebots/hooks/guard.mjs', 'cmd'] },
      { type: 'command', command: 'C:/Program Files/nodejs/node.exe', args: ['C:/Users/dona/.kodebots/hooks/guard.mjs', 'files'] },
      { type: 'command', command: 'C:/Program Files/nodejs/node.exe', args: ['C:/Users/dona/.kodebots/hooks/backup.mjs'] },
      { type: 'command', command: 'C:/Program Files/nodejs/node.exe', args: ['C:/Users/dona/.kodebots/hooks/log.mjs'] },
    ]);
    assertSettingsShape(out);
  });

  test('"direct" without knowing where Node is falls back to the terminal line', () => {
    const out = build.buildSettings(input({ recipes: { guard: true } }), [], HOOKS, { direct: true });
    assert.deepEqual(commands(out)[0], { type: 'command', command: 'node "C:/Users/dona/.kodebots/hooks/guard.mjs" cmd' });
  });

  test('a guard that cannot run blocks the action; the backup and the diary never do', () => {
    for (const run of [{ failClosed: true }, { failClosed: true, node: NODE, direct: true }]) {
      const out = build.buildSettings(input({ recipes: all, customHooks: [{ event: 'PreToolUse', matcher: 'Bash', command: 'echo meu' }] }), [], HOOKS, run);
      const byScript = (name) => commands(out).find((h) => `${h.command} ${(h.args ?? []).join(' ')}`.includes(name));
      assert.equal(byScript('guard.mjs" cmd')?.onFailure ?? byScript('guard.mjs cmd')?.onFailure, 'block', 'command guard');
      assert.equal(byScript('guard.mjs" files')?.onFailure ?? byScript('guard.mjs files')?.onFailure, 'block', 'file protection');
      assert.equal('onFailure' in byScript('backup.mjs'), false, 'backup');
      assert.equal('onFailure' in byScript('log.mjs'), false, 'diary');
      assert.equal('onFailure' in byScript('echo meu'), false, 'a hand-written automation keeps the default');
    }
    const loose = build.buildSettings(input({ recipes: all }), [], HOOKS, {});
    assert.equal(commands(loose).some((h) => 'onFailure' in h), false);
  });

  test('rules added by the server go to the block list, after the ones of the owner, without repeats', () => {
    const out = build.buildSettings(input({ deny: ['Bash(rm *)'], tools: { Read: 'allow' } }), [], HOOKS, { deny: ['Read(//c/x/settings.json)', 'Bash(rm *)'] });
    assert.deepEqual(out.permissions, { allow: ['Read'], deny: ['Bash(rm *)', 'Read(//c/x/settings.json)'] });
  });
});
