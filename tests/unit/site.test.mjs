// The public page as it is published (scripts/build-site.mjs), built here for real into a
// temporary folder: it says the same things in the three languages, asks nothing of any other
// site, and shows of the ready teams only what a visitor should see.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { buildSite, siteTeams } from '../../scripts/build-site.mjs';
import { ROOT, startApp } from '../helpers/app.mjs';

const source = readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');
const LANGS = ['en', 'es', 'pt'];
let vite;
let out;
let TEXTS;
const read = (rel) => readFileSync(path.join(out, rel), 'utf8');

before(async () => {
  out = await buildSite(path.join(mkdtempSync(path.join(tmpdir(), 'kodebots-site-')), 'site'));
  vite = await startApp();
  ({ TEXTS } = await vite.load('/site/texts.ts'));
});
after(() => vite?.close());

describe('the words', () => {
  test('the three languages have the same texts, and none is empty', () => {
    for (const lang of LANGS) {
      assert.deepEqual(Object.keys(TEXTS[lang]).sort(), Object.keys(TEXTS.en).sort(), lang);
      for (const [key, words] of Object.entries(TEXTS[lang])) assert.ok(words.trim(), `${lang}: ${key}`);
    }
  });

  test('the page is written in English before its program starts, with the same words', () => {
    const marked = [...source.matchAll(/data-t="(\w+)"[^>]*>([^<]*)</g)];
    assert.ok(marked.length > 40);
    for (const [, key, words] of marked) assert.equal(words, TEXTS.en[key], key);
    for (const [, key] of source.matchAll(/data-[al]="(\w+)"/g)) assert.ok(TEXTS.en[key], key);
    assert.equal(source.match(/<title>([^<]*)</)[1], TEXTS.en.title);
  });
});

describe('the folder that is published', () => {
  test('it works under any path: every file it names is beside it', () => {
    const html = read('index.html');
    // Films and wallpapers live in the branch of the page, so only the borrowed media is checked.
    const later = /^\.\/media\/(made-of-code|after-hours|the-deadline|teaser)\./;
    for (const [, ref] of html.matchAll(/\s(?:src|href|poster)="([^"]*)"/g)) {
      if (ref.startsWith('#') || ref.startsWith('https://')) continue;
      assert.match(ref, /^\.\//, ref);
      if (!later.test(ref)) assert.ok(existsSync(path.join(out, ref)), ref);
    }
    assert.ok(existsSync(path.join(out, 'game', 'index.html')));
    assert.ok(existsSync(path.join(out, '.nojekyll')));
  });

  test('it loads nothing from another site and sends nothing anywhere', () => {
    const html = read('index.html');
    for (const [, , url] of html.matchAll(/<(script|img|video|iframe|source)\b[^>]*\bsrc="([^"]*)"/g)) assert.doesNotMatch(url, /^(https?:)?\/\//);
    for (const name of readdirSync(path.join(out, 'assets'))) {
      if (name.endsWith('.css')) assert.doesNotMatch(read(`assets/${name}`), /url\(\s*['"]?(https?:)?\/\//);
      if (name.endsWith('.js')) assert.doesNotMatch(read(`assets/${name}`), /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|document\.cookie/);
    }
  });

  test('of the teams it carries names and jobs, never the instructions', async () => {
    const teams = await siteTeams();
    const ids = readdirSync(path.join(ROOT, 'teams'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
    for (const lang of LANGS) {
      assert.deepEqual(teams[lang].map((t) => t.id), ids);
      for (const t of teams[lang]) assert.equal(t.bots.filter((b) => b.boss).length, 1, `${lang}: ${t.id}`);
    }
    const script = readdirSync(path.join(out, 'assets')).filter((n) => n.endsWith('.js')).map((n) => read(`assets/${n}`)).join('');
    const { bots } = JSON.parse(readFileSync(path.join(ROOT, 'teams', ids[0], 'en.json'), 'utf8'));
    assert.ok(script.includes(bots[0].bot.name));
    assert.ok(!script.includes(bots[0].soul.slice(0, 80).split('\n')[0] + '\n') && !script.includes(bots[0].bot.helpers[0].prompt.slice(0, 60)));
  });
});
