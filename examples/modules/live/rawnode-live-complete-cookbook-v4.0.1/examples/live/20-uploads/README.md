# Uploads with HTTP Data Plane

**Source-verified** · **Test-verified** · **Executed in this response** · **External infrastructure required** · **Production**

**Coverage:** Example 36

## Purpose

Shows upload control packets separated from HTTP file bytes.

## Level

Production

## Runtime

Browser; HTTP; RawNode FS integration; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
20-uploads/
├── tests/uploads.test.js
├── upload-demo.mjs
```

## Complete Files

**File**: `examples/live/20-uploads/tests/uploads.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveUploadManager, LIVE_UPLOAD_STATE } from '#rawnode-live/browser';

test('upload manager validates files and keeps bytes on HTTP data plane', async () => {
  const requests = [];
  const originalFetch = globalThis.fetch;
  const originalLocation = globalThis.location;
  globalThis.location = new URL('https://app.example.test/');
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), body: options.body });
    if (String(url).includes('negotiate')) return { ok: true, json: async () => ({ files: [{ url: '/put', method: 'PUT' }], uploadId: 'u' }) };
    if (String(url).includes('finalize')) return { ok: true, json: async () => ({ ok: true }) };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true }) };
  };
  try {
    const manager = new LiveUploadManager({ maxFiles: 1, maxFileBytes: 10, allowedTypes: ['text/plain'], allowedExtensions: ['.txt'], negotiateEndpoint: '/negotiate', finalizeEndpoint: '/finalize' });
    const file = new Blob(['abc'], { type: 'text/plain' });
    Object.defineProperty(file, 'name', { value: 'a.txt' });
    const task = manager.create([file]);
    await task.start();
    assert.equal(task.state, LIVE_UPLOAD_STATE.COMPLETE);
    assert.ok(requests.some((request) => request.body instanceof Blob), 'file bytes travel on the upload HTTP request');
    assert.ok(requests.filter((request) => typeof request.body === 'string').every((request) => !request.body.includes('abc')), 'control-plane JSON excludes file bytes');
    const bad = new Blob(['01234567890'], { type: 'text/plain' });
    Object.defineProperty(bad, 'name', { value: 'big.txt' });
    assert.throws(() => manager.create([bad]), /exceeds/i);
    manager.close();
  } finally {
    globalThis.fetch = originalFetch;
    if (originalLocation === undefined) delete globalThis.location; else globalThis.location = originalLocation;
  }
});
```
**File**: `examples/live/20-uploads/upload-demo.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import { LiveUploadManager } from '#rawnode-live/browser'; const calls=[]; const fetch=async(url,options={})=>{calls.push({url,method:options.method||'GET'}); if(String(url).includes('negotiate')) return {ok:true,json:async()=>({files:[{url:'/upload/part',headers:{},method:'PUT'}],uploadId:'u1'})}; if(String(url).includes('finalize')) return {ok:true,json:async()=>({ok:true,attachmentId:'a1'})}; return {ok:true,json:async()=>({ok:true})};}; const file=new Blob(['hello'],{type:'text/plain'}); Object.defineProperty(file,'name',{value:'hello.txt'}); const manager=new LiveUploadManager({fetch,maxFiles:2,maxFileBytes:1024,allowedTypes:['text/plain'],allowedExtensions:['txt'],chunkBytes:4,negotiateEndpoint:'/negotiate',finalizeEndpoint:'/finalize'}); const task=manager.create([file]); await task.start(); process.stdout.write(`${JSON.stringify({task:task.snapshot(),calls},null,2)}
`); manager.close();
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/20-uploads/tests/uploads.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Negotiation and finalization use JSON; file bytes appear only on the PUT data-plane request; size and extension limits are enforced.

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

The browser manager does not create trusted destinations. Authenticated negotiate/finalize endpoints and RawNode FS policy are required.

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
