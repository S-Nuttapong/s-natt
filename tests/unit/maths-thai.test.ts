import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { answer } from '../../src/demos/thai';
import { BUSINESS, distanceTo, EXAMPLES, LONGEST, readWords, suggest, tidy } from '../../src/lib/maths/thai';

const all = readWords(readFileSync('public/data/thai-words.txt', 'utf8'));
const RIGHT = ['สินเชื่อ', 'บัญชี', 'ธนาคาร', 'เอกสาร'];

function plain(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + Number(a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length]!;
}

describe('Thai typo fixer', () => {
  it('puts the business word first for every example, with both lists', () => {
    EXAMPLES.forEach((typo, i) => {
      expect(suggest(typo, BUSINESS)[0]?.word).toBe(RIGHT[i]);
      expect(suggest(typo, all)[0]?.word).toBe(RIGHT[i]);
    });
  });
  it('keeps a correctly spelled word', () => {
    for (const w of BUSINESS) expect(suggest(w, all)[0]).toEqual({ word: w, edits: 0 });
  });
  it('measures distance the same way as the textbook method', () => {
    for (let i = 0; i < all.length; i += 37) {
      const a = all[i]!;
      const b = all[(i * 31 + 7) % all.length]!;
      expect(distanceTo(a)(b)).toBe(plain(a, b));
    }
    expect(distanceTo('ก'.repeat(22))('ข'.repeat(20))).toBe(22);
  });
  it('holds only Thai words of a sensible length, once each', () => {
    expect(all.length).toBeGreaterThan(20_000);
    expect(new Set(all).size).toBe(all.length);
    expect(all.every((w) => /^[\u0e01-\u0e4e]+$/.test(w) && w.length <= LONGEST)).toBe(true);
  });
  it('looks up quickly', () => {
    suggest('งบปรมาณ', all);
    const start = performance.now();
    for (let i = 0; i < 20; i++) suggest('งบปรมาณ', all);
    expect((performance.now() - start) / 20).toBeLessThan(20);
  });
  it('treats two ways of typing one letter as the same', () => {
    expect(tidy(' น้ํา ')).toBe('น้ำ');
    expect(tidy('เเละ')).toBe('และ');
  });
  it('opens with four suggestions, and marks each word as Thai when spoken', () => {
    const a = answer(EXAMPLES[1]!, all);
    expect(a.html.match(/<li>/g)).toHaveLength(4);
    expect(a.say.match(/<span lang="th">[\u0e00-\u0e7f]+<\/span>, (exact|1 edit|2 edits)/g)).toHaveLength(4);
  });
  it('escapes a hostile word in both answers', () => {
    const a = answer('ก<b', ['ก<b']);
    expect(a.html + a.say).not.toContain('<b');
    expect(a.say).toContain('ก&#60;b');
  });
  it('explains empty, foreign and very long input, and shows HTML as text', () => {
    expect(answer('  ', all).say).toContain('Type a Thai word');
    expect(answer('<b>x</b>', all).html).not.toContain('<b>');
    expect(answer('บัตรเครดิต'.repeat(9), all).say).toContain('longer than any word');
  });
});
