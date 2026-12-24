// Search by meaning when nothing answers at the Ollama address: everything keeps working by
// words, and asking to prepare says what is missing instead of hanging or starting programs.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skipStarterSkills } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot({ prepare: skipStarterSkills });
  await app.call('POST', 'notes', { title: 'Reembolso', text: '# Reembolso\n\nDevolvemos em sete dias.' });
});
after(() => app.close());

describe('without Ollama', () => {
  test('the status says it is not running and not ready', async () => {
    const m = (await app.call('GET', 'meaning')).json;
    assert.deepEqual([m.local, m.running, m.ready, m.indexed], [true, false, false, 0]);
    assert.ok(m.pieces >= 1);
  });

  test('the search and the memory of a task work by words', async () => {
    const hits = (await app.call('GET', 'recall?q=reembolso')).json;
    assert.deepEqual([hits[0].title, hits[0].by], ['Reembolso', 'words']);
  });

  test('preparing answers quickly with what to do, and writes no index', async () => {
    const started = Date.now();
    const res = await fetch(`${app.url}/api/meaning`, { method: 'POST', headers: { Origin: app.url, 'Content-Type': 'application/json' }, body: '{}' });
    const events = (await res.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l));
    assert.equal(res.status, 200);
    assert.deepEqual([events.at(-1).step, events.at(-1).ok], ['done', false]);
    assert.match(events.at(-1).error, /Ollama/);
    assert.ok(Date.now() - started < 6000, 'with the address set by hand the app does not try to start a program and wait for it');
    assert.equal(app.has('config', 'vectors.json'), false);
  });

  test('preparing needs the browser that opened the app, like every other change', async () => {
    const res = await fetch(`${app.url}/api/meaning`, { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(res.status, 403);
  });
});
