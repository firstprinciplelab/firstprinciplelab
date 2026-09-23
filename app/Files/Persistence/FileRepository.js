'use strict';

export default class FileRepository {
  async withTransaction(callback) { return callback(this); }
  async createAsset() { throw new Error('createAsset() is not implemented.'); }
  async getAsset() { throw new Error('getAsset() is not implemented.'); }
  async updateAsset() { throw new Error('updateAsset() is not implemented.'); }
  async listAssets() { throw new Error('listAssets() is not implemented.'); }
  async createVersion() { throw new Error('createVersion() is not implemented.'); }
  async getVersion() { throw new Error('getVersion() is not implemented.'); }
  async getVersionByStorageKey() { throw new Error('getVersionByStorageKey() is not implemented.'); }
  async updateVersion() { throw new Error('updateVersion() is not implemented.'); }
  async listVersions() { throw new Error('listVersions() is not implemented.'); }
  async listVersionStorageReferences() { throw new Error('listVersionStorageReferences() is not implemented.'); }
  async claimUploadIntent() { throw new Error('claimUploadIntent() is not implemented.'); }
  async releaseUploadClaim() { throw new Error('releaseUploadClaim() is not implemented.'); }
  async createGrant() { throw new Error('createGrant() is not implemented.'); }
  async listGrants() { throw new Error('listGrants() is not implemented.'); }
  async findActiveGrant() { throw new Error('findActiveGrant() is not implemented.'); }
  async revokeGrant() { throw new Error('revokeGrant() is not implemented.'); }
  async createDownloadIntent() { throw new Error('createDownloadIntent() is not implemented.'); }
  async consumeDownloadIntent() { throw new Error('consumeDownloadIntent() is not implemented.'); }
  async createAcknowledgement() { throw new Error('createAcknowledgement() is not implemented.'); }
  async findAcknowledgement() { throw new Error('findAcknowledgement() is not implemented.'); }
  async listAcknowledgements() { throw new Error('listAcknowledgements() is not implemented.'); }
  async createHandoff() { throw new Error('createHandoff() is not implemented.'); }
  async getHandoff() { throw new Error('getHandoff() is not implemented.'); }
  async updateHandoff() { throw new Error('updateHandoff() is not implemented.'); }
  async listHandoffs() { throw new Error('listHandoffs() is not implemented.'); }
  async appendAudit() { throw new Error('appendAudit() is not implemented.'); }
  async listAudit() { throw new Error('listAudit() is not implemented.'); }
  async appendOutbox() { throw new Error('appendOutbox() is not implemented.'); }
  async claimOutbox() { throw new Error('claimOutbox() is not implemented.'); }
  async renewOutboxLease() { throw new Error('renewOutboxLease() is not implemented.'); }
  async completeOutbox() { throw new Error('completeOutbox() is not implemented.'); }
  async retryOutbox() { throw new Error('retryOutbox() is not implemented.'); }
  async deadLetterOutbox() { throw new Error('deadLetterOutbox() is not implemented.'); }
  async listOutbox() { throw new Error('listOutbox() is not implemented.'); }
  async listDeadLetters() { throw new Error('listDeadLetters() is not implemented.'); }
  async replayDeadLetter() { throw new Error('replayDeadLetter() is not implemented.'); }
  async outboxDiagnostics() { throw new Error('outboxDiagnostics() is not implemented.'); }
  async upsertWorkerHeartbeat() { throw new Error('upsertWorkerHeartbeat() is not implemented.'); }
  async listWorkerHeartbeats() { throw new Error('listWorkerHeartbeats() is not implemented.'); }
  async appendOperationsAudit() { throw new Error('appendOperationsAudit() is not implemented.'); }
  async listOperationsAudit() { throw new Error('listOperationsAudit() is not implemented.'); }
  async saveStorageSnapshot() { throw new Error('saveStorageSnapshot() is not implemented.'); }
  async getStorageSnapshot() { throw new Error('getStorageSnapshot() is not implemented.'); }
  async listStorageSnapshots() { throw new Error('listStorageSnapshots() is not implemented.'); }
  async diagnostics() { return {}; }
}
