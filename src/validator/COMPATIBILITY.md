# Compatibility Contract

RawNode Validator 3 is an additive upgrade over v2.

## Frozen contracts

1. The package root remains CommonJS-compatible and ESM-compatible.
2. `SchemaValidator` remains the default schema constructor.
3. The default profile remains `legacy`.
4. Primitive `Validator` static methods remain available.
5. Existing string, object, tuple, callback, fluent, partial-validation, sanitization, plugin, email-domain, HTTP, testing, provider, config, and legacy exports remain callable.
6. The RawNode container bindings `validator`, `validator.schema`, and `validator.primitive` retain their existing constructor identities.
7. Legacy mutation, unknown-key, sanitization, getter, and cycle behavior remains profile-specific and unchanged.
8. Existing error messages, codes, paths, and ordering are guarded by behavioral fixtures.

## Compatibility laboratory

The package includes three independent checks:

- **Surface probe:** exports, static methods, prototype methods, and additive changes.
- **Behavior manifest:** normalized inputs before/after validation, result data, errors, issues, messages, profile, and exceptions.
- **Differential runner:** executes the current and universal engines against a portable corpus and reports semantic differences.

The retained v2 baseline contains 19 profile-specific cases. It is stored in `src/compatibility/v2-behavior-manifest.json` and is compared during tests.

## Shadow execution

Applications can execute universal validation beside the current engine and record differences without changing the returned production result. This is the preferred migration path for large applications.

## Versioning policy

- Additive rule metadata, result metadata, package exports, and container bindings may be introduced in minor releases.
- Changes to default profiles, legacy mutation, error codes, messages, ordering, or root export identity require a major release.
- Browser manifests are versioned independently through `schemaVersion`, `protocolVersion`, schema version, and `buildId`.
