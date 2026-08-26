'use strict';

import { RawSocketClient } from '#rawsocket-client';
import {
  EditorRealtimeClient,
  RawSocketTransport,
} from '../../_support/enterprise-client-source.js';

export async function connectRealtimeEditor({ documentId, endpoint, offlineQueue, applySnapshot, applyRemote, rebase }) {
  const socket = new RawSocketClient(endpoint, {
    namespace: '/editor',
    autoConnect: false,
    reconnection: true,
    offlineQueue: true,
    maxQueueMessages: 1024,
    maxQueueBytes: 1024 * 1024,
    ackTimeout: 10000,
  });
  const transport = new RawSocketTransport(socket, { ackTimeout: 10000 });
  const client = new EditorRealtimeClient({
    transport,
    documentId,
    offlineQueue,
    applySnapshot,
    applyRemote,
    rebase,
  });
  await client.connect({ presence: { status: 'editing' } });
  return {
    socket,
    transport,
    client,
    async close() {
      await client.destroy();
    },
  };
}
