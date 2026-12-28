// The official installer puts Claude Code in ~/.local/bin and, on Windows, does not add that
// folder to the search path. KodeBots looks there when the search path has no `claude`, so the
// owner is not told to install what is already installed. No task runs in this file.
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { boot, FAKE_DIR } from '../helpers/api/harness.mjs';

const WIN = process.platform === 'win32';

let app;
let place;
before(async () => {
  app = await boot({
    // Nothing called `claude` on the search path.
    claude: false,
    prepare(home, user) {
      const bin = path.join(user, '.local', 'bin');
      mkdirSync(bin, { recursive: true });
      if (WIN) {
        // The installer leaves a real program there, not a script: any program that answers --version stands in for it.
        place = path.join(bin, 'claude.exe');
        copyFileSync(process.execPath, place);
        // A script beside it must not be taken for the installed program.
        writeFileSync(path.join(bin, 'claude.cmd'), '@echo 1.0.0 (not the installer)\r\n');
      } else {
        place = path.join(bin, 'claude');
        writeFileSync(place, `#!/bin/sh\nexec "${process.execPath}" "${path.join(FAKE_DIR, 'fake-claude.mjs')}" "$@"\n`);
        chmodSync(place, 0o755);
      }
    },
  });
});
after(() => app.close());

test('Claude Code in the folder of the official installer is found without being on the search path', async () => {
  const { claude } = await app.state();
  assert.equal(claude.found, true);
  assert.equal(path.resolve(claude.path).toLowerCase(), path.resolve(place).toLowerCase());
  assert.match(claude.version, /\d+\.\d+\.\d+/);
});
