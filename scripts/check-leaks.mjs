// Looks for credentials in the files that git publishes. Says where and which rule, never the
// value found, so the report itself can be pasted anywhere. Run it with: npm run leaks
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** What each rule looks for. A capture group, when there is one, is the secret part. */
export const RULES = [
  ['anthropic key', /sk-ant-[A-Za-z0-9_-]{20,}/g],
  ['openai-style key', /\bsk-(?:proj-)?[A-Za-z0-9]{32,}/g],
  ['github token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g],
  ['aws access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ['slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}/g],
  ['google api key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
  ['jwt', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g],
  ['stripe live key', /\b[sr]k_live_[A-Za-z0-9]{16,}/g],
  ['npm token', /\bnpm_[A-Za-z0-9]{36}\b/g],
  ['webhook address', /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]+|https:\/\/discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+/g],
  ['address with password', /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"`]+:[^\s/:@'"`$]{3,}@/g],
  ['assigned secret', /(?:password|passwd|senha|secret|token|api[_-]?key|apikey|authorization)["']?\s*[:=]\s*["'`]([^"'`\s$]{16,})["'`]/gi],
  ['bearer literal', /Bearer\s+([A-Za-z0-9._~+/=-]{24,})/g],
  ['long random text', /(?<![A-Za-z0-9+/=_-])([A-Za-z0-9+/_-]{40,}={0,2})(?![A-Za-z0-9+/=_-])/g],
];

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

/** Shannon entropy per character: random text scores high, words and paths score low. */
const entropy = (s) => {
  const seen = {};
  for (const c of s) seen[c] = (seen[c] ?? 0) + 1;
  return -Object.values(seen).reduce((sum, n) => sum + (n / s.length) * Math.log2(n / s.length), 0);
};

/** Findings in one file: the line and the rule of each, never the value. */
export function scan(file, text) {
  // Integrity hashes of a lock file are long and random by design.
  const lock = /(^|\/)package-lock\.json$|\.lock$/.test(file);
  const found = [];
  text.split('\n').forEach((line, i) => {
    for (const [rule, re] of RULES) {
      if (lock && (rule === 'long random text' || rule === 'assigned secret')) continue;
      for (const m of line.matchAll(re)) {
        const value = m[1] ?? m[0];
        if (rule === 'long random text' && (entropy(value) < 4.3 || /^[a-z_/-]+$/i.test(value))) continue;
        // The address of a file attached on GitHub ends in an id that says where it is, and opens nothing by itself.
        if (rule === 'long random text' && /(^|\/)user-attachments\/assets\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)) continue;
        // A masked value ("••••••••", "xxxxxxxx") is a placeholder, not a credential.
        if (new Set(value).size < 4) continue;
        if (!ALLOWED.has(`${file}|${rule}`)) found.push({ file, line: i + 1, rule });
      }
    }
  });
  return found;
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
