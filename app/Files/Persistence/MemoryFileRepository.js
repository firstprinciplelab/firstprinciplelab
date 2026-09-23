'use strict';

import FileRepository from './FileRepository.js';
import { clone } from '../Support/canonical.js';
import {
  FileConflictError, FileLeaseError, FileNotFoundError,
} from '../Errors/FileErrors.js';

const TABLES = Object.freeze([
  'assets', 'versions', 'grants', 'downloadIntents', 'acknowledgements',
  'handoffs', 'audit', 'outbox', 'workers', 'operationsAudit', 'storageSnapshots',
]);

function nowValue(input = null) { return input ? new Date(input) : new Date(); }
function dateValue(value) { return value ? new Date(value).getTime() : 0; }

export class MemoryFileRepository extends FileRepository {
  constructor(options = {}) {
    super();
    this.clock = options.clock || (() => new Date());
    this.maps = Object.fromEntries(TABLES.map((name) => [name, new Map()]));
    this.tail = Promise.resolve();
  }

  async withTransaction(callback) {
    const previous = this.tail;
    let release;
    this.tail = new Promise((resolve) => { release = resolve; });
    await previous;
    const before = this.cloneMaps();
    try { return await callback(this); }
    catch (error) { this.maps = before; throw error; }
    finally { release(); }
  }

  async createAsset(value) { return this.insert('assets', value); }
  async getAsset(id) { return this.get('assets', id); }
  async updateAsset(id, expectedVersion, patch) {
    return this.compareAndSet('assets', id, expectedVersion, patch, 'version');
  }

  async listAssets(query = {}) {
    return [...this.maps.assets.values()]
      .filter((value) => match(value, query))
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .map(clone);
  }

  async createVersion(value) { return this.insert('versions', value); }
  async getVersion(id) { return this.get('versions', id); }
  async getVersionByStorageKey(storageKey) {
    return [...this.maps.versions.values()].find((value) => value.storageKey === String(storageKey)) || null;
  }
  async updateVersion(id, expectedVersion, patch) {
    return this.compareAndSet('versions', id, expectedVersion, patch, 'recordVersion');
  }
  async listVersions(assetId) {
    return [...this.maps.versions.values()]
      .filter((value) => value.assetId === String(assetId))
      .sort((a, b) => Number(a.sequence) - Number(b.sequence))
      .map(clone);
  }
  async listVersionStorageReferences(options = {}) {
    const limit = Math.max(1, Number(options.limit || 100_000));
    return [...this.maps.versions.values()]
      .slice(0, limit)
      .map((value) => clone({
        id: value.id,
        assetId: value.assetId,
        state: value.state,
        bytes: value.bytes,
        sha256: value.sha256,
        storageKey: value.storageKey || null,
        quarantineKey: value.quarantineKey || null,
        updatedAt: value.updatedAt || null,
      }));
  }

  async claimUploadIntent(versionId, tokenDigest, claim = {}, options = {}) {
    const value = this.maps.versions.get(String(versionId));
    if (!value) throw new FileNotFoundError('File upload intent was not found.');
    const now = nowValue(options.now || this.clock());
    const claimedAt = dateValue(value.uploadClaimedAt);
    const staleBefore = now.getTime() - Number(options.claimTtlMs || 15 * 60 * 1000);
    if (value.uploadTokenDigest !== tokenDigest || value.uploadTokenUsedAt) {
      throw new FileConflictError('The upload intent is no longer available.');
    }
    if (claimedAt && claimedAt > staleBefore && value.uploadClaimId !== claim.id) {
      throw new FileConflictError('The upload intent is already claimed.');
    }
    const next = {
      ...value,
      uploadClaimId: claim.id,
      uploadClaimedAt: now.toISOString(),
      recordVersion: Number(value.recordVersion) + 1,
      updatedAt: now.toISOString(),
    };
    this.maps.versions.set(value.id, next);
    return clone(next);
  }

  async releaseUploadClaim(versionId, claimId) {
    const value = this.maps.versions.get(String(versionId));
    if (!value || value.uploadClaimId !== claimId || value.uploadTokenUsedAt) return false;
    this.maps.versions.set(value.id, {
      ...value,
      uploadClaimId: null,
      uploadClaimedAt: null,
      recordVersion: Number(value.recordVersion) + 1,
      updatedAt: this.clock().toISOString(),
    });
    return true;
  }

  async createGrant(value) { return this.insert('grants', value, { existing: true }); }
  async listGrants(query = {}) {
    return [...this.maps.grants.values()].filter((value) => match(value, query)).map(clone);
  }
  async findActiveGrant(query = {}, now = this.clock()) {
    return (await this.listGrants(query)).find((value) => (
      !value.revokedAt && (!value.expiresAt || dateValue(value.expiresAt) > now.getTime())
    )) || null;
  }
  async revokeGrant(id, actorId, reason = null) {
    const value = this.maps.grants.get(String(id));
    if (!value) return null;
    if (value.revokedAt) return clone(value);
    const next = { ...value, revokedAt: this.clock().toISOString(), revokedBy: actorId, reason };
    this.maps.grants.set(value.id, next);
    return clone(next);
  }

  async createDownloadIntent(value) { return this.insert('downloadIntents', value); }
  async consumeDownloadIntent(id, context = {}) {
    const value = this.maps.downloadIntents.get(String(id));
    const now = nowValue(context.now || this.clock());
    if (!value || value.revokedAt || dateValue(value.expiresAt) <= now.getTime()) {
      throw new FileNotFoundError('Download intent is unavailable.');
    }
    for (const key of ['tokenDigest', 'actorId', 'organizationId', 'sessionId', 'versionId']) {
      if (context[key] != null && String(value[key]) !== String(context[key])) {
        throw new FileNotFoundError('Download intent is unavailable.');
      }
    }
    if (Number(value.uses) >= Number(value.maxUses)) throw new FileNotFoundError('Download intent is exhausted.');
    const next = { ...value, uses: Number(value.uses) + 1, lastUsedAt: now.toISOString() };
    this.maps.downloadIntents.set(value.id, next);
    return clone(next);
  }

  async createAcknowledgement(value) { return this.insert('acknowledgements', value, { existing: true }); }
  async findAcknowledgement(query = {}) {
    return [...this.maps.acknowledgements.values()].find((value) => match(value, query)) || null;
  }
  async listAcknowledgements(query = {}) {
    return [...this.maps.acknowledgements.values()].filter((value) => match(value, query)).map(clone);
  }

  async createHandoff(value) { return this.insert('handoffs', value); }
  async getHandoff(id) { return this.get('handoffs', id); }
  async updateHandoff(id, expectedVersion, patch) {
    return this.compareAndSet('handoffs', id, expectedVersion, patch, 'version');
  }
  async listHandoffs(query = {}) {
    return [...this.maps.handoffs.values()].filter((value) => match(value, query)).map(clone);
  }

  async appendAudit(value) { return this.insert('audit', value, { existing: true }); }
  async listAudit(query = {}) {
    return [...this.maps.audit.values()]
      .filter((value) => match(value, query))
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .map(clone);
  }

  async appendOutbox(value) { return this.insert('outbox', value, { existing: true }); }

  async claimOutbox(options = {}) {
    const now = nowValue(options.now || this.clock());
    const owner = String(options.owner || 'worker');
    const limit = Math.max(1, Number(options.limit || 10));
    const leaseMs = Math.max(1000, Number(options.leaseMs || 60_000));
    const candidates = [...this.maps.outbox.values()]
      .filter((value) => {
        const available = ['PENDING', 'RETRY'].includes(value.status)
          && dateValue(value.nextAttemptAt || value.createdAt) <= now.getTime()
          && (!value.leaseExpiresAt || dateValue(value.leaseExpiresAt) <= now.getTime());
        const expiredProcessing = value.status === 'PROCESSING'
          && value.leaseExpiresAt
          && dateValue(value.leaseExpiresAt) <= now.getTime();
        return available || expiredProcessing;
      })
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .slice(0, limit);
    return candidates.map((value) => {
      const next = {
        ...value,
        status: 'PROCESSING',
        owner,
        fence: Number(value.fence || 0) + 1,
        claimedAt: now.toISOString(),
        leaseExpiresAt: new Date(now.getTime() + leaseMs).toISOString(),
        updatedAt: now.toISOString(),
      };
      this.maps.outbox.set(value.id, next);
      return clone(next);
    });
  }

  async renewOutboxLease(id, owner, fence, leaseMs, now = this.clock()) {
    return this.withOwnedOutbox(id, owner, fence, (value) => ({
      ...value,
      leaseExpiresAt: new Date(new Date(now).getTime() + Number(leaseMs)).toISOString(),
      updatedAt: new Date(now).toISOString(),
    }));
  }
  async completeOutbox(id, owner, fence, now = this.clock()) {
    return this.withOwnedOutbox(id, owner, fence, (value) => ({
      ...value, status: 'DELIVERED', deliveredAt: new Date(now).toISOString(),
      owner: null, leaseExpiresAt: null, updatedAt: new Date(now).toISOString(),
    }));
  }
  async retryOutbox(id, owner, fence, error, nextAttemptAt, now = this.clock()) {
    return this.withOwnedOutbox(id, owner, fence, (value) => ({
      ...value, status: 'RETRY', attempts: Number(value.attempts || 0) + 1,
      error: safeError(error), nextAttemptAt: new Date(nextAttemptAt).toISOString(),
      owner: null, leaseExpiresAt: null, updatedAt: new Date(now).toISOString(),
    }));
  }
  async deadLetterOutbox(id, owner, fence, error, now = this.clock()) {
    return this.withOwnedOutbox(id, owner, fence, (value) => ({
      ...value, status: 'DEAD_LETTER', attempts: Number(value.attempts || 0) + 1,
      error: safeError(error), deadLetteredAt: new Date(now).toISOString(),
      owner: null, leaseExpiresAt: null, updatedAt: new Date(now).toISOString(),
    }));
  }
  async listOutbox(query = {}) {
    return [...this.maps.outbox.values()].filter((value) => match(value, query)).map(clone);
  }
  async listDeadLetters(options = {}) {
    const limit = Math.max(1, Number(options.limit || 100));
    return [...this.maps.outbox.values()]
      .filter((value) => value.status === 'DEAD_LETTER')
      .sort((a, b) => String(b.deadLetteredAt || b.updatedAt).localeCompare(String(a.deadLetteredAt || a.updatedAt)))
      .slice(0, limit)
      .map(clone);
  }
  async replayDeadLetter(id, expectedUpdatedAt, actorId, reason, options = {}) {
    const value = this.maps.outbox.get(String(id));
    if (!value || value.status !== 'DEAD_LETTER') throw new FileNotFoundError();
    if (String(value.updatedAt) !== String(expectedUpdatedAt)) throw new FileConflictError('Dead letter changed before replay.');
    const replayCount = Number(value.replayCount || 0) + 1;
    if (replayCount > Number(options.maxReplays || 3)) throw new FileConflictError('Dead-letter replay limit reached.');
    const now = this.clock().toISOString();
    const next = {
      ...value,
      status: 'RETRY',
      attempts: 0,
      replayCount,
      replayedBy: actorId,
      replayReason: reason,
      replayedAt: now,
      nextAttemptAt: now,
      owner: null,
      leaseExpiresAt: null,
      error: value.error || null,
      updatedAt: now,
    };
    this.maps.outbox.set(value.id, next);
    return clone(next);
  }
  async outboxDiagnostics(now = this.clock()) {
    const values = [...this.maps.outbox.values()];
    const timestamp = new Date(now).getTime();
    const count = (status) => values.filter((value) => value.status === status).length;
    const pending = values.filter((value) => ['PENDING', 'RETRY'].includes(value.status));
    const oldest = pending.map((value) => dateValue(value.createdAt)).filter(Boolean).sort((a, b) => a - b)[0] || null;
    return Object.freeze({
      total: values.length,
      pending: count('PENDING'),
      processing: count('PROCESSING'),
      retry: count('RETRY'),
      delivered: count('DELIVERED'),
      deadLetter: count('DEAD_LETTER'),
      expiredProcessing: values.filter((value) => value.status === 'PROCESSING' && dateValue(value.leaseExpiresAt) <= timestamp).length,
      oldestPendingAt: oldest ? new Date(oldest).toISOString() : null,
      oldestPendingAgeMs: oldest ? Math.max(0, timestamp - oldest) : 0,
    });
  }

  async upsertWorkerHeartbeat(value) {
    this.maps.workers.set(String(value.id), clone(value));
    return clone(value);
  }
  async listWorkerHeartbeats(query = {}) {
    return [...this.maps.workers.values()].filter((value) => match(value, query)).map(clone);
  }
  async appendOperationsAudit(value) { return this.insert('operationsAudit', value, { existing: true }); }
  async listOperationsAudit(query = {}) {
    return [...this.maps.operationsAudit.values()].filter((value) => match(value, query)).map(clone);
  }
  async saveStorageSnapshot(value) { return this.insert('storageSnapshots', value, { existing: true }); }
  async getStorageSnapshot(id) { return this.get('storageSnapshots', id); }
  async listStorageSnapshots(query = {}) {
    return [...this.maps.storageSnapshots.values()].filter((value) => match(value, query)).map(clone);
  }

  async diagnostics() {
    return Object.freeze(Object.fromEntries(TABLES.map((name) => [name, this.maps[name].size])));
  }

  async withOwnedOutbox(id, owner, fence, mutate) {
    const value = this.maps.outbox.get(String(id));
    if (!value || value.status !== 'PROCESSING' || value.owner !== owner || Number(value.fence) !== Number(fence)) {
      throw new FileLeaseError();
    }
    const next = mutate(value);
    this.maps.outbox.set(value.id, next);
    return clone(next);
  }

  get(table, id) {
    const value = this.maps[table].get(String(id));
    return value ? clone(value) : null;
  }

  insert(table, input, options = {}) {
    const value = clone(input?.toJSON?.() || input);
    if (!value?.id) throw new TypeError(`${table} record requires id.`);
    const existing = this.maps[table].get(String(value.id));
    if (existing) {
      if (options.existing) return clone(existing);
      throw new FileConflictError(`${table} record '${value.id}' already exists.`);
    }
    this.maps[table].set(String(value.id), value);
    return clone(value);
  }

  compareAndSet(table, id, expectedVersion, patch, versionKey) {
    const value = this.maps[table].get(String(id));
    if (!value) throw new FileNotFoundError();
    if (Number(value[versionKey]) !== Number(expectedVersion)) throw new FileConflictError();
    const next = {
      ...value,
      ...clone(patch),
      id: value.id,
      [versionKey]: Number(value[versionKey]) + 1,
      updatedAt: this.clock().toISOString(),
    };
    this.maps[table].set(value.id, next);
    return clone(next);
  }

  cloneMaps() {
    return Object.fromEntries(TABLES.map((name) => [
      name,
      new Map([...this.maps[name]].map(([key, value]) => [key, clone(value)])),
    ]));
  }
}

function match(value, query) {
  for (const [key, expected] of Object.entries(query || {})) {
    if (expected == null) continue;
    if (Array.isArray(expected)) {
      if (!expected.includes(value[key])) return false;
    } else if (value[key] !== expected) return false;
  }
  return true;
}

function safeError(error) {
  return { code: error?.code || null, message: String(error?.message || error || 'Unknown error').slice(0, 1000) };
}

export default MemoryFileRepository;
