import { defineConfig } from 'vite';
import { handle } from './server/api';

export default defineConfig({
  server: { host: '127.0.0.1', port: 5179 },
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
