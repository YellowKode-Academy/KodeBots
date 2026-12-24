/**
 * The credential vault. What a connection needs to log in (tokens, keys) is stored encrypted
 * with AES-256-GCM. The key lives in the config folder, where no bot reaches: on Windows it is
 * wrapped for the current user by the system itself (DPAPI), so the file is useless on another
 * account or another computer; elsewhere it is a file only the user can read.
 */
import { execFile } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export type KeyKind = 'dpapi' | 'file';
interface KeyFile {
  v: 1;
  how: KeyKind;
  key: string;
}

/** The key exists but this user, on this computer, cannot open it. */
export class KeyringLocked extends Error {}

const powershell = () => path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/**
 * Windows wraps or unwraps a few bytes for the logged-in user. The bytes travel through stdin and
 * stdout, never on the command line, where other programs could read them.
 */
function dpapi(verb: 'Protect' | 'Unprotect', data: Buffer): Promise<Buffer> {
  const script = `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadLine()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${verb}($b,$null,'CurrentUser'))`;
  return new Promise((resolve, reject) => {
    const child = execFile(powershell(), ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 30_000 }, (err, stdout) => {
      const out = String(stdout).trim();
      // The error text of the system is not passed on: it could carry what was being protected.
      if (err || !/^[A-Za-z0-9+/=]+$/.test(out)) return reject(new Error('dpapi'));
      resolve(Buffer.from(out, 'base64'));
    });
    child.stdin?.end(data.toString('base64') + '\n');
  });
}

const useDpapi = () => process.platform === 'win32' && process.env.KODEBOTS_KEYRING !== 'file';

export class Keyring {
  private key: Promise<Buffer> | null = null;
  private how: KeyKind | null = null;

  constructor(private readonly file: string) {}

  private load(): Promise<Buffer> {
    this.key ??= (async () => {
      let stored: KeyFile | null = null;
      try {
        stored = JSON.parse(await fs.readFile(this.file, 'utf8')) as KeyFile;
      } catch (e) {
        // Only a file that is not there starts a new key: a file that cannot be read is never replaced.
        if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') throw new KeyringLocked('unreadable');
      }
      if (stored) {
        if (stored.v !== 1 || typeof stored.key !== 'string') throw new KeyringLocked('shape');
        this.how = stored.how === 'dpapi' ? 'dpapi' : 'file';
        const raw = Buffer.from(stored.key, 'base64');
        const key = this.how === 'dpapi' ? await dpapi('Unprotect', raw).catch(() => null) : raw;
        if (!key || key.length !== 32) throw new KeyringLocked('key');
        return key;
      }
      const key = randomBytes(32);
      const wrapped = useDpapi() ? await dpapi('Protect', key).catch(() => null) : null;
      this.how = wrapped ? 'dpapi' : 'file';
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      // wx: two starts at the same moment must not each write a key.
      await fs.writeFile(this.file, JSON.stringify({ v: 1, how: this.how, key: (wrapped ?? key).toString('base64') } satisfies KeyFile) + '\n', { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      return key;
    })();
    // A failure is not remembered: the next call tries again (the system may have been busy).
    this.key.catch(() => (this.key = null));
    return this.key;
  }

  /** How the key is kept, once it was opened or created. */
  kind() {
    return this.how;
  }

  /** True when the vault can be opened on this computer by this user. */
  async usable() {
    return this.load().then(() => true, () => false);
  }

  /** Encrypts a set of named secrets. Throws KeyringLocked when the key cannot be opened. */
  async seal(secrets: Record<string, string>): Promise<string> {
    const key = await this.load();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const body = Buffer.concat([cipher.update(JSON.stringify(secrets), 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join('.');
  }

  /** The secrets inside a sealed text, or null when it cannot be opened (wrong key, text changed by hand). */
  async open(sealed: string): Promise<Record<string, string> | null> {
    const [v, iv, tag, body] = String(sealed).split('.');
    if (v !== 'v1' || !iv || !tag || !body) return null;
    try {
      const decipher = createDecipheriv('aes-256-gcm', await this.load(), Buffer.from(iv, 'base64'));
      decipher.setAuthTag(Buffer.from(tag, 'base64'));
      const json: unknown = JSON.parse(Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString('utf8'));
      if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
      const out: Record<string, string> = {};
      for (const [k, val] of Object.entries(json)) if (typeof val === 'string') out[k] = val;
      return out;
    } catch {
      return null;
    }
  }

  /** Forgets the key in memory, after the key file was moved away by the owner's choice. */
  forget() {
    this.key = null;
    this.how = null;
  }
}
