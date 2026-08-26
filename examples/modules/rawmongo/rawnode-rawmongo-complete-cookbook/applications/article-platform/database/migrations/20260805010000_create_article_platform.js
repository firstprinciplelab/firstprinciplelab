import { Schema } from '#rawmongo/migrations';

export default class CreateArticlePlatform {
  async up() {
    for (const name of ['article_users', 'articles', 'article_tags', 'article_comments']) await Schema.ensureCollection(name);
    await Schema.table('article_users', (collection) => {
      collection.index({ email: 1 }, { unique: true, name: 'article_users_email_unique' });
    }, { failFast: true });
    await Schema.table('articles', (collection) => {
      collection.index({ slug: 1 }, { unique: true, name: 'articles_slug_unique' });
      collection.index({ status: 1, published_at: -1 }, { name: 'articles_published_timeline' });
      collection.index({ author_id: 1, created_at: -1 }, { name: 'articles_author_timeline' });
      collection.index({ tag_ids: 1 }, { name: 'articles_tags' });
      collection.index({ deleted_at: 1 }, { sparse: true, name: 'articles_soft_deleted' });
    }, { failFast: true });
    await Schema.table('article_tags', (collection) => {
      collection.index({ slug: 1 }, { unique: true, name: 'article_tags_slug_unique' });
    }, { failFast: true });
    await Schema.table('article_comments', (collection) => {
      collection.index({ article_id: 1, created_at: -1 }, { name: 'article_comments_article_timeline' });
      collection.index({ approved: 1, created_at: -1 }, { name: 'article_comments_moderation' });
    }, { failFast: true });
  }
  async down() {
    for (const name of ['article_comments', 'article_tags', 'articles', 'article_users']) await Schema.drop(name);
  }
}
