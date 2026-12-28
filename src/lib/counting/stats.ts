import { addBuckets, percentile, sum } from './buckets.ts';
import { TOTALS, parseJson, shift, type Blobs, type Totals } from './store.ts';
import type { Runs, ToolId } from './tools.ts';

/** Fewer page loads than this is a small sample. A 99th percentile needs at least this many. */
export const SMALL = 100;
export const WINDOW = 30;

export interface DayStats {
  day: string;
  runs: number;
  loads: number;
  /** Milliseconds. Null means slower than the last bucket, missing means no page loads. */
  p75?: number | null;
  /** Batches exist but aren't added up yet, so the zeros here mean nothing. */
  waiting?: true;
}

/** What /api/stats returns: totals only. */
export interface Stats {
  /** Day of the first batch, or null when nothing has ever been counted. */
  since: string | null;
  /** Last finished day in these numbers. */
  through: string | null;
  month: { month: string; runs: number; tools: Runs } | null;
  load: { loads: number; p75?: number | null; p99?: number | null } | null;
  days: DayStats[];
}

const all = (runs: Runs): number => sum(Object.values(runs));
const share = (load: readonly number[], p: number): number | null => {
  const ms = percentile(load, p);
  return ms === undefined || ms === Infinity ? null : ms;
};

export function summarise(totals: Totals | undefined, first: string | null = null): Stats {
  const since = totals?.since ?? first;
  if (!totals?.days.some((d) => d.batches)) return { since, through: null, month: null, load: null, days: [] };
  const { through } = totals;
  const byDay = new Map(totals.days.map((d) => [d.day, d]));
  const span = Array.from({ length: WINDOW }, (_, i) => shift(through, i - WINDOW + 1));

  const month = through.slice(0, 7);
  const tools: Runs = {};
  for (const d of totals.days) if (d.day.startsWith(month) && d.day <= through) for (const [t, n] of Object.entries(d.runs)) tools[t as ToolId] = (tools[t as ToolId] ?? 0) + n;

  const load = span.reduce<number[]>((a, d) => addBuckets(a, byDay.get(d)?.load ?? []), []);
  const loads = sum(load);
  return {
    since,
    through,
    month: { month, runs: all(tools), tools },
    load: loads ? { loads, p75: share(load, 0.75), ...(loads >= SMALL && { p99: share(load, 0.99) }) } : null,
    days: span.map((day) => {
      const d = byDay.get(day);
      const n = sum(d?.load ?? []);
      if (!d && totals.waiting?.includes(day)) return { day, runs: 0, loads: 0, waiting: true };
      return { day, runs: all(d?.runs ?? {}), loads: n, ...(d && n && { p75: share(d.load, 0.75) }) };
    }),
  };
}

/** Before the first daily total there is only the date of the first batch to show. */
export async function readStats(store: Blobs): Promise<Stats> {
  const totals = parseJson<Totals>(await store.get(TOTALS));
  if (totals) return summarise(totals);
  for await (const { blobs } of store.list({ prefix: 'raw/', paginate: true })) return summarise(undefined, blobs.map((b) => b.key.split('/')[1] ?? '').sort()[0] ?? null);
  return summarise(undefined);
}
