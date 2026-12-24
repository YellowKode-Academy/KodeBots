// server/keyring.ts: the vault of the connections' credentials. What is written to disk must not
// be readable without the key, a damaged key is never replaced by a new one on its own, and on
// Windows the key itself is wrapped for the logged-in user.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';

const PLANTED = 'sk-test-PLANTED-keyring-71c2';
let app;
let Keyring;
let KeyringLocked;
before(async () => {
  app = await startApp();
  ({ Keyring, KeyringLocked } = await app.load('/server/keyring.ts'));
});
after(() => app.close());

const place = () => path.join(mkdtempSync(path.join(tmpdir(), 'kodebots-keyring-')), 'config', 'vault-key.json');
const inFileMode = async (job) => {
  const before = process.env.KODEBOTS_KEYRING;
  process.env.KODEBOTS_KEYRING = 'file';
  try {
    return await job();
  } finally {
    if (before === undefined) delete process.env.KODEBOTS_KEYRING;
    else process.env.KODEBOTS_KEYRING = before;
  }
};

describe('sealing', () => {
  test('what was sealed opens again, and the sealed text shows neither names nor values', () =>
    inFileMode(async () => {
      const ring = new Keyring(place());
      const sealed = await ring.seal({ API_TOKEN: PLANTED, other: 'ação ✓' });
      assert.match(sealed, /^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/);
      assert.ok(!sealed.includes(PLANTED) && !sealed.includes('API_TOKEN'));
      assert.ok(!Buffer.from(sealed.split('.')[3], 'base64').toString('latin1').includes(PLANTED), 'the body is not the plain text in base64');
      assert.deepEqual(await ring.open(sealed), { API_TOKEN: PLANTED, other: 'ação ✓' });
    }));

  test('the same secrets sealed twice give two different texts', () =>
    inFileMode(async () => {
      const ring = new Keyring(place());
      const [a, b] = [await ring.seal({ k: PLANTED }), await ring.seal({ k: PLANTED })];
      assert.notEqual(a, b);
      assert.deepEqual(await ring.open(a), await ring.open(b));
    }));

  test('the key is created once, kept in the file, and a later start opens what an earlier one sealed', () =>
    inFileMode(async () => {
      const file = place();
      const first = new Keyring(file);
      assert.equal(first.kind(), null, 'nothing is known before the key is needed');
      const sealed = await first.seal({ k: PLANTED });
      const stored = JSON.parse(readFileSync(file, 'utf8'));
      assert.equal(stored.v, 1);
      assert.equal(stored.how, 'file');
      assert.equal(Buffer.from(stored.key, 'base64').length, 32);
      assert.equal(first.kind(), 'file');
      const text = readFileSync(file, 'utf8');
      const second = new Keyring(file);
      assert.deepEqual(await second.open(sealed), { k: PLANTED });
      assert.equal(readFileSync(file, 'utf8'), text, 'the key file was not written again');
    }));

  test('a sealed text changed by hand, cut short or made up does not open', () =>
    inFileMode(async () => {
      const ring = new Keyring(place());
      const sealed = await ring.seal({ k: PLANTED });
      const parts = sealed.split('.');
      const body = Buffer.from(parts[3], 'base64');
      body[0] ^= 1;
      assert.equal(await ring.open([parts[0], parts[1], parts[2], body.toString('base64')].join('.')), null, 'one bit of the body');
      assert.equal(await ring.open(parts.slice(0, 3).join('.')), null, 'no body');
      assert.equal(await ring.open(`v2.${parts.slice(1).join('.')}`), null, 'another version');
      for (const junk of ['', 'v1...', 'not sealed', '{"k":"v"}', 'v1.AAAA.AAAA.AAAA']) assert.equal(await ring.open(junk), null, JSON.stringify(junk));
    }));

  test('only strings come out of a sealed text', () =>
    inFileMode(async () => {
      const ring = new Keyring(place());
      assert.deepEqual(await ring.open(await ring.seal({ a: 'x', b: 3, c: null, d: { e: 'f' } })), { a: 'x' });
    }));

  test('the key of another folder does not open it', () =>
    inFileMode(async () => {
      const sealed = await new Keyring(place()).seal({ k: PLANTED });
      const other = new Keyring(place());
      await other.seal({ unrelated: 'x' });
      assert.equal(await other.open(sealed), null);
    }));
});

describe('a key that cannot be used', () => {
  for (const [name, content] of [
    ['is not JSON', 'this is not a key'],
    ['has another shape', '{"v":2,"how":"file","key":"AAAA"}'],
    ['is too short', `{"v":1,"how":"file","key":"${Buffer.alloc(8).toString('base64')}"}`],
  ]) {
    test(`a key file that ${name} locks the vault and is left exactly as it was`, () =>
      inFileMode(async () => {
        const file = place();
        const good = new Keyring(file);
        const sealed = await good.seal({ k: PLANTED });
        writeFileSync(file, content, 'utf8');
        const ring = new Keyring(file);
        assert.equal(await ring.usable(), false);
        await assert.rejects(ring.seal({ k: 'new' }), (e) => e instanceof KeyringLocked);
        assert.equal(await ring.open(sealed), null);
        assert.equal(readFileSync(file, 'utf8'), content, 'a new key would make the old credentials impossible to open for good');
      }));
  }

  test('once the damaged file is taken away, forget() lets a new key start', () =>
    inFileMode(async () => {
      const file = place();
      await new Keyring(file).seal({ k: PLANTED });
      writeFileSync(file, 'broken', 'utf8');
      const ring = new Keyring(file);
      assert.equal(await ring.usable(), false);
      writeFileSync(file + '.old', readFileSync(file));
      rmSync(file);
      ring.forget();
      assert.equal(await ring.usable(), true);
      assert.deepEqual(await ring.open(await ring.seal({ k: 'again' })), { k: 'again' });
      assert.ok(existsSync(file));
    }));

  test('the error of a locked vault carries no path and no key material', () =>
    inFileMode(async () => {
      const file = place();
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, 'broken', 'utf8');
      const err = await new Keyring(file).seal({ k: PLANTED }).catch((e) => e);
      assert.ok(err instanceof KeyringLocked);
      assert.ok(!String(err.message).includes(path.dirname(file)) && !String(err.message).includes(PLANTED));
    }));
});

describe('on Windows', { skip: process.platform === 'win32' ? false : 'the system key wrapping (DPAPI) only exists on Windows' }, () => {
  test('the key in the file is wrapped by the system for this user, and still opens what it sealed', async () => {
    const before = process.env.KODEBOTS_KEYRING;
    delete process.env.KODEBOTS_KEYRING;
    try {
      const file = place();
      const ring = new Keyring(file);
      const sealed = await ring.seal({ k: PLANTED });
      assert.equal(ring.kind(), 'dpapi');
      const stored = JSON.parse(readFileSync(file, 'utf8'));
      assert.equal(stored.how, 'dpapi');
      const blob = Buffer.from(stored.key, 'base64');
      assert.ok(blob.length > 64, 'a wrapped key is much longer than the 32 bytes of the key itself');
      // The wrapped bytes are not the key: used directly they open nothing.
      const direct = path.join(path.dirname(file), 'direct.json');
      writeFileSync(direct, JSON.stringify({ v: 1, how: 'file', key: blob.subarray(0, 32).toString('base64') }), 'utf8');
      assert.equal(await new Keyring(direct).open(sealed), null);
      assert.deepEqual(await new Keyring(file).open(sealed), { k: PLANTED }, 'a later start unwraps it again');
    } finally {
      if (before !== undefined) process.env.KODEBOTS_KEYRING = before;
    }
  });

  test('a wrapped key damaged on disk locks the vault instead of starting a new one', async () => {
    const before = process.env.KODEBOTS_KEYRING;
    delete process.env.KODEBOTS_KEYRING;
    try {
      const file = place();
      await new Keyring(file).seal({ k: PLANTED });
      const stored = JSON.parse(readFileSync(file, 'utf8'));
      const blob = Buffer.from(stored.key, 'base64');
      blob[blob.length - 5] ^= 0xff;
      const damaged = JSON.stringify({ ...stored, key: blob.toString('base64') });
      writeFileSync(file, damaged, 'utf8');
      const ring = new Keyring(file);
      assert.equal(await ring.usable(), false);
      assert.equal(readFileSync(file, 'utf8'), damaged);
    } finally {
      if (before !== undefined) process.env.KODEBOTS_KEYRING = before;
    }
  });
});
