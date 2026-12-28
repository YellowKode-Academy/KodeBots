// What the ready-teams screen decides, apart from how it is drawn, so it can be tested without a
// browser: which message a chosen file gets, whether the coordinator box starts ticked, and what
// each choice is said to mean.
import { shown } from '../shared/clean';
import { t } from './i18n';

/** A team file is text: far past this, it is something else. The server refuses a little above it. */
export const MAX_TEAM_FILE = 900_000;
/** A bot file is smaller still. */
export const MAX_BOT_FILE = 400_000;

/** What the screen says when a file had text nobody could see. Empty when it had none. */
export function hiddenNote(n: number): string {
  if (!n) return '';
  return n === 1
    ? t('Este arquivo tinha texto invisível, que foi retirado: 1 caractere. O que você lê aqui é exatamente o que será guardado.')
    : t('Este arquivo tinha texto invisível, que foi retirado: {n} caracteres. O que você lê aqui é exatamente o que será guardado.', { n });
}

/**
 * The instructions of a bot file as they will be stored, and how many characters that cannot be
 * seen its texts carry. The server takes them out again when it reads the file: this is only so
 * the owner reads, before sending, the same text that will be kept.
 */
export function readable(file: { soul?: unknown; bot?: { helpers?: unknown }; proofs?: unknown }): { soul: string; hidden: number } {
  const hidden = { n: 0 };
  const soul = shown(file.soul, 60_000, hidden);
  const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 48) : []).map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}));
  for (const hp of list(file.bot?.helpers)) for (const key of ['name', 'description', 'prompt']) shown(hp[key], 6000, hidden);
  for (const p of list(file.proofs)) for (const key of ['ask', 'expect']) shown(p[key], 2000, hidden);
  return { soul, hidden: hidden.n };
}
