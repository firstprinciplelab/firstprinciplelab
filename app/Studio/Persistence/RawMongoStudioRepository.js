'use strict';

import StudioRepository from './StudioRepository.js';
import {
  StudioConflictError, StudioNotFoundError, StudioPersistenceError,
} from '../Errors/StudioErrors.js';

function collection(database, name) {
  if (!database) throw new StudioPersistenceError('RawMongo database binding is required.');
  if (typeof database.collection === 'function') return database.collection(name);
  if (typeof database.getCollection === 'function') return database.getCollection(name);
  throw new StudioPersistenceError('The database binding does not expose collection().');
}

function resultValue(result) {
  return result?.value ?? result;
}

export class RawMongoStudioRepository extends StudioRepository {
  constructor(database, options = {}) {
    super();
    this.database = database;
    this.requireTransactions = options.requireTransactions !== false;
    this.names = {
      engagements: options.engagementsCollection || 'fpl_studio_engagements',
      records: options.recordsCollection || 'fpl_studio_records',
      audit: options.auditCollection || 'fpl_studio_audit',
      outbox: options.outboxCollection || 'fpl_studio_outbox',
      projections: options.projectionsCollection || 'fpl_studio_client_projections',
    };
  }

  async transaction(callback) {
    if (typeof this.database.withTransaction === 'function') {
      return this.database.withTransaction((session) => callback(this, session));
    }
    if (typeof this.database.startSession === 'function') {
      const session = await this.database.startSession();
      try {
        if (typeof session.withTransaction === 'function') {
          let value;
          await session.withTransaction(async () => { value = await callback(this, session); });
          return value;
        }
      } finally {
        await session?.endSession?.();
      }
    }
    if (this.requireTransactions) {
      throw new StudioPersistenceError('RawMongo transactions are required for Studio authority.');
    }
    return callback(this, null);
  }

  async createEngagement(engagement, options = {}) {
    try {
      await collection(this.database, this.names.engagements).insertOne(engagement, options);
      return engagement;
    } catch (error) {
      if (error?.code === 11000) throw new StudioConflictError('Engagement already exists.', { cause: error });
      throw new StudioPersistenceError('Unable to create engagement.', { cause: error });
    }
  }

  async getEngagement(id, options = {}) {
    return collection(this.database, this.names.engagements).findOne({ id: String(id) }, options);
  }

  async listInstitutionEngagements(organizationId, options = {}) {
    return collection(this.database, this.names.engagements)
      .find({ organizationId: String(organizationId) }, options)
      .sort({ updatedAt: -1 })
      .toArray();
  }

  async listClientEngagements(clientOrganizationId, options = {}) {
    return collection(this.database, this.names.engagements)
      .find({ clientOrganizationId: String(clientOrganizationId) }, options)
      .sort({ updatedAt: -1 })
      .toArray();
  }

  async updateEngagement(id, expectedVersion, patch, options = {}) {
    const result = await collection(this.database, this.names.engagements).findOneAndUpdate(
      { id: String(id), version: Number(expectedVersion) },
      {
        $set: { ...patch, updatedAt: new Date().toISOString() },
        $inc: { version: 1 },
      },
      { ...options, returnDocument: 'after' },
    );
    const value = resultValue(result);
    if (!value) {
      const exists = await this.getEngagement(id, options);
      if (!exists) throw new StudioNotFoundError();
      throw new StudioConflictError('Engagement version conflict.');
    }
    return value;
  }

  async createRecord(record, options = {}) {
    try {
      await collection(this.database, this.names.records).insertOne(record, options);
      return record;
    } catch (error) {
      if (error?.code === 11000) {
        return collection(this.database, this.names.records).findOne({ id: record.id }, options);
      }
      throw new StudioPersistenceError('Unable to create Studio record.', { cause: error });
    }
  }

  async listRecords(engagementId, options = {}) {
    const query = { engagementId: String(engagementId) };
    if (options.types?.length) query.type = { $in: options.types };
    if (options.clientOrganizationId) query.clientOrganizationId = String(options.clientOrganizationId);
    return collection(this.database, this.names.records)
      .find(query, options)
      .sort({ createdAt: 1 })
      .toArray();
  }

  async appendAudit(record, options = {}) {
    await collection(this.database, this.names.audit).insertOne(record, options);
    return record;
  }

  async appendOutbox(record, options = {}) {
    await collection(this.database, this.names.outbox).insertOne(record, options);
    return record;
  }

  async saveClientProjection(projection, options = {}) {
    await collection(this.database, this.names.projections).updateOne(
      { 'engagement.id': projection.engagement.id },
      { $set: projection },
      { ...options, upsert: true },
    );
    return projection;
  }

  async getClientProjection(engagementId, options = {}) {
    return collection(this.database, this.names.projections)
      .findOne({ 'engagement.id': String(engagementId) }, options);
  }
}

export default RawMongoStudioRepository;
