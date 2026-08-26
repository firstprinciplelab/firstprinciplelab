# Protocol Version 3

**Source-verified** · **Test-verified** · **Executed in this response**

**Coverage:** Example 25

## Purpose

Demonstrates protocol-v3 negotiation while preserving tuple compatibility with versions 1 and 2.

## Level

Advanced

## Runtime

Node server; browser protocol; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
13-protocol/
├── protocol-demo.mjs
├── tests/protocol.test.js
```

## Complete Files

**File**: `examples/live/13-protocol/protocol-demo.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LIVE_PROTOCOL_VERSION, LIVE_PROTOCOL_SUPPORTED_VERSIONS, LIVE_CAPABILITY, LIVE_PACKET, encodeLivePacket, tupleLivePacket, normalizeLivePacket, negotiateLiveProtocol, protocolManifest } from '#live';
const hello={ protocolVersion:3, supportedVersions:[3,2,1], capabilities:Object.values(LIVE_CAPABILITY) };
const negotiation=negotiateLiveProtocol(hello,{supportedVersions:LIVE_PROTOCOL_SUPPORTED_VERSIONS,capabilities:Object.values(LIVE_CAPABILITY)});
const envelope=encodeLivePacket(LIVE_PACKET.LIVE_ACTION,{name:'counter',action:'increment'},{protocolVersion:LIVE_PROTOCOL_VERSION});
const tuple=tupleLivePacket(LIVE_PACKET.LIVE_ACTION,{name:'counter',action:'increment'});
process.stdout.write(`${JSON.stringify({negotiation,envelope,normalizedTuple:normalizeLivePacket(tuple),manifest:protocolManifest()},null,2)}
`);
```
**File**: `examples/live/13-protocol/tests/protocol.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test'; import assert from 'node:assert/strict';
import { LIVE_PROTOCOL_VERSION,LIVE_DELIVERY_STATE,LIVE_PACKET,encodeLivePacket,normalizeLivePacket,negotiateLiveProtocol } from '#live';
test('protocol v3 negotiates capabilities and preserves tuple compatibility',()=>{ const n=negotiateLiveProtocol({supportedVersions:[3,2],capabilities:['delivery-states','resume']},{supportedVersions:[3,2,1],capabilities:['delivery-states','resume','action-batching']}); assert.equal(n.protocolVersion,3); assert.deepEqual(n.capabilities,['delivery-states','resume']); const packet=encodeLivePacket(LIVE_PACKET.ACK,{status:LIVE_DELIVERY_STATE.ACCEPTED}); assert.equal(normalizeLivePacket(packet).type,'ack'); assert.equal(normalizeLivePacket(['live_action',{action:'increment'}]).type,'live_action'); });
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/13-protocol/tests/protocol.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

The preferred shared version and capabilities are returned; tuple and object packets normalize to one internal shape.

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

Unsupported versions fail negotiation. Browser release version 4.0.0 is distinct from wire protocol version 3.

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
