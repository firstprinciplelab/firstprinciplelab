import { DomainEvent } from '#rawmongo/orm';

export class ArticleService {
  constructor(repository, events = null) { this.repository = repository; this.events = events; }

  async create(input) { return this.repository.create({ ...input, status: input.status || 'draft' }); }

  async publish(article) {
    article.set('status', 'published');
    article.set('published_at', new Date());
    await article.save();
    const event = new DomainEvent('article.published', {
      articleId: String(article.id), slug: article.get('slug'),
    }, { aggregateType: 'Article', aggregateId: String(article.id) });
    article.recordEvent?.(event);
    if (typeof this.events?.dispatch === 'function') await this.events.dispatch(event.name, event.toJSON());
    else if (typeof this.events?.emit === 'function') this.events.emit(event.name, event.toJSON());
    return article;
  }

  async softDelete(article) { await article.delete(); return article; }
  async restore(article) { await article.restore(); return article; }
}

export default ArticleService;
