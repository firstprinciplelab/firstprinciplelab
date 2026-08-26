# Upgrade Guide

## 1. Upgrade without changing behavior

Install or copy the 2.0 source, leave the profile unset, and run the contract suite:

```bash
npm run check
npm test
npm run check:types
```

The default `compat` profile keeps existing behavior.

## 2. Audit environment configuration

```bash
rawnode-config env:audit .env --json
rawnode-config env:sanitize .env --out .env.enterprise.example --dedupe
rawnode-config env:schema .env --out config/env.enterprise.schema.json
```

Rotate every literal secret that has been shared, committed, logged, or copied into an external system. The installed package also provides `examples/environment.enterprise.example` and `examples/config-env.schema.json` as safe starting points.

## 3. Enable strict development

```env
RAWNODE_CONFIG_PROFILE=strict
RAWNODE_CONFIG_STRICT=true
```

Resolve diagnostics, unknown keys, invalid coercions, plugin duplicates, and reload rejection before moving to production.

## 4. Define schemas

Register namespace schemas in a service provider before boot or snapshot loading. Mark secret fields with `sensitive: true` and runtime-changeable fields with `mutable: true`.

## 5. Generate declarations

```bash
rawnode-config schema:types config/schema.json --out types/config.generated.d.ts
```

Include the generated declaration in the application type configuration.

## 6. Configure production controls

```env
RAWNODE_CONFIG_PROFILE=production
RAWNODE_CONFIG_PATCH_REQUIRE_SIGNATURE=true
RAWNODE_CONFIG_LKG_ENABLED=true
RAWNODE_CONFIG_LKG_REQUIRE_SIGNATURE=true
RAWNODE_CONFIG_PATCH_HMAC_KEY=<inject-securely>
RAWNODE_CONFIG_LKG_HMAC_KEY=<inject-securely>
APP_DEBUG=false
```

Provide a trusted tenant resolver whenever tenant configuration is present.

## 7. Replace direct secret values with references

Register a provider and resolve references only at the consuming boundary. Do not publish resolved credentials into ordinary configuration snapshots.

## 8. Build a deployment snapshot

```bash
rawnode-config snapshot \
  --root . \
  --env production \
  --out config/.compiled-snapshot.mjs \
  --redact true \
  --strict true \
  --sign true
```

Verify the manifest and signature in the deployment pipeline.

## 9. Roll out signed mutations

Start with dry runs, enforce base hashes, use atomic nonce claims, and require sequence numbers when one coordinator owns ordering.

## 10. Observe and rehearse recovery

Monitor health, metrics, source freshness, audit-chain continuity, worker pressure, and last-known-good age. Rehearse rollback and recovery before enabling remote configuration in production.
