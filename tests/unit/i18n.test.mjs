// shared/i18n.ts: the gettext-style helper every screen and server message goes through.
import assert from 'node:assert/strict';
import { after, afterEach, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';

let app;
let i18n;
before(async () => {
  app = await startApp();
  i18n = await app.load('/shared/i18n.ts');
  // Keys with a prefix no real screen uses, so the real dictionaries are left alone.
  i18n.addDict('en', { 'kbteste: Salvar': 'Save', 'kbteste: Olá, {nome}!': 'Hello, {nome}!', 'kbteste: {n} de {total}': '{n} of {total}', 'kbteste: só inglês': 'english only' });
  i18n.addDict('es', { 'kbteste: Salvar': 'Guardar', 'kbteste: Olá, {nome}!': '¡Hola, {nome}!', 'kbteste: {n} de {total}': '{n} de {total} (es)' });
});
after(() => app.close());
afterEach(() => i18n.setLocale('en'));

describe('fill', () => {
  test('puts each value in its slot, as many times as the slot appears', () => {
    assert.equal(i18n.fill('{a} e {b} e {a}', { a: 'x', b: 2 }), 'x e 2 e x');
  });

  test('without values the text comes back as written', () => {
    assert.equal(i18n.fill('Olá, {nome}!'), 'Olá, {nome}!');
    assert.equal(i18n.fill('', { a: 1 }), '');
  });

  test('a slot with no value stays visible instead of turning into "undefined"', () => {
    assert.equal(i18n.fill('{a} e {b}', { a: 'x' }), 'x e {b}');
    assert.equal(i18n.fill('{a}', {}), '{a}');
  });

  test('zero, an empty text and false-looking values are still values', () => {
    assert.equal(i18n.fill('{n} itens', { n: 0 }), '0 itens');
    assert.equal(i18n.fill('[{s}]', { s: '' }), '[]');
  });

  test('replacement patterns inside a value are never interpreted', () => {
    // A bot name or a file name is arbitrary text: "$&" must come out as typed.
    assert.equal(i18n.fill('Bot {nome} pronto', { nome: '$& $1 $` $\' $$' }), "Bot $& $1 $` $' $$ pronto");
  });

  test('a value that looks like another slot is not filled a second time', () => {
    assert.equal(i18n.fill('{a} {b}', { a: '{b}', b: 'B' }), '{b} B');
    assert.equal(i18n.fill('{a}', { a: '{a}' }), '{a}');
  });

  test('braces that are not a slot are left alone', () => {
    assert.equal(i18n.fill('{ a } {a-b} {} {{a}} {a b}', { a: 'x' }), '{ a } {a-b} {} {x} {a b}');
  });

  test('a slot named like a built-in property is not filled with engine internals', () => {
    assert.equal(i18n.fill('{constructor} {toString} {valueOf}', {}), '{constructor} {toString} {valueOf}');
    assert.equal(i18n.fill('{__proto__} {hasOwnProperty} {a}', { a: 1 }), '{__proto__} {hasOwnProperty} 1');
  });

  test('a value given under such a name is still used', () => {
    assert.equal(i18n.fill('{constructor} e {toString}', { constructor: 'Ana', toString: 'Bia' }), 'Ana e Bia');
  });
});

describe('tr and t', () => {
  test('Portuguese is the source: it comes back as written, with the values in place', () => {
    assert.equal(i18n.tr('pt', 'kbteste: Olá, {nome}!', { nome: 'Ana' }), 'kbteste: Olá, Ana!');
    assert.equal(i18n.tr('pt', 'texto sem tradução nenhuma'), 'texto sem tradução nenhuma');
  });

  test('English and Spanish come from their dictionaries', () => {
    assert.equal(i18n.tr('en', 'kbteste: Salvar'), 'Save');
    assert.equal(i18n.tr('es', 'kbteste: Salvar'), 'Guardar');
    assert.equal(i18n.tr('en', 'kbteste: Olá, {nome}!', { nome: 'Ana' }), 'Hello, Ana!');
    assert.equal(i18n.tr('es', 'kbteste: {n} de {total}', { n: 1, total: 3 }), '1 de 3 (es)');
  });

  test('a missing translation falls back to the Portuguese source, values included', () => {
    assert.equal(i18n.tr('es', 'kbteste: só inglês'), 'kbteste: só inglês');
    assert.equal(i18n.tr('en', 'kbteste: nunca traduzido {x}', { x: 7 }), 'kbteste: nunca traduzido 7');
  });

  test('what was asked for and not found is remembered in `missing`, once, per source text', () => {
    const key = 'kbteste: falta esta {x}';
    assert.equal(i18n.missing.has(key), false);
    i18n.tr('en', key, { x: 1 });
    i18n.tr('en', key, { x: 2 });
    i18n.tr('es', key);
    assert.equal(i18n.missing.has(key), true);
    assert.equal([...i18n.missing].filter((k) => k === key).length, 1);
  });

  test('a found translation and the Portuguese source never count as missing', () => {
    i18n.tr('en', 'kbteste: Salvar');
    i18n.tr('pt', 'kbteste: só em português');
    assert.equal(i18n.missing.has('kbteste: Salvar'), false);
    assert.equal(i18n.missing.has('kbteste: só em português'), false);
  });

  test('t follows the current language', () => {
    i18n.setLocale('pt');
    assert.equal(i18n.t('kbteste: Salvar'), 'kbteste: Salvar');
    i18n.setLocale('es');
    assert.equal(i18n.t('kbteste: Olá, {nome}!', { nome: 'Ana' }), '¡Hola, Ana!');
    i18n.setLocale('en');
    assert.equal(i18n.t('kbteste: Salvar'), 'Save');
  });

  test('a later dictionary adds to the earlier one instead of replacing it', () => {
    i18n.addDict('en', { 'kbteste: outro': 'another' });
    assert.equal(i18n.tr('en', 'kbteste: outro'), 'another');
    assert.equal(i18n.tr('en', 'kbteste: Salvar'), 'Save');
  });

  test('a source text named like a built-in property comes back as text', () => {
    assert.equal(i18n.tr('en', 'constructor'), 'constructor');
    assert.equal(i18n.tr('en', 'toString', { a: 1 }), 'toString');
    for (const locale of ['en', 'es']) for (const source of ['__proto__', 'hasOwnProperty', 'valueOf', 'isPrototypeOf']) assert.equal(i18n.tr(locale, source, { a: 1 }), source, `${locale}: ${source}`);
    assert.equal(i18n.missing.has('constructor'), true, 'it counts as a text without translation, like any other');
  });

  test('such a text can have a translation of its own', () => {
    i18n.addDict('es', { toLocaleString: 'kbteste: a texto local' });
    assert.equal(i18n.tr('es', 'toLocaleString'), 'kbteste: a texto local');
    assert.equal(i18n.tr('en', 'toLocaleString'), 'toLocaleString');
  });
});

describe('languages', () => {
  test('the app starts in English', () => {
    assert.equal(i18n.DEFAULT_LOCALE, 'en');
  });

  test('setLocale and getLocale agree, and localeTag follows', () => {
    for (const [locale, tag] of [['pt', 'pt-BR'], ['es', 'es'], ['en', 'en-US']]) {
      i18n.setLocale(locale);
      assert.equal(i18n.getLocale(), locale);
      assert.equal(i18n.localeTag(), tag);
      // The tag is handed to Intl: it has to be one Intl accepts.
      assert.doesNotThrow(() => new Intl.NumberFormat(tag).format(1234.5));
    }
  });

  test('isLocale accepts exactly the three languages', () => {
    for (const ok of ['en', 'es', 'pt']) assert.equal(i18n.isLocale(ok), true, ok);
    for (const bad of ['EN', 'pt-BR', 'pt_BR', 'fr', '', ' en', null, undefined, 0, {}, ['en'], 'constructor', '__proto__']) assert.equal(i18n.isLocale(bad), false, String(bad));
  });

  test('the three languages have a label, a flag, a tag and a name for the bots', () => {
    assert.deepEqual(i18n.LOCALES.map((l) => l.id).sort(), ['en', 'es', 'pt']);
    for (const l of i18n.LOCALES) {
      assert.ok(i18n.isLocale(l.id));
      assert.ok(l.label.trim() && l.flag.trim());
      assert.ok(i18n.LOCALE_TAG[l.id]);
      assert.ok(i18n.LOCALE_LANGUAGE[l.id]);
    }
    assert.equal(new Set(Object.values(i18n.LOCALE_LANGUAGE)).size, 3);
  });
});

describe('server side', () => {
  test('the bots write in the language the owner fixed, or else in the language of the screens', async () => {
    const server = await app.load('/server/i18n.ts');
    assert.equal(server.ownerLanguage({ language: 'español', locale: 'en' }), 'español');
    assert.equal(server.ownerLanguage({ language: '', locale: 'pt' }), 'português do Brasil');
    assert.equal(server.ownerLanguage({ locale: 'es' }), 'español');
    assert.equal(server.ownerLanguage({ locale: 'xx' }), 'english', 'an unknown language falls back to English');
  });

  test('the server and the shared helper share one current language', async () => {
    const server = await app.load('/server/i18n.ts');
    server.setLocale('es');
    assert.equal(i18n.getLocale(), 'es');
    assert.equal(server.t('tarefa pequena'), 'tarea pequeña');
    server.setLocale('en');
    assert.equal(server.t('tarefa pequena'), 'small task');
    server.setLocale('pt');
    assert.equal(server.t('tarefa pequena'), 'tarefa pequena');
  });
});
