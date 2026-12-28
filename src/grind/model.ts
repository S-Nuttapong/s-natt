/** Loads the model in a worker and talks to it. Nothing here runs until the visitor presses the button. */
import type { Message } from './ask';

export type ToWorker = { type: 'load'; model: string; weights: number } | { type: 'ask'; id: number; messages: Message[]; schema: string };
export type FromWorker =
  | { type: 'progress'; stage: 'download' | 'load'; part: number; mb: number }
  | { type: 'loaded' }
  | { type: 'reply'; id: number; text: string }
  | { type: 'failed'; why: string };

export type Progress = Extract<FromWorker, { type: 'progress' }>;

export class Model {
  private worker = new Worker(new URL('./grind.worker.ts', import.meta.url), { type: 'module' });
  private next = 0;
  private settle: { ok: (text: string) => void; no: (e: Error) => void } | undefined;
  private dead: Error | undefined;

  constructor(private onProgress: (p: Progress) => void) {
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'progress') this.onProgress(data);
      else if (data.type === 'failed') this.fail(new Error(data.why));
      else if (data.type === 'loaded') this.settle?.ok('');
      else if (data.id === this.next) this.settle?.ok(data.text);
    };
    this.worker.onerror = (e) => this.fail(new Error(e.message || 'The worker could not start'));
  }

  private fail(e: Error): void {
    this.dead = e;
    this.settle?.no(e);
  }

  private send(m: ToWorker): Promise<string> {
    if (this.dead) return Promise.reject(this.dead);
    return new Promise((ok, no) => {
      this.settle = { ok, no };
      this.worker.postMessage(m);
    });
  }

  load = async (model: string, weights: number): Promise<void> => void (await this.send({ type: 'load', model, weights }));

  ask = (messages: Message[], schema: string): Promise<string> => this.send({ type: 'ask', id: ++this.next, messages, schema });

  /** Stops everything at once: downloads, answers and graphics memory. */
  stop(): void {
    this.worker.terminate();
    this.fail(new DOMException('Stopped', 'AbortError'));
  }
}
