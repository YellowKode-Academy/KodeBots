// The words the computer shows about tasks from the phone: what a request card says when a task
// sent from the phone raised it, and what the switch in the Settings promises. Pure, so a test
// reads them without a browser.
import { t } from './i18n';

/** What a request card needs to know about the request. */
export interface CardAsk {
  kind: 'access' | 'help';
  /** Only on a request raised by a task from the phone: that task as it was asked there. */
  asked?: string;
}

/**
 * The lines of a request card that depend on who is asking and where the task came from.
 * `origin` is empty for a task of the computer. For one sent from the phone it says so and quotes
 * the task: the owner must not approve an access thinking it is for their own work.
 */
export function cardWords(r: CardAsk, name: string): { kicker: string; origin: string } {
  const kicker = r.kind === 'help' ? t('{name} precisa de você', { name }) : t('{name} precisa da sua aprovação', { name });
  if (r.asked === undefined) return { kicker, origin: '' };
  const from = r.asked ? t('Este pedido veio de uma tarefa enviada pelo celular: “{task}”', { task: r.asked }) : t('Este pedido veio de uma tarefa enviada pelo celular.');
  // The yes to an access outlives the task: said here, where the decision is made.
  const after = r.kind === 'access' ? ` ${t('Se você aprovar, {name} continua com esse acesso nas próximas tarefas, também nas pedidas pelo celular.', { name })}` : '';
  return { kicker, origin: from + after };
}

/** The switch that lets the phone ask for tasks: what it does, in two short sentences. */
export const phoneTasksHint = () => t('A página do celular ganha um campo para pedir uma tarefa a um bot e mostra a resposta. O bot trabalha neste computador, com as mesmas permissões e os mesmos limites de sempre.');

/** What the owner should know before turning that switch on, one short line each. */
export const phoneTasksCautions = () => [
  t('Quem pode pedir: qualquer pessoa que tenha o endereço da página e esteja no seu Wi-Fi.'),
  t('O que uma resposta pode trazer: tudo o que aquele bot consegue ler.'),
  t('Onde um acesso novo é liberado: só aqui, no computador. Com isto ligado, nenhum pedido de acesso é respondido pelo celular.'),
];
