// server/notes.ts: the company notebook. Paths arrive from the browser and from bots, so the
// path rules decide whether a request can leave the vault folder.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, afterEach, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';

let app;
let notes;
let i18n;
before(async () => {
  app = await startApp();
  notes = await app.load('/server/notes.ts');
  i18n = await app.load('/server/i18n.ts');
});
after(() => app.close());
afterEach(() => i18n.setLocale('en'));

const newVault = () => {
  const root = mkdtempSync(path.join(tmpdir(), 'kodebots-unit-notes-'));
  const vault = path.join(root, 'vault');
  mkdirSync(vault);
  return { root, vault };
};
const put = (vault, rel, text) => {
  mkdirSync(path.dirname(path.join(vault, rel)), { recursive: true });
  writeFileSync(path.join(vault, rel), text, 'utf8');
};
const inside = (vault, file) => file.startsWith(path.resolve(vault) + path.sep);
const WINDOWS = process.platform === 'win32';

describe('notePath', () => {
  const { vault } = newVault();

  test('a note name resolves inside the vault', () => {
    assert.equal(notes.notePath(vault, 'Preços.md'), path.join(vault, 'Preços.md'));
    assert.equal(notes.notePath(vault, 'Clientes/Marta.md'), path.join(vault, 'Clientes', 'Marta.md'));
    assert.equal(notes.notePath(vault, 'Clientes\\Marta.md'), path.join(vault, 'Clientes', 'Marta.md'));
    assert.equal(notes.notePath(vault, 'NOTA.MD'), path.join(vault, 'NOTA.MD'));
  });

  test('a leading slash is read as "from the top of the vault", never as the top of the disk', () => {
    assert.equal(notes.notePath(vault, '/etc/passwd.md'), path.join(vault, 'etc', 'passwd.md'));
    assert.equal(notes.notePath(vault, '\\\\servidor\\pasta\\x.md'), path.join(vault, 'servidor', 'pasta', 'x.md'));
    assert.equal(notes.notePath(vault, '//x/y.md'), path.join(vault, 'x', 'y.md'));
  });

  for (const rel of ['', '   ', 'nota', 'nota.txt', 'nota.md.exe', 'nota.md/', 'pasta/', '.md/x', 'nota.markdown']) {
    test(`refuses what is not a Markdown note: ${JSON.stringify(rel)}`, () => {
      assert.equal(notes.notePath(vault, rel), null);
    });
  }

  for (const rel of ['../fora.md', '..\\fora.md', 'a/../../fora.md', 'a\\..\\..\\fora.md', '../../../../Windows/win.md', 'a/b/../../../fora.md', '..', '../', './../fora.md', 'a/..', '....//fora.md/../x.md']) {
    test(`refuses climbing out with "..": ${JSON.stringify(rel)}`, () => {
      assert.equal(notes.notePath(vault, rel), null);
    });
  }

  for (const rel of ['.env.md', '.obsidian/config.md', 'a/.git/x.md', '.hidden.md', 'a/.b.md', './x.md']) {
    test(`refuses hidden files and folders: ${JSON.stringify(rel)}`, () => {
      assert.equal(notes.notePath(vault, rel), null);
    });
  }

  for (const rel of ['C:/Windows/x.md', 'C:\\Windows\\x.md', 'c:/Users/x.md', 'D:/x.md', 'D:x.md', 'Z:\\x.md']) {
    test(`refuses an absolute Windows path: ${JSON.stringify(rel)}`, { skip: !WINDOWS && 'drive letters only mean something on Windows' }, () => {
      const file = notes.notePath(vault, rel);
      assert.ok(file === null || inside(vault, file), String(file));
      if (/^[A-Za-z]:[\\/]/.test(rel)) assert.equal(file, null);
    });
  }

  test('whatever comes in, the answer is null or a file inside the vault', () => {
    const nasty = [
      '../x.md', '..\\..\\x.md', '/../x.md', '\\..\\x.md', 'a/../../x.md', '%2e%2e/x.md', '..%2fx.md', '..%5cx.md', ' ../x.md', '.. /x.md', '..../x.md', '.../x.md', '. ./x.md',
      'C:/x.md', 'C:x.md', '\\\\?\\C:\\x.md', '\\\\.\\C:\\x.md', '//?/C:/x.md', '\\\\localhost\\c$\\x.md', 'file:///C:/x.md', '~/x.md', '~\\x.md', '$HOME/x.md', '%USERPROFILE%\\x.md',
      'a\u0000/../x.md', 'x.md\u0000', 'CON.md', 'NUL.md', 'a/CON/x.md', 'x'.repeat(5000) + '.md', 'a/'.repeat(300) + 'x.md', '\u202e/x.md', 'a\n../x.md', 'a\t/x.md',
    ];
    for (const rel of nasty) {
      const file = notes.notePath(vault, rel);
      assert.ok(file === null || inside(vault, file), `${JSON.stringify(rel.slice(0, 60))} -> ${file}`);
    }
  });

  test('a colon in the name is refused on Windows (it would write a hidden stream of another note)', { skip: !WINDOWS && 'alternate data streams are an NTFS thing' }, async () => {
    // "Nota.md:oculto.md" ends in .md and has no "..", so it passes; NTFS then stores it as a hidden
    // stream of Nota.md, which no listing shows and the trash never sees.
    const v = newVault().vault;
    put(v, 'Nota.md', 'visível');
    const file = notes.notePath(v, 'Nota.md:oculto.md');
    const written = file === null ? { error: 'refused' } : await notes.writeNote(v, 'Nota.md:oculto.md', 'texto que ninguém vê');
    assert.deepEqual({ file, ok: 'ok' in written }, { file: null, ok: false }, `files in the vault afterwards: ${readdirSync(v)}`);
  });
});

describe('cleanName', () => {
  test('characters a file name cannot have become spaces, and spaces collapse', () => {
    assert.equal(notes.cleanName('a<b>c:d"e/f\\g|h?i*j'), 'a b c d e f g h i j');
    assert.equal(notes.cleanName('  Plano   de\tvendas \n 2026  '), 'Plano de vendas 2026');
    assert.equal(notes.cleanName('linha1\r\nlinha2\u0000fim\u001f'), 'linha1 linha2 fim');
  });

  test('accents, emoji and other alphabets are kept', () => {
    assert.equal(notes.cleanName('Reunião de março 🎉'), 'Reunião de março 🎉');
    assert.equal(notes.cleanName('会议记录'), '会议记录');
  });

  test('a name made only of forbidden characters becomes empty', () => {
    assert.equal(notes.cleanName('<>:"/\\|?*'), '');
    assert.equal(notes.cleanName('   '), '');
    assert.equal(notes.cleanName(''), '');
  });

  test('a very long name is cut at 80 characters', () => {
    assert.equal(notes.cleanName('a'.repeat(5000)).length, 80);
    assert.equal(notes.cleanName(`${'palavra '.repeat(30)}`).length <= 80, true);
  });

  test('no separator survives, so a title can never name another folder', () => {
    for (const name of ['../../fora', '..\\..\\fora', 'C:\\Windows\\win', '/etc/passwd', 'a/b', 'a\\b']) {
      const clean = notes.cleanName(name);
      assert.equal(/[\\/:]/.test(clean), false, clean);
    }
  });

  test('a cleaned title plus ".md" is always a path inside the vault, or refused', () => {
    const { vault } = newVault();
    for (const name of ['..', '.', '...', '.oculta', '../x', '..\\x', 'C:', 'CON', 'nul', 'a'.repeat(300), '~', '%TEMP%', '$HOME', ' . ', '. .', '\u202e']) {
      const file = notes.notePath(vault, `${notes.cleanName(name)}.md`);
      assert.ok(file === null || inside(vault, file), `${JSON.stringify(name)} -> ${file}`);
    }
    // The dot names are refused outright instead of creating "...md" style files.
    for (const name of ['..', '.', '.oculta']) assert.equal(notes.notePath(vault, `${notes.cleanName(name)}.md`), null, name);
  });

  test('the cut at 80 never splits an emoji in half', () => {
    assert.equal(notes.cleanName(`${'a'.repeat(79)}😀`).isWellFormed(), true);
  });

  test('the cut keeps whole characters: an emoji made of several, a flag, a letter with its accent', () => {
    assert.equal(notes.cleanName(`${'a'.repeat(79)}😀`), 'a'.repeat(79));
    assert.equal(notes.cleanName(`${'a'.repeat(78)}😀b`), `${'a'.repeat(78)}😀`);
    assert.equal(notes.cleanName(`${'a'.repeat(75)}👨‍👩‍👧 fim`), 'a'.repeat(75), 'a family is one character on the screen');
    assert.equal(notes.cleanName(`${'a'.repeat(77)}🇧🇷🇧🇷`), 'a'.repeat(77), 'half a flag is another flag or a stray letter');
    assert.equal(notes.cleanName(`${'a'.repeat(79)}e\u0301`), 'a'.repeat(79), 'no letter loses its accent at the cut');
    for (const name of [`${'😀'.repeat(60)}`, `a${'\u0301'.repeat(200)}`, `${'é'.repeat(200)}`]) {
      const clean = notes.cleanName(name);
      assert.ok(clean.length > 0 && clean.length <= 80 && clean.isWellFormed(), JSON.stringify(clean));
    }
  });

  test('half of an emoji that arrives alone becomes a space, like any character a file name cannot have', () => {
    assert.equal(notes.cleanName('Reunião \ud83d de março'), 'Reunião de março');
    assert.equal(notes.cleanName('\ude00Plano\ud83d'), 'Plano');
    assert.equal(notes.cleanName('festa 🎉 ok'), 'festa 🎉 ok', 'a whole emoji is kept');
  });

  test('a folder name does not end in a dot or a space', () => {
    assert.equal(/[. ]$/.test(notes.cleanName('Clientes.')), false);
    assert.equal(/[. ]$/.test(notes.cleanName('Clientes. . .')), false);
  });

  test('only the end loses its dots: the name itself is kept, also when the cut leaves a dot at the end', () => {
    assert.equal(notes.cleanName('Clientes.'), 'Clientes');
    assert.equal(notes.cleanName('Clientes. . .'), 'Clientes');
    assert.equal(notes.cleanName('v1.2 final.'), 'v1.2 final');
    assert.equal(notes.cleanName('Sr. João'), 'Sr. João');
    assert.equal(notes.cleanName('...'), '');
    assert.equal(notes.cleanName(`${'a'.repeat(78)}. .b`), 'a'.repeat(78));
  });
});

describe('linksOf', () => {
  test('reads [[Nota]], [[Nota|alias]], [[Nota#seção]] and [[Nota#seção|alias]] as links to "Nota"', () => {
    assert.deepEqual(notes.linksOf('[[Preços]]'), ['Preços']);
    assert.deepEqual(notes.linksOf('veja [[Preços|a tabela]] antes'), ['Preços']);
    assert.deepEqual(notes.linksOf('[[Preços#Entrega]]'), ['Preços']);
    assert.deepEqual(notes.linksOf('[[Preços#Entrega|taxa]]'), ['Preços']);
  });

  test('several links, in the order they appear, each title once, spaces trimmed', () => {
    assert.deepEqual(notes.linksOf('[[B]] e [[A]] e [[B|de novo]] e [[ C ]]\n- [[D]][[E]]'), ['B', 'A', 'C', 'D', 'E']);
  });

  test('text without links, Markdown links and single brackets give nothing', () => {
    assert.deepEqual(notes.linksOf(''), []);
    assert.deepEqual(notes.linksOf('um [link](https://exemplo.org) e [colchetes] e [[]] e [[#só-seção]] e ]] [['), []);
  });

  test('an unfinished "[[" does not swallow the real link of a later paragraph', () => {
    assert.deepEqual(notes.linksOf('começo [[Aberta sem fim\n\noutro parágrafo com [[Certa]]'), ['Certa']);
  });

  test('an unfinished "[[" does not swallow a real link on the same line either, and no link crosses a line', () => {
    assert.deepEqual(notes.linksOf('começo [[Aberta sem fim e depois [[Certa]] e [[Outra|com nome]]'), ['Certa', 'Outra']);
    assert.deepEqual(notes.linksOf('[[Quebrada\nno meio]] e [[Nota|nome\nquebrado]]'), []);
    assert.deepEqual(notes.linksOf('[[Um]]\r\n[[Dois]]\r\n'), ['Um', 'Dois'], 'Windows line endings');
  });

  test('a very long note is scanned quickly', () => {
    const text = `${'palavra [[Nota]] e [colchete] solto '.repeat(50_000)} [[ [[ [[`;
    const started = Date.now();
    assert.deepEqual(notes.linksOf(text), ['Nota']);
    assert.ok(Date.now() - started < 3000);
  });

  test('a long line of half links is scanned quickly', () => {
    for (const piece of ['[[a|', '[[a#', '[[', '`[[a', '[[a]', '[', '[[a|b]']) {
      const started = Date.now();
      assert.deepEqual(notes.linksOf(piece.repeat(75_000)), [], piece);
      assert.ok(Date.now() - started < 3000, `${piece}: ${Date.now() - started} ms`);
    }
  });

  test('an empty link is not a link', () => {
    assert.deepEqual(notes.linksOf('[[ ]] e [[   |alias]]'), []);
    assert.deepEqual(notes.linksOf('[[ # ]] e [[#seção|alias]] e [[|alias]]'), []);
  });

  test('links inside code are examples, not links', () => {
    assert.deepEqual(notes.linksOf('use `[[Nota]]` para ligar\n\n```\n[[Outra]]\n```\n'), []);
  });

  test('code hides only what is inside it: links before, between and after still count', () => {
    assert.deepEqual(notes.linksOf('[[Antes]] e `[[Exemplo]]` e [[Depois]] e `outro [[Exemplo 2]] aqui` e [[Fim]]'), ['Antes', 'Depois', 'Fim']);
    assert.deepEqual(notes.linksOf('[[Antes]]\n```md\n[[Exemplo]]\n```\n[[Depois]]\n```\n[[Outro exemplo]]\n```\n[[Fim]]'), ['Antes', 'Depois', 'Fim']);
    assert.deepEqual(notes.linksOf('um acento ` solto não esconde [[Nota]]'), ['Nota']);
    assert.deepEqual(notes.linksOf('  ```\n[[Nota]]'), ['Nota'], 'the screen only opens a code block when the line starts with the marks');
  });

  test('a code block that is never closed is code to the end, as on the screen', () => {
    assert.deepEqual(notes.linksOf('[[Antes]]\n```\n[[Exemplo]]\n\n[[Outro exemplo]]'), ['Antes']);
  });
});

describe('listNotes', () => {
  const { vault } = newVault();
  before(() => {
    put(vault, 'Preços.md', 'a');
    put(vault, 'Clientes/Marta.md', 'bb');
    put(vault, 'Clientes/Antigos/João.md', 'ccc');
    put(vault, 'Registro/2026-01-01.md', 'diário');
    put(vault, 'Clientes/Registro/nota.md', 'uma pasta chamada Registro mais abaixo é uma pasta comum');
    put(vault, '.obsidian/app.md', 'oculto');
    put(vault, '.oculta.md', 'oculto');
    put(vault, 'foto.png', 'não é nota');
    put(vault, 'LEIA.MD', 'maiúsculas');
  });

  test('lists the Markdown notes with path, title, folder and size, in alphabetical order', async () => {
    const list = await notes.listNotes(vault);
    assert.deepEqual(list.map((n) => n.path), ['Clientes/Antigos/João.md', 'Clientes/Marta.md', 'Clientes/Registro/nota.md', 'LEIA.MD', 'Preços.md']);
    const marta = list.find((n) => n.title === 'Marta');
    assert.deepEqual({ folder: marta.folder, size: marta.size, title: marta.title }, { folder: 'Clientes', size: 2, title: 'Marta' });
    assert.equal(list.find((n) => n.path === 'Preços.md').folder, '');
    assert.equal(list.find((n) => n.path === 'LEIA.MD').title, 'LEIA');
    for (const n of list) assert.ok(Number.isInteger(n.modified) && n.modified > 0);
  });

  test('the diary is hidden unless asked for, and only the one at the top', async () => {
    assert.equal((await notes.listNotes(vault)).some((n) => n.path.startsWith('Registro/')), false);
    assert.equal((await notes.listNotes(vault, true)).some((n) => n.path === 'Registro/2026-01-01.md'), true);
  });

  test('a vault that does not exist yet is an empty list', async () => {
    assert.deepEqual(await notes.listNotes(path.join(vault, 'nao-existe')), []);
  });
});

describe('readNote and backlinks', () => {
  const { vault } = newVault();
  before(() => {
    put(vault, 'Preços.md', '# Preços\nBolo: 30 reais\n');
    put(vault, 'Cardápio.md', 'Primeira linha sem link.\nOs valores estão em [[Preços]], confira antes de responder.\nÚltima linha.');
    put(vault, 'Clientes/Marta.md', 'Marta sempre pergunta dos [[preços|valores]] e da [[Entrega#Taxa]].');
    put(vault, 'Registro/2026-01-01.md', '- 10:00 **lupa** leu [[Preços]]');
    put(vault, 'Sem link.md', 'Fala de preços mas não liga para a nota.');
    put(vault, 'Longa.md', `${'x'.repeat(400)} [[Preços]] ${'y'.repeat(400)}`);
    put(vault, 'Parecidas.md', 'Ver [[Preços antigos]] no arquivo.\nA tabela atual é [[Preços]].');
    put(vault, 'Espaço.md', 'Primeira linha.\nLink com espaço: [[ Preços ]].');
    put(vault, 'Código.md', 'Exemplo de sintaxe:\n```\n[[Preços]]\n```\n');
    put(vault, 'Exemplo e link.md', 'Escreva `[[Preços]]` para ligar.\nA tabela de verdade: [[Preços]].');
    put(vault, 'Emoji.md', `${'🎉'.repeat(89)}a🎉 [[Preços]] ${'y'.repeat(400)}`);
  });

  test('returns the text, the title and when it was changed', async () => {
    const note = await notes.readNote(vault, 'Preços.md');
    assert.equal(note.title, 'Preços');
    assert.equal(note.path, 'Preços.md');
    assert.equal(note.text, '# Preços\nBolo: 30 reais\n');
    assert.ok(Number.isInteger(note.modified));
  });

  test('the path is always reported with forward slashes', async () => {
    assert.equal((await notes.readNote(vault, 'Clientes\\Marta.md')).path, 'Clientes/Marta.md');
  });

  test('a note that does not exist, or a path outside the vault, reads as null', async () => {
    assert.equal(await notes.readNote(vault, 'Fantasma.md'), null);
    assert.equal(await notes.readNote(vault, '../Preços.md'), null);
    assert.equal(await notes.readNote(vault, 'Preços.txt'), null);
    assert.equal(await notes.readNote(vault, ''), null);
  });

  test('lists the notes that link here, whatever the case, alias or section, diary included', async () => {
    const back = (await notes.readNote(vault, 'Preços.md')).backlinks.map((b) => b.path);
    for (const expected of ['Cardápio.md', 'Clientes/Marta.md', 'Registro/2026-01-01.md', 'Longa.md', 'Parecidas.md', 'Espaço.md']) assert.ok(back.includes(expected), `${expected} in ${back}`);
    assert.equal(back.includes('Sem link.md'), false, 'a mention without [[ ]] is not a link');
    assert.equal(back.includes('Preços.md'), false, 'a note is not its own backlink');
  });

  test('the excerpt is the whole line that holds the link', async () => {
    const back = (await notes.readNote(vault, 'Preços.md')).backlinks;
    assert.equal(back.find((b) => b.path === 'Cardápio.md').excerpt, 'Os valores estão em [[Preços]], confira antes de responder.');
    assert.equal(back.find((b) => b.path === 'Clientes/Marta.md').excerpt, 'Marta sempre pergunta dos [[preços|valores]] e da [[Entrega#Taxa]].');
    assert.equal(back.find((b) => b.path === 'Clientes/Marta.md').title, 'Marta');
  });

  test('a long line is cut at 180 characters', async () => {
    const back = (await notes.readNote(vault, 'Preços.md')).backlinks;
    assert.equal(back.find((b) => b.path === 'Longa.md').excerpt.length, 180);
  });

  test('the excerpt shows the line that links here, not a line linking to a note with a longer name', async () => {
    // The line is found by looking for "[[preços", which also matches "[[Preços antigos]]" one line above.
    const back = (await notes.readNote(vault, 'Preços.md')).backlinks;
    assert.equal(back.find((b) => b.path === 'Parecidas.md').excerpt, 'A tabela atual é [[Preços]].');
  });

  test('the excerpt is right when the link has spaces inside the brackets', async () => {
    const back = (await notes.readNote(vault, 'Preços.md')).backlinks;
    assert.equal(back.find((b) => b.path === 'Espaço.md').excerpt, 'Link com espaço: [[ Preços ]].');
  });

  test('a link shown as code is not a backlink', async () => {
    const back = (await notes.readNote(vault, 'Preços.md')).backlinks.map((b) => b.path);
    assert.equal(back.includes('Código.md'), false);
  });

  test('the excerpt is the line with the real link, not the line that shows it as code', async () => {
    const back = (await notes.readNote(vault, 'Preços.md')).backlinks;
    assert.equal(back.find((b) => b.path === 'Exemplo e link.md').excerpt, 'A tabela de verdade: [[Preços]].');
  });

  test('the cut of a long excerpt never splits an emoji in half', async () => {
    const back = (await notes.readNote(vault, 'Preços.md')).backlinks;
    const { excerpt } = back.find((b) => b.path === 'Emoji.md');
    assert.equal(excerpt, `${'🎉'.repeat(89)}a`);
    assert.ok(excerpt.isWellFormed() && excerpt.length <= 180);
  });

  test('a note nobody links to has no backlinks', async () => {
    assert.deepEqual((await notes.readNote(vault, 'Sem link.md')).backlinks, []);
  });

  test('at most 30 backlinks are returned', async () => {
    const v = newVault().vault;
    put(v, 'Alvo.md', 'alvo');
    for (let i = 0; i < 40; i++) put(v, `n${String(i).padStart(2, '0')}.md`, `liga para [[Alvo]] ${i}`);
    assert.equal((await notes.readNote(v, 'Alvo.md')).backlinks.length, 30);
  });
});

describe('writeNote', () => {
  test('creates the note and the folders above it', async () => {
    const { vault } = newVault();
    const result = await notes.writeNote(vault, 'Clientes/2026/Marta.md', 'Olá, Marta');
    assert.equal(result.ok, true);
    assert.ok(Number.isInteger(result.modified));
    assert.equal(readFileSync(path.join(vault, 'Clientes', '2026', 'Marta.md'), 'utf8'), 'Olá, Marta');
  });

  test('text is written as UTF-8 exactly as given', async () => {
    const { vault } = newVault();
    const text = '# Ação\r\n\r\n- [ ] café ☕\n- preço: R$ 30,00\n\u0000fim';
    await notes.writeNote(vault, 'Nota.md', text);
    assert.equal(readFileSync(path.join(vault, 'Nota.md'), 'utf8'), text);
    assert.equal((await notes.readNote(vault, 'Nota.md')).text, text);
  });

  test('an invalid path is refused with a message in the language of the owner, and nothing is written', async () => {
    const { root, vault } = newVault();
    for (const [locale, message] of [['pt', 'caminho inválido'], ['en', 'invalid path'], ['es', 'ruta inválida']]) {
      i18n.setLocale(locale);
      for (const rel of ['../fora.md', 'nota.txt', '.oculta.md', '']) {
        const result = await notes.writeNote(vault, rel, 'x');
        assert.equal(typeof result.error, 'string');
        assert.ok(result.error.trim() && !('ok' in result));
        if (locale === 'pt') assert.equal(result.error, message);
        else assert.notEqual(result.error, 'caminho inválido', `${locale}: translated`);
      }
    }
    assert.deepEqual(readdirSync(vault), []);
    assert.deepEqual(readdirSync(root), ['vault'], 'nothing appeared next to the vault');
  });

  test('saving over a note that changed on disk since it was opened is refused', async () => {
    const { vault } = newVault();
    const first = await notes.writeNote(vault, 'Nota.md', 'versão do editor');
    // A bot writes the file later than the moment the editor loaded it.
    const later = new Date(first.modified + 60_000);
    writeFileSync(path.join(vault, 'Nota.md'), 'versão do bot');
    utimesSync(path.join(vault, 'Nota.md'), later, later);
    const result = await notes.writeNote(vault, 'Nota.md', 'edição do dono', first.modified);
    assert.equal(result.conflict, true);
    assert.equal(result.modified, first.modified + 60_000);
    assert.equal(readFileSync(path.join(vault, 'Nota.md'), 'utf8'), 'versão do bot', 'the text of the bot is not lost');
  });

  test('saving from the version that is on disk goes through', async () => {
    const { vault } = newVault();
    const first = await notes.writeNote(vault, 'Nota.md', 'um');
    const second = await notes.writeNote(vault, 'Nota.md', 'dois', first.modified);
    assert.equal(second.ok, true);
    assert.equal(readFileSync(path.join(vault, 'Nota.md'), 'utf8'), 'dois');
  });

  test('the owner can force the save after seeing the conflict', async () => {
    const { vault } = newVault();
    const first = await notes.writeNote(vault, 'Nota.md', 'um');
    const later = new Date(first.modified + 60_000);
    utimesSync(path.join(vault, 'Nota.md'), later, later);
    const forced = await notes.writeNote(vault, 'Nota.md', 'decisão do dono', first.modified, true);
    assert.equal(forced.ok, true);
    assert.equal(readFileSync(path.join(vault, 'Nota.md'), 'utf8'), 'decisão do dono');
  });

  test('a new note never conflicts, whatever base the editor sends', async () => {
    const { vault } = newVault();
    assert.equal((await notes.writeNote(vault, 'Nova.md', 'x', 12345)).ok, true);
  });

  test('a note named like a Windows device is a normal note for the app', { skip: !WINDOWS && 'Windows only' }, async () => {
    const { vault } = newVault();
    for (const name of ['CON.md', 'NUL.md', 'aux.md', 'COM1.md', 'LPT1.md']) {
      assert.equal((await notes.writeNote(vault, name, `texto de ${name}`)).ok, true, name);
      assert.equal((await notes.readNote(vault, name)).text, `texto de ${name}`, name);
    }
    assert.equal((await notes.listNotes(vault)).length, 5);
    assert.equal(existsSync(path.join(vault, 'NUL.md')), true);
  });
});
