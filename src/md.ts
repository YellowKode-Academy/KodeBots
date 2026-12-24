import { h } from './dom';
import { t } from './i18n';

/** Inline Markdown (bold, code, links) as DOM nodes. Text is never parsed as HTML. */
export interface MdOpts {
  /** Called when a [[note link]] is clicked. Without it the link is plain emphasis. */
  onLink?: (title: string) => void;
  exists?: (title: string) => boolean;
}

/** Farthest a "]" can be from the "[" that opens a link: two brackets, the title, the bar and the label. */
const REACH = 2 + 300 + 1 + 300;

function inline(text: string, opts: MdOpts = {}): (Node | string)[] {
  const out: (Node | string)[] = [];
  // A span can only start at one of these, so the pattern is tried there and nowhere else.
  const start = /[*`[]/g;
  // Emphasis needs a non-space right inside both asterisks, so "2 * 30 = 60 e 3 * 30" stays a sum.
  // Every span has a length limit, and a note title has no "[": "[[aberta [[Certa]]" links to Certa.
  const span = /\*\*([^*]{1,2000})\*\*|\*(?!\s)([^*\n]{0,1999}[^*\s])\*|`([^`]{1,2000})`|\[([^\]]{1,500})\]\((https?:\/\/[^)\s]{1,2000})(?:\s+"([^"]{0,300})")?\)|\[\[([^\]\[|]{1,300})(?:\|([^\]]{1,300}))?\]\]/y;
  let last = 0;
  // The next "]" is looked for once and remembered: a line of 50,000 "[" is then read a single time.
  let close = -1;
  for (let at = 0; at < text.length; ) {
    start.lastIndex = at;
    const open = start.exec(text);
    if (!open) break;
    at = open.index;
    if (text[at] === '[') {
      if (close < at) {
        close = text.indexOf(']', at);
        if (close < 0) close = Infinity;
      }
      if (close - at > REACH) {
        at++;
        continue;
      }
    }
    span.lastIndex = at;
    const m = span.exec(text);
    if (!m) {
      at++;
      continue;
    }
    const note = m[7]?.split('#')[0].trim() ?? '';
    // "[[ ]]" and "[[#seção]]" name no note: they stay as typed instead of a link to nothing.
    if (m[7] !== undefined && !note) {
      at++;
      continue;
    }
    if (at > last) out.push(text.slice(last, at));
    if (m[1]) out.push(h('strong', m[1]));
    else if (m[2]) out.push(h('em', m[2]));
    else if (m[3]) out.push(h('code', m[3]));
    // The title typed after the address is the tooltip, set as a property: it is text, never markup.
    else if (m[4]) out.push(h('a', { href: m[5], target: '_blank', rel: 'noreferrer', title: m[6] || undefined }, m[4]));
    else if (opts.onLink) {
      const missing = opts.exists ? !opts.exists(note) : false;
      out.push(h('a', { href: '#', className: `wikilink ${missing ? 'missing' : ''}`, title: missing ? t('Esta nota ainda não existe: clique para criar') : t('Abrir a nota'), onclick: (e: Event) => (e.preventDefault(), opts.onLink!(note)) }, m[8] ?? m[7]));
    } else out.push(h('em', m[8] ?? m[7]));
    at += m[0].length;
    last = at;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// The line of dashes under the first row of a table, already trimmed. No two neighbours in the
// pattern can match the same character, so a long line of spaces or dashes is read once.
const DASHES = /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?$/;
/** More columns than this is not a table anybody drew: the line stays as typed. */
const COLUMNS = 40;
const cells = (row: string) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

/** The words of a formatted text without its marks, on one line: for speech bubbles and short previews. */
export function plainMd(source: string): string {
  // Only the beginning is ever shown, and a bot can repeat a huge page: the work is bounded either way.
  return source
    .slice(0, 4000)
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/!?\[([^\]\n]{0,300})\]\([^)\n]{0,2000}\)/g, (_m, label: string) => label)
    .replace(/^\s{0,3}(#{1,6}|[-*+]|>)\s+/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Small Markdown renderer for proposals and answers: headings, lists, code blocks, paragraphs. */
export function renderMd(source: string, opts: MdOpts = {}): HTMLElement {
  const root = h('div.md');
  const lines = source.replace(/\r/g, '').split('\n');
  let list: HTMLElement | null = null;
  let para: string[] = [];
  const flush = () => {
    // A line break typed by the owner stays a line break: nobody expects two lines to merge.
    if (para.length) root.append(h('p', ...para.flatMap((text, i) => (i ? [h('br'), ...inline(text, opts)] : inline(text, opts)))));
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('```')) {
      flush();
      list = null;
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) code.push(lines[i]);
      root.append(h('pre', code.join('\n')));
      continue;
    }
    // A table: a row with pipes followed by the line of dashes. Bots write these for comparisons and prices.
    const under = lines[i + 1] ?? '';
    const head = line.includes('|') && under.includes('|') && DASHES.test(under.trim()) ? cells(line) : [];
    if (head.length && head.length <= COLUMNS) {
      flush();
      list = null;
      const body: string[][] = [];
      for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i++) body.push(cells(lines[i]));
      i--;
      root.append(
        h(
          'div.md-table',
          h(
            'table',
            h('thead', h('tr', ...head.map((c) => h('th', ...inline(c, opts))))),
            // A row with more cells than the first one keeps them in its last cell: no text of the note disappears.
            h('tbody', ...body.map((row) => h('tr', ...head.map((_, n) => h('td', ...inline((n === head.length - 1 ? row.slice(n).join(' | ') : row[n]) ?? '', opts)))))),
          ),
        ),
      );
      continue;
    }
    // A quoted passage: bots use it for notes on how to read a document and for citations.
    if (/^\s*>/.test(line)) {
      flush();
      list = null;
      const quoted: string[] = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) quoted.push(lines[i].replace(/^\s*>\s?/, '').trim());
      i--;
      const texts = quoted.filter(Boolean);
      if (texts.length) root.append(h('blockquote', ...texts.flatMap((text, n) => (n ? [h('br'), ...inline(text, opts)] : inline(text, opts)))));
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const item = /^\s*(?:[-*]|(\d+)[.)])\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      list = null;
      root.append(h(`h${Math.min(4, heading[1].length + 1)}` as 'h2', ...inline(heading[2], opts)));
    } else if (item) {
      flush();
      const tag = item[1] ? 'ol' : 'ul';
      if (!list || list.tagName.toLowerCase() !== tag) {
        list = h(tag);
        root.append(list);
      }
      const box = /^\[( |x|X)\]\s+(.*)$/.exec(item[2]);
      list.append(box ? h('li.todo', h('input', { type: 'checkbox', checked: box[1] !== ' ', disabled: true }), ' ', ...inline(box[2], opts)) : h('li', ...inline(item[2], opts)));
    } else if (!line.trim() || line.trim() === '---') {
      flush();
      list = null;
    } else {
      list = null;
      para.push(line.trim());
    }
  }
  flush();
  return root;
}
