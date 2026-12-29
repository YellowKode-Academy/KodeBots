import type { Dict } from '../../../shared/i18n';

/** phone (asking the bots for tasks from the phone): Portuguese source text -> en. */
const dict: Dict = {
  "Pedir tarefas aos bots pelo celular": "Ask the bots for tasks on the phone",
  "Tarefas pelo celular ligadas": "Tasks from the phone turned on",
  "Tarefas pelo celular desligadas": "Tasks from the phone turned off",
  "A página do celular ganha um campo para pedir uma tarefa a um bot e mostra a resposta. O bot trabalha neste computador, com as mesmas permissões e os mesmos limites de sempre.": "The phone page gets a field to ask a bot for a task, and shows the answer. The bot works on this computer, with the same permissions and the same limits as always.",
  "Quem pode pedir: qualquer pessoa que tenha o endereço da página e esteja no seu Wi-Fi.": "Who can ask: anyone who has the address of the page and is on your Wi-Fi.",
  "O que uma resposta pode trazer: tudo o que aquele bot consegue ler.": "What an answer can carry: anything that bot is able to read.",
  "Onde um acesso novo é liberado: só aqui, no computador. Com isto ligado, nenhum pedido de acesso é respondido pelo celular.": "Where a new access is granted: only here, at the computer. While this is on, no access request is answered on the phone.",
  "Este pedido veio de uma tarefa enviada pelo celular: “{task}”": "This request came from a task sent from the phone: “{task}”",
  "Este pedido veio de uma tarefa enviada pelo celular.": "This request came from a task sent from the phone.",
  "Se você aprovar, {name} continua com esse acesso nas próximas tarefas, também nas pedidas pelo celular.": "If you approve, {name} keeps this access in later tasks, including the ones asked on the phone.",
  "Chegou uma tarefa pelo celular. {name} vai fazer agora.": "A task arrived from the phone. {name} will do it now.",
  "📱 Tarefa pedida pelo celular para {name}.": "📱 Task asked on the phone for {name}.",
  "pedida pelo celular": "asked on the phone",
};

export default dict;
