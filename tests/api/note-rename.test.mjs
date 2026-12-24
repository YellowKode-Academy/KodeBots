// Renaming a note: the file changes its name and the links to it in the other notes follow,
// without touching text that only looks like a link.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertClientError, boot } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot();
});
after(() => app.close());

const note = async (title, text, folder) => (await app.call('POST', 'notes', { title, text, folder })).json.path;
const rename = (p, title) => app.call('POST', 'note-rename', { path: p, title });

describe('renaming', () => {
  test('the note gets the new name, keeps its text, and the old name is gone', async () => {
    const p = await note('Preços Antigos', '# Preços Antigos\n\nTABLE-HERE');
    const res = await rename(p, 'Tabela de Preços');
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, { path: 'Tabela de Preços.md', links: 0 });
    assert.equal(app.has('vault', 'Preços Antigos.md'), false);
    assert.match(app.read('vault', 'Tabela de Preços.md'), /TABLE-HERE/);
    assert.equal((await app.call('GET', `note?path=${encodeURIComponent(p)}`)).status, 404);
    assert.match(app.diary(), /\*\*owner\*\* renamed the note "Preços Antigos\.md" to "Tabela de Preços\.md"/);
  });

  test('a note in a folder stays in its folder', async () => {
    const p = await note('Contrato', 'x', 'Clientes/Acme');
    const res = await rename(p, 'Contrato 2026');
    assert.deepEqual(res.json, { path: 'Clientes/Acme/Contrato 2026.md', links: 0 });
    assert.ok(app.has('vault', 'Clientes', 'Acme', 'Contrato 2026.md'));
  });

  test('links in the other notes follow: plain, with another text shown, with a heading, any case', async () => {
    const target = await note('Política de Troca', 'rules');
    const a = await note('Atendimento', 'See [[Política de Troca]] and [[política de troca|the rules]] and [[Política de Troca#Prazo]].');
    const b = await note('FAQ', 'Nothing here about it. [[Outra Nota]] stays.');
    const res = await rename(target, 'Trocas e Devoluções');
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.links, 1, 'one note pointed to it');
    assert.equal(app.read('vault', a), 'See [[Trocas e Devoluções]] and [[Trocas e Devoluções|the rules]] and [[Trocas e Devoluções#Prazo]].');
    assert.equal(app.read('vault', b), 'Nothing here about it. [[Outra Nota]] stays.');
    const back = (await app.call('GET', `note?path=${encodeURIComponent('Trocas e Devoluções.md')}`)).json;
    assert.deepEqual(back.backlinks.map((l) => l.title), ['Atendimento']);
  });

  test('a link written with the folder follows with the folder', async () => {
    const target = await note('Roteiro', 'x', 'Vídeos');
    const a = await note('Planejamento', 'Open [[Vídeos/Roteiro]] or [[Roteiro]].');
    const res = await rename(target, 'Roteiro Final');
    assert.equal(res.status, 200, res.text);
    assert.equal(app.read('vault', a), 'Open [[Vídeos/Roteiro Final]] or [[Roteiro Final]].');
  });

  test('what only looks like a link is left alone: code, another note with a longer name, plain words', async () => {
    const target = await note('Meta', 'x');
    const text = ['The word Meta alone stays.', '[[Meta Anual]] is another note.', '`[[Meta]]` in code stays.', '```', '[[Meta]]', '```', 'And [[Meta]] changes.'].join('\n');
    const a = await note('Diário de bordo', text);
    await rename(target, 'Objetivo');
    assert.equal(app.read('vault', a), ['The word Meta alone stays.', '[[Meta Anual]] is another note.', '`[[Meta]]` in code stays.', '```', '[[Meta]]', '```', 'And [[Objetivo]] changes.'].join('\n'));
  });

  test('a new name with characters a replacement would interpret is written as it is', async () => {
    const target = await note('Custo', 'x');
    const a = await note('Resumo', 'See [[Custo]].');
    const res = await rename(target, "Custo $& $1 $' fim");
    assert.equal(res.status, 200, res.text);
    assert.equal(app.read('vault', a), `See [[${path.basename(res.json.path, '.md')}]].`);
    assert.ok(path.basename(res.json.path, '.md').includes('$&'));
  });

  test('the same name again changes nothing', async () => {
    const p = await note('Igual', 'x');
    assert.deepEqual((await rename(p, 'Igual')).json, { path: 'Igual.md', links: 0 });
  });

  test('only the case of the name may change on a disk that ignores case', async () => {
    const p = await note('minúscula', 'CASE-TEXT');
    const res = await rename(p, 'Minúscula');
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.path, 'Minúscula.md');
    assert.equal(app.read('vault', 'Minúscula.md'), 'CASE-TEXT');
  });
});

describe('what is refused', () => {
  test('a name another note in the folder already has: nothing is overwritten', async () => {
    const a = await note('Primeira', 'FIRST');
    await note('Segunda', 'SECOND');
    const res = await rename(a, 'Segunda');
    assert.equal(res.status, 409, res.text);
    assertClientError(res, app.home);
    assert.equal(app.read('vault', 'Primeira.md'), 'FIRST');
    assert.equal(app.read('vault', 'Segunda.md'), 'SECOND');
  });

  test('the company note keeps its name, because the bots receive it by that name', async () => {
    const company = (await app.call('GET', 'notes')).json.find((n) => /^(Empresa|Company)\.md$/i.test(n.path));
    assert.ok(company, 'the company note exists');
    const res = await rename(company.path, 'Outra Coisa');
    assert.equal(res.status, 400, res.text);
    assert.ok(app.has('vault', company.path));
  });

  test('a note that does not exist, an empty name, a path out of the notes', async () => {
    const p = await note('Existe', 'x');
    assert.equal((await rename('Nao Existe.md', 'Novo')).status, 404);
    assert.equal((await rename(p, '')).status, 400);
    assert.equal((await rename(p, '   ')).status, 400);
    assert.equal((await rename(p, '///')).status, 400);
    for (const bad of ['../config/bots/lupa.json', '..\\config\\company.md', path.join(app.home, 'config', 'company.md'), '../bots/lupa/SOUL.md']) {
      const res = await rename(bad, 'Novo');
      assert.ok([400, 404].includes(res.status), `${bad} -> ${res.status}`);
      assertClientError(res, app.home);
    }
    assert.ok(app.has('config', 'bots', 'lupa.json'));
  });

  test('a new name cannot move the note out of its folder', async () => {
    const p = await note('Presa', 'STAYS', 'Pasta');
    const res = await rename(p, '../../config/escapou');
    assert.ok(res.status === 200 || res.status === 400, res.text);
    assert.equal(app.has('config', 'escapou.md'), false);
    if (res.status === 200) assert.match(res.json.path, /^Pasta\//, 'the slashes were taken out of the name');
  });
});
