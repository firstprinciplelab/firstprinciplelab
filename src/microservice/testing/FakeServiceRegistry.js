'use strict';
import { MemoryServiceRegistry } from '../registry/MemoryServiceRegistry.js';
export class FakeServiceRegistry extends MemoryServiceRegistry {
  async failNext(error = new Error('Injected discovery failure.')) { this._failure = error; }
  async list(service, options = {}) { if (this._failure) { const error = this._failure; this._failure = null; throw error; } return await super.list(service, options); }
}
export default FakeServiceRegistry;
