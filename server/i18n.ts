/**
 * Server side of the languages. The server has one owner, so the current language is a
 * module-level value: it is set whenever the settings are loaded or saved.
 * The language is not known when a file loads, so never call `t()` at module top level.
 */
import { addDict, getLocale, LOCALE_LANGUAGE, localeTag, setLocale, t, tr, type Locale } from '../shared/i18n';
import en from '../shared/locales/server.en';
import es from '../shared/locales/server.es';

addDict('en', en);
addDict('es', es);

export { getLocale, LOCALE_LANGUAGE, localeTag, setLocale, t, tr, type Locale };

/** Language the bots write to the owner in: the one the owner fixed, or the language of the screens. */
export const ownerLanguage = (settings: { language?: string; locale: Locale }) => settings.language || LOCALE_LANGUAGE[settings.locale] || LOCALE_LANGUAGE.en;
