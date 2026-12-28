import { rng } from '../random';

export const TRIES = [1, 10, 100, 1000] as const;

/**
 * Scores of `count` models that guess every answer on a 100-question test.
 * This seed gives a typical run: its best scores match the long-run averages, 50, 58, 62 and 66%.
 */
export function guessers(count = 1000, seed = 2438): number[] {
  const u = rng(seed);
  return Array.from({ length: count }, () => {
    let right = 0;
    for (let i = 0; i < 100; i++) if (u() < 0.5) right++;
    return right;
  });
}

/** Chance that one guesser gets at least `need` of `questions` yes-or-no questions right. */
export function atLeast(questions: number, need: number): number {
  if (need <= 0) return 1;
  let log = -questions * Math.LN2;
  let sum = 0;
  for (let i = 0; i <= questions; i++) {
    if (i >= need) sum += Math.exp(log);
    log += Math.log((questions - i) / (i + 1));
  }
  return Math.min(1, sum);
}

/** Chance that the best of `models` guessers scores `score` percent or more. */
export function luckChance(models: number, questions: number, score: number): number {
  const one = atLeast(questions, Math.ceil((questions * score) / 100 - 1e-9));
  return one >= 1 ? 1 : -Math.expm1(models * Math.log1p(-one));
}

/** The best score, in percent, that `models` guessers reach or beat at least half the time. */
export function typicalBest(models: number, questions: number): number {
  let log = -questions * Math.LN2;
  let tail = 0;
  // From a perfect score down, adding up the chance that one guesser does at least this well.
  for (let right = questions; right > 0; right--) {
    tail += Math.exp(log);
    if (tail >= 1 || -Math.expm1(models * Math.log1p(-tail)) >= 0.5) return (100 * right) / questions;
    log += Math.log(right / (questions - right + 1));
  }
  return 0;
}

export const MAX_MODELS = 1e9;
export const MAX_QUESTIONS = 100_000;

/** What is wrong with the three boxes, or undefined when they make sense. NaN means empty or not a number. */
export function luckProblem(models: number, questions: number, score: number): { box: 0 | 1 | 2; text: string } | undefined {
  if (!Number.isFinite(models)) return { box: 0, text: 'Type how many models you tried.' };
  if (models < 1 || !Number.isInteger(models)) return { box: 0, text: 'Models tried must be a whole number, 1 or more.' };
  if (models > MAX_MODELS) return { box: 0, text: 'Models tried can go up to 1 billion.' };
  if (!Number.isFinite(questions)) return { box: 1, text: 'Type how many questions were in the test.' };
  if (questions < 1 || !Number.isInteger(questions)) return { box: 1, text: 'Test questions must be a whole number, 1 or more.' };
  if (questions > MAX_QUESTIONS) return { box: 1, text: 'Test questions can go up to 100,000.' };
  if (!Number.isFinite(score)) return { box: 2, text: 'Type the best score you got.' };
  if (score < 0 || score > 100) return { box: 2, text: 'The best score has to be between 0 and 100.' };
  return undefined;
}

export function chanceText(p: number): string {
  const q = p * 100;
  if (p >= 1) return '100%';
  if (q > 99) return 'Over 99%';
  if (q < 0.1) return 'Under 0.1%';
  return q < 10 ? `${q.toFixed(1)}%` : `${Math.round(q)}%`;
}

export const luckAdvice = (p: number): string =>
  p > 0.2
    ? 'This score doesn’t show your model learned anything. Test the winner once on fresh data.'
    : p > 0.01
      ? 'Suggestive, not proof. Test the winner once on fresh data.'
      : 'Hard to explain by guessing. Now check for leaks.';
