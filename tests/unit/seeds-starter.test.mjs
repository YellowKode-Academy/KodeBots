// server/seeds.ts and server/starter.ts: what a new installation starts with, in the three
// languages. The rule that matters most: nothing the owner wrote is ever replaced or moved.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { ROOT, startApp } from '../helpers/app.mjs';

const LOCALES = ['pt', 'en', 'es'];
const SKILLS_SOURCE = path.join(ROOT, 'server', 'skills');
const skillFile = (locale) => (locale === 'pt' ? 'SKILL.md' : `SKILL.${locale}.md`);
const SKILL_IDS = readdirSync(SKILLS_SOURCE, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
const source = (id, locale) => readFileSync(path.join(SKILLS_SOURCE, id, skillFile(locale)), 'utf8');

/** name and description of a SKILL file, read the way Claude Code reads the frontmatter. */
function frontmatter(text) {
  const head = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!head) return null;
  const field = (key) => new RegExp(`^${key}:[ \\t]*(.*)$`, 'm').exec(head[1])?.[1]?.trim().replace(/^["']|["']$/g, '') ?? '';
  return { name: field('name'), description: field('description'), body: text.slice(head[0].length), keys: [...head[1].matchAll(/^([\w-]+):/gm)].map((m) => m[1]) };
}
const nameOf = (id, locale) => frontmatter(source(id, locale)).name;

// Portuguese that cannot be English or Spanish.
const PORTUGUESE = { en: /[ãõ]|ç[aã]o|ções|\b(?:não|você|são|também|então|está|já)\b/i, es: /[ãõ]|ção|ções|\b(?:não|você|também|então)\b/i };

let app;
let seeds;
let starter;
let i18n;
before(async () => {
  // The installer finds the skills it ships relative to the working folder.
  process.chdir(ROOT);
  app = await startApp();
  seeds = await app.load('/server/seeds.ts');
  starter = await app.load('/server/starter.ts');
  i18n = await app.load('/server/i18n.ts');
});
after(() => app.close());

const newHome = () => mkdtempSync(path.join(tmpdir(), 'kodebots-unit-'));
/** Every file under a folder: { 'relative/path': 'content' }. */
function tree(dir, rel = '') {
  const out = {};
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const next = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) Object.assign(out, tree(path.join(dir, e.name), next));
    else out[next] = readFileSync(path.join(dir, e.name), 'utf8');
  }
  return out;
}
const folders = (home) => readdirSync(path.join(home, 'skills'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
const offered = (home) => JSON.parse(readFileSync(path.join(home, 'skills', '.instaladas'), 'utf8'));

describe('starter bots', () => {
  // Same rule the server uses to show a bot's mission (server/api.ts, mission()).
  const MISSION = /##\s*(?:Miss[aã]o|Mission|Misi[oó]n)\s*\n+([^\n#][^\n]*)/i;
  const HEADINGS = { pt: ['Missão', 'Como trabalha', 'Limites', 'Tom de voz'], en: ['Mission', 'How you work', 'Limits', 'Tone of voice'], es: ['Misión', 'Cómo trabajas', 'Límites', 'Tono de voz'] };

  test('every language starts with the same three bots, in the same order', () => {
    for (const locale of LOCALES) assert.deepEqual(seeds.seedBots(locale).map((b) => b.id), ['lupa', 'tinta', 'byte'], locale);
  });

  test('ids, names, colours and shapes do not change with the language', () => {
    const pick = (locale) => seeds.seedBots(locale).map(({ id, name, color, shape, mode, model, mcps }) => ({ id, name, color, shape, mode, model, mcps }));
    assert.deepEqual(pick('en'), pick('pt'));
    assert.deepEqual(pick('es'), pick('pt'));
    assert.deepEqual({ ...seeds.bossSeed('en'), role: '' }, { ...seeds.bossSeed('pt'), role: '' });
    assert.deepEqual({ ...seeds.bossSeed('es'), role: '' }, { ...seeds.bossSeed('pt'), role: '' });
  });

  for (const locale of LOCALES) {
    test(`${locale}: no field of a starter bot is empty, and each starts with no connection and the permission mode of the Settings`, () => {
      const bots = [...seeds.seedBots(locale), seeds.bossSeed(locale)];
      assert.equal(new Set(bots.map((b) => b.id)).size, 4, 'four different ids');
      assert.equal(new Set(bots.map((b) => b.name)).size, 4, 'four different names');
      for (const bot of bots) {
        for (const key of ['id', 'name', 'role', 'color', 'shape']) assert.ok(typeof bot[key] === 'string' && bot[key].trim(), `${bot.id}.${key}`);
        assert.match(bot.id, /^[a-z0-9-]+$/);
        assert.match(bot.color, /^#[0-9a-f]{6}$/i);
        assert.equal(bot.mode, 'inherit');
        assert.equal(bot.model, '');
        assert.deepEqual(bot.mcps, []);
      }
    });

    test(`${locale}: each SOUL has the title, the four sections and a mission the server can read`, () => {
      for (const bot of seeds.seedBots(locale)) {
        assert.ok(bot.soul.startsWith(`# ${bot.name}\n`), bot.id);
        assert.deepEqual([...bot.soul.matchAll(/^## (.+)$/gm)].map((m) => m[1]), HEADINGS[locale], bot.id);
        const mission = MISSION.exec(bot.soul)?.[1] ?? '';
        assert.ok(mission.trim().length > 20, `${bot.id}: mission "${mission}"`);
        assert.ok(bot.soul.includes(bot.role), `${bot.id}: the role is in the tone of voice`);
        assert.ok(bot.soul.endsWith('\n') && !bot.soul.includes('undefined') && !/\{\w+\}|\$\{/.test(bot.soul));
      }
    });

    test(`${locale}: the coordinator has a role and a mission of its own`, () => {
      const boss = seeds.bossSeed(locale);
      assert.equal(boss.id, seeds.BOSS_ID);
      assert.equal(boss.id, 'maestro');
      assert.equal(seeds.seedBots(locale).some((b) => b.id === boss.id), false);
      const mission = seeds.bossMission(locale);
      assert.ok(mission.trim().length > 20);
      const soul = seeds.soulTemplate(locale, boss.name, boss.role, mission);
      assert.equal(MISSION.exec(soul)[1], mission);
    });
  }

  test('roles, missions and SOUL text are really translated', () => {
    for (const i of [0, 1, 2]) {
      const [pt, en, es] = LOCALES.map((locale) => seeds.seedBots(locale)[i]);
      assert.equal(new Set([pt.soul, en.soul, es.soul]).size, 3, pt.id);
      assert.notEqual(en.role, pt.role, pt.id);
      assert.equal(PORTUGUESE.en.test(en.soul), false, `${en.id}: Portuguese left in the English SOUL`);
      assert.equal(PORTUGUESE.es.test(es.soul), false, `${es.id}: Portuguese left in the Spanish SOUL`);
    }
    assert.equal(new Set(LOCALES.map((l) => seeds.bossMission(l))).size, 3);
    assert.equal(new Set(LOCALES.map((l) => seeds.bossSeed(l).role)).size, 3);
  });

  test('each SOUL tells the bot which language to speak', () => {
    assert.match(seeds.seedBots('pt')[0].soul, /português do Brasil/);
    assert.match(seeds.seedBots('en')[0].soul, /Speak English/);
    assert.match(seeds.seedBots('es')[0].soul, /español/);
  });

  test('every call returns new objects, so changing one bot never leaks into the next company', () => {
    const first = seeds.seedBots('pt');
    first[0].name = 'Mudado';
    first[0].mcps.push('x');
    first.pop();
    const second = seeds.seedBots('pt');
    assert.equal(second.length, 3);
    assert.equal(second[0].name, 'Lupa');
    assert.deepEqual(second[0].mcps, []);
  });

  test('the SOUL template keeps odd names and missions exactly as typed', () => {
    for (const locale of LOCALES) {
      const soul = seeds.soulTemplate(locale, 'Bot $& <b>', 'Vendas & "pós"', 'Linha com $1, {slot} e `crase`.');
      assert.ok(soul.startsWith('# Bot $& <b>\n'));
      assert.ok(soul.includes('Vendas & "pós"'));
      assert.equal(MISSION.exec(soul)[1], 'Linha com $1, {slot} e `crase`.');
    }
  });

  test('the placeholder mission of a hand-made bot exists in the three languages and matches the dictionaries', () => {
    const texts = LOCALES.map((locale) => seeds.blankMission(locale));
    assert.equal(new Set(texts).size, 3);
    for (const text of texts) assert.ok(text.trim());
    // The API writes this same sentence through t(): both sources must say the same thing.
    for (const locale of LOCALES) assert.equal(i18n.tr(locale, seeds.blankMission('pt')), seeds.blankMission(locale), locale);
  });
});

describe('skills shipped with the app', () => {
  test('there are skills to ship', () => {
    assert.ok(SKILL_IDS.length >= 12, String(SKILL_IDS.length));
  });

  for (const id of SKILL_IDS) {
    for (const locale of LOCALES) {
      test(`${id}/${skillFile(locale)} has a valid name and description`, () => {
        const file = path.join(SKILLS_SOURCE, id, skillFile(locale));
        assert.ok(existsSync(file), 'the file exists');
        const text = readFileSync(file, 'utf8');
        const fm = frontmatter(text);
        assert.ok(fm, 'starts with a --- frontmatter block');
        assert.match(fm.name, /^[a-z0-9-]{1,64}$/, 'name: lower case letters, digits and hyphens, at most 64');
        assert.equal(/^-|-$|--/.test(fm.name), false, 'no stray hyphen in the name');
        assert.equal(/anthropic|claude/.test(fm.name), false, 'reserved words are not allowed in a skill name');
        assert.ok(fm.description.length >= 30 && fm.description.length <= 1024, `description length ${fm.description.length}`);
        assert.equal(/[<>]/.test(fm.description), false, 'no tags in the description');
        assert.deepEqual(fm.keys.filter((k, i) => fm.keys.indexOf(k) !== i), [], 'no repeated key');
        assert.ok(fm.keys.includes('name') && fm.keys.includes('description'));
        assert.ok(fm.body.trim().length > 100, 'the skill has instructions');
        assert.match(fm.body, /^# .+/m, 'the body starts with a title');
        assert.equal(text.includes('\uFFFD'), false, 'no broken character');
        if (locale === 'pt') assert.equal(fm.name, id, 'the Portuguese name is the folder name');
        else assert.equal(PORTUGUESE[locale].test(text), false, `Portuguese left in the ${locale} text`);
      });
    }

    test(`${id}: the three languages are three different texts with the same structure`, () => {
      const [pt, en, es] = LOCALES.map((locale) => frontmatter(source(id, locale)));
      assert.equal(new Set([pt.body, en.body, es.body]).size, 3);
      assert.equal(new Set([pt.description, en.description, es.description]).size, 3);
      const shape = (body) => (body.match(/^(#{1,4} |\d+\. |- )/gm) ?? []).map((s) => s.replace(/\d+/, 'N')).join('');
      assert.equal(shape(en.body), shape(pt.body), 'English keeps the headings and steps of the Portuguese text');
      assert.equal(shape(es.body), shape(pt.body), 'Spanish keeps the headings and steps of the Portuguese text');
    });

    test(`${id}: the folder holds only the three SKILL files`, () => {
      assert.deepEqual(readdirSync(path.join(SKILLS_SOURCE, id)).sort(), ['SKILL.en.md', 'SKILL.es.md', 'SKILL.md']);
    });
  }

  for (const locale of LOCALES) {
    test(`${locale}: no two skills share a name`, () => {
      const names = SKILL_IDS.map((id) => nameOf(id, locale));
      assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
    });
  }

  test('a translated name never collides with the name of a different skill in another language', () => {
    // Folders are named after the skill in the language of the installation: a clash would hide a skill after a language change.
    const owner = new Map();
    for (const id of SKILL_IDS) for (const locale of LOCALES) {
      const name = nameOf(id, locale);
      assert.ok(!owner.has(name) || owner.get(name) === id, `"${name}" is used by ${owner.get(name)} and ${id}`);
      owner.set(name, id);
    }
  });
});

describe('installStarterSkills', () => {
  for (const locale of LOCALES) {
    test(`${locale}: a fresh installation gets every skill, in its language, under the name the skill declares`, async () => {
      const home = newHome();
      await starter.installStarterSkills(home, locale);
      assert.deepEqual(folders(home), SKILL_IDS.map((id) => nameOf(id, locale)).sort());
      for (const id of SKILL_IDS) {
        const dir = path.join(home, 'skills', nameOf(id, locale));
        assert.deepEqual(readdirSync(dir), ['SKILL.md'], `${id}: only the text of the chosen language is copied`);
        assert.equal(readFileSync(path.join(dir, 'SKILL.md'), 'utf8'), source(id, locale), id);
      }
      assert.deepEqual(offered(home).sort(), SKILL_IDS);
    });
  }

  test('running it twice changes nothing', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'en');
    const before = tree(home);
    const stamp = statSync(path.join(home, 'skills', '.instaladas')).mtimeMs;
    await starter.installStarterSkills(home, 'en');
    await starter.installStarterSkills(home, 'en');
    assert.deepEqual(tree(home), before);
    assert.equal(statSync(path.join(home, 'skills', '.instaladas')).mtimeMs, stamp, 'not even the marker is rewritten');
  });

  test('a skill the owner edited is not overwritten', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'pt');
    const mine = path.join(home, 'skills', SKILL_IDS[0], 'SKILL.md');
    writeFileSync(mine, 'texto do dono');
    await starter.installStarterSkills(home, 'pt');
    await starter.installStarterSkills(home, 'en');
    assert.equal(readFileSync(mine, 'utf8'), 'texto do dono');
  });

  test('a skill the owner deleted never comes back', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'en');
    const gone = nameOf(SKILL_IDS[0], 'en');
    rmSync(path.join(home, 'skills', gone), { recursive: true });
    await starter.installStarterSkills(home, 'en');
    await starter.installStarterSkills(home, 'pt');
    assert.equal(existsSync(path.join(home, 'skills', gone)), false);
    assert.equal(folders(home).length, SKILL_IDS.length - 1);
  });

  test('changing the language later neither duplicates nor replaces what is installed', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'pt');
    const before = tree(home);
    await starter.installStarterSkills(home, 'en');
    await starter.installStarterSkills(home, 'es');
    assert.deepEqual(tree(home), before);
  });

  test('a lost marker does not install the same skills again under the names of another language', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'en');
    rmSync(path.join(home, 'skills', '.instaladas'));
    const before = folders(home);
    await starter.installStarterSkills(home, 'es');
    assert.deepEqual(folders(home), before);
    assert.deepEqual(offered(home).sort(), SKILL_IDS, 'the marker is written again');
  });

  test('a marker from an early version (plain text) only brings the skills added since', async () => {
    const home = newHome();
    mkdirSync(path.join(home, 'skills'), { recursive: true });
    writeFileSync(path.join(home, 'skills', '.instaladas'), '2026-01-01');
    const LEGACY = ['atendimento-ao-cliente', 'calendario-editorial', 'email-marketing', 'identidade-da-marca', 'post-redes-sociais', 'proposta-comercial', 'resumo-financeiro-simples'];
    await starter.installStarterSkills(home, 'pt');
    assert.deepEqual(folders(home), SKILL_IDS.filter((id) => !LEGACY.includes(id)));
    assert.deepEqual(offered(home).sort(), SKILL_IDS);
  });

  test('a skill of the owner with the same name as a starter skill is left alone', async () => {
    const home = newHome();
    const dir = path.join(home, 'skills', nameOf(SKILL_IDS[1], 'en'));
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: minha\ndescription: minha versão\n---\nminha');
    writeFileSync(path.join(dir, 'tabela.csv'), 'a;b');
    await starter.installStarterSkills(home, 'en');
    assert.equal(readFileSync(path.join(dir, 'SKILL.md'), 'utf8'), '---\nname: minha\ndescription: minha versão\n---\nminha');
    assert.deepEqual(readdirSync(dir).sort(), ['SKILL.md', 'tabela.csv']);
    assert.equal(folders(home).length, SKILL_IDS.length);
  });

  test('other skills and files of the owner in the folder are untouched', async () => {
    const home = newHome();
    mkdirSync(path.join(home, 'skills', 'do-dono'), { recursive: true });
    writeFileSync(path.join(home, 'skills', 'do-dono', 'SKILL.md'), 'minha skill');
    await starter.installStarterSkills(home, 'es');
    assert.equal(readFileSync(path.join(home, 'skills', 'do-dono', 'SKILL.md'), 'utf8'), 'minha skill');
    assert.equal(folders(home).length, SKILL_IDS.length + 1);
  });
});

describe('relocalizeStarterSkills', () => {
  test('untouched skills move to the new language: folder renamed, text replaced', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'en');
    const moved = await starter.relocalizeStarterSkills(home, 'en', 'es');
    assert.equal(moved, SKILL_IDS.length);
    assert.deepEqual(folders(home), SKILL_IDS.map((id) => nameOf(id, 'es')).sort());
    for (const id of SKILL_IDS) assert.equal(readFileSync(path.join(home, 'skills', nameOf(id, 'es'), 'SKILL.md'), 'utf8'), source(id, 'es'), id);
  });

  for (const [from, to] of [['pt', 'en'], ['pt', 'es'], ['en', 'pt'], ['es', 'en']]) {
    test(`${from} to ${to} gives exactly what a fresh ${to} installation has`, async () => {
      const home = newHome();
      const fresh = newHome();
      await starter.installStarterSkills(home, from);
      await starter.installStarterSkills(fresh, to);
      assert.equal(await starter.relocalizeStarterSkills(home, from, to), SKILL_IDS.length);
      assert.deepEqual(tree(path.join(home, 'skills')), tree(path.join(fresh, 'skills')));
    });
  }

  test('a skill the owner edited is neither overwritten nor moved', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'en');
    const edited = SKILL_IDS[2];
    const file = path.join(home, 'skills', nameOf(edited, 'en'), 'SKILL.md');
    const mine = `${source(edited, 'en')}\n\nUma linha do dono.\n`;
    writeFileSync(file, mine);
    const moved = await starter.relocalizeStarterSkills(home, 'en', 'es');
    assert.equal(moved, SKILL_IDS.length - 1);
    assert.equal(readFileSync(file, 'utf8'), mine, 'the text of the owner is where it was');
    if (nameOf(edited, 'es') !== nameOf(edited, 'en')) assert.equal(existsSync(path.join(home, 'skills', nameOf(edited, 'es'))), false, 'no translated copy appears next to it');
  });

  test('even a one-character edit counts as the owner’s text', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'pt');
    const file = path.join(home, 'skills', SKILL_IDS[0], 'SKILL.md');
    writeFileSync(file, `${source(SKILL_IDS[0], 'pt')} `);
    assert.equal(await starter.relocalizeStarterSkills(home, 'pt', 'en'), SKILL_IDS.length - 1);
    assert.equal(readFileSync(file, 'utf8'), `${source(SKILL_IDS[0], 'pt')} `);
  });

  test('a skill folder where the owner added a file is left alone', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'en');
    const dir = path.join(home, 'skills', nameOf(SKILL_IDS[3], 'en'));
    writeFileSync(path.join(dir, 'exemplos.md'), 'exemplos do dono');
    const before = tree(dir);
    assert.equal(await starter.relocalizeStarterSkills(home, 'en', 'es'), SKILL_IDS.length - 1);
    assert.deepEqual(tree(dir), before);
  });

  test('running it twice is the same as running it once', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'en');
    await starter.relocalizeStarterSkills(home, 'en', 'es');
    const once = tree(home);
    // Only the skills whose name is the same word in both languages can still look "as shipped in English".
    const second = await starter.relocalizeStarterSkills(home, 'en', 'es');
    assert.deepEqual(tree(home), once);
    assert.equal(second, 0, 'nothing is left to move the second time');
  });

  test('going to another language and back restores the first installation', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'pt');
    const start = tree(home);
    await starter.relocalizeStarterSkills(home, 'pt', 'es');
    await starter.relocalizeStarterSkills(home, 'es', 'en');
    await starter.relocalizeStarterSkills(home, 'en', 'pt');
    assert.deepEqual(tree(home), start);
  });

  test('a skill of the owner already using the translated name is not overwritten', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'en');
    const id = SKILL_IDS.find((s) => nameOf(s, 'en') !== nameOf(s, 'es'));
    const taken = path.join(home, 'skills', nameOf(id, 'es'));
    mkdirSync(taken);
    writeFileSync(path.join(taken, 'SKILL.md'), 'skill do dono com este nome');
    assert.equal(await starter.relocalizeStarterSkills(home, 'en', 'es'), SKILL_IDS.length - 1);
    assert.equal(readFileSync(path.join(taken, 'SKILL.md'), 'utf8'), 'skill do dono com este nome');
    assert.equal(readFileSync(path.join(home, 'skills', nameOf(id, 'en'), 'SKILL.md'), 'utf8'), source(id, 'en'), 'the English one stays where it was');
  });

  test('a skill the owner deleted does not come back in the new language', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'en');
    rmSync(path.join(home, 'skills', nameOf(SKILL_IDS[0], 'en')), { recursive: true });
    assert.equal(await starter.relocalizeStarterSkills(home, 'en', 'es'), SKILL_IDS.length - 1);
    assert.equal(existsSync(path.join(home, 'skills', nameOf(SKILL_IDS[0], 'es'))), false);
  });

  test('skills of the owner are never touched', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'en');
    mkdirSync(path.join(home, 'skills', 'do-dono'));
    writeFileSync(path.join(home, 'skills', 'do-dono', 'SKILL.md'), 'minha skill');
    await starter.relocalizeStarterSkills(home, 'en', 'pt');
    assert.equal(readFileSync(path.join(home, 'skills', 'do-dono', 'SKILL.md'), 'utf8'), 'minha skill');
  });

  test('with nothing installed it moves nothing and creates nothing', async () => {
    const home = newHome();
    assert.equal(await starter.relocalizeStarterSkills(home, 'en', 'es'), 0);
    assert.deepEqual(readdirSync(home), []);
  });

  test('the wrong "from" language moves nothing', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'pt');
    const before = tree(home);
    // Skills installed in Portuguese do not look "as shipped in English", except a name shared by both languages with the same text.
    await starter.relocalizeStarterSkills(home, 'en', 'es');
    assert.deepEqual(tree(home), before);
  });

  test('the marker of offered skills survives a language change', async () => {
    const home = newHome();
    await starter.installStarterSkills(home, 'en');
    await starter.relocalizeStarterSkills(home, 'en', 'es');
    assert.deepEqual(offered(home).sort(), SKILL_IDS);
    await starter.installStarterSkills(home, 'es');
    assert.equal(folders(home).length, SKILL_IDS.length, 'installing again after the change adds nothing');
  });
});
