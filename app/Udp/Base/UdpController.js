'use strict';

import { ProtocolController } from '#routes/core/ProtocolController.js';

export default class UdpController extends ProtocolController {
  async dispatchDomainEvent(name, payload, request) {
    return this.events?.dispatchAsync?.(name, payload, {
      signal: request?.signal,
      context: {
        tenantId: request?.tenantId || null,
        correlationId: request?.id || null,
        source: {
          protocol: 'udp',
          route: request?.route?.nameOrSignature || null,
        },
      },
    });
  }
}
