// The gallery of ready teams (teams/ at the root of the repository). Every team that ships is read
// by the app the way the owner will get it, in the three languages, and checked against what
// teams/README.md promises to contributors.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { installFakeDom } from '../unit/helpers/fake-dom.mjs';
import { boot, ROOT } from '../helpers/api/harness.mjs';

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
before(async () => {
  installFakeDom({ locale: 'pt' });
  app = await boot();
  await app.assertFakeClaude();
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

    test(`${id}: no link, no e-mail address and no path of somebody's computer`, () => {
      for (const locale of LOCALES) {
        const text = rawText(id, locale);
        assert.equal(/https?:\/\/|www\./i.test(text), false, `${id}/${locale}: a link`);
        assert.equal(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(text), false, `${id}/${locale}: an e-mail address`);
        assert.equal(/[A-Za-z]:\\\\?Users|\/Users\/|\/home\/\w/i.test(text), false, `${id}/${locale}: a path of a user folder`);
      }
    });
  }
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
          bots: team.bots.map((b) => ({ kodebots: 'bot', version: 1, bot: { name: b.name, role: b.role, color: b.color, shape: b.shape, model: b.model, helpers: b.helpers }, soul: b.soul, proofs: b.proofs, connections: b.connections })),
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
          assert.equal(b.bot.model, '', `${where}/${b.bot.name}: the model is the owner's choice`);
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
