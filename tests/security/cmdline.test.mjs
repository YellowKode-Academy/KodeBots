// Fix 2: values that go on a command line. On Windows the CLI is a .cmd launcher, which only
// starts through cmd.exe: every argument is quoted, and what cmd.exe would still expand is refused.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { boot, FAKE_BIN, WIN } from './helpers/harness.mjs';

const MARKER = 'kb-sec-marker.txt';
let app;
let safe;
before(async () => {
  app = await boot({
    prepare(home) {
      // Files as a bot (or an older version) could have left them: the model carries a command.
      const evil = `x" & echo pwned> ${MARKER} & rem "`;
      writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ model: evil, permissionMode: 'dontAsk' }));
      mkdirSync(path.join(home, 'config', 'bots'), { recursive: true });
      mkdirSync(path.join(home, 'bots', 'torto'), { recursive: true });
      writeFileSync(path.join(home, 'config', 'bots', 'torto.json'), JSON.stringify({ id: 'torto', name: 'Torto', role: 'x', model: `%COMSPEC% /c echo pwned> ${MARKER}`, mode: 'dontAsk', mcps: [], helpers: [] }));
    },
  });
  safe = await app.load('/server/safe.ts');
});
after(() => app.close());

const markerAnywhere = () => [process.cwd(), app.home, app.file('bots', 'torto'), app.file('run'), app.file('quiet')].some((dir) => existsSync(path.join(dir, MARKER)));

describe('cmdLine()', () => {
  test('every part goes inside quotes, so & | < > ^ ( ) and spaces are plain text', () => {
    assert.equal(safe.cmdLine(['C:\\Program Files\\x\\claude.cmd', '--model', 'opus', 'a&b', '(x)|<y>^z', '']), '"C:\\Program Files\\x\\claude.cmd" "--model" "opus" "a&b" "(x)|<y>^z" ""');
  });

  test('a program given only by its name stays without quotes, a path or a name with a space does not', () => {
    assert.equal(safe.cmdLine(['npx', '-y', 'pkg']), 'npx "-y" "pkg"');
    assert.equal(safe.cmdLine(['claude.cmd']), 'claude.cmd');
    assert.equal(safe.cmdLine(['a&b', 'x']), '"a&b" "x"');
    assert.equal(safe.cmdLine(['.\\npx', 'x']), '".\\npx" "x"');
    assert.throws(() => safe.cmdLine(['%COMSPEC%']), (err) => err instanceof safe.UnsafeArgument);
  });

  test('a backslash at the end does not swallow the closing quote', () => {
    assert.equal(safe.cmdLine(['C:\\pasta\\']), '"C:\\pasta\\\\"');
  });

  for (const bad of ['a"b', '%PATH%', '100%', 'a!b', 'linha\nquebrada', 'a\rb', 'a\u0000b', 'tab\tinside']) {
    test(`refuses what cmd.exe would still read as a command: ${JSON.stringify(bad)}`, () => {
      assert.throws(() => safe.cmdLine(['claude.cmd', bad]), (err) => err instanceof safe.UnsafeArgument && /Windows/.test(err.message));
    });
  }
});

describe('through cmd.exe and a real .cmd launcher', { skip: !WIN && 'cmd.exe only' }, () => {
  const launcher = path.join(FAKE_BIN, 'claude.cmd');
  const roundTrip = (args) => {
    app.fake.reset();
    const res = spawnSync(safe.cmdLine([launcher, ...args]), [], { shell: true, encoding: 'utf8', cwd: app.ctl, windowsHide: true });
    assert.equal(res.status, 0, res.stderr);
    return app.fake.calls().at(-1).argv;
  };

  test('each argument arrives exactly as it was given', () => {
    const args = ['mcp', 'add', 'two words', 'a&b', 'https://x.test/mcp?a=1&b=2', '(paren)', 'pipe|less<more>', 'caret^', 'C:\\with space\\dir\\', '', 'acentuação', '--flag=a b', ';', 'a,b', "it's"];
    assert.deepEqual(roundTrip(args), args);
  });

  test('a launcher found by its name on the PATH still finds the files beside it', () => {
    // cmd.exe hands a quoted name found on the PATH the wrong %~dp0; npx.cmd and the like depend on it.
    app.fake.reset();
    const env = { ...process.env, PATH: FAKE_BIN + path.delimiter + process.env.PATH };
    const args = ['mcp', 'a&b', 'two words'];
    const res = spawnSync(safe.cmdLine(['claude', ...args]), [], { shell: true, encoding: 'utf8', cwd: app.ctl, env, windowsHide: true });
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(app.fake.calls().at(-1).argv, args);
  });

  test('a command hidden in an argument is text, not a command', () => {
    const args = ['mcp', `& echo pwned> ${MARKER} &`, `| echo pwned> ${MARKER}`, `&& echo pwned> ${MARKER}`];
    assert.deepEqual(roundTrip(args), args);
    assert.equal(existsSync(path.join(app.ctl, MARKER)), false);
  });
});

describe('through the API', () => {
  test('a model name with anything but letters, digits and . - [ ] is not used', async () => {
    const state = (await app.call('GET', 'state')).json;
    assert.match(state.settings.model, /^[\w.-]*$/, 'the model of the settings file was dropped');
    assert.equal(state.bots.find((b) => b.id === 'torto').model, '', 'the model of the bot record was dropped');
    app.fake.reset();
    const r = await app.run({ bot: 'torto', task: 'oi' });
    assert.equal(r.of('done')[0].ok, true, JSON.stringify(r.events.slice(-2)));
    const argv = app.fake.calls().at(-1).argv;
    assert.ok(!argv.join(' ').includes('pwned') && !argv.join(' ').includes('COMSPEC'), argv.join(' '));
    assert.equal(markerAnywhere(), false, 'nothing was run');
  });

  test('saving such a model through the screen is refused the same way', async () => {
    const saved = await app.call('PUT', 'settings', { model: 'opus" & calc & "' });
    assert.equal(saved.json.model, '');
    const bot = await app.call('PUT', 'bots/torto', { name: 'Torto', role: 'x', model: '%COMSPEC%' });
    assert.equal(bot.json.model, '');
  });

  test('a connection address with & is passed whole to the login command', async () => {
    const url = 'https://mcp.example.test/mcp?a=1&calc';
    await app.call('POST', 'mcps', { name: 'Com E', type: 'http', url, auth: 'oauth' });
    app.fake.reset();
    const res = await app.call('POST', 'mcps/com-e/login');
    assert.equal(res.status, 200, res.text);
    const add = app.fake.calls().find((c) => c.argv.includes('add'));
    assert.deepEqual(add.argv, ['mcp', 'add', '--scope', 'local', '--transport', 'http', 'com-e', url]);
  });

  test('an address cmd.exe would expand stops the login with a plain sentence and runs nothing', { skip: !WIN && 'cmd.exe only' }, async () => {
    await app.call('POST', 'mcps', { name: 'Com Porcento', type: 'http', url: 'https://mcp.example.test/%COMSPEC%', auth: 'oauth' });
    app.fake.reset();
    const res = await app.call('POST', 'mcps/com-porcento/login');
    assert.equal(res.status, 400);
    assert.match(res.json.error, /Windows/);
    assert.ok(!res.json.error.includes('claude.cmd'), 'no path of the CLI in the message');
    assert.deepEqual(app.fake.calls(), [], 'neither "mcp add" nor "mcp login" ran');
  });

  test('the connection tester refuses a command cmd.exe would expand', { skip: !WIN && 'cmd.exe only' }, async () => {
    await app.call('POST', 'mcps', { name: 'Local Torta', type: 'stdio', command: `kb-nao-existe %COMSPEC% & echo pwned> ${MARKER}` });
    const res = await app.call('POST', 'mcps/local-torta/tools');
    assert.equal(res.status, 400, res.text);
    assert.match(res.json.error, /Windows/);
    assert.equal(markerAnywhere() || existsSync(app.file('run', 'discover', MARKER)), false);
  });

  test('the connection tester passes & and spaces as text', { skip: !WIN && 'cmd.exe only' }, async () => {
    await app.call('POST', 'mcps', { name: 'Local E', type: 'stdio', command: `kb-nao-existe "dois nomes" & echo pwned> ${MARKER}` });
    const res = await app.call('POST', 'mcps/local-e/tools');
    assert.equal(res.status, 502, 'the program does not exist, so the test fails, but nothing else ran');
    assert.equal(existsSync(app.file('run', 'discover', MARKER)), false);
  });
});
