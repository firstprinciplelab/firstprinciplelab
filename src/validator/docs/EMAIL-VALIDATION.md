# Email-Domain Validation

## Evidence tiers

| Tier | Checks |
|---|---|
| `syntax` | Address and IDN-normalized domain syntax |
| `policy` | Syntax plus disposable-domain policy |
| `domain` | Policy plus MX/A routing, SPF, DMARC, and optional DNSSEC trust |
| `deliverability` | Domain evidence plus bounded SMTP/TLS service probes |

## Result semantics

The original status values remain:

- `valid`
- `invalid`
- `unknown`
- `untrusted`

The result also includes `confidence`, `reasonCode`, per-check booleans, duration, domain, MX records, and warnings. A reachable SMTP greeting proves only that a mail service answered. It does not prove that a specific mailbox exists unless an explicitly enabled recipient probe returns supporting evidence.

## Lifecycle

```js
const validator = new EmailDomainValidator({
  profile: 'enterprise',
  deadlineMs: 10_000,
  concurrency: { maxSockets: 8, maxQueued: 500 },
});

try {
  const result = await validator.validate(address, { tier: 'domain', signal });
} finally {
  await validator.close();
}
```

`close()` stops blacklist refresh, rejects queued probes, aborts active DNS/SMTP/TLS adapters, destroys owned sockets, waits for the probe queue to drain up to `concurrency.closeTimeoutMs`, clears caches, and removes listeners. Timers used for greylisting retries are lifecycle-owned and cancelled during shutdown.

## Deterministic testing

Inject DNS, SMTP, and TLS adapters rather than depending on public infrastructure. This allows tests for null MX, NXDOMAIN, DNSSEC policy, greylisting, timeouts, and circuit breaking without network flakiness. A standards-significant null MX is preserved as an explicit no-mail result. An empty classic MX answer falls back to bounded A and AAAA resolution; it is not treated as a null MX.
