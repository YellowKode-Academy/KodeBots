// Simulated players for the game: they see what a person sees (the piece at the front, Maestro's
// charge, the confusion after a mistake) and answer at a human pace. Used to tune and to pin the
// difficulty, because nobody can play the game inside a test.

/** A small seeded source, apart from the game's own, so a player never changes the game's dice. */
export function dice(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A person: one call every `interval` seconds (give or take `jitter`), wrong `error` of the time,
 * who needs a moment to notice a piece that arrives on an empty track and calls Maestro when the
 * work is close or large. `warmup` is how long they stare at the screen before the first call.
 */
export function person({ interval, error = 0, jitter = 0.25, maestro = true, warmup = 0 }, rand) {
  let wait = warmup;
  return (game, s, dt) => {
    wait -= dt;
    if (s.phase !== 'play') return;
    const f = game.front(s);
    if (!f) {
      wait = Math.max(wait, interval * 0.6);
      return;
    }
    if (wait > 0) return;
    const left = s.pieces.reduce((n, p) => n + p.cells.length - p.done, 0);
    if (maestro && s.charge >= 1 && (f.piece.pos > 0.55 || left >= 6 || f.piece.type === 'deadline')) {
      game.press(s, 'maestro');
    } else if (s.lock > 0) {
      return;
    } else {
      game.press(s, rand() < error ? (f.kind + 1 + Math.floor(rand() * 2)) % 3 : f.kind);
    }
    wait = interval * (1 - jitter + rand() * 2 * jitter);
  };
}

/** Someone who hits buttons without looking, `rate` times a second. */
export function masher({ rate = 8, maestro = true }, rand) {
  let wait = 0;
  return (game, s, dt) => {
    wait -= dt;
    if (wait > 0 || s.phase !== 'play') return;
    wait = 1 / rate;
    const r = Math.floor(rand() * (maestro ? 4 : 3));
    game.press(s, r === 3 ? 'maestro' : r);
  };
}

/** Nobody at the controls. */
export const idle = () => () => {};

/**
 * Plays one whole game at 60 steps a second and returns how it went. `watch`, when given, sees the
 * state after every step (the tests use it to check that nothing ever leaves the field).
 */
export function playOut(game, seed, player, { limit = 600, watch } = {}) {
  const s = game.createGame(seed);
  game.start(s);
  const dt = 1 / 60;
  let steps = 0;
  while (s.phase !== 'over' && s.phase !== 'won' && steps < limit * 60) {
    player(game, s, dt);
    game.step(s, dt);
    watch?.(s);
    s.events.length = 0;
    steps++;
  }
  return { ...game.summary(s), phase: s.phase, steps, state: s };
}

/**
 * Someone who uses the pause as thinking time: a look at the job at the front (`look` seconds of
 * running game), pause, think for as long as they like, come back and call from memory as soon as
 * calls count again. Never wrong, because the thinking is free.
 */
export function pauser({ look = 0.25, maestro = true } = {}) {
  let seen = 0;
  let armed = false;
  return (game, s, dt) => {
    if (s.phase !== 'play') return;
    const f = game.front(s);
    if (!f) {
      seen = 0;
      return;
    }
    if (armed) {
      // Back from the pause: the first moment a call counts, it is made.
      if (s.ready > 0) return;
      armed = false;
      seen = 0;
      const left = s.pieces.reduce((n, p) => n + p.cells.length - p.done, 0);
      if (maestro && s.charge >= 1 && (f.piece.pos > 0.55 || left >= 6 || f.piece.type === 'deadline')) game.press(s, 'maestro');
      else game.press(s, f.kind);
      return;
    }
    seen += dt;
    if (seen < look) return;
    game.setPaused(s, true);
    game.setPaused(s, false);
    armed = true;
  };
}
