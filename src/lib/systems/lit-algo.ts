import { reports } from '../reports';
import type { System } from './types';

const cardBytes = 25_673 / 16;
const budget = 256 * 1024;
const pageSize = 20;
const lanes = [{ label: 'Report viewer', at: [0, 0, 4, 1] as [number, number, number, number] }];

export default {
  slug: 'lit-algo',
  title: 'Lit Algo',
  demo: reports,
  line: 'Search 16 research reports, filter by verdict and read the evidence behind each decision.',
  load: { label: 'Reports in the collection', min: 0, max: 5, start: 1.2 },
  target: 'Search 100,000 reports without loading every summary on the first page.',
  cols: { now: 4, later: 4 },
  lanes: { now: lanes, later: lanes },
  parts: [
    {
      id: 'list', in: 'now', at: [0, 0], title: 'Report list', sub: 'All summaries at once',
      does: 'One HTML page contains every summary, verdict, link and the text used for search. The slider estimates their size before compression.',
      why: 'You can browse the whole list without waiting for a search service.',
      stops: 'Past my suggested size budget, the page still works but sends more text than I’d like.',
      outside: 'Report viewer: index.html, one list item per paper.',
      limit: { per: cardBytes, max: budget, text: '{p} of 256 KiB', name: 'the list of summaries', word: 'over budget', turns: 'reaches my suggested budget' },
    },
    {
      id: 'filter', in: 'now', at: [1, 0], title: 'Local search', sub: 'Every word must match',
      does: 'The browser splits your search into words and compares each one with the text on every summary. It also checks the selected verdict.',
      why: 'Typing or changing a filter sends no search request.',
      stops: 'Without JavaScript, the list stays visible and you can still open any report.',
      outside: 'Report viewer: static/js/papers_filter.js, apply().',
    },
    {
      id: 'matches', in: 'now', at: [2, 0], title: 'Matching reports', sub: 'Hide the rest',
      does: 'The browser hides summaries that don’t match. If nothing matches, you get a message instead of a blank page.',
      why: 'Clearing a search can bring the same summaries back immediately.',
      stops: 'If the filter stops responding, reload to see the full list.',
      outside: 'Report viewer: static/js/papers_filter.js and index.html.',
    },
    {
      id: 'paper', in: 'both', at: [3, 0], title: 'Report', sub: 'One permanent link',
      does: 'Each report has its own page. The verdict comes first. Links jump to the method and notes, or take you to the original paper.',
      why: 'You can share a specific result without repeating a search.',
      stops: 'If the original source disappears, you can still read the saved report.',
      outside: 'Report viewer: each folder under papers contains its own index.html.',
    },
    {
      id: 'search', in: 'later', instead: 'list', at: [0, 0], title: 'Search form', sub: 'Request one page',
      does: 'I’d send the words and verdict to a search service when you submit the form.',
      why: 'The browser would no longer need a copy of every summary.',
      when: 'When loading every summary exceeds my size budget.',
    },
    {
      id: 'lookup', in: 'later', instead: 'filter', at: [1, 0], title: 'Search service', sub: 'Find matching papers',
      does: 'I’d keep the searchable text on the server and check each word and verdict there.',
      why: 'A filter that only looks at one page would miss reports on other pages.',
      when: 'When the browser no longer has all the summaries.',
    },
    {
      id: 'page', in: 'later', instead: 'matches', at: [2, 0], title: 'Results page', sub: 'Up to 20 summaries',
      does: 'I’d return the first matches and a link to the next page.',
      why: 'Even a search that matches every report would only send one page at a time.',
      when: 'When a broad search could bring back the whole collection.',
      need: { per: 1 / pageSize, up: true, digits: 0, text: '{n} pages if all match', one: '1 page if all match' },
    },
  ],
  flow: {
    now: [
      ['list', 'filter', 'Open the list, type a topic or choose a verdict.'],
      ['filter', 'matches', 'Keep only summaries that match the verdict and every word.'],
      ['matches', 'paper', 'Follow a link to read the full report.'],
    ],
    later: [
      ['search', 'lookup', 'Submit the words and verdict to the server.'],
      ['lookup', 'page', 'Return up to 20 matches and a way to request more.'],
      ['page', 'paper', 'Open the same report at its existing address.'],
    ],
  },
  links: { now: [], later: [] },
  choices: [
    ['Send the list once', 'The first page grows with every report.'],
    ['Search in the browser', 'Each keystroke checks every summary.'],
    ['Give each report its own page', 'A changed verdict needs an update in both the list and the report.'],
  ],
  sums: [
    ['Summary text and markup', '25,673 bytes across 16 list items in index.html, before compression', 'Measured'],
    ['Average summary', '25,673 ÷ 16, about 1,605 bytes', 'Worked out'],
    ['Budget for summaries alone', '256 KiB before compression, not a hard limit', 'My guess'],
    ['Future page size', '20 reports', 'My guess'],
  ],
} satisfies System;
