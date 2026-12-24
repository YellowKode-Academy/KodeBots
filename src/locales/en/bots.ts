import type { Dict } from '../../../shared/i18n';

/** bots: Portuguese source text -> en. */
const dict: Dict = {
  // Colors and shapes of a bot
  'Verde-água': 'Teal',
  'Rosa': 'Rose',
  'Amarelo': 'Yellow',
  'Roxo': 'Purple',
  'Azul': 'Blue',
  'Laranja': 'Orange',
  'Verde': 'Green',
  'Pink': 'Pink',
  'Violeta': 'Violet',
  'Esmeralda': 'Emerald',
  'Bolha': 'Bubble',
  'Quadradinho': 'Rounded square',
  'Hexágono': 'Hexagon',

  // Shared helpers
  'algo deu errado': 'something went wrong',
  'Outro: {model}': 'Other: {model}',
  'Outro modelo (digitar o nome)…': 'Another model (type the name)…',
  'Nome completo do modelo, como aparece no Claude Code:': 'Full name of the model, as it appears in Claude Code:',

  // Bots page
  'Orquestrador da equipe': 'Team coordinator',
  '👑 orquestrador': '👑 coordinator',
  '1 conexão': '1 connection',
  '{n} conexões': '{n} connections',
  '1 ajudante': '1 helper',
  '{n} ajudantes': '{n} helpers',
  'Novo bot': 'New bot',
  'Descreva o que ele faz': 'Describe what it does',
  'Bots': 'Bots',
  'Os funcionários da sua empresa. Clique em um para ajustar o que ele faz, o que pode usar e quem o ajuda.':
    'The employees of your company. Click one to adjust what it does, what it can use and who helps it.',
  '+ Novo bot': '+ New bot',
  'Dica: ': 'Tip: ',
  'escolha um bot como orquestrador (na página dele, aba "Como trabalha") para que ele receba os pedidos e distribua o trabalho entre os colegas.':
    'choose one bot as the coordinator (on its page, in the "How it works" tab) so it receives your requests and shares the work among its teammates.',

  // New bot
  'Exemplo: quero um bot de RH que leia os currículos que eu colocar na pasta dele, compare com a vaga e me entregue um ranking com justificativa. Ele nunca deve responder candidatos sozinho.':
    'Example: I want an HR bot that reads the résumés I put in its folder, compares them with the job opening and gives me a ranking with the reasons. It must never reply to candidates on its own.',
  'Analisar com o Claude Code': 'Analyze with Claude Code',
  'Começar em branco': 'Start from scratch',
  'Descreva o que o bot deve fazer': 'Describe what the bot should do',
  'Claude Code não encontrado neste computador': 'Claude Code was not found on this computer',
  'Cancelar': 'Cancel',
  'O Claude Code está analisando a proposta e escrevendo o resumo, as salvaguardas, os ajudantes e a personalidade do bot. Costuma levar de 20 a 60 segundos.':
    'Claude Code is analyzing the proposal and writing the summary, the safeguards, the helpers and the personality of the bot. It usually takes 20 to 60 seconds.',
  'Explique com as suas palavras o que esse funcionário deve fazer. O seu Claude Code analisa a proposta e devolve um resumo, as regras, os ajudantes e a personalidade do bot para você revisar.':
    'Explain in your own words what this employee should do. Your Claude Code analyzes the proposal and gives back a summary, the rules, the helpers and the personality of the bot for you to review.',
  'O que esse bot deve fazer?': 'What should this bot do?',
  '← Voltar para os bots': '← Back to the bots',

  // Helpers of a bot
  'Nenhum ajudante ainda. Adicione um dos modelos abaixo ou crie o seu.': 'No helpers yet. Add one of the ready-made ones below or create your own.',
  'Ajudante': 'Helper',
  'Excluir': 'Delete',
  'Nome': 'Name',
  'Quando o bot deve chamar': 'When the bot should call it',
  'Instruções do ajudante': 'Instructions for the helper',
  'No máximo 8 ajudantes por bot': 'A bot can have 8 helpers at most',
  'Esse ajudante já está na lista': 'That helper is already on the list',
  'Ajudantes deste bot': 'Helpers of this bot',
  'Ajudantes são funcionários do próprio bot (subagentes do Claude Code). Ele chama um ajudante para levantar contexto, dividir o trabalho ou conferir o resultado antes de entregar. No escritório eles aparecem como miniaturas ao lado do bot.':
    'Helpers are the bot\'s own employees (subagents in Claude Code). It calls a helper to gather context, split the work or check the result before handing it in. In the office they appear as miniatures next to the bot.',
  'Ajudante {n}': 'Helper {n}',
  'Você ajuda o bot com…': 'You help the bot with…',
  '+ Personalizado': '+ Custom',

  // Bot editor
  'Assistente': 'Assistant',
  'Padrão da empresa ({name})': 'Company default ({name})',
  'Padrão da empresa (o do Claude Code)': 'Company default (the one Claude Code uses)',
  'Papel na equipe': 'Role in the team',
  'Este bot é o orquestrador': 'This bot is the coordinator',
  'O orquestrador recebe os seus pedidos, decide quem faz o quê, passa as tarefas para os colegas e junta os resultados. Só um bot pode ter esse papel.':
    'The coordinator receives your requests, decides who does what, hands the tasks to its teammates and puts the results together. Only one bot can have this role.',
  'Hoje o orquestrador é {name}. Ligar aqui troca o papel para este bot.': 'Right now the coordinator is {name}. Turning this on moves the role to this bot.',
  'Autonomia e modelo': 'Autonomy and model',
  'Quanto ele pode agir sozinho': 'How much it can do on its own',
  'Modelo': 'Model',
  'Modelos maiores pensam melhor e gastam mais do seu plano.': 'Bigger models think better and use more of your plan.',
  'Nenhuma conexão cadastrada ainda.': 'No connections added yet.',
  'Abrir o catálogo de conexões': 'Open the connections catalog',
  '{name} enxerga esta conexão. O que pode fazer nela se escolhe em Ajustes, na aba Conexões.':
    '{name} can see this connection. What it can do with it is chosen in Settings, in the Connections tab.',
  'Este bot enxerga esta conexão. O que pode fazer nela se escolhe em Ajustes, na aba Conexões.':
    'This bot can see this connection. What it can do with it is chosen in Settings, in the Connections tab.',
  'Sem acesso.': 'No access.',
  'Conexões que este bot pode usar': 'Connections this bot can use',
  'Cada bot só enxerga as conexões ligadas aqui. "Acesso total" libera todas as ferramentas da conexão para ele, sem precisar de regra.':
    'Each bot only sees the connections turned on here. "Full access" lets it use every tool of the connection, with no rule needed.',
  'Arquivos que este bot produziu': 'Files this bot has produced',
  'Carregando…': 'Loading…',
  'Nada ainda. O que ele criar ao trabalhar aparece aqui.': 'Nothing yet. Whatever it creates while working shows up here.',
  '📂 Abrir a pasta dele': '📂 Open its folder',
  'Não foi possível listar os arquivos.': 'The files could not be listed.',
  'Salvar': 'Save',
  'Criar bot': 'Create bot',
  'Bot salvo': 'Bot saved',
  '{name} entrou para a empresa': '{name} joined the company',
  'Excluir {name}? A pasta dele vai para a lixeira do KodeBots e pode ser recuperada.': 'Delete {name}? Its folder goes to the KodeBots trash and can be recovered.',
  'proposta do Claude Code': 'proposal from Claude Code',
  'Regras e salvaguardas': 'Rules and safeguards',
  'Habilidades sugeridas': 'Suggested skills',
  'Também sugeriu {n} ajudante(s): {names}. Veja na aba Ajudantes.': 'It also suggested {n} helper(s): {names}. See the Helpers tab.',
  'Nada disso vale até você criar o bot. Ajuste o que quiser nas abas abaixo.': 'None of this counts until you create the bot. Adjust whatever you like in the tabs below.',
  'Função': 'Role',
  'Cor': 'Color',
  'Formato': 'Shape',
  'Personalidade e regras': 'Personality and rules',
  'Quem é este bot, como trabalha e o que nunca faz. Ele lê isto antes de cada tarefa.': 'Who this bot is, how it works and what it never does. It reads this before every task.',
  'Revisar e criar': 'Review and create',
  'Ajuste a aparência, as regras, as conexões e os ajudantes deste bot.': 'Adjust the look, the rules, the connections and the helpers of this bot.',
  'Confira a proposta, ajuste o que quiser e crie o bot.': 'Check the proposal, adjust whatever you like and create the bot.',
  'Dar uma tarefa': 'Give it a task',
  'Perfil': 'Profile',
  'Como trabalha': 'How it works',
  'Conexões ({n})': 'Connections ({n})',
  'Ajudantes ({n})': 'Helpers ({n})',
  'Arquivos': 'Files',
  "# Novo bot\n\n## Missão\n\n## Como trabalha\n\n## Regras e salvaguardas\n\n## Tom de voz\n": "# New bot\n\n## Mission\n\n## How you work\n\n## Rules and safeguards\n\n## Tone of voice\n",
  "Importar este bot": "Import this bot",
  "Importar o bot {name}?": "Import the bot {name}?",
  "Leia as instruções antes de importar: é este texto que diz ao bot como agir. Ele entra sem nenhuma conexão e com a autonomia padrão da empresa; você libera o resto depois.": "Read the instructions before importing: this is the text that tells the bot how to act. It comes in with no connections and with the company's default autonomy; you allow the rest later.",
  "(sem instruções no arquivo)": "(no instructions in the file)",
  "Ajudantes que vêm junto: {list}": "Helpers that come with it: {list}",
  "Provas que vêm junto: {n}": "Proofs that come with it: {n}",
  "Onde ele foi criado, este bot usava estas conexões: {list}. Elas não vêm no arquivo.": "Where it was created, this bot used these connections: {list}. They do not come in the file.",
  "Este arquivo não é um bot do KodeBots. Escolha um arquivo exportado pela tela de um bot.": "This file is not a KodeBots bot. Choose a file exported from a bot's screen.",
  "Traz um bot que alguém compartilhou com você como arquivo.": "Brings in a bot that someone shared with you as a file.",
  "📥 Importar um bot": "📥 Import a bot",
  "Salva este bot em um arquivo para você compartilhar. Vão as instruções, os ajudantes e as provas. Não vão a memória, as conversas, as permissões, as conexões nem as credenciais.": "Saves this bot to a file for you to share. The instructions, the helpers and the proofs go. The memory, the conversations, the permissions, the connections and the credentials do not.",
  "Arquivo do bot salvo na sua pasta de downloads. As instruções vão no arquivo: confira se não há nada particular nelas antes de compartilhar.": "Bot file saved in your downloads folder. The instructions go in the file: check that there is nothing private in them before sharing.",
  "📤 Exportar": "📤 Export",
};

export default dict;
