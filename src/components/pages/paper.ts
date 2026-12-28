import { person } from '../../lib/person';

/** The paper, as listed by Crossref for its DOI. */
export const paper = {
  title: 'Survey of Query correction for Thai business-oriented information retrieval',
  doi: 'https://doi.org/10.1109/iSAI-NLP51646.2020.9376809',
  researchGate: 'https://www.researchgate.net/publication/350118885_Survey_of_Query_correction_for_Thai_business-oriented_information_retrieval',
  semanticScholar: 'https://www.semanticscholar.org/paper/9498c35f4630f3ce2d92a37344952754a307a28e',
};

export const paperData = {
  '@type': 'ScholarlyArticle',
  '@id': paper.doi,
  headline: paper.title,
  name: paper.title,
  author: [
    { '@type': 'Person', name: 'Phongsathorn Kittiworapanya' },
    { '@type': 'Person', '@id': person['@id'], name: person.name, url: person.url },
    { '@type': 'Person', name: 'Anuruth Lertpiya' },
    { '@type': 'Person', name: 'Tawunrat Chalothorn' },
  ],
  datePublished: '2020-11-18',
  inLanguage: 'en',
  pagination: '1-6',
  isPartOf: {
    '@type': 'PublicationVolume',
    name: '2020 15th International Joint Symposium on Artificial Intelligence and Natural Language Processing (iSAI-NLP)',
    publisher: { '@type': 'Organization', name: 'IEEE' },
  },
  identifier: { '@type': 'PropertyValue', propertyID: 'DOI', value: '10.1109/iSAI-NLP51646.2020.9376809' },
  url: paper.doi,
  sameAs: [paper.semanticScholar, paper.researchGate],
};
