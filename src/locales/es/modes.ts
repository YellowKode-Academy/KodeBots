import type { Dict } from '../../../shared/i18n';

/**
 * modes: Portuguese source text -> es.
 * The step instructions keep the {field} slots and the file names exactly as in the source.
 */
const dict: Dict = {
  // Shared rule added to every step. It names no language: the server tells the bots which one to write in.
  'Antes de começar, leia os arquivos já entregues na pasta do projeto e aproveite o que as etapas anteriores produziram. Se faltar uma informação essencial, diga o que falta em vez de inventar. Escreva em português simples, para quem não é técnico.':
    'Antes de empezar, lee los archivos ya entregados en la carpeta del proyecto y aprovecha lo que produjeron las etapas anteriores. Si falta una información esencial, di qué falta en lugar de inventar. Escribe en lenguaje sencillo, para alguien que no es técnico.',

  // Short video
  'Vídeo curto para as redes': 'Video corto para redes',
  'Reels, TikTok ou Shorts: do gancho à legenda, pronto para gravar.': 'Reels, TikTok o Shorts: del gancho al texto de la publicación, listo para grabar.',
  'pesquisa de ganchos, roteiro cena a cena, legenda e lista de gravação': 'investigación de ganchos, guion escena por escena, texto de la publicación y lista de grabación',
  'Os bots entregam o roteiro e tudo o que você precisa para gravar ou montar. Gerar o arquivo de vídeo depende de uma ferramenta de vídeo conectada.':
    'Los bots entregan el guion y todo lo que necesitas para grabar o editar. Generar el archivo de video depende de una herramienta de video conectada.',
  'Sobre o que é o vídeo?': '¿De qué trata el video?',
  'ex.: o bolo de cenoura da minha confeitaria': 'ej.: el pastel de zanahoria de mi pastelería',
  'Onde vai publicar?': '¿Dónde lo vas a publicar?',
  'Duração': 'Duración',
  'até 15 segundos': 'hasta 15 segundos',
  'até 30 segundos': 'hasta 30 segundos',
  'até 60 segundos': 'hasta 60 segundos',
  'Jeito de falar': 'Tono',
  'Simpático e direto': 'Amable y directo',
  'Divertido': 'Divertido',
  'Profissional': 'Profesional',
  'Emocionante': 'Emotivo',
  'Pesquisar ganchos e o que o público quer ver': 'Investigar ganchos y lo que el público quiere ver',
  'Assunto do vídeo: {assunto}. Rede: {rede}. Pesquise o que costuma prender a atenção nesse tipo de vídeo e quais dúvidas ou desejos o público tem sobre o assunto. Entregue 5 ganchos para os 3 primeiros segundos e 3 ideias de formato, cada uma com o motivo. Salve em 01-pesquisa.md na pasta do projeto.':
    'Tema del video: {assunto}. Red: {rede}. Investiga qué suele captar la atención en este tipo de video y qué dudas o deseos tiene el público sobre el tema. Entrega 5 ganchos para los primeros 3 segundos y 3 ideas de formato, cada una con su motivo. Guárdalo en 01-pesquisa.md en la carpeta del proyecto.',
  'Escrever o roteiro cena a cena': 'Escribir el guion escena por escena',
  'Escreva o roteiro de um vídeo de {duracao} para {rede} sobre: {assunto}. Tom: {tom}. Use o melhor gancho da pesquisa. Para cada cena diga: tempo, o que aparece, o que é falado e o texto na tela. Termine com uma chamada para ação clara. Salve em 02-roteiro.md.':
    'Escribe el guion de un video de {duracao} para {rede} sobre: {assunto}. Tono: {tom}. Usa el mejor gancho de la investigación. Para cada escena indica: el tiempo, lo que se ve, lo que se dice y el texto en pantalla. Termina con una llamada a la acción clara. Guárdalo en 02-roteiro.md.',
  'Legenda, hashtags e ganchos alternativos': 'Texto de la publicación, hashtags y ganchos alternativos',
  'Com base no roteiro, escreva a legenda da publicação para {rede}, de 5 a 8 hashtags e mais 2 versões do gancho inicial para testar. Salve em 03-legenda.md.':
    'Con base en el guion, escribe el texto de la publicación para {rede}, de 5 a 8 hashtags y 2 versiones más del gancho inicial para probar. Guárdalo en 03-legenda.md.',
  'Lista do que gravar e como montar': 'Lista de qué grabar y cómo editarlo',
  'Faça a lista prática de produção: o que filmar em cada cena, enquadramento, o que preparar antes, sugestão de trilha sem direitos autorais e ordem de montagem. Salve em 04-producao.md.':
    'Haz la lista práctica de producción: qué filmar en cada escena, el encuadre, qué preparar antes, una sugerencia de música libre de derechos de autor y el orden de edición. Guárdalo en 04-producao.md.',

  // Campaign
  'Campanha de divulgação': 'Campaña de promoción',
  'Uma oferta, um público e as peças prontas para cada canal.': 'Una oferta, un público y las piezas listas para cada canal.',
  'dores do público, mensagem central, peças por canal e calendário': 'los problemas del público, el mensaje central, las piezas por canal y el calendario',
  'O que você quer divulgar?': '¿Qué quieres promocionar?',
  'ex.: 20% de desconto em encomendas de Natal': 'ej.: 20% de descuento en pedidos de Navidad',
  'Para quem?': '¿Para quién?',
  'ex.: mães do bairro, empresas pequenas da região': 'ej.: mamás del barrio, empresas pequeñas de la zona',
  'Onde vai divulgar?': '¿Dónde la vas a promocionar?',
  'ex.: Instagram, WhatsApp e e-mail': 'ej.: Instagram, WhatsApp y correo',
  'Quando e com quanto?': '¿Cuándo y con cuánto presupuesto?',
  'ex.: 10 dias, sem verba de anúncio': 'ej.: 10 días, sin presupuesto para anuncios',
  'Levantar dores do público e o que os concorrentes fazem': 'Identificar los problemas del público y lo que hace la competencia',
  'Oferta: {oferta}. Público: {publico}. Pesquise as principais dores, objeções e desejos desse público em relação a esse tipo de oferta e como 3 concorrentes divulgam algo parecido. Cite as fontes. Salve em 01-pesquisa.md.':
    'Oferta: {oferta}. Público: {publico}. Investiga los principales problemas, objeciones y deseos de este público frente a este tipo de oferta y cómo 3 competidores promocionan algo parecido. Cita las fuentes. Guárdalo en 01-pesquisa.md.',
  'Definir a mensagem central e três ângulos': 'Definir el mensaje central y tres ángulos',
  'Com a pesquisa, escreva a mensagem central da campanha em uma frase e três ângulos diferentes para comunicá-la (por exemplo: economia, praticidade, exclusividade), cada um com a dor que resolve. Salve em 02-mensagem.md.':
    'Con la investigación, escribe el mensaje central de la campaña en una frase y tres ángulos distintos para comunicarlo (por ejemplo: ahorro, practicidad, exclusividad), cada uno con el problema que resuelve. Guárdalo en 02-mensagem.md.',
  'Escrever as peças de cada canal': 'Escribir las piezas de cada canal',
  'Canais: {canais}. Para cada canal, escreva as peças prontas para publicar (texto completo, sugestão de imagem e chamada para ação), usando os ângulos definidos. Salve em 03-pecas.md.':
    'Canales: {canais}. Para cada canal, escribe las piezas listas para publicar (texto completo, sugerencia de imagen y llamada a la acción), usando los ángulos definidos. Guárdalo en 03-pecas.md.',
  'Montar o calendário e como medir': 'Armar el calendario y cómo medir',
  'Período e verba: {periodo}. Monte um calendário dia a dia com o que publicar em cada canal e diga, em linguagem simples, quais 3 números acompanhar para saber se a campanha funcionou. Salve em 04-calendario.md.':
    'Periodo y presupuesto: {periodo}. Arma un calendario día por día con qué publicar en cada canal y di, en lenguaje sencillo, qué 3 números seguir para saber si la campaña funcionó. Guárdalo en 04-calendario.md.',

  // App
  'Criar um app ou sistema': 'Crear una app o un sistema',
  'Da ideia a um protótipo que funciona, com as decisões anotadas.': 'De la idea a un prototipo que funciona, con las decisiones anotadas.',
  'crítica da ideia, especificação, protótipo funcionando e evidências do teste': 'una crítica de la idea, la especificación, un prototipo funcionando y las evidencias de la prueba',
  'Use o modo de autonomia "Aceitar edições" ou superior para o bot de código conseguir criar os arquivos. Publicar na internet fica para depois, com um passo a passo.':
    'Usa el modo "Aceptar ediciones" o uno superior para que el bot de código pueda crear los archivos. Publicarlo en internet queda para después, con un paso a paso.',
  'Qual é a ideia?': '¿Cuál es la idea?',
  'ex.: um sistema simples para controlar as encomendas da confeitaria': 'ej.: un sistema sencillo para llevar el control de los pedidos de la pastelería',
  'Quem vai usar?': '¿Quién lo va a usar?',
  'ex.: eu e duas atendentes': 'ej.: yo y dos empleadas',
  'As 3 coisas que ele precisa fazer': 'Las 3 cosas que tiene que hacer',
  'ex.: cadastrar encomenda, ver as do dia, marcar como entregue': 'ej.: registrar un pedido, ver los del día, marcarlo como entregado',
  'Tentar derrubar a ideia antes de construir': 'Intentar tumbar la idea antes de construir',
  'Ideia: {ideia}. Usuários: {quem}. Seja crítico: liste os riscos, o que já existe pronto que resolveria, o que pode dar errado e qual seria a menor versão que já ajuda. Termine com uma recomendação: construir, simplificar ou não construir. Salve em 01-critica.md.':
    'Idea: {ideia}. Usuarios: {quem}. Sé crítico: enumera los riesgos, lo que ya existe hecho y lo resolvería, lo que puede salir mal y cuál sería la versión más pequeña que ya ayuda. Termina con una recomendación: construir, simplificar o no construir. Guárdalo en 01-critica.md.',
  'Escrever a especificação e o registro de decisões': 'Escribir la especificación y el registro de decisiones',
  'O essencial: {essencial}. Escreva a especificação da menor versão útil: telas, o que cada uma mostra, os dados guardados e, com destaque, o que fica de fora. Crie também decisoes.md com cada decisão tomada e o porquê, para ninguém refazer depois. Salve em 02-especificacao.md.':
    'Lo esencial: {essencial}. Escribe la especificación de la versión útil más pequeña: las pantallas, lo que muestra cada una, los datos que se guardan y, bien destacado, lo que queda fuera. Crea también decisoes.md con cada decisión tomada y su porqué, para que nadie tenga que rehacerla después. Guarda la especificación en 02-especificacao.md.',
  'Construir o protótipo que funciona': 'Construir el prototipo que funciona',
  'Construa o protótipo seguindo 02-especificacao.md, dentro da pasta do projeto, com a tecnologia mais simples que resolve (prefira uma página web que roda neste computador). Reaproveite dependências já instaladas. Deixe um LEIAME.md dizendo como abrir.':
    'Construye el prototipo siguiendo 02-especificacao.md, dentro de la carpeta del proyecto, con la tecnología más simple que lo resuelva (prefiere una página web que funcione en esta computadora). Reutiliza las dependencias ya instaladas. Deja un archivo LEIAME.md que explique cómo abrirlo.',
  'Testar e mostrar as evidências': 'Probar y mostrar las evidencias',
  'Abra o protótipo, percorra as 3 funções essenciais ({essencial}) e registre o que funcionou e o que falhou, com capturas de tela na pasta evidencias/ se você tiver o navegador conectado. Corrija o que falhar. Termine com um passo a passo simples de como publicar. Salve em 04-teste.md.':
    'Abre el prototipo, recorre las 3 funciones esenciales ({essencial}) y registra qué funcionó y qué falló, con capturas de pantalla en la carpeta evidencias/ si tienes el navegador conectado. Corrige lo que falle. Termina con un paso a paso sencillo de cómo publicarlo. Guárdalo en 04-teste.md.',

  // The week of my business
  'A semana do meu negócio': 'La semana de mi negocio',
  'Posts, respostas prontas e a promoção da semana de uma vez.': 'Publicaciones, respuestas listas y la promoción de la semana, todo de una vez.',
  '5 posts, respostas para dúvidas comuns e o material da promoção': '5 publicaciones, respuestas para las dudas comunes y el material de la promoción',
  'Qual é o seu negócio?': '¿Cuál es tu negocio?',
  'ex.: barbearia no centro, atende com hora marcada': 'ej.: barbería en el centro, atiende con cita',
  'O que há de novo nesta semana?': '¿Qué hay de nuevo esta semana?',
  'ex.: corte + barba por R$ 60 até sábado': 'ej.: corte + barba por $15 hasta el sábado',
  'Escrever os 5 posts da semana': 'Escribir las 5 publicaciones de la semana',
  'Negócio: {negocio}. Novidade: {novidade}. Escreva 5 posts para as redes, um por dia útil, variando o formato (dica, bastidor, prova de cliente, oferta, pergunta). Cada um com texto, sugestão de imagem e hashtags. Salve em 01-posts.md.':
    'Negocio: {negocio}. Novedad: {novidade}. Escribe 5 publicaciones para redes, una por día hábil, variando el formato (consejo, detrás de cámaras, testimonio de un cliente, oferta, pregunta). Cada una con texto, sugerencia de imagen y hashtags. Guárdalo en 01-posts.md.',
  'Preparar respostas para as dúvidas mais comuns': 'Preparar respuestas para las dudas más comunes',
  'Escreva respostas curtas e educadas, prontas para copiar no WhatsApp, para as 8 dúvidas que clientes de um negócio como este mais fazem (preço, horário, como agendar, formas de pagamento e as demais que fizerem sentido). Salve em 02-respostas.md.':
    'Escribe respuestas cortas y amables, listas para copiar en WhatsApp, para las 8 dudas que más hacen los clientes de un negocio como este (precio, horario, cómo agendar, formas de pago y las demás que tengan sentido). Guárdalo en 02-respostas.md.',
  'Montar o material da promoção': 'Armar el material de la promoción',
  'Para a novidade da semana, escreva: a frase de chamada, o texto do cartaz ou story, as regras em linguagem clara e a mensagem para enviar aos clientes antigos. Salve em 03-promocao.md.':
    'Para la novedad de la semana, escribe: la frase principal, el texto del cartel o la historia, las reglas en lenguaje claro y el mensaje para enviar a los clientes de siempre. Guárdalo en 03-promocao.md.',

  // Research
  'Entender dores e concorrentes': 'Entender los problemas del público y la competencia',
  'O que as pessoas reclamam, o que já existe e onde está a oportunidade.': 'De qué se queja la gente, qué existe ya y dónde está la oportunidad.',
  'reclamações reais com fontes, comparação de concorrentes e oportunidades': 'quejas reales con sus fuentes, una comparación de competidores y las oportunidades',
  'Qual mercado ou assunto?': '¿Qué mercado o tema?',
  'ex.: aulas de inglês online para adultos': 'ej.: clases de inglés en línea para adultos',
  'Onde?': '¿Dónde?',
  'ex.: Brasil, ou a minha cidade': 'ej.: México, o mi ciudad',
  'Levantar dores e reclamações reais': 'Reunir problemas y quejas reales',
  'Tema: {tema}. Região: {regiao}. Pesquise em fóruns, redes sociais e avaliações o que as pessoas reclamam e desejam. Agrupe em até 7 dores, cada uma com exemplos de frases reais e o link da fonte. Não invente citações. Salve em 01-dores.md.':
    'Tema: {tema}. Región: {regiao}. Investiga en foros, redes sociales y reseñas de qué se queja la gente y qué desea. Agrúpalo en hasta 7 problemas, cada uno con ejemplos de frases reales y el enlace de la fuente. No inventes citas. Guárdalo en 01-dores.md.',
  'Comparar concorrentes e preços': 'Comparar competidores y precios',
  'Liste os principais concorrentes em {tema}, com o que oferecem, preço, pontos fortes e fracos, em uma tabela, com os links. Salve em 02-concorrentes.md.':
    'Enumera los principales competidores en {tema}, con lo que ofrecen, su precio, puntos fuertes y débiles, en una tabla, con los enlaces. Guárdalo en 02-concorrentes.md.',
  'Resumir as oportunidades': 'Resumir las oportunidades',
  'Cruze as dores com os concorrentes e aponte de 3 a 5 oportunidades concretas: qual dor ninguém resolve bem, para quem e como começar pequeno. Salve em 03-oportunidades.md.':
    'Cruza los problemas con los competidores y señala de 3 a 5 oportunidades concretas: qué problema nadie resuelve bien, para quién y cómo empezar en pequeño. Guárdalo en 03-oportunidades.md.',

  // Proposal
  'Proposta para um cliente': 'Propuesta para un cliente',
  'Uma proposta clara, com preço e prazo, e o e-mail para enviar.': 'Una propuesta clara, con precio y plazo, y el correo para enviarla.',
  'resumo do cliente, proposta pronta e e-mail de envio': 'un resumen del cliente, la propuesta lista y el correo para enviarla',
  'Quem é o cliente?': '¿Quién es el cliente?',
  'ex.: Padaria Trigo de Vó, quer vender por encomenda': 'ej.: Panadería Trigo de la Abuela, quiere vender por encargo',
  'O que você vai oferecer?': '¿Qué le vas a ofrecer?',
  'ex.: gestão do Instagram por 3 meses': 'ej.: manejo de su Instagram por 3 meses',
  'Preço e prazo': 'Precio y plazo',
  'ex.: R$ 900 por mês, início em janeiro': 'ej.: $300 al mes, empezando en enero',
  'Entender o cliente': 'Entender al cliente',
  'Cliente: {cliente}. Levante o que for público sobre ele (site, redes, avaliações) e resuma: o que vende, como se comunica e 3 problemas que o serviço proposto resolveria. Salve em 01-cliente.md.':
    'Cliente: {cliente}. Reúne lo que sea público sobre el cliente (sitio web, redes, reseñas) y resume: qué vende, cómo se comunica y 3 problemas que el servicio propuesto resolvería. Guárdalo en 01-cliente.md.',
  'Escrever a proposta': 'Escribir la propuesta',
  'Serviço: {servico}. Preço e prazo: {valor}. Escreva a proposta comercial: o problema do cliente nas palavras dele, o que será feito, o que não está incluído, etapas, preço, prazo e próximos passos. Salve em 02-proposta.md.':
    'Servicio: {servico}. Precio y plazo: {valor}. Escribe la propuesta comercial: el problema del cliente en sus propias palabras, qué se hará, qué no está incluido, las etapas, el precio, el plazo y los próximos pasos. Guárdalo en 02-proposta.md.',
  'Escrever o e-mail de envio': 'Escribir el correo de envío',
  'Escreva um e-mail curto para enviar a proposta, com assunto, e uma mensagem de acompanhamento para mandar se o cliente não responder em 3 dias. Salve em 03-email.md.':
    'Escribe un correo corto para enviar la propuesta, con asunto, y un mensaje de seguimiento para mandar si el cliente no responde en 3 días. Guárdalo en 03-email.md.',

  // Decide
  'Decidir algo difícil': 'Decidir algo difícil',
  'Os fatos, o melhor argumento contra cada opção e uma recomendação.': 'Los hechos, el mejor argumento en contra de cada opción y una recomendación.',
  'fatos e números, o contraditório de cada opção e uma recomendação': 'hechos y números, los argumentos en contra de cada opción y una recomendación',
  'Qual é a decisão?': '¿Cuál es la decisión?',
  'ex.: contratar um funcionário ou continuar sozinho': 'ej.: contratar a un empleado o seguir trabajando por mi cuenta',
  'Quais são as opções?': '¿Cuáles son las opciones?',
  'ex.: contratar agora, terceirizar, esperar 6 meses': 'ej.: contratar ahora, subcontratar, esperar 6 meses',
  'Levantar fatos e números': 'Reunir hechos y números',
  'Decisão: {decisao}. Opções: {opcoes}. Levante os fatos e números que importam para decidir (custos, prazos, riscos, exemplos), separando o que é fato do que é estimativa, com as fontes. Salve em 01-fatos.md.':
    'Decisión: {decisao}. Opciones: {opcoes}. Reúne los hechos y números que importan para decidir (costos, plazos, riesgos, ejemplos), separando lo que es un hecho de lo que es una estimación, con las fuentes. Guárdalo en 01-fatos.md.',
  'Fazer o papel de advogado do diabo': 'Hacer de abogado del diablo',
  'Para cada opção, escreva o argumento mais forte CONTRA ela e o que precisaria ser verdade para ela ser a escolha certa. Seja duro e específico. Salve em 02-contraditorio.md.':
    'Para cada opción, escribe el argumento más fuerte EN CONTRA de ella y qué tendría que ser cierto para que fuera la elección correcta. Sé duro y específico. Guárdalo en 02-contraditorio.md.',
  'Recomendar e dizer o que mudaria a recomendação': 'Recomendar y decir qué cambiaría la recomendación',
  'Com os fatos e o contraditório, recomende uma opção em uma frase, explique em até 5 pontos e diga quais 2 ou 3 fatos novos fariam você mudar de ideia. Salve em 03-recomendacao.md.':
    'Con los hechos y los argumentos en contra, recomienda una opción en una frase, explícala en hasta 5 puntos y di qué 2 o 3 hechos nuevos te harían cambiar de opinión. Guárdalo en 03-recomendacao.md.',

  // Organize
  'Organizar a minha bagunça': 'Ordenar mi desorden',
  'Um inventário do que existe e uma proposta de organização, sem mexer em nada.': 'Un inventario de lo que existe y una propuesta para organizarlo, sin tocar nada.',
  'inventário do que existe e um plano de organização para você aprovar': 'un inventario de lo que existe y un plan de organización para que lo apruebes',
  'Os bots só leem: nada é movido nem apagado. Para olharem uma pasta sua, conecte "Pasta do computador" em Conexões e marque no bot.':
    'Los bots solo leen: nada se mueve ni se borra. Para que vean una carpeta tuya, conecta "Carpeta de la computadora" en Conexiones y márcala en el bot.',
  'O que está bagunçado?': '¿Qué está desordenado?',
  'ex.: a pasta C:/Users/eu/Documents/Clientes, ou as notas do caderno': 'ej.: la carpeta C:/Users/yo/Documents/Clientes, o las notas del cuaderno',
  'Fazer o inventário do que existe': 'Hacer el inventario de lo que existe',
  'Alvo: {onde}. Apenas leia: não mova, não renomeie e não apague nada. Liste o que existe, agrupando por assunto, e aponte duplicados, arquivos sem nome claro e o que parece desatualizado. Se você não tiver acesso ao local, diga exatamente qual conexão falta. Salve em 01-inventario.md.':
    'Objetivo: {onde}. Solo lee: no muevas, no renombres y no borres nada. Enumera lo que existe, agrupado por tema, y señala los duplicados, los archivos sin un nombre claro y lo que parece desactualizado. Si no tienes acceso al lugar, di exactamente qué conexión falta. Guárdalo en 01-inventario.md.',
  'Propor a organização': 'Proponer la organización',
  'Com o inventário, proponha uma estrutura simples de pastas e nomes, um passo a passo para chegar lá e um índice em formato de nota para o caderno da empresa. Não execute nada: é uma proposta para o dono aprovar. Salve em 02-plano.md.':
    'Con el inventario, propón una estructura sencilla de carpetas y nombres, un paso a paso para llegar a ella y un índice en formato de nota para el cuaderno de la empresa. No ejecutes nada: es una propuesta para que el dueño la apruebe. Guárdalo en 02-plano.md.',

  // Dialog
  'O que você quer fazer?': '¿Qué quieres hacer?',
  'Escolha um objetivo, responda poucas perguntas e os bots seguem um plano em etapas. Você confere cada entrega.':
    'Elige un objetivo, responde pocas preguntas y los bots siguen un plan por etapas. Tú revisas cada entrega.',
  '{n} etapas': '{n} etapas',
  'Fechar': 'Cerrar',
  'não informado': 'no indicado',
  'Falta responder: {label}': 'Falta responder: {label}',
  'Você recebe: {delivers}.': 'Recibes: {delivers}.',
  '{label} (se souber)': '{label} (si lo sabes)',
  'O plano': 'El plan',
  'um bot': 'un bot',
  'As etapas rodam uma depois da outra e cada uma aproveita a anterior. Se uma travar, o trabalho para e espera você. O conferente marca o que merece a sua atenção.':
    'Las etapas se ejecutan una después de la otra y cada una aprovecha la anterior. Si una se traba, el trabajo se detiene y te espera. El revisor marca lo que merece tu atención.',
  'Aprovar sozinho o que o conferente aprovar.': 'Aprobar automáticamente lo que el revisor apruebe.',
  'Você só olha o que ele marcar com observação e o que travar.': 'Solo miras lo que marque con una observación y lo que se trabe.',
  '← Voltar': '← Volver',
  'Só montar o plano': 'Solo armar el plan',
  '▶ Montar e começar': '▶ Armar y empezar',
  'Plano montado. Os bots começaram pela primeira etapa.': 'Plan armado. Los bots empezaron por la primera etapa.',
  'Plano montado. Clique em "Fazer em ordem" quando quiser começar.': 'Plan armado. Haz clic en "Hacer en orden" cuando quieras empezar.',

  // Project proposal written when the plan is created
  'O que o dono pediu': 'Lo que pidió el dueño',
  'O que será entregue': 'Lo que se va a entregar',
  'Etapas, nesta ordem': 'Etapas, en este orden',
  'Regras': 'Reglas',
  'Cada etapa lê o que as anteriores entregaram na pasta do projeto.': 'Cada etapa lee lo que entregaron las anteriores en la carpeta del proyecto.',
  'Nada de inventar dado: o que não for encontrado é dito com clareza.': 'Nada de inventar datos: lo que no se encuentre se dice con claridad.',
  'O dono confere cada entrega no quadro de tarefas.': 'El dueño revisa cada entrega en el tablero de tareas.',
};

export default dict;
