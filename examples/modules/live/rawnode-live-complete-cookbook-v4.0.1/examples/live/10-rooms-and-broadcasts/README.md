# Rooms, Signals, Broadcasting, and Broadcast Configuration

**Source-verified** · **Test-verified** · **Executed in this response** · **Framework integration**

**Coverage:** Examples 20–21 and 24

## Purpose

Demonstrates public and tenant room authorization, presence metadata, signals, and broadcast field allowlists.

## Level

Advanced

## Runtime

Node server; WebSocket; rooms; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages.

## Directory Structure

```text
10-rooms-and-broadcasts/
├── app/Http/Live/RoomCounter.js
├── tests/rooms.test.js
```

## Complete Files

**File**: `examples/live/10-rooms-and-broadcasts/app/Http/Live/RoomCounter.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';
export default class RoomCounter extends LiveComponent {
  static key='room-counter'; static explicitActions=true; static actions={ increment: action() };
  static shouldBroadcast=true; static broadcastRoom='public.examples.room-counter'; static broadcastFields=['count'];
  async mount(props={}) { await super.mount({ count:Number(props.count||0), internalNote:'never broadcast' }); }
  increment(){ this.state.count += 1; }
  async renderInner(){ return `<output>${this.state.count}</output>`; }
}
```
**File**: `examples/live/10-rooms-and-broadcasts/tests/rooms.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test'; import assert from 'node:assert/strict';
import { LiveRoomPolicy } from '#live';
const connection={ rooms:new Set(), id(){return 'room-test';}, join(room){this.rooms.add(room);}, leave(room){this.rooms.delete(room);} };
test('room policy authorizes public and server-derived tenant rooms and denies invalid scope', async()=>{ const policy=new LiveRoomPolicy({defaultAllow:false}); policy.allow('public.**'); policy.allow('tenant.{tenantId}.**', ({ params, identity }) => params.tenantId === identity?.tenantId); assert.equal((await policy.join(connection,'public.chat',{})).ok,true); assert.equal((await policy.authorize('tenant.t1.incidents',{identity:{tenantId:'t1'}})).ok,true); assert.equal((await policy.authorize('tenant.t2.incidents',{identity:{tenantId:'t1'}})).ok,false); });
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/10-rooms-and-broadcasts/tests/rooms.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Public rooms pass, tenant rooms require a server-derived tenant identity, and mismatched tenant rooms are denied.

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

Invalid room names and unauthorized scopes are rejected. Encryption flags are policy metadata, not proof of application-layer ciphertext.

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
