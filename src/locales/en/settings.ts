import type { Dict } from '../../../shared/i18n';

/** settings: Portuguese source text -> en. */
const dict: Dict = {
  // What happens to a tool today (shown after "Now:")
  'funciona': 'works',
  'o Claude avalia o risco a cada uso': 'Claude weighs the risk each time it is used',
  'não é usada: o bot só planeja': 'not used: the bot only plans',
  'comandos simples de arquivo passam; o resto fica bloqueado': 'simple file commands go through; the rest is blocked',
  'fica bloqueada': 'blocked',
  'funciona sempre': 'always works',
  'nunca é usada': 'never used',
  'funciona (a conexão inteira está liberada)': 'works (the whole connection is allowed)',
  'Hoje: {result}': 'Now: {result}',

  // Three states
  'Automático': 'Automatic',
  'Liberada': 'Allowed',
  'Bloqueada': 'Blocked',
  'Ligado': 'On',
  'Desligado': 'Off',
  '**Automático** segue a autonomia escolhida e não escreve nada no arquivo.': '**Automatic** follows the autonomy you chose and writes nothing to the file.',
  '**Liberada** funciona sempre, sem depender da autonomia.': '**Allowed** always works, whatever the autonomy.',
  '**Bloqueada** nunca é usada. O bloqueio vence qualquer liberação.': '**Blocked** is never used. A block wins over anything allowed.',

  // Small lists
  'Remover': 'Remove',
  'Nada aqui ainda.': 'Nothing here yet.',
  'Adicionar': 'Add',
  'Excluir': 'Delete',
  'Fechar': 'Close',

  // Log dialog
  'Diário de hoje': "Today's log",
  'Cada ação dos bots, da mais recente para a mais antiga. O arquivo completo fica na pasta Registro das anotações da empresa.':
    'Every action of the bots, from the newest to the oldest. The full file is in the Registro folder of the company notes.',
  'Nada registrado hoje. O diário precisa estar ligado e salvo, e os bots precisam ter trabalhado.':
    'Nothing logged today. The log has to be turned on and saved, and the bots have to have done some work.',

  // Live summary
  '● Alterações ainda não salvas': '● Changes not saved yet',
  'O que está valendo': 'What applies right now',
  'Autonomia': 'Autonomy',
  'Ferramentas': 'Tools',
  'Conexões': 'Connections',
  'Automações': 'Automations',
  '{name}: bloqueada': '{name}: blocked',
  '{name}: tudo liberado, menos {blocked}': '{name}: everything allowed, except {blocked}',
  '{name}: tudo liberado': '{name}: everything allowed',
  '{name}: {freed} liberada(s), {blocked} bloqueada(s)': '{name}: {freed} allowed, {blocked} blocked',
  '{name}: {freed} liberada(s)': '{name}: {freed} allowed',
  '{name}: nada liberado, {blocked} bloqueada(s)': '{name}: nothing allowed, {blocked} blocked',
  '{name}: nada liberado': '{name}: nothing allowed',
  '{n} automação(ões) sua(s)': '{n} automation(s) of your own',
  '{allowed} sempre liberada(s), {blocked} bloqueada(s), o resto segue a autonomia': '{allowed} always allowed, {blocked} blocked, the rest follow the autonomy',
  'nenhuma cadastrada': 'none added',
  'nenhuma ligada': 'none turned on',
  'Ver o arquivo gerado (settings.json)': 'See the generated file (settings.json)',
  'Montado na hora a partir das suas escolhas. É este arquivo que cada bot recebe (só com as conexões dele).':
    'Built on the spot from your choices. This is the file each bot receives (with only its own connections).',

  // Tools
  'Ferramenta do Claude Code instalado neste computador.': 'A tool of the Claude Code installed on this computer.',
  'Outras ferramentas': 'Other tools',
  '{n} ferramentas': '{n} tools',
  '{n} liberada(s)': '{n} allowed',
  '{n} bloqueada(s)': '{n} blocked',
  'O grupo inteiro:': 'The whole group:',
  'Este grupo:': 'This group:',
  'Liberar tudo': 'Allow all',
  'Tudo automático': 'All automatic',
  'Bloquear tudo': 'Block all',

  // Connections
  'Nenhuma conexão cadastrada. Conexões ligam os bots a serviços como Linear, Notion ou GitHub.':
    'No connection added yet. Connections link the bots to services such as Linear, Notion or GitHub.',
  'Abrir o catálogo de conexões': 'Open the connections catalog',
  'Perguntando à conexão…': 'Asking the connection…',
  '{n} ferramentas encontradas em {name}': '{n} tools found in {name}',
  '↻ Atualizar a lista': '↻ Refresh the list',
  '🔎 Descobrir as ferramentas': '🔎 Find the tools',
  'Nenhum bot consegue usar esta conexão, mesmo os que têm acesso a ela.': 'No bot can use this connection, not even the ones that have access to it.',
  'Só consultam': 'Only look things up',
  'não alteram nada no serviço': 'they change nothing in the service',
  'Alteram ou apagam': 'Change or delete',
  'criam, mudam ou apagam coisas': 'they create, change or delete things',
  'a conexão não informa quais só consultam': 'the connection does not say which ones only look things up',
  'Ainda não sei quais ferramentas esta conexão oferece. Você pode liberar todas de uma vez acima, ou descobrir a lista para escolher uma a uma.':
    'I do not know yet which tools this connection offers. You can allow all of them at once above, or find the list to choose one by one.',
  'Todas as ferramentas desta conexão': 'All the tools of this connection',
  'Escolher uma a uma': 'Choose one by one',
  'Liberar todas': 'Allow all',
  'Bloquear todas': 'Block all',

  // Detailed rules
  'Formato inválido. Exemplos: Bash(git *), Read(~/Documents/**), mcp__linear__*': 'Invalid format. Examples: Bash(git *), Read(~/Documents/**), mcp__linear__*',
  'ex.: Bash(git *)': 'e.g. Bash(git *)',
  'ex.: Read(./.env)': 'e.g. Read(./.env)',
  '+ liberar': '+ allow',
  '+ bloquear': '+ block',

  // Automations
  'ex.: *.pem ou contratos/*': 'e.g. *.pem or contracts/*',
  'Use um nome de arquivo ou padrão simples, como *.key': 'Use a file name or a simple pattern, such as *.key',
  'Quando roda: {when}': 'When it runs: {when}',
  '📖 Ver o diário de hoje': "📖 See today's log",
  'Arquivos protegidos': 'Protected files',
  'O asterisco vale por qualquer trecho do nome.': 'The asterisk stands for any part of the name.',
  '🔔 Tocar um bipe quando o bot terminar': '🔔 Play a beep when the bot finishes',
  '🧹 Formatar o arquivo depois de editar (Prettier)': '🧹 Format the file after editing (Prettier)',
  '🧪 Rodar os testes quando o bot terminar': '🧪 Run the tests when the bot finishes',
  'Nenhuma automação sua ainda. Comece por uma das ideias abaixo ou monte do zero.': 'No automation of your own yet. Start with one of the ideas below or build one from scratch.',
  'qualquer ferramenta': 'any tool',
  'comando que o computador executa, ex.: node scripts/avisar.js': 'command the computer runs, e.g. node scripts/notify.js',
  'Quando': 'When',
  'Com': 'With',
  'Vazio vale para todas. Para várias, separe com | (ex.: Edit|Write).': 'Empty means all of them. For several, separate with | (e.g. Edit|Write).',
  'Rodar': 'Run',
  '+ Nova automação': '+ New automation',

  // Model, usage, languages
  '{n} milhão de tokens por dia': '{n} million tokens a day',
  '{n} milhões de tokens por dia': '{n} million tokens a day',
  'Exemplo: Somos a Padaria do Zé, em Curitiba. Vendemos pães artesanais para cafés da região. Nosso tom é simples e próximo. Nunca prometemos prazo de entrega sem confirmar comigo.':
    "Example: We are Joe's Bakery, in Portland. We sell artisan bread to coffee shops in the area. Our tone is simple and friendly. We never promise a delivery date without checking with me first.",
  'Automático (o idioma do KodeBots)': 'Automatic (the language of KodeBots)',
  'Sempre em português': 'Always in Portuguese',
  'Sempre em inglês': 'Always in English',
  'Sempre em espanhol': 'Always in Spanish',
  'Modelo e consumo': 'Model and usage',
  'Modelo padrão': 'Default model',
  'Esforço de raciocínio': 'Thinking effort',
  'Mais esforço dá respostas melhores e gasta mais.': 'More effort gives better answers and uses more.',
  'Limite diário': 'Daily limit',
  'Ao atingir o limite, novas tarefas são recusadas até amanhã. Uma tarefa simples gasta de 10 a 40 mil tokens.':
    'When the limit is reached, new tasks are refused until tomorrow. A simple task uses 10 to 40 thousand tokens.',
  'Idioma do KodeBots': 'KodeBots language',
  'O idioma das telas e dos avisos. A tela recarrega ao salvar.': 'The language of the screens and messages. The screen reloads when you save.',
  'Língua das respostas': 'Language of the answers',
  'Sobre a empresa': 'About the company',
  'Todo bot lê este texto antes de cada tarefa. Diga o que a empresa faz, para quem, e o que nunca deve acontecer. Fica salvo como Empresa.md nas notas da empresa.':
    'Every bot reads this text before each task. Say what the company does, for whom, and what must never happen. It is saved as Empresa.md in the company notes.',

  // Memory and savings
  '🧪 Testar a memória': '🧪 Test the memory',
  'Testando…': 'Testing…',
  '{notes} anotações em {chunks} trechos. Procurando cada anotação por uma pergunta montada com o título e as palavras mais raras dela: achou na 1ª posição em {top1} das vezes, entre as 3 primeiras em {top3} e entre as 5 primeiras em {top5} (Recall@1/3/5). Posição média da resposta certa (MRR): {mrr}. Trechos certos entre os 5 primeiros (Precision@5): {precision}.':
    '{notes} notes in {chunks} passages. Looking for each note with a question made from its title and its rarest words: it came up in 1st place in {top1} of the tries, in the top 3 in {top3} and in the top 5 in {top5} (Recall@1/3/5). Average position of the right answer (MRR): {mrr}. Right passages among the top 5 (Precision@5): {precision}.',
  'Não achou: {list}.': 'Not found: {list}.',
  'Ainda não há anotações suficientes para testar.': 'There are not enough notes to test yet.',
  'Conferente automático no quadro de tarefas': 'Automatic checker on the task board',
  'Quando um bot termina uma tarefa do quadro, o modelo pequeno (Haiku) compara o pedido com a entrega, lê os arquivos que o bot salvou e avisa se algo ficou faltando, antes de você conferir.':
    'When a bot finishes a task from the board, the small model (Haiku) compares the request with what was delivered, reads the files the bot saved and tells you if something is missing, before you review it.',
  'Aprovar sozinho o que o conferente aprovou': 'Approve automatically what the checker approved',
  'Ligado: a tarefa que o conferente considerar cumprida vai direto para "Concluído". Você só olha o que ele marcou com observação e o que travou. Desligado: toda tarefa espera o seu "Aprovar".':
    'On: a task the checker considers fulfilled goes straight to "Done". You only look at what it marked with a remark and at what got stuck. Off: every task waits for your "Approve".',
  'Memória e economia': 'Memory and savings',
  'Ajudas que rodam sozinhas para gastar menos e errar menos.': 'Aids that run on their own so the bots spend less and make fewer mistakes.',
  'Lembrar das anotações da empresa': 'Remember the company notes',
  'Antes de uma tarefa nova, o KodeBots procura nas notas da empresa os trechos que têm a ver com o pedido e entrega ao bot. A busca é feita neste computador, por palavras (BM25), e não gasta nada.':
    'Before a new task, KodeBots looks in the company notes for the passages related to the request and hands them to the bot. The search is done on this computer, by words (BM25), and costs nothing.',
  'Tarefa pequena, modelo pequeno': 'Small task, small model',
  'Com o modelo "Automático econômico" acima, cada tarefa vai para o modelo mais barato que dá conta dela. Os julgamentos de bastidor (conferente, adversário dos clones) usam sempre o Haiku. Veja o resultado em Uso → Por modelo.':
    'With the "Automatic (cost-saving)" model above, each task goes to the cheapest model that can handle it. The behind-the-scenes judgments (checker, adversary of the clones) always use Haiku. See the result in Usage → By model.',

  // Saving
  'O trecho de settings.json escrito à mão não é um JSON válido': 'The handwritten piece of settings.json is not valid JSON',
  'Há uma automação sem comando. Preencha ou remova.': 'There is an automation with no command. Fill it in or remove it.',
  'Bypass como padrão faz todos os bots executarem qualquer ação sem perguntar. Confirmar?': 'Bypass as the default makes every bot carry out any action without asking. Confirm?',
  'Ajustes salvos': 'Settings saved',
  'Salvar ajustes': 'Save settings',

  // This computer
  'Verificando os programas instalados…': 'Checking the installed programs…',
  'instalado': 'installed',
  'não encontrado · {why}': 'not found · {why}',
  'Como instalar': 'How to install',
  'Não foi possível verificar.': 'Could not check.',
  'Neste computador': 'On this computer',
  '{version} em {path}': '{version} at {path}',
  'não encontrado': 'not found',
  'Login': 'Sign-in',
  'Feito por você no próprio Claude Code. O KodeBots não vê nem guarda a sua conta.': 'Done by you in Claude Code itself. KodeBots neither sees nor stores your account.',
  'Dados do KodeBots': 'KodeBots data',
  '📂 Abrir': '📂 Open',
  'Notas da empresa': 'Company notes',
  'As notas são arquivos de texto comuns (Markdown), guardados só neste computador. Abra a pasta para ler ou editar com qualquer editor.':
    'The notes are ordinary text files (Markdown), kept only on this computer. Open the folder to read or edit them with any editor.',
  'Programas que os bots podem aproveitar': 'Programs the bots can make use of',
  'Escrever settings.json à mão': 'Write settings.json by hand',
  'Opcional. O que estiver aqui entra no arquivo de todos os bots, junto com o que as outras abas geram (env, statusLine e outras chaves).':
    'Optional. Whatever is here goes into the file of every bot, together with what the other tabs generate (env, statusLine and other keys).',

  // Skills
  'Skills e comandos': 'Skills and commands',
  'Skills são receitas prontas que os bots seguem: como escrever um post, montar uma proposta, responder um cliente. No campo de tarefa do escritório, digite / para escolher uma. Aparecem aqui as da empresa (todo bot recebe) e as do seu perfil do Claude Code.':
    'Skills are ready-made recipes the bots follow: how to write a post, put together a proposal, answer a customer. In the task field of the office, type / to pick one. Listed here are the ones of the company (every bot gets them) and the ones of your Claude Code profile.',
  'Sem descrição.': 'No description.',
  'Nenhuma skill encontrada ainda.': 'No skill found yet.',
  '📂 Abrir a pasta do KodeBots': '📂 Open the KodeBots folder',
  'Para criar a sua, faça uma pasta dentro de "skills" com um arquivo SKILL.md.': 'To create your own, make a folder inside "skills" with a SKILL.md file.',

  // Page and tabs
  'Ajustes': 'Settings',
  'Valem para a empresa inteira. Nada aqui exige saber programar: escolha nas listas e veja o resultado ao lado.':
    'They apply to the whole company. Nothing here requires knowing how to code: choose from the lists and see the result on the side.',
  '🎚️ Permissões': '🎚️ Permissions',
  '🔌 Conexões': '🔌 Connections',
  '⚙️ Automações': '⚙️ Automations',
  '✨ Skills': '✨ Skills',
  '🧠 Modelo e empresa': '🧠 Model and company',
  '💻 Computador': '💻 Computer',
  '1. Autonomia': '1. Autonomy',
  'O quanto os bots agem sozinhos. Vale para todos; cada bot pode ter a sua na página dele.': 'How much the bots act on their own. It applies to all of them; each bot can have its own on its page.',
  '2. Ferramentas do Claude Code': '2. Claude Code tools',
  'Tudo o que um bot sabe fazer no seu computador. Em cada linha, "Hoje" mostra o que acontece com a escolha atual.':
    'Everything a bot can do on your computer. On each line, "Now" shows what happens with the current choice.',
  'A lista completa aparece depois da primeira tarefa de qualquer bot, quando o Claude Code informa as ferramentas da versão instalada.':
    'The full list appears after the first task of any bot, when Claude Code reports the tools of the installed version.',
  'Regras finas (liberar só uma parte de uma ferramenta)': 'Detailed rules (allow only part of a tool)',
  'Uma regra é o nome da ferramenta e, entre parênteses, o que ela alcança. O asterisco vale por qualquer coisa: Bash(git *) cobre todo comando que começa com git.':
    'A rule is the name of the tool and, in parentheses, what it reaches. The asterisk stands for anything: Bash(git *) covers every command that starts with git.',
  'Sempre liberar': 'Always allow',
  'Sempre bloquear': 'Always block',
  'Exemplos prontos': 'Ready-made examples',
  'Ferramentas de cada conexão': 'Tools of each connection',
  'Aqui você decide o que os bots podem fazer em cada serviço conectado. Quais bots enxergam cada conexão se escolhe na página do bot, em Conexões.':
    "Here you decide what the bots can do in each connected service. Which bots see each connection is chosen on the bot's page, under Connections.",
  'Automações prontas': 'Ready-made automations',
  'Regras que o computador aplica sozinho enquanto os bots trabalham. Não gastam nada do seu plano: são programas pequenos, não inteligência artificial.':
    'Rules the computer applies on its own while the bots work. They use nothing from your plan: they are small programs, not artificial intelligence.',
  'Suas automações': 'Your automations',
  'Monte a frase: quando algo acontecer, rodar um comando. No Claude Code isso se chama hook. Se o comando terminar com erro de código 2 antes de uma ferramenta, a ação do bot é barrada.':
    "Build the sentence: when something happens, run a command. In Claude Code this is called a hook. If the command ends with error code 2 before a tool, the bot's action is stopped.",
  'Chaves gerais': 'General switches',
  "Fechar o KodeBots": "Close KodeBots",
  "Fechar a janela das telas não desliga o KodeBots: ele continua aberto neste computador. Use este botão para desligar de verdade. Para voltar, abra o KodeBots pelo ícone.": "Closing the window of the screens does not turn KodeBots off: it stays open on this computer. Use this button to really turn it off. To come back, open KodeBots by its icon.",
  "Há bots trabalhando agora. Fechar o KodeBots interrompe o trabalho deles. Fechar mesmo assim?": "Bots are working right now. Closing KodeBots interrupts their work. Close anyway?",
  "O KodeBots foi fechado": "KodeBots was closed",
  "Você já pode fechar esta janela. Para usar de novo, abra o KodeBots pelo ícone.": "You can close this window now. To use it again, open KodeBots by its icon.",
};

export default dict;
