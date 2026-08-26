"use strict";


// src/submodules/router/build.js

import { performance } from "node:perf_hooks";
import { METHOD_BITS, allowHeaderFromBits } from "./utils.js";

const ALLOW_ORDER = ["GET", "HEAD", "POST", "PUT", "DELETE", "PATCH", "OPTIONS", "CONNECT", "TRACE"];

// Fixed latency bucket edges in milliseconds (tiny, low-overhead)
// Choose pragmatic ranges to cover sub-ms to ~1s+; final bucket is ">= last edge".
const LATENCY_BUCKETS_MS = Object.freeze([0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 250, 500, 1000]);

function createMetrics() {
    const edges = LATENCY_BUCKETS_MS;
    const buckets = new Uint32Array(edges.length + 1);
    const counters = { hits: 0, _2xx: 0, _4xx: 0, _5xx: 0 };

    function observe(ms, statusCode) {
        counters.hits++;
        const s = statusCode | 0;
        if (s >= 200 && s < 300) counters._2xx++;
        else if (s >= 400 && s < 500) counters._4xx++;
        else if (s >= 500) counters._5xx++;

        let i = 0;
        while (i < edges.length && ms > edges[i]) i++;
        buckets[i]++;
    }

    function percentile(p) {
        const total = counters.hits;
        if (total === 0) return 0;
        const target = Math.ceil(total * p);
        let cum = 0;
        for (let i = 0; i < buckets.length; i++) {
            cum += buckets[i];
            if (cum >= target) {
                return i < edges.length ? edges[i] : Infinity;
            }
        }
        return edges[edges.length - 1];
    }

    function snapshot() {
        return {
            hits: counters.hits,
            status: { "2xx": counters._2xx, "4xx": counters._4xx, "5xx": counters._5xx },
            p50: percentile(0.5),
            p95: percentile(0.95),
            p99: percentile(0.99),
            buckets: { edges, counts: Array.from(buckets) },
        };
    }

    return { edges, buckets, counters, observe, percentile, snapshot };
}

// Compile a per-route pipeline (no per-request arrays/next)
function compilePipeline(route, hooks, compat) {
    const chain = {
        onRequest: hooks.onRequest || [],
        preParsing: hooks.preParsing || [],
        preValidation: hooks.preValidation || [],
        preHandler: hooks.preHandler || [],
        onSend: hooks.onSend || [],
        onResponse: hooks.onResponse || [],
        onError: hooks.onError || [],
    };
    const handlers = route.handlers || [];
    const metrics = route.metrics; // created in compile(); tiny struct

    // Native mode (no next)
    if (!compat) {
        const onErr = chain.onError.length ? chain.onError[0] : null;
        return async function compiled(req, res) {
            const t0 = performance.now();
            let statusHint = 200;
            try {
                for (let i = 0; i < chain.onRequest.length; i++) await chain.onRequest[i](req, res);
                for (let i = 0; i < chain.preParsing.length; i++) await chain.preParsing[i](req, res);
                for (let i = 0; i < chain.preValidation.length; i++) await chain.preValidation[i](req, res);
                for (let i = 0; i < chain.preHandler.length; i++) await chain.preHandler[i](req, res);
                for (let i = 0; i < handlers.length; i++) await handlers[i](req, res);
                for (let i = 0; i < chain.onSend.length; i++) await chain.onSend[i](req, res);
                for (let i = 0; i < chain.onResponse.length; i++) await chain.onResponse[i](req, res);
            } catch (e) {
                statusHint = 500;
                if (onErr) return onErr(e, req, res);
                throw e;
            } finally {
                const dur = performance.now() - t0;
                const sc = res && res.statusCode ? res.statusCode : statusHint;
                if (metrics && typeof metrics.observe === "function") metrics.observe(dur, sc);
            }
        };
    }

    // Compat mode (Express-like next)
    return function compiled(req, res) {
        const t0 = performance.now();
        let idx = -1;
        let errSeen = false;
        const seq = [].concat(chain.onRequest, chain.preParsing, chain.preValidation, chain.preHandler, handlers, chain.onSend, chain.onResponse);
        function next(err) {
            if (err) {
                errSeen = true;
                if (chain.onError && chain.onError.length) return chain.onError[0](err, req, res, () => {});
                throw err;
            }
            idx++;
            if (idx >= seq.length) return;
            return seq[idx](req, res, next);
        }
        try {
            return next();
        } finally {
            const dur = performance.now() - t0;
            const sc = res && res.statusCode ? res.statusCode : errSeen ? 500 : 200;
            if (metrics && typeof metrics.observe === "function") metrics.observe(dur, sc);
        }
    };
}

function compile(router) {
    if (router._compiled) return router;

    // Auto-HEAD: if GET exists and HEAD missing for same path, mark allow bit and synthesize handler
    if (router.settings.autoHEAD) {
        for (const [path, bits] of router._pathBits.entries()) {
            const hasGet = !!(bits & METHOD_BITS.GET);
            const hasHead = !!(bits & METHOD_BITS.HEAD);
            if (hasGet && !hasHead) {
                const rec = router._routesByKey.get("GET " + path);
                if (rec) {
                    const headRec = { ...rec, method: "HEAD", methodBitset: METHOD_BITS.HEAD, routeId: rec.routeId + "#HEAD", handlers: rec.handlers };
                    router._routesByKey.set("HEAD " + path, headRec);
                    router._pathBits.set(path, bits | METHOD_BITS.HEAD);
                    // register structurally into HEAD tree (points to the same node chain)
                    router._trees.HEAD.insert(path, headRec);
                }
            }
        }
    }

    // Ensure per-route metrics exist (tiny fixed-structure)
    for (const rec of router._routesByKey.values()) {
        if (!rec.metrics) rec.metrics = createMetrics();
    }

    // Compile pipelines
    // Emit compile:start once per compile (gated; not on request path)
    if (router && typeof router.__emitCompileStart === "function") {
        router.__emitCompileStart({ routes: router._routesByKey.size });
    }

    // Compile pipelines
    for (const rec of router._routesByKey.values()) {
        if (!rec.compiled) {
            const chain = router._hooksFor(rec.base || "");
            const compiled = compilePipeline(rec, chain, router._compat === true);
            rec.compiled = compiled;

            // Emit per-route compile meta (gated; never runs on request path)
            if (router && typeof router.__emitCompileRoute === "function") {
                // Compute the pipeline size deterministically (handlers + all hook stages)
                const pipelineCount =
                    (chain.onRequest ? chain.onRequest.length : 0) +
                    (chain.preParsing ? chain.preParsing.length : 0) +
                    (chain.preValidation ? chain.preValidation.length : 0) +
                    (chain.preHandler ? chain.preHandler.length : 0) +
                    (Array.isArray(rec.handlers) ? rec.handlers.length : 0) +
                    (chain.onSend ? chain.onSend.length : 0) +
                    (chain.onResponse ? chain.onResponse.length : 0);

                router.__emitCompileRoute(rec, {
                    pipelineCount,
                    handlersCount: Array.isArray(rec.handlers) ? rec.handlers.length : 0,
                    compiledFnArity: typeof compiled === "function" ? compiled.length : undefined,
                });
            }
        }
    }

    //router._compiled = true;
    if (router && typeof router.__emitCompileEnd === "function") {
        router.__emitCompileEnd({ routes: router._routesByKey.size });
    }
    router._compiled = true;

    return router;
}

// Precompute method bitset from an array like ['GET','POST']
function toMethodBits(methods) {
    let bits = 0;
    for (let i = 0; i < methods.length; i++) {
        const m = methods[i].toUpperCase();
        // bit order: GET=1<<0, HEAD=1<<1, POST=1<<2, PUT=1<<3, DELETE=1<<4, PATCH=1<<5, OPTIONS=1<<6, CONNECT=1<<7
        bits |= m === "GET" ? 1 << 0 : m === "HEAD" ? 1 << 1 : m === "POST" ? 1 << 2 : m === "PUT" ? 1 << 3 : m === "DELETE" ? 1 << 4 : m === "PATCH" ? 1 << 5 : m === "OPTIONS" ? 1 << 6 : m === "CONNECT" ? 1 << 7 : 0;
    }
    return bits;
}

export default { compile, toMethodBits, allowHeaderFromBits };
export { compile, toMethodBits, allowHeaderFromBits };
