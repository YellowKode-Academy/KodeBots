import type { Dict } from '../../../shared/i18n';

/** phone (asking the bots for tasks from the phone): Portuguese source text -> en. */
const dict: Dict = {
  "Pedir tarefas aos bots pelo celular": "Ask the bots for tasks on the phone",
  "Tarefas pelo celular ligadas": "Tasks from the phone turned on",
  "Tarefas pelo celular desligadas": "Tasks from the phone turned off",
  "A página do celular ganha um campo para pedir uma tarefa a um bot e mostra a resposta quando ele termina. O bot trabalha neste computador, com as mesmas permissões e os mesmos limites de uma tarefa pedida aqui, e o KodeBots precisa estar aberto. A página não abre as suas notas, arquivos ou conversas, mas a resposta de um bot pode trazer o que esse bot consegue ler. Quem tiver o endereço da página e estiver na sua rede Wi-Fi consegue pedir trabalho aos bots: ligue só se o endereço estiver em boas mãos. Um acesso novo pedido por uma tarefa do celular só é liberado aqui, no computador.": "The phone page gets a field to ask a bot for a task and shows the answer when the bot finishes. The bot works on this computer, with the same permissions and the same limits as a task asked here, and KodeBots has to be open. The page does not open your notes, files or conversations, but a bot's answer can carry what that bot is able to read. Anyone who has the address of the page and is on your Wi-Fi network can ask the bots for work: turn it on only if the address is in good hands. A new access asked for by a task from the phone is only granted here, on the computer.",
  "Chegou uma tarefa pelo celular. {name} vai fazer agora.": "A task arrived from the phone. {name} will do it now.",
  "📱 Tarefa pedida pelo celular para {name}.": "📱 Task asked on the phone for {name}.",
  "pedida pelo celular": "asked on the phone",
};

export default dict;
