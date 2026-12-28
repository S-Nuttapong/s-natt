import { CODE, GUESS, n } from './code';
import type { System } from './types';

const root = 'sites/lit-algo/public/';
const lab = `${root}lab.mjs`;
const rows = `${root}rows.mjs`;
const cap = CODE.maxBytes / 1024 ** 2;
const piles = 64;
const rowBytes = 80;
const recordBytes = 16;
const diskPerByte = (2 * (1 + GUESS.valuesPerRow) * recordBytes) / rowBytes;

export default {
  slug: 'lit-algo',
  title: 'lit-algo',
  demo: 'https://lit-algo.netlify.app/',
  line: 'Would you trust a high score? Try six invented studies or check your own test rows for copies.',
  load: { label: 'Bytes in each file', min: 3, max: 10, start: 6 },
  target: 'Two files of 10 GB each, without sending me a single row.',
  cols: { now: 4, later: 4 },
  lanes: {
    now: [
      { label: 'My site', at: [0, 0, 1, 2] },
      { label: 'Your browser', at: [1, 0, 3, 2] },
    ],
    later: [{ label: 'Your computer', at: [0, 0, 4, 2] }],
  },
  parts: [
    {
      id: 'site', in: 'both', at: [0, 0], then: [0, 1], title: 'The page', sub: 'Two ways to check',
      does: 'Opens the studies and the file checker. When you leave, the page may send a run count, never your rows or guesses.',
      why: 'I can tell whether people use the tool without collecting their answers.',
      stops: 'If the page can’t load, neither check opens. A missed count doesn’t affect the results.',
      files: [`${root}index.html`, lab, `${root}count.mjs`],
    },
    {
      id: 'paste', in: 'now', at: [1, 0], title: 'Two boxes', sub: 'Files or pasted rows',
      does: 'You give it the rows the model learned from and the rows you tested it on. Choose whether both start with column names.',
      why: 'I can take a whole CSV file or a few rows from a spreadsheet.',
      stops: 'Changing either box cancels the check and clears the old result.',
      files: [`${root}index.html`, lab],
    },
    {
      id: 'pick', in: 'later', at: [0, 0], instead: 'paste', title: 'Two files', sub: 'Keep them on disk',
      does: 'I’d open the training and test files where they are and remember how to get back to each row.',
      why: 'Pasting would put the whole text in the page before I could even start.',
      when: `When either file passes ${n(CODE.maxBytes)} bytes, I’d start here and change the reader.`,
    },
    {
      id: 'read', in: 'now', at: [2, 0], title: 'File reader', sub: 'Apart from the page',
      does: 'A separate worker checks each size, reads both inputs into memory and splits them into rows. It trims spaces and ignores capitals.',
      why: 'The page can still respond while the worker checks the files.',
      stops: 'If either input is too big, the whole check stops. You get a message, not a partial count.',
      files: [lab, `${root}worker.mjs`, rows],
      limit: {
        per: 1, max: CODE.maxBytes, text: `{p} of ${cap} MB`,
        near: `at ${n(CODE.maxBytes)} bytes per file or paste`,
      },
    },
    {
      id: 'stream', in: 'later', at: [1, 0], instead: 'read', title: 'File reader', sub: 'A small piece at a time',
      does: 'I’d keep the worker but read each file in pieces, carrying unfinished rows into the next piece.',
      why: 'Lifting the size limit alone would still put both files in memory.',
      when: 'As soon as I accept larger files.',
    },
    {
      id: 'index', in: 'now', at: [3, 0], title: 'Two lookups', sub: 'Exact and near copies',
      does: 'The worker records training line numbers for whole rows and for the parts on either side of each value.',
      why: 'If both sides match, only the middle value can differ. I don’t have to compare every pair of rows.',
      stops: 'If the worker runs out of memory, the page suggests a smaller file.',
      files: [rows, lab],
    },
    {
      id: 'marks', in: 'later', at: [2, 0], instead: 'index', title: 'Fingerprints', sub: 'Short numbers for rows',
      does: 'I’d record a short number and a file position for each row and each version with one value left out.',
      why: 'I could find possible copies without keeping all the original text in memory.',
      when: 'When the training rows no longer fit in memory.',
      need: { per: diskPerByte / 1e9, text: '{n} GB for records', digits: 1 },
    },
    {
      id: 'piles', in: 'later', at: [3, 0], title: `${piles} piles`, sub: 'On your own disk',
      does: 'I’d sort the numbers from both files into piles by their first digits. Matching numbers always land together.',
      why: 'Even the short records could be too big to load together.',
      when: 'When the records won’t fit in memory.',
    },
    {
      id: 'match', in: 'now', at: [3, 1], title: 'Matcher', sub: 'Each test row, once',
      does: 'The worker checks for an exact copy first. For rows with at least three values, it also accepts one changed value.',
      why: 'I count a copied test row once, even if it appears several times in training.',
      stops: 'If the check fails, the worker sends an error instead of a score.',
      files: [rows, `${root}worker.mjs`],
    },
    {
      id: 'match2', in: 'later', at: [3, 1], instead: 'match', title: 'Matcher', sub: 'One pile at a time',
      does: 'I’d check possible copies against the original rows, splitting large piles into batches. I’d keep one result per test row, preferring exact copies.',
      why: 'Different rows can have the same short number. The real values settle it.',
      when: 'As soon as I use short numbers.',
      need: { per: diskPerByte / piles / 1e6, text: '{n} MB per pile on average', digits: 1 },
    },
    {
      id: 'report', in: 'both', at: [2, 1], title: 'Report', sub: 'With line numbers',
      does: 'Shows the totals and the first 100 matches, each with a test line, a training line and a sample of the test row.',
      why: 'You can find the copies without filling the page with every match.',
      stops: 'The result lives on the page. Reloading brings back the example instead.',
      files: [lab, rows],
    },
    {
      id: 'luck', in: 'both', at: [1, 1], title: 'Six studies', sub: 'Guess, then check',
      does: 'A seed makes six examples. You guess, then reveal the rebuilt score, leaks, odds after many tries and a fresh test. The verdict is Promising, Parked or Dead.',
      why: 'I work out the answers before you guess. A link repeats the same study and seed, not your guess. You can also check the odds separately.',
      stops: 'Without a guess, the first check stays locked. The file checker needs no guess.',
      files: [lab, `${root}sample.mjs`, `${root}studies.mjs`],
    },
  ],
  flow: {
    now: [
      ['site', 'paste', 'Choose the file checker. The six studies are separate.'],
      ['paste', 'read', 'Click “Look for leaks”. The page sends both inputs to a worker in your browser.'],
      ['read', 'index', 'The worker reads both sets and builds two lookups from the training rows.'],
      ['index', 'match', 'It looks up each test row, checking for exact copies first.'],
      ['match', 'report', 'The worker sends counts and matching lines back to the page, then the page stops it.'],
    ],
    later: [
      ['site', 'pick', 'You’d choose two files on your computer.'],
      ['pick', 'stream', 'I’d read each file a small piece at a time.'],
      ['stream', 'marks', 'Each row would become short numbers and pointers back to the file.'],
      ['marks', 'piles', 'Matching numbers would go into the same pile on disk.'],
      ['piles', 'match2', 'I’d check one pile at a time against the original rows.'],
      ['match2', 'report', 'You’d get the same counts and examples as today.'],
    ],
  },
  links: { now: [['site', 'luck']], later: [['site', 'luck']] },
  choices: [
    ['Keep rows on your computer', 'Your computer has to do all the work.'],
    ['Look for one changed value', 'A copy with two changed values gets through.'],
    [`Stop at ${cap} MB per input today`, 'You can’t check a larger file, even if your computer has room.'],
  ],
  sums: [
    ['Each file or paste', `${n(CODE.maxBytes)} bytes (${cap} MB in the tool)`, 'Set in the code', rows],
    ['Matches shown', 'First 100', 'Set in the code', rows],
    ['Average row size', `${rowBytes} bytes`, 'My guess'],
    ['Values in a row', `${GUESS.valuesPerRow}`, 'My guess'],
    ['Record size', `${recordBytes} bytes for a number and a file position`, 'My guess'],
    ['Piles on disk', `${piles}`, 'My guess'],
    ['Space for records alone', `2 files × (1 + ${GUESS.valuesPerRow}) records × ${recordBytes} bytes per ${rowBytes} bytes in each file`, 'Worked out'],
    ['Average pile size', `Record space divided by ${piles}. Some piles could be bigger.`, 'Worked out'],
  ],
} satisfies System;
