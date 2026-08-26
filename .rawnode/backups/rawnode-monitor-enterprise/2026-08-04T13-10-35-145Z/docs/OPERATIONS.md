# RawNode Monitor operations guide

## Daily operator flow

```bash
node raw monitor:status --json
node raw monitor:health --readiness
node raw monitor:alerts current
node raw monitor:incidents list
node raw monitor:slos --evaluate
```

Start with the health report, then correlate an alert or incident with traces, deployment markers, resource snapshots, logs, and nearby signals.

## Incident capture

```bash
node raw monitor:correlate <trace-or-request-id> --window-ms=900000 --limit=500
node raw monitor:diagnostics --traces
node raw monitor:bundle --reason=incident-review
```

Bundles are bounded and redacted. Capture diagnostics before restarting or replacing a process whenever possible. PM remains the component that performs restart, reload, scale, quarantine, or replacement actions.

## Capacity and backpressure

Watch the Monitor self-metrics and snapshots for:

- queue items/bytes and high-water marks;
- dropped-new or dropped-oldest signals;
- blocked/waiting asynchronous admissions;
- failed batches and required sink retries;
- exporter response codes and retry counts;
- file query truncation and oversized lines;
- metric cardinality rejections;
- plugin notification drops;
- Studio stream drops;
- collection duration and event-loop delay.

Raise limits only after identifying whether the bottleneck is admission, serialization, persistence, export, or downstream availability. Prefer reducing noisy instrumentation or label cardinality before increasing memory ceilings.

## Deployment markers

```bash
node raw monitor:deployment deployed --version=1.2.0 --commit=<sha>
```

Deployment markers are incorporated into correlation and incident timelines. Emit rollback, failed, and completed states from the same release automation.

## Synthetic checks

```bash
node raw monitor:synthetics run --force
node raw monitor:synthetics run application-readiness --force
```

Use failure and recovery thresholds to avoid transient alerts. Keep external checks separate from internal dependency health: a healthy process can still be inaccessible through DNS, TLS, routing, or an upstream proxy.

## Graceful shutdown

The runtime stops producers, drains bounded plugin hooks, flushes plugin buffers, flushes telemetry sinks, and then closes stores/exporters under a process-owning deadline. Do not call `process.exit()` before application teardown completes.
