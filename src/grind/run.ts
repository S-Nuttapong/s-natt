/** Runs the model, or replays a recorded run, and draws both the same way. Loaded only when asked for. */
import { calm } from '../lib/dom';
import { askPoint, type PointRun, type Result, type Try } from './ask';
import { Model } from './model';
import { MODELS, modelId, RUNTIME_MB, stored, type Size } from './models';
import { findQuote } from './quote';

export interface Recording {
  date: string;
  model: string;
  browser: string;
  gpu: string;
  asked: string;
  have: string;
  loadMs: number;
  points: PointRun[];
}
export interface View {
  /** The list the answers go into, one item for each point, in order. */
  items: HTMLElement[];
  have: string;
  lines: HTMLElement;
  bar: HTMLElement;
  /** Read aloud by screen readers, so only for news. The count beside it changes quietly. */
  say: (text: string, count?: string) => void;
  /** False once the visitor scrolls: from then on the page is theirs. */
  following: () => boolean;
}

const NAMES: Record<Result, string> = { met: 'Met', partly: 'Partly', missing: 'Missing', unconfirmed: 'Not confirmed' };
const WHY: Partial<Record<Try['check'], string>> = {
  absent: 'which isn’t in your text',
  request: 'which is only in the request',
  short: 'which is too short to mean anything',
};

const el = (tag: string, text = '', cls = ''): HTMLElement => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

function failed(t: Try): string {
  if (t.check === 'unreadable') return 'its reply couldn’t be read';
  if (t.check === 'empty') return `it said ${t.answer}, with no quote`;
  return `it said ${t.answer} and quoted “${(t.quote ?? '').slice(0, 200)}”, ${WHY[t.check]}`;
}

export function answer(run: PointRun): HTMLElement {
  const box = el('div', '', 'said');
  const last = run.tries.at(-1);
  const main = el('p');
  main.append(el('b', NAMES[run.result]));
  if (last?.check === 'found') main.append(' ', el('q', last.quote));
  else if (run.result === 'missing') main.append(' ', el('span', 'The model says no line covers this.', 'm'));
  box.append(main);
  run.tries.forEach((t, i) => {
    if (t.check !== 'found' && t.check !== 'not needed') box.append(el('p', `${i ? 'Second' : 'First'} try failed the check: ${failed(t)}.`, 'm'));
  });
  const raw = el('details');
  raw.append(el('summary', `What the model wrote, ${(run.tries.reduce((a, t) => a + t.ms, 0) / 1000).toFixed(1)} seconds`));
  for (const t of run.tries) raw.append(el('code', t.raw.replace(/<think>\s*<\/think>\s*/, '')));
  box.append(raw);
  return box;
}

/** Scrolls down just enough to show an item, with room below it for what comes next. */
export function reveal(item: HTMLElement | undefined, v: Pick<View, 'following'>, room: number): void {
  if (!item || !v.following()) return;
  const box = item.getBoundingClientRect();
  const head = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
  // On a very short or zoomed screen, seeing the item matters more than the room below it.
  const over = Math.min(box.bottom + room - innerHeight, box.top - head);
  if (over > 0) scrollBy({ top: over, behavior: calm() ? 'auto' : 'smooth' });
}

/** Says under each wrong line why "met" isn't good enough. */
export function markWrong(items: HTMLElement[], wrong: number[]): void {
  for (const n of wrong) items[n - 1]?.querySelector('.said p')?.after(el('p', 'The line is real, but it doesn’t answer the point.', 'wrong'));
}

/** The visitor's own text, with every accepted quote marked and the points that used it. */
export function highlight(box: HTMLElement, have: string, runs: PointRun[], numbers: number[]): void {
  const used = runs.flatMap((r, i) => {
    const last = r.tries.at(-1);
    const at = last?.check === 'found' ? findQuote(last.quote ?? '', have) : undefined;
    return at ? [{ ...at, n: numbers[i] ?? i + 1 }] : [];
  });
  let from = 0;
  const rows = have.split('\n').map((line) => {
    const to = from + line.length;
    const hits = used.filter((u) => u.start < to && u.end > from);
    const p = el('p');
    if (!hits.length) p.append(line || '\u00A0');
    else {
      const a = Math.max(0, Math.min(...hits.map((h) => h.start)) - from);
      const b = Math.min(line.length, Math.max(...hits.map((h) => h.end)) - from);
      const ns = [...new Set(hits.map((h) => h.n))];
      p.append(line.slice(0, a), el('mark', line.slice(a, b)), line.slice(b), ' ', el('span', `${ns.length > 1 ? 'Points' : 'Point'} ${ns.join(', ')}`, 'm'));
    }
    from = to + 1;
    return p;
  });
  box.replaceChildren(el('h3', 'What you have, with the lines it used'), ...rows);
  box.hidden = false;
}

const fill = (bar: HTMLElement, part: number): void => {
  bar.setAttribute('aria-valuenow', String(Math.round(part * 100)));
  (bar.firstElementChild as HTMLElement).style.width = `${part * 100}%`;
};

function show(v: View, runs: PointRun[], total: number): void {
  const last = runs.at(-1);
  const item = v.items[runs.length - 1];
  if (!last || !item) return;
  item.querySelector('.said')?.remove();
  item.append(answer(last));
  item.dataset['is'] = last.result;
  // Points the visitor unticked keep their numbers, so these are places in the whole list.
  highlight(v.lines, v.have, runs, v.items.map((li) => [...(li.parentElement?.children ?? [])].indexOf(li) + 1));
  fill(v.bar, runs.length / total);
}

export function tally(runs: PointRun[]): string {
  const n = (r: Result): number => runs.filter((x) => x.result === r).length;
  return (['met', 'partly', 'missing', 'unconfirmed'] as const).filter((r) => n(r)).map((r) => `${n(r)} ${NAMES[r].toLowerCase()}`).join(', ');
}

let model: Model | undefined;
let loaded = '';

export function stop(): void {
  model?.stop();
  model = undefined;
  loaded = '';
}

/** Loads the model if needed, then asks about each point in turn. */
export async function live(size: Size, points: string[], asked: string, v: View): Promise<Omit<Recording, 'date' | 'browser' | 'gpu'>> {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('No WebGPU adapter');
  const id = modelId(size, adapter.features.has('shader-f16'));
  let loadMs = 0;
  if (!model || loaded !== id) {
    stop();
    const from = performance.now();
    const { mb, weights } = MODELS[size];
    const total = mb + RUNTIME_MB;
    fill(v.bar, 0);
    v.say((await stored())[size] === 'all' ? 'Starting the model.' : 'Connecting. Nothing has arrived yet.');
    const mine = new Model(({ stage, part, mb: arrived }) => {
      if (mine !== model) return;
      fill(v.bar, stage === 'download' ? Math.min(1, arrived / total) : part);
      if (stage === 'download') v.say('Downloading the model.', `${Math.round(arrived)} of about ${total.toLocaleString('en')}MB`);
      else v.say('Loading the model onto your graphics card.');
    });
    model = mine;
    try {
      await mine.load(id, weights);
    } catch (e) {
      if (model === mine) stop();
      throw e;
    }
    loaded = id;
    loadMs = Math.round(performance.now() - from);
  }
  const current = model;
  const runs: PointRun[] = [];
  fill(v.bar, 0);
  for (const [i, point] of points.entries()) {
    v.say(`Question ${i + 1} of ${points.length}.`);
    v.items[i]?.setAttribute('data-is', 'asking');
    reveal(v.items[i], v, 150);
    try {
      runs.push(await askPoint(point, v.have, asked, current.ask));
    } catch (e) {
      if (model === current) stop();
      throw e;
    }
    show(v, runs, points.length);
  }
  return { model: id, asked, have: v.have, loadMs, points: runs };
}

/** Room the model needs, against what the browser says it can give. */
export async function roomFor(size: Size): Promise<string | undefined> {
  const { quota, usage = 0 } = (await navigator.storage?.estimate?.().catch(() => undefined)) ?? {};
  const need = MODELS[size].mb + RUNTIME_MB;
  const free = quota === undefined ? Infinity : (quota - usage) / 1e6;
  return free < need * 1.05 ? `This browser has ${Math.max(0, Math.floor(free))}MB of room left, and the model needs ${need}MB. Free some disk space, or leave private browsing.` : undefined;
}

export interface Player {
  speed: number;
  skip: () => void;
  stop: () => void;
}

/** Plays a recorded run with its own timings. */
export function replay(rec: Recording, v: View, done: (whole: boolean) => void): Player {
  let timer = 0;
  let wake: (() => void) | undefined;
  const now = { state: 'play' as 'play' | 'skip' | 'stop' };
  const player: Player = {
    speed: 1,
    skip: () => ((now.state = 'skip'), wake?.()),
    stop: () => ((now.state = 'stop'), wake?.()),
  };
  const wait = async (ms: number): Promise<void> => {
    for (let left = ms; left > 0 && now.state === 'play'; left -= 50 * player.speed)
      await new Promise<void>((ok) => {
        wake = ok;
        clearTimeout(timer);
        timer = window.setTimeout(ok, Math.min(50, left / player.speed));
      });
  };
  const stopped = (): boolean => now.state === 'stop';
  void (async () => {
    const runs: PointRun[] = [];
    fill(v.bar, 0);
    v.say('Loading the model from this computer’s storage.');
    await wait(rec.loadMs);
    for (const [i, p] of rec.points.entries()) {
      if (stopped()) return done(false);
      if (now.state === 'play') v.say(`Question ${i + 1} of ${rec.points.length}.`);
      v.items[i]?.setAttribute('data-is', 'asking');
      if (now.state === 'play') reveal(v.items[i], v, 150);
      await wait(p.tries.reduce((a, t) => a + t.ms, 0));
      if (stopped()) return done(false);
      runs.push(p);
      show(v, runs, rec.points.length);
    }
    done(true);
  })();
  return player;
}

/** Moves to the results when they would otherwise be out of sight. */
export const bringUp = (e: HTMLElement): void => {
  if (e.getBoundingClientRect().top > innerHeight * 0.4 || e.getBoundingClientRect().top < 60) e.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
};
