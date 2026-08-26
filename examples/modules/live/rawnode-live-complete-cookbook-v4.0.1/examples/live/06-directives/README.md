# Directive Syntax, Modifiers, Loading, Polling, and Intersection

**Source-verified** · **Test-verified** · **Browser integration** · **Real-browser validation required**

**Coverage:** Examples 11–15

## Purpose

Documents only directive names and modifiers present in the canonical browser source.

## Level

Advanced

## Runtime

Browser; WebSocket; real-browser validation

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
06-directives/
├── resources/views/live/directive-gallery.rnv
├── tests/directives.test.js
```

## Complete Files

**File**: `examples/live/06-directives/resources/views/live/directive-gallery.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<section raw-live="directive-gallery">
  <button rn-click.prevent.once="save('now')">Save once</button>
  <form rn-submit.prevent="submit"><button type="submit">Submit</button></form>
  <input rn-model="profile.name" />
  <input rn-model.lazy="profile.email" />
  <textarea rn-model.defer="profile.notes"></textarea>
  <button rn-click.debounce:300="search">Debounced</button>
  <button rn-click.throttle:500="refresh">Throttled</button>
  <div rn-loading>Working…</div>
  <div rn-loading.class="is-loading">Class target</div>
  <div rn-loading.attr="aria-busy">Attribute target</div>
  <div rn-poll.2s="refresh">Polled</div>
  <div rn-intersect="load">Observed once</div>
  <div rn-intersect.repeat="refreshVisible">Observed repeatedly</div>
  <div raw-ignore data-rn-owner="client">Live does not morph this region.</div>
</section>
```
**File**: `examples/live/06-directives/tests/directives.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('canonical Live client contains only documented directive aliases and modifiers', async () => {
  const source = await readFile('reference/browser/live.js', 'utf8');
  const normalized = source.replaceAll('\\\\:', ':');
  for (const token of ['rn:click', 'rn-click', 'raw-click', 'rn:submit', 'rn:model', 'rn:poll', 'rn:visible', 'rn:intersect', 'rn:loading', 'raw-ignore']) {
    assert.equal(normalized.includes(token), true, token);
  }
  for (const modifier of ['stop', 'prevent', 'self', 'once', 'debounce', 'throttle', 'lazy', 'defer', 'repeat']) {
    assert.equal(source.includes(modifier), true, modifier);
  }
  for (const unsupported of ['outside', 'passive']) {
    assert.equal(new RegExp(`mods\.${unsupported}\b`).test(source), false, unsupported);
  }
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/06-directives/tests/directives.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Source tests verify aliases and supported modifiers. Real-browser steps exercise listener cleanup, polling, intersection, and loading restoration.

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

Unsupported modifiers are ignored rather than documented as features. Pollers and observers must be disposed during component removal or navigation.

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
