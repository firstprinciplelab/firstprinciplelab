'use strict';

// src/submodules/router/index.js

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import path from 'node:path';
import { EventEmitter } from "node:events";

// --- 1. JS Fallback ---
import { Radix } from "./radix.js";

// --- 2. C++ Accelerator (Via Bridge) ---
// This uses the bridge file we created to safely load the binary
import { NativeRouter } from "../native/index.js";

if (NativeRouter) {
    console.log("⚡ Native C++ Router Activated");
}

const METHOD_OFFSET = {
    'GET': 0, 'HEAD': 1, 'POST': 2, 'PUT': 3,
    'DELETE': 4, 'PATCH': 5, 'OPTIONS': 6, 'CONNECT': 7, 'TRACE': 8
};

function methodToBit(method) {
    const off = METHOD_OFFSET[method];
    return off !== undefined ? 1 << off : 0;
}

const DEFAULTS = {
    caseSensitive: false,
    strictRouting: false,
    ignoreDuplicateSlashes: false,
    trustProxy: false,
    autoHEAD: true,
    autoOPTIONS: true
};

function default404(req, res) {
    if (!res.writableEnded) {
        res.statusCode = 404;
        res.end("Not Found");
    }
}

class Router {
    constructor(options = {}) {
        this.settings = { ...DEFAULTS, ...options };

        if (NativeRouter) {
            this._engine = new NativeRouter();
            this._isNative = true;
        } else {
            this._engine = new Radix({
                caseSensitive: this.settings.caseSensitive,
                strictRouting: this.settings.strictRouting,
                ignoreDuplicateSlashes: this.settings.ignoreDuplicateSlashes
            });
            this._isNative = false;
        }

        this._middlewares = [];
        this._routesByKey = new Map();
        this._pathBits = new Map();
        this._hooks = {
            preMatch: [],
            postMatch: [],
            beforeDispatch: [],
            afterDispatch: [],
            finally: []
        };

        // Host constraints maps (for advanced routing)
        this._hostExact = new Map();
        this._hostWild = new Map();

        // Compile dispatch strategy once
        this._dispatchFn = null;
        this._updateDispatcher();
    }

    // ==========================================
    // Registration API
    // ==========================================

    use(baseOrFn, ...fns) {
        let base = "/", handlers = [];
        if (typeof baseOrFn === "string") { base = baseOrFn; handlers = fns; }
        else { handlers = [baseOrFn, ...fns]; }

        this._middlewares.push({ base, handlers });

        // Register catch-all routes for middleware to work in Native mode
        const allMethods = ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"];
        const compiled = this._composeChain(handlers);
        const path = base === "/" ? "/*" : (base.endsWith("/") ? base + "*" : base + "/*");

        allMethods.forEach(m => {
             if (this._isNative) {
                this._engine.insert(m, path, compiled);
                if (base !== "/") this._engine.insert(m, base, compiled);
             } else {
                this._engine.add(m, path, compiled);
                if (base !== "/") this._engine.add(m, base, compiled);
             }
        });

        // Re-compile dispatcher if needed
        this._updateDispatcher();
        return this;
    }

    group(prefix, optionsOrFn, fn) {
        let options = {};
        let callback = fn;

        if (typeof optionsOrFn === 'function') {
            callback = optionsOrFn;
            options = {};
        } else {
            options = optionsOrFn || {};
        }

        const parent = this;
        const cleanPrefix = prefix === "/" ? "" : (prefix.endsWith("/") ? prefix.slice(0, -1) : prefix);

        if (options.use) {
            const mws = Array.isArray(options.use) ? options.use : [options.use];
            this.use(prefix, ...mws);
        }

        const scopedRouter = {
            group: (subPrefix, subOpts, subFn) => {
                return parent.group(cleanPrefix + subPrefix, subOpts, subFn);
            },
            use: (pathOrFn, ...handlers) => {
                let p = "/";
                let h = [];
                if (typeof pathOrFn === 'string') { p = pathOrFn; h = handlers; }
                else { h = [pathOrFn, ...handlers]; }
                const fullPath = cleanPrefix + (p === "/" ? "" : p);
                return parent.use(fullPath || "/", ...h);
            },
            route: (method, path, meta, ...handlers) => {
                return parent._add(method, cleanPrefix + path, meta || {}, handlers);
            }
        };

        ["get", "post", "put", "delete", "patch", "head", "options", "all"].forEach(m => {
            scopedRouter[m] = (path, ...handlers) => scopedRouter.route(m.toUpperCase(), path, {}, ...handlers);
        });

        if (callback) callback(scopedRouter);
        return this;
    }

    // Shorthands
    route(method, path, meta, ...handlers) { return this._add(method, path, meta || {}, handlers); }
    get(p, ...h) { return this._add("GET", p, {}, h); }
    post(p, ...h) { return this._add("POST", p, {}, h); }
    put(p, ...h) { return this._add("PUT", p, {}, h); }
    delete(p, ...h) { return this._add("DELETE", p, {}, h); }
    patch(p, ...h) { return this._add("PATCH", p, {}, h); }
    head(p, ...h) { return this._add("HEAD", p, {}, h); }
    options(p, ...h) { return this._add("OPTIONS", p, {}, h); }
    all(p, ...h) { ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"].forEach(m => this._add(m, p, {}, h)); return this; }

    _add(method, path, meta, handlers) {
        if (!handlers.length) throw new Error(`Route ${method} ${path} missing handler`);

        // Resolve Relevant Middlewares
        const relevantMW = [];
        for (const mw of this._middlewares) {
            if (path === mw.base || path.startsWith(mw.base === "/" ? "/" : mw.base + "/")) {
                relevantMW.push(...mw.handlers);
            }
        }

        const fullChain = [...relevantMW, ...handlers];
        const compiledHandler = this._composeChain(fullChain);

        if (this._isNative) {
            this._engine.insert(method, path, compiledHandler);
        } else {
            this._engine.add(method, path, compiledHandler);
        }

        // Metadata tracking
        this._routesByKey.set(`${method} ${path}`, { method, path, meta });
        this._pathBits.set(path, (this._pathBits.get(path) || 0) | methodToBit(method));

        // Auto HEAD
        if (method === "GET" && this.settings.autoHEAD) {
            const headKey = `HEAD ${path}`;
            if (!this._routesByKey.has(headKey)) {
                if (this._isNative) this._engine.insert("HEAD", path, compiledHandler);
                else this._engine.add("HEAD", path, compiledHandler);
                this._pathBits.set(path, (this._pathBits.get(path) || 0) | methodToBit("HEAD"));
            }
        }

        this._updateDispatcher();
        return this;
    }

    _composeChain(fns) {
        return function composedHandler(req, res, done) {
            let i = 0;
            function dispatch(err) {
                if (err) return done(err);
                const fn = fns[i++];
                if (!fn) return done();
                try { return fn(req, res, dispatch); } catch (err) { return dispatch(err); }
            }
            return dispatch();
        };
    }

    // ==========================================
    // Dispatch Logic
    // ==========================================

    _updateDispatcher() {
        // Switch between Fast and Full dispatch based on hooks usage
        const hasHooks = Object.values(this._hooks).some(arr => arr.length > 0);
        this.dispatch = hasHooks ? this._dispatchFull.bind(this) : this._dispatchFast.bind(this);
    }

    // ⚡ FAST PATH (No Pooling, Direct Access)
    async _dispatchFast(req, res) {
        const method = req.method;
        // Optimization: Native 'req.url' access is faster than creating URL object
        const fullUrl = req.url || "/";
        const qIndex = fullUrl.indexOf('?');
        const url = qIndex !== -1 ? fullUrl.substring(0, qIndex) : fullUrl;

        let match;
        if (this._isNative) {
            match = this._engine.lookup(method, url);
        } else {
            match = this._engine.lookup(method, url);
        }

        if (!match) return this._handleNoMatch(method, url, res);

        // Assign params directly to the native object
        req.params = match.params;

        try {
            const next = (err) => {
                if (err) throw err;
                this._handleNoMatch(method, url, res);
            };

            // Execute Handler
            // req/res are ALREADY the native objects with your mixins/subclass
            const result = match.handler(req, res, next);
            if (result && typeof result.then === 'function') await result;

        } catch (err) {
            this._handleError(err, res);
        }
    }

    // 🐢 FULL PATH (With Hooks)
    async _dispatchFull(req, res) {
        const method = req.method;
        const fullUrl = req.url || "/";
        const qIndex = fullUrl.indexOf('?');
        const url = qIndex !== -1 ? fullUrl.substring(0, qIndex) : fullUrl;

        if (this._hooks.preMatch.length) {
            await this._runHooks(this._hooks.preMatch, req, res);
            if (res.writableEnded) return;
        }

        let match;
        if (this._isNative) {
             match = this._engine.lookup(method, url);
        } else {
             match = this._engine.lookup(method, url);
        }

        if (this._hooks.postMatch.length) await this._runHooks(this._hooks.postMatch, req, res, match);
        if (!match) return this._handleNoMatch(method, url, res);

        req.params = match.params;

        try {
            if (this._hooks.beforeDispatch.length) await this._runHooks(this._hooks.beforeDispatch, req, res);

            const next = (err) => {
                if (err) throw err;
                this._handleNoMatch(method, url, res);
            };
            const result = match.handler(req, res, next);
            if (result && typeof result.then === 'function') await result;

            if (this._hooks.afterDispatch.length) await this._runHooks(this._hooks.afterDispatch, req, res);

        } catch (err) {
            this._handleError(err, res);
        } finally {
            if (this._hooks.finally.length) await this._runHooks(this._hooks.finally, req, res);
        }
    }

    _handleNoMatch(method, url, res) {
        if (this.settings.autoOPTIONS && method === "OPTIONS") {
             res.statusCode = 204; res.end(); return;
        }
        default404(null, res);
    }

    _handleError(err, res) {
        console.error(err);
        if (!res.headersSent) res.statusCode = 500;
        if (!res.writableEnded) res.end('Internal Server Error');
    }

    async _runHooks(hooks, ...args) {
        for (let i = 0; i < hooks.length; i++) await hooks[i](...args);
    }

    compile() { this._updateDispatcher(); return this; }
}

export default Router;
export { Router };
