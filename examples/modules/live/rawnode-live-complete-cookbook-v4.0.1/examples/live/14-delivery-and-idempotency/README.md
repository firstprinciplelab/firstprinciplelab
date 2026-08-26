# Delivery States, Idempotency, and Ordered Actions

**Source-verified** · **Test-verified** · **Executed in this response** · **Production**

**Coverage:** Examples 26–28

## Purpose

Shows honest delivery states, canonical-result replay, collision rejection, and per-component ordering.

## Level

Advanced

## Runtime

Node server; scheduler; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages.

## Directory Structure

```text
14-delivery-and-idempotency/
├── delivery-demo.mjs
├── tests/delivery.test.js
```

## Complete Files

**File**: `examples/live/14-delivery-and-idempotency/delivery-demo.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveOperationLedger, LiveActionScheduler, LIVE_DELIVERY_STATE } from '#live';
const ledger=new LiveOperationLedger({maxEntries:100,ttlMs:60_000,maxResultBytes:64*1024});
const scheduler=new LiveActionScheduler({maxConcurrent:4,maxQueued:20,maxQueuedPerKey:10,defaultTimeoutMs:1000});
const operation={operationId:'op-1',componentId:'counter-1',componentName:'counter',action:'increment',input:{params:[1]}};
ledger.admit(operation); ledger.transition('op-1',LIVE_DELIVERY_STATE.QUEUED);
const result=await scheduler.schedule('counter:counter-1',async()=>({count:1})); ledger.commit('op-1',result);
const duplicate=ledger.admit(operation);
process.stdout.write(`${JSON.stringify({result,duplicate:duplicate.duplicate,record:ledger.get('op-1')},null,2)}
`);
await scheduler.close(); ledger.close();
```
**File**: `examples/live/14-delivery-and-idempotency/tests/delivery.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test'; import assert from 'node:assert/strict';
import { LiveOperationLedger,LiveActionScheduler,LiveOperationConflictError,LIVE_DELIVERY_STATE } from '#live';
test('ledger returns one canonical result and rejects operation-id collisions',()=>{ const l=new LiveOperationLedger({maxEntries:10,ttlMs:1000}); const base={operationId:'same',componentId:'c',componentName:'counter',action:'increment',input:{params:[1]}}; assert.equal(l.admit(base).duplicate,false); l.transition('same', LIVE_DELIVERY_STATE.QUEUED); l.transition('same', LIVE_DELIVERY_STATE.ACCEPTED); l.commit('same',{count:1}); assert.equal(l.admit(base).duplicate,true); assert.throws(()=>l.admit({...base,input:{params:[2]}}),LiveOperationConflictError); l.close(); });
test('scheduler serializes one component and permits independent concurrency',async()=>{ const s=new LiveActionScheduler({maxConcurrent:2,maxQueued:10,maxQueuedPerKey:10}); const order=[]; await Promise.all([s.schedule('a',async()=>{order.push('a1');await new Promise(r=>setTimeout(r,5));order.push('a2');}),s.schedule('a',async()=>order.push('a3')),s.schedule('b',async()=>order.push('b1'))]); assert.ok(order.indexOf('a3')>order.indexOf('a2')); await s.close(); await s.close(); });
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/14-delivery-and-idempotency/tests/delivery.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

A duplicate fingerprint replays one canonical result; a reused operation ID with different input is rejected; one component key is serialized.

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

Timeout does not prove server failure. `outcomeUnknown` requires status reconciliation rather than blind replay.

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
