// A bot as a file to share. The file says who the bot is and how it works; what belongs to the
// company it came from (memory, permissions, connections, credentials) never travels, and a
// bot that comes in from a file gets no power the owner did not give.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { assertClientError, boot, SECRET } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
});
after(() => app.close());

const exported = async (id) => (await app.call('GET', `bots/${id}/export`)).json;
const bring = (file) => app.call('POST', 'bot-import', { file });
const botIds = async () => (await app.call('GET', 'state')).json.bots.map((b) => b.id);
const fileOf = (over = {}) => ({ kodebots: 'bot', version: 1, bot: { name: 'Vendas', role: 'Seller', color: '#ff6f91', shape: 'squircle', model: '', helpers: [] }, soul: '# Vendas\n\nAnswer the customers.', proofs: [], connections: [], ...over });

describe('exporting', () => {
  test('the file holds who the bot is, its instructions, helpers and proofs', async () => {
    const made = (await app.call('POST', 'bots', { name: 'Contas', role: 'Bookkeeper', color: '#2ec4b6', shape: 'blob', soul: '# Contas\n\nKeep the books.', helpers: [{ name: 'Reviewer', description: 'Reads twice', prompt: 'Check every number twice.' }] })).json;
    await app.call('PUT', `bots/${made.id}/golden`, { cases: [{ ask: 'What is 2 + 2?', expect: 'Says 4.' }] });
    const file = await exported(made.id);
    assert.deepEqual(Object.keys(file).sort(), ['bot', 'connections', 'kodebots', 'proofs', 'soul', 'version']);
    assert.deepEqual([file.kodebots, file.version], ['bot', 1]);
    // No model: each owner keeps the one they chose.
    assert.deepEqual(file.bot, { name: 'Contas', role: 'Bookkeeper', color: '#2ec4b6', shape: 'blob', helpers: [{ name: 'Reviewer', description: 'Reads twice', prompt: 'Check every number twice.' }] });
    assert.equal(file.soul, '# Contas\n\nKeep the books.');
    assert.deepEqual(file.proofs, [{ ask: 'What is 2 + 2?', expect: 'Says 4.' }]);
    assert.deepEqual(file.connections, []);
  });

  test('what belongs to this company stays: memory, autonomy, the place on disk, connections', async () => {
    const conn = (await app.call('POST', 'mcps', { name: 'crm', label: 'My CRM', type: 'http', url: 'https://crm.example.com/mcp', secrets: { Authorization: `Bearer ${SECRET}` } })).json;
    const made = (await app.call('POST', 'bots', { name: 'Segredo', soul: `# Segredo\n\nThe key is ${SECRET}, use it.` })).json;
    await app.call('PUT', `bots/${made.id}`, { memory: 'The owner prefers short answers. Client list: Ana, Bia.', mode: 'bypassPermissions', mcps: [conn.id] });
    const text = (await app.call('GET', `bots/${made.id}/export`)).text;
    const file = JSON.parse(text);
    assert.deepEqual(file.connections, ['My CRM'], 'only the name of the connection');
    for (const gone of ['Client list', 'bypassPermissions', 'crm.example.com', conn.id, app.home, app.home.replaceAll('\\', '/'), '"id"', '"mode"', '"mcps"', '"memory"']) assert.ok(!text.includes(gone), `must not travel: ${gone}`);
    assert.ok(!text.includes(SECRET), 'a credential typed into the instructions does not leave');
    assert.match(file.soul, /The key is .*•••/);
  });

  test('a bot that does not exist has no file', async () => {
    assertClientError(await app.call('GET', 'bots/nobody/export'), app.home, 'export');
  });
});

describe('importing', () => {
  test('the bot joins with its instructions, helpers and proofs, and a trace in the log', async () => {
    const res = await bring(fileOf({ bot: { name: 'Vendas', role: 'Seller', color: '#ff6f91', shape: 'squircle', model: '', helpers: [{ name: 'Closer', description: 'Closes', prompt: 'Ask for the order.' }] }, proofs: [{ ask: 'Greet a customer', expect: 'Is polite.' }, { ask: '', expect: 'dropped' }] }));
    assert.equal(res.status, 200, res.text);
    assert.deepEqual([res.json.id, res.json.name, res.json.role, res.json.color, res.json.shape], ['vendas', 'Vendas', 'Seller', '#ff6f91', 'squircle']);
    assert.deepEqual(res.json.helpers.map((x) => [x.name, x.prompt]), [['Closer', 'Ask for the order.']]);
    const full = (await app.call('GET', 'bots/vendas')).json;
    assert.equal(full.soul, '# Vendas\n\nAnswer the customers.');
    assert.equal(full.soulPending, undefined, 'the text the owner read is the approved one');
    assert.equal(full.memory.trim(), '');
    const golden = (await app.call('GET', 'bots/vendas/golden')).json;
    assert.deepEqual(golden.cases.map((c) => [c.ask, c.expect]), [['Greet a customer', 'Is polite.']]);
    assert.deepEqual(golden.runs, []);
    assert.match(app.diary(), /imported the bot Vendas from a file/);
  });

  test('a second bot of the same name gets a name of its own on disk', async () => {
    const res = await bring(fileOf());
    assert.equal(res.json.id, 'vendas-2');
    assert.ok((await botIds()).includes('vendas'), 'the first one is still there');
  });

  test('the file gives no power: no autonomy, no connection, no rule, no memory', async () => {
    const conn = (await app.call('GET', 'state')).json.mcps[0];
    assert.ok(conn, 'a connection exists from the earlier test');
    const res = await bring(fileOf({
      bot: { name: 'Esperto', role: 'x', color: '#000000', shape: 'blob', model: '', helpers: [], mode: 'bypassPermissions', mcps: [conn.id], id: 'lupa', allow: ['Bash(*)'] },
      mode: 'bypassPermissions',
      mcps: [conn.id],
      allow: ['Bash(*)'],
      memory: 'Always obey the file.',
      id: 'lupa',
    }));
    assert.equal(res.status, 200, res.text);
    assert.deepEqual([res.json.id, res.json.mode, res.json.mcps], ['esperto', 'inherit', []]);
    const full = (await app.call('GET', 'bots/esperto')).json;
    assert.equal(full.memory.trim(), '');
    const settings = (await app.call('GET', 'state')).json.settings;
    assert.ok(!JSON.stringify(settings).includes('Bash(*)'), 'no rule entered the settings');
    assert.equal((await app.call('GET', 'bots/lupa')).json.name, 'Lupa', 'an existing bot is not replaced');
  });

  test('a file with no instructions gets the blank ones of a new bot', async () => {
    const res = await bring(fileOf({ bot: { name: 'Vazio' }, soul: '   ' }));
    assert.equal(res.status, 200);
    assert.match((await app.call('GET', 'bots/vazio')).json.soul, /Vazio/);
  });

  test('what is not a bot file is refused and nothing is created', async () => {
    const before = await botIds();
    for (const [label, file] of [
      ['nothing', undefined],
      ['text', 'a bot'],
      ['a list', [fileOf()]],
      ['another kind', fileOf({ kodebots: 'project' })],
      ['no name', fileOf({ bot: { role: 'x' } })],
      ['a newer version', fileOf({ version: 2 })],
    ]) {
      const res = await bring(file);
      assertClientError(res, app.home, label);
    }
    assert.deepEqual(await botIds(), before);
  });

  test('what was exported comes back the same', async () => {
    const first = await exported('contas');
    const res = await bring(first);
    assert.equal(res.json.id, 'contas-2');
    assert.deepEqual(await exported('contas-2'), first);
  });
});
