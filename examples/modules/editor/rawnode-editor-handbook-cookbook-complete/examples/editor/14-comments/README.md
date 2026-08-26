# Comments

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Create, reply to, resolve, reopen, list, authorize, and emit events for anchored comment threads.

## Level

Advanced. This directory covers Example 29 from the progressive ladder.

## Runtime

Node.js service; RawMongo adapter in complete app.

## Prerequisites

Comment repository and authorization callback.

## Exact file structure

```text
.env.example
comments.mjs
comments.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/14-comments/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_COMMENTS_ENABLED=true
EDITOR_REQUIRE_AUTH=true
EDITOR_AUTHORIZATION_DEFAULT=deny
EDITOR_TENANCY=true
```

**File**: `examples/editor/14-comments/comments.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  CommentService,
  MemoryCommentRepository,
} from '../_support/enterprise-source.js';

const actor = { id: 'reviewer-1' };
const repository = new MemoryCommentRepository();
const events = [];
const service = new CommentService({
  repository,
  authorize: async (action, currentActor) => Boolean(currentActor?.id) && action.startsWith('comment.'),
  events: { emit: (event, payload) => events.push({ event, payload }) },
});
const thread = await service.createThread({
  documentId: 'doc-1',
  body: 'Clarify this sentence.',
  anchor: { blockId: 'p', from: 0, to: 8 },
  actor,
  metadata: { tenantId: 'tenant-a', workspaceId: 'docs' },
});
await service.reply(thread.id, { body: 'Updated in the next revision.', actor });
await service.resolve(thread.id, { actor, resolved: true });
await service.resolve(thread.id, { actor, resolved: false });
const threads = await service.list('doc-1');
process.stdout.write(`${JSON.stringify({ threads, events: events.map((row) => row.event) }, null, 2)}\n`);
```

**File**: `examples/editor/14-comments/comments.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { CommentService, MemoryCommentRepository } from '../_support/enterprise-source.js';

test('comments require bodies, authorization, and remain document scoped', async () => {
  const service = new CommentService({
    repository: new MemoryCommentRepository(),
    authorize: async (action, actor) => action.startsWith('comment.') && actor?.id === 'allowed',
  });
  const actor = { id: 'allowed' };
  const thread = await service.createThread({
    documentId: 'doc-a',
    body: 'Review',
    anchor: { blockId: 'p', from: 0, to: 3 },
    actor,
    metadata: { tenantId: 'tenant-a', workspaceId: 'docs' },
  });
  await service.reply(thread.id, { body: 'Reply', actor });
  await service.resolve(thread.id, { actor, resolved: true });
  assert.equal((await service.list('doc-a'))[0].status, 'resolved');
  await service.resolve(thread.id, { actor, resolved: false });
  assert.equal((await service.list('doc-a'))[0].status, 'open');
  assert.equal((await service.list('doc-b')).length, 0);
  await assert.rejects(
    service.createThread({ documentId: 'doc-a', body: '', actor }),
    (error) => error?.code === 'ERR_EDITOR_COMMENT',
  );
  await assert.rejects(
    service.createThread({ documentId: 'doc-a', body: 'Denied', actor: { id: 'denied' } }),
    (error) => error?.code === 'ERR_EDITOR_COMMENT_FORBIDDEN',
  );
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/14-comments/comments.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

CommentService authorizes before repository writes and emits exact comment events after persistence.

## Failure behavior

Missing threads and forbidden actions use stable CommentError codes.

## Cleanup

Repository/provider teardown; no process listeners.

## Production notes

Validate anchors against the current document and scope every query by tenant/workspace.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
