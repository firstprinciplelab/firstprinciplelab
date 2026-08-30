'use strict';

const COLLECTIONS = Object.freeze([
  'fpl_studio_engagements',
  'fpl_studio_records',
  'fpl_studio_audit',
  'fpl_studio_outbox',
  'fpl_studio_client_projections',
]);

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
  const engagements = await ensureCollection(database, COLLECTIONS[0]);
  await engagements.createIndex({ id: 1 }, { unique: true, name: 'studio_engagement_id_unique' });
  await engagements.createIndex(
    { organizationId: 1, updatedAt: -1 },
    { name: 'studio_institution_timeline' },
  );
  await engagements.createIndex(
    { clientOrganizationId: 1, updatedAt: -1 },
    { name: 'studio_client_timeline' },
  );
  await engagements.createIndex(
    { clientOrganizationId: 1, id: 1 },
    { unique: true, name: 'studio_client_engagement_unique' },
  );

  const records = await ensureCollection(database, COLLECTIONS[1]);
  await records.createIndex({ id: 1 }, { unique: true, name: 'studio_record_id_unique' });
  await records.createIndex(
    { engagementId: 1, type: 1, createdAt: 1 },
    { name: 'studio_record_timeline' },
  );
  await records.createIndex(
    { clientOrganizationId: 1, engagementId: 1, visibility: 1, createdAt: 1 },
    { name: 'studio_client_visible_records' },
  );

  const audit = await ensureCollection(database, COLLECTIONS[2]);
  await audit.createIndex({ id: 1 }, { unique: true, name: 'studio_audit_id_unique' });
  await audit.createIndex(
    { engagementId: 1, at: 1 },
    { name: 'studio_audit_timeline' },
  );

  const outbox = await ensureCollection(database, COLLECTIONS[3]);
  await outbox.createIndex({ id: 1 }, { unique: true, name: 'studio_outbox_id_unique' });
  await outbox.createIndex(
    { status: 1, nextAttemptAt: 1, leaseExpiresAt: 1 },
    { name: 'studio_outbox_claim' },
  );

  const projections = await ensureCollection(database, COLLECTIONS[4]);
  await projections.createIndex(
    { 'engagement.id': 1 },
    { unique: true, name: 'studio_client_projection_engagement_unique' },
  );
  await projections.createIndex(
    { 'engagement.clientOrganizationId': 1, 'engagement.updatedAt': -1 },
    { name: 'studio_client_projection_timeline' },
  );
}

export async function down(database) {
  for (const name of [...COLLECTIONS].reverse()) {
    try { await database.collection(name).drop(); } catch (error) {
      if (error?.codeName !== 'NamespaceNotFound' && error?.code !== 26) throw error;
    }
  }
}

export default { up, down };
