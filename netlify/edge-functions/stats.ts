import type { Config, Context } from '@netlify/edge-functions';
import { getStore } from '@netlify/blobs';
import { readStats } from '../../src/lib/counting/stats.ts';
import { storeName, type Blobs } from '../../src/lib/counting/store.ts';

/**
 * Netlify keeps a separate copy for every query string unless `netlify-vary` names the parameters
 * that matter, and it has no way to say "none". So one name is given, every other query shares the
 * same copy, and an address that does use this name is refused. It can't be redirected: Netlify puts
 * the query string back on the way out, and it would go round for ever.
 * https://docs.netlify.com/build/caching/caching-overview/#vary-by-query-parameter
 */
const UNUSED = 'unused';

/** GET /api/stats: totals for /live/. Kept in Netlify's cache for an hour, so page views rarely run it. */
export default async (req: Request, context: Context): Promise<Response> => {
  const headers = { 'netlify-vary': `query=${UNUSED}`, 'x-content-type-options': 'nosniff' };
  if (new URL(req.url).searchParams.has(UNUSED)) return new Response(null, { status: 400, headers: { ...headers, 'cache-control': 'no-store' } });
  return Response.json(await readStats(getStore(storeName(context.deploy)) as unknown as Blobs), {
    headers: { ...headers, 'cache-control': 'public, max-age=300', 'netlify-cdn-cache-control': 'public, max-age=3600, stale-while-revalidate=3600' },
  });
};

export const config: Config = {
  path: '/api/stats',
  method: 'GET',
  cache: 'manual',
  onError: 'fail',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
