// A job ends even when the window is minimised in the middle of a scene.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { ROOT, startApp } from '../helpers/app.mjs';

let app;
let played;
before(async () => {
  app = await startApp();
  ({ played } = await app.load('/src/hidden.ts'));
});
after(() => app?.close());

const never = new Promise(() => {});
function fakePage(hidden = false) {
  const page = new EventTarget();
  page.hidden = hidden;
  page.listening = 0;
  const { addEventListener, removeEventListener } = EventTarget.prototype;
  page.addEventListener = (...a) => (page.listening++, addEventListener.apply(page, a));
  page.removeEventListener = (...a) => (page.listening--, removeEventListener.apply(page, a));
  page.turn = (v) => ((page.hidden = v), page.dispatchEvent(new Event('visibilitychange')));
  return page;
}
const state = async (p) => Promise.race([p.then(() => 'ended'), new Promise((r) => setTimeout(() => r('waiting'), 20))]);

describe('waiting for a scene', () => {
  test('with the window hidden from the start, nothing is waited for', async () => {
    assert.equal(await state(played(never, fakePage(true))), 'ended');
  });
  test('hidden in the middle of the scene, the wait ends there', async () => {
    const page = fakePage();
    const wait = played(never, page);
    assert.equal(await state(wait), 'waiting');
    page.turn(false);
    assert.equal(await state(wait), 'waiting');
    page.turn(true);
    assert.equal(await state(wait), 'ended');
    assert.equal(page.listening, 0, 'nothing is left listening');
  });
  test('with the window in sight, the scene is waited for, even one that fails', async () => {
    for (const scene of [Promise.resolve(), Promise.reject(new Error('x'))]) {
      const page = fakePage();
      assert.equal(await state(played(scene, page)), 'ended');
      assert.equal(page.listening, 0);
    }
  });
  test('the end of a run goes through it: no other wait for the walks', () => {
    const main = readFileSync(path.join(ROOT, 'src', 'main.ts'), 'utf8');
    assert.match(main, /await played\(walks\);/);
    assert.doesNotMatch(main, /await walks;/);
  });
});
