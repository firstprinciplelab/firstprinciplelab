'use strict';

import { BaseProvider } from '../BaseProvider.mjs';

export class NullProvider extends BaseProvider {
  static providerName = 'null';
  static requiredConfig = [];
  static providerCapabilities = ['sms', 'mms', 'unicode', 'delivery-receipts', 'inbound', 'sender-id', 'idempotency'];
  async send(message) { return this.result(message, { null: true }, { messageId: `null-${message.id}`, status: 'accepted' }); }
}

export default NullProvider;
