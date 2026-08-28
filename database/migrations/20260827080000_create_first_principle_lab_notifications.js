'use strict';

const NEW_COLLECTIONS = Object.freeze([
  'fpl_notifications',
  'fpl_notification_deliveries',
  'fpl_notification_preferences',
]);

async function ensureCollection(db, name) {
  try { await db.createCollection?.(name); }
  catch (error) {
    if (error?.code !== 48 && error?.codeName !== 'NamespaceExists' && !/exist/i.test(String(error?.message || ''))) throw error;
  }
  return db.collection(name);
}

export async function up({ db }) {
  if (!db?.collection) throw new TypeError('RawMongo database binding is required for notification migration.');
  for (const name of NEW_COLLECTIONS) await ensureCollection(db, name);

  await db.collection('fpl_notifications').createIndex({ id: 1 }, { unique: true, name: 'fpl_notifications_id' });
  await db.collection('fpl_notifications').createIndex(
    { recipientAccountId: 1, dedupeKey: 1 },
    { unique: true, name: 'fpl_notifications_recipient_dedupe' },
  );
  await db.collection('fpl_notifications').createIndex(
    { recipientAccountId: 1, organizationId: 1, status: 1, createdAt: -1 },
    { name: 'fpl_notifications_inbox' },
  );
  await db.collection('fpl_notifications').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'fpl_notifications_expiry' });

  await db.collection('fpl_notification_deliveries').createIndex({ id: 1 }, { unique: true, name: 'fpl_notification_deliveries_id' });
  await db.collection('fpl_notification_deliveries').createIndex({ dedupeKey: 1 }, { unique: true, name: 'fpl_notification_deliveries_dedupe' });
  await db.collection('fpl_notification_deliveries').createIndex(
    { source: 1, outboxId: 1, channel: 1, recipientAccountId: 1 },
    { name: 'fpl_notification_delivery_source' },
  );
  await db.collection('fpl_notification_deliveries').createIndex({ status: 1, createdAt: -1 }, { name: 'fpl_notification_delivery_status' });

  await db.collection('fpl_notification_preferences').createIndex(
    { accountId: 1, organizationId: 1 },
    { unique: true, name: 'fpl_notification_preferences_account' },
  );

  await ensureCollection(db, 'workflow_outbox');
  await db.collection('workflow_outbox').createIndex(
    { owner: 1, fence: 1, status: 1 },
    { name: 'workflow_outbox_owner_fence' },
  );
  await db.collection('workflow_outbox').createIndex(
    { status: 1, deadLetteredAt: -1 },
    { name: 'workflow_outbox_dead_letters' },
  );

  await ensureCollection(db, 'fpl_identity_outbox');
  await db.collection('fpl_identity_outbox').createIndex(
    { status: 1, nextAttemptAt: 1, leaseExpiresAt: 1, createdAt: 1 },
    { name: 'fpl_identity_outbox_claim_v2' },
  );
  await db.collection('fpl_identity_outbox').createIndex(
    { owner: 1, fence: 1, status: 1 },
    { name: 'fpl_identity_outbox_owner_fence' },
  );
  await db.collection('fpl_identity_outbox').createIndex(
    { status: 1, deadLetteredAt: -1 },
    { name: 'fpl_identity_outbox_dead_letters' },
  );
}

export async function down({ db }) {
  for (const [collection, indexes] of [
    ['workflow_outbox', ['workflow_outbox_owner_fence', 'workflow_outbox_dead_letters']],
    ['fpl_identity_outbox', ['fpl_identity_outbox_claim_v2', 'fpl_identity_outbox_owner_fence', 'fpl_identity_outbox_dead_letters']],
  ]) {
    for (const name of indexes) {
      try { await db.collection(collection).dropIndex(name); }
      catch (error) { if (error?.code !== 27 && error?.codeName !== 'IndexNotFound') throw error; }
    }
  }
  for (const name of [...NEW_COLLECTIONS].reverse()) {
    try { await db.collection(name).drop(); }
    catch (error) { if (error?.code !== 26 && error?.codeName !== 'NamespaceNotFound') throw error; }
  }
}

export default { up, down };
