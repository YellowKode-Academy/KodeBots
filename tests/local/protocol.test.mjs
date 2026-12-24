// The local media studio as an MCP client sees it: a real child process, real stdio.
// Nothing here needs a model or an extra program, so it runs everywhere and fast.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { modernMeta, startServer } from './client.mjs';

const TOOL_NAMES = ['speak', 'transcribe', 'describe_image', 'make_video', 'status'];

describe('handshake of the revisions that have one (2025-11-25 and earlier)', () => {
  let s;
  before(() => {
    s = startServer();
  });
  after(() => s.close());

  test('before initialize, only ping is answered', async () => {
    const ping = await s.request('ping');
    assert.deepEqual(ping.result, {});
    const early = await s.request('tools/list');
    assert.equal(early.error.code, -32602);
    assert.ok(early.error.data.supported.includes('2025-11-25'));
    assert.ok(early.error.data.supported.includes('2026-07-28'));
  });

  test('initialize answers with the same version, the tools capability and who the server is', async () => {
    const res = await s.initialize('2025-06-18');
    assert.equal(res.jsonrpc, '2.0');
    assert.equal(res.result.protocolVersion, '2025-06-18');
    assert.deepEqual(res.result.capabilities, { tools: { listChanged: false } });
    assert.equal(res.result.serverInfo.name, 'kodebots-media');
    assert.match(res.result.serverInfo.version, /^\d+\.\d+\.\d+$/);
    assert.equal(typeof res.result.instructions, 'string');
    assert.equal('resultType' in res.result, false, 'older revisions get the older result shape');
  });

  test('tools/list describes the five tools with a valid schema each', async () => {
    const res = await s.request('tools/list');
    const tools = res.result.tools;
    assert.deepEqual(tools.map((t) => t.name), TOOL_NAMES);
    for (const tool of tools) {
      assert.match(tool.name, /^[A-Za-z0-9_.-]{1,128}$/);
      assert.ok(tool.description.length > 40, `${tool.name} has a description`);
      assert.equal(typeof tool.title, 'string');
      assert.equal(tool.inputSchema.type, 'object');
      assert.equal(tool.inputSchema.additionalProperties, false);
      assert.equal('run' in tool, false, 'nothing internal leaks into the list');
      const props = tool.inputSchema.properties ?? {};
      for (const name of tool.inputSchema.required ?? []) assert.ok(name in props, `${tool.name}.${name} is described`);
      for (const [name, prop] of Object.entries(props)) {
        assert.ok(['string', 'number', 'array'].includes(prop.type), `${tool.name}.${name} has a type`);
        assert.ok(prop.description.length > 10, `${tool.name}.${name} has a description`);
      }
    }
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    assert.deepEqual(byName.speak.inputSchema.required, ['text', 'output']);
    assert.deepEqual(byName.speak.inputSchema.properties.language.enum, ['pt', 'en', 'es']);
    assert.deepEqual(byName.transcribe.inputSchema.required, ['file']);
    assert.deepEqual(byName.describe_image.inputSchema.required, ['file']);
    assert.deepEqual(byName.make_video.inputSchema.required, ['images', 'output']);
    assert.deepEqual(byName.make_video.inputSchema.properties.orientation.enum, ['vertical', 'horizontal']);
    assert.equal(byName.make_video.inputSchema.properties.images.items.required[0], 'file');
    assert.equal(byName.status.annotations.readOnlyHint, true);
    assert.equal(byName.describe_image.annotations.readOnlyHint, true);
  });

  test('ping, unknown method, unknown tool and broken arguments', async () => {
    assert.deepEqual((await s.request('ping')).result, {});
    assert.equal((await s.request('resources/list')).error.code, -32601);
    const unknown = await s.request('tools/call', { name: 'delete_everything', arguments: {} });
    assert.equal(unknown.error.code, -32602);
    assert.match(unknown.error.message, /Unknown tool: delete_everything/);
    assert.equal((await s.request('tools/call', { arguments: {} })).error.code, -32602);
    assert.equal((await s.request('tools/call', { name: 'speak', arguments: 'text' })).error.code, -32602);
    assert.equal((await s.request('tools/call', { name: 'speak', arguments: ['a'] })).error.code, -32602);
  });

  test('a problem with what the model sent is a tool result with isError, not a protocol error', async () => {
    const res = await s.call('speak', {});
    assert.equal(res.response.error, undefined);
    assert.equal(res.isError, true);
    assert.match(res.text, /"text" is missing/);
    assert.equal(res.response.result.content[0].type, 'text');
  });

  test('a line that is not JSON gets a parse error and the server keeps working', async () => {
    s.raw('{"jsonrpc":"2.0","id":77,"method":"ping"');
    const err = await s.next((m) => m.error?.code === -32700);
    assert.equal(err.jsonrpc, '2.0');
    assert.equal('id' in err, false);
    assert.deepEqual((await s.request('ping')).result, {});
  });

  test('other broken messages are refused one by one', async () => {
    const before = s.messages.length;
    s.raw('[{"jsonrpc":"2.0","id":1,"method":"ping"}]');
    s.raw('"hello"');
    s.raw('{"id":5,"method":"ping"}');
    s.raw('{"jsonrpc":"2.0","id":null,"method":"ping"}');
    s.raw('{"jsonrpc":"2.0","id":9}');
    // Lines are handled in order, so once this ping is answered the five above were too.
    assert.deepEqual((await s.request('ping')).result, {});
    const errors = s.messages.slice(before);
    assert.equal(errors.length, 5);
    for (const m of errors) assert.equal(m.error.code, -32600);
    assert.equal(errors.filter((m) => !('id' in m)).length, 4, 'no id could be read from four of them');
    assert.equal(errors.filter((m) => m.id === 9).length, 1);
    assert.equal((await s.request('tools/list', 'not-an-object')).error.code, -32602);
  });

  test('notifications and stray responses get no answer; Windows line endings are fine', async () => {
    const before = s.lines.length;
    s.notify('notifications/initialized');
    s.notify('notifications/cancelled', { requestId: 123456, reason: 'never existed' });
    s.notify('notifications/whatever');
    s.raw('{"jsonrpc":"2.0","id":1,"result":{}}');
    s.raw('');
    s.raw('{"jsonrpc":"2.0","id":"crlf","method":"ping"}\r');
    const res = await s.next((m) => m.id === 'crlf');
    assert.deepEqual(res.result, {});
    assert.equal(s.lines.length - before, 1, 'exactly one line came back');
  });

  test('nothing but protocol messages was written to stdout', () => {
    assert.ok(s.lines.length > 10);
    for (const line of s.lines) {
      const m = JSON.parse(line);
      assert.equal(m.jsonrpc, '2.0');
      assert.ok('result' in m || 'error' in m || typeof m.method === 'string');
    }
  });
});

describe('version negotiation', () => {
  test('an unknown version in initialize is answered with the newest handshake version', async () => {
    const s = startServer();
    try {
      const res = await s.initialize('1999-01-01');
      assert.equal(res.result.protocolVersion, '2025-11-25');
      const old = await s.initialize('2024-11-05');
      assert.equal(old.result.protocolVersion, '2024-11-05');
      assert.equal((await s.request('initialize', {})).error.code, -32602);
    } finally {
      await s.close();
    }
  });
});

describe('revision 2026-07-28: no handshake, every request carries its version', () => {
  let s;
  before(() => {
    s = startServer();
  });
  after(() => s.close());

  test('server/discover says which versions and abilities exist', async () => {
    const res = await s.request('server/discover', { _meta: modernMeta() });
    assert.equal(res.result.resultType, 'complete');
    assert.ok(res.result.supportedVersions.includes('2026-07-28'));
    assert.ok(res.result.supportedVersions.includes('2025-11-25'));
    assert.deepEqual(res.result.capabilities, { tools: { listChanged: false } });
    assert.equal(res.result._meta['io.modelcontextprotocol/serverInfo'].name, 'kodebots-media');
    assert.equal(typeof res.result.ttlMs, 'number');
    assert.ok(['public', 'private'].includes(res.result.cacheScope));
  });

  test('tools/list and tools/call work without any initialize', async () => {
    const list = await s.request('tools/list', { _meta: modernMeta() });
    assert.equal(list.result.resultType, 'complete');
    assert.deepEqual(list.result.tools.map((t) => t.name), TOOL_NAMES);
    assert.equal(typeof list.result.ttlMs, 'number');
    assert.equal(list.result.cacheScope, 'public');
    const call = await s.request('tools/call', { name: 'speak', arguments: {}, _meta: modernMeta() });
    assert.equal(call.result.resultType, 'complete');
    assert.equal(call.result.isError, true);
    assert.equal(call.result._meta['io.modelcontextprotocol/serverInfo'].name, 'kodebots-media');
  });

  test('a version the server does not speak is refused with the list of the ones it does', async () => {
    const res = await s.request('tools/list', { _meta: modernMeta('1900-01-01') });
    assert.equal(res.error.code, -32022);
    assert.equal(res.error.data.requested, '1900-01-01');
    assert.ok(res.error.data.supported.includes('2026-07-28'));
  });

  test('a request without the required metadata is refused', async () => {
    const noMeta = await s.request('tools/list', {});
    assert.equal(noMeta.error.code, -32602);
    const noCaps = await s.request('tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } });
    assert.equal(noCaps.error.code, -32602);
    const unknown = await s.request('tools/call', { name: 'nope', arguments: {}, _meta: modernMeta() });
    assert.equal(unknown.error.code, -32602);
    assert.equal((await s.request('prompts/list', { _meta: modernMeta() })).error.code, -32601);
  });
});

describe('leaving', () => {
  test('the server exits by itself when its input is closed', async () => {
    const s = startServer();
    await s.initialize();
    assert.equal(await s.close(), 0);
  });

  test('answers already on their way are not lost when the input closes right after the question', async () => {
    const s = startServer();
    s.child.stdin.write('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}\n{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n');
    assert.equal(await s.close(), 0);
    const ids = s.lines.map((l) => JSON.parse(l).id);
    assert.deepEqual(ids, [1, 2]);
  });

  test('the same request id cannot be used twice at the same time', async () => {
    const s = startServer({ env: { KODEBOTS_OLLAMA_URL: 'http://127.0.0.1:9' } });
    try {
      await s.initialize();
      // Both lines in one write, so the second one is read while the first is still being answered,
      // however fast this computer finds (or does not find) the programs.
      s.raw('{"jsonrpc":"2.0","id":"dup","method":"tools/call","params":{"name":"status","arguments":{}}}\n{"jsonrpc":"2.0","id":"dup","method":"ping"}');
      const refused = await s.next((m) => m.id === 'dup' && m.error);
      assert.equal(refused.error.code, -32600);
    } finally {
      await s.close();
    }
  });
});
