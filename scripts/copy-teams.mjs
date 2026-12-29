// Copies the gallery of ready teams into the app: for each team folder, its three language files
// and nothing else. A script, a fourth file or a link that someone left in the folder stays out of
// what people download.
import { lstat, mkdir, readdir, copyFile, rm } from 'node:fs/promises';
import path from 'node:path';

/** The files a team folder ships. */
export const TEAM_FILES = ['pt.json', 'en.json', 'es.json'];

/** Copies `from` (the teams folder of the repository) to `to`, and answers what was copied. */
export async function copyTeams(from, to) {
  await rm(to, { recursive: true, force: true });
  await mkdir(to, { recursive: true });
  const copied = [];
  for (const entry of (await readdir(from, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    // A team is a real folder named like an id: never a link to somewhere else.
    if (!entry.isDirectory() || entry.isSymbolicLink() || !/^[a-z0-9-]{1,40}$/.test(entry.name)) continue;
    for (const name of TEAM_FILES) {
      const source = path.join(from, entry.name, name);
      const info = await lstat(source).catch(() => null);
      if (!info?.isFile()) continue;
      await mkdir(path.join(to, entry.name), { recursive: true });
      await copyFile(source, path.join(to, entry.name, name));
      copied.push(`${entry.name}/${name}`);
    }
  }
  return copied;
}
