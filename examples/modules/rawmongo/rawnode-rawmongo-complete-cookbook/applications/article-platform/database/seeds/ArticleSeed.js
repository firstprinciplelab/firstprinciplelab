import { createArticleFactory } from '../factories/ArticleFactory.js';

export default class ArticleSeed {
  async run({ count = 10 } = {}) { return createArticleFactory().count(Math.max(1, Number(count) || 10)).create(); }
}
