import { readFileSync } from 'node:fs';

/** Build-time only: never import this from a browser script. */
export const REVIEW = process.env['REVIEW'] === '1';

export interface StoryText {
  need: string;
  hard?: string;
  idea?: string;
  changed?: string;
  detail?: string;
  unsure?: string;
}
interface Marked {
  draft?: boolean;
}
export interface HomeResult extends Marked {
  id: string;
  /** The number, when there is one to show. Otherwise the title says it all. */
  big?: string;
  title: string;
  text: string;
}
interface First {
  year: string;
  title: string;
  body: string;
}
export interface Case extends Marked {
  id: string;
  title: string;
  href?: string;
  where?: string;
  what: string;
  result: string;
  tools?: string;
  chart?: string;
  caption?: string;
  first?: First;
  lessons?: { post: number; order: number; thought: string; evidence: string; decision: string }[];
}
export interface Scene extends Marked {
  text: string;
  href: string;
  link: string;
}
export interface Method extends Marked {
  name: string;
  steps: [string, string, string, string];
}
export interface PerfPage extends Marked {
  title: string;
  lead: string;
  before: number;
  after: number;
  /** What the two times mean, under the race. */
  note: string;
  heading: string;
  body: string[];
}
export interface ProfileLink {
  name: string;
  url: string;
  sameAs: boolean;
  note: string;
}
interface Site {
  review: boolean;
  shown: string[];
  home: HomeResult[];
  /** Where the results on the home page happened. */
  employers: string;
  cases: Case[];
  firsts: First[];
  postUrls: Record<number, string>;
  scenes: Record<'web-perf' | 'unused-code', Scene>;
  method: { 'web-perf'?: Method; signups: Method };
  research: Record<'web-perf', Scene & { ask: string }>;
  /** Under the headline: three things the rest of the site shows. */
  opening: { text: string } & Marked;
  /** The home page's question about averages. */
  question: Record<'web-perf', { text: string; href: string } & Marked>;
  pages: { 'web-perf'?: PerfPage };
  stories: Record<string, StoryText>;
  links: ProfileLink[];
}

export const site: Site = JSON.parse(readFileSync(REVIEW ? '.private/site.json' : 'src/data/site.json', 'utf8'));

/** True when a fact's full wording may be shown in this build. */
export const shows = (factId: string): boolean => site.shown.includes(factId);

/** Highlights notes to San. They exist only in the review build. */
export const withNotes = (html: string): string => html.replace(/TODO\(san\)[^<]*/g, (m) => `<mark>${m}</mark>`);

export const STORY_PARTS = [
  ['need', 'Why it was needed'],
  ['hard', 'What made it hard'],
  ['idea', 'The idea'],
  ['changed', 'What changed'],
  ['detail', 'For engineers'],
  ['unsure', 'Still unsure about'],
] as const;
