// Starts the real KodeBots API inside the test process, on a random port and
// with a throwaway data folder, so a test never touches the owner's ~/.kodebots.
import { createDecipheriv } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * The connections as they are stored, with the sealed credentials opened the way the app opens
 * them (the tests use a plain key file). A test reads through this to check what is kept, never
 * through the file itself, which holds no credential as plain text.
 */
export function openConnections(home) {
  const file = path.join(home, 'mcps.json');
  if (!existsSync(file)) return [];
  const keyFile = path.join(home, 'config', 'vault-key.json');
  const key = existsSync(keyFile) ? Buffer.from(JSON.parse(readFileSync(keyFile, 'utf8')).key, 'base64') : null;
  return JSON.parse(readFileSync(file, 'utf8')).map(({ sealed, secretKeys, ...m }) => {
    if ('secrets' in m) throw new Error(`mcps.json holds the credentials of "${m.id}" as plain text`);
    if (!sealed) return { ...m, secrets: {} };
    const [, iv, tag, body] = sealed.split('.');
    const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    const secrets = JSON.parse(Buffer.concat([d.update(Buffer.from(body, 'base64')), d.final()]).toString('utf8'));
    if (JSON.stringify(Object.keys(secrets)) !== JSON.stringify(secretKeys)) throw new Error('the names beside the sealed text do not match what is inside');
    return { ...m, secrets };
  });
}

export function tempHome(prefix = 'kodebots-test-') {
  return mkdtempSync(path.join(tmpdir(), prefix));
}

/**
 * The data folder is read once, when the API module loads, so one test file
 * (one process) gets one app. `env` is applied before anything is loaded.
 */
export async function startApp({ home = tempHome(), env = {} } = {}) {
  const real = path.join(homedir(), '.kodebots');
  if (path.resolve(home).toLowerCase() === real.toLowerCase()) throw new Error('tests must not run on the real data folder');
  // Safe by default, for every test file: the vault key is a plain file (no call to the system),
  // the phone page listens on this computer only (no door to the network, no firewall question),
  // nothing answers at the Ollama address (no test reaches the Ollama of this computer), and
  // nothing answers at the registry address (no test asks the internet for the newest Claude Code).
  const safe = { KODEBOTS_KEYRING: 'file', KODEBOTS_PHONE_HOST: '127.0.0.1', KODEBOTS_OLLAMA_URL: 'http://127.0.0.1:9', KODEBOTS_REGISTRY_URL: 'http://127.0.0.1:9' };
  Object.assign(process.env, safe, env, { KODEBOTS_HOME: home });

  const { createServer } = await import('vite');
  const vite = await createServer({
    root: ROOT,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const server = http.createServer(vite.middlewares);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;

  /** JSON call to the API. Returns the status and the parsed body (or the text when it is not JSON). */
  async function api(method, route, body) {
    const res = await fetch(`${url}/api/${route.replace(/^\/?(api\/)?/, '')}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: res.status, json, text, headers: res.headers };
  }

  return {
    home,
    url,
    api,
    /** Loads a TypeScript module of the project, e.g. load('/shared/build.ts'). */
    load: (file) => vite.ssrLoadModule(file),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await vite.close();
    },
  };
}
