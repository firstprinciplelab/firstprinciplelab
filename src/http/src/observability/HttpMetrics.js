'use strict';

import { performance } from 'node:perf_hooks';

const DEFAULT_BUCKETS = Object.freeze([0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]);

function escapeLabel(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n');
}

function boundedIncrement(map, key, maxKeys) {
  const normalized = String(key || 'unknown');
  if (map.has(normalized)) {
    map.set(normalized, map.get(normalized) + 1);
    return normalized;
  }

  const limit = Math.max(1, Number(maxKeys) || 1);
  // Reserve one label slot for overflow so cardinality never becomes
  // maxKeys + 1 the first time the overflow bucket is needed.
  if (map.has('other') || map.size >= Math.max(0, limit - 1)) {
    map.set('other', (map.get('other') || 0) + 1);
    return 'other';
  }

  map.set(normalized, 1);
  return normalized;
}

export class HttpMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = String(options.prefix || 'rawnode_http').replace(/[^a-zA-Z0-9_:]/g, '_');
    this.maxRouteLabels = Math.max(16, Number(options.maxRouteLabels) || 1024);
    this.buckets = Array.isArray(options.buckets) && options.buckets.length
      ? options.buckets.map(Number).filter(Number.isFinite).sort((a, b) => a - b)
      : [...DEFAULT_BUCKETS];
    this.reset();
  }

  reset() {
    this.createdAt = Date.now();
    this.requestsTotal = 0;
    this.activeRequests = 0;
    this.activeConnections = 0;
    this.errorsTotal = 0;
    this.clientErrorsTotal = 0;
    this.serverErrorsTotal = 0;
    this.abortedTotal = 0;
    this.timeoutsTotal = 0;
    this.requestBytesTotal = 0;
    this.responseBytesTotal = 0;
    this.durationSumSeconds = 0;
    this.durationCount = 0;
    this.durationBuckets = new Array(this.buckets.length).fill(0);
    this.ttfbSumSeconds = 0;
    this.ttfbCount = 0;
    this.ttfbBuckets = new Array(this.buckets.length).fill(0);
    this.routeMatchSumSeconds = 0;
    this.routeMatchCount = 0;
    this.bodyParseSumSeconds = 0;
    this.bodyParseCount = 0;
    this.statusCounts = new Map();
    this.methodCounts = new Map();
    this.routeCounts = new Map();
    this.routeErrors = new Map();
    this.compressionInputBytes = 0;
    this.compressionOutputBytes = 0;
    return this;
  }

  begin(req) {
    if (!this.enabled) return null;
    this.requestsTotal++;
    this.activeRequests++;
    boundedIncrement(this.methodCounts, req?.method || 'UNKNOWN', 32);
    return {
      started: performance.now(),
      socketRead: Number(req?.socket?.bytesRead || 0),
      socketWritten: Number(req?.socket?.bytesWritten || 0),
    };
  }

  finish(token, req, res, options = {}) {
    if (!this.enabled || !token) return;
    this.activeRequests = Math.max(0, this.activeRequests - 1);
    const durationSeconds = Math.max(0, (performance.now() - token.started) / 1000);
    this.durationSumSeconds += durationSeconds;
    this.durationCount++;
    for (let i = 0; i < this.buckets.length; i++) {
      if (durationSeconds <= this.buckets[i]) this.durationBuckets[i]++;
    }

    const firstWrite = Number(res?._rawnodeFirstWriteAt);
    if (Number.isFinite(firstWrite) && firstWrite >= token.started) {
      const ttfbSeconds = Math.max(0, (firstWrite - token.started) / 1000);
      this.ttfbSumSeconds += ttfbSeconds;
      this.ttfbCount++;
      for (let i = 0; i < this.buckets.length; i++) {
        if (ttfbSeconds <= this.buckets[i]) this.ttfbBuckets[i]++;
      }
    }

    const status = Number(res?.statusCode || 0) || 0;
    boundedIncrement(this.statusCounts, status, 64);
    const route = options.routeName || options.routePattern || req?.routeName || req?.route?.path || 'unmatched';
    const routeKey = boundedIncrement(this.routeCounts, route, this.maxRouteLabels);
    if (status >= 400 && status < 500) this.clientErrorsTotal++;
    if (status >= 500 || options.error) {
      this.errorsTotal++;
      this.serverErrorsTotal++;
      boundedIncrement(this.routeErrors, routeKey, this.maxRouteLabels);
    }
    if (options.aborted) this.abortedTotal++;
    if (options.timeout) this.timeoutsTotal++;

    const readDelta = Number(req?.socket?.bytesRead || 0) - token.socketRead;
    const writeDelta = Number(req?.socket?.bytesWritten || 0) - token.socketWritten;
    const requestBytes = finiteNonNegative(options.requestBytes, readDelta);
    const responseBytes = finiteNonNegative(options.responseBytes, writeDelta);
    if (requestBytes > 0) this.requestBytesTotal += requestBytes;
    if (responseBytes > 0) this.responseBytesTotal += responseBytes;
  }

  connectionOpened() {
    if (this.enabled) this.activeConnections++;
  }

  connectionClosed() {
    if (this.enabled) this.activeConnections = Math.max(0, this.activeConnections - 1);
  }

  recordCompression(inputBytes, outputBytes) {
    if (!this.enabled) return;
    this.compressionInputBytes += Math.max(0, Number(inputBytes) || 0);
    this.compressionOutputBytes += Math.max(0, Number(outputBytes) || 0);
  }

  recordRouteMatch(durationMs) {
    if (!this.enabled) return;
    const seconds = Math.max(0, Number(durationMs) || 0) / 1000;
    this.routeMatchSumSeconds += seconds;
    this.routeMatchCount++;
  }

  recordBodyParse(durationMs) {
    if (!this.enabled) return;
    const seconds = Math.max(0, Number(durationMs) || 0) / 1000;
    this.bodyParseSumSeconds += seconds;
    this.bodyParseCount++;
  }

  snapshot() {
    return {
      enabled: this.enabled,
      uptimeMs: Date.now() - this.createdAt,
      requestsTotal: this.requestsTotal,
      activeRequests: this.activeRequests,
      activeConnections: this.activeConnections,
      errorsTotal: this.errorsTotal,
      clientErrorsTotal: this.clientErrorsTotal,
      serverErrorsTotal: this.serverErrorsTotal,
      abortedTotal: this.abortedTotal,
      timeoutsTotal: this.timeoutsTotal,
      requestBytesTotal: this.requestBytesTotal,
      responseBytesTotal: this.responseBytesTotal,
      durationSeconds: {
        count: this.durationCount,
        sum: this.durationSumSeconds,
        buckets: Object.fromEntries(this.buckets.map((bucket, index) => [bucket, this.durationBuckets[index]])),
      },
      ttfbSeconds: {
        count: this.ttfbCount,
        sum: this.ttfbSumSeconds,
        buckets: Object.fromEntries(this.buckets.map((bucket, index) => [bucket, this.ttfbBuckets[index]])),
      },
      routeMatchSeconds: { count: this.routeMatchCount, sum: this.routeMatchSumSeconds },
      bodyParseSeconds: { count: this.bodyParseCount, sum: this.bodyParseSumSeconds },
      statuses: Object.fromEntries(this.statusCounts),
      methods: Object.fromEntries(this.methodCounts),
      routes: Object.fromEntries(this.routeCounts),
      routeErrors: Object.fromEntries(this.routeErrors),
      compression: {
        inputBytes: this.compressionInputBytes,
        outputBytes: this.compressionOutputBytes,
        savedBytes: Math.max(0, this.compressionInputBytes - this.compressionOutputBytes),
      },
    };
  }

  prometheus() {
    const p = this.prefix;
    const lines = [
      `# TYPE ${p}_requests_total counter`,
      `${p}_requests_total ${this.requestsTotal}`,
      `# TYPE ${p}_active_requests gauge`,
      `${p}_active_requests ${this.activeRequests}`,
      `# TYPE ${p}_active_connections gauge`,
      `${p}_active_connections ${this.activeConnections}`,
      `# TYPE ${p}_errors_total counter`,
      `${p}_errors_total ${this.errorsTotal}`,
      `# TYPE ${p}_client_errors_total counter`,
      `${p}_client_errors_total ${this.clientErrorsTotal}`,
      `# TYPE ${p}_server_errors_total counter`,
      `${p}_server_errors_total ${this.serverErrorsTotal}`,
      `# TYPE ${p}_aborted_total counter`,
      `${p}_aborted_total ${this.abortedTotal}`,
      `# TYPE ${p}_timeouts_total counter`,
      `${p}_timeouts_total ${this.timeoutsTotal}`,
      `# TYPE ${p}_request_bytes_total counter`,
      `${p}_request_bytes_total ${this.requestBytesTotal}`,
      `# TYPE ${p}_response_bytes_total counter`,
      `${p}_response_bytes_total ${this.responseBytesTotal}`,
      `# TYPE ${p}_request_duration_seconds histogram`,
    ];
    for (let i = 0; i < this.buckets.length; i++) {
      lines.push(`${p}_request_duration_seconds_bucket{le="${this.buckets[i]}"} ${this.durationBuckets[i]}`);
    }
    lines.push(`${p}_request_duration_seconds_bucket{le="+Inf"} ${this.durationCount}`);
    lines.push(`${p}_request_duration_seconds_sum ${this.durationSumSeconds}`);
    lines.push(`${p}_request_duration_seconds_count ${this.durationCount}`);
    lines.push(`# TYPE ${p}_request_ttfb_seconds histogram`);
    for (let i = 0; i < this.buckets.length; i++) {
      lines.push(`${p}_request_ttfb_seconds_bucket{le="${this.buckets[i]}"} ${this.ttfbBuckets[i]}`);
    }
    lines.push(`${p}_request_ttfb_seconds_bucket{le="+Inf"} ${this.ttfbCount}`);
    lines.push(`${p}_request_ttfb_seconds_sum ${this.ttfbSumSeconds}`);
    lines.push(`${p}_request_ttfb_seconds_count ${this.ttfbCount}`);
    lines.push(`# TYPE ${p}_route_match_duration_seconds summary`);
    lines.push(`${p}_route_match_duration_seconds_sum ${this.routeMatchSumSeconds}`);
    lines.push(`${p}_route_match_duration_seconds_count ${this.routeMatchCount}`);
    lines.push(`# TYPE ${p}_body_parse_duration_seconds summary`);
    lines.push(`${p}_body_parse_duration_seconds_sum ${this.bodyParseSumSeconds}`);
    lines.push(`${p}_body_parse_duration_seconds_count ${this.bodyParseCount}`);

    for (const [status, count] of this.statusCounts) {
      lines.push(`${p}_responses_total{status="${escapeLabel(status)}"} ${count}`);
    }
    for (const [method, count] of this.methodCounts) {
      lines.push(`${p}_methods_total{method="${escapeLabel(method)}"} ${count}`);
    }
    for (const [route, count] of this.routeCounts) {
      lines.push(`${p}_routes_total{route="${escapeLabel(route)}"} ${count}`);
    }
    lines.push(`# TYPE ${p}_compression_input_bytes_total counter`);
    lines.push(`${p}_compression_input_bytes_total ${this.compressionInputBytes}`);
    lines.push(`# TYPE ${p}_compression_output_bytes_total counter`);
    lines.push(`${p}_compression_output_bytes_total ${this.compressionOutputBytes}`);
    return `${lines.join('\n')}\n`;
  }
}

function finiteNonNegative(preferred, fallback = 0) {
  const explicit = Number(preferred);
  if (Number.isFinite(explicit) && explicit >= 0) return explicit;
  const value = Number(fallback);
  return Number.isFinite(value) && value > 0 ? value : 0;
}
