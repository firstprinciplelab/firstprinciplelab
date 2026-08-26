'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { ColorsMetrics, formatPrometheus } from '../../index.js';

test('metrics preserve labels and emit valid Prometheus text', () => {
  const metrics = new ColorsMetrics({ prefix: 'rawnode_colors_test' });

  metrics.increment('requests_total', 2, { status: 200, method: 'GET' });
  metrics.gauge('queue_depth', 3, { queue: 'terminal frames' });
  metrics.observe('render_duration_ms', 4.5, { target: 'ansi' });
  metrics.observe('render_duration_ms', 1.5, { target: 'ansi' });
  metrics.recordApply(3, 12);
  metrics.recordDegrade(3, 1);
  metrics.recordLink(true);
  metrics.recordError(Object.assign(new Error('boom'), { code: 'TEST_FAILURE' }), 'unit');

  const snapshot = metrics.snapshot();
  assert.equal(snapshot.counters['requests_total{method=GET,status=200}'], 2);
  assert.equal(snapshot.gauges['queue_depth{queue=terminal%20frames}'], 3);
  assert.deepEqual(snapshot.histograms['render_duration_ms{target=ansi}'], {
    count: 2,
    sum: 6,
    min: 1.5,
    max: 4.5,
    avg: 3,
  });

  const output = metrics.toPrometheus();
  assert.match(output, /# TYPE rawnode_colors_test_requests_total counter/);
  assert.match(output, /rawnode_colors_test_requests_total\{method="GET",status="200"\} 2/);
  assert.match(output, /rawnode_colors_test_queue_depth\{queue="terminal frames"\} 3/);
  assert.match(output, /rawnode_colors_test_render_duration_ms_count\{target="ansi"\} 2/);
  assert.match(output, /rawnode_colors_test_render_duration_ms_avg\{target="ansi"\} 3/);
  assert.match(output, /rawnode_colors_test_degrade_total\{from="3",to="1"\} 1/);
  assert.match(output, /rawnode_colors_test_errors_total\{code="TEST_FAILURE"\} 1/);
  assert.match(output, /rawnode_colors_test_uptime_ms \d+/);
});

test('standalone formatter escapes Prometheus label values', () => {
  const output = formatPrometheus({
    counters: {
      'events_total{message=hello%22world%0Anext,path=C%3A%5Ctmp}': 1,
    },
    uptime_ms: 7,
  }, { prefix: 'rn' });

  assert.match(output, /rn_events_total\{message="hello\\"world\\nnext",path="C:\\\\tmp"\} 1/);
  assert.match(output, /rn_uptime_ms 7/);
});
