import { MAX_BYTES } from '../counting/batch';
import { PROMISE } from '../counting/budget';
import { CODE as C, GUESS as G, MONTH, n } from './code';
import type { System } from './types';

const toolCalls = Object.keys(C.toolKB).length;
const calls = C.visit.calls + toolCalls;
const kb = C.visit.KB + C.toolKB.studies + C.toolKB.jobs;
const sample = 1 / G.sampled;
const target = 100_000_000;
const timed = (target * C.visit.pages * G.sampled * 3600) / MONTH;

export default {
  slug: 'this-site',
  title: 'This site, watched live',
  demo: '/live/',
  line: 'How a page counts what gets used without knowing who used it.',
  load: { label: 'Visits a month', min: 3, max: 8, start: 4.5 },
  target: '100 million visits a month, with numbers a minute old instead of a day old.',
  cols: { now: 4, later: 4 },
  lanes: {
    now: [
      { label: 'Your browser', at: [0, 0, 4, 1] },
      { label: 'Netlify, close to you', at: [0, 1, 4, 1] },
      { label: 'Netlify, behind the scenes', at: [0, 2, 4, 1] },
      { label: 'GitHub', at: [0, 3, 4, 1] },
    ],
    later: [
      { label: 'Your browser', at: [0, 0, 4, 1] },
      { label: 'Close to you', at: [0, 1, 4, 1] },
      { label: 'Behind the scenes', at: [0, 2, 4, 1] },
      { label: 'Watching it', at: [0, 3, 4, 1] },
    ],
  },
  parts: [
    {
      id: 'page', in: 'now', at: [1, 0], title: 'The page', sub: 'Sends a note as you leave',
      does: 'Notes which tools you ran and how long the main content took to show. When you hide the page, it sends what it has, unless you asked not to be tracked.',
      why: 'One note as you leave costs less than one for every click.',
      stops: 'That visit isn’t counted. Nothing on the page breaks.',
      files: ['src/scripts/beacon.ts', 'src/lib/count.ts'],
    },
    {
      id: 'page2', in: 'later', at: [1, 0], instead: 'page', title: 'The page', sub: `Times 1 load in ${sample}`,
      does: `Still counts every tool run, but times only one page load in ${sample}, and says so.`,
      why: `At my target that leaves about ${n(Math.round(timed))} timed loads an hour, about ${n(Math.round(timed / 100))} in the slowest 1%.`,
      when: `Before ${n(Math.floor(C.plan.edgeCalls / calls))} visits a month. I’d need more calls for the two tools even after sampling.`,
    },
    {
      id: 'files', in: 'both', at: [0, 1], title: 'Site files', sub: 'Plain files, built once',
      later: { sub: 'A bigger traffic allowance' },
      does: 'Every page is a finished file. The slider assumes each visitor also runs the older study checker and grind-house once, with nothing saved from last time.',
      why: `All three sites share the same allowance. I’d buy more traffic first, before about ${n(Math.floor((C.plan.trafficGB * 1e6) / kb))} visits a month.`,
      stops: 'Pages stop loading. The next test visit can report the outage.',
      files: ['astro.config.mjs', 'netlify.toml', 'src/lib/counting/budget.ts'],
      limit: { per: kb / 1e6, max: C.plan.trafficGB, name: 'the traffic allowance', text: `{p} of ${C.plan.trafficGB}GB a month` },
      need: { per: kb / 1e9, text: '{n}TB sent a month', digits: 1 },
    },
    {
      id: 'count', in: 'both', at: [1, 1], title: 'Counter', sub: 'Checks each note',
      later: { sub: 'More calls for tool runs' },
      does: `Checks where the note came from, its size (up to ${MAX_BYTES} bytes) and the tool names. The two separate tool sites can report only their own runs.`,
      why: 'Anyone can send rubbish to an open address, so it trusts nothing. It stores no address, cookie or name.',
      stops: 'Visits go uncounted until it’s back.',
      files: ['netlify/edge-functions/count.ts', 'src/lib/counting/receive.ts', 'src/lib/counting/batch.ts'],
      limit: { per: calls, max: C.plan.edgeCalls, text: `{p} of ${n(C.plan.edgeCalls)} calls a month` },
      need: { per: ((C.visit.pages * G.sampled + toolCalls) * G.busiest) / MONTH, text: 'Peak: {n} notes/s', one: 'Peak: 1 note/s', low: 'Peak: under 1 note/s', digits: 0 },
    },
    {
      id: 'form', in: 'now', at: [2, 1], title: 'Contact form', sub: 'Messages to me',
      does: 'Sends the message to Netlify. Delivery depends on the host recognising the form.',
      why: 'It came with the hosting, so there was nothing to build.',
      stops: 'You see an error and keep what you typed.',
      files: ['src/pages/about/index.astro', 'src/scripts/contact.ts'],
      limit: { per: 1 / C.visitsPerMessage, max: C.plan.messages, text: `{p} of ${C.plan.messages} messages a month` },
    },
    {
      id: 'inbox', in: 'later', at: [2, 1], instead: 'form', title: 'Message store', sub: 'With a spam check',
      does: 'Keeps messages in a table I own, after a spam check.',
      why: `The free form stops at ${C.plan.messages} messages a month, and a full form pauses the whole site.`,
      when: `Before ${n(C.plan.messages * C.visitsPerMessage)} visits a month, if one visitor in ${n(C.visitsPerMessage)} writes.`,
    },
    {
      id: 'stats', in: 'both', at: [3, 1], title: 'Numbers for the page', sub: 'One answer, kept an hour',
      later: { sub: 'New copy with each total' },
      does: 'Reads the finished total and sends it to the page. The answer is kept for a while, so most visitors get a copy.',
      why: 'A thousand people looking at the numbers shouldn’t need a thousand reads.',
      stops: 'The page shows an empty chart. Counting carries on.',
      files: ['netlify/edge-functions/stats.ts', 'src/lib/counting/stats.ts', 'src/scripts/live.ts'],
    },
    {
      id: 'store', in: 'now', at: [1, 2], title: 'Notes', sub: 'One item for each',
      does: 'Keeps every note under its own name until a later run sees that the daily total is final.',
      why: 'Two people leaving in the same moment can’t overwrite each other.',
      stops: 'New notes are lost. Finished days are safe.',
      files: ['src/lib/counting/store.ts'],
    },
    {
      id: 'log', in: 'later', at: [1, 2], instead: 'store', title: 'Log of notes', sub: 'In order, kept 30 days',
      does: 'Takes each note at once and keeps it in order.',
      why: 'A rush of visitors makes the log longer, not the site slower. If my sums turn out wrong, I can count the last 30 days again.',
      when: 'When I need to read new notes every minute without searching a whole day’s files.',
    },
    {
      id: 'night', in: 'now', at: [2, 2], title: 'Nightly total', sub: 'Six tries a night',
      does: 'Adds up yesterday’s notes, then checks again the following night to catch late notes.',
      why: 'It works the total out from scratch and writes over the old one. Running it twice, or stopping halfway, does no harm.',
      stops: 'The next try carries on from the last save.',
      files: ['netlify/functions/total.mts', 'src/lib/counting/total.ts'],
    },
    {
      id: 'roll', in: 'later', at: [2, 2], instead: 'night', title: 'Adder', sub: 'Every minute',
      does: 'Reads the log and adds each note to the right hour.',
      why: 'It saves its place and its sums together, so a crash can’t count anything twice. The nightly total already works this way.',
      when: 'When a day-old number is too old to act on.',
    },
    {
      id: 'totals', in: 'now', at: [3, 2], title: 'Totals', sub: 'One small record',
      does: 'Holds the finished numbers: runs for each tool, and page loads sorted into time buckets.',
      why: 'Buckets from two days can be added together. Two 75th percentiles can’t.',
      stops: 'The page has no numbers to show.',
      files: ['src/lib/counting/store.ts', 'src/lib/counting/buckets.ts'],
    },
    {
      id: 'hours', in: 'later', at: [3, 2], instead: 'totals', title: 'Hourly totals', sub: 'A small table',
      does: 'One row for each tool and hour, with a separate row for the page load times each hour.',
      why: 'Its size depends on hours and tools, not on visitors. Ten times the people adds no rows.',
      when: 'With the adder.',
    },
    {
      id: 'visit', in: 'both', at: [0, 3], title: 'Test visit', sub: 'About once an hour',
      does: 'Scheduled to open the site hourly, try the demos and check the AI page without downloading its model. Two failed attempts mark the run as failed.',
      why: 'Real visitors rarely say something is broken. They leave.',
      stops: 'I’d find out late. GitHub can pause scheduled visits after 60 days without repository activity.',
      files: ['.github/workflows/visit.yml', 'scripts/visit/visit.mjs'],
    },
    {
      id: 'alarm', in: 'later', at: [3, 3], title: 'Promise alarm', sub: 'Slow for real people?',
      does: `Messages me when too many real page loads miss ${PROMISE / 1000} seconds, before the month’s promise is broken.`,
      why: 'The test visit is one computer on a fast connection. It can’t feel what a slow phone feels.',
      when: 'Once there are enough visitors for an hour of numbers to mean something.',
    },
  ],
  flow: {
    now: [
      ['files', 'page', 'You open a page. A finished file arrives from a computer near you.'],
      ['page', 'count', 'You leave. The page sends one small note.'],
      ['count', 'store', 'The counter checks the note and stores it under its own name.'],
      ['store', 'night', 'After midnight, a job reads the day’s notes.'],
      ['night', 'totals', 'It saves the day’s sums and updates the record for the Live page.'],
      ['totals', 'stats', 'The first request reads the record. Others can reuse the answer for an hour.'],
      ['stats', 'page', 'The Live page draws it.'],
    ],
    later: [
      ['files', 'page2', 'You open a page. I’d pay for more traffic to keep the files available.'],
      ['page2', 'count', `The page reports every tool run, and times 1 load in ${sample}.`],
      ['count', 'log', 'The counter checks the note and adds it to the log.'],
      ['log', 'roll', 'Within a minute, the adder reads it.'],
      ['roll', 'hours', 'It adds the note to the right hour, once.'],
      ['hours', 'stats', 'The page asks for the hours it needs.'],
      ['stats', 'page2', 'The Live page is a minute behind, not a day.'],
    ],
  },
  links: { now: [['page', 'form'], ['visit', 'files']], later: [['page2', 'inbox'], ['visit', 'files'], ['hours', 'alarm']] },
  choices: [
    ['Count when people leave, not as they click', 'If a phone dies first, I lose that visit.'],
    ['Add up at night, not all day', 'The numbers are a day old. For now, nobody needs them sooner.'],
    ['Stay on a free plan', 'Going over any limit pauses the whole site, so I have to see it coming.'],
  ],
  sums: [
    ['Before using a tool', `${C.visit.pages} pages, ${C.visit.calls} notes, ${C.visit.KB}KB`, 'Measured', 'src/lib/counting/budget.ts'],
    ['Both tool sites', `${C.toolKB.studies}KB and ${n(C.toolKB.jobs)}KB compressed, without the model`, 'Measured', 'src/lib/counting/budget.ts'],
    ['A visit in this drawing', `One run on each tool site, ${calls} notes and ${n(kb)}KB in all`, 'My guess'],
    ['Monthly limits', `${C.plan.trafficGB}GB, ${n(C.plan.edgeCalls)} calls, ${C.plan.messages} messages`, 'Hosting plan', 'src/lib/counting/budget.ts'],
    ['Visitors who write to me', `1 in ${n(C.visitsPerMessage)}`, 'My guess'],
    ['Loads timed in the plan', `1 in ${sample}`, 'My guess'],
    ['Days of notes to keep', '30', 'My guess'],
    ['Busiest moment', `${G.busiest} times the average`, 'My guess'],
  ],
} satisfies System;
