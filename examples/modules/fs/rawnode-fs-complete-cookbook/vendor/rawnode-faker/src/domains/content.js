'use strict';

import { syntheticId } from './helpers.js';
import { slugify } from '../core/utils.js';

export function createContentDomain(faker) {
  const api = {
    tag() { return slugify(faker.lorem.words(faker.random.int(1, 3))); },
    tags(count = undefined) {
      const n = count ?? faker.random.int(2, 7);
      return faker.unique(() => api.tag(), { scope: `content:tags:${faker.random.sequence(0)}`, maxRetries: 100, selector: String, count: n });
    },
    article(options = {}) {
      const title = options.title || faker.lorem.sentence(faker.random.int(4, 9)).replace(/\.$/, '');
      const author = options.author || faker.profile.user();
      const tagCount = options.tagCount ?? faker.random.int(2, 6);
      const tags = options.tags || Array.from({ length: tagCount }, () => api.tag());
      return {
        id: options.id || syntheticId('post_test', faker.uuid()),
        title,
        slug: options.slug || slugify(title),
        excerpt: options.excerpt || faker.lorem.sentence(18),
        body: options.body || faker.lorem.paragraphs(options.paragraphs ?? faker.random.int(3, 8)),
        author,
        tags: Array.from(new Set(tags)),
        status: options.status || faker.random.choice(['draft', 'published', 'archived']),
        publishedAt: options.publishedAt || faker.date.recent(365),
        synthetic: true,
      };
    },
    comment(options = {}) {
      const author = options.author || faker.profile.user();
      return {
        id: options.id || syntheticId('comment_test', faker.uuid()),
        articleId: options.articleId || null,
        author,
        body: options.body || faker.lorem.paragraph(faker.random.int(1, 4)),
        createdAt: options.createdAt || faker.date.recent(90),
        approved: options.approved ?? faker.random.boolean(0.9),
        synthetic: true,
      };
    },
  };
  return Object.freeze(api);
}

export default createContentDomain;
