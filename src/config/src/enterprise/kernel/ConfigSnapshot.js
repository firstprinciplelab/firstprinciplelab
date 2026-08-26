'use strict';

import { estimateBytes, safeClone, sha256 } from '../internal/primitives.js';

export class ConfigSnapshot {
  constructor(value, options = {}) {
    this.version = Number(options.version || 0);
    this.value = value;
    this.hash = options.hash || sha256(value);
    this.previousHash = options.previousHash || null;
    this.createdAt = options.createdAt || new Date().toISOString();
    this.source = options.source || 'config';
    this.actor = options.actor || 'system';
    this.generation = Number(options.generation || this.version);
    this.bytes = Number(options.bytes || estimateBytes(value));
    this.metadata = Object.freeze({ ...(options.metadata || {}) });
    Object.freeze(this);
  }

  clone() { return safeClone(this.value); }
  toJSON() { return this.clone(); }
  describe() { return Object.freeze({ version: this.version, hash: this.hash, previousHash: this.previousHash, createdAt: this.createdAt, source: this.source, actor: this.actor, generation: this.generation, bytes: this.bytes, metadata: { ...this.metadata } }); }
}

export default ConfigSnapshot;
