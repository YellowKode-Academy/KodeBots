#!/usr/bin/env node
// Starts KodeBots as an app: the local server built by `npm run build:app`, and a window of the
// browser without address bar when Edge or Chrome is installed. Nothing here touches the Claude
// Code login: the server only calls the `claude` that is already installed and logged in.
//
// From a terminal it stays in that terminal. From an icon (`--from-icon`) there is no terminal
// to stay in: KodeBots is started in the background, this program opens its window and leaves,
// and the owner closes KodeBots on the screen (Settings → Computer).
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The name the owner sees on the window and in the list of programs, instead of the path of Node.js.
process.title = 'KodeBots';
const here = path.dirname(fileURLToPath(import.meta.url));
const built = path.join(here, '..', 'dist', 'server', 'standalone.js');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

/** The data folder, the same one the server uses. */
const home = process.env.KODEBOTS_HOME || path.join(os.homedir(), '.kodebots');
/** Where the running app says which port it answers on, out of the bots' reach. */
const portFile = path.join(home, 'config', 'app.json');
/** Held by this owner's KodeBots from before it starts until it closes, so two starts at the same moment become one. */
const lockFile = path.join(home, 'config', 'app.lock');
/** What a start in the background printed, for when it does not come up. */
const logFile = path.join(home, 'config', 'app.log');

/** The language the owner chose in the app, for the few lines printed here. */
function locale() {
  try {
    const saved = JSON.parse(readFileSync(path.join(home, 'settings.json'), 'utf8')).locale;
    return ['en', 'es', 'pt'].includes(saved) ? saved : 'en';
  } catch {
    return 'en';
  }
}
const TEXT = {
  en: {
    help: 'Usage: kodebots [--port 5179] [--no-open] [--from-icon]\n  --port N      port on this computer (default 5179)\n  --no-open     start without opening a window\n  --from-icon   start in the background and leave (what the icon does)',
    notBuilt: 'KodeBots is not built yet. In the KodeBots folder, run: npm install && npm run build:app',
    already: 'KodeBots is already open at {url}\nShowing its window.',
    ready: 'KodeBots is running at {url}\nKodeBots stays open on this computer until you close it: in the app, Settings → Computer → Close KodeBots, or by closing this window (Ctrl+C).',
    moved: 'Port {port} is taken by another program, so KodeBots is using {used}.',
    failed: 'KodeBots could not start: {why}',
    open: 'KodeBots is open at {url}\nTo close it, use Settings → Computer → Close KodeBots.',
    failedTitle: 'KodeBots could not start',
    failedHelp: 'Try to open it again. If this page comes back, install KodeBots again; your bots, notes and history are not touched. What the app said when it tried to start:',
    noAnswer: 'it did not answer after two minutes',
  },
  es: {
    help: 'Uso: kodebots [--port 5179] [--no-open] [--from-icon]\n  --port N      puerto en esta computadora (por defecto 5179)\n  --no-open     inicia sin abrir una ventana\n  --from-icon   inicia en segundo plano y termina (lo que hace el icono)',
    notBuilt: 'KodeBots todavía no está preparado. En la carpeta de KodeBots, ejecuta: npm install && npm run build:app',
    already: 'KodeBots ya está abierto en {url}\nMostrando su ventana.',
    ready: 'KodeBots está funcionando en {url}\nKodeBots sigue abierto en esta computadora hasta que lo cierres: en la app, Ajustes → Computadora → Cerrar KodeBots, o cerrando esta ventana (Ctrl+C).',
    moved: 'El puerto {port} está ocupado por otro programa, así que KodeBots usa el {used}.',
    failed: 'KodeBots no pudo iniciar: {why}',
    open: 'KodeBots está abierto en {url}\nPara cerrarlo, usa Ajustes → Computadora → Cerrar KodeBots.',
    failedTitle: 'KodeBots no pudo iniciar',
    failedHelp: 'Intenta abrirlo de nuevo. Si esta página vuelve, instala KodeBots otra vez; tus bots, notas e historial no se tocan. Lo que la aplicación dijo al intentar iniciar:',
    noAnswer: 'no respondió después de dos minutos',
  },
  pt: {
    help: 'Uso: kodebots [--port 5179] [--no-open] [--from-icon]\n  --port N      porta neste computador (padrão 5179)\n  --no-open     inicia sem abrir uma janela\n  --from-icon   inicia em segundo plano e sai (o que o ícone faz)',
    notBuilt: 'O KodeBots ainda não foi preparado. Na pasta do KodeBots, rode: npm install && npm run build:app',
    already: 'O KodeBots já está aberto em {url}\nMostrando a janela dele.',
    ready: 'O KodeBots está funcionando em {url}\nO KodeBots continua aberto neste computador até você fechar: no aplicativo, Ajustes → Computador → Fechar o KodeBots, ou fechando esta janela (Ctrl+C).',
    moved: 'A porta {port} está ocupada por outro programa, então o KodeBots está usando a {used}.',
    failed: 'O KodeBots não conseguiu iniciar: {why}',
    open: 'O KodeBots está aberto em {url}\nPara fechar, use Ajustes → Computador → Fechar o KodeBots.',
    failedTitle: 'O KodeBots não conseguiu iniciar',
    failedHelp: 'Tente abrir de novo. Se esta página voltar, instale o KodeBots outra vez; seus bots, notas e histórico não são tocados. O que o aplicativo disse ao tentar iniciar:',
    noAnswer: 'ele não respondeu depois de dois minutos',
  },
}[locale()];
const say = (text, vars = {}) => console.log(text.replace(/\{(\w+)\}/g, (all, k) => (k in vars ? String(vars[k]) : all)));

/** Edge or Chrome, by its full path, to open a window with no address bar. Null when neither is found. */
function appBrowser() {
  const places = [];
  if (process.platform === 'win32') {
    for (const root of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]) {
      if (!root) continue;
      places.push(path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    }
  } else if (process.platform === 'darwin') {
    places.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
  } else {
    places.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge');
  }
  return places.find((p) => existsSync(p)) ?? null;
}

function openWindow(url) {
  // Started in the owner's folder, not in the app's: a browser that stays open must not hold the app's folder.
  const quiet = { detached: true, stdio: 'ignore', cwd: os.homedir() };
  const browser = appBrowser();
  if (browser) return void spawn(browser, [`--app=${url}`, '--window-size=1280,860'], quiet).on('error', () => openDefault(url)).unref();
  openDefault(url);
}
function openDefault(url) {
  const [cmd, ...rest] = process.platform === 'win32' ? ['explorer', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url];
  spawn(cmd, rest, { detached: true, stdio: 'ignore', cwd: os.homedir() }).on('error', () => undefined).unref();
}

/** A folder as the disk names it, so two spellings of the same folder compare equal. */
function folder(dir) {
  let real = path.resolve(String(dir));
  try {
    real = realpathSync(real);
  } catch {
    /* not there yet: compared as written */
  }
  return process.platform === 'linux' ? real : real.toLowerCase();
}

/**
 * True when a KodeBots answers on that port AND it is this owner's: the one that keeps its data
 * in this data folder. Another person's KodeBots on the same computer is not "already open".
 */
async function mine(port) {
  if (!port) return false;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/state`, { signal: AbortSignal.timeout(2000) });
    const theirs = res.ok ? (await res.json())?.home : null;
    return typeof theirs === 'string' && folder(theirs) === folder(home);
  } catch {
    return false;
  }
}

/** The port the running app wrote down, or 0. It may be an old note: `mine` is what decides. */
function savedPort() {
  try {
    const port = Number(JSON.parse(readFileSync(portFile, 'utf8')).port);
    return Number.isInteger(port) && port > 0 && port < 65536 ? port : 0;
  } catch {
    return 0;
  }
}

/** The port of this owner's KodeBots when it is already open, or 0. */
async function openPort(wanted) {
  for (const port of new Set([savedPort(), wanted])) if (await mine(port)) return port;
  return 0;
}

/** True when a program with that number is running on this computer. */
function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // It is there, and belongs to somebody else.
    return e?.code === 'EPERM';
  }
}
const lockHolder = () => {
  try {
    return readFileSync(lockFile, 'utf8').trim();
  } catch {
    return null;
  }
};
let holding = false;
// However this program ends, its turn ends with it. Stopped by force, the note stays: `turn` sees that its holder is gone.
process.on('exit', () => {
  if (!holding) return;
  try {
    rmSync(lockFile, { force: true });
  } catch {
    /* the next start clears it */
  }
});

/**
 * Waits for the turn to start this owner's KodeBots. Returns 0 when the turn is this program's
 * (it holds the lock from here on), or the port of the KodeBots another start opened meanwhile.
 * The port is not what decides: two starts that each take "any free port" would both succeed.
 */
async function turn(wanted) {
  mkdirSync(path.dirname(lockFile), { recursive: true });
  const patience = Date.now() + 45_000;
  for (;;) {
    try {
      writeFileSync(lockFile, String(process.pid), { flag: 'wx' });
      holding = true;
      return 0;
    } catch (e) {
      if (e?.code !== 'EEXIST') throw e;
    }
    const port = await openPort(wanted);
    if (port) return port;
    const holder = lockHolder();
    // Whoever held the turn is gone without opening (stopped by force, the computer turned off), or never answers: the turn is free again.
    if (holder !== null && (!alive(Number(holder)) || Date.now() > patience)) {
      try {
        // Taken away only if it still is the note that was read, and by one program only: a rename has one winner.
        if (lockHolder() === holder) {
          renameSync(lockFile, `${lockFile}.${process.pid}`);
          rmSync(`${lockFile}.${process.pid}`, { force: true });
        }
      } catch {
        /* another start took it away first */
      }
      continue;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
}

const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Started from an icon, nobody reads a terminal: what went wrong is shown as a page. */
function showFailure(why) {
  let said = '';
  try {
    said = readFileSync(logFile, 'utf8').slice(-4000);
  } catch {
    /* nothing was written */
  }
  const page = `<!doctype html><meta charset="utf-8"><title>KodeBots</title><style>body{margin:0;font-family:system-ui,sans-serif;background:#f5efe4;color:#2a2233}main{max-width:720px;margin:10vh auto;padding:24px}h1{font-size:26px}pre{white-space:pre-wrap;background:#fffdf8;border-radius:12px;padding:16px;font-size:13px}</style><main><h1>${escapeHtml(TEXT.failedTitle)}</h1><p>${escapeHtml(TEXT.failedHelp)}</p><pre>${escapeHtml(`${why}\n${said}`.trim())}</pre></main>`;
  try {
    const file = path.join(os.tmpdir(), 'kodebots-could-not-start.html');
    writeFileSync(file, page);
    openDefault(process.platform === 'win32' ? file : pathToFileURL(file).href);
  } catch {
    /* the sentence below is all that is left */
  }
}

/**
 * Starts KodeBots in the background, waits until it answers, opens its window and leaves. The
 * background copy is this same program with `--serve`, in a session of its own, so it goes on
 * after the icon's program is gone.
 */
async function startInBackground(wanted) {
  mkdirSync(path.dirname(logFile), { recursive: true });
  const log = openSync(logFile, 'w');
  let gone = null;
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--serve', '--no-open', '--port', String(wanted)], { detached: true, stdio: ['ignore', log, log], windowsHide: true, cwd: os.homedir() });
  child.on('error', (e) => (gone = e.message)).on('exit', (code) => (gone ??= `exit ${code}`));
  child.unref();
  closeSync(log);
  // Longer than the wait for a turn that nobody gives back (see `turn`), plus the time to start.
  for (let i = 0; i < 480 && gone === null; i++) {
    const port = await openPort(wanted);
    if (port) return port;
    await new Promise((r) => setTimeout(r, 250));
  }
  // It may have found this owner's KodeBots already open and left: that is a start that worked.
  const port = await openPort(wanted);
  if (port) return port;
  throw new Error(gone ?? TEXT.noAnswer);
}

// Opened by its icon on macOS or Linux, a program gets the short search path of the desktop,
// without the folders where Claude Code and the owner's other tools are installed. The usual
// ones go at the end, so whatever the desktop already finds keeps coming first.
if (flag('--from-icon') && process.platform !== 'win32') {
  const dirs = (process.env.PATH ?? '').split(':').filter(Boolean);
  const add = (dir) => void (dir.startsWith('/') && !dirs.includes(dir) && dirs.push(dir));
  // What a terminal of the owner would have (tools installed with nvm, Homebrew, npm and the like).
  // Asked to the owner's own shell, with a limit of time: a shell that does not answer changes nothing.
  const shell = process.env.SHELL ?? '';
  if (shell.startsWith('/') && existsSync(shell)) {
    const asked = spawnSync(shell, ['-ilc', 'printf "\\n__KB_PATH__%s__KB_END__\\n" "$PATH"'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'], cwd: os.homedir() });
    const found = /__KB_PATH__([^\n]*)__KB_END__/.exec(asked.stdout ?? '')?.[1] ?? '';
    for (const dir of found.split(':')) add(dir);
  }
  for (const dir of [path.join(os.homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin']) if (!dir.includes(':') && existsSync(dir)) add(dir);
  process.env.PATH = dirs.join(':');
}

if (flag('--help') || flag('-h')) {
  say(TEXT.help);
  process.exit(0);
}
if (!existsSync(built)) {
  say(TEXT.notBuilt);
  process.exit(1);
}
// Port 0 asks the system for any free port; the app writes down the one it got.
const asked = Number(value('--port') ?? process.env.KODEBOTS_PORT ?? 5179);
const port = Number.isInteger(asked) && asked >= 0 && asked < 65536 ? asked : 5179;
const already = await openPort(port);
if (already) {
  // The address is said here too: whoever asked, a person or a program, learns where it is.
  say(TEXT.already, { url: `http://127.0.0.1:${already}` });
  if (!flag('--no-open')) openWindow(`http://127.0.0.1:${already}`);
  process.exit(0);
}
if (flag('--from-icon') && !flag('--serve')) {
  try {
    const url = `http://127.0.0.1:${await startInBackground(port)}`;
    say(TEXT.open, { url });
    if (!flag('--no-open')) openWindow(url);
    process.exit(0);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    say(TEXT.failed, { why });
    if (!flag('--no-open')) showFailure(why);
    process.exit(1);
  }
}
try {
  // One start at a time for this owner: a second click made while the first is still starting waits for it.
  const first = await turn(port);
  if (first) {
    say(TEXT.already, { url: `http://127.0.0.1:${first}` });
    if (!flag('--no-open')) openWindow(`http://127.0.0.1:${first}`);
    process.exit(0);
  }
  const { start } = await import(pathToFileURL(built).href);
  let app;
  // What the "Close KodeBots" button of the screens runs: the same as closing this window.
  const close = () => {
    rmSync(portFile, { force: true });
    void app.close().finally(() => process.exit(0));
  };
  try {
    app = await start({ port, close });
  } catch (e) {
    if (e?.code !== 'EADDRINUSE') throw e;
    // The port belongs to another program, or to the KodeBots of another person on this computer.
    app = await start({ port: 0, close });
    say(TEXT.moved, { port, used: app.port });
  }
  // Written down so the next click on the icon finds this KodeBots, whatever port it got.
  mkdirSync(path.dirname(portFile), { recursive: true });
  writeFileSync(portFile, JSON.stringify({ port: app.port, pid: process.pid }));
  say(TEXT.ready, { url: app.url });
  if (!flag('--no-open')) openWindow(app.url);
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, close);
} catch (e) {
  say(TEXT.failed, { why: e instanceof Error ? e.message : String(e) });
  process.exit(1);
}
