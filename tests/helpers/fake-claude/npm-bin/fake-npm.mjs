// Fake npm for the version-check test: no network. Records its arguments and prints a version.
import fs from 'node:fs';
import path from 'node:path';

const ctl = process.env.KB_FAKE_DIR;
if (ctl && fs.existsSync(ctl)) fs.appendFileSync(path.join(ctl, 'npm-calls.jsonl'), JSON.stringify({ argv: process.argv.slice(2) }) + '\n');
process.stdout.write((process.env.KB_FAKE_NPM_VERSION || '99.1.2') + '\n');
