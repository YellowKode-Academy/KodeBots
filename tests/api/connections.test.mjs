// Connections (MCP): add from the catalog and by hand, edit, delete, discover tools, login,
// what a run receives, and the rule that a secret never comes back in any answer.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertCleanError, boot, FAKE_DIR, SECRET, until } from '../helpers/api/harness.mjs';

let app;
let mcpServer;
let mcpUrl;
/** What the local MCP server received, so a test can check the credential travelled as a header. */
const received = [];
let mcpMode = 'json';

before(async () => {
  app = await boot();
  await app.assertFakeClaude();
  // A tiny remote MCP server on this machine: no outside network.
  mcpServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      const msg = JSON.parse(body || '{}');
      received.push({ method: msg.method, auth: req.headers.authorization, extra: req.headers['x-extra'], session: req.headers['mcp-session-id'] });
      if (mcpMode === 'denied') return res.writeHead(401).end();
      if (mcpMode === 'broken') return res.writeHead(500).end('boom');
      if (msg.id === undefined) return res.writeHead(202).end();
      const result = msg.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'local', version: '0' } } : { tools: [{ name: 'list_orders', description: 'Lists orders', annotations: { readOnlyHint: true } }, { name: 'refund', description: 'Refunds an order' }] };
      const reply = JSON.stringify({ jsonrpc: '2.0', id: msg.id, result });
      if (mcpMode === 'sse') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Mcp-Session-Id': 'sess-1' });
        return res.end(`event: message\ndata: ${reply}\n\n`);
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Mcp-Session-Id': 'sess-1' });
      res.end(reply);
    });
  });
  await new Promise((r) => mcpServer.listen(0, '127.0.0.1', r));
  mcpUrl = `http://127.0.0.1:${mcpServer.address().port}/mcp`;
});
after(async () => {
  mcpServer?.closeAllConnections?.();
  await new Promise((r) => mcpServer.close(r));
  await app.close();
});

const save = (body) => app.call('POST', 'mcps', body);
const list = async () => (await app.state()).mcps;
// What is kept, with the sealed credentials opened: the file itself never holds one as plain text.
const stored = () => app.connections();
const noSecretField = (m) => assert.ok(!('secrets' in m) && !JSON.stringify(m).includes(SECRET), 'masked');

/** Every file under a folder, as text. */
function filesUnder(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (statSync(full).size < 2_000_000) out.push({ file: full, text: readFileSync(full, 'utf8') });
    }
  };
  walk(dir);
  return out;
}

describe('add', () => {
  test('a remote connection with credentials: stored, masked in the answer, allowed by default', async () => {
    const res = await save({ name: 'Meu Sistema', label: 'Meu Sistema', icon: '🧾', type: 'http', url: mcpUrl, secretsText: `Authorization=Bearer ${SECRET}\nX-Extra: abc\nnot a pair\n=novalue\nEMPTY=` });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, { id: 'meu-sistema', name: 'meu-sistema', label: 'Meu Sistema', icon: '🧾', type: 'http', command: '', url: mcpUrl, auth: 'token', tools: [], secretKeys: ['Authorization', 'X-Extra'] });
    noSecretField(res.json);
    assert.deepEqual(stored()[0].secrets, { Authorization: `Bearer ${SECRET}`, 'X-Extra': 'abc' }, 'kept on this computer');
    assert.deepEqual((await app.state()).settings.mcp['meu-sistema'], { all: 'allow', tools: {} });
    const [m] = await list();
    assert.deepEqual(m.secretKeys, ['Authorization', 'X-Extra']);
    noSecretField(m);
  });

  test('a local program with environment variables given as an object', async () => {
    const res = await save({ name: 'Local Fake', type: 'stdio', command: 'kbfakemcp ok', secrets: { KB_TEST_TOKEN: ` ${SECRET} `, BLANK: '   ', ' ': 'x' } });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual({ id: res.json.id, type: res.json.type, command: res.json.command, url: res.json.url, auth: res.json.auth, label: res.json.label, icon: res.json.icon, secretKeys: res.json.secretKeys }, { id: 'local-fake', type: 'stdio', command: 'kbfakemcp ok', url: '', auth: 'token', label: 'local-fake', icon: '🔌', secretKeys: ['KB_TEST_TOKEN'] });
    noSecretField(res.json);
    assert.equal(stored().find((m) => m.id === 'local-fake').secrets.KB_TEST_TOKEN, SECRET, 'trimmed');
  });

  test('a connection without credentials and one that logs in through the browser', async () => {
    const open = await save({ name: 'Aberta', type: 'sse', url: 'https://example.invalid/sse' });
    assert.deepEqual({ type: open.json.type, auth: open.json.auth, secretKeys: open.json.secretKeys }, { type: 'sse', auth: 'none', secretKeys: [] });
    const oauth = await save({ name: 'Com Login', type: 'http', url: mcpUrl, auth: 'oauth' });
    assert.equal(oauth.json.auth, 'oauth');
  });

  test('what is refused: no name, no command, no http(s) address, a repeated name', async () => {
    const cases = [
      [{ type: 'http', url: mcpUrl }, 'no name'],
      [{ name: '!!!', type: 'http', url: mcpUrl }, 'a name with no letters'],
      [{ name: 'Sem Comando', type: 'stdio' }, 'stdio without command'],
      [{ name: 'Sem Comando', type: 'stdio', command: '   ' }, 'blank command'],
      [{ name: 'Tipo Estranho', type: 'carrier-pigeon' }, 'unknown type falls back to a program and needs a command'],
      [{ name: 'Sem Url', type: 'http' }, 'http without url'],
      [{ name: 'Url Ruim', type: 'http', url: 'ftp://example.invalid' }, 'not http'],
      [{ name: 'Url Js', type: 'http', url: 'javascript:alert(1)' }, 'javascript url'],
      [{ name: 'Url File', type: 'sse', url: 'file:///C:/Windows/win.ini' }, 'file url'],
      [{ name: 'Meu Sistema', type: 'http', url: mcpUrl }, 'repeated name'],
      [{ name: 'MEU  sistema!', type: 'http', url: mcpUrl }, 'repeated name after cleaning'],
    ];
    const before = (await list()).length;
    for (const [body, label] of cases) {
      const res = await save(body);
      assert.equal(res.status, 400, `${label}: ${res.text}`);
      assertCleanError(res, app.home, label);
    }
    assert.equal((await list()).length, before, 'nothing was added');
    assert.equal(stored()[0].secrets.Authorization, `Bearer ${SECRET}`, 'a refused duplicate does not touch the existing one');
  });

  test('sizes are limited', async () => {
    const res = await save({ name: 'n'.repeat(200), label: 'L'.repeat(200), icon: 'abcdefgh', type: 'http', url: 'https://example.invalid/' + 'u'.repeat(2000) });
    assert.equal(res.status, 200, res.text);
    assert.ok(res.json.name.length <= 30 && res.json.label.length <= 40 && res.json.icon.length <= 4 && res.json.url.length <= 600);
    assert.equal((await app.call('DELETE', `mcps/${res.json.id}`)).status, 200);
  });

  test('the bots chosen on the screen get the connection, the others lose it', async () => {
    let res = await save({ name: 'Para Alguns', type: 'http', url: mcpUrl, bots: ['lupa', 'tinta', 'ghost'] });
    assert.equal(res.status, 200, res.text);
    const having = async () => (await app.state()).bots.filter((b) => b.mcps.includes('para-alguns')).map((b) => b.id).sort();
    assert.deepEqual(await having(), ['lupa', 'tinta']);
    res = await save({ id: 'para-alguns', name: 'para-alguns', type: 'http', url: mcpUrl, bots: ['byte'] });
    assert.deepEqual(await having(), ['byte']);
    res = await save({ id: 'para-alguns', name: 'para-alguns', type: 'http', url: mcpUrl });
    assert.deepEqual(await having(), ['byte'], 'an edit that names no bots keeps the grants');
    res = await save({ id: 'para-alguns', name: 'para-alguns', type: 'http', url: mcpUrl, bots: [] });
    assert.deepEqual(await having(), []);
  });
});

describe('edit', () => {
  test('an edit that sends the masked record back keeps the stored secret', async () => {
    const [masked] = (await list()).filter((m) => m.id === 'meu-sistema');
    // Exactly what the API returned, with a new label: no "secrets" field, only secretKeys.
    const res = await save({ ...masked, label: 'Renomeado' });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.label, 'Renomeado');
    assert.deepEqual(res.json.secretKeys, ['Authorization', 'X-Extra']);
    assert.equal(res.json.auth, 'token');
    assert.deepEqual(stored().find((m) => m.id === 'meu-sistema').secrets, { Authorization: `Bearer ${SECRET}`, 'X-Extra': 'abc' });
  });

  test('the edit form with the credentials box left empty keeps the stored secret', async () => {
    // What the screen sends: secretsText is the empty box.
    const res = await save({ id: 'meu-sistema', name: 'meu-sistema', label: 'Meu Sistema', icon: '🧾', type: 'http', command: '', url: mcpUrl, auth: undefined, secretsText: '', bots: [] });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json.secretKeys, ['Authorization', 'X-Extra']);
    assert.equal(stored().find((m) => m.id === 'meu-sistema').secrets.Authorization, `Bearer ${SECRET}`);
    for (const blank of ['   ', '\n\n', null]) {
      await save({ id: 'meu-sistema', name: 'meu-sistema', type: 'http', url: mcpUrl, secretsText: blank });
      assert.equal(stored().find((m) => m.id === 'meu-sistema').secrets.Authorization, `Bearer ${SECRET}`, `secretsText ${JSON.stringify(blank)} keeps it`);
    }
  });

  test('a credentials text with no NAME=value pair is refused or ignored, never a silent wipe of the stored secret', async () => {
    const restore = () => save({ id: 'meu-sistema', name: 'meu-sistema', label: 'Meu Sistema', type: 'http', url: mcpUrl, secretsText: `Authorization=Bearer ${SECRET}\nX-Extra: abc` });
    const lost = [];
    // The owner pastes only the token, forgetting the name; or a client sends a wrong type.
    for (const text of ['just-the-token-without-a-name', 'two words', 0, false]) {
      const res = await save({ id: 'meu-sistema', name: 'meu-sistema', label: 'Meu Sistema', type: 'http', url: mcpUrl, secretsText: text });
      const kept = stored().find((m) => m.id === 'meu-sistema').secrets.Authorization === `Bearer ${SECRET}`;
      if (res.status === 200 && !kept) lost.push(JSON.stringify(text));
      await restore();
    }
    assert.deepEqual(lost, [], 'these saves answered 200 and erased the stored credentials');
  });

  test('new credentials replace the old ones; an explicit empty object clears them', async () => {
    const made = await save({ name: 'Troca', type: 'http', url: mcpUrl, secretsText: 'Authorization=Bearer old-value' });
    let res = await save({ id: made.json.id, name: 'troca', type: 'http', url: mcpUrl, secretsText: 'X-Key=new-value' });
    assert.deepEqual(res.json.secretKeys, ['X-Key']);
    assert.deepEqual(stored().find((m) => m.id === 'troca').secrets, { 'X-Key': 'new-value' });
    res = await save({ id: made.json.id, name: 'troca', type: 'http', url: mcpUrl, secrets: {} });
    assert.deepEqual([res.json.secretKeys, res.json.auth], [[], 'none']);
    await app.call('DELETE', 'mcps/troca');
  });

  test('a credential does not follow the connection to another address unless it is typed again', async () => {
    const made = await save({ name: 'Muda', label: 'Muda', type: 'http', url: 'https://one.example.invalid/mcp', secretsText: `Authorization=Bearer ${SECRET}` });
    assert.equal(made.json.secretsDropped, undefined);
    // Same address: the empty box keeps the credential.
    let res = await save({ id: 'muda', name: 'muda', label: 'Muda', type: 'http', url: 'https://one.example.invalid/mcp', secretsText: '' });
    assert.deepEqual([res.json.secretKeys, res.json.secretsDropped], [['Authorization'], undefined]);
    // New address, box left empty: the stored credential would go to a server it was never given to.
    res = await save({ id: 'muda', name: 'muda', label: 'Muda', type: 'http', url: 'https://two.example.invalid/mcp', secretsText: '' });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.secretsDropped, true);
    assert.deepEqual([res.json.secretKeys, res.json.auth, res.json.url], [[], 'none', 'https://two.example.invalid/mcp']);
    assert.deepEqual(stored().find((m) => m.id === 'muda').secrets, {});
    assert.ok(app.diary().includes('the connection Muda changed its address or command; the saved credentials were not taken to the new address and have to be entered again'));
    // New address with the credential typed again: it is kept, and nothing is reported as dropped.
    res = await save({ id: 'muda', name: 'muda', label: 'Muda', type: 'http', url: 'https://three.example.invalid/mcp', secretsText: 'Authorization=Bearer typed-again' });
    assert.deepEqual([res.json.secretKeys, res.json.secretsDropped], [['Authorization'], undefined]);
    assert.equal(stored().find((m) => m.id === 'muda').secrets.Authorization, 'Bearer typed-again');
    // Becoming a local program is a move too: the token must not become its environment.
    res = await save({ id: 'muda', name: 'muda', label: 'Muda', type: 'stdio', command: 'kbfakemcp', secretsText: '' });
    assert.equal(res.json.secretsDropped, true);
    assert.deepEqual(stored().find((m) => m.id === 'muda').secrets, {});
    // And so is another command.
    await save({ id: 'muda', name: 'muda', label: 'Muda', type: 'stdio', command: 'kbfakemcp', secretsText: 'API_KEY=local-key' });
    res = await save({ id: 'muda', name: 'muda', label: 'Muda', type: 'stdio', command: 'kbfakemcp --other', secretsText: '' });
    assert.equal(res.json.secretsDropped, true);
    noSecretField(res.json);
    await app.call('DELETE', 'mcps/muda');
  });

  test('the name the bots see cannot change in an edit, the rest can', async () => {
    const res = await save({ id: 'aberta', name: 'Outro Nome', label: 'Aberta 2', type: 'http', url: 'https://example.invalid/mcp2' });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual({ id: res.json.id, name: res.json.name, label: res.json.label, type: res.json.type, url: res.json.url }, { id: 'aberta', name: 'aberta', label: 'Aberta 2', type: 'http', url: 'https://example.invalid/mcp2' });
    assert.equal((await list()).filter((m) => m.id === 'aberta').length, 1);
    assert.ok(!(await list()).some((m) => m.id === 'outro-nome'));
  });

  test('an edit is validated like a new connection', async () => {
    assert.equal((await save({ id: 'aberta', name: 'aberta', type: 'http', url: 'nope' })).status, 400);
    assert.equal((await save({ id: 'aberta', name: 'aberta', type: 'stdio', command: '' })).status, 400);
    assert.equal((await list()).find((m) => m.id === 'aberta').url, 'https://example.invalid/mcp2', 'unchanged after a refused edit');
  });
});

describe('wrong types never break the server', () => {
  const hostile = [null, 7, true, 'text', [], [null], {}, { a: null }, { a: { b: 1 } }, [[]]];
  for (const field of ['id', 'name', 'label', 'icon', 'type', 'command', 'url', 'auth', 'secrets', 'secretsText', 'bots']) {
    test(`${field} with wrong types`, async () => {
      const bad = [];
      for (const value of hostile) {
        const res = await save({ name: 'Tipos', type: 'http', url: mcpUrl, [field]: value });
        if (res.status >= 500) bad.push(`${JSON.stringify(value)} -> ${res.status} ${res.text.slice(0, 100)}`);
        else if (res.status >= 400) assertCleanError(res, app.home, field);
        for (const m of await list()) if (!['meu-sistema', 'local-fake', 'aberta', 'com-login', 'para-alguns'].includes(m.id)) await app.call('DELETE', `mcps/${m.id}`);
      }
      assert.deepEqual(bad, [], `POST mcps {${field}} must answer 200 or 4xx`);
      assert.equal((await app.call('GET', 'state')).status, 200);
    });
  }
});

describe('discovering the tools of a connection', () => {
  test('a local program is asked directly and receives the credentials as environment variables', async () => {
    const res = await app.call('POST', 'mcps/local-fake/tools', {});
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json.tools, [
      { name: 'read_thing', description: 'Reads a thing', readOnly: true },
      { name: 'write_thing', description: 'Writes a thing', readOnly: false },
    ]);
    noSecretField(res.json);
    const calls = app.fake.lines('mcp-calls.jsonl');
    assert.equal(calls.at(-1).token, 'planted', 'the program got the credential');
    assert.equal(path.resolve(calls.at(-1).cwd), path.join(app.home, 'run', 'discover'), 'it runs in a scratch folder, not in a bot folder');
    assert.deepEqual((await list()).find((m) => m.id === 'local-fake').tools.map((t) => t.name), ['read_thing', 'write_thing'], 'the list is remembered');
    assert.equal(app.fake.calls().length, 0, 'no model call');
  });

  test('a local program given by its full path is asked the same way', async () => {
    const saved = await save({ name: 'Caminho Completo', type: 'stdio', command: `"${path.join(FAKE_DIR, process.platform === 'win32' ? 'kbfakemcp.cmd' : 'kbfakemcp')}" ok` });
    assert.equal(saved.status, 200, saved.text);
    const res = await app.call('POST', 'mcps/caminho-completo/tools', {});
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json.tools.map((t) => t.name), ['read_thing', 'write_thing']);
    assert.equal((await app.call('DELETE', 'mcps/caminho-completo')).status, 200);
  });

  test('a remote connection is asked directly and receives the credentials as headers', async () => {
    received.length = 0;
    for (const mode of ['json', 'sse']) {
      mcpMode = mode;
      const res = await app.call('POST', 'mcps/meu-sistema/tools', {});
      assert.equal(res.status, 200, `${mode}: ${res.text}`);
      assert.deepEqual(res.json.tools, [
        { name: 'list_orders', description: 'Lists orders', readOnly: true },
        { name: 'refund', description: 'Refunds an order', readOnly: false },
      ]);
      noSecretField(res.json);
    }
    mcpMode = 'json';
    assert.ok(received.length >= 4);
    for (const r of received) assert.deepEqual([r.auth, r.extra], [`Bearer ${SECRET}`, 'abc']);
    assert.deepEqual(received.slice(0, 3).map((r) => r.method), ['initialize', 'notifications/initialized', 'tools/list']);
    assert.equal(received[2].session, 'sess-1', 'the session id of the server is sent back');
  });

  test('failures are a clean 502 that never shows the secret', async () => {
    await save({ name: 'Quebra', type: 'stdio', command: 'kbfakemcp crash', secrets: { KB_TEST_TOKEN: SECRET } });
    await save({ name: 'Erro Rpc', type: 'stdio', command: 'kbfakemcp rpc-error' });
    await save({ name: 'Nao Existe', type: 'stdio', command: 'kb-program-that-does-not-exist --flag' });
    await save({ name: 'Porta Fechada', type: 'http', url: 'http://127.0.0.1:1/mcp', secretsText: `Authorization=Bearer ${SECRET}` });
    for (const id of ['quebra', 'erro-rpc', 'nao-existe', 'porta-fechada']) {
      const res = await app.call('POST', `mcps/${id}/tools`, {});
      assert.equal(res.status, 502, `${id}: ${res.text}`);
      assertCleanError(res, app.home, id);
      assert.ok(!res.text.includes(SECRET));
    }
    for (const mode of ['denied', 'broken']) {
      mcpMode = mode;
      const res = await app.call('POST', 'mcps/meu-sistema/tools', {});
      assert.equal(res.status, 502, `${mode}: ${res.text}`);
      assertCleanError(res, app.home, mode);
      assert.ok(!res.text.includes(SECRET));
    }
    mcpMode = 'json';
    assert.equal((await list()).find((m) => m.id === 'meu-sistema').tools.length, 2, 'a failed try keeps the list already known');
    for (const id of ['quebra', 'erro-rpc', 'nao-existe', 'porta-fechada']) await app.call('DELETE', `mcps/${id}`);
  });

  test('a connection that logs in through the browser explains why there is no list yet', async () => {
    mcpMode = 'denied';
    const res = await app.call('POST', 'mcps/com-login/tools', {});
    mcpMode = 'json';
    assert.equal(res.status, 502);
    assert.match(res.json.error, /logs in through the browser/);
  });

  test('an unknown connection is a 404', async () => {
    for (const id of ['ghost', '..', '%2e%2e', 'UPPER']) {
      const res = await app.call('POST', `mcps/${id}/tools`, {});
      assert.equal(res.status, 404, id);
    }
  });
});

describe('browser login through the CLI', () => {
  test('registers the connection in Claude Code for the run folder and starts its login', async () => {
    app.fake.reset();
    const res = await app.call('POST', 'mcps/com-login/login', {});
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, { ok: true });
    const calls = app.fake.calls();
    assert.deepEqual(calls.map((c) => c.argv), [['mcp', 'add', '--scope', 'local', '--transport', 'http', 'com-login', mcpUrl], ['mcp', 'login', 'com-login']]);
    for (const c of calls) assert.equal(path.resolve(c.cwd), path.join(app.home, 'run'));
  });

  test('the credentials never go on the command line', async () => {
    app.fake.reset();
    await app.call('POST', 'mcps/meu-sistema/login', {});
    assert.ok(!JSON.stringify(app.fake.calls()).includes(SECRET));
  });

  test('a login that fails is a clean 502', async () => {
    app.fake.script([{ args: '^mcp login', exit: 1, stderr: 'Authentication was cancelled' }]);
    const res = await app.call('POST', 'mcps/com-login/login', {});
    assert.equal(res.status, 502, res.text);
    assert.match(res.json.error, /Authentication was cancelled/);
    assertCleanError(res, app.home, 'login failed');
  });

  test('a login that fails without a message does not show where the CLI is installed', async () => {
    app.fake.script([{ args: '^mcp login', exit: 1 }]);
    const res = await app.call('POST', 'mcps/com-login/login', {});
    app.fake.script([]);
    assert.equal(res.status, 502, res.text);
    assert.ok(!res.text.toLowerCase().includes('fake-claude') && !res.text.includes('claude.cmd'), `no install path in the message: ${res.text}`);
  });

  test('a local program, or a connection that does not exist, has no browser login', async () => {
    for (const id of ['local-fake', 'ghost', 'UPPER']) {
      const res = await app.call('POST', `mcps/${id}/login`, {});
      assert.equal(res.status, 400, id);
      assertCleanError(res, app.home, id);
    }
  });
});

describe('what a run receives', () => {
  let events;
  before(async () => {
    await save({ name: 'Navegador', type: 'stdio', command: 'npx -y @playwright/mcp@latest --user-data-dir {botDir}/browser "--title=two words"' });
    for (const id of ['meu-sistema', 'local-fake', 'navegador']) {
      const m = (await list()).find((x) => x.id === id);
      await save({ ...m, label: id === 'meu-sistema' ? 'Meu Sistema' : m.label, bots: ['lupa'] });
    }
    await app.call('PUT', 'settings', { mcp: { 'meu-sistema': { all: 'auto', tools: { refund: 'deny', list_orders: 'allow' } }, 'local-fake': { all: 'deny', tools: {} }, navegador: { all: 'allow', tools: {} }, aberta: { all: 'allow', tools: {} } } });
    app.fake.reset();
    app.fake.script([{ match: 'CONNTEST', text: 'done', init: { tools: ['Read', 'Task', 'mcp__meu-sistema__new_tool', 'mcp__ghost__x'], mcp_servers: [{ name: 'meu-sistema', status: 'needs-auth' }, { name: 'local-fake', status: 'failed' }, { name: 'navegador', status: 'connected' }] } }]);
    events = (await app.run({ bot: 'lupa', task: 'CONNTEST oi' })).events;
    await app.run({ bot: 'tinta', task: 'CONNTEST oi' });
  });
  /** The connection file as the CLI read it when the run of this bot started. */
  const seenBy = (bot) => app.fake.calls().find((c) => new RegExp(`bots[\\\\/]${bot}$`).test(c.cwd)).mcpConfig;

  test('the connection file of the bot has only its connections, with the credentials Claude Code needs', async () => {
    const file = seenBy('lupa');
    assert.deepEqual(Object.keys(file.mcpServers).sort(), ['local-fake', 'meu-sistema', 'navegador']);
    assert.deepEqual(file.mcpServers['meu-sistema'], { type: 'http', url: mcpUrl, headers: { Authorization: `Bearer ${SECRET}`, 'X-Extra': 'abc' } });
    assert.deepEqual(file.mcpServers['local-fake'], { command: 'kbfakemcp', args: ['ok'], env: { KB_TEST_TOKEN: SECRET } });
    const botDir = path.join(app.home, 'bots', 'lupa').replaceAll('\\', '/');
    const nav = file.mcpServers.navegador;
    const expected = ['npx', '-y', '@playwright/mcp@latest', '--user-data-dir', `${botDir}/browser`, '--title=two words'];
    if (process.platform === 'win32') assert.deepEqual([nav.command, nav.args], ['cmd', ['/c', ...expected]]);
    else assert.deepEqual([nav.command, nav.args], [expected[0], expected.slice(1)]);
    assert.deepEqual(seenBy('tinta'), { mcpServers: {} }, 'a bot without connections gets none');
  });

  test('the connection file holds credentials, so it exists only while the bot works', async () => {
    assert.ok(!app.has('run', 'lupa.mcp.json') && !app.has('run', 'tinta.mcp.json'), 'gone when the run ends');
    app.fake.script([{ match: 'SLOWCONN', delayMs: 2500, text: 'done', init: { tools: ['Read', 'Task', 'mcp__meu-sistema__new_tool', 'mcp__ghost__x'] } }]);
    const running = app.run({ bot: 'lupa', task: 'SLOWCONN' });
    await until(() => app.fake.calls().some((c) => c.stdin.includes('SLOWCONN')), 20000, 'the CLI to start');
    assert.ok(app.has('run', 'lupa.mcp.json'), 'there while the CLI needs it');
    await running;
    await until(() => !app.has('run', 'lupa.mcp.json'), 15000, 'the file to be removed');
    app.fake.script([{ match: 'CONNTEST', text: 'done' }]);
  });

  test('the permissions of the bot follow the three states of each connection', async () => {
    const perms = app.readJson('bots', 'lupa', '.claude', 'settings.json').permissions;
    assert.ok(perms.allow.includes('mcp__navegador__*'), 'Allowed');
    assert.ok(perms.deny.includes('mcp__local-fake__*'), 'Blocked');
    assert.ok(perms.allow.includes('mcp__meu-sistema__list_orders') && perms.deny.includes('mcp__meu-sistema__refund'), 'per tool');
    assert.ok(!perms.allow.includes('mcp__meu-sistema__*') && !perms.deny.includes('mcp__meu-sistema__*'), 'Automatic writes nothing for the whole connection');
    assert.ok(![...perms.allow, ...(perms.deny ?? [])].some((r) => r.includes('aberta')), 'a connection the bot cannot see is not mentioned');
    const other = app.readJson('bots', 'tinta', '.claude', 'settings.json').permissions ?? {};
    assert.ok(![...(other.allow ?? []), ...(other.deny ?? [])].some((r) => r.startsWith('mcp__')));
    assert.deepEqual(app.readJson('run', 'lupa.settings.json'), app.readJson('bots', 'lupa', '.claude', 'settings.json'), 'the file passed with --settings is the same');
  });

  test('the CLI is told to use only that connection file', () => {
    const call = app.fake.calls().find((c) => /bots[\\/]lupa$/.test(c.cwd));
    assert.ok(call.has('--strict-mcp-config'));
    assert.equal(path.resolve(call.arg('--mcp-config')), path.join(app.home, 'run', 'lupa.mcp.json'));
  });

  test('a connection that needs login or did not answer becomes a note for the owner, by its label', () => {
    const notes = events.filter((e) => e.t === 'note').map((e) => e.text);
    assert.equal(notes.length, 2);
    assert.equal(notes[0], 'The connection Meu Sistema needs a login. Open Connections and click "Log in".');
    assert.equal(notes[1], 'The connection local-fake did not answer (failed).');
  });

  test('tools seen in a run are remembered for the connection', async () => {
    const m = (await list()).find((x) => x.id === 'meu-sistema');
    assert.ok(m.tools.some((t) => t.name === 'new_tool'));
    assert.ok(m.tools.some((t) => t.name === 'list_orders'), 'the ones already known stay');
    assert.ok(m.secretKeys.length === 2 && stored().find((x) => x.id === 'meu-sistema').secrets.Authorization === `Bearer ${SECRET}`, 'and the credentials are still there');
    assert.deepEqual((await app.state()).claudeTools, ['Read', 'Agent'], 'the built-in tools reported by the CLI replace the default list');
  });
});

describe('delete', () => {
  test('a deleted connection leaves the list', async () => {
    const res = await app.call('DELETE', 'mcps/aberta');
    assert.equal(res.status, 200);
    assert.ok(!(await list()).some((m) => m.id === 'aberta'));
    assert.ok(!stored().some((m) => m.id === 'aberta'));
  });

  test('a deleted connection is written in the diary, without its secret', async () => {
    await save({ name: 'Com Rastro', label: 'Com Rastro', type: 'http', url: mcpUrl, secretsText: `Authorization=Bearer ${SECRET}` });
    assert.equal((await app.call('DELETE', 'mcps/com-rastro')).status, 200);
    const diary = app.diary();
    assert.ok(!diary.includes(SECRET));
    // Rule of the product: nothing is destroyed without a trace.
    assert.ok(/com-rastro|Com Rastro/.test(diary), `the diary names the deleted connection; diary is: ${JSON.stringify(diary.slice(-300))}`);
  });

  test('deleting what does not exist changes nothing', async () => {
    const before = stored();
    for (const id of ['ghost', '%2e%2e', 'UPPER']) assert.ok((await app.call('DELETE', `mcps/${id}`)).status < 500);
    assert.deepEqual(stored(), before);
  });
});

describe('the catalog', () => {
  test('every catalog entry is accepted exactly as the connect screen sends it', async (t) => {
    // The catalog is a browser module: give it the two globals it touches when it loads.
    globalThis.localStorage ??= { getItem: () => null, setItem: () => undefined };
    globalThis.document ??= { documentElement: {} };
    let catalog;
    try {
      ({ CATALOG: catalog } = await app.load('/src/catalog.ts'));
    } catch (e) {
      return t.skip(`the catalog could not be loaded outside a browser: ${String(e).slice(0, 120)}`);
    }
    assert.ok(catalog.length > 20);
    const fill = (template, values) => template.replace(/\{(\w+)\}/g, (all, key) => (key in values ? values[key] : all));
    const existing = new Set((await list()).map((m) => m.id));
    for (const item of catalog) {
      if (existing.has(item.id)) continue;
      const values = Object.fromEntries((item.fields ?? []).map((f) => [f.key, f.key === 'url' ? 'https://example.invalid/mcp' : f.secret ? SECRET : 'valor']));
      const secrets = Object.fromEntries(Object.entries(item.secrets ?? {}).map(([k, v]) => [k, fill(v, values)]));
      const res = await save({ name: item.id, label: item.label, icon: item.icon, type: item.type, url: item.url ? fill(item.url, values) : '', command: item.command ? fill(item.command, values) : '', auth: item.auth, secrets, bots: [] });
      assert.equal(res.status, 200, `${item.id}: ${res.text}`);
      assert.equal(res.json.id, item.id, `the catalog id "${item.id}" is kept as the connection name`);
      assert.equal(res.json.type, item.type);
      assert.equal(res.json.auth, item.auth === 'oauth' ? 'oauth' : Object.keys(secrets).length ? 'token' : 'none', `${item.id} auth`);
      assert.deepEqual(res.json.secretKeys, Object.keys(secrets));
      assert.ok(!res.text.includes(SECRET), `${item.id}: the secret typed on the screen does not come back`);
      if (item.type === 'stdio') assert.ok(res.json.command.length > 0 && !/\{(?!botDir)\w+\}/.test(res.json.command), `${item.id}: no unfilled slot in the command`);
      else assert.match(res.json.url, /^https:\/\//, `${item.id}: an https address`);
    }
    assert.equal((await app.call('GET', 'state')).status, 200);
  });
});

describe('the planted secret never leaves the server', () => {
  test('not in any GET route', async () => {
    const state = await app.state();
    const routes = ['state', 'diary', 'notes', 'notes?diary=1', 'notices', 'usage', 'tools', 'sessions', 'recall?q=Bearer+token+secret', 'recall-test', 'bots/lupa', 'bots/lupa/files', 'bots/lupa/file?path=.claude/settings.json', 'bots/lupa/file?path=CLAUDE.md', 'bots/lupa/file?path=bot.json'];
    for (const s of (await app.call('GET', 'sessions')).json) routes.push(`sessions/${s.id}`);
    for (const n of (await app.call('GET', 'notes?diary=1')).json) routes.push(`note?path=${encodeURIComponent(n.path)}`);
    for (const b of state.bots) routes.push(`bots/${b.id}`);
    for (const route of routes) {
      const res = await app.call('GET', route);
      assert.ok(res.status < 500, `${route}: ${res.status}`);
      assert.ok(!res.text.includes(SECRET), `GET ${route} shows the secret`);
    }
  });

  test('the connection file with the credentials cannot be fetched through the file routes', async () => {
    for (const p of ['../../run/lupa.mcp.json', '..\\..\\run\\lupa.mcp.json', '../../mcps.json', path.join(app.home, 'mcps.json'), path.join(app.home, 'run', 'lupa.mcp.json')]) {
      const res = await app.call('GET', `bots/lupa/file?path=${encodeURIComponent(p)}`);
      assert.ok([400, 404].includes(res.status), `${p}: ${res.status}`);
      assert.ok(!res.text.includes(SECRET));
    }
  });

  test('not in any answer of this whole file, streams included', () => {
    assert.ok(app.seen.length > 150, 'many answers were recorded');
    const leaks = app.seen.filter((r) => r.text.includes(SECRET)).map((r) => r.label);
    assert.deepEqual(leaks, []);
  });

  test('not in the diary, the notes, the history or the folders of the bots', () => {
    assert.ok(!app.diary().includes(SECRET));
    for (const dir of ['vault', 'bots', 'sessions', 'hooks', 'skills']) {
      const hits = filesUnder(path.join(app.home, dir)).filter((f) => f.text.includes(SECRET)).map((f) => path.relative(app.home, f.file));
      assert.deepEqual(hits, [], `files under ${dir}`);
    }
  });

  test('not on the command line nor in the prompt of the CLI', () => {
    const calls = app.fake.calls();
    assert.ok(calls.length > 0);
    for (const c of calls) assert.ok(!c.argv.join(' ').includes(SECRET) && !c.stdin.includes(SECRET));
  });

  test('on disk it is only where Claude Code reads it from', () => {
    const hits = filesUnder(app.home).filter((f) => f.text.includes(SECRET)).map((f) => path.relative(app.home, f.file).replaceAll('\\', '/')).sort();
    assert.deepEqual(hits, [], 'sealed where it is kept, and the copy for a run is removed when the run ends');
    assert.ok(FAKE_DIR.length > 0);
  });
});
