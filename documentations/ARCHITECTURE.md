# Layered Environment Architecture

## Guarantees

- Deterministic lexical fragment ordering.
- One immutable snapshot commit after every layer has parsed.
- Forward and cross-file `${KEY}` interpolation.
- Existing `process.env` values remain authoritative.
- Duplicate-key diagnostics include both source files and line numbers.
- Production defaults to duplicate rejection; development defaults to warnings.
- Missing optional layers do not fail startup.
- Required layers, root escapes, policy failures, and duplicate errors reject the transaction.
- The last good snapshot remains available after a rejected reload.
- File watching is grouped by directory rather than creating one watcher for every fragment.

## Fragment ownership

| File | Responsibility |
|---|---|
| `00-application.env` | application, views, PWA, product, Kanban, invoice |
| `10-database.env` | RawMongo, MongoDB, BSON |
| `20-security.env` | auth, access, JWT, password policy |
| `30-state.env` | session and cache |
| `40-network.env` | HTTP, routes, unified, WS, TCP, UDP, Live, SDSPA |
| `50-business.env` | mail, payment, filesystem, Google/Gmail, outbound HTTP |
| `60-runtime.env` | events, PM, console, config runtime |
| `70-observability.env` | logger and colors runtime |
| `80-development.env` | faker, tests, validator, editor |

## Compatibility

When no `.env.d`, `.env.environments`, `.env.secrets.local`, or explicit layer list exists, `DotenvServiceProvider` retains the previous `.env` plus `.env.{environment}` behavior.
