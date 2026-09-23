'use strict';

import { sha256, canonicalJson, stableId } from '../Support/canonical.js';

export class FileRecoveryReadinessService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.store = options.store;
    this.reconciler = options.reconciler;
  }

  async snapshot(options = {}) {
    const [diagnostics, storage, reconciliation] = await Promise.all([
      this.repository.diagnostics(),
      this.store.probe(),
      this.reconciler.inspect(),
    ]);
    const body = {
      generatedAt: new Date().toISOString(),
      metadata: diagnostics,
      storage,
      reconciliation: {
        status: reconciliation.status,
        counts: reconciliation.inventory.counts,
        fingerprint: reconciliation.inventory.fingerprint,
      },
      requirements: {
        metadataBackup: true,
        byteBackup: true,
        quarantinePolicy: true,
        isolatedRestore: true,
        postRestoreReconciliation: true,
      },
    };
    const result = Object.freeze({ ...body, fingerprint: sha256(canonicalJson(body)) });
    if (options.persist === true) {
      await this.repository.saveStorageSnapshot({
        id: stableId('fpl-file-storage-snapshot', result.fingerprint),
        status: reconciliation.status,
        fingerprint: result.fingerprint,
        body: result,
        createdAt: result.generatedAt,
      });
    }
    return result;
  }
}

export default FileRecoveryReadinessService;
