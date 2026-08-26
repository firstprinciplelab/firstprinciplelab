# Compatibility Contract

RawNode Config 2.0 is an additive enterprise upgrade. The default profile is `compat`, not `strict` or `production`.

## Preserved contracts

- `import config from 'rawnode-config'` remains callable.
- `import { config, createConfig, Config, SchemaManager } from 'rawnode-config'` remains valid.
- `config('app').get('name')` remains valid.
- Existing method return shapes remain under the compatibility profile.
- Arrays replace rather than merge by index.
- Filename-based namespaces remain enabled by the existing defaults.
- Existing layer precedence remains unchanged.
- Missing config directories remain non-fatal unless strict behavior is explicitly selected.
- JavaScript and JSON/JSONC config loading remain available in compatibility mode.
- Runtime mutation remains opt-in through the established options.
- Existing plugin shapes are adapted into the canonical lifecycle.
- The historical `HttpService` root export remains a module object. `HttpServiceClass` is the additive constructor alias.

## Compatibility manifest

`V1_COMPATIBILITY_MANIFEST` captures the minimum public callable surface. CI compares each build against it and rejects missing or type-changed members.

## Profiles

### `compat`

Preserves established behavior. Enterprise APIs are available but conservative restrictions are not silently enabled.

### `strict`

Adds immutable publication, schema warnings, interpolation checks, deterministic plugin duplicate rejection, and fail-closed reloads.

### `production`

Adds unknown-key rejection, executable-config restrictions, signed-patch expectations, signed last-known-good recovery, trusted tenant resolution, and fail-closed policy checks.

## Deprecation policy

No current public API is removed in 2.0. Future deprecations must:

1. Remain callable for at least one major release.
2. Emit a structured diagnostic rather than a console-only warning.
3. Include a compatibility adapter and migration example.
4. Be represented in the public-surface manifest and type declarations.
