'use strict';

// app/Models/Post.js

import { Model } from '#rawmongo';


/**
 * RawMongo Model: Post
 *
 * Design principles:
 * - No side effects in models
 * - Validation at input boundaries
 * - Side effects via observers
 * - Domain signaling via events
 */
export default class Post extends Model {
  /**
   * MongoDB collection name
   */
  static collection = 'posts';

  /**
   * Schema definition (RawMongo)
   */
  static schema = {
    // Define fields here
  };




}
