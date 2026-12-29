/**
 * KodeBots as an installed app: one small server that hands the built screens to the browser
 * and answers the API, with no development tools in between. It listens on this computer only.
 * Built by `npm run build:app` into dist/server/standalone.js and started by bin/kodebots.mjs.
 */
import { promises as fs } from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle, onClose } from './api';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

/** The folder with the built screens: the parent of the folder this file was built into. */
function defaultRoot() {
  try {
    return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  } catch {
    return path.resolve(process.cwd(), 'dist');
  }
}

async function serveStatic(root: string, req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    return void res.end();
  }
  let rel: string;
  try {
    rel = decodeURIComponent((req.url ?? '/').split('?')[0]);
  } catch {
    rel = '/';
  }
  const file = path.resolve(root, '.' + path.posix.normalize('/' + rel.replaceAll('\\', '/')));
  // Only the screens are handed out: never the server's own files, never anything outside the folder.
  const inside = file === root || file.startsWith(root + path.sep);
  // The first folder of the address, the way a disk that ignores case, final dots and spaces reads it.
  const first = path.relative(root, file).split(path.sep)[0].toLowerCase().replace(/[. ]+$/, '').split(':')[0];
  const own = first === 'server';
  const stat = inside && !own ? await fs.stat(file).catch(() => null) : null;
  // The game is a page of its own in its own folder (dist/game): the address of the folder opens it.
  const game = !!stat?.isDirectory() && file === path.join(root, 'game');
  const url = req.url ?? '/';
  const asked = url.split('?')[0];
  if (game && asked !== '/game/') {
    // Written any other way ("/game", "/game%2F") the page's relative addresses would point outside its folder.
    res.writeHead(302, { Location: '/game/' + (url.includes('?') ? url.slice(url.indexOf('?')) : ''), 'Cache-Control': 'no-store' });
    return void res.end();
  }
  // Any other address that is not a file is a screen of the app: the page itself decides what to show.
  const target = stat?.isFile() ? file : game ? path.join(file, 'index.html') : path.join(root, 'index.html');
  const data = await fs.readFile(target).catch(() => null);
  if (!data) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return void res.end('KodeBots: the screens were not built. Run "npm run build:app".');
  }
  const hashed = target !== path.join(root, 'index.html') && /[\\/]assets[\\/]/.test(target);
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(target).toLowerCase()] ?? 'application/octet-stream',
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : data);
}

export interface Started {
  url: string;
  port: number;
  close(): Promise<void>;
}

/**
 * Starts the app. `port` 0 takes any free port; `root` is the folder with the built screens;
 * `close` is what the "Close KodeBots" button of the screens runs (without it, the button is not offered).
 */
export function start({ port = 5179, root = defaultRoot(), close }: { port?: number; root?: string; close?: () => void } = {}): Promise<Started> {
  const base = path.resolve(root);
  if (close) onClose(close);
  const server = http.createServer((req, res) => {
    const job = req.url?.startsWith('/api/') ? handle(req, res) : serveStatic(base, req, res);
    job.catch((err: unknown) => {
      if (res.headersSent) return res.end();
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      // The owner gets a sentence, not a stack: details stay out of the answer.
      res.end(JSON.stringify({ error: err instanceof Error && !/[\\/]/.test(err.message) ? err.message : 'internal error' }));
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    // This computer only: nothing on the network can reach the app.
    server.listen(port, '127.0.0.1', () => {
      const used = (server.address() as { port: number }).port;
      resolve({ url: `http://127.0.0.1:${used}`, port: used, close: () => new Promise((done) => (server.close(() => done()), server.closeAllConnections?.())) });
    });
  });
}
