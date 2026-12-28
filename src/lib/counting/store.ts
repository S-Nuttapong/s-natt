import type { Runs } from './tools.ts';

/** The few parts of a Netlify Blobs store that counting uses, so tests can pass a plain Map. */
export interface Blobs {
  get(key: string): Promise<string | null>;
  setJSON(key: string, data: unknown, options?: { onlyIfNew: true }): Promise<{ modified: boolean }>;
  delete(key: string): Promise<void>;
  list(options: { prefix: string; paginate: true; directories?: boolean }): AsyncIterable<{ blobs: { key: string }[]; directories: string[] }>;
}

export interface Day {
  day: string;
  runs: Runs;
  /** Page loads per load-time bucket. */
  load: number[];
  /** How many batches were added up. */
  batches: number;
  /** Once true, the day is never counted again and its batches can go. */
  final: boolean;
}

/** A count in progress. The sums and the last key in them are saved together, so no batch counts twice. */
export interface Work extends Day {
  last: string;
}

/** What /api/stats reads: one key, so a page view never lists the store. */
export interface Totals {
  /** Day of the first batch. */
  since: string;
  /** Last day these totals reach. */
  through: string;
  /** Days with batches that aren't added up yet. They are not empty days. */
  waiting?: string[];
  days: Day[];
}

export const dayOf = (t: number): string => new Date(t).toISOString().slice(0, 10);
export const shift = (day: string, by: number): string => dayOf(Date.parse(day) + by * 864e5);

export const rawKey = (day: string, id: string): string => `raw/${day}/${id}`;
export const dayKey = (day: string): string => `day/${day}`;
export const workKey = (day: string): string => `work/${day}`;
export const TOTALS = 'totals';

/** Previews and local runs get their own store, so they can't touch the real numbers. */
export const storeName = (deploy: { context: string; published?: boolean } | undefined): string =>
  deploy?.context === 'production' && deploy.published !== false ? 'counts' : 'counts-test';

export const parseJson = <T>(text: string | null): T | undefined => {
  try {
    return text ? (JSON.parse(text) as T) : undefined;
  } catch {
    return undefined;
  }
};
