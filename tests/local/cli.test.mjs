// The command line the app calls: --status --json and --setup. Nothing is downloaded here:
// the programs are "not installed" or the address is refused before any transfer starts.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { describe, test } from 'node:test';
import { NOWHERE, SERVER, tempDir } from './client.mjs';

function cli(args, env = {}) {
  return new Promise((resolve) => {
    const home = env.KODEBOTS_HOME ?? tempDir();
    const child = spawn(process.execPath, [SERVER, ...args], { cwd: tempDir(), env: { ...process.env, KODEBOTS_LOCALE: 'en', ...env, KODEBOTS_HOME: home }, windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    child.once('exit', (code) => resolve({ code, stdout, stderr, home }));
  });
}

const NOTHING = { KODEBOTS_UV: NOWHERE, KODEBOTS_FFMPEG: NOWHERE, KODEBOTS_OLLAMA_URL: 'http://127.0.0.1:9' };

describe('--status --json', () => {
  test('one JSON object saying what is ready and how much is left to download', async () => {
    const res = await cli(['--status', '--json'], NOTHING);
    assert.equal(res.code, 0);
    assert.equal(res.stdout.trim().split('\n').length, 1, 'a single line');
    const status = JSON.parse(res.stdout);
    assert.equal(status.ok, true);
    assert.equal(status.locale, 'en');
    assert.equal(status.home, res.home);
    assert.ok(status.models.startsWith(res.home));
    assert.deepEqual(status.programs.uv, { found: false, path: null });
    assert.deepEqual(status.programs.ffmpeg, { found: false, path: null });
    assert.equal(status.programs.ollama.running, false);
    assert.equal(status.programs.ollama.url, 'http://127.0.0.1:9');
    assert.deepEqual(Object.keys(status.abilities), ['speak', 'transcribe', 'describe_image', 'make_video']);

    const { speak, transcribe, describe_image: vision, make_video: video } = status.abilities;
    for (const a of [speak, transcribe, vision, video]) {
      assert.equal(a.ready, false);
      assert.equal(typeof a.message, 'string');
      assert.ok(Array.isArray(a.missing) && a.missing.length > 0);
      assert.ok(Array.isArray(a.items));
      assert.equal(typeof a.downloadBytes, 'number');
    }
    assert.equal(speak.setup, 'speak');
    assert.deepEqual(speak.missing, ['uv', 'packages', 'model']);
    assert.deepEqual(speak.items.map((i) => i.id), ['packages', 'kokoro-v1.0.onnx', 'voices-v1.0.bin']);
    assert.equal(speak.items[1].bytes, 325505369);
    assert.equal(speak.items[2].bytes, 28214398);
    assert.equal(speak.downloadBytes, speak.items.reduce((n, i) => n + i.remaining, 0));
    assert.deepEqual(speak.voices, { pt: 'pf_dora', en: 'af_heart', es: 'ef_dora' });
    assert.deepEqual(speak.formats, ['.wav']);
    assert.equal(transcribe.setup, 'transcribe');
    assert.deepEqual(transcribe.items.map((i) => i.id), ['packages', 'config.json', 'tokenizer.json', 'vocabulary.txt', 'model.bin']);
    assert.equal(transcribe.items[4].bytes, 483546902);
    assert.equal(vision.setup, 'vision');
    assert.equal(vision.items[0].id, 'gemma3:4b');
    assert.equal(vision.downloadBytes, 3350272259);
    assert.equal(video.setup, null);
    assert.deepEqual(video.missing, ['ffmpeg']);
    assert.equal(video.downloadBytes, 0);
    assert.deepEqual(fs.readdirSync(res.home), [], 'asking for the status creates nothing');
  });

  test('a download that stopped halfway counts only what is left', async () => {
    const home = tempDir();
    const dir = `${home}/models/kokoro`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${dir}/voices-v1.0.bin.partial`, Buffer.alloc(1_000_000));
    const res = await cli(['--status', '--json'], { ...NOTHING, KODEBOTS_HOME: home });
    const voices = JSON.parse(res.stdout).abilities.speak.items[2];
    assert.equal(voices.present, false);
    assert.equal(voices.remaining, 28214398 - 1_000_000);
  });

  test('the messages follow the language and the plain form is for people', async () => {
    const pt = JSON.parse((await cli(['--status', '--json'], { ...NOTHING, KODEBOTS_LOCALE: 'pt' })).stdout);
    assert.equal(pt.locale, 'pt');
    assert.match(pt.abilities.make_video.message, /FFmpeg, que não está instalado/);
    const es = await cli(['--status'], { ...NOTHING, KODEBOTS_LOCALE: 'es-MX' });
    assert.match(es.stdout, /Estudio local en esta computadora/);
    assert.match(es.stdout, /Video .*: no está listo/);
  });
});

describe('--workdir', () => {
  test('a folder that does not exist stops the server with a reason, and nothing on stdout', async () => {
    const res = await cli(['--workdir', NOWHERE]);
    assert.equal(res.code, 2);
    assert.equal(res.stdout, '');
    assert.match(res.stderr, /--workdir: cannot use/);
  });

  test('the folder name itself is required', async () => {
    const res = await cli(['--workdir', '--status']);
    assert.equal(res.code, 2);
    assert.equal(res.stdout, '');
  });
});

describe('--setup', () => {
  const lines = (out) => out.trim().split('\n').map((l) => JSON.parse(l));

  test('an unknown target is refused without doing anything', async () => {
    const res = await cli(['--setup', 'everything'], NOTHING);
    assert.equal(res.code, 2);
    assert.equal(res.stdout, '');
    assert.match(res.stderr, /--setup speak\|transcribe\|vision\|all/);
  });

  test('without uv, the voice setup stops with a clear line and a failing exit code', async () => {
    const res = await cli(['--setup', 'speak'], { ...NOTHING, KODEBOTS_LOCALE: 'pt' });
    assert.equal(res.code, 1);
    const out = lines(res.stdout);
    for (const l of out) {
      assert.equal(typeof l.step, 'string');
      assert.equal(typeof l.done, 'number');
      assert.equal(typeof l.total, 'number');
    }
    assert.deepEqual(out[0], { step: 'speak', done: 0, total: 1, ok: false, error: 'O programa uv não foi encontrado. Instale primeiro e tente de novo.' });
    assert.deepEqual(out[out.length - 1], { step: 'done', done: 0, total: 1, ok: false, failed: ['speak'] });
    assert.deepEqual(fs.readdirSync(res.home), []);
  });

  test('"all" tries the three and reports each one', async () => {
    const res = await cli(['--setup', 'all'], { ...NOTHING, KODEBOTS_OLLAMA_URL: 'http://ollama.example.com:11434' });
    assert.equal(res.code, 1);
    const out = lines(res.stdout);
    assert.deepEqual(out.filter((l) => l.ok === false && l.step !== 'done').map((l) => l.step), ['speak', 'transcribe', 'vision']);
    assert.match(out.find((l) => l.step === 'vision').error, /must be on this computer/);
    assert.deepEqual(out[out.length - 1], { step: 'done', done: 0, total: 3, ok: false, failed: ['speak', 'transcribe', 'vision'] });
  });
});
