// KodeBots: writes every bot action to the day's note in the company vault.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maskSecrets } from './mask.mjs';

const two = (n) => String(n).padStart(2, '0');

try {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  // Without the name of a tool there is no action to write down.
  if (input && typeof input === 'object' && typeof input.tool_name === 'string' && input.tool_name) {
    const now = new Date();
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'vault', 'Registro');
    mkdirSync(dir, { recursive: true });
    const t = input.tool_input ?? {};
    // Credentials are hidden before the cut, so half a password never stays at the end of the line.
    const detail = maskSecrets(String(t.command ?? t.file_path ?? t.url ?? t.query ?? t.pattern ?? t.description ?? '').replace(/\s+/g, ' ')).slice(0, 200);
    // The folder of the bot, whichever way the system writes the path.
    const bot = String(input.cwd ?? '').split(/[\\/]+/).filter(Boolean).pop() ?? '';
    // The day and the hour both follow the owner's clock.
    const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
    appendFileSync(path.join(dir, `${day}.md`), `- ${now.toTimeString().slice(0, 8)} **${bot}** ${input.tool_name}${detail ? `: ${detail}` : ''}\n`);
  }
} catch {
  /* logging must never stop the bot */
}
