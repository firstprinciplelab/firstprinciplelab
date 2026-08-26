# Direct Rendering and Auto-Registration

**Source-verified** · **Test-verified** · **Executed in this response** · **Framework integration**

**Coverage:** Examples 4–5

## Purpose

Demonstrates direct runtime rendering, framework helpers, View helpers, and the naming rules used by auto-registration.

## Level

Intermediate

## Runtime

Node server; RawNode framework; View; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages.

## Directory Structure

```text
03-component-rendering/
├── app/Http/Live/Admin/AuditTrail.js
├── app/Http/Live/GreetingCard.js
├── direct-render.mjs
├── resources/views/live/admin/audit-trail.rnv
├── resources/views/live/greeting-card.rnv
├── resources/views/pages/rendering.rnv
├── tests/rendering.test.js
```

## Complete Files

**File**: `examples/live/03-component-rendering/app/Http/Live/Admin/AuditTrail.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent } from '#live';
export default class AuditTrail extends LiveComponent {
  static key = 'admin-audit-trail';
  static view = 'live.admin.audit-trail';
  static explicitActions = true;
  static actions = [];
  async mount(props = {}) { await super.mount({ entries: Array.isArray(props.entries) ? props.entries : [] }); }
}
```
**File**: `examples/live/03-component-rendering/app/Http/Live/GreetingCard.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent } from '#live';
export default class GreetingCard extends LiveComponent {
  static key = 'greeting-card';
  static view = 'live.greeting-card';
  static explicitActions = true;
  static actions = [];
  async mount(props = {}) { await super.mount({ name: String(props.name || 'RawNode') }); }
}
```
**File**: `examples/live/03-component-rendering/direct-render.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveRuntime } from '#live';
import GreetingCard from './app/Http/Live/GreetingCard.js';
import { FakeApp, createView } from '#cookbook-tests/FakeApp.js';

const app = new FakeApp({
  view: createView({
    'live.greeting-card': ({ name }) => `<article><h2>Hello, ${name}!</h2></article>`,
  }),
});
const runtime = new LiveRuntime(app, { secret: 'direct-render-example' });
runtime.register('greeting-card', GreetingCard);
app.instance('live', runtime);
app.live = () => runtime;
app.liveComponent = (name, props = {}, options = {}) => runtime.renderComponent(name, props, options);
try {
  const html = await app.liveComponent('greeting-card', { name: 'Direct application helper' }, { cid: 'direct-card' });
  process.stdout.write(`${html}
`);
} finally {
  await runtime.close();
}
```
**File**: `examples/live/03-component-rendering/resources/views/live/admin/audit-trail.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section aria-labelledby="audit-title">
  <h2 id="audit-title">Audit trail</h2>
  <ol>
    @foreach(entries as entry)
      <li>{{ entry }}</li>
    @endforeach
  </ol>
</section>
```
**File**: `examples/live/03-component-rendering/resources/views/live/greeting-card.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<article class="greeting-card" raw-ignore="false">
  <h2>Hello, {{ name }}!</h2>
</article>
```
**File**: `examples/live/03-component-rendering/resources/views/pages/rendering.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
@extends('layouts.live.app')
@section('content')
  {!! live('greeting-card', { name: 'Direct helper' }) !!}
  @live('greeting-card', { name: 'Directive helper' })
@endsection
@section('pagescript')
  {!! liveScript() !!}
  {!! livePageStyles() !!}
  {!! livePageScripts() !!}
@endsection
```
**File**: `examples/live/03-component-rendering/tests/rendering.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveRuntime } from '#live';
import GreetingCard from '../app/Http/Live/GreetingCard.js';
import { FakeApp, createView } from '#cookbook-tests/FakeApp.js';
test('runtime renders a registered component with initial props', async () => {
  const app = new FakeApp({ view: createView({ 'live.greeting-card': ({ name }) => `<h2>Hello, ${name}!</h2>` }) });
  const runtime = new LiveRuntime(app, { secret: 'rendering-secret' });
  runtime.register('greeting-card', GreetingCard);
  try { const html = await runtime.renderComponent('greeting-card', { name: 'Cookbook' }, { cid: 'greeting-1' }); assert.match(html, /Hello, Cookbook!/); assert.match(html, /raw-signature=/); }
  finally { await runtime.close(); }
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/03-component-rendering/tests/rendering.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

The component renders with initial props and a signature. The direct-render script prints the complete Live root.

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

Duplicate keys and missing views fail during registration or render. Production discovery should be deterministic rather than relying on late mutation.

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
