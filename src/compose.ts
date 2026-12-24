import { h } from './dom';
import { t } from './i18n';

export interface PickItem {
  /** Text inserted after the trigger character. */
  token: string;
  icon: string;
  label: string;
  hint: string;
}

const MAX_LINES = 10;

/**
 * Turns the task box into a small composer: it grows up to ten lines, Enter sends, Shift+Enter breaks the line,
 * and typing @ or / opens a list to pick a tool, a connection or a skill.
 */
export function attachComposer(area: HTMLTextAreaElement, form: HTMLFormElement, host: HTMLElement, items: (trigger: '@' | '/') => PickItem[]) {
  const menu = h('div.pick-menu', { hidden: true });
  host.append(menu);
  let shown: PickItem[] = [];
  let active = 0;
  let trigger: '@' | '/' = '@';

  const resize = () => {
    area.style.height = 'auto';
    const line = parseFloat(getComputedStyle(area).lineHeight) || 22;
    area.style.height = `${Math.min(area.scrollHeight, line * MAX_LINES + 16)}px`;
    area.style.overflowY = area.scrollHeight > line * MAX_LINES + 16 ? 'auto' : 'hidden';
  };

  /** The @word or /word being typed just before the cursor, if any. */
  const typing = () => {
    const before = area.value.slice(0, area.selectionStart);
    const m = /(^|\s)([@/])([\w:.-]*)$/.exec(before);
    return m ? { trigger: m[2] as '@' | '/', word: m[3], start: before.length - m[3].length - 1 } : null;
  };

  const close = () => {
    menu.hidden = true;
    shown = [];
  };

  const choose = (item: PickItem) => {
    const now = typing();
    if (!now) return close();
    const end = area.selectionStart;
    area.value = `${area.value.slice(0, now.start)}${now.trigger}${item.token} ${area.value.slice(end)}`;
    const caret = now.start + item.token.length + 2;
    area.setSelectionRange(caret, caret);
    close();
    resize();
    area.focus();
  };

  const draw = () => {
    menu.replaceChildren(
      h('div.pick-title', trigger === '@' ? t('Citar uma conexão ou ferramenta para o bot usar') : t('Usar uma skill ou comando do Claude Code')),
      ...shown.map((it, i) =>
        h(
          'button',
          {
            type: 'button',
            className: `pick-item ${i === active ? 'on' : ''}`,
            onmousedown: (e: Event) => {
              e.preventDefault();
              choose(it);
            },
          },
          h('span.pick-icon', it.icon),
          h('span.pick-text', h('strong', it.label), h('span.muted', it.hint)),
          h('code', `${trigger}${it.token}`),
        ),
      ),
    );
    menu.querySelector('.pick-item.on')?.scrollIntoView({ block: 'nearest' });
  };

  const update = () => {
    resize();
    const now = typing();
    if (!now) return close();
    trigger = now.trigger;
    const q = now.word.toLowerCase();
    shown = items(trigger)
      .filter((it) => it.token.toLowerCase().includes(q) || it.label.toLowerCase().includes(q))
      .slice(0, 40);
    if (!shown.length) return close();
    active = 0;
    menu.hidden = false;
    draw();
  };

  area.addEventListener('input', update);
  area.addEventListener('click', update);
  area.addEventListener('blur', () => setTimeout(close, 120));
  area.addEventListener('keydown', (e) => {
    if (!menu.hidden && shown.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length;
        return draw();
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        return choose(shown[active]);
      }
      if (e.key === 'Escape') return close();
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  resize();
  return { resize };
}
