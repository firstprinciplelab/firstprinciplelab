'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { MetricsRegistry } from '../observability/MetricsRegistry.js';
import { TcpFlightRecorder } from '../observability/TcpFlightRecorder.js';
import { TcpDiagnostics } from '../observability/TcpDiagnostics.js';

test('MetricsRegistry bounds user-controlled label cardinality and exports cumulative histograms', () => {
  const metrics = new MetricsRegistry({ prefix: 'rn_', maxLabelsPerMetric: 3, maxLabelLength: 16 });
  for (const label of ['alpha', 'beta', 'gamma', 'delta', 'epsilon']) metrics.countBy('events', label);
  const labels = Object.keys(metrics.snapshot().by.rn_events);
  assert.ok(labels.length <= 3);
  assert.ok(labels.includes('__overflow__'));
  metrics.observe('latency_ms', 1, [1, 5, 10]);
  metrics.observe('latency_ms', 7, [1, 5, 10]);
  const text = metrics.toPrometheus();
  assert.match(text, /rn_latency_ms_bucket\{le="1"\} 1/);
  assert.match(text, /rn_latency_ms_bucket\{le="5"\} 1/);
  assert.match(text, /rn_latency_ms_bucket\{le="10"\} 2/);
  assert.match(text, /rn_latency_ms_bucket\{le="\+Inf"\} 2/);
});

test('flight recorder is a bounded chronological ring with payload-size protection', () => {
  const recorder = new TcpFlightRecorder({ limit: 2, maxMetaBytes: 128 });
  recorder.record('first', undefined);
  recorder.record('second', { ok: true });
  recorder.record('third', { text: 'x'.repeat(1024) });
  const records = recorder.snapshot();
  assert.deepEqual(records.map((item) => item.type), ['second', 'third']);
  assert.equal(records[1].meta.truncated, true);
});

test('diagnostics redact TLS material and credentials', () => {
  const target = {
    options: { password: 'secret', tls: { key: Buffer.from('private'), cert: 'certificate' }, nested: { token: 'abc' } },
    health: () => ({ ok: true }),
    pressure: () => ({ saturated: false }),
    connectionsSnapshot: () => [],
  };
  const snapshot = new TcpDiagnostics(target).snapshot();
  assert.equal(snapshot.config.password, '[REDACTED]');
  assert.equal(snapshot.config.tls.key, '[REDACTED]');
  assert.equal(snapshot.config.tls.cert, '[REDACTED]');
  assert.equal(snapshot.config.nested.token, '[REDACTED]');

  const explicit = new TcpDiagnostics(target, { config: { tls: target.options.tls, nested: target.options.nested } }).snapshot();
  assert.equal(explicit.config.tls.key, '[REDACTED]');
  assert.equal(explicit.config.tls.cert, '[REDACTED]');
  assert.equal(explicit.config.nested.token, '[REDACTED]');
});
