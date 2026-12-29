// Opened by its icon, KodeBots runs in the background and there is one per owner. Two people who
// share a computer each get their own, also when both ask for the same port, and a click on the
// icon never shows one person the KodeBots of the other. Runs the launcher of this folder with
// the built app (npm run build:app); every data folder is a temporary one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { addressIn, answers, bareEnv, launch } from '../../scripts/release/smoke.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const built = existsSync(path.join(ROOT, 'dist', 'server', 'standalone.js'));
const skip = !built && process.env.KODEBOTS_RELEASE_TEST !== '1' ? 'the app is not built here (npm run build:app)' : false;

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

describe('one KodeBots per owner', { skip }, () => {
  const base = realpathSync(mkdtempSync(path.join(tmpdir(), 'kodebots-owners-')));
  const person = (name) => ({ user: path.join(base, name), home: path.join(base, name, 'data folder') });
  const ana = person('ana');
  const bruno = person('bruno');
  for (const who of [ana, bruno]) mkdirSync(who.user, { recursive: true });
  const click = (who, port) => launch(ROOT, { env: bareEnv(who), cwd: base, port, node: process.execPath });
  const note = (who) => JSON.parse(readFileSync(path.join(who.home, 'config', 'app.json'), 'utf8'));
  // Closed means gone: it stopped answering and, a moment later, its program ended and gave the turn back.
  const quit = async (url, who) => {
    await fetch(`${url}/api/quit`, { method: 'POST', headers: { Origin: url, 'Content-Type': 'application/json' }, body: '{"force":true}' }).catch(() => undefined);
    const lock = who ? path.join(who.home, 'config', 'app.lock') : '';
    for (let i = 0; i < 80 && ((await answers(url)) || (lock && existsSync(lock))); i++) await new Promise((r) => setTimeout(r, 250));
  };
  const open = new Set();
  let port = 0;
  let anaUrl = '';
  let brunoUrl = '';

  after(async () => {
    for (const url of open) await quit(url);
    if (process.env.KB_TEST_CLEAN === '1') rmSync(base, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  });

  test('the first person gets the port asked for, and the icon\'s program leaves', async () => {
    assert.ok(built, 'the app must be built before this test (npm run build:app)');
    port = await freePort();
    const r = await click(ana, port);
    assert.equal(r.code, 0, r.output);
    anaUrl = addressIn(r.output);
    open.add(anaUrl);
    assert.equal(anaUrl, `http://127.0.0.1:${port}`);
    assert.equal(realpathSync((await answers(anaUrl)).home), ana.home);
    assert.equal(note(ana).port, port);
  });

  test('a second person asking for the same port gets a KodeBots of their own, on another port', async () => {
    const r = await click(bruno, port);
    assert.equal(r.code, 0, r.output);
    assert.ok(!/already open/.test(r.output), 'the KodeBots of another person is not "already open"');
    brunoUrl = addressIn(r.output);
    open.add(brunoUrl);
    assert.ok(brunoUrl && brunoUrl !== anaUrl, r.output);
    assert.equal(realpathSync((await answers(brunoUrl)).home), bruno.home);
    assert.equal(realpathSync((await answers(anaUrl)).home), ana.home, 'and the first one goes on with its own data');
  });

  test('clicking again, each one finds their own and no third KodeBots starts', async () => {
    const before = [note(ana).pid, note(bruno).pid];
    const again = await click(bruno, port);
    assert.equal(again.code, 0, again.output);
    assert.match(again.output, /already open/);
    // A click that arrives after the app is up must still say where it is, each owner their own.
    assert.equal(addressIn(again.output), brunoUrl, again.output);
    const anaAgain = await click(ana, port);
    assert.match(anaAgain.output, /already open/);
    assert.equal(addressIn(anaAgain.output), anaUrl, anaAgain.output);
    assert.deepEqual([note(ana).pid, note(bruno).pid], before);
  });

  test('three clicks at the same moment open one KodeBots, not three', async () => {
    await quit(brunoUrl, bruno);
    open.delete(brunoUrl);
    assert.ok(!existsSync(path.join(bruno.home, 'config', 'app.json')), 'closing forgets the note of where it was');
    const all = await Promise.all([click(bruno, 0), click(bruno, 0), click(bruno, 0)]);
    for (const r of all) assert.equal(r.code, 0, r.output);
    const urls = new Set(all.map((r) => addressIn(r.output)));
    for (const url of urls) open.add(url);
    assert.equal(urls.size, 1, [...urls].join(' '));
    brunoUrl = [...urls][0];
    assert.equal(realpathSync((await answers(brunoUrl)).home), bruno.home);
    assert.equal(readFileSync(path.join(bruno.home, 'config', 'app.lock'), 'utf8'), String(note(bruno).pid), 'the one that is open holds the turn');
  });

  test('what a KodeBots stopped by force left behind does not stop the next one, and never shows somebody else\'s', async () => {
    await quit(anaUrl, ana);
    open.delete(anaUrl);
    assert.ok(!existsSync(path.join(ana.home, 'config', 'app.lock')), 'closing gives the turn back');
    // Stopped without closing (the installer of a new version, the computer turned off): its turn is still
    // written down, under the number of a program that is gone, and the port it had now belongs to another KodeBots.
    const gone = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' });
    mkdirSync(path.join(ana.home, 'config'), { recursive: true });
    writeFileSync(path.join(ana.home, 'config', 'app.lock'), gone.stdout.trim());
    writeFileSync(path.join(ana.home, 'config', 'app.json'), JSON.stringify({ port: Number(new URL(brunoUrl).port), pid: Number(gone.stdout.trim()) }));
    const started = Date.now();
    const r = await click(ana, 0);
    assert.ok(Date.now() - started < 30_000, 'it does not wait for a program that is gone');
    assert.equal(r.code, 0, r.output);
    assert.ok(!/already open/.test(r.output), r.output);
    anaUrl = addressIn(r.output);
    open.add(anaUrl);
    assert.notEqual(anaUrl, brunoUrl);
    assert.equal(realpathSync((await answers(anaUrl)).home), ana.home);
  });
});
