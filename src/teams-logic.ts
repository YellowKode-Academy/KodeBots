// What the ready-teams screen decides, apart from how it is drawn, so it can be tested without a
// browser: which message a chosen file gets, whether the coordinator box starts ticked, and what
// each choice is said to mean.
import { shown } from '../shared/clean';
import { t } from './i18n';

/** A team file is text: far past this, it is something else. The server refuses a little above it. */
export const MAX_TEAM_FILE = 900_000;
/** A bot file is smaller still. */
export const MAX_BOT_FILE = 400_000;

/** What the screen says when a file had text nobody could see. Empty when it had none. */
export function hiddenNote(n: number): string {
  if (!n) return '';
  return n === 1
    ? t('Este arquivo tinha texto invisível, que foi retirado: 1 caractere. O que você lê aqui é exatamente o que será guardado.')
    : t('Este arquivo tinha texto invisível, que foi retirado: {n} caracteres. O que você lê aqui é exatamente o que será guardado.', { n });
}

/**
 * The instructions of a bot file as they will be stored, and how many characters that cannot be
 * seen its texts carry. The server takes them out again when it reads the file: this is only so
 * the owner reads, before sending, the same text that will be kept.
 */
export function readable(file: { soul?: unknown; bot?: { helpers?: unknown }; proofs?: unknown }): { soul: string; hidden: number } {
  const hidden = { n: 0 };
  const soul = shown(file.soul, 60_000, hidden);
  const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 48) : []).map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}));
  for (const hp of list(file.bot?.helpers)) for (const key of ['name', 'description', 'prompt']) shown(hp[key], 6000, hidden);
  for (const p of list(file.proofs)) for (const key of ['ask', 'expect']) shown(p[key], 2000, hidden);
  return { soul, hidden: hidden.n };
}

/** What the screen is told about who coordinates the company today. */
export interface BossNow {
  /** Name of the bot that coordinates, or '' when nobody does. */
  boss: string;
  /** That bot is still the coordinator the company started with, with its instructions as they came. */
  bossStarter: boolean;
}

/**
 * Whether the box "make this bot the coordinator" starts ticked. A team of the app takes the place
 * only of nobody or of the starter coordinator nobody touched: a coordinator the owner chose or
 * wrote stays until the owner says otherwise. A team from a file never starts ticked.
 */
export const bossTicked = (fromApp: boolean, now: BossNow): boolean => fromApp && (!now.boss || now.bossStarter);

/** What each choice of the coordinator box means for this team, in plain words. */
export function bossChoices(name: string, current: string): { ticked: string; unticked: string } {
  return {
    ticked: current
      ? t('Marcado: {name} passa a receber os seus pedidos e a dividir o trabalho entre todos os bots da empresa, no lugar de {current}.', { name, current })
      : t('Marcado: {name} passa a receber os seus pedidos e a dividir o trabalho entre todos os bots da empresa.', { name }),
    unticked: current
      ? t('Desmarcado: {current} continua dividindo o trabalho da empresa e passa a conhecer os bots deste time. {name} trabalha como especialista e não reparte tarefas, mesmo que as instruções dele falem em repartir: só o orquestrador da empresa faz isso.', { name, current })
      : t('Desmarcado: a empresa continua sem orquestrador, e você manda cada tarefa direto ao bot que deve fazer. {name} trabalha como especialista e não reparte tarefas, mesmo que as instruções dele falem em repartir.', { name }),
  };
}

/**
 * What the owner is told when bots of the team get another name here. Empty when none does. Only
 * the title of each bot's instructions follows the new name: the rest of the text is not touched.
 */
export function renameNote(bots: { name: string; was: string }[]): string {
  const list = bots.filter((b) => b.was);
  if (!list.length) return '';
  return t('Já existem na empresa bots com estes nomes, então os deste time entram com outro nome: {list}. Só o título das instruções de cada um muda. O resto das instruções do time ainda fala nos nomes originais, que nesta empresa são de outros bots: depois de instalar, abra as instruções e troque os nomes que mudaram.', {
    list: list.map((b) => `${b.was} → ${b.name}`).join(', '),
  });
}

/** What an exported team file left out or cut, as the server tells it. */
export interface Left {
  routines: number;
  tasksCut: string[];
  soulsCut: string[];
  masked: boolean;
}

/** One sentence for each thing the file left out or cut. Empty when the file holds everything. */
export function leftNotes(left: Left | undefined, max = 12): string[] {
  if (!left) return [];
  const out: string[] = [];
  if (left.routines === 1) out.push(t('Uma rotina destes bots ficou de fora do arquivo, que leva no máximo {max}.', { max }));
  else if (left.routines > 1) out.push(t('{n} rotinas destes bots ficaram de fora do arquivo, que leva no máximo {max}.', { n: left.routines, max }));
  if (left.tasksCut.length) out.push(t('A tarefa destas rotinas é longa demais para o arquivo e foi cortada no fim: {list}', { list: left.tasksCut.join(', ') }));
  if (left.soulsCut.length) out.push(t('As instruções destes bots são longas demais para o arquivo e foram cortadas no fim: {list}', { list: left.soulsCut.join(', ') }));
  if (left.masked) out.push(t('Uma credencial guardada nas suas conexões aparecia em um texto e foi trocada por ••• no arquivo.'));
  return out;
}

/** The name of the file a team is saved as. */
export function teamFileName(name: string): string {
  const base = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'time';
  return `${base}.kodeteam.json`;
}

/**
 * The file the owner picked, read, or the plain reason it cannot be what was asked for here. A file
 * of the other kind (a team where a bot was asked for, or the reverse) is told where it goes, and
 * one that is too big is said to be too big, instead of both being called "not a KodeBots file".
 */
export async function readPicked(want: 'bot' | 'team', picked: { size: number; text(): Promise<string> }): Promise<{ file: Record<string, unknown> } | { problem: string }> {
  const notOne = want === 'team' ? t('Este arquivo não é um time do KodeBots. Escolha um arquivo exportado em Bots → Times prontos.') : t('Este arquivo não é um bot do KodeBots. Escolha um arquivo exportado pela tela de um bot.');
  if (picked.size > (want === 'team' ? MAX_TEAM_FILE : MAX_BOT_FILE)) {
    return { problem: want === 'team' ? t('Este arquivo é grande demais para ser um time do KodeBots: um time salvo pelo KodeBots tem menos de 1 MB.') : t('Este arquivo é grande demais para ser um bot do KodeBots: um bot salvo pelo KodeBots tem menos de 400 KB.') };
  }
  let file: unknown;
  try {
    file = JSON.parse((await picked.text()).replace(/^\uFEFF/, ''));
  } catch {
    return { problem: notOne };
  }
  if (!file || typeof file !== 'object' || Array.isArray(file)) return { problem: notOne };
  const kind = (file as { kodebots?: unknown }).kodebots;
  if (want === 'team' && kind === 'bot') return { problem: t('Este arquivo é de um bot só. Feche esta janela e use "Importar um bot", na tela de Bots.') };
  if (want === 'bot' && kind === 'team') return { problem: t('Este arquivo é de um time, não de um bot só. Para trazê-lo, use "Times prontos", na tela de Bots, e depois "Importar um time de um arquivo".') };
  if (kind !== want) return { problem: notOne };
  // A bot is shown on this screen before the server sees it: it needs at least a name to show.
  if (want === 'bot' && !(file as { bot?: { name?: unknown } }).bot?.name) return { problem: notOne };
  return { file: file as Record<string, unknown> };
}
