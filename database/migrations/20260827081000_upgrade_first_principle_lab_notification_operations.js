'use strict';

async function ensureCollection(db, name) {
  try { await db.createCollection?.(name); }
  catch (error) {
    if (error?.code !== 48 && error?.codeName !== 'NamespaceExists' && !/exist/i.test(String(error?.message || ''))) throw error;
  }
  return db.collection(name);
}

export async function up({ db }) {
  if (!db?.collection) throw new TypeError('RawMongo database binding is required for notification-operations migration.');

  await ensureCollection(db, 'fpl_notification_workers');
  await db.collection('fpl_notification_workers').createIndex({ owner: 1 }, { unique: true, name: 'fpl_notification_workers_owner' });
  await db.collection('fpl_notification_workers').createIndex({ state: 1, heartbeatAt: -1 }, { name: 'fpl_notification_workers_health' });
  await db.collection('fpl_notification_workers').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'fpl_notification_workers_expiry' });

  await ensureCollection(db, 'fpl_notification_operations_audit');
  await db.collection('fpl_notification_operations_audit').createIndex({ id: 1 }, { unique: true, name: 'fpl_notification_operations_audit_id' });
  await db.collection('fpl_notification_operations_audit').createIndex({ operation: 1, createdAt: -1 }, { name: 'fpl_notification_operations_audit_operation' });
  await db.collection('fpl_notification_operations_audit').createIndex({ actorId: 1, createdAt: -1 }, { name: 'fpl_notification_operations_audit_actor' });
  await db.collection('fpl_notification_operations_audit').createIndex({ source: 1, recordId: 1, createdAt: -1 }, { name: 'fpl_notification_operations_audit_record' });

  for (const [collection, prefix] of [
    ['workflow_outbox', 'workflow_outbox'],
    ['fpl_identity_outbox', 'fpl_identity_outbox'],
  ]) {
    await ensureCollection(db, collection);
    await db.collection(collection).createIndex({ status: 1, leaseExpiresAt: 1 }, { name: `${prefix}_stalled_leases` });
    await db.collection(collection).createIndex({ status: 1, deliveredAt: 1 }, { name: `${prefix}_delivered_retention` });
    await db.collection(collection).createIndex({ status: 1, deadLetteredAt: 1 }, { name: `${prefix}_dead_letter_retention` });
    await db.collection(collection).createIndex({ replayedAt: -1, replayCount: 1 }, { sparse: true, name: `${prefix}_replay_history` });
  }
}

export async function down({ db }) {
  for (const [collection, names] of [
    ['workflow_outbox', [
      'workflow_outbox_stalled_leases',
      'workflow_outbox_delivered_retention',
      'workflow_outbox_dead_letter_retention',
      'workflow_outbox_replay_history',
    ]],
    ['fpl_identity_outbox', [
      'fpl_identity_outbox_stalled_leases',
      'fpl_identity_outbox_delivered_retention',
      'fpl_identity_outbox_dead_letter_retention',
      'fpl_identity_outbox_replay_history',
    ]],
  ]) {
    for (const name of names) {
      try { await db.collection(collection).dropIndex(name); }
      catch (error) { if (error?.code !== 27 && error?.codeName !== 'IndexNotFound') throw error; }
    }
  }
  for (const collection of ['fpl_notification_operations_audit', 'fpl_notification_workers']) {
    try { await db.collection(collection).drop(); }
    catch (error) { if (error?.code !== 26 && error?.codeName !== 'NamespaceNotFound') throw error; }
  }
}

export default { up, down };
