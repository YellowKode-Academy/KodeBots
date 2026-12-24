// Fix 7: a path is judged by where it really leads, a colon is never part of a note name, and
// everything that is deleted leaves a copy in the trash and a line in the diary.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { boot, SECRET, WIN } from './helpers/harness.mjs';

let app;
let outside;
before(async () => {
  app = await boot({
    prepare(home) {
      writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ locale: 'pt', recall: false }));
      mkdirSync(path.join(home, 'skills'));
    },
  });
  await app.call('POST', 'bots', { name: 'Lupa', role: 'Pesquisa' });
  // A folder next to the data folder, with a "secret" a bot must not be able to show through a link.
  outside = path.join(app.base, 'fora');
  mkdirSync(outside);
  writeFileSync(path.join(outside, 'segredo.md'), `conteúdo de fora ${SECRET}`);
  writeFileSync(path.join(outside, 'segredo.txt'), `conteúdo de fora ${SECRET}`);
});
after(() => app.close());

/** A junction on Windows (no special right needed), a symlink elsewhere. */
function link(target, at) {
  try {
    symlinkSync(target, at, WIN ? 'junction' : 'dir');
    return true;
  } catch {
    return false;
  }
}
const q = encodeURIComponent;

describe('a link inside a folder does not lead outside', () => {
  test('files of a bot: not listed, not served', async (t) => {
    if (!link(outside, app.file('bots', 'lupa', 'atalho'))) return t.skip('this account cannot create links');
    writeFileSync(app.file('bots', 'lupa', 'normal.md'), 'do bot');
    const listed = (await app.call('GET', 'bots/lupa/files')).json.map((f) => f.path);
    assert.ok(listed.includes('normal.md'));
    assert.ok(!listed.some((p) => p.startsWith('atalho')), listed.join(', '));
    const res = await app.call('GET', `bots/lupa/file?path=${q('atalho/segredo.txt')}`);
    assert.equal(res.status, 400);
    assert.ok(!res.text.includes(SECRET));
    assert.equal((await app.call('GET', `bots/lupa/file?path=${q('normal.md')}`)).text, 'do bot');
  });

  test('files of a project', async (t) => {
    const p = (await app.call('POST', 'projects', { name: 'Com Atalho' })).json;
    if (!link(outside, app.file('vault', 'Projetos', p.id, 'atalho'))) return t.skip('this account cannot create links');
    const res = await app.call('GET', `projects/${p.id}/file?path=${q('atalho/segredo.txt')}`);
    assert.equal(res.status, 400);
    assert.ok(!res.text.includes(SECRET));
    assert.ok(!(await app.call('GET', `projects/${p.id}`)).json.files.some((f) => f.path.startsWith('atalho')));
  });

  test('notes: not read, not written, not sent to the trash', async (t) => {
    if (!link(outside, app.file('vault', 'Atalho'))) return t.skip('this account cannot create links');
    const read = await app.call('GET', `note?path=${q('Atalho/segredo.md')}`);
    assert.equal(read.status, 404);
    assert.ok(!read.text.includes(SECRET));
    assert.equal((await app.call('PUT', 'note', { path: 'Atalho/nova.md', text: 'escrito fora' })).status, 400);
    assert.equal(existsSync(path.join(outside, 'nova.md')), false);
    assert.equal((await app.call('DELETE', `note?path=${q('Atalho/segredo.md')}`)).status, 404);
    assert.ok(existsSync(path.join(outside, 'segredo.md')), 'the file outside was not moved');
    assert.ok(!(await app.call('GET', 'notes')).json.some((n) => n.path.startsWith('Atalho')));
  });

  test('a colon in the path of a served file is refused', async () => {
    writeFileSync(app.file('bots', 'lupa', 'base.txt'), 'x');
    for (const p of ['base.txt::$DATA', 'base.txt:oculto', 'C:/Windows/win.ini']) assert.equal((await app.call('GET', `bots/lupa/file?path=${q(p)}`)).status, 400, p);
  });
});

describe('a colon is never part of a note name', () => {
  for (const rel of ['Nota.md:oculto.md', 'Pasta:x/Nota.md', 'C:Nota.md', 'Nota.md::$DATA.md']) {
    test(`refuses ${JSON.stringify(rel)} for writing, creating and reading`, async () => {
      assert.equal((await app.call('PUT', 'note', { path: rel, text: 'x' })).status, 400);
      assert.equal((await app.call('GET', `note?path=${q(rel)}`)).status, 404);
      assert.equal((await app.call('DELETE', `note?path=${q(rel)}`)).status, 404);
    });
  }
  test('nothing was written: the notes folder has no stream and no odd file', () => {
    assert.deepEqual(readdirSync(app.file('vault')).filter((n) => /nota|pasta/i.test(n)), []);
  });
});

describe('what is deleted leaves a trace', () => {
  test('a connection: the record in the trash without the secret, a line in the diary, and its grants are gone', async () => {
    await app.call('POST', 'bots', { name: 'Tinta', role: 'Redação' });
    await app.call('POST', 'mcps', { name: 'CRM', label: 'CRM da loja', type: 'http', url: 'https://crm.example.test/mcp', secretsText: `Authorization=Bearer ${SECRET}`, bots: ['lupa', 'tinta'] });
    assert.deepEqual(app.readJson('config', 'bots', 'lupa.json').mcps, ['crm']);
    assert.deepEqual(app.readJson('settings.json').mcp.crm, { all: 'allow', tools: {} });

    assert.equal((await app.call('DELETE', 'mcps/crm')).status, 200);
    const kept = app.trash().filter((n) => /^conexao-crm-\d+\.json$/.test(n));
    assert.equal(kept.length, 1, app.trash().join(', '));
    const record = app.readJson('trash', kept[0]);
    assert.deepEqual({ id: record.id, url: record.url, secretKeys: record.secretKeys, secrets: record.secrets }, { id: 'crm', url: 'https://crm.example.test/mcp', secretKeys: ['Authorization'], secrets: undefined });
    assert.ok(!app.read('trash', kept[0]).includes(SECRET));
    assert.match(app.diary(), /\*\*dono\*\* excluiu a conexão CRM da loja \(crm\); cópia sem as credenciais em trash\/conexao-crm-\d+\.json/);
    assert.ok(!app.diary().includes(SECRET));

    assert.equal(app.readJson('settings.json').mcp.crm, undefined, 'the choice for the connection is gone');
    for (const bot of ['lupa', 'tinta']) assert.deepEqual(app.readJson('config', 'bots', `${bot}.json`).mcps, [], `${bot} no longer lists it`);
  });

  test('a new connection with the same name starts with nothing granted to a bot', async () => {
    await app.call('PUT', 'settings', { mcp: {} });
    await app.call('POST', 'mcps', { name: 'CRM', type: 'http', url: 'https://outro.example.test/mcp' });
    assert.ok(!(await app.call('GET', 'state')).json.bots.some((b) => b.mcps.includes('crm')));
    assert.equal((await app.call('DELETE', 'mcps/nao-existe')).status, 200, 'deleting what is not there changes nothing');
  });

  test('a task taken off the board', async () => {
    const p = (await app.call('POST', 'projects', { name: 'Quadro' })).json;
    const [task] = (await app.call('POST', `projects/${p.id}/tasks`, { title: 'Ligar para o fornecedor', detail: 'antes de sexta' })).json;
    const left = (await app.call('POST', `projects/${p.id}/tasks`, { remove: task.id })).json;
    assert.deepEqual(left, []);
    const kept = app.trash().filter((n) => n.startsWith(`tarefa-${p.id}-${task.id}-`));
    assert.equal(kept.length, 1);
    assert.deepEqual({ title: app.readJson('trash', kept[0]).title, detail: app.readJson('trash', kept[0]).detail }, { title: 'Ligar para o fornecedor', detail: 'antes de sexta' });
    assert.match(app.diary(), /\*\*dono\*\* excluiu a tarefa "Ligar para o fornecedor" do projeto "Quadro"; cópia em trash\/tarefa-/);
    const before = app.trash().length;
    await app.call('POST', `projects/${p.id}/tasks`, { remove: 'nao-existe' });
    assert.equal(app.trash().length, before, 'removing what is not there writes nothing');
  });

  test('a project: the folder, the record and the board go to the trash together, with a diary line', async () => {
    const p = (await app.call('POST', 'projects', { name: 'Vai Embora' })).json;
    await app.call('POST', `projects/${p.id}/tasks`, { title: 'Uma tarefa' });
    writeFileSync(app.file('vault', 'Projetos', p.id, 'entrega.md'), 'trabalho');
    assert.equal((await app.call('DELETE', `projects/${p.id}`)).status, 200);
    const kept = app.trash().filter((n) => n.startsWith(`projeto-${p.id}-`));
    assert.equal(kept.length, 1);
    assert.deepEqual(readdirSync(app.file('trash', kept[0])).sort(), ['PROPOSTA.md', 'entrega.md', 'projeto.json', 'tarefas.json']);
    assert.equal(app.has('config', 'projects', p.id), false);
    assert.match(app.diary(), /\*\*dono\*\* excluiu o projeto "Vai Embora"; a pasta dele está em trash\/projeto-vai-embora-\d+/);
    assert.equal((await app.call('GET', `projects/${p.id}`)).status, 404);
  });

  test('a bot: the folder and the record go to the trash together, with a diary line', async () => {
    const bot = (await app.call('POST', 'bots', { name: 'Descartável', role: 'x' })).json;
    writeFileSync(app.file('bots', bot.id, 'work.md'), 'três dias');
    assert.equal((await app.call('DELETE', `bots/${bot.id}`)).status, 200);
    const kept = app.trash().filter((n) => n.startsWith(`${bot.id}-`));
    assert.equal(kept.length, 1);
    assert.deepEqual(readdirSync(app.file('trash', kept[0])).sort(), ['SOUL.aprovado.md', 'SOUL.md', 'bot.json', 'work.md']);
    assert.equal(app.readJson('trash', kept[0], 'bot.json').name, 'Descartável');
    assert.equal(app.has('config', 'bots', `${bot.id}.json`), false);
    assert.match(app.diary(), /\*\*dono\*\* excluiu o bot Descartável; a pasta dele está em trash\/descartavel-\d+/);
  });

  test('a conversation is moved, never erased: when it cannot be moved it stays in the history', async () => {
    app.fake.script([{ text: 'oi' }]);
    const a = await app.run({ bot: 'lupa', task: 'primeira conversa' });
    const b = await app.run({ bot: 'lupa', task: 'segunda conversa' });
    assert.equal((await app.call('DELETE', `sessions/${a.sessionId}`)).status, 200);
    assert.ok(app.trash().includes(`${a.sessionId}.json`));
    assert.match(app.diary(), /\*\*dono\*\* excluiu a conversa "primeira conversa"/);

    // The trash already holds a folder under the name the conversation would take: the move fails.
    mkdirSync(app.file('trash', `${b.sessionId}.json`));
    writeFileSync(app.file('trash', `${b.sessionId}.json`, 'ocupado'), 'x');
    const res = await app.call('DELETE', `sessions/${b.sessionId}`);
    assert.equal(res.status, 500);
    assert.match(res.json.error, /continua no histórico/);
    assert.ok(app.has('sessions', `${b.sessionId}.json`), 'the conversation is still there');
    assert.equal((await app.call('GET', `sessions/${b.sessionId}`)).status, 200);
  });
});
