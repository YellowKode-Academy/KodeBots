// KodeBots as an installed app (server/standalone.ts): one server on this computer that hands
// out the built screens and answers the API. The screens here are a made-up folder, so the test
// does not depend on a build.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';

let vite;
let app;
let root;
before(async () => {
  vite = await startApp();
  root = mkdtempSync(path.join(tmpdir(), 'kodebots-dist-'));
  mkdirSync(path.join(root, 'assets'));
  mkdirSync(path.join(root, 'server', 'hooks'), { recursive: true });
  writeFileSync(path.join(root, 'index.html'), '<!doctype html><title>KodeBots</title><div id="app">SCREENS</div>');
  writeFileSync(path.join(root, 'assets', 'index-abc123.js'), 'console.log("APP-CODE")');
  writeFileSync(path.join(root, 'assets', 'index-abc123.css'), 'body{}');
  writeFileSync(path.join(root, 'manifest.webmanifest'), '{"name":"KodeBots"}');
  writeFileSync(path.join(root, 'server', 'standalone.js'), '// SERVER-CODE');
  writeFileSync(path.join(root, 'server', 'hooks', 'guard.mjs'), '// GUARD-CODE');
  writeFileSync(path.join(path.dirname(root), 'outside-secret.txt'), 'OUTSIDE-FILE');
  const { start } = await vite.load('/server/standalone.ts');
  app = await start({ port: 0, root });
});
after(async () => {
  await app.close();
  await vite.close();
});

/** A request with the path exactly as written: fetch would tidy "../" away before sending it. */
function raw(pathname, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: app.port, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

describe('the screens', () => {
  test('the address of the app is on this computer', () => {
    assert.match(app.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.ok(app.port > 0);
  });

  test('the first page is never kept by the browser, so an update shows at once', async () => {
    const res = await raw('/');
    assert.equal(res.status, 200);
    assert.match(res.text, /SCREENS/);
    assert.equal(res.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
  });

  test('the built files come with their kind, and the ones with a mark in the name are kept', async () => {
    const js = await raw('/assets/index-abc123.js');
    assert.deepEqual([js.status, js.headers['content-type'], js.text], [200, 'text/javascript; charset=utf-8', 'console.log("APP-CODE")']);
    assert.match(js.headers['cache-control'], /immutable/);
    assert.equal((await raw('/assets/index-abc123.css')).headers['content-type'], 'text/css; charset=utf-8');
    const manifest = await raw('/manifest.webmanifest?v=2');
    assert.deepEqual([manifest.status, manifest.headers['content-type'], manifest.headers['cache-control']], [200, 'application/manifest+json; charset=utf-8', 'no-store']);
  });

  test('an address that is not a file opens the app, which decides what to show', async () => {
    for (const p of ['/escritorio', '/bots/lupa', '/assets/missing.js', '/%E0%A4%A', '/a%00b']) {
      const res = await raw(p);
      assert.equal(res.status, 200, p);
      assert.match(res.text, /SCREENS/, p);
    }
  });

  test('HEAD answers without the page; anything that is not reading is refused', async () => {
    const head = await raw('/', { method: 'HEAD' });
    assert.deepEqual([head.status, head.text], [200, '']);
    for (const method of ['POST', 'PUT', 'DELETE']) assert.equal((await raw('/', { method })).status, 405, method);
  });
});

describe('what is never handed out', () => {
  test('the files of the server itself', async () => {
    for (const p of ['/server/standalone.js', '/server/hooks/guard.mjs', '/server', '/server/', '/assets/../server/standalone.js', '/SERVER/standalone.js', '/Server/hooks/guard.mjs', '/server./standalone.js', '/server%20/standalone.js', '/server::$DATA/standalone.js']) {
      const res = await raw(p);
      assert.ok(!/SERVER-CODE|GUARD-CODE/.test(res.text), p);
    }
  });

  test('anything outside the folder of the screens, however the path is written', async () => {
    for (const p of ['/../outside-secret.txt', '/..%2Foutside-secret.txt', '/%2e%2e/outside-secret.txt', '/..\\outside-secret.txt', '/assets/../../outside-secret.txt', '//outside-secret.txt', '/..%5Coutside-secret.txt']) {
      const res = await raw(p);
      assert.ok(!res.text.includes('OUTSIDE-FILE'), p);
      assert.ok(res.status === 200 || res.status === 400 || res.status === 404, `${p}: ${res.status}`);
    }
  });
});

describe('the API behind the same address', () => {
  test('the page of the app is answered', async () => {
    const res = await raw('/api/state', { headers: { Origin: app.url } });
    assert.equal(res.status, 200, res.text.slice(0, 200));
    const state = JSON.parse(res.text);
    assert.ok(Array.isArray(state.bots) && state.bots.length >= 4);
  });

  test('a page of another site is refused', async () => {
    const res = await raw('/api/state', { headers: { Origin: 'https://evil.example' } });
    assert.equal(res.status, 403);
    const named = await raw('/api/state', { headers: { Host: 'kodebots.evil.example' } });
    assert.equal(named.status, 403, 'a name that points at this computer is not this computer');
  });

  test('an unknown route is a clean answer, not the page of the app', async () => {
    const res = await raw('/api/no-such-thing', { headers: { Origin: app.url } });
    assert.equal(res.status, 404);
    assert.match(res.headers['content-type'], /json/);
    assert.ok(!res.text.includes('SCREENS'));
  });
});

describe('a folder with no screens', () => {
  test('says what to run instead of an empty page', async () => {
    const { start } = await vite.load('/server/standalone.ts');
    const empty = await start({ port: 0, root: mkdtempSync(path.join(tmpdir(), 'kodebots-empty-')) });
    try {
      const res = await fetch(`${empty.url}/`);
      assert.equal(res.status, 404);
      assert.match(await res.text(), /npm run build:app/);
    } finally {
      await empty.close();
    }
  });

  test('a port that is taken is an error the launcher can read, not a crash', async () => {
    const { start } = await vite.load('/server/standalone.ts');
    await assert.rejects(start({ port: app.port, root }), (e) => e.code === 'EADDRINUSE');
  });
});
