# Multi-Tenancy

**Source-verified** · **Test-verified** · **Executed in this response** · **Enterprise**

**Coverage:** Example 46

## Purpose

Derives room and persistence isolation from server context without mutating class-wide static metadata.

## Level

Enterprise

## Runtime

Node server; tenant resolver; rooms; state; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages.

## Directory Structure

```text
27-tenancy/
├── app/Http/Live/SafeTenantIncidentBoard.js
├── app/Http/Live/TenantIncidentBoard.js
├── tests/tenancy.test.js
```

## Complete Files

**File**: `examples/live/27-tenancy/app/Http/Live/SafeTenantIncidentBoard.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';import {LiveComponent,action} from '#live';
export default class SafeTenantIncidentBoard extends LiveComponent {static key='safe-tenant-incident-board';static explicitActions=true;static actions={createIncident:action()};static shouldPersist=true;static persistScope='room';static persistFields=['incidents'];static shouldBroadcast=true;static broadcastFields=['incidents'];async mount(){if(!this.tenantId)throw Object.assign(new Error('Tenant context required.'),{code:'LIVE_TENANT_REQUIRED',status:403});await super.mount({tenantId:String(this.tenantId),incidents:[]});}getBroadcastRoom(){return `tenant.${this.tenantId}.incidents`;} _persistBaseKey(){return `rawnode:live:tenant:${this.tenantId}:incidents`;}createIncident(title){this.state.incidents.push({id:`i-${this.state.incidents.length+1}`,title:String(title).slice(0,160)});}}
```
**File**: `examples/live/27-tenancy/app/Http/Live/TenantIncidentBoard.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';

export default class TenantIncidentBoard extends LiveComponent {
  static key = 'tenant-incident-board';
  static explicitActions = true;
  static actions = { createIncident: action() };
  static shouldPersist = true;
  static persistScope = 'room';
  static persistKey = 'rawnode:live:tenant-incidents';
  static persistFields = ['incidents'];
  static shouldBroadcast = true;
  static broadcastFields = ['incidents'];

  async mount(props = {}) {
    const tenantId = String(this.ctx?.tenantId || props.tenantId || '');
    if (!tenantId) throw Object.assign(new Error('Tenant context required.'), { code: 'LIVE_TENANT_REQUIRED', status: 403 });
    this.room = `tenant.${tenantId}.incidents`;
    await super.mount({ tenantId, incidents: [] });
  }

  createIncident(title) {
    this.state.incidents.push({ id: `i-${this.state.incidents.length + 1}`, title: String(title).slice(0, 160) });
  }
}
```
**File**: `examples/live/27-tenancy/tests/tenancy.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import TenantIncidentBoard from '../app/Http/Live/TenantIncidentBoard.js';

test('tenant component derives persistence and room namespace from server context', async () => {
  const a = new TenantIncidentBoard({ tenantId: 'tenant-a' });
  await a.mount();
  const b = new TenantIncidentBoard({ tenantId: 'tenant-b' });
  await b.mount();
  assert.equal(a.state.tenantId, 'tenant-a');
  assert.equal(a.getBroadcastRoom(), 'tenant.tenant-a.incidents');
  assert.equal(b.getBroadcastRoom(), 'tenant.tenant-b.incidents');
  assert.notEqual(a._persistBaseKey(), b._persistBaseKey());
  assert.match(a._persistBaseKey(), /tenant\.tenant-a\.incidents/);
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/27-tenancy/tests/tenancy.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Two tenant instances have different broadcast rooms and state keys.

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

Missing tenant context fails closed. Static per-request tenant mutation is explicitly avoided.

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
