'use strict';

import { RawMongoConfigurationError } from '../errors.js';

const DEFAULT_BUCKETS = Object.freeze([0.25, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 5000, 30_000]);

function metricName(value) { return String(value || 'unknown').replace(/[^a-zA-Z0-9_:]/g, '_'); }
function labelValue(value) { return String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n'); }
function labelsText(labels = {}) {
  const entries = Object.entries(labels).filter(([, value]) => value !== undefined && value !== null);
  return entries.length ? `{${entries.map(([key, value]) => `${metricName(key)}="${labelValue(value)}"`).join(',')}}` : '';
}
function keyWithLabels(kind, name, labels = {}) {
  return `${kind}\u0000${name}\u0000${Object.entries(labels).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('&')}`;
}
function commandMetric() {
  return { count: 0, failed: 0, totalMs: 0, minMs: Infinity, maxMs: 0, buckets: new Array(DEFAULT_BUCKETS.length + 1).fill(0), lastError: null };
}
function histogram(buckets = DEFAULT_BUCKETS) {
  return { buckets: Array.from(buckets), counts: new Array(buckets.length + 1).fill(0), count: 0, sum: 0, min: Infinity, max: 0 };
}
function observeHistogram(record, value) {
  const number = Math.max(0, Number(value) || 0);
  record.count++; record.sum += number; record.min = Math.min(record.min, number); record.max = Math.max(record.max, number);
  let index = record.buckets.length;
  for (let i = 0; i < record.buckets.length; i++) if (number <= record.buckets[i]) { index = i; break; }
  record.counts[index]++;
}
function boundedInteger(value, fallback, minimum = 0) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum ? number : fallback;
}

/**
 * Low-cardinality metrics registry specialized for RawMongo. Every series is
 * admitted through one bounded cardinality policy so arbitrary labels can never
 * grow process memory without limit.
 */
export class RawMongoMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = options.prefix || 'rawmongo';
    this.createdAt = Date.now();
    this.maxInstruments = boundedInteger(options.maxInstruments, 1_000, 1);
    this.maxSeries = boundedInteger(options.maxSeries, 20_000, 1);
    this.maxSeriesPerInstrument = boundedInteger(options.maxSeriesPerInstrument, 2_000, 1);
    this.maxLabels = boundedInteger(options.maxLabels, 16, 0);
    this.maxLabelValueBytes = boundedInteger(options.maxLabelValueBytes, 256, 1);
    this.cardinalityPolicy = ['drop', 'error', 'coalesce'].includes(String(options.cardinalityPolicy))
      ? String(options.cardinalityPolicy)
      : 'drop';
    this.labelAllowlist = options.labelAllowlist ? new Set(options.labelAllowlist.map(String)) : null;
    this.commands = new Map();
    this.counters = new Map();
    this.gauges = new Map();
    this.histograms = new Map();
    this._instruments = new Set();
    this._series = new Set();
    this._seriesPerInstrument = new Map();
    this.stats = {
      admittedSeries: 0,
      rejectedSeries: 0,
      coalescedSeries: 0,
      rejectedInstruments: 0,
      truncatedLabels: 0,
      droppedLabels: 0,
    };
    this.pool = {
      checkedOut: 0, checkedIn: 0, created: 0, closed: 0, waitQueueTimeouts: 0,
      checkoutFailures: 0, totalCheckoutMs: 0, checkoutCount: 0, maxCheckoutMs: 0,
      available: 0, inUse: 0, connecting: 0, waiting: 0,
    };
  }

  _normalizeLabels(labels = {}) {
    const output = Object.create(null);
    let count = 0;
    for (const [rawKey, rawValue] of Object.entries(labels || {})) {
      if (rawValue === undefined || rawValue === null) continue;
      const key = metricName(rawKey);
      if (this.labelAllowlist && !this.labelAllowlist.has(key)) { this.stats.droppedLabels++; continue; }
      if (count >= this.maxLabels) { this.stats.droppedLabels++; continue; }
      let value = String(rawValue);
      if (Buffer.byteLength(value) > this.maxLabelValueBytes) {
        value = Buffer.from(value).subarray(0, this.maxLabelValueBytes).toString('utf8');
        this.stats.truncatedLabels++;
      }
      output[key] = value;
      count++;
    }
    return output;
  }

  _admit(kind, rawName, rawLabels = {}) {
    if (!this.enabled) return null;
    const name = metricName(rawName);
    const instrumentKey = `${kind}:${name}`;
    if (!this._instruments.has(instrumentKey)) {
      if (this._instruments.size >= this.maxInstruments) return this._onCardinalityFailure('instrument', kind, name, rawLabels);
      this._instruments.add(instrumentKey);
    }
    let labels = this._normalizeLabels(rawLabels);
    let seriesKey = keyWithLabels(kind, name, labels);
    const currentForInstrument = this._seriesPerInstrument.get(instrumentKey) || 0;
    const isNewSeries = !this._series.has(seriesKey);

    if (isNewSeries && this.cardinalityPolicy === 'coalesce') {
      // Reserve the final available slot for a stable overflow series. Without
      // this pre-admission reservation, creating the overflow series after the
      // limit is reached would itself exceed the configured cardinality bound.
      const mustCoalesce = this._series.size >= Math.max(0, this.maxSeries - 1)
        || currentForInstrument >= Math.max(0, this.maxSeriesPerInstrument - 1);
      if (mustCoalesce) {
        labels = Object.freeze({ overflow: 'true' });
        seriesKey = keyWithLabels(kind, name, labels);
        this.stats.coalescedSeries++;
      }
    }

    if (!this._series.has(seriesKey)
      && (this._series.size >= this.maxSeries || currentForInstrument >= this.maxSeriesPerInstrument)) {
      return this._onCardinalityFailure('series', kind, name, labels);
    }
    if (!this._series.has(seriesKey)) {
      this._series.add(seriesKey);
      this._seriesPerInstrument.set(instrumentKey, currentForInstrument + 1);
      this.stats.admittedSeries++;
    }
    return { name, labels, key: seriesKey };
  }

  _onCardinalityFailure(type, kind, name, labels) {
    if (type === 'instrument') this.stats.rejectedInstruments++;
    else this.stats.rejectedSeries++;
    if (this.cardinalityPolicy === 'error') {
      throw new RawMongoConfigurationError(`RawMongo metrics ${type} cardinality limit exceeded for [${name}].`, {
        code: 'RAWMONGO_METRICS_CARDINALITY_LIMIT',
        details: { type, kind, name, labels, maxInstruments: this.maxInstruments, maxSeries: this.maxSeries, maxSeriesPerInstrument: this.maxSeriesPerInstrument },
      });
    }
    return null;
  }

  recordCommand(name, durationMs, error = null) {
    if (!this.enabled) return;
    const key = metricName(name || 'unknown');
    if (!this.commands.has(key) && this.commands.size >= this.maxInstruments) {
      this.stats.rejectedInstruments++;
      return;
    }
    const record = this.commands.get(key) || commandMetric();
    const ms = Math.max(0, Number(durationMs) || 0);
    record.count++; record.totalMs += ms; record.minMs = Math.min(record.minMs, ms); record.maxMs = Math.max(record.maxMs, ms);
    if (error) { record.failed++; record.lastError = error?.code || error?.message || String(error); }
    let index = DEFAULT_BUCKETS.length;
    for (let i = 0; i < DEFAULT_BUCKETS.length; i++) if (ms <= DEFAULT_BUCKETS[i]) { index = i; break; }
    record.buckets[index]++;
    this.commands.set(key, record);
    this.increment('commands_total', 1, { command: key, status: error ? 'error' : 'ok' });
    this.observe('command_duration_ms', ms, { command: key });
    if (error?.delivery === 'outcomeUnknown') this.increment('ambiguous_writes_total', 1, { command: key });
  }

  recordRetry(payload = {}, error = null, info = null) {
    if (!this.enabled) return;
    if (typeof payload === 'string') payload = { commandName: payload, error, ...(info || {}) };
    const command = payload.commandName || payload.command || 'unknown';
    this.increment('command_retries_total', 1, {
      command,
      reason: payload.reason || payload.error?.code || payload.error?.codeName || 'retryable',
    });
    if (payload.delayMS != null) this.observe('command_retry_delay_ms', payload.delayMS, { command });
  }

  recordPoolSnapshot(server = 'unknown', snapshot = {}) {
    if (!this.enabled) return;
    const labels = { server: server || 'unknown' };
    for (const [name, value] of Object.entries({
      available: snapshot.available ?? snapshot.idle,
      in_use: snapshot.inUse ?? snapshot.checkedOut,
      connecting: snapshot.connecting,
      waiting: snapshot.waiting ?? snapshot.waitQueueSize ?? snapshot.pending,
      total: snapshot.total ?? snapshot.size,
      generation: snapshot.generation,
    })) if (value != null) this.gauge(`pool_${name}`, value, labels);
    this.pool.available = Number(snapshot.available ?? snapshot.idle ?? this.pool.available) || 0;
    this.pool.inUse = Number(snapshot.inUse ?? snapshot.checkedOut ?? this.pool.inUse) || 0;
    this.pool.connecting = Number(snapshot.connecting ?? this.pool.connecting) || 0;
    this.pool.waiting = Number(snapshot.waiting ?? snapshot.waitQueueSize ?? snapshot.pending ?? this.pool.waiting) || 0;
  }

  recordPool(event, value = 1) {
    if (!this.enabled) return;
    if (event === 'checkoutMs') {
      const ms = Math.max(0, Number(value) || 0);
      this.pool.checkoutCount++; this.pool.totalCheckoutMs += ms; this.pool.maxCheckoutMs = Math.max(this.pool.maxCheckoutMs, ms);
      this.observe('pool_checkout_duration_ms', ms);
      return;
    }
    if (Object.prototype.hasOwnProperty.call(this.pool, event)) this.pool[event] += Number(value) || 0;
  }

  increment(name, value = 1, labels = {}) {
    const admission = this._admit('counter', name, labels);
    if (!admission) return false;
    const current = this.counters.get(admission.key) || { name: admission.name, labels: { ...admission.labels }, value: 0 };
    current.value += Number(value) || 0;
    this.counters.set(admission.key, current);
    return true;
  }
  gauge(name, value, labels = {}) {
    const admission = this._admit('gauge', name, labels);
    if (!admission) return false;
    this.gauges.set(admission.key, { name: admission.name, labels: { ...admission.labels }, value: Number(value) || 0 });
    return true;
  }
  observe(name, value, labels = {}, buckets = DEFAULT_BUCKETS) {
    const admission = this._admit('histogram', name, labels);
    if (!admission) return false;
    const current = this.histograms.get(admission.key) || { name: admission.name, labels: { ...admission.labels }, value: histogram(buckets) };
    observeHistogram(current.value, value);
    this.histograms.set(admission.key, current);
    return true;
  }

  recordEvent(event, payload = {}) {
    if (!this.enabled) return;
    const server = payload.server || payload.address || 'unknown';
    switch (event) {
      case 'serverSelectionSucceeded': this.observe('server_selection_duration_ms', payload.durationMS || payload.durationMs || 0); break;
      case 'serverSelectionFailed': this.increment('server_selection_failures_total'); break;
      case 'serverHeartbeatSucceeded': this.observe('heartbeat_duration_ms', payload.durationMS || 0, { server }); break;
      case 'serverHeartbeatFailed': this.increment('heartbeat_failures_total', 1, { server }); break;
      case 'connectionCreated': this.increment('connections_created_total', 1, { server }); break;
      case 'connectionClosed': this.increment('connections_closed_total', 1, { server, reason: payload.reason || 'unknown' }); break;
      case 'connectionCheckoutQueued': this.gauge('pool_waiting', payload.waiting ?? payload.waitQueueSize ?? payload.pending ?? 1, { server }); break;
      case 'connectionPoolCleared': this.increment('pool_cleared_total', 1, { server }); break;
      case 'commandRetry': this.recordRetry(payload); break;
      case 'postCommitFailed': this.increment('post_commit_failures_total', 1, { command: payload.commandName || 'unknown', kind: payload.kind || 'unknown' }); break;
      case 'cursorOpened':
      case 'cursorCreated': this.increment('cursors_opened_total'); break;
      case 'cursorGetMore': this.increment('cursor_getmore_total'); break;
      case 'cursorClosed': this.increment('cursors_closed_total'); break;
      case 'sessionStarted': this.increment('sessions_started_total'); break;
      case 'sessionEnded': this.increment('sessions_ended_total'); break;
      case 'transactionStarted': this.increment('transactions_started_total'); break;
      case 'transactionCommitted': this.increment('transactions_committed_total'); break;
      case 'transactionAborted': this.increment('transactions_aborted_total'); break;
      case 'transactionCommitFailed': this.increment('transaction_commit_failures_total'); break;
      case 'changeStreamResumed':
      case 'changeStreamResume': this.increment('change_stream_resumes_total'); break;
      case 'changeStreamResumeFailed': this.increment('change_stream_resume_failures_total'); break;
      case 'gridfsUploadCompleted': this.increment('gridfs_uploads_total'); this.increment('gridfs_uploaded_bytes_total', payload.bytes || 0); break;
      case 'gridfsDownloadCompleted': this.increment('gridfs_downloads_total'); this.increment('gridfs_downloaded_bytes_total', payload.bytes || 0); break;
      case 'migrationCompleted': this.increment('migrations_completed_total'); break;
      case 'migrationFailed': this.increment('migrations_failed_total'); break;
      default: break;
    }
  }

  snapshot() {
    const commands = {};
    for (const [name, record] of this.commands) commands[name] = {
      count: record.count, failed: record.failed, avgMs: record.count ? record.totalMs / record.count : 0,
      minMs: record.minMs === Infinity ? 0 : record.minMs, maxMs: record.maxMs, lastError: record.lastError,
    };
    return Object.freeze({
      uptimeMs: Date.now() - this.createdAt,
      commands: Object.freeze(commands),
      pool: Object.freeze({ ...this.pool, avgCheckoutMs: this.pool.checkoutCount ? this.pool.totalCheckoutMs / this.pool.checkoutCount : 0 }),
      cardinality: Object.freeze({
        maxInstruments: this.maxInstruments,
        maxSeries: this.maxSeries,
        maxSeriesPerInstrument: this.maxSeriesPerInstrument,
        instruments: this._instruments.size,
        series: this._series.size,
        policy: this.cardinalityPolicy,
        ...this.stats,
      }),
      counters: Object.freeze(Array.from(this.counters.values(), (value) => Object.freeze({ ...value, labels: Object.freeze({ ...value.labels }) }))),
      gauges: Object.freeze(Array.from(this.gauges.values(), (value) => Object.freeze({ ...value, labels: Object.freeze({ ...value.labels }) }))),
      histograms: Object.freeze(Array.from(this.histograms.values(), (entry) => Object.freeze({
        name: entry.name, labels: Object.freeze({ ...entry.labels }), count: entry.value.count, sum: entry.value.sum,
        min: entry.value.min === Infinity ? 0 : entry.value.min, max: entry.value.max,
      }))),
    });
  }

  prometheus() {
    const prefix = metricName(this.prefix);
    const lines = [`# TYPE ${prefix}_commands_total counter`];
    for (const counter of this.counters.values()) lines.push(`${prefix}_${metricName(counter.name)}${labelsText(counter.labels)} ${counter.value}`);
    for (const gauge of this.gauges.values()) lines.push(`${prefix}_${metricName(gauge.name)}${labelsText(gauge.labels)} ${gauge.value}`);
    for (const entry of this.histograms.values()) {
      const base = `${prefix}_${metricName(entry.name)}`;
      let cumulative = 0;
      for (let i = 0; i < entry.value.buckets.length; i++) {
        cumulative += entry.value.counts[i];
        lines.push(`${base}_bucket${labelsText({ ...entry.labels, le: entry.value.buckets[i] })} ${cumulative}`);
      }
      cumulative += entry.value.counts.at(-1);
      lines.push(`${base}_bucket${labelsText({ ...entry.labels, le: '+Inf' })} ${cumulative}`);
      lines.push(`${base}_sum${labelsText(entry.labels)} ${entry.value.sum}`);
      lines.push(`${base}_count${labelsText(entry.labels)} ${entry.value.count}`);
    }
    lines.push(`${prefix}_metrics_series ${this._series.size}`);
    lines.push(`${prefix}_metrics_series_rejected_total ${this.stats.rejectedSeries}`);
    lines.push(`${prefix}_pool_wait_queue_timeouts_total ${this.pool.waitQueueTimeouts}`);
    return `${lines.join('\n')}\n`;
  }
}

export { DEFAULT_BUCKETS as RAWMONGO_HISTOGRAM_BUCKETS };
export default RawMongoMetrics;
