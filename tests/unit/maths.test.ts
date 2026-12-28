import { describe, expect, it } from 'vitest';
import { aeoSize } from '../../src/demos/aeo-size';
import { SEED, SHARE } from '../../src/demos/leak';
import { luckResult } from '../../src/demos/luck-check';
import { lanesHtml, opening } from '../../src/demos/triage';
import { answersNeeded, aeoProblem, noiseGap, percentText, SIZES } from '../../src/lib/maths/aeo';
import { DOT_ORDER, slowPages } from '../../src/lib/maths/fanout';
import { lcp, PARTS, seconds } from '../../src/lib/maths/lcp';
import { gridPath, leakTest, QUESTIONS, tally } from '../../src/lib/maths/leak';
import { atLeast, chanceText, guessers, luckAdvice, luckChance, luckProblem, typicalBest } from '../../src/lib/maths/luck';
import { quantile, servers } from '../../src/lib/maths/percentile';
import { batch, FIRST_BATCH, nextSeed, route, RULES } from '../../src/lib/maths/triage';

const mean = (x: number[]): number => x.reduce((a, b) => a + b, 0) / x.length;

describe('slow calls', () => {
  it.each([[20, 18], [69, 50], [100, 63]])('%i calls at 1%% each: %i%% of pages', (calls, percent) => {
    expect(Math.round(slowPages(calls))).toBe(percent);
  });
  it('has one dot per percent', () => expect(new Set(DOT_ORDER).size).toBe(100));
});

describe('percentiles', () => {
  const run = servers();
  it('starts at the numbers in the post', () => {
    const r = run(500, 900);
    expect(r.each.map(Math.round)).toEqual([141, 152, 2004]);
    expect(Math.round(r.average)).toBe(766);
    expect(Math.round(r.p95)).toBe(165);
    expect(r.p99).toBeGreaterThan(950);
    expect(r.p99).toBeLessThan(1050);
  });
  it('gives real numbers at both ends of each slider', () => {
    for (const n of [100, 4000]) for (const t of [100, 2000]) expect(Object.values(run(n, t)).flat().every((v) => v > 0 && Number.isFinite(v))).toBe(true);
  });
  it('uses the nearest rank', () => expect(quantile([1, 2, 3, 4], 0.5)).toBe(2));
});

describe('luck', () => {
  it('200 models, 100 questions, 62%: 88% of the time', () => expect(chanceText(luckChance(200, 100, 62))).toBe('88%'));
  it('1 model: 1.0%', () => expect(chanceText(luckChance(1, 100, 62))).toBe('1.0%'));
  it('changes its words at 0.1% and 20%', () => {
    expect(chanceText(0.0009)).toBe('Under 0.1%');
    expect(chanceText(0.001)).toBe('0.1%');
    expect(luckAdvice(0.2)).not.toBe(luckAdvice(0.21));
    expect(luckAdvice(0.21)).toContain('doesn’t show your model learned anything');
  });
  it('handles the ends', () => {
    expect(luckChance(1, 100, 0)).toBe(1);
    expect(luckChance(1, 1, 100)).toBeCloseTo(0.5);
    expect(chanceText(luckChance(1e9, 100_000, 100))).toBe('Under 0.1%');
    expect(atLeast(100_000, 50_000)).toBeCloseTo(0.501, 2);
  });
  it('says what is wrong with a box', () => {
    for (const [m, q, s, box] of [[NaN, 100, 62, 0], [0, 100, 62, 0], [-5, 100, 62, 0], [1.5, 100, 62, 0], [1e12, 100, 62, 0], [200, NaN, 62, 1], [200, 1e9, 62, 1], [200, 100, NaN, 2], [200, 100, -1, 2], [200, 100, 150, 2]] as const) expect(luckProblem(m, q, s)?.box).toBe(box);
    expect(luckProblem(200, 100, 62)).toBeUndefined();
  });
  it('says what the best of 100 guessers typically scores, as the home page does', () => {
    expect(typicalBest(100, 100)).toBe(62);
    expect(luckResult(100, 100, 62).text).toContain('The best of 100 pure guessers typically scores about 62%.');
    expect(luckResult(1, 100, 62).text).toContain('One pure guesser typically scores about 50%.');
  });
  it('finds the typical best score where half the winners reach it', () => {
    for (const [m, q] of [[1, 100], [10, 100], [200, 100], [1000, 100], [7, 13], [1e9, 5000], [3, 100_000], [1, 1], [1e9, 1]] as const) {
      const best = typicalBest(m, q);
      expect(luckChance(m, q, best)).toBeGreaterThanOrEqual(0.5 - 1e-6);
      if (best < 100) expect(luckChance(m, q, best + 100 / q)).toBeLessThan(0.5);
    }
  });
  it('best of many guessers is about 62% for 100', () => {
    const best = (n: number): number => mean(Array.from({ length: 60 }, (_, i) => Math.max(...guessers(n, i))));
    expect(best(100)).toBeGreaterThan(61);
    expect(best(100)).toBeLessThan(64);
  });
});

describe('leak', () => {
  it('nothing leaked averages about 50%', () => {
    const average = mean(Array.from({ length: 200 }, (_, i) => leakTest(i + 1, 0).score));
    expect(average).toBeGreaterThan(48.5);
    expect(average).toBeLessThan(51.5);
  });
  it('60% leaked averages about 80%', () => expect(Math.abs(mean(Array.from({ length: 200 }, (_, i) => leakTest(i + 1, 60).score)) - 80)).toBeLessThan(1.5));
  it('everything leaked gives 100%', () => {
    for (let i = 1; i < 30; i++) expect(leakTest(i, 100).score).toBe(100);
  });
  it('opens on the true averages', () => {
    expect(SHARE).toBe(60);
    expect([0, SHARE, 100].map((share) => leakTest(SEED, share).score)).toEqual([50, 80, 100]);
  });
  it('counts every square once', () => {
    const { cells } = leakTest(7, 60);
    const n = tally(cells);
    expect(n.leaked).toBe(120);
    expect(n.leaked + n.lucky + n.wrong).toBe(QUESTIONS);
    expect(gridPath(cells, 'wrong').split('M')).toHaveLength(n.wrong + 1);
  });
});

describe('AEO', () => {
  it('50 answers per group, nothing changed: a gap of 5 points 53% of the time', () => expect(percentText(noiseGap(50, 0.2, 0.05))).toBe('53%'));
  it('20% to 25% needs 1,094 per group', () => expect(answersNeeded(0.2, 0.25)).toBe(1094));
  it('agrees with adding up every pair', () => {
    const choose = (n: number, k: number): number => (k === 0 ? 1 : (choose(n, k - 1) * (n - k + 1)) / k);
    for (const [n, p, gap] of [[20, 0.2, 0.05], [37, 0.63, 0.1], [50, 0.02, 0.04]] as const) {
      const d = Array.from({ length: n + 1 }, (_, k) => choose(n, k) * p ** k * (1 - p) ** (n - k));
      let sum = 0;
      d.forEach((a, i) => d.forEach((b, j) => (sum += Math.abs(i - j) >= gap * n - 1e-9 ? a * b : 0)));
      expect(noiseGap(n, p, gap)).toBeCloseTo(sum, 9);
    }
  });
  it('falls as the groups grow, and survives the largest', () => {
    const chances = SIZES.map((n) => noiseGap(n, 0.2, 0.05));
    expect([...chances].sort((a, b) => b - a)).toEqual(chances);
    expect(noiseGap(100_000, 0.999, 0.001)).toBeGreaterThanOrEqual(0);
    expect(noiseGap(100_000, 0.5, 0.001)).toBeLessThan(1);
    expect(noiseGap(1, 0, 0.5)).toBe(0);
  });
  it('says what is wrong with a box', () => {
    for (const [a, b, n, box] of [[NaN, 25, 50, 0], [-1, 25, 50, 0], [100, 25, 50, 0], [20, NaN, 50, 1], [20, 20, 50, 1], [20, 10, 50, 1], [20, 101, 50, 1], [20, 20.01, 50, 1], [20, 25, NaN, 2], [20, 25, 0, 2], [20, 25, 2.5, 2], [20, 25, 1e9, 2]] as const) expect(aeoProblem(a, b, n)?.box).toBe(box);
    expect(aeoProblem(20, 25, 50)).toBeUndefined();
    expect(aeoProblem(0, 0.1, 1)).toBeUndefined();
  });
});

describe('the four waits', () => {
  it('starts with render delay', () => expect(lcp(PARTS.map((p) => p.start))).toMatchObject({ total: 3500, worst: 3, good: false }));
  it('is good at exactly 2.5 seconds, and not just over', () => {
    expect(lcp([1000, 250, 1000, 250]).good).toBe(true);
    expect(lcp([1050, 250, 1000, 250]).good).toBe(false);
    expect([seconds(2500), seconds(2550)]).toEqual(['2.5 s', '2.55 s']);
  });
  it('points at the only slow part', () => PARTS.forEach((_, k) => expect(lcp(PARTS.map((_, i) => (i === k ? 3000 : 50))).worst).toBe(k)));
});

describe('work sorter', () => {
  it('sends every package down exactly one lane, with the rule that did it', () => {
    for (let s = FIRST_BATCH; s < FIRST_BATCH + 57 * 200; s += 57)
      for (const p of batch(s)) {
        const { lane, rule } = route(p);
        expect(RULES[rule - 1]?.lane).toBe(lane);
        expect(RULES.slice(0, rule - 1).some((r) => r.test(p))).toBe(false);
      }
  });
  it('stops at the first rule', () => {
    expect(route({ name: 'x', fixed: false, nested: true, breaks: true })).toMatchObject({ lane: 'hu', rule: 1 });
    expect(route({ name: 'x', fixed: true, nested: true, breaks: true }).lane).toBe('pin');
    expect(route({ name: 'x', fixed: true, nested: false, breaks: false }).lane).toBe('bump');
  });
  it('always gives the agent something to do', () => {
    for (let s = FIRST_BATCH, i = 0; i < 200; i++) expect(batch((s = nextSeed(s))).some((p) => route(p).lane === 'ai')).toBe(true);
  });
  it('opens with 7 of 9 that don’t need an agent, as the home page says', () => {
    const first = batch(FIRST_BATCH);
    expect(first).toHaveLength(9);
    expect(first.filter((p) => route(p).lane === 'ai')).toHaveLength(2);
  });
  it('opens with something in every lane', () => expect(new Set(batch(FIRST_BATCH).map((p) => route(p).lane)).size).toBe(4));
});

describe('what the demos say', () => {
  it('opens the sorter on a package the agent gets, or one it shouldn’t have got', () => {
    for (let s = FIRST_BATCH, i = 0; i < 100; i++, s = nextSeed(s)) {
      const nine = batch(s);
      expect(route(opening(nine, false)!).lane).toBe('ai');
      expect(route(opening(nine, true)!).lane).not.toBe('ai');
      expect(lanesHtml(nine, false, opening(nine, false)).match(/aria-pressed="true"/g)).toHaveLength(1);
    }
  });
  it('states the rate the noise figure depends on', () => {
    const r = aeoSize(20, 25, 50);
    expect(r.big).toBe('1,094 each time');
    expect(r.text).toContain('53% of the time even if you stay at 20%');
    expect(aeoSize(5, 10, 50).text).toContain('24% of the time even if you stay at 5%');
    expect(aeoSize(20, 25, 2000).text).toContain('You have enough.');
  });
  it('explains a decimal number of answers', () => expect(aeoSize(20, 25, 2.5)).toMatchObject({ wrong: 2, text: expect.stringContaining('must be a whole number') }));
});
