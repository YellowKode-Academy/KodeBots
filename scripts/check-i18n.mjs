// Lists the texts wrapped in t('...') that have no English or Spanish translation yet.
// Usage: node --experimental-strip-types scripts/check-i18n.mjs [path-prefix ...]
// With path prefixes (e.g. src/pages-work.ts) only those source files are checked.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const only = process.argv.slice(2).map((p) => p.replaceAll('\\', '/'));
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'locales' || e.name === 'node_modules' ? [] : walk(full);
    return /\.(ts|mjs)$/.test(e.name) ? [full] : [];
  });

const load = async (file) => (fs.existsSync(file) ? (await import(pathToFileURL(file).href)).default : {});
const dictFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.ts')).map((f) => path.join(dir, f)) : []);
// The browser only loads src/locales and the server only loads shared/locales: a text must be
// translated on the side that shows it, or it appears in Portuguese there.
const dicts = { screen: {}, server: {} };
for (const locale of ['en', 'es']) {
  dicts.screen[locale] = {};
  for (const f of dictFiles(path.join(root, 'src', 'locales', locale))) Object.assign(dicts.screen[locale], await load(f));
  dicts.server[locale] = await load(path.join(root, 'shared', 'locales', `server.${locale}.ts`));
}
// Code in shared/ runs on both sides, so its texts are needed in both dictionaries.
const sidesOf = (rel) => (rel.startsWith('src/') || rel === 'index.html' ? ['screen'] : rel.startsWith('shared/') ? ['screen', 'server'] : ['server']);

// First argument of t( / tr(locale, : a plain string literal. The language of tr() may be a name
// (locale, settings.locale) or written as text ('en'): either way it is not the text to translate.
const CALL = /\b(t|tr)\(\s*(?:(?:[a-zA-Z_.]+|(['"`])(?:en|es|pt)\2)\s*,\s*)?('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)/g;
/** "side\ntext" -> first file that uses it. The same text used on both sides is checked on both. */
const sources = new Map();
const add = (value, rel) => {
  for (const side of sidesOf(rel)) {
    const key = `${side}\n${value}`;
    if (!sources.has(key)) sources.set(key, rel);
  }
};
const split = (key) => [key.slice(0, key.indexOf('\n')), key.slice(key.indexOf('\n') + 1)];
const bad = [];
const files = [...walk(path.join(root, 'src')), ...walk(path.join(root, 'server')), ...walk(path.join(root, 'shared'))];
for (const file of files) {
  const rel = path.relative(root, file).replaceAll('\\', '/');
  if (only.length && !only.some((p) => rel.startsWith(p))) continue;
  // The translation function itself: its comments show examples, it has no text of its own.
  if (rel === 'shared/i18n.ts') continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(CALL)) {
    const lit = m[3];
    if (lit.startsWith('`') && lit.includes('${')) {
      bad.push(`${rel}: t() with \${...} inside the text; use {slots} and pass the values: ${lit.slice(0, 70)}`);
      continue;
    }
    let value;
    try {
      value = new Function(`return ${lit}`)();
    } catch {
      continue;
    }
    // tr('en', choose()) leaves the language as the only literal: it is still not a text.
    if (m[1] === 'tr' && /^(?:en|es|pt)$/.test(value)) continue;
    add(value, rel);
  }
}
// Fixed text of index.html, translated by applyStatic().
if (!only.length || only.some((p) => 'index.html'.startsWith(p))) {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const m of html.matchAll(/<(\w+)\b([^>]*\bdata-t\b[^>]*)>([\s\S]*?)<\/\1>/g)) {
    for (const a of m[2].matchAll(/\b(?:title|placeholder|aria-label)="([^"]+)"/g)) add(a[1], 'index.html');
    for (const piece of m[3].replace(/<(\w+)[^>]*>[\s\S]*?<\/\1>/g, '\n').split('\n')) {
      const s = piece.replace(/\s+/g, ' ').trim();
      if (s && !s.startsWith('<')) add(s, 'index.html');
    }
  }
}

let failed = bad.length > 0;
for (const line of bad) console.log(line);
for (const locale of ['en', 'es']) {
  const lookup = (key) => {
    const [side, text] = split(key);
    return [side, text, dicts[side][locale][text]];
  };
  const miss = [...sources].filter(([key]) => lookup(key)[2] === undefined);
  console.log(`\n${locale}: ${sources.size - miss.length}/${sources.size} translated`);
  for (const [key, rel] of miss.slice(0, 400)) {
    const [side, text] = split(key);
    const other = dicts[side === 'screen' ? 'server' : 'screen'][locale][text] !== undefined;
    console.log(`  MISSING (${rel}): ${JSON.stringify(text).slice(0, 160)}${other ? `  [translated only in the ${side === 'screen' ? 'server' : 'screen'} dictionary]` : ''}`);
  }
  if (miss.length) failed = true;
  // A slot present in the source must survive the translation.
  for (const [key] of sources) {
    const [, s, tr] = lookup(key);
    if (tr === undefined) continue;
    for (const slot of s.match(/\{\w+\}/g) ?? []) {
      if (!tr.includes(slot)) {
        console.log(`  SLOT ${slot} lost in ${locale}: ${JSON.stringify(s).slice(0, 100)}`);
        failed = true;
      }
    }
  }
}
process.exit(failed ? 1 : 0);
