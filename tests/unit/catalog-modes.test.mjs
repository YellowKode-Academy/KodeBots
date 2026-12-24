// src/catalog.ts (connections, tools and texts of the Settings) and src/modes.ts (the guided
// starts). Both are data the owner clicks on: a wrong id, a made-up address or a step whose
// file name the server refuses only shows up at run time.
// The modules are loaded with Portuguese as the remembered language, so every text is the
// source text and can be looked up in the English and Spanish dictionaries.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';
import { installFakeDom } from './helpers/fake-dom.mjs';

let app;
let catalog;
let modes;
let build;
let i18n;
before(async () => {
  installFakeDom({ locale: 'pt' });
  app = await startApp();
  i18n = await app.load('/src/i18n.ts');
  catalog = await app.load('/src/catalog.ts');
  modes = await app.load('/src/modes.ts');
  build = await app.load('/shared/build.ts');
});
after(() => app.close());

const slots = (text) => [...new Set(String(text).match(/\{(\w+)\}/g) ?? [])].map((s) => s.slice(1, -1));
const dupes = (list) => list.filter((v, i) => list.indexOf(v) !== i);
const isHttps = (text) => {
  try {
    return new URL(text).protocol === 'https:';
  } catch {
    return false;
  }
};
/** Fails when a Portuguese source text has no English or Spanish translation. */
async function assertTranslated(texts, where) {
  const shared = await app.load('/shared/i18n.ts');
  for (const locale of ['en', 'es']) {
    const untranslated = [];
    for (const text of texts) {
      shared.missing.delete(text);
      shared.tr(locale, text);
      if (shared.missing.has(text)) untranslated.push(text);
      shared.missing.delete(text);
    }
    assert.deepEqual(untranslated.map((s) => s.slice(0, 80)), [], `${where}: no ${locale} translation`);
  }
}
const PLACEHOLDER = /\bTODO\b|\bFIXME\b|\bTBD\b|example\.(com|org|net)|exemplo\.com|localhost|127\.0\.0\.1|0\.0\.0\.0|your[-_ ]|seu[-_]|changeme|lorem|<[^>]+>|xxx/i;
// Shapes of real credentials. A catalog only ever carries {slots}, never a value.
const SECRET = [/sk-[A-Za-z0-9_-]{16,}/, /gh[pousr]_[A-Za-z0-9]{20,}/, /xox[abpr]-[A-Za-z0-9-]{10,}/, /AKIA[0-9A-Z]{16}/, /AIza[0-9A-Za-z_-]{30,}/, /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /Bearer\s+(?!\{)[A-Za-z0-9._~+/-]{12,}/, /\b[0-9a-f]{32,}\b/i, /(?:key|token|secret|password|senha)["']?\s*[:=]\s*["'][A-Za-z0-9+/_-]{16,}["']/i];

/** The entry KodeBots itself resolves to the studio in its own folder. */
const builtIn = (c) => typeof c.command === 'string' && c.command.startsWith('kodebots-media ');

describe('the screen starts in the language the browser remembered', () => {
  test('Portuguese here, so the texts below are the source texts', () => {
    assert.equal(i18n.getLocale(), 'pt');
    assert.equal(i18n.storedLocale(), 'pt');
    assert.equal(document.documentElement.lang, 'pt-BR');
    assert.equal(i18n.t('Salvar'), 'Salvar');
  });
});

describe('catalog of connections', () => {
  test('there is a catalog, and every id is unique and usable as a name', () => {
    assert.ok(catalog.CATALOG.length >= 20, String(catalog.CATALOG.length));
    assert.deepEqual(dupes(catalog.CATALOG.map((c) => c.id)), []);
    for (const c of catalog.CATALOG) assert.match(c.id, /^[a-z][a-z0-9-]{1,39}$/, c.id);
  });

  test('no two entries share a label or an address', () => {
    assert.deepEqual(dupes(catalog.CATALOG.map((c) => c.label)), []);
    assert.deepEqual(dupes(catalog.CATALOG.filter((c) => c.url && !c.url.includes('{')).map((c) => c.url.replace(/\/$/, ''))), []);
    assert.deepEqual(dupes(catalog.CATALOG.filter((c) => c.command).map((c) => c.command)), []);
  });

  test('every entry has the texts the card shows', () => {
    for (const c of catalog.CATALOG) {
      // The studio ships with KodeBots: there is no vendor page to point at.
      for (const key of ['label', 'icon', 'category', 'blurb', ...(builtIn(c) ? [] : ['docs'])]) assert.ok(typeof c[key] === 'string' && c[key].trim(), `${c.id}.${key}`);
      assert.ok(c.blurb.length <= 200, `${c.id}: a blurb is one or two short sentences (${c.blurb.length})`);
      assert.match(c.blurb, /[.!?]$/, `${c.id}: the blurb is a full sentence`);
    }
  });

  test('each connection has exactly what its kind needs: an https address, or a command', () => {
    for (const c of catalog.CATALOG) {
      assert.ok(['http', 'sse', 'stdio'].includes(c.type), `${c.id}: type ${c.type}`);
      if (c.type === 'stdio') {
        assert.ok(c.command?.trim(), `${c.id}: a local connection needs a command`);
        assert.equal(c.url, undefined, `${c.id}: a local connection has no address`);
      } else {
        assert.ok(c.url?.trim(), `${c.id}: a remote connection needs an address`);
        assert.equal(c.command, undefined, `${c.id}: a remote connection has no command`);
        // "{url}" alone means the owner types the address of their own server.
        if (!/^\{\w+\}$/.test(c.url)) assert.ok(isHttps(c.url.replace(/\{\w+\}/g, 'x')), `${c.id}: ${c.url} is not an https address`);
      }
    }
  });

  test('addresses carry no login, no query string with values and no odd port', () => {
    for (const c of catalog.CATALOG.filter((x) => x.url && !/^\{\w+\}$/.test(x.url))) {
      const url = new URL(c.url.replace(/\{\w+\}/g, 'x'));
      assert.equal(url.username + url.password, '', c.id);
      assert.equal(url.port, '', c.id);
      assert.equal(url.hash, '', c.id);
      assert.equal(/[?&][\w-]*(?:key|token|secret|auth)[\w-]*=/i.test(url.search), false, `${c.id}: a credential belongs in a header, not in the address`);
    }
  });

  test('the studio that ships with KodeBots is the only entry without a vendor page', () => {
    const own = catalog.CATALOG.filter(builtIn);
    assert.deepEqual(own.map((c) => c.id), ['estudio']);
    assert.equal(own[0].command, 'kodebots-media --workdir "{botDir}"');
    assert.equal(own[0].type, 'stdio');
    assert.equal(own[0].auth, 'none');
    assert.equal(own[0].docs, '');
    assert.equal(catalog.CATALOG.filter((c) => !c.docs).length, 1);
  });

  test('a local command is one program with arguments, never a shell line', () => {
    for (const c of catalog.CATALOG.filter((x) => x.command && !builtIn(x))) {
      assert.match(c.command, /^(npx -y|uvx|docker run|node) \S/, `${c.id}: ${c.command}`);
      assert.equal(/[;&|<>`$]|\$\(/.test(c.command.replace(/\{\w+\}/g, 'x')), false, `${c.id}: shell characters in the command`);
      assert.ok(c.needs?.trim(), `${c.id}: says what must be installed`);
    }
  });

  test('every documentation and help link is an https page of a real site', () => {
    for (const c of catalog.CATALOG) {
      if (builtIn(c)) continue;
      assert.ok(isHttps(c.docs), `${c.id}: docs ${c.docs}`);
      if (c.help) {
        assert.ok(c.help.text.trim(), `${c.id}: help text`);
        assert.ok(isHttps(c.help.url), `${c.id}: help ${c.help.url}`);
      }
    }
  });

  test('nothing is a placeholder', () => {
    for (const c of catalog.CATALOG) {
      for (const value of [c.url, c.command, c.docs, c.help?.url, c.label, c.id].filter(Boolean)) assert.equal(PLACEHOLDER.test(value.replace(/\{\w+\}/g, '')), false, `${c.id}: ${value}`);
    }
  });

  test('nothing looks like a real credential', () => {
    const text = JSON.stringify([catalog.CATALOG, catalog.RULE_EXAMPLES, catalog.HELPER_PRESETS]);
    for (const shape of SECRET) assert.equal(shape.test(text), false, `matches ${shape}`);
  });

  test('the kind of access matches the fields asked for', () => {
    assert.deepEqual(Object.keys(catalog.AUTH_LABEL).sort(), ['none', 'oauth', 'token']);
    for (const c of catalog.CATALOG) {
      assert.ok(c.auth in catalog.AUTH_LABEL, `${c.id}: auth ${c.auth}`);
      const secretFields = (c.fields ?? []).filter((f) => f.secret);
      if (c.auth === 'token') {
        assert.ok(secretFields.length >= 1, `${c.id}: a token connection asks for the token`);
        assert.ok(c.secrets && Object.keys(c.secrets).length >= 1, `${c.id}: and says where the token goes`);
      } else {
        assert.deepEqual(secretFields.map((f) => f.key), [], `${c.id}: no secret is asked for when the access is ${c.auth}`);
        assert.equal(c.secrets, undefined, `${c.id}: no secret template when the access is ${c.auth}`);
      }
    }
  });

  test('every {slot} in an address, command or header has a field, and every field is used', () => {
    for (const c of catalog.CATALOG) {
      const keys = (c.fields ?? []).map((f) => f.key);
      assert.deepEqual(dupes(keys), [], `${c.id}: repeated field`);
      for (const f of c.fields ?? []) {
        assert.match(f.key, /^[a-z][a-zA-Z0-9]*$/, `${c.id}: field key ${f.key}`);
        assert.ok(f.label?.trim(), `${c.id}.${f.key}: label`);
      }
      const used = new Set([...slots(c.url), ...slots(c.command), ...Object.values(c.secrets ?? {}).flatMap(slots)]);
      for (const slot of used) assert.ok(slot === 'botDir' || keys.includes(slot), `${c.id}: {${slot}} has no field`);
      for (const key of keys) assert.ok(used.has(key), `${c.id}: field "${key}" is asked for and never used`);
    }
  });

  test('a secret only travels in a header or an environment variable', () => {
    // In the address or on the command line it would show in logs, in the process list and in the generated files.
    for (const c of catalog.CATALOG) {
      for (const f of (c.fields ?? []).filter((x) => x.secret)) {
        assert.equal(slots(c.url).includes(f.key), false, `${c.id}: {${f.key}} in the address`);
        assert.equal(slots(c.command).includes(f.key), false, `${c.id}: {${f.key}} on the command line`);
        assert.ok(Object.values(c.secrets ?? {}).some((v) => slots(v).includes(f.key)), `${c.id}: {${f.key}} is not sent anywhere`);
      }
      for (const [name, value] of Object.entries(c.secrets ?? {})) {
        assert.ok(c.type === 'stdio' ? /^[A-Z][A-Z0-9_]*$/.test(name) : /^[A-Za-z][A-Za-z0-9-]*$/.test(name), `${c.id}: "${name}" is not a valid ${c.type === 'stdio' ? 'variable' : 'header'} name`);
        assert.ok(String(value).trim(), `${c.id}: ${name} is empty`);
      }
    }
  });

  test('every text of the catalog has an English and a Spanish translation', async () => {
    const texts = catalog.CATALOG.flatMap((c) => [c.category, c.blurb, c.help?.text, ...(c.fields ?? []).flatMap((f) => [f.label, f.placeholder])]).filter(Boolean);
    await assertTranslated(texts, 'catalog');
  });

  test('categories are few and each is a short label', () => {
    const categories = [...new Set(catalog.CATALOG.map((c) => c.category))];
    assert.ok(categories.length <= 14, categories.join(', '));
    for (const category of categories) assert.ok(category.length <= 30 && !/[.:]$/.test(category), category);
  });
});

describe('tools, automations and switches of the Settings', () => {
  test('every tool is listed once and is a tool Claude Code has', () => {
    const ids = catalog.TOOL_GROUPS.flatMap((g) => g.tools.map((t) => t.id));
    assert.deepEqual(dupes(ids), []);
    assert.deepEqual(ids.filter((id) => !build.BUILTIN_TOOLS.includes(id)), [], 'a switch for a tool that does not exist does nothing');
    assert.deepEqual(dupes(catalog.TOOL_GROUPS.map((g) => g.id)), []);
  });

  test('every built-in tool has an explanation on the screen', (t) => {
    const ids = new Set(catalog.TOOL_GROUPS.flatMap((g) => g.tools.map((tool) => tool.id)));
    const unexplained = build.BUILTIN_TOOLS.filter((id) => !ids.has(id));
    if (unexplained.length) t.diagnostic(`tools without a label on the Settings screen: ${unexplained.join(', ')}`);
    // The tools that can change or send something must never be left without an explanation.
    for (const id of ['Read', 'Glob', 'Grep', 'Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell', 'WebSearch', 'WebFetch', 'Agent']) assert.ok(ids.has(id), id);
  });

  test('each tool has a label, a sentence and a risk level, and the powerful ones are marked', () => {
    for (const g of catalog.TOOL_GROUPS) {
      assert.ok(g.label.trim() && g.icon.trim() && g.tools.length > 0, g.id);
      for (const tool of g.tools) {
        assert.ok(tool.label.trim() && tool.text.trim(), tool.id);
        assert.ok(tool.risk in catalog.RISK_LABEL, `${tool.id}: risk ${tool.risk}`);
      }
    }
    const risk = Object.fromEntries(catalog.TOOL_GROUPS.flatMap((g) => g.tools.map((tool) => [tool.id, tool.risk])));
    for (const id of ['Bash', 'PowerShell']) assert.equal(risk[id], 'power', id);
    for (const id of ['Write', 'Edit', 'NotebookEdit']) assert.notEqual(risk[id], 'read', id);
    for (const id of ['Read', 'Glob', 'Grep']) assert.equal(risk[id], 'read', id);
  });

  test('the ready-made automations on the screen are exactly the ones the server can install', () => {
    assert.deepEqual(catalog.RECIPE_INFO.map((r) => r.id).sort(), Object.keys(build.RECIPES).sort());
    for (const r of catalog.RECIPE_INFO) assert.ok(r.label.trim() && r.text.trim() && r.when.trim() && r.icon.trim(), r.id);
  });

  test('the events and switches on the screen are exactly the ones the settings file accepts', () => {
    assert.deepEqual(Object.keys(catalog.HOOK_EVENT_LABEL).sort(), [...build.HOOK_EVENTS].sort());
    assert.deepEqual(catalog.FLAGS.map((f) => f.id).sort(), [...build.FLAG_KEYS].sort());
    for (const label of Object.values(catalog.HOOK_EVENT_LABEL)) assert.ok(label.trim());
    for (const f of catalog.FLAGS) assert.ok(f.label.trim() && f.text.trim(), f.id);
  });

  test('the five permission modes are explained, and only the one that asks nothing is marked dangerous', () => {
    assert.deepEqual(Object.keys(catalog.MODE_INFO).sort(), ['acceptEdits', 'auto', 'bypassPermissions', 'dontAsk', 'plan']);
    for (const [id, info] of Object.entries(catalog.MODE_INFO)) {
      assert.ok(info.label.trim() && info.text.trim(), id);
      assert.equal(!!info.danger, id === 'bypassPermissions', id);
    }
  });

  test('models and effort levels have unique ids and a label', () => {
    assert.deepEqual(dupes(catalog.MODELS.map((m) => m.id)), []);
    assert.deepEqual(dupes(catalog.EFFORTS.map((e) => e.id)), []);
    for (const m of catalog.MODELS) assert.ok(m.label.trim() && m.text.trim() && /^[a-z-]*$/.test(m.id), m.id);
    for (const e of catalog.EFFORTS) assert.ok(e.label.trim() && /^[a-z]*$/.test(e.id), e.id);
    assert.ok(catalog.MODELS.some((m) => m.id === ''), 'leaving the choice to Claude Code is offered');
    assert.ok(catalog.MODELS.some((m) => m.id === 'kb-auto'), 'the economic automatic choice is offered');
    for (const id of ['haiku', 'sonnet', 'opus']) assert.ok(catalog.MODELS.some((m) => m.id === id), `${id}: the automatic choice can pick it`);
  });

  test('the rule examples are rules Claude Code understands', () => {
    for (const { rule, text } of catalog.RULE_EXAMPLES) {
      assert.match(rule, /^(?:[A-Z][A-Za-z]+\([^()]+\)|mcp__[\w-]+__(?:\*|[\w-]+))$/, rule);
      assert.ok(text.trim(), rule);
      const tool = /^([A-Z][A-Za-z]+)\(/.exec(rule)?.[1];
      if (tool) assert.ok(build.BUILTIN_TOOLS.includes(tool), `${rule}: ${tool} is a tool`);
    }
  });

  test('the ready-made helpers have a name, when to call them and instructions', () => {
    assert.deepEqual(dupes(catalog.HELPER_PRESETS.map((p) => p.name)), []);
    for (const p of catalog.HELPER_PRESETS) {
      assert.ok(p.icon.trim() && p.name.trim(), p.name);
      assert.ok(p.description.length > 20 && p.prompt.length > 80, p.name);
    }
  });

  test('every one of these texts has an English and a Spanish translation', async () => {
    const texts = [
      ...Object.values(catalog.MODE_INFO).flatMap((m) => [m.label, m.text]),
      ...catalog.MODELS.flatMap((m) => [m.text]),
      ...catalog.EFFORTS.map((e) => e.label),
      ...catalog.TOOL_GROUPS.flatMap((g) => [g.label, ...g.tools.flatMap((tool) => [tool.label, tool.text])]),
      ...Object.values(catalog.RISK_LABEL),
      ...catalog.RECIPE_INFO.flatMap((r) => [r.label, r.text, r.when]),
      ...Object.values(catalog.HOOK_EVENT_LABEL),
      ...catalog.FLAGS.flatMap((f) => [f.label, f.text]),
      ...catalog.RULE_EXAMPLES.map((r) => r.text),
      ...catalog.HELPER_PRESETS.flatMap((p) => [p.name, p.description, p.prompt]),
      ...Object.values(catalog.AUTH_LABEL),
    ];
    await assertTranslated(texts, 'settings texts');
  });
});

describe('guided starts ("Começar por um objetivo")', () => {
  // The server only accepts a delivery whose name matches this (server/api.ts, TASK_FILE).
  const TASK_FILE = /^[\w-]+\.[a-z]{2,5}$/;
  // And this is how it finds the file when a task does not name one.
  const SAVE_IN = /[Ss]alve em ([\w-]+\.[a-z]{2,5})\b/;

  test('there are guided starts and each has a unique id', () => {
    assert.ok(modes.MODES.length >= 6, String(modes.MODES.length));
    assert.deepEqual(dupes(modes.MODES.map((m) => m.id)), []);
    assert.deepEqual(dupes(modes.MODES.map((m) => m.title)), []);
    for (const m of modes.MODES) assert.match(m.id, /^[a-z][a-z0-9-]*$/, m.id);
  });

  test('each card has an icon, a title, a sentence and what it delivers', () => {
    for (const m of modes.MODES) {
      for (const key of ['icon', 'title', 'text', 'delivers']) assert.ok(typeof m[key] === 'string' && m[key].trim(), `${m.id}.${key}`);
      if ('note' in m && m.note !== undefined) assert.ok(m.note.trim(), `${m.id}.note`);
    }
  });

  test('each start asks a few questions, with unique keys and real choices', () => {
    for (const m of modes.MODES) {
      assert.ok(m.fields.length >= 1 && m.fields.length <= 5, `${m.id}: ${m.fields.length} questions`);
      assert.deepEqual(dupes(m.fields.map((f) => f.key)), [], m.id);
      assert.ok(m.fields.some((f) => !f.optional), `${m.id}: at least one question is required`);
      for (const f of m.fields) {
        assert.match(f.key, /^[a-z]\w*$/, `${m.id}.${f.key}`);
        assert.ok(f.label.trim(), `${m.id}.${f.key}: label`);
        if (f.options) {
          assert.ok(f.options.length >= 2, `${m.id}.${f.key}: a choice needs two options`);
          assert.deepEqual(dupes(f.options), [], `${m.id}.${f.key}`);
          for (const option of f.options) assert.ok(option.trim(), `${m.id}.${f.key}: empty option`);
        }
      }
    }
  });

  test('each start has ordered steps for a kind of bot that exists', () => {
    for (const m of modes.MODES) {
      assert.ok(m.steps.length >= 2 && m.steps.length <= 6, `${m.id}: ${m.steps.length} steps`);
      assert.deepEqual(dupes(m.steps.map((s) => s.title)), [], m.id);
      for (const s of m.steps) {
        assert.ok(['pesquisa', 'texto', 'codigo'].includes(s.who), `${m.id}: who ${s.who}`);
        assert.ok(s.title.trim() && s.detail.trim().length > 40, `${m.id}: ${s.title}`);
      }
    }
  });

  test('the file of each step is unique in its start and is a name the server accepts', () => {
    for (const m of modes.MODES) {
      const files = m.steps.map((s) => s.file).filter(Boolean);
      assert.ok(files.length >= 2, `${m.id}: steps deliver files`);
      assert.deepEqual(dupes(files), [], `${m.id}: two steps would overwrite the same file`);
      assert.deepEqual(dupes(files.map((f) => f.toLowerCase())), [], `${m.id}: same name with another case is the same file on Windows`);
      for (const file of files) {
        assert.match(file, TASK_FILE, `${m.id}: ${file}`);
        assert.ok(file.length <= 60, file);
      }
    }
  });

  test('the number at the start of a file name is the position of its step', () => {
    for (const m of modes.MODES) {
      m.steps.forEach((s, i) => {
        const n = /^(\d+)-/.exec(s.file ?? '')?.[1];
        if (n) assert.equal(Number(n), i + 1, `${m.id}: ${s.file} is step ${i + 1}`);
      });
    }
  });

  test('the step tells the bot the very file the board will look for', () => {
    for (const m of modes.MODES) {
      for (const s of m.steps) {
        const told = SAVE_IN.exec(s.detail)?.[1];
        if (s.file) assert.equal(told, s.file, `${m.id}: "${s.title}" says "${told}" and the board waits for "${s.file}"`);
        // Without a declared file the server falls back to the text: it must not find a wrong one there.
        else assert.equal(told, undefined, `${m.id}: "${s.title}" names ${told} in the text but declares no file`);
      }
    }
  });

  test('a step only refers to files that an earlier step delivers', () => {
    for (const m of modes.MODES) {
      m.steps.forEach((s, i) => {
        const earlier = new Set(m.steps.slice(0, i).map((x) => x.file).filter(Boolean));
        for (const name of s.detail.match(/\b\d\d-[\w-]+\.[a-z]{2,5}\b/g) ?? []) {
          if (name !== s.file) assert.ok(earlier.has(name), `${m.id}: "${s.title}" mentions ${name}, which no earlier step delivers`);
        }
      });
    }
  });

  test('every {slot} of a step is one of the questions, and every question is used', () => {
    for (const m of modes.MODES) {
      const keys = m.fields.map((f) => f.key);
      const used = new Set(m.steps.flatMap((s) => [...slots(s.detail), ...slots(s.title)]));
      for (const slot of used) assert.ok(keys.includes(slot), `${m.id}: {${slot}} is not asked`);
      for (const key of keys) assert.ok(used.has(key), `${m.id}: the answer to "${key}" is never used`);
    }
  });

  test('every text has an English and a Spanish translation', async () => {
    const texts = modes.MODES.flatMap((m) => [m.title, m.text, m.delivers, m.note, ...m.fields.flatMap((f) => [f.label, f.placeholder]), ...m.steps.flatMap((s) => [s.title, s.detail])]).filter(Boolean);
    await assertTranslated(texts, 'guided starts');
  });

  test('options that are sentences are translated; product names are left as they are', async () => {
    const shared = await app.load('/shared/i18n.ts');
    const options = modes.MODES.flatMap((m) => m.fields.flatMap((f) => f.options ?? []));
    const untranslated = options.filter((o) => shared.tr('en', o) === o && shared.tr('es', o) === o);
    // Names of networks and products are the same everywhere; a Portuguese phrase is not.
    assert.deepEqual(untranslated.filter((o) => /[ãõçáéíóúâêô]| (de|do|da|e|ou|para|com) /i.test(o)), []);
  });

  test('translated steps keep the slots and the file name', async () => {
    const shared = await app.load('/shared/i18n.ts');
    for (const locale of ['en', 'es']) {
      for (const m of modes.MODES) {
        for (const s of m.steps) {
          const translated = shared.tr(locale, s.detail);
          assert.deepEqual(slots(translated).sort(), slots(s.detail).sort(), `${locale} ${m.id}: "${s.title}"`);
          if (s.file) assert.ok(translated.includes(s.file), `${locale} ${m.id}: "${s.title}" lost ${s.file}`);
        }
      }
    }
  });

  test('the key that remembers "run by itself" is namespaced', () => {
    assert.match(modes.AUTORUN_KEY, /^kodebots\./);
  });
});
