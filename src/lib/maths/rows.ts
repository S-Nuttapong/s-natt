export const MAX_ROWS = 2000;

interface Row {
  line: number;
  text: string;
  cells: string[];
}
export interface Match {
  kind: 'copy' | 'near';
  testLine: number;
  trainLine: number;
  text: string;
}
export interface LeakReport {
  matches: Match[];
  exact: number;
  near: number;
  /** Rows compared, without column names. */
  train: number;
  test: number;
  /** Rows after the first 2,000 that were left out. */
  skippedTrain: number;
  skippedTest: number;
  /** The first line of a box was read as column names. */
  header: boolean;
}

/** Splits one line, keeping separators that sit inside "quoted, values". */
export function splitRow(line: string, sep: string): string[] {
  const cells: string[] = [];
  let i = 0;
  while (i <= line.length) {
    while (line[i] === ' ') i++;
    let cell: string | undefined;
    if (line[i] === '"') {
      let j = i + 1;
      let quoted = '';
      while (j < line.length && !(line[j] === '"' && line[j + 1] !== '"')) {
        if (line[j] === '"') j++;
        quoted += line[j++];
      }
      const next = j + 1 + (/^ */.exec(line.slice(j + 1))?.[0].length ?? 0);
      // An opening quote that never closes, or closes mid-value, is an ordinary character.
      if (line[j] === '"' && (next >= line.length || line[next] === sep)) [cell, i] = [quoted, next];
    }
    if (cell === undefined) {
      const end = line.indexOf(sep, i);
      [cell, i] = end < 0 ? [line.slice(i), line.length] : [line.slice(i, end), end];
    }
    cells.push(cell.trim().toLowerCase());
    i++;
  }
  return cells;
}

/** Tab, semicolon or comma: whichever splits the first line into the most values. */
const separator = (line: string): string => ['\t', ';', ','].reduce((best, s) => (splitRow(line, s).length > splitRow(line, best).length ? s : best), '\t');

function parse(text: string): { rows: Row[]; skipped: number } {
  const rows: Row[] = [];
  let skipped = 0;
  let sep = '';
  text.split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    sep ||= separator(line);
    // One more than the limit, because the first line may turn out to be column names.
    if (rows.length > MAX_ROWS) skipped++;
    else rows.push({ line: i + 1, text: line, cells: splitRow(line, sep) });
  });
  return { rows, skipped };
}

const isNumber = (s: string): boolean => /^[-+]?(\d+[.,]?\d*|[.,]\d+)(e[-+]?\d+)?%?$/.test(s);

/** Column names have no numbers, and sit above a column that does. */
const namesAbove = ([a, b]: Row[]): boolean => Boolean(a && b && !a.cells.some(isNumber) && a.cells.some((_, i) => isNumber(b.cells[i] ?? '')));

const same = (a: string[], b: string[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** 32-bit string hash with a seed. */
function hash(s: string, seed: number): number {
  let h = seed;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * One key per value left out. Two rows that differ in a single value share the key for that place,
 * so near copies come from a lookup instead of comparing every pair.
 */
function keysWithout(cells: string[]): number[] {
  const hi = cells.map((c, i) => hash(c, 0x811c9dc5 + i * 7919));
  const lo = cells.map((c, i) => hash(c, 0x1b873593 + i * 104729));
  const all = [hi, lo].map((h) => h.reduce((a, b) => a ^ b, cells.length));
  return cells.map((_, i) => (((all[0]! ^ hi[i]! ^ Math.imul(i + 1, 0x9e3779b1)) & 0x1fffff) >>> 0) * 4294967296 + ((all[1]! ^ lo[i]!) >>> 0));
}

/** Finds test rows that also appear in the training rows, exactly or with one value changed. */
export function findLeaks(trainText: string, testText: string): LeakReport {
  const a = parse(trainText);
  const b = parse(testText);
  const [firstA, firstB] = [a.rows[0], b.rows[0]];
  const shared = Boolean(firstA && firstB && firstA.cells.length > 1 && same(firstA.cells, firstB.cells) && !firstA.cells.some(isNumber));
  const names = [a, b].map((x) => shared || namesAbove(x.rows));
  [a, b].forEach((x, i) => {
    if (names[i]) x.rows.shift();
    x.skipped += Math.max(0, x.rows.length - MAX_ROWS);
    x.rows.length = Math.min(x.rows.length, MAX_ROWS);
  });

  const exact = new Map<string, Row>();
  const near = new Map<number, Row>();
  for (const r of a.rows) {
    const key = r.cells.join('\u0001');
    if (exact.has(key)) continue;
    exact.set(key, r);
    if (r.cells.length > 2) for (const k of keysWithout(r.cells)) if (!near.has(k)) near.set(k, r);
  }

  const matches: Match[] = [];
  for (const r of b.rows) {
    const copy = exact.get(r.cells.join('\u0001'));
    let found = copy;
    if (!copy && r.cells.length > 2)
      for (const k of keysWithout(r.cells)) {
        const t = near.get(k);
        if (t && (!found || t.line < found.line) && t.cells.length === r.cells.length && t.cells.reduce((n, v, i) => n + Number(v !== r.cells[i]), 0) === 1) found = t;
      }
    if (found) matches.push({ kind: copy ? 'copy' : 'near', testLine: r.line, trainLine: found.line, text: r.text });
  }
  const copies = matches.filter((m) => m.kind === 'copy').length;
  return {
    matches,
    exact: copies,
    near: matches.length - copies,
    train: a.rows.length,
    test: b.rows.length,
    skippedTrain: a.skipped,
    skippedTest: b.skipped,
    header: names.some(Boolean),
  };
}
