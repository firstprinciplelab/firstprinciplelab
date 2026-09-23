'use strict';

export default class FileStore {
  async ready() { return this; }
  async beginQuarantineWrite() { throw new Error('beginQuarantineWrite() is not implemented.'); }
  async commitQuarantine() { throw new Error('commitQuarantine() is not implemented.'); }
  async openQuarantineRead() { throw new Error('openQuarantineRead() is not implemented.'); }
  async promote() { throw new Error('promote() is not implemented.'); }
  async openRead() { throw new Error('openRead() is not implemented.'); }
  async stat() { throw new Error('stat() is not implemented.'); }
  async statQuarantine() { throw new Error('statQuarantine() is not implemented.'); }
  async delete() { throw new Error('delete() is not implemented.'); }
  async deleteQuarantine() { throw new Error('deleteQuarantine() is not implemented.'); }
  async listKeys() { return []; }
  async listQuarantineKeys() { return []; }
  async capacity() { return { available: true, totalBytes: null, freeBytes: null, usedBytes: null }; }
  async probe() { return { available: true, driver: this.constructor.name }; }
}
