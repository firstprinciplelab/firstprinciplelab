# Operations and Release Checklist

## Build and package gates

```bash
npm run manifest
npm run check
npm test
npm run check:types
npm run ci:zero-deps
npm run check:consumer
```

The release is not ready if any gate is skipped.

## Deployment configuration

- Select an explicit profile. Use `production` for public application boundaries and `rawmongo` inside the driver.
- Configure limits from the application’s actual payload policy.
- Configure a `toBSONAllowlist` before enabling the production profile for model objects.
- Set arena ceilings per worker process, not only per host.
- Enable worker offload only for measured large-payload cases.
- Export metrics and alert on limit rejections, arena high-water growth, worker queue saturation, checksum failures, UTF-8 failures, and slow codec operations.
- Close runtimes during graceful shutdown.

## RawMongo rollout

- Negotiate server limits from `hello` for every selected server.
- Test ordered and unordered bulk writes at all three limit boundaries.
- Test every representative TCP split point.
- Test socket backpressure and connection closure during the final segment.
- Verify borrowed cursor-view ownership before enabling lazy views.
- Canary segmented writes before removing the old aggregate path.

## Security validation

- Run the malformed corpus and fuzz-generated lengths.
- Verify getters are not invoked in strict or production mode.
- Verify duplicate keys and noncanonical arrays are rejected.
- Verify excessive depth and work stop before stack or memory exhaustion.
- Verify production ObjectId generation never uses weak randomness.
- Verify diagnostics and logs contain no BSON values unless explicitly approved.

## Performance validation

- Run codec microbenchmarks on target hardware.
- Run end-to-end RawMongo query and bulk-write benchmarks.
- Record copied bytes and retained memory.
- Compare warmed and cold shape/projection paths.
- Verify no unbounded cache or arena growth after sustained load.
- Confirm event-loop delay under mixed HTTP, WebSocket, and database traffic.

## Rollback

The root package can remain on `compat`, and the immutable `raw-bson/legacy` entry can be used for targeted regression isolation. RawMongo should keep its former aggregate encoder available behind a temporary deployment flag until segmented writes are proven in production.
