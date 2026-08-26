import { RawMongoDoctorCommand, RawMongoMetrics } from '#rawmongo/observability';
import { RawMongoFlightRecorder, RawMongoTracer } from '#rawmongo/enterprise';

export class OperationsDiagnostics {
  constructor(client, options = {}) {
    this.client = client;
    this.metrics = options.metrics || new RawMongoMetrics({ enabled: true, prefix: 'rawmongo_operations', maxSeries: 1000 });
    this.tracer = options.tracer || new RawMongoTracer({ enabled: true, maxFinished: 256 });
    this.flight = options.flight || new RawMongoFlightRecorder({ enabled: true, maxItems: 512, maxBytes: 4 * 1024 * 1024 });
  }

  async run(label, callback) {
    return this.tracer.withSpan(label, async (span) => {
      const started = performance.now();
      try {
        const result = await callback(span);
        this.metrics.increment('operations_total', 1, { operation: label, outcome: 'ok' });
        return result;
      } catch (error) {
        this.metrics.increment('operations_total', 1, { operation: label, outcome: 'error' });
        this.flight.record('operation.error', { operation: label, error: { code: error.code, message: error.message } });
        throw error;
      } finally {
        this.metrics.observe('operation_duration_ms', performance.now() - started, { operation: label });
      }
    });
  }

  async doctor() { return new RawMongoDoctorCommand(this.client).handle({ quiet: true }, { log() {} }); }
  snapshot() {
    return {
      metrics: this.metrics.snapshot(),
      prometheus: this.metrics.prometheus(),
      traces: this.tracer.snapshot(),
      flight: this.flight.snapshot({ includeEntries: true }),
    };
  }
}

export default OperationsDiagnostics;
