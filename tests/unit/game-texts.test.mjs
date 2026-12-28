// game/texts.ts: the words of the game in English, Spanish and Portuguese. The game is a page of
// its own, so `npm run i18n` does not see these texts: this file is their check.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { ROOT, startApp } from '../helpers/app.mjs';

let app;
let T;
before(async () => {
  app = await startApp();
  T = await app.load('/game/texts.ts');
});
after(() => app.close());

const slots = (text) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();
const SOURCES = readdirSync(path.join(ROOT, 'game')).filter((f) => /\.(ts|html)$/.test(f) && f !== 'texts.ts');
const source = () => SOURCES.map((f) => readFileSync(path.join(ROOT, 'game', f), 'utf8')).join('\n');

describe('the three dictionaries', () => {
  test('the game speaks English, Spanish and Portuguese, in this order of the button', () => {
    assert.deepEqual([...T.LANGS], ['en', 'es', 'pt']);
    assert.deepEqual(Object.keys(T.WORDS).sort(), ['en', 'es', 'pt']);
    assert.deepEqual(T.LANG_TAG, { en: 'en', es: 'es', pt: 'pt-BR' });
  });

  test('they have exactly the same keys', () => {
    const keys = (lang) => Object.keys(T.WORDS[lang]).sort();
    assert.deepEqual(keys('es'), keys('en'));
    assert.deepEqual(keys('pt'), keys('en'));
    assert.ok(keys('en').length >= 30);
  });

  test('no text is empty, padded with spaces or left as a placeholder', () => {
    for (const lang of T.LANGS) {
      for (const [key, value] of Object.entries(T.WORDS[lang])) {
        assert.equal(typeof value, 'string', `${lang}.${key}`);
        assert.ok(value.length > 0 && value === value.trim(), `${lang}.${key}`);
        assert.ok(!/TODO|FIXME|undefined|\[object/.test(value), `${lang}.${key}`);
      }
    }
  });

  test('every {slot} is the same in the three languages', () => {
    for (const [key, value] of Object.entries(T.WORDS.en)) {
      for (const lang of ['es', 'pt']) assert.deepEqual(slots(T.WORDS[lang][key]), slots(value), `${lang}.${key}`);
      const open = value.split('{').length - 1;
      for (const lang of T.LANGS) assert.equal(T.WORDS[lang][key].split('{').length - 1, open, `${lang}.${key}: braces`);
    }
  });

  test('English and Spanish hold no Portuguese, and the sentences are really translated', () => {
    const portuguese = /[ãõ]|ção|ções|\b(?:não|você|também|então|está)\b/i;
    for (const lang of ['en', 'es']) for (const [key, value] of Object.entries(T.WORDS[lang])) assert.ok(!portuguese.test(value), `${lang}.${key}: ${value}`);
    const sentences = Object.keys(T.WORDS.en).filter((k) => T.WORDS.en[k].split(' ').length >= 4);
    assert.ok(sentences.length >= 6);
    for (const key of sentences) assert.equal(new Set(T.LANGS.map((l) => T.WORDS[l][key])).size, 3, key);
  });

  test('the name of the project is never translated', () => {
    for (const lang of T.LANGS) for (const key of ['pageTitle', 'about', 'link', 'shareText']) assert.ok(T.WORDS[lang][key].includes('KodeBots'), `${lang}.${key}`);
  });

  test('there is very little to read', () => {
    for (const lang of T.LANGS) {
      const words = Object.values(T.WORDS[lang]).join(' ').split(/\s+/).length;
      assert.ok(words < 220, `${lang}: ${words} words`);
      assert.ok(T.WORDS[lang].tagline.length <= 120, `${lang}: the one line of the start screen`);
    }
  });
});

describe('where the texts are used', () => {
  test('every text the page and the code ask for exists', () => {
    const text = source();
    const asked = new Set();
    for (const m of text.matchAll(/data-k(?:-label)?="([^"]+)"/g)) asked.add(m[1]);
    for (const m of text.matchAll(/\bsay\(\s*[\w.]+\s*,\s*'([^']+)'/g)) asked.add(m[1]);
    // Keys built from a number: the five days and the three kinds of work.
    for (const m of text.matchAll(/\bsay\(\s*[\w.]+\s*,\s*(?:[^`'),]*\?\s*'(\w+)'\s*:\s*)?`(\w+)\$\{/g)) {
      if (m[1]) asked.add(m[1]);
      const some = Object.keys(T.WORDS.en).filter((k) => k.startsWith(m[2]) && /^\d$/.test(k.slice(m[2].length)));
      assert.ok(some.length >= 3, `keys that start with "${m[2]}"`);
      some.forEach((k) => asked.add(k));
    }
    assert.ok(asked.size >= 25, `${asked.size} keys found in the sources`);
    for (const key of asked) assert.ok(Object.hasOwn(T.WORDS.en, key), `"${key}" is used but has no text`);
    const unused = Object.keys(T.WORDS.en).filter((k) => !asked.has(k));
    assert.deepEqual(unused, [], 'texts nobody shows');
  });

  test('the page as it is before the script runs is the English one', () => {
    const html = readFileSync(path.join(ROOT, 'game', 'index.html'), 'utf8');
    assert.ok(html.includes(`<title>${T.WORDS.en.pageTitle}</title>`));
    assert.ok(html.includes(`<html lang="en">`));
    assert.ok(html.includes(T.WORDS.en.noscript));
  });
});

describe('say', () => {
  test('gives the text of the language asked for, with the values in their slots', () => {
    assert.equal(T.say('en', 'play'), 'Play');
    assert.equal(T.say('es', 'play'), 'Jugar');
    assert.equal(T.say('pt', 'play'), 'Jogar');
    assert.equal(T.say('pt', 'delivered', { day: 'Sexta' }), 'Sexta entregue!');
    assert.equal(T.say('en', 'comboBest', { n: 42 }), 'Longest streak: 42');
  });

  test('a value is written as it is, whatever characters it has', () => {
    for (const day of ['$&', '$1', "$'", '$`', '$$', '{day}', '{n}', '<b>x</b>', '\\']) assert.equal(T.say('en', 'delivered', { day }), `${day} delivered!`);
  });

  test('a slot with no value stays visible, and a value with no slot is ignored', () => {
    assert.equal(T.say('en', 'delivered'), '{day} delivered!');
    assert.equal(T.say('en', 'delivered', { other: 1, toString: 2 }), '{day} delivered!');
    assert.equal(T.say('en', 'play', { day: 'x' }), 'Play');
  });

  test('a key that does not exist comes back as the key, and an unknown language speaks English', () => {
    assert.equal(T.say('en', 'nope'), 'nope');
    for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) assert.equal(T.say('en', key), key);
    for (const lang of ['fr', '', undefined, null, 'constructor', '__proto__']) assert.equal(T.say(lang, 'play'), 'Play');
  });
});

describe('choosing the language', () => {
  test('a language tag maps to one of the three, or to none', () => {
    const cases = { 'pt-BR': 'pt', pt: 'pt', 'PT-br': 'pt', pt_BR: 'pt', 'es-419': 'es', es: 'es', ' es ': 'es', 'en-US': 'en', en_GB: 'en', EN: 'en' };
    for (const [tag, lang] of Object.entries(cases)) assert.equal(T.langOf(tag), lang, tag);
    for (const tag of ['fr', 'de-DE', 'english', 'esperanto', 'ptx', 'e', '', 'zh-Hans', null, undefined, 42, {}, ['pt']]) assert.equal(T.langOf(tag), null, String(tag));
  });

  test('the first language the game speaks wins; English when there is none', () => {
    assert.equal(T.pickLang(['fr-FR', 'pt-BR', 'en']), 'pt');
    assert.equal(T.pickLang([null, 'es-MX']), 'es');
    assert.equal(T.pickLang(['<script>', 'de']), 'en');
    assert.equal(T.pickLang([]), 'en');
    // What the address of the page asks for comes before what the browser prefers.
    assert.equal(T.pickLang(['es', 'pt-BR', 'pt']), 'es');
  });

  test('the language button goes round the three', () => {
    assert.deepEqual([T.nextLang('en'), T.nextLang('es'), T.nextLang('pt')], ['es', 'pt', 'en']);
    assert.equal(T.nextLang('xx'), 'en');
  });
});
