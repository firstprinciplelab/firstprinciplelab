# Auth, Session, and Access Abilities

**Source-verified** · **Test-verified** · **Executed in this response** · **Production** · **Application extension**

**Coverage:** Examples 44–45

## Purpose

Enforces identity and abilities on the server action path through a verified middleware bridge.

## Level

Production

## Runtime

Node server; Auth; Session; Access; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Production execution requires the current Auth, Session, Access, and tenant-resolution providers.

## Directory Structure

```text
26-auth-and-access/
├── app/Http/Live/Middleware/EnforceAuthenticatedAccess.js
├── app/Http/Live/SecureOperations.js
├── tests/auth-access.test.js
```

## Complete Files

**File**: `examples/live/26-auth-and-access/app/Http/Live/Middleware/EnforceAuthenticatedAccess.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
export async function EnforceAuthenticatedAccess(ctx){const definition=ctx.component.constructor.actions?.[ctx.action];const user=ctx.connection?.meta?.authenticatedUser||ctx.connection?.socket?.request?.user||null;if(definition?.requiresAuth&&!user)throw Object.assign(new Error('Authentication required.'),{code:'LIVE_AUTH_REQUIRED',status:401});if(definition?.ability){const access=ctx.app?.resolve?.('access');if(!access||!(await access.can(user,definition.ability,ctx.component,{tenantId:ctx.identity?.tenantId,operationId:ctx.operationId})))throw Object.assign(new Error('This action is unauthorized.'),{code:'LIVE_ACTION_DENIED',status:403});}return true;}
export default EnforceAuthenticatedAccess;
```
**File**: `examples/live/26-auth-and-access/app/Http/Live/SecureOperations.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';import {LiveComponent,action} from '#live';import {EnforceAuthenticatedAccess} from './Middleware/EnforceAuthenticatedAccess.js';
export default class SecureOperations extends LiveComponent {static key='secure-operations';static explicitActions=true;static actions={view:action().auth().can('live.component.view').middleware(EnforceAuthenticatedAccess),update:action().auth().can('live.component.update').middleware(EnforceAuthenticatedAccess)};async mount(){await super.mount({status:'restricted',updates:0});}view(){return this.state.status;}update(){this.state.updates++;}}
```
**File**: `examples/live/26-auth-and-access/tests/auth-access.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';import test from 'node:test';import assert from 'node:assert/strict';import EnforceAuthenticatedAccess from '../app/Http/Live/Middleware/EnforceAuthenticatedAccess.js';import SecureOperations from '../app/Http/Live/SecureOperations.js';
test('Live policy bridge uses current AccessManager can(user, ability, subject, context)',async()=>{const allowed=[];const access={async can(user,ability,subject,context){allowed.push({user,ability,subject,context});return ability==='live.component.view';}};const app={resolve:key=>key==='access'?access:null};const component=new SecureOperations({app});await component.mount();await assert.rejects(()=>EnforceAuthenticatedAccess({app,component,action:'view',connection:{meta:{}},identity:{}}),/Authentication/);const connection={meta:{authenticatedUser:{id:'u1'}}};await EnforceAuthenticatedAccess({app,component,action:'view',connection,identity:{tenantId:'t1'},operationId:'op'});await assert.rejects(()=>EnforceAuthenticatedAccess({app,component,action:'update',connection,identity:{tenantId:'t1'},operationId:'op2'}),/unauthorized/);assert.equal(allowed[0].ability,'live.component.view');});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/26-auth-and-access/tests/auth-access.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Unauthenticated and unauthorized calls fail closed before the handler.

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

Client-provided identity is never trusted. Real Session/Auth/Access providers and tenant middleware are deployment requirements.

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
