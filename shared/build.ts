/** Pure logic shared by the server and the settings screen, so the preview is exactly what gets written. */

export type Tri = 'allow' | 'deny' | 'auto';
export type Flag = 'on' | 'off' | 'auto';

export interface McpPerm {
  /** Applies to every tool of the connection. */
  all: Tri;
  /** Per-tool choices, used while "all" is automatic or allowed. */
  tools: Record<string, Tri>;
}

export interface PermInput {
  tools: Record<string, Tri>;
  mcp: Record<string, McpPerm>;
  allow: string[];
  deny: string[];
  flags: Record<string, Flag>;
  /** Ready-made automations (hooks) that are switched on. */
  recipes: Record<string, boolean>;
  /** Hooks written by hand on the automations screen. */
  customHooks: CustomHook[];
  effort: string;
  /** Language the bots answer in. Empty leaves it to Claude Code. */
  language?: string;
  /** File patterns of the "protect" automation. They also become deny rules, which is what keeps searches away from those files. */
  protect?: string[];
  baseSettings: Record<string, unknown>;
}

/** What only the server knows when it writes the file for a run. The preview on the screen leaves it out. */
export interface RunInfo {
  /** Full path of the Node that runs the automation scripts, so they do not depend on what `node` means in a terminal. */
  node?: string;
  /** The installed Claude Code starts the script by itself, with no terminal in between (hooks with `args`). */
  direct?: boolean;
  /** The installed Claude Code refuses the action when a guard cannot run (`onFailure`). */
  failClosed?: boolean;
  /** Deny rules the server adds, such as the ones for KodeBots' own files. */
  deny?: string[];
}

export interface CustomHook {
  event: string;
  matcher: string;
  command: string;
}

export const HOOK_EVENTS = ['PreToolUse', 'PostToolUse', 'UserPromptSubmit', 'Stop', 'SubagentStop', 'SessionStart', 'SessionEnd', 'Notification'];

/** Automations shipped with the app. Each one is a small script in the KodeBots hooks folder. */
export const RECIPES: Record<string, { event: string; matcher: string; script: string; guard?: boolean }> = {
  guard: { event: 'PreToolUse', matcher: 'Bash|PowerShell', script: 'guard.mjs cmd', guard: true },
  // The last part is a pattern: the tools of every connection, where a file can be named in an argument.
  protect: { event: 'PreToolUse', matcher: 'Read|Edit|Write|NotebookEdit|Grep|Glob|Bash|PowerShell|mcp__.*', script: 'guard.mjs files', guard: true },
  backup: { event: 'PreToolUse', matcher: 'Edit|Write|NotebookEdit', script: 'backup.mjs' },
  log: { event: 'PostToolUse', matcher: '', script: 'log.mjs' },
};

/**
 * An absolute path the way Claude Code's permission rules want it: `//` starts at the root of the
 * disk and, on Windows, `C:\Users\ana` is written `/c/Users/ana`.
 */
export function rulePath(file: string): string {
  // The path is read as a gitignore pattern, so its own wildcard characters are escaped.
  const full = file.replaceAll('\\', '/').replace(/\/+$/, '').replace(/[[\]*?]/g, (c) => `\\${c}`);
  const drive = /^([A-Za-z]):\/?(.*)$/.exec(full);
  return drive ? `//${drive[1].toLowerCase()}/${drive[2]}` : `/${full}`;
}

/**
 * Deny rules that keep the file tools of a bot away from KodeBots' own settings and credentials.
 * Read rules also cover searches; Edit rules cover every tool that writes. A terminal command can
 * still reach these files in ways the rules do not see: the guard automation covers the plain cases.
 */
export function ownFilesDeny(home: string): string[] {
  const base = rulePath(home);
  return ['mcps.json', 'settings.json', 'run/**', 'config/**', 'hooks/**'].flatMap((p) => [`Read(${base}/${p})`, `Edit(${base}/${p})`]);
}

/** Deny rules for the protected file patterns, anywhere on the disk. A pattern with characters a rule cannot hold is left to the automation. */
export function protectDeny(patterns: string[]): string[] {
  return patterns
    .filter((p) => /^[^()\r\n"]{1,80}$/.test(p))
    .map((p) => {
      // Typed the Windows way: the rule wants forward slashes, and a full path starts at the disk.
      const slashed = p.replaceAll('\\', '/');
      const drive = /^([A-Za-z]):\/(.*)$/.exec(slashed);
      if (drive) return `//${drive[1].toLowerCase()}/${drive[2]}`;
      return slashed.startsWith('/') ? `/${slashed}` : `//**/${slashed}`;
    })
    .flatMap((p) => [`Read(${p})`, `Edit(${p})`]);
}

export const FLAG_KEYS = ['alwaysThinkingEnabled', 'autoMemoryEnabled', 'disableAllHooks'];

/** Tools Claude Code 2.1 reports on start. The live list from the installed version is merged over this. */
export const BUILTIN_TOOLS = [
  'Read', 'Glob', 'Grep', 'Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell', 'Monitor', 'WebSearch', 'WebFetch',
  'Agent', 'Skill', 'Workflow', 'TodoWrite', 'ToolSearch', 'SendMessage', 'TaskOutput', 'TaskStop',
  'CronCreate', 'CronDelete', 'CronList', 'ScheduleWakeup', 'PushNotification', 'RemoteTrigger',
  'EnterWorktree', 'ExitWorktree', 'ListMcpResourcesTool', 'ReadMcpResourceTool', 'ReadMcpResourceDirTool', 'DesignSync', 'ReportFindings', 'ShareOnboardingGuide',
];

/**
 * Builds the settings.json content. Only the connections named in `connections` are considered:
 * all of them for the company preview, a bot's own for a run.
 */
export function buildSettings(s: PermInput, connections: string[], hooksDir: string, run: RunInfo = {}): Record<string, unknown> {
  // The base file is free JSON typed by the owner: a part with the wrong shape is left out, never passed on.
  const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const base = record(s.baseSettings);
  const basePerms = record(base.permissions);
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  const allow = [...list(basePerms.allow)];
  const deny = [...list(basePerms.deny)];

  for (const [tool, tri] of Object.entries(s.tools ?? {})) {
    if (tri === 'allow') allow.push(tool);
    if (tri === 'deny') deny.push(tool);
  }
  for (const name of connections) {
    const perm = s.mcp?.[name];
    if (!perm) continue;
    if (perm.all === 'deny') {
      deny.push(`mcp__${name}__*`);
      continue;
    }
    if (perm.all === 'allow') allow.push(`mcp__${name}__*`);
    for (const [tool, tri] of Object.entries(perm.tools ?? {})) {
      if (tri === 'deny') deny.push(`mcp__${name}__${tool}`);
      if (tri === 'allow' && perm.all !== 'allow') allow.push(`mcp__${name}__${tool}`);
    }
  }
  allow.push(...(s.allow ?? []));
  deny.push(...(s.deny ?? []));
  if (s.recipes?.protect) deny.push(...protectDeny(s.protect ?? []));
  deny.push(...(run.deny ?? []));

  const out: Record<string, unknown> = { ...base };
  for (const key of FLAG_KEYS) {
    if (s.flags?.[key] === 'on') out[key] = true;
    if (s.flags?.[key] === 'off') out[key] = false;
  }
  if (s.effort) out.effortLevel = s.effort;
  if (s.language) out.language = s.language;

  type Hook = { type: string; command: string; args?: string[]; onFailure?: string };
  type Entry = { matcher?: string; hooks: Hook[] };
  const hooks: Record<string, Entry[]> = {};
  for (const [event, entries] of Object.entries(record(base.hooks))) {
    const kept = (Array.isArray(entries) ? entries : []).filter((e): e is Entry => !!e && typeof e === 'object' && Array.isArray((e as Entry).hooks) && (e as Entry).hooks.length > 0);
    if (kept.length) hooks[event] = kept;
  }
  delete out.hooks; // rebuilt below from the parts that have the right shape
  const add = (event: string, matcher: string, hook: Omit<Hook, 'type'>) => (hooks[event] ??= []).push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', ...hook }] });
  const dir = hooksDir.replaceAll('\\', '/');
  // A full path written without quotes means the same in every terminal; one with spaces does not,
  // so without the direct start it falls back to the `node` the terminal finds.
  const node = run.node?.replaceAll('\\', '/') ?? '';
  const plain = /^[\w./:~-]+$/.test(node) ? node : 'node';
  for (const [id, r] of Object.entries(RECIPES)) {
    if (!s.recipes?.[id]) continue;
    const [file, ...args] = r.script.split(' ');
    // A guard that cannot run must stop the action; the diary and the backup must never stop a bot.
    const strict = run.failClosed && r.guard ? { onFailure: 'block' } : {};
    if (run.direct && node) add(r.event, r.matcher, { command: node, args: [`${dir}/${file}`, ...args], ...strict });
    else add(r.event, r.matcher, { command: [plain, `"${dir}/${file}"`, ...args].join(' '), ...strict });
  }
  for (const h of s.customHooks ?? []) {
    // An entry missing a field is skipped: one bad line must not stop every bot.
    if (!h || typeof h.command !== 'string' || !h.command.trim() || !HOOK_EVENTS.includes(h.event)) continue;
    add(h.event, String(h.matcher ?? '').trim(), { command: h.command.trim() });
  }
  if (Object.keys(hooks).length) out.hooks = hooks;
  const permissions: Record<string, unknown> = { ...basePerms };
  delete permissions.defaultMode; // the mode always travels on the command line
  delete permissions.allow;
  delete permissions.deny;
  if (allow.length) permissions.allow = [...new Set(allow)];
  if (deny.length) permissions.deny = [...new Set(deny)];
  // Always rebuilt: the base file's own block (with a mode in it, or with the wrong shape) never goes out as it came.
  if (Object.keys(permissions).length) out.permissions = permissions;
  else delete out.permissions;
  return out;
}
