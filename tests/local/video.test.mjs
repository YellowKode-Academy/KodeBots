// make_video with the real FFmpeg. Skipped, with the reason, on a computer that does not have it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { solidPng, startServer, tempDir, toneWav } from './client.mjs';
import { findProgram } from '../../server/local/media.mjs';

const ffmpeg = findProgram('ffmpeg');
const ffprobe = findProgram('ffprobe');
const skip = !ffmpeg ? 'FFmpeg is not installed on this computer' : !ffprobe ? 'ffprobe was not found beside FFmpeg' : false;

/** What ffprobe says about a file: its streams and its length in seconds. */
function probe(file) {
  const res = spawnSync(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate,duration:format=duration', '-of', 'json', file], { encoding: 'utf8', windowsHide: true });
  assert.equal(res.status, 0, res.stderr);
  const json = JSON.parse(res.stdout);
  return { streams: json.streams, seconds: Number(json.format.duration), video: json.streams.find((s) => s.codec_type === 'video'), audio: json.streams.find((s) => s.codec_type === 'audio') };
}

const savedPath = (text) => /: (.+\.mp4)$/m.exec(text)?.[1];

describe('make_video', { skip }, () => {
  let s;
  let cwd;
  before(async () => {
    cwd = tempDir();
    fs.writeFileSync(path.join(cwd, 'azul.png'), await solidPng(640, 360, [30, 100, 220]));
    fs.writeFileSync(path.join(cwd, 'vermelho 100%.png'), await solidPng(300, 500, [220, 40, 40]));
    // A PNG wearing the wrong ending: what the file is decides, not its name.
    fs.writeFileSync(path.join(cwd, 'verde.jpg'), await solidPng(200, 200, [30, 180, 60]));
    fs.writeFileSync(path.join(cwd, 'quebrada.png'), (await solidPng(64, 64, [1, 2, 3])).subarray(0, 40));
    fs.writeFileSync(path.join(cwd, 'tom.wav'), toneWav(3.2));
    s = startServer({ cwd });
    await s.initialize();
  });
  after(() => s?.close());

  test('two images share the length of the narration: vertical 1080x1920, H.264, yuv420p, with sound', async () => {
    const res = await s.call('make_video', { images: [{ file: 'azul.png' }, { file: 'vermelho 100%.png' }], audio: 'tom.wav', output: 'prova.mp4' }, { timeoutMs: 120_000 });
    assert.equal(res.isError, false, res.text);
    assert.match(res.text, /Duration: 3\.2 seconds/);
    assert.match(res.text, /Size: 1080x1920/);
    const file = savedPath(res.text);
    assert.equal(file, path.join(cwd, 'prova.mp4'));
    const info = probe(file);
    assert.equal(info.video.codec_name, 'h264');
    assert.equal(info.video.width, 1080);
    assert.equal(info.video.height, 1920);
    assert.equal(info.video.pix_fmt, 'yuv420p');
    assert.equal(info.video.r_frame_rate, '30/1');
    assert.equal(info.audio.codec_name, 'aac');
    assert.ok(Math.abs(info.seconds - 3.2) < 0.15, `length ${info.seconds}`);
    assert.ok(Math.abs(Number(info.audio.duration) - 3.2) < 0.15, `sound length ${info.audio.duration}`);
  });

  test('the same name again does not replace the first video', async () => {
    const first = fs.readFileSync(path.join(cwd, 'prova.mp4'));
    const res = await s.call('make_video', { images: ['azul.png'], output: 'prova.mp4', seconds_per_image: 1 }, { timeoutMs: 120_000 });
    assert.equal(res.isError, false, res.text);
    assert.equal(savedPath(res.text), path.join(cwd, 'prova-2.mp4'));
    assert.deepEqual(fs.readFileSync(path.join(cwd, 'prova.mp4')), first);
    assert.equal(fs.readdirSync(cwd).some((f) => f.includes('.partial')), false, 'no work file is left behind');
  });

  test('horizontal, no sound, a time for each image, a file in a new folder', async () => {
    const res = await s.call(
      'make_video',
      { images: [{ file: 'azul.png', seconds: 1.5 }, { file: 'verde.jpg', seconds: 0.5 }, 'vermelho 100%.png'], output: 'videos/semana/h.mp4', orientation: 'horizontal', seconds_per_image: 1 },
      { timeoutMs: 120_000 },
    );
    assert.equal(res.isError, false, res.text);
    const info = probe(path.join(cwd, 'videos', 'semana', 'h.mp4'));
    assert.equal(info.video.width, 1920);
    assert.equal(info.video.height, 1080);
    assert.equal(info.video.pix_fmt, 'yuv420p');
    assert.equal(info.audio, undefined);
    assert.ok(Math.abs(info.seconds - 3) < 0.15, `length ${info.seconds}`);
  });

  test('images that last longer than the narration: the video keeps going in silence', async () => {
    const res = await s.call('make_video', { images: [{ file: 'azul.png', seconds: 3 }, { file: 'verde.jpg', seconds: 2 }], audio: 'tom.wav', output: 'longo.mp4' }, { timeoutMs: 120_000 });
    assert.equal(res.isError, false, res.text);
    const info = probe(path.join(cwd, 'longo.mp4'));
    assert.ok(Math.abs(info.seconds - 5) < 0.15, `length ${info.seconds}`);
    assert.ok(info.audio);
  });

  test('the picture is fitted with bars, not cut or stretched', async () => {
    const res = await s.call('make_video', { images: ['azul.png'], output: 'barras.mp4', seconds_per_image: 1 }, { timeoutMs: 120_000 });
    assert.equal(res.isError, false, res.text);
    // One frame as raw RGB: the top is the black bar, the middle is the blue image.
    const raw = spawnSync(ffmpeg, ['-v', 'error', '-i', path.join(cwd, 'barras.mp4'), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 16 * 1024 * 1024, windowsHide: true });
    assert.equal(raw.status, 0);
    assert.equal(raw.stdout.length, 1080 * 1920 * 3);
    const pixel = (x, y) => [...raw.stdout.subarray((y * 1080 + x) * 3, (y * 1080 + x) * 3 + 3)];
    const [tr, tg, tb] = pixel(540, 100);
    assert.ok(tr < 20 && tg < 20 && tb < 20, `top bar is black, got ${[tr, tg, tb]}`);
    const [r, g, b] = pixel(540, 960);
    assert.ok(Math.abs(r - 30) < 25 && Math.abs(g - 100) < 25 && Math.abs(b - 220) < 25, `centre keeps the colour, got ${[r, g, b]}`);
    // 640x360 scaled to the 1080 width is 1080x607.5: rows 656 to 1263 or so.
    assert.ok(pixel(540, 640).every((v) => v < 20), 'just above the image is still bar');
    assert.ok(pixel(540, 680)[2] > 150, 'just inside the image is blue');
  });

  test('a damaged image is named in the answer, quickly', async () => {
    const started = Date.now();
    const res = await s.call('make_video', { images: ['azul.png', 'quebrada.png'], output: 'ruim.mp4', seconds_per_image: 1 }, { timeoutMs: 120_000 });
    assert.equal(res.isError, true);
    assert.match(res.text, /not an image that can be opened: .*quebrada\.png/);
    assert.ok(Date.now() - started < 30_000);
    assert.equal(fs.existsSync(path.join(cwd, 'ruim.mp4')), false);
    assert.equal(fs.readdirSync(cwd).some((f) => f.includes('.partial')), false);
  });

  test('a sound file that is not sound is refused', async () => {
    fs.writeFileSync(path.join(cwd, 'falso.mp3'), 'not sound');
    const res = await s.call('make_video', { images: ['azul.png'], audio: 'falso.mp3', output: 'x.mp4' }, { timeoutMs: 120_000 });
    assert.equal(res.isError, true);
    assert.match(res.text, /could not be read as audio or video: falso\.mp3/);
  });
});
