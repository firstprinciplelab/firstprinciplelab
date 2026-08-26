'use strict';

import { StorageStudioUnsupportedError } from '../errors/StorageStudioError.js';

export class MediaProcessorContract {
  constructor(options = {}) { this.name = options.name || this.constructor.name; this.capabilities = Object.freeze([...(options.capabilities || [])]); }
  supports(operation) { return this.capabilities.includes(operation) || this.capabilities.includes('*'); }
  async process() { throw new StorageStudioUnsupportedError(`Media processor [${this.name}] does not implement process().`); }
  async health() { return { ok: true, name: this.name, capabilities: this.capabilities }; }
  async close() {}
}
export default MediaProcessorContract;
