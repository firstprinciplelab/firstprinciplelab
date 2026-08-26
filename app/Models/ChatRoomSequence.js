'use strict';
import { Model } from '#rawmongo';
export default class ChatRoomSequence extends Model {
  static get collectionName() { return 'chat_room_sequences'; }
  static timestamps = true;
  static createdAt = 'created_at';
  static updatedAt = 'updated_at';
  static versionKey = 'version';
  static fillable = ['room_slug','sequence'];
  static guarded = ['_id'];
}
