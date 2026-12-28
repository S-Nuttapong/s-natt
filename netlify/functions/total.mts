import type { Config, Context } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { storeName, type Blobs } from '../../src/lib/counting/store.ts';
import { totalUp } from '../../src/lib/counting/total.ts';

/**
 * Adds yesterday's batches into one total. The first run of the night normally does all of it. The
 * others find nothing to do, unless a day was too busy for one run or a run failed.
 */
export default async (_req: Request, context: Context): Promise<void> => {
  const name = storeName(context.deploy);
  const report = await totalUp(getStore({ name, consistency: 'strong' }) as unknown as Blobs, Date.now());
  console.log(`${name}: ${JSON.stringify(report)}`);
  if (report.failed.length) throw new Error(`Couldn’t count ${report.failed.join(', ')}. The next run tries again.`);
};

export const config: Config = { schedule: '17 0-5 * * *' };
