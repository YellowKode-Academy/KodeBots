// The game as it ships (scripts/build-game.mjs): one folder of plain files that works from any
// address. Built here for real, into a temporary folder, and then looked at the way a host, a
// browser and a suspicious reader would: nothing absolute, nothing from the network, nothing
// kept on the device but two values. Also the door the app has to it, and how the app serves it.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { buildGame } from '../../scripts/build-game.mjs';
import { ROOT, startApp } from '../helpers/app.mjs';

const PROJECT = 'https://github.com/YellowKode-Academy/KodeBots';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

let vite;
let dist;
let out;
let files;
let host;
let app;
const read = (rel) => readFileSync(path.join(out, rel), 'utf8');
const walk = (dir, rel = '') => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name), `${rel}${e.name}/`) : [`${rel}${e.name}`]));
const get = (url) =>
  new Promise((resolve, reject) => {
    http.get(url, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });

before(async () => {
  // The folder is laid out like the built app: the screens, the game inside them, the server beside.
  dist = mkdtempSync(path.join(tmpdir(), 'kodebots-game-'));
  out = await buildGame(path.join(dist, 'game'));
  files = walk(out).sort();
  mkdirSync(path.join(dist, 'server'));
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>KodeBots</title>THE-APP');
  writeFileSync(path.join(dist, 'server', 'standalone.js'), '// SERVER-CODE');

  // Any web host: plain files, under a path of several folders.
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const prefix = '/some/deep/folder/';
    const file = url.pathname.startsWith(prefix) ? path.join(out, url.pathname.slice(prefix.length)) : null;
    if (!file || !file.startsWith(out) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  host = { url: `http://127.0.0.1:${server.address().port}/some/deep/folder/`, close: () => new Promise((done) => server.close(done)) };

  vite = await startApp();
  const { start } = await vite.load('/server/standalone.ts');
  app = await start({ port: 0, root: dist });
});
after(async () => {
  await app?.close();
  await host?.close();
  await vite?.close();
});

/** Every address a page or a style sheet points at. */
const refsOf = (html) => [...html.matchAll(/\b(?:src|href)="([^"]*)"/g)].map((m) => m[1]);
const urlsOf = (css) => [...css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]);

describe('the folder that is built', () => {
  test('one page, one script, one style sheet, one font and the licence of the font, in a light folder', () => {
    assert.ok(files.includes('index.html'));
    const kinds = files.map((f) => path.extname(f)).sort();
    assert.deepEqual(kinds, ['.css', '.html', '.js', '.txt', '.woff2'], files.join(', '));
    const bytes = files.reduce((n, f) => n + statSync(path.join(out, f)).size, 0);
    assert.ok(bytes < 160 * 1024, `${Math.round(bytes / 1024)} KB`);
    // No picture and no sound file: the game draws and plays everything itself.
    assert.ok(!files.some((f) => /\.(png|jpe?g|gif|svg|webp|mp3|ogg|wav|m4a|json|map)$/i.test(f)));
  });

  test('the page points only at its own files, by relative address', () => {
    const refs = refsOf(read('index.html'));
    assert.ok(refs.length >= 4);
    for (const ref of refs) {
      if (ref === PROJECT || ref === 'data:,') continue;
      assert.ok(ref.startsWith('./'), `"${ref}" would break under another folder`);
      assert.ok(files.includes(ref.slice(2)), `${ref} is in the folder`);
    }
    assert.ok(!/<base\b/i.test(read('index.html')));
  });

  test('the licence of the typeface travels beside it, whole', () => {
    // The Open Font License asks for its text to go wherever the font goes.
    const font = files.find((f) => f.endsWith('.woff2'));
    const licence = files.find((f) => f.endsWith('.txt'));
    assert.equal(path.dirname(licence), path.dirname(font), 'in the same folder as the font');
    assert.match(path.basename(licence), /nunito/i, 'and its name says whose it is');
    const text = read(licence);
    assert.equal(text, readFileSync(path.join(ROOT, 'node_modules', '@fontsource-variable', 'nunito', 'LICENSE'), 'utf8'), 'the text that came with the font, untouched');
    assert.match(text, /Copyright 2014 The Nunito Project Authors/);
    assert.match(text, /SIL OPEN FONT LICENSE Version 1\.1/);
    assert.ok(text.length > 4000, 'the whole licence, not a line about it');
  });

  test('the repository names what it ships that is not its own, with the licence', () => {
    const notices = readFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), 'utf8');
    const flat = (s) => s.replace(/\s+/g, ' ').trim();
    assert.match(notices, /Nunito/);
    assert.match(notices, /@fontsource-variable\/nunito/);
    assert.match(notices, /OFL-1\.1|Open Font License/);
    assert.ok(notices.includes('dist/assets') && notices.includes('dist/game/assets'), 'where it goes: the app and the game');
    assert.ok(flat(notices).includes(flat(readFileSync(path.join(ROOT, 'node_modules', '@fontsource-variable', 'nunito', 'LICENSE'), 'utf8'))), 'with the licence text of the version installed');
    // The font is the only thing of somebody else in what the browser gets: the app and the game have no other package at run time.
    const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const shipped = Object.keys({ ...pkg.dependencies }).filter((name) => /font/i.test(name));
    assert.deepEqual(shipped, ['@fontsource-variable/nunito'], 'a new typeface needs its own entry in THIRD-PARTY-NOTICES.md');
  });

  test('opened without its script the page says why, in one line with the way out', () => {
    const html = read('index.html');
    const boot = /<p id="boot"[^>]*>([\s\S]*?)<\/p>/.exec(html);
    assert.ok(boot, 'the line is in the built page');
    assert.match(boot[1], /web address/);
    assert.ok(boot[1].includes(`href="${PROJECT}"`));
    // The line is plain page, not something the script writes; the script is a module, which a
    // browser runs only after reading the whole page (and refuses to run from a file).
    const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
    assert.equal(scripts.length, 1);
    assert.match(scripts[0], /type="module"/);
    // It waits a moment before showing, in the style sheet and not in the script, and the script takes it away.
    const css = read(files.find((f) => f.endsWith('.css')));
    assert.match(css, /#boot\{[^}]*visibility:hidden[^}]*animation:[^;}]*2s[^;}]*forwards/);
    assert.ok(read(files.find((f) => f.endsWith('.js'))).includes('boot'), 'the script knows the line');
    // And the builder does not promise what a browser will not do.
    const builder = readFileSync(path.join(ROOT, 'scripts', 'build-game.mjs'), 'utf8');
    const said = /console\.log\(`([^`]*)`\)/.exec(builder)[1];
    assert.match(said, /web server/);
    assert.match(said, /does not run opened as a file/);
  });

  test('the style sheet points only at the font beside it', () => {
    const css = files.find((f) => f.endsWith('.css'));
    const urls = urlsOf(read(css));
    assert.equal(urls.length, 1);
    assert.ok(urls[0].startsWith('./') && files.includes(`assets/${urls[0].slice(2)}`), urls[0]);
    assert.ok(!/@import/.test(read(css)));
  });

  test('the only web address anywhere in the folder is the link to the project', () => {
    for (const f of files.filter((x) => /\.(html|js|css)$/.test(x))) {
      const text = read(f);
      const found = [...text.matchAll(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'`<>)]*/gi)].map((m) => m[0]);
      for (const url of found) assert.equal(url, PROJECT, `${f}: ${url}`);
      // No address that borrows the scheme of the page either ("//host/file").
      assert.ok(!/["'(=]\/\/[a-z0-9]/i.test(text), `${f}: an address that starts with //`);
    }
    assert.ok(read(files.find((f) => f.endsWith('.js'))).includes(PROJECT));
  });

  test('the script has no way to reach the network', () => {
    const js = read(files.find((f) => f.endsWith('.js')));
    for (const word of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon', 'importScripts', 'serviceWorker', 'RTCPeerConnection', 'import(', 'new Image', 'createElement("script")', "createElement('script')", 'createElement("img")', 'createElement("iframe")', '.src=', 'window.open', 'location.href=', 'location.assign', 'postMessage']) {
      assert.ok(!js.includes(word), `"${word}" in the built game`);
    }
  });

  test('the script keeps two things on the device and nothing else', () => {
    const js = read(files.find((f) => f.endsWith('.js')));
    assert.ok(js.includes('kodebots.game.best') && js.includes('kodebots.game.mute'));
    assert.deepEqual([...new Set(js.match(/kodebots\.[a-z.]+/g))].sort(), ['kodebots.game.best', 'kodebots.game.mute']);
    for (const word of ['sessionStorage', 'indexedDB', 'document.cookie', '.cookie', 'caches.']) assert.ok(!js.includes(word), word);
    assert.equal(js.split('.setItem(').length - 1, 1, 'one place writes to the device');
  });

  test('nothing of the computer that built it is inside', () => {
    for (const f of files.filter((x) => /\.(html|js|css)$/.test(x))) {
      const text = read(f);
      assert.ok(!text.includes(ROOT) && !text.includes(ROOT.replaceAll('\\', '/')), f);
      assert.ok(!/[A-Za-z]:[\\/]+Users[\\/]|\/home\/[a-z]|\/Users\/[A-Za-z]/.test(text), f);
      assert.ok(!text.includes('sourceMappingURL'), f);
    }
  });
});

describe('on any web host, under any folder', () => {
  test('the page and everything it asks for arrive', async () => {
    const page = await get(`${host.url}index.html`);
    assert.equal(page.status, 200);
    const html = page.body.toString('utf8');
    const refs = refsOf(html).filter((r) => r.startsWith('./'));
    assert.ok(refs.length >= 2);
    for (const ref of refs) {
      const url = new URL(ref, `${host.url}index.html`).href;
      assert.ok(url.startsWith(host.url), `${ref} stays inside the folder`);
      const res = await get(url);
      assert.equal(res.status, 200, url);
      assert.ok(res.body.length > 1000, url);
      if (url.endsWith('.css')) {
        for (const inner of urlsOf(res.body.toString('utf8'))) {
          const font = await get(new URL(inner, url).href);
          assert.equal(font.status, 200, inner);
          assert.equal(font.body.subarray(0, 4).toString('latin1'), 'wOF2', 'a real font file');
        }
      }
    }
  });
});

describe('inside the KodeBots app', () => {
  test('the app’s own server hands out the game page, its script, its style and its font', async () => {
    const page = await get(`${app.url}/game/index.html?lang=pt`);
    assert.equal(page.status, 200);
    assert.equal(page.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(page.headers['x-content-type-options'], 'nosniff');
    const html = page.body.toString('utf8');
    assert.ok(html.includes('id="field"') && !html.includes('THE-APP'));
    const want = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
    for (const f of files.filter((x) => x !== 'index.html')) {
      const res = await get(`${app.url}/game/${f}`);
      assert.equal(res.status, 200, f);
      assert.equal(res.headers['content-type'], want[path.extname(f)], f);
      assert.equal(res.headers['cache-control'], 'public, max-age=31536000, immutable', `${f}: named by its content, kept by the browser`);
      assert.deepEqual(res.body, readFileSync(path.join(out, f)), f);
    }
  });

  test('the address of the folder opens the game too, with or without the final bar', async () => {
    const page = await get(`${app.url}/game/?lang=es`);
    assert.equal(page.status, 200);
    assert.deepEqual(page.body, readFileSync(path.join(out, 'index.html')), 'the game page, not the Office');
    assert.equal(page.headers['cache-control'], 'no-store');
    // From "/game" the page's "./assets/…" would be the app's files: the browser is sent to "/game/".
    const bare = await get(`${app.url}/game?lang=es`);
    assert.deepEqual([bare.status, bare.headers.location, bare.body.length], [302, '/game/?lang=es', 0]);
    // And from there every file the page asks for is the game's.
    for (const ref of refsOf(page.body.toString('utf8')).filter((r) => r.startsWith('./'))) {
      const res = await get(new URL(ref, `${app.url}/game/`).href);
      assert.deepEqual([res.status, res.body.equals(readFileSync(path.join(out, ref.slice(2))))], [200, true], ref);
    }
    assert.ok((await get(`${app.url}/`)).body.toString('utf8').includes('THE-APP'), 'the Office is still the first page');
  });

  test('the game being there opens nothing else: the server’s own files stay closed', async () => {
    for (const p of ['/game/../server/standalone.js', '/game/%2e%2e/server/standalone.js', '/game/..%5cserver%5cstandalone.js', '/server/standalone.js']) {
      const res = await get(`${app.url}${p}`);
      assert.ok(!res.body.toString('utf8').includes('SERVER-CODE'), p);
    }
  });

  test('the app build puts the game inside the screens, after they are built', () => {
    const script = readFileSync(path.join(ROOT, 'scripts', 'build-app.mjs'), 'utf8');
    const screens = script.indexOf("await build({ root, logLevel: 'warn' });");
    const game = script.indexOf('await buildGame();');
    assert.ok(screens > 0 && game > screens, 'the screens build empties dist/, so the game is built after it');
    const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.equal(pkg.scripts['build:game'], 'node scripts/build-game.mjs');
    assert.ok(pkg.scripts.build.endsWith('node scripts/build-game.mjs'));
    // When this checkout has a built app, the game is in it (and so in every package made from it).
    if (existsSync(path.join(ROOT, 'dist', 'server', 'standalone.js'))) assert.ok(existsSync(path.join(ROOT, 'dist', 'game', 'index.html')), 'dist/game is missing from the built app');
  });
});

describe('the game and the app keep to themselves', () => {
  const sources = (dir) => walk(path.join(ROOT, dir)).filter((f) => /\.(ts|mjs)$/.test(f) && !f.startsWith('locales/'));

  test('the game never talks to the KodeBots API and takes only the bot drawing from the app', () => {
    const outside = new Set();
    for (const f of readdirSync(path.join(ROOT, 'game')).filter((x) => x.endsWith('.ts'))) {
      const text = readFileSync(path.join(ROOT, 'game', f), 'utf8');
      assert.ok(!/\/api\/|['"]\.\.\/server|['"]\.\.\/shared/.test(text), `${f} reaches for the app`);
      for (const m of text.matchAll(/from '(\.\.\/[^']+)'/g)) outside.add(m[1]);
    }
    assert.deepEqual([...outside], ['../src/bot']);
    // And the bot drawing brings nothing else with it: its only import is a type.
    const bot = readFileSync(path.join(ROOT, 'src', 'bot.ts'), 'utf8');
    assert.deepEqual([...bot.matchAll(/^import (type )?/gm)].map((m) => !!m[1]), [true]);
  });

  test('the app never loads the game: it only links to it', () => {
    for (const dir of ['src', 'server', 'shared']) {
      for (const f of sources(dir)) {
        const text = readFileSync(path.join(ROOT, dir, f), 'utf8');
        assert.ok(!/from\s+['"][./]*\/game\/|import\(\s*['"][./]*\/game\//.test(text), `${dir}/${f} imports the game`);
      }
    }
  });

  test('the door is one small link in the Office, outside the side menu, that opens another window', () => {
    const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const doors = [...html.matchAll(/<a\b[^>]*href="\/game\/index\.html"[^>]*>/g)].map((m) => m[0]);
    assert.equal(doors.length, 1);
    const door = doors[0];
    assert.match(door, /id="game-door"/);
    assert.match(door, /target="_blank"/);
    assert.match(door, /rel="noopener"/);
    assert.match(door, /\bdata-t\b/);
    assert.match(door, /aria-label="[^"]+"/);
    const rail = html.slice(html.indexOf('<nav class="rail">'), html.indexOf('</nav>'));
    assert.ok(!rail.includes('game'), 'the side menu is full');
    assert.equal((rail.match(/<button/g) ?? []).length, 12, 'and it has the buttons it had');
    const ask = html.slice(html.indexOf('<form id="ask"'), html.indexOf('</form>', html.indexOf('<form id="ask"')));
    assert.ok(ask.includes(door) && ask.indexOf(door) < ask.indexOf('id="demo-btn"'), 'beside "Watch demo"');
    // Nothing in the page starts the game: no frame, no script of it, no preload.
    assert.equal(html.split('/game/').length - 1, 1);
    assert.ok(!/<iframe/i.test(html));
  });

  test('the door speaks the three languages and tells the game which one the app is in', async () => {
    const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const door = /<a\b[^>]*id="game-door"[^>]*>/.exec(html)[0];
    const texts = [/title="([^"]+)"/.exec(door)[1], /aria-label="([^"]+)"/.exec(door)[1]];
    for (const locale of ['en', 'es']) {
      const dict = (await vite.load(`/src/locales/${locale}.ts`)).default;
      for (const text of texts) assert.ok(typeof dict[text] === 'string' && dict[text].length > 5 && dict[text] !== text, `${locale}: ${text}`);
    }
    const main = readFileSync(path.join(ROOT, 'src', 'main.ts'), 'utf8');
    assert.match(main, /\$<HTMLAnchorElement>\('game-door'\)\.href = '\/game\/index\.html\?lang=' \+ getLocale\(\);/);
    assert.equal(main.split('game-door').length - 1, 1, 'one line of the app knows the door');
    // The languages of the app are the languages of the game.
    const { LOCALES } = await vite.load('/shared/i18n.ts');
    const { langOf } = await vite.load('/game/texts.ts');
    for (const l of LOCALES) assert.equal(langOf(l.id), l.id);
  });
});
