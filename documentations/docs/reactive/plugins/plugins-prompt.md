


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
  `resources/assets/js/reactive/component/plugins.js`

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

**Module name:** `Rawnode Reactive Plugins`
**Module path:** `resources/assets/js/reactive/component/plugins.js`
**Source code:** (provided below)

```js
/* eslint-env browser, node */
// resources/assets/js/reactive/component/plugins.js
// UPDATED: Full component plugin runtime with scheduler, capabilities, error isolation,
//          scoped usage, directive/binder bridges, SSR/hydration taps, and diagnostics.

"use strict";

// ───────────────────────────────────────────────────────────────────────────────
// Imports (kept minimal; zero deps; build‑free). We align with existing modules.
// These imports are used to build capability‑scoped ctx objects for plugins.
// ───────────────────────────────────────────────────────────────────────────────
// Reactive primitives (stable surface)
import { signal, computed, effect, memo, batch, onCleanup } from "../libs/reactivity.js"; // UPDATED
// DOM directives registry + scanner + policy
import {
  registerDirective,
  unregisterDirective,
  hasDirective,
  applyDirectivesTree,
  getDirectiveSchedulerPolicy,
} from "../libs/directives.js"; // UPDATED  :contentReference[oaicite:0]{index=0}  :contentReference[oaicite:1]{index=1}  :contentReference[oaicite:2]{index=2}
import { registerBinder } from "../libs/directives-on-bind.js"; // UPDATED  (matcher bridge)  :contentReference[oaicite:3]{index=3}
import { compileAll } from "../libs/compile-all.js"; // UPDATED  (re-scan helper)       :contentReference[oaicite:4]{index=4}
import { navigate as _nav, preload as _preload, createRouter as _createRouter } from "../router/router.js"; // light handles  :contentReference[oaicite:5]{index=5}

/**
 * @typedef {'microtask'|'raf'|'idle'} ScheduleMode
 * @typedef {'high'|'normal'|'low'} Priority
 * @typedef {() => void} Disposer
 *
 * @typedef {Object} ComponentPlugin
 * @property {string} name
 * @property {(ctx:PluginCtx) => void|Disposer=} setup         // once per app
 * @property {(inst:any, ctx:PluginCtx) => void|Disposer=} onCreate
 * @property {(inst:any, ctx:PluginCtx) => void|Disposer=} onMount
 * @property {(inst:any, ctx:PluginCtx) => void=} beforeUpdate
 * @property {(inst:any, ctx:PluginCtx) => void=} afterUpdate
 * @property {(inst:any, ctx:PluginCtx, error:any) => void=} onError
 * @property {(inst:any, ctx:PluginCtx) => void|Disposer=} onUnmount
 * @property {(meta:{name:string,hook:string,inst?:any,at:number}) => void=} onHookScheduled     // optional devtools tap
 * @property {(meta:{name:string,hook:string,inst?:any,at:number}) => void=} onHookStart         // optional devtools tap
 * @property {(meta:{name:string,hook:string,inst?:any,dt:number}) => void=} onHookEnd           // optional devtools tap
 * @property {number=} priority  // higher runs first
 * @property {string[]|undefined} capabilities // e.g. ['dom','router','ws','ssr']
 */

/**
 * @typedef {Object} PluginCtx
 * @property {any|null} app
 * @property {(fn:Function, opts?:{ lane?:ScheduleMode, priority?:Priority, tag?:string }) => void} schedule
 * @property {{ signal:typeof signal, computed:typeof computed, effect:typeof effect, memo:typeof memo, batch:typeof batch, onCleanup:typeof onCleanup }} signals
 * @property {undefined|{ registerDirective(name:string,factory:Function):Disposer, registerBinder(matcher:Function,binder:Function):Disposer, rebind(root:Element, ctx?:object):void, hasDirective(name:string):boolean }} dom
 * @property {undefined|{ navigate:(href:string,opts?:any)=>void, preload:(href:string)=>void, createRouter: typeof _createRouter }} router
 * @property {undefined|object} store
 * @property {undefined|object} cache
 * @property {undefined|object} ws
 * @property {undefined|object} ssr
 * @property {(msg?:any,...rest:any[])=>void} log
 * @property {(err:any,meta?:any)=>void} error
 */

// ───────────────────────────────────────────────────────────────────────────────
// Small env & timing helpers
// ───────────────────────────────────────────────────────────────────────────────
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const HAS_PERF = !!(typeof performance !== "undefined" && performance && typeof performance.now === "function");
const now = () => (HAS_PERF ? performance.now() : Date.now());
const qMicro =
  typeof queueMicrotask === "function"
    ? queueMicrotask
    : (fn) =>
        Promise.resolve()
          .then(fn)
          .catch(() => {});
const rAF = typeof G.requestAnimationFrame === "function" ? G.requestAnimationFrame.bind(G) : (fn) => setTimeout(fn, 0);
const rIC = typeof G.requestIdleCallback === "function" ? G.requestIdleCallback.bind(G) : null;

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Cooperative scheduler (lanes + time slicing; aligns with DOM policy)
// ───────────────────────────────────────────────────────────────────────────────
const Q = { high: [], normal: [], low: [] };
let scheduled = false;
/** @type {{ mode:ScheduleMode, sliceMs:number }} */
let SCHED = (() => {
  const pol = getDirectiveSchedulerPolicy && getDirectiveSchedulerPolicy(); // mirror DOM defaults  :contentReference[oaicite:6]{index=6}
  return { mode: (pol && pol.mode) || "microtask", sliceMs: (pol && (pol.budgetMs | 0)) || 7 };
})();

/** Schedule drain once in chosen lane */
function _tick(fn) {
  if (SCHED.mode === "raf") return rAF(() => fn());
  if (SCHED.mode === "idle" && rIC) return rIC(() => fn(), { timeout: Math.max(4, SCHED.sliceMs | 0) });
  qMicro(fn); // microtask
}

/** Drain within budget from high→normal→low */
function _drain(deadline) {
  scheduled = false;
  const endAt =
    deadline && typeof deadline.timeRemaining === "function"
      ? now() + Math.max(1, deadline.timeRemaining())
      : now() + (SCHED.sliceMs | 0);

  const laneOrder = ["high", "normal", "low"];
  outer: while (now() < endAt) {
    for (let l = 0; l < laneOrder.length; l++) {
      const lane = /** @type {'high'|'normal'|'low'} */ (laneOrder[l]);
      const q = Q[lane];
      if (q.length === 0) continue;
      const task = q.shift();
      try {
        task && task.fn();
      } catch (e) {
        _recordError(e, { hook: "schedule", plugin: task && task.plugin, tag: task && task.tag });
      }
      if (now() >= endAt) break outer;
    }
    // queues may be empty; done
    if (Q.high.length + Q.normal.length + Q.low.length === 0) break;
  }
  if (Q.high.length + Q.normal.length + Q.low.length > 0) _scheduleDrain();
}
function _scheduleDrain() {
  if (scheduled) return;
  scheduled = true;
  if (SCHED.mode === "raf") rAF(_drain);
  else if (SCHED.mode === "idle" && rIC) rIC(_drain, { timeout: Math.max(4, SCHED.sliceMs | 0) });
  else qMicro(_drain);
}

/**
 * Public: configure scheduler
 * @param {{ mode?:ScheduleMode, sliceMs?:number }} opts
 */
export function configurePluginScheduler(opts = {}) {
  if (opts.mode === "microtask" || opts.mode === "raf" || opts.mode === "idle") SCHED.mode = opts.mode;
  if (typeof opts.sliceMs === "number" && opts.sliceMs > 0) SCHED.sliceMs = opts.sliceMs | 0;
}

/** schedule helper exposed via ctx.schedule(...) */
function schedule(fn, opts) {
  const lane =
    opts && opts.lane
      ? opts.lane
      : SCHED.mode; // map schedule lane to current mode for yielding cadence
  const pr = (opts && opts.priority) || "normal";
  const bucket = pr === "high" ? Q.high : pr === "low" ? Q.low : Q.normal;
  bucket.push({ fn, plugin: (opts && opts.tag) || null, tag: (opts && opts.tag) || null });
  _scheduleDrain();
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Plugin registry, scopes, diagnostics
// ───────────────────────────────────────────────────────────────────────────────
/** @type {Map<string, { name:string, plugin:ComponentPlugin, enabled:boolean, priority:number, caps:string[]|null, setupRan:boolean, setupDisposer:Disposer|null }>} */
const REG = new Map();
/** global scope at index 0; each scope is an ordered *list* of PluginMeta (extra to global) */
const SCOPES = [/** @type {Array<ReturnType<typeof _meta>>} */ ([])];

/** per-instance disposer buckets: WeakMap<instance, Map<pluginName, Disposer[]>> */
const INSTANCE_CLEANUPS = new WeakMap();

/** diagnostics (bounded) */
const DIAG = {
  errors: [],
  ring: 128,
  perf: new Map(), // name -> { calls:{[hook]:count}, time:{[hook]:totalMs}, max:{[hook]:max} }
};
function _recordError(err, meta) {
  const e = {
    ts: Date.now(),
    name: (meta && meta.plugin) || "unknown",
    hook: (meta && meta.hook) || "unknown",
    message: (err && err.message) || String(err),
    stack: err && (err.stack || null),
    meta: meta || null,
  };
  DIAG.errors.push(e);
  if (DIAG.errors.length > DIAG.ring) DIAG.errors.shift();
}
function _recordPerf(name, hook, dt) {
  let rec = DIAG.perf.get(name);
  if (!rec) {
    rec = { calls: Object.create(null), time: Object.create(null), max: Object.create(null) };
    DIAG.perf.set(name, rec);
  }
  rec.calls[hook] = (rec.calls[hook] | 0) + 1;
  rec.time[hook] = (rec.time[hook] | 0) + dt;
  rec.max[hook] = Math.max(rec.max[hook] | 0, dt);
}
function _meta(p) {
  return {
    name: String(p.name || `anon:${Math.random().toString(36).slice(2)}`),
    plugin: p,
    enabled: true,
    priority: typeof p.priority === "number" ? p.priority | 0 : 0,
    caps: Array.isArray(p.capabilities) ? p.capabilities.slice() : null,
    setupRan: false,
    setupDisposer: null,
  };
}
function _sortedEnabled(list) {
  const arr = list.filter((m) => m && m.enabled);
  arr.sort((a, b) => (b.priority | 0) - (a.priority | 0) || a.name.localeCompare(b.name));
  return arr;
}
function _allActiveInCurrentScope() {
  // union(global enabled from REG) + current scope extras
  const base = [];
  REG.forEach((m) => {
    if (m.enabled) base.push(m);
  });
  const scopeExtras = SCOPES[SCOPES.length - 1] || [];
  for (let i = 0; i < scopeExtras.length; i++) {
    const m = scopeExtras[i];
    if (m && m.enabled && !REG.has(m.name)) {
      // scoped ephemeral (not registered globally) – allow it
      base.push(m);
    } else if (m && m.enabled) {
      // ensure it's present once
      if (!base.some((x) => x.name === m.name)) base.push(REG.get(m.name));
    }
  }
  return _sortedEnabled(base);
}

/** Build minimal capability‑scoped ctx per plugin */
function _ctxFor(meta) {
  /** base logger/error sinks */
  const log = (...a) => {
    try {
      (G.console && console.log) ? console.log("[plugins]", ...a) : void 0;
    } catch {}
  };
  const error = (err, meta2) => _recordError(err, Object.assign({ plugin: meta.name }, meta2 || {}));

  /** signals are always safe to expose */
  const signalsApi = { signal, computed, effect, memo, batch, onCleanup };

  /** DOM capability (optional) – directive & binder registries + re-scan */
  const domApi =
    meta.caps && meta.caps.indexOf("dom") > -1
      ? {
          registerDirective(name, factory) {
            const un = registerDirective(name, factory); // returns disposer in DOM layer  :contentReference[oaicite:7]{index=7}
            return () => {
              try {
                un && un();
              } catch {}
              try {
                unregisterDirective(name);
              } catch {}
            };
          },
          registerBinder(matcher, binder) {
            if (typeof registerBinder !== "function") return () => {};
            // directives-on-bind API returns disposer (by convention)
            return registerBinder(matcher, binder); // UPDATED  :contentReference[oaicite:8]{index=8}
          },
          rebind(root, ctx = {}) {
            try {
              compileAll(root, ctx); // advanced then base compilers                     :contentReference[oaicite:9]{index=9}
              applyDirectivesTree(root, ctx);
            } catch (e) {
              error(e, { hook: "dom.rebind" });
            }
          },
          hasDirective,
        }
      : undefined;

  /** Router capability (optional) – tiny bridges (navigate/preload/createRouter) */
  const routerApi =
    meta.caps && meta.caps.indexOf("router") > -1
      ? {
          navigate: (href, opts) => {
            try {
              _nav(href, opts);
            } catch {}
          },
          preload: (href) => {
            try {
              _preload(href);
            } catch {}
          },
          createRouter: _createRouter,
        }
      : undefined;

  // Store/cache/ws/ssr left minimal by design (no heavy coupling; plugins may import their own).
  const storeApi = meta.caps && meta.caps.indexOf("store") > -1 ? {} : undefined;
  const cacheApi = meta.caps && meta.caps.indexOf("cache") > -1 ? {} : undefined;
  const wsApi = meta.caps && meta.caps.indexOf("ws") > -1 ? {} : undefined;
  const ssrApi = meta.caps && meta.caps.indexOf("ssr") > -1 ? {} : undefined;

  return Object.freeze({
    app: null, // an app ref can be installed by host via withPlugins(..., fn) in future
    schedule,
    signals: signalsApi,
    dom: domApi,
    router: routerApi,
    store: storeApi,
    cache: cacheApi,
    ws: wsApi,
    ssr: ssrApi,
    log,
    error,
  });
}

function _ensureSetup(meta) {
  if (meta.setupRan) return;
  meta.setupRan = true;
  if (typeof meta.plugin.setup === "function") {
    try {
      const d = meta.plugin.setup(_ctxFor(meta));
      meta.setupDisposer = typeof d === "function" ? d : null;
    } catch (e) {
      _recordError(e, { plugin: meta.name, hook: "setup" });
    }
  }
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Public registration/enable/disable
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Register or overwrite a plugin (idempotent). Enabled by default.
 * @param {ComponentPlugin} plugin
 */
export function register(plugin) {
  if (!plugin || typeof plugin !== "object") throw new Error("[plugins] register(plugin) requires an object");
  const name = String(plugin.name || "");
  if (!name) throw new Error("[plugins] plugin.name is required");
  const was = REG.get(name);
  if (was) {
    // overwrite definition but do not remove existing behavior; keep enabled flag
    was.plugin = plugin; // UPDATED
    was.priority = typeof plugin.priority === "number" ? plugin.priority | 0 : was.priority | 0; // UPDATED
    was.caps = Array.isArray(plugin.capabilities) ? plugin.capabilities.slice() : was.caps; // UPDATED
    return;
  }
  const m = _meta(plugin);
  REG.set(m.name, m);
  _ensureSetup(m);
}

/** Unregister by name; runs setup disposer if present. */
export function unregister(name) {
  const m = REG.get(String(name));
  if (!m) return;
  try {
    m.setupDisposer && m.setupDisposer();
  } catch {}
  REG.delete(String(name));
}

/** Enable a registered plugin (idempotent). */
export function enable(name) {
  const m = REG.get(String(name));
  if (!m) return;
  m.enabled = true;
  _ensureSetup(m);
}

/** Disable a registered plugin (idempotent). */
export function disable(name) {
  const m = REG.get(String(name));
  if (!m) return;
  m.enabled = false;
}

/**
 * use(pluginOrArray)
 * - Adds plugin(s) to the **current scope** (global by default).
 * - If the plugin is not yet registered, it is registered (enabled).
 * - Returns a disposer that removes them from the current scope.
 * @param {ComponentPlugin|ComponentPlugin[]} p
 * @returns {Disposer}
 */
export function use(p) {
  const list = Array.isArray(p) ? p : [p];
  const scope = SCOPES[SCOPES.length - 1];
  const added = [];
  for (let i = 0; i < list.length; i++) {
    const plug = list[i];
    if (!plug || typeof plug !== "object") continue;
    if (plug.name && !REG.has(plug.name)) register(plug);
    const meta = plug.name && REG.has(plug.name) ? REG.get(plug.name) : _meta(plug); // allow ephemeral
    _ensureSetup(meta);
    scope.push(meta);
    added.push(meta);
  }
  return () => {
    const s = SCOPES[SCOPES.length - 1];
    if (!s) return;
    for (let i = 0; i < added.length; i++) {
      const idx = s.indexOf(added[i]);
      if (idx > -1) s.splice(idx, 1);
    }
  };
}

/**
 * withPlugins(plugins, renderFn)
 * - Temporarily pushes a new scope (adds to global set) for subtree work.
 * - Always pops the scope.
 * @param {ComponentPlugin|ComponentPlugin[]} plugins
 * @param {() => any} renderFn
 */
export function withPlugins(plugins, renderFn) {
  const scope = [];
  SCOPES.push(scope);
  let un = null;
  try {
    un = use(plugins);
    return typeof renderFn === "function" ? renderFn() : undefined;
  } finally {
    try {
      un && un();
    } catch {}
    SCOPES.pop();
  }
}

/** Readonly view of installed plugins */
export function getInstalledPlugins() {
  const arr = [];
  REG.forEach((m) => {
    arr.push({ name: m.name, enabled: m.enabled, priority: m.priority, capabilities: m.caps ? m.caps.slice() : [] });
  });
  return Object.freeze(arr);
}

/** Diagnostics (bounded errors + basic perf counters) */
export function getPluginDiagnostics() {
  const plugins = [];
  REG.forEach((m) => {
    const p = DIAG.perf.get(m.name);
    plugins.push({
      name: m.name,
      enabled: m.enabled,
      priority: m.priority,
      calls: (p && p.calls) || {},
      timeMs: (p && p.time) || {},
      maxMs: (p && p.max) || {},
    });
  });
  return {
    scheduler: { mode: SCHED.mode, sliceMs: SCHED.sliceMs },
    plugins,
    errors: DIAG.errors.slice(),
  };
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Hook dispatcher (sync, veto‑aware, error‑isolated + disposers)
// ───────────────────────────────────────────────────────────────────────────────
const KNOWN_HOOKS = new Set([
  "setup",
  "onCreate",
  "onMount",
  "beforeUpdate",
  "afterUpdate",
  "onError",
  "onUnmount",
  "onSSRRender",
  "onHydrateStart",
  "onHydrateEnd",
  "onHookScheduled",
  "onHookStart",
  "onHookEnd",
]);

function _callOne(meta, name, args, instForCleanups) {
  const fn = meta && meta.plugin && typeof meta.plugin[name] === "function" ? meta.plugin[name] : null;
  if (!fn) return true;
  // Devtools/profiler taps: notify on schedule/start/end
  try {
    typeof meta.plugin.onHookScheduled === "function" &&
      meta.plugin.onHookScheduled({ name: meta.name, hook: name, inst: instForCleanups, at: now() });
  } catch {}
  const t0 = now();
  let ret = undefined;
  try {
    // Always append capability‑scoped ctx as last arg (back‑compat safe).
    ret = fn.apply(meta.plugin, args.concat(_ctxFor(meta)));
  } catch (e) {
    _recordError(e, { plugin: meta.name, hook: name });
    try {
      typeof meta.plugin.onError === "function" && meta.plugin.onError(instForCleanups, _ctxFor(meta), e);
    } catch {}
  } finally {
    const dt = Math.max(0, now() - t0);
    _recordPerf(meta.name, name, dt);
    try {
      typeof meta.plugin.onHookStart === "function" &&
        meta.plugin.onHookStart({ name: meta.name, hook: name, inst: instForCleanups, at: t0 });
    } catch {}
    try {
      typeof meta.plugin.onHookEnd === "function" &&
        meta.plugin.onHookEnd({ name: meta.name, hook: name, inst: instForCleanups, dt });
    } catch {}
  }
  // collect disposers for instance
  if (typeof ret === "function" && instForCleanups) {
    let byPlugin = INSTANCE_CLEANUPS.get(instForCleanups);
    if (!byPlugin) {
      byPlugin = new Map();
      INSTANCE_CLEANUPS.set(instForCleanups, byPlugin);
    }
    const arr = byPlugin.get(meta.name) || [];
    arr.push(ret);
    byPlugin.set(meta.name, arr);
  }
  if (ret === false) return false;
  return true;
}

/**
 * INTERNAL (also used by legacy shim): call a hook across active plugins.
 * Returns false if any plugin vetoed (returned false).
 * All hooks are executed sync and error‑isolated.
 */
function dispatchHook(name, inst, ...rest) {
  const list = _allActiveInCurrentScope();
  let ok = true;
  for (let i = 0; i < list.length; i++) {
    const meta = list[i];
    if (!meta || !meta.enabled) continue;
    ok = _callOne(meta, name, [inst].concat(rest), inst);
    if (ok === false) break; // veto
  }
  // Auto‑run collected disposers on onUnmount (once)
  if (name === "onUnmount" && inst) {
    const byPlugin = INSTANCE_CLEANUPS.get(inst);
    if (byPlugin) {
      byPlugin.forEach((arr) => {
        for (let i = 0; i < arr.length; i++) {
          try {
            arr[i]();
          } catch {}
        }
      });
      INSTANCE_CLEANUPS.delete(inst);
    }
  }
  return ok;
}

// ───────────────────────────────────────────────────────────────────────────────
// Back‑compat shims (do NOT remove existing behavior)
// ───────────────────────────────────────────────────────────────────────────────
/** Legacy global array → replaced by scoped registry but preserved for API compat. */
// UPDATED: keep function but delegate into new `use()`
const _legacyUsed = new Set();

/** @deprecated */
export function useComponentPlugin(p) {
  if (!p || typeof p !== "object") return () => {};
  try {
    if (p.name && !REG.has(p.name)) register(p);
    const un = use(p);
    _legacyUsed.add(p);
    return () => {
      try {
        un && un();
      } catch {}
      _legacyUsed.delete(p);
    };
  } catch {
    return () => {};
  }
}

/** @deprecated — sync, veto‑aware, keeps old signature. */
export function _callPlugins(name, ...args) {
  // If called for unmount, the first arg is likely the component/inst → pass through.
  // We always append ctx as the last argument (safe for existing handlers).
  return dispatchHook(name, ...args);
}

// ───────────────────────────────────────────────────────────────────────────────
// UMD/IIFE attach (non‑enumerable): RawNodeReactive.ComponentPlugins = { … }
// ───────────────────────────────────────────────────────────────────────────────
(function umd(g) {
  if (!g) return;

  const api = {
    register,
    unregister,
    enable,
    disable,
    use,
    configurePluginScheduler,
    withPlugins,
    getInstalledPlugins,
    getPluginDiagnostics,
    // legacy
    useComponentPlugin,
    _callPlugins,
  };

  if (typeof define === "function" && define.amd) {
    define(() => api);
  } else {
    const root = (g.RawNodeReactive = g.RawNodeReactive || {});
    Object.defineProperty(root, "ComponentPlugins", {
      value: api,
      enumerable: false,
      configurable: true,
    });
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this);

/*───────────────────────────────────────────────────────────────────────────────
  Examples (copy‑paste ready)
───────────────────────────────────────────────────────────────────────────────*/

/**
 * LoggerPlugin — records lifecycle to console.
 * Usage:
 *   register(LoggerPlugin); // global
 *   // or withPlugins([LoggerPlugin], () => mount(...))
 */
export const LoggerPlugin = {
  name: "logger",
  priority: 0,
  setup(ctx) { ctx.log("[logger] setup"); },
  onCreate(inst, ctx) { ctx.log("[logger] onCreate", inst); },
  onMount(inst, ctx) { ctx.log("[logger] onMount", inst); },
  beforeUpdate(inst, ctx) { ctx.log("[logger] beforeUpdate", inst); },
  afterUpdate(inst, ctx) { ctx.log("[logger] afterUpdate", inst); },
  onUnmount(inst, ctx) { ctx.log("[logger] onUnmount", inst); },
};

/**
 * TimeSlicePlugin — yields after N ms; shows how to offload work via ctx.schedule.
 */
export const TimeSlicePlugin = {
  name: "timeslice",
  capabilities: [],
  setup(ctx) { ctx.log("[timeslice] setup"); },
  onMount(inst, ctx) {
    let i = 0;
    const work = () => {
      // do small chunk
      for (let k = 0; k < 1000; k++) i += k;
      if (i < 5e5) ctx.schedule(work, { lane: "raf", priority: "low", tag: "timeslice" });
    };
    ctx.schedule(work, { lane: "raf", priority: "low", tag: "timeslice:init" });
  },
};

/**
 * DirectivePlugin — adds r-hotkey directive and a binder.
 */
export const DirectivePlugin = {
  name: "dom.hotkey",
  capabilities: ["dom"],
  setup(ctx) {
    const unDir = ctx.dom.registerDirective("hotkey", ({ effect }) => ({
      mount(el, value) {
        const key = String(value || "Enter");
        const on = (e) => (e.key === key ? el.click() : 0);
        el.addEventListener("keydown", on);
        return () => el.removeEventListener("keydown", on);
      },
    }));
    const unBind = ctx.dom.registerBinder(
      // matcher: attribute name starts with data-hot-
      (attr) => /^data-hot-/.test(attr.name),
      (node, attr) => {
        // trivial binder example
        node.setAttribute(attr.name, attr.value || "");
      }
    );
    return () => {
      unBind && unBind();
      unDir && unDir();
    };
  },
};

/**
 * PresencePlugin — ws presence signals + offline queue (surface kept minimal).
 */
export const PresencePlugin = {
  name: "presence",
  capabilities: ["ws"],
  onCreate(inst, ctx) {
    // Pseudo‑code; in real apps, import your ws client and wire signals.
    const online = ctx.signals.signal(navigator.onLine);
    const on = () => online.set(true);
    const off = () => online.set(false);
    try {
      addEventListener("online", on);
      addEventListener("offline", off);
    } catch {}
    return () => {
      try {
        removeEventListener("online", on);
        removeEventListener("offline", off);
      } catch {}
    };
  },
};

/**
 * SSRHeadPlugin — collects head tags during SSR (capability 'ssr').
 */
export const SSRHeadPlugin = {
  name: "ssr.head",
  capabilities: ["ssr"],
  setup(ctx) {
    const tags = [];
    // The SSR renderer can call _callPlugins('onSSRRender', app, html)
    this.onSSRRender = (inst, ctx2, html) => {
      // very simple: collect <title>...</title>
      const m = /<title>(.*?)<\/title>/i.exec(String(html || ""));
      if (m) tags.push({ tag: "title", text: m[1] });
    };
    this.get = () => tags.slice();
  },
};



/*───────────────────────────────────────────────────────────────────────────────
  END
───────────────────────────────────────────────────────────────────────────────*/

```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

1. reactivity.js: resources/assets/js/reactive/libs/reactivity.js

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



2. directives-on-bind.js: resources/assets/js/reactive/libs/directives-on-bind.js

```js
  'use strict';

// /resources/assets/js/reactive/libs/directives-on-bind.js
/**
// Feature-rich binder for r-on (events) and r-bind (props/attrs/text/class/style/dataset).
// Public contract: ron(el, evt, src), rbind(el, key, source), disposeOnBind(el).
// Back-compat: export compileOnBind(root, ctx) to support legacy import sites.


/*──────────────────────────────────────────────────────────────────────────────
  Non‑blocking micro-queue  (default: microtask; optional 'raf' | 'idle')
──────────────────────────────────────────────────────────────────────────────*/
const G = typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : {});
const qMicro = typeof queueMicrotask === 'function'
  ? queueMicrotask
  : (fn) => Promise.resolve().then(fn).catch(() => {});
const rAF = typeof G.requestAnimationFrame === 'function'
  ? G.requestAnimationFrame.bind(G)
  : (fn) => setTimeout(fn, 0);
const rIC = typeof G.requestIdleCallback === 'function'
  ? G.requestIdleCallback.bind(G)
  : null;

let NB_MODE = 'microtask';
const QUEUE = [];
function flushQueue(deadline) {
  let budget = 7; // ms
  if (deadline && typeof deadline.timeRemaining === 'function') {
    budget = Math.max(1, deadline.timeRemaining());
  }
  const now = (G.performance && performance.now) ? () => performance.now() : () => Date.now();
  const start = now();
  while (QUEUE.length) {
    const fn = QUEUE.shift();
    try { fn(); } catch {}
    if (now() - start > budget) break;
  }
  if (QUEUE.length) scheduleTick();
}
function scheduleTick() {
  if (NB_MODE === 'raf') rAF(() => qMicro(flushQueue));
  else if (NB_MODE === 'idle' && rIC) rIC(flushQueue, { timeout: 16 });
  else qMicro(flushQueue);
}
function scheduleBind(fn) {
  QUEUE.push(fn);
  if (QUEUE.length === 1) scheduleTick();
}
export function setNonBlockingMode(mode) {
  NB_MODE = (mode === 'raf' || (mode === 'idle' && rIC)) ? mode : 'microtask';
}

/*──────────────────────────────────────────────────────────────────────────────
  Per‑node disposal registry
──────────────────────────────────────────────────────────────────────────────*/
const DISPOSERS = new WeakMap();
/** @param {Element} el @param {Function} fn */
function pushDispose(el, fn) {
  if (!fn) return;
  let a = DISPOSERS.get(el);
  if (!a) { a = []; DISPOSERS.set(el, a); }
  a.push(fn);
}
export function disposeOnBind(el) {
  const a = DISPOSERS.get(el);
  if (a) {
    for (let i = 0; i < a.length; i++) { try { a[i](); } catch {} }
    DISPOSERS.delete(el);
  }
}

/*──────────────────────────────────────────────────────────────────────────────
  Events (r-on): delegation + modifiers + reactive enable/disable
──────────────────────────────────────────────────────────────────────────────*/
const EVENT_REG = new WeakMap(); // el -> Map<type, { wrapped, timers:[] }>
const PER_TYPE  = new Map();     // key = `${cap}|${type}` -> { root, listener, targets:Set<Element> }
let DEFAULT_ROOT = (typeof document !== 'undefined' ? document : null);
const DEFAULT_PASSIVE = new Set(['touchstart','touchmove','wheel','pointermove']);

/** Optional: set a custom delegation root (document by default). */
export function setEventDelegationRoot(root) {
  DEFAULT_ROOT = root || (typeof document !== 'undefined' ? document : null);
  return DEFAULT_ROOT;
}

/** Plugin: event modifier registry. Each wrap = (handler, options, el) => newHandler */
const MODS = new Map();
export function registerEventModifier(name, wrap) {
  if (name && typeof wrap === 'function') MODS.set(name, wrap);
}

// Built‑ins
MODS.set('stop',    (h)      => (e) => { e.stopPropagation(); return h(e); });
MODS.set('prevent', (h)      => (e) => { e.preventDefault();  return h(e); });
MODS.set('self',    (h,_,el) => (e) => { if (e.target === el) return h(e); });
MODS.set('outside', (h,_,el) => (e) => {
  const t = e && typeof e.composedPath === 'function' ? e.composedPath()[0] : e.target;
  if (el && t && !el.contains(t)) return h(e);
});
MODS.set('key',     (h,o)    => (e) => { if (!o.key   || e.key  === o.key)  return h(e); });
MODS.set('code',    (h,o)    => (e) => { if (!o.code  || e.code === o.code) return h(e); });
MODS.set('button',  (h,o)    => (e) => { if (o.button == null || e.button === o.button) return h(e); });
['meta','alt','shift','ctrl'].forEach(k =>
  MODS.set(k, (h,o) => (e) => { if (o[k] == null || !!e[k + 'Key'] === !!o[k]) return h(e); })
);

function withThrottle(h, ms) {
  let t = 0;
  return (e) => { const n = Date.now(); if (n - t >= ms) { t = n; return h(e); } };
}
function withDebounce(h, ms, bag) {
  let id = null;
  bag.timers.push(() => { if (id) clearTimeout(id); id = null; });
  return (e) => { if (id) clearTimeout(id); id = setTimeout(() => h(e), ms); };
}

function wrapHandler(el, base, opt, bag) {
  let h = (e) => base.call(el, e);
  if (opt.throttleMs > 0) h = withThrottle(h, opt.throttleMs);
  if (opt.debounceMs > 0) h = withDebounce(h, opt.debounceMs, bag);

  // explicit filters
  const applied = new Set();
  if (opt.key)       { h = MODS.get('key')(h, opt, el);    applied.add('key'); }
  if (opt.code)      { h = MODS.get('code')(h, opt, el);   applied.add('code'); }
  if (opt.button!=null) { h = MODS.get('button')(h, opt, el); applied.add('button'); }

  ['meta','alt','shift','ctrl','self','outside','stop','prevent'].forEach(m => {
    if (opt[m]) { h = MODS.get(m)(h, opt, el); applied.add(m); }
  });

  // apply plugin modifiers signalled by options (skip ones already applied)
  MODS.forEach((wrap, name) => {
    if (applied.has(name)) return;
    if (opt && Object.prototype.hasOwnProperty.call(opt, name) && opt[name]) {
      h = wrap(h, opt, el);
    }
  });

  return h;
}

function ensureDelegated(type, capture, root) {
  const r = root || DEFAULT_ROOT || (typeof document !== 'undefined' ? document : null);
  const key = (capture ? '1':'0') + '|' + type;
  let rec = PER_TYPE.get(key);
  if (rec && rec.root === r) return rec;

  const targets = new Set();
  const listener = (e) => {
    const path = e && typeof e.composedPath === 'function'
      ? e.composedPath()
      : (function collect(n, arr){ while (n) { arr.push(n); n = n.parentNode; } return arr; })(e.target, []);
    for (let i = 0; i < path.length; i++) {
      const el = path[i];
      if (!el || !(el.nodeType === 1)) continue;
      if (!targets.has(el)) continue;
      const m = EVENT_REG.get(el); if (!m) continue;
      const entry = m.get(e.type); if (!entry) continue;
      if (entry.wrapped) entry.wrapped(e);
      if (e.cancelBubble) break;
    }
  };

  (r || document).addEventListener(type, listener, { capture, passive: DEFAULT_PASSIVE.has(type) });
  rec = { root: r, listener, targets };
  PER_TYPE.set(key, rec);
  return rec;
}

/**
 * r-on – ergonomic binding with delegation, modifiers, debounce/throttle,
 * reactive handler & reactive enable/disable.
 *
 * @param {Element} el
 * @param {string} type
 * @param {Function|any|{handler:any, when?:any, once?:boolean, throttleMs?:number, debounceMs?:number,
 *         passive?:boolean, capture?:boolean, stop?:boolean, prevent?:boolean, self?:boolean, outside?:boolean,
 *         key?:string, code?:string, button?:0|1|2, meta?:boolean, alt?:boolean, shift?:boolean, ctrl?:boolean,
 *         delegate?:boolean, delegateRoot?:Element|Document}} handlerOrSpec
 */
export function ron(el, type, handlerOrSpec) {
  const spec = (typeof handlerOrSpec === 'function' || (isSignal && isSignal(handlerOrSpec)))
    ? { handler: handlerOrSpec }
    : (handlerOrSpec || {});
  const bag = { timers: [] };
  const regForEl = EVENT_REG.get(el) || new Map();
  EVENT_REG.set(el, regForEl);

  function detach() {
    const prev = regForEl.get(type);
    if (!prev) return;
    (prev.timers || []).forEach(t => { try { t(); } catch {} });
    regForEl.delete(type);
  }

  function attach(curHandler, enabled) {
    detach();
    if (!enabled || typeof curHandler !== 'function') return;

    const opt = {
      once: !!spec.once,
      capture: !!spec.capture,
      passive: spec.passive == null ? DEFAULT_PASSIVE.has(type) : !!spec.passive,
      stop: !!spec.stop,
      prevent: !!spec.prevent,
      self: !!spec.self,
      outside: !!spec.outside,
      key: spec.key,
      code: spec.code,
      button: spec.button,
      meta: !!spec.meta,
      alt: !!spec.alt,
      shift: !!spec.shift,
      ctrl: !!spec.ctrl,
      throttleMs: +spec.throttleMs || 0,
      debounceMs: +spec.debounceMs || 0
    };

    const wrapped = wrapHandler(el, curHandler, opt, bag);
    const delegate = spec.delegate !== false; // default true

    if (opt.outside) {
      // outside: listen on root (no capture), independent of delegation
      const root = spec.delegateRoot || DEFAULT_ROOT || (typeof document !== 'undefined' ? document : null);
      const l = (e) => wrapped(e);
      (root || document).addEventListener(type, l, { passive: opt.passive, capture: false, once: opt.once });
      regForEl.set(type, { wrapped: l, timers: bag.timers });
      pushDispose(el, () => (root || document).removeEventListener(type, l, { capture: false }));
    } else if (delegate) {
      const rec = ensureDelegated(type, !!opt.capture, spec.delegateRoot);
      // Support .once for delegated listeners by removing this target after first call
      const onceWrap = opt.once ? (e) => { try { wrapped(e); } finally { rec.targets.delete(el); } } : wrapped;
      rec.targets.add(el);
      regForEl.set(type, { wrapped: onceWrap, timers: bag.timers });
      pushDispose(el, () => rec.targets.delete(el));
    } else {
      el.addEventListener(type, wrapped, { passive: opt.passive, capture: opt.capture, once: opt.once });
      regForEl.set(type, { wrapped, timers: bag.timers });
      pushDispose(el, () => el.removeEventListener(type, wrapped, { capture: opt.capture }));
    }
  }

  rxEffect(() => {
    const handler = spec.handler
      ? ((isSignal && isSignal(spec.handler)) ? spec.handler() : spec.handler)
      : null;
    const enabled = spec.when == null
      ? true
      : ((isSignal && isSignal(spec.when)) ? !!spec.when() : !!spec.when);

    scheduleBind(() => attach(handler, enabled));
  }, [spec.handler, spec.when]);

  pushDispose(el, detach);
}

/*──────────────────────────────────────────────────────────────────────────────
  Bindings (r-bind): registry + class/style/dataset/aria + prop/attr/text
──────────────────────────────────────────────────────────────────────────────*/
const BINDERS = [];
/**
 * Register a binder for keys. matcher: string | RegExp | (key)=>boolean
 * binder(el, key, getValue, ctx) → disposer()
 */
export function registerBinder(matcher, binderFn) {
  BINDERS.push({ m: matcher, fn: binderFn });
}
function matches(m, key) {
  return (typeof m === 'string') ? (m === key)
       : (m instanceof RegExp)   ? m.test(key)
       : (typeof m === 'function') ? !!m(key)
       : false;
}
function findBinder(key) {
  for (let i = BINDERS.length - 1; i >= 0; i--) {
    if (matches(BINDERS[i].m, key)) return BINDERS[i].fn;
  }
  return null;
}

// class ← string | array | Set | {name:boolean}
registerBinder('class', (el, _k, get) => {
  let prev = new Set();
  function toSet(v) {
    if (v == null || v === '') return new Set();
    if (typeof v === 'string') return new Set(v.trim().split(/\s+/));
    if (Array.isArray(v) || (typeof Set !== 'undefined' && v instanceof Set)) return new Set(v);
    if (typeof v === 'object') {
      const s = new Set();
      for (const k in v) if (v[k]) s.add(k);
      return s;
    }
    return new Set([String(v)]);
  }
  const d = rxEffect(() => {
    const next = toSet(typeof get === 'function' ? get() : get);
    scheduleBind(() => {
      prev.forEach(c => { if (!next.has(c)) el.classList.remove(c); });
      next.forEach(c => { if (!prev.has(c)) el.classList.add(c); });
      prev = next;
    });
  }, [get]);
  return () => d();
});

// style ← cssText string | {prop:value}
registerBinder('style', (el, _k, get) => {
  let prev = Object.create(null);
  const d = rxEffect(() => {
    const v = (typeof get === 'function') ? get() : get;
    scheduleBind(() => {
      if (v == null) {
        for (const k in prev) el.style.removeProperty(k);
        prev = Object.create(null);
        return;
      }
      if (typeof v === 'string') {
        el.style.cssText = v;
        prev = Object.create(null);
        return;
      }
      const next = v || {};
      for (const k in next) {
        const nv = next[k];
        if (prev[k] !== nv) {
          if (nv == null || nv === '') el.style.removeProperty(k);
          else el.style.setProperty(k, String(nv));
        }
      }
      for (const k in prev) if (!(k in next)) el.style.removeProperty(k);
      prev = { ...next };
    });
  }, [get]);
  return () => d();
});

// dataset.foo
registerBinder((k) => /^dataset\./.test(k), (el, key, get) => {
  const dk = key.slice(8);
  const d = rxEffect(() => {
    const v = (typeof get === 'function') ? get() : get;
    scheduleBind(() => {
      if (v == null) delete el.dataset[dk];
      else el.dataset[dk] = String(v);
    });
  }, [get]);
  return () => d();
});

// aria-*
registerBinder((k) => /^aria-/.test(k), (el, key, get) => {
  const d = rxEffect(() => {
    const v = (typeof get === 'function') ? get() : get;
    scheduleBind(() => {
      if (v == null) el.removeAttribute(key);
      else el.setAttribute(key, String(v));
    });
  }, [get]);
  return () => d();
});

function bindValueLike(el, key, get) {
  const d = rxEffect(() => {
    const v = (typeof get === 'function') ? get() : get;
    scheduleBind(() => {
      if (key === 'checked' || key === 'disabled') {
        const flag = !!v;
        el[key] = flag;
        if (flag) el.setAttribute(key, '');
        else el.removeAttribute(key);
        return;
      }
      if (key === 'value') {
        const active = typeof document !== 'undefined' && document.activeElement === el;
        const next = v == null ? '' : String(v);
        if (el.value !== next) {
          let sel = null;
          if (active && el.selectionStart != null) {
            try { sel = { s: el.selectionStart, e: el.selectionEnd, d: el.selectionDirection }; } catch {}
          }
          el.value = next;
          if (sel) {
            try { el.setSelectionRange(sel.s, sel.e, sel.d || 'none'); } catch {}
          }
        }
        return;
      }
      el[key] = v;
    });
  }, [get]);
  return () => d();
}

/**
 * r-bind – fine-grained binding.
 * key: 'textContent'|'value'|'checked'|'disabled'|'class'|'style'|
 *      'dataset.foo'|'aria-*'|'attr:name'|'prop:name'|anyPropOrAttr
 */
export function rbind(el, key, source) {
  const get = (typeof source === 'function') ? source : () => source;

  // custom binder?
  const b = findBinder(key);
  if (b) { pushDispose(el, b(el, key, get, {})); return; }

  // text shorthands
  if (!key || key === 'text' || key === 'textContent') {
    const d = rxEffect(() => {
      const v = get();
      scheduleBind(() => { el.textContent = v == null ? '' : String(v); });
    }, [get]);
    pushDispose(el, () => d());
    return;
  }

  // value-like
  if (key === 'value' || key === 'checked' || key === 'disabled') {
    pushDispose(el, bindValueLike(el, key, get));
    return;
  }

  // explicit attribute
  if (key.startsWith('attr:')) {
    const name = key.slice(5);
    const d = rxEffect(() => {
      const v = get();
      scheduleBind(() => {
        if (v == null) el.removeAttribute(name);
        else el.setAttribute(name, String(v));
      });
    }, [get]);
    pushDispose(el, () => d());
    return;
  }

  // explicit property
  if (key.startsWith('prop:')) {
    pushDispose(el, bindValueLike(el, key.slice(5), get));
    return;
  }

  // default: prefer property if it exists, else attribute
  const name = key;
  const d = rxEffect(() => {
    const v = get();
    scheduleBind(() => {
      if (name in el) {
        el[name] = v;
      } else if (v == null) {
        el.removeAttribute(name);
      } else {
        el.setAttribute(name, String(v));
      }
    });
  }, [get]);
  pushDispose(el, () => d());
}

/*──────────────────────────────────────────────────────────────────────────────
  Legacy back‑compat scanner: compileOnBind(root, ctx)
  (Some older modules may import this; keep it minimal & safe.)
──────────────────────────────────────────────────────────────────────────────*/
/**
 * Scan a subtree and wire only r-on / r-bind (back‑compat).
 * Modern code should use compileAll(), which scans *all* directives. :contentReference[oaicite:1]{index=1}
 */
export function compileOnBind(root, ctx) {
  if (!root || !(root.nodeType === 1 || root.nodeType === 11)) return () => {};

  const els = [];
  if (root.nodeType === 1) els.push(root);
  if (root.querySelectorAll) els.push(...root.querySelectorAll('*'));

  const disposers = [];

  for (const el of els) {
    if (el._rnr_onbind_bound) continue;
    let boundSomething = false;

    // r-on / r-on:*
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name;
      const val  = attr.value;

      if (name === 'r-on') {
        const ref = ctx ? ctx[val] : null;
        if (ref && typeof ref === 'object') {
          for (const evt in ref) ron(el, evt, ref[evt]);
        } else if (typeof ref === 'function') {
          ron(el, 'click', ref);
        }
        el.removeAttribute(name);
        boundSomething = true;
      } else if (name.startsWith('r-on:')) {
        const evt = name.slice(5);
        const ref = ctx ? ctx[val] : null;
        ron(el, evt, ref);
        el.removeAttribute(name);
        boundSomething = true;
      }
    }

    // r-bind / r-bind:*
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name;
      const val  = attr.value;

      if (name === 'r-bind') {
        const src = ctx ? ctx[val] : null;
        rbind(el, 'textContent', src);
        el.removeAttribute(name);
        boundSomething = true;
      } else if (name.startsWith('r-bind:')) {
        const key = name.slice(7);
        const src = ctx ? ctx[val] : null;
        rbind(el, key, src);
        el.removeAttribute(name);
        boundSomething = true;
      }
    }

    if (boundSomething) {
      el._rnr_onbind_bound = true;
      disposers.push(() => disposeOnBind(el));
    }
  }

  return function unbind() {
    for (const fn of disposers) {
      try { fn(); } catch {}
    }
  };
}

```

3. directives.js: resources/assets/js/reactive/libs/directives.js

```js
  
/**
 * /resources/assets/js/reactive/libs/directives.js
 * Next‑gen directives layer for rawnode‑reactive.
 * - Zero deps; ESM by default; tiny UMD wrapper appended below.
 * - PUBLIC API: registry + core directives + compile helpers.
 *
 * Back‑compat: exports rif, rshow, rmodel, rlist mirroring legacy semantics.
 *
 * UPDATED REGIONS are marked "UPDATED".
 */

"use strict";

// ───────────────────────────────────────────────────────────────────────────────
// Imports (reactivity core)
// ───────────────────────────────────────────────────────────────────────────────
import { signal, effect, batch, onCleanup } from "./reactivity.js";
import $, { emit as domxEmit } from "./domx.js";


// ───────────────────────────────────────────────────────────────────────────────
// Internal helpers
// ───────────────────────────────────────────────────────────────────────────────
const _g = (typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : {})));


// DomX directive-phase bridge: emits `directive:*` lifecycle events for plugins/devtools.
function dxEmit(phase, payload) {
	try { typeof domxEmit === "function" && domxEmit(`directive:${phase}`, payload); } catch {}
}


// small util (no deps)
function toGetter(src) {
  if (typeof src === "function") return src;
  return () => src;
}
function asNode(x) {
  if (x == null) return document.createTextNode("");
  if (x.nodeType != null) return x;
  return document.createTextNode(String(x));
}
function noop() {}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
/** Per‑node disposer bucket */
/** Per‑node disposer bucket (non-Element nodes). */
const DISPOSERS = new WeakMap();

/**
 * Track a disposer for a node.
 * - Elements: prefer DomX cleanup bucket so DomX auto-dispose can clean these up too.
 * - Non-elements (Comment/Text/DocumentFragment): fall back to local DISPOSERS.
 */
function trackDispose(target, fn) {
	if (!fn) return;

	// Prefer DomX cleanup for Elements so removals outside directive system still dispose correctly.
	try {
		if (target && target.nodeType === 1) {
			$(target).cleanup(fn);
			return;
		}
	} catch {}

	let arr = DISPOSERS.get(target);
	if (!arr) {
		arr = [];
		DISPOSERS.set(target, arr);
	}
	arr.push(fn);
}

export function disposeNode(target) {
	// First: if it's an Element, run DomX cleanup tree (covers directive effects + event listeners).
	try {
		if (target && target.nodeType === 1) {
			$(target).dispose();
		}
	} catch {}

	// Then: run any locally tracked disposers (for non-Element nodes or fallback cases).
	const arr = DISPOSERS.get(target);
	if (arr && arr.length) {
		for (let i = 0; i < arr.length; i++) {
			try { arr[i](); } catch {}
		}
		DISPOSERS.delete(target);
	}
}


// ───────────────────────────────────────────────────────────────────────────────
// Scheduler (UPDATED) – cooperative, non‑blocking
// ───────────────────────────────────────────────────────────────────────────────
const hasRIC = typeof _g.requestIdleCallback === "function";
const hasRAF = typeof _g.requestAnimationFrame === "function";
const _now = typeof _g.performance !== "undefined" && _g.performance && typeof _g.performance.now === "function"
  ? () => _g.performance.now() : () => Date.now();

/**
 * Policy: { mode: 'microtask'|'raf'|'idle', budgetMs?: number }
 */
let _policy = { mode: "microtask", budgetMs: 7 };
export function setDirectiveSchedulerPolicy(p) {
  _policy = Object.assign({}, _policy, p || {});
}
export function getDirectiveSchedulerPolicy() { return Object.assign({}, _policy); }

function _nextTick(fn) {
  Promise.resolve().then(fn).catch(noop);
}
function _schedule(fn, mode = _policy.mode) {
  if (mode === "raf" && hasRAF) return _g.requestAnimationFrame(() => fn());
  if (mode === "idle" && hasRIC) return _g.requestIdleCallback(() => fn(), { timeout: 100 });
  // microtask
  _nextTick(fn);
  return 0;
}

async function forEachArrayChunked(items, cb, budgetMs = _policy.budgetMs, maxPerSlice = 999999) {
  let i = 0;
  while (i < items.length) {
    const start = _now();
    let did = 0;
    for (; i < items.length; i++, did++) {
      await cb(items[i], i);
      if (did + 1 >= maxPerSlice) break;
      if (_now() - start >= budgetMs) { i++; break; }
    }
    if (i < items.length) await new Promise((r) => _schedule(r, _policy.mode));
  }
}

// ───────────────────────────────────────────────────────────────────────────────
// Directive Registry (UPDATED)
// ───────────────────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} DirectiveHooks
 * @property {(el:HTMLElement, value:any, args:Object) => void|(()=>void)} [mount]
 * @property {(el:HTMLElement, value:any, args:Object) => void} [update]
 * @property {(el:HTMLElement) => void} [unmount]
 */

/**
 * @callback DirectiveFactory
 * @param {object} ctx { effect, signal, batch, onCleanup, schedule }
 * @returns {DirectiveHooks}
 */

const _REGISTRY = new Map();

/** register / get / has / unregister */
export function registerDirective(name, factory) {
  if (!name || typeof factory !== "function") throw new Error("[directives] registerDirective(name, factory) requires a function");
  _REGISTRY.set(String(name), factory);
  return () => _REGISTRY.delete(String(name));
}
export function getDirective(name) {
  return _REGISTRY.get(String(name)) || null;
}
export function hasDirective(name) { return _REGISTRY.has(String(name)); }
export function unregisterDirective(name) { return _REGISTRY.delete(String(name)); }

// Shared context object handed to every directive factory
function _ctxFor(el) {
  return {
    effect, signal, batch, onCleanup,
    schedule: (fn, mode) => _schedule(fn, mode),
    onCleanup(fn) { trackDispose(el, fn); },
  };
}

// ───────────────────────────────────────────────────────────────────────────────
// Attribute parser (UPDATED): r-foo[:arg][.mod[=v]...]="expr"
// ───────────────────────────────────────────────────────────────────────────────
const RX_R = /^r-([a-zA-Z0-9_-]+)(?::([a-zA-Z0-9_-]+))?((?:\.[a-zA-Z0-9_-]+(?:=[^.\s]+)?)*)$/;
function parseMods(s) {
  if (!s) return { mods: [], dict: {} };
  const raw = s.split(".").filter(Boolean);
  const mods = [];
  const dict = Object.create(null);
  for (const m of raw) {
    const eq = m.indexOf("=");
    if (eq > -1) {
      const k = m.slice(0, eq);
      let v = m.slice(eq + 1);
      const num = Number(v);
      v = String(num) === v ? num : v;
      dict[k] = v;
      mods.push(k);
    } else {
      dict[m] = true;
      mods.push(m);
    }
  }
  return { mods, dict };
}

/**
 * @typedef {object} AttrDescriptor
 * @property {string} name        // directive name e.g. "on", "bind", "if"
 * @property {string|null} arg    // optional arg e.g. "click", "class"
 * @property {string[]} mods      // list of modifiers
 * @property {Record<string,any>} mod           // modifiers as dict (truthy or value)
 * @property {string} expr        // attribute RHS (raw string)
 */
export function parseAttrDescriptor(attrName, attrValue) {
  const m = attrName.match(RX_R);
  if (!m) return null;
  const [, name, arg, rest] = m;
  const { mods, dict } = parseMods(rest || "");
  return { name, arg: arg || null, mods, mod: dict, expr: attrValue || "" };
}

// ───────────────────────────────────────────────────────────────────────────────
// Registry‑driven application helpers
// ───────────────────────────────────────────────────────────────────────────────
function getFromCtx(ctx, key) {
  if (!key) return undefined;
  if (ctx && Object.prototype.hasOwnProperty.call(ctx, key)) return ctx[key];
  // dotted path: a.b.c
  if (!ctx || key.indexOf(".") === -1) return ctx ? ctx[key] : undefined;
  try {
    const parts = key.split(".");
    let cur = ctx;
    for (let i = 0; i < parts.length; i++) cur = cur == null ? undefined : cur[parts[i]];
    return cur;
  } catch { return undefined; }
}

/**
 * Mount one directive attribute onto an element.
 * Returns a disposer.
 */
export function applyDirectiveAttr(el, descriptor, ctx, extraArgs = {}) {
	const def = getDirective(descriptor.name);
	if (!def) return () => {};

	const factory = def;
	const dctx = _ctxFor(el);
	const hooks = factory(dctx) || {};

	// resolve value from ctx; accept literal (numbers, booleans) and functions
	const raw = descriptor.expr;
	let value = getFromCtx(ctx, raw);

	// If undefined and the raw string looks literal, coerce
	if (value === undefined) {
		const v = raw;
		if (v === "true") value = true;
		else if (v === "false") value = false;
		else if (v === "null") value = null;
		else if (v === "undefined") value = undefined;
		else if (!isNaN(Number(v))) value = Number(v);
		else value = raw; // treat as string constant
	}

	const meta = {
		el,
		name: descriptor.name,
		arg: descriptor.arg || null,
		mods: descriptor.mods || [],
		mod: descriptor.mod || {},
		expr: descriptor.expr || "",
	};

	// mount lifecycle
	let cleanup = null;
	dxEmit("mount:start", Object.assign({ value }, meta));

	try {
		if (typeof hooks.mount === "function") {
			const ret = hooks.mount(
				el,
				value,
				Object.assign({ arg: descriptor.arg, mod: descriptor.mod, mods: descriptor.mods }, extraArgs)
			);
			if (typeof ret === "function") cleanup = ret;
		}
	} catch (err) {
		dxEmit("error", Object.assign({ phase: "mount", error: err, value }, meta));
		if (_g && _g.console) console.error(`[r-${descriptor.name}] mount error on`, el, err);
	}

	dxEmit("mount:end", Object.assign({ value }, meta));

	// reactive update lifecycle (value may be a signal or fn)
	try {
		if (typeof hooks.update === "function") {
			const get = typeof value === "function" ? value : () => value;
			const stop = effect(() => {
				const v = get();
				dxEmit("update:start", Object.assign({ value: v }, meta));
				try {
					hooks.update(
						el,
						v,
						Object.assign({ arg: descriptor.arg, mod: descriptor.mod, mods: descriptor.mods }, extraArgs)
					);
				} catch (err) {
					dxEmit("error", Object.assign({ phase: "update", error: err, value: v }, meta));
					if (_g && _g.console) console.error(`[r-${descriptor.name}] update error on`, el, err);
				} finally {
					dxEmit("update:end", Object.assign({ value: v }, meta));
				}
			});
			trackDispose(el, stop);
		}
	} catch (err) {
		dxEmit("error", Object.assign({ phase: "effect", error: err }, meta));
		if (_g && _g.console) console.error(`[r-${descriptor.name}] effect/update error on`, el, err);
	}

	// unmount
	let unmounted = false;
	const un = () => {
		if (unmounted) return;
		unmounted = true;

		dxEmit("unmount:start", meta);
		try { if (cleanup) cleanup(); } catch {}
		try { if (typeof hooks.unmount === "function") hooks.unmount(el); } catch {}
		dxEmit("unmount:end", meta);
	};

	trackDispose(el, un);
	return un;
}


/**
 * Scan an element, parse r-* attributes, and mount directives.
 * Returns a disposer to unbind all.
 */


// libs/directives.js

/**
 * Scans the DOM tree for elements with directives (r-* or x-model)
 * and applies the binding logic to them.
 */


/**
 * Scans the tree for 'r-on:*' and 'x-model' attributes.
 * Returns a cleanup function to remove listeners and stop effects.
 */
export function applyDirectivesTree(root, ctx) {
    if (!root || (root.nodeType !== 1 && root.nodeType !== 11)) return () => {};

    const disposers = [];
    const candidates = [];

    // Helper: does element have our attributes?
    const hasDirectives = (el) => {
        return Array.from(el.attributes || []).some(a => 
            a.name.startsWith("r-on:") || a.name === 'x-model'
        );
    };

    // 1. Find candidates (root + descendants)
    if (root.nodeType === 1 && hasDirectives(root)) candidates.push(root);
    if (root.querySelectorAll) {
        const all = root.querySelectorAll("*");
        for (const el of all) {
            if (hasDirectives(el)) candidates.push(el);
        }
    }

    // 2. Bind them
    for (const el of candidates) {
        // Prevent double-binding if we re-scan same nodes
        if (el._rnr_bound) continue;
        
        const off = applyDirectivesToElement(el, ctx);
        disposers.push(off);
        // Mark as bound (simple prevention, ideally cleaned up on morph)
        // Note: In a morphing setup, nodes might be replaced, so this is safe-ish.
    }

    // Return big cleanup function
    return function unbind() {
        for (let i = 0; i < disposers.length; i++) {
            try { disposers[i](); } catch {}
        }
    };
}

function applyDirectivesToElement(el, ctx) {
	const cleanups = [];

	// --- 1. Event Listeners (r-on:click="method") ---
	Array.from(el.attributes).forEach(attr => {
		if (attr.name.startsWith("r-on:")) {
			const eventName = attr.name.slice(5); // remove 'r-on:'
			const handlerName = attr.value;

			const meta = { el, name: "on", arg: eventName, expr: handlerName, mods: [], mod: {} };

			dxEmit("mount:start", meta);

			const handler = ctx[handlerName];
			if (typeof handler === "function") {
				const wrapper = (e) => handler.call(ctx, e);
				el.addEventListener(eventName, wrapper);

				const off = () => {
					dxEmit("unmount:start", meta);
					try { el.removeEventListener(eventName, wrapper); } catch {}
					dxEmit("unmount:end", meta);
				};

				cleanups.push(off);
				trackDispose(el, off);
				dxEmit("mount:end", meta);
			} else {
				dxEmit("error", Object.assign({ phase: "mount", error: new Error(`Method '${handlerName}' not found`) }, meta));
				if (_g && _g.console) console.warn(`[VanillaBlade] Method '${handlerName}' not found for event '${eventName}'`);
				dxEmit("mount:end", meta);
			}
		}
	});

	// --- 2. Two-Way Binding (x-model="signalName") ---
	if (el.hasAttribute("x-model")) {
		const prop = el.getAttribute("x-model");
		const sig = ctx[prop];

		const meta = { el, name: "model", arg: null, expr: prop, mods: [], mod: {} };

		dxEmit("mount:start", meta);

		if (sig && typeof sig === "function") {
			// A. State -> View (Reactivity)
			const stopEffect = effect(() => {
				const val = sig();
				dxEmit("update:start", Object.assign({ value: val }, meta));
				try {
					if (el.type === "checkbox") {
						el.checked = !!val;
					} else if (el.type === "radio") {
						el.checked = (String(el.value) === String(val));
					} else {
						el.value = (val === null || val === undefined) ? "" : val;
					}
				} catch (err) {
					dxEmit("error", Object.assign({ phase: "update", error: err, value: val }, meta));
				} finally {
					dxEmit("update:end", Object.assign({ value: val }, meta));
				}
			});
			cleanups.push(stopEffect);
			trackDispose(el, stopEffect);

			// B. View -> State (Input Event)
			const handler = () => {
				let val = el.type === "checkbox" ? el.checked : el.value;
				if (el.type === "number") val = Number(val);
				try {
					if (typeof sig.set === "function") {
						sig.set(val);
					}
				} catch (err) {
					dxEmit("error", Object.assign({ phase: "input", error: err, value: val }, meta));
				}
			};

			el.addEventListener("input", handler);
			el.addEventListener("change", handler);

			const off = () => {
				dxEmit("unmount:start", meta);
				try {
					el.removeEventListener("input", handler);
					el.removeEventListener("change", handler);
				} catch {}
				dxEmit("unmount:end", meta);
			};

			cleanups.push(off);
			trackDispose(el, off);

			dxEmit("mount:end", meta);
		} else {
			dxEmit("error", Object.assign({ phase: "mount", error: new Error(`x-model: '${prop}' is not a signal`) }, meta));
			if (_g && _g.console) console.warn(`[VanillaBlade] x-model: '${prop}' is not a signal.`);
			dxEmit("mount:end", meta);
		}
	}

	return () => cleanups.forEach(fn => fn());
}


/**
 * Walk a subtree and apply directives (non‑blocking on very large trees).
 */


// ───────────────────────────────────────────────────────────────────────────────
// Core directives (UPDATED)
// ───────────────────────────────────────────────────────────────────────────────

// ---- r-if ----
export function rif(el, source) {
  const get = toGetter(source);
  const start = document.createComment("r-if:start");
  const end = document.createComment("r-if:end");
  const parent = el.parentNode;
  if (parent) {
    parent.insertBefore(start, el);
    parent.insertBefore(end, el.nextSibling);
    parent.removeChild(el);
  }
  let inserted = false;
  let compiled = false;

  function insertNode() {
    if (inserted) return;
    if (end.parentNode) end.parentNode.insertBefore(el, end);
    inserted = true;
  }
  function removeNode() {
    if (!inserted) return;
    if (el.parentNode) el.parentNode.removeChild(el);
    inserted = false;
  }
  function ensureCompiledOnce(compileFn, ctx) {
    if (compiled) return;
    if (typeof compileFn === "function") {
      try { compileFn(el, ctx); } catch {}
    }
    compiled = true;
  }
  const stop = effect(() => {
    const on = !!get();
    if (on) insertNode(); else removeNode();
  });
  trackDispose(el, stop);
  return {
    anchors: { start, end },
    attachNested(compileFn, ctx) { ensureCompiledOnce(compileFn, ctx); }
  };
}
registerDirective("if", () => ({ mount: (el, v) => { /* handled by compile path */ } }));

// ---- r-show ----
export function rshow(el, source) {
  const get = toGetter(source);
  const prev = el.style.display;
  const stop = effect(() => {
    const on = !!get();
    el.style.display = on ? (prev || "") : "none";
  });
  trackDispose(el, stop);
}
registerDirective("show", (ctx) => ({
  mount(el, v) {
    const get = toGetter(v);
    const prev = el.style.display;
    const stop = effect(() => {
      const on = !!get();
      el.style.display = on ? (prev || "") : "none";
    });
    ctx.onCleanup(stop);
  }
}));

// ---- r-model ----
export function rmodel(el, sig, opts = {}) {
  const get = toGetter(sig);
  const isInput = el instanceof HTMLInputElement;
  const isText = (isInput && el.type !== "checkbox" && el.type !== "radio") || el instanceof HTMLTextAreaElement;
  const isCheckbox = isInput && el.type === "checkbox";
  const isRadio = isInput && el.type === "radio";
  const isSelect = el instanceof HTMLSelectElement;

  let composing = false;
  function readFromEl() {
    if (isCheckbox) return !!el.checked;
    if (isRadio) return el.checked === true ? el.value : get();
    if (isSelect && el.multiple === true) {
      const out = [];
      for (let i = 0; i < el.options.length; i++) if (el.options[i].selected) out.push(el.options[i].value);
      return out;
    }
    if (isSelect) return el.value;
    return el.value;
  }
  function writeToEl(v) {
    if (isCheckbox) { el.checked = !!v; return; }
    if (isRadio) { el.checked = String(v) === String(el.value); return; }
    if (isSelect && el.multiple && Array.isArray(v)) {
      const set = new Set(v.map(String));
      for (let i = 0; i < el.options.length; i++) el.options[i].selected = set.has(String(el.options[i].value));
      return;
    }
    if (isSelect) { el.value = v == null ? "" : String(v); return; }
    // preserve caret for textish
    if (isText) {
      const start = el.selectionStart, end = el.selectionEnd, dir = el.selectionDirection;
      const next = v == null ? "" : String(v);
      if (el.value !== next) {
        el.value = next;
        try { if (start != null && end != null) el.setSelectionRange(start, end, dir || "none"); } catch {}
      }
      return;
    }
    el.value = v == null ? "" : String(v);
  }

  const stop = effect(() => { writeToEl(get()); });
  trackDispose(el, stop);

  function coerce(v) {
    if (opts.trim === true && typeof v === "string") v = v.trim();
    if (opts.number === true) {
      const n = Number(v);
      v = Number.isFinite(n) ? n : v;
    }
    if (typeof opts.parse === "function") {
      try { v = opts.parse(v); } catch {}
    }
    return v;
  }

  // commit with IME safety + optional debounce
  let t = null;
  function commitNow() {
    if (composing) return;
    const cur = get();
    let next = readFromEl();
    next = coerce(next);
    if (typeof sig === "function" && typeof sig.set === "function") {
      if (next !== cur) sig.set(next);
    }
  }
  function scheduleCommit() {
    if (opts.lazy === true) return; // only change event
    if (opts.debounce && opts.debounce > 0) {
      clearTimeout(t);
      t = setTimeout(commitNow, opts.debounce);
    } else {
      commitNow();
    }
  }

  const onInput = () => scheduleCommit();
  const onChange = () => commitNow();
  const onCompStart = () => { composing = true; };
  const onCompEnd = () => { composing = false; commitNow(); };
  el.addEventListener("input", onInput, true);
  el.addEventListener("change", onChange, true);
  el.addEventListener("compositionstart", onCompStart, true);
  el.addEventListener("compositionend", onCompEnd, true);
  trackDispose(el, () => {
    el.removeEventListener("input", onInput, true);
    el.removeEventListener("change", onChange, true);
    el.removeEventListener("compositionstart", onCompStart, true);
    el.removeEventListener("compositionend", onCompEnd, true);
  });
}
registerDirective("model", () => ({
  mount(el, v, args) {
    const opts = {
      trim: !!args.mod.trim,
      number: !!args.mod.number,
      lazy: !!args.mod.lazy,
      debounce: typeof args.mod.debounce === "number" ? args.mod.debounce : undefined,
      parse: typeof v === "object" && typeof v.parse === "function" ? v.parse : undefined,
    };
    // v can be a signal or getter/setter pair; pass as‑is
    return rmodel(el, v, opts);
  }
}));

// ---- r-for (keyed, chunked) ----
function _lisIndices(arr) {
  const n = arr.length;
  const p = new Array(n);
  const result = [];
  let u, v, c;
  for (let i = 0; i < n; i++) {
    const x = arr[i];
    if (x < 0) { p[i] = -1; continue; } // ignore "new"
    u = 0; v = result.length;
    while (u < v) {
      c = ((u + v) / 2) | 0;
      if (arr[result[c]] < x) u = c + 1; else v = c;
    }
    if (u >= result.length) result.push(i); else result[u] = i;
    p[i] = u > 0 ? result[u - 1] : -1;
  }
  u = result.length; v = result[u - 1];
  const seq = new Array(u);
  while (u-- > 0) { seq[u] = v; v = p[v]; }
  return seq;
}

export function rlist(anchorParent, spec, anchorPair) {
  const eachGet = toGetter(spec && spec.each);
  const keyFn = spec && spec.key;
  const render = spec && spec.render;
  if (typeof keyFn !== "function" || typeof render !== "function") {
    throw new Error("[r-for] 'key' and 'render' functions are required");
  }

  const start = anchorPair && anchorPair.start ? anchorPair.start : document.createComment("r-for:start");
  const end = anchorPair && anchorPair.end ? anchorPair.end : document.createComment("r-for:end");
  if (!anchorPair) { anchorParent.appendChild(start); anchorParent.appendChild(end); }

  const byKey = new Map(); // key -> { node }
  const parentOf = () => end.parentNode;

  const stop = effect(async () => {
    const arr = eachGet() || [];
    const nextKeys = new Array(arr.length);
    // 1) Create missing
    for (let i = 0; i < arr.length; i++) {
      const it = arr[i];
      const k = String(keyFn(it, i));
      nextKeys[i] = k;
      if (!byKey.has(k)) {
        const n = render(it, i);
        const node = asNode(n);
        byKey.set(k, { node });
      }
    }
    // 2) Remove stale
    byKey.forEach((rec, k) => {
      if (nextKeys.indexOf(k) === -1) {
        try { rec.node.remove(); } catch {}
        byKey.delete(k);
      }
    });

    // 3) Minimal reordering (LIS over old positions)
    const oldIndexByKey = new Map();
    let idx = 0;
    byKey.forEach((_v, k) => { oldIndexByKey.set(k, idx++); });

    const pos = nextKeys.map(k => {
      const x = oldIndexByKey.has(k) ? oldIndexByKey.get(k) : -1;
      return x;
    });
    const lis = new Set(_lisIndices(pos));

    const parent = parentOf();
    if (!parent) return;

    // Insert/move in chunks to avoid long tasks
    const ops = [];
    for (let i = nextKeys.length - 1; i >= 0; i--) {
      const k = nextKeys[i];
      const rec = byKey.get(k);
      if (!rec) continue;
      const cur = rec.node;
      const anchor = end.previousSibling;
      const shouldStay = lis.has(i) && cur.nextSibling === end; // fast path
      ops.push({ cur, before: end, move: !lis.has(i) || cur.nextSibling !== end });
    }

    await forEachArrayChunked(ops, (op) => {
      if (op.move) parent.insertBefore(op.cur, op.before);
    }, _policy.budgetMs, 64);
  });
  trackDispose(end, stop);
  return { start, end, dispose: stop };
}
registerDirective("for", () => ({
  mount(el, spec) {
    const parent = el.parentNode;
    if (!parent) return;
    const start = document.createComment("r-for:start");
    const end = document.createComment("r-for:end");
    parent.insertBefore(start, el);
    parent.insertBefore(end, el.nextSibling);
    parent.removeChild(el);
    const ctl = rlist(parent, spec, { start, end });
    trackDispose(end, () => ctl.dispose && ctl.dispose());
  }
}));

// ---- r-on (delegated by default, modifiers) ----
const _handlersByType = new Map(); // type -> WeakMap<Element, Set<fn>>
const _rootListeners = new Map();

function _ensureRootListener(type) {
  if (_rootListeners.has(type)) return;
  const table = _handlersByType.get(type) || new WeakMap();
  _handlersByType.set(type, table);
  const rootHandler = (e) => {
    let n = e.target;
    // Traverse up and invoke handlers registered on any ancestor
    const visited = new Set();
    while (n && n !== document) {
      const set = table.get(n);
      if (set && set.size) {
        for (const rec of set) {
          if (visited.has(rec)) continue;
          visited.add(rec);
          // filter "self"
          if (rec.mod.self && e.target !== n) continue;
          // key filters
          if (rec.keyFilter && !rec.keyFilter(e)) continue;
          // run wrapper
          rec.invoke(e);
          if (e.cancelBubble) return;
        }
      }
      n = n.parentNode;
    }
  };
  document.addEventListener(type, rootHandler, { passive: true });
  _rootListeners.set(type, rootHandler);
}

function _addDelegated(el, type, rec) {
  _ensureRootListener(type);
  const table = _handlersByType.get(type);
  let set = table.get(el);
  if (!set) { set = new Set(); table.set(el, set); }
  set.add(rec);
  return () => {
    const s = table.get(el);
    if (!s) return;
    s.delete(rec);
  };
}

function _buildKeyFilter(mod) {
  const keyMap = {
    enter: (e) => e.key === "Enter",
    esc: (e) => e.key === "Escape" || e.key === "Esc",
    space: (e) => e.key === " " || e.key === "Spacebar" || e.code === "Space",
    tab: (e) => e.key === "Tab",
    up: (e) => e.key === "ArrowUp",
    down: (e) => e.key === "ArrowDown",
    left: (e) => e.key === "ArrowLeft",
    right: (e) => e.key === "ArrowRight",
  };
  const keys = Object.keys(keyMap).filter(k => !!mod[k]);
  if (keys.length === 0) return null;
  return (e) => keys.every(k => keyMap[k](e));
}

export function ron(el, type, handler, opts = {}) {
  if (!type || !handler) return () => {};
  // Outside, window, document → direct wiring
  const mod = opts.mod || {};
  const keyFilter = _buildKeyFilter(mod);
  const wrap = (e) => {
    if (mod.prevent) try { e.preventDefault(); } catch {}
    if (mod.stop) try { e.stopPropagation(); } catch {}
    if (mod.stopImmediate) try { e.stopImmediatePropagation(); } catch {}
    handler.call(el, e);
  };

  if (mod.window || mod.document || mod.capture || mod.once || mod.passive === true) {
    const target = mod.window ? window : (mod.document ? document : el);
    const options = { capture: !!mod.capture, once: !!mod.once, passive: !!mod.passive };
    const fn = (e) => {
      if (mod.self && e.target !== el) return;
      if (keyFilter && !keyFilter(e)) return;
      if (mod.outside) {
        if (el.contains(e.target)) return;
      }
      wrap(e);
    };
    target.addEventListener(type, fn, options);
    const off = () => { try { target.removeEventListener(type, fn, options); } catch {} };
    trackDispose(el, off);
    return off;
  }

  // Default: delegated
  const rec = {
    mod, keyFilter,
    invoke(e) {
      if (mod.outside) { if (el.contains(e.target)) return; }
      wrap(e);
      if (mod.once) off && off();
    }
  };
  const off = _addDelegated(el, type, rec);
  trackDispose(el, off);
  return off;
}
registerDirective("on", () => ({
  mount(el, value, args) {
    const arg = args.arg || "click";
    if (value && typeof value === "object" && !("set" in value) && !("call" in value)) {
      const offs = [];
      for (const evt in value) offs.push(ron(el, evt, value[evt], args));
      return () => offs.forEach((f) => f());
    }
    return ron(el, arg, value, args);
  }
}));

// ---- r-bind (attributes/props/text/class/style; escape by default) ----
function setClassList(el, v) {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const k in v) {
      if (v[k]) el.classList.add(k); else el.classList.remove(k);
    }
    return;
  }
  const list = Array.isArray(v) ? v : String(v || "").split(/\s+/g).filter(Boolean);
  el.className = list.join(" ");
}
function setStyle(el, v) {
  if (!v) { el.removeAttribute("style"); return; }
  if (typeof v === "string") { el.setAttribute("style", v); return; }
  for (const k in v) {
    const val = v[k];
    if (val == null || val === false) el.style.removeProperty(k);
    else el.style.setProperty(k, String(val));
  }
}
export function htmlUnsafe(html) { return { __htmlUnsafe: true, html: String(html) }; }

export function rbind(el, key, src) {
  const get = toGetter(src);
  const stop = effect(() => {
    const v = get();
    if (key === "text" || key === "textContent") {
      el.textContent = v == null ? "" : String(v);
      return;
    }
    if (key === "html" || key === "innerHTML") {
      if (v && v.__htmlUnsafe === true) el.innerHTML = v.html; else el.textContent = v == null ? "" : escapeHtml(String(v));
      return;
    }
    if (key === "class" || key === "className") { setClassList(el, v); return; }
    if (key === "style") { setStyle(el, v); return; }
    // attributes vs props
    if (key in el) {
      try { el[key] = v; } catch { if (v == null) el.removeAttribute(key); else el.setAttribute(key, String(v)); }
    } else {
      if (v == null || v === false) el.removeAttribute(key);
      else el.setAttribute(key, String(v === true ? "" : v));
    }
  });
  trackDispose(el, stop);
}
registerDirective("bind", () => ({
  mount(el, v, args) {
    const key = args.arg || "textContent";
    return rbind(el, key, v);
  }
}));

// ---- router helpers: link / prefetch (non‑intrusive) ----
export function rlink(el, router, path, opts = {}) {
  const href = String(path || "/");
  const on = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (el.target && el.target !== "_self") return;
    e.preventDefault();
    router && router.navigate && router.navigate(href, { replace: !!opts.replace });
  };
  el.addEventListener("click", on);
  trackDispose(el, () => el.removeEventListener("click", on));
}
export function rprefetch(el, router, path, policy = "hover") {
  if (!router || !router.prefetch) return;
  const href = String(path || "/");
  const doPrefetch = () => router.prefetch(href).catch(noop);
  const cancel = () => { /* optional: router.abortPrefetch && router.abortPrefetch(href) */ };
  if (policy === "immediate") {
    _schedule(doPrefetch);
  } else if (policy === "hover") {
    el.addEventListener("mouseenter", doPrefetch, { passive: true });
    el.addEventListener("focus", doPrefetch, { passive: true });
    el.addEventListener("mouseleave", cancel, { passive: true });
    el.addEventListener("blur", cancel, { passive: true });
    trackDispose(el, () => {
      el.removeEventListener("mouseenter", doPrefetch);
      el.removeEventListener("focus", doPrefetch);
      el.removeEventListener("mouseleave", cancel);
      el.removeEventListener("blur", cancel);
    });
  } else if (policy === "visible" && "IntersectionObserver" in _g) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          doPrefetch();
          io.unobserve(el);
        }
      });
    }, { rootMargin: "128px", threshold: 0 });
    _schedule(() => io.observe(el));
    trackDispose(el, () => io.disconnect());
  }
}
registerDirective("link", () => ({
  mount(el, value, { router, mod }) {
    return rlink(el, router, value, { replace: !!mod.replace });
  }
}));
registerDirective("prefetch", () => ({
  mount(el, _v, { mod, router }) {
    const policy = _v || (mod.immediate ? "immediate" : (mod.visible ? "visible" : "hover"));
    return rprefetch(el, router, el.getAttribute("href") || _v, policy);
  }
}));

// ───────────────────────────────────────────────────────────────────────────────
// compile helper (UPDATED) – registry first, keeps legacy exports too
// ───────────────────────────────────────────────────────────────────────────────
export function compile(root, ctx = {}, router = null) {
  return applyDirectivesTree(root, ctx, { router });
}

// ───────────────────────────────────────────────────────────────────────────────
// Back‑compat named exports (keep public behavior stable)
// ───────────────────────────────────────────────────────────────────────────────
export { rif as rifLegacy, rshow as rshowLegacy, rmodel as rmodelLegacy, rlist as rlistLegacy };


```

4. compile-all.js: resources/assets/js/reactive/libs/compile-all.js

```js
 /**
 * /resources/assets/js/reactive/libs/compile-all.js  (CONSOLIDATED)
 * Mounts advanced directives first, then delegates to the Directive Registry.
 * Back‑compat: re-exports legacy helpers.
 */
"use strict";

import { compile as compileDirectives, hasDirective, rif as rifLegacy, rshow as rshowLegacy, rmodel as rmodelLegacy, rlist as rlistLegacy } from "./directives.js";

import { rtransition, rportal, rintersect, rresize, rdefer, ridle, rhotkey, rscroll, rsuspense } from "./directives-extra.js";

import { ron as ronLegacy, rbind as rbindLegacy, disposeOnBind } from "./directives-on-bind.js";
import { attachPageTransitions } from "./with-transitions.js";
import { ranimate } from "./directives-animate.js";

function mountAdvanced(root, ctx) {
    const disposers = [];
    const ADV_SEL = ["[r-transition]", "[r-portal]", "[r-intersect]", "[r-resize]", "[r-defer]", "[r-idle]", "[r-hotkey]", "[r-scroll]", "[r-suspense]", "[r-animate]", "[r-animate\\:enter]", "[r-animate\\:leave]"].join(",");

    const candidates = [];
    if (root.nodeType === 1) {
        const el = /** @type {Element} */ (root);
        if (el.matches && el.matches(ADV_SEL)) candidates.push(el);
    }
    if (root.querySelectorAll) candidates.push(...root.querySelectorAll(ADV_SEL));

    for (const el of candidates) {
        if (el.hasAttribute("r-transition")) {
            const preset = el.getAttribute("r-transition");
            const off = rtransition(el, preset);
            el.removeAttribute("r-transition");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-animate") || el.hasAttribute("r-animate:enter") || el.hasAttribute("r-animate:leave")) {
            const off = ranimate(el);
            ["r-animate", "r-animate:enter", "r-animate:leave"].forEach((a) => el.removeAttribute(a));
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-portal")) {
            const sel = el.getAttribute("r-portal");
            const off = rportal(el, sel);
            el.removeAttribute("r-portal");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-intersect")) {
            const key = el.getAttribute("r-intersect");
            const handler = ctx ? ctx[key] : null;
            const off = rintersect(el, handler);
            el.removeAttribute("r-intersect");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-resize")) {
            const key = el.getAttribute("r-resize");
            const handler = ctx ? ctx[key] : null;
            const off = rresize(el, handler);
            el.removeAttribute("r-resize");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-defer")) {
            const ms = el.getAttribute("r-defer");
            const off = rdefer(el, ms);
            el.removeAttribute("r-defer");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-idle")) {
            const off = ridle(el);
            el.removeAttribute("r-idle");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-hotkey")) {
            const spec = el.getAttribute("r-hotkey");
            const off = rhotkey(el, spec, ctx);
            el.removeAttribute("r-hotkey");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-scroll")) {
            const spec = el.getAttribute("r-scroll");
            const off = rscroll(el, spec);
            el.removeAttribute("r-scroll");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-suspense")) {
            const key = el.getAttribute("r-suspense");
            const src = ctx ? ctx[key] : null;
            const off = rsuspense(el, src);
            el.removeAttribute("r-suspense");
            if (typeof off === "function") disposers.push(off);
        }
    }
    return disposers;
}

export function compileAll(root, ctx = {}, router = null) {
    if (!root || (root.nodeType !== 1 && root.nodeType !== 11)) return () => {};

    const advDisposers = mountAdvanced(root, ctx);
    const unbindRegistry = compileDirectives(root, ctx, router);

    // Auto-attach router page transitions once per root
    let offTransitions = null;
    if (router && root && !root.__rnr_page_transitions__) {
        root.__rnr_page_transitions__ = true;
        const outlet = root.querySelector?.("[data-router-outlet]") || root;
        offTransitions = attachPageTransitions(router, outlet);
    }

    const needLegacyOn = !hasDirective("on");
    const needLegacyBind = !hasDirective("bind");
    if ((needLegacyOn || needLegacyBind) && root.querySelectorAll) {
        const extras = root.querySelectorAll("[r-on],[r-on\\:*],[r-bind],[r-bind\\:*]");
        for (const el of extras) {
            for (const attr of Array.from(el.attributes)) {
                if (needLegacyOn && attr.name === "r-on") {
                    const ref = ctx ? ctx[attr.value] : null;
                    if (ref && typeof ref === "object") {
                        for (const evt in ref) ronLegacy(el, evt, ref[evt]);
                    } else if (typeof ref === "function") {
                        ronLegacy(el, "click", ref);
                    }
                    el.removeAttribute(attr.name);
                } else if (needLegacyOn && attr.name.startsWith("r-on:")) {
                    const evt = attr.name.slice(5);
                    const ref = ctx ? ctx[attr.value] : null;
                    ronLegacy(el, evt, ref);
                    el.removeAttribute(attr.name);
                } else if (needLegacyBind && attr.name === "r-bind") {
                    const src = ctx ? ctx[attr.value] : null;
                    rbindLegacy(el, "textContent", src);
                    el.removeAttribute(attr.name);
                } else if (needLegacyBind && attr.name.startsWith("r-bind:")) {
                    const key = attr.name.slice(7);
                    const src = ctx ? ctx[attr.value] : null;
                    rbindLegacy(el, key, src);
                    el.removeAttribute(attr.name);
                }
            }
        }
    }

    return function unbindAll() {
        try {
            unbindRegistry && unbindRegistry();
        } catch {}
        for (let i = 0; i < advDisposers.length; i++) {
            try {
                advDisposers[i]();
            } catch {}
        }
        try {
            offTransitions && offTransitions();
        } catch {}
        try {
            disposeOnBind && disposeOnBind(root);
        } catch {}
    };
}

export const rif = rifLegacy;
export const rshow = rshowLegacy;
export const rmodel = rmodelLegacy;
export const rlist = rlistLegacy;

export default compileAll;

```

5. router.js: resources/assets/js/reactive/router/router.js

```js
 // NEW
/* eslint-env browser */
"use strict";

// resources/assets/js/reactive/router/router.js

/**
 * /router – public surface
 * Zero-deps, build-free. ESM + tiny IIFE friendly.
 */

export { createRouter } from './createRouter.js';          // NEW
export { navigate, preload } from './history.js';          // NEW
export { Link } from './link.js';                          // NEW
export { useRoute, useParams, useQuery } from './signals.js'; // NEW

// Optional extras (kept tiny)
export { withTransitions } from './with-transitions.js';   // NEW
export * as ssr from './ssr.js';                           // NEW

// Internal helpers
export { _installRouteSig, _installNav } from './history.js';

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

1. resources/assets/js/reactive/libs/reactivity.js
2. resources/assets/js/reactive/libs/directives-on-bind.js
3. resources/assets/js/reactive/libs/directives.js
4. resources/assets/js/reactive/libs/compile-all.js
5. resources/assets/js/reactive/router/router.js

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

