// Sending tasks from the phone is the biggest thing the second door does, so this file attacks
// it: without the secret, with the switch off, from another site, with bodies that are not what
// is expected, by flooding, with markup in the task and in the answer, with a credential in the
// answer, by trying to reach the rest of KodeBots through the door, and by answering on the phone
// what a task from the phone itself asked for.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import vm from 'node:vm';
import { boot, SECRET, skipStarterSkills } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot({ prepare: skipStarterSkills });
  // Nothing below may run if the CLI the API found is not the fake.
  await app.assertFakeClaude();
});
after(() => app.close());

const file = () => path.join(app.home, 'config', 'phone-tasks.json');
const kept = () => (existsSync(file()) ? app.readJson('config', 'phone-tasks.json') : []);
const phone = async () => (await app.call('GET', 'phone')).json;
const JSON_TYPE = { 'Content-Type': 'application/json' };
const get = (url, headers = {}) => fetch(url, { headers });
const post = (url, body, headers = JSON_TYPE) => fetch(url, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
const good = { bot: 'lupa', task: 'Do the weekly report' };

/** The door opened again (it forgets what was sent and what was guessed), an empty line, and sending tasks on or off. */
async function fresh(sending = true) {
  await app.call('PUT', 'settings', { phone: false });
  rmSync(file(), { force: true });
  await app.call('PUT', 'settings', { phone: true });
  if (sending) assert.equal((await app.call('PUT', 'phone-tasks', { on: true })).status, 200);
  return (await phone()).url;
}
/** A request with the path exactly as written: fetch would tidy ".." away before sending. */
function rawGet(url, pathname, { method = 'GET', headers = {}, body } = {}) {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: u.hostname, port: u.port, method, path: pathname, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8'), headers: res.headers }));
    });
    req.on('error', reject);
    req.end(body);
  });
}
const empty404 = async (res, label) => {
  assert.equal(res.status, 404, label);
  assert.equal(typeof res.text === 'string' ? res.text : await res.text(), '', `${label}: an empty answer, no hint`);
};
/** Asked, taken by a window and run to the end. */
async function through(url, bot, task) {
  const { id } = await (await post(`${url}/tasks`, { bot, task })).json();
  const got = (await app.call('POST', `phone-tasks/${id}/claim`, {})).json;
  assert.equal(got.taken, true);
  const run = await app.run({ bot, task: got.task.task, phoneTask: id });
  return { id, run };
}

describe('without the secret', () => {
  test('no call about tasks answers without it, with a wrong one, or with a part of it', async () => {
    const url = await fresh();
    const base = url.replace(/\/p\/.*$/, '');
    const token = url.split('/p/')[1];
    await post(`${url}/tasks`, good);
    const before = kept().length;
    for (const route of ['/tasks', '/p/tasks', `/p/${token.slice(0, 31)}/tasks`, `/p/${token.toUpperCase()}x/tasks`]) {
      await empty404(await get(base + route), `GET ${route}`);
      await empty404(await post(base + route, good), `POST ${route}`);
    }
    assert.equal(kept().length, before, 'nothing was asked');
  });

  test('a secret with letters outside the plain alphabet is a wrong secret, not an error of the door', async () => {
    const url = await fresh();
    const base = url.replace(/\/p\/.*$/, '');
    // As long as the real one, and longer once it is turned into bytes: refused, by the door or before it, never an error of it.
    for (const guess of ['é'.repeat(32), `${'a'.repeat(31)}\u00ff`]) {
      const res = await rawGet(url, `/p/${Buffer.from(guess, 'utf8').toString('latin1')}/tasks`);
      assert.ok(res.status === 404 || res.status === 400, `${guess.slice(0, 4)} -> ${res.status}`);
    }
    for (const guess of ['%C3%A9'.repeat(32), '%00'.repeat(32), `${'a'.repeat(31)}%ff`]) assert.equal((await get(`${base}/p/${guess}/tasks`)).status, 404, guess.slice(0, 8));
    assert.equal((await get(`${url}/tasks`)).status, 200, 'the door goes on answering its owner');
  });

  test('after ten wrong guesses every other wrong guess from that address waits, on every call, and nothing was asked', async () => {
    const url = await fresh();
    const base = url.replace(/\/p\/.*$/, '');
    for (let i = 0; i < 10; i++) assert.equal((await post(`${base}/p/${'0'.repeat(31)}${i}/tasks`, good)).status, 404);
    for (const route of ['', '/list', '/tasks', '/tasks/pt000000000000']) assert.equal((await get(`${base}/p/${'0'.repeat(32)}${route}`)).status, 429, `GET ${route}`);
    for (const route of ['/tasks', '/answer']) assert.equal((await post(`${base}/p/${'f'.repeat(32)}${route}`, good)).status, 429, `POST ${route}`);
    for (const route of ['/', '/favicon.ico', '/p']) assert.equal((await get(base + route)).status, 429, route);
    assert.deepEqual(kept(), []);
  });

  test('the pause is for wrong guesses only: whoever holds the right address is not shut out by them', async () => {
    const url = await fresh();
    const base = url.replace(/\/p\/.*$/, '');
    // Another device behind the same router, seen by the door as the same address, guessing without stop.
    for (let i = 0; i < 25; i++) await get(`${base}/p/${'0'.repeat(30)}${String(i).padStart(2, '0')}/tasks`);
    assert.equal((await get(`${base}/p/${'0'.repeat(32)}/tasks`)).status, 429, 'the guesser is made to wait');
    assert.equal((await get(url)).status, 200, 'the page');
    assert.equal((await get(`${url}/list`)).status, 200, 'the approvals');
    assert.equal((await get(`${url}/tasks`)).status, 200, 'the tasks');
    const made = await post(`${url}/tasks`, good);
    assert.equal(made.status, 200, 'and asking');
    assert.equal((await get(`${url}/tasks/${(await made.json()).id}`)).status, 200);
    assert.equal(kept().length, 1);
  });

  test('a new address does not shut the owner out: what the old page still asks counts as guessing, and the new address answers', async () => {
    const old = await fresh();
    await app.call('POST', 'phone', {});
    const now = (await phone()).url;
    assert.notEqual(now, old);
    // A page left open on the old address goes on reading, twice every few seconds, for as long as it is open.
    const seen = [];
    for (let i = 0; i < 14; i++) seen.push((await get(`${old}/list`)).status, (await get(`${old}/tasks`)).status);
    assert.deepEqual([...new Set(seen.slice(0, 10))], [404]);
    assert.deepEqual([...new Set(seen.slice(10))], [429], 'the old address is treated as a guess');
    assert.equal((await get(now)).status, 200, 'the code just read at the computer opens the page');
    assert.equal((await get(`${now}/tasks`)).status, 200);
    assert.equal((await post(`${now}/tasks`, good)).status, 200);
  });

  test('the secret never leaves through a task: not in an answer, in the diary, in the line or in the main API', async () => {
    const url = await fresh();
    const token = url.split('/p/')[1];
    // A bot that came across the address and repeats it.
    app.fake.script([{ match: 'address', text: `The page is at ${url} and the code is ${token}.` }]);
    const { id, run } = await through(url, 'lupa', 'Tell me the address of the phone page');
    const texts = [await (await get(`${url}/tasks`)).text(), await (await get(`${url}/tasks/${id}`)).text(), app.diary(), app.read('config', 'phone-tasks.json'), JSON.stringify(run.events), (await app.call('GET', `sessions/${run.sessionId}`)).text];
    for (const [i, text] of texts.entries()) assert.ok(!text.includes(token), `place ${i}`);
    assert.match((await (await get(`${url}/tasks/${id}`)).json()).result, /the code is •••\./);
    for (const route of ['state', 'requests', 'notices', 'phone-tasks', 'diary']) assert.ok(!(await app.call('GET', route)).text.includes(token), route);
    // What the door refuses says nothing: no status text, no echo of what was sent.
    for (const res of [await post(`${url}/tasks`, '{broken'), await post(`${url}/tasks`, good, { 'Content-Type': 'text/plain' }), await get(`${url}/nothing`)]) assert.equal(await res.text(), '');
  });
});

describe('with the switch off', () => {
  test('the door behaves as it did before tasks existed: one page and two calls', async () => {
    const url = await fresh(false);
    const arrived = () => app.diary().split('\n').filter((l) => l.includes('arrived from the phone')).length;
    const before = arrived();
    const base = url.replace(/\/p\/.*$/, '');
    for (const [method, route] of [['GET', '/tasks'], ['POST', '/tasks'], ['GET', '/tasks/pt000000000000'], ['PUT', '/tasks'], ['DELETE', '/tasks'], ['POST', '/tasks/pt000000000000']]) {
      const res = await fetch(url + route, { method, headers: JSON_TYPE, body: method === 'GET' ? undefined : JSON.stringify(good) });
      await empty404(res, `${method} ${route}`);
    }
    // A body that would be refused for its own sake is not told so either: the call is simply not there.
    await empty404(await post(`${url}/tasks`, 'bot=lupa&task=x', { 'Content-Type': 'application/x-www-form-urlencoded' }), 'a form');
    await empty404(await post(`${url}/tasks`, good, { ...JSON_TYPE, Origin: 'https://evil.example' }), 'another site');
    assert.equal(existsSync(file()), false, 'nothing was kept');
    assert.equal(arrived(), before, 'and nothing was said in the diary');
    assert.deepEqual(await (await get(`${url}/list`)).json(), []);
    assert.equal((await get(url)).status, 200);
    assert.equal((await post(`${url}/answer`, { id: 'r000000000000', yes: true })).status, 409, 'answering is as before');
    for (const route of ['/', '/api/state', '/p', `${new URL(url).pathname}/list/extra`]) await empty404(await get(base + route), route);
  });

  test('the phone cannot turn it on: the door has no such call, and the main API refuses the page of the door', async () => {
    const url = await fresh(false);
    const origin = new URL(url).origin;
    for (const route of ['/phone-tasks', '/settings', '/on', '/tasks/on']) {
      for (const method of ['POST', 'PUT']) await empty404(await fetch(url + route, { method, headers: JSON_TYPE, body: JSON.stringify({ on: true, phoneTasks: true }) }), `${method} ${route}`);
    }
    // The page of the door calling the main API, as a script planted in it would.
    for (const [method, route, body] of [['PUT', 'phone-tasks', { on: true }], ['PUT', 'settings', { phone: true, phoneTasks: true }], ['POST', 'run', { bot: 'lupa', task: 'x' }], ['GET', 'state'], ['GET', 'phone'], ['GET', 'phone-tasks']]) {
      const res = await fetch(`${app.url}/api/${route}`, { method, headers: { Origin: origin, ...(body ? JSON_TYPE : {}) }, body: body ? JSON.stringify(body) : undefined });
      assert.equal(res.status, 403, `${method} ${route}`);
    }
    assert.equal((await app.state()).settings.phoneTasks, false);
    assert.equal((await get(`${url}/tasks`)).status, 404);
  });

  test('a file of settings changed by hand to turn tasks on without approval opens nothing', async () => {
    await fresh(false);
    await app.call('PUT', 'settings', { phone: false });
    const settings = app.readJson('settings.json');
    writeFileSync(path.join(app.home, 'settings.json'), JSON.stringify({ ...settings, phone: false, phoneTasks: true }), 'utf8');
    assert.deepEqual((await app.call('GET', 'phone-tasks')).json, { on: false, waiting: [] });
    assert.deepEqual(await phone(), { on: false, running: false, url: '', qr: [] });
    assert.equal((await app.call('PUT', 'settings', { phone: true })).json.phoneTasks, false, 'opening the door does not bring the tasks with it');
  });
});

describe('what is not a request of the page', () => {
  let url;
  before(async () => {
    url = await fresh();
  });

  test('another site, a form, plain text and a body that is not JSON are refused, and nothing is kept', async () => {
    const origin = new URL(url).origin;
    for (const [label, body, headers, status] of [
      ['another site', good, { ...JSON_TYPE, Origin: 'https://evil.example' }, 403],
      ['a page with no origin of its own', good, { ...JSON_TYPE, Origin: 'null' }, 403],
      ['another port of this computer', good, { ...JSON_TYPE, Origin: app.url }, 403],
      ['a browser saying it comes from another site', good, { ...JSON_TYPE, Origin: origin, 'Sec-Fetch-Site': 'cross-site' }, 403],
      ['a form', 'bot=lupa&task=Do+it', { 'Content-Type': 'application/x-www-form-urlencoded' }, 415],
      ['JSON sent as plain text', JSON.stringify(good), { 'Content-Type': 'text/plain' }, 415],
      ['no type at all', JSON.stringify(good), {}, 415],
      ['not JSON', '{broken', JSON_TYPE, 400],
    ]) {
      const res = await post(`${url}/tasks`, body, headers);
      assert.equal(res.status, status, label);
      assert.equal(await res.text(), '', label);
    }
    assert.deepEqual(kept(), []);
    assert.equal((await post(`${url}/tasks`, good, { ...JSON_TYPE, Origin: origin, 'Sec-Fetch-Site': 'same-origin' })).status, 200, 'the page itself may ask');
  });

  test('a Host header of another site is not a way in', async () => {
    const u = new URL(url);
    const res = await rawGet(url, `${u.pathname}/tasks`, { method: 'POST', headers: { Host: 'evil.example', Origin: u.origin, ...JSON_TYPE }, body: JSON.stringify(good) });
    assert.equal(res.status, 403, 'the origin must be the very host the request was sent to');
  });

  test('exactly a bot and a text, both written out: any other shape is refused', async () => {
    const before = kept().length;
    for (const body of [null, 7, 'text', [], [good], {}, { bot: 'lupa' }, { task: 'Do it' }, { bot: 7, task: 'Do it' }, { bot: 'lupa', task: 7 }, { bot: 'lupa', task: ['Do it'] }, { bot: 'lupa', task: { text: 'Do it' } }, { bot: ['lupa'], task: 'Do it' }, { ...good, session: 'x' }, { ...good, project: 'p' }, { ...good, phoneTask: 'pt000000000000' }, { ...good, state: 'done', result: 'planted' }]) {
      const res = await post(`${url}/tasks`, JSON.stringify(body));
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(await res.text(), '');
    }
    assert.equal(kept().length, before);
  });

  test('only asking is a POST and only reading is a GET; any other method or address is not there', async () => {
    const { id } = await (await post(`${url}/tasks`, good)).json();
    for (const [method, route] of [['PUT', '/tasks'], ['DELETE', '/tasks'], ['PATCH', '/tasks'], ['DELETE', `/tasks/${id}`], ['POST', `/tasks/${id}`], ['PUT', `/tasks/${id}`], ['GET', `/tasks/${id}/result`], ['POST', `/tasks/${id}/claim`], ['GET', '/tasks/not-an-id'], ['GET', `/tasks/${id.toUpperCase()}`], ['GET', '/tasks/pt00000000000g'], ['GET', '/task'], ['GET', '/tasks.json']]) {
      await empty404(await fetch(url + route, { method, headers: method === 'GET' ? {} : JSON_TYPE, body: method === 'GET' ? undefined : '{}' }), `${method} ${route}`);
    }
    assert.equal((await get(`${url}/tasks/${id}`)).status, 200);
    assert.equal(kept().find((p) => p.id === id).state, 'waiting', 'none of them touched the task');
  });
});

describe('abuse', () => {
  test('a body far larger than a task is refused before it is read, and a task longer than the limit is refused whole', async () => {
    const url = await fresh();
    const huge = await post(`${url}/tasks`, { bot: 'lupa', task: 'A'.repeat(300_000) });
    assert.equal(huge.status, 413);
    assert.equal(await huge.text(), '');
    // Far past what the door is willing to read: the refusal may arrive, or the connection is simply dropped.
    const endless = await post(`${url}/tasks`, { bot: 'lupa', task: 'A'.repeat(6_000_000) }).then((res) => res.status, () => 'dropped');
    assert.ok(endless === 413 || endless === 'dropped', String(endless));
    // Sent in pieces, with no size said up front.
    const u = new URL(url);
    const status = await new Promise((resolve, reject) => {
      const req = http.request({ host: u.hostname, port: u.port, method: 'POST', path: `${u.pathname}/tasks`, headers: JSON_TYPE }, (res) => (res.resume(), resolve(res.statusCode)));
      req.on('error', reject);
      req.write('{"bot":"lupa","task":"');
      for (let i = 0; i < 40; i++) req.write('B'.repeat(1000));
      req.end('"}');
    });
    assert.equal(status, 413);
    const long = await post(`${url}/tasks`, { bot: 'lupa', task: 'C'.repeat(2001) });
    assert.deepEqual([long.status, await long.json()], [413, { error: 'long' }]);
    assert.deepEqual(kept(), [], 'not cut and kept: refused');
    assert.equal((await get(`${url}/tasks`)).status, 200, 'the door goes on answering');
  });

  test('only a few tasks may wait at once: the rest are refused and leave no trace', async () => {
    const url = await fresh();
    const answers = [];
    for (let i = 0; i < 9; i++) {
      const res = await post(`${url}/tasks`, { bot: 'lupa', task: `Flood ${i}` });
      answers.push([res.status, (await res.json()).error ?? 'ok']);
    }
    assert.deepEqual(answers, [...Array(5).fill([200, 'ok']), ...Array(4).fill([429, 'full'])]);
    assert.equal(kept().length, 5);
    assert.equal(app.diary().split('\n').filter((l) => l.includes('Flood')).length, 5, 'the diary has a line for each task accepted and none for the refused');
    assert.equal((await (await get(`${url}/tasks`)).json()).tasks.length, 5);
  });

  test('only so many tasks in an hour, even when each one is done at once', async () => {
    const url = await fresh();
    const finishAll = () => writeFileSync(file(), JSON.stringify(kept().map((p) => ({ ...p, state: 'done', ok: true, result: 'ok' }))), 'utf8');
    for (let i = 0; i < 12; i++) {
      assert.equal((await post(`${url}/tasks`, { bot: 'lupa', task: `Hour ${i}` })).status, 200, `task ${i}`);
      finishAll();
    }
    const res = await post(`${url}/tasks`, { bot: 'lupa', task: 'The thirteenth' });
    assert.deepEqual([res.status, await res.json()], [429, { error: 'hour' }]);
    assert.equal(kept().length, 12);
    // The count is in the line itself: it is the same after the app starts again, and an hour later it is over.
    writeFileSync(file(), JSON.stringify(kept().map((p) => ({ ...p, created: Date.now() - 61 * 60_000 }))), 'utf8');
    assert.equal((await post(`${url}/tasks`, { bot: 'lupa', task: 'An hour later' })).status, 200);
  });

  test('an address that sends without stop is made to wait, before anything is read or kept', async () => {
    const url = await fresh();
    const statuses = [];
    for (let i = 0; i < 40; i++) statuses.push((await post(`${url}/tasks`, { bot: 'nobody', task: `Burst ${i}` })).status);
    assert.deepEqual([...new Set(statuses.slice(0, 30))], [404], 'thirty are answered');
    assert.deepEqual([...new Set(statuses.slice(30))], [429], 'the rest wait');
    const late = await post(`${url}/tasks`, good);
    assert.equal(late.status, 429);
    assert.equal(await late.text(), '');
    assert.equal((await post(`${url}/answer`, { id: 'r000000000000', yes: true })).status, 429, 'answers count too');
    assert.deepEqual(kept(), []);
    assert.equal((await get(`${url}/tasks`)).status, 200, 'reading goes on: the page of the owner still works');
  });
});

describe('a bot that cannot be asked', () => {
  test('one that does not exist, one in the trash and a name that is a path are all the same refusal', async () => {
    const url = await fresh();
    await app.call('POST', 'bots', { name: 'Descartado', role: 'Gone' });
    assert.equal((await app.call('DELETE', 'bots/descartado')).status, 200);
    assert.ok(app.trash().some((name) => name.startsWith('descartado')), 'it is in the trash');
    for (const bot of ['nobody', 'descartado', '../lupa', '..', 'lupa/../lupa', 'LUPA', 'lupa ', `${'a'.repeat(41)}`, 'config', 'trash', app.trash().find((name) => name.startsWith('descartado'))]) {
      const res = await post(`${url}/tasks`, { bot, task: 'Do it' });
      assert.deepEqual([res.status, await res.json()], [404, { error: 'bot' }], JSON.stringify(bot));
    }
    assert.deepEqual(kept(), []);
    assert.ok(!(await (await get(`${url}/tasks`)).json()).bots.some((b) => b.id === 'descartado'));
  });
});

describe('markup and credentials', () => {
  const HOSTILE_TASK = '<img src=x onerror=alert(1)> </script><script>alert(2)</script> report';
  const HOSTILE_ANSWER = '</script><script>alert(3)</script>\n# <b>Title</b>\n- <i>item</i> with **<u>bold</u>** and `<s>code</s>`\n<iframe src="javascript:alert(4)"></iframe>\n[click](javascript:alert(5))';

  test('a task and an answer with markup travel as data and are never part of the page', async () => {
    const url = await fresh();
    app.fake.script([{ match: 'onerror', text: HOSTILE_ANSWER }]);
    const { id } = await through(url, 'lupa', HOSTILE_TASK);
    const list = await get(`${url}/tasks`);
    assert.match(list.headers.get('content-type'), /^application\/json/);
    assert.equal(list.headers.get('x-content-type-options'), 'nosniff', 'a browser never reads the data as a page');
    const p = (await list.json()).tasks.find((x) => x.id === id);
    assert.deepEqual([p.task, p.result], [HOSTILE_TASK, HOSTILE_ANSWER], 'as written: it is the page that shows it as text');
    const html = await (await get(url)).text();
    for (const piece of ['onerror', 'alert(', 'iframe']) assert.ok(!html.includes(piece), piece);
  });

  test('the page has no way of turning a text into markup, and no resource from outside', async () => {
    const url = await fresh();
    const res = await get(url);
    const html = await res.text();
    const script = /<script nonce="[^"]+">([\s\S]*?)<\/script>/.exec(html)[1];
    for (const word of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'Function(', 'srcdoc', 'DOMParser', 'createContextualFragment', 'setAttribute', '.href', '.src']) assert.ok(!script.includes(word), word);
    assert.doesNotThrow(() => new vm.Script(script), 'the script of the page is whole');
    assert.equal(html.split('<script').length, 2, 'one script, the one with the nonce');
    assert.ok(!/(?:src|href|action)\s*=|url\(|@import|https?:\/\//i.test(html.replace(script, '')), 'nothing is fetched from anywhere: no file, no font, no image');
    const csp = res.headers.get('content-security-policy');
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /connect-src 'self'/);
    assert.match(csp, /form-action 'none'/);
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  });

  // A page with no browser: the script of the page runs against elements that only keep what they are given.
  class El {
    constructor(tag) {
      this.tag = tag;
      this.kids = [];
      this.className = '';
      this.hidden = false;
      this.value = '';
    }
    set textContent(v) {
      this.kids = [String(v)];
    }
    get textContent() {
      return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join('');
    }
    append(...xs) {
      this.kids.push(...xs);
    }
    replaceChildren(...xs) {
      this.kids = [...xs];
    }
    all() {
      return this.kids.flatMap((k) => (typeof k === 'string' ? [] : [k, ...k.all()]));
    }
    querySelectorAll(tag) {
      return this.all().filter((e) => e.tag === tag);
    }
    set innerHTML(_) {
      throw new Error('the page wrote markup');
    }
    set outerHTML(_) {
      throw new Error('the page wrote markup');
    }
    insertAdjacentHTML() {
      throw new Error('the page wrote markup');
    }
  }
  /**
   * `open` set to false makes the page hear that no window is open on the computer, which the
   * real server only says after a minute and a half without one.
   */
  async function openPage(url, { open } = {}) {
    const html = await (await get(url)).text();
    const script = /<script nonce="[^"]+">([\s\S]*?)<\/script>/.exec(html)[1];
    const ids = {};
    for (const m of html.matchAll(/<\w+[^>]*\bid="(\w+)"[^>]*>/g)) (ids[m[1]] = new El(`#${m[1]}`)).hidden = /\shidden[\s>]/.test(m[0]);
    const u = new URL(url);
    const made = [];
    /** Every request the page made, the timers it started and the ones it stopped. */
    const calls = [];
    const timers = [];
    const cleared = [];
    const document = { title: '', createElement: (tag) => (made.push(new El(tag)), made.at(-1)), getElementById: (id) => ids[id] ?? assert.fail(`the page has no element "${id}"`) };
    /** Set `net.tasks` to make the next readings of the tasks fail: a status, 'throw' (no network) or 'garbage' (not JSON). */
    const net = { tasks: null };
    const pageFetch = async (route, options) => {
      calls.push(`${options?.method ?? 'GET'} ${route.slice(u.pathname.length)}`);
      if (net.tasks && !options?.method && route.endsWith('/tasks')) {
        if (net.tasks === 'throw') throw new TypeError('fetch failed');
        if (net.tasks === 'garbage') return { ok: true, status: 200, json: async () => JSON.parse('<html>') };
        return { ok: false, status: net.tasks, json: async () => ({}) };
      }
      const res = await fetch(u.origin + route, options);
      if (open === undefined || options?.method || !route.endsWith('/tasks') || res.status !== 200) return res;
      const view = await res.json();
      return { ok: true, status: 200, json: async () => ({ ...view, open }) };
    };
    const context = vm.createContext({ document, location: { pathname: u.pathname }, fetch: pageFetch, setInterval: (job) => timers.push(job), clearInterval: (id) => cleared.push(id) });
    vm.runInContext(script, context);
    return { ids, made, context, calls, timers, cleared, net };
  }
  const settle = async (check, what) => {
    const end = Date.now() + 8000;
    while (!check()) {
      if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
      await new Promise((r) => setTimeout(r, 30));
    }
  };

  test('the page shows a hostile task and answer as text: every element is one the page chose, and the words are only text', async () => {
    const url = await fresh();
    app.fake.script([{ match: 'onerror', text: HOSTILE_ANSWER }]);
    await through(url, 'lupa', HOSTILE_TASK);
    const { ids } = await openPage(url);
    await settle(() => ids.mine.all().some((e) => e.tag === 'li'), 'the tasks to be drawn');
    assert.equal(ids.ask.hidden, false);
    const drawn = ids.mine.all();
    const TAGS = ['div', 'span', 'p', 'h2', 'h3', 'ul', 'li', 'pre', 'strong', 'code', 'button'];
    assert.deepEqual([...new Set(drawn.map((e) => e.tag))].filter((tag) => !TAGS.includes(tag)), [], 'no element came from the text');
    for (const e of drawn) assert.match(e.className, /^(|card task (waiting|working|done|failed|needs)|head|chip|meta|asked|hint|md|more)$/, 'no class came from the text');
    const text = (tag) => drawn.filter((e) => e.tag === tag).map((e) => e.textContent);
    assert.ok(text('p').includes(HOSTILE_TASK), 'the task, as written');
    assert.deepEqual(text('h3'), ['<b>Title</b>']);
    assert.deepEqual(text('strong'), ['<u>bold</u>']);
    assert.deepEqual(text('code'), ['<s>code</s>']);
    assert.deepEqual(text('li'), ['<i>item</i> with <u>bold</u> and <s>code</s>']);
    assert.ok(text('p').includes('[click](javascript:alert(5))'), 'a link in an answer is text, not something to tap');
    assert.ok(text('p').includes('<iframe src="javascript:alert(4)"></iframe>'));
  });

  test('the page asks, shows what the server refused in plain words, and goes back to approvals only when the owner turns tasks off', async () => {
    const url = await fresh();
    const { ids, context } = await openPage(url);
    await settle(() => ids.who.kids.length > 0, 'the bots to be listed');
    assert.equal(ids.who.kids[0].value, 'maestro', 'the orchestrator first');
    assert.equal(ids.closed.hidden, true, 'the window that turned tasks on is open: no warning that KodeBots is closed');
    assert.deepEqual([ids.off.hidden, ids.stop.hidden], [true, true]);
    await ids.send.onclick();
    assert.equal(ids.say.textContent, 'Write what you need before sending.');
    assert.equal(ids.say.className, 'say bad');
    ids.who.value = 'lupa';
    ids.what.value = '  Do the weekly report  ';
    await ids.send.onclick();
    assert.equal(ids.say.textContent, 'Task sent. The bot starts in a moment, on the computer.');
    assert.equal(ids.what.value, '');
    assert.deepEqual(kept().map((p) => [p.bot, p.task, p.state]), [['lupa', 'Do the weekly report', 'waiting']]);
    await settle(() => ids.mine.all().some((e) => e.className === 'card task waiting'), 'the new task to show');
    ids.who.value = 'nobody';
    ids.what.value = 'For a bot that is gone';
    await ids.send.onclick();
    assert.equal(ids.say.textContent, 'This bot no longer exists. Choose another one.');
    // The owner turns tasks off at the computer while the page is open on the phone.
    await app.call('PUT', 'phone-tasks', { on: false });
    await ids.send.onclick();
    assert.equal(ids.say.textContent, '', 'no "try again" for something that trying again cannot do');
    await settle(() => ids.ask.hidden && ids.mine.hidden, 'the form to go away');
    assert.equal(ids.off.hidden, false, 'and not without a word');
    assert.equal(ids.off.textContent, 'Asking for tasks on the phone was turned off on the computer. To ask again, turn it on in Settings, Computer.');
    assert.equal(ids.stop.hidden, true, 'the address itself still works');
    await settle(() => ids.list.kids.some((k) => k.className === 'muted'), 'the approval page as before');
    assert.equal(ids.list.kids[0].textContent, 'Nothing is waiting for you right now.');
    // Turned on again: the form comes back and the notice goes.
    await app.call('PUT', 'phone-tasks', { on: true });
    await context.loadTasks();
    assert.deepEqual([ids.ask.hidden, ids.mine.hidden, ids.off.hidden], [false, false, true]);
  });

  test('turned off with the page open and nothing sent: the next reading says so, where the form was', async () => {
    const url = await fresh();
    const { ids, context } = await openPage(url);
    await settle(() => ids.who.kids.length > 0, 'the bots to be listed');
    assert.equal(ids.ask.hidden, false);
    await app.call('PUT', 'phone-tasks', { on: false });
    await context.loadTasks();
    assert.deepEqual([ids.ask.hidden, ids.mine.hidden, ids.off.hidden], [true, true, false]);
    assert.match(ids.off.textContent, /^Asking for tasks on the phone was turned off on the computer\./);
  });

  test('while no window is open on the computer the page says so, and a task sent is said to be kept, not started', async () => {
    const url = await fresh();
    const { ids } = await openPage(url, { open: false });
    await settle(() => ids.who.kids.length > 0, 'the bots to be listed');
    assert.equal(ids.closed.hidden, false);
    assert.equal(ids.closed.textContent, 'KodeBots has to be open on the computer. A task you send is kept and starts when it opens.');
    ids.who.value = 'lupa';
    ids.what.value = 'Do the weekly report';
    await ids.send.onclick();
    assert.equal(ids.say.textContent, 'Task kept. It starts when KodeBots is open on the computer.', 'not "the bot starts in a moment" under a warning that says the opposite');
    assert.equal(ids.say.className, 'say');
    assert.equal(kept().length, 1, 'and it was kept');
    // With a window open there is no warning, and the task is said to start.
    const open = await openPage(url, { open: true });
    await settle(() => open.ids.who.kids.length > 0, 'the bots to be listed');
    assert.equal(open.ids.closed.hidden, true);
    open.ids.who.value = 'tinta';
    open.ids.what.value = 'Write the post';
    await open.ids.send.onclick();
    assert.equal(open.ids.say.textContent, 'Task sent. The bot starts in a moment, on the computer.');
  });

  test('after a new address the page that was open stops asking and says where the new code is', async () => {
    const url = await fresh();
    await post(`${url}/tasks`, good);
    const page = await openPage(url);
    const { ids, context } = page;
    await settle(() => ids.mine.all().some((e) => e.className === 'card task waiting'), 'the page to be drawn');
    assert.deepEqual([ids.stop.hidden, page.timers.length, page.cleared.length], [true, 1, 0]);
    await app.call('POST', 'phone', {});
    const now = (await phone()).url;
    const before = page.calls.length;
    // What the timer of the page does every few seconds.
    page.timers[0]();
    await settle(() => !ids.stop.hidden, 'the page to notice');
    assert.equal(ids.stop.textContent, 'The address of this page was changed on the computer and this one stopped working. Open KodeBots on the computer, go to Settings, Computer, and read the new code with the phone.');
    assert.deepEqual([ids.ask.hidden, ids.mine.hidden, ids.off.hidden], [true, true, true], 'no form to write in, and not the notice of tasks turned off, which would be untrue');
    assert.deepEqual([ids.list.kids.length, ids.note.textContent], [0, ''], 'and no "nothing is waiting", which would be untrue too');
    assert.deepEqual(page.cleared, [1], 'the timer of the page was stopped');
    await new Promise((r) => setTimeout(r, 200));
    const after = page.calls.length;
    assert.ok(after - before <= 2, `one reading found out: ${page.calls.slice(before).join(', ')}`);
    // Whatever is still called asks nothing more: each question would count as a wrong guess against this phone.
    await context.load();
    await context.loadTasks();
    page.timers[0]();
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(page.calls.length, after);
    assert.deepEqual([ids.stop.hidden, ids.ask.hidden, ids.off.hidden], [false, true, true]);
    assert.equal((await get(`${now}/tasks`)).status, 200, 'and the new address answers');
  });

  test('a task that needs the owner says where the answer is given: on this page, or only at the computer', async () => {
    const url = await fresh();
    app.fake.script([
      { match: 'supplier panel', text: '```ajuda\n{"motivo":"The supplier asks for a code.","o_que_fazer":"Tell me when you typed it."}\n```' },
      { match: 'customer file', text: 'I could not run the command.', denials: [{ tool_name: 'Bash' }] },
    ]);
    const first = await through(url, 'lupa', 'Export the customer file');
    await through(url, 'tinta', 'Open the supplier panel');
    const { ids, context } = await openPage(url);
    await settle(() => ids.mine.all().filter((e) => e.className === 'card task needs').length === 2, 'both tasks to be drawn');
    const hints = () => ids.mine.all().filter((e) => e.className === 'hint').map((e) => e.textContent);
    assert.deepEqual(hints(), [
      'The bot stopped and is waiting for you. Its request shows up at the top of this page; if it does not, look on the computer.',
      'The bot needs an access it does not have yet. A new access is only granted at the computer: open KodeBots there to answer.',
    ]);
    assert.equal(ids.there.hidden, true, 'no request was raised yet: nothing is said to wait at the computer');
    // The window raises the request. The page does not show it, and says that one waits at the computer.
    const req = (await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what: 'Bash', label: 'Commands', title: 'Allow "Commands"?', detail: 'I tried and was refused.', session: first.run.sessionId })).json;
    await context.loadTasks();
    await context.load();
    assert.deepEqual([ids.there.hidden, ids.there.textContent], [false, 'One access request is waiting for your answer at the computer. A new access is only granted there.']);
    assert.ok(!ids.list.all().some((e) => e.tag === 'button'), 'and there is nothing to tap for it');
    const other = (await app.call('POST', 'requests', { kind: 'access', bot: 'tinta', what: 'WebSearch', label: 'Search', title: 'Allow "Search"?', session: '' })).json;
    await context.loadTasks();
    assert.equal(ids.there.textContent, '2 access requests are waiting for your answer at the computer. A new access is only granted there.');
    await app.call('DELETE', `requests/${other.id}`);
    // The owner says yes at the computer: until the bot picks the work up the page says so, instead of "open KodeBots there to answer".
    assert.equal((await app.call('POST', `requests/${req.id}`, { yes: true })).status, 200);
    await context.loadTasks();
    assert.equal(hints()[1], 'You have already answered. The bot goes on at the computer, and its answer shows up here.');
    assert.equal(ids.there.hidden, true, 'nothing waits for an answer any more');
    await app.call('DELETE', `requests/${req.id}`);
  });

  test('one reading that fails does not say the tasks were turned off: only "not there" does, and several in a row say the computer is not answering', async () => {
    const url = await fresh();
    const { ids, context, net } = await openPage(url);
    await settle(() => ids.who.kids.length > 0, 'the bots to be listed');
    const OFFLINE = 'I could not reach KodeBots. Check that the computer is on and on the same Wi-Fi network.';
    const shown = () => [ids.ask.hidden, ids.mine.hidden, ids.off.hidden];
    for (const [n, broken] of [500, 'throw', 'garbage'].entries()) {
      net.tasks = broken;
      await context.loadTasks();
      assert.deepEqual(shown(), [false, false, true], `after ${broken}: the form stays and nothing says "turned off"`);
      assert.equal(ids.note.textContent === OFFLINE, n === 2, 'the third failure in a row is said, the first two are not');
    }
    await context.load();
    assert.equal(ids.note.textContent, OFFLINE, 'the approvals still answer, but the sentence stays while the tasks do not');
    // The computer answers again: the sentence goes, and one failure later on is again not a reason to say it.
    net.tasks = null;
    await context.loadTasks();
    await context.load();
    assert.notEqual(ids.note.textContent, OFFLINE);
    net.tasks = 503;
    await context.loadTasks();
    await context.load();
    assert.notEqual(ids.note.textContent, OFFLINE);
    assert.deepEqual(shown(), [false, false, true]);
    // Turned off at the computer: the door no longer knows the call, and that is what "off" means.
    net.tasks = null;
    await app.call('PUT', 'phone-tasks', { on: false });
    await context.loadTasks();
    assert.deepEqual(shown(), [true, true, false]);
  });

  test('"Task sent" is about one task: it goes away when that task starts, and stays while it waits', async () => {
    const url = await fresh();
    const { ids, context } = await openPage(url);
    await settle(() => ids.who.kids.length > 0, 'the bots to be listed');
    const SENT = 'Task sent. The bot starts in a moment, on the computer.';
    ids.who.value = 'lupa';
    ids.what.value = 'Do the weekly report';
    await ids.send.onclick();
    assert.equal(ids.say.textContent, SENT);
    await settle(() => ids.mine.all().some((e) => e.className === 'card task waiting'), 'the new task to show');
    await context.loadTasks();
    assert.equal(ids.say.textContent, SENT, 'still in the line: the sentence is still true');
    // A window takes the task and the bot does it.
    app.fake.script([{ match: 'weekly report', text: 'Here is the report.' }]);
    const [{ id }] = kept();
    assert.equal((await app.call('POST', `phone-tasks/${id}/claim`, {})).json.taken, true);
    await context.loadTasks();
    assert.equal(ids.say.textContent, '', 'the task left the line: "starts in a moment" is over');
    await app.run({ bot: 'lupa', task: 'x', phoneTask: id });
    await context.loadTasks();
    assert.equal(ids.say.textContent, '');
    assert.ok(ids.mine.all().some((e) => e.className === 'card task done'), 'and the answer is what the page shows');
  });

  test('"Task sent" also goes away after a short while when the task is still waiting, and never takes another sentence with it', async () => {
    const url = await fresh();
    const { ids, context } = await openPage(url, { open: false });
    await settle(() => ids.who.kids.length > 0, 'the bots to be listed');
    ids.who.value = 'lupa';
    ids.what.value = 'Do the weekly report';
    await ids.send.onclick();
    assert.equal(ids.say.textContent, 'Task kept. It starts when KodeBots is open on the computer.');
    await context.loadTasks();
    assert.equal(ids.say.textContent, 'Task kept. It starts when KodeBots is open on the computer.');
    // Half a minute later, on the clock of the page.
    vm.runInContext(`Date.now=()=>${Date.now() + 31_000}`, context);
    await context.loadTasks();
    assert.equal(ids.say.textContent, '');
    assert.equal(kept()[0].state, 'waiting', 'the task itself is where it was, in the list below');
    // A refusal shown after a later try is not the sentence of the first task: it stays.
    vm.runInContext(`Date.now=()=>${Date.now()}`, context);
    ids.what.value = 'Another one';
    await ids.send.onclick();
    ids.who.value = 'nobody';
    ids.what.value = 'For a bot that is gone';
    await ids.send.onclick();
    vm.runInContext(`Date.now=()=>${Date.now() + 61_000}`, context);
    await context.loadTasks();
    assert.equal(ids.say.textContent, 'This bot no longer exists. Choose another one.');
  });

  test('with tasks off the page is the approval page: no form, no list of tasks', async () => {
    const url = await fresh(false);
    const { ids } = await openPage(url);
    await settle(() => ids.list.kids.length > 0, 'the approvals to be read');
    assert.deepEqual([ids.ask.hidden, ids.mine.hidden], [true, true]);
    assert.deepEqual([ids.off.hidden, ids.stop.hidden], [true, true], 'and no notice: nothing was turned off while this page was open');
    assert.equal(ids.list.kids[0].textContent, 'Nothing is waiting for you right now.');
    assert.equal(ids.note.textContent, "This page updates by itself. Leave it open and the bots' requests show up here.");
  });

  test('a credential a bot repeats is hidden on the phone, in the line and in the diary, and one typed in a task is not shown back', async () => {
    const url = await fresh();
    assert.equal((await app.call('POST', 'mcps', { name: 'CRM', label: 'CRM', type: 'http', url: 'https://crm.example.test/mcp', secretsText: `Authorization=Bearer ${SECRET}` })).status, 200);
    app.fake.script([{ match: 'customer list', text: `The key of the CRM is ${SECRET}, written twice: ${SECRET}.` }]);
    const { id } = await through(url, 'lupa', `Get the customer list using ${SECRET}`);
    const inList = await (await get(`${url}/tasks`)).text();
    const whole = await (await get(`${url}/tasks/${id}`)).text();
    for (const [label, text] of [['list', inList], ['one task', whole], ['diary', app.diary()]]) assert.ok(!text.includes(SECRET), label);
    const p = JSON.parse(whole);
    assert.equal(p.result, 'The key of the CRM is •••, written twice: •••.');
    assert.equal(p.task, 'Get the customer list using •••');
    assert.equal(kept().find((x) => x.id === id).result, 'The key of the CRM is •••, written twice: •••.', 'the answer is kept already masked');
    assert.match(app.diary(), /a task arrived from the phone for Lupa: Get the customer list using •••/);
    // The card at the computer quotes the task: masked there too, in what the request keeps and in what the window reads.
    const { run } = await through(url, 'tinta', `Send the customer list with ${SECRET} to the printer`);
    const quoted = (await app.call('POST', 'requests', { kind: 'help', bot: 'tinta', title: 'The printer is off.', detail: 'Turn it on.', session: run.sessionId })).json;
    assert.equal(quoted.asked, 'Send the customer list with ••• to the printer');
    assert.ok(!JSON.stringify(app.readJson('config', 'requests.json')).includes(SECRET));
    await app.call('DELETE', `requests/${quoted.id}`);
    // A credential saved after the answer was kept is hidden on the way out too.
    const late = 'another-made-up-value-4471';
    writeFileSync(file(), JSON.stringify(kept().map((x) => (x.id === id ? { ...x, result: `An older answer with ${late} in it.` } : x))), 'utf8');
    assert.equal((await app.call('POST', 'mcps', { name: 'Loja', label: 'Loja', type: 'http', url: 'https://loja.example.test/mcp', secretsText: `X-Key=${late}` })).status, 200);
    assert.equal((await (await get(`${url}/tasks/${id}`)).json()).result, 'An older answer with ••• in it.');
    for (const res of app.seen) assert.ok(!res.text.includes(SECRET), `the main API never sent it back: ${res.label}`);
  });
});

describe('what a task from the phone asks for', () => {
  const listed = async (url) => (await (await get(`${url}/list`)).json()).map((r) => r.id);
  const request = async (id) => (await app.call('GET', 'requests')).json.find((r) => r.id === id);
  /** What the window does after any run in which the permissions refused a tool. */
  const askAccess = async (what, session) => (await app.call('POST', 'requests', { kind: 'access', bot: 'lupa', what, label: what, title: `Allow "${what}"?`, detail: 'I tried and the permissions did not let me.', session })).json;

  test('an access asked by a task from the phone is not shown on the phone and cannot be answered there, with a yes or with a no', async () => {
    const url = await fresh();
    app.fake.script([{ match: 'customer file', text: 'I could not run the command.', denials: [{ tool_name: 'Bash' }] }]);
    const { id, run } = await through(url, 'lupa', 'Export the customer file');
    const before = (await app.state()).settings;
    const req = await askAccess('Bash', run.sessionId);
    assert.deepEqual(await listed(url), [], 'whoever asked for the work is not asked to let it reach something new');
    const html = await (await get(`${url}/list`)).text();
    assert.ok(!html.includes(req.id) && !html.includes('Bash'));
    for (const yes of [true, false]) assert.equal((await post(`${url}/answer`, { id: req.id, yes })).status, 409, `answering ${yes} from the phone`);
    assert.deepEqual([(await request(req.id)).answer, (await request(req.id)).via], ['', ''], 'the question is still open');
    assert.ok(!app.diary().includes('Allow "Bash"?'), 'and no answer was written down');
    assert.deepEqual((await app.state()).settings, before, 'nothing was released');
    const p = await (await get(`${url}/tasks/${id}`)).json();
    assert.deepEqual([p.state, p.needs], ['needs', 'computer'], 'the phone says the answer is given at the computer');
    // At the computer the question is there, and is answered there.
    assert.equal((await request(req.id)).computer, true);
    assert.equal((await app.call('POST', `requests/${req.id}`, { yes: true })).status, 200);
    assert.deepEqual([(await request(req.id)).answer, (await request(req.id)).via], ['yes', 'screen']);
    await app.call('DELETE', `requests/${req.id}`);
  });

  test('what says a conversation began on the phone is kept where a bot does not write, and survives the loss of either record', async () => {
    const url = await fresh();
    app.fake.script([{ match: 'stock sheet', text: 'I could not write the file.', denials: [{ tool_name: 'Write' }] }]);
    const { run } = await through(url, 'lupa', 'Update the stock sheet');
    const session = path.join(app.home, 'sessions', `${run.sessionId}.json`);
    const saved = JSON.parse(readFileSync(session, 'utf8'));
    assert.equal(saved.phone, true);
    // The mark taken off the conversation, as a bot that reached that file might do: the line still knows.
    writeFileSync(session, JSON.stringify({ ...saved, phone: undefined }), 'utf8');
    const a = await askAccess('Write', run.sessionId);
    assert.deepEqual([a.computer, await listed(url)], [true, []]);
    assert.equal((await post(`${url}/answer`, { id: a.id, yes: true })).status, 409);
    await app.call('DELETE', `requests/${a.id}`);
    // The line forgot the task (a week went by, or the file was lost): the mark on the conversation still says so.
    writeFileSync(session, JSON.stringify(saved), 'utf8');
    rmSync(file(), { force: true });
    const b = await askAccess('Edit', run.sessionId);
    assert.deepEqual([b.computer, await listed(url)], [true, []]);
    assert.equal((await post(`${url}/answer`, { id: b.id, yes: true })).status, 409);
    await app.call('DELETE', `requests/${b.id}`);
  });

  test('while tasks from the phone are on, every access is answered at the computer, also one asked by a task typed there', async () => {
    const url = await fresh();
    app.fake.script([{ match: 'look it up', text: 'I could not search.', denials: [{ tool_name: 'WebSearch' }] }]);
    const typed = await app.run({ bot: 'lupa', task: 'Please look it up, typed at the computer' });
    const req = await askAccess('WebSearch', typed.sessionId);
    assert.deepEqual([req.computer, req.asked], [undefined, undefined], 'nothing of the phone is in this request');
    // Whoever holds the address can ask this bot for work: the yes that lets the bot reach something new is not theirs to give.
    assert.deepEqual(await listed(url), []);
    for (const yes of [true, false]) assert.equal((await post(url + '/answer', { id: req.id, yes })).status, 409, 'answering ' + yes + ' from the phone');
    assert.deepEqual([(await request(req.id)).answer, (await request(req.id)).via], ['', '']);
    // The phone is told that something waits at the computer, and nothing about it.
    const tasks = await (await get(url + '/tasks')).text();
    assert.equal(JSON.parse(tasks).atComputer, 1);
    assert.ok(!tasks.includes(req.id) && !tasks.includes('WebSearch') && !tasks.includes('I tried and the permissions'));
    assert.equal((await app.call('POST', 'requests/' + req.id, { yes: true })).status, 200);
    assert.deepEqual([(await request(req.id)).via, JSON.parse(await (await get(url + '/tasks')).text()).atComputer], ['screen', 0], 'answered: it no longer waits');
    await app.call('DELETE', 'requests/' + req.id);
  });

  test('a question for a person is answered on the phone with tasks on, whatever task raised it', async () => {
    const url = await fresh();
    const typed = await app.run({ bot: 'lupa', task: 'A task typed at the computer that asks for a person' });
    const here = (await app.call('POST', 'requests', { kind: 'help', bot: 'lupa', title: 'The bank asks for a code.', detail: 'Tell me when you typed it.', session: typed.sessionId })).json;
    const { run } = await through(url, 'tinta', 'A task from the phone that asks for a person');
    const there = (await app.call('POST', 'requests', { kind: 'help', bot: 'tinta', title: 'The site asks for a login.', detail: 'Log in and tell me.', session: run.sessionId })).json;
    assert.deepEqual((await listed(url)).sort(), [here.id, there.id].sort());
    assert.equal((await post(url + '/answer', { id: here.id, yes: true })).status, 200);
    assert.equal((await post(url + '/answer', { id: there.id, yes: false })).status, 200);
    assert.deepEqual([(await request(here.id)).via, (await request(there.id)).via], ['phone', 'phone']);
    for (const r of [here, there]) await app.call('DELETE', 'requests/' + r.id);
  });

  test('with tasks from the phone off, approval on the phone works as it always did, except for an access a phone task asked for or joined', async () => {
    const url = await fresh();
    app.fake.script([
      { match: 'customer file', text: 'I could not run the command.', denials: [{ tool_name: 'Bash' }] },
      { match: 'look it up', text: 'I could not search.', denials: [{ tool_name: 'WebSearch' }] },
      { match: 'read the page', text: 'I could not read it.', denials: [{ tool_name: 'WebFetch' }] },
    ]);
    // Three accesses wait: one of a task typed at the computer, one of a task from the phone, and one both asked for.
    const typed = await app.run({ bot: 'lupa', task: 'Please look it up, typed at the computer' });
    const own = await askAccess('WebSearch', typed.sessionId);
    const sent = await through(url, 'lupa', 'Export the customer file');
    const phones = await askAccess('Bash', sent.run.sessionId);
    const both = await app.run({ bot: 'lupa', task: 'Please read the page, typed at the computer' });
    const shared = await askAccess('WebFetch', both.sessionId);
    const joining = await through(url, 'lupa', 'Now read the page from the phone');
    const joined = await askAccess('WebFetch', joining.run.sessionId);
    assert.deepEqual([joined.id, joined.computer], [shared.id, true], 'one question for both, and from now on the computer\'s alone');
    assert.deepEqual(await listed(url), [], 'with tasks on none of them is on the phone');
    assert.equal((await app.call('PUT', 'phone-tasks', { on: false })).status, 200);
    // The owner turned tasks off: the phone approves again what the computer's own work asked for.
    assert.deepEqual(await listed(url), [own.id]);
    for (const r of [phones, shared]) assert.equal((await post(url + '/answer', { id: r.id, yes: true })).status, 409, 'what a task from the phone asked for stays at the computer');
    assert.equal((await post(url + '/answer', { id: own.id, yes: true })).status, 200);
    assert.deepEqual([(await request(own.id)).answer, (await request(own.id)).via, (await request(phones.id)).answer, (await request(shared.id)).answer], ['yes', 'phone', '', '']);
    for (const r of [own, phones, shared]) await app.call('DELETE', 'requests/' + r.id);
  });
});

describe('the rest of KodeBots through the door', () => {
  test('no route of the main API, no file and no folder answers there, with tasks on', async () => {
    const url = await fresh();
    const u = new URL(url);
    const { id } = await (await post(`${url}/tasks`, good)).json();
    const inside = u.pathname;
    for (const route of [
      '/api/state', '/api/phone-tasks', '/api/run', '/api/sessions', '/api/notes', '/api/mcps', '/api/settings', '/api/diary',
      `${inside}/state`, `${inside}/sessions`, `${inside}/notes`, `${inside}/mcps`, `${inside}/settings`, `${inside}/run`, `${inside}/history`, `${inside}/files`,
      `${inside}/tasks/../../../api/state`, `${inside}/tasks/..%2f..%2fconfig%2fphone.json`, `${inside}/tasks/%2e%2e/%2e%2e/api/state`, `${inside}/tasks/${id}/../../../../api/state`,
      `${inside}/../../api/state`, `${inside}/tasks/..\\..\\config\\phone-tasks.json`, `${inside}/tasks//config/phone.json`,
      '/config/phone-tasks.json', '/config/phone.json', '/settings.json', '/mcps.json', '/vault/Empresa.md', '/index.html', '/server/api.ts', '/',
    ]) {
      for (const method of ['GET', 'POST']) {
        const res = await rawGet(url, route, { method, headers: method === 'POST' ? JSON_TYPE : {}, body: method === 'POST' ? JSON.stringify(good) : undefined });
        assert.ok(res.status === 404 || res.status === 429, `${method} ${route} -> ${res.status}`);
        assert.equal(res.text, '', `${method} ${route}`);
      }
    }
    assert.equal(kept().length, 1, 'none of them asked for anything');
  });

  test('what the phone is told holds nothing of the computer: no folder, no session, no permission, no connection', async () => {
    const url = await fresh();
    app.fake.script([{ match: 'weekly report', text: 'Here is the report.' }]);
    const { id, run } = await through(url, 'lupa', 'Do the weekly report');
    const texts = [await (await get(url)).text(), await (await get(`${url}/tasks`)).text(), await (await get(`${url}/tasks/${id}`)).text(), await (await get(`${url}/list`)).text()];
    const home = [app.home, app.home.replaceAll('\\', '\\\\'), app.home.replaceAll('\\', '/')];
    for (const [i, text] of texts.entries()) {
      for (const p of home) assert.ok(!text.toLowerCase().includes(p.toLowerCase()), `the data folder, place ${i}`);
      for (const word of [run.sessionId, 'acceptEdits', 'permissionMode', 'mcps', 'claimed', 'started', 'session', 'phone-tasks.json', 'vault-key']) assert.ok(!text.includes(word), `${word}, place ${i}`);
    }
    assert.equal((await (await get(`${url}/tasks/${id}`)).json()).result, 'Here is the report.');
  });

  test('the main server does not answer the address of the door, and the secret is in no answer of it', async () => {
    const url = await fresh();
    const token = url.split('/p/')[1];
    for (const route of [`p/${token}/tasks`, `p/${token}`]) assert.equal((await app.call('GET', route)).status, 404, route);
    const res = await fetch(`${app.url}/p/${token}/tasks`);
    assert.ok(!(res.headers.get('content-type') ?? '').includes('json'), 'the main server has no such data');
    for (const route of ['state', 'phone-tasks', 'requests', 'notices']) assert.ok(!(await app.call('GET', route)).text.includes(token), route);
    assert.ok(!app.diary().includes(token));
  });
});
