// A task from the phone that waits for the owner, across a restart of KodeBots: the yes a window
// took is written on the task, in config/phone-tasks.json, so the run that carries it out after
// the app starts again still takes the task to its end on the phone.
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';
import { boot, skipStarterSkills } from '../helpers/api/harness.mjs';

let app;
let again;
before(async () => {
  app = await boot({ prepare: skipStarterSkills });
  // Nothing below may run if the CLI the API found is not the fake.
  await app.assertFakeClaude();
});
/** Closes the first start and keeps its data folder, which the second start opens: the harness would remove it when asked to clean up. */
async function closeKeeping() {
  const clean = process.env.KB_TEST_CLEAN;
  delete process.env.KB_TEST_CLEAN;
  await app.close();
  if (clean !== undefined) process.env.KB_TEST_CLEAN = clean;
}
after(async () => {
  if (!again) return app.close();
  await again.close();
  if (process.env.KB_TEST_CLEAN === '1') rmSync(app.base, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
});

const json = { 'Content-Type': 'application/json' };
const one = async (url, id) => (await fetch(`${url}/tasks/${id}`)).json();
const line = () => JSON.parse(readFileSync(path.join(app.home, 'config', 'phone-tasks.json'), 'utf8'));
/** A call to the app that started again, with the Origin the window sends. */
async function call(method, route, body) {
  const res = await fetch(`${again.url}/api/${route}`, { method, headers: { Origin: again.url, ...json }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  try {
    return { status: res.status, json: JSON.parse(text), text };
  } catch {
    return { status: res.status, json: undefined, text };
  }
}

describe('the yes a window took, and then KodeBots was closed', () => {
  test('after the app starts again the run that carries the yes out takes the phone task to the end, once', async () => {
    await app.call('PUT', 'settings', { phone: true, recall: false });
    assert.equal((await app.call('PUT', 'phone-tasks', { on: true })).status, 200);
    const url = (await app.call('GET', 'phone')).json.url;
    app.fake.script([
      { match: 'Access released', text: 'Done after the access.' },
      { match: 'opening hours', text: 'I could not search the web.', denials: [{ tool_name: 'WebSearch' }] },
    ]);
    /** Asked on the phone, run by a window, refused the search, and the request raised at the computer. */
    const stopped = async (bot) => {
      const { id } = await (await fetch(`${url}/tasks`, { method: 'POST', headers: json, body: JSON.stringify({ bot, task: `Find the opening hours for ${bot}` }) })).json();
      const got = (await app.call('POST', `phone-tasks/${id}/claim`, {})).json;
      const run = await app.run({ bot, task: got.task.task, phoneTask: id });
      const req = (await app.call('POST', 'requests', { kind: 'access', bot, what: 'WebSearch', label: 'Search the web', title: 'Allow "Search the web"?', detail: '', session: run.sessionId })).json;
      return { id, session: run.sessionId, req };
    };
    // Two tasks stop for the same reason. The owner says yes to both; the window takes the first answer and
    // KodeBots is closed before it starts the run. The second answer is still kept, untaken.
    const a = await stopped('tinta');
    const b = await stopped('lupa');
    for (const t of [a, b]) assert.equal((await app.call('POST', `requests/${t.req.id}`, { yes: true })).status, 200);
    assert.equal((await app.call('DELETE', `requests/${a.req.id}`)).json.taken, true);
    assert.deepEqual([(await one(url, a.id)).needs, (await one(url, b.id)).needs], ['answered', 'answered']);
    assert.ok(line().find((p) => p.id === a.id).yes > Date.now(), 'the yes that was taken is on disk');
    await closeKeeping();

    // The same data folder, a new start: nothing of the first one is in memory.
    again = await startApp({ home: app.home });
    const url2 = (await call('GET', 'phone')).json.url;
    assert.equal(url2, url, 'the phone keeps its address');
    const kept = await one(url2, a.id);
    assert.deepEqual([kept.state, kept.needs, kept.result], ['needs', 'answered', 'I could not search the web.'], 'a task that waits for the owner is not ended by the restart');
    assert.deepEqual((await call('GET', 'requests')).json.map((r) => [r.id, r.answer]), [[b.req.id, 'yes']]);

    // The window that had taken the yes is still there (or opens again with its line of work) and carries it out.
    const text = 'Access released to "Search the web". Go on from where you stopped.';
    assert.equal((await call('POST', 'run', { bot: 'tinta', task: text, session: a.session, answered: true })).status, 200);
    const end = await one(url2, a.id);
    assert.deepEqual([end.state, end.needs, end.result], ['done', '', 'Done after the access.']);
    assert.equal(line().find((p) => p.id === a.id).yes, 0, 'the yes was used');

    // The answer that was kept untaken is carried out as always.
    assert.equal((await call('DELETE', `requests/${b.req.id}`)).json.taken, true);
    assert.equal((await call('POST', 'run', { bot: 'lupa', task: text, session: b.session, answered: true })).status, 200);
    assert.deepEqual([(await one(url2, b.id)).state, (await one(url2, b.id)).result], ['done', 'Done after the access.']);
    assert.deepEqual((await call('GET', 'requests')).json, [], 'nothing is left for the owner to answer');

    // A later run in that conversation that says it carries a yes out is the computer's own: the phone keeps its answer.
    app.fake.script([{ match: 'Access released', text: 'Something else, later.' }]);
    await call('POST', 'run', { bot: 'tinta', task: text, session: a.session, answered: true });
    assert.equal((await one(url2, a.id)).result, 'Done after the access.');
  });
});
