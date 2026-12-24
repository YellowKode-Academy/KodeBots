// An installation from before the languages existed: its settings file has no "locale", and the
// records of bots and projects still live inside folders a bot can write to.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { boot, SECRET } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot({
    prepare(home) {
      // Written by hand, the way an old version left it.
      writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ permissionMode: 'default', dailyBudget: 500000, caps: { shell: 'deny', read: 'allow', edit: 'auto', websearch: 'allow' } }));
      mkdirSync(path.join(home, 'bots', 'ana'), { recursive: true });
      writeFileSync(path.join(home, 'bots', 'ana', 'bot.json'), JSON.stringify({ id: 'ana', name: 'Ana', role: 'Vendas', color: '#ff0000', shape: 'blob', mode: 'default', model: '' }));
      writeFileSync(path.join(home, 'bots', 'ana', 'SOUL.md'), '# Ana\n\n## Missão\nVender bolos.\n');
      writeFileSync(path.join(home, 'bots', 'not-a-bot.txt'), 'stray file');
      writeFileSync(path.join(home, 'mcps.json'), JSON.stringify([{ id: 'antiga', name: 'antiga', type: 'http', url: 'https://example.invalid/mcp', secrets: { Authorization: `Bearer ${SECRET}` } }]));
      // The marker of an early version was not a JSON list; the owner had deleted all but one skill.
      mkdirSync(path.join(home, 'skills', 'email-marketing'), { recursive: true });
      writeFileSync(path.join(home, 'skills', 'email-marketing', 'SKILL.md'), '---\nname: email-marketing\ndescription: minha versão\n---\n');
      writeFileSync(path.join(home, 'skills', '.instaladas'), 'ok');
      // A project the old way: record and board inside the notes folder.
      const proj = path.join(home, 'vault', 'Projetos', 'antigo');
      mkdirSync(proj, { recursive: true });
      writeFileSync(path.join(proj, 'projeto.json'), JSON.stringify({ id: 'antigo', name: 'Projeto Antigo', summary: 'Feito na versão anterior', created: 1700000000000 }));
      writeFileSync(path.join(proj, 'tarefas.json'), JSON.stringify([{ id: 't1', title: 'Pesquisar', detail: 'Achar três fornecedores', status: 'review', bot: 'ana', file: '01-pesquisa.md', note: 'feito', created: 1700000000001, updated: 1700000000002 }, 'lixo', { id: '../x', title: 'Escrever', status: 'voando', file: '../../fora.md' }]));
      writeFileSync(path.join(proj, 'PROPOSTA.md'), '# Projeto Antigo\n');
      writeFileSync(path.join(proj, '01-pesquisa.md'), 'três fornecedores');
      writeFileSync(path.join(home, 'vault', 'Empresa.md'), 'Confeitaria da Ana, em Olinda.');
      // A connection file left by a run of the old version: it holds a credential.
      mkdirSync(path.join(home, 'run'), { recursive: true });
      writeFileSync(path.join(home, 'run', 'ana.mcp.json'), JSON.stringify({ mcpServers: { antiga: { type: 'http', url: 'https://example.invalid/mcp', headers: { Authorization: `Bearer ${SECRET}` } } } }));
    },
  });
  await app.assertFakeClaude();
});
after(() => app.close());

test('a settings file without a language belongs to someone using Portuguese', async () => {
  const { settings } = await app.state();
  assert.equal(settings.locale, 'pt');
  assert.equal((await app.call('GET', 'bots/ninguem')).json.error, 'bot não encontrado');
  assert.deepEqual(app.readJson('hooks', 'locale.json'), { locale: 'pt' });
});

test('old settings are migrated: mode name and capability groups', async () => {
  const { settings } = await app.state();
  assert.equal(settings.permissionMode, 'dontAsk');
  assert.equal(settings.dailyBudget, 500000);
  assert.deepEqual(settings.tools, { Read: 'allow', Glob: 'allow', Grep: 'allow', Bash: 'deny', PowerShell: 'deny', WebSearch: 'allow' });
  assert.equal(settings.autoApprove, false);
  assert.equal(settings.autoJudge, true);
});

test('an old bot record gains the newer fields and keeps its text', async () => {
  const { bots } = await app.state();
  const ana = bots.find((b) => b.id === 'ana');
  assert.deepEqual({ mode: ana.mode, mcps: ana.mcps, helpers: ana.helpers }, { mode: 'dontAsk', mcps: [], helpers: [] });
  assert.equal((await app.call('GET', 'bots/ana')).json.soul, '# Ana\n\n## Missão\nVender bolos.\n');
});

test('the starter bots are not added to a company that already has bots, but the coordinator is, in Portuguese', async () => {
  const { bots, settings } = await app.state();
  assert.deepEqual(bots.map((b) => b.id).sort(), ['ana', 'maestro']);
  assert.equal(bots.find((b) => b.id === 'maestro').role, 'Coordenação');
  assert.equal(settings.orchestrator, 'maestro');
  assert.match(app.read('bots', 'maestro', 'SOUL.md'), /## Missão\nReceber os pedidos do dono/);
});

test('an old connection record is completed and its secret stays masked', async () => {
  const res = await app.call('GET', 'state');
  assert.ok(!res.text.includes(SECRET));
  const [m] = res.json.mcps;
  assert.deepEqual({ id: m.id, label: m.label, auth: m.auth, tools: m.tools, secretKeys: m.secretKeys }, { id: 'antiga', label: 'antiga', auth: 'token', tools: [], secretKeys: ['Authorization'] });
  assert.ok(!('secrets' in m));
});

test('only the skills never offered before are installed, in Portuguese; deleted ones do not come back', async () => {
  const dirs = readdirSync(path.join(app.home, 'skills')).filter((n) => !n.startsWith('.')).sort();
  assert.deepEqual(dirs, ['advogado-do-diabo', 'campanha-de-divulgacao', 'email-marketing', 'especificacao-de-app', 'pesquisa-de-dores', 'roteiro-de-video-curto']);
  assert.match(app.read('skills', 'email-marketing', 'SKILL.md'), /minha versão/, "the owner's file is never replaced");
  assert.equal(app.readJson('skills', '.instaladas').length, 12);
  const { skills } = await app.state();
  assert.ok(skills.some((s) => s.name === 'advogado-do-diabo' && s.source === 'empresa (KodeBots)'));
});

test('saving the settings keeps Portuguese and writes it to the file', async () => {
  const res = await app.call('PUT', 'settings', {});
  assert.equal(res.json.locale, 'pt');
  assert.equal(app.readJson('settings.json').locale, 'pt');
  assert.ok(!('caps' in res.json), 'the old capability groups are gone after a save');
  assert.deepEqual(res.json.tools.Bash, 'deny');
});

test('the record of an old bot is moved out of its folder, with a copy in the trash and a line in the diary', async () => {
  assert.equal(app.readJson('config', 'bots', 'ana.json').name, 'Ana');
  assert.ok(!app.has('bots', 'ana', 'bot.json'), 'no record left where the bot could rewrite it');
  const kept = app.trash().filter((n) => /^bot-ana-bot-\d+\.json$/.test(n));
  assert.equal(kept.length, 1);
  assert.equal(app.readJson('trash', kept[0]).role, 'Vendas', 'the old file is kept as it was');
  const diary = app.diary();
  assert.ok(diary.includes('Ana') && diary.includes(kept[0]), 'the diary says what moved and where the old file is');
  assert.match(diary, /modo de permissão: dontAsk/, 'and which permission mode the bot kept, for the owner to check');
});

test('the record and the board of an old project are moved too; the deliverables stay in the notes', async () => {
  assert.deepEqual(app.readJson('config', 'projects', 'antigo', 'projeto.json'), { id: 'antigo', name: 'Projeto Antigo', summary: 'Feito na versão anterior', created: 1700000000000 });
  assert.deepEqual(readdirSync(path.join(app.home, 'vault', 'Projetos', 'antigo')).sort(), ['01-pesquisa.md', 'PROPOSTA.md']);
  assert.equal(app.trash().filter((n) => /^projeto-antigo-(projeto|tarefas)-\d+\.json$/.test(n)).length, 2);
  const res = await app.call('GET', 'projects/antigo');
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.files.map((x) => x.path), ['01-pesquisa.md']);
  assert.ok(app.diary().includes('Projeto Antigo'));
});

test('old tasks are checked again on the way in: what is not a task is dropped, odd fields are reset', async () => {
  const tasks = (await app.call('GET', 'projects/antigo/tasks')).json;
  assert.equal(tasks.length, 2);
  assert.deepEqual({ id: tasks[0].id, title: tasks[0].title, status: tasks[0].status, bot: tasks[0].bot, file: tasks[0].file, note: tasks[0].note, created: tasks[0].created }, { id: 't1', title: 'Pesquisar', status: 'review', bot: 'ana', file: '01-pesquisa.md', note: 'feito', created: 1700000000001 });
  assert.match(tasks[1].id, /^t[0-9a-f]{8}$/, 'an id that could be a path is replaced');
  assert.deepEqual([tasks[1].title, tasks[1].status, tasks[1].file], ['Escrever', 'todo', '']);
});

test('the move is done once: a record planted later in the old places is not read', async () => {
  assert.ok(app.has('config', 'migrated.json'));
  mkdirSync(path.join(app.home, 'vault', 'Projetos', 'plantado'), { recursive: true });
  writeFileSync(path.join(app.home, 'vault', 'Projetos', 'plantado', 'projeto.json'), JSON.stringify({ id: 'plantado', name: 'Plantado' }));
  writeFileSync(path.join(app.home, 'vault', 'Projetos', 'antigo', 'tarefas.json'), JSON.stringify([{ id: 'x1', title: 'Tarefa plantada por um bot', status: 'todo' }]));
  const { projects } = await app.state();
  assert.deepEqual(projects.map((p) => p.id), ['antigo']);
  assert.ok(!(await app.call('GET', 'projects/antigo/tasks')).text.includes('plantada'));
});

test('the company text that was in the note is taken as the text the owner approved', async () => {
  assert.equal(app.read('config', 'company.md'), 'Confeitaria da Ana, em Olinda.');
  const state = await app.state();
  assert.equal(state.company, 'Confeitaria da Ana, em Olinda.');
  assert.equal(state.companyPending, false);
});

test('a connection file left by an old run is removed at start: it holds credentials', () => {
  assert.ok(!app.has('run', 'ana.mcp.json'));
  const hits = readdirSync(path.join(app.home, 'run')).filter((n) => readFileSync(path.join(app.home, 'run', n), 'utf8').includes(SECRET));
  assert.deepEqual(hits, []);
});
