// A hand-written stand-in for the few DOM calls the screens make while a module loads
// and while `h()` builds elements. It is not a browser: it records what was created so a
// test can inspect tags, properties, attributes and text. No dependency is added.

const VOID = new Set(['br', 'hr', 'img', 'input']);
// Properties a real element of that tag has (so `k in node` in h() behaves like the browser).
const TAG_PROPS = {
  a: ['href', 'target', 'rel'],
  input: ['type', 'checked', 'disabled', 'value', 'placeholder'],
  img: ['src', 'alt'],
};

export const escapeHtml = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const escapeAttr = (s) => escapeHtml(s).replaceAll('"', '&quot;');

export class FakeNode {
  static TEXT_NODE = 3;
  static ELEMENT_NODE = 1;
}

export class FakeText extends FakeNode {
  nodeType = 3;
  constructor(text) {
    super();
    this.textContent = String(text);
  }
  get outerHTML() {
    return escapeHtml(this.textContent);
  }
}

export class FakeElement extends FakeNode {
  nodeType = 1;
  constructor(tag) {
    super();
    this.tagName = String(tag).toUpperCase();
    this.childNodes = [];
    this.attributes = {};
    this.className = '';
    this.id = '';
    this.title = '';
    this.onclick = null;
    this.style = { setProperty: (k, v) => void ((this.styles ??= {})[k] = v) };
    this.classList = { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false };
    for (const p of TAG_PROPS[tag] ?? []) this[p] = p === 'checked' || p === 'disabled' ? false : '';
  }
  setAttribute(k, v) {
    this.attributes[k] = String(v);
  }
  getAttribute(k) {
    return k in this.attributes ? this.attributes[k] : null;
  }
  append(...nodes) {
    for (const n of nodes) this.childNodes.push(n instanceof FakeNode ? n : new FakeText(n));
  }
  replaceChildren(...nodes) {
    this.childNodes = [];
    this.append(...nodes);
  }
  remove() {}
  addEventListener() {}
  querySelectorAll() {
    return [];
  }
  get children() {
    return this.childNodes.filter((n) => n instanceof FakeElement);
  }
  get textContent() {
    return this.childNodes.map((n) => n.textContent).join('');
  }
  /** Every element below this one, in document order. */
  get all() {
    return this.children.flatMap((c) => [c, ...c.all]);
  }
  /** Serialised the way a browser would, with text and attribute values escaped. */
  get outerHTML() {
    const tag = this.tagName.toLowerCase();
    const attrs = [];
    if (this.className) attrs.push(`class="${escapeAttr(this.className)}"`);
    for (const p of ['href', 'target', 'rel', 'type', 'title', 'src']) if (this[p]) attrs.push(`${p}="${escapeAttr(this[p])}"`);
    for (const p of ['checked', 'disabled']) if (this[p] === true) attrs.push(p);
    for (const [k, v] of Object.entries(this.attributes)) attrs.push(`${k}="${escapeAttr(v)}"`);
    const open = `<${tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}>`;
    return VOID.has(tag) ? open : `${open}${this.childNodes.map((n) => n.outerHTML).join('')}</${tag}>`;
  }
}

/**
 * Installs the stand-ins on globalThis. Call it before loading a module from `src/`.
 * `locale` is what the browser would have remembered ('en', 'es', 'pt' or null).
 */
export function installFakeDom({ locale = null } = {}) {
  const store = new Map(locale ? [['kodebots.locale', locale]] : []);
  const documentElement = new FakeElement('html');
  documentElement.lang = '';
  const body = new FakeElement('body');
  globalThis.Node = FakeNode;
  globalThis.HTMLElement = FakeElement;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => void store.set(k, String(v)),
    removeItem: (k) => void store.delete(k),
  };
  globalThis.document = {
    documentElement,
    body,
    createElement: (tag) => new FakeElement(tag),
    createTextNode: (text) => new FakeText(text),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
  };
  return { store, documentElement, body };
}
