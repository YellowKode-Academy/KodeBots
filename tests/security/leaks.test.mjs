// scripts/check-leaks.mjs: the check that keeps credentials out of what git publishes. Every
// value planted here is made up and assembled while the test runs, so this file itself stays clean.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ALLOWED, scan } from '../../scripts/check-leaks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// Letters and digits, written out by code so that no long random-looking text sits in this file.
const ALPHABET = [...Array(26)].map((_, i) => String.fromCharCode(97 + i) + String.fromCharCode(65 + i)).join('') + [...Array(10).keys()].join('');
const rnd = (n, set = ALPHABET) => Array.from({ length: n }, (_, i) => set[(i * 37 + 11) % set.length]).join('');
const rules = (text, file = 'src/any.ts') => scan(file, text).map((f) => f.rule);

describe('what is found', () => {
  const PLANTED = [
    ['anthropic key', `const k = "${'sk-' + 'ant-'}${rnd(40)}";`],
    ['github token', `${'gh' + 'p_'}${rnd(36)}`],
    ['aws access key', `${'AK' + 'IA'}${rnd(16, 'ABCDEFGHIJKLMNOP234567')}`],
    ['slack token', `${'xo' + 'xb-'}${rnd(24, '0123456789')}`],
    ['private key block', `-----BEGIN ${'RSA PRIVATE'} KEY-----`],
    ['stripe live key', `${'sk_' + 'live_'}${rnd(24)}`],
    ['address with password', `postgres://admin:${rnd(12)}@db.example.com/shop`],
    ['assigned secret', `password = "${rnd(20)}"`],
    ['bearer literal', `Authorization: Bearer ${rnd(32)}`],
  ];
  for (const [rule, text] of PLANTED) {
    test(rule, () => {
      assert.ok(rules(text).includes(rule), `not found: ${rule}`);
    });
  }

  test('the line is told, the value never is', () => {
    const secret = `${'gh' + 'p_'}${rnd(36)}`;
    const found = scan('src/a.ts', `first line\nconst t = '${secret}';\n`);
    assert.deepEqual(found.map((f) => [f.file, f.line]), found.map(() => ['src/a.ts', 2]));
    assert.ok(found.length >= 1);
    assert.ok(!JSON.stringify(found).includes(secret));
  });
});

describe('what is left alone', () => {
  test('the address of a video attached on GitHub, and only that', () => {
    // One run of hex digits cut in the five groups of an id, so it is as varied as a real one.
    const hex = rnd(32, '0123456789abcdef');
    const id = [0, 8, 12, 16, 20].map((from, i, all) => hex.slice(from, all[i + 1] ?? 32)).join('-');
    assert.deepEqual(rules(`https://github.com/user-attachments/assets/${id}`, 'README.md'), []);
    // One letter off in the address and the same id is reported: the exception is what keeps it out above.
    assert.ok(rules(`https://github.com/user-attachmentz/assets/${id}`, 'README.md').includes('long random text'));
    // The same id with more behind it, or under another address, is still long random text.
    assert.ok(rules(`https://github.com/user-attachments/assets/${id}${rnd(20)}`, 'README.md').includes('long random text'));
    assert.ok(rules(`https://example.com/keys/${rnd(44)}`, 'README.md').includes('long random text'));
  });

  test('ordinary code, long names, paths and placeholders', () => {
    for (const text of [
      'const token = body.token;',
      "headers: { Authorization: 'Bearer ${token}' }",
      'password: "••••••••••••••••••••"',
      'import { something } from "../../shared/locales/server.en.ts";',
      'a_very_long_function_name_that_goes_on_and_on_for_ever',
      'https://github.com/YellowKode-Academy/KodeBots/issues',
      'const secret = process.env.KODEBOTS_SECRET;',
    ]) assert.deepEqual(rules(text), [], text);
  });

  test('the integrity hashes of a lock file', () => {
    const line = `"integrity": "sha512-${rnd(86)}=="`;
    assert.deepEqual(rules(line, 'package-lock.json'), []);
    assert.ok(rules(line, 'src/any.ts').length > 0, 'the same text elsewhere is looked at');
  });

  test('a made-up value is excused only in the file and for the rule that were named', () => {
    const [entry] = ALLOWED;
    const [file, rule] = entry.split('|');
    assert.equal(rule, 'assigned secret');
    const text = `export const SECRET = "x"; const password = "${rnd(20)}";`;
    assert.ok(!rules(text, file).includes('assigned secret'));
    assert.ok(rules(text, 'tests/other.mjs').includes('assigned secret'));
    assert.ok(rules(`${'gh' + 'p_'}${rnd(36)}`, file).includes('github token'), 'another kind of credential in that file is still found');
  });
});

describe('a text written for people', () => {
  const typed = `the ${'pass' + 'word'}=hunter2 opens it`;

  test('a typed password is looked for in the ready teams, and only there', () => {
    assert.deepEqual(rules(typed, 'teams/loja/pt.json'), ['typed password']);
    assert.deepEqual(rules(`senha: flor2024`, 'teams/loja/es.json'), ['typed password']);
    assert.deepEqual(rules(typed, 'src/any.ts'), [], 'in code this shape means nothing');
    assert.deepEqual(rules(typed, 'teams/README.md'), []);
  });

  test('a sentence about passwords is not a password', () => {
    for (const text of ['Senha: nunca peça ao cliente.', 'token: peça ao dono', 'The password is never typed here.', 'senha: ••••••••']) assert.deepEqual(rules(text, 'teams/loja/pt.json'), [], text);
  });
});

describe('this project', () => {
  test('publishes no credentials', { skip: !isRepo() && 'not a git repository here' }, () => {
    const out = execFileSync(process.execPath, ['scripts/check-leaks.mjs'], { cwd: ROOT, encoding: 'utf8' });
    assert.match(out, /^No credentials found in \d+ files\./);
  });
});

function isRepo() {
  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: ROOT, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}
