import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { getPosts, writing } from '../lib/lists';

/** The same list as /writing/: posts this build may show, then the talk and the guide. */
export async function GET(context: APIContext): Promise<Response> {
  const dates = new Map((await getPosts()).map((p) => [`/writing/${p.data.slug}/`, p.data.published]));
  const site = context.site ?? new URL('https://s-natt.dev');
  return rss({
    title: 'San Saelek, writing',
    description: 'What San Saelek has written and presented.',
    site,
    xmlns: { atom: 'http://www.w3.org/2005/Atom' },
    customData: `<language>en</language><atom:link href="${new URL('/rss.xml', site).href}" rel="self" type="application/rss+xml"/>`,
    items: (await writing()).map((item) => {
      const pubDate = dates.get(item.href);
      return { title: item.title, description: item.text, link: item.href, categories: [item.kind], ...(pubDate && { pubDate }) };
    }),
  });
}
