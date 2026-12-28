import { site } from '../../lib/site';
import { minutes } from '../../lib/lists';

interface PostMeta {
  number: number;
  series?: string;
  tools?: string;
  draft?: boolean;
  figures: Record<string, { svg: string; caption: string }>;
}

// Generated alongside the collection, in the same build mode.
const { postMeta } = site as typeof site & { postMeta: Record<string, PostMeta> };

export function metadata(slug: string) {
  const meta = postMeta[slug];
  if (!meta) throw new Error('Missing post metadata. Refresh the site content.');
  return meta;
}

export function readingTime(body: string | undefined, slug: string) {
  if (!metadata(slug).series || !body) return minutes(body);
  return Math.ceil(body.trim().split(/\s+/).length / 230);
}
