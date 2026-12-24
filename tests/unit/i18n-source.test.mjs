// shared/i18n.ts sourceOf(): finds the Portuguese source of one of the app's own texts in any
// language, so a name saved in the language of the day it was created shows in today's language.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';

let app;
let i18n;
before(async () => {
  app = await startApp();
  i18n = await app.load('/shared/i18n.ts');
  i18n.addDict('en', { Navegador: 'Browser', Revisor: 'Reviewer', 'Banco (lugar)': 'Bank', 'Banco (móvel)': 'Bench' });
  i18n.addDict('es', { Navegador: 'Navegador', Revisor: 'Revisor', 'Banco (lugar)': 'Banco', 'Banco (móvel)': 'Banco' });
});
after(() => app.close());

describe('sourceOf', () => {
  test('a text in any language leads back to the same source', () => {
    assert.equal(i18n.sourceOf('Browser'), 'Navegador');
    assert.equal(i18n.sourceOf('Navegador'), 'Navegador');
    assert.equal(i18n.sourceOf('Reviewer'), 'Revisor');
    assert.equal(i18n.tr('en', i18n.sourceOf('Revisor')), 'Reviewer');
  });

  test('a text the app does not own has no source', () => {
    for (const text of ['Meu sistema interno', '', 'browser', 'constructor', 'toString']) assert.equal(i18n.sourceOf(text), null, JSON.stringify(text));
  });

  test('a source always answers for itself, even when another text translates to the same words', () => {
    i18n.addDict('en', { Reviewer: 'Something else' });
    assert.equal(i18n.sourceOf('Reviewer'), 'Reviewer');
    assert.equal(i18n.sourceOf('Something else'), 'Reviewer');
  });

  test('two sources with the same translation give the first one, never a mix', () => {
    assert.ok(['Banco (lugar)', 'Banco (móvel)'].includes(i18n.sourceOf('Banco')));
    assert.equal(i18n.sourceOf('Bank'), 'Banco (lugar)');
    assert.equal(i18n.sourceOf('Bench'), 'Banco (móvel)');
  });

  test('a dictionary added later is seen', () => {
    assert.equal(i18n.sourceOf('Very late'), null);
    i18n.addDict('en', { 'Muito tarde': 'Very late' });
    assert.equal(i18n.sourceOf('Very late'), 'Muito tarde');
  });
});
