/**
 * Languages of KodeBots. The source text in the code is Brazilian Portuguese
 * (gettext style): `t('Salvar')` returns the text in the current language and
 * falls back to the Portuguese source when a translation is missing.
 * Used by the browser and by the local server, each with its own dictionaries.
 */
export type Locale = 'en' | 'es' | 'pt';
export type Dict = Record<string, string>;
export type Vars = Record<string, string | number>;

export const LOCALES: { id: Locale; label: string; flag: string }[] = [
  { id: 'en', label: 'English', flag: '🇺🇸' },
  { id: 'es', label: 'Español', flag: '🇪🇸' },
  { id: 'pt', label: 'Português (Brasil)', flag: '🇧🇷' },
];

export const DEFAULT_LOCALE: Locale = 'en';

/** What the bots are told to write in when the owner leaves their language on automatic. */
export const LOCALE_LANGUAGE: Record<Locale, string> = { en: 'english', es: 'español', pt: 'português do Brasil' };

/** BCP 47 tag for dates and numbers. */
export const LOCALE_TAG: Record<Locale, string> = { en: 'en-US', es: 'es', pt: 'pt-BR' };

export const isLocale = (v: unknown): v is Locale => v === 'en' || v === 'es' || v === 'pt';

const dicts: Record<Exclude<Locale, 'pt'>, Dict> = { en: {}, es: {} };
let current: Locale = DEFAULT_LOCALE;
/** Source texts asked for and not found, so a test can list what still needs translating. */
export const missing = new Set<string>();

export function addDict(locale: Exclude<Locale, 'pt'>, dict: Dict) {
  Object.assign(dicts[locale], dict);
  reverse = null;
}

let reverse: Map<string, string> | null = null;
/**
 * The Portuguese source of one of the app's own texts, whatever language it is in. Null for any other text.
 * For names saved in the language of the day they were created (a ready-made helper, a catalog connection),
 * so the screen can show them in today's language.
 */
export function sourceOf(text: string): string | null {
  if (!reverse) {
    reverse = new Map();
    for (const dict of Object.values(dicts)) for (const [source, value] of Object.entries(dict)) if (!reverse.has(value)) reverse.set(value, source);
    // A source always answers for itself, even when another text translates to the same words.
    for (const dict of Object.values(dicts)) for (const source of Object.keys(dict)) reverse.set(source, source);
  }
  return reverse.get(text) ?? null;
}

export function setLocale(locale: Locale) {
  current = locale;
}

export const getLocale = () => current;
export const localeTag = () => LOCALE_TAG[current];

/** Puts values in the {name} slots. A function replacement, so `$&` in a value is never interpreted. */
export function fill(text: string, vars?: Vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (all, key: string) => (Object.hasOwn(vars, key) ? String(vars[key]) : all));
}

/** Text in a given language. */
export function tr(locale: Locale, source: string, vars?: Vars) {
  if (locale === 'pt') return fill(source, vars);
  // Own keys only: a text such as "constructor" must not find something inherited from Object.
  const found = Object.hasOwn(dicts[locale], source) ? dicts[locale][source] : undefined;
  if (found === undefined) missing.add(source);
  return fill(found ?? source, vars);
}

/** Text in the current language. `source` is the Portuguese text, with {name} slots for values. */
export const t = (source: string, vars?: Vars) => tr(current, source, vars);
