

"use strict";
import { EventEmitter } from "node:events";
import { performance } from "node:perf_hooks";
import { createDotenvMetrics } from "./helpers/index.js";


// src/submodules/metrics-registry/index.js
// moved import for { EventEmitter }// moved import for { performance }// moved import for { createDotenvMetrics }

// ---- Typed Errors ---------------------------------------------------------
class MetricsError extends Error {
  constructor(code, message, meta = {}) {
    super(message);
    this.name = "MetricsError";
    this.code = code;
    Object.assign(this, meta);
  }
}
class MetricConflictError extends MetricsError {
  constructor(message) {
    super("CONFLICT", message);
    this.name = "MetricConflictError";
  }
}
class CardinalityError extends MetricsError {
  constructor(message) {
    super("CARDINALITY", message);
    this.name = "CardinalityError";
  }
}
class QueueOverflowError extends MetricsError {
  constructor(message) {
    super("QUEUE_OVERFLOW", message);
    this.name = "QueueOverflowError";
  }
}
class PolicyViolationError extends MetricsError {
  constructor(message) {
    super("POLICY_VIOLATION", message);
    this.name = "PolicyViolationError";
  }
}

// ---- Defaults -------------------------------------------------------------
const DEFAULT_DURATION_BUCKETS = Object.freeze([0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1, 2.5, 5, 7.5, 10]);
const DEFAULT_BYTE_BUCKETS = Object.freeze([256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576, 2097152, 4194304, 8388608]);
const VALID_UNITS = ['seconds', 'bytes', 'ratio', 'count'];

// ---- Utilities ------------------------------------------------------------
function isValidIdent(str) {
  if (typeof str !== "string" || str.length === 0) return false;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    const isUnderscore = c === 95;
    const isDigit = c >= 48 && c <= 57;
    const isUpper = c >= 65 && c <= 90;
    const isLower = c >= 97 && c <= 122;
    if (!isUnderscore && !isDigit && !isUpper && !isLower) return false;
  }
  return true;
}

function internFactory(maxSize = 10000) {
  const map = new Map();
  const lru = [];
  return function intern(s) {
    if (typeof s !== "string") s = String(s);
    let got = map.get(s);
    if (got !== undefined) {
      const idx = lru.indexOf(s);
      if (idx > -1) lru.splice(idx, 1);
      lru.push(s);
      return got;
    }
    if (map.size >= maxSize) {
      const oldest = lru.shift();
      map.delete(oldest);
    }
    map.set(s, s);
    lru.push(s);
    return s;
  };
}

function stableLabelSig(allowedKeys, labels, intern) {
  if (!allowedKeys || allowedKeys.length === 0) return "";
  let out = "";
  for (let i = 0; i < allowedKeys.length; i++) {
    const k = allowedKeys[i];
    let v = labels && Object.prototype.hasOwnProperty.call(labels, k) ? labels[k] : "";
    if (v == null) v = "";
    v = intern(String(v));
    if (i > 0) out += "|";
    out += k + "=" + v;
  }
  return out;
}

function cloneAllowedLabels(allowedKeys, labels, intern) {
  const o = {};
  if (!allowedKeys || allowedKeys.length === 0) return o;
  for (let i = 0; i < allowedKeys.length; i++) {
    const k = allowedKeys[i];
    let v = labels && Object.prototype.hasOwnProperty.call(labels, k) ? labels[k] : "";
    if (v == null) v = "";
    o[k] = intern(String(v));
  }
  return o;
}

function formatLabelsForOpenMetrics(obj) {
  const keys = Object.keys(obj);
  if (keys.length === 0) return "";
  let s = "{";
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = String(obj[k]).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\n\r]/g, "_");
    if (i > 0) s += ",";
    s += k + '="' + v + '"';
  }
  s += "}";
  return s;
}

function approxSize(obj, cache = new Map()) {
  const key = obj.name || JSON.stringify(Object.keys(obj).sort());
  if (cache.has(key)) return cache.get(key);
  try {
    const size = Buffer.byteLength(JSON.stringify(obj));
    cache.set(key, size);
    return size;
  } catch {
    return 1024;
  }
}

// ---- P² Quantile Estimator -----------------------------------------------
class P2Quantile {
  constructor(q) {
    this.q = q;
    this._initSamples = [];
    this._count = 0;
    this.x = new Float64Array(5); // marker heights
    this.n = new Float64Array(5); // marker positions
    this.np = new Float64Array(5); // desired positions
    this.dn = new Float64Array([0, q / 2, q, (1 + q) / 2, 1]); // increments
  }

  observe(v) {
    if (typeof v !== "number" || !isFinite(v)) return;
    if (this._count < 5) {
      let i = 0;
      while (i < this._initSamples.length && this._initSamples[i] < v) i++;
      this._initSamples.splice(i, 0, v);
      this._count++;
      if (this._count === 5) {
        for (let j = 0; j < 5; j++) {
          this.x[j] = this._initSamples[j];
          this.n[j] = j + 1;
        }
        this.np[0] = 1;
        this.np[1] = 1 + 2 * this.q;
        this.np[2] = 1 + 4 * this.q;
        this.np[3] = 3 + 2 * this.q;
        this.np[4] = 5;
      }
      return;
    }

    let k;
    if (v < this.x[0]) {
      this.x[0] = v;
      k = 0;
    } else if (v < this.x[1]) {
      k = 0;
    } else if (v < this.x[2]) {
      k = 1;
    } else if (v < this.x[3]) {
      k = 2;
    } else if (v <= this.x[4]) {
      k = 3;
    } else {
      this.x[4] = v;
      k = 3;
    }

    for (let i = k + 1; i < 5; i++) this.n[i] += 1;
    for (let i = 0; i < 5; i++) this.np[i] += this.dn[i];

    for (let i = 1; i <= 3; i++) {
      const d = this.np[i] - this.n[i];
      if ((d >= 1 && this.n[i + 1] - this.n[i] > 1) || (d <= -1 && this.n[i - 1] - this.n[i] < -1)) {
        const s = d >= 0 ? 1 : -1;
        const num1 = ((this.n[i] - this.n[i - 1] + s) * (this.x[i + 1] - this.x[i])) / (this.n[i + 1] - this.n[i]);
        const num2 = ((this.n[i + 1] - this.n[i] - s) * (this.x[i] - this.x[i - 1])) / (this.n[i] - this.n[i - 1]);
        const xi = this.x[i] + (s * (num1 + num2)) / (this.n[i + 1] - this.n[i - 1]);
        if (this.x[i - 1] < xi && xi < this.x[i + 1]) {
          this.x[i] = xi;
        } else {
          this.x[i] += (s * (this.x[i + s] - this.x[i])) / (this.n[i + s] - this.n[i]);
        }
        this.n[i] += s;
      }
    }
    this._count++;
  }

  value() {
    if (this._count < 5) {
      if (this._initSamples.length === 0) return NaN;
      const idx = Math.max(0, Math.min(this._initSamples.length - 1, Math.floor(this.q * (this._initSamples.length - 1))));
      return this._initSamples[idx];
    }
    return this.x[2];
  }
}

class MetricsRegistry extends EventEmitter {
  constructor(opts = {}) {
    super();

    this._options = {
      clock: opts.clock === "hrtime" ? "hrtime" : "performance",
      scrapeTtlMs: typeof opts.scrapeTtlMs === "number" ? opts.scrapeTtlMs : 250,
      queueMaxBytes: typeof opts.queueMaxBytes === "number" ? opts.queueMaxBytes : 1 << 20,
      queueMaxItems: typeof opts.queueMaxItems === "number" ? opts.queueMaxItems : 100,
      defaultBuckets: Array.isArray(opts.defaultBuckets) ? opts.defaultBuckets.slice(0) : DEFAULT_DURATION_BUCKETS.slice(0),
      defaultByteBuckets: Array.isArray(opts.defaultByteBuckets) ? opts.defaultByteBuckets.slice(0) : DEFAULT_BYTE_BUCKETS.slice(0),
      defaultObjectives: opts.defaultObjectives && typeof opts.defaultObjectives === "object" ? opts.defaultObjectives : { 0.5: 0.01, 0.9: 0.01, 0.99: 0.001 },
      maxMetrics: typeof opts.maxMetrics === "number" ? opts.maxMetrics : 1000,
      maxInternedStrings: typeof opts.maxInternedStrings === "number" ? opts.maxInternedStrings : 10000,
      traceMax: typeof opts.traceMax === "number" ? opts.traceMax : 256,
      logger: opts.logger || null,
      redact: typeof opts.redact === "function" ? opts.redact : (k) => /(key|secret|token)/i.test(k),
    };

    this.counters = {};
    this.histograms = {};
    this._counters = new Map();
    this._gauges = new Map();
    this._histograms = new Map();
    this._summaries = new Map();

    this._now = this._options.clock === "hrtime" ? () => Number(process.hrtime.bigint()) / 1e6 : () => performance.now();
    this._scrapeCache = null;
    this._queue = [];
    this._queueBytes = 0;
    this._flushing = false;
    this._pendingCollect = false;
    this._sinks = new Map();
    this._hasImmediateSinks = false;
    this._hooks = null;
    this._intern = internFactory(this._options.maxInternedStrings);
    this._sizeCache = new Map();

    this._stats = { metricsCreated: 0, observations: 0, scrapes: 0, drops: 0, backpressure: 0, sinkErrors: 0 };
    this._trace = new Array(this._options.traceMax);
    this._traceIdx = 0;

    this._options.logger?.warn("Legacy counters/histograms access is deprecated; use collect() or scrape()");
  }

  _seriesFor(meta, labels, maxLabelCardinality) {
    const sig = stableLabelSig(meta.labels, labels, this._intern);
    let s = meta.series.get(sig);
    if (s === undefined) {
      if (meta.series.size >= maxLabelCardinality) {
        const err = new CardinalityError("Max label cardinality exceeded for " + meta.name);
        this._stats.drops++;
        this.emit("drop", { reason: "cardinality", name: meta.name });
        this._hooks?.onDrop?.("cardinality", { name: meta.name });
        throw err;
      }
      s = { labels: cloneAllowedLabels(meta.labels, labels, this._intern) };
      meta.series.set(sig, s);
    }
    return s;
  }

  _makeLabelHandle(base, labels = {}) {
    return {
      ...base,
      labels: (more) => this._makeLabelHandle(base, Object.assign({}, labels, more || {})),
    };
  }

  /**
   * Creates or retrieves a counter.
   * @param {string} name - Counter name
   * @param {string|Object} helpOrOpts - Help text or options
   * @returns {Object} Counter handle
   * @throws {MetricsError}
   */
  counter(name, helpOrOpts) {
    const opts = typeof helpOrOpts === "string" ? { help: helpOrOpts } : helpOrOpts || {};
    const help = typeof opts.help === "string" ? opts.help : "";
    const unit = VALID_UNITS.includes(opts.unit) ? opts.unit : "count";
    const allowedLabels = Array.isArray(opts.labels) ? opts.labels.slice(0) : [];
    const maxLabelCardinality = typeof opts.maxLabelCardinality === "number" && opts.maxLabelCardinality > 0 ? opts.maxLabelCardinality : 1000;
    const redact = typeof opts.redact === "function" ? opts.redact : this._options.redact;

    if (!isValidIdent(name)) throw new PolicyViolationError("Invalid counter name: " + name);
    if (this._gauges.has(name) || this._histograms.has(name) || this._summaries.has(name)) {
      throw new MetricConflictError("Metric already exists with different type: " + name);
    }
    if (this._counters.size + this._gauges.size + this._histograms.size + this._summaries.size >= this._options.maxMetrics) {
      throw new PolicyViolationError("Max metrics exceeded");
    }
    for (const label of allowedLabels) {
      if (!isValidIdent(label)) throw new PolicyViolationError("Invalid label key: " + label);
    }

    let meta = this._counters.get(name);
    if (!meta) {
      meta = { name, type: "counter", help, unit, labels: allowedLabels, maxLabelCardinality, redact, series: new Map() };
      this._counters.set(name, meta);
      this._stats.metricsCreated++;
      this.emit("metric:created", { name, type: "counter" });
    } else {
      if (meta.unit !== unit || meta.labels.length !== allowedLabels.length || meta.labels.some((l, i) => l !== allowedLabels[i])) {
        throw new MetricConflictError("Schema mismatch for counter: " + name);
      }
    }

    const self = this;
    const handle = {
      inc: (delta = 1, labels) => {
        if (typeof delta !== "number" || !isFinite(delta) || delta < 0) {
          throw new PolicyViolationError("Counter increment must be a finite, non-negative number");
        }
        this._hooks?.beforeObserve?.(name, "counter", delta, labels || {});
        const s = this._seriesFor(meta, labels, maxLabelCardinality);
        s.value = (s.value || 0) + delta;
        if (!labels || Object.keys(labels).length === 0) {
          this.counters[name] = this.counters[name] || { help, value: 0 };
          this.counters[name].value += delta;
        }
        this._stats.observations++;
        const evLabels = {};
        for (const k of meta.labels) {
          evLabels[k] = meta.redact(k, s.labels[k]) ? "[redacted]" : s.labels[k];
        }
        this.emit("observe", { name, kind: "counter", value: delta, labels: evLabels });
        this._hooks?.afterObserve?.(name, "counter");
        if (this._hasImmediateSinks) this._scheduleFlush();
      },
    };
    return this._makeLabelHandle(handle);
  }

  /**
   * Creates or retrieves a histogram.
   * @param {string} name - Histogram name
   * @param {string|Object} helpOrOpts - Help text or options
   * @param {Object} [optionsMaybe] - Additional options
   * @returns {Object} Histogram handle
   * @throws {MetricsError}
   */
  histogram(name, helpOrOpts, optionsMaybe) {
    const opts = typeof helpOrOpts === "string" ? { help: helpOrOpts, ...optionsMaybe } : helpOrOpts || {};
    const help = typeof opts.help === "string" ? opts.help : "";
    const unit = VALID_UNITS.includes(opts.unit) ? opts.unit : "seconds";
    const allowedLabels = Array.isArray(opts.labels) ? opts.labels.slice(0) : [];
    const maxLabelCardinality = typeof opts.maxLabelCardinality === "number" && opts.maxLabelCardinality > 0 ? opts.maxLabelCardinality : 1000;
    const redact = typeof opts.redact === "function" ? opts.redact : this._options.redact;
    let bucketThresholds = Array.isArray(opts.buckets) ? opts.buckets.slice(0) : unit === "bytes" ? this._options.defaultByteBuckets : this._options.defaultBuckets;
    bucketThresholds = [...new Set(bucketThresholds.filter((b) => typeof b === "number" && isFinite(b)))].sort((a, b) => a - b);

    if (!isValidIdent(name)) throw new PolicyViolationError("Invalid histogram name: " + name);
    if (this._counters.has(name) || this._gauges.has(name) || this._summaries.has(name)) {
      throw new MetricConflictError("Metric already exists with different type: " + name);
    }
    if (this._counters.size + this._gauges.size + this._histograms.size + this._summaries.size >= this._options.maxMetrics) {
      throw new PolicyViolationError("Max metrics exceeded");
    }
    for (const label of allowedLabels) {
      if (!isValidIdent(label)) throw new PolicyViolationError("Invalid label key: " + label);
    }

    let meta = this._histograms.get(name);
    if (!meta) {
      meta = { name, type: "histogram", help, unit, labels: allowedLabels, maxLabelCardinality, redact, thresholds: Float64Array.from(bucketThresholds), series: new Map() };
      this._histograms.set(name, meta);
      this._stats.metricsCreated++;
      this.emit("metric:created", { name, type: "histogram" });
    } else {
      if (meta.unit !== unit || meta.labels.length !== allowedLabels.length || meta.labels.some((l, i) => l !== allowedLabels[i]) || meta.thresholds.length !== bucketThresholds.length || meta.thresholds.some((t, i) => t !== bucketThresholds[i])) {
        throw new MetricConflictError("Schema mismatch for histogram: " + name);
      }
    }

    if (!this.histograms[name]) {
      const bucketValues = {};
      for (const t of meta.thresholds) bucketValues[String(t)] = 0;
      this.histograms[name] = { help, sum: 0, count: 0, bucketValues, thresholds: Array.from(meta.thresholds) };
    }
    const legacy = this.histograms[name];

    const self = this;
    const handle = {
      observe: (value, labels) => {
        if (typeof value !== "number" || !isFinite(value)) return;
        this._hooks?.beforeObserve?.(name, "histogram", value, labels || {});
        const s = this._seriesFor(meta, labels, maxLabelCardinality);
        s.sum = (s.sum || 0) + value;
        s.count = (s.count || 0) + 1;
        s.counts = s.counts || new Float64Array(meta.thresholds.length);
        for (let i = 0; i < meta.thresholds.length; i++) {
          if (value <= meta.thresholds[i]) s.counts[i] += 1;
        }
        if (!labels || Object.keys(labels).length === 0) {
          legacy.sum += value;
          legacy.count += 1;
          for (let i = 0; i < meta.thresholds.length; i++) {
            if (value <= meta.thresholds[i]) legacy.bucketValues[String(meta.thresholds[i])] += 1;
          }
        }
        this._stats.observations++;
        const evLabels = {};
        for (const k of meta.labels) {
          evLabels[k] = meta.redact(k, s.labels[k]) ? "[redacted]" : s.labels[k];
        }
        this.emit("observe", { name, kind: "histogram", value, labels: evLabels });
        this._hooks?.afterObserve?.(name, "histogram");
        if (this._hasImmediateSinks) this._scheduleFlush();
      },
      startTimer: (labels) => {
        const t0 = this._now();
        let stopped = false;
        return () => {
          if (stopped) return;
          stopped = true;
          handle.observe((this._now() - t0) / 1000, labels);
        };
      },
    };
    return this._makeLabelHandle(handle);
  }

  /**
   * Creates or retrieves a gauge.
   * @param {string} name - Gauge name
   * @param {Object} opts - Options
   * @returns {Object} Gauge handle
   * @throws {MetricsError}
   */
  gauge(name, opts = {}) {
    const help = typeof opts.help === "string" ? opts.help : "";
    const unit = VALID_UNITS.includes(opts.unit) ? opts.unit : "count";
    const allowedLabels = Array.isArray(opts.labels) ? opts.labels.slice(0) : [];
    const maxLabelCardinality = typeof opts.maxLabelCardinality === "number" && opts.maxLabelCardinality > 0 ? opts.maxLabelCardinality : 1000;
    const redact = typeof opts.redact === "function" ? opts.redact : this._options.redact;

    if (!isValidIdent(name)) throw new PolicyViolationError("Invalid gauge name: " + name);
    if (this._counters.has(name) || this._histograms.has(name) || this._summaries.has(name)) {
      throw new MetricConflictError("Metric already exists with different type: " + name);
    }
    if (this._counters.size + this._gauges.size + this._histograms.size + this._summaries.size >= this._options.maxMetrics) {
      throw new PolicyViolationError("Max metrics exceeded");
    }
    for (const label of allowedLabels) {
      if (!isValidIdent(label)) throw new PolicyViolationError("Invalid label key: " + label);
    }

    let meta = this._gauges.get(name);
    if (!meta) {
      meta = { name, type: "gauge", help, unit, labels: allowedLabels, maxLabelCardinality, redact, series: new Map() };
      this._gauges.set(name, meta);
      this._stats.metricsCreated++;
      this.emit("metric:created", { name, type: "gauge" });
    } else {
      if (meta.unit !== unit || meta.labels.length !== allowedLabels.length || meta.labels.some((l, i) => l !== allowedLabels[i])) {
        throw new MetricConflictError("Schema mismatch for gauge: " + name);
      }
    }

    const self = this;
    const handle = {
      inc: (delta = 1, labels) => {
        if (typeof delta !== "number" || !isFinite(delta)) {
          throw new PolicyViolationError("Gauge inc must be a finite number");
        }
        this._hooks?.beforeObserve?.(name, "gauge", delta, labels || {});
        const s = this._seriesFor(meta, labels, maxLabelCardinality);
        s.value = (s.value || 0) + delta;
        this._stats.observations++;
        const evLabels = {};
        for (const k of meta.labels) {
          evLabels[k] = meta.redact(k, s.labels[k]) ? "[redacted]" : s.labels[k];
        }
        this.emit("observe", { name, kind: "gauge", value: s.value, labels: evLabels });
        this._hooks?.afterObserve?.(name, "gauge");
        if (this._hasImmediateSinks) this._scheduleFlush();
      },
      dec: (delta = 1, labels) => handle.inc(-delta, labels),
      set: (value, labels) => {
        if (typeof value !== "number" || !isFinite(value)) {
          throw new PolicyViolationError("Gauge set must be a finite number");
        }
        this._hooks?.beforeObserve?.(name, "gauge", value, labels || {});
        const s = this._seriesFor(meta, labels, maxLabelCardinality);
        s.value = value;
        this._stats.observations++;
        const evLabels = {};
        for (const k of meta.labels) {
          evLabels[k] = meta.redact(k, s.labels[k]) ? "[redacted]" : s.labels[k];
        }
        this.emit("observe", { name, kind: "gauge", value, labels: evLabels });
        this._hooks?.afterObserve?.(name, "gauge");
        if (this._hasImmediateSinks) this._scheduleFlush();
      },
    };
    return this._makeLabelHandle(handle);
  }

  /**
   * Creates or retrieves a summary.
   * @param {string} name - Summary name
   * @param {Object} opts - Options
   * @returns {Object} Summary handle
   * @throws {MetricsError}
   */
  summary(name, opts = {}) {
    const help = typeof opts.help === "string" ? opts.help : "";
    const unit = VALID_UNITS.includes(opts.unit) ? opts.unit : "seconds";
    const allowedLabels = Array.isArray(opts.labels) ? opts.labels.slice(0) : [];
    const maxLabelCardinality = typeof opts.maxLabelCardinality === "number" && opts.maxLabelCardinality > 0 ? opts.maxLabelCardinality : 1000;
    const redact = typeof opts.redact === "function" ? opts.redact : this._options.redact;
    const objectives = opts.objectives && typeof opts.objectives === "object" ? opts.objectives : this._options.defaultObjectives;

    if (!isValidIdent(name)) throw new PolicyViolationError("Invalid summary name: " + name);
    if (this._counters.has(name) || this._gauges.has(name) || this._histograms.has(name)) {
      throw new MetricConflictError("Metric already exists with different type: " + name);
    }
    if (this._counters.size + this._gauges.size + this._histograms.size + this._summaries.size >= this._options.maxMetrics) {
      throw new PolicyViolationError("Max metrics exceeded");
    }
    for (const label of allowedLabels) {
      if (!isValidIdent(label)) throw new PolicyViolationError("Invalid label key: " + label);
    }

    const quants = Object.keys(objectives).map((k) => parseFloat(k)).filter((q) => isFinite(q) && q > 0 && q < 1).sort((a, b) => a - b);

    let meta = this._summaries.get(name);
    if (!meta) {
      meta = { name, type: "summary", help, unit, labels: allowedLabels, maxLabelCardinality, redact, quants, series: new Map() };
      this._summaries.set(name, meta);
      this._stats.metricsCreated++;
      this.emit("metric:created", { name, type: "summary" });
    } else {
      if (meta.unit !== unit || meta.labels.length !== allowedLabels.length || meta.labels.some((l, i) => l !== allowedLabels[i])) {
        throw new MetricConflictError("Schema mismatch for summary: " + name);
      }
    }

    const self = this;
    const handle = {
      observe: (value, labels) => {
        if (typeof value !== "number" || !isFinite(value)) return;
        this._hooks?.beforeObserve?.(name, "summary", value, labels || {});
        const s = this._seriesFor(meta, labels, maxLabelCardinality);
        s.sum = (s.sum || 0) + value;
        s.count = (s.count || 0) + 1;
        s.p2 = s.p2 || new Map(meta.quants.map((q) => [q, new P2Quantile(q)]));
        for (const q of meta.quants) s.p2.get(q).observe(value);
        this._stats.observations++;
        const evLabels = {};
        for (const k of meta.labels) {
          evLabels[k] = meta.redact(k, s.labels[k]) ? "[redacted]" : s.labels[k];
        }
        this.emit("observe", { name, kind: "summary", value, labels: evLabels });
        this._hooks?.afterObserve?.(name, "summary");
        if (this._hasImmediateSinks) this._scheduleFlush();
      },
    };
    return this._makeLabelHandle(handle);
  }

  /**
   * Creates a timer for histogram.
   * @param {string} name - Timer name
   * @param {Object} opts - Options
   * @returns {Object} Timer handle
   */
  timer(name, opts = {}) {
    const self = this;
    const base = {
      start: (labels) => {
        const t0 = self._now();
        let done = false;
        return () => {
          if (done) return;
          done = true;
          self.histogram(name, {
            help: opts.help || "",
            unit: "seconds",
            labels: opts.labels,
            maxLabelCardinality: opts.maxLabelCardinality,
            buckets: Array.isArray(opts.buckets) ? opts.buckets : self._options.defaultBuckets,
            redact: opts.redact,
          }).observe((self._now() - t0) / 1000, labels);
        };
      },
      time: (fn, labels) => {
        const t0 = self._now();
        let out;
        try {
          out = fn();
        } catch (err) {
          self.histogram(name, {
            help: opts.help || "",
            unit: "seconds",
            labels: opts.labels,
            maxLabelCardinality: opts.maxLabelCardinality,
            buckets: Array.isArray(opts.buckets) ? opts.buckets : self._options.defaultBuckets,
            redact: opts.redact,
          }).observe((self._now() - t0) / 1000, labels);
          throw err;
        }
        if (out && typeof out.then === "function") {
          return out.then(
            (v) => {
              self.histogram(name, {
                help: opts.help || "",
                unit: "seconds",
                labels: opts.labels,
                maxLabelCardinality: opts.maxLabelCardinality,
                buckets: Array.isArray(opts.buckets) ? opts.buckets : self._options.defaultBuckets,
                redact: opts.redact,
              }).observe((self._now() - t0) / 1000, labels);
              return v;
            },
            (err) => {
              self.histogram(name, {
                help: opts.help || "",
                unit: "seconds",
                labels: opts.labels,
                maxLabelCardinality: opts.maxLabelCardinality,
                buckets: Array.isArray(opts.buckets) ? opts.buckets : self._options.defaultBuckets,
                redact: opts.redact,
              }).observe((self._now() - t0) / 1000, labels);
              throw err;
            }
          );
        }
        self.histogram(name, {
          help: opts.help || "",
          unit: "seconds",
          labels: opts.labels,
          maxLabelCardinality: opts.maxLabelCardinality,
          buckets: Array.isArray(opts.buckets) ? opts.buckets : self._options.defaultBuckets,
          redact: opts.redact,
        }).observe((self._now() - t0) / 1000, labels);
        return Promise.resolve(out);
      },
    };
    return this._makeLabelHandle(base);
  }

  /**
   * Collects all metrics.
   * @returns {Object} Snapshot
   */
  collect() {
    const snap = { ts: Date.now(), counters: {}, gauges: {}, histograms: {}, summaries: {} };
    for (const [name, meta] of this._counters) {
      snap.counters[name] = { help: meta.help, unit: meta.unit, labels: meta.labels, series: Array.from(meta.series.values(), (s) => ({ labels: s.labels, value: s.value })) };
    }
    for (const [name, meta] of this._gauges) {
      snap.gauges[name] = { help: meta.help, unit: meta.unit, labels: meta.labels, series: Array.from(meta.series.values(), (s) => ({ labels: s.labels, value: s.value })) };
    }
    for (const [name, meta] of this._histograms) {
      snap.histograms[name] = {
        help: meta.help,
        unit: meta.unit,
        labels: meta.labels,
        thresholds: Array.from(meta.thresholds),
        series: Array.from(meta.series.values(), (s) => ({
          labels: s.labels,
          buckets: meta.thresholds.map((le, i) => ({ le, value: s.counts[i] })),
          sum: s.sum,
          count: s.count,
        })),
      };
    }
    for (const [name, meta] of this._summaries) {
      snap.summaries[name] = {
        help: meta.help,
        unit: meta.unit,
        labels: meta.labels,
        series: Array.from(meta.series.values(), (s) => ({
          labels: s.labels,
          quantiles: Object.fromEntries(meta.quants.map((q) => [q, s.p2.get(q).value()])),
          sum: s.sum,
          count: s.count,
        })),
      };
    }
    return snap;
  }

  /**
   * Scrapes metrics in OpenMetrics format.
   * @param {Object} opts - Options
   * @returns {string} OpenMetrics text
   */
  scrape(opts = {}) {
    const now = Date.now();
    if (!opts.forceFresh && this._scrapeCache && now - this._scrapeCache.t < this._options.scrapeTtlMs) {
      this._hooks?.beforeScrape?.();
      this._hooks?.afterScrape?.(this._scrapeCache.text);
      this._stats.scrapes++;
      this.emit("scrape", { cached: true });
      return this._scrapeCache.text;
    }

    const includeHelp = opts.includeHelp === true;
    const lines = [];
    for (const [name, meta] of this._counters) {
      if (includeHelp && meta.help) lines.push(`# HELP ${name} ${meta.help}`);
      lines.push(`# TYPE ${name} counter`);
      for (const s of meta.series.values()) {
        lines.push(`${name}${formatLabelsForOpenMetrics(s.labels)} ${s.value}`);
      }
    }
    for (const [name, meta] of this._gauges) {
      if (includeHelp && meta.help) lines.push(`# HELP ${name} ${meta.help}`);
      lines.push(`# TYPE ${name} gauge`);
      for (const s of meta.series.values()) {
        lines.push(`${name}${formatLabelsForOpenMetrics(s.labels)} ${s.value}`);
      }
    }
    for (const [name, meta] of this._histograms) {
      if (includeHelp && meta.help) lines.push(`# HELP ${name} ${meta.help}`);
      lines.push(`# TYPE ${name} histogram`);
      for (const s of meta.series.values()) {
        for (let i = 0; i < meta.thresholds.length; i++) {
          const lbls = { ...s.labels, le: String(meta.thresholds[i]) };
          lines.push(`${name}_bucket${formatLabelsForOpenMetrics(lbls)} ${s.counts[i]}`);
        }
        lines.push(`${name}_bucket${formatLabelsForOpenMetrics({ ...s.labels, le: "+Inf" })} ${s.count}`);
        lines.push(`${name}_sum${formatLabelsForOpenMetrics(s.labels)} ${s.sum}`);
        lines.push(`${name}_count${formatLabelsForOpenMetrics(s.labels)} ${s.count}`);
      }
    }
    for (const [name, meta] of this._summaries) {
      if (includeHelp && meta.help) lines.push(`# HELP ${name} ${meta.help}`);
      lines.push(`# TYPE ${name} summary`);
      for (const s of meta.series.values()) {
        for (const q of meta.quants) {
          const val = s.p2.get(q).value();
          lines.push(`${name}${formatLabelsForOpenMetrics({ ...s.labels, quantile: String(q)})} ${val}`);
        }
        lines.push(`${name}_sum${formatLabelsForOpenMetrics(s.labels)} ${s.sum}`);
        lines.push(`${name}_count${formatLabelsForOpenMetrics(s.labels)} ${s.count}`);
      }
    }
    lines.push("# EOF");

    const text = lines.join("\n");
    this._scrapeCache = { t: now, text };
    this._stats.scrapes++;
    this.emit("scrape", { cached: false });
    this._hooks?.beforeScrape?.();
    this._hooks?.afterScrape?.(text);
    return text;
  }

  /**
   * Returns JSON snapshot (alias for collect).
   * @returns {Object} Snapshot
   */
  toJSON() {
    return this.collect();
  }

  /**
   * Adds a metrics sink.
   * @param {string} name - Sink name
   * @param {Function} sink - Sink function
   * @param {Object} opts - Options
   * @throws {MetricsError}
   */
  addSink(name, sink, opts = {}) {
    if (typeof name !== "string" || name.length === 0) {
      throw new PolicyViolationError("Sink name required");
    }
    if (typeof sink !== "function") {
      throw new PolicyViolationError("Sink must be a function");
    }
    const intervalMs = typeof opts.intervalMs === "number" && Number.isInteger(opts.intervalMs) && opts.intervalMs > 0 ? opts.intervalMs : 0;
    this._sinks.set(name, { fn: sink, intervalMs, timer: null });
    if (intervalMs > 0) {
      const timer = setInterval(() => this._scheduleFlush(), intervalMs);
      timer.unref?.();
      this._sinks.get(name).timer = timer;
    } else {
      this._hasImmediateSinks = true;
    }
    return this;
  }

  /**
   * Removes a sink.
   * @param {string} name - Sink name
   * @returns {boolean} Success
   */
  removeSink(name) {
    const s = this._sinks.get(name);
    if (!s) return false;
    if (s.timer) clearInterval(s.timer);
    this._sinks.delete(name);
    this._hasImmediateSinks = Array.from(this._sinks.values()).some((v) => !v.intervalMs);
    return true;
  }

  /**
   * Sets hooks.
   * @param {Object} h - Hooks
   * @returns {this}
   */
  hooks(h) {
    if (h && typeof h === "object") {
      this._hooks = { ...this._hooks, ...h };
    }
    return this;
  }

  /**
   * Applies a plugin.
   * @param {Object} plugin - Plugin
   * @param {Object} opts - Options
   * @returns {this}
   */
  use(plugin, opts = {}) {
    if (plugin?.setup) {
      try {
        plugin.setup(this, opts);
        if (plugin.hooks) this.hooks(plugin.hooks);
      } catch (err) {
        this.emit("error", err);
      }
    }
    return this;
  }

  /**
   * Lists metric names.
   * @returns {string[]} Names
   */
  metricsNames() {
    return [...this._counters.keys(), ...this._gauges.keys(), ...this._histograms.keys(), ...this._summaries.keys()];
  }

  /**
   * Returns registry stats.
   * @returns {Object} Stats
   */
  stats() {
    return {
      created: this._stats.metricsCreated,
      observations: this._stats.observations,
      scrapes: this._stats.scrapes,
      drops: this._stats.drops,
      backpressure: this._stats.backpressure,
      sinkErrors: this._stats.sinkErrors,
      queueBytes: this._queueBytes,
      queueLength: this._queue.length,
    };
  }

  /**
   * Explains recent traces.
   * @param {number} lastN - Number of traces
   * @returns {Object[]} Traces
   */
  explain(lastN = 32) {
    const out = [];
    const n = Math.min(lastN, this._trace.length);
    for (let i = 0; i < n; i++) {
      const idx = (this._traceIdx - 1 - i + this._trace.length) % this._trace.length;
      const v = this._trace[idx];
      if (v) out.push(v);
    }
    return out;
  }

  /**
   * Schedules a flush to sinks.
   * @private
   */
  _scheduleFlush() {
    if (this._pendingCollect) return;
    this._pendingCollect = true;
    const self = this;
    Promise.resolve().then(() => {
      self._pendingCollect = false;
      let snap;
      try {
        snap = self.collect();
      } catch (err) {
        self._tracePush({ ev: "collect:error", err: String(err.message || err) });
        self.emit("error", err);
        return;
      }
      const size = approxSize(snap, self._sizeCache);
      if (self._queueBytes + size > self._options.queueMaxBytes || self._queue.length >= self._options.queueMaxItems) {
        self._stats.backpressure++;
        self._stats.drops++;
        const qerr = new QueueOverflowError(`Sink queue overflow: bytes=${self._queueBytes}, items=${self._queue.length}`);
        self._tracePush({ ev: "drop", reason: "queue_overflow", size, metrics: Object.keys(snap.counters).concat(Object.keys(snap.histograms)) });
        self.emit("drop", { reason: "queue_overflow", metrics: Object.keys(snap.counters).concat(Object.keys(snap.histograms)) });
        this._hooks?.onDrop?.("queue_overflow", { size });
        this._options.logger?.warn?.(`Metrics sink queue overflow; dropping snapshot: ${JSON.stringify({ bytes: self._queueBytes, items: self._queue.length })}`);
        return;
      }
      self._queue.push({ snap, size });
      self._queueBytes += size;
      self._flush();
    });
  }

  /**
   * Flushes queue to sinks.
   * @private
   */
  _flush() {
    if (this._flushing) return;
    this._flushing = true;
    const self = this;
    const step = () => {
      if (self._queue.length === 0) {
        self._flushing = false;
        return;
      }
      const item = self._queue.shift();
      self._queueBytes -= item.size;
      for (const [name, sink] of self._sinks) {
        try {
          sink.fn(item.snap);
          self.emit("sink:flush", { name });
        } catch (err) {
          self._stats.sinkErrors++;
          self._tracePush({ ev: "sink:error", name, err: String(err.message || err) });
          self.emit("sink:error", { name, error: err });
          self.emit("error", err);
        }
      }
      setImmediate(step);
    };
    setImmediate(step);
  }

  /**
   * Pushes a trace entry.
   * @private
   */
  _tracePush(entry) {
    this._trace[this._traceIdx] = { t: Date.now(), ...entry };
    this._traceIdx = (this._traceIdx + 1) % this._trace.length;
  }

  /**
   * Legacy metrics method (deprecated).
   * @returns {string} OpenMetrics text
   */
  metrics() {
    this._options.logger?.warn("metrics() is deprecated; use scrape()");
    return this.scrape({ includeHelp: true });
  }
}

export default MetricsRegistry;
export { createDotenvMetrics };
