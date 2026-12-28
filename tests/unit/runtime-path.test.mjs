// server/safe.ts runtimeLast: where a bot's terminal finds `node` on a computer that only has
// the Node.js that came inside KodeBots. It goes last, so a Node.js the owner installed still wins.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';

let app;
let runtimeLast;
before(async () => {
  app = await startApp();
  ({ runtimeLast } = await app.load('/server/safe.ts'));
});
after(() => app.close());

describe('on Windows', () => {
  const dir = 'C:\\Users\\Dona Maria\\AppData\\Local\\Programs\\KodeBots\\runtime';

  test('the folder goes to the end, under the name the variable already has', () => {
    const out = runtimeLast({ Path: 'C:\\Windows\\System32;C:\\Tools', OTHER: 'x' }, dir, 'win32');
    assert.deepEqual(out, { Path: `C:\\Windows\\System32;C:\\Tools;${dir}`, OTHER: 'x' });
  });

  test('a folder that is already there is not added again, whatever the case or the last slash', () => {
    const env = { PATH: `c:\\users\\dona maria\\appdata\\local\\programs\\kodebots\\RUNTIME\\;C:\\Windows` };
    assert.equal(runtimeLast(env, dir, 'win32'), env);
  });

  test('two spellings of the variable become one', () => {
    const out = runtimeLast({ Path: 'C:\\A', PATH: 'C:\\B' }, dir, 'win32');
    assert.deepEqual(Object.keys(out), ['Path']);
    assert.equal(out.Path, `C:\\A;${dir}`);
  });

  test('with no variable at all, the folder is the whole list', () => {
    assert.deepEqual(runtimeLast({}, dir, 'win32'), { Path: dir });
  });

  test('a folder with the separator in its name is left out instead of breaking the list', () => {
    const env = { Path: 'C:\\A' };
    assert.equal(runtimeLast(env, 'C:\\odd;name', 'win32'), env);
  });
});

describe('on macOS and Linux', () => {
  const dir = '/Applications/KodeBots.app/Contents/Resources/app/runtime';

  test('the folder goes to the end and the owner\'s own node stays first', () => {
    const out = runtimeLast({ PATH: '/usr/local/bin:/usr/bin', Path: 'not the search path here' }, dir, 'darwin');
    assert.deepEqual(out, { PATH: `/usr/local/bin:/usr/bin:${dir}`, Path: 'not the search path here' });
  });

  test('the case of a folder counts', () => {
    const out = runtimeLast({ PATH: dir.toUpperCase() }, dir, 'linux');
    assert.equal(out.PATH, `${dir.toUpperCase()}:${dir}`);
  });

  test('a folder with a colon in its name is left out', () => {
    const env = { PATH: '/usr/bin' };
    assert.equal(runtimeLast(env, '/odd:name', 'linux'), env);
  });
});

test('the given environment is never changed in place', () => {
  const env = { PATH: '/usr/bin' };
  runtimeLast(env, '/opt/kodebots/runtime', 'linux');
  assert.deepEqual(env, { PATH: '/usr/bin' });
});

test('an empty folder changes nothing', () => {
  const env = { PATH: '/usr/bin' };
  assert.equal(runtimeLast(env, '', 'linux'), env);
});
