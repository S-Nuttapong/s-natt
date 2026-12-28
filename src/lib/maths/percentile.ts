import { normal, rng } from '../random';

export const quantile = (sorted: ArrayLike<number>, p: number): number => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]!;

const HEALTHY = 9000;
export const MAX_SICK = 4000;
export const SEEDS: readonly [number, number, number] = [38, 16, 26671];
const spread = (seed: number, n: number, middle: number, sigma: number): Float64Array => {
  const u = rng(seed);
  return Float64Array.from({ length: n }, () => middle * Math.exp(sigma * normal(u)));
};

export interface Servers {
  /** P95 of each server on its own. */
  each: [number, number, number];
  average: number;
  p95: number;
  p99: number;
}

/**
 * Two healthy servers (typical response 80 and 85ms) and a sick one, simulated.
 * The seeds are picked so the starting position repeats the run in experiments/stats.py,
 * which used the same settings with a different random generator.
 */
export function servers(): (requests: number, typical: number) => Servers {
  const a = spread(SEEDS[0], HEALTHY, 80, 0.35);
  const b = spread(SEEDS[1], HEALTHY, 85, 0.35);
  const sick = spread(SEEDS[2], MAX_SICK, 1, 0.5);
  const p95 = (x: Float64Array): number => quantile(x.slice().sort(), 0.95);
  const pa = p95(a);
  const pb = p95(b);
  return (requests, typical) => {
    const c = sick.slice(0, requests).map((v) => v * typical);
    const all = new Float64Array(HEALTHY * 2 + c.length);
    all.set(a);
    all.set(b, HEALTHY);
    all.set(c, HEALTHY * 2);
    all.sort();
    const pc = p95(c);
    return { each: [pa, pb, pc], average: (pa + pb + pc) / 3, p95: quantile(all, 0.95), p99: quantile(all, 0.99) };
  };
}
