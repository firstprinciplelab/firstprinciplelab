# RawNode Monitor architecture

## Responsibility boundary

```text
Application modules / protocols / jobs / clients
              │
              ▼
   optional instrumentation adapters
              │
              ▼
┌──────────────────────────────────────────────┐
│               MonitorRuntime                 │
│ context · metrics · tracing · health         │
│ resources · analysis · alerts · SLOs         │
│ incidents · synthetics · fleet · Studio      │
└───────────────┬──────────────────────────────┘
                │ immutable, redacted envelopes
                ▼
      bounded SignalPipeline
      item cap · byte cap · batching
      retries · cooperative budget
                │
      ┌─────────┼──────────────┐
      ▼         ▼              ▼
   storage   exporters      event bridge
                │
                ▼
         operator surfaces
   Console · Studio · Prometheus · PM resource
```

`rawnode-pm` remains the remediation actuator. `rawnode-logger` remains the structured-record and audit owner. Monitor consumes their public health, metric, event, and diagnostic contracts without introducing reverse dependencies.

## Module map

```text
src/monitor/
├── MonitorRuntime.js             lifecycle and composition root
├── MonitorManager.js             named runtime registry
├── core/                         context, lifecycle, envelopes
├── metrics/                      counters, gauges, histograms, history, Prometheus
├── tracing/                      W3C context, samplers, spans, processors, span store
├── pipeline/                     bounded admission and asynchronous delivery
├── storage/                      none, memory, JSONL, RawMongo, composite, retention
├── exporters/                    callback, events, HTTP JSON, OTLP JSON, StatsD
├── health/                       liveness/readiness/health registry
├── resources/                    module discovery, snapshots, diagnostics
├── alerts/                       rules, state machines, silences, notifications
├── slo/                          indicators, compliance, budgets, burn rates
├── incidents/                    deduplication, timelines, runbooks
├── analysis/                     streaming baselines, anomaly/leak/correlation engines
├── synthetics/                   HTTP, TCP, DNS, and custom checks
├── cluster/                      fleet registry, signed envelopes, leader lease
├── integrations/                 HTTP, Logger, Events, PM, protocols, fetch, operations
├── plugins/                      dependency graph and bounded lifecycle hooks
├── deployments/                 deployment markers and correlation
├── query/                        bounded cross-signal query/aggregation
├── system/                       process, memory, CPU, GC, and event-loop collection
├── diagnostics/                  doctor and redacted diagnostic bundles
├── studio/                       protected operator API, SSE/polling UI, assets
├── console/                      artisan-like `monitor:*` commands
├── security/                     serializer, redactor, HMAC authentication
└── testing/                      recorder and deterministic test helpers
```

## Hot-path contract

Instrumentation performs validation, bounded serialization/redaction, and queue admission only. It does not await filesystem, database, network, Studio, alert, SLO, synthetic, or plugin work.

Metrics can bind stable labels once:

```js
const completed = monitor.metrics
  .counter('checkout_completed_total')
  .labels({ channel: 'web' });

completed.inc();
```

Unsampled spans avoid span-store and pipeline allocation. Disabled Monitor rejects instrumentation immediately. Plugin notification allocation is skipped entirely when the hook name has no registered handlers.

## Storage strategy

- **Memory**: item- and byte-bounded development/test history.
- **JSONL**: append-only asynchronous writes, rotation, retention, and streaming queries with byte/line/scan ceilings.
- **RawMongo**: kind-partitioned collections, bounded fan-out, batched writes, indexed queries, absolute expiration.
- **Composite**: named stores, explicit durable requirements, logical-write accounting, and preferred historical query source.

## Failure semantics

- Optional integrations and exporters isolate failures by default.
- Required sinks use bounded retry and fail flush/close explicitly after exhaustion.
- Failed-batch diagnostics retain identifiers and error metadata, not unbounded full payloads.
- Required durable storage cannot be satisfied by memory cache alone.
- Studio, query, trace, history, correlation, synthetic, and fleet surfaces all apply explicit limits.
- Registration-only Console boot registers services and descriptors but starts no listeners, timers, workers, or subscribers.
