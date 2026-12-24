// Changing the language: untouched starter bots and skills follow it, what the owner edited stays.
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { boot } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
});
after(() => app.close());

const skillDirs = () => readdirSync(path.join(app.home, 'skills')).filter((n) => !n.startsWith('.')).sort();
const shipped = (id, file) => readFileSync(path.join(process.cwd(), 'server', 'skills', id, file), 'utf8');
const bot = async (id) => (await app.call('GET', `bots/${id}`)).json;
let tintaSoul;
let editedSkill;

test('setup: the owner edits two starter bots, two skills and creates a bot', async () => {
  const tinta = await bot('tinta');
  tintaSoul = '# Tinta\n\n## Mission\nMy own words, do not touch.\n';
  assert.equal((await app.call('PUT', 'bots/tinta', { ...tinta, soul: tintaSoul })).status, 200);
  const byte = await bot('byte');
  assert.equal((await app.call('PUT', 'bots/byte', { ...byte, role: 'My coder' })).status, 200);
  const made = await app.call('POST', 'bots', { name: 'Ana', role: 'Sales' });
  assert.equal(made.json.id, 'ana');
  // One skill edited, one with an extra file: neither is "exactly as shipped" any more.
  appendFileSync(path.join(app.home, 'skills', 'devils-advocate', 'SKILL.md'), '\nOwner note.\n');
  editedSkill = app.read('skills', 'devils-advocate', 'SKILL.md');
  writeFileSync(path.join(app.home, 'skills', 'brand-identity', 'palette.txt'), 'blue');
});

test('English to Spanish moves the untouched starter bots', async () => {
  const res = await app.call('PUT', 'settings', { locale: 'es' });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.json.locale, 'es');
  const lupa = await bot('lupa');
  assert.equal(lupa.role, 'Investigación');
  assert.match(lupa.soul, /## Misión\nInvestigar en la web/);
  assert.equal(lupa.name, 'Lupa', 'names do not change');
  const maestro = await bot('maestro');
  assert.equal(maestro.role, 'Coordinación');
  assert.match(maestro.soul, /## Misión\nRecibir los pedidos del dueño/);
  assert.equal((await app.state()).settings.orchestrator, 'maestro', 'the coordinator stays the coordinator');
});

test('a bot the owner edited is not touched, nor a bot the owner created', async () => {
  const tinta = await bot('tinta');
  assert.equal(tinta.soul, tintaSoul);
  assert.equal(tinta.role, 'Writing and analysis');
  const byte = await bot('byte');
  assert.equal(byte.role, 'My coder');
  assert.match(byte.soul, /## Mission\nWrite, fix and explain code/, 'the text of a bot whose role was edited stays');
  const ana = await bot('ana');
  assert.equal(ana.role, 'Sales');
  assert.match(ana.soul, /## Mission/);
});

test('untouched starter skills take the Spanish name and text; edited ones stay', () => {
  const dirs = skillDirs();
  assert.ok(dirs.includes('atencion-al-cliente') && !dirs.includes('customer-service'), 'moved to the Spanish folder');
  assert.equal(app.read('skills', 'atencion-al-cliente', 'SKILL.md'), shipped('atendimento-ao-cliente', 'SKILL.es.md'));
  assert.equal(app.read('skills', 'email-marketing', 'SKILL.md'), shipped('email-marketing', 'SKILL.es.md'), 'same folder name, new text');
  assert.ok(dirs.includes('devils-advocate') && !dirs.includes('abogado-del-diablo'), 'the edited skill keeps its folder');
  assert.equal(app.read('skills', 'devils-advocate', 'SKILL.md'), editedSkill);
  assert.ok(dirs.includes('brand-identity') && !dirs.includes('identidad-de-la-marca'), 'a skill with an extra file is the owner\'s');
  assert.equal(app.read('skills', 'brand-identity', 'palette.txt'), 'blue');
  assert.equal(dirs.length, 12, 'nothing duplicated, nothing lost');
});

test('the change is written in the diary, in the new language, naming only what moved', () => {
  const text = app.diary();
  const line = text.split('\n').find((l) => l.includes('KodeBots pasó al nuevo idioma'));
  assert.ok(line, `diary has the line: ${text}`);
  assert.match(line, /\(Lupa, Maestro\)/);
  assert.ok(!line.includes('Tinta') && !line.includes('Byte') && !line.includes('Ana'));
  assert.match(line, /y 10 habilidad/);
  assert.match(line, /^- \d\d:\d\d:\d\d /);
});

test('the automation scripts and the API messages follow the language', async () => {
  assert.deepEqual(app.readJson('hooks', 'locale.json'), { locale: 'es' });
  assert.equal((await app.call('GET', 'bots/nobody')).json.error, 'bot no encontrado');
  assert.equal((await app.call('GET', 'nothing')).json.error, 'ruta no encontrada');
  const { skills } = await app.state();
  assert.ok(skills.some((s) => s.name === 'atencion-al-cliente'));
});

test('a new bot gets the default text of the current language', async () => {
  const made = await app.call('POST', 'bots', { name: 'Paco' });
  assert.equal(made.status, 200);
  const paco = await bot(made.json.id);
  assert.match(paco.soul, /## Misión\nDescribe aquí lo que hace este bot\./);
});

test('Spanish to Portuguese, then back to English: a round trip returns the original texts', async () => {
  assert.equal((await app.call('PUT', 'settings', { locale: 'pt' })).json.locale, 'pt');
  let lupa = await bot('lupa');
  assert.equal(lupa.role, 'Pesquisa');
  assert.match(lupa.soul, /## Missão\nPesquisar na web/);
  assert.ok(skillDirs().includes('atendimento-ao-cliente'));
  assert.equal((await app.call('GET', 'bots/nobody')).json.error, 'bot não encontrado');
  assert.ok(app.diary().includes('o KodeBots passou para o novo idioma'));

  assert.equal((await app.call('PUT', 'settings', { locale: 'en' })).json.locale, 'en');
  lupa = await bot('lupa');
  assert.equal(lupa.role, 'Research');
  assert.match(lupa.soul, /^# Lupa\n\n## Mission\nResearch the web/);
  assert.equal(app.read('skills', 'customer-service', 'SKILL.md'), shipped('atendimento-ao-cliente', 'SKILL.en.md'));
  assert.equal((await bot('tinta')).soul, tintaSoul, 'still the owner\'s after three changes');
  assert.equal(app.read('skills', 'devils-advocate', 'SKILL.md'), editedSkill);
  assert.equal(skillDirs().length, 12);
  assert.equal((await app.call('GET', 'bots/nobody')).json.error, 'bot not found');
});

test('saving the same language again moves nothing and writes nothing in the diary', async () => {
  const before = app.diary();
  assert.equal((await app.call('PUT', 'settings', { locale: 'en' })).status, 200);
  assert.equal(app.diary(), before);
});

test('a deleted starter skill does not come back with a language change', async () => {
  const { rmSync } = await import('node:fs');
  rmSync(path.join(app.home, 'skills', 'email-marketing'), { recursive: true });
  await app.call('PUT', 'settings', { locale: 'es' });
  assert.ok(!existsSync(path.join(app.home, 'skills', 'email-marketing')));
  assert.equal(skillDirs().length, 11);
  await app.call('PUT', 'settings', { locale: 'en' });
  assert.equal(skillDirs().length, 11);
});
