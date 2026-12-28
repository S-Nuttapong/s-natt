import { CODE as C, GUESS as G, n, PLAIN } from './code';
import type { System } from './types';

const DAY = 480; // minutes in an 8 hour day

export default {
  slug: 'work-sorter',
  title: 'Work sorter',
  demo: '/work/agent-triage/',
  line: 'How to decide what an AI agent may touch, and what runs out first when the work piles up.',
  load: { label: 'Tasks a day', min: 1, max: 5, start: 2 },
  target: '10,000 real tasks a day, with agents that do the work and rules that decide if they may.',
  cols: { now: 4, later: 5 },
  lanes: {
    now: [{ label: 'Your browser. The tasks are made up', at: [0, 0, 4, 2] }],
    later: [
      { label: 'Where work arrives', at: [0, 0, 1, 2] },
      { label: 'My servers, and the people they ask', at: [1, 0, 4, 2] },
    ],
  },
  parts: [
    {
      id: 'make', in: 'now', at: [0, 0], title: 'Made-up tasks', sub: 'Nine at a time',
      does: 'Invents nine packages that need an update. The same starting number always gives the same nine.',
      why: 'You can try it without seeing anybody’s real work.',
      stops: PLAIN,
      files: ['src/lib/maths/triage.ts'],
    },
    {
      id: 'arrive', in: 'later', at: [0, 0], instead: 'make', title: 'Real tasks', sub: 'From scans and tickets',
      does: 'Takes new tasks as they come, and ignores any it has already seen.',
      why: 'More than one tool can report the same problem.',
      when: 'When it stops being a demo.',
    },
    {
      id: 'rules', in: 'both', at: [1, 0], then: [2, 0], title: 'Four rules', sub: 'The first match decides',
      does: 'Asks up to four yes-or-no questions in a fixed order. The first yes decides where the task goes.',
      why: 'What to do depends on facts, so a rule can decide. How to do it is where an agent can help.',
      stops: 'It’s plain code. The same task always gets the same answer.',
      files: ['src/lib/maths/triage.ts'],
    },
    {
      id: 'script', in: 'both', at: [2, 0], then: [3, 0], title: 'Bump or pin', sub: 'About 7 in 10. Only a label',
      later: { sub: 'About 7 in 10. A script' },
      does: 'Where a task goes when changing one version number is enough. In today’s demo it’s only a label.',
      why: 'A script can do this the same way every time. There’s nothing to think about.',
      stops: 'It’s only a label here.',
      files: ['src/lib/maths/triage.ts'],
    },
    {
      id: 'agent', in: 'now', at: [2, 1], title: 'Agent edits code', sub: 'About 2 in 10. Only a label',
      does: 'Where a task goes when the new version breaks the code that calls it. “Send everything” puts all nine here. No agent runs.',
      why: 'It’s the only group where the job is to read code and change it.',
      stops: 'It’s only a label here.',
      files: ['src/lib/maths/triage.ts', 'src/demos/triage.ts'],
    },
    {
      id: 'agents', in: 'later', at: [3, 1], instead: 'agent', title: 'Agents', sub: 'Each in a sealed box',
      does: 'Each gets one task, a copy of the code and no passwords. It can suggest a change. It can’t release one.',
      why: 'I’d plan for it being wrong. Then a mistake costs a rejected change, not a bad day.',
      when: 'After it passes an exam on old tasks with known answers.',
      need: { per: (C.toAgent * G.agentMinutes) / 1440, text: '{n} running at once', up: true, digits: 0 },
    },
    {
      id: 'person', in: 'now', at: [3, 1], title: 'Ask a person', sub: 'About 1 in 10',
      does: 'Where a task goes when there’s no safe version yet. The demo doesn’t contact anyone.',
      why: 'Someone has to accept the risk. A program can’t.',
      stops: 'If these were real, this is where tasks would pile up first.',
      files: ['src/lib/maths/triage.ts'],
      limit: { per: C.toPerson * G.personMinutes, max: DAY, name: 'the person', word: 'out of time', turns: 'runs out of time', text: '{p} of one person’s day' },
    },
    {
      id: 'people', in: 'later', at: [2, 1], instead: 'person', title: 'People', sub: 'With the facts attached',
      does: 'See one question for each group, with what was tried. When the same answer comes back three times, it becomes a rule.',
      why: 'Each answer should make the next day shorter.',
      when: 'With the grouper.',
      need: { per: (C.toPerson * G.personMinutes) / G.tasksPerQuestion / 60, text: '{n} hours of work a day', one: '1 hour of work a day', low: 'Under an hour a day', digits: 0 },
    },
    {
      id: 'why', in: 'now', at: [1, 1], title: 'The reason', sub: 'Which rule, and why',
      does: 'Select a task to see which rule applies, even when you send everything to the agent.',
      why: 'If you can’t say why something happened, you can’t fix it.',
      stops: PLAIN,
      files: ['src/demos/triage.ts'],
    },
    {
      id: 'group', in: 'later', at: [1, 0], title: 'Grouper', sub: 'Same question, asked once',
      does: 'Puts tasks with the same cause together, so one decision covers all of them.',
      why: 'When people are what you’re short of, more computers don’t help. Asking people less does.',
      when: `Before ${n(DAY / (C.toPerson * G.personMinutes))} tasks a day, when questions fill one person’s whole day.`,
    },
    {
      id: 'record', in: 'later', at: [1, 1], title: 'Record', sub: 'Every decision and its rule',
      does: 'Keeps what was decided, by which rule or person, and how it turned out.',
      why: 'It’s how I’d find a rule that’s often wrong. It’s also where the exam questions come from.',
      when: 'From the first real task.',
    },
    {
      id: 'tests', in: 'later', at: [4, 0], title: 'Tests decide', sub: 'Not the agent',
      does: 'Runs the project’s own tests on every change. After two failures, it goes to a person.',
      why: 'An agent can say it worked when it didn’t. The tests don’t care how sure it sounds.',
      when: 'Before the first agent.',
    },
    {
      id: 'done', in: 'later', at: [4, 1], title: 'A change to approve', sub: 'A person has the last word',
      does: 'Opens the finished change for the team that owns the code.',
      why: 'They have to live with it, so they decide.',
      when: 'With the tests.',
    },
  ],
  flow: {
    now: [
      ['make', 'rules', 'Nine made-up tasks appear.'],
      ['rules', 'script', 'About seven in ten need only a new version number.'],
      ['rules', 'agent', 'About two in ten need code changed. Only these would reach an agent under the rules.'],
      ['rules', 'person', 'About one in ten have no safe answer yet. The demo marks them for a person.'],
      ['rules', 'why', 'Select any task to see which rule applies.'],
    ],
    later: [
      ['arrive', 'group', 'Real tasks arrive, and copies are dropped.'],
      ['group', 'rules', 'Tasks with one cause become one question.'],
      ['rules', 'script', 'The same four rules decide. A script takes the easy ones.'],
      ['rules', 'agents', 'Agents get only what needs code changed.'],
      ['rules', 'people', 'People get what has no safe answer.'],
      ['script', 'tests', 'Every change faces the same tests, whoever made it.'],
      ['tests', 'done', 'The team that owns the code has the last word.'],
    ],
  },
  links: { now: [], later: [['agents', 'tests'], ['people', 'record']] },
  choices: [
    ['Rules decide, the agent acts', 'Someone has to write the rules and look after them.'],
    ['Check for “no safe version” first', 'A few tasks reach a person that an agent might have solved.'],
    ['Change nothing for real in the demo', 'You see the decision, not the work.'],
  ],
  sums: [
    ['Where tasks go', `${Math.round((1 - C.toAgent - C.toPerson) * 100)}% bump or pin, ${Math.round(C.toAgent * 100)}% agent, ${Math.round(C.toPerson * 100)}% person`, 'Before skipping batches with no agent task', 'src/lib/maths/triage.ts'],
    ['One agent task', `${G.agentMinutes} minutes`, 'My guess'],
    ['One question for a person', `${G.personMinutes} minutes, in an 8 hour day`, 'My guess'],
    ['Tasks with the same cause', `${G.tasksPerQuestion} to a question`, 'My guess'],
  ],
} satisfies System;
