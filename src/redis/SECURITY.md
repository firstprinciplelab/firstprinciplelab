# RawNode Redis security guide

## Transport security

Use TLS for Redis credentials outside a trusted private network:

```js
createClient({
  url: 'rediss://service:password@redis.internal:6380/0',
  security: { requireTlsForPassword: true },
  tls: {
    rejectUnauthorized: true,
    servername: 'redis.internal',
    ca: process.env.REDIS_CA,
  },
});
```

Supported TLS controls are passed to `node:tls`, including CA, client certificate/key, PFX, passphrase, SNI, and minimum/maximum TLS version. Do not set `rejectUnauthorized: false` in production.

Sentinel credentials and TLS can be configured independently from Redis master credentials.

## ACL authentication

Both password-only authentication and Redis ACL username/password authentication are supported. Under RESP3, authentication can be part of `HELLO 3`; under RESP2, the client sends `AUTH` before becoming ready.

Use `rawnode-redis doctor` to compute an ACL command plan for enabled features. The exact ACL should be narrower than a universal example because a cache-only application does not need Streams, scripting, Functions, Pub/Sub, or Cluster administration commands.

## Dangerous command policy

The enterprise profile denies dangerous administrative operations before they are written to the socket. The protected set includes destructive or server-control operations such as `FLUSHALL`, `FLUSHDB`, `SHUTDOWN`, `DEBUG`, `MODULE`, `MIGRATE`, replication reconfiguration, and sensitive subcommands under `CONFIG`, `SCRIPT`, `FUNCTION`, and `CLUSTER`.

An administrative tool can opt in explicitly:

```js
createClient({
  profile: 'enterprise',
  commandPolicy: { dangerous: 'allow' },
});
```

Use a separate credential and process for administrative workflows rather than weakening a general application client.

## Secret and payload redaction

RawNode Redis centralizes redaction for:

- Redis URLs
- passwords and ACL credentials
- TLS key/PFX material
- values in `SET`, `MSET`, `HSET`, and publish commands
- error/event previews
- diagnostic reports

Metrics never use command values or full keys as labels. Tenant or request identifiers should be bounded and controlled by the application.

## Delivery ambiguity

After a socket failure, a client may be unable to prove whether Redis executed a command. RawNode Redis represents this explicitly:

```js
try {
  await redis.incr('invoice-sequence');
} catch (error) {
  if (error.ambiguous) {
    // Reconcile with an idempotency key or authoritative datastore.
  }
}
```

Do not blindly retry ambiguous non-idempotent writes. Prefer idempotency keys, fenced locks, compare-and-swap scripts, or application-level reconciliation.

## Multi-tenancy

Use namespaces to prevent accidental cross-tenant keys:

```js
const tenant = redis.namespace('tenant:42', {
  tenant: '42',
  hashTag: 'tenant:42',
  strict: true,
  maxKeyBytes: 512,
});
```

A namespace is a key-construction boundary, not an authorization boundary. Redis ACLs, application authorization, and separate credentials/databases/clusters may still be required.

## Pub/Sub and worker payloads

Bound handler concurrency and backlog to avoid unbounded memory growth. Treat deserialized messages as untrusted input. Worker pools have queue, byte, timeout, and respawn budgets; configure strict overflow rejection for workloads that must never fall back to main-thread JSON processing.

## Locks

Distributed locks should use fencing tokens when controlling an external resource. A lock can expire while a paused process still believes it owns the resource. The fencing token lets the protected resource reject stale owners.

## Operational recommendations

- Rotate credentials and certificates through controlled reconnects.
- Separate application, administrative, Sentinel, and monitoring credentials.
- Keep Redis protected by network controls even when TLS/ACLs are enabled.
- Set offline queue and pending-command limits according to memory budgets.
- Alert on reconnect storms, ambiguous writes, tombstone pressure, topology age, Cluster redirects, and dead-letter growth.
- Run the doctor in deployment validation, but enable its write probe only where an ephemeral key is acceptable.
