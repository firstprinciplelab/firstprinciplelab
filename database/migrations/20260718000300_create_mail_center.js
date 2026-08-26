// database/migrations/20260718000300_create_mail_center.js

import { Schema } from '#rawmongo';

const COLLECTIONS = [
  'mail_threads',
  'mail_messages',
  'mail_mailbox_items',
  'mail_attachments',
  'mail_labels',
  'mail_aliases',
  'mail_delivery_events',
  'mail_activity_logs',
];

async function ensure(name) {
  if (typeof Schema.ensureCollection === 'function') return Schema.ensureCollection(name);
  try { return await Schema.create(name, () => {}); }
  catch (error) {
    if (/already exists|NamespaceExists/i.test(String(error?.message || error))) return false;
    throw error;
  }
}

export default class CreateMailCenter {
  async up() {
    for (const name of COLLECTIONS) await ensure(name);

    await Schema.table('mail_threads', (collection) => {
      collection.index({ participant_user_ids: 1, last_message_at: -1 }, { name: 'mail_threads_participants_last' });
      collection.index({ participant_addresses: 1, last_message_at: -1 }, { name: 'mail_threads_addresses_last' });
      collection.index({ normalized_subject: 1, last_message_at: -1 }, { name: 'mail_threads_subject_last' });
      collection.index({ created_by: 1, last_message_at: -1 }, { name: 'mail_threads_creator_last' });
      collection.index({ active: 1, last_message_at: -1 }, { name: 'mail_threads_active_last' });
    }, { failFast: true });

    await Schema.table('mail_messages', (collection) => {
      collection.index({ thread_id: 1, createdAt: 1 }, { name: 'mail_messages_thread_timeline' });
      collection.index({ created_by: 1, status: 1, updatedAt: -1 }, { name: 'mail_messages_creator_status' });
      collection.index({ status: 1, scheduled_at: 1 }, { name: 'mail_messages_schedule_due' });
      collection.index({ provider_message_id: 1 }, { sparse: true, name: 'mail_messages_provider_id' });
      collection.index({ message_id_header: 1 }, { unique: true, sparse: true, name: 'mail_messages_message_id_unique' });
      collection.index({ idempotency_key: 1 }, { unique: true, sparse: true, name: 'mail_messages_idempotency_unique' });
      collection.index({ subject: 1, updatedAt: -1 }, { name: 'mail_messages_subject_updated' });
      collection.index({ 'from.address': 1, received_at: -1 }, { name: 'mail_messages_from_received' });
      collection.index({ 'to.address': 1, sent_at: -1 }, { name: 'mail_messages_to_sent' });
      collection.index({ deletedAt: 1 }, { sparse: true, name: 'mail_messages_deleted' });
    }, { failFast: true });

    await Schema.table('mail_mailbox_items', (collection) => {
      collection.index({ user_id: 1, message_id: 1 }, { unique: true, name: 'mailbox_user_message_unique' });
      collection.index({ user_id: 1, folder: 1, updatedAt: -1 }, { name: 'mailbox_user_folder_updated' });
      collection.index({ user_id: 1, folder: 1, unread: 1, updatedAt: -1 }, { name: 'mailbox_user_folder_unread' });
      collection.index({ user_id: 1, starred: 1, updatedAt: -1 }, { name: 'mailbox_user_starred' });
      collection.index({ user_id: 1, labels: 1, updatedAt: -1 }, { name: 'mailbox_user_labels' });
      collection.index({ user_id: 1, thread_id: 1, updatedAt: -1 }, { name: 'mailbox_user_thread' });
      collection.index({ user_id: 1, snoozed_until: 1 }, { sparse: true, name: 'mailbox_user_snoozed' });
      collection.index({ trashed_at: 1 }, { sparse: true, name: 'mailbox_trash_retention' });
      collection.index({ deletedAt: 1 }, { sparse: true, name: 'mailbox_deleted' });
    }, { failFast: true });

    await Schema.table('mail_attachments', (collection) => {
      collection.index({ message_id: 1, createdAt: 1 }, { name: 'mail_attachments_message' });
      collection.index({ draft_token: 1, uploaded_by: 1, createdAt: 1 }, { name: 'mail_attachments_draft_user' });
      collection.index({ sha256: 1, message_id: 1 }, { sparse: true, name: 'mail_attachments_checksum' });
      collection.index({ uploaded_by: 1, createdAt: -1 }, { name: 'mail_attachments_uploader' });
      collection.index({ deletedAt: 1 }, { sparse: true, name: 'mail_attachments_deleted' });
    }, { failFast: true });

    await Schema.table('mail_labels', (collection) => {
      collection.index({ user_id: 1, slug: 1 }, { unique: true, name: 'mail_labels_user_slug_unique' });
      collection.index({ user_id: 1, active: 1, order: 1, name: 1 }, { name: 'mail_labels_user_active_order' });
    }, { failFast: true });

    await Schema.table('mail_aliases', (collection) => {
      collection.index({ address: 1 }, { unique: true, name: 'mail_alias_address_unique' });
      collection.index({ user_id: 1, active: 1, primary: -1 }, { name: 'mail_alias_user_active' });
    }, { failFast: true });

    await Schema.table('mail_delivery_events', (collection) => {
      collection.index({ event_key: 1 }, { unique: true, sparse: true, name: 'mail_delivery_event_key_unique' });
      collection.index({ message_id: 1, occurred_at: -1 }, { name: 'mail_delivery_message_timeline' });
      collection.index({ provider_message_id: 1, occurred_at: -1 }, { name: 'mail_delivery_provider_message' });
      collection.index({ recipient: 1, occurred_at: -1 }, { name: 'mail_delivery_recipient_timeline' });
      collection.index({ event_type: 1, occurred_at: -1 }, { name: 'mail_delivery_type_timeline' });
    }, { failFast: true });

    await Schema.table('mail_activity_logs', (collection) => {
      collection.index({ message_id: 1, createdAt: -1 }, { name: 'mail_activity_message_timeline' });
      collection.index({ thread_id: 1, createdAt: -1 }, { name: 'mail_activity_thread_timeline' });
      collection.index({ actor_id: 1, createdAt: -1 }, { name: 'mail_activity_actor_timeline' });
      collection.index({ action: 1, createdAt: -1 }, { name: 'mail_activity_action_timeline' });
      collection.index({ request_id: 1 }, { sparse: true, name: 'mail_activity_request' });
    }, { failFast: true });
  }

  async down() {
    for (const name of [...COLLECTIONS].reverse()) {
      if (typeof Schema.dropIfExists === 'function') await Schema.dropIfExists(name);
      else await Schema.drop(name).catch(() => {});
    }
  }
}
