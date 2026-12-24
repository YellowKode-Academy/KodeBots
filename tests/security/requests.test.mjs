// Requests that are not what a route expects must be refused in plain words and change nothing:
// no server error, no erased note, no erased credential.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import { boot, SECRET, sleep, until } from './helpers/harness.mjs';

let app;
before(async () => {
  app = await boot();
});
after(() => app.close());

const page = () => ({ Origin: app.url, 'Content-Type': 'application/json' });
const plain = (res) => {
  assert.equal(typeof res.json?.error, 'string', res.text);
  assert.ok(!/at .*\(|Unexpected token|SyntaxError|ENOENT|[A-Z]:\\/.test(res.json.error), `not a plain sentence: ${res.json.error}`);
};

describe('a body the server cannot read', () => {
  for (const [method, route] of [['POST', 'bots'], ['PUT', 'note'], ['PUT', 'settings'], ['POST', 'mcps'], ['POST', 'run'], ['POST', 'company']]) {
    test(`${method} ${route}: text that is not JSON is refused with 400`, async () => {
      for (const body of ['{"name": "half', '{]', "{'single': 'quotes'}"]) {
        const res = await app.raw(method, route, { headers: page(), body });
        assert.equal(res.status, 400, res.text);
        plain(res);
      }
    });
  }

  test('a body above 1 MB is refused with 413 and nothing of it is kept', async () => {
    const res = await app.call('PUT', 'note', { path: 'Enorme.md', text: 'A'.repeat(1_200_000) });
    assert.equal(res.status, 413, res.text.slice(0, 200));
    plain(res);
    assert.equal(app.has('vault', 'Enorme.md'), false);
    assert.equal((await app.call('GET', 'state')).status, 200, 'the server goes on answering');
  });
});

describe('a note', () => {
  test('a save without a text is refused and the note keeps what it had', async () => {
    assert.equal((await app.call('PUT', 'note', { path: 'Guardada.md', text: 'conteúdo importante' })).status, 200);
    for (const body of [{ path: 'Guardada.md' }, { path: 'Guardada.md', text: null }, { path: 'Guardada.md', text: 5 }, { path: 'Guardada.md', text: ['a'] }]) {
      const res = await app.call('PUT', 'note', body);
      assert.equal(res.status, 400, JSON.stringify(body));
      plain(res);
      assert.equal(app.read('vault', 'Guardada.md'), 'conteúdo importante');
    }
  });

  test('an empty text is still a save: the owner may clear a note', async () => {
    assert.equal((await app.call('PUT', 'note', { path: 'Limpa.md', text: 'algo' })).status, 200);
    assert.equal((await app.call('PUT', 'note', { path: 'Limpa.md', text: '' })).status, 200);
    assert.equal(app.read('vault', 'Limpa.md'), '');
  });

  test('a name the disk refuses is answered in plain words', async () => {
    const res = await app.call('PUT', 'note', { path: `${'n'.repeat(290)}.md`, text: 'x' });
    assert.equal(res.status, 400, res.text);
    plain(res);
  });

  test('two saves of the same note at the same time leave one of the two texts, never a mix', async () => {
    const a = 'A'.repeat(300_000);
    const b = 'B'.repeat(120_000);
    for (let round = 0; round < 4; round++) {
      const both = await Promise.all([app.call('PUT', 'note', { path: 'Disputa.md', text: a }), app.call('PUT', 'note', { path: 'Disputa.md', text: b })]);
      assert.deepEqual(both.map((r) => r.status), [200, 200]);
      const text = app.read('vault', 'Disputa.md');
      assert.ok(text === a || text === b, `round ${round}: ${text.length} characters`);
    }
  });
});

describe('the credentials of a connection', () => {
  const base = { name: 'CRM', label: 'CRM', type: 'http', url: 'https://crm.example.test/mcp' };
  const stored = () => app.connections().find((m) => m.id === 'crm');

  test('a credentials text without NAME=value is refused and the stored credential stays', async () => {
    assert.equal((await app.call('POST', 'mcps', { ...base, secretsText: `Authorization=Bearer ${SECRET}` })).status, 200);
    for (const text of ['only-the-token-without-a-name', 'two words']) {
      const res = await app.call('POST', 'mcps', { ...base, id: 'crm', secretsText: text });
      assert.equal(res.status, 400, JSON.stringify(text));
      plain(res);
      assert.ok(!res.text.includes(SECRET));
      assert.equal(stored().secrets.Authorization, `Bearer ${SECRET}`);
    }
  });

  test('a credentials text of the wrong type is ignored, never a wipe', async () => {
    for (const text of [0, false, 7, ['a'], '   ']) {
      const res = await app.call('POST', 'mcps', { ...base, id: 'crm', secretsText: text });
      assert.equal(res.status, 200, JSON.stringify(text));
      assert.equal(stored().secrets.Authorization, `Bearer ${SECRET}`, JSON.stringify(text));
    }
  });
});

describe('lists with something that is not an item', () => {
  test('a bot saved with odd helpers keeps only the real ones', async () => {
    const res = await app.call('POST', 'bots', { name: 'Listas', role: 'Teste', helpers: [null, 5, 'texto', ['a'], { name: 'Revisor', description: 'confere', prompt: 'Confira o resultado antes da entrega.' }] });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json.helpers.map((hp) => hp.name), ['Revisor']);
  });

  test('tasks saved with odd items keep only the real ones', async () => {
    const made = await app.call('POST', 'projects', { name: 'Listas', goal: 'Testar listas' });
    assert.equal(made.status, 200, made.text);
    const res = await app.call('POST', `projects/${made.json.id}/tasks`, { tasks: [null, 3, 'x', [], { title: 'Tarefa de verdade' }] });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json.map((task) => task.title), ['Tarefa de verdade']);
  });
});

describe('two changes at the same moment', () => {
  test('five bots created with the same name are five bots', async () => {
    const made = await Promise.all(Array.from({ length: 5 }, (_, i) => app.call('POST', 'bots', { name: 'Gêmeo', role: `Cópia ${i + 1}` })));
    assert.deepEqual(made.map((r) => r.status), [200, 200, 200, 200, 200]);
    assert.equal(new Set(made.map((r) => r.json.id)).size, 5);
    const roles = (await app.call('GET', 'state')).json.bots.filter((b) => b.name === 'Gêmeo').map((b) => b.role).sort();
    assert.deepEqual(roles, ['Cópia 1', 'Cópia 2', 'Cópia 3', 'Cópia 4', 'Cópia 5'], 'no bot was written over another');
  });

  test('ten tasks added to the same board are ten tasks', async () => {
    const p = (await app.call('POST', 'projects', { name: 'Quadro paralelo' })).json;
    const made = await Promise.all(Array.from({ length: 10 }, (_, i) => app.call('POST', `projects/${p.id}/tasks`, { title: `Tarefa ${i + 1}` })));
    assert.ok(made.every((r) => r.status === 200));
    assert.equal((await app.call('GET', `projects/${p.id}/tasks`)).json.length, 10);
  });

  test('two different settings are both kept', async () => {
    await Promise.all([app.call('PUT', 'settings', { taskCap: 7 }), app.call('PUT', 'settings', { effort: 'high' })]);
    const s = (await app.call('GET', 'state')).json.settings;
    assert.deepEqual({ taskCap: s.taskCap, effort: s.effort }, { taskCap: 7, effort: 'high' });
  });

  test('two notes with the same name excluded together are both in the trash', async () => {
    await app.call('PUT', 'note', { path: 'A/Igual.md', text: 'da pasta A' });
    await app.call('PUT', 'note', { path: 'B/Igual.md', text: 'da pasta B' });
    const realNow = Date.now;
    const frozen = realNow();
    // The API runs in this process: with the clock stopped both names would be the same.
    Date.now = () => frozen;
    try {
      await Promise.all(['A', 'B'].map((dir) => app.call('DELETE', `note?path=${encodeURIComponent(`${dir}/Igual.md`)}`)));
    } finally {
      Date.now = realNow;
    }
    const kept = app.trash().filter((n) => n.startsWith('nota-Igual-'));
    assert.deepEqual(kept.map((n) => app.read('trash', n)).sort(), ['da pasta A', 'da pasta B']);
  });
});

describe('a task of the board', () => {
  test('is only given to a bot that exists', async () => {
    const p = (await app.call('POST', 'projects', { name: 'Donos de tarefa' })).json;
    const task = (await app.call('POST', `projects/${p.id}/tasks`, { title: 'Para a Lupa', bot: 'lupa' })).json.at(-1);
    assert.equal(task.bot, 'lupa');
    for (const bot of ['fantasma', '../lupa', 'LUPA', 'lupa; rm -rf']) {
      const res = await app.call('POST', `projects/${p.id}/tasks`, { id: task.id, bot });
      assert.equal(res.status, 200);
      assert.equal(res.json.find((x) => x.id === task.id).bot, 'lupa', JSON.stringify(bot));
    }
    const fresh = (await app.call('POST', `projects/${p.id}/tasks`, { title: 'Sem dono', bot: 'fantasma' })).json.at(-1);
    assert.equal(fresh.bot, '');
    const cleared = await app.call('POST', `projects/${p.id}/tasks`, { id: task.id, bot: '' });
    assert.equal(cleared.json.find((x) => x.id === task.id).bot, '', 'the owner can still take the bot off a task');
  });
});

describe('a bot that is working', () => {
  test('is not excluded from under its task, and the refusal is a plain sentence', async () => {
    const bot = (await app.call('POST', 'bots', { name: 'Ocupado', role: 'Teste' })).json;
    app.fake.script([{ match: 'TRABALHO-LONGO', delayMs: 1200, text: 'Terminei.' }]);
    const running = app.run({ bot: bot.id, task: 'TRABALHO-LONGO' });
    await until(async () => (await app.call('GET', 'state')).json.busy.includes(bot.id), 5000);
    const res = await app.call('DELETE', `bots/${bot.id}`);
    assert.equal(res.status, 409, res.text);
    plain(res);
    assert.ok(!res.text.toLowerCase().includes(app.home.toLowerCase().replaceAll('\\', '\\\\')), 'no path of the data folder');
    const r = await running;
    assert.equal(r.of('done')[0]?.ok, true, 'the task ended well');
    assert.ok(app.has('bots', bot.id), 'the folder is still there');
    assert.equal((await app.call('DELETE', `bots/${bot.id}`)).status, 200, 'once it is free it can be excluded');
  });
});

describe('asking a connection for its tools', () => {
  let server;
  let url;
  before(async () => {
    // A remote connection that takes a moment to list its tools.
    server = http.createServer((req, res) => {
      let text = '';
      req.on('data', (d) => (text += d));
      req.on('end', () => {
        const msg = JSON.parse(text);
        const reply = (result) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }));
        if (msg.method === 'initialize') return reply({ protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'lento', version: '1' } });
        if (msg.method === 'tools/list') return setTimeout(() => reply({ tools: [{ name: 'ler', description: 'Lê', annotations: { readOnlyHint: true } }] }), 700);
        res.writeHead(202).end();
      });
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${server.address().port}/mcp`;
  });
  after(() => server.close());

  test('a credential changed while the answer was on its way is not put back', async () => {
    const base = { name: 'Lento', label: 'Lento', type: 'http', url };
    assert.equal((await app.call('POST', 'mcps', { ...base, secretsText: 'X-Key=FAKE-old-key-0000' })).status, 200);
    const asking = app.call('POST', 'mcps/lento/tools', {});
    await new Promise((r) => setTimeout(r, 250));
    assert.equal((await app.call('POST', 'mcps', { ...base, id: 'lento', secretsText: 'X-Key=FAKE-new-key-1111' })).status, 200);
    const res = await asking;
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json.tools.map((tool) => tool.name), ['ler']);
    const stored = app.connections().find((m) => m.id === 'lento');
    assert.equal(stored.secrets['X-Key'], 'FAKE-new-key-1111', 'the list of tools was added to the record as it is now');
    assert.deepEqual(stored.tools.map((tool) => tool.name), ['ler']);
    assert.ok(!res.text.includes('FAKE-new-key-1111') && !res.text.includes('FAKE-old-key-0000'));
  });
});

describe('a task the owner stops', () => {
  test('the program is really ended: it does not go on working with nobody watching', async () => {
    // The stand-in writes a file 1.5 s after it starts; a stopped program never gets there.
    app.fake.reset();
    app.fake.script([{ match: 'PARE-AQUI', delayMs: 1500, writes: [{ file: 'feito-depois-de-parar.txt', text: 'x' }], text: 'Terminei mesmo assim.' }]);
    const stop = new AbortController();
    const res = await fetch(`${app.url}/api/run`, { method: 'POST', headers: { Origin: app.url, 'Content-Type': 'application/json' }, body: JSON.stringify({ bot: 'tinta', task: 'PARE-AQUI' }), signal: stop.signal });
    assert.equal(res.status, 200);
    await until(() => app.fake.calls().some((c) => c.stdin.includes('PARE-AQUI')), 8000, 'the program to start');
    stop.abort();
    await until(async () => !(await app.call('GET', 'state')).json.busy.includes('tinta'), 1200, 'the bot to be free right after the stop');
    await sleep(2200);
    assert.equal(app.has('bots', 'tinta', 'feito-depois-de-parar.txt'), false, 'the program went on after the stop');
    // The same task left alone does write the file, so the check above can tell the difference.
    const whole = await app.run({ bot: 'tinta', task: 'PARE-AQUI' });
    assert.equal(whole.of('done')[0]?.ok, true);
    assert.equal(app.has('bots', 'tinta', 'feito-depois-de-parar.txt'), true);
  });
});
