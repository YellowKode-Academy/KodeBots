import { api, type NoteInfo } from './api';
import { h, leave, toast } from './dom';
import { localeTag, t } from './i18n';
import { renderMd } from './md';
import { companyBanner, errorText, pageHead, segmented, type Ctx } from './pages';

type View = 'read' | 'write' | 'split';
const VIEW_KEY = 'kodebots.notes.view';

/**
 * The company notebook. Notes are plain Markdown files that the owner and the bots share: the
 * page watches the folder, so what a bot writes shows up while the owner is looking at it.
 */
export function notesPage(ctx: Ctx, start?: string): HTMLElement {
  let notes: NoteInfo[] = [];
  let signature = '';
  let open: { path: string; title: string; modified: number } | null = null;
  let dirty = false;
  let saving = false;
  let timer = 0;
  let view = (localStorage.getItem(VIEW_KEY) as View) || 'split';
  let query = '';

  const tree = h('div.notes-tree');
  const search = h('input', { type: 'search', placeholder: t('Procurar nas notas…'), spellcheck: false });
  const editor = h('textarea.note-editor', { spellcheck: true, placeholder: t('Escreva aqui. Use # para títulos, - para listas e [[Nome da nota]] para ligar a outra nota.') });
  const preview = h('div.note-preview');
  const status = h('span.note-status');
  const banner = h('div.note-banner', { hidden: true });
  const titleEl = h('h2.note-title', '');
  const links = h('div.notes-links');
  const suggest = h('div.note-suggest', { hidden: true });
  const body = h('div.note-body');
  const main = h('section.notes-main');

  const setStatus = (text: string, tone = '') => {
    status.textContent = text;
    status.className = `note-status ${tone}`;
  };

  const isTalk = (n: { folder: string }) => n.folder.startsWith('Sessoes');
  /** Where a note lives, in the owner's words: the project by its name, never the folder code. */
  const place = (folder: string) => {
    if (!folder || folder === 'Notas') return t('Notas da empresa');
    if (folder.startsWith('Sessoes')) return t('Conversas guardadas');
    const project = /^Projetos\/([^/]+)/.exec(folder);
    if (project) return `📁 ${ctx.state.projects.find((p) => p.id === project[1])?.name ?? project[1]}`;
    return folder;
  };

  const byTitle = (title: string) => notes.find((n) => n.title.toLowerCase() === title.trim().toLowerCase());

  const openLink = async (title: string) => {
    const hit = byTitle(title);
    if (hit) return show(hit.path);
    if (!confirm(t('A nota "{title}" ainda não existe. Criar agora?', { title }))) return;
    try {
      const made = await api.createNote({ title, folder: open?.path.includes('/') ? open.path.slice(0, open.path.lastIndexOf('/')) : '' });
      await poll();
      await show(made.path);
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };

  const drawPreview = () => preview.replaceChildren(renderMd(editor.value || t('*Nota vazia.*'), { onLink: (title) => void openLink(title), exists: (title) => !!byTitle(title) }));

  const drawBody = () => {
    body.className = `note-body ${view}`;
    body.replaceChildren(...(view === 'read' ? [preview] : view === 'write' ? [h('div.note-edit', editor, suggest)] : [h('div.note-edit', editor, suggest), preview]));
  };

  const save = async (force = false) => {
    if (!open || saving) return;
    saving = true;
    setStatus(t('Salvando…'));
    const target = open;
    const text = editor.value;
    try {
      const r = await api.saveNote({ path: target.path, text, base: target.modified, force });
      if (r.conflict) {
        banner.hidden = false;
        banner.replaceChildren(
          h('span', t('⚠️ Esta nota foi alterada por fora (um bot ou outro programa) enquanto você escrevia.')),
          h('button.small.primary', { type: 'button', onclick: () => ((banner.hidden = true), void save(true)) }, t('Ficar com o meu texto')),
          h('button.small', { type: 'button', onclick: () => ((banner.hidden = true), (dirty = false), void show(target.path)) }, t('Carregar a versão nova')),
        );
        setStatus(t('Não salvo'), 'bad');
      } else if (open?.path === target.path) {
        open.modified = r.modified ?? open.modified;
        if (editor.value === text) dirty = false;
        setStatus(dirty ? t('Alterações por salvar') : t('Salvo'), dirty ? '' : 'ok');
      }
    } catch (e) {
      setStatus(t('Não salvou: {error}', { error: errorText(e) }), 'bad');
    }
    saving = false;
    if (dirty && banner.hidden) schedule();
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void save(), 700);
  };

  // [[ opens a short list of notes to link to.
  const drawSuggest = () => {
    const before = editor.value.slice(0, editor.selectionStart);
    const m = /\[\[([^\]\n]{0,40})$/.exec(before);
    if (!m) return void (suggest.hidden = true);
    const typed = m[1].toLowerCase();
    const hits = notes.filter((n) => n.title.toLowerCase().includes(typed) && n.path !== open?.path).slice(0, 6);
    if (!hits.length) return void (suggest.hidden = true);
    suggest.hidden = false;
    suggest.replaceChildren(
      ...hits.map((n) =>
        h(
          'button',
          {
            type: 'button',
            onmousedown: (e: Event) => {
              e.preventDefault();
              const start = editor.selectionStart - m[1].length;
              editor.setRangeText(`${n.title}]]`, start, editor.selectionStart, 'end');
              suggest.hidden = true;
              editor.dispatchEvent(new Event('input'));
              editor.focus();
            },
          },
          h('strong', n.title),
          n.folder ? h('span.muted', ` ${n.folder}`) : null,
        ),
      ),
    );
  };

  editor.addEventListener('input', () => {
    dirty = true;
    setStatus(t('Escrevendo…'));
    drawPreview();
    drawSuggest();
    schedule();
  });
  editor.addEventListener('blur', () => setTimeout(() => (suggest.hidden = true), 150));
  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') suggest.hidden = true;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      clearTimeout(timer);
      void save();
    }
  });

  const drawLinks = (backlinks: { path: string; title: string; excerpt: string }[]) => {
    const out = [...new Set([...editor.value.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1].trim()))];
    links.replaceChildren(
      h('h4', t('Citada por')),
      backlinks.length
        ? h('ul', ...backlinks.map((b) => h('li', h('button.link', { type: 'button', onclick: () => void show(b.path) }, b.title), h('span.muted', b.excerpt))))
        : h('p.muted', t('Nenhuma outra nota cita esta.')),
      h('h4', t('Cita')),
      out.length
        ? h('ul', ...out.map((title) => h('li', h('button', { type: 'button', className: `link ${byTitle(title) ? '' : 'missing'}`, onclick: () => void openLink(title) }, title), byTitle(title) ? null : h('span.muted', t('ainda não existe')))))
        : h('p.muted', t('Escreva [[Nome da nota]] para ligar a outra.')),
    );
  };

  const drawMain = () => {
    if (!open) {
      // Conversations belong to the history: here they would bury the notes the owner wrote.
      const recent = notes.filter((n) => !isTalk(n)).sort((x, y) => y.modified - x.modified).slice(0, 8);
      const action = (icon: string, title: string, text: string, onclick: () => void) => h('button.notes-action', { type: 'button', onclick }, h('span.notes-action-icon', icon), h('strong', title), h('span.muted', text));
      main.replaceChildren(
        h(
          'div.notes-empty',
          h('h2', t('O caderno da empresa')),
          h('p', t('Tudo o que a empresa sabe, em notas de texto simples. Você escreve, os bots leem antes de trabalhar e anotam o que fizeram.')),
          h(
            'div.notes-actions',
            action('✍️', t('Escrever uma nota'), t('Preços, regras, decisões, clientes: o que você vive repetindo.'), () => void create()),
            action('🏢', t('Contar sobre a empresa'), t('O que ela faz, para quem e como fala. Todo bot lê antes de trabalhar.'), () => void show('Empresa.md').then(() => editor.focus())),
            action('🤖', t('Pedir a um bot para anotar'), t('Cole ou dite a informação e o bot organiza em uma nota.'), () => ctx.work({ text: `${t('Anote no caderno da empresa, de forma organizada:')} ` })),
          ),
          recent.length ? h('h4', t('Mexidas por último')) : null,
          h('div.notes-recent', ...recent.map((n) => h('button', { type: 'button', onclick: () => void show(n.path) }, h('strong', n.title), h('span.muted', `${place(n.folder)} · ${ago(n.modified)}`)))),
        ),
      );
      links.replaceChildren();
      return;
    }
    const current = open;
    main.replaceChildren(
      h(
        'div.note-head',
        h('div', titleEl, h('span.muted.path', place(current.path.includes('/') ? current.path.slice(0, current.path.lastIndexOf('/')) : ''))),
        h(
          'div.row',
          status,
          segmented<View>(
            [
              { id: 'read', label: t('Ler') },
              { id: 'write', label: t('Escrever') },
              { id: 'split', label: t('Lado a lado') },
            ],
            view,
            (v) => {
              view = v;
              localStorage.setItem(VIEW_KEY, v);
              drawBody();
              if (v !== 'read') editor.focus();
            },
          ),
          h(
            'button.small',
            {
              type: 'button',
              title: t('Muda o nome da nota. Os links para ela nas outras notas acompanham.'),
              onclick: async () => {
                const name = (prompt(t('Novo nome da nota:'), current.title) ?? '').trim();
                if (!name || name === current.title) return;
                if (dirty) await save();
                try {
                  const r = await api.renameNote(current.path, name);
                  open = null;
                  await poll();
                  await show(r.path);
                  toast(r.links ? t('Nota renomeada. {n} link(s) em outras notas foram atualizados.', { n: r.links }) : t('Nota renomeada'));
                } catch (e) {
                  toast(errorText(e), 'error');
                }
              },
            },
            t('✏️ Renomear'),
          ),
          h(
            'button.small',
            {
              type: 'button',
              title: t('Abre o escritório com um pedido sobre esta nota'),
              onclick: async () => {
                if (dirty) await save();
                // The owner finishes the sentence, so it ends with a space.
                ctx.work({ text: `${t('Leia a nota "{path}" nas notas da empresa e', { path: current.path })} ` });
              },
            },
            t('🤖 Pedir a um bot'),
          ),
          h(
            'button.small.danger',
            {
              type: 'button',
              onclick: async () => {
                if (!confirm(t('Excluir a nota "{title}"? Ela vai para a lixeira do KodeBots.', { title: current.title }))) return;
                try {
                  await api.deleteNote(current.path);
                  open = null;
                  dirty = false;
                  await poll();
                  drawMain();
                } catch (e) {
                  toast(errorText(e), 'error');
                }
              },
            },
            t('Excluir'),
          ),
        ),
      ),
      banner,
      body,
    );
    drawBody();
  };

  async function show(path: string) {
    if (dirty && open) {
      clearTimeout(timer);
      await save();
    }
    try {
      const note = await api.note(path);
      open = { path: note.path, title: note.title, modified: note.modified };
      dirty = false;
      banner.hidden = true;
      editor.value = note.text;
      titleEl.textContent = note.title;
      setStatus(t('Salvo'), 'ok');
      drawMain();
      drawPreview();
      drawLinks(note.backlinks);
      drawTree();
    } catch (e) {
      toast(errorText(e), 'error');
    }
  }

  const ago = (ms: number) => {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 60) return t('agora');
    if (s < 3600) return t('há {n} min', { n: Math.round(s / 60) });
    if (s < 86_400) return t('há {n} h', { n: Math.round(s / 3600) });
    return new Date(ms).toLocaleDateString(localeTag());
  };

  let found: { source: string; title: string; text: string; by?: 'words' | 'meaning' | 'both' }[] | null = null;
  const drawTree = () => {
    if (query && found) {
      tree.replaceChildren(
        ...(found.length
          ? found.map((f) => {
              const path = f.source.replace(/^Notas\//, '');
              return h('button', { type: 'button', className: `note-item ${open?.path === path ? 'on' : ''}`, onclick: () => void show(path) },
                h('strong', f.title),
                // Found by the subject, not by the words typed: said so, or the result looks like a mistake.
                f.by === 'meaning' ? h('span.chip.by-meaning', { title: t('Esta nota não tem as palavras que você digitou, mas fala do mesmo assunto.') }, t('mesmo assunto')) : null,
                h('span.muted', f.text.slice(0, 90)),
              );
            })
          : [h('p.muted', t('Nada encontrado.'))]),
      );
      return;
    }
    const folders = new Map<string, NoteInfo[]>();
    for (const n of notes) folders.set(n.folder, [...(folders.get(n.folder) ?? []), n]);
    const item = (n: NoteInfo) =>
      h(
        'button',
        { type: 'button', className: `note-item ${open?.path === n.path ? 'on' : ''}`, onclick: () => void show(n.path) },
        h('span', n.title),
        Date.now() - n.modified < 90_000 ? h('i.fresh', { title: t('Alterada agora há pouco') }) : null,
      );
    const rank = (f: string) => (!f || f === 'Notas' ? 0 : f.startsWith('Projetos') ? 1 : f.startsWith('Sessoes') ? 3 : 2);
    const groups = [...folders.keys()].sort((x, y) => rank(x) - rank(y) || x.localeCompare(y, localeTag()));
    // The loose notes and the "Notas" folder are the same thing to the owner: one group.
    const own = [...(folders.get('') ?? []), ...(folders.get('Notas') ?? [])];
    const group = (f: string) => {
      const list = folders.get(f)!;
      const closed = f.startsWith('Sessoes') && !open?.path.startsWith(f);
      return h('details', { open: !closed }, h('summary', h('span', f.startsWith('Sessoes') ? `💬 ${place(f)}` : place(f)), h('span.count', String(list.length))), ...list.map(item));
    };
    tree.replaceChildren(
      ...(notes.length
        ? [
            ...(own.length ? [h('details', { open: true }, h('summary', h('span', `📌 ${t('Notas da empresa')}`), h('span.count', String(own.length))), ...own.map(item))] : []),
            ...groups.filter((f) => f && f !== 'Notas').map(group),
          ]
        : [h('p.muted', t('Nenhuma nota ainda. Crie a primeira.'))]),
    );
  };

  let searchTimer = 0;
  search.addEventListener('input', () => {
    query = search.value.trim();
    clearTimeout(searchTimer);
    if (!query) {
      found = null;
      return drawTree();
    }
    searchTimer = window.setTimeout(async () => {
      const hits = await api.searchNotes(query).catch(() => []);
      // One line per note: the best passage of each, so a long conversation does not crowd the list.
      found = hits.filter((hit, i) => hits.findIndex((other) => other.source === hit.source) === i);
      drawTree();
    }, 250);
  });

  async function poll() {
    const list = await api.notes().catch(() => null);
    if (!list) return;
    const sig = list.map((n) => `${n.path}:${n.modified}`).join('|');
    const changed = sig !== signature;
    notes = list;
    signature = sig;
    if (changed) {
      drawTree();
      if (!open) drawMain();
    }
    if (!open || saving) return;
    const mine = list.find((n) => n.path === open!.path);
    if (!mine) return;
    if (mine.modified > open.modified + 5) {
      if (!dirty) {
        // Somebody else wrote to the open note: show it right away.
        const note = await api.note(open.path).catch(() => null);
        if (note && open && note.path === open.path && !dirty) {
          const caret = editor.selectionStart;
          editor.value = note.text;
          editor.setSelectionRange(Math.min(caret, note.text.length), Math.min(caret, note.text.length));
          open.modified = note.modified;
          drawPreview();
          drawLinks(note.backlinks);
          setStatus(t('Atualizada agora por um bot ou outro programa'), 'live');
          preview.classList.remove('flash');
          void preview.offsetWidth;
          preview.classList.add('flash');
        }
      } else if (banner.hidden) {
        clearTimeout(timer);
        void save();
      }
    }
  }

  const create = async () => {
    const title = prompt(t('Nome da nova nota'));
    if (!title?.trim()) return;
    try {
      const made = await api.createNote({ title: title.trim() });
      await poll();
      view = view === 'read' ? 'split' : view;
      await show(made.path);
      editor.focus();
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };

  const root = h(
    'div.page.notes-page',
    pageHead(
      t('Caderno'),
      t('As notas da empresa. Você e os bots leem e escrevem aqui; o que muda aparece na hora.'),
      h('div.row', h('button', { type: 'button', onclick: () => api.open('vault').catch((e) => toast(errorText(e), 'error')) }, t('📂 Abrir a pasta')), h('button.primary', { type: 'button', onclick: () => void create() }, t('+ Nova nota'))),
    ),
    companyBanner(ctx, 'notes', 'Empresa.md'),
    h('div.notes-layout', h('aside.notes-side', search, tree), main, h('aside.notes-info', links)),
  );

  leave.dirty = () => {
    // Leaving saves what is pending instead of asking: a notebook should never lose text.
    if (dirty && open) {
      clearTimeout(timer);
      void save();
    }
    return false;
  };

  const loop = window.setInterval(() => {
    if (!root.isConnected) return clearInterval(loop);
    if (document.visibilityState === 'visible') void poll();
  }, 2000);

  void poll().then(() => {
    drawMain();
    if (start) void show(start);
  });
  return root;
}
