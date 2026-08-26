import { Model } from '#rawmongo/orm';
import { Comment } from './Comment.js';
import { Tag } from './Tag.js';
import { User } from './User.js';

export class Article extends Model {
  static collectionName = 'articles';
  static softDeletes = true;
  static deletedAt = 'deleted_at';
  static schema = Object.freeze({
    author_id: Object.freeze({ type: String, required: true }),
    title: Object.freeze({ type: String, required: true, trim: true }),
    slug: Object.freeze({ type: String, required: true, lowercase: true, trim: true }),
    excerpt: Object.freeze({ type: String, default: '' }),
    body: Object.freeze({ type: String, required: true }),
    status: Object.freeze({ type: String, default: 'draft' }),
    published_at: Object.freeze({ type: Date, default: null }),
    tag_ids: Object.freeze({ type: [String], default: () => [] }),
    deleted_at: Object.freeze({ type: Date, default: null }),
  });
  static fillable = Object.freeze([
    'author_id', 'title', 'slug', 'excerpt', 'body', 'status', 'published_at', 'tag_ids',
  ]);
  static hidden = Object.freeze(['deleted_at']);

  static booted() {
    this.scope('published', (query) => query.where('status', 'published').whereNotNull('published_at'));
    this.scope('drafts', (query) => query.where('status', 'draft'));
  }

  author() { return this.belongsTo(User, 'author_id'); }
  comments() { return this.hasMany(Comment, 'article_id'); }
  tags() { return this.belongsToMany(Tag, 'tag_ids'); }
}

export default Article;
