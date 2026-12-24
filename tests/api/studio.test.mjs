// The local studio (voice, transcription, image, video) as the app offers it: its status, the
// preparation the owner asks for, and how a bot receives it as a connection. Nothing is downloaded
// here: uv is made unfindable, so a preparation stops before it reaches the internet.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertClientError, boot } from '../helpers/api/harness.mjs';

const COMMAND = 'kodebots-media --workdir "{botDir}"';
let app;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
  // A file that does not exist: the studio takes the override as given and finds no uv.
  process.env.KODEBOTS_UV = path.join(app.base, 'no-such-uv.exe');
  // A closed local port, so the answer does not depend on an Ollama running on this machine.
  process.env.KODEBOTS_OLLAMA_URL = 'http://127.0.0.1:9';
});
after(async () => {
  delete process.env.KODEBOTS_UV;
  delete process.env.KODEBOTS_OLLAMA_URL;
  await app.close();
});

/** POST studio, read line by line. */
async function prepare(body) {
  const res = await fetch(`${app.url}/api/studio`, { method: 'POST', headers: { Origin: app.url, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const text = await res.text();
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('ndjson')) return { status: res.status, text, json: JSON.parse(text), events: [] };
  return { status: res.status, text, events: text.split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
}

describe('status', () => {
  let res;
  before(async () => {
    res = await app.call('GET', 'studio');
  });

  test('answers with the four abilities', () => {
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.ok, true);
    assert.deepEqual(Object.keys(res.json.abilities).sort(), ['describe_image', 'make_video', 'speak', 'transcribe']);
    for (const [name, a] of Object.entries(res.json.abilities)) {
      assert.equal(typeof a.ready, 'boolean', name);
      assert.ok(Array.isArray(a.missing), name);
      assert.equal(typeof a.downloadBytes, 'number', name);
    }
  });

  test('each ability says what the screen asks the studio to prepare', () => {
    const { speak, transcribe, describe_image, make_video } = res.json.abilities;
    assert.deepEqual([speak.setup, transcribe.setup, describe_image.setup, make_video.setup], ['speak', 'transcribe', 'vision', null]);
  });

  test('a new data folder has no voice and no transcription yet, and says why', () => {
    const { speak, transcribe } = res.json.abilities;
    assert.equal(speak.ready, false);
    assert.equal(transcribe.ready, false);
    assert.ok(speak.missing.includes('uv'), JSON.stringify(speak.missing));
    assert.ok(speak.downloadBytes > 100_000_000, 'the size of the download is told before it starts');
  });

  test('no folder of this computer is in the answer', () => {
    assert.ok(!res.text.toLowerCase().includes(app.home.toLowerCase().replaceAll('\\', '\\\\')), 'data folder');
    assert.ok(!/[A-Za-z]:\\\\/.test(res.text), `no absolute path: ${res.text.slice(0, 300)}`);
    assert.deepEqual(Object.keys(res.json).sort(), ['abilities', 'ok', 'programs']);
    for (const p of Object.values(res.json.programs)) assert.deepEqual(Object.keys(p).sort(), ['found', 'running']);
  });

  test('uv is reported as not found', () => {
    assert.equal(res.json.programs.uv.found, false);
  });
});

describe('preparing', () => {
  test('an unknown thing to prepare is refused', async () => {
    for (const target of ['', 'everything', 'speak; rm -rf', '--status', null, 7]) {
      const res = await app.call('POST', 'studio', { target });
      assertClientError(res, app.home, `target ${JSON.stringify(target)}`);
      assert.equal(res.status, 400);
    }
  });

  test('without uv the preparation ends at once with a plain reason, line by line', async () => {
    const res = await prepare({ target: 'speak' });
    assert.equal(res.status, 200, res.text);
    const last = res.events.at(-1);
    assert.equal(last.step, 'done');
    assert.equal(last.ok, false);
    assert.deepEqual(last.failed, ['speak']);
    const failed = res.events.find((e) => e.step === 'speak');
    assert.equal(failed.ok, false);
    assert.ok(failed.error.length > 10, 'a sentence for the owner');
    assert.ok(!/\n\s+at |node:internal/.test(res.text), 'no stack trace');
  });

  test('a second preparation can start after the first one ended', async () => {
    const res = await prepare({ target: 'transcribe' });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.events.at(-1).failed, ['transcribe']);
  });

  test('a request from another site cannot start a download', async () => {
    const res = await fetch(`${app.url}/api/studio`, { method: 'POST', headers: { Origin: 'https://example.com', 'Content-Type': 'application/json' }, body: JSON.stringify({ target: 'all' }) });
    assert.equal(res.status, 403);
  });
});

describe('as a connection of a bot', () => {
  let saved;
  before(async () => {
    const res = await app.call('POST', 'mcps', { name: 'estudio', label: 'Local studio', icon: '🎙️', type: 'stdio', command: COMMAND, auth: 'none', secrets: {}, bots: ['tinta'] });
    assert.equal(res.status, 200, res.text);
    saved = res.json;
  });

  test('is saved with the short command, not with a folder of this computer', () => {
    assert.equal(saved.command, COMMAND);
    assert.deepEqual(saved.secretKeys, []);
  });

  test('its tools are listed by asking the studio itself, with no model call', async () => {
    const res = await app.call('POST', `mcps/${saved.id}/tools`, {});
    assert.equal(res.status, 200, res.text);
    const names = res.json.tools.map((tool) => tool.name).sort();
    for (const name of ['describe_image', 'make_video', 'speak', 'transcribe']) assert.ok(names.includes(name), `${name} in ${names.join(', ')}`);
    assert.equal(app.fake.calls().length, 0, 'no model call');
  });

  test('the bot receives it started by the same Node, in its own folder, with the data folder and the language', async () => {
    const run = await app.run({ bot: 'tinta', task: 'STUDIO oi' });
    assert.ok(run.events.some((e) => e.t === 'end' || e.t === 'done' || e.t === 'result'), run.text.slice(0, 300));
    const call = app.fake.calls().find((c) => /bots[\\/]tinta$/.test(c.cwd));
    const server = call.mcpConfig.mcpServers.estudio;
    assert.equal(server.command, process.execPath);
    assert.equal(path.basename(server.args[0]), 'media.mjs');
    assert.ok(path.isAbsolute(server.args[0]));
    assert.equal(server.args[1], '--workdir');
    assert.equal(path.resolve(server.args[2]), path.resolve(call.cwd));
    assert.equal(path.resolve(server.env.KODEBOTS_HOME), path.resolve(app.home));
    assert.equal(server.env.KODEBOTS_LOCALE, 'en');
  });

  test('a bot that was not given the studio does not receive it', async () => {
    await app.run({ bot: 'lupa', task: 'STUDIO oi' });
    const call = app.fake.calls().find((c) => /bots[\\/]lupa$/.test(c.cwd));
    assert.equal(call.mcpConfig.mcpServers.estudio, undefined);
  });
});
