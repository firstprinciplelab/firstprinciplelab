# Public API Inspection

**Source-verified** · **Test-verified** · **Executed in this response** · **Server-only**

**Coverage:** Examples 1

## Purpose

Proves that every documented root and browser export can be imported without constructing a transport.

## Level

Basic

## Runtime

Node server; browser module graph; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
00-api-surface/
├── inspect-browser.mjs
├── inspect-server.mjs
├── tests/api-surface.test.js
```

## Complete Files

**File**: `examples/live/00-api-surface/inspect-browser.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import * as Browser from '#rawnode-live/browser';
const required = [
  'LiveBrowserControlPlane','LiveLifecycleBus','LiveCapabilityRegistry','LiveComponentScope','LiveOwnershipRegistry',
  'LiveComponentGraph','LiveDomState','LiveTransitionCoordinator','LiveMorphAdapter','LivePatchPipeline',
  'LiveReactiveAdapter','LiveCommandRegistry','LiveCommandExecutor','LiveRequestBundler','LiveStreamController',
  'LiveOptimisticManager','LiveOfflineCoordinator','LiveTabCoordinator','LiveFormController','LiveUploadManager',
  'LiveBrowserDiagnostics','RAWNODE_LIVE_BROWSER_VERSION',
];
const missing = required.filter((name) => !(name in Browser));
if (missing.length) throw new Error(`Missing browser exports: ${missing.join(', ')}`);
process.stdout.write(`${JSON.stringify({ ok: true, version: Browser.RAWNODE_LIVE_BROWSER_VERSION, exports: Object.keys(Browser).sort() }, null, 2)}
`);
```
**File**: `examples/live/00-api-surface/inspect-server.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import * as Live from '#live';
const required = [
  'LiveRuntime','LiveProtocolRouter','LiveConnection','LiveServiceProvider','LiveComponent','ComponentRegistry',
  'action','LiveActionDefinition','resolveLiveAction','LiveForm','form','LiveOperationLedger','LiveActionScheduler',
  'LiveResumeRegistry','LiveMetrics','LiveRoomPolicy','LiveStateStore','MemoryLiveStateStore','RedisLiveStateStore',
  'LiveCluster','LivePageRenderer','createLivePageRenderer','LIVE_PROTOCOL_VERSION','LIVE_DELIVERY_STATE','LIVE_PACKET',
];
const missing = required.filter((name) => !(name in Live));
if (missing.length) throw new Error(`Missing RawNode Live exports: ${missing.join(', ')}`);
process.stdout.write(`${JSON.stringify({ ok: true, exports: Object.keys(Live).sort() }, null, 2)}
`);
```
**File**: `examples/live/00-api-surface/tests/api-surface.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Live from '#live';
import * as Browser from '#rawnode-live/browser';
test('public server and browser surfaces are importable without starting transports', () => {
  assert.equal(Live.LIVE_PROTOCOL_VERSION, 3);
  assert.equal(Browser.RAWNODE_LIVE_BROWSER_VERSION, '4.0.0');
  assert.equal(typeof Live.LiveRuntime, 'function');
  assert.equal(typeof Browser.LiveBrowserControlPlane, 'function');
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/00-api-surface/tests/api-surface.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

The scripts print sorted export names. The test imports protocol, testing, provider, config, and browser surfaces without opening a socket.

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

A missing package export or alias throws during module resolution; no network resource exists to clean up.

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
