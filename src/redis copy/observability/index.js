'use strict';
// src/redis/observability/index.js
import { AsyncLocalStorage } from 'node:async_hooks';
import { RedisMetrics } from './RedisMetrics.js';
import { FlightRecorder } from './FlightRecorder.js';
import { formatPrometheus } from './prometheus.js';

export class RedisObservability {
  constructor(options = {}) {
    this.context = options.context instanceof AsyncLocalStorage ? options.context : new AsyncLocalStorage();
    this.metrics = options.metrics instanceof RedisMetrics ? options.metrics : new RedisMetrics(options);
    this.flight = options.flight instanceof FlightRecorder ? options.flight : new FlightRecorder(options);
  }

  run(context, fn) { return this.context.run(context || {}, fn); }
  current() { return this.context.getStore() || null; }
  record(type, payload) { this.flight.record(type, { context: this.current(), ...payload }); }
  snapshot() { return { metrics: this.metrics.snapshot(), flight: this.flight.snapshot(), context: this.current() }; }
  prometheus() { return formatPrometheus(this.metrics.snapshot()); }
}

export { RedisMetrics } from './RedisMetrics.js';
export { FlightRecorder } from './FlightRecorder.js';

export { formatPrometheus } from './prometheus.js';
export { RedisHealth } from './RedisHealth.js';
export { RedisContext, redisContext } from './RedisContext.js';
