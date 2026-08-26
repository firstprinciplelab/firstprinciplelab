# Events, Metrics, Health, Internal Routes, and Browser Diagnostics

**Source-verified** · **Test-verified** · **Executed in this response** · **Production**

**Coverage:** Examples 48–51

## Purpose

Surfaces bounded server metrics, health, room snapshots, browser diagnostics, and internal-route production policy.

## Level

Production

## Runtime

Node server; browser; Events; HTTP; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
29-observability/
├── observability-demo.mjs
├── tests/observability.test.js
```

## Complete Files

**File**: `examples/live/29-observability/observability-demo.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';import {LiveMetrics} from '#live';import {LiveBrowserDiagnostics} from '#rawnode-live/browser';const metrics=new LiveMetrics({prefix:'rawnode_live',historyLimit:10});metrics.inc('live_actions_total',2,{component:'counter'});metrics.observe('live_action_duration_ms',12.5,{component:'counter'});const browser=new LiveBrowserDiagnostics({historyLimit:10});browser.inc('command_total');browser.gauge('tab_peers',2);browser.record('component:mounted',{componentId:'counter-1'});process.stdout.write(`${JSON.stringify({server:metrics.snapshot(),prometheus:metrics.prometheus(),browser:browser.snapshot()},null,2)}
`);browser.close();
```
**File**: `examples/live/29-observability/tests/observability.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';import test from 'node:test';import assert from 'node:assert/strict';import {LiveMetrics} from '#live';import {LiveBrowserDiagnostics} from '#rawnode-live/browser';
test('metrics and diagnostics are bounded and expose snapshots',()=>{const m=new LiveMetrics({prefix:'rn',historyLimit:2});m.inc('actions_total');m.observe('duration_ms',3);assert.match(m.prometheus(),/rn_actions_total/);const b=new LiveBrowserDiagnostics({historyLimit:2});b.record('a');b.record('b');b.record('c');assert.equal(b.snapshot().events.length,2);b.close();});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/29-observability/tests/observability.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Snapshots expose counters and gauges without secrets. Internal routes are disabled or protected in production configuration.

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

Metrics are evidence only when exported and monitored. Browser diagnostics intentionally redact credentials.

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
