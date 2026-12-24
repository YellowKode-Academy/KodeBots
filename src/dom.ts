type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** Tiny element builder: h('button.primary', { onclick }, 'Salvar'). */
export function h<K extends keyof HTMLElementTagNameMap>(spec: K | `${K}.${string}`, props?: Props | Child, ...children: Child[]): HTMLElementTagNameMap[K] {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag) as HTMLElementTagNameMap[K];
  if (classes.length) node.className = classes.join(' ');
  if (props && typeof props === 'object' && !(props instanceof Node)) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null) continue;
      if (k === 'style' && typeof v === 'object') Object.entries(v as Record<string, string>).forEach(([p, val]) => node.style.setProperty(p, val));
      else if (k in node) (node as unknown as Props)[k] = v;
      else node.setAttribute(k, String(v));
    }
  } else if (props !== undefined) {
    children.unshift(props as Child);
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) node.append(c);
  return node;
}

/** The calendar day on this computer's clock, as YYYY-MM-DD. The server files usage and deadlines the same way. */
export function dayKey(ms = Date.now()): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function toast(text: string, kind: 'ok' | 'error' = 'ok') {
  const node = h('div', { className: `toast ${kind}` }, text);
  document.body.append(node);
  setTimeout(() => node.classList.add('out'), 2600);
  setTimeout(() => node.remove(), 3000);
}

/** Set by a page with unsaved edits; navigation asks before leaving while it returns true. */
export const leave = { dirty: null as (() => boolean) | null };

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
