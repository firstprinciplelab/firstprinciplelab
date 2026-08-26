import { Model } from '#rawmongo/orm';

export class Tag extends Model {
  static collectionName = 'article_tags';
  static schema = Object.freeze({
    name: Object.freeze({ type: String, required: true, trim: true }),
    slug: Object.freeze({ type: String, required: true, lowercase: true, trim: true }),
  });
  static fillable = Object.freeze(['name', 'slug']);
}

export default Tag;
