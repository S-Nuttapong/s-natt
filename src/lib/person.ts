import { site } from './site';

/** San, for structured data: a name and where to find him. The about page adds more. */
export const person = {
  '@type': 'Person',
  '@id': 'https://s-natt.dev/#san',
  name: 'Nuttapong Saelek',
  alternateName: 'San Saelek',
  url: 'https://s-natt.dev/',
  sameAs: site.links.filter((l) => l.sameAs).map((l) => l.url),
};
