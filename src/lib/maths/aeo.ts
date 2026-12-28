/**
 * Chance that two groups of `n` answers differ by `gap` points or more, in either direction,
 * when both have the same true rate. Exact, from the binomial distribution.
 */
export function noiseGap(n: number, rate: number, gap: number): number {
  const need = Math.max(0, Math.ceil(gap * n - 1e-9));
  if (need === 0) return 1;
  if (rate <= 0 || rate >= 1) return 0;
  const chance = new Float64Array(n + 1);
  // Start at the most likely count and work outwards, so nothing underflows.
  const top = Math.min(n, Math.floor((n + 1) * rate));
  const odds = rate / (1 - rate);
  chance[top] = 1;
  for (let k = top; k < n; k++) chance[k + 1] = chance[k]! * odds * ((n - k) / (k + 1));
  for (let k = top; k > 0; k--) chance[k - 1] = (chance[k]! / odds) * (k / (n - k + 1));
  const total = chance.reduce((a, b) => a + b, 0);
  let below = 0;
  let q = 0;
  for (let k = need; k <= n; k++) {
    below += chance[k - need]! / total;
    q += (chance[k]! / total) * below;
  }
  return Math.min(1, 2 * q);
}

const Z_975 = 1.959963984540054;
const Z_80 = 0.8416212335729143;

/** Answers each group needs to spot a change from `a` to `b`, at 5% significance and 80% power. */
export function answersNeeded(a: number, b: number): number {
  const m = (a + b) / 2;
  return Math.ceil(((Z_975 * Math.sqrt(2 * m * (1 - m)) + Z_80 * Math.sqrt(a * (1 - a) + b * (1 - b))) / (b - a)) ** 2);
}

/** Positions of the slider in the post. */
export const SIZES = [20, 50, 100, 200, 400, 700, 1100, 1500, 2000] as const;

export const MAX_ANSWERS = 100_000;

/** What is wrong with the three boxes, or undefined. Rates are percentages; NaN means empty or not a number. */
export function aeoProblem(now: number, hoped: number, answers: number): { box: 0 | 1 | 2; text: string } | undefined {
  if (!Number.isFinite(now)) return { box: 0, text: 'Type how often you’re mentioned today.' };
  if (now < 0 || now >= 100) return { box: 0, text: 'Today’s rate has to be 0 or more, and under 100.' };
  if (!Number.isFinite(hoped)) return { box: 1, text: 'Type the rate you hope to reach.' };
  if (hoped > 100) return { box: 1, text: 'The rate you hope for can’t be over 100.' };
  if (hoped <= now) return { box: 1, text: 'The rate you hope for has to be higher than today’s.' };
  if (hoped - now < 0.1 - 1e-9) return { box: 1, text: 'That rise is too small to measure. Try 0.1 points or more.' };
  if (!Number.isFinite(answers)) return { box: 2, text: 'Type how many answers you check each time.' };
  if (answers < 1 || !Number.isInteger(answers)) return { box: 2, text: 'Answers each time must be a whole number, 1 or more, like 50.' };
  if (answers > MAX_ANSWERS) return { box: 2, text: 'Answers each time can go up to 100,000.' };
  return undefined;
}

export const percentText = (p: number): string => (p < 0.005 ? 'Under 1%' : p > 0.995 ? 'Over 99%' : `${Math.round(p * 100)}%`);
