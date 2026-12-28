// Harness of the API tests: starts the real API with a throwaway data folder, a throwaway
// "user profile" and a PATH that holds the fake Claude Code and nothing else that could
// be the real CLI. No test in tests/api may reach the real `claude`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openConnections, ROOT, startApp } from '../app.mjs';

export { ROOT };
export const FAKE_DIR = path.join(ROOT, 'tests', 'helpers', 'fake-claude');
export const NPM_DIR = path.join(FAKE_DIR, 'npm-bin');
/** The only "secret" a test may print: planted to prove the API never sends it back. */
export const SECRET = 'sk-test-PLANTED-9f3a';
export const FAKE_VERSION = /\(fake\)$/;
const WIN = process.platform === 'win32';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Polls until `fn` returns something truthy, or fails after `ms`. */
export async function until(fn, ms = 5000, what = 'condition') {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await sleep(40);
  }
}

/** Directories of the restricted PATH. System32 is there for `where` and `cmd`. */
function pathDirs({ claude, npm, noNpm }) {
  const dirs = [];
  if (claude) dirs.push(FAKE_DIR);
  if (npm) dirs.push(NPM_DIR);
  else if (noNpm) dirs.push(noNpm);
  if (WIN) dirs.push(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32'));
  else dirs.push('/usr/bin', '/bin');
  return dirs;
}

/** Fails before anything starts when `claude` on the restricted PATH is not the fake. */
function assertOnlyFake(pathValue, pathKey, expectClaude) {
  let found = [];
  try {
    const out = execFileSync(WIN ? 'where' : 'which', WIN ? ['claude'] : ['-a', 'claude'], { env: { ...process.env, [pathKey]: pathValue }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    found = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  } catch {
    found = [];
  }
  const foreign = found.filter((f) => path.dirname(path.resolve(f)).toLowerCase() !== FAKE_DIR.toLowerCase());
  if (foreign.length) throw new Error('a claude that is not the fake is reachable from the test PATH; refusing to start');
  if (expectClaude && !found.length) throw new Error('the fake claude was not found on the test PATH');
}

/**
 * prepare() for files that run many tasks: marks every starter skill as already offered,
 * as in a company whose owner deleted them, so a run has no skills to copy to the bot.
 */
export function skipStarterSkills(home) {
  starterSkills()(home);
}

/**
 * prepare() that installs only the starter skills named (by their folder in server/skills):
 * every run copies the company skills to the bot, so fewer skills make faster tests.
 */
export function starterSkills(...keep) {
  return (home) => {
    const ids = readdirSync(path.join(ROOT, 'server', 'skills')).filter((id) => !keep.includes(id));
    mkdirSync(path.join(home, 'skills'), { recursive: true });
    writeFileSync(path.join(home, 'skills', '.instaladas'), JSON.stringify(ids), 'utf8');
  };
}

/**
 * Starts the app. Options:
 * - claude: put the fake CLI on the PATH (default true). false = "Claude Code is not installed".
 * - npm: put the fake npm on the PATH (the version check then needs no network).
 * - version: version the fake reports; must keep the "(fake)" suffix.
 * - help: which "no tools" flags the fake's --help lists: 'new' (default), 'old' or 'none'.
 * - prepare(home, user): fill the data folder / the fake user profile before the API loads.
 * - keyring: 'file' (default) keeps the vault key in a plain file; 'os' uses what the system offers (DPAPI on Windows).
 * - ollama: address of a fake Ollama started by the test. By default nothing answers there, so no test
 *   reaches the Ollama of this computer.
 * - registry: address of a fake npm registry started by the test, for the version check of a computer
 *   with no npm. By default nothing answers there, so no test reaches the internet.
 */
export async function boot({ claude = true, npm = false, version, help, prepare, keyring = 'file', ollama = 'http://127.0.0.1:9', registry = 'http://127.0.0.1:9' } = {}) {
  // The name the disk has for it: on macOS the temp folder is a link, and a program started in a folder reports the real one.
  const base = realpathSync(mkdtempSync(path.join(tmpdir(), 'kodebots-api-')));
  const home = path.join(base, 'home');
  const ctl = path.join(base, 'fake');
  const user = path.join(base, 'user');
  for (const d of [home, ctl, user]) mkdirSync(d, { recursive: true });
  if (!WIN) for (const f of ['claude', 'kbfakemcp', path.join('npm-bin', 'npm')]) chmodSync(path.join(FAKE_DIR, f), 0o755);
  if (prepare) await prepare(home, user);

  // Windows env names ignore case but a plain object does not: keep one PATH key only.
  const keys = Object.keys(process.env).filter((k) => k.toLowerCase() === 'path');
  const pathKey = keys[0] ?? 'PATH';
  for (const k of keys.slice(1)) delete process.env[k];
  // Where the system's own folders hold an npm (a Linux with Node.js from its packages), "no npm" is an npm that
  // fails at once: the real one would ask the internet.
  let noNpm = '';
  if (!WIN && !npm && ['/usr/bin/npm', '/bin/npm'].some((p) => existsSync(p))) {
    noNpm = path.join(ctl, 'no-npm');
    mkdirSync(noNpm, { recursive: true });
    writeFileSync(path.join(noNpm, 'npm'), '#!/bin/sh\nexit 127\n');
    chmodSync(path.join(noNpm, 'npm'), 0o755);
  }
  const pathValue = pathDirs({ claude, npm, noNpm }).join(path.delimiter);
  assertOnlyFake(pathValue, pathKey, claude);

  const env = {
    [pathKey]: pathValue,
    KB_FAKE_DIR: ctl,
    KB_FAKE_NODE: process.execPath,
    // os.homedir() must not be the owner's: the API lists the skills of ~/.claude.
    USERPROFILE: user,
    HOME: user,
    KODEBOTS_OLLAMA_URL: ollama,
    KODEBOTS_REGISTRY_URL: registry,
    // Anything but 'file' lets the system wrap the key where it can.
    KODEBOTS_KEYRING: keyring,
  };
  if (version) env.KB_FAKE_VERSION = version;
  if (help) env.KB_FAKE_HELP = help;
  // Markers of a parent Claude Code session, so a test can check the child starts without them.
  env.CLAUDECODE = '1';
  env.CLAUDE_CODE_ENTRYPOINT = 'test';
  const app = await startApp({ home, env });
  assert.equal(Object.keys(process.env).filter((k) => k.toLowerCase() === 'path').length, 1, 'one PATH variable only');

  /** Every response body seen, so a test can scan all of them for a planted secret. */
  const seen = [];
  const remember = (label, text) => {
    seen.push({ label, text });
    if (seen.length > 5000) seen.shift();
  };

  /** JSON call with the Origin header the browser sends (the API refuses writes without it). */
  async function call(method, route, body, { headers = {}, rawBody, signal } = {}) {
    const res = await fetch(`${app.url}/api/${route.replace(/^\/?(api\/)?/, '')}`, {
      method,
      headers: { Origin: app.url, ...(body === undefined && rawBody === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: rawBody !== undefined ? rawBody : body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
    const text = await res.text();
    remember(`${method} ${route}`, text);
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: res.status, json, text, headers: res.headers };
  }

  /**
   * POST /api/run read to the end. Returns the parsed NDJSON events, or the JSON error
   * when the run was refused. `onEvent` sees each event as it arrives.
   */
  async function run(body, { signal, onEvent } = {}) {
    const res = await fetch(`${app.url}/api/run`, { method: 'POST', headers: { Origin: app.url, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
    const type = res.headers.get('content-type') ?? '';
    if (!type.includes('ndjson')) {
      const text = await res.text();
      remember('POST run', text);
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
      return { status: res.status, json, text, events: [] };
    }
    const events = [];
    let text = '';
    let buffer = '';
    const decoder = new TextDecoder();
    let aborted = false;
    try {
      for await (const chunk of res.body) {
        const piece = decoder.decode(chunk, { stream: true });
        text += piece;
        buffer += piece;
        let nl;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line);
          events.push(ev);
          if (onEvent) await onEvent(ev);
        }
      }
    } catch (e) {
      if (!signal?.aborted) throw e;
      aborted = true;
    }
    remember('POST run (stream)', text);
    const of = (t) => events.filter((e) => e.t === t);
    return { status: res.status, events, text, aborted, of, done: of('done')[0], sessionId: of('session')[0]?.id };
  }

  /** Raw HTTP request, for what fetch refuses to send (Host header, broken bodies). */
  function raw({ method = 'GET', route, headers = {}, body }) {
    return new Promise((resolve, reject) => {
      const u = new URL(app.url);
      const req = http.request({ host: u.hostname, port: u.port, method, path: route.startsWith('/') ? route : `/api/${route}`, headers }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          remember(`${method} ${route}`, text);
          let json;
          try {
            json = JSON.parse(text);
          } catch {
            json = undefined;
          }
          resolve({ status: res.statusCode, json, text, headers: res.headers });
        });
      });
      req.on('error', reject);
      if (body !== undefined) req.write(body);
      req.end();
    });
  }

  const fake = {
    dir: ctl,
    /** Replaces the rules the fake CLI follows. First match wins; no match = a plain answer. */
    script(rules = []) {
      writeFileSync(path.join(ctl, 'script.json'), JSON.stringify({ rules }), 'utf8');
    },
    /** Invocations so far, oldest first. `--version` and `--help` probes are not recorded. */
    calls() {
      const dir = path.join(ctl, 'calls');
      if (!existsSync(dir)) return [];
      return readdirSync(dir)
        .sort()
        .map((f) => {
          try {
            return JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
          } catch {
            return null;
          }
        })
        .filter(Boolean)
        .map((c) => ({ ...c, arg: (flag) => (c.argv.includes(flag) ? c.argv[c.argv.indexOf(flag) + 1] : undefined), has: (flag) => c.argv.includes(flag) }));
    },
    /** Forgets the recorded invocations (the rules stay). */
    reset() {
      rmSync(path.join(ctl, 'calls'), { recursive: true, force: true });
    },
    lines(file) {
      const f = path.join(ctl, file);
      return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    },
  };
  fake.script([]);

  /** The guard every pipeline file runs first: the CLI the API found must be the fake. */
  async function assertFakeClaude() {
    const { json } = await call('GET', 'state');
    const c = json?.claude ?? {};
    const ok = c.found === true && FAKE_VERSION.test(c.version ?? '') && path.dirname(path.resolve(c.path)).toLowerCase() === FAKE_DIR.toLowerCase();
    if (!ok) {
      // Make sure nothing else in this process can start a CLI.
      process.env[pathKey] = '';
      throw new Error('the API did not find the fake Claude Code; aborting this file so the real CLI is never called');
    }
    return c;
  }

  /** Everything written to the diary (vault/Registro), all days together. */
  function diary() {
    const dir = path.join(home, 'vault', 'Registro');
    if (!existsSync(dir)) return '';
    return readdirSync(dir).map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');
  }
  const trash = () => (existsSync(path.join(home, 'trash')) ? readdirSync(path.join(home, 'trash')) : []);
  const read = (...parts) => readFileSync(path.join(home, ...parts), 'utf8');
  const readJson = (...parts) => JSON.parse(read(...parts));
  const has = (...parts) => existsSync(path.join(home, ...parts));

  /**
   * The throwaway folder stays in the OS temp folder so a failing test can be looked at.
   * KB_TEST_CLEAN=1 removes it when the file ends.
   */
  async function close() {
    await app.close();
    if (process.env.KB_TEST_CLEAN === '1') rmSync(base, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }

  return { ...app, close, home, user, base, call, run, raw, fake, seen, assertFakeClaude, diary, trash, read, readJson, has, connections: () => openConnections(home), state: async () => (await call('GET', 'state')).json };
}

/** No stack trace, no internal module path and no data-folder path in an error body. */
export function assertCleanError(res, home, label = '') {
  const where = `${label} -> ${res.status} ${res.text.slice(0, 200)}`;
  assert.ok(res.json && typeof res.json.error === 'string' && res.json.error.length > 0, `JSON body with an error text: ${where}`);
  const text = res.text;
  assert.ok(!/\n\s+at .+\(.+:\d+:\d+\)|node:internal|\.ts:\d+:\d+/.test(text), `no stack trace: ${where}`);
  const esc = (p) => [p, p.replaceAll('\\', '\\\\'), p.replaceAll('\\', '/')];
  for (const p of esc(home)) assert.ok(!text.toLowerCase().includes(p.toLowerCase()), `no data-folder path: ${where}`);
  assert.ok(!/[A-Za-z]:\\\\?Users\\\\?/i.test(text), `no absolute path of the user profile: ${where}`);
}

/** A 4xx with a clean JSON error. */
export function assertClientError(res, home, label = '') {
  assert.ok(res.status >= 400 && res.status < 500, `${label} must be refused with 4xx, got ${res.status}: ${res.text.slice(0, 200)}`);
  assertCleanError(res, home, label);
}
