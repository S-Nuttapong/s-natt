import test from 'node:test';
import assert from 'node:assert/strict';
import { discardShortShard } from './recover.mjs';

test('only a unique truncated part of the requested model is evicted', async () => {
  const entry = (model, n) => new Request(`https://example.org/${model}/resolve/main/params_shard_${n}.bin`);
  const incomplete = entry('small', 0);
  const other = entry('large', 0);
  const complete = entry('small', 1);
  const files = new Map([[incomplete, 2], [complete, 5], [other, 2]]);
  const storage = {
    has: async name => name === 'webllm/model',
    open: async () => ({
      keys: () => files.keys(),
      match: key => new Response(new Uint8Array(files.get(key))),
      delete: key => files.delete(key),
    }),
  };
  const error = 'Error: Tensor-cache record range [0, 5) exceeds shard size 2';
  assert.equal(await discardShortShard('network failure', 'small', storage), false);
  const duplicate = entry('small', 2);
  files.set(duplicate, 2);
  assert.equal(await discardShortShard(error, 'small', storage), false);
  files.delete(duplicate);
  assert.equal(await discardShortShard(error, 'small', storage), true);
  assert.deepEqual([...files.keys()], [complete, other]);
});
