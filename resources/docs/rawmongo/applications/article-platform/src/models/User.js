import { Model } from '#rawmongo/orm';

export class User extends Model {
  static collectionName = 'article_users';
  static schema = Object.freeze({
    name: Object.freeze({ type: String, required: true, trim: true }),
    email: Object.freeze({ type: String, required: true, lowercase: true, trim: true }),
    role: Object.freeze({ type: String, default: 'author' }),
  });
  static fillable = Object.freeze(['name', 'email', 'role']);

  articles() { return this.hasMany((this.constructor.models || {}).Article, 'author_id'); }
}

export default User;
