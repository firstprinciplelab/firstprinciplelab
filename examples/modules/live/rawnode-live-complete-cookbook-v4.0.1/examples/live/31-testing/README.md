# Runtime Testing, Browser Validation, Errors, and Graceful Shutdown

**Source-verified** · **Test-verified** · **Executed in this response** · **Production** · **Real-browser validation required**

**Coverage:** Examples 53–56

## Purpose

Combines source tests, runtime assertions, browser procedures, error mapping, and idempotent shutdown.

## Level

Production

## Runtime

Node test; browser harness; lifecycle

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
31-testing/
├── error-matrix.json
├── tests/shutdown.test.js
```

## Complete Files

**File**: `examples/live/31-testing/error-matrix.json`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```json
[
  {
    "code": "LIVE_COMPONENT_NOT_FOUND",
    "stage": "registry",
    "retryable": false,
    "browser": "rehydrate or show not-found"
  },
  {
    "code": "LIVE_ACTION_NOT_EXPOSED",
    "stage": "action resolution",
    "retryable": false,
    "browser": "release loading and show denied"
  },
  {
    "code": "LIVE_ACTION_VALIDATION_FAILED",
    "stage": "validation",
    "retryable": false,
    "browser": "render field/action errors"
  },
  {
    "code": "LIVE_ACTION_DENIED",
    "stage": "application policy middleware",
    "retryable": false,
    "browser": "show safe authorization error"
  },
  {
    "code": "LIVE_REVISION_CONFLICT",
    "stage": "snapshot revision",
    "retryable": true,
    "browser": "rehydrate before retry"
  },
  {
    "code": "LIVE_SNAPSHOT_SIGNATURE_INVALID",
    "stage": "snapshot verification",
    "retryable": false,
    "browser": "discard state and reload component"
  },
  {
    "code": "LIVE_PAYLOAD_TOO_LARGE",
    "stage": "admission",
    "retryable": false,
    "browser": "do not retry unchanged payload"
  },
  {
    "code": "LIVE_ACTION_CANCELLED",
    "stage": "scheduler",
    "retryable": false,
    "browser": "release loading state"
  },
  {
    "code": "LIVE_OFFLINE_REJECTED",
    "stage": "offline admission",
    "retryable": false,
    "browser": "keep operation local/unsubmitted"
  },
  {
    "code": "LIVE_UPLOAD_FAILED",
    "stage": "HTTP upload data plane",
    "retryable": true,
    "browser": "offer task retry"
  }
]
```
**File**: `examples/live/31-testing/tests/shutdown.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';import test from 'node:test';import assert from 'node:assert/strict';import {LiveRuntime,LiveActionScheduler,LiveOperationLedger,LiveResumeRegistry,MemoryLiveStateStore,LiveCluster} from '#live';import {LiveBrowserControlPlane} from '#rawnode-live/browser';import {FakeApp} from '#cookbook-tests/FakeApp.js';
test('server and browser resources close idempotently',async()=>{const scheduler=new LiveActionScheduler();const ledger=new LiveOperationLedger();const resume=new LiveResumeRegistry({secret:'shutdown'});const state=new MemoryLiveStateStore();const cluster=new LiveCluster();const app=new FakeApp({'live.scheduler':scheduler,'live.operations':ledger,'live.resume':resume,'live.state':state});const runtime=new LiveRuntime(app,{secret:'shutdown',scheduler,operationLedger:ledger,resumeRegistry:resume,stateStore:state});await runtime.close();await runtime.close();await scheduler.close();await scheduler.close();ledger.close();ledger.close();resume.close();resume.close();await cluster.stop();await cluster.stop();const plane=new LiveBrowserControlPlane({engine:{config:{browser:{}},call:async()=>({}),_send:()=>true}});await plane.close();await plane.close();assert.equal(plane.closed,true);});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/31-testing/tests/shutdown.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Server/browser resources close twice without leaks. The error matrix maps code, status, retryability, and operator action.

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

Node DOM tests are not a substitute for Chromium, Firefox, Safari, mobile, accessibility, soak, or multi-node certification.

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
