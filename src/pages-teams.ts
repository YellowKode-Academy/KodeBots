// Ready teams: the gallery that ships with the app, a team file someone sent, and the owner's own
// bots saved as a team. The owner reads every bot's instructions and every routine before anything
// is created, and what is created has no connection, the default autonomy and its routines off.
import { call, type Every } from './api';
import { h, toast } from './dom';
import { t } from './i18n';
import { errorText, field, type Ctx } from './pages';
import { scheduleText } from './pages-routines';
import { bossChoices, bossTicked, hiddenNote, leftNotes, renameNote, teamFileName, type BossNow, type Left } from './teams-logic';

interface TeamBot {
  name: string;
  /** The name written in the file, when a bot of that name already works here. */
  was: string;
  role: string;
  color: string;
  shape: string;
  helpers: { name: string; description: string; prompt: string }[];
  soul: string;
  proofs: { ask: string; expect: string }[];
  connections: string[];
}

interface TeamRoutine {
  name: string;
  bot: string;
  task: string;
  every: Every;
  time: string;
  weekday: number;
  monthDay: number;
}

/** A team as the server read it, and what the company looks like today. */
interface TeamPreview {
  team: { name: string; kind: string; icon: string; description: string; boss: string; bots: TeamBot[]; routines: TeamRoutine[]; hidden: number };
  now: BossNow & { routineRoom: number; fits: boolean };
}

interface TeamCard {
  id: string;
  name: string;
  kind: string;
  icon: string;
  description: string;
  bots: { name: string; role: string; color: string; shape: string }[];
  routines: number;
}

interface TeamMade {
  name: string;
  bots: { id: string; name: string; role: string }[];
  routines: number;
  routinesLeft: number;
  boss: string;
  connections: string[];
}

/** Where a team being read came from: the gallery of the app, or a file the owner chose. */
type Source = { gallery: string } | { file: unknown };

const teamsApi = {
  gallery: () => call<TeamCard[]>('GET', 'teams'),
  fromGallery: (id: string) => call<TeamPreview>('GET', `teams/${encodeURIComponent(id)}`),
  /** Reads a file and says what it would create. Nothing is created. */
  check: (file: unknown) => call<TeamPreview>('POST', 'team-check', { file }),
  install: (source: Source, boss: boolean) => call<TeamMade>('POST', 'team-import', { ...source, boss }),
  /** Answers the file and what it left out, or the places where a credential seems to be, for the owner to look at first. */
  save: (body: { name: string; kind: string; description: string; bots: string[]; routines: boolean; sure: boolean }) => call<{ file?: Record<string, unknown>; left?: Left; places?: string[] }>('POST', 'team-export', body),
};

/** The bots every company starts with. While they are all there is, the office offers the gallery. */
const STARTERS = ['lupa', 'tinta', 'byte', 'maestro'];
export const stillStarting = (ctx: Ctx) => ctx.state.bots.every((b) => STARTERS.includes(b.id));

/** A team file is text: far past this, it is something else. The server refuses a little above it. */
const MAX_FILE = 900_000;

export function openTeams(ctx: Ctx) {
  const dialog = h('dialog.sheet.modes.teams');
  const close = () => (dialog.close(), dialog.remove());
  const body = h('div.sheet-body');
  dialog.append(body);
  // Closed with Esc: the element leaves the page too.
  dialog.addEventListener('close', () => dialog.remove());
  const show = (...nodes: (Node | null)[]) => {
    body.replaceChildren(...nodes.filter((n): n is Node => !!n));
    dialog.scrollTop = 0;
  };

  const picker = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  picker.onchange = async () => {
    const chosen = picker.files?.[0];
    picker.value = '';
    if (!chosen) return;
    let file: unknown;
    try {
      if (chosen.size > MAX_FILE) throw new Error('size');
      file = JSON.parse(await chosen.text());
    } catch {
      return toast(t('Este arquivo não é um time do KodeBots. Escolha um arquivo exportado em Bots → Times prontos.'), 'error');
    }
    if ((file as { kodebots?: unknown } | null)?.kodebots === 'bot') return toast(t('Este arquivo é de um bot só. Feche esta janela e use "Importar um bot", na tela de Bots.'), 'error');
    try {
      preview(await teamsApi.check(file), { file });
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };

  const gallery = async () => {
    const cards = h('div.mode-cards', h('p.muted', t('Carregando os times…')));
    show(
      h('div.sheet-head', h('span.cat-icon', '👥'), h('div', h('h2', t('Times prontos')), h('p.muted', t('Escolha o seu tipo de negócio e receba uma equipe montada: um orquestrador e especialistas com instruções, provas e rotinas sugeridas. Você lê tudo antes de instalar.')))),
      cards,
      h('p.muted', t('Os times vêm dentro do KodeBots: nada é baixado da internet. Você também pode trazer um time que alguém mandou como arquivo, ou salvar os seus bots como um time para compartilhar.')),
      h(
        'div.row.end',
        picker,
        h('button', { type: 'button', title: t('Traz um time que alguém compartilhou com você como arquivo.'), onclick: () => picker.click() }, t('📥 Importar um time de um arquivo')),
        h('button', { type: 'button', title: t('Salva vários dos seus bots em um só arquivo, para compartilhar.'), onclick: exportForm }, t('📤 Exportar um time')),
        h('button', { type: 'button', onclick: close }, t('Fechar')),
      ),
    );
    try {
      const list = await teamsApi.gallery();
      if (!list.length) return cards.replaceChildren(h('p.muted', t('Nenhum time pronto foi encontrado nesta instalação.')));
      cards.replaceChildren(
        ...list.map((card) =>
          h(
            'button.goal-card',
            {
              type: 'button',
              onclick: async () => {
                try {
                  preview(await teamsApi.fromGallery(card.id), { gallery: card.id });
                } catch (e) {
                  toast(errorText(e), 'error');
                }
              },
            },
            h('span.goal-icon', card.icon),
            h('strong', card.name),
            h('span.muted', card.kind),
            h('span.team-dots', ...card.bots.map((b) => h('span.team-dot', { title: `${b.name}: ${b.role}`, style: { '--c': b.color } }))),
            h('span.goal-steps', t('{bots} bots · {routines} rotinas', { bots: card.bots.length, routines: card.routines })),
          ),
        ),
      );
    } catch (e) {
      cards.replaceChildren(h('p.field-error', errorText(e)));
    }
  };

  /** Everything the team would create, to be read before it exists. */
  const preview = ({ team, now }: TeamPreview, source: Source) => {
    const fromApp = 'gallery' in source;
    const boss = h('input', { type: 'checkbox', checked: bossTicked(fromApp, now) });
    const choices = bossChoices(team.boss, now.boss);
    const renames = renameNote(team.bots);
    const install = h('button.primary', { type: 'button', disabled: !now.fits }, fromApp ? t('Instalar este time') : t('Importar este time'));
    install.onclick = async () => {
      install.disabled = true;
      try {
        const made = await teamsApi.install(source, !!team.boss && boss.checked);
        await ctx.reload();
        done(made);
      } catch (e) {
        toast(errorText(e), 'error');
        // What the server undid, or could not undo, is on the screen behind this one right away.
        await ctx.reload().catch(() => undefined);
        install.disabled = false;
      }
    };

    const botBlock = (bot: TeamBot, open: boolean) =>
      h(
        'details.team-bot',
        { open },
        h(
          'summary',
          h('span.team-dot', { style: { '--c': bot.color } }),
          h('strong', bot.name),
          h('span.muted', bot.role),
          bot.name === team.boss ? h('span.chip', t('👑 orquestrador')) : null,
          h('span.team-read', t('ler as instruções')),
        ),
        bot.was ? h('p.muted', t('Já existe um bot chamado {was} na empresa. Este entra como {name}, e o outro continua como está.', { was: bot.was, name: bot.name })) : null,
        h('pre.preview', bot.soul || t('(sem instruções no arquivo)')),
        bot.helpers.length ? h('h4', t('Ajudantes que vêm junto')) : null,
        ...bot.helpers.map((hp) => h('details.team-helper', h('summary', h('strong', hp.name), ' ', h('span.muted', hp.description)), h('pre.preview', hp.prompt))),
        bot.proofs.length ? h('h4', t('Provas que vêm junto')) : null,
        bot.proofs.length ? h('ul.team-proofs', ...bot.proofs.map((p) => h('li', h('strong', p.ask), h('span.muted', t('Uma boa resposta: {expect}', { expect: p.expect }))))) : null,
        bot.connections.length ? h('p.muted', t('Conexões sugeridas para este bot: {list}. Elas não vêm com o time: se quiser, você adiciona em Conexões e marca no bot.', { list: bot.connections.join(', ') })) : null,
      );

    show(
      h('div.sheet-head', h('span.cat-icon', team.icon), h('div', h('h2', team.name), team.kind ? h('p.muted', team.kind) : null)),
      team.description ? h('p', team.description) : null,
      h(
        'p.tip',
        h('strong', t('Nada foi criado ainda. ')),
        t('Leia abaixo o que cada bot é instruído a fazer: é esse texto que diz a ele como agir. Os bots entram sem nenhuma conexão e com a autonomia padrão da empresa, e as rotinas chegam desligadas. Nada roda nem gasta até você ligar.'),
      ),
      fromApp ? null : h('p.muted', t('Este time veio de um arquivo, não da galeria do KodeBots. Instale só se você confia em quem mandou e depois de ler as instruções de cada bot.')),
      team.hidden ? h('p.tip', hiddenNote(team.hidden)) : null,
      renames ? h('p.tip', renames) : null,
      h('h3', t('Os bots deste time: {n}', { n: team.bots.length })),
      ...team.bots.map((bot, i) => botBlock(bot, i === 0)),
      h('h3', t('Rotinas sugeridas: {n}', { n: team.routines.length })),
      team.routines.length
        ? h('ul.team-routines', ...team.routines.map((r) => h('li', h('strong', r.name), h('span.muted', t('{when} · quem faz: {bot}', { when: scheduleText(r), bot: r.bot })), h('span', r.task))))
        : h('p.muted', t('Este time não traz rotinas.')),
      team.routines.length ? h('p.muted', t('As rotinas chegam desligadas. Você liga cada uma na tela Rotinas, quando quiser.')) : null,
      team.routines.length > now.routineRoom ? h('p.tip', t('A empresa já está perto do máximo de rotinas: só {n} deste time serão criadas.', { n: now.routineRoom })) : null,
      team.boss
        ? h(
            'label.check-line',
            boss,
            h(
              'span',
              h('strong', t('Fazer de {name} o orquestrador da empresa.', { name: team.boss })),
              ' ',
              now.boss ? t('Hoje quem recebe os seus pedidos e divide o trabalho é {current}.', { current: now.boss }) : t('Hoje nenhum bot divide o trabalho da empresa.'),
            ),
          )
        : null,
      team.boss ? h('p.muted', choices.ticked) : null,
      team.boss ? h('p.muted', choices.unticked) : null,
      now.fits ? null : h('p.field-error', t('Com este time a empresa passaria do máximo de bots. Exclua os bots que você não usa e tente de novo.')),
      h('div.row.end', h('button', { type: 'button', onclick: () => void gallery() }, t('← Voltar')), install),
    );
  };

  /** What to do next, in the order a new owner needs it. */
  const done = (made: TeamMade) => {
    const leave = (view: string, arg?: string) => () => {
      close();
      ctx.go(view, arg);
    };
    const step = (title: string, text: string, label: string, go: () => void) => h('li', h('div', h('strong', title), h('span.muted', text)), h('button', { type: 'button', onclick: go }, label));
    show(
      h('div.sheet-head', h('span.cat-icon', '✅'), h('div', h('h2', t('O time {name} está pronto', { name: made.name })), h('p.muted', t('Entraram para a empresa: {bots}. Todos sem conexões e com a autonomia padrão.', { bots: made.bots.map((b) => b.name).join(', ') })))),
      h('h3', t('O que fazer agora')),
      h(
        'ol.team-next',
        step(t('Conte aos bots sobre a sua empresa'), t('Preços, taxas, horários e regras ficam na nota Empresa e nas outras notas. É lá que os bots procuram antes de perguntar a você.'), t('Abrir a nota Empresa'), leave('notes', 'Empresa.md')),
        made.routines ? step(t('Ligue as rotinas que quiser'), t('Rotinas criadas, todas desligadas: {n}. Confira o dia e a hora de cada uma antes de ligar.', { n: made.routines }), t('Abrir Rotinas'), leave('routines')) : null,
        made.connections.length ? step(t('Adicione as conexões sugeridas, se quiser'), t('Este time sugere: {list}. Nenhuma foi adicionada: você decide.', { list: made.connections.join(', ') }), t('Abrir Conexões'), leave('mcps')) : null,
        step(t('Confira cada bot'), t('Na página de cada bot você ajusta as instruções e roda as provas para ver se ele as segue.'), t('Ver os bots'), leave('bots')),
      ),
      made.routinesLeft ? h('p.tip', t('Não couberam todas as rotinas: {n} ficaram de fora porque a empresa chegou ao máximo.', { n: made.routinesLeft })) : null,
      made.boss ? h('p.muted', t('{name} passou a ser o orquestrador da empresa. Você muda isso na página de qualquer bot, na aba "Como trabalha".', { name: made.bots.find((b) => b.id === made.boss)?.name ?? '' })) : null,
      h('div.row.end', h('button.primary', { type: 'button', onclick: leave('bots') }, t('Fechar'))),
    );
  };

  /** The owner's own bots as one file to share. */
  const exportForm = () => {
    const { bots, settings } = ctx.state;
    const name = h('input', { maxLength: 60, placeholder: t('ex.: Floricultura') });
    const kind = h('input', { maxLength: 80, placeholder: t('ex.: floricultura de bairro que vende por encomenda') });
    const description = h('textarea', { rows: 3, maxLength: 600, placeholder: t('Duas ou três frases que o dono de um negócio parecido entenda.') });
    const picks = new Map(bots.map((b) => [b.id, h('input', { type: 'checkbox', checked: bots.length <= 8 })] as const));
    const routines = h('input', { type: 'checkbox', checked: true });
    const error = h('p.field-error', { hidden: true });
    const fail = (text: string) => {
      error.hidden = false;
      error.textContent = text;
    };
    /** What the owner has to look at: where a credential seems to be, or what the saved file left out. */
    const notice = h('div', { hidden: true });
    const save = h('button.primary', { type: 'button' }, t('Salvar o arquivo do time'));
    const attempt = async (sure: boolean) => {
      const chosen = bots.filter((b) => picks.get(b.id)?.checked).map((b) => b.id);
      if (!name.value.trim()) return fail(t('Dê um nome ao time antes de exportar.')), name.focus();
      if (!chosen.length) return fail(t('Escolha pelo menos um bot para o time.'));
      save.disabled = true;
      error.hidden = true;
      notice.hidden = true;
      try {
        const out = await teamsApi.save({ name: name.value, kind: kind.value, description: description.value, bots: chosen, routines: routines.checked, sure });
        if (out.places?.length || !out.file) {
          // Nothing was saved: the owner fixes the text, or says it is not a credential.
          notice.replaceChildren(
            h('p.field-error', t('Parece haver uma senha, uma chave ou outra credencial nestes lugares. Quem receber o arquivo vai poder ler. Corrija o texto e exporte de novo, ou salve assim mesmo se não for uma credencial.')),
            h('ul', ...(out.places ?? []).map((place) => h('li', place))),
            h('button', { type: 'button', onclick: () => void attempt(true) }, t('Não é credencial: salvar assim mesmo')),
          );
          notice.hidden = false;
          save.disabled = false;
          return;
        }
        const link = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(out.file, null, 2)], { type: 'application/json' })), download: teamFileName(name.value) });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
        toast(t('Arquivo do time salvo na sua pasta de downloads. As instruções e as rotinas vão no arquivo: confira se não há nada particular nelas antes de compartilhar.'));
        const notes = leftNotes(out.left);
        if (!notes.length) return close();
        // The file was saved without something: the owner reads what before sharing it.
        notice.replaceChildren(h('p.tip', h('strong', t('O arquivo foi salvo, mas não leva tudo: ')), notes.join(' ')));
        notice.hidden = false;
        save.disabled = false;
      } catch (e) {
        fail(errorText(e));
        save.disabled = false;
      }
    };
    save.onclick = () => void attempt(false);
    show(
      h('div.sheet-head', h('span.cat-icon', '📤'), h('div', h('h2', t('Exportar um time')), h('p.muted', t('Salva vários bots em um só arquivo, para você mandar a outra pessoa ou propor para a galeria do KodeBots.')))),
      h('p', t('Vão as instruções, os ajudantes, as provas e as rotinas, que chegam desligadas para quem receber. Não vão a memória, as conversas, as permissões, as conexões nem as credenciais.')),
      field(t('Nome do time'), name),
      field(t('Para que tipo de negócio?'), kind),
      field(t('O que este time faz'), description),
      h('strong', t('Quais bots entram no time? (até 8)')),
      h(
        'div.pick-bots',
        ...bots.map((b) => h('label.check-line', picks.get(b.id)!, h('span', h('strong', b.name), ' ', b.role, settings.orchestrator === b.id ? ` · ${t('👑 orquestrador')}` : ''))),
      ),
      h('label.check-line', routines, h('span', h('strong', t('Incluir as rotinas destes bots.')), ' ', t('Vão o nome, a tarefa, o dia e a hora. Quem receber decide se liga.'))),
      error,
      notice,
      h('div.row.end', h('button', { type: 'button', onclick: () => void gallery() }, t('← Voltar')), save),
    );
    name.focus();
  };

  document.body.append(dialog);
  dialog.showModal();
  void gallery();
}
