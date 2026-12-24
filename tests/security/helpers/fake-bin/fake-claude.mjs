// Stand-in for the Claude Code CLI in the security tests. It never calls a model. It writes down
// what it was started with (arguments, folder, prompt, and the settings and connection files as
// they were at that moment) in <KB_SEC_DIR>/calls, and answers by the first rule of
// <KB_SEC_DIR>/script.json whose `match` fits the prompt.
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
if (argv.includes('--version')) {
  process.stdout.write(`${process.env.KB_SEC_VERSION || '2.1.300 (fake)'}\n`);
  process.exit(0);
}
if (argv.includes('--help')) {
  const kind = process.env.KB_SEC_HELP || 'new';
  process.stdout.write(['Usage: claude [options]', kind === 'new' ? '  --tools <tools...>  Use "" to disable all tools' : '', kind === 'none' ? '' : '  --disallowedTools <tools...>  Deny tools'].join('\n') + '\n');
  process.exit(0);
}

const ctl = process.env.KB_SEC_DIR;
if (!ctl || !fs.existsSync(ctl)) process.exit(2);
const after = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
const headless = argv.includes('-p');
const stdin = headless
  ? await new Promise((resolve) => {
      let text = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (d) => (text += d));
      process.stdin.on('end', () => resolve(text));
      process.stdin.on('error', () => resolve(text));
    })
  : '';
const readOr = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};
const dir = path.join(ctl, 'calls');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${String(Date.now()).padStart(15, '0')}-${process.hrtime.bigint()}-${process.pid}.json`);
const record = {
  argv,
  cwd: process.cwd(),
  cwdFiles: fs.readdirSync(process.cwd()),
  stdin,
  mcpConfig: after('--mcp-config') ? readOr(after('--mcp-config')) : null,
  settings: after('--settings') ? readOr(after('--settings')) : null,
  localSettings: fs.existsSync(path.join(process.cwd(), '.claude', 'settings.local.json')),
};
fs.writeFileSync(file, JSON.stringify(record), 'utf8');

let rules = [];
try {
  rules = JSON.parse(fs.readFileSync(path.join(ctl, 'script.json'), 'utf8'));
} catch {
  rules = [];
}
const rule = rules.find((r) => !r.match || new RegExp(r.match, 's').test(stdin)) ?? {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (rule.delayMs) await sleep(rule.delayMs);
for (const w of rule.writes ?? []) {
  const target = path.isAbsolute(w.file) ? w.file : path.join(process.cwd(), w.file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, w.text ?? '', 'utf8');
}
if (!headless) {
  if (rule.stderr) process.stderr.write(rule.stderr + '\n');
  process.exit(rule.exit ?? 0);
}
const text = rule.text ?? 'ok';
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0 };
const out = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');
if (after('--output-format') === 'json') out({ type: 'result', subtype: 'success', is_error: false, result: text, usage, total_cost_usd: 0 });
else {
  out({ type: 'system', subtype: 'init', model: 'fake', tools: ['Read'], skills: [], mcp_servers: [] });
  out({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
  out({ type: 'result', subtype: 'success', is_error: false, result: text, usage, total_cost_usd: 0, permission_denials: [] });
}
await new Promise((r) => process.stdout.write('', r));
process.exit(0);
