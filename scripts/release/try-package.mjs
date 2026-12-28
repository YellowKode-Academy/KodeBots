// Takes a package built by build-release.mjs and does what the person who downloads it does:
// installs it (or unpacks it) in a folder with a space in its name, starts it with nothing else
// around, and removes it. Run on the system the package is for:
//   node scripts/release/try-package.mjs [--out release]
// Nothing outside the temporary folder is touched: on Windows the installer runs without its
// two icons, and on Linux the home folder is a temporary one.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageNames, sha256File, targetOf } from './runtime.mjs';
import { addressIn, answers, bareEnv, barePath, launch, smoke } from './smoke.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const out = path.resolve(value('--out') ?? path.join(ROOT, 'release'));
const target = targetOf();
const version = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const names = packageNames(target, version);
const say = (line) => console.log(line);
const must = (cond, what) => {
  if (!cond) throw new Error(`not ok - ${what}`);
  say(`ok - ${what}`);
};
const log = (line) => say(`  ${line}`);

async function checkSums() {
  const lines = readFileSync(path.join(out, `SHA256SUMS-${target}.txt`), 'utf8').trim().split('\n');
  for (const line of lines) {
    const [sum, name] = line.split(/\s+/);
    must((await sha256File(path.join(out, name))) === sum, `${name} matches the checksum published beside it`);
  }
  must(lines.length === Object.keys(names).length, 'every file of this system has its checksum');
}

async function windows(base) {
  const tar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  const unzipped = path.join(base, 'unzipped copy');
  mkdirSync(unzipped);
  execFileSync(tar, ['-xf', path.join(out, names.portable), '-C', unzipped]);
  say('The portable copy:');
  await smoke(path.join(unzipped, 'KodeBots'), { log });

  const dir = path.join(base, 'Dona María', 'KodeBots');
  const setup = path.join(out, names.installer);
  const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{7E0B3C44-9A52-4D1B-8E6F-2C7A5D913F10}_is1';
  const registered = () => spawnSync('reg', ['query', key], { stdio: 'ignore' }).status === 0;
  let closing = '';
  // A KodeBots that is really installed on this computer is the owner's: this test never installs over it or removes it.
  if (registered()) return void say('KodeBots is installed on this computer, so the installer itself was not run here (it would replace that installation).');
  // The installer is given a user folder of this test, so what it clears after closing a KodeBots is never the owner's.
  const user = path.join(base, 'user');
  const home = path.join(user, '.kodebots');
  mkdirSync(user);
  const setupEnv = { ...process.env, USERPROFILE: user };
  const install = (to = dir) => spawnSync(setup, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SHORTCUTS=no', `/DIR=${to}`], { stdio: 'ignore', env: setupEnv });
  // A folder with somebody's files, given by mistake as the place to install.
  const papers = path.join(base, 'my documents');
  mkdirSync(path.join(papers, 'dist'), { recursive: true });
  writeFileSync(path.join(papers, 'dist', 'thesis.txt'), 'years of work');
  must(install(papers).status !== 0, 'a folder that holds other files is refused as the place to install');
  must(readFileSync(path.join(papers, 'dist', 'thesis.txt'), 'utf8') === 'years of work' && readdirSync(papers).join() === 'dist' && !registered(), 'and nothing in it was touched');
  try {
    must(install().status === 0, 'the installer runs without administrator and without questions');
    must(existsSync(path.join(dir, 'runtime', 'node.exe')) && existsSync(path.join(dir, 'unins000.exe')), 'the app is in the folder, with its own way to be removed');
    say('The installed app:');
    await smoke(dir, { log });
    writeFileSync(path.join(dir, 'dist', 'left-by-an-older-version.js'), '');
    must(install().status === 0, 'installing again over it works');
    must(!existsSync(path.join(dir, 'dist', 'left-by-an-older-version.js')), 'and files of the older version are gone');

    // A new version installed while KodeBots is open: the installer closes that KodeBots itself.
    const opened = await launch(dir, { env: bareEnv({ home, user }), cwd: user });
    const url = addressIn(opened.output);
    must(opened.code === 0 && url && (await answers(url)), 'the installed app is opened by its icon');
    // What a task in the middle leaves in the data folder: the connections of that task, with credentials in clear.
    const run = path.join(home, 'run');
    mkdirSync(run, { recursive: true });
    for (const name of ['task-1.mcp.json', 'empty.mcp.json', 'notes.txt']) writeFileSync(path.join(run, name), '{}');
    must(install().status === 0, 'installing over a KodeBots that is open works');
    must(!(await answers(url)), 'the open KodeBots was closed by the installer');
    must(!existsSync(path.join(run, 'task-1.mcp.json')), 'the connection files of the interrupted task are gone');
    must(existsSync(path.join(run, 'empty.mcp.json')) && existsSync(path.join(run, 'notes.txt')), 'and nothing else in the data folder was removed');
    const again = await launch(dir, { env: bareEnv({ home, user }), cwd: user });
    const url2 = addressIn(again.output);
    must(again.code === 0 && url2 && (await answers(url2)), 'the new version opens after that, although the old one left a note of where it was');
    // Removing it with KodeBots open closes it too (below).
    closing = url2;
  } finally {
    if (existsSync(path.join(dir, 'unins000.exe'))) spawnSync(path.join(dir, 'unins000.exe'), ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], { stdio: 'ignore', env: setupEnv });
  }
  // The uninstaller finishes from a copy of itself, a moment after it returns.
  for (let i = 0; i < 40 && (existsSync(dir) || registered()); i++) await new Promise((r) => setTimeout(r, 250));
  must(!existsSync(dir) && !registered(), 'removing it leaves no file and no entry in the list of programs');
  if (closing) must(!(await answers(closing)), 'and the KodeBots that was open is closed');
  must(existsSync(path.join(home, 'settings.json')) || existsSync(path.join(home, 'config')), 'the data folder is still there after removing the app');
}

async function mac(base) {
  execFileSync('ditto', ['-x', '-k', path.join(out, names.portable), base]);
  const top = path.join(base, 'KodeBots.app');
  must(spawnSync('plutil', ['-lint', path.join(top, 'Contents', 'Info.plist')], { stdio: 'ignore' }).status === 0, 'the description of the app is well formed');
  must(existsSync(path.join(top, 'Contents', 'Resources', 'KodeBots.icns')), 'the app has its icon');
  const node = path.join(top, 'Contents', 'Resources', 'app', 'runtime', 'node');
  must(spawnSync('codesign', ['--verify', '--strict', node], { stdio: 'ignore' }).status === 0, 'the Node.js inside keeps the signature of its makers');
  const help = spawnSync(path.join(top, 'Contents', 'MacOS', 'KodeBots'), ['--help'], { env: { PATH: barePath(), HOME: base }, cwd: os.tmpdir(), encoding: 'utf8' });
  must(help.status === 0 && help.stdout.includes('--no-open'), 'the program macOS runs starts the launcher with the Node.js inside the app');
  say('The app:');
  await smoke(path.join(top, 'Contents', 'Resources', 'app'), { log });

  // Opened the way a double click opens it: by macOS itself, not by calling the program inside.
  const home = path.join(base, 'data opened by macOS');
  const given = { KODEBOTS_HOME: home, KODEBOTS_OLLAMA_URL: 'http://127.0.0.1:9', KODEBOTS_REGISTRY_URL: 'http://127.0.0.1:9', KODEBOTS_PHONE_HOST: '127.0.0.1', KODEBOTS_KEYRING: 'file' };
  const opened = spawnSync('open', ['-n', ...Object.entries(given).flatMap(([k, v]) => ['--env', `${k}=${v}`]), top, '--args', '--no-open', '--port', '0'], { encoding: 'utf8' });
  must(opened.status === 0, `macOS accepts to open the app${opened.status === 0 ? '' : `: ${opened.stderr.trim()}`}`);
  const note = path.join(home, 'config', 'app.json');
  let url = '';
  try {
    for (let i = 0; i < 240 && !url; i++) {
      await new Promise((r) => setTimeout(r, 250));
      try {
        const at = `http://127.0.0.1:${JSON.parse(readFileSync(note, 'utf8')).port}`;
        if (await answers(at)) url = at;
      } catch {
        /* not up yet */
      }
    }
    must(url, 'opened by macOS, KodeBots comes up in the background');
    const state = await answers(url);
    must(realpathSync(state.home) === realpathSync(home) && state.canClose === true, 'with the data folder it was given, and it can be closed from its screen');
  } finally {
    if (url) await fetch(`${url}/api/quit`, { method: 'POST', headers: { Origin: url, 'Content-Type': 'application/json' }, body: '{"force":true}' }).catch(() => undefined);
  }
  let gone = false;
  for (let i = 0; i < 60 && !gone; i++) {
    await new Promise((r) => setTimeout(r, 250));
    gone = !(await answers(url));
  }
  must(gone, 'and closing it from the screen stops it');
}

async function linux(base) {
  const unpacked = path.join(base, 'unpacked here');
  mkdirSync(unpacked);
  execFileSync('tar', ['-xzf', path.join(out, names.portable), '-C', unpacked]);
  const home = path.join(base, 'dona maria');
  mkdirSync(path.join(home, '.kodebots'), { recursive: true });
  writeFileSync(path.join(home, '.kodebots', 'keep.txt'), 'the owner\'s data');
  const env = { PATH: barePath(), HOME: home, LANG: 'en_US.UTF-8' };
  const sh = (script, cwd) => spawnSync('/bin/sh', [script], { env, cwd, encoding: 'utf8' });
  const dest = path.join(home, '.local', 'share', 'kodebots-app');
  must(sh(path.join(unpacked, 'kodebots', 'install.sh'), unpacked).status === 0 && existsSync(path.join(dest, 'runtime', 'node')), 'install.sh installs for this user, in a home folder with a space');
  const help = spawnSync(path.join(home, '.local', 'bin', 'kodebots'), ['--help'], { env, cwd: os.tmpdir(), encoding: 'utf8' });
  must(help.status === 0 && help.stdout.includes('--no-open'), 'the kodebots command starts the app with the Node.js that came with it');
  say('The installed app:');
  await smoke(dest, { log });
  must(sh(path.join(dest, 'uninstall.sh'), dest).status === 0 && !existsSync(dest), 'uninstall.sh removes the app');
  must(readFileSync(path.join(home, '.kodebots', 'keep.txt'), 'utf8') === 'the owner\'s data', 'and leaves the owner\'s data');
}

const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'kodebots-try-')));
try {
  say(`KodeBots ${version} for ${target}`);
  await checkSums();
  if (target.startsWith('win-')) await windows(base);
  else if (target.startsWith('darwin-')) await mac(base);
  else await linux(base);
  say('The package works.');
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
} finally {
  try {
    rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* temporary folder */
  }
}
