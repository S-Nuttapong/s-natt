/** The two models on offer. Sizes come from the files at huggingface.co/mlc-ai, checked in December 2026. */
export type Size = 'small' | 'large';

/** `mb` is the whole model; `weights` is the part that comes in big pieces, `shards` of them. */
export const MODELS: Record<Size, { name: string; mb: number; shards: number; weights: number }> = {
  small: { name: 'Qwen3.5-0.8B', mb: 447, shards: 11, weights: 424 },
  large: { name: 'Qwen3.5-2B', mb: 1083, shards: 31, weights: 1059 },
};
/** The program that runs the model on the graphics card, downloaded beside it. */
export const RUNTIME_MB = 7;

export const costText = (size: Size): string =>
  `The model is ${MODELS[size].mb.toLocaleString('en')}MB, plus about ${RUNTIME_MB}MB for the program that runs it. It downloads once from Hugging Face and GitHub, with about 2MB more from this site, only when you press the button, and stays in this browser until you delete it.`;

/** Half-precision numbers need a feature that some graphics cards don't have. */
export const modelId = (size: Size, f16: boolean): string => `${MODELS[size].name}-${f16 ? 'q4f16_1' : 'q4f32_1'}-MLC`;

const STORES = ['webllm/model', 'webllm/config', 'webllm/wasm'];

/** Which models are in this browser already. Reads the storage directly, so the library isn't needed. */
export async function stored(): Promise<Record<Size, 'all' | 'some' | 'none'>> {
  const out = { small: 'none', large: 'none' } as Record<Size, 'all' | 'some' | 'none'>;
  if (!('caches' in window)) return out;
  const urls: string[] = [];
  // Asking first, because opening a store that isn't there would make one.
  for (const s of STORES) if (await caches.has(s)) urls.push(...(await (await caches.open(s)).keys()).map((r) => r.url));
  for (const size of ['small', 'large'] as const) {
    const n = Math.max(...['q4f16_1', 'q4f32_1'].map((q) => urls.filter((u) => u.includes(`${MODELS[size].name}-${q}`) && u.includes('params_shard')).length));
    out[size] = n >= MODELS[size].shards ? 'all' : urls.some((u) => u.includes(`${MODELS[size].name}-q4`)) ? 'some' : 'none';
  }
  return out;
}

export const forget = async (): Promise<void> => void (await Promise.all(STORES.map((s) => caches.delete(s))));
