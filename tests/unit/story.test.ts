import { describe, expect, it } from 'vitest';
import { finish, send, step, toDot } from '../../src/scripts/story-dots';
import { SEED, SHARE } from '../../src/demos/leak';
import { leakTest } from '../../src/lib/maths/leak';
import { guessers } from '../../src/lib/maths/luck';
import { batch, FIRST_BATCH, route } from '../../src/lib/maths/triage';
import { WORDS } from '../../src/scripts/story-ink';
import { frame, noise, shapes, word, type Area, type Ink, type Spot } from '../../src/scripts/story-shapes';

const AREAS: Area[] = [
  { width: 1280, height: 743, beside: true },
  { width: 844, height: 333, beside: true },
  { width: 1680, height: 993, beside: true },
  { width: 390, height: 365, beside: false },
  { width: 320, height: 200, beside: false },
];
/** A plain bar stands in for a word, because there is no canvas here. */
const ink: Ink = { width: 400, height: 260, lastLetter: 300, points: Array.from({ length: 4000 }, (_, i) => [i % 400, 100 + Math.floor(i / 400)]) };
const pictures: [string, (n: number, a: Area) => Spot[]][] = [['noise', noise], ...Object.entries(shapes), ['word', (n, a) => word(n, a, ink)]];

describe('story shapes', () => {
  for (const [name, draw] of pictures)
    for (const area of AREAS)
      it(`${name} fits ${area.width} by ${area.height}`, () => {
        for (const n of [1000, 600]) {
          const spots = draw(n, area);
          expect(spots).toHaveLength(n);
          for (const s of spots) {
            expect(Number.isFinite(s.x) && Number.isFinite(s.y)).toBe(true);
            expect(s.x).toBeGreaterThanOrEqual(0);
            expect(s.x).toBeLessThanOrEqual(area.width);
            expect(s.y).toBeGreaterThanOrEqual(0);
            expect(s.y).toBeLessThanOrEqual(area.height);
          }
        }
      });

  it('uses both colours in every picture, and the same dots each time', () => {
    for (const [name, draw] of pictures) {
      const spots = draw(1000, AREAS[0]!);
      expect(draw(1000, AREAS[0]!)).toEqual(spots);
      if (name !== 'noise') expect(new Set(spots.map((s) => s.hot)).size, name).toBe(2);
    }
  });

  it('keeps a picture beside the words clear of them', () => {
    for (const [name, draw] of pictures) if (name !== 'noise') for (const s of draw(1000, AREAS[0]!)) expect(s.x).toBeGreaterThan(1280 * 0.45);
  });

  it('colours the slowest tenth of the visits', () => {
    for (const area of AREAS) {
      const spots = shapes.tail(1000, area);
      const orange = spots.filter((s) => s.hot);
      expect(orange.length / 1000).toBeCloseTo(0.1, 1);
      expect(orange.length).toBeGreaterThan(90);
      expect(orange.length).toBeLessThan(110);
      expect(Math.min(...orange.map((s) => s.x))).toBeGreaterThan(Math.max(...spots.filter((s) => !s.hot).map((s) => s.x)));
    }
  });

  it('keeps the shed pile no wider than the block above it', () => {
    for (const area of AREAS) {
      const spots = shapes.shed(1000, area);
      const f = frame(area);
      for (const s of spots.filter((d) => d.hot)) {
        expect(s.x).toBeGreaterThanOrEqual(f.x + 0.14 * f.w - 0.01);
        expect(s.x).toBeLessThanOrEqual(f.x + 0.86 * f.w + 0.01);
      }
    }
  });

  it('spells the Thai word for a typo with the key next to the right one', () => {
    expect(WORDS.thai.start + WORDS.thai.end).toBe('คำผิก');
  });

  it('survives a word with no pixels', () => {
    for (const s of word(1000, AREAS[0]!, { ...ink, points: [] })) expect(Number.isFinite(s.x + s.y)).toBe(true);
  });
});

describe('story dots', () => {
  const area = AREAS[0]!;
  const settle = (dots: ReturnType<typeof toDot>[], mouse?: { x: number; y: number }): number => {
    for (let i = 1; i <= 2000; i++) if (!step(dots, mouse)) return i;
    return Infinity;
  };

  it('settle on their places, then stop', () => {
    const dots = noise(1000, area).map(toDot);
    send(dots, shapes.gate(1000, area), () => 5);
    expect(settle(dots)).toBeLessThan(240);
    for (const d of dots) expect(Math.hypot(d.x - d.toX, d.y - d.toY)).toBeLessThan(1);
  });

  it('stop with the mouse resting anywhere on them, and leave it room', () => {
    for (const draw of Object.values(shapes))
      for (let x = 600; x < 1250; x += 90)
        for (let y = 100; y < 700; y += 90) {
          const dots = draw(1000, area).map(toDot);
          expect(settle(dots, { x, y })).toBeLessThan(600);
          expect(dots.filter((d) => Math.hypot(d.x - x, d.y - y) < 30).length).toBeLessThan(3);
        }
  });

  it('can finish at once', () => {
    const dots = noise(1000, area).map(toDot);
    send(dots, shapes.land(1000, area), () => 9);
    finish(dots);
    expect(step(dots, undefined)).toBe(false);
    expect(dots.map(({ x, y }) => [x, y])).toEqual(shapes.land(1000, area).map(({ x, y }) => [x, y]));
  });
});

describe('the last band of the home page', () => {
  it('quotes the numbers a visitor sees when the demos open', () => {
    const tasks = batch(FIRST_BATCH);
    expect(Math.max(...guessers(100))).toBe(62);
    expect([tasks.filter((t) => route(t).lane !== 'ai').length, tasks.length]).toEqual([7, 9]);
    expect(Math.round(leakTest(SEED, SHARE).score)).toBe(80);
  });
});
