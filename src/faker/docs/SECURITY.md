# Security and synthetic-data policy

RawNode Faker is intended for tests, development, demos, documentation, controlled load generation, and repeatable seed environments. It must not be treated as a source of real identity data.

## Safe defaults

- Payment, account, session, token, invoice, shipment, and similar identifiers carry obvious test markers by default.
- Custom generators marked `sensitive: true` are blocked unless `safety.allowSensitive` is explicitly enabled.
- Operational events contain names, counts, timing, scope, and error metadata—not generated record values.
- Event replay is bounded by event-name count, entries per event, total retained bytes, and payload bytes.
- Cache and uniqueness stores are bounded or TTL-controlled.
- Generated values are never used as cryptographic secrets. Secure random mode improves unpredictability but does not turn fixture values into production credentials.

## Production controls

Keep `FAKER_ALLOW_SENSITIVE=false`. Use a dedicated seed and tenant namespace per environment. Do not reuse production customer namespaces for test uniqueness keys. Configure a finite TTL for Redis/cache uniqueness. Keep event payload retention disabled or tightly bounded when application code dispatches custom faker events.

When exporting fixtures, use restricted storage paths and normal RawNode filesystem policy controls. Treat exports as potentially sensitive if application-specific generators copy real records into their context.

## Custom extensions

Review custom domain packs, schemas, factories, and scenarios as application code. A custom generator can call any primitive made available to it by the application. Prefer passing only the faker context rather than database records containing real personal data.

Unsupported JSON Schema regex features fail explicitly. Use `x-faker` only with reviewed method paths; arbitrary code evaluation is never used.
