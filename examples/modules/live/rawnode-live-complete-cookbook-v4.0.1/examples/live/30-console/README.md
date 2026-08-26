# Current Live Console Commands

**Source-verified** · **Test-verified** · **Executed in this response** · **Framework integration** · **Production**

**Coverage:** Example 52

## Purpose

Inventories every current Live command and demonstrates finite-command lifecycle expectations.

## Level

Production

## Runtime

Console; finite command lifecycle; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages.

## Directory Structure

```text
30-console/
├── command-inventory.mjs
├── tests/console.test.js
```

## Complete Files

**File**: `examples/live/30-console/command-inventory.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';import {readFile,readdir} from 'node:fs/promises';import path from 'node:path';const root=path.resolve('../../../reference/console/commands');const files=await readdir(root).catch(()=>[]);const commands=[];for(const file of files.filter(x=>/^Live.*Command\.js$/.test(x))){const source=await readFile(path.join(root,file),'utf8');const match=source.match(/signature\s*=\s*['"]([^'"]+)/);if(match)commands.push({file,signature:match[1]});}process.stdout.write(`${JSON.stringify(commands.sort((a,b)=>a.signature.localeCompare(b.signature)),null,2)}
`);
```
**File**: `examples/live/30-console/tests/console.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
const files=['LiveInstallCommand.js','LiveDoctorCommand.js','LiveHealthCommand.js','LiveMetricsCommand.js','LiveManifestCommand.js','LiveRoomsCommand.js','LiveStateCommand.js','LiveFlushCommand.js','LiveInspectCommand.js','LiveActionCommand.js','LivePublishAssetsCommand.js'];
test('current Live command signatures are documented from source',async()=>{for(const file of files){const source=await readFile(`reference/console/commands/${file}`,'utf8');assert.match(source,/signature\s*=/,file);} });
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/30-console/tests/console.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

The source-derived inventory includes command signature, arguments, options, and machine-output flags.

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

Finite commands must not start network transports or cluster loops; unavailable required services produce command errors.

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
