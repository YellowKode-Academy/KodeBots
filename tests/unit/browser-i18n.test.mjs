// src/i18n.ts: the browser side of the languages. It reads the remembered language while it
// loads, so this file loads it once with Spanish remembered and checks what follows from that.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';
import { FakeElement, FakeText, installFakeDom } from './helpers/fake-dom.mjs';

let app;
let dom;
let i18n;
before(async () => {
  dom = installFakeDom({ locale: 'es' });
  app = await startApp();
  i18n = await app.load('/src/i18n.ts');
});
after(() => app.close());

describe('language remembered by the browser', () => {
  test('the remembered language is the current one from the first text on', () => {
    assert.equal(i18n.getLocale(), 'es');
    assert.equal(i18n.storedLocale(), 'es');
    assert.equal(i18n.localeTag(), 'es');
    assert.equal(i18n.t('Salvar'), 'Guardar');
    assert.equal(i18n.t('{n} tokens', { n: 5 }), '5 tokens');
  });

  test('the page declares its language, for screen readers and spell check', () => {
    assert.equal(dom.documentElement.lang, 'es');
  });

  test('choosing another language is remembered for the next load and does not change the open screen', () => {
    i18n.storeLocale('pt');
    assert.equal(dom.store.get('kodebots.locale'), 'pt');
    assert.equal(i18n.getLocale(), 'es', 'screens already built stay in one language until the reload');
    i18n.storeLocale('es');
  });

  test('the three languages are offered, each with its own name', () => {
    assert.deepEqual(i18n.LOCALES.map((l) => l.id), ['en', 'es', 'pt']);
    assert.deepEqual(i18n.LOCALES.map((l) => l.label), ['English', 'Español', 'Português (Brasil)']);
  });
});

describe('applyStatic (fixed text of index.html)', () => {
  const marked = (...children) => {
    const el = new FakeElement('button');
    el.append(...children);
    return el;
  };
  const page = (...elements) => ({ querySelectorAll: (selector) => (selector === '[data-t]' ? elements : []) });

  test('translates the text of a marked element and keeps the elements inside it', () => {
    const icon = new FakeElement('span');
    icon.append('🔔');
    const el = marked(icon, new FakeText('\n      Projetos\n    '));
    i18n.applyStatic(page(el));
    assert.equal(el.childNodes[1].textContent, 'Proyectos');
    assert.equal(el.childNodes[0], icon, 'the icon element is untouched');
  });

  test('translates title, placeholder and aria-label', () => {
    const el = marked();
    el.setAttribute('title', 'Tela cheia (F11)');
    el.setAttribute('placeholder', 'Salvar');
    el.setAttribute('aria-label', 'Avisos');
    el.setAttribute('data-page', 'Projetos');
    i18n.applyStatic(page(el));
    assert.equal(el.getAttribute('title'), i18n.t('Tela cheia (F11)'));
    assert.notEqual(el.getAttribute('title'), 'Tela cheia (F11)');
    assert.equal(el.getAttribute('placeholder'), 'Guardar');
    assert.equal(el.getAttribute('aria-label'), i18n.t('Avisos'));
    assert.equal(el.getAttribute('data-page'), 'Projetos', 'attributes the code compares are never translated');
  });

  test('whitespace-only text and elements without text are left alone', () => {
    const el = marked(new FakeText('  \n  '));
    i18n.applyStatic(page(el, marked()));
    assert.equal(el.childNodes[0].textContent, '  \n  ');
  });

  test('a text with no translation stays in Portuguese instead of disappearing', () => {
    const el = marked(new FakeText('Texto que ninguém traduziu ainda'));
    i18n.applyStatic(page(el));
    assert.equal(el.childNodes[0].textContent, 'Texto que ninguém traduziu ainda');
  });
});
