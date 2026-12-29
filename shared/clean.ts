/**
 * Text that arrives in a file someone else wrote. The owner reads it on the screen before a bot
 * exists, so what is stored has to be exactly what was readable: characters that draw nothing are
 * taken out here, and counted, so the screen can say so. Pure code, used by the server when it
 * reads a file and by the screen that shows a file before sending it.
 */

/** How many characters that draw nothing were taken out while a file was read. */
export interface Hidden {
  n: number;
}

// Control and format characters, and the ones every program is told to draw as nothing (soft
// hyphen, zero-width space, direction marks, the tag block, the Hangul fillers).
const UNSEEN = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u;
const PICTURE = /\p{Extended_Pictographic}/u;
/** Marks that ride on an emoji: the "draw as emoji" selector and the skin tones. */
const RIDER = /[\ufe0f\u{1f3fb}-\u{1f3ff}]/u;

/**
 * The text without what cannot be seen. Line breaks and tabs stay. The joiner stays only between
 * two emoji (a family, a profession) and the emoji selector only on an emoji or a keycap; the
 * tag characters go even after a flag, because a whole sentence can be written in them.
 */
export function visible(text: string): { text: string; removed: number } {
  const chars = [...text.replace(/\r\n?|[\u2028\u2029]/g, '\n')];
  const out: string[] = [];
  let removed = 0;
  /** The last character kept that is not a rider. */
  const base = () => {
    for (let i = out.length - 1; i >= 0; i--) if (!RIDER.test(out[i])) return out[i];
    return '';
  };
  chars.forEach((c, i) => {
    if (c === '\n' || c === '\t' || !UNSEEN.test(c)) return void out.push(c);
    const next = chars[i + 1] ?? '';
    if (c === '\u200d' && PICTURE.test(base()) && PICTURE.test(next)) return void out.push(c);
    if (c === '\ufe0f' && (PICTURE.test(out[out.length - 1] ?? '') || next === '\u20e3')) return void out.push(c);
    removed++;
  });
  return { text: out.join(''), removed };
}

/** Cuts by character, never in the middle of one (an emoji is two units of a JavaScript string). */
export function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  let out = '';
  for (const c of text) {
    if (out.length + c.length > max) break;
    out += c;
  }
  return out;
}

/** A text of several lines from a file: only text is accepted, and what cannot be seen is taken out. */
export function shown(v: unknown, max: number, hidden?: Hidden): string {
  if (typeof v !== 'string') return '';
  const clean = visible(cut(v, max * 4 + 64));
  if (hidden) hidden.n += clean.removed;
  return cut(clean.text, max);
}

/**
 * A short text that is shown on one line and written to the diary: only text is accepted, what
 * cannot be seen is taken out, and line breaks become spaces, so a name cannot draw a second line
 * or hide what it says.
 */
export function oneLine(v: unknown, max: number, hidden?: Hidden): string {
  if (typeof v !== 'string') return '';
  const clean = visible(cut(v, max * 4 + 64));
  if (hidden) hidden.n += clean.removed;
  return cut(clean.text.replace(/\s+/g, ' ').trim(), max).trim();
}

/**
 * A name: one line, written with the plain form of each letter (a full-width or a ligature letter
 * becomes the ordinary one), and with at least one letter or digit, so a name is never blank.
 */
export function nameLine(v: unknown, max: number, hidden?: Hidden): string {
  if (typeof v !== 'string') return '';
  const name = oneLine(v.normalize('NFKC'), max, hidden);
  return /[\p{L}\p{N}]/u.test(name) ? name : '';
}

// Letters of other alphabets drawn like a Latin one: "Lupа" with a Cyrillic "а" reads as "Lupa".
const LOOKALIKE: Record<string, string> = {
  а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', ѕ: 's', і: 'i', ј: 'j', ԁ: 'd', ԛ: 'q', ԝ: 'w', ё: 'e', ї: 'i',
  α: 'a', β: 'b', ε: 'e', η: 'n', ι: 'i', κ: 'k', μ: 'm', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ϲ: 'c', ϳ: 'j', ζ: 'z',
};

/**
 * What two names are compared by, to know whether a name is taken: no case, no accents, no
 * character that cannot be seen, and a look-alike letter counted as the Latin one it imitates.
 */
export function foldName(name: string): string {
  const plain = visible(name.normalize('NFKC')).text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return [...plain].map((c) => LOOKALIKE[c] ?? c).join('').replace(/\s+/g, ' ').trim();
}
