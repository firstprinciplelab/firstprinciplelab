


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
  `resources/assets/js/reactive/core/Engine.js`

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

**Module name:** `Rawnode Reactive Engine`
**Module path:** `resources/assets/js/reactive/core/Engine.js`
**Source code:** (provided below)

```js

'use strict';

// resources/assets/js/reactive/core/Engine.js
import { Lexer } from "../parser/Lexer.js";
import { Parser } from "../parser/Parser.js";
import { Compiler } from "../compiler/Compiler.js";
import { effect, reactive } from "../libs/reactivity.js";
import { compileAll } from "../libs/compile-all.js";
import "../libs/dom.js";
import { StyleScoper } from "./StyleScoper.js";
import { createComponent, mount } from "../component/index.js";
import { createCache } from "../libs/create-cache.js";
import { loadView } from "./ViewLoader.js";

const morph = (typeof window !== "undefined" && window.rawnodelivedom) || null;


/**
 * ------------------------------------------------------------
 * Blade-ish HTML helpers (escape, safeHtml, attributes, slots)
 * ------------------------------------------------------------
 */

// Used by @parent replacement in sections/yields (compiled output embeds this too)
const __RN_PARENT_TOKEN = '\u0000__RN_PARENT__\u0000';

// Unwrap RawNode signals/computeds (same detection as createProxy)
const __rnUnwrap = (v) => {
    if (typeof v === 'function' && v) {
        const isSignal = typeof v.set === 'function';
        const isComputed = v._isComputed === true;
        if (isSignal || isComputed) return v();
    }
    return v;
};

const __RN_ESCAPE_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
};
const __RN_ESCAPE_RE = /[&<>"']/g;

const __rnEscape = (value) => {
    const v = __rnUnwrap(value);

    if (v === null || v === undefined) return '';

    // Treat safe objects as already-escaped (Laravel-like Htmlable)
    if (typeof v === 'object') {
        if (v.__rnSafeHtml || v.__rnAttrBag) return String(v);
        if (typeof v.toHtml === 'function') return String(v.toHtml());
    }

    const str = String(v);
    return str.replace(__RN_ESCAPE_RE, (ch) => __RN_ESCAPE_MAP[ch] || ch);
};

class __RNSafeHtml {
    constructor(html) {
        this.__rnSafeHtml = 1;
        this.html = String(html ?? '');
    }
    toString() { return this.html; }
    valueOf() { return this.html; }
    toHtml() { return this.html; }
}

const safeHtml = (html) => {
    const v = __rnUnwrap(html);
    if (v && typeof v === 'object' && v.__rnSafeHtml) return v;
    return new __RNSafeHtml(v);
};

const __RN_SAFE_ATTR_NAME = /^[a-zA-Z_:][a-zA-Z0-9:._-]*$/;

function __rn_normClass(value) {
    if (!value) return [];
    if (typeof value === 'string') return value.trim().split(/\s+/).filter(Boolean);
    if (Array.isArray(value)) return value.flatMap(__rn_normClass);
    if (typeof value === 'object') {
        return Object.entries(value)
            .filter(([, v]) => !!__rnUnwrap(v))
            .map(([k]) => k);
    }
    return [String(value)];
}

function __rn_mergeClass(a, b) {
    const out = [];
    const seen = new Set();
    for (const c of [...__rn_normClass(a), ...__rn_normClass(b)]) {
        if (!c) continue;
        if (seen.has(c)) continue;
        seen.add(c);
        out.push(c);
    }
    return out.join(' ');
}

function __rn_normStyle(value) {
    if (!value) return {};
    if (typeof value === 'string') {
        const obj = {};
        value.split(';').map(s => s.trim()).filter(Boolean).forEach(pair => {
            const i = pair.indexOf(':');
            if (i === -1) return;
            const k = pair.slice(0, i).trim();
            const v = pair.slice(i + 1).trim();
            if (k) obj[k] = v;
        });
        return obj;
    }
    if (Array.isArray(value)) {
        return value.reduce((acc, v) => Object.assign(acc, __rn_normStyle(v)), {});
    }
    if (typeof value === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            if (v === null || v === undefined || v === false) continue;
            out[k] = String(__rnUnwrap(v));
        }
        return out;
    }
    return {};
}

function __rn_mergeStyle(a, b) {
    const A = __rn_normStyle(a);
    const B = __rn_normStyle(b);
    const merged = { ...A, ...B };
    return Object.entries(merged).map(([k, v]) => `${k}: ${v}`).join('; ');
}

class AttributesBag {
    constructor(attrs = {}) {
        this.__rnAttrBag = 1;
        this.__rnSafeHtml = 1; // so {{ $attributes }} doesn't escape
        this.attrs = { ...(attrs || {}) };
    }

    all() { return { ...this.attrs }; }
    has(key) { return Object.prototype.hasOwnProperty.call(this.attrs, key); }
    get(key, def = null) { return this.has(key) ? this.attrs[key] : def; }

    forget(key) {
        if (Array.isArray(key)) key.forEach(k => delete this.attrs[k]);
        else if (key != null) delete this.attrs[key];
        return this;
    }

    only(keys = []) {
        const keep = new Set(Array.isArray(keys) ? keys : [keys]);
        const out = {};
        for (const [k, v] of Object.entries(this.attrs)) {
            if (keep.has(k)) out[k] = v;
        }
        return new AttributesBag(out);
    }

    except(keys = []) {
        const drop = new Set(Array.isArray(keys) ? keys : [keys]);
        const out = {};
        for (const [k, v] of Object.entries(this.attrs)) {
            if (!drop.has(k)) out[k] = v;
        }
        return new AttributesBag(out);
    }

    merge(more = {}) {
        const next = { ...this.attrs };
        const m = more || {};
        for (const [k, v] of Object.entries(m)) {
            if (k === 'class') next[k] = __rn_mergeClass(next[k], v);
            else if (k === 'style') next[k] = __rn_mergeStyle(next[k], v);
            else next[k] = v;
        }
        return new AttributesBag(next);
    }

    class(value) { return this.merge({ class: value }); }
    style(value) { return this.merge({ style: value }); }

    toString() {
        const parts = [];
        for (const [k, vRaw] of Object.entries(this.attrs)) {
            if (vRaw === null || vRaw === undefined || vRaw === false) continue;
            if (!__RN_SAFE_ATTR_NAME.test(k)) continue;

            if (vRaw === true) {
                parts.push(` ${k}`);
                continue;
            }

            const v = __rnEscape(vRaw);
            parts.push(` ${k}="${v}"`);
        }
        return parts.join('');
    }
}

function __rn_createSlotsBag(slotsObj) {
    const slots = slotsObj || Object.create(null);
    const trim = (v) => String(v ?? '').trim();

    const has = (name) => {
        const key = String(name ?? '');
        return Object.prototype.hasOwnProperty.call(slots, key) && trim(slots[key]) !== '';
    };

    const render = (name, def = '') => {
        const key = String(name ?? '');
        return has(key) ? safeHtml(trim(slots[key])) : safeHtml(def);
    };

    const any = () => Object.keys(slots).some(k => trim(slots[k]) !== '');

    const fallthrough = (name, def = '') => has(name) ? safeHtml('') : safeHtml(def);
    const forward = (name) => has(name) ? safeHtml(trim(slots[String(name ?? '')])) : safeHtml('');

    Object.defineProperties(slots, {
        has: { value: has },
        render: { value: render },
        any: { value: any },
        fallthrough: { value: fallthrough },
        forward: { value: forward },
    });

    return slots;
}

function __rn_capitalize(str) {
    const s = String(str ?? '');
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}



// --- Reusable Proxy Factory ---
// Ensures all views (root, includes, components) share consistent signal unwrapping
// and environment access (asset, old, stack, etc).
const createProxy = (targetData) => new Proxy(targetData, {
    get: (target, prop) => {
        // Access store/env first
        if (prop === "$store" && targetData.__store) return targetData.__store;
        if (targetData.__env && targetData.__env[prop]) return targetData.__env[prop];

        const val = target[prop];

        // ✅ Only unwrap true reactive readables (signals/computeds), never arbitrary functions.
        const isSignal = typeof val === "function" && typeof val.set === "function";
        const isComputed = typeof val === "function" && val._isComputed === true;

        if (isSignal || isComputed) {
            const unwrapped = val();
            if (typeof unwrapped === "object" && unwrapped !== null) {
                // Don't reactive-wrap Blade-ish safe objects / attribute bags
                if (unwrapped.__rnSafeHtml || unwrapped.__rnAttrBag) return unwrapped;
                return reactive(unwrapped);
            }
            return unwrapped;
        }

        // Wrap objects (deep reactivity) when accessed
        if (typeof val === "object" && val !== null) {
            // Don't reactive-wrap Blade-ish safe objects / attribute bags
            if (val.__rnSafeHtml || val.__rnAttrBag) return val;
            return reactive(val);
        }

        return val;
    },
});



export class VanillaBlade {
    static _directives = new Map();

    static directive(name, callback) {
        this._directives.set(name, callback);
    }

	constructor(config = {}) {
        console.log("⚡ VanillaBlade Engine v3 (Isomorphic) Initialized");
        this.config = config;

        // 🔥 1. Hydrate Store from Server State
        // This makes PHP variables available as JS Signals immediately

		        // 🔥 1. Hydrate Store from Server State
        // This makes PHP variables available as JS Signals immediately
        const g = typeof globalThis !== "undefined" ? globalThis : {};
        const serverState = (() => {
            // 1) Legacy global (older PHP injector)
            if (g.__RAW_STATE__ && typeof g.__RAW_STATE__ === "object") return g.__RAW_STATE__;

            // 2) Preferred: RawNode SSR/CSR payload (<script type="application/json" id="__RAWNODE_STATE__">)
            if (typeof document !== "undefined") {
                const el = document.getElementById("__RAWNODE_STATE__");
                if (el && el.textContent) {
                    try {
                        const parsed = JSON.parse(el.textContent);
                        if (parsed && parsed.ctx && typeof parsed.ctx === "object") return parsed.ctx;
                        // If someone only stored ctx directly (no wrapper), accept that too.
                        if (parsed && typeof parsed === "object") return parsed;
                    } catch {}
                }
            }

            return {};
        })();

   


        // Initialize cache/store
        this.templateCache = createCache({
            maxSize: 500,
            // bump to invalidate older cached compiled templates (e.g. pre-@props "=>" support)
            persist: { driver: "idb", key: "blade_tpl_v2" },
            ttl: 0,
        });


        // Use provided store or create a new one seeded with server data
        if (config.store) {
            this.store = config.store;
            // Merge server state into existing store
            Object.entries(serverState).forEach(([k, v]) => {
                if (!this.store.cache.has(k)) this.store.cache.set(k, v);
            });
        } else {
            // Create default store
            // We assume you have a createStore/createCache factory available
            // If not, we just use a simple object for internal state for now
            this.store = {
                cache: createCache(),
                // Helper to mimic your Store.js interface if needed
                get: (k) => serverState[k],
            };
             Object.entries(serverState).forEach(([k, v]) => {
                this.store.cache.set(k, v);
            });
        }

        this.scoper = new StyleScoper();
    }

    
    async compile(template) {
        const cachedCode = this.templateCache.get(template);
        if (cachedCode) return cachedCode;

        const tokens = new Lexer(template).tokenize();
        const ast = new Parser(tokens).parse();
        const compiler = new Compiler(ast, {
            libPath: this.config.libPath,
            directives: VanillaBlade._directives
        });
        const jsCode = compiler.compile();

        this.templateCache.set(template, jsCode);
        return jsCode;
    }

    async importCode(jsCode) {
        if (typeof window !== "undefined" && window.URL && window.Blob) {
            const blob = new Blob([jsCode], { type: "text/javascript" });
            const url = URL.createObjectURL(blob);
            try { return await import(url); } finally { URL.revokeObjectURL(url); }
        } else {
            const encoded = Buffer.from(jsCode).toString("base64");
            return await import(`data:text/javascript;base64,${encoded}`);
        }
    }

    _setupEnv(data, viewProxy) {
        if (data.__env) return;

        const self = this;

        // Blade-ish runtime state (per render)
        const stacks = {};
        const onceSet = new Set();
        const onceStack = [];
        const componentStack = [];

        const __normalizeCtxArgs = (extraData, baseCtx) => {
            let locals = extraData;
            let parent = baseCtx;

            // Compiler calls include(view, ctx) when no explicit locals were provided.
            if (!parent && locals && typeof locals === "object" && (locals.__env || locals.$store || locals.__store)) {
                parent = locals;
                locals = {};
            }

            return { locals: (locals && typeof locals === "object") ? locals : {}, parent };
        };

        data.__env = {
            // Asset Helper: Ensures absolute paths from root
            asset: (path) => {
                if (!path) return '';
                return path.startsWith('/') || path.startsWith('http') ? path : '/' + path;
            },

            old: (key, fallback = "") => {
                const oldData = self.store ? self.store.cache.get("old") : {};
                return key.split(".").reduce((o, i) => (o ? o[i] : undefined), oldData) || fallback;
            },

            hasError: (field) => {
                const errors = self.store ? self.store.cache.get("errors") : {};
                return !!errors[field];
            },

            getError: (field) => {
                const errors = self.store ? self.store.cache.get("errors") : {};
                const err = errors[field];
                return Array.isArray(err) ? err[0] : err;
            },

            // escape/json helpers (compiler prefers ctx.__env.escape when present)
            escape: __rnEscape,

            json: (value) => {
                try {
                    const v = __rnUnwrap(value);
                    const json = JSON.stringify(v);
                    // prevent HTML/script breaking
                    return (json ?? '')
                        .replace(/</g, '\\u003c')
                        .replace(/>/g, '\\u003e')
                        .replace(/&/g, '\\u0026');
                } catch (e) {
                    return 'null';
                }
            },

            isEmpty: (value) => {
                const v = __rnUnwrap(value);
                if (v === null || v === undefined) return true;
                if (typeof v === 'string') return v.length === 0;
                if (Array.isArray(v)) return v.length === 0;
                if (typeof v === 'object') return Object.keys(v).length === 0;
                return false;
            },

            toEntries: (value) => {
                const v = __rnUnwrap(value);
                if (v === null || v === undefined) return [];
                if (Array.isArray(v)) return v.entries();
                if (v instanceof Map) return v.entries();
                if (v instanceof Set) return v.entries();
                if (typeof v === 'object') return Object.entries(v);
                if (typeof v?.[Symbol.iterator] === 'function') {
                    return (function* () {
                        let i = 0;
                        for (const item of v) yield [i++, item];
                    })();
                }
                return [];
            },

            // csrf/method (Laravel-like)
            csrfToken: () => String(data.csrfToken ?? data._csrf ?? ''),
            csrfField: () => {
                const tok = String(data.csrfToken ?? data._csrf ?? '');
                return `<input type="hidden" name="_token" value="${__rnEscape(tok)}">`;
            },
            methodField: (method) => {
                const m = String(__rnUnwrap(method) ?? '').toUpperCase();
                return `<input type="hidden" name="_method" value="${__rnEscape(m)}">`;
            },

            // stack helpers
            push: (name, content) => {
                const key = String(__rnUnwrap(name) ?? '');
                if (!stacks[key]) stacks[key] = [];
                stacks[key].push(String(content ?? ''));
            },

            prepend: (name, content) => {
                const key = String(__rnUnwrap(name) ?? '');
                if (!stacks[key]) stacks[key] = [];
                stacks[key].unshift(String(content ?? ''));
            },

            stack: (name, def = '') => {
                const key = String(__rnUnwrap(name) ?? '');
                const out = stacks[key] ? stacks[key].join('') : '';
                return out || String(def ?? '');
            },

            include: async (viewName, extraData = {}, baseCtx = null) => {
                try {
                    const { locals, parent } = __normalizeCtxArgs(extraData, baseCtx);

                    const viewFn = await loadView(viewName);

                    const rawChildCtx = {
                        ...data,
                        ...(parent || {}),
                        ...(locals || {}),
                        __env: data.__env,
                        __store: data.$store
                    };

                    const childCtx = createProxy(rawChildCtx);
                    return await self._executeView(viewFn, childCtx);
                } catch (e) {
                    console.error(`Include error '${viewName}':`, e);
                    return "";
                }
            },

            includeIf: async (viewName, extraData = {}, baseCtx = null) => {
                try {
                    return await data.__env.include(viewName, extraData, baseCtx);
                } catch (e) {
                    return "";
                }
            },

            includeWhen: async (cond, viewName, extraData = {}, baseCtx = null) => {
                if (!__rnUnwrap(cond)) return "";
                return await data.__env.include(viewName, extraData, baseCtx);
            },

            includeUnless: async (cond, viewName, extraData = {}, baseCtx = null) => {
                if (__rnUnwrap(cond)) return "";
                return await data.__env.include(viewName, extraData, baseCtx);
            },

            includeFirst: async (views, extraData = {}, baseCtx = null) => {
                const list = __rnUnwrap(views);
                const arr = Array.isArray(list) ? list : (typeof list === "string" ? [list] : []);
                for (const v of arr) {
                    try {
                        return await data.__env.include(v, extraData, baseCtx);
                    } catch (e) {}
                }
                return "";
            },

            each: async (viewName, items, as = "item", emptyView = "", extraData = {}, baseCtx = null) => {
                const { locals, parent } = __normalizeCtxArgs(extraData, baseCtx);
                const entries = data.__env.toEntries(items);

                let out = "";
                let hasAny = false;

                for (const [key, item] of entries) {
                    hasAny = true;
                    out += await data.__env.include(
                        viewName,
                        { ...(locals || {}), [as]: item, key },
                        parent
                    );
                }

                if (!hasAny && emptyView) {
                    out += await data.__env.include(emptyView, locals, parent);
                }

                return out;
            },

            // @once
            startOnce: (key, startLen) => {
                onceStack.push({ key: __rnUnwrap(key), startLen });
            },

            endOnce: (buffer) => {
                const top = onceStack.pop();
                if (!top) return buffer;

                const content = buffer.slice(top.startLen);
                const actualKey = (top.key === null || top.key === undefined) ? content : String(top.key);

                if (onceSet.has(actualKey)) {
                    return buffer.slice(0, top.startLen);
                }

                onceSet.add(actualKey);
                return buffer;
            },

            // @component / @slot (directive-based component stack)
            startComponent: (name, propsOrStartLen = {}, startLenMaybe = 0, baseCtxMaybe = null) => {
                // compat: startComponent(name, startLen, ctx)
                let props = propsOrStartLen;
                let startLen = startLenMaybe;
                let baseCtx = baseCtxMaybe;

                if (typeof propsOrStartLen === "number") {
                    props = {};
                    startLen = propsOrStartLen;
                    baseCtx = startLenMaybe;
                }

                componentStack.push({
                    isSlot: false,
                    name: __rnUnwrap(name),
                    props: props || {},
                    startLen: startLen || 0,
                    slots: Object.create(null),
                    baseCtx
                });
            },

            startSlot: (name, startLen) => {
                componentStack.push({
                    isSlot: true,
                    name: __rnUnwrap(name) ?? "slot",
                    startLen: startLen || 0
                });
            },

            endSlot: (buffer) => {
                const slotFrame = componentStack.pop();
                if (!slotFrame || !slotFrame.isSlot) return buffer;

                const parent = componentStack[componentStack.length - 1];
                if (!parent || parent.isSlot) return buffer;

                const slotHtml = buffer.slice(slotFrame.startLen).trim();
                parent.slots[String(slotFrame.name)] = slotHtml;

                return buffer.slice(0, slotFrame.startLen);
            },

            endComponent: async (buffer) => {
                const comp = componentStack.pop();
                if (!comp || comp.isSlot) return buffer;

                // Inherit unused slots from parent component (Blade-like)
                const maybeParent = componentStack[componentStack.length - 1];
                if (maybeParent && !maybeParent.isSlot && maybeParent.slots) {
                    for (const [k, v] of Object.entries(maybeParent.slots)) {
                        if (comp.slots[k] === undefined) comp.slots[k] = v;
                    }
                }

                const defaultSlotHtml = buffer.slice(comp.startLen).trim();
                const before = buffer.slice(0, comp.startLen);

                const rendered = await data.__env.renderComponent(
                    comp.name,
                    comp.props,
                    comp.slots,
                    defaultSlotHtml,
                    comp.baseCtx
                );

                return before + rendered;
            },

            // Component rendering helper (for <x-*> tags AND directive-based components)
            renderComponent: async (name, props = {}, slotsOrSlotHtml = {}, slotHtml = "", baseCtx = null) => {
                try {
                    let slots = slotsOrSlotHtml;
                    let defaultSlot = slotHtml;

                    // Back-compat: renderComponent(name, props, slotHtml)
                    if (typeof slotsOrSlotHtml === "string" && slotHtml === undefined) {
                        slots = {};
                        defaultSlot = slotsOrSlotHtml;
                    }

                    // Normalize view lookup:
                    // - Allow dot paths: "components.alert" -> "components/alert"
                    // - Default: "alert" -> "components/alert"
                                      // Normalize component name (Laravel-like):
                    //   <x-chat.user-chat />  -> components/chat/user-chat
                    //   <x-view.main-features-content /> -> components/view/main-features-content
                    //
                    // Also allow @component('some.view') to still work by falling back to "some/view"
                    // if the components/ lookup fails.
                    const __rawName = String(__rnUnwrap(name) ?? "").trim();

                    const __dotToSlash = (s) => String(s ?? "")
                        .trim()
                        .replace(/\\/g, "/")
                        .replace(/\./g, "/")
                        .replace(/\/+/g, "/")
                        .replace(/^\//, "")
                        .replace(/\/$/, "");

                    const __stripComponentPrefix = (s) => {
                        let out = String(s ?? "").trim();
                        if (out.startsWith("x-")) out = out.slice(2);
                        if (out.startsWith("components/")) out = out.slice("components/".length);
                        if (out.startsWith("components.")) out = out.slice("components.".length);
                        return out;
                    };

                    const __fallbackViewName = __dotToSlash(__rawName); // treat as "view name"
                    const __componentBare = __dotToSlash(__stripComponentPrefix(__rawName));
                    const __componentViewName = __componentBare ? `components/${__componentBare}` : "components";

                    let viewFn;

                    // Allow inline component templates (config.components) by multiple keys
                    const __getInlineComponent = (key) => {
                        if (!self.config.components) return null;
                        if (!key) return null;
                        return Object.prototype.hasOwnProperty.call(self.config.components, key)
                            ? self.config.components[key]
                            : null;
                    };

                    const __inlineTpl =
                        __getInlineComponent(__rawName) ||
                        __getInlineComponent(__fallbackViewName) ||
                        __getInlineComponent(__componentViewName) ||
                        __getInlineComponent(__componentBare);

                    if (__inlineTpl != null) {
                        const { html, css, scopeId } = self.scoper.process(__inlineTpl, __rawName || __componentViewName);
                        if (css) self.scoper.inject(css, scopeId);
                        const code = await self.compile(html);
                        const mod = await self.importCode(code);
                        viewFn = mod.default || mod.render;
                    } else {
                        // Try "components/..." first (tag-components behavior),
                        // then fall back to raw view path (directive-based @component flexibility).
                        const __candidates = [];
                        if (__componentViewName) __candidates.push(__componentViewName);
                        if (__fallbackViewName && __fallbackViewName !== __componentViewName) __candidates.push(__fallbackViewName);

                        let __lastErr = null;
                        for (const __cand of __candidates) {
                            try {
                                viewFn = await loadView(__cand);
                                __lastErr = null;
                                break;
                            } catch (e) {
                                __lastErr = e;
                            }
                        }
                        if (!viewFn) throw (__lastErr || new Error(`Component '${__rawName}' not found`));
                    }


                    const attrBag = new AttributesBag(props || {});
                    const slotString = safeHtml(String(defaultSlot ?? "").trim());

                    const slotsObj = (slots && typeof slots === "object") ? { ...slots } : Object.create(null);
                    const slotsBag = __rn_createSlotsBag(slotsObj);

                    const rawCompCtx = {
                        ...data,
                        ...(baseCtx && typeof baseCtx === "object" ? baseCtx : {}),
                        ...(props || {}),

                        // Laravel-ish slots/attributes
                        attributes: attrBag,
                        $attributes: attrBag,

                        slot: slotString,
                        $slot: slotString,

                        slots: slotsBag,
                        $slots: slotsBag,

                        __env: data.__env,
                        __store: data.$store
                    };

                    // Expose named slots like Blade does: $title / title / hasTitle / $hasTitle
                    for (const [k, v] of Object.entries(slotsObj)) {
                        const key = String(k);
                        const trimmed = String(v ?? "").trim();
                        const safe = safeHtml(trimmed);

                        rawCompCtx[key] = safe;
                        rawCompCtx[`$${key}`] = safe;

                        const cap = __rn_capitalize(key.replace(/[^A-Za-z0-9_]/g, ""));
                        const has = trimmed !== "";
                        rawCompCtx[`has${cap}`] = has;
                        rawCompCtx[`$has${cap}`] = has;
                    }

                    const compCtx = createProxy(rawCompCtx);
                    return await self._executeView(viewFn, compCtx);

                } catch (e) {
                    console.error(`Component error '${name}':`, e);
                     // Dev detection:
  // - Explicit: new VanillaBlade({ dev:true }) or { debug:true }
  // - Implicit: localhost
  const isDev =
    !!(self?.config?.dev || self?.config?.debug) ||
    (typeof location !== "undefined" &&
      (location.hostname === "localhost" || location.hostname === "127.0.0.1"));

  // Keep production behavior: don't leak errors to end-users
  if (!isDev) return ``;

  // Minimal HTML-escape so stack traces can't break markup
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");

  const details = String(e?.stack || e?.message || e);

  return `
    <details style="margin:12px 0;padding:10px;border:1px solid #f00;border-radius:8px;background:rgba(255,0,0,0.06);">
      <summary style="cursor:pointer;color:#f00;font-weight:700;">
        Component error: ${esc(name)}
      </summary>
      <pre style="margin:8px 0 0;white-space:pre-wrap;word-break:break-word;color:#f00;">
${esc(details)}
      </pre>
    </details>
  `;
                }
            },

            docsCode: (...args) => {
                const content = String(args.pop() ?? "");
                let lang = "";
                let file = "";

                if (args.length === 1 && args[0] && typeof args[0] === "object" && !Array.isArray(args[0])) {
                    lang = String(args[0].lang ?? "");
                    file = String(args[0].file ?? "");
                } else {
                    lang = String(args[0] ?? "");
                    file = String(args[1] ?? "");
                }

                const langAttr = lang ? ` data-lang="${__rnEscape(lang)}"` : "";
                const fileAttr = file ? ` data-file="${__rnEscape(file)}"` : "";

                return `<pre class="docs-code"${langAttr}${fileAttr}><code>${__rnEscape(content)}</code></pre>`;
            }
        };
    }

    async _executeView(viewFn, ctx) {
        let result = viewFn(ctx);
        if (result instanceof Promise) result = await result;
        if (typeof result === 'function') result = await result();
        return result;
    }

    // 🔥 FIX: Added default value 'data = {}'
    async render(template, data = {}) {
        const self = this;
        let viewFn;

        try {
            if (typeof template === 'function') {
                viewFn = template;
            } else if (typeof template === 'string') {
                viewFn = await loadView(template);
            } else {
                throw new Error("Invalid template type");
            }
        } catch (e) {
            console.error("View Load Error:", e);
            const container = document.createElement("div");
            container.innerHTML = `<div style="color:red">Error loading view: ${template}</div>`;
            return container;
        }

        try {
            if (this.store) {
                data.$store = this.store;
            } else {
                if (window.RawNodeReactive && window.RawNodeReactive.OfflineQueue) {
                    data.$queue = window.RawNodeReactive.OfflineQueue.createOfflineQueue({
                        namespace: "blade_actions",
                        storage: "indexeddb",
                    });
                }
                data.$store = {};
            }

           const viewProxy = createProxy(data);

            const resolveHtml = async () => {
                self._setupEnv(data, viewProxy);
                let result = await self._executeView(viewFn, viewProxy);

                if (typeof result === "object" && result.layout) {
                    const layoutName = result.layout;
                    const sections = result.sections;

                    try {
                        const layoutFn = await loadView(layoutName);
                        const layoutCtx = Object.create(viewProxy);
                        layoutCtx.__sections = sections;
                        layoutCtx.__env = data.__env;
                        return await self._executeView(layoutFn, layoutCtx);
                    } catch (e) {
                        console.error(`Layout '${layoutName}' failed:`, e);
                        return `Layout error: ${layoutName}`;
                    }
                }
                return result;
            };

            const container = document.createElement("div");

            const ViewComponent = createComponent({
                name: "DynamicView",
                setup: (c) => {
                    return { methods: c.props };
                },
                template: async () => {
                    const html = await resolveHtml();
                    const tpl = document.createElement("template");
                    tpl.innerHTML = html;
                    return tpl.content;
                },
            });

            mount(ViewComponent, container, {
                props: data,
                context: { $store: viewProxy.$store, __env: data.__env },
                hydrate: false,
                onError: (err) => {
                     console.error("View Mount Error:", err);
                     container.innerHTML = `<div style="color:red">Render Error: ${err.message}</div>`;
                }
            });

            container.setAttribute("data-rnr-mounted", "true");
            return container;

        } finally {
            // cleanup
        }
    }

    // 🔥 FIX: Added default value 'data = {}'

	async hydrate(container, template, data = {}) {
        const self = this;

        // 1. Load the view function (compiled JS)
        // We need this to setup the Environment (__env) even if we don't render HTML string
        const viewFn = await loadView(template);

        // 2. Prepare Data Proxy (reactive)
        if (this.store) data.$store = this.store;

        const viewProxy = createProxy(data);

        // 3. Setup Environment (helpers like asset(), old(), etc)
        // We run this so 'ctx' passed to directives is fully populated
        self._setupEnv(data, viewProxy);

        // 4. Perform Hydration
        // We use the liveDomAdapter to bind r-on/r-model to existing HTML
        // WITHOUT replacing the HTML.

        console.log("💧 Hydrating view:", template);

        if (window.RawNodeReactiveLiveDomAdapter) {
            await window.RawNodeReactiveLiveDomAdapter.createLiveDomAdapter().hydrate(
                container,
                viewProxy, // Pass the reactive proxy as context
                { schedule: 'microtask' }
            );

            // Mark as mounted
            container.setAttribute("data-rnr-mounted", "true");
        } else {
            console.warn("LiveDomAdapter not found. Falling back to manual compile.");
            // Fallback: Just compile directives
            const { compileAll } = await import("../libs/compile-all.js");
            compileAll(container, viewProxy);
        }
    }
	    /**
     * Hydrate an existing SSR DOM subtree WITHOUT needing to load/execute a view module.
     * This is ideal when RawPress View (PHP) already rendered the HTML and we only need
     * directive/event/model bindings.
     */
    async hydrateDom(container, data = {}) {
        const self = this;

        if (this.store) data.$store = this.store;

        const viewProxy = createProxy(data);

        // Ensure helpers exist (asset/old/errors/stack/include/component etc.)
        self._setupEnv(data, viewProxy);

        if (typeof window !== "undefined" && window.RawNodeReactiveLiveDomAdapter) {
            await window.RawNodeReactiveLiveDomAdapter.createLiveDomAdapter().hydrate(
                container,
                viewProxy,
                { schedule: "microtask" }
            );
        } else {
            const { compileAll } = await import("../libs/compile-all.js");
            compileAll(container, viewProxy);
        }

        container.setAttribute("data-rnr-mounted", "true");
        return viewProxy;
    }

    async hydrateOLD(container, template, data = {}) {
        const self = this;
        const viewFn = await loadView(template);

        if (this.store) data.$store = this.store;
        else data.$store = {};

       const viewProxy = createProxy(data);

        const resolveHtml = async () => {
             self._setupEnv(data, viewProxy);
             return await self._executeView(viewFn, viewProxy);
        };

        let cleanup = null;

        effect(async () => {
            const html = await resolveHtml();
            const temp = document.createElement("template");
            temp.innerHTML = html || "";
            if (morph) morph(container, temp.content, { childrenOnly: true });

            if (cleanup) cleanup();
            cleanup = compileAll(container, data);
        });
    }

    // 🔥 FIX: Added default value 'data = {}'
    async renderToString(template, data = {}) {
        const viewFn = await loadView(template);

        if (this.store) data.$store = this.store;
        else data.$store = {};

        const viewProxy = createProxy(data);

        this._setupEnv(data, viewProxy);

        const result = await this._executeView(viewFn, viewProxy);

        if (typeof result === "object" && result.layout) {
            return `\n` + (result.sections["content"] || "");
        }
        return result;
    }
}
```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

The full sources codes for these dependencies below are already added to the project files. Also I have shared them with you.

1. Lexer.js: resources/assets/js/reactive/parse/Lexer.js

2. Parser.js: resources/assets/js/reactive/parse/Parser.js

3. Compiler.js: resources/assets/js/reactive/compiler/Compiler.js

4. reactivity.js: resources/assets/js/reactive/libs/reactivity.js

5. compile-all.js": resources/assets/js/reactive/libs/compile-all.js"

6. dom.js resources/assets/js/reactive/libs/dom.js

7. StyleScoper.js resources/assets/js/reactive/component/StyleScoper.js

8. index.js resources/assets/js/reactive/component/index.js

9. create-cache.js: resources/assets/js/reactive/libs/create-cache.js

10. dom.js resources/assets/js/reactive/libs/dom.js

11. ViewLoader.js resources/assets/js/reactive/core/ViewLoader.js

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

1. resources/assets/js/reactive/parse/Lexer.js
2. resources/assets/js/reactive/parse/Parser.js
3. resources/assets/js/reactive/compiler/Compiler.js
4. resources/assets/js/reactive/libs/reactivity.js
5. resources/assets/js/reactive/libs/Compiler.js
6. resources/assets/js/reactive/libs/compile-all.js
7. resources/assets/js/reactive/libs/dom.js
8. resources/assets/js/reactive/component/StyleScoper.js
9. resources/assets/js/reactive/component/index.js
10. resources/assets/js/reactive/libs/create-cache.js
11. resources/assets/js/reactive/core/ViewLoader.js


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

