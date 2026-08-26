# Tenant and Workspace Isolation

**Source-verified** · **Test-verified** · **Executed in this response** · **Application extension**

## Purpose

Propagate tenant/workspace context through repository options, rooms, comments, revisions, workflow, and audit.

## Level

Advanced. This directory covers Example 37 from the progressive ladder.

## Runtime

Node.js AsyncLocalStorage / full RawNode app.

## Prerequisites

Identity middleware and scoped indexes.

## Exact file structure

```text
.env.example
tenant-context.js
tenant-isolation.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/18-tenancy/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_TENANCY=true
EDITOR_TENANCY_REQUIRED=true
EDITOR_TENANT_HEADER=x-tenant-id
EDITOR_WORKSPACE_HEADER=x-workspace-id
AUTH_TENANCY=true
```

**File**: `examples/editor/18-tenancy/tenant-context.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { createEditorContext } from 'rawnode/editor';

export function editorContextFromTrustedRequest(req) {
  const actor = req.user;
  const tenantId = req.tenant?.id;
  const workspaceId = req.workspace?.id;
  if (!actor || !tenantId || !workspaceId) throw new Error('Trusted actor, tenant, and workspace middleware must run before Editor handlers.');
  return createEditorContext({
    actor,
    user: actor,
    actorId: actor.id,
    tenantId,
    workspaceId,
    requestId: req.id,
    traceId: req.traceId,
    transport: 'http',
    signal: req.signal,
  });
}

export function editorRoom(documentId, context) {
  return `editor:${encodeURIComponent(context.tenantId)}:${encodeURIComponent(context.workspaceId)}:${encodeURIComponent(documentId)}`;
}
```

**File**: `examples/editor/18-tenancy/tenant-isolation.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('same document id is isolated by tenant and workspace', async () => {
  const harness = createEditorTestHarness({ seed: 'tenancy' });
  try {
    const a = harness.context({ actorId: 'a', tenantId: 'tenant-a', workspaceId: 'docs' });
    const b = harness.context({ actorId: 'b', tenantId: 'tenant-b', workspaceId: 'docs' });
    await harness.engine.create(harness.document({ id: 'shared', title: 'Tenant A', tenantId: 'tenant-a', workspaceId: 'docs' }), a);
    await harness.engine.create(harness.document({ id: 'shared', title: 'Tenant B', tenantId: 'tenant-b', workspaceId: 'docs' }), b);
    assert.equal((await harness.engine.get('shared', { context: a })).title, 'Tenant A');
    assert.equal((await harness.engine.get('shared', { context: b })).title, 'Tenant B');
    assert.equal(await harness.engine.get('shared', { context: harness.context({ tenantId: 'tenant-c', workspaceId: 'docs' }), create: false }), null);
  } finally {
    await harness.close();
  }
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/18-tenancy/tenant-isolation.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

One request/realtime action enters a scope; every durable query includes both scope keys; room names include canonical document scope.

## Failure behavior

Missing scope fails before storage access; cross-tenant reads return no document or forbidden.

## Cleanup

AsyncLocalStorage scopes end with the callback.

## Production notes

Do not enable required tenancy until every HTTP/WS/console entrypoint supplies scope.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
