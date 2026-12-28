import type { Case, StoryText } from '../../lib/site';

export const SORTER = '/work/agent-triage/';

/** The work sorter as a row of its own. It has no place or date, because it's a demo. */
export const SORTER_ROW: Case = {
  id: 'sorter',
  title: 'Decide what the agent may touch',
  href: SORTER,
  where: 'A demo you can try',
  what: 'An agent costs money, takes time and can be wrong.',
  result: 'Sort with plain rules first. The agent gets only what the rules can’t settle.',
};

/** The rows of the work page: every case, with the sorter second when no case leads to it. */
export function rows(cases: Case[]): Case[] {
  if (cases.some((c) => c.href === SORTER)) return cases;
  const after = cases.findIndex((c) => c.id === 'web-perf') + 1;
  return [...cases.slice(0, after), SORTER_ROW, ...cases.slice(after)];
}

/** The intro and the search description promise only what the stories in this build really hold. */
export function describe(cases: Pick<Case, 'id'>[], stories: Record<string, StoryText>): { intro: string; description: string } {
  if (cases.every((c) => stories[c.id]?.idea && stories[c.id]?.unsure))
    return {
      intro: 'Open the story under it for why somebody needed it, what made it hard, and what I still don’t know.',
      description: 'What each problem was, what changed, and why somebody needed it solved.',
    };
  const some = cases.some((c) => stories[c.id]?.idea);
  return {
    intro: some ? 'Open the story under it for why somebody needed it and, where I can say more, how I solved it.' : 'Open the story under it for why somebody needed it.',
    description: 'What each problem was, and why somebody needed it solved.',
  };
}
