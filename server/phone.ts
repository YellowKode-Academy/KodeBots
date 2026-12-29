/**
 * The phone page: a second, tiny door that answers on the home network so the owner can approve
 * or deny what the bots ask for from a phone and, when the owner also switched that on, ask a bot
 * for a task and read the result. It is off until the owner switches it on, it knows one page and
 * a handful of calls, and every one of them needs the secret that is in the address.
 * Nothing else of KodeBots can be reached through it.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import os from 'node:os';
import { BODY_MAX, PHONE_TASK_ID, type PhoneTaskState } from './phone-tasks';

export interface PhoneItem {
  id: string;
  who: string;
  title: string;
  detail: string;
  yes: string;
  no: string;
}

/** A task asked from the phone, as the phone sees it. */
export interface PhoneTaskView {
  id: string;
  /** The bot's name. */
  bot: string;
  task: string;
  state: PhoneTaskState;
  at: number;
  ended: number;
  /** The answer, or why there is none. In the list only its beginning; `more` says there is more to read. */
  result: string;
  more: boolean;
  /** For a task that needs the owner: whether the answer can be given on this page or only at the computer, or was given already. */
  needs: '' | 'here' | 'computer' | 'answered';
}

export interface PhoneTasksView {
  /** How many requests for an access wait for the owner at the computer. This page does not show them, only that they are there. */
  atComputer: number;
  /** A window of KodeBots is open on the computer to take the tasks. */
  open: boolean;
  /** Most characters a task may have. */
  max: number;
  bots: { id: string; name: string; role: string }[];
  tasks: PhoneTaskView[];
}

/** Why a task was not accepted. The page has a sentence for each. */
export type PhoneAskError = 'empty' | 'long' | 'bot' | 'claude' | 'full' | 'hour' | 'needs';
const ASK_STATUS: Record<PhoneAskError, number> = { empty: 400, long: 413, bot: 404, claude: 409, full: 429, hour: 429, needs: 429 };

export interface PhoneTexts {
  lang: string;
  title: string;
  empty: string;
  hint: string;
  done: string;
  gone: string;
  offline: string;
  /** Said when the address of the page stopped working: a new one was made at the computer. */
  moved: string;
  /** The part of the page that asks a bot for a task. */
  tasks: {
    title: string;
    who: string;
    what: string;
    example: string;
    send: string;
    sending: string;
    sent: string;
    /** Said instead of `sent` while no window is open to take the task. */
    sentClosed: string;
    closed: string;
    /** Said when the owner turned the tasks off with the page open. */
    off: string;
    mine: string;
    none: string;
    read: string;
    less: string;
    noAnswer: string;
    needsHere: string;
    needsComputer: string;
    /** The yes was given and the run that carries it out has not begun. */
    needsAnswered: string;
    /** One access waits at the computer; and several, with {n} for how many. */
    atComputer: string;
    atComputerMany: string;
    states: Record<PhoneTaskState, string>;
    errors: Record<PhoneAskError | 'other', string>;
  };
}

export interface PhoneHost {
  /** What waits for the owner right now and may be answered on the phone. */
  list(): Promise<PhoneItem[]>;
  /** Records the owner's answer. False when the request is no longer waiting, or is one that is only answered at the computer. */
  answer(id: string, yes: boolean): Promise<boolean>;
  /** Fixed texts of the page, in the owner's language. */
  texts(): PhoneTexts;
  /** True once the owner turned on sending tasks from the phone. While false, none of the calls about tasks exists. */
  sending(): Promise<boolean>;
  /** The bots that can be asked and the tasks asked from the phone. Null while the owner has not turned sending tasks on. */
  tasks(): Promise<PhoneTasksView | null>;
  /** One task with its whole result. Null when there is none, or while sending tasks is off. */
  task(id: string): Promise<PhoneTaskView | null>;
  /** Leaves a task for a bot. Null while sending tasks is off. */
  ask(bot: string, task: string): Promise<{ id: string } | { error: PhoneAskError } | null>;
}

/** The address of this computer on the home network, or '' when it is on none. */
export function lanAddress(): string {
  const found: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) found.push(a.address);
  const home = (ip: string) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  return found.find(home) ?? found[0] ?? '';
}

export const newToken = () => randomBytes(16).toString('hex');

// Both sides are hashed first: the comparison takes the same time whatever was sent, and a text
// of another length or with letters outside ASCII cannot make it throw.
const digest = (text: string) => createHash('sha256').update(text, 'utf8').digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const STYLE = `
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;font:16px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f2fb;color:#1d1a33}
header{padding:18px 16px 6px;font-weight:800;font-size:20px;color:#6b4eff}
main{padding:8px 12px 40px;max-width:560px;margin:0 auto}
.card{background:#fff;border-radius:16px;padding:16px;margin:12px 0;box-shadow:0 2px 10px #1d1a3318;border-left:6px solid #ffb020}
.who{font-size:13px;font-weight:700;color:#8a5a00;text-transform:uppercase;letter-spacing:.03em}
h2{font-size:18px;margin:6px 0 8px}p{margin:0 0 14px;white-space:pre-wrap;overflow-wrap:anywhere}
.row{display:flex;gap:10px}button{flex:1;font:inherit;font-weight:700;padding:14px 10px;border-radius:12px;border:2px solid #d9d4f0;background:#fff;color:#1d1a33}
button.yes{background:#6b4eff;border-color:#6b4eff;color:#fff}button:disabled{opacity:.5}
.muted{color:#6c688a;text-align:center;padding:28px 12px}.note{font-size:13px;color:#6c688a;text-align:center}
section{margin:18px 0 0}section>h2{margin:0 4px 10px}
#ask{background:#fff;border-radius:16px;padding:16px;box-shadow:0 2px 10px #1d1a3318}
label{display:block;font-size:14px;font-weight:700;margin:12px 0 6px}
select,textarea{display:block;width:100%;font:inherit;color:inherit;background:#fff;border:2px solid #d9d4f0;border-radius:12px;padding:12px}
select{min-height:50px}textarea{min-height:120px;resize:vertical}
select:focus,textarea:focus,button:focus-visible{outline:3px solid #b9a9ff;outline-offset:1px}
.count{font-size:12px;color:#6c688a;text-align:right;margin:4px 2px 10px}
.wide{display:block;width:100%;min-height:52px}
.say{margin:12px 0 0;font-size:14px;color:#2b6a3c}.say.bad{color:#a3261c}.say:empty{display:none}
.warn{background:#fff4dc;border-radius:12px;padding:12px;font-size:14px;color:#6b4500;margin:0 0 4px}
main>.warn{margin:12px 0;font-size:15px}
.task{border-left-color:#d9d4f0}.task.working{border-left-color:#6b4eff}.task.done{border-left-color:#2fa55a}.task.failed{border-left-color:#d8443a}.task.needs{border-left-color:#ffb020}
.head{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:0 0 8px}
.chip{font-size:12px;font-weight:800;padding:3px 10px;border-radius:999px;background:#efecff;color:#4a35c9}
.done .chip{background:#e2f5e8;color:#1d6b38}.failed .chip{background:#fde6e4;color:#9c2118}.needs .chip{background:#fff0cf;color:#7a4d00}
.meta{font-size:13px;color:#6c688a}
.asked{font-weight:700;margin:0 0 10px;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.hint{font-size:14px;color:#6c688a;margin:0 0 10px}
.md{border-top:1px solid #eeebfa;padding-top:10px;overflow-wrap:anywhere}.md p{margin:0 0 10px}.md h3{font-size:16px;margin:12px 0 6px}
.md ul{margin:0 0 10px;padding-left:20px}.md li{margin:0 0 4px}
.md pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f7f6ff;border-radius:10px;padding:10px;font-size:13px;margin:0 0 10px}
.md code{background:#f1effc;border-radius:6px;padding:1px 5px;font-size:.92em}
button.more{display:block;width:100%;min-height:48px;margin-top:4px;color:#4a35c9}
`;

/**
 * The script of the page. Written raw, so a backslash here is a backslash there; it holds no
 * backtick and no dollar sign before a brace. Everything a bot or a person wrote reaches the
 * page as data and is placed with textContent: no text ever becomes markup.
 */
const SCRIPT = String.raw`
const base=location.pathname.replace(/\/$/,'');
const $=(id)=>document.getElementById(id);
const list=$('list'),note=$('note'),stop=$('stop'),off=$('off'),there=$('there');
const ask=$('ask'),mine=$('mine'),who=$('who'),what=$('what'),send=$('send'),sayEl=$('say'),count=$('count'),closed=$('closed');
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
let busy=false,tasksOn=false,listKey='',gone=false,timer=0,isOpen=true,fails=0,sentId='',sentAt=0;
// The address stopped working: a new one was made at the computer. Asking again would only count
// as guessing, so the page stops and says where the new code is.
function moved(){
  if(gone)return;gone=true;clearInterval(timer);
  list.replaceChildren();ask.hidden=true;mine.hidden=true;off.hidden=true;there.hidden=true;note.textContent='';
  stop.textContent=T.moved;stop.hidden=false;
}
async function answer(id,yes,card){
  busy=true;for(const b of card.querySelectorAll('button'))b.disabled=true;
  try{const r=await fetch(base+'/answer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,yes})});
    if(r.status===404){busy=false;return moved()}
    note.textContent=r.ok?T.done:T.gone}catch{note.textContent=T.offline}
  busy=false;listKey='';load();
}
async function load(){
  if(busy||gone)return;
  try{
    const r=await fetch(base+'/list',{cache:'no-store'});
    if(r.status===404)return moved();
    if(gone)return;if(!r.ok)throw 0;
    const items=await r.json();
    // Drawn again only when something changed: a card must not move under the finger.
    const key=JSON.stringify([items,tasksOn]);
    if(key!==listKey){listKey=key;list.replaceChildren(...(items.length?items.map(it=>{
      const card=el('div','card');const row=el('div','row');
      const yes=el('button','yes',it.yes),no=el('button','',it.no);
      yes.onclick=()=>answer(it.id,true,card);no.onclick=()=>answer(it.id,false,card);
      row.append(yes,no);card.append(el('div','who',it.who),el('h2','',it.title),el('p','',it.detail),row);return card;
    }):tasksOn?[]:[el('div','muted',T.empty)]))}
    if(note.textContent===T.offline&&fails<LOST)note.textContent='';
    if(!items.length&&!note.textContent)note.textContent=T.hint;
  }catch{if(!gone)note.textContent=T.offline}
}

// ----- asking a bot for a task -----
let max=2000,botsKey='',drawn='',last=[],sending=false;
const whole=new Map(),opened=new Set();
const stamp=(it)=>it.id+':'+it.state+':'+it.ended;
const say=(text,bad)=>{sayEl.textContent=text;sayEl.className=bad?'say bad':'say'};
// "Task sent" is about one task: it goes when that task leaves the line, or after a short while.
const SENT_MS=30000;
function sentOver(){
  if(!sentId)return;
  const it=last.find(x=>x.id===sentId),age=Date.now()-sentAt;
  // A reading that began before the task was accepted does not have it yet: that is not the task leaving.
  if(it?it.state==='waiting'&&age<SENT_MS:age<10000)return;
  sentId='';if(sayEl.textContent===T.tasks.sent||sayEl.textContent===T.tasks.sentClosed)say('',false);
}
const counted=()=>{count.textContent=what.value.length+' / '+max};
function when(at){
  try{
    const d=new Date(at),time=d.toLocaleTimeString(T.lang,{hour:'2-digit',minute:'2-digit'});
    return d.toDateString()===new Date().toDateString()?time:d.toLocaleDateString(T.lang,{day:'2-digit',month:'2-digit'})+' '+time;
  }catch{return ''}
}
// Bold and code inside a line. The pieces are text nodes and elements made here, never markup.
function inline(node,text){
  let at=0;
  for(const m of text.matchAll(/\*\*([^*]+)\*\*|\x60([^\x60]+)\x60/g)){
    node.append(text.slice(at,m.index),el(m[1]!==undefined?'strong':'code','',m[1]!==undefined?m[1]:m[2]));
    at=m.index+m[0].length;
  }
  node.append(text.slice(at));
  return node;
}
// The answer of a bot is Markdown: titles, lists, bold and code are shown as such, the rest as written.
function rich(text){
  const box=el('div','md');let ul=null,pre=null;
  for(const line of String(text).split('\n')){
    if(/^\s*\x60\x60\x60/.test(line)){if(pre)pre=null;else{pre=el('pre');box.append(pre)}ul=null;continue}
    if(pre){pre.append(line+'\n');continue}
    const h=/^#{1,6}\s+(.*)$/.exec(line),li=/^\s*[-*•]\s+(.*)$/.exec(line);
    if(h){ul=null;box.append(inline(el('h3'),h[1]))}
    else if(li){if(!ul){ul=el('ul');box.append(ul)}ul.append(inline(el('li'),li[1]))}
    else if(!line.trim())ul=null;
    else{ul=null;box.append(inline(el('p'),line))}
  }
  return box;
}
function card(it){
  const st=has(T.tasks.states,it.state)?it.state:'waiting',k=stamp(it);
  const c=el('div','card task '+st),head=el('div','head');
  head.append(el('span','chip',T.tasks.states[st]),el('span','meta',it.bot+' · '+when(it.at)));
  c.append(head,el('p','asked',it.task));
  if(st==='needs')c.append(el('p','hint',it.needs==='here'?T.tasks.needsHere:it.needs==='answered'?T.tasks.needsAnswered:T.tasks.needsComputer));
  const open=opened.has(k)&&whole.has(k),text=open?whole.get(k):it.result;
  if(text)c.append(rich(it.more&&!open?text+'…':text));
  else if(st==='done')c.append(el('p','hint',T.tasks.noAnswer));
  if(it.more){const b=el('button','more',open?T.tasks.less:T.tasks.read);b.onclick=()=>toggle(it);c.append(b)}
  return c;
}
function draw(){
  const key=JSON.stringify([last,[...opened]]);
  if(key===drawn)return;drawn=key;
  mine.replaceChildren(el('h2','',T.tasks.mine),...(last.length?last.map(card):[el('p','hint',T.tasks.none)]));
}
async function toggle(it){
  const k=stamp(it);
  if(opened.has(k)){opened.delete(k);return draw()}
  if(!whole.has(k)){
    try{const r=await fetch(base+'/tasks/'+it.id,{cache:'no-store'});if(!r.ok)throw 0;whole.set(k,String((await r.json()).result||''))}
    catch{return say(T.offline,true)}
  }
  opened.add(k);draw();
}
function turn(on){
  if(gone||on===tasksOn)return;
  // Turned off at the computer with the page open: the form does not go away without a word.
  off.hidden=on;if(!on)there.hidden=true;
  tasksOn=on;ask.hidden=!on;mine.hidden=!on;load();
}
// One reading that failed says nothing about the switch at the computer: the page stays as it is.
// After a few in a row the computer is not answering, and the page says that.
const LOST=3;
function lost(){if(++fails>=LOST&&!gone)note.textContent=T.offline}
async function loadTasks(){
  if(gone)return;
  let r,v;
  try{r=await fetch(base+'/tasks',{cache:'no-store'})}catch{return lost()}
  // Only "not there" means the owner has this turned off: the page goes back to approvals only.
  if(r.status===404){fails=0;return turn(false)}
  if(r.status!==200)return lost();
  try{v=await r.json()}catch{return lost()}
  if(gone)return;
  fails=0;
  // Accesses are answered at the computer: the page says how many wait there, so the owner knows to go.
  const n=Number(v.atComputer)||0;
  there.textContent=n===1?T.tasks.atComputer:T.tasks.atComputerMany.split('{n}').join(String(n));there.hidden=n<1;
  max=v.max;what.maxLength=max;counted();
  isOpen=!!v.open;closed.hidden=isOpen;
  const bk=JSON.stringify(v.bots);
  if(bk!==botsKey){
    botsKey=bk;const keep=who.value;
    who.replaceChildren(...v.bots.map(b=>{const o=el('option','',b.role?b.name+' · '+b.role:b.name);o.value=b.id;return o}));
    if(v.bots.some(b=>b.id===keep))who.value=keep;
  }
  last=v.tasks;turn(true);draw();sentOver();
}
send.onclick=async()=>{
  if(sending)return;
  const text=what.value.trim();let made='';
  if(!text)return say(T.tasks.errors.empty,true);
  sending=true;send.disabled=true;send.textContent=T.tasks.sending;sentId='';
  try{
    const r=await fetch(base+'/tasks',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({bot:who.value,task:text})});
    if(r.ok){
      what.value='';counted();say(isOpen?T.tasks.sent:T.tasks.sentClosed,false);
      // Remembered after the reading below, which is the first to show the new task in the line.
      try{made=String((await r.json()).id||'')}catch{}
    }
    else{let code='';try{code=String((await r.json()).error)}catch{}
      // Not there any more, with no word from the server: turned off, or the address changed. The next
      // reading says which; "try again" would be untrue.
      if(r.status===404&&!has(T.tasks.errors,code)){say('',false);load()}
      else say(has(T.tasks.errors,code)?T.tasks.errors[code]:T.tasks.errors.other,true)}
  }catch{say(T.offline,true)}
  sending=false;send.disabled=false;send.textContent=T.tasks.send;
  if(made){sentId=made;sentAt=Date.now()}
  loadTasks();
};
what.oninput=counted;
$('asktitle').textContent=T.tasks.title;$('wholabel').textContent=T.tasks.who;$('whatlabel').textContent=T.tasks.what;
what.placeholder=T.tasks.example;send.textContent=T.tasks.send;closed.textContent=T.tasks.closed;off.textContent=T.tasks.off;
document.title=T.title;load();loadTasks();timer=setInterval(()=>{load();loadTasks()},3000);
`;

function page(texts: PhoneTexts, nonce: string) {
  // The texts go in as data and are written with textContent: nothing a bot wrote becomes markup.
  return `<!doctype html><html lang="${esc(texts.lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>KodeBots</title>
<style>${STYLE}</style></head><body><header>KodeBots</header><main><p class="warn" id="stop" hidden></p><div id="list"></div>
<p class="warn" id="there" hidden></p><p class="warn" id="off" hidden></p>
<section id="ask" hidden><h2 id="asktitle"></h2><p class="warn" id="closed" hidden></p>
<label for="who" id="wholabel"></label><select id="who"></select>
<label for="what" id="whatlabel"></label><textarea id="what" rows="4"></textarea><div class="count" id="count"></div>
<button class="yes wide" id="send" type="button"></button><p class="say" id="say" role="status"></p></section>
<section id="mine" hidden></section>
<p class="note" id="note"></p></main>
<script nonce="${nonce}">
const T=${JSON.stringify(texts).replace(/</g, '\\u003c')};
${SCRIPT}</script></body></html>`;
}

/** Most bytes of a body that is too large that are still read, only to be thrown away. */
const DRAIN_MAX = 1_000_000;

/** Most things one address may send in a minute: answers and tasks together. */
const POSTS_A_MINUTE = 30;

/**
 * What a POST of the page carries, or the status that refuses it. Only the page this door served
 * may send: another site open on the phone cannot, and neither can a form or a plain-text body,
 * which is what a foreign page can send without the browser asking first.
 */
async function posted(req: IncomingMessage, max: number): Promise<{ body: unknown } | number> {
  const origin = req.headers.origin;
  if (origin !== undefined && (() => { try { return new URL(origin).host !== req.headers.host; } catch { return true; } })()) return 403;
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin') return 403;
  if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) return 415;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    // What is over the limit is read and thrown away, so the refusal arrives instead of a broken
    // connection. Up to a point: nobody sends this much to a phone page by accident.
    if (size <= max) chunks.push(chunk as Buffer);
    if (size > DRAIN_MAX) break;
  }
  if (size > max) return 413;
  try {
    return { body: JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown };
  } catch {
    return 400;
  }
}

export class PhoneDoor {
  private server: http.Server | null = null;
  private token = '';
  private port = 0;
  /** Wrong secrets tried, by the address they came from. */
  private misses = new Map<string, { n: number; since: number }>();
  /** Things sent in the last minute, by the address they came from. */
  private posts = new Map<string, { n: number; since: number }>();

  constructor(private readonly host: PhoneHost) {}

  running() {
    return !!this.server;
  }

  /** The secret of the address while the door is open, so the server can hide it wherever a bot repeats it. */
  secret() {
    return this.server ? this.token : '';
  }

  /** The address to open on the phone, or '' when the door is closed or there is no home network. */
  url() {
    const ip = process.env.KODEBOTS_PHONE_HOST === '127.0.0.1' ? '127.0.0.1' : lanAddress();
    return this.server && ip ? `http://${ip}:${this.port}/p/${this.token}` : '';
  }

  /** Opens the door on the given port (0 for any free one). Returns the port in use. */
  async open(token: string, port: number): Promise<number> {
    await this.close();
    this.token = token;
    // A door that opens again starts clean: the pause belongs to the door that was guessed at.
    this.misses.clear();
    this.posts.clear();
    const server = http.createServer((req, res) => {
      this.handle(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
    });
    // A phone sends a few short requests: one that drags on is not a phone.
    server.headersTimeout = 15_000;
    server.requestTimeout = 30_000;
    // The home network by default. A test (or a cautious owner) can keep it on this computer only.
    const bind = process.env.KODEBOTS_PHONE_HOST === '127.0.0.1' ? '127.0.0.1' : '0.0.0.0';
    const listen = (p: number) =>
      new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(p, bind, () => {
          server.off('error', reject);
          resolve();
        });
      });
    // The remembered port may be taken by now: any free one will do, and the address shown follows it.
    await listen(port).catch(() => listen(0));
    this.server = server;
    this.port = (server.address() as { port: number }).port;
    return this.port;
  }

  close() {
    const server = this.server;
    this.server = null;
    return new Promise<void>((resolve) => {
      if (!server) return resolve();
      server.close(() => resolve());
      server.closeAllConnections?.();
    });
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const from = req.socket.remoteAddress ?? '';
    const head = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' };
    const plain = (status: number) => {
      // After a body that was too large the connection is not reused: what is left of it is not a new request.
      res.writeHead(status, { ...head, 'Content-Type': 'text/plain; charset=utf-8', ...(status === 413 ? { Connection: 'close' } : {}) });
      res.end();
    };
    const parts = (req.url ?? '').split('?')[0].split('/').filter(Boolean);
    const named = parts[0] === 'p' && !!parts[1];
    if (!named || !same(parts[1], this.token)) {
      // Someone guessing the secret gets a pause after a few tries. The pause is for wrong guesses
      // only: whoever holds the right address is never shut out by the guesses of another device
      // behind the same router, nor by their own page still open on an address that was changed.
      const miss = this.misses.get(from);
      if (miss && Date.now() - miss.since > 600_000) this.misses.delete(from);
      else if (miss && miss.n >= 10) return plain(429);
      // Only a wrong secret is a guess: a phone asking for /favicon.ico on its own is not one.
      if (named) {
        const now = this.misses.get(from) ?? { n: 0, since: Date.now() };
        this.misses.set(from, { n: now.n + 1, since: now.since });
        if (this.misses.size > 500) this.misses.clear();
      }
      return plain(404);
    }
    // One task is read by its id, one step further in than anything else.
    if (parts.length > (parts[2] === 'tasks' ? 4 : 3)) return plain(404);
    const what = parts[2] ?? '';
    if (req.method === 'GET' && what === '') {
      const nonce = randomBytes(12).toString('base64');
      res.writeHead(200, { ...head, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'` });
      return void res.end(page(this.host.texts(), nonce));
    }
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { ...head, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'POST') {
      // A page sends something now and then. Whoever sends without stop waits, before anything is read or kept.
      const sent = this.posts.get(from);
      const now = Date.now();
      if (!sent || now - sent.since > 60_000) this.posts.set(from, { n: 1, since: now });
      else if (++sent.n > POSTS_A_MINUTE) return plain(429);
      if (this.posts.size > 500) this.posts.clear();
    }
    if (req.method === 'GET' && what === 'list') return json(200, await this.host.list());
    if (req.method === 'POST' && what === 'answer') {
      const got = await posted(req, 2000);
      if (typeof got === 'number') return plain(got);
      const body = got.body as { id?: unknown; yes?: unknown } | null;
      if (typeof body?.id !== 'string' || typeof body.yes !== 'boolean') return plain(400);
      return json((await this.host.answer(body.id, body.yes)) ? 200 : 409, {});
    }
    if (what === 'tasks') {
      const id = parts[3];
      if (req.method === 'GET' && id === undefined) {
        // With sending tasks off this call does not exist, like any other address the door does not know.
        const view = await this.host.tasks();
        return view ? json(200, view) : plain(404);
      }
      if (req.method === 'GET') {
        const one = PHONE_TASK_ID.test(id) ? await this.host.task(id) : null;
        return one ? json(200, one) : plain(404);
      }
      if (req.method === 'POST' && id === undefined) {
        if (!(await this.host.sending())) return plain(404);
        const got = await posted(req, BODY_MAX);
        if (typeof got === 'number') return plain(got);
        // Exactly a bot and a text, both written out: nothing else is read from what a phone sends.
        const body = got.body as { bot?: unknown; task?: unknown } | null;
        if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.bot !== 'string' || typeof body.task !== 'string' || Object.keys(body).length !== 2) return plain(400);
        const made = await this.host.ask(body.bot, body.task);
        if (!made) return plain(404);
        return 'error' in made ? json(ASK_STATUS[made.error], { error: made.error }) : json(200, { id: made.id });
      }
    }
    return plain(404);
  }
}
