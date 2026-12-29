// Builds what a person downloads to install KodeBots without installing Node.js first:
//   Windows  KodeBots-Setup-<version>.exe (one click, no administrator) and a portable .zip
//   macOS    KodeBots-<version>-macos-<arch>.zip with KodeBots.app inside
//   Linux    kodebots-<version>-linux-<arch>.tar.gz with install.sh inside
// Each one carries the app built by `npm run build:app` and the official Node.js, checked against
// the checksum in scripts/release/runtime.mjs. Run on the system the package is for:
//   npm run build:app && node scripts/build-release.mjs
// Options: --target win-x64 | darwin-arm64 | linux-x64   --out <folder>   --no-installer
//          --runtime <node binary> (use this file as the runtime and download nothing; for tests)
import { execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, realpathSync } from 'node:fs';
import { chmod, copyFile, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { RUNTIME, archiveOf, checkTarget, packageNames, sha256File, targetOf, verify } from './release/runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INSTALLER = path.join(ROOT, 'installer');

/** The tar that ships with the system. On Windows it is the one that also reads and writes .zip. */
const systemTar = () => (process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar');

/** Downloads the official Node.js for the target (once), refuses it unless the checksum matches, and returns the program and its license. */
export async function fetchRuntime(target, cacheDir) {
  const archive = archiveOf(target);
  const file = path.join(cacheDir, archive.name);
  await mkdir(cacheDir, { recursive: true });
  if (!existsSync(file)) {
    const res = await fetch(archive.url);
    if (!res.ok || !res.body) throw new Error(`Could not download ${archive.url}: ${res.status}`);
    const part = `${file}.part`;
    await pipeline(Readable.fromWeb(res.body), createWriteStream(part));
    await rename(part, file);
  }
  // Checked every time, also when the file was already here: a cache is a file somebody could have changed.
  await verify(file, RUNTIME.sha256[target]);
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'kodebots-runtime-'));
  execFileSync(systemTar(), ['-xf', file, '-C', tmp, archive.binary, archive.license], { stdio: ['ignore', 'ignore', 'inherit'] });
  return { binary: path.join(tmp, archive.binary), license: path.join(tmp, archive.license), cleanup: () => rm(tmp, { recursive: true, force: true }) };
}

/**
 * Writes the app as it sits on the owner's disk: the built screens and server, the launcher and
 * the runtime. Nothing in it points back at the source folder.
 */
export async function writeApp(appDir, { root = ROOT, version, target, runtimeBinary, runtimeLicense }) {
  const built = path.join(root, 'dist', 'server', 'standalone.js');
  if (!existsSync(built)) throw new Error('KodeBots is not built yet. Run first: npm run build:app');
  await rm(appDir, { recursive: true, force: true });
  await mkdir(path.join(appDir, 'bin'), { recursive: true });
  await mkdir(path.join(appDir, 'runtime'), { recursive: true });
  await cp(path.join(root, 'dist'), path.join(appDir, 'dist'), { recursive: true });
  await copyFile(path.join(root, 'bin', 'kodebots.mjs'), path.join(appDir, 'bin', 'kodebots.mjs'));
  await copyFile(path.join(root, 'LICENSE'), path.join(appDir, 'LICENSE'));
  const node = path.join(appDir, 'runtime', target.startsWith('win-') ? 'node.exe' : 'node');
  await copyFile(runtimeBinary, node);
  await chmod(node, 0o755);
  if (runtimeLicense) await copyFile(runtimeLicense, path.join(appDir, 'runtime', 'LICENSE'));
  // The server is built as an ES module in a .js file: this is what tells Node so, away from the source folder.
  await writeFile(path.join(appDir, 'package.json'), JSON.stringify({ name: 'kodebots', version, private: true, type: 'module', license: 'MIT' }, null, 2) + '\n');
  await writeFile(
    path.join(appDir, 'THIRD-PARTY.md'),
    `# What comes with KodeBots\n\nKodeBots is started by Node.js ${runtimeLicense ? RUNTIME.version : '(the one this copy was built with)'}, the official program from https://nodejs.org, unchanged. It is in the \`runtime\` folder, with its license beside it.\n\nThe screens and the game carry the Nunito typeface, under the SIL Open Font License 1.1. Its text is in \`dist/game/assets/nunito-LICENSE.txt\`.\n\nKodeBots itself is under the MIT license (see LICENSE). It does not include Claude Code: it uses the one installed on this computer.\n`,
  );
  return node;
}

const sh = (lines) => lines.join('\n') + '\n';

/** Lays out the package for a target inside `dir` and returns its top folder and the app folder in it. */
export async function stage({ dir, target, version, runtimeBinary, runtimeLicense, root = ROOT }) {
  checkTarget(target);
  const opts = { root, version, target, runtimeBinary, runtimeLicense };
  if (target.startsWith('win-')) {
    const top = path.join(dir, 'KodeBots');
    await writeApp(top, opts);
    // For the portable copy: the installer makes its own shortcuts.
    await writeFile(path.join(top, 'KodeBots.cmd'), await readFile(path.join(INSTALLER, 'windows', 'KodeBots.cmd')));
    return { top, app: top };
  }
  if (target.startsWith('darwin-')) {
    const top = path.join(dir, 'KodeBots.app');
    await rm(top, { recursive: true, force: true });
    const app = path.join(top, 'Contents', 'Resources', 'app');
    await mkdir(path.join(top, 'Contents', 'MacOS'), { recursive: true });
    await writeApp(app, opts);
    const plist = (await readFile(path.join(INSTALLER, 'macos', 'Info.plist'), 'utf8')).replaceAll('@VERSION@', () => version);
    await writeFile(path.join(top, 'Contents', 'Info.plist'), plist);
    const launcher = path.join(top, 'Contents', 'MacOS', 'KodeBots');
    await copyFile(path.join(INSTALLER, 'macos', 'launcher.sh'), launcher);
    await chmod(launcher, 0o755);
    await macIcon(path.join(root, 'public', 'icon-512.png'), path.join(top, 'Contents', 'Resources', 'KodeBots.icns'));
    return { top, app };
  }
  const top = path.join(dir, 'kodebots');
  await writeApp(top, opts);
  for (const name of ['kodebots', 'install.sh', 'uninstall.sh']) {
    await copyFile(path.join(INSTALLER, 'linux', name), path.join(top, name));
    await chmod(path.join(top, name), 0o755);
  }
  await copyFile(path.join(root, 'public', 'icon-512.png'), path.join(top, 'kodebots.png'));
  await copyFile(path.join(INSTALLER, 'linux', 'README.txt'), path.join(top, 'README.txt'));
  return { top, app: top };
}

/**
 * The app icon in the format macOS wants. Needs the tools of a Mac; built elsewhere (a test of the
 * layout) the app keeps the plain icon. On a Mac a failure stops the build, with what the tool said.
 */
async function macIcon(png, icns) {
  if (process.platform !== 'darwin') return;
  const set = await mkdtemp(path.join(os.tmpdir(), 'kodebots-icon-'));
  const iconset = path.join(set, 'KodeBots.iconset');
  const quiet = { stdio: ['ignore', 'ignore', 'inherit'] };
  try {
    await mkdir(iconset);
    for (const size of [16, 32, 128, 256, 512]) {
      execFileSync('sips', ['-z', String(size), String(size), png, '--out', path.join(iconset, `icon_${size}x${size}.png`)], quiet);
      if (size <= 256) execFileSync('sips', ['-z', String(size * 2), String(size * 2), png, '--out', path.join(iconset, `icon_${size}x${size}@2x.png`)], quiet);
    }
    execFileSync('iconutil', ['-c', 'icns', iconset, '-o', icns], quiet);
  } finally {
    await rm(set, { recursive: true, force: true });
  }
}

/** Inno Setup's compiler, by full path, or null when it is not installed. */
export function findInno() {
  const places = [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'), process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map((p) => path.join(p, 'Inno Setup 6', 'ISCC.exe'));
  return places.find((p) => existsSync(p)) ?? null;
}

/** Turns the staged folder into the files a person downloads. Returns their paths. */
export async function pack({ top, dir, out, target, version, installer = true }) {
  const names = packageNames(target, version);
  await mkdir(out, { recursive: true });
  const made = [];
  const portable = path.join(out, names.portable);
  await rm(portable, { force: true });
  if (target.startsWith('win-')) {
    execFileSync(systemTar(), ['-a', '-c', '-f', portable, '-C', dir, path.basename(top)], { stdio: ['ignore', 'ignore', 'inherit'] });
    made.push(portable);
    if (installer) {
      const iscc = findInno();
      if (!iscc) throw new Error('Inno Setup 6 was not found, so the Windows installer cannot be built. Install it (winget install JRSoftware.InnoSetup) or pass --no-installer.');
      const setup = path.join(out, names.installer);
      await rm(setup, { force: true });
      // The values go in as definitions of the compiler, never pasted into the script text.
      execFileSync(iscc, ['/Qp', `/DAppVersion=${version}`, `/DStage=${top}`, `/DOutDir=${out}`, `/DOutName=${path.basename(names.installer, '.exe')}`, path.join(INSTALLER, 'windows', 'kodebots.iss')], { stdio: ['ignore', 'ignore', 'inherit'] });
      made.push(setup);
    }
  } else if (target.startsWith('darwin-')) {
    if (process.platform !== 'darwin') throw new Error('The macOS package is built on a Mac (it needs ditto to keep the app intact).');
    execFileSync('ditto', ['-c', '-k', '--keepParent', top, portable], { stdio: ['ignore', 'ignore', 'inherit'] });
    made.push(portable);
  } else {
    // The files are recorded as root's, not as the user of the build machine: unpacked by an administrator, they belong to nobody else.
    const gnu = /GNU tar/.test(execFileSync('tar', ['--version'], { encoding: 'utf8' }));
    const owner = gnu ? ['--owner=0', '--group=0', '--numeric-owner'] : ['--uid', '0', '--gid', '0', '--numeric-owner'];
    execFileSync('tar', ['-czf', portable, ...owner, '-C', dir, path.basename(top)], { stdio: ['ignore', 'ignore', 'inherit'] });
    made.push(portable);
  }
  const sums = [];
  for (const file of made) sums.push(`${await sha256File(file)}  ${path.basename(file)}`);
  // A test package keeps its own list, so it never replaces the list of the release in the same folder.
  const sumsFile = path.join(out, `SHA256SUMS-${target}${version.endsWith('-unofficial') ? '-unofficial' : ''}.txt`);
  await writeFile(sumsFile, sums.join('\n') + '\n');
  return { made, sumsFile };
}

async function main() {
  const args = process.argv.slice(2);
  const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const target = checkTarget(value('--target') ?? targetOf());
  const out = path.resolve(value('--out') ?? path.join(ROOT, 'release'));
  const version = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8')).version;
  const given = value('--runtime');
  const runtime = given ? { binary: path.resolve(given), license: null, cleanup: async () => undefined } : await fetchRuntime(target, path.join(out, 'cache'));
  const dir = path.join(out, 'stage', target);
  try {
    const { top, app } = await stage({ dir, target, version, runtimeBinary: runtime.binary, runtimeLicense: runtime.license });
    // On the system the package is for, the runtime is asked who it is before anything is packed.
    if (!given && target === targetOf()) {
      const said = execFileSync(path.join(app, 'runtime', target.startsWith('win-') ? 'node.exe' : 'node'), ['--version'], { encoding: 'utf8' }).trim();
      if (said !== `v${RUNTIME.version}`) throw new Error(`The runtime says it is ${said}, not v${RUNTIME.version}.`);
    }
    if (args.includes('--stage-only')) return void console.log(`Staged in ${top}`);
    // A package with a Node.js other than the checked one is for tests: its name says so, so it is never taken for a release.
    const { made, sumsFile } = await pack({ top, dir, out, target, version: given ? `${version}-unofficial` : version, installer: !args.includes('--no-installer') });
    console.log(`KodeBots ${version} for ${target}, with Node.js ${given ? '(given)' : RUNTIME.version}:`);
    for (const file of made) console.log(`  ${file}`);
    console.log(`  ${sumsFile}`);
  } finally {
    await runtime.cleanup();
  }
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
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
}
