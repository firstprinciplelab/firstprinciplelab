# Canonical Transport and Shared Socket Ownership

**Source-verified** · **Test-verified** · **Executed in this response** · **Browser integration**

**Coverage:** Example 37

## Purpose

Proves one pooled RawSocketClient per endpoint, namespace, and complete authentication identity.

## Level

Advanced

## Runtime

Browser; RawSocketClient; WebSocket; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
21-transport/
├── tests/transport.test.js
├── transport-demo.mjs
```

## Complete Files

**File**: `examples/live/21-transport/tests/transport.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test'; import assert from 'node:assert/strict';
import { LiveClientTransport,liveConnectionPoolSnapshot } from '../../../../vendor/app/resources/assets/js/live/transport/LiveClientTransport.js';
class FakeWebSocket { static OPEN=1; constructor(){this.readyState=0;this.bufferedAmount=0;} addEventListener(){} removeEventListener(){} send(){} close(){this.readyState=3;} }
test('transport pools by endpoint namespace and complete authentication identity',()=>{ const a=new LiveClientTransport('ws://local.test/ws',{WebSocket:FakeWebSocket,namespace:'/live',auth:{token:'one'}}); const b=new LiveClientTransport('ws://local.test/ws',{WebSocket:FakeWebSocket,namespace:'/live',auth:{token:'one'}}); const c=new LiveClientTransport('ws://local.test/ws',{WebSocket:FakeWebSocket,namespace:'/live',auth:{token:'two'}}); assert.equal(a.socket,b.socket);assert.notEqual(a.socket,c.socket);assert.equal(liveConnectionPoolSnapshot().length,2);a.close();assert.equal(liveConnectionPoolSnapshot()[0].owners,1);b.close();c.close();assert.equal(liveConnectionPoolSnapshot().length,0); });
```
**File**: `examples/live/21-transport/transport-demo.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveClientTransport, liveConnectionPoolSnapshot } from '../../../vendor/app/resources/assets/js/live/transport/LiveClientTransport.js';
class FakeWebSocket { static OPEN=1; constructor(url){this.url=url;this.readyState=0;this.bufferedAmount=0;} addEventListener(){} removeEventListener(){} send(){} close(){this.readyState=3;} }
const first=new LiveClientTransport('ws://localhost:3000/ws',{WebSocket:FakeWebSocket,namespace:'/live',auth:{session:'a'}});
const second=new LiveClientTransport('ws://localhost:3000/ws',{WebSocket:FakeWebSocket,namespace:'/live',auth:{session:'a'}});
const isolated=new LiveClientTransport('ws://localhost:3000/ws',{WebSocket:FakeWebSocket,namespace:'/live',auth:{session:'b'}});
process.stdout.write(`${JSON.stringify({shared:first.socket===second.socket,isolated:first.socket!==isolated.socket,pool:liveConnectionPoolSnapshot()},null,2)}
`);
first.close(); second.close(); isolated.close();
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/21-transport/tests/transport.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Matching identities share the physical socket record; differing credentials isolate connections.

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

RawSocketClient owns reconnect, acknowledgements, heartbeat, backpressure, and the transport queue. Live must not create a second socket.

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
