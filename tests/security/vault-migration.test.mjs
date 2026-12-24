// An install of an older version holds the credentials of the connections as plain text. They
// are sealed at the first start, the owner is told in the diary, and everything keeps working.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { boot, SECRET, skipStarterSkills } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot({
    prepare(home) {
      skipStarterSkills(home);
      writeFileSync(
        path.join(home, 'mcps.json'),
        JSON.stringify([
          { id: 'antiga', name: 'antiga', label: 'Antiga', icon: '🧾', type: 'http', command: '', url: 'https://example.com/mcp', auth: 'token', tools: ['buscar'], secrets: { Authorization: `Bearer ${SECRET}` } },
          { id: 'livre', name: 'livre', label: 'Livre', icon: '🔌', type: 'http', command: '', url: 'https://example.org/mcp', auth: 'none', tools: [], secrets: {} },
        ]),
        'utf8',
      );
    },
  });
  await app.assertFakeClaude();
});
after(() => app.close());

describe('the first start after the update', () => {
  test('the plain credentials are sealed and the file no longer has them', async () => {
    const stored = app.readJson('mcps.json');
    const old = stored.find((m) => m.id === 'antiga');
    assert.equal('secrets' in old, false);
    assert.match(old.sealed, /^v1\./);
    assert.deepEqual(old.secretKeys, ['Authorization']);
    assert.ok(!app.read('mcps.json').includes(SECRET));
    const free = stored.find((m) => m.id === 'livre');
    assert.equal('sealed' in free || 'secrets' in free, false, 'a connection with no credential gets nothing added');
  });

  test('the rest of each connection is exactly as it was', async () => {
    const m = (await app.state()).mcps.find((x) => x.id === 'antiga');
    assert.deepEqual(m, { id: 'antiga', name: 'antiga', label: 'Antiga', icon: '🧾', type: 'http', command: '', url: 'https://example.com/mcp', auth: 'token', tools: ['buscar'], secretKeys: ['Authorization'] });
  });

  test('the diary tells the owner, without the credential', async () => {
    assert.match(app.diary(), /encrypted vault/i);
    assert.ok(!app.diary().includes(SECRET));
  });

  test('a bot still gets the credential when it works', async () => {
    await app.call('PUT', 'bots/lupa', { mcps: ['antiga'] });
    app.fake.reset();
    const run = await app.run({ bot: 'lupa', task: 'use the old connection' });
    assert.ok(run.done?.ok, run.text.slice(0, 300));
    assert.deepEqual(app.fake.calls().at(-1).mcpConfig.mcpServers.antiga.headers, { Authorization: `Bearer ${SECRET}` });
  });
});
