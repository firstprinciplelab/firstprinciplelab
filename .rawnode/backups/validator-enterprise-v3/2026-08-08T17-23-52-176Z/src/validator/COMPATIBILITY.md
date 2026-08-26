# Compatibility Contract

RawNode Validator 2 treats v1 behavior as a permanent compatibility surface rather than an incidental implementation detail.

## Preserved root API

The following exports remain available:

- `Validator`
- `SchemaValidator`
- `EmailDomainValidator`

`SchemaValidator` defaults to `profile: 'legacy'`. Existing callers do not enter the compiled strict engine unless they explicitly request `strict` or `enterprise`.

## Preserved schema forms

- Object rule declarations
- Pipe-delimited declarations
- Constructors and tuple declarations
- Nested object and array schemas
- Defaults and conditional rules
- Custom and compliance callbacks
- Synchronous and asynchronous plugin registration
- Existing sanitization and error aggregation
- Existing email status values and SPF/DMARC properties

## Public manifest

`src/enterprise/compatibility/v1-public-manifest.json` captures the v1 root exports, static validator methods, and SchemaValidator methods. `CompatibilityProbe` compares the running implementation against that baseline. CI fails when a required entry disappears.

## Additive corrections

The following corrections preserve intent while removing nondeterminism or crashes:

- Global/sticky regular expressions reset `lastIndex` before and after execution.
- Pipe rules accept structured comma arguments without JSON parse failures.
- String/array `min` and `max` use length semantics.
- Worker execution resolves the correct module entry.
- Background refresh timers are unreferenced and explicitly closeable.
- Core rules are not accidentally re-run as dynamic validators.

## Profiles

`legacy` is the compatibility profile. `strict` and `enterprise` are additive opt-in profiles with immutable input handling, schema compilation, stronger unknown-key policies, typed issues, and execution budgets.

## Semver policy

- Existing v1 methods and result fields are not removed in a minor release.
- New rules, result metadata, exports, and integration layers are additive.
- A future default-profile change would require a major release and a migration period; legacy mode would remain available.
