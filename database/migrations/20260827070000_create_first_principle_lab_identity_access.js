'use strict';

const COLLECTIONS = [
  'fpl_people', 'fpl_user_accounts', 'fpl_organizations', 'fpl_organization_memberships',
  'fpl_identity_sessions', 'fpl_governance_exceptions', 'fpl_identity_audit',
  'fpl_identity_outbox', 'fpl_publication_projection_manifests',
];

async function ensureCollection(db, name) {
  try { await db.createCollection?.(name); }
  catch (error) { if (error?.code !== 48 && error?.codeName !== 'NamespaceExists') throw error; }
  return db.collection(name);
}

export async function up({ db }) {
  for (const name of COLLECTIONS) await ensureCollection(db, name);

  await db.collection('fpl_people').createIndex({ id: 1 }, { unique: true, name: 'fpl_people_id' });
  await db.collection('fpl_user_accounts').createIndex({ id: 1 }, { unique: true, name: 'fpl_accounts_id' });
  await db.collection('fpl_user_accounts').createIndex({ normalizedEmail: 1 }, { unique: true, name: 'fpl_accounts_email' });
  await db.collection('fpl_organizations').createIndex({ id: 1 }, { unique: true, name: 'fpl_organizations_id' });
  await db.collection('fpl_organizations').createIndex({ slug: 1 }, { unique: true, name: 'fpl_organizations_slug' });
  await db.collection('fpl_organization_memberships').createIndex({ id: 1 }, { unique: true, name: 'fpl_memberships_id' });
  await db.collection('fpl_organization_memberships').createIndex({ organizationId: 1, accountId: 1 }, { unique: true, name: 'fpl_memberships_org_account' });
  await db.collection('fpl_identity_sessions').createIndex({ id: 1 }, { unique: true, name: 'fpl_sessions_id' });
  await db.collection('fpl_identity_sessions').createIndex({ accountId: 1, status: 1, createdAt: -1 }, { name: 'fpl_sessions_account_status' });
  await db.collection('fpl_identity_sessions').createIndex({ absoluteExpiresAt: 1 }, { name: 'fpl_sessions_absolute_expiry' });
  await db.collection('fpl_governance_exceptions').createIndex({ id: 1 }, { unique: true, name: 'fpl_governance_exception_id' });
  await db.collection('fpl_governance_exceptions').createIndex({ instanceId: 1, status: 1, expiresAt: 1 }, { name: 'fpl_governance_exception_instance' });
  await db.collection('fpl_identity_audit').createIndex({ id: 1 }, { unique: true, name: 'fpl_identity_audit_id' });
  await db.collection('fpl_identity_audit').createIndex({ organizationId: 1, occurredAt: 1 }, { name: 'fpl_identity_audit_org_time' });
  await db.collection('fpl_identity_outbox').createIndex({ id: 1 }, { unique: true, name: 'fpl_identity_outbox_id' });
  await db.collection('fpl_identity_outbox').createIndex({ status: 1, createdAt: 1 }, { name: 'fpl_identity_outbox_delivery' });
  await db.collection('fpl_publication_projection_manifests').createIndex({ id: 1 }, { unique: true, name: 'fpl_projection_id' });
  await db.collection('fpl_publication_projection_manifests').createIndex({ subjectId: 1, subjectRevisionId: 1 }, { unique: true, name: 'fpl_projection_subject_revision' });
}

export async function down({ db }) {
  for (const name of [...COLLECTIONS].reverse()) {
    try { await db.collection(name).drop(); }
    catch (error) { if (error?.codeName !== 'NamespaceNotFound' && error?.code !== 26) throw error; }
  }
}

export default { up, down };
