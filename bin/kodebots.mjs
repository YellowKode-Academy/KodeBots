#!/usr/bin/env node
// Starts KodeBots as an app: the local server built by `npm run build:app`, and a window of the
// browser without address bar when Edge or Chrome is installed. Nothing here touches the Claude
// Code login: the server only calls the `claude` that is already installed and logged in.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const built = path.join(here, '..', 'dist', 'server', 'standalone.js');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

/** The language the owner chose in the app, for the few lines printed here. */
function locale() {
  try {
    const home = process.env.KODEBOTS_HOME || path.join(os.homedir(), '.kodebots');
    const saved = JSON.parse(readFileSync(path.join(home, 'settings.json'), 'utf8')).locale;
    return ['en', 'es', 'pt'].includes(saved) ? saved : 'en';
  } catch {
    return 'en';
  }
}
const TEXT = {
  en: {
    help: 'Usage: kodebots [--port 5179] [--no-open]\n  --port N    port on this computer (default 5179)\n  --no-open   start without opening a window',
    notBuilt: 'KodeBots is not built yet. In the KodeBots folder, run: npm install && npm run build:app',
    already: 'KodeBots is already open. Showing its window.',
    ready: 'KodeBots is running at {url}\nKeep this window open while you use it. Close it (or press Ctrl+C) to stop KodeBots.',
    moved: 'Port {port} is taken by another program, so KodeBots is using {used}.',
    failed: 'KodeBots could not start: {why}',
  },
  es: {
    help: 'Uso: kodebots [--port 5179] [--no-open]\n  --port N    puerto en esta computadora (por defecto 5179)\n  --no-open   inicia sin abrir una ventana',
    notBuilt: 'KodeBots todavía no está preparado. En la carpeta de KodeBots, ejecuta: npm install && npm run build:app',
    already: 'KodeBots ya está abierto. Mostrando su ventana.',
    ready: 'KodeBots está funcionando en {url}\nDeja esta ventana abierta mientras lo usas. Ciérrala (o pulsa Ctrl+C) para detener KodeBots.',
    moved: 'El puerto {port} está ocupado por otro programa, así que KodeBots usa el {used}.',
    failed: 'KodeBots no pudo iniciar: {why}',
  },
  pt: {
    help: 'Uso: kodebots [--port 5179] [--no-open]\n  --port N    porta neste computador (padrão 5179)\n  --no-open   inicia sem abrir uma janela',
    notBuilt: 'O KodeBots ainda não foi preparado. Na pasta do KodeBots, rode: npm install && npm run build:app',
    already: 'O KodeBots já está aberto. Mostrando a janela dele.',
    ready: 'O KodeBots está funcionando em {url}\nDeixe esta janela aberta enquanto usa. Feche-a (ou aperte Ctrl+C) para parar o KodeBots.',
    moved: 'A porta {port} está ocupada por outro programa, então o KodeBots está usando a {used}.',
    failed: 'O KodeBots não conseguiu iniciar: {why}',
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
  const quiet = { detached: true, stdio: 'ignore' };
  const browser = appBrowser();
  if (browser) return void spawn(browser, [`--app=${url}`, '--window-size=1280,860'], quiet).on('error', () => openDefault(url)).unref();
  openDefault(url);
}
function openDefault(url) {
  const [cmd, ...rest] = process.platform === 'win32' ? ['explorer', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url];
  spawn(cmd, rest, { detached: true, stdio: 'ignore' }).on('error', () => undefined).unref();
}

async function alive(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/state`, { signal: AbortSignal.timeout(2000) });
    return res.ok && typeof (await res.json())?.home === 'string';
  } catch {
    return false;
  }
}

if (flag('--help') || flag('-h')) {
  say(TEXT.help);
  process.exit(0);
}
if (!existsSync(built)) {
  say(TEXT.notBuilt);
  process.exit(1);
}
const port = Math.max(0, Math.min(65535, Number(value('--port') ?? process.env.KODEBOTS_PORT ?? 5179) || 5179));
if (await alive(port)) {
  say(TEXT.already);
  if (!flag('--no-open')) openWindow(`http://127.0.0.1:${port}`);
  process.exit(0);
}
try {
  const { start } = await import(pathToFileURL(built).href);
  let app;
  try {
    app = await start({ port });
  } catch (e) {
    if (e?.code !== 'EADDRINUSE') throw e;
    app = await start({ port: 0 });
    say(TEXT.moved, { port, used: app.port });
  }
  say(TEXT.ready, { url: app.url });
  if (!flag('--no-open')) openWindow(app.url);
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void app.close().finally(() => process.exit(0)));
} catch (e) {
  say(TEXT.failed, { why: e instanceof Error ? e.message : String(e) });
  process.exit(1);
}
