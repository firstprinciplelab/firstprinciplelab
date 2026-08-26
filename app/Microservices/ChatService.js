'use strict';

import { defineService } from '#microservice/contracts';

export const definition = defineService('chat', {
  version: '1.0.0',
  description: 'chat domain service.',
  operations: {
    health: { kind: 'query', idempotent: true, transports: ['local', 'tcp', 'http'] },
  },
});

export class ChatService {
  async health(_payload, context) {
    return { ok: true, service: context.service.name, at: Date.now() };
  }
}

export default { definition, handlers: new ChatService() };
