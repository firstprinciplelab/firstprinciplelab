'use strict';

export default class ObjectStoreAdapter {
  async ready() { return this; }
  async createWrite() { throw new Error('createWrite() is not implemented.'); }
  async commitWrite() { throw new Error('commitWrite() is not implemented.'); }
  async openRead() { throw new Error('openRead() is not implemented.'); }
  async copy() { throw new Error('copy() is not implemented.'); }
  async delete() { throw new Error('delete() is not implemented.'); }
  async stat() { throw new Error('stat() is not implemented.'); }
  async list() { throw new Error('list() is not implemented.'); }
  async capacity() { return { available: true, totalBytes: null, freeBytes: null, usedBytes: null }; }
  async probe() { return { available: true, driver: this.constructor.name }; }
}
