/**
 * The phone page: a second, tiny door that answers on the home network so the owner can approve
 * or deny what the bots ask for from a phone. It is off until the owner switches it on, it knows
 * one page and two calls, and every one of them needs the secret that is in the address.
 * Nothing else of KodeBots can be reached through it.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import os from 'node:os';

export interface PhoneItem {
  id: string;
  who: string;
  title: string;
  detail: string;
  yes: string;
  no: string;
}

export interface PhoneHost {
  /** What waits for the owner right now. */
  list(): Promise<PhoneItem[]>;
  /** Records the owner's answer. False when the request is no longer waiting. */
  answer(id: string, yes: boolean): Promise<boolean>;
  /** Fixed texts of the page, in the owner's language. */
  texts(): { lang: string; title: string; empty: string; hint: string; done: string; gone: string; offline: string };
}

/** The address of this computer on the home network, or '' when it is on none. */
export function lanAddress(): string {
  const found: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) found.push(a.address);
  const home = (ip: string) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  return found.find(home) ?? found[0] ?? '';
}

export const newToken = () => randomBytes(16).toString('hex');

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(texts: ReturnType<PhoneHost['texts']>, nonce: string) {
  // The texts go in as data and are written with textContent: nothing a bot wrote becomes markup.
  return `<!doctype html><html lang="${esc(texts.lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>KodeBots</title>
<style>
*{box-sizing:border-box}body{margin:0;font:16px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f2fb;color:#1d1a33}
header{padding:18px 16px 6px;font-weight:800;font-size:20px;color:#6b4eff}
main{padding:8px 12px 40px;max-width:560px;margin:0 auto}
.card{background:#fff;border-radius:16px;padding:16px;margin:12px 0;box-shadow:0 2px 10px #1d1a3318;border-left:6px solid #ffb020}
.who{font-size:13px;font-weight:700;color:#8a5a00;text-transform:uppercase;letter-spacing:.03em}
h2{font-size:18px;margin:6px 0 8px}p{margin:0 0 14px;white-space:pre-wrap;overflow-wrap:anywhere}
.row{display:flex;gap:10px}button{flex:1;font:inherit;font-weight:700;padding:14px 10px;border-radius:12px;border:2px solid #d9d4f0;background:#fff;color:#1d1a33}
button.yes{background:#6b4eff;border-color:#6b4eff;color:#fff}button:disabled{opacity:.5}
.muted{color:#6c688a;text-align:center;padding:28px 12px}.note{font-size:13px;color:#6c688a;text-align:center}
</style></head><body><header>KodeBots</header><main><div id="list"></div><p class="note" id="note"></p></main>
<script nonce="${nonce}">
const T=${JSON.stringify(texts).replace(/</g, '\\u003c')};
const base=location.pathname.replace(/\\/$/,'');
const list=document.getElementById('list'),note=document.getElementById('note');
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
let busy=false;
async function answer(id,yes,card){
  busy=true;for(const b of card.querySelectorAll('button'))b.disabled=true;
  try{const r=await fetch(base+'/answer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,yes})});
    note.textContent=r.ok?T.done:T.gone}catch{note.textContent=T.offline}
  busy=false;load();
}
async function load(){
  if(busy)return;
  try{
    const r=await fetch(base+'/list',{cache:'no-store'});if(!r.ok)throw 0;
    const items=await r.json();
    list.replaceChildren(...(items.length?items.map(it=>{
      const card=el('div','card');const row=el('div','row');
      const yes=el('button','yes',it.yes),no=el('button','',it.no);
      yes.onclick=()=>answer(it.id,true,card);no.onclick=()=>answer(it.id,false,card);
      row.append(yes,no);card.append(el('div','who',it.who),el('h2','',it.title),el('p','',it.detail),row);return card;
    }):[el('div','muted',T.empty)]));
    if(!items.length&&!note.textContent)note.textContent=T.hint;
  }catch{note.textContent=T.offline}
}
document.title=T.title;load();setInterval(load,3000);
</script></body></html>`;
}

export class PhoneDoor {
  private server: http.Server | null = null;
  private token = '';
  private port = 0;
  /** Wrong secrets tried, by the address they came from. */
  private misses = new Map<string, { n: number; since: number }>();

  constructor(private readonly host: PhoneHost) {}

  running() {
    return !!this.server;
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
    const server = http.createServer((req, res) => {
      this.handle(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
    });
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
      res.writeHead(status, { ...head, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end();
    };
    // Someone guessing the secret gets a pause after a few tries.
    const miss = this.misses.get(from);
    if (miss && Date.now() - miss.since > 600_000) this.misses.delete(from);
    else if (miss && miss.n >= 10) return plain(429);

    const parts = (req.url ?? '').split('?')[0].split('/').filter(Boolean);
    if (parts[0] !== 'p' || !parts[1] || !same(parts[1], this.token) || parts.length > 3) {
      // Only a wrong secret is a guess. A phone asking for /favicon.ico on its own must not lock its owner out.
      if (parts[0] === 'p' && parts[1] && !same(parts[1], this.token)) {
        const now = this.misses.get(from) ?? { n: 0, since: Date.now() };
        this.misses.set(from, { n: now.n + 1, since: now.since });
        if (this.misses.size > 500) this.misses.clear();
      }
      return plain(404);
    }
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
    if (req.method === 'GET' && what === 'list') return json(200, await this.host.list());
    if (req.method === 'POST' && what === 'answer') {
      // Only the page this door served may answer: another site open on the phone cannot.
      const origin = req.headers.origin;
      if (origin !== undefined && (() => { try { return new URL(origin).host !== req.headers.host; } catch { return true; } })()) return plain(403);
      if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) return plain(415);
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += (chunk as Buffer).length;
        if (size > 2000) return plain(413);
        chunks.push(chunk as Buffer);
      }
      let body: { id?: unknown; yes?: unknown };
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as typeof body;
      } catch {
        return plain(400);
      }
      if (typeof body?.id !== 'string' || typeof body.yes !== 'boolean') return plain(400);
      return json((await this.host.answer(body.id, body.yes)) ? 200 : 409, {});
    }
    return plain(404);
  }
}
