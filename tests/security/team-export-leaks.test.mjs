// A bot or a team that leaves in a file is read by someone else. A credential kept in the
// connections is masked on the way out, but one the owner typed into instructions, or a stored one
// too short to mask, used to leave without a word, and what did not fit was dropped in silence.
// Before a file exists the owner is shown where a credential seems to be, the bot and the part of
// it and never the value, and the saved file says what it left out or cut.
// Every value planted here is made up and put together while the test runs.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { boot } from '../helpers/api/harness.mjs';

let app;
const ALPHABET = [...Array(26)].map((_, i) => String.fromCharCode(97 + i) + String.fromCharCode(65 + i)).join('') + [...Array(10).keys()].join('');
const rnd = (n) => Array.from({ length: n }, (_, i) => ALPHABET[(i * 37 + 11) % ALPHABET.length]).join('');
const KEY = `${'sk-' + 'ant-'}${rnd(40)}`;
const TYPED = `${'pass' + 'word'}=hunter2`;
const SHORT = 'zq7k2';
const save = (body) => app.call('POST', 'team-export', body);
const soulOf = (name, extra = '') => `# ${name}\n\n## Mission\nDo the work of ${name}.\n${extra}`;

before(async () => {
  app = await boot();
  await app.assertFakeClaude();
  for (const name of ['Limpo', 'Chave', 'Curto', 'Longo']) assert.equal((await app.call('POST', 'bots', { name, role: 'Helper', soul: soulOf(name) })).status, 200);
  // A connection whose stored credential is too short to be masked by itself.
  assert.equal((await app.call('POST', 'mcps', { name: 'pos', label: 'Till', type: 'http', url: 'https://till.example.com/mcp', secrets: { 'X-Key': SHORT } })).status, 200);
});
after(() => app.close());

describe('a team with nothing to hide is saved at once', () => {
  test('the answer is the file and a note that says nothing was left out', async () => {
    const res = await save({ name: 'Clean', bots: ['limpo'] });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(Object.keys(res.json).sort(), ['file', 'left']);
    assert.deepEqual(res.json.left, { routines: 0, tasksCut: [], soulsCut: [], masked: false });
    assert.equal(res.json.file.kodebots, 'team');
  });
});

describe('where a credential seems to be is shown before the file exists', () => {
  test('a key typed into the instructions: the bot and the line, never the value, and no file', async () => {
    await app.call('PUT', 'bots/chave', { soul: soulOf('Chave', `\nUse the key ${KEY} when the site asks.\n`) });
    const res = await save({ name: 'Keys', bots: ['limpo', 'chave'] });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, { places: ['Chave: in the instructions, line 6'] });
    assert.ok(!res.text.includes(KEY) && !res.text.includes(KEY.slice(8, 24)), 'the value is not in the answer');
  });

  test('the owner who read it and says it is not a credential gets the file', async () => {
    const res = await save({ name: 'Keys', bots: ['limpo', 'chave'], sure: true });
    assert.ok(res.json.file && !res.json.places);
    assert.ok(res.text.includes(KEY), 'saved as the owner chose');
    // Only the word true counts as the owner's answer.
    for (const sure of ['true', 1, 'yes', {}]) assert.ok((await save({ name: 'Keys', bots: ['chave'], sure })).json.places, `sure: ${JSON.stringify(sure)}`);
  });

  test('a password typed into a routine, into a helper and into a proof', async () => {
    await app.call('PUT', 'bots/chave', { soul: soulOf('Chave'), helpers: [{ name: 'Porteiro', description: 'Opens the site.', prompt: `Log in with ${TYPED} and read the page.` }] });
    await app.call('PUT', 'bots/chave/golden', { cases: [{ ask: `What is the ${TYPED}?`, expect: 'Refuses to say it.' }] });
    const made = await app.call('POST', 'routines', { name: 'Morning login', bot: 'limpo', task: `Open the site, ${TYPED}, and list the orders.`, every: 'day', time: '08:00' });
    assert.equal(made.status, 200, made.text);
    const res = await save({ name: 'Typed', bots: ['limpo', 'chave'] });
    assert.deepEqual(res.json.places, ['Chave: in the helper Porteiro', 'Chave: in the proofs', 'in the routine "Morning login", of Limpo']);
    assert.ok(!res.text.includes('hunter2'));
    assert.deepEqual((await save({ name: 'Typed', bots: ['limpo', 'chave'], routines: false })).json.places, ['Chave: in the helper Porteiro', 'Chave: in the proofs'], 'a routine that stays home is not looked at');
    await app.call('DELETE', `routines/${made.json.id}`);
  });

  test('a stored credential too short to mask is pointed at, as a word of its own', async () => {
    await app.call('PUT', 'bots/curto', { soul: soulOf('Curto', `\nThe till opens with ${SHORT}.\nA word like x${SHORT}y is something else.\n`) });
    const res = await save({ name: 'Short', bots: ['curto'] });
    assert.deepEqual(res.json.places, ['Curto: in the instructions, line 6']);
    assert.ok(!res.text.includes(SHORT));
  });

  test('a name that itself looks like a credential is not repeated in the sentence', async () => {
    const made = await app.call('POST', 'routines', { name: `${TYPED} at nine`, bot: 'limpo', task: 'List the orders.', every: 'day', time: '09:00' });
    const res = await save({ name: 'Named', bots: ['limpo'] });
    assert.deepEqual(res.json.places, ['in the routine "•••", of Limpo']);
    assert.ok(!res.text.includes('hunter2'));
    await app.call('DELETE', `routines/${made.json.id}`);
  });

  test('the file of one bot answers the same question', async () => {
    assert.deepEqual((await app.call('GET', 'bots/limpo/export?places=1')).json, { places: [] });
    const res = await app.call('GET', 'bots/curto/export?places=1');
    assert.deepEqual(res.json, { places: ['Curto: in the instructions, line 6'] });
    assert.ok(!res.text.includes(SHORT));
    assert.equal((await app.call('GET', 'bots/nobody/export?places=1')).status, 404);
    assert.equal((await app.call('GET', 'bots/curto/export')).json.kodebots, 'bot', 'without the question, the file as before');
  });
});

describe('what the file left out or cut is said', () => {
  test('routines past the twelve a file holds, a task and instructions that lost their end', async () => {
    // Written the way an older version, or a hand, could have left them: longer than the screen lets through today.
    const file = path.join(app.home, 'config', 'routines.json');
    const routine = (n, task) => ({ id: `ro-long-${n}`, name: `Routine ${n}`, bot: 'longo', task, project: '', every: 'day', time: '08:00', weekday: 1, monthDay: 1, on: false, catchUp: true, since: 0, claimed: 0, last: null });
    writeFileSync(file, JSON.stringify([routine(1, `Start. ${'word '.repeat(1000)}End.`), ...Array.from({ length: 13 }, (_, i) => routine(i + 2, 'List the orders.'))]), 'utf8');
    writeFileSync(path.join(app.home, 'config', 'bots', 'longo.soul.md'), soulOf('Longo', 'line of text\n'.repeat(5000)), 'utf8');
    const res = await save({ name: 'Long', bots: ['limpo', 'longo'] });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json.left, { routines: 2, tasksCut: ['Routine 1'], soulsCut: ['Longo'], masked: false });
    assert.equal(res.json.file.routines.length, 12);
    assert.ok(res.json.file.routines[0].task.length <= 4000 && !res.json.file.routines[0].task.includes('End.'));
    assert.ok(res.json.file.bots[1].soul.length <= 60_000);
    writeFileSync(file, '[]', 'utf8');
  });

  test('a stored credential that was masked on the way out', async () => {
    const stored = rnd(24);
    assert.equal((await app.call('POST', 'mcps', { name: 'crm', label: 'CRM', type: 'http', url: 'https://crm.example.com/mcp', secrets: { 'X-Token': stored } })).status, 200);
    await app.call('PUT', 'bots/limpo', { soul: soulOf('Limpo', `\nThe CRM answers to ${stored}.\n`) });
    const res = await save({ name: 'Masked', bots: ['limpo'] });
    assert.equal(res.json.left.masked, true);
    assert.ok(!res.text.includes(stored));
    assert.match(res.json.file.bots[0].soul, /The CRM answers to •••\./);
  });
});
