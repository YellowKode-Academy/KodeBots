/**
 * Every sound of the game, made on the spot with WebAudio: there is no audio file to download.
 * Browsers only allow sound after a touch or a key, so nothing here exists until `unlock()`.
 */

type Wave = 'sine' | 'square' | 'triangle' | 'sawtooth';

interface Note {
  freq: number;
  dur: number;
  wave?: Wave;
  gain?: number;
  delay?: number;
  /** Glide to this frequency by the end of the note. */
  to?: number;
}

// C major pentatonic: any two of these notes sound fine together, so quick calls never clash.
const SCALE = [0, 2, 4, 7, 9];
const hz = (semitones: number) => 261.63 * Math.pow(2, semitones / 12);
const step = (n: number) => 12 * Math.floor(n / SCALE.length) + SCALE[((n % SCALE.length) + SCALE.length) % SCALE.length];
const WAVES: readonly Wave[] = ['sine', 'square', 'triangle'];
// One bar for each chord: C, A minor, F, G.
const BARS = [
  [0, 4, 7],
  [-3, 0, 4],
  [-7, -3, 0],
  [-5, -1, 2],
];

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;
  private timer: number | null = null;
  private beat = 0;
  private nextBeat = 0;
  private tempo = 100;

  constructor(private win: Window & typeof globalThis) {}

  /** Call from a touch or a key. Safe to call again. */
  unlock() {
    try {
      if (!this.ctx) {
        const Make = this.win.AudioContext ?? (this.win as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Make) return;
        this.ctx = new Make();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 1;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    } catch {
      // No sound on this device: the game plays the same without it.
      this.ctx = null;
    }
  }

  setMuted(on: boolean) {
    this.muted = on;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.02);
  }

  /** Stops the time of the sound while the game is paused or the tab is hidden. */
  hold(on: boolean) {
    if (!this.ctx) return;
    try {
      if (on && this.ctx.state === 'running') void this.ctx.suspend().catch(() => undefined);
      if (!on && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    } catch {
      // A closed context cannot be held: nothing to do.
    }
  }

  private play({ freq, dur, wave = 'sine', gain = 0.12, delay = 0, to }: Note) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted || !(freq > 0)) return;
    try {
      const at = ctx.currentTime + Math.max(0, delay);
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, at);
      if (to && to > 0) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
      amp.gain.setValueAtTime(0.0001, at);
      amp.gain.exponentialRampToValueAtTime(gain, at + 0.008);
      amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      osc.connect(amp);
      amp.connect(this.master);
      osc.start(at);
      osc.stop(at + dur + 0.02);
    } catch {
      // A sound that fails must never stop the game.
    }
  }

  /** A right call: each bot has its own voice, and the note climbs with the streak. */
  hit(kind: number, combo: number, delay = 0) {
    const n = Math.min(14, Math.max(0, combo - 1));
    this.play({ freq: hz(12 + step(n)), dur: 0.13, wave: WAVES[kind] ?? 'sine', gain: kind === 1 ? 0.05 : 0.11, delay });
  }

  wrong() {
    this.play({ freq: 150, to: 90, dur: 0.22, wave: 'sawtooth', gain: 0.07 });
  }

  land(heavy: boolean) {
    this.play({ freq: heavy ? 130 : 170, to: 50, dur: heavy ? 0.5 : 0.28, wave: 'sine', gain: 0.22 });
    this.play({ freq: 90, to: 60, dur: 0.12, wave: 'square', gain: 0.04 });
  }

  maestro() {
    [0, 2, 4, 5, 7].forEach((n, i) => this.play({ freq: hz(12 + step(n)), dur: 0.2, wave: 'triangle', gain: 0.1, delay: i * 0.05 }));
  }

  charged() {
    this.play({ freq: hz(24), dur: 0.12, wave: 'triangle', gain: 0.08 });
    this.play({ freq: hz(31), dur: 0.2, wave: 'triangle', gain: 0.08, delay: 0.09 });
  }

  deadline() {
    for (let i = 0; i < 4; i++) this.play({ freq: i % 2 ? 880 : 1046, dur: 0.07, wave: 'square', gain: 0.045, delay: i * 0.09 });
  }

  dayEnd() {
    [0, 4, 7, 12].forEach((n, i) => this.play({ freq: hz(12 + n), dur: 0.22, wave: 'triangle', gain: 0.1, delay: i * 0.09 }));
  }

  over() {
    [7, 4, 0, -5].forEach((n, i) => this.play({ freq: hz(n), dur: 0.34, wave: 'triangle', gain: 0.11, delay: i * 0.2 }));
  }

  won() {
    [0, 4, 7, 12, 7, 12, 16].forEach((n, i) => this.play({ freq: hz(12 + n), dur: 0.26, wave: 'triangle', gain: 0.1, delay: i * 0.11 }));
  }

  /** A quiet loop under the game. Each day is a little faster. */
  music(on: boolean, day = 0) {
    if (this.timer !== null) {
      this.win.clearInterval(this.timer);
      this.timer = null;
    }
    if (!on || !this.ctx) return;
    this.tempo = 96 + day * 9;
    this.beat = 0;
    this.nextBeat = this.ctx.currentTime + 0.05;
    this.timer = this.win.setInterval(() => this.schedule(), 60);
  }

  /** Writes the notes of the next moments. A held context has a clock that stands still, so nothing piles up. */
  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const eighth = 30 / this.tempo;
    // After a long sleep, start from now instead of playing everything that was missed.
    if (this.nextBeat < ctx.currentTime - 0.2) this.nextBeat = ctx.currentTime + 0.05;
    let guard = 0;
    while (this.nextBeat < ctx.currentTime + 0.15 && guard++ < 8) {
      const bar = BARS[Math.floor(this.beat / 8) % BARS.length];
      const i = this.beat % 8;
      const delay = Math.max(0, this.nextBeat - ctx.currentTime);
      if (i % 4 === 0) this.play({ freq: hz(bar[0] - 12), dur: eighth * 1.8, wave: 'sine', gain: 0.07, delay });
      this.play({ freq: hz(bar[[0, 1, 2, 1, 2, 1, 0, 2][i]] + 12), dur: eighth * 0.9, wave: 'triangle', gain: 0.022, delay });
      this.beat++;
      this.nextBeat += eighth;
    }
  }
}
