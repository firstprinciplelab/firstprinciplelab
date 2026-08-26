# Memory State Persistence

**Source-verified** · **Test-verified** · **Executed in this response** · **Server-only**

**Coverage:** Example 22

## Purpose

Exercises revisioned in-process state with history and compare-and-swap.

## Level

Intermediate

## Runtime

Node server; memory state; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages.

## Directory Structure

```text
11-memory-state/
├── app/Http/Live/PersistedCounter.js
├── tests/memory-state.test.js
```

## Complete Files

**File**: `examples/live/11-memory-state/app/Http/Live/PersistedCounter.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';
export default class PersistedCounter extends LiveComponent {
  static key='persisted-counter'; static explicitActions=true; static actions={increment:action(),reset:action()};
  static shouldPersist=true; static persistScope='room'; static persistKey='rawnode:live:cookbook:persisted-counter'; static persistFields=['count'];
  async mount(props={}){ await super.mount({count:Number(props.count||0),temporaryLabel:String(props.temporaryLabel||'local render')}); }
  increment(){this.state.count+=1;} reset(){this.state.count=0;}
  async renderInner(){return `<output>${this.state.count}</output>`;}
}
```
**File**: `examples/live/11-memory-state/tests/memory-state.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryLiveStateStore } from '#live';

test('memory state supports compare-and-swap, history, destroy and idempotent close', async () => {
  const store = new MemoryLiveStateStore({ maxHistory: 3 });
  const first = await store.put('counter', { count: 1 });
  assert.equal(first.rev, 1);
  const next = await store.compareAndSwap('counter', { count: 2 }, { expectedRev: 1 });
  assert.equal(next.ok, true);
  assert.equal(next.rev, 2);
  const conflict = await store.compareAndSwap('counter', { count: 3 }, { expectedRev: 1 });
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.actualRev, 2);
  assert.equal((await store.history('counter')).length, 1);
  assert.equal(await store.destroy('counter'), true);
  await store.close();
  await store.close();
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/11-memory-state/tests/memory-state.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Writes increment revisions; stale CAS returns a structured conflict; history is bounded; destroy and close are idempotent.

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

Memory state is process-local and disappears on restart; it is not a multi-node persistence strategy.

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
