'use strict';
import { Model } from '#rawmongo';
export default class ChatOutbox extends Model {
  static get collectionName() { return 'chat_outbox'; }
  static timestamps = true;
  static createdAt = 'created_at';
  static updatedAt = 'updated_at';
  static versionKey = 'version';
  static fillable = [
    'id','event','namespace','room_slug','aggregate_type','aggregate_id','sequence','payload',
    'status','attempts','available_at','locked_by','lock_expires_at','delivered_at',
    'last_error','delivery_details','expires_at',
  ];
  static guarded = ['_id'];
}
