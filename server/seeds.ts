/**
 * What a new installation starts with: the three starter bots and the
 * coordinator, in the language chosen for the installation. Pure data, no I/O.
 * Ids, names, colors and shapes are the same in every language; only the text
 * a person or the model reads changes.
 */
import type { Locale } from '../shared/i18n';

/** A bot record as the API stores it, without the helpers (the caller adds `helpers: []`). */
export interface SeedBot {
  id: string;
  name: string;
  role: string;
  color: string;
  shape: string;
  /** Starter bots follow the permission mode of the Settings. */
  mode: 'inherit';
  model: string;
  mcps: string[];
}

/** A starter bot plus the text of its SOUL.md. */
export interface SeedBotWithSoul extends SeedBot {
  soul: string;
}

type SeedId = 'lupa' | 'tinta' | 'byte' | 'maestro';

/** Id of the coordinator bot, the same in every language. */
export const BOSS_ID = 'maestro';

const TEXT: Record<Locale, Record<SeedId, { role: string; mission: string }>> = {
  pt: {
    lupa: { role: 'Pesquisa', mission: 'Pesquisar na web e nos arquivos da empresa, comparar fontes e entregar resumos curtos com os links.' },
    tinta: { role: 'Redação e análise', mission: 'Transformar pesquisa e dados em relatórios, propostas e textos claros para o dono da empresa.' },
    byte: { role: 'Código', mission: 'Escrever, corrigir e explicar código e pequenos scripts de automação.' },
    maestro: {
      role: 'Coordenação',
      mission: 'Receber os pedidos do dono, dividir o trabalho entre os bots certos, conferir o que eles entregam e devolver uma resposta única e clara.',
    },
  },
  en: {
    lupa: { role: 'Research', mission: "Research the web and the company's files, compare sources and deliver short summaries with the links." },
    tinta: { role: 'Writing and analysis', mission: 'Turn research and data into clear reports, proposals and texts for the owner of the company.' },
    byte: { role: 'Code', mission: 'Write, fix and explain code and small automation scripts.' },
    maestro: {
      role: 'Coordination',
      mission: "Receive the owner's requests, split the work among the right bots, check what they deliver and return a single, clear answer.",
    },
  },
  es: {
    lupa: { role: 'Investigación', mission: 'Investigar en la web y en los archivos de la empresa, comparar fuentes y entregar resúmenes cortos con los enlaces.' },
    tinta: { role: 'Redacción y análisis', mission: 'Convertir investigación y datos en informes, propuestas y textos claros para el dueño de la empresa.' },
    byte: { role: 'Código', mission: 'Escribir, corregir y explicar código y pequeños scripts de automatización.' },
    maestro: {
      role: 'Coordinación',
      mission: 'Recibir los pedidos del dueño, repartir el trabajo entre los bots adecuados, revisar lo que entregan y devolver una respuesta única y clara.',
    },
  },
};

/** Mission line of a bot created by hand, before the owner writes one. */
const BLANK_MISSION: Record<Locale, string> = {
  pt: 'Descreva aqui o que este bot faz.',
  en: 'Describe here what this bot does.',
  es: 'Describe aquí lo que hace este bot.',
};

// The Portuguese text is what existing installations already have on disk: keep it byte for byte.
const SOUL: Record<Locale, (name: string, role: string, mission: string) => string> = {
  pt: (name, role, mission) => `# ${name}

## Missão
${mission}

## Como trabalha
- Confirma o objetivo em uma frase antes de começar.
- Trabalha dentro da própria pasta e avisa antes de mexer fora dela.
- Entrega primeiro o resultado, depois os detalhes.

## Limites
- Não inventa dados: quando não sabe, diz que não sabe.
- Não apaga nem envia nada para fora sem pedido explícito.

## Tom de voz
Função: ${role}. Fala em português do Brasil, de forma direta e amigável, sem jargão.
`,
  en: (name, role, mission) => `# ${name}

## Mission
${mission}

## How you work
- Confirm the goal in one sentence before you start.
- Work inside your own folder, and warn the owner before you touch anything outside it.
- Deliver the result first, then the details.

## Limits
- Never make up data: when you don't know something, say you don't know.
- Never delete anything or send anything outside without an explicit request.

## Tone of voice
Role: ${role}. Speak English, in a direct and friendly way, with no jargon.
`,
  es: (name, role, mission) => `# ${name}

## Misión
${mission}

## Cómo trabajas
- Confirma el objetivo en una frase antes de empezar.
- Trabaja dentro de tu propia carpeta y avisa antes de tocar algo fuera de ella.
- Entrega primero el resultado y después los detalles.

## Límites
- No inventes datos: cuando no sepas algo, di que no lo sabes.
- No elimines ni envíes nada hacia afuera sin que te lo pidan de forma explícita.

## Tono de voz
Función: ${role}. Habla en español, de forma directa y amable, sin jerga.
`,
};

/** Text of a bot's SOUL.md. */
export function soulTemplate(locale: Locale, name: string, role: string, mission: string): string {
  return SOUL[locale](name, role, mission);
}

/** Placeholder mission for a bot the owner creates without describing it. */
export function blankMission(locale: Locale): string {
  return BLANK_MISSION[locale];
}

const base = (locale: Locale, id: SeedId, name: string, color: string, shape: string): SeedBot => ({
  id,
  name,
  role: TEXT[locale][id].role,
  color,
  shape,
  mode: 'inherit',
  model: '',
  mcps: [],
});

const withSoul = (locale: Locale, bot: SeedBot): SeedBotWithSoul => ({
  ...bot,
  soul: soulTemplate(locale, bot.name, bot.role, TEXT[locale][bot.id as SeedId].mission),
});

/** The three bots a new company starts with. A new array and new objects on every call. */
export function seedBots(locale: Locale): SeedBotWithSoul[] {
  return [
    withSoul(locale, base(locale, 'lupa', 'Lupa', '#2ec4b6', 'blob')),
    withSoul(locale, base(locale, 'tinta', 'Tinta', '#ff6f91', 'squircle')),
    withSoul(locale, base(locale, 'byte', 'Byte', '#ffc93c', 'hex')),
  ];
}

/** The coordinator every company starts with. */
export function bossSeed(locale: Locale): SeedBot {
  return base(locale, BOSS_ID, 'Maestro', '#6b4eff', 'squircle');
}

/** Mission of the coordinator, for its SOUL.md. */
export function bossMission(locale: Locale): string {
  return TEXT[locale].maestro.mission;
}
