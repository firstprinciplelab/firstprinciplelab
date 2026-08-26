# RawNode Monitor

RawNode Monitor is the zero-dependency observability control plane for RawNode and primitive Node.js applications. It correlates metrics, traces, logs, events, health, resources, deployments, alerts, SLOs, incidents, fleet state, and PM supervision without owning a network listener or blocking application work.

## Responsibility boundaries

- `rawnode-pm`: process supervision, readiness, restart, replacement, quarantine, local runtime diagnostics.
- `rawnode-logger`: structured records, audit, redaction, serialization, and log transports.
- `src/monitor`: cross-module correlation, metrics, tracing, durable history, alerting, SLOs, incidents, topology, Studio, and operational analysis.

Monitor is independently usable. PM and Logger never depend on it. Integrations are duck-typed and optional.

## Runtime guarantees

- ESM and primitive Node.js only.
- No external dependencies.
- No synchronous filesystem operations in request or signal hot paths.
- Item- and byte-bounded ingestion with explicit overflow policies.
- Cooperative, budgeted batches with bounded in-flight exports.
- Storage and remote exporters are never awaited by application instrumentation.
- Cardinality limits at registry, instrument, label-count, and label-size levels.
- W3C `traceparent`, `tracestate`, and bounded baggage propagation.
- Secret-aware telemetry redaction while preserving trace and correlation identifiers.
- Graceful flush and teardown with process-owning deadlines.
- Required sinks receive bounded retries; exhausted batches create bounded failed-batch diagnostics instead of disappearing silently.
- JSONL history is queried by streaming byte-, line-, and scan-bounded readers rather than whole-file loads.
- Composite persistence counts one logical write, distinguishes durable from cache stores, and queries durable history by default.
- HTTP and OTLP exporters split oversized batches, cap responses, reject embedded credentials, and verify TLS by default.
- Registration-only Foundation boot remains side-effect free.

## Application usage

```js
const monitor = app.monitor();

monitor.metrics.counter('orders_created_total').inc({ tenant: 'public' });
monitor.metrics.histogram('order_create_duration_seconds').record(0.042, {
  route: 'orders.store',
});

await monitor.trace('orders.create', {
  attributes: { 'order.id': order.id },
}, async (span) => {
  await repository.insert(order);
  span.setAttribute('db.system', 'mongodb');
});

monitor.registerHealth('orders.database', async () => ({
  ok: await repository.ping(),
  ready: true,
  live: true,
}), { critical: true, kind: 'dependency' });
```

## Alert rule

```js
monitor.registerAlert({
  id: 'payments-failure-ratio',
  name: 'Payment failure ratio is elevated',
  severity: 'critical',
  pendingForMs: 5 * 60_000,
  recoveryThreshold: 0.02,
  incident: true,
  runbook: 'payments.failure-ratio',
  evaluate: async ({ monitor }) => {
    const result = await monitor.query.aggregate({
      kind: 'event',
      field: 'payload.payload.failed',
      operation: 'avg',
      since: Date.now() - 10 * 60_000,
      scanLimit: 20_000,
    });
    const ratio = Number(result.groups[0]?.value || 0);
    return { firing: ratio > 0.05, value: ratio };
  },
});
```

## SLO and error budget

```js
monitor.registerSlo({
  id: 'http-availability',
  name: 'HTTP availability',
  objective: 0.9995,
  windowMs: 30 * 24 * 60 * 60_000,
  indicator: {
    type: 'error-ratio',
    bad: 'rawnode_http_server_requests_total',
    badLabels: { status_class: '5xx' },
    total: 'rawnode_http_server_requests_total',
  },
});
```

## Runbooks and incidents

```js
monitor.registerRunbook({
  id: 'payments.failure-ratio',
  title: 'Payment failure ratio',
  summary: 'Determine whether failures are provider-, tenant-, or deployment-specific.',
  steps: [
    'Compare failure ratio by provider and operation.',
    'Inspect traces for the first failing operation.',
    'Correlate the change with deployment markers.',
    'Capture diagnostics before any process replacement.',
  ],
});
```

## Storage

Supported drivers:

- `none`: no durable signal storage.
- `memory`: bounded process-local history, ideal for tests and development.
- `file`: append-only JSONL with asynchronous rotation and retention.
- `rawmongo`: batched kind-specific collections with query indexes.
- `composite`: memory plus one or more named durable stores.

Composite mode accepts an ordered `storage.drivers` list such as `['memory', 'rawmongo', 'file']`. `storage.queryStore` chooses the default historical source. With `storage.required=true`, at least one durable store must accept every batch; a successful memory-cache write alone is not considered durable.

The file driver uses append-only JSONL, asynchronous rotation, bounded streaming queries, oversized-line rejection, and retention pruning. The RawMongo driver partitions signals by kind, performs bounded global fan-out when no kind is supplied, and stores an absolute `expiresAt` value derived from the configured retention period.

Run the included migration before enabling required RawMongo persistence:

```text
node raw migrate
```

## Console

```text
node raw monitor:status --json
node raw monitor:doctor --deep
node raw monitor:health --readiness
node raw monitor:metrics --history
node raw monitor:prometheus
node raw monitor:resources --collect
node raw monitor:traces --limit=100
node raw monitor:alerts evaluate
node raw monitor:alerts acknowledge latency-high --actor=operator
node raw monitor:alerts silence latency-high --duration-ms=3600000 --reason="maintenance"
node raw monitor:slos --evaluate
node raw monitor:incidents list
node raw monitor:incidents resolve <id> --message="mitigated"
node raw monitor:anomalies all --baselines --series
node raw monitor:synthetics run [check-id] --force
node raw monitor:correlate <trace-id> --window-ms=900000 --limit=500
node raw monitor:diagnostics --traces
node raw monitor:bundle --reason=incident-review
node raw monitor:deployment deployed --version=1.2.0 --commit=<sha>
node raw monitor:flush
```


## Adaptive analysis, leak detection, and correlation

Monitor includes bounded online analysis rather than requiring every anomaly threshold to be static:

```js
monitor.registerAnomaly({
  id: 'checkout-latency-adaptive',
  metric: 'rawnode_checkout_duration_seconds',
  labels: { quantile: 'p99' },
  method: 'mad',
  threshold: 6,
  warmupSamples: 30,
  cooldownMs: 5 * 60_000,
  alert: true,
});

monitor.registerLeak({
  id: 'worker-rss-growth',
  metric: 'rawnode_monitor_process_memory_bytes',
  labels: { kind: 'rss' },
  windowSamples: 60,
  minSamples: 30,
  minGrowthRatio: 0.25,
  minR2: 0.9,
  alert: true,
});
```

Adaptive baselines use bounded streaming state, EWMA, median/MAD scoring, warmup requirements, cooldowns, and recovery events. Leak rules use bounded linear regression, slope, growth ratio, and R² confidence. Correlation ranks evidence from trace IDs, request IDs, tenant/service identity, deployment proximity, and time windows without unbounded scans.

## Synthetic checks

HTTP, TCP, DNS, and custom checks share one deadline-, concurrency-, response-, history-, and failure-threshold-aware scheduler:

```js
monitor.registerSynthetic({
  id: 'public-health',
  type: 'http',
  url: 'https://app.example.test/health',
  intervalMs: 60_000,
  timeoutMs: 5_000,
  expectedStatus: [200],
  failureThreshold: 3,
  recoveryThreshold: 2,
  alert: true,
});
```

Synthetic checks emit latency and availability metrics, state transitions, alert rules, and bounded history. They do not start unless synthetics are enabled and the runtime receives background-start capability.

## Plugin lifecycle

Monitor plugins are dependency-ordered and can participate in `setup`, `start`, bounded hook notifications, `flush`, and reverse-order `close`:

```js
monitor.registerPlugin({
  name: 'business-observability',
  dependencies: ['payments-observability'],
  async setup(api) {
    const checkouts = api.metrics
      .counter('business_checkout_total')
      .labels({ channel: 'web' });

    api.hook('signal.admitted', (signal) => {
      if (signal.kind === 'event' && signal.payload?.name === 'checkout.completed') {
        checkouts.inc();
      }
    });
  },
});
```

`notify()` never invokes user code inline. Notifications enter a separately item- and byte-bounded queue, drain in cooperative batches, and expose admitted/dropped/high-water statistics. `monitor.flush()` drains queued hooks, invokes each plugin's optional `flush(api, options)` method in dependency order, then flushes telemetry sinks; shutdown closes plugins in reverse dependency order.

## Monitor Studio

The provider registers Studio beneath `MONITOR_STUDIO_PREFIX`, defaulting to:

```text
/__rawnode/monitor
```

Production Studio is disabled unless explicitly enabled. When enabled remotely, configure `MONITOR_STUDIO_TOKEN`. Local-only mode accepts loopback clients. Browser credentials are never embedded in query strings; authenticated Studio uses bearer-backed API polling rather than native EventSource. Live Studio summaries enter a separate item- and byte-bounded cooperative queue before any socket write, and each SSE client has an independent drain-aware byte ceiling.

## Prometheus

```js
const text = app.monitor().prometheus();
```

Studio exposes the same text at its protected `/api/prometheus` endpoint. A dedicated scrape route can be registered by an application using the bound `monitor.runtime` and its authorization policy.

## PM integration

Monitor registers itself as a PM resource when a compatible PM runtime exists:

```text
health()       -> Monitor readiness report
metrics()      -> current metric registry snapshot
diagnostics()  -> bounded, redacted cross-signal diagnostics
```

PM remains responsible for remediation. Monitor never restarts a process directly.

## Security checklist

- Keep body capture disabled.
- Keep header capture allowlisted.
- Require signed remote ingestion.
- Set a Studio operator token for non-loopback access.
- Limit label cardinality; never use raw URLs, user IDs, tokens, or query strings as labels.
- Hash tenant/user identifiers only where the operational use case allows it.
- Restrict diagnostics bundle filesystem permissions and retention.
- Treat telemetry storage as sensitive production data.
