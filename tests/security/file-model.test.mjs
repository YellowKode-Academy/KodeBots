// The model a bot works with decides what each task costs, and its name goes on a command line.
// So a bot file or a team file never chooses it: the model is not read from a file and is not
// written into one, and each owner keeps their own choice. And a model, wherever it is typed,
// starts with a letter or a digit, so it can never be read as an option of the command.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
});
after(() => app.close());

const botFile = (name, model) => ({ kodebots: 'bot', version: 1, bot: { name, role: 'Helper', color: '#2ec4b6', shape: 'blob', model, helpers: [{ name: 'Checker', description: 'Reads twice.', prompt: 'Read every number twice.', model }] }, soul: `# ${name}\n\nDo the work.\n`, proofs: [], connections: [] });
const teamOf = (bots) => ({ kodebots: 'team', version: 1, team: { name: 'Team', kind: 'Shop', icon: '👥', description: 'A team.', orchestrator: '' }, bots, routines: [] });
const stored = async (id) => (await app.call('GET', `bots/${id}`)).json;

describe('a file does not choose the model', () => {
  for (const model of ['opus', 'claude-opus-4-1', '--dangerously-skip-permissions']) {
    test(`a bot file that says "${model}" becomes a bot with the owner's choice`, async () => {
      const res = await app.call('POST', 'bot-import', { file: botFile('Solo', model) });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.model, '');
      assert.equal((await stored(res.json.id)).model, '');
      assert.ok(!JSON.stringify(await stored(res.json.id)).includes(model), 'nor in a helper');
    });
  }

  test('a team file that says a model for every bot: the preview does not carry it and no bot gets it', async () => {
    const file = teamOf([botFile('Uno', 'opus'), botFile('Dois', '--dangerously-skip-permissions')]);
    const seen = await app.call('POST', 'team-check', { file });
    assert.equal(seen.status, 200, seen.text);
    assert.ok(!/"model"|opus|dangerously/.test(seen.text), 'the preview shows everything that will be stored, and the model is not part of it');
    const res = await app.call('POST', 'team-import', { file });
    assert.equal(res.status, 200, res.text);
    for (const b of res.json.bots) assert.equal((await stored(b.id)).model, '');
  });
});

describe('a file does not carry the model', () => {
  test('neither the file of one bot nor the file of a team', async () => {
    const made = (await app.call('POST', 'bots', { name: 'Caro', role: 'Analyst', model: 'opus' })).json;
    assert.equal(made.model, 'opus');
    const one = await app.call('GET', `bots/${made.id}/export`);
    assert.equal(one.status, 200, one.text);
    assert.ok(!('model' in one.json.bot) && !/"model"|opus/.test(one.text));
    const team = await app.call('POST', 'team-export', { name: 'Mine', bots: [made.id], routines: [] });
    assert.equal(team.status, 200, team.text);
    assert.ok(!/"model"|opus/.test(team.text));
  });
});

describe('a model is a name, never an option', () => {
  const BAD = ['--dangerously-skip-permissions', '-p', '--model', '.hidden', '[x]', '_x'];
  const GOOD = ['opus', 'claude-opus-4-1', 'opus[1m]', '4o.mini_x'];

  test('on a new bot and on a bot that is edited', async () => {
    for (const model of BAD) {
      const made = (await app.call('POST', 'bots', { name: `Novo ${BAD.indexOf(model)}`, model })).json;
      assert.equal(made.model, '', `new bot: ${model}`);
      const put = await app.call('PUT', `bots/${made.id}`, { ...made, model });
      assert.equal(put.status, 200, put.text);
      assert.equal((await stored(made.id)).model, '', `edited bot: ${model}`);
    }
    const kept = (await app.call('POST', 'bots', { name: 'Fica' })).json;
    for (const model of GOOD) {
      await app.call('PUT', `bots/${kept.id}`, { ...kept, model });
      assert.equal((await stored(kept.id)).model, model);
    }
  });

  test('in the settings of the company', async () => {
    for (const model of BAD) {
      const res = await app.call('PUT', 'settings', { model });
      assert.equal(res.status, 200, res.text);
      assert.equal((await app.state()).settings.model, '', model);
    }
    await app.call('PUT', 'settings', { model: 'sonnet' });
    assert.equal((await app.state()).settings.model, 'sonnet');
  });
});
