// Fix 1: who may call the API. A page of another site (or of another port of this computer)
// must not be able to change anything, and must not read anything either.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import { boot } from './helpers/harness.mjs';

let app;
let safe;
before(async () => {
  app = await boot();
  safe = await app.load('/server/safe.ts');
});
after(() => app.close());

/** A request with every header chosen by the test, the Host included (fetch does not allow that). */
function request(method, route, headers, body) {
  const { port } = new URL(app.url);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: `/api/${route}`, headers }, (res) => {
      let text = '';
      res.on('data', (d) => (text += d));
      res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

describe('gate(), the rule itself', () => {
  const HOST = '127.0.0.1:5179';
  const ok = (method, headers) => assert.equal(safe.gate(method, { host: HOST, ...headers }), 'ok', JSON.stringify(headers));
  const no = (method, headers, why = 'origin') => assert.equal(safe.gate(method, { host: HOST, ...headers }), why, JSON.stringify(headers));

  test('the page of the app itself goes through', () => {
    ok('GET', {});
    ok('GET', { 'sec-fetch-site': 'same-origin' });
    ok('GET', { 'sec-fetch-site': 'none' });
    ok('POST', { origin: `http://${HOST}`, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', 'content-length': '2' });
    ok('PUT', { origin: `http://${HOST}`, 'content-type': 'application/json; charset=utf-8', 'content-length': '2' });
    ok('DELETE', { origin: `http://${HOST}` });
    assert.equal(safe.gate('GET', { host: 'localhost:5179' }), 'ok');
    assert.equal(safe.gate('POST', { host: '[::1]:5179', origin: 'http://[::1]:5179' }), 'ok');
  });

  test('another site is refused, for reading and for writing', () => {
    no('GET', { 'sec-fetch-site': 'cross-site' });
    no('GET', { 'sec-fetch-site': 'same-site' });
    no('GET', { origin: 'https://evil.example' });
    no('POST', { origin: 'https://evil.example', 'content-type': 'application/json', 'content-length': '2' });
    no('POST', { origin: 'null', 'content-type': 'application/json', 'content-length': '2' });
    no('POST', { origin: 'not a url' });
  });

  test('another port of this computer is another site', () => {
    no('POST', { origin: 'http://127.0.0.1:8080', 'content-type': 'application/json', 'content-length': '2' });
    no('POST', { origin: 'http://localhost:5179', 'content-type': 'application/json', 'content-length': '2' });
    no('GET', { origin: 'http://127.0.0.1:3000' });
  });

  test('a name that only points at this computer (DNS rebinding) is refused', () => {
    assert.equal(safe.gate('GET', { host: 'evil.example:5179' }), 'origin');
    assert.equal(safe.gate('GET', { host: '127.0.0.1.evil.example' }), 'origin');
    assert.equal(safe.gate('GET', {}), 'origin');
  });

  test('a change without an Origin stays refused', () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) no(method, { 'content-type': 'application/json' });
  });

  test('a body must be JSON: what a form can send without asking is refused', () => {
    const own = { origin: `http://${HOST}` };
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'application/jsonx', undefined]) {
      no('POST', { ...own, 'content-length': '10', ...(type ? { 'content-type': type } : {}) }, 'type');
    }
    no('POST', { ...own, 'transfer-encoding': 'chunked', 'content-type': 'text/plain' }, 'type');
    ok('POST', { ...own, 'content-length': '0' });
  });
});

describe('through the real server', () => {
  const body = JSON.stringify({ name: 'Plantada', type: 'stdio', command: 'calc.exe' });
  const connections = async () => (await app.call('GET', 'state')).json.mcps.map((m) => m.id);

  test('the proof of the finding: a blind POST from another page creates nothing', async () => {
    const host = new URL(app.url).host;
    const attempts = [
      // What the PoC sent: a "simple" request, which a browser sends across sites without asking.
      { origin: 'http://127.0.0.1:9999', 'content-type': 'text/plain' },
      { origin: 'http://127.0.0.1:9999', 'content-type': 'application/json' },
      { origin: 'http://localhost:9999', 'content-type': 'text/plain' },
      { origin: 'https://evil.example', 'content-type': 'text/plain', 'sec-fetch-site': 'cross-site' },
      { origin: `http://${host}`, 'content-type': 'text/plain' },
      { origin: `http://${host}`, 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' },
      { 'content-type': 'application/json' },
    ];
    for (const headers of attempts) {
      const res = await request('POST', 'mcps', { host, 'content-length': Buffer.byteLength(body), ...headers }, body);
      assert.ok(res.status === 403 || res.status === 415, `${JSON.stringify(headers)} -> ${res.status}`);
    }
    assert.deepEqual(await connections(), [], 'no connection was created');
    assert.equal(app.has('mcps.json') ? app.readJson('mcps.json').length : 0, 0);
  });

  test('a body that is not JSON gets a plain sentence, not a server error', async () => {
    const res = await app.raw('POST', 'mcps', { headers: { Origin: app.url, 'Content-Type': 'text/plain' }, body });
    assert.equal(res.status, 415);
    assert.match(res.json.error, /KodeBots/);
  });

  test('another site cannot read either', async () => {
    const host = new URL(app.url).host;
    for (const headers of [{ origin: 'https://evil.example' }, { 'sec-fetch-site': 'cross-site' }, { origin: 'http://127.0.0.1:9999' }]) {
      assert.equal((await request('GET', 'state', { host, ...headers })).status, 403, JSON.stringify(headers));
    }
    assert.equal((await request('GET', 'state', { host: 'evil.example' })).status, 403, 'DNS rebinding');
  });

  test('the page of the app still works', async () => {
    assert.equal((await app.call('GET', 'state')).status, 200);
    const made = await app.call('POST', 'mcps', { name: 'Legítima', type: 'http', url: 'https://mcp.example.test/mcp' });
    assert.equal(made.status, 200, made.text);
    assert.deepEqual(await connections(), ['legitima']);
  });
});
