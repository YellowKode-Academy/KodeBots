import type { Dict } from '../../../shared/i18n';

/**
 * modes: Portuguese source text -> en.
 * The step instructions keep the {field} slots and the file names exactly as in the source.
 */
const dict: Dict = {
  // Shared rule added to every step. It names no language: the server tells the bots which one to write in.
  'Antes de começar, leia os arquivos já entregues na pasta do projeto e aproveite o que as etapas anteriores produziram. Se faltar uma informação essencial, diga o que falta em vez de inventar. Escreva em português simples, para quem não é técnico.':
    'Before you start, read the files already delivered in the project folder and build on what the earlier steps produced. If an essential piece of information is missing, say what is missing instead of making it up. Write in plain language, for someone who is not technical.',

  // Short video
  'Vídeo curto para as redes': 'Short video for social media',
  'Reels, TikTok ou Shorts: do gancho à legenda, pronto para gravar.': 'Reels, TikTok or Shorts: from the hook to the caption, ready to record.',
  'pesquisa de ganchos, roteiro cena a cena, legenda e lista de gravação': 'hook research, a scene-by-scene script, the caption and a shooting list',
  'Os bots entregam o roteiro e tudo o que você precisa para gravar ou montar. Gerar o arquivo de vídeo depende de uma ferramenta de vídeo conectada.':
    'The bots deliver the script and everything you need to record or edit. Producing the video file itself depends on a connected video tool.',
  'Sobre o que é o vídeo?': 'What is the video about?',
  'ex.: o bolo de cenoura da minha confeitaria': "e.g., my bakery's carrot cake",
  'Onde vai publicar?': 'Where will you post it?',
  'Duração': 'Length',
  'até 15 segundos': 'up to 15 seconds',
  'até 30 segundos': 'up to 30 seconds',
  'até 60 segundos': 'up to 60 seconds',
  'Jeito de falar': 'Tone of voice',
  'Simpático e direto': 'Friendly and direct',
  'Divertido': 'Fun',
  'Profissional': 'Professional',
  'Emocionante': 'Heartfelt',
  'Pesquisar ganchos e o que o público quer ver': 'Research hooks and what the audience wants to see',
  'Assunto do vídeo: {assunto}. Rede: {rede}. Pesquise o que costuma prender a atenção nesse tipo de vídeo e quais dúvidas ou desejos o público tem sobre o assunto. Entregue 5 ganchos para os 3 primeiros segundos e 3 ideias de formato, cada uma com o motivo. Salve em 01-pesquisa.md na pasta do projeto.':
    'Video topic: {assunto}. Platform: {rede}. Research what usually grabs attention in this kind of video and what questions or wishes the audience has about the topic. Deliver 5 hooks for the first 3 seconds and 3 format ideas, each with the reason behind it. Save it as 01-pesquisa.md in the project folder.',
  'Escrever o roteiro cena a cena': 'Write the script scene by scene',
  'Escreva o roteiro de um vídeo de {duracao} para {rede} sobre: {assunto}. Tom: {tom}. Use o melhor gancho da pesquisa. Para cada cena diga: tempo, o que aparece, o que é falado e o texto na tela. Termine com uma chamada para ação clara. Salve em 02-roteiro.md.':
    'Write the script for a video of {duracao} for {rede} about: {assunto}. Tone: {tom}. Use the best hook from the research. For each scene, give: the timing, what is shown, what is said and the on-screen text. End with a clear call to action. Save it as 02-roteiro.md.',
  'Legenda, hashtags e ganchos alternativos': 'Caption, hashtags and alternative hooks',
  'Com base no roteiro, escreva a legenda da publicação para {rede}, de 5 a 8 hashtags e mais 2 versões do gancho inicial para testar. Salve em 03-legenda.md.':
    'Based on the script, write the caption of the post for {rede}, 5 to 8 hashtags and 2 more versions of the opening hook to test. Save it as 03-legenda.md.',
  'Lista do que gravar e como montar': 'List of what to record and how to put it together',
  'Faça a lista prática de produção: o que filmar em cada cena, enquadramento, o que preparar antes, sugestão de trilha sem direitos autorais e ordem de montagem. Salve em 04-producao.md.':
    'Make the practical production list: what to film in each scene, the framing, what to prepare beforehand, a suggestion of royalty-free music and the editing order. Save it as 04-producao.md.',

  // Campaign
  'Campanha de divulgação': 'Promotion campaign',
  'Uma oferta, um público e as peças prontas para cada canal.': 'One offer, one audience and the pieces ready for each channel.',
  'dores do público, mensagem central, peças por canal e calendário': "the audience's pain points, the core message, the pieces for each channel and a calendar",
  'O que você quer divulgar?': 'What do you want to promote?',
  'ex.: 20% de desconto em encomendas de Natal': 'e.g., 20% off Christmas orders',
  'Para quem?': 'Who is it for?',
  'ex.: mães do bairro, empresas pequenas da região': 'e.g., moms in the neighborhood, small businesses in the area',
  'Onde vai divulgar?': 'Where will you promote it?',
  'ex.: Instagram, WhatsApp e e-mail': 'e.g., Instagram, WhatsApp and email',
  'Quando e com quanto?': 'When, and with what budget?',
  'ex.: 10 dias, sem verba de anúncio': 'e.g., 10 days, no ad budget',
  'Levantar dores do público e o que os concorrentes fazem': "Find the audience's pain points and what competitors do",
  'Oferta: {oferta}. Público: {publico}. Pesquise as principais dores, objeções e desejos desse público em relação a esse tipo de oferta e como 3 concorrentes divulgam algo parecido. Cite as fontes. Salve em 01-pesquisa.md.':
    'Offer: {oferta}. Audience: {publico}. Research the main pain points, objections and wishes this audience has about this kind of offer, and how 3 competitors promote something similar. Cite the sources. Save it as 01-pesquisa.md.',
  'Definir a mensagem central e três ângulos': 'Define the core message and three angles',
  'Com a pesquisa, escreva a mensagem central da campanha em uma frase e três ângulos diferentes para comunicá-la (por exemplo: economia, praticidade, exclusividade), cada um com a dor que resolve. Salve em 02-mensagem.md.':
    'Using the research, write the core message of the campaign in one sentence and three different angles to communicate it (for example: savings, convenience, exclusivity), each with the pain point it solves. Save it as 02-mensagem.md.',
  'Escrever as peças de cada canal': 'Write the pieces for each channel',
  'Canais: {canais}. Para cada canal, escreva as peças prontas para publicar (texto completo, sugestão de imagem e chamada para ação), usando os ângulos definidos. Salve em 03-pecas.md.':
    'Channels: {canais}. For each channel, write the pieces ready to publish (full text, image suggestion and call to action), using the angles already defined. Save it as 03-pecas.md.',
  'Montar o calendário e como medir': 'Build the calendar and how to measure',
  'Período e verba: {periodo}. Monte um calendário dia a dia com o que publicar em cada canal e diga, em linguagem simples, quais 3 números acompanhar para saber se a campanha funcionou. Salve em 04-calendario.md.':
    'Period and budget: {periodo}. Build a day-by-day calendar with what to publish on each channel and say, in plain language, which 3 numbers to track to know whether the campaign worked. Save it as 04-calendario.md.',

  // App
  'Criar um app ou sistema': 'Build an app or system',
  'Da ideia a um protótipo que funciona, com as decisões anotadas.': 'From the idea to a working prototype, with the decisions written down.',
  'crítica da ideia, especificação, protótipo funcionando e evidências do teste': 'a critique of the idea, the specification, a working prototype and the test evidence',
  'Use o modo de autonomia "Aceitar edições" ou superior para o bot de código conseguir criar os arquivos. Publicar na internet fica para depois, com um passo a passo.':
    'Use the "Accept edits" mode or a higher one so the coding bot can create the files. Publishing it online comes later, with a step-by-step guide.',
  'Qual é a ideia?': 'What is the idea?',
  'ex.: um sistema simples para controlar as encomendas da confeitaria': "e.g., a simple system to keep track of the bakery's orders",
  'Quem vai usar?': 'Who will use it?',
  'ex.: eu e duas atendentes': 'e.g., me and two clerks',
  'As 3 coisas que ele precisa fazer': 'The 3 things it must do',
  'ex.: cadastrar encomenda, ver as do dia, marcar como entregue': "e.g., add an order, see today's orders, mark one as delivered",
  'Tentar derrubar a ideia antes de construir': 'Try to knock the idea down before building',
  'Ideia: {ideia}. Usuários: {quem}. Seja crítico: liste os riscos, o que já existe pronto que resolveria, o que pode dar errado e qual seria a menor versão que já ajuda. Termine com uma recomendação: construir, simplificar ou não construir. Salve em 01-critica.md.':
    'Idea: {ideia}. Users: {quem}. Be critical: list the risks, what already exists off the shelf that would solve it, what can go wrong and what the smallest version that already helps would be. End with a recommendation: build it, simplify it or do not build it. Save it as 01-critica.md.',
  'Escrever a especificação e o registro de decisões': 'Write the specification and the decision log',
  'O essencial: {essencial}. Escreva a especificação da menor versão útil: telas, o que cada uma mostra, os dados guardados e, com destaque, o que fica de fora. Crie também decisoes.md com cada decisão tomada e o porquê, para ninguém refazer depois. Salve em 02-especificacao.md.':
    'The essentials: {essencial}. Write the specification of the smallest useful version: the screens, what each one shows, the data that is stored and, clearly highlighted, what is left out. Also create decisoes.md with each decision made and the reason for it, so nobody has to redo it later. Save the specification as 02-especificacao.md.',
  'Construir o protótipo que funciona': 'Build the working prototype',
  'Construa o protótipo seguindo 02-especificacao.md, dentro da pasta do projeto, com a tecnologia mais simples que resolve (prefira uma página web que roda neste computador). Reaproveite dependências já instaladas. Deixe um LEIAME.md dizendo como abrir.':
    'Build the prototype following 02-especificacao.md, inside the project folder, with the simplest technology that does the job (prefer a web page that runs on this computer). Reuse dependencies that are already installed. Leave a LEIAME.md file explaining how to open it.',
  'Testar e mostrar as evidências': 'Test it and show the evidence',
  'Abra o protótipo, percorra as 3 funções essenciais ({essencial}) e registre o que funcionou e o que falhou, com capturas de tela na pasta evidencias/ se você tiver o navegador conectado. Corrija o que falhar. Termine com um passo a passo simples de como publicar. Salve em 04-teste.md.':
    'Open the prototype, go through the 3 essential functions ({essencial}) and record what worked and what failed, with screenshots in the evidencias/ folder if you have the browser connected. Fix whatever fails. End with a simple step-by-step guide on how to publish it. Save it as 04-teste.md.',

  // The week of my business
  'A semana do meu negócio': "My business's week",
  'Posts, respostas prontas e a promoção da semana de uma vez.': "Posts, ready-made replies and the week's promotion, all at once.",
  '5 posts, respostas para dúvidas comuns e o material da promoção': '5 posts, replies to common questions and the promotion material',
  'Qual é o seu negócio?': 'What is your business?',
  'ex.: barbearia no centro, atende com hora marcada': 'e.g., a downtown barbershop, by appointment only',
  'O que há de novo nesta semana?': 'What is new this week?',
  'ex.: corte + barba por R$ 60 até sábado': 'e.g., haircut + beard trim for $30 through Saturday',
  'Escrever os 5 posts da semana': "Write the week's 5 posts",
  'Negócio: {negocio}. Novidade: {novidade}. Escreva 5 posts para as redes, um por dia útil, variando o formato (dica, bastidor, prova de cliente, oferta, pergunta). Cada um com texto, sugestão de imagem e hashtags. Salve em 01-posts.md.':
    "Business: {negocio}. What is new: {novidade}. Write 5 social media posts, one per weekday, varying the format (tip, behind the scenes, customer testimonial, offer, question). Each one with the text, an image suggestion and hashtags. Save it as 01-posts.md.",
  'Preparar respostas para as dúvidas mais comuns': 'Prepare replies to the most common questions',
  'Escreva respostas curtas e educadas, prontas para copiar no WhatsApp, para as 8 dúvidas que clientes de um negócio como este mais fazem (preço, horário, como agendar, formas de pagamento e as demais que fizerem sentido). Salve em 02-respostas.md.':
    'Write short, polite replies, ready to paste into WhatsApp, to the 8 questions customers of a business like this one ask most (price, opening hours, how to book, payment methods and whatever else makes sense). Save it as 02-respostas.md.',
  'Montar o material da promoção': 'Put together the promotion material',
  'Para a novidade da semana, escreva: a frase de chamada, o texto do cartaz ou story, as regras em linguagem clara e a mensagem para enviar aos clientes antigos. Salve em 03-promocao.md.':
    "For this week's news, write: the headline, the text for the poster or story, the rules in clear language and the message to send to past customers. Save it as 03-promocao.md.",

  // Research
  'Entender dores e concorrentes': 'Understand pain points and competitors',
  'O que as pessoas reclamam, o que já existe e onde está a oportunidade.': 'What people complain about, what already exists and where the opportunity is.',
  'reclamações reais com fontes, comparação de concorrentes e oportunidades': 'real complaints with sources, a comparison of competitors and the opportunities',
  'Qual mercado ou assunto?': 'Which market or topic?',
  'ex.: aulas de inglês online para adultos': 'e.g., online Spanish lessons for adults',
  'Onde?': 'Where?',
  'ex.: Brasil, ou a minha cidade': 'e.g., the United States, or my city',
  'Levantar dores e reclamações reais': 'Find real pain points and complaints',
  'Tema: {tema}. Região: {regiao}. Pesquise em fóruns, redes sociais e avaliações o que as pessoas reclamam e desejam. Agrupe em até 7 dores, cada uma com exemplos de frases reais e o link da fonte. Não invente citações. Salve em 01-dores.md.':
    'Topic: {tema}. Region: {regiao}. Research forums, social media and reviews for what people complain about and wish for. Group it into up to 7 pain points, each with examples of real quotes and the link to the source. Do not make up quotes. Save it as 01-dores.md.',
  'Comparar concorrentes e preços': 'Compare competitors and prices',
  'Liste os principais concorrentes em {tema}, com o que oferecem, preço, pontos fortes e fracos, em uma tabela, com os links. Salve em 02-concorrentes.md.':
    'List the main competitors in {tema}, with what they offer, their price, strengths and weaknesses, in a table, with the links. Save it as 02-concorrentes.md.',
  'Resumir as oportunidades': 'Summarize the opportunities',
  'Cruze as dores com os concorrentes e aponte de 3 a 5 oportunidades concretas: qual dor ninguém resolve bem, para quem e como começar pequeno. Salve em 03-oportunidades.md.':
    'Cross the pain points with the competitors and point out 3 to 5 concrete opportunities: which pain point nobody solves well, for whom, and how to start small. Save it as 03-oportunidades.md.',

  // Proposal
  'Proposta para um cliente': 'Proposal for a client',
  'Uma proposta clara, com preço e prazo, e o e-mail para enviar.': 'A clear proposal, with price and timeline, and the email to send it.',
  'resumo do cliente, proposta pronta e e-mail de envio': 'a summary of the client, the finished proposal and the email to send it',
  'Quem é o cliente?': 'Who is the client?',
  'ex.: Padaria Trigo de Vó, quer vender por encomenda': "e.g., Grandma's Wheat Bakery, wants to sell by pre-order",
  'O que você vai oferecer?': 'What will you offer?',
  'ex.: gestão do Instagram por 3 meses': 'e.g., managing their Instagram for 3 months',
  'Preço e prazo': 'Price and timeline',
  'ex.: R$ 900 por mês, início em janeiro': 'e.g., $900 a month, starting in January',
  'Entender o cliente': 'Understand the client',
  'Cliente: {cliente}. Levante o que for público sobre ele (site, redes, avaliações) e resuma: o que vende, como se comunica e 3 problemas que o serviço proposto resolveria. Salve em 01-cliente.md.':
    'Client: {cliente}. Gather what is public about them (website, social media, reviews) and summarize: what they sell, how they communicate and 3 problems the proposed service would solve. Save it as 01-cliente.md.',
  'Escrever a proposta': 'Write the proposal',
  'Serviço: {servico}. Preço e prazo: {valor}. Escreva a proposta comercial: o problema do cliente nas palavras dele, o que será feito, o que não está incluído, etapas, preço, prazo e próximos passos. Salve em 02-proposta.md.':
    "Service: {servico}. Price and timeline: {valor}. Write the business proposal: the client's problem in their own words, what will be done, what is not included, the stages, price, timeline and next steps. Save it as 02-proposta.md.",
  'Escrever o e-mail de envio': 'Write the email to send it',
  'Escreva um e-mail curto para enviar a proposta, com assunto, e uma mensagem de acompanhamento para mandar se o cliente não responder em 3 dias. Salve em 03-email.md.':
    'Write a short email to send the proposal, with a subject line, and a follow-up message to send if the client does not reply within 3 days. Save it as 03-email.md.',

  // Decide
  'Decidir algo difícil': 'Make a hard decision',
  'Os fatos, o melhor argumento contra cada opção e uma recomendação.': 'The facts, the best argument against each option and a recommendation.',
  'fatos e números, o contraditório de cada opção e uma recomendação': 'facts and numbers, the case against each option and a recommendation',
  'Qual é a decisão?': 'What is the decision?',
  'ex.: contratar um funcionário ou continuar sozinho': 'e.g., hire an employee or keep working alone',
  'Quais são as opções?': 'What are the options?',
  'ex.: contratar agora, terceirizar, esperar 6 meses': 'e.g., hire now, outsource, wait 6 months',
  'Levantar fatos e números': 'Gather facts and numbers',
  'Decisão: {decisao}. Opções: {opcoes}. Levante os fatos e números que importam para decidir (custos, prazos, riscos, exemplos), separando o que é fato do que é estimativa, com as fontes. Salve em 01-fatos.md.':
    'Decision: {decisao}. Options: {opcoes}. Gather the facts and numbers that matter for the decision (costs, timelines, risks, examples), separating what is fact from what is an estimate, with the sources. Save it as 01-fatos.md.',
  'Fazer o papel de advogado do diabo': "Play devil's advocate",
  'Para cada opção, escreva o argumento mais forte CONTRA ela e o que precisaria ser verdade para ela ser a escolha certa. Seja duro e específico. Salve em 02-contraditorio.md.':
    'For each option, write the strongest argument AGAINST it and what would need to be true for it to be the right choice. Be tough and specific. Save it as 02-contraditorio.md.',
  'Recomendar e dizer o que mudaria a recomendação': 'Recommend, and say what would change the recommendation',
  'Com os fatos e o contraditório, recomende uma opção em uma frase, explique em até 5 pontos e diga quais 2 ou 3 fatos novos fariam você mudar de ideia. Salve em 03-recomendacao.md.':
    'Using the facts and the arguments against each option, recommend one option in one sentence, explain it in up to 5 points and say which 2 or 3 new facts would make you change your mind. Save it as 03-recomendacao.md.',

  // Organize
  'Organizar a minha bagunça': 'Tidy up my mess',
  'Um inventário do que existe e uma proposta de organização, sem mexer em nada.': 'An inventory of what exists and a proposal for organizing it, without touching anything.',
  'inventário do que existe e um plano de organização para você aprovar': 'an inventory of what exists and an organization plan for you to approve',
  'Os bots só leem: nada é movido nem apagado. Para olharem uma pasta sua, conecte "Pasta do computador" em Conexões e marque no bot.':
    'The bots only read: nothing is moved or deleted. To let them look at one of your folders, connect "Computer folder" in Connections and turn it on for the bot.',
  'O que está bagunçado?': 'What is messy?',
  'ex.: a pasta C:/Users/eu/Documents/Clientes, ou as notas do caderno': 'e.g., the folder C:/Users/me/Documents/Clients, or the notes in the notebook',
  'Fazer o inventário do que existe': 'Take inventory of what exists',
  'Alvo: {onde}. Apenas leia: não mova, não renomeie e não apague nada. Liste o que existe, agrupando por assunto, e aponte duplicados, arquivos sem nome claro e o que parece desatualizado. Se você não tiver acesso ao local, diga exatamente qual conexão falta. Salve em 01-inventario.md.':
    'Target: {onde}. Read only: do not move, rename or delete anything. List what exists, grouped by subject, and point out duplicates, files without a clear name and whatever looks out of date. If you do not have access to the location, say exactly which connection is missing. Save it as 01-inventario.md.',
  'Propor a organização': 'Propose how to organize it',
  'Com o inventário, proponha uma estrutura simples de pastas e nomes, um passo a passo para chegar lá e um índice em formato de nota para o caderno da empresa. Não execute nada: é uma proposta para o dono aprovar. Salve em 02-plano.md.':
    "Using the inventory, propose a simple structure of folders and names, a step-by-step way to get there and an index written as a note for the company's notebook. Do not carry anything out: it is a proposal for the owner to approve. Save it as 02-plano.md.",

  // Dialog
  'O que você quer fazer?': 'What do you want to do?',
  'Escolha um objetivo, responda poucas perguntas e os bots seguem um plano em etapas. Você confere cada entrega.':
    'Pick a goal, answer a few questions and the bots follow a step-by-step plan. You review each delivery.',
  '{n} etapas': '{n} steps',
  'Fechar': 'Close',
  'não informado': 'not provided',
  'Falta responder: {label}': 'Still to answer: {label}',
  'Você recebe: {delivers}.': 'You get: {delivers}.',
  '{label} (se souber)': '{label} (if you know)',
  'O plano': 'The plan',
  'um bot': 'a bot',
  'As etapas rodam uma depois da outra e cada uma aproveita a anterior. Se uma travar, o trabalho para e espera você. O conferente marca o que merece a sua atenção.':
    'The steps run one after another and each one builds on the one before. If a step gets stuck, the work stops and waits for you. The checker flags what deserves your attention.',
  'Aprovar sozinho o que o conferente aprovar.': 'Approve automatically whatever the checker approves.',
  'Você só olha o que ele marcar com observação e o que travar.': 'You only look at what it flags with a note and at what gets stuck.',
  '← Voltar': '← Back',
  'Só montar o plano': 'Just build the plan',
  '▶ Montar e começar': '▶ Build and start',
  'Plano montado. Os bots começaram pela primeira etapa.': 'Plan ready. The bots have started on the first step.',
  'Plano montado. Clique em "Fazer em ordem" quando quiser começar.': 'Plan ready. Click "Do in order" whenever you want to start.',

  // Project proposal written when the plan is created
  'O que o dono pediu': 'What the owner asked for',
  'O que será entregue': 'What will be delivered',
  'Etapas, nesta ordem': 'Steps, in this order',
  'Regras': 'Rules',
  'Cada etapa lê o que as anteriores entregaram na pasta do projeto.': 'Each step reads what the earlier ones delivered in the project folder.',
  'Nada de inventar dado: o que não for encontrado é dito com clareza.': 'No made-up data: whatever is not found is stated clearly.',
  'O dono confere cada entrega no quadro de tarefas.': 'The owner reviews each delivery on the task board.',
};

export default dict;
