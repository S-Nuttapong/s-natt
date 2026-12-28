import { person } from '../lib/person';

/** Structured data for a free tool. Everything in it is also stated on the page. */
export const webApp = (tool: { name: string; path: string; description: string }): object => ({
  '@type': 'WebApplication',
  name: tool.name,
  url: `https://s-natt.dev${tool.path}`,
  description: tool.description,
  applicationCategory: 'UtilitiesApplication',
  operatingSystem: 'Any, in a web browser',
  browserRequirements: 'Needs JavaScript',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  author: { '@type': 'Person', '@id': person['@id'], name: person.name, url: person.url },
});
