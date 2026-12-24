// The company notebook: plain Markdown files in the vault folder, read and written by the owner
// and by the bots. Nothing here needs another program; the files stay readable by any editor.
import fs from 'node:fs/promises';
import path from 'node:path';
import { localeTag, t } from './i18n';
import { realInside } from './safe';

export interface NoteInfo {
  /** Path inside the vault, with forward slashes. */
  path: string;
  title: string;
  folder: string;
  modified: number;
  size: number;
}

const SKIP = new Set(['Registro']);

/** Resolves a vault-relative path, refusing anything outside the vault or not Markdown. */
export function notePath(vault: string, rel: string): string | null {
  const clean = rel.replaceAll('\\', '/').replace(/^\/+/, '');
  // A colon names a hidden stream of another note (or another disk) on Windows; the other
  // characters cannot be in a file name there. Refused everywhere, so a vault works on any computer.
  if (/[<>:"|?*\u0000-\u001f]/.test(clean)) return null;
  if (!clean || !/\.md$/i.test(clean) || clean.split('/').some((p) => p === '..' || p.startsWith('.'))) return null;
  const file = path.resolve(vault, clean);
  return file.startsWith(path.resolve(vault) + path.sep) ? file : null;
}

export async function listNotes(vault: string, includeDiary = false): Promise<NoteInfo[]> {
  const out: NoteInfo[] = [];
  const walk = async (dir: string, rel: string, depth: number): Promise<void> => {
    if (depth > 5 || out.length > 2000) return;
    for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      const next = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!includeDiary && !rel && SKIP.has(e.name)) continue;
        await walk(full, next, depth + 1);
      } else if (/\.md$/i.test(e.name)) {
        const stat = await fs.stat(full).catch(() => null);
        if (stat) out.push({ path: next, title: e.name.replace(/\.md$/i, ''), folder: rel, modified: Math.round(stat.mtimeMs), size: stat.size });
      }
    }
  };
  await walk(vault, '', 0);
  return out.sort((a, b) => a.path.localeCompare(b.path, localeTag()));
}

// The same shapes the screen draws (src/md.ts): inline code first, so a link inside it is skipped, then
// [[Title]], [[Title#section]] or [[Title|label]]. A title has no "[", so an unfinished "[[" cannot
// swallow the real link after it, and every span has a length limit so a long line is read once.
const SPAN = /`[^`]{1,2000}`|\[\[([^\]\[|]{1,300})(?:\|[^\]]{1,300})?\]\]/g;

/**
 * Note links in the order they appear, each with the line that holds it. A link never crosses a
 * line, and code (inline or fenced) is skipped: there a link is an example, shown as typed.
 */
function* links(text: string): Generator<{ title: string; line: string }> {
  let fenced = false;
  for (const line of text.replace(/\r/g, '').split('\n')) {
    if (line.startsWith('```')) fenced = !fenced;
    else if (!fenced) {
      for (const m of line.matchAll(SPAN)) {
        const title = m[1]?.split('#')[0].trim();
        if (title) yield { title, line };
      }
    }
  }
}

/** Titles a note links to, written as [[Title]] or [[Title|label]]. */
export function linksOf(text: string): string[] {
  const out = new Set<string>();
  for (const link of links(text)) out.add(link.title);
  return [...out];
}

/** Cuts a text without leaving half of an emoji or a letter without its accent at the end. */
function cut(text: string, max: number) {
  if (text.length <= max) return text;
  let out = '';
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    if (out.length + segment.length > max) break;
    out += segment;
  }
  if (out) return out;
  // One character longer than the limit (a letter under a pile of accents): cut it, but not inside a pair.
  const head = text.slice(0, max);
  return /[\ud800-\udbff]$/.test(head) ? head.slice(0, -1) : head;
}

export async function readNote(vault: string, rel: string) {
  const file = notePath(vault, rel);
  // A link or junction planted in the vault must not make a file from somewhere else readable as a note.
  if (!file || !(await realInside(vault, file))) return null;
  const [text, stat] = await Promise.all([fs.readFile(file, 'utf8').catch(() => null), fs.stat(file).catch(() => null)]);
  if (text === null || !stat) return null;
  const title = path.basename(file).replace(/\.md$/i, '');
  // Notes that mention this one, so the owner sees what depends on it.
  const all = await listNotes(vault, true);
  const backlinks: { path: string; title: string; excerpt: string }[] = [];
  const needle = title.toLowerCase();
  for (const n of all) {
    if (n.path === rel.replaceAll('\\', '/') || n.size > 300_000 || backlinks.length >= 30) continue;
    const other = await fs.readFile(path.join(vault, n.path), 'utf8').catch(() => '');
    // The same scan that counts the link finds where it is: "[[Preços antigos]]" is not "[[Preços]]".
    let hit: string | undefined;
    for (const link of links(other)) {
      if (link.title.toLowerCase() !== needle) continue;
      hit = link.line;
      break;
    }
    if (hit === undefined) continue;
    // The whole line that holds the link reads better than a cut in the middle of a word.
    backlinks.push({ path: n.path, title: n.title, excerpt: cut(hit.trim(), 180) });
  }
  return { path: rel.replaceAll('\\', '/'), title, text, modified: Math.round(stat.mtimeMs), backlinks };
}

/**
 * Saves a note. `base` is the modification time the editor started from: when the file on disk is
 * newer (a bot wrote to it meanwhile), the save is refused so nobody's text is lost silently.
 */
type Saved = { error: string } | { conflict: true; modified: number } | { ok: true; modified: number };

/** One save at a time per note: two writes of the same file at once can leave a mix of both texts. */
const saving = new Map<string, Promise<unknown>>();

export function writeNote(vault: string, rel: string, text: string, base?: number, force = false): Promise<Saved> {
  const file = notePath(vault, rel);
  if (!file) return Promise.resolve({ error: t('caminho inválido') });
  const key = file.toLowerCase();
  const mine = (saving.get(key) ?? Promise.resolve()).then(() => saveNote(vault, file, text, base, force));
  const tail = mine.catch(() => undefined);
  saving.set(key, tail);
  void tail.then(() => saving.get(key) === tail && saving.delete(key));
  return mine;
}

async function saveNote(vault: string, file: string, text: string, base: number | undefined, force: boolean): Promise<Saved> {
  if (!(await realInside(vault, file))) return { error: t('caminho inválido') };
  const stat = await fs.stat(file).catch(() => null);
  if (stat && base && !force && Math.round(stat.mtimeMs) > base + 5) return { conflict: true, modified: Math.round(stat.mtimeMs) };
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text, 'utf8');
    const after = await fs.stat(file);
    return { ok: true, modified: Math.round(after.mtimeMs) };
  } catch {
    // A name the disk refuses (too long, reserved) is the owner's to fix, not a server error.
    return { error: t('Não consegui salvar a nota com esse nome. Escolha um nome mais curto e tente de novo.') };
  }
}

/** A title typed by the owner or a bot, as a file or folder name that works on any computer. */
export function cleanName(name: string) {
  const clean = name
    // Half of an emoji (a surrogate without its pair) cannot be written to disk as typed either.
    .replace(/[<>:"/\\|?*\u0000-\u001f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Windows cannot open or delete a folder whose name ends in a dot or a space, so neither stays at the end.
  let end = cut(clean, 80).length;
  while (end && (clean[end - 1] === '.' || clean[end - 1] === ' ')) end--;
  return clean.slice(0, end);
}
