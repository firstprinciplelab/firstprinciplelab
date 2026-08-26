# Redis State Persistence

**Source-verified** · **Test-verified** · **Executed in this response** · **External infrastructure required** · **Production**

**Coverage:** Example 23

## Purpose

Exercises the RedisLiveStateStore command contract through a deterministic Redis test double.

## Level

Production

## Runtime

Node server; Redis contract; test double

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. A real Redis service is required only for deployment validation; the package test uses the included deterministic command-compatible test double.

## Directory Structure

```text
12-redis-state/
├── FakeRedis.js
├── tests/redis-state.test.js
```

## Complete Files

**File**: `examples/live/12-redis-state/FakeRedis.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
export class FakeRedis {
  constructor() { this.values = new Map(); this.lists = new Map(); }
  async sendCommand(command, ...args) {
    const parts = Array.isArray(command) ? command : [command, ...args];
    const op = String(parts[0]).toUpperCase();
    const a = parts.slice(1).map(String);
    if (op === 'GET') return this.values.get(a[0]) ?? null;
    if (op === 'INCR') { const next = Number(this.values.get(a[0]) || 0) + 1; this.values.set(a[0], String(next)); return next; }
    if (op === 'SET') {
      const [key, value] = a;
      if (a.includes('NX') && this.values.has(key)) return null;
      this.values.set(key, value);
      return 'OK';
    }
    if (op === 'DEL') { let count = 0; for (const key of a) if (this.values.delete(key)) count++; return count; }
    if (op === 'LPUSH') { const [key, ...values] = a; const list = this.lists.get(key) || []; list.unshift(...values); this.lists.set(key, list); return list.length; }
    if (op === 'LTRIM') { const [key, start, end] = a; const list = this.lists.get(key) || []; this.lists.set(key, list.slice(Number(start), Number(end) + 1)); return 'OK'; }
    if (op === 'LRANGE') { const [key, start, end] = a; return (this.lists.get(key) || []).slice(Number(start), Number(end) + 1); }
    if (op === 'EVAL') {
      const numberOfKeys = Number(a[1]);
      const keys = a.slice(2, 2 + numberOfKeys);
      const argv = a.slice(2 + numberOfKeys);
      if (numberOfKeys === 2) {
        const [revKey, stateKey] = keys;
        const expected = Number(argv[0] || 0);
        const payload = argv[1];
        const current = Number(this.values.get(revKey) || 0);
        if (current !== expected) return [0, current, this.values.get(stateKey) ?? null];
        const next = current + 1;
        this.values.set(revKey, String(next));
        this.values.set(stateKey, payload);
        return [1, next, payload];
      }
      if (numberOfKeys === 1) {
        const [key] = keys;
        const [token] = argv;
        if (this.values.get(key) === token) { this.values.delete(key); return 1; }
        return 0;
      }
    }
    if (op === 'PEXPIRE' || op === 'EXPIRE') return 1;
    throw new Error(`Unsupported fake Redis command: ${op}`);
  }
}
export default FakeRedis;
```
**File**: `examples/live/12-redis-state/tests/redis-state.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test'; import assert from 'node:assert/strict';
import { RedisLiveStateStore } from '#live'; import FakeRedis from '../FakeRedis.js';
test('Redis state store roundtrips state and revisions through sendCommand', async()=>{ const redis=new FakeRedis(); const store=new RedisLiveStateStore(redis,{prefix:'test:live:',maxHistory:2,lockTtlMs:500,lockWaitMs:50}); const one=await store.put('counter',{count:1}); assert.equal(one.rev,1); const got=await store.get('counter'); assert.equal(got.state.count,1); const two=await store.compareAndSwap('counter',{count:2},{expectedRev:1}); assert.equal(two.rev,2); assert.equal(await store.destroy('counter'),true); await store.close(); });
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/12-redis-state/tests/redis-state.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

GET, SET, INCR, EVAL CAS, lock release, and DEL behavior match the current store.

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

Redis command errors propagate or produce unavailable state according to the calling runtime; real Redis deployment validation remains required.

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
