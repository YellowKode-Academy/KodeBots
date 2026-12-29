// Builds the game (game/) into a folder of plain files that works from any web address: every
// reference inside is relative, so the same folder is served by the KodeBots app at /game/ and
// can be copied to any web host, under any sub-path. (Not from a file on the disk: a browser does
// not run a page's program from there.) Run it alone with: npm run build:game
import { copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** `outDir` is emptied first. The default is where the app's own server looks: dist/game. */
export async function buildGame(outDir = path.join(root, 'dist', 'game')) {
  await build({
    root: path.join(root, 'game'),
    // The app's own Vite config starts the local API: the game has nothing to do with it.
    configFile: false,
    base: './',
    publicDir: false,
    logLevel: 'warn',
    // No preload helper: it carries a network call the game never needs, and the game makes none.
    build: { outDir, emptyOutDir: true, target: 'es2020', modulePreload: false },
  });
  // The typeface is under the Open Font License, which asks for its text to travel with the font.
  await copyFile(path.join(root, 'node_modules', '@fontsource-variable', 'nunito', 'LICENSE'), path.join(outDir, 'assets', 'nunito-LICENSE.txt'));
  return outDir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = await buildGame();
  console.log(`Game built in ${path.relative(root, out)}. Put the folder on any web server, under any path, and open its index.html from there (it does not run opened as a file from the disk).`);
}
