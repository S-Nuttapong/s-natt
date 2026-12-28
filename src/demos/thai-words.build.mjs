// Makes public/data/thai-words.txt. Run by hand: node src/demos/thai-words.build.mjs
//
// Source: PyThaiNLP, https://github.com/PyThaiNLP/pythainlp, folder pythainlp/corpus, at the commit below.
//   words_th.txt                 the words
//   tnc_freq.txt, ttc_freq.txt   how often each appears, used only to pick and order them
// Licence of all three: CC0 1.0, stated in pythainlp/corpus/corpus_license.md at the same commit.
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const COMMIT = '47b12eff7c8fb7e807230e69534e00ff723df779';
const get = async (f) => {
  const r = await fetch(`https://raw.githubusercontent.com/PyThaiNLP/pythainlp/${COMMIT}/pythainlp/corpus/${f}`);
  if (!r.ok) throw new Error(`${f}: ${r.status}`);
  return r.text();
};
const licence = await get('corpus_license.md');
if (!/Creative Commons Zero 1\.0[\s\S]*words_th\.txt/.test(licence)) throw new Error('The licence text changed. Read it before using the list.');

const uses = new Map();
for (const f of ['tnc_freq.txt', 'ttc_freq.txt'])
  for (const line of (await get(f)).split('\n')) {
    const [word, n] = line.split('\t');
    if (n) uses.set(word, (uses.get(word) ?? 0) + Number(n));
  }

// A typo fixer shouldn't answer an innocent slip with one of these.
const CRUDE = new Set('ควย หี เย็ด แตด หำ กระดอ เงี่ยน ดอกทอง อีดอก เหี้ย หมอย ชักว่าว ส้นตีน แดก จิ๋ม จู๋ ร่าน กะหรี่'.split(' '));
const LEAST = 3;
const words = [...new Set((await get('words_th.txt')).split(/\r?\n/).map((w) => w.trim()))]
  .filter((w) => /^[\u0e01-\u0e3a\u0e40-\u0e4e]{2,20}$/.test(w))
  .filter((w) => (uses.get(w) ?? 0) >= LEAST && !CRUDE.has(w))
  .sort();

// One line for each band of use, most used first. Alphabetical inside a line, so it compresses well.
const bands = new Map();
for (const w of words) {
  const b = Math.floor(Math.log2(uses.get(w)));
  bands.set(b, [...(bands.get(b) ?? []), w]);
}
const out = [...bands].sort((a, b) => b[0] - a[0]).map(([, w]) => w.join(' ')).join('\n') + '\n';
writeFileSync('public/data/thai-words.txt', out);
writeFileSync(
  'public/data/thai-words-source.txt',
  `Thai word list used by the typo fixer on s-natt.dev

Words:    ${words.length}
Source:   PyThaiNLP, https://github.com/PyThaiNLP/pythainlp/blob/${COMMIT}/pythainlp/corpus/words_th.txt
Order:    tnc_freq.txt and ttc_freq.txt in the same folder, which count how often each word is used
Licence:  CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/
Stated in https://github.com/PyThaiNLP/pythainlp/blob/${COMMIT}/pythainlp/corpus/corpus_license.md

Changes: kept words of 2 to 20 Thai letters that were counted at least ${LEAST} times, left out
abbreviations and a few crude words, and grouped the rest by how often they're used.
`,
);
console.log(words.length, 'words,', out.length, 'characters,', Buffer.byteLength(out), 'bytes,', gzipSync(out, { level: 9 }).length, 'gzipped,', bands.size, 'bands');
