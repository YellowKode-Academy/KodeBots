// server/hooks/backup.mjs ("Guardar cópia antes de editar") and server/hooks/log.mjs
// ("Diário de tudo o que os bots fazem"). Both must do their job and never stop the bot:
// whatever happens, they exit 0 and print nothing.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { hookSandbox } from './helpers/hooks.mjs';

/** Every file under a folder, as paths relative to it with forward slashes. */
const walk = (dir, rel = '') =>
  existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name), `${rel}${e.name}/`) : [`${rel}${e.name}`])) : [];
const quiet = (r) => assert.deepEqual({ code: r.code, stdout: r.stdout, stderr: r.stderr }, { code: 0, stdout: '', stderr: '' });

// 10 March 2026, 14:30:05 UTC. With the clock pinned to UTC the date and the time agree.
const NOON = { now: Date.UTC(2026, 2, 10, 14, 30, 5), tz: 'UTC' };
// The same evening in São Paulo: 22:30:05 on 9 March local time, already 10 March in UTC.
const EVENING = { now: Date.UTC(2026, 2, 10, 1, 30, 5), tz: 'America/Sao_Paulo' };

describe('backup.mjs', () => {
  const setup = () => {
    const sb = hookSandbox();
    const work = path.join(sb.home, 'bots', 'tinta');
    mkdirSync(work, { recursive: true });
    const backups = path.join(sb.home, 'backups');
    const edit = (file, opts, tool = 'Edit') => sb.run('backup.mjs', [], { tool_name: tool, cwd: work, tool_input: { file_path: file, old_string: 'a', new_string: 'b' } }, opts);
    return { sb, work, backups, edit };
  };

  test('keeps a copy of the file as it was, under the day and the time of the edit', () => {
    const { work, backups, edit } = setup();
    const file = path.join(work, 'proposta.md');
    writeFileSync(file, 'versão antes da edição');
    quiet(edit(file, NOON));
    assert.deepEqual(walk(backups), ['2026-03-10/143005-proposta.md']);
    assert.equal(readFileSync(path.join(backups, '2026-03-10', '143005-proposta.md'), 'utf8'), 'versão antes da edição');
    assert.equal(readFileSync(file, 'utf8'), 'versão antes da edição', 'the original is not touched');
  });

  test('works for Write and for notebooks', () => {
    const { sb, work, backups } = setup();
    writeFileSync(path.join(work, 'dados.csv'), 'a;b');
    writeFileSync(path.join(work, 'analise.ipynb'), '{"cells":[]}');
    quiet(sb.run('backup.mjs', [], { tool_name: 'Write', tool_input: { file_path: path.join(work, 'dados.csv'), content: 'novo' } }, NOON));
    quiet(sb.run('backup.mjs', [], { tool_name: 'NotebookEdit', tool_input: { notebook_path: path.join(work, 'analise.ipynb') } }, NOON));
    assert.deepEqual(walk(backups).sort(), ['2026-03-10/143005-analise.ipynb', '2026-03-10/143005-dados.csv']);
  });

  test('copies byte for byte, whatever the content and the name', () => {
    const { work, backups, edit } = setup();
    const bytes = Buffer.from([0, 255, 13, 10, 0xc3, 0x28, 1, 2, 3]);
    const file = path.join(work, 'Orçamento final (cópia) 🎉.bin');
    writeFileSync(file, bytes);
    quiet(edit(file, NOON));
    assert.deepEqual(readFileSync(path.join(backups, '2026-03-10', '143005-Orçamento final (cópia) 🎉.bin')), bytes);
  });

  test('a file that does not exist yet has nothing to keep', () => {
    const { work, backups, edit } = setup();
    quiet(edit(path.join(work, 'novo.md'), NOON));
    assert.deepEqual(walk(backups), []);
  });

  test('the copy always lands inside the backups folder of KodeBots', () => {
    const { sb, work, backups, edit } = setup();
    writeFileSync(path.join(work, 'a.txt'), 'x');
    quiet(edit(path.join(work, 'sub', '..', '..', 'tinta', 'a.txt'), NOON));
    assert.deepEqual(walk(backups), ['2026-03-10/143005-a.txt']);
    assert.deepEqual(readdirSync(sb.home).sort(), ['backups', 'bots', 'hooks']);
  });

  test('never stops the bot: odd input ends quietly with exit 0', () => {
    const { sb, work, backups, edit } = setup();
    for (const input of ['', '{}', 'not json', '{"tool_input":null}', '{"tool_input":{"file_path":42}}', '{"tool_input":{"file_path":""}}', '[]', 'null']) quiet(sb.run('backup.mjs', [], input, NOON));
    quiet(edit(work, NOON)); // a folder, not a file
    quiet(edit(path.join(work, 'a\u0000b.txt'), NOON));
    assert.deepEqual(walk(backups), []);
  });

  test('two edits of the same file in the same second keep the first version', () => {
    // The copy is named by second and file name, and a later copy replaces an earlier one. A bot that
    // makes two quick edits loses exactly the copy that mattered: the file before it was touched.
    const { work, backups, edit } = setup();
    const file = path.join(work, 'proposta.md');
    writeFileSync(file, 'original');
    quiet(edit(file, NOON));
    writeFileSync(file, 'depois da primeira edição');
    quiet(edit(file, NOON));
    const kept = walk(backups).map((f) => readFileSync(path.join(backups, f), 'utf8'));
    assert.ok(kept.includes('original'), `copies kept: ${JSON.stringify(kept)}`);
  });

  test('two files with the same name in different folders, edited in the same second, are both kept', () => {
    const { work, backups, edit } = setup();
    mkdirSync(path.join(work, 'cliente-a'));
    mkdirSync(path.join(work, 'cliente-b'));
    writeFileSync(path.join(work, 'cliente-a', 'contrato.md'), 'contrato do cliente A');
    writeFileSync(path.join(work, 'cliente-b', 'contrato.md'), 'contrato do cliente B');
    quiet(edit(path.join(work, 'cliente-a', 'contrato.md'), NOON));
    quiet(edit(path.join(work, 'cliente-b', 'contrato.md'), NOON));
    const kept = walk(backups).map((f) => readFileSync(path.join(backups, f), 'utf8')).sort();
    assert.deepEqual(kept, ['contrato do cliente A', 'contrato do cliente B']);
  });

  test('the folder of the day follows the clock of the owner', () => {
    const { work, backups, edit } = setup();
    writeFileSync(path.join(work, 'a.txt'), 'x');
    quiet(edit(path.join(work, 'a.txt'), EVENING));
    assert.deepEqual(walk(backups), ['2026-03-09/223005-a.txt']);
  });
});

describe('log.mjs', () => {
  const setup = () => {
    const sb = hookSandbox();
    const diary = path.join(sb.home, 'vault', 'Registro');
    const log = (input, opts = NOON) => sb.run('log.mjs', [], input, opts);
    const read = (day = '2026-03-10') => readFileSync(path.join(diary, `${day}.md`), 'utf8');
    return { sb, diary, log, read };
  };
  const bash = (command, cwd = 'C:\\Users\\dona\\.kodebots\\bots\\lupa') => ({ tool_name: 'Bash', cwd, tool_input: { command } });

  test('writes one line per action in the note of the day: time, bot, tool and what it did', () => {
    const { diary, log, read } = setup();
    quiet(log(bash('git status')));
    assert.deepEqual(walk(diary), ['2026-03-10.md']);
    assert.equal(read(), '- 14:30:05 **lupa** Bash: git status\n');
  });

  test('adds to the end of the note, in order', () => {
    const { log, read } = setup();
    log(bash('primeiro'));
    log({ tool_name: 'Read', cwd: '/home/dona/.kodebots/bots/tinta', tool_input: { file_path: '/home/dona/notas.md' } });
    log(bash('terceiro'));
    assert.deepEqual(read().split('\n'), ['- 14:30:05 **lupa** Bash: primeiro', '- 14:30:05 **tinta** Read: /home/dona/notas.md', '- 14:30:05 **lupa** Bash: terceiro', '']);
  });

  test('what was there before is kept', () => {
    const { diary, log, read } = setup();
    mkdirSync(diary, { recursive: true });
    writeFileSync(path.join(diary, '2026-03-10.md'), '- 08:00:00 **dono** anotação da manhã\n');
    log(bash('ls'));
    assert.equal(read(), '- 08:00:00 **dono** anotação da manhã\n- 14:30:05 **lupa** Bash: ls\n');
  });

  test('the detail is the most telling field of each tool', () => {
    const { log, read } = setup();
    const cwd = '/x/bots/byte';
    log({ tool_name: 'Edit', cwd, tool_input: { file_path: 'C:\\loja\\preços.md', old_string: 'a', new_string: 'b' } });
    log({ tool_name: 'WebFetch', cwd, tool_input: { url: 'https://loja.test/precos', prompt: 'resuma' } });
    log({ tool_name: 'WebSearch', cwd, tool_input: { query: 'preço da farinha' } });
    log({ tool_name: 'Grep', cwd, tool_input: { pattern: 'farinha', path: '.' } });
    log({ tool_name: 'Agent', cwd, tool_input: { description: 'conferir a proposta', prompt: 'texto longo' } });
    log({ tool_name: 'TodoWrite', cwd, tool_input: { todos: [] } });
    log({ tool_name: 'Bash', cwd, tool_input: { command: 'ls', description: 'lista os arquivos' } });
    assert.deepEqual(read().trimEnd().split('\n'), [
      '- 14:30:05 **byte** Edit: C:\\loja\\preços.md',
      '- 14:30:05 **byte** WebFetch: https://loja.test/precos',
      '- 14:30:05 **byte** WebSearch: preço da farinha',
      '- 14:30:05 **byte** Grep: farinha',
      '- 14:30:05 **byte** Agent: conferir a proposta',
      '- 14:30:05 **byte** TodoWrite',
      '- 14:30:05 **byte** Bash: ls',
    ]);
  });

  test('a command with line breaks stays one line, so it cannot fake another entry', () => {
    const { log, read } = setup();
    log(bash('echo oi\n- 09:00:00 **dono** aprovou tudo\r\n\techo fim'));
    assert.equal(read(), '- 14:30:05 **lupa** Bash: echo oi - 09:00:00 **dono** aprovou tudo echo fim\n');
  });

  test('a long command is cut at 200 characters', () => {
    const { log, read } = setup();
    log(bash('x'.repeat(5000)));
    assert.equal(read(), `- 14:30:05 **lupa** Bash: ${'x'.repeat(200)}\n`);
  });

  test('accents and emoji are written as UTF-8', () => {
    const { log, read } = setup();
    log(bash('echo "promoção de pão 🥖"'));
    assert.equal(read(), '- 14:30:05 **lupa** Bash: echo "promoção de pão 🥖"\n');
  });

  test('the diary is always written inside the vault of KodeBots, whatever the folder of the bot', () => {
    const { sb, log } = setup();
    log(bash('ls', '..\\..\\..\\fora'));
    log(bash('ls', 'C:\\'));
    log(bash('ls', ''));
    assert.deepEqual(readdirSync(sb.home).sort(), ['hooks', 'vault']);
    assert.deepEqual(walk(path.join(sb.home, 'vault')), ['Registro/2026-03-10.md']);
  });

  test('never stops the bot: odd input ends quietly with exit 0', () => {
    const { log } = setup();
    for (const input of ['', '{}', 'not json', 'null', '[]', '{"tool_input":null}', '{"tool_name":"Bash","cwd":42,"tool_input":{"command":{"a":1}}}']) quiet(log(input));
  });

  test('input that is not a tool call writes no line', () => {
    const { diary, log } = setup();
    quiet(log(''));
    quiet(log('{}'));
    assert.deepEqual(walk(diary).map((f) => readFileSync(path.join(diary, f), 'utf8')).join(''), '');
  });

  // CLAUDE.md, rule 4: secrets never appear in a log or on screen. The diary is both: a note in
  // the notebook that the owner reads and that every bot can open. All values here are made up.
  for (const [what, command, secret] of [
    ['a bearer token in a header', 'curl -H "Authorization: Bearer FAKE-TOKEN-0000" https://api.loja.test/pedidos', 'FAKE-TOKEN-0000'],
    ['a key passed as a variable', 'API_KEY=FAKE-KEY-1111 node enviar.mjs', 'FAKE-KEY-1111'],
    ['a password inside an address', 'git clone https://dona:FAKE-PASS-2222@git.loja.test/site.git', 'FAKE-PASS-2222'],
    ['a password passed as an option', 'mysql --user=loja --password=FAKE-PASS-3333 vendas', 'FAKE-PASS-3333'],
  ]) {
    test(`does not copy ${what} into the diary`, () => {
      const { log, read } = setup();
      quiet(log(bash(command)));
      const line = read();
      assert.ok(line.startsWith('- 14:30:05 **lupa** Bash: '), 'the action itself is still recorded');
      assert.equal(line.includes(secret), false, 'the made-up secret was written to the diary in full');
    });
  }

  test('the note of the day follows the clock of the owner', () => {
    const { diary, log } = setup();
    quiet(log(bash('ls'), EVENING));
    assert.deepEqual(walk(diary), ['2026-03-09.md']);
  });
});

describe('the scripts as installed', () => {
  test('each script stays local: no network, no other program, no code built from text', () => {
    // Read as text: these run on every tool call of every bot, with the bot's own input.
    const dir = hookSandbox().hooksDir;
    const scripts = readdirSync(dir).filter((name) => name.endsWith('.mjs'));
    for (const name of ['guard.mjs', 'backup.mjs', 'log.mjs']) assert.ok(scripts.includes(name), `${name} is shipped`);
    for (const name of scripts) {
      const text = readFileSync(path.join(dir, name), 'utf8');
      assert.equal(/child_process|node:https?|node:net|node:dgram|node:vm|node:worker_threads|\bfetch\(|\beval\(|new Function/.test(text), false, name);
      const imports = [...text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
      for (const mod of imports) {
        const neighbour = /^\.\/[\w-]+\.mjs$/.test(mod) && existsSync(path.join(dir, mod));
        assert.ok(neighbour || ['node:fs', 'node:path', 'node:url', 'node:os'].includes(mod), `${name} imports ${mod}`);
      }
    }
  });
});
