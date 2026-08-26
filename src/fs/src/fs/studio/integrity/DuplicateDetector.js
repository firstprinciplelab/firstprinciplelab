'use strict';

import { array } from '../support/index.js';

export class DuplicateDetector {
  constructor(options = {}) { this.storageResolver = options.storageResolver || (() => options.storage || null); }

  async find(options = {}) {
    const storage = this.storageResolver();
    if (!storage?.search) return { ok: false, supported: false, reason: 'metadata search is unavailable', groups: [] };
    const page = await storage.search(options.filter || {}, { limit: options.limit || 10_000, page: true });
    const records = array(page?.items || page?.records || page);
    const groups = new Map();
    for (const record of records) {
      const digest = record.sha256 || record.checksum || record.integrity?.digest || record.metadata?.sha256;
      if (!digest) continue;
      if (!groups.has(digest)) groups.set(digest, []);
      groups.get(digest).push(record);
    }
    const duplicates = [...groups.entries()].filter(([, items]) => items.length > 1).map(([digest, items]) => ({ digest, count: items.length, items }));
    return { ok: true, supported: true, scanned: records.length, duplicateGroups: duplicates.length, groups: duplicates };
  }
}
export default DuplicateDetector;
