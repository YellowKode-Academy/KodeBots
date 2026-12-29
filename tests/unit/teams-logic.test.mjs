// src/teams-logic.ts: what the ready-teams screen decides, apart from how it is drawn. Whether the
// coordinator box starts ticked is a decision about who runs the owner's company, so it is a rule
// with a test and not a line inside a screen.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';
import { installFakeDom } from './helpers/fake-dom.mjs';

let app;
let logic;
before(async () => {
  installFakeDom({ locale: 'pt' });
  app = await startApp();
  logic = await app.load('/src/teams-logic.ts');
});
after(() => app.close());

describe('whether the coordinator box starts ticked', () => {
  test('a team of the app: only over nobody, or over the starter coordinator nobody touched', () => {
    assert.equal(logic.bossTicked(true, { boss: '', bossStarter: false }), true, 'nobody coordinates');
    assert.equal(logic.bossTicked(true, { boss: 'Maestro', bossStarter: true }), true, 'the starter, as it came');
    assert.equal(logic.bossTicked(true, { boss: 'Maestro', bossStarter: false }), false, 'the starter, with instructions the owner wrote');
    assert.equal(logic.bossTicked(true, { boss: 'Guia', bossStarter: false }), false, 'a coordinator the owner chose');
  });

  test('a team from a file: never', () => {
    for (const now of [{ boss: '', bossStarter: false }, { boss: 'Maestro', bossStarter: true }, { boss: 'Guia', bossStarter: false }]) assert.equal(logic.bossTicked(false, now), false);
  });
});

describe('what each choice is said to mean', () => {
  test('with a coordinator today, both sentences name the two bots', () => {
    const { ticked, unticked } = logic.bossChoices('Guia', 'Maestro');
    assert.match(ticked, /^Marcado: Guia passa a receber os seus pedidos .* no lugar de Maestro\.$/);
    assert.match(unticked, /^Desmarcado: Maestro continua dividindo o trabalho da empresa e passa a conhecer os bots deste time\. Guia trabalha como especialista e não reparte tarefas/);
  });

  test('with nobody coordinating, the unticked sentence says the company stays without one', () => {
    const { ticked, unticked } = logic.bossChoices('Guia', '');
    assert.ok(!ticked.includes('no lugar de'));
    assert.match(unticked, /^Desmarcado: a empresa continua sem orquestrador, e você manda cada tarefa direto ao bot que deve fazer\. Guia trabalha como especialista/);
  });
});

describe('what is said about bots that get another name', () => {
  test('nothing when no bot is renamed', () => {
    assert.equal(logic.renameNote([{ name: 'Guia', was: '' }, { name: 'Ponte', was: '' }]), '');
  });

  test('each renamed bot, from the name in the file to the name here, and that the text still uses the old names', () => {
    const note = logic.renameNote([{ name: 'Guia 2', was: 'Guia' }, { name: 'Ponte', was: '' }, { name: 'Balcão 3', was: 'Balcão' }]);
    assert.ok(note.includes('Guia → Guia 2, Balcão → Balcão 3.'));
    assert.ok(!note.includes('Ponte'));
    assert.match(note, /ainda fala nos nomes originais/);
  });
});

describe('what is said about text nobody could see', () => {
  test('nothing for a clean file, one character and several', () => {
    assert.equal(logic.hiddenNote(0), '');
    assert.match(logic.hiddenNote(1), /retirado: 1 caractere\./);
    assert.match(logic.hiddenNote(62), /retirado: 62 caracteres\./);
  });

  test('the instructions a bot file is shown with are the ones that will be stored', () => {
    const tag = String.fromCodePoint(0xe0041);
    const seen = logic.readable({ soul: `# Bot\u200b\n\nDo it.${tag}${tag}`, bot: { helpers: [{ name: 'A\u202eB', description: 'x', prompt: 'y' }] }, proofs: [{ ask: 'q\u200b', expect: 'e' }] });
    assert.equal(seen.soul, '# Bot\n\nDo it.');
    assert.equal(seen.hidden, 5);
  });
});

describe('what is said about a saved team file', () => {
  test('nothing when the file holds everything', () => {
    assert.deepEqual(logic.leftNotes({ routines: 0, tasksCut: [], soulsCut: [], masked: false }), []);
    assert.deepEqual(logic.leftNotes(undefined), []);
  });

  test('one sentence for each thing that was left out, cut or masked', () => {
    const notes = logic.leftNotes({ routines: 2, tasksCut: ['Cobrança'], soulsCut: ['Guia', 'Ponte'], masked: true });
    assert.equal(notes.length, 4);
    assert.match(notes[0], /^2 rotinas destes bots ficaram de fora do arquivo, que leva no máximo 12\.$/);
    assert.match(notes[1], /cortada no fim: Cobrança$/);
    assert.match(notes[2], /cortadas no fim: Guia, Ponte$/);
    assert.match(notes[3], /trocada por •••/);
    assert.match(logic.leftNotes({ routines: 1, tasksCut: [], soulsCut: [], masked: false })[0], /^Uma rotina destes bots ficou de fora/);
  });

  test('the file is named after the team, in plain letters', () => {
    assert.equal(logic.teamFileName('Consórcios & Cia.'), 'consorcios-cia.kodeteam.json');
    assert.equal(logic.teamFileName('  ../..\\evil  '), 'evil.kodeteam.json');
    assert.equal(logic.teamFileName('💐'), 'time.kodeteam.json');
    assert.ok(logic.teamFileName('a'.repeat(200)).length <= 54);
  });
});

describe('what a picked file is said to be', () => {
  const picked = (value, size) => {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    return { size: size ?? text.length, text: async () => text };
  };
  const bot = { kodebots: 'bot', version: 1, bot: { name: 'Vendas' }, soul: '# Vendas' };
  const team = { kodebots: 'team', version: 1, team: { name: 'Loja' }, bots: [bot], routines: [] };

  test('the right kind of file goes on', async () => {
    assert.deepEqual(await logic.readPicked('bot', picked(bot)), { file: bot });
    assert.deepEqual(await logic.readPicked('team', picked(team)), { file: team });
    assert.deepEqual(await logic.readPicked('team', picked('\uFEFF' + JSON.stringify(team))), { file: team }, 'a file saved with a mark at the start');
  });

  test('a team where a bot was asked for, and the reverse, is told where it goes', async () => {
    assert.match((await logic.readPicked('bot', picked(team))).problem, /^Este arquivo é de um time, não de um bot só\. Para trazê-lo, use "Times prontos"/);
    assert.match((await logic.readPicked('team', picked(bot))).problem, /^Este arquivo é de um bot só\. Feche esta janela e use "Importar um bot"/);
  });

  test('a file that is too big is said to be too big, and is not read', async () => {
    let read = false;
    const big = (size) => ({ size, text: async () => ((read = true), '{}') });
    assert.match((await logic.readPicked('bot', big(logic.MAX_BOT_FILE + 1))).problem, /^Este arquivo é grande demais para ser um bot do KodeBots/);
    assert.match((await logic.readPicked('team', big(logic.MAX_TEAM_FILE + 1))).problem, /^Este arquivo é grande demais para ser um time do KodeBots/);
    assert.equal(read, false);
    assert.ok('file' in (await logic.readPicked('team', picked(team, logic.MAX_BOT_FILE + 1))), 'a team may be bigger than one bot');
  });

  test('anything else is not a KodeBots file of that kind', async () => {
    for (const value of ['{ not json', '', 'null', '[]', '"text"', '7', { kodebots: 'project' }, {}, { kodebots: 'bot' }, { kodebots: 'bot', bot: { name: '' } }]) {
      assert.match((await logic.readPicked('bot', picked(value))).problem, /^Este arquivo não é um bot do KodeBots\./, JSON.stringify(value));
    }
    for (const value of ['{ not json', 'null', '[]', { kodebots: 'project' }, {}]) {
      assert.match((await logic.readPicked('team', picked(value))).problem, /^Este arquivo não é um time do KodeBots\./, JSON.stringify(value));
    }
  });
});
