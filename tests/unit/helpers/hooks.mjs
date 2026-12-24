// Runs the automation scripts the way Claude Code does (`node script.mjs`, JSON on stdin),
// against a throwaway copy: the scripts find protect.json, locale.json, backups/ and vault/
// relative to their own folder, so the copy keeps them away from the real data.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..', '..');
const SOURCE = path.join(ROOT, 'server', 'hooks');
const CLOCK = pathToFileURL(path.join(HERE, 'fixed-clock.mjs')).href;

/** Same list a new installation starts with (server/api.ts, DEFAULTS.protect). */
export const DEFAULT_PROTECT = ['.env', '.env.*', '*.pem', '*.key', '*senha*', '*password*'];

/**
 * A temp "home" with the hook scripts in `<home>/hooks`.
 * `protect` and `locale` become protect.json and locale.json; leave them out to test the missing-file case.
 */
export function hookSandbox({ protect, locale } = {}) {
  const home = mkdtempSync(path.join(tmpdir(), 'kodebots-unit-hooks-'));
  const hooksDir = path.join(home, 'hooks');
  mkdirSync(hooksDir);
  // The whole folder, as the server installs it: a script may import a neighbour.
  cpSync(SOURCE, hooksDir, { recursive: true });
  if (protect !== undefined) writeFileSync(path.join(hooksDir, 'protect.json'), JSON.stringify(protect));
  if (locale !== undefined) writeFileSync(path.join(hooksDir, 'locale.json'), JSON.stringify({ locale }));

  /**
   * `input` is the hook payload (object) or raw text for stdin. `now` (ms) and `tz` pin the clock of the
   * child, so date-dependent behaviour can be asserted without waiting for midnight.
   */
  function run(script, args = [], input = {}, { now, tz } = {}) {
    const pre = now === undefined ? [] : ['--import', CLOCK];
    const env = { ...process.env, ...(now === undefined ? {} : { KB_TEST_NOW: String(now) }), ...(tz ? { TZ: tz } : {}) };
    const res = spawnSync(process.execPath, [...pre, path.join(hooksDir, script), ...args], {
      input: typeof input === 'string' ? input : JSON.stringify(input),
      encoding: 'utf8',
      env,
      timeout: 20_000,
    });
    return { code: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
  }

  return {
    home,
    hooksDir,
    run,
    /** PreToolUse payload for a terminal command, through `guard.mjs cmd`. */
    cmd: (command, tool = 'Bash') => run('guard.mjs', ['cmd'], { tool_name: tool, tool_input: { command } }),
    /** PreToolUse payload through `guard.mjs files`. */
    files: (tool, tool_input) => run('guard.mjs', ['files'], { tool_name: tool, tool_input }),
  };
}
