'use strict';

import { defineService } from '#microservice/contracts';

export class ChatContract {
  static definition = defineService('chat', {
    version: '1.0.0',
    operations: {
      execute: {
        kind: 'command',
        idempotent: true,
        idempotency: { required: true },
        transports: ['local', 'tcp', 'http'],
        input: { /* RawNode Validator schema */ },
        output: { /* RawNode Validator schema */ },
      },
    },
  });
}

export default ChatContract.definition;
