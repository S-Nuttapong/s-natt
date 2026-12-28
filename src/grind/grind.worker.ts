/** Runs the model away from the page, so the page never freezes. The library exists only in here. */
import { MLCEngine } from '@mlc-ai/web-llm';
import type { FromWorker, ToWorker } from './model';

const say = (m: FromWorker): void => self.postMessage(m);
const reason = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

// The library only reports whole files of about 30MB, so the bytes are counted here as they arrive.
const arriving = new Map<string, number>();
let weights = 0;
let finished = 0;
let other = 0;
let most = 0;
let last = 0;
function report(): void {
  // A file leaves "arriving" just before the library counts it, so the total never goes backwards.
  most = Math.max(most, finished * weights + other + [...arriving.values()].reduce((a, b) => a + b, 0) / 1e6);
  if (performance.now() - last < 200) return;
  last = performance.now();
  say({ type: 'progress', stage: 'download', part: 0, mb: most });
}
Cache.prototype.add = async function (this: Cache, info: RequestInfo | URL): Promise<void> {
  const request = new Request(info);
  const response = await fetch(request);
  if (!response.ok || !response.body) throw new TypeError(`Failed to fetch, status ${response.status}`);
  let size = 0;
  const count = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, out) {
      arriving.set(request.url, (size += chunk.byteLength));
      report();
      out.enqueue(chunk);
    },
  });
  const type = response.headers.get('content-type');
  try {
    await this.put(request, new Response(response.body.pipeThrough(count), type ? { headers: { 'content-type': type } } : {}));
    if (!request.url.includes('params_shard')) other += size / 1e6;
  } finally {
    arriving.delete(request.url);
  }
};

const engine = new MLCEngine({
  logLevel: 'ERROR',
  initProgressCallback: ({ progress, text }) => {
    if (text.startsWith('Fetching')) {
      finished = progress;
      report();
    } else if (text.startsWith('Loading')) say({ type: 'progress', stage: 'load', part: progress, mb: 0 });
  },
});

self.onmessage = async ({ data }: MessageEvent<ToWorker>): Promise<void> => {
  try {
    if (data.type === 'load') {
      weights = data.weights;
      await engine.reload(data.model);
      say({ type: 'loaded' });
    } else {
      const reply = await engine.chat.completions.create({
        messages: data.messages,
        temperature: 0,
        max_tokens: 400,
        response_format: { type: 'json_object', schema: data.schema },
        extra_body: { enable_thinking: false },
      });
      say({ type: 'reply', id: data.id, text: reply.choices[0]?.message.content ?? '' });
    }
  } catch (e) {
    say({ type: 'failed', why: reason(e) });
  }
};
