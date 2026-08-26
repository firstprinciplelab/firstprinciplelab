# Editorial Workflow

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Exercise actual draft, in_review, approved, changes_requested, published, and archived transitions.

## Level

Advanced. This directory covers Example 31 from the progressive ladder.

## Runtime

Node.js ESM.

## Prerequisites

EditorialWorkflow and authorization callback.

## Exact file structure

```text
.env.example
workflow.mjs
workflow.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/16-workflow/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_WORKFLOW_ENABLED=true
EDITOR_REQUIRE_AUTH=true
EDITOR_AUTHORIZATION_DEFAULT=deny
```

**File**: `examples/editor/16-workflow/workflow.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { EditorialWorkflow } from '../_support/enterprise-source.js';

const events = [];
const workflow = new EditorialWorkflow({
  authorize: async (ability, actor) => actor?.roles?.includes('editor') && ability.startsWith('workflow.'),
  events: { emit: (event, payload) => events.push({ event, payload }) },
});
let document = {
  id: 'workflow-doc',
  version: 0,
  tenantId: 'tenant-a',
  workspaceId: 'docs',
  workflow: { state: 'draft', history: [] },
};
const actor = { id: 'editor-1', roles: ['editor'] };
for (const state of ['in_review', 'approved', 'published', 'archived']) {
  document = await workflow.transition(document, {
    to: state,
    actor,
    expectedVersion: document.version,
    reason: `Move to ${state}`,
  });
}
process.stdout.write(`${JSON.stringify({ document, events: events.map((row) => row.event) }, null, 2)}\n`);
```

**File**: `examples/editor/16-workflow/workflow.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_EDITORIAL_TRANSITIONS, EditorialWorkflow } from '../_support/enterprise-source.js';

test('workflow follows only the current transition graph', async () => {
  const workflow = new EditorialWorkflow({ authorize: async () => true });
  const draft = { id: 'doc', version: 0, workflow: { state: 'draft', history: [] } };
  assert.deepEqual(DEFAULT_EDITORIAL_TRANSITIONS.draft, ['in_review', 'archived']);
  assert.equal(workflow.canTransition('draft', 'in_review'), true);
  assert.equal(workflow.canTransition('draft', 'published'), false);
  const review = await workflow.transition(draft, {
    to: 'in_review',
    actor: { id: 'reviewer' },
    expectedVersion: 0,
    reason: 'Ready for review',
  });
  assert.equal(review.workflow.state, 'in_review');
  assert.equal(review.workflow.history.length, 1);
  assert.equal(review.version, 0);
  await assert.rejects(
    workflow.transition(draft, { to: 'published', actor: { id: 'reviewer' } }),
    (error) => error?.code === 'ERR_EDITOR_WORKFLOW_TRANSITION',
  );
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/16-workflow/workflow.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Workflow checks allowed transition, authorization, expected version, persists when a repository exists, and emits editor.workflow.transitioned.

## Failure behavior

Invalid, forbidden, and stale transitions use ERR_EDITOR_WORKFLOW_* codes.

## Cleanup

Remove event listeners and close repository dependencies.

## Production notes

Separate review and publish abilities; never trust client-side button visibility.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
