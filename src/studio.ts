import { api, type StudioAbility, type StudioEvent, type StudioStatus, type StudioTarget } from './api';
import { h, toast } from './dom';
import { getLocale, t } from './i18n';
import { errorText } from './pages';

/** The name the studio has as a connection; also what the owner types after @ in a task. */
export const STUDIO_ID = 'estudio';

interface Row {
  key: string;
  icon: string;
  name: string;
  does: string;
}

// A function, not a constant: the texts follow the language chosen in Settings.
const rows = (): Row[] => [
  { key: 'speak', icon: '🗣️', name: t('Voz'), does: t('Lê um texto em voz alta e guarda o áudio.') },
  { key: 'transcribe', icon: '📝', name: t('Transcrição'), does: t('Transforma áudio e vídeo em texto.') },
  { key: 'describe_image', icon: '🖼️', name: t('Imagem'), does: t('Olha uma imagem e descreve o que vê.') },
  { key: 'make_video', icon: '🎬', name: t('Vídeo'), does: t('Junta imagens e narração em um vídeo.') },
];

const PROGRAMS: Record<string, { label: string; url: string }> = {
  uv: { label: 'uv', url: 'https://docs.astral.sh/uv/getting-started/installation/' },
  ffmpeg: { label: 'FFmpeg', url: 'https://ffmpeg.org/download.html' },
  ollama: { label: 'Ollama', url: 'https://ollama.com/download' },
};

function size(bytes: number): string {
  const tag = { pt: 'pt-BR', en: 'en-US', es: 'es' }[getLocale()] ?? 'en-US';
  if (bytes >= 1e9) return `${(bytes / 1e9).toLocaleString(tag, { maximumFractionDigits: 1 })} GB`;
  return `${Math.max(1, Math.round(bytes / 1e6)).toLocaleString(tag)} MB`;
}

/** How much is still to download for an ability. */
const remaining = (a: StudioAbility) => (a.items?.length ? a.items.reduce((sum, item) => sum + (item.remaining ?? 0), 0) : a.downloadBytes) || a.downloadBytes;

/**
 * The preparation in progress. It lives outside the panel, so leaving the Connections screen and
 * coming back shows the same download instead of a button that would start a second one.
 */
let job: { target: StudioTarget; last: StudioEvent | null } | null = null;
let onJob: (() => void) | null = null;

async function prepare(target: StudioTarget, name: string) {
  job = { target, last: null };
  onJob?.();
  let problem = '';
  let ok = false;
  try {
    await api.prepareStudio(target, (ev) => {
      if (ev.error) problem = ev.error;
      if (ev.step === 'done') ok = !!ev.ok;
      else if (job) job.last = ev;
      onJob?.();
    });
  } catch (e) {
    problem = errorText(e);
  }
  job = null;
  if (ok) toast(t('{name} está pronta para os bots.', { name }));
  else toast(problem || t('Não deu para preparar agora. Confira a internet e tente de novo.'), 'error');
  onJob?.();
}

/** The panel of the studio that ships with KodeBots: what is ready, what is missing and how to get it. */
export function studioPanel(opts: { connected: boolean; users: string[]; connect: () => void }): HTMLElement {
  const list = h('div.studio-list', h('p.muted', t('Conferindo o que já está pronto neste computador…')));
  let status: StudioStatus | null = null;

  const line = (row: Row, a: StudioAbility | undefined): HTMLElement => {
    const state = h('div.studio-state');
    const side = h('div.studio-side');
    if (!a) {
      state.append(h('span.muted', t('Não consegui conferir agora.')));
    } else if (job && a.setup === job.target) {
      const ev = job.last;
      const model = ev?.step.endsWith('.model') && ev.total > 1;
      const bar = h('progress', { max: 1 });
      if (model) bar.value = Math.min(1, ev!.done / ev!.total);
      state.append(bar, h('span.muted', model ? t('Baixando: {done} de {total}', { done: size(ev!.done), total: size(ev!.total) }) : t('Preparando os programas de apoio. Pode levar alguns minutos…')));
    } else if (a.ready) {
      side.append(h('span.chip.ok', t('✓ pronto')));
    } else {
      const program = a.missing.find((m) => PROGRAMS[m]);
      if (program) {
        const p = PROGRAMS[program];
        state.append(h('span', t('Falta instalar o {program} neste computador. Ele é gratuito.', { program: p.label })));
        side.append(h('a.btn.small', { href: p.url, target: '_blank', rel: 'noreferrer' }, t('Abrir a página oficial')));
      } else if (a.missing.includes('ollama_not_running')) {
        state.append(h('span', t('O Ollama está instalado, mas fechado. Abra o Ollama e clique em "Conferir de novo".')));
      } else if (a.missing.includes('ollama_remote')) {
        state.append(h('span', t('O Ollama deste computador está apontado para outro endereço. A análise de imagem só funciona com o Ollama local.')));
      } else if (a.setup) {
        const target = a.setup;
        state.append(h('span', t('Falta baixar cerca de {size}. É uma vez só e fica neste computador.', { size: size(remaining(a)) })));
        side.append(h('button.primary.small', { disabled: !!job, onclick: () => void prepare(target, row.name) }, t('Preparar')));
      } else {
        state.append(h('span.muted', t('Ainda não está pronto.')));
      }
    }
    return h('div.studio-row', h('span.studio-icon', row.icon), h('div.studio-text', h('strong', row.name), h('span.muted', row.does)), side, state);
  };

  const draw = () => {
    if (!status) return;
    if (!status.ok) return list.replaceChildren(h('p.muted', t('Não consegui conferir o estúdio agora. Clique em "Conferir de novo".')));
    list.replaceChildren(...rows().map((row) => line(row, status!.abilities[row.key])));
  };
  const refresh = async () => {
    status = await api.studio().catch(() => ({ ok: false, programs: {}, abilities: {} }) as StudioStatus);
    draw();
  };
  onJob = () => {
    // A panel that left the screen stops listening; the download itself goes on.
    if (!list.isConnected) return;
    if (job) draw();
    else void refresh();
  };
  void refresh();

  return h(
    'div.panel.studio',
    h(
      'div.studio-head',
      h('span.cat-icon', '🎙️'),
      h(
        'div.studio-title',
        h('div.row', h('strong', t('Estúdio local')), h('span.chip', t('neste computador')), h('span.chip', t('gratuito'))),
        h('span.muted', t('Voz, transcrição, leitura de imagem e vídeo feitos neste computador: sem conta, sem pagar e sem enviar nada para fora.')),
      ),
      h(
        'div.row',
        h('button.small', { onclick: () => void refresh() }, t('Conferir de novo')),
        opts.connected ? h('span.chip.ok', t('✓ ligado aos bots')) : h('button.primary.small', { onclick: opts.connect }, t('Ligar aos bots')),
      ),
    ),
    list,
    h(
      'p.muted',
      opts.connected
        ? opts.users.length
          ? t('Quem pode usar: {bots}. Em uma tarefa, escreva @{name} para pedir, por exemplo, a narração de um texto.', { bots: opts.users.join(', '), name: STUDIO_ID })
          : t('Nenhum bot usa o estúdio ainda. Clique em Editar, na lista abaixo, para liberar.')
        : t('Depois de preparar o que quiser usar, clique em "Ligar aos bots" e escolha quem pode usar.'),
    ),
  );
}
