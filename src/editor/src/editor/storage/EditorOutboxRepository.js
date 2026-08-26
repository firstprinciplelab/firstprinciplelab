'use strict';

export class EditorOutboxRepository {
  async enqueue(_event, _options = {}) { return null; }
  async pending(_options = {}) { return []; }
  async markPublished(_id, _options = {}) { return null; }
  async markFailed(_id, _error, _options = {}) { return null; }
  async health() { return { ok: true, driver: this.constructor.name }; }
}
