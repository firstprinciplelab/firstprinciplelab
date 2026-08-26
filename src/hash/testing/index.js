'use strict';

import { HashManager } from '../hash/index.js';

export class MemoryPepperResolver {
  constructor(entries = []) { this.entries = new Map(entries.map((entry) => [String(entry.id), entry.secret])); this.primaryId = entries.find((entry) => entry.primary)?.id || entries[0]?.id || null; }
  async resolve(context = {}) {
    if (context.purpose === 'hash') {
      const id = context.keyId || this.primaryId;
      return id && this.entries.has(String(id)) ? { id: String(id), secret: this.entries.get(String(id)) } : null;
    }
    if (context.keyId) return this.entries.has(String(context.keyId)) ? { id: String(context.keyId), secret: this.entries.get(String(context.keyId)) } : null;
    return Array.from(this.entries, ([id, secret]) => ({ id, secret }));
  }
}

export function createTestHash(options = {}) {
  return new HashManager({ profile: 'testing', production: false, execution: { mode: 'native', ...(options.execution || {}) }, ...options });
}

export const FIXED_SALT = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
