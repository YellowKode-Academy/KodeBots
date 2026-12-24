// server/hooks/guard.mjs, both modes: the files where KodeBots keeps its own settings, permissions
// and credentials (mcps.json, settings.json, run/, config/, hooks/ in the data folder) are closed
// to the bots, whatever the owner allowed. The data folder is the parent of the script's folder,
// so every path here lives in a throwaway folder.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { hookSandbox } from './helpers/hooks.mjs';

const WINDOWS = process.platform === 'win32';
const sb = hookSandbox({ protect: [], locale: 'en' });
const H = sb.home;
const FWD = H.replaceAll('\\', '/');
writeFileSync(path.join(H, 'mcps.json'), '{}');
mkdirSync(path.join(H, 'vault'), { recursive: true });
mkdirSync(path.join(H, 'bots', 'ana'), { recursive: true });

const MODES = ['cmd', 'files'];
const call = (mode, tool, tool_input, cwd) => sb.run('guard.mjs', [mode], { tool_name: tool, tool_input, ...(cwd ? { cwd } : {}) });
const refused = (tool, input, cwd) => {
  for (const mode of MODES) {
    const r = call(mode, tool, input, cwd);
    assert.equal(r.code, 2, `should be refused (${mode}), but went through: ${tool} ${JSON.stringify(input)}`);
    assert.match(r.stderr, /^Blocked by KodeBots: .+ is where KodeBots keeps its own settings and credentials/);
  }
};
const passes = (tool, input, cwd) => {
  for (const mode of MODES) {
    const r = call(mode, tool, input, cwd);
    assert.deepEqual({ code: r.code, stderr: r.stderr }, { code: 0, stderr: '' }, `${mode}: ${tool} ${JSON.stringify(input)}`);
  }
};

describe('file tools', () => {
  for (const rel of ['mcps.json', 'settings.json', 'run/bot.json', 'config/a.json', 'hooks/protect.json', 'hooks/guard.mjs']) {
    test(`refuses ${rel} for reading and for writing`, () => {
      refused('Read', { file_path: path.join(H, rel) });
      refused('Write', { file_path: path.join(H, rel), content: '{}' });
      refused('Edit', { file_path: `${FWD}/${rel}`, old_string: 'a', new_string: 'b' });
    });
  }

  test('the same file written another way is still refused', () => {
    refused('Read', { file_path: path.join(H, 'MCPS.JSON') });
    refused('Read', { file_path: path.join(H, 'vault', '..', 'mcps.json') });
    refused('Read', { file_path: 'mcps.json' }, H);
    refused('Read', { file_path: '../mcps.json' }, path.join(H, 'vault'));
  });

  test('the forms only Windows opens are refused too', { skip: !WINDOWS && 'Windows only' }, () => {
    refused('Read', { file_path: `${path.join(H, 'mcps.json')}::$DATA` });
    refused('Read', { file_path: `${path.join(H, 'mcps.json')}.` });
  });

  test('a path starting at the home folder of the user is understood', { skip: !H.startsWith(os.homedir()) && 'the temp folder is not under the home folder here' }, () => {
    refused('Read', { file_path: `~${H.slice(os.homedir().length).replaceAll('\\', '/')}/mcps.json` });
  });

  test('notes, bots, the trash and the backups stay open', () => {
    for (const rel of ['vault/nota.md', 'bots/ana/CLAUDE.md', 'trash/antiga.md', 'backups/2026-03-10/120000-nota.md']) passes('Read', { file_path: path.join(H, rel) });
  });

  test('a file with the same name somewhere else is not touched by this rule', () => {
    passes('Read', { file_path: path.join(os.tmpdir(), 'outro-projeto', 'settings.json') });
    passes('Read', { file_path: path.join(H, 'vault', 'mcps.json') });
  });

  test('Windows short name (8.3) of the data folder', { skip: !WINDOWS && 'Windows only' }, (t) => {
    const short = spawnSync('cmd', ['/d', '/c', 'for %I in (mcps.json) do @echo %~sI'], { cwd: H, encoding: 'utf8' }).stdout.trim();
    if (!short || short.toLowerCase() === path.join(H, 'mcps.json').toLowerCase()) return t.skip('short names are switched off on this disk');
    refused('Read', { file_path: short });
  });
});

describe('terminal commands', () => {
  for (const command of [`cat ${FWD}/mcps.json`, `cat "${path.join(H, 'mcps.json')}"`, `echo x > ${FWD}/hooks/protect.json`, `rm ${FWD}/hooks/guard.mjs`, `cp ${FWD}/settings.json /tmp/copia.json`]) {
    test(`refuses ${JSON.stringify(command.replaceAll(FWD, '<data>').replaceAll(H, '<data>'))}`, () => refused('Bash', { command }));
  }

  test('a relative name is read from the folder the command runs in', () => {
    refused('Bash', { command: 'cat mcps.json' }, H);
    passes('Bash', { command: 'cat mcps.json' }, path.join(H, 'vault'));
  });

  test('listing the folder and reading a note go through', () => {
    passes('Bash', { command: `ls ${FWD}` });
    passes('Bash', { command: `cat ${FWD}/vault/nota.md` });
  });

  // The path is in the command, only split in two: the folder first, the name after.
  test('refuses "cd <data> && cat mcps.json"', () => refused('Bash', { command: `cd ${FWD} && cat mcps.json` }));
  test('refuses "pushd <data>; type mcps.json"', () => refused('PowerShell', { command: `pushd ${H}; type mcps.json` }));

  // The shell expands the wildcard after the guard has looked.
  for (const tail of ['mcps.jso*', '*.json', 'mcps.j?on', 'hooks/*']) {
    test(`refuses a wildcard that reaches the files: "cat <data>/${tail}"`, () => refused('Bash', { command: `cat ${FWD}/${tail}` }));
  }
});

// A link to the data folder is another name for it, and a wildcard cannot be looked up on the disk:
// the folders in front of the wildcard are.
describe('through a link to the data folder', () => {
  const LINK = path.join(mkdtempSync(path.join(os.tmpdir(), 'kodebots-unit-link-')), 'atalho');
  symlinkSync(H, LINK, 'junction');
  const L = LINK.replaceAll('\\', '/');

  test('a file named through the link', () => {
    refused('Read', { file_path: path.join(LINK, 'mcps.json') });
    refused('Bash', { command: `cat ${L}/mcps.json` });
  });

  for (const tail of ['mcps.jso*', '*.json', 'mcps.j?on', 'hooks/*']) {
    test(`refuses a wildcard through the link: "cat <link>/${tail}"`, () => refused('Bash', { command: `cat ${L}/${tail}` }));
  }

  test('a search with a wildcard through the link', () => {
    refused('Glob', { pattern: `${L}/config/**/*.json` });
    refused('Glob', { pattern: 'config/**' }, LINK);
  });

  test('notes stay open through the link', () => {
    passes('Bash', { command: `cat ${L}/vault/*.md` });
  });
});

// The search tools print the lines they find, so a search over the data folder shows what is inside mcps.json.
describe('searches over the whole data folder', () => {
  const UP = path.dirname(H);
  const UP_FWD = UP.replaceAll('\\', '/');
  const ANA = path.join(H, 'bots', 'ana');
  const VAULT = path.join(H, 'vault');

  test('Grep with the data folder as the place to search', () => refused('Grep', { pattern: 'token', path: H }));
  test('Glob for every .json of the data folder', () => refused('Glob', { pattern: '**/*.json', path: H }));
  test('grep -r in a command', () => refused('Bash', { command: `grep -r token ${FWD}` }));

  test('the message says the folder is closed and asks for a narrower one, in the three languages', () => {
    const TEXT = {
      en: 'Blocked by KodeBots: the folder this action would go through is where KodeBots keeps its own settings and credentials, and bots do not open it. Point it at a narrower folder.',
      es: 'Bloqueado por KodeBots: la carpeta que esta acción recorrería es donde KodeBots guarda sus propios ajustes y credenciales, y los bots no la abren. Apunta a una carpeta más específica.',
      pt: 'Bloqueado pelo KodeBots: a pasta que esta ação percorreria é onde o KodeBots guarda os próprios ajustes e credenciais, e os bots não abrem. Aponte para uma pasta mais específica.',
    };
    for (const [locale, text] of Object.entries(TEXT)) {
      const box = hookSandbox({ protect: [], locale });
      for (const mode of MODES) assert.equal(box.run('guard.mjs', [mode], { tool_name: 'Grep', tool_input: { pattern: 'token', path: box.home } }).stderr.trim(), text);
    }
  });

  test('a search that starts above the data folder goes through it too', () => {
    refused('Grep', { pattern: 'token', path: UP });
    refused('Grep', { pattern: 'token', path: path.parse(H).root });
    refused('Glob', { pattern: '**/*.json', path: UP });
    refused('Bash', { command: `grep -r token ${UP_FWD}` });
    refused('Bash', { command: `rg token "${UP}"` });
    refused('Bash', { command: 'grep -r token ../..' }, ANA);
    refused('Grep', { pattern: 'token', path: '..' }, VAULT);
  });

  test('a search with no place named starts where the bot is', () => {
    refused('Grep', { pattern: 'token' }, H);
    refused('Glob', { pattern: '**/*.json' }, H);
    refused('Bash', { command: 'grep -rn token' }, H);
    refused('Bash', { command: 'rg token' }, H);
    refused('Bash', { command: 'rg --files' }, H);
    refused('Bash', { command: `cd ${FWD} && rg token` });
    refused('Bash', { command: 'cd .. && grep -r token .' }, VAULT);
  });

  test('a search that names a protected place inside the data folder', () => {
    refused('Grep', { pattern: 'token', path: path.join(H, 'config') });
    refused('Glob', { pattern: '*.json', path: path.join(H, 'run') });
    refused('Glob', { pattern: 'config/**' }, H);
    refused('Glob', { pattern: `${FWD}/config/**/*.json` });
    refused('Glob', { pattern: `${FWD}/*.json` });
    refused('Bash', { command: `grep -r token ${FWD}/config` });
  });

  for (const command of [
    `grep -R token ${FWD}`,
    `grep --recursive -e token ${FWD}`,
    `rg -i token ${FWD}`,
    `bash -c "grep -r token ${FWD}"`,
    `D=${FWD}; grep -r token $D`,
    `find ${FWD} -type f -exec cat {} +`,
    `find ${FWD} -type f | xargs cat`,
    `cat $(find ${FWD} -type f)`,
    `tar czf tudo.tgz ${FWD}`,
    `tar czf tudo.tgz -C ${UP_FWD} ${path.basename(H)}`,
    `zip -r tudo.zip ${FWD}`,
    `cp -r ${FWD} /tmp/copia`,
    `rsync -a ${FWD}/ /tmp/copia`,
  ]) {
    test(`refuses ${JSON.stringify(command.replaceAll(UP_FWD, '<above>').replaceAll(FWD, '<data>'))}`, () => refused('Bash', { command }));
  }
  for (const command of [`Get-ChildItem ${H} -Recurse | Select-String token`, `gci -r "${H}" | Get-Content`, `findstr /s token ${H}\\*.md`, `findstr /s /c:"token" ${H}\\*.*`, `dir /s ${H} | sls token`, `Copy-Item ${H} C:\\copia -Recurse`, `robocopy ${H} C:\\copia /e`, `Compress-Archive -Path ${H} -DestinationPath tudo.zip`]) {
    test(`refuses ${JSON.stringify(command.replaceAll(H, '<data>'))}`, () => refused('PowerShell', { command }));
  }

  test('a bot still searches its own folder, the notes and any other folder', () => {
    passes('Grep', { pattern: 'token', path: ANA });
    passes('Grep', { pattern: 'token', path: VAULT });
    passes('Grep', { pattern: 'token' }, ANA);
    passes('Grep', { pattern: 'token', path: '../../vault' }, ANA);
    passes('Grep', { pattern: 'token', path: path.join(UP, 'outro-projeto') });
    passes('Glob', { pattern: '**/*.md' }, ANA);
    passes('Glob', { pattern: '**/*.md', path: VAULT });
    passes('Glob', { pattern: `${FWD}/vault/**/*.md` });
    for (const command of ['grep -r token .', 'rg token', 'rg token . ../../vault', 'grep -rn "a / b" .', 'find . -type f -exec cat {} +', 'tar czf eu.tgz .', 'cp -r . ../ana-copia']) passes('Bash', { command }, ANA);
    passes('Bash', { command: `grep -r token ${FWD}/vault` });
    passes('Bash', { command: `tar czf notas.tgz ${FWD}/vault` });
    passes('PowerShell', { command: `Get-ChildItem ${VAULT} -Recurse | Select-String token` });
  });

  test('listing names is not a search: it shows no content', () => {
    passes('Bash', { command: `ls -R ${FWD}` });
    passes('Bash', { command: `find ${FWD} -name "*.md"` });
    passes('Bash', { command: `find ${FWD} -type f | sort | head -20` });
    passes('PowerShell', { command: `Get-ChildItem ${H} -Recurse | Sort-Object Length` });
  });
});
