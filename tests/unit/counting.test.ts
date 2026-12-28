import { describe, expect, it } from 'vitest';
import { LIMIT_AT, PLAN, STAGES, VISIT, growth, visitsAt } from '../../src/lib/counting/budget.ts';
import { MAX_BYTES, MAX_RUNS, parseBatch } from '../../src/lib/counting/batch.ts';
import { BUCKETS, EDGES, addBuckets, bucketOf, percentile } from '../../src/lib/counting/buckets.ts';
import { receive } from '../../src/lib/counting/receive.ts';
import { readStats } from '../../src/lib/counting/stats.ts';
import { storeName, type Blobs, type Day } from '../../src/lib/counting/store.ts';
import { totalUp } from '../../src/lib/counting/total.ts';

class Memory implements Blobs {
  data = new Map<string, string>();
  get = async (k: string) => this.data.get(k) ?? null;
  async setJSON(k: string, d: unknown, o?: { onlyIfNew: true }) {
    if (o?.onlyIfNew && this.data.has(k)) return { modified: false };
    this.data.set(k, JSON.stringify(d));
    return { modified: true };
  }
  async delete(k: string) {
    this.data.delete(k);
  }
  async *list({ prefix, directories }: { prefix: string; directories?: boolean }) {
    let keys = [...this.data.keys()].filter((k) => k.startsWith(prefix)).sort();
    const folders = new Set<string>();
    if (directories) keys = keys.filter((k) => !k.slice(prefix.length).includes('/') || !folders.add(prefix + k.slice(prefix.length).split('/')[0]));
    if (folders.size) yield { blobs: [], directories: [...folders] };
    for (let i = 0; i < keys.length; i += 3) yield { blobs: keys.slice(i, i + 3).map((key) => ({ key })), directories: [] };
  }
  day = (d: string) => JSON.parse(this.data.get(`day/${d}`) ?? 'null') as Day | null;
  raw = () => [...this.data.keys()].filter((k) => k.startsWith('raw/')).length;
}
const at = (day: string, time = '00:17:00') => Date.parse(`${day}T${time}Z`);
/** Ids that start with two hex digits and are spread out, like the real ones. */
const id = (i: number) => `${((i * 97) % 256).toString(16).padStart(2, '0')}-${i}`;
const load = (o: Record<number, number>) => Array.from({ length: BUCKETS }, (_, i) => o[i] ?? 0);
const post = (body: string, headers: Record<string, string> = {}) => new Request('https://site.test/api/count', { method: 'POST', body, headers: { origin: 'https://site.test', ...headers } });

describe('one batch', () => {
  it('accepts runs, a load time, or both', () => {
    expect(parseBatch('{"r":{"leak":2,"thai":1},"l":8}')).toEqual({ r: { leak: 2, thai: 1 }, l: 8 });
    expect(parseBatch('{"l":0}')).toEqual({ l: 0 });
    expect(parseBatch(`{"r":{"aeo":${MAX_RUNS}}}`)).toEqual({ r: { aeo: MAX_RUNS } });
  });
  it.each([
    ['bad JSON', '{"r":'],
    ['nothing', ''],
    ['an empty object', '{}'],
    ['no runs', '{"r":{}}'],
    ['a list', '[1]'],
    ['null', 'null'],
    ['an unknown tool', '{"r":{"mining":1}}'],
    ['a built-in name', '{"r":{"__proto__":1}}'],
    ['a known tool beside an unknown one', '{"r":{"leak":1,"x":1}}'],
    ['an unknown field', '{"l":1,"id":"abc"}'],
    ['zero', '{"r":{"leak":0}}'],
    ['negative', '{"r":{"leak":-3}}'],
    ['huge', '{"r":{"leak":1e9}}'],
    ['a fraction', '{"r":{"leak":1.5}}'],
    ['text for a number', '{"r":{"leak":"1"}}'],
    ['a negative load time', '{"l":-1}'],
    ['a bucket that does not exist', `{"l":${BUCKETS}}`],
  ])('drops %s', (_, text) => expect(parseBatch(text)).toBeUndefined());
});

describe('the counting address', () => {
  it('stores a good batch under its own key', async () => {
    const s = new Memory();
    expect((await receive(post('{"r":{"leak":1}}'), () => s, at('2030-01-05'), 'a')).status).toBe(204);
    expect((await receive(post('{"l":3}'), () => s, at('2030-01-05'), 'b')).status).toBe(204);
    expect([...s.data]).toEqual([['raw/2030-01-05/a', '{"r":{"leak":1}}'], ['raw/2030-01-05/b', '{"l":3}']]);
  });
  it('never writes over a batch', async () => {
    const s = new Memory();
    await receive(post('{"l":3}'), () => s, at('2030-01-05'), 'a');
    expect((await receive(post('{"l":9}'), () => s, at('2030-01-05'), 'a')).status).toBe(409);
    expect([...s.data.values()]).toEqual(['{"l":3}']);
  });
  it('refuses the rest and stores nothing', async () => {
    const s = new Memory();
    const status = async (r: Request) => (await receive(r, () => s)).status;
    expect(await status(post('nope'))).toBe(400);
    expect(await status(post(' '.repeat(MAX_BYTES + 1)))).toBe(413);
    expect(await status(post('{"l":1}', { origin: 'https://other.test' }))).toBe(403);
    expect(await status(new Request('https://site.test/api/count', { method: 'POST', body: '{"l":1}' }))).toBe(403);
    expect(await status(new Request('https://site.test/api/count'))).toBe(405);
    expect(s.data.size).toBe(0);
  });
  it('stops reading a long body that hides its size', async () => {
    let sent = 0;
    const body = new ReadableStream({ pull: (c) => (sent++ < 1000 ? c.enqueue(new Uint8Array(100)) : c.close()) });
    const req = new Request('https://site.test/api/count', { method: 'POST', body, headers: { origin: 'https://site.test' }, duplex: 'half' } as RequestInit);
    expect((await receive(req, () => new Memory())).status).toBe(413);
    expect(sent).toBeLessThan(20);
  });
  it('keeps previews away from the real numbers', () => {
    expect(storeName({ context: 'production', published: true })).toBe('counts');
    for (const d of [{ context: 'deploy-preview' }, { context: 'dev' }, { context: 'production', published: false }, undefined]) expect(storeName(d)).toBe('counts-test');
  });
});

describe('buckets', () => {
  it('puts a time in the first bucket that holds it', () => {
    expect(bucketOf(1)).toBe(0);
    expect(bucketOf(100)).toBe(0);
    expect(bucketOf(101)).toBe(1);
    expect(bucketOf(30000)).toBe(BUCKETS - 2);
    expect(bucketOf(1e9)).toBe(BUCKETS - 1);
    expect([...EDGES].sort((a, b) => a - b)).toEqual(EDGES);
  });
  it('gives the true percentile of days added together, not the average of each day', () => {
    const fast = load({ 4: 900 });
    const slow = load({ 29: 100 });
    expect(percentile(fast, 0.75)).toBe(500);
    expect(percentile(slow, 0.75)).toBe(3000);
    const both = addBuckets(fast, slow);
    expect(percentile(both, 0.75)).toBe(500);
    expect(percentile(both, 0.9)).toBe(500);
    expect(percentile(both, 0.91)).toBe(3000);
    expect(percentile(both, 0.99)).toBe(3000);
  });
  it('handles none, one, and slower than the last bucket', () => {
    expect(percentile(load({}), 0.75)).toBeUndefined();
    expect(percentile(load({ 3: 1 }), 0.99)).toBe(400);
    expect(percentile(load({ [BUCKETS - 1]: 1 }), 0.5)).toBe(Infinity);
  });
});

describe('the daily total', () => {
  const fill = (s: Memory, day: string, n: number, from = 0) => {
    for (let i = from; i < from + n; i++) s.data.set(`raw/${day}/${id(i)}`, '{"r":{"leak":1},"l":8}');
  };
  /** A clock that moves one step each time it is read, so `limit: 0` allows one chunk a run. */
  const ticking = () => {
    let t = 0;
    return () => t++;
  };

  it('adds up finished days only, and twice is the same as once', async () => {
    const s = new Memory();
    fill(s, '2030-01-04', 7);
    fill(s, '2030-01-05', 2);
    await totalUp(s, at('2030-01-05'));
    const once = new Map(s.data);
    await totalUp(s, at('2030-01-05'));
    expect(s.data).toEqual(once);
    expect(s.day('2030-01-04')).toMatchObject({ runs: { leak: 7 }, batches: 7, final: false });
    expect(s.day('2030-01-05')).toBeNull();
    expect(s.raw()).toBe(9);
  });
  it('removes batches after the grace period, one run after the final total, and never counts the day again', async () => {
    const s = new Memory();
    fill(s, '2030-01-04', 7);
    await totalUp(s, at('2030-01-05'));
    await totalUp(s, at('2030-01-06'));
    expect(s.day('2030-01-04')?.final).toBe(true);
    expect(s.raw()).toBe(7);
    expect((await totalUp(s, at('2030-01-06', '01:17:00'))).removed).toBe(7);
    fill(s, '2030-01-04', 1);
    await totalUp(s, at('2030-01-07'));
    expect(s.day('2030-01-04')?.batches).toBe(7);
    expect(s.raw()).toBe(0);
  });
  it('picks up batches that arrive late, before and after the ones already counted', async () => {
    const s = new Memory();
    fill(s, '2030-01-04', 5);
    await totalUp(s, at('2030-01-05'));
    s.data.set('raw/2030-01-04/00-late', '{"l":1}');
    s.data.set('raw/2030-01-04/ff-late', '{"l":1}');
    await totalUp(s, at('2030-01-06'));
    expect(s.day('2030-01-04')).toMatchObject({ batches: 7, final: true });
  });
  it('starts a second count from nothing, even if the first left its notes behind', async () => {
    const s = new Memory();
    fill(s, '2030-01-04', 5);
    await totalUp(s, at('2030-01-05'));
    s.data.set('work/2030-01-04', JSON.stringify({ ...s.day('2030-01-04'), last: `raw/2030-01-04/${id(4)}` }));
    s.data.set('raw/2030-01-04/00-late', '{"l":1}');
    await totalUp(s, at('2030-01-06'));
    expect(s.day('2030-01-04')).toMatchObject({ batches: 6, final: true });
  });
  it('keeps the fuller total if batches went missing, and skips a damaged one', async () => {
    const s = new Memory();
    fill(s, '2030-01-04', 5);
    s.data.set('raw/2030-01-04/aa-bad', '{oops');
    await totalUp(s, at('2030-01-05'));
    expect(s.day('2030-01-04')?.batches).toBe(5);
    s.data.delete(`raw/2030-01-04/${id(0)}`);
    await totalUp(s, at('2030-01-06'));
    expect(s.day('2030-01-04')).toMatchObject({ batches: 5, final: true });
  });
  it('gets through a huge day with the same small limit on every run, then the days behind it', async () => {
    const s = new Memory();
    fill(s, '2030-01-03', 5000);
    fill(s, '2030-01-04', 20);
    const seen: number[] = [];
    let runs = 0;
    for (; runs < 100 && !s.day('2030-01-04'); runs++) {
      await totalUp(s, at('2030-01-05'), { limit: 0, clock: ticking() });
      seen.push((JSON.parse(s.data.get('work/2030-01-03') ?? '{"batches":5000}') as Day).batches);
      const page = await readStats(s);
      if (!s.day('2030-01-03')) expect(page).toMatchObject({ since: '2030-01-03', days: [] });
    }
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(new Set(seen).size).toBeGreaterThan(5);
    expect(s.day('2030-01-03')).toMatchObject({ batches: 5000, runs: { leak: 5000 } });
    expect(s.day('2030-01-04')?.batches).toBe(20);
    for (let i = 0; i < 100; i++) await totalUp(s, at('2030-01-07'), { limit: 0, clock: ticking() });
    expect(s.day('2030-01-03')).toMatchObject({ batches: 5000, final: true });
    expect(s.day('2030-01-04')).toMatchObject({ batches: 20, final: true });
    expect([...s.data.keys()].filter((k) => k.startsWith('work/'))).toEqual([]);
  });
  it('never counts twice, wherever a run dies', async () => {
    let died = 0;
    for (let dieAt = 1; dieAt <= died + 1; dieAt++) {
      const s = new Memory();
      fill(s, '2030-01-04', 300);
      let writes = 0;
      // From the chosen write on, nothing works any more, as when Netlify stops a run.
      const alive = () => ++writes < dieAt || Promise.reject(new Error('stopped'));
      const dying = Object.assign(Object.create(s) as Memory, {
        setJSON: async (...a: Parameters<Memory['setJSON']>) => (await alive(), s.setJSON(...a)),
        delete: async (k: string) => (await alive(), s.delete(k)),
      });
      for (const day of ['2030-01-05', '2030-01-06', '2030-01-07']) for (let i = 0; i < 20; i++) await totalUp(dying, at(day), { limit: 0, clock: ticking() }).catch(() => {});
      if (writes >= dieAt) died = dieAt;
      const half = s.day('2030-01-04');
      if (half) expect(half.batches).toBe(300);
      for (let i = 0; i < 40; i++) await totalUp(s, at('2030-01-06'), { limit: 0, clock: ticking() });
      expect(s.day('2030-01-04')).toMatchObject({ batches: 300, final: true });
      if (dieAt > 60) break;
    }
    expect(died).toBeGreaterThan(30);
  }, 30_000);
  it('goes on to other days when one can’t be read, and says that day is waiting', async () => {
    const s = new Memory();
    fill(s, '2030-01-02', 3);
    fill(s, '2030-01-03', 3);
    fill(s, '2030-01-04', 3);
    const get = s.get;
    s.get = async (k) => (k.startsWith('raw/2030-01-03') ? Promise.reject(new Error('no answer')) : get(k));
    expect(await totalUp(s, at('2030-01-05'))).toMatchObject({ counted: ['2030-01-02', '2030-01-04'], failed: ['2030-01-03'] });
    const page = await readStats(s);
    expect(page.through).toBe('2030-01-04');
    expect(page.days.slice(-3).map((d) => d.waiting ?? false)).toEqual([false, true, false]);
  });
  it('gets to every other day when one eats all the time, on nightly runs', async () => {
    const s = new Memory();
    const days = Array.from({ length: 12 }, (_, i) => `2030-01-${String(i + 1).padStart(2, '0')}`);
    for (const d of days) fill(s, d, 3);
    let time = 0;
    const get = s.get;
    s.get = async (k) => {
      if (!k.startsWith('raw/2030-01-05')) return get(k);
      time += 100;
      throw new Error('no answer');
    };
    for (const night of ['2030-01-13', '2030-01-14', '2030-01-15']) for (let h = 0; h < 6; h++) await totalUp(s, at(night, `0${h}:17:00`), { limit: 50, clock: () => time });
    expect(days.filter((d) => !s.day(d)?.final)).toEqual(['2030-01-05']);
  });
  it('ends the chart before the last days when those aren’t counted yet', async () => {
    const s = new Memory();
    fill(s, '2030-01-03', 3);
    await totalUp(s, at('2030-01-04'));
    fill(s, '2030-01-04', 3);
    const get = s.get;
    s.get = async (k) => (k.startsWith('raw/2030-01-04') ? Promise.reject(new Error('no answer')) : get(k));
    await totalUp(s, at('2030-01-05'));
    expect((await readStats(s)).through).toBe('2030-01-03');
  });
  it('has the whole month on the 1st of the next one', async () => {
    const s = new Memory();
    for (let d = 1; d <= 31; d++) fill(s, `2030-01-${String(d).padStart(2, '0')}`, 1);
    fill(s, '2030-02-01', 1);
    await totalUp(s, at('2030-02-01'));
    expect((await readStats(s)).month).toEqual({ month: '2030-01', runs: 31, tools: { leak: 31 } });
    await totalUp(s, at('2030-02-02'));
    expect((await readStats(s)).month).toEqual({ month: '2030-02', runs: 1, tools: { leak: 1 } });
  });
});

describe('what the page is told', () => {
  it('says nothing was counted, then since when', async () => {
    const s = new Memory();
    expect(await readStats(s)).toEqual({ since: null, through: null, month: null, load: null, days: [] });
    await receive(post('{"l":1}'), () => s, at('2030-01-05'), id(1));
    expect((await readStats(s)).since).toBe('2030-01-05');
    await totalUp(s, at('2030-01-05', '13:00:00'));
    expect(await readStats(s)).toMatchObject({ since: '2030-01-05', days: [] });
  });
  it('gives totals for the month and the last 30 days', async () => {
    const s = new Memory();
    for (const [day, n] of [['2029-12-31', 3], ['2030-01-02', 120]] as const) for (let i = 0; i < n; i++) await receive(post('{"r":{"thai":1},"l":8}'), () => s, at(day), id(i));
    await totalUp(s, at('2030-01-03'));
    const r = await readStats(s);
    expect(r).toMatchObject({ since: '2029-12-31', through: '2030-01-02', month: { month: '2030-01', runs: 120, tools: { thai: 120 } }, load: { loads: 123, p75: 900, p99: 900 } });
    expect(r.days).toHaveLength(30);
    expect(r.days.slice(-3)).toEqual([{ day: '2029-12-31', runs: 3, loads: 3, p75: 900 }, { day: '2030-01-01', runs: 0, loads: 0 }, { day: '2030-01-02', runs: 120, loads: 120, p75: 900 }]);
  });
  it('gives no 99th percentile for a small sample', async () => {
    const s = new Memory();
    const load = async (n: number) => {
      s.data.clear();
      for (let i = 0; i < n; i++) s.data.set(`raw/2030-01-02/${id(i)}`, '{"l":8}');
      await totalUp(s, at('2030-01-03'));
      return (await readStats(s)).load;
    };
    expect(await load(99)).toEqual({ loads: 99, p75: 900 });
    expect(await load(100)).toEqual({ loads: 100, p75: 900, p99: 900 });
  });
});

describe('what breaks first', () => {
  it('lists the stages in the order they happen', () => {
    expect(STAGES.map((s) => s.at)).toEqual(STAGES.map((s) => s.at).sort((a, b) => a - b));
    expect(LIMIT_AT.calls * VISIT.calls).toBeCloseTo(PLAN.edgeCalls);
    expect((LIMIT_AT.traffic * VISIT.KB) / 1e6).toBeCloseTo(PLAN.trafficGB);
  });
  it('says a stage is due exactly when its limit is reached', () => {
    for (const s of STAGES.slice(1)) {
      const due = (n: number) => Number.parseInt(growth(n).due, 10);
      expect(due(Math.ceil(s.at))).toBeGreaterThan(due(Math.floor(s.at) - 1));
    }
  });
  it('covers both ends of the slider', () => {
    expect(visitsAt(3)).toBe(1000);
    expect(visitsAt(5.5)).toBe(300_000);
    expect(growth(1000)).toMatchObject({ visits: '1,000', rate: 'Under 0.1 a second' });
    expect(growth(10_000_000)).toMatchObject({ visits: '10,000,000', rate: '12 a second', due: `${STAGES.length} of ${STAGES.length} steps due.` });
  });
});
