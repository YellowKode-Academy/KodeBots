import type { Helper, McpRec, Mode } from './api';
import { t } from './i18n';

export const MODE_INFO: Record<Mode, { label: string; text: string; danger?: boolean }> = {
  dontAsk: {
    label: t('Só o liberado'),
    text: t('O bot lê e faz apenas o que você liberou abaixo. Todo o resto é recusado na hora.'),
  },
  acceptEdits: {
    label: t('Aceitar edições'),
    text: t('Cria e edita arquivos nas pastas dele e da empresa sem perguntar. O resto depende do que você liberar.'),
  },
  plan: { label: t('Plano'), text: t('Só analisa e propõe um plano. Não altera nada.') },
  auto: { label: t('Auto'), text: t('O próprio Claude Code avalia cada ação e executa as que considera seguras.') },
  bypassPermissions: {
    label: t('Bypass'),
    text: t('Executa tudo sem perguntar: arquivos, terminal e conexões. Use só em bots em que você confia.'),
    danger: true,
  },
};

/** Aliases the Claude Code --model flag accepts. The empty id leaves the choice to Claude Code. */
export const MODELS: { id: string; label: string; text: string }[] = [
  { id: 'kb-auto', label: t('Automático econômico'), text: t('Tarefa pequena vai para o Haiku, média para o Sonnet, difícil para o Opus.') },
  { id: '', label: t('Padrão do Claude Code'), text: t('O modelo que a sua conta já usa.') },
  { id: 'fable', label: 'Fable', text: t('O mais inteligente. É o que mais consome do seu plano.') },
  { id: 'opus', label: 'Opus', text: t('Muito capaz, para trabalho difícil.') },
  { id: 'sonnet', label: 'Sonnet', text: t('Equilíbrio entre qualidade e custo. Bom para o dia a dia.') },
  { id: 'haiku', label: 'Haiku', text: t('O mais rápido e barato. Bom para tarefas simples.') },
  { id: 'opusplan', label: t('Opus para planejar, Sonnet para executar'), text: t('Pensa com o Opus e faz o trabalho com o Sonnet.') },
];

export const EFFORTS: { id: string; label: string }[] = [
  { id: '', label: t('Automático') },
  { id: 'low', label: t('Baixo (mais rápido)') },
  { id: 'medium', label: t('Médio') },
  { id: 'high', label: t('Alto') },
  { id: 'xhigh', label: t('Máximo (mais lento e caro)') },
];

export interface ToolInfo {
  id: string;
  label: string;
  text: string;
  /** read: only looks. write: changes things. power: can do almost anything. */
  risk: 'read' | 'write' | 'power';
}

/**
 * Tools some versions of Claude Code report and the groups below do not list. They only appear
 * in Settings when the Claude Code of this computer has them.
 */
export const EXTRA_TOOLS: ToolInfo[] = [
  { id: 'SendMessage', label: t('Falar com um ajudante'), text: t('Manda um recado para um ajudante que já está trabalhando.'), risk: 'write' },
  { id: 'TaskOutput', label: t('Ver o resultado de um trabalho paralelo'), text: t('Lê o que um ajudante ou um comando em segundo plano produziu.'), risk: 'read' },
  { id: 'TaskStop', label: t('Parar um trabalho paralelo'), text: t('Interrompe um ajudante ou um comando em segundo plano.'), risk: 'write' },
  { id: 'BashOutput', label: t('Ler a saída de um comando'), text: t('Lê o que um comando em segundo plano escreveu.'), risk: 'read' },
  { id: 'KillShell', label: t('Parar um comando'), text: t('Interrompe um comando em segundo plano.'), risk: 'write' },
  { id: 'EnterWorktree', label: t('Trabalhar em uma cópia separada'), text: t('Cria uma cópia do projeto de código (Git) para o bot mexer sem tocar no original.'), risk: 'write' },
  { id: 'ExitWorktree', label: t('Sair da cópia separada'), text: t('Volta da cópia do projeto de código para a pasta original.'), risk: 'write' },
  { id: 'EnterPlanMode', label: t('Começar a planejar'), text: t('O bot passa a só planejar, sem mudar nada.'), risk: 'read' },
  { id: 'ExitPlanMode', label: t('Apresentar o plano'), text: t('O bot mostra o plano e pede para começar.'), risk: 'read' },
  { id: 'AskUserQuestion', label: t('Fazer uma pergunta a você'), text: t('No KodeBots o bot não fica esperando a resposta: quando precisa de você, ele pede ajuda pelo cartão do escritório.'), risk: 'read' },
  { id: 'ReportFindings', label: t('Relatar uma revisão de código'), text: t('Entrega o resultado de uma revisão de código como uma lista de achados.'), risk: 'read' },
  { id: 'ShareOnboardingGuide', label: t('Compartilhar um guia de boas-vindas'), text: t('Envia o arquivo ONBOARDING.md da pasta para a Anthropic e devolve um link para compartilhar.'), risk: 'power' },
  { id: 'ListMcpResourcesTool', label: t('Listar os materiais de uma conexão'), text: t('Vê quais documentos uma conexão oferece.'), risk: 'read' },
  { id: 'ReadMcpResourceTool', label: t('Ler um material de uma conexão'), text: t('Abre um documento oferecido por uma conexão.'), risk: 'read' },
  { id: 'LS', label: t('Listar pastas'), text: t('Vê os nomes dos arquivos de uma pasta.'), risk: 'read' },
  { id: 'MultiEdit', label: t('Editar vários trechos'), text: t('Altera vários trechos de um arquivo de uma vez.'), risk: 'write' },
];

/** Claude Code's own tools, explained for someone who has never seen them. */
export const TOOL_GROUPS: { id: string; icon: string; label: string; tools: ToolInfo[] }[] = [
  {
    id: 'files',
    icon: '📄',
    label: t('Arquivos'),
    tools: [
      { id: 'Read', label: t('Ler arquivos'), text: t('Abre documentos, planilhas, imagens e PDFs.'), risk: 'read' },
      { id: 'Glob', label: t('Listar arquivos'), text: t('Encontra arquivos pelo nome.'), risk: 'read' },
      { id: 'Grep', label: t('Procurar dentro dos arquivos'), text: t('Busca um texto em vários arquivos.'), risk: 'read' },
      { id: 'Write', label: t('Criar arquivos'), text: t('Cria um arquivo novo ou substitui um inteiro.'), risk: 'write' },
      { id: 'Edit', label: t('Editar arquivos'), text: t('Altera trechos de um arquivo que já existe.'), risk: 'write' },
      { id: 'NotebookEdit', label: t('Editar notebooks'), text: t('Altera cadernos Jupyter (análise de dados).'), risk: 'write' },
    ],
  },
  {
    id: 'computer',
    icon: '⌨️',
    label: t('Comandos no computador'),
    tools: [
      { id: 'Bash', label: t('Terminal (Bash)'), text: t('Roda programas e scripts. Pode instalar, mover e apagar coisas.'), risk: 'power' },
      { id: 'PowerShell', label: t('Terminal (PowerShell)'), text: t('O mesmo, pelo terminal do Windows.'), risk: 'power' },
      { id: 'Monitor', label: t('Acompanhar um programa'), text: t('Fica de olho na saída de um programa que está rodando.'), risk: 'read' },
    ],
  },
  {
    id: 'web',
    icon: '🌐',
    label: t('Internet'),
    tools: [
      { id: 'WebSearch', label: t('Pesquisar na internet'), text: t('Faz buscas na web.'), risk: 'read' },
      { id: 'WebFetch', label: t('Abrir páginas'), text: t('Lê o conteúdo de um endereço da internet.'), risk: 'read' },
    ],
  },
  {
    id: 'team',
    icon: '🧑‍🤝‍🧑',
    label: t('Organização do trabalho'),
    tools: [
      { id: 'Agent', label: t('Chamar ajudantes'), text: t('Usa os ajudantes (subagentes) cadastrados em cada bot.'), risk: 'read' },
      { id: 'TodoWrite', label: t('Lista de tarefas'), text: t('O bot anota os passos que vai seguir.'), risk: 'read' },
      { id: 'Skill', label: t('Usar habilidades'), text: t('Aplica habilidades (skills) instaladas no Claude Code.'), risk: 'write' },
      { id: 'ToolSearch', label: t('Procurar ferramentas'), text: t('Descobre quais ferramentas e conexões estão disponíveis.'), risk: 'read' },
      { id: 'Workflow', label: t('Fluxos com vários agentes'), text: t('Dispara muitos agentes de uma vez. Gasta bastante do seu plano.'), risk: 'power' },
    ],
  },
  {
    id: 'schedule',
    icon: '⏰',
    label: t('Agenda e avisos'),
    tools: [
      { id: 'PushNotification', label: t('Avisar no celular'), text: t('Manda uma notificação pelo app do Claude.'), risk: 'write' },
      { id: 'CronCreate', label: t('Agendar tarefas'), text: t('Cria tarefas que se repetem sozinhas.'), risk: 'power' },
      { id: 'CronList', label: t('Ver tarefas agendadas'), text: t('Lista o que está agendado.'), risk: 'read' },
      { id: 'CronDelete', label: t('Cancelar tarefas agendadas'), text: t('Remove um agendamento.'), risk: 'write' },
      { id: 'ScheduleWakeup', label: t('Acordar mais tarde'), text: t('O bot marca um horário para continuar o trabalho.'), risk: 'write' },
      { id: 'RemoteTrigger', label: t('Disparar agentes na nuvem'), text: t('Inicia trabalho em servidores da Anthropic.'), risk: 'power' },
    ],
  },
];

export const RISK_LABEL: Record<ToolInfo['risk'], string> = { read: t('só consulta'), write: t('altera coisas'), power: t('poder total') };

/** Ready-made automations. The ids match RECIPES in shared/build.ts. */
export const RECIPE_INFO: { id: string; icon: string; label: string; text: string; when: string }[] = [
  { id: 'guard', icon: '🛡️', label: t('Barrar comandos perigosos'), text: t('Recusa na hora comandos que apagam pastas inteiras, formatam disco, desligam o computador, forçam envio ao Git ou baixam e executam programas da internet.'), when: t('Antes de cada comando no terminal') },
  { id: 'protect', icon: '🔒', label: t('Proteger arquivos sensíveis'), text: t('Os bots não conseguem abrir nem editar os arquivos da lista abaixo, mesmo que você tenha liberado leitura e edição.'), when: t('Antes de ler ou editar um arquivo') },
  { id: 'backup', icon: '💾', label: t('Guardar cópia antes de editar'), text: t('Toda vez que um bot vai alterar um arquivo, uma cópia da versão anterior é guardada na pasta backups do KodeBots.'), when: t('Antes de editar um arquivo') },
  { id: 'log', icon: '📒', label: t('Diário de tudo o que os bots fazem'), text: t('Cada ação vira uma linha na nota do dia, em Registro, nas notas da empresa. Bom para auditar depois.'), when: t('Depois de cada ação') },
];

export const HOOK_EVENT_LABEL: Record<string, string> = {
  PreToolUse: t('Antes de o bot usar uma ferramenta'),
  PostToolUse: t('Depois de o bot usar uma ferramenta'),
  UserPromptSubmit: t('Quando uma tarefa é enviada ao bot'),
  Stop: t('Quando o bot termina de responder'),
  SubagentStop: t('Quando um ajudante termina'),
  SessionStart: t('Quando o bot começa uma conversa'),
  SessionEnd: t('Quando a conversa do bot acaba'),
  Notification: t('Quando o Claude Code emite um aviso'),
};

export const FLAGS: { id: string; label: string; text: string }[] = [
  { id: 'alwaysThinkingEnabled', label: t('Pensar antes de responder'), text: t('Raciocínio estendido. Automático deixa ligado nos modelos que suportam.') },
  { id: 'autoMemoryEnabled', label: t('Memória automática do Claude Code'), text: t('O próprio Claude Code anota o que aprende em cada pasta de bot, além da memória do KodeBots.') },
  { id: 'disableAllHooks', label: t('Desligar todas as automações'), text: t('Ignora as automações desta tela e os hooks do Claude Code deste computador durante as tarefas dos bots.') },
];

export const RULE_EXAMPLES: { rule: string; text: string }[] = [
  { rule: 'Bash(git *)', text: t('qualquer comando que comece com git') },
  { rule: 'Bash(npm run *)', text: t('scripts do npm') },
  { rule: 'Read(~/Documents/**)', text: t('tudo dentro de Documentos') },
  { rule: 'Edit(//C:/Trabalho/**)', text: t('editar dentro de uma pasta específica') },
  { rule: 'WebFetch(domain:*.gov.br)', text: t('abrir sites de um domínio') },
  { rule: 'mcp__linear__*', text: t('todas as ferramentas da conexão linear') },
  { rule: 'Read(./.env)', text: t('o arquivo .env (útil em Nunca permitir)') },
];

export const HELPER_PRESETS: (Omit<Helper, 'id'> & { icon: string })[] = [
  {
    icon: '🔍',
    name: t('Revisor'),
    description: t('Chame antes de entregar qualquer resultado, para conferir se o pedido foi atendido por completo.'),
    prompt:
      t('Você é o revisor. Recebe o pedido original e o resultado produzido. Confira ponto a ponto: o que foi pedido foi entregue? Há erro de fato, conta errada, arquivo faltando ou trecho inventado? Abra os arquivos citados para conferir, não confie na descrição. Responda com "APROVADO" ou "AJUSTAR", seguido de uma lista curta e objetiva do que precisa mudar. Não reescreva o trabalho.'),
  },
  {
    icon: '🗂️',
    name: t('Contexto'),
    description: t('Chame no início de uma tarefa para levantar o que a empresa já tem sobre o assunto.'),
    prompt:
      t('Você levanta contexto. Procure nas notas da empresa, nos projetos e nas conversas anteriores tudo o que for relevante para o pedido recebido. Devolva um resumo curto com: decisões já tomadas, arquivos úteis (com o caminho) e o que não foi encontrado. Não execute a tarefa, só traga o contexto.'),
  },
  {
    icon: '✅',
    name: t('Checador de fatos'),
    description: t('Chame quando o resultado tiver números, datas, nomes ou afirmações que precisam de fonte.'),
    prompt:
      t('Você confere fatos. Para cada afirmação verificável do texto recebido (números, datas, nomes, citações), procure uma fonte confiável e marque como CONFIRMADO (com o link), NÃO ENCONTREI ou INCORRETO (com a correção e o link). Nunca confirme algo sem ter aberto a fonte.'),
  },
  {
    icon: '🧭',
    name: t('Planejador'),
    description: t('Chame antes de tarefas grandes, para dividir o trabalho em etapas.'),
    prompt:
      t('Você planeja. Dado um pedido grande, devolva de 3 a 7 etapas numeradas, cada uma com o resultado esperado e como saber que ficou pronta. Aponte dependências entre etapas e o que precisa de decisão do dono antes de começar. Não execute nada.'),
  },
];

export interface CatalogField {
  key: string;
  label: string;
  placeholder?: string;
  secret?: boolean;
}

export interface CatalogItem {
  id: string;
  label: string;
  icon: string;
  category: string;
  blurb: string;
  type: McpRec['type'];
  /** {key} is replaced by the matching field; {botDir} by each bot's folder at run time. */
  url?: string;
  command?: string;
  auth: McpRec['auth'];
  fields?: CatalogField[];
  /** Header (remote) or environment variable (local) templates. */
  secrets?: Record<string, string>;
  help?: { text: string; url: string };
  needs?: string;
  /** The vendor's own page; empty for what ships with KodeBots. */
  docs: string;
}

const token = (label = t('Token de acesso')): CatalogField => ({ key: 'token', label, secret: true, placeholder: t('cole aqui') });
const bearer = { Authorization: 'Bearer {token}' };

/** Official endpoints and commands, checked against each vendor's documentation in December 2026. */
export const CATALOG: CatalogItem[] = [
  {
    id: 'navegador',
    label: t('Navegador'),
    icon: '🧭',
    category: t('Internet'),
    blurb: t('O bot abre um navegador próprio, clica, preenche formulários e lê páginas. Cada bot tem o seu perfil.'),
    type: 'stdio',
    command: 'npx -y @playwright/mcp@latest --caps=devtools --user-data-dir {botDir}/browser --output-dir {botDir}/evidencias',
    auth: 'none',
    needs: 'Node.js',
    docs: 'https://github.com/microsoft/playwright-mcp',
  },
  {
    id: 'plane',
    label: 'Plane',
    icon: '✈️',
    category: t('Tarefas e projetos'),
    blurb: t('Criar, ler e atualizar cards, ciclos e projetos no Plane.'),
    type: 'http',
    url: 'https://mcp.plane.so/http/api-key/mcp',
    auth: 'token',
    fields: [token(t('Token pessoal do Plane')), { key: 'slug', label: t('Endereço do workspace'), placeholder: t('ex.: minha-empresa') }],
    secrets: { Authorization: 'Bearer {token}', 'x-workspace-slug': '{slug}' },
    help: { text: t('No Plane: Configurações do perfil → Tokens de acesso pessoal.'), url: 'https://developers.plane.so/dev-tools/mcp-server' },
    docs: 'https://developers.plane.so/dev-tools/mcp-server',
  },
  {
    id: 'linear',
    label: 'Linear',
    icon: '📐',
    category: t('Tarefas e projetos'),
    blurb: t('Criar e acompanhar issues, projetos e ciclos no Linear.'),
    type: 'http',
    url: 'https://mcp.linear.app/mcp',
    auth: 'token',
    fields: [token(t('Chave de API do Linear'))],
    secrets: bearer,
    help: { text: t('No Linear: Settings → Security & access → API keys.'), url: 'https://linear.app/docs/mcp' },
    docs: 'https://linear.app/docs/mcp',
  },
  {
    id: 'atlassian',
    label: t('Jira e Confluence'),
    icon: '🔷',
    category: t('Tarefas e projetos'),
    blurb: t('Ler e criar issues do Jira e páginas do Confluence.'),
    type: 'http',
    url: 'https://mcp.atlassian.com/v2/mcp',
    auth: 'oauth',
    docs: 'https://support.atlassian.com/atlassian-rovo-mcp-server/docs/getting-started-with-the-atlassian-remote-mcp-server/',
  },
  {
    id: 'notion',
    label: 'Notion',
    icon: '📓',
    category: t('Documentos e notas'),
    blurb: t('Buscar, ler e escrever páginas e bancos de dados do Notion.'),
    type: 'http',
    url: 'https://mcp.notion.com/mcp',
    auth: 'oauth',
    docs: 'https://developers.notion.com/docs/get-started-with-mcp',
  },
  {
    id: 'pastas',
    label: t('Pasta do computador'),
    icon: '📁',
    category: t('Documentos e notas'),
    blurb: t('Dá ao bot acesso a uma pasta sua, por exemplo Documentos ou a pasta de um cliente.'),
    type: 'stdio',
    command: 'npx -y @modelcontextprotocol/server-filesystem "{pasta}"',
    auth: 'none',
    fields: [{ key: 'pasta', label: t('Caminho da pasta'), placeholder: t('ex.: C:/Users/voce/Documents') }],
    needs: 'Node.js',
    docs: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    id: 'github',
    label: 'GitHub',
    icon: '🐙',
    category: t('Código'),
    blurb: t('Repositórios, issues e pull requests do GitHub.'),
    type: 'http',
    url: 'https://api.githubcopilot.com/mcp/',
    auth: 'token',
    fields: [token(t('Token pessoal do GitHub'))],
    secrets: bearer,
    help: { text: t('No GitHub: Settings → Developer settings → Personal access tokens.'), url: 'https://github.com/settings/personal-access-tokens' },
    docs: 'https://github.com/github/github-mcp-server',
  },
  {
    id: 'sentry',
    label: 'Sentry',
    icon: '🚨',
    category: t('Código'),
    blurb: t('Consultar erros e incidentes dos seus sistemas.'),
    type: 'http',
    url: 'https://mcp.sentry.dev/mcp',
    auth: 'oauth',
    docs: 'https://mcp.sentry.dev/',
  },
  {
    id: 'context7',
    label: 'Context7',
    icon: '📚',
    category: t('Código'),
    blurb: t('Documentação atualizada de bibliotecas de programação. Não precisa de cadastro.'),
    type: 'http',
    url: 'https://mcp.context7.com/mcp',
    auth: 'none',
    docs: 'https://context7.com/docs/resources/all-clients',
  },
  {
    id: 'supabase',
    label: 'Supabase',
    icon: '⚡',
    category: t('Dados'),
    blurb: t('Consultar e administrar bancos de dados e projetos do Supabase.'),
    type: 'http',
    url: 'https://mcp.supabase.com/mcp',
    auth: 'token',
    fields: [token(t('Token de acesso do Supabase'))],
    secrets: bearer,
    help: { text: t('No painel do Supabase: Account → Access Tokens.'), url: 'https://supabase.com/dashboard/account/tokens' },
    docs: 'https://supabase.com/docs/guides/getting-started/mcp',
  },
  {
    id: 'stripe',
    label: 'Stripe',
    icon: '💳',
    category: t('Dados'),
    blurb: t('Consultar clientes, pagamentos e assinaturas do Stripe.'),
    type: 'http',
    url: 'https://mcp.stripe.com',
    auth: 'token',
    fields: [token(t('Chave de agente do Stripe'))],
    secrets: bearer,
    help: { text: t('Use uma "agent API key", com as permissões mínimas. Chaves secretas comuns deixam de funcionar em janeiro de 2027.'), url: 'https://docs.stripe.com/keys#agent-keys' },
    docs: 'https://docs.stripe.com/mcp',
  },
  {
    id: 'figma',
    label: 'Figma',
    icon: '🎨',
    category: t('Design'),
    blurb: t('Ler layouts e componentes dos seus arquivos do Figma.'),
    type: 'http',
    url: 'https://mcp.figma.com/mcp',
    auth: 'oauth',
    docs: 'https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/',
  },
  {
    id: 'vercel',
    label: 'Vercel',
    icon: '▲',
    category: t('Código'),
    blurb: t('Projetos, deploys e logs da Vercel.'),
    type: 'http',
    url: 'https://mcp.vercel.com',
    auth: 'oauth',
    docs: 'https://vercel.com/docs/agent-resources/vercel-mcp',
  },
  {
    id: 'cloudflare',
    label: 'Cloudflare',
    icon: '☁️',
    category: t('Código'),
    blurb: t('Administrar domínios, Workers e outros serviços da Cloudflare.'),
    type: 'http',
    url: 'https://mcp.cloudflare.com/mcp',
    auth: 'token',
    fields: [token(t('Token de API da Cloudflare'))],
    secrets: bearer,
    help: { text: t('No painel da Cloudflare: My Profile → API Tokens.'), url: 'https://dash.cloudflare.com/profile/api-tokens' },
    docs: 'https://developers.cloudflare.com/agents/model-context-protocol/mcp-servers-for-cloudflare/',
  },
  {
    id: 'zapier',
    label: 'Zapier',
    icon: '🧩',
    category: t('Automação'),
    blurb: t('Acesso a milhares de aplicativos pelas ações que você escolher no Zapier.'),
    type: 'http',
    url: 'https://mcp.zapier.com/api/v1/connect',
    auth: 'token',
    fields: [token(t('Token da conexão do Zapier'))],
    secrets: bearer,
    help: { text: t('Crie um servidor em mcp.zapier.com e copie o token. Ele só aparece uma vez.'), url: 'https://mcp.zapier.com' },
    docs: 'https://docs.zapier.com/mcp/overview/how-connections-work',
  },
  {
    id: 'n8n',
    label: 'n8n',
    icon: '🔁',
    category: t('Automação'),
    blurb: t('Rodar os workflows do seu n8n que estiverem liberados para MCP.'),
    type: 'http',
    url: '{url}',
    auth: 'token',
    fields: [{ key: 'url', label: t('Endereço MCP do seu n8n'), placeholder: t('https://seu-n8n/mcp-server/http') }, token(t('Chave de API do MCP'))],
    secrets: bearer,
    help: { text: t('No n8n: Settings → Instance-level MCP → Connect a client. Copie o endereço e a chave da aba "API key".'), url: 'https://docs.n8n.io/advanced-ai/accessing-n8n-mcp-server/' },
    docs: 'https://docs.n8n.io/advanced-ai/accessing-n8n-mcp-server/',
  },
  {
    id: 'firecrawl',
    label: 'Firecrawl',
    icon: '🔥',
    category: t('Internet'),
    blurb: t('Extrair o conteúdo de sites inteiros de forma organizada.'),
    type: 'http',
    url: 'https://mcp.firecrawl.dev/v2/mcp',
    auth: 'token',
    fields: [token(t('Chave de API do Firecrawl'))],
    secrets: bearer,
    help: { text: t('Crie a chave no painel do Firecrawl.'), url: 'https://www.firecrawl.dev/app/api-keys' },
    docs: 'https://docs.firecrawl.dev/mcp-server',
  },
  {
    id: 'brave',
    label: 'Brave Search',
    icon: '🦁',
    category: t('Internet'),
    blurb: t('Buscas na web pelo Brave, como alternativa à pesquisa embutida.'),
    type: 'stdio',
    command: 'npx -y @brave/brave-search-mcp-server --transport stdio',
    auth: 'token',
    fields: [token(t('Chave da Brave Search API'))],
    secrets: { BRAVE_API_KEY: '{token}' },
    help: { text: t('Crie a chave no painel da Brave Search API.'), url: 'https://api-dashboard.search.brave.com' },
    needs: 'Node.js',
    docs: 'https://github.com/brave/brave-search-mcp-server',
  },
  {
    id: 'exa',
    label: 'Exa',
    icon: '🔎',
    category: t('Internet'),
    blurb: t('Busca na web feita para IA: encontra páginas pelo assunto, não só pelas palavras. Funciona sem cadastro no plano gratuito.'),
    type: 'http',
    url: 'https://mcp.exa.ai/mcp',
    auth: 'none',
    docs: 'https://docs.exa.ai/reference/exa-mcp',
  },
  {
    id: 'estudio',
    label: t('Estúdio local'),
    icon: '🎙️',
    category: t('Voz e mídia'),
    blurb: t('Voz, transcrição, leitura de imagem e vídeo feitos neste computador, sem conta e sem pagar. Prepare o que quiser usar no painel Estúdio local, no alto desta tela.'),
    type: 'stdio',
    // A word KodeBots itself resolves to the studio that ships with it; nothing is installed from the internet to start it.
    command: 'kodebots-media --workdir "{botDir}"',
    auth: 'none',
    docs: '',
  },
  {
    id: 'elevenlabs',
    label: t('ElevenLabs (voz)'),
    icon: '🎙️',
    category: t('Voz e mídia'),
    blurb: t('Transforma texto em narração com voz natural, em português. Roda na nuvem da ElevenLabs: não precisa instalar nada neste computador.'),
    type: 'http',
    url: 'https://api.elevenlabs.io/v1/mcp',
    auth: 'oauth',
    docs: 'https://elevenlabs.io/mcp',
  },
  {
    id: 'todoist',
    label: 'Todoist',
    icon: '✅',
    category: t('Tarefas e projetos'),
    blurb: t('Criar, concluir e organizar as suas tarefas do Todoist.'),
    type: 'http',
    url: 'https://ai.todoist.net/mcp',
    auth: 'oauth',
    docs: 'https://developer.todoist.com/api/v1/todoist-mcp.md',
  },
  {
    id: 'asana',
    label: 'Asana',
    icon: '🗂️',
    category: t('Tarefas e projetos'),
    blurb: t('Ler e atualizar projetos e tarefas do Asana.'),
    type: 'http',
    url: 'https://mcp.asana.com/v2/mcp',
    auth: 'oauth',
    docs: 'https://developers.asana.com/docs/using-asanas-mcp-server',
  },
  {
    id: 'intercom',
    label: 'Intercom',
    icon: '💬',
    category: t('Atendimento e vendas'),
    blurb: t('Consultar conversas e contatos do atendimento no Intercom.'),
    type: 'http',
    url: 'https://mcp.intercom.com/mcp',
    auth: 'oauth',
    docs: 'https://developers.intercom.com/docs/guides/mcp',
  },
  {
    id: 'mercadopago',
    label: 'Mercado Pago',
    icon: '🤝',
    category: t('Atendimento e vendas'),
    blurb: t('Consultar a documentação e as integrações da sua conta do Mercado Pago.'),
    type: 'http',
    url: 'https://mcp.mercadopago.com/mcp',
    auth: 'oauth',
    docs: 'https://www.mercadopago.com.br/developers/en/docs/mcp-server/connect',
  },
  {
    id: 'startatende',
    label: 'Start Atende',
    icon: '🟢',
    category: t('Atendimento e vendas'),
    blurb: t('Consultar os dados do seu atendimento por WhatsApp e Instagram no Start Atende.'),
    type: 'http',
    url: 'https://mcp.startatende.com',
    auth: 'oauth',
    docs: 'https://startatende.com/llms.txt',
  },
  {
    id: 'linkezera',
    label: 'Linkezera',
    icon: '🔗',
    category: t('Atendimento e vendas'),
    blurb: t('Consultar e atualizar a sua página de links e a sua loja no Linkezera.'),
    type: 'http',
    url: 'https://linkezera.com/api/public/mcp',
    auth: 'token',
    fields: [token(t('Token do Linkezera'))],
    secrets: bearer,
    help: { text: t('Gere o token no painel do Linkezera. A conexão faz parte do plano Professional.'), url: 'https://linkezera.com/pricing' },
    docs: 'https://linkezera.com/llms.txt',
  },
  {
    id: 'couryo',
    label: 'Couryo',
    icon: '✉️',
    category: t('Marketing'),
    blurb: t('Enviar os e-mails da empresa (confirmações, avisos, campanhas) e ver se chegaram, pelo Couryo.'),
    type: 'http',
    url: 'https://mcp.couryo.com',
    auth: 'oauth',
    docs: 'https://couryo.com/docs/mcp',
  },
  {
    id: 'viralrecast',
    label: 'ViralRecast',
    icon: '📈',
    category: t('Marketing'),
    blurb: t('Pesquisar o que está em alta nas redes sociais, ler posts e anúncios com a transcrição e acompanhar concorrentes.'),
    type: 'http',
    url: 'https://viralrecast.com/mcp',
    auth: 'oauth',
    docs: 'https://viralrecast.com/docs',
  },
  {
    id: 'renderster',
    label: 'Renderster',
    icon: '🎬',
    category: t('Voz e mídia'),
    blurb: t('Transformar um vídeo longo em cortes verticais com legenda, prontos para postar.'),
    type: 'http',
    url: 'https://mcp.renderster.com/claude',
    auth: 'oauth',
    docs: 'https://renderster.com/for/claude',
  },
  {
    id: 'paypal',
    label: 'PayPal',
    icon: '💳',
    category: t('Atendimento e vendas'),
    blurb: t('Criar faturas, consultar pedidos e pagamentos da sua conta PayPal.'),
    type: 'stdio',
    command: 'npx -y @paypal/mcp --tools=all',
    auth: 'token',
    fields: [token(t('Access token do PayPal'))],
    secrets: { PAYPAL_ACCESS_TOKEN: '{token}', PAYPAL_ENVIRONMENT: 'PRODUCTION' },
    help: { text: t('Gere o access token no painel de desenvolvedor do PayPal.'), url: 'https://developer.paypal.com/tools/mcp-server/' },
    needs: 'Node.js',
    docs: 'https://developer.paypal.com/tools/mcp-server/',
  },
  {
    id: 'memoria',
    label: t('Memória'),
    icon: '🧠',
    category: t('Documentos e notas'),
    blurb: t('Um caderno de fatos e relações que o bot consulta e atualiza entre tarefas.'),
    type: 'stdio',
    command: 'npx -y @modelcontextprotocol/server-memory',
    auth: 'none',
    needs: 'Node.js',
    docs: 'https://github.com/modelcontextprotocol/servers',
  },
];

export const AUTH_LABEL: Record<McpRec['auth'], string> = {
  none: t('sem cadastro'),
  token: t('precisa de um token'),
  oauth: t('login pelo navegador'),
};
