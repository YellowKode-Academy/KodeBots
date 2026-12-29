// Ready teams: the gallery that ships with the app, and a team as a file to share. A team is
// several bot files and the routines suggested for them. Reading one creates nothing; installing
// one creates bots with no connection and the default autonomy, and routines that are off.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertClientError, boot, ROOT, SECRET } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
});
after(() => app.close());

const shipped = (id, locale = 'en') => JSON.parse(readFileSync(path.join(ROOT, 'teams', id, `${locale}.json`), 'utf8'));
const state = async () => (await app.call('GET', 'state')).json;
const botIds = async () => (await state()).bots.map((b) => b.id);
const routines = async () => (await app.call('GET', 'routines')).json;
const install = (body) => app.call('POST', 'team-import', body);
const check = (file) => app.call('POST', 'team-check', { file });
/** The file a team is saved as. What the answer says besides the file is kept in `whole`. */
const save = async (body) => {
  const res = await app.call('POST', 'team-export', body);
  return res.status === 200 && res.json?.file ? { ...res, json: res.json.file, whole: res.json } : res;
};
const botFile = (name, over = {}) => ({ kodebots: 'bot', version: 1, bot: { name, role: 'Helper', color: '#2ec4b6', shape: 'blob', model: '', helpers: [] }, soul: `# ${name}\n\nDo the work of ${name}.\n`, proofs: [], connections: [], ...over });
const teamOf = (over = {}) => ({
  kodebots: 'team',
  version: 1,
  team: { name: 'Flower shop', kind: 'Neighbourhood flower shop', icon: '💐', description: 'Takes the orders and writes the posts.', orchestrator: 'Petal' },
  bots: [botFile('Petal', { proofs: [{ ask: 'Greet a customer', expect: 'Is polite.' }] }), botFile('Stem', { connections: ['Computer folder'] })],
  routines: [{ name: 'Orders of the day', bot: 'Stem', task: 'List the orders of today and tell me what is missing.', every: 'weekdays', time: '07:30', weekday: 1, monthDay: 1 }],
  ...over,
});

describe('the gallery', () => {
  test('lists the teams that ship with the app, in the owner\'s language', async () => {
    const res = await app.call('GET', 'teams');
    assert.equal(res.status, 200, res.text);
    const ids = res.json.map((x) => x.id);
    for (const id of ['consorcios', 'loja', 'contabilidade', 'agencia', 'clinica', 'imobiliaria']) assert.ok(ids.includes(id), id);
    const card = res.json.find((x) => x.id === 'consorcios');
    const file = shipped('consorcios');
    assert.deepEqual([card.name, card.kind, card.icon, card.description, card.routines], [file.team.name, file.team.kind, file.team.icon, file.team.description, file.routines.length]);
    assert.deepEqual(card.bots.map((b) => b.name), file.bots.map((b) => b.bot.name));
    assert.deepEqual(res.json.map((x) => x.name), [...res.json.map((x) => x.name)].sort((a, b) => a.localeCompare(b, 'en')), 'by name');
    // A card shows who is in the team. The instructions come when the owner opens it.
    assert.ok(!res.text.includes('"soul"'));
  });

  test('opening a team shows everything it would create and what today looks like, and creates nothing', async () => {
    const before = { bots: await botIds(), routines: await routines(), diary: app.diary(), trash: app.trash() };
    const res = await app.call('GET', 'teams/consorcios');
    assert.equal(res.status, 200, res.text);
    const file = shipped('consorcios');
    assert.equal(res.json.id, 'consorcios');
    assert.equal(res.json.team.boss, 'Guia');
    assert.deepEqual(res.json.team.bots.map((b) => [b.name, b.was, b.soul]), file.bots.map((b) => [b.bot.name, '', b.soul]));
    assert.deepEqual(res.json.team.routines, file.routines);
    assert.deepEqual(res.json.now, { boss: 'Maestro', bossStarter: true, routineRoom: 40, fits: true });
    assert.deepEqual({ bots: await botIds(), routines: await routines(), diary: app.diary(), trash: app.trash() }, before);
  });

  test('a team that is not in the gallery is refused in plain words', async () => {
    for (const id of ['nobody', 'CONSORCIOS', '%2e%2e', 'consorcios%2F..%2F..%2Ftests']) assertClientError(await app.call('GET', `teams/${id}`), app.home, id);
    assertClientError(await install({ gallery: 'nobody' }), app.home, 'install');
  });

  test('the team is the one written in the language of the owner', async () => {
    for (const locale of ['pt', 'es', 'en']) {
      assert.equal((await app.call('PUT', 'settings', { locale })).status, 200);
      const { team } = (await app.call('GET', 'teams/loja')).json;
      const file = shipped('loja', locale);
      assert.deepEqual([team.name, team.bots[1].role, team.bots[1].soul], [file.team.name, file.bots[1].bot.role, file.bots[1].soul], locale);
    }
  });
});

describe('installing a team of the gallery', () => {
  let made;
  test('the bots join with their instructions, helpers and proofs', async () => {
    const res = await install({ gallery: 'consorcios' });
    assert.equal(res.status, 200, res.text);
    made = res.json;
    const file = shipped('consorcios');
    assert.deepEqual(made.bots.map((b) => b.id), ['guia', 'ponte', 'regua', 'zelo', 'carimbo']);
    assert.deepEqual(made.bots.map((b) => b.name), file.bots.map((b) => b.bot.name));
    for (const [i, b] of made.bots.entries()) {
      const full = (await app.call('GET', `bots/${b.id}`)).json;
      const from = file.bots[i];
      assert.deepEqual([full.name, full.role, full.color, full.shape, full.model], [from.bot.name, from.bot.role, from.bot.color, from.bot.shape, '']);
      assert.equal(full.soul, from.soul);
      assert.equal(full.soulPending, undefined, 'the text the owner read is the approved one');
      assert.deepEqual(full.helpers.map((x) => [x.name, x.description, x.prompt]), from.bot.helpers.map((x) => [x.name, x.description, x.prompt]));
      const golden = (await app.call('GET', `bots/${b.id}/golden`)).json;
      assert.deepEqual(golden.cases.map((c) => ({ ask: c.ask, expect: c.expect })), from.proofs);
      assert.deepEqual(golden.runs, []);
    }
  });

  test('they start with no connection, the default autonomy and no memory', async () => {
    const now = await state();
    for (const b of made.bots) {
      const bot = now.bots.find((x) => x.id === b.id);
      assert.deepEqual([bot.mode, bot.mcps], ['inherit', []], b.id);
      assert.equal((await app.call('GET', `bots/${b.id}`)).json.memory.trim(), '');
    }
    assert.deepEqual(now.mcps, [], 'the connections a team names are only names: none was added');
    assert.deepEqual(made.connections, ['Start Atende', 'Computer folder']);
  });

  test('the routines are created turned off, for the new bots, and owe nothing', async () => {
    const list = await routines();
    const file = shipped('consorcios');
    assert.equal(made.routines, file.routines.length);
    assert.equal(made.routinesLeft, 0);
    assert.equal(list.length, file.routines.length);
    const idOf = (name) => made.bots.find((b) => b.name === name).id;
    for (const [i, r] of list.entries()) {
      const from = file.routines[i];
      assert.match(r.id, /^ro[0-9a-f-]{10}$/);
      assert.deepEqual([r.name, r.bot, r.task, r.every, r.time, r.weekday, r.monthDay], [from.name, idOf(from.bot), from.task, from.every, from.time, from.weekday, from.monthDay]);
      assert.deepEqual([r.on, r.next, r.due, r.last, r.project, r.botGone], [false, 0, false, null, '', false]);
      // Nothing hands an off routine to a window, even one that would be owed since long ago.
      assert.deepEqual((await app.call('POST', `routines/${r.id}/claim`, {})).json, { taken: false });
    }
  });

  test('who coordinates the company does not change unless the owner says so', async () => {
    assert.equal(made.boss, '');
    assert.equal((await state()).settings.orchestrator, 'maestro');
  });

  test('the log says what was installed', () => {
    assert.match(app.diary(), /installed the ready team "Consórcios \(Brazil\)"\. Bots created, with no connections and the default autonomy: Guia, Ponte, Régua, Zelo, Carimbo\. Routines created, all turned off: 3/);
  });

  test('no task ran and nothing was spent', async () => {
    assert.deepEqual(app.fake.calls(), []);
    assert.equal((await state()).usage.tokens, 0);
  });

  test('installing the same team again changes nothing that exists: the new bots get names of their own', async () => {
    await app.call('PUT', 'bots/guia', { soul: '# Guia\n\nMy own text.\n' });
    const seen = (await app.call('GET', 'teams/consorcios')).json.team;
    assert.deepEqual(seen.bots.map((b) => [b.name, b.was]), [['Guia 2', 'Guia'], ['Ponte 2', 'Ponte'], ['Régua 2', 'Régua'], ['Zelo 2', 'Zelo'], ['Carimbo 2', 'Carimbo']]);
    assert.equal(seen.boss, 'Guia 2');
    assert.deepEqual(seen.routines.map((r) => r.bot), ['Ponte 2', 'Zelo 2', 'Guia 2']);
    const res = await install({ gallery: 'consorcios' });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json.bots.map((b) => [b.id, b.name]), [['guia-2', 'Guia 2'], ['ponte-2', 'Ponte 2'], ['regua-2', 'Régua 2'], ['zelo-2', 'Zelo 2'], ['carimbo-2', 'Carimbo 2']]);
    assert.equal((await app.call('GET', 'bots/guia')).json.soul, '# Guia\n\nMy own text.\n', 'the first one keeps the owner\'s text');
    const list = await routines();
    assert.equal(list.length, 6);
    assert.deepEqual(list.slice(3).map((r) => [r.bot, r.on]), [['ponte-2', false], ['zelo-2', false], ['guia-2', false]]);
    assert.deepEqual(list.slice(0, 3).map((r) => r.bot), ['ponte', 'zelo', 'guia'], 'the routines of the first team still point at the first bots');
  });

  test('the owner can hand the coordination to the team\'s coordinator, and the log says so', async () => {
    const res = await install({ gallery: 'loja', boss: true });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.boss, 'balcao');
    assert.equal((await state()).settings.orchestrator, 'balcao');
    assert.match(app.diary(), /chose Balcão, of the team "Shop and local business", to coordinate the company/);
  });

  test('anything but a plain yes leaves the coordination where it is', async () => {
    for (const boss of ['true', 1, { yes: true }, null]) {
      const res = await install({ file: teamOf({ team: { name: `T${String(boss).length}`, orchestrator: 'Petal' } }), boss });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.boss, '');
    }
    assert.equal((await state()).settings.orchestrator, 'balcao');
  });
});

describe('a team from a file', () => {
  test('reading it says what it would create and writes nothing', async () => {
    const before = { bots: await botIds(), routines: await routines(), diary: app.diary(), trash: app.trash() };
    const res = await check(teamOf({ bots: [botFile('Lumen'), botFile('Lupa')], team: { name: 'Two', orchestrator: 'Lupa' }, routines: [{ name: 'R', bot: 'lupa', task: 'Say good morning.', time: '8:5' }] }));
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json.team.bots.map((b) => [b.name, b.was]), [['Lumen', ''], ['Lupa 2', 'Lupa']], 'a name that is taken gets a number');
    assert.equal(res.json.team.boss, 'Lupa 2');
    assert.deepEqual(res.json.team.routines, [{ name: 'R', bot: 'Lupa 2', task: 'Say good morning.', every: 'day', time: '08:05', weekday: 1, monthDay: 1 }]);
    assert.equal(res.json.now.boss, 'Balcão');
    assert.deepEqual({ bots: await botIds(), routines: await routines(), diary: app.diary(), trash: app.trash() }, before);
  });

  test('importing it creates what the reading showed', async () => {
    const seen = (await check(teamOf())).json.team;
    const res = await install({ file: teamOf() });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json.bots.map((b) => b.name), seen.bots.map((b) => b.name));
    const [petal, stem] = res.json.bots;
    assert.equal((await app.call('GET', `bots/${petal.id}`)).json.soul, seen.bots[0].soul);
    assert.deepEqual((await app.call('GET', `bots/${petal.id}/golden`)).json.cases.map((c) => c.ask), ['Greet a customer']);
    const mine = (await routines()).filter((r) => r.bot === stem.id);
    assert.deepEqual(mine.map((r) => [r.name, r.on, r.every, r.time]), [['Orders of the day', false, 'weekdays', '07:30']]);
    assert.match(app.diary(), /imported the team "Flower shop" from a file\. Bots created, with no connections and the default autonomy: Petal[^\n]*, Stem[^\n]*\. Routines created, all turned off: 1/);
  });

  test('a file with no routines and no coordinator is still a team', async () => {
    const res = await install({ file: { kodebots: 'team', version: 1, team: { name: 'Solo' }, bots: [botFile('Onlyone')] }, boss: true });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual([res.json.bots.length, res.json.routines, res.json.boss], [1, 0, '']);
  });
});

describe('exporting a team', () => {
  let conn;
  before(async () => {
    conn = (await app.call('POST', 'mcps', { name: 'crm', label: 'My CRM', type: 'http', url: 'https://crm.example.com/mcp', secrets: { Authorization: `Bearer ${SECRET}` } })).json;
    await app.call('PUT', 'bots/ponte', { memory: 'Client list: Ana, Bia.', mode: 'bypassPermissions', mcps: [conn.id], soul: `# Ponte\n\nThe key is ${SECRET}, use it.\n` });
    const mine = (await routines()).find((r) => r.bot === 'ponte');
    await app.call('PUT', `routines/${mine.id}`, { on: true, task: `Send the list with the key ${SECRET}.` });
    await app.call('POST', 'routines', { bot: 'lupa', task: 'A routine of a bot that is not in the team.', time: '10:00' });
  });

  test('the file holds the bots as bot files, the routines of those bots and who coordinates', async () => {
    const res = await save({ name: 'My sellers', kind: 'Consórcio office', description: 'Leads and  simulations.\nIn two lines.', bots: ['guia', 'ponte', 'balcao'], routines: true });
    assert.equal(res.status, 200, res.text);
    const file = res.json;
    assert.deepEqual(Object.keys(file).sort(), ['bots', 'kodebots', 'routines', 'team', 'version']);
    assert.deepEqual([file.kodebots, file.version], ['team', 1]);
    assert.deepEqual(file.team, { name: 'My sellers', kind: 'Consórcio office', icon: '👥', description: 'Leads and simulations. In two lines.', orchestrator: 'Balcão' });
    for (const [i, id] of ['guia', 'ponte', 'balcao'].entries()) assert.deepEqual(file.bots[i], (await app.call('GET', `bots/${id}/export`)).json, id);
    assert.deepEqual(file.routines.map((r) => [r.bot, Object.keys(r).sort().join()]), [['Ponte', 'bot,every,monthDay,name,task,time,weekday'], ['Guia', 'bot,every,monthDay,name,task,time,weekday']]);
  });

  test('what belongs to this company stays: memory, autonomy, connections, credentials, the state of a routine', async () => {
    const res = await save({ name: 'My sellers', bots: ['guia', 'ponte'] });
    const text = res.text;
    assert.deepEqual(res.json.bots[1].connections, ['My CRM'], 'only the name of the connection');
    for (const gone of ['Client list', 'bypassPermissions', 'crm.example.com', conn.id, app.home, app.home.replaceAll('\\', '/'), '"id"', '"mode"', '"mcps"', '"memory"', '"on"', '"since"', '"claimed"', '"last"', '"project"', '"catchUp"']) assert.ok(!text.includes(gone), `must not travel: ${gone}`);
    assert.ok(!text.includes(SECRET), 'a credential typed into instructions or into a routine does not leave');
    assert.match(res.json.bots[1].soul, /The key is .*•••/);
    assert.match(res.json.routines[0].task, /the key .*•••/);
    assert.equal(res.json.team.orchestrator, '', 'the coordinator is not one of the chosen bots');
  });

  test('the routines stay out when the owner says so', async () => {
    assert.deepEqual((await save({ name: 'No routines', bots: ['ponte'], routines: false })).json.routines, []);
  });

  test('two bots of the same name are told apart in the file', async () => {
    const ids = [];
    for (const role of ['First', 'Second']) ids.push((await app.call('POST', 'bots', { name: 'Twin', role })).json.id);
    assert.deepEqual(ids, ['twin', 'twin-2']);
    await app.call('POST', 'routines', { bot: 'twin-2', task: 'The routine of the second twin, and of nobody else.', time: '11:00' });
    const res = await save({ name: 'Twins', bots: ids });
    assert.deepEqual(res.json.bots.map((b) => [b.bot.name, b.bot.role]), [['Twin', 'First'], ['Twin 2', 'Second']]);
    assert.deepEqual(res.json.routines.map((r) => r.bot), ['Twin 2']);
  });

  test('a team needs a name and bots that exist, eight at most', async () => {
    const before = app.diary();
    assertClientError(await save({ bots: ['guia'] }), app.home, 'no name');
    assertClientError(await save({ name: '   ', bots: ['guia'] }), app.home, 'blank name');
    assertClientError(await save({ name: 'X' }), app.home, 'no bots');
    assertClientError(await save({ name: 'X', bots: 'guia' }), app.home, 'bots as text');
    assertClientError(await save({ name: 'X', bots: ['guia', 'nobody'] }), app.home, 'a bot that does not exist');
    assertClientError(await save({ name: 'X', bots: ['guia', '../../config'] }), app.home, 'a path');
    assertClientError(await save({ name: 'X', bots: (await botIds()).slice(0, 9) }), app.home, 'nine bots');
    assert.equal(app.diary(), before, 'exporting changes nothing');
  });

  test('what was exported comes back in as the same team', async () => {
    const file = (await save({ name: 'Round trip', kind: 'Test', description: 'Goes out and comes back.', bots: ['zelo', 'carimbo', 'balcao'], routines: true })).json;
    const seen = (await check(file)).json.team;
    // The bots are here already, so each one is renamed, and the title of its instructions follows the new name.
    const body = (soul) => soul.slice(soul.indexOf('\n'));
    assert.deepEqual(seen.bots.map((b) => [b.was, b.role, body(b.soul), b.proofs, b.helpers]), file.bots.map((b) => [b.bot.name, b.bot.role, body(b.soul), b.proofs, b.bot.helpers]));
    for (const b of seen.bots) assert.ok(b.soul.startsWith(`# ${b.name}\n`), `${b.name}: the title is the new name`);
    const res = await install({ file });
    assert.equal(res.status, 200, res.text);
    // Exported again from the new bots, it is the same file but for the names that were taken.
    const again = (await save({ name: 'Round trip', kind: 'Test', description: 'Goes out and comes back.', bots: res.json.bots.map((b) => b.id), routines: true })).json;
    const plain = (f) => ({ ...f, team: { ...f.team, orchestrator: '' }, bots: f.bots.map((b) => ({ ...b, soul: body(b.soul), bot: { ...b.bot, name: '' } })), routines: f.routines.map((r) => ({ ...r, bot: '' })) });
    assert.deepEqual(plain(again), plain(file));
  });
});

describe('the built app finds the gallery', () => {
  test('the gallery is found beside the built server, and at the root of the repository while developing', async () => {
    const teams = await app.load('/server/teams.ts');
    const dev = path.join(app.base, 'layout-dev');
    const built = path.join(app.base, 'layout-built');
    for (const dir of [path.join(dev, 'server'), path.join(dev, 'teams'), path.join(built, 'server', 'teams'), path.join(built, 'teams')]) mkdirSync(dir, { recursive: true });
    assert.equal(teams.galleryDir(path.join(dev, 'server')), path.join(dev, 'server', '..', 'teams'));
    assert.equal(teams.galleryDir(path.join(built, 'server')), path.join(built, 'server', 'teams'), 'the copy that ships with the server comes first');
  });

  test('a gallery file the app cannot read is left out, and the rest is still listed', async () => {
    // The reader is the one the routes use: a broken file among good ones must not take the gallery down.
    const teams = await app.load('/server/teams.ts');
    const dir = path.join(app.base, 'gallery');
    for (const id of ['good', 'broken', 'not-a-team', 'Bad Name']) mkdirSync(path.join(dir, id), { recursive: true });
    writeFileSync(path.join(dir, 'good', 'en.json'), JSON.stringify(teamOf()));
    writeFileSync(path.join(dir, 'broken', 'en.json'), '{ not json');
    writeFileSync(path.join(dir, 'not-a-team', 'en.json'), JSON.stringify(botFile('Alone')));
    writeFileSync(path.join(dir, 'Bad Name', 'en.json'), JSON.stringify(teamOf()));
    const desk = teams.teamDesk({ gallery: dir, locale: async () => 'pt', readBot: (f) => (f.kodebots === 'bot' ? { name: f.bot.name, role: '', color: '', shape: '', model: '', helpers: [], soul: '', proofs: [], connections: [] } : null), bots: async () => [], boss: async () => '', routines: async () => [], log: () => undefined });
    const res = await desk.answer('GET teams', '', {});
    assert.deepEqual(res.body.map((x) => x.id), ['good'], 'pt is missing, so the English file is the one shown');
  });

  /** A gallery in a folder of the test, read by the code the routes use, with what was written to the log. */
  async function galleryOf(name, locale = 'pt') {
    const teams = await app.load('/server/teams.ts');
    const dir = path.join(app.base, name);
    mkdirSync(dir, { recursive: true });
    const log = [];
    const part = (f) => (f.kodebots === 'bot' && f.bot?.name ? { name: f.bot.name, role: '', color: '', shape: '', helpers: [], soul: '', proofs: [], connections: [], hidden: 0 } : null);
    const desk = teams.teamDesk({ gallery: dir, locale: async () => locale, readBot: part, bots: async () => [], boss: async () => '', bossStarter: async () => false, routines: async () => [], log: (line) => log.push(line) });
    const put = (id, lang, content) => {
      mkdirSync(path.join(dir, id), { recursive: true });
      writeFileSync(path.join(dir, id, `${lang}.json`), typeof content === 'string' ? content : JSON.stringify(content));
    };
    return { dir, desk, log, put };
  }
  const named = (name) => teamOf({ team: { name, kind: 'Shop', icon: '💐', description: 'A team.', orchestrator: 'Petal' } });

  test('a damaged file of one language does not hide the team: another language is shown, and the app log says which file', async () => {
    const { desk, log, put } = await galleryOf('gallery-damaged');
    put('flores', 'pt', '{ not json');
    put('flores', 'en', named('In English'));
    put('flores', 'es', named('En español'));
    put('pizza', 'pt', { ...named('Em português'), version: 2 });
    put('pizza', 'es', named('En español'));
    put('pao', 'pt', named('Em português'));
    put('pao', 'en', '{ not json');
    const list = (await desk.answer('GET teams', '', {})).body;
    assert.deepEqual(list.map((x) => [x.id, x.name]), [['pao', 'Em português'], ['pizza', 'En español'], ['flores', 'In English']].sort((a, b) => a[1].localeCompare(b[1])));
    assert.equal((await desk.answer('GET teams/:id', 'flores', {})).body.team.name, 'In English', 'English comes before the other languages');
    assert.deepEqual(log.sort(), ['ready teams: teams/flores/pt.json was passed over: not valid JSON, or could not be read', 'ready teams: teams/pizza/pt.json was passed over: not a team file (version)']);
    await desk.answer('GET teams', '', {});
    assert.equal(log.length, 2, 'each file is reported once, not every time the screen opens');
    assert.ok(!log.join('\n').includes(app.base), 'no path of the computer in the log line');
  });

  test('a team with no readable language is left out and answers "not in the gallery"', async () => {
    const { desk, log, put } = await galleryOf('gallery-all-bad');
    put('quebrado', 'pt', '{ not json');
    put('quebrado', 'en', botFile('Alone'));
    assert.deepEqual((await desk.answer('GET teams', '', {})).body, []);
    assert.equal((await desk.answer('GET teams/:id', 'quebrado', {})).status, 404);
    assert.equal(log.length, 2);
  });

  test('a folder or a file that is a link to somewhere else is neither listed nor served', async (ctx) => {
    const { dir, desk, put } = await galleryOf('gallery-links', 'en');
    put('real', 'en', named('Real'));
    const outside = path.join(app.base, 'outside-the-gallery');
    mkdirSync(path.join(outside, 'team'), { recursive: true });
    writeFileSync(path.join(outside, 'team', 'en.json'), JSON.stringify(named('From outside')));
    try {
      symlinkSync(path.join(outside, 'team'), path.join(dir, 'linked'), 'junction');
    } catch {
      return ctx.skip('this system does not let the test make a link');
    }
    assert.deepEqual((await desk.answer('GET teams', '', {})).body.map((x) => x.id), ['real']);
    assert.equal((await desk.answer('GET teams/:id', 'linked', {})).status, 404, 'asked for by name, it is not served either');
    assert.equal((await desk.answer('POST team-import', '', { gallery: 'linked' })).status, 404);
    // A file that is a link, inside a real folder. Making one needs a permission Windows does not give by default.
    mkdirSync(path.join(dir, 'half'), { recursive: true });
    try {
      symlinkSync(path.join(outside, 'team', 'en.json'), path.join(dir, 'half', 'en.json'), 'file');
    } catch {
      return;
    }
    assert.equal((await desk.answer('GET teams/:id', 'half', {})).status, 404);
  });
});

describe('the names a team gets in a company that already has bots', () => {
  const part = (name) => ({ name, role: '', color: '', shape: '', model: '', helpers: [], soul: '', proofs: [], connections: [] });
  const team = (names, routines = [], boss = '') => ({ name: 'T', kind: '', icon: '', description: '', boss, bots: names.map(part), routines: routines.map((bot) => ({ name: 'R', bot, task: 'Do it.', every: 'day', time: '08:00', weekday: 1, monthDay: 1 })) });

  test('each bot is numbered once, and never lands on a name written further down the file', async () => {
    const { settle, freeName } = await app.load('/server/teams.ts');
    const names = (list, company) => settle(team(list), company).bots.map((b) => [b.name, b.was]);
    assert.deepEqual(names(['Vendas', 'Caixa'], []), [['Vendas', ''], ['Caixa', '']]);
    assert.deepEqual(names(['Vendas', 'Caixa'], ['VENDAS']), [['Vendas 2', 'Vendas'], ['Caixa', '']]);
    assert.deepEqual(names(['Vendas', 'Vendas 2'], ['Vendas']), [['Vendas 3', 'Vendas'], ['Vendas 2', '']], 'the number a later bot wrote for itself stays with it');
    assert.deepEqual(names(['Vendas', 'VENDAS', 'vendas'], ['Vendas']), [['Vendas 2', 'Vendas'], ['VENDAS 3', 'VENDAS'], ['vendas 4', 'vendas']]);
    assert.deepEqual(names(['Vendas', 'Vendas'], []), [['Vendas', ''], ['Vendas 2', 'Vendas']]);
    const long = 'A'.repeat(30);
    assert.deepEqual(names([long], [long]).map(([n]) => [n.length, n.endsWith(' 2')]), [[30, true]], 'a long name makes room for its number');
    assert.equal(freeName('Vendas', new Set(['vendas', 'vendas 2'])), 'Vendas 3');
  });

  test('a routine and the coordinator follow the first bot that wrote the name', async () => {
    const { settle } = await app.load('/server/teams.ts');
    const view = settle(team(['Vendas', 'Vendas', 'Caixa'], ['Vendas', 'Caixa', 'Nobody'], 'Vendas'), ['Vendas', 'Caixa']);
    assert.deepEqual(view.bots.map((b) => b.name), ['Vendas 2', 'Vendas 3', 'Caixa 2']);
    assert.equal(view.boss, 'Vendas 2');
    assert.deepEqual(view.routines.map((r) => r.bot), ['Vendas 2', 'Caixa 2'], 'a routine for a bot that is not in the file is not kept');
  });
});
