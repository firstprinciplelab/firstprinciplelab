# Optimistic Actions

**Source-verified** · **Test-verified** · **Executed in this response** · **Browser integration**

**Coverage:** Example 33

## Purpose

Shows reversible client transactions without confusing local prediction with server authority.

## Level

Advanced

## Runtime

Browser control plane; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
17-optimistic/
├── optimistic-demo.mjs
├── tests/optimistic.test.js
```

## Complete Files

**File**: `examples/live/17-optimistic/optimistic-demo.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import { LiveOptimisticManager } from '#rawnode-live/browser'; let count=0; const manager=new LiveOptimisticManager({timeoutMs:1000}); await manager.begin({operationId:'increment-1',componentId:'counter',apply:()=>{count++},rollback:()=>{count--}}); manager.acknowledge('increment-1'); await manager.commit('increment-1',{count:1}); process.stdout.write(`${JSON.stringify({count,transactions:manager.snapshot()},null,2)}
`); await manager.close();
```
**File**: `examples/live/17-optimistic/tests/optimistic.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveOptimisticManager } from '#rawnode-live/browser';

test('optimistic manager commits and rolls back reversible transactions', async () => {
  let value = 0;
  const manager = new LiveOptimisticManager({ timeoutMs: 0 });
  await manager.begin({ operationId: 'ok', apply: () => value++, rollback: () => value-- });
  assert.equal(await manager.commit('ok', { value: 1 }), true);
  assert.equal(value, 1);
  assert.equal(manager.get('ok'), null, 'terminal transactions are removed');
  await manager.begin({ operationId: 'bad', apply: () => value++, rollback: () => value-- });
  assert.equal(await manager.rollback('bad', new Error('rejected')), true);
  assert.equal(value, 1);
  assert.equal(manager.get('bad'), null, 'rolled-back transactions are removed');
  assert.deepEqual(manager.snapshot(), []);
  await manager.close();
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/17-optimistic/tests/optimistic.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Apply executes immediately; commit removes the transaction; rollback invokes the inverse and removes the transaction.

## Execution Flow

```text
browser directive or public API
    → Live operation identity
    → Live browser control plane
    → LiveClientTransport
    → canonical RawSocketClient
    → LiveProtocolRouter
    → snapshot and scope verification
    → operation ledger and scheduler
    → action middleware and validation
    → component mutation and render
    → acknowledgement and live_response
    → ownership-aware browser reconciliation
    → cleanup and diagnostics
```

## Failure Behavior

A timeout becomes `outcomeUnknown`; irreversible operations must not opt into optimistic rollback.

## Cleanup

The executable examples close every runtime, scheduler, store, browser coordinator, listener, timer, observer, upload task, or cluster subscription they create. Browser examples use component scope or navigation lifecycle disposal where available. Finite Console examples do not start transports.

## Production Notes

Use explicit actions, a non-empty Live secret, server-derived identity and tenant scope, bounded payloads, production room defaults, protected internal routes, deterministic asset publication, and the canonical `node raw serve` lifecycle. Enable Redis and clustering only after health, failure, and shutdown behavior have been validated in the target environment.

## Verification

This example is source-verified against the copied canonical RawNode Live v4.0.1 server/browser graph. Any package test listed above was executed during package construction. A browser integration label does not claim browser execution; scenarios marked **Real-browser validation required** must follow `docs/BROWSER-VALIDATION.md`.

## Validation Status

- Source API checked: yes
- JavaScript syntax checked: yes
- Node test included: yes
- Executed in package validation: yes
- Real-browser execution: not claimed
- External infrastructure execution: not claimed unless explicitly stated
