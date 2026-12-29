// src/phone-words.ts: what the computer says about tasks from the phone. The card of a request
// that a task sent from the phone raised says so and quotes the task, and the switch in the
// Settings says what it does in two short sentences, with the cautions as a short list.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';
import { installFakeDom } from './helpers/fake-dom.mjs';

let app;
let words;
let shared;
before(async () => {
  installFakeDom({ locale: 'pt' });
  app = await startApp();
  await app.load('/src/i18n.ts');
  shared = await app.load('/shared/i18n.ts');
  words = await app.load('/src/phone-words.ts');
});
after(() => app.close());

/** Runs the check in each language of the screen, and leaves Portuguese as it was. */
function inEach(check) {
  for (const locale of ['pt', 'en', 'es']) {
    shared.setLocale(locale);
    try {
      check(locale);
    } finally {
      shared.setLocale('pt');
    }
  }
}
const sentences = (text) => text.split(/(?<=[.!?])\s+/).filter(Boolean);

describe('the card of a request', () => {
  test('a request of a task of the computer is drawn as it always was: no word about the phone', () => {
    assert.deepEqual(words.cardWords({ kind: 'access' }, 'Lupa'), { kicker: 'Lupa precisa da sua aprovação', origin: '' });
    assert.deepEqual(words.cardWords({ kind: 'help' }, 'Lupa'), { kicker: 'Lupa precisa de você', origin: '' });
  });

  test('an access asked by a task from the phone says where it came from, quotes the task and says what the yes is for', () => {
    const got = words.cardWords({ kind: 'access', asked: 'Exporte a lista de clientes' }, 'Lupa');
    assert.equal(got.kicker, 'Lupa precisa da sua aprovação');
    assert.equal(got.origin, 'Este pedido veio de uma tarefa enviada pelo celular: “Exporte a lista de clientes” Se você aprovar, Lupa continua com esse acesso nas próximas tarefas, também nas pedidas pelo celular.');
  });

  test('a question for a person asked by a task from the phone says where it came from, and nothing about an access', () => {
    assert.deepEqual(words.cardWords({ kind: 'help', asked: 'Abra o painel do banco' }, 'Tinta'), { kicker: 'Tinta precisa de você', origin: 'Este pedido veio de uma tarefa enviada pelo celular: “Abra o painel do banco”' });
  });

  test('when the text of the task is not known the card still says it came from the phone', () => {
    assert.equal(words.cardWords({ kind: 'help', asked: '' }, 'Tinta').origin, 'Este pedido veio de uma tarefa enviada pelo celular.');
    assert.match(words.cardWords({ kind: 'access', asked: '' }, 'Tinta').origin, /^Este pedido veio de uma tarefa enviada pelo celular\. Se você aprovar, Tinta continua/);
  });

  test('the task is quoted as it is: marks that would be read as a slot or as markup are only text', () => {
    const hostile = 'Use {name} e {task} <b>agora</b> $& $1';
    assert.ok(words.cardWords({ kind: 'access', asked: hostile }, 'Lupa').origin.includes(`“${hostile}”`));
  });

  test('in the three languages the card names the phone, quotes the task and leaves no slot unfilled', () => {
    const phone = { pt: 'celular', en: 'phone', es: 'celular' };
    inEach((locale) => {
      const { kicker, origin } = words.cardWords({ kind: 'access', asked: 'Export the list' }, 'Lupa');
      assert.ok(kicker.includes('Lupa'), locale);
      assert.ok(origin.includes('“Export the list”') && origin.includes(phone[locale]) && origin.includes('Lupa'), `${locale}: ${origin}`);
      assert.ok(!/\{\w+\}/.test(origin + kicker), `${locale}: a slot was left as written`);
    });
    shared.setLocale('en');
    assert.equal(words.cardWords({ kind: 'access', asked: 'Export the list' }, 'Lupa').origin, 'This request came from a task sent from the phone: “Export the list” If you approve, Lupa keeps this access in later tasks, including the ones asked on the phone.');
    shared.setLocale('pt');
  });
});

describe('the switch that lets the phone ask for tasks', () => {
  test('says what it does in two short sentences, in the three languages', () => {
    const seen = new Set();
    inEach((locale) => {
      const hint = words.phoneTasksHint();
      seen.add(hint);
      assert.equal(sentences(hint).length, 2, `${locale}: ${hint}`);
      assert.ok(hint.length < 200, `${locale}: short enough to be read`);
    });
    assert.equal(seen.size, 3, 'each language has its own text');
  });

  test('the cautions are three short lines: who can ask, what an answer can carry, where a new access is granted', () => {
    const lists = [];
    inEach((locale) => {
      const list = words.phoneTasksCautions();
      lists.push(list.join('\n'));
      assert.equal(list.length, 3, locale);
      for (const line of list) assert.ok(line.length < 140 && sentences(line).length <= 2, `${locale}: ${line}`);
      assert.match(list[0], /Wi-Fi/, `${locale}: who can ask`);
    });
    assert.equal(new Set(lists).size, 3, 'each language has its own text');
    assert.deepEqual(words.phoneTasksCautions(), [
      'Quem pode pedir: qualquer pessoa que tenha o endereço da página e esteja no seu Wi-Fi.',
      'O que uma resposta pode trazer: tudo o que aquele bot consegue ler.',
      'Onde um acesso novo é liberado: só aqui, no computador. Com isto ligado, nenhum pedido de acesso é respondido pelo celular.',
    ]);
  });

  test('the switch text says exactly what was decided: with it on, no access request is answered on the phone', () => {
    shared.setLocale('en');
    assert.equal(words.phoneTasksCautions()[2], 'Where a new access is granted: only here, at the computer. While this is on, no access request is answered on the phone.');
    shared.setLocale('es');
    assert.equal(words.phoneTasksCautions()[2], 'Dónde se da un acceso nuevo: solo aquí, en la computadora. Con esto encendido, ningún pedido de acceso se responde desde el celular.');
    shared.setLocale('pt');
  });
});
