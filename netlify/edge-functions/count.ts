import type { Config, Context } from '@netlify/edge-functions';
import { getStore } from '@netlify/blobs';
import { receive } from '../../src/lib/counting/receive.ts';
import { storeName, type Blobs } from '../../src/lib/counting/store.ts';

/** POST /api/count: one small batch from a page that is closing. No address, cookie or ID is stored. */
export default (req: Request, context: Context): Promise<Response> => receive(req, () => getStore(storeName(context.deploy)) as unknown as Blobs);

export const config: Config = {
  path: '/api/count',
  method: 'POST',
  onError: 'fail',
  // Netlify does this counting itself, per visitor address. This code never sees or keeps one.
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
