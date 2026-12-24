// server/hooks/guard.mjs, both modes: the diary (vault/Registro) and the trash are the trace of
// what happened. A bot reads them; only KodeBots writes there. The data folder is the parent of
// the script's folder, so every path here lives in a throwaway folder.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { hookSandbox } from './helpers/hooks.mjs';

const WINDOWS = process.platform === 'win32';
const sb = hookSandbox({ protect: [], locale: 'en' });
const H = sb.home;
const FWD = H.replaceAll('\\', '/');
const BOT = path.join(H, 'bots', 'ana');
mkdirSync(path.join(H, 'vault', 'Registro'), { recursive: true });
mkdirSync(path.join(H, 'vault', 'Notas'), { recursive: true });
mkdirSync(path.join(H, 'trash', 'nota-1'), { recursive: true });
mkdirSync(BOT, { recursive: true });
writeFileSync(path.join(H, 'vault', 'Registro', '2026-01-05.md'), '- 10:00 ana did something\n');
writeFileSync(path.join(H, 'trash', 'nota-1', 'nota.md'), 'old note\n');

const DIARY = /^Blocked by KodeBots: the log of what the bots did can be read, but only KodeBots writes in it\./;
const TRASH = /^Blocked by KodeBots: what is in the KodeBots trash can be read, but a bot does not change or erase it\./;
const MODES = ['cmd', 'files'];
const call = (mode, tool, tool_input, cwd) => sb.run('guard.mjs', [mode], { tool_name: tool, tool_input, cwd: cwd ?? BOT });
const refused = (why, tool, input, cwd) => {
  for (const mode of MODES) {
    const r = call(mode, tool, input, cwd);
    assert.equal(r.code, 2, `should be refused (${mode}), but went through: ${tool} ${JSON.stringify(input)}`);
    assert.match(r.stderr, why);
  }
};
// Deleting a whole folder is already refused by name when the dangerous commands are watched
// ("cmd"); the trace rule is what refuses it when only the files are ("files").
const refusedWhole = (why, tool, input, cwd) => {
  assert.equal(call('cmd', tool, input, cwd).code, 2, `should be refused (cmd): ${JSON.stringify(input)}`);
  const r = call('files', tool, input, cwd);
  assert.equal(r.code, 2, `should be refused (files): ${JSON.stringify(input)}`);
  assert.match(r.stderr, why);
};
const passes = (tool, input, cwd) => {
  for (const mode of MODES) {
    const r = call(mode, tool, input, cwd);
    assert.deepEqual({ code: r.code, stderr: r.stderr }, { code: 0, stderr: '' }, `${mode}: ${tool} ${JSON.stringify(input)}`);
  }
};

describe('the diary', () => {
  test('a tool that edits files does not write in it', () => {
    refused(DIARY, 'Write', { file_path: path.join(H, 'vault', 'Registro', '2026-01-05.md'), content: '' });
    refused(DIARY, 'Edit', { file_path: `${FWD}/vault/Registro/2026-01-05.md`, old_string: 'ana', new_string: 'bia' });
    refused(DIARY, 'Write', { file_path: '../../vault/Registro/new.md', content: 'x' });
  });

  test('another way of writing the same folder is still refused', () => {
    refused(DIARY, 'Write', { file_path: path.join(H, 'vault', 'REGISTRO', 'a.md'), content: '' });
    refused(DIARY, 'Write', { file_path: path.join(H, 'vault', 'Notas', '..', 'Registro', 'a.md'), content: '' });
  });

  test('a terminal command does not change it', () => {
    refused(DIARY, 'Bash', { command: `echo "- nothing happened" > "${FWD}/vault/Registro/2026-01-05.md"` });
    refused(DIARY, 'Bash', { command: 'echo x >> ../../vault/Registro/2026-01-05.md' });
    refused(DIARY, 'Bash', { command: `rm -f ${FWD}/vault/Registro/2026-01-05.md` });
    refused(DIARY, 'Bash', { command: `sed -i 's/ana/bia/' ${FWD}/vault/Registro/2026-01-05.md` });
    refusedWhole(DIARY, 'Bash', { command: 'cd ../../vault && rm -rf Registro' });
    refused(DIARY, 'Bash', { command: `truncate -s 0 ${FWD}/vault/Registro/*.md` });
  });

  test('a wildcard through a link to the data folder does not change it', () => {
    const link = path.join(mkdtempSync(path.join(tmpdir(), 'kodebots-unit-link-')), 'atalho');
    symlinkSync(H, link, 'junction');
    const L = link.replaceAll('\\', '/');
    refused(DIARY, 'Bash', { command: `truncate -s 0 ${L}/vault/Registro/*.md` });
    refused(TRASH, 'Bash', { command: `rm ${L}/trash/nota-1/*.md` });
  });

  test('a PowerShell command does not change it', () => {
    const file = path.join(H, 'vault', 'Registro', '2026-01-05.md');
    refused(DIARY, 'PowerShell', { command: `Remove-Item "${file}"` });
    refused(DIARY, 'PowerShell', { command: `Set-Content -Path "${file}" -Value ""` });
    refused(DIARY, 'PowerShell', { command: `Clear-Content '${file}'` });
  });

  test('reading it goes through', () => {
    passes('Read', { file_path: path.join(H, 'vault', 'Registro', '2026-01-05.md') });
    passes('Bash', { command: `cat ${FWD}/vault/Registro/2026-01-05.md` });
    passes('Bash', { command: `grep -c ana ${FWD}/vault/Registro/2026-01-05.md 2>/dev/null` });
    passes('Bash', { command: `tail -n 5 ../../vault/Registro/2026-01-05.md 2>&1` });
    passes('PowerShell', { command: `Get-Content "${path.join(H, 'vault', 'Registro', '2026-01-05.md')}" 2>$null` });
  });

  test('the rest of the notebook stays open for writing', () => {
    passes('Write', { file_path: path.join(H, 'vault', 'Notas', 'ideia.md'), content: 'x' });
    passes('Bash', { command: `echo x > ${FWD}/vault/Notas/ideia.md` });
    passes('Write', { file_path: path.join(H, 'vault', 'Registros', 'a.md'), content: 'x' });
    passes('Write', { file_path: path.join(BOT, 'Registro', 'a.md'), content: 'x' });
  });
});

describe('the trash', () => {
  test('a tool that edits files does not change it', () => {
    refused(TRASH, 'Write', { file_path: path.join(H, 'trash', 'nota-1', 'nota.md'), content: '' });
    refused(TRASH, 'Edit', { file_path: `${FWD}/trash/nota-1/nota.md`, old_string: 'old', new_string: 'new' });
  });

  test('a command does not empty it or take things out', () => {
    refusedWhole(TRASH, 'Bash', { command: `rm -rf ${FWD}/trash` });
    refusedWhole(TRASH, 'Bash', { command: 'rm -rf ../../trash/nota-1' });
    refused(TRASH, 'Bash', { command: 'rm ../../trash/nota-1/nota.md' });
    refused(TRASH, 'Bash', { command: `mv ${FWD}/trash/nota-1 /tmp/gone` });
    refusedWhole(TRASH, 'Bash', { command: `find ${FWD}/trash -type f -delete > /dev/null; rm -r ${FWD}/trash/*` });
    refusedWhole(TRASH, 'PowerShell', { command: `Remove-Item -Recurse -Force "${path.join(H, 'trash')}"` });
  });

  test('the capital letters do not matter', { skip: !WINDOWS && 'the disk tells Trash from trash here' }, () => {
    refused(TRASH, 'Bash', { command: `rm ${FWD}/TRASH/nota-1/nota.md` });
  });

  test('looking at it goes through', () => {
    passes('Read', { file_path: path.join(H, 'trash', 'nota-1', 'nota.md') });
    passes('Bash', { command: `ls ${FWD}/trash` });
    passes('Bash', { command: `cat ${FWD}/trash/nota-1/nota.md 2>/dev/null` });
  });

  test('a folder with the same name somewhere else is not the trash', () => {
    passes('Bash', { command: 'mkdir -p trash && rm trash/old.md' });
    passes('Write', { file_path: path.join(BOT, 'trash', 'a.md'), content: 'x' });
  });
});

describe('what the rule does not stop', () => {
  test('a command that changes nothing and names neither place', () => {
    passes('Bash', { command: 'echo done > resumo.md' });
    passes('Bash', { command: 'node -e "console.log(1)"' });
  });
});
