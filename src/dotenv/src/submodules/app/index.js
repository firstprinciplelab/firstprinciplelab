
"use strict";
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import crypto from "crypto";
import fs from "fs";
import path from "path";
import http from "http";
import https from "https";
import MetricsRegistry from "../metrics-registry/index.js";
import DecryptorRegistry from "../decryptor-registry/index.js";
import next from "../dotenv/index.js";
import { pipeline } from "stream/promises";
import { createReadStream, createWriteStream } from "fs";
import { Readable, Transform } from "stream";
import { createConfigSnapshot, diffSnapshots, commitSnapshotToProcessEnv } from "../snapshot/index.js";
import { validateEnterprisePolicy } from "../policy/index.js";
import { maskConfig as redactConfig, redactDiagnostic } from "../redact/index.js";
import { enforceRemoteSourcePolicy, enforceRemoteResponseLimit } from "../remote-policy/index.js";
import Expander from "../expander/index.js";
import { createSourcePlan, mergeLayerMaps, overlayProcessEnvironment, sourcePlanAcceptsEvent, summarizeSourcePlan } from "../source-plan/index.js";


// src/submodules/app/index.js
// moved import for crypto// moved import for fs// moved import for path// moved import for http// moved import for https// moved import for { pipeline }// moved import for { createReadStream, createWriteStream }
const fsPromises = fs.promises;// moved import for { Readable, Transform }
// moved import for MetricsRegistry// moved import for DecryptorRegistry

const defaultLogger = {
    info: (msg, meta = {}) => console.log(JSON.stringify({ level: "info", message: msg, timestamp: new Date().toISOString(), ...meta })),
    error: (msg, meta = {}) => console.error(JSON.stringify({ level: "error", message: msg, timestamp: new Date().toISOString(), ...meta })),
    warn: (msg, meta = {}) => console.warn(JSON.stringify({ level: "warn", message: msg, timestamp: new Date().toISOString(), ...meta })),
};

const decryptors = new DecryptorRegistry();
// Default AES decryptor
decryptors.register("aes", async (data, opts) => {
    const algorithm = opts.algorithm || "aes-256-cbc";
    const key = Buffer.from(opts.key, "utf8");
    if (key.length !== 32 && algorithm.includes("256")) throw new Error("AES-256 requires 32-byte key");
    let iv, ct;
    if (opts.iv) {
        iv = Buffer.from(opts.iv, "hex");
        if (iv.length !== 16 && algorithm === "aes-256-cbc") throw new Error("AES-256-CBC requires 16-byte IV");
        ct = data;
    } else {
        iv = data.slice(0, 16);
        ct = data.slice(16);
    }
    const decipher = crypto.createDecipheriv(algorithm, key, iv);
    return Buffer.concat([decipher.update(ct), decipher.final()]);
});

/**
 * Stream-based, non-blocking dotenv loader with zero dependencies
 */
class Dotenv extends Transform {
    constructor(options = {}) {
        super({ objectMode: true, autoDestroy: true });

        const defaultOptions = {
            logger: defaultLogger,
            debug: false,
            watchDebounceMs: 100,
            backoffBaseMs: 200,
            maxBackoffMs: 5000,
            maxFailureThreshold: 3,
            enableMetrics: true,
            metricsInstance: null,
            schemaValidator: null,
            maskSensitive: true,
            maskKeys: ["API_KEY", "DB_PASSWORD", "SECRET", "TOKEN", "PASSWORD"],
            batchSize: 64, // Added for configurable batch processing
        };

        Object.assign(this, defaultOptions, options);

        // Validate logger
        if (!this.isValidLogger(this.logger)) {
            this.logger = defaultLogger;
        }

        // Initialize internal state
        this.lineBuffer = "";
        this.currentConfig = {};
        this._watchDebounce = null;
        this.keyParsers = Array.isArray(this.keyParsers) ? this.keyParsers : options.keyParsers || [];
        this.consecutiveFailures = 0;
        this.circuitOpen = false;
        this._watcher = null;
        this._watchTimer = null;
        this._currentBackoff = this.backoffBaseMs;
        this.subscribers = new Map();

        // Enterprise runtime state: immutable snapshots + transactional reloads.
        this._snapshot = null;
        this._lastGoodSnapshot = null;
        this._configVersion = 0;
        this._lastReloadStatus = "never";
        this._lastReloadError = null;
        this._lastReloadAt = null;
        this._sourceGraph = [];
        this._layeredPlan = null;
        this._layeredDiagnostics = [];
        this._layeredWatchers = [];
        this._layeredWatcherHandle = null;
        this._processEnvBaseline = { ...(options.processEnvBaseline || process.env) };
        this.transactionalReload = options.transactionalReload !== false;
        this.redaction = options.redaction || options.redact || {};
        this.policy = options.policy || {};
        this.remotePolicy = options.remotePolicy || options.remote || {};

        // Lazy metrics initialization
        this.metrics = null;
        this._decMetricsBound = false;

        this.setMaxListeners(Infinity);
    }

    // Logger validation helper
    isValidLogger(logger) {
        return logger && typeof logger.info === "function" && typeof logger.error === "function" && typeof logger.warn === "function";
    }

    // Lazy metrics initialization
    initMetrics() {
        if (this.metrics || !this.enableMetrics) return;
        this.metrics = this.metricsInstance || new MetricsRegistry({ scrapeTtlMs: 500 });

        this.loadCounter = this._safeCounter("dotenv_load_total", "Total loads");
        this.reloadCounter = this._safeCounter("dotenv_reload_total", "Total reloads");
        this.validationFailures = this._safeCounter("dotenv_validation_failures_total", "Validation failures");
        this.loadDuration = this._safeHistogram("dotenv_load_duration_seconds", { help: "Load durations", unit: "seconds" });
        this.watchersGauge = this._safeGauge("dotenv_active_watchers", { help: "Active fs watchers", unit: "count" });
        this.reloadRejectedCounter = this._safeCounter("dotenv_reload_rejected_total", "Rejected transactional reloads");
        this.snapshotCommitCounter = this._safeCounter("dotenv_snapshot_commit_total", "Committed immutable config snapshots");
        this.snapshotVersionGauge = this._safeGauge("dotenv_config_version", { help: "Current dotenv config snapshot version", unit: "version" });
        this.snapshotVarsGauge = this._safeGauge("dotenv_config_variables", { help: "Variables in current dotenv snapshot", unit: "count" });

        const _c = (n, h) => this._safeCounter(n, h);
        const _h = (n, h) => this._safeHistogram(n, { help: h, unit: "seconds" });
        this.decryptCounter = _c("dotenv_decrypt_total", "Total decrypt operations");
        this.decryptErrors = _c("dotenv_decrypt_errors_total", "Total decrypt errors");
        this.decryptDuration = _h("dotenv_decrypt_duration_seconds", "Duration of decrypt operations");
        this.keyResolveSuccess = _c("dotenv_key_resolve_success_total", "Successful key resolutions");
        this.keyResolveErrors = _c("dotenv_key_resolve_errors_total", "Failed key resolutions");
        this.cacheHitsCounter = _c("dotenv_decrypt_cache_hits_total", "Decrypt cache hits");
        this.cacheMissesCounter = _c("dotenv_decrypt_cache_misses_total", "Decrypt cache misses");
        this.cacheEvictsCounter = _c("dotenv_decrypt_cache_evicts_total", "Decrypt cache evictions");
        this.errorsTotal = _c("dotenv_errors_total", "All dotenv/registry errors");

        this._bindDecryptorMetricsOnce();
    }

    // No-op metrics
    _noopCounter() { return { inc: () => {}, labels: () => this }; }
    _noopGauge() { return { inc: () => {}, dec: () => {}, set: () => {}, labels: () => this }; }
    _noopHistogram() { return { observe: () => {}, startTimer: () => () => {}, labels: () => this }; }

    _safeCounter(name, helpOrOpts) {
        try {
            return this.metrics ? this.metrics.counter(name, helpOrOpts) : this._noopCounter();
        } catch {
            return this._noopCounter();
        }
    }
    _safeGauge(name, helpOrOpts) {
        try {
            return this.metrics ? this.metrics.gauge(name, helpOrOpts) : this._noopGauge();
        } catch {
            return this._noopGauge();
        }
    }
    _safeHistogram(name, helpOrOpts) {
        try {
            return this.metrics ? this.metrics.histogram(name, helpOrOpts) : this._noopHistogram();
        } catch {
            return this._noopHistogram();
        }
    }

    _scheduleReload(opts) {
        if (this.circuitOpen) return;
        clearTimeout(this._watchTimer);
        const delay = this._currentBackoff;
        this._watchTimer = setTimeout(async () => {
            this.reloadCounter?.inc?.();
            const res = await this.configStream(opts);
            if (res.errors || res.error) {
                this.consecutiveFailures++;
                this.logger.error("reloadFailed", { attempt: this.consecutiveFailures, errors: res.errors || res.error });
                this.validationFailures?.inc?.();
                if (this.consecutiveFailures >= this.maxFailureThreshold) {
                    this.circuitOpen = true;
                    this.logger.error("circuitOpen", { threshold: this.maxFailureThreshold });
                    this.emit("critical", { message: "Circuit breaker open" });
                    return;
                }
                this._currentBackoff = Math.min(this._currentBackoff * 2, this.maxBackoffMs);
                this._scheduleReload(opts);
            } else {
                this.consecutiveFailures = 0;
                this._currentBackoff = this.backoffBaseMs;
                this.circuitOpen = false; // Reset circuit breaker
            }
        }, delay);
    }

    setSchemaValidator(fn) {
        this.schemaValidator = fn;
    }

    async getMetrics() {
        this.initMetrics();
        return this.metrics?.metrics() || {};
    }

    static registerDecryptor(n, fn) {
        decryptors.register(n, fn);
    }

    onKeyParsed(fn) {
        if (typeof fn === "function") this.keyParsers.push(fn);
    }

    async _applyKeyParsers(key, value) {
        let v = value;
        for (const parser of this.keyParsers) {
            try {
                v = await parser(key, v);
            } catch (err) {
                this.logger.error(`Key parser error for ${key}: ${err.message}`);
            }
        }
        return v;
    }

    _parseLine(line, options = {}) {
        if (line.startsWith("export ")) line = line.slice(7).trim();
        const match = line.match(/^([\w.-]+)\s*=\s*(.*)$/);
        if (!match) return null;
        let [, key, val] = match;

        const firstChar = val[0];
        const lastChar = val[val.length - 1];

        if ((firstChar === '"' && lastChar === '"') || (firstChar === "'" && lastChar === "'")) {
            const quoteChar = firstChar;
            const valueInsideQuotes = val.substring(1, val.length - 1);
            let unescapedValue = "";
            let isEscaping = false;

            for (const char of valueInsideQuotes) {
                if (isEscaping) {
                    switch (char) {
                        case "n": unescapedValue += "\n"; break;
                        case "r": unescapedValue += "\r"; break;
                        case "t": unescapedValue += "\t"; break;
                        case "\\": unescapedValue += "\\"; break;
                        case quoteChar: unescapedValue += quoteChar; break;
                        default: unescapedValue += char; break;
                    }
                    isEscaping = false;
                } else if (char === "\\") {
                    isEscaping = true;
                } else {
                    unescapedValue += char;
                }
            }
            if (isEscaping) unescapedValue += "\\";
            val = unescapedValue;
        } else {
            const commentMatch = val.match(/\s+#(.*)/);
            if (commentMatch && val[commentMatch.index - 1] === " ") {
                val = val.substring(0, commentMatch.index).trim();
            } else if (val.startsWith("#")) {
                val = "";
            }
            val = val.trim();
        }

        const context = options.context || options.target || this.currentConfig;
        const resolved = options.interpolate === false ? val : this.resolveInterpolation(val, context);
        return { key, value: resolved, rawValue: val };
    }

    _normalizeByteLimit(value, fallback = undefined) {
        if (value === undefined || value === null || value === "") return fallback;
        if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.floor(value));
        const input = String(value).trim().toLowerCase();
        if (/^\d+$/.test(input)) return Number(input);
        const match = input.match(/^(\d+(?:\.\d+)?)(b|kb|k|mb|m|gb|g)$/);
        if (!match) return fallback;
        const amount = Number(match[1]);
        const unit = match[2];
        const multiplier = unit === "b" ? 1 : (unit === "kb" || unit === "k") ? 1024 : (unit === "mb" || unit === "m") ? 1024 ** 2 : 1024 ** 3;
        return Math.floor(amount * multiplier);
    }

    async _storeParsedEntry(parsed, options = {}) {
        if (!parsed) return;
        const target = options.target || this.currentConfig;
        const state = options.parseState || { line: 0 };
        const source = options.source || null;
        const seen = options.seen || null;
        const duplicates = options.duplicates || null;
        const metadata = {
            line: state.line || null,
            sourceId: source?.id || null,
            role: source?.role || null,
            path: source?.path || options.path || null,
        };

        if (seen && seen.has(parsed.key)) {
            const duplicate = {
                key: parsed.key,
                previous: seen.get(parsed.key),
                current: metadata,
            };
            if (Array.isArray(duplicates)) duplicates.push(duplicate);
            if (typeof options.onDuplicate === "function") options.onDuplicate(duplicate);
        }

        let value = parsed.value;
        value = await this._applyKeyParsers(parsed.key, value);
        target[parsed.key] = value;
        if (seen) seen.set(parsed.key, metadata);

        if (options.emitEntries !== false) {
            this.push({ key: parsed.key, value });
        }
    }

    async _streamToTemp(filePath, options = {}) {
        const stat = await fsPromises.stat(filePath);
        if (!stat.isFile()) {
            const error = new Error(`Dotenv source is not a regular file: ${filePath}`);
            error.code = "DOTENV_SOURCE_NOT_FILE";
            throw error;
        }

        const maxFileBytes = this._normalizeByteLimit(options.maxFileBytes, 16 * 1024 * 1024);
        if (maxFileBytes && stat.size > maxFileBytes) {
            const error = new Error(`Dotenv source exceeds maxFileBytes (${stat.size} > ${maxFileBytes}): ${filePath}`);
            error.code = "DOTENV_FILE_TOO_LARGE";
            error.path = filePath;
            error.size = stat.size;
            error.limit = maxFileBytes;
            throw error;
        }

        let inp = createReadStream(filePath, { encoding: options.encoding || "utf8" });
        const wantEnvelope = options.envelope === true || options.registryEnvelope === true || (options.detectEnvelope !== false && typeof filePath === "string" && filePath.endsWith(".env.enc"));

        if (wantEnvelope) {
            try {
                const maxBytes = this._normalizeByteLimit(options.maxEnvelopeBytes, 8 * 1024 * 1024);
                if (stat.size > maxBytes) {
                    throw new Error(`Envelope exceeds maxEnvelopeBytes (${stat.size} > ${maxBytes})`);
                }
                const envelopeText = await fsPromises.readFile(filePath, { encoding: "utf8" });
                inp = decryptors.decryptToStream(envelopeText, {
                    signal: options.signal,
                    deadlineMs: options.deadlineMs,
                });
            } catch (e) {
                this.logger.error(`Envelope decrypt setup failed: ${e.message}`, { path: filePath });
                throw e;
            }
        }

        if (options.decryptor) {
            const dec = new Transform({
                transform(chunk, enc, cb) {
                    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc);
                    decryptors
                        .decrypt(options.decryptor, buf, options.decryptOptions, options.cacheTTL)
                        .then((pl) => cb(null, pl))
                        .catch((err) => cb(err));
                },
            });
            inp = inp.pipe(dec);
        }

        await this._consumeConfigStream(inp, { ...options, path: filePath });
    }

    async _consumeConfigStream(input, options = {}) {
        const target = options.target || this.currentConfig;
        const parseState = options.parseState || { line: 0, bytes: 0 };
        const maxFileBytes = this._normalizeByteLimit(options.maxDecodedBytes || options.maxFileBytes, 16 * 1024 * 1024);
        let lineBuffer = "";

        for await (const chunk of input) {
            const rawBytes = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk));
            parseState.bytes += rawBytes;
            if (maxFileBytes && parseState.bytes > maxFileBytes) {
                const error = new Error(`Decoded dotenv source exceeds maxFileBytes (${parseState.bytes} > ${maxFileBytes}): ${options.path || "<stream>"}`);
                error.code = "DOTENV_DECODED_FILE_TOO_LARGE";
                throw error;
            }

            const text = Buffer.isBuffer(chunk) ? chunk.toString(options.encoding || "utf8") : String(chunk);
            const lines = (lineBuffer + text).split(/\r\n|\n|\r/);
            lineBuffer = lines.pop() || "";
            await this._processLinesCooperatively(lines, { ...options, target, parseState });
        }

        if (lineBuffer) {
            parseState.line += 1;
            const maxLineBytes = this._normalizeByteLimit(options.maxLineBytes, 1024 * 1024);
            const lineBytes = Buffer.byteLength(lineBuffer);
            if (maxLineBytes && lineBytes > maxLineBytes) {
                const error = new Error(`Dotenv line ${parseState.line} exceeds maxLineBytes (${lineBytes} > ${maxLineBytes}).`);
                error.code = "DOTENV_LINE_TOO_LARGE";
                error.line = parseState.line;
                throw error;
            }
            const trimmed = lineBuffer.trim();
            if (trimmed && !trimmed.startsWith("#")) {
                const parsed = this._parseLine(trimmed, { ...options, target, context: target });
                await this._storeParsedEntry(parsed, { ...options, target, parseState });
            }
        }
    }

    _transform(chunk, encoding, done) {
        this.lineBuffer += chunk.toString();
        const lines = this.lineBuffer.split(/\r\n|\n/);
        this.lineBuffer = lines.pop();

        const self = this;
        (async function run() {
            try {
                await self._processLinesCooperatively(lines);
                done();
            } catch (e) {
                self.emit("error", e);
                done(e);
            }
        })();
    }

    async _processLinesCooperatively(lines, options = {}) {
        const target = options.target || this.currentConfig;
        const parseState = options.parseState || { line: 0, bytes: 0 };
        const batch = Math.max(1, Number(options.batchSize || this.batchSize || 64));
        const maxLineBytes = this._normalizeByteLimit(options.maxLineBytes, 1024 * 1024);
        let index = 0;

        while (index < lines.length) {
            const end = Math.min(index + batch, lines.length);
            for (; index < end; index++) {
                const raw = lines[index];
                parseState.line += 1;
                const lineBytes = Buffer.byteLength(raw);
                if (maxLineBytes && lineBytes > maxLineBytes) {
                    const error = new Error(`Dotenv line ${parseState.line} exceeds maxLineBytes (${lineBytes} > ${maxLineBytes}).`);
                    error.code = "DOTENV_LINE_TOO_LARGE";
                    error.line = parseState.line;
                    throw error;
                }

                const trimmed = raw.trim();
                if (!trimmed || trimmed.startsWith("#")) continue;
                const parsed = this._parseLine(trimmed, { ...options, target, context: target });
                try {
                    await this._storeParsedEntry(parsed, { ...options, target, parseState });
                } catch (err) {
                    this.logger.error(`Dotenv parser error on line ${parseState.line}: ${err.message}`);
                    throw err;
                }
            }
            if (index < lines.length) await new Promise((resolve) => setImmediate(resolve));
        }
    }

    _flush(done) {
        (async () => {
            if (this.lineBuffer) {
                const parsed = this._parseLine(this.lineBuffer.trim());
                if (parsed) {
                    let { key, value } = parsed;
                    value = await this._applyKeyParsers(key, value);
                    this.currentConfig[key] = value;
                    this.push({ key, value });
                }
            }
            done();
        })();
    }

    async _streamFile(filePath, options = {}) {
        return this._streamToTemp(filePath, options);
    }

    _sourceGraphFor(options = {}) {
        const files = [];
        if (options.path) files.push(options.path);
        if (options.baseFile) files.push(options.baseFile);
        if (options.envFile) files.push(options.envFile);
        return files.filter(Boolean).map((file) => ({ type: "file", path: file }));
    }

    async _validateConfigPolicy(map, options = {}) {
        if (options.enterprisePolicy === false || options.policy === false) {
            return { ok: true, diagnostics: [], errors: [], warnings: [] };
        }

        const sourceFiles = options.sourceFiles || this._sourceGraphFor(options).map((item) => item.path);
        return validateEnterprisePolicy(map, {
            ...this.policy,
            ...(options.policy && typeof options.policy === "object" ? options.policy : {}),
            env: options.env || process.env.APP_ENV || process.env.NODE_ENV,
            schema: options.schema || this.schema || null,
            production: options.production,
            files: sourceFiles,
        });
    }

    async _commitConfigSnapshot(map, options = {}, emitName = "loaded") {
        // Policy may inspect process-only variables without adding them to the
        // immutable application snapshot. This keeps PATH, HOME, and unrelated
        // supervisor variables out of app.env() while still validating injected
        // production secrets before any commit occurs.
        const policyMap = options.policyMap && typeof options.policyMap === "object"
            ? options.policyMap
            : map;
        const policy = await this._validateConfigPolicy(policyMap, options);
        const baseDiagnostics = Array.isArray(options.diagnostics) ? options.diagnostics : [];
        const policyDiagnostics = Array.isArray(policy.diagnostics) ? policy.diagnostics : [];
        const diagnostics = [...baseDiagnostics, ...policyDiagnostics];
        const structuralErrors = diagnostics.filter((item) => item?.level === "error");
        const policyErrors = Array.isArray(policy.errors) ? policy.errors : [];
        const strictPolicy = options.enforcePolicy !== false;
        const rejectStructural = structuralErrors.length > 0 && options.enforceDiagnostics !== false;

        if (rejectStructural || (!policy.ok && strictPolicy)) {
            const errors = [
                ...structuralErrors.map((item) => item instanceof Error ? item : Object.assign(new Error(item.message || item.code || "dotenv diagnostic error"), { code: item.code, diagnostic: item })),
                ...policyErrors,
            ];
            this._lastReloadStatus = "rejected";
            this._lastReloadError = errors[0]?.message || "policy rejected config";
            this._lastReloadAt = new Date().toISOString();
            this.reloadRejectedCounter?.inc?.();
            this.validationFailures?.inc?.(errors.length || 1);
            this.emit("reloadRejected", {
                reason: rejectStructural ? "diagnostics" : "policy",
                diagnostics: redactDiagnostic(diagnostics, this.redaction),
            });
            return { rejected: true, errors, diagnostics };
        }

        const previous = this._snapshot;
        const snapshot = createConfigSnapshot(map, {
            version: this._configVersion + 1,
            env: options.env || process.env.APP_ENV || process.env.NODE_ENV,
            schema: options.schema || this.schema || null,
            diagnostics,
            sourceGraph: options.sourceGraph || this._sourceGraphFor(options),
            provenance: options.provenance || {},
            overrides: options.overrides || [],
            redaction: this.redaction,
            previousChecksum: previous?.checksum || null,
        });

        const diff = diffSnapshots(previous, snapshot);
        const applied = commitSnapshotToProcessEnv(snapshot, { ...options, previousSnapshot: previous });

        this._snapshot = snapshot;
        this._lastGoodSnapshot = snapshot;
        this._configVersion = snapshot.version;
        this._lastReloadStatus = "committed";
        this._lastReloadError = null;
        this._lastReloadAt = snapshot.loadedAt;
        this.currentConfig = snapshot.toObject();
        this.snapshotCommitCounter?.inc?.();
        this.snapshotVersionGauge?.set?.(snapshot.version);
        this.snapshotVarsGauge?.set?.(snapshot.size);

        const notifyKeys = new Set([...diff.changedKeys, ...applied.changed, ...(applied.removed || [])]);
        for (const key of notifyKeys) {
            const listeners = this.subscribers.get(key) || [];
            for (const fn of listeners) {
                try { fn(snapshot.get(key)); } catch (err) { this.logger.error(`Subscriber error for ${key}: ${err.message}`); }
            }
        }

        const payload = options.maskSensitive === false ? snapshot.toObject() : snapshot.toObject({ redacted: true });
        this.emit(emitName, payload);
        this.emit("snapshotCommitted", { snapshot: snapshot.health(), diff, applied });

        return { parsed: snapshot.toObject(), snapshot, diff, applied, diagnostics };
    }

    async _parseLayerSource(source, options = {}) {
        const target = Object.create(null);
        const seen = new Map();
        const duplicates = [];
        const parseState = { line: 0, bytes: 0 };

        await this._streamToTemp(source.path, {
            ...options,
            source,
            target,
            seen,
            duplicates,
            parseState,
            // Source-plan encrypted files use the authenticated registry envelope
            // unless the caller explicitly supplied another decryptor strategy.
            envelope: options.envelope ?? (source.encrypted === true && !options.decryptor),
            interpolate: false,
            emitEntries: false,
        });

        return {
            source,
            map: target,
            entries: Object.fromEntries(seen),
            duplicates,
            bytes: parseState.bytes,
            lines: parseState.line,
        };
    }

    _duplicateDiagnostics(layer, policy = "error") {
        const normalized = String(policy || "error").trim().toLowerCase();
        if (normalized === "ignore" || normalized === "allow" || normalized === "off") return [];
        const level = normalized === "warn" || normalized === "warning" ? "warning" : "error";
        return (layer.duplicates || []).map((duplicate) => ({
            level,
            code: "DOTENV_DUPLICATE_IN_SOURCE",
            message: `Key '${duplicate.key}' is defined more than once in ${layer.source.relativePath || layer.source.path}.`,
            key: duplicate.key,
            source: {
                id: layer.source.id,
                role: layer.source.role,
                path: layer.source.path,
                relativePath: layer.source.relativePath,
            },
            previousLine: duplicate.previous?.line || null,
            line: duplicate.current?.line || null,
        }));
    }

    _rejectLayeredLoad(previousConfig, diagnostics, reason = "validation") {
        const errors = (diagnostics || [])
            .filter((item) => item?.level === "error")
            .map((item) => Object.assign(new Error(item.message || item.code || "dotenv layered load rejected"), {
                code: item.code || "DOTENV_LAYERED_LOAD_REJECTED",
                diagnostic: item,
            }));

        this.currentConfig = this.transactionalReload ? previousConfig : this.currentConfig;
        this._lastReloadStatus = "rejected";
        this._lastReloadError = errors[0]?.message || "layered dotenv load rejected";
        this._lastReloadAt = new Date().toISOString();
        this.reloadRejectedCounter?.inc?.();
        this.validationFailures?.inc?.(errors.length || 1);
        this.emit("reloadRejected", {
            reason,
            diagnostics: redactDiagnostic(diagnostics || [], this.redaction),
        });
        return { rejected: true, errors, diagnostics };
    }

    /**
     * Load the complete modular dotenv source plan transactionally.
     *
     * All files are parsed without interpolation, merged by explicit precedence,
     * overlaid with the original process environment, expanded once against the
     * complete map, validated, snapshotted, and then committed atomically.
     */
    async configLayeredStream(options = {}) {
        this.initMetrics();
        const previousConfig = { ...(this.currentConfig || {}) };
        const _stopLoadTimer = this.loadDuration?.startTimer() || (() => {});

        try {
            const plan = options.sourcePlan || await createSourcePlan({
                ...options,
                root: options.root || options.cwd || process.cwd(),
            });

            const layers = [];
            const diagnostics = [];
            const sameFilePolicy = options.sameFileDuplicatePolicy || "error";

            if (String(options.missingFilePolicy || "ignore").toLowerCase() === "warn") {
                for (const source of plan.missing || []) {
                    diagnostics.push({
                        level: "warning",
                        code: "DOTENV_OPTIONAL_SOURCE_MISSING",
                        message: `Optional dotenv source is missing: ${source.relativePath || source.path}.`,
                        source,
                    });
                }
            }

            for (const source of plan.sources) {
                const layer = await this._parseLayerSource(source, options);
                layers.push(layer);
                diagnostics.push(...this._duplicateDiagnostics(layer, sameFilePolicy));
                if (diagnostics.some((item) => item.level === "error")) {
                    _stopLoadTimer();
                    return this._rejectLayeredLoad(previousConfig, diagnostics, "duplicate");
                }
                // Yield between files so hundreds of fragments cannot monopolize a turn.
                await new Promise((resolve) => setImmediate(resolve));
            }

            const mergedResult = mergeLayerMaps(layers, {
                duplicatePolicy: options.duplicatePolicy || "error",
                sameLayerDuplicatePolicy: options.sameLayerDuplicatePolicy || options.duplicatePolicy || "error",
                protectedKeys: options.protectedKeys,
            });
            diagnostics.push(...mergedResult.diagnostics);

            if (diagnostics.some((item) => item.level === "error")) {
                _stopLoadTimer();
                return this._rejectLayeredLoad(previousConfig, diagnostics, "merge");
            }

            const processBaseline = options.processEnvBaseline
                ? { ...options.processEnvBaseline }
                : { ...(this._processEnvBaseline || {}) };
            const processOverlay = overlayProcessEnvironment(
                mergedResult.merged,
                mergedResult.provenance,
                processBaseline,
                {
                    processEnvPrecedence: options.processEnvPrecedence !== false,
                    includeProcessOnly: options.includeProcessOnly === true,
                }
            );

            const expansion = Expander.expand(processOverlay.merged, {
                strict: options.strictInterpolation !== false,
                preserveUnresolved: options.preserveUnresolved === true,
                maxDepth: options.maxInterpolationDepth || 64,
                filters: options.filters,
                processEnv: processBaseline,
                useProcessEnv: options.processEnvPrecedence !== false,
            });
            diagnostics.push(...(expansion.diagnostics || []));

            if ((expansion.errors || []).length > 0 || diagnostics.some((item) => item.level === "error")) {
                _stopLoadTimer();
                return this._rejectLayeredLoad(previousConfig, diagnostics, "interpolation");
            }

            if (this.schemaValidator) {
                const { valid, errors } = await this.schemaValidator(expansion.env);
                if (!valid) {
                    const schemaDiagnostics = (errors || ["schema validation failed"]).map((error) => ({
                        level: "error",
                        code: "DOTENV_SCHEMA_VALIDATION_FAILED",
                        message: error?.message || String(error),
                    }));
                    diagnostics.push(...schemaDiagnostics);
                    _stopLoadTimer();
                    return this._rejectLayeredLoad(previousConfig, diagnostics, "schema");
                }
            }

            const overrides = [...mergedResult.overrides, ...processOverlay.overrides];
            const sourceGraph = plan.sources.map((source) => ({
                type: "file",
                id: source.id,
                role: source.role,
                priority: source.priority,
                path: source.path,
                relativePath: source.relativePath,
                encrypted: source.encrypted === true,
            }));
            if (options.processEnvPrecedence !== false && processOverlay.overrides.length > 0) {
                sourceGraph.push({ type: "process", id: "process-env", role: "process", priority: 1000 });
            }

            const policyMap = options.policyIncludesProcessEnv === true
                ? { ...processBaseline, ...expansion.env }
                : expansion.env;

            const committed = await this._commitConfigSnapshot(expansion.env, {
                ...options,
                env: plan.env,
                policyMap,
                sourceFiles: [...plan.sourceFiles],
                sourceGraph,
                provenance: processOverlay.provenance,
                overrides,
                diagnostics,
                // The map already contains the external process-environment winner.
                // Force commit so hot reloads can update dotenv-owned values.
                override: true,
                unsetRemoved: options.unsetRemoved !== false,
                enforceDiagnostics: true,
            }, options.emit || "layeredLoaded");

            if (committed.rejected) {
                this.currentConfig = this.transactionalReload ? previousConfig : expansion.env;
                _stopLoadTimer();
                return { ...committed, plan, sourceFiles: [...plan.sourceFiles], watchTargets: [...plan.watchTargets] };
            }

            this._layeredPlan = plan;
            this._sourceGraph = sourceGraph;
            this._layeredDiagnostics = committed.diagnostics || diagnostics;
            this.loadCounter?.inc?.();
            _stopLoadTimer();

            return {
                ...committed,
                plan,
                sourceFiles: [...plan.sourceFiles],
                watchTargets: [...plan.watchTargets],
                provenance: processOverlay.provenance,
                overrides,
                expansion: {
                    references: expansion.references,
                    unresolved: expansion.unresolved,
                    cycles: expansion.cycles,
                },
            };
        } catch (err) {
            this.currentConfig = this.transactionalReload ? previousConfig : this.currentConfig;
            this._lastReloadStatus = "failed";
            this._lastReloadError = err?.message || String(err);
            this._lastReloadAt = new Date().toISOString();
            if (this.listenerCount("error") > 0) this.emit("error", err);
            else this.logger.error(`Dotenv layered load failed: ${err.message}`);
            this.validationFailures?.inc?.();
            _stopLoadTimer();
            return { error: err };
        }
    }

    async configStream(options = {}) {
        this.initMetrics();
        const previousConfig = { ...(this.currentConfig || {}) };
        this.currentConfig = {};
        this.lineBuffer = "";
        const _stopLoadTimer = this.loadDuration?.startTimer() || (() => {});

        const filePath = options.path || path.resolve(process.cwd(), ".env");
        try {
            await this._streamToTemp(filePath, options);
            const parsed = { ...this.currentConfig };

            if (this.schemaValidator) {
                const { valid, errors } = await this.schemaValidator(parsed);
                if (!valid) {
                    this.currentConfig = this.transactionalReload ? previousConfig : parsed;
                    this.validationFailures?.inc?.(errors ? errors.length : 1);
                    this.reloadRejectedCounter?.inc?.();
                    this._lastReloadStatus = "rejected";
                    this._lastReloadError = Array.isArray(errors) ? errors[0] : String(errors || "schema validation failed");
                    _stopLoadTimer();
                    return { errors, rejected: true };
                }
            }

            const committed = await this._commitConfigSnapshot(parsed, { ...options, path: filePath, sourceFiles: [filePath] }, options.emit || "loaded");
            if (committed.rejected) {
                this.currentConfig = this.transactionalReload ? previousConfig : parsed;
                _stopLoadTimer();
                return committed;
            }

            this.loadCounter?.inc?.();
            _stopLoadTimer();
            return committed;
        } catch (err) {
            this.currentConfig = this.transactionalReload ? previousConfig : this.currentConfig;
            this._lastReloadStatus = "failed";
            this._lastReloadError = err?.message || String(err);
            this._lastReloadAt = new Date().toISOString();
            this.emit("error", err);
            this.validationFailures?.inc?.();
            _stopLoadTimer();
            return { error: err };
        }
    }

    async configFromSource(fetchFn, options = {}) {
        this.initMetrics();
        const previousConfig = { ...(this.currentConfig || {}) };
        const temp = {};
        try {
            await fetchFn(temp, options);
            if (this.schemaValidator) {
                const { valid, errors } = await this.schemaValidator(temp);
                if (!valid) {
                    this.currentConfig = this.transactionalReload ? previousConfig : temp;
                    this.reloadRejectedCounter?.inc?.();
                    return { errors, rejected: true };
                }
            }

            const committed = await this._commitConfigSnapshot(temp, {
                ...options,
                sourceGraph: [{ type: options.source || "remote", url: options.url || null }],
            }, options.emit || "loaded");

            if (committed.rejected) {
                this.currentConfig = this.transactionalReload ? previousConfig : temp;
                return committed;
            }

            return committed;
        } catch (err) {
            this.currentConfig = this.transactionalReload ? previousConfig : this.currentConfig;
            this.emit("error", err);
            return { error: err };
        }
    }

    async _fetchJsonWithRetries(urlString, lib, fetchOptions = {}) {
        const {
            timeoutMs = this.httpDefaultTimeoutMs || 5000,
            numRetries = this.httpDefaultNumRetries || 3,
            retryDelayMs = this.httpDefaultRetryDelayMs || 1000,
            maxRetryDelayMs = this.httpDefaultMaxRetryDelayMs || 30000,
            backoffFactor = this.httpDefaultBackoffFactor || 2,
            retryOnStatusCodes = this.httpDefaultRetryOnStatusCodes || [500, 502, 503, 504],
        } = fetchOptions;

        let attemptsMade = 0;
        let currentDelay = retryDelayMs;

        while (attemptsMade <= numRetries) {
            attemptsMade++;
            try {
                return await this._httpGetJson(urlString, lib, {
                    timeout: timeoutMs,
                    headers: fetchOptions.headers,
                    maxResponseBytes: fetchOptions.maxResponseBytes,
                    remotePolicy: fetchOptions.remotePolicy,
                });
            } catch (error) {
                error.url = urlString; // Enrich error
                const isLastAttempt = attemptsMade > numRetries;
                const shouldRetry = !isLastAttempt && (error.isNetworkError || error.isTimeoutError || (error.isHttpError && retryOnStatusCodes.includes(error.statusCode)));

                if (this.debug) {
                    this.logger.error(`Attempt ${attemptsMade} failed for ${urlString}: ${error.message}`, {
                        isLastAttempt,
                        shouldRetry,
                        error: { name: error.name, message: error.message, code: error.code, statusCode: error.statusCode },
                    });
                }

                if (shouldRetry) {
                    if (this.debug) this.logger.info(`Retrying request to ${urlString} in ${currentDelay}ms...`);
                    await new Promise((resolve) => setTimeout(resolve, currentDelay));
                    currentDelay = Math.min(currentDelay * backoffFactor, maxRetryDelayMs);
                } else {
                    throw error;
                }
            }
        }
        throw new Error(`Retries exhausted for ${urlString}`);
    }

    async configFromConsul(opts = {}) {
        return this.configFromSource(
            async (temp) => {
                const protocol = opts.protocol === "https" ? require("https") : require("http");
                const host = opts.host || "localhost";
                const port = opts.port || 8500;
                const queryPrefix = (opts.prefix || "").replace(/\/$/, "");
                const url = `${protocol === require("https") ? "https" : "http"}://${host}:${port}/v1/kv/${queryPrefix}?recurse`;

                if (this.debug) this.logger.info(`Fetching config from Consul: ${url}`);

                const fetchOptions = {
                    timeoutMs: opts.httpTimeoutMs,
                    numRetries: opts.httpNumRetries,
                    retryDelayMs: opts.httpRetryDelayMs,
                    maxRetryDelayMs: opts.httpMaxRetryDelayMs,
                    backoffFactor: opts.httpBackoffFactor,
                    retryOnStatusCodes: opts.httpRetryOnStatusCodes,
                    headers: opts.consulToken ? { "X-Consul-Token": opts.consulToken } : undefined,
                };

                const items = await this._fetchJsonWithRetries(url, protocol, fetchOptions);

                if (Array.isArray(items)) {
                    for (const item of items) {
                        if (item.Key && typeof item.Value === "string") {
                            let varName = item.Key;
                            if (queryPrefix) {
                                const prefixToStrip = queryPrefix + "/";
                                if (item.Key.startsWith(prefixToStrip)) {
                                    varName = item.Key.substring(prefixToStrip.length);
                                } else if (item.Key === queryPrefix) {
                                    if (this.debug) this.logger.info(`Skipping Consul key '${item.Key}' (is the prefix itself).`, { key: item.Key });
                                    continue;
                                } else {
                                    if (this.debug) this.logger.warn(`Consul key '${item.Key}' not under prefix '${queryPrefix}'. Skipping.`, { key: item.Key, prefix: queryPrefix });
                                    continue;
                                }
                            }
                            if (!varName) {
                                if (this.debug) this.logger.info(`Resulting varName for Consul key '${item.Key}' is empty. Skipping.`, { key: item.Key });
                                continue;
                            }
                            try {
                                temp[varName] = Buffer.from(item.Value, "base64").toString("utf8");
                            } catch (e) {
                                if (this.debug) this.logger.error(`Failed to decode Base64 value for Consul key '${item.Key}': ${e.message}`, { key: item.Key });
                            }
                        }
                    }
                } else if (items && this.debug) {
                    this.logger.warn("Consul response for recursive get was not an array.", { url, responseType: typeof items });
                } else if (!items && this.debug) {
                    this.logger.warn("No items received from Consul.", { url });
                }
            },
            { source: "consul", emit: "consulLoaded", ...opts }
        );
    }

    async configFromEtcd(opts = {}) {
        return this.configFromSource(
            async (temp) => {
                const host = opts.hosts || "localhost:2379";
                const url = `http://${host}/v2/keys/${opts.prefix || ""}?recursive=true`;
                const data = await this._httpGetJson(url, http, {
                    timeout: opts.httpTimeoutMs || opts.timeoutMs,
                    maxResponseBytes: opts.maxResponseBytes,
                    remotePolicy: opts.remotePolicy,
                });
                const flatten = (node, base) => {
                    if (node.node) {
                        if (node.node.dir && node.node.nodes) node.node.nodes.forEach((n) => flatten(n, base));
                        else if (node.node.value) temp[`${base}${node.node.key.split("/").pop()}`] = node.node.value;
                    }
                };
                flatten(data, "");
            },
            { emit: "etcdLoaded", source: "etcd", ...opts }
        );
    }

    async configFromHttp(opts = {}) {
        return this.configFromSource(
            async (temp) => {
                const protocol = opts.url.startsWith("https") ? https : http;
                const data = await this._httpGetJson(opts.url, protocol, {
                    timeout: opts.httpTimeoutMs || opts.timeoutMs,
                    maxResponseBytes: opts.maxResponseBytes,
                    remotePolicy: opts.remotePolicy,
                    headers: opts.headers,
                });
                Object.assign(temp, data);
            },
            { emit: "httpLoaded", source: "http", ...opts }
        );
    }

    async _httpGetJson(urlString, lib, requestOptions = {}) {
        const remotePolicy = {
            ...(this.remotePolicy || {}),
            ...(requestOptions.remotePolicy && typeof requestOptions.remotePolicy === "object" ? requestOptions.remotePolicy : {}),
        };

        const parsedUrl = await enforceRemoteSourcePolicy(urlString, remotePolicy);
        const transport = parsedUrl.protocol === "https:" ? https : http;

        return new Promise((resolve, reject) => {
            const options = {
                hostname: parsedUrl.hostname,
                port: parsedUrl.port || (transport === https ? 443 : 80),
                path: parsedUrl.pathname + parsedUrl.search,
                method: "GET",
                timeout: requestOptions.timeout || remotePolicy.timeoutMs || 5000,
                maxResponseBytes: requestOptions.maxResponseBytes || remotePolicy.maxResponseBytes || 256 * 1024,
                ...(requestOptions.headers && { headers: requestOptions.headers }),
            };

            const req = transport.request(options, (res) => {
                let responseBody = "";
                let bytes = 0;

                if (res.statusCode < 200 || res.statusCode >= 300) {
                    res.resume();
                    const error = new Error(`Request Failed to ${parsedUrl.origin}. Status Code: ${res.statusCode}`);
                    error.statusCode = res.statusCode;
                    error.isHttpError = true;
                    return reject(error);
                }

                res.setEncoding("utf8");
                res.on("data", (chunk) => {
                    try {
                        bytes = enforceRemoteResponseLimit(bytes, Buffer.byteLength(chunk), options.maxResponseBytes);
                        responseBody += chunk;
                    } catch (e) {
                        req.destroy(e);
                    }
                });
                res.on("end", () => {
                    try {
                        resolve(JSON.parse(responseBody));
                    } catch (e) {
                        const err = new Error(`Failed to parse JSON response from ${parsedUrl.origin}: ${e.message}`);
                        err.isParseError = true;
                        reject(err);
                    }
                });
            });

            req.on("timeout", () => {
                const error = new Error(`Request to ${parsedUrl.origin} timed out after ${options.timeout}ms`);
                error.isTimeoutError = true;
                req.destroy(error);
            });

            req.on("error", (networkError) => {
                if (!networkError.isTimeoutError) networkError.isNetworkError = true;
                reject(networkError);
            });
            req.end();
        });
    }

    subscribe(key, fn) {
        if (!this.subscribers.has(key)) this.subscribers.set(key, []);
        this.subscribers.get(key).push(fn);
        if (key in this.currentConfig) fn(this.currentConfig[key]);
    }

    unsubscribe(key, fn) {
        if (!this.subscribers.has(key)) return;
        this.subscribers.set(
            key,
            this.subscribers.get(key).filter((f) => f !== fn)
        );
    }

    _bindDecryptorMetricsOnce() {
        try {
            if (this._decMetricsBound === true) return;
            if (!decryptors || typeof decryptors.on !== "function") return;
            if (decryptors.__dotenvMetricsBound === true) return;

            const self = this;

            decryptors.on("decrypt:start", () => {
                try {
                    self.decryptCounter?.inc();
                } catch {}
            });

            decryptors.on("decrypt:success", (payload) => {
                try {
                    const s = typeof decryptors.stats === "function" ? decryptors.stats() : null;
                    if (s && Array.isArray(s.latencies) && s.latencies.length > 0) {
                        const ms = s.latencies[s.latencies.length - 1] || 0;
                        self.decryptDuration?.observe(ms / 1000);
                    }
                } catch {}
            });

            const bumpErr = () => {
                try {
                    self.decryptErrors?.inc();
                    self.errorsTotal?.inc();
                    if (typeof decryptors.explain === "function") {
                        const traces = decryptors.explain();
                        const last = traces && traces.length > 0 ? traces[traces.length - 1] : null;
                        const code = last && last.error && last.error.code;
                        if (code) self._incErrorCode(code);
                    }
                } catch {}
            };

            decryptors.on("decrypt:error", bumpErr);

            decryptors.on("key:resolve:success", () => {
                try {
                    self.keyResolveSuccess?.inc();
                } catch {}
            });
            decryptors.on("key:resolve:error", () => {
                try {
                    self.keyResolveErrors?.inc();
                    self.errorsTotal?.inc();
                    const traces = typeof decryptors.explain === "function" ? decryptors.explain() : null;
                    const last = traces && traces.length > 0 ? traces[traces.length - 1] : null;
                    const code = last && last.error && last.error.code;
                    if (code) self._incErrorCode(code);
                } catch {}
            });

            decryptors.on("cache:hit", () => {
                try {
                    self.cacheHitsCounter?.inc();
                } catch {}
            });
            decryptors.on("cache:miss", () => {
                try {
                    self.cacheMissesCounter?.inc();
                } catch {}
            });
            decryptors.on("cache:evict", () => {
                try {
                    self.cacheEvictsCounter?.inc();
                } catch {}
            });

            this._decMetricsBound = true;
            decryptors.__dotenvMetricsBound = true;
        } catch {}
    }

    _incErrorCode(code) {
        if (!code) return;
        if (!this._errorCodeCounters) this._errorCodeCounters = new Map();
        const name = `dotenv_errors_total_code_${String(code).toLowerCase()}`;
        let c = this._errorCodeCounters.get(name);
        if (!c) {
            c = this.metrics ? this.metrics.counter(name, `Errors with code ${code}`) : { inc: () => {} };
            this._errorCodeCounters.set(name, c);
        }
        try {
            c.inc();
        } catch {}
    }

    decryptStats() {
        return typeof decryptors.stats === "function" ? decryptors.stats() : {};
    }

    decryptExplain(id) {
        return typeof decryptors.explain === "function" ? decryptors.explain(id) : [];
    }

    decryptExplainPretty(id) {
        if (typeof decryptors.explainPretty === "function") return decryptors.explainPretty(id);
        const traces = this.decryptExplain(id);
        if (!traces || traces.length === 0) return "no traces";
        return JSON.stringify(traces[traces.length - 1], null, 2);
    }

    async cascadeConfigStream(options = {}) {
        if (options.layered === true || options.fragments === true || options.fragmentDirectory || options.environmentDirectory || options.secretFile || options.secretFiles) {
            return this.configLayeredStream({ ...options, layered: true });
        }

        this.initMetrics();
        const baseFile = options.baseFile || options.path || path.resolve(process.cwd(), ".env");
        const env = options.env || process.env.NODE_ENV;
        const envFile = options.envFile || (env ? path.resolve(process.cwd(), `.env.${env}`) : null);
        const previousConfig = { ...(this.currentConfig || {}) };
        const merged = {};
        const sourceFiles = [];

        try {
            this.currentConfig = {};

            const baseExists = await fs.promises.access(baseFile, fs.constants.R_OK).then(() => true).catch(() => false);
            if (baseExists) {
                await this._streamToTemp(baseFile, options);
                Object.assign(merged, this.currentConfig);
                sourceFiles.push(baseFile);
            }

            if (envFile) {
                const envExists = await fs.promises.access(envFile, fs.constants.R_OK).then(() => true).catch(() => false);
                if (envExists) {
                    this.currentConfig = { ...merged };
                    await this._streamToTemp(envFile, options);
                    Object.assign(merged, this.currentConfig);
                    sourceFiles.push(envFile);
                }
            }

            const committed = await this._commitConfigSnapshot(merged, {
                ...options,
                baseFile,
                envFile,
                env,
                sourceFiles,
                sourceGraph: sourceFiles.map((file) => ({ type: "file", path: file })),
            }, "cascadeLoaded");

            if (committed.rejected) {
                this.currentConfig = this.transactionalReload ? previousConfig : merged;
                return committed;
            }

            return committed;
        } catch (err) {
            this.currentConfig = this.transactionalReload ? previousConfig : this.currentConfig;
            this.emit("error", err);
            return { error: err };
        }
    }

    async saveStream(options = {}) {
        const filePath = options.path || path.resolve(process.cwd(), ".env");
        const entries = Object.entries(this.currentConfig || {});
        const dir = path.dirname(filePath);
        const base = path.basename(filePath);
        const tmp = path.join(dir, `.${base}.${process.pid}.${Date.now()}.tmp`);

        const readable = Readable.from(
            entries.map(([key, value]) => {
                const formattedValue = this._formatEnvValue(value);
                return `${key}=${formattedValue}\n`;
            })
        );

        try {
            await fsPromises.mkdir(dir, { recursive: true });
            await pipeline(readable, createWriteStream(tmp, { encoding: options.encoding || "utf8", mode: options.mode || 0o600, flags: "wx" }));
            await fsPromises.chmod(tmp, options.mode || 0o600).catch(() => {});
            await fsPromises.rename(tmp, filePath);
            this.emit("saved", { path: filePath, config: this.maskConfig(this.currentConfig) });
            return { saved: true, path: filePath, config: this.currentConfig };
        } catch (err) {
            await fsPromises.unlink(tmp).catch(() => {});
            this.emit("error", err);
            return { error: err };
        }
    }

    async watchLayeredStream(options = {}) {
        this.initMetrics();
        this.closeLayeredWatch();

        let closed = false;
        let reloading = false;
        let pendingReason = null;
        const debounceMs = Math.max(0, Number(options.debounceMs || options.debounce || this.watchDebounceMs || 100));

        const closeWatchers = () => {
            for (const watcher of this._layeredWatchers || []) {
                try { watcher.close(); } catch {}
            }
            this._layeredWatchers = [];
            this.watchersGauge?.set?.(0);
        };

        let activePlan = null;

        const wire = async (plan) => {
            closeWatchers();
            if (closed || !plan) return;
            activePlan = plan;

            for (const target of plan.watchTargets || []) {
                try {
                    const watcher = fs.watch(target.path, { persistent: options.persistent !== false }, (eventType, filename) => {
                        if (!sourcePlanAcceptsEvent(target, filename)) return;
                        schedule(`file:${eventType || "change"}:${filename ? String(filename) : target.path}`);
                    });
                    watcher.on?.("error", (error) => this.emit("watchError", { error, target }));
                    this._layeredWatchers.push(watcher);
                } catch (error) {
                    if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
                    this.emit("watchSkipped", { reason: "missing-directory", target });
                }
            }
            this.watchersGauge?.set?.(this._layeredWatchers.length);
        };

        const performReload = async (reason) => {
            if (closed) return;
            if (reloading) {
                pendingReason = reason;
                return;
            }
            reloading = true;
            try {
                const beforeChecksum = this._snapshot?.checksum || null;
                const previousFingerprint = this._layeredPlan?.fingerprint || null;
                const result = await this.configLayeredStream({ ...options, reloadReason: reason });

                if (result?.error || result?.errors || result?.rejected) {
                    this.emit("reloadRejected", {
                        reason: result?.rejected ? "validation" : "error",
                        error: result?.error?.message,
                        diagnostics: redactDiagnostic(result?.diagnostics || result?.errors || [], this.redaction),
                    });
                    return;
                }

                if (result.plan?.fingerprint !== previousFingerprint) await wire(result.plan);

                if (beforeChecksum && result.snapshot?.checksum === beforeChecksum) {
                    this.emit("reloadSkipped", { reason: "unchanged", checksum: beforeChecksum });
                    return;
                }

                const toEmit = options.maskSensitive === false ? this.currentConfig : this.maskConfig(this.currentConfig, options.maskKeys);
                this.emit("reloaded", toEmit);
                this.reloadCounter?.inc?.();
            } finally {
                reloading = false;
                if (pendingReason) {
                    const nextReason = pendingReason;
                    pendingReason = null;
                    queueMicrotask(() => performReload(nextReason));
                }
            }
        };

        const schedule = (reason) => {
            clearTimeout(this._watchDebounce);
            this._watchDebounce = setTimeout(() => performReload(reason), debounceMs);
            this._watchDebounce.unref?.();
        };

        const plan = this._layeredPlan || await createSourcePlan({ ...options, root: options.root || options.cwd || process.cwd() });
        await wire(plan);

        const handle = {
            get plan() { return activePlan; },
            close: () => {
                closed = true;
                clearTimeout(this._watchDebounce);
                this._watchDebounce = null;
                closeWatchers();
                if (this._layeredWatcherHandle === handle) this._layeredWatcherHandle = null;
            },
        };
        this._layeredWatcherHandle = handle;
        return handle;
    }

    closeLayeredWatch() {
        if (this._layeredWatcherHandle && typeof this._layeredWatcherHandle.close === "function") {
            try { this._layeredWatcherHandle.close(); } catch {}
        }
        this._layeredWatcherHandle = null;
        for (const watcher of this._layeredWatchers || []) {
            try { watcher.close(); } catch {}
        }
        this._layeredWatchers = [];
        this.watchersGauge?.set?.(0);
    }

    watchStream(options = {}) {
        this.initMetrics();
        const filePath = options.path || path.resolve(process.cwd(), ".env");
        const absPath = path.resolve(filePath);
        const dir = path.dirname(absPath);
        const base = path.basename(absPath);
        const debounceMs = options.debounceMs || options.debounce || this.watchDebounceMs || 100;

        if (this._watcher) this._watcher.close();

        const schedule = (eventType) => {
            clearTimeout(this._watchDebounce);
            this._watchDebounce = setTimeout(async () => {
                const beforeChecksum = this._snapshot?.checksum || null;
                const result = await this.configStream({ ...options, path: absPath, reloadReason: `file:${eventType || "change"}` });

                if (result && (result.error || result.errors || result.rejected)) {
                    this.reloadRejectedCounter?.inc?.();
                    this.emit("reloadRejected", {
                        reason: result.rejected ? "policy" : "error",
                        error: result.error?.message,
                        diagnostics: redactDiagnostic(result.diagnostics || result.errors || [], this.redaction),
                    });
                    return;
                }

                if (beforeChecksum && result.snapshot?.checksum === beforeChecksum) {
                    this.emit("reloadSkipped", { reason: "unchanged", checksum: beforeChecksum });
                    return;
                }

                const toEmit = options.maskSensitive === false ? this.currentConfig : this.maskConfig(this.currentConfig, options.maskKeys);
                this.emit("reloaded", toEmit);
                this.reloadCounter?.inc?.();
            }, debounceMs);
        };

        this._watcher = fs.watch(dir, (eventType, filename) => {
            if (!filename || String(filename) === base) schedule(eventType);
        });

        this.watchersGauge?.set(1);
        return this._watcher;
    }

    listenToSignal(options = {}) {
        const signal = options.signal || "SIGHUP";
        process.on(signal, async () => {
            try {
                const result = options.layered === true
                    ? await this.configLayeredStream(options)
                    : await this.configStream(options);
                if (result?.error || result?.rejected) throw result.error || result.errors?.[0] || new Error("Dotenv signal reload rejected.");
                const parsed = result?.parsed || {};
                const toEmit = options.maskSensitive === false ? parsed : this.maskConfig(parsed, options.maskKeys);
                this.emit("signalReloaded", { signal, parsed: toEmit });
            } catch (err) {
                this.emit("error", err);
            }
        });
    }

    closeWatch() {
        this.closeLayeredWatch();
        if (this._watcher) {
            this._watcher.close();
            this._watcher = null;
            this.watchersGauge?.set(0);
            if (this.debug) this.logger.info("File watcher closed.");
        }
        if (this._watchDebounce) {
            clearTimeout(this._watchDebounce);
            this._watchDebounce = null;
        }
        if (this._watchTimer) {
            clearTimeout(this._watchTimer);
            this._watchTimer = null;
        }
    }

    maskConfig(config, maskKeys) {
        const opts = Array.isArray(maskKeys)
            ? { secretTokens: maskKeys }
            : { ...(this.redaction || {}), ...(maskKeys && typeof maskKeys === "object" ? maskKeys : {}) };
        return redactConfig(config || {}, opts);
    }

    decryptContent(encryptedContent, decryptionOptions) {
        const algorithm = decryptionOptions.algorithm || "aes-256-cbc";
        const keyBuffer = Buffer.from(decryptionOptions.key, "utf8");
        if (keyBuffer.length !== 32 && algorithm.includes("256")) {
            throw new Error("AES-256 requires 32-byte key");
        }
        let iv, ciphertext;
        if (decryptionOptions.iv) {
            iv = Buffer.from(decryptionOptions.iv, "hex");
            if (iv.length !== 16 && algorithm === "aes-256-cbc") {
                throw new Error("AES-256-CBC requires 16-byte IV");
            }
            ciphertext = Buffer.from(encryptedContent, "base64");
        } else {
            const encryptedBuffer = Buffer.from(encryptedContent, "base64");
            iv = encryptedBuffer.slice(0, 16);
            ciphertext = encryptedBuffer.slice(16);
        }

        try {
            const decipher = crypto.createDecipheriv(algorithm, keyBuffer, iv);
            let decrypted = decipher.update(ciphertext);
            decrypted = Buffer.concat([decrypted, decipher.final()]);
            return decrypted.toString("utf8");
        } catch (err) {
            throw new Error("Decryption failed. Please verify your decryption options.");
        }
    }

    resolveInterpolation(value, context) {
        const interpolationRegex = /\${([\w.-]+)(?::-(.*?))?}/g;
        let newValue = value;
        let maxIterations = 10;
        do {
            const prevValue = newValue;
            newValue = newValue.replace(interpolationRegex, (match, varName, defaultValue) => {
                let replacement = context[varName] !== undefined ? context[varName] : process.env[varName];
                if ((replacement === undefined || replacement === "") && defaultValue !== undefined) {
                    replacement = this.resolveInterpolation(defaultValue, context);
                }
                return replacement !== undefined ? replacement : "";
            });
            if (newValue === prevValue) break;
            maxIterations--;
        } while (maxIterations > 0);
        return newValue;
    }

    parse(src, options = {}) {
        const obj = {};
        const lines = src.split(/\r\n|\n|\r/);
        let currentLineIndex = 0;

        while (currentLineIndex < lines.length) {
            let line = lines[currentLineIndex].trim();
            currentLineIndex++;
            if (!line || line.startsWith("#")) continue;
            if (line.startsWith("export ")) {
                line = line.slice(7).trim();
            }
            const keyValueRegex = /^([\w.-]+)\s*=\s*(.*)$/;
            const match = line.match(keyValueRegex);
            if (match) {
                const key = match[1];
                let value = match[2] || "";
                if ((value.startsWith('"') && !value.endsWith('"')) || (value.startsWith("'") && !value.endsWith("'"))) {
                    const quote = value[0];
                    value = value.substring(1);
                    let collected = value;
                    let complete = false;
                    while (!complete && currentLineIndex < lines.length) {
                        let nextLine = lines[currentLineIndex];
                        currentLineIndex++;
                        if (nextLine.endsWith(quote)) {
                            collected += "\n" + nextLine.slice(0, -1);
                            complete = true;
                        } else {
                            collected += "\n" + nextLine;
                        }
                    }
                    value = collected;
                } else if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
                    value = value.substring(1, value.length - 1);
                } else {
                    const hashIndex = value.indexOf(" #");
                    if (hashIndex !== -1) {
                        value = value.substring(0, hashIndex).trim();
                    }
                    if (value.indexOf("#") === 0) {
                        value = "";
                    }
                }
                if (match[2].startsWith('"')) {
                    value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\t/g, "\t").replace(/\\(.)/g, "$1");
                }
                if (options.interpolate !== false) value = this.resolveInterpolation(value, options.context || obj);
                obj[key] = value;
            }
        }
        return obj;
    }

    _formatEnvValue(originalValue) {
        const value = String(originalValue);
        let mustQuote = false;
        if (value === "" || value.trim() !== value || /[#"='"\s]/.test(value)) {
            mustQuote = true;
        }
        if (mustQuote) {
            let escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r");
            return `"${escaped}"`;
        }
        return value;
    }

    configSync(options = {}) {
        const dotenvPath = options.path || path.resolve(process.cwd(), ".env");
        const encoding = options.encoding || "utf8";
        let fileContent;

        try {
            fileContent = fs.readFileSync(dotenvPath, { encoding });
            if (options.decryption) {
                fileContent = this.decryptContent(fileContent, options.decryption);
            }
        } catch (err) {
            if (options.debug) console.error(`Error reading ${dotenvPath}: ${err.message}`);
            this.emit("error", err);
            return { error: err };
        }

        const parsed = this.parse(fileContent, options);
        for (const key in parsed) {
            if (Object.prototype.hasOwnProperty.call(parsed, key)) {
                if (process.env[key] === undefined || options.override === true) {
                    process.env[key] = parsed[key];
                }
            }
        }
        this.currentConfig = parsed;
        const toEmit = options.maskSensitive === false ? parsed : this.maskConfig(parsed, options.maskKeys);
        this.emit("loaded", toEmit);
        return { parsed };
    }

    cascadeConfigSync(options = {}) {
        const encoding = options.encoding || "utf8";
        const baseFile = options.baseFile || path.resolve(process.cwd(), ".env");
        const env = options.env || process.env.NODE_ENV;
        const envFile = options.envFile || (env ? path.resolve(process.cwd(), `.env.${env}`) : null);

        let baseConfig = {};
        let envConfig = {};

        if (fs.existsSync(baseFile)) {
            try {
                const baseContent = fs.readFileSync(baseFile, { encoding });
                baseConfig = this.parse(baseContent, options);
                for (const key in baseConfig) {
                    if (process.env[key] === undefined || options.override === true) {
                        process.env[key] = baseConfig[key];
                    }
                }
                this.emit("loaded", baseConfig);
            } catch (err) {
                if (options.debug) console.error(`Error reading base file ${baseFile}: ${err.message}`);
                this.emit("error", err);
                return { error: err };
            }
        } else if (options.debug) {
            console.warn(`Base file ${baseFile} not found.`);
        }

        if (envFile && fs.existsSync(envFile)) {
            try {
                const envContent = fs.readFileSync(envFile, { encoding });
                envConfig = this.parse(envContent, options);
                for (const key in envConfig) {
                    process.env[key] = envConfig[key];
                }
                this.emit("loadedEnv", envConfig);
            } catch (err) {
                if (options.debug) console.error(`Error reading environment file ${envFile}: ${err.message}`);
                this.emit("error", err);
                return { error: err };
            }
        } else if (env && options.debug) {
            console.warn(`Environment-specific file ${envFile} not found.`);
        }

        const mergedConfig = Object.assign({}, baseConfig, envConfig);
        this.currentConfig = mergedConfig;
        this.emit("cascadeLoaded", mergedConfig);
        return { parsed: mergedConfig };
    }

    async configAsync(options = {}) {
        const dotenvPath = options.path || path.resolve(process.cwd(), ".env");
        const encoding = options.encoding || "utf8";
        try {
            let fileContent = await fsPromises.readFile(dotenvPath, { encoding });
            if (options.decryption) {
                fileContent = this.decryptContent(fileContent, options.decryption);
            }
            const parsed = this.parse(fileContent, options);
            for (const key in parsed) {
                if (process.env[key] === undefined || options.override === true) {
                    process.env[key] = parsed[key];
                }
            }
            this.emit("loaded", parsed);
            return { parsed };
        } catch (err) {
            if (options.debug) console.error(`Error reading ${dotenvPath}: ${err.message}`);
            this.emit("error", err);
            return { error: err };
        }
    }

    async cascadeConfigAsync(options = {}) {
        const encoding = options.encoding || "utf8";
        const baseFile = options.baseFile || path.resolve(process.cwd(), ".env");
        const env = options.env || process.env.NODE_ENV;
        const envFile = options.envFile || (env ? path.resolve(process.cwd(), `.env.${env}`) : null);

        let baseConfig = {};
        let envConfig = {};

        const baseFileExists = await fsPromises
            .access(baseFile, fs.constants.R_OK)
            .then(() => true)
            .catch(() => false);

        if (baseFileExists) {
            try {
                let baseContent = await fsPromises.readFile(baseFile, { encoding });
                if (options.decryption) {
                    baseContent = this.decryptContent(baseContent, options.decryption);
                }
                baseConfig = this.parse(baseContent, options);
                for (const key in baseConfig) {
                    if (process.env[key] === undefined || options.override === true) {
                        process.env[key] = baseConfig[key];
                    }
                }
                const toEmitBase = options.maskSensitive === false ? baseConfig : this.maskConfig(baseConfig, options.maskKeys);
                this.emit("loaded", toEmitBase);
            } catch (err) {
                if (options.debug || this.debug) this.logger.error(`Error reading base file ${baseFile}:`, { error: err.message });
                this.emit("error", err);
                return { error: err };
            }
        } else if (options.debug || this.debug) {
            this.logger.warn(`Base file ${baseFile} not found. Skipping.`, { path: baseFile });
        }

        if (envFile) {
            const envFileExists = await fsPromises
                .access(envFile, fs.constants.R_OK)
                .then(() => true)
                .catch(() => false);
            if (envFileExists) {
                try {
                    let envContent = await fsPromises.readFile(envFile, { encoding });
                    if (options.decryption) {
                        envContent = this.decryptContent(envContent, options.decryption);
                    }
                    envConfig = this.parse(envContent, options);
                    for (const key in envConfig) {
                        process.env[key] = envConfig[key];
                    }
                    const toEmitEnv = options.maskSensitive === false ? envConfig : this.maskConfig(envConfig, options.maskKeys);
                    this.emit("loadedEnv", toEmitEnv);
                } catch (err) {
                    if (options.debug || this.debug) this.logger.error(`Error reading environment file ${envFile}:`, { error: err.message });
                    this.emit("error", err);
                    return { error: err };
                }
            } else if (options.debug || this.debug) {
                this.logger.warn(`Environment-specific file ${envFile} not found. Skipping.`, { path: envFile });
            }
        }

        const mergedConfig = Object.assign({}, baseConfig, envConfig);
        this.currentConfig = { ...this.currentConfig, ...mergedConfig };
        const toEmitMerged = options.maskSensitive === false ? mergedConfig : this.maskConfig(mergedConfig, options.maskKeys);
        this.emit("cascadeLoaded", toEmitMerged);
        return { parsed: mergedConfig };
    }

    set(key, value) {
        this.currentConfig = this.currentConfig || {};
        this.currentConfig[key] = value;
        process.env[key] = value;
        this.emit("updated", { key, value });
    }

    saveSync(options = {}) {
        const dotenvPath = options.path || path.resolve(process.cwd(), ".env");
        const encoding = options.encoding || "utf8";
        const configToSave = this.currentConfig || {};
        let content = "";

        for (const key in configToSave) {
            if (Object.prototype.hasOwnProperty.call(configToSave, key)) {
                const formattedValue = this._formatEnvValue(configToSave[key]);
                content += `${key}=${formattedValue}\n`;
            }
        }

        try {
            fs.writeFileSync(dotenvPath, content, { encoding });
            this.emit("saved", { path: dotenvPath, config: configToSave });
            return { saved: true, path: dotenvPath, config: configToSave };
        } catch (err) {
            this.emit("error", err);
            return { error: err };
        }
    }

    async watch(options = {}) {
        const filePath = options.path || path.resolve(process.cwd(), ".env");
        try {
            await fsPromises.access(filePath, fs.constants.R_OK);
        } catch (err) {
            const errorMessage = `File ${filePath} does not exist or is not readable. Watch not started.`;
            if (options.debug || this.debug) this.logger.error(errorMessage, { error: err.message, path: filePath });
            this.emit("error", new Error(errorMessage));
            if (this._watcher) {
                this._watcher.close();
                this._watcher = null;
            }
            return null;
        }

        return this.watchStream(options);
    }

    listenToSignals(options = {}) {
        const signal = options.signal || "SIGHUP";
        process.on(signal, async () => {
            if (options.debug || this.debug) this.logger.info(`Received ${signal}. Reloading configuration asynchronously via listenToSignals...`, { signal });
            try {
                const result = await this.configStream(options.configOptions || {});
                if (result.error || result.errors) {
                    if (options.debug || this.debug) this.logger.error(`Error object received from configStream during signal reload:`, { error: result.error || result.errors, signal });
                    return;
                }
                const currentConfigOptions = options.configOptions || {};
                const maskSensitive = currentConfigOptions.maskSensitive !== undefined ? currentConfigOptions.maskSensitive : this.maskSensitive;
                const maskKeys = currentConfigOptions.maskKeys || this.maskKeys;
                const toEmit = maskSensitive === false ? result.parsed : this.maskConfig(result.parsed, maskKeys);
                this.emit("signalReloaded", { signal, parsed: toEmit });
                this.reloadCounter?.inc?.();
                if (options.debug || this.debug) this.logger.info(`Configuration reloaded successfully on ${signal} via listenToSignals.`, { signal });
            } catch (err) {
                this.emit("error", err);
                if (options.debug || this.debug) this.logger.error(`Unexpected error during signal processing in listenToSignals for ${signal}:`, { error: err.message, signal });
            }
        });
    }

    validate(schema, options = {}) {
        const errors = [];
        const result = {};

        for (const key in schema) {
            if (Object.prototype.hasOwnProperty.call(schema, key)) {
                const rules = schema[key];
                let value = process.env[key];

                if (value === undefined || value === "") {
                    if ("default" in rules) {
                        value = rules.default;
                    } else if (rules.required) {
                        errors.push(`Environment variable ${key} is required but not defined.`);
                        continue;
                    }
                }

                if (rules.transform && typeof rules.transform === "function") {
                    try {
                        value = rules.transform(value);
                    } catch (err) {
                        errors.push(`Error transforming environment variable ${key}: ${err.message}`);
                        continue;
                    }
                }

                if (rules.validate && typeof rules.validate === "function") {
                    try {
                        if (!rules.validate(value)) {
                            errors.push(`Environment variable ${key} failed validation.`);
                        }
                    } catch (err) {
                        errors.push(`Validation for ${key} threw an error: ${err.message}`);
                    }
                }
                result[key] = value;
            }
        }

        if (errors.length) {
            if (options.debug) console.error("Validation errors:", errors);
            this.emit("validationError", errors);
            return { errors };
        }
        this.emit("validated", result);
        return { result };
    }

    async validateAsync(schema, options = {}) {
        return new Promise((resolve) => {
            const result = this.validate(schema, options);
            resolve(result);
        });
    }

    safeConfigSync(options = {}) {
        const examplePath = options.example || path.resolve(process.cwd(), ".env.example");
        let exampleContent;

        try {
            exampleContent = fs.readFileSync(examplePath, { encoding: options.encoding || "utf8" });
        } catch (err) {
            if (options.debug) console.error(`Error reading example file ${examplePath}: ${err.message}`);
            this.emit("error", err);
            return { error: err };
        }

        const exampleParsed = this.parse(exampleContent, options);
        const missing = [];
        for (const key in exampleParsed) {
            if (!Object.prototype.hasOwnProperty.call(process.env, key)) {
                missing.push(key);
            }
        }
        if (missing.length > 0) {
            const err = new Error(`Missing environment variables: ${missing.join(", ")}`);
            if (options.debug) console.error(err.message);
            this.emit("error", err);
            return { error: err };
        }
        const toEmit = options.maskSensitive === false ? process.env : this.maskConfig(process.env, options.maskKeys);
        this.emit("safe", toEmit);
        return { parsed: process.env };
    }

    async safeConfigAsync(options = {}) {
        const examplePath = options.example || path.resolve(process.cwd(), ".env.example");
        try {
            const exampleContent = await fsPromises.readFile(examplePath, { encoding: options.encoding || "utf8" });
            const exampleParsed = this.parse(exampleContent, options);
            const missing = [];
            for (const key in exampleParsed) {
                if (!Object.prototype.hasOwnProperty.call(process.env, key)) {
                    missing.push(key);
                }
            }
            if (missing.length > 0) {
                const err = new Error(`Missing environment variables: ${missing.join(", ")}`);
                if (options.debug) console.error(err.message);
                this.emit("error", err);
                return { error: err };
            }
            const toEmit = options.maskSensitive === false ? process.env : this.maskConfig(process.env, options.maskKeys);
            this.emit("safe", toEmit);
            return { parsed: process.env };
        } catch (err) {
            if (options.debug) console.error(`Error reading example file ${examplePath}: ${err.message}`);
            this.emit("error", err);
            return { error: err };
        }
    }

    onLoaded(fn) {
        if (typeof fn === "function") this.on("loaded", fn);
        return this;
    }
    onReloaded(fn) {
        if (typeof fn === "function") this.on("reloaded", fn);
        return this;
    }
    onError(fn) {
        if (typeof fn === "function") this.on("error", fn);
        return this;
    }

    snapshot() {
        return this._snapshot;
    }

    lastGoodSnapshot() {
        return this._lastGoodSnapshot;
    }

    sourcePlan() {
        return this._layeredPlan;
    }

    explain(key) {
        return this._snapshot && typeof this._snapshot.explain === "function"
            ? this._snapshot.explain(key)
            : null;
    }

    health() {
        const snap = this._snapshot;
        return {
            ok: this._lastReloadStatus !== "failed" && this._lastReloadStatus !== "rejected",
            status: this._lastReloadStatus,
            lastReloadAt: this._lastReloadAt,
            lastError: this._lastReloadError,
            snapshot: snap ? snap.health() : null,
            sourcePlan: summarizeSourcePlan(this._layeredPlan),
            activeWatchers: (this._layeredWatchers?.length || 0) + (this._watcher ? 1 : 0),
        };
    }

    get(key) {
        if (this._snapshot) return this._snapshot.get(key);
        return process.env[key];
    }
    has(key) {
        if (this._snapshot?.values) return Object.prototype.hasOwnProperty.call(this._snapshot.values, key);
        return Object.prototype.hasOwnProperty.call(process.env, key);
    }
    toObject(options = {}) {
        if (this._snapshot && typeof this._snapshot.toObject === "function") {
            return this._snapshot.toObject({ redacted: options.redacted === true });
        }
        return options.redacted === true
            ? this.maskConfig(this.currentConfig || {})
            : { ...(this.currentConfig || {}) };
    }

    async getMetricsJSON() {
        try {
            return this.metrics && typeof this.metrics.toJSON === "function" ? this.metrics.toJSON() : {};
        } catch {
            return {};
        }
    }
}

try {
   // moved import for next
    Dotenv.RawNodeDotenvTransform = next.RawNodeDotenvTransform;
    Dotenv.DOTENV_NEXT = next.Dotenv;
} catch {}

Dotenv.load = async function load(options = {}) {
    const d = new Dotenv(options);
    return options.layered === true
        ? d.configLayeredStream(options)
        : d.configStream(options);
};

Dotenv.loadAndWatch = async function loadAndWatch(options = {}) {
    const d = new Dotenv(options);
    const res = options.layered === true
        ? await d.configLayeredStream(options)
        : await d.configStream(options);
    try {
        if (options.layered === true) await d.watchLayeredStream(options);
        else d.watchStream(options);
    } catch {}
    return { instance: d, ...res };
};

Dotenv.prototype.config = Dotenv.prototype.configStream;
Dotenv.prototype.configLayered = Dotenv.prototype.configLayeredStream;

export default Dotenv;

