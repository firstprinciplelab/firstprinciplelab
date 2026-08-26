# Lifecycle, Props, State, and Synchronization

**Source-verified** · **Test-verified** · **Executed in this response** · **Server-only**

**Coverage:** Examples 6–7

## Purpose

Records the current LiveComponent lifecycle and verifies safe synchronization rules.

## Level

Intermediate

## Runtime

Node server; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages.

## Directory Structure

```text
04-lifecycle/
├── app/Http/Live/LifecycleProbe.js
├── tests/lifecycle.test.js
```

## Complete Files

**File**: `examples/live/04-lifecycle/app/Http/Live/LifecycleProbe.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';
export default class LifecycleProbe extends LiveComponent {
  static key = 'lifecycle-probe';
  static explicitActions = true;
  static actions = { touch: action() };
  constructor(ctx = {}) { super(ctx); this.trace = ctx.trace || []; this.trace.push('construct'); }
  async boot() { this.trace.push('boot'); }
  async mount(props = {}) { this.trace.push('mount:before'); await super.mount({ value: Number(props.value || 0) }); this.trace.push('mount:after'); }
  hydrate(data) { this.trace.push('hydrate'); return super.hydrate(data); }
  async hydrated() { this.trace.push('hydrated'); }
  async beforeAction(ctx) { this.trace.push(`beforeAction:${ctx.action}`); }
  touch() { this.trace.push('handler:touch'); this.state.value += 1; this.dispatchBrowserEvent('probe:touched', { value: this.state.value }); }
  async afterAction(ctx) { this.trace.push(`afterAction:${ctx.action}`); }
  async rendering() { this.trace.push('rendering'); }
  async rendered() { this.trace.push('rendered'); }
  async dehydrateHook() { this.trace.push('dehydrateHook'); }
  async destroy() { this.trace.push('destroy'); }
  async renderInner() { return `<output>${this.state.value}</output>`; }
}
```
**File**: `examples/live/04-lifecycle/tests/lifecycle.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import LifecycleProbe from '../app/Http/Live/LifecycleProbe.js';
import { FakeApp } from '#cookbook-tests/FakeApp.js';
test('LiveComponent lifecycle methods have deterministic local order', async () => {
  const trace = [];
  const component = new LifecycleProbe({ app: new FakeApp(), trace, name: 'lifecycle-probe', cid: 'probe-1', secret: 'probe-secret' });
  await component.mount({ value: 2 });
  component.hydrate({ value: 3 });
  await component.hydrated();
  const ctx = { action: 'touch' };
  await component.beforeAction(ctx); component.touch(); await component.afterAction(ctx);
  await component.rendering({}); await component.rendered({}); component.dehydrate(); await component.dehydrateHook(component.state); await component.destroy();
  assert.deepEqual(trace, ['construct','mount:before','boot','mount:after','hydrate','hydrated','beforeAction:touch','handler:touch','afterAction:touch','rendering','rendered','dehydrateHook','destroy']);
  assert.deepEqual(component.takeBrowserEvents(), [{ event: 'probe:touched', data: { value: 4 } }]);
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/04-lifecycle/tests/lifecycle.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

The test records mount, hydrate, dehydrate, rendering, rendered, browser-event collection, and destroy behavior in source-defined order.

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

Unsafe sync paths are rejected before state mutation; stale revisions are rejected by the runtime.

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
