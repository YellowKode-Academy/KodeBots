// What a person downloads to install KodeBots without Node.js: the Node.js that goes inside is
// only accepted with the checksum written in the repository, the package has everything the app
// needs and nothing that points back at the source folder, and the staged app really starts.
// The staged app here carries the Node.js that runs this test (nothing is downloaded).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fetchRuntime, stage } from '../../scripts/build-release.mjs';
import { RUNTIME, TARGETS, archiveOf, checkTarget, packageNames, sha256File, targetOf, verify } from '../../scripts/release/runtime.mjs';
import { barePath, smoke } from '../../scripts/release/smoke.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WIN = process.platform === 'win32';
const base = realpathSync(mkdtempSync(path.join(tmpdir(), 'kodebots-release-')));
// The folders that carry a whole Node.js (about 100 MB each) never outlive the run; the rest stays for
// whoever wants to look, as in the other tests, unless KB_TEST_CLEAN=1.
const heavy = [];
after(() => {
  for (const dir of process.env.KB_TEST_CLEAN === '1' ? [base] : heavy) rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
});
/** A small file in the place of Node.js, for the tests that only look at what a package holds. */
function standIn() {
  const file = path.join(base, 'stand-in-node');
  // Run by mistake, it fails at once: what a Node.js made for another kind of computer does.
  if (!existsSync(file)) writeFileSync(file, '#!/bin/sh\nexit 126\n');
  return file;
}
const built = existsSync(path.join(ROOT, 'dist', 'server', 'standalone.js'));
// On the build machines the app is built before the suite, and a missing build is a failure, not a skip.
const needBuild = process.env.KODEBOTS_RELEASE_TEST === '1';
const skipUnbuilt = !built && !needBuild ? 'the app is not built here (npm run build:app)' : false;

/** A folder shaped like the repository, with stand-ins for what the build makes: enough to check the layout of a package. */
function fakeRoot() {
  const root = path.join(base, 'root');
  if (existsSync(root)) return root;
  for (const dir of ['dist/server/hooks', 'dist/assets', 'bin', 'public']) mkdirSync(path.join(root, dir), { recursive: true });
  writeFileSync(path.join(root, 'dist', 'server', 'standalone.js'), 'export const start = () => { throw new Error("stand-in"); };\n');
  writeFileSync(path.join(root, 'dist', 'server', 'hooks', 'guard.mjs'), '// stand-in\n');
  writeFileSync(path.join(root, 'dist', 'index.html'), '<title>KodeBots</title>');
  writeFileSync(path.join(root, 'dist', 'kodebots.ico'), 'ico');
  writeFileSync(path.join(root, 'bin', 'kodebots.mjs'), readFileSync(path.join(ROOT, 'bin', 'kodebots.mjs')));
  writeFileSync(path.join(root, 'LICENSE'), readFileSync(path.join(ROOT, 'LICENSE')));
  writeFileSync(path.join(root, 'public', 'icon-512.png'), readFileSync(path.join(ROOT, 'public', 'icon-512.png')));
  return root;
}
const allFiles = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(dir, path.join(e.parentPath, e.name)).replaceAll('\\', '/'));

describe('the Node.js that goes inside', () => {
  test('every system has a SHA-256 written down, and the installers are made for systems that have one', () => {
    for (const [target, sum] of Object.entries(RUNTIME.sha256)) assert.match(sum, /^[0-9a-f]{64}$/, target);
    for (const target of TARGETS) assert.ok(Object.hasOwn(RUNTIME.sha256, target), target);
    assert.equal(new Set(Object.values(RUNTIME.sha256)).size, Object.keys(RUNTIME.sha256).length, 'no checksum was pasted twice');
    assert.match(RUNTIME.version, /^\d+\.\d+\.\d+$/);
  });

  test('it comes from nodejs.org over https, by the exact version', () => {
    for (const target of Object.keys(RUNTIME.sha256)) {
      const a = archiveOf(target);
      assert.equal(a.url, `https://nodejs.org/dist/v${RUNTIME.version}/${a.name}`);
      assert.ok(a.binary.startsWith(`${a.folder}/`) && a.license === `${a.folder}/LICENSE`);
    }
    assert.equal(archiveOf('win-x64').name, `node-v${RUNTIME.version}-win-x64.zip`);
    assert.equal(archiveOf('win-x64').binary, `node-v${RUNTIME.version}-win-x64/node.exe`);
    assert.equal(archiveOf('linux-x64').binary, `node-v${RUNTIME.version}-linux-x64/bin/node`);
    assert.equal(archiveOf('darwin-arm64').name, `node-v${RUNTIME.version}-darwin-arm64.tar.gz`);
  });

  test('a system nobody wrote a checksum for is refused by name', () => {
    assert.throws(() => checkTarget('freebsd-x64'), /No Node\.js download is registered for "freebsd-x64"/);
    assert.throws(() => archiveOf('__proto__'), /No Node\.js download/);
    assert.throws(() => archiveOf('toString'), /No Node\.js download/);
    assert.equal(targetOf('win32', 'x64'), 'win-x64');
    assert.equal(targetOf('darwin', 'arm64'), 'darwin-arm64');
    assert.equal(targetOf('linux', 'x64'), 'linux-x64');
  });

  test('a file is accepted only when its checksum is the one expected', async () => {
    const file = path.join(base, 'download.bin');
    writeFileSync(file, 'the official download');
    const sum = createHash('sha256').update('the official download').digest('hex');
    assert.equal(await sha256File(file), sum);
    assert.equal(await verify(file, sum), sum);
    writeFileSync(file, 'the official download, with one more byte');
    await assert.rejects(verify(file, sum), /does not match its checksum and was refused/);
  });

  test('something that is not a SHA-256 is never taken for the expected value', async () => {
    const file = path.join(base, 'any.bin');
    writeFileSync(file, 'x');
    for (const bad of [undefined, null, '', 'abc', await sha256File(file).then((s) => s.toUpperCase()), `${await sha256File(file)} `]) await assert.rejects(verify(file, bad), /not a SHA-256/, String(bad));
  });

  test('a download already on disk is checked again, and a changed one is refused before anything is unpacked', async (t) => {
    const cache = path.join(base, 'cache');
    mkdirSync(cache, { recursive: true });
    const target = targetOf();
    if (!Object.hasOwn(RUNTIME.sha256, target)) return t.skip(`no download is registered for ${target}`);
    // What a tampered cache looks like: the right name, other bytes. The file exists, so nothing is downloaded.
    writeFileSync(path.join(cache, archiveOf(target).name), 'not the official download');
    await assert.rejects(fetchRuntime(target, cache), /does not match its checksum and was refused/);
  });
});

describe('the names of what is published', () => {
  test('each system gets its own file names, with the version', () => {
    assert.deepEqual(packageNames('win-x64', '1.2.3'), { installer: 'KodeBots-Setup-1.2.3.exe', portable: 'KodeBots-1.2.3-windows-x64.zip' });
    assert.deepEqual(packageNames('darwin-arm64', '1.2.3'), { portable: 'KodeBots-1.2.3-macos-arm64.zip' });
    assert.deepEqual(packageNames('linux-x64', '1.2.3'), { portable: 'kodebots-1.2.3-linux-x64.tar.gz' });
  });
});

describe('what is inside a package', () => {
  const runtimeBinary = standIn();

  test('Windows: the app, its Node.js, the licenses and a file to start it', async () => {
    const { top, app } = await stage({ dir: path.join(base, 'win'), target: 'win-x64', version: '1.2.3', runtimeBinary, runtimeLicense: null, root: fakeRoot() });
    assert.equal(top, app);
    assert.equal(path.basename(top), 'KodeBots');
    const files = allFiles(top);
    for (const f of ['KodeBots.cmd', 'LICENSE', 'THIRD-PARTY.md', 'package.json', 'bin/kodebots.mjs', 'runtime/node.exe', 'dist/index.html', 'dist/kodebots.ico', 'dist/server/standalone.js', 'dist/server/hooks/guard.mjs']) assert.ok(files.includes(f), f);
    assert.deepEqual(JSON.parse(readFileSync(path.join(top, 'package.json'), 'utf8')), { name: 'kodebots', version: '1.2.3', private: true, type: 'module', license: 'MIT' });
    const cmd = readFileSync(path.join(top, 'KodeBots.cmd'), 'utf8');
    assert.ok(cmd.includes('\n"%~dp0runtime\\node.exe" "%~dp0bin\\kodebots.mjs" --from-icon %*\r\n'), 'the paths are quoted and come from where the file is, and KodeBots opens the way the icon opens it');
    // Opened from inside the zip, Windows unpacks this one file alone: it says so instead of a "not found" nobody understands.
    assert.ok(cmd.indexOf('if not exist "%~dp0runtime\\node.exe" goto :packed') < cmd.indexOf('kodebots.mjs'), 'the missing Node.js is noticed before it is called');
    assert.ok(/:packed\r\n(echo [^\r]*zip[^\r]*\r\n){3}pause/.test(cmd), 'in the three languages, and the window waits');
    assert.ok(/^[\x00-\x7f]*$/.test(cmd), 'plain letters only: cmd.exe reads this file in the code page of the computer');
    assert.ok(cmd.split('\n').every((line) => line === '' || line.endsWith('\r')), 'cmd.exe gets its own line endings');
  });

  test('macOS: an app bundle with the version in its description', async () => {
    const { top, app } = await stage({ dir: path.join(base, 'mac'), target: 'darwin-arm64', version: '1.2.3', runtimeBinary, runtimeLicense: null, root: fakeRoot() });
    assert.equal(path.basename(top), 'KodeBots.app');
    assert.equal(app, path.join(top, 'Contents', 'Resources', 'app'));
    const files = allFiles(top);
    for (const f of ['Contents/Info.plist', 'Contents/MacOS/KodeBots', 'Contents/Resources/app/bin/kodebots.mjs', 'Contents/Resources/app/runtime/node', 'Contents/Resources/app/dist/server/standalone.js', 'Contents/Resources/app/package.json', 'Contents/Resources/app/LICENSE']) assert.ok(files.includes(f), f);
    const plist = readFileSync(path.join(top, 'Contents', 'Info.plist'), 'utf8');
    assert.ok(!plist.includes('@VERSION@'));
    assert.equal(plist.match(/<string>1\.2\.3<\/string>/g)?.length, 2);
    assert.ok(plist.includes('<key>CFBundleExecutable</key><string>KodeBots</string>'));
    assert.ok(plist.includes('<key>LSUIElement</key><true/>'), 'no icon bouncing in the Dock for a program that leaves');
    assert.ok(plist.includes('<key>LSArchitecturePriority</key><array><string>arm64</string></array>'), 'a Mac with an Apple chip is not asked to install Rosetta');
    const launcher = readFileSync(path.join(top, 'Contents', 'MacOS', 'KodeBots'), 'utf8');
    assert.ok(launcher.startsWith('#!/bin/sh\n') && !launcher.includes('\r'), 'a shell script with the line endings a Mac reads');
    if (!WIN) assert.ok(statSync(path.join(top, 'Contents', 'MacOS', 'KodeBots')).mode & 0o111, 'the launcher can be run');
  });

  test('Linux: a folder with the launcher, the installer and the way to remove it', async () => {
    const { top } = await stage({ dir: path.join(base, 'linux'), target: 'linux-x64', version: '1.2.3', runtimeBinary, runtimeLicense: null, root: fakeRoot() });
    assert.equal(path.basename(top), 'kodebots');
    const files = allFiles(top);
    for (const f of ['kodebots', 'install.sh', 'uninstall.sh', 'README.txt', 'kodebots.png', 'bin/kodebots.mjs', 'runtime/node', 'dist/server/standalone.js', 'package.json', 'LICENSE', 'THIRD-PARTY.md']) assert.ok(files.includes(f), f);
    for (const f of ['kodebots', 'install.sh', 'uninstall.sh']) {
      const text = readFileSync(path.join(top, f), 'utf8');
      assert.ok(text.startsWith('#!/bin/sh\n') && !text.includes('\r'), `${f} is a shell script with Unix line endings`);
      if (!WIN) assert.ok(statSync(path.join(top, f)).mode & 0o111, `${f} can be run`);
    }
    const readme = readFileSync(path.join(top, 'README.txt'), 'utf8');
    assert.ok(readme.includes('install.sh') && !readme.includes('\r'), 'the first file a person opens says what to run');
  });

  test('nothing in a package points back at the folder it was built from', async () => {
    const { top } = await stage({ dir: path.join(base, 'clean'), target: 'linux-x64', version: '1.2.3', runtimeBinary, runtimeLicense: null, root: fakeRoot() });
    const marks = [ROOT, ROOT.replaceAll('\\', '/'), fakeRoot(), fakeRoot().replaceAll('\\', '/')].map((m) => m.toLowerCase());
    for (const f of allFiles(top)) {
      if (f.startsWith('runtime/')) continue;
      const text = readFileSync(path.join(top, f), 'latin1').toLowerCase();
      for (const mark of marks) assert.ok(!text.includes(mark), `${f} names a folder of the build machine`);
    }
  });

  test('a target nobody registered is refused before anything is written', async () => {
    const dir = path.join(base, 'unknown');
    await assert.rejects(stage({ dir, target: 'sunos-x64', version: '1.2.3', runtimeBinary, runtimeLicense: null, root: fakeRoot() }), /No Node\.js download/);
    assert.ok(!existsSync(dir));
  });

  test('without the built app there is a sentence saying what to run, not a half-made package', async () => {
    const empty = path.join(base, 'empty-root');
    mkdirSync(empty, { recursive: true });
    await assert.rejects(stage({ dir: path.join(base, 'half'), target: 'linux-x64', version: '1.2.3', runtimeBinary, runtimeLicense: null, root: empty }), /npm run build:app/);
  });
});

describe('the installer of each system, as a text', () => {
  test('Windows: for this user only, no administrator, and it never touches the data folder', () => {
    const iss = readFileSync(path.join(ROOT, 'installer', 'windows', 'kodebots.iss'), 'utf8');
    assert.equal(iss.charCodeAt(0), 0xfeff, 'the byte order mark that makes Inno Setup read the accents as UTF-8');
    assert.match(iss, /^PrivilegesRequired=lowest$/m);
    assert.match(iss, /^DefaultDirName=\{localappdata\}\\Programs\\KodeBots$/m);
    assert.ok(!/PrivilegesRequiredOverridesAllowed/.test(iss), 'no way to ask for administrator');
    // The data folder is named in comments and in the messages to the owner. The one thing the installer does there
    // is to remove the connection files a KodeBots it had to close left behind, which hold credentials in clear.
    const acts = iss.split('\n').filter((line) => !/^(;|\/\/|[a-z]{2}\.\w+=)/.test(line.replace(/^\uFEFF/, '').trim()) && /\.kodebots|userprofile|\{%/i.test(line));
    assert.deepEqual(acts.map((l) => l.trim()), ["Dir := ExpandConstant('{%USERPROFILE}\\.kodebots\\run\\');"]);
    const clear = iss.slice(iss.indexOf('procedure ClearRunFiles;'), iss.indexOf('// "/SHORTCUTS=no"'));
    assert.ok(clear.includes("FindFirst(Dir + '*.mcp.json', Found)") && clear.includes("DeleteFile(Dir + Found.Name)"), 'only files of that one kind, in that one folder');
    assert.equal(iss.split('DeleteFile(').length - 1, 1, 'and nothing else is ever deleted by the code');
    assert.ok(!/DelTree|RemoveDir|RenameFile/.test(iss));
    assert.equal(iss.split('ClearRunFiles').length - 1, 2, 'run once, after closing a KodeBots that was open');
    // A folder given on the command line that holds something else is refused, and nothing in it is removed.
    assert.ok(iss.includes('if HoldsOtherThings then'), 'checked before anything is installed');
    for (const line of iss.split('\n').filter((l) => l.startsWith('Type:'))) assert.ok(line.trim().endsWith('; Check: IsKodeBots'), line);
    for (const section of ['[InstallDelete]', '[UninstallDelete]']) {
      const at = iss.indexOf(section);
      if (at < 0) continue;
      const body = iss.slice(at, iss.indexOf('\n[', at + 1));
      for (const line of body.split('\n').filter((l) => l.startsWith('Type:'))) assert.match(line, /Name: "\{app\}\\(dist|bin|runtime)"; Check: IsKodeBots$/, `only the app's own folders are removed: ${line}`);
    }
    for (const lang of ['en', 'es', 'pt']) for (const key of ['OpenNow', 'DataStays', 'IsOpen', 'StillOpen', 'OtherThings']) assert.ok(iss.includes(`\n${lang}.${key}=`), `${lang}.${key}`);
    // Every shortcut and the "open now" step start the Node.js inside the installation, with the launcher quoted.
    const starts = iss.split('\n').filter((l) => l.includes('Filename:'));
    assert.equal(starts.length, 3);
    for (const line of starts) assert.ok(line.includes('Filename: "{app}\\runtime\\node.exe"; Parameters: """{app}\\bin\\kodebots.mjs"" --from-icon"; WorkingDir: "{app}"'), line);
    assert.match(iss, /^#if Ver < EncodeVer\(6,3,0\)$/m, 'an older Inno Setup is told so by name');
  });

  test('macOS and Linux: the launchers start the Node.js that is beside them, wherever the folder is', () => {
    const mac = readFileSync(path.join(ROOT, 'installer', 'macos', 'launcher.sh'), 'utf8');
    assert.ok(mac.includes('exec "$app/runtime/node" "$app/bin/kodebots.mjs" --from-icon "$@"'));
    assert.ok(mac.indexOf('uname -m') < mac.indexOf('exec ') && mac.includes('display alert'), 'on a Mac it was not made for, it says so in a window');
    const linux = readFileSync(path.join(ROOT, 'installer', 'linux', 'kodebots'), 'utf8');
    assert.ok(linux.includes('exec "$here/runtime/node" "$here/bin/kodebots.mjs" "$@"'));
    for (const text of [mac, linux]) assert.ok(!/\bnode\s+["$]/.test(text.replaceAll('/runtime/node', '')), 'never the `node` of the search path');
  });
});

describe('the Linux installer, run for real', { skip: WIN ? 'runs on Linux and macOS, where sh is the system shell' : false }, () => {
  const home = path.join(base, 'dona maria');
  const env = { PATH: barePath(), HOME: home, LANG: 'pt_BR.UTF-8' };
  const dest = path.join(home, '.local', 'share', 'kodebots-app');
  const desktop = path.join(home, '.local', 'share', 'applications', 'kodebots.desktop');
  const command = path.join(home, '.local', 'bin', 'kodebots');
  let top;
  const sh = (script, extra = {}, cwd = top) => spawnSync('/bin/sh', [script], { env: { ...env, ...extra }, cwd, encoding: 'utf8' });

  test('it installs for this user, in a home folder with a space, and says so in the owner\'s language', async () => {
    heavy.push(path.join(base, 'pkg with space'), home, path.join(base, 'second copy'), path.join(base, 'real home'));
    ({ top } = await stage({ dir: path.join(base, 'pkg with space'), target: 'linux-x64', version: '1.2.3', runtimeBinary: process.execPath, runtimeLicense: null, root: fakeRoot() }));
    mkdirSync(path.join(home, '.kodebots'), { recursive: true });
    writeFileSync(path.join(home, '.kodebots', 'settings.json'), '{"locale":"pt"}');
    const r = sh(path.join(top, 'install.sh'));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /O KodeBots está instalado/);
    assert.ok(!r.stdout.includes('feche e abra de novo'), 'a first installation does not talk about a new version');
    for (const f of ['kodebots', 'runtime/node', 'bin/kodebots.mjs', 'dist/server/standalone.js', '.kodebots-app', 'uninstall.sh']) assert.ok(existsSync(path.join(dest, f)), f);
    assert.ok(statSync(path.join(dest, 'runtime', 'node')).mode & 0o111);
  });

  test('the menu entry and the command point at the installed copy, quoted', () => {
    const entry = readFileSync(desktop, 'utf8');
    assert.ok(entry.includes(`Exec="${dest}/kodebots" --from-icon\n`));
    assert.ok(entry.includes(`Icon=${dest}/kodebots.png\n`));
    assert.ok(entry.includes('Terminal=false\n'), 'no terminal window: KodeBots opens in the background and is closed on its own screen');
    assert.equal(readFileSync(command, 'utf8'), `#!/bin/sh\nexec "${dest}/kodebots" "$@"\n`);
  });

  test('the command starts KodeBots with the Node.js that came with it, from any folder', () => {
    const r = spawnSync(command, ['--help'], { env, cwd: tmpdir(), encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /kodebots \[--port 5179\]/);
  });

  test('installing again replaces the app and tells the owner to open it again', () => {
    writeFileSync(path.join(dest, 'dist', 'old-version-file.js'), 'left by an older version');
    const r = sh(path.join(top, 'install.sh'));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /feche e abra de novo/);
    assert.ok(!existsSync(path.join(dest, 'dist', 'old-version-file.js')), 'files of the older version are gone');
    assert.ok(existsSync(path.join(dest, 'runtime', 'node')));
    assert.deepEqual(readdirSync(path.dirname(dest)).filter((n) => n.startsWith('kodebots-app')), ['kodebots-app'], 'no half-made copy is left beside it');
  });

  test('a folder that holds something else is never replaced', () => {
    const other = path.join(base, 'my documents');
    mkdirSync(other, { recursive: true });
    writeFileSync(path.join(other, 'thesis.txt'), 'years of work');
    const r = sh(path.join(top, 'install.sh'), { KODEBOTS_INSTALL_DIR: other });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /Nada foi alterado/);
    assert.equal(readFileSync(path.join(other, 'thesis.txt'), 'utf8'), 'years of work');
    assert.deepEqual(readdirSync(other), ['thesis.txt']);
  });

  test('a folder name that would break the menu entry or the command is refused', () => {
    for (const bad of ['relative/folder', `${base}/with"quote`, `${base}/with$dollar`, `${base}/with\`tick`, `${base}/with\\slash`, `${base}/with%percent`, `${base}/with\nnewline`]) {
      const r = sh(path.join(top, 'install.sh'), { KODEBOTS_INSTALL_DIR: bad });
      assert.equal(r.status, 1, JSON.stringify(bad));
      assert.ok(!existsSync(bad), JSON.stringify(bad));
    }
  });

  test('a folder written with a slash at the end is the same folder, and "/" alone is refused', () => {
    const custom = path.join(base, 'second copy');
    const r = sh(path.join(top, 'install.sh'), { KODEBOTS_INSTALL_DIR: `${custom}//` });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(existsSync(path.join(custom, '.kodebots-app')));
    assert.deepEqual(readdirSync(base).filter((n) => n.startsWith('second copy')), ['second copy'], 'nothing is made beside it');
    assert.ok(readFileSync(desktop, 'utf8').includes(`Exec="${custom}/kodebots" --from-icon\n`));
    assert.equal(sh(path.join(custom, 'uninstall.sh'), {}, custom).status, 0);
    assert.equal(sh(path.join(top, 'install.sh'), { KODEBOTS_INSTALL_DIR: '/' }).status, 1);
    assert.equal(sh(path.join(top, 'install.sh')).status, 0, 'the copy of the tests around is back');
  });

  test('a package made for another kind of computer is refused before anything is installed', async () => {
    const { top: other } = await stage({ dir: path.join(base, 'other machine'), target: 'linux-x64', version: '1.2.3', runtimeBinary: standIn(), runtimeLicense: null, root: fakeRoot() });
    const custom = path.join(base, 'never made');
    const r = sh(path.join(other, 'install.sh'), { KODEBOTS_INSTALL_DIR: custom }, other);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /não funciona neste computador/);
    assert.ok(!existsSync(custom));
  });

  test('with a home folder that is a link, removing still finds its own menu entry and command', () => {
    const real = path.join(base, 'real home');
    const link = path.join(base, 'home-link');
    mkdirSync(real, { recursive: true });
    execFileSync('ln', ['-s', real, link]);
    const linked = { HOME: link };
    assert.equal(sh(path.join(top, 'install.sh'), linked).status, 0);
    const where = path.join(real, '.local', 'share', 'kodebots-app');
    const entry = path.join(real, '.local', 'share', 'applications', 'kodebots.desktop');
    assert.ok(readFileSync(entry, 'utf8').includes(`Exec="${where}/kodebots" --from-icon\n`), 'the folder is written as the disk names it');
    assert.equal(sh(path.join(link, '.local', 'share', 'kodebots-app', 'uninstall.sh'), linked, tmpdir()).status, 0);
    for (const gone of [where, entry, path.join(real, '.local', 'bin', 'kodebots')]) assert.ok(!existsSync(gone), gone);
  });

  test('a link in the place of the app folder is not followed', () => {
    const target = path.join(base, 'linked-target');
    mkdirSync(target, { recursive: true });
    writeFileSync(path.join(target, '.kodebots-app'), '');
    writeFileSync(path.join(target, 'keep.txt'), 'keep');
    const link = path.join(base, 'link-to-target');
    execFileSync('ln', ['-s', target, link]);
    const r = sh(path.join(top, 'install.sh'), { KODEBOTS_INSTALL_DIR: link });
    assert.equal(r.status, 1);
    assert.equal(readFileSync(path.join(target, 'keep.txt'), 'utf8'), 'keep');
  });

  test('the unpacked folder refuses to "uninstall" itself', () => {
    const r = sh(path.join(top, 'uninstall.sh'));
    assert.equal(r.status, 1);
    assert.ok(existsSync(path.join(top, 'runtime', 'node')));
    assert.ok(existsSync(dest), 'and the installed copy is still there');
  });

  test('removing takes the app, the menu entry and the command, and leaves the owner\'s data', () => {
    const r = sh(path.join(dest, 'uninstall.sh'), {}, dest);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /O KodeBots foi removido/);
    for (const gone of [dest, desktop, command]) assert.ok(!existsSync(gone), gone);
    assert.equal(readFileSync(path.join(home, '.kodebots', 'settings.json'), 'utf8'), '{"locale":"pt"}');
  });

  test('a command or a menu entry that belongs to another copy is left alone', () => {
    const custom = path.join(base, 'second copy');
    assert.equal(sh(path.join(top, 'install.sh')).status, 0);
    const first = readFileSync(command, 'utf8');
    // A second copy somewhere else rewrites the command; removing the FIRST one must then leave it.
    assert.equal(sh(path.join(top, 'install.sh'), { KODEBOTS_INSTALL_DIR: custom }).status, 0);
    assert.notEqual(readFileSync(command, 'utf8'), first);
    assert.equal(sh(path.join(dest, 'uninstall.sh'), {}, dest).status, 0);
    assert.ok(!existsSync(dest));
    assert.ok(existsSync(command) && existsSync(desktop), 'they point at the second copy');
    assert.equal(sh(path.join(custom, 'uninstall.sh'), {}, custom).status, 0);
    assert.ok(!existsSync(command) && !existsSync(desktop) && !existsSync(custom));
  });
});

describe('the staged app, started for real', { skip: skipUnbuilt }, () => {
  test('with the built app, it starts away from the source, with no other Node.js to find, and the guard judges', async () => {
    assert.ok(built, 'the app must be built before this test (npm run build:app)');
    const target = targetOf();
    heavy.push(path.join(base, 'real stage'));
    const { top, app } = await stage({ dir: path.join(base, 'real stage'), target, version: '9.9.9', runtimeBinary: process.execPath, runtimeLicense: null });
    // The real screens and the real server, as built: none of it names a folder of this computer.
    const marks = [ROOT, ROOT.replaceAll('\\', '/'), ROOT.replaceAll('\\', '\\\\')].map((m) => m.toLowerCase());
    for (const f of allFiles(app)) {
      if (f.startsWith('runtime/')) continue;
      const text = readFileSync(path.join(app, f), 'latin1').toLowerCase();
      for (const mark of marks) assert.ok(!text.includes(mark), `${f} names a folder of the build machine`);
    }
    const done = await smoke(app, { anyRuntime: true });
    for (const what of ['the starter bots are there', 'a second click finds the app that is already open', 'the guard refuses a dangerous command with the bundled Node.js', 'another site cannot close the app', 'and it stops by itself, frees the port and forgets the note of where it was']) assert.ok(done.includes(what), what);
    // The file a person double-clicks, on the systems where it is a script.
    const starter = WIN ? path.join(top, 'KodeBots.cmd') : target.startsWith('darwin-') ? path.join(top, 'Contents', 'MacOS', 'KodeBots') : path.join(top, 'kodebots');
    // The launcher reads the owner's language from the data folder: here, a folder of this test.
    const env = { ...process.env, PATH: barePath(), Path: barePath(), KODEBOTS_HOME: path.join(base, 'no data here') };
    if (WIN) delete env.PATH;
    const help = WIN ? spawnSync(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', starter, '--help'], { env, cwd: tmpdir(), encoding: 'utf8' }) : spawnSync(starter, ['--help'], { env, cwd: tmpdir(), encoding: 'utf8' });
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /--no-open/);
  });
});
