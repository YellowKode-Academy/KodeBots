// Which tasks asked from the phone an open window asks the server for. Pure, so the rule can be
// tested without a window.

/**
 * At most one task for each bot, the oldest, and only for a bot that is in this window and free.
 * A second task for the same bot stays in the line, where the phone sees it waiting, until the
 * first one ends: taken now, it would sit inside the window where nobody sees it.
 */
export function pickForWindow<T extends { bot: string }>(waiting: readonly T[], free: (bot: string) => boolean): T[] {
  const taken = new Set<string>();
  const out: T[] = [];
  for (const p of waiting) {
    if (taken.has(p.bot) || !free(p.bot)) continue;
    taken.add(p.bot);
    out.push(p);
  }
  return out;
}
