'use strict';

async function ensureCollection(database, name) {
  const existing = await database.listCollections?.({ name })?.toArray?.();
  if (!existing?.length) {
    try { await database.createCollection(name); } catch (error) {
      if (error?.codeName !== 'NamespaceExists' && error?.code !== 48) throw error;
    }
  }
  return database.collection(name);
}

export async function up(database) {
  const records = await ensureCollection(database, 'fpl_studio_records');
  await records.createIndex(
    {
      engagementId: 1,
      clientOrganizationId: 1,
      createdBy: 1,
      'data.action': 1,
      'data.idempotencyKey': 1,
    },
    {
      unique: true,
      sparse: true,
      name: 'studio_client_action_idempotency',
    },
  );
  await records.createIndex(
    { engagementId: 1, clientOrganizationId: 1, visibility: 1, createdAt: 1 },
    { name: 'studio_client_action_timeline' },
  );

  const audit = await ensureCollection(database, 'fpl_studio_audit');
  await audit.createIndex(
    { engagementId: 1, clientOrganizationId: 1, visibility: 1, at: 1 },
    { name: 'studio_client_audit_timeline' },
  );
  await audit.createIndex(
    { engagementId: 1, idempotencyKey: 1, action: 1 },
    { sparse: true, name: 'studio_audit_idempotency' },
  );

  const outbox = await ensureCollection(database, 'fpl_studio_outbox');
  await outbox.createIndex(
    { status: 1, nextAttemptAt: 1, leaseExpiresAt: 1, createdAt: 1 },
    { name: 'studio_outbox_claim' },
  );
  await outbox.createIndex(
    { aggregateId: 1, event: 1, createdAt: 1 },
    { name: 'studio_outbox_aggregate_event' },
  );

  const projections = await ensureCollection(database, 'fpl_studio_client_projections');
  await projections.createIndex(
    { 'engagement.clientOrganizationId': 1, fingerprint: 1 },
    { name: 'studio_client_projection_integrity' },
  );
  await projections.createIndex(
    { 'engagement.clientOrganizationId': 1, 'engagement.id': 1 },
    { name: 'studio_client_projection_isolation' },
  );
}

export async function down(database) {
  const indexes = {
    fpl_studio_records: ['studio_client_action_idempotency', 'studio_client_action_timeline'],
    fpl_studio_audit: ['studio_client_audit_timeline', 'studio_audit_idempotency'],
    fpl_studio_outbox: ['studio_outbox_claim', 'studio_outbox_aggregate_event'],
    fpl_studio_client_projections: ['studio_client_projection_integrity', 'studio_client_projection_isolation'],
  };
  for (const [collectionName, names] of Object.entries(indexes)) {
    const target = database.collection(collectionName);
    for (const name of names) {
      try { await target.dropIndex(name); } catch (error) {
        if (error?.codeName !== 'IndexNotFound' && error?.code !== 27) throw error;
      }
    }
  }
}

export default { up, down };
