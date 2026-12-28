/** Turns the pasted request into single points. Plain code, no model. */

export type AsideKind = 'place' | 'years' | 'education';
export interface Aside {
  text: string;
  kind: AsideKind;
}
export interface Split {
  points: string[];
  aside: Aside[];
  /** Points left out because there were too many. */
  over: number;
}

export const MAX_POINTS = 60;
const MAX_POINT = 300;
const LONG = 140;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ndash: '–', mdash: '—', bull: '•', hellip: '…' };
const TAG = /<\/?(?:p|li|ul|ol|div|br|span|h[1-6]|b|i|em|strong|a|td|tr|th|table|tbody|thead|section|article|html|body|script|style|img|font)\b[^>]*>/i;

/** Pasted HTML becomes plain text. Anything else only loses invisible characters. */
export function tidy(text: string): string {
  let t = text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u200B\u2060\uFEFF\u00AD]/g, '');
  if (TAG.test(t))
    t = t
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
      .replace(/\s*\n\s*/g, ' ')
      .replace(/<(?:br|\/p|\/li|\/div|\/h[1-6]|\/tr|li|ul|ol|p|div|h[1-6]|tr)\b[^>]*>/gi, '\n')
      .replace(/<\/?[a-z][^>]*>/gi, '')
      .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, e: string) => {
        if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? whole;
        const n = e[1]?.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : '';
      });
  return t
    .split('\n')
    .map((l) => l.replace(/[^\S\n]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const BULLET = /^(?:[-*+•·●○◦▪■□☐✓✔–—>]+\s*|\(?(?:\d{1,2}|[๐-๙]{1,2}|[a-z])[.)]\s+)/i;
const HEADING = /^#{1,6}\s|[:：]$/;

const NUMBER = '(?:\\d+|[๐-๙]+)';
const WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|several|many|some';
const KINDS: [AsideKind, RegExp][] = [
  ['years', new RegExp(`\\b(?:\\d+\\+?(?:\\s*(?:-|–|to)\\s*\\d+)?|${WORDS})\\s+(?:or more\\s+)?(?:years?|yrs?)\\b|\\byears? of\\b|(?:${NUMBER}|หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า|สิบ|หลาย)\\s*ปี`, 'i')],
  ['education', /\b(?:degree|diploma|bachelor|master[’']s|ph\.?d|gcses?|a-levels?|high school|school leav\w+|university|college|graduates?|educated to)\b|ปริญญา|วุฒิ|จบการศึกษา|มัธยม|ประถม|ปวช|ปวส/i],
  ['place', /\b(?:based in|located in|liv(?:e|ing) (?:in|near|within|close|locally)|local to|within (?:\d+|walking|easy)[\w\s]{0,12}(?:miles?|km|kilomet\w+|minutes?|distance|reach)|on-?site|nearby)\b|อาศัยอยู่|พักอยู่|บ้านอยู่|อยู่ใกล้|อยู่ในย่าน/i],
];

/** Place, years and education are facts for a person to check, not a small model. */
export const asideKind = (point: string): AsideKind | undefined => KINDS.find(([, r]) => r.test(point))?.[0];

export function split(request: string): Split {
  const lines: string[] = [];
  let open = false; // The last line may continue on the next one.
  for (const raw of tidy(request).split('\n')) {
    const bullet = BULLET.test(raw);
    const line = raw.replace(BULLET, '').trim();
    if (!/[\p{L}\p{N}]/u.test(line)) {
      open = false;
      continue;
    }
    if (HEADING.test(raw) || HEADING.test(line)) {
      open = false;
      continue;
    }
    // Text copied from a document is often cut in the middle of a sentence.
    if (open && !bullet && /^\p{Ll}/u.test(line)) lines[lines.length - 1] += ` ${line}`;
    else lines.push(line);
    open = line.length > 45 && !/[.!?;。]$/.test(line);
  }
  // A long paragraph holds several points, so it is cut at the end of each sentence.
  const parts = lines.flatMap((l) => (l.length > LONG ? l.split(/(?<=[.!?;])\s+(?=["“(]?[\p{Lu}\p{Lo}\p{N}])/u) : [l]));
  const seen = new Set<string>();
  const points: string[] = [];
  const aside: Aside[] = [];
  for (const part of parts) {
    const text = part.length > MAX_POINT ? `${part.slice(0, MAX_POINT).trimEnd()}…` : part;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const kind = asideKind(text);
    if (kind) aside.push({ text, kind });
    else points.push(text);
  }
  return { points: points.slice(0, MAX_POINTS), aside, over: Math.max(0, points.length - MAX_POINTS) };
}

/** Rough and on the high side: Thai needs far more tokens for each letter than English. */
export const tokens = (text: string): number => {
  const plain = text.match(/[\u0000-\u024F]/g)?.length ?? 0;
  return Math.ceil(plain / 3.2 + (text.length - plain) * 0.9);
};

/** The model reads 4,096 tokens at once. This leaves room for the question and the answer. */
export const MAX_HAVE = 2900;
