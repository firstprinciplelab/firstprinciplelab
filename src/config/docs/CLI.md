# CLI Reference

## Doctor

```bash
rawnode-config doctor --profile production --env .env --json
```

Checks Node compatibility, zero dependencies, the public-surface manifest, profile policy, environment health, parser parity, and production signing configuration.

## Environment

```bash
rawnode-config env:audit .env --production --assume-shared --json
rawnode-config env:sanitize .env --out .env.enterprise.example --dedupe
rawnode-config env:schema .env --out config/env.enterprise.schema.json --production
```

## Schemas

```bash
rawnode-config schema:types config/schema.json --namespace app --out types/config.generated.d.ts
```

A schema file may be one schema or `{ "schemas": { "namespace": schema } }`.

## Snapshots

```bash
rawnode-config snapshot --root . --env production --out config/.compiled-snapshot.mjs
rawnode-config snapshot:verify storage/framework/config/last-known-good.json --require-hmac
```

Legacy aliases `create-snapshot` and `snapshot:build` route to the same implementation.

## Patches

```bash
rawnode-config patch:sign operations.json --kid 2026-primary --out patch.json
rawnode-config patch:verify patch.json --kid 2026-primary
```

Use environment variables or protected files for signing material rather than shell history.

## Introspection and performance

```bash
rawnode-config surface --json
rawnode-config bench --iterations 1000000 --keys 10000 --json
```
