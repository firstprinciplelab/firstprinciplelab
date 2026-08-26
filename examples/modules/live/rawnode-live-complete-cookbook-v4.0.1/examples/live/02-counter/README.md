# 60-Second Counter

**Source-verified** · **Test-verified** · **Executed in this response** · **Framework integration** · **Browser integration**

**Coverage:** Example 3

## Purpose

Builds the smallest complete signed, server-authoritative Live component with initial props and explicit actions.

## Level

Basic

## Runtime

Node server; RawNode framework; browser; WebSocket; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
02-counter/
├── app/Http/Live/Counter.js
├── resources/views/live/counter.rnv
├── routes/web.js
├── tests/counter.test.js
```

## Complete Files

**File**: `examples/live/02-counter/app/Http/Live/Counter.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';

export default class Counter extends LiveComponent {
  static key = 'counter';
  static view = 'live.counter';
  static explicitActions = true;
  static actions = {
    increment: action(),
    decrement: action(),
    reset: action(),
  };

  async mount(props = {}) {
    await super.mount({
      count: finite(props.count, 0),
      step: finite(props.step, 1),
    });
  }

  increment(step = this.state.step) { this.state.count += finite(step, 1); }
  decrement(step = this.state.step) { this.state.count -= finite(step, 1); }
  reset() { this.state.count = 0; }
}
function finite(value, fallback) { const number = Number(value); return Number.isFinite(number) ? number : fallback; }
```
**File**: `examples/live/02-counter/resources/views/live/counter.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section class="rn-counter" aria-labelledby="counter-title">
  <h1 id="counter-title">RawNode Live Counter</h1>
  <output aria-live="polite" aria-atomic="true">{{ count }}</output>
  <div role="group" aria-label="Counter actions">
    <button type="button" rn-click="decrement" rn-loading.attr="aria-busy">−</button>
    <button type="button" rn-click="reset" rn-loading.attr="aria-busy">Reset</button>
    <button type="button" rn-click="increment" rn-loading.attr="aria-busy">+</button>
  </div>
</section>
```
**File**: `examples/live/02-counter/routes/web.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import Router from '#Router';
import Counter from '../app/Http/Live/Counter.js';

Router.live('/examples/live/counter', Counter, {
  name: 'examples.live.counter',
  page: true,
  sdspa: true,
  title: 'RawNode Live Counter',
  room: 'public.examples.counter',
  props: { count: 0, step: 1 },
});
```
**File**: `examples/live/02-counter/tests/counter.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveRuntime } from '#live';
import LiveTestCase from '../../../../vendor/rawnode-live/server/src/testing/LiveTestCase.js';
import Counter from '../app/Http/Live/Counter.js';
import { FakeApp, createView } from '#cookbook-tests/FakeApp.js';

function setup() {
  const app = new FakeApp();
  app.instance('view', createView({
    'live.counter': ({ count }) => `<section><output>${count}</output></section>`,
  }));
  const runtime = new LiveRuntime(app, { secret: 'cookbook-counter-secret', production: true, actions: { explicit: true } });
  runtime.register('counter', Counter);
  app.instance('live', runtime);
  return { app, runtime };
}

test('Counter renders signed state and executes only explicit actions', async () => {
  const { app, runtime } = setup();
  try {
    const component = await LiveTestCase.mount(app, 'counter', { count: 5, step: 2 });
    assert.match(component.html, /raw-signature=/);
    await component.call('increment');
    component.assertState({ count: 7 });
    await component.call('decrement', [3]);
    component.assertState({ count: 4 });
    await component.call('reset');
    component.assertState({ count: 0 });
    component.connection.meta.protocolVersion = 3;
    await component.call('destroy');
    assert.equal(component.response?.status, 'rejected');
    assert.equal(component.response?.errors?.[0]?.code, 'LIVE_ACTION_NOT_EXPOSED');
  } finally { await runtime.close(); }
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/02-counter/tests/counter.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

The initial value is rendered with a signed snapshot. Increment, decrement, and reset return canonical state; an unexposed action produces a rejected protocol response.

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

Invalid signatures, unknown actions, timeouts, or disconnects produce a structured rejection or `outcomeUnknown`; loading-owned disabled state is released by the browser runtime.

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
