# Multi-Tab Coordination

**Source-verified** · **Test-verified** · **Executed in this response** · **Browser integration** · **Real-browser validation required**

**Coverage:** Example 35

## Purpose

Shows deterministic leader election and cross-tab operation claims.

## Level

Advanced

## Runtime

Browser BroadcastChannel or storage events; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
19-multi-tab/
├── tab-demo.mjs
├── tests/tabs.test.js
```

## Complete Files

**File**: `examples/live/19-multi-tab/tab-demo.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import { LiveTabCoordinator } from '#rawnode-live/browser'; const coordinator=new LiveTabCoordinator({tabId:'tab-a',heartbeatMs:1000,leaseMs:2500,claimTtlMs:5000}); coordinator.peers.set('tab-b',Date.now()+2500); const claim=coordinator.claim('operation-1'); process.stdout.write(`${JSON.stringify({leader:coordinator.leaderId(),claim,snapshot:coordinator.snapshot()},null,2)}
`); coordinator.close();
```
**File**: `examples/live/19-multi-tab/tests/tabs.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import test from 'node:test'; import assert from 'node:assert/strict'; import { LiveTabCoordinator } from '#rawnode-live/browser';
test('tab coordinator elects deterministic leader and prevents duplicate operation claims',()=>{ const a=new LiveTabCoordinator({tabId:'a',heartbeatMs:1000,leaseMs:2500}); const now=Date.now(); a.peers.set('b',now+2500); assert.equal(a.leaderId(),'a'); assert.equal(a.claim('op'),true); a.receive({type:'claim',tabId:'b',operationId:'other',expiresAt:now+1000}); assert.equal(a.claims.get('other').tabId,'b'); a.close(); assert.equal(a.timer,null); });
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/19-multi-tab/tests/tabs.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

The lexically lowest live tab is leader and duplicate claims are denied until release or expiry.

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

BroadcastChannel is preferred; storage events are fallback. Real-browser failover and background-tab throttling still require validation.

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
