import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { startApp } from './helpers/app.mjs';

let app;
before(async () => {
  app = await startApp();
});
after(() => app.close());

test('a fresh install answers in English and creates its data folder', async () => {
  const { status, json } = await app.api('GET', 'state');
  assert.equal(status, 200);
  assert.equal(json.settings.locale, 'en');
  assert.ok(json.bots.length >= 4, 'the starter bots are there');
  assert.ok(existsSync(path.join(app.home, 'vault')), 'the notebook folder exists');
});

test('project modules load through the same helper', async () => {
  const { buildSettings } = await app.load('/shared/build.ts');
  assert.equal(typeof buildSettings, 'function');
});
