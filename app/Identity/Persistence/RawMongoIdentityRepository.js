'use strict';

import IdentityRepository from './IdentityRepository.js';
import { IdentityConfigurationError, IdentityConflictError } from '../Errors/IdentityErrors.js';

function collection(database, name) {
  if (typeof database?.collection === 'function') return database.collection(name);
  if (typeof database?.db?.collection === 'function') return database.db.collection(name);
  throw new IdentityConfigurationError('The RawMongo database binding does not expose collection(name).');
}

function duplicate(error) { return error?.code === 11000 || error?.code === 'DUPLICATE_KEY'; }

export default class RawMongoIdentityRepository extends IdentityRepository {
  constructor({ database, config }) {
    super();
    if (!database) throw new IdentityConfigurationError('RawMongo identity persistence requires a database binding.');
    this.database = database;
    this.config = config;
  }

  c(name) { return collection(this.database, this.config.collections[name]); }

  async transaction(work) {
    if (typeof this.database.withTransaction === 'function') {
      return this.database.withTransaction(async (session) => work({ repository: this, session }));
    }
    if (typeof this.database.startSession === 'function') {
      const session = await this.database.startSession();
      try {
        if (typeof session.withTransaction === 'function') return await session.withTransaction(() => work({ repository: this, session }));
        return await work({ repository: this, session });
      } finally { await session.endSession?.(); }
    }
    if (this.config.production) throw new IdentityConfigurationError('Production identity writes require RawMongo transaction support.');
    return work({ repository: this, session: null });
  }

  options(session) { return session ? { session } : {}; }

  async createOwnerBundle(bundle, { session } = {}) {
    const options = this.options(session);
    try {
      await this.c('organizations').insertOne(bundle.organization, options);
      await this.c('people').insertOne(bundle.person, options);
      await this.c('accounts').insertOne(bundle.account, options);
      await this.c('memberships').insertOne(bundle.membership, options);
      return structuredClone(bundle);
    } catch (error) {
      if (duplicate(error)) throw new IdentityConflictError('The owner identity or organization already exists.');
      throw error;
    }
  }


  async createPerson(record, { session } = {}) {
    try { await this.c('people').insertOne(record, this.options(session)); return clean(record); }
    catch (error) { if (duplicate(error)) throw new IdentityConflictError('The person already exists.'); throw error; }
  }

  async createAccount(record, { session } = {}) {
    try { await this.c('accounts').insertOne(record, this.options(session)); return clean(record); }
    catch (error) { if (duplicate(error)) throw new IdentityConflictError('An account already exists for this email address.'); throw error; }
  }

  async createMembership(record, { session } = {}) {
    try { await this.c('memberships').insertOne(record, this.options(session)); return clean(record); }
    catch (error) { if (duplicate(error)) throw new IdentityConflictError('The organization membership already exists.'); throw error; }
  }

  async findMembership(query = {}, { session } = {}) {
    const filter = typeof query === 'string' ? { id: query } : compact(query);
    const value = await this.c('memberships').findOne(filter, this.options(session));
    return clean(value);
  }

  async listMemberships(query = {}, { session } = {}) {
    const cursor = this.c('memberships').find(compact(query), this.options(session)).sort({ createdAt: -1 });
    return (await cursor.toArray()).map(clean);
  }

  async updateMembership(id, patch, expectedVersion = null, { session } = {}) {
    const filter = { id: String(id) };
    if (expectedVersion != null) filter.version = Number(expectedVersion);
    const result = await this.c('memberships').findOneAndUpdate(
      filter,
      {
        $set: { ...structuredClone(patch), updatedAt: patch.updatedAt || new Date().toISOString() },
        $inc: { version: 1 },
      },
      { ...this.options(session), returnDocument: 'after' },
    );
    const value = result?.value || result;
    if (!value || (!value.id && !value._id)) {
      if (expectedVersion != null) throw new IdentityConflictError('The membership changed before the operation completed.');
      return null;
    }
    return clean(value);
  }

  async findAccountByEmail(email, { session } = {}) { return this.c('accounts').findOne({ normalizedEmail: email }, this.options(session)); }
  async findIdentityByAccountId(accountId, { session } = {}) {
    const options = this.options(session);
    const account = await this.c('accounts').findOne({ id: accountId }, options);
    if (!account) return null;
    const person = await this.c('people').findOne({ id: account.personId }, options);
    const memberships = await this.c('memberships').find({ accountId, status: 'ACTIVE' }, options).toArray();
    const organization = memberships[0] ? await this.c('organizations').findOne({ id: memberships[0].organizationId }, options) : null;
    return { account, person, memberships, organization };
  }

  async listRecipientIdentities(query = {}, { session } = {}) {
    const options = this.options(session);
    const selectors = [];
    if (query.accountIds?.length) selectors.push({ accountId: { $in: query.accountIds.map(String) } });
    if (query.roles?.length) selectors.push({ roles: { $in: query.roles.map(String) } });
    if (query.permissions?.length) selectors.push({ permissions: { $in: query.permissions.map(String) } });
    const filter = compact({ status: 'ACTIVE', organizationId: query.organizationId ? String(query.organizationId) : undefined });
    if (selectors.length) filter.$or = selectors;
    const memberships = await this.c('memberships').find(filter, options).toArray();
    const accountIds = [...new Set(memberships.map((entry) => entry.accountId))];
    if (!accountIds.length) return [];
    const accounts = await this.c('accounts').find({ id: { $in: accountIds }, status: 'ACTIVE' }, options).toArray();
    const people = await this.c('people').find({ id: { $in: accounts.map((entry) => entry.personId) } }, options).toArray();
    const byAccount = new Map(accounts.map((entry) => [entry.id, entry]));
    const byPerson = new Map(people.map((entry) => [entry.id, entry]));
    return memberships.map((membership) => {
      const account = byAccount.get(membership.accountId);
      const person = account ? byPerson.get(account.personId) : null;
      if (!account) return null;
      return {
        accountId: account.id, personId: person?.id || account.personId,
        displayName: person?.displayName || account.email, email: account.email,
        organizationId: membership.organizationId,
        roles: [...(membership.roles || [])], permissions: [...(membership.permissions || [])],
      };
    }).filter(Boolean);
  }

  async createSession(record, { session } = {}) { await this.c('sessions').insertOne(record, this.options(session)); return record; }
  async getSession(id, { session } = {}) { return this.c('sessions').findOne({ id }, this.options(session)); }
  async listSessions(accountId, { session } = {}) { return this.c('sessions').find({ accountId }, this.options(session)).sort({ createdAt: -1 }).toArray(); }
  async touchSession(id, patch, { session } = {}) {
    await this.c('sessions').updateOne({ id }, { $set: patch }, this.options(session));
    return this.getSession(id, { session });
  }
  async revokeSession(id, record, { session } = {}) {
    return this.touchSession(id, { status: 'REVOKED', revokedAt: record.revokedAt, revokedBy: record.revokedBy, revocationReason: record.reason || null }, { session });
  }

  async createGovernanceException(record, { session } = {}) { await this.c('governanceExceptions').insertOne(record, this.options(session)); return record; }
  async getGovernanceException(id, { session } = {}) { return this.c('governanceExceptions').findOne({ id }, this.options(session)); }
  async consumeGovernanceException(id, record, { session } = {}) {
    const result = await this.c('governanceExceptions').findOneAndUpdate(
      { id, status: 'ACTIVE' },
      { $set: { status: 'CONSUMED', consumedAt: record.consumedAt, consumedBy: record.consumedBy, transitionId: record.transitionId || null } },
      { ...this.options(session), returnDocument: 'after' },
    );
    return result?.value ?? result ?? null;
  }

  async appendAudit(record, { session } = {}) { await this.c('audit').insertOne(record, this.options(session)); return record; }
  async appendOutbox(record, { session } = {}) {
    try { await this.c('outbox').insertOne(record, this.options(session)); return record; }
    catch (error) { if (duplicate(error)) return this.c('outbox').findOne({ id: record.id }, this.options(session)); throw error; }
  }

  async claimOutbox(options = {}) {
    const owner = String(options.owner || '').trim();
    if (!owner) throw new Error('Identity outbox claim requires an owner.');
    const limit = Math.max(1, Math.min(10_000, Number(options.limit) || 50));
    const now = String(options.now || new Date().toISOString());
    const leaseExpiresAt = new Date(Date.parse(now) + Math.max(1_000, Number(options.leaseMs) || 30_000)).toISOString();
    const output = [];
    for (let index = 0; index < limit; index++) {
      const result = await this.c('outbox').findOneAndUpdate(
        {
          $and: [
            { $or: [
              { status: { $in: ['PENDING', 'RETRY'] } },
              { status: 'PROCESSING', leaseExpiresAt: { $lte: now } },
            ] },
            { $or: [
              { nextAttemptAt: { $exists: false } }, { nextAttemptAt: null }, { nextAttemptAt: { $lte: now } },
            ] },
          ],
        },
        { $set: { status: 'PROCESSING', owner, claimedAt: now, leaseExpiresAt, updatedAt: now }, $inc: { fence: 1 } },
        { returnDocument: 'after', sort: { nextAttemptAt: 1, createdAt: 1 } },
      );
      const document = result?.value || result;
      if (!document || (!document.id && !document._id)) break;
      output.push(clean(document));
    }
    return output;
  }

  async renewOutboxLease(id, options = {}) {
    const now = String(options.now || new Date().toISOString());
    return this.updateOutboxLease(id, options, { $set: { leaseExpiresAt: new Date(Date.parse(now) + Math.max(1_000, Number(options.leaseMs) || 30_000)).toISOString(), updatedAt: now } });
  }

  async completeOutbox(id, options = {}) {
    const deliveredAt = String(options.deliveredAt || new Date().toISOString());
    return this.updateOutboxLease(id, options, { $set: { status: 'DELIVERED', deliveredAt, deliveryResult: options.result || null, updatedAt: deliveredAt, owner: null, leaseExpiresAt: null } });
  }

  async retryOutbox(id, options = {}) {
    const updatedAt = String(options.updatedAt || new Date().toISOString());
    return this.updateOutboxLease(id, options, { $set: { status: 'RETRY', attempts: Math.max(0, Number(options.attempts) || 0), nextAttemptAt: options.nextAttemptAt, lastError: options.error || null, updatedAt, owner: null, leaseExpiresAt: null } });
  }

  async deadLetterOutbox(id, options = {}) {
    const deadLetteredAt = String(options.deadLetteredAt || new Date().toISOString());
    return this.updateOutboxLease(id, options, { $set: { status: 'DEAD_LETTER', attempts: Math.max(0, Number(options.attempts) || 0), lastError: options.error || null, deadLetteredAt, updatedAt: deadLetteredAt, owner: null, leaseExpiresAt: null } });
  }

  async getOutbox(id) {
    const value = await this.c('outbox').findOne({ id: String(id) });
    return value ? clean(value) : null;
  }

  async listOutbox(query = {}) {
    const filter = {};
    const statuses = normalizeIdentityStatuses(query.status, query.statuses);
    if (statuses.length === 1) filter.status = statuses[0];
    else if (statuses.length > 1) filter.status = { $in: statuses };
    if (query.before || query.after) {
      filter.updatedAt = {};
      if (query.before) filter.updatedAt.$lt = String(query.before);
      if (query.after) filter.updatedAt.$gt = String(query.after);
    }
    if (query.leaseExpired === true) {
      filter.status = 'PROCESSING';
      filter.leaseExpiresAt = { $lte: String(query.now || new Date().toISOString()) };
    }
    const cursor = this.c('outbox').find(filter).sort({ createdAt: query.newest === true ? -1 : 1 });
    const limited = typeof cursor.limit === 'function' ? cursor.limit(Math.max(1, Math.min(10_000, Number(query.limit) || 100))) : cursor;
    return (await limited.toArray()).map(clean);
  }

  async replayOutbox(id, options = {}) {
    const replayedAt = String(options.replayedAt || new Date().toISOString());
    const filter = { id: String(id), status: 'DEAD_LETTER' };
    if (options.expectedUpdatedAt) filter.updatedAt = String(options.expectedUpdatedAt);
    const existing = await this.c('outbox').findOne(filter);
    if (!existing) {
      const current = await this.getOutbox(id);
      if (!current) throw new IdentityConflictError(`Identity outbox record '${id}' was not found.`);
      throw new IdentityConflictError('The identity outbox record is not replayable or changed before replay.');
    }
    const result = await this.c('outbox').findOneAndUpdate(
      filter,
      {
        $set: {
          status: 'RETRY', attempts: 0, nextAttemptAt: replayedAt,
          owner: null, leaseExpiresAt: null, claimedAt: null,
          replayedAt, replayedBy: String(options.actorId || ''),
          replayReason: String(options.reason || '').slice(0, 4_096),
          previousDeadLetter: { at: existing.deadLetteredAt || existing.updatedAt || null, error: existing.lastError || null, attempts: existing.attempts || 0 },
          deadLetteredAt: null, updatedAt: replayedAt,
        },
        $inc: { replayCount: 1 },
      },
      { returnDocument: 'after' },
    );
    const document = result?.value || result;
    if (!document || (!document.id && !document._id)) throw new IdentityConflictError('The identity outbox record changed during replay.');
    return clean(document);
  }

  async purgeOutbox(options = {}) {
    const status = String(options.status || '').trim();
    const before = String(options.before || '');
    const limit = Math.max(1, Math.min(100_000, Number(options.limit) || 1_000));
    const timestampField = status === 'DELIVERED' ? 'deliveredAt' : status === 'DEAD_LETTER' ? 'deadLetteredAt' : 'updatedAt';
    const filter = compact({ status });
    if (before) filter[timestampField] = { $lt: before };
    const records = await this.c('outbox').find(filter).sort({ [timestampField]: 1 }).limit(limit).toArray();
    const ids = records.map((entry) => entry.id).filter(Boolean);
    if (options.dryRun === true || !ids.length) return { matched: ids.length, deleted: 0, dryRun: options.dryRun === true };
    const result = await this.c('outbox').deleteMany({ id: { $in: ids } });
    return { matched: ids.length, deleted: Number(result?.deletedCount || 0), dryRun: false };
  }

  async outboxDiagnostics(options = {}) {
    const statuses = ['PENDING', 'PROCESSING', 'RETRY', 'DELIVERED', 'DEAD_LETTER'];
    const now = String(options.now || new Date().toISOString());
    const collection = this.c('outbox');
    const [counts, due, expiredLeases, oldestPending, oldestDead] = await Promise.all([
      Promise.all(statuses.map((status) => collection.countDocuments({ status }))),
      collection.countDocuments({ status: { $in: ['PENDING', 'RETRY'] }, $or: [{ nextAttemptAt: { $exists: false } }, { nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] }),
      collection.countDocuments({ status: 'PROCESSING', leaseExpiresAt: { $lte: now } }),
      collection.find({ status: { $in: ['PENDING', 'RETRY'] } }).sort({ createdAt: 1 }).limit(1).toArray(),
      collection.find({ status: 'DEAD_LETTER' }).sort({ deadLetteredAt: 1, createdAt: 1 }).limit(1).toArray(),
    ]);
    const oldestPendingAt = oldestPending[0]?.createdAt || oldestPending[0]?.updatedAt || null;
    const oldestDeadLetterAt = oldestDead[0]?.deadLetteredAt || oldestDead[0]?.createdAt || null;
    const nowMs = Date.parse(now);
    return {
      driver: 'rawmongo',
      total: counts.reduce((sum, value) => sum + Number(value || 0), 0),
      states: Object.fromEntries(statuses.map((status, index) => [status, Number(counts[index] || 0)])),
      due: Number(due || 0), expiredLeases: Number(expiredLeases || 0),
      oldestPendingAt,
      oldestPendingAgeMs: oldestPendingAt ? Math.max(0, nowMs - Date.parse(oldestPendingAt)) : 0,
      oldestDeadLetterAt,
      oldestDeadLetterAgeMs: oldestDeadLetterAt ? Math.max(0, nowMs - Date.parse(oldestDeadLetterAt)) : 0,
    };
  }

  async updateOutboxLease(id, options, update) {
    const result = await this.c('outbox').findOneAndUpdate(
      { id: String(id), status: 'PROCESSING', owner: String(options.owner || ''), fence: Number(options.fence) },
      update,
      { returnDocument: 'after' },
    );
    const document = result?.value || result;
    if (document && (document.id || document._id)) return clean(document);
    throw Object.assign(new Error('The identity outbox lease is no longer owned by this worker.'), { code: 'IDENTITY_OUTBOX_LEASE_LOST', status: 409 });
  }

  async saveProjection(record, { session } = {}) {
    const filter = { subjectId: record.subjectId, subjectRevisionId: record.subjectRevisionId };
    const existing = await this.c('projections').findOne(filter, this.options(session));
    if (existing && existing.contentHash !== record.contentHash) throw new IdentityConflictError('A different projection already exists for this subject revision.');
    await this.c('projections').updateOne(filter, { $setOnInsert: record }, { ...this.options(session), upsert: true });
    return this.c('projections').findOne(filter, this.options(session));
  }
  async getProjection(subjectId, revisionId, { session } = {}) { return this.c('projections').findOne({ subjectId, subjectRevisionId: revisionId }, this.options(session)); }

  async exportSnapshot() {
    const names = ['people','accounts','organizations','memberships','sessions','governanceExceptions','audit','outbox','projections'];
    const result = { schema: 'fpl-institutional-snapshot@1' };
    for (const name of names) result[name] = await this.c(name).find({}).sort({ _id: 1 }).toArray();
    return result;
  }

  async restoreSnapshot(snapshot, { replace = false } = {}) {
    const names = ['people','accounts','organizations','memberships','sessions','governanceExceptions','audit','outbox','projections'];
    return this.transaction(async ({ session }) => {
      for (const name of names) {
        const target = this.c(name);
        const count = await target.countDocuments({}, this.options(session));
        if (count && !replace) throw new IdentityConflictError(`Restore target collection ${name} is not empty.`);
        if (replace) await target.deleteMany({}, this.options(session));
        const documents = (snapshot[name] || []).map(({ _id, ...document }) => document);
        if (documents.length) await target.insertMany(documents, this.options(session));
      }
      return this.diagnostics();
    });
  }

  async diagnostics() {
    const result = { driver: 'rawmongo' };
    for (const name of ['people','accounts','organizations','memberships','sessions','governanceExceptions','audit','outbox','projections']) {
      result[name] = await this.c(name).countDocuments({});
    }
    result.outboxStates = (await this.outboxDiagnostics()).states;
    return result;
  }
}


function normalizeIdentityStatuses(status, statuses) {
  return [...new Set((Array.isArray(statuses) ? statuses : status ? [status] : []).map((value) => String(value)))];
}

function clean(value) { if (!value) return null; const copy = structuredClone(value); delete copy._id; return copy; }
function compact(value) { return Object.fromEntries(Object.entries(value || {}).filter(([, item]) => item !== undefined && item !== null)); }
