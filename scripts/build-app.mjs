// Builds KodeBots as an app: the screens (dist/), the local server in one file
// (dist/server/standalone.js) and, beside it, the files the server hands to other programs
// (automation scripts, starter skills, the local studio, the ready teams). After this, `node bin/kodebots.mjs`
// runs with nothing but Node.
import { cp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { copyTeams } from './copy-teams.mjs';
import { buildGame } from './build-game.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist', 'server');

await build({ root, logLevel: 'warn' });
// The game is a page of its own inside the screens: dist/game, with relative addresses only.
await buildGame();
await build({
  root,
  logLevel: 'warn',
  publicDir: false,
  build: { ssr: 'server/standalone.ts', outDir: out, emptyOutDir: true, target: 'node20', rollupOptions: { output: { entryFileNames: 'standalone.js', format: 'esm' } } },
});
for (const dir of ['hooks', 'skills', 'local']) {
  await rm(path.join(out, dir), { recursive: true, force: true });
  await cp(path.join(root, 'server', dir), path.join(out, dir), { recursive: true });
}
// The gallery of ready teams lives at the root of the repository, where people contribute to it.
// The built server looks for it beside itself, like the starter skills.
// Only the three language files of each team go in: nothing else that sits in a team folder ships.
await copyTeams(path.join(root, 'teams'), path.join(out, 'teams'));
console.log('KodeBots app built in dist/. Start it with: node bin/kodebots.mjs');
