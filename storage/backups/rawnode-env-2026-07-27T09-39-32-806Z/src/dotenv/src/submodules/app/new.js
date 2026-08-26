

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
            this.reloadCounter.inc();
            const res = await this.configStream(opts);
            if (res.errors || res.error) {
                this.consecutiveFailures++;
                this.logger.error("reloadFailed", { attempt: this.consecutiveFailures, errors: res.errors || res.error });
                this.validationFailures.inc();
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

    _parseLine(line) {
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

        const resolved = this.resolveInterpolation(val, this.currentConfig);
        return { key, value: resolved };
    }

    async _streamToTemp(filePath, options) {
        let inp = createReadStream(filePath, { encoding: options.encoding || "utf8" });
        const wantEnvelope = options.envelope === true || options.registryEnvelope === true || (options.detectEnvelope !== false && typeof filePath === "string" && filePath.endsWith(".env.enc"));

        if (wantEnvelope) {
            try {
                const maxBytes = options.maxEnvelopeBytes || 8 * 1024 * 1024;
                const st = await fs.promises.stat(filePath);
                if (st.size > maxBytes) {
                    throw new Error(`Envelope exceeds maxEnvelopeBytes (${st.size} > ${maxBytes})`);
                }
                const envelopeText = await fs.promises.readFile(filePath, { encoding: "utf8" });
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

        await pipeline(inp, this);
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

    async _processLinesCooperatively(lines) {
        const batch = this.batchSize;
        let i = 0;
        while (i < lines.length) {
            const end = Math.min(i + batch, lines.length);
            for (; i < end; i++) {
                const raw = lines[i];
                const trimmed = raw.trim();
                if (trimmed && !trimmed.startsWith("#")) {
                    const parsed = this._parseLine(trimmed);
                    if (parsed) {
                        let { key, value } = parsed;
                        try {
                            value = await this._applyKeyParsers(key, value);
                        } catch (err) {
                            this.logger.error(`Key parser error for ${key}: ${err.message}`);
                        }
                        this.currentConfig[key] = value;
                        this.push({ key, value });
                    }
                }
            }
            await new Promise((r) => setImmediate(r));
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

    async _streamFile(filePath, options) {
        const readStreamOpts = options.decryptor || options.decryption ? {} : { encoding: options.encoding || "utf8" };
        let streamToProcess = createReadStream(filePath, readStreamOpts);

        streamToProcess.on("error", (err) => {
            this.logger.error(`Read stream error in _streamFile for ${filePath}: ${err.message}`, { path: filePath });
        });

        try {
            if (options.decryptor) {
                if (decryptors.registry.has(options.decryptor)) {
                    streamToProcess = streamToProcess.pipe(this._createDecryptionTransform(options.decryptor, options.decryptOptions || {}, options.cacheTTL));
                } else {
                    throw new Error(`Decryptor '${options.decryptor}' not registered.`);
                }
            } else if (options.decryption && options.decryption.key) {
                if (decryptors.registry.has("aes")) {
                    const decryptorOptionsForAes = {
                        key: options.decryption.key,
                        algorithm: options.decryption.algorithm,
                        iv: options.decryption.iv,
                    };
                    streamToProcess = streamToProcess.pipe(this._createDecryptionTransform("aes", decryptorOptionsForAes, options.cacheTTL));
                } else {
                    throw new Error("Default 'aes' decryptor not available.");
                }
            }
        } catch (pipelineSetupError) {
            this.emit("error", pipelineSetupError);
            throw pipelineSetupError;
        }

        await pipeline(streamToProcess, this, async function* (src) {
            for await (const { key, value } of src) {
                yield { key, value };
            }
        });
    }

    async configStream(options = {}) {
        this.initMetrics();
        this.currentConfig = {};
        this.lineBuffer = "";
        const _stopLoadTimer = this.loadDuration?.startTimer() || (() => {});

        const filePath = options.path || path.resolve(process.cwd(), ".env");
        try {
            await this._streamToTemp(filePath, options);

            if (this.schemaValidator) {
                const { valid, errors } = await this.schemaValidator(this.currentConfig);
                if (!valid) {
                    this.validationFailures.inc(errors ? errors.length : 1);
                    _stopLoadTimer();
                    return { errors };
                }
            }

            const changed = [];
            for (const k in this.currentConfig) {
                if (Object.prototype.hasOwnProperty.call(this.currentConfig, k)) {
                    if (process.env[k] === undefined || options.override) {
                        process.env[k] = this.currentConfig[k];
                        changed.push(k);
                    }
                }
            }

            changed.forEach((k) => {
                (this.subscribers.get(k) || []).forEach((fn) => fn(this.currentConfig[k]));
            });

            const emittedConfig = { ...this.currentConfig };
            this.emit("loaded", emittedConfig);
            this.loadCounter.inc();
            _stopLoadTimer();
            return { parsed: { ...this.currentConfig } };
        } catch (err) {
            this.emit("error", err);
            this.validationFailures.inc();
            _stopLoadTimer();
            return { error: err };
        }
    }

    async configFromSource(fetchFn, options = {}) {
        this.initMetrics();
        const temp = {};
        try {
            await fetchFn(temp, options);
            if (this.schemaValidator) {
                const { valid, errors } = await this.schemaValidator(temp);
                if (!valid) return { errors };
            }
            const changed = [];
            for (const k in temp) {
                if (process.env[k] === undefined || options.override) {
                    process.env[k] = temp[k];
                    changed.push(k);
                }
            }
            this.currentConfig = temp;
            changed.forEach((k) => {
                (this.subscribers.get(k) || []).forEach((fn) => fn(temp[k]));
            });
            this.emit(options.emit || "loaded", temp);
            return { parsed: temp };
        } catch (err) {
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
                return await this._httpGetJson(urlString, lib, { timeout: timeoutMs, headers: fetchOptions.headers });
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
                const data = await this._httpGetJson(url, http);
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
                const data = await this._httpGetJson(opts.url, protocol);
                Object.assign(temp, data);
            },
            { emit: "httpLoaded", source: "http", ...opts }
        );
    }

    _httpGetJson(urlString, lib, requestOptions = {}) {
        return new Promise((resolve, reject) => {
            let parsedUrl;
            try {
                parsedUrl = new URL(urlString);
            } catch (e) {
                const err = new Error(`Invalid URL: ${urlString}. ${e.message}`);
                err.isUrlParseError = true;
                return reject(err);
            }

            const options = {
                hostname: parsedUrl.hostname,
                port: parsedUrl.port || (lib === require("https") ? 443 : 80),
                path: parsedUrl.pathname + parsedUrl.search,
                method: "GET",
                timeout: requestOptions.timeout || 5000,
                ...(requestOptions.headers && { headers: requestOptions.headers }),
            };

            const req = lib.request(options, (res) => {
                let responseBody = "";
                if (res.statusCode < 200 || res.statusCode >= 300) {
                    res.resume();
                    const error = new Error(`Request Failed to ${urlString}. Status Code: ${res.statusCode}`);
                    error.statusCode = res.statusCode;
                    error.isHttpError = true;
                    return reject(error);
                }
                res.setEncoding("utf8");
                res.on("data", (chunk) => {
                    responseBody += chunk;
                });
                res.on("end", () => {
                    try {
                        resolve(JSON.parse(responseBody));
                    } catch (e) {
                        const err = new Error(`Failed to parse JSON response from ${urlString}: ${e.message}`);
                        err.isParseError = true;
                        err.body = responseBody;
                        reject(err);
                    }
                });
            });

            req.on("timeout", () => {
                const error = new Error(`Request to ${urlString} timed out after ${options.timeout}ms`);
                error.isTimeoutError = true;
                req.destroy(error);
            });

            req.on("error", (networkError) => {
                if (!networkError.isTimeoutError) {
                    networkError.isNetworkError = true;
                }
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
        const baseFile = options.baseFile || path.resolve(process.cwd(), ".env");
        const env = options.env || process.env.NODE_ENV;
        const envFile = options.envFile || (env ? path.resolve(process.cwd(), `.env.${env}`) : null);
        this.currentConfig = {};

        if (
            await fs.promises
                .access(baseFile, fs.constants.R_OK)
                .then(() => true)
                .catch(() => false)
        ) {
            await this._streamFile(baseFile, options);
        }
        if (
            envFile &&
            (await fs.promises
                .access(envFile, fs.constants.R_OK)
                .then(() => true)
                .catch(() => false))
        ) {
            await this._streamFile(envFile, options);
        }
        Object.entries(this.currentConfig).forEach(([k, v]) => (process.env[k] = v));
        const merged = { ...this.currentConfig };
        this.emit("cascadeLoaded", merged);
        return { parsed: merged };
    }

    async saveStream(options = {}) {
        const filePath = options.path || path.resolve(process.cwd(), ".env");
        const entries = Object.entries(this.currentConfig || {});

        const readable = Readable.from(
            entries.map(([key, value]) => {
                const formattedValue = this._formatEnvValue(value);
                return `${key}=${formattedValue}\n`;
            })
        );

        try {
            await pipeline(readable, createWriteStream(filePath, { encoding: options.encoding || "utf8" }));
            this.emit("saved", { path: filePath, config: this.currentConfig });
            return { saved: true, path: filePath, config: this.currentConfig };
        } catch (err) {
            this.emit("error", err);
            return { error: err };
        }
    }

    watchStream(options = {}) {
        const filePath = options.path || path.resolve(process.cwd(), ".env");
        if (this._watcher) this._watcher.close();
        this._watcher = fs.watch(filePath, (eventType) => {
            if (eventType === "change") {
                clearTimeout(this._watchDebounce);
                this._watchDebounce = setTimeout(async () => {
                    await this.configStream(options);
                    const toEmit = options.maskSensitive === false ? this.currentConfig : this.maskConfig(this.currentConfig, options.maskKeys);
                    this.emit("reloaded", toEmit);
                }, options.debounceMs || 100);
            }
        });
        this.watchersGauge?.set(1);
        return this._watcher;
    }

    listenToSignal(options = {}) {
        const signal = options.signal || "SIGHUP";
        process.on(signal, async () => {
            try {
                const { parsed } = await this.configStream(options);
                const toEmit = options.maskSensitive === false ? parsed : this.maskConfig(parsed, options.maskKeys);
                this.emit("signalReloaded", { signal, parsed: toEmit });
            } catch (err) {
                this.emit("error", err);
            }
        });
    }

    closeWatch() {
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
        const keysToMask = maskKeys || ["API_KEY", "DB_PASSWORD", "SECRET", "TOKEN", "PASSWORD"];
        const masked = {};
        for (const key in config) {
            if (Object.prototype.hasOwnProperty.call(config, key)) {
                const upperKey = key.toUpperCase();
                const shouldMask = keysToMask.some(mask => upperKey.includes(mask));
                masked[key] = shouldMask ? "****" : config[key];
            }
        }
        return masked;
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
                value = this.resolveInterpolation(value, obj);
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
        const debounceMs = options.debounceMs || this.watchDebounceMs || 100;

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

        if (this._watcher) {
            this._watcher.close();
        }

        this._watcher = fs.watch(filePath, (eventType) => {
            if (eventType === "change") {
                clearTimeout(this._watchDebounce);
                this._watchDebounce = setTimeout(async () => {
                    if (options.debug || this.debug) this.logger.info(`File change detected for ${filePath}. Reloading via watch()...`, { path: filePath });
                    try {
                        const result = await this.configStream({ ...options, path: filePath });
                        if (result && (result.error || result.errors)) {
                            if (options.debug || this.debug) this.logger.error(`Error reloading ${filePath} during watch:`, { error: result.error || result.errors, path: filePath });
                            this.validationFailures.inc();
                            return;
                        }
                        const toEmit = options.maskSensitive === false ? this.currentConfig : this.maskConfig(this.currentConfig, options.maskKeys || this.maskKeys);
                        this.emit("reloaded", toEmit);
                        this.reloadCounter.inc();
                        this.consecutiveFailures = 0;
                        this._currentBackoff = this.backoffBaseMs;
                        if (options.debug || this.debug) this.logger.info(`Configuration reloaded successfully from ${filePath} via watch().`, { path: filePath });
                    } catch (reloadErr) {
                        if (options.debug || this.debug) this.logger.error(`Unexpected error during ${filePath} reload via watch():`, { error: reloadErr.message, path: filePath });
                        this.emit("error", reloadErr);
                        this.validationFailures.inc();
                    }
                }, debounceMs);
            }
        });

        if (options.debug || this.debug) this.logger.info(`Watching ${filePath} for changes via watch()...`, { path: filePath });
        this.watchersGauge?.set(1);
        return this._watcher;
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
                this.reloadCounter.inc();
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

    get(key) {
        return process.env[key];
    }
    has(key) {
        return Object.prototype.hasOwnProperty.call(process.env, key);
    }
    toObject() {
        return { ...(this.currentConfig || {}) };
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
    return d.configStream(options);
};

Dotenv.loadAndWatch = async function loadAndWatch(options = {}) {
    const d = new Dotenv(options);
    const res = await d.configStream(options);
    try {
        d.watchStream(options);
    } catch {}
    return { instance: d, ...res };
};

Dotenv.prototype.config = Dotenv.prototype.configStream;

export default Dotenv;
