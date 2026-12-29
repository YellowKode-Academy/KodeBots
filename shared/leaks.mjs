// The rules that recognise a credential in a text. Used by the check of what git publishes
// (scripts/check-leaks.mjs) and by the app before a bot or a team leaves in a file. They say where
// and which rule, never the value found. Plain JavaScript, so a script can load it without a build.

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
 * What a person types into instructions: "senha: flor2024", "password=hunter2". Only for texts
 * written for people to read; in code this shape is everywhere and means nothing.
 */
export const PROSE_RULES = [
  ['typed password', /(?:password|passwd|senha|contrase[nñ]a|clave|token|api[ _-]?key|apikey|secret|segredo)\s*[:=]\s*["'`]?([^\s"'`,;]{4,})/gi],
];

/** Shannon entropy per character: random text scores high, words and paths score low. */
const entropy = (s) => {
  const seen = {};
  for (const c of s) seen[c] = (seen[c] ?? 0) + 1;
  return -Object.values(seen).reduce((sum, n) => sum + (n / s.length) * Math.log2(n / s.length), 0);
};

/**
 * Findings in one text: the line and the rule of each, never the value. `lock` is for lock files,
 * whose integrity hashes are long and random by design. `prose` adds the rules for texts people write.
 */
export function findSecrets(text, { lock = false, prose = false } = {}) {
  const found = [];
  const rules = prose ? [...RULES, ...PROSE_RULES] : RULES;
  String(text).split('\n').forEach((line, i) => {
    for (const [rule, re] of rules) {
      if (lock && (rule === 'long random text' || rule === 'assigned secret')) continue;
      for (const m of line.matchAll(re)) {
        const value = m[1] ?? m[0];
        if (rule === 'long random text' && (entropy(value) < 4.3 || /^[a-z_/-]+$/i.test(value))) continue;
        // The address of a file attached on GitHub ends in an id that says where it is, and opens nothing by itself.
        if (rule === 'long random text' && /(^|\/)user-attachments\/assets\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)) continue;
        // A typed password has a digit in it; "senha: nunca" is a sentence.
        if (rule === 'typed password' && !/\d/.test(value)) continue;
        // A masked value ("••••••••", "xxxxxxxx") is a placeholder, not a credential.
        if (new Set(value).size < 4) continue;
        found.push({ line: i + 1, rule });
      }
    }
  });
  return found;
}
