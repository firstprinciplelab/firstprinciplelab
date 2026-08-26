"use strict";

// src/submodules/metrics/index.js

/**
 * MetricsTracker — zero-dependency metrics engine for rawnode-mail.
 * CommonJS. Event-loop friendly (constant-time hot paths, cooperative flushing).
 *
 * Surfaces:
 *  - counters:   inc(delta=1)
 *  - gauges:     set(value), inc/dec
 *  - histograms: observe(ms), fixed buckets + rolling ring for P50/P90/P95/P99
 *  - timers:     time(name, labels?, fn?) → { stop(): ms } or wraps sync/async fn
 *  - labels():   returns a tracker bound to immutable base-labels
 *  - sinks:      Prometheus text (pull), JSONL (append/batched), StatsD/Graphite UDP, Console
 *  - plugin():   Provider plugin that wires instrumentation without changing semantics
 */

const EventEmitter = require("events");
const fs = require("fs");
const path = require("path");
const dgram = require("dgram");

// ------ small utilities (no deps) -------------------------------------------
const _hr = () => (typeof process !== "undefined" && process.hrtime && process.hrtime.bigint ? process.hrtime.bigint() : BigInt(Math.floor(Date.now() * 1e6)));
const _nsToMs = (ns) => Number(ns) / 1e6;
const _isObj = (v) => v != null && typeof v === "object";
const _safeJSON = (o) => {
    try {
        return JSON.stringify(o);
    } catch {
        return "{}";
    }
};
const _mergeLabels = (a, b) => {
    if (!_isObj(a)) return b || {};
    if (!_isObj(b)) return a || {};
    const out = Object.create(null);
    const ak = Object.keys(a);
    for (let i = 0; i < ak.length; i++) out[ak[i]] = a[ak[i]];
    const bk = Object.keys(b);
    for (let i = 0; i < bk.length; i++) out[bk[i]] = b[bk[i]];
    return out;
};
const _canon = (labels) => {
    if (!_isObj(labels)) return "";
    const keys = Object.keys(labels).sort();
    let s = "";
    for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = labels[k];
        if (v == null) continue;
        s += (i ? "|" : "") + k + "=" + String(v);
    }
    return s;
};

// default exponential buckets in ms (1..32s)
const DEFAULT_BUCKETS = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1000, 2000, 4000, 8000, 16000, 32000];

class MetricsTracker extends EventEmitter {
    constructor(opts) {
        super();
        const o = opts || {};
        this._cfg = {
            buckets: Array.isArray(o.buckets) ? o.buckets.slice(0) : DEFAULT_BUCKETS.slice(0),
            ringSize: (o.ringSize | 0) > 0 ? o.ringSize | 0 : 512,
            maxSeries: (o.maxSeries | 0) > 0 ? o.maxSeries | 0 : 1024,
            maxBuffer: (o.maxBuffer | 0) > 0 ? o.maxBuffer | 0 : 4096,
            labels: _isObj(o.labels) ? Object.assign({}, o.labels) : {},
        };

        // series registry (O(1) hot-path lookups)
        this._series = new Map(); // key -> series struct
        this._seriesOrder = []; // LRU eviction order for cardinality cap

        // compatibility facade (keeps existing Provider/driver counters usable)
        this.counters = Object.create(null);
        this.gauges = Object.create(null);
        this.histograms = Object.create(null); // left as bag for ad-hoc arrays in providers

        // sink buffers + scheduler
        this._events = []; // {t,name,labelsStr,type,val}
        this._flushScheduled = false;
        this._jsonl = null; // { file, writing }
        this._statsd = null; // { sock, host, port, prefix }
        this._console = { enabled: false };

        // bound timer helper (no GC closure allocations in hot-path)
        this._now = _hr;
    }

    // ---------- core metric APIs (constant-time hot paths) --------------------
    inc(name, labels, delta) {
        const d = delta == null ? 1 : Number(delta);
        const s = this._ctr(name, labels);
        s.value += d;
        // compatibility mirror
        this.counters[name] = (this.counters[name] | 0) + d;
        this._queue({ t: Date.now(), name, labelsStr: s.labelsStr, type: "c", val: d });
        return s.value;
    }
    set(name, labels, value) {
        const v = Number(value);
        const s = this._gauge(name, labels);
        s.value = v;
        // compatibility mirror
        this.gauges[name] = v;
        this._queue({ t: Date.now(), name, labelsStr: s.labelsStr, type: "g", val: v });
        return v;
    }
    observe(name, labels, valueMs) {
        const v = valueMs < 0 ? 0 : Number(valueMs);
        const h = this._hist(name, labels);
        // bucket
        let i = 0;
        const B = h.buckets;
        const blen = B.length - 1; // last is +Inf
        while (i < blen && v > B[i].le) i++;
        B[i].n += 1;
        h.sum += v;
        h.count += 1;
        // ring (rolling window)
        h.ring[h.ridx] = v;
        h.ridx = (h.ridx + 1) % h.ring.length;
        if (h.rfill < h.ring.length) h.rfill += 1;

        this._queue({ t: Date.now(), name, labelsStr: h.labelsStr, type: "h", val: v });
        return v;
    }

    // timers
    time(name, labels, fn) {
        // labels param optional
        if (typeof labels === "function") {
            fn = labels;
            labels = undefined;
        }
        const start = this._now();
        const that = this;
        const stop = function stop() {
            const ms = _nsToMs(that._now() - start);
            that.observe(name, labels, ms);
            return ms;
        };
        if (typeof fn === "function") {
            try {
                const out = fn();
                if (out && typeof out.then === "function") {
                    return out.then(
                        (r) => {
                            stop();
                            return r;
                        },
                        (e) => {
                            stop();
                            throw e;
                        }
                    );
                }
                stop();
                return out;
            } catch (e) {
                stop();
                throw e;
            }
        }
        return { stop };
    }

    // label binding
    labels(base) {
        const parent = this;
        const baseL = _mergeLabels(this._cfg.labels, base || {});
        class Bound {
            inc(n, l, d) {
                return parent.inc(n, _mergeLabels(baseL, l), d);
            }
            set(n, l, v) {
                return parent.set(n, _mergeLabels(baseL, l), v);
            }
            observe(n, l, v) {
                return parent.observe(n, _mergeLabels(baseL, l), v);
            }
            time(n, l, f) {
                if (typeof l === "function") return parent.time(n, baseL, l);
                return parent.time(n, _mergeLabels(baseL, l), f);
            }
            labels(more) {
                return parent.labels(_mergeLabels(baseL, more));
            }
            use(s, o) {
                parent.use(s, o);
                return this;
            }
            exposePrometheus() {
                return parent.exposePrometheus();
            }
            startJSONL(p, o) {
                parent.startJSONL(p, o);
                return this;
            }
            stopJSONL() {
                parent.stopJSONL();
                return this;
            }
            snapshot() {
                return parent.snapshot();
            }
            resetSeries(p) {
                parent.resetSeries(p);
                return this;
            }
            get counters() {
                return parent.counters;
            }
            get gauges() {
                return parent.gauges;
            }
            get histograms() {
                return parent.histograms;
            }
            on() {
                EventEmitter.prototype.on.apply(parent, arguments);
                return this;
            }
            emit() {
                return EventEmitter.prototype.emit.apply(parent, arguments);
            }
        }
        return new Bound();
    }

    // ---------- sinks ---------------------------------------------------------
    use(presetOrFn, opts) {
        const kind = typeof presetOrFn === "string" ? presetOrFn : "custom";
        if (kind === "prometheus") {
            // no-op: exposePrometheus() is pull-based
            return this;
        }
        if (kind === "console") {
            this._console.enabled = process.env.NODE_ENV !== "production";
            return this;
        }
        if (kind === "jsonl") {
            this.startJSONL(opts && opts.file, opts);
            return this;
        }
        if (kind === "statsd") {
            const o = opts || {};
            if (this._statsd && this._statsd.sock)
                try {
                    this._statsd.sock.close();
                } catch {}
            this._statsd = {
                host: o.host || "127.0.0.1",
                port: o.port | 0 || 8125,
                prefix: o.prefix ? String(o.prefix).replace(/\.$/, "") + "." : "",
                sock: dgram.createSocket("udp4"),
            };
            return this;
        }
        if (typeof presetOrFn === "function") {
            // custom sink (called on flush with (events, snapshot))
            this._custom = { fn: presetOrFn, opts: opts || {} };
            return this;
        }
        return this;
    }

    startJSONL(filePath, _opts) {
        const file = String(filePath || path.join(process.cwd(), "mail-metrics.jsonl"));
        this._jsonl = { file, writing: false };
        return this;
    }
    stopJSONL() {
        this._jsonl = null;
        return this;
    }

    // ---------- exposure & snapshots -----------------------------------------
    exposePrometheus() {
        // Build a Prometheus text payload from internal series.
        const lines = [];
        const add = (s) => lines.push(s);

        // counters & gauges constructed out of series maps
        for (const ser of this._series.values()) {
            if (ser.kind === "counter") {
                const labelTxt = ser.labelsStr ? "{" + ser.labelsStr.replace(/=/g, '="').replace(/\|/g, '",').replace(/$/, "") + '"}' : "";
                add(`# TYPE ${ser.name} counter`);
                add(`${ser.name}${_promLabels(ser.labels)} ${ser.value}`);
            } else if (ser.kind === "gauge") {
                add(`# TYPE ${ser.name} gauge`);
                add(`${ser.name}${_promLabels(ser.labels)} ${ser.value}`);
            } else if (ser.kind === "hist") {
                const base = ser.name;
                add(`# TYPE ${base} histogram`);
                let cum = 0;
                for (let i = 0; i < ser.buckets.length; i++) {
                    cum += ser.buckets[i].n;
                    const le = i === ser.buckets.length - 1 ? "+Inf" : String(ser.buckets[i].le);
                    add(`${base}_bucket${_promLabels(Object.assign({ le }, ser.labels))} ${cum}`);
                }
                add(`${base}_sum${_promLabels(ser.labels)} ${ser.sum}`);
                add(`${base}_count${_promLabels(ser.labels)} ${ser.count}`);

                // rolling-window percentiles → summary-style gauges
                const { p50, p90, p95, p99 } = _percentiles(ser);
                add(`${base}_p50${_promLabels(ser.labels)} ${p50}`);
                add(`${base}_p90${_promLabels(ser.labels)} ${p90}`);
                add(`${base}_p95${_promLabels(ser.labels)} ${p95}`);
                add(`${base}_p99${_promLabels(ser.labels)} ${p99}`);
            }
        }
        return lines.join("\n") + "\n";
    }

    snapshot() {
        // Cheap snapshot of series (no allocations beyond small objects)
        const out = { counters: [], gauges: [], histograms: [] };
        for (const s of this._series.values()) {
            if (s.kind === "counter") out.counters.push({ name: s.name, labels: s.labels, value: s.value });
            else if (s.kind === "gauge") out.gauges.push({ name: s.name, labels: s.labels, value: s.value });
            else {
                out.histograms.push({
                    name: s.name,
                    labels: s.labels,
                    buckets: s.buckets.map((b) => ({ le: b.le, n: b.n })),
                    sum: s.sum,
                    count: s.count,
                    p: _percentiles(s),
                });
            }
        }
        return out;
    }

    // === BEGIN MODIFIED @ file: src/submodules/metrics/index.js, line ~210 (add methods after snapshot()) ===
    startEventLoopLagProbe(intervalMs = 500) {
        if (this._lagTimer) return this;
        let last = this._now();
        this._lagTimer = setInterval(() => {
            const now = this._now();
            const diffMs = _nsToMs(now - last) - intervalMs;
            if (diffMs >= 0) this.observe("event_loop_lag_ms", {}, diffMs);
            last = now;
        }, intervalMs).unref();
        return this;
    }
    stopEventLoopLagProbe() {
        if (this._lagTimer) {
            clearInterval(this._lagTimer);
            this._lagTimer = null;
        }
        return this;
    }
    // === END MODIFIED @ file: src/submodules/metrics/index.js ===

    resetSeries(pattern) {
        const p = typeof pattern === "string" && pattern.length ? new RegExp(pattern) : null;
        const keep = new Map();
        for (const [k, v] of this._series.entries()) {
            if (p && p.test(v.name) === true) continue;
            keep.set(k, v);
        }
        this._series = keep;
        this._seriesOrder = Array.from(keep.keys());
        return this;
    }

    // ---------- Provider plugin ------------------------------------------------
    static plugin(provider, options) {
        // one-time guard
        if (provider && provider._metricsPluginInstalled === true) return provider.metricsTracker || null;

        const tracker = new MetricsTracker(Object.assign({}, options || {}, { labels: _mergeLabels(options && options.labels, { provider: provider.name }) }));
        const base = tracker.labels({ provider: provider.name });

        // expose on provider (additive; keeps existing metrics bag intact)
        provider.metricsTracker = tracker;
        if (provider.metrics == null || typeof provider.metrics !== "object") provider.metrics = Object.create(null);
        // tiny facade to make ops wiring trivial
        provider.metrics.exposePrometheus = () => tracker.exposePrometheus();
        provider.metrics.startJSONL = (file, o) => tracker.startJSONL(file, o);
        provider.metrics.stopJSONL = () => tracker.stopJSONL();

        // --------- hook: normalize → latency -----------------------------------
        provider.hooks &&
            provider.hooks({
                beforeNormalize: ({ ctx }) => {
                    if (ctx) ctx.__mx = Object.assign(ctx.__mx || {}, { tNorm: _hr() });
                },
                afterNormalize: ({ ctx }) => {
                    if (ctx && ctx.__mx && ctx.__mx.tNorm) {
                        const ms = _nsToMs(_hr() - ctx.__mx.tNorm);
                        base.observe("mail_latency_ms", { phase: "normalize" }, ms);
                    }
                },
            });

        // queue depth + wait-time
        const _qTimes = new Map();
        const _enqueueOrig = provider._enqueue && provider._enqueue.bind(provider);
        if (typeof _enqueueOrig === "function") {
            provider._enqueue = function patchedEnqueue(n, opts) {
                const p = _enqueueOrig(n, opts);
                base.set("mail_queue_depth", {}, (this._q && this._q.length) | 0);
                if (n && n.idempotencyKey) _qTimes.set(n.idempotencyKey, Date.now());
                return p;
            };
        }

        const _dispatchOrig = provider._dispatch && provider._dispatch.bind(provider);
        if (typeof _dispatchOrig === "function") {
            provider._dispatch = async function patchedDispatch(n, ctx) {
                // queue_wait
                const qAt = n && n.idempotencyKey ? _qTimes.get(n.idempotencyKey) : null;
                if (qAt != null) {
                    base.observe("mail_latency_ms", { phase: "queue_wait" }, Date.now() - qAt);
                    _qTimes.delete(n.idempotencyKey);
                }
                // e2e timer begins here as fallback (send() wrapper also records it)
                return await _dispatchOrig(n, ctx);
            };
        }

        // rate gate latency + tokens gauge
        const _rateGateOrig = provider._rateGate && provider._rateGate.bind(provider);
        if (typeof _rateGateOrig === "function") {
            provider._rateGate = async function patchedRateGate() {
                const t = tracker.time("mail_latency_ms", { phase: "rate_gate" });
                try {
                    const out = await _rateGateOrig();
                    return out;
                } finally {
                    base.set("mail_rate_tokens", {}, this._rateState && typeof this._rateState.tokens === "number" ? this._rateState.tokens : 0);
                    t.stop();
                }
            };
        }

        // MIME build latency + bytes (stream-counting)
        const _buildMimeOrig = provider._buildMime && provider._buildMime.bind(provider);
        if (typeof _buildMimeOrig === "function") {
            provider._buildMime = function patchedBuildMime(n, opts) {
                const t = tracker.time("mail_latency_ms", { phase: "mime" });
                let bytes = 0;
                const s = _buildMimeOrig(n, opts);
                if (s && typeof s.on === "function") {
                    s.on("data", (c) => {
                        bytes += c.length | 0;
                    });
                    const done = () => {
                        t.stop();
                        base.inc("mail_bytes_total", { phase: "mime" }, bytes | 0);
                    };
                    s.once("end", done);
                    s.once("error", done);
                } else {
                    t.stop();
                }
                return s;
            };
        }

        // transport timings (HTTP/SMTP)
        const _sendHTTPOrig = provider._sendHTTP && provider._sendHTTP.bind(provider);
        if (typeof _sendHTTPOrig === "function") {
            provider._sendHTTP = async function patchedHTTP(n, ctx) {
                const t = tracker.time("mail_latency_ms", { phase: "http" });
                try {
                    return await _sendHTTPOrig(n, ctx);
                } finally {
                    t.stop();
                }
            };
        }
        const _sendSMTPOrig = provider._sendSMTP && provider._sendSMTP.bind(provider);
        if (typeof _sendSMTPOrig === "function") {
            provider._sendSMTP = async function patchedSMTP(n, ctx) {
                const t = tracker.time("mail_latency_ms", { phase: "smtp" });
                try {
                    return await _sendSMTPOrig(n, ctx);
                } finally {
                    t.stop();
                }
            };
        }

        // retries (classify reason) — Provider emits "retry" with {attempt, code} during backoff. :contentReference[oaicite:1]{index=1}
        provider.on &&
            provider.on("retry", ({ code }) => {
                const reason = _reason(code);
                base.inc("mail_retry_total", { reason }, 1);
            });

        // send outcome & e2e latency — wrap send()
        const _sendOrig = provider.send && provider.send.bind(provider);
        if (typeof _sendOrig === "function") {
            provider.send = function patchedSend(message, cfg) {
                const timer = tracker.time("mail_latency_ms", { phase: "e2e" });
                const p = _sendOrig(message, cfg);
                return Promise.resolve(p).then(
                    (res) => {
                        timer.stop();
                        const status = res && res.status ? String(res.status) : "ok";
                        const outcome = status === "duplicate" ? "duplicate" : status === "ok" || status === "sent" || status === "partial" ? "ok" : "fail";
                        base.inc("mail_send_total", { outcome }, 1);
                        if (outcome === "duplicate") base.inc("mail_idempotency_hits", {}, 1);
                        return res;
                    },
                    (err) => {
                        timer.stop();
                        const outcome = err && (String(err.code) === "ABORT" || String(err.message).toUpperCase().indexOf("ABORT") !== -1) ? "abort" : "fail";
                        base.inc("mail_send_total", { outcome }, 1);
                        throw err;
                    }
                );
            };
        }

        // backpressure (sink drops)
        tracker.on("drop", (ev) => {
            base.inc("mail_backpressure_total", { sink: ev && ev.sink ? String(ev.sink) : "unknown" }, ev && ev.count ? ev.count : 1);
        });

        provider._metricsPluginInstalled = true;
        return tracker;
    }

    // ---------- internals -----------------------------------------------------
    _ctr(name, labels) {
        const key = this._key("counter", name, labels);
        let s = this._series.get(key);
        if (s === undefined) s = this._newSeries("counter", name, labels, key);
        return s;
    }
    _gauge(name, labels) {
        const key = this._key("gauge", name, labels);
        let s = this._series.get(key);
        if (s === undefined) s = this._newSeries("gauge", name, labels, key);
        return s;
    }
    _hist(name, labels) {
        const key = this._key("hist", name, labels);
        let s = this._series.get(key);
        if (s === undefined) s = this._newHist(name, labels, key);
        return s;
    }

    _newSeries(kind, name, labels, key) {
        this._evictIfNeeded();
        const ser = { kind, name, labels: Object.assign({}, this._cfg.labels, labels || {}), labelsStr: _canon(_mergeLabels(this._cfg.labels, labels || {})), value: 0 };
        this._series.set(key, ser);
        this._seriesOrder.push(key);
        return ser;
    }
    _newHist(name, labels, key) {
        this._evictIfNeeded();
        const bounds = this._cfg.buckets.slice(0);
        const buckets = new Array(bounds.length + 1);
        for (let i = 0; i < bounds.length; i++) buckets[i] = { le: bounds[i], n: 0 };
        buckets[buckets.length - 1] = { le: Infinity, n: 0 };
        const ser = {
            kind: "hist",
            name,
            labels: Object.assign({}, this._cfg.labels, labels || {}),
            labelsStr: _canon(_mergeLabels(this._cfg.labels, labels || {})),
            buckets,
            sum: 0,
            count: 0,
            ring: new Float64Array(this._cfg.ringSize),
            ridx: 0,
            rfill: 0,
        };
        this._series.set(key, ser);
        this._seriesOrder.push(key);
        return ser;
    }

    _key(kind, name, labels) {
        const s = String(name || "");
        const ls = _canon(_mergeLabels(this._cfg.labels, labels || {}));
        return kind + "|" + s + "|" + ls;
    }
    _evictIfNeeded() {
        if ((this._series.size | 0) < (this._cfg.maxSeries | 0)) return;
        const victim = this._seriesOrder.shift();
        if (victim !== undefined) {
            this._series.delete(victim);
            this.emit("drop", { sink: "series", reason: "evict", count: 1 });
        }
    }

    _queue(ev) {
        if (!ev) return;
        this._events.push(ev);
        if ((this._events.length | 0) > (this._cfg.maxBuffer | 0)) {
            // drop oldest half
            const drop = (this._events.length | 0) - (this._cfg.maxBuffer | 0);
            this._events.splice(0, drop);
            this.emit("drop", { sink: "jsonl", reason: "buffer", count: drop });
        }
        if (this._flushScheduled === false) {
            this._flushScheduled = true;
            setImmediate(() => this._flush());
        }
    }

    _flush() {
        this._flushScheduled = false;
        const batch = this._events;
        this._events = [];
        if ((batch.length | 0) === 0) return;

        // console sink
        if (this._console.enabled === true) {
            try {
                // minimal pretty print
                for (let i = 0; i < batch.length; i++) {
                    const e = batch[i];
                    /* eslint-disable no-console */
                    console.log(`[mx] ${e.name}{${e.labelsStr}} ${e.type}=${e.val}`);
                }
            } catch (_) {}
        }

        // statsd sink
        if (this._statsd && this._statsd.sock) {
            const sock = this._statsd.sock;
            const host = this._statsd.host;
            const port = this._statsd.port;
            const prefix = this._statsd.prefix;
            try {
                for (let i = 0; i < batch.length; i++) {
                    const e = batch[i];
                    const b = e.type === "c" ? "c" : e.type === "g" ? "g" : "ms";
                    const line = `${prefix}${e.name}:${e.val}|${b}`;
                    sock.send(Buffer.from(line, "utf8"), port, host);
                }
            } catch (_) {
                this.emit("drop", { sink: "statsd", reason: "send", count: batch.length });
            }
        }

        // JSONL sink (batched single append)
        if (this._jsonl && this._jsonl.file) {
            const lines = new Array(batch.length);
            for (let i = 0; i < batch.length; i++) {
                const e = batch[i];
                lines[i] = _safeJSON({ t: e.t, name: e.name, labels: e.labelsStr, type: e.type, v: e.val });
            }
            const payload = Buffer.from(lines.join("\n") + "\n", "utf8");
            try {
                fs.appendFile(this._jsonl.file, payload, (err) => {
                    if (err) this.emit("drop", { sink: "jsonl", reason: "append", count: batch.length });
                });
            } catch (_) {
                this.emit("drop", { sink: "jsonl", reason: "append", count: batch.length });
            }
        }

        // custom sink (best-effort, non-blocking)
        if (this._custom && typeof this._custom.fn === "function") {
            try {
                this._custom.fn(batch, this.snapshot());
            } catch (_) {}
        }
    }
}

// ---------- helpers for plugin ----------------------------------------------
function _reason(code) {
    if (code === 429 || String(code) === "429") return "throttle";
    if (typeof code === "number" && code >= 500) return "5xx";
    const s = String(code || "").toUpperCase();
    if (s.indexOf("ETIMEDOUT") !== -1 || s.indexOf("TIME") !== -1) return "timeout";
    if (s.indexOf("ECONN") !== -1 || s.indexOf("EHOST") !== -1 || s.indexOf("ENET") !== -1) return "network";
    return "backoff";
}
function _percentiles(hist) {
    const n = hist.rfill | 0;
    if (n === 0) return { p50: 0, p90: 0, p95: 0, p99: 0 };
    const arr = new Array(n);
    // copy without allocations in loop
    for (let i = 0; i < n; i++) arr[i] = hist.ring[i];
    arr.sort((a, b) => a - b);
    const pick = (p) => {
        const idx = Math.min(n - 1, Math.max(0, Math.floor((p / 100) * n)));
        return arr[idx];
    };
    return { p50: pick(50), p90: pick(90), p95: pick(95), p99: pick(99) };
}
function _promLabels(obj) {
    if (!_isObj(obj)) return "";
    const ks = Object.keys(obj).sort();
    if (ks.length === 0) return "";
    const parts = [];
    for (let i = 0; i < ks.length; i++) {
        const k = ks[i];
        let v = obj[k];
        if (v == null) continue;
        v = String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        parts.push(`${k}="${v}"`);
    }
    return "{" + parts.join(",") + "}";
}

module.exports = MetricsTracker;


