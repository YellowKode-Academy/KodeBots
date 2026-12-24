// Fix 3, the bad day: the old record cannot be moved to the trash. No bot and no project may
// be lost, the owner is told in the diary, and the move is tried again on the next start.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { boot } from './helpers/harness.mjs';

let app;
before(async () => {
  app = await boot({
    prepare(home) {
      for (const d of ['bots/ana', 'vault/Projetos/loja']) mkdirSync(path.join(home, d), { recursive: true });
      writeFileSync(path.join(home, 'bots/ana/bot.json'), JSON.stringify({ id: 'ana', name: 'Ana', role: 'Vendas', mode: 'bypassPermissionsX', mcps: [], helpers: [] }));
      writeFileSync(path.join(home, 'bots/ana/SOUL.md'), '# Ana');
      writeFileSync(path.join(home, 'vault/Projetos/loja/projeto.json'), JSON.stringify({ id: 'loja', name: 'Loja Online', created: 1 }));
      writeFileSync(path.join(home, 'vault/Projetos/loja/tarefas.json'), JSON.stringify([{ id: 't1', title: 'Pesquisar', status: 'todo' }]));
      writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ locale: 'pt' }));
      writeFileSync(path.join(home, '.orquestrador'), 'ok');
      mkdirSync(path.join(home, 'skills'));
      // A file where the trash folder should be: nothing can be moved there.
      writeFileSync(path.join(home, 'trash'), 'not a folder');
    },
  });
});
after(() => app.close());

test('the bot and the project are still there, cleaned, and can be used', async () => {
  const state = (await app.call('GET', 'state')).json;
  assert.deepEqual(state.bots.map((b) => [b.id, b.mode]), [['ana', 'inherit']]);
  assert.deepEqual(state.projects.map((p) => p.name), ['Loja Online']);
  assert.deepEqual((await app.call('GET', 'projects/loja/tasks')).json.map((t) => t.title), ['Pesquisar']);
  assert.equal((await app.run({ bot: 'ana', task: 'oi' })).of('done')[0].ok, true);
});

test('nothing was lost: the old files are where they were', () => {
  assert.ok(app.has('bots', 'ana', 'bot.json'));
  assert.ok(app.has('vault', 'Projetos', 'loja', 'projeto.json'));
  assert.ok(app.has('vault', 'Projetos', 'loja', 'tarefas.json'));
});

test('the diary says it, and the move stays pending for the next start', () => {
  assert.match(app.diary(), /não conseguiu mover o cadastro do bot Ana/);
  assert.match(app.diary(), /não conseguiu mover o cadastro do projeto "Loja Online"/);
  assert.equal(app.has('config', 'migrated.json'), false);
});
