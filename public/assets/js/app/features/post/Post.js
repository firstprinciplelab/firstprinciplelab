'use strict';

// resources/assets/js/app/models/Post.js
import { Model } from '#mvc';

export default class Post extends Model {
  static endpoint = '/api/posts';
  static primaryKey = 'id';
  static routeKeyName = 'id';
  static fillable = ['name'];
  static guarded = ['id'];
  static hidden = [];
  static casts = Object.freeze({ id: 'string', name: 'string' });

  validate() {
    const errors = Object.create(null);
    if (!String(this.name || '').trim()) errors.name = ['The name field is required.'];
    return errors;
  }
}
