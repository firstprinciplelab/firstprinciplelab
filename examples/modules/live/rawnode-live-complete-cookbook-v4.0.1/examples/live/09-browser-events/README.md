# Safe Browser Events

**Source-verified** · **Test-verified** · **Executed in this response** · **Browser integration**

**Coverage:** Example 19

## Purpose

Demonstrates bounded, data-only server-to-browser events and listener cleanup.

## Level

Intermediate

## Runtime

Node server; browser; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
09-browser-events/
├── app/Http/Live/Notifier.js
├── browser/listen.js
├── tests/events.test.js
```

## Complete Files

**File**: `examples/live/09-browser-events/app/Http/Live/Notifier.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';
export default class Notifier extends LiveComponent {
  static key = 'notifier'; static explicitActions = true; static actions = { notify: action() };
  async mount() { await super.mount({ sent: 0 }); }
  notify(message = 'Saved') { const safe = String(message).slice(0, 160); this.state.sent += 1; this.dispatchBrowserEvent('notification:created', { message: safe, count: this.state.sent }); }
  async renderInner() { return `<button rn-click="notify('Saved')">Notify</button>`; }
}
```
**File**: `examples/live/09-browser-events/browser/listen.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
export function listenForNotifications(RawNode, render) {
  const listener = (event) => render(event.detail || event.data || {});
  document.addEventListener('notification:created', listener, { once: false });
  const once = (event) => render({ ...event.detail, first: true });
  document.addEventListener('notification:created', once, { once: true });
  return () => { document.removeEventListener('notification:created', listener); document.removeEventListener('notification:created', once); };
}
```
**File**: `examples/live/09-browser-events/tests/events.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test'; import assert from 'node:assert/strict';
import Notifier from '../app/Http/Live/Notifier.js';
test('component browser events are bounded data records and drain once', async () => { const c = new Notifier({}); await c.mount(); c.notify('Saved'); assert.deepEqual(c.takeBrowserEvents(), [{ event:'notification:created', data:{ message:'Saved', count:1 } }]); assert.deepEqual(c.takeBrowserEvents(), []); });
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/09-browser-events/tests/events.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Events are drained once from the component and can be observed through the Live browser event surface.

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

Event payloads must remain serializable and non-secret. Unknown listeners do not affect server state.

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
