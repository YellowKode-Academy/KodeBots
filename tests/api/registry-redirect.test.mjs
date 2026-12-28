// The question about the newest Claude Code goes to one fixed address. An answer that sends
// KodeBots somewhere else is not followed: nothing is asked to the other address.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { boot, skipStarterSkills } from '../helpers/api/harness.mjs';

let app;
let registry;
let elsewhere;
let askedElsewhere = 0;
let askedRegistry = 0;
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
before(async () => {
  elsewhere = http.createServer((req, res) => {
    askedElsewhere++;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ version: '99.9.9' }));
  });
  await listen(elsewhere);
  registry = http.createServer((req, res) => {
    askedRegistry++;
    res.writeHead(302, { Location: `http://127.0.0.1:${elsewhere.address().port}${req.url}` });
    res.end();
  });
  await listen(registry);
  app = await boot({ npm: false, registry: `http://127.0.0.1:${registry.address().port}`, version: '9.9.9 (fake)', prepare: skipStarterSkills });
  await app.assertFakeClaude();
});
after(async () => {
  await app.close();
  for (const server of [registry, elsewhere]) {
    server.closeAllConnections?.();
    server.close();
  }
});

test('a registry that points to another address is not followed, and no notice is made', async () => {
  const list = (await app.call('GET', 'notices')).json;
  assert.equal(askedRegistry, 1, 'the registry was asked');
  assert.equal(askedElsewhere, 0, 'the other address was never asked');
  assert.ok(!list.some((x) => x.id.startsWith('cc-')), list.map((x) => x.id).join(', '));
});
