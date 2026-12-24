// The whole studio with the real models: speak, transcribe what was spoken, describe an image
// and build a video from images plus narration.
//
// These tests run only where the studio was prepared; elsewhere each one is skipped with the
// reason. The models are read from KODEBOTS_MEDIA_TEST_MODELS (a "models" folder) or, without
// it, from the owner's ~/.kodebots/models. They are only read: every file the tests write goes
// to temporary folders, and the data folder the server sees is a temporary one too.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { SERVER, solidPng, startServer, tempDir } from './client.mjs';
import { findProgram } from '../../server/local/media.mjs';

const MODELS = process.env.KODEBOTS_MEDIA_TEST_MODELS || path.join(homedir(), '.kodebots', 'models');
const env = { KODEBOTS_MEDIA_MODELS: MODELS };

// Ask the server itself what is ready, the same way the app does.
const probeHome = tempDir();
const probed = spawnSync(process.execPath, [SERVER, '--status', '--json'], { env: { ...process.env, ...env, KODEBOTS_HOME: probeHome, KODEBOTS_LOCALE: 'en' }, encoding: 'utf8', windowsHide: true, timeout: 120_000 });
let abilities = null;
try {
  abilities = JSON.parse(probed.stdout).abilities;
} catch {
  abilities = null;
}
const why = (name) => (!abilities ? 'the status of the local studio could not be read' : abilities[name].ready ? false : `not prepared on this computer: ${abilities[name].message}`);
const skipSpeak = why('speak');
const skipTranscribe = why('transcribe');
const skipVision = why('describe_image');
const skipVideo = why('make_video');
const ffprobe = findProgram('ffprobe');

const SENTENCES = {
  pt: 'Bom dia! O seu pedido já saiu para entrega e chega hoje à tarde.',
  es: 'Buenos días. Su pedido ya salió del almacén y llegará mañana por la mañana.',
  en: 'Good morning. Your order has left the warehouse and will arrive tomorrow afternoon.',
};

/** Words without accents, case or punctuation, to compare what was said with what was heard. */
const words = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);

function similarity(original, heard) {
  const want = words(original);
  const got = words(heard);
  return want.filter((w) => got.includes(w)).length / want.length;
}

const field = (text, label) => new RegExp(`^${label}: (.+)$`, 'm').exec(text)?.[1];
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;

function streams(file) {
  const res = spawnSync(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,pix_fmt,duration:format=duration', '-of', 'json', file], { encoding: 'utf8', windowsHide: true });
  assert.equal(res.status, 0, res.stderr);
  const json = JSON.parse(res.stdout);
  return { seconds: Number(json.format.duration), video: json.streams.find((x) => x.codec_type === 'video'), audio: json.streams.find((x) => x.codec_type === 'audio') };
}

describe('voice and transcription, there and back', { skip: skipSpeak || skipTranscribe }, () => {
  let s;
  let cwd;
  const spoken = {};
  before(async () => {
    cwd = tempDir();
    s = startServer({ cwd, env });
    await s.initialize();
  });
  after(() => s?.close());

  for (const lang of ['pt', 'es', 'en']) {
    test(`${lang}: a sentence is spoken and comes back as the same text`, async (t) => {
      let started = Date.now();
      const speak = await s.call('speak', { text: SENTENCES[lang], output: `fala-${lang}.wav`, language: lang }, { timeoutMs: 300_000 });
      t.diagnostic(`speak ${lang}: ${seconds(Date.now() - started)}`);
      assert.equal(speak.isError, false, speak.text);
      const file = field(speak.text, 'Audio saved');
      assert.equal(file, path.join(cwd, `fala-${lang}.wav`));
      const length = Number(field(speak.text, 'Duration').split(' ')[0]);
      assert.ok(length > 2.5 && length < 12, `a sentence of this size takes a few seconds, got ${length}`);
      assert.equal(fs.readFileSync(file).toString('latin1', 0, 4), 'RIFF');
      // 24 kHz, 16 bits, mono: the size of the file tells the length.
      assert.ok(Math.abs((fs.statSync(file).size - 44) / 48000 - length) < 0.1);
      spoken[lang] = { file, length };

      started = Date.now();
      const heard = await s.call('transcribe', { file: `fala-${lang}.wav` }, { timeoutMs: 300_000 });
      t.diagnostic(`transcribe ${lang}: ${seconds(Date.now() - started)}`);
      assert.equal(heard.isError, false, heard.text);
      assert.equal(field(heard.text, 'Language'), lang, 'the language was recognised without being told');
      const text = heard.text.split('\n\n').slice(1).join(' ');
      t.diagnostic(`said:  ${SENTENCES[lang]}`);
      t.diagnostic(`heard: ${text}`);
      const score = similarity(SENTENCES[lang], text);
      assert.ok(score >= 0.8, `at least 8 of 10 words come back (${Math.round(score * 100)}%): ${text}`);
    });
  }

  test('another voice, another speed, saved as mp3; the first file is never replaced', { skip: !findProgram('ffmpeg') && 'FFmpeg is not installed on this computer' }, async () => {
    const one = await s.call('speak', { text: SENTENCES.pt, output: 'aviso.mp3', language: 'pt', voice: 'pm_alex', speed: 1.3 }, { timeoutMs: 300_000 });
    assert.equal(one.isError, false, one.text);
    assert.equal(field(one.text, 'Voice'), 'pm_alex');
    const two = await s.call('speak', { text: SENTENCES.pt, output: 'aviso.mp3', language: 'pt' }, { timeoutMs: 300_000 });
    assert.equal(field(two.text, 'Audio saved'), path.join(cwd, 'aviso-2.mp3'));
    assert.ok(Number(field(one.text, 'Duration').split(' ')[0]) < Number(field(two.text, 'Duration').split(' ')[0]), 'faster speech is shorter');
    const head = fs.readFileSync(path.join(cwd, 'aviso.mp3'));
    assert.ok(head.toString('latin1', 0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0), 'it is an mp3');
    assert.equal(fs.readdirSync(cwd).some((f) => f.includes('.partial')), false, 'no work file is left behind');
  });

  test('a long text is spoken piece by piece and reports progress', async (t) => {
    // A natural paragraph on purpose: a text that repeats itself makes Whisper retry and takes five times longer.
    const text =
      'Olá, aqui é da padaria da esquina. Passando para avisar que a encomenda do bolo de aniversário ficou pronta hoje cedo. ' +
      'A loja abre às sete da manhã e fecha às oito da noite, de segunda a sábado. Se preferir, a gente entrega na sua casa por uma pequena taxa. ' +
      'O pagamento pode ser feito em dinheiro, cartão ou transferência. Qualquer dúvida, é só responder esta mensagem.';
    const started = Date.now();
    const res = await s.call('speak', { text, output: 'longo.wav', language: 'pt' }, { timeoutMs: 600_000, meta: { progressToken: 'p-1' } });
    t.diagnostic(`speak ${text.length} characters: ${seconds(Date.now() - started)}`);
    assert.equal(res.isError, false, res.text);
    assert.ok(Number(field(res.text, 'Duration').split(' ')[0]) > 14);
    const progress = s.messages.filter((m) => m.method === 'notifications/progress' && m.params.progressToken === 'p-1');
    assert.ok(progress.length >= 1, 'at least one progress notification');
    for (let i = 1; i < progress.length; i++) assert.ok(progress[i].params.progress > progress[i - 1].params.progress, 'progress only goes up');
    assert.ok(progress.every((m) => m.params.total >= 2), 'the text was cut into more than one piece');

    const startedHearing = Date.now();
    const heard = await s.call('transcribe', { file: 'longo.wav', language: 'pt', output: 'longo.srt' }, { timeoutMs: 600_000 });
    assert.equal(heard.isError, false, heard.text);
    const srt = fs.readFileSync(path.join(cwd, 'longo.srt'), 'utf8');
    assert.match(srt, /^1\n00:00:00,\d{3} --> 00:00:\d\d,\d{3}\n\S/);
    assert.ok(similarity('padaria esquina encomenda bolo aniversário pronta loja abre fecha segunda sábado entrega casa pequena taxa pagamento dinheiro cartão transferência dúvida responder mensagem', srt) >= 0.8, srt);
    t.diagnostic(`transcribe ${field(heard.text, 'Duration')} of speech: ${seconds(Date.now() - startedHearing)}`);
    assert.match(heard.text, /\[00:00:\d\d,\d{3} --> /, 'the answer carries the times too');
  });

  test('images plus the narration become a video as long as the narration', { skip: skipVideo || (!ffprobe && 'ffprobe was not found beside FFmpeg') }, async (t) => {
    assert.ok(spoken.pt, 'the Portuguese narration exists');
    fs.writeFileSync(path.join(cwd, 'tela-1.png'), await solidPng(1280, 720, [25, 118, 210]));
    fs.writeFileSync(path.join(cwd, 'tela-2.png'), await solidPng(720, 1280, [56, 142, 60]));
    const started = Date.now();
    const res = await s.call('make_video', { images: [{ file: 'tela-1.png' }, { file: 'tela-2.png' }], audio: 'fala-pt.wav', output: 'evidencia.mp4' }, { timeoutMs: 300_000 });
    t.diagnostic(`make_video: ${seconds(Date.now() - started)}`);
    assert.equal(res.isError, false, res.text);
    const info = streams(path.join(cwd, 'evidencia.mp4'));
    assert.equal(info.video.codec_name, 'h264');
    assert.equal(`${info.video.width}x${info.video.height}`, '1080x1920');
    assert.equal(info.video.pix_fmt, 'yuv420p');
    assert.equal(info.audio.codec_name, 'aac');
    assert.ok(Math.abs(info.seconds - spoken.pt.length) < 0.2, `video ${info.seconds} s, narration ${spoken.pt.length} s`);
    assert.ok(Math.abs(Number(info.video.duration) - spoken.pt.length) < 0.2);
    assert.ok(Math.abs(Number(info.audio.duration) - spoken.pt.length) < 0.2);

    // And the sound inside the video is still the narration.
    const heard = await s.call('transcribe', { file: 'evidencia.mp4', language: 'pt' }, { timeoutMs: 300_000 });
    assert.equal(heard.isError, false, heard.text);
    assert.ok(similarity(SENTENCES.pt, heard.text) >= 0.8, heard.text);
  });
});

describe('describing an image with the local vision model', { skip: skipVision }, () => {
  const fonts = ['C:\\Windows\\Fonts\\arialbd.ttf', '/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'];
  const font = fonts.find((f) => fs.existsSync(f));
  const ffmpeg = findProgram('ffmpeg');

  test('pt: a red image is called red, in Portuguese', async (t) => {
    const cwd = tempDir();
    fs.writeFileSync(path.join(cwd, 'cor.png'), await solidPng(320, 240, [225, 25, 25]));
    const s = startServer({ cwd, env: { ...env, KODEBOTS_LOCALE: 'pt' } });
    try {
      await s.initialize();
      const started = Date.now();
      const res = await s.call('describe_image', { file: 'cor.png', question: 'De que cor é esta imagem?' }, { timeoutMs: 600_000 });
      t.diagnostic(`describe_image: ${seconds(Date.now() - started)}`);
      t.diagnostic(`answer: ${res.text}`);
      assert.equal(res.isError, false, res.text);
      assert.match(res.text, /vermelh/i);
    } finally {
      await s.close();
    }
  });

  for (const [locale, hint] of [['pt', /pedido|vermelh|ret[âa]ngulo|quadrado|texto/i], ['es', /pedido|rojo|rect[áa]ngulo|cuadrado|texto/i], ['en', /order|red|rectangle|square|text/i]]) {
    test(`${locale}: large text and a shape are read from the image`, { skip: !ffmpeg || !font ? 'needs FFmpeg and a font to draw the test image' : false }, async (t) => {
      const cwd = tempDir();
      // drawtext wants the colon of "C:" escaped and forward slashes.
      const fontArg = font.replace(/\\/g, '/').replace(':', '\\:');
      const made = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=1000x600', '-vf', `drawbox=x=60:y=330:w=300:h=200:color=red:t=fill,drawtext=fontfile='${fontArg}':text='PEDIDO 4721':fontsize=110:fontcolor=black:x=60:y=90`, '-frames:v', '1', path.join(cwd, 'pedido.png')], { encoding: 'utf8', windowsHide: true });
      assert.equal(made.status, 0, made.stderr);
      const s = startServer({ cwd, env: { ...env, KODEBOTS_LOCALE: locale } });
      try {
        await s.initialize();
        const started = Date.now();
        const res = await s.call('describe_image', { file: 'pedido.png' }, { timeoutMs: 600_000 });
        t.diagnostic(`describe_image: ${seconds(Date.now() - started)}`);
        t.diagnostic(`answer: ${res.text.replace(/\s+/g, ' ')}`);
        assert.equal(res.isError, false, res.text);
        assert.match(res.text, /4721/, 'the number written on the image is in the answer');
        assert.match(res.text, hint, 'the answer is in the language of the owner');
      } finally {
        await s.close();
      }
    });
  }
});
