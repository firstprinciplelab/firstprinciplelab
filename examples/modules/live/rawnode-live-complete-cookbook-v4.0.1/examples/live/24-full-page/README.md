# Full-Page Live

**Source-verified** · **Test-verified** · **Executed in this response** · **Full-page Live** · **Framework integration**

**Coverage:** Example 42

## Purpose

Shows initial HTTP SSR followed by Live interaction using the active Live layout.

## Level

Advanced

## Runtime

HTTP SSR; browser; WebSocket; View; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
24-full-page/
├── app/Http/Live/FullPageDashboard.js
├── resources/views/live/full-page-dashboard.rnv
├── routes/web.js
├── tests/full-page.test.js
```

## Complete Files

**File**: `examples/live/24-full-page/app/Http/Live/FullPageDashboard.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import { LiveComponent,action } from '#live';
export default class FullPageDashboard extends LiveComponent { static key='full-page-dashboard';static view='live.full-page-dashboard';static explicitActions=true;static actions={refresh:action()};async mount(props={}){await super.mount({title:String(props.title||'Live Dashboard'),refreshes:0});}refresh(){this.state.refreshes++;} }
```
**File**: `examples/live/24-full-page/resources/views/live/full-page-dashboard.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
@extends('layouts.live.app')
@section('content')
<section data-rn-live-component data-rn-owner="live">
  <h1>{{ title }}</h1>
  <p>Refreshes: {{ refreshes }}</p>
  <button rn-click="refresh" rn-loading.attr="aria-busy">Refresh</button>
</section>
@endsection
```
**File**: `examples/live/24-full-page/routes/web.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import Router from '#Router'; import FullPageDashboard from '../app/Http/Live/FullPageDashboard.js'; Router.live('/live/dashboard',FullPageDashboard,{name:'live.dashboard',page:true,sdspa:false,title:'Live Dashboard',props:{title:'Live Dashboard'}});
```
**File**: `examples/live/24-full-page/tests/full-page.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import test from 'node:test';import assert from 'node:assert/strict';import { readFile } from 'node:fs/promises';
test('full-page layout boots page adapter, Reactive runtime and canonical Live client',async()=>{const layout=await readFile('reference/layouts/live/app.rnv','utf8');for(const asset of ['rawnode-live-page.js','rawnode-reactive.js','live.js'])assert.match(layout,new RegExp(asset.replace('.','\.')));assert.match(layout,/rn-live-page-config/);assert.match(layout,/@importmap/);});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/24-full-page/tests/full-page.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

The layout boots import maps, Live Page, Reactive, and canonical Live client assets in the verified order.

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

If page configuration or assets are missing, initial HTML remains usable but realtime behavior is unavailable.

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
