// The Node.js that travels inside the KodeBots installers, so the owner installs nothing else.
// It is the official download from nodejs.org, unchanged, and it is only accepted when its
// SHA-256 is the one written here: a release is built from a known file, not from "whatever
// the address answered today". To move to another version, change `version` and copy the six
// lines from https://nodejs.org/dist/v<version>/SHASUMS256.txt.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

export const RUNTIME = {
  version: '24.24.0',
  sha256: {
    'win-x64': '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc',
    'win-arm64': 'e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f',
    'darwin-arm64': 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14',
    'darwin-x64': '584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272',
    'linux-x64': 'dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937',
    'linux-arm64': 'b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8',
  },
};

/**
 * Inno Setup, the program that makes the Windows installer, for a build machine that does not
 * have it. The official download of its authors (the address and the checksum are the ones in
 * the winget package JRSoftware.InnoSetup), accepted only with this checksum.
 */
export const INNO = {
  version: '6.7.3',
  url: 'https://github.com/jrsoftware/issrc/releases/download/is-6_7_3/innosetup-6.7.3.exe',
  sha256: '9c73c3bae7ed48d44112a0f48e66742c00090bdb5bef71d9d3c056c66e97b732',
};

/** The systems an installer is made for. The others run KodeBots from the source, with their own Node. */
export const TARGETS = ['win-x64', 'darwin-arm64', 'linux-x64'];

/** "win-x64", "darwin-arm64"... for the computer this runs on. */
export function targetOf(platform = process.platform, arch = process.arch) {
  const os = platform === 'win32' ? 'win' : platform;
  return `${os}-${arch}`;
}

/** Throws unless the target is one this script knows the Node download of. */
export function checkTarget(target) {
  if (!Object.hasOwn(RUNTIME.sha256, target)) throw new Error(`No Node.js download is registered for "${target}". Known: ${Object.keys(RUNTIME.sha256).join(', ')}.`);
  return target;
}

/** What the download is called and where it is, on nodejs.org. */
export function archiveOf(target, version = RUNTIME.version) {
  checkTarget(target);
  const folder = `node-v${version}-${target}`;
  const name = `${folder}.${target.startsWith('win-') ? 'zip' : 'tar.gz'}`;
  return {
    name,
    folder,
    url: `https://nodejs.org/dist/v${version}/${name}`,
    // The two files taken out of the download: the program and its license.
    binary: target.startsWith('win-') ? `${folder}/node.exe` : `${folder}/bin/node`,
    license: `${folder}/LICENSE`,
  };
}

/** SHA-256 of a file, in hexadecimal. */
export function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(file).on('error', reject).on('data', (chunk) => hash.update(chunk)).on('end', () => resolve(hash.digest('hex')));
  });
}

/** Throws unless the file is exactly the download this release was written for. */
export async function verify(file, expected) {
  if (!/^[0-9a-f]{64}$/.test(String(expected))) throw new Error('The expected checksum is not a SHA-256.');
  const actual = await sha256File(file);
  if (actual !== expected) throw new Error(`The download does not match its checksum and was refused.\n  expected ${expected}\n  received ${actual}`);
  return actual;
}

/** The names of the files a release publishes, by target. */
export function packageNames(target, version) {
  if (target.startsWith('win-')) return { installer: `KodeBots-Setup-${version}.exe`, portable: `KodeBots-${version}-windows-${target.slice(4)}.zip` };
  if (target.startsWith('darwin-')) return { portable: `KodeBots-${version}-macos-${target.slice(7)}.zip` };
  return { portable: `kodebots-${version}-${target}.tar.gz` };
}
