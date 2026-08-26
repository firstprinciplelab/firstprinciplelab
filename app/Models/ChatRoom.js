'use strict';

import { Model } from '#rawmongo';

export default class ChatRoom extends Model {
  static get collectionName() {
    return 'chat_rooms';
  }

  static timestamps = true;
  static createdAt = 'created_at';
  static updatedAt = 'updated_at';
  static fillable = [
    'id',
    'slug',
    'name',
    'description',
    'status',
    'visibility',
    'created_by',
    'last_activity_at',
    'message_count',
  ];
  static guarded = ['_id'];
  static versionKey = 'version';
}
