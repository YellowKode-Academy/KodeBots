// Starts a packaged KodeBots the way the owner's computer would and checks that it works with
// nothing but what is in its folder: no Node.js, no npm and no source folder around.
//   node scripts/release/smoke.mjs <folder of the installed or unpacked app> [--any-runtime]
// It uses a temporary data folder and a temporary user folder, and never opens a window.
// The app is started the way its icon starts it: the launcher leaves once the app answers, and the
// app goes on in the background until the screens close it.
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUNTIME } from './runtime.mjs';

const WIN = process.platform === 'win32';

/** A search path with the system's own tools and nothing else: no `node` of the computer can be found on it. */
export function barePath() {
  return WIN ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32') : '/usr/bin:/bin';
}

/** The environment of the test: the system's own variables, a bare search path, and folders made for this run. */
export function bareEnv({ home, user }) {
  const env = {};
  // Only what a program needs to start; nothing that could carry a credential of this computer.
  for (const name of ['SystemRoot', 'SystemDrive', 'windir', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE']) {
    const key = Object.keys(process.env).find((k) => k.toLowerCase() === name.toLowerCase());
    if (key) env[key] = process.env[key];
  }
  return {
    ...env,
    [WIN ? 'Path' : 'PATH']: barePath(),
    HOME: user,
    USERPROFILE: user,
    APPDATA: path.join(user, 'AppData', 'Roaming'),
    LOCALAPPDATA: path.join(user, 'AppData', 'Local'),
    KODEBOTS_HOME: home,
    // Nothing answers at these addresses: the test asks nothing to the internet or to a program of this computer.
    KODEBOTS_OLLAMA_URL: 'http://127.0.0.1:9',
    KODEBOTS_REGISTRY_URL: 'http://127.0.0.1:9',
    KODEBOTS_PHONE_HOST: '127.0.0.1',
    KODEBOTS_KEYRING: 'file',
  };
}

/**
 * One click on the icon of the app in `appDir`: resolves with the exit code of the icon's program and
 * what it printed. Port 0 lets the system choose, so nothing else on this computer is in the way.
 * `node` is the Node.js to start it with when the folder is the source one, which carries none.
 */
export function launch(appDir, { env, cwd, port = 0, node = path.join(appDir, 'runtime', WIN ? 'node.exe' : 'node') }) {
  return new Promise((resolve) => {
    let output = '';
    const child = spawn(node, [path.join(appDir, 'bin', 'kodebots.mjs'), '--from-icon', '--no-open', '--port', String(port)], { env, cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    child.stdout.on('data', (c) => (output += c));
    child.stderr.on('data', (c) => (output += c));
    const late = setTimeout(() => child.kill(), 120_000);
    child.once('error', (e) => resolve({ code: null, output: String(e) }));
    // 'exit' and not 'close': the app in the background must not be waited for.
    child.once('exit', (code) => {
      clearTimeout(late);
      setTimeout(() => resolve({ code, output }), 100);
    });
  });
}

/** The address in what the icon's program printed, or ''. */
export const addressIn = (output) => /http:\/\/127\.0\.0\.1:\d+/.exec(output)?.[0] ?? '';

/** What the app at that address says about itself, or null when nothing answers. */
export const answers = (at) => fetch(`${at}/api/state`, { signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? r.json() : null), () => null);

/**
 * Runs the checks on the app in `appDir`. Returns the list of what was checked; throws on the
 * first thing that is wrong. `anyRuntime` skips the check of the Node.js version (a test that
 * stages the app with the Node.js at hand).
 */
export async function smoke(appDir, { anyRuntime = false, log = () => undefined } = {}) {
  const app = path.resolve(appDir);
  const node = path.join(app, 'runtime', WIN ? 'node.exe' : 'node');
  const launcher = path.join(app, 'bin', 'kodebots.mjs');
  const done = [];
  const ok = (what) => {
    done.push(what);
    log(`ok - ${what}`);
  };
  const must = (cond, what) => {
    if (!cond) throw new Error(`not ok - ${what}`);
    ok(what);
  };

  must(existsSync(node), 'the app carries its own Node.js');
  must(existsSync(launcher) && existsSync(path.join(app, 'dist', 'server', 'standalone.js')), 'the launcher and the built server are in the folder');
  must(existsSync(path.join(app, 'LICENSE')) && existsSync(path.join(app, 'THIRD-PARTY.md')), 'the licenses travel with the app');
  must(JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8')).type === 'module', 'the folder says its server is an ES module');

  const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'kodebots-smoke-')));
  const home = path.join(base, 'data');
  const user = path.join(base, 'user');
  const cwd = path.join(base, 'somewhere else');
  for (const dir of [user, cwd]) mkdirSync(dir, { recursive: true });
  const env = bareEnv({ home, user });

  // Exit code 1 is "looked and found none"; anything else means the question was not answered.
  const found = spawnSync(WIN ? 'where' : 'which', ['node'], { env, encoding: 'utf8' });
  must(found.status === 1, `no other Node.js can be found from the test (${found.status === 0 ? found.stdout.trim() : found.error?.message ?? `exit ${found.status}`})`);

  const said = spawnSync(node, ['--version'], { env, cwd, encoding: 'utf8' });
  must(said.status === 0 && /^v\d+\./.test(said.stdout), `the runtime starts (${said.stdout.trim()})`);
  if (!anyRuntime) must(said.stdout.trim() === `v${RUNTIME.version}`, `it is the Node.js this release was written for (v${RUNTIME.version})`);

  // Claude Code where its official installer leaves it, which is not on the search path: a stand-in that only answers --version.
  const localBin = path.join(user, '.local', 'bin');
  mkdirSync(localBin, { recursive: true });
  const claude = path.join(localBin, WIN ? 'claude.exe' : 'claude');
  if (WIN) copyFileSync(node, claude);
  else {
    writeFileSync(claude, '#!/bin/sh\necho "9.9.9 (stand-in)"\n');
    // A tool of the owner in the same folder, which the desktop's short search path does not have.
    writeFileSync(path.join(localBin, 'uvx'), '#!/bin/sh\necho "uvx stand-in"\n');
    for (const file of [claude, path.join(localBin, 'uvx')]) chmodSync(file, 0o755);
  }

  const click = () => launch(app, { env, cwd });
  const portFile = path.join(home, 'config', 'app.json');
  const noted = () => {
    try {
      return JSON.parse(readFileSync(portFile, 'utf8'));
    } catch {
      return {};
    }
  };
  let url = '';
  let pid = 0;
  try {
    const first = await click();
    must(first.code === 0, `the icon's program leaves once the app is open${first.code === 0 ? '' : ` (${first.code})\n${first.output.trim()}`}`);
    url = addressIn(first.output);
    must(url, `it tells the address of the app${url ? '' : `\n${first.output.trim()}`}`);
    pid = Number(noted().pid) || 0;
    must(url.endsWith(`:${noted().port}`) && pid > 0 && pid !== process.pid, 'the app wrote down where it answers, for the next click');
    const state = await answers(url);
    must(state, `the app goes on answering at ${url} after the icon's program left`);
    must(realpathSync(state.home) === home, 'it keeps its data in the folder it was given');
    must(Array.isArray(state.bots) && state.bots.length >= 4, 'the starter bots are there');
    must(
      state.claude?.found === true && realpathSync(state.claude.path) === realpathSync(claude),
      WIN ? 'Claude Code is found in the folder of its official installer, away from the search path' : 'Claude Code is found in the folder of its official installer, which the desktop leaves out of the search path',
    );
    if (!WIN) {
      const tools = await fetch(`${url}/api/tools`).then((r) => r.json());
      must(tools.find((tool) => tool.id === 'uvx')?.found === true, "opened by its icon, the app also finds the tools in the owner's own folder");
    }
    must(state.canClose === true, 'the screens can close the app');
    // The gallery of ready teams ships inside the package: it is never fetched from anywhere.
    const teams = await fetch(`${url}/api/teams`).then((r) => r.json(), () => null);
    must(Array.isArray(teams) && teams.length >= 6 && teams.every((team) => team.bots?.length >= 4), 'the ready teams came in the package');

    // A second click on the icon: the same app, not another one.
    const second = await click();
    must(second.code === 0 && /already open/.test(second.output) && Number(noted().pid) === pid, 'a second click finds the app that is already open');

    const page = await fetch(`${url}/`);
    const html = await page.text();
    must(page.status === 200 && /<title>[^<]*KodeBots/i.test(html), 'the first screen is served');
    const script = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
    const js = script ? await fetch(url + script) : null;
    must(js?.status === 200 && (js.headers.get('content-type') ?? '').includes('javascript') && (await js.arrayBuffer()).byteLength > 10_000, 'the screens load their program');
    const own = await fetch(`${url}/server/standalone.js`);
    must((own.headers.get('content-type') ?? '').includes('text/html'), 'the server does not hand out its own files');
    // The game is a page of its own inside the screens, with its own program beside it.
    const game = await fetch(`${url}/game/index.html`);
    const gameHtml = await game.text();
    const gameScript = /src="\.\/(assets\/[^"]+\.js)"/.exec(gameHtml)?.[1];
    const gameJs = gameScript ? await fetch(`${url}/game/${gameScript}`) : null;
    must(game.status === 200 && gameHtml.includes('id="field"') && gameJs?.status === 200 && (gameJs.headers.get('content-type') ?? '').includes('javascript'), 'the game is in the package and opens');

    // Automations run as "<the app's Node.js> <script in the data folder>": the guard must judge with nothing else around.
    const guard = path.join(home, 'hooks', 'guard.mjs');
    must(existsSync(guard) && existsSync(path.join(home, 'hooks', 'guard-rules.mjs')), 'the protections were copied to the data folder');
    const judge = (command) => spawnSync(node, [guard, 'cmd'], { env, cwd, encoding: 'utf8', input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd }) });
    const refused = judge('rm -rf /');
    must(refused.status === 2 && /KodeBots/.test(refused.stderr), 'the guard refuses a dangerous command with the bundled Node.js');
    must(judge('echo hello').status === 0, 'and lets a harmless one through');
    const closed = spawnSync(node, [guard, 'cmd'], { env, cwd, encoding: 'utf8', input: 'not json' });
    must(closed.status === 2, 'a guard that cannot read the action refuses it');

    // The local studio is started with the same Node.js.
    const studio = spawnSync(node, [path.join(app, 'dist', 'server', 'local', 'media.mjs'), '--status', '--json'], { env, cwd, encoding: 'utf8', timeout: 60_000 });
    let status = null;
    try {
      status = JSON.parse(studio.stdout);
    } catch {
      /* reported below */
    }
    must(studio.status === 0 && status && typeof status === 'object', 'the local studio answers with the bundled Node.js');
    // Closed the way the owner closes it: the button of the screens. Another page cannot do it.
    const quit = (origin) => fetch(`${url}/api/quit`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.status, () => 0);
    must((await quit('https://example.com')) === 403, 'another site cannot close the app');
    must((await quit(url)) === 200, 'the app accepts to be closed from its own screen');
    let gone = false;
    for (let i = 0; i < 60 && !gone; i++) {
      await new Promise((r) => setTimeout(r, 250));
      gone = !(await answers(url)) && !existsSync(portFile) && !existsSync(path.join(home, 'config', 'app.lock'));
    }
    must(gone, 'and it stops by itself, frees the port and forgets the note of where it was');
  } finally {
    // Only the program this test started: the one that wrote its number in this run's own data folder.
    if (pid && url && (await answers(url))) {
      try {
        process.kill(pid);
      } catch {
        /* already gone */
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    // A data folder still held by a closing program is left for the system to clean.
    try {
      rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* temporary folder */
    }
  }
  return done;
}

/** True when this file is the program that was started, also through a link to its folder. */
function isMain() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith('--'));
  if (!dir) {
    console.error('Usage: node scripts/release/smoke.mjs <folder of the app> [--any-runtime]');
    process.exit(1);
  }
  smoke(dir, { anyRuntime: args.includes('--any-runtime'), log: console.log }).then(
    (done) => console.log(`${done.length} checks passed.`),
    (e) => {
      console.error(e instanceof Error ? e.message : String(e));
      process.exit(1);
    },
  );
}
