import type { Bot } from './bot';
import { sleep } from './dom';
import type { Stage } from './stage';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * What bots do while nobody gave them work: coffee, a chat by a colleague's desk,
 * an idea, a nap. It is ambience only and never shows invented work or text.
 */
export class Life {
  private busy = new Set<string>();
  private acting = new Set<string>();
  private next = new Map<string, number>();
  private idleSince = new Map<string, number>();
  private coffeeTaken = false;

  constructor(
    private stage: Stage,
    private visible: () => boolean,
  ) {
    setInterval(() => this.tick(), 1000);
  }

  /** A busy bot drops whatever it was doing and goes back to its desk. */
  setBusy(id: string, on: boolean) {
    if (on) {
      this.busy.add(id);
      this.reset(id);
    } else {
      this.busy.delete(id);
      this.idleSince.set(id, Date.now());
      this.next.set(id, Date.now() + rand(8000, 20000));
    }
  }

  releaseAll() {
    for (const id of [...this.busy]) this.setBusy(id, false);
  }

  /** The user clicked the bot: wake it up. */
  poke(id: string) {
    const bot = this.stage.bots.get(id);
    if (!bot || this.busy.has(id)) return;
    if (bot.mood === 'sleep') bot.mood = 'idle';
    this.idleSince.set(id, Date.now());
    bot.hop();
  }

  private reset(id: string) {
    const bot = this.stage.bots.get(id);
    if (!bot) return;
    bot.cup = false;
    bot.emote = null;
    if (bot.mood === 'sleep') bot.mood = 'idle';
    void bot.moveTo(...bot.def.home);
  }

  private free(id: string) {
    return !this.busy.has(id) && this.stage.bots.has(id);
  }

  private tick() {
    if (!this.visible()) return;
    const now = Date.now();
    for (const [id, bot] of this.stage.bots) {
      if (this.busy.has(id) || this.acting.has(id) || bot.talking) continue;
      if (!this.next.has(id)) {
        this.next.set(id, now + rand(4000, 25000));
        this.idleSince.set(id, now);
      }
      if (now < this.next.get(id)!) continue;
      this.acting.add(id);
      void this.act(id, bot)
        .catch(() => undefined)
        .finally(() => {
          this.acting.delete(id);
          this.next.set(id, Date.now() + rand(12000, 40000));
        });
    }
  }

  private async act(id: string, bot: Bot) {
    const idleFor = Date.now() - (this.idleSince.get(id) ?? Date.now());
    const roll = Math.random();
    if (bot.mood === 'sleep') {
      if (roll < 0.3) bot.mood = 'idle';
      return;
    }
    if (idleFor > 150_000 && roll < 0.4) {
      bot.cup = false;
      bot.mood = 'sleep';
      return;
    }
    if (roll < 0.35 && this.stage.coffee.visible && !this.coffeeTaken && !bot.cup) return this.coffee(id, bot);
    if (roll < 0.6) return this.visit(id, bot);
    if (roll < 0.8) {
      bot.emote = '💡';
      bot.hop();
      await sleep(2200);
      bot.emote = null;
      return;
    }
    bot.hop();
  }

  private async coffee(id: string, bot: Bot) {
    this.coffeeTaken = true;
    try {
      await bot.moveTo(...this.stage.coffee.spot);
      if (!this.free(id)) return;
      bot.emote = '☕';
      await sleep(1800);
      bot.emote = null;
      if (!this.free(id)) return;
      bot.cup = true;
    } finally {
      this.coffeeTaken = false;
    }
    await bot.moveTo(...bot.def.home);
    await sleep(rand(20000, 45000));
    if (this.free(id)) bot.cup = false;
  }

  private async visit(id: string, bot: Bot) {
    const others = [...this.stage.bots.entries()].filter(([oid, o]) => oid !== id && !this.busy.has(oid) && !this.acting.has(oid) && o.mood !== 'sleep');
    if (!others.length) return;
    const [oid, other] = others[Math.floor(Math.random() * others.length)];
    this.acting.add(oid);
    try {
      const side = bot.x < other.x ? -1 : 1;
      await bot.moveTo(other.x + (side * this.stage.R * 2.3) / this.stage.w, other.y + 0.02);
      if (!this.free(id) || !this.free(oid)) return;
      bot.look = this.stage.facePos(oid);
      other.look = this.stage.facePos(id);
      for (let i = 0; i < 3 && this.free(id) && this.free(oid); i++) {
        const talker = i % 2 === 0 ? bot : other;
        talker.emote = '💬';
        await sleep(1300);
        talker.emote = null;
      }
    } finally {
      bot.look = null;
      other.look = null;
      bot.emote = null;
      other.emote = null;
      this.acting.delete(oid);
    }
    if (this.free(id)) await bot.moveTo(...bot.def.home);
  }
}
