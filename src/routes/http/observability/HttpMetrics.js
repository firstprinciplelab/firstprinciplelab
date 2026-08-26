'use strict';

const DEFAULT_BUCKETS = Object.freeze([1, 2.5, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000]);

function routeLabel(req) {
  return req?.route?.name || req?.routeName || req?.matchedRoute?.path || req?.path?.() || req?.url || 'unknown';
}

function methodLabel(req) {
  return String(req?.method || req?.raw?.method || 'GET').toUpperCase();
}

function statusLabel(meta, res, raw = null) {
  const fromMeta = normalizeStatusCode(meta?.statusCode);
  if (fromMeta !== null) return String(fromMeta);

  // Prefer the captured raw ServerResponse. The RawNode Response wrapper is
  // pooled and may already have `res.raw = null` by the time finish listeners run.
  const fromRaw = normalizeStatusCode(raw?.statusCode);
  if (fromRaw !== null) return String(fromRaw);

  const fromWrappedRaw = normalizeStatusCode(res?.raw?.statusCode);
  if (fromWrappedRaw !== null) return String(fromWrappedRaw);

  // Response.statusCode is a getter. After pooling, it can throw because
  // `this.raw` has intentionally been nulled during release. Keep metrics safe.
  try {
    const fromGetter = normalizeStatusCode(res?.statusCode);
    if (fromGetter !== null) return String(fromGetter);
  } catch {
    // The wrapper was probably already released back to the response pool.
  }

  return '0';
}

function normalizeStatusCode(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 100 && n <= 999 ? Math.trunc(n) : null;
}

function labelsToKey(labels) {
  return Object.keys(labels).sort().map((k) => `${k}=${labels[k]}`).join('|');
}

function escapeLabel(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function renderLabels(labels) {
  const keys = Object.keys(labels || {});
  if (!keys.length) return '';
  return `{${keys.sort().map((k) => `${k}="${escapeLabel(labels[k])}"`).join(',')}}`;
}

export class HttpMetrics {
  constructor(options = {}) {
    this.prefix = options.prefix || 'rawnode_http';
    this.buckets = Array.isArray(options.buckets) && options.buckets.length ? options.buckets.slice().sort((a, b) => a - b) : DEFAULT_BUCKETS;
    this._counters = new Map();
    this._gauges = new Map();
    this._histograms = new Map();
    this._lastErrors = [];
    this._maxErrors = options.maxErrors || 25;
    this._maxRouteLabels = options.maxRouteLabels || 2000;
    this._knownRoutes = new Set();
    this.createdAt = Date.now();
  }

  inc(name, labels = {}, value = 1) {
    const metric = this._metric(this._counters, name, labels, 0);
    metric.value += value;
    return metric.value;
  }

  gauge(name, labels = {}, value = 0) {
    const metric = this._metric(this._gauges, name, labels, 0);
    metric.value = value;
    return metric.value;
  }

  addGauge(name, labels = {}, delta = 1) {
    const metric = this._metric(this._gauges, name, labels, 0);
    metric.value += delta;
    return metric.value;
  }

  observe(name, labels = {}, value = 0) {
    const key = `${name}|${labelsToKey(labels)}`;
    let metric = this._histograms.get(key);
    if (!metric) {
      metric = { name, labels, buckets: new Map(this.buckets.map((b) => [b, 0])), count: 0, sum: 0 };
      this._histograms.set(key, metric);
    }

    const n = Number(value) || 0;
    metric.count++;
    metric.sum += n;
    for (const b of this.buckets) if (n <= b) metric.buckets.set(b, metric.buckets.get(b) + 1);
    return metric;
  }

  middleware(options = {}) {
    const includePath = options.includePath === true;

    return (req, res, next) => {
      const raw = res?.raw || res;
      const startNs = process.hrtime.bigint();
      let settled = false;

      this.addGauge('active_requests', {}, 1);
      this.inc('requests_started_total', { method: methodLabel(req) });

      const finish = (closed = false) => {
        if (settled) return;
        settled = true;
        raw?.removeListener?.('finish', onFinish);
        raw?.removeListener?.('close', onClose);

        this.addGauge('active_requests', {}, -1);

        const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        const labels = {
          method: methodLabel(req),
          status: statusLabel(null, res, raw),
          route: this._routeLabel(req, includePath),
        };

        if (closed) {
          this.inc('responses_closed_total', labels);
          return;
        }

        this.inc('requests_total', labels);
        this.observe('request_duration_ms', labels, durationMs);
      };

      const onFinish = () => finish(false);
      const onClose = () => finish(true);

      // Run metrics before RawNode's response/request pool release listener.
      // This keeps route/status/request data available and avoids touching released wrappers.
      if (typeof raw?.prependOnceListener === 'function') {
        raw.prependOnceListener('finish', onFinish);
        raw.prependOnceListener('close', onClose);
      } else {
        raw?.once?.('finish', onFinish);
        raw?.once?.('close', onClose);
      }

      return next();
    };
  }

  bindEvents(events) {
    if (!events || typeof events.on !== 'function') return this;

    events.on('http:request:received', (req) => {
      this.addGauge('active_requests', {}, 1);
      this.inc('requests_started_total', { method: methodLabel(req) });
    });

    const finish = (req, res, meta = {}) => {
      this.addGauge('active_requests', {}, -1);
      const labels = { method: methodLabel(req), status: statusLabel(meta, res), route: this._routeLabel(req) };
      this.inc('requests_total', labels);
      this.observe('request_duration_ms', labels, meta.durationMs || 0);
    };

    events.on('http:response:finished', finish);
    events.on('http:response:closed', (req, res, meta = {}) => {
      this.addGauge('active_requests', {}, -1);
      this.inc('responses_closed_total', { method: methodLabel(req), status: statusLabel(meta, res), route: this._routeLabel(req) });
    });

    events.on('http:request:error', (err, req) => {
      this.inc('errors_total', { method: methodLabel(req), route: this._routeLabel(req), code: err?.code || err?.name || 'Error' });
      this._rememberError(err, req);
    });

    events.on('http:route:not_found', (req) => {
      this.inc('route_not_found_total', { method: methodLabel(req) });
    });

    events.on('http:ultra:raw:finished', (_rawReq, rawRes, meta = {}) => {
      this.inc('ultra_requests_total', { status: String(meta.statusCode || rawRes?.statusCode || 0), mode: 'raw' });
      this.observe('ultra_request_duration_ms', { mode: 'raw' }, meta.durationMs || 0);
    });

    return this;
  }

  snapshot() {
    return {
      uptimeMs: Date.now() - this.createdAt,
      counters: [...this._counters.values()].map(cloneMetric),
      gauges: [...this._gauges.values()].map(cloneMetric),
      histograms: [...this._histograms.values()].map((h) => ({
        name: h.name,
        labels: { ...h.labels },
        count: h.count,
        sum: h.sum,
        buckets: Object.fromEntries(h.buckets),
      })),
      lastErrors: this._lastErrors.slice(),
    };
  }

  prometheus() {
    const lines = [];
    const emitName = (name) => `${this.prefix}_${name}`.replace(/[^a-zA-Z0-9_:]/g, '_');

    for (const metric of this._counters.values()) lines.push(`${emitName(metric.name)}${renderLabels(metric.labels)} ${metric.value}`);
    for (const metric of this._gauges.values()) lines.push(`${emitName(metric.name)}${renderLabels(metric.labels)} ${metric.value}`);

    for (const h of this._histograms.values()) {
      for (const [bucket, count] of h.buckets) lines.push(`${emitName(h.name)}_bucket${renderLabels({ ...h.labels, le: bucket })} ${count}`);
      lines.push(`${emitName(h.name)}_bucket${renderLabels({ ...h.labels, le: '+Inf' })} ${h.count}`);
      lines.push(`${emitName(h.name)}_sum${renderLabels(h.labels)} ${h.sum}`);
      lines.push(`${emitName(h.name)}_count${renderLabels(h.labels)} ${h.count}`);
    }

    return lines.join('\n') + '\n';
  }

  _routeLabel(req, includePath = false) {
    let label = req?.route?.name || req?.routeName || req?.route?.path || req?.matchedRoute?.path || 'unknown';
    if (label === 'unknown' && includePath) label = req?.path?.() || req?.url || 'unknown';

    if (label !== 'unknown') {
      if (this._knownRoutes.size < this._maxRouteLabels || this._knownRoutes.has(label)) {
        this._knownRoutes.add(label);
      } else {
        label = 'other';
      }
    }

    return label;
  }

  _metric(map, name, labels, initial) {
    const key = `${name}|${labelsToKey(labels)}`;
    let metric = map.get(key);
    if (!metric) {
      metric = { name, labels: { ...labels }, value: initial };
      map.set(key, metric);
    }
    return metric;
  }

  _rememberError(err, req) {
    this._lastErrors.push({
      at: new Date().toISOString(),
      name: err?.name || 'Error',
      code: err?.code || null,
      message: err?.message || String(err || ''),
      method: methodLabel(req),
      route: this._routeLabel(req),
    });
    while (this._lastErrors.length > this._maxErrors) this._lastErrors.shift();
  }
}

function cloneMetric(metric) {
  return { name: metric.name, labels: { ...metric.labels }, value: metric.value };
}

export default HttpMetrics;


