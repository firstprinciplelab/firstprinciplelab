# Request Batching

**Source-verified** · **Test-verified** · **Executed in this response** · **Browser integration**

**Coverage:** Example 29

## Purpose

Shows latest-only and ordered request bundling above the canonical transport.

## Level

Advanced

## Runtime

Browser control plane; protocol; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
15-batching/
├── batching-demo.mjs
├── tests/batching.test.js
```

## Complete Files

**File**: `examples/live/15-batching/batching-demo.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveRequestBundler } from '#rawnode-live/browser';
const sent=[];
const bundler=new LiveRequestBundler({supportsBatch:()=>true,sendBatch:async({batchId,operations})=>{sent.push({batchId,operations});return operations.map(op=>({operationId:op.operationId,status:'acknowledged'}));},maxActions:8,maxBytes:4096});
const first=bundler.enqueue({componentId:'c1',action:'search',params:['a']},{mode:'latest-only'});
const second=bundler.enqueue({componentId:'c1',action:'search',params:['ab']},{mode:'latest-only'});
const third=bundler.enqueue({componentId:'c2',action:'refresh',params:[]},{mode:'serial'});
await bundler.flush(); process.stdout.write(`${JSON.stringify({results:await Promise.all([first,second,third]),sent},null,2)}
`); bundler.close();
```
**File**: `examples/live/15-batching/tests/batching.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import test from 'node:test'; import assert from 'node:assert/strict'; import { LiveRequestBundler } from '#rawnode-live/browser';
test('latest-only batching settles superseded operations and flushes admitted work',async()=>{ const batches=[]; const b=new LiveRequestBundler({supportsBatch:()=>true,sendBatch:async({operations})=>{batches.push(operations);return operations.map(o=>({operationId:o.operationId,status:'acknowledged'}));}}); const a=b.enqueue({operationId:'a',componentId:'c',action:'search'},{mode:'latest-only'}); const z=b.enqueue({operationId:'z',componentId:'c',action:'search'},{mode:'latest-only'}); await b.flush(); assert.equal((await a).status,'superseded'); assert.equal((await z).status,'acknowledged'); assert.equal(batches[0].length,1); b.close(); });
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/15-batching/tests/batching.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Superseded work settles immediately and admitted operations flush with individual identities.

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

Batching does not erase per-operation acknowledgements, scheduling, validation, or idempotency.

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
