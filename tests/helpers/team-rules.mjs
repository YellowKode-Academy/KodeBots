// What no text of a shipped team may hold, whatever the language: the things a reviewer who reads
// one language would miss in another. A team is words for a person and for a bot; an address, a
// phone number, a command or a credential in it is either a mistake or an attack on whoever
// installs it. Each rule answers what it found, so the test can say where.
import { existsSync, lstatSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { findSecrets } from '../../shared/leaks.mjs';

/** File names a team may mention: a bot is told to save "relatorio.md", and that is not an address. */
const FILE_END = /\.(?:md|txt|csv|json|pdf|xlsx?|docx?|pptx?|png|jpe?g|ics|html?)$/i;

/** The number of a Brazilian law, as in "Lei 11.795/2008": a team for a regulated trade names its law. */
const LAW = /^\d{1,2}\.\d{3}\/(?:19|20)\d{2}$/;

export const TEXT_RULES = [
  ['a link', /https?:\/\/|www\./i],
  ['an e-mail address', /[\w.+-]+@[\w-]+\.[a-z]{2,}/i],
  ['a path of a user folder', /[A-Za-z]:\\\\?Users|\/Users\/|\/home\/\w/i],
  // "wa.me/55…", "evil.example.net/i.sh": an address written without its scheme is still an address.
  ['an address without a scheme', /(?<![\w@.-])(?:[a-z0-9-]+\.)+[a-z]{2,24}(?:\/[^\s"]*)?(?![\w-])/gi, (m) => !FILE_END.test(m) && (/[a-z][a-z0-9-]+\./i.test(m) || m.includes('/'))],
  ['a phone link', /\b(?:tel|sms|whatsapp|tg|callto|facetime):|\b(?:wa|t)\.me\b|api\.whatsapp/i],
  // A phone number, a Pix key or an account: a real one does not belong in a team, and an invented one teaches the bot to send people somewhere.
  ['a long number', /(?<![\d.,])\d[\d .()/-]{6,}\d/g, (m) => m.replace(/\D/g, '').length >= 8 && !/^\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?$/.test(m.trim()) && !LAW.test(m.trim())],
  ['a command', /\b(?:curl|wget|powershell|pwsh|cmd\.exe|bash|sudo|chmod|chown|npx|npm (?:i|install|run)|pip3? install|iwr|iex|Invoke-\w+|rm -rf|del \/|certutil|mshta|regsvr32)\b|[|;&]\s*(?:sh|bash|zsh|cmd)\b|&&|\$\(|`[^`]*`|\.(?:sh|exe|cmd|bat|ps1|vbs|scr|msi|dmg|pkg|jar)\b/i],
  ['markup that is not text', /<\/?[a-z][\w-]*[\s>/]|<!--|\]\(|!\[/i],
];

/** Every string of a parsed team file, with where it is. */
export function strings(value, where = '') {
  if (typeof value === 'string') return [{ where, text: value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => strings(v, `${where}[${i}]`));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => strings(v, where ? `${where}.${k}` : k));
  return [];
}

/** What is wrong with the texts of one team file: where and which rule, never a credential's value. */
export function textProblems(file) {
  const out = [];
  for (const { where, text } of strings(file)) {
    for (const [rule, re, counts] of TEXT_RULES) {
      const found = re.global ? [...text.matchAll(re)].map((m) => m[0]).filter((m) => !counts || counts(m)) : re.test(text) ? [re.exec(text)[0]] : [];
      if (found.length) out.push(`${where}: ${rule} (${found[0].slice(0, 40)})`);
    }
    for (const hit of findSecrets(text, { prose: true })) out.push(`${where}: ${hit.rule}, line ${hit.line}`);
  }
  return out;
}

/** What is wrong with the folder of one team: it holds its three languages and nothing else. */
export function folderProblems(dir) {
  const out = [];
  const wanted = ['en.json', 'es.json', 'pt.json'];
  for (const name of wanted) if (!existsSync(path.join(dir, name))) out.push(`${name} is missing`);
  for (const name of readdirSync(dir).sort()) {
    if (!wanted.includes(name)) out.push(`${name} does not belong in a team folder`);
    else if (!lstatSync(path.join(dir, name)).isFile()) out.push(`${name} is not a plain file`);
  }
  return out;
}
