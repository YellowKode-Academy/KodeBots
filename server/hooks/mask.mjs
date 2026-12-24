// KodeBots: hides credentials in a line of text before it is written where people and bots can
// read it (the diary, the history of a conversation). It knows the usual shapes; a secret
// written in a shape nobody uses for secrets passes, so this is a net, not a guarantee.

const HIDDEN = '***';
/** A value on a command line: quoted, or up to the next space or separator. */
const VALUE = `("[^"]*"|'[^']*'|[^\\s"'&;|]+)`;
/** Names that hold a credential, alone or inside a longer name (API_KEY, db-password, senhaDoBanco). */
const NAME = `[\\w.-]*(?:key|token|secret|passw(?:or)?d|pwd|senha|credential)[\\w.-]*`;

const RULES = [
  // Authorization: Bearer abc, or the bare value
  [/\b(authorization)(\s*[:=]\s*)((?:bearer|basic|token)\s+)?[^\s"']+/gi, (_m, name, gap, kind) => `${name}${gap}${kind ?? ''}${HIDDEN}`],
  // Bearer abc / Basic abc anywhere else
  [/\b(bearer|basic|token)(\s+)[\w.~+/=-]{4,}/gi, (_m, kind, gap) => `${kind}${gap}${HIDDEN}`],
  // Headers that are a credential by themselves: "X-Api-Key: abc", "Cookie: a=b"
  [/\b(x-api-key|api-key|apikey|x-auth-token|cookie|set-cookie)(\s*:\s*)[^"'\r\n]+/gi, (_m, name, gap) => `${name}${gap}${HIDDEN}`],
  // user:password@ inside an address
  [/(\b[a-z][\w+.-]*:\/\/[^\s/:@"']*):[^\s/@"']+@/gi, (_m, start) => `${start}:${HIDDEN}@`],
  // NAME=value and NAME: value, also as --name=value
  [new RegExp(`(${NAME})(\\s*[=:]\\s*)${VALUE}`, 'gi'), (_m, name, gap) => `${name}${gap}${HIDDEN}`],
  // --password value, --token value
  [new RegExp(`(--${NAME})(\\s+)(?!-)${VALUE}`, 'gi'), (_m, name, gap) => `${name}${gap}${HIDDEN}`],
  // curl -u user:password
  [new RegExp(`(\\s(?:-u|--user)\\s+["']?[^\\s:"']+):[^\\s"']+`, 'g'), (_m, start) => `${start}:${HIDDEN}`],
  // Programs whose -p is a password: sshpass -p x, mysql -px, docker login -p x
  [new RegExp(`\\b(sshpass\\s+-p\\s*|(?:mysql|mysqldump|mariadb)\\b[^|;&]*?\\s-p|docker\\s+login\\b[^|;&]*?\\s-p\\s+)${VALUE}`, 'gi'), (_m, start) => `${start}${HIDDEN}`],
  // Tokens that say what they are by their own shape
  [/\b(?:sk-[\w-]{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,})/g, () => HIDDEN],
];

/** The text with every credential it can recognise replaced by ***. */
export function maskSecrets(text) {
  let out = String(text ?? '');
  for (const [pattern, replace] of RULES) out = out.replace(pattern, replace);
  return out;
}
