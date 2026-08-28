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
    return result;
  }
}
