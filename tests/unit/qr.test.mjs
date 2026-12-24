// shared/qr.ts: the QR code of the address the owner opens on the phone. A code that looks right
// and does not scan is worse than no code, so the fixed parts of the drawing are checked square by
// square, and the whole drawing of two known texts is pinned to the ones a real reader decoded.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';

let app;
let qr;
before(async () => {
  app = await startApp();
  ({ qr } = await app.load('/shared/qr.ts'));
});
after(() => app.close());

const rowsOf = (m) => m.map((row) => row.map((d) => (d ? '1' : '0')).join(''));
const mark = (m) => createHash('sha1').update(rowsOf(m).join('\n')).digest('hex');
const FINDER = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];

const PINNED = { short: '45309b9a9bfedd59f318a3acbbc59c81d7991d11', address: '7c664ef2d12ff8923dcab4d2bff9a065b142fd5a' };

describe('size', () => {
  test('the drawing is square and grows with the text, from 21 to 41 squares a side', () => {
    const sides = [1, 17, 18, 32, 33, 53, 54, 78, 79, 106, 107, 134].map((n) => [n, qr('a'.repeat(n))?.length]);
    assert.deepEqual(sides, [[1, 21], [17, 21], [18, 25], [32, 25], [33, 29], [53, 29], [54, 33], [78, 33], [79, 37], [106, 37], [107, 41], [134, 41]]);
    for (const n of [1, 60, 134]) {
      const m = qr('a'.repeat(n));
      assert.ok(m.every((row) => row.length === m.length && row.every((d) => typeof d === 'boolean')));
    }
  });

  test('a text that does not fit gives no drawing, and the length counts bytes, not letters', () => {
    assert.equal(qr('a'.repeat(135)), null);
    assert.equal(qr('ã'.repeat(67))?.length, 41, '67 letters of two bytes are 134 bytes');
    assert.equal(qr('ã'.repeat(68)), null);
    assert.equal(qr('')?.length, 21);
  });
});

describe('the fixed parts every reader looks for', () => {
  for (const text of ['http://192.168.0.12:5180/p/0123456789abcdef0123456789abcdef', 'x', 'ação ✓ 🙂', 'a'.repeat(134)]) {
    test(`corner marks, quiet border of the marks, timing lines and dark square: ${JSON.stringify(text.slice(0, 30))}`, () => {
      const m = qr(text);
      const n = m.length;
      const at = (y, x) => (m[y][x] ? '1' : '0');
      const block = (y0, x0) => FINDER.map((_, y) => FINDER[y].split('').map((__, x) => at(y0 + y, x0 + x)).join(''));
      assert.deepEqual(block(0, 0), FINDER, 'top left');
      assert.deepEqual(block(0, n - 7), FINDER, 'top right');
      assert.deepEqual(block(n - 7, 0), FINDER, 'bottom left');
      // The light line that separates each mark from the data.
      for (let i = 0; i < 8; i++) {
        assert.equal(at(7, i), '0');
        assert.equal(at(i, 7), '0');
        assert.equal(at(7, n - 1 - i), '0');
        assert.equal(at(i, n - 8), '0');
        assert.equal(at(n - 8, i), '0');
        assert.equal(at(n - 1 - i, 7), '0');
      }
      for (let i = 8; i < n - 8; i++) {
        assert.equal(at(6, i), i % 2 === 0 ? '1' : '0', `timing row at ${i}`);
        assert.equal(at(i, 6), i % 2 === 0 ? '1' : '0', `timing column at ${i}`);
      }
      assert.equal(at(n - 8, 8), '1', 'the square that is always dark');
    });
  }

  test('the two copies of the format bits agree, and say error level L', () => {
    for (const text of ['x', 'http://10.0.0.7:5180/p/ffffffffffffffffffffffffffffffff', 'a'.repeat(100)]) {
      const m = qr(text);
      const n = m.length;
      const bit = (y, x) => (m[y][x] ? 1 : 0);
      // First copy: around the top-left mark. Second copy: split between the other two marks.
      const first = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]].map(([y, x]) => bit(y, x));
      const second = [[n - 1, 8], [n - 2, 8], [n - 3, 8], [n - 4, 8], [n - 5, 8], [n - 6, 8], [n - 7, 8], [8, n - 8], [8, n - 7], [8, n - 6], [8, n - 5], [8, n - 4], [8, n - 3], [8, n - 2], [8, n - 1]].map(([y, x]) => bit(y, x));
      assert.deepEqual(first, second, text.slice(0, 20));
      // The format bits are masked with 101010000010010; level L is 01 in the first two.
      const MASK = [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0];
      const plain = first.map((b, i) => b ^ MASK[i]);
      assert.deepEqual(plain.slice(0, 2), [0, 1], 'error level L');
    }
  });
});

describe('the whole drawing', () => {
  test('the same text always gives the same drawing, and another text another one', () => {
    const a = 'http://192.168.0.12:5180/p/0123456789abcdef0123456789abcdef';
    assert.deepEqual(rowsOf(qr(a)), rowsOf(qr(a)));
    assert.notEqual(mark(qr(a)), mark(qr(a.replace('0123', '0124'))));
  });

  test('two drawings a real reader decoded are still drawn the same way', () => {
    // Recorded after jsQR read each drawing back to the exact text. A change here means the code changed:
    // decode the new drawing with a reader before recording a new mark.
    assert.equal(mark(qr('KodeBots')), PINNED.short);
    assert.equal(mark(qr('http://192.168.0.12:5180/p/0123456789abcdef0123456789abcdef')), PINNED.address);
  });
});
