import { api } from './api';
import { h } from './dom';
import { getLocale, LOCALES, storeLocale, t, type Locale } from './i18n';

interface Step {
  /** Screen to open before the step shows. */
  view?: string;
  /** Element the step points at. None: the card sits in the middle. */
  target?: string;
  /** Where the card goes: beside the target, over it, or docked in its corner. */
  place?: 'top' | 'bottom' | 'left' | 'inside' | 'corner';
  title: string;
  text: string;
  tip?: string;
  kind?: 'welcome' | 'end';
}

const DONE_KEY = 'kodebots.tour.done';
const RESUME_KEY = 'kodebots.tour.resume';

// Built on demand: the language may change between two runs of the guide.
const steps = (): Step[] => [
  {
    kind: 'welcome',
    title: t('Bem-vindo ao KodeBots'),
    text: t('Aqui você tem uma equipe de bots que trabalha no seu computador, usando o Claude Code que você já tem instalado. Em dois minutos eu mostro cada tela e o melhor jeito de usar.'),
  },
  {
    view: 'office',
    target: '#stage',
    place: 'inside',
    title: t('O escritório'),
    text: t('Cada personagem é um bot: um funcionário com uma função. Quando eles trabalham, você vê quem está fazendo o quê. A coroa marca o coordenador, que recebe o pedido e reparte entre os outros.'),
    tip: t('Clique em um bot para ver o que ele sabe fazer e falar só com ele.'),
  },
  {
    view: 'office',
    target: '#ask',
    place: 'top',
    title: t('Peça como pediria a uma pessoa'),
    text: t('Escolha o bot, escreva o que precisa e clique em Delegar. Digite @ para usar uma conexão (e-mail, planilha, site) e / para usar uma habilidade pronta.'),
    tip: t('Um bom pedido diz o resultado que você quer, para quem é e em que formato. Exemplo: "Escreva 3 posts para o Instagram da padaria, em tom simpático, com hashtags".'),
  },
  {
    view: 'office',
    target: '.modes-chip',
    place: 'top',
    title: t('Não sabe por onde começar?'),
    text: t('Escolha um objetivo: um vídeo, uma campanha, um app, uma proposta. Você responde poucas perguntas e os bots seguem um plano em etapas.'),
    tip: t('É o caminho mais fácil para um trabalho com várias partes.'),
  },
  {
    view: 'office',
    target: '#side',
    place: 'left',
    title: t('Atividade e aprovações'),
    text: t('Aqui aparece, em linguagem simples, o que cada bot está fazendo. Quando um bot precisa de permissão ou da sua ajuda, o pedido aparece aqui e ele espera.'),
    tip: t('As proteções bloqueiam os comandos perigosos mais conhecidos. Mesmo assim, confira o que for importante.'),
  },
  {
    view: 'office',
    target: '.top-right',
    place: 'bottom',
    title: t('Avisos, Claude Code e limite do dia'),
    text: t('O sino guarda os avisos. O indicador mostra se o Claude Code está pronto. A barra mostra quanto do limite de hoje já foi usado.'),
    tip: t('Tarefas pequenas vão sozinhas para o modelo mais barato. Clique na barra para ver os gastos.'),
  },
  {
    view: 'projects',
    target: '#page',
    place: 'corner',
    title: t('Projetos'),
    text: t('Um projeto junta a proposta, as tarefas e os arquivos de um mesmo trabalho. No quadro, cada tarefa vai para um bot e volta para você conferir.'),
    tip: t('Use "Fazer em ordem" para os bots seguirem as etapas sozinhos. Um conferente automático compara cada entrega com o pedido, e você pode deixar que ele aprove o que estiver certo.'),
  },
  {
    view: 'notes',
    target: '#page',
    place: 'corner',
    title: t('Caderno'),
    text: t('As notas da empresa: preços, regras, decisões, clientes. Os bots leem antes de trabalhar e anotam o que fizeram. Se um bot muda uma nota aberta, ela se atualiza na sua frente.'),
    tip: t('Escreva aqui, uma vez, o que você vive repetindo. Use [[Nome da nota]] para ligar uma nota a outra.'),
  },
  {
    view: 'history',
    target: '#page',
    place: 'corner',
    title: t('Histórico'),
    text: t('Todas as conversas ficam guardadas. Abra uma para reler, copiar o resultado ou continuar de onde parou.'),
    tip: t('Continuar uma conversa gasta menos do que explicar tudo de novo.'),
  },
  {
    view: 'bots',
    target: '#page',
    place: 'corner',
    title: t('Bots'),
    text: t('Monte e ajuste a sua equipe. Cada bot tem função, jeito de falar, regras, memória própria e as conexões que pode usar. Descreva o bot em uma frase e o Claude Code propõe o resto.'),
    tip: t('Um bot com uma função bem definida erra menos do que um bot que faz de tudo.'),
  },
  {
    view: 'mcps',
    target: '#page',
    place: 'corner',
    title: t('Conexões'),
    text: t('Ligue os bots aos programas que você usa: e-mail, agenda, planilhas, loja, redes sociais. Você conecta uma vez e escolhe quais bots podem usar.'),
    tip: t('Conecte só o que o trabalho precisa. Cada conexão é um acesso a mais para cuidar.'),
  },
  {
    view: 'usage',
    target: '#page',
    place: 'corner',
    title: t('Uso'),
    text: t('Quanto foi gasto hoje e no mês, por bot e por modelo, em percentual do limite e em dinheiro.'),
    tip: t('Defina um teto por tarefa para nenhuma delas gastar demais sem você ver.'),
  },
  {
    view: 'settings',
    target: '#page',
    place: 'corner',
    title: t('Ajustes'),
    text: t('Quanto os bots podem fazer sem perguntar, as automações de segurança, o modelo, o idioma e o que está instalado neste computador.'),
    tip: t('Comece em um modo que pergunta antes de agir. Dê mais autonomia quando confiar no resultado.'),
  },
  {
    kind: 'end',
    view: 'office',
    title: t('Pronto!'),
    text: t('Você pode rever este guia quando quiser, no botão Guia do menu.'),
  },
];

export interface TourHost {
  go(view: string): void;
  /** Opens the gallery of guided goals when the owner finishes the guide. */
  openModes(): void;
}

let open = false;

/** Shows the guided tour. `from` lets it resume after the page reloads in another language. */
export function startTour(host: TourHost, from = 0) {
  if (open) return;
  open = true;
  const list = steps();
  let index = Math.min(Math.max(0, from), list.length - 1);
  const hole = h('div.tour-hole');
  const card = h('div.tour-card', { role: 'dialog', 'aria-live': 'polite' });
  const root = h('div.tour', hole, card);
  document.body.append(root);

  const finish = () => {
    open = false;
    localStorage.setItem(DONE_KEY, '1');
    root.remove();
    window.removeEventListener('resize', layout);
    window.removeEventListener('keydown', onKey, true);
  };

  const pickLanguage = async (locale: Locale) => {
    if (locale === getLocale()) return;
    storeLocale(locale);
    sessionStorage.setItem(RESUME_KEY, '1');
    // The choice also goes to the server, which writes the messages it sends and tells the bots what language to answer in.
    await api.saveSettings({ locale }).catch(() => undefined);
    location.reload();
  };

  function layout() {
    const step = list[index];
    const el = step.target ? document.querySelector<HTMLElement>(step.target) : null;
    const rect = el && el.offsetParent !== null ? el.getBoundingClientRect() : null;
    root.classList.toggle('centered', !rect);
    if (!rect) {
      hole.style.cssText = 'left:50%;top:50%;width:0;height:0';
      card.style.cssText = 'left:50%;top:50%;transform:translate(-50%,-50%)';
      return;
    }
    const pad = step.place === 'corner' || step.place === 'inside' ? 0 : 6;
    hole.style.cssText = `left:${rect.left - pad}px;top:${rect.top - pad}px;width:${rect.width + pad * 2}px;height:${rect.height + pad * 2}px`;
    card.style.cssText = 'left:0;top:0';
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    const gap = 14;
    let left = rect.left + rect.width / 2 - cw / 2;
    let top = rect.bottom + gap;
    if (step.place === 'top') top = rect.top - ch - gap;
    if (step.place === 'left') {
      left = rect.left - cw - gap;
      top = rect.top + 40;
    }
    if (step.place === 'inside') top = rect.top + rect.height / 2 - ch / 2;
    if (step.place === 'corner') {
      left = rect.right - cw - 24;
      top = rect.bottom - ch - 24;
    }
    left = Math.min(Math.max(12, left), window.innerWidth - cw - 12);
    top = Math.min(Math.max(12, top), window.innerHeight - ch - 12);
    card.style.cssText = `left:${left}px;top:${top}px`;
  }

  function show() {
    const step = list[index];
    if (step.view) host.go(step.view);
    const last = index === list.length - 1;
    card.replaceChildren(
      h('div.tour-count', step.kind === 'welcome' ? '👋' : t('Passo {n} de {total}', { n: index, total: list.length - 1 })),
      h('h3', step.title),
      h('p', step.text),
      ...(step.tip ? [h('p.tour-tip', h('strong', `💡 ${t('Dica')}: `), step.tip)] : []),
      ...(step.kind === 'welcome'
        ? [
            h(
              'div.tour-langs',
              ...LOCALES.map((l) => h('button', { type: 'button', className: l.id === getLocale() ? 'on' : '', onclick: () => void pickLanguage(l.id) }, `${l.flag} ${l.label}`)),
            ),
          ]
        : []),
      h(
        'div.tour-actions',
        last ? null : h('button.tour-skip', { type: 'button', onclick: finish }, t('Pular o guia')),
        index > 0 ? h('button', { type: 'button', onclick: () => move(-1) }, t('← Voltar')) : null,
        last
          ? h(
              'button.primary',
              {
                type: 'button',
                onclick: () => {
                  finish();
                  host.openModes();
                },
              },
              t('✨ Começar por um objetivo'),
            )
          : h('button.primary', { type: 'button', onclick: () => move(1) }, step.kind === 'welcome' ? t('Começar o guia →') : t('Próximo →')),
        last ? h('button', { type: 'button', onclick: finish }, t('Fechar')) : null,
      ),
    );
    // The screen needs a moment to draw before the target can be measured.
    layout();
    setTimeout(layout, 180);
    setTimeout(layout, 600);
    card.querySelector<HTMLButtonElement>('button.primary')?.focus();
  }

  function move(by: number) {
    index = Math.min(Math.max(0, index + by), list.length - 1);
    show();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') finish();
    else if (e.key === 'ArrowRight' && index < list.length - 1) move(1);
    else if (e.key === 'ArrowLeft' && index > 0) move(-1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  window.addEventListener('resize', layout);
  window.addEventListener('keydown', onKey, true);
  show();
}

/** First visit, or a reload asked by the guide itself to change the language. */
export function maybeStartTour(host: TourHost) {
  if (sessionStorage.getItem(RESUME_KEY)) {
    sessionStorage.removeItem(RESUME_KEY);
    return startTour(host, 1);
  }
  if (!localStorage.getItem(DONE_KEY)) startTour(host);
}
