/**
 * The few words of the game, in the three languages of KodeBots. The game is a page of its own
 * (it also runs outside the app, from a plain folder), so its words live here and not in the
 * app's dictionaries. The three lists must have the same keys: tests/unit/game-texts.test.mjs.
 */
export type Lang = 'en' | 'es' | 'pt';
export const LANGS: readonly Lang[] = ['en', 'es', 'pt'];
export const LANG_TAG: Record<Lang, string> = { en: 'en', es: 'es', pt: 'pt-BR' };

type Words = Record<string, string>;

const en: Words = {
  name: 'Delegate!',
  pageTitle: 'Delegate! A KodeBots game',
  tagline: 'Tap the bot that matches each job before it lands on your desk.',
  keys: 'Keyboard: ← ↓ → for the bots, space for Maestro.',
  tip: 'Each job has the shape and the color of its bot. Tap that bot.',
  ready: 'Get ready…',
  handed: 'Delegated!',
  missed: '{day}: deadline missed',
  play: 'Play',
  paused: 'Paused',
  resume: 'Continue',
  restart: 'Start over',
  again: 'Play again',
  pause: 'Pause (P)',
  sound: 'Sound (M)',
  language: 'Language (L)',
  field: 'Game area. Use the arrow keys for the bots and space for Maestro.',
  day0: 'Monday',
  day1: 'Tuesday',
  day2: 'Wednesday',
  day3: 'Thursday',
  day4: 'Friday',
  short0: 'M',
  short1: 'T',
  short2: 'W',
  short3: 'T',
  short4: 'F',
  kind0: 'research',
  kind1: 'code',
  kind2: 'writing',
  maestro: 'delegate',
  delivered: '{day} delivered!',
  perfect: 'Perfect day!',
  deadline: 'Deadline!',
  overTitle: '{day}: the pile won',
  wonTitle: 'Week delivered!',
  score: 'Score',
  best: 'Best',
  newBest: 'New best!',
  comboBest: 'Longest streak: {n}',
  about: 'In real life, KodeBots gives a one-person company a team of bots like these. You decide, they do the work. Free and open source.',
  link: 'See KodeBots on GitHub',
  share: 'Share',
  copied: 'Copied!',
  shareText: 'I scored {score} in Delegate!, the KodeBots game. Can you beat it?',
  noscript: 'This game needs JavaScript.',
};

const es: Words = {
  name: '¡Delega!',
  pageTitle: '¡Delega! Un juego de KodeBots',
  tagline: 'Toca el bot que corresponde a cada tarea antes de que caiga en tu escritorio.',
  keys: 'Teclado: ← ↓ → para los bots, espacio para Maestro.',
  tip: 'Cada tarea tiene la forma y el color de su bot. Toca ese bot.',
  ready: 'Atención…',
  handed: '¡Delegado!',
  missed: '{day}: fecha límite perdida',
  play: 'Jugar',
  paused: 'En pausa',
  resume: 'Continuar',
  restart: 'Empezar de nuevo',
  again: 'Jugar de nuevo',
  pause: 'Pausa (P)',
  sound: 'Sonido (M)',
  language: 'Idioma (L)',
  field: 'Área de juego. Usa las flechas para los bots y la barra espaciadora para Maestro.',
  day0: 'Lunes',
  day1: 'Martes',
  day2: 'Miércoles',
  day3: 'Jueves',
  day4: 'Viernes',
  short0: 'L',
  short1: 'M',
  short2: 'X',
  short3: 'J',
  short4: 'V',
  kind0: 'investigar',
  kind1: 'código',
  kind2: 'texto',
  maestro: 'delegar',
  delivered: '¡{day} entregado!',
  perfect: '¡Día perfecto!',
  deadline: '¡La fecha límite!',
  overTitle: '{day}: ganó el montón',
  wonTitle: '¡Semana entregada!',
  score: 'Puntos',
  best: 'Récord',
  newBest: '¡Nuevo récord!',
  comboBest: 'Racha más larga: {n}',
  about: 'En la vida real, KodeBots le da a una empresa de una sola persona un equipo de bots como estos. Tú decides, ellos hacen el trabajo. Gratis y de código abierto.',
  link: 'Ver KodeBots en GitHub',
  share: 'Compartir',
  copied: '¡Copiado!',
  shareText: 'Hice {score} puntos en ¡Delega!, el juego de KodeBots. ¿Me ganas?',
  noscript: 'Este juego necesita JavaScript.',
};

const pt: Words = {
  name: 'Delega!',
  pageTitle: 'Delega! Um jogo do KodeBots',
  tagline: 'Toque no bot que combina com cada tarefa antes que ela caia na sua mesa.',
  keys: 'Teclado: ← ↓ → para os bots, espaço para o Maestro.',
  tip: 'Cada tarefa tem a forma e a cor do seu bot. Toque nesse bot.',
  ready: 'Atenção…',
  handed: 'Delegado!',
  missed: '{day}: prazo perdido',
  play: 'Jogar',
  paused: 'Em pausa',
  resume: 'Continuar',
  restart: 'Começar de novo',
  again: 'Jogar de novo',
  pause: 'Pausa (P)',
  sound: 'Som (M)',
  language: 'Idioma (L)',
  field: 'Área do jogo. Use as setas para os bots e a barra de espaço para o Maestro.',
  day0: 'Segunda',
  day1: 'Terça',
  day2: 'Quarta',
  day3: 'Quinta',
  day4: 'Sexta',
  short0: 'S',
  short1: 'T',
  short2: 'Q',
  short3: 'Q',
  short4: 'S',
  kind0: 'pesquisa',
  kind1: 'código',
  kind2: 'texto',
  maestro: 'delegar',
  delivered: '{day} entregue!',
  perfect: 'Dia perfeito!',
  deadline: 'O prazo!',
  overTitle: '{day}: a pilha venceu',
  wonTitle: 'Semana entregue!',
  score: 'Pontos',
  best: 'Recorde',
  newBest: 'Novo recorde!',
  comboBest: 'Maior sequência: {n}',
  about: 'Na vida real, o KodeBots dá a uma empresa de uma pessoa só um time de bots como estes. Você decide, eles fazem o trabalho. Gratuito e de código aberto.',
  link: 'Ver o KodeBots no GitHub',
  share: 'Compartilhar',
  copied: 'Copiado!',
  shareText: 'Fiz {score} pontos no Delega!, o jogo do KodeBots. Você faz mais?',
  noscript: 'Este jogo precisa de JavaScript.',
};

export const WORDS: Record<Lang, Words> = { en, es, pt };

/**
 * A text of the game in one language, with `{slots}` filled in. A key that does not exist comes
 * back as the key, never as a blank. Values are joined by position, never through a replacement
 * pattern, so a score or a name can hold any character.
 */
export function say(lang: Lang, key: string, values: Record<string, string | number> = {}): string {
  const dict = Object.prototype.hasOwnProperty.call(WORDS, lang) ? WORDS[lang] : WORDS.en;
  const text = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : Object.prototype.hasOwnProperty.call(WORDS.en, key) ? WORDS.en[key] : key;
  let out = '';
  let from = 0;
  for (const m of text.matchAll(/\{(\w+)\}/g)) {
    const at = m.index ?? 0;
    const value = Object.prototype.hasOwnProperty.call(values, m[1]) ? String(values[m[1]]) : m[0];
    out += text.slice(from, at) + value;
    from = at + m[0].length;
  }
  return out + text.slice(from);
}

/** The game's language for a language tag ("pt-BR", "es-419", "en_US"), or null when it has none. */
export function langOf(tag: unknown): Lang | null {
  if (typeof tag !== 'string') return null;
  const two = tag.trim().slice(0, 2).toLowerCase();
  const rest = tag.trim().slice(2, 3);
  if (rest && rest !== '-' && rest !== '_') return null;
  return two === 'en' || two === 'es' || two === 'pt' ? two : null;
}

/** First language the game speaks among what was asked for, in order. English when none. */
export function pickLang(wanted: readonly unknown[]): Lang {
  for (const tag of wanted) {
    const lang = langOf(tag);
    if (lang) return lang;
  }
  return 'en';
}

export function nextLang(lang: Lang): Lang {
  return LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length];
}
