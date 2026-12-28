// A computer where KodeBots came with its own Node.js has no npm. The newest Claude Code is then
// asked to the public registry directly: one fixed address, nothing about the owner in the request.
// Here the registry is a server of this test, so nothing reaches the internet.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import { boot, skipStarterSkills } from '../helpers/api/harness.mjs';

let app;
let registry;
const asked = [];
before(async () => {
  registry = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c)).on('end', () => {
      asked.push({ method: req.method, url: req.url, headers: req.headers, body });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ name: '@anthropic-ai/claude-code', version: '99.4.5' }));
    });
  });
  await new Promise((resolve) => registry.listen(0, '127.0.0.1', resolve));
  // No fake npm on the PATH: "npm view" fails, as on a computer without Node.js.
  app = await boot({ npm: false, registry: `http://127.0.0.1:${registry.address().port}/`, version: '9.9.9 (fake)', prepare: skipStarterSkills });
  await app.assertFakeClaude();
});
after(async () => {
  await app.close();
  registry.closeAllConnections?.();
  registry.close();
});

const notices = async () => (await app.call('GET', 'notices')).json;

describe('without npm, the registry is asked directly', () => {
  let first;
  before(async () => {
    first = await notices();
  });

  test('the owner gets the notice with the version the registry answered', () => {
    const n = first.find((x) => x.id.startsWith('cc-'));
    assert.ok(n, first.map((x) => x.id).join(', '));
    assert.equal(n.id, 'cc-99.4.5');
    assert.ok(n.text.includes('9.9.9') && n.text.includes('99.4.5'));
  });

  test('one question, to the address of the public package and nothing else', () => {
    assert.equal(asked.length, 1);
    assert.equal(asked[0].method, 'GET');
    assert.equal(asked[0].url, '/@anthropic-ai/claude-code/latest');
    assert.equal(asked[0].body, '');
  });

  test('nothing about this computer or its owner goes in the request', () => {
    const { headers } = asked[0];
    for (const name of ['cookie', 'authorization', 'referer', 'origin']) assert.equal(headers[name], undefined, name);
    const sent = JSON.stringify(headers).toLowerCase();
    for (const mark of [app.home, process.env.USERPROFILE ?? '', process.env.HOME ?? ''].filter(Boolean)) assert.ok(!sent.includes(mark.toLowerCase()), 'a folder of this computer is not in the headers');
    assert.ok(!sent.includes('kodebots'), 'the request does not say which program asks');
  });

  test('the answer is kept and the registry is not asked again', async () => {
    assert.equal(app.readJson('latest-claude.json').version, '99.4.5');
    for (let i = 0; i < 3; i++) assert.ok((await notices()).some((x) => x.id === 'cc-99.4.5'));
    assert.equal(asked.length, 1);
  });
});
