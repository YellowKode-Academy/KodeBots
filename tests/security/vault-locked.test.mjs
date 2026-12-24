// A data folder copied from another computer brings credentials this computer cannot open.
// Nothing is thrown away on its own: the connections stay, the owner is told, and only the
// owner's decision starts a new vault (the old key goes to the trash).
import assert from 'node:assert/strict';
import { createCipheriv, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertClientError, boot, SECRET, skipStarterSkills } from '../helpers/api/harness.mjs';

/** A sealed text made with a key this install never had. */
function sealedElsewhere(secrets) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', randomBytes(32), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(secrets), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join('.');
}
const FOREIGN = sealedElsewhere({ Authorization: `Bearer ${SECRET}` });
const BROKEN_KEY = '{"v":1,"how":"dpapi","key":"bm90IGEgd3JhcHBlZCBrZXk="}';

let app;
before(async () => {
  app = await boot({
    prepare(home) {
      skipStarterSkills(home);
      mkdirSync(path.join(home, 'config'), { recursive: true });
      // The key of the other computer: wrapped for another user, so it cannot be unwrapped here.
      writeFileSync(path.join(home, 'config', 'vault-key.json'), BROKEN_KEY, 'utf8');
      writeFileSync(
        path.join(home, 'mcps.json'),
        JSON.stringify([
          { id: 'trazida', name: 'trazida', label: 'Trazida', icon: '🧳', type: 'http', command: '', url: 'https://example.com/mcp', auth: 'token', tools: [], sealed: FOREIGN, secretKeys: ['Authorization'] },
          { id: 'login', name: 'login', label: 'Login', icon: '🔑', type: 'http', command: '', url: 'https://example.org/mcp', auth: 'oauth', tools: [] },
        ]),
        'utf8',
      );
    },
  });
  await app.assertFakeClaude();
});
after(() => app.close());

const conn = async (id) => (await app.state()).mcps.find((m) => m.id === id);

describe('a vault this computer cannot open', () => {
  test('the app starts, says the vault is closed, and marks the connection that lost its credential', async () => {
    const state = await app.state();
    assert.equal(state.keyring.ok, false);
    const m = await conn('trazida');
    assert.equal(m.locked, true);
    assert.deepEqual(m.secretKeys, ['Authorization'], 'the owner sees which credential to type again');
    assert.equal((await conn('login')).locked, undefined);
    assert.ok(!JSON.stringify(state).includes(FOREIGN), 'the sealed text is not sent to the screen');
  });

  test('nothing was replaced on its own: the key and the sealed text are exactly as they came', async () => {
    assert.equal(app.read('config', 'vault-key.json'), BROKEN_KEY);
    assert.equal(app.readJson('mcps.json').find((m) => m.id === 'trazida').sealed, FOREIGN);
    assert.deepEqual(app.trash(), []);
  });

  test('a bot works without the credential instead of failing, and nothing invents one', async () => {
    await app.call('PUT', 'bots/lupa', { mcps: ['trazida'] });
    app.fake.reset();
    const run = await app.run({ bot: 'lupa', task: 'try the connection' });
    assert.ok(run.done, run.text.slice(0, 300));
    const server = app.fake.calls().at(-1).mcpConfig?.mcpServers?.trazida;
    assert.ok(!server || !server.headers || Object.keys(server.headers).length === 0, 'no credential reaches Claude Code');
    assert.equal(app.readJson('mcps.json').find((m) => m.id === 'trazida').sealed, FOREIGN, 'a run does not rewrite the sealed text');
  });

  test('typing a credential while the vault is closed is refused with a clear text, and nothing is stored as plain text', async () => {
    const res = await app.call('POST', 'mcps', { id: 'trazida', name: 'trazida', label: 'Trazida', type: 'http', url: 'https://example.com/mcp', secretsText: 'Authorization=Bearer NEW-VALUE-TYPED-9911' });
    assert.equal(res.status, 409, res.text);
    assertClientError(res, app.home);
    assert.ok(!app.read('mcps.json').includes('NEW-VALUE-TYPED-9911'));
    assert.equal(app.readJson('mcps.json').find((m) => m.id === 'trazida').sealed, FOREIGN);
  });

  test('editing something else of the connection keeps the sealed text, in case the key comes back', async () => {
    const res = await app.call('POST', 'mcps', { id: 'trazida', name: 'trazida', label: 'Trazida (renomeada)', type: 'http', url: 'https://example.com/mcp', secretsText: '' });
    assert.equal(res.status, 200, res.text);
    const stored = app.readJson('mcps.json').find((m) => m.id === 'trazida');
    assert.equal(stored.label, 'Trazida (renomeada)');
    assert.equal(stored.sealed, FOREIGN);
    assert.equal((await conn('trazida')).locked, true);
  });
});

describe('starting the vault again, by the owner\'s choice', () => {
  test('the old key goes to the trash, a new vault opens, and the diary says the credentials must be typed again', async () => {
    const res = await app.call('POST', 'keyring', {});
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, { ok: true });
    const kept = app.trash().find((n) => n.startsWith('cofre-chave'));
    assert.ok(kept, 'nothing is destroyed');
    assert.equal(app.read('trash', kept), BROKEN_KEY);
    assert.deepEqual((await app.state()).keyring, { ok: true, kind: 'file' });
    assert.match(app.diary(), /\*\*owner\*\* started the credential vault again/);
  });

  test('the connections are still there, without credentials and no longer marked', async () => {
    const m = await conn('trazida');
    assert.equal(m.label, 'Trazida (renomeada)');
    assert.equal(m.locked, undefined);
    assert.deepEqual(m.secretKeys, []);
    assert.equal(m.auth, 'none');
    assert.equal((await conn('login')).auth, 'oauth', 'a connection with browser login keeps its kind');
    assert.equal('sealed' in app.readJson('mcps.json').find((x) => x.id === 'trazida'), false);
  });

  test('a credential typed now is sealed with the new key and reaches the bot', async () => {
    const res = await app.call('POST', 'mcps', { id: 'trazida', name: 'trazida', label: 'Trazida', type: 'http', url: 'https://example.com/mcp', secretsText: `Authorization=Bearer ${SECRET}` });
    assert.equal(res.status, 200, res.text);
    assert.ok(!app.read('mcps.json').includes(SECRET));
    app.fake.reset();
    const run = await app.run({ bot: 'lupa', task: 'use it now' });
    assert.ok(run.done?.ok, run.text.slice(0, 300));
    assert.deepEqual(app.fake.calls().at(-1).mcpConfig.mcpServers.trazida.headers, { Authorization: `Bearer ${SECRET}` });
  });

  test('asking again when the vault is fine changes nothing', async () => {
    const key = app.read('config', 'vault-key.json');
    const trash = app.trash().length;
    assert.deepEqual((await app.call('POST', 'keyring', {})).json, { ok: true });
    assert.equal(app.read('config', 'vault-key.json'), key);
    assert.equal(app.trash().length, trash);
  });
});
