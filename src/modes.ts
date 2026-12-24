import { api } from './api';
import { h, toast } from './dom';
import { t } from './i18n';
import { errorText, field, type Ctx } from './pages';

interface ModeField {
  key: string;
  label: string;
  placeholder?: string;
  options?: string[];
  long?: boolean;
  optional?: boolean;
}

interface ModeStep {
  /** Kind of bot that suits the step; mapped to a real bot of this company. */
  who: 'pesquisa' | 'texto' | 'codigo';
  title: string;
  /** {key} is replaced by what the owner typed. */
  detail: string;
  /** File the step must leave in the project folder, when it delivers exactly one. */
  file?: string;
}

export interface Mode {
  id: string;
  icon: string;
  title: string;
  text: string;
  delivers: string;
  fields: ModeField[];
  steps: ModeStep[];
  /** Shown before starting when the mode has a limit the owner should know. */
  note?: string;
}

const RULES = t(
  'Antes de começar, leia os arquivos já entregues na pasta do projeto e aproveite o que as etapas anteriores produziram. Se faltar uma informação essencial, diga o que falta em vez de inventar. Escreva em português simples, para quem não é técnico.',
);

/** Guided starts: the owner answers a few questions and gets an ordered plan instead of a blank box. */
export const MODES: Mode[] = [
  {
    id: 'video',
    icon: '🎬',
    title: t('Vídeo curto para as redes'),
    text: t('Reels, TikTok ou Shorts: do gancho à legenda, pronto para gravar.'),
    delivers: t('pesquisa de ganchos, roteiro cena a cena, legenda e lista de gravação'),
    note: t('Os bots entregam o roteiro e tudo o que você precisa para gravar ou montar. Gerar o arquivo de vídeo depende de uma ferramenta de vídeo conectada.'),
    fields: [
      { key: 'assunto', label: t('Sobre o que é o vídeo?'), placeholder: t('ex.: o bolo de cenoura da minha confeitaria'), long: true },
      { key: 'rede', label: t('Onde vai publicar?'), options: ['Instagram Reels', 'TikTok', 'YouTube Shorts'] },
      { key: 'duracao', label: t('Duração'), options: [t('até 15 segundos'), t('até 30 segundos'), t('até 60 segundos')] },
      { key: 'tom', label: t('Jeito de falar'), options: [t('Simpático e direto'), t('Divertido'), t('Profissional'), t('Emocionante')] },
    ],
    steps: [
      { who: 'pesquisa', title: t('Pesquisar ganchos e o que o público quer ver'), detail: t('Assunto do vídeo: {assunto}. Rede: {rede}. Pesquise o que costuma prender a atenção nesse tipo de vídeo e quais dúvidas ou desejos o público tem sobre o assunto. Entregue 5 ganchos para os 3 primeiros segundos e 3 ideias de formato, cada uma com o motivo. Salve em 01-pesquisa.md na pasta do projeto.'), file: '01-pesquisa.md' },
      { who: 'texto', title: t('Escrever o roteiro cena a cena'), detail: t('Escreva o roteiro de um vídeo de {duracao} para {rede} sobre: {assunto}. Tom: {tom}. Use o melhor gancho da pesquisa. Para cada cena diga: tempo, o que aparece, o que é falado e o texto na tela. Termine com uma chamada para ação clara. Salve em 02-roteiro.md.'), file: '02-roteiro.md' },
      { who: 'texto', title: t('Legenda, hashtags e ganchos alternativos'), detail: t('Com base no roteiro, escreva a legenda da publicação para {rede}, de 5 a 8 hashtags e mais 2 versões do gancho inicial para testar. Salve em 03-legenda.md.'), file: '03-legenda.md' },
      { who: 'texto', title: t('Lista do que gravar e como montar'), detail: t('Faça a lista prática de produção: o que filmar em cada cena, enquadramento, o que preparar antes, sugestão de trilha sem direitos autorais e ordem de montagem. Salve em 04-producao.md.'), file: '04-producao.md' },
    ],
  },
  {
    id: 'campanha',
    icon: '📣',
    title: t('Campanha de divulgação'),
    text: t('Uma oferta, um público e as peças prontas para cada canal.'),
    delivers: t('dores do público, mensagem central, peças por canal e calendário'),
    fields: [
      { key: 'oferta', label: t('O que você quer divulgar?'), placeholder: t('ex.: 20% de desconto em encomendas de Natal'), long: true },
      { key: 'publico', label: t('Para quem?'), placeholder: t('ex.: mães do bairro, empresas pequenas da região') },
      { key: 'canais', label: t('Onde vai divulgar?'), placeholder: t('ex.: Instagram, WhatsApp e e-mail') },
      { key: 'periodo', label: t('Quando e com quanto?'), placeholder: t('ex.: 10 dias, sem verba de anúncio'), optional: true },
    ],
    steps: [
      { who: 'pesquisa', title: t('Levantar dores do público e o que os concorrentes fazem'), detail: t('Oferta: {oferta}. Público: {publico}. Pesquise as principais dores, objeções e desejos desse público em relação a esse tipo de oferta e como 3 concorrentes divulgam algo parecido. Cite as fontes. Salve em 01-pesquisa.md.'), file: '01-pesquisa.md' },
      { who: 'texto', title: t('Definir a mensagem central e três ângulos'), detail: t('Com a pesquisa, escreva a mensagem central da campanha em uma frase e três ângulos diferentes para comunicá-la (por exemplo: economia, praticidade, exclusividade), cada um com a dor que resolve. Salve em 02-mensagem.md.'), file: '02-mensagem.md' },
      { who: 'texto', title: t('Escrever as peças de cada canal'), detail: t('Canais: {canais}. Para cada canal, escreva as peças prontas para publicar (texto completo, sugestão de imagem e chamada para ação), usando os ângulos definidos. Salve em 03-pecas.md.'), file: '03-pecas.md' },
      { who: 'texto', title: t('Montar o calendário e como medir'), detail: t('Período e verba: {periodo}. Monte um calendário dia a dia com o que publicar em cada canal e diga, em linguagem simples, quais 3 números acompanhar para saber se a campanha funcionou. Salve em 04-calendario.md.'), file: '04-calendario.md' },
    ],
  },
  {
    id: 'app',
    icon: '🧩',
    title: t('Criar um app ou sistema'),
    text: t('Da ideia a um protótipo que funciona, com as decisões anotadas.'),
    delivers: t('crítica da ideia, especificação, protótipo funcionando e evidências do teste'),
    note: t('Use o modo de autonomia "Aceitar edições" ou superior para o bot de código conseguir criar os arquivos. Publicar na internet fica para depois, com um passo a passo.'),
    fields: [
      { key: 'ideia', label: t('Qual é a ideia?'), placeholder: t('ex.: um sistema simples para controlar as encomendas da confeitaria'), long: true },
      { key: 'quem', label: t('Quem vai usar?'), placeholder: t('ex.: eu e duas atendentes') },
      { key: 'essencial', label: t('As 3 coisas que ele precisa fazer'), placeholder: t('ex.: cadastrar encomenda, ver as do dia, marcar como entregue'), long: true },
    ],
    steps: [
      { who: 'pesquisa', title: t('Tentar derrubar a ideia antes de construir'), detail: t('Ideia: {ideia}. Usuários: {quem}. Seja crítico: liste os riscos, o que já existe pronto que resolveria, o que pode dar errado e qual seria a menor versão que já ajuda. Termine com uma recomendação: construir, simplificar ou não construir. Salve em 01-critica.md.'), file: '01-critica.md' },
      { who: 'texto', title: t('Escrever a especificação e o registro de decisões'), detail: t('O essencial: {essencial}. Escreva a especificação da menor versão útil: telas, o que cada uma mostra, os dados guardados e, com destaque, o que fica de fora. Crie também decisoes.md com cada decisão tomada e o porquê, para ninguém refazer depois. Salve em 02-especificacao.md.'), file: '02-especificacao.md' },
      { who: 'codigo', title: t('Construir o protótipo que funciona'), detail: t('Construa o protótipo seguindo 02-especificacao.md, dentro da pasta do projeto, com a tecnologia mais simples que resolve (prefira uma página web que roda neste computador). Reaproveite dependências já instaladas. Deixe um LEIAME.md dizendo como abrir.') },
      { who: 'codigo', title: t('Testar e mostrar as evidências'), detail: t('Abra o protótipo, percorra as 3 funções essenciais ({essencial}) e registre o que funcionou e o que falhou, com capturas de tela na pasta evidencias/ se você tiver o navegador conectado. Corrija o que falhar. Termine com um passo a passo simples de como publicar. Salve em 04-teste.md.'), file: '04-teste.md' },
    ],
  },
  {
    id: 'semana',
    icon: '🛍️',
    title: t('A semana do meu negócio'),
    text: t('Posts, respostas prontas e a promoção da semana de uma vez.'),
    delivers: t('5 posts, respostas para dúvidas comuns e o material da promoção'),
    fields: [
      { key: 'negocio', label: t('Qual é o seu negócio?'), placeholder: t('ex.: barbearia no centro, atende com hora marcada') },
      { key: 'novidade', label: t('O que há de novo nesta semana?'), placeholder: t('ex.: corte + barba por R$ 60 até sábado'), long: true },
    ],
    steps: [
      { who: 'texto', title: t('Escrever os 5 posts da semana'), detail: t('Negócio: {negocio}. Novidade: {novidade}. Escreva 5 posts para as redes, um por dia útil, variando o formato (dica, bastidor, prova de cliente, oferta, pergunta). Cada um com texto, sugestão de imagem e hashtags. Salve em 01-posts.md.'), file: '01-posts.md' },
      { who: 'texto', title: t('Preparar respostas para as dúvidas mais comuns'), detail: t('Escreva respostas curtas e educadas, prontas para copiar no WhatsApp, para as 8 dúvidas que clientes de um negócio como este mais fazem (preço, horário, como agendar, formas de pagamento e as demais que fizerem sentido). Salve em 02-respostas.md.'), file: '02-respostas.md' },
      { who: 'texto', title: t('Montar o material da promoção'), detail: t('Para a novidade da semana, escreva: a frase de chamada, o texto do cartaz ou story, as regras em linguagem clara e a mensagem para enviar aos clientes antigos. Salve em 03-promocao.md.'), file: '03-promocao.md' },
    ],
  },
  {
    id: 'pesquisa',
    icon: '🔎',
    title: t('Entender dores e concorrentes'),
    text: t('O que as pessoas reclamam, o que já existe e onde está a oportunidade.'),
    delivers: t('reclamações reais com fontes, comparação de concorrentes e oportunidades'),
    fields: [
      { key: 'tema', label: t('Qual mercado ou assunto?'), placeholder: t('ex.: aulas de inglês online para adultos'), long: true },
      { key: 'regiao', label: t('Onde?'), placeholder: t('ex.: Brasil, ou a minha cidade'), optional: true },
    ],
    steps: [
      { who: 'pesquisa', title: t('Levantar dores e reclamações reais'), detail: t('Tema: {tema}. Região: {regiao}. Pesquise em fóruns, redes sociais e avaliações o que as pessoas reclamam e desejam. Agrupe em até 7 dores, cada uma com exemplos de frases reais e o link da fonte. Não invente citações. Salve em 01-dores.md.'), file: '01-dores.md' },
      { who: 'pesquisa', title: t('Comparar concorrentes e preços'), detail: t('Liste os principais concorrentes em {tema}, com o que oferecem, preço, pontos fortes e fracos, em uma tabela, com os links. Salve em 02-concorrentes.md.'), file: '02-concorrentes.md' },
      { who: 'texto', title: t('Resumir as oportunidades'), detail: t('Cruze as dores com os concorrentes e aponte de 3 a 5 oportunidades concretas: qual dor ninguém resolve bem, para quem e como começar pequeno. Salve em 03-oportunidades.md.'), file: '03-oportunidades.md' },
    ],
  },
  {
    id: 'proposta',
    icon: '📄',
    title: t('Proposta para um cliente'),
    text: t('Uma proposta clara, com preço e prazo, e o e-mail para enviar.'),
    delivers: t('resumo do cliente, proposta pronta e e-mail de envio'),
    fields: [
      { key: 'cliente', label: t('Quem é o cliente?'), placeholder: t('ex.: Padaria Trigo de Vó, quer vender por encomenda') },
      { key: 'servico', label: t('O que você vai oferecer?'), placeholder: t('ex.: gestão do Instagram por 3 meses'), long: true },
      { key: 'valor', label: t('Preço e prazo'), placeholder: t('ex.: R$ 900 por mês, início em janeiro'), optional: true },
    ],
    steps: [
      { who: 'pesquisa', title: t('Entender o cliente'), detail: t('Cliente: {cliente}. Levante o que for público sobre ele (site, redes, avaliações) e resuma: o que vende, como se comunica e 3 problemas que o serviço proposto resolveria. Salve em 01-cliente.md.'), file: '01-cliente.md' },
      { who: 'texto', title: t('Escrever a proposta'), detail: t('Serviço: {servico}. Preço e prazo: {valor}. Escreva a proposta comercial: o problema do cliente nas palavras dele, o que será feito, o que não está incluído, etapas, preço, prazo e próximos passos. Salve em 02-proposta.md.'), file: '02-proposta.md' },
      { who: 'texto', title: t('Escrever o e-mail de envio'), detail: t('Escreva um e-mail curto para enviar a proposta, com assunto, e uma mensagem de acompanhamento para mandar se o cliente não responder em 3 dias. Salve em 03-email.md.'), file: '03-email.md' },
    ],
  },
  {
    id: 'decidir',
    icon: '⚖️',
    title: t('Decidir algo difícil'),
    text: t('Os fatos, o melhor argumento contra cada opção e uma recomendação.'),
    delivers: t('fatos e números, o contraditório de cada opção e uma recomendação'),
    fields: [
      { key: 'decisao', label: t('Qual é a decisão?'), placeholder: t('ex.: contratar um funcionário ou continuar sozinho'), long: true },
      { key: 'opcoes', label: t('Quais são as opções?'), placeholder: t('ex.: contratar agora, terceirizar, esperar 6 meses'), optional: true },
    ],
    steps: [
      { who: 'pesquisa', title: t('Levantar fatos e números'), detail: t('Decisão: {decisao}. Opções: {opcoes}. Levante os fatos e números que importam para decidir (custos, prazos, riscos, exemplos), separando o que é fato do que é estimativa, com as fontes. Salve em 01-fatos.md.'), file: '01-fatos.md' },
      { who: 'texto', title: t('Fazer o papel de advogado do diabo'), detail: t('Para cada opção, escreva o argumento mais forte CONTRA ela e o que precisaria ser verdade para ela ser a escolha certa. Seja duro e específico. Salve em 02-contraditorio.md.'), file: '02-contraditorio.md' },
      { who: 'texto', title: t('Recomendar e dizer o que mudaria a recomendação'), detail: t('Com os fatos e o contraditório, recomende uma opção em uma frase, explique em até 5 pontos e diga quais 2 ou 3 fatos novos fariam você mudar de ideia. Salve em 03-recomendacao.md.'), file: '03-recomendacao.md' },
    ],
  },
  {
    id: 'organizar',
    icon: '🗂️',
    title: t('Organizar a minha bagunça'),
    text: t('Um inventário do que existe e uma proposta de organização, sem mexer em nada.'),
    delivers: t('inventário do que existe e um plano de organização para você aprovar'),
    note: t('Os bots só leem: nada é movido nem apagado. Para olharem uma pasta sua, conecte "Pasta do computador" em Conexões e marque no bot.'),
    fields: [{ key: 'onde', label: t('O que está bagunçado?'), placeholder: t('ex.: a pasta C:/Users/eu/Documents/Clientes, ou as notas do caderno'), long: true }],
    steps: [
      { who: 'pesquisa', title: t('Fazer o inventário do que existe'), detail: t('Alvo: {onde}. Apenas leia: não mova, não renomeie e não apague nada. Liste o que existe, agrupando por assunto, e aponte duplicados, arquivos sem nome claro e o que parece desatualizado. Se você não tiver acesso ao local, diga exatamente qual conexão falta. Salve em 01-inventario.md.'), file: '01-inventario.md' },
      { who: 'texto', title: t('Propor a organização'), detail: t('Com o inventário, proponha uma estrutura simples de pastas e nomes, um passo a passo para chegar lá e um índice em formato de nota para o caderno da empresa. Não execute nada: é uma proposta para o dono aprovar. Salve em 02-plano.md.'), file: '02-plano.md' },
    ],
  },
];

/** Picks a real bot of this company for a kind of work, falling back to the coordinator. */
function botFor(ctx: Ctx, who: ModeStep['who']) {
  const bots = ctx.state.bots;
  const boss = ctx.state.settings.orchestrator;
  const workers = bots.filter((b) => b.id !== boss);
  // Roles are free text and may be written in Portuguese, English or Spanish.
  const test = {
    pesquisa: /pesquis|research|investig|anal/i,
    texto: /reda|escrit|escrib|writ|\btext|conte|market|mercadotec|copy/i,
    codigo: /c[oó]dig|codific|\bcod(?:e|er|ing)|program|dev|desenvolv|desarroll|engenh|engineer|ingenier|software|t[eé]cn|tech/i,
  }[who];
  return (workers.find((b) => test.test(b.role)) ?? workers.find((b) => test.test(b.name)) ?? workers[0] ?? bots[0])?.id ?? '';
}

export const AUTORUN_KEY = 'kodebots.autorun';

// Project names show on cards: cut at a word, never in the middle of one.
function shortName(text: string, max = 58): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:.-]+$/, '')}…`;
}

export function openModes(ctx: Ctx, startId?: string) {
  const dialog = h('dialog.sheet.modes');
  const close = () => (dialog.close(), dialog.remove());
  const body = h('div.sheet-body');
  dialog.append(body);

  const gallery = () =>
    body.replaceChildren(
      h('div.sheet-head', h('span.cat-icon', '✨'), h('div', h('h2', t('O que você quer fazer?')), h('p.muted', t('Escolha um objetivo, responda poucas perguntas e os bots seguem um plano em etapas. Você confere cada entrega.')))),
      h(
        'div.mode-cards',
        ...MODES.map((m) => h('button.goal-card', { type: 'button', onclick: () => form(m) }, h('span.goal-icon', m.icon), h('strong', m.title), h('span.muted', m.text), h('span.goal-steps', t('{n} etapas', { n: m.steps.length })))),
      ),
      h('div.row.end', h('button', { type: 'button', onclick: close }, t('Fechar'))),
    );

  const form = (m: Mode) => {
    const inputs = new Map<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>();
    for (const f of m.fields) {
      const el = f.options
        ? h('select', ...f.options.map((o) => h('option', { value: o }, o)))
        : f.long
          ? h('textarea', { rows: 2, placeholder: f.placeholder ?? '' })
          : h('input', { placeholder: f.placeholder ?? '' });
      inputs.set(f.key, el);
    }
    const value = (key: string) => inputs.get(key)?.value.trim() ?? '';
    const fill = (text: string) => text.replace(/\{(\w+)\}/g, (_all, key: string) => value(key) || t('não informado'));
    const error = h('p.field-error', { hidden: true });
    const approve = h('input', { type: 'checkbox', checked: !!ctx.state.settings.autoApprove });

    const create = async (startNow: boolean) => {
      const missing = m.fields.find((f) => !f.optional && !value(f.key));
      if (missing) {
        error.hidden = false;
        error.textContent = t('Falta responder: {label}', { label: missing.label });
        return inputs.get(missing.key)?.focus();
      }
      const main = value(m.fields[0].key);
      const name = shortName(`${m.title}: ${main.split(/[,;.\n]/)[0].trim()}`);
      const answers = m.fields.map((f) => `- **${f.label}** ${value(f.key) || t('não informado')}`).join('\n');
      const rules = [
        t('Cada etapa lê o que as anteriores entregaram na pasta do projeto.'),
        t('Nada de inventar dado: o que não for encontrado é dito com clareza.'),
        t('O dono confere cada entrega no quadro de tarefas.'),
      ];
      const proposal = [
        `# ${m.title}`,
        `## ${t('O que o dono pediu')}\n${answers}`,
        `## ${t('O que será entregue')}\n${m.delivers}.`,
        `## ${t('Etapas, nesta ordem')}\n${m.steps.map((s, i) => `${i + 1}. ${s.title}`).join('\n')}`,
        `## ${t('Regras')}\n${rules.map((r) => `- ${r}`).join('\n')}\n`,
      ].join('\n\n');
      try {
        if (approve.checked !== !!ctx.state.settings.autoApprove) await api.saveSettings({ autoApprove: approve.checked });
        const project = await api.createProject({ name, summary: `${m.icon} ${m.text}`, proposal });
        await api.saveTasks(project.id, { tasks: m.steps.map((s) => ({ title: s.title, detail: `${fill(s.detail)}\n\n${RULES}`, bot: botFor(ctx, s.who), file: s.file })) });
        await ctx.reload();
        if (startNow) sessionStorage.setItem(AUTORUN_KEY, project.id);
        close();
        ctx.go('project', project.id);
        toast(startNow ? t('Plano montado. Os bots começaram pela primeira etapa.') : t('Plano montado. Clique em "Fazer em ordem" quando quiser começar.'));
      } catch (e) {
        error.hidden = false;
        error.textContent = errorText(e);
      }
    };

    body.replaceChildren(
      h('div.sheet-head', h('span.cat-icon', m.icon), h('div', h('h2', m.title), h('p.muted', t('Você recebe: {delivers}.', { delivers: m.delivers })))),
      ...m.fields.map((f) => field(f.optional ? t('{label} (se souber)', { label: f.label }) : f.label, inputs.get(f.key)!)),
      h(
        'div.mode-plan',
        h('strong', t('O plano')),
        h('ol', ...m.steps.map((s) => h('li', s.title, h('span.muted', ` · ${ctx.state.bots.find((b) => b.id === botFor(ctx, s.who))?.name ?? t('um bot')}`)))),
        h('p.muted', t('As etapas rodam uma depois da outra e cada uma aproveita a anterior. Se uma travar, o trabalho para e espera você. O conferente marca o que merece a sua atenção.')),
      ),
      h('label.check-line', approve, h('span', h('strong', t('Aprovar sozinho o que o conferente aprovar.')), ' ', t('Você só olha o que ele marcar com observação e o que travar.'))),
      ...(m.note ? [h('p.tip', m.note)] : []),
      error,
      h(
        'div.row.end',
        h('button', { type: 'button', onclick: gallery }, t('← Voltar')),
        h('button', { type: 'button', onclick: () => void create(false) }, t('Só montar o plano')),
        h('button.primary', { type: 'button', onclick: () => void create(true) }, t('▶ Montar e começar')),
      ),
    );
    (inputs.get(m.fields[0].key) as HTMLElement).focus();
  };

  const first = MODES.find((m) => m.id === startId);
  document.body.append(dialog);
  dialog.showModal();
  if (first) form(first);
  else gallery();
}
