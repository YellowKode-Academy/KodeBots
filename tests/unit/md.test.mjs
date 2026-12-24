// src/md.ts: Markdown to elements, used for notes, proposals and bot answers. Notes can be
// written by bots from web pages, so nothing in the text may become markup or a script.
// The module builds DOM nodes; a small hand-written stand-in records what it creates.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';
import { FakeElement, installFakeDom } from './helpers/fake-dom.mjs';

let app;
let renderMd;
let plainMd;
before(async () => {
  installFakeDom();
  app = await startApp();
  ({ renderMd, plainMd } = await app.load('/src/md.ts'));
});
after(() => app.close());

const html = (source, opts) => renderMd(source, opts).outerHTML;
const inner = (source, opts) => html(source, opts).replace(/^<div class="md">|<\/div>$/g, '');

describe('blocks', () => {
  test('the result is one container, empty for empty text', () => {
    const root = renderMd('');
    assert.ok(root instanceof FakeElement);
    assert.equal(root.outerHTML, '<div class="md"></div>');
    assert.equal(html('\n\n   \n'), '<div class="md"></div>');
  });

  test('lines that start with > become one quoted passage, with the line breaks kept', () => {
    assert.equal(inner('> **Como ler:** fato tem fonte.\n> Estimativa não.\n\nDepois.'), '<blockquote><strong>Como ler:</strong> fato tem fonte.<br>Estimativa não.</blockquote><p>Depois.</p>');
    assert.equal(inner('>\n>   \n'), '', 'an empty quote leaves nothing');
    assert.equal(inner('a > b'), '<p>a &gt; b</p>', 'a > in the middle of a line is just text');
  });

  test('markup inside a quoted passage stays text', () => {
    assert.equal(inner('> <img src=x onerror=alert(1)>'), '<blockquote>&lt;img src=x onerror=alert(1)&gt;</blockquote>');
  });

  test('headings start one level down, so the page keeps its own h1, and stop at h4', () => {
    assert.equal(inner('# Um\n## Dois\n### Três\n#### Quatro'), '<h2>Um</h2><h3>Dois</h3><h4>Três</h4><h4>Quatro</h4>');
  });

  test('a # without a space, or in the middle of a line, is plain text', () => {
    assert.equal(inner('#hashtag e C# aqui'), '<p>#hashtag e C# aqui</p>');
  });

  test('levels five and six are headings too', () => {
    assert.equal(inner('##### Cinco'), '<h4>Cinco</h4>');
    assert.equal(inner('###### Seis'), '<h4>Seis</h4>');
    assert.equal(inner('####### Sete'), '<p>####### Sete</p>', 'seven marks is not a heading in Markdown');
  });

  test('a blank line separates paragraphs', () => {
    assert.equal(inner('um\n\ndois\n\n\n\ntrês'), '<p>um</p><p>dois</p><p>três</p>');
  });

  test('a line break typed by the owner stays a line break', () => {
    assert.equal(inner('linha um\nlinha dois\nlinha três'), '<p>linha um<br>linha dois<br>linha três</p>');
  });

  test('Windows line endings give the same result', () => {
    assert.equal(html('# T\r\n\r\num\r\ndois\r\n- a\r\n- b\r\n'), html('# T\n\num\ndois\n- a\n- b\n'));
  });

  test('bullets with - or * make one list', () => {
    assert.equal(inner('- um\n- dois\n* três'), '<ul><li>um</li><li>dois</li><li>três</li></ul>');
  });

  test('numbers with . or ) make an ordered list', () => {
    assert.equal(inner('1. um\n2. dois\n3) três'), '<ol><li>um</li><li>dois</li><li>três</li></ol>');
  });

  test('a change of kind, a paragraph or a heading starts a new list', () => {
    assert.equal(inner('- a\n1. b\n- c'), '<ul><li>a</li></ul><ol><li>b</li></ol><ul><li>c</li></ul>');
    assert.equal(inner('- a\n\n- b'), '<ul><li>a</li></ul><ul><li>b</li></ul>');
    assert.equal(inner('- a\ntexto\n- b'), '<ul><li>a</li></ul><p>texto</p><ul><li>b</li></ul>');
  });

  test('indented items are kept, in the same list', () => {
    assert.equal(inner('- a\n  - b\n    - c'), '<ul><li>a</li><li>b</li><li>c</li></ul>');
  });

  test('task boxes become disabled checkboxes, ticked or not', () => {
    assert.equal(
      inner('- [ ] comprar farinha\n- [x] pagar o aluguel\n- [X] ligar para a Marta'),
      '<ul><li class="todo"><input type="checkbox" disabled> comprar farinha</li><li class="todo"><input type="checkbox" checked disabled> pagar o aluguel</li><li class="todo"><input type="checkbox" checked disabled> ligar para a Marta</li></ul>',
    );
  });

  test('brackets that are not a task box stay text', () => {
    assert.equal(inner('- [] vazio\n- [y] outro\n- [ ]sem espaço'), '<ul><li>[] vazio</li><li>[y] outro</li><li>[ ]sem espaço</li></ul>');
  });

  test('a fenced block shows its text exactly, with nothing inside turned into formatting', () => {
    assert.equal(inner('```js\nconst a = **b**;\n  - [ ] não é tarefa\n# não é título\n```'), '<pre>const a = **b**;\n  - [ ] não é tarefa\n# não é título</pre>');
  });

  test('a fence that is never closed shows the rest as code instead of losing it', () => {
    assert.equal(inner('antes\n```\nlinha 1\nlinha 2'), '<p>antes</p><pre>linha 1\nlinha 2</pre>');
  });

  test('text after a code block is normal text again', () => {
    assert.equal(inner('```\ncódigo\n```\ndepois **forte**'), '<pre>código</pre><p>depois <strong>forte</strong></p>');
  });

  test('a rule line (---) separates paragraphs', () => {
    assert.equal(inner('um\n---\ndois'), '<p>um</p><p>dois</p>');
  });

  test('a table keeps all its text', () => {
    const out = renderMd('| Produto | Preço |\n|---|---|\n| Bolo | 30 |\n| Torta | 45 |');
    for (const cell of ['Produto', 'Preço', 'Bolo', '30', 'Torta', '45']) assert.ok(out.textContent.includes(cell), cell);
  });

  test('a table is drawn as a table', () => {
    const out = renderMd('| Produto | Preço |\n|---|---|\n| Bolo | 30 |');
    assert.ok(out.all.some((el) => el.tagName === 'TABLE'));
  });

  test('a table has its first row as the header, one row per line, and formatting inside the cells', () => {
    assert.equal(
      inner('antes\n| Produto | Preço |\n| :--- | ---: |\n| **Bolo** | 30 |\nTorta | `45`\n\ndepois'),
      '<p>antes</p><div class="md-table"><table><thead><tr><th>Produto</th><th>Preço</th></tr></thead><tbody><tr><td><strong>Bolo</strong></td><td>30</td></tr><tr><td>Torta</td><td><code>45</code></td></tr></tbody></table></div><p>depois</p>',
    );
  });

  test('a row shorter or longer than the header loses no text', () => {
    const out = renderMd('| A | B |\n|---|---|\n| só um |\n| um | dois | três | quatro |');
    const rows = out.all.filter((el) => el.tagName === 'TR').map((tr) => tr.all.filter((el) => el.tagName === 'TD').map((td) => td.textContent));
    assert.deepEqual(rows, [[], ['só um', ''], ['um', 'dois | três | quatro']]);
  });

  test('a line with a bar is only a table when the line of dashes comes right under it', () => {
    assert.equal(inner('a | b\nc | d'), '<p>a | b<br>c | d</p>');
    assert.equal(inner('a | b\n---'), '<p>a | b</p>', 'a rule line has no bar');
    assert.equal(inner('a | b\n\n|---|---|'), '<p>a | b</p><p>|---|---|</p>');
  });

  test('a first row with hundreds of bars is not a table: it stays as typed', () => {
    const source = `${'|'.repeat(500)}\n|---|\n| a | b |`;
    const out = renderMd(source);
    assert.equal(out.all.some((el) => el.tagName === 'TABLE'), false);
    assert.equal(out.textContent.includes('|'.repeat(500)), true);
  });
});

describe('inline', () => {
  test('bold, italic and code', () => {
    assert.equal(inner('um **forte** e *leve* e `código`'), '<p>um <strong>forte</strong> e <em>leve</em> e <code>código</code></p>');
  });

  test('inline formatting works inside headings and list items', () => {
    assert.equal(inner('# Título **forte**\n- item com `código`'), '<h2>Título <strong>forte</strong></h2><ul><li>item com <code>código</code></li></ul>');
  });

  test('what is inside inline code is not formatted', () => {
    assert.equal(inner('`**não** [x](https://a.test) [[Nota]]`'), '<p><code>**não** [x](https://a.test) [[Nota]]</code></p>');
  });

  test('unbalanced marks stay as typed', () => {
    assert.equal(inner('um * solto, um `aberto, um [sem fim e um [[também'), '<p>um * solto, um `aberto, um [sem fim e um [[também</p>');
    assert.equal(inner('negrito **sem fim'), '<p>negrito **sem fim</p>');
  });

  test('a multiplication sign between spaces is not italic', () => {
    // "2 * 30 = 60 e 3 * 30 = 90" loses both asterisks and gets a slanted " 30 = 60 e 3 " in the middle.
    assert.equal(inner('Total: 2 * 30 = 60 e 3 * 30 = 90'), '<p>Total: 2 * 30 = 60 e 3 * 30 = 90</p>');
  });

  test('a web link opens in a new tab without handing over the opener', () => {
    const a = renderMd('veja [o site](https://loja.test/precos?a=1&b=2#topo)').all.find((el) => el.tagName === 'A');
    assert.deepEqual({ href: a.href, target: a.target, rel: a.rel, text: a.textContent }, { href: 'https://loja.test/precos?a=1&b=2#topo', target: '_blank', rel: 'noreferrer', text: 'o site' });
  });

  test('http and https are links; a bare address is left as text', () => {
    assert.equal(renderMd('[a](http://loja.test) [b](https://loja.test)').all.filter((el) => el.tagName === 'A').length, 2);
    assert.equal(inner('https://loja.test'), '<p>https://loja.test</p>');
  });

  test('a link with a title after the address is a link', () => {
    assert.equal(renderMd('[o site](https://loja.test "Loja")').all.filter((el) => el.tagName === 'A').length, 1);
  });

  test('the title of a web link is its tooltip, not part of the address', () => {
    const [a] = renderMd('[o site](https://loja.test/a   "Loja da Marta")').all.filter((el) => el.tagName === 'A');
    assert.deepEqual({ href: a.href, title: a.title, text: a.textContent, target: a.target, rel: a.rel }, { href: 'https://loja.test/a', title: 'Loja da Marta', text: 'o site', target: '_blank', rel: 'noreferrer' });
    assert.equal(renderMd('[o site](https://loja.test/a "")').all.find((el) => el.tagName === 'A').title, '');
    assert.equal(inner('[o site](https://loja.test/a "Loja" onmouseover="alert(1)")'), '<p>[o site](https://loja.test/a "Loja" onmouseover="alert(1)")</p>', 'anything after the title means it is not a link');
  });

  test('a note link without a handler is plain emphasis', () => {
    assert.equal(inner('ver [[Preços]] e [[Preços|a tabela]]'), '<p>ver <em>Preços</em> e <em>a tabela</em></p>');
  });

  test('a note link calls the handler with the title, without the section or the alias', () => {
    const opened = [];
    const root = renderMd('[[Preços]] [[Preços#Entrega|taxa]] [[ Clientes ]]', { onLink: (title) => opened.push(title), exists: (title) => title === 'Preços' });
    const links = root.all.filter((el) => el.tagName === 'A');
    assert.deepEqual(links.map((a) => [a.textContent, a.href, a.className.trim()]), [['Preços', '#', 'wikilink'], ['taxa', '#', 'wikilink'], [' Clientes ', '#', 'wikilink missing']]);
    let prevented = 0;
    for (const a of links) a.onclick({ preventDefault: () => prevented++ });
    assert.deepEqual(opened, ['Preços', 'Preços', 'Clientes']);
    assert.equal(prevented, 3, 'the page does not jump to the top');
  });

  test('brackets that name no note stay as typed', () => {
    for (const opts of [undefined, { onLink: () => assert.fail('nothing to open'), exists: () => false }]) {
      const root = renderMd('[[ ]] e [[   |alias]] e [[#só-seção]] e [[]]', opts);
      assert.equal(root.outerHTML, '<div class="md"><p>[[ ]] e [[   |alias]] e [[#só-seção]] e [[]]</p></div>');
    }
  });

  test('an unfinished "[[" does not swallow the real link after it', () => {
    const opened = [];
    const root = renderMd('começo [[Aberta sem fim e depois [[Certa]]', { onLink: (title) => opened.push(title) });
    const links = root.all.filter((el) => el.tagName === 'A');
    assert.deepEqual(links.map((a) => a.textContent), ['Certa']);
    links[0].onclick({ preventDefault() {} });
    assert.deepEqual(opened, ['Certa']);
    assert.equal(root.textContent, 'começo [[Aberta sem fim e depois Certa');
  });

  test('a note that does not exist yet is marked and says so', () => {
    const root = renderMd('[[Existe]] [[Falta]]', { onLink: () => {}, exists: (title) => title === 'Existe' });
    const [there, missing] = root.all.filter((el) => el.tagName === 'A');
    assert.notEqual(there.title, missing.title);
    assert.ok(there.title.trim() && missing.title.trim());
    assert.equal(there.className.includes('missing'), false);
  });
});

describe('nothing in the text becomes markup or script', () => {
  const ALLOWED_TAGS = new Set(['DIV', 'H2', 'H3', 'H4', 'P', 'BR', 'UL', 'OL', 'LI', 'INPUT', 'PRE', 'STRONG', 'EM', 'CODE', 'A', 'BLOCKQUOTE', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD']);
  const PAYLOADS = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<svg onload=alert(1)>',
    '<iframe src="javascript:alert(1)"></iframe>',
    '<a href="javascript:alert(1)">clique</a>',
    '<style>body{display:none}</style>',
    '"><script>alert(1)</script>',
    '&lt;script&gt;alert(1)&lt;/script&gt;',
    '# <script>alert(1)</script>',
    '- <img src=x onerror=alert(1)>',
    '- [x] <iframe src=javascript:alert(1)>',
    '1. <svg/onload=alert(1)>',
    '**<b onmouseover=alert(1)>x</b>**',
    '*<i onclick=alert(1)>x</i>*',
    '`<script>alert(1)</script>`',
    '```\n</pre><script>alert(1)</script>\n```',
    '```html\n<img src=x onerror=alert(1)>',
    '[clique](javascript:alert(1))',
    '[clique](JaVaScRiPt:alert(1))',
    '[clique]( javascript:alert(1))',
    '[clique](\tjavascript:alert(1))',
    '[clique](java\nscript:alert(1))',
    '[clique](data:text/html,<script>alert(1)</script>)',
    '[clique](vbscript:msgbox(1))',
    '[clique](file:///C:/Windows/win.ini)',
    '[clique](//evil.test/x)',
    '[clique](https://loja.test" onmouseover="alert(1))',
    "[clique](https://loja.test' onclick='alert(1))",
    '[clique](https://loja.test "t" onclick=alert(1))',
    '[clique](javascript:alert(1) "título")',
    '| <img src=x onerror=alert(1)> | [x](javascript:alert(1)) |\n|---|---|\n| <script>alert(1)</script> | <svg onload=alert(1)> | <iframe src=x> |',
    '<table><tr><td onclick=alert(1)>x</td></tr></table> | b\n---|---\n</table><script>alert(1)</script> | c',
    '> | <img src=x onerror=alert(1)> |\n> |---|',
    '[clique](https://loja.test/?q=<script>alert(1)</script>)',
    '[clique](https://loja.test/"><img src=x onerror=alert(1)>)',
    '[<img src=x onerror=alert(1)>](https://loja.test)',
    '[**<script>alert(1)</script>**](https://loja.test)',
    '[[<img src=x onerror=alert(1)>]]',
    '[[Nota|<script>alert(1)</script>]]',
    '[[Nota" onmouseover="alert(1)]]',
    '[[javascript:alert(1)]]',
    '<details open ontoggle=alert(1)>',
    '<math><mtext></table><img src=x onerror=alert(1)>',
    '\u003cscript\u003ealert(1)\u003c/script\u003e',
    '<!-- --><script>alert(1)</script>',
    '<SCRIPT SRC=//evil.test/x.js></SCRIPT>',
  ];

  /** The safety properties every rendered tree must have, whatever the text was. */
  function assertSafe(root, source) {
    for (const el of [root, ...root.all]) {
      assert.ok(ALLOWED_TAGS.has(el.tagName), `created <${el.tagName.toLowerCase()}> from ${JSON.stringify(source)}`);
      assert.deepEqual(el.attributes, {}, `an attribute was written by name on <${el.tagName.toLowerCase()}>: ${JSON.stringify(el.attributes)}`);
      if (el.tagName === 'A') {
        const wiki = el.className.includes('wikilink');
        assert.ok(wiki ? el.href === '#' : /^https?:\/\/[^\s)]+$/.test(el.href), `link to ${JSON.stringify(el.href)} from ${JSON.stringify(source)}`);
        if (!wiki) assert.deepEqual([el.target, el.rel], ['_blank', 'noreferrer']);
        assert.ok(el.onclick === null || (wiki && typeof el.onclick === 'function'), 'onclick is never text');
      } else {
        assert.equal(el.onclick, null);
      }
      if (el.tagName === 'INPUT') assert.deepEqual([el.type, el.disabled], ['checkbox', true]);
    }
  }
  const visible = (text) => text.replace(/\s+/g, '');

  for (const payload of PAYLOADS) {
    test(`shown as text: ${JSON.stringify(payload)}`, () => {
      for (const opts of [undefined, { onLink: () => {}, exists: () => false }]) {
        const root = renderMd(payload, opts);
        assertSafe(root, payload);
        // Angle brackets typed in the note are still there to read, so nothing was silently eaten as a tag.
        const typed = visible(payload.replace(/```\w*/g, ''));
        const shown = visible(root.textContent) + root.all.filter((el) => el.tagName === 'A').map((a) => visible(a.href)).join('');
        for (const piece of typed.match(/<[^<>]*>/g) ?? []) assert.ok(shown.includes(piece), `${piece} is visible as text (or kept inside an address)`);
        assert.equal(/<(script|img|svg|iframe|style|details|math|a href="javascript)/i.test(root.outerHTML), false, root.outerHTML);
      }
    });
  }

  test('the same payloads in one long note, as a bot would paste a web page', () => {
    const note = PAYLOADS.join('\n\n');
    assertSafe(renderMd(note), 'all payloads');
    assertSafe(renderMd(PAYLOADS.join('\n'), { onLink: () => {}, exists: () => true }), 'all payloads, single paragraph');
  });

  test('only http and https addresses ever become a link', () => {
    for (const scheme of ['javascript:', 'JAVASCRIPT:', 'data:', 'vbscript:', 'file:', 'ftp:', 'mailto:', 'tel:', 'blob:', 'about:', 'chrome:', 'ms-settings:', 'intent:', '//', '/', '#', '?']) {
      const links = renderMd(`[x](${scheme}alert(1)) [y](${scheme}//loja.test/a)`).all.filter((el) => el.tagName === 'A');
      assert.deepEqual(links.map((a) => a.href), [], scheme);
    }
  });

  test('a quote in an address stays inside the address', () => {
    const [a] = renderMd('[x](https://loja.test/a"onmouseover="alert(1))').all.filter((el) => el.tagName === 'A');
    assert.equal(a.href, 'https://loja.test/a"onmouseover="alert(1');
    assert.deepEqual(a.attributes, {});
    assert.equal(a.outerHTML.includes('&quot;onmouseover=&quot;'), true, 'serialised, the quote is escaped');
  });

  test('markup typed as the title of a web link is tooltip text, escaped, and no attribute is written by name', () => {
    const root = renderMd('[clique](https://loja.test "<img src=x onerror=alert(1)>") e [x](https://loja.test "a\' onmouseover=\'alert(1)")');
    assertSafe(root, 'web link titles');
    const [first, second] = root.all.filter((el) => el.tagName === 'A');
    assert.deepEqual([first.title, second.title], ['<img src=x onerror=alert(1)>', "a' onmouseover='alert(1)"]);
    assert.equal(/<img/i.test(root.outerHTML), false, root.outerHTML);
    assert.equal(root.outerHTML.includes('title="&lt;img src=x onerror=alert(1)&gt;"'), true, root.outerHTML);
    // The title ends at the first double quote, so it can never hold the one character that would close the attribute.
    for (const a of renderMd('[x](https://loja.test "a" b") [y](https://loja.test "a"b")').all.filter((el) => el.tagName === 'A')) assert.fail(`link with title ${a.title}`);
  });

  test('the title of a note link is fixed text, never the text of the note', () => {
    const root = renderMd('[[" onmouseover="alert(1)|x]] [[<b>]]', { onLink: () => {}, exists: () => false });
    for (const a of root.all.filter((el) => el.tagName === 'A')) assert.equal(/alert|<b>|onmouseover/.test(a.title), false, a.title);
  });
});

describe('big or hostile text does not freeze the screen', () => {
  const timed = (source) => {
    const started = Date.now();
    renderMd(source);
    return Date.now() - started;
  };

  test('a long ordinary note renders quickly', () => {
    const note = Array.from({ length: 3000 }, (_, i) => `## Seção ${i}\n\nTexto com **negrito**, *itálico*, \`código\` e [link](https://loja.test/${i}).\n\n- item [[Nota ${i}]]\n- [x] feito`).join('\n\n');
    assert.ok(timed(note) < 5000);
  });

  for (const [what, line] of [
    ['asterisks', '*'.repeat(50_000)],
    ['double asterisks around nothing', '**a'.repeat(20_000)],
    ['backticks', '`'.repeat(50_001)],
    ['closing brackets', ']'.repeat(50_000)],
    ['half links', '[a]('.repeat(15_000)],
  ]) {
    test(`one line of 50 000 ${what}`, () => {
      const took = timed(line);
      assert.ok(took < 3000, `${took} ms`);
    });
  }

  for (const [what, line] of [
    ['opening brackets', '['.repeat(50_000)],
    ['half note links with an alias', '[[a|'.repeat(15_000)],
    ['opening brackets closed only at the very end', `${'['.repeat(50_000)}]](https://loja.test)`],
    ['spaces under a row with a bar', `a | b\n${' '.repeat(50_000)}`],
    ['spaces under a row with a bar, ending in a letter', `a | b\n|${' '.repeat(50_000)}x`],
    ['dashes and bars that never become a table', `a | b\n${'|-- '.repeat(12_500)}x`],
    ['a table row of bars', `a | b\n|---|---|\n${'|'.repeat(50_000)}`],
  ]) {
    test(`one line of ${what} (${line.length} characters)`, (t) => {
      const took = timed(line);
      t.diagnostic(`${what}: ${took} ms`);
      assert.ok(took < 1000, `${took} ms`);
    });
  }
});

describe('plain words, for speech bubbles and previews', () => {
  test('the marks go away and the words stay, on one line', () => {
    assert.equal(plainMd('Done! I built **croissant-catch.html** — a game.\n\n**What is inside:**\n- **Warm colors**: cream\n- A `score`'), 'Done! I built croissant-catch.html — a game. What is inside: Warm colors: cream A score');
    assert.equal(plainMd('## Title\n> quoted\n1. first'), 'Title quoted 1. first');
  });

  test('a link keeps its words and loses its address; a code block is left out', () => {
    assert.equal(plainMd('See [the page](https://example.com/a?b=1) and ![a picture](x.png).'), 'See the page and a picture.');
    assert.equal(plainMd('Before\n```js\nconst a = 1;\n```\nAfter'), 'Before After');
    assert.equal(plainMd('Before\n```js\nnever closed'), 'Before');
  });

  test('text without marks is left alone, and a star alone is not a mark', () => {
    assert.equal(plainMd('Paris is the capital of France.'), 'Paris is the capital of France.');
    assert.equal(plainMd('2 * 3 = 6 and snake_case stays'), '2 * 3 = 6 and snake_case stays');
    assert.equal(plainMd(''), '');
  });

  for (const [what, text] of [['open brackets', '['.repeat(200_000)], ['backticks', '`'.repeat(200_000)], ['spaces', `a${' '.repeat(200_000)}b`]]) {
    test(`a huge run of ${what} takes no time`, () => {
      const start = Date.now();
      plainMd(text);
      assert.ok(Date.now() - start < 500);
    });
  }
});
