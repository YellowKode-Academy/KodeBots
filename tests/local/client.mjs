// A small MCP client for the tests: starts server/local/media.mjs as a real child process
// and talks to it over stdio, one JSON-RPC message per line, the way Claude Code does.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SERVER = path.join(ROOT, 'server', 'local', 'media.mjs');

// Folders made here are thrown away when the test file ends, so runs do not pile up.
const made = [];
process.on('exit', () => {
  for (const dir of made) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // A file still held by a child that is on its way out: the OS temp cleaner gets it.
    }
  }
});

export function tempDir(prefix = 'kodebots-media-test-') {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

/**
 * Starts the server. `cwd` plays the bot's folder and `home` the KodeBots data folder; both
 * default to fresh temporary folders, so a test never touches the owner's ~/.kodebots.
 */
export function startServer({ cwd = tempDir(), home = tempDir(), env = {}, args = [] } = {}) {
  const real = path.join(homedir(), '.kodebots');
  if (path.resolve(home).toLowerCase() === real.toLowerCase()) throw new Error('tests must not run on the real data folder');
  const child = spawn(process.execPath, [SERVER, ...args], {
    cwd,
    env: { ...process.env, KODEBOTS_LOCALE: 'en', ...env, KODEBOTS_HOME: home },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let buffer = '';
  let stderr = '';
  let nextId = 1;
  const waiting = new Map();
  const lines = []; // every raw line the server wrote to stdout
  const messages = []; // every message that is not the answer to a request (notifications, id-less errors)
  const listeners = new Set();

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      lines.push(line);
      let m;
      try {
        m = JSON.parse(line);
      } catch {
        continue;
      }
      if (m.id !== undefined && waiting.has(m.id)) {
        waiting.get(m.id)(m);
        waiting.delete(m.id);
      } else {
        messages.push(m);
        for (const fn of listeners) fn(m);
      }
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => {
    stderr += d;
  });
  const exited = new Promise((resolve) => child.once('exit', (code) => resolve(code)));

  /** Sends a request and resolves with the whole response message. */
  function request(method, params, { id = nextId++, timeoutMs = 30_000 } = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(new Error(`no answer to ${method} within ${timeoutMs} ms\n${stderr.slice(-2000)}`));
      }, timeoutMs);
      waiting.set(id, (m) => {
        clearTimeout(timer);
        resolve(m);
      });
      const m = { jsonrpc: '2.0', id, method };
      if (params !== undefined) m.params = params;
      child.stdin.write(`${JSON.stringify(m)}\n`);
    });
  }

  function notify(method, params) {
    const m = { jsonrpc: '2.0', method };
    if (params !== undefined) m.params = params;
    child.stdin.write(`${JSON.stringify(m)}\n`);
  }

  /** Writes a raw line, for the tests that send broken input. */
  function raw(line) {
    child.stdin.write(`${line}\n`);
  }

  /** Resolves with the next message that is not an answer to a request and passes `test`. */
  function next(test = () => true, timeoutMs = 10_000) {
    const seen = messages.find(test);
    if (seen) return Promise.resolve(seen);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        listeners.delete(fn);
        reject(new Error(`no such message within ${timeoutMs} ms`));
      }, timeoutMs);
      const fn = (m) => {
        if (!test(m)) return;
        clearTimeout(timer);
        listeners.delete(fn);
        resolve(m);
      };
      listeners.add(fn);
    });
  }

  /** The handshake of the revisions that have one (2025-11-25 and earlier). */
  async function initialize(protocolVersion = '2025-11-25') {
    const res = await request('initialize', { protocolVersion, capabilities: {}, clientInfo: { name: 'kodebots-tests', version: '1.0.0' } });
    notify('notifications/initialized');
    return res;
  }

  /** Calls a tool and returns `{ text, isError, response }`. */
  async function call(name, args = {}, options = {}) {
    const response = await request('tools/call', { name, arguments: args, ...(options.meta ? { _meta: options.meta } : {}) }, options);
    const result = response.result;
    return { response, isError: Boolean(result?.isError), text: result?.content?.map((c) => c.text ?? '').join('\n') ?? '' };
  }

  async function close() {
    child.stdin.end();
    const code = await Promise.race([exited, new Promise((r) => setTimeout(() => r('timeout'), 8000))]);
    if (code === 'timeout') child.kill();
    return code;
  }

  return { child, cwd, home, request, notify, raw, next, initialize, call, close, exited, lines, messages, stderr: () => stderr };
}

/** The `_meta` every request carries in protocol revision 2026-07-28. */
export function modernMeta(version = '2026-07-28') {
  return {
    'io.modelcontextprotocol/protocolVersion': version,
    'io.modelcontextprotocol/clientInfo': { name: 'kodebots-tests', version: '1.0.0' },
    'io.modelcontextprotocol/clientCapabilities': {},
  };
}

// --- Small hand-made media files, so the tests need no fixture files and no extra program ---

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A PNG of one solid colour. */
export async function solidPng(width, height, [r, g, b]) {
  const { deflateSync } = await import('node:zlib');
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set([r, g, b], 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** A WAV file with a plain tone: 16 kHz, mono, 16 bits. */
export function toneWav(seconds, hz = 440) {
  const rate = 16000;
  const n = Math.round(seconds * rate);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 8000), i * 2);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8, 'latin1');
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36, 'latin1');
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** A path that certainly holds no program, to play "not installed". */
export const NOWHERE = path.join(tmpdir(), 'kodebots-no-such-program', 'nothing.exe');
