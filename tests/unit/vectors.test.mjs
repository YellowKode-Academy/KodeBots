// server/vectors.ts: the search by meaning. The model runs in Ollama on this computer; here a
// small local server plays Ollama, so no test downloads a model or leaves this machine.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, afterEach, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';

let app;
let v;
/** What the fake Ollama does on each route; a test replaces what it needs. */
let routes = {};
let hits = [];
let ollama;
let ollamaUrl;
before(async () => {
  app = await startApp();
  v = await app.load('/server/vectors.ts');
  ollama = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
      hits.push({ url: req.url, body });
      const route = routes[req.url];
      if (!route) return res.writeHead(404).end();
      route(body, res);
    });
  });
  await new Promise((r) => ollama.listen(0, '127.0.0.1', r));
  ollamaUrl = `http://127.0.0.1:${ollama.address().port}`;
});
after(async () => {
  delete process.env.KODEBOTS_OLLAMA_URL;
  await new Promise((r) => ollama.close(r));
  await app.close();
});
afterEach(() => {
  routes = {};
  hits = [];
});

const json = (value) => (_, res) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
const chunk = (source, title, text) => ({ source, title, text });
const vec = (...n) => Float32Array.from(n);
const indexFile = () => path.join(mkdtempSync(path.join(tmpdir(), 'kodebots-vectors-')), 'config', 'vectors.json');
/** A made-up model: each text becomes a direction chosen by the words it holds. */
const byWords = (table) => async (texts) => texts.map((t) => {
  const hit = Object.entries(table).find(([word]) => t.includes(word));
  return hit ? vec(...hit[1]) : vec(0, 0, 1);
});

describe('pure pieces', () => {
  test('cosine of unit vectors: 1 for the same direction, 0 for unrelated, -1 for opposite', () => {
    assert.equal(v.cosine(vec(1, 0), vec(1, 0)), 1);
    assert.equal(v.cosine(vec(1, 0), vec(0, 1)), 0);
    assert.equal(v.cosine(vec(1, 0), vec(-1, 0)), -1);
    assert.equal(v.cosine(vec(1, 0, 0), vec(1, 0)), 1, 'the shorter length is used');
  });

  test('fusion adds 1/(60+position) per list, so an item found by both lists comes first', () => {
    const fused = v.fuse([['a', 'b', 'c'], ['c', 'a']]);
    assert.equal(fused.get('a'), 1 / 61 + 1 / 62);
    assert.equal(fused.get('b'), 1 / 62);
    assert.equal(fused.get('c'), 1 / 63 + 1 / 61);
    const order = [...fused].sort((x, y) => y[1] - x[1]).map(([id]) => id);
    assert.deepEqual(order, ['a', 'c', 'b']);
    assert.equal(v.fuse([]).size, 0);
    assert.equal(v.fuse([['a']], 10).get('a'), 1 / 11);
  });

  test('the key of a piece changes with its note, title or text, and with nothing else', () => {
    const a = chunk('Notas/x.md', 'T', 'texto');
    assert.equal(v.chunkKey(a), v.chunkKey({ ...a }));
    assert.match(v.chunkKey(a), /^[0-9a-f]{20}$/);
    for (const other of [{ ...a, source: 'Notas/y.md' }, { ...a, title: 'U' }, { ...a, text: 'texto.' }]) assert.notEqual(v.chunkKey(a), v.chunkKey(other));
  });

  test('question and passage carry the labels the model was trained with, and long text is cut', () => {
    assert.equal(v.asQuery('como devolver?'), 'task: search result | query: como devolver?');
    assert.equal(v.asPassage(chunk('s', 'Política', 'corpo')), 'title: Política | text: corpo');
    assert.equal(v.asPassage(chunk('s', '', 'corpo')), 'title: none | text: corpo');
    assert.equal(v.asQuery('x'.repeat(5000)).length, 'task: search result | query: '.length + 2000);
    assert.equal(v.asPassage(chunk('s', 't', 'x'.repeat(5000))).length, 'title: t | text: '.length + 2000);
  });

  test('joining the two searches says which one found each piece', () => {
    const [a, b, c] = [chunk('a', 'A', '1'), chunk('b', 'B', '2'), chunk('c', 'C', '3')];
    const found = v.hybrid([{ chunk: a, score: 9 }, { chunk: b, score: 4 }], [{ chunk: b, sim: 0.8 }, { chunk: c, sim: 0.6 }], 5);
    assert.deepEqual(found.map((f) => [f.chunk.source, f.by, f.sim]), [['b', 'both', 0.8], ['a', 'words', undefined], ['c', 'meaning', 0.6]]);
    assert.ok(found[0].score > found[1].score && found[1].score > found[2].score);
    assert.equal(v.hybrid([{ chunk: a, score: 1 }, { chunk: b, score: 1 }], [{ chunk: c, sim: 0.9 }], 2).length, 2, 'cut to k');
    assert.deepEqual(v.hybrid([], [], 5), []);
    assert.deepEqual(v.hybrid([{ chunk: a, score: 2 }], [], 5).map((f) => f.by), ['words'], 'without the model the keyword search is all there is');
  });
});

describe('the index of the notes', () => {
  const notes = [chunk('Notas/Politica.md', 'Reembolso', 'devolvemos o dinheiro em 7 dias'), chunk('Notas/Horario.md', 'Horário', 'abrimos das 9h às 18h'), chunk('Notas/Frete.md', 'Frete', 'entrega em 3 dias úteis')];
  const model = byWords({ dinheiro: [1, 0, 0], abrimos: [0, 1, 0] });

  test('each piece is computed once, kept in a file, and found again by a later start', async () => {
    const file = indexFile();
    const index = new v.VectorIndex(file);
    assert.equal(await index.covered(notes), 0);
    const asked = [];
    const steps = [];
    await index.refresh(notes, async (texts) => (asked.push(texts), model(texts)), (done, total) => steps.push([done, total]));
    assert.deepEqual(asked, [notes.map(v.asPassage)]);
    assert.deepEqual(steps, [[3, 3]]);
    assert.equal(await index.covered(notes), 3);
    const stored = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(stored.model, v.EMBED_MODEL);
    assert.equal(Object.keys(stored.v).length, 3);
    assert.ok(!readFileSync(file, 'utf8').includes('dinheiro'), 'the index holds numbers, not the text of the notes');

    const later = new v.VectorIndex(file);
    assert.equal(await later.covered(notes), 3);
    await later.refresh(notes, async () => assert.fail('nothing is missing: the model must not be asked'));
  });

  test('a changed note is computed again and a note that is gone leaves the index', async () => {
    const file = indexFile();
    const index = new v.VectorIndex(file);
    await index.refresh(notes, model);
    const edited = [notes[0], { ...notes[1], text: 'abrimos das 8h às 17h' }];
    const asked = [];
    await index.refresh(edited, async (texts) => (asked.push(...texts), model(texts)));
    assert.deepEqual(asked, [v.asPassage(edited[1])]);
    assert.equal(Object.keys(JSON.parse(readFileSync(file, 'utf8')).v).length, 2);
    assert.equal(await index.covered(notes), 1, 'only the untouched note is still there');
  });

  test('the nearest pieces come best first, each with how alike it is', async () => {
    const index = new v.VectorIndex(indexFile());
    await index.refresh(notes, model);
    const near = await index.nearest(notes, vec(0.8, 0.6, 0), 2);
    assert.deepEqual(near.map((n) => n.chunk.title), ['Reembolso', 'Horário']);
    assert.ok(Math.abs(near[0].sim - 0.8) < 1e-6 && Math.abs(near[1].sim - 0.6) < 1e-6);
    assert.deepEqual(await index.nearest([chunk('x', 'not indexed', 'y')], vec(1, 0, 0), 5), []);
  });

  test('the model is asked in groups of 16, and a group that fails keeps what was already done', async () => {
    const file = indexFile();
    const many = Array.from({ length: 40 }, (_, i) => chunk(`Notas/n${i}.md`, `N${i}`, `texto ${i}`));
    const sizes = [];
    const index = new v.VectorIndex(file);
    await index.refresh(many, async (texts) => {
      sizes.push(texts.length);
      return sizes.length === 3 ? null : texts.map(() => vec(1, 0, 0));
    });
    assert.deepEqual(sizes, [16, 16, 8]);
    assert.equal(await index.covered(many), 32, 'the last group failed; the first two stay');
    await index.refresh(many, async (texts) => texts.map(() => vec(1, 0, 0)));
    assert.equal(await new v.VectorIndex(file).covered(many), 40);
  });

  test('two refreshes asked at the same moment are one piece of work', async () => {
    const index = new v.VectorIndex(indexFile());
    let calls = 0;
    const slow = async (texts) => (calls++, await new Promise((r) => setTimeout(r, 30)), model(texts));
    await Promise.all([index.refresh(notes, slow), index.refresh(notes, slow)]);
    assert.equal(calls, 1);
  });

  test('an index made by another model, or a damaged file, is ignored and not trusted', async () => {
    for (const content of [JSON.stringify({ model: 'another-model', dims: 256, v: { abc: 'AAAA' } }), '{broken', JSON.stringify({ model: v.EMBED_MODEL, dims: 3, v: { abc: 'AAAA' } })]) {
      const file = indexFile();
      const index = new v.VectorIndex(file);
      await index.refresh(notes, model);
      writeFileSync(file, content, 'utf8');
      assert.equal(await new v.VectorIndex(file).covered(notes), 0, content.slice(0, 30));
    }
  });

  test('with nothing to index no file is written', async () => {
    const file = indexFile();
    await new v.VectorIndex(file).refresh([], model);
    assert.equal(existsSync(file), false);
  });
});

describe('talking to Ollama', () => {
  test('the status says whether Ollama answers and whether it has the model, whatever the tag', async () => {
    process.env.KODEBOTS_OLLAMA_URL = ollamaUrl;
    routes['/api/tags'] = json({ models: [{ name: 'llava:latest' }] });
    assert.deepEqual(await v.meaningStatus(true), { local: true, running: true, model: false });
    routes['/api/tags'] = json({ models: [{ name: 'llava:latest' }, { name: `${v.EMBED_MODEL}:latest` }] });
    assert.deepEqual(await v.meaningStatus(true), { local: true, running: true, model: true });
    routes['/api/tags'] = json({ models: [{ name: `${v.EMBED_MODEL}-big:latest` }] });
    assert.equal((await v.meaningStatus(true)).model, false, 'a model with a longer name is another model');
    routes['/api/tags'] = (_, res) => res.writeHead(500).end();
    assert.deepEqual(await v.meaningStatus(true), { local: true, running: false, model: false });
  });

  test('the status is remembered for a moment, unless a fresh one is asked for', async () => {
    process.env.KODEBOTS_OLLAMA_URL = ollamaUrl;
    routes['/api/tags'] = json({ models: [] });
    await v.meaningStatus(true);
    hits = [];
    await v.meaningStatus();
    await v.meaningStatus();
    assert.equal(hits.length, 0);
    await v.meaningStatus(true);
    assert.equal(hits.length, 1);
  });

  test('a closed port is "not running", with no error', async () => {
    process.env.KODEBOTS_OLLAMA_URL = 'http://127.0.0.1:9';
    assert.deepEqual(await v.meaningStatus(true), { local: true, running: false, model: false });
    assert.equal(await v.embed(['x'], 2000), null);
  });

  test('an Ollama on another machine is never asked: the notes do not leave this computer', async () => {
    for (const url of ['http://ollama.example.com:11434', 'http://192.168.0.50:11434', 'not a url']) {
      process.env.KODEBOTS_OLLAMA_URL = url;
      assert.equal(v.ollamaIsLocal(), false, url);
      assert.deepEqual(await v.meaningStatus(true), { local: false, running: false, model: false });
      assert.equal(await v.embed(['texto de uma nota']), null);
      assert.equal(await v.pullModel(() => assert.fail('no download')), false);
    }
    for (const url of ['http://127.0.0.1:11434', 'http://localhost:11434/', 'http://[::1]:11434']) {
      process.env.KODEBOTS_OLLAMA_URL = url;
      assert.equal(v.ollamaIsLocal(), true, url);
    }
    assert.equal(hits.length, 0);
  });

  test('vectors are asked for in one call, cut to 256 numbers and brought back to length one', async () => {
    process.env.KODEBOTS_OLLAMA_URL = ollamaUrl;
    const long = Array.from({ length: 768 }, (_, i) => (i < 2 ? [3, 4][i] : i < 256 ? 0 : 7));
    routes['/api/embed'] = json({ embeddings: [long, [0, 2]] });
    const out = await v.embed(['um', 'dois']);
    assert.deepEqual(hits[0].body, { model: v.EMBED_MODEL, input: ['um', 'dois'], truncate: true });
    assert.equal(out[0].length, 256);
    assert.ok(Math.abs(out[0][0] - 0.6) < 1e-6 && Math.abs(out[0][1] - 0.8) < 1e-6, 'the numbers after the 256th do not count');
    assert.deepEqual([...out[1]], [0, 1]);
  });

  test('an answer that is not what was asked for is refused whole', async () => {
    process.env.KODEBOTS_OLLAMA_URL = ollamaUrl;
    routes['/api/embed'] = json({ embeddings: [[1, 0]] });
    assert.equal(await v.embed(['um', 'dois']), null, 'one vector for two texts');
    routes['/api/embed'] = json({ error: 'model not found' });
    assert.equal(await v.embed(['um']), null);
    routes['/api/embed'] = (_, res) => res.writeHead(500).end('boom');
    assert.equal(await v.embed(['um']), null);
    routes['/api/embed'] = (_, res) => res.writeHead(200).end('not json');
    assert.equal(await v.embed(['um']), null);
    hits = [];
    assert.equal(await v.embed([]), null);
    assert.equal(hits.length, 0, 'nothing to compute, nothing asked');
  });

  test('the download reports how far it went and only ends well on "success"', async () => {
    process.env.KODEBOTS_OLLAMA_URL = ollamaUrl;
    const lines = (...evs) => (_, res) => res.writeHead(200, { 'Content-Type': 'application/x-ndjson' }).end(evs.map((e) => JSON.stringify(e)).join('\n') + '\n');
    routes['/api/pull'] = lines({ status: 'pulling manifest' }, { status: 'pulling abc', total: 1000, completed: 250 }, { status: 'pulling abc', total: 1000, completed: 1000 }, { status: 'success' });
    const steps = [];
    assert.equal(await v.pullModel((done, total) => steps.push([done, total])), true);
    assert.deepEqual(steps, [[250, 1000], [1000, 1000]]);
    assert.deepEqual(hits[0].body, { model: v.EMBED_MODEL });

    routes['/api/pull'] = lines({ status: 'pulling abc', total: 1000, completed: 250 });
    assert.equal(await v.pullModel(() => {}), false, 'the stream ended without "success"');
    routes['/api/pull'] = lines({ error: 'pull model manifest: file does not exist' });
    assert.equal(await v.pullModel(() => {}), false);
    routes['/api/pull'] = (_, res) => res.writeHead(500).end();
    assert.equal(await v.pullModel(() => {}), false);
  });

  test('a download the owner stops ends quietly', async () => {
    process.env.KODEBOTS_OLLAMA_URL = ollamaUrl;
    routes['/api/pull'] = (_, res) => {
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      res.write(JSON.stringify({ status: 'pulling abc', total: 1000, completed: 10 }) + '\n');
    };
    const stop = new AbortController();
    const done = v.pullModel(() => stop.abort(), stop.signal);
    assert.equal(await done, false);
  });
});
