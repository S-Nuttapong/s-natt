import { CODE as C, GUESS as G, n, PLAIN } from './code';
import type { System } from './types';
import { BUSINESS } from '../maths/thai';

const letters = 8;
const versions = 1 + letters + (letters * (letters - 1)) / 2;
const bytes = 12;
const budget = Math.floor((G.frameMs * 1e6) / C.thaiNsPerWord);

export default {
  slug: 'thai-typo-fixer',
  title: 'Thai typo fixer',
  demo: '/research/thai-query-correction/',
  line: 'How to find the word someone meant before they press the next key.',
  load: { label: 'Words on the list', min: 3, max: 7, start: 4 },
  target: '10 million words and phrases, answered before you notice a wait.',
  cols: { now: 4, later: 4 },
  lanes: {
    now: [
      { label: 'Your browser', at: [0, 0, 4, 1] },
      { label: 'Done beforehand', at: [0, 1, 4, 1] },
    ],
    later: [
      { label: 'Your browser', at: [0, 0, 4, 1] },
      { label: 'My servers', at: [0, 1, 4, 2] },
    ],
  },
  parts: [
    {
      id: 'box', in: 'both', at: [0, 0], title: 'Search box', sub: 'Every change you make',
      does: 'Takes one word as you type it or choose an example.',
      why: 'A correction is most useful before you press Enter.',
      stops: 'Without JavaScript you still see an example I worked out when I built the page.',
      files: ['src/demos/Thai.astro', 'src/demos/thai.ts'],
    },
    {
      id: 'tidy', in: 'both', at: [1, 0], title: 'Tidy up', sub: 'Same look, same letters',
      does: 'Some Thai letters look the same but can be typed two ways. This turns both into one.',
      why: 'Otherwise a word can look perfect and still not match.',
      stops: PLAIN,
      files: ['src/lib/maths/thai.ts'],
    },
    {
      id: 'scan', in: 'now', at: [2, 0], title: 'Compare', sub: 'With every word',
      does: 'Checks each word’s length first. If it’s close enough, I count the changes needed to turn what you typed into that word.',
      why: 'I can compare several letters at once using the bits of one number. That keeps the search in your browser.',
      stops: `While the list loads, I check ${BUSINESS.length} business words.`,
      files: ['src/lib/maths/thai.ts', 'src/demos/thai.ts'],
      limit: { per: C.thaiNsPerWord / 1e6, max: G.frameMs, name: 'comparing', word: 'too slow', turns: 'gets too slow', text: `{p} of ${G.frameMs}ms, one screen update` },
    },
    {
      id: 'common', in: 'later', at: [2, 0], instead: 'scan', title: 'Common words', sub: 'Answered right here',
      does: 'Checks a short list in your browser. An exact match stays here. For other words I’d ask before sending the spelling to my server.',
      why: 'You can keep typing while you wait. If you say no, you still get the short list’s suggestions.',
      when: `Past ${n(budget)} words, I’d expect the search to take more than one screen update on the slower test.`,
    },
    {
      id: 'rank', in: 'both', at: [3, 0], title: 'Closest first', sub: 'Up to four',
      does: 'Shows the fewest changes first. Business words win ties, then list order decides. A screen reader gets the answer after you pause.',
      why: 'In our study, putting the best suggestion first is part of what helped.',
      stops: 'If nothing is close enough, it says so.',
      files: ['src/lib/maths/thai.ts', 'src/demos/thai.ts', 'src/demos/shared.ts'],
    },
    {
      id: 'open', in: 'now', at: [0, 1], title: 'Open word list', sub: 'PyThaiNLP',
      does: 'A public list of Thai words, with counts of how often each is used.',
      why: 'It’s free for anyone to use, and better than one I’d make.',
      stops: 'Nothing. I use one fixed version of it.',
      files: ['public/data/thai-words-source.txt'],
    },
    {
      id: 'build', in: 'now', at: [1, 1], title: 'List builder', sub: 'I run it by hand',
      does: 'Drops rare and crude words. I group the rest by how often they’re used, then sort each group alphabetically.',
      why: 'Sorting once here saves sorting on every key press.',
      stops: 'The old list stays in place.',
      files: ['src/demos/thai-words.build.mjs'],
    },
    {
      id: 'list', in: 'now', at: [2, 1], title: 'The list', sub: `${n(C.thaiWords)} words`,
      does: 'Focus the box or try an example and the browser loads a plain file. It puts business words first, removes repeats and checks your input again.',
      why: 'If you never use the box, you usually skip the download. A word restored by your browser starts it too.',
      stops: `The ${BUSINESS.length} business words still work. The next try can load the file again.`,
      files: ['public/data/thai-words.txt', 'src/demos/thai.ts', 'src/lib/maths/thai.ts'],
    },
    {
      id: 'seen', in: 'later', at: [1, 1], title: 'Typos seen before', sub: 'Kept ready',
      does: 'Keeps likely matches for common mistakes from a public test list. A hit skips the big search.',
      why: 'Looking up the same spelling over and over could keep other people waiting.',
      when: 'Only if repeated searches slow the lookup down.',
    },
    {
      id: 'lookup', in: 'later', at: [2, 1], title: 'Lookup', sub: 'By missing letters',
      does: 'I’d list each word intact and with one or two letters missing. I’d try the same with your spelling, then count changes for the words that share a version.',
      why: 'I’d avoid reading every word, at the cost of more memory. Short spellings can still bring back many matches.',
      when: 'When I need to search more words than the browser can compare in time.',
      need: { per: (versions * bytes) / 1e9, text: '{n}GB for the entries', digits: 1 },
    },
    {
      id: 'order', in: 'later', at: [3, 1], title: 'Order', sub: 'By what people choose',
      does: 'Breaks ties between equally close words using past choices.',
      why: 'When two spellings are just as close, a fixed list can keep putting the wrong one first.',
      when: 'Only if choices beat list order on a separate set of mistakes.',
    },
    {
      id: 'nightly', in: 'later', at: [1, 2], instead: 'build', title: 'List builder', sub: 'Every night',
      does: 'Builds a complete new lookup beside the old one.',
      why: 'The old one keeps answering until the new one is ready, so nobody sees half a list.',
      when: 'When the words change too often to do by hand.',
    },
    {
      id: 'exam', in: 'later', at: [2, 2], title: 'Exam', sub: 'Must beat last night’s',
      does: 'Tries the new lookup on typos whose right answers are known. Unless more right answers come first, the old one stays.',
      why: 'Adding words can hurt. Each new word is one more wrong answer it could give.',
      when: 'Before the nightly builder is switched on.',
    },
    {
      id: 'picks', in: 'later', at: [3, 2], title: 'Choices', sub: 'Counts, never people',
      does: 'I’d ask volunteers to pick corrections for a fixed set of public examples and count votes for each answer.',
      why: 'I’d learn which ties to break without keeping anyone’s searches.',
      when: 'When the same wrong answers keep winning ties.',
    },
  ],
  flow: {
    now: [
      ['open', 'build', 'Before anyone visits, I turn a public word list into a smaller one.'],
      ['build', 'list', 'I save it as one plain file.'],
      ['box', 'tidy', 'You type a word or pick an example.'],
      ['tidy', 'scan', 'Letters that look the same become the same.'],
      ['list', 'scan', 'I check the business words first and try again when the file arrives.'],
      ['scan', 'rank', 'You see up to four close matches, or a note explaining why there’s no answer.'],
    ],
    later: [
      ['box', 'tidy', 'You type a word with a mistake in it.'],
      ['tidy', 'common', 'Your browser checks the short list.'],
      ['common', 'seen', 'With your permission, my server checks for a familiar typo.'],
      ['seen', 'lookup', 'A new typo goes to the big lookup.'],
      ['lookup', 'order', 'Past choices help break ties.'],
      ['order', 'rank', 'You see up to four words.'],
    ],
  },
  links: { now: [], later: [['nightly', 'exam'], ['exam', 'lookup'], ['picks', 'order']] },
  choices: [
    ['Check every word each time', 'On the slower test, today’s full list already takes longer than one screen update.'],
    ['Send the list to you, not your typing to me', 'You download the whole list. I never see what you type.'],
    ['Allow two changes at most', 'For words under four letters I allow just one. That misses some mistakes but keeps unlikely answers out.'],
  ],
  sums: [
    ['Words after removing repeats', n(C.thaiWords), 'Counted', 'src/lib/maths/thai.ts'],
    ['Time for the full list', `${((C.thaiWords * C.thaiNsPerWord) / 1e6).toFixed(1)}ms per typo`, 'Measured in Chromium at a fourfold slowdown', 'src/lib/systems/measured.json'],
    ['One screen update', `${G.frameMs}ms`, 'My guess'],
    ['Versions per word', `Up to ${versions} for ${letters} letters: the word, 8 single cuts and 28 pairs`, 'Worked out'],
    ['Space per version', `${bytes} bytes, before the words themselves or a second copy`, 'My guess'],
  ],
} satisfies System;
