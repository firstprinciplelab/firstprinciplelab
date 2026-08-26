'use strict';
import { cloneSafe, deepFreeze, sha256 } from '../intelligence/support.js';
export class DesignSystemVersion {
  constructor(input = {}) {
    this.schemaVersion = 1;
    this.document = cloneSafe(input.document || {});
    this.parent = input.parent == null ? null : String(input.parent);
    this.branch = String(input.branch || 'main');
    this.author = input.author == null ? null : String(input.author);
    this.message = String(input.message || 'Design-system update');
    this.createdAt = input.createdAt || new Date().toISOString();
    this.semanticVersion = input.semanticVersion == null ? null : String(input.semanticVersion);
    this.hash = String(input.hash || sha256(this.document));
    this.id = String(input.id || `design:${this.hash.slice(0, 32)}`);
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    deepFreeze(this);
  }
  toJSON() { return { schemaVersion: this.schemaVersion, id: this.id, hash: this.hash, parent: this.parent, branch: this.branch, author: this.author, message: this.message, createdAt: this.createdAt, semanticVersion: this.semanticVersion, metadata: { ...this.metadata }, document: cloneSafe(this.document) }; }
}
export default DesignSystemVersion;
