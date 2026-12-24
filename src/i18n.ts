/**
 * Browser side of the languages: registers the dictionaries, remembers the
 * choice and translates the fixed text of index.html.
 * Import `t` from here (not from shared/i18n) so the dictionaries are loaded first.
 */
import { addDict, DEFAULT_LOCALE, isLocale, setLocale as setCurrent, t, type Locale } from '../shared/i18n';
import en from './locales/en';
import es from './locales/es';

export { getLocale, LOCALES, localeTag, missing, sourceOf, t, type Locale } from '../shared/i18n';

const KEY = 'kodebots.locale';

addDict('en', en);
addDict('es', es);

// Read before any screen is built: module-level texts are translated when their file loads.
const stored = localStorage.getItem(KEY);
setCurrent(isLocale(stored) ? stored : DEFAULT_LOCALE);
document.documentElement.lang = { en: 'en', es: 'es', pt: 'pt-BR' }[isLocale(stored) ? stored : DEFAULT_LOCALE];

/** Remembers the language for the next load. The page must be reloaded for it to reach every screen. */
export function storeLocale(locale: Locale) {
  localStorage.setItem(KEY, locale);
}

export const storedLocale = (): Locale | null => (isLocale(stored) ? stored : null);

/** Translates the text written directly in index.html, on elements marked with data-t. */
export function applyStatic(root: ParentNode = document) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-t]')) {
    for (const node of el.childNodes) {
      const text = node.nodeType === Node.TEXT_NODE ? (node.textContent ?? '').replace(/\s+/g, ' ').trim() : '';
      if (text) node.textContent = t(text);
    }
    for (const attr of ['title', 'placeholder', 'aria-label']) {
      const value = el.getAttribute(attr);
      if (value) el.setAttribute(attr, t(value));
    }
  }
}
