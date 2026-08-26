'use strict';

import { BaseProvider } from '../BaseProvider.mjs';
import { maskPhone } from '../../observability/Redactor.mjs';

export class LogProvider extends BaseProvider {
  static providerName = 'log';
  static requiredConfig = [];
  static providerCapabilities = ['sms', 'mms', 'unicode', 'delivery-receipts', 'inbound', 'sender-id', 'idempotency'];
  async send(message) {
    const entry = { id: message.id, to: maskPhone(Array.isArray(message.to) ? message.to[0] : message.to), segments: message.segments, encoding: message.encoding, media: message.mediaUrls?.length || 0 };
    this.logger?.info?.('[phone:log-provider] accepted', entry) ?? this.logger?.log?.(`[phone:log-provider] accepted ${JSON.stringify(entry)}`);
    return this.result(message, entry, { messageId: `log-${message.id}`, status: 'accepted' });
  }
}

export default LogProvider;
