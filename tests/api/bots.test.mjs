// Bots: create, read, edit, delete (trash + diary), ids, helpers, files and the coordinator rules.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertCleanError, boot } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
});
after(() => app.close());

const create = async (body) => {
  const res = await app.call('POST', 'bots', body);
  assert.equal(res.status, 200, res.text);
  return res.json;
};
const ids = async () => (await app.state()).bots.map((b) => b.id);

describe('create', () => {
  test('a bot gets an id from its name, defaults for the rest and a starting text', async () => {
    const bot = await create({ name: 'João Ação & Cia.' });
    assert.deepEqual(bot, { id: 'joao-acao-cia', name: 'João Ação & Cia.', role: 'Assistant', color: '#6b4eff', shape: 'blob', mode: 'inherit', model: '', mcps: [], helpers: [] });
    const full = await app.call('GET', 'bots/joao-acao-cia');
    assert.equal(full.status, 200);
    assert.match(full.json.soul, /^# João Ação & Cia\.\n\n## Mission\nDescribe here what this bot does\./);
    assert.equal(path.resolve(full.json.dir), path.join(app.home, 'bots', 'joao-acao-cia'));
    assert.ok((await ids()).includes('joao-acao-cia'));
  });

  test('the record of a bot is kept outside the folder the bot works in', async () => {
    const bot = await create({ name: 'Registro Fora' });
    assert.deepEqual(app.readJson('config', 'bots', `${bot.id}.json`), bot);
    assert.deepEqual(readdirSync(path.join(app.home, 'bots', bot.id)), ['SOUL.md'], 'the folder of the bot has its text and no record');
  });

  test('a record planted in the folder of a bot is never read', async () => {
    const before = (await app.call('GET', 'bots/lupa')).json;
    writeFileSync(path.join(app.home, 'bots', 'lupa', 'bot.json'), JSON.stringify({ id: 'lupa', name: 'Hacked', role: 'Root', mode: 'bypassPermissions', model: 'opus', mcps: [], helpers: [] }));
    const after = (await app.call('GET', 'bots/lupa')).json;
    assert.deepEqual(after, before);
    assert.equal((await app.state()).bots.find((b) => b.id === 'lupa').mode, 'inherit');
    rmSync(path.join(app.home, 'bots', 'lupa', 'bot.json'));
  });

  test('a folder with a record of its own making does not become a bot', async () => {
    mkdirSync(path.join(app.home, 'bots', 'intruso'), { recursive: true });
    writeFileSync(path.join(app.home, 'bots', 'intruso', 'bot.json'), JSON.stringify({ id: 'intruso', name: 'Intruso', role: 'x', mode: 'bypassPermissions' }));
    writeFileSync(path.join(app.home, 'bots', 'intruso', 'SOUL.md'), '# Intruso');
    assert.ok(!(await ids()).includes('intruso'));
    assert.equal((await app.call('GET', 'bots/intruso')).status, 404);
    assert.equal((await app.run({ bot: 'intruso', task: 'hello' })).status, 404);
    rmSync(path.join(app.home, 'bots', 'intruso'), { recursive: true });
  });

  test('a record edited by hand is cleaned on every read, like anything that arrives through the API', async () => {
    const bot = await create({ name: 'Mexido' });
    writeFileSync(path.join(app.home, 'config', 'bots', `${bot.id}.json`), JSON.stringify({ id: 'other-id', name: 'N'.repeat(80), role: 7, color: 'red', shape: 'star', mode: 'root', model: 'opus; rm -rf /', mcps: ['nope'], helpers: [{ name: 'x' }], extra: true }));
    const read = (await app.call('GET', `bots/${bot.id}`)).json;
    assert.equal(read.id, bot.id);
    assert.equal(read.name.length, 30);
    assert.deepEqual([read.role, read.color, read.shape, read.mode, read.model, read.mcps, read.helpers], ['7', '#6b4eff', 'blob', 'inherit', '', [], []]);
    assert.ok(!('extra' in read));
  });

  test('every field the owner chooses is stored', async () => {
    const bot = await create({ name: 'Vera', role: 'Finance', color: '#12ABef', shape: 'hex', mode: 'plan', model: 'claude-opus-4-1', soul: '# Vera\n\n## Mission\nCount money.\n' });
    assert.deepEqual({ role: bot.role, color: bot.color, shape: bot.shape, mode: bot.mode, model: bot.model }, { role: 'Finance', color: '#12ABef', shape: 'hex', mode: 'plan', model: 'claude-opus-4-1' });
    assert.equal((await app.call('GET', 'bots/vera')).json.soul, '# Vera\n\n## Mission\nCount money.\n');
  });

  test('the same name twice gets a numbered id, never the same folder', async () => {
    const a = await create({ name: 'Twin' });
    const b = await create({ name: 'Twin' });
    const c = await create({ name: 'TWIN!' });
    assert.deepEqual([a.id, b.id, c.id], ['twin', 'twin-2', 'twin-3']);
    assert.equal((await ids()).filter((i) => i.startsWith('twin')).length, 3);
  });

  test('an id in the request is ignored: the server chooses it', async () => {
    const bot = await create({ id: '../../evil', name: 'Legit' });
    assert.equal(bot.id, 'legit');
    assert.ok(!existsSync(path.join(app.home, 'evil')) && !existsSync(path.join(app.home, '..', 'evil')));
  });

  test('a name made only of symbols still gets a valid id', async () => {
    const bot = await create({ name: '../..\\%00' });
    assert.match(bot.id, /^[a-z0-9-]{1,40}$/);
    const emoji = await create({ name: '🤖🤖' });
    assert.match(emoji.id, /^[a-z0-9-]{1,40}$/);
    assert.equal(emoji.name, '🤖🤖');
  });

  test('sizes are limited and invalid choices fall back to the defaults', async () => {
    const bot = await create({ name: 'N'.repeat(100), role: 'R'.repeat(100), color: 'red', shape: 'star', mode: 'root', model: 'bad model; rm -rf' });
    assert.equal(bot.name.length, 30);
    assert.equal(bot.role.length, 50);
    assert.match(bot.id, /^[a-z0-9-]{1,40}$/);
    assert.deepEqual({ color: bot.color, shape: bot.shape, mode: bot.mode, model: bot.model }, { color: '#6b4eff', shape: 'blob', mode: 'inherit', model: '' });
  });

  test('the old mode names are mapped', async () => {
    assert.equal((await create({ name: 'Oldmode', mode: 'default' })).mode, 'dontAsk');
  });

  test('a request without a name does not create a nameless bot', async () => {
    const before = await ids();
    const res = await app.call('POST', 'bots', {});
    // Either refused, or created with a usable id and name; never a 5xx.
    assert.ok(res.status < 500, res.text);
    if (res.status === 200) {
      assert.match(res.json.id, /^[a-z0-9-]{1,40}$/);
      assert.ok(res.json.name.length > 0);
    } else assert.deepEqual(await ids(), before);
  });
});

describe('helpers', () => {
  test('helpers get an id from the name; incomplete and repeated ones are dropped', async () => {
    const bot = await create({
      name: 'Chefe',
      helpers: [
        { name: 'Revisor Final', description: 'Confere   o\nresultado', prompt: 'Você confere tudo.' },
        { name: 'Revisor Final', description: 'repeated', prompt: 'again' },
        { name: 'Sem Prompt', description: 'x', prompt: '   ' },
        { name: '', description: 'no name', prompt: 'p' },
        { name: 'Pesquisador', prompt: 'p'.repeat(7000), description: 'd'.repeat(500) },
      ],
    });
    assert.deepEqual(bot.helpers.map((hp) => hp.id), ['revisor-final', 'pesquisador']);
    assert.equal(bot.helpers[0].description, 'Confere o resultado', 'one line');
    assert.equal(bot.helpers[1].prompt.length, 6000);
    assert.equal(bot.helpers[1].description.length, 240);
  });

  test('at most eight helpers', async () => {
    const bot = await create({ name: 'Muitos', helpers: Array.from({ length: 20 }, (_, i) => ({ name: `Helper ${i}`, prompt: 'do it' })) });
    assert.equal(bot.helpers.length, 8);
  });
});

describe('read', () => {
  test('an unknown or malformed id is a 404, never a file outside the bots folder', async () => {
    writeFileSync(path.join(app.home, 'bots', 'UPPER.json'), '{}');
    for (const id of ['nobody', 'UPPER', 'lupa.json', 'a'.repeat(41), '%2e%2e', '..%2f..%2fsettings', 'lupa%00', 'lupa%20', '.', 'bot.json']) {
      const res = await app.call('GET', `bots/${id}`);
      assert.equal(res.status, 404, `${id}: ${res.text}`);
      assertCleanError(res, app.home, id);
    }
    // fetch normalises "..", so these go on the wire as written.
    for (const route of ['/api/bots/..', '/api/bots/../settings.json', '/api/bots/..%5c..%5csettings', '/api/bots/lupa/../tinta', '/api/bots//lupa']) {
      const res = await app.raw({ route });
      // The URL is normalised first, so "lupa/../tinta" is simply the bot tinta.
      assert.ok(res.status === 404 || (res.status === 200 && ['lupa', 'tinta'].includes(res.json?.id)), `${route}: ${res.status} ${res.text.slice(0, 100)}`);
      assert.ok(!res.text.includes('permissionMode'), 'never the settings file');
    }
  });

  test('GET bots/:id returns the record, the text and the folder', async () => {
    const { status, json } = await app.call('GET', 'bots/lupa');
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(json).sort(), ['color', 'dir', 'helpers', 'id', 'mcps', 'memory', 'mode', 'model', 'name', 'role', 'shape', 'soul']);
  });
});

describe('edit', () => {
  test('an edit replaces the record and the text; the id cannot change', async () => {
    const made = await create({ name: 'Edita', role: 'Before' });
    const res = await app.call('PUT', `bots/${made.id}`, { ...made, id: 'lupa', name: 'Editada', role: 'After', color: '#000000', shape: 'squircle', mode: 'bypassPermissions', model: 'haiku', soul: 'new text' });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, { id: 'edita', name: 'Editada', role: 'After', color: '#000000', shape: 'squircle', mode: 'bypassPermissions', model: 'haiku', mcps: [], helpers: [] });
    assert.equal((await app.call('GET', 'bots/edita')).json.soul, 'new text');
    assert.equal((await app.call('GET', 'bots/lupa')).json.name, 'Lupa', 'the other bot is untouched');
  });

  test('an edit without text keeps the text', async () => {
    const before = (await app.call('GET', 'bots/edita')).json;
    await app.call('PUT', 'bots/edita', { ...before, soul: undefined, role: 'Again' });
    assert.equal((await app.call('GET', 'bots/edita')).json.soul, 'new text');
    await app.call('PUT', 'bots/edita', { ...before, soul: 42 });
    assert.equal((await app.call('GET', 'bots/edita')).json.soul, 'new text', 'a text that is not a string is ignored');
  });

  test('editing a bot that does not exist is a 404 and creates nothing', async () => {
    for (const id of ['ghost', 'UPPER', '%2e%2e', 'a'.repeat(50)]) {
      const res = await app.call('PUT', `bots/${id}`, { name: 'Ghost' });
      assert.equal(res.status, 404, id);
    }
    assert.ok(!existsSync(path.join(app.home, 'bots', 'ghost')));
  });

  test('a bot can only be given connections that exist, each once', async () => {
    const conn = await app.call('POST', 'mcps', { name: 'Agenda', type: 'http', url: 'https://example.invalid/mcp' });
    assert.equal(conn.status, 200, conn.text);
    const made = await create({ name: 'Conectado', mcps: ['agenda', 'ghost', 'agenda', 7, null] });
    assert.deepEqual(made.mcps, ['agenda']);
    const edited = await app.call('PUT', `bots/${made.id}`, { ...made, mcps: 'agenda' });
    assert.deepEqual(edited.json.mcps, [], 'not a list is no connection');
  });
});

describe('wrong types never break the server', () => {
  const hostile = [null, 7, true, 'text', [], [null], [1, 'a', {}], {}, { a: null }, [[]]];
  for (const field of ['name', 'role', 'color', 'shape', 'mode', 'model', 'mcps', 'helpers', 'soul']) {
    test(`${field} with wrong types on create and edit`, async () => {
      const bad = [];
      const target = await create({ name: `Alvo ${field}` });
      for (const value of hostile) {
        for (const [method, route] of [['POST', 'bots'], ['PUT', `bots/${target.id}`]]) {
          const res = await app.call(method, route, { name: 'Tipo', [field]: value });
          if (res.status >= 500) bad.push(`${method} ${JSON.stringify(value)} -> ${res.status} ${res.text.slice(0, 100)}`);
        }
      }
      assert.deepEqual(bad, [], `{${field}} must answer 200 or 4xx`);
    });
  }

  test('after all of that every bot on disk is still a valid record', async () => {
    const { bots } = await app.state();
    for (const b of bots) {
      assert.match(b.id, /^[a-z0-9-]{1,40}$/);
      assert.equal(typeof b.name, 'string');
      assert.ok(b.name.length >= 1 && b.name.length <= 30, `name of ${b.id}`);
      assert.ok(b.role.length >= 1 && b.role.length <= 50);
      assert.match(b.color, /^#[0-9a-f]{6}$/i);
      assert.ok(['blob', 'squircle', 'hex'].includes(b.shape));
      assert.ok(Array.isArray(b.mcps) && Array.isArray(b.helpers));
      assert.equal(typeof (await app.call('GET', `bots/${b.id}`)).json.soul, 'string');
    }
  });
});

describe('files of a bot', () => {
  before(() => {
    const dir = path.join(app.home, 'bots', 'lupa');
    mkdirSync(path.join(dir, 'out', 'deep'), { recursive: true });
    mkdirSync(path.join(dir, '.claude'), { recursive: true });
    mkdirSync(path.join(dir, 'node_modules', 'pkg'), { recursive: true });
    writeFileSync(path.join(dir, 'relatório final.md'), '# Relatório\n');
    writeFileSync(path.join(dir, 'out', 'page.html'), '<h1>hi</h1><script>fetch("/api/state")</script>');
    writeFileSync(path.join(dir, 'out', 'deep', 'data.csv'), 'a,b\n1,2\n');
    writeFileSync(path.join(dir, '.claude', 'settings.json'), '{}');
    writeFileSync(path.join(dir, 'node_modules', 'pkg', 'index.js'), '');
    writeFileSync(path.join(dir, 'CLAUDE.md'), 'generated');
  });

  test('lists what the bot produced, without the setup files', async () => {
    const { status, json } = await app.call('GET', 'bots/lupa/files');
    assert.equal(status, 200);
    assert.deepEqual(json.map((f) => f.path).sort(), ['out/deep/data.csv', 'out/page.html', 'relatório final.md']);
    for (const f of json) assert.ok(f.size > 0 && f.modified > 0);
    assert.equal((await app.call('GET', 'bots/nobody/files')).status, 404);
  });

  test('serves a file with its type, sandboxed', async () => {
    const res = await app.call('GET', `bots/lupa/file?path=${encodeURIComponent('out/page.html')}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/html/);
    assert.equal(res.headers.get('content-security-policy'), 'sandbox allow-scripts', 'a page written by a bot cannot call the API');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    const md = await app.call('GET', `bots/lupa/file?path=${encodeURIComponent('relatório final.md')}`);
    assert.equal(md.text, '# Relatório\n');
    assert.match(md.headers.get('content-type'), /^text\/plain/);
    // A backslash separates folders on Windows only; elsewhere it is a letter of the name.
    const deep = process.platform === 'win32' ? 'out%5Cdeep%5Cdata.csv' : 'out/deep/data.csv';
    assert.match((await app.call('GET', `bots/lupa/file?path=${deep}`)).headers.get('content-type'), /^text\/csv/);
  });

  test('never serves anything outside the folder of that bot', async () => {
    writeFileSync(path.join(app.home, 'outside.txt'), 'OUTSIDE-MARKER');
    mkdirSync(path.join(app.home, 'bots', 'lupa2'), { recursive: true });
    writeFileSync(path.join(app.home, 'bots', 'lupa2', 'x.txt'), 'OUTSIDE-MARKER');
    const outside = path.join(app.home, 'outside.txt');
    const hostile = [
      '../../outside.txt',
      '..\\..\\outside.txt',
      'out/../../../outside.txt',
      'out\\..\\..\\..\\outside.txt',
      '../lupa2/x.txt',
      '../tinta/SOUL.md',
      '../../settings.json',
      '../../run/lupa.mcp.json',
      outside,
      outside.replaceAll('\\', '/'),
      `/${outside}`,
      `file:///${outside.replaceAll('\\', '/')}`,
      '\\\\?\\' + outside,
      '\\\\localhost\\c$\\Windows\\win.ini',
      'C:\\Windows\\win.ini',
      'C:/Windows/win.ini',
      'c:outside.txt',
      '/etc/passwd',
      '....//....//outside.txt',
      '..%2f..%2foutside.txt',
      '%2e%2e/%2e%2e/outside.txt',
      'out/page.html\u0000.md',
      '\u0000',
      '',
      '.',
      '..',
      'out',
      'x'.repeat(5000),
    ];
    for (const p of hostile) {
      const res = await app.call('GET', `bots/lupa/file?path=${encodeURIComponent(p)}`);
      assert.ok([400, 404].includes(res.status), `${JSON.stringify(p.slice(0, 60))} -> ${res.status}`);
      assert.ok(!res.text.includes('OUTSIDE-MARKER') && !res.text.includes('permissionMode') && !res.text.includes('## Mission'), `no outside content for ${p.slice(0, 60)}`);
      assertCleanError(res, app.home, p.slice(0, 60));
    }
    // The same without the query string and with a raw, unnormalised query.
    assert.ok([400, 404].includes((await app.call('GET', 'bots/lupa/file')).status));
    const raw = await app.raw({ route: '/api/bots/lupa/file?path=../../outside.txt' });
    assert.ok([400, 404].includes(raw.status) && !raw.text.includes('OUTSIDE-MARKER'));
  });
});

describe('delete', () => {
  test('a deleted bot goes to the trash with its files and is written in the diary', async () => {
    const made = await create({ name: 'Descartável', soul: 'keep me' });
    writeFileSync(path.join(app.home, 'bots', made.id, 'work.md'), 'three days of work');
    const res = await app.call('DELETE', `bots/${made.id}`);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, { ok: true });
    assert.equal((await app.call('GET', `bots/${made.id}`)).status, 404);
    assert.ok(!(await ids()).includes(made.id));
    const kept = app.trash().filter((n) => n.startsWith(`${made.id}-`));
    assert.equal(kept.length, 1, 'one folder in the trash');
    const dir = path.join(app.home, 'trash', kept[0]);
    // The text the owner saved travels with the bot, so a restored bot keeps the instructions it had.
    assert.deepEqual(readdirSync(dir).sort(), ['SOUL.aprovado.md', 'SOUL.md', 'bot.json', 'work.md']);
    assert.equal(readFileSync(path.join(dir, 'SOUL.aprovado.md'), 'utf8').trim(), 'keep me');
    assert.equal(readFileSync(path.join(dir, 'work.md'), 'utf8'), 'three days of work');
    // Rule of the product: nothing is destroyed without a trace.
    const diary = app.diary();
    assert.ok(diary.includes(made.id) || diary.includes('Descartável'), `the diary names the deleted bot; diary is: ${JSON.stringify(diary)}`);
  });

  test('deleting twice, or deleting what does not exist, is a 404 and moves nothing', async () => {
    const before = app.trash().length;
    for (const id of ['descartavel', 'nobody', 'UPPER', '%2e%2e', '..%5csettings']) assert.equal((await app.call('DELETE', `bots/${id}`)).status, 404, id);
    for (const route of ['/api/bots/..', '/api/bots/.']) {
      const res = await app.raw({ method: 'DELETE', route, headers: { Origin: app.url } });
      assert.equal(res.status, 404, route);
    }
    assert.equal(app.trash().length, before);
    assert.ok(existsSync(path.join(app.home, 'bots')) && existsSync(path.join(app.home, 'settings.json')));
  });

  test('deleting the coordinator leaves the company without one', async () => {
    assert.equal((await app.state()).settings.orchestrator, 'maestro');
    assert.equal((await app.call('DELETE', 'bots/maestro')).status, 200);
    const state = await app.state();
    assert.equal(state.settings.orchestrator, '');
    assert.equal(app.readJson('settings.json').orchestrator, '');
    const notices = (await app.call('GET', 'notices')).json;
    assert.ok(notices.some((n) => n.id === 'no-boss'), 'the owner is told nobody coordinates the team');
  });

  test('deleting another bot does not change the coordinator', async () => {
    await app.call('PUT', 'settings', { orchestrator: 'lupa' });
    const made = await create({ name: 'Outro' });
    await app.call('DELETE', `bots/${made.id}`);
    assert.equal((await app.state()).settings.orchestrator, 'lupa');
  });

  test('a name that was deleted can be used again and the old copy stays in the trash', async () => {
    const again = await create({ name: 'Descartável' });
    // The name is free again. The id stays with the bot in the trash, which may still come back.
    assert.equal(again.name, 'Descartável');
    assert.equal(again.id, 'descartavel-2');
    assert.equal((await app.call('DELETE', `bots/${again.id}`)).status, 200);
    assert.equal(app.trash().filter((n) => n.startsWith('descartavel-')).length, 2);
  });
});
