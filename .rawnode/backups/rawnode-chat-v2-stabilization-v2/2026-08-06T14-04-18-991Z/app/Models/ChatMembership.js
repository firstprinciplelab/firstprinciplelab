'use strict';

import { Model } from '#rawmongo';

export default class ChatMembership extends Model {
  static get collectionName() {
    return 'chat_memberships';
  }

  static timestamps = true;
  static createdAt = 'created_at';
  static updatedAt = 'updated_at';
  static versionKey = 'version';
  static fillable = [
    'room_slug',
    'user_id',
    'display_name',
    'role',
    'joined_at',
    'left_at',
    'last_read_message_id',
    'last_read_at',
    'muted',
  ];
  static guarded = ['_id'];
}
