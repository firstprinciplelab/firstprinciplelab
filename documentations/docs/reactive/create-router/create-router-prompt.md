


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
  `resources/assets/js/reactive/router/createRouter.js`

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

**Module name:** `Rawnode Reactive createRouter`
**Module path:** `resources/assets/js/reactive/router/createRouter.js`
**Source code:** (provided below)

```js
"use strict";

// resources/assets/js/reactive/router/createRouter.js

/* eslint-env browser */

import { buildRecords, matchOne, chainFrom, sameChain, normalizeBase } from "./matcher.js";
import { createHistory, _installNav } from "./history.js";
import { createGuards } from "./guards.js";
import { createPrefetch } from "./prefetch.js";
import { _installRouteSig } from "./signals.js";

import { signal } from "../libs/reactivity.js";
import { h, mount } from "../libs/core.js";

import { span as __pSpan, mark as __pMark } from "../libs/profile.js";
import * as __prof from "../libs/profile.js";

// 🔥 FIX 1: Define Global State Variables for SSR/Hydration
let _CURRENT_ROUTE = null;
let _CURRENT_PARAMS = {};
let _CURRENT_QUERY = {};

// -------------------- small utils (kept + extended) --------------------
function parseQuery(qs) {
    const out = {};
    const sp = new URLSearchParams(qs || "");
    sp.forEach((v, k) => {
        if (Object.prototype.hasOwnProperty.call(out, k)) {
            const prev = out[k];
            out[k] = Array.isArray(prev) ? prev.concat([v]) : [prev, v];
        } else out[k] = v;
    });
    return out;
}
function chainKey(chain) {
    return chain.map((r) => r.fullPath).join(">");
}

// Cooperative scheduling
function scheduleSlice(mode, budgetMs, fn) {
    if (mode === "raf" && typeof requestAnimationFrame === "function") return requestAnimationFrame(() => fn());
    if (mode === "idle" && typeof requestIdleCallback === "function")
        return requestIdleCallback(() => fn(), { timeout: Math.max(4, Math.min(50, budgetMs)) });
    Promise.resolve().then(fn);
}

export function createRouter(userRoutes, opts = {}) {
    const base = normalizeBase(opts.base || "");
    const schedule = opts.schedule || "microtask";
    const budgetMs = (typeof opts.budgetMs === "number" ? opts.budgetMs : 7) | 0;

    const records = buildRecords(userRoutes || [], null);

    // Initialize signal. If hydration state exists, we could use it here,
    // but usually 'start()' handles the initial resolve.
    const routeSig = signal({
        path: "",
        params: {},
        query: {},
        chain: [],
        data: [],
        redirectedFrom: null,
        state: null,
    });

    _installRouteSig(routeSig);

    // Mounting
    let currentMount = null;
    let currentAbort = null;
    let lastUrlKey = null;

    // ---------------------------------------------------------------------------
    // Server-driven SPA mode (RawPress View integration)
    //
    // If enabled AND no client route matches, fetch the URL in "__raw_spa_mode"
    // and morph the outlet with returned markup.
    // ---------------------------------------------------------------------------
    const serverSpa = opts.serverSpa || null;
    const serverSpaEnabled = !!(serverSpa && serverSpa.enabled !== false);

    const serverSpaHeader = (serverSpa && serverSpa.header) || "X-RawPress-SPA";
    const serverSpaQueryParam = (serverSpa && serverSpa.queryParam) || "__raw_spa_mode";
    const serverSpaStateId = (serverSpa && serverSpa.stateId) || "__RAWNODE_STATE__";

    const serverSpaFetchOnStart = !!(serverSpa && serverSpa.fetchOnStart);
    const serverSpaCaptureLinks = serverSpa ? serverSpa.captureLinks !== false : true;
    const serverSpaFallbackHardReload = serverSpa ? serverSpa.fallbackHardReload !== false : true;

    let _offServerSpaDrive = null;
    let _serverSpaAdapter = null;

    function _resolveServerSpaOutlet() {
        const pick = serverSpa && serverSpa.outlet != null ? serverSpa.outlet : opts.outlet || null;

        if (pick && pick.nodeType === 1) return pick;

        if (typeof document !== "undefined" && typeof pick === "string") {
            const el = document.querySelector(pick);
            if (el) return el;
        }

        if (typeof document !== "undefined") {
            const el = document.getElementById(opts.outletId || "__app__");
            if (el) return el;
        }

        return null;
    }

    async function _getServerSpaAdapter() {
        // Use the variable that is actually declared in this file:
        // let _serverSpaAdapter = null;
        if (_serverSpaAdapter) return _serverSpaAdapter;

        try {
            // serverSpa morph depends on the Live DOM engine being attached to window.
            // Importing the router alone does NOT load it (Engine.js does), so ensure it here.
            const G = typeof globalThis !== "undefined" ? globalThis : window;

            // If the morph engine isn't present yet, load it.
            // libs/dom.js attaches window.rawnodelivedom for backward compatibility.
            if (!G.rawnodelivedom && !G.rawnodelivedomLIS && !G.rawnodelivedomLISAsync) {
                await import("../libs/dom.js");
            }

            const mod = await import("../libs/liveDomAdapter.js");
            if (mod && typeof mod.createLiveDomAdapter === "function") {
                _serverSpaAdapter = mod.createLiveDomAdapter();
                return _serverSpaAdapter;
            }

            // Optional fallback: liveDomAdapter also exposes a global for non-module usage.
            // (window.RawNodeReactiveLiveDomAdapter = { createLiveDomAdapter })
            const GL = G && G.RawNodeReactiveLiveDomAdapter;
            if (GL && typeof GL.createLiveDomAdapter === "function") {
                _serverSpaAdapter = GL.createLiveDomAdapter();
                return _serverSpaAdapter;
            }
        } catch (err) {
            try {
                console.warn("[RawNode Router] serverSpa: failed to load dom/liveDomAdapter", err);
            } catch {}
        }

        return null;
    }

    function _mergeSpaState(state) {
        try {
            const g = typeof globalThis !== "undefined" ? globalThis : window;
            if (!state || typeof state !== "object") return;

            // Preferred payload: { ctx, signals, router }
            if (state.ctx && typeof state.ctx === "object") {
                g.__RAW_STATE__ = Object.assign(g.__RAW_STATE__ || {}, state.ctx);
            }

            // Keep the whole payload too (future-proof: signals/router)
            g.__RAWNODE_STATE__ = Object.assign(g.__RAWNODE_STATE__ || {}, state);
        } catch {}
    }

    function _stripAllScripts(frag) {
        try {
            if (!frag || typeof frag.querySelectorAll !== "function") return;
            frag.querySelectorAll("script").forEach((s) => {
                try {
                    s.remove();
                } catch {}
            });
        } catch {}
    }

	function _applySpaHeadFromTemplate(tpl) {
  try {
    const t = tpl && tpl.content ? tpl.content.querySelector("#__RAWPRESS_SPA_HEAD__") : null;
    if (!t || t.tagName !== "TEMPLATE") return;

    // Remove previously injected per-page head nodes
    document.head
      .querySelectorAll("[data-rawpress-spa-head]")
      .forEach((n) => {
        try { n.remove(); } catch {}
      });

    // OPTIONAL: update document title if provided
    const titleEl = t.content.querySelector("title");
    if (titleEl && titleEl.textContent != null) {
      document.title = titleEl.textContent;
      try { titleEl.remove(); } catch {}
    }

    // Move stylesheet nodes into <head>
    const nodes = Array.from(t.content.querySelectorAll("link, style"));
    for (const n of nodes) {
      n.setAttribute("data-rawpress-spa-head", "1");
      document.head.appendChild(n);
    }

    // Remove the template so it doesn't end up inside #app
    t.remove();
  } catch {}
}


    function _installServerSpaDrive() {
        const root =
            serverSpa && serverSpa.driveRoot
                ? typeof serverSpa.driveRoot === "string"
                    ? document.querySelector(serverSpa.driveRoot)
                    : serverSpa.driveRoot
                : document;

        if (!root || !root.addEventListener) return null;

        const onClick = (e) => {
            if (!serverSpaEnabled) return;
            if (e.defaultPrevented) return;
            if (e.button != null && e.button !== 0) return;
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

            const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
            if (!a) return;

            if (a.hasAttribute("download")) return;

            const t = a.getAttribute("target");
            if (t && t !== "_self") return;

            if (a.hasAttribute("data-no-spa") || a.hasAttribute("data-no-reactive")) return;

            let u = null;
            try {
                u = new URL(a.href, location.href);
            } catch {
                return;
            }
            if (u.origin !== location.origin) return;

            // Avoid intercepting WP admin/auth pages
            if (u.pathname.startsWith("/wp-admin") || u.pathname.startsWith("/wp-login")) return;

            // Hash-only navigation: let the browser handle scrolling
            if (u.pathname === location.pathname && u.search === location.search && u.hash && u.hash !== location.hash)
                return;

            e.preventDefault();
            internalNavigate(u.pathname + u.search + u.hash);
        };

        root.addEventListener("click", onClick, true);
        return () => {
            try {
                root.removeEventListener("click", onClick, true);
            } catch {}
        };
    }

    async function _applyServerSpa(url, pathname, toQuery, from, navKind, historyState, __hNav) {
        const nextState = {
            path: pathname,
            params: {},
            query: toQuery,
            chain: [],
            data: [],
            redirectedFrom: null,
            state: historyState,
        };

        // Initial load: do not refetch what the server already rendered unless explicitly enabled.
        if (navKind === "start" && !serverSpaFetchOnStart) {
            routeSig.set(nextState);

            _CURRENT_ROUTE = nextState;
            _CURRENT_PARAMS = {};
            _CURRENT_QUERY = toQuery;

            emit("navigate:end", { to: routeSig(), from });
            __hNav && __hNav.end();
            restoreScroll(opts.scrollRestoration || "auto", routeSig(), from, navKind);
            return;
        }

        // ---------- GLOBAL GUARDS ----------
        const g1 = await guards.runGuard(guards.beforeEach, nextState, from);
        if (g1.ok === false) {
            if (g1.redirect) {
                internalNavigate(g1.redirect, { replace: !!g1.replace });
                return;
            }
            if (navKind === "popstate" && from && from.path) history.pushState(history.state || {}, "", from.path);
            return;
        }

        const g2 = await guards.runGuard(guards.beforeResolve, nextState, from);
        if (g2.ok === false) {
            if (g2.redirect) {
                internalNavigate(g2.redirect, { replace: !!g2.replace });
                return;
            }
            if (navKind === "popstate" && from && from.path) history.pushState(history.state || {}, "", from.path);
            return;
        }

        emit("navigate:will-leave", { from });
        emit("navigate:will-enter", { to: nextState });

        // Abort any in-flight navigation work
        if (currentAbort && typeof currentAbort.abort === "function") {
            try {
                currentAbort.abort();
            } catch {}
        }
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        currentAbort = ctrl;

        // Fetch partial (keep URL clean; add query param only to the request)
        const req = new URL(url.href);
        try {
            req.searchParams.set(serverSpaQueryParam, "1");
        } catch {}

        let res = null;
        try {
            res = await fetch(req.toString(), {
                method: "GET",
                credentials: "same-origin",
                headers: {
                    [serverSpaHeader]: "1",
                    "X-Requested-With": "XMLHttpRequest",
                    Accept: "text/html",
                },
                signal: ctrl ? ctrl.signal : undefined,
            });
        } catch {
            if (serverSpaFallbackHardReload) location.href = url.href;
            return;
        }

        if (!res || !res.ok) {
            if (serverSpaFallbackHardReload) location.href = url.href;
            return;
        }

        const html = await res.text();
        const tpl = document.createElement("template");
        tpl.innerHTML = html;

		_applySpaHeadFromTemplate(tpl);


        // Pull JSON state (non-executing <script type="application/json">)
        const stateEl = tpl.content.querySelector(`#${serverSpaStateId}`);
        if (stateEl && stateEl.textContent) {
            try {
                _mergeSpaState(JSON.parse(stateEl.textContent));
            } catch {}
        }

        // SPA partials should be markup-only; strip scripts (state already captured).
        _stripAllScripts(tpl.content);

        // If we had a mounted client route, unmount it before morphing server content
        if (currentMount && typeof currentMount.unmount === "function") {
            try {
                currentMount.unmount();
            } catch {}
            currentMount = null;
        }

        const outletEl = _resolveServerSpaOutlet();
        if (!outletEl) {
            if (serverSpaFallbackHardReload) location.href = url.href;
            return;
        }



        const adapter = await _getServerSpaAdapter();
        const ctx = typeof globalThis !== "undefined" ? globalThis.__RAW_STATE__ || {} : window.__RAW_STATE__ || {};

        // Wrap into same-tag container so childrenOnly morph is stable.
        const wrap = document.createElement(outletEl.tagName);

        // If the server returned a full HTML document (not a SPA partial),
        // try to extract the matching outlet from the fetched markup.
        let sourceRoot = null;

        // 1) Explicit extraction selector (optional)
        if (serverSpa && typeof serverSpa.extract === "string") {
            sourceRoot = tpl.content.querySelector(serverSpa.extract);
        }

        // 2) Reuse configured outlet selector if it's a string (common case: '#app')
        if (!sourceRoot && serverSpa && typeof serverSpa.outlet === "string") {
            sourceRoot = tpl.content.querySelector(serverSpa.outlet);
        }

        // 3) Fallback: match by outlet id
        if (!sourceRoot && outletEl && outletEl.id) {
            const safeId = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(outletEl.id) : outletEl.id;
            sourceRoot = tpl.content.querySelector(`#${safeId}`);
        }

        if (sourceRoot && sourceRoot.nodeType === 1) {
            // Move children (not the container itself) into wrap.
            while (sourceRoot.firstChild) wrap.appendChild(sourceRoot.firstChild);
        } else {
            // SPA partial: move all fragment nodes into wrap.
            wrap.appendChild(tpl.content);
        }

        if (adapter && typeof adapter.morph === "function") {
            try {
                await adapter.morph(outletEl, wrap, { schedule, ctx, morph: { childrenOnly: true } });
            } catch (err) {
                // Degrade gracefully if morph engine isn't available.
                try {
                    console.warn("[RawNode Router] serverSpa: morph failed, falling back to replaceChildren()", err);
                } catch {}
                outletEl.replaceChildren(...Array.from(wrap.childNodes));
            }
        } else {
            outletEl.replaceChildren(...Array.from(wrap.childNodes));
        }

        // Commit route state (empty chain; server-driven)
        routeSig.set(nextState);

        _CURRENT_ROUTE = nextState;
        _CURRENT_PARAMS = {};
        _CURRENT_QUERY = toQuery;

        emit("navigate:commit", { to: nextState, from });
                // Optional hook: after the serverSPA DOM morph has committed, allow the app
        // to re-hydrate SSR bindings (Rawnode View) and mount/unmount page controllers.
        if (serverSpa && typeof serverSpa.afterApply === "function") {
            try {
                const g = typeof globalThis !== "undefined" ? globalThis : window;
                await serverSpa.afterApply({
                    outlet: outletEl,
                    ctx: g.__RAW_STATE__ || {},
                    state: g.__RAWNODE_STATE__ || null,
                    to: nextState,
                    from,
                    url,
                    pathname,
                    query: toQuery,
                    navKind,
                });
            } catch (err) {
                try {
                    console.error("[RawNode Router] serverSpa.afterApply error:", err);
                } catch { }
            }
        }

        try {
            guards.afterEach && guards.afterEach(nextState, from, { serverSpa: true });
        } catch {}
        emit("navigate:end", { to: nextState, from });

        __hNav && __hNav.end();
        restoreScroll(opts.scrollRestoration || "auto", nextState, from, navKind);
    }

    // Guards
    const guards = createGuards();

    // Prefetch / SWR cache
    const prefetch = createPrefetch({
        resolve: (pathname) => {
            const path = base && pathname.startsWith(base) ? pathname.slice(base.length) || "/" : pathname || "/";
            for (let i = 0; i < records.length; i++) {
                const m = matchOne(path, records[i]);
                if (m) return m;
            }
            return null;
        },
        parseQuery,
        runLoaders,
        schedule,
    });

    // Plugins / hook bus
    const listeners = new Map();
    function on(name, fn) {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name).add(fn);
        return api;
    }
    function off(name, fn) {
        const s = listeners.get(name);
        if (s) s.delete(fn);
        return api;
    }
    function emit(name, payload) {
        const s = listeners.get(name);
        if (!s || s.size === 0) return;
        s.forEach((fn) => {
            try {
                fn(payload);
            } catch {}
        });
    }

    // Scroll & focus manager
    const scrollStore = new Map();
    function saveScroll(key) {
        try {
            const se = document.scrollingElement || document.documentElement;
            scrollStore.set(key, { x: se.scrollLeft, y: se.scrollTop });
        } catch {}
    }
    function restoreScroll(policy, to, from, kind) {
        if (typeof policy === "function") {
            try {
                policy(to, from, { kind });
            } catch {}
            return;
        }
        if (policy === "manual") return;
        try {
            const se = document.scrollingElement || document.documentElement;
            if (kind === "popstate" && from && from.state && from.state.__rnr_key) {
                const rec = scrollStore.get(from.state.__rnr_key);
                if (rec) {
                    se.scrollTo(rec.x, rec.y);
                    return;
                }
            }
            const hash = to.path.split("#")[1] || "";
            if (hash) {
                const el =
                    document.getElementById(decodeURIComponent(hash)) ||
                    document.querySelector(`[name="${decodeURIComponent(hash)}"]`);
                if (el && typeof el.scrollIntoView === "function") {
                    el.scrollIntoView();
                    return;
                }
            }
            se.scrollTo(0, 0);
        } catch {}
    }

    function resolve(pathname) {
        const path = base && pathname.startsWith(base) ? pathname.slice(base.length) || "/" : pathname || "/";
        for (let i = 0; i < records.length; i++) {
            const m = matchOne(path, records[i]);
            if (m) return m;
        }
        return null;
    }

    async function runLoaders(chain, params, query, reuseKey, externalCtrl) {
        const reused = prefetch.reuseIfFresh(reuseKey, chain);
        if (reused) return { data: reused.data, reused: true };

        // if (currentAbort && typeof currentAbort.abort === 'function') { try { currentAbort.abort(); } catch {} }
        // const ctrl = externalCtrl || (typeof AbortController !== 'undefined' ? new AbortController() : null);
        // if (!externalCtrl) currentAbort = ctrl;

        // Only abort in-flight work when THIS call is a real navigation.
        // Prefetches pass externalCtrl and must not cancel active navigations.
        if (!externalCtrl && currentAbort && typeof currentAbort.abort === "function") {
            try {
                currentAbort.abort();
            } catch {}
        }

        const ctrl = externalCtrl || (typeof AbortController !== "undefined" ? new AbortController() : null);
        if (!externalCtrl) currentAbort = ctrl;

        const data = [];
        for (let i = 0; i < chain.length; i++) {
            const rec = chain[i];
            if (typeof rec.load === "function") {
                await new Promise((res) => scheduleSlice(schedule, budgetMs, res));
                const res = await rec.load({ params, query, signal: ctrl ? ctrl.signal : undefined });
                data.push(res);
            } else data.push(null);
        }
        return { data, reused: false };
    }

    async function renderChain(chain, params, query, data) {
        let child = null;
        for (let i = chain.length - 1; i >= 0; i--) {
            const rec = chain[i];
            const Comp = rec.component || (rec.layout ? rec.layout : null);
            if (!Comp) continue;
            const prev = child;
            try {
                let node = Comp({ params, query, data: data[i], children: prev });
                if (node && typeof node.then === "function") {
                    node = await node;
                }
                child = node && node.nodeType != null ? node : document.createTextNode("");
            } catch (err) {
                const Err = rec.error;
                if (Err) {
                    let node = Err({ params, query, cause: err, children: null });
                    if (node && typeof node.then === "function") node = await node;
                    child = node && node.nodeType != null ? node : document.createTextNode("");
                } else {
                    throw err;
                }
            }
        }
        return child || document.createTextNode("");
    }

     async function apply(locationLike, navKind, navState, navOpts = null)  {
        const __hNav = __prof.span && __prof.span("router:navigate", { kind: navKind });
        const url = new URL(
            typeof locationLike === "string" ? locationLike : locationLike.href,
            window.location.origin
        );
        const pathname = url.pathname + (url.hash || "");
        const hit = resolve(pathname);

        const from = routeSig();
        const toQuery = parseQuery(url.search);
        const historyState = navState || (history && history.state) || {};

        if (from && from.state && from.state.__rnr_key) saveScroll(from.state.__rnr_key);


                // Allow callers (like res.render) to force serverSpa even when a client route exists.
        if (serverSpaEnabled && navOpts && navOpts.forceServerSpa === true) {
            await _applyServerSpa(url, pathname, toQuery, from, navKind, historyState, __hNav);
            return;
        }




        if (hit == null) {
            if (serverSpaEnabled) {
                await _applyServerSpa(url, pathname, toQuery, from, navKind, historyState, __hNav);
                return;
            }

            if (currentMount && typeof currentMount.unmount === "function") {
                currentMount.unmount();
                currentMount = null;
            }

            const nextState = {
                path: pathname,
                params: {},
                query: toQuery,
                chain: [],
                data: [],
                redirectedFrom: null,
                state: historyState,
            };
            routeSig.set(nextState);

            // 🔥 FIX 2: Update Globals on 404/Empty State
            _CURRENT_ROUTE = nextState;
            _CURRENT_PARAMS = {};
            _CURRENT_QUERY = toQuery;

            emit("navigate:end", { to: routeSig() });
            __hNav && __hNav.end();
            restoreScroll(opts.scrollRestoration || "auto", routeSig(), from, navKind);
            return;
        }

        const toChain = chainFrom(hit.record);
        const toParams = hit.params || {};
        const to = {
            path: pathname,
            params: toParams,
            query: toQuery,
            chain: toChain,
            data: [],
            redirectedFrom: null,
            state: historyState,
        };

        // ---------- GUARDS ----------
        const g1 = await guards.runGuard(guards.beforeEach, to, from);
        if (g1.ok === false) {
            if (g1.redirect) {
                internalNavigate(g1.redirect, { replace: !!g1.replace });
                return;
            }
            if (navKind === "popstate" && from && from.path) history.pushState(history.state || {}, "", from.path);
            return;
        }

        if (from && from.chain && from.chain.length) {
            for (let i = from.chain.length - 1; i >= 0; i--) {
                const rec = from.chain[i];
                const stillThere = toChain.find((r) => r.fullPath === rec.fullPath) != null;
                if (stillThere === false && typeof rec.beforeLeave === "function") {
                    const g = await guards.runGuard(rec.beforeLeave, to, from);
                    if (g.ok === false) {
                        if (g.redirect) {
                            internalNavigate(g.redirect, { replace: !!g.replace });
                            return;
                        }
                        if (navKind === "popstate" && from && from.path)
                            history.pushState(history.state || {}, "", from.path);
                        return;
                    }
                }
            }
        }

        for (let i = 0; i < toChain.length; i++) {
            const rec = toChain[i];
            const wasThere = from && from.chain && from.chain.find((r) => r.fullPath === rec.fullPath) != null;
            if (wasThere === false && typeof rec.beforeEnter === "function") {
                const g = await guards.runGuard(rec.beforeEnter, to, from);
                if (g.ok === false) {
                    if (g.redirect) {
                        internalNavigate(g.redirect, { replace: !!g.replace });
                        return;
                    }
                    if (navKind === "popstate" && from && from.path)
                        history.pushState(history.state || {}, "", from.path);
                    return;
                }
            }
        }

        const g2 = await guards.runGuard(guards.beforeResolve, to, from);
        if (g2.ok === false) {
            if (g2.redirect) {
                internalNavigate(g2.redirect, { replace: !!g2.replace });
                return;
            }
            if (navKind === "popstate" && from && from.path) history.pushState(history.state || {}, "", from.path);
            return;
        }

        emit("navigate:will-leave", { from });
        emit("navigate:will-enter", { to });

        // ---------- LOADERS ----------
        const key = url.pathname + url.search;
        lastUrlKey = key;
        const res = await runLoaders(toChain, toParams, toQuery, key);
        const data = res.data;
        const next = { ...to, data };

        // ---------- MOUNT ----------
        const outlet = opts.outlet || document.getElementById(opts.outletId || "__app__");
        if (outlet) {
            if (currentMount && typeof currentMount.unmount === "function") {
                currentMount.unmount();
                currentMount = null;
            }

            const vnode = await renderChain(toChain, toParams, toQuery, data);

            function RouteView() {
                return vnode;
            }
            currentMount = mount(RouteView, outlet, {});
        }

        // 🔥 FIX 2: Update Globals on Successful Navigation
        // This allows getRouterSnapshot() to work for SSR/Hydration
        routeSig.set(next);
        _CURRENT_ROUTE = next;
        _CURRENT_PARAMS = next.params;
        _CURRENT_QUERY = next.query;

        emit("navigate:commit", { to: next, from });

                // Optional hook: after the serverSPA DOM morph has committed, allow the app
        // to re-hydrate SSR bindings (Rawnode View) and mount/unmount page controllers.
        if (serverSpa && typeof serverSpa.afterApply === "function") {
            try {
                const g = typeof globalThis !== "undefined" ? globalThis : window;
                await serverSpa.afterApply({
  outlet,                 // ✅ this exists in apply()
  ctx: g.__RAW_STATE__ || {},
  state: g.__RAWNODE_STATE__ || null,
  to: next,               // ✅ this exists in apply()
  from,
  url,
  pathname,
  query: toQuery,
  navKind,
});

            } catch (err) {
                try {
                    console.error("[RawNode Router] serverSpa.afterApply error:", err);
                } catch { }
            }
        }


        try {
            guards.afterEach && guards.afterEach(next, from, { reused: res.reused === true });
        } catch {}

        emit("navigate:end", { to: next, from });

        __hNav && __hNav.end();
        restoreScroll(opts.scrollRestoration || "auto", next, from, navKind);
    }

        function internalNavigate(path, navOpts = {}) {
        const state = Object.assign({}, navOpts.state || {}, {
            __rnr_key: (history.state && history.state.__rnr_key) || null,
        });
        hist.write(path, { replace: !!navOpts.replace, state });
        return apply(location.href, "navigate", state, navOpts);
    }

    const hist = createHistory({
        mode: opts.mode || "history",
        hashFallback: opts.hashFallback !== false,
        base,
        onChange: ({ path, state }, kind) => {
            apply(location.href, "popstate", state);
        },
    });

       function start() {
        const p = apply(location.href, "start", history.state || {}, null);

        // Enable SPA link capture for server-driven navigation (optional)
        if (serverSpaEnabled && serverSpaCaptureLinks && !_offServerSpaDrive) {
            const off = _installServerSpaDrive();
            _offServerSpaDrive = typeof off === "function" ? off : null;
        }

        return p;
    }


    async function preload(path, opt) {
        return prefetch.prefetch(path, opt);
    }

    _installNav({ navigate: internalNavigate, preload });

    function addGuards(x) {
        guards.set(x);
        return api;
    }
    function useGuard(x) {
        return addGuards(x);
    }
    function use(plugin) {
        if (plugin && typeof plugin === "function") plugin(api);
        return api;
    }

    
    function destroy() {
        try {
            _offServerSpaDrive && _offServerSpaDrive();
        } catch {}
        _offServerSpaDrive = null;

        if (currentAbort && typeof currentAbort.abort === "function") {
            try {
                currentAbort.abort();
            } catch {}
        }

        if (currentMount && typeof currentMount.unmount === "function") {
            try {
                currentMount.unmount();
            } catch {}
            currentMount = null;
        }
    }

       const api = {
        start,
        destroy,
        navigate: internalNavigate,
        prefetch: preload,
        addGuards,
        useGuard,
        on,
        off,
        onError: (fn) => guards.set({ onError: fn }),
        use,
        route: routeSig,

        // Expose serverSpa capability for MVC auto-mode decisions
        serverSpaEnabled,
        serverSpa: serverSpa ? {
            queryParam: serverSpaQueryParam,
            header: serverSpaHeader,
            stateId: serverSpaStateId,
        } : null,
    };


    return api;
}

// 🔥 FIX 3: Ensure Exports use the safe variables
export function getRouterSnapshot() {
    return {
        current: _CURRENT_ROUTE,
        params: _CURRENT_PARAMS,
        query: _CURRENT_QUERY,
    };
}

export function restoreRouterState(snap) {
    if (!snap) return;
    _CURRENT_ROUTE = snap.current;
    _CURRENT_PARAMS = snap.params;
    _CURRENT_QUERY = snap.query;
}

```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

1. matcher.js: resources/assets/js/reactive/router/matcher.js

```js
// NEW
/* eslint-env browser */
"use strict";

// resources/assets/js/reactive/router/matcher.js

/**
 * Tiny route compiler/matcher with ranking.
 * Supports: static, :param, :param?, trailing splat '*', and '(.*)' catch-all.
 */

function trimSlashes(s) {
  return (s || '').replace(/\/+$/,'').replace(/^\/+/, '');
}

function joinPaths(parentFull, childPath) {
  const a = (parentFull || '').replace(/\/+$/,'');
  const b = (childPath || '').replace(/^\/+/,'');
  const out = (a ? a + '/' : '/') + b;
  return out === '//' ? '/' : out.replace(/\/+$/,'') || '/';
}

export function normalizeBase(base) {
  if (!base) return '';
  return base.endsWith('/') ? base.slice(0, -1) : base;
}

function segScore(seg) {
  if (seg === '*') return -10;                 // worst
  if (seg === '(.*)') return -9;
  if (/^:.+\?$/.test(seg)) return 0;          // optional param
  if (/^:/.test(seg)) return 1;               // dynamic
  return 2;                                   // static
}

function rankPath(pattern) {
  const parts = trimSlashes(pattern).split('/').filter(Boolean);
  let score = 0;
  for (let i=0;i<parts.length;i++) score += segScore(parts[i]);
  return { len: parts.length, score };
}

function compilePattern(pattern) {
  // Build regex + keys
  const parts = trimSlashes(pattern).split('/').filter(Boolean);
  const keys = [];
  let rx = '^';
  if (parts.length === 0) {
    rx += '/?$';
    return { re: new RegExp(rx), keys };
  }
  for (let i=0;i<parts.length;i++) {
    rx += '/';
    const seg = parts[i];
    if (seg === '*') {
      keys.push('*');
      rx += '(.*)?';
      break; // trailing only
    } else if (seg === '(.*)') {
      keys.push('*');
      rx += '(.*)';
      break;
    } else if (seg.startsWith(':')) {
      const opt = seg.endsWith('?');
      const name = seg.replace(/^:/,'').replace(/\?$/,'');
      keys.push(name);
      if (opt) rx += '(?:([^/]+))?';
      else rx += '([^/]+)';
    } else {
      rx += seg.replace(/([.+*?=^!:${}()[\]|/\\])/g, '\\$1');
    }
  }
  rx += '/?$';
  return { re: new RegExp(rx), keys };
}

function buildRecord(user, parent) {
  const full = user.path && user.path.startsWith('/')
    ? (user.path === '/' ? '/' : user.path.replace(/\/+$/,''))
    : joinPaths(parent ? parent.fullPath : '', user.path || '');

  const cmp = compilePattern(full || '/');
  const rank = rankPath(full || '/');

  return {
    path: user.path || '',
    fullPath: full || '/',
    component: user.component || null,
    layout: user.layout || null,
    error: user.error || null,         // NEW error boundary
    load: typeof user.load === 'function' ? user.load : null,
    children: Array.isArray(user.children) ? user.children : null,
    beforeEnter: typeof user.beforeEnter === 'function' ? user.beforeEnter : null,
    beforeLeave: typeof user.beforeLeave === 'function' ? user.beforeLeave : null,
    parent: parent || null,
    _compiled: cmp,
    _rank: rank
  };
}

export function buildRecords(routes, parent=null) {
  const out = [];
  for (let i=0;i<(routes||[]).length;i++) {
    const r = routes[i];
    const rec = buildRecord(r, parent);
    out.push(rec);
    if (rec.children) out.push(...buildRecords(rec.children, rec));
  }
  // stable sort by ranking (higher score first; tie-breaker: longer len; stable index preserved)
  out.sort((a,b) => (b._rank.score - a._rank.score) || (b._rank.len - a._rank.len));
  return out;
}

export function matchOne(path, record) {
  const { re, keys } = record._compiled;
  const m = path.match(re);
  if (!m) return null;
  const params = {};
  for (let i=0;i<keys.length;i++) params[keys[i]] = decodeURIComponent(m[i+1] || '');
  return { record, params };
}

export function chainFrom(rec) {
  const chain = [];
  let cur = rec;
  while (cur) { chain.unshift(cur); cur = cur.parent; }
  return chain;
}

export function sameChain(a,b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i=0;i<a.length;i++) if (a[i].fullPath !== b[i].fullPath) return false;
  return true;
}

```

2. history.js: resources/assets/js/reactive/router/history.js

```js
  // NEW
/* eslint-env browser */
"use strict";
// resources/assets/js/reactive/router/history.js

// UPDATED: optional profiler taps (no‑op when profiler doesn’t export these)
import * as __prof from "../libs/profile.js";

/**
 * History driver + globals for navigate/preload delegation.
 */

// Singleton-ish handles for global helpers
let _driver = null;
let _navigate = null;
let _preload = null;

function newKey() {
    return (Math.random().toString(36).slice(2, 8) + Date.now().toString(36)).toLowerCase();
}

export function createHistory({ mode = "history", hashFallback = true, base = "", onChange }) {
    const hasHistory = typeof history !== "undefined" && typeof history.pushState === "function";
    const useHash = mode === "hash" || (!hasHistory && hashFallback === true);

    function read() {
        if (useHash) {
            const h = location.hash || "#/";
            const path = h.startsWith("#") ? h.slice(1) || "/" : "/";
            return { path, state: history.state || {} };
        } else {
            return { path: location.pathname + location.search + location.hash, state: history.state || {} };
        }
    }

    function write(url, { replace = false, state = {} } = {}) {
        // UPDATED: mark programmatic history writes (push vs replace; hash vs history)
        __prof.mark &&
            __prof.mark("router:history:write", {
                replace: !!replace,
                useHash: !!useHash,
                url: String(url || ""),
            });
        const nextState = Object.assign({}, state, { __rnr_key: (state && state.__rnr_key) || newKey() });
        if (useHash) {
            const target = "#" + url.replace(/^#/, "");
            if (replace) location.replace(target);
            else location.hash = target;
            // Hash writes do not set history.state → we keep our own map if needed (omitted for size)
        } else {
            (replace ? history.replaceState : history.pushState).call(history, nextState, "", url);
        }
    }

    function go(n) {
        history.go(n | 0);
    }
    function back() {
        history.back();
    }
    function forward() {
        history.forward();
    }

    // UPDATED: mark event source for diagnostics (hashchange vs popstate)
    const handler = (kind) => () => {
        try {
            __prof.mark && __prof.mark("router:navigate:event", { kind });
        } catch {}
        //onChange && onChange(read(), 'popstate');

        // UPDATED: mark event‑source navigation (pop/hash). Kept 'popstate' arg for API stability.
        __prof.mark && __prof.mark("router:history:pop", { useHash: !!useHash });
        onChange && onChange(read(), "popstate");
    };
    if (useHash) window.addEventListener("hashchange", handler("hashchange"));
    else window.addEventListener("popstate", handler("popstate"));

    // Expose for global navigate/preload
    _driver = { read, write, go, back, forward, useHash };
    return _driver;
}

// Global helpers delegated by createRouter
export function _installNav(fns) {
    _navigate = fns.navigate;
    _preload = fns.preload;
}


// UPDATED: public navigate tap (programmatic) — zero‑overhead mark
export function navigate(path, opts = {}) {
    try {
        __prof.mark && __prof.mark("router:navigate:request", { to: String(path), replace: !!(opts && opts.replace) });
    } catch {}
    __prof.mark && __prof.mark("router:navigate:public", { path: String(path || ""), replace: !!(opts && opts.replace) }); // UPDATED
    if (_navigate) _navigate(path, opts);
}


// UPDATED: public preload tap — span follows the Promise and ends on settle
export function preload(path, opts = {}) {
    __prof.mark && __prof.mark("router:preload:public", { path: String(path || "") }); // UPDATED
    const p = _preload ? _preload(path, opts) : Promise.resolve({ ok: false });
    if (__prof.span) {
        try {
            const h = __prof.span("router:preload", { to: String(path) });
            // keep timing without changing behavior
            p.finally(() => {
                try {
                    h && h.end && h.end();
                } catch {}
            });
        } catch {}
    }
    return p;
}


export const _installRouteSig = (sig) => { _routeSig = sig; };

```

3. guards.js: resources/assets/js/reactive/router/guards.js

```js
 // NEW
/* eslint-env browser */
"use strict";

// resources/assets/js/reactive/router/guards.js

/**
 * Create Router Guards
 * --------------------
 * Provides a structure to define and run navigation guards for routing.
 *
 * Usage:
 *   import { createGuards } from './router/guards.js';
 *   const guards = createGuards();
 *   guards.set({
 *     beforeEach: async (to, from) => { ... },
 *     onError: (err, context) => { ... }
 *   });
 */

export function createGuards() {
  const g = {
    beforeEach: null,
    beforeResolve: null,
    afterEach: null,
    onError: null
  };
  function set(x={}) {
    if (typeof x.beforeEach === 'function') g.beforeEach = x.beforeEach;
    if (typeof x.beforeResolve === 'function') g.beforeResolve = x.beforeResolve;
    if (typeof x.afterEach === 'function') g.afterEach = x.afterEach;
    if (typeof x.onError === 'function') g.onError = x.onError;
    return api;
  }
  async function runGuard(fn, to, from) {
    if (typeof fn !== 'function') return { ok:true };
    try {
      const res = await fn(to, from);
      if (res === false) return { ok:false, cancel:true };
      if (typeof res === 'string') return { ok:false, redirect:res };
      if (res && typeof res === 'object' && typeof res.redirect === 'string') return { ok:false, redirect:res.redirect, replace:!!res.replace };
      return { ok:true };
    } catch (err) {
      try { g.onError && g.onError(err, { to, from }); } catch (_) {}
      return { ok:false, error:err };
    }
  }
  const api = { ...g, set, runGuard };
  return api;
}

```

4. prefetch.js: resources/assets/js/reactive/router/prefetch.js

```js
 // NEW
/* eslint-env browser */
"use strict";
// resources/assets/js/reactive/router/prefetch.js

/**
 * Router Prefetch Module
 * ----------------------
 * Provides prefetching capabilities for route data to enhance navigation speed.
 */

import { chainFrom, sameChain } from './matcher.js';
// UPDATED: optional profiler taps (no-op if profiler not exporting span)
///import * as __prof from '../libs/profile.js';

const DEFAULT_TTL = 30_000;

export function createPrefetch({ resolve, parseQuery, runLoaders, schedule='microtask' }) {
  const cache = new Map(); // key -> { status, expiry, data, ctrl, chain }
  function poorNetwork() {
    try {
      const n = navigator.connection;
      if (!n) return false;
      if (n.saveData === true) return true;
      const et = String(n.effectiveType||'').toLowerCase();
      return et === '2g' || et === 'slow-2g';
    } catch { return false; }
  }
  async function prefetch(path, opt={}) {
    const url = new URL(path, location.origin);
    const key = url.pathname + url.search;
    const ttl = typeof opt.ttl === 'number' ? opt.ttl : DEFAULT_TTL;

    if (poorNetwork() && opt.force !== true) return { ok:true, skipped:true };

    const prev = cache.get(key);
    if (prev && prev.status === 'ready' && prev.expiry > Date.now()) return { ok:true, reused:true };
    if (prev && prev.status === 'running') return { ok:true, inflight:true };

    const hit = resolve(url.pathname + (url.hash || ''));
    if (!hit) return { ok:false, reason:'no-match' };
    const chain = chainFrom(hit.record);
    const params = hit.params || {};
    const query = parseQuery(url.search);

    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const entry = { status:'running', ctrl, expiry: Date.now()+ttl, data:null, chain };
    cache.set(key, entry);

        const __h = __prof.span && __prof.span('router:prefetch'); // UPDATED
    try {
      const data = await runLoaders(chain, params, query, key, ctrl);
      entry.status = 'ready';
      entry.data = data.data;
      return { ok:true, reused:false };
    } catch (e) {
      cache.delete(key);
      return { ok:false, error:e };
    }finally { __h && __h.end(); } // UPDATED
  }
  function abortPrefetch(path) {
    try {
      const url = new URL(path, location.origin);
      const key = url.pathname + url.search;
      const e = cache.get(key);
      if (e && e.ctrl && e.status === 'running') { try { e.ctrl.abort(); } catch {} }
    } catch {}
  }
  function reuseIfFresh(urlKey, chain) {
    const e = urlKey ? cache.get(urlKey) : null;
    if (e && e.status === 'ready' && e.expiry > Date.now() && sameChain(chain, e.chain)) {
      return { data: e.data, reused: true };
    }
    return null;
  }
  return { prefetch, abortPrefetch, cache, reuseIfFresh };
}

```

5. signals.js: resources/assets/js/reactive/router/signals.js

```js
 // NEW
/* eslint-env browser */
"use strict";

// resources/assets/js/reactive/router/signals.js

/**
 * Router Signals
 * --------------
 * Provides reactive signals for the current route, parameters, and query.
 */

import { signal } from '../libs/reactivity.js'; // your existing tiny signals

// Internal singleton (installed by createRouter)
let _routeSig = null;

export function _installRouteSig(sig) { _routeSig = sig; }

export function useRoute() { return _routeSig; }
export function useParams() {
  const s = signal({});
  if (_routeSig) _routeSig.subscribe && _routeSig.subscribe((r)=> s.set(r.params || {}));
  return s;
}
export function useQuery() {
  const s = signal({});
  if (_routeSig) _routeSig.subscribe && _routeSig.subscribe((r)=> s.set(r.query || {}));
  return s;
}

```

6. reactivity.js: resources/assets/js/reactive/libs/reactivity.js

```js
 "use strict";

// resources/assets/js/reactive/libs/reactivity.js
/**
 * RawNode-Reactive
 * ----------------
 *  * The "Fine-Grained" Engine.
 *  * Now supports Lifecycle Hooks (onCleanup, onMount).
 */
// Zero-dep, fine-grained reactivity with a cooperative, priority-aware scheduler.
// Build-free: ESM exports below; IIFE/UMD wrapper follows at end.
// Updated regions are marked "UPDATED".


const _GLOBAL_SIGNAL_REGISTRY = new Map();
// ───────────────────────────────────────────────────────────────────────────────
// Small env shims
// ───────────────────────────────────────────────────────────────────────────────
const _g = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : {};
const _raf = typeof _g.requestAnimationFrame === "function" ? _g.requestAnimationFrame.bind(_g) : (fn) => setTimeout(fn, 0);
const _ric = typeof _g.requestIdleCallback === "function" ? _g.requestIdleCallback.bind(_g) : null;
const _now = typeof _g.performance !== "undefined" && _g.performance && typeof _g.performance.now === "function" ? () => _g.performance.now() : () => Date.now();

const qMicro =
    typeof queueMicrotask === "function"
        ? queueMicrotask
        : (fn) =>
              Promise.resolve()
                  .then(fn)
                  .catch(() => {});


// ───────────────────────────────────────────────────────────────────────────────
// Dev flag (zero-build friendly)
// - Override explicitly with: globalThis.__RAWNODE_DEV__ = true|false
// - Node: respects process.env.NODE_ENV
// - Browser: treats localhost as dev by default
// ───────────────────────────────────────────────────────────────────────────────
const __DEV__ = (() => {
    // explicit global opt-in/out
    try {
        if (typeof _g !== "undefined" && _g && typeof _g.__RAWNODE_DEV__ !== "undefined") {
            return !!_g.__RAWNODE_DEV__;
        }
    } catch {}

    // Node (or bundlers that polyfill process.env)
    try {
        if (typeof process !== "undefined" && process && process.env && typeof process.env.NODE_ENV === "string") {
            return process.env.NODE_ENV !== "production";
        }
    } catch {}

    // Browser heuristic: localhost is dev; everything else defaults to false
    try {
        if (typeof location !== "undefined" && location && typeof location.hostname === "string") {
            const h = location.hostname;
            if (h === "localhost" || h === "127.0.0.1" || h === "[::1]") return true;
        }
    } catch {}

    return false;
})();

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Plugin bus
// ───────────────────────────────────────────────────────────────────────────────
const _plugins = new Set();
function _call(hook, payload) {
    _plugins.forEach((p) => {
        try {
            if (typeof p[hook] === "function") p[hook](payload);
        } catch (e) {
            // plugin errors must never break the runtime
            // allow plugin to report via its own onError if any
            try {
                if (typeof p.onError === "function") p.onError(e, { hook, payload });
            } catch {}
        }
    });
}
export function install(plugin) {
    if (!plugin) return () => {};

    // Accept plain object plugins directly (no factory wrapper)
    if (typeof plugin === "object") {
        _plugins.add(plugin);
        return () => {
            _plugins.delete(plugin);
        };
    }

    if (typeof plugin !== "function") return () => {};

    const api = Object.freeze({
        onSignalCreate: null,
        onSignalSet: null,
        onEffectSchedule: null,
        onEffectRun: null,
        onEffectDispose: null,
        onComputeStart: null,
        onComputeEnd: null,
        onError: null,
        onIdle: null,
    });

    let added = null;
    try {
        const ret = plugin(api) || null;
        added = ret && typeof ret === "object" ? ret : api;
        _plugins.add(added);
    } catch (e) {
        /* swallow */
    }

    return () => {
        if (added) _plugins.delete(added);
    };
}


// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Priorities & scheduler
// ───────────────────────────────────────────────────────────────────────────────
const P_HIGH = 0,
    P_NORMAL = 1,
    P_LOW = 2;

/** Tunables (kept small for tiny footprint; adapt at runtime if needed). */
const SCHED = {
    sliceBudgetMs: 7, // target time per slice (normal/low)
    maxRunsPerSlice: 250, // back-pressure guard
    agingMs: 40, // bump priority if task waited too long
};

let _laneQueues = [new Set(), new Set(), new Set()]; // high/normal/low
let _flushScheduled = false;
let _flushing = false;
let _lastIdleAt = 0;
let _pendingIdleNotify = false;

// nextTick() queue (Vue-like): resolve after the scheduler reaches idle
const _nextTickQ = [];
function _drainNextTicks() {
    if (_nextTickQ.length === 0) return;
    const q = _nextTickQ.splice(0, _nextTickQ.length);
    for (let i = 0; i < q.length; i++) {
        try {
            q[i]();
        } catch (e) {
            handleError(e, { phase: "nextTick" });
        }
    }
}


function scheduleTask(task, prio) {
    const lane = prio === "high" ? P_HIGH : prio === "low" ? P_LOW : P_NORMAL;
    const q = _laneQueues[lane];
    if (q.has(task) === false) {
        task._queuedAt = _now();
        task._lane = lane;
        q.add(task);
        _call("onEffectSchedule", { task, lane });
    }
    if (_flushScheduled === false) {
        _flushScheduled = true;
        qMicro(flushLoop);
    }
}

function runOne(task) {
    // task is an EffectNode runner
    try {
        task();
    } catch (e) {
        handleError(e, { phase: "run", task });
    }
}

function moreWork() {
    return _laneQueues[0].size + _laneQueues[1].size + _laneQueues[2].size;
}

function takeFromLane(lane) {
    // Sets preserve insertion order; take first
    const q = _laneQueues[lane];
    const it = q.values().next();
    if (it.done) return null;
    const t = it.value;
    q.delete(t);
    return t;
}

function flushLoop() {
    if (_flushing === true) return; // re-entrancy guard
    _flushing = true;
    _flushScheduled = false;

    try {
        let runs = 0;
        while (moreWork() > 0) {
            const start = _now();

            // 1) Always drain HIGH without budget (but bounded by maxRunsPerSlice to avoid starvation).
            let drainedHigh = 0;
            while (_laneQueues[P_HIGH].size > 0 && drainedHigh < SCHED.maxRunsPerSlice) {
                const t = takeFromLane(P_HIGH);
                if (t) runOne(t);
                drainedHigh++;
                runs++;
            }
            if (moreWork() === 0) break;

            // 2) NORMAL with time budget
            let deadline = start + SCHED.sliceBudgetMs;
            while (_laneQueues[P_NORMAL].size > 0 && runs < SCHED.maxRunsPerSlice && _now() < deadline) {
                const t = takeFromLane(P_NORMAL) || null;
                if (!t) break;
                // aging: promote if waited too long
                if (_now() - (t._queuedAt || 0) > SCHED.agingMs) {
                    // run now (already in hand)
                }
                runOne(t);
                runs++;
            }
            if (moreWork() === 0) break;

            // 3) LOW only when time remains; else yield
            deadline = start + SCHED.sliceBudgetMs;
            while (_laneQueues[P_LOW].size > 0 && runs < SCHED.maxRunsPerSlice && _now() < deadline) {
                const t = takeFromLane(P_LOW) || null;
                if (!t) break;
                runOne(t);
                runs++;
            }

            // Yield to frame/idle
            if (moreWork() > 0) {
                // Use rAF when present; else a micro-yield to avoid long tasks.
                if (_ric) {
                    _ric(
                        () => {
                            qMicro(flushLoop);
                        },
                        { timeout: 16 }
                    );
                } else {
                    _raf(() => {
                        qMicro(flushLoop);
                    });
                }
                return; // exit this slice
            }
        }
    } finally {
        _flushing = false;
        // When empty, inform plugins once per idle period
        if (moreWork() === 0) {
            const now = _now();
            if (_pendingIdleNotify === false || now - _lastIdleAt > 8) {
                _lastIdleAt = now;
                _pendingIdleNotify = true;
               qMicro(() => {
    _pendingIdleNotify = false;
    _call("onIdle", { at: Date.now() });
    _drainNextTicks();
});

            }
        }
    }
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Graph nodes & tracking
// ───────────────────────────────────────────────────────────────────────────────
let CURRENT = null; // current consumer (EffectNode | ComputedNode)
const STACK = []; // consumer stack
let TRACKING = true; // for untrack/peek
let BATCH = 0; // batch depth
let TRANSITIONS = 0; // transition depth (low lane routing)



// Nodes touched during a batch (effects + computed dependents)
const _BATCH_QUEUE = new Set();

// Vue-like Effect Scopes: group disposers for a whole component/route subtree.
let CURRENT_SCOPE = null;
const SCOPE_STACK = [];

export function effectScope(detached = false) {
    const parent = detached === true ? null : CURRENT_SCOPE;

    const scope = {
        active: true,
        _disposables: [],
        _cleanups: [],
        run(fn) {
            if (scope.active !== true) return;
            const prev = CURRENT_SCOPE;
            CURRENT_SCOPE = scope;
            SCOPE_STACK.push(scope);
            try {
                return typeof fn === "function" ? fn() : undefined;
            } finally {
                SCOPE_STACK.pop();
                CURRENT_SCOPE = prev;
            }
        },
        stop() {
            if (scope.active !== true) return;
            scope.active = false;

            // Stop effects/computeds/watchers (reverse order like Vue)
            for (let i = scope._disposables.length - 1; i >= 0; i--) {
                try {
                    scope._disposables[i]();
                } catch {}
            }
            scope._disposables.length = 0;

            // Then scope-level cleanups
            for (let i = scope._cleanups.length - 1; i >= 0; i--) {
                try {
                    scope._cleanups[i]();
                } catch {}
            }
            scope._cleanups.length = 0;
        },
        _record(dispose) {
            if (scope.active !== true) return;
            if (typeof dispose === "function") scope._disposables.push(dispose);
        },
    };

    // Parent owns child unless detached
    if (parent && parent.active === true) parent._record(() => scope.stop());

    return scope;
}

export function onScopeDispose(fn) {
    if (!CURRENT_SCOPE || CURRENT_SCOPE.active !== true) return;
    if (typeof fn !== "function") return;
    CURRENT_SCOPE._cleanups.push(fn);
}


// Dev graph (weak to keep memory safe)
const ALL_SIGNALS = new WeakSet();
const ALL_COMPUTEDS = new WeakSet();
const ALL_EFFECTS = new WeakSet();

function pushConsumer(node) {
    STACK.push(node);
    CURRENT = node;
}
function popConsumer() {
    STACK.pop();
    CURRENT = STACK.length ? STACK[STACK.length - 1] : null;
}

function defaultEquals(a, b) {
    return a === b;
}

// Shared error funnel
function handleError(err, info) {
    try {
        _call("onError", err, info || {});
    } catch {}
    if (info && typeof info.onError === "function") {
        try {
            info.onError(err);
            return;
        } catch {}
    }
    // last resort: console
    try {
        console.error("[rawnode-reactive] error", err);
    } catch {}
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: signal()
// ───────────────────────────────────────────────────────────────────────────────
export function signal(initial, opts) {
    const eq = opts && typeof opts.equals === "function" ? opts.equals : defaultEquals;
    const node = {
        kind: "signal",
        name: (opts && opts.name) || undefined,
        value: initial,
        subs: new Set(), // Set<EffectNode|ComputedNode>
        equals: eq,
    };
    ALL_SIGNALS.add(node);

    if (opts && opts.name && typeof opts.name === "string") {
        _GLOBAL_SIGNAL_REGISTRY.set(opts.name, read);
    }

    function read() {
        if (TRACKING === true && CURRENT !== null) {
            // link current consumer to this signal
            node.subs.add(CURRENT);
            //CURRENT._deps.add(node.subs);
            (CURRENT._deps ? CURRENT._deps : CURRENT._sources).add(node.subs);
        }
        return node.value;
    }
    read.set = function set(next) {
        const n = typeof next === "function" ? next(node.value) : next;
        if (node.equals(n, node.value) === true) return;
        node.value = n;
        _call("onSignalSet", { node, next: n });

        // notify dependents once
        // notify dependents once
        if (BATCH > 0) {
            // Mark dependents to be scheduled after batch exit
            node.subs.forEach((sub) => {
                if (sub._isComputed === true) {
                    sub._dirty = true;
                    sub._subs.forEach((d) => {
                        d._needsSchedule = true;
                        _BATCH_QUEUE.add(d);
                    });
                } else {
                    sub._needsSchedule = true;
                    _BATCH_QUEUE.add(sub);
                }
            });
            return;
        }

        node.subs.forEach((sub) => {
            // Computed nodes mark dirty + fanout; Effect nodes schedule
            if (sub._isComputed === true) {
                sub._dirty = true;
                // notify its own subscribers (effects or computeds)
                sub._subs.forEach((d) => {
                    d._needsSchedule = true;
                });
            } else {
                sub._needsSchedule = true;
            }
            scheduleNodeIfNeeded(sub);
        });
    };


    // Vue-like ergonomics (without breaking the existing callable signal() contract)
    try {
        Object.defineProperty(read, "_node", { value: node });
        Object.defineProperty(read, "__v_isRef", { value: true });
        Object.defineProperty(read, "__rn_isRef", { value: true });
        Object.defineProperty(read, "value", {
            get() {
                return read();
            },
            set(v) {
                read.set(v);
            },
        });
    } catch {}

    // Force-notify (useful for mutable objects + "triggerRef" flows)
    read.trigger = function trigger() {
        _call("onSignalSet", { node, next: node.value, forced: true });

        if (BATCH > 0) {
            node.subs.forEach((sub) => {
                if (sub._isComputed === true) {
                    sub._dirty = true;
                    sub._subs.forEach((d) => {
                        d._needsSchedule = true;
                        _BATCH_QUEUE.add(d);
                    });
                } else {
                    sub._needsSchedule = true;
                    _BATCH_QUEUE.add(sub);
                }
            });
            return;
        }

        node.subs.forEach((sub) => {
            if (sub._isComputed === true) {
                sub._dirty = true;
                sub._subs.forEach((d) => {
                    d._needsSchedule = true;
                });
            } else {
                sub._needsSchedule = true;
            }
            scheduleNodeIfNeeded(sub);
        });
    };


    _call("onSignalCreate", { node });
    return read;
}

function scheduleNodeIfNeeded(node) {
    if (node._isComputed === true) {
        // Computed doesn't schedule itself; its dependents do
        node._subs.forEach((d) => {
            if (d === node) return; // safety: never schedule self
            if (d._scheduled !== true && d._needsSchedule === true) {
                d._needsSchedule = false;
                d._scheduled = true;
                const pr = d._priority || "normal";
                scheduleTask(d._runner, pr);
            }
        });
    } else {
        // Effect
        if (node._scheduled !== true && node._needsSchedule === true) {
            node._needsSchedule = false;
            node._scheduled = true;
            const pr = node._priority || "normal";
            scheduleTask(node._runner, pr);
        }
    }
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: effect()
// ───────────────────────────────────────────────────────────────────────────────
export function effect(fn, deps, opts) {
    const node = {
        kind: "effect",
        name: (opts && opts.name) || undefined,
        _deps: new Set(), // Set<Set<Consumer>>
        _cleanup: null,
        _scheduled: false,
        _needsSchedule: false,
        _priority: (opts && opts.priority) || (TRANSITIONS > 0 ? "low" : "normal"),
        _sync: !!(opts && opts.sync === true),
        _runner: run,
    };
    ALL_EFFECTS.add(node);

    function cleanup() {
        const c = node._cleanup;
        if (c) {
            node._cleanup = null;
            try {
                c();
            } catch {}
        }
    }
    function unsubscribe() {
        node._deps.forEach((depSet) => {
            try {
                depSet.delete(node);
            } catch {}
        });
        node._deps.clear();
    }

    function run() {
        node._scheduled = false;
        cleanup();
        unsubscribe();
        pushConsumer(node);
        try {
        // UPDATED: profiler tap – tells plugins an effect is about to run
        _call("onEffectRun", { node });
            const ret = typeof fn === "function" ? fn() : undefined;
            if (typeof ret === "function") node._cleanup = ret;
        } catch (e) {
            handleError(e, { phase: "effect", onError: opts && opts.onError });
        } finally {
            popConsumer();
        }
    }

    if (Array.isArray(deps) && deps.length > 0) {
        // static deps: subscribe once
        deps.forEach((d) => {
            if (typeof d === "function" && d.set == null) {
                // computed-like getter: read once to register
                pushConsumer(node);
                try {
                    d();
                } finally {
                    popConsumer();
                }
            } else if (typeof d === "function" && d.set) {
                // signal: reading registers
                pushConsumer(node);
                try {
                    d();
                } finally {
                    popConsumer();
                }
            }
        });
    }

    if (node._sync === true) {
        // immediate run (synchronous)
        run();
    } else {
        node._scheduled = true;
        scheduleTask(node._runner, node._priority);
    }

   const dispose = function dispose() {
        try {
            cleanup();
            unsubscribe();
            _call("onEffectDispose", { node });
        } catch {}
    };

    // Expose internals (non-enumerable) for devtools/scopes without changing the runtime contract.
    try {
        Object.defineProperty(dispose, "_node", { value: node });
    } catch {}

    // Auto-register to the current effect scope (Vue-like)
    if (CURRENT_SCOPE && CURRENT_SCOPE.active === true) {
        CURRENT_SCOPE._record(dispose);
    }

    return dispose;

}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: computed()
// ───────────────────────────────────────────────────────────────────────────────
export function computed(getter, deps, opts) {
    // Vue-style signature support:
    //   computed(() => ...)
    //   computed({ get(){...}, set(v){...} })
    const hasObjectSig = getter && typeof getter === "object";
    const getFn = hasObjectSig ? getter.get : getter;
    const setFn = hasObjectSig ? getter.set : undefined;

    const node = {
        kind: "computed",
        name: (opts && opts.name) || undefined,
        _isComputed: true,
        _dirty: true,
        _value: undefined,
        _sources: new Set(), // Set<Set<Consumer>>
        _subs: new Set(), // dependents (effects or computeds)
        _keepAlive: !!(opts && opts.keepAlive === true),
        _stopped: false,
    };
    ALL_COMPUTEDS.add(node);

    // Alias to match the consumer contract used by signal/computed read() paths:
    // Effects have `_deps`; computeds track sources in `_sources`.
    // The core assumes CURRENT._deps exists; this alias makes it uniform.
    node._deps = node._sources;

    function unsubscribeSources() {
        node._sources.forEach((s) => {
            try {
                s.delete(node);
            } catch {}
        });
        node._sources.clear();
    }

    function stop() {
        if (node._stopped === true) return;
        node._stopped = true;
        unsubscribeSources();
        try {
            node._subs.clear();
        } catch {}
    }

    function evaluate() {
        if (node._stopped === true) return;
        if (node._dirty !== true) return;
        unsubscribeSources();
        pushConsumer(node);
        _call("onComputeStart", { node });
        try {
            node._value = typeof getFn === "function" ? getFn() : undefined;
            node._dirty = false;
        } catch (e) {
            handleError(e, { phase: "compute" });
        } finally {
            _call("onComputeEnd", { node });
            popConsumer();
        }
    }

    function read() {
        if (node._stopped !== true && TRACKING === true && CURRENT !== null) {
            node._subs.add(CURRENT);
            (CURRENT._deps ? CURRENT._deps : CURRENT._sources).add(node._subs);
        }
        if (node._dirty === true) evaluate();
        return node._value;
    }

    // register static deps if provided (helpful for stable graphs)
    if (Array.isArray(deps) && deps.length > 0) {
        pushConsumer(node);
        try {
            deps.forEach((d) => {
                if (typeof d === "function") d();
            });
        } finally {
            popConsumer();
        }
    }

    // When a source signal/computed changes, they schedule this computed as a task.
    // We mark dirty and fanout to subscribers. If unused and not keepAlive, detach from sources to avoid leaks.
    node._runner = function markDirtyAndFanout() {
        if (node._stopped === true) return;

        node._dirty = true;

        // If nothing is subscribed, detach to avoid holding strong references forever.
        if (node._keepAlive !== true && node._subs.size === 0) {
            unsubscribeSources();
            return;
        }

        node._subs.forEach((d) => {
            d._needsSchedule = true;
            scheduleNodeIfNeeded(d);
        });
    };

    // Writable computed support (Vue-like)
    if (typeof setFn === "function") {
        read.set = function set(v) {
            try {
                setFn(v);
            } catch (e) {
                handleError(e, { phase: "compute:set" });
            }
        };
    }

    // Mark so template proxies can safely auto-unwrap computeds without calling arbitrary functions.
    read._isComputed = true;

    // Vue-like ergonomics (computed is a Ref)
    try {
        Object.defineProperty(read, "_node", { value: node });
        Object.defineProperty(read, "__v_isRef", { value: true });
        Object.defineProperty(read, "__rn_isRef", { value: true });
        Object.defineProperty(read, "value", {
            get() {
                return read();
            },
            set: typeof setFn === "function" ? (v) => read.set(v) : undefined,
        });
    } catch {}

    // Manual disposal + scope integration
    read.stop = stop;
    if (CURRENT_SCOPE && CURRENT_SCOPE.active === true) {
        CURRENT_SCOPE._record(stop);
    }

    return read;
}


// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: memo()
// ───────────────────────────────────────────────────────────────────────────────
export function memo(fn, deps) {
    const val = computed(fn, deps);
    return function read() {
        return val();
    };
}


// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: reactive() (Deep Proxy)
// ───────────────────────────────────────────────────────────────────────────────
// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: reactive() (Vue-grade Proxy: cached + iteration aware + readonly/shallow)
// ───────────────────────────────────────────────────────────────────────────────
// Target -> { prim: Map<Key, Signal>, obj: WeakMap<object|function, Signal> }
const PROXY_SIGS = new WeakMap();

const ITERATE_KEY = Symbol("rn.iterate");
// Triggers key-specific readers on Map/Set clear without needing to fanout every key dep.
const CLEAR_KEY = Symbol("rn.clear");

// Vue parity: Map keys() iteration is tracked separately from values()/entries()/forEach() iteration.
const MAP_KEY_ITERATE_KEY = Symbol("rn.mapKeyIterate");



const RAW = Symbol("rn.raw");
const SKIP = Symbol("rn.skip");

const REACTIVE_CACHE = new WeakMap();
const SHALLOW_REACTIVE_CACHE = new WeakMap();
const READONLY_CACHE = new WeakMap();
const SHALLOW_READONLY_CACHE = new WeakMap();

function _getDepStore(target) {
    let store = PROXY_SIGS.get(target);
    if (!store) {
        store = { prim: new Map(), obj: new WeakMap() };
        PROXY_SIGS.set(target, store);
    }
    return store;
}

function getKeySignal(target, key) {
    const store = _getDepStore(target);
    const isObjKey = (typeof key === "object" && key !== null) || typeof key === "function";
    const map = isObjKey ? store.obj : store.prim;

    let s = map.get(key);
    if (!s) {
        s = signal(0); // Version counter
        map.set(key, s);
    }
    return s;
}

function _isObject(v) {
    return typeof v === "object" && v !== null;
}

function _isPlainOrArray(v) {
    const t = Object.prototype.toString.call(v);
    return t === "[object Object]" || t === "[object Array]";
}

// Vue parity helper: refs nested inside arrays/collections are NOT auto-unwrapped.
// (Vue only unwraps refs when nested inside reactive *objects*, and skips array numeric indices.)
function _isIntegerKey(key) {
    if (typeof key === "number") return Number.isInteger(key) && key >= 0;
    if (typeof key !== "string") return false;
    const n = Number(key);
    return Number.isInteger(n) && String(n) === key && n >= 0;
}

// Internal (stricter than isRef()):
// - For functions: trust isRef() (signals/refs/computeds are callable in this engine).
// - For objects: only unwrap if it's a real ref (flagged), not any `{ value: ... }` object.
function _isUnwrappableRef(v) {
    if (!v) return false;
    if (typeof v === "function") return isRef(v);
    if (typeof v === "object") return v.__v_isRef === true || v.__rn_isRef === true;
    return false;
}

function _unrefUnwrappable(v) {
    return typeof v === "function" ? v() : v.value;
}


function _track(target, key) {
    if (TRACKING && CURRENT) getKeySignal(target, key)();
}

function _trigger(target, key, type, alsoIterate) {
    // per-key
    getKeySignal(target, key).set((v) => v + 1);

    // iteration key for add/delete/clear and certain array ops
    if (alsoIterate === true || type === "add" || type === "delete" || type === "clear") {
        getKeySignal(target, ITERATE_KEY).set((v) => v + 1);
    }
    if (Array.isArray(target) && key === "length") {
        getKeySignal(target, ITERATE_KEY).set((v) => v + 1);
    }
}


export function markRaw(obj) {
    if (!_isObject(obj)) return obj;
    try {
        Object.defineProperty(obj, SKIP, { value: true });
    } catch {}
    return obj;
}

export function toRaw(v) {
    if (!v) return v;
    const prev = TRACKING;
    TRACKING = false;
    try {
        return v[RAW] || v;
    } finally {
        TRACKING = prev;
    }
}

export function isReactive(v) {
    const prev = TRACKING;
    TRACKING = false;
    try {
        return !!(v && v.__isReactive === true);
    } finally {
        TRACKING = prev;
    }
}
export function isReadonly(v) {
    const prev = TRACKING;
    TRACKING = false;
    try {
        return !!(v && v.__isReadonly === true);
    } finally {
        TRACKING = prev;
    }
}
export function isProxy(v) {
    return isReactive(v) || isReadonly(v);
}

// Vue-like helper
export function isShallow(v) {
    const prev = TRACKING;
    TRACKING = false;
    try {
        // shallow refs
        if (v && (v.__rn_isShallowRef === true || v.__v_isShallow === true)) return true;
        // shallow proxies
        return !!(v && v.__isShallow === true);
    } finally {
        TRACKING = prev;
    }
}

export function isShallowRef(v) {
    return isRef(v) && (v.__rn_isShallowRef === true || v.__v_isShallow === true);
}



// ───────────────────────────────────────────────────────────────────────────────
// Collection (Map/Set) instrumentation (Vue-like semantics, brand-safe)
// ───────────────────────────────────────────────────────────────────────────────

function _isMap(v) {
    return v instanceof Map;
}
function _isSet(v) {
    return v instanceof Set;
}

function _collectionIndex(ro, shallow) {
    return (ro ? 2 : 0) + (shallow ? 1 : 0);
}

function _wrapCollectionValue(v, ro, shallow) {
    if (shallow === true || !_isObject(v)) return v;
    return _createReactive(v, ro, false);
}


// ───────────────────────────────────────────────────────────────────────────────
// Dev-only invariant: warn about Set identity surprises with refs/signals.
// Problem: Sets are identity-based.
//   set.add(ref(1)); set.has(1) === false  (common “why??” for Vue/React folks)
//
// We warn only when:
//  - an operation fails (.has/.delete returns false)
//  - but the Set contains a ref/signal that unwraps to the queried value
//  - (or the inverse: queried a ref, but Set stores the unwrapped value)
// And we warn ONCE per Set instance to avoid noise.
// ───────────────────────────────────────────────────────────────────────────────
const _DEV_WARNED_SET_REF_IDENTITY =
    typeof WeakSet !== "undefined" ? new WeakSet() : new Set();

function _devWarnSetRefIdentity(rawSet, query, op) {
    if (__DEV__ !== true) return;
    if (!rawSet || !_isSet(rawSet)) return;
    if (_DEV_WARNED_SET_REF_IDENTITY.has(rawSet)) return;

    // Avoid accidentally participating in dependency tracking while warning.
    const prevTracking = TRACKING;
    TRACKING = false;

    try {
        const qIsRef = isRef(query);

        // Case A: user calls .has(unref(ref)) but Set stores the ref
        if (qIsRef !== true) {
            let match = false;

            // Only scan when it *might* be the ref/unref identity pitfall.
            // (still cheap enough for dev-only, and only on failed ops)
            for (const v of rawSet) {
                if (!isRef(v)) continue;

                let uv;
                try {
                    uv = unref(v);
                } catch {
                    continue;
                }

                if (Object.is(uv, query)) {
                    match = true;
                    break;
                }
            }

            if (!match) return;

            _DEV_WARNED_SET_REF_IDENTITY.add(rawSet);
            try {
                console.warn(
                    `[rawnode-reactive] Set.${op}() identity mismatch: this Set contains a ref/signal, but you passed its unwrapped value. ` +
                        `Sets use identity, so use Set.${op}(theRef) or store unref(theRef) instead.`
                );
            } catch {}
            return;
        }

        // Case B: user calls .has(ref) but Set stores unwrapped value
        let uq;
        try {
            uq = unref(query);
        } catch {
            return;
        }

        const uqRaw = toRaw(uq);
        const hasUnwrapped = rawSet.has(uqRaw) || (uqRaw !== uq && rawSet.has(uq));
        if (!hasUnwrapped) return;

        _DEV_WARNED_SET_REF_IDENTITY.add(rawSet);
        try {
            console.warn(
                `[rawnode-reactive] Set.${op}() identity mismatch: you passed a ref/signal, but the Set stores its unwrapped value. ` +
                    `Store the ref itself, or query with unref(ref).`
            );
        } catch {}
    } finally {
        TRACKING = prevTracking;
    }
}

function _wrapMapIterator(raw, method, ro, shallow) {
    const it = raw[method]();
    const wrap = (v) => _wrapCollectionValue(v, ro, shallow);
    const isEntries = method === "entries" || method === Symbol.iterator;

    return {
        next() {
            const r = it.next();
            if (r.done) return r;
            const v = r.value;
            if (isEntries) return { value: [wrap(v[0]), wrap(v[1])], done: false };
            return { value: wrap(v), done: false };
        },
        [Symbol.iterator]() {
            return this;
        },
    };
}

function _wrapSetIterator(raw, method, ro, shallow) {
    const it = raw[method]();
    const wrap = (v) => _wrapCollectionValue(v, ro, shallow);
    const isEntries = method === "entries";

    return {
        next() {
            const r = it.next();
            if (r.done) return r;
            const v = r.value;
            if (isEntries) return { value: [wrap(v[0]), wrap(v[1])], done: false };
            return { value: wrap(v), done: false };
        },
        [Symbol.iterator]() {
            return this;
        },
    };
}

function _createMapInstrumentations(ro, shallow) {
    const wrap = (v) => _wrapCollectionValue(v, ro, shallow);

    return {
        get(key) {
            const raw = toRaw(this);
            const rawKey = toRaw(key);

            _track(raw, rawKey);
            if (rawKey !== key) _track(raw, key);
            _track(raw, CLEAR_KEY);

            let res;
            if (raw.has(rawKey)) res = raw.get(rawKey);
            else if (rawKey !== key) res = raw.get(key);
            else res = raw.get(rawKey);

            return wrap(res);
        },

        has(key) {
            const raw = toRaw(this);
            const rawKey = toRaw(key);

            _track(raw, rawKey);
            if (rawKey !== key) _track(raw, key);
            _track(raw, CLEAR_KEY);

            return raw.has(rawKey) || (rawKey !== key && raw.has(key));
        },

        set(key, value) {
            if (ro === true) return this;

            const raw = toRaw(this);
            const rawKey = toRaw(key);
            const rawVal = toRaw(value);

            const hadRaw = raw.has(rawKey);
            const hadProxy = rawKey !== key && raw.has(key);

            const oldVal = hadRaw ? raw.get(rawKey) : hadProxy ? raw.get(key) : undefined;

            // If an old entry exists under the proxy-key, migrate it to the raw-key to avoid duplicates.
            if (hadProxy && !hadRaw) {
                try {
                    raw.delete(key);
                } catch {}
                raw.set(rawKey, rawVal);

                 _trigger(raw, rawKey, "set", true);
                _trigger(raw, key, "set", true);
                // Vue parity: key identity changed, so keys() iteration must update too.
                _trigger(raw, MAP_KEY_ITERATE_KEY, "set");
                return this;

            }

            raw.set(rawKey, rawVal);

                   if (!hadRaw && !hadProxy) {
                _trigger(raw, rawKey, "add");
                if (rawKey !== key) _trigger(raw, key, "add");
                // Vue parity: Map keys() observers should run when keys change.
                _trigger(raw, MAP_KEY_ITERATE_KEY, "set");
            } else if (Object.is(oldVal, rawVal) === false) {

                // Updating an existing key should also invalidate iteration observers.
                _trigger(raw, rawKey, "set", true);
                if (rawKey !== key) _trigger(raw, key, "set", true);
            }

            return this;
        },

        delete(key) {
            if (ro === true) return false;

            const raw = toRaw(this);
            const rawKey = toRaw(key);

            const hadRaw = raw.has(rawKey);
            const hadProxy = rawKey !== key && raw.has(key);
            const res = hadRaw ? raw.delete(rawKey) : hadProxy ? raw.delete(key) : false;

                       if (res) {
                _trigger(raw, rawKey, "delete");
                if (rawKey !== key) _trigger(raw, key, "delete");
                // Vue parity: keys() iteration must update when a key is removed.
                _trigger(raw, MAP_KEY_ITERATE_KEY, "set");
            }
            return res;

        },

               clear() {
            if (ro === true) return;
            const raw = toRaw(this);
            if (raw.size === 0) return;
            raw.clear();
            // Key-specific readers track CLEAR_KEY
            _trigger(raw, CLEAR_KEY, "clear");
            // Vue parity: keys() iteration must update when cleared.
            _trigger(raw, MAP_KEY_ITERATE_KEY, "set");
        },


        forEach(cb, thisArg) {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            const proxy = this;

            raw.forEach((v, k) => {
                cb.call(thisArg, wrap(v), wrap(k), proxy);
            });
        },

               keys() {
            const raw = toRaw(this);
            // Vue parity: keys() should NOT retrigger on value-only updates.
            _track(raw, MAP_KEY_ITERATE_KEY);
            return _wrapMapIterator(raw, "keys", ro, shallow);
        },


        values() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            return _wrapMapIterator(raw, "values", ro, shallow);
        },

        entries() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            return _wrapMapIterator(raw, "entries", ro, shallow);
        },

        [Symbol.iterator]() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            return _wrapMapIterator(raw, Symbol.iterator, ro, shallow);
        },
    };
}

function _createSetInstrumentations(ro, shallow) {
    const wrap = (v) => _wrapCollectionValue(v, ro, shallow);

    return {
               has(value) {
            const raw = toRaw(this);
            const rawVal = toRaw(value);

            _track(raw, rawVal);
            if (rawVal !== value) _track(raw, value);
            _track(raw, CLEAR_KEY);

            const res = raw.has(rawVal) || (rawVal !== value && raw.has(value));
            if (res === false) _devWarnSetRefIdentity(raw, value, "has");
            return res;
        },

        add(value) {
            if (ro === true) return this;

            const raw = toRaw(this);
            const rawVal = toRaw(value);

            const hadRaw = raw.has(rawVal);
            const hadProxy = rawVal !== value && raw.has(value);

            if (hadProxy && !hadRaw) {
                try {
                    raw.delete(value);
                } catch {}
                raw.add(rawVal);

                _trigger(raw, rawVal, "add");
                _trigger(raw, value, "add");
                return this;
            }

            raw.add(rawVal);

            if (!hadRaw && !hadProxy) {
                _trigger(raw, rawVal, "add");
                if (rawVal !== value) _trigger(raw, value, "add");
            }

            return this;
        },

              delete(value) {
            if (ro === true) return false;

            const raw = toRaw(this);
            const rawVal = toRaw(value);

            const hadRaw = raw.has(rawVal);
            const hadProxy = rawVal !== value && raw.has(value);
            const res = hadRaw ? raw.delete(rawVal) : hadProxy ? raw.delete(value) : false;

            if (res) {
                _trigger(raw, rawVal, "delete");
                if (rawVal !== value) _trigger(raw, value, "delete");
            } else {
                _devWarnSetRefIdentity(raw, value, "delete");
            }

            return res;
        },

        clear() {
            if (ro === true) return;
            const raw = toRaw(this);
            if (raw.size === 0) return;
            raw.clear();
            _trigger(raw, CLEAR_KEY, "clear");
        },

        forEach(cb, thisArg) {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            const proxy = this;

            raw.forEach((v) => {
                const vv = wrap(v);
                // Set.forEach(value, value, set)
                cb.call(thisArg, vv, vv, proxy);
            });
        },

        keys() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            // Set.keys() === Set.values()
            return _wrapSetIterator(raw, "values", ro, shallow);
        },

        values() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            return _wrapSetIterator(raw, "values", ro, shallow);
        },

        entries() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            return _wrapSetIterator(raw, "entries", ro, shallow);
        },

        [Symbol.iterator]() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            return _wrapSetIterator(raw, Symbol.iterator, ro, shallow);
        },
    };
}

const _MAP_INSTR = [
    _createMapInstrumentations(false, false),
    _createMapInstrumentations(false, true),
    _createMapInstrumentations(true, false),
    _createMapInstrumentations(true, true),
];

const _SET_INSTR = [
    _createSetInstrumentations(false, false),
    _createSetInstrumentations(false, true),
    _createSetInstrumentations(true, false),
    _createSetInstrumentations(true, true),
];

function _createCollectionProxy(target, ro, shallow) {
    const idx = _collectionIndex(ro, shallow);
    const instr = _isMap(target) ? _MAP_INSTR[idx] : _SET_INSTR[idx];

    return new Proxy(target, {
        get(t, key, receiver) {
            if (key === RAW) return t;

            if (key === "__isReactive") return ro !== true;
            if (key === "__isReadonly") return ro === true;
            if (key === "__isProxy") return true;

            if (key === "__raw") return t;
            if (key === "__isShallow") return shallow === true;

            // Map/Set size is a getter that must track iteration
            if (key === "size") {
                _track(t, ITERATE_KEY);
                return Reflect.get(t, key, t);
            }

            if (key in instr) return instr[key];

            return Reflect.get(t, key, receiver);
        },
    });
}


function _createReactive(target, ro, shallow) {
    if (!_isObject(target)) return target;
    if (target[SKIP] === true) return target;

    // Already a proxy of some kind
    if (isProxy(target)) return target;

    // Skip Map/Set/Date/etc (Proxy breaks built-in brand checks)
        const cache = ro
        ? shallow
            ? SHALLOW_READONLY_CACHE
            : READONLY_CACHE
        : shallow
            ? SHALLOW_REACTIVE_CACHE
            : REACTIVE_CACHE;

    const existing = cache.get(target);
    if (existing) return existing;

    // Collections: Map / Set are instrumented (brand-safe; methods bind to raw via toRaw(this))
    if (_isMap(target) || _isSet(target)) {
        const proxy = _createCollectionProxy(target, ro, shallow);
        cache.set(target, proxy);
        return proxy;
    }

    // Skip other exotic objects (Date/RegExp/etc) to avoid brand/slot issues
    if (_isPlainOrArray(target) !== true) return target;

    const proxy = new Proxy(target, {

               get(t, key, receiver) {
            if (key === RAW) return t;

            if (key === "__isReactive") return ro !== true;
            if (key === "__isReadonly") return ro === true;
            if (key === "__isProxy") return true;

            if (key === "__raw") return t;
            if (key === "__isShallow") return shallow === true;

            // Track property reads (readonly still tracks)
            _track(t, key);

            const val = Reflect.get(t, key, receiver);

            // Vue parity: shallow proxies do not unwrap refs.
            if (shallow === true) return val;

            // Vue parity: unwrap refs when nested inside reactive objects,
            // but do NOT unwrap refs inside arrays at numeric indices.
            if (_isUnwrappableRef(val)) {
                if (Array.isArray(t) && _isIntegerKey(key)) return val;
                return _unrefUnwrappable(val);
            }

            if (_isObject(val)) return _createReactive(val, ro, false);
            return val;
        },

        set(t, key, value, receiver) {
            if (ro === true) return true;

            const hadKey = Object.prototype.hasOwnProperty.call(t, key);
            const oldVal = Reflect.get(t, key, receiver);

            // Vue parity: write-through assignment for refs on reactive *objects*:
            // state.foo = 123 sets fooRef.value = 123 (doesn't replace the ref),
            // but arrays at numeric indices keep refs as-is.
            if (
                shallow !== true &&
                _isUnwrappableRef(oldVal) &&
                !_isUnwrappableRef(value) &&
                !(Array.isArray(t) && _isIntegerKey(key))
            ) {
                if (typeof oldVal === "function" && typeof oldVal.set === "function") oldVal.set(value);
                else oldVal.value = value;
                return true;
            }

            const res = Reflect.set(t, key, value, receiver);

            if (Object.is(oldVal, value) === false) {
                _trigger(t, key, hadKey ? "set" : "add");
            }
            return res;
        },


        deleteProperty(t, key) {
            if (ro === true) return true;

            const hadKey = Object.prototype.hasOwnProperty.call(t, key);
            const res = Reflect.deleteProperty(t, key);
            if (hadKey && res) _trigger(t, key, "delete");
            return res;
        },

        has(t, key) {
            _track(t, key);
            return Reflect.has(t, key);
        },

        ownKeys(t) {
            _track(t, ITERATE_KEY);
            return Reflect.ownKeys(t);
        },

        defineProperty(t, key, desc) {
            if (ro === true) return true;

            const hadKey = Object.prototype.hasOwnProperty.call(t, key);
            const res = Reflect.defineProperty(t, key, desc);
            _trigger(t, key, hadKey ? "set" : "add");
            return res;
        },
    });

    cache.set(target, proxy);
    return proxy;
}

export function reactive(target) {
    return _createReactive(target, false, false);
}

export function shallowReactive(target) {
    return _createReactive(target, false, true);
}

export function readonly(target) {
    return _createReactive(target, true, false);
}

export function shallowReadonly(target) {
    return _createReactive(target, true, true);
}

// Vue-like helper: unwrap refs on get, write-through to .value on set
export function proxyRefs(obj) {
    if (!_isObject(obj)) return obj;
    return new Proxy(obj, {
        get(t, key, r) {
            const v = Reflect.get(t, key, r);
            return isRef(v) ? unref(v) : v;
        },
        set(t, key, value, r) {
            const old = Reflect.get(t, key, r);
            if (isRef(old) && !isRef(value)) {
                if (typeof old === "function" && typeof old.set === "function") old.set(value);
                else old.value = value;
                return true;
            }
            return Reflect.set(t, key, value, r);
        },
    });
}

// Convenience: Vue-ish "setup state" ergonomics in one call
export function reactiveRefs(target) {
    return proxyRefs(reactive(target));
}
export function shallowReactiveRefs(target) {
    return proxyRefs(shallowReactive(target));
}


// ───────────────────────────────────────────────────────────────────────────────
// NEW: Optional "proxyRefs-style" unwrapping for Map/Set values
// NOTE: Vue intentionally does NOT unwrap refs inside collections by default.
// Our core collection proxies preserve that behavior.
// These wrappers are an explicit opt-in for "learning-curve win" ergonomics.
// ───────────────────────────────────────────────────────────────────────────────

const _MAP_REFS_PROXY_CACHE = new WeakMap();
const _SET_REFS_PROXY_CACHE = new WeakMap();

function _unwrapCollectionMaybe(v, shallow) {
    return shallow ? v : _isUnwrappableRef(v) ? _unrefUnwrappable(v) : v;
}

function _wrapProxyRefsValueIterator(it, shallow) {
    return {
        [Symbol.iterator]() {
            return this;
        },
        next() {
            const r = it.next();
            if (r.done) return r;
            return { value: _unwrapCollectionMaybe(r.value, shallow), done: false };
        },
    };
}

function _wrapProxyRefsEntryIterator(it, shallow) {
    return {
        [Symbol.iterator]() {
            return this;
        },
        next() {
            const r = it.next();
            if (r.done) return r;
            const v = r.value;
            // Map entries: [k, v] | Set entries: [v, v]
            if (Array.isArray(v)) {
                return { value: [v[0], _unwrapCollectionMaybe(v[1], shallow)], done: false };
            }
            return { value: v, done: false };
        },
    };
}

/**
 * proxyMapRefs(map, opts?)
 * - Unwraps ref values on .get(), iteration, .forEach()
 * - Optional write-through on .set() when existing value is a ref (default true)
 *
 * opts:
 *  - shallow: boolean (default false)
 *  - writeThrough: boolean (default true)
 */
export function proxyMapRefs(map, opts) {
    const raw = toRaw(map);
    if (!(raw instanceof Map)) return map;

    const cached = _MAP_REFS_PROXY_CACHE.get(map);
    if (cached) return cached;

    const shallow = !!(opts && opts.shallow === true);
    const writeThrough = opts ? opts.writeThrough !== false : true;

    const fnCache = new Map();

    const proxy = new Proxy(map, {
        get(t, key, receiver) {
            // Let toRaw(proxyMapRefs(...)) unwrap to the underlying raw Map.
            if (key === RAW) return toRaw(t);
            if (key === "__rn_isProxyMapRefs") return true;

            const hit = fnCache.get(key);
            if (hit) return hit;

            let out;

            if (key === "get") {
                out = function (k) {
                    const v = t.get(k);
                    return _unwrapCollectionMaybe(v, shallow);
                };
            } else if (key === "set") {
                out = function (k, v) {
                    if (writeThrough) {
                        const old = t.get(k);
                        if (_isUnwrappableRef(old) && !_isUnwrappableRef(v)) {
                            if (typeof old === "function" && typeof old.set === "function") old.set(v);
                            else old.value = v;
                            return receiver; // keep chaining on wrapper
                        }
                    }
                    t.set(k, v);
                    return receiver; // keep chaining on wrapper
                };
            } else if (key === "forEach") {
                out = function (cb, thisArg) {
                    if (typeof cb !== "function") return t.forEach(cb, thisArg);
                    return t.forEach((v, k) => cb.call(thisArg, _unwrapCollectionMaybe(v, shallow), k, receiver));
                };
            } else if (key === "values") {
                out = function () {
                    return _wrapProxyRefsValueIterator(t.values(), shallow);
                };
            } else if (key === "entries") {
                out = function () {
                    return _wrapProxyRefsEntryIterator(t.entries(), shallow);
                };
            } else if (key === Symbol.iterator) {
                out = function () {
                    return _wrapProxyRefsEntryIterator(t[Symbol.iterator](), shallow);
                };
            } else {
                // Critical: bind functions to the underlying Map/proxy to preserve brand checks.
                const val = Reflect.get(t, key, t);
                if (typeof val === "function") {
                    out = val.bind(t);
                } else {
                    return val; // do NOT cache dynamic getters like size
                }
            }

            fnCache.set(key, out);
            return out;
        },
    });

    _MAP_REFS_PROXY_CACHE.set(map, proxy);
    return proxy;
}

/**
 * proxySetRefs(set, opts?)
 * - Unwraps ref values on iteration + forEach.
 * - NOTE: This does not (and should not) “fix” identity semantics for has()/delete()
 *   if your Set stores refs — it remains an identity collection.
 *
 * opts:
 *  - shallow: boolean (default false)
 */
export function proxySetRefs(set, opts) {
    const raw = toRaw(set);
    if (!(raw instanceof Set)) return set;

    const cached = _SET_REFS_PROXY_CACHE.get(set);
    if (cached) return cached;

    const shallow = !!(opts && opts.shallow === true);
    const fnCache = new Map();

    const proxy = new Proxy(set, {
        get(t, key, receiver) {
            if (key === RAW) return toRaw(t);
            if (key === "__rn_isProxySetRefs") return true;

            const hit = fnCache.get(key);
            if (hit) return hit;

            let out;

            if (key === "forEach") {
                out = function (cb, thisArg) {
                    if (typeof cb !== "function") return t.forEach(cb, thisArg);
                    return t.forEach((v) => {
                        const u = _unwrapCollectionMaybe(v, shallow);
                        return cb.call(thisArg, u, u, receiver);
                    });
                };
            } else if (key === "values" || key === "keys") {
                out = function () {
                    return _wrapProxyRefsValueIterator(t.values(), shallow);
                };
            } else if (key === "entries") {
                out = function () {
                    const it = t.entries();
                    return {
                        [Symbol.iterator]() {
                            return this;
                        },
                        next() {
                            const r = it.next();
                            if (r.done) return r;
                            const v = r.value;
                            const u = _unwrapCollectionMaybe(v[0], shallow);
                            return { value: [u, u], done: false };
                        },
                    };
                };
            } else if (key === Symbol.iterator) {
                out = function () {
                    return _wrapProxyRefsValueIterator(t[Symbol.iterator](), shallow);
                };
            } else {
                const val = Reflect.get(t, key, t);
                if (typeof val === "function") {
                    out = val.bind(t);
                } else {
                    return val;
                }
            }

            fnCache.set(key, out);
            return out;
        },
    });

    _SET_REFS_PROXY_CACHE.set(set, proxy);
    return proxy;
}

/**
 * proxyCollectionRefs(target, opts?)
 * Convenience: route Map => proxyMapRefs, Set => proxySetRefs, else passthrough.
 */
export function proxyCollectionRefs(target, opts) {
    const raw = toRaw(target);
    if (raw instanceof Map) return proxyMapRefs(target, opts);
    if (raw instanceof Set) return proxySetRefs(target, opts);
    return target;
}

// Convenience constructors (opt-in unwrapping, keeps core semantics untouched)
export function reactiveMapRefs(iterable, opts) {
    return proxyMapRefs(reactive(new Map(iterable)), opts);
}
export function reactiveSetRefs(iterable, opts) {
    return proxySetRefs(reactive(new Set(iterable)), opts);
}







// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: batching & helpers
// ───────────────────────────────────────────────────────────────────────────────
export function batch(fn) {
    BATCH++;
    try {
        return fn();
    } finally {
        BATCH--;
        if (BATCH === 0) {
            qMicro(() => {
                // Schedule nodes touched during the batch
                _BATCH_QUEUE.forEach((n) => {
                    try {
                        scheduleNodeIfNeeded(n);
                    } catch {}
                });
                _BATCH_QUEUE.clear();

                flushLoop();
            });
        }

    }
}

export function onCleanup(fn) {
    if (CURRENT === null || typeof fn !== "function") return;
    const node = CURRENT;
    const prev = node._cleanup;
    node._cleanup = prev
        ? () => {
              try {
                  prev();
              } finally {
                  try {
                      fn();
                  } catch {}
              }
          }
        : fn;
}

export function untrack(fn) {
    const prev = TRACKING;
    TRACKING = false;
    try {
        return fn();
    } finally {
        TRACKING = prev;
    }
}
export function peek(sig) {
    const prev = TRACKING;
    TRACKING = false;
    try {
        return typeof sig === "function" ? sig() : undefined;
    } finally {
        TRACKING = prev;
    }
}

export function startTransition(fn) {
    TRANSITIONS++;
    try {
        return fn();
    } finally {
        TRANSITIONS--;
        // ensure pending low-lane work progresses
        qMicro(flushLoop);
    }
}


export function nextTick(fn) {
    return new Promise((resolve) => {
        const task = () => {
            if (typeof fn === "function") {
                try {
                    fn();
                } catch (e) {
                    handleError(e, { phase: "nextTick" });
                }
            }
            resolve();
        };

        // If nothing is queued, resolve on next microtask (like Vue)
        if (moreWork() === 0 && _flushing !== true) {
            qMicro(task);
            return;
        }

        _nextTickQ.push(task);
        // ensure the scheduler progresses
        qMicro(flushLoop);
    });
}


// ───────────────────────────────────────────────────────────────────────────────
// Back-compat: createScheduler() (light wrapper around internal scheduler)
// ───────────────────────────────────────────────────────────────────────────────
export function createScheduler() {
    return {
        schedule(fn) {
            // Legacy API: always normal priority
            const t = () => {
                try {
                    fn();
                } catch {}
            };
            scheduleTask(t, "normal");
        },
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// Lifecycle helpers (kept as before for function components)
// ───────────────────────────────────────────────────────────────────────────────
export function createLifecycle() {
    const onMountCbs = [];
    const onUnmountCbs = [];
    const onErrorCbs = [];
    return {
        onMount(fn) {
            onMountCbs.push(fn);
        },
        onUnmount(fn) {
            onUnmountCbs.push(fn);
        },
        onError(fn) {
            onErrorCbs.push(fn);
        },
        _runMount() {
            for (let i = 0; i < onMountCbs.length; i++) {
                try {
                    onMountCbs[i]();
                } catch {}
            }
        },
        _runUnmount() {
            for (let i = 0; i < onUnmountCbs.length; i++) {
                try {
                    onUnmountCbs[i]();
                } catch {}
            }
        },
        _runError(err) {
            for (let i = 0; i < onErrorCbs.length; i++) {
                try {
                    onErrorCbs[i](err);
                } catch {}
            }
        },
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// Context API (kept, plus `useContext` alias)
// ───────────────────────────────────────────────────────────────────────────────
export function createContext(defaultValue) {
    return { _default: defaultValue, _stack: [] };
}
export function provide(ctx, value) {
    if (!ctx || !ctx._stack) return;
    ctx._stack.push(value);
}
export function useContext(ctx) {
    if (!ctx || !ctx._stack) return undefined;
    return ctx._stack.length ? ctx._stack[ctx._stack.length - 1] : ctx._default;
}
// Legacy alias
export const use = useContext;

// ───────────────────────────────────────────────────────────────────────────────
// Dev helpers
// ───────────────────────────────────────────────────────────────────────────────
export function markDirty(nodeLike) {
    // Accept a signal getter or computed getter; poke dependents
    try {
        const n = nodeLike && nodeLike.name != null ? nodeLike : null; // name is optional
        // we cannot reach internals directly without exposing; rely on scheduling loop to pick pending work
        qMicro(flushLoop);
    } catch {}
}
export function inspect(nodeLike) {
    // Best-effort anonymous inspection for devtools
    const info = {};
    try {
        if (typeof nodeLike === "function") {
            // Heuristics: signals have .set; computeds don't
            info.type = nodeLike.set ? "signal" : "computed";
        } else if (nodeLike && nodeLike.kind === "effect") {
            info.type = "effect";
        }
    } catch {}
    return info;
}
export function graphSnapshot() {
    // Note: weak containers prevent strong retention; snapshot is structural only.
    return {
        // cheap counters; detailed graphs would require tracked registries
        approx: "Signals/Computeds/Effects are weak-tracked; use plugins for deep inspection.",
    };
}


export function getActiveSignalsSnapshot() {
  const snap = {};
  for (const [key, sig] of _GLOBAL_SIGNAL_REGISTRY.entries()) {
    try { snap[key] = sig(); } catch {}
  }
  return snap;
}


export function restoreSignals(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return;
  for (const [k, v] of Object.entries(snapshot)) {
    const sig = _GLOBAL_SIGNAL_REGISTRY.get(k);
    if (sig && typeof sig.set === "function") sig.set(v);
  }
}


// ───────────────────────────────────────────────────────────────────────────────
// NEW: Vue-like + React-like Compatibility Layer (additive; does not remove anything)
// ───────────────────────────────────────────────────────────────────────────────

// Aliases (Solid-ish familiarity)
export const createSignal = signal;
export const createEffect = effect;
export const createMemo = memo;

// Type guards
export function isSignal(v) {
    return typeof v === "function" && typeof v.set === "function";
}

export function isRef(v) {
    if (!v) return false;
    if (typeof v === "function") return v.__v_isRef === true || v.__rn_isRef === true || v._isComputed === true || isSignal(v);
    if (typeof v === "object") return v.__v_isRef === true || v.__rn_isRef === true || Object.prototype.hasOwnProperty.call(v, "value");
    return false;
}

export function unref(v) {
    if (typeof v === "function") return isRef(v) ? v() : v;
    if (v && typeof v === "object" && isRef(v)) return v.value;
    return v;
}

// Alias (Vue 3 has toValue in newer docs; this is the same idea)
export const toValue = unref;

// Vue-like refs (in this engine, refs are still callable functions to preserve existing ergonomics)
function _decorateCallableRef(read, extra) {
    try {
        Object.defineProperty(read, "__v_isRef", { value: true });
        Object.defineProperty(read, "__rn_isRef", { value: true });
        if (extra && typeof extra === "object") {
            for (const k of Object.keys(extra)) {
                try {
                    Object.defineProperty(read, k, { value: extra[k] });
                } catch {}
            }
        }
        Object.defineProperty(read, "value", {
            get() {
                return read();
            },
            set(v) {
                if (typeof read.set === "function") read.set(v);
            },
        });
    } catch {}
    return read;
}

function _refOpts(opts) {
    // Vue-ish identity semantics for refs by default
    if (opts && typeof opts.equals === "function") return opts;
    return Object.assign({ equals: Object.is }, opts);
}

// Vue-like refs (still callable functions to preserve existing ergonomics)
export function ref(value, opts) {
    const v = value && typeof value === "object" ? reactive(value) : value;

    const r = signal(v, _refOpts(opts));
    const baseSet = r.set;

    // Vue behavior: assigning objects to ref.value should make them reactive (deep)
    r.set = function set(next) {
        const cur = peek(r);
        const n = typeof next === "function" ? next(cur) : next;
        const wrapped = n && typeof n === "object" ? reactive(n) : n;
        baseSet(wrapped);
    };

    return _decorateCallableRef(r);
}

export function shallowRef(value, opts) {
    const r = signal(value, _refOpts(opts));
    return _decorateCallableRef(r, { __rn_isShallowRef: true, __v_isShallow: true });
}


// Vue-compatible: customRef(track, trigger) => { get, set }
export function customRef(factory) {
    if (typeof factory !== "function") return ref(undefined);

    const dep = signal(0);
    const track = () => dep();
    const trigger = () => dep.set((v) => v + 1);

    let _value;
    let get = () => _value;
    let set = (v) => {
        _value = v;
        trigger();
    };

    try {
        const res = factory(track, trigger);
        if (res && typeof res === "object") {
            if (typeof res.get === "function") get = res.get;
            if (typeof res.set === "function") set = res.set;
        }
    } catch (e) {
        handleError(e, { phase: "customRef" });
    }

    function read() {
        track();
        return get();
    }

    read.set = function setNext(next) {
        const cur = untrack(() => get());
        const n = typeof next === "function" ? next(cur) : next;
        try {
            set(n);
        } catch (e) {
            handleError(e, { phase: "customRef:set" });
        }
    };

    // ensure triggerRef(custom) works
    read.trigger = trigger;

    return _decorateCallableRef(read, { __rn_isCustomRef: true });
}

export function triggerRef(r) {
    if (!r) return;
    // callable refs/signals (primary shape in this engine)
    if (typeof r === "function" && typeof r.trigger === "function") return r.trigger();
    // allow object-shaped custom refs that expose trigger()
    if (typeof r === "object" && typeof r.trigger === "function") return r.trigger();
}


// Vue-like toRef / toRefs
export function toRef(obj, key, defaultValue) {
    return computed(
        {
            get() {
                const v = obj ? obj[key] : undefined;
                return v === undefined ? defaultValue : v;
            },
            set(v) {
                if (obj) obj[key] = v;
            },
        },
        null,
        { keepAlive: true }
    );
}

export function toRefs(obj) {
    if (!obj || typeof obj !== "object") return obj;
    const out = Array.isArray(obj) ? new Array(obj.length) : {};
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        out[k] = toRef(obj, k);
    }
    return out;
}

// Deep traversal for watch(..., { deep:true })
function _traverse(v, seen) {
    if (!v || typeof v !== "object") return v;
    if (!seen) seen = new Set();
    if (seen.has(v)) return v;
    seen.add(v);

    if (Array.isArray(v)) {
        for (let i = 0; i < v.length; i++) _traverse(v[i], seen);
        return v;
    }

    // Collections (Map/Set)
    if (v instanceof Map) {
        v.forEach((val, key) => {
            _traverse(key, seen);
            _traverse(val, seen);
        });
        return v;
    }
    if (v instanceof Set) {
        v.forEach((val) => _traverse(val, seen));
        return v;
    }

    const keys = Object.keys(v);
    for (let i = 0; i < keys.length; i++) {
        _traverse(v[keys[i]], seen);
    }
    return v;
}


function _readSource(s) {
    if (typeof s === "function") return s();
    return unref(s);
}

// Vue-like watchEffect
export function watchEffect(fn, opts) {
    opts = opts || {};
    const flush = opts.flush || "pre";
    const priority = flush === "pre" ? "high" : flush === "post" ? "low" : "normal";
    const sync = flush === "sync" || opts.sync === true;

    return effect(
        () => {
            // Vue passes onCleanup; we mirror that (internally uses onCleanup())
            const ret = fn((cb) => onCleanup(cb));
            if (typeof ret === "function") onCleanup(ret);
        },
        null,
        { priority, sync, onError: opts.onError }
    );
}

// Vue-like watch
export function watch(source, cb, opts) {
    opts = opts || {};
    const flush = opts.flush || "pre";
    const priority = flush === "pre" ? "high" : flush === "post" ? "low" : "normal";
    const sync = flush === "sync" || opts.sync === true;

    const deepDefault =
        source && typeof source === "object" && !Array.isArray(source) && !isRef(source) && typeof source !== "function";
    const deep = opts.deep != null ? !!opts.deep : deepDefault;

    const equals = typeof opts.equals === "function" ? opts.equals : Object.is;

    const INIT = Symbol("rn.watch.init");
    let oldValue = INIT;

    let cleanup = null;
    const onInvalidate = (fn) => {
        cleanup = typeof fn === "function" ? fn : null;
    };

    let jobToken = 0;
    let stop = () => {};

    function getValue() {
        if (Array.isArray(source)) {
            const arr = new Array(source.length);
            for (let i = 0; i < source.length; i++) arr[i] = _readSource(source[i]);
            return arr;
        }
        if (typeof source === "function") return source();
        if (isRef(source)) return unref(source);
        return source;
    }

    function runCb(newVal, prevVal) {
        const token = ++jobToken;

        const job = () => {
            if (token !== jobToken) return;

            if (cleanup) {
                try {
                    cleanup();
                } catch {}
                cleanup = null;
            }

            try {
                untrack(() => cb(newVal, prevVal === INIT ? undefined : prevVal, onInvalidate));
            } catch (e) {
                handleError(e, { phase: "watch", onError: opts.onError });
            }

            if (opts.once === true) stop();
        };

        if (flush === "post") nextTick(job);
        else job();
    }

    stop = effect(
        () => {
            const v = getValue();
            if (deep) _traverse(v);

            if (oldValue === INIT) {
                oldValue = v;
                if (opts.immediate === true) runCb(v, INIT);
                return;
            }

            // For arrays, do element-level compare (closer to Vue behavior)
            let changed = false;
            if (Array.isArray(v) && Array.isArray(oldValue)) {
                if (v.length !== oldValue.length) changed = true;
                else {
                    for (let i = 0; i < v.length; i++) {
                        if (!equals(v[i], oldValue[i])) {
                            changed = true;
                            break;
                        }
                    }
                }
            } else {
                changed = deep || !equals(v, oldValue);
            }

            if (!changed) return;

            const prev = oldValue;
            oldValue = v;
            runCb(v, prev);
        },
        null,
        { priority, sync, onError: opts.onError }
    );

    return stop;
}

// Convenience wrappers
export function watchPostEffect(fn, opts) {
    return watchEffect(fn, Object.assign({}, opts, { flush: "post" }));
}
export function watchSyncEffect(fn, opts) {
    return watchEffect(fn, Object.assign({}, opts, { flush: "sync" }));
}

// ───────────────────────────────────────────────────────────────────────────────
// React-like hooks (not React; just familiar shapes)
// ───────────────────────────────────────────────────────────────────────────────

export function useState(initial, opts) {
    const init = typeof initial === "function" ? initial() : initial;
    const s = signal(init, opts);
    const setState = (v) => s.set(v);
    return [s, setState];
}

export function useReducer(reducer, initialArg, init, opts) {
    const initial = typeof init === "function" ? init(initialArg) : initialArg;
    const s = signal(initial, opts);
    const dispatch = (action) => s.set((prev) => reducer(prev, action));
    return [s, dispatch];
}

// React's useRef is NOT reactive; it's a stable box.
export function useRef(initialValue) {
    return { current: initialValue };
}

export function useMemo(factory, deps, opts) {
    return computed(
        () => {
            if (Array.isArray(deps)) {
                for (let i = 0; i < deps.length; i++) _readSource(deps[i]);
            }
            return factory();
        },
        null,
        opts
    );
}

export function useCallback(fn, deps, opts) {
    return useMemo(() => fn, deps, opts);
}

// React-like effect with dependency-array semantics:
// - useEffect(fn) => fine-grained effect (tracks reads), scheduled low priority (post-ish)
// - useEffect(fn, deps) => runs when deps change; callback body does NOT create dependencies.
export function useEffect(fn, deps, opts) {
    if (Array.isArray(deps)) {
        return watch(
            () => deps.map((d) => _readSource(d)),
            (_nv, _ov, onInvalidate) => {
                const ret = untrack(() => fn());
                if (typeof ret === "function") onInvalidate(ret);
            },
            Object.assign({ immediate: true, flush: "post" }, opts)
        );
    }

    // no deps array: treat as fine-grained effect (useful in a non-rerendering system)
    return effect(fn, null, Object.assign({ priority: "low" }, opts));
}

export function useLayoutEffect(fn, deps, opts) {
    if (Array.isArray(deps)) {
        return watch(
            () => deps.map((d) => _readSource(d)),
            (_nv, _ov, onInvalidate) => {
                const ret = untrack(() => fn());
                if (typeof ret === "function") onInvalidate(ret);
            },
            Object.assign({ immediate: true, flush: "sync" }, opts)
        );
    }

    return effect(fn, null, Object.assign({ sync: true, priority: "high" }, opts));
}

// React-ish transition: we expose a pending signal + startTransition wrapper.
export function useTransition() {
    const pending = signal(false);
    const start = (fn) => {
        pending.set(true);
        startTransition(() => {
            try {
                fn();
            } finally {
                // settle when the scheduler becomes idle
                nextTick(() => pending.set(false));
            }
        });
    };
    return [pending, start];
}

export function useTransitionState() {
    const state = signal("idle");
    const start = (fn) => {
        state.set("pending");
        startTransition(() => {
            fn();
            state.set("idle");
        });
    };
    return [state, start];
}




```

7. core.js: resources/assets/js/reactive/libs/core.js

```js
 "use strict";

// resources/assets/js/reactive/libs/core.js
/**
 * RawNode-Reactive Core Library
 * -----------------------------
 * Provides core DOM utilities, function component runtime, and non-blocking rendering.
 */ 

// UPDATED: non‑blocking DOM, root‑level event delegation, plugin hooks, direct+ morph patch
import { createLifecycle, batch } from "./reactivity.js"; // keep original import, add batch
import { deferEffects } from "./effect-shim.js"; // cooperative flush (no deps)
import { compileAll } from "./compile-all.js"; // existing directive compiler (optional) :contentReference[oaicite:21]{index=21}

// UPDATED: tiny env shims (no globals leaked)
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const HAS_DOC = !!(typeof document !== "undefined" && document);
const rAF = typeof G.requestAnimationFrame === "function" ? G.requestAnimationFrame.bind(G) : (fn) => setTimeout(fn, 0);
const rIC = typeof G.requestIdleCallback === "function" ? G.requestIdleCallback.bind(G) : null;

// Tiny h() that accepts children as strings, Nodes, or arrays
export function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
        // events via props.on = { click: fn, input: fn }
        if (props.on && typeof props.on === "object") {
            // UPDATED: route through root-level delegator (fallback to direct)
            for (const type in props.on) {
                const handler = props.on[type];
                if (!HAS_DOC) {
                    el.addEventListener(type, handler);
                    continue;
                }
                const map = getDelegator(props.delegateRoot || document);
                map.on(type, el, handler);
            }
        }

        for (const k in props) {
            if (k === "on") continue;
            if (k === "delegateRoot") continue; // internal
            // UPDATED: class / style maps (ergonomic sugar)
            if (k === "class" && props[k] && typeof props[k] === "object") {
                for (const cn in props[k]) props[k][cn] && el.classList.add(cn);
                continue;
            }
            if (k === "style" && props[k] && typeof props[k] === "object") {
                const st = props[k];
                for (const key in st) el.style.setProperty(key, String(st[key]));
                continue;
            }
            if (k in el) {
                try {
                    el[k] = props[k];
                } catch (_) {
                    el.setAttribute(k, props[k]);
                }
            } else el.setAttribute(k, String(props[k]));
        }
    }
    appendChildren(el, children);
    return el;
}
function appendChildren(el, kids) {
    for (let i = 0; i < kids.length; i++) {
        const c = kids[i];
        if (c == null) continue;
        if (Array.isArray(c)) appendChildren(el, c);
        else if (c.nodeType) el.appendChild(c);
        else el.appendChild(document.createTextNode(String(c)));
    }
}

// UPDATED: DOM plugin bus (local to dom-core; no globals)
const _DOM_PLUGINS = new Set();
function _emit(hook, payload) {
    _DOM_PLUGINS.forEach((p) => {
        try {
            p[hook]?.(payload);
        } catch (_) {}
    });
}
export function useDOM(plugin) {
    if (!plugin || typeof plugin !== "object") return () => {};
    _DOM_PLUGINS.add(plugin);
    return () => _DOM_PLUGINS.delete(plugin);
}

// UPDATED: root-level event delegator
const _delegators = new WeakMap(); // root -> delegator
function getDelegator(root) {
    if (!_delegators.has(root)) _delegators.set(root, createDelegator(root));
    return _delegators.get(root);
}
function createDelegator(root) {
    const handlers = new WeakMap(); // el -> Map<type, fn>
    const active = new Map(); // type -> listener
    const passive = new Set(["wheel", "touchstart", "touchmove", "touchend", "pointerdown", "pointermove", "pointerup"]);
    function ensure(type) {
        if (active.has(type)) return;
        const domType = type === "focus" ? "focusin" : type === "blur" ? "focusout" : type;
        const listener = (e) => {
            let t = e.target;
            while (t && t !== root) {
                const map = handlers.get(t);
                const fn = map && map.get(type);
                if (fn) {
                    try {
                        fn.call(t, e);
                    } catch (err) {
                        _emit("onError", err);
                    }
                    break;
                }
                t = t.parentNode;
            }
        };
        root.addEventListener(domType, listener, passive.has(type) ? { passive: true } : undefined);
        active.set(type, listener);
    }
    return {
        on(type, el, fn) {
            ensure(type);
            let map = handlers.get(el);
            if (!map) {
                map = new Map();
                handlers.set(el, map);
            }
            map.set(type, fn);
            return () => {
                const m = handlers.get(el);
                if (m) m.delete(type);
            };
        },
    };
}

// UPDATED: small helpers to cooperate with Live observer & morph engines
function pauseMO() {
    try {
        G.pauseLiveComponentsObserver?.();
    } catch (_) {}
} // :contentReference[oaicite:22]{index=22}
function resumeMO() {
    try {
        G.resumeLiveComponentsObserver?.();
    } catch (_) {}
} // :contentReference[oaicite:23]{index=23}
function maybeMorph(from, to) {
    const morph = G.rawnodelivedom || G.rawnodelivedomLIS; // prefer full engine, else LIS variant
    if (!morph) return false;
    pauseMO();
    try {
        morph(from, to, { diffClass: true, preserveActiveValue: true });
    } finally {
        // safe attrs/inputs handling
        resumeMO();
    }
    return true;
}

// UPDATED: Function component runtime (non‑blocking, pluggable, auto‑compile)
export function mount(Component, root, props, opts = {}) {
     // ─────────────────────────────────────────────────────────────
    // ADD THIS: allow a selector string for quick demos
    // ─────────────────────────────────────────────────────────────
    if (typeof root === "string" && typeof document !== "undefined") {
        const el = document.querySelector(root);
        if (!el) throw new Error(`[mount] target selector not found: ${root}`);
        root = el;
    }
    if (!root || !(root instanceof Element)) {
        throw new Error("[mount] invalid mount target");
    }
    // ─────────────────────────────────────────────────────────────
    const life = createLifecycle();
    let node = null;
    let unbind = () => {};
    let disposed = false;
    const cfg = {
        autoCompile: opts.autoCompile !== false,
        ctx: opts.ctx || {},
        router: opts.router || null,
        delegate: opts.delegate !== false,
        delegateRoot: opts.delegateRoot || (HAS_DOC ? document : null),
        schedule: Object.assign({ scanMs: 6, mountMs: 8, maxPerSlice: 16 }, opts.schedule || {}),
    };

    function safeRender(p) {
        try {
            _emit("onBeforeMount", { Component, root, props: p });
            const out = Component({ ...p, onMount: life.onMount, onUnmount: life.onUnmount });
            node = out && out.nodeType ? out : document.createTextNode("");
            root.appendChild(node);
            if (cfg.autoCompile) unbind = compileAll(node, cfg.ctx, cfg.router);
            life._runMount();
            _emit("onAfterMount", { node, root, props: p });
        } catch (e) {
            _emit("onError", e);
            life._runError(e);
        }
    }
    safeRender(props || {});

    function patch(next) {
        const from = node;
        const to = next && next.nodeType ? next : document.createTextNode(String(next ?? ""));
        if (from === to) return;
        _emit("onBeforePatch", { from, to });
        let replaced = false;
        try {
            // prefer morph engine if present; else direct replace
            if (!maybeMorph(from, to)) {
                const p = from.parentNode;
                if (p) p.replaceChild(to, from);
            }
            replaced = true;
            node = to;
        } finally {
            /* nothing */
        }
        if (replaced && cfg.autoCompile) {
            try {
                unbind();
            } catch (_) {}
            unbind = compileAll(node, cfg.ctx, cfg.router);
        }
        _emit("onAfterPatch", { node });
    }

    function update(nextProps = props) {
        // Re-render → patch, coalesced with core scheduler
        deferEffects(() => {
            const out = Component({ ...nextProps, onMount: life.onMount, onUnmount: life.onUnmount });
            patch(out);
        });
    }

    return {
        node() {
            return node;
        },
        update,
        unmount() {
            if (disposed) return;
            disposed = true;
            _emit("onBeforeDispose", {
                node,
                root,
                forceRemove: () => {
                    try {
                        if (node && node.parentNode) node.parentNode.removeChild(node);
                    } catch (_) {}
                },
            });
            try {
                unbind();
            } catch (_) {}
            try {
                life._runUnmount();
            } catch (_) {}
            try {
                if (node && node.parentNode) node.parentNode.removeChild(node);
            } catch (_) {}
        },
    };
}

// UPDATED: Non-blocking list mount helper
export async function mountChunked(itemsParent, items, renderItem, opts = {}) {
    const sliceMs = typeof opts.sliceMs === "number" ? opts.sliceMs : 8;
    const maxPer = typeof opts.maxPerSlice === "number" ? opts.maxPerSlice : 16;
    const signal = opts.signal;
    pauseMO();
    try {
        let i = 0;
        while (i < items.length) {
            const start = G.performance && performance.now ? performance.now() : Date.now();
            let done = 0;
            for (; i < items.length && done < maxPer; i++, done++) {
                if (signal && signal.aborted) throw new Error("aborted");
                const n = renderItem(items[i], i);
                if (n) itemsParent.appendChild(n);
                // small cooperative yield if over budget within inner loop
                if ((G.performance && performance.now ? performance.now() : Date.now()) - start >= sliceMs) break;
            }
            if (i < items.length) {
                await new Promise((res) => {
                    if (rIC) rIC(() => res(), { timeout: sliceMs });
                    else rAF(() => res());
                });
            }
        }
    } finally {
        resumeMO();
    }
}

export function mountChunkedSync(itemsParent, items, renderItem) {
    pauseMO();
    try {
        for (let i = 0; i < items.length; i++) {
            const n = renderItem(items[i], i);
            if (n) itemsParent.appendChild(n);
        }
    } finally {
        resumeMO();
    }
}

export function mountChunkedSyncReverse(itemsParent, items, renderItem) {
    pauseMO();
    try {
        for (let i = items.length - 1; i >= 0; i--) {
            const n = renderItem(items[i], i);
            if (n) itemsParent.appendChild(n);
        }
    } finally {
        resumeMO();
    }
}

```

8. profile.js: resources/assets/js/reactive/libs/profile.js

```js
 "use strict";
// resources/assets/js/reactive/libs/profile.js
// Tiny profiling utility with console summary and optional overlay UI.
// Usage:
//   import { Profiler } from './profile.js';
//   const prof = new Profiler({ overlay: true, log: true });
//   prof.time('build', () => { ... });
//   const fn = prof.wrap('toggle', () => show.set(!show()));


// UPDATED: stack-wide, non-blocking Profiler (ESM). Keeps legacy class.


/* ===================== NEW PUBLIC API (zero deps) ===================== */
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const HAS_PO = typeof G.PerformanceObserver === "function";
const MONO = G.performance && typeof G.performance.now === "function" ? () => G.performance.now() : () => Date.now();
let PROF_ENABLED = false;
const budgets = { sliceMs: 7, longTaskMs: 50, rafSkipsWarn: 2 }; // UPDATED
const listeners = new Set();
const plugins = new Set();

// ring buffers + pools (small, fixed)
const RECENT_MAX = 256,
    POOL_MAX = 4096;
const recent = new Array(RECENT_MAX);
let rHead = 0,
    rSize = 0;
const pool = [];
for (let i = 0; i < POOL_MAX; i++) pool.push({ i, name: "", t0: 0, lane: "normal" });
const free = Array.from({ length: POOL_MAX }, (_, i) => i); // stack of indices
const aggr = Object.create(null); // name -> {n,tot,min,max}
const hist = Object.create(null); // name -> Uint32Array buckets (10)
const sched = { slices: 0, rafSkips: 0, longTasks: 0 };
let overlay = null,
    overlayOn = false,
    rafId = 0,
    flushTimer = 0,
    po = null;

function bucket(dt) {
    // <1, <2, <4, <8, <16, <33, <50, <100, <200, >=200
    if (dt < 1) return 0;
    if (dt < 2) return 1;
    if (dt < 4) return 2;
    if (dt < 8) return 3;
    if (dt < 16) return 4;
    if (dt < 33) return 5;
    if (dt < 50) return 6;
    if (dt < 100) return 7;
    if (dt < 200) return 8;
    return 9;
}
function agg(name, dt) {
    let a = aggr[name];
    if (!a) a = aggr[name] = { n: 0, tot: 0, min: Infinity, max: -Infinity };
    a.n++;
    a.tot += dt;
    if (dt < a.min) a.min = dt;
    if (dt > a.max) a.max = dt;
    let h = hist[name];
    if (!h) h = hist[name] = new Uint32Array(10);
    h[bucket(dt)]++;
}
function pushRecent(row) {
    recent[(rHead + rSize) % RECENT_MAX] = row;
    if (rSize < RECENT_MAX) rSize++;
    else rHead = (rHead + 1) % RECENT_MAX;
}
function flushSample() {
    if (!PROF_ENABLED || listeners.size === 0) return;
    // budgeted flush (slice)
    const endAt = MONO() + budgets.sliceMs;
    sched.slices++;
    // nothing expensive; just copy keys shallowly
    const counters = {};
    for (const k in aggr) {
        counters[k] = { ...aggr[k] };
        if (MONO() >= endAt) break;
    }
    const sample = { counters, hist, sched: { ...sched }, recent: recentSlice() };
    listeners.forEach((cb) => {
        try {
            cb(sample);
        } catch {}
    });
}
function recentSlice() {
    const out = [];
    for (let i = 0; i < rSize; i++) {
        const idx = (rHead + i) % RECENT_MAX;
        out.push(recent[idx]);
    }
    return out;
}

export function startProfiling(opts = {}) {
    PROF_ENABLED = true;
    if (opts && opts.overlay === true) enableOverlay(true);
    const iv = Math.max(120, opts.sampleIntervalMs | 0 || 250);
    stopProfiling(); // clear old timers if any
    flushTimer = setInterval(() => queueMicrotask(flushSample), iv);
    if (HAS_PO) {
        try {
            po = new G.PerformanceObserver((list) => {
                list.getEntries().forEach((e) => {
                    if (e.entryType === "longtask") sched.longTasks++;
                });
            });
            po.observe({ entryTypes: ["longtask"] });
        } catch {}
    }
}
export function stopProfiling() {
    PROF_ENABLED = false;
    try {
        if (flushTimer) clearInterval(flushTimer);
    } catch {}
    flushTimer = 0;
    try {
        if (po) po.disconnect();
    } catch {}
    po = null;
    if (overlayOn) enableOverlay(false);
}
export function now() {
    return MONO();
}
export function setBudgets(b) {
    if (!b) return;
    if (typeof b.sliceMs === "number") budgets.sliceMs = b.sliceMs | 0;
    if (typeof b.longTaskMs === "number") budgets.longTaskMs = b.longTaskMs | 0;
    if (typeof b.rafSkipsWarn === "number") budgets.rafSkipsWarn = b.rafSkipsWarn | 0;
}
export function onSample(cb) {
    if (typeof cb !== "function") return () => {};
    listeners.add(cb);
    return () => listeners.delete(cb);
}
export function useProfilerPlugin(p) {
    if (!p || typeof p !== "object") return () => {};
    plugins.add(p);
    return () => plugins.delete(p);
}

export function mark(tag, data) {
    if (!PROF_ENABLED) return;
    const row = { tag: String(tag), t: MONO(), data };
    plugins.forEach((pl) => {
        try {
            pl.onMark && pl.onMark(row);
        } catch {}
    });
}
export function span(name, opts) {
    if (!PROF_ENABLED) return NOOP_SPAN;
    const idx = free.length ? free.pop() : -1;
    const rec = idx >= 0 ? pool[idx] : { i: -1, name: "", t0: 0, lane: "normal" };
    rec.name = String(name);
    rec.t0 = MONO();
    rec.lane = (opts && opts.lane) || "normal";
    return handleFor(rec);
}
export function withSpan(name, fn) {
    const h = span(name);
    try {
        const r = fn();
        return r && typeof r.then === "function" ? r.finally(() => h.end()) : (h.end(), r);
    } catch (e) {
        h.end(e);
        throw e;
    }
}

const NOOP_SPAN = { end() {} };
function handleFor(rec) {
    // Reuse a single handle per record; end() returns record to pool.
    return {
        end(err) {
            if (!PROF_ENABLED) return;
            const t1 = MONO();
            const dt = t1 - rec.t0;
            agg(rec.name, dt);
            pushRecent({ name: rec.name, dt, t0: rec.t0, t1, lane: rec.lane, err: err ? String(err) : null });
            plugins.forEach((pl) => {
                try {
                    pl.onSpan && pl.onSpan({ name: rec.name, dt, t0: rec.t0, t1, lane: rec.lane, err: err ? String(err) : null });
                } catch {}
            });
            if (rec.i >= 0) free.push(rec.i);
        },
    };
}
export function getSnapshot() {
    // lightweight view (shares hist references)
    const counters = {};
    for (const k in aggr) counters[k] = { ...aggr[k] };
    return { counters, hist, sched: { ...sched }, recent: recentSlice() };
}
export function enableOverlay(on) {
    if (!G.document) return;
    overlayOn = !!on;
    if (overlayOn && !overlay) {
        overlay = document.createElement("div");
        overlay.id = "rnr-prof";
        overlay.style.cssText =
            "position:fixed;right:12px;bottom:12px;z-index:2147483647;max-width:360px;max-height:52vh;overflow:auto;font:12px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:rgba(20,20,20,.85);color:#fff;border:1px solid rgba(255,255,255,.15);border-radius:.5rem;padding:.5rem .6rem;box-shadow:0 2px 10px rgba(0,0,0,.35)";
        overlay.innerHTML =
            '<div style="opacity:.85;margin-bottom:.35rem"><strong>Profiler</strong> <span style="opacity:.7">(Alt+P toggle)</span><span id="rnr-warn" style="float:right;color:#ffcf5c"></span></div><div id="rnr-agg"></div><hr style="border:none;border-top:1px solid rgba(255,255,255,.15);margin:.5rem 0;" /><div id="rnr-recent"></div>';
        document.body.appendChild(overlay);
        window.addEventListener("keydown", (e) => {
            if (e.altKey && (e.key === "p" || e.key === "P")) enableOverlay(overlay.style.display === "none");
        });
    }
    if (overlay) overlay.style.display = overlayOn ? "block" : "none";
    if (overlayOn && !rafId) rafId = (G.requestAnimationFrame || setTimeout)(renderOverlay);
}
function renderOverlay() {
    if (!overlayOn || !overlay) {
        rafId = 0;
        return;
    }
    const aggEl = overlay.querySelector("#rnr-agg");
    const recEl = overlay.querySelector("#rnr-recent");
    const warnEl = overlay.querySelector("#rnr-warn");
    const s = getSnapshot();
    const rows = Object.keys(s.counters)
        .map((k) => {
            const a = s.counters[k];
            return { k, n: a.n, avg: a.tot / Math.max(1, a.n), tot: a.tot, min: a.min, max: a.max };
        })
        .sort((a, b) => b.tot - a.tot)
        .slice(0, 6);
    aggEl.innerHTML =
        '<table style="width:100%;border-collapse:collapse"><tr style="opacity:.8"><td>span</td><td style="text-align:right">n</td><td style="text-align:right">avg</td><td style="text-align:right">tot</td></tr>' +
        rows.map((r) => `<tr><td>${esc(r.k)}</td><td style="text-align:right">${r.n}</td><td style="text-align:right">${r.avg.toFixed(2)}ms</td><td style="text-align:right">${r.tot.toFixed(1)}ms</td></tr>`).join("") +
        "</table>";
    const rec = s.recent.slice(-10).reverse();
    recEl.innerHTML = rec.map((r) => `<div><span style="opacity:.85">${esc(r.name)}</span> · <strong>${r.dt.toFixed(2)}ms</strong></div>`).join("");
    // SLO hints
    warnEl.textContent = s.sched.longTasks > 0 ? "long tasks!" : "";
    rafId = (G.requestAnimationFrame || setTimeout)(renderOverlay);
}
// function esc(s) {
//     return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// }

/* ============= LEGACY CLASS (facade to keep back-compat) ============= */
export class Profiler {
    // UPDATED
    constructor(opts = {}) {
        this._on = !!opts.overlay;
        if (this._on) enableOverlay(true);
        startProfiling({ overlay: !!opts.overlay });
    }
    now() {
        return now();
    }
    start(label, meta) {
        const h = span(label, { data: meta });
        const id = Math.random();
        this._map || (this._map = new Map());
        this._map.set(id, h);
        return id;
    }
    end(id, extra) {
        if (!this._map) return;
        const h = this._map.get(id);
        this._map.delete(id);
        if (h && h.end) h.end();
    }
    mark(label, meta) {
        mark(label, meta);
    }
    time(label, fn) {
        return withSpan(label, fn);
    }
    timeAsync(label, fn) {
        return withSpan(label, fn);
    }
    wrap(label, fn) {
        const self = this;
        return function () {
            return withSpan(label, () => fn.apply(this, arguments));
        };
    }
    summary() {
        return getSnapshot();
    }
    toggleOverlay() {
        enableOverlay(!(this._on = !this._on));
    }
    clear() {
        /* noop: aggregates kept */
    }
}

function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

```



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

1. resources/assets/js/reactive/router/matcher.js
2. resources/assets/js/reactive/router/history.js
3. resources/assets/js/reactive/router/guards.js
4. resources/assets/js/reactive/router/prefetch.js
5. resources/assets/js/reactive/router/signals.js
6. resources/assets/js/reactive/libs/core.js
7. resources/assets/js/reactive/libs/reactivity.js
8. resources/assets/js/reactive/libs/profile.js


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

