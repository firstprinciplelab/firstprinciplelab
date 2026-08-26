# Framework Provider, Profiles, and Console Catalog

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Show module and Foundation provider integration, exact profile behavior, bindings, diagnostics, and command metadata.

## Level

Intermediate. This directory covers Example 11–12, 42 from the progressive ladder.

## Runtime

RawNode application / Node.js tests.

## Prerequisites

Foundation container plus current Editor provider.

## Exact file structure

```text
.env.example
config-profiles.mjs
config-profiles.test.mjs
console-command-catalog.mjs
console-command-catalog.test.mjs
foundation-provider.js
module-provider.mjs
module-provider.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/06-framework-provider/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_ENABLED=true
EDITOR_PROFILE=production
EDITOR_FAIL_FAST=true
EDITOR_STRICT_CONFIG=true
EDITOR_EAGER_ENGINE=true
EDITOR_EXPOSE_GLOBAL=false
EDITOR_ROLLBACK_ON_FAILURE=true
EDITOR_CONFIG_DRIFT_POLICY=error
EDITOR_BOOT_TIMEOUT_MS=60s
EDITOR_HEALTH_TIMEOUT_MS=15s
EDITOR_DEPENDENCY_TIMEOUT_MS=5s
EDITOR_SHUTDOWN_TIMEOUT_MS=20s
EDITOR_HEALTH_REQUIRED_CHECKS=repository,history,outbox,schema,realtime
EDITOR_HEALTH_FAIL_ON_DEGRADED=true
EDITOR_REQUIRE_MONGO=true
EDITOR_REQUIRE_EVENTS=true
EDITOR_REQUIRE_ROUTER=true
EDITOR_REQUIRE_REALTIME_SERVER=true
EDITOR_REQUIRE_CACHE=true
EDITOR_REQUIRE_AUTHORIZATION_INTEGRATION=true
EDITOR_REQUIRE_OUTBOX_WORKER=true
EDITOR_REQUIRE_COMPILED_SCHEMA=true
EDITOR_ATOMIC=true
EDITOR_TRANSACTION_FALLBACK=false
EDITOR_REVISIONS=true
EDITOR_INTEGRITY_CHAIN=true
EDITOR_OUTBOX=true
EDITOR_OUTBOX_WORKER=true
EDITOR_REQUIRE_AUTH=true
EDITOR_AUTHORIZATION_DEFAULT=deny
EDITOR_REQUIRE_MEMBERSHIP=true
EDITOR_ALLOW_RAW_HTML=false
EDITOR_DATA_IMAGES=false
EDITOR_ALLOW_GLOBAL_BROADCAST_FALLBACK=false
```

**File**: `examples/editor/06-framework-provider/config-profiles.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  EDITOR_CONFIG_PROFILES,
  createEditorConfig,
  validateEditorConfig,
} from 'rawnode/editor';

const profiles = Array.from(EDITOR_CONFIG_PROFILES);
const snapshots = Object.fromEntries(profiles.map((profile) => {
  const config = createEditorConfig({ profile });
  return [profile, {
    routes: config.routes.enabled,
    realtime: config.realtime.enabled,
    outboxWorker: config.outbox.worker,
    authentication: config.security.requireAuthentication,
    defaultAuthorization: config.security.defaultAuthorization,
  }];
}));
const productionValidation = validateEditorConfig(createEditorConfig({ profile: 'production' }));

process.stdout.write(`${JSON.stringify({
  coreProfiles: profiles,
  foundationAliases: { enterprise: 'production' },
  coreStrictProfileAvailable: false,
  snapshots,
  productionValid: productionValidation.ok,
}, null, 2)}\n`);
```

**File**: `examples/editor/06-framework-provider/config-profiles.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EDITOR_CONFIG_PROFILES, createEditorConfig } from 'rawnode/editor';

test('documented Core profiles match the current source', () => {
  assert.deepEqual(Array.from(EDITOR_CONFIG_PROFILES).sort(), ['collaborative', 'compat', 'production', 'readonly', 'testing']);
  const production = createEditorConfig({ profile: 'production' });
  assert.equal(production.security.requireAuthentication, true);
  assert.equal(production.security.defaultAuthorization, 'deny');
  assert.equal(production.outbox.worker, true);
});
```

**File**: `examples/editor/06-framework-provider/console-command-catalog.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import * as Editor from 'rawnode/editor';

const commandClasses = [
  'EditorDoctorCommand',
  'EditorInspectCommand',
  'EditorHistoryCommand',
  'EditorRestoreCommand',
  'EditorExportCommand',
  'EditorImportCommand',
  'EditorMigrateSchemaCommand',
  'EditorCompactCommand',
  'EditorPruneCommand',
  'MakeEditorBlockCommand',
  'MakeEditorMarkCommand',
  'MakeEditorPolicyCommand',
];
const commands = commandClasses.map((name) => {
  const Command = Editor[name];
  return {
    className: name,
    signature: Command?.signature || null,
    description: Command?.description || null,
  };
});
process.stdout.write(`${JSON.stringify(commands, null, 2)}\n`);
```

**File**: `examples/editor/06-framework-provider/console-command-catalog.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import * as Editor from 'rawnode/editor';

const expected = new Map([
  ['EditorDoctorCommand', 'editor:doctor {--json}'],
  ['EditorInspectCommand', 'editor:inspect {id} {--tenant=} {--full}'],
  ['EditorHistoryCommand', 'editor:history {id} {--tenant=} {--limit=50}'],
  ['EditorRestoreCommand', 'editor:restore {id} {version} {--tenant=} {--actor=}'],
  ['EditorExportCommand', 'editor:export {id} {--format=json} {--path=} {--tenant=} {--workspace=}'],
  ['EditorImportCommand', 'editor:import {path} {--id=} {--tenant=} {--workspace=} {--max-bytes=10485760}'],
  ['EditorMigrateSchemaCommand', 'editor:migrate-schema {--tenant=} {--workspace=} {--limit=1000} {--dry-run}'],
  ['EditorCompactCommand', 'editor:compact {id} {--keep=250} {--tenant=} {--workspace=} {--dry-run}'],
  ['EditorPruneCommand', 'editor:prune {id} {--days=365} {--tenant=} {--workspace=} {--operations} {--revisions} {--dry-run}'],
  ['MakeEditorBlockCommand', 'make:editor-block {name} {--client} {--test}'],
  ['MakeEditorMarkCommand', 'make:editor-mark {name}'],
  ['MakeEditorPolicyCommand', 'make:editor-policy {name=EditorPolicy}'],
]);

// Current command metadata is instance-owned because commands receive the app
// container in their constructors.
test('command signatures are exact', () => {
  const app = { resolve() { return null; } };
  for (const [name, signature] of expected) {
    const command = new Editor[name](app);
    assert.equal(command.signature, signature, name);
  }
});
```

**File**: `examples/editor/06-framework-provider/foundation-provider.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import EditorServiceProvider from '#providers/EditorServiceProvider.js';

/**
 * Register this class in the application's Foundation provider list.
 * The Foundation provider composes the module provider, validates EDITOR_* values,
 * performs dependency/readiness checks, and owns rollback and shutdown policy.
 */
export class ApplicationEditorProvider extends EditorServiceProvider {}

export default ApplicationEditorProvider;
```

**File**: `examples/editor/06-framework-provider/module-provider.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  EditorServiceProvider,
  createEditorConfig,
} from 'rawnode/editor';

class DemoApplication {
  constructor() {
    this.factories = new Map();
    this.instances = new Map();
    this.tags = new Map();
  }
  singleton(key, factory) {
    this.factories.set(key, factory);
    return this;
  }
  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    if (!this.factories.has(key)) return null;
    const value = this.factories.get(key)();
    this.instances.set(key, value);
    return value;
  }
  tag(key, ...tags) {
    this.tags.set(key, tags);
  }
}

const app = new DemoApplication();
const config = createEditorConfig({
  profile: 'testing',
  cache: { enabled: false },
  realtime: { enabled: false },
  outbox: { enabled: false, worker: false },
});
const provider = new EditorServiceProvider(app, {
  config,
  prevalidated: true,
  source: 'example',
});
provider.register();

process.stdout.write(`${JSON.stringify({
  bindings: Array.from(app.factories.keys()).sort(),
  profile: app.resolve('editor.config').profile,
  helperInstalled: typeof app.editor === 'function',
}, null, 2)}\n`);
await provider.teardown();
```

**File**: `examples/editor/06-framework-provider/module-provider.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorServiceProvider, createEditorConfig } from 'rawnode/editor';

class App {
  constructor() { this.factories = new Map(); this.instances = new Map(); }
  singleton(key, factory) { this.factories.set(key, factory); }
  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    const factory = this.factories.get(key);
    if (!factory) return null;
    const value = factory();
    this.instances.set(key, value);
    return value;
  }
  tag() {}
}

test('module provider registers the canonical Core bindings without starting background work', async () => {
  const app = new App();
  const provider = new EditorServiceProvider(app, {
    config: createEditorConfig({ profile: 'testing', realtime: { enabled: false }, outbox: { enabled: false, worker: false } }),
    prevalidated: true,
  });
  provider.register();
  for (const key of ['editor.config', 'editor.schema', 'editor.repository', 'editor.manager', 'editor.protocol']) {
    assert.equal(app.factories.has(key), true, `Missing binding ${key}`);
  }
  assert.equal(typeof app.editor, 'function');
  await provider.teardown();
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/06-framework-provider/config-profiles.test.mjs
node --test examples/editor/06-framework-provider/console-command-catalog.test.mjs
node --test examples/editor/06-framework-provider/module-provider.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Registration binds services without starting background work; boot validates dependencies, prepares the engine, probes health, and starts only invocation-allowed workers.

## Failure behavior

Strict production settings fail fast with structured provider errors.

## Cleanup

Application teardown closes provider-owned resources.

## Production notes

Use production; enterprise is a Foundation alias that canonicalizes to production.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
