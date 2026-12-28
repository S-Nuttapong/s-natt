import { describe as group, expect, it } from 'vitest';
import { describe, rows, SORTER_ROW } from '../../src/components/pages/cases';
import { picture } from '../../src/components/pages/dots';
import { at, average, beyond, heights, LOADS, PERCENTILES } from '../../src/components/pages/loads';

group('the work page promises only what it has', () => {
  const cases = [{ id: 'a' }, { id: 'b' }];
  const short = { need: 'x' };
  const long = { need: 'x', idea: 'y', unsure: 'z' };
  const demo = { need: 'x', idea: 'y' };
  const row = (id: string, href?: string) => ({ id, title: id, what: '', result: '', ...(href && { href }) });
  it('with short stories', () => {
    const { intro, description } = describe(cases, { a: short, b: short });
    expect(intro).not.toMatch(/hard|solved|don’t know/);
    expect(description).not.toMatch(/changed/);
  });
  it('with some full stories', () => {
    const { intro, description } = describe(cases, { a: short, b: long });
    expect(intro).toMatch(/where I can say more/);
    expect(description).not.toMatch(/changed/);
  });
  it('with full stories', () => {
    const { intro, description } = describe(cases, { a: long, b: long });
    expect(intro).toMatch(/what I still don’t know/);
    expect(description).toMatch(/what changed/);
  });
  it('doesn’t promise doubts when one row has none', () => {
    expect(describe(cases, { a: long, b: demo }).intro).toMatch(/where I can say more/);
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
