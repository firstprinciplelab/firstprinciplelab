# Integration Guide

## 1. Preview

Extract the bundle beside the RawNode repository, then run:

```bash
node tools/install-upgrade.mjs --target /absolute/path/to/rawnode
```

The command is a dry-run unless `--apply` is present. Review every `replace` and `create` entry.

## 2. Apply

```bash
node tools/install-upgrade.mjs \
  --target /absolute/path/to/rawnode \
  --apply
```

The installer performs atomic copies and saves every replaced file under:

```text
.rawnode-upgrade-backup/<timestamp>/
```

It also writes a machine-readable report under:

```text
.rawnode-upgrade-reports/<timestamp>.json
```

## 3. Package exports

The installer additively creates these package exports when they are absent:

```json
"./foundation": {
  "types": "./types/foundation.d.ts",
  "import": "./src/foundation/index.js"
},
"./support/facade": {
  "types": "./types/support.d.ts",
  "import": "./src/support/Facade.js"
}
```

Use `--no-package` to skip package editing. A conflicting existing export is preserved unless `--force-package` is supplied.

### Manual package export change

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
"./foundation": {
  "types": "./types/foundation.d.ts",
  "import": "./src/foundation/index.js"
},
"./support/facade": {
  "types": "./types/support.d.ts",
  "import": "./src/support/Facade.js"
},
"./package.json": "./package.json"
```

No package change is required for RawNode's existing `#foundation` and `#foundation/*` internal import aliases.

## 4. First boot: keep V1 semantics

Do not set a container profile during the first integration boot. `v1` is the default.

Recommended first run:

```bash
APP_ENV=testing RAWNODE_APP_PROFILE=full node your-existing-test-entry.js
```

Run the repository's existing tests, protocol smoke tests, and application startup/shutdown checks.

## 5. Validate strict behavior in development

```bash
APP_ENV=development \
RAWNODE_CONTAINER_PROFILE=strict \
RAWNODE_APP_PROFILE=full \
node server.js
```

Resolve findings before production:

- Inactive request/tenant/job/message scope access
- Singleton-to-shorter-scope captures
- Missing constructor dependencies
- Circular aliases
- Duplicate provider IDs
- Async-only services reached through `resolve()`

## 6. Production profile

```bash
APP_ENV=production \
RAWNODE_CONTAINER_PROFILE=production \
RAWNODE_APP_PROFILE=api \
node server.js
```

`RAWNODE_APP_PROFILE` controls which core modules are registered. `RAWNODE_CONTAINER_PROFILE` controls DI semantics.

Profiles:

- `minimal`: configuration, logging, events, console, foundation
- `http`: web routing/view/session/auth surface
- `api`: HTTP, auth, JWT, cache, database, storage, mail
- `realtime`: HTTP plus Redis, WebSocket, TCP, UDP, Live
- `testing`: test service provider and broad framework surface
- `full`: current complete provider list

## 7. Provider manifests

A deployment can avoid recursive provider discovery by writing and loading a provider manifest.

```js
const manifest = await app.providerManager.writeManifest(
  'storage/framework/providers.manifest.json',
);

console.log(manifest.fingerprint);
```

On boot:

```js
const app = new Application(rootPath, {
  providerManifest: 'storage/framework/providers.manifest.json',
});
```

The manifest is atomic and SHA-256 verified before provider modules are registered.

## 8. Compile and freeze

Compile only after all non-deferred providers have registered their bindings:

```js
const validation = app.container.compile();
if (!validation.ok) {
  throw new AggregateError(validation.errors, 'Container validation failed');
}
```

Production compilation freezes ordinary mutations while retaining declared deferred-provider reservation slots.

## 9. HTTP request scope

Ensure the HTTP kernel continues to execute request handling inside the existing request scope. The upgraded API remains:

```js
return app.container.runInRequestScope(async () => {
  app.container.setScoped('request', request);
  app.container.setScoped('response', response);
  return await kernel.handle(request, response);
});
```

For nested tenant scope:

```js
return app.runInTenantScope(tenantId, () =>
  app.container.runInRequestScope(() => kernel.handle(request, response)),
);
```

## 10. Graceful shutdown

```js
app.installSignalHandlers({
  signals: ['SIGTERM', 'SIGINT'],
  timeoutMs: 30_000,
});
```

Shutdown rejects new lifecycle work, waits for active scopes up to the configured deadline, tears down providers in reverse order, stops plugins, and disposes singleton resources.

## 11. Restore

```bash
node tools/install-upgrade.mjs \
  --target /absolute/path/to/rawnode \
  --restore .rawnode-upgrade-backup/<timestamp> \
  --apply
```

Created files are removed and replaced files—including `package.json` when patched—are restored from the backup metadata.
