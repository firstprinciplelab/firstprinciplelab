'use strict';

import { pick } from './helpers.js';

export function createLoremDomain(faker) {
  const api = {
    word() { return pick(faker, 'loremWords'); },
    words(count = undefined) {
      const n = count ?? faker.random.int(3, 8);
      return Array.from({ length: n }, () => api.word()).join(' ');
    },
    sentence(wordCount = undefined) {
      const text = api.words(wordCount ?? faker.random.int(4, 12));
      return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
    },
    sentences(count = undefined) {
      const n = count ?? faker.random.int(2, 5);
      return Array.from({ length: n }, () => api.sentence()).join(' ');
    },
    paragraph(sentenceCount = undefined) {
      return api.sentences(sentenceCount ?? faker.random.int(3, 8));
    },
    paragraphs(count = undefined, separator = '\n\n') {
      const n = count ?? faker.random.int(2, 5);
      return Array.from({ length: n }, () => api.paragraph()).join(separator);
    },
    text(options = {}) {
      return typeof options === 'number' ? api.paragraphs(options) : api.paragraphs(options.paragraphs, options.separator);
    },
    slug(wordCount = 3) { return faker.internet.slug(api.words(wordCount)); },
    lines(count = 3) { return Array.from({ length: count }, () => api.sentence()).join('\n'); },
  };
  return Object.freeze(api);
}

export default createLoremDomain;
