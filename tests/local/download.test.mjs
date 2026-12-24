// The downloader behind --setup, against a web server that lives inside the test: nothing
// here touches the internet.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { tempDir } from './client.mjs';

process.env.KODEBOTS_HOME = tempDir();
const { download, ToolError } = await import('../../server/local/media.mjs');

const content = randomBytes(300_000);
const sha256 = createHash('sha256').update(content).digest('hex');

describe('downloading a model file', () => {
  let server;
  let base;
  let requests = [];
  let mode = 'normal';

  before(async () => {
    server = http.createServer((req, res) => {
      requests.push({ url: req.url, range: req.headers.range ?? null });
      if (req.url === '/moved') {
        res.writeHead(302, { Location: '/file.bin' });
        return res.end();
      }
      if (mode === 'broken') {
        res.writeHead(500);
        return res.end('no');
      }
      const range = /^bytes=(\d+)-$/.exec(req.headers.range ?? '');
      let body = content;
      let status = 200;
      const headers = {};
      if (range && mode !== 'ignores-range') {
        const from = Number(range[1]);
        if (from >= content.length) {
          res.writeHead(416);
          return res.end();
        }
        body = content.subarray(from);
        status = 206;
        headers['Content-Range'] = `bytes ${from}-${content.length - 1}/${content.length}`;
      }
      if (mode === 'drops' && !range) {
        // Sends a third of the file and hangs up, once.
        mode = 'normal';
        res.writeHead(200, { 'Content-Length': String(content.length) });
        res.write(content.subarray(0, 100_000), () => res.destroy());
        return undefined;
      }
      if (mode === 'ends-early' && !range) {
        mode = 'normal';
        res.writeHead(200);
        return res.end(content.subarray(0, 120_000));
      }
      if (mode === 'other-content') body = Buffer.alloc(body.length, 7);
      res.writeHead(status, headers);
      return res.end(body);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const file = (route = '/file.bin', extra = {}) => ({ name: 'file.bin', url: base + route, bytes: content.length, sha256, ...extra });
  const fresh = () => {
    requests = [];
    mode = 'normal';
    return tempDir();
  };
  const quick = { retryMs: 20 };

  test('a file arrives whole, with growing progress, and a redirect is followed', async () => {
    const dir = fresh();
    const seen = [];
    await download(file('/moved'), dir, (n) => seen.push(n), quick);
    assert.deepEqual(fs.readFileSync(path.join(dir, 'file.bin')), content);
    assert.equal(seen[seen.length - 1], content.length);
    for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1]);
    assert.deepEqual(fs.readdirSync(dir), ['file.bin'], 'the work file is gone');
  });

  test('a file that is already there is not fetched again', async () => {
    const dir = fresh();
    fs.writeFileSync(path.join(dir, 'file.bin'), content);
    await download(file(), dir, () => {}, quick);
    assert.equal(requests.length, 0);
  });

  test('a download that stopped continues from where it was', async () => {
    const dir = fresh();
    fs.writeFileSync(path.join(dir, 'file.bin.partial'), content.subarray(0, 123_456));
    await download(file(), dir, () => {}, quick);
    assert.deepEqual(requests.map((r) => r.range), ['bytes=123456-']);
    assert.deepEqual(fs.readFileSync(path.join(dir, 'file.bin')), content);
  });

  test('a connection that drops in the middle is picked up again by itself', async () => {
    const dir = fresh();
    mode = 'drops';
    await download(file(), dir, () => {}, quick);
    assert.equal(requests.length, 2);
    assert.match(requests[1].range, /^bytes=\d+-$/);
    assert.deepEqual(fs.readFileSync(path.join(dir, 'file.bin')), content);
  });

  test('a transfer that ends early without an error is completed too', async () => {
    const dir = fresh();
    mode = 'ends-early';
    await download(file(), dir, () => {}, quick);
    assert.deepEqual(requests.map((r) => r.range), [null, 'bytes=120000-']);
    assert.deepEqual(fs.readFileSync(path.join(dir, 'file.bin')), content);
  });

  test('a server that ignores "continue from here" makes the download start over, not double', async () => {
    const dir = fresh();
    fs.writeFileSync(path.join(dir, 'file.bin.partial'), content.subarray(0, 50_000));
    mode = 'ignores-range';
    await download(file(), dir, () => {}, quick);
    assert.deepEqual(fs.readFileSync(path.join(dir, 'file.bin')), content);
  });

  test('a file with the wrong content is thrown away and reported', async () => {
    const dir = fresh();
    mode = 'other-content';
    await assert.rejects(download(file(), dir, () => {}, quick), (e) => e instanceof ToolError && /arrived damaged/.test(e.message));
    assert.deepEqual(fs.readdirSync(dir), [], 'nothing damaged stays on disk');
  });

  test('a leftover work file bigger than the real file is not trusted', async () => {
    const dir = fresh();
    fs.writeFileSync(path.join(dir, 'file.bin.partial'), Buffer.alloc(content.length + 10));
    await download(file(), dir, () => {}, quick);
    assert.deepEqual(fs.readFileSync(path.join(dir, 'file.bin')), content);
    assert.equal(requests[0].range, null);
  });

  test('a server that keeps failing ends in a clear message, and what arrived is kept for next time', async () => {
    const dir = fresh();
    fs.writeFileSync(path.join(dir, 'file.bin.partial'), content.subarray(0, 1000));
    mode = 'broken';
    await assert.rejects(download(file(), dir, () => {}, quick), (e) => e instanceof ToolError && /did not finish.*continues from where it stopped/.test(e.message));
    assert.equal(requests.length, 4);
    assert.equal(fs.statSync(path.join(dir, 'file.bin.partial')).size, 1000);
  });
});
