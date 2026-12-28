import { BUCKETS } from './buckets.ts';
import { TOOLS, type Runs } from './tools.ts';

/** What one page sends when the visitor leaves: `r` is runs per tool, `l` is the load-time bucket. */
export interface Batch {
  r?: Runs;
  l?: number;
}

export const MAX_BYTES = 512;
/** More runs of one tool than this on one page isn't a person. */
export const MAX_RUNS = 200;

const whole = (n: unknown, min: number, max: number): n is number => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Returns a clean copy, or undefined if anything at all is wrong with it. */
export function parseBatch(text: string): Batch | undefined {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isObject(data) || Object.keys(data).some((k) => k !== 'r' && k !== 'l')) return undefined;
  const out: Batch = {};
  if (data['r'] !== undefined) {
    if (!isObject(data['r'])) return undefined;
    const entries = Object.entries(data['r']);
    if (!entries.length || entries.some(([k, n]) => !(TOOLS as readonly string[]).includes(k) || !whole(n, 1, MAX_RUNS))) return undefined;
    out.r = Object.fromEntries(entries) as Runs;
  }
  if (data['l'] !== undefined) {
    if (!whole(data['l'], 0, BUCKETS - 1)) return undefined;
    out.l = data['l'];
  }
  return out.r || out.l !== undefined ? out : undefined;
}
