/**
 * Starter skills: copies the business skills shipped with the app into the
 * company folder, once, in the language of the installation. A skill the
 * owner deleted never comes back, and changing the language later neither
 * duplicates nor replaces what is already there.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Locale } from '../shared/i18n';

/** What an installation had been offered when the marker was not yet a JSON list. */
const LEGACY = ['atendimento-ao-cliente', 'calendario-editorial', 'email-marketing', 'identidade-da-marca', 'post-redes-sociais', 'proposta-comercial', 'resumo-financeiro-simples'];

/** SKILL.md and its translations (SKILL.en.md, SKILL.es.md). */
const SKILL_FILE = /^SKILL(\.[a-z-]+)?\.md$/i;
const SLUG = /^[a-z0-9-]{1,64}$/;

const readText = (file: string) => fs.readFile(file, 'utf8').catch(() => '');

/** The `name` in the frontmatter of a skill file, when it can be used as a folder name. */
function skillName(text: string) {
  const head = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  const name = /^name:[ \t]*(.+)$/m.exec(head)?.[1]?.trim().replace(/^["']|["']$/g, '') ?? '';
  return SLUG.test(name) ? name : '';
}

/** Canonical ids (folder names in server/skills) this installation was already offered. */
async function readOffered(marker: string): Promise<string[]> {
  const raw = await readText(marker);
  try {
    const list: unknown = JSON.parse(raw);
    if (Array.isArray(list)) return list.filter((x): x is string => typeof x === 'string');
  } catch {
    // Not JSON: an empty or missing marker, or one written by an early version.
  }
  return raw ? [...LEGACY] : [];
}

async function installOne(src: string, to: string, id: string, locale: Locale) {
  const files = await fs.readdir(src, { withFileTypes: true });
  const has = (name: string) => files.some((e) => e.isFile() && e.name === name);
  const wanted = locale === 'pt' ? 'SKILL.md' : `SKILL.${locale}.md`;
  const pick = has(wanted) ? wanted : 'SKILL.md';
  // The same skill under the name of any language counts as installed (the marker may have been lost).
  const names = new Set([id]);
  for (const e of files) {
    if (!e.isFile() || !SKILL_FILE.test(e.name)) continue;
    const name = skillName(await readText(path.join(src, e.name)));
    if (name) names.add(name);
  }
  for (const name of names) {
    if (await fs.access(path.join(to, name, 'SKILL.md')).then(() => true, () => false)) return;
  }
  const dest = path.join(to, (has(pick) && skillName(await readText(path.join(src, pick)))) || id);
  await fs.mkdir(dest, { recursive: true });
  // COPYFILE_EXCL: a file already at the destination is never replaced.
  if (has(pick)) await fs.copyFile(path.join(src, pick), path.join(dest, 'SKILL.md'), fs.constants.COPYFILE_EXCL).catch(() => undefined);
  for (const e of files) {
    if (e.isFile() && SKILL_FILE.test(e.name)) continue;
    await fs.cp(path.join(src, e.name), path.join(dest, e.name), { recursive: true, force: false, errorOnExist: false }).catch(() => undefined);
  }
}

/**
 * Copies the starter skills not yet offered into `<home>/skills`, each in the
 * given language and under the name its SKILL file declares.
 * `<home>/skills/.instaladas` lists the canonical ids already offered.
 */
export async function installStarterSkills(home: string, locale: Locale, from = path.join(process.cwd(), 'server', 'skills')): Promise<void> {
  const to = path.join(home, 'skills');
  const marker = path.join(to, '.instaladas');
  const ids = (await fs.readdir(from, { withFileTypes: true }).catch(() => []))
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  const offered = await readOffered(marker);
  const fresh = ids.filter((id) => !offered.includes(id));
  if (!fresh.length) return;
  await fs.mkdir(to, { recursive: true });
  for (const id of fresh) await installOne(path.join(from, id), to, id, locale).catch(() => undefined);
  await fs.writeFile(marker, JSON.stringify([...offered, ...fresh]), 'utf8');
}

/**
 * Moves the starter skills still exactly as shipped to another language: the folder takes the
 * name of the new language and the text is replaced. A skill the owner edited is left alone.
 * Returns how many were moved.
 */
export async function relocalizeStarterSkills(home: string, from: Locale, to: Locale, source = path.join(process.cwd(), 'server', 'skills')): Promise<number> {
  const dir = path.join(home, 'skills');
  const file = (locale: Locale) => (locale === 'pt' ? 'SKILL.md' : `SKILL.${locale}.md`);
  let moved = 0;
  for (const e of await fs.readdir(source, { withFileTypes: true }).catch(() => [])) {
    if (!e.isDirectory()) continue;
    const oldText = await readText(path.join(source, e.name, file(from)));
    const newText = await readText(path.join(source, e.name, file(to)));
    if (!oldText || !newText) continue;
    const oldDir = path.join(dir, skillName(oldText) || e.name);
    const newDir = path.join(dir, skillName(newText) || e.name);
    const there = await fs.readdir(oldDir).catch(() => [] as string[]);
    // Only a folder holding nothing but the untouched starter text is ours to rewrite.
    const pristine = there.length > 0 && there.every((f) => SKILL_FILE.test(f)) && (await readText(path.join(oldDir, 'SKILL.md'))) === oldText;
    if (!pristine) continue;
    if (oldDir !== newDir && (await fs.access(newDir).then(() => true, () => false))) continue;
    await fs.mkdir(newDir, { recursive: true });
    await fs.writeFile(path.join(newDir, 'SKILL.md'), newText, 'utf8');
    if (oldDir !== newDir) await fs.rm(oldDir, { recursive: true, force: true });
    else for (const f of there) if (f !== 'SKILL.md') await fs.rm(path.join(oldDir, f), { force: true });
    moved++;
  }
  return moved;
}
