// scripts/check-i18n.mjs (`npm run i18n`): lists the texts wrapped in t('...') that have no
// English or Spanish translation. It has to come out clean on the project, and it has to be
// able to fail, otherwise a clean run means nothing.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'check-i18n.mjs');
const check = (cwd, args = []) => {
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', SCRIPT, ...args], { cwd, encoding: 'utf8', timeout: 60_000 });
  return { code: r.status, out: r.stdout ?? '', err: r.stderr ?? '' };
};

/** A tiny project with the same layout, so the checker can be shown a tree with mistakes. */
function fakeProject({ source, en, es, html = '<html><body></body></html>' }) {
  const root = mkdtempSync(path.join(tmpdir(), 'kodebots-unit-i18n-'));
  for (const dir of ['src/locales/en', 'src/locales/es', 'server', 'shared/locales']) mkdirSync(path.join(root, dir), { recursive: true });
  writeFileSync(path.join(root, 'src', 'tela.ts'), source);
  writeFileSync(path.join(root, 'src', 'locales', 'en', 'tela.ts'), `export default ${JSON.stringify(en)};\n`);
  writeFileSync(path.join(root, 'src', 'locales', 'es', 'tela.ts'), `export default ${JSON.stringify(es)};\n`);
  writeFileSync(path.join(root, 'index.html'), html);
  return root;
}

describe('on the project', () => {
  const r = check(ROOT);

  test('exits 0: every text has its English and Spanish translation', () => {
    assert.equal(r.code, 0, `${r.out.split('\n').filter((l) => /MISSING|SLOT|\$\{/.test(l)).slice(0, 20).join('\n')}\n${r.err}`);
  });

  test('reports the two languages complete, with a believable number of texts', () => {
    for (const locale of ['en', 'es']) {
      const m = new RegExp(`^${locale}: (\\d+)/(\\d+) translated$`, 'm').exec(r.out);
      assert.ok(m, `no summary line for ${locale}:\n${r.out.slice(0, 300)}`);
      assert.equal(m[1], m[2], `${locale}: ${m[1]} of ${m[2]}`);
      assert.ok(Number(m[2]) > 800, `${locale}: only ${m[2]} texts were found, the scan is probably broken`);
    }
    assert.equal(/MISSING|SLOT .* lost|\$\{/.test(r.out), false);
  });

  test('can be limited to one file', () => {
    const one = check(ROOT, ['src/md.ts']);
    assert.equal(one.code, 0, one.out);
    const total = Number(/^en: \d+\/(\d+) translated$/m.exec(one.out)?.[1]);
    assert.ok(total >= 1 && total < 20, `src/md.ts has a handful of texts, found ${total}`);
  });
});

describe('on a tree with mistakes', () => {
  test('a clean tree passes', () => {
    const root = fakeProject({
      source: `import { t } from './i18n';\nexport const a = t('Salvar');\nexport const b = t("Olá, {nome}!", { nome: 'x' });\n`,
      en: { Salvar: 'Save', 'Olá, {nome}!': 'Hello, {nome}!' },
      es: { Salvar: 'Guardar', 'Olá, {nome}!': '¡Hola, {nome}!' },
    });
    const r = check(root);
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /^en: 2\/2 translated$/m);
    assert.match(r.out, /^es: 2\/2 translated$/m);
  });

  test('a text without translation fails, naming the text, the file and the language', () => {
    const root = fakeProject({ source: `export const a = t('Salvar');\nexport const b = t('Excluir a nota');\n`, en: { Salvar: 'Save', 'Excluir a nota': 'Delete the note' }, es: { Salvar: 'Guardar' } });
    const r = check(root);
    assert.equal(r.code, 1);
    assert.match(r.out, /^en: 2\/2 translated$/m);
    assert.match(r.out, /^es: 1\/2 translated$/m);
    assert.match(r.out, /MISSING \(src\/tela\.ts\): "Excluir a nota"/);
  });

  test('a slot lost in the translation fails', () => {
    const root = fakeProject({ source: `export const a = t('Faltam {n} tarefas', { n: 2 });\n`, en: { 'Faltam {n} tarefas': 'Tasks left' }, es: { 'Faltam {n} tarefas': 'Faltan {n} tareas' } });
    const r = check(root);
    assert.equal(r.code, 1);
    assert.match(r.out, /SLOT \{n\} lost in en: "Faltam \{n\} tarefas"/);
    assert.equal(/lost in es/.test(r.out), false);
  });

  test('a value glued into the text with ${} fails, because that text can never be looked up', () => {
    const root = fakeProject({ source: 'const n = 2;\nexport const a = t(`Faltam ${n} tarefas`);\n', en: {}, es: {} });
    const r = check(root);
    assert.equal(r.code, 1);
    assert.match(r.out, /src\/tela\.ts: t\(\) with \$\{\.\.\.\} inside the text/);
  });

  test('tr(locale, ...) and the fixed text of index.html are checked too', () => {
    const root = fakeProject({
      source: `export const a = tr(locale, 'tarefa pequena');\nexport const b = tr(settings.locale, 'tarefa média');\n`,
      en: { 'tarefa pequena': 'small task' },
      es: { 'tarefa pequena': 'tarea pequeña', 'tarefa média': 'tarea mediana', Projetos: 'Proyectos', 'Tela cheia': 'Pantalla completa' },
      html: '<html><body><button data-t title="Tela cheia">Projetos</button><p>sem marca, não conta</p></body></html>',
    });
    const r = check(root);
    assert.equal(r.code, 1);
    assert.match(r.out, /^es: 4\/4 translated$/m);
    assert.match(r.out, /^en: 1\/4 translated$/m);
    for (const text of ['tarefa média', 'Projetos', 'Tela cheia']) assert.ok(r.out.includes(`"${text}"`), text);
    assert.equal(r.out.includes('sem marca'), false);
  });

  test('tr() with the language written as text is read correctly', () => {
    const root = fakeProject({ source: `export const a = tr('en', 'tarefa pequena');\n`, en: { 'tarefa pequena': 'small task' }, es: { 'tarefa pequena': 'tarea pequeña' } });
    const r = check(root);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /^en: 1\/1 translated$/m);
  });

  test('with the language written as text, the text after it is the one that needs a translation', () => {
    const root = fakeProject({
      source: 'export const a = tr("es", "tarefa média");\nexport const b = tr(`pt`, \'tarefa grande\', { n: 1 });\nexport const c = tr( \'en\' , \'tarefa pequena\');\nexport const d = tr(\'en\', escolha());\n',
      en: { 'tarefa pequena': 'small task', 'tarefa média': 'medium task' },
      es: { 'tarefa pequena': 'tarea pequeña', 'tarefa média': 'tarea mediana', 'tarefa grande': 'tarea grande' },
    });
    const r = check(root);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /^es: 3\/3 translated$/m);
    assert.match(r.out, /^en: 2\/3 translated$/m);
    assert.match(r.out, /MISSING \(src\/tela\.ts\): "tarefa grande"/);
    assert.equal(/MISSING[^\n]*"(en|es|pt)"/.test(r.out), false, 'the name of a language is never taken for a text');
  });

  test('a short text that happens to be the name of a language is still checked in t()', () => {
    const root = fakeProject({ source: `export const a = t('es', { n: 1 });\nexport const b = t('pt');\n`, en: { es: 'is', pt: 'pt' }, es: { pt: 'pt' } });
    const r = check(root);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /^en: 2\/2 translated$/m);
    assert.match(r.out, /MISSING \(src\/tela\.ts\): "es"/);
  });

  test('texts inside the dictionaries themselves are not scanned as source', () => {
    const root = fakeProject({ source: `export const a = t('Salvar');\n`, en: { Salvar: "Save with t('isto não é fonte')" }, es: { Salvar: 'Guardar' } });
    assert.equal(check(root).code, 0);
  });

  test('a text shown on the screen needs its translation in the screen dictionary, not only in the server one', () => {
    const root = fakeProject({ source: `export const a = t('Aviso da tela');\n`, en: {}, es: {} });
    for (const locale of ['en', 'es']) writeFileSync(path.join(root, 'shared', 'locales', `server.${locale}.ts`), `export default ${JSON.stringify({ 'Aviso da tela': 'x' })};\n`);
    const r = check(root);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /MISSING \(src\/tela\.ts\): "Aviso da tela".*only in the server dictionary/);
  });

  test('a text the server writes needs its translation in the server dictionary, not only in the screen one', () => {
    const root = fakeProject({ source: `export const a = 1;\n`, en: { 'Aviso do servidor': 'x' }, es: { 'Aviso do servidor': 'x' } });
    writeFileSync(path.join(root, 'server', 'api.ts'), `export const b = t('Aviso do servidor');\n`);
    const r = check(root);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /MISSING \(server\/api\.ts\): "Aviso do servidor".*only in the screen dictionary/);
  });
});
