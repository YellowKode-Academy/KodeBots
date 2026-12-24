// What the API does with requests no screen of the app would send: another site, a broken
// body, a huge body, the wrong method, the wrong types, two writes at the same moment.
// The rule everywhere: a clear 4xx in JSON, the server keeps working, and no error text
// carries a stack trace or a path of the owner's computer.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import { assertCleanError, assertClientError, boot, skipStarterSkills, until } from '../helpers/api/harness.mjs';

let app;
let host;
let project;
before(async () => {
  app = await boot({ prepare: skipStarterSkills });
  // Nothing below may run if the CLI the API found is not the fake.
  await app.assertFakeClaude();
  host = new URL(app.url).host;
  project = (await app.call('POST', 'projects', { name: 'Robust', proposal: '# Robust' })).json;
});
after(() => app.close());

const JSON_TYPE = { 'Content-Type': 'application/json' };
/** Every route that takes a body, with something valid enough to reach the body parser. */
const writes = () => [
  ['PUT', 'settings'],
  ['PUT', 'note'],
  ['POST', 'notes'],
  ['POST', 'bots'],
  ['PUT', 'bots/lupa'],
  ['POST', 'mcps'],
  ['POST', 'projects'],
  ['PUT', `projects/${project.id}`],
  ['POST', `projects/${project.id}/tasks`],
  ['POST', 'open'],
  ['POST', 'company'],
  ['POST', 'draft'],
  ['POST', 'run'],
];
const alive = async () => assert.equal((await app.call('GET', 'state')).status, 200, 'the server still answers');

describe('who may call the API', () => {
  const get = (headers) => app.raw({ route: 'state', headers });
  const post = (headers) => app.raw({ method: 'POST', route: 'notes', headers: { ...JSON_TYPE, ...headers }, body: JSON.stringify({ title: 'Origin probe' }) });

  test('the page of the app itself reads and writes', async () => {
    assert.equal((await get({ Host: host })).status, 200);
    assert.equal((await get({ Host: host, Origin: app.url })).status, 200);
    assert.equal((await post({ Host: host, Origin: app.url })).status, 200);
  });

  test('a request that names another host is refused (DNS rebinding)', async () => {
    for (const h of ['evil.example', `evil.example:${new URL(app.url).port}`, '127.0.0.1.evil.example', 'localhost.evil.example', '192.168.0.10:5179', 'localhost@evil.example']) {
      const res = await get({ Host: h });
      assert.equal(res.status, 403, `Host "${h}"`);
      assertCleanError(res, app.home, `Host ${h}`);
      assert.ok(!res.text.includes('"bots"'), 'no data in the refusal');
    }
  });

  test('another site is refused, for reading and for writing', async () => {
    for (const origin of ['https://evil.example', 'http://evil.example:5179', 'null', 'not a url', 'file://', `http://${host}.evil.example`]) {
      assert.equal((await get({ Host: host, Origin: origin })).status, 403, `GET with Origin "${origin}"`);
      assert.equal((await post({ Host: host, Origin: origin })).status, 403, `POST with Origin "${origin}"`);
    }
    assert.ok(!(await app.call('GET', 'notes')).text.includes('Origin probe 2'));
  });

  test('a write without Origin is refused; a read without Origin (the address bar) is allowed', async () => {
    assert.equal((await post({ Host: host })).status, 403);
    for (const method of ['PUT', 'DELETE', 'PATCH']) assert.equal((await app.raw({ method, route: 'bots/lupa', headers: { Host: host } })).status, 403, method);
    assert.equal((await get({ Host: host })).status, 200);
    assert.ok((await app.state()).bots.some((b) => b.id === 'lupa'), 'nothing was deleted');
  });

  test('a page served from another port of this computer is another site', async () => {
    const other = `http://127.0.0.1:${Number(new URL(app.url).port) + 1}`;
    assert.equal((await post({ Host: host, Origin: other })).status, 403);
    assert.equal((await get({ Host: host, Origin: other })).status, 403);
    assert.equal((await post({ Host: host, Origin: `http://localhost:${new URL(app.url).port}` })).status, 403, 'the same port under another name is not the same origin either');
  });

  test('what the browser says about where a request comes from is believed', async () => {
    for (const site of ['cross-site', 'same-site']) {
      assert.equal((await get({ Host: host, 'Sec-Fetch-Site': site })).status, 403, `GET from ${site}`);
      assert.equal((await post({ Host: host, Origin: app.url, 'Sec-Fetch-Site': site })).status, 403, `POST from ${site}`);
    }
    assert.equal((await get({ Host: host, 'Sec-Fetch-Site': 'same-origin' })).status, 200);
    assert.equal((await get({ Host: host, 'Sec-Fetch-Site': 'none' })).status, 200, 'typed in the address bar');
  });

  test('a refused request starts nothing', async () => {
    app.fake.reset();
    const res = await app.raw({ method: 'POST', route: 'run', headers: { Host: host, Origin: 'https://evil.example', ...JSON_TYPE }, body: JSON.stringify({ bot: 'lupa', task: 'From another site' }) });
    assert.equal(res.status, 403);
    assert.equal(app.fake.calls().length, 0);
    assert.deepEqual((await app.state()).busy, []);
  });

  test('the answers are never cached and say what they are', async () => {
    const res = await app.call('GET', 'state');
    assert.match(res.headers.get('content-type'), /^application\/json/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('access-control-allow-origin'), null, 'no cross-origin permission is ever given');
  });
});

describe('bodies that are not what the route expects', () => {
  /** One request on a connection of its own: a refused upload must not leave a shared connection half read. */
  const once = (method, route, body) =>
    new Promise((resolve) => {
      const u = new URL(app.url);
      const req = http.request({ host: u.hostname, port: u.port, method, path: `/api/${route}`, agent: false, headers: { Origin: app.url, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, (res) => {
        let text = '';
        res.on('data', (d) => (text += d));
        res.on('error', () => resolve({ closed: true }));
        res.on('end', () => {
          let json;
          try {
            json = JSON.parse(text);
          } catch {
            json = undefined;
          }
          app.seen.push({ label: `${method} ${route} (big)`, text });
          resolve({ status: res.statusCode, text, json });
        });
      });
      req.setTimeout(15_000, () => req.destroy());
      req.on('error', () => resolve({ closed: true }));
      req.end(body);
    });

  test('a body that is not JSON is refused with 4xx on every route that takes one', async () => {
    const bad = [];
    for (const [method, route] of writes()) {
      for (const rawBody of ['{"name": "half', 'name=x&role=y', '<xml/>', '{]', "{'single': 'quotes'}"]) {
        const res = await app.call(method, route, undefined, { rawBody });
        if (!(res.status >= 400 && res.status < 500)) bad.push(`${method} ${route} ${rawBody.slice(0, 12)} -> ${res.status} ${res.text.slice(0, 80)}`);
        else assertCleanError(res, app.home, `${method} ${route}`);
      }
    }
    assert.deepEqual(bad, []);
    await alive();
  });

  test('a body above 1 MB is refused with 4xx and nothing of it is kept', async () => {
    const bad = [];
    const body = JSON.stringify({ path: 'Huge.md', name: 'Huge', bot: 'lupa', task: 'HUGE', company: 'c', text: 'A'.repeat(1_200_000) });
    for (const [method, route] of [['PUT', 'note'], ['POST', 'bots'], ['PUT', 'settings'], ['POST', 'run']]) {
      const res = await once(method, route, body);
      // Closing the connection while the body is still arriving is a refusal too.
      if (res.closed) continue;
      if (!(res.status >= 400 && res.status < 500)) bad.push(`${method} ${route} -> ${res.status} ${res.text.slice(0, 80)}`);
      else assertCleanError(res, app.home, `${method} ${route}`);
    }
    await alive();
    assert.deepEqual(bad, []);
    await alive();
    assert.equal((await app.call('GET', `note?path=${encodeURIComponent('Huge.md')}`)).status, 404);
    assert.ok(!(await app.state()).bots.some((b) => b.name === 'Huge'));
    assert.deepEqual((await app.state()).busy, []);
  });

  test('a body just under the limit is accepted', async () => {
    const res = await app.call('PUT', 'note', { path: 'Big.md', text: 'B'.repeat(900_000) });
    assert.equal(res.status, 200);
    assert.equal((await app.call('GET', `note?path=${encodeURIComponent('Big.md')}`)).json.text.length, 900_000);
    await app.call('DELETE', `note?path=${encodeURIComponent('Big.md')}`);
  });

  test('a body that is JSON but not an object never breaks a route', async () => {
    const bad = [];
    for (const [method, route] of writes()) {
      for (const rawBody of ['null', '[]', '[1,2,3]', '"text"', '42', 'true', '{}']) {
        const res = await app.call(method, route, undefined, { rawBody });
        if (res.status >= 500 || !res.json) bad.push(`${method} ${route} ${rawBody} -> ${res.status} ${res.text.slice(0, 80)}`);
        else if (res.status >= 400) assertCleanError(res, app.home, `${method} ${route} ${rawBody}`);
      }
    }
    assert.deepEqual(bad, []);
    await alive();
  });

  test('no body at all never breaks a route', async () => {
    const bad = [];
    for (const [method, route] of [...writes(), ['POST', 'mcps/nope/login'], ['POST', 'mcps/nope/tools'], ['DELETE', 'mcps/nope'], ['DELETE', 'bots/nope'], ['DELETE', 'projects/nope'], ['DELETE', 'sessions/nope'], ['DELETE', 'note']]) {
      const res = await app.call(method, route);
      if (res.status >= 500 || !res.json) bad.push(`${method} ${route} -> ${res.status} ${res.text.slice(0, 80)}`);
      else if (res.status >= 400) assertCleanError(res, app.home, `${method} ${route}`);
    }
    assert.deepEqual(bad, []);
  });

  test('a form or plain-text body is never taken as a command', async () => {
    const before = (await app.state()).bots.length;
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
      const res = await app.call('POST', 'bots', undefined, { rawBody: JSON.stringify({ name: 'Form Bot' }), headers: { 'Content-Type': type } });
      assert.equal(res.status, 415, `${type} -> ${res.status}`);
      assertCleanError(res, app.home, type);
    }
    assert.equal((await app.state()).bots.length, before);
  });

  test('fields of the wrong type in a task never start Claude Code', async () => {
    app.fake.reset();
    for (const body of [{ bot: 'lupa' }, { bot: 'lupa', task: null }, { bot: 'lupa', task: '' }, { bot: 'lupa', task: '   ' }, { bot: null, task: 'x' }, { bot: { id: 'lupa' }, task: 'x' }, { bot: '../lupa', task: 'x' }, { bot: 'LUPA', task: 'x' }, { bot: 'lupa\u0000', task: 'x' }, { task: 'x' }]) {
      const r = await app.run(body);
      assert.ok(r.status >= 400 && r.status < 500, `${JSON.stringify(body)} -> ${r.status}`);
      assertCleanError(r, app.home, JSON.stringify(body));
    }
    assert.equal(app.fake.calls().length, 0);
    assert.deepEqual((await app.state()).busy, []);
  });

  test('odd extras in a task (session, project, task id of the wrong type) do not break the run', async () => {
    app.fake.script([]);
    for (const extra of [{ session: 5 }, { session: '../../settings' }, { session: ['x'] }, { project: '../..', taskId: '../x' }, { project: {}, taskId: [] }, { project: project.id, taskId: 'does-not-exist' }]) {
      const r = await app.run({ bot: 'lupa', task: 'Extras', ...extra });
      assert.equal(r.status, 200, JSON.stringify(extra));
      assert.equal(r.done?.ok, true, JSON.stringify(extra));
    }
    assert.deepEqual((await app.call('GET', `projects/${project.id}/tasks`)).json, [], 'no task appears from a made-up id');
  });
});

describe('routes and methods that do not exist', () => {
  test('an unknown route answers 404 in JSON', async () => {
    for (const route of ['nope', 'state/extra/more/parts', 'bots', 'projects', 'settings', 'mcps', 'run', 'draft', 'bots/lupa/secrets', 'projects/x/tasks/y/z', '..%2f..%2fpackage.json', '%00', 'state%00.json', 'STATE']) {
      const res = await app.call('GET', route);
      assert.equal(res.status, 404, `GET ${route} -> ${res.status}`);
      assertCleanError(res, app.home, `GET ${route}`);
    }
  });

  test('a known route with the wrong method changes nothing', async () => {
    const before = await app.state();
    for (const [method, route] of [['POST', 'state'], ['DELETE', 'state'], ['PUT', 'state'], ['PATCH', 'settings'], ['DELETE', 'settings'], ['PUT', 'bots'], ['DELETE', 'bots'], ['PATCH', 'bots/lupa'], ['DELETE', 'notes'], ['PUT', 'run'], ['DELETE', 'run'], ['PUT', 'usage'], ['DELETE', 'usage'], ['DELETE', 'diary'], ['POST', 'sessions'], ['DELETE', 'sessions'], ['OPTIONS', 'state'], ['PUT', 'mcps/x/login']]) {
      const res = await app.call(method, route, method === 'OPTIONS' ? undefined : {});
      assert.ok(res.status >= 400 && res.status < 500, `${method} ${route} -> ${res.status}`);
      if (res.text) assertCleanError(res, app.home, `${method} ${route}`);
    }
    const after = await app.state();
    assert.deepEqual(after.bots, before.bots);
    assert.deepEqual(after.settings, before.settings);
  });

  test('very long addresses and broken escapes are answered, not crashed on', async () => {
    for (const route of [`note?path=${'a'.repeat(6000)}`, `bots/${'b'.repeat(6000)}`, 'note?path=%E0%A4%A', 'bots/%E0%A4%A', 'note?path=%', `recall?q=${'q'.repeat(6000)}`, 'sessions/%ZZ', `projects/${'p'.repeat(300)}/file?path=${'x/'.repeat(1500)}`]) {
      const res = await app.call('GET', route);
      assert.ok(res.status < 500, `GET ${route.slice(0, 30)} -> ${res.status} ${res.text.slice(0, 100)}`);
      if (res.status >= 400) assertCleanError(res, app.home, route.slice(0, 30));
    }
    await alive();
  });
});

describe('two writes at the same moment', () => {
  test('two bots created with the same name at the same moment are two bots', async () => {
    const made = await Promise.all(Array.from({ length: 5 }, (_, i) => app.call('POST', 'bots', { name: 'Twin', role: `Copy ${i + 1}` })));
    assert.ok(made.every((r) => r.status === 200));
    const ids = made.map((r) => r.json.id);
    assert.equal(new Set(ids).size, 5, `each request must get its own bot, got ids ${ids.join(', ')}`);
    const roles = (await app.state()).bots.filter((b) => b.name === 'Twin').map((b) => b.role).sort();
    assert.deepEqual(roles, ['Copy 1', 'Copy 2', 'Copy 3', 'Copy 4', 'Copy 5'], 'no bot was written over another');
  });

  test('two projects created with the same name at the same moment are two projects', async () => {
    const made = await Promise.all(Array.from({ length: 5 }, (_, i) => app.call('POST', 'projects', { name: 'Twin project', proposal: `# Twin ${i + 1}` })));
    assert.ok(made.every((r) => r.status === 200));
    const ids = made.map((r) => r.json.id);
    assert.equal(new Set(ids).size, 5, `each request must get its own project, got ids ${ids.join(', ')}`);
  });

  test('tasks added to the board at the same moment are all kept', async () => {
    const p = (await app.call('POST', 'projects', { name: 'Parallel board', proposal: '# P' })).json;
    const made = await Promise.all(Array.from({ length: 10 }, (_, i) => app.call('POST', `projects/${p.id}/tasks`, { title: `Task ${i + 1}`, bot: 'lupa' })));
    assert.ok(made.every((r) => r.status === 200));
    const titles = (await app.call('GET', `projects/${p.id}/tasks`)).json.map((t) => t.title).sort();
    assert.deepEqual(titles, Array.from({ length: 10 }, (_, i) => `Task ${i + 1}`).sort(), 'a task was lost');
  });

  test('settings saved at the same moment leave a file that still reads', async () => {
    const res = await Promise.all(Array.from({ length: 12 }, (_, i) => app.call('PUT', 'settings', { dailyBudget: 10_000 + i, company: `Company text ${i} ${'c'.repeat(3000)}` })));
    assert.ok(res.every((r) => r.status === 200));
    const s = app.readJson('settings.json');
    assert.ok(s.dailyBudget >= 10_000 && s.dailyBudget < 10_012);
    assert.match((await app.state()).company, /^Company text \d+ c+$/, 'the company text is one of the texts sent, whole');
    await app.call('PUT', 'settings', { dailyBudget: 2_000_000 });
  });

  test('two different settings saved at the same moment are both kept', async () => {
    await app.call('PUT', 'settings', { taskCap: 0, effort: '' });
    await Promise.all([app.call('PUT', 'settings', { taskCap: 7 }), app.call('PUT', 'settings', { effort: 'high' })]);
    const s = (await app.state()).settings;
    assert.deepEqual({ taskCap: s.taskCap, effort: s.effort }, { taskCap: 7, effort: 'high' }, 'one change erased the other');
  });
});

describe('changing things while a bot works', () => {
  test('a bot that is working cannot be excluded from under its task', async () => {
    const bot = (await app.call('POST', 'bots', { name: 'Worker', role: 'Busy' })).json;
    app.fake.script([{ match: 'LONG-JOB', delayMs: 1500, text: 'Finished the long job.' }]);
    const running = app.run({ bot: bot.id, task: 'LONG-JOB' });
    await until(async () => (await app.state()).busy.includes(bot.id), 20000, 'the bot to start');
    await until(() => app.fake.calls().some((c) => c.stdin.includes('LONG-JOB')), 20000, 'the CLI to start');
    const res = await app.call('DELETE', `bots/${bot.id}`);
    const r = await running;
    assert.ok(res.status < 500, `excluding a busy bot answered ${res.status}: ${res.text.slice(0, 200)}`);
    if (res.status >= 400) {
      assertCleanError(res, app.home, 'delete while busy');
      assert.ok((await app.state()).bots.some((b) => b.id === bot.id), 'a refused exclusion keeps the bot');
      assert.equal(r.done?.ok, true);
    }
    assert.deepEqual((await app.state()).busy, []);
    await alive();
  });

  test('the settings can be saved while a bot works, and the run ends well', async () => {
    app.fake.script([{ match: 'LONG-JOB', delayMs: 800, text: 'Finished.' }]);
    const running = app.run({ bot: 'tinta', task: 'LONG-JOB' });
    await until(async () => (await app.state()).busy.includes('tinta'), 20000, 'the bot to start');
    assert.equal((await app.call('PUT', 'settings', { taskCap: 3 })).status, 200);
    assert.equal((await app.call('PUT', 'bots/tinta', { ...(await app.call('GET', 'bots/tinta')).json, role: 'Changed while busy' })).status, 200);
    assert.equal((await running).done.ok, true);
    await app.call('PUT', 'settings', { taskCap: 0 });
  });
});

describe('after everything above', () => {
  test('no answer of this file carried a stack trace or an internal module path', () => {
    const dirty = app.seen.filter((s) => /\n\s+at .+\(.+:\d+:\d+\)|node:internal|node_modules|\.ts:\d+:\d+/.test(s.text)).map((s) => `${s.label}: ${s.text.slice(0, 120)}`);
    assert.deepEqual(dirty, []);
  });

  test('no error text carried the path of the data folder', () => {
    const needles = [app.home, app.home.replaceAll('\\', '\\\\'), app.home.replaceAll('\\', '/')].map((p) => p.toLowerCase());
    const dirty = app.seen
      .filter((s) => /^\s*\{\s*"error"/.test(s.text) && needles.some((p) => s.text.toLowerCase().includes(p)))
      .map((s) => `${s.label}: ${s.text.slice(0, 160)}`);
    assert.deepEqual(dirty, []);
  });

  test('the server is alive and the starter bots are intact', async () => {
    const s = await app.state();
    for (const id of ['lupa', 'tinta', 'byte', 'maestro']) assert.ok(s.bots.some((b) => b.id === id), id);
    assert.deepEqual(s.busy, []);
  });
});
