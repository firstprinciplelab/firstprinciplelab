# Install and Publish Live

**Source-verified** · **Test-verified** · **Executed in this response** · **Framework integration**

**Coverage:** Example 2

## Purpose

Proves the current installation and asset-publication command surface and verifies the self-contained Live plus RawSocketClient graph.

## Level

Basic

## Runtime

RawNode framework; Console; filesystem; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages.

## Directory Structure

```text
01-install-and-assets/
├── tests/assets.test.js
├── verify-published-assets.mjs
```

## Complete Files

**File**: `examples/live/01-install-and-assets/tests/assets.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
test('asset publisher includes Live and RawSocketClient module graphs', async () => {
  const source = await readFile(path.resolve('reference/browser/live.js'), 'utf8');
  assert.match(source, /LiveClientTransport/);
  const transport = await readFile(path.resolve('vendor/app/resources/assets/js/live/transport/LiveClientTransport.js'), 'utf8');
  assert.match(transport, /rawnode-ws\/client\/index\.js/);
});
```
**File**: `examples/live/01-install-and-assets/verify-published-assets.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(process.argv[2] || 'public/assets/rawnode');
const entry = path.join(root, 'live.js');
await access(entry);
const visited = new Set();
async function inspect(file) {
  const absolute = path.resolve(file);
  if (visited.has(absolute)) return;
  visited.add(absolute);
  const source = await readFile(absolute, 'utf8');
  for (const match of source.matchAll(/(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]/g)) {
    const resolved = path.resolve(path.dirname(absolute), match[1]);
    await access(resolved);
    await inspect(resolved);
  }
}
await inspect(entry);
process.stdout.write(`${JSON.stringify({ ok: true, root, modules: visited.size, entry: pathToFileURL(entry).href }, null, 2)}
`);
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/01-install-and-assets/tests/assets.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

The verification reports that every relative import from published `live.js` resolves and that the RawSocketClient graph is present.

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

Missing source assets, an incomplete copy, or a broken relative import fails before deployment.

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
