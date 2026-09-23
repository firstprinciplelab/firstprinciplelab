'use strict';

const NAMES = Object.freeze({
  assets: 'fpl_file_assets',
  versions: 'fpl_file_versions',
  grants: 'fpl_file_grants',
  downloadIntents: 'fpl_file_download_intents',
  acknowledgements: 'fpl_file_acknowledgements',
  handoffs: 'fpl_studio_handoffs',
  audit: 'fpl_file_audit',
  outbox: 'fpl_file_outbox',
});

async function ensure(database, name) {
  const existing = await database.listCollections?.({ name })?.toArray?.();
  if (!existing?.length) {
    try { await database.createCollection(name); }
    catch (error) {
      if (error?.code !== 48 && error?.codeName !== 'NamespaceExists') throw error;
    }
  }
  return database.collection(name);
}

export async function up(database) {
  const assets = await ensure(database, NAMES.assets);
  await assets.createIndex({ id: 1 }, { unique: true, name: 'fpl_file_asset_id_unique' });
  await assets.createIndex(
    { organizationId: 1, scopeType: 1, scopeId: 1, updatedAt: -1 },
    { name: 'fpl_file_asset_scope_timeline' },
  );
  await assets.createIndex(
    { clientOrganizationId: 1, scopeId: 1, status: 1, updatedAt: -1 },
    { sparse: true, name: 'fpl_file_asset_client_timeline' },
  );
  await assets.createIndex(
    { currentVersionId: 1 },
    { sparse: true, name: 'fpl_file_asset_current_version' },
  );
  await assets.createIndex(
    { status: 1, retentionUntil: 1 },
    { sparse: true, name: 'fpl_file_asset_retention_due' },
  );

  const versions = await ensure(database, NAMES.versions);
  await versions.createIndex({ id: 1 }, { unique: true, name: 'fpl_file_version_id_unique' });
  await versions.createIndex(
    { assetId: 1, sequence: 1 },
    { unique: true, name: 'fpl_file_version_sequence_unique' },
  );
  await versions.createIndex(
    { workflowInstanceId: 1 },
    { unique: true, name: 'fpl_file_version_workflow_unique' },
  );
  await versions.createIndex(
    { assetId: 1, state: 1, updatedAt: -1 },
    { name: 'fpl_file_version_state_timeline' },
  );
  await versions.createIndex(
    { uploadTokenDigest: 1 },
    { sparse: true, name: 'fpl_file_upload_token_digest' },
  );
  await versions.createIndex(
    { uploadClaimId: 1, uploadClaimedAt: 1 },
    { sparse: true, name: 'fpl_file_upload_claim' },
  );
  await versions.createIndex(
    { sha256: 1, bytes: 1 },
    { sparse: true, name: 'fpl_file_integrity_lookup' },
  );
  await versions.createIndex(
    { storageKey: 1 },
    { sparse: true, name: 'fpl_file_storage_key' },
  );

  const grants = await ensure(database, NAMES.grants);
  await grants.createIndex({ id: 1 }, { unique: true, name: 'fpl_file_grant_id_unique' });
  await grants.createIndex(
    { versionId: 1, subjectType: 1, subjectId: 1, revokedAt: 1 },
    { name: 'fpl_file_grant_subject_lookup' },
  );
  await grants.createIndex(
    { subjectId: 1, expiresAt: 1 },
    { sparse: true, name: 'fpl_file_grant_expiry' },
  );

  const downloads = await ensure(database, NAMES.downloadIntents);
  await downloads.createIndex({ id: 1 }, { unique: true, name: 'fpl_file_download_id_unique' });
  await downloads.createIndex(
    { tokenDigest: 1 },
    { unique: true, name: 'fpl_file_download_token_unique' },
  );
  await downloads.createIndex(
    { expiresAt: 1 },
    { name: 'fpl_file_download_expiry' },
  );
  await downloads.createIndex(
    { actorId: 1, organizationId: 1, sessionId: 1, createdAt: -1 },
    { name: 'fpl_file_download_actor_timeline' },
  );

  const acknowledgements = await ensure(database, NAMES.acknowledgements);
  await acknowledgements.createIndex(
    { id: 1 },
    { unique: true, name: 'fpl_file_acknowledgement_id_unique' },
  );
  await acknowledgements.createIndex(
    { versionId: 1, actorId: 1, idempotencyKey: 1 },
    { unique: true, name: 'fpl_file_acknowledgement_idempotency' },
  );
  await acknowledgements.createIndex(
    { organizationId: 1, createdAt: -1 },
    { name: 'fpl_file_acknowledgement_timeline' },
  );

  const handoffs = await ensure(database, NAMES.handoffs);
  await handoffs.createIndex({ id: 1 }, { unique: true, name: 'fpl_handoff_id_unique' });
  await handoffs.createIndex(
    { engagementId: 1, idempotencyKey: 1 },
    { unique: true, sparse: true, name: 'fpl_handoff_idempotency' },
  );
  await handoffs.createIndex(
    { engagementId: 1, state: 1, updatedAt: -1 },
    { name: 'fpl_handoff_engagement_timeline' },
  );
  await handoffs.createIndex(
    { generatedVersionId: 1 },
    { sparse: true, name: 'fpl_handoff_generated_version' },
  );

  const audit = await ensure(database, NAMES.audit);
  await audit.createIndex({ id: 1 }, { unique: true, name: 'fpl_file_audit_id_unique' });
  await audit.createIndex(
    { engagementId: 1, createdAt: 1 },
    { name: 'fpl_file_audit_engagement_timeline' },
  );
  await audit.createIndex(
    { assetId: 1, versionId: 1, createdAt: 1 },
    { sparse: true, name: 'fpl_file_audit_version_timeline' },
  );
  await audit.createIndex(
    { organizationId: 1, action: 1, createdAt: -1 },
    { name: 'fpl_file_audit_organization_action' },
  );

  const outbox = await ensure(database, NAMES.outbox);
  await outbox.createIndex({ id: 1 }, { unique: true, name: 'fpl_file_outbox_id_unique' });
  await outbox.createIndex(
    { status: 1, nextAttemptAt: 1, leaseExpiresAt: 1, createdAt: 1 },
    { name: 'fpl_file_outbox_claim' },
  );
  await outbox.createIndex(
    { status: 1, owner: 1, fence: 1 },
    { name: 'fpl_file_outbox_owner_fence' },
  );
  await outbox.createIndex(
    { aggregateType: 1, aggregateId: 1, createdAt: -1 },
    { name: 'fpl_file_outbox_aggregate' },
  );
  await outbox.createIndex(
    { status: 1, updatedAt: -1 },
    { name: 'fpl_file_outbox_status_timeline' },
  );
}

export async function down(database) {
  for (const name of Object.values(NAMES).reverse()) {
    try { await database.collection(name).drop(); }
    catch (error) {
      if (error?.code !== 26 && error?.codeName !== 'NamespaceNotFound') throw error;
    }
  }
}

export default { up, down };
