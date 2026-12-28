// What a bot asks the owner (an access, a helping hand) is kept by the server, so the card is
// still there after the page reloads, and can be answered on the phone. The phone page is a
// second door: off by default, one page and two calls, all behind a secret in the address.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import { assertClientError, boot } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
});
after(() => app.close());

const ask = (body) => app.call('POST', 'requests', body);
const open = async () => (await app.call('GET', 'requests')).json;
const access = (over = {}) => ({ kind: 'access', bot: 'lupa', what: 'WebSearch', label: 'Search the web', title: 'Allow "Search the web"?', detail: 'I tried and was refused.', ...over });
const clear = async () => {
  for (const r of await open()) await app.call('DELETE', `requests/${r.id}`);
};

describe('a request is kept until it is carried out', () => {
  test('an access request is stored with the bot, the thing asked for and the work to pick up again', async () => {
    await clear();
    const session = randomUUID();
    const res = await ask(access({ session, taskId: 't12345678' }));
    assert.equal(res.status, 200, res.text);
    const made = res.json;
    assert.match(made.id, /^r[0-9a-f-]{12}$/);
    assert.deepEqual({ ...made, id: '', created: 0 }, {
      id: '', kind: 'access', bot: 'lupa', botName: 'Lupa', title: 'Allow "Search the web"?', detail: 'I tried and was refused.', yes: 'Approve', no: 'Deny', created: 0, answer: '', via: '', what: 'WebSearch', label: 'Search the web', resumes: [{ session, taskId: 't12345678' }],
    });
    assert.deepEqual(await open(), [made], 'a page that reloads finds it again');
    assert.deepEqual(app.readJson('config', 'requests.json'), [made], 'kept where no bot writes');
  });

  test('two tasks refused the same thing are one question, and both are picked up again', async () => {
    await clear();
    const [s1, s2] = [randomUUID(), randomUUID()];
    const first = (await ask(access({ session: s1 }))).json;
    const second = (await ask(access({ session: s2, title: 'another wording' }))).json;
    assert.equal(second.id, first.id);
    assert.deepEqual(second.resumes, [{ session: s1, taskId: '' }, { session: s2, taskId: '' }]);
    assert.equal((await ask(access({ session: s2 }))).json.resumes.length, 2, 'the same task asking twice is not added twice');
    assert.equal((await open()).length, 1);
    const other = (await ask(access({ what: 'Bash', label: 'Run commands' }))).json;
    assert.notEqual(other.id, first.id, 'another tool is another question');
    const otherBot = (await ask(access({ bot: 'tinta' }))).json;
    assert.notEqual(otherBot.id, first.id, 'another bot is another question');
  });

  test('a help request keeps the reason, what to do and the buttons the bot screen chose', async () => {
    await clear();
    const session = randomUUID();
    const made = (await ask({ kind: 'help', bot: 'tinta', title: 'The site asks for a login', detail: 'Log in and tell me.', yes: 'Done, go on', no: 'Not now', session })).json;
    assert.equal(made.kind, 'help');
    assert.deepEqual([made.yes, made.no, made.what, made.botName], ['Done, go on', 'Not now', '', 'Tinta']);
    const again = (await ask({ kind: 'help', bot: 'tinta', title: 'The site asks for a login', detail: 'Log in and tell me.', session })).json;
    assert.notEqual(again.id, made.id, 'help requests are never merged: each one is a different moment');
  });

  test('what is not a valid request is refused', async () => {
    await clear();
    for (const [body, status] of [
      [access({ bot: 'no-such-bot' }), 404],
      [access({ what: '' }), 400],
      [access({ what: 'Bash(rm -rf /)' }), 400],
      [access({ what: '../../config' }), 400],
    ]) {
      const res = await ask(body);
      assert.equal(res.status, status, JSON.stringify(body).slice(0, 80));
      assertClientError(res, app.home);
    }
    assert.deepEqual(await open(), []);
    assert.equal((await ask(access({ what: 'x'.repeat(200) }))).json.what.length, 160, 'a very long name is cut');
  });

  test('a session or a task id that is not one is dropped, never stored as it came', async () => {
    await clear();
    const made = (await ask(access({ session: '../../../etc/passwd', taskId: 'a b; rm' }))).json;
    assert.deepEqual(made.resumes, [{ session: '', taskId: '' }]);
  });

  test('long texts are cut, and the list never grows without end', async () => {
    await clear();
    const made = (await ask({ kind: 'help', bot: 'lupa', title: 'T'.repeat(900), detail: 'D'.repeat(5000), yes: 'Y'.repeat(200), no: 'N'.repeat(200) })).json;
    assert.deepEqual([made.title.length, made.detail.length, made.yes.length, made.no.length], [400, 1200, 60, 60]);
    for (let i = 0; i < 70; i++) await ask({ kind: 'help', bot: 'lupa', title: `help ${i}` });
    const list = await open();
    assert.ok(list.length <= 61, `kept ${list.length}`);
    assert.equal(list.at(-1).title, 'help 69', 'the newest ones stay');
  });
});

describe('answering', () => {
  test('the answer is recorded once, written to the diary, and the request waits to be carried out', async () => {
    await clear();
    const made = (await ask(access())).json;
    const res = await app.call('POST', `requests/${made.id}`, { yes: true });
    assert.equal(res.status, 200, res.text);
    const [now] = await open();
    assert.deepEqual([now.answer, now.via], ['yes', 'screen']);
    assert.match(app.diary(), /\*\*owner\*\* answered the request from Lupa \("Allow "Search the web"\?"\): Approve/);
    const twice = await app.call('POST', `requests/${made.id}`, { yes: false });
    assert.equal(twice.status, 409);
    assert.equal((await open())[0].answer, 'yes', 'the first answer stands');
  });

  test('an answer must be yes or no, and must name a request that exists', async () => {
    await clear();
    const made = (await ask(access())).json;
    for (const body of [{}, { yes: 'true' }, { yes: 1 }, { yes: null }]) assert.equal((await app.call('POST', `requests/${made.id}`, body)).status, 400, JSON.stringify(body));
    assert.equal((await app.call('POST', 'requests/r000000000000', { yes: true })).status, 409);
    assert.equal((await open())[0].answer, '');
  });

  test('only one page takes an answered request away: two open windows do the work once', async () => {
    await clear();
    const made = (await ask(access({ session: randomUUID() }))).json;
    await app.call('POST', `requests/${made.id}`, { yes: true });
    const [a, b] = await Promise.all([app.call('DELETE', `requests/${made.id}`), app.call('DELETE', `requests/${made.id}`)]);
    assert.deepEqual([a.json.taken, b.json.taken].sort(), [false, true]);
    const winner = a.json.taken ? a.json : b.json;
    assert.equal(winner.request.answer, 'yes');
    assert.equal(winner.request.what, 'WebSearch');
    assert.deepEqual((a.json.taken ? b.json : a.json).request, null);
    assert.deepEqual(await open(), []);
  });

  test('a new question about the same thing can be asked after the old one was answered', async () => {
    await clear();
    const first = (await ask(access())).json;
    await app.call('POST', `requests/${first.id}`, { yes: false });
    const second = (await ask(access())).json;
    assert.notEqual(second.id, first.id);
    assert.equal(second.answer, '');
  });

  test('a request older than a week is forgotten', async () => {
    await clear();
    const made = (await ask(access())).json;
    const { writeFileSync } = await import('node:fs');
    const path = await import('node:path');
    writeFileSync(path.join(app.home, 'config', 'requests.json'), JSON.stringify([{ ...made, created: Date.now() - 8 * 86_400_000 }]), 'utf8');
    assert.deepEqual(await open(), []);
    assert.equal((await app.call('POST', `requests/${made.id}`, { yes: true })).status, 409);
  });
});

describe('the phone page', () => {
  const phone = async () => (await app.call('GET', 'phone')).json;
  const get = (url, headers = {}) => fetch(url, { headers });
  const post = (url, body, headers = { 'Content-Type': 'application/json' }) => fetch(url, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });

  test('it is off until the owner turns it on', async () => {
    assert.equal((await app.state()).settings.phone, false);
    assert.deepEqual(await phone(), { on: false, running: false, url: '', qr: [] });
    assert.equal((await app.call('POST', 'phone', {})).status, 400, 'no address to renew while it is off');
    assert.equal(app.has('config', 'phone.json'), false);
  });

  test('turning it on opens the door, gives an address with a secret and its QR code, and is written to the diary', async () => {
    const res = await app.call('PUT', 'settings', { phone: true });
    assert.equal(res.status, 200, res.text);
    const p = await phone();
    assert.equal(p.on, true);
    assert.equal(p.running, true);
    assert.match(p.url, /^http:\/\/127\.0\.0\.1:\d+\/p\/[0-9a-f]{32}$/);
    assert.ok(p.qr.length >= 21 && p.qr.every((row) => row.length === p.qr.length && /^[01]+$/.test(row)), 'a square drawing');
    const saved = app.readJson('config', 'phone.json');
    assert.equal(p.url, `http://127.0.0.1:${saved.port}/p/${saved.token}`);
    assert.match(app.diary(), /phone/i);
    assert.ok(!JSON.stringify(await app.state()).includes(saved.token), 'the secret is only given to the screen that shows the code');
  });

  test('the page lists what waits, with nothing a bot wrote turned into markup', async () => {
    await clear();
    const made = (await ask({ kind: 'help', bot: 'lupa', title: '<img src=x onerror=alert(1)>', detail: '</script><script>alert(2)</script>', session: randomUUID() })).json;
    const { url } = await phone();
    const page = await get(url);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(page.headers.get('content-type'), /text\/html/);
    const csp = page.headers.get('content-security-policy');
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'nonce-[A-Za-z0-9+/=]+'/);
    const scripts = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src')) ?? '';
    assert.ok(!scripts.includes('unsafe-inline') && !scripts.includes('unsafe-eval') && !scripts.includes('*'), 'no script runs without the nonce');
    assert.equal(page.headers.get('x-frame-options'), 'DENY');
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
    assert.ok(!html.includes('onerror=alert') && !html.includes('alert(2)'), 'the requests are not in the page: they come as data');
    assert.ok(!html.includes(app.home) && !html.includes('requests.json'));

    const list = await (await get(`${url}/list`)).json();
    assert.deepEqual(list, [{ id: made.id, who: 'Lupa needs you', title: '<img src=x onerror=alert(1)>', detail: '</script><script>alert(2)</script>', yes: 'Approve', no: 'Deny' }]);
    assert.deepEqual(Object.keys(list[0]).sort(), ['detail', 'id', 'no', 'title', 'who', 'yes'], 'no session, no tool name, nothing else leaves');
  });

  test('an answer on the phone is the same answer: recorded once, said in the diary, taken by the screen', async () => {
    await clear();
    const made = (await ask(access({ session: randomUUID() }))).json;
    const { url } = await phone();
    const res = await post(`${url}/answer`, { id: made.id, yes: true });
    assert.equal(res.status, 200);
    const [now] = await open();
    assert.deepEqual([now.answer, now.via], ['yes', 'phone']);
    assert.match(app.diary(), /\*\*owner\*\* answered the request from Lupa \("Allow "Search the web"\?"\) on the phone: Approve/);
    assert.equal((await post(`${url}/answer`, { id: made.id, yes: false })).status, 409, 'answered already');
    assert.equal((await app.call('POST', `requests/${made.id}`, { yes: false })).status, 409, 'and the screen cannot answer again');
    assert.deepEqual(await (await get(`${url}/list`)).json(), [], 'an answered request leaves the phone');
    assert.equal((await app.call('DELETE', `requests/${made.id}`)).json.taken, true);
  });

  test('the door knows one page and two calls, and nothing else of KodeBots', async () => {
    const { url } = await phone();
    const base = url.replace(/\/p\/.*$/, '');
    for (const route of ['/', '/api/state', '/api/requests', '/p', '/p/', `${url.slice(base.length)}/list/extra`, `${url.slice(base.length)}/state`, `${url.slice(base.length)}/../../api/state`, '/index.html', '/config/requests.json']) {
      const res = await get(base + route);
      assert.equal(res.status, 404, route);
      assert.equal(await res.text(), '', `${route}: an empty answer, no hint`);
    }
    assert.equal((await fetch(`${url}/list`, { method: 'POST' })).status, 404);
    assert.equal((await fetch(url, { method: 'DELETE' })).status, 404);
    assert.equal((await fetch(`${url}/answer`)).status, 404, 'answering is a POST');
    // What a phone browser asks for on its own is not a guess at the secret: the owner is not locked out.
    for (let i = 0; i < 15; i++) assert.equal((await get(`${base}/favicon.ico`)).status, 404);
    assert.equal((await get(url)).status, 200);
  });

  test('a bad answer is refused: wrong type of body, not JSON, missing fields, too long, another site', async () => {
    await clear();
    const made = (await ask(access())).json;
    const { url } = await phone();
    assert.equal((await post(`${url}/answer`, `id=${made.id}&yes=true`, { 'Content-Type': 'application/x-www-form-urlencoded' })).status, 415);
    assert.equal((await post(`${url}/answer`, JSON.stringify({ id: made.id, yes: true }), { 'Content-Type': 'text/plain' })).status, 415, 'a form of another site cannot post JSON as text');
    assert.equal((await post(`${url}/answer`, '{broken')).status, 400);
    assert.equal((await post(`${url}/answer`, { id: made.id })).status, 400);
    assert.equal((await post(`${url}/answer`, { id: made.id, yes: 'yes' })).status, 400);
    assert.equal((await post(`${url}/answer`, { id: 7, yes: true })).status, 400);
    assert.equal((await post(`${url}/answer`, { id: made.id, yes: true, pad: 'x'.repeat(3000) })).status, 413);
    assert.equal((await post(`${url}/answer`, { id: made.id, yes: true }, { 'Content-Type': 'application/json', Origin: 'https://evil.example' })).status, 403);
    assert.equal((await post(`${url}/answer`, { id: made.id, yes: true }, { 'Content-Type': 'application/json', Origin: 'null' })).status, 403);
    assert.equal((await open())[0].answer, '', 'none of those answered anything');
    assert.equal((await post(`${url}/answer`, { id: made.id, yes: false }, { 'Content-Type': 'application/json', Origin: new URL(url).origin })).status, 200, 'the page itself may answer');
  });

  test('a new address makes the old one stop working at once', async () => {
    const before = await phone();
    const res = await app.call('POST', 'phone', {});
    assert.equal(res.status, 200, res.text);
    const now = await phone();
    assert.notEqual(now.url, before.url);
    assert.match(now.url, /\/p\/[0-9a-f]{32}$/);
    assert.equal((await get(before.url)).status, 404);
    assert.equal((await get(`${before.url}/list`)).status, 404);
    assert.equal((await get(now.url)).status, 200);
    assert.equal(app.readJson('config', 'phone.json').token, now.url.split('/p/')[1]);
  });

  test('the secret of the address never reaches the diary or a response of the main API', async () => {
    const token = (await phone()).url.split('/p/')[1];
    assert.ok(!app.diary().includes(token));
    for (const route of ['state', 'requests', 'notices']) assert.ok(!(await app.call('GET', route)).text.includes(token), route);
  });

  test('the door does not answer the browser API, and the browser API does not answer the phone address', async () => {
    const { url } = await phone();
    const token = url.split('/p/')[1];
    assert.equal((await fetch(`${app.url}/p/${token}/list`)).status === 200 && ((await fetch(`${app.url}/p/${token}/list`)).headers.get('content-type') ?? '').includes('json'), false, 'the main server has no such route');
    assert.equal((await app.call('GET', `p/${token}/list`)).status, 404);
  });

  test('ten wrong guesses from the same address make every other wrong guess wait, and the right secret goes on answering', async () => {
    // A door opened again starts with no guesses counted.
    await app.call('PUT', 'settings', { phone: false });
    await app.call('PUT', 'settings', { phone: true });
    const { url } = await phone();
    const base = url.replace(/\/p\/.*$/, '');
    for (let i = 0; i < 10; i++) assert.equal((await get(`${base}/p/${'0'.repeat(31)}${i}`)).status, 404);
    assert.equal((await get(`${base}/p/${'f'.repeat(32)}`)).status, 429);
    // The pause is for wrong guesses only: the owner is not shut out by another device behind the same router, nor by a page left open on an old address.
    assert.equal((await get(url)).status, 200);
    assert.equal((await get(`${url}/list`)).status, 200);
    assert.equal((await get(`${base}/p/${'e'.repeat(32)}/list`)).status, 429, 'and the guesser still waits');
  });

  test('turning it off closes the door; turning it on again keeps the same address', async () => {
    const before = await phone();
    assert.equal((await app.call('PUT', 'settings', { phone: false })).status, 200);
    assert.deepEqual(await phone(), { on: false, running: false, url: '', qr: [] });
    await assert.rejects(fetch(before.url), 'nothing listens there any more');
    assert.equal((await app.call('PUT', 'settings', { phone: true })).status, 200);
    const now = await phone();
    assert.equal(now.url.split('/p/')[1], before.url.split('/p/')[1], 'the page saved on the phone keeps working');
    // A fresh door forgot the wrong guesses of the test above.
    assert.equal((await get(now.url)).status, 200);
    await app.call('PUT', 'settings', { phone: false });
  });

  test('a Host header of another site is not a way in', async () => {
    await app.call('PUT', 'settings', { phone: true });
    const { url } = await phone();
    const u = new URL(url);
    const status = await new Promise((resolve, reject) => {
      const req = http.request({ host: u.hostname, port: u.port, method: 'POST', path: `${u.pathname}/answer`, headers: { Host: 'evil.example', Origin: 'http://127.0.0.1:' + u.port, 'Content-Type': 'application/json' } }, (res) => (res.resume(), resolve(res.statusCode)));
      req.on('error', reject);
      req.end(JSON.stringify({ id: 'r000000000000', yes: true }));
    });
    assert.equal(status, 403, 'the origin must be the very host the request was sent to');
    await app.call('PUT', 'settings', { phone: false });
  });
});
