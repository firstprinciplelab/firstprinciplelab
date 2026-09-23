'use strict';

const NAMES = Object.freeze({
  versions: 'fpl_file_versions',
  grants: 'fpl_file_grants',
  downloads: 'fpl_file_download_intents',
  handoffs: 'fpl_studio_handoffs',
  outbox: 'fpl_file_outbox',
  workers: 'fpl_file_workers',
  operationsAudit: 'fpl_file_operations_audit',
  storageSnapshots: 'fpl_file_storage_snapshots',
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

async function createIndex(collection, key, options) {
  try { return await collection.createIndex(key, options); }
  catch (error) {
    if (error?.codeName === 'IndexOptionsConflict' || error?.code === 85) return options.name;
    throw error;
  }
}

export async function up(database) {
  const versions = await ensure(database, NAMES.versions);
  await createIndex(versions, { storageKey: 1, id: 1, bytes: 1 }, {
    sparse: true,
    name: 'fpl_file_storage_reconciliation',
  });
  await createIndex(versions, { quarantineKey: 1, state: 1, updatedAt: 1 }, {
    sparse: true,
    name: 'fpl_file_quarantine_reconciliation',
  });

  const grants = await ensure(database, NAMES.grants);
  await createIndex(grants, { versionId: 1, organizationId: 1, revokedAt: 1, expiresAt: 1 }, {
    name: 'fpl_file_grant_download_recheck',
  });

  const downloads = await ensure(database, NAMES.downloads);
  await createIndex(downloads, {
    id: 1, actorId: 1, organizationId: 1, sessionId: 1, expiresAt: 1,
  }, { name: 'fpl_file_download_runtime_authority' });
  await createIndex(downloads, { versionId: 1, consumedAt: -1 }, {
    sparse: true,
    name: 'fpl_file_download_version_timeline',
  });

  const handoffs = await ensure(database, NAMES.handoffs);
  await createIndex(handoffs, {
    generatedVersionId: 1, manifestFingerprint: 1, archiveSha256: 1,
  }, { sparse: true, name: 'fpl_handoff_integrity_authority' });

  const outbox = await ensure(database, NAMES.outbox);
  await createIndex(outbox, {
    status: 1, leaseExpiresAt: 1, nextAttemptAt: 1, fence: 1, createdAt: 1,
  }, { name: 'fpl_file_outbox_reclaim' });
  await createIndex(outbox, { status: 1, deadLetteredAt: -1, replayCount: 1 }, {
    sparse: true,
    name: 'fpl_file_outbox_dead_letter_operations',
  });
  await createIndex(outbox, { owner: 1, fence: 1, status: 1 }, {
    sparse: true,
    name: 'fpl_file_outbox_owner_fence_strict',
  });

  const workers = await ensure(database, NAMES.workers);
  await createIndex(workers, { id: 1 }, { unique: true, name: 'fpl_file_worker_id_unique' });
  await createIndex(workers, { expiresAt: 1 }, {
    expireAfterSeconds: 0,
    name: 'fpl_file_worker_expiry',
  });
  await createIndex(workers, { state: 1, updatedAt: -1 }, {
    name: 'fpl_file_worker_state_timeline',
  });

  const operationsAudit = await ensure(database, NAMES.operationsAudit);
  await createIndex(operationsAudit, { id: 1 }, {
    unique: true,
    name: 'fpl_file_operations_audit_id_unique',
  });
  await createIndex(operationsAudit, { action: 1, createdAt: -1 }, {
    name: 'fpl_file_operations_action_timeline',
  });
  await createIndex(operationsAudit, {
    actorId: 1, organizationId: 1, createdAt: -1,
  }, { sparse: true, name: 'fpl_file_operations_actor_timeline' });
  await createIndex(operationsAudit, {
    resourceType: 1, resourceId: 1, createdAt: -1,
  }, { sparse: true, name: 'fpl_file_operations_resource_timeline' });

  const snapshots = await ensure(database, NAMES.storageSnapshots);
  await createIndex(snapshots, { id: 1 }, {
    unique: true,
    name: 'fpl_file_storage_snapshot_id_unique',
  });
  await createIndex(snapshots, { createdAt: -1 }, {
    name: 'fpl_file_storage_snapshot_timeline',
  });
  await createIndex(snapshots, { status: 1, createdAt: -1 }, {
    name: 'fpl_file_storage_snapshot_status',
  });
  await createIndex(snapshots, { fingerprint: 1 }, {
    unique: true,
    sparse: true,
    name: 'fpl_file_storage_snapshot_fingerprint',
  });
}

export async function down(database) {
  for (const name of [NAMES.storageSnapshots, NAMES.operationsAudit, NAMES.workers]) {
    try { await database.collection(name).drop(); }
    catch (error) {
      if (error?.code !== 26 && error?.codeName !== 'NamespaceNotFound') throw error;
    }
  }

  const indexes = {
    [NAMES.versions]: ['fpl_file_storage_reconciliation', 'fpl_file_quarantine_reconciliation'],
    [NAMES.grants]: ['fpl_file_grant_download_recheck'],
    [NAMES.downloads]: ['fpl_file_download_runtime_authority', 'fpl_file_download_version_timeline'],
    [NAMES.handoffs]: ['fpl_handoff_integrity_authority'],
    [NAMES.outbox]: [
      'fpl_file_outbox_reclaim',
      'fpl_file_outbox_dead_letter_operations',
      'fpl_file_outbox_owner_fence_strict',
    ],
  };
  for (const [collectionName, names] of Object.entries(indexes)) {
    for (const name of names) {
      try { await database.collection(collectionName).dropIndex(name); }
      catch (error) {
        if (error?.code !== 27 && error?.codeName !== 'IndexNotFound') throw error;
      }
    }
  }
}

export default { up, down };
