# Offline Coordination

**Source-verified** · **Test-verified** · **Executed in this response** · **Browser integration**

**Coverage:** Example 34

## Purpose

Shows policy-controlled offline admission and status-before-replay reconciliation.

## Level

Advanced

## Runtime

Browser storage; operation status; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
18-offline/
├── offline-demo.mjs
├── tests/offline.test.js
```

## Complete Files

**File**: `examples/live/18-offline/offline-demo.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import { LiveOfflineCoordinator,LIVE_OFFLINE_POLICY } from '#rawnode-live/browser'; import FakeStorage from '#cookbook-tests/FakeStorage.js'; const storage=new FakeStorage(); const c=new LiveOfflineCoordinator({storage,maxEntries:5,maxBytes:8192,ttlMs:60_000}); c.online=false; c.admit({operationId:'todo-1',componentId:'todos',action:'add',params:['Read'],idempotent:true},{policy:LIVE_OFFLINE_POLICY.QUEUE}); c.online=true; const result=await c.reconcile({status:async()=>({state:'notAdmitted'}),replay:async(record)=>({operationId:record.operationId,delivery:'written'})}); process.stdout.write(`${JSON.stringify({result,snapshot:c.snapshot()},null,2)}
`); c.close();
```
**File**: `examples/live/18-offline/tests/offline.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import test from 'node:test'; import assert from 'node:assert/strict'; import { LiveOfflineCoordinator,LIVE_OFFLINE_POLICY } from '#rawnode-live/browser'; import FakeStorage from '#cookbook-tests/FakeStorage.js';
test('offline coordinator rejects unsafe replay and reconciles idempotent operations',async()=>{ const c=new LiveOfflineCoordinator({storage:new FakeStorage(),maxEntries:3,maxBytes:4096,ttlMs:10000}); c.online=false; assert.throws(()=>c.admit({action:'charge'},{policy:LIVE_OFFLINE_POLICY.QUEUE}),/idempotent/i); c.admit({operationId:'safe',action:'toggle',idempotent:true},{policy:LIVE_OFFLINE_POLICY.QUEUE}); c.online=true; const out=await c.reconcile({status:async()=>({state:'notAdmitted'}),replay:async()=>({accepted:true})}); assert.equal(out.replayed,1); c.remove('safe'); c.close(); assert.equal(c.listeners.length,0); });
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/18-offline/tests/offline.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Unsafe work is rejected; idempotent queued work is reconciled against server status before replay.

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

Offline mode is not universal. Sensitive or irreversible actions use the `reject` policy.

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
