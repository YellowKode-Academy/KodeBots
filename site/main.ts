// The public page of KodeBots. Plain files on a web host: it makes no request to anybody else,
// and keeps only the language the visitor chose, on their device.
import teams from 'virtual:teams';
import { langOf, pickLang, type Lang } from '../game/texts';
import { makeDef, mountAvatar } from '../src/bot';
import { mountStage } from './stage';
import { TEXTS, type Key } from './texts';
import './style.css';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const KEPT = 'kodebots.site.lang';
const WALLS = ['01-night-shift', '02-oops', '03-found-a-bug', '04-spare-gear', '05-wrong-notes', '06-peek', '07-after-the-deadline', '08-calm', '09-rain'];

const kept = () => {
  try {
    return localStorage.getItem(KEPT);
  } catch {
    return null; // storage turned off: the page works without it
  }
};
let lang: Lang = pickLang([new URLSearchParams(location.search).get('lang'), kept(), ...(navigator.languages ?? [])]);
const text = (key: Key) => TEXTS[lang][key];

function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids);
  return el;
}

const stage = mountStage({ hero: $('hero'), canvas: $<HTMLCanvasElement>('stage'), floor: $('floor'), bubbles: $('bubbles'), live: $('live'), text });
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-play]')) b.onclick = () => stage.run(Number(b.dataset.play));

// Films: one screen, and the reel beside it chooses what is on.
const screen = $<HTMLVideoElement>('screen');
const reel = [...document.querySelectorAll<HTMLButtonElement>('[data-film]')];
for (const b of reel) {
  b.onclick = () => {
    for (const o of reel) o.setAttribute('aria-pressed', String(o === b));
    screen.poster = `./media/${b.dataset.film}.jpg`;
    screen.src = `./media/${b.dataset.film}.mp4`;
    screen.setAttribute('aria-label', b.querySelector('strong')!.textContent!);
    screen.scrollIntoView({ block: 'nearest' });
    void screen.play().catch(() => {}); // a browser that wants another click shows its own button
  };
}
// One sound at a time.
const videos = [...document.querySelectorAll('video')];
for (const v of videos) v.addEventListener('play', () => videos.forEach((o) => o !== v && o.pause()));

let team = 0;
function drawTeams() {
  const list = teams[lang];
  $('picks').replaceChildren(
    ...list.map((t, i) => {
      const b = make('button', { type: 'button' }, make('span', { ariaHidden: 'true' }, t.icon), ` ${t.name}`);
      b.setAttribute('aria-pressed', String(i === team));
      b.onclick = () => {
        team = i;
        for (const [n, o] of [...$('picks').children].entries()) o.setAttribute('aria-pressed', String(n === i));
        drawCrew();
      };
      return b;
    }),
  );
  drawCrew();
}
function drawCrew() {
  const t = teams[lang][team];
  $('crew').replaceChildren(
    make('p', {}, t.description),
    make(
      'ul',
      {},
      ...t.bots.map((b) => {
        const canvas = make('canvas', { ariaHidden: 'true' });
        const bot = mountAvatar(canvas, makeDef({ id: b.name, name: b.name, role: b.role, color: b.color, shape: b.shape }));
        bot.crown = b.boss;
        canvas.onpointerenter = () => bot.hop();
        return make('li', {}, canvas, make('strong', {}, b.name), make('span', {}, b.role), ...(b.boss ? [make('em', {}, text('teamBoss'))] : []));
      }),
    ),
  );
}

function drawWalls() {
  $('walls').replaceChildren(
    ...WALLS.map((id, i) => {
      const name = text(`w${i + 1}` as Key);
      const link = (kind: 'desktop' | 'phone', size: string) => {
        const a = make('a', { href: `./media/wall/${id}-${kind}-${size}.jpg`, download: `kodebots-${id}-${kind}.jpg` }, text(kind));
        a.setAttribute('aria-label', `${name}: ${text(kind)}`);
        return a;
      };
      return make('li', {}, make('img', { src: `./media/thumb/${id}.jpg`, alt: '', loading: 'lazy', width: 800, height: 450 }), make('div', {}, make('strong', {}, name), link('desktop', '3840x2160'), link('phone', '2160x3840')));
    }),
  );
}

$('poster').onclick = $('play').onclick = () => {
  const frame = make('iframe', { src: `./game/?lang=${lang}`, title: text('gameTitle'), allow: 'fullscreen' });
  $('arcade').replaceChildren(frame);
  $('game').classList.add('on');
  frame.onload = () => frame.contentWindow?.focus();
  frame.scrollIntoView({ block: 'center' });
};

function speak(next: Lang) {
  lang = next;
  document.documentElement.lang = next === 'pt' ? 'pt-BR' : next;
  document.title = text('title');
  for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = text(el.dataset.t as Key);
  for (const el of document.querySelectorAll<HTMLImageElement>('[data-a]')) el.alt = text(el.dataset.a as Key);
  for (const el of document.querySelectorAll<HTMLElement>('[data-l]')) el.setAttribute('aria-label', text(el.dataset.l as Key));
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === next));
  $<HTMLAnchorElement>('full').href = `./game/?lang=${next}`;
  stage.hush();
  drawTeams();
  drawWalls();
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
  b.onclick = () => {
    speak(langOf(b.dataset.lang)!);
    try {
      localStorage.setItem(KEPT, lang);
    } catch {
      // same as above
    }
  };
}
speak(lang);
