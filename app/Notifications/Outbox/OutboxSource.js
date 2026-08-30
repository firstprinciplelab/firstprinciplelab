'use strict';

export class OutboxSource {
  constructor(id) { this.id = String(id || 'outbox'); }
  async claim(_options) { throw new Error('OutboxSource.claim() is not implemented.'); }
  async renew(_message, _options) { throw new Error('OutboxSource.renew() is not implemented.'); }
  async delivered(_message, _result, _options) { throw new Error('OutboxSource.delivered() is not implemented.'); }
  async retry(_message, _error, _options) { throw new Error('OutboxSource.retry() is not implemented.'); }
  async deadLetter(_message, _error, _options) { throw new Error('OutboxSource.deadLetter() is not implemented.'); }
  async get(_id) { throw new Error('OutboxSource.get() is not implemented.'); }
  async list(_query) { throw new Error('OutboxSource.list() is not implemented.'); }
  async replay(_id, _options) { throw new Error('OutboxSource.replay() is not implemented.'); }
  async purge(_options) { throw new Error('OutboxSource.purge() is not implemented.'); }
  async diagnostics() { return { id: this.id }; }
}

export default OutboxSource;
