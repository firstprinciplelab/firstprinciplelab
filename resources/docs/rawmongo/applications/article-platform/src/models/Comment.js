import { Model } from '#rawmongo/orm';

export class Comment extends Model {
  static collectionName = 'article_comments';
  static schema = Object.freeze({
    article_id: Object.freeze({ type: String, required: true }),
    author_id: Object.freeze({ type: String, required: true }),
    body: Object.freeze({ type: String, required: true, trim: true }),
    approved: Object.freeze({ type: Boolean, default: false }),
  });
  static fillable = Object.freeze(['article_id', 'author_id', 'body', 'approved']);
}

export default Comment;
