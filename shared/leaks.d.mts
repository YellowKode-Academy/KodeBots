/** What each rule looks for: its name and its pattern. */
export const RULES: [string, RegExp][];
/** The rules for texts people write: a typed password. */
export const PROSE_RULES: [string, RegExp][];
/** Findings in one text: the line and the rule of each, never the value. */
export function findSecrets(text: string, options?: { lock?: boolean; prose?: boolean }): { line: number; rule: string }[];
