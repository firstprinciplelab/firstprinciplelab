'use strict';

import FileRepository from './FileRepository.js';
import {
  FileConflictError, FileLeaseError, FileNotFoundError, FilePersistenceError,
} from '../Errors/FileErrors.js';

function collection(database, name) {
  if (!database) throw new FilePersistenceError('RawMongo database binding is required.');
  if (typeof database.collection === 'function') return database.collection(name);
  if (typeof database.getCollection === 'function') return database.getCollection(name);
  throw new FilePersistenceError('The database binding does not expose collection().');
}

function valueOf(result) { return result?.value ?? result; }
function optionsWithSession(session) { return session ? { session } : {}; }
function safeError(error) { return { code: error?.code || null, message: String(error?.message || error || 'Unknown error').slice(0, 1000) }; }

export class RawMongoFileRepository extends FileRepository {
  constructor(database, options = {}) {
    super();
    this.database = database;
    this.requireTransactions = options.requireTransactions !== false;
    this.names = {
      assets: options.assetsCollection || 'fpl_file_assets',
      versions: options.versionsCollection || 'fpl_file_versions',
      grants: options.grantsCollection || 'fpl_file_grants',
      downloadIntents: options.downloadIntentsCollection || 'fpl_file_download_intents',
      acknowledgements: options.acknowledgementsCollection || 'fpl_file_acknowledgements',
      handoffs: options.handoffsCollection || 'fpl_studio_handoffs',
      audit: options.auditCollection || 'fpl_file_audit',
      outbox: options.outboxCollection || 'fpl_file_outbox',
      workers: options.workersCollection || 'fpl_file_workers',
      operationsAudit: options.operationsAuditCollection || 'fpl_file_operations_audit',
      storageSnapshots: options.storageSnapshotsCollection || 'fpl_file_storage_snapshots',
    };
  }

  async withTransaction(callback) {
    if (typeof this.database.withTransaction === 'function') {
      return this.database.withTransaction((session) => callback(this, session));
    }
    if (typeof this.database.startSession === 'function') {
      const session = await this.database.startSession();
      try {
        if (typeof session.withTransaction === 'function') {
          let result;
          await session.withTransaction(async () => { result = await callback(this, session); });
          return result;
        }
      } finally { await session?.endSession?.(); }
    }
    if (this.requireTransactions) throw new FilePersistenceError('RawMongo transactions are required.');
    return callback(this, null);
  }

  async insert(name, value, session = null, existing = false) {
    try {
      await collection(this.database, this.names[name]).insertOne(value, optionsWithSession(session));
      return value;
    } catch (error) {
      if (error?.code === 11000 && existing) {
        return collection(this.database, this.names[name]).findOne({ id: value.id }, optionsWithSession(session));
      }
      if (error?.code === 11000) throw new FileConflictError(`${name} record already exists.`, { cause: error });
      throw new FilePersistenceError(`Unable to insert ${name} record.`, { cause: error });
    }
  }

  async createAsset(value, options = {}) { return this.insert('assets', value, options.session); }
  async getAsset(id, options = {}) { return collection(this.database, this.names.assets).findOne({ id: String(id) }, options); }
  async updateAsset(id, expectedVersion, patch, options = {}) {
    return this.cas('assets', id, 'version', expectedVersion, patch, options);
  }
  async listAssets(query = {}, options = {}) {
    return collection(this.database, this.names.assets).find(query, options).sort({ updatedAt: -1 }).toArray();
  }

  async createVersion(value, options = {}) { return this.insert('versions', value, options.session); }
  async getVersion(id, options = {}) { return collection(this.database, this.names.versions).findOne({ id: String(id) }, options); }
  async getVersionByStorageKey(storageKey, options = {}) {
    return collection(this.database, this.names.versions).findOne({ storageKey: String(storageKey) }, options);
  }
  async updateVersion(id, expectedVersion, patch, options = {}) {
    return this.cas('versions', id, 'recordVersion', expectedVersion, patch, options);
  }
  async listVersions(assetId, options = {}) {
    return collection(this.database, this.names.versions)
      .find({ assetId: String(assetId) }, options).sort({ sequence: 1 }).toArray();
  }
  async listVersionStorageReferences(options = {}) {
    const limit = Math.max(1, Number(options.limit || 100_000));
    return collection(this.database, this.names.versions)
      .find({}, { projection: {
        _id: 0, id: 1, assetId: 1, state: 1, bytes: 1, sha256: 1,
        storageKey: 1, quarantineKey: 1, updatedAt: 1,
      } })
      .limit(limit)
      .toArray();
  }

  async cas(name, id, versionKey, expectedVersion, patch, options = {}) {
    const result = await collection(this.database, this.names[name]).findOneAndUpdate(
      { id: String(id), [versionKey]: Number(expectedVersion) },
      { $set: { ...patch, updatedAt: new Date().toISOString() }, $inc: { [versionKey]: 1 } },
      { ...options, returnDocument: 'after' },
    );
    const value = valueOf(result);
    if (value) return value;
    const exists = await collection(this.database, this.names[name]).findOne({ id: String(id) }, options);
    if (!exists) throw new FileNotFoundError();
    throw new FileConflictError();
  }

  async claimUploadIntent(versionId, tokenDigest, claim = {}, options = {}) {
    const now = new Date(options.now || Date.now());
    const staleBefore = new Date(now.getTime() - Number(options.claimTtlMs || 15 * 60 * 1000));
    const result = await collection(this.database, this.names.versions).findOneAndUpdate(
      {
        id: String(versionId), uploadTokenDigest: tokenDigest, uploadTokenUsedAt: null,
        $or: [
          { uploadClaimId: null }, { uploadClaimId: claim.id },
          { uploadClaimedAt: { $lte: staleBefore.toISOString() } },
        ],
      },
      {
        $set: { uploadClaimId: claim.id, uploadClaimedAt: now.toISOString(), updatedAt: now.toISOString() },
        $inc: { recordVersion: 1 },
      },
      { returnDocument: 'after' },
    );
    const value = valueOf(result);
    if (!value) throw new FileConflictError('The upload intent is unavailable or already claimed.');
    return value;
  }

  async releaseUploadClaim(versionId, claimId) {
    const result = await collection(this.database, this.names.versions).updateOne(
      { id: String(versionId), uploadClaimId: String(claimId), uploadTokenUsedAt: null },
      { $set: { uploadClaimId: null, uploadClaimedAt: null, updatedAt: new Date().toISOString() }, $inc: { recordVersion: 1 } },
    );
    return Number(result?.modifiedCount || 0) > 0;
  }

  async createGrant(value, options = {}) { return this.insert('grants', value, options.session, true); }
  async listGrants(query = {}, options = {}) { return collection(this.database, this.names.grants).find(query, options).toArray(); }
  async findActiveGrant(query = {}, now = new Date(), options = {}) {
    return collection(this.database, this.names.grants).findOne({
      ...query, revokedAt: null, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date(now).toISOString() } }],
    }, options);
  }
  async revokeGrant(id, actorId, reason = null) {
    const result = await collection(this.database, this.names.grants).findOneAndUpdate(
      { id: String(id), revokedAt: null },
      { $set: { revokedAt: new Date().toISOString(), revokedBy: actorId, reason } },
      { returnDocument: 'after' },
    );
    return valueOf(result);
  }

  async createDownloadIntent(value, options = {}) { return this.insert('downloadIntents', value, options.session); }
  async consumeDownloadIntent(id, context = {}) {
    const now = new Date(context.now || Date.now()).toISOString();
    const query = {
      id: String(id), revokedAt: null, expiresAt: { $gt: now },
      $expr: { $lt: ['$uses', '$maxUses'] },
    };
    for (const key of ['tokenDigest', 'actorId', 'organizationId', 'sessionId', 'versionId']) {
      if (context[key] != null) query[key] = String(context[key]);
    }
    const result = await collection(this.database, this.names.downloadIntents).findOneAndUpdate(
      query,
      { $inc: { uses: 1 }, $set: { lastUsedAt: now } },
      { returnDocument: 'after' },
    );
    const value = valueOf(result);
    if (!value) throw new FileNotFoundError('Download intent is unavailable.');
    return value;
  }

  async createAcknowledgement(value, options = {}) { return this.insert('acknowledgements', value, options.session, true); }
  async findAcknowledgement(query = {}, options = {}) { return collection(this.database, this.names.acknowledgements).findOne(query, options); }
  async listAcknowledgements(query = {}, options = {}) { return collection(this.database, this.names.acknowledgements).find(query, options).toArray(); }

  async createHandoff(value, options = {}) { return this.insert('handoffs', value, options.session); }
  async getHandoff(id, options = {}) { return collection(this.database, this.names.handoffs).findOne({ id: String(id) }, options); }
  async updateHandoff(id, expectedVersion, patch, options = {}) {
    return this.cas('handoffs', id, 'version', expectedVersion, patch, options);
  }
  async listHandoffs(query = {}, options = {}) { return collection(this.database, this.names.handoffs).find(query, options).sort({ createdAt: -1 }).toArray(); }

  async appendAudit(value, options = {}) { return this.insert('audit', value, options.session, true); }
  async listAudit(query = {}, options = {}) { return collection(this.database, this.names.audit).find(query, options).sort({ createdAt: 1 }).toArray(); }
  async appendOutbox(value, options = {}) { return this.insert('outbox', value, options.session, true); }

  async claimOutbox(options = {}) {
    const owner = String(options.owner || 'worker');
    const limit = Math.max(1, Number(options.limit || 10));
    const now = new Date(options.now || Date.now());
    const leaseExpiresAt = new Date(now.getTime() + Number(options.leaseMs || 60_000)).toISOString();
    const output = [];
    for (let index = 0; index < limit; index++) {
      const result = await collection(this.database, this.names.outbox).findOneAndUpdate(
        {
          $or: [
            {
              status: { $in: ['PENDING', 'RETRY'] },
              nextAttemptAt: { $lte: now.toISOString() },
              $or: [{ leaseExpiresAt: null }, { leaseExpiresAt: { $lte: now.toISOString() } }],
            },
            { status: 'PROCESSING', leaseExpiresAt: { $lte: now.toISOString() } },
          ],
        },
        {
          $set: { status: 'PROCESSING', owner, claimedAt: now.toISOString(), leaseExpiresAt, updatedAt: now.toISOString() },
          $inc: { fence: 1 },
        },
        { sort: { createdAt: 1 }, returnDocument: 'after' },
      );
      const value = valueOf(result);
      if (!value) break;
      output.push(value);
    }
    return output;
  }

  async ownedOutboxUpdate(id, owner, fence, update) {
    const result = await collection(this.database, this.names.outbox).findOneAndUpdate(
      { id: String(id), status: 'PROCESSING', owner: String(owner), fence: Number(fence) },
      update,
      { returnDocument: 'after' },
    );
    const value = valueOf(result);
    if (!value) throw new FileLeaseError();
    return value;
  }
  async renewOutboxLease(id, owner, fence, leaseMs, now = new Date()) {
    return this.ownedOutboxUpdate(id, owner, fence, { $set: {
      leaseExpiresAt: new Date(new Date(now).getTime() + Number(leaseMs)).toISOString(),
      updatedAt: new Date(now).toISOString(),
    } });
  }
  async completeOutbox(id, owner, fence, now = new Date()) {
    return this.ownedOutboxUpdate(id, owner, fence, { $set: {
      status: 'DELIVERED', deliveredAt: new Date(now).toISOString(), owner: null,
      leaseExpiresAt: null, updatedAt: new Date(now).toISOString(),
    } });
  }
  async retryOutbox(id, owner, fence, error, nextAttemptAt, now = new Date()) {
    return this.ownedOutboxUpdate(id, owner, fence, {
      $inc: { attempts: 1 },
      $set: { status: 'RETRY', error: safeError(error), nextAttemptAt: new Date(nextAttemptAt).toISOString(), owner: null, leaseExpiresAt: null, updatedAt: new Date(now).toISOString() },
    });
  }
  async deadLetterOutbox(id, owner, fence, error, now = new Date()) {
    return this.ownedOutboxUpdate(id, owner, fence, {
      $inc: { attempts: 1 },
      $set: { status: 'DEAD_LETTER', error: safeError(error), deadLetteredAt: new Date(now).toISOString(), owner: null, leaseExpiresAt: null, updatedAt: new Date(now).toISOString() },
    });
  }
  async listOutbox(query = {}, options = {}) { return collection(this.database, this.names.outbox).find(query, options).sort({ createdAt: 1 }).toArray(); }
  async listDeadLetters(options = {}) {
    return collection(this.database, this.names.outbox)
      .find({ status: 'DEAD_LETTER' })
      .sort({ deadLetteredAt: -1, updatedAt: -1 })
      .limit(Math.max(1, Number(options.limit || 100)))
      .toArray();
  }
  async replayDeadLetter(id, expectedUpdatedAt, actorId, reason, options = {}) {
    const now = new Date().toISOString();
    const maxReplays = Math.max(1, Number(options.maxReplays || 3));
    const result = await collection(this.database, this.names.outbox).findOneAndUpdate(
      {
        id: String(id), status: 'DEAD_LETTER', updatedAt: String(expectedUpdatedAt),
        $expr: { $lt: [{ $ifNull: ['$replayCount', 0] }, maxReplays] },
      },
      {
        $set: {
          status: 'RETRY', attempts: 0, replayedBy: actorId, replayReason: reason,
          replayedAt: now, nextAttemptAt: now, owner: null, leaseExpiresAt: null,
          updatedAt: now,
        },
        $inc: { replayCount: 1 },
      },
      { returnDocument: 'after' },
    );
    const value = valueOf(result);
    if (value) return value;
    const current = await collection(this.database, this.names.outbox).findOne({ id: String(id) });
    if (!current) throw new FileNotFoundError();
    throw new FileConflictError('Dead letter changed or replay limit reached.');
  }
  async outboxDiagnostics(now = new Date()) {
    const timestamp = new Date(now).toISOString();
    const source = collection(this.database, this.names.outbox);
    const [total, pending, processing, retry, delivered, deadLetter, expiredProcessing, oldest] = await Promise.all([
      source.countDocuments({}),
      source.countDocuments({ status: 'PENDING' }),
      source.countDocuments({ status: 'PROCESSING' }),
      source.countDocuments({ status: 'RETRY' }),
      source.countDocuments({ status: 'DELIVERED' }),
      source.countDocuments({ status: 'DEAD_LETTER' }),
      source.countDocuments({ status: 'PROCESSING', leaseExpiresAt: { $lte: timestamp } }),
      source.find({ status: { $in: ['PENDING', 'RETRY'] } }).sort({ createdAt: 1 }).limit(1).toArray(),
    ]);
    const oldestPendingAt = oldest[0]?.createdAt || null;
    return Object.freeze({
      total, pending, processing, retry, delivered, deadLetter, expiredProcessing,
      oldestPendingAt,
      oldestPendingAgeMs: oldestPendingAt ? Math.max(0, new Date(now).getTime() - Date.parse(oldestPendingAt)) : 0,
    });
  }

  async upsertWorkerHeartbeat(value) {
    await collection(this.database, this.names.workers).updateOne(
      { id: String(value.id) },
      { $set: value },
      { upsert: true },
    );
    return value;
  }
  async listWorkerHeartbeats(query = {}) {
    return collection(this.database, this.names.workers).find(query).sort({ updatedAt: -1 }).toArray();
  }
  async appendOperationsAudit(value, options = {}) {
    return this.insert('operationsAudit', value, options.session, true);
  }
  async listOperationsAudit(query = {}, options = {}) {
    return collection(this.database, this.names.operationsAudit).find(query, options).sort({ createdAt: -1 }).toArray();
  }
  async saveStorageSnapshot(value, options = {}) {
    return this.insert('storageSnapshots', value, options.session, true);
  }
  async getStorageSnapshot(id, options = {}) {
    return collection(this.database, this.names.storageSnapshots).findOne({ id: String(id) }, options);
  }
  async listStorageSnapshots(query = {}, options = {}) {
    return collection(this.database, this.names.storageSnapshots).find(query, options).sort({ createdAt: -1 }).toArray();
  }

  async diagnostics() {
    const output = {};
    for (const [name, collectionName] of Object.entries(this.names)) {
      output[name] = await collection(this.database, collectionName).countDocuments({});
    }
    return Object.freeze(output);
  }
}

export default RawMongoFileRepository;
