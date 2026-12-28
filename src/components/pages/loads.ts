import { normal, rng } from '../../lib/random';

/** 4,000 made-up page loads, worked out once at build time. Most are quick, and a few have a long tail. */
export const LOADS = 4000;
export const BARS = 96;
/** Where the chart ends, in seconds. The last bar also holds everything slower. */
export const END = 6.4;
export const PERCENTILES = Array.from({ length: 100 }, (_, i) => 50 + i / 2);

const u = rng(11);
const loads = Array.from({ length: LOADS }, () => 0.9 * Math.exp(0.5 * normal(u)) + (u() < 0.07 ? 1.5 + 3 * u() : 0)).sort((a, b) => a - b);

/** Nearest rank: the smallest load that at least p% of loads don't exceed. */
export const at = (p: number): number => loads[Math.ceil((p / 100) * LOADS) - 1] ?? 0;

const counts = Array.from({ length: BARS }, () => 0);
for (const v of loads) {
  const i = Math.min(BARS - 1, Math.floor((v / END) * BARS));
  counts[i] = (counts[i] ?? 0) + 1;
}
const tallest = Math.max(...counts);

/** Height of each bar in percent. The square root keeps rare loads visible. */
export const heights = counts.map((c) => Math.max(0.6, Math.sqrt(c / tallest) * 100));
export const average = loads.reduce((a, b) => a + b, 0) / LOADS;
/** Fills in {average} and {tail} from the chart, so words elsewhere can't disagree with it. */
export const fromChart = (text: string): string => text.replace('{average}', average.toFixed(1)).replace('{tail}', at(90).toFixed(1));
export const beyond = loads.filter((v) => v >= END).length;
