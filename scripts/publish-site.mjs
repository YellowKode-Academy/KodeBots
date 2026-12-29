// Puts the built page into the gh-pages branch, which GitHub serves at
// https://yellowkode-academy.github.io/KodeBots/. It only makes a commit on this computer: sending
// it (git push origin gh-pages) is a decision of a person, like publishing a version.
//   node scripts/build-site.mjs && node scripts/publish-site.mjs [folder with new films or wallpapers]
// The films and the wallpapers live only in that branch: they stay unless the folder replaces them.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const built = path.join(root, 'site-build');
const git = (args, cwd = root) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const known = (ref) => {
  try {
    return Boolean(git(['rev-parse', '--verify', '--quiet', ref]));
  } catch {
    return false;
  }
};

if (!existsSync(path.join(built, 'index.html'))) {
  console.error('Nothing to publish: run node scripts/build-site.mjs first.');
  process.exit(1);
}
const from = git(['rev-parse', '--short', 'HEAD']);
const tree = path.join(await mkdtemp(path.join(tmpdir(), 'kodebots-site-')), 'pages');
if (known('gh-pages')) git(['worktree', 'add', tree, 'gh-pages']);
else if (known('origin/gh-pages')) git(['worktree', 'add', '-b', 'gh-pages', tree, 'origin/gh-pages']);
else git(['worktree', 'add', '--orphan', '-b', 'gh-pages', tree]);
try {
  for (const name of await readdir(tree)) if (name !== '.git' && name !== 'media') await rm(path.join(tree, name), { recursive: true });
  await cp(built, tree, { recursive: true });
  if (process.argv[2]) await cp(path.resolve(process.argv[2]), path.join(tree, 'media'), { recursive: true });
  git(['add', '-A'], tree);
  if (git(['status', '--porcelain'], tree)) {
    git(['commit', '-q', '-m', `Site built from ${from}`], tree);
    console.log('Ready in the gh-pages branch. To put it on the air: git push origin gh-pages');
  } else console.log('The published page is already this one.');
} finally {
  git(['worktree', 'remove', '--force', tree]);
}
