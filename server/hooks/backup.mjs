// KodeBots: keeps a copy of a file before a bot edits it.
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const two = (n) => String(n).padStart(2, '0');

try {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  const file = String(input.tool_input?.file_path ?? input.tool_input?.notebook_path ?? '');
  if (file && existsSync(file)) {
    const now = new Date();
    // The day and the hour both follow the owner's clock.
    const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'backups', day);
    mkdirSync(dir, { recursive: true });
    const time = now.toTimeString().slice(0, 8).replaceAll(':', '');
    // A copy never replaces another one: a second edit in the same second, or a file with the
    // same name from another folder, gets a number after the time.
    for (let n = 1; n <= 500; n++) {
      try {
        copyFileSync(file, path.join(dir, `${time}${n > 1 ? `-${n}` : ''}-${path.basename(file)}`), constants.COPYFILE_EXCL);
        break;
      } catch (err) {
        if (err?.code !== 'EEXIST') throw err;
      }
    }
  }
} catch {
  /* a failed copy must never stop the bot */
}
