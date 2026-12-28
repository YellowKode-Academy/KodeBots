// Stand-in for the Claude Code CLI used by the API tests. It never calls a model:
// it reads a "script" (a list of rules) from the folder named by KB_FAKE_DIR, picks the
// first rule that matches the prompt, and prints events in the shape the server parses.
// Every invocation is recorded in <KB_FAKE_DIR>/calls so a test can assert on argv,
// cwd and the prompt that arrived through stdin.
import fs from 'node:fs';
import path from 'node:path';

const VERSION = process.env.KB_FAKE_VERSION || '0.0.0 (fake)';
const argv = process.argv.slice(2);

if (argv.includes('--version')) {
  process.stdout.write(VERSION + '\n');
  process.exit(0);
}

// The server reads --help once to learn which "no tools" flag this version knows.
// KB_FAKE_HELP: "old" = only --disallowedTools, "none" = neither flag. Not recorded as a call.
if (argv.includes('--help')) {
  const kind = process.env.KB_FAKE_HELP || 'new';
  const lines = ['Usage: claude [options] [prompt]', '', 'Options:', '  -p, --print  Print response and exit'];
  if (kind === 'new') lines.push('  --tools <tools...>  Specify the list of available tools');
  if (kind !== 'none') lines.push('  --disallowedTools <tools...>  Tool names to deny');
  process.stdout.write(lines.join('\n') + '\n');
  process.exit(0);
}

const ctl = process.env.KB_FAKE_DIR;
if (!ctl || !fs.existsSync(ctl)) {
  process.stderr.write('fake-claude: KB_FAKE_DIR is not set\n');
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const argAfter = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
const headless = argv.includes('-p');

// `claude mcp ...` gets no stdin from the server, so stdin is only read for a headless run.
const stdin = headless
  ? await new Promise((resolve) => {
      let text = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (d) => (text += d));
      process.stdin.on('end', () => resolve(text));
      process.stdin.on('error', () => resolve(text));
    })
  : '';

function readJsonArg(flag) {
  try {
    return JSON.parse(fs.readFileSync(argAfter(flag), 'utf8'));
  } catch {
    return null;
  }
}

const callsDir = path.join(ctl, 'calls');
fs.mkdirSync(callsDir, { recursive: true });
const started = Date.now();
const callFile = path.join(callsDir, `${String(started).padStart(15, '0')}-${String(process.hrtime.bigint())}-${process.pid}.json`);
const record = {
  at: started,
  pid: process.pid,
  argv,
  cwd: process.cwd(),
  stdin,
  // Only whether the parent-session markers leaked into the child, never a value.
  markers: Object.fromEntries(['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SSE_PORT'].map((k) => [k, k in process.env ? 'set' : 'not set'])),
  // Where in this program's search path the folder of the Node.js that runs KodeBots is (-1: nowhere), and how long the path is.
  nodeAt: (() => {
    const key = Object.keys(process.env).find((k) => k.toLowerCase() === 'path');
    const dirs = String(key ? process.env[key] : '').split(path.delimiter).filter(Boolean);
    const tidy = (p) => path.resolve(p).toLowerCase();
    const at = process.env.KB_FAKE_NODE ? dirs.findIndex((d) => tidy(d) === tidy(path.dirname(process.env.KB_FAKE_NODE))) : -1;
    return { at, of: dirs.length };
  })(),
  finished: 0,
  // What Claude Code would read at this moment: these files may be gone when the run ends.
  mcpConfig: readJsonArg('--mcp-config'),
  settings: readJsonArg('--settings'),
};
const save = () => fs.writeFileSync(callFile, JSON.stringify(record), 'utf8');
save();

let rules = [];
try {
  rules = JSON.parse(fs.readFileSync(path.join(ctl, 'script.json'), 'utf8')).rules ?? [];
} catch {
  rules = [];
}
const joined = argv.join(' ');
const cwd = process.cwd().replaceAll('\\', '/');
const rule =
  rules.find(
    (r) =>
      (!r.match || new RegExp(r.match, r.flags ?? 's').test(stdin)) &&
      (!r.args || new RegExp(r.args).test(joined)) &&
      (!r.cwd || new RegExp(r.cwd, 'i').test(cwd)),
  ) ?? {};
record.rule = rule.name ?? (rules.includes(rule) ? rules.indexOf(rule) : 'default');
record.group = rule.group ?? String(record.rule);
save();

// "together: N" holds the answer until N calls of the same group have started (or 20 s passed),
// so a test of parallel work does not depend on how fast a busy machine starts processes.
if (rule.together) {
  const limit = Date.now() + (rule.togetherMs ?? 20_000);
  const sameGroup = () => {
    let files = [];
    try {
      files = fs.readdirSync(callsDir);
    } catch {
      // The test emptied the folder meanwhile.
    }
    return files.filter((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(callsDir, f), 'utf8')).group === record.group;
      } catch {
        return false;
      }
    }).length;
  };
  while (sameGroup() < rule.together && Date.now() < limit) await new Promise((r) => setTimeout(r, 40));
}

const done = async (code) => {
  record.finished = Date.now();
  save();
  // Let stdout drain before leaving.
  await new Promise((r) => process.stdout.write('', r));
  process.exit(code);
};

if (!headless) {
  // claude mcp add / claude mcp login: nothing to print, only an exit code.
  if (rule.delayMs) await sleep(rule.delayMs);
  if (rule.stderr) process.stderr.write(rule.stderr + '\n');
  await done(rule.exit ?? 0);
}

const text = rule.json !== undefined ? JSON.stringify(rule.json) : (rule.text ?? `fake answer to: ${stdin.replace(/\s+/g, ' ').slice(0, 60)}`);
const usage = rule.usage ?? { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0 };
const cost = rule.cost ?? 0.001;
const modelArg = argAfter('--model');
const model = rule.model ?? (modelArg ? (/^(haiku|sonnet|opus|fable)$/.test(modelArg) ? `claude-${modelArg}-fake` : modelArg) : 'claude-default-fake');
const out = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');

for (const w of rule.writes ?? []) {
  const file = path.isAbsolute(w.file) ? w.file : path.join(process.cwd(), w.file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, w.text ?? '', 'utf8');
}

if (argAfter('--output-format') === 'json') {
  // askQuiet / askJson: one envelope, nothing else.
  if (rule.delayMs) await sleep(rule.delayMs);
  if (rule.stderr) process.stderr.write(rule.stderr + '\n');
  if (rule.rawOut !== undefined) process.stdout.write(String(rule.rawOut));
  else if (!rule.noResult) out({ type: 'result', subtype: rule.isError ? 'error' : 'success', is_error: !!rule.isError, result: text, usage, total_cost_usd: cost });
  await done(rule.exit ?? 0);
}

// stream-json
if (!rule.noInit) out({ type: 'system', subtype: 'init', model, session_id: argAfter('--session-id') ?? argAfter('--resume') ?? 'fake-session', tools: ['Read', 'Write', 'Bash', 'Task'], skills: [], mcp_servers: [], ...(rule.init ?? {}) });
for (const line of rule.rawBefore ?? []) process.stdout.write(line + '\n');
let n = 0;
for (const tool of rule.tools ?? []) {
  const id = `toolu_fake_${++n}`;
  out({ type: 'assistant', ...(tool.parent ? { parent_tool_use_id: tool.parent } : {}), message: { content: [{ type: 'tool_use', id, name: tool.name, input: tool.input ?? {} }] } });
  if (!tool.pending) out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
}
for (const say of rule.say ?? (rule.noResult ? [] : [text])) out({ type: 'assistant', message: { content: [{ type: 'text', text: say }] } });
if (rule.delayMs) await sleep(rule.delayMs);
if (rule.stderr) process.stderr.write(rule.stderr + '\n');
if (!rule.noResult) {
  out({
    type: 'result',
    subtype: rule.isError ? 'error_during_execution' : 'success',
    is_error: !!rule.isError,
    result: text,
    usage,
    total_cost_usd: cost,
    permission_denials: rule.denials ?? [],
    // resultExtra replaces or adds fields; a field set to null is left out, as the real CLI does on some errors.
    ...Object.fromEntries(Object.entries(rule.resultExtra ?? {}).filter(([, v]) => v !== null)),
    ...(rule.resultExtra && rule.resultExtra.result === null ? { result: undefined } : {}),
  });
}
await done(rule.exit ?? 0);
