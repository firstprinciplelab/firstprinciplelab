# Metrics, Audit, Health, Events, and Graceful Shutdown

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Inspect metrics/Prometheus output, event payloads, health/readiness, diagnostics, redaction, and idempotent cleanup.

## Level

Advanced. This directory covers Example 40–41, 45 from the progressive ladder.

## Runtime

Node.js ESM / RawNode provider.

## Prerequisites

Engine or Foundation provider bindings.

## Exact file structure

```text
.env.example
events.mjs
events.test.mjs
graceful-shutdown.test.mjs
observability.mjs
observability.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/19-observability/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_OBSERVABILITY=true
EDITOR_AUDIT=true
EDITOR_HEALTH_CHECK_ON_BOOT=true
EDITOR_HEALTH_REQUIRED_CHECKS=repository,history,outbox,schema,realtime
EDITOR_HEALTH_FAIL_ON_DEGRADED=true
EDITOR_HEALTH_LOG_DETAILS=true
```

**File**: `examples/editor/19-observability/events.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { createEditorTestHarness } from 'rawnode/editor/testing';

const harness = createEditorTestHarness({ seed: 'events' });
const received = [];
const names = [
  'editor:document:created',
  'editor:operation:applied',
  'editor:document:updated',
  'editor:document:deleted',
];
for (const name of names) harness.events.on(name, (payload) => received.push({ name, payload }));
try {
  const document = await harness.create({ id: 'event-doc', text: 'Events' });
  await harness.apply(document.id, harness.operation('set_title', { id: 'event-title', baseVersion: 0, title: 'Event title' }));
  await harness.engine.delete(document.id, harness.context());
  process.stdout.write(`${JSON.stringify(received.map(({ name, payload }) => ({ name, documentId: payload?.document?.id || payload?.documentId || null })), null, 2)}\n`);
} finally {
  harness.events.removeAllListeners();
  await harness.close();
}
```

**File**: `examples/editor/19-observability/events.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('Core emits meaningful lifecycle events and listeners can be removed', async () => {
  const harness = createEditorTestHarness({ seed: 'event-test' });
  const received = [];
  const listener = (payload) => received.push(payload);
  harness.events.on('editor:operation:applied', listener);
  try {
    const document = await harness.create({ id: 'event-test-doc', text: 'Body' });
    await harness.apply(document.id, harness.operation('set_title', { id: 'event-op', baseVersion: 0, title: 'Changed' }));
    assert.equal(received.length, 1);
    harness.events.off('editor:operation:applied', listener);
    await harness.apply(document.id, harness.operation('set_title', { id: 'event-op-2', baseVersion: 1, title: 'Changed twice' }));
    assert.equal(received.length, 1);
  } finally {
    await harness.close();
  }
});
```

**File**: `examples/editor/19-observability/graceful-shutdown.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorOutboxWorker } from 'rawnode/editor';
import { createEditorTestHarness, MemoryEditorOutboxRepository } from 'rawnode/editor/testing';

test('engine and outbox shutdown are idempotent', async () => {
  const harness = createEditorTestHarness({ seed: 'shutdown' });
  const worker = new EditorOutboxWorker({ outbox: new MemoryEditorOutboxRepository(), events: null, config: { pollIntervalMs: 10 } });
  worker.start();
  await worker.close();
  await worker.close();
  await harness.close();
  await harness.close();
  assert.equal(worker.running, false);
});
```

**File**: `examples/editor/19-observability/observability.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { createEditorTestHarness } from 'rawnode/editor/testing';

const harness = createEditorTestHarness({ seed: 'observability' });
try {
  const document = await harness.create({ id: 'obs-doc', text: 'Observed' });
  await harness.apply(document.id, harness.operation('set_title', { id: 'obs-title', baseVersion: 0, title: 'Observed title' }));
  const output = {
    health: await harness.engine.health(),
    metrics: harness.engine.metricsSnapshot(),
    prometheus: harness.engine.prometheus(),
    snapshot: harness.engine.snapshot(),
  };
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
} finally {
  await harness.close();
}
```

**File**: `examples/editor/19-observability/observability.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('health, metrics, Prometheus, and snapshot remain available after operations', async () => {
  const harness = createEditorTestHarness({ seed: 'obs-test' });
  try {
    const document = await harness.create({ id: 'obs-test-doc', text: 'Body' });
    await harness.apply(document.id, harness.operation('set_title', { id: 'obs-op', baseVersion: 0, title: 'Changed' }));
    assert.equal((await harness.engine.health()).ok, true);
    assert.equal(typeof harness.engine.metricsSnapshot(), 'object');
    assert.match(harness.engine.prometheus(), /rawnode_editor/);
    assert.equal(harness.engine.snapshot().schema.version, harness.schema.version);
  } finally {
    await harness.close();
  }
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/19-observability/events.test.mjs
node --test examples/editor/19-observability/graceful-shutdown.test.mjs
node --test examples/editor/19-observability/observability.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Operations record metrics/audit; health probes dependencies; events notify best effort; outbox provides durable delivery; shutdown drains owned work.

## Failure behavior

Degraded dependencies appear in readiness without corrupting liveness semantics.

## Cleanup

Close in reverse ownership order; repeated close calls remain safe.

## Production notes

Scrape metrics, alert on readiness/outbox lag, and bound shutdown deadlines.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
