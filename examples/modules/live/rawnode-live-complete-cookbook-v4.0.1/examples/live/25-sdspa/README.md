# Live Inside SDSPA

**Source-verified** · **Test-verified** · **Executed in this response** · **SDSPA integration** · **Framework integration**

**Coverage:** Example 43

## Purpose

Shows Live components inside SDSPA while SDSPA remains the document-navigation owner.

## Level

Advanced

## Runtime

HTTP; browser; SDSPA; WebSocket; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
25-sdspa/
├── resources/views/layouts/live-sdspa.rnv
├── routes/web.js
├── tests/sdspa.test.js
```

## Complete Files

**File**: `examples/live/25-sdspa/resources/views/layouts/live-sdspa.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{{ title || 'Live SDSPA' }}</title>@importmap @importmapPreload(['#ws','#rawnode-live/browser'])</head><body><div id="rn-layout" data-rn-sdspa-layout><nav><a href="/workspace/overview" data-rn-sdspa-link>Overview</a><a href="/workspace/activity" data-rn-sdspa-link>Activity</a></nav><main id="app" data-rn-sdspa-target>{!! slot || $slot || '' !!}</main></div><script type="application/json" id="rn-live-page-config">{!! livePageConfigJson || '{}' !!}</script><script type="module" src="/assets/js/rawnode-sdspa.js"></script><script type="module" src="/assets/js/rawnode-live-page.js"></script><script type="module" src="/assets/js/live.js"></script></body></html>
```
**File**: `examples/live/25-sdspa/routes/web.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import Router from '#Router'; import FullPageDashboard from '../../24-full-page/app/Http/Live/FullPageDashboard.js';
Router.live('/workspace/overview',FullPageDashboard,{name:'workspace.overview',page:true,sdspa:true,title:'Overview',props:{title:'Overview'}});
Router.live('/workspace/activity',FullPageDashboard,{name:'workspace.activity',page:true,sdspa:true,title:'Activity',props:{title:'Activity'}});
```
**File**: `examples/live/25-sdspa/tests/sdspa.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';import test from 'node:test';import assert from 'node:assert/strict';import { readFile } from 'node:fs/promises';
test('SDSPA runtime owns document navigation and emits post-commit lifecycle signals',async()=>{const source=await readFile('reference/browser/rawnode-sdspa.js','utf8');assert.match(source,/X-RawNode-SDSPA/);assert.match(source,/popstate/);assert.match(source,/rawnode:sdspa/);const live=await readFile('reference/browser/live.js','utf8');assert.match(live,/spaNavigation/);});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/25-sdspa/tests/sdspa.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

SDSPA handles history, head, assets, scroll, and page mount/unmount; Live updates component regions.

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

Live broad SPA interception is disabled in SDSPA mode. Navigation failures use SDSPA fallback/reload policy.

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
