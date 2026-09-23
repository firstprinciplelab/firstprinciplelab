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
    this.outbox = [];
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
      .map(clone);
  }

  async listClientEngagements(clientOrganizationId) {
    return [...this.engagements.values()]
      .filter((item) => item.clientOrganizationId === clientOrganizationId)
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

  async listRecords(engagementId, options = {}) {
    let values = [...(this.records.get(String(engagementId))?.values() || [])];
    if (options.types?.length) values = values.filter((item) => options.types.includes(item.type));
    if (options.clientOrganizationId) {
      values = values.filter((item) => item.clientOrganizationId === options.clientOrganizationId);
    }
    return values.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).map(clone);
  }

  async appendAudit(record) {
    this.audit.push(clone(record));
    return clone(record);
  }

  async appendOutbox(record) {
    this.outbox.push(clone(record));
    return clone(record);
  }

  async saveClientProjection(projection) {
    this.projections.set(projection.engagement.id, clone(projection));
    return clone(projection);
  }

  async getClientProjection(engagementId) {
    return clone(this.projections.get(String(engagementId)) || null);
  }
}

export default MemoryStudioRepository;
