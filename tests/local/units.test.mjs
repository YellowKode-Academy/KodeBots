// The pure parts of the local media studio, loaded as a module (importing it starts nothing).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { tempDir } from './client.mjs';

const home = tempDir();
process.env.KODEBOTS_HOME = home;
delete process.env.KODEBOTS_MEDIA_MODELS;
const media = await import('../../server/local/media.mjs');
const { splitSentences, planDurations, toSrt, resolveOutput, resolveInput, claim, writeNew, msg, humanSize, ToolError, VOICES, TOOLS, TEXT, languageCode } = media;

test('a long text is cut into pieces of whole sentences', () => {
  const sentence = 'O pedido saiu hoje cedo e chega amanhã à tarde.';
  const text = Array.from({ length: 40 }, () => sentence).join(' ');
  const chunks = splitSentences(text);
  assert.ok(chunks.length > 5, 'many pieces');
  for (const c of chunks) {
    assert.ok(c.length <= 220, `piece within the limit: ${c.length}`);
    assert.ok(c.endsWith('.'), 'a piece ends where a sentence ends');
  }
  assert.equal(chunks.join(' '), text, 'nothing is lost or reordered');
});

test('a sentence longer than the limit is cut at a comma or a space, never inside a word', () => {
  const words = Array.from({ length: 120 }, (_, i) => `palavra${i}`).join(' ');
  const chunks = splitSentences(`${words}.`);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(c.length <= 220);
  assert.equal(chunks.join(' '), `${words}.`);
  const one = splitSentences('x'.repeat(1000));
  assert.equal(one.join(''), 'x'.repeat(1000), 'a text with no spaces still comes through whole');
});

test('short abbreviations and line breaks are handled', () => {
  assert.deepEqual(splitSentences('  '), []);
  assert.deepEqual(splitSentences('Olá.\n\nTudo bem?'), ['Olá. Tudo bem?']);
  const long = 'a'.repeat(205);
  const chunks = splitSentences(`${long} Sr. João chegou.`);
  assert.ok(!chunks.some((c) => c.endsWith('Sr.')), 'no piece ends in "Sr."');
});

test('image times: shared over the narration, fixed, or the default', () => {
  assert.deepEqual(planDurations([{}, {}], null, 3), [3, 3]);
  assert.deepEqual(planDurations([{ seconds: 1 }, {}], null, 2.5), [1, 2.5]);
  assert.deepEqual(planDurations([{}, {}, {}], 9), [3, 3, 3]);
  assert.deepEqual(planDurations([{ seconds: 2 }, {}, {}], 10), [2, 4, 4]);
  // Fixed times shorter than the narration: the last image waits for it to end.
  assert.deepEqual(planDurations([{ seconds: 2 }, { seconds: 2 }], 10), [2, 8]);
  // Fixed times longer than the narration are kept.
  assert.deepEqual(planDurations([{ seconds: 5 }, { seconds: 5 }], 4), [5, 5]);
  // No room left for the free image: it still gets a visible moment.
  assert.deepEqual(planDurations([{ seconds: 10 }, {}], 4), [10, 0.5]);
});

test('subtitles come out in SRT form', () => {
  const srt = toSrt([
    { start: 0, end: 2.5, text: 'Bom dia.' },
    { start: 3661.25, end: 3662, text: 'Até logo.' },
  ]);
  assert.equal(srt, '1\n00:00:00,000 --> 00:00:02,500\nBom dia.\n\n2\n01:01:01,250 --> 01:01:02,000\nAté logo.\n');
});

test('a new file can only go inside the working folder or the data folder', () => {
  const cwd = tempDir();
  assert.equal(resolveOutput('voz.wav', ['.wav', '.mp3'], cwd), path.join(cwd, 'voz.wav'));
  assert.equal(resolveOutput('voz', ['.wav', '.mp3'], cwd), path.join(cwd, 'voz.wav'), 'the ending is added when missing');
  assert.equal(resolveOutput(path.join('a', 'b', 'voz.MP3'), ['.wav', '.mp3'], cwd), path.join(cwd, 'a', 'b', 'voz.MP3'));
  assert.ok(fs.existsSync(path.join(cwd, 'a', 'b')), 'the folder is created');
  assert.equal(resolveOutput(path.join(home, 'vault', 'voz.wav'), ['.wav'], cwd), path.join(home, 'vault', 'voz.wav'), 'the data folder is allowed');

  const outside = [
    '../fora.wav',
    path.join('..', '..', 'fora.wav'),
    path.join(tempDir(), 'fora.wav'),
    path.join('a', '..', '..', 'fora.wav'),
    path.join(home, 'models', 'kokoro', 'x.wav'),
    path.join(home, 'models', 'x.wav'),
  ];
  for (const name of outside) assert.throws(() => resolveOutput(name, ['.wav'], cwd), ToolError, name);
  for (const name of ['voz.exe', 'voz.wav.bat', 'settings.json', 'voz.txt']) assert.throws(() => resolveOutput(name, ['.wav', '.mp3'], cwd), ToolError, name);
  for (const name of ['con.wav', 'NUL.wav', 'a?.wav', 'a*.wav', 'x .wav', '.wav']) assert.throws(() => resolveOutput(name, ['.wav'], cwd), ToolError, name);
});

test('a link inside the working folder cannot lead a new file outside', (t) => {
  const cwd = tempDir();
  const elsewhere = tempDir();
  try {
    fs.symlinkSync(elsewhere, path.join(cwd, 'atalho'), 'junction');
  } catch {
    return t.skip('this system does not allow creating links here');
  }
  assert.throws(() => resolveOutput(path.join('atalho', 'x.wav'), ['.wav'], cwd), ToolError);
  assert.equal(fs.readdirSync(elsewhere).length, 0);
});

test('an existing file is never replaced: the new one gets a number', () => {
  const cwd = tempDir();
  const target = path.join(cwd, 'voz.wav');
  const make = (text) => {
    const partial = path.join(cwd, `.work-${Math.random()}.partial.wav`);
    fs.writeFileSync(partial, text);
    return partial;
  };
  assert.equal(claim(make('one'), target), target);
  assert.equal(claim(make('two'), target), path.join(cwd, 'voz-2.wav'));
  assert.equal(claim(make('three'), target), path.join(cwd, 'voz-3.wav'));
  assert.equal(fs.readFileSync(target, 'utf8'), 'one');
  assert.equal(fs.readFileSync(path.join(cwd, 'voz-3.wav'), 'utf8'), 'three');
  assert.deepEqual(fs.readdirSync(cwd).sort(), ['voz-2.wav', 'voz-3.wav', 'voz.wav'], 'no work file is left behind');

  const txt = path.join(cwd, 'texto.txt');
  assert.equal(writeNew(txt, 'a'), txt);
  assert.equal(writeNew(txt, 'b'), path.join(cwd, 'texto-2.txt'));
  assert.equal(fs.readFileSync(txt, 'utf8'), 'a');
});

test('an input must exist and be of an accepted kind', () => {
  const cwd = tempDir();
  fs.writeFileSync(path.join(cwd, 'nota.txt'), 'x');
  assert.throws(() => resolveInput('nao-existe.png', ['.png'], cwd), /not found/i);
  assert.throws(() => resolveInput('nota.txt', ['.png'], cwd), /not accepted/i);
  assert.throws(() => resolveInput('.', ['.png'], cwd), ToolError);
  assert.equal(resolveInput('nota.txt', ['.txt'], cwd), path.join(cwd, 'nota.txt'));
});

test('every sentence exists in the three languages with the same blanks', () => {
  const keys = Object.keys(TEXT.en);
  assert.ok(keys.length > 50, 'the dictionary was found');
  const blanks = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const locale of ['es', 'pt']) {
    assert.deepEqual(Object.keys(TEXT[locale]).sort(), [...keys].sort(), `${locale} has the same sentences as English`);
    for (const key of keys) {
      assert.equal(blanks(TEXT[locale][key]), blanks(TEXT.en[key]), `${key} has the same blanks in ${locale}`);
      if (!['no', 'setup.usage'].includes(key)) assert.notEqual(TEXT[locale][key], TEXT.en[key], `${key} is translated to ${locale}`);
    }
  }
  // Every sentence the code asks for exists.
  const source = fs.readFileSync(new URL('../../server/local/media.mjs', import.meta.url), 'utf8');
  for (const m of source.matchAll(/msg\('([\w.]+)'/g)) assert.ok(keys.includes(m[1]), `msg('${m[1]}') has a sentence`);
  for (const key of ['ok.speak', 'ok.transcribe', 'ok.describe_image', 'ok.make_video', 'ability.speak', 'ability.transcribe', 'ability.describe_image', 'ability.make_video']) assert.ok(keys.includes(key), key);
});

test('values are filled in literally, whatever they contain', () => {
  assert.equal(msg('file.missing', { path: "a$&b$'c$`d" }, 'en'), "File not found: a$&b$'c$`d");
  assert.equal(msg('prepare.speak', { size: '404 MB' }, 'pt').includes('404 MB'), true);
  assert.equal(humanSize(3_350_272_259, 'en'), '3.4 GB');
  assert.equal(humanSize(3_350_272_259, 'pt'), '3,4 GB');
  assert.equal(humanSize(353_719_767, 'es'), '354 MB');
});

test('a language can be written in the usual ways', () => {
  for (const [raw, code] of [['pt', 'pt'], ['PT-BR', 'pt'], ['pt_br', 'pt'], ['Portuguese', 'pt'], ['português', 'pt'], ['en-US', 'en'], ['English', 'en'], ['es', 'es'], ['es-419', 'es'], ['Español', 'es'], ['fr', 'fr']]) {
    assert.equal(languageCode(raw), code, raw);
  }
  for (const raw of ['', '12', 'p', 'the language', 'x'.repeat(30)]) assert.equal(languageCode(raw), null, raw);
});

test('each language has a default voice and the tools are the five promised', () => {
  assert.equal(VOICES.pt[0], 'pf_dora');
  assert.equal(VOICES.es[0], 'ef_dora');
  assert.equal(VOICES.en[0], 'af_heart');
  assert.deepEqual(TOOLS.map((t) => t.name), ['speak', 'transcribe', 'describe_image', 'make_video', 'status']);
});
