// Puts a KodeBots icon where the owner starts programs: the Desktop on Windows and macOS, the
// applications menu on Linux. The icon runs bin/kodebots.mjs with the Node that ran this script.
// Tested on Windows; the macOS and Linux forms follow each system's documented format.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const launcher = path.join(root, 'bin', 'kodebots.mjs');
const node = process.execPath;
// A test (or a cautious owner) can name another folder to receive the icon.
const target = process.env.KODEBOTS_SHORTCUT_DIR || '';

if (!existsSync(path.join(root, 'dist', 'server', 'standalone.js'))) {
  console.error('KodeBots is not built yet. Run first: npm run build:app');
  process.exit(1);
}

if (process.platform === 'win32') {
  // The values travel as environment variables: nothing typed by a person ends up inside the script text.
  const script = [
    "$dir = if ($env:KB_DIR) { $env:KB_DIR } else { [Environment]::GetFolderPath('Desktop') }",
    "$file = Join-Path $dir 'KodeBots.lnk'",
    '$s = (New-Object -ComObject WScript.Shell).CreateShortcut($file)',
    '$s.TargetPath = $env:KB_NODE',
    "$s.Arguments = '\"' + $env:KB_LAUNCHER + '\"'",
    '$s.WorkingDirectory = $env:KB_ROOT',
    '$s.IconLocation = $env:KB_ICON',
    '$s.WindowStyle = 7',
    "$s.Description = 'KodeBots'",
    '$s.Save()',
    'Write-Output $file',
  ].join('; ');
  const ps = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const out = execFileSync(ps, ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    env: { ...process.env, KB_DIR: target, KB_NODE: node, KB_LAUNCHER: launcher, KB_ROOT: root, KB_ICON: path.join(root, 'public', 'kodebots.ico') },
  });
  console.log(`Shortcut created: ${out.trim()}`);
} else if (process.platform === 'darwin') {
  const file = path.join(target || path.join(os.homedir(), 'Desktop'), 'KodeBots.command');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `#!/bin/sh\nexec "${node}" "${launcher}"\n`, 'utf8');
  chmodSync(file, 0o755);
  console.log(`Shortcut created: ${file}`);
} else {
  const file = path.join(target || path.join(os.homedir(), '.local', 'share', 'applications'), 'kodebots.desktop');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `[Desktop Entry]\nType=Application\nName=KodeBots\nExec="${node}" "${launcher}"\nIcon=${path.join(root, 'public', 'icon-512.png')}\nTerminal=true\nCategories=Office;\n`, 'utf8');
  chmodSync(file, 0o755);
  console.log(`Shortcut created: ${file}`);
}
