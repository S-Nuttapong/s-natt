import { CODE as C, GUESS as G, n, PLAIN } from './code';
import type { System } from './types';

const seconds = C.boardSecondsPerPoint;
const capacity = Math.floor((G.waitMinutes * 60) / seconds);
const board = 'sites/grind-house/ui/Board.jsx';
const documents = 'sites/grind-house/ui/Documents.js';
const live = 'sites/grind-house/live.mjs';
const target = 10_000;

export default {
  slug: 'grind-house',
  title: 'grind-house',
  demo: 'https://grind-house-298.netlify.app/',
  line: 'Pick a job and see which requirements your résumé meets, with the lines behind the score.',
  load: { label: 'Requirements across jobs', min: 0, max: 4, start: 1 },
  target: `Grade ${n(target)} requirements across jobs in ${G.waitMinutes} minutes, if you agree to share excerpts.`,
  cols: { now: 4, later: 4 },
  lanes: {
    now: [
      { label: 'My site', at: [0, 0, 1, 1] },
      { label: 'Other people’s servers', at: [0, 1, 1, 1] },
      { label: 'Your browser', at: [1, 0, 3, 2] },
    ],
    later: [
      { label: 'Your browser', at: [0, 0, 4, 1] },
      { label: 'My servers', at: [0, 1, 4, 2] },
    ],
  },
  parts: [
    {
      id: 'site', in: 'now', at: [0, 0], title: 'Board', sub: 'Jobs from Remote OK',
      does: 'I refresh a copy of the listings by hand. Your browser loads them in pages, hides old posts and lets you search.',
      why: 'You can browse without adding a résumé or downloading the model.',
      stops: 'If the listings fail to load, you can still add your own job description.',
      files: ['sites/grind-house/refresh.py', 'sites/grind-house/public/jobs/index.json', board],
    },
    {
      id: 'host', in: 'now', at: [0, 1], title: 'Model files', sub: `${n(C.smallMB)}MB plus about ${C.runtimeMB}MB`,
      does: 'Hugging Face supplies the small Qwen model. GitHub supplies the program that runs it.',
      why: 'I keep the large download separate from the board so it only starts when you grade a job.',
      stops: 'Without a saved copy, you can browse but can’t grade a job.',
      files: ['src/grind/models.ts', live],
    },
    {
      id: 'split', in: 'both', at: [1, 0], then: [0, 0], title: 'Your résumé', sub: 'Pick the closest lines',
      does: 'Paste your résumé or open a file in this tab. For each requirement, I pick short excerpts with the most words in common.',
      why: 'A small model can read those lines together, but I might miss experience you described in different words.',
      stops: 'If I can’t read the file, you can paste the text instead.',
      files: [board, documents],
    },
    {
      id: 'cache', in: 'now', at: [1, 1], title: 'Browser storage', sub: 'Keeps the model',
      does: 'Your browser saves the model files for the next job. Removing your résumé doesn’t remove those files.',
      why: 'I can reuse a large download without saving your work history.',
      stops: 'If I can identify an incomplete piece, I discard it. Choose Resume to fetch it again.',
      files: ['src/grind/grind.worker.ts', 'sites/grind-house/recover.mjs'],
    },
    {
      id: 'qwen', in: 'both', at: [2, 0], then: [1, 0], title: 'Qwen', sub: 'On your graphics card',
      later: { sub: 'For local checks' },
      does: 'Qwen grades each requirement in turn as met, partly or missing. I ask for a supporting line unless the answer is missing.',
      why: 'The model runs apart from the page. Your résumé stays in the tab.',
      stops: 'Without WebGPU, the browser can’t use your graphics card to grade jobs. The board still works.',
      files: [live, 'src/grind/model.ts', 'src/grind/grind.worker.ts', 'src/grind/ask.ts'],
      limit: {
        per: seconds / 60, max: G.waitMinutes, name: 'Qwen', word: 'too slow', turns: 'gets too slow',
        near: `above ${n(capacity)} requirements`, text: `{p} of a ${G.waitMinutes} minute wait`,
      },
      need: { per: seconds / 60, text: '{n} minutes locally', one: '1 minute locally', low: 'Under a minute locally', digits: 0 },
    },
    {
      id: 'check', in: 'both', at: [3, 0], then: [2, 0], title: 'Quote check', sub: 'Look in the excerpts',
      does: 'I look for the quote in the chosen lines, allowing differences in case, spacing and punctuation. An unreadable reply or failed check gets one retry, then becomes “Unconfirmed”.',
      why: 'A real quote can still be poor evidence. You decide whether it supports the grade.',
      stops: PLAIN,
      files: ['src/grind/quote.ts', 'src/grind/ask.ts'],
    },
    {
      id: 'result', in: 'both', at: [3, 1], then: [3, 0], title: 'Résumé fit', sub: 'Evidence and gaps',
      does: 'The score is the percentage marked met, rounded to a whole number. I show supporting evidence separately from gaps and partial matches.',
      why: 'I keep completed scores in memory so you can revisit a job. Only a run count may go back to my site.',
      stops: 'Stopping drops unfinished work. Refreshing the page, replacing your résumé or removing it clears your résumé and scores.',
      files: [board, 'sites/grind-house/board.mjs', 'sites/grind-house/ui/Marks.jsx', 'sites/lit-algo/public/count.mjs'],
    },
    {
      id: 'door', in: 'later', at: [0, 1], title: 'Batch request', sub: 'Only with permission',
      does: 'I’d accept requirements and selected lines only after you agree. I’d return a private link so you could come back for results.',
      why: 'A long check shouldn’t depend on keeping the tab open.',
      when: `When grading more than ${n(capacity)} requirements would take longer than ${G.waitMinutes} minutes locally.`,
    },
    {
      id: 'queue', in: 'later', at: [1, 1], title: 'Queue', sub: 'One requirement at a time',
      does: 'I’d give each free worker the next requirement and put interrupted checks back in line.',
      why: 'Workers finish at different times. None has to wait for a whole job to finish.',
      when: 'When a batch needs more than one worker.',
    },
    {
      id: 'gpu', in: 'later', at: [2, 1], title: 'Model workers', sub: 'Grade in parallel',
      does: 'I’d run copies of Qwen side by side. Each would get one requirement and only the lines chosen for it.',
      why: 'One copy working through the whole queue would still take too long.',
      when: `Above ${n(capacity)} requirements in the same ${G.waitMinutes} minutes.`,
      need: { per: 1 / capacity, text: '{n} workers', one: '1 worker', up: true, digits: 0 },
    },
    {
      id: 'check2', in: 'later', at: [2, 2], title: 'Quote check', sub: 'Before saving a grade',
      does: 'I’d check each quote against its own excerpts and ask the worker to retry a failed check once.',
      why: 'Otherwise a made-up quote could count towards the score while your tab was closed.',
      when: 'As soon as grading can finish away from your browser.',
    },
    {
      id: 'answers', in: 'later', at: [3, 1], title: 'Answers', sub: 'Grouped by job',
      does: 'I’d collect checked answers by job and requirement, then delete the results when you collect them or the link expires.',
      why: 'Answers can arrive out of order. A repeated answer mustn’t count twice.',
      when: 'When several workers can grade parts of the same job.',
    },
    {
      id: 'exam', in: 'later', at: [1, 2], title: 'Speed check', sub: 'Test a worker first',
      does: 'I’d time a sample on the actual workers, including retries, before deciding how many to start.',
      why: 'My laptop is only a starting point. Slower workers would miss the deadline.',
      when: 'Before offering a time estimate for the first batch.',
    },
  ],
  flow: {
    now: [
      ['site', 'split', 'Add a résumé, then select a job on the board or check your own description.'],
      ['host', 'cache', 'The first time you grade a job, the browser downloads the model files.'],
      ['cache', 'qwen', 'The browser loads Qwen onto your graphics card.'],
      ['split', 'qwen', 'For each requirement I send Qwen the closest résumé lines, inside this tab.'],
      ['qwen', 'check', 'Qwen returns a grade and, for a full or partial match, a quote.'],
      ['check', 'result', 'I check the quotes, then show the score, supporting evidence and gaps.'],
    ],
    later: [
      ['split', 'door', 'If you agree, the requirements and chosen lines would go to my servers.'],
      ['door', 'queue', 'You’d get a private link and each requirement would join the queue.'],
      ['queue', 'gpu', 'The next free worker would take a requirement.'],
      ['gpu', 'check2', 'It would return a grade and any supporting quote.'],
      ['check2', 'answers', 'I’d check the evidence and group the answers by job.'],
      ['answers', 'result', 'You’d see the score and evidence for each finished job.'],
    ],
  },
  links: { now: [], later: [['split', 'qwen'], ['qwen', 'check'], ['check', 'result'], ['exam', 'gpu']] },
  choices: [
    ['Grade in your browser', 'Your résumé stays here, but you need a large download and a compatible graphics card.'],
    ['Pick lines by shared words', 'Qwen reads less, but it may never see the best example.'],
    ['Check the quote with code', 'I can check that the words appear, not that they prove the claim.'],
  ],
  sums: [
    ['Time per requirement', `About ${seconds.toFixed(3)} seconds on an Apple M2 Max, including retries but not model loading.`, 'Measured', 'sites/grind-house/run.json'],
    ['Model and program', `${n(C.smallMB)}MB plus about ${C.runtimeMB}MB`, 'Measured', 'src/grind/models.ts'],
    ['How long someone will wait', `${G.waitMinutes} minutes`, 'My guess'],
    ['Batch goal', `${n(target)} requirements across jobs. Today you select jobs one at a time.`, 'My guess'],
    ['Worker speed', 'I’d start by assuming each worker grades as fast as my laptop, ignoring transfer and setup time.', 'My guess'],
    ['Workers', `Each worker fits ${n(capacity)} whole checks into the wait at the measured average. Divide the total by that and round up.`, 'Worked out'],
  ],
} satisfies System;
