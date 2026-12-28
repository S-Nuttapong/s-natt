/** Works at once, and always comes first when two words are equally close. */
export const BUSINESS = 'สินเชื่อ บัญชี ธนาคาร ใบเสร็จ บัตรเครดิต โอนเงิน ดอกเบี้ย ประกัน รายงาน เงินเดือน ลูกค้า สาขา อนุมัติ เอกสาร ภาษี สัญญา พนักงาน บริษัท การตลาด งบประมาณ'.split(' ');
export const EXAMPLES = ['สินเชือ', 'บัญชื', 'ธนาคา', 'เอกสสาร'];
export const LONGEST = 20;

export interface Suggestion {
  word: string;
  edits: number;
}

/** Puts letters that look the same but are typed differently into one form. */
export const tidy = (s: string): string =>
  s
    .normalize('NFC')
    .replace(/[\s\u200b-\u200d\ufeff]+/g, ' ')
    .trim()
    .replace(/\u0e4d([\u0e48-\u0e4b]?)\u0e32/g, '$1\u0e33')
    .replace(/เเ/g, 'แ');

/**
 * Fewest single-character changes between a pattern and many words (Levenshtein distance),
 * a whole column at a time in the bits of one integer. Myers 1999, Hyyrö 2003. Up to 31 characters.
 */
export function distanceTo(pattern: string): (word: string) => number {
  const m = pattern.length;
  const bits = new Map<string, number>();
  for (let i = 0; i < m; i++) bits.set(pattern[i]!, (bits.get(pattern[i]!) ?? 0) | (1 << i));
  const last = 1 << (m - 1);
  return (word) => {
    if (!m) return word.length;
    let up = -1;
    let down = 0;
    let score = m;
    for (let i = 0; i < word.length; i++) {
      const eq = bits.get(word[i]!) ?? 0;
      const v = eq | down;
      const h = (((eq & up) + up) ^ up) | eq;
      let hp = down | ~(h | up);
      let hn = up & h;
      if (hp & last) score++;
      if (hn & last) score--;
      hp = (hp << 1) | 1;
      hn <<= 1;
      up = hn | ~(v | hp);
      down = hp & v;
    }
    return score;
  };
}

/** Very short words allow one change, or almost anything would match. */
export const allowed = (query: string): number => (query.length < 4 ? 1 : 2);

/** Up to four closest words. `words` must be in order of preference: earlier wins a tie. */
export function suggest(query: string, words: readonly string[], limit = 4): Suggestion[] {
  if (!query || query.length > LONGEST + 2) return [];
  const max = allowed(query);
  const distance = distanceTo(query);
  const found: Suggestion[][] = Array.from({ length: max + 1 }, () => []);
  for (const word of words) {
    if (Math.abs(word.length - query.length) > max) continue;
    const edits = distance(word);
    if (edits <= max && found[edits]!.length < limit) found[edits]!.push({ word, edits });
  }
  return found.flat().slice(0, limit);
}

/** The big list is stored in lines, most used first, with the words of a line in alphabetical order. */
export const readWords = (file: string): string[] => [...new Set([...BUSINESS, ...file.split(/\s+/).filter(Boolean)])];

/** What to say when nothing can be looked up, or undefined when the word is worth looking up. */
export function thaiProblem(query: string): string | undefined {
  if (!query) return 'Type a Thai word to see corrections.';
  if (!/[\u0e00-\u0e7f]/.test(query)) return 'This one only knows Thai words.';
  if (query.includes(' ')) return 'Try one word at a time.';
  if (query.length > LONGEST + 2) return 'That’s longer than any word on the list. Try one word at a time.';
  return undefined;
}
