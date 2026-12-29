// A team comes whole or does not come. When the disk refuses something in the middle of an
// installation, what was already created is taken back the way the owner would do it by hand:
// the bots go to the trash, no routine stays, the diary says what happened, and trying again
// works. The same for one bot from a file: half a bot is never left in the company.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { assertCleanError, boot } from '../helpers/api/harness.mjs';

let app;
before(async () => {
  app = await boot();
  await app.assertFakeClaude();
});
after(() => app.close());

const state = async () => (await app.call('GET', 'state')).json;
const routines = async () => (await app.call('GET', 'routines')).json;
const trashed = async () => (await app.call('GET', 'trash')).json.filter((e) => e.kind === 'bot').map((e) => e.label).sort();
const botFile = (name, over = {}) => ({ kodebots: 'bot', version: 1, bot: { name, role: 'Helper', color: '#2ec4b6', shape: 'blob', helpers: [] }, soul: `# ${name}\n\nDo the work.\n`, proofs: [], connections: [], ...over });
const proofs = [{ ask: 'Greet a customer.', expect: 'Is polite.' }];
const teamOf = (name, bots, over = {}) => ({ kodebots: 'team', version: 1, team: { name, kind: 'Shop', icon: '👥', description: 'A team.', orchestrator: bots[0].bot.name }, bots, routines: [{ name: `Morning of ${name}`, bot: bots[0].bot.name, task: 'Say what is new.', every: 'day', time: '08:00', weekday: 1, monthDay: 1 }], ...over });
const config = (...parts) => path.join(app.home, 'config', ...parts);

/** Puts something in the way of a path of the data folder, and gives back how to take it out. */
function block(target, kind) {
  const aside = `${target}.aside`;
  if (existsSync(target)) renameSync(target, aside);
  if (kind === 'file') writeFileSync(target, 'in the way', 'utf8');
  else mkdirSync(target, { recursive: true });
  return () => {
    rmSync(target, { recursive: true, force: true });
    if (existsSync(aside)) renameSync(aside, target);
  };
}

describe('a bot that cannot be written in the middle of a team', () => {
  let free;
  let was;

  test('the installation is refused in plain words, with no path of the data folder', async () => {
    was = { bots: (await state()).bots.map((b) => b.id).sort(), boss: (await state()).settings.orchestrator, routines: (await routines()).length };
    // The second bot has proofs, and the place of the proofs cannot be written.
    free = block(config('golden'), 'file');
    const res = await app.call('POST', 'team-import', { file: teamOf('Half', [botFile('Alfa'), botFile('Beta', { proofs }), botFile('Gama')]), boss: true });
    assert.equal(res.status, 500, res.text);
    assertCleanError(res, app.home, 'team import');
    assert.match(res.json.error, /was undone/);
  });

  test('nothing of the team stayed: no bot, no routine, the same coordinator', async () => {
    const now = await state();
    assert.deepEqual(now.bots.map((b) => b.id).sort(), was.bots);
    assert.equal(now.settings.orchestrator, was.boss);
    assert.equal((await routines()).length, was.routines);
    for (const id of ['alfa', 'beta', 'gama']) {
      assert.ok(!existsSync(path.join(app.home, 'bots', id)), `no folder of ${id}`);
      assert.ok(!existsSync(config('bots', `${id}.json`)) && !existsSync(config('bots', `${id}.soul.md`)), `no record of ${id}`);
    }
  });

  test('what had been created is in the trash, and the diary says so and does not say the team was installed', async () => {
    assert.deepEqual(await trashed(), ['Alfa', 'Beta']);
    const diary = app.diary();
    assert.match(diary, /the installation of the team "Half" did not finish and was undone: the bot Alfa went to the trash \(trash\/alfa-/);
    assert.match(diary, /the bot Beta could not be created whole, and what had been written of it went to the trash \(trash\/beta-/);
    assert.ok(!/imported the team "Half"/.test(diary), 'no line saying the team came in');
  });

  test('trying again, once the disk lets it, brings the whole team with the same names', async () => {
    free();
    const res = await app.call('POST', 'team-import', { file: teamOf('Half', [botFile('Alfa'), botFile('Beta', { proofs }), botFile('Gama')]) });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json.bots.map((b) => b.name), ['Alfa', 'Beta', 'Gama']);
    assert.equal(res.json.routines, 1);
    assert.match(app.diary(), /imported the team "Half" from a file/);
  });
});

describe('routines that cannot be written at the end of a team', () => {
  let free;
  let was;

  test('the team is taken back, and the coordinator does not change', async () => {
    was = { bots: (await state()).bots.map((b) => b.id).sort(), boss: (await state()).settings.orchestrator, trash: await trashed() };
    free = block(config('routines.json'), 'folder');
    const res = await app.call('POST', 'team-import', { file: teamOf('Late', [botFile('Delta'), botFile('Epsilon')]), boss: true });
    assert.equal(res.status, 500, res.text);
    assertCleanError(res, app.home, 'team import');
    const now = await state();
    assert.deepEqual(now.bots.map((b) => b.id).sort(), was.bots);
    assert.equal(now.settings.orchestrator, was.boss);
    assert.deepEqual(await trashed(), [...was.trash, 'Delta', 'Epsilon'].sort());
  });

  test('the diary has the line of the team before the lines that take it back', async () => {
    const diary = app.diary();
    const came = diary.indexOf('imported the team "Late" from a file');
    const undone = diary.indexOf('the installation of the team "Late" did not finish and was undone');
    assert.ok(came >= 0 && undone > came, 'first what was created, then that it was undone');
    assert.ok(!/chose Delta, of the team "Late"/.test(diary), 'the coordinator was never changed');
  });

  test('trying again works, with the routine off', async () => {
    free();
    const res = await app.call('POST', 'team-import', { file: teamOf('Late', [botFile('Delta'), botFile('Epsilon')]) });
    assert.equal(res.status, 200, res.text);
    const mine = (await routines()).filter((r) => r.name === 'Morning of Late');
    assert.deepEqual(mine.map((r) => [r.on, r.bot]), [[false, res.json.bots[0].id]]);
  });
});

describe('one bot from a file that cannot be written whole', () => {
  test('no half bot stays: it goes to the trash and the diary says so', async () => {
    const before = (await state()).bots.map((b) => b.id).sort();
    const free = block(config('golden'), 'file');
    try {
      const res = await app.call('POST', 'bot-import', { file: botFile('Zeta', { proofs }) });
      assert.equal(res.status, 500, res.text);
      assertCleanError(res, app.home, 'bot import');
      assert.deepEqual((await state()).bots.map((b) => b.id).sort(), before);
      assert.ok((await trashed()).includes('Zeta'));
      assert.match(app.diary(), /the bot Zeta could not be created whole/);
      assert.ok(!/imported the bot Zeta/.test(app.diary()));
    } finally {
      free();
    }
  });
});

describe('the way back, step by step', () => {
  const part = (name) => ({ name, role: '', color: '', shape: '', helpers: [], soul: '', proofs: [], connections: [], hidden: 0 });

  /** A company in memory that writes down every call, and fails where it is told to. */
  function company(failAt) {
    const calls = [];
    const stored = { boss: 'old-boss', routines: [{ id: 'ro-old', name: 'Old', bot: 'old-boss' }], bots: [{ id: 'old-boss', name: 'Old boss' }] };
    const step = (name, value) => {
      calls.push(name);
      if (name === failAt) throw Object.assign(new Error('the disk said no'), { code: 'EIO', syscall: 'write' });
      return value;
    };
    const host = {
      gallery: path.join(app.base, 'no-gallery'),
      locale: async () => 'en',
      readBot: (f) => (f.kodebots === 'bot' ? part(f.bot.name) : null),
      botFile: async () => null,
      join: async (p) => {
        const bot = { id: p.name.toLowerCase(), name: p.name, role: '' };
        step(`join ${bot.id}`);
        stored.bots.push(bot);
        return bot;
      },
      remove: async (id, line) => {
        step(`remove ${id}`);
        stored.bots = stored.bots.filter((b) => b.id !== id);
        calls.push(`diary: ${line(`${id}-1`)}`);
      },
      bots: async () => stored.bots,
      boss: async () => stored.boss,
      setBoss: async (id) => {
        step(`boss ${id}`);
        stored.boss = id;
      },
      routines: async () => stored.routines,
      saveRoutines: async (list) => {
        step(`routines ${list.length}`);
        stored.routines = list;
      },
      diary: async (line) => {
        calls.push(`diary: ${line}`);
      },
      scrub: (v) => v,
    };
    return { host, calls, stored };
  }
  const file = teamOf('Steps', [botFile('Uno'), botFile('Dois')]);

  test('when choosing the coordinator fails, the routines and the bots are taken back in the reverse order', async () => {
    const { teamDesk } = await app.load('/server/teams.ts');
    const { host, calls, stored } = company('boss uno');
    const res = await teamDesk(host).answer('POST team-import', '', { file, boss: true });
    assert.equal(res.status, 500);
    assert.deepEqual(calls.map((c) => c.replace(/^diary: .*(imported the team|was undone).*$/, 'diary: $1')), ['join uno', 'join dois', 'diary: imported the team', 'routines 2', 'boss uno', 'boss old-boss', 'routines 1', 'remove dois', 'diary: was undone', 'remove uno', 'diary: was undone']);
    assert.deepEqual([stored.boss, stored.routines.map((r) => r.id), stored.bots.map((b) => b.id)], ['old-boss', ['ro-old'], ['old-boss']]);
  });

  test('a step of the way back that fails does not stop the others', async () => {
    const { teamDesk } = await app.load('/server/teams.ts');
    const { host, calls, stored } = company('routines 2');
    // The routines cannot be written at all, neither forward nor back.
    const save = host.saveRoutines;
    host.saveRoutines = async (list) => {
      calls.push('routines tried');
      await save(list.length === 1 ? [{}, {}] : list);
    };
    const res = await teamDesk(host).answer('POST team-import', '', { file });
    assert.equal(res.status, 500);
    assert.deepEqual(stored.bots.map((b) => b.id), ['old-boss'], 'the bots were taken back all the same');
    assert.equal(calls.filter((c) => c.startsWith('remove ')).length, 2);
  });

  test('when the first bot fails, the diary says that nothing stayed', async () => {
    const { teamDesk } = await app.load('/server/teams.ts');
    const { host, calls, stored } = company('join uno');
    const res = await teamDesk(host).answer('POST team-import', '', { file });
    assert.equal(res.status, 500);
    assert.deepEqual(calls, ['join uno', 'diary: the installation of the team "Steps" did not finish and nothing of it stayed in the company']);
    assert.deepEqual(stored.bots.map((b) => b.id), ['old-boss']);
  });
});
