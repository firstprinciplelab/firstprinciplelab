'use strict';

export default function registerEnterpriseMonitor(app) {
  const monitor = app.monitor();

  monitor.registerRunbook({
    id: 'rawmongo.latency',
    title: 'RawMongo latency response',
    summary: 'Determine whether latency is query-, pool-, host-, or deployment-driven.',
    steps: [
      'Inspect query spans and collection/index attributes.',
      'Check pool wait and documents-examined metrics.',
      'Compare the first latency inflection with deployment markers.',
      'Capture a diagnostics bundle before replacing an instance.',
    ],
  });

  monitor.registerAlert({
    id: 'rawmongo-latency-p95',
    name: 'RawMongo p95 latency elevated',
    severity: 'warning',
    metric: 'rawnode_rawmongo_operation_duration_seconds',
    labels: { quantile: 'p95' },
    comparator: 'gt',
    threshold: 0.1,
    recoveryThreshold: 0.05,
    pendingForMs: 60_000,
    runbook: 'rawmongo.latency',
  });

  monitor.registerAnomaly({
    id: 'rawmongo-latency-adaptive',
    name: 'Adaptive RawMongo latency anomaly',
    metric: 'rawnode_rawmongo_operation_duration_seconds',
    labels: { quantile: 'p95' },
    method: 'mad',
    threshold: 6,
    warmupSamples: 30,
    cooldownMs: 5 * 60_000,
    alert: true,
    runbook: 'rawmongo.latency',
  });

  monitor.registerSlo({
    id: 'api-availability',
    name: 'API availability',
    objective: 0.999,
    windowMs: 30 * 24 * 60 * 60_000,
    indicator: { type: 'availability' },
  });

  if (process.env.APP_URL) {
    monitor.registerSynthetic({
      id: 'application-readiness',
      name: 'Application readiness endpoint',
      type: 'http',
      url: new URL('/health/ready', process.env.APP_URL).toString(),
      intervalMs: 60_000,
      timeoutMs: 5_000,
      expectedStatus: [200],
      failureThreshold: 3,
      recoveryThreshold: 2,
      alert: true,
    });
  }

  monitor.registerPlugin({
    name: 'application-observability',
    async setup(api) {
      const instrument = api.metrics.counter('application_domain_events_total');
      this.domainEvents = instrument.labels({ source: 'application' });
      api.hook('signal.admitted', (signal) => {
        if (signal.kind === 'event' && signal.payload?.name?.startsWith('domain.')) this.domainEvents?.inc();
      });
    },
  });
}
