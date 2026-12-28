import { addBuckets } from './buckets.ts';
import { parseBatch } from './batch.ts';
import { WINDOW } from './stats.ts';
import { TOTALS, dayKey, dayOf, parseJson, rawKey, shift, workKey, type Blobs, type Day, type Totals, type Work } from './store.ts';
import type { ToolId } from './tools.ts';

/** A day is counted twice: the morning after, and again this many days later, to catch late batches. */
export const GRACE = 2;
/** Batches read between two looks at the clock. */
const CHUNK = 400;
/** Batches counted between two saves. */
const SAVE = 4000;
/** Batch ids start with two random hex digits. Going through them in order means a huge day never has to be listed in one go. */
const SHARDS = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const SHARDS_AT_ONCE = 16;

export interface Report {
  counted: string[];
  removed: number;
  /** Days that hit an error. They are tried again next time, and don't hold up the others. */
  failed: string[];
  /** True when time ran out. What was counted is saved, and the next run carries on from there. */
  unfinished: boolean;
}

const nothing = (day: string, final: boolean): Work => ({ day, runs: {}, load: addBuckets([], []), batches: 0, final, last: '' });

function add(work: Work, texts: readonly (string | null)[]): void {
  for (const text of texts) {
    const b = parseBatch(text ?? '');
    if (!b) continue;
    work.batches++;
    for (const [tool, n] of Object.entries(b.r ?? {})) work.runs[tool as ToolId] = (work.runs[tool as ToolId] ?? 0) + n;
    if (b.l !== undefined) work.load[b.l] = (work.load[b.l] ?? 0) + 1;
  }
}

/** Runs `job` on every item, a fixed number at a time, and keeps the order. */
async function pool<T, R>(items: readonly T[], size: number, job: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let i = next++; i < items.length; i = next++) out[i] = await job(items[i] as T);
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return out;
}

async function keysUnder(store: Blobs, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  for await (const { blobs } of store.list({ prefix, paginate: true })) for (const { key } of blobs) keys.push(key);
  return keys;
}

/** Counts a day, or carries on with one. Returns false when time ran out, with the progress saved. */
async function countDay(store: Blobs, day: string, final: boolean, before: Day | undefined, parallel: number, late: () => boolean): Promise<boolean> {
  const saved = parseJson<Work>(await store.get(workKey(day)));
  // A second count starts from nothing, unless it is itself what was interrupted.
  const work = saved && (!before || saved.final) ? saved : nothing(day, final);
  const save = async (): Promise<void> => void (await store.setJSON(workKey(day), work));
  let unsaved = 0;
  let moved = false;
  for (let s = 0; s < SHARDS.length; s += SHARDS_AT_ONCE) {
    const todo = SHARDS.slice(s, s + SHARDS_AT_ONCE).filter((h) => rawKey(day, h) >= work.last.slice(0, rawKey(day, h).length));
    const keys = (await Promise.all(todo.map((h) => keysUnder(store, rawKey(day, h))))).flat().filter((k) => k > work.last).sort();
    for (let i = 0; i < keys.length; i += CHUNK) {
      // At least one chunk a run, so even a run that starts late moves forward.
      if (moved && late()) {
        await save();
        return false;
      }
      const chunk = keys.slice(i, i + CHUNK);
      add(work, await pool(chunk, parallel, (k) => store.get(k)));
      work.last = chunk.at(-1) ?? work.last;
      moved = true;
      unsaved += chunk.length;
      if (unsaved >= SAVE) {
        await save();
        unsaved = 0;
      }
    }
  }
  const { last: _, ...total } = work;
  // If batches went missing since the first count, the earlier, fuller total is the better one.
  await store.setJSON(dayKey(day), before && before.batches > total.batches ? { ...before, final: total.final } : total);
  await store.delete(workKey(day));
  return true;
}

/**
 * Adds each finished day's batches into one total. Safe to run twice, to stop halfway and to run late:
 * - A total is worked out from the batches and written over the old one, never added to it.
 * - Each run starts with a different unfinished day, so a day that eats all the time can't block the rest.
 * - Batches are removed only when an earlier run has already written the final total.
 */
export async function totalUp(store: Blobs, now: number, { parallel = 80, limit = 15_000, clock = Date.now } = {}): Promise<Report> {
  const stop = clock() + limit;
  const late = (): boolean => clock() > stop;
  const today = dayOf(now);
  const report: Report = { counted: [], removed: 0, failed: [], unfinished: false };

  const raw: string[] = [];
  for await (const { directories } of store.list({ prefix: 'raw/', paginate: true, directories: true })) raw.push(...directories.map((d) => d.split('/')[1] ?? ''));
  const ended = raw.filter((d) => /^\d{4}-\d\d-\d\d$/.test(d) && d < today).sort();
  const known = new Map((await pool(ended, parallel, async (d) => [d, parseJson<Day>(await store.get(dayKey(d)))] as const)).filter(([, r]) => r) as [string, Day][]);
  const spent = ended.filter((d) => known.get(d)?.final);

  const old = (d: string): boolean => d <= shift(today, -GRACE);
  const todo = [...ended.filter((d) => !known.has(d)), ...ended.filter((d) => known.get(d)?.final === false && old(d))];
  // Six runs a night, at 0 to 5 UTC, so this goes up by one from each run to the next.
  const first = (Math.floor(now / 864e5) * 6 + new Date(now).getUTCHours()) % (todo.length || 1);
  for (const [i, day] of [...todo.slice(first), ...todo.slice(0, first)].entries()) {
    // The first day always gets a turn, so every run moves forward.
    if (i && late()) {
      report.unfinished = true;
      break;
    }
    try {
      if (await countDay(store, day, old(day), known.get(day), parallel, late)) report.counted.push(day);
      else report.unfinished = true;
    } catch (e) {
      console.error(`${day}: ${String(e)}`);
      report.failed.push(day);
    }
  }

  const days = (await keysUnder(store, 'day/')).map((k) => k.slice(4)).sort();
  const since = [...days, ...raw].sort()[0];
  if (since) {
    const waiting = ended.filter((d) => !days.includes(d));
    let through = shift(today, -1);
    while (waiting.includes(through)) through = shift(through, -1);
    // Enough for the page's chart and for the whole month so far.
    const from = [shift(through, 1 - WINDOW), `${through.slice(0, 8)}01`].sort()[0] ?? through;
    const wanted = days.filter((d) => d >= from && d <= through);
    const totals = (await pool(wanted, parallel, (d) => store.get(dayKey(d)))).map((t) => parseJson<Day>(t)).filter((d) => d !== undefined);
    await store.setJSON(TOTALS, { since, through, waiting: waiting.filter((d) => d >= from && d < through), days: totals } satisfies Totals);
  }

  for (const day of spent)
    for await (const { blobs } of store.list({ prefix: rawKey(day, ''), paginate: true })) {
      await pool(blobs, parallel, ({ key }) => store.delete(key));
      report.removed += blobs.length;
      if (late()) return { ...report, unfinished: true };
    }
  return report;
}
