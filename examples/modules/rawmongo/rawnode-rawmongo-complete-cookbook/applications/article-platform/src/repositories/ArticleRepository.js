import { MongoRepository } from '#rawmongo/orm';
import { Article } from '../models/Article.js';

export class ArticleRepository extends MongoRepository {
  constructor(model = Article) { super(model); }

  published() { return this.query().scope('published').orderBy('published_at', 'desc'); }
  async bySlug(slug) { return this.query().where('slug', String(slug).toLowerCase()).first(); }
  async search(term, limit = 20) {
    const expression = new RegExp(String(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    return this.query().where((query) => query.where('title', expression).orWhere('body', expression)).limit(limit).get();
  }
}

export default ArticleRepository;
