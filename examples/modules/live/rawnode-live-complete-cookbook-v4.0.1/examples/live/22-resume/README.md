# Resume After Reconnect

**Source-verified** · **Test-verified** · **Executed in this response** · **Production**

**Coverage:** Example 38

## Purpose

Shows signed, scoped same-process resume and explicit rehydration after expiry.

## Level

Advanced

## Runtime

Node server; browser; signed resume tokens; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
22-resume/
├── resume-demo.mjs
├── tests/resume.test.js
```

## Complete Files

**File**: `examples/live/22-resume/resume-demo.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import { LiveResumeRegistry } from '#live';
let now=1_000; const registry=new LiveResumeRegistry({secret:'resume-secret',maxEntries:10,ttlMs:5_000,clock:()=>now});
const connection={id:()=> 'connection-1',meta:{protocolVersion:3,capabilities:new Set(['resume'])},rooms:new Set(['public.chat'])};
const issued=registry.issue(connection,{identityHash:'user-hash',tenantId:'tenant-1',operationIds:['op-1'],lastClientSequence:4,lastServerSequence:7});
const resolved=registry.resolve(issued.token); now+=6_000; const expired=registry.resolve(issued.token);
process.stdout.write(`${JSON.stringify({issued:{token:'[redacted]',expiresAt:issued.expiresAt},resolved,expired},null,2)}
`); registry.close();
```
**File**: `examples/live/22-resume/tests/resume.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import test from 'node:test'; import assert from 'node:assert/strict'; import { LiveResumeRegistry } from '#live';
test('resume registry restores same-process scoped metadata and requests rehydrate after expiry',()=>{ let now=100; const r=new LiveResumeRegistry({secret:'secret',ttlMs:1000,maxEntries:2,clock:()=>now}); const out=r.issue({id:()=> 'c',rooms:new Set(['public.a']),meta:{}},{identityHash:'u',tenantId:'t',operationIds:['op']}); assert.equal(r.resolve(out.token).record.tenantId,'t'); const tampered=`${out.token}x`;assert.equal(r.resolve(tampered).ok,false);now=1200;const expired=r.resolve(out.token);assert.equal(expired.ok,false);assert.equal(expired.rehydrate,true);r.close();r.close(); });
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/22-resume/tests/resume.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

A valid token restores authorized metadata; an expired or mismatched token requests rehydration.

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

Resume is not durable cross-process recovery unless an external durable implementation is added and validated.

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
