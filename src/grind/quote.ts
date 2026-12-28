/** Checks that a quote is really in the visitor's text. It says nothing about what the quote means. */

export interface Found {
  /** Where the quote sits in the text, from start up to end. */
  start: number;
  end: number;
}
export type Verdict = { ok: true; at: Found } | { ok: false; why: 'empty' | 'short' | 'request' | 'absent' };

const SAME: Record<string, string> = { '‘': "'", '’': "'", 'ʼ': "'", '`': "'", '“': '"', '”': '"', '„': '"', '–': '-', '—': '-', '‑': '-', '‐': '-', '−': '-', '…': '...' };
const WORD = /[\p{L}\p{N}\p{M}]/u;
const MARK = /\p{M}/u;
/** Scripts written without spaces between words. */
const JOINED = /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** Evens out spacing, case, quote marks and hyphens, and remembers where each letter came from. */
function level(text: string): { flat: string; from: number[] } {
  let flat = '';
  const from: number[] = [];
  const add = (s: string, i: number): void => {
    for (let k = 0; k < s.length; k++) from.push(i);
    flat += s;
  };
  for (let i = 0; i < text.length; ) {
    const c = String.fromCodePoint(text.codePointAt(i) ?? 0);
    const plain = SAME[c] ?? c.toLowerCase();
    if (/\s/.test(c)) {
      if (flat && !flat.endsWith(' ')) add(' ', i);
    } else if (plain === '-') {
      // Inside a word, or where a line was cut, a hyphen can come and go.
      const rest = /^-\s*\n\s*(?=\p{L})|^-(?=\p{L})/u.exec(`-${text.slice(i + c.length, i + 40)}`);
      if (rest && /\p{L}$/u.test(flat)) {
        i += c.length + rest[0].length - 1;
        continue;
      }
      add('-', i);
    } else if (!/[\u200B-\u200D\u2060\uFEFF\u00AD]/.test(c)) add(plain, i);
    i += c.length;
  }
  return { flat, from };
}

/** Bullets, wrapping quote marks and a last full stop aren't part of what was quoted. */
const trim = (q: string): string => q.replace(/^[\s"'•*·-]+|[\s"'.,;:]+$/g, '');

function thaiEdges(line: string): Set<number> | undefined {
  if (typeof Intl === 'undefined' || !('Segmenter' in Intl)) return undefined;
  const edges = new Set<number>([line.length]);
  for (const s of new Intl.Segmenter('th', { granularity: 'word' }).segment(line)) edges.add(s.index);
  return edges;
}

export function findQuote(quote: string, text: string): Found | undefined {
  const q = trim(level(quote.normalize('NFC')).flat);
  if (!q) return undefined;
  const { flat, from } = level(text);
  let edges: Set<number> | undefined;
  for (let i = flat.indexOf(q); i !== -1; i = flat.indexOf(q, i + 1)) {
    const end = i + q.length;
    const clean = [i, end].every((edge) => {
      const before = flat[edge - 1] ?? ' ';
      const after = flat[edge] ?? ' ';
      if (!WORD.test(before) || !WORD.test(after)) return true;
      if (MARK.test(after)) return false;
      if (!JOINED.test(before) || !JOINED.test(after)) return JOINED.test(before) !== JOINED.test(after);
      edges ??= thaiEdges(flat);
      return edges ? edges.has(edge) : true;
    });
    if (clean) return { start: from[i] ?? 0, end: (from[end - 1] ?? 0) + 1 };
  }
  return undefined;
}

export function checkQuote(quote: string, have: string, request: string): Verdict {
  const letters = quote.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
  if (!letters) return { ok: false, why: 'empty' };
  if (letters < 3) return { ok: false, why: 'short' };
  const at = findQuote(quote, have);
  if (at) return { ok: true, at };
  return { ok: false, why: findQuote(quote, request) ? 'request' : 'absent' };
}

/** Which line a quote starts on, counted from 0. */
export const lineAt = (text: string, at: Found): number => text.slice(0, at.start).split('\n').length - 1;
