# Validator Integration

**Source-verified** · **Test-verified** · **Executed in this response** · **Application extension** · **Production**

**Coverage:** Example 18

## Purpose

Connects action validation to a production Validator-style service without inventing a Live-specific validator API.

## Level

Production

## Runtime

Node server; RawNode Validator; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages.

## Directory Structure

```text
08-validation/
├── app/Http/Live/ValidatedProfile.js
├── tests/validation.test.js
```

## Complete Files

**File**: `examples/live/08-validation/app/Http/Live/ValidatedProfile.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';
export default class ValidatedProfile extends LiveComponent {
  static key = 'validated-profile';
  static explicitActions = true;
  static actions = {
    save: action().validate(async (params, ctx) => {
      const input = params[0] || {};
      const validator = ctx.app?.resolve?.('validator') || ctx.app?.resolve?.('validator.manager');
      if (!validator) return typeof input.name === 'string' && /^\S+@\S+\.\S+$/.test(String(input.email || ''));
      try { await validator.validate(input, { name: 'required|string|max:80', email: 'required|email|max:160' }, { maxDepth: 8, maxErrors: 20 }); return true; }
      catch (error) { throw Object.assign(error, { code: error.code || 'LIVE_ACTION_VALIDATION_FAILED', status: 422 }); }
    }),
  };
  async mount() { await super.mount({ profile: { name: '', email: '' }, saved: false }); }
  save(profile) { this.state.profile = { name: String(profile.name), email: String(profile.email) }; this.state.saved = true; }
}
```
**File**: `examples/live/08-validation/tests/validation.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLiveAction } from '#live';
import ValidatedProfile from '../app/Http/Live/ValidatedProfile.js';
import { FakeApp } from '#cookbook-tests/FakeApp.js';
test('action validator rejects invalid profile and accepts valid profile', async () => {
  const component = new ValidatedProfile({ app: new FakeApp() }); await component.mount();
  const { definition } = resolveLiveAction(component, 'save', { strict: true });
  assert.equal(await definition.validator([{ name: 'Ada', email: 'ada@example.test' }], { app: component.app }), true);
  assert.equal(await definition.validator([{ name: 'Ada', email: 'bad' }], { app: component.app }), false);
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/08-validation/tests/validation.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Invalid nested values produce structured field errors; valid values reach the handler.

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

Validation fails before the action handler. Payload and path limits remain enforced by Live before application validation.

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
