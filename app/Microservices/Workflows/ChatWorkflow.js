'use strict';

import { defineSaga } from '#microservice/workflows';

export const ChatWorkflow = defineSaga('chat', {
  version: '1.0.0',
  steps: [
    {
      name: 'execute',
      retries: 2,
      async execute(input, { client }) {
        return await client('service-name').commandName(input, { idempotencyKey: input.idempotencyKey });
      },
      async compensate(result, input, { client }) {
        await client('service-name').compensate({ result, input }, { idempotencyKey: 'compensate:' + input.idempotencyKey });
      },
    },
  ],
});

export default ChatWorkflow;
