"use strict";

const { BaseProvider } = require('./BaseProvider.cjs');

class NullProvider extends BaseProvider {
  static providerName = 'null';
  static capabilities = ['sms', 'mms', 'unicode', 'status-callback', 'client-reference', 'idempotency'];
  constructor(config = {}, context = {}) { super(config, { ...context, name: 'null' }); }
  async send(message) {
    return this.result(message, { durationMs: 0, json: { id: message.id, status: 'accepted', null: true } }, { providerMessageId: message.id });
  }
}

module.exports = { NullProvider };
