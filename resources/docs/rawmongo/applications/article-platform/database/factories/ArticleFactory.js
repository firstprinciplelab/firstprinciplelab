import { ModelFactory } from '#rawmongo/orm';
import { Article } from '../../src/models/Article.js';

export function createArticleFactory() {
  return new ModelFactory(Article, ({ index }) => ({
    author_id: `author-${index % 3}`,
    title: `Article ${index}`,
    slug: `article-${index}`,
    body: `Source-verified article body for record ${index}.`,
    status: 'draft',
  }));
}

export default createArticleFactory;
