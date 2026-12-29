import type { Dict } from '../../../shared/i18n';

/** tour: Portuguese source text -> en. */
const dict: Dict = {
  'Bem-vindo ao KodeBots': 'Welcome to KodeBots',
  'Aqui você tem uma equipe de bots que trabalha no seu computador, usando o Claude Code que você já tem instalado. Em dois minutos eu mostro cada tela e o melhor jeito de usar.':
    "Here you have a team of bots that works on your computer, using the Claude Code you already have installed. In two minutes I'll show you each screen and the best way to use it.",

  'O escritório': 'The office',
  'Cada personagem é um bot: um funcionário com uma função. Quando eles trabalham, você vê quem está fazendo o quê. A coroa marca o coordenador, que recebe o pedido e reparte entre os outros.':
    'Each character is a bot: a team member with a job of its own. While they work, you can see who is doing what. The crown marks the coordinator, who takes your request and splits it among the others.',
  'Clique em um bot para ver o que ele sabe fazer e falar só com ele.': 'Click a bot to see what it can do and to talk to it alone.',

  'Peça como pediria a uma pessoa': 'Ask the way you would ask a person',
  'Escolha o bot, escreva o que precisa e clique em Delegar. Digite @ para usar uma conexão (e-mail, planilha, site) e / para usar uma habilidade pronta.':
    'Choose the bot, write what you need and click Delegate. Type @ to use a connection (email, spreadsheet, website) and / to use a ready-made skill.',
  'Um bom pedido diz o resultado que você quer, para quem é e em que formato. Exemplo: "Escreva 3 posts para o Instagram da padaria, em tom simpático, com hashtags".':
    'A good request says what result you want, who it is for and in what format. Example: "Write 3 posts for the bakery\'s Instagram, in a friendly tone, with hashtags".',

  'Não sabe por onde começar?': 'Not sure where to start?',
  'Escolha um objetivo: um vídeo, uma campanha, um app, uma proposta. Você responde poucas perguntas e os bots seguem um plano em etapas.':
    'Pick a goal: a video, a campaign, an app, a proposal. You answer a few questions and the bots follow a step-by-step plan.',
  'É o caminho mais fácil para um trabalho com várias partes.': 'It is the easiest way to get a job with several parts done.',

  'Atividade e aprovações': 'Activity and approvals',
  'Aqui aparece, em linguagem simples, o que cada bot está fazendo. Quando um bot precisa de permissão ou da sua ajuda, o pedido aparece aqui e ele espera.':
    'This is where you see, in plain language, what each bot is doing. When a bot needs permission or your help, the request shows up here and the bot waits.',
  'As proteções bloqueiam os comandos perigosos mais conhecidos. Mesmo assim, confira o que for importante.': 'The protections block the best-known dangerous commands. Even so, check anything important.',

  'Avisos, Claude Code e limite do dia': "Notifications, Claude Code and today's limit",
  'O sino guarda os avisos. O indicador mostra se o Claude Code está pronto. A barra mostra quanto do limite de hoje já foi usado.':
    "The bell keeps your notifications. The indicator shows whether Claude Code is ready. The bar shows how much of today's limit has been used.",
  'Tarefas pequenas vão sozinhas para o modelo mais barato. Clique na barra para ver os gastos.':
    'Small tasks go to the cheapest model on their own. Click the bar to see your spending.',

  'Projetos': 'Projects',
  'Um projeto junta a proposta, as tarefas e os arquivos de um mesmo trabalho. No quadro, cada tarefa vai para um bot e volta para você conferir.':
    'A project keeps the proposal, the tasks and the files of one piece of work together. On the board, each task goes to a bot and comes back for you to review.',
  'Use "Fazer em ordem" para os bots seguirem as etapas sozinhos. Um conferente automático compara cada entrega com o pedido, e você pode deixar que ele aprove o que estiver certo.':
    'Use "Do in order" to have the bots follow the steps on their own. An automatic checker compares each delivery with what was asked, and you can let it approve whatever is right.',

  'Caderno': 'Notebook',
  'As notas da empresa: preços, regras, decisões, clientes. Os bots leem antes de trabalhar e anotam o que fizeram. Se um bot muda uma nota aberta, ela se atualiza na sua frente.':
    "Your company's notes: prices, rules, decisions, customers. The bots read them before they work and write down what they did. If a bot changes a note you have open, it updates right in front of you.",
  'Escreva aqui, uma vez, o que você vive repetindo. Use [[Nome da nota]] para ligar uma nota a outra.':
    'Write down here, once, the things you keep having to repeat. Use [[Note name]] to link one note to another.',

  'Histórico': 'History',
  'Todas as conversas ficam guardadas. Abra uma para reler, copiar o resultado ou continuar de onde parou.':
    'Every conversation is saved. Open one to read it again, copy the result or pick up where you left off.',
  'Continuar uma conversa gasta menos do que explicar tudo de novo.': 'Continuing a conversation costs less than explaining everything again.',

  'Bots': 'Bots',
  'Monte e ajuste a sua equipe. Cada bot tem função, jeito de falar, regras, memória própria e as conexões que pode usar. Descreva o bot em uma frase e o Claude Code propõe o resto.':
    'Build and fine-tune your team. Each bot has a job, a way of speaking, rules, a memory of its own and the connections it can use. Describe the bot in one sentence and Claude Code suggests the rest.',
  'Um bot com uma função bem definida erra menos do que um bot que faz de tudo.': 'A bot with one well-defined job makes fewer mistakes than a bot that does a bit of everything.',

  'Conexões': 'Connections',
  'Ligue os bots aos programas que você usa: e-mail, agenda, planilhas, loja, redes sociais. Você conecta uma vez e escolhe quais bots podem usar.':
    'Link the bots to the programs you use: email, calendar, spreadsheets, your store, social media. You connect once and choose which bots can use it.',
  'Conecte só o que o trabalho precisa. Cada conexão é um acesso a mais para cuidar.': 'Connect only what the work needs. Every connection is one more access to look after.',

  'Uso': 'Usage',
  'Quanto foi gasto hoje e no mês, por bot e por modelo, em percentual do limite e em dinheiro.':
    'How much was spent today and this month, by bot and by model, as a percentage of the limit and in money.',
  'Defina um teto por tarefa para nenhuma delas gastar demais sem você ver.': 'Set a cap per task so that none of them spends too much without you noticing.',

  'Ajustes': 'Settings',
  'Quanto os bots podem fazer sem perguntar, as automações de segurança, o modelo, o idioma e o que está instalado neste computador.':
    'How much the bots can do without asking, the safety automations, the model, the language and what is installed on this computer.',
  'Comece em um modo que pergunta antes de agir. Dê mais autonomia quando confiar no resultado.':
    'Start in a mode that asks before acting. Give the bots more freedom once you trust the results.',

  'Pronto!': 'All set!',
  'Você pode rever este guia quando quiser, no botão Guia do menu.': 'You can see this guide again whenever you like, with the Guide button in the menu.',

  'Passo {n} de {total}': 'Step {n} of {total}',
  'Dica': 'Tip',
  'Pular o guia': 'Skip the guide',
  '← Voltar': '← Back',
  '✨ Começar por um objetivo': '✨ Start from a goal',
  'Começar o guia →': 'Start the guide →',
  'Próximo →': 'Next →',
  'Fechar': 'Close',
};

export default dict;
