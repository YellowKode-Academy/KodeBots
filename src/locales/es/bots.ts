import type { Dict } from '../../../shared/i18n';

/** bots: Portuguese source text -> es. */
const dict: Dict = {
  // Colors and shapes of a bot
  'Verde-água': 'Verde agua',
  'Rosa': 'Rosa',
  'Amarelo': 'Amarillo',
  'Roxo': 'Morado',
  'Azul': 'Azul',
  'Laranja': 'Naranja',
  'Verde': 'Verde',
  'Pink': 'Rosa fuerte',
  'Violeta': 'Violeta',
  'Esmeralda': 'Esmeralda',
  'Bolha': 'Burbuja',
  'Quadradinho': 'Cuadradito',
  'Hexágono': 'Hexágono',

  // Shared helpers
  'algo deu errado': 'algo salió mal',
  'Outro: {model}': 'Otro: {model}',
  'Outro modelo (digitar o nome)…': 'Otro modelo (escribir el nombre)…',
  'Nome completo do modelo, como aparece no Claude Code:': 'Nombre completo del modelo, tal como aparece en Claude Code:',

  // Bots page
  'Orquestrador da equipe': 'Coordinador del equipo',
  '👑 orquestrador': '👑 coordinador',
  '1 conexão': '1 conexión',
  '{n} conexões': '{n} conexiones',
  '1 ajudante': '1 ayudante',
  '{n} ajudantes': '{n} ayudantes',
  'Novo bot': 'Nuevo bot',
  'Descreva o que ele faz': 'Describe lo que hace',
  'Bots': 'Bots',
  'Os funcionários da sua empresa. Clique em um para ajustar o que ele faz, o que pode usar e quem o ajuda.':
    'Los empleados de tu empresa. Haz clic en uno para ajustar lo que hace, lo que puede usar y quién lo ayuda.',
  '+ Novo bot': '+ Nuevo bot',
  'Dica: ': 'Consejo: ',
  'escolha um bot como orquestrador (na página dele, aba "Como trabalha") para que ele receba os pedidos e distribua o trabalho entre os colegas.':
    'elige un bot como coordinador (en su página, pestaña "Cómo trabaja") para que reciba tus pedidos y reparta el trabajo entre sus compañeros.',

  // New bot
  'Exemplo: quero um bot de RH que leia os currículos que eu colocar na pasta dele, compare com a vaga e me entregue um ranking com justificativa. Ele nunca deve responder candidatos sozinho.':
    'Ejemplo: quiero un bot de recursos humanos que lea los currículums que yo ponga en su carpeta, los compare con la vacante y me entregue un ranking con la justificación. Nunca debe responder a los candidatos por su cuenta.',
  'Analisar com o Claude Code': 'Analizar con Claude Code',
  'Começar em branco': 'Empezar en blanco',
  'Descreva o que o bot deve fazer': 'Describe lo que el bot debe hacer',
  'Claude Code não encontrado neste computador': 'No se encontró Claude Code en esta computadora',
  'Cancelar': 'Cancelar',
  'O Claude Code está analisando a proposta e escrevendo o resumo, as salvaguardas, os ajudantes e a personalidade do bot. Costuma levar de 20 a 60 segundos.':
    'Claude Code está analizando la propuesta y escribiendo el resumen, las salvaguardas, los ayudantes y la personalidad del bot. Suele tardar de 20 a 60 segundos.',
  'Explique com as suas palavras o que esse funcionário deve fazer. O seu Claude Code analisa a proposta e devolve um resumo, as regras, os ajudantes e a personalidade do bot para você revisar.':
    'Explica con tus palabras lo que este empleado debe hacer. Tu Claude Code analiza la propuesta y te devuelve un resumen, las reglas, los ayudantes y la personalidad del bot para que los revises.',
  'O que esse bot deve fazer?': '¿Qué debe hacer este bot?',
  '← Voltar para os bots': '← Volver a los bots',

  // Helpers of a bot
  'Nenhum ajudante ainda. Adicione um dos modelos abaixo ou crie o seu.': 'Todavía no hay ayudantes. Agrega uno de los que ya vienen listos abajo o crea el tuyo.',
  'Ajudante': 'Ayudante',
  'Excluir': 'Eliminar',
  'Nome': 'Nombre',
  'Quando o bot deve chamar': 'Cuándo debe llamarlo el bot',
  'Instruções do ajudante': 'Instrucciones del ayudante',
  'No máximo 8 ajudantes por bot': 'Máximo 8 ayudantes por bot',
  'Esse ajudante já está na lista': 'Ese ayudante ya está en la lista',
  'Ajudantes deste bot': 'Ayudantes de este bot',
  'Ajudantes são funcionários do próprio bot (subagentes do Claude Code). Ele chama um ajudante para levantar contexto, dividir o trabalho ou conferir o resultado antes de entregar. No escritório eles aparecem como miniaturas ao lado do bot.':
    'Los ayudantes son empleados del propio bot (subagentes de Claude Code). El bot llama a un ayudante para reunir contexto, dividir el trabajo o revisar el resultado antes de entregarlo. En la oficina aparecen como miniaturas al lado del bot.',
  'Ajudante {n}': 'Ayudante {n}',
  'Você ajuda o bot com…': 'Ayudas al bot con…',
  '+ Personalizado': '+ Personalizado',

  // Bot editor
  'Assistente': 'Asistente',
  'Padrão da empresa ({name})': 'Predeterminado de la empresa ({name})',
  'Padrão da empresa (o do Claude Code)': 'Predeterminado de la empresa (el de Claude Code)',
  'Papel na equipe': 'Rol en el equipo',
  'Este bot é o orquestrador': 'Este bot es el coordinador',
  'O orquestrador recebe os seus pedidos, decide quem faz o quê, passa as tarefas para os colegas e junta os resultados. Só um bot pode ter esse papel.':
    'El coordinador recibe tus pedidos, decide quién hace qué, pasa las tareas a sus compañeros y junta los resultados. Solo un bot puede tener este rol.',
  'Hoje o orquestrador é {name}. Ligar aqui troca o papel para este bot.': 'Hoy el coordinador es {name}. Si lo activas aquí, el rol pasa a este bot.',
  'Autonomia e modelo': 'Autonomía y modelo',
  'Quanto ele pode agir sozinho': 'Cuánto puede actuar por su cuenta',
  'Modelo': 'Modelo',
  'Modelos maiores pensam melhor e gastam mais do seu plano.': 'Los modelos más grandes piensan mejor y gastan más de tu plan.',
  'Nenhuma conexão cadastrada ainda.': 'Todavía no hay ninguna conexión agregada.',
  'Abrir o catálogo de conexões': 'Abrir el catálogo de conexiones',
  '{name} enxerga esta conexão. O que pode fazer nela se escolhe em Ajustes, na aba Conexões.':
    '{name} ve esta conexión. Lo que puede hacer en ella se elige en Ajustes, en la pestaña Conexiones.',
  'Este bot enxerga esta conexão. O que pode fazer nela se escolhe em Ajustes, na aba Conexões.':
    'Este bot ve esta conexión. Lo que puede hacer en ella se elige en Ajustes, en la pestaña Conexiones.',
  'Sem acesso.': 'Sin acceso.',
  'Conexões que este bot pode usar': 'Conexiones que este bot puede usar',
  'Cada bot só enxerga as conexões ligadas aqui. "Acesso total" libera todas as ferramentas da conexão para ele, sem precisar de regra.':
    'Cada bot solo ve las conexiones activadas aquí. "Acceso total" le permite usar todas las herramientas de la conexión, sin necesidad de una regla.',
  'Arquivos que este bot produziu': 'Archivos que este bot produjo',
  'Carregando…': 'Cargando…',
  'Nada ainda. O que ele criar ao trabalhar aparece aqui.': 'Nada todavía. Lo que cree al trabajar aparece aquí.',
  '📂 Abrir a pasta dele': '📂 Abrir su carpeta',
  'Não foi possível listar os arquivos.': 'No se pudieron listar los archivos.',
  'Salvar': 'Guardar',
  'Criar bot': 'Crear bot',
  'Bot salvo': 'Bot guardado',
  '{name} entrou para a empresa': '{name} se unió a la empresa',
  'Excluir {name}? A pasta dele vai para a lixeira do KodeBots e pode ser recuperada.': '¿Eliminar a {name}? Su carpeta va a la papelera de KodeBots y se puede recuperar.',
  'proposta do Claude Code': 'propuesta de Claude Code',
  'Regras e salvaguardas': 'Reglas y salvaguardas',
  'Habilidades sugeridas': 'Habilidades sugeridas',
  'Também sugeriu {n} ajudante(s): {names}. Veja na aba Ajudantes.': 'También sugirió {n} ayudante(s): {names}. Míralos en la pestaña Ayudantes.',
  'Nada disso vale até você criar o bot. Ajuste o que quiser nas abas abaixo.': 'Nada de esto vale hasta que crees el bot. Ajusta lo que quieras en las pestañas de abajo.',
  'Função': 'Función',
  'Cor': 'Color',
  'Formato': 'Forma',
  'Personalidade e regras': 'Personalidad y reglas',
  'Quem é este bot, como trabalha e o que nunca faz. Ele lê isto antes de cada tarefa.': 'Quién es este bot, cómo trabaja y qué nunca hace. Lo lee antes de cada tarea.',
  'Revisar e criar': 'Revisar y crear',
  'Ajuste a aparência, as regras, as conexões e os ajudantes deste bot.': 'Ajusta la apariencia, las reglas, las conexiones y los ayudantes de este bot.',
  'Confira a proposta, ajuste o que quiser e crie o bot.': 'Revisa la propuesta, ajusta lo que quieras y crea el bot.',
  'Dar uma tarefa': 'Darle una tarea',
  'Perfil': 'Perfil',
  'Como trabalha': 'Cómo trabaja',
  'Conexões ({n})': 'Conexiones ({n})',
  'Ajudantes ({n})': 'Ayudantes ({n})',
  'Arquivos': 'Archivos',
  "# Novo bot\n\n## Missão\n\n## Como trabalha\n\n## Regras e salvaguardas\n\n## Tom de voz\n": "# Nuevo bot\n\n## Misión\n\n## Cómo trabajas\n\n## Reglas y salvaguardas\n\n## Tono de voz\n",
  "Importar este bot": "Importar este bot",
  "Importar o bot {name}?": "¿Importar el bot {name}?",
  "Leia as instruções antes de importar: é este texto que diz ao bot como agir. Ele entra sem nenhuma conexão e com a autonomia padrão da empresa; você libera o resto depois.": "Lee las instrucciones antes de importar: este es el texto que le dice al bot cómo actuar. Entra sin ninguna conexión y con la autonomía predeterminada de la empresa; tú liberas el resto después.",
  "(sem instruções no arquivo)": "(sin instrucciones en el archivo)",
  "Ajudantes que vêm junto: {list}": "Ayudantes que vienen con él: {list}",
  "Provas que vêm junto: {n}": "Pruebas que vienen con él: {n}",
  "Onde ele foi criado, este bot usava estas conexões: {list}. Elas não vêm no arquivo.": "Donde fue creado, este bot usaba estas conexiones: {list}. No vienen en el archivo.",
  "Este arquivo não é um bot do KodeBots. Escolha um arquivo exportado pela tela de um bot.": "Este archivo no es un bot de KodeBots. Elige un archivo exportado desde la pantalla de un bot.",
  "Traz um bot que alguém compartilhou com você como arquivo.": "Trae un bot que alguien compartió contigo como archivo.",
  "📥 Importar um bot": "📥 Importar un bot",
  "Salva este bot em um arquivo para você compartilhar. Vão as instruções, os ajudantes e as provas. Não vão a memória, as conversas, as permissões, as conexões nem as credenciais.": "Guarda este bot en un archivo para que lo compartas. Van las instrucciones, los ayudantes y las pruebas. No van la memoria, las conversaciones, los permisos, las conexiones ni las credenciales.",
  "Arquivo do bot salvo na sua pasta de downloads. As instruções vão no arquivo: confira se não há nada particular nelas antes de compartilhar.": "Archivo del bot guardado en tu carpeta de descargas. Las instrucciones van en el archivo: revisa que no tengan nada privado antes de compartir.",
  "📤 Exportar": "📤 Exportar",
};

export default dict;
