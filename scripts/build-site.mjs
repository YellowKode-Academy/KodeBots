// Builds the public page (site/) into site-build/: plain files with relative addresses, the game
// inside. The films and the wallpapers are not in this branch: they live beside the published
// page, in the gh-pages branch, and scripts/publish-site.mjs keeps them there. To see the whole
// page on this computer, copy that branch's media/ folder into site-build/.
// (Not into dist/: everything in there goes inside the installers.)
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import { buildGame } from './build-game.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** What the page shows of the ready teams: names, jobs and looks. The instructions stay out. */
export async function siteTeams() {
  const dir = path.join(root, 'teams');
  const ids = (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  const out = {};
  for (const lang of ['en', 'es', 'pt']) {
    out[lang] = await Promise.all(
      ids.map(async (id) => {
        const { team, bots } = JSON.parse(await readFile(path.join(dir, id, `${lang}.json`), 'utf8'));
        return {
          id,
          icon: team.icon,
          name: team.name,
          description: team.description,
          bots: bots.map(({ bot }) => ({ name: bot.name, role: bot.role, color: bot.color, shape: bot.shape, boss: bot.name === team.orchestrator })),
        };
      }),
    );
  }
  return out;
}

const teamsPlugin = {
  name: 'kodebots-site-teams',
  resolveId: (id) => (id === 'virtual:teams' ? '\0virtual:teams' : undefined),
  load: async (id) => (id === '\0virtual:teams' ? `export default ${JSON.stringify(await siteTeams())}` : undefined),
};

/** `outDir` is emptied first. */
export async function buildSite(outDir = path.join(root, 'site-build')) {
  await build({
    root: path.join(root, 'site'),
    configFile: false,
    base: './',
    publicDir: false,
    logLevel: 'warn',
    plugins: [teamsPlugin],
    build: { outDir, emptyOutDir: true, target: 'es2020', modulePreload: false },
  });
  await buildGame(path.join(outDir, 'game'));
  const media = path.join(outDir, 'media');
  await mkdir(media, { recursive: true });
  // These are already in the repository, so the page borrows them.
  for (const name of ['approval', 'notebook', 'routines']) await copyFile(path.join(root, 'docs', 'screenshots', `${name}.webp`), path.join(media, `${name}.webp`));
  await copyFile(path.join(root, 'docs', 'media', 'kodebots-demo.mp4'), path.join(media, 'demo.mp4'));
  await copyFile(path.join(root, 'docs', 'media', 'kodebots-demo-poster.jpg'), path.join(media, 'demo.jpg'));
  // GitHub Pages serves the files as they are, without looking for a Jekyll site in them.
  await writeFile(path.join(outDir, '.nojekyll'), '');
  return outDir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = await buildSite();
  console.log(`Site built in ${path.relative(root, out)}.`);
}
