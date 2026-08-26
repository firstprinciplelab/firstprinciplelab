'use strict';
import { Model } from '#rawmongo';
export default class ChatAuditEntry extends Model {
  static get collectionName() { return 'chat_audit_entries'; }
  static timestamps = true;
  static createdAt = 'created_at';
  static updatedAt = 'updated_at';
  static versionKey = false;
  static fillable = [
    'id','event','actor_id','actor_type','room_slug','subject_type','subject_id',
    'request_id','route_name','outcome','metadata','integrity_hash','expires_at',
  ];
  static guarded = ['_id'];
}
