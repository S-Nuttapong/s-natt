import { readFileSync } from 'node:fs';
import { describe as group, expect, it } from 'vitest';
import { describe, rows, SORTER_ROW } from '../../src/components/pages/cases';
import { picture } from '../../src/components/pages/dots';
import { at, average, beyond, fromChart, heights, LOADS, PERCENTILES } from '../../src/components/pages/loads';

group('the work page promises only what it has', () => {
  const cases = [{ id: 'a' }, { id: 'b' }];
  const short = { need: 'x' };
  const long = { need: 'x', hard: 'w', idea: 'y', unsure: 'z' };
  const demo = { need: 'x', hard: 'w', idea: 'y' };
  const row = (id: string, href?: string) => ({ id, title: id, what: '', result: '', ...(href && { href }) });
  const START = 'Each one started with a question. Open the story under it for who needed it';
  it('stops at what’s there when a story is short', () => {
    for (const other of [short, long, demo]) {
      const { intro, description } = describe(cases, { a: short, b: other });
      expect(intro).toBe(`${START} and why.`);
      expect(description).not.toMatch(/changed/);
    }
  });
  it('makes the full promise when every story keeps it', () => {
    const { intro, description } = describe(cases, { a: long, b: long });
    expect(intro).toBe(`${START}, what made it hard, and what I still don’t know.`);
    expect(description).toMatch(/what changed/);
  });
  it('doesn’t promise doubts when one row has none', () => {
    expect(describe(cases, { a: long, b: demo }).intro).toBe(`${START} and why.`);
  });
  it('is right for the committed data', () => {
    const site = JSON.parse(readFileSync('src/data/site.json', 'utf8'));
    const all = rows(site.cases);
    const { intro } = describe(all, site.stories);
    const full = all.every((c) => site.stories[c.id].hard && site.stories[c.id].unsure);
    expect(intro.includes('what I still don’t know')).toBe(full);
    for (const c of all) expect(site.stories[c.id].need).toBeTruthy();
  });
  it('shows that slow tools and heavy apps had different causes', () => {
    const site = JSON.parse(readFileSync('src/data/site.json', 'utf8'));
    const c = site.cases.find((x: { id: string }) => x.id === 'unused-code');
    expect(`${c.what} ${c.result} ${site.stories['unused-code'].idea ?? ''}`).toMatch(/slow[\s\S]*(different causes|measured them apart)/i);
  });
  it('adds the sorter once, after the slowest visitors', () => {
    expect(rows([row('web-perf'), row('b')]).map((c) => c.id)).toEqual(['web-perf', 'sorter', 'b']);
    expect(rows([row('b')]).map((c) => c.id)).toEqual(['sorter', 'b']);
    expect(rows([row('a'), row('b', '/work/agent-triage/')]).map((c) => c.id)).toEqual(['a', 'b']);
    expect(SORTER_ROW.where).toBe('A demo you can try');
  });
});

group('simulated page loads', () => {
  it('hide the slow tenth in the average', () => {
    expect(average.toFixed(1)).toBe('1.2');
    expect(at(90).toFixed(1)).toBe('2.2');
    expect(at(99.5).toFixed(1)).toBe('5.5');
    expect(beyond).toBe(4);
  });
  it('are quick for half, and a different world for the last few', () => {
    expect(at(50)).toBeLessThan(1);
    expect(at(99) / at(50)).toBeGreaterThan(5);
  });
  it('never go down as the percentile goes up', () => {
    const values = PERCENTILES.map(at);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(LOADS).toBe(4000);
    expect(Math.max(...heights)).toBe(100);
  });
});

group('dot pictures', () => {
  it.each(['tail', 'gate', 'shed'] as const)('%s keeps every dot inside, in two colours', (scene) => {
    const p = picture(scene);
    const dots = [...`${p.ink}${p.hot}`.matchAll(/M([\d.]+) ([\d.]+)h0/g)];
    expect(dots).toHaveLength(300);
    expect(p.hot).not.toBe('');
    for (const [, x, y] of dots) {
      expect(Number(x)).toBeGreaterThanOrEqual(1.5);
      expect(Number(x)).toBeLessThanOrEqual(p.width - 1.5 + 0.05);
      expect(Number(y)).toBeGreaterThanOrEqual(1.5);
      expect(Number(y)).toBeLessThanOrEqual(p.height - 1.5 + 0.05);
    }
  });
});

it('fills the chart’s own numbers into words elsewhere', () => {
  expect(fromChart('{average} and {tail}')).toBe(`${average.toFixed(1)} and ${at(90).toFixed(1)}`);
});
