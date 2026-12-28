import type { Meter, Mode, Limit, Need } from './types';
type Limited = Meter & { limit: Limit; at: number };
/** What the slider says. Used by the build and by the page, so the first view and every later one agree. */

export const loadAt = (slider: number) => Math.max(1, Math.round(Number((10 ** slider).toPrecision(2))));
export const say = (x: number) => (x >= 1e6 && x % 1e5 === 0 ? `${x / 1e6} million` : x.toLocaleString('en'));

/** Part of a limit in words: "50%", then "Just over", then "3 times". */
export function share(part: number) {
  const p = part * 100;
  return p < 1 ? 'Under 1%' : p <= 100 ? `${Math.round(p)}%` : part < 1.1 ? 'Just over' : `${say(Number(part.toPrecision(2)))} times`;
}
export const usage = (limit: Limit, load: number) => {
  const part = (limit.per * load) / limit.max;
  // "3 times of 100GB" isn't English, so "of" goes once the limit is past.
  const text = limit.text.replace('{p}', share(part));
  return { part, full: part > 1, text: part > 1 ? text.replace(/(times|over) of /, '$1 ') : text };
};

export function need(want: Need, load: number) {
  const x = want.per * load;
  const n = want.up ? Math.ceil(x - 1e-9) : Number(x.toFixed(want.digits));
  const least = 10 ** -want.digits;
  if (n === 1 && want.one) return want.one;
  if (!want.up && n < least && want.low) return want.low;
  return !want.up && n < least ? want.text.replace('{n}', `Under ${least}`) : want.text.replace('{n}', say(n));
}

/** Limited parts, the first to fill first. */
export const limits = (parts: Meter[]): Limited[] =>
  parts
    .filter((p): p is Meter & { limit: Limit } => !!p.limit && p.in !== 'later')
    .map((p) => ({ ...p, at: p.limit.max / p.limit.per }))
    .sort((a, b) => a.at - b.at);

const list = (a: string[]) => (a.length < 2 ? (a[0] ?? '') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
/** Down, never up: the limit is never later than this says. */
const about = (x: number) => {
  const step = 10 ** (Math.floor(Math.log10(x)) - 1);
  return say(Math.max(1, Math.floor(x / step + 1e-9) * step));
};

export function verdict(parts: Meter[], mode: Mode, load: number) {
  const all = limits(parts);
  const name = (p: Limited) => p.limit.name ?? `the ${p.title.toLowerCase()}`;
  const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const full = all.filter((p) => load > p.at);
  const next = all.find((p) => load <= p.at);
  const many = full.length > 1;
  const state = full.length ? `${list(full.map(name))} ${many ? 'are' : 'is'} ${full[0]!.limit.word ?? 'full'}` : '';
  const near = (p: Limited) => p.limit.near ?? `at about ${about(p.at)}`;
  if (mode === 'later') {
    if (!full.length)
      return { big: 'I wouldn’t build this yet', text: 'At this size, today’s version is enough. A bigger system would only be more to look after.' };
    if (next) return { big: 'I’d build part of this', text: `${upper(state)}, so I’d fix ${many ? 'those' : 'that'} first. The rest can wait.` };
    return { big: 'This is when I’d build it', text: `Today’s version can’t do this, because ${state}.` };
  }
  if (!full.length && next)
    return {
      big: 'Today’s version is enough',
      text: `${upper(name(next))} ${next.limit.turns ?? 'fills up'}${all.length > 1 ? ' first,' : ''} ${near(next)}.`,
    };
  return { big: upper(state), text: next ? `Next is ${name(next)}, ${near(next)}.` : 'Choose “If it had to grow” to see what I’d change.' };
}
