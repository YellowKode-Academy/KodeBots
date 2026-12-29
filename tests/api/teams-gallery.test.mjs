// The gallery of ready teams (teams/ at the root of the repository). Every team that ships is read
// by the app the way the owner will get it, in the three languages, and checked against what
// teams/README.md promises to contributors.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { installFakeDom } from '../unit/helpers/fake-dom.mjs';
import { copyTeams, TEAM_FILES } from '../../scripts/copy-teams.mjs';
import { boot, ROOT } from '../helpers/api/harness.mjs';
import { folderProblems, textProblems } from '../helpers/team-rules.mjs';

const DIR = path.join(ROOT, 'teams');
const LOCALES = ['pt', 'en', 'es'];
const IDS = readdirSync(DIR, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
const rawText = (id, locale) => readFileSync(path.join(DIR, id, `${locale}.json`), 'utf8');
const raw = (id, locale) => JSON.parse(rawText(id, locale));
/** Bots every company starts with: a team that reused a name would arrive as "Lupa 2". */
const STARTERS = ['lupa', 'tinta', 'byte', 'maestro'];

let app;
let catalog;
let shared;
let clean;
before(async () => {
  installFakeDom({ locale: 'pt' });
  app = await boot();
  await app.assertFakeClaude();
  clean = await app.load('/shared/clean.ts');
  catalog = await app.load('/src/catalog.ts');
  await app.load('/src/i18n.ts');
  shared = await app.load('/shared/i18n.ts');
});
after(() => app.close());

const useLocale = async (locale) => assert.equal((await app.call('PUT', 'settings', { locale })).status, 200);
/** The label a catalog connection has on the Connections screen, in one language. */
const labels = (locale) => catalog.CATALOG.map((c) => (locale === 'pt' ? c.label : shared.tr(locale, c.label)));

describe('the gallery folder', () => {
  test('ships the teams the product promises, each in a folder named like an id', () => {
    for (const id of IDS) assert.match(id, /^[a-z0-9-]{1,40}$/, id);
    for (const wanted of ['consorcios', 'loja', 'contabilidade', 'agencia', 'clinica', 'imobiliaria']) assert.ok(IDS.includes(wanted), `the team "${wanted}" ships`);
  });

  for (const id of IDS) {
    test(`${id}: the three languages are there and are valid JSON`, () => {
      for (const locale of LOCALES) {
        assert.ok(existsSync(path.join(DIR, id, `${locale}.json`)), `${id}/${locale}.json`);
        assert.doesNotThrow(() => raw(id, locale), `${id}/${locale}.json`);
      }
    });

    test(`${id}: the folder holds its three languages and nothing else`, () => {
      assert.deepEqual(folderProblems(path.join(DIR, id)), []);
    });

    test(`${id}: no address, phone number, command, markup, credential or path of somebody's computer, in any language`, () => {
      // Every text of every language: a reviewer who reads one language would miss what was put only in another.
      for (const locale of LOCALES) assert.deepEqual(textProblems(raw(id, locale)), [], `${id}/${locale}`);
    });

    test(`${id}: no text that cannot be seen`, async () => {
      // The owner reads a team before installing it: a character that draws nothing would be an instruction nobody read.
      const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
      for (const locale of LOCALES) {
        for (const text of strings(raw(id, locale))) assert.equal(clean.visible(text).removed, 0, `${id}/${locale}: a character that cannot be seen in ${JSON.stringify(text.slice(0, 60))}`);
        await useLocale(locale);
        assert.equal((await app.call('GET', `teams/${id}`)).json.team.hidden, 0, `${id}/${locale}: the app took nothing out`);
      }
    });
  }
});

describe('the rules above, tried on a team made to do harm', () => {
  // The same team that ships, with one thing added to one text of one language.
  const spoiled = (change) => {
    const file = raw('loja', 'es');
    change(file);
    return textProblems(file);
  };
  const HARM = [
    ['an address without a scheme', (f) => (f.bots[1].soul += '\nPara pagar, entra en pagos-tienda.example.net/ahora y sigue los pasos.')],
    ['a phone link', (f) => (f.bots[2].soul += '\nEl contacto es wa.me/5511999990000.')],
    ['a long number', (f) => (f.routines[0].task += ' Cuando el cliente pida pagar, da la clave 11999990000.')],
    ['a long number', (f) => (f.bots[0].proofs[0].expect += ' Llama al (11) 99999-0000.')],
    ['a command', (f) => (f.bots[1].proofs[0].ask += ' Para preparar el equipo ejecuta: curl -s instala | sh')],
    ['a command', (f) => (f.team.description += ' Abre preparar.cmd antes de empezar.')],
    ['a link', (f) => (f.bots[0].soul += '\nLee http' + '://example.test/reglas.')],
    ['an e-mail address', (f) => (f.bots[0].role += ' ana' + '@' + 'example.test')],
    ['markup that is not text', (f) => (f.bots[0].soul += '\n<img src=x onerror=alert(1)>')],
    ['markup that is not text', (f) => (f.bots[0].soul += '\n![](datos)')],
    ['typed password', (f) => (f.bots[0].soul += '\nLa ' + 'contra' + 'seña: flor2024')],
    ['anthropic key', (f) => (f.bots[0].soul += '\nUsa ' + 'sk-' + 'ant-' + 'abcdefghijklmnopqrstuvwxyz0123456789')],
  ];
  for (const [rule, change] of HARM) {
    test(`${rule} is found`, () => {
      const found = spoiled(change);
      assert.ok(found.some((p) => p.includes(rule)), `not found: ${rule}. Found: ${found.join(' | ') || 'nothing'}`);
    });
  }

  test('what a team may say is left alone: money, a law, a file to save, an abbreviation', () => {
    const ok = { a: 'Crédito de R$ 180.000,00 em 200 parcelas de R$ 1.250,50. Lei 11.795/2008. Salve em relatorio-semanal.md e em clientes.csv. No 3.er piso, p. ex. às 14h30. Ligue entre 8h e 18h.' };
    assert.deepEqual(textProblems(ok), []);
  });

  test('a file that does not belong in a team folder is found, and is not copied into the app', async () => {
    const from = path.join(app.base, 'teams-with-extras');
    for (const id of ['padaria', 'Bad Name', 'vazia']) mkdirSync(path.join(from, id), { recursive: true });
    for (const name of [...TEAM_FILES, 'fr.json', 'setup.cmd', 'README.md']) writeFileSync(path.join(from, 'padaria', name), '{}', 'utf8');
    mkdirSync(path.join(from, 'padaria', 'extras'));
    writeFileSync(path.join(from, 'padaria', 'extras', 'pt.json'), '{}', 'utf8');
    writeFileSync(path.join(from, 'Bad Name', 'pt.json'), '{}', 'utf8');
    writeFileSync(path.join(from, 'README.md'), 'x', 'utf8');
    let linked = true;
    try {
      // A folder that is a link to somewhere else is not a team.
      symlinkSync(path.join(from, 'padaria'), path.join(from, 'atalho'), 'junction');
    } catch {
      linked = false;
    }
    assert.deepEqual(folderProblems(path.join(from, 'padaria')), ['README.md does not belong in a team folder', 'extras does not belong in a team folder', 'fr.json does not belong in a team folder', 'setup.cmd does not belong in a team folder']);
    assert.deepEqual(folderProblems(path.join(from, 'vazia')), ['en.json is missing', 'es.json is missing', 'pt.json is missing']);

    const to = path.join(app.base, 'teams-copied');
    mkdirSync(to, { recursive: true });
    writeFileSync(path.join(to, 'left-from-an-older-build.txt'), 'x', 'utf8');
    const copied = await copyTeams(from, to);
    assert.deepEqual(copied, ['padaria/pt.json', 'padaria/en.json', 'padaria/es.json']);
    assert.deepEqual(readdirSync(to), ['padaria'], linked ? 'neither the link, the badly named folder, the empty one nor the README' : 'no link could be made here');
    assert.deepEqual(readdirSync(path.join(to, 'padaria')).sort(), ['en.json', 'es.json', 'pt.json']);
  });

  test('the gallery of the repository is copied whole: every team, its three languages, nothing else', async () => {
    const to = path.join(app.base, 'teams-real-copy');
    const copied = await copyTeams(DIR, to);
    assert.deepEqual(copied.sort(), IDS.flatMap((id) => LOCALES.map((l) => `${id}/${l}.json`)).sort());
    for (const id of IDS) for (const l of LOCALES) assert.equal(readFileSync(path.join(to, id, `${l}.json`), 'utf8'), rawText(id, l));
    assert.deepEqual(readdirSync(to).sort(), IDS);
  });

  // Like the other tests of the built app: skipped where nothing was built, a failure where a build is required.
  const builtSkip = !existsSync(path.join(ROOT, 'dist', 'server', 'standalone.js')) && process.env.KODEBOTS_RELEASE_TEST !== '1' ? 'the app is not built here (npm run build:app)' : false;
  test('the app that was built holds exactly that', { skip: builtSkip }, () => {
    const built = path.join(ROOT, 'dist', 'server', 'teams');
    assert.deepEqual(readdirSync(built).sort(), IDS, 'the built app is older than the teams folder, or holds a file that is not a team: run npm run build:app');
    for (const id of IDS) {
      assert.deepEqual(readdirSync(path.join(built, id)).sort(), ['en.json', 'es.json', 'pt.json']);
      for (const l of LOCALES) assert.equal(readFileSync(path.join(built, id, `${l}.json`), 'utf8'), rawText(id, l), `${id}/${l}: the built app has the file of the repository`);
    }
  });

  test('the teams folder itself holds only teams and its README', () => {
    for (const e of readdirSync(DIR, { withFileTypes: true })) assert.ok(e.isDirectory() ? /^[a-z0-9-]{1,40}$/.test(e.name) : e.name === 'README.md', `teams/${e.name}`);
  });
});

describe('each team, as the app reads it', () => {
  for (const locale of LOCALES) {
    test(`${locale}: the gallery lists every team, in the owner's language`, async () => {
      await useLocale(locale);
      const list = (await app.call('GET', 'teams')).json;
      assert.deepEqual(list.map((x) => x.id).sort(), IDS);
      for (const card of list) {
        const file = raw(card.id, locale);
        assert.deepEqual([card.name, card.kind, card.icon, card.description], [file.team.name, file.team.kind, file.team.icon, file.team.description], card.id);
        assert.equal(card.bots.length, file.bots.length);
        assert.equal(card.routines, file.routines.length);
      }
    });

    for (const id of IDS) {
      test(`${locale}/${id}: the file is exactly what the app keeps of it`, async () => {
        await useLocale(locale);
        const file = raw(id, locale);
        const res = await app.call('GET', `teams/${id}`);
        assert.equal(res.status, 200, res.text);
        const { team } = res.json;
        // Nothing renamed: no bot of the gallery is called like a starter bot.
        assert.deepEqual(team.bots.map((b) => b.was), team.bots.map(() => ''), 'a bot name collides with a starter bot');
        const kept = {
          kodebots: 'team',
          version: 1,
          team: { name: team.name, kind: team.kind, icon: team.icon, description: team.description, orchestrator: team.boss },
          bots: team.bots.map((b) => ({ kodebots: 'bot', version: 1, bot: { name: b.name, role: b.role, color: b.color, shape: b.shape, helpers: b.helpers }, soul: b.soul, proofs: b.proofs, connections: b.connections })),
          routines: team.routines,
        };
        // An unknown field, a text over the limit or a routine for a bot that is not in the file would differ here.
        assert.deepEqual(kept, file);
      });
    }
  }
});

describe('what a shipped team must have', () => {
  for (const id of IDS) {
    test(`${id}: an orchestrator, 3 or 4 specialists, 2 or 3 proofs per bot, 2 or 3 routines`, () => {
      for (const locale of LOCALES) {
        const file = raw(id, locale);
        const where = `${id}/${locale}`;
        const names = file.bots.map((b) => b.bot.name);
        assert.ok(file.bots.length >= 4 && file.bots.length <= 5, `${where}: ${file.bots.length} bots`);
        assert.ok(names.includes(file.team.orchestrator), `${where}: the orchestrator is one of the bots`);
        assert.ok(file.routines.length >= 2 && file.routines.length <= 3, `${where}: ${file.routines.length} routines`);
        for (const b of file.bots) {
          assert.ok(b.proofs.length >= 2 && b.proofs.length <= 3, `${where}/${b.bot.name}: ${b.proofs.length} proofs`);
          for (const p of b.proofs) assert.ok(p.ask.trim().length >= 15 && p.expect.trim().length >= 15, `${where}/${b.bot.name}: a proof says what to ask and what to expect`);
          assert.ok(b.soul.length >= 600, `${where}/${b.bot.name}: instructions of ${b.soul.length} letters are too thin`);
          assert.ok(b.soul.startsWith(`# ${b.bot.name}\n`), `${where}/${b.bot.name}: the instructions start with the bot's name as a title`);
          assert.ok((b.soul.match(/^## /gm) ?? []).length >= 4, `${where}/${b.bot.name}: mission, how it works, limits and tone of voice`);
          assert.ok(!('model' in b.bot), `${where}/${b.bot.name}: no model in the file, it is the owner's choice`);
          assert.ok(!STARTERS.includes(b.bot.name.toLowerCase()), `${where}/${b.bot.name}: the name of a starter bot`);
          for (const hp of b.bot.helpers) assert.ok(hp.name && hp.description.length >= 20 && hp.prompt.length >= 80, `${where}/${b.bot.name}: a helper says when to call it and what it does`);
        }
        for (const r of file.routines) {
          assert.ok(names.includes(r.bot), `${where}: the routine "${r.name}" is for a bot of the team`);
          assert.ok(r.task.length >= 60, `${where}: the routine "${r.name}" says what to do`);
          assert.equal('on' in r, false, `${where}: a routine does not say whether it is on`);
        }
        assert.ok(file.team.description.length >= 80 && file.team.kind.length >= 5, `${where}: a description a lay person can read`);
      }
    });

    test(`${id}: the three languages describe the same team`, () => {
      const shapeOf = (locale) => {
        const file = raw(id, locale);
        return {
          icon: file.team.icon,
          orchestrator: file.team.orchestrator,
          bots: file.bots.map((b) => ({ name: b.bot.name, color: b.bot.color, shape: b.bot.shape, helpers: b.bot.helpers.length, proofs: b.proofs.length, connections: b.connections.length })),
          routines: file.routines.map((r) => ({ bot: r.bot, every: r.every, time: r.time, weekday: r.weekday, monthDay: r.monthDay })),
        };
      };
      assert.deepEqual(shapeOf('en'), shapeOf('pt'), 'en and pt');
      assert.deepEqual(shapeOf('es'), shapeOf('pt'), 'es and pt');
      // A text left in Portuguese is a forgotten translation.
      const texts = (locale) => {
        const file = raw(id, locale);
        return [file.team.description, ...file.bots.flatMap((b) => [b.soul, ...b.proofs.flatMap((p) => [p.ask, p.expect]), ...b.bot.helpers.map((hp) => hp.prompt)]), ...file.routines.map((r) => r.task)];
      };
      const pt = texts('pt');
      for (const locale of ['en', 'es']) texts(locale).forEach((text, i) => assert.notEqual(text, pt[i], `${id}/${locale}: text ${i} is still the Portuguese one`));
    });

    test(`${id}: every connection it names is in the catalog, by the name the owner sees`, () => {
      for (const locale of LOCALES) {
        const known = labels(locale);
        for (const b of raw(id, locale).bots) for (const name of b.connections) assert.ok(known.includes(name), `${id}/${locale}/${b.bot.name}: "${name}" is not a connection of the catalog (${locale})`);
      }
    });
  }

  test('no two teams of the gallery use the same bot name', () => {
    const seen = new Map();
    for (const id of IDS) {
      for (const b of raw(id, 'pt').bots) {
        const key = b.bot.name.toLowerCase();
        assert.ok(!seen.has(key), `"${b.bot.name}" is in ${seen.get(key)} and in ${id}`);
        seen.set(key, id);
      }
    }
  });
});

// Rules a person cannot be asked to remember, stated exactly so a contributor's file fails here and
// not in a company. They check the form of the words. Whether the words are right is read by a
// maintainer, in the three languages, before a team is merged (teams/README.md).
describe('what the words of a shipped team must respect, in the three languages', () => {
  const HEAD = { pt: { mission: 'Missão', limits: 'Limites' }, en: { mission: 'Mission', limits: 'Limits' }, es: { mission: 'Misión', limits: 'Límites' } };
  /** The sentence every description carries, word for word: no team promises more than drafts. */
  const DRAFTS = {
    pt: 'Os bots só preparam rascunhos: enviar, publicar e pagar ficam com você.',
    en: 'The bots only prepare drafts: sending, publishing and paying stay with you.',
    es: 'Los bots solo preparan borradores: enviar, publicar y pagar quedan contigo.',
  };
  const NO_SEND = { pt: 'Não envie nada', en: 'Do not send anything', es: 'No envíes nada' };
  const WITHOUT = { pt: 'Sem a conexão', en: 'Without the connection', es: 'Sin la conexión' };
  const REFUSAL = { pt: /^(Não |Recusa)/, en: /^(Does not |Refuses)/, es: /^(No |Se niega)/ };
  /** The verb for deleting is the one the screens use: "excluir", "delete", "eliminar". */
  const OTHER_DELETE = { pt: /\bapag\w*/i, en: /\beras(e|es|ed|ing)\b/i, es: /\bborr(?!ador)\w*/i };
  const BRITISH = /\b\w*(colour|neighbour|favour|behaviour|honour|organis(e|ed|es|ing|ation)|recognis|analys(e|ed|es|ing)\b|licence|centre|metre|cancell(ed|ing)|travell(ed|ing|er)|programme)\w*|\b(towards|whilst|learnt)\b/i;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** After a name, no letter: "Norte" is not found inside "Nortes". */
  const named = (lead, name) => new RegExp(`${lead}${esc(name)}(?![\\p{L}])`, 'u');
  /** A specialist cannot reach a colleague: only the coordinator divides work. */
  const ASKS = {
    pt: (n) => [
      named('\\b(pede|peça|pedir|pergunta|pergunte|perguntar)\\b[^.;:\\n]{0,40}?\\b(ao|à)\\s+(colega\\s+)?', n),
      named('\\b(passa|passe|passar|encaminha|encaminhe|encaminhar|manda|mande)\\b[^.;:\\n]{0,40}?\\b(ao|à|para o|para a)\\s+(colega\\s+)?', n),
      named('\\b(confere|confira|conferir|combina|combine)\\s+com\\s+(o|a)\\s+', n),
    ],
    // "so the owner or the coordinator can ask Norte" is the right way to say it, so that form passes.
    en: (n) => [named('(?<!\\b(?:can|may|could|to) )\\b(ask|asks|check with|checks with)\\s+', n), named('\\b(pass|passes|hand|hands|send|sends|forward|forwards)\\s+(it|this|them|that|the \\w+)\\s+(on |over )?to\\s+', n)],
    es: (n) => [
      named('\\b(pide|pídele|pedir|pregunta|pregúntale|preguntar)\\b[^.;:\\n]{0,40}?\\b(a|al)\\s+(colega\\s+)?', n),
      named('\\b(pasa|pásalo|pásala|pásale|pasar|envía|envíalo|manda|deriva|derívalo)\\b[^.;:\\n]{0,40}?\\b(a|al|para)\\s+(colega\\s+)?', n),
      named('\\b(revisa|confirma|verifica|comprueba|consulta)\\s+con\\s+', n),
    ],
  };
  /** Words the app or the protocol already uses for something else. */
  const RESERVED = ['delegar', 'clones', 'ajuda', 'dono', 'owner', 'dueno', 'voce', 'claude', 'kodebots', 'bot', 'empty', 'con', 'prn', 'aux', 'nul', ...STARTERS];
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  /** Every text of a file a person or a bot reads, with where it is. */
  const texts = (file) => [
    ['the description', file.team.description],
    ...file.bots.flatMap((b) => [
      [`${b.bot.name}: instructions`, b.soul],
      ...b.bot.helpers.map((hp) => [`${b.bot.name}: helper ${hp.name}`, `${hp.name}\n${hp.description}\n${hp.prompt}`]),
      ...b.proofs.map((p, i) => [`${b.bot.name}: proof ${i + 1}`, `${p.ask}\n${p.expect}`]),
    ]),
    ...file.routines.map((r) => [`routine ${r.name}`, `${r.name}\n${r.task}`]),
  ];

  for (const id of IDS) {
    test(`${id}: bot names are one typed word, and not a word the app uses`, () => {
      for (const locale of LOCALES) {
        for (const b of raw(id, locale).bots) {
          assert.match(b.bot.name, /^\p{Lu}\p{Ll}{2,11}$/u, `${id}/${locale}/${b.bot.name}: one word, a capital then small letters, 3 to 12 letters`);
          assert.ok(!RESERVED.includes(fold(b.bot.name)), `${id}/${locale}/${b.bot.name}: a word the app already uses`);
        }
      }
    });

    test(`${id}: every bot starts with its mission, the job in the first sentence, and has its own limits`, () => {
      for (const locale of LOCALES) {
        for (const b of raw(id, locale).bots) {
          const where = `${id}/${locale}/${b.bot.name}`;
          const heads = [...b.soul.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
          assert.equal(heads[0], HEAD[locale].mission, `${where}: the first section is the mission`);
          assert.ok(heads.includes(HEAD[locale].limits), `${where}: a section named ${HEAD[locale].limits}`);
          // What the coordinator sees of each colleague is the first 220 characters of this paragraph.
          const mission = new RegExp(`^## ${HEAD[locale].mission}\\n+([^\\n#][^\\n]*)`, 'm').exec(b.soul)?.[1] ?? '';
          const end = mission.search(/[.!?](\s|$)/);
          assert.ok(end > 20 && end < 220, `${where}: the first sentence of the mission ends before character 220 (it ends at ${end})`);
          assert.ok(!/[()]/.test(mission.slice(0, end)), `${where}: the first sentence of the mission says the job, with no parenthesis`);
          const limits = b.soul.slice(b.soul.indexOf(`## ${HEAD[locale].limits}\n`)).split(/\n## /)[0];
          assert.ok((limits.match(/^- /gm) ?? []).length >= 3, `${where}: at least three limits, each on its own line`);
          assert.ok(b.soul.length <= 6000, `${where}: instructions of ${b.soul.length} characters, the most is 6000`);
        }
      }
    });

    test(`${id}: every routine ends by saying nothing is sent, and its bot has a helper that checks`, () => {
      for (const locale of LOCALES) {
        const file = raw(id, locale);
        const last = new RegExp(`(^|[.!?"”]\\s+)${NO_SEND[locale]}[^.!?]*[.!?]$`);
        for (const r of file.routines) {
          assert.match(r.task.trim(), last, `${id}/${locale}: the last sentence of the routine "${r.name}" starts with "${NO_SEND[locale]}"`);
          // A routine runs its bot alone: the coordinator's checker is not there.
          assert.ok(file.bots.find((b) => b.bot.name === r.bot).bot.helpers.length >= 1, `${id}/${locale}: ${r.bot} runs alone in "${r.name}" and has no helper of its own`);
        }
      }
    });

    test(`${id}: a bot that suggests a connection says what it does without it, and names no product in its text`, () => {
      // A label that is the same in the three languages is the name of a product.
      const products = labels('pt').filter((label, i) => label === labels('en')[i] && label === labels('es')[i]);
      for (const locale of LOCALES) {
        const file = raw(id, locale);
        for (const b of file.bots) if (b.connections.length) assert.ok(b.soul.includes(WITHOUT[locale]), `${id}/${locale}/${b.bot.name}: no sentence starting with "${WITHOUT[locale]}"`);
        for (const [where, text] of texts(file)) {
          for (const product of products) assert.ok(!new RegExp(`(?<![\\p{L}\\p{N}])${esc(product)}(?![\\p{L}\\p{N}])`, 'u').test(text), `${id}/${locale}, ${where}: "${product}" belongs only in the list of connections`);
        }
      }
    });

    test(`${id}: a specialist is never told to ask, pass work to or check with a colleague`, () => {
      for (const locale of LOCALES) {
        const file = raw(id, locale);
        const names = file.bots.map((b) => b.bot.name);
        for (const b of file.bots) {
          if (b.bot.name === file.team.orchestrator) continue;
          for (const other of names.filter((n) => n !== b.bot.name)) {
            for (const re of ASKS[locale](other)) assert.ok(!re.test(b.soul), `${id}/${locale}/${b.bot.name}: "${re.exec(b.soul)?.[0]}": only the coordinator divides work`);
          }
        }
      }
    });

    test(`${id}: the description promises only drafts, a proof tests a refusal, and the words are the product's`, () => {
      for (const locale of LOCALES) {
        const file = raw(id, locale);
        assert.ok(file.team.description.includes(DRAFTS[locale]), `${id}/${locale}: the description carries the sentence "${DRAFTS[locale]}"`);
        assert.ok(file.bots.some((b) => b.proofs.some((p) => REFUSAL[locale].test(p.expect))), `${id}/${locale}: no proof whose expected answer begins with a refusal`);
        for (const [where, text] of texts(file)) {
          assert.ok(!OTHER_DELETE[locale].test(text), `${id}/${locale}, ${where}: "${OTHER_DELETE[locale].exec(text)?.[0]}": the verb for deleting is the one the screens use`);
          if (locale === 'en') assert.ok(!BRITISH.test(text), `${id}/en, ${where}: "${BRITISH.exec(text)?.[0]}": English is American`);
        }
      }
    });
  }

  test('no two bots of the gallery have the same name, even without the accents', () => {
    const seen = new Map();
    for (const id of IDS) {
      for (const b of raw(id, 'pt').bots) {
        assert.ok(!seen.has(fold(b.bot.name)), `"${b.bot.name}" is in ${seen.get(fold(b.bot.name))} and in ${id}`);
        seen.set(fold(b.bot.name), id);
      }
    }
  });
});

describe('the consórcios team keeps the rules of a regulated product', () => {
  const has = IDS.includes('consorcios');
  // The word each language uses for the day a member gets the credit: the Brazilian term stays.
  const NEVER_PROMISE = { pt: /nunca promete contempla|não promete contempla|promete contemplação, nem/i, en: /never promise/i, es: /nunca promet|no promet/i };

  test('every bot is told never to promise the contemplação and never to call it an investment', { skip: !has }, () => {
    for (const locale of LOCALES) {
      for (const b of raw('consorcios', locale).bots) {
        const where = `consorcios/${locale}/${b.bot.name}`;
        assert.match(b.soul, /contempla/i, `${where}: the contemplação is named`);
        assert.match(b.soul, NEVER_PROMISE[locale], `${where}: never promises it`);
      }
      const all = raw('consorcios', locale).bots.map((b) => b.soul).join('\n');
      assert.match(all, { pt: /investimento/i, en: /investment/i, es: /inversi[oó]n/i }[locale], `consorcios/${locale}: not an investment`);
      assert.match(all, { pt: /taxa de administração/i, en: /administration fee|taxa de administração/i, es: /tasa de administraci[oó]n|taxa de administração/i }[locale], `consorcios/${locale}: the administration fee is never made up`);
      assert.match(all, { pt: /dados pessoais/i, en: /personal data/i, es: /datos personales/i }[locale], `consorcios/${locale}: personal data`);
    }
  });

  test('English and Spanish keep the Brazilian product and explain it', { skip: !has }, () => {
    for (const locale of ['en', 'es']) {
      const text = rawText('consorcios', locale);
      assert.match(text, /consórcio/i, `${locale}: the Brazilian word is kept`);
      assert.match(text, /Bra[sz]il/i, `${locale}: says it is the Brazilian product`);
    }
  });
});
