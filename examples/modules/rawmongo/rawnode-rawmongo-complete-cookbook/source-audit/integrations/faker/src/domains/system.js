'use strict';

import { syntheticId } from './helpers.js';

export function createSystemDomain(faker) {
  const api = {
    traceId() { return faker.random.hexadecimal(32); },
    spanId() { return faker.random.hexadecimal(16); },
    log(options = {}) {
      const level = options.level || faker.random.weighted([
        { value: 'debug', weight: 15 }, { value: 'info', weight: 60 },
        { value: 'warn', weight: 20 }, { value: 'error', weight: 5 },
      ]);
      return {
        timestamp: options.timestamp || faker.now().toISOString(),
        level,
        message: options.message || faker.lorem.sentence(faker.random.int(5, 14)),
        service: options.service || faker.random.choice(['api', 'worker', 'realtime', 'scheduler']),
        traceId: options.traceId || api.traceId(),
        context: options.context || { requestId: syntheticId('req_test', faker.uuid()), tenant: faker.tenant },
        synthetic: true,
      };
    },
    metric(options = {}) {
      return {
        name: options.name || faker.random.choice(['http_request_duration_ms', 'queue_depth', 'cache_hit_ratio', 'active_connections']),
        value: options.value ?? faker.random.float(0, 10_000, 4),
        type: options.type || faker.random.choice(['counter', 'gauge', 'histogram']),
        labels: options.labels || { service: faker.random.choice(['api', 'worker', 'ws']), environment: 'test' },
        timestamp: options.timestamp || faker.now().getTime(),
        synthetic: true,
      };
    },
    trace(options = {}) {
      const traceId = options.traceId || api.traceId();
      const count = options.spanCount ?? faker.random.int(2, 8);
      const startedAt = options.startedAt || faker.now().getTime() - faker.random.int(100, 5_000);
      return {
        traceId,
        spans: Array.from({ length: count }, (_, index) => ({
          traceId,
          spanId: api.spanId(),
          parentSpanId: index === 0 ? null : undefined,
          name: faker.random.choice(['http.request', 'db.query', 'cache.get', 'event.dispatch']),
          startTime: startedAt + index * 5,
          durationMs: faker.random.float(0.1, 250, 3),
          status: faker.random.boolean(0.97) ? 'ok' : 'error',
        })),
        synthetic: true,
      };
    },
  };
  return Object.freeze(api);
}

export default createSystemDomain;
