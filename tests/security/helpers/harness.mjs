// Harness of the security tests: the real API on a throwaway data folder, a throwaway user
// profile, and a PATH that holds only the stand-in for Claude Code. Nothing here can reach the
// real `claude` or the owner's data.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openConnections, ROOT, startApp } from '../../helpers/app.mjs';

export { ROOT };
export const WIN = process.platform === 'win32';
export const FAKE_BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-bin');
/** Made up, and planted only to prove it never comes back. */
export const SECRET = 'FAKE-SECRET-not-real-0000';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs a script in another Node process without stopping this one. The API under test lives in
 * this process: a blocking wait of many seconds makes it drop the connections the tests reuse.
 */
export function nodeScript(script, { cwd, timeout = 120_000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { cwd, windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    const timer = setTimeout(() => child.kill(), timeout);
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

export async function until(fn, ms = 8000, what = 'condition') {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await sleep(40);
  }
}

/** A block the way a bot ends its answer with it. */
export const block = (name, value) => '```' + name + '\n' + (typeof value === 'string' ? value : JSON.stringify(value)) + '\n```';

/**
 * Starts the app. `prepare(home, user)` fills the data folder before the API loads (a legacy
 * install, a tampered file). `version`/`help` change what the stand-in CLI says about itself.
 */
export async function boot({ prepare, version, help, claude = true } = {}) {
  // The name the disk has for it: on macOS the temp folder is a link, and a program started in a folder reports the real one.
  const base = realpathSync(mkdtempSync(path.join(tmpdir(), 'kodebots-sec-')));
  const home = path.join(base, 'home');
  const ctl = path.join(base, 'fake');
  const user = path.join(base, 'user');
  for (const d of [home, ctl, user]) mkdirSync(d, { recursive: true });
  if (!WIN) chmodSync(path.join(FAKE_BIN, 'claude'), 0o755);
  if (prepare) await prepare(home, user);

  // One PATH key only, with the stand-in and the system tools (`where`, `cmd`).
  const keys = Object.keys(process.env).filter((k) => k.toLowerCase() === 'path');
  const pathKey = keys[0] ?? 'PATH';
  for (const k of keys.slice(1)) delete process.env[k];
  const dirs = [...(claude ? [FAKE_BIN] : []), ...(WIN ? [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')] : ['/usr/bin', '/bin'])];
  const pathValue = dirs.join(path.delimiter);
  const found = (() => {
    try {
      return execFileSync(WIN ? 'where' : 'which', WIN ? ['claude'] : ['-a', 'claude'], { env: { ...process.env, [pathKey]: pathValue }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    } catch {
      return [];
    }
  })();
  if (found.some((f) => path.dirname(path.resolve(f)).toLowerCase() !== FAKE_BIN.toLowerCase())) throw new Error('a claude that is not the stand-in is reachable from the test PATH');

  const env = { [pathKey]: pathValue, KB_SEC_DIR: ctl, KB_SEC_NODE: process.execPath, USERPROFILE: user, HOME: user };
  if (version) env.KB_SEC_VERSION = version;
  if (help) env.KB_SEC_HELP = help;
  const app = await startApp({ home, env });

  async function raw(method, route, { headers = {}, body } = {}) {
    const res = await fetch(`${app.url}/api/${route}`, { method, headers, body });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: res.status, json, text };
  }
  /** A call the way the app's own page makes it. */
  const call = (method, route, body) => raw(method, route, { headers: { Origin: app.url, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });

  /** POST run, read to the end. Returns the events, or the refusal. */
  async function run(body) {
    const res = await fetch(`${app.url}/api/run`, { method: 'POST', headers: { Origin: app.url, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const text = await res.text();
    if (!(res.headers.get('content-type') ?? '').includes('ndjson')) return { status: res.status, refused: JSON.parse(text), events: [] };
    const events = text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
    return { status: res.status, events, of: (t) => events.filter((e) => e.t === t), sessionId: events.find((e) => e.t === 'session')?.id };
  }

  const fake = {
    script: (rules) => writeFileSync(path.join(ctl, 'script.json'), JSON.stringify(rules), 'utf8'),
    calls: () => (existsSync(path.join(ctl, 'calls')) ? readdirSync(path.join(ctl, 'calls')).sort().map((f) => JSON.parse(readFileSync(path.join(ctl, 'calls', f), 'utf8'))) : []),
    reset: () => rmSync(path.join(ctl, 'calls'), { recursive: true, force: true }),
  };
  const file = (...parts) => path.join(home, ...parts);
  const read = (...parts) => readFileSync(file(...parts), 'utf8');
  const diary = () => (existsSync(file('vault', 'Registro')) ? readdirSync(file('vault', 'Registro')).map((f) => read('vault', 'Registro', f)).join('\n') : '');
  const trash = () => (existsSync(file('trash')) ? readdirSync(file('trash')) : []);
  return { ...app, base, home, user, ctl, raw, call, run, fake, file, read, readJson: (...parts) => JSON.parse(read(...parts)), has: (...parts) => existsSync(file(...parts)), connections: () => openConnections(home), diary, trash };
}
