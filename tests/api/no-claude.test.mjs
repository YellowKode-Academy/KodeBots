// A computer without Claude Code: the app still opens, the owner still organises everything,
// and whatever needs the CLI is refused with a clear message instead of failing.
// The install is in Spanish and the owner chose to have no coordinator.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertCleanError, boot } from '../helpers/api/harness.mjs';

let app;
let state;
before(async () => {
  app = await boot({
    claude: false,
    prepare(home) {
      mkdirSync(home, { recursive: true });
      writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ locale: 'es', orchestrator: '' }));
      // The coordinator was already offered once: "none" is the owner's choice.
      writeFileSync(path.join(home, '.orquestrador'), 'ok');
    },
  });
  state = await app.state();
  // This file must never find a CLI: if one shows up, stop before anything could call it.
  if (state?.claude?.found !== false) throw new Error('a Claude Code was found in a test that must have none; aborting this file');
});
after(() => app.close());

const NOT_FOUND = 'No se encontró Claude Code en esta computadora';

describe('the app without Claude Code', () => {
  test('the state says it was not found, with no path and no version', () => {
    assert.deepEqual(state.claude, { found: false, path: '', version: '' });
  });

  test('the starter bots are there, in Spanish, and nobody was made coordinator', () => {
    assert.equal(state.settings.locale, 'es');
    assert.equal(state.settings.orchestrator, '');
    assert.ok(state.bots.length >= 3);
    assert.ok(!state.bots.some((b) => b.id === 'maestro'), 'no coordinator is created against the choice of the owner');
    assert.equal(app.read('.orquestrador'), 'ok');
  });

  test('the owner can still create a bot, a note and a project', async () => {
    assert.equal((await app.call('POST', 'bots', { name: 'Sin Claude', role: 'Prueba' })).status, 200);
    assert.equal((await app.call('POST', 'notes', { title: 'Sin Claude', text: '# Nota' })).status, 200);
    assert.equal((await app.call('POST', 'projects', { name: 'Sin Claude', proposal: '# P' })).status, 200);
    assert.equal((await app.call('PUT', 'settings', { dailyBudget: 5000 })).json.dailyBudget, 5000);
  });

  test('a task is refused with 409 and the message of the screen, in the language of the owner', async () => {
    const r = await app.run({ bot: 'lupa', task: 'Hola' });
    assert.equal(r.status, 409);
    assert.deepEqual(r.json, { error: NOT_FOUND });
    assert.deepEqual((await app.state()).busy, [], 'the bot is not left busy');
    assert.deepEqual((await app.call('GET', 'sessions')).json, [], 'no conversation is created');
  });

  test('a board task refused for lack of the CLI stays where it was', async () => {
    const p = (await app.call('POST', 'projects', { name: 'Tablero', proposal: '# T' })).json;
    const tasks = (await app.call('POST', `projects/${p.id}/tasks`, { tasks: [{ title: 'Escribir', bot: 'lupa' }] })).json;
    assert.equal((await app.run({ bot: 'lupa', task: 'Escribir', project: p.id, taskId: tasks[0].id })).status, 409);
    assert.equal((await app.call('GET', `projects/${p.id}/tasks`)).json[0].status, 'todo');
  });

  test('a draft is refused with 409 for every kind', async () => {
    for (const kind of ['bot', 'project', 'tasks']) {
      const res = await app.call('POST', 'draft', { kind, description: 'Un bot de soporte' });
      assert.equal(res.status, 409, kind);
      assert.deepEqual(res.json, { error: NOT_FOUND });
    }
  });

  test('the login of a connection is refused cleanly', async () => {
    const saved = await app.call('POST', 'mcps', { name: 'remota', label: 'Remota', type: 'http', url: 'https://example.com/mcp', auth: 'oauth' });
    assert.equal(saved.status, 200, saved.text.slice(0, 200));
    const res = await app.call('POST', 'mcps/remota/login');
    assert.ok(res.status >= 400 && res.status < 500, `login answered ${res.status}: ${res.text.slice(0, 200)}`);
    assertCleanError(res, app.home, 'login without the CLI');
  });

  test('the notices do not talk about a newer version and still guide the owner', async () => {
    const list = (await app.call('GET', 'notices')).json;
    assert.ok(Array.isArray(list));
    assert.ok(!list.some((n) => n.id.startsWith('cc-')));
    const boss = list.find((n) => n.id === 'no-boss');
    assert.equal(boss.title, 'Ningún bot coordina al equipo');
    assert.ok(!app.has('latest-claude.json'), 'the registry is not asked when there is no CLI');
  });

  test('the files a bot would receive can still be previewed', async () => {
    const res = await app.call('GET', 'bots/lupa/files');
    assert.ok(res.status === 200 || (res.status >= 400 && res.status < 500), `files answered ${res.status}`);
  });

  test('the fake CLI was never started', () => {
    assert.deepEqual(app.fake.calls(), []);
  });
});
