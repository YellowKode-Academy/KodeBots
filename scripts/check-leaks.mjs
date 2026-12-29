// Looks for credentials in the files that git publishes. Says where and which rule, never the
// value found, so the report itself can be pasted anywhere. Run it with: npm run leaks
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { findSecrets, RULES } from '../shared/leaks.mjs';

export { RULES };

/**
 * Made-up values the tests plant on purpose, by file and rule. A new entry here is a decision:
 * the value must be fake, and the reason goes in the comment.
 */
export const ALLOWED = new Set([
  // The fake credential the API tests plant to prove it never comes back out.
  'tests/helpers/api/harness.mjs|assigned secret',
  // The fake credential of the security tests.
  'tests/security/helpers/harness.mjs|assigned secret',
  // A made-up git address with a password, to prove the log automation hides it.
  'tests/unit/hooks-backup-log.test.mjs|address with password',
]);

/** Findings in one file: the line and the rule of each, never the value. */
export function scan(file, text) {
  // Integrity hashes of a lock file are long and random by design.
  const lock = /(^|\/)package-lock\.json$|\.lock$/.test(file);
  // A ready team is text written for people: a typed password counts there too.
  const prose = /^teams\/[^/]+\/[a-z]{2}\.json$/.test(file);
  return findSecrets(text, { lock, prose })
    .filter((f) => !ALLOWED.has(`${file}|${f.rule}`))
    .map((f) => ({ file, line: f.line, rule: f.rule }));
}

function main() {
  const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  const found = [];
  let read = 0;
  for (const file of files) {
    let bytes;
    try {
      bytes = readFileSync(file);
    } catch {
      continue; // deleted in the working folder and not committed yet
    }
    if (bytes.includes(0)) continue; // an image or another binary file
    read++;
    found.push(...scan(file, bytes.toString('utf8')));
  }
  if (!found.length) return console.log(`No credentials found in ${read} files.`);
  console.error(`Possible credentials in the files git publishes (${found.length}):`);
  for (const f of found) console.error(`  ${f.file}:${f.line}  ${f.rule}`);
  console.error('Take the value out and, if it was real, replace it at the service that issued it: it may already be in the history.');
  process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
