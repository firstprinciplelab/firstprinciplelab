'use strict';

export class EditorRepository {
  async find(_id, _options = {}) { throw new Error('EditorRepository.find() must be implemented.'); }
  async create(_document, _options = {}) { throw new Error('EditorRepository.create() must be implemented.'); }
  async save(_document, _options = {}) { throw new Error('EditorRepository.save() must be implemented.'); }
  async compareAndSwap(_document, _expectedVersion, _options = {}) { throw new Error('EditorRepository.compareAndSwap() must be implemented.'); }
  async delete(_id, _options = {}) { throw new Error('EditorRepository.delete() must be implemented.'); }
  async list(_options = {}) { return []; }
  async withTransaction(callback, _options = {}) { return callback({ session: null, atomic: false }); }
  async health() { return { ok: true, driver: this.constructor.name }; }
}
