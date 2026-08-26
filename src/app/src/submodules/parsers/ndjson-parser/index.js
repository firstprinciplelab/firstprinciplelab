
"use strict";

// src/submodules/parsers/ndjson-parser/index.js
// moved import for { Transform, Readable }// moved import for { StringDecoder }


import { Transform, Readable } from "stream";
import { StringDecoder } from "string_decoder";
import { Worker } from "worker_threads";
import { parentPort } from "worker_threads";


/* ---------- typed errors ---------- */
class NDJSONError extends Error {
    constructor(message, code, details) {
        super(message);
        this.name = this.constructor.name;
        this.code = code;
        if (details && typeof details === "object") {
            Object.assign(this, details);
        }
        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, this.constructor);
        }
    }
}
class NDJSONFramingError extends NDJSONError {
    constructor(message = "ndjson_framing_error", details) {
        super(message, "NDJSON_FRAMING", details);
    }
}
class NDJSONSizeLimitError extends NDJSONError {
    constructor(message = "ndjson_size_limit", details) {
        super(message, "NDJSON_SIZE_LIMIT", details);
    }
}
class NDJSONSyntaxError extends NDJSONError {
    constructor(message = "ndjson_syntax_error", details) {
        super(message, "NDJSON_SYNTAX", details);
    }
}
class NDJSONAbortedError extends NDJSONError {
    constructor(message = "ndjson_aborted", details) {
        super(message, "NDJSON_ABORTED", details);
    }
}

/* ---------- small helpers (zero-dep) ---------- */
const RS = "\u001E";
const BOM = "\uFEFF";

function redactedSnippet(str, max = 120) {
    if (!str) return "";
    if (str.length <= max) return str;
    const head = str.slice(0, Math.floor(max / 2));
    const tail = str.slice(-Math.ceil(max / 2));
    return head + "…" + tail;
}
function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* ---------- minimal percentile estimator (P² algorithm) ---------- */
class P2Quantile {
    constructor(p) {
        if (!(p > 0 && p < 1)) throw new Error("P2Quantile p must be in (0,1)");
        this.p = p;
        this._init = [];
        this.q = null; // heights
        this.n = null; // positions
        this.np = null; // desired positions
        this.pv = [0, p / 2, p, (1 + p) / 2, 1];
        this.count = 0;
    }
    push(x) {
        this.count++;
        if (this._init) {
            this._init.push(x);
            if (this._init.length < 5) return;
            this._init.sort((a, b) => a - b);
            this.q = this._init.slice(0, 5);
            this.n = [1, 2, 3, 4, 5];
            // desired positions after 5 samples
            this.np = this.pv.map((v) => 1 + (this._init.length - 1) * v);
            this._init = null;
            return;
        }

        let k;
        if (x < this.q[0]) {
            this.q[0] = x;
            k = 0;
        } else if (x >= this.q[4]) {
            this.q[4] = x;
            k = 3;
        } else {
            for (k = 0; k < 4; k++) {
                if (x < this.q[k + 1]) break;
            }
        }
        for (let i = k + 1; i < 5; i++) this.n[i] += 1;
        for (let i = 0; i < 5; i++) this.np[i] += this.pv[i];

        for (let i = 1; i <= 3; i++) {
            const d = this.np[i] - this.n[i];
            const s = d >= 1 ? 1 : d <= -1 ? -1 : 0;
            if (s !== 0) {
                const qs = this.q,
                    ns = this.n;
                const qip = qs[i] + (s / (ns[i + 1] - ns[i - 1])) * (((ns[i] - ns[i - 1] + s) * (qs[i + 1] - qs[i])) / (ns[i + 1] - ns[i]) + ((ns[i + 1] - ns[i] - s) * (qs[i] - qs[i - 1])) / (ns[i] - ns[i - 1]));
                if (qip > qs[i - 1] && qip < qs[i + 1]) {
                    qs[i] = qip;
                } else {
                    qs[i] = qs[i] + (s * (qs[i + s] - qs[i])) / (ns[i + s] - ns[i]);
                }
                ns[i] += s;
            }
        }
    }
    value() {
        if (this._init && this._init.length > 0) {
            const arr = this._init.slice().sort((a, b) => a - b);
            const idx = Math.min(arr.length - 1, Math.max(0, Math.floor((arr.length - 1) * this.p + 0.5)));
            return arr[idx];
        }
        return this.q ? this.q[2] : undefined;
    }
}

function estimateDepth(str) {
    let depth = 0,
        maxDepth = 0,
        inStr = false,
        esc = false;
    for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (inStr) {
            if (esc) {
                esc = false;
            } else if (ch === "\\") {
                esc = true;
            } else if (ch === '"') {
                inStr = false;
            }
        } else {
            if (ch === '"') inStr = true;
            else if (ch === "{" || ch === "[") {
                depth++;
                if (depth > maxDepth) maxDepth = depth;
            } else if (ch === "}" || ch === "]") {
                if (depth > 0) depth--;
            }
        }
    }
    return maxDepth;
}

/* defaults tuned for safety + compatibility */
const DEFAULTS = {
    mode: "compat", // compat keeps prior behavior (skip blanks), strict disallows blanks/comments
    delimiter: "\n", // '\n' | '\r\n' | '\r' | RS (JSON Text Sequences)
    maxLineBytes: 1 << 20, // 1 MiB per line
    maxObjects: Infinity,
    validateUtf8: true, // StringDecoder to avoid split multibyte
    reviver: undefined,
    signal: undefined,
    errorPolicy: "stop", // 'stop' | 'skip'
    maxErrors: 1,
    maxDepth: undefined, // best-effort pre-parse guard
    bom: true, // strip BOM once
    yieldEveryLines: 500, // cooperative scheduling (lines)
    yieldEveryBytes: 1 << 20, // cooperative scheduling (bytes)
    highWaterMarkLines: 1000, // parser-side queue watermarks for upstream pause/resume
    highWaterMarkBytes: 4 << 20, // 4 MiB,
    // perf / DX knobs (cheap by default)
    trace: false,
    traceLimit: 128,
    emitLineEvent: false, // don't emit 'line' unless asked (or there's a listener)
    metricsSample: 32, // 1 out of N lines measured (0 disables)
    offloadParse: "auto", // 'never' | 'auto' | 'always'
    offloadMinBytes: 64 << 10, // >=64KiB → offload JSON.parse to worker (auto mode)

    route: undefined,
    tenant: undefined,
};

class NDJSONParser extends Transform {
    constructor(options = {}) {
        // Keep objectMode for parsed objects out; writable is byte-oriented.
        super({ readableObjectMode: true, decodeStrings: true });

        // Public-ish config (stable snapshot)
        this.cfg = Object.assign({}, DEFAULTS, options || {});
        if (this.cfg.delimiter === "\r\n" || this.cfg.delimiter === "\r") {
            // Normalize to '\n' but remember user intent for diagnostics
            this._declaredDelimiter = this.cfg.delimiter;
            this.cfg.delimiter = "\n";
        } else {
            this._declaredDelimiter = this.cfg.delimiter;
        }

        // UTF-8 decoder to avoid splitting multi-byte across chunk boundaries
        this._decoder = new StringDecoder("utf8");
        this._buffer = ""; // string buffer for partial line
        this._rsMode = this.cfg.delimiter === RS;
        this._sawBOM = false;
        // Developer/perf knobs
        this._metricsSample = (this.cfg.metricsSample | 0) >>> 0;
        this._emitLine = !!this.cfg.emitLineEvent;

        // Trace gating
        this._traceEnabled = !!this.cfg.trace;
        this._traceLimit = this.cfg.traceLimit | 0 || 0;
        this._trace = this._traceLimit > 0 ? [] : null;

        // Replace array queue with ring buffer (power-of-two; no shift() churn)
        this._q = new Array(1024);
        this._qmask = this._q.length - 1;
        this._qh = 0; // head index
        this._qt = 0; // tail index
        this._qlen = 0; // logical length

        // Worker offload (lazy)
        this._worker = null;
        this._globCache = new Map(); // string glob → compiled RegExp

        this._wseq = 0;
        this._wpending = null;

        // Ensure worker terminates with stream
        this.once("close", () => {
            if (this._worker) {
                try {
                    this._worker.terminate();
                } catch (_) {}
                this._worker = null;
                this._wpending && this._wpending.clear();
            }
        });

        // Cooperative scheduling counters
        this._yieldLinesSince = 0;
        this._yieldBytesSince = 0;

        // Back-pressure controls (parser-managed queue, independent of Stream internals)
        this._lineQueue = []; // array of { s, bytes }
        this._queueBytes = 0;
        this._upstream = null;
        this._pausedUpstream = false;

        // Async pump state
        this._pumping = false;
        this._pumpingPromise = null;
        this._ended = false;
        this._flushCallbacks = [];

        // Metrics & diagnostics
        this._lineNo = 0; // 1-based when reported
        this._objects = 0;
        this._bytesIn = 0;
        this._bytesOut = 0; // approx, based on line sizes
        this._errors = 0;
        this._backpressureEvents = 0;
        this._parseUs_sum = 0; // total microseconds
        this._parseUs_n = 0; // count
        // minimal percentile estimators (P² algorithm)
        this._q50 = new P2Quantile(0.5);
        this._q95 = new P2Quantile(0.95);
        this._q99 = new P2Quantile(0.99);

        // this._trace = [];
        // this._traceLimit = 256;
        // replaced above by gated trace fields

        // Hooks & plugins
        this._hooks = {
            beforeChunk: [],
            afterChunk: [],
            beforeLine: [],
            afterLine: [],
            beforeParse: [],
            afterParse: [],
            onError: [],
            onEnd: [],
        };

        // Abort (signal or manual)
        this._aborted = false;
        if (this.cfg.signal && typeof this.cfg.signal === "object") {
            this._bindSignal(this.cfg.signal);
        }
    }

    /* ------------------------ public helpers ------------------------ */

    abort(reason = "aborted") {
        if (this._aborted) return;
        this._aborted = true;
        const err = new NDJSONAbortedError("ndjson_aborted", {
            reason,
            line: this._lineNo + 1,
            offset: this._bytesIn,
        });
        this._appendTrace({ ev: "abort", reason });
        this.destroy(err);
    }

    use(plugin, opts = {}) {
        const descriptor = typeof plugin === "function" ? plugin(this, opts) : plugin;
        if (!descriptor) return this;
        const hooks = descriptor.hooks || descriptor || {};
        const order = typeof opts.order === "number" ? opts.order : 0;
        const namespace = typeof opts.namespace === "string" ? opts.namespace : undefined;
        const baseWhen = typeof (descriptor.when || opts.when) === "function" ? descriptor.when || opts.when : undefined;
        const baseEnableFor = descriptor.enableFor || opts.enableFor;
        const baseDisableFor = descriptor.disableFor || opts.disableFor;

        for (const name of Object.keys(this._hooks)) {
            const spec = hooks[name];
            if (!spec) continue;
            let fn, when, enableFor, disableFor;
            if (typeof spec === "function") {
                fn = spec;
            } else if (spec && typeof spec.fn === "function") {
                fn = spec.fn;
                when = spec.when;
                enableFor = spec.enableFor;
                disableFor = spec.disableFor;
            }
            if (typeof fn === "function") {
                this._hooks[name].push({
                    order,
                    namespace,
                    fn,
                    when: when || baseWhen,
                    enableFor: enableFor || baseEnableFor,
                    disableFor: disableFor || baseDisableFor,
                });
            }
        }

        for (const name of Object.keys(this._hooks)) {
            this._hooks[name].sort((a, b) => a.order - b.order);
        }
        return this;
    }

    stats() {
        const avgUs = this._parseUs_n ? Math.round(this._parseUs_sum / this._parseUs_n) : 0;
        const p50 = Math.round(this._q50.value() || 0);
        const p95 = Math.round(this._q95.value() || 0);
        const p99 = Math.round(this._q99.value() || 0);

        return {
            lines: this._lineNo,
            objects: this._objects,
            bytesIn: this._bytesIn,
            bytesOut: this._bytesOut,
            errors: this._errors,
            backpressure: this._backpressureEvents,
            parse_us_avg: avgUs,
            parse_us_p50: p50,
            parse_us_p95: p95,
            parse_us_p99: p99,

            queue: { lines: this._qlen, bytes: this._queueBytes },

            watermarks: { lines: this.cfg.highWaterMarkLines, bytes: this.cfg.highWaterMarkBytes },
            delimiter: this._rsMode ? RS : "\n",
            declaredDelimiter: this._declaredDelimiter,
        };
    }

    explain() {
        return {
            cfg: {
                mode: this.cfg.mode,
                delimiter: this._declaredDelimiter,
                rsMode: this._rsMode,
                maxLineBytes: this.cfg.maxLineBytes,
                maxObjects: this.cfg.maxObjects,
                errorPolicy: this.cfg.errorPolicy,
            },
            stats: this.stats(),
            trace: this._trace ? this._trace.slice() : [],
        };
    }

    asAsyncIterator() {
        // Stable async iterator for req.ndjson.next()
        if (!this._iter) this._iter = this[Symbol.asyncIterator]();
        return this._iter;
    }

    /* ------------------------ static helpers ------------------------ */

    static parseStream(readable, options) {
        const parser = new NDJSONParser(options);
        parser._attachUpstream(readable);
        readable.on("aborted", () => parser.abort("upstream_aborted"));
        readable.pipe(parser);
        return parser; // Transform is already AsyncIterable
    }

    static middleware(options = {}) {
        // Express-compatible middleware
        return function ndjsonMiddleware(req, res, next) {
            const header = String((req.headers && req.headers["content-type"]) || "").toLowerCase();
            const ct = header.split(";", 1)[0].trim();
            const wantsRS = options.delimiter === RS || ct === "application/json-seq";
            const routeHint = (options && options.route) || (req.route && (req.route.path || req.route)) || req.originalUrl || req.url;

            const tenantHint = (options && options.tenant) || (req.headers && (req.headers["x-tenant-id"] || req.headers["x-tenant"] || req.headers["x-tenantid"]));

            const parser = new NDJSONParser(
                Object.assign({}, options, {
                    delimiter: wantsRS ? RS : options.delimiter || "\n",
                    signal: undefined, // express doesn't expose AbortSignal; handle with 'aborted'
                    route: routeHint,
                    tenant: tenantHint,
                })
            );

            parser._attachUpstream(req);
            req.on("aborted", () => parser.abort("request_aborted"));
            req.pipe(parser);
            // Expose AsyncIterable on req
            req.ndjson = parser;
            // Optional convenience: req.ndjson.next()
            req.ndjson.next = () => parser.asAsyncIterator().next();
            next();
        };
    }

    /* ------------------------ stream internals ------------------------ */

    _bindSignal(signal) {
        if (signal.aborted) {
            this.abort("signal_already_aborted");
            return;
        }
        this._abortListener = () => this.abort("signal_aborted");
        try {
            signal.addEventListener("abort", this._abortListener, { once: true });
        } catch {
            // Older nodes: ignore if AddEventListener not present
            if (typeof signal.on === "function") signal.on("abort", this._abortListener);
        }
    }

    _attachUpstream(readable) {
        if (readable && typeof readable.pause === "function" && typeof readable.resume === "function") {
            this._upstream = readable;
        }
    }

    _queueLength() {
        return this._qlen;
    }
    _qPush(item) {
        if (this._qlen === this._q.length) {
            const old = this._q;
            const n = old.length << 1;
            const neo = new Array(n);
            for (let i = 0; i < this._qlen; i++) neo[i] = old[(this._qh + i) & (old.length - 1)];
            this._q = neo;
            this._qh = 0;
            this._qt = this._qlen;
            this._qmask = n - 1;
        }
        this._q[this._qt] = item;
        this._qt = (this._qt + 1) & this._qmask;
        this._qlen++;
    }
    _qShift() {
        if (this._qlen === 0) return null;
        const it = this._q[this._qh];
        this._q[this._qh] = null;
        this._qh = (this._qh + 1) & this._qmask;
        this._qlen--;
        return it;
    }

    _maybePauseUpstream() {
        if (!this._upstream || this._pausedUpstream) return;
        if (this._qlen >= this.cfg.highWaterMarkLines || this._queueBytes >= this.cfg.highWaterMarkBytes) {
            this._upstream.pause();
            this._pausedUpstream = true;
            this._backpressureEvents++;
            this._appendTrace({ ev: "pause_upstream", lines: this._lineQueue.length, bytes: this._queueBytes });
        }
    }

    _maybeResumeUpstream() {
        if (!this._upstream || !this._pausedUpstream) return;
        const lwLines = Math.max(1, (this.cfg.highWaterMarkLines / 2) | 0);
        const lwBytes = Math.max(1024, (this.cfg.highWaterMarkBytes / 2) | 0);
        if (this._qlen <= lwLines && this._queueBytes <= lwBytes) {
            this._upstream.resume();
            this._pausedUpstream = false;
            this._appendTrace({ ev: "resume_upstream", lines: this._lineQueue.length, bytes: this._queueBytes });
        }
    }

    _appendTrace(evt) {
        if (!this._traceEnabled || this._traceLimit === 0) return;
        if (this._trace.length >= this._traceLimit) this._trace.shift();
        this._trace.push(Object.assign({ t: Date.now() }, evt));
    }

    _ctx() {
        return {
            line: this._lineNo + 1,
            objects: this._objects,
            bytesIn: this._bytesIn,
            bytesOut: this._bytesOut,
            queueLines: this._lineQueue.length,
            queueBytes: this._queueBytes,
            delimiter: this._rsMode ? RS : "\n",
            route: this.cfg.route,
            tenant: this.cfg.tenant,
        };
    }

    _shouldRunHook(h, ctx) {
        if (!h) return false;
        if (typeof h.when === "function") {
            try {
                if (h.when(ctx) === false) return false;
            } catch {
                return false;
            }
        }
        if (h.enableFor && h.enableFor.routes && !this._anyMatch(ctx.route, h.enableFor.routes)) return false;
        if (h.enableFor && h.enableFor.tenants && !this._anyMatch(String(ctx.tenant || ""), h.enableFor.tenants)) return false;
        if (h.disableFor && h.disableFor.routes && this._anyMatch(ctx.route, h.disableFor.routes)) return false;
        if (h.disableFor && h.disableFor.tenants && this._anyMatch(String(ctx.tenant || ""), h.disableFor.tenants)) return false;
        return true;
    }

    _anyMatch(val, rules) {
        if (val == null) return false;
        const s = String(val);
        for (const r of rules || []) {
            if (r == null) continue;
            if (typeof r === "string") {
                if (r === s) return true;
                if (r.indexOf("*") !== -1) {
                    let re = this._globCache.get(r);
                    if (!re) {
                        re = new RegExp("^" + escapeRegex(r).replace(/\\\*/g, ".*") + "$");
                        this._globCache.set(r, re);
                    }
                    if (re.test(s)) return true;
                }
            } else if (r && typeof r.test === "function") {
                try {
                    if (r.test(s)) return true;
                } catch {}
            }
        }
        return false;
    }

    _enqueueLine(s) {
        // Strict mode: we only validate size here; blank/comment policy handled in pump
        const bytes = Buffer.byteLength(s, "utf8");
        if (bytes > this.cfg.maxLineBytes) {
            const err = new NDJSONSizeLimitError("line_exceeds_maxLineBytes", {
                line: this._lineNo + 1,
                limit: this.cfg.maxLineBytes,
                size: bytes,
                snippet: redactedSnippet(s),
                delimiter: this._rsMode ? RS : "\n",
            });
            this._handleErrorPolicy(err);
            return;
        }
        this._qPush({ s, bytes });

        this._queueBytes += bytes;
        this._maybePauseUpstream();
    }

    _ensurePumping() {
        if (this._pumping) return;
        this._pumping = true;
        this._pumpingPromise = this._pump()
            .catch((err) => this._handleErrorPolicy(err))
            .finally(() => {
                this._pumping = false;
                this._pumpingPromise = null;
                this._maybeResumeUpstream();
                if (this._ended && this._qlen === 0) {
                    const cbs = this._flushCallbacks.splice(0);
                    for (const cb of cbs) cb();
                    this._runHooks("onEnd", this._ctx()).catch(() => {});
                    this._appendTrace({ ev: "end" });
                }
            });
    }

    // async _pump() {
    //     while (this._lineQueue.length > 0) {
    //         const { s: rawLine, bytes } = this._lineQueue.shift();
    //         this._queueBytes -= bytes;
    //         this._lineNo++;

    async _pump() {
        while (this._qlen > 0) {
            const item = this._qShift();
            if (!item) break;
            const { s: rawLine, bytes } = item;

            // Emit raw line event (compat w/ requested "line" event)
            // this.emit("line", rawLine, this._lineNo);
            // Emit 'line' only when asked to (or listener exists)
            if (this._emitLine || this.listenerCount("line") > 0) {
                this.emit("line", rawLine, this._lineNo);
            }

            await this._runHooks("beforeLine", rawLine, this._lineNo, this._ctx());

            // Fast blank/comment check (leading whitespace only)
            let i = 0,
                L = rawLine.length;
            for (; i < L; i++) {
                const c = rawLine.charCodeAt(i);
                if (c !== 32 && c !== 9 && c !== 13 && c !== 10) break;
            }
            if (i >= L) {
                if (this.cfg.mode === "strict") {
                    const err = new NDJSONFramingError("empty_line_not_allowed", {
                        line: this._lineNo,
                        snippet: "",
                        delimiter: this._rsMode ? RS : "\n",
                    });
                    this._handleErrorPolicy(err);
                }
                await this._afterLineHook(rawLine);
                await this._maybeYield(bytes);
                continue;
            }
            if (this.cfg.mode !== "strict") {
                const c0 = rawLine.charCodeAt(i);
                if (c0 === 35 /*#*/ || (c0 === 47 /*/*/ && i + 1 < L && rawLine.charCodeAt(i + 1) === 47) /*/*/) {
                    await this._afterLineHook(rawLine);
                    await this._maybeYield(bytes);
                    continue;
                }
            }

            // Guard on depth (best-effort)
            if (typeof this.cfg.maxDepth === "number") {
                const depth = estimateDepth(rawLine);
                if (depth > this.cfg.maxDepth) {
                    const err = new NDJSONSizeLimitError("max_depth_exceeded", {
                        line: this._lineNo,
                        depth,
                        maxDepth: this.cfg.maxDepth,
                        snippet: redactedSnippet(rawLine),
                    });
                    this._handleErrorPolicy(err);
                    await this._afterLineHook(rawLine);
                    await this._maybeYield(bytes);
                    continue;
                }
            }

            await this._runHooks("beforeParse", rawLine, this._ctx());

            // Parse (optionally offloaded) + sampled timing
            let t0,
                doMeasure = this._metricsSample > 0 ? this._lineNo % this._metricsSample === 0 : false;
            if (doMeasure) t0 = process.hrtime.bigint();

            let obj;
            try {
                if (this._shouldOffload(bytes)) {
                    obj = await this._parseJSONOffloaded(rawLine);
                } else {
                    obj = JSON.parse(rawLine, this.cfg.reviver);
                }
            } catch (e) {
                const m = /position\s+(\d+)/.exec(String((e && e.message) || ""));
                const col = m ? parseInt(m[1], 10) + 1 : undefined;
                const err = new NDJSONSyntaxError("json_parse_error", {
                    line: this._lineNo,
                    column: col,
                    snippet: redactedSnippet(rawLine),
                });
                this._handleErrorPolicy(err);
                await this._afterLineHook(rawLine);
                await this._maybeYield(bytes);
                continue;
            }

            if (doMeasure) {
                const durUs = Number(process.hrtime.bigint() - t0) / 1000;
                this._parseUs_sum += durUs;
                this._parseUs_n++;
                this._q50.push(durUs);
                this._q95.push(durUs);
                this._q99.push(durUs);
            }

            // afterParse transforms (sync/async, last-writer-wins if returns value)
            let transformed = obj;
            const out = await this._runHooksTransform("afterParse", transformed, this._ctx());
            if (out !== undefined) transformed = out;

            // Enforce maxObjects *before* pushing next one
            if (this._objects >= this.cfg.maxObjects) {
                const err = new NDJSONSizeLimitError("max_objects_exceeded", {
                    line: this._lineNo,
                    objects: this._objects,
                    limit: this.cfg.maxObjects,
                });
                this._handleErrorPolicy(err);
                await this._afterLineHook(rawLine);
                await this._maybeYield(bytes);
                continue;
            }

            // Emit parsed object (also fires standard 'data' event)
            this.emit("object", transformed);
            this.push(transformed);
            this._objects++;
            this._bytesOut += bytes;

            await this._afterLineHook(rawLine);
            await this._maybeYield(bytes);

            if (this._aborted) break;
        }
    }

    async _maybeYield(bytes) {
        this._yieldLinesSince++;
        this._yieldBytesSince += bytes;
        if (this._yieldLinesSince >= this.cfg.yieldEveryLines || this._yieldBytesSince >= this.cfg.yieldEveryBytes) {
            await new Promise((r) => setImmediate(r));
            this._yieldLinesSince = 0;
            this._yieldBytesSince = 0;
        }
    }

    async _afterLineHook(line) {
        await this._runHooks("afterLine", line, this._lineNo, this._ctx());
    }

    async _runHooks(name, ...args) {
        const arr = this._hooks[name];
        if (!arr || arr.length === 0) return;
        const ctx = args[args.length - 1] || this._ctx();
        for (const h of arr) {
            if (!this._shouldRunHook(h, ctx)) continue;
            try {
                const ret = h.fn(...args);
                if (ret && typeof ret.then === "function") await ret;
            } catch (err) {
                this._handleErrorPolicy(
                    new NDJSONError("hook_error", name === "onError" ? "NDJSON_HOOK_ERROR_LOOP" : "NDJSON_HOOK_ERROR", {
                        hook: name,
                        original: String((err && err.message) || err),
                    })
                );
            }
        }
    }

    async _runHooksTransform(name, value, ...rest) {
        const arr = this._hooks[name];
        if (!arr || arr.length === 0) return undefined;
        let out = value;
        for (const h of arr) {
            if (!this._shouldRunHook(h, rest[rest.length - 1] || this._ctx())) continue;
            try {
                const ret = h.fn(out, ...rest);
                out = ret && typeof ret.then === "function" ? await ret : ret !== undefined ? ret : out;
            } catch (err) {
                this._handleErrorPolicy(
                    new NDJSONError("hook_transform_error", "NDJSON_HOOK_ERROR", {
                        hook: name,
                        original: String((err && err.message) || err),
                    })
                );
            }
        }

        return out;
    }

    _shouldOffload(bytes) {
        if (this.cfg.offloadParse === "never") return false;
        if (this.cfg.offloadParse === "always") return this.cfg.reviver == null; // can't send functions
        if (this.cfg.reviver != null) return false; // reviver not transferable
        return bytes >= (this.cfg.offloadMinBytes | 0);
    }
    _ensureWorker() {
        if (this._worker) return;
       // moved import for { Worker }
        const code = `
            "use strict";
           // moved import for { parentPort }
            parentPort.on("message", ({ id, line }) => {
                try {
                    const val = JSON.parse(line);
                    parentPort.postMessage({ id, ok:1, value: val });
                } catch (err) {
                    parentPort.postMessage({ id, ok:0, err: (err && err.message) ? err.message : String(err) });
                }
            });
        `;
        this._worker = new Worker(code, { eval: true });
        this._wpending = new Map();
        this._worker.on("message", (m) => {
            const h = this._wpending.get(m.id);
            if (!h) return;
            this._wpending.delete(m.id);
            if (m.ok) h.resolve(m.value);
            else h.reject(new Error(m.err));
        });
        this._worker.on("error", (err) => {
            for (const h of this._wpending.values()) h.reject(err);
            this._wpending.clear();
            this._worker = null;
        });
        this._worker.on("exit", () => {
            for (const h of this._wpending.values()) h.reject(new Error("worker_exit"));
            this._wpending.clear();
            this._worker = null;
        });
    }
    _parseJSONOffloaded(line) {
        this._ensureWorker();
        const id = ++this._wseq;
        return new Promise((resolve, reject) => {
            this._wpending.set(id, { resolve, reject });
            this._worker.postMessage({ id, line });
        });
    }

    _handleErrorPolicy(err) {
        this._errors++;
        this._appendTrace({ ev: "error", code: err && err.code, line: err && err.line });
        // onError hooks (best-effort)
        this._runHooks("onError", err, this._ctx()).catch(() => {});
        this.emit("error", err);
        if (this.cfg.errorPolicy === "skip") {
            if (typeof this.cfg.maxErrors === "number" && this._errors >= this.cfg.maxErrors) {
                this.destroy(err);
            }
            return;
        }
        // default: stop
        this.destroy(err);
    }

    _trimTrailingNL(s) {
        let end = s.length;
        while (end > 0) {
            const c = s.charCodeAt(end - 1);
            if (c === 10 || c === 13) end--;
            else break;
        }
        return end === s.length ? s : s.slice(0, end);
    }
    _feedLfCr(decoded) {
        // Merge with tail and scan once; treat CR, LF, CRLF as line breaks
        let s = this._buffer + decoded;
        let start = 0;
        for (let i = 0, n = s.length; i < n; i++) {
            const c = s.charCodeAt(i);
            if (c === 10 /*\n*/ || c === 13 /*\r*/) {
                // slice [start, i) without allocating an array
                this._enqueueLine(s.slice(start, i));
                // coalesce CRLF
                if (c === 13 && i + 1 < n && s.charCodeAt(i + 1) === 10) i++;
                start = i + 1;
            }
        }
        this._buffer = s.slice(start);
    }
    _feedRS(decoded) {
        let s = this._buffer + decoded;
        let idx = s.indexOf(RS);
        if (idx === -1) {
            this._buffer = s;
            return;
        }
        // head (preface)
        const head = s.slice(0, idx);
        if (head && head.trim() !== "") this._enqueueLine(this._trimTrailingNL(head));
        let start = idx + RS.length;
        while (true) {
            idx = s.indexOf(RS, start);
            if (idx === -1) break;
            const rec = this._trimTrailingNL(s.slice(start, idx));
            this._enqueueLine(rec);
            start = idx + RS.length;
        }
        this._buffer = s.slice(start);
    }

    _transform(chunk, encoding, callback) {
        try {
            if (typeof chunk === "string") {
                chunk = Buffer.from(chunk, encoding || "utf8");
            }
            this._bytesIn += chunk.length;
            this._appendTrace({ ev: "chunk", bytes: chunk.length });

            // Hooks around chunk (non-blocking, metrics-friendly)
            try {
                this._runHooks("beforeChunk", chunk, this._ctx());
            } catch {}

            // Decode UTF-8 safely
            let decoded = this._decoder.write(chunk);
            if (!this._sawBOM && this.cfg.bom && decoded.startsWith(BOM)) {
                decoded = decoded.slice(1);
                this._sawBOM = true;
            }

            if (this._rsMode) {
                this._feedRS(decoded);
            } else {
                this._feedLfCr(decoded);
            }

            // Enforce maxLineBytes on partial (slow-loris guard)
            const partialBytes = Buffer.byteLength(this._buffer, "utf8");
            if (partialBytes > this.cfg.maxLineBytes) {
                const err = new NDJSONSizeLimitError("partial_line_exceeds_maxLineBytes", {
                    line: this._lineNo + 1,
                    size: partialBytes,
                    limit: this.cfg.maxLineBytes,
                    snippet: redactedSnippet(this._buffer),
                });
                this._handleErrorPolicy(err);
                return; // destroy() already scheduled
            }

            // Continue pumping asynchronously
            this._ensurePumping();

            try {
                // this._runHooks("afterChunk", { queued: this._lineQueue.length }, this._ctx());
                this._runHooks("afterChunk", { queued: this._qlen }, this._ctx());
            } catch {}
            callback();
        } catch (err) {
            callback(err);
        }
    }

    _flush(callback) {
        try {
            const tail = this._decoder.end();
            if (tail) {
                let t = tail;
                if (!this._sawBOM && this.cfg.bom && t.startsWith(BOM)) {
                    t = t.slice(1);
                    this._sawBOM = true;
                }

                if (this._rsMode) {
                    this._feedRS(t);
                } else {
                    this._feedLfCr(t);
                }
            }

            // Finish last partial line if present (strict vs compat behavior)
            // if (this._buffer && this._buffer.trim().length > 0) {
            if (this._buffer && this._buffer.trim().length > 0) {
                // unchanged; strict/compat handled in _pump

                this._enqueueLine(this._buffer);
                this._buffer = "";
            }

            this._ended = true;
            // Wait for pump to drain before final callback
            if (this._pumping) {
                this._flushCallbacks.push(callback);
                return;
            }
            callback();
        } catch (err) {
            callback(err);
        }
    }

    /* ------------------------ expose error classes on class ------------------------ */
    static get errors() {
        return { NDJSONError, NDJSONFramingError, NDJSONSizeLimitError, NDJSONSyntaxError, NDJSONAbortedError };
    }
}

/* ------------------------ companion writer (symmetry) ------------------------ */
class NDJSONWriter {
    constructor(options = {}) {
        this.delimiter = options.delimiter === RS ? RS : options.delimiter || "\n";
    }
    write(object) {
        const s = JSON.stringify(object);
        if (this.delimiter === RS) {
            // RFC 7464 suggests RS + JSON + LF
            return Buffer.from(RS + s + "\n", "utf8");
        }
        return Buffer.from(s + this.delimiter, "utf8");
    }
    static write(object, options) {
        return new NDJSONWriter(options).write(object);
    }
    static async *stream(asyncIterable, options) {
        const w = new NDJSONWriter(options);
        for await (const obj of asyncIterable) {
            yield w.write(obj);
        }
    }

    static sseHeaders(res, headers) {
        if (!res.headersSent) {
            res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
            res.setHeader("Cache-Control", "no-cache, no-transform");
            res.setHeader("Connection", "keep-alive");
            res.setHeader("X-Accel-Buffering", "no");
            if (headers && typeof headers === "object") {
                for (const k of Object.keys(headers)) res.setHeader(k, headers[k]);
            }
        }
    }

    static sseFrame(data, opts = {}) {
        const lines = [];
        if (opts.event) lines.push(`event: ${String(opts.event)}`);
        if (opts.id != null) lines.push(`id: ${String(opts.id)}`);
        if (opts.retry != null) lines.push(`retry: ${Number(opts.retry) | 0}`);
        const s = typeof data === "string" ? data : JSON.stringify(data);
        const payloadLines = String(s).split(/\r\n|\r|\n/);
        for (const pl of payloadLines) lines.push(`data: ${pl}`);
        lines.push("");
        return Buffer.from(lines.join("\n") + "\n");
    }

    static async *sseStream(asyncIterable, options = {}) {
        const it = asyncIterable[Symbol.asyncIterator]();
        const keepAliveMs = options.keepAliveMs || 15000;
        const comment = options.keepAliveComment || "ka";
        const signal = options.signal;

        let nextPromise = it.next();

        const kaToken = { __ka: true };
        function startTimer() {
            if (!keepAliveMs) return null;
            let to;
            const p = new Promise((resolve) => {
                to = setTimeout(() => resolve(kaToken), keepAliveMs);
                if (to && typeof to.unref === "function") to.unref();
            });
            p._to = to;
            return p;
        }

        while (true) {
            if (signal && signal.aborted) break;
            const kaP = startTimer();
            const res = kaP ? await Promise.race([nextPromise, kaP]) : await nextPromise;
            if (kaP && kaP._to) clearTimeout(kaP._to);

            if (res === kaToken) {
                yield Buffer.from(`:${comment}\n\n`);
                continue;
            }

            if (res.done) break;
            yield NDJSONWriter.sseFrame(res.value, options);
            nextPromise = it.next();
        }
    }

    static sseStart(res, options = {}) {
        NDJSONWriter.sseHeaders(res, options.headers);
        if (options.retry != null) {
            res.write(Buffer.from(`retry: ${Number(options.retry) | 0}\n\n`));
        }
        let to = null;
        const keepAliveMs = options.keepAliveMs || 15000;
        const comment = options.keepAliveComment || "ka";

        function schedule() {
            if (!keepAliveMs) return;
            to = setInterval(() => {
                res.write(Buffer.from(`:${comment}\n\n`));
            }, keepAliveMs);
            if (to && typeof to.unref === "function") to.unref();
        }
        schedule();

        return {
            send(obj, opts) {
                res.write(NDJSONWriter.sseFrame(obj, Object.assign({ retry: options.retry }, opts)));
            },
            comment(text = comment) {
                res.write(Buffer.from(`:${text}\n\n`));
            },

            event(ev, obj, opts) {
                res.write(NDJSONWriter.sseFrame(obj, Object.assign({ event: ev, retry: options.retry }, opts)));
            },

            close() {
                if (to) clearInterval(to);
                res.end();
            },
        };
    }
}

/* ------------------------ attach helpers to class (preserve default export) ------------------------ */
NDJSONParser.NDJSONWriter = NDJSONWriter;
NDJSONParser.RS = RS;
NDJSONParser.DEFAULTS = DEFAULTS;
//NDJSONParser.errors = NDJSONParser.errors; // getter exposure

export default NDJSONParser;

export { NDJSONWriter, RS, DEFAULTS };
