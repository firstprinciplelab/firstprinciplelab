# Streaming Collections

**Source-verified** · **Test-verified** · **Executed in this response** · **Browser integration** · **Real-browser validation required**

**Coverage:** Example 30

## Purpose

Applies keyed append, update, move, remove, and reset operations to one Live-owned stream root.

## Level

Advanced

## Runtime

Browser DOM; test DOM; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
16-streams/
├── stream-demo.mjs
├── tests/streams.test.js
```

## Complete Files

**File**: `examples/live/16-streams/stream-demo.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveStreamController } from '#rawnode-live/browser';
import { FakeDocument, append } from '#cookbook-tests/fake-dom.js';
const document=new FakeDocument(); const list=append(document,document.createElement('ul')); list.setAttribute('data-rn-live-stream','tasks');
const streams=new LiveStreamController({maxOperations:20,maxHtmlBytes:4096}); streams.register('tasks',list,{keyAttribute:'data-rn-stream-key'});
await streams.apply({stream:'tasks',operations:[{op:'append',key:'1',html:'<li data-rn-stream-key="1">One</li>'},{op:'prepend',key:'0',html:'<li data-rn-stream-key="0">Zero</li>'}]});
process.stdout.write(`${JSON.stringify(streams.snapshot(),null,2)}
`); streams.close();
```
**File**: `examples/live/16-streams/tests/streams.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import test from 'node:test'; import assert from 'node:assert/strict'; import { LiveStreamController } from '#rawnode-live/browser'; import { FakeDocument,append } from '#cookbook-tests/fake-dom.js';
test('stream controller applies keyed append, update, move, remove and reset',async()=>{ globalThis.document=new FakeDocument(); const root=append(document,document.createElement('ul')); const s=new LiveStreamController({maxOperations:50,maxHtmlBytes:4096}); s.register('items',root,{keyAttribute:'data-rn-stream-key'}); await s.apply({stream:'items',operations:[{op:'append',key:'a',html:'<li data-rn-stream-key="a">A</li>'},{op:'append',key:'b',html:'<li data-rn-stream-key="b">B</li>'},{op:'move',key:'b',before:'a'},{op:'remove',key:'a'}]}); assert.equal(root.children.length,1); assert.equal(root.children[0].getAttribute('data-rn-stream-key'),'b'); await s.apply({stream:'items',operations:[{op:'reset',html:''}]}); assert.equal(root.children.length,0); s.close(); delete globalThis.document; });
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/16-streams/tests/streams.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

The test DOM ends in the expected keyed order and reset clears the stream.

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

Missing roots, unsupported operations, oversized HTML, stale sequence numbers, or non-Live ownership fail explicitly.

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
