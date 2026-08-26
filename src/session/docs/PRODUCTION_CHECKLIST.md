# Production Readiness Checklist

- [ ] `SESSION_PROFILE=production` or `strict` has been exercised in staging.
- [ ] Session secrets are random, at least 32 bytes, versioned, and stored outside source control.
- [ ] HTTPS and trusted-proxy behavior produce the expected `Secure` and `__Host-` cookie identity.
- [ ] The selected store advertises atomic compare-and-swap for `SESSION_CONFLICT=reject` or `merge`.
- [ ] Redis or Mongo registry and revocation epochs are shared by every worker and region that serves the application.
- [ ] Pub/Sub invalidation is scoped by application/environment; durable replay is enabled where message loss is unacceptable.
- [ ] Supplied Mongo migrations and TTL indexes are applied.
- [ ] `session:doctor`, `session:keys:check`, and `session:store:probe` pass against deployment infrastructure.
- [ ] Login, MFA, privilege elevation, password reset, impersonation, and logout call `commitRequired()` or explicitly await `commit()`.
- [ ] Commit queue, load latency, write latency, conflicts, token rejection, cookie bytes, and invalidation lag are monitored.
- [ ] Graceful shutdown drains admitted commits before workers exit.
- [ ] The application has concurrency, key-rotation, expiry, CSRF, store-outage, and invalidation-replay tests.
- [ ] A live Redis/RawMongo deployment probe is part of deployment validation; deterministic adapter tests alone are not a substitute for environment verification.
