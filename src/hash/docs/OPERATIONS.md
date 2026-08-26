# Operations

## Capacity planning

Password hashing is deliberately expensive. Size `execution.scheduler.concurrency` from measured authentication capacity, not request concurrency. Use `maxActivePerTenant` to prevent a single tenant or credential-stuffing source from consuming every active slot.

Monitor:

- scheduler active, queued, and queued bytes;
- queue rejection and timeout counters;
- worker busy, queued, restart, and timeout counters;
- verification latency histograms;
- rehash-needed ratio;
- event-loop delay from `hash:bench`.

## Calibration

Run calibration on production-class hosts after CPU or runtime changes. Select the highest cost whose median remains under the target latency, then validate p95 behavior under concurrent login load.

Calibration never writes configuration automatically.

## Deployment gate

A recommended deployment gate is:

```bash
node ./bin/rawnode-hash.js hash:doctor --json
node ./bin/rawnode-hash.js hash:self-test --json
node --test
```

## Graceful shutdown

Call provider `teardown`, `tearDown`, `shutdown`, or `terminate`. The aliases exist for RawNode lifecycle compatibility. Supply a deadline appropriate for your orchestrator termination grace period.

## FIPS

The `fips` profile uses PBKDF2-SHA-256. `enforceRuntimeFips` additionally requires Node to report active FIPS mode. Policy selection and runtime mode are reported separately in health output.
