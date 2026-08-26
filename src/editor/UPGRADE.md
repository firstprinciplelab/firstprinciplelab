# Upgrade Procedure

## 1. Preflight

Run the current application test suite and create a database backup. Confirm that editor documents, operations, and revisions do not contain conflicting duplicates for the compound identities introduced by the migration.

Review the upgrade without writing files:

```bash
node integration/install-editor-upgrade.mjs --root /path/to/rawnode --json
```

## 2. Apply

```bash
node integration/install-editor-upgrade.mjs \
  --root /path/to/rawnode \
  --apply \
  --with-tests
```

The installer is idempotent. Existing targets are backed up under `storage/framework/editor-upgrade-backup/<timestamp>`.

## 3. Run migrations

Use the existing RawNode migration command to execute:

```text
database/migrations/20260714000000_upgrade_editor_enterprise.js
```

The migration adds:

- scoped unique document identity;
- scoped unique operation identity;
- operation replay and audit indexes;
- scoped unique revision versions;
- an editor outbox with a unique operation/event identity; and
- schema, status, timeline, and worker indexes.

## 4. Configure

Start with the compatibility profile:

```dotenv
EDITOR_PROFILE=compat
```

After policy, authentication, tenancy, and migration checks are green, enable:

```dotenv
EDITOR_PROFILE=production
EDITOR_REQUIRE_AUTH=true
EDITOR_AUTHORIZATION_DEFAULT=deny
```

For tenant-aware applications:

```dotenv
EDITOR_TENANCY=true
EDITOR_TENANCY_REQUIRED=true
```

## 5. Bind authorization

Bind `editor.policy`, RawNode `access`, or the Auth gate. The authorizer checks the same policy across HTTP, WebSocket, console, and internal calls.

## 6. Validate

From the installed editor bundle or framework root:

```bash
npm run validate
```

Then run:

```bash
node artisan editor:doctor --json
```

Validate actual RawMongo transactions against the deployment topology and exercise a real browser/WebSocket session before promotion.

## 7. Rollback

1. Stop editor writes and the outbox worker.
2. Run the migration `down()` method when index rollback is required.
3. Restore files from the installer backup directory.
4. Restore the prior package and application provider files.
5. Restart workers and verify the v1 compatibility routes.

New document fields are additive, but v2-only operations should not be submitted while older workers are serving traffic.

## Manual integration anchors

The automated installer is preferred. These exact changes document what it performs.

**File**: package.json  
**Anchor**: Locate this exact block:

```json
"#view": "./src/view/index.js",
"#view/*": "./src/view/*",
"#session": "./src/session/index.js",
```

**Action**: Replace it with:

**Payload**:

```json
"#view": "./src/view/index.js",
"#view/*": "./src/view/*",
"#editor": "./src/editor/index.js",
"#editor/*": "./src/editor/*",
"#session": "./src/session/index.js",
```

**File**: package.json  
**Anchor**: Locate this exact block:

```json
"./modules/*": {
  "import": "./src/modules/*/index.js"
},
"./package.json": "./package.json"
```

**Action**: Replace it with:

**Payload**:

```json
"./modules/*": {
  "import": "./src/modules/*/index.js"
},
"./editor": {
  "types": "./types/editor/index.d.ts",
  "import": "./src/editor/index.js"
},
"./editor/client": {
  "types": "./types/editor/client.d.ts",
  "import": "./resources/assets/js/editor/index.js"
},
"./editor/testing": {
  "types": "./types/editor/testing.d.ts",
  "import": "./src/editor/testing/index.js"
},
"./editor/config": {
  "types": "./types/editor/config.d.ts",
  "import": "./config/editor.js"
},
"./package.json": "./package.json"
```

**File**: src/foundation/Application.js  
**Anchor**: Locate this exact line:

```js
import TestServiceProvider from '#providers/TestServiceProvider.js';
```

**Action**: Insert after it:

**Payload**:

```js
import { EditorServiceProvider } from '#editor';
```

**File**: src/foundation/Application.js  
**Anchor**: Locate this exact line:

```js
this.register(LiveServiceProvider); // 👈 rawnode-
```

**Action**: Insert after it:

**Payload**:

```js
this.register(EditorServiceProvider); // RawNode Editor Enterprise
```

When these imports and registrations already exist, leave them unchanged; the installer detects that state.
