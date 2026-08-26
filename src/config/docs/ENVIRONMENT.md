# Environment Configuration

RawNode Config uses one parser contract for runtime loading and a value-safe audit parser for diagnostics.

## Recommended workflow

```bash
rawnode-config env:audit .env --production --json
rawnode-config env:sanitize .env --out .env.enterprise.example --dedupe
rawnode-config env:schema .env --out config/env.enterprise.schema.json --production
```

## Audit guarantees

Audit reports contain key names, line positions, sections, inferred types, reference names, byte lengths, and secret value shapes. Secret values are stored only in non-enumerable temporary parser slots and are never serialized in reports.

The audit detects:

- Duplicate assignments and effective last-write behavior.
- Malformed assignments and quote errors.
- Missing interpolation references and interpolation cycles.
- Weak or placeholder credentials.
- Literal shared secrets requiring rotation.
- Empty production-required credentials.
- Production debug and signing-policy problems.
- Runtime/audit parser divergence.

## Generated example

The sanitizer:

- Replaces literal credentials with `<inject-securely>`.
- Preserves safe `${OTHER_KEY}` references.
- Preserves empty optional credential slots.
- Removes earlier duplicate assignments when `dedupe` is enabled.
- Preserves comments, sections, and non-secret defaults.

The npm package publishes the generated safe template as `examples/environment.enterprise.example` and its machine-readable contract as `examples/config-env.schema.json`. The original environment file and private audit reports are never packaged.

## Duplicate policy

Use `last-wins` only for compatibility. Use `warn` in development and `reject` in production.

## Secret naming

Credential names such as `JWT_SECRET`, `APP_KEY`, `*_API_KEY`, `*_PRIVATE_KEY`, `*_PASSWORD`, and `*_HMAC_KEY` are classified as sensitive. Metadata such as password field names, token TTLs, token prefixes, TLS request-cert flags, and key identifiers are not treated as credentials.
