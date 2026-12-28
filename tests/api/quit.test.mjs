// The "Close KodeBots" button of the installed app. Opened by its icon, the app has no window of
// its own to close, so the screen asks the server to stop. Only the app's own page may ask, the
// development tools are never stopped this way, and a bot that is working is not interrupted
// without the owner saying so.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { boot, skipStarterSkills, until } from '../helpers/api/harness.mjs';

let app;
let installed;
let closed = 0;
before(async () => {
  app = await boot({ prepare: skipStarterSkills });
  await app.assertFakeClaude();
});
after(async () => {
  await installed?.close();
  await app.close();
});

const post = (base, body, headers = {}) =>
  fetch(`${base}/api/quit`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }).then(async (res) => ({ status: res.status, json: await res.json().catch(() => null) }));

describe('served by the development tools', () => {
  test('the state does not offer the button', async () => {
    assert.equal((await app.state()).canClose, false);
  });

  test('asking to close is refused with a sentence, and nothing stops', async () => {
    const r = await post(app.url, {});
    assert.equal(r.status, 409);
    assert.match(r.json.error, /terminal window/);
    assert.equal((await app.call('GET', 'state')).status, 200);
  });
});

// The installed app is its own copy of the server here, so the work that keeps a bot busy is started through it.
const work = (bot, task) => fetch(`${installed.url}/api/run`, { method: 'POST', headers: { Origin: installed.url, 'Content-Type': 'application/json' }, body: JSON.stringify({ bot, task }) }).then(async (res) => ({ status: res.status, text: await res.text() }));
const busy = async () => (await fetch(`${installed.url}/api/state`).then((r) => r.json())).busy;

describe('the installed app', () => {
  before(async () => {
    const { start } = await app.load('/server/standalone.ts');
    installed = await start({ port: 0, close: () => closed++ });
  });

  test('the state offers the button', async () => {
    const state = await fetch(`${installed.url}/api/state`).then((r) => r.json());
    assert.equal(state.canClose, true);
  });

  test('another site cannot close the app', async () => {
    for (const origin of ['https://evil.example', 'http://127.0.0.1:1', 'null']) {
      const r = await post(installed.url, { force: true }, { Origin: origin });
      assert.equal(r.status, 403, origin);
    }
    // A form of another page cannot send JSON: a plain body is refused before the route is looked at.
    const form = await fetch(`${installed.url}/api/quit`, { method: 'POST', headers: { Origin: installed.url, 'Content-Type': 'text/plain' }, body: '{"force":true}' });
    assert.equal(form.status, 415);
    const get = await fetch(`${installed.url}/api/quit`, { headers: { Origin: installed.url } });
    assert.notEqual(get.status, 200, 'a link cannot close the app');
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(closed, 0);
  });

  test('while a bot works, closing is refused and says who is working', async () => {
    app.fake.script([{ match: 'SLOW', delayMs: 4000, text: 'done' }]);
    const running = work('lupa', 'SLOW task');
    await until(async () => (await busy()).includes('lupa'));
    const r = await post(installed.url, {});
    assert.equal(r.status, 409);
    assert.deepEqual(r.json.busy, ['lupa']);
    assert.match(r.json.error, /interrupts their work/);
    await new Promise((res) => setTimeout(res, 600));
    assert.equal(closed, 0, 'the app is still open');
    assert.equal((await running).status, 200, 'and the bot finished its task');
  });

  test('with nobody working, the app answers and then closes, once, and the diary says who closed it', async () => {
    await until(async () => (await busy()).length === 0);
    const r = await post(installed.url, {});
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { ok: true });
    await until(() => closed === 1);
    await new Promise((res) => setTimeout(res, 500));
    assert.equal(closed, 1);
    assert.ok(app.diary().includes('KodeBots was closed from the screen'));
  });

  test('the owner can close anyway while a bot works', async () => {
    app.fake.script([{ match: 'SLOW', delayMs: 20_000, text: 'done' }]);
    const running = work('tinta', 'SLOW task two');
    await until(async () => (await busy()).includes('tinta') && app.fake.calls().some((c) => c.stdin.includes('SLOW task two')));
    // What a connection of the bot leaves in the run folder while it works: its credentials in clear.
    const clear = path.join(app.home, 'run', 'tinta.mcp.json');
    writeFileSync(clear, JSON.stringify({ mcpServers: { crm: { headers: { Authorization: 'Bearer made-up-for-this-test' } } } }));
    const at = Date.now();
    const r = await post(installed.url, { force: true });
    assert.equal(r.status, 200);
    await until(() => closed === 2);
    assert.ok(!existsSync(clear), 'the credentials written for the run do not stay on the disk');
    assert.deepEqual(readdirSync(path.join(app.home, 'run')).filter((f) => f.endsWith('.mcp.json') && f !== 'empty.mcp.json'), []);
    await running;
    assert.ok(Date.now() - at < 15_000, 'the interrupted work was stopped, not left running for its 20 seconds');
    const call = app.fake.calls().find((c) => c.stdin.includes('SLOW task two'));
    assert.equal(call.finished, 0, 'the Claude Code of the interrupted task did not finish its answer');
  });
});
