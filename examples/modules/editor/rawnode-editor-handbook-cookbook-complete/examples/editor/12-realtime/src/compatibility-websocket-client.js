'use strict';

import { NativeWebSocketCompatibilityAdapter } from '../../_support/enterprise-client-source.js';

export async function createCompatibilityEditorTransport(url) {
  const transport = new NativeWebSocketCompatibilityAdapter(url, {
    ackTimeout: 10000,
  });
  await transport.connect();
  return transport;
}
