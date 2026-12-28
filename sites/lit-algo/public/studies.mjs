import { S, rng, make, near, mid, sum, hits, luck, pc } from "./sample.mjs";

export function verdict({ leaks, fresh, total }) {
  if (leaks) return "dead";
  const margin = 1.96 * Math.sqrt(0.25 / total);
  if (margin > 0.2) return "parked";
  return fresh / total > 0.5 + margin ? "promising" : "dead";
}

function simulate(s, random) {
  const training = make(random, s.n, s.e);
  const test = make(random, s.n, s.e).map((row, i) =>
    i < s.n * s.leak ? training[i] : row,
  );
  const known = new Set(training.map((row) => JSON.stringify(row.x)));
  const seen = test.map((row) => known.has(JSON.stringify(row.x)));
  const freshRows = make(random, s.small ? 20 : 400, s.e, s.flip);
  const guess = () => Number(random() < 0.5);
  const guesses = [];
  let best = -1,
    answers,
    winner;
  for (let i = 0; i < s.N; i++) {
    let predict;
    if (s.N === 400) predict = guess;
    else if (s.near) {
      // Try different feature scales while preserving exact matches.
      const weight = i ? random() * 2 : 1;
      const scale = (p) => ({ y: p.y, x: [p.x[0] * weight, ...p.x.slice(1)] });
      const rows = training.map(scale);
      predict = (p) => near(rows, scale(p));
    } else {
      const rows = i
        ? training.map(() => training[Math.floor(random() * training.length)])
        : training;
      predict = mid(rows);
    }
    const trial = hits(test, predict),
      score = sum(trial);
    if (predict === guess) guesses.push(score);
    if (score > best) {
      best = score;
      answers = trial;
      winner = predict;
    }
  }
  const fresh = sum(hits(freshRows, winner));
  while (guesses.length < 400) guesses.push(sum(hits(test, guess)));
  const clean = answers.filter((_, i) => !seen[i]);
  const result = {
    answers,
    seen,
    leaks: sum(seen),
    clean: sum(clean),
    best,
    n: test.length,
    guesses,
    fresh,
    total: freshRows.length,
    chance: luck(test.length, best, s.N),
  };
  result.verdict = verdict(result);
  return result;
}

// Select illustrative examples, not a random sample of published outcomes.
export function run(index, seed) {
  const s = S[index],
    random = rng(Math.imul(seed, 97) + index * 7 + 1);
  for (let i = 0; i < 200; i++) {
    const q = simulate(s, random);
    if (q.best / q.n < (s.small ? 0.7 : 0.6)) continue;
    if (s.small && Math.abs(q.fresh / q.total - 0.5) > 0.16) continue;
    if (s.flip && q.fresh / q.total >= 0.5) continue;
    if (!s.small && !s.flip && !s.leak && s.e && q.verdict !== "promising")
      continue;
    if (
      !s.e &&
      (q.verdict !== "dead" || Math.abs(q.fresh / q.total - 0.5) > 0.048)
    )
      continue;
    return q;
  }
  throw Error("No illustrative sample");
}

export function probability(p) {
  return p > 0.99
    ? "Over 99%"
    : p < 0.001
      ? "Under 0.1%"
      : (100 * p).toFixed(p < 0.1 ? 1 : 0) + "%";
}
export const methods = [
  [
    "Rebuild it the way they did",
    "Score = correct answers ÷ test rows. Compare each prediction with its label.",
  ],
  [
    "Look for leaks",
    "Clean score = correct unseen answers ÷ unseen rows. Compare all four measurements with the training set.",
  ],
  [
    "Count the tries",
    "For n fair guesses, p = sum of C(n, i) ÷ 2ⁿ from i = correct to n. For N independent models, the chance of at least one such score is 1 − (1 − p)ᴺ. Related models need not be independent.",
  ],
  [
    "Test it on fresh data",
    "Use the winner once on new rows. A coin’s approximate range is 50% ± 1.96 × √(0.25 ÷ rows) × 100 percentage points. Park if the margin exceeds 20 points. Otherwise require a score above the range and no leaks.",
  ],
];
export function evidence(s, q) {
  const margin = 1.96 * Math.sqrt(0.25 / q.total);
  return [
    [
      pc(q.best, q.n) + "%",
      `${q.best} of ${q.n} right. The reported score is real.`,
    ],
    [
      q.leaks ? `${q.leaks} found` : "None",
      q.leaks
        ? `${q.leaks} test rows were also in the training data. Without them the score is ${pc(q.clean, q.n - q.leaks)}%.`
        : "No test row was in the training data.",
    ],
    [
      probability(q.chance),
      `They tried ${s.N} model${s.N === 1 ? "" : "s"} and kept the best. This is how often independent guessing would do at least as well.`,
    ],
    [
      pc(q.fresh, q.total) + "%",
      `${s.flip ? "At a different school, " : ""}${q.fresh} of ${q.total} new answers right. ${s.flip ? "It had learned one school’s habits. " : ""}A coin usually scores about ${pc(0.5 - margin, 1)}% to ${pc(0.5 + margin, 1)}% here.`,
    ],
  ];
}
