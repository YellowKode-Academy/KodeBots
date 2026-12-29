import type { BotDef } from './bot';
import { h, sleep } from './dom';
import { localeTag, t } from './i18n';
import { plainMd, renderMd } from './md';
import type { Stage } from './stage';

interface LogOpts {
  kind?: string;
  tokens?: number;
  /** Simulated numbers are shown but never counted. */
  simulated?: boolean;
  long?: boolean;
  /** Final answers: formatted text plus a copy button. */
  answer?: boolean;
}

/** One request of a bot to the owner, as the office shows it. */
export interface RequestCard {
  id: string;
  who: string;
  color: string;
  kicker: string;
  title: string;
  detail: string;
  /** Where the request came from, when it was not a task of this computer. Empty otherwise. */
  origin?: string;
  yes: string;
  no: string;
}

/** Everything drawn over the office: name tags, speech bubbles, feed, approvals and the budget meter. */
export class OfficeUI {
  private overlay = document.getElementById('overlay')!;
  private feed = document.getElementById('feed')!;
  private approvals = document.getElementById('approvals')!;
  private budgetText = document.getElementById('budget-text')!;
  private budgetFill = document.getElementById('budget-fill')!;
  private tags = new Map<string, { node: HTMLElement; name: HTMLElement; status: HTMLElement }>();
  private bubbles = new Map<string, { node: HTMLElement; token: number }>();
  private seq = 0;
  private tokens = 0;
  private cap = 2_000_000;

  constructor(private stage: Stage) {
    stage.onFrame = () => this.layout();
    // The meter's first text is written in index.html outside a data-t element.
    this.budgetText.textContent = t('{pct}% usado', { pct: 0 });
  }

  syncBots() {
    const ids = new Set(this.stage.bots.keys());
    for (const [id, tag] of this.tags) {
      if (!ids.has(id)) {
        tag.node.remove();
        this.tags.delete(id);
      }
    }
    for (const bot of this.stage.bots.values()) {
      let tag = this.tags.get(bot.def.id);
      if (!tag) {
        const name = h('strong');
        const status = h('span.status');
        const node = h('div.nametag', name, status);
        this.overlay.append(node);
        tag = { node, name, status };
        this.tags.set(bot.def.id, tag);
      }
      tag.name.textContent = bot.def.name;
      tag.node.style.setProperty('--c', bot.def.dark);
    }
  }

  private layout() {
    const { stage } = this;
    for (const [id, tag] of this.tags) {
      const b = stage.bots.get(id);
      if (b) tag.node.style.transform = `translate(-50%, 0) translate(${b.x * stage.w}px, ${b.y * stage.h + stage.R * 0.3}px)`;
    }
    for (const [id, bubble] of this.bubbles) {
      const b = stage.bots.get(id);
      if (!b) continue;
      const x = Math.max(150, Math.min(stage.w - 150, b.x * stage.w));
      bubble.node.style.transform = `translate(-50%, -100%) translate(${x}px, ${b.y * stage.h - stage.R * 2.25}px)`;
    }
  }

  setStatus(id: string, text: string | null) {
    const tag = this.tags.get(id);
    if (!tag) return;
    tag.status.textContent = text ?? '';
    tag.node.classList.toggle('busy', !!text);
  }

  /** Shows a speech bubble with a typewriter effect; resolves when it has been read or replaced. */
  async say(def: BotDef, full: string): Promise<void> {
    // A bubble is plain speech: the marks of the formatted answer would show as stray symbols.
    const spoken = plainMd(full);
    const text = spoken.length > 190 ? spoken.slice(0, 187).trimEnd() + '…' : spoken;
    this.bubbles.get(def.id)?.node.remove();
    const p = h('p');
    const node = h('div.bubble', { style: { '--c': def.dark } }, p);
    this.overlay.append(node);
    const token = ++this.seq;
    this.bubbles.set(def.id, { node, token });
    this.layout();
    const current = () => this.bubbles.get(def.id)?.token === token;

    for (let i = 1; i <= text.length; i++) {
      if (!current()) return;
      p.textContent = text.slice(0, i);
      await sleep(18);
    }
    await sleep(900 + text.length * 24);
    if (!current()) return;
    node.classList.add('out');
    await sleep(180);
    node.remove();
    if (current()) this.bubbles.delete(def.id);
  }

  /** Called when the owner clicks the budget meter. */
  onBudgetClick: (() => void) | null = null;
  /** How many approvals wait for the owner, and the bot that has just asked (null when one was answered). */
  onApprovals: ((waiting: number, from: string | null) => void) | null = null;

  log(def: BotDef | null, text: string, opts: LogOpts = {}): HTMLElement {
    this.feed.querySelector('.empty')?.remove();
    const time = new Date().toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const who = def?.name ?? (opts.kind === 'task' ? t('Você') : 'KodeBots');
    const copy = h('button.copy', { type: 'button', title: t('Copiar o texto') }, t('Copiar'));
    copy.onclick = () =>
      void navigator.clipboard.writeText(text).then(
        () => {
          copy.textContent = t('Copiado ✓');
          setTimeout(() => (copy.textContent = t('Copiar')), 1800);
        },
        () => (copy.textContent = t('Não consegui copiar')),
      );
    const li = h(
      'li',
      { className: `entry ${opts.kind ?? ''}`, style: { '--c': def?.color ?? '#6b4eff' } },
      h('div.entry-head', h('strong', who), h('time', time)),
      // What a bot says along the way is formatted text too: shown plain, its marks would be stray symbols.
      opts.answer || opts.kind === 'say' ? renderMd(text) : h('p', { className: opts.long ? 'long' : '' }, text),
      opts.answer ? h('div.entry-foot', copy) : null,
      opts.tokens && opts.simulated ? h('span.tokens', t('{n} tokens (simulado)', { n: opts.tokens.toLocaleString(localeTag()) })) : null,
    );
    this.feed.prepend(li);
    if (opts.tokens && !opts.simulated) this.setBudget(this.tokens + opts.tokens, this.cap);
    return li;
  }

  setBudget(tokens: number, cap: number) {
    this.tokens = tokens;
    this.cap = cap;
    // Decimal separator of the chosen language (1,5M in Portuguese, 1.5M in English).
    const num = (n: number, digits: number) => n.toLocaleString(localeTag(), { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
    const k = (n: number) => (n >= 1e6 ? `${num(n / 1e6, 1)}M` : `${num(n / 1000, n < 1e5 ? 1 : 0)}k`);
    const pct = cap > 0 ? Math.round((tokens / cap) * 100) : 0;
    this.budgetText.textContent = t('{pct}% usado', { pct });
    const box = this.budgetText.closest<HTMLElement>('.budget');
    if (box) {
      box.title = t('Os bots usaram {used} de {cap} tokens hoje (tokens são a medida de quanto o Claude leu e escreveu). Clique para ver o uso por bot e mudar o limite.', { used: k(tokens), cap: k(cap) });
      box.classList.toggle('near', pct >= 80);
      box.onclick = () => this.onBudgetClick?.();
    }
    this.budgetFill.style.width = `${Math.min(100, (tokens / cap) * 100)}%`;
  }

  private requestCards = new Map<string, HTMLElement>();

  /**
   * Shows the requests the server keeps for the owner. A card stays until its request is answered,
   * here or on the phone, so it survives a page reload.
   */
  showRequests(list: RequestCard[], answer: (id: string, yes: boolean) => void) {
    const ids = new Set(list.map((r) => r.id));
    let changed = false;
    let fresh: string | null = null;
    const origins = new Map(list.map((r) => [r.id, r.origin ?? '']));
    for (const [id, card] of this.requestCards) {
      // Still asked, and saying the same about where it came from. A request that a task from the phone joined is drawn again.
      if (ids.has(id) && (card.dataset.origin ?? '') === origins.get(id)) continue;
      card.remove();
      this.requestCards.delete(id);
      changed = true;
    }
    for (const r of list) {
      if (this.requestCards.has(r.id)) continue;
      const yes = h('button.primary', r.yes);
      const no = h('button', r.no);
      const click = (ok: boolean) => {
        yes.disabled = no.disabled = true;
        answer(r.id, ok);
      };
      yes.onclick = () => click(true);
      no.onclick = () => click(false);
      const card = h('div.approval', { style: { '--c': r.color }, 'data-request': r.id, 'data-origin': r.origin ?? '' }, h('span.approval-kicker', r.kicker), h('h3', r.title), h('p', r.detail), r.origin ? h('p.approval-origin', r.origin) : null, h('div.approval-actions', yes, no));
      this.approvals.append(card);
      this.requestCards.set(r.id, card);
      fresh = r.who;
      changed = true;
    }
    if (changed) this.onApprovals?.(this.approvals.childElementCount, fresh);
  }

  /** Plain-language approval card. Resolves true when approved. */
  approve(def: BotDef, title: string, detail: string): Promise<boolean> {
    return new Promise((resolve) => {
      const finish = (ok: boolean) => {
        card.remove();
        this.onApprovals?.(this.approvals.childElementCount, null);
        resolve(ok);
      };
      const card = h(
        'div.approval',
        { style: { '--c': def.color } },
        h('span.approval-kicker', t('{name} precisa da sua aprovação', { name: def.name })),
        h('h3', title),
        h('p', detail),
        h('div.approval-actions', h('button.primary', { onclick: () => finish(true) }, t('Aprovar')), h('button', { onclick: () => finish(false) }, t('Negar'))),
      );
      this.approvals.append(card);
      this.onApprovals?.(this.approvals.childElementCount, def.name);
    });
  }
}
