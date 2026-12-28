import { describe, expect, it } from 'vitest';
import { listHtml, summaryHtml, TEST, TRAIN } from '../../src/demos/leak-finder';
import { findLeaks, splitRow } from '../../src/lib/maths/rows';

const many = (n: number, f: (i: number) => string): string => Array.from({ length: n }, (_, i) => f(i)).join('\n');

describe('splitting a row', () => {
  it('keeps quoted commas together', () => expect(splitRow('"Smith, J",1, 2 ', ',')).toEqual(['smith, j', '1', '2']));
  it('reads doubled quotes and empty values', () => expect(splitRow('"a ""b"" c",,x,', ',')).toEqual(['a "b" c', '', 'x', '']));
  it('treats a stray quote as text', () => expect(splitRow('5" pipe,"open,2', ',')).toEqual(['5" pipe', '"open', '2']));
});

describe('leak finder', () => {
  it('finds the example’s copy and near copy', () => {
    const r = findLeaks(TRAIN, TEST);
    expect(r).toMatchObject({ exact: 1, near: 1, test: 4, header: true });
    expect(r.matches.map((m) => [m.kind, m.testLine, m.trainLine])).toEqual([['copy', 2, 4], ['near', 4, 3]]);
    expect(r.matches.map((m) => m.text)).toEqual(['B07,46,217,5200', 'A13,40,195,3300']);
  });
  it('sees through quotes, case, spaces and Windows line ends', () => expect(findLeaks('"Smith, J",1,2\r\nx,3,4', 'smith,1,2\n"SMITH, J" , 1,2').exact).toBe(1));
  it('doesn’t confuse a quoted comma with two values', () => expect(findLeaks('"a,b",1', 'a,b,1').exact).toBe(0));
  it('reads tabs, semicolons and Thai', () => {
    expect(findLeaks('ก\t1\t2', 'ก\t1\t3').near).toBe(1);
    expect(findLeaks('a;1,5;2', 'a;1,5;3').near).toBe(1);
    expect(findLeaks('สินเชื่อ,1', 'สินเชื่อ,1').exact).toBe(1);
  });
  it('skips column names with digits in them', () => expect(findLeaks('x1,x2,y\n1,2,3', 'x1,x2,y\n4,5,6')).toMatchObject({ exact: 0, near: 0, test: 1, header: true }));
  it('keeps a first row that is data', () => expect(findLeaks('a,b,1', 'a,b,1')).toMatchObject({ exact: 1, header: false }));
  it('needs exactly one difference, in the same place', () => {
    expect(findLeaks('1,2,3', '1,3,2').near).toBe(0);
    expect(findLeaks('1,2,3', '9,9,3').near).toBe(0);
    expect(findLeaks('1,2,3', '1,2,3,4').near).toBe(0);
    expect(findLeaks('1,2', '1,3').near).toBe(0);
  });
  it('agrees with comparing every pair', () => {
    const row = (i: number): string => [i % 5, (i * 7) % 4, (i * i) % 3, i % 2].join(',');
    const train = many(60, (i) => row(i * 3)).split('\n');
    const test = many(60, (i) => row(i * 5 + 1)).split('\n');
    const differ = (a: string, b: string): number => a.split(',').filter((v, i) => v !== b.split(',')[i]).length;
    const r = findLeaks(train.join('\n'), test.join('\n'));
    test.forEach((t, i) => {
      const least = Math.min(...train.map((x) => differ(x, t)));
      const m = r.matches.find((x) => x.testLine === i + 1);
      expect(m?.kind).toBe(least === 0 ? 'copy' : least === 1 ? 'near' : undefined);
      if (m) expect(m.trainLine).toBe(train.findIndex((x) => differ(x, t) === least) + 1);
    });
  });
  it('checks exactly 2,000 rows and says how many it left out', () => {
    const r = findLeaks(many(2500, (i) => `r${i},${i},1`), many(2001, (i) => `r${i},${i},1`));
    expect(r).toMatchObject({ train: 2000, test: 2000, skippedTrain: 500, skippedTest: 1 });
    expect(summaryHtml(r)).toContain('Left out: 500 training and 1 test');
    const h = findLeaks(`id,n,v\n${many(2000, (i) => `r${i},${i},1`)}`, 'a,1,2');
    expect(h).toMatchObject({ train: 2000, skippedTrain: 0 });
  });
  it('does 2,000 by 2,000 rows of 30 values within a second', () => {
    const wide = (tag: string) => many(2000, (i) => Array.from({ length: 30 }, (_, k) => (k ? (i * k) % 97 : tag + i)).join(','));
    const [a, b] = [wide('a'), wide('b')];
    const start = performance.now();
    expect(findLeaks(a, b).near).toBe(2000);
    expect(performance.now() - start).toBeLessThan(1000);
  });
  it('shows pasted HTML as text and shortens long rows', () => {
    const bad = '<img src=x onerror=alert(1)>,1,2';
    const html = listHtml(findLeaks(bad, bad));
    expect(html).not.toContain('<img');
    expect(html).toContain('&#60;img');
    const long = `${'x'.repeat(50_000)},1,2`;
    expect(listHtml(findLeaks(long, long)).length).toBeLessThan(600);
  });
  it('explains empty boxes', () => {
    expect(summaryHtml(findLeaks('', '  \n '))).toContain('either box');
    expect(summaryHtml(findLeaks('a,1', ''))).toContain('the test box');
    expect(summaryHtml(findLeaks('a,b\n', 'a,b'))).toContain('only column names');
  });
});
