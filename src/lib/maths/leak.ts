import { rng } from '../random';

export const QUESTIONS = 200;
export type Cell = 'leaked' | 'lucky' | 'wrong';
export interface LeakResult {
  /** One per test question, in a shuffled order that stays put while the share changes. */
  cells: Cell[];
  /** Percent correct, not rounded. */
  score: number;
}
type Point = [x: number, y: number, answer: boolean];

/**
 * A model that has nothing to learn: 200 questions with coin-flip answers.
 * It answers each test question by copying the nearest example it knows.
 * `share` is how much of the test, in percent, was slipped into its training data.
 */
export function leakTest(seed: number, share: number): LeakResult {
  const u = rng(seed);
  const points = (): Point[] => Array.from({ length: QUESTIONS }, (): Point => [u(), u(), u() < 0.5]);
  const test = points();
  const train = points();
  const leaked = Math.round((QUESTIONS * Math.min(100, Math.max(0, share))) / 100);
  const known = [...train, ...test.slice(0, leaked)];
  const order = test.map((_, k) => [u(), k] as const).sort((a, b) => a[0] - b[0]);
  let right = 0;
  const cells = order.map(([, k]): Cell => {
    const [x, y, answer] = test[k]!;
    let best = Infinity;
    let guess = false;
    for (const [a, b, c] of known) {
      const d = (a - x) ** 2 + (b - y) ** 2;
      if (d < best) [best, guess] = [d, c];
    }
    const ok = guess === answer;
    if (ok) right++;
    return k < leaked ? 'leaked' : ok ? 'lucky' : 'wrong';
  });
  return { cells, score: (100 * right) / QUESTIONS };
}

export const tally = (cells: Cell[]): Record<Cell, number> => {
  const n = { leaked: 0, lucky: 0, wrong: 0 };
  for (const c of cells) n[c]++;
  return n;
};

/** SVG path of every square of one kind, on a grid 20 wide. */
export const gridPath = (cells: Cell[], kind: Cell): string =>
  cells.map((c, i) => (c === kind ? `M${(i % 20) * 32 + 3} ${Math.floor(i / 20) * 32 + 3}h26v26h-26z` : '')).join('');
