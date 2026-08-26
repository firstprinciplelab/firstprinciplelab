'use strict';

import { Model } from '#rawmongo';

export default class ChatMessage extends Model {
  static get collectionName() {
    return 'chat_messages';
  }

  static timestamps = true;
  static createdAt = 'created_at';
  static updatedAt = 'updated_at';
  static softDeletes = true;
  static deletedAt = 'deleted_at';
  static versionKey = 'version';
  static fillable = [
    'id',
    'room_slug',
    'sequence',
    'sender_id',
    'sender_name',
    'text',
    'client_temp_id',
    'idempotency_key',
    'edited_at',
    'deleted_at',
  ];
  static guarded = ['_id', 'created_at', 'updated_at'];
}
