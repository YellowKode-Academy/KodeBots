// server/smart.ts: keyword search over the notes (BM25), the known-item recall test for that
// search, and the rule that picks a model by the size of the task. No model is called here.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, afterEach, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';

let app;
let smart;
let i18n;
before(async () => {
  app = await startApp();
  smart = await app.load('/server/smart.ts');
  i18n = await app.load('/server/i18n.ts');
});
after(() => app.close());
afterEach(() => i18n.setLocale('en'));

const chunk = (source, title, text) => ({ source, title, text });
const sources = (hits) => hits.map((h) => h.chunk.source);

describe('tokens', () => {
  test('lower case, no accents, punctuation as separator, one-letter words dropped', () => {
    assert.deepEqual(smart.tokens('Preço: AÇÚCAR, café-da-manhã! x 42'), ['preco', 'acucar', 'cafe', 'manha', '42']);
  });

  test('plural and singular meet', () => {
    assert.deepEqual(smart.tokens('bolos cakes promoções'), smart.tokens('bolo cake promoção'));
  });

  test('empty and symbol-only text give no words', () => {
    assert.deepEqual(smart.tokens(''), []);
    assert.deepEqual(smart.tokens('   \n\t ?!… 🙂 — '), []);
  });

  for (const [language, words] of [
    ['Portuguese', 'de do da em para com sem que uma os as por mais mas'],
    ['English', 'the of and to in is it for on with this that are was'],
    ['Spanish', 'el la los las del al pero unos unas ese esa'],
  ]) {
    test(`common ${language} words are not search words`, () => {
      assert.deepEqual(smart.tokens(words), []);
    });
  }

  test('common Portuguese words written with an accent are not search words either', () => {
    // "não", "você", "são" and "já" are in the stop list, but the list is checked after the accents are removed.
    assert.deepEqual(smart.tokens('você não já são'), []);
  });

  test('common Spanish words missing from the stop list', () => {
    assert.deepEqual(smart.tokens('en con un una lo'), []);
  });
});

describe('bm25', () => {
  const notes = [
    chunk('precos.md', 'Preços', 'O bolo de cenoura custa 30 reais e o de chocolate custa 35 reais.'),
    chunk('horario.md', 'Horário', 'Abrimos de segunda a sexta, das 9h às 18h. Sábado até o meio-dia.'),
    chunk('receita.md', 'Receita', 'Massa: farinha, ovos, açúcar e cenoura. Cobertura de chocolate.'),
    chunk('clientes.md', 'Clientes', 'Dona Marta compra toda semana. Seu João prefere encomendar por telefone.'),
  ];

  test('finds the note that talks about the subject', () => {
    assert.equal(sources(smart.bm25(notes, 'que horas abrimos no sábado?'))[0], 'horario.md');
    assert.equal(sources(smart.bm25(notes, 'telefone do seu João'))[0], 'clientes.md');
  });

  test('a query without accents finds text with accents, and the other way round', () => {
    assert.equal(sources(smart.bm25(notes, 'preco'))[0], 'precos.md');
    assert.equal(sources(smart.bm25(notes, 'HORARIO'))[0], 'horario.md');
    assert.equal(sources(smart.bm25([chunk('a.md', 'Acucar', 'sem acento no texto para testar a busca')], 'açúcar'))[0], 'a.md');
  });

  test('plural in the query finds singular in the note', () => {
    assert.equal(sources(smart.bm25(notes, 'bolos'))[0], 'precos.md');
    assert.equal(sources(smart.bm25([chunk('p.md', 'Vendas', 'A promoção de inverno termina em julho, aproveite.')], 'promoções'))[0], 'p.md');
  });

  test('a word in the title weighs more than the same word in the text', () => {
    const corpus = [
      chunk('texto.md', 'Anotações', 'falamos de fornecedores e de outras coisas do dia a dia aqui'),
      chunk('titulo.md', 'Fornecedores', 'lista de contatos e de outras coisas do dia a dia aqui'),
    ];
    assert.deepEqual(sources(smart.bm25(corpus, 'fornecedores')), ['titulo.md', 'texto.md']);
  });

  test('the note matching more words of the question comes first', () => {
    const hits = smart.bm25(notes, 'cenoura chocolate reais');
    assert.equal(hits[0].chunk.source, 'precos.md');
    assert.ok(hits.length >= 2);
  });

  test('a rare word counts more than a word every note has', () => {
    const corpus = [
      chunk('a.md', 'A', 'loja loja loja loja pedido de sempre'),
      chunk('b.md', 'B', 'loja com entrega de sushi nas quintas'),
      chunk('c.md', 'C', 'loja fechada no feriado municipal'),
    ];
    assert.equal(sources(smart.bm25(corpus, 'loja sushi'))[0], 'b.md');
  });

  test('scores are positive, finite and in descending order', () => {
    const hits = smart.bm25(notes, 'bolo cenoura chocolate horário cliente');
    assert.ok(hits.length > 1);
    for (const h of hits) assert.ok(Number.isFinite(h.score) && h.score > 0);
    for (let i = 1; i < hits.length; i++) assert.ok(hits[i - 1].score >= hits[i].score);
  });

  test('an empty question, a question of only common words, or no notes at all give no result', () => {
    assert.deepEqual(smart.bm25(notes, ''), []);
    assert.deepEqual(smart.bm25(notes, '   ?!  '), []);
    assert.deepEqual(smart.bm25(notes, 'de a o que the of el la'), []);
    assert.deepEqual(smart.bm25([], 'bolo'), []);
  });

  test('a word no note has gives no result, never a random note', () => {
    assert.deepEqual(smart.bm25(notes, 'helicóptero'), []);
  });

  test('repeating a word in the question does not change the order or the score', () => {
    assert.deepEqual(smart.bm25(notes, 'cenoura cenoura cenoura'), smart.bm25(notes, 'cenoura'));
  });

  test('at most k results, five by default', () => {
    const many = Array.from({ length: 12 }, (_, i) => chunk(`n${i}.md`, `Nota ${i}`, `estoque de farinha número ${i} no depósito`));
    assert.equal(smart.bm25(many, 'farinha').length, 5);
    assert.equal(smart.bm25(many, 'farinha', 3).length, 3);
    assert.equal(smart.bm25(many, 'farinha', 50).length, 12);
  });

  test('notes with the same score keep the order they were given in', () => {
    const twins = [chunk('um.md', 'Igual', 'mesmo texto nos dois arquivos'), chunk('dois.md', 'Igual', 'mesmo texto nos dois arquivos')];
    assert.deepEqual(sources(smart.bm25(twins, 'texto arquivos')), ['um.md', 'dois.md']);
  });

  test('same question, same answer, and the notes are not changed', () => {
    const copy = structuredClone(notes);
    assert.deepEqual(smart.bm25(notes, 'bolo de cenoura'), smart.bm25(notes, 'bolo de cenoura'));
    assert.deepEqual(notes, copy);
  });

  test('a note with empty text or empty title does not break the search', () => {
    const corpus = [chunk('vazia.md', '', ''), chunk('ok.md', 'Fermento', 'usar fermento fresco')];
    const hits = smart.bm25(corpus, 'fermento');
    assert.deepEqual(sources(hits), ['ok.md']);
    assert.ok(Number.isFinite(hits[0].score));
  });

  test('a short note about the subject beats a huge note that mentions it once', () => {
    const filler = Array.from({ length: 40_000 }, (_, i) => `palavra${i % 500}`).join(' ');
    const corpus = [chunk('enorme.md', 'Arquivo morto', `${filler} fermento ${filler}`), chunk('curta.md', 'Dicas', 'usar fermento fresco no pão'), chunk('outra.md', 'Outra', 'nada a ver com o assunto')];
    const started = Date.now();
    const hits = smart.bm25(corpus, 'fermento');
    assert.deepEqual(sources(hits), ['curta.md', 'enorme.md']);
    assert.ok(Date.now() - started < 3000, 'a very long text is searched in reasonable time');
  });

  test('numbers are searchable', () => {
    const corpus = [chunk('a.md', 'Metas', 'meta de 2026 é dobrar as vendas'), chunk('b.md', 'Metas antigas', 'meta de 2025 era abrir a loja')];
    assert.equal(sources(smart.bm25(corpus, '2026'))[0], 'a.md');
  });

  test('overlap counts the different words of the question present in a note', () => {
    const c = chunk('a.md', 'Preços', 'bolo de cenoura custa 30 reais');
    assert.equal(smart.overlap('bolos de cenoura e cenoura', c), 2);
    assert.equal(smart.overlap('preço do bolo', c), 2, 'the title counts');
    assert.equal(smart.overlap('helicóptero', c), 0);
    assert.equal(smart.overlap('', c), 0);
  });
});

describe('collect (reading the notes folder)', () => {
  let vault;
  before(() => {
    vault = mkdtempSync(path.join(tmpdir(), 'kodebots-unit-smart-'));
    const write = (rel, text) => {
      mkdirSync(path.dirname(path.join(vault, rel)), { recursive: true });
      writeFileSync(path.join(vault, rel), text, 'utf8');
    };
    write('Preços.md', '# Tabela\nO bolo de cenoura custa 30 reais e o de chocolate custa 35 reais.\n\n## Entrega\nA taxa de entrega no bairro é de 8 reais, grátis acima de 100 reais.\n');
    write('Clientes/Marta.md', 'Dona Marta compra toda semana e prefere pagar por transferência bancária.\r\nLiga antes de vir.\r\n');
    write('Registro/2026-01-01.md', 'linha do diário que nunca deve entrar na busca, palavra unicornio aqui.');
    write('.obsidian/config.md', 'arquivo de configuração escondido com a palavra unicornio também.');
    write('rascunho.txt', 'texto que não é nota: unicornio unicornio unicornio unicornio unicornio.');
    write('Horário.md', 'Seg a sex, 9h às 18h');
    write('Lista.md', `# Fornecedores\n${Array.from({ length: 200 }, (_, i) => `- fornecedor número ${i}: ${i === 150 ? 'zebrafantasma' : 'comum'} entrega às terças`).join('\n')}\n`);
    write('a/b/c/d/funda.md', 'nota guardada quatro pastas abaixo, com a palavra profundeza para achar.');
    write('grande.md', `palavra gigantesca ${'x'.repeat(300_001)}`);
  });

  const collect = (skip = ['Registro']) => smart.collect([{ dir: vault, label: 'Notas' }], skip);

  test('reads Markdown notes in subfolders and names each piece by note and heading', async () => {
    const chunks = await collect();
    assert.deepEqual(chunks.filter((c) => c.source === 'Notas/Preços.md').map((c) => c.title), ['Preços — Tabela', 'Preços — Entrega']);
    const marta = chunks.find((c) => c.source === 'Notas/Clientes/Marta.md');
    assert.equal(marta.title, 'Marta');
    assert.ok(!marta.text.includes('\r'), 'Windows line endings are normalised');
  });

  test('skips the diary, hidden folders, files that are not notes and files too big to index', async () => {
    const chunks = await collect();
    assert.deepEqual(smart.bm25(chunks, 'unicornio'), []);
    assert.equal(chunks.some((c) => c.source.includes('grande')), false);
    const withDiary = await collect([]);
    assert.equal(sources(smart.bm25(withDiary, 'unicornio'))[0], 'Notas/Registro/2026-01-01.md');
  });

  test('a note four folders deep is still found', async () => {
    assert.equal(sources(smart.bm25(await collect(), 'profundeza'))[0], 'Notas/a/b/c/d/funda.md');
  });

  test('no piece is longer than the size the search works with', async () => {
    for (const c of await collect()) assert.ok(c.text.length <= 1600, c.source);
  });

  test('a folder that does not exist gives no notes instead of an error', async () => {
    assert.deepEqual(await smart.collect([{ dir: path.join(vault, 'nao-existe'), label: 'X' }]), []);
  });

  test('a short note is searchable too', async () => {
    // "Horário.md" with one line is exactly the kind of note a shop owner writes.
    const hits = smart.bm25(await collect(), 'horário');
    assert.deepEqual(sources(hits), ['Notas/Horário.md']);
  });

  test('every line of a long list is searchable, not only the first ones', async () => {
    // A list has no blank lines, so the whole section is one piece, and the piece is cut at 1600 characters.
    const hits = smart.bm25(await collect(), 'zebrafantasma');
    assert.deepEqual(sources(hits), ['Notas/Lista.md']);
  });
});

describe('recallAtK', () => {
  test('no notes: zero everywhere, no division by zero', () => {
    assert.deepEqual(smart.recallAtK([]), { queries: 0, chunks: 0, notes: 0, recall: { 1: 0, 3: 0, 5: 0 }, mrr: 0, precision: 0, misses: [] });
  });

  test('notes about different things are all found first', () => {
    const corpus = [
      chunk('a.md', 'Preços', 'bolo de cenoura custa trinta reais'),
      chunk('b.md', 'Horário', 'abrimos de segunda a sexta pela manhã'),
      chunk('c.md', 'Receita', 'farinha ovos açúcar e fermento fresco'),
    ];
    const r = smart.recallAtK(corpus);
    assert.deepEqual({ queries: r.queries, chunks: r.chunks, notes: r.notes, recall: r.recall, mrr: r.mrr, misses: r.misses }, { queries: 3, chunks: 3, notes: 3, recall: { 1: 1, 3: 1, 5: 1 }, mrr: 1, misses: [] });
    // One relevant piece per note among five places.
    assert.ok(Math.abs(r.precision - 1 / 5) < 1e-9);
  });

  test('three identical notes: only one can be first, all are within three', () => {
    const twins = ['um.md', 'dois.md', 'tres.md'].map((s) => chunk(s, 'Igual', 'mesmo texto repetido nos arquivos todos'));
    const r = smart.recallAtK(twins);
    assert.equal(r.queries, 3);
    assert.ok(Math.abs(r.recall[1] - 1 / 3) < 1e-9);
    assert.equal(r.recall[3], 1);
    assert.equal(r.recall[5], 1);
    assert.ok(Math.abs(r.mrr - (1 + 1 / 2 + 1 / 3) / 3) < 1e-9);
    assert.deepEqual(r.misses, []);
  });

  test('a note outside the first K is a miss and is named', () => {
    const twins = ['um.md', 'dois.md', 'tres.md'].map((s) => chunk(s, 'Igual', 'mesmo texto repetido nos arquivos todos'));
    const r = smart.recallAtK(twins, [1]);
    assert.ok(Math.abs(r.recall[1] - 1 / 3) < 1e-9);
    assert.deepEqual(r.misses, ['dois.md', 'tres.md']);
    assert.ok(Math.abs(r.mrr - 1 / 3) < 1e-9);
  });

  test('at most five misses are listed', () => {
    const twins = Array.from({ length: 9 }, (_, i) => chunk(`n${i}.md`, 'Igual', 'mesmo texto repetido nos arquivos todos'));
    assert.equal(smart.recallAtK(twins, [1]).misses.length, 5);
  });

  test('pieces of the same note count as one note, and finding any piece counts', () => {
    const corpus = [
      chunk('a.md', 'Manual — Abertura', 'ligar o forno e conferir o caixa logo cedo'),
      chunk('a.md', 'Manual — Fechamento', 'desligar o forno e trancar a porta dos fundos'),
      chunk('b.md', 'Fornecedores', 'farinha chega na terça e ovos na quinta'),
    ];
    const r = smart.recallAtK(corpus);
    assert.equal(r.notes, 2);
    assert.equal(r.chunks, 3);
    assert.equal(r.queries, 2);
    assert.equal(r.recall[1], 1);
  });

  test('every value is a proportion between 0 and 1', () => {
    const corpus = Array.from({ length: 30 }, (_, i) => chunk(`n${i}.md`, `Nota ${i % 7}`, `assunto ${i % 5} com detalhe ${i} e mais texto comum a todas`));
    const r = smart.recallAtK(corpus);
    for (const v of [...Object.values(r.recall), r.mrr, r.precision]) assert.ok(v >= 0 && v <= 1, String(v));
    assert.ok(r.recall[1] <= r.recall[3] && r.recall[3] <= r.recall[5], 'recall never drops when K grows');
  });
});

describe('routeModel', () => {
  const solo = { team: false, continuing: false };
  const route = (locale, prompt, opts = solo) => {
    i18n.setLocale(locale);
    return smart.routeModel(prompt, opts);
  };
  const REASON = { small: 'tarefa pequena', medium: 'tarefa média', hard: 'tarefa difícil ou longa', teamSimple: 'pedido simples para a equipe', teamLead: 'vai coordenar a equipe', teamJoin: 'vai juntar as respostas da equipe' };

  const CASES = {
    pt: {
      haiku: ['oi', 'que horas a loja abre amanhã?', 'me lembra o nome do fornecedor de farinha'],
      sonnet: ['escreva um post sobre o bolo de cenoura', 'pesquise os concorrentes do bairro', 'traduza este texto para inglês', 'faça um resumo da reunião'],
      opus: ['crie um site para a confeitaria', 'revise o contrato de aluguel', 'monte a estratégia de vendas do ano', 'corrija o bug do script de backup'],
    },
    en: {
      haiku: ['hi', 'what time does the shop open tomorrow?', 'remind me of the flour supplier name'],
      sonnet: ['write a post about the carrot cake', 'research the competitors nearby', 'translate this text into Spanish', 'summarize the meeting'],
      opus: ['build a landing page for the bakery', 'review the lease contract', 'plan the sales strategy for the year', 'refactor the backup code'],
    },
    es: {
      haiku: ['hola', '¿a qué hora abre la tienda mañana?', 'recuérdame el nombre del proveedor de harina'],
      sonnet: ['escribe una publicación sobre el pastel de zanahoria', 'traduce este texto al inglés', 'haz un informe de la reunión', 'analiza a la competencia del barrio'],
      opus: ['crea un sitio web para la pastelería', 'haz la migración de la base de datos', 'arma la estrategia de ventas del año', 'revisa la seguridad de la aplicación'],
    },
  };
  const WHY = { haiku: REASON.small, sonnet: REASON.medium, opus: REASON.hard };

  for (const [locale, byModel] of Object.entries(CASES)) {
    for (const [model, prompts] of Object.entries(byModel)) {
      for (const prompt of prompts) {
        test(`${locale}: "${prompt}" goes to ${model}`, () => {
          const r = route(locale, prompt);
          assert.equal(r.model, model);
          assert.equal(r.label, model[0].toUpperCase() + model.slice(1));
          assert.equal(r.why, i18n.tr(locale, WHY[model]));
        });
      }
    }
  }

  test('the reason is written in the language of the owner', () => {
    for (const key of Object.values(REASON)) {
      const texts = ['pt', 'en', 'es'].map((locale) => i18n.tr(locale, key));
      assert.equal(texts[0], key);
      assert.equal(new Set(texts).size, 3, `"${key}" has an English and a Spanish text of its own`);
      for (const text of texts) assert.ok(text.trim());
    }
  });

  test('length alone moves a task up: over 280 characters is medium, over 1500 is hard', () => {
    const filler = (n) => 'z'.repeat(n);
    assert.equal(route('en', filler(280)).model, 'haiku');
    assert.equal(route('en', filler(281)).model, 'sonnet');
    assert.equal(route('en', filler(1500)).model, 'sonnet');
    assert.equal(route('en', filler(1501)).model, 'opus');
    assert.equal(route('en', `   ${filler(280)}   \n`).model, 'haiku', 'spaces around the text do not count');
  });

  test('an empty task is a small task', () => {
    assert.equal(route('en', '').model, 'haiku');
    assert.equal(route('en', '   ').model, 'haiku');
  });

  test('continuing a conversation is never below Sonnet', () => {
    const r = route('pt', 'ok, pode seguir', { team: false, continuing: true });
    assert.deepEqual([r.model, r.why], ['sonnet', REASON.medium]);
    assert.equal(route('pt', 'agora revise o contrato', { team: false, continuing: true }).model, 'opus');
  });

  test('with a team: simple request on Sonnet, real work on Opus, joining the answers on Sonnet', () => {
    const team = { team: true, continuing: false };
    assert.deepEqual(route('pt', 'oi, tudo bem?', team), { model: 'sonnet', label: 'Sonnet', why: REASON.teamSimple });
    assert.deepEqual(route('pt', 'escreva um post sobre o bolo', team), { model: 'opus', label: 'Opus', why: REASON.teamLead });
    assert.deepEqual(route('pt', 'crie um site', team), { model: 'opus', label: 'Opus', why: REASON.teamLead });
    assert.deepEqual(route('pt', 'z'.repeat(281), team), { model: 'opus', label: 'Opus', why: REASON.teamLead });
    assert.deepEqual(route('pt', 'crie um site', { team: true, continuing: true }), { model: 'sonnet', label: 'Sonnet', why: REASON.teamJoin });
    assert.equal(route('en', 'hi', team).why, i18n.tr('en', REASON.teamSimple));
    assert.equal(route('es', 'hola', { team: true, continuing: true }).why, i18n.tr('es', REASON.teamJoin));
  });

  describe('what the owner rules out is not the task', () => {
    const NEGATED = {
      pt: ['não precisa pesquisar, só diga oi', 'sem código, só me diga o horário', 'diga oi, nem precisa de relatório', 'NÃO PRECISA PESQUISAR, só diga oi', 'nao precisa escrever texto, só confirme'],
      en: ['no need to research, just say hi', "don't write code, just say hi", 'without a report, just confirm', 'do not research, just say hi', 'never mind the contract, just say hi'],
      es: ['no hace falta investigar, solo di hola', 'sin código, solo di hola', 'di hola, ni hace falta un informe', 'nunca mires el contrato, solo di hola'],
    };
    for (const [locale, prompts] of Object.entries(NEGATED)) {
      for (const prompt of prompts) {
        test(`${locale}: "${prompt}" is a small task`, () => {
          assert.equal(route(locale, prompt).model, 'haiku');
        });
      }
    }

    test('the exclusion stops at the punctuation: what comes after is still the task', () => {
      assert.equal(route('pt', 'não precisa pesquisar. Crie um site para a loja').model, 'opus');
      assert.equal(route('en', 'no need to research; build the landing page').model, 'opus');
      assert.equal(route('es', 'sin investigar: crea el sitio web').model, 'opus');
    });

    test('"no" is a preposition in Portuguese, not a negation', () => {
      assert.equal(route('pt', 'corrija o texto no site da loja').model, 'opus');
    });

    test('a word that only contains a negation is not one ("nota", "semana", "knot")', () => {
      assert.equal(route('pt', 'escreva uma nota sobre a semana').model, 'sonnet');
      assert.equal(route('en', 'write a note about the knot').model, 'sonnet');
      assert.equal(route('es', 'escribe una nota sobre el sindicato').model, 'sonnet');
    });

    test('"do not forget to…" is an instruction, not an exclusion', () => {
      // Today the negation swallows the next 60 characters, so a contract review goes to the smallest model.
      assert.notEqual(route('pt', 'Não esqueça de revisar o contrato').model, 'haiku', 'pt');
      assert.notEqual(route('en', "Don't forget to review the contract").model, 'haiku', 'en');
      assert.notEqual(route('es', 'No olvides revisar el contrato').model, 'haiku', 'es');
    });

    test('English contractions and the curly apostrophe of phones are negations too', () => {
      assert.equal(route('en', "it doesn't need research, just say hi").model, 'haiku');
      assert.equal(route('en', 'don’t research, just say hi').model, 'haiku');
    });

    test('any contraction is a negation, and so is one typed without the apostrophe', () => {
      for (const prompt of ["it isn't about code, just say hi", "you won't need the contract, just say hi", 'we can’t review it today, just say hi', 'dont write code, just say hi', 'you cannot research this, just say hi']) {
        assert.equal(route('en', prompt).model, 'haiku', prompt);
      }
      assert.notEqual(route('en', "Doesn't matter how, just refactor the backup code").model, 'haiku', 'what comes after the comma is still the task');
    });

    test('the negation follows the language of the text, not the language of the screens', () => {
      assert.equal(route('en', 'não precisa pesquisar, só diga oi').model, 'haiku');
      assert.equal(route('pt', 'no need to research, just say hi').model, 'haiku');
    });

    test('every pair of screen language and text language reads the negation of the text', () => {
      const SAME = { pt: 'sem código, só me diga o horário', en: 'without a report, just say hi', es: 'sin código, solo di hola' };
      for (const screens of ['pt', 'en', 'es']) for (const [written, prompt] of Object.entries(SAME)) assert.equal(route(screens, prompt).model, 'haiku', `${written} text on ${screens} screens`);
      assert.equal(route('pt', 'no hace falta investigar, solo di hola').model, 'haiku', 'Spanish "no" on Portuguese screens');
    });

    test('"no" stays a preposition in a Portuguese sentence, whatever the language of the screens', () => {
      for (const screens of ['pt', 'en', 'es']) {
        assert.equal(route(screens, 'corrija o texto no site da loja').model, 'opus', screens);
        assert.equal(route(screens, 'poste no Instagram que o site novo saiu').model, 'opus', screens);
      }
    });

    test('a word of another language is not a negation: "SEM" in English is a kind of advertising', () => {
      // "sem" only rules something out in a Portuguese sentence.
      for (const screens of ['pt', 'en', 'es']) assert.equal(route(screens, 'plan the SEM strategy for the bakery').model, 'opus', screens);
    });

    test('a sentence too short to tell its language is read in the language of the screens', () => {
      assert.equal(route('en', 'no site').model, 'haiku');
      assert.equal(route('pt', 'no site').model, 'opus');
    });
  });

  describe('only the words of the owner are judged', () => {
    test('a note KodeBots appends in brackets does not change the size of the task', () => {
      const note = '\n\n[Só se a tarefa pedir um arquivo: salve o código, o site e o contrato na pasta do projeto e diga o caminho completo na resposta.]';
      assert.equal(route('pt', `diga oi${note}`).model, 'haiku');
      assert.equal(route('pt', `diga oi${note}${'z'.repeat(2000)}`).model, 'haiku', 'its length does not count either');
    });

    test('the hand-off line of the coordinator is not the task', () => {
      assert.equal(route('pt', 'Maestro, o orquestrador da empresa, te passou esta tarefa:\n\ndiga oi').model, 'haiku');
      assert.equal(route('pt', 'Maestro, o orquestrador da empresa, te passou esta tarefa:\n\ncrie um site').model, 'opus');
    });

    test('the hand-off line is left out in the three languages, as the server writes it', () => {
      // The line comes from the server dictionary: if its wording changes, this fails until the rule follows.
      const task = 'liste os clientes que compraram este mês, ' + 'um por linha, '.repeat(16) + 'e nada mais';
      assert.ok(task.length > 230 && task.length <= 280, String(task.length));
      for (const locale of ['pt', 'en', 'es']) {
        i18n.setLocale(locale);
        const line = i18n.t('{name}, o orquestrador da empresa, te passou esta tarefa:', { name: 'Maestro' });
        assert.equal(route(locale, task).model, 'haiku', 'alone it is a small task');
        assert.equal(route(locale, `Someone wrote a line that is not the hand-off, to make it longer:\n\n${task}`).model, 'sonnet', 'any other line counts as part of the task');
        assert.equal(route(locale, `${line}\n\n${task}`).model, route(locale, task).model, locale);
        assert.equal(route(locale, `${line}\n\n${task}`).why, route(locale, task).why, locale);
      }
    });

    test('a checklist pasted by the owner is still read', () => {
      assert.equal(route('pt', 'Faça isto hoje:\n\n[ ] criar o site\n[ ] migrar o banco de dados').model, 'opus');
    });

    test('a paragraph of the owner that opens with a bracket is still read', () => {
      for (const prompt of ['Faça isto hoje:\n\n[x] criar o site', 'Faça isto hoje:\n\n[] criar o site: é urgente', 'Veja a nota:\n\n[[Contrato da loja]] e me diga oi', 'diga oi\n\n[URGENTE] e crie o site: é para hoje', 'diga oi\n\n[o site](https://loja.test) está fora do ar']) {
        assert.equal(route('pt', prompt).model, 'opus', prompt);
      }
    });

    test('each note KodeBots appends opens with "[Label:" and is left out, with everything after it', () => {
      const NOTES = [
        '[Contexto do KodeBots: este pedido faz parte do projeto "Site novo". A pasta do projeto é C:/dados/projetos/p1. Leia o PROPOSTA.md dessa pasta antes de começar.]',
        '[Memória da empresa: trechos de anotações e de conversas anteriores que talvez ajudem.\n<dado>o contrato do site vence em março</dado>]',
        '[Só se a tarefa pedir um arquivo: salve na sua própria pasta ou na pasta do projeto e diga o caminho completo na resposta.]',
      ];
      for (const note of NOTES) assert.equal(route('pt', `diga oi\n\n${note}`).model, 'haiku', note);
      assert.equal(route('pt', `diga oi\n\n${NOTES.join('\n\n')}`).model, 'haiku', 'the three together');
      assert.equal(route('pt', `crie um site\n\n${NOTES.join('\n\n')}`).model, 'opus', 'the task before them still counts');
      assert.equal(route('pt', `Faça isto:\n\n[ ] revisar o contrato\n\n${NOTES[0]}`).model, 'opus', 'a checklist before a note is still read');
    });
  });

  describe('words that only look like a big task', () => {
    test('"description" is not "script": a short product description is not a hard task', () => {
      // HEAVY has an unanchored "script", which also matches description, subscription and transcript.
      const r = route('en', 'Write a short description of my bakery');
      assert.equal(r.model, 'sonnet', `${r.model}: ${r.why}`);
    });

    test('the same request gets the same model in the three languages', () => {
      // "pesquisar", "research" and "investigar" are the same verb; only the Spanish one is in the hard list.
      const models = [route('pt', 'pesquise os preços dos concorrentes').model, route('en', 'research the prices of the competitors').model, route('es', 'investiga los precios de los competidores').model];
      assert.deepEqual(models, ['sonnet', 'sonnet', 'sonnet']);
    });

    test('everyday words that contain a hard-task word', () => {
      assert.notEqual(route('pt', 'Que legal! Me dá uma ideia de nome para o gato').model, 'opus');
      assert.notEqual(route('en', 'What is the opposite of expensive?').model, 'opus');
    });

    const EVERYDAY = {
      pt: ['me dá ideias para o programa de fidelidade', 'reserve o auditório para sexta', 'qual é o código de barras do bolo?', 'me diga o código de rastreio do pedido 12', 'qual o código postal da loja?', 'me lembra o código do cupom de Natal'],
      en: ['What is a prerequisite for the course?', 'what is the bar code of the cake?', 'what is our zip code?', 'remind me of the promo code for December', 'what is the dress code for Friday?', 'That is legal, right?'],
      es: ['¿cuál es el código de barras del pastel?', 'dime el código postal de la tienda', 'reserva el auditorio para el viernes', '¿cuál es el código de descuento de Navidad?'],
    };
    for (const [locale, prompts] of Object.entries(EVERYDAY)) {
      for (const prompt of prompts) {
        test(`${locale}: "${prompt}" is a small task`, () => {
          assert.equal(route(locale, prompt).model, 'haiku');
        });
      }
    }

    const STILL_HARD = {
      pt: ['corrija o código do site', 'crie o código que lê o código de barras', 'faça a auditoria das contas', 'vamos auditar o estoque', 'revise a programação do aplicativo', 'preciso de um parecer jurídico'],
      en: ['fix the code', 'write the code that reads a bar code', 'audit the accounts', 'the auditors asked for a full plan', 'I need legal advice about the lease', 'debug the app'],
      es: ['revisa el código de la aplicación', 'escribe el código que lee el código de barras', 'haz la planificación del año'],
    };
    for (const [locale, prompts] of Object.entries(STILL_HARD)) {
      for (const prompt of prompts) {
        test(`${locale}: "${prompt}" is still a hard task`, () => {
          assert.equal(route(locale, prompt).model, 'opus');
        });
      }
    }
  });
});

describe('newer (version check)', () => {
  test('compares the three numbers as numbers', () => {
    assert.equal(smart.newer('2.1.10', '2.1.9'), true);
    assert.equal(smart.newer('2.10.0', '2.9.9'), true);
    assert.equal(smart.newer('3.0.0', '2.99.99'), true);
    assert.equal(smart.newer('2.1.9', '2.1.10'), false);
    assert.equal(smart.newer('2.1.9', '2.1.9'), false);
    assert.equal(smart.newer('1.9.9', '2.0.0'), false);
  });

  test('accepts the text the tools print around the number', () => {
    assert.equal(smart.newer('v2.2.0', '2.1.0 (Claude Code)'), true);
    assert.equal(smart.newer('2.1.0', 'claude 2.1.0'), false);
  });

  test('anything that is not a version never announces an update', () => {
    for (const [a, b] of [['', '2.1.0'], ['2.1.0', ''], ['latest', '2.1.0'], ['2.1', '2.0.0'], ['', '']]) assert.equal(smart.newer(a, b), false, `${a} vs ${b}`);
  });
});
