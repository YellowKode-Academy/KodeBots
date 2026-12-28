import type { Dict } from '../../../shared/i18n';

/** settings: Portuguese source text -> es. */
const dict: Dict = {
  // What happens to a tool today (shown after "Ahora:")
  'funciona': 'funciona',
  'o Claude avalia o risco a cada uso': 'Claude evalúa el riesgo en cada uso',
  'não é usada: o bot só planeja': 'no se usa: el bot solo planifica',
  'comandos simples de arquivo passam; o resto fica bloqueado': 'los comandos simples de archivos pasan; el resto queda bloqueado',
  'fica bloqueada': 'queda bloqueada',
  'funciona sempre': 'funciona siempre',
  'nunca é usada': 'nunca se usa',
  'funciona (a conexão inteira está liberada)': 'funciona (la conexión entera está permitida)',
  'Hoje: {result}': 'Ahora: {result}',

  // Three states
  'Automático': 'Automático',
  'Liberada': 'Permitida',
  'Bloqueada': 'Bloqueada',
  'Ligado': 'Activado',
  'Desligado': 'Desactivado',
  '**Automático** segue a autonomia escolhida e não escreve nada no arquivo.': '**Automático** sigue la autonomía elegida y no escribe nada en el archivo.',
  '**Liberada** funciona sempre, sem depender da autonomia.': '**Permitida** funciona siempre, sin depender de la autonomía.',
  '**Bloqueada** nunca é usada. O bloqueio vence qualquer liberação.': '**Bloqueada** nunca se usa. El bloqueo le gana a cualquier permiso.',

  // Small lists
  'Remover': 'Quitar',
  'Nada aqui ainda.': 'Todavía no hay nada aquí.',
  'Adicionar': 'Agregar',
  'Excluir': 'Eliminar',
  'Fechar': 'Cerrar',

  // Log dialog
  'Diário de hoje': 'Registro de hoy',
  'Cada ação dos bots, da mais recente para a mais antiga. O arquivo completo fica na pasta Registro das anotações da empresa.':
    'Cada acción de los bots, de la más reciente a la más antigua. El archivo completo está en la carpeta Registro de las notas de la empresa.',
  'Nada registrado hoje. O diário precisa estar ligado e salvo, e os bots precisam ter trabalhado.':
    'No hay nada registrado hoy. El registro tiene que estar activado y guardado, y los bots tienen que haber trabajado.',

  // Live summary
  '● Alterações ainda não salvas': '● Cambios aún sin guardar',
  'O que está valendo': 'Lo que vale ahora',
  'Autonomia': 'Autonomía',
  'Ferramentas': 'Herramientas',
  'Conexões': 'Conexiones',
  'Automações': 'Automatizaciones',
  '{name}: bloqueada': '{name}: bloqueada',
  '{name}: tudo liberado, menos {blocked}': '{name}: todo permitido, menos {blocked}',
  '{name}: tudo liberado': '{name}: todo permitido',
  '{name}: {freed} liberada(s), {blocked} bloqueada(s)': '{name}: {freed} permitida(s), {blocked} bloqueada(s)',
  '{name}: {freed} liberada(s)': '{name}: {freed} permitida(s)',
  '{name}: nada liberado, {blocked} bloqueada(s)': '{name}: nada permitido, {blocked} bloqueada(s)',
  '{name}: nada liberado': '{name}: nada permitido',
  '{n} automação(ões) sua(s)': '{n} automatización(es) tuya(s)',
  '{allowed} sempre liberada(s), {blocked} bloqueada(s), o resto segue a autonomia': '{allowed} siempre permitida(s), {blocked} bloqueada(s), el resto sigue la autonomía',
  'nenhuma cadastrada': 'ninguna agregada',
  'nenhuma ligada': 'ninguna activada',
  'Ver o arquivo gerado (settings.json)': 'Ver el archivo generado (settings.json)',
  'Montado na hora a partir das suas escolhas. É este arquivo que cada bot recebe (só com as conexões dele).':
    'Armado al momento a partir de tus elecciones. Este es el archivo que recibe cada bot (solo con sus propias conexiones).',

  // Tools
  'Ferramenta do Claude Code instalado neste computador.': 'Herramienta del Claude Code instalado en esta computadora.',
  'Outras ferramentas': 'Otras herramientas',
  '{n} ferramentas': '{n} herramientas',
  '{n} liberada(s)': '{n} permitida(s)',
  '{n} bloqueada(s)': '{n} bloqueada(s)',
  'O grupo inteiro:': 'El grupo entero:',
  'Este grupo:': 'Este grupo:',
  'Liberar tudo': 'Permitir todo',
  'Tudo automático': 'Todo automático',
  'Bloquear tudo': 'Bloquear todo',

  // Connections
  'Nenhuma conexão cadastrada. Conexões ligam os bots a serviços como Linear, Notion ou GitHub.':
    'Todavía no hay ninguna conexión. Las conexiones unen a los bots con servicios como Linear, Notion o GitHub.',
  'Abrir o catálogo de conexões': 'Abrir el catálogo de conexiones',
  'Perguntando à conexão…': 'Preguntando a la conexión…',
  '{n} ferramentas encontradas em {name}': '{n} herramientas encontradas en {name}',
  '↻ Atualizar a lista': '↻ Actualizar la lista',
  '🔎 Descobrir as ferramentas': '🔎 Descubrir las herramientas',
  'Nenhum bot consegue usar esta conexão, mesmo os que têm acesso a ela.': 'Ningún bot puede usar esta conexión, ni siquiera los que tienen acceso a ella.',
  'Só consultam': 'Solo consultan',
  'não alteram nada no serviço': 'no cambian nada en el servicio',
  'Alteram ou apagam': 'Cambian o borran',
  'criam, mudam ou apagam coisas': 'crean, cambian o borran cosas',
  'a conexão não informa quais só consultam': 'la conexión no indica cuáles solo consultan',
  'Ainda não sei quais ferramentas esta conexão oferece. Você pode liberar todas de uma vez acima, ou descobrir a lista para escolher uma a uma.':
    'Todavía no sé qué herramientas ofrece esta conexión. Puedes permitir todas de una vez arriba, o descubrir la lista para elegir una por una.',
  'Todas as ferramentas desta conexão': 'Todas las herramientas de esta conexión',
  'Escolher uma a uma': 'Elegir una por una',
  'Liberar todas': 'Permitir todas',
  'Bloquear todas': 'Bloquear todas',

  // Detailed rules
  'Formato inválido. Exemplos: Bash(git *), Read(~/Documents/**), mcp__linear__*': 'Formato no válido. Ejemplos: Bash(git *), Read(~/Documents/**), mcp__linear__*',
  'ex.: Bash(git *)': 'ej.: Bash(git *)',
  'ex.: Read(./.env)': 'ej.: Read(./.env)',
  '+ liberar': '+ permitir',
  '+ bloquear': '+ bloquear',

  // Automations
  'ex.: *.pem ou contratos/*': 'ej.: *.pem o contratos/*',
  'Use um nome de arquivo ou padrão simples, como *.key': 'Usa un nombre de archivo o un patrón simple, como *.key',
  'Quando roda: {when}': 'Cuándo se ejecuta: {when}',
  '📖 Ver o diário de hoje': '📖 Ver el registro de hoy',
  'Arquivos protegidos': 'Archivos protegidos',
  'O asterisco vale por qualquer trecho do nome.': 'El asterisco vale por cualquier parte del nombre.',
  '🔔 Tocar um bipe quando o bot terminar': '🔔 Hacer sonar un pitido cuando el bot termine',
  '🧹 Formatar o arquivo depois de editar (Prettier)': '🧹 Dar formato al archivo después de editarlo (Prettier)',
  '🧪 Rodar os testes quando o bot terminar': '🧪 Ejecutar las pruebas cuando el bot termine',
  'Nenhuma automação sua ainda. Comece por uma das ideias abaixo ou monte do zero.': 'Todavía no tienes ninguna automatización tuya. Empieza por una de las ideas de abajo o arma una desde cero.',
  'qualquer ferramenta': 'cualquier herramienta',
  'comando que o computador executa, ex.: node scripts/avisar.js': 'comando que ejecuta la computadora, ej.: node scripts/avisar.js',
  'Quando': 'Cuando',
  'Com': 'Con',
  'Vazio vale para todas. Para várias, separe com | (ex.: Edit|Write).': 'Vacío vale para todas. Para varias, sepáralas con | (ej.: Edit|Write).',
  'Rodar': 'Ejecutar',
  '+ Nova automação': '+ Nueva automatización',

  // Model, usage, languages
  '{n} milhão de tokens por dia': '{n} millón de tokens al día',
  '{n} milhões de tokens por dia': '{n} millones de tokens al día',
  'Exemplo: Somos a Padaria do Zé, em Curitiba. Vendemos pães artesanais para cafés da região. Nosso tom é simples e próximo. Nunca prometemos prazo de entrega sem confirmar comigo.':
    'Ejemplo: Somos la Panadería de Pepe, en Guadalajara. Vendemos panes artesanales a las cafeterías de la zona. Nuestro tono es sencillo y cercano. Nunca prometemos un plazo de entrega sin confirmarlo conmigo.',
  'Automático (o idioma do KodeBots)': 'Automático (el idioma de KodeBots)',
  'Sempre em português': 'Siempre en portugués',
  'Sempre em inglês': 'Siempre en inglés',
  'Sempre em espanhol': 'Siempre en español',
  'Modelo e consumo': 'Modelo y consumo',
  'Modelo padrão': 'Modelo predeterminado',
  'Esforço de raciocínio': 'Esfuerzo de razonamiento',
  'Mais esforço dá respostas melhores e gasta mais.': 'Más esfuerzo da mejores respuestas y gasta más.',
  'Limite diário': 'Límite diario',
  'Ao atingir o limite, novas tarefas são recusadas até amanhã. Uma tarefa simples gasta de 10 a 40 mil tokens.':
    'Al llegar al límite, las tareas nuevas se rechazan hasta mañana. Una tarea simple gasta de 10 a 40 mil tokens.',
  'Idioma do KodeBots': 'Idioma de KodeBots',
  'O idioma das telas e dos avisos. A tela recarrega ao salvar.': 'El idioma de las pantallas y de los avisos. La pantalla se recarga al guardar.',
  'Língua das respostas': 'Idioma de las respuestas',
  'Sobre a empresa': 'Sobre la empresa',
  'Todo bot lê este texto antes de cada tarefa. Diga o que a empresa faz, para quem, e o que nunca deve acontecer. Fica salvo como Empresa.md nas notas da empresa.':
    'Todos los bots leen este texto antes de cada tarea. Di qué hace la empresa, para quién, y qué no debe pasar nunca. Queda guardado como Empresa.md en las notas de la empresa.',

  // Memory and savings
  '🧪 Testar a memória': '🧪 Probar la memoria',
  'Testando…': 'Probando…',
  '{notes} anotações em {chunks} trechos. Procurando cada anotação por uma pergunta montada com o título e as palavras mais raras dela: achou na 1ª posição em {top1} das vezes, entre as 3 primeiras em {top3} e entre as 5 primeiras em {top5} (Recall@1/3/5). Posição média da resposta certa (MRR): {mrr}. Trechos certos entre os 5 primeiros (Precision@5): {precision}.':
    '{notes} notas en {chunks} fragmentos. Buscando cada nota con una pregunta armada con su título y sus palabras más raras: apareció en la 1.ª posición el {top1} de las veces, entre las 3 primeras el {top3} y entre las 5 primeras el {top5} (Recall@1/3/5). Posición media de la respuesta correcta (MRR): {mrr}. Fragmentos correctos entre los 5 primeros (Precision@5): {precision}.',
  'Não achou: {list}.': 'No encontró: {list}.',
  'Ainda não há anotações suficientes para testar.': 'Todavía no hay suficientes notas para probar.',
  'Conferente automático no quadro de tarefas': 'Revisor automático en el tablero de tareas',
  'Quando um bot termina uma tarefa do quadro, o modelo pequeno (Haiku) compara o pedido com a entrega, lê os arquivos que o bot salvou e avisa se algo ficou faltando, antes de você conferir.':
    'Cuando un bot termina una tarea del tablero, el modelo pequeño (Haiku) compara el pedido con lo entregado, lee los archivos que el bot guardó y avisa si faltó algo, antes de que tú revises.',
  'Aprovar sozinho o que o conferente aprovou': 'Aprobar automáticamente lo que el revisor aprobó',
  'Ligado: a tarefa que o conferente considerar cumprida vai direto para "Concluído". Você só olha o que ele marcou com observação e o que travou. Desligado: toda tarefa espera o seu "Aprovar".':
    'Activado: la tarea que el revisor considere cumplida va directo a "Terminado". Tú solo miras lo que marcó con una observación y lo que se trabó. Desactivado: todas las tareas esperan tu "Aprobar".',
  'Memória e economia': 'Memoria y ahorro',
  'Ajudas que rodam sozinhas para gastar menos e errar menos.': 'Ayudas que funcionan solas para gastar menos y equivocarse menos.',
  'Lembrar das anotações da empresa': 'Recordar las notas de la empresa',
  'Antes de uma tarefa nova, o KodeBots procura nas notas da empresa os trechos que têm a ver com o pedido e entrega ao bot. A busca é feita neste computador, por palavras (BM25), e não gasta nada.':
    'Antes de una tarea nueva, KodeBots busca en las notas de la empresa los fragmentos que tienen que ver con el pedido y se los entrega al bot. La búsqueda se hace en esta computadora, por palabras (BM25), y no gasta nada.',
  'Tarefa pequena, modelo pequeno': 'Tarea pequeña, modelo pequeño',
  'Com o modelo "Automático econômico" acima, cada tarefa vai para o modelo mais barato que dá conta dela. Os julgamentos de bastidor (conferente, adversário dos clones) usam sempre o Haiku. Veja o resultado em Uso → Por modelo.':
    'Con el modelo "Automático económico" de arriba, cada tarea va al modelo más barato que puede con ella. Los juicios tras bambalinas (revisor, adversario de los clones) usan siempre Haiku. Mira el resultado en Uso → Por modelo.',

  // Saving
  'O trecho de settings.json escrito à mão não é um JSON válido': 'El fragmento de settings.json escrito a mano no es un JSON válido',
  'Há uma automação sem comando. Preencha ou remova.': 'Hay una automatización sin comando. Complétala o quítala.',
  'Bypass como padrão faz todos os bots executarem qualquer ação sem perguntar. Confirmar?': 'Bypass como predeterminado hace que todos los bots ejecuten cualquier acción sin preguntar. ¿Confirmar?',
  'Ajustes salvos': 'Ajustes guardados',
  'Salvar ajustes': 'Guardar ajustes',

  // This computer
  'Verificando os programas instalados…': 'Revisando los programas instalados…',
  'instalado': 'instalado',
  'não encontrado · {why}': 'no encontrado · {why}',
  'Como instalar': 'Cómo instalarlo',
  'Não foi possível verificar.': 'No se pudo revisar.',
  'Neste computador': 'En esta computadora',
  '{version} em {path}': '{version} en {path}',
  'não encontrado': 'no encontrado',
  'Login': 'Inicio de sesión',
  'Feito por você no próprio Claude Code. O KodeBots não vê nem guarda a sua conta.': 'Lo haces tú en el propio Claude Code. KodeBots no ve ni guarda tu cuenta.',
  'Dados do KodeBots': 'Datos de KodeBots',
  '📂 Abrir': '📂 Abrir',
  'Notas da empresa': 'Notas de la empresa',
  'As notas são arquivos de texto comuns (Markdown), guardados só neste computador. Abra a pasta para ler ou editar com qualquer editor.':
    'Las notas son archivos de texto comunes (Markdown), guardados solo en esta computadora. Abre la carpeta para leerlas o editarlas con cualquier editor.',
  'Programas que os bots podem aproveitar': 'Programas que los bots pueden aprovechar',
  'Escrever settings.json à mão': 'Escribir settings.json a mano',
  'Opcional. O que estiver aqui entra no arquivo de todos os bots, junto com o que as outras abas geram (env, statusLine e outras chaves).':
    'Opcional. Lo que esté aquí entra en el archivo de todos los bots, junto con lo que generan las otras pestañas (env, statusLine y otras claves).',

  // Skills
  'Skills e comandos': 'Habilidades y comandos',
  'Skills são receitas prontas que os bots seguem: como escrever um post, montar uma proposta, responder um cliente. No campo de tarefa do escritório, digite / para escolher uma. Aparecem aqui as da empresa (todo bot recebe) e as do seu perfil do Claude Code.':
    'Las habilidades son recetas listas que los bots siguen: cómo escribir una publicación, armar una propuesta, responder a un cliente. En el campo de tarea de la oficina, escribe / para elegir una. Aquí aparecen las de la empresa (todos los bots las reciben) y las de tu perfil de Claude Code.',
  'Sem descrição.': 'Sin descripción.',
  'Nenhuma skill encontrada ainda.': 'Todavía no se encontró ninguna habilidad.',
  '📂 Abrir a pasta do KodeBots': '📂 Abrir la carpeta de KodeBots',
  'Para criar a sua, faça uma pasta dentro de "skills" com um arquivo SKILL.md.': 'Para crear la tuya, haz una carpeta dentro de "skills" con un archivo SKILL.md.',

  // Page and tabs
  'Ajustes': 'Ajustes',
  'Valem para a empresa inteira. Nada aqui exige saber programar: escolha nas listas e veja o resultado ao lado.':
    'Valen para toda la empresa. Nada de esto exige saber programar: elige en las listas y mira el resultado al lado.',
  '🎚️ Permissões': '🎚️ Permisos',
  '🔌 Conexões': '🔌 Conexiones',
  '⚙️ Automações': '⚙️ Automatizaciones',
  '✨ Skills': '✨ Habilidades',
  '🧠 Modelo e empresa': '🧠 Modelo y empresa',
  '💻 Computador': '💻 Computadora',
  '1. Autonomia': '1. Autonomía',
  'O quanto os bots agem sozinhos. Vale para todos; cada bot pode ter a sua na página dele.': 'Cuánto actúan los bots por su cuenta. Vale para todos; cada bot puede tener la suya en su página.',
  '2. Ferramentas do Claude Code': '2. Herramientas de Claude Code',
  'Tudo o que um bot sabe fazer no seu computador. Em cada linha, "Hoje" mostra o que acontece com a escolha atual.':
    'Todo lo que un bot sabe hacer en tu computadora. En cada línea, "Ahora" muestra lo que pasa con la elección actual.',
  'A lista completa aparece depois da primeira tarefa de qualquer bot, quando o Claude Code informa as ferramentas da versão instalada.':
    'La lista completa aparece después de la primera tarea de cualquier bot, cuando Claude Code informa las herramientas de la versión instalada.',
  'Regras finas (liberar só uma parte de uma ferramenta)': 'Reglas detalladas (permitir solo una parte de una herramienta)',
  'Uma regra é o nome da ferramenta e, entre parênteses, o que ela alcança. O asterisco vale por qualquer coisa: Bash(git *) cobre todo comando que começa com git.':
    'Una regla es el nombre de la herramienta y, entre paréntesis, lo que alcanza. El asterisco vale por cualquier cosa: Bash(git *) cubre todos los comandos que empiezan con git.',
  'Sempre liberar': 'Permitir siempre',
  'Sempre bloquear': 'Bloquear siempre',
  'Exemplos prontos': 'Ejemplos listos',
  'Ferramentas de cada conexão': 'Herramientas de cada conexión',
  'Aqui você decide o que os bots podem fazer em cada serviço conectado. Quais bots enxergam cada conexão se escolhe na página do bot, em Conexões.':
    'Aquí decides qué pueden hacer los bots en cada servicio conectado. Qué bots ven cada conexión se elige en la página del bot, en Conexiones.',
  'Automações prontas': 'Automatizaciones listas',
  'Regras que o computador aplica sozinho enquanto os bots trabalham. Não gastam nada do seu plano: são programas pequenos, não inteligência artificial.':
    'Reglas que la computadora aplica sola mientras los bots trabajan. No gastan nada de tu plan: son programas pequeños, no inteligencia artificial.',
  'Suas automações': 'Tus automatizaciones',
  'Monte a frase: quando algo acontecer, rodar um comando. No Claude Code isso se chama hook. Se o comando terminar com erro de código 2 antes de uma ferramenta, a ação do bot é barrada.':
    'Arma la frase: cuando pase algo, ejecutar un comando. En Claude Code esto se llama hook. Si el comando termina con el código de error 2 antes de una herramienta, la acción del bot se detiene.',
  'Chaves gerais': 'Interruptores generales',
  "Fechar o KodeBots": "Cerrar KodeBots",
  "Fechar a janela das telas não desliga o KodeBots: ele continua aberto neste computador. Use este botão para desligar de verdade. Para voltar, abra o KodeBots pelo ícone.": "Cerrar la ventana de las pantallas no apaga KodeBots: sigue abierto en esta computadora. Usa este botón para apagarlo de verdad. Para volver, abre KodeBots desde su ícono.",
  "Há bots trabalhando agora. Fechar o KodeBots interrompe o trabalho deles. Fechar mesmo assim?": "Hay bots trabajando ahora. Cerrar KodeBots interrumpe su trabajo. ¿Cerrar de todos modos?",
  "O KodeBots foi fechado": "KodeBots fue cerrado",
  "Você já pode fechar esta janela. Para usar de novo, abra o KodeBots pelo ícone.": "Ya puedes cerrar esta ventana. Para usarlo de nuevo, abre KodeBots desde su ícono.",
};

export default dict;
