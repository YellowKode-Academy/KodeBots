import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { handle } from './server/api';

// Folders that other programs fill while the app is open (worktrees of helpers, the packaged app, builds).
// Watching them reloads the owner's window on every file, and a file removed in the middle of a scan
// takes the whole dev server down on Windows.
const root = fileURLToPath(new URL('.', import.meta.url));
const flat = (p: string) => (p.replace(/\\/g, '/').replace(/\/+$/, '') + '/').toLowerCase();
const notOurs = ['.claude/worktrees', 'release', 'dist'].map((d) => flat(root) + d + '/');
const outside = (p: string) => notOurs.some((d) => flat(p).startsWith(d));

export default defineConfig({
  server: { host: '127.0.0.1', port: 5179, watch: { ignored: outside } },
  plugins: [
    {
      name: 'kodebots-api',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (!req.url?.startsWith('/api/')) return next();
          handle(req, res).catch((err: unknown) => {
            if (res.headersSent) return res.end();
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'internal error' }));
          });
        });
      },
    },
  ],
});
