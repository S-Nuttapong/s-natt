/** The four parts of the wait, with the share web.dev suggests for each on a good page. */
export const PARTS = [
  { name: 'First byte', share: 0.4, start: 900, advice: 'Cache the page closer to the visitor.' },
  { name: 'Load delay', share: 0.1, start: 300, advice: 'The browser found your main image too late. Put it in the HTML.' },
  { name: 'Load time', share: 0.4, start: 700, advice: 'Now a smaller image will help.' },
  { name: 'Render delay', share: 0.1, start: 1600, advice: 'It has arrived, but a script or stylesheet is blocking it.' },
] as const;

export const GOOD_MS = 2500;

/** Which part is furthest over its share, and whether the page is already good. */
export function lcp(ms: readonly number[]): { total: number; worst: number; good: boolean; advice: string } {
  const total = ms.reduce((a, b) => a + b, 0);
  const over = ms.map((v, k) => v - PARTS[k]!.share * Math.min(total, GOOD_MS));
  const worst = over.indexOf(Math.max(...over));
  const good = total <= GOOD_MS;
  const part = PARTS[worst]!;
  return {
    total,
    worst,
    good,
    advice: `${good ? 'Within 2.5 seconds, so this is a good page. If you want more, start' : 'Start'} with ${part.name.toLowerCase()}. ${part.advice}`,
  };
}

/** 3500 -> "3.5 s", 2550 -> "2.55 s", so a page just over the line never looks like it's on it. */
export const seconds = (ms: number): string => `${(ms / 1000).toFixed(ms % 100 ? 2 : 1)} s`;
