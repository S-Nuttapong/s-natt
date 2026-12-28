import { site } from './site';

/** San, for structured data. */
export const person = {
  '@type': 'Person',
  '@id': 'https://s-natt.dev/#san',
  name: 'Nuttapong Saelek',
  alternateName: 'San Saelek',
  url: 'https://s-natt.dev/',
  jobTitle: 'Senior software engineer',
  alumniOf: { '@type': 'CollegeOrUniversity', name: 'Khon Kaen University' },
  sameAs: site.links.filter((l) => l.sameAs).map((l) => l.url),
};
