'use strict';

import { randomId } from '../utils/crypto.js';
import { conflict, tooLarge } from '../errors.js';
import {
  cloneMetadataRecord,
  normalizeMetadataRecord,
  normalizeSearchOptions,
  projectRecord,
} from './record.js';

function nowIso() { return new Date().toISOString(); }

export class MemoryMetadata {
  constructor(options = {}) {
    this.options = options || {};
    this.maxRecords = Math.max(1, Number(options.maxRecords || 100_000));
    this.maxScan = Math.max(1, Number(options.maxScan || 100_000));
    this.byUri = new Map();
    this.byId = new Map();
    this.closed = false;
  }

  async upsert(record, options = {}) {
    this._assertOpen();
    const previous = this.byUri.get(record.uri) || null;
    const expectedRevision = options.expectedRevision ?? record.expectedRevision;
    if (expectedRevision != null && Number(previous?.metadataRevision || 0) !== Number(expectedRevision)) {
      throw Object.assign(conflict('RNFS metadata revision conflict', {
        uri: record.uri,
        expectedRevision: Number(expectedRevision),
        actualRevision: Number(previous?.metadataRevision || 0),
      }), { code: 'RNFS_METADATA_REVISION_CONFLICT' });
    }
    if (!previous && this.byUri.size >= this.maxRecords) {
      throw tooLarge('RNFS in-memory metadata record limit reached', { maxRecords: this.maxRecords });
    }
    const inodeId = record.inodeId || previous?.inodeId || randomId(12);
    const normalized = normalizeMetadataRecord({
      ...previous,
      ...record,
      inodeId,
      metadataRevision: Number(previous?.metadataRevision || 0) + 1,
      createdAt: previous?.createdAt || record.createdAt || nowIso(),
      updatedAt: nowIso(),
    }, this.options);
    this.byUri.set(normalized.uri, normalized);
    this.byId.set(inodeId, normalized);
    return cloneMetadataRecord(normalized);
  }

  async getByURI(uri, options = {}) {
    this._assertOpen();
    const record = this.byUri.get(String(uri));
    return record ? projectRecord(record, options.projection) : null;
  }

  async getManyByURI(uris = [], options = {}) {
    this._assertOpen();
    const output = [];
    for (const uri of uris) {
      const record = this.byUri.get(String(uri));
      output.push(record ? projectRecord(record, options.projection) : null);
    }
    return output;
  }

  async removeByURI(uri, options = {}) {
    this._assertOpen();
    const record = this.byUri.get(String(uri));
    if (!record) return false;
    if (options.expectedRevision != null && Number(record.metadataRevision) !== Number(options.expectedRevision)) {
      throw Object.assign(conflict('RNFS metadata revision conflict', {
        uri,
        expectedRevision: Number(options.expectedRevision),
        actualRevision: Number(record.metadataRevision),
      }), { code: 'RNFS_METADATA_REVISION_CONFLICT' });
    }
    this.byUri.delete(String(uri));
    this.byId.delete(record.inodeId);
    return true;
  }

  async search(filter = {}, options = {}) {
    const page = await this.searchPage(filter, options);
    const rows = page.items;
    Object.defineProperties(rows, {
      nextCursor: { value: page.nextCursor, enumerable: false },
      truncated: { value: page.truncated, enumerable: false },
    });
    return rows;
  }

  async searchPage(filter = {}, options = {}) {
    this._assertOpen();
    const query = normalizeSearchOptions({ ...options, maxLimit: this.options.maxSearchLimit || 1000 });
    const ordered = [...this.byUri.values()].sort((left, right) => left.uri.localeCompare(right.uri));
    const output = [];
    let scanned = 0;
    let nextCursor = null;
    let lastIncludedUri = null;
    for (const record of ordered) {
      if (++scanned > this.maxScan) throw tooLarge('RNFS metadata search exceeded scan budget', { maxScan: this.maxScan });
      if (query.cursor && record.uri <= query.cursor) continue;
      if (!matches(record, filter)) continue;
      if (output.length >= query.limit) { nextCursor = lastIncludedUri; break; }
      output.push(projectRecord(record, query.projection));
      lastIncludedUri = record.uri;
    }
    return {
      items: output,
      nextCursor,
      truncated: nextCursor !== null,
    };
  }

  async count(filter = {}) {
    this._assertOpen();
    let count = 0;
    let scanned = 0;
    for (const record of this.byUri.values()) {
      if (++scanned > this.maxScan) throw tooLarge('RNFS metadata count exceeded scan budget', { maxScan: this.maxScan });
      if (matches(record, filter)) count++;
    }
    return count;
  }

  async upsertMany(records = [], options = {}) {
    const output = [];
    for (const record of records) output.push(await this.upsert(record, options));
    return output;
  }

  async removeManyByURI(uris = [], options = {}) {
    let removed = 0;
    for (const uri of uris) if (await this.removeByURI(uri, options)) removed++;
    return removed;
  }

  async ensureIndexes() { return { ok: true, driver: 'memory' }; }
  async health() { return { ok: !this.closed, state: this.closed ? 'closed' : 'ready', records: this.byUri.size }; }
  async close() { this.closed = true; }

  _assertOpen() {
    if (this.closed) throw Object.assign(new Error('RNFS metadata adapter is closed'), { code: 'RNFS_METADATA_CLOSED' });
  }
}

function matches(record, filter) {
  if (filter.ownerId && record.ownerId !== filter.ownerId) return false;
  if (filter.tenantId && record.tenantId !== filter.tenantId) return false;
  if (filter.contentType && record.contentType !== filter.contentType) return false;
  if (filter.mount && record.mount !== filter.mount) return false;
  if (filter.scheme && record.scheme !== filter.scheme) return false;
  if (filter.status && record.status !== filter.status) return false;
  if (filter.prefix && !String(record.path || '').startsWith(String(filter.prefix))) return false;
  if (filter.tags && !filter.tags.every((tag) => (record.tags || []).includes(tag))) return false;
  return true;
}
