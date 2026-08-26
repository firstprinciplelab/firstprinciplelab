# Compatibility

The machine-readable compatibility contract is `contracts/v2-public-manifest.json`.

## Profiles

- `compat`: historical URI permissiveness, development policy defaults, legacy tenant paths, and opt-in network hardening where required by existing deployments.
- `production`: strict scheme/mount checks, deny-by-default policy, collision-resistant tenant paths, and private/reserved network denial unless explicitly configured.
- `strict`: production-style contract enforcement plus mutation restrictions after initialization.

## Preserved contracts

- `RNFS`, `createRNFS`, providers, facades, metadata adapters, policy, metrics, audit, all original driver families, and original direct methods.
- URI shape `<scheme>://<mount>/<path>`.
- `read()` returns a stream.
- `search()` remains array-compatible; `searchPage()` exposes cursor pagination explicitly.
- Existing provider aliases and `app.fs()`, `app.storage()`, and `app.disk(name)`.

## Compatibility adapters

- `HttpReadonlyDriver.js` is the only physical HTTP read-only driver file.
- Both `HttpReadonlyDriver` and `HttpReadOnlyDriver` remain named exports.
- Package subpaths `rawnode-fs/drivers/HttpReadonlyDriver.js` and `rawnode-fs/drivers/HttpReadOnlyDriver.js` resolve to that one file, preventing case-only archive collisions.
- Foundation `RNFSServiceProvider.js` and `FileSystemServiceProvider.js` re-export the module-owned canonical provider.
