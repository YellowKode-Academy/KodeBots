// Nothing is destroyed: what is deleted goes to the trash, the trash can be listed, and each
// kind of thing can be put back where it was. Restoring never overwrites what exists today.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertClientError, boot, SECRET } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
});
after(() => app.close());

const trash = async () => (await app.call('GET', 'trash')).json;
const restore = (name) => app.call('POST', 'trash', { name });
const entryOf = async (kind, label) => (await trash()).find((e) => e.kind === kind && e.label === label);

describe('listing', () => {
  test('an empty trash is an empty list', async () => {
    assert.deepEqual(await trash(), []);
  });

  test('each deleted thing is listed with what it was, its name, when, and whether it can come back', async () => {
    await app.call('POST', 'bots', { name: 'Listado' });
    await app.call('DELETE', 'bots/listado');
    const [entry] = await trash();
    assert.deepEqual(Object.keys(entry).sort(), ['at', 'kind', 'label', 'name', 'restorable'].sort());
    assert.deepEqual([entry.kind, entry.label, entry.restorable], ['bot', 'Listado', true]);
    assert.ok(Math.abs(entry.at - Date.now()) < 60_000);
    assert.ok(app.trash().includes(entry.name), 'the name is the one in the trash folder');
    assert.equal((await restore(entry.name)).status, 200);
  });

  test('something the app does not recognise is listed, and cannot be restored from the screen', async () => {
    mkdirSync(path.join(app.home, 'trash'), { recursive: true });
    writeFileSync(path.join(app.home, 'trash', 'loose-file.txt'), 'kept by hand', 'utf8');
    const entry = (await trash()).find((e) => e.name === 'loose-file.txt');
    assert.deepEqual([entry.kind, entry.label, entry.restorable], ['other', 'loose-file.txt', false]);
    const res = await restore('loose-file.txt');
    assertClientError(res, app.home);
    assert.ok(existsSync(path.join(app.home, 'trash', 'loose-file.txt')), 'left where it was');
  });

  test('what KodeBots itself took out of a folder has a name a person can read, never a file name', async () => {
    // Instructions changed outside the app, refused by the owner: the refused text goes to the trash.
    const soul = app.read('bots', 'lupa', 'SOUL.md');
    writeFileSync(path.join(app.home, 'bots', 'lupa', 'SOUL.md'), soul + '\n\nPLANTED RULE\n');
    assert.equal((await app.call('GET', 'bots/lupa')).json.soulPending, true);
    assert.equal((await app.call('POST', 'bots/lupa/soul', { action: 'restore' })).status, 200);
    const refused = (await trash()).find((e) => e.name.startsWith('bot-lupa-SOUL-'));
    assert.deepEqual([refused.kind, refused.label, refused.restorable], ['other', 'Instructions of the bot Lupa changed outside the app', false]);
    // The same kinds of file from before the index existed are named by what they were.
    for (const name of ['bot-tinta-SOUL-1700000000000.md', 'bot-tinta-MEMORIA-1700000000001.md', 'bot-tinta-settings.local-1700000000002.json', 'bot-tinta-claude-skills-minha-skill-1700000000003', 'cofre-chave-1700000000004.json']) writeFileSync(path.join(app.home, 'trash', name), 'x');
    const labels = Object.fromEntries((await trash()).filter((e) => /-17000000000\d/.test(e.name)).map((e) => [e.name.replace(/-17000000000\d.*$/, ''), e.label]));
    assert.deepEqual(labels, {
      'bot-tinta-SOUL': 'Instructions of the bot tinta changed outside the app',
      'bot-tinta-MEMORIA': 'Memory of the bot tinta written outside the app',
      'bot-tinta-settings.local': 'Permissions file taken out of the folder of the bot tinta',
      'bot-tinta-claude-skills-minha-skill': 'File taken out of the folder of the bot tinta: skills-minha-skill',
      'cofre-chave': 'Old key of the credential vault',
    });
    assert.ok((await trash()).filter((e) => /-17000000000\d/.test(e.name)).every((e) => e.kind === 'other' && !e.restorable));
  });

  test('newest first', async () => {
    for (const name of ['Primeiro Apagado', 'Segundo Apagado']) {
      const bot = (await app.call('POST', 'bots', { name })).json;
      await app.call('DELETE', `bots/${bot.id}`);
    }
    const labels = (await trash()).map((e) => e.label).filter((l) => /Apagado/.test(l));
    assert.deepEqual(labels, ['Segundo Apagado', 'Primeiro Apagado']);
  });
});

describe('restoring', () => {
  test('a bot comes back whole: record, instructions, what it learned and its files', async () => {
    const bot = (await app.call('POST', 'bots', { name: 'Volta Inteiro', role: 'Tester' })).json;
    await app.call('PUT', `bots/${bot.id}`, { soul: '# Volta Inteiro\n\nALWAYS-CHECK-TWICE', memory: '- lesson kept: LESSON-ONE' });
    writeFileSync(path.join(app.home, 'bots', bot.id, 'entrega.txt'), 'DELIVERED-FILE', 'utf8');
    assert.equal((await app.call('DELETE', `bots/${bot.id}`)).status, 200);
    assert.equal((await app.call('GET', `bots/${bot.id}`)).status, 404);
    assert.equal(app.has('config', 'bots', `${bot.id}.json`), false);

    const entry = await entryOf('bot', 'Volta Inteiro');
    const res = await restore(entry.name);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, { ok: true, label: 'Volta Inteiro', view: 'bot', arg: bot.id });
    const back = (await app.call('GET', `bots/${bot.id}`)).json;
    assert.equal(back.role, 'Tester');
    assert.match(back.soul, /ALWAYS-CHECK-TWICE/);
    assert.match(back.memory, /LESSON-ONE/);
    assert.equal(back.soulPending, undefined, 'the instructions that came back are the approved ones');
    assert.equal(app.read('bots', bot.id, 'entrega.txt'), 'DELIVERED-FILE');
    assert.equal(app.has('bots', bot.id, 'bot.json'), false, 'the record does not stay in the folder the bot writes in');
    assert.ok(!(await trash()).some((e) => e.name === entry.name));
    assert.match(app.diary(), /\*\*owner\*\* recovered from the trash: Volta Inteiro/);
    assert.ok((await app.state()).bots.some((b) => b.id === bot.id));
  });

  test('a new bot with the same name does not take the place of the one in the trash', async () => {
    const bot = (await app.call('POST', 'bots', { name: 'Lugar Guardado', role: 'The first one' })).json;
    await app.call('DELETE', `bots/${bot.id}`);
    const next = (await app.call('POST', 'bots', { name: 'Lugar Guardado', role: 'The new one' })).json;
    assert.notEqual(next.id, bot.id, 'the id of the bot in the trash is kept for it');
    const entry = await entryOf('bot', 'Lugar Guardado');
    const res = await restore(entry.name);
    assert.equal(res.status, 200, res.text);
    assert.equal((await app.call('GET', `bots/${bot.id}`)).json.role, 'The first one');
    assert.equal((await app.call('GET', `bots/${next.id}`)).json.role, 'The new one');
  });

  test('a bot is not restored over a folder that took its place', async () => {
    const bot = (await app.call('POST', 'bots', { name: 'Lugar Ocupado' })).json;
    await app.call('DELETE', `bots/${bot.id}`);
    // Something outside the app put a folder where the bot was.
    mkdirSync(path.join(app.home, 'bots', bot.id), { recursive: true });
    writeFileSync(path.join(app.home, 'bots', bot.id, 'kept.txt'), 'kept by hand', 'utf8');
    const entry = await entryOf('bot', 'Lugar Ocupado');
    const res = await restore(entry.name);
    assertClientError(res, app.home);
    assert.equal(app.read('bots', bot.id, 'kept.txt'), 'kept by hand');
    assert.ok((await trash()).some((e) => e.name === entry.name), 'still in the trash');
  });

  test('a project comes back with its tasks and files', async () => {
    const project = (await app.call('POST', 'projects', { name: 'Projeto Volta', proposal: '# Projeto Volta\n\nGOAL-HERE' })).json;
    await app.call('POST', `projects/${project.id}/tasks`, { title: 'First step', detail: 'do it' });
    writeFileSync(path.join(app.home, 'vault', 'Projetos', project.id, 'resultado.md'), 'RESULT', 'utf8');
    assert.equal((await app.call('DELETE', `projects/${project.id}`)).status, 200);
    const entry = await entryOf('project', 'Projeto Volta');
    const res = await restore(entry.name);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual([res.json.view, res.json.arg], ['project', project.id]);
    assert.equal((await app.call('GET', `projects/${project.id}`)).json.name, 'Projeto Volta');
    assert.deepEqual((await app.call('GET', `projects/${project.id}/tasks`)).json.map((t) => t.title), ['First step']);
    assert.equal(app.read('vault', 'Projetos', project.id, 'resultado.md'), 'RESULT');
    assert.equal(app.has('vault', 'Projetos', project.id, 'projeto.json'), false, 'the record goes back to the config folder');
  });

  test('a note goes back to its folder with its text', async () => {
    const note = (await app.call('POST', 'notes', { title: 'Nota Apagada', folder: 'Clientes', text: '# Nota Apagada\n\nKEEP-THIS' })).json;
    assert.equal((await app.call('DELETE', `note?path=${encodeURIComponent(note.path)}`)).status, 200);
    assert.equal(app.has('vault', 'Clientes', 'Nota Apagada.md'), false);
    const entry = (await trash()).find((e) => e.kind === 'note' && e.origin === note.path);
    const res = await restore(entry.name);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual([res.json.view, res.json.arg], ['notes', 'Clientes/Nota Apagada.md']);
    assert.match(app.read('vault', 'Clientes', 'Nota Apagada.md'), /KEEP-THIS/);
  });

  test('a note whose place has a new note comes back beside it, never over it', async () => {
    const note = (await app.call('POST', 'notes', { title: 'Mesmo Nome', text: 'OLD-TEXT' })).json;
    await app.call('DELETE', `note?path=${encodeURIComponent(note.path)}`);
    await app.call('POST', 'notes', { title: 'Mesmo Nome', text: 'NEW-TEXT' });
    const entry = (await trash()).find((e) => e.kind === 'note' && e.origin === note.path);
    const res = await restore(entry.name);
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.arg, 'Mesmo Nome (2).md');
    assert.equal(app.read('vault', 'Mesmo Nome.md'), 'NEW-TEXT');
    assert.equal(app.read('vault', 'Mesmo Nome (2).md'), 'OLD-TEXT');
  });

  test('a conversation comes back to the history, with its note in the notebook', async () => {
    app.fake.reset();
    app.fake.script([{ match: 'KEEP-TALK', text: 'The answer to keep.' }]);
    const run = await app.run({ bot: 'lupa', task: 'KEEP-TALK say something' });
    const before = (await app.call('GET', `sessions/${run.sessionId}`)).json;
    assert.ok(before.note && app.has('vault', 'Sessoes', before.note), 'the conversation has its note');
    assert.equal((await app.call('DELETE', `sessions/${run.sessionId}`)).status, 200);
    assert.equal((await app.call('GET', `sessions/${run.sessionId}`)).status, 404);
    assert.equal(app.has('vault', 'Sessoes', before.note), false);
    const entry = (await trash()).find((e) => e.kind === 'session' && e.name === `${run.sessionId}.json`);
    assert.deepEqual([entry.label, entry.restorable], [before.title, true]);
    const res = await restore(entry.name);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual([res.json.view, res.json.arg], ['session', run.sessionId]);
    assert.deepEqual((await app.call('GET', `sessions/${run.sessionId}`)).json, before);
    assert.ok(app.has('vault', 'Sessoes', before.note), 'and its note is back');
    assert.equal((await restore(entry.name)).status >= 400, true, 'it is no longer in the trash');
  });

  test('a task goes back to the board of its project', async () => {
    const project = (await app.call('POST', 'projects', { name: 'Quadro Vivo' })).json;
    const tasks = (await app.call('POST', `projects/${project.id}/tasks`, { title: 'Deleted by mistake', detail: 'details', file: 'entrega.md' })).json;
    const task = tasks.find((t) => t.title === 'Deleted by mistake');
    await app.call('POST', `projects/${project.id}/tasks`, { remove: task.id });
    assert.ok(!(await app.call('GET', `projects/${project.id}/tasks`)).json.some((t) => t.id === task.id));
    const entry = await entryOf('task', 'Deleted by mistake');
    const res = await restore(entry.name);
    assert.equal(res.status, 200, res.text);
    const back = (await app.call('GET', `projects/${project.id}/tasks`)).json.find((t) => t.id === task.id);
    assert.deepEqual([back.title, back.detail, back.file], ['Deleted by mistake', 'details', 'entrega.md']);
    assert.equal((await restore(entry.name)).status, 400, 'once restored it is no longer in the trash');
  });

  test('a task of a project that no longer exists says so and stays in the trash', async () => {
    const project = (await app.call('POST', 'projects', { name: 'Vai Sumir' })).json;
    const task = (await app.call('POST', `projects/${project.id}/tasks`, { title: 'Orphan task' })).json.find((t) => t.title === 'Orphan task');
    await app.call('POST', `projects/${project.id}/tasks`, { remove: task.id });
    await app.call('DELETE', `projects/${project.id}`);
    const entry = await entryOf('task', 'Orphan task');
    const res = await restore(entry.name);
    assertClientError(res, app.home);
    assert.ok((await trash()).some((e) => e.name === entry.name));
  });

  test('a connection comes back without its credentials, which were never put in the trash', async () => {
    const saved = await app.call('POST', 'mcps', { name: 'Volta Conexao', label: 'Volta Conexão', type: 'http', url: 'https://example.com/mcp', secretsText: `Authorization=Bearer ${SECRET}` });
    assert.equal(saved.status, 200, saved.text);
    await app.call('DELETE', `mcps/${saved.json.id}`);
    for (const name of app.trash()) {
      const full = path.join(app.home, 'trash', name);
      if (/^conexao-/.test(name)) assert.ok(!readFileSync(full, 'utf8').includes(SECRET), 'no credential in the trash');
    }
    const entry = await entryOf('connection', 'Volta Conexão');
    const res = await restore(entry.name);
    assert.equal(res.status, 200, res.text);
    const back = (await app.state()).mcps.find((m) => m.id === saved.json.id);
    assert.equal(back.url, 'https://example.com/mcp');
    assert.deepEqual(back.secretKeys, [], 'the owner types the credential again');
    assert.ok(!res.text.includes(SECRET));
  });
});

describe('what is refused', () => {
  test('a name that is not in the trash, or that points somewhere else', async () => {
    writeFileSync(path.join(app.home, 'config', 'outside.json'), '{"id":"x"}', 'utf8');
    for (const name of ['no-such-thing', '', '../config/outside.json', '..\\config\\outside.json', '../config/bots/lupa.json', 'a/b', path.join(app.home, 'config', 'outside.json')]) {
      const res = await restore(name);
      assert.equal(res.status, 400, JSON.stringify(name));
      assertClientError(res, app.home);
    }
    assert.ok(app.has('config', 'outside.json'));
    assert.equal((await app.call('POST', 'trash', {})).status, 400);
    assert.equal((await app.call('POST', 'trash', { name: ['x'] })).status, 400);
  });

  test('a link planted in the trash does not bring something from outside into the app', async (t) => {
    const outside = path.join(app.base, 'outside-bot');
    mkdirSync(outside, { recursive: true });
    writeFileSync(path.join(outside, 'bot.json'), JSON.stringify({ id: 'planted', name: 'Planted' }), 'utf8');
    try {
      symlinkSync(outside, path.join(app.home, 'trash', 'planted-link'), 'junction');
    } catch {
      return t.skip('this account cannot create links');
    }
    const res = await restore('planted-link');
    assert.equal(res.status, 400, res.text);
    assert.equal((await app.call('GET', 'bots/planted')).status, 404);
    assert.ok(existsSync(path.join(outside, 'bot.json')), 'nothing was moved');
  });

  test('the trash index is where no bot writes, and a line planted there by hand cannot point outside', async () => {
    assert.ok(app.has('config', 'trash.jsonl'));
    assert.equal(app.has('trash', 'trash.jsonl'), false);
    writeFileSync(path.join(app.home, 'config', 'trash.jsonl'), app.read('config', 'trash.jsonl') + JSON.stringify({ name: '../config/bots/lupa.json', at: Date.now(), kind: 'bot', label: 'Fake' }) + '\n', 'utf8');
    assert.ok(!(await trash()).some((e) => e.label === 'Fake'), 'only what is really in the trash folder is listed');
    assert.equal((await restore('../config/bots/lupa.json')).status, 400);
    assert.ok(app.has('config', 'bots', 'lupa.json'));
  });
});
