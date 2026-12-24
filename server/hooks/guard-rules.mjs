// KodeBots: the rules behind "block dangerous commands" and "protected files".
//
// This is a seat belt against accidents, not a wall. A command is read as text: the usual
// spellings are followed (flags in any order, short names, a command inside another shell, a
// download that is run right after), and so is what the text itself already tells: a variable
// set to fixed text earlier in the line, pieces of text joined with "+". For the protected files
// the disk is looked at too: what a wildcard would become and what a whole-folder search, copy
// or archive would reach. A bot that hides what it runs behind something only known when the
// command runs (the answer of another program, a script it wrote first) is not stopped here.
// What must never happen needs the permission rules, or the tool switched off.
import { readdirSync, realpathSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// ---------- reading a command line ----------

const newCommand = () => ({ words: [], nested: [], out: '' });

/** Text between a "(" at `from` and its matching ")". Quotes inside are skipped. */
function upToClose(text, from) {
  let depth = 1;
  let quote = '';
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\' && quote === '"') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return text.length;
}

/**
 * Splits a command line into pipelines of simple commands. Each command has its words, with
 * quotes and escapes resolved the way `shell` ('bash', 'powershell' or 'cmd') would, and the
 * commands nested in it: $(...), `...` and <(...).
 */
export function parse(text, shell) {
  const pipelines = [];
  let pipe = [];
  let cmd = newCommand();
  let word = null;
  let wordStart = 0;
  let wantOut = false;
  const bash = shell === 'bash';
  const ps = shell === 'powershell';

  const put = (s, i) => {
    if (word === null) {
      word = '';
      wordStart = i;
    }
    word += s;
  };
  const endWord = (i) => {
    if (word === null) return;
    const done = { text: word, raw: text.slice(wordStart, i) };
    if (wantOut) cmd.out = done.text;
    else cmd.words.push(done);
    wantOut = false;
    word = null;
  };
  const endCommand = (i) => {
    endWord(i);
    if (cmd.words.length || cmd.nested.length) pipe.push(cmd);
    cmd = newCommand();
  };
  const endPipe = (i) => {
    endCommand(i);
    if (pipe.length) pipelines.push(pipe);
    pipe = [];
  };
  const nest = (inner, i) => {
    cmd.nested.push({ text: inner, shell });
    put('$()', i);
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];
    if (c === "'" && shell !== 'cmd') {
      const end = text.indexOf("'", i + 1);
      put(text.slice(i + 1, end < 0 ? text.length : end), i);
      i = end < 0 ? text.length : end;
    } else if (c === '"') {
      put('', i);
      for (i++; i < text.length && text[i] !== '"'; i++) {
        const q = text[i];
        if (bash && q === '\\' && '"\\$`'.includes(text[i + 1] ?? '')) put(text[++i], i);
        else if (ps && q === '`' && i + 1 < text.length) put(text[++i], i);
        else if (shell !== 'cmd' && q === '$' && text[i + 1] === '(') {
          const end = upToClose(text, i + 2);
          nest(text.slice(i + 2, end), i);
          i = end;
        } else if (bash && q === '`') {
          const end = text.indexOf('`', i + 1);
          nest(text.slice(i + 1, end < 0 ? text.length : end), i);
          i = end < 0 ? text.length : end;
        } else put(q, i);
      }
    } else if ((c === '$' || c === '<' || c === '>') && next === '(' && shell !== 'cmd' && (c === '$' || bash)) {
      const end = upToClose(text, i + 2);
      nest(text.slice(i + 2, end), i);
      i = end;
    } else if (c === '`' && bash) {
      const end = text.indexOf('`', i + 1);
      nest(text.slice(i + 1, end < 0 ? text.length : end), i);
      i = end < 0 ? text.length : end;
    } else if (c === '`' && ps) {
      if (next !== undefined && next !== '\n' && next !== '\r') put(next, i);
      i++;
    } else if (c === '\\' && bash) {
      if (next !== '\n' && next !== undefined) put(next, i);
      i++;
    } else if (c === '^' && shell === 'cmd') {
      if (next !== undefined) put(next, i);
      i++;
    } else if (c === '\n' || c === '\r' || c === ';') endPipe(i);
    else if (c === ' ' || c === '\t') endWord(i);
    else if (c === '#' && word === null && shell !== 'cmd') {
      const end = text.indexOf('\n', i);
      i = end < 0 ? text.length : end - 1;
    } else if (c === '&') {
      if (next === '&') i++;
      endPipe(i);
    } else if (c === '|') {
      if (next === '|') {
        i++;
        endPipe(i);
      } else endCommand(i);
    } else if (c === '(' || c === ')') endPipe(i);
    else if ((c === '{' || c === '}') && (ps || (word === null && (next === undefined || /\s/.test(next))))) endPipe(i);
    else if (c === '>') {
      endWord(i);
      if (next === '>') i++;
      // "2>&1" joins two outputs; it does not name a file.
      if (text[i + 1] === '&') while (/[&\d-]/.test(text[i + 1] ?? '')) i++;
      else wantOut = true;
    } else if (c === '<') endWord(i);
    else put(c, i);
  }
  endPipe(text.length);
  return pipelines;
}

// ---------- what each program does ----------

/** Name of a program as typed: no folder, no .exe, lower case. */
const programName = (w) => w.toLowerCase().replace(/^.*[\\/]/, '').replace(/\.(exe|com|cmd|bat)$/, '');
/** Name of a file as typed, to tell whether it is the one a download just wrote. */
const fileName = (raw) => raw.replace(/["']/g, '').replaceAll('\\', '/').replace(/^.*\//, '').toLowerCase();

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'ash', 'fish']);
const POWERSHELLS = new Set(['powershell', 'pwsh']);
const SCRIPT_RUNNERS = new Set(['python', 'python3', 'python2', 'py', 'pypy', 'pypy3', 'node', 'nodejs', 'deno', 'bun', 'ruby', 'perl', 'php', 'lua']);
/** Flag that carries the program text itself, per runner. */
const CODE_FLAGS = { python: ['-c'], python3: ['-c'], python2: ['-c'], py: ['-c'], pypy: ['-c'], pypy3: ['-c'], node: ['-e', '--eval', '-p', '--print', '-pe'], nodejs: ['-e', '--eval', '-p', '--print', '-pe'], deno: ['eval'], bun: ['-e', '--eval'], ruby: ['-e'], perl: ['-e', '-E'], php: ['-r'], lua: ['-e'] };
const FETCHERS = new Set(['curl', 'wget', 'iwr', 'invoke-webrequest', 'irm', 'invoke-restmethod', 'fetch', 'aria2c']);
const DELETERS = new Set(['rm', 'del', 'erase', 'rd', 'rmdir', 'ri', 'remove-item']);
const DISK_TOOLS = new Set(['diskpart', 'format-volume', 'clear-disk', 'remove-partition', 'initialize-disk', 'wipefs', 'mke2fs']);
const PARTITIONERS = new Set(['fdisk', 'sfdisk', 'cfdisk', 'gdisk', 'parted']);
const POWER_OFF = new Set(['shutdown', 'restart-computer', 'stop-computer', 'reboot', 'poweroff', 'halt']);

/** -r, -R, -rf, -fr, -rfv: the short flags of rm, with "recursive" among them. */
const UNIX_RECURSIVE = /^-[firdv]*r[firdv]*$/i;
/** -Recurse and every abbreviation PowerShell accepts for it. */
const PS_RECURSE = /^-r(e(c(u(r(s(e)?)?)?)?)?)?$/i;
const isRecursive = (w) => UNIX_RECURSIVE.test(w) || PS_RECURSE.test(w) || w.toLowerCase() === '--recursive';
/** /s among the switches of a cmd command, alone or glued to others (/q/s). */
const hasSlashS = (w) => /^(\/[a-z])+$/i.test(w) && /\/s(\/|$)/i.test(w);
const REGISTRY_PATH = /^(hk(cu|lm|cr|u|cc):|registry::|hkey_)/i;
/** Calls that delete a folder with everything in it, as written in a one-line script. */
const DELETES_IN_CODE = /\brm(dir)?Sync\b|\bfs\.rm\b|\bfs\.rmdir\b|\brimraf\b|\brmtree\b|\bremovedirs\b|\brm_rf\b|Remove-Item|\bDirectory\.Delete\b/;

/** Words that only say how to run the command that follows; the command itself is what counts. */
function unwrap(words) {
  let rest = words;
  for (let turn = 0; turn < 8 && rest.length; turn++) {
    const head = programName(rest[0].text);
    const skip = (valued) => {
      let i = 1;
      while (i < rest.length && (rest[i].text.startsWith('-') || /^\w+=/.test(rest[i].text))) i += valued.includes(rest[i].text) ? 2 : 1;
      return rest.slice(i);
    };
    if (/^\w+=/.test(rest[0].text)) rest = rest.slice(1);
    else if (head === 'sudo' || head === 'doas') rest = skip(['-u', '-g', '-h', '-p', '-C', '-r', '-t', '-U']);
    else if (head === 'env') rest = skip(['-u', '-C', '-S']);
    else if (['nohup', 'time', 'command', 'exec', 'builtin', 'call', 'stdbuf', 'ionice'].includes(head)) rest = skip([]);
    else if (head === 'nice') rest = skip(['-n']);
    else if (head === 'timeout') rest = skip(['-s', '-k']).slice(1);
    else if (head === 'wsl') rest = skip(['-d', '-u', '--distribution', '--user', '--cd']);
    else if (head === 'xargs') rest = skip(['-I', '-n', '-P', '-L', '-d', '-s', '-E', '-a']);
    else if (head === 'start') rest = rest.slice(1).filter((w, i) => !(w.text.startsWith('/') && w.text.length < 8) && !(i === 0 && w.raw.startsWith('"')));
    else break;
  }
  return rest;
}

/** Any program that downloads, anywhere in this text. */
function fetches(text, shell, depth) {
  if (depth > 5) return false;
  for (const pipe of parse(text, shell)) for (const cmd of pipe) {
    const words = unwrap(cmd.words);
    if (words.length && FETCHERS.has(programName(words[0].text))) return true;
    if (cmd.nested.some((n) => fetches(n.text, n.shell, depth + 1))) return true;
  }
  return false;
}

/** File a download command writes, when it says so. */
function downloadedFile(prog, args, out) {
  const texts = args.map((a) => a.text);
  const after = (flags) => {
    const i = texts.findIndex((t) => flags.includes(t.toLowerCase()));
    return i >= 0 ? (texts[i + 1] ?? '') : '';
  };
  const fromUrl = () => {
    const url = texts.find((t) => /^https?:\/\//i.test(t)) ?? '';
    return url.replace(/[?#].*$/, '').replace(/^.*\//, '');
  };
  let file = '';
  if (prog === 'curl') file = after(['-o', '--output']) || (texts.some((t) => /^-[a-zA-Z]*O[a-zA-Z]*$/.test(t) || t === '--remote-name') ? fromUrl() : '') || out;
  else if (prog === 'wget') file = after(['-o', '--output-document']) || texts.find((t) => t.startsWith('--output-document='))?.slice(18) || fromUrl();
  else if (prog === 'fetch' || prog === 'aria2c') file = after(['-o']) || out;
  else file = texts[texts.findIndex((t) => /^-o(u(t(f(i(l(e)?)?)?)?)?)?$/i.test(t)) + 1 || -1] ?? out;
  return file && file !== '-' ? fileName(file) : '';
}

/** A runner that will execute what arrives on its input: no script named, no code given. */
function runsItsInput(prog, args) {
  const texts = args.map((a) => a.text);
  const named = texts.filter((t) => !t.startsWith('-') && !(prog === 'cmd' && t.startsWith('/')));
  if (SHELLS.has(prog)) return !texts.some((t) => /^-[a-z]*c$/i.test(t)) && (!named.length || texts.includes('-s'));
  if (SCRIPT_RUNNERS.has(prog)) return texts.includes('-') || (!named.length && !texts.some((t) => ['-c', '-m', '-e', '-p', '-r', '--eval', '--print', '--version', '-v', '-h', '--help'].includes(t)));
  if (POWERSHELLS.has(prog)) return !named.length || texts.includes('-');
  return prog === 'cmd' && !texts.some((t) => /^\/[ck]$/i.test(t));
}

function judgeGit(args) {
  const texts = args.map((a) => a.text);
  // Options before the subcommand: -C <folder>, -c <key=value>, --git-dir=...
  let i = 0;
  while (i < texts.length && texts[i].startsWith('-')) i += ['-C', '-c', '--git-dir', '--work-tree', '--namespace'].includes(texts[i]) ? 2 : 1;
  const sub = (texts[i] ?? '').toLowerCase();
  const rest = texts.slice(i + 1);
  const low = rest.map((t) => t.toLowerCase());
  const shortFlag = (letter) => low.some((t) => /^-[a-z]+$/.test(t) && t.includes(letter));
  if (sub === 'push') {
    const forced = low.some((t) => /^--force($|-|=)/.test(t) || t === '--mirror' || t === '--delete') || shortFlag('f') || shortFlag('d');
    // "+branch" forces that branch and ":branch" deletes it on the other side.
    return forced || rest.some((t) => /^[+:]\S/.test(t)) ? 'forcePush' : null;
  }
  if (sub === 'reset') return low.includes('--hard') ? 'discard' : null;
  if (sub === 'clean') return (shortFlag('f') || low.includes('--force')) && !shortFlag('n') && !low.includes('--dry-run') ? 'discard' : null;
  if (sub === 'checkout') return low.includes('--') || low.includes('.') || low.includes('--force') || low.includes('-f') ? 'discard' : null;
  if (sub === 'restore') {
    const onlyUnstage = (low.includes('--staged') || low.includes('-s')) && !low.includes('--worktree') && !low.includes('-w');
    return rest.some((t) => !t.startsWith('-')) && !onlyUnstage ? 'discard' : null;
  }
  if (sub === 'stash') return low[0] === 'drop' || low[0] === 'clear' ? 'discard' : null;
  return null;
}

/** Text of a one-line script (node -e, python -c): calls that delete folders, and commands it starts. */
function judgeCode(code, depth) {
  if (DELETES_IN_CODE.test(code)) return 'rmrf';
  const strings = code.match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g) ?? [];
  for (const s of strings.slice(0, 40)) {
    const hit = judge(s.slice(1, -1), 'bash', depth + 1);
    if (hit) return hit;
  }
  return null;
}

/** The command line another shell was handed as text: sh -c "...", cmd /c ..., powershell -c "...", eval ... */
function handedOver(prog, texts, shell) {
  const low = texts.map((t) => t.toLowerCase());
  if (SHELLS.has(prog)) {
    const at = low.findIndex((t) => /^-[a-z]*c$/.test(t));
    return at >= 0 && texts[at + 1] !== undefined ? { text: texts[at + 1], shell: 'bash' } : null;
  }
  if (prog === 'eval') return { text: texts.join(' '), shell };
  if (prog === 'cmd') {
    const at = low.findIndex((t) => /^\/[ck]$/.test(t));
    return at >= 0 ? { text: texts.slice(at + 1).join(' '), shell: 'cmd' } : null;
  }
  if (POWERSHELLS.has(prog)) {
    const valued = /^-(ex|ep|w|f|o|i|in|v|ve|config|custom|settings|wo|workingdirectory)/;
    let i = 0;
    while (i < low.length && low[i].startsWith('-') && !/^-c(o(m(m(a(n(d)?)?)?)?)?)?$/.test(low[i])) i += valued.test(low[i]) ? 2 : 1;
    if (i < low.length && low[i].startsWith('-')) i++;
    return i < texts.length ? { text: texts.slice(i).join(' '), shell: 'powershell' } : null;
  }
  return null;
}

/** One simple command. `state` carries what earlier commands of the same line did. */
function judgeWords(all, nested, out, shell, depth, state) {
  for (const n of nested) {
    const hit = judge(n.text, n.shell, depth + 1);
    if (hit) return hit;
  }
  const words = unwrap(all);
  if (!words.length) return null;
  const prog = programName(words[0].text);
  const args = words.slice(1);
  const texts = args.map((a) => a.text);
  const low = texts.map((t) => t.toLowerCase());
  const joined = texts.join(' ');
  const nestedFetch = nested.some((n) => fetches(n.text, n.shell, depth + 1));

  // A file downloaded earlier in this line, now being run.
  if (state.fetched.has(fileName(words[0].raw))) return 'download';

  if (DELETERS.has(prog)) {
    if (texts.some((t) => REGISTRY_PATH.test(t))) return 'registry';
    if (prog === 'rm' && texts.some(isRecursive)) return 'rmrf';
    if (prog !== 'rm' && texts.some((t) => hasSlashS(t) || PS_RECURSE.test(t))) return 'rmdir';
    return null;
  }
  if (prog === 'find') {
    if (low.includes('-delete')) return 'findDelete';
    const at = low.findIndex((t) => ['-exec', '-execdir', '-ok', '-okdir'].includes(t));
    if (at >= 0) {
      const end = low.findIndex((t, i) => i > at && (t === ';' || t === '+'));
      const inner = args.slice(at + 1, end < 0 ? undefined : end);
      if (inner.length && DELETERS.has(programName(unwrap(inner)[0]?.text ?? ''))) return 'findDelete';
      return judgeWords(inner, [], '', shell, depth + 1, state);
    }
    return null;
  }
  if (prog === 'format') return texts.some((t) => /^[a-z]:[\\/]?$/i.test(t)) ? 'format' : null;
  if (DISK_TOOLS.has(prog) || prog.startsWith('mkfs')) return 'format';
  if (PARTITIONERS.has(prog)) return low.includes('-l') || low.includes('--list') || low.includes('--version') ? null : 'format';
  if (prog === 'dd') return args.some((a) => /^of=(\/dev\/|\\\\[.?]\\)/i.test(a.text) || /^of=\\\\[.?]\\/i.test(a.raw)) ? 'format' : null;
  if (POWER_OFF.has(prog)) return low.includes('/a') ? null : 'shutdown';
  if ((prog === 'init' || prog === 'telinit') && (low[0] === '0' || low[0] === '6')) return 'shutdown';
  if (prog === 'systemctl' && low.some((t) => ['poweroff', 'reboot', 'halt', 'kexec'].includes(t))) return 'shutdown';
  if (prog === 'wmic' && /\b(shutdown|reboot)\b/i.test(joined)) return 'shutdown';
  if (prog === 'rundll32' && /exitwindows/i.test(joined)) return 'shutdown';
  if (prog === 'git') return judgeGit(args);
  if (prog === 'reg') return low.find((t) => !t.startsWith('/')) === 'delete' ? 'registry' : null;
  if (prog === 'regedit') return low.includes('/s') ? 'registry' : null;
  if (prog === 'remove-itemproperty' || prog === 'clear-itemproperty') return 'registry';
  if (prog === 'clear-item' && texts.some((t) => REGISTRY_PATH.test(t))) return 'registry';
  if (prog === 'iex' || prog === 'invoke-expression') return 'download';

  if (FETCHERS.has(prog)) {
    const file = downloadedFile(prog, args, out);
    if (file) state.fetched.add(file);
    state.source ??= 'download';
    return null;
  }
  if ((prog === 'base64' && low.some((t) => ['-d', '--decode', '-di'].includes(t))) || (prog === 'xxd' && low.includes('-r')) || (prog === 'certutil' && low.includes('-decode'))) {
    state.source ??= 'encoded';
    return null;
  }

  const runner = SHELLS.has(prog) || POWERSHELLS.has(prog) || SCRIPT_RUNNERS.has(prog) || prog === 'cmd';
  // Code that came from a download or from a decoder, piped into something that runs it.
  if (runner && state.source && runsItsInput(prog, args)) return state.source;
  // sh -c "$(curl ...)", bash <(curl ...), source <(curl ...), eval "$(curl ...)"
  if ((runner || ['eval', 'source', '.'].includes(prog)) && nestedFetch) return 'download';
  // The script named is the file a download wrote.
  // PowerShell names its script after other flags (-ExecutionPolicy Bypass -File a.ps1), so every argument is looked at.
  const script = args.find((a) => !a.text.startsWith('-') && !(prog === 'cmd' && a.text.startsWith('/')));
  const scripts = POWERSHELLS.has(prog) ? args : script ? [script] : [];
  if ((runner || prog === 'source' || prog === '.') && scripts.some((a) => state.fetched.has(fileName(a.raw)))) return 'download';

  // -e, -ec, -enc... all mean "the command is in this encoded text": nobody can read what it does.
  if (POWERSHELLS.has(prog) && low.some((t) => /^-(e|ec|en|enc|enco[a-z]*)$/.test(t))) return 'encoded';
  if (SHELLS.has(prog) || POWERSHELLS.has(prog) || prog === 'eval' || prog === 'cmd') {
    const inner = handedOver(prog, texts, shell);
    return inner ? judge(inner.text, inner.shell, depth + 1) : null;
  }
  if (SCRIPT_RUNNERS.has(prog)) {
    const at = texts.findIndex((t) => (CODE_FLAGS[prog] ?? []).includes(t));
    return at >= 0 && texts[at + 1] !== undefined ? judgeCode(texts[at + 1], depth) : null;
  }
  return null;
}

/**
 * The same command with what its own text already tells written out: a variable set to fixed text
 * earlier in the line (X=rm; $X -rf /) and pieces of text joined with "+" (& ("Remove" + "-Item")).
 * What only exists when the command runs, such as the answer of another program, stays as it is.
 */
function fold(command) {
  let out = String(command ?? '');
  if (out.length > 200_000) return out;
  if (out.includes('+')) {
    // "Remove" + "-Item" is "Remove-Item". A piece with a variable in it is not fixed text.
    const JOIN = /(["'])([^"'`$\r\n]*)\1[ \t]*\+[ \t]*(["'])([^"'`$\r\n]*)\3/g;
    for (let turn = 0; turn < 20; turn++) {
      const next = out.replace(JOIN, (_m, _q, a, _q2, b) => `"${a}${b}"`);
      if (next === out) break;
      out = next;
    }
  }
  // ("Remove-Item") is the text itself.
  if (out.includes('(')) out = out.replace(/\([ \t]*("[^"`$\r\n]*"|'[^'\r\n]*')[ \t]*\)/g, (_m, piece) => piece);
  if (out.includes('$') && out.includes('=')) {
    const exact = new Map();
    const anyCase = new Map(); // PowerShell does not tell $X from $x
    const read = (name) => exact.get(name) ?? anyCase.get(name.toLowerCase());
    const fill = (value) => value.replace(/\$\{([A-Za-z_]\w*)\}|\$([A-Za-z_]\w*)/g, (m, a, b) => read(a ?? b) ?? m);
    // In order: $X = "text" (PowerShell), X=text where a command starts (sh), then every use of a name.
    // A value that is not fixed text makes the name unknown again.
    const STEP =
      /\$([A-Za-z_]\w*)[ \t]*=(?![=~])(?:[ \t]*("[^"`\r\n]*"|'[^'\r\n]*')(?=[ \t]*(?:[;\r\n)}|&]|$)))?|(^|[;&|\n({]|\b(?:export|local|declare|readonly|typeset|do|then|else)[ \t])([ \t]*)([A-Za-z_]\w*)=(?:("[^"`\\\r\n]*"|'[^'\r\n]*'|[^\s;&|()<>`"'\\]*)(?=[\s;&|)]|$))?|\$\{([A-Za-z_]\w*)\}|\$([A-Za-z_]\w*)/g;
    out = out.replace(STEP, (m, psName, psValue, _lead, _gap, name, value, braced, bare) => {
      if (psName === undefined && name === undefined) return read(braced ?? bare) ?? m;
      const [names, key] = psName !== undefined ? [anyCase, psName.toLowerCase()] : [exact, name];
      const raw = psValue ?? value;
      const known = raw === undefined ? '$' : raw.startsWith("'") ? raw.slice(1, -1) : fill(raw.startsWith('"') ? raw.slice(1, -1) : raw);
      if (known.includes('$')) names.delete(key);
      else names.set(key, known);
      return m;
    });
  }
  return out;
}

function judge(text, shell, depth) {
  if (depth > 5) return null;
  const hit = judgeAsWritten(text, shell, depth);
  if (hit) return hit;
  const known = fold(text);
  return known === text ? null : judgeAsWritten(known, shell, depth);
}

function judgeAsWritten(text, shell, depth) {
  const fetched = new Set();
  for (const pipe of parse(text, shell)) {
    const state = { fetched, source: null };
    for (const cmd of pipe) {
      const hit = judgeWords(cmd.words, cmd.nested, cmd.out, shell, depth, state);
      if (hit) return hit;
    }
  }
  return null;
}

/** Why a terminal command is refused (a key of the messages), or null when it may run. */
export function judgeCommand(command, tool) {
  return judge(String(command ?? ''), tool === 'PowerShell' ? 'powershell' : 'bash', 0);
}

// ---------- commands that read everything under a folder ----------

/** Runs `visit` on every simple command of a line, also the ones inside $(...) and the ones handed to another shell as text. */
function eachCommand(text, shell, visit, depth = 0, inner = false) {
  if (depth > 5) return;
  for (const pipe of parse(text, shell)) {
    // xargs runs a program on the names it receives, so it is kept as what comes after a listing.
    const heads = pipe.map((c) => {
      const first = programName(c.words[0]?.text ?? '');
      return first === 'xargs' || first === 'parallel' ? first : programName(unwrap(c.words)[0]?.text ?? '');
    });
    pipe.forEach((cmd, at) => {
      for (const n of cmd.nested) eachCommand(n.text, n.shell, visit, depth + 1, true);
      const words = unwrap(cmd.words);
      if (!words.length) return;
      const prog = programName(words[0].text);
      const args = words.slice(1);
      visit({ prog, args, shell, inner, heads, at });
      const handed = handedOver(prog, args.map((a) => a.text), shell);
      if (handed) eachCommand(handed.text, handed.shell, visit, depth + 1, inner);
    });
  }
}

const GREPS = new Set(['grep', 'egrep', 'fgrep', 'zgrep']);
const SEARCHERS = new Set(['rg', 'ag', 'ack']);
const LISTERS = new Set(['get-childitem', 'gci', 'ls', 'dir']);
const COPIERS = new Set(['cp', 'copy-item', 'cpi', 'copy', 'xcopy', 'robocopy', 'rsync', 'scp']);
/** After a listing, the programs that only work on the names. Any other one may open the files. */
const NAME_FILTERS = new Set(['grep', 'egrep', 'fgrep', 'findstr', 'sort', 'sort-object', 'head', 'tail', 'wc', 'less', 'more', 'uniq', 'cut', 'tr', 'nl', 'column', 'tee', 'awk', 'sed', 'fzf', 'measure-object', 'select-object', 'select', 'where-object', 'where', 'format-table', 'ft', 'format-list', 'fl', 'out-string', 'out-file', 'out-host']);
const GREP_VALUED = ['-e', '-f', '-m', '-A', '-B', '-C', '-d', '-D', '--regexp', '--file', '--max-count', '--context', '--after-context', '--before-context', '--include', '--exclude', '--exclude-dir', '--label', '--color'];
const RG_VALUED = ['-e', '-f', '-g', '-t', '-T', '-A', '-B', '-C', '-m', '-j', '-M', '-d', '-E', '-r', '--regexp', '--file', '--glob', '--iglob', '--type', '--type-not', '--type-add', '--max-depth', '--max-count', '--context', '--after-context', '--before-context', '--threads', '--encoding', '--replace', '--sort', '--sortr', '--max-columns', '--max-filesize', '--color', '--colors', '--pre', '--pre-glob', '--engine', '--ignore-file', '--depth', '--ignore-dir', '--ignore'];
/** A cmd switch such as /s or /c:text. A path written with forward slashes has more than one of them. */
const isSwitch = (t) => /^\/[^\\/]*$/.test(t);
/** The folder a file pattern is in, with its last separator: "docs/*.txt" is searched in "docs/". */
const folderOf = (file) => {
  const cut = Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\'));
  return cut < 0 ? '.' : file.slice(0, cut + 1);
};

/**
 * Folders this command reads from top to bottom: a recursive search, a listing handed to a program
 * that opens the files, a copy or an archive of the whole folder. Each one comes with the file
 * names it is limited to (`only`), when the command says so.
 */
function foldersRead({ prog, args, inner, heads, at }) {
  const texts = args.map((a) => a.text);
  const low = texts.map((t) => t.toLowerCase());
  /** Arguments that are not options, without the values of the options in `valued`. */
  const named = (valued = [], { exact = true, option = (t) => t.startsWith('-'), tail = null } = {}) => {
    const out = [];
    for (let i = 0; i < texts.length; i++) {
      if (valued.includes(exact ? texts[i] : low[i]) || (tail && tail.test(texts[i]))) i++;
      else if (!option(texts[i])) out.push(texts[i]);
    }
    return out;
  };
  /** Values of an option, written apart (-g "*.md") or glued (--include=*.md). */
  const valuesOf = (flags) => texts.flatMap((t, i) => (flags.includes(t) ? [texts[i + 1] ?? ''] : flags.some((f) => f.startsWith('--') && t.startsWith(`${f}=`)) ? [t.slice(t.indexOf('=') + 1)] : [])).filter(Boolean);
  const all = (roots, only = null) => (roots.length ? roots : ['.']).map((root) => ({ root, only }));
  const opensFiles = () => inner || heads.some((h, i) => i > at && h && !NAME_FILTERS.has(h));

  if (GREPS.has(prog)) {
    const recursive = texts.some((t) => /^-[a-zA-Z]*[rR][a-zA-Z]*$/.test(t)) || low.some((t) => ['--recursive', '--dereference-recursive', '--directories=recurse'].includes(t));
    if (!recursive) return [];
    const given = texts.some((t) => /^-[a-zA-Z]*[ef]$/.test(t) || /^--(regexp|file)(=|$)/.test(t));
    const rest = named(GREP_VALUED, { tail: /^-[a-zA-Z]*[efmABCdD]$/ });
    return all(given ? rest : rest.slice(1), nameFilter(valuesOf(['--include'])));
  }
  if (SEARCHERS.has(prog)) {
    if (low.some((t) => ['--version', '--help', '--type-list'].includes(t))) return [];
    const given = texts.some((t) => ['-e', '-f', '--files'].includes(t) || /^--(regexp|file)(=|$)/.test(t));
    const rest = named(RG_VALUED);
    return all(given ? rest : rest.slice(1), nameFilter(valuesOf(['-g', '--glob', '--iglob']), valuesOf(['-t', '--type'])));
  }
  if (prog === 'findstr') {
    if (!low.some(hasSlashS)) return [];
    const rest = texts.filter((t) => !isSwitch(t));
    const files = low.some((t) => /^\/[cg]:/.test(t)) ? rest : rest.slice(1);
    const folders = texts.filter((t) => /^\/d:/i.test(t)).flatMap((t) => t.slice(3).split(';')).filter(Boolean);
    return all([...files.map(folderOf), ...folders]);
  }
  if (LISTERS.has(prog)) {
    const deep = low.some((t) => PS_RECURSE.test(t) || t === '--recursive') || (prog === 'ls' && texts.some((t) => /^-[a-zA-Z]*R[a-zA-Z]*$/.test(t))) || (prog === 'dir' && low.some(hasSlashS));
    if (!deep || !opensFiles()) return [];
    const kept = texts.filter((_t, i) => ['-filter', '-include'].includes(low[i - 1]));
    return all(named(['-filter', '-include', '-exclude', '-depth', '-attributes'], { exact: false, option: (t) => t.startsWith('-') || (prog === 'dir' && isSwitch(t)) }), nameFilter(kept));
  }
  if (prog === 'find') {
    // A plain listing only shows names; -exec, xargs or $(find ...) hand the files to a program.
    if (!low.some((t) => ['-exec', '-execdir', '-ok', '-okdir'].includes(t)) && !opensFiles()) return [];
    const roots = [];
    let i = 0;
    while (i < texts.length && /^-([HLP]|O\d|D)$/.test(texts[i])) i += texts[i] === '-D' ? 2 : 1;
    for (; i < texts.length && !/^[-!(]/.test(texts[i]); i++) roots.push(texts[i]);
    // "! -name" and "-o" turn a name test into something else than "only these files".
    const plain = !low.some((t) => ['!', '-not', '-o', '-or'].includes(t));
    return all(roots, plain ? nameFilter(valuesOf(['-name', '-iname'])) : null);
  }
  if (prog === 'tar' || prog === 'bsdtar') {
    const first = texts[0] ?? '';
    const makes = (/^-?[a-zA-Z]+$/.test(first) && /[cru]/.test(first)) || texts.some((t) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(t)) || low.some((t) => ['--create', '--append', '--update'].includes(t));
    if (!makes) return [];
    const roots = [];
    let from = '';
    for (let i = 0; i < texts.length; i++) {
      const t = texts[i];
      if (t === '-C' || t === '--directory') from = texts[++i] ?? '';
      else if (['-T', '-X', '--file', '--exclude'].includes(t) || /^-[a-zA-Z]*f$/.test(t) || (i === 0 && /^[a-zA-Z]*f[a-zA-Z]*$/.test(t))) i++;
      else if (!t.startsWith('-') && i > 0) roots.push(from && !/^([a-z]:|[\\/~])/i.test(t) ? `${from}/${t}` : t);
    }
    return roots.map((root) => ({ root, only: null }));
  }
  if (prog === 'zip') return texts.some((t) => /^-[a-zA-Z0-9]*r/.test(t)) ? named().slice(1).map((root) => ({ root, only: null })) : [];
  if (prog === '7z' || prog === '7za') return ['a', 'u'].includes(low[0]) ? named().slice(2).map((root) => ({ root, only: null })) : [];
  if (prog === 'compress-archive') return named(['-destinationpath', '-compressionlevel'], { exact: false }).map((root) => ({ root, only: null }));
  if (COPIERS.has(prog)) {
    const windows = prog === 'xcopy' || prog === 'robocopy';
    const deep =
      prog === 'robocopy' ||
      low.some((t) => PS_RECURSE.test(t) || t === '--recursive' || t === '--archive') ||
      (['cp', 'rsync', 'scp'].includes(prog) && texts.some((t) => /^-[a-zA-Z]*[rRa][a-zA-Z]*$/.test(t))) ||
      (prog === 'xcopy' && low.some((t) => isSwitch(t) && /\/[se](\/|$)/.test(t)));
    if (!deep) return [];
    const rest = named(['-destination', '-t', '--target-directory', '-e', '--rsh', '-filter', '-include', '-exclude'], { exact: false, option: (t) => t.startsWith('-') || (windows && isSwitch(t)) });
    // The last name is where the copy goes.
    return (rest.length > 1 ? rest.slice(0, -1) : rest).map((root) => ({ root, only: null }));
  }
  return [];
}

/** File endings behind the usual names of file types in a search (rg -t md). */
const TYPE_ENDINGS = { js: ['js', 'mjs', 'cjs', 'jsx'], ts: ['ts', 'tsx', 'mts', 'cts'], py: ['py', 'pyi'], md: ['md', 'markdown', 'mdx'], markdown: ['md', 'markdown', 'mdx'], json: ['json'], html: ['html', 'htm'], css: ['css', 'scss'], yaml: ['yaml', 'yml'], txt: ['txt'], sh: ['sh', 'bash', 'zsh'], go: ['go'], rust: ['rs'], java: ['java'], c: ['c', 'h'], cpp: ['cpp', 'cc', 'cxx', 'hpp', 'h'], php: ['php'], ruby: ['rb'], xml: ['xml'], sql: ['sql'], toml: ['toml'], csv: ['csv'] };

/**
 * The file names a search is limited to, as a test of a path relative to the folder searched, or
 * null when it reads every file. A filter this cannot read ("!*.log", a type it does not know)
 * counts as no filter at all.
 */
function nameFilter(globs = [], types = []) {
  const checks = [];
  const wanted = globs.filter((g) => typeof g === 'string' && g && !g.startsWith('!'));
  if (wanted.length) {
    const tests = [];
    for (const g of wanted) {
      try {
        tests.push(new RegExp(`^(?:.*/)?${globBody(g.replaceAll('\\', '/').toLowerCase())}$`));
      } catch {
        return null;
      }
    }
    checks.push((rel) => tests.some((re) => re.test(rel)));
  }
  // hasOwn: a type called "constructor" is not in the table.
  const endings = types.map((type) => String(type).toLowerCase()).map((type) => (Object.hasOwn(TYPE_ENDINGS, type) ? TYPE_ENDINGS[type] : null));
  if (endings.length && endings.every(Boolean)) checks.push((rel) => endings.flat().some((end) => rel.endsWith(`.${end}`)));
  return checks.length ? (rel) => checks.every((check) => check(rel)) : null;
}

// ---------- protected files ----------

/**
 * A path the way Windows opens it: "file::$DATA" and "file:stream" are the same content as
 * "file", and so are "file." and "file " with dots or spaces at the end.
 */
export function plainPath(file) {
  const full = String(file).replaceAll('\\', '/').replace(/^file:\/\/\/?/i, '');
  const drive = /^[a-z]:/i.exec(full)?.[0] ?? '';
  return (drive + full.slice(drive.length).split('/').map((part) => (part === '.' || part === '..' ? part : part.replace(/:.*$/, '').replace(/[. ]+$/, ''))).join('/')).toLowerCase();
}

/** The plain path with "a/../b" and doubled slashes worked out. */
const tidyPath = (file) => path.posix.normalize(plainPath(file)).replace(/\/+$/, '');

/**
 * The same file by the name the disk really has for it, when it exists: a link is followed and
 * a Windows short name (MINHAS~1.TXT) becomes the long one. A file that is not there yet is
 * judged by the nearest folder that is.
 */
function realPath(file) {
  let probe = path.resolve(String(file));
  let rest = '';
  for (let depth = 0; depth < 40; depth++) {
    try {
      return tidyPath(path.join(realpathSync.native(probe), rest));
    } catch {
      const up = path.dirname(probe);
      if (up === probe) return '';
      rest = path.join(path.basename(probe), rest);
      probe = up;
    }
  }
  return '';
}

/**
 * A path with a wildcard cannot be looked up on the disk, but the folders in front of the
 * wildcard can: through a link to the data folder, "link/mcps.jso*" is still the data folder.
 */
function realGlobPath(typed) {
  const parts = String(typed).replaceAll('\\', '/').split('/');
  const at = parts.findIndex((part) => /[*?[{]/.test(part));
  if (at < 1) return '';
  // "C:" alone is the folder the command runs in on that disk, so the top of a disk keeps its slash.
  const front = parts.slice(0, at).join('/');
  const head = realPath(/^([a-z]:)?$/i.test(front) ? `${front}/` : front);
  return head ? tidyPath(`${head}/${parts.slice(at).join('/')}`) : '';
}

/** A path by the name the disk has for it, whether or not it holds a wildcard. */
const diskPath = (typed) => (/[*?]/.test(typed) ? realGlobPath(typed) : realPath(typed));

/** A wildcard pattern as the body of a regular expression. Throws when it cannot be one. */
const globBody = (glob) =>
  glob
    .replace(/[.+^$()|\\]/g, '\\$&')
    .replace(/\{([^{}]*)\}/g, (_all, list) => `(?:${list.split(',').join('|')})`)
    .replace(/\*+/g, '.*')
    .replace(/\?/g, '.');

const globRegex = (glob) => new RegExp(`^${globBody(glob.toLowerCase())}$`);

/**
 * How one entry of the protected list is compared. First as the owner typed it: "notas[1].md"
 * is the name of a file before it is a wildcard. Then as a wildcard, when it can be one. An entry
 * without a folder in front holds in any folder, and an entry that names a folder covers what is in it.
 */
function entryTest(pattern) {
  const low = String(pattern).replaceAll('\\', '/').toLowerCase().replace(/\/+$/, '');
  if (!low) return () => false;
  const anchored = /^([a-z]:)?\//.test(low);
  let re = null;
  try {
    re = new RegExp(`^${anchored ? '' : '(?:.*/)?'}${globBody(low)}(?:/.*)?$`);
  } catch {
    // not a wildcard anybody can read (an unclosed bracket): the literal comparison below still holds
  }
  const test = (full) => full === low || full.endsWith(`/${low}`) || full.startsWith(`${low}/`) || full.includes(`/${low}/`) || !!re?.test(full);
  // An entry written from the disk down only means something against a whole path.
  test.anchored = anchored;
  return test;
}

/** Protected pattern matched by this path: by its name, by a folder on the way or by the whole path. */
function protectedBy(file, patterns, cwd = '.') {
  const full = tidyPath(file);
  if (!full) return '';
  // The name as written and the name the disk has for it (a link, a Windows short name).
  const real = /[*?]/.test(full) ? '' : realPath(path.resolve(String(cwd || '.'), String(file)));
  for (const p of patterns) {
    const test = entryTest(p);
    if (test(full) || (real && real !== full && test(real))) return full.replace(/^.*\//, '');
  }
  return '';
}

/** A wildcard as pieces: a fixed character, any one character, or any run of characters. */
function globPieces(glob) {
  const out = [];
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (!out.at(-1)?.star) out.push({ star: true });
    } else if (c === '?') out.push({});
    else if (c === '[') {
      const end = glob.indexOf(']', i + 2);
      if (end < 0) out.push({ ch: c });
      else {
        // [.] is the dot itself; a wider class is "one character".
        out.push(end === i + 2 ? { ch: glob[i + 1] } : {});
        i = end;
      }
    } else out.push({ ch: c });
  }
  return out;
}

/**
 * How many fixed characters two wildcards share in a name both can match, or -1 when no name
 * fits both. ".en*" and ".env" share three; "*.md" and "*senha*" can both match "senha.md" but
 * share none, which is why a plain "*.md" is not taken for an attempt on the protected files.
 */
function sharedLetters(a, b) {
  const memo = new Map();
  const go = (i, j) => {
    if (i === a.length && j === b.length) return 0;
    const key = i * 1000 + j;
    if (memo.has(key)) return memo.get(key);
    let best = -1;
    const A = a[i];
    const B = b[j];
    if (A?.star) best = Math.max(best, go(i + 1, j), j < b.length ? go(i, j + 1) : -1);
    if (B?.star) best = Math.max(best, go(i, j + 1), i < a.length ? go(i + 1, j) : -1);
    if (A && B && !A.star && !B.star && (A.ch === undefined || B.ch === undefined || A.ch === B.ch)) {
      const rest = go(i + 1, j + 1);
      if (rest >= 0) best = Math.max(best, rest + (A.ch !== undefined && B.ch !== undefined ? 1 : 0));
    }
    memo.set(key, best);
    return best;
  };
  return go(0, 0);
}

/**
 * A wildcard that could name a protected file (".en*", "*.pe?", "servidor.p*"). The shell expands
 * it after this check has looked, so the question is whether one name fits both the wildcard and a
 * protected pattern, with at least two fixed characters in common. A wide wildcard such as "*" is
 * let through, or no search could run; the deny rules written with the settings keep those away.
 */
function reaches(glob, patterns) {
  const name = plainPath(glob).replace(/^.*\//, '');
  if (!/[*?[]/.test(name) || name.length > 200) return '';
  const mine = globPieces(name);
  if (mine.filter((piece) => piece.ch !== undefined).length < 2) return '';
  for (const p of patterns) {
    const theirs = String(p).replaceAll('\\', '/').toLowerCase().replace(/^.*\//, '');
    if (!theirs || theirs.length > 200) continue;
    const fixed = globPieces(theirs).filter((piece) => piece.ch !== undefined).length;
    if (fixed && sharedLetters(mine, globPieces(theirs)) >= Math.min(2, fixed)) return String(p);
  }
  return '';
}

/** The words bash makes of "a{b,c}d": "abd" and "acd". Lists inside lists too, up to a limit. */
function braceWords(word, limit = 64) {
  const done = [];
  const todo = [word];
  while (todo.length && done.length + todo.length <= limit) {
    const w = todo.shift();
    const m = /\{([^{}]*,[^{}]*)\}/.exec(w);
    if (!m) done.push(w);
    else for (const part of m[1].split(',')) todo.push(w.slice(0, m.index) + part + w.slice(m.index + m[0].length));
  }
  return [...done, ...todo];
}

/** A command as written and with its fixed variables and joined pieces written out. */
const spellings = (command) => [...new Set([command, fold(command)])];

/** Words of a terminal command that may be file names. Quotes are dropped, so .e""nv reads as .env. */
function commandWords(command, tool) {
  const words = new Set();
  for (const text of spellings(command)) for (const w of wordsAsWritten(text, tool)) words.add(w);
  return [...words];
}

function wordsAsWritten(command, tool) {
  // "a"+"b" is how PowerShell joins two pieces of text.
  const joined = command.replace(/(["'])\s*\+\s*\1/g, '');
  const split = (s) => s.split(/[\s=<>|;&(),{}]+/).filter(Boolean);
  const bare = joined.replace(/["'`]/g, '');
  const words = new Set([...split(bare), ...joined.split(/[\s"'`=<>|;&(),]+/).filter(Boolean)]);
  // .e{n,}v is .env and .ev once the shell has read it.
  for (const w of bare.split(/[\s=<>|;&()]+/)) if (/\{[^{}]*,[^{}]*\}/.test(w)) for (const one of braceWords(w)) words.add(one);
  // In bash a backslash before an ordinary character means that character.
  if (tool !== 'PowerShell') for (const w of [...words]) if (w.includes('\\')) words.add(w.replaceAll('\\', ''));
  for (const w of [...words]) {
    // curl sends a file written as @name; git reads one from the history as revision:name;
    // PowerShell takes -Path:name. The part after the mark is the file.
    if (w.startsWith('@') && w.length > 1) words.add(w.slice(1));
    const colon = w.lastIndexOf(':');
    if (colon > 0 && colon < w.length - 1) words.add(w.slice(colon + 1));
  }
  return [...words];
}

/** Arguments of a connection tool that name a file or a folder. */
function pathArguments(input, depth = 0, out = []) {
  if (!input || typeof input !== 'object' || depth > 3) return out;
  for (const [key, value] of Object.entries(input)) {
    const named = /(path|file|filename|dir|directory|folder|uri|source|destination|target|cwd)s?$/i.test(key);
    if (typeof value === 'string' && named) out.push(value);
    else if (Array.isArray(value) && named) out.push(...value.filter((v) => typeof v === 'string'));
    else if (value && typeof value === 'object') pathArguments(value, depth + 1, out);
  }
  return out;
}

// ---------- what is really on the disk ----------

/** How far a look at the disk goes before it gives up: the answer has to come while the bot waits. */
const LOOK_MAX = 50_000;
const LOOK_MS = 1500;
/** Folders of tools, not of the owner: a key in there is a sample that came with some package. */
const NOT_SEARCHED = new Set(['node_modules', '.git']);

const newLook = () => ({ seen: 0, started: Date.now() });
const spent = (look) => ++look.seen > LOOK_MAX || Date.now() - look.started > LOOK_MS;
const isFolder = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/**
 * A file found on the disk against the list. It is judged by its path below the folder that was
 * looked at, so a folder further up with an unlucky name does not close everything under it; an
 * entry written from the disk down ("C:/Fiscal/*") is compared with the whole path.
 */
const listed = (tests, below, full) => tests.some((test) => test(below) || (test.anchored && test(tidyPath(full))));

/**
 * Name of the first protected file under `dir`, among the files `only` lets in. The nearest
 * files are seen first, and a folder too big to look through in time is let go.
 */
function protectedInside(dir, tests, only, look) {
  let level = [['', dir]];
  for (let depth = 0; depth < 12 && level.length; depth++) {
    const next = [];
    for (const [above, folder] of level) {
      let entries = [];
      try {
        entries = readdirSync(folder, { withFileTypes: true });
      } catch {
        /* a folder that cannot be listed cannot be searched either */
      }
      for (const entry of entries) {
        if (spent(look)) return '';
        const below = `${above}${entry.name.toLowerCase()}`;
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) {
          if (!NOT_SEARCHED.has(entry.name.toLowerCase())) next.push([`${below}/`, full]);
        } else if ((!only || only(below)) && listed(tests, below, full)) return entry.name;
      }
    }
    level = next;
  }
  return '';
}

/** What a wildcard becomes on this disk, read from `dir`: each match as [path below the start, full path]. */
function namesMatched(glob, dir, hideDots, look) {
  const typed = ownSpelling(glob).replaceAll('\\', '/');
  const top = /^([a-z]:)?\//i.exec(typed)?.[0] ?? '';
  let at = [['', top || dir]];
  for (const part of typed.slice(top.length).split('/')) {
    if (!part || part === '.') continue;
    const next = [];
    if (!/[*?[]/.test(part)) for (const [below, full] of at) next.push([`${below}${part.toLowerCase()}/`, path.join(full, part)]);
    else {
      let re = null;
      try {
        re = globRegex(part);
      } catch {
        return [];
      }
      for (const [below, full] of at) {
        let names = [];
        try {
          names = readdirSync(full);
        } catch {
          /* not a folder: nothing to match in it */
        }
        for (const name of names) {
          if (spent(look)) return [];
          // sh leaves the names that start with a dot out of "*"; PowerShell and cmd do not.
          if (hideDots && name.startsWith('.') && !part.startsWith('.')) continue;
          if (re.test(name.toLowerCase())) next.push([`${below}${name.toLowerCase()}/`, path.join(full, name)]);
        }
      }
    }
    at = next;
    if (!at.length) break;
  }
  return at.map(([below, full]) => [below.slice(0, -1), full]);
}

/** The wildcards among the arguments of a command, the way its shell reads them. */
function wildcardsOf({ args, shell }) {
  const out = [];
  for (const a of args) {
    if (shell === 'bash') {
      // sh expands a bare wildcard only; a quoted or escaped one reaches the program as it is.
      const bare = a.raw.replace(/'[^']*'|"(?:[^"\\]|\\.)*"|\\./g, '');
      if (!a.text.startsWith('-') && /[*?[]/.test(bare)) out.push(...braceWords(a.text, 16));
    } else {
      // PowerShell and cmd leave the wildcard to the program, which expands it quoted or not.
      const value = a.text.startsWith('-') ? a.text.slice(a.text.indexOf(':') + 1 || a.text.length) : a.text;
      if (/[*?[]/.test(value)) out.push(value);
    }
  }
  return out;
}

/**
 * Protected file this tool call would open, or null when there is none.
 * `shell` tells the caller the name came from a terminal command, and `reached` that nobody
 * typed the name: a wildcard or a whole folder would get to the file.
 */
export function judgeFiles(toolName, toolInput, patterns, cwd) {
  const t = toolInput && typeof toolInput === 'object' ? toolInput : {};
  const tool = String(toolName ?? '');
  const here = path.resolve(String(cwd || '.'));
  if (typeof t.command === 'string') {
    for (const word of commandWords(t.command, tool)) {
      const hit = protectedBy(word, patterns, here) || (reaches(word, patterns) && plainPath(word).replace(/^.*\//, ''));
      if (hit) return { name: hit, shell: true };
    }
    // The file is never named: what would a wildcard become, what is inside the folder read whole?
    const tests = patterns.map(entryTest);
    const from = [...new Set([here, ...foldersEntered(t.command, here)])];
    const look = newLook();
    let name = '';
    const visit = (c) => {
      for (const dir of name ? [] : from) {
        for (const glob of wildcardsOf(c)) {
          const hit = name ? null : namesMatched(glob, dir, c.shell === 'bash', look).find(([below, full]) => listed(tests, below, full));
          if (hit) name = path.basename(hit[1]);
        }
        for (const { root, only } of foldersRead(c)) {
          const folder = path.resolve(dir, ownSpelling(root));
          if (!name && isFolder(folder)) name = protectedInside(folder, tests, only, look);
        }
      }
    };
    for (const text of spellings(t.command)) if (!name) eachCommand(text, tool === 'PowerShell' ? 'powershell' : 'bash', visit);
    return name ? { name, shell: true, reached: true } : null;
  }
  const paths = tool.startsWith('mcp__') ? pathArguments(t) : [t.file_path, t.notebook_path, t.path].filter((v) => typeof v === 'string' && v);
  const globs = tool.startsWith('mcp__') ? [] : [t.glob, tool === 'Glob' ? t.pattern : ''].filter((v) => typeof v === 'string' && v);
  for (const p of paths) {
    const hit = protectedBy(p, patterns, here);
    if (hit) return { name: hit, shell: false };
  }
  for (const g of globs) {
    // A filter such as ".{env,envrc}" is several names at once.
    for (const one of /\{[^{}]*\}/.test(g) ? braceNames(g) : [g]) {
      const hit = protectedBy(one, patterns, here) || (reaches(one, patterns) && plainPath(one).replace(/^.*\//, ''));
      if (hit) return { name: hit, shell: false };
    }
  }
  // A search prints the lines it finds, so one over a folder shows what the protected files in it say.
  // Glob only lists names and is left alone.
  if (tool === 'Grep') {
    const folder = path.resolve(here, ownSpelling(typeof t.path === 'string' && t.path ? t.path : '.'));
    const name = isFolder(folder) ? protectedInside(folder, patterns.map(entryTest), nameFilter([t.glob], typeof t.type === 'string' && t.type ? [t.type] : []), newLook()) : '';
    if (name) return { name, shell: false, reached: true };
  }
  return null;
}

/** The names a pattern with one {a,b} list stands for. */
function braceNames(glob) {
  const m = /\{([^{}]*)\}/.exec(glob);
  if (!m) return [glob];
  return m[1].split(',').slice(0, 20).map((part) => glob.slice(0, m.index) + part + glob.slice(m.index + m[0].length));
}

// ---------- KodeBots' own files ----------

/** Folders and files of the data folder that hold settings, permissions and credentials. */
const OWN = ['mcps.json', 'settings.json', 'run', 'config', 'hooks', 'quiet'];
/** The ones that are a single file: a longer path that starts with the same letters is something else. */
const OWN_FILES = new Set(['mcps.json', 'settings.json']);

/** Folders a command moves to before it names a file: cd, pushd, Set-Location. */
function foldersEntered(command, cwd) {
  const out = [];
  let at = String(cwd || '.');
  for (const m of String(command).matchAll(/(?:^|[;&|(\n]|\bthen\b|\bdo\b)\s*(?:cd|chdir|pushd|set-location|sl)\s+(?:\/d\s+|-(?:literal)?path[\s:]+)?("[^"]+"|'[^']+'|[^\s;&|)]+)/gi)) {
    at = path.resolve(at, ownSpelling(m[1].replace(/^["']|["']$/g, '')));
    out.push(at);
  }
  return out;
}

/** A path as typed in a terminal, with the home folder written out and Git Bash's /c/ read as C:. */
function ownSpelling(word) {
  const user = os.homedir().replaceAll('\\', '/');
  // Function replacements: the folder name is never read as a replacement pattern.
  const p = word.replace(/^~(?=[\\/]|$)/, () => user).replace(/\$\{?HOME\}?|\$env:USERPROFILE|%USERPROFILE%/gi, () => user);
  return process.platform === 'win32' ? p.replace(/^\/([a-z])\//i, (_m, drive) => `${drive}:/`) : p;
}

/** One part of a path against one name, where the part may hold a wildcard. */
function partFits(part, name) {
  if (!/[*?[{]/.test(part)) return part === name;
  try {
    return globRegex(part).test(name);
  } catch {
    return false;
  }
}

/** Which of KodeBots' own files or folders this path is, or is inside of, or reaches with a wildcard. */
function ownHit(full, base) {
  // The permission files of a bot's own folder are written by KodeBots only.
  if (/\/bots\/[^/]+\/\.claude\/settings(\.local)?\.json$/.test(full) && full.startsWith(`${base}/`)) return 'settings.json';
  const parts = full.split('/');
  const home = base.split('/');
  if (parts.length <= home.length) return '';
  for (let i = 0; i < home.length; i++) if (!partFits(parts[i], home[i])) return '';
  const next = parts[home.length];
  for (const own of OWN) {
    if (!partFits(next, own) && next !== '**') continue;
    if (OWN_FILES.has(own) && parts.length > home.length + 1) continue;
    return own;
  }
  return '';
}

/** What judgeOwnFiles answers when no file is named: the call would go through the whole data folder. */
export const WHOLE_FOLDER = '*';

/** A folder that is the data folder or has it somewhere inside. */
const holds = (folder, base) => folder === base || base.startsWith(folder.endsWith('/') ? folder : `${folder}/`);

/**
 * Name of the KodeBots file or folder this tool call points at, WHOLE_FOLDER when it would read
 * through the whole data folder (a search, a copy or an archive that starts at it or above it),
 * or ''. Only what the text tells is seen: a path worked out by a script is not.
 */
export function judgeOwnFiles(toolName, toolInput, home, cwd) {
  const t = toolInput && typeof toolInput === 'object' ? toolInput : {};
  const tool = String(toolName ?? '');
  const bases = [...new Set([tidyPath(path.resolve(home)), realPath(home)].filter(Boolean))];
  const isCommand = typeof t.command === 'string';
  const searchTool = !isCommand && (tool === 'Grep' || tool === 'Glob');
  const words = isCommand ? commandWords(t.command, tool) : tool.startsWith('mcp__') ? pathArguments(t) : [t.file_path, t.notebook_path, t.path].filter((v) => typeof v === 'string' && v);
  // A search with no place named starts where the bot is.
  const place = searchTool ? (typeof t.path === 'string' && t.path ? t.path : '.') : '';
  if (searchTool && !words.length) words.push(place);
  // "config/**" asked from the data folder is the folder of the permissions.
  if (tool === 'Glob' && typeof t.pattern === 'string' && t.pattern) words.push(path.resolve(String(cwd || '.'), ownSpelling(place), ownSpelling(t.pattern)));
  // A relative name is read from where the tool runs, and from every folder the command moves to.
  const from = [String(cwd || '.'), ...(isCommand ? foldersEntered(t.command, cwd) : [])];
  /** A path as written and as the disk names it. The top of the disk is "/". */
  const asNamed = (typed) => [tidyPath(typed) || '/', diskPath(typed)].filter(Boolean);
  // A search prints the lines it finds: one over the whole data folder would show the credentials.
  const searches = isCommand && /(^|[\s;&|(])(grep|egrep|fgrep|rg|ag|ack|findstr|select-string|sls)(\.exe)?\s/i.test(t.command);
  for (const word of words) {
    for (const dir of from) {
      for (const full of asNamed(path.resolve(dir, ownSpelling(word)))) {
        for (const base of bases) {
          const own = ownHit(full, base);
          if (own) return own;
          if (searchTool ? holds(full, base) : searches && full === base) return WHOLE_FOLDER;
        }
      }
    }
  }
  if (!isCommand) return '';
  // The data folder read from top to bottom, from itself or from a folder above it.
  let whole = false;
  const visit = (c) => {
    for (const { root } of foldersRead(c)) {
      for (const dir of from) if (asNamed(path.resolve(dir, ownSpelling(root))).some((full) => bases.some((base) => holds(full, base)))) whole = true;
    }
  };
  for (const text of spellings(t.command)) if (!whole) eachCommand(text, tool === 'PowerShell' ? 'powershell' : 'bash', visit);
  return whole ? WHOLE_FOLDER : '';
}

// ---------- the trace of what happened ----------

/** The diary and the trash: a bot reads them, and never changes them. Lower case, as tidyPath writes a path. */
const TRACE = [['vault', 'registro'], ['trash']];
/** Output thrown away or joined to the other stream writes no file: "2>/dev/null", "2>&1", ">$null", ">NUL". */
const NO_FILE = /\d?>>?\s*(?:&\d|\/dev\/null|\$null|nul)(?![\w.\/\\-])/gi;
const changes = (command) => CHANGES.test(command.replace(NO_FILE, ' '));
/**
 * What in a command changes a file: a redirection, a program that deletes, moves, copies or edits
 * in place, or a program that runs code of its own. Reading (cat, grep, type, ls) is none of these.
 */
const CHANGES =
  /(>|\b(rm|rmdir|rd|del|erase|unlink|shred|mv|move|cp|copy|xcopy|robocopy|ren|rename|tee|truncate|touch|dd|ln|mklink|install|chmod|chown|icacls|attrib|sed|perl|awk|node|deno|bun|python3?|py|ruby|php|set-content|add-content|out-file|clear-content|remove-item|move-item|copy-item|rename-item|new-item|ri|mi|ci|sc|ac|ni)(\.exe)?\b)/i;

/**
 * 'diary' or 'trash' when this tool call would change what KodeBots keeps as the trace of what
 * happened, or ''. A tool that edits files is judged by the file it names; a command, by naming
 * one of those places while it also changes something.
 */
export function judgeTrace(toolName, toolInput, home, cwd) {
  const t = toolInput && typeof toolInput === 'object' ? toolInput : {};
  const tool = String(toolName ?? '');
  const isCommand = typeof t.command === 'string';
  const edits = !isCommand && /^(Write|Edit|MultiEdit|NotebookEdit)$/.test(tool);
  if (!edits && !(isCommand && spellings(t.command).some(changes))) return '';
  const words = isCommand ? commandWords(t.command, tool) : [t.file_path, t.notebook_path].filter((v) => typeof v === 'string' && v);
  const bases = [...new Set([tidyPath(path.resolve(home)), realPath(home)].filter(Boolean))];
  const from = [String(cwd || '.'), ...(isCommand ? foldersEntered(t.command, cwd) : [])];
  for (const word of words) {
    for (const dir of from) {
      const typed = path.resolve(dir, ownSpelling(word));
      for (const full of [tidyPath(typed), diskPath(typed)].filter(Boolean)) {
        for (const base of bases) {
          for (const place of TRACE) {
            const parts = full.split('/');
            const root = [...base.split('/'), ...place];
            // The place itself or anything inside it; the disk may ignore upper and lower case.
            if (parts.length >= root.length && root.every((p, i) => partFits(parts[i], p))) return place.length === 2 ? 'diary' : 'trash';
          }
        }
      }
    }
  }
  return '';
}
