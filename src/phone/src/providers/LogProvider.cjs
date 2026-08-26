"use strict";

const { BaseProvider } = require('./BaseProvider.cjs');
const { maskPhone } = require('../support/utilities.cjs');

class LogProvider extends BaseProvider {
  static providerName = 'log';
  static capabilities = ['sms', 'mms', 'unicode', 'status-callback', 'client-reference', 'idempotency'];
  constructor(config = {}, context = {}) { super(config, { ...context, name: 'log' }); }
  async send(message) {
    this.logger.info?.('Phone message accepted by log provider.', {
      messageId: message.id,
      to: maskPhone(message.to),
      segments: message.encoding.segments,
      encoding: message.encoding.encoding,
      mediaCount: message.mediaUrls.length,
    });
    const raw = { id: message.id, status: 'accepted', provider: 'log' };
    return this.result(message, { durationMs: 0, json: raw }, { providerMessageId: message.id, raw });
  }
}

module.exports = { LogProvider };
