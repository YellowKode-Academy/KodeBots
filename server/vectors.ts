/**
 * Search by meaning, on this computer: each piece of a note becomes a list of numbers (a vector)
 * made by a small model that runs in Ollama, and a question finds the pieces whose numbers point
 * the same way, even when no word is shared. It adds to the keyword search, never replaces it:
 * without Ollama or without the model, everything works as before.
 * The model is only downloaded when the owner asks for it on the screen.
 */
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Chunk } from './smart';

/** https://ollama.com/library/embeddinggemma: 622 MB, trained on more than 100 languages, needs Ollama 0.11.10 or later. */
export const EMBED_MODEL = 'embeddinggemma';
export const EMBED_BYTES = 622_000_000;
/** Shorter vectors keep the index small; the model is built to be cut like this. */
const DIMENSIONS = 256;

export const ollamaUrl = () => String(process.env.KODEBOTS_OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
/** The notes never leave this computer: an Ollama address on another machine is not used. */
export function ollamaIsLocal() {
  try {
    return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(ollamaUrl()).hostname);
  } catch {
    return false;
  }
}

export interface MeaningStatus {
  local: boolean;
  running: boolean;
  model: boolean;
}

let statusCache: { at: number; value: MeaningStatus } | null = null;
/** Is Ollama answering, and does it have the model? Asked at most every few seconds. */
export async function meaningStatus(fresh = false): Promise<MeaningStatus> {
  if (!fresh && statusCache && Date.now() - statusCache.at < 20_000) return statusCache.value;
  const value: MeaningStatus = { local: ollamaIsLocal(), running: false, model: false };
  if (value.local) {
    try {
      const res = await fetch(`${ollamaUrl()}/api/tags`, { signal: AbortSignal.timeout(1500) });
      if (res.ok) {
        value.running = true;
        const json = (await res.json()) as { models?: { name?: string }[] };
        value.model = (json.models ?? []).some((m) => String(m?.name ?? '').split(':')[0] === EMBED_MODEL);
      }
    } catch {
      // not running
    }
  }
  statusCache = { at: Date.now(), value };
  return value;
}

function unit(v: number[]): Float32Array {
  const cut = v.slice(0, DIMENSIONS);
  const norm = Math.sqrt(cut.reduce((n, x) => n + x * x, 0)) || 1;
  return Float32Array.from(cut, (x) => x / norm);
}

/** The vectors of a list of texts, or null when Ollama did not answer as expected. */
export async function embed(texts: string[], timeoutMs = 60_000): Promise<Float32Array[] | null> {
  if (!ollamaIsLocal() || !texts.length) return null;
  try {
    const res = await fetch(`${ollamaUrl()}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: EMBED_MODEL, input: texts, truncate: true }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { embeddings?: number[][] };
    if (!Array.isArray(json.embeddings) || json.embeddings.length !== texts.length) return null;
    return json.embeddings.map(unit);
  } catch {
    return null;
  }
}

// The model was trained with these labels in front of the text: one for what is searched, one for what is kept.
export const asQuery = (text: string) => `task: search result | query: ${text.slice(0, 2000)}`;
export const asPassage = (c: Chunk) => `title: ${c.title || 'none'} | text: ${c.text.slice(0, 2000)}`;

export const chunkKey = (c: Chunk) => createHash('sha1').update(`${c.source}\n${c.title}\n${c.text}`).digest('hex').slice(0, 20);

/** How alike two vectors of length one are: 1 for the same direction, 0 for unrelated. */
export function cosine(a: Float32Array, b: Float32Array) {
  let dot = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) dot += a[i] * b[i];
  return dot;
}

/**
 * Reciprocal rank fusion: each list votes for its items by position, so two searches that score in
 * different units (keyword weight, likeness of meaning) can be added. An item found by both rises.
 */
export function fuse(lists: string[][], k = 60): Map<string, number> {
  const out = new Map<string, number>();
  for (const list of lists) list.forEach((id, rank) => out.set(id, (out.get(id) ?? 0) + 1 / (k + rank + 1)));
  return out;
}

export type Embedder = (texts: string[]) => Promise<Float32Array[] | null>;

/** The vectors of the notes, kept in a file so each piece is only computed once. */
export class VectorIndex {
  private vectors = new Map<string, Float32Array>();
  private loaded = false;
  private working: Promise<void> | null = null;

  constructor(private readonly file: string) {}

  private async load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = JSON.parse(await fs.readFile(this.file, 'utf8')) as { model?: string; dims?: number; v?: Record<string, string> };
      if (raw.model !== EMBED_MODEL || raw.dims !== DIMENSIONS) return;
      for (const [key, b64] of Object.entries(raw.v ?? {})) {
        const buf = Buffer.from(b64, 'base64');
        this.vectors.set(key, new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4)).slice());
      }
    } catch {
      // no index yet
    }
  }

  private async save() {
    const v: Record<string, string> = {};
    for (const [key, vec] of this.vectors) v[key] = Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength).toString('base64');
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify({ model: EMBED_MODEL, dims: DIMENSIONS, v }), 'utf8');
  }

  /** How many of these pieces already have a vector. */
  async covered(chunks: Chunk[]) {
    await this.load();
    return chunks.filter((c) => this.vectors.has(chunkKey(c))).length;
  }

  /**
   * Computes the vectors that are missing and forgets the ones of pieces that no longer exist.
   * One refresh at a time; `onStep` hears how far it went.
   */
  refresh(chunks: Chunk[], embedder: Embedder = embed, onStep?: (done: number, total: number) => void): Promise<void> {
    this.working ??= (async () => {
      await this.load();
      const keys = new Map(chunks.map((c) => [chunkKey(c), c]));
      let changed = false;
      for (const key of [...this.vectors.keys()]) if (!keys.has(key)) changed = this.vectors.delete(key) || changed;
      const todo = [...keys].filter(([key]) => !this.vectors.has(key));
      for (let at = 0; at < todo.length; at += 16) {
        const batch = todo.slice(at, at + 16);
        const made = await embedder(batch.map(([, c]) => asPassage(c)));
        if (!made) break;
        batch.forEach(([key], i) => this.vectors.set(key, made[i]));
        changed = true;
        onStep?.(Math.min(todo.length, at + batch.length), todo.length);
      }
      if (changed) await this.save().catch(() => undefined);
    })().finally(() => (this.working = null));
    return this.working;
  }

  /** The pieces most alike the question, best first, each with how alike it is (0 to 1). */
  async nearest(chunks: Chunk[], query: Float32Array, k: number): Promise<{ chunk: Chunk; sim: number }[]> {
    await this.load();
    const scored: { chunk: Chunk; sim: number }[] = [];
    for (const chunk of chunks) {
      const vec = this.vectors.get(chunkKey(chunk));
      if (vec) scored.push({ chunk, sim: cosine(query, vec) });
    }
    return scored.sort((x, y) => y.sim - x.sim).slice(0, k);
  }
}

export interface Found {
  chunk: Chunk;
  /** Fused position score, for ordering only. */
  score: number;
  /** Which search found it. */
  by: 'words' | 'meaning' | 'both';
  /** Likeness of meaning, when that search found it. */
  sim?: number;
}

/** Joins the keyword results and the meaning results into one list, best first. */
export function hybrid(words: { chunk: Chunk; score: number }[], meaning: { chunk: Chunk; sim: number }[], k: number): Found[] {
  const byKey = new Map<string, Found>();
  const fused = fuse([words.map((w) => chunkKey(w.chunk)), meaning.map((m) => chunkKey(m.chunk))]);
  for (const w of words) byKey.set(chunkKey(w.chunk), { chunk: w.chunk, score: 0, by: 'words' });
  for (const m of meaning) {
    const key = chunkKey(m.chunk);
    const seen = byKey.get(key);
    byKey.set(key, seen ? { ...seen, by: 'both', sim: m.sim } : { chunk: m.chunk, score: 0, by: 'meaning', sim: m.sim });
  }
  return [...byKey]
    .map(([key, found]) => ({ ...found, score: fused.get(key) ?? 0 }))
    .sort((x, y) => y.score - x.score)
    .slice(0, k);
}

/** Downloads the model through Ollama, telling how far it went. Resolves true when it is ready. */
export async function pullModel(onStep: (done: number, total: number) => void, signal?: AbortSignal): Promise<boolean> {
  if (!ollamaIsLocal()) return false;
  try {
    const res = await fetch(`${ollamaUrl()}/api/pull`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: EMBED_MODEL }), signal });
    if (!res.ok || !res.body) return false;
    let buffer = '';
    let ok = false;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += Buffer.from(chunk).toString('utf8');
      let nl: number;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        try {
          const ev = JSON.parse(line) as { status?: string; total?: number; completed?: number; error?: string };
          if (ev.error) return false;
          if (ev.total) onStep(Number(ev.completed) || 0, Number(ev.total));
          if (ev.status === 'success') ok = true;
        } catch {
          // a line that is not JSON
        }
      }
    }
    statusCache = null;
    return ok;
  } catch {
    return false;
  }
}
