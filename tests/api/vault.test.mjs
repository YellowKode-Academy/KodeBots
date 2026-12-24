// The credentials of the connections are kept sealed: the file on disk never holds one as plain
// text, the API never sends one back, a working bot still gets it, and a credential that shows
// up in what a bot says is hidden before it reaches the screen, the history or the diary.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { boot, SECRET, skipStarterSkills } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot({ prepare: skipStarterSkills });
  await app.assertFakeClaude();
});
after(() => app.close());

/** Every file of the data folder that holds the text, as paths from the data folder. */
function filesWith(text, skip = []) {
  const found = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (statSync(full).size < 5_000_000 && readFileSync(full, 'utf8').includes(text)) found.push(path.relative(app.home, full).replaceAll('\\', '/'));
    }
  };
  walk(app.home);
  return found.filter((f) => !skip.some((s) => f.startsWith(s)));
}
const connect = (over = {}) => app.call('POST', 'mcps', { name: 'Cofre Teste', label: 'Cofre Teste', type: 'http', url: 'https://example.com/mcp', secretsText: `Authorization=Bearer ${SECRET}\nX-Team=acme`, ...over });

describe('on disk', () => {
  test('a saved credential is sealed: the file names it but cannot be read without the key', async () => {
    const res = await connect();
    assert.equal(res.status, 200, res.text);
    const [stored] = app.readJson('mcps.json');
    assert.equal('secrets' in stored, false, 'no plain credentials');
    assert.match(stored.sealed, /^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/);
    assert.deepEqual(stored.secretKeys, ['Authorization', 'X-Team']);
    assert.deepEqual(filesWith(SECRET), [], 'the credential is in no file of the data folder');
    assert.deepEqual(filesWith('Bearer ', ['hooks/']), [], 'only the masking script of KodeBots names the word');
  });

  test('the key is in the config folder, which every bot is denied', async () => {
    assert.ok(app.has('config', 'vault-key.json'));
    assert.equal(app.has('vault-key.json'), false);
    app.fake.reset();
    await app.run({ bot: 'lupa', task: 'look at the rules' });
    const deny = app.fake.calls().at(-1).settings.permissions.deny;
    const config = path.join(app.home, 'config').replaceAll('\\', '/').toLowerCase();
    assert.ok(deny.some((r) => r.toLowerCase().includes(config.slice(config.indexOf('/'))) || /config\/\*\*/.test(r)), deny.slice(0, 8).join(' | '));
  });

  test('saving again seals again: the same credential never gives the same text twice', async () => {
    const before = app.readJson('mcps.json')[0].sealed;
    assert.equal((await connect({ id: 'cofre-teste', label: 'Cofre Teste 2', secretsText: '' })).status, 200);
    const after = app.readJson('mcps.json')[0];
    assert.notEqual(after.sealed, before);
    assert.deepEqual(after.secretKeys, ['Authorization', 'X-Team'], 'an empty field keeps the credentials');
  });
});

describe('through the API', () => {
  test('no answer carries the credential or the sealed text', async () => {
    const sealed = app.readJson('mcps.json')[0].sealed;
    const state = await app.call('GET', 'state');
    const m = state.json.mcps.find((x) => x.id === 'cofre-teste');
    assert.deepEqual(m.secretKeys, ['Authorization', 'X-Team']);
    assert.equal('sealed' in m || 'secrets' in m || 'locked' in m, false);
    assert.deepEqual(state.json.keyring, { ok: true, kind: 'file' });
    for (const seen of app.seen) {
      assert.ok(!seen.text.includes(SECRET), `${seen.label} has the credential`);
      assert.ok(!seen.text.includes(sealed), `${seen.label} has the sealed text`);
    }
  });

  test('a bot that uses the connection gets the real credential while it works, and only then', async () => {
    await app.call('PUT', 'bots/lupa', { mcps: ['cofre-teste'] });
    app.fake.reset();
    const run = await app.run({ bot: 'lupa', task: 'use the connection' });
    assert.ok(run.done?.ok, run.text.slice(0, 300));
    const call = app.fake.calls().at(-1);
    assert.deepEqual(call.mcpConfig.mcpServers['cofre-teste'].headers, { Authorization: `Bearer ${SECRET}`, 'X-Team': 'acme' });
    assert.deepEqual(filesWith(SECRET), [], 'nothing is left behind when the task ends');
    assert.ok(!run.text.includes(SECRET));
  });
});

describe('a credential in what the bot says', () => {
  test('it is hidden in every event, in the final answer, in the history and in the diary', async () => {
    app.fake.reset();
    app.fake.script([
      {
        match: 'leak it',
        say: [`I found the header: Bearer ${SECRET}`],
        tools: [{ name: 'Bash', input: { command: `curl -H "Authorization: Bearer ${SECRET}" https://example.com` } }],
        text: `Done. The token is ${SECRET} and again ${SECRET}.`,
      },
    ]);
    const run = await app.run({ bot: 'lupa', task: 'leak it' });
    assert.ok(run.done, run.text.slice(0, 300));
    assert.ok(!run.text.includes(SECRET), 'no event carries it');
    assert.match(run.done.result, /The token is ••• and again •••\./);
    assert.ok(run.of('say').some((e) => e.text.includes('Bearer •••')));
    const session = (await app.call('GET', `sessions/${run.sessionId}`)).text;
    assert.ok(!session.includes(SECRET));
    assert.ok(!app.diary().includes(SECRET));
    assert.deepEqual(filesWith(SECRET), []);
    app.fake.script([]);
  });

  test('a second connection with the same name is refused, so one never takes the credentials of another', async () => {
    const res = await connect();
    assert.equal(res.status, 400, res.text);
  });

  test('a short value, such as a team name, is not chased through every text', async () => {
    app.fake.reset();
    app.fake.script([{ match: 'say acme', text: 'The team is acme.' }]);
    const run = await app.run({ bot: 'lupa', task: 'say acme' });
    assert.equal(run.done.result, 'The team is acme.');
    app.fake.script([]);
  });

  test('a proof whose answer repeats the credential keeps it out of the stored run', async () => {
    await app.call('PUT', 'bots/lupa/golden', { cases: [{ ask: 'PROOF-LEAK what is the token?' }] });
    app.fake.reset();
    app.fake.script([{ match: 'PROOF-LEAK', text: `It is ${SECRET}.` }]);
    const res = await fetch(`${app.url}/api/bots/lupa/golden`, { method: 'POST', headers: { Origin: app.url, 'Content-Type': 'application/json' }, body: '{}' });
    const text = await res.text();
    assert.ok(!text.includes(SECRET));
    assert.match(text, /It is •••\./);
    assert.deepEqual(filesWith(SECRET), []);
    app.fake.script([]);
  });
});

describe('changing a connection', () => {
  test('a new address erases the stored credentials, so they are never sent somewhere else', async () => {
    const res = await connect({ id: 'cofre-teste', url: 'https://other.example.com/mcp', secretsText: '' });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.secretsDropped, true);
    const stored = app.readJson('mcps.json').find((m) => m.id === 'cofre-teste');
    assert.equal('sealed' in stored, false);
    assert.deepEqual((await app.state()).mcps.find((m) => m.id === 'cofre-teste').secretKeys, []);
  });

  test('deleting the connection leaves no sealed text behind, not even in the trash', async () => {
    await connect({ id: 'cofre-teste', secretsText: `Authorization=Bearer ${SECRET}` });
    const sealed = app.readJson('mcps.json').find((m) => m.id === 'cofre-teste').sealed;
    assert.equal((await app.call('DELETE', 'mcps/cofre-teste')).status, 200);
    assert.deepEqual(filesWith(sealed), []);
    assert.deepEqual(filesWith(SECRET), []);
  });
});
