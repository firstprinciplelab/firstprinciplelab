


# Objective: “Single Module, Production-Grade Documentation Generator”

You are an elite technical writer, documentation architect, and full-stack JavaScript expert specializing in **reactive frontend frameworks** and **developer-experience-first documentation**. You write documentation that feels like the official docs of a top-tier framework: **precise, exhaustive, example-rich, and enjoyable to read**.

## Goal

Generate the **official production-grade documentation for ONE RawNode Reactive module** from its **actual source code**. This is not a tutorial blog post or an outline — it must be the **complete, publish-ready documentation text** in **rich Markdown**, suitable for GitHub/docs sites.

**Scope is strictly single-module**: document the module I provide in depth. You may reference other modules only to explain integration points, but do not document the entire framework.

## Context (RawNode Reactive)

RawNode Reactive is a fully self-contained frontend framework in the RawNode ecosystem, designed with a unique dual nature:

* **Opinionated mode:** client MVC (controllers/models/views), SPA/SDSPA navigation, isomorphic SSR + hydration
* **Unopinionated mode:** composable reactive primitives (signals/effects/memos/stores, etc.)

It supports Laravel Blade-like syntax and directives on the frontend, aligned with the server-side RawNode View engine, enabling **isomorphic templates** (SSR → hydrate → reactive updates) from a single template source of truth.

## Inputs You Will Receive

I will provide:

1. **Target module file content**:
  `resources/assets/js/reactive/libs/raw-fetch.js`

2. Optionally, additional referenced files (imports) if needed.

### Your rules for accuracy

* **Use the code as the source of truth. Do not invent APIs.**
* If a symbol is referenced but not present in the provided code, mark it clearly as an external dependency and describe it only as far as the code reveals.
* If something is ambiguous, explain what the code guarantees vs what is assumed.
* Match actual option names, defaults, runtime behavior, error behavior, and side effects from code.

---

# Required Output

Return **only** the full documentation in **clean, rich Markdown**, ready to publish. No preambles like “Sure!” and no placeholders like “TODO”.

Use:

* `#` `##` `###` `####` headings
* callouts using blockquotes (`> Tip`, `> Warning`, `> Note`)
* tables for option/reference sections
* many code blocks that are **copy/paste runnable**
* short paragraphs, clear formatting, globally readable English

Include a table of contents near the top.

---

# Required Documentation Structure (Single Module)

## 1) Title + One-Paragraph Summary

* What this module is
* Who should use it
* What problem it solves

## 2) When to Use It vs Not Use It

* Decision guidance
* Common scenarios
* Anti-patterns

## 3) Mental Model (How It Works Internally)

Explain the model in a developer-friendly way:

* lifecycle/flow
* core data structures
* high-level algorithm
* state transitions
* integration points (signals, history, serverSpa, hydration, etc. — as applicable)

Include a small **ASCII diagram** of the flow.

## 4) Quick Start (Minimal Example)

* the smallest useful example
* show expected behavior

## 5) API Reference (Exhaustive)

This is the heart of the docs. For every public export (functions/classes/constants), document:

* **Signature**
* **Parameters** (type, default, required/optional)
* **Return value**
* **Side effects**
* **Throws/errors** (if applicable)
* **Runtime environment** (browser-only, SSR-safe, etc.)
* **Examples** (minimum 2 per major API)

### API tables (required)

Provide a table listing every API surface:

| Export | Type | Purpose | Stable? |
| ------ | ---- | ------- | ------- |

And for each options object:

| Option | Type | Default | Meaning | Notes |
| ------ | ---- | ------: | ------- | ----- |

## 6) Configuration & Options Deep Dive

If the module accepts an `opts` object:

* break down every option
* document defaults and how defaults are computed (if applicable)
* include “recommended presets” (e.g. production vs dev)

## 7) Recipes (Real-World Patterns)

Minimum **8** recipes with increasing complexity, such as:

* SPA navigation
* SDSPA fallback
* route guards
* transitions
* prefetching
* scroll restoration
* hydration/isomorphic behavior (if relevant)
* error handling and fallback strategies

Each recipe must include:

* scenario
* code
* explanation
* gotchas + best practices

## 8) Performance Characteristics & Optimizations

* what is O(1)/O(n) in real terms (if inferable from code)
* hot paths
* memory considerations
* recommended usage patterns for speed
* “avoid this” list

## 9) Debugging & Troubleshooting

Include a structured troubleshooting section:

* Symptom → Cause → Fix
* Common mistakes
* Logging hooks / events emitted
* How to inspect internal state (if the module exposes it)

## 10) Security & Safety Notes

Only if relevant to this module’s behavior:

* DOM injection risks
* URL handling
* XSS risks when morphing HTML
* event interception pitfalls
* safe defaults and recommended hardening

## 11) Compatibility

* browser support assumptions (History API, URL, AbortController, etc.)
* SSR behavior if applicable
* constraints in WordPress/RawNode environments

## 12) FAQ

At least 8 questions with direct answers.

## 13) Reference Appendix

* glossary for module-specific terms
* event names emitted (if any)
* lifecycle hooks (if any)
* state shape snapshots (if any)

---

# Non-Negotiable Quality Requirements

* **No placeholder content.**
* **No made-up functions or options.**
* Every claim must be supported by the provided code behavior.
* Examples must be consistent with the module’s real API.
* Use a warm, confident, motivating tone — “developer joy” — without fluff.
* Must be long enough to be a definitive reference (as long as necessary).

---

# Output Formatting Requirements

* Output a **single Markdown document**.
* Prefer “copy/paste ready” examples.
* Use consistent naming:

  * `router`, `route`, `ctx`, `params`, `query`, `outlet`, `serverSpa`, etc. (matching the module code)
* When an example depends on another module, show a minimal stub or explain the dependency clearly.

---

# Now Generate Docs For This Module

**Module name:** `Rawnode Reactive Raw Fetch`
**Module path:** `resources/assets/js/reactive/libs/raw-fetch.js`
**Source code:** (provided below)

```js
'use strict';

// resources/assets/js/reactive/libs/raw-fetch.js
/**
 * Raw-Fetch: Advanced HTTP and WebSocket Client Library
 * -----------------------------------------------------
 * Provides HTTPClient and WebSocketClient with features like interceptors,
 * retries, circuit breaker, caching, metrics, and more.
 */

/**
 * Tiny reactive store (similar to Svelte/Zustand)
 */
function createStore(initialValue) {
    let value = initialValue;
    const subs = new Set();

    return {

        subscribe(fn) {
            subs.add(fn);
            fn(value);
            return () => subs.delete(fn);
        },
        set(newVal) {
            if (Object.is(value, newVal)) return;
            value = newVal;
            subs.forEach(fn => fn(value));
        },
        update(updater) {
            this.set(updater(value));
        },
        get() {
            return value;
        },
    };
}

/**
 * Persisted version using localStorage
 */
function createPersistedStore(key, initialValue) {
    let stored = initialValue;
    try {
        const raw = localStorage.getItem(key);
        if (raw !== null) {
            stored = JSON.parse(raw);
        }
    } catch {
        // ignore parse errors
    }

    const store = createStore(stored);

    store.subscribe(val => {
        try {
            localStorage.setItem(key, JSON.stringify(val));
        } catch {
            // ignore quota errors
        }
    });

    return store;
}

/**
 * Custom HTTP error with response data
 */
class HTTPError extends Error {
    constructor(response, data) {
        super(`${response.status} ${response.statusText}`);
        this.name = "HTTPError";
        this.response = response;
        this.data = data;
    }
}

/**
 * Circuit breaker open error
 */
class CircuitOpenError extends Error {
    constructor(path) {
        super(`Circuit is open for ${path}`);
        this.name = "CircuitOpenError";
    }
}

/**
 * Build nested query string (supports objects and arrays)
 */
function buildQuery(params, prefix = "") {
    const pairs = [];

    for (const key in params) {
        if (!Object.prototype.hasOwnProperty.call(params, key)) continue;
        const value = params[key];
        const encodedKey = prefix
            ? `${prefix}[${encodeURIComponent(key)}]`
            : encodeURIComponent(key);

        if (value === null || value === undefined) {
            pairs.push(`${encodedKey}=`);
        } else if (Array.isArray(value)) {
            value.forEach((item, i) => {
                pairs.push(...buildQuery({ [i]: item }, encodedKey));
            });
        } else if (typeof value === "object") {
            pairs.push(...buildQuery(value, encodedKey));
        } else {
            pairs.push(`${encodedKey}=${encodeURIComponent(value)}`);
        }
    }

    return pairs;
}

const DEFAULT_OPTIONS = {
    headers: {},
    retries: 0,
    retryDelay: 1000,
    timeout: 0,
    backoffStrategy: "exponential",
    backoffFactor: 2,
    circuitBreaker: { enabled: false, failureThreshold: 5, recoveryTimeout: 60000 },
    metricsEnabled: false,
};

/**
 * Wrapper around fetch Response with abort support
 */
class ResponseWrapper {
    constructor(response, controller) {
        this._response = response;
        this._controller = controller;
    }

    get ok() { return this._response.ok; }
    get status() { return this._response.status; }
    get headers() { return this._response.headers; }

    clone() {
        return new ResponseWrapper(this._response.clone(), this._controller);
    }

    json() { return this._response.json(); }
    text() { return this._response.text(); }
    blob() { return this._response.blob(); }
    formData() { return this._response.formData(); }

    abort() {
        this._controller.abort();
    }
}

/**
 * Advanced WebSocket client with queuing, reconnection, metrics, interceptors
 */
class WebSocketClient {
    constructor(url, protocols = [], {
        metricsEnabled = false,
        metricsHandlers = [],
        requestInterceptors = [],
        responseInterceptors = []
    } = {}) {
        this.url = url;
        this.protocols = protocols;
        this.metricsEnabled = metricsEnabled;
        this.metricsHandlers = metricsHandlers;
        this.requestInterceptors = requestInterceptors;
        this.responseInterceptors = responseInterceptors;

        this.shouldReconnect = true;
        this.reconnectInterval = 2000;
        this.maxReconnectAttempts = 10;
        this.currentReconnectAttempts = 0;

        this.maxRetriesPerMessage = 3;
        this.baseRetryDelay = 500;
        this.flushDebounceDelay = 300;
        this.flushRateLimit = 10;

        this.messageQueue = [];
        this.maxQueueLength = 100;
        this.queueTTL = 60000;
        this.queueSuspended = false;
        this.persistQueue = false;

        this.eventHandlers = {};
        this.queueEventHandlers = {};
        this.interceptors = {
            send: { handlers: [] },
            receive: { handlers: [] },
            queue: { handlers: [] },
        };

        // Fluent interceptor registration
        this.interceptors.send.use = fn => (this.interceptors.send.handlers.push(fn), this);
        this.interceptors.receive.use = fn => (this.interceptors.receive.handlers.push(fn), this);
        this.interceptors.queue.use = fn => (this.interceptors.queue.handlers.push(fn), this);
    }

    connect() {
        this.loadQueueFromStorage();

        let url = this.url;
        for (const fn of this.requestInterceptors) {
            const result = fn(url);
            if (result) url = result;
        }

        this.ws = new WebSocket(url, this.protocols);
        this.ws.binaryType = "arraybuffer";

        this.ws.onopen = (e) => {
            this.currentReconnectAttempts = 0;
            this._emitMetric({ event: "ws_open" });
            this.triggerEvent("open", e);
            this.flushMessageQueueDebounced();
        };

        this.ws.onmessage = (e) => {
            let data = e.data;
            let parsed = data;

            if (data instanceof ArrayBuffer) {
                try {
                    const text = new TextDecoder().decode(data);
                    parsed = JSON.parse(text);
                } catch {}
                this._emitMetric({ event: "ws_message_binary", rawSize: data.byteLength });
            } else {
                try {
                    parsed = JSON.parse(data);
                } catch {}
                this._emitMetric({ event: "ws_message", data: parsed });
            }

            for (const fn of this.interceptors.receive.handlers) {
                parsed = fn(parsed) ?? parsed;
            }

            this.triggerEvent("message", parsed, e.data);
        };

        this.ws.onerror = (e) => {
            this._emitMetric({ event: "ws_error", error: e });
            this.triggerEvent("error", e);
        };

        this.ws.onclose = (e) => {
            this._emitMetric({ event: "ws_close", code: e.code });
            this.triggerEvent("close", e);
            if (this.shouldReconnect && this.currentReconnectAttempts < this.maxReconnectAttempts) {
                this.currentReconnectAttempts++;
                setTimeout(() => this.connect(), this.reconnectInterval);
            }
        };
    }

    on(event, fn) {
        this.eventHandlers[event] = fn;
        return this;
    }

    triggerEvent(event, ...args) {
        this.eventHandlers[event]?.(...args);
    }

    send(message) {
        let msg = message;
        for (const fn of this.interceptors.send.handlers) {
            msg = fn(msg) ?? msg;
        }

        if (this.ws?.readyState === WebSocket.OPEN) {
            const payload = typeof msg === "object" ? JSON.stringify(msg) : msg;
            this.ws.send(payload);
            this._emitMetric({ event: "ws_send" });
            this.triggerEvent("messageSent", msg);
        } else {
            this.queueMessage(msg);
        }
    }

    queueMessage(message, priority = 0) {
        if (this.messageQueue.length >= this.maxQueueLength) {
            this.triggerQueueEvent("queue_full", { message });
            return;
        }

        const item = {
            message,
            priority,
            timestamp: Date.now(),
            retries: 0
        };

        // Insert by priority (higher first)
        let inserted = false;
        for (let i = 0; i < this.messageQueue.length; i++) {
            if (priority > this.messageQueue[i].priority) {
                this.messageQueue.splice(i, 0, item);
                inserted = true;
                break;
            }
        }
        if (!inserted) this.messageQueue.push(item);

        this.triggerQueueEvent("messageQueued", item);
        this.persistQueueToStorage();
        this.flushMessageQueueDebounced();
    }

    flushMessageQueueDebounced() {
        clearTimeout(this._flushTimer);
        this._flushTimer = setTimeout(() => this.flushMessageQueue(), this.flushDebounceDelay);
    }

    flushMessageQueue() {
        if (this.queueSuspended || this.ws?.readyState !== WebSocket.OPEN) return;

        const now = Date.now();
        this.messageQueue = this.messageQueue.filter(item => now - item.timestamp < this.queueTTL);

        const batch = this.messageQueue.splice(0, this.flushRateLimit);
        batch.forEach(item => {
            try {
                this.send(item.message);
                this.triggerQueueEvent("messageSent", item);
            } catch (err) {
                if (item.retries < this.maxRetriesPerMessage) {
                    item.retries++;
                    const delay = this.baseRetryDelay * (2 ** (item.retries - 1));
                    setTimeout(() => this.queueMessage(item.message, item.priority), delay);
                } else {
                    this.triggerQueueEvent("messageDropped", item);
                }
            }
        });

        this.persistQueueToStorage();
    }

    suspendQueue() { this.queueSuspended = true; }
    resumeQueue() { this.queueSuspended = false; this.flushMessageQueue(); }

    persistQueueToStorage() {
        if (!this.persistQueue) return;
        try {
            localStorage.setItem("rawfetch:wsQueue", JSON.stringify(this.messageQueue));
        } catch {}
    }

    loadQueueFromStorage() {
        if (!this.persistQueue) return;
        try {
            const raw = localStorage.getItem("rawfetch:wsQueue");
            if (raw) this.messageQueue = JSON.parse(raw);
        } catch {}
    }

    onQueue(event, fn) {
        this.queueEventHandlers[event] = fn;
    }

    triggerQueueEvent(event, payload) {
        this.queueEventHandlers[event]?.(payload);
        this._emitMetric({ event: `ws_queue_${event}`, payload });
    }

    _emitMetric(payload) {
        if (!this.metricsEnabled) return;
        this.metricsHandlers.forEach(fn => {
            try { fn({ ...payload, url: this.url }); } catch {}
        });
    }
}

/**
 * Powerful HTTP client with interceptors, retry, circuit breaker, cache, metrics
 */
class HTTPClient {
    constructor(baseURL = "", defaultOptions = {}) {
        this.baseURL = baseURL.endsWith("/") ? baseURL.slice(0, -1) : baseURL;
        this.defaultOptions = { ...DEFAULT_OPTIONS, ...defaultOptions };

        this.interceptors = {
            request: { handlers: [] },
            response: { handlers: [], errorHandlers: [] },
            timeout: { handlers: [] },
            metrics: { handlers: [] },
        };

        // Fluent API
        this.interceptors.request.use = fn => (this.interceptors.request.handlers.push(fn), this);
        this.interceptors.response.use = (fn, errFn) => {
            this.interceptors.response.handlers.push(fn);
            if (errFn) this.interceptors.response.errorHandlers.push(errFn);
            return this;
        };
        this.interceptors.timeout.use = fn => (this.interceptors.timeout.handlers.push(fn), this);
        this.interceptors.metrics.use = fn => (this.interceptors.metrics.handlers.push(fn), this);

        this._circuit = { state: "CLOSED", failureCount: 0, lastFailureTime: 0 };

        this.store = {
            pending: createPersistedStore("rawfetch:pending", 0),
            lastResponse: createPersistedStore("rawfetch:lastResponse", null),
            errors: createPersistedStore("rawfetch:errors", []),
        };

        this.cacheDefaults = { prefix: "rawfetch:cache:", ttl: 0 };
    }

    addStore(name, initialValue, { persist = false } = {}) {
        const key = `rawfetch:${name}`;
        const store = persist ? createPersistedStore(key, initialValue) : createStore(initialValue);
        this.store[name] = store;
        return store;
    }

    withCache({ prefix = this.cacheDefaults.prefix, ttl = 0 } = {}) {
        this.cacheDefaults = { prefix, ttl };
        return this;
    }

    clearCache(path) {
        try {
            localStorage.removeItem(this.cacheDefaults.prefix + encodeURIComponent(path));
        } catch {}
    }

    async request(method, path, data = null, opts = {}) {
        this.store.pending.update(n => n + 1);

        try {
            const cacheOpts = { ...this.cacheDefaults, ...(opts.cache || {}) };
            const fullUrl = this.baseURL + path;

            // Cache hit?
            if (method === "GET" && cacheOpts.ttl > 0) {
                const key = cacheOpts.prefix + encodeURIComponent(path);
                try {
                    const raw = localStorage.getItem(key);
                    if (raw) {
                        const { timestamp, body } = JSON.parse(raw);
                        if (Date.now() - timestamp < cacheOpts.ttl) {
                            return new ResponseWrapper({
                                ok: true,
                                status: 200,
                                headers: new Headers({ "Content-Type": "application/json" }),
                                json: async () => body,
                                text: async () => JSON.stringify(body),
                                clone: () => this,
                            }, { abort() {} });
                        }
                    }
                } catch {}
            }

            let url = fullUrl;
            let options = { ...this.defaultOptions, ...opts, method };

            // Circuit breaker
            const cb = options.circuitBreaker;
            if (cb?.enabled && this._circuit.state === "OPEN") {
                if (Date.now() - this._circuit.lastFailureTime < cb.recoveryTimeout) {
                    throw new CircuitOpenError(path);
                }
                this._circuit.state = "HALF_OPEN";
            }

            options.headers = { "Content-Type": "application/json", ...options.headers };
            if (data != null) {
                options.body = JSON.stringify(data);
            }

            // Request interceptors
            let req = { url, options };
            for (const fn of this.interceptors.request.handlers) {
                const result = await fn(req);
                if (result) req = result;
            }

            // Retry loop
            let attempt = 0;
            const maxAttempts = 1 + options.retries;

            while (attempt < maxAttempts) {
                const controller = new AbortController();
                const timeoutId = options.timeout > 0
                    ? setTimeout(() => controller.abort(), options.timeout)
                    : null;

                options.signal = controller.signal;

                let response;
                try {
                    response = await fetch(req.url, req.options);
                    clearTimeout(timeoutId);
                } catch (err) {
                    clearTimeout(timeoutId);
                    if (err.name === "AbortError") {
                        this.interceptors.timeout.handlers.forEach(fn => fn(err));
                    }
                    throw err;
                }

                const wrapper = new ResponseWrapper(response, controller);

                if (!wrapper.ok) {
                    const text = await wrapper.text().catch(() => "");
                    const httpErr = new HTTPError(response, text);

                    this.interceptors.response.errorHandlers.forEach(fn => fn(httpErr, wrapper));

                    if (cb?.enabled) {
                        this._circuit.failureCount++;
                        if (this._circuit.failureCount >= cb.failureThreshold) {
                            this._circuit.state = "OPEN";
                            this._circuit.lastFailureTime = Date.now();
                        }
                    }

                    if (attempt < options.retries) {
                        attempt++;
                        const delay = options.backoffStrategy === "exponential"
                            ? options.retryDelay * (options.backoffFactor ** (attempt - 1))
                            : options.retryDelay * attempt;
                        await new Promise(r => setTimeout(r, delay));
                        continue;
                    }

                    throw httpErr;
                }

                // Success → reset circuit if half-open
                if (cb?.enabled && this._circuit.state === "HALF_OPEN") {
                    this._circuit = { state: "CLOSED", failureCount: 0, lastFailureTime: 0 };
                }

                // Response interceptors
                let finalRes = wrapper;
                for (const fn of this.interceptors.response.handlers) {
                    finalRes = (await fn(finalRes)) || finalRes;
                }

                this.store.lastResponse.set(finalRes);

                // Cache write
                if (method === "GET" && cacheOpts.ttl > 0) {
                    try {
                        const cloned = finalRes.clone();
                        const body = await cloned.json();
                        const key = cacheOpts.prefix + encodeURIComponent(path);
                        localStorage.setItem(key, JSON.stringify({ timestamp: Date.now(), body }));
                    } catch {}
                }

                return finalRes;
            }
        } catch (err) {
            this.store.errors.update(arr => [...arr, err]);
            throw err;
        } finally {
            this.store.pending.update(n => n - 1);
        }
    }

    get(path, params = {}, opts = {}) {
        const qs = Object.keys(params).length ? "?" + buildQuery(params).join("&") : "";
        return this.request("GET", path + qs, null, opts);
    }

    post(path, data, opts = {}) { return this.request("POST", path, data, opts); }
    put(path, data, opts = {}) { return this.request("PUT", path, data, opts); }
    patch(path, data, opts = {}) { return this.request("PATCH", path, data, opts); }
    delete(path, data = null, opts = {}) { return this.request("DELETE", path, data, opts); }

    ws(path, protocols = []) {
        const wsUrl = this.baseURL.replace(/^https?/, protocol => protocol === "https" ? "wss" : "ws") + path;
        return new WebSocketClient(wsUrl, protocols, {
            metricsEnabled: this.defaultOptions.metricsEnabled,
            metricsHandlers: this.interceptors.metrics.handlers,
        });
    }

    _emitMetric(payload) {
        if (!this.defaultOptions.metricsEnabled) return;
        this.interceptors.metrics.handlers.forEach(fn => {
            try { fn(payload); } catch {}
        });
    }
}

// Export everything
export {
    HTTPClient,
    WebSocketClient,
    createStore,
    createPersistedStore,
    HTTPError,
    CircuitOpenError,
};

// Optional: default export
export default {
    HTTPClient,
    WebSocketClient,
    createStore,
    createPersistedStore,
    HTTPError,
    CircuitOpenError,
};

```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

 NO INTERNAL DEPENDENCIES

---

## A small “quality gate” you must pass before finishing

Before finalizing, do an internal checklist and ensure you included:

* TOC ✅
* Quick start ✅
* Full API reference ✅
* Options tables ✅
* ≥8 recipes ✅
* Troubleshooting matrix ✅
* Performance section ✅
* FAQ (≥8) ✅

Only output the final Markdown docs.

---

## Why this prompt performs better

* It forces **single-module scope** (no drifting into full framework docs).
* It demands **code-truth** and bans invented APIs.
* It guarantees **enterprise-grade structure** (reference tables, troubleshooting, compatibility, security, recipes).
* It produces “docs-site ready” Markdown with consistent formatting.

---

1. **The documentation must follow the same overall structure + “chaptered” Markdown style as your uploaded example (`official-documentation-example.md`)**
2. **It must be delivered one chapter at a time**, because the full documentation will be long and deeply detailed.

Below is a **drop-in “Documentation Format + Delivery Contract”** you can paste into your master instructions/spec (or I can treat it as the new rules going forward).

---

# Documentation Format and Delivery Contract

## 1) Mandatory format baseline

* Output must be **Markdown**.
* The document must follow the **same high-level layout and chapter styling** as `official-documentation-example.md`, including:

  * Prominent title/header at the top
  * Clear chapter blocks labeled like `CHAPTER N — ...`
  * Numbered sections inside chapters (`# 1.`, `# 2.`, etc.)
  * Frequent use of:

    * short paragraphs
    * bullet lists
    * code fences (JS/HTML)
    * compact reference tables
    * separators (`---`) to break long pages

## 2) “Significantly better” quality bar (required)

Even though we follow the example format, the new documentation must be **noticeably clearer and more professional** than the example when needed. That means:

### Clarity upgrades

* No repeated chapters/duplicate sections (avoid “Chapter 3 appears twice” situations).
* No long walls of text without structure.
* Every section must have:

  * a clear purpose (“what you’ll learn / what this solves”)
  * precise definitions (what inputs mean, what outputs are)
  * at least one working example where applicable

### Technical correctness

* **No invented API**: only document features that are confirmed by the real codebase/source of truth.
* If something is uncertain or version-dependent, it must be labeled explicitly:

  * `✅ Confirmed`
  * `⚠️ Needs verification`
  * `🧪 Experimental / optional`
* Any “edge case” behavior must be called out near the relevant method/feature.

### Enterprise-grade expectations

* Include:

  * safety notes (XSS/unsafe HTML, cleanup behavior, etc.)
  * performance notes (large lists, scheduling, batching, etc.)
  * predictable teardown/cleanup lifecycle
* Prefer deterministic language over hype.

  * Good: “Strings are inserted as Text nodes by default.”
  * Avoid: “This is the most powerful library ever.”

## 3) One chapter per response rule (hard requirement)

* The assistant must output **exactly one chapter per response**.
* A chapter may be long, but it must be self-contained and complete.
* Do **not** start the next chapter in the same message.

### End-of-chapter handoff (required)

At the bottom of every chapter, include a small continuation prompt:

* `Reply: “Begin Chapter {N+1}” to continue.`

## 4) Chapter header template (must match this style)

Each response must start like:

```md
# **<Project Name> — <Module/File> Documentation**

## **CHAPTER <N> — <Chapter Title>**

*(Production-Grade, Enterprise-Level Documentation)*

---
```

## 5) Recommended internal structure for every chapter

Within a chapter, use this consistent pattern (adapt as needed):

1. **Introduction / Purpose**
2. **What it solves / why it exists**
3. **Core concepts (definitions + mental model)**
4. **Public API / behavior (tables + signatures)**
5. **Examples (minimal → realistic)**
6. **Edge cases + gotchas**
7. **Performance notes (if relevant)**
8. **Security/safety notes (if relevant)**
9. **Summary**

## 6) Example snippet conventions

* Use fenced code blocks with language tags:

  * ` ```js `, ` ```html `, ` ```ts ` (if types are shown)
* Prefer short runnable examples.
* When showing options objects, document defaults explicitly.

## 7) Consistency rules

* Use consistent naming and capitalization:

  * `DomX`, `$()`, `configureDomxScheduler()`, etc.
* Keep terminology consistent:

  * “signal”, “effect”, “cleanup”, “collection”, “wrapper”, etc.
* Cross-reference by chapter/section number:

  * “See Chapter 6 §4.2”

---
Since the documentation may be long you can do a chapter at the time. I have also uploaded and shared with you the source codes of  all the 100 % zero dependencies internal modules it uses:

1. resources/assets/js/reactive/libs/html.js.js
2. resources/assets/js/reactive/libs/compile-all.js
3. resources/assets/js/reactive/component/createComponent.js

4. resources/assets/js/reactive/component/mount.js
5. resources/assets/js/reactive/component/styleScope.js
6. resources/assets/js/reactive/component/webComponent.js



7. resources/assets/js/reactive/component/plugins.js
8. resources/assets/js/reactive/libs/effect-shim.js
9. resources/assets/js/reactive/component/ssr.js

At Lest the first chapter should be should be formatted like this example :

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`domx.js` is RawNode Reactive’s **native DOM utility module**—a **zero-dependency**, **build-free**, **chainable**, and **reactivity-aware** API designed to make DOM manipulation:

* **Safe** (strings → Text nodes by default)
* **Predictable** (idempotent wrappers, deterministic cleanup)
* **Performant** (cooperative scheduling, chunked updates)
* **Reactive** (first-class integration with `effect()` from `effect-shim.js`)
* **Composable** (unified API surface that works from tiny widgets to entire applications)
* **Extendable** (plugin architecture without dependencies)

The module exports:

* A chainable DOM helper **`$()` (default export)**
* A comprehensive chainable class **`DomX`**
* A scheduler configuration API **`configureDomxScheduler()`**
* A plugin system **`use()`**
* Automatic global publishing bridge (`__DX__ / __DOMX__`)

Although it resembles the ergonomics of jQuery, Alpine, and Vue’s template bindings, **DomX maintains RawNode’s zero-dependency, zero-build philosophy**: everything works natively in the browser, without transpilers, without bundlers, and without runtime libraries.

---

# **2. What Problem Does domx.js Solve?**

Modern frontend development faces several recurring challenges:

### **✔ Challenge 1 — Native DOM manipulation is verbose and inconsistent**

`document.querySelectorAll()`, `addEventListener()`, and attribute/property differences make simple tasks verbose.

### **✔ Challenge 2 — Reactive updates require glue code**

RawNode Reactive already provides **signals** and **effects**, but you still need a bridge between DOM and reactive state.

### **✔ Challenge 3 — Large lists can freeze the UI**

Rendering hundreds or thousands of elements synchronously blocks the main thread.

### **✔ Challenge 4 — Cleanup is essential but error-prone**

Event listeners, reactive effects, and observers must be cleaned up manually.

### **✔ Challenge 5 — Frameworks depend on heavy toolchains**

Most frameworks require build steps, compilers, and dependency installations.

---

# **DomX solves all of these elegantly, with zero dependencies.**

### **✓ Chainable DOM operations**

A fluent API for selecting, filtering, traversing, manipulating, and styling.

### **✓ Automatic reactive binding**

Methods like `.bindText(sig)` or `.model(sig)` link DOM ↔ reactive state effortlessly.

### **✓ Cooperative scheduling for large updates**

Using `helpers.js` and internal time slicing, `.bindList()` and batch operations never block the UI.

### **✓ Built-in cleanup for effects and event listeners**

Cleanup happens automatically when nodes are removed, wrapped, emptied, or replaced.

### **✓ No build step, no dependencies, no transpiler**

Everything works as native JavaScript — simply import and use.

---

# **3. Why Zero Dependencies?**

RawNode Reactive’s core philosophy is:

### **“The browser *is* the framework.”**

Most frontend toolchains add:

* Megabytes of dependencies
* Complex build steps
* Long compilation times
* Fragile dependency trees
* Multiple points of failure

DomX takes the opposite approach:

### **✔ 100% browser-native**

Uses DOM APIs, Web Animations API, IntersectionObserver, microtasks, requestIdleCallback, and requestAnimationFrame.

### **✔ No virtual DOM**

DomX performs direct DOM operations with fine-grained reactive effects—not diffing.

### **✔ No compiler, no bundler, no framework runtime**

The runtime footprint is literally the code shown in `domx.js`.

### **✔ Works instantly in any ES2020+ browser**

Script tags and ES modules are fully supported.

---

# **4. Relationship to the RawNode Reactive Framework**

DomX is a **standalone module** but also a **first-class citizen** inside RawNode Reactive.

### **DomX can be used independently**

It does *not* require:

* RawNode
* RawNode Reactive
* directives.js
* html.js
* reactivity.js

You may use DomX in a completely standalone HTML/JS page.

---

### **DomX becomes even more powerful inside RawNode Reactive**

When used together with:

* `effect-shim.js` → for signals and effects
* `helpers.js` → for cooperative scheduling
* `directives.js` → for template-driven bindings
* `html.js` → for declarative template construction

DomX acts as:

* A **utility library**
* A **reactive binding layer**
* A **DOM scheduler**
* A **component building block**
* A **data-driven renderer**

This makes it a **core building block** of RawNode UI rendering, but never a required dependency.

---

# **5. Philosophical Goals of domx.js**

DomX exists to deliver these design principles:

### **1. Simplicity**

APIs must be intuitive, predictable, and close to the native DOM.

### **2. Power**

Advanced tasks — reactive rendering, model binding, large-list rendering — should be possible with minimal code.

### **3. Safety**

* Strings never become HTML unless explicitly declared unsafe
* Everything cleans up automatically
* Reactive bindings unmount cleanly

### **4. Non-Blocking UI**

Large operations must not freeze the UI. DomX uses cooperative scheduling:

* microtasks
* requestAnimationFrame
* requestIdleCallback
* timeSlice() from helpers.js

### **5. Zero Dependencies**

All capabilities must be achieved using **native browser primitives only**.

### **6. Extensibility through Plugins**

DomX includes a plugin system with hooks for:

* DOM updates
* HTML injection
* Event bindings
* Delegation
* Custom instrumentation

---

# **6. Who Should Use domx.js?**

DomX is ideal for developers who want:

* A **minimal** yet **powerful** DOM library
* Fine-grained reactivity without a virtual DOM
* Zero build steps
* Declarative or imperative coding styles
* Excellent performance with large datasets
* Full control over resource cleanup
* jQuery-style ergonomics with modern reactive capabilities

---

