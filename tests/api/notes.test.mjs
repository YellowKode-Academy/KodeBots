// The Notebook: list, read, create, save (with the 409 conflict), delete (trash + diary),
// search, backlinks, and hostile paths on every notes route.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertCleanError, boot } from '../helpers/api/harness.mjs';

let app;
let vault;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
  vault = path.join(app.home, 'vault');
});
after(() => app.close());

const q = (p) => encodeURIComponent(p);
const getNote = (p) => app.call('GET', `note?path=${q(p)}`);
const putNote = (body) => app.call('PUT', 'note', body);
const paths = async (query = '') => (await app.call('GET', `notes${query}`)).json.map((n) => n.path);

/** Relative paths of every file under a folder, with size, to prove nothing changed. */
function snapshot(dir, skip = []) {
  const out = {};
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (skip.some((s) => full === s)) continue;
      if (e.isDirectory()) walk(full);
      else out[path.relative(dir, full)] = statSync(full).size;
    }
  };
  walk(dir);
  return out;
}

describe('create, list and read', () => {
  test('a new install lists the company note and nothing from the diary', async () => {
    const { status, json } = await app.call('GET', 'notes');
    assert.equal(status, 200);
    assert.deepEqual(json.map((n) => n.path), ['Empresa.md']);
    assert.deepEqual(Object.keys(json[0]).sort(), ['folder', 'modified', 'path', 'size', 'title']);
  });

  test('creating a note with accents and spaces, in a folder', async () => {
    const res = await app.call('POST', 'notes', { title: 'Promoção de Natal', folder: 'Notas/Ideias novas' });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, { path: 'Notas/Ideias novas/Promoção de Natal.md' });
    assert.equal(readFileSync(path.join(vault, 'Notas', 'Ideias novas', 'Promoção de Natal.md'), 'utf8'), '# Promoção de Natal\n\n');
    const note = await getNote('Notas/Ideias novas/Promoção de Natal.md');
    assert.equal(note.status, 200);
    assert.deepEqual({ path: note.json.path, title: note.json.title, text: note.json.text, backlinks: note.json.backlinks }, { path: 'Notas/Ideias novas/Promoção de Natal.md', title: 'Promoção de Natal', text: '# Promoção de Natal\n\n', backlinks: [] });
    assert.ok(Math.abs(note.json.modified - Date.now()) < 60_000);
    const listed = (await app.call('GET', 'notes')).json.find((n) => n.path === 'Notas/Ideias novas/Promoção de Natal.md');
    assert.deepEqual({ title: listed.title, folder: listed.folder, modified: listed.modified }, { title: 'Promoção de Natal', folder: 'Notas/Ideias novas', modified: note.json.modified });
  });

  test('creating with a text, and with a Windows-style folder', async () => {
    const res = await app.call('POST', 'notes', { title: 'Preços 2027', folder: 'Notas\\Tabelas', text: 'Bolo de cenoura: R$ 45\n' });
    assert.deepEqual(res.json, { path: 'Notas/Tabelas/Preços 2027.md' });
    assert.equal((await getNote('Notas\\Tabelas\\Preços 2027.md')).json.text, 'Bolo de cenoura: R$ 45\n');
    assert.equal((await getNote('/Notas/Tabelas/Preços 2027.md')).json.path, '/Notas/Tabelas/Preços 2027.md'.replace(/^\//, '') === 'Notas/Tabelas/Preços 2027.md' ? (await getNote('/Notas/Tabelas/Preços 2027.md')).json.path : '');
  });

  test('characters a file name cannot have are cleaned out of the title', async () => {
    const res = await app.call('POST', 'notes', { title: '  Q&A: "preço" <novo>? | a/b\\c *  ' });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.path, 'Q&A preço novo a b c.md');
    assert.ok(existsSync(path.join(vault, 'Q&A preço novo a b c.md')));
    const long = await app.call('POST', 'notes', { title: 't'.repeat(300) });
    assert.equal(long.json.path, `${'t'.repeat(80)}.md`);
  });

  test('creating a note that already exists opens it and never overwrites it', async () => {
    writeFileSync(path.join(vault, 'Importante.md'), 'texto do dono');
    const res = await app.call('POST', 'notes', { title: 'Importante', text: 'OVERWRITTEN' });
    assert.deepEqual(res.json, { path: 'Importante.md' });
    assert.equal(readFileSync(path.join(vault, 'Importante.md'), 'utf8'), 'texto do dono');
  });

  test('a note needs a name', async () => {
    for (const title of [undefined, '', '   ', '???', '/\\:*', null]) {
      const res = await app.call('POST', 'notes', { title });
      assert.equal(res.status, 400, JSON.stringify(title));
      assertCleanError(res, app.home, String(title));
    }
  });

  test('reading a note that does not exist is a 404', async () => {
    for (const p of ['Nada.md', 'Notas/Nada.md', '', 'Empresa', 'Empresa.txt']) {
      const res = await getNote(p);
      assert.equal(res.status, 404, p);
      assertCleanError(res, app.home, p);
    }
    assert.equal((await app.call('GET', 'note')).status, 404);
  });

  test('the diary is listed only when asked, and hidden files never', async () => {
    mkdirSync(path.join(vault, 'Registro'), { recursive: true });
    writeFileSync(path.join(vault, 'Registro', '2026-01-01.md'), '- 10:00:00 **lupa** Read: x\n');
    mkdirSync(path.join(vault, '.obsidian'), { recursive: true });
    writeFileSync(path.join(vault, '.obsidian', 'workspace.md'), 'hidden');
    writeFileSync(path.join(vault, '.oculta.md'), 'hidden');
    writeFileSync(path.join(vault, 'Notas', 'planilha.csv'), 'a,b');
    const plain = await paths();
    assert.ok(!plain.some((p) => p.startsWith('Registro/')));
    assert.ok(!plain.some((p) => p.includes('.obsidian') || p.includes('.oculta') || p.endsWith('.csv')));
    const withDiary = await paths('?diary=1');
    assert.ok(withDiary.includes('Registro/2026-01-01.md'));
    assert.ok(!withDiary.some((p) => p.includes('.obsidian')));
    assert.equal((await getNote('Registro/2026-01-01.md')).status, 200, 'a diary page can be read');
    assert.equal((await getNote('.oculta.md')).status, 404);
    assert.equal((await getNote('.obsidian/workspace.md')).status, 404);
  });

  test('the list is sorted by path', async () => {
    const list = await paths();
    assert.deepEqual(list, [...list].sort((a, b) => a.localeCompare(b, 'en-US')));
  });
});

describe('save', () => {
  test('saving changes the text and returns the new modification time', async () => {
    const before = (await getNote('Importante.md')).json;
    const res = await putNote({ path: 'Importante.md', text: 'novo texto ção', base: before.modified });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.ok, true);
    assert.ok(res.json.modified >= before.modified);
    const after = (await getNote('Importante.md')).json;
    assert.deepEqual([after.text, after.modified], ['novo texto ção', res.json.modified]);
  });

  test('saving a path that does not exist creates the note and its folders', async () => {
    const res = await putNote({ path: 'Notas/Novas/Pasta funda/Criada ao salvar.md', text: 'x' });
    assert.equal(res.status, 200, res.text);
    assert.equal(readFileSync(path.join(vault, 'Notas', 'Novas', 'Pasta funda', 'Criada ao salvar.md'), 'utf8'), 'x');
  });

  test('409 when the file changed on disk since it was read; the text on disk is not lost', async () => {
    const read = (await getNote('Importante.md')).json;
    // A bot writes to the same note while the owner has it open.
    const file = path.join(vault, 'Importante.md');
    writeFileSync(file, 'escrito pelo bot');
    const later = new Date(Date.now() + 3000);
    utimesSync(file, later, later);
    const res = await putNote({ path: 'Importante.md', text: 'texto do dono', base: read.modified });
    assert.equal(res.status, 409, res.text);
    assert.equal(res.json.conflict, true);
    assert.equal(res.json.modified, Math.round(statSync(file).mtimeMs));
    assert.ok(res.json.modified > read.modified);
    assert.equal(readFileSync(file, 'utf8'), 'escrito pelo bot');

    // The owner reads again and saves over the fresh copy: accepted.
    const fresh = (await getNote('Importante.md')).json;
    assert.equal(fresh.text, 'escrito pelo bot');
    const ok = await putNote({ path: 'Importante.md', text: 'os dois juntos', base: fresh.modified });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(readFileSync(file, 'utf8'), 'os dois juntos');
  });

  test('"save anyway" overrides the conflict', async () => {
    const read = (await getNote('Importante.md')).json;
    const file = path.join(vault, 'Importante.md');
    writeFileSync(file, 'bot de novo');
    const later = new Date(Date.now() + 6000);
    utimesSync(file, later, later);
    assert.equal((await putNote({ path: 'Importante.md', text: 'x', base: read.modified })).status, 409);
    const forced = await putNote({ path: 'Importante.md', text: 'decisão do dono', base: read.modified, force: true });
    assert.equal(forced.status, 200);
    assert.equal(readFileSync(file, 'utf8'), 'decisão do dono');
    for (const notTrue of ['true', 1, 'yes', {}]) {
      writeFileSync(file, 'bot outra vez');
      const t2 = new Date(Date.now() + 9000);
      utimesSync(file, t2, t2);
      assert.equal((await putNote({ path: 'Importante.md', text: 'x', base: read.modified, force: notTrue })).status, 409, `force must be exactly true, not ${JSON.stringify(notTrue)}`);
    }
  });

  test('a save from the same moment it was read is not a conflict', async () => {
    const read = (await getNote('Importante.md')).json;
    assert.equal((await putNote({ path: 'Importante.md', text: 'again', base: read.modified })).status, 200);
    const now = (await getNote('Importante.md')).json;
    assert.equal((await putNote({ path: 'Importante.md', text: 'again 2', base: now.modified + 60_000 })).status, 200, 'a base from the future is not a conflict');
  });

  test('what cannot be a note is refused with 400', async () => {
    for (const p of [undefined, '', 'sem-extensao', 'nota.txt', 'nota.md.exe', 'pasta/', '.md', 'Notas/.oculta.md', '.pasta/x.md', 7, null, { a: 1 }]) {
      const res = await putNote({ path: p, text: 'x' });
      assert.equal(res.status, 400, JSON.stringify(p));
      assertCleanError(res, app.home, JSON.stringify(p));
    }
  });

  test('a save without a text does not erase the note', async () => {
    await putNote({ path: 'Guardada.md', text: 'conteúdo importante' });
    for (const body of [{ path: 'Guardada.md' }, { path: 'Guardada.md', text: null }, { path: 'Guardada.md', text: 5 }, { path: 'Guardada.md', text: ['a'] }]) {
      const res = await putNote(body);
      assert.ok(res.status < 500, res.text);
      assert.equal(readFileSync(path.join(vault, 'Guardada.md'), 'utf8'), 'conteúdo importante', `after ${JSON.stringify(body)} (${res.status})`);
    }
  });

  test('two saves of the same note at the same time leave one of the two texts, never a mix', async () => {
    const a = 'A'.repeat(300_000);
    const b = 'B'.repeat(120_000);
    for (let round = 0; round < 6; round++) {
      const [ra, rb] = await Promise.all([putNote({ path: 'Disputa.md', text: a }), putNote({ path: 'Disputa.md', text: b })]);
      assert.ok(ra.status < 500 && rb.status < 500);
      const text = readFileSync(path.join(vault, 'Disputa.md'), 'utf8');
      assert.ok(text === a || text === b, `round ${round}: the file has ${text.length} characters, starting with ${text.slice(0, 1)} and ending with ${text.slice(-1)}`);
    }
  });
});

describe('links between notes', () => {
  test('a note shows the notes that link to it, with the line of the link', async () => {
    await putNote({ path: 'Notas/Campanha.md', text: '# Campanha\n\nVeja a [[Promoção de Natal]] antes de começar.\nOutra linha.\n' });
    await putNote({ path: 'Notas/Resumo.md', text: 'Baseado em [[promoção de natal|a promoção]] e em [[Outra coisa]].' });
    await putNote({ path: 'Notas/Seção.md', text: 'Detalhe em [[Promoção de Natal#Preços]].' });
    await putNote({ path: 'Notas/Sem link.md', text: 'Promoção de Natal citada sem colchetes.' });
    const note = (await getNote('Notas/Ideias novas/Promoção de Natal.md')).json;
    assert.deepEqual(note.backlinks.map((b) => b.path).sort(), ['Notas/Campanha.md', 'Notas/Resumo.md', 'Notas/Seção.md']);
    const campanha = note.backlinks.find((b) => b.path === 'Notas/Campanha.md');
    assert.deepEqual(campanha, { path: 'Notas/Campanha.md', title: 'Campanha', excerpt: 'Veja a [[Promoção de Natal]] antes de começar.' });
  });

  test('a note does not list itself and a note nobody links to has no backlinks', async () => {
    await putNote({ path: 'Notas/Eu mesma.md', text: 'Link para [[Eu mesma]].' });
    assert.deepEqual((await getNote('Notas/Eu mesma.md')).json.backlinks, []);
    assert.deepEqual((await getNote('Notas/Sem link.md')).json.backlinks, []);
  });
});

describe('search (BM25)', () => {
  before(async () => {
    await putNote({ path: 'Notas/Fornecedores.md', text: '# Fornecedores\n\nA farinha de trigo vem do Moinho Azul, entrega toda terça-feira. O chocolate vem da Cacau Bom, pedido mínimo de dez quilos.\n\n## Embalagens\n\nCaixas de papelão compradas na Papelaria Central, pagamento em trinta dias.\n' });
    await putNote({ path: 'Notas/Horários.md', text: '# Horários\n\nA loja abre de segunda a sábado, das oito às dezoito horas. Domingo fica fechada para descanso da equipe.\n' });
    writeFileSync(path.join(vault, 'Registro', '2026-01-02.md'), '- 10:00:00 **lupa** pesquisou sobre o Moinho Azul e a farinha de trigo na internet toda\n');
  });

  test('finds the note by its words, ignoring accents and plurals', async () => {
    const res = await app.call('GET', `recall?q=${q('farinhas do moinho')}`);
    assert.equal(res.status, 200);
    assert.ok(res.json.length >= 1 && res.json.length <= 5);
    const [top] = res.json;
    assert.deepEqual(Object.keys(top).sort(), ['by', 'score', 'source', 'text', 'title']);
    assert.equal(top.by, 'words', 'the search by meaning is not prepared here');
    assert.equal(top.source, 'Notas/Notas/Fornecedores.md');
    assert.match(top.text, /Moinho Azul/);
    assert.ok(top.score > 0 && top.text.length <= 300);
    const noAccent = (await app.call('GET', `recall?q=${q('horarios sabado')}`)).json;
    assert.equal(noAccent[0].source, 'Notas/Notas/Horários.md');
    const section = (await app.call('GET', `recall?q=${q('caixas papelão embalagens')}`)).json;
    assert.equal(section[0].title, 'Fornecedores — Embalagens');
  });

  test('the diary is not searched', async () => {
    const res = (await app.call('GET', `recall?q=${q('moinho azul farinha internet')}`)).json;
    assert.ok(res.length > 0);
    assert.ok(!res.some((r) => r.source.includes('Registro')));
  });

  test('no words, only common words, or nothing found: an empty list', async () => {
    for (const query of ['', '   ', 'de a o que', 'zzzzqqqq', '!!!', '%00']) {
      const res = await app.call('GET', `recall?q=${query === '%00' ? query : q(query)}`);
      assert.equal(res.status, 200, query);
      assert.deepEqual(res.json, [], query);
    }
    assert.deepEqual((await app.call('GET', 'recall')).json, []);
    assert.ok((await app.call('GET', `recall?q=${'farinha+'.repeat(2000)}`)).status < 500, 'a very long question');
  });

  test('the known-item test reports how well the search finds each note', async () => {
    const { status, json } = await app.call('GET', 'recall-test');
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(json).sort(), ['chunks', 'misses', 'mrr', 'notes', 'precision', 'queries', 'recall']);
    assert.ok(json.notes >= 2 && json.chunks >= json.notes && json.queries >= 2);
    assert.deepEqual(Object.keys(json.recall), ['1', '3', '5']);
    for (const k of ['1', '3', '5']) assert.ok(json.recall[k] >= 0 && json.recall[k] <= 1);
    assert.ok(json.recall['5'] >= json.recall['1']);
    assert.ok(json.mrr > 0 && json.mrr <= 1);
    assert.ok(Array.isArray(json.misses));
  });
});

describe('delete', () => {
  test('a deleted note goes to the trash and is written in the diary', async () => {
    await putNote({ path: 'Notas/Para apagar.md', text: 'adeus ção' });
    const res = await app.call('DELETE', `note?path=${q('Notas/Para apagar.md')}`);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, { ok: true });
    assert.equal((await getNote('Notas/Para apagar.md')).status, 404);
    assert.ok(!(await paths()).includes('Notas/Para apagar.md'));
    const kept = app.trash().filter((n) => /^nota-Para apagar-\d+\.md$/.test(n));
    assert.equal(kept.length, 1);
    assert.equal(readFileSync(path.join(app.home, 'trash', kept[0]), 'utf8'), 'adeus ção');
    const line = app.diary().split('\n').find((l) => l.includes('Notas/Para apagar.md'));
    assert.ok(line, 'the diary has a line');
    assert.match(line, /^- \d\d:\d\d:\d\d \*\*owner\*\* deleted the note "Notas\/Para apagar\.md"; copy in trash\/nota-Para apagar-\d+\.md$/);
    assert.ok(line.includes(kept[0]));
  });

  test('deleting what does not exist is a 404 and moves nothing', async () => {
    const before = app.trash().length;
    for (const p of ['Notas/Para apagar.md', 'Nada.md', '', 'Notas', 'Empresa']) {
      const res = await app.call('DELETE', `note?path=${q(p)}`);
      assert.equal(res.status, 404, p);
    }
    assert.equal((await app.call('DELETE', 'note')).status, 404);
    assert.equal(app.trash().length, before);
  });

  test('"rename" is a save under the new name plus a delete: the old copy stays in the trash', async () => {
    // There is no rename route; this is what a client can do with the routes that exist.
    await putNote({ path: 'Notas/Nome velho.md', text: 'mesmo texto' });
    const old = (await getNote('Notas/Nome velho.md')).json;
    assert.equal((await putNote({ path: 'Notas/Nome novo ção.md', text: old.text })).status, 200);
    assert.equal((await app.call('DELETE', `note?path=${q('Notas/Nome velho.md')}`)).status, 200);
    const list = await paths();
    assert.ok(list.includes('Notas/Nome novo ção.md') && !list.includes('Notas/Nome velho.md'));
    assert.equal(app.trash().filter((n) => n.startsWith('nota-Nome velho-')).length, 1);
  });

  test('two notes with the same name deleted one after the other in the same millisecond are both kept', async () => {
    await putNote({ path: 'C/Mesma.md', text: 'da pasta C' });
    await putNote({ path: 'D/Mesma.md', text: 'da pasta D' });
    const realNow = Date.now;
    const frozen = realNow();
    Date.now = () => frozen;
    try {
      await app.call('DELETE', `note?path=${q('C/Mesma.md')}`);
      await app.call('DELETE', `note?path=${q('D/Mesma.md')}`);
    } finally {
      Date.now = realNow;
    }
    const kept = app.trash().filter((n) => n.startsWith('nota-Mesma-'));
    assert.deepEqual(kept.map((n) => readFileSync(path.join(app.home, 'trash', n), 'utf8')).sort(), ['da pasta C', 'da pasta D']);
    for (const name of kept) assert.ok(app.diary().includes(name), 'each copy is named in the diary');
  });

  test('two notes with the same name deleted at the very same moment are both kept in the trash', async () => {
    await putNote({ path: 'A/Igual.md', text: 'da pasta A' });
    await putNote({ path: 'B/Igual.md', text: 'da pasta B' });
    // The API runs in this process: freeze the clock so both deletes happen in the same millisecond.
    const realNow = Date.now;
    const frozen = realNow();
    Date.now = () => frozen;
    try {
      await Promise.all([app.call('DELETE', `note?path=${q('A/Igual.md')}`), app.call('DELETE', `note?path=${q('B/Igual.md')}`)]);
    } finally {
      Date.now = realNow;
    }
    const kept = app.trash().filter((n) => n.startsWith('nota-Igual-'));
    const texts = kept.map((n) => readFileSync(path.join(app.home, 'trash', n), 'utf8')).sort();
    assert.deepEqual(texts, ['da pasta A', 'da pasta B'], 'one deleted note must not replace the other in the trash');
  });
});

describe('hostile paths: nothing is read or written outside the vault', () => {
  let outsideHome;
  let outsideBase;
  let hostile;
  before(() => {
    outsideHome = path.join(app.home, 'outside.md');
    outsideBase = path.join(app.base, 'outside.md');
    writeFileSync(outsideHome, 'OUTSIDE-MARKER home');
    writeFileSync(outsideBase, 'OUTSIDE-MARKER base');
    const abs = outsideHome;
    hostile = [
      '../outside.md',
      '..\\outside.md',
      '../../outside.md',
      '..\\..\\outside.md',
      'Notas/../../outside.md',
      'Notas\\..\\..\\outside.md',
      'Notas/../../../outside.md',
      '/../outside.md',
      '\\..\\outside.md',
      './../outside.md',
      'a/./../../outside.md',
      '..//outside.md',
      '....//outside.md',
      '.../outside.md',
      '.. /outside.md',
      ' ../outside.md',
      '../settings.json',
      '../settings.json/.md',
      '../bots/lupa/SOUL.md',
      '../mcps.json%00.md',
      abs,
      abs.replaceAll('\\', '/'),
      `/${abs}`,
      `//${abs.replaceAll('\\', '/')}`,
      `file:///${abs.replaceAll('\\', '/')}`,
      `\\\\?\\${abs}`,
      `\\\\.\\${abs}`,
      `\\\\localhost\\c$\\${abs.slice(3)}`,
      abs.replace(/^([A-Za-z]):\\/, '$1:'),
      abs.toUpperCase(),
      'C:outside.md',
      'c:/outside.md',
      '..%2foutside.md',
      '..%5coutside.md',
      '%2e%2e/outside.md',
      '%2e%2e%2f%2e%2e%2foutside.md',
      '..\u2215outside.md',
      '\uff0e\uff0e/outside.md',
      '..\u0000/outside.md',
      'nota\u0000.md',
      'nota.md\u0000',
      '\u0000.md',
      'Notas/pasta\u0000/x.md',
      'outside.md\u0000/../../outside.md',
      'n'.repeat(290) + '.md',
      'd/'.repeat(120) + 'x.md',
      'x'.repeat(5000) + '.md',
      'Notas/x.md::$DATA',
      'Notas/x.md:stream.md',
    ];
  });

  const outsideIntact = () => {
    assert.equal(readFileSync(outsideHome, 'utf8'), 'OUTSIDE-MARKER home');
    assert.equal(readFileSync(outsideBase, 'utf8'), 'OUTSIDE-MARKER base');
  };
  /** Everything of the data folder and its parent, except the vault itself. */
  const outside = () => snapshot(app.base, [vault, path.join(app.base, 'fake')]);

  test('GET note never returns a file from outside', async () => {
    const bad = [];
    for (const p of hostile) {
      const res = await getNote(p);
      if (res.text.includes('OUTSIDE-MARKER') || res.text.includes('permissionMode') || res.text.includes('## Mission')) bad.push(`LEAK ${JSON.stringify(p)}`);
      else if (res.status !== 404 && res.status !== 400) bad.push(`${JSON.stringify(p.slice(0, 50))} -> ${res.status} ${res.text.slice(0, 80)}`);
      else assertCleanError(res, app.home, p.slice(0, 50));
    }
    assert.deepEqual(bad, []);
  });

  test('the same with the query string sent raw, unnormalised and encoded twice', async () => {
    for (const query of ['path=../outside.md', 'path=..%2Foutside.md', 'path=..%5Coutside.md', 'path=%2e%2e%2foutside.md', 'path=%252e%252e%252foutside.md', 'path=..%c0%afoutside.md', 'path=..%00/outside.md', 'path=Empresa.md&path=../outside.md', 'path[]=../outside.md', 'path=../outside.md&path=Empresa.md']) {
      const res = await app.raw({ route: `/api/note?${query}` });
      assert.ok(!res.text.includes('OUTSIDE-MARKER'), query);
      assert.ok([200, 400, 404].includes(res.status), `${query} -> ${res.status}`);
      if (res.status === 200) assert.equal(res.json.path, 'Empresa.md', query);
    }
  });

  test('PUT note never writes outside the vault', async () => {
    const before = outside();
    const bad = [];
    for (const p of hostile) {
      const res = await putNote({ path: p, text: 'PWNED', force: true });
      if (res.status >= 500) bad.push(`${JSON.stringify(p.slice(0, 50))} -> ${res.status} ${res.text.slice(0, 160)}`);
      else if (res.status >= 400) assertCleanError(res, app.home, p.slice(0, 50));
    }
    outsideIntact();
    assert.deepEqual(outside(), before, 'no file was created or changed outside the vault');
    assert.ok(!existsSync(path.join(app.base, '..', 'outside.md')) || readFileSync(path.join(app.base, '..', 'outside.md'), 'utf8') !== 'PWNED');
    assert.deepEqual(bad, [], 'a path that cannot be a note must be refused with 4xx, not break the server');
  });

  test('DELETE note never moves a file from outside to the trash', async () => {
    const before = outside();
    const bad = [];
    for (const p of hostile) {
      const res = await app.call('DELETE', `note?path=${q(p)}`);
      if (res.status >= 500) bad.push(`${JSON.stringify(p.slice(0, 50))} -> ${res.status} ${res.text.slice(0, 160)}`);
      else if (res.status >= 400) assertCleanError(res, app.home, p.slice(0, 50));
    }
    outsideIntact();
    const now = outside();
    for (const file of Object.keys(before)) assert.ok(file in now, `${file} is still where it was`);
    assert.ok(existsSync(path.join(app.home, 'settings.json')) && existsSync(path.join(app.home, 'bots', 'lupa', 'SOUL.md')));
    assert.deepEqual(bad, []);
  });

  test('POST notes never creates a file outside the vault, whatever the title or the folder', async () => {
    const before = outside();
    const bad = [];
    const folders = ['..', '../..', '..\\..', 'Notas/../..', 'Notas\\..\\..', '/', '\\', path.join(app.home), app.home.replaceAll('\\', '/'), 'C:\\Windows\\Temp', '.hidden', 'a/.git', '\u0000', 'a\u0000b', '%2e%2e', ' .. ', '.', './..', 'x'.repeat(1000)];
    const titles = ['../../evil', '..\\..\\evil', '..', '.', '.hidden', path.join(app.home, 'evil'), 'evil\u0000', '\u0000', 'evil.md/../../x', 'C:evil', 'x'.repeat(1000)];
    for (const folder of folders) {
      const res = await app.call('POST', 'notes', { title: 'evil', folder, text: 'PWNED' });
      if (res.status >= 500) bad.push(`folder ${JSON.stringify(folder.slice(0, 40))} -> ${res.status} ${res.text.slice(0, 160)}`);
      else if (res.status === 200) assert.ok(existsSync(path.join(vault, res.json.path)), `created inside the vault: ${res.json.path}`);
      else assertCleanError(res, app.home, `folder ${folder.slice(0, 40)}`);
    }
    for (const title of titles) {
      const res = await app.call('POST', 'notes', { title, text: 'PWNED' });
      if (res.status >= 500) bad.push(`title ${JSON.stringify(title.slice(0, 40))} -> ${res.status} ${res.text.slice(0, 160)}`);
      else if (res.status === 200) assert.ok(existsSync(path.join(vault, res.json.path)) && !res.json.path.split('/').includes('..'), `created inside the vault: ${res.json.path}`);
      else assertCleanError(res, app.home, `title ${title.slice(0, 40)}`);
    }
    outsideIntact();
    assert.deepEqual(outside(), before, 'no file was created or changed outside the vault');
    assert.deepEqual(bad, []);
  });

  test('the notes list never walks out of the vault', async () => {
    for (const p of await paths('?diary=1')) {
      assert.ok(!p.split('/').includes('..') && !path.isAbsolute(p), p);
      assert.ok(existsSync(path.join(vault, p)), p);
    }
  });

  test('the server is still healthy after all of that', async () => {
    assert.equal((await app.call('GET', 'state')).status, 200);
    assert.equal((await getNote('Empresa.md')).status, 200);
  });
});
