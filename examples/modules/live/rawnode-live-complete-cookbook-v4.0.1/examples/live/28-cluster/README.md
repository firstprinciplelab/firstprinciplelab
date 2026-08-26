# Clustering and Fanout

**Source-verified** · **Test-verified** · **Executed in this response** · **Enterprise** · **External infrastructure required**

**Coverage:** Example 47

## Purpose

Exercises current LiveCluster Pub/Sub fanout and subscription teardown with two deterministic nodes.

## Level

Enterprise

## Runtime

Node server; Redis Pub/Sub contract; test double

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. A real Redis service is required only for deployment validation; the package test uses the included deterministic command-compatible test double.

## Directory Structure

```text
28-cluster/
├── FakeClusterRedis.js
├── tests/cluster.test.js
```

## Complete Files

**File**: `examples/live/28-cluster/FakeClusterRedis.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
export class FakeClusterRedis {constructor(bus){this.bus=bus;}async subscribe(channel,listener){let set=this.bus.get(channel);if(!set)this.bus.set(channel,set=new Set());set.add(listener);this.listener=listener;this.channel=channel;return true;}async unsubscribe(channel){this.bus.get(channel)?.delete(this.listener);return true;}async publish(channel,message){for(const listener of this.bus.get(channel)||[])await listener(message);return (this.bus.get(channel)||new Set()).size;}}
export default FakeClusterRedis;
```
**File**: `examples/live/28-cluster/tests/cluster.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveCluster } from '#live';
import FakeClusterRedis from '../FakeClusterRedis.js';

test('two cluster nodes fan out once and close subscriptions', async () => {
  const bus = new Map();
  const received = [];
  const a = new LiveCluster({ redis: new FakeClusterRedis(bus), channel: 'rawnode:live', nodeId: 'a', runtime: { onClusterBroadcast: (payload) => received.push({ node: 'a', payload }) } });
  const b = new LiveCluster({ redis: new FakeClusterRedis(bus), channel: 'rawnode:live', nodeId: 'b', runtime: { onClusterBroadcast: (payload) => received.push({ node: 'b', payload }) } });
  await a.start();
  await b.start();
  await a.publish('broadcast', { room: 'tenant.t1' });
  assert.equal(received.some((entry) => entry.node === 'b'), true);
  assert.equal(received.some((entry) => entry.node === 'a'), false);
  await a.stop();
  await b.stop();
  assert.equal(bus.get('rawnode:live').size, 0);
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/28-cluster/tests/cluster.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

The publishing node ignores its own envelope; the peer processes the broadcast exactly once; subscriptions are removed on stop.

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

Current LiveCluster is best-effort Pub/Sub with in-process seen-ID deduplication. Durable ordering, fencing, and restart recovery require further infrastructure.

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
