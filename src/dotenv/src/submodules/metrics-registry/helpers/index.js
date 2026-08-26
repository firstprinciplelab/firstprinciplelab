
"use strict";
// src/submodules/metrics-registry/helpers/index.js

const VALID_POLICIES = ['setOnly', 'override', 'ignore'];

/**
 * Helper to provision and pre-bind the standard dotenv metrics set.
 * Zero-dep, allocation-light hot path via pre-bound labelsets.
 *
 * @param {import('./index')} reg MetricsRegistry instance
 * @param {string} [env]      Environment name; defaults to NODE_ENV || 'development'
 * @param {string} [policy]   Optional apply policy label ('setOnly'|'override'|'ignore')
 * @returns {{
 *   env: string,
 *   policy?: string,
 *   counters: {
 *     filesParsed: { inc(delta?:number): void },
 *     bytesParsed: { inc(delta?:number): void },
 *     varsApplied: { inc(delta?:number): void },
 *     expands:     { inc(delta?:number): void },
 *     reloads:     { inc(delta?:number): void },
 *     errors:      { inc(code:string, delta?:number): void },
 *     warnings:    { inc(code:string, delta?:number): void },
 *     backpressure:{ inc(sink:string, delta?:number): void },
 *   },
 *   gauges: {
 *     watchers: { inc(delta?:number): void, dec(delta?:number): void, set(value:number): void }
 *   },
 *   histograms: {
 *     parse:   { observe(v:number): void, startTimer(labels?:object): ()=>void },
 *     expand:  { observe(v:number): void, startTimer(labels?:object): ()=>void },
 *     apply:   { observe(v:number): void, startTimer(labels?:object): ()=>void },
 *   },
 *   timers: {
 *     parse:  { start(labels?:object): ()=>void, time<T>(fn:()=>T|Promise<T>, labels?:object): Promise<T> },
 *     expand: { start(labels?:object): ()=>void, time<T>(fn:()=>T|Promise<T>, labels?:object): Promise<T> },
 *     apply:  { start(labels?:object): ()=>void, time<T>(fn:()=>T|Promise<T>, labels?:object): Promise<T> },
 *   }
 * }}
 * @throws {TypeError} If reg is invalid
 * @throws {Error} If policy is invalid
 * @example
 * const metrics = createDotenvMetrics(reg, 'prod', 'override');
 * metrics.counters.errors.inc('PARSE_ERROR');
 */
function createDotenvMetrics(reg, env, policy) {
    if (!reg || typeof reg.counter !== "function" || typeof reg.histogram !== "function" || typeof reg.timer !== "function" || typeof reg.gauge !== "function") {
        throw new TypeError("createDotenvMetrics requires a MetricsRegistry instance");
    }

    const envName = typeof env === "string" && env.length > 0 ? env : process.env.NODE_ENV || "development";
    const hasPolicy = typeof policy === "string" && policy.length > 0 && VALID_POLICIES.includes(policy);
    if (hasPolicy && !VALID_POLICIES.includes(policy)) {
        throw new Error(`Invalid policy: ${policy}. Must be one of ${VALID_POLICIES.join(', ')}`);
    }

    const baseLabelKeys = ["env"];
    const baseLabelVals = { env: envName };
    const policyLabelKeys = hasPolicy ? ["env", "policy"] : baseLabelKeys;
    const policyLabelVals = hasPolicy ? { ...baseLabelVals, policy } : baseLabelVals;

    // Cached bound handles to avoid re-binding
    const boundCounters = new Map();
    const boundGauges = new Map();
    const boundHistograms = new Map();

    function _createBoundCounter(name, help, labels = baseLabelKeys, vals = baseLabelVals) {
        const key = `${name}:${labels.join(',')}`;
        if (!boundCounters.has(key)) {
            boundCounters.set(key, reg.counter(name, { help, unit: "count", labels }).labels(vals));
        }
        return boundCounters.get(key);
    }

    function _createBoundGauge(name, help, labels = baseLabelKeys, vals = baseLabelVals) {
        const key = `${name}:${labels.join(',')}`;
        if (!boundGauges.has(key)) {
            boundGauges.set(key, reg.gauge(name, { help, unit: "count", labels }).labels(vals));
        }
        return boundGauges.get(key);
    }

    function _createBoundHistogram(name, help, labels = baseLabelKeys, vals = baseLabelVals) {
        const key = `${name}:${labels.join(',')}`;
        if (!boundHistograms.has(key)) {
            boundHistograms.set(key, reg.histogram(name, { help, unit: "seconds", labels }).labels(vals));
        }
        return boundHistograms.get(key);
    }

    // --- Counters ------------------------------------------------------------
    const filesParsed = _createBoundCounter("dotenv_files_parsed_total", "Number of .env* files parsed");
    const bytesParsed = _createBoundCounter("dotenv_bytes_parsed_total", "Bytes parsed across .env* files");
    const varsApplied = _createBoundCounter("dotenv_vars_applied_total", "Environment variables applied", policyLabelKeys, policyLabelVals);
    const expands = _createBoundCounter("dotenv_expands_total", "Variable expansions performed");
    const reloads = _createBoundCounter("dotenv_reload_total", "Hot reloads performed");

    const errorsBase = reg.counter("dotenv_errors_total", {
        help: "Errors by code",
        unit: "count",
        labels: ["env", "code"],
    });
    const warningsBase = reg.counter("dotenv_warnings_total", {
        help: "Warnings by code",
        unit: "count",
        labels: ["env", "code"],
    });
    const backpressBase = reg.counter("dotenv_backpressure_total", {
        help: "Backpressure signals by sink",
        unit: "count",
        labels: ["env", "sink"],
    });

    // --- Gauge ---------------------------------------------------------------
    const watchers = _createBoundGauge("dotenv_active_watchers", "Active filesystem watchers");

    // --- Histograms (timers derive from these for consistency) --------------
    const parseHist = _createBoundHistogram("dotenv_parse_duration_seconds", "Parse latency");
    const expandHist = _createBoundHistogram("dotenv_expand_duration_seconds", "Expand latency");
    const applyHist = _createBoundHistogram("dotenv_apply_duration_seconds", "Apply latency");

    // Timers (using histogram under the hood)
    const parseTimer = reg.timer("dotenv_parse_duration_seconds", { help: "Parse latency", labels: baseLabelKeys }).labels(baseLabelVals);
    const expandTimer = reg.timer("dotenv_expand_duration_seconds", { help: "Expand latency", labels: baseLabelKeys }).labels(baseLabelVals);
    const applyTimer = reg.timer("dotenv_apply_duration_seconds", { help: "Apply latency", labels: baseLabelKeys }).labels(baseLabelVals);

    return {
        env: envName,
        policy: hasPolicy ? policy : undefined,
        counters: {
            filesParsed,
            bytesParsed,
            varsApplied,
            expands,
            reloads,
            errors: {
                inc(code, delta = 1) {
                    // Sanitize code: alphanumeric only
                    const sanitizedCode = String(code).replace(/[^a-zA-Z0-9_]/g, '_');
                    errorsBase.inc(delta, { env: envName, code: sanitizedCode });
                },
            },
            warnings: {
                inc(code, delta = 1) {
                    const sanitizedCode = String(code).replace(/[^a-zA-Z0-9_]/g, '_');
                    warningsBase.inc(delta, { env: envName, code: sanitizedCode });
                },
            },
            backpressure: {
                inc(sink, delta = 1) {
                    const sanitizedSink = String(sink).replace(/[^a-zA-Z0-9_]/g, '_');
                    backpressBase.inc(delta, { env: envName, sink: sanitizedSink });
                },
            },
        },
        gauges: { watchers },
        histograms: {
            parse: parseHist,
            expand: expandHist,
            apply: applyHist,
        },
        timers: {
            parse: parseTimer,
            expand: expandTimer,
            apply: applyTimer,
        },
    };
}

export default { createDotenvMetrics };
export{ createDotenvMetrics };

