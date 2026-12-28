import { MAX_BYTES, parseBatch } from './batch.ts';
import { dayOf, rawKey, type Blobs } from './store.ts';

const reply = (status: number): Response => new Response(null, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

/** Reads a body, but stops as soon as it is too long. */
async function readUpTo(req: Request, max: number): Promise<string | undefined> {
  if (Number(req.headers.get('content-length') ?? 0) > max) return undefined;
  const reader = req.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let text = '';
  for (let size = 0; ; ) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    if ((size += value.byteLength) > max) {
      await reader.cancel();
      return undefined;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Checks one batch and stores it under its own key, so two visitors can't overwrite each other. */
export async function receive(req: Request, store: () => Blobs, now = Date.now(), id: string = crypto.randomUUID()): Promise<Response> {
  if (req.method !== 'POST') return reply(405);
  if (req.headers.get('origin') !== new URL(req.url).origin) return reply(403);
  const text = await readUpTo(req, MAX_BYTES);
  if (text === undefined) return reply(413);
  const batch = parseBatch(text);
  if (!batch) return reply(400);
  const { modified } = await store().setJSON(rawKey(dayOf(now), id), batch, { onlyIfNew: true });
  return reply(modified ? 204 : 409);
}
