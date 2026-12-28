export type Part<Name extends string> = { html: string } | { demo: Name } | { figure: string };

const SITE = 'https://s-natt.dev';

/** Makes links to this site relative, so they work on previews, and ends each page address in a slash. */
const siteLinks = (html: string): string =>
  html.replace(/href="([^"]*)"/g, (whole, href: string) => {
    if (!href.startsWith('/') && href !== SITE && !href.startsWith(`${SITE}/`)) return whole;
    const url = new URL(href, SITE);
    const path = /\/$|\.\w+$/.test(url.pathname) ? url.pathname : `${url.pathname}/`;
    return `href="${path}${url.search}${url.hash}"`;
  });

/**
 * Takes the ids off headings. No post links to a heading, and a long id made from a title can look
 * like a secret key to the check that runs before publishing.
 */
const plainHeadings = (html: string): string => html.replace(/<(h[1-6]) id="[^"]*"/g, '<$1');

/**
 * Cuts a rendered post at standalone demo and figure markers.
 * An unknown name, or one in the middle of a sentence, stops the build instead of reaching a reader.
 */
export function splitPost<Name extends string>(html: string, slug: string, demos: Record<Name, unknown>): Part<Name>[] {
  const isDemo = (name: string): name is Name => Object.hasOwn(demos, name);
  if (!html.trim()) throw new Error(`Post "${slug}" has no text.`);
  return html.split(/(<p>\{\{(?:demo|fig):[^}]*\}\}<\/p>)/).flatMap((piece): Part<Name>[] => {
    const figure = piece.match(/^<p>\{\{fig:([a-z0-9-]+)\}\}<\/p>$/)?.[1];
    if (figure) return [{ figure }];
    const name = piece.match(/^<p>\{\{demo:([^}]*)\}\}<\/p>$/)?.[1];
    if (name !== undefined) {
      if (!isDemo(name)) throw new Error(`Post "${slug}" asks for a demo called "${name}". The demos are: ${Object.keys(demos).join(', ')}.`);
      return [{ demo: name }];
    }
    if (piece.includes('{{')) throw new Error(`Post "${slug}" needs a valid marker on a line of its own.`);
    return piece.trim() ? [{ html: siteLinks(plainHeadings(piece)) }] : [];
  });
}
