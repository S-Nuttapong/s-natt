// WebLLM can cache a short response before it discovers a tensor won't fit.
// Discard only a uniquely identified, undersized shard for the active model.
export async function discardShortShard(message, model, storage) {
  const match = message.match(/Tensor-cache record range \[\d+, (\d+)\) exceeds shard size (\d+)/);
  if (!match || Number(match[1]) <= Number(match[2]) || !storage || !await storage.has('webllm/model')) return false;
  const cache = await storage.open('webllm/model');
  let candidate;
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (!pathname.split('/').includes(model) || !/\/params_shard_\d+\.bin$/.test(pathname)) continue;
    const file = await cache.match(request);
    if (!file || (await file.blob()).size !== Number(match[2])) continue;
    if (candidate) return false;
    candidate = request;
  }
  return candidate ? cache.delete(candidate) : false;
}
