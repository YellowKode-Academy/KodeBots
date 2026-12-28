// Makes sure Inno Setup is on this Windows build machine. When it is not, downloads the official
// installer, refuses it unless the checksum is the one in runtime.mjs, and installs it for the
// current user only (no administrator).
//   node scripts/release/get-inno.mjs
import { execFileSync } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { findInno } from '../build-release.mjs';
import { INNO, verify } from './runtime.mjs';

if (process.platform !== 'win32') {
  console.log('Inno Setup is only needed on Windows.');
  process.exit(0);
}
let found = findInno();
if (!found) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'kodebots-inno-'));
  try {
    const file = path.join(dir, `innosetup-${INNO.version}.exe`);
    const res = await fetch(INNO.url);
    if (!res.ok || !res.body) throw new Error(`Could not download ${INNO.url}: ${res.status}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(file));
    await verify(file, INNO.sha256);
    execFileSync(file, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CURRENTUSER'], { stdio: 'ignore' });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  found = findInno();
  if (!found) throw new Error('Inno Setup was installed but its compiler was not found.');
}
console.log(`Inno Setup: ${found}`);
