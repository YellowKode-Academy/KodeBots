// Search by meaning through the API. A small local server plays Ollama: it "downloads" the model
// when asked and turns each text into a direction chosen by the subject, so the tests can tell a
// match by meaning from a match by words without any real model.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import { boot, skipStarterSkills, until } from '../helpers/api/harness.mjs';

/** Subjects of the made-up model: a text about one of them points the same way as the others about it. */
const SUBJECTS = [
  [/reembolso|devolu|dinheiro de volta|money back|refund/i, 0],
  [/hor[aá]rio|abrimos|que horas|opening/i, 1],
  [/frete|entrega|shipping/i, 2],
];
/** A text about no subject gets a direction of its own (from its hash), far from every other text. */
function direction(text) {
  const v = new Array(3 + 64).fill(0);
  const subject = SUBJECTS.find(([re]) => re.test(text));
  if (subject) v[subject[1]] = 1;
  else v[3 + (createHash('sha1').update(text).digest()[0] % 64)] = 1;
  return v;
}

let app;
let ollama;
const seen = { embed: [], pull: 0, hosts: new Set() };
let hasModel = false;
let pullFails = false;
before(async () => {
  ollama = http.createServer((req, res) => {
    seen.hosts.add(req.socket.remoteAddress);
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
      const json = (v) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(v));
      if (req.url === '/api/tags') return json({ models: hasModel ? [{ name: 'embeddinggemma:latest' }] : [] });
      if (req.url === '/api/pull') {
        seen.pull++;
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        if (pullFails) return res.end(JSON.stringify({ error: 'no internet' }) + '\n');
        res.write(JSON.stringify({ status: 'pulling', total: 622, completed: 311 }) + '\n');
        hasModel = true;
        return res.end(JSON.stringify({ status: 'pulling', total: 622, completed: 622 }) + '\n' + JSON.stringify({ status: 'success' }) + '\n');
      }
      if (req.url === '/api/embed') {
        if (!hasModel) return res.writeHead(404).end();
        seen.embed.push(...body.input);
        return json({ embeddings: body.input.map(direction) });
      }
      res.writeHead(404).end();
    });
  });
  await new Promise((r) => ollama.listen(0, '127.0.0.1', r));
  app = await boot({ prepare: skipStarterSkills, ollama: `http://127.0.0.1:${ollama.address().port}` });
  await app.assertFakeClaude();
  await app.call('POST', 'notes', { title: 'Política de Reembolso', text: '# Política de Reembolso\n\nDevolvemos o valor pago em até sete dias corridos, sem perguntas.' });
  await app.call('POST', 'notes', { title: 'Funcionamento', text: '# Funcionamento\n\nAbrimos de segunda a sexta, das nove às dezoito.' });
  await app.call('POST', 'notes', { title: 'Fornecedores', text: '# Fornecedores\n\nLista de parceiros: gráfica Aurora, papelaria Lume.' });
});
after(async () => {
  await app.close();
  await new Promise((r) => ollama.close(r));
});

const meaning = async () => (await app.call('GET', 'meaning')).json;
const search = async (q) => (await app.call('GET', `recall?q=${encodeURIComponent(q)}`)).json;
async function prepare() {
  const res = await fetch(`${app.url}/api/meaning`, { method: 'POST', headers: { Origin: app.url, 'Content-Type': 'application/json' }, body: '{}' });
  const text = await res.text();
  return { status: res.status, text, events: (res.headers.get('content-type') ?? '').includes('ndjson') ? text.split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [] };
}

describe('before the owner prepares it', () => {
  test('the status says what is missing and how big the download is; nothing was downloaded or computed', async () => {
    const m = await meaning();
    assert.deepEqual([m.local, m.running, m.ready, m.indexed], [true, true, false, 0]);
    assert.ok(m.pieces >= 3);
    assert.equal(m.downloadBytes, 622_000_000);
    assert.equal(seen.pull, 0, 'the model is only downloaded when the owner asks');
    assert.equal(seen.embed.length, 0);
  });

  test('the search works by words alone, and says so', async () => {
    const byWord = await search('reembolso');
    assert.equal(byWord[0].title, 'Política de Reembolso');
    assert.ok(byWord.every((h) => h.by === 'words'));
    assert.deepEqual(await search('quero meu dinheiro de volta'), [], 'no word in common: not found yet');
    assert.equal(seen.embed.length, 0, 'no note left for the model');
  });

  test('a task does not make the model download either', async () => {
    app.fake.reset();
    const run = await app.run({ bot: 'lupa', task: 'quero meu dinheiro de volta, como faço?' });
    assert.ok(run.done?.ok, run.text.slice(0, 200));
    assert.equal(seen.pull, 0);
    assert.equal(run.of('recall').length, 0);
  });
});

describe('preparing', () => {
  test('a download that fails says so and leaves everything as it was', async () => {
    pullFails = true;
    const res = await prepare();
    pullFails = false;
    assert.equal(res.status, 200, res.text);
    const done = res.events.at(-1);
    assert.deepEqual([done.step, done.ok], ['done', false]);
    assert.ok(done.error.length > 10);
    assert.equal((await meaning()).ready, false);
  });

  test('the owner asks: the model is downloaded, the notes are read, and the page hears each step', async () => {
    const res = await prepare();
    assert.equal(res.status, 200, res.text);
    const steps = res.events.map((e) => e.step);
    assert.ok(steps.includes('model') && steps.includes('index'), steps.join(','));
    assert.ok(steps.indexOf('model') < steps.indexOf('index'));
    assert.deepEqual(res.events.filter((e) => e.step === 'model').map((e) => [e.done, e.total]), [[311, 622], [622, 622]]);
    const last = res.events.at(-1);
    assert.deepEqual([last.step, last.ok, last.error], ['done', true, undefined]);
    const m = await meaning();
    assert.deepEqual([m.ready, m.downloadBytes], [true, 0]);
    assert.equal(m.indexed, m.pieces);
    assert.ok(app.has('config', 'vectors.json'), 'the numbers are kept where no bot writes');
    assert.ok(!app.read('config', 'vectors.json').includes('Devolvemos'), 'the index holds numbers, not the text of the notes');
    assert.deepEqual([...seen.hosts].every((h) => /127\.0\.0\.1|::1/.test(h)), true);
  });

  test('preparing again downloads nothing and computes nothing that is already there', async () => {
    const [pulls, embeds] = [seen.pull, seen.embed.length];
    const res = await prepare();
    assert.equal(res.events.at(-1).ok, true);
    assert.equal(seen.pull, pulls);
    assert.equal(seen.embed.length, embeds);
  });
});

describe('after it is prepared', () => {
  test('a question with no word in common finds the note about the same subject, marked as found by meaning', async () => {
    const hits = await search('quero meu dinheiro de volta');
    // The earlier task left its own note with these very words; the policy shares none of them.
    const policy = hits.find((h) => h.title === 'Política de Reembolso');
    assert.ok(policy, hits.map((h) => h.title).join(' | '));
    assert.equal(policy.by, 'meaning');
    assert.ok(!hits.some((h) => h.title === 'Fornecedores'), 'an unrelated note is not offered');
  });

  test('a note found by both searches says so and comes first', async () => {
    const hits = await search('reembolso');
    assert.deepEqual([hits[0].title, hits[0].by], ['Política de Reembolso', 'both']);
  });

  test('a word that only one note has is still found by words, as before', async () => {
    const hits = await search('gráfica Aurora');
    assert.equal(hits[0].title, 'Fornecedores');
    assert.equal(hits[0].by, 'words');
  });

  test('a new note is read by itself, without preparing again', async () => {
    await app.call('POST', 'notes', { title: 'Envios', text: '# Envios\n\nO frete é grátis acima de cem reais.' });
    await until(async () => {
      const m = await meaning();
      return m.indexed === m.pieces;
    }, 8000, 'the new note to get its numbers');
    const hits = await search('quanto tempo leva a entrega?');
    assert.equal(hits[0]?.title, 'Envios');
  });

  test('a bot starting a task receives the note that is about the request, even with no shared word', async () => {
    app.fake.reset();
    const run = await app.run({ bot: 'lupa', task: 'a cliente quer o dinheiro de volta' });
    assert.ok(run.done?.ok, run.text.slice(0, 200));
    const [recall] = run.of('recall');
    assert.ok(recall, 'the company memory was consulted');
    assert.ok(recall.sources.some((s) => /Reembolso/.test(s)), recall.sources.join(', '));
    const call = app.fake.calls().find((c) => c.stdin.includes('dinheiro de volta'));
    assert.match(call.stdin, /sete dias corridos/, 'the passage reached the bot');
  });

  test('the question and the notes are sent to the local model with the labels it expects', () => {
    assert.ok(seen.embed.some((t) => t.startsWith('task: search result | query: ')));
    assert.ok(seen.embed.some((t) => /^title: .+ \| text: /.test(t)));
  });

  test('when Ollama stops answering, the search goes back to words without an error', async () => {
    hasModel = false;
    // The status is remembered for a moment; a fresh look is what the screen asks for.
    await meaning();
    const hits = await search('reembolso');
    assert.equal(hits[0].title, 'Política de Reembolso');
    hasModel = true;
    await meaning();
  });
});
