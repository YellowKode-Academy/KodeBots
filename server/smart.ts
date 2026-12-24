// Cheap, local intelligence around the bots: keyword search over the company notes (BM25),
// a known-item recall test for that search, and the rule that sends small tasks to small models.
// Nothing here calls a model.
import fs from 'node:fs/promises';
import path from 'node:path';
import { getLocale, t, type Locale } from './i18n';

export interface Chunk {
  /** File the text came from, relative to the folder that was indexed. */
  source: string;
  title: string;
  text: string;
}

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Common words of the three languages of the app carry no meaning for the search.
// The list is compared after the accents are removed, so it is kept without them.
const STOP = new Set(
  plain(
    'an are was were be as at by if from we you he she they my your our their el la los las unos unas del al y si es fue son pero ya yo tu mi su esto ese esa en con un una lo a o as os um uma uns umas de do da dos das em no na nos nas por para com sem que e ou se ao aos à às é ser foi são como mais mas não sim já the of and to in is it for on with this that eu você ele ela isso este esta esse essa meu sua seu',
  ).split(' '),
);

export function tokens(text: string): string[] {
  return plain(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    // Light stemming, so "bolos" finds "bolo", "cakes" finds "cake" and "promoções" finds "promoção".
    .map((w) => (w.length > 4 && w.endsWith('oes') ? w.slice(0, -3) + 'ao' : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));
}

/** Okapi BM25 over a small in-memory corpus. Returns the best chunks with their scores. */
export function bm25(chunks: Chunk[], query: string, k = 5, k1 = 1.4, b = 0.75): { chunk: Chunk; score: number }[] {
  const q = [...new Set(tokens(query))];
  if (!q.length || !chunks.length) return [];
  const docs = chunks.map((c) => tokens(`${c.title} ${c.title} ${c.text}`));
  const avg = docs.reduce((n, d) => n + d.length, 0) / docs.length || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const w of new Set(d)) if (q.includes(w)) df.set(w, (df.get(w) ?? 0) + 1);
  const scored = docs.map((d, i) => {
    const tf = new Map<string, number>();
    for (const w of d) if (df.has(w)) tf.set(w, (tf.get(w) ?? 0) + 1);
    let score = 0;
    for (const w of q) {
      const f = tf.get(w);
      if (!f) continue;
      const idf = Math.log(1 + (docs.length - df.get(w)! + 0.5) / (df.get(w)! + 0.5));
      score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avg));
    }
    return { chunk: chunks[i], score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, k);
}

/** Largest piece of a note the search works with, in characters. */
const PIECE = 1600;

function split(source: string, text: string): Chunk[] {
  const title = path.basename(source).replace(/\.md$/i, '');
  const out: Chunk[] = [];
  let heading = title;
  let buf: string[] = [];
  let size = 0;
  const flush = () => {
    const body = buf.join('\n').trim();
    // A one-line note ("Seg a sex, 9h às 18h") is exactly what an owner writes: any text with a word counts.
    // A single huge line is cut into pieces rather than dropped after the first one.
    if (tokens(body).length) for (let at = 0; at < body.length; at += PIECE) out.push({ source, title: heading === title ? title : `${title} — ${heading}`, text: body.slice(at, at + PIECE) });
    buf = [];
    size = 0;
  };
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const h = /^#{1,4}\s+(.*)/.exec(line);
    if (h) {
      flush();
      heading = h[1].trim();
      continue;
    }
    // A list has no blank lines: close the piece before this line would push it past the limit.
    if (size && size + line.length + buf.length >= PIECE) flush();
    buf.push(line);
    size += line.length;
    if (size > 900 && !line.trim()) flush();
  }
  flush();
  return out;
}

/** Reads the Markdown notes under each root. `skip` names folders that are never indexed. */
export async function collect(roots: { dir: string; label: string }[], skip: string[] = []): Promise<Chunk[]> {
  const chunks: Chunk[] = [];
  let files = 0;
  const walk = async (dir: string, label: string, depth: number): Promise<void> => {
    if (depth > 4 || files > 600) return;
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (e.name.startsWith('.') || skip.includes(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full, `${label}/${e.name}`, depth + 1);
      else if (/\.md$/i.test(e.name) && files++ < 600) {
        const stat = await fs.stat(full).catch(() => null);
        if (!stat || stat.size > 300_000) continue;
        const text = await fs.readFile(full, 'utf8').catch(() => '');
        chunks.push(...split(`${label}/${e.name}`, text));
      }
    }
  };
  for (const r of roots) await walk(r.dir, r.label, 0);
  return chunks;
}

/**
 * Known-item test: each note is searched by a question built from its own title and rarest words,
 * and counts as found when one of its chunks is among the first K results. It measures whether the
 * search can find a note the owner knows exists, not whether the answer is right.
 */
export function recallAtK(chunks: Chunk[], ks = [1, 3, 5]) {
  const bySource = new Map<string, Chunk[]>();
  for (const c of chunks) bySource.set(c.source, [...(bySource.get(c.source) ?? []), c]);
  const df = new Map<string, number>();
  for (const c of chunks) for (const w of new Set(tokens(c.text))) df.set(w, (df.get(w) ?? 0) + 1);
  const hits = Object.fromEntries(ks.map((k) => [k, 0])) as Record<number, number>;
  let queries = 0;
  let reciprocal = 0;
  let relevantInTop = 0;
  const kMax = Math.max(...ks);
  const misses: string[] = [];
  for (const [source, own] of [...bySource].slice(0, 200)) {
    const words = [...new Set(tokens(own.map((c) => c.text).join(' ')))].sort((x, y) => (df.get(x) ?? 0) - (df.get(y) ?? 0)).slice(0, 4);
    const query = `${own[0].title.split(' — ')[0]} ${words.join(' ')}`;
    if (tokens(query).length < 2) continue;
    queries++;
    const top = bm25(chunks, query, Math.max(...ks));
    const rank = top.findIndex((hit) => hit.chunk.source === source);
    for (const k of ks) if (rank >= 0 && rank < k) hits[k]++;
    if (rank >= 0) reciprocal += 1 / (rank + 1);
    relevantInTop += top.filter((hit) => hit.chunk.source === source).length / kMax;
    if (rank < 0 && misses.length < 5) misses.push(source);
  }
  return { queries, chunks: chunks.length, notes: bySource.size, recall: Object.fromEntries(ks.map((k) => [k, queries ? hits[k] / queries : 0])), mrr: queries ? reciprocal / queries : 0, precision: queries ? relevantInTop / queries : 0, misses };
}

// What follows "código" when it is a number and not a program, in Portuguese and Spanish.
const EVERYDAY_CODE = 'de\\s+(?:barras?|rastre|desconto|descuento|[aá]rea|verifica|confirma)|postal|promocional|pix|qr|d[oe]l?\\s+(?:pedido|produto|producto|cupom|cup[oó]n)';
// The edge of a word, accents included. For a plain \b "auditório" is the word "audit" and then a symbol.
const LETTER = '[\\p{L}\\p{N}_]';
const EDGE = `(?:(?<!${LETTER})(?=${LETTER})|(?<=${LETTER})(?!${LETTER}))`;
// Words that tell the size of a task, in Portuguese, English and Spanish.
const HEAVY = new RegExp(
  [
    // Whole words where a fragment would catch everyday ones: "description" has "script", "opposite" has "site".
    // A code that is only a number to type or read (bar code, tracking code, postal code) is not programming.
    `arquitet|refator|migra[cç]|estrat[eé]g|auditoria|\\bauditar|plano completo|planej|diagn[oó]st|seguran[cç]a|c[oó]digo(?!\\s+(?:${EVERYDAY_CODE}))|programa[cç][aã]o|programador|\\bscripts?\\b|\\bbugs?\\b|\\bsites?\\b|website|p[aá]gina|sistema|aplicativo|banco de dados|contrato|jur[ií]d|financeir`,
    'architect|refactor|migrat|strateg|\\baudit(?:s|ed|ing|ors?)?\\b|full plan|complete plan|diagnos|security|(?<!\\b(?:bar|zip|promo|discount|coupon|voucher|dress|area|postal|tracking|verification|qr|pin)\\s)\\bcod(?:e|ing)\\b|\\bprogramm(?:ing|er)|landing|system|\\bapp\\b|application|database|contract|\\blegal\\s+(?:advice|documents?|contract|review|notice|terms|issue|matter|opinion)|\\blawyer|\\blawsuit|financ',
    'arquitect|migraci|plan completo|planific|seguridad|sitio web|aplicaci[oó]n|base de datos|financier',
  ]
    .join('|')
    .split('\\b')
    .join(EDGE),
  'iu',
);
const MEDIUM = new RegExp(
  [
    // "pesquisar", "research" and "investigar" are the same request: all three are a medium task.
    'escrev|redij|post\\b|e-?mail|texto|pesquis|investig|compar|analis|relat[oó]rio|proposta|resum[ao] d|tradu|revis|calend[aá]rio|planilha|concorr',
    'writ|draft|\\btext|research|analy[sz]|report|proposal|summar|translat|review|calendar|spreadsheet|competitor',
    'escrib|redact|publicaci|correo|analiz|informe|propuesta|resum|traduc|calendario|hoja de c[aá]lculo|competidor|competencia',
  ].join('|'),
  'i',
);
// What the owner rules out ("sem pesquisar", "no code", "sin investigar") must not count as the task.
// By language: "no" is a negation in English and Spanish and a plain preposition in Portuguese.
const NEGATION: Record<Locale, string> = {
  pt: 'sem|não|nao|nem|nunca|jamais',
  // Every contraction ("doesn't", "can't", "isn't"), with the curly apostrophe phones type, or with none.
  en: "without|not|no|never|cannot|[a-z]+n['’]t|dont|doesnt|didnt|cant|wont",
  es: 'sin|no|ni|nunca|jam[aá]s|tampoco',
};
// Words that give away the language of a sentence, written without accents. Only words the other two
// languages do not use every day: "de", "que", "para", "a", "do" and "me" say nothing.
const MARKS: Record<Locale, Set<string>> = {
  pt: new Set('o os um uma com sem em na nas ao aos e ou da das nao nem voce voces meu minha isso isto esse essa faca faz fazer tambem ja muito pra tem estao pelo pela loja oi ola obrigado obrigada preciso precisa hoje amanha'.split(' ')),
  en: new Set('the to of and is it in on with without not never this that just say need please my your you can what how write make are be have at hi hello an we will about from or but if'.split(' ')),
  es: new Set('el los las y un una con sin ni en del al es lo le les su sus mi muy pero tambien hay hace hacer haz hola di ese esa esto eso tienda usted ya gracias necesito necesita hoy manana solo'.split(' ')),
};

/**
 * The language a text is written in, by counting the words only that language has. An owner with
 * English screens may write in Portuguese: what counts is the sentence. A tie goes to `fallback`.
 */
function languageOf(text: string, fallback: Locale): Locale {
  const score: Record<Locale, number> = { pt: /[ãõç]/i.test(text) ? 2 : 0, en: 0, es: /[ñ¿¡]/i.test(text) ? 2 : 0 };
  for (const word of plain(text).split(/[^a-z0-9]+/)) for (const locale of ['pt', 'en', 'es'] as const) if (MARKS[locale].has(word)) score[locale]++;
  let best = fallback;
  for (const locale of ['pt', 'en', 'es'] as const) if (score[locale] > score[best]) best = locale;
  return best;
}
// "Não esqueça de revisar o contrato" asks for the review: a negated "forget" or "skip" is an instruction.
const DOUBLE = '(?!\\s+(?:se\\s+|te\\s+)?(?:esque[cç]|deixe|forget|skip|olvid|dej))';

/** Small task, small model. Returns a `--model` alias and the reason shown to the owner. */
export function routeModel(prompt: string, opts: { team: boolean; continuing: boolean }): { model: string; label: string; why: string } {
  // Judge the owner's words only: notes KodeBots appends in brackets and the hand-off preamble are not the task.
  // Such a note is a paragraph that opens with "[Label: ". A checklist ("[ ] criar o site"), a link or
  // a "[urgente]" typed by the owner opens with a bracket too and is still the task.
  const raw = prompt.replace(/\n\n\[[^[\]\n:]{1,60}:[\s\S]*$/, '').replace(/^.*(?:te passou esta tarefa|passed this task on to you|te pasó esta tarea):\n\n/, '');
  const size = raw.trim().length;
  const task = raw.replace(new RegExp(`(^|[^\\p{L}])(${NEGATION[languageOf(raw, getLocale())]})${DOUBLE}(?=[^\\p{L}])[^.,;:!?\\n]{0,60}`, 'giu'), ' ');
  // The reason is read by the owner, so it is written in the owner's language at the moment of the choice.
  if (opts.team && opts.continuing) return { model: 'sonnet', label: 'Sonnet', why: t('vai juntar as respostas da equipe') };
  if (opts.team) {
    const light = size <= 280 && !HEAVY.test(task) && !MEDIUM.test(task) && !opts.continuing;
    return light ? { model: 'sonnet', label: 'Sonnet', why: t('pedido simples para a equipe') } : { model: 'opus', label: 'Opus', why: t('vai coordenar a equipe') };
  }
  if (size > 1500 || HEAVY.test(task)) return { model: 'opus', label: 'Opus', why: t('tarefa difícil ou longa') };
  if (size > 280 || MEDIUM.test(task) || opts.continuing) return { model: 'sonnet', label: 'Sonnet', why: t('tarefa média') };
  return { model: 'haiku', label: 'Haiku', why: t('tarefa pequena') };
}

/** How many different words of the question appear in a chunk. */
export function overlap(query: string, chunk: Chunk) {
  const words = new Set(tokens(`${chunk.title} ${chunk.text}`));
  return [...new Set(tokens(query))].filter((w) => words.has(w)).length;
}

export function newer(latest: string, current: string) {
  const p = (v: string) => (/(\d+)\.(\d+)\.(\d+)/.exec(v) ?? []).slice(1).map(Number);
  const [a, b] = [p(latest), p(current)];
  if (a.length < 3 || b.length < 3) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
