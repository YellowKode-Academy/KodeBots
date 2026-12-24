// Spending: the daily limit, the limit of one bot, the notices about them and the usage report.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { boot, skipStarterSkills, until } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot({ prepare: skipStarterSkills });
  // Nothing below may run if the CLI the API found is not the fake.
  await app.assertFakeClaude();
});
after(() => app.close());

const DAY = 86_400_000;
const dayOf = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// The day on this machine's clock, as the app counts it.
const today = () => dayOf(Date.now());
const setCounter = (tokens, date = today()) => writeFileSync(path.join(app.home, 'usage.json'), JSON.stringify({ date, tokens }));
const setLog = (rows) => writeFileSync(path.join(app.home, 'usage-log.jsonl'), rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n') + (rows.length ? '\n' : ''));
const counter = async () => (await app.state()).usage.tokens;
const logRows = () => app.read('usage-log.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const settings = (body) => app.call('PUT', 'settings', body);
const block = (name, json) => '```' + name + '\n' + JSON.stringify(json) + '\n```';

describe('the usage report', () => {
  test('a company that never ran a task has an empty report', async () => {
    const { status, json } = await app.call('GET', 'usage');
    assert.equal(status, 200);
    assert.deepEqual(json, { bots: {}, days: {}, tools: {}, models: {} });
    assert.equal(await counter(), 0);
  });

  test('today, the last 7 days and the last 30 days are added per bot; older rows are left out', async () => {
    const now = Date.now();
    setLog([
      { at: now - 1000, bot: 'lupa', tokens: 100, cost: 0.5, tools: { Read: 2, Bash: 1 }, model: 'claude-sonnet-4-5', ms: 1000 },
      { at: now - 3 * DAY, bot: 'lupa', tokens: 20, cost: 0.25, tools: { Read: 1 }, model: 'claude-haiku-4-5', ms: 500, failed: true },
      { at: now - 10 * DAY, bot: 'lupa', tokens: 3, cost: 0.125, tools: {}, model: 'claude-opus-4-1' },
      { at: now - 40 * DAY, bot: 'lupa', tokens: 9999, cost: 99, tools: { Old: 1 }, model: 'claude-sonnet-4-5' },
      { at: now - 2000, bot: 'tinta', tokens: 7, cost: 0, tools: { WebSearch: 4 }, model: 'claude-fable-5' },
    ]);
    const { json } = await app.call('GET', 'usage');
    assert.deepEqual(json.bots.lupa, { today: 100, week: 120, month: 123, cost: 0.875, runs: 3, tools: { Read: 3, Bash: 1 } });
    assert.deepEqual(json.bots.tinta, { today: 7, week: 7, month: 7, cost: 0, runs: 1, tools: { WebSearch: 4 } });
    assert.deepEqual(json.tools, { Read: 3, Bash: 1, WebSearch: 4 });
    assert.ok(!JSON.stringify(json).includes('9999') && !('Old' in json.tools), 'a row older than 30 days is not counted');
  });

  test('the days are grouped by date, with tokens and money', async () => {
    const now = Date.now();
    const { json } = await app.call('GET', 'usage');
    assert.deepEqual(json.days[dayOf(now - 3 * DAY)], { tokens: 20, cost: 0.25 });
    assert.deepEqual(json.days[dayOf(now - 10 * DAY)], { tokens: 3, cost: 0.125 });
    assert.equal(Object.values(json.days).reduce((n, d) => n + d.tokens, 0), 130);
    assert.ok(!(dayOf(now - 40 * DAY) in json.days));
  });

  test('the models are grouped by family, with time and failures', async () => {
    const { json } = await app.call('GET', 'usage');
    assert.deepEqual(json.models.sonnet, { tokens: 100, cost: 0.5, runs: 1, ms: 1000, failed: 0 });
    assert.deepEqual(json.models.haiku, { tokens: 20, cost: 0.25, runs: 1, ms: 500, failed: 1 });
    assert.deepEqual(json.models.opus, { tokens: 3, cost: 0.125, runs: 1, ms: 0, failed: 0 });
    assert.deepEqual(json.models.fable, { tokens: 7, cost: 0, runs: 1, ms: 0, failed: 0 });
  });

  test('a model of another family and a row without model get their own readable groups', async () => {
    setLog([
      { at: Date.now() - 1000, bot: 'lupa', tokens: 5, cost: 0, tools: {}, model: 'some-other-model' },
      { at: Date.now() - 1000, bot: 'lupa', tokens: 6, cost: 0, tools: {} },
    ]);
    const { json } = await app.call('GET', 'usage');
    assert.deepEqual(Object.keys(json.models).sort(), ['Older runs (model not recorded)', 'other']);
    assert.equal(json.models.other.tokens, 5);
    assert.equal(json.models['Older runs (model not recorded)'].tokens, 6);
  });

  test('a torn line, an empty line and a row without tools do not break the report', async () => {
    setLog(['{"at": 17', '', 'not json at all', { at: Date.now() - 1000, bot: 'lupa', tokens: 11, cost: 0.5 }, '{"at":']);
    const { status, json } = await app.call('GET', 'usage');
    assert.equal(status, 200);
    assert.deepEqual(json.bots, { lupa: { today: 11, week: 11, month: 11, cost: 0.5, runs: 1, tools: {} } });
  });

  test('rows of the wrong shape never break the report', async () => {
    setLog(['null', '5', '"text"', '[]', '{}', { at: 'yesterday', bot: 'lupa', tokens: 1 }, { at: Date.now() - 1000, bot: 'lupa', tokens: 2, cost: 'free', tools: null }]);
    const res = await app.call('GET', 'usage');
    assert.equal(res.status, 200, res.text.slice(0, 200));
    assert.equal(res.json.bots.lupa.today, 2);
  });
});

describe('what a run adds to the counters', () => {
  before(() => {
    setLog([]);
    setCounter(0);
  });

  test('new, written and cache-creation tokens count; tokens read from the cache do not', async () => {
    app.fake.script([{ match: 'COUNT-ME', text: 'Counted.', usage: { input_tokens: 7, output_tokens: 5, cache_creation_input_tokens: 3, cache_read_input_tokens: 100_000 }, cost: 0.25, tools: [{ name: 'Read', input: { file_path: 'a.md' } }] }]);
    const r = await app.run({ bot: 'lupa', task: 'COUNT-ME' });
    assert.equal(r.done.tokens, 15);
    await until(async () => (await counter()) === 15, 15000, 'the daily counter');
    const rows = logRows();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].bot, 'lupa');
    assert.equal(rows[0].tokens, 15);
    assert.equal(rows[0].cost, 0.25);
    assert.deepEqual(rows[0].tools, { Read: 1 });
    assert.equal(rows[0].failed, false);
    assert.ok(rows[0].ms >= 0 && Math.abs(rows[0].at - Date.now()) < 60_000);
    assert.deepEqual(app.readJson('usage.json'), { date: today(), tokens: 15 });
  });

  test('a run that fails is still counted, and marked as failed', async () => {
    app.fake.script([{ match: 'FAIL-ME', text: 'Something went wrong.', isError: true, usage: { input_tokens: 4, output_tokens: 0 } }]);
    const r = await app.run({ bot: 'lupa', task: 'FAIL-ME' });
    assert.equal(r.done.ok, false);
    await until(async () => (await counter()) === 19, 15000, 'the daily counter');
    assert.equal(logRows().at(-1).failed, true);
  });

  test('a run that ends without a result costs nothing', async () => {
    app.fake.script([{ match: 'NO-RESULT', noResult: true, exit: 1, stderr: 'boom' }]);
    const r = await app.run({ bot: 'lupa', task: 'NO-RESULT' });
    assert.equal(r.done.ok, false);
    assert.equal(r.done.tokens, 0);
    assert.equal(await counter(), 19);
    assert.equal(logRows().length, 2);
  });

  test('the counter of another day does not carry over: the day starts from what the log has for today', async () => {
    setCounter(1_999_999, dayOf(Date.now() - 2 * DAY));
    // The counter was filed under another day (a new morning, or the clock changed): today's spending is in the log.
    assert.equal(await counter(), 19);
    setLog([]);
    assert.equal(await counter(), 0, 'a morning with nothing spent yet');
    app.fake.script([]);
    const r = await app.run({ bot: 'lupa', task: 'A new day' });
    assert.equal(r.done.ok, true);
    await until(async () => (await counter()) === 15, 15000, 'the daily counter');
    assert.equal(app.readJson('usage.json').date, today());
  });

  test('a broken counter file is read as zero and does not stop the work', async () => {
    writeFileSync(path.join(app.home, 'usage.json'), '{"date": "20');
    assert.equal(await counter(), 0);
    const r = await app.run({ bot: 'lupa', task: 'After a broken file' });
    assert.equal(r.done.ok, true);
    await until(async () => (await counter()) === 15, 15000, 'the daily counter');
  });
});

describe('the daily limit', () => {
  before(async () => {
    setLog([]);
    setCounter(0);
    app.fake.script([]);
    assert.equal((await settings({ dailyBudget: 1000 })).json.dailyBudget, 1000);
  });
  after(async () => {
    await settings({ dailyBudget: 2_000_000 });
    setCounter(0);
  });

  test('below 80% there is no notice', async () => {
    setCounter(799);
    assert.ok(!(await app.call('GET', 'notices')).json.some((n) => n.id.startsWith('budget-')));
  });

  test('from 80% the owner is warned, with the percentage', async () => {
    setCounter(800);
    const n = (await app.call('GET', 'notices')).json.find((x) => x.id.startsWith('budget-'));
    assert.equal(n.id, `budget-${today()}-near`);
    assert.equal(n.level, 'warn');
    assert.equal(n.title, "Today's limit is almost used up");
    assert.equal(n.text, 'The bots have already used 80% of the daily limit. New tasks are refused when it reaches 100%.');
    assert.deepEqual(n.action, { label: 'See usage', view: 'usage' });
  });

  test('one token below the limit a task still starts', async () => {
    setCounter(999);
    app.fake.reset();
    const r = await app.run({ bot: 'lupa', task: 'Last one of the day' });
    assert.equal(r.status, 200);
    assert.equal(r.done.ok, true);
    assert.equal(app.fake.calls().length, 1);
  });

  test('at the limit a new task is refused with 429 and Claude Code is not started', async () => {
    setCounter(1000);
    app.fake.reset();
    const r = await app.run({ bot: 'lupa', task: 'One more' });
    assert.equal(r.status, 429);
    assert.deepEqual(r.json, { error: "today's limit was reached; raise it in Usage and cost" });
    assert.equal(app.fake.calls().length, 0);
    assert.deepEqual((await app.state()).busy, []);
    const n = (await app.call('GET', 'notices')).json.find((x) => x.id.startsWith('budget-'));
    assert.equal(n.id, `budget-${today()}-full`);
    assert.equal(n.title, "Today's limit has run out");
    assert.match(n.text, /100%/);
  });

  test('a refused task leaves no conversation behind', async () => {
    const before = (await app.call('GET', 'sessions')).json.length;
    setCounter(5000);
    assert.equal((await app.run({ bot: 'tinta', task: 'Refused' })).status, 429);
    assert.equal((await app.call('GET', 'sessions')).json.length, before);
  });

  test('a board task refused by the limit stays where it was', async () => {
    const p = (await app.call('POST', 'projects', { name: 'Limit project', proposal: '# Limit' })).json;
    const saved = (await app.call('POST', `projects/${p.id}/tasks`, { tasks: [{ id: 't1', title: 'Write', detail: 'Write it', bot: 'lupa', status: 'todo' }] })).json;
    const id = (Array.isArray(saved) ? saved : saved.tasks)[0].id;
    setCounter(1000);
    assert.equal((await app.run({ bot: 'lupa', task: 'Write it', project: p.id, taskId: id })).status, 429);
    const tasks = (await app.call('GET', `projects/${p.id}/tasks`)).json;
    assert.equal((Array.isArray(tasks) ? tasks : tasks.tasks)[0].status, 'todo');
  });

  test('raising the limit lets the work go on at once', async () => {
    setCounter(1000);
    await settings({ dailyBudget: 2000 });
    const r = await app.run({ bot: 'lupa', task: 'After raising' });
    assert.equal(r.done.ok, true);
    await settings({ dailyBudget: 1000 });
  });

  test('when the coordinator spends the rest of the limit, the team does not start and the owner is told why', async () => {
    setCounter(0);
    app.fake.reset();
    app.fake.script([
      { name: 'boss', match: 'SPLIT-IT', text: `Plan.\n\n${block('delegar', [{ bot: 'lupa', tarefa: 'Research it.' }])}`, usage: { input_tokens: 1000, output_tokens: 0 } },
      { name: 'mate', match: 'Research it', text: 'Should not run.' },
    ]);
    const r = await app.run({ bot: 'maestro', task: 'SPLIT-IT' });
    assert.deepEqual(r.of('note').map((n) => n.text), ["Today's limit ran out before the team could start."]);
    assert.equal(r.of('handoff').length, 0);
    assert.equal(app.fake.calls().length, 1, 'only the coordinator ran');
    assert.equal(r.done.ok, true);
    assert.ok(!r.done.result.includes('```'), 'the plan block is not shown');
  });
});

describe('the limit of one bot', () => {
  before(async () => {
    setCounter(0);
    setLog([]);
    app.fake.script([]);
    const { json } = await settings({ botBudgets: { lupa: 1000, ghost: 50, tinta: 0 } });
    assert.deepEqual(json.botBudgets, { lupa: 1000 }, 'only bots that exist and limits above zero are kept');
  });
  after(() => settings({ botBudgets: {} }));

  test('what the bot spent on other days does not count', async () => {
    setLog([{ at: Date.now() - 2 * DAY, bot: 'lupa', tokens: 5000, cost: 0, tools: {} }]);
    assert.equal((await app.run({ bot: 'lupa', task: 'Fresh day for lupa' })).done.ok, true);
  });

  test('what another bot spent does not count', async () => {
    setLog([{ at: Date.now() - 1000, bot: 'tinta', tokens: 5000, cost: 0, tools: {} }]);
    assert.equal((await app.run({ bot: 'lupa', task: 'Tinta spent, not lupa' })).done.ok, true);
  });

  test('at its own limit the bot is refused with 429, by name, and the others keep working', async () => {
    setLog([
      { at: Date.now() - 2000, bot: 'lupa', tokens: 600, cost: 0, tools: {} },
      { at: Date.now() - 1000, bot: 'lupa', tokens: 400, cost: 0, tools: {} },
    ]);
    app.fake.reset();
    const r = await app.run({ bot: 'lupa', task: 'Too much' });
    assert.equal(r.status, 429);
    assert.deepEqual(r.json, { error: 'Lupa reached its own daily limit; raise it in Usage and cost' });
    assert.equal(app.fake.calls().length, 0);
    assert.deepEqual((await app.state()).busy, []);
    assert.equal((await app.run({ bot: 'tinta', task: 'Still working' })).done.ok, true);
  });

  test('without the limit the same bot works again', async () => {
    await settings({ botBudgets: {} });
    assert.equal((await app.run({ bot: 'lupa', task: 'No own limit now' })).done.ok, true);
  });
});

describe('several tasks finishing at the same moment', () => {
  test('the daily counter matches the sum of the usage log', async () => {
    const bots = ['lupa', 'tinta', 'maestro'];
    for (const name of ['Par One', 'Par Two', 'Par Three']) bots.push((await app.call('POST', 'bots', { name, role: 'Parallel' })).json.id);
    // The loss only shows when two results land together: a few rounds make it certain.
    for (let round = 1; round <= 4; round++) {
      setLog([]);
      setCounter(0);
      // The six processes wait for each other, so the six results land together on any machine.
      app.fake.reset();
      app.fake.script([{ match: 'SAME-MOMENT', together: 6, togetherMs: 8000, delayMs: 100, text: 'Done together.', usage: { input_tokens: 10, output_tokens: 0 } }]);
      const runs = await Promise.all(bots.map((bot) => app.run({ bot, task: 'SAME-MOMENT' })));
      assert.ok(runs.every((r) => r.done?.ok), 'all six ran');
      await until(() => logRows().length === bots.length, 15000, 'the six rows of the usage log');
      await new Promise((r) => setTimeout(r, 150));
      const logged = logRows().reduce((n, row) => n + row.tokens, 0);
      assert.equal(logged, 60);
      assert.equal(await counter(), logged, `round ${round}: tokens were lost from the daily counter (the limit is checked against it)`);
    }
  });
});
