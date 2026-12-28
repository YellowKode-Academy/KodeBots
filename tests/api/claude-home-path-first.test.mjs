// The folder of the official installer is only a second place to look: a Claude Code the owner
// has on the search path is the one used, as before. No task runs in this file.
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { boot, FAKE_DIR } from '../helpers/api/harness.mjs';

const WIN = process.platform === 'win32';

let app;
let other;
before(async () => {
  app = await boot({
    prepare(home, user) {
      const bin = path.join(user, '.local', 'bin');
      mkdirSync(bin, { recursive: true });
      other = path.join(bin, WIN ? 'claude.exe' : 'claude');
      if (WIN) copyFileSync(process.execPath, other);
      else {
        writeFileSync(other, '#!/bin/sh\necho "1.0.0 (the installer folder)"\n');
        chmodSync(other, 0o755);
      }
    },
  });
});
after(() => app.close());

test('with a Claude Code on the search path, that one is used and the installer folder is not looked at', async () => {
  const { claude } = await app.state();
  assert.equal(claude.found, true);
  assert.equal(path.dirname(path.resolve(claude.path)).toLowerCase(), FAKE_DIR.toLowerCase());
  assert.notEqual(path.resolve(claude.path).toLowerCase(), path.resolve(other).toLowerCase());
});
