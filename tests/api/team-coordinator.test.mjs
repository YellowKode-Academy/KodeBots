// Who divides the work of the company after a team comes in. Only the coordinator of the company
// hands tasks to other bots, so the owner has to be told, before installing, what ticking the box
// means and what leaving it means; a team of the app takes the place only of nobody or of the
// starter coordinator nobody touched; a bot that is renamed on the way in has its title follow;
// and a specialist that tries to hand work on is not met with silence.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skipStarterSkills } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot({ prepare: skipStarterSkills });
  await app.assertFakeClaude();
});
after(() => app.close());

const block = (name, json) => '```' + name + '\n' + JSON.stringify(json) + '\n```';
const usage = { input_tokens: 10, output_tokens: 0 };
const botFile = (name, over = {}) => ({ kodebots: 'bot', version: 1, bot: { name, role: 'Helper', color: '#2ec4b6', shape: 'blob', helpers: [] }, soul: `# ${name}\n\n## Mission\nDo the work of ${name}.\n`, proofs: [], connections: [], ...over });
const teamOf = (bots, over = {}) => ({ kodebots: 'team', version: 1, team: { name: 'Flowers', kind: 'Shop', icon: '💐', description: 'A team.', orchestrator: bots[0].bot.name }, bots, routines: [], ...over });
const now = async (file = teamOf([botFile('Petal')])) => {
  const res = await app.call('POST', 'team-check', { file });
  assert.equal(res.status, 200, res.text);
  return res.json.now;
};

describe('what the screen is told about who coordinates today', () => {
  test('a new company: the starter coordinator, exactly as it came', async () => {
    assert.deepEqual([(await now()).boss, (await now()).bossStarter], ['Maestro', true]);
    const gallery = (await app.call('GET', 'teams')).json;
    assert.equal((await app.call('GET', `teams/${gallery[0].id}`)).json.now.bossStarter, true, 'the same for a team of the app');
  });

  test('the starter coordinator still counts as untouched after the language of the company changes', async () => {
    await app.call('PUT', 'settings', { locale: 'pt' });
    assert.equal((await now()).bossStarter, true);
    await app.call('PUT', 'settings', { locale: 'en' });
    assert.equal((await now()).bossStarter, true);
  });

  test('once the owner writes its instructions, it is the owner\'s coordinator', async () => {
    const maestro = (await app.call('GET', 'bots/maestro')).json;
    const put = await app.call('PUT', 'bots/maestro', { soul: `${maestro.soul}\n- Always answer in two lines.\n` });
    assert.equal(put.status, 200, put.text);
    assert.deepEqual([(await now()).boss, (await now()).bossStarter], ['Maestro', false]);
    await app.call('PUT', 'bots/maestro', { soul: maestro.soul });
    assert.equal((await now()).bossStarter, true, 'and back, with the text as it came');
  });

  test('another bot the owner chose, and nobody at all', async () => {
    await app.call('PUT', 'settings', { orchestrator: 'lupa' });
    assert.deepEqual([(await now()).boss, (await now()).bossStarter], ['Lupa', false]);
    await app.call('PUT', 'settings', { orchestrator: '' });
    assert.deepEqual([(await now()).boss, (await now()).bossStarter], ['', false]);
    await app.call('PUT', 'settings', { orchestrator: 'maestro' });
  });
});

describe('a bot that gets another name on the way in', () => {
  const file = () => teamOf([botFile('Petal'), botFile('Stem', { soul: '# The one who cuts\n\n## Mission\nAsk Petal before cutting.\n' }), botFile('Leaf', { soul: '#Leaf\nno space after the mark, so it is not a title\n' })]);

  test('the first time nothing is renamed and no text changes', async () => {
    const res = await app.call('POST', 'team-import', { file: file() });
    assert.equal(res.status, 200, res.text);
    assert.equal((await app.call('GET', 'bots/petal')).json.soul, file().bots[0].soul);
  });

  test('the second time the preview shows the new names, and the title of the instructions follows the name', async () => {
    const seen = (await app.call('POST', 'team-check', { file: file() })).json.team;
    assert.deepEqual(seen.bots.map((b) => [b.was, b.name]), [['Petal', 'Petal 2'], ['Stem', 'Stem 2'], ['Leaf', 'Leaf 2']]);
    assert.equal(seen.bots[0].soul, '# Petal 2\n\n## Mission\nDo the work of Petal.\n', 'only the title: the rest of the text is the author\'s');
    assert.equal(seen.bots[1].soul, file().bots[1].soul, 'a title that is not the name stays');
    assert.equal(seen.bots[2].soul, file().bots[2].soul);
    assert.equal(seen.boss, 'Petal 2');
  });

  test('what is stored is what the preview showed', async () => {
    const res = await app.call('POST', 'team-import', { file: file() });
    assert.equal(res.status, 200, res.text);
    const made = res.json.bots.find((b) => b.name === 'Petal 2');
    assert.equal((await app.call('GET', `bots/${made.id}`)).json.soul, '# Petal 2\n\n## Mission\nDo the work of Petal.\n');
  });
});

describe('a specialist that ends its answer with a delegar block', () => {
  let r;
  before(async () => {
    app.fake.reset();
    app.fake.script([{ name: 'specialist', match: 'SPLIT', text: `I will share this.\n\n${block('delegar', [{ bot: 'lupa', tarefa: 'Find three suppliers.' }])}`, usage }]);
    r = await app.run({ bot: 'petal', task: 'SPLIT this please' });
  });

  test('nobody receives a task', () => {
    assert.deepEqual(r.of('handoff'), []);
    assert.equal(app.fake.calls().length, 1);
    assert.equal(r.done.ok, true);
  });

  test('the owner is told why, in the activity and in the history of the conversation', async () => {
    const notes = r.of('note').map((e) => e.text);
    assert.equal(notes.length, 1);
    assert.match(notes[0], /^Petal ended the answer asking to hand tasks on to other bots, and nothing was handed on: only the coordinator of the company divides the work\./);
    const s = (await app.call('GET', `sessions/${r.sessionId}`)).json;
    assert.ok(s.turns[0].steps.some((st) => st.kind === 'note' && st.text === notes[0]));
    assert.ok(r.events.findIndex((e) => e.t === 'note') < r.events.findIndex((e) => e.t === 'done'), 'before the run is said to be over');
  });

  test('no note for a specialist that just answers, nor for the coordinator that delegates', async () => {
    app.fake.reset();
    app.fake.script([
      { name: 'plain', match: 'PLAIN', text: 'Here it is.', usage },
      { name: 'boss-final', match: '^Results from the team:', text: 'Final.', usage },
      { name: 'boss-first', match: 'TEAMWORK', text: `Splitting.\n\n${block('delegar', [{ bot: 'lupa', tarefa: 'Find three suppliers.' }])}`, usage },
      { name: 'lupa', match: 'Find three suppliers', text: 'A, B, C.', usage },
    ]);
    assert.deepEqual((await app.run({ bot: 'petal', task: 'PLAIN' })).of('note'), []);
    const boss = await app.run({ bot: 'maestro', task: 'TEAMWORK' });
    assert.equal(boss.of('handoff').length, 1);
    assert.deepEqual(boss.of('note'), []);
  });
});
