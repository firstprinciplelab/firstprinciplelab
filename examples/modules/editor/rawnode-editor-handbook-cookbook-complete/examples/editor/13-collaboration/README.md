# Presence, Remote Cursors, Transactions, and Deterministic Rebase

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Model two-client presence and transform concurrent protocol-v3 operations deterministically.

## Level

Advanced. This directory covers Example 27–28 from the progressive ladder.

## Runtime

Node.js tests plus WebSocket deployment.

## Prerequisites

Enterprise current-source bridge.

## Exact file structure

```text
.env.example
presence-cursors.js
presence.test.mjs
rebase.mjs
rebase.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/13-collaboration/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_REALTIME=true
EDITOR_REQUIRE_MEMBERSHIP=true
EDITOR_PRESENCE_TTL=45000
EDITOR_MAX_PRESENCE_BYTES=16384
EDITOR_MAX_CURSOR_BYTES=8192
```

**File**: `examples/editor/13-collaboration/presence-cursors.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

export function createPresenceController(client, editor, { throttleMs = 80 } = {}) {
  let timer = null;
  const remote = new Map();
  const offPresence = client.on('presence', (payload) => {
    const data = payload?.payload || payload;
    const member = data?.member || data?.presence;
    if (!member?.connectionId) return;
    if (data.type === 'leave') remote.delete(member.connectionId);
    else remote.set(member.connectionId, member);
    editor.renderRemoteSelections?.(Array.from(remote.values()));
  });
  const sendSelection = (selection) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      client.updatePresence({
        cursor: selection?.focus || null,
        selection,
        status: 'editing',
      });
    }, throttleMs);
  };
  editor.addEventListener('editor:selection', (event) => sendSelection(event.detail));
  return {
    remote,
    destroy() {
      clearTimeout(timer);
      offPresence?.();
      remote.clear();
    },
  };
}
```

**File**: `examples/editor/13-collaboration/presence.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { PresenceService } from '../_support/enterprise-source.js';

const member = (connectionId, offset) => ({
  documentId: 'doc',
  connectionId,
  actor: { id: `user-${connectionId}` },
  state: { cursor: { blockId: 'p', offset } },
});

test('presence joins, updates, lists, and removes disconnected members', async () => {
  const presence = new PresenceService({ ttl: 1_000 });
  const first = await presence.join(member('a', 1));
  await presence.join(member('b', 2));
  assert.equal(presence.list('doc').length, 2);

  await presence.update(member('a', 3));
  assert.equal(presence.list('doc').find((row) => row.connectionId === 'a').state.cursor.offset, 3);

  await presence.leave({ documentId: 'doc', connectionId: 'a' });
  assert.equal(presence.list('doc').length, 1);
  await presence.disconnect({ connectionId: 'b' });
  assert.equal(presence.list('doc').length, 0);
  assert.equal(first.connectionId, 'a');
});
```

**File**: `examples/editor/13-collaboration/rebase.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  EditorTransaction,
  RebaseEngine,
  rebaseOperations,
} from '../_support/enterprise-source.js';

const local = new EditorTransaction({
  id: 'tx-local',
  clientId: 'client-a',
  baseVersion: 4,
  operations: [{ type: 'text.replace', blockId: 'p', from: 5, to: 5, text: ' local', transactionId: 'tx-local' }],
});
const remote = {
  id: 'tx-remote',
  clientId: 'client-b',
  version: 5,
  operations: [{ type: 'text.replace', blockId: 'p', from: 0, to: 0, text: 'remote ', transactionId: 'tx-remote' }],
};
const primitive = rebaseOperations(local.operations, remote.operations);
const rebased = new RebaseEngine().rebase(local, [remote]);
process.stdout.write(`${JSON.stringify({ primitive, rebased }, null, 2)}\n`);
```

**File**: `examples/editor/13-collaboration/rebase.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorTransaction, RebaseEngine } from '../_support/enterprise-source.js';

test('enterprise rebase shifts non-overlapping text edits deterministically', () => {
  const local = new EditorTransaction({
    id: 'b',
    baseVersion: 1,
    operations: [{ type: 'text.replace', blockId: 'p', from: 4, to: 4, text: 'B', transactionId: 'b' }],
  });
  const remote = {
    id: 'a',
    version: 2,
    operations: [{ type: 'text.replace', blockId: 'p', from: 0, to: 0, text: 'AA', transactionId: 'a' }],
  };
  const rebased = new RebaseEngine().rebase(local, [remote]);
  assert.equal(rebased.baseVersion, 2);
  assert.equal(rebased.operations[0].from, 6);
  assert.deepEqual(rebased.rebase.dropped, []);
  assert.equal(rebased.id, 'b');
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/13-collaboration/presence.test.mjs
node --test examples/editor/13-collaboration/rebase.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Join records presence, transaction commits establish canonical versions, and RebaseEngine transforms local operations after remote operations.

## Failure behavior

Causally obsolete operations are returned in rebase.dropped; conflicts are not mislabeled as CRDT/OT.

## Cleanup

Disconnect removes presence membership and listeners.

## Production notes

Use Redis fanout for multi-node presence and keep payloads/throttle policies bounded.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
