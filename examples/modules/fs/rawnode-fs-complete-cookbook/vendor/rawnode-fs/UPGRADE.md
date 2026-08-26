# Upgrading RawNode FS to 3.0

## Compatibility position

The upgrade is additive for valid URIs, direct RNFS methods, driver aliases, and framework helpers. `compat` remains the direct-construction default. Production-strengthened behavior is selected through `FS_PROFILE=production` or equivalent configuration.

## Intentional safety changes

1. Invalid, encoded, and double-encoded traversal now fails closed.
2. `getBuffer()` and `getText()` require an explicit positive `maxBytes`.
3. Legacy whole-object AES-GCM encrypted objects cannot be appended in place; rewrite the complete plaintext instead.
4. Production defaults deny private-network remote endpoints unless explicitly allowed and use collision-resistant tenant path prefixes.
5. Unsupported conditional operations fail with `RNFS_PRECONDITION_UNSUPPORTED` rather than silently emulating unsafe check-then-write behavior.

## Provider consolidation

Register only one of the compatible provider entrypoints. Both now resolve the same class:

```js
import RNFSServiceProvider from '#providers/RNFSServiceProvider.js';
// or
import { RNFSServiceProvider } from '#fs';
```

Duplicate registration no longer requires two implementations, but the application provider manager should still reject or deduplicate duplicate provider identities.

## Metadata migration

Run `database/migrations/20260731000000_create_rnfs_enterprise_collections.js` when RawMongo metadata or reconciliation persistence is enabled. Existing records remain readable; new fields are additive.

## Tenant paths

Development/compat uses the historical sanitized path. Production defaults to a readable sanitized prefix plus a SHA-256-derived suffix. Existing tenants may retain `pathStrategy: 'legacy'` during migration, then copy data to the hashed prefix before switching.

## Installation overlay

The generated overlay is dry-run by default:

```bash
node install.mjs --root=/path/to/rawnode
node install.mjs --root=/path/to/rawnode --apply

node rollback.mjs --root=/path/to/rawnode
node rollback.mjs --root=/path/to/rawnode --apply
```
