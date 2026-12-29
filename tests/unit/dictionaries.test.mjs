// The English and Spanish dictionaries. The key is the Portuguese source text, so a wrong key,
// a lost {slot} or an empty value shows up on screen as Portuguese, as "{n}" or as a blank label.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { ROOT, startApp } from '../helpers/app.mjs';

const AREAS = ['shell', 'bots', 'settings', 'work', 'connections', 'modes', 'tour', 'extras', 'routines', 'phone', 'teams', 'game'];
const LOCALES = ['en', 'es'];
/** Every dictionary file: the screen areas plus what the server sends to the screen. */
const FILES = [...AREAS.map((area) => ({ area, file: (locale) => `src/locales/${locale}/${area}.ts` })), { area: 'server', file: (locale) => `shared/locales/server.${locale}.ts` }];

let app;
/** dicts[locale][area] = { 'texto em português': 'translation' } */
const dicts = { en: {}, es: {} };
before(async () => {
  app = await startApp();
  for (const locale of LOCALES) for (const f of FILES) dicts[locale][f.area] = (await app.load(`/${f.file(locale)}`)).default;
});
after(() => app.close());

const slots = (text) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();
const entries = (locale) => FILES.flatMap((f) => Object.entries(dicts[locale][f.area]).map(([key, value]) => ({ area: f.area, key, value })));
const show = (text) => JSON.stringify(text.length > 90 ? `${text.slice(0, 90)}…` : text);

// Portuguese that cannot be English or Spanish: ã and õ do not exist in either, nor do these words.
const PORTUGUESE = { en: /[ãõ]|ç[aã]o|ções|\b(?:não|você|vocês|são|também|então|está|já)\b/i, es: /[ãõ]|ção|ções|\b(?:não|você|vocês|também|então)\b/i };
// Values that legitimately carry Portuguese: the name of the language itself.
const PORTUGUESE_OK = /Português \(Brasil\)|português do Brasil/;

for (const locale of LOCALES) {
  describe(`dictionary ${locale}`, () => {
    test('every area is loaded and has entries', () => {
      for (const f of FILES) assert.ok(Object.keys(dicts[locale][f.area]).length > 0, f.file(locale));
    });

    test('no translation is empty', () => {
      const bad = entries(locale).filter((e) => typeof e.value !== 'string' || !e.value.trim());
      assert.deepEqual(bad.map((e) => `${e.area}: ${show(e.key)}`), []);
    });

    test('no key is empty or only spaces', () => {
      assert.deepEqual(entries(locale).filter((e) => !e.key.trim()).map((e) => e.area), []);
    });

    test('every {slot} of the source is in the translation, and no slot is invented', () => {
      const bad = entries(locale).filter((e) => slots(e.key).join() !== slots(e.value).join());
      assert.deepEqual(bad.map((e) => `${e.area}: ${show(e.key)} has ${slots(e.key)} but the translation has ${slots(e.value)}`), []);
    });

    test('no slot was broken by the translation ("{ n }", "{n", "(n}")', () => {
      // A source without braces must not gain one, and braces must stay balanced.
      const count = (text, ch) => text.split(ch).length - 1;
      const bad = entries(locale).filter((e) => count(e.value, '{') !== count(e.key, '{') || count(e.value, '}') !== count(e.key, '}'));
      assert.deepEqual(bad.map((e) => `${e.area}: ${show(e.key)}`), []);
    });

    test('no key is written twice in the same file (the second would silently win)', () => {
      const KEY = /^\s*('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)\s*:/gm;
      for (const f of FILES) {
        const text = readFileSync(path.join(ROOT, f.file(locale)), 'utf8');
        const seen = new Set();
        const twice = [];
        for (const m of text.matchAll(KEY)) {
          const key = JSON.parse(JSON.stringify(new Function(`return ${m[1]}`)()));
          if (seen.has(key)) twice.push(key);
          seen.add(key);
        }
        assert.deepEqual(twice.map(show), [], f.file(locale));
        assert.equal(seen.size, Object.keys(dicts[locale][f.area]).length, `${f.file(locale)}: keys read from the text match the keys loaded`);
      }
    });

    test('the translation keeps the line breaks, the leading and the trailing space of the source', () => {
      // "Dica: " is glued to what follows: losing the space glues two words on screen.
      const edge = (text) => [/^\s*/.exec(text)[0], /\s*$/.exec(text)[0]];
      const bad = entries(locale).filter((e) => edge(e.key).join('|') !== edge(e.value).join('|'));
      assert.deepEqual(bad.map((e) => `${e.area}: ${show(e.key)}`), []);
    });

    test('Markdown headings of a template stay headings', () => {
      const heads = (text) => (text.match(/^#{1,4} /gm) ?? []).join('');
      const bad = entries(locale).filter((e) => heads(e.key) !== heads(e.value));
      assert.deepEqual(bad.map((e) => `${e.area}: ${show(e.key)}`), []);
    });

    test('the file a step must deliver keeps its name in the translation', () => {
      // The board finds the delivery by this name (01-pesquisa.md, 02-roteiro.md…): translating it loses the delivery.
      const names = (text) => (text.match(/\b\d\d-[\w-]+\.[a-z]{2,5}\b/g) ?? []).sort().join();
      const bad = entries(locale).filter((e) => names(e.key) !== names(e.value));
      assert.deepEqual(bad.map((e) => `${e.area}: ${names(e.key)} became ${names(e.value)}`), []);
    });

    test('no Portuguese was left inside a translation', () => {
      const bad = entries(locale).filter((e) => PORTUGUESE[locale].test(e.value.replace(PORTUGUESE_OK, '')));
      assert.deepEqual(bad.map((e) => `${e.area}: ${show(e.value)}`), []);
    });

    test('a whole sentence equal to its Portuguese source is a forgotten translation', (t) => {
      const same = entries(locale).filter((e) => e.key === e.value && /\p{L}/u.test(e.key));
      // Short labels are often the same word in two languages ("Bots", "Terminal (Bash)", "Copiado ✓").
      // A sentence is not: five words or more, or anything only Portuguese writes.
      const words = (text) => text.replace(/\{\w+\}/g, ' ').split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w)).length;
      const clear = same.filter((e) => words(e.key) >= 5 || PORTUGUESE[locale].test(e.key));
      t.diagnostic(`${locale}: ${same.length} values equal to the Portuguese source (short labels, looked at by hand): ${same.map((e) => show(e.key)).join(', ')}`);
      assert.deepEqual(clear.map((e) => `${e.area}: ${show(e.key)}`), []);
    });

    test('the same source text has one translation on the screens', () => {
      // The seven screen areas are merged into one dictionary: a key in two areas keeps only the last value.
      const seen = new Map();
      const clash = [];
      for (const area of AREAS) {
        for (const [key, value] of Object.entries(dicts[locale][area])) {
          if (seen.has(key) && seen.get(key).value !== value) clash.push(`${show(key)}: ${seen.get(key).area} says ${show(seen.get(key).value)}, ${area} says ${show(value)}`);
          seen.set(key, { area, value });
        }
      }
      assert.deepEqual(clash, []);
    });

    test('screen and server agree when both translate the same text', () => {
      // The same event must read the same whoever wrote it, the screen or the server.
      const screen = Object.assign({}, ...AREAS.map((area) => dicts[locale][area]));
      const differ = Object.entries(dicts[locale].server).filter(([key, value]) => key in screen && screen[key] !== value);
      assert.deepEqual(differ.map(([key, value]) => `${show(key)}: screen ${show(screen[key])}, server ${show(value)}`), []);
    });
  });
}

describe('English and Spanish side by side', () => {
  for (const f of FILES) {
    test(`${f.area}: both languages translate exactly the same texts`, () => {
      const en = Object.keys(dicts.en[f.area]);
      const es = new Set(Object.keys(dicts.es[f.area]));
      const onlyEn = en.filter((k) => !es.has(k));
      const onlyEs = [...es].filter((k) => !(k in dicts.en[f.area]));
      assert.deepEqual({ onlyEn: onlyEn.map(show), onlyEs: onlyEs.map(show) }, { onlyEn: [], onlyEs: [] });
    });
  }

  test('the merged dictionary of the screens exposes every area', async () => {
    for (const locale of LOCALES) {
      const merged = (await app.load(`/src/locales/${locale}.ts`)).default;
      for (const area of AREAS) for (const key of Object.keys(dicts[locale][area])) assert.ok(key in merged, `${locale}/${area}: ${show(key)}`);
    }
  });

  test('a translation is not the other language by mistake', () => {
    // Cheap signal: an English value full of Spanish-only letters, or a Spanish value with typical English words.
    const spanishInEnglish = entries('en').filter((e) => /[ñ¿¡]/.test(e.value));
    const englishInSpanish = entries('es').filter((e) => /\b(?:the|and|with|your|you|click|save|delete)\b/i.test(e.value.replace(/"[^"]*"|`[^`]*`|→[^.]*/g, '')));
    assert.deepEqual(spanishInEnglish.map((e) => show(e.value)), []);
    assert.deepEqual(englishInSpanish.map((e) => show(e.value)), []);
  });
});
