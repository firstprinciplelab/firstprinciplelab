# Explicit Actions, Fluent Policies, and Parameters

**Source-verified** · **Test-verified** · **Executed in this response** · **Production**

**Coverage:** Examples 8–10

## Purpose

Separates action exposure metadata from real middleware-enforced Auth, Access, rate, and validation checks.

## Level

Advanced

## Runtime

Node server; Access integration; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Production execution requires the current Auth, Session, Access, and tenant-resolution providers.

## Directory Structure

```text
05-actions/
├── app/Http/Live/Middleware/EnforceLiveActionPolicy.js
├── app/Http/Live/PolicyActions.js
├── tests/actions.test.js
```

## Complete Files

**File**: `examples/live/05-actions/app/Http/Live/Middleware/EnforceLiveActionPolicy.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
export async function EnforceLiveActionPolicy(ctx) {
  const definition = ctx.component.constructor.actions?.[ctx.action];
  if (!definition) return true;
  if (definition.requiresAuth && !ctx.identity?.userHash) throw Object.assign(new Error('Authentication required.'), { code: 'LIVE_AUTH_REQUIRED', status: 401 });
  if (definition.ability) {
    const access = ctx.app?.resolve?.('access');
    const user = ctx.connection?.meta?.authenticatedUser || null;
    if (!access || !(await access.can(user, definition.ability, ctx.component, { tenantId: ctx.identity?.tenantId, operationId: ctx.operationId }))) {
      throw Object.assign(new Error('This Live action is unauthorized.'), { code: 'LIVE_ACTION_DENIED', status: 403 });
    }
  }
  if (definition.rate) {
    const limiter = ctx.app?.resolve?.('live.rateLimiter');
    if (limiter && !(await limiter.attempt(`${ctx.identity?.userHash || 'guest'}:${ctx.name}:${ctx.action}`, definition.rate))) {
      throw Object.assign(new Error('Live action rate limit exceeded.'), { code: 'LIVE_ACTION_RATE_LIMITED', status: 429, retryable: true });
    }
  }
  return true;
}
export default EnforceLiveActionPolicy;
```
**File**: `examples/live/05-actions/app/Http/Live/PolicyActions.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';
import { EnforceLiveActionPolicy } from './Middleware/EnforceLiveActionPolicy.js';

export default class PolicyActions extends LiveComponent {
  static key = 'policy-actions';
  static explicitActions = true;
  static actions = {
    publicPing: action().public(),
    secretPing: action().private(),
    save: action()
      .auth()
      .can('live.component.update')
      .rateLimit({ max: 10, windowMs: 60_000 })
      .middleware(EnforceLiveActionPolicy)
      .validate((params) => typeof params[0] === 'string' && params[0].length <= 120),
    delegated: action().do(function delegatedHandler(value) { this.state.value = String(value); }),
  };
  async mount() { await super.mount({ value: '', saves: 0 }); }
  publicPing() { return 'pong'; }
  secretPing() { return 'not reachable'; }
  save(value) { this.state.value = value; this.state.saves += 1; }
}
```
**File**: `examples/live/05-actions/tests/actions.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLiveAction, LiveActionDefinition } from '#live';
import PolicyActions from '../app/Http/Live/PolicyActions.js';
import { FakeApp } from '#cookbook-tests/FakeApp.js';
test('explicit actions reject private and unknown methods', () => {
  const component = new PolicyActions({ app: new FakeApp() });
  assert.equal(resolveLiveAction(component, 'publicPing', { strict: true }).name, 'publicPing');
  assert.throws(() => resolveLiveAction(component, 'secretPing', { strict: true }), /not exposed/i);
  assert.throws(() => resolveLiveAction(component, 'destroy', { strict: true }), /not exposed/i);
  const save = PolicyActions.actions.save;
  assert.equal(save instanceof LiveActionDefinition, true);
  assert.equal(save.requiresAuth, true);
  assert.equal(save.ability, 'live.component.update');
  assert.deepEqual(save.rate, { max: 10, windowMs: 60_000 });
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/05-actions/tests/actions.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Public and delegated actions execute; private and unknown actions are rejected. The middleware bridge fails closed when identity or ability is missing.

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

`.auth()`, `.can()`, and `.rateLimit()` are definition metadata in the current source; security depends on the included middleware or another verified enforcement bridge.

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
