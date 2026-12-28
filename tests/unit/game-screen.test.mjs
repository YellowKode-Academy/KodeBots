// The game on the screen (game/fx.ts, game/render.ts, game/app.ts), without a browser. A canvas
// that checks every call stands in for the real one, and a page with the game's own elements is
// clicked, typed on and watched frame by frame (tests/helpers/game-screen.mjs). What this cannot
// tell is whether the picture is pretty; it can tell that it never breaks.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startApp } from '../helpers/app.mjs';
import { dice, person } from '../helpers/game-players.mjs';
import { fakeCanvas, fakePage, readPage } from '../helpers/game-screen.mjs';

let app;
let G;
let L;
let FX;
let R;
let A;
let T;
before(async () => {
  app = await startApp();
  G = await app.load('/game/logic.ts');
  L = await app.load('/game/layout.ts');
  FX = await app.load('/game/fx.ts');
  R = await app.load('/game/render.ts');
  A = await app.load('/game/app.ts');
  T = await app.load('/game/texts.ts');
});
after(() => app.close());

const DT = 1 / 60;
const finite = (list) => list.every((o) => Object.values(o).every((v) => typeof v !== 'number' || Number.isFinite(v)));

describe('the effects', () => {
  test('a whole game of sparks, numbers and falling paper never grows past its limits', () => {
    for (const [w, h] of [[360, 640], [640, 360], [1366, 700]]) {
      const l = L.layout(w, h);
      const s = G.createGame(11);
      const fx = FX.createFx();
      const rand = dice(5);
      const play = person({ interval: 0.3, error: 0.2 }, dice(8));
      G.start(s);
      let most = { particles: 0, floaters: 0, beams: 0, ghosts: 0 };
      for (let i = 0; i < 60 * 240 && s.phase !== 'over' && s.phase !== 'won'; i++) {
        play(G, s, DT);
        G.step(s, DT);
        for (const e of s.events.splice(0)) FX.fxEvent(fx, e, l, rand);
        FX.fxStep(fx, DT, l, rand);
        for (const key of Object.keys(most)) {
          most[key] = Math.max(most[key], fx[key].length);
          assert.ok(fx[key].length <= FX.FX_CAPS[key], `${key}: ${fx[key].length}`);
          assert.ok(finite(fx[key]), `${key} holds a number that is not a number`);
        }
        for (const key of ['shake', 'flash', 'glow', 'comboPop', 'mouth', 'ouch', 'relief', 'bubble']) assert.ok(fx[key] >= 0 && fx[key] <= 1.5, `${key} = ${fx[key]}`);
      }
      assert.ok(most.particles > 20 && most.floaters > 1 && most.beams > 0, JSON.stringify(most));
      // The end leaves confetti or paper falling for a few seconds, and then the lists empty out.
      for (let i = 0; i < 60 * 12; i++) FX.fxStep(fx, DT, l, rand);
      assert.deepEqual([fx.particles.length, fx.floaters.length, fx.beams.length, fx.ghosts.length, fx.banner], [0, 0, 0, 0, null]);
    }
  });

  test('a flood of events is trimmed, not kept', () => {
    const l = L.layout(360, 640);
    const fx = FX.createFx();
    for (let i = 0; i < 5000; i++) {
      FX.fxEvent(fx, { type: 'hit', id: i, piece: 'deadline', kind: i % 3, pos: 0.5, points: 10, combo: i, mult: 5, by: 'maestro', finished: true, order: i % 6 }, l);
      FX.fxEvent(fx, { type: 'land', piece: 'deadline', weight: 3, pile: 3 }, l);
      FX.fxEvent(fx, { type: 'charged' }, l);
    }
    for (const key of Object.keys(FX.FX_CAPS)) assert.ok(fx[key].length <= FX.FX_CAPS[key], key);
  });

  test('time that is not a time does not move the effects', () => {
    const l = L.layout(360, 640);
    const fx = FX.createFx();
    FX.fxEvent(fx, { type: 'land', piece: 'task', weight: 1, pile: 1 }, l);
    const before = JSON.stringify(fx);
    for (const dt of [0, -1, NaN, Infinity, undefined]) FX.fxStep(fx, dt, l);
    assert.equal(JSON.stringify(fx), before);
  });

  test('each bot stands inside its own button', () => {
    for (const [w, h] of [[360, 640], [320, 568], [640, 360], [1366, 700], [2560, 1440]]) {
      const l = L.layout(w, h);
      l.pads.forEach((r, i) => {
        const spot = FX.botSpot(l, i);
        assert.ok(spot.x - l.botR * 1.15 >= r.x && spot.x + l.botR * 1.15 <= r.x + r.w, `${w}x${h}: bot ${i} sideways`);
        assert.ok(spot.y - l.botR * 2.4 >= r.y - 1 && spot.y + 12 <= r.y + r.h, `${w}x${h}: bot ${i}, crown to feet, with room for its name`);
      });
    }
  });
});

describe('the drawing', () => {
  const SCREENS = [[360, 640], [320, 568], [640, 360], [844, 390], [768, 1024], [1366, 700], [2560, 1440], [240, 240]];

  for (const [w, h] of SCREENS) {
    test(`${w}x${h}: a whole game is drawn without one bad call`, () => {
      const c = fakeCanvas();
      const l = L.layout(w, h);
      const s = G.createGame(w * 31 + h);
      const fx = FX.createFx();
      const view = R.createView('en');
      view.keys = w > 1000;
      const play = person({ interval: 0.5, error: 0.15 }, dice(w));
      const draw = () => {
        R.draw(c.ctx, s, l, fx, view, DT);
        assert.equal(c.depth(), 0, 'every save() has its restore()');
        assert.deepEqual(c.problems, []);
      };
      draw(); // the start screen, with the three jobs tied to their bots
      G.start(s);
      const seen = new Set();
      for (let i = 0; i < 60 * 240 && s.phase !== 'over' && s.phase !== 'won'; i++) {
        play(G, s, DT);
        G.step(s, DT);
        for (const e of s.events.splice(0)) {
          FX.fxEvent(fx, e, l);
          seen.add(e.type);
          // Draw the very frame something happens on, and one frame in seven otherwise.
          if (e.type !== 'spawn' && e.type !== 'hit') i -= i % 7;
        }
        FX.fxStep(fx, DT, l);
        view.lang = T.LANGS[Math.floor(i / 600) % 3];
        if (i % 7 === 0) draw();
      }
      for (let i = 0; i < 200; i++) {
        FX.fxStep(fx, DT, l);
        draw();
      }
      for (const type of ['day', 'spawn', 'hit', 'wrong', 'land', 'maestro', 'charged', 'dayEnd']) assert.ok(seen.has(type), `the game drawn had a "${type}"`);
      assert.ok(c.calls() > 100000);
    });
  }

  test('a delivered week and its confetti are drawn too', () => {
    const c = fakeCanvas();
    const l = L.layout(390, 844);
    const s = G.createGame(3);
    const fx = FX.createFx();
    const view = R.createView('pt');
    const play = person({ interval: 0.25, error: 0.01 }, dice(2));
    G.start(s);
    for (let i = 0; i < 60 * 240 && s.phase !== 'won'; i++) {
      play(G, s, DT);
      G.step(s, DT);
      for (const e of s.events.splice(0)) FX.fxEvent(fx, e, l);
      FX.fxStep(fx, DT, l);
      if (i % 20 === 0) R.draw(c.ctx, s, l, fx, view, DT);
    }
    assert.equal(s.phase, 'won');
    for (let i = 0; i < 400; i++) {
      FX.fxStep(fx, DT, l);
      R.draw(c.ctx, s, l, fx, view, DT);
    }
    assert.deepEqual(c.problems, []);
    assert.equal(c.depth(), 0);
  });

  test('what is written on the canvas is in the language chosen', () => {
    for (const lang of T.LANGS) {
      const c = fakeCanvas();
      const l = L.layout(360, 640);
      const s = G.createGame(1);
      const fx = FX.createFx();
      const view = R.createView(lang);
      G.start(s);
      for (const e of s.events.splice(0)) FX.fxEvent(fx, e, l);
      FX.fxStep(fx, 0.3, l);
      R.draw(c.ctx, s, l, fx, view, DT);
      const texts = c.takeTexts();
      for (const key of ['score', 'kind0', 'kind1', 'kind2', 'maestro', 'day0', 'short0', 'short4']) {
        const want = key === 'score' ? T.say(lang, key).toUpperCase() : T.say(lang, key);
        assert.ok(texts.includes(want), `${lang}: "${want}" among ${JSON.stringify(texts)}`);
      }
      assert.ok(texts.includes('0'), 'the score');
    }
  });

  test('a browser that cannot draw rounded rectangles yet is taught to', () => {
    const calls = [];
    const proto = { moveTo: (...a) => calls.push(['moveTo', ...a]), arcTo: (...a) => calls.push(['arcTo', ...a]), closePath: () => calls.push(['closePath']) };
    const c = Object.create(proto);
    R.ensureRoundRect(c);
    c.roundRect(10, 20, 100, 50, 8);
    assert.deepEqual(calls, [['moveTo', 18, 20], ['arcTo', 110, 20, 110, 70, 8], ['arcTo', 110, 70, 10, 70, 8], ['arcTo', 10, 70, 10, 20, 8], ['arcTo', 10, 20, 110, 20, 8], ['closePath']]);
    // A radius larger than the box is cut to fit, the way the real one does.
    calls.length = 0;
    c.roundRect(0, 0, 10, 10, 50);
    assert.deepEqual(calls.filter((x) => x[0] === 'arcTo').map((x) => x[5]), [5, 5, 5, 5]);
    // Four radii: top-left, top-right, bottom-right, bottom-left (the coffee cup of the office bots).
    calls.length = 0;
    c.roundRect(0, 0, 100, 100, [1, 2, 3, 4]);
    assert.deepEqual([calls[0], calls.filter((x) => x[0] === 'arcTo').map((x) => x[5])], [['moveTo', 1, 0], [2, 3, 4, 1]]);
    // Nonsense radii draw a plain rectangle and never throw.
    for (const r of [-5, NaN, undefined, [], [NaN, -1], 'x']) {
      calls.length = 0;
      c.roundRect(0, 0, 10, 10, r);
      assert.ok(calls.flat().every((v) => typeof v === 'string' || Number.isFinite(v)), String(r));
    }
    // A browser that has its own keeps it.
    const own = { roundRect: () => 'native' };
    R.ensureRoundRect(own);
    assert.equal(own.roundRect(), 'native');
  });

  test('the bots are the four of the office, with their colors, and only Maestro wears the crown', () => {
    const view = R.createView('en');
    assert.deepEqual(view.bots.map((b) => [b.def.name, b.def.color, b.def.shape, b.crown]), [
      ['Lupa', '#2ec4b6', 'blob', false],
      ['Byte', '#ffc93c', 'hex', false],
      ['Tinta', '#ff6f91', 'squircle', false],
      ['Maestro', '#6b4eff', 'squircle', true],
    ]);
  });
});

describe('the page', () => {
  const boot = (options) => {
    const page = fakePage(options);
    const game = A.mount(page.win, page.doc);
    assert.ok(game, 'the game started');
    return Object.assign(page, { game });
  };
  /** Presses the right key for the job at the front, as a person looking at the screen would. */
  const answer = (page) => {
    const f = G.front(page.game.state());
    if (f) page.key(['ArrowLeft', 'ArrowDown', 'ArrowRight'][f.kind]);
    return !!f;
  };
  const clean = (page) => {
    assert.deepEqual(page.canvas.problems, []);
    assert.deepEqual(page.network, [], 'nothing left the page');
    assert.deepEqual(page.audio.problems, []);
  };

  test('the page has every element the game looks for, each one only once', () => {
    const { tags } = readPage();
    const ids = tags.map((t) => t.id).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, 'no id twice');
    for (const id of ['field', 'bar', 'lang', 'mute', 'pause', 'title', 'play', 'paused', 'resume', 'restart', 'end', 'end-title', 'end-score', 'end-best', 'end-combo', 'again', 'share', 'link', 'icon']) assert.ok(ids.includes(id), id);
    assert.deepEqual(tags.filter((t) => t.tag === 'BUTTON').filter((t) => !/type="button"/.test(t.attrs)), [], 'every button says it is a button');
  });

  test('it opens on the start screen and does nothing until someone asks', () => {
    const page = boot();
    assert.equal(page.game.screen(), 'title');
    assert.deepEqual([page.el('title').hidden, page.el('paused').hidden, page.el('end').hidden, page.el('pause').hidden], [false, true, true, true]);
    assert.equal(page.focused, 'play');
    page.frames(600);
    assert.equal(page.game.state().phase, 'ready');
    assert.equal(page.game.state().time, 0);
    assert.deepEqual(page.writes, [], 'nothing is kept on the device before the player does something');
    assert.equal(page.audio.made, 0, 'and no sound exists before the first touch or key');
    assert.ok(page.canvas.calls() > 1000, 'the bots are drawn, waiting');
    clean(page);
  });

  test('the texts follow the browser, the address wins over it, and anything else is English', () => {
    const lang = (options) => boot(options).doc.documentElement.lang;
    assert.equal(lang({ languages: ['pt-BR', 'en'] }), 'pt-BR');
    assert.equal(lang({ languages: ['es-AR'] }), 'es');
    assert.equal(lang({ languages: ['fr-FR', 'de'] }), 'en');
    assert.equal(lang({ languages: ['fr-FR', 'es'] }), 'es');
    assert.equal(lang({ languages: ['pt-BR'], search: '?lang=es' }), 'es');
    assert.equal(lang({ languages: ['pt-BR'], search: '?lang=en' }), 'en');
    assert.equal(lang({ languages: ['pt-BR'], search: '?lang=%3Cscript%3E' }), 'pt-BR');
    assert.equal(lang({ languages: ['en'], search: '?lang=pt-BR&lang=es' }), 'pt-BR');
    assert.equal(lang({ languages: [] }), 'en');
  });

  test('every text of the page is filled in, in the language shown, and the button changes it', () => {
    const page = boot({ languages: ['en-US'] });
    for (const lang of ['en', 'es', 'pt', 'en']) {
      const texts = page.texts();
      for (const [key, text] of Object.entries(texts)) assert.equal(text, T.say(lang, key), `${lang}.${key}`);
      for (const [key, text] of Object.entries(page.labels())) assert.equal(text, T.say(lang, key), `${lang}: label ${key}`);
      assert.equal(page.doc.title, T.say(lang, 'pageTitle'));
      assert.equal(page.el('lang').textContent, lang.toUpperCase());
      page.el('lang').click();
    }
    assert.deepEqual(page.writes, [], 'the language is not kept: it follows the browser every time');
    clean(page);
  });

  test('Play starts Monday; the right keys and the right touches score', () => {
    const page = boot();
    page.el('play').click();
    assert.equal(page.game.screen(), 'play');
    assert.equal(page.audio.made, 1, 'the click is what allows sound');
    page.frame();
    assert.deepEqual([page.el('title').hidden, page.el('pause').hidden, page.focused], [true, false, 'field']);
    page.frames(60 * 4);
    const s = page.game.state();
    assert.equal(s.phase, 'play');
    assert.ok(s.pieces.length > 0);
    assert.ok(answer(page));
    assert.equal(s.score, 10);
    page.frames(90);
    // A touch on the bot of the job at the front.
    const l = L.layout(360, 640);
    const pad = l.pads[G.front(s).kind];
    page.touch(pad.x + pad.w / 2, pad.y + pad.h / 2);
    assert.equal(s.score, 20);
    // A touch on the track is not a call.
    page.touch(180, 300);
    assert.deepEqual([s.score, s.wrongs], [20, 0]);
    assert.ok(page.audio.notes > 2);
    clean(page);
  });

  test('keys held down, keys with Ctrl and keys of no use do nothing', () => {
    const page = boot();
    page.key('Enter');
    page.frames(60 * 4);
    const s = page.game.state();
    const kind = G.front(s).kind;
    const wrong = ['ArrowLeft', 'ArrowDown', 'ArrowRight'][(kind + 1) % 3];
    assert.equal(page.key(wrong, { repeat: true }), false);
    assert.equal(page.key(wrong, { ctrlKey: true }), false);
    assert.equal(page.key(wrong, { metaKey: true }), false);
    assert.equal(page.key(wrong, { altKey: true }), false);
    assert.equal(page.key('KeyQ'), false);
    assert.deepEqual([s.wrongs, s.score], [0, 0]);
    assert.equal(page.key(wrong), true, 'a key of the game does not scroll the page');
    assert.equal(s.wrongs, 1);
  });

  test('on the start screen only Enter and space start; the bots’ keys wait', () => {
    const page = boot();
    for (const code of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'KeyP', 'Escape', 'Digit1']) page.key(code);
    assert.equal(page.game.screen(), 'title');
    // Space on a button is the browser's click: the page must not start a second game on top of it.
    page.key('Space', { target: { tagName: 'BUTTON' } });
    assert.equal(page.game.screen(), 'title');
    page.key('Space');
    assert.equal(page.game.screen(), 'play');
  });

  test('pause freezes everything, on the button and on the key, and only the player resumes', () => {
    const page = boot();
    page.el('play').click();
    page.frames(60 * 5);
    answer(page);
    page.frames(30);
    page.key('KeyP');
    assert.equal(page.game.screen(), 'paused');
    page.frame();
    assert.deepEqual([page.el('paused').hidden, page.focused], [false, 'resume']);
    const frozen = JSON.stringify(page.game.state());
    const drawn = page.canvas.calls();
    page.frames(600);
    for (const code of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'Digit4']) page.key(code);
    page.touch(45, 600);
    assert.equal(JSON.stringify(page.game.state()), frozen, 'ten seconds later nothing has moved');
    assert.ok(page.canvas.calls() > drawn, 'the picture is still drawn');
    assert.equal(page.audio.suspended, 1, 'the sound stops with the game');
    page.el('resume').click();
    assert.equal(page.game.screen(), 'play');
    page.frames(10);
    assert.notEqual(JSON.stringify(page.game.state()), frozen);
    page.el('pause').click();
    assert.equal(page.game.screen(), 'paused');
    page.key('Escape');
    assert.equal(page.game.screen(), 'play');
    clean(page);
  });

  test('a hidden tab or a window that lost the keyboard pauses the game, and coming back does not restart it', () => {
    const page = boot();
    page.el('play').click();
    page.frames(60 * 3);
    page.hide(true);
    assert.equal(page.game.screen(), 'paused');
    const frozen = JSON.stringify(page.game.state());
    const drawn = page.canvas.calls();
    page.frames(300, 1000);
    assert.equal(page.canvas.calls(), drawn, 'a hidden tab draws nothing');
    page.hide(false);
    page.frames(300);
    assert.equal(page.game.screen(), 'paused');
    assert.equal(JSON.stringify(page.game.state()), frozen);
    page.el('resume').click();
    page.frames(5);
    page.blur();
    assert.equal(page.game.screen(), 'paused');
    // On the start screen there is nothing to pause.
    const idle = boot();
    idle.blur();
    idle.hide(true);
    idle.hide(false);
    assert.equal(idle.game.screen(), 'title');
  });

  test('a frame that took very long does not jump the game forward', () => {
    const page = boot();
    page.el('play').click();
    page.frame();
    page.frame(60000);
    assert.ok(page.game.state().time <= 0.2, String(page.game.state().time));
  });

  test('left alone, the game ends on Monday: the end screen shows the result and keeps the best score', () => {
    const page = boot({ storage: { 'kodebots.game.best': '120' } });
    page.el('play').click();
    page.frames(60 * 5);
    answer(page);
    page.frames(60 * 30);
    assert.equal(page.game.screen(), 'end');
    assert.deepEqual([page.el('end').hidden, page.el('pause').hidden], [false, true]);
    assert.equal(page.el('end-title').textContent, T.say('en', 'overTitle', { day: 'Monday' }));
    assert.equal(page.el('end-score').textContent, '10');
    assert.equal(page.el('end-best').textContent, 'Best: 120');
    assert.equal(page.el('end-combo').textContent, 'Longest streak: 1');
    assert.deepEqual(page.writes, [], 'a score under the best one changes nothing on the device');
    // The end screen is in the language of the button, like the rest.
    page.el('lang').click();
    assert.equal(page.el('end-title').textContent, T.say('es', 'overTitle', { day: 'Lunes' }));
    assert.equal(page.el('end-best').textContent, 'Récord: 120');
    clean(page);
  });

  test('a new best score is kept, and only the best score and the sound choice are ever written', () => {
    const page = boot({ storage: { 'kodebots.game.best': '5' } });
    page.el('play').click();
    page.frames(60 * 5);
    for (let i = 0; i < 4; i++) {
      answer(page);
      page.frames(80);
    }
    page.key('KeyM');
    page.frames(60 * 30);
    assert.equal(page.game.screen(), 'end');
    const score = page.game.state().score;
    assert.ok(score >= 30);
    assert.equal(page.el('end-best').textContent, 'New best!');
    assert.ok(page.el('end-best').classList.contains('record'));
    assert.deepEqual(page.writes, [['kodebots.game.mute', '1'], ['kodebots.game.best', String(score)]]);
    assert.deepEqual([A.BEST_KEY, A.MUTE_KEY], ['kodebots.game.best', 'kodebots.game.mute']);
    // The next visit starts from what was kept.
    const again = boot({ storage: page.store });
    assert.equal(again.el('mute').getAttribute('aria-pressed'), 'true');
    again.el('play').click();
    again.frames(60 * 40);
    assert.equal(again.el('end-best').textContent, `Best: ${score.toLocaleString('en')}`);
    assert.equal(again.audio.notes, 0, 'muted is silent');
  });

  test('the last frantic key or tap does not skip the end screen', () => {
    const page = boot();
    page.el('play').click();
    for (let i = 0; i < 60 * 30 && page.game.screen() !== 'end'; i++) page.frame();
    assert.equal(page.game.screen(), 'end');
    assert.equal(page.el('again').disabled, true);
    page.key('Enter');
    page.key('Space');
    page.el('again').click();
    assert.equal(page.game.screen(), 'end');
    page.frames(60);
    assert.equal(page.el('again').disabled, false);
    assert.equal(page.focused, 'again');
    page.el('again').click();
    assert.equal(page.game.screen(), 'play');
    assert.deepEqual([page.game.state().score, page.game.state().pile, page.game.state().day], [0, 0, 0], 'a new game starts clean');
    for (let i = 0; i < 60 * 30 && page.game.screen() !== 'end'; i++) page.frame();
    page.key('Enter');
    assert.equal(page.game.screen(), 'end', 'the guard is there on every game, not only the first');
    page.frames(60);
    page.key('Enter');
    assert.equal(page.game.screen(), 'play');
  });

  test('Start over, in the pause, begins a new week', () => {
    const page = boot();
    page.el('play').click();
    page.frames(60 * 12);
    assert.ok(page.game.state().pile > 0);
    page.key('KeyP');
    page.el('restart').click();
    assert.equal(page.game.screen(), 'play');
    assert.deepEqual([page.game.state().pile, page.game.state().time, page.game.state().paused], [0, 0, false]);
  });

  test('a whole week played on the page, on a phone turned twice, never draws a bad frame', () => {
    const page = boot({ languages: ['pt-BR'] });
    const rand = dice(4);
    page.el('play').click();
    let wait = 0;
    for (let i = 0; i < 60 * 260 && page.game.screen() !== 'end'; i++) {
      page.frame();
      wait -= DT;
      const s = page.game.state();
      if (wait <= 0 && s.phase === 'play' && s.lock <= 0) {
        // Maestro is kept for the large jobs: a spreadsheet or the deadline.
        if (s.charge >= 1 && s.pieces[0] && s.pieces[0].type !== 'task') page.key('Space');
        else if (rand() < 0.03) page.key('ArrowLeft');
        else answer(page);
        wait = 0.22;
      }
      if (i === 2000) page.resize(640, 360);
      if (i === 5000) page.resize(360, 640);
      if (page.canvas.problems.length) break;
    }
    clean(page);
    assert.equal(page.game.state().phase, 'won');
    assert.equal(page.el('end-title').textContent, 'Semana entregue!');
    assert.ok(page.game.state().delegated > 10, 'Maestro was called from the keyboard');
    assert.deepEqual(page.writes.map(([key]) => key), ['kodebots.game.best']);
    assert.equal(page.canvas.depth(), 0);
  });

  test('what the device kept is never trusted', () => {
    for (const best of ['NaN', '-40', '1e400', '<img src=x onerror=alert(1)>', '99999999999999999999', '', '12.5']) {
      const page = boot({ storage: { 'kodebots.game.best': best, 'kodebots.game.mute': 'yes' } });
      assert.equal(page.el('mute').getAttribute('aria-pressed'), 'false');
      page.el('play').click();
      page.frames(60 * 30);
      assert.equal(page.el('end-best').textContent, 'Best: 0', best);
      clean(page);
    }
  });

  test('with storage blocked the game still plays, it just forgets', () => {
    const page = boot({ brokenStorage: true });
    page.el('mute').click();
    page.el('play').click();
    page.frames(60 * 30);
    assert.equal(page.game.screen(), 'end');
    assert.deepEqual(page.writes, []);
    clean(page);
  });

  test('with no sound on the device the game plays the same', () => {
    const page = boot({ audio: false });
    page.el('play').click();
    page.frames(60 * 5);
    assert.ok(answer(page));
    page.el('mute').click();
    page.key('KeyP');
    page.key('KeyP');
    page.frames(60 * 30);
    assert.equal(page.game.screen(), 'end');
    clean(page);
  });

  test('the sound button and the M key mute and say so', () => {
    const page = boot();
    const mute = page.el('mute');
    assert.equal(mute.getAttribute('aria-pressed'), 'false');
    mute.click();
    assert.deepEqual([mute.getAttribute('aria-pressed'), mute.classList.contains('off')], ['true', true]);
    page.key('KeyM');
    assert.deepEqual([mute.getAttribute('aria-pressed'), mute.classList.contains('off')], ['false', false]);
    assert.deepEqual(page.writes, [['kodebots.game.mute', '1'], ['kodebots.game.mute', '0']]);
  });

  test('Share hands over the score and a link: the project when the game runs on this computer, the game itself when it is on the web', async () => {
    const finish = (page) => {
      page.el('play').click();
      page.frames(60 * 31);
      page.el('share').click();
      return new Promise((done) => setImmediate(done));
    };
    const local = boot({ share: true });
    assert.equal(local.el('share').hidden, false);
    await finish(local);
    assert.deepEqual(local.shared, [{ text: T.say('en', 'shareText', { score: '0' }), url: 'https://github.com/YellowKode-Academy/KodeBots' }]);
    const hosted = boot({ share: true, host: 'example.org', languages: ['es'] });
    await finish(hosted);
    assert.deepEqual(hosted.shared, [{ text: T.say('es', 'shareText', { score: '0' }), url: 'https://example.org/play/index.html' }]);
    const copy = boot({ clipboard: true });
    await finish(copy);
    assert.deepEqual(copy.copied, [`${T.say('en', 'shareText', { score: '0' })} https://github.com/YellowKode-Academy/KodeBots`]);
    assert.equal(copy.el('share').textContent, 'Copied!');
    copy.frames(120);
    assert.equal(copy.el('share').textContent, 'Share');
    for (const page of [local, hosted, copy]) clean(page);
    assert.equal(A.PROJECT_URL, 'https://github.com/YellowKode-Academy/KodeBots');
  });

  test('where nothing can be shared the button is not offered', () => {
    assert.equal(boot().el('share').hidden, true);
  });

  test('the drawing follows the window when it changes size', () => {
    const page = boot();
    const field = page.el('field');
    assert.deepEqual([field.width, field.height], [720, 1280], 'sharp on a screen with two pixels per point');
    page.resize(640, 360);
    page.frame();
    assert.deepEqual([field.width, field.height], [1280, 720]);
    // A touch lands on the button drawn at the new place.
    page.el('play').click();
    page.frames(60 * 4);
    const s = page.game.state();
    const pad = L.layout(640, 360).pads[G.front(s).kind];
    page.touch(pad.x + pad.w / 2, pad.y + pad.h / 2);
    assert.equal(s.score, 10);
    clean(page);
  });

  test('a page without its canvas does not start, and does not throw', () => {
    const page = fakePage();
    const real = page.doc.getElementById;
    page.doc.getElementById = (id) => (id === 'field' ? null : real(id));
    assert.equal(A.mount(page.win, page.doc), null);
  });
});
