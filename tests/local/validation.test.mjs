// What the tools answer when something is wrong or not ready. No model, no download:
// the data folder is empty and the programs are played by paths chosen here.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { NOWHERE, solidPng, startServer, tempDir, toneWav } from './client.mjs';

// Any existing file counts as "uv is installed"; with no model in the data folder it is never run.
const FAKE_UV = process.execPath;
const CLOSED = 'http://127.0.0.1:9';

describe('bad input is explained, never executed', () => {
  let s;
  let cwd;
  before(async () => {
    cwd = tempDir();
    fs.writeFileSync(path.join(cwd, 'foto.png'), await solidPng(8, 8, [200, 30, 30]));
    fs.writeFileSync(path.join(cwd, 'som.wav'), toneWav(0.2));
    fs.writeFileSync(path.join(cwd, 'nota.txt'), 'not media');
    fs.writeFileSync(path.join(cwd, 'falsa.png'), 'this is not a picture');
    s = startServer({ cwd, env: { KODEBOTS_UV: FAKE_UV, KODEBOTS_FFMPEG: NOWHERE, KODEBOTS_OLLAMA_URL: CLOSED } });
    await s.initialize();
  });
  after(() => s.close());

  const refuses = async (tool, args, pattern) => {
    const res = await s.call(tool, args);
    assert.equal(res.isError, true, `${tool} ${JSON.stringify(args)} should be refused, got: ${res.text}`);
    assert.match(res.text, pattern);
  };

  test('speak: missing, wrong and oversized fields', async () => {
    await refuses('speak', { output: 'a.wav' }, /"text" is missing/);
    await refuses('speak', { text: 'Hello.' }, /"output" is missing/);
    await refuses('speak', { text: 42, output: 'a.wav' }, /"text" must be text/);
    await refuses('speak', { text: '   \n ', output: 'a.wav' }, /no text to read/);
    await refuses('speak', { text: 'x'.repeat(20001), output: 'a.wav' }, /too long .*20001.*20000/);
    await refuses('speak', { text: 'Hello.', output: 'a.wav', language: 'klingon' }, /pt \(Portuguese\), en \(English\) or es \(Spanish\)/);
    await refuses('speak', { text: 'Hello.', output: 'a.wav', voice: 'darth_vader' }, /no voice called "darth_vader".*af_heart/);
    await refuses('speak', { text: 'Olá.', output: 'a.wav', language: 'pt', voice: 'nope' }, /pf_dora, pm_alex, pm_santa/);
    await refuses('speak', { text: 'Hello.', output: 'a.wav', speed: 5 }, /"speed" must be a number between 0.5 and 2/);
    await refuses('speak', { text: 'Hello.', output: 'a.wav', speed: 'fast' }, /"speed" must be a number/);
    await refuses('speak', { text: 'Hello.', output: 'a.ogg' }, /must end in \.wav, \.mp3/);
    await refuses('speak', { text: 'Hello.', output: 'a.mp3' }, /\.mp3 needs the free program FFmpeg/);
  });

  test('a file can never be written outside the working folder or the data folder', async () => {
    const elsewhere = tempDir();
    const tries = ['../escape.wav', 'a/../../escape.wav', path.join(elsewhere, 'escape.wav'), '/escape.wav', path.join(s.home, 'models', 'escape.wav')];
    // A backslash only separates folders on Windows; elsewhere it is an ordinary character.
    if (process.platform === 'win32') tries.push('..\\escape.wav', 'C:\\Windows\\Temp\\escape.wav', 'D:escape.wav');
    for (const output of tries) await refuses('speak', { text: 'Hello.', output }, /only be saved inside the bot's folder or the KodeBots data folder/);
    await refuses('transcribe', { file: 'som.wav', output: '../escape.txt' }, /only be saved inside/);
    await refuses('transcribe', { file: 'som.wav', output: 'legenda.exe' }, /must end in \.txt, \.srt/);
    await refuses('make_video', { images: ['foto.png'], output: '../escape.mp4' }, /only be saved inside/);
    await refuses('make_video', { images: ['foto.png'], output: 'video.avi' }, /must end in \.mp4/);
    await refuses('speak', { text: 'Hello.', output: 'con.wav' }, /not a valid file name/);
    assert.equal(fs.existsSync(path.join(elsewhere, 'escape.wav')), false);
    assert.equal(fs.existsSync(path.join(path.dirname(cwd), 'escape.wav')), false);
    assert.equal(fs.existsSync(path.join(path.dirname(cwd), 'escape.txt')), false);
  });

  test('transcribe: the file must exist and be audio or video', async () => {
    await refuses('transcribe', {}, /"file" is missing/);
    await refuses('transcribe', { file: 'nao-existe.mp3' }, /File not found: nao-existe\.mp3/);
    await refuses('transcribe', { file: 'nota.txt' }, /not accepted here: nota\.txt/);
    await refuses('transcribe', { file: 'som.wav', language: '12' }, /two-letter code, such as pt, en or es/);
    await refuses('transcribe', { file: 'som.wav', language: 'klingon!' }, /two-letter code/);
  });

  test('describe_image: the file must exist and really be an image', async () => {
    await refuses('describe_image', {}, /"file" is missing/);
    await refuses('describe_image', { file: 'nao-existe.png' }, /File not found/);
    await refuses('describe_image', { file: 'som.wav' }, /not accepted here/);
    await refuses('describe_image', { file: 'falsa.png' }, /not an image that can be opened/);
    await refuses('describe_image', { file: 'foto.png', question: 7 }, /"question" must be text/);
  });

  test('make_video: images, times and orientation are checked before anything runs', async () => {
    await refuses('make_video', { output: 'v.mp4' }, /at least one image/);
    await refuses('make_video', { images: [], output: 'v.mp4' }, /at least one image/);
    await refuses('make_video', { images: 'foto.png', output: 'v.mp4' }, /at least one image/);
    await refuses('make_video', { images: Array.from({ length: 61 }, () => 'foto.png'), output: 'v.mp4' }, /Too many images \(61/);
    await refuses('make_video', { images: ['foto.png', 'sumiu.png'], output: 'v.mp4' }, /File not found: sumiu\.png/);
    await refuses('make_video', { images: [{ file: 'foto.png', seconds: -1 }], output: 'v.mp4' }, /"seconds" must be a number/);
    await refuses('make_video', { images: [{ seconds: 2 }], output: 'v.mp4' }, /"file" is missing/);
    await refuses('make_video', { images: ['falsa.png'], output: 'v.mp4' }, /not an image that can be opened/);
    await refuses('make_video', { images: ['foto.png'], output: 'v.mp4', orientation: 'diagonal' }, /"vertical" or "horizontal"/);
    await refuses('make_video', { images: ['foto.png'], audio: 'nota.txt', output: 'v.mp4' }, /not accepted here: nota\.txt/);
    await refuses('make_video', { images: ['foto.png'], output: 'v.mp4' }, /free program called FFmpeg, which is not installed/);
    assert.deepEqual(fs.readdirSync(cwd).sort(), ['falsa.png', 'foto.png', 'nota.txt', 'som.wav'], 'nothing was created');
  });
});

describe('--workdir names the folder file names are read against', () => {
  test('files are found in that folder and can only be saved there, wherever the server started', async () => {
    const started = tempDir();
    const bot = tempDir();
    fs.writeFileSync(path.join(bot, 'som.wav'), toneWav(0.2));
    const s = startServer({ cwd: started, args: ['--workdir', bot], env: { KODEBOTS_UV: FAKE_UV, KODEBOTS_FFMPEG: NOWHERE, KODEBOTS_OLLAMA_URL: CLOSED } });
    try {
      await s.initialize();
      // Found, so the answer is about the missing model and not about a missing file.
      const heard = await s.call('transcribe', { file: 'som.wav' });
      assert.equal(heard.isError, true);
      assert.match(heard.text, /Transcription is not ready/);
      const inside = await s.call('speak', { text: 'Hello.', output: path.join(bot, 'voz.wav') });
      assert.match(inside.text, /voice is not ready/);
      const outside = await s.call('speak', { text: 'Hello.', output: path.join(started, 'voz.wav') });
      assert.match(outside.text, /only be saved inside the bot's folder or the KodeBots data folder/);
    } finally {
      await s.close();
    }
  });
});

describe('not ready yet: the owner is told what to do, in their language, and nothing is downloaded', () => {
  const expected = {
    en: { speak: /voice is not ready.*Connections → Local studio.*Prepare.*about 404 MB/, transcribe: /Transcription is not ready.*Prepare.*about 586 MB/, uv: /free program called uv, which is not installed/, ollama: /Ollama/ },
    es: { speak: /La voz todavía no está lista.*Conexiones → Estudio local.*Preparar.*unos 404 MB/, transcribe: /La transcripción todavía no está lista.*Preparar.*unos 586 MB/, uv: /programa gratuito llamado uv, que no está instalado/, ollama: /Ollama/ },
    pt: { speak: /A voz ainda não está pronta.*Conexões → Estúdio local.*Preparar.*cerca de 404 MB/, transcribe: /A transcrição ainda não está pronta.*Preparar.*cerca de 586 MB/, uv: /programa gratuito chamado uv, que não está instalado/, ollama: /Ollama/ },
  };

  for (const locale of ['en', 'es', 'pt']) {
    test(`missing models, in ${locale}`, async () => {
      const cwd = tempDir();
      fs.writeFileSync(path.join(cwd, 'som.wav'), toneWav(0.2));
      const s = startServer({ cwd, env: { KODEBOTS_LOCALE: locale, KODEBOTS_UV: FAKE_UV, KODEBOTS_OLLAMA_URL: CLOSED } });
      try {
        await s.initialize();
        const speak = await s.call('speak', { text: 'Bom dia.', output: 'voz.wav' });
        assert.equal(speak.isError, true);
        assert.match(speak.text, expected[locale].speak);
        const transcribe = await s.call('transcribe', { file: 'som.wav' });
        assert.equal(transcribe.isError, true);
        assert.match(transcribe.text, expected[locale].transcribe);
        assert.deepEqual(fs.readdirSync(cwd), ['som.wav'], 'no file appeared');
        assert.deepEqual(fs.readdirSync(s.home), [], 'the data folder is untouched: nothing was downloaded');
      } finally {
        await s.close();
      }
    });

    test(`missing uv, in ${locale}`, async () => {
      const s = startServer({ env: { KODEBOTS_LOCALE: locale, KODEBOTS_UV: NOWHERE, KODEBOTS_OLLAMA_URL: CLOSED } });
      try {
        await s.initialize();
        const speak = await s.call('speak', { text: 'Bom dia.', output: 'voz.wav' });
        assert.equal(speak.isError, true);
        assert.match(speak.text, expected[locale].uv);
      } finally {
        await s.close();
      }
    });
  }

  test('the status tool lists the four abilities and what each one needs', async () => {
    const s = startServer({ env: { KODEBOTS_LOCALE: 'pt', KODEBOTS_UV: NOWHERE, KODEBOTS_FFMPEG: NOWHERE, KODEBOTS_OLLAMA_URL: CLOSED } });
    try {
      await s.initialize();
      const res = await s.call('status');
      assert.equal(res.isError, false);
      assert.match(res.text, /Estúdio local neste computador/);
      assert.match(res.text, /Voz \(texto para áudio\): não está pronto.*uv/);
      assert.match(res.text, /Transcrição .*: não está pronto/);
      assert.match(res.text, /Imagens .*: não está pronto.*Ollama/);
      assert.match(res.text, /Vídeo .*: não está pronto.*FFmpeg/);
    } finally {
      await s.close();
    }
  });
});

describe('describe_image against a stand-in for Ollama', () => {
  let ollama;
  let url;
  let models = [];
  let chats = [];
  let pulls = 0;
  let slow = false;
  let aborted = 0;

  before(async () => {
    ollama = http.createServer((req, res) => {
      let body = '';
      req.on('data', (d) => {
        body += d;
      });
      req.on('end', () => {
        const json = (obj, status = 200) => {
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(obj));
        };
        if (req.url === '/api/version') return json({ version: '0.0.0-test' });
        if (req.url === '/api/tags') return json({ models });
        if (req.url === '/api/pull') {
          pulls++;
          return json({ status: 'success' });
        }
        if (req.url === '/api/chat') {
          chats.push(JSON.parse(body));
          if (slow) {
            res.on('close', () => {
              if (!res.writableEnded) aborted++;
            });
            return undefined; // never answers: the client has to give up
          }
          return json({ model: 'gemma3:4b', message: { role: 'assistant', content: '  Uma placa vermelha com o texto PEDIDO 4721.  ' }, done: true });
        }
        return json({ error: 'not found' }, 404);
      });
    });
    await new Promise((resolve) => ollama.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${ollama.address().port}`;
  });
  after(() => new Promise((resolve) => {
    ollama.closeAllConnections();
    ollama.close(resolve);
  }));

  const withServer = async (locale, fn) => {
    const cwd = tempDir();
    fs.writeFileSync(path.join(cwd, 'foto.png'), await solidPng(16, 16, [220, 20, 20]));
    const s = startServer({ cwd, env: { KODEBOTS_LOCALE: locale, KODEBOTS_OLLAMA_URL: url, KODEBOTS_UV: FAKE_UV } });
    try {
      await s.initialize();
      await fn(s, cwd);
    } finally {
      await s.close();
    }
  };

  for (const [locale, pattern] of [['en', /Reading images is not ready.*Prepare.*about 3\.4 GB/], ['es', /lectura de imágenes todavía no está lista.*Preparar.*unos 3,4 GB/], ['pt', /leitura de imagens ainda não está pronta.*Preparar.*cerca de 3,4 GB/]]) {
    test(`model not downloaded, in ${locale}: asks the owner and does not pull it`, () =>
      withServer(locale, async (s) => {
        models = [];
        chats = [];
        const res = await s.call('describe_image', { file: 'foto.png' });
        assert.equal(res.isError, true);
        assert.match(res.text, pattern);
        assert.equal(pulls, 0, 'a tool call never starts a download');
        assert.equal(chats.length, 0);
      }));
  }

  test('with the model present, the image goes to the local model and the answer comes back', () =>
    withServer('pt', async (s, cwd) => {
      models = [{ name: 'gemma3:4b', model: 'gemma3:4b' }];
      chats = [];
      const res = await s.call('describe_image', { file: 'foto.png', question: 'O que está escrito?' });
      assert.equal(res.isError, false, res.text);
      assert.equal(res.text, 'Uma placa vermelha com o texto PEDIDO 4721.');
      assert.equal(chats.length, 1);
      const sent = chats[0];
      assert.equal(sent.model, 'gemma3:4b');
      assert.equal(sent.stream, false);
      assert.equal(sent.messages[0].role, 'system');
      assert.match(sent.messages[0].content, /português do Brasil/);
      assert.equal(sent.messages[1].content, 'O que está escrito?');
      assert.equal(sent.messages[1].images.length, 1);
      assert.deepEqual(Buffer.from(sent.messages[1].images[0], 'base64'), fs.readFileSync(path.join(cwd, 'foto.png')));

      const general = await s.call('describe_image', { file: path.join(cwd, 'foto.png') });
      assert.equal(general.isError, false);
      assert.match(chats[1].messages[1].content, /Descreva esta imagem/);
      assert.equal(pulls, 0);
    }));

  test('the answer language follows the owner: Spanish and English', async () => {
    models = [{ name: 'gemma3:4b', model: 'gemma3:4b' }];
    for (const [locale, system, question] of [['es', /Responde siempre en español/, /Describe esta imagen/], ['en', /Always answer in English/, /Describe this image/]]) {
      await withServer(locale, async (s) => {
        chats = [];
        await s.call('describe_image', { file: 'foto.png' });
        assert.match(chats[0].messages[0].content, system);
        assert.match(chats[0].messages[1].content, question);
      });
    }
  });

  test('a cancelled call is stopped and gets no answer', () =>
    withServer('en', async (s) => {
      models = [{ name: 'gemma3:4b', model: 'gemma3:4b' }];
      chats = [];
      slow = true;
      try {
        const answered = [];
        s.request('tools/call', { name: 'describe_image', arguments: { file: 'foto.png' } }, { id: 'slow-1', timeoutMs: 60_000 }).then((m) => answered.push(m), () => {});
        // Wait until the question reached the stand-in, then cancel.
        for (let i = 0; i < 100 && chats.length === 0; i++) await new Promise((r) => setTimeout(r, 50));
        assert.equal(chats.length, 1);
        s.notify('notifications/cancelled', { requestId: 'slow-1', reason: 'the owner pressed stop' });
        for (let i = 0; i < 100 && aborted === 0; i++) await new Promise((r) => setTimeout(r, 50));
        assert.equal(aborted, 1, 'the request to the model was dropped');
        assert.deepEqual((await s.request('ping')).result, {});
        await new Promise((r) => setTimeout(r, 300));
        assert.equal(answered.length, 0, 'no answer for a cancelled request');
        assert.equal(s.lines.some((l) => l.includes('slow-1')), false);
      } finally {
        slow = false;
      }
    }));

  test('images are never sent to another machine', async () => {
    const cwd = tempDir();
    fs.writeFileSync(path.join(cwd, 'foto.png'), await solidPng(8, 8, [0, 0, 255]));
    const s = startServer({ cwd, env: { KODEBOTS_OLLAMA_URL: 'http://ollama.example.com:11434' } });
    try {
      await s.initialize();
      const res = await s.call('describe_image', { file: 'foto.png' });
      assert.equal(res.isError, true);
      assert.match(res.text, /must be on this computer/);
    } finally {
      await s.close();
    }
  });

  test('Ollama closed: the owner is asked to open it', async () => {
    const cwd = tempDir();
    fs.writeFileSync(path.join(cwd, 'foto.png'), await solidPng(8, 8, [0, 0, 255]));
    const s = startServer({ cwd, env: { KODEBOTS_OLLAMA_URL: CLOSED } });
    try {
      await s.initialize();
      const res = await s.call('describe_image', { file: 'foto.png' });
      assert.equal(res.isError, true);
      assert.match(res.text, /Ollama/);
    } finally {
      await s.close();
    }
  });
});
