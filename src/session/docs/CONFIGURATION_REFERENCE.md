# Session Configuration Reference

RawNode Session normalizes configuration once at boot through `SessionConfiguration`, validates enums and bounds, freezes plain configuration branches, and preserves legacy option names.

## Core

| Environment variable | Default | Purpose |
|---|---:|---|
| `SESSION_PROFILE` | `compat` | `compat`, `enterprise`, `production`, `strict`, `stateless`, or `test` |
| `SESSION_SECRET` | `APP_KEY` | Primary token encryption secret; use at least 32 random bytes in production |
| `SESSION_DRIVER` | `native` | `native`, `memory`, `redis`, `mongo`, or `stateless` |
| `SESSION_TTL` | `7d` | Idle lifetime; duration suffixes `ms`, `s`, `m`, `h`, `d`, and `w` are accepted |
| `SESSION_ABSOLUTE_TTL` | disabled | Maximum lifetime independent of activity |
| `SESSION_TOUCH_INTERVAL` | `60s` | Minimum server-side TTL refresh interval |
| `SESSION_CONFLICT` | `last-write-wins` | `last-write-wins`, `reject`, or `merge` |

## Cookies and tokens

| Environment variable | Default | Purpose |
|---|---:|---|
| `SESSION_COOKIE` | `rawnode_sid` | Base cookie name |
| `SESSION_COOKIE_ALIASES` | empty | Comma-separated legacy names read during migration |
| `SESSION_COOKIE_SECURE` | `auto` | `true`, `false`, or request-aware `auto` |
| `SESSION_COOKIE_PREFIX` | `none` | `none`, `auto`, `host`, or `secure` |
| `SESSION_COOKIE_DUPLICATE` | `last` | `first`, `last`, or `reject` |
| `SESSION_COOKIE_HEADER_MAX_BYTES` | `16384` | Maximum parsed Cookie header bytes |
| `SESSION_TOKEN_VERSION` | profile-dependent | `2` or `3`; non-compat profiles default to v3 |
| `SESSION_TOKEN_AUDIENCE` | application name | Authenticated audience binding |
| `SESSION_NAMESPACE` | app and environment | Cross-application isolation namespace |
| `SESSION_TOKEN_MAX_BYTES` | `65536` | Maximum encrypted token bytes |
| `SESSION_MAX_COOKIE_BYTES` | `3800` | Maximum emitted `Set-Cookie` line size |

## Serialization limits

`SESSION_MAX_DEPTH`, `SESSION_MAX_KEYS`, `SESSION_MAX_ARRAY_ITEMS`, `SESSION_MAX_NODES`, `SESSION_MAX_WORK_UNITS`, `SESSION_MAX_KEY_BYTES`, `SESSION_MAX_VALUE_BYTES`, and `SESSION_MAX_BYTES` bound CPU work and memory before persistence. Production and strict profiles reject unsupported values instead of stripping them.

## Commit and concurrency

| Environment variable | Default | Purpose |
|---|---:|---|
| `SESSION_WRITE_MODE` | `afterEnd` | Ordinary stateful persistence timing |
| `SESSION_SECURITY_BEFORE_END` | `true` | Persist marked security-sensitive writes before response finish |
| `SESSION_COMMIT_TIMEOUT` | `10s` | Commit deadline |
| `SESSION_LOAD_TIMEOUT` | `5s` | Load deadline |
| `SESSION_COMMIT_MAX_IN_FLIGHT` | `1024` | Concurrent commit admissions |
| `SESSION_COMMIT_MAX_QUEUED` | `10000` | Pending commit count bound |
| `SESSION_COMMIT_MAX_QUEUED_BYTES` | `64MiB` | Pending commit byte bound |
| `SESSION_COMMIT_OVERFLOW` | profile-dependent | `reject`, `drop-touch`, or `drop-oldest` |
| `SESSION_LATE_MUTATION` | profile-dependent | `warn`, `reject`, or `persist` |
| `SESSION_LOCKING` | `false` | Enable request/session lock policy where the store supports it |
| `SESSION_MERGE_RETRIES` | `2` | Bounded three-way merge retries |

## CSRF

Non-compat profiles default to masked tokens, disabled query tokens, Origin validation, and Fetch Metadata validation. Configure trusted origins with `SESSION_CSRF_TRUSTED_ORIGINS` and route exceptions with `SESSION_CSRF_EXCEPT`.

## Distributed operation

Use a shared registry and revocation store for multi-worker deployments:

```text
SESSION_REGISTRY_DRIVER=redis
SESSION_REVOCATION_DRIVER=redis
SESSION_INVALIDATION=true
SESSION_INVALIDATION_DURABLE=true
SESSION_NODE_ID=web-03-boot-<uuid>
```

Redis and Mongo clients remain injected RawNode services. The session package has no external runtime dependency and closes only resources explicitly marked as owned.

## Programmatic key rotation

```js
const manager = new SessionManager({
  profile: 'production',
  keys: [
    { id: '2026-07', secret: process.env.SESSION_KEY_2026_07, primary: true },
    { id: '2026-06', secret: process.env.SESSION_KEY_2026_06 },
  ],
});
```

New tokens use the primary key. Retained keys remain read-only and trigger automatic cookie reissue.
