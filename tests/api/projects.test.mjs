// Projects and their task board: create, edit, delete (trash + diary), tasks, deliverables,
// and the "open folder" action, which only ever opens folders the app owns.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertCleanError, boot, ROOT } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
});
after(() => app.close());

const create = async (body) => {
  const res = await app.call('POST', 'projects', body);
  assert.equal(res.status, 200, res.text);
  return res.json;
};
const projDir = (id) => path.join(app.home, 'vault', 'Projetos', id);
const tasks = (id, body) => app.call('POST', `projects/${id}/tasks`, body);

describe('projects', () => {
  test('a new project gets an id, its folder and a proposal to fill in', async () => {
    const before = Date.now();
    const p = await create({ name: 'Cardápio de Verão' });
    assert.deepEqual({ id: p.id, name: p.name, summary: p.summary }, { id: 'cardapio-de-verao', name: 'Cardápio de Verão', summary: '' });
    assert.ok(p.created >= before - 5 && p.created <= Date.now() + 5);
    // The record lives where no bot writes; the folder in the notebook holds the proposal and the deliverables.
    assert.deepEqual(app.readJson('config', 'projects', p.id, 'projeto.json'), p);
    assert.deepEqual(readdirSync(projDir(p.id)), ['PROPOSTA.md']);
    const full = await app.call('GET', `projects/${p.id}`);
    assert.equal(full.status, 200);
    assert.equal(full.json.proposal, '# Cardápio de Verão\n\n## Goal\n\n## Scope\n\n## Deliverables\n\n## Steps\n\n## How to know it is done\n\n');
    assert.deepEqual(full.json.files, [], 'no deliverables yet');
    assert.equal(path.resolve(full.json.dir), projDir(p.id));
    assert.ok((await app.state()).projects.some((x) => x.id === p.id));
  });

  test('summary and proposal given on creation are stored, with their limits', async () => {
    const p = await create({ name: 'N'.repeat(100), summary: 'S'.repeat(500), proposal: '# Minha proposta\n\nTexto.' });
    assert.equal(p.name.length, 60);
    assert.equal(p.summary.length, 300);
    assert.match(p.id, /^[a-z0-9-]{1,40}$/);
    assert.equal((await app.call('GET', `projects/${p.id}`)).json.proposal, '# Minha proposta\n\nTexto.\n');
  });

  test('the same name twice gets a numbered id', async () => {
    const a = await create({ name: 'Site novo' });
    const b = await create({ name: 'Site Novo!' });
    assert.deepEqual([a.id, b.id], ['site-novo', 'site-novo-2']);
    assert.ok(existsSync(projDir('site-novo')) && existsSync(projDir('site-novo-2')));
  });

  test('a project needs a name; a name of symbols still gets an id', async () => {
    for (const name of [undefined, '', '   ', null]) {
      const res = await app.call('POST', 'projects', { name });
      assert.equal(res.status, 400, JSON.stringify(name));
      assertCleanError(res, app.home, 'no name');
    }
    const p = await create({ id: '../../evil', name: '../..' });
    assert.match(p.id, /^[a-z0-9-]{1,40}$/);
    assert.ok(!existsSync(path.join(app.home, 'vault', 'evil')) && !existsSync(path.join(app.home, 'evil')));
  });

  test('the list shows the newest project first', async () => {
    const { projects } = await app.state();
    const created = projects.map((p) => p.created);
    assert.deepEqual(created, [...created].sort((a, b) => b - a));
  });

  test('editing changes the name, the summary and the proposal; what is not sent stays', async () => {
    const p = await create({ name: 'Editar', summary: 'antes' });
    let res = await app.call('PUT', `projects/${p.id}`, { name: 'Editado', id: 'site-novo', created: 1 });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, { ...p, name: 'Editado' }, 'id and creation date cannot be changed');
    res = await app.call('PUT', `projects/${p.id}`, { summary: 'depois' });
    assert.deepEqual([res.json.name, res.json.summary], ['Editado', 'depois']);
    res = await app.call('PUT', `projects/${p.id}`, { summary: '' });
    assert.equal(res.json.summary, '', 'the summary can be emptied');
    res = await app.call('PUT', `projects/${p.id}`, { name: '   ' });
    assert.equal(res.json.name, 'Editado', 'a blank name keeps the current one');
    await app.call('PUT', `projects/${p.id}`, { proposal: 'x'.repeat(70_000) });
    assert.equal((await app.call('GET', `projects/${p.id}`)).json.proposal.length, 60_000);
    await app.call('PUT', `projects/${p.id}`, { proposal: 42 });
    assert.equal((await app.call('GET', `projects/${p.id}`)).json.proposal.length, 60_000, 'a proposal that is not a text is ignored');
    assert.equal((await app.call('GET', 'projects/site-novo')).json.name, 'Site novo');
  });

  test('unknown or malformed ids are a 404 on every project route', async () => {
    for (const id of ['ghost', 'UPPER', 'a'.repeat(50), 'x.json', '%20']) {
      for (const [method, route, body] of [['GET', `projects/${id}`], ['PUT', `projects/${id}`, { name: 'x' }], ['DELETE', `projects/${id}`], ['GET', `projects/${id}/tasks`], ['POST', `projects/${id}/tasks`, { title: 'x' }], ['GET', `projects/${id}/file?path=projeto.json`]]) {
        const res = await app.call(method, route, body);
        assert.equal(res.status, 404, `${method} ${route}`);
        assertCleanError(res, app.home, `${method} ${route}`);
      }
    }
    assert.ok(!existsSync(projDir('ghost')));
  });

  test('a folder that already exists in the notebook is never taken over by a new project', async () => {
    mkdirSync(projDir('ja-existe'), { recursive: true });
    writeFileSync(path.join(projDir('ja-existe'), 'antigo.md'), 'work of somebody');
    const p = await create({ name: 'Já existe' });
    assert.equal(p.id, 'ja-existe-2');
    assert.deepEqual(readdirSync(projDir('ja-existe')), ['antigo.md']);
    assert.equal((await app.call('GET', 'projects/ja-existe')).status, 404, 'a folder alone is not a project');
  });

  test('a project whose folder was removed gets the folder back, empty', async () => {
    const p = await create({ name: 'Pasta Sumiu' });
    rmSync(projDir(p.id), { recursive: true });
    const full = await app.call('GET', `projects/${p.id}`);
    assert.equal(full.status, 200);
    assert.deepEqual([full.json.name, full.json.proposal, full.json.files], ['Pasta Sumiu', '', []]);
    assert.ok(existsSync(projDir(p.id)));
  });

  test('a deleted project goes to the trash with everything in it and is written in the diary', async () => {
    const p = await create({ name: 'Vai Embora' });
    writeFileSync(path.join(projDir(p.id), 'entrega.md'), 'trabalho de uma semana');
    await tasks(p.id, { title: 'Uma tarefa' });
    const res = await app.call('DELETE', `projects/${p.id}`);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, { ok: true });
    assert.equal((await app.call('GET', `projects/${p.id}`)).status, 404);
    assert.ok(!(await app.state()).projects.some((x) => x.id === p.id));
    const kept = app.trash().filter((n) => n.startsWith(`projeto-${p.id}-`));
    assert.equal(kept.length, 1);
    assert.deepEqual(readdirSync(path.join(app.home, 'trash', kept[0])).sort(), ['PROPOSTA.md', 'entrega.md', 'projeto.json', 'tarefas.json']);
    assert.ok(!app.has('config', 'projects', p.id), 'the record leaves with the folder');
    assert.equal((await app.call('DELETE', `projects/${p.id}`)).status, 404, 'deleting twice');
    // Rule of the product: nothing is destroyed without a trace.
    const diary = app.diary();
    assert.ok(diary.includes(p.id) || diary.includes('Vai Embora'), `the diary names the deleted project; diary is: ${JSON.stringify(diary)}`);
  });
});

describe('task board', () => {
  let pid;
  before(async () => {
    pid = (await create({ name: 'Quadro' })).id;
  });

  test('a project starts with no tasks', async () => {
    const res = await app.call('GET', `projects/${pid}/tasks`);
    assert.deepEqual([res.status, res.json], [200, []]);
  });

  test('a new task gets an id and the defaults', async () => {
    const before = Date.now();
    const res = await tasks(pid, { title: 'Pesquisar concorrentes' });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.length, 1);
    const [t] = res.json;
    assert.match(t.id, /^t[0-9a-f]{8}$/);
    assert.deepEqual({ ...t, id: '', created: 0, updated: 0 }, { id: '', title: 'Pesquisar concorrentes', detail: '', status: 'todo', bot: '', sessionId: '', note: '', check: '', due: '', file: '', created: 0, updated: 0 });
    assert.ok(t.created >= before - 5 && t.updated >= t.created);
    assert.deepEqual(app.readJson('config', 'projects', pid, 'tarefas.json'), res.json, 'the board is kept with the record, outside the notebook');
    assert.ok(!existsSync(path.join(projDir(pid), 'tarefas.json')));
    assert.deepEqual((await app.call('GET', `projects/${pid}/tasks`)).json, res.json);
  });

  test('every field of a task is stored', async () => {
    const res = await tasks(pid, { id: 'etapa-2', title: 'Escrever o texto', detail: 'Três parágrafos.', status: 'review', bot: 'tinta', due: '2027-01-15', file: '02-texto.md', note: 'feito', check: 'ok: bom', sessionId: 'abc' });
    const t = res.json.find((x) => x.id === 'etapa-2');
    assert.deepEqual({ ...t, created: 0, updated: 0 }, { id: 'etapa-2', title: 'Escrever o texto', detail: 'Três parágrafos.', status: 'review', bot: 'tinta', sessionId: 'abc', note: 'feito', check: 'ok: bom', due: '2027-01-15', file: '02-texto.md', created: 0, updated: 0 });
  });

  test('a change names only what changes; the rest of the task stays', async () => {
    const before = (await app.call('GET', `projects/${pid}/tasks`)).json.find((x) => x.id === 'etapa-2');
    const res = await tasks(pid, { id: 'etapa-2', status: 'done' });
    const t = res.json.find((x) => x.id === 'etapa-2');
    assert.deepEqual({ ...t, updated: 0 }, { ...before, status: 'done', updated: 0 });
    assert.equal(t.created, before.created);
    assert.equal(res.json.length, 2, 'no task was added');
    const cleared = (await tasks(pid, { id: 'etapa-2', detail: '', note: '', due: '', file: '', bot: '' })).json.find((x) => x.id === 'etapa-2');
    assert.deepEqual([cleared.detail, cleared.note, cleared.due, cleared.file, cleared.bot, cleared.title], ['', '', '', '', '', 'Escrever o texto']);
  });

  test('status accepts the five columns and nothing else', async () => {
    for (const status of ['todo', 'doing', 'blocked', 'review', 'done']) assert.equal((await tasks(pid, { id: 'etapa-2', status })).json.find((x) => x.id === 'etapa-2').status, status);
    for (const bad of ['finished', '', 'DONE', 5, null, ['done']]) assert.equal((await tasks(pid, { id: 'etapa-2', status: bad })).json.find((x) => x.id === 'etapa-2').status, 'done', `invalid ${JSON.stringify(bad)} keeps the column`);
    assert.equal((await tasks(pid, { title: 'Status inventado', status: 'whatever' })).json.at(-1).status, 'todo');
  });

  test('the deadline is a date written as YYYY-MM-DD or nothing', async () => {
    const due = async (v) => (await tasks(pid, { id: 'etapa-2', due: v })).json.find((x) => x.id === 'etapa-2').due;
    assert.equal(await due('2027-03-09'), '2027-03-09');
    for (const bad of ['09/03/2027', '2027-3-9', 'amanhã', '2027-03-09T10:00', 20270309, null, '2027-03-09\n<script>']) assert.equal(await due(bad), '', JSON.stringify(bad));
  });

  test('the file of a task is a plain file name with an extension: never a path', async () => {
    const file = async (v) => (await tasks(pid, { id: 'etapa-2', file: v })).json.find((x) => x.id === 'etapa-2').file;
    for (const ok of ['01-pesquisa.md', 'relatorio_final.html', 'a.csv', 'Dados2.json', 'x.jsonl']) assert.equal(await file(ok), ok);
    const bad = ['../segredo.md', '..\\segredo.md', 'pasta/arquivo.md', 'pasta\\arquivo.md', '/etc/passwd', 'C:\\Windows\\win.ini', 'C:arquivo.md', 'sem-extensao', '.env', '.md', 'a.b.md', 'arquivo.MD', 'arquivo.m', 'arquivo.toolong', 'com espaço.md', 'ação.md', 'arquivo.md\n', 'arquivo.md\u0000', 'arquivo.md/', ' arquivo.md', 'x'.repeat(300) + '.md/../y.md', 7, null, { a: 1 }];
    for (const v of bad) assert.equal(await file(v), '', `${JSON.stringify(v)} is not accepted`);
  });

  test('a task can only be given to a bot that exists', async () => {
    const ok = (await tasks(pid, { title: 'Para a Lupa', bot: 'lupa' })).json.at(-1);
    assert.equal(ok.bot, 'lupa');
    for (const bot of ['ghost', '../lupa', 'LUPA', 'lupa; rm -rf']) {
      const res = await tasks(pid, { id: ok.id, bot });
      assert.ok(res.status < 500);
      const now = (await app.call('GET', `projects/${pid}/tasks`)).json.find((x) => x.id === ok.id);
      assert.ok(now.bot === 'lupa' || now.bot === '', `the unknown bot ${JSON.stringify(bot)} was stored as the owner of the task`);
      await tasks(pid, { id: ok.id, bot: 'lupa' });
    }
  });

  test('sizes are limited', async () => {
    const t = (await tasks(pid, { title: 'T'.repeat(500), detail: 'D'.repeat(9000), note: 'N'.repeat(2000), check: 'C'.repeat(2000), bot: 'b'.repeat(200), sessionId: 's'.repeat(200) })).json.at(-1);
    assert.deepEqual([t.title.length, t.detail.length, t.note.length, t.check.length], [140, 4000, 600, 400]);
    assert.ok(t.bot.length <= 40 && t.sessionId.length <= 60);
  });

  test('a new task needs a title; a made-up id is replaced unless it is a plain id', async () => {
    const before = (await app.call('GET', `projects/${pid}/tasks`)).json.length;
    for (const body of [{}, { title: '' }, { title: '   ' }, { detail: 'sem título' }, { id: 'nao-existe', status: 'done' }]) await tasks(pid, body);
    assert.equal((await app.call('GET', `projects/${pid}/tasks`)).json.length, before, 'nothing was added');
    const odd = (await tasks(pid, { id: '../../x', title: 'Id estranho' })).json.at(-1);
    assert.match(odd.id, /^t[0-9a-f]{8}$/);
    const plain = (await tasks(pid, { id: 'minha-etapa', title: 'Id simples' })).json.at(-1);
    assert.equal(plain.id, 'minha-etapa');
  });

  test('several tasks in one save keep their order; the same id twice is one task', async () => {
    const p = (await create({ name: 'Lote' })).id;
    const res = await tasks(p, { tasks: [{ id: 'a', title: 'Primeira' }, { id: 'b', title: 'Segunda', file: '02-b.md' }, { title: '' }, { id: 'a', title: 'Primeira, revisada' }, { title: 'Terceira' }] });
    assert.deepEqual(res.json.map((t) => t.title), ['Primeira, revisada', 'Segunda', 'Terceira']);
    assert.equal(new Set(res.json.map((t) => t.id)).size, 3);
  });

  test('at most 30 tasks per save and 200 per project', async () => {
    const p = (await create({ name: 'Limites' })).id;
    const batch = (n, tag) => ({ tasks: Array.from({ length: n }, (_, i) => ({ title: `${tag} ${i}` })) });
    assert.equal((await tasks(p, batch(50, 'a'))).json.length, 30);
    for (let i = 0; i < 6; i++) await tasks(p, batch(30, `b${i}`));
    const all = (await app.call('GET', `projects/${p}/tasks`)).json;
    assert.equal(all.length, 200);
    assert.equal((await tasks(p, { title: 'Uma a mais' })).json.length, 200);
    assert.equal((await tasks(p, { id: all[0].id, status: 'done' })).json[0].status, 'done', 'a full board can still be edited');
  });

  test('removing a task takes only that task away', async () => {
    const p = (await create({ name: 'Remover' })).id;
    await tasks(p, { tasks: [{ id: 'fica', title: 'Fica' }, { id: 'sai', title: 'Sai' }] });
    const res = await tasks(p, { remove: 'sai' });
    assert.deepEqual(res.json.map((t) => t.id), ['fica']);
    assert.deepEqual((await tasks(p, { remove: 'nao-existe' })).json.map((t) => t.id), ['fica']);
    assert.deepEqual((await tasks(p, { remove: '../fica' })).json.map((t) => t.id), ['fica']);
  });

  describe('wrong types never break the board', () => {
    const hostile = [null, 7, true, 'text', [], [null], [1, 'a'], {}, { a: null }, [[]]];
    for (const field of ['tasks', 'remove', 'id', 'title', 'detail', 'status', 'bot', 'sessionId', 'note', 'check', 'due', 'file']) {
      test(`${field} with wrong types`, async () => {
        const bad = [];
        for (const value of hostile) {
          const res = await tasks(pid, { title: 'Tipos', [field]: value });
          if (res.status >= 500) bad.push(`${JSON.stringify(value)} -> ${res.status} ${res.text.slice(0, 100)}`);
        }
        assert.deepEqual(bad, [], `POST tasks {${field}} must answer 200 or 4xx`);
        const now = await app.call('GET', `projects/${pid}/tasks`);
        assert.equal(now.status, 200);
        for (const t of now.json) {
          assert.match(t.id, /^[a-z0-9-]{1,40}$/);
          assert.ok(['todo', 'doing', 'blocked', 'review', 'done'].includes(t.status));
          for (const k of ['title', 'detail', 'bot', 'sessionId', 'note', 'check', 'due', 'file']) assert.equal(typeof t[k], 'string', `${k} of ${t.id}`);
        }
      });
    }
  });
});

describe('deliverables of a project', () => {
  let pid;
  before(async () => {
    pid = (await create({ name: 'Entregas' })).id;
    const dir = projDir(pid);
    mkdirSync(path.join(dir, 'evidencias'), { recursive: true });
    writeFileSync(path.join(dir, '01-pesquisa.md'), '# Pesquisa\n');
    writeFileSync(path.join(dir, 'evidencias', 'tela.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    writeFileSync(path.join(dir, 'pagina.html'), '<h1>oi</h1>');
    await tasks(pid, { title: 'Pesquisar', file: '01-pesquisa.md' });
  });

  test('lists what the bots saved in the project folder', async () => {
    const { files } = (await app.call('GET', `projects/${pid}`)).json;
    const names = files.map((f) => f.path).sort();
    for (const f of ['01-pesquisa.md', 'evidencias/tela.png', 'pagina.html']) assert.ok(names.includes(f), f);
    assert.ok(!names.includes('projeto.json') && !names.includes('PROPOSTA.md'));
  });

  test('the files the app keeps for itself are not shown as deliverables', async () => {
    const { files } = (await app.call('GET', `projects/${pid}`)).json;
    // The screen shows this list under "Deliverables": the task board file is not something a bot delivered.
    assert.deepEqual(files.map((f) => f.path).sort(), ['01-pesquisa.md', 'evidencias/tela.png', 'pagina.html']);
  });

  test('serves a deliverable with its type, sandboxed', async () => {
    const page = await app.call('GET', `projects/${pid}/file?path=pagina.html`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /^text\/html/);
    assert.equal(page.headers.get('content-security-policy'), 'sandbox allow-scripts');
    const png = await app.call('GET', `projects/${pid}/file?path=${encodeURIComponent('evidencias/tela.png')}`);
    assert.equal(png.headers.get('content-type'), 'image/png');
  });

  test('never serves anything outside the project folder', async () => {
    writeFileSync(path.join(app.home, 'outside.txt'), 'OUTSIDE-MARKER');
    const outside = path.join(app.home, 'outside.txt');
    for (const p of ['../../../outside.txt', '..\\..\\..\\outside.txt', 'evidencias/../../../../outside.txt', '../quadro/projeto.json', '../../Empresa.md', '../../../settings.json', outside, outside.replaceAll('\\', '/'), `/${outside}`, 'C:\\Windows\\win.ini', '/etc/passwd', '..%2f..%2f..%2foutside.txt', 'pagina.html\u0000', '', '.', 'evidencias', 'x'.repeat(5000)]) {
      const res = await app.call('GET', `projects/${pid}/file?path=${encodeURIComponent(p)}`);
      assert.ok([400, 404].includes(res.status), `${JSON.stringify(p.slice(0, 60))} -> ${res.status}`);
      assert.ok(!res.text.includes('OUTSIDE-MARKER') && !res.text.includes('permissionMode'));
      assertCleanError(res, app.home, p.slice(0, 60));
    }
  });
});

describe('open folder', () => {
  /** True when the OS could really start a file explorer from the test PATH; then nothing is opened here. */
  const explorerReachable = () => {
    const names = process.platform === 'win32' ? ['explorer', 'explorer.exe', 'explorer.com'] : [process.platform === 'darwin' ? 'open' : 'xdg-open'];
    const pathKey = Object.keys(process.env).find((k) => k.toLowerCase() === 'path');
    const dirs = [process.cwd(), ...(process.env[pathKey] ?? '').split(path.delimiter).filter(Boolean)];
    if (dirs.some((d) => names.some((n) => existsSync(path.join(d, n))))) return true;
    // The route must start the opener by its bare name (found through the PATH, which is restricted here).
    // If the code ever names a full path, a window would open: then the test is skipped.
    const source = readFileSync(path.join(ROOT, 'server', 'api.ts'), 'utf8');
    return !/const opener = process\.platform === 'win32' \? 'explorer' : process\.platform === 'darwin' \? 'open' : 'xdg-open';\s*\n\s*spawn\(opener, \[dir\]/.test(source);
  };

  test('refuses anything that is not one of the folders of the app', async () => {
    const outside = path.join(app.base, 'user');
    const cases = [
      {},
      { kind: 'folder', id: outside },
      { kind: 'path', path: outside },
      { kind: 'bot' },
      { kind: 'bot', id: 'ghost' },
      { kind: 'bot', id: '..' },
      { kind: 'bot', id: '../../..' },
      { kind: 'bot', id: outside },
      { kind: 'bot', id: 'lupa/../..' },
      { kind: 'bot', id: 'LUPA' },
      { kind: 'project', id: 'ghost' },
      { kind: 'project', id: '..' },
      { kind: 'project', id: 'C:\\Windows' },
      { kind: 'project' },
      { kind: ['home'] },
      { kind: 'HOME' },
      { kind: 'home ' },
      { kind: null, id: 'lupa' },
      { kind: 'Trash' },
      { kind: 'trash/..' },
      { dir: outside },
    ];
    for (const body of cases) {
      const res = await app.call('POST', 'open', body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assertCleanError(res, app.home, JSON.stringify(body));
    }
  });

  test('opens only the bot, project, notebook, trash or data folder, whatever else the request carries', async (t) => {
    if (explorerReachable()) return t.skip('a file explorer could be started from here; not opening windows in a test');
    const pid = (await create({ name: 'Abrir' })).id;
    const outside = path.join(app.base, 'user');
    const expect = [
      [{ kind: 'bot', id: 'lupa' }, path.join(app.home, 'bots', 'lupa')],
      [{ kind: 'project', id: pid }, projDir(pid)],
      [{ kind: 'vault' }, path.join(app.home, 'vault')],
      [{ kind: 'home' }, app.home],
      [{ kind: 'trash' }, path.join(app.home, 'trash')],
      // Extra fields that look like a path are ignored.
      [{ kind: 'vault', id: outside, dir: outside, path: outside }, path.join(app.home, 'vault')],
      [{ kind: 'home', id: '../..' }, app.home],
    ];
    for (const [body, dir] of expect) {
      const res = await app.call('POST', 'open', body);
      assert.equal(res.status, 200, res.text);
      assert.equal(path.resolve(res.json.dir), dir, JSON.stringify(body));
    }
  });
});

describe('the id made from a long name', () => {
  test('is cut at 30 characters and never ends in a hyphen', async () => {
    const res = await app.call('POST', 'projects', { name: 'Entender dores e concorrentes: doces por encomenda' });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.id, 'entender-dores-e-concorrentes');
  });
});
