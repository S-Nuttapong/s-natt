/**
 * Load times are kept as counts per bucket, not as single values. Bucket counts from different
 * days can be added together and still give a true percentile. Percentiles can't be averaged.
 */
const steps = (from: number, to: number, by: number): number[] => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);

/** Upper end of each bucket, in milliseconds. One more bucket after these holds everything slower. */
export const EDGES: readonly number[] = [...steps(100, 3000, 100), ...steps(3250, 5000, 250), ...steps(5500, 10000, 500), 15000, 20000, 30000];
export const BUCKETS = EDGES.length + 1;

export function bucketOf(ms: number): number {
  const i = EDGES.findIndex((e) => ms <= e);
  return i < 0 ? EDGES.length : i;
}

export const addBuckets = (a: readonly number[], b: readonly number[]): number[] => Array.from({ length: BUCKETS }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0));

export const sum = (n: readonly number[]): number => n.reduce((a, b) => a + b, 0);

/**
 * The time within which a share of page loads finished: the upper end of the bucket that holds it.
 * Undefined without data, Infinity when it falls in the last, open bucket.
 */
export function percentile(counts: readonly number[], share: number): number | undefined {
  const rank = Math.ceil(sum(counts) * share);
  if (rank < 1) return undefined;
  let seen = 0;
  for (let i = 0; i < counts.length; i++) if ((seen += counts[i] ?? 0) >= rank) return EDGES[i] ?? Infinity;
  return Infinity;
}
