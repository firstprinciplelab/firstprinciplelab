'use strict';

import StudioRepository from './StudioRepository.js';
import { StudioConflictError, StudioNotFoundError } from '../Errors/StudioErrors.js';

function clone(value) {
  return value == null ? value : structuredClone(value);
}

export class MemoryStudioRepository extends StudioRepository {
  constructor() {
    super();
    this.engagements = new Map();
    this.records = new Map();
    this.audit = [];
    this.auditIndex = new Map();
    this.outbox = [];
    this.outboxIndex = new Map();
    this.projections = new Map();
    this.lock = Promise.resolve();
  }

  async transaction(callback) {
    const previous = this.lock;
    let release;
    this.lock = new Promise((resolve) => { release = resolve; });
    await previous;
    try { return await callback(this); } finally { release(); }
  }

  async createEngagement(engagement) {
    if (this.engagements.has(engagement.id)) throw new StudioConflictError('Engagement already exists.');
    this.engagements.set(engagement.id, clone(engagement));
    return clone(engagement);
  }

  async getEngagement(id) {
    const value = this.engagements.get(String(id));
    return value ? clone(value) : null;
  }

  async listInstitutionEngagements(organizationId) {
    return [...this.engagements.values()]
      .filter((item) => item.organizationId === organizationId)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
      .map(clone);
  }

  async listClientEngagements(clientOrganizationId) {
    return [...this.engagements.values()]
      .filter((item) => item.clientOrganizationId === clientOrganizationId)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
      .map(clone);
  }

  async updateEngagement(id, expectedVersion, patch) {
    const current = this.engagements.get(String(id));
    if (!current) throw new StudioNotFoundError();
    if (Number(current.version) !== Number(expectedVersion)) {
      throw new StudioConflictError('Engagement version conflict.');
    }
    const next = {
      ...current,
      ...clone(patch),
      id: current.id,
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
    };
    this.engagements.set(current.id, next);
    return clone(next);
  }

  async createRecord(record) {
    if (!this.records.has(record.engagementId)) this.records.set(record.engagementId, new Map());
    const bucket = this.records.get(record.engagementId);
    if (bucket.has(record.id)) return clone(bucket.get(record.id));
    bucket.set(record.id, clone(record));
    return clone(record);
  }

  async getRecord(id) {
    for (const bucket of this.records.values()) {
      if (bucket.has(String(id))) return clone(bucket.get(String(id)));
    }
    return null;
  }

  async updateRecord(id, expectedVersion, patch) {
    for (const bucket of this.records.values()) {
      const current = bucket.get(String(id));
      if (!current) continue;
      if (Number(current.version) !== Number(expectedVersion)) {
        throw new StudioConflictError('Studio record version conflict.');
      }
      const next = {
        ...current,
        ...clone(patch),
        id: current.id,
        version: current.version + 1,
        updatedAt: new Date().toISOString(),
      };
      bucket.set(current.id, next);
      return clone(next);
    }
    throw new StudioNotFoundError('Studio record was not found.');
  }

  async listRecords(engagementId, options = {}) {
    let values = [...(this.records.get(String(engagementId))?.values() || [])];
    if (options.types?.length) values = values.filter((item) => options.types.includes(item.type));
    if (options.clientOrganizationId) {
      values = values.filter((item) => item.clientOrganizationId === options.clientOrganizationId);
    }
    return values.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).map(clone);
  }

  async appendAudit(record) {
    if (this.auditIndex.has(record.id)) return clone(this.auditIndex.get(record.id));
    const value = clone(record);
    this.audit.push(value);
    this.auditIndex.set(record.id, value);
    return clone(value);
  }

  async listAudit(engagementId, options = {}) {
    let values = this.audit.filter((item) => item.engagementId === String(engagementId));
    if (options.clientOrganizationId) {
      values = values.filter((item) => item.clientOrganizationId === options.clientOrganizationId);
    }
    if (options.visibility) values = values.filter((item) => item.visibility === options.visibility);
    return values.sort((a, b) => String(a.at).localeCompare(String(b.at))).map(clone);
  }

  async appendOutbox(record) {
    if (this.outboxIndex.has(record.id)) return clone(this.outboxIndex.get(record.id));
    const value = clone(record);
    this.outbox.push(value);
    this.outboxIndex.set(record.id, value);
    return clone(value);
  }

  async listOutbox(query = {}) {
    let values = [...this.outbox];
    if (query.aggregateId) values = values.filter((item) => item.aggregateId === query.aggregateId);
    if (query.event) values = values.filter((item) => item.event === query.event);
    if (query.status) values = values.filter((item) => item.status === query.status);
    return values.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).map(clone);
  }

  async saveClientProjection(projection) {
    this.projections.set(projection.engagement.id, clone(projection));
    return clone(projection);
  }

  async getClientProjection(engagementId) {
    return clone(this.projections.get(String(engagementId)) || null);
  }

  async diagnostics() {
    return Object.freeze({
      driver: 'memory',
      engagements: this.engagements.size,
      records: [...this.records.values()].reduce((count, bucket) => count + bucket.size, 0),
      audit: this.audit.length,
      outbox: this.outbox.length,
      projections: this.projections.size,
    });
  }
}

export default MemoryStudioRepository;
