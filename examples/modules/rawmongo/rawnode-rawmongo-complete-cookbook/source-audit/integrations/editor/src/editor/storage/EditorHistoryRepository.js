'use strict';

export class EditorHistoryRepository {
  async findOperation(_operationId, _options = {}) { return null; }
  async reserveOperation(_record, _options = {}) { return null; }
  async claimOperation(_operationId, _claim = {}, _options = {}) { return null; }
  async completeOperation(_operationId, _patch, _options = {}) { return null; }
  async markOperationFailed(_operationId, _patch, _options = {}) { return null; }
  async saveOperation(record, options = {}) { return this.reserveOperation(record, options); }
  async saveRevision(_document, _metadata = {}, _options = {}) { return null; }
  async listOperations(_documentId, _options = {}) { return []; }
  async operationsSince(_documentId, _version, _options = {}) { return []; }
  async listRevisions(_documentId, _options = {}) { return []; }
  async findRevision(_documentId, _version, _options = {}) { return null; }
  async health() { return { ok: true, driver: this.constructor.name }; }
}
