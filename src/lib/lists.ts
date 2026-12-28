import { getCollection, type CollectionEntry } from 'astro:content';
import { REVIEW } from './site';
import { reports } from './reports';
import sites from '../data/tool-sites.json';

export interface ListItem {
  kind: string;
  title: string;
  href: string;
  text: string;
  badge: string;
  /** Story id, shown closed under the item. */
  story?: string;
  system?: string;
  /** Carries the title across to the page it opens. */
  morph?: string;
  draft?: boolean;
}

export const tools: ListItem[] = [
  { kind: 'Research', title: 'Lit Algo', href: reports, text: 'Search 16 research reports by topic or verdict. Compare each paper’s claim with what I found.', badge: 'Its own site', system: 'lit-algo', story: 'lit-algo', morph: 'lit-algo' },
  { kind: 'AI', title: 'grind-house', href: sites['grind-house'], text: 'Browse recent jobs and compare a listing or your own description with your résumé. Qwen runs in this tab.', badge: 'Its own site', system: 'grind-house', story: 'grind-house', morph: 'grind-house' },
  { kind: 'Language', title: 'Thai typo fixer', href: '/research/thai-query-correction/', text: 'Mistype a Thai word and see which corrections come back.', badge: 'Works now', system: 'thai-typo-fixer', story: 'thai', morph: 'thai' },
  { kind: 'Search', title: 'Is my AI result real?', href: '/tools/#aeo', text: 'How many AI answers to check before you believe a change.', badge: 'Works now', system: 'ai-result', story: 'aeo' },
  { kind: 'Agents', title: 'Work sorter', href: '/work/agent-triage/', text: 'Sort made-up tasks by rule, and see which ones reach the AI agent.', badge: 'Works now', system: 'work-sorter', story: 'sorter', morph: 'triage' },
  { kind: 'This site', title: 'This site, watched live', href: '/live/', text: 'Counts what gets used without knowing who used it. See the numbers.', badge: 'Works now', system: 'this-site' },
];

const elsewhere: ListItem[] = [
  { kind: 'Talk', title: 'Web performance in UI framework era', href: '/national-coding-day/', text: 'National Coding Day, 2023. 25 slides that are also a web app.', badge: 'Slides' },
  { kind: 'Guide', title: 'Detecting One Punch Man heroes on Android', href: 'https://medium.com/@nuttapong_s/google-colab-guide-detecting-badass-one-punch-man-heroes-on-android-333c9d4149', text: 'How I taught a phone to spot cartoon heroes, in 2019.', badge: 'Medium' },
];

/** The post number breaks ties when there is no publication date. */
const postNumber = (p: CollectionEntry<'posts'>): number => Number(p.filePath?.match(/(\d+)-[^/]*$/)?.[1] ?? 99);

export const minutes = (body = ''): number => Math.max(1, Math.round(body.split(/\s+/).length / 230));

/** Posts this build may show: reviewed ones, or all of them in the review build. */
export async function getPosts(): Promise<CollectionEntry<'posts'>[]> {
  const all = await getCollection('posts', ({ data }) => REVIEW || data.reviewed);
  return all.sort((a, b) => (b.data.published?.getTime() ?? 0) - (a.data.published?.getTime() ?? 0) || postNumber(b) - postNumber(a));
}

/** Address of a post, or undefined when this build doesn't have it. Never link to a missing post. */
export async function postHref(number: number): Promise<string | undefined> {
  const post = (await getPosts()).find((p) => postNumber(p) === number);
  return post && `/writing/${post.data.slug}/`;
}

export async function writing(): Promise<ListItem[]> {
  const posts = (await getPosts()).map(
    (p): ListItem => ({
      kind: p.data.topic,
      title: p.data.title,
      href: `/writing/${p.data.slug}/`,
      text: p.data.summary,
      badge: `${minutes(p.body)} min`,
      morph: p.data.slug,
      draft: REVIEW && !p.data.reviewed,
    }),
  );
  return [...posts, ...elsewhere];
}
