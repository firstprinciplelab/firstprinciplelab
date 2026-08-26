'use strict';

import { performance } from 'node:perf_hooks';

const DEFAULT_BUCKETS = Object.freeze([0.1, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500, 1_000, 5_000]);

/**
 * Low-cardinality routing metrics.
 *
 * Registration is intentionally idempotent so development route reloads do not
 * inflate the registered-route gauge. Dispatch counters remain cumulative for
 * the lifetime of the manager unless reset() is called explicitly.
 */
export class RouteMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = normalizePrefix(options.prefix || 'rawnode_routes');
    this.maxRoutes = Math.max(16, Number(options.maxRoutes) || 2_048);
    this.buckets = Object.freeze(
      (options.buckets || DEFAULT_BUCKETS)
        .map(Number)
        .filter(Number.isFinite)
        .sort((a, b) => a - b),
    );
    this.global = counters();
    this.routes = new Map();
  }

  register(route) {
    if (!this.enabled) return this;
    const entry = this._entry(route);
    if (entry.registered !== 1) {
      entry.registered = 1;
      this.global.registered++;
    }
    return this;
  }

  begin(route) {
    if (!this.enabled) return performance.now();
    const entry = this._entry(route);
    entry.matches++;
    entry.active++;
    entry.highWater = Math.max(entry.highWater, entry.active);
    this.global.matches++;
    this.global.active++;
    this.global.highWater = Math.max(this.global.highWater, this.global.active);
    return performance.now();
  }

  end(route, started, outcome = 'completed') {
    const duration = Math.max(0, performance.now() - started);
    if (!this.enabled) return duration;

    const entry = this._entry(route);
    entry.active = Math.max(0, entry.active - 1);
    this.global.active = Math.max(0, this.global.active - 1);

    if (outcome in entry) entry[outcome]++;
    else entry.failed++;

    if (outcome in this.global) this.global[outcome]++;
    else this.global.failed++;

    observe(entry, duration, this.buckets);
    observe(this.global, duration, this.buckets);
    return duration;
  }

  miss(protocol) {
    if (!this.enabled) return;
    this.global.misses++;
    const entry = this._entry({
      protocol,
      name: `${protocol}.unmatched`,
      signature: () => `${protocol}:unmatched`,
    });
    entry.misses++;
  }

  middleware(route) {
    if (!this.enabled) return;
    this.global.middleware++;
    this._entry(route).middleware++;
  }

  resolved(route) {
    if (!this.enabled) return;
    this.global.resolved++;
    this._entry(route).resolved++;
  }

  ack(route, outcome = 'acknowledged') {
    if (!this.enabled) return;
    this.global.acks++;
    const entry = this._entry(route);
    entry.acks++;
    if (outcome === 'timeout') {
      this.global.ackTimeouts++;
      entry.ackTimeouts++;
    }
  }

  duplicate() {
    if (this.enabled) this.global.duplicates++;
  }

  reserved() {
    if (this.enabled) this.global.reservedRejected++;
  }

  synchronize(routes = []) {
    if (!this.enabled) return this;

    // Preserve cumulative dispatch counters while making the registered-route
    // gauge reflect the current compiled graph after development reloads.
    for (const entry of this.routes.values()) entry.registered = 0;
    this.global.registered = 0;

    for (const route of routes) this.register(route);
    return this;
  }

  active() {
    return Number(this.global.active) || 0;
  }

  reset(options = {}) {
    const preserveRegistered = options.preserveRegistered !== false;
    const registered = preserveRegistered ? this.global.registered : 0;
    const routeNames = preserveRegistered
      ? Array.from(this.routes.entries())
        .filter(([, entry]) => entry.registered === 1)
        .map(([name]) => name)
      : [];

    this.global = counters();
    this.global.registered = registered;
    this.routes.clear();

    for (const name of routeNames) {
      const entry = counters();
      entry.registered = 1;
      this.routes.set(name, entry);
    }
    return this;
  }

  snapshot() {
    return {
      enabled: this.enabled,
      prefix: this.prefix,
      global: clone(this.global),
      routes: Array.from(this.routes.entries(), ([name, value]) => ({
        name,
        ...clone(value),
      })),
    };
  }

  toPrometheus() {
    if (!this.enabled) return '';

    const lines = [];
    const emit = (metric, value, labels = '') => {
      lines.push(`${this.prefix}_${metric}${labels} ${Number(value) || 0}`);
    };

    for (const [key, value] of Object.entries(this.global)) {
      if (typeof value === 'number') emit(key, value);
    }

    for (const [name, entry] of this.routes) {
      const labels = `{route="${escapeLabel(name)}"}`;
      for (const key of [
        'registered',
        'matches',
        'misses',
        'completed',
        'failed',
        'aborted',
        'timedOut',
        'active',
        'highWater',
        'acks',
        'ackTimeouts',
      ]) {
        emit(`route_${key}`, entry[key], labels);
      }
    }

    return `${lines.join('\n')}\n`;
  }

  _entry(route) {
    const name = boundedName(
      route?.name
      || route?.qualifiedName
      || route?.signature?.()
      || `${route?.protocol || 'unknown'}.unnamed`,
    );

    let entry = this.routes.get(name);
    if (!entry) {
      if (this.routes.size >= this.maxRoutes) return this.global;
      entry = counters();
      this.routes.set(name, entry);
    }
    return entry;
  }
}

function counters() {
  return {
    registered: 0,
    matches: 0,
    misses: 0,
    middleware: 0,
    resolved: 0,
    completed: 0,
    failed: 0,
    aborted: 0,
    timedOut: 0,
    active: 0,
    highWater: 0,
    duplicates: 0,
    reservedRejected: 0,
    acks: 0,
    ackTimeouts: 0,
    count: 0,
    sumMs: 0,
    maxMs: 0,
    buckets: Object.create(null),
  };
}

function observe(target, duration, buckets) {
  target.count++;
  target.sumMs += duration;
  target.maxMs = Math.max(target.maxMs, duration);
  for (const bucket of buckets) {
    if (duration <= bucket) target.buckets[bucket] = (target.buckets[bucket] || 0) + 1;
  }
}

function clone(value) {
  return {
    ...value,
    buckets: { ...value.buckets },
    averageMs: value.count ? value.sumMs / value.count : 0,
  };
}

function normalizePrefix(value) {
  const normalized = String(value).replace(/[^a-zA-Z0-9_:]/g, '_');
  return /^[a-zA-Z_:]/.test(normalized) ? normalized : `rawnode_${normalized}`;
}

function boundedName(value) {
  const text = String(value);
  return text.length > 256 ? text.slice(0, 256) : text;
}

function escapeLabel(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n');
}

export default RouteMetrics;


