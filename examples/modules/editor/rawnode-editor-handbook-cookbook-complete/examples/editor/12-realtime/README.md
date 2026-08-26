# Compatibility WebSocket and Preferred RawSocket Transport

**Source-verified** · **Test-verified** · **Executed in this response** · **Integration example** · **Deployment validation required** · **Compatibility example**

## Purpose

Separate the legacy native-WebSocket path from the recommended RawSocketClient adapter and compiler-owned backend routes.

## Level

Advanced. This directory covers Example 25–26 from the progressive ladder.

## Runtime

Browser plus RawNode WebSocket.

## Prerequisites

Canonical WebSocket provider and RawSocketClient assets.

## Exact file structure

```text
.env.example
backend-routes.js
native-websocket-compatibility.js
rawsocket-client.js
rawsocket-transport.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/12-realtime/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_REALTIME=true
EDITOR_REALTIME_SERVER_REQUIRED=true
EDITOR_REALTIME_NAMESPACE=/editor
EDITOR_ACK_TIMEOUT=10000
EDITOR_MAX_PENDING=256
WS_ENABLED=true
WS_PATH=/realtime
WS_ALLOWED_ORIGINS=https://docs.example.test
```

**File**: `examples/editor/12-realtime/backend-routes.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { registerEditorRealtimeRoutes } from '../_support/enterprise-source.js';

export default function registerEditorWebSocketRoutes(router, app) {
  const runtime = app.resolve('rawnode.editor.enterprise');
  return registerEditorRealtimeRoutes(router, runtime.gateway, {
    namespace: '/editor',
    namePrefix: 'editor.',
  });
}
```

**File**: `examples/editor/12-realtime/native-websocket-compatibility.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { NativeWebSocketCompatibilityAdapter } from '../_support/enterprise-client-source.js';

export async function createCompatibilityEditorTransport(url) {
  const transport = new NativeWebSocketCompatibilityAdapter(url, {
    ackTimeout: 10000,
  });
  await transport.connect();
  return transport;
}
```

**File**: `examples/editor/12-realtime/rawsocket-client.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { RawSocketClient } from '#rawsocket-client';
import {
  EditorRealtimeClient,
  RawSocketTransport,
} from '../_support/enterprise-client-source.js';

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
```

**File**: `examples/editor/12-realtime/rawsocket-transport.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorRealtimeClient, RawSocketTransport } from '../_support/enterprise-client-source.js';
import { FakeRawSocketClient } from '../_support/enterprise-source.js';

function envelope(payload) { return { protocol: 'rawnode.editor', version: 3, payload }; }

test('preferred realtime client delegates the physical connection and ACKs to RawSocket transport', async () => {
  const socket = new FakeRawSocketClient();
  socket
    .handle('editor:join', ({ documentId }) => envelope({ documentId, document: { id: 'doc', version: 0, blocks: [] }, serverVersion: 0 }))
    .handle('editor:transact', ({ payload }) => ({ payload: { transaction: payload.transaction, documentVersion: 1 } }))
    .handle('editor:leave', () => ({ payload: { ok: true } }));
  const snapshots = [];
  const client = new EditorRealtimeClient({
    transport: new RawSocketTransport(socket),
    documentId: 'doc',
    applySnapshot: async (document) => snapshots.push(document),
  });
  await client.connect();
  const ack = await client.submit({ id: 'tx-1', operations: [] });
  assert.equal(snapshots.length, 1);
  assert.equal(ack.documentVersion, 1);
  assert.equal(socket.sent.filter((row) => row.ack).length, 2);
  await client.destroy();
  assert.equal(socket.connected, false);
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/12-realtime/rawsocket-transport.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

RawSocketClient owns connection, authentication, ACKs, recovery, framing, and backpressure; RawSocketTransport adapts it to the Editor client.

## Failure behavior

ACK timeouts use ERR_EDITOR_ACK_TIMEOUT; disconnect keeps transactions queued for replay.

## Cleanup

Destroy Editor client/transport and let RawSocketClient close its one socket.

## Production notes

Never instantiate a second WebSocket in the normal Editor path.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
