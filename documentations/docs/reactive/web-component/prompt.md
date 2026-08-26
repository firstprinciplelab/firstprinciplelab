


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
  `resources/assets/js/reactive/component/webComponent.js`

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

**Module name:** `Rawnode Reactive Create Component`
**Module path:** `resources/assets/js/reactive/component/webComponent.js`
**Source code:** (provided below)

```js
"use strict";


// resources/assets/js/reactive/component/webComponent.js

import { createComponent } from "./createComponent.js";
import { styleScope } from "./styleScope.js";

/**
 * RawNode Reactive Web Components
 *
 * Goals:
 * - Wrap RawNode Reactive components (createComponent factories or definitions) into Custom Elements.
 * - Optional Blade view renderer powered by core/ViewLoader + core/Engine (VanillaBlade-like).
 * - Zero deps, SSR-safe: no DOM access until connectedCallback.
 */

const G = typeof globalThis !== "undefined" ? globalThis : {};
const REGISTRY = G.__RAWNODE_WEB_COMPONENTS__ || (G.__RAWNODE_WEB_COMPONENTS__ = new Map());

// ─────────────────────────────────────────────────────────────────────────────
// DevTools + perf helpers (zero-dep)
// ─────────────────────────────────────────────────────────────────────────────

const WC_DEVTOOLS_KEY = Symbol.for("RawNodeReactive.__WebComponentDevTools__");

function perfNow() {
  try {
    const p = G.performance;
    if (p && typeof p.now === "function") return p.now();
  } catch {}
  return Date.now();
}

function getWcDevTools() {
  const g = G;
  if (g[WC_DEVTOOLS_KEY]) return g[WC_DEVTOOLS_KEY];

  /** @type {Map<HTMLElement, any>} */
  const instances = new Map();

  function emit(type, detail) {
    try {
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        window.dispatchEvent(new CustomEvent("rnr:wc:devtools", { detail: { type, ...detail } }));
      }
    } catch {}
  }

  const api = {
    instances,

    /** Register or refresh metadata for an element instance. */
    register(el, meta = {}) {
      if (!el) return null;
      const rec = instances.get(el) || {
        id: "wc_" + Math.random().toString(36).slice(2),
        tag: el.tagName ? el.tagName.toLowerCase() : "",
        createdAt: Date.now(),
        mountCount: 0,
        updateCount: 0,
        renderCount: 0,
        lastUpdateMs: 0,
        lastRenderMs: 0,
        lastUpdatedAt: 0,
        lastRenderedAt: 0,
        props: {},
        state: null,
        mode: "component",
      };
      Object.assign(rec, meta || {});
      instances.set(el, rec);
      emit("register", { rec });
      return rec.id;
    },

    update(el, patch = {}) {
      const rec = instances.get(el);
      if (!rec) return;
      Object.assign(rec, patch || {});
      emit("update", { rec });
    },

    unregister(el) {
      const rec = instances.get(el);
      if (!rec) return;
      instances.delete(el);
      emit("unregister", { rec });
    },

    snapshot() {
      return Array.from(instances.values()).map((r) => ({ ...r }));
    },
  };

  g[WC_DEVTOOLS_KEY] = api;
  return api;
}

function safeJsonParse(text, fallback = null) {
  if (text == null) return fallback;
  try { return JSON.parse(String(text)); } catch { return fallback; }
}

/**
 * SSR payload reader (used for SSR islands + hydration).
 * Expected markup:
 *   <rn-foo data-rnr-ssr>
 *     ...server-rendered html...
 *     <script type="application/json" data-rnr-props>{"props":{...},"state":{...}}</script>
 *   </rn-foo>
 */
function readSSRPayload(host, { consume = true } = {}) {
  if (!host || typeof host.querySelector !== "function") return null;
  const node = host.querySelector(
    'script[type="application/json"][data-rnr-props], template[data-rnr-props]'
  );
  if (!node) return null;

  const raw = node.tagName === "TEMPLATE" ? node.innerHTML || node.textContent : node.textContent;
  const parsed = safeJsonParse(raw, null);
  if (!parsed || typeof parsed !== "object") {
    if (consume) { try { node.remove(); } catch {} }
    return null;
  }

  const props = parsed.props && typeof parsed.props === "object" ? parsed.props : (parsed.props === undefined ? parsed : null);
  const state = parsed.state && typeof parsed.state === "object" ? parsed.state : null;
  const hydrate = parsed.hydrate === true;

  if (consume) { try { node.remove(); } catch {} }
  return { props: props || null, state, hydrate };
}

function hasMeaningfulChildren(node, { ignoreJsonScripts = true } = {}) {
  if (!node) return false;
  const children = node.childNodes ? Array.from(node.childNodes) : [];
  for (let i = 0; i < children.length; i++) {
    const c = children[i];
    if (!c) continue;
    if (c.nodeType === 8) continue; // comment
    if (c.nodeType === 3) {
      if (String(c.textContent || "").trim()) return true;
      continue;
    }
    if (c.nodeType === 1) {
      const el = /** @type {Element} */ (c);
      if (
        ignoreJsonScripts &&
        el.tagName === "SCRIPT" &&
        el.getAttribute("type") === "application/json" &&
        (el.hasAttribute("data-rnr-props") || el.hasAttribute("data-rnr-state"))
      ) {
        continue;
      }
      return true;
    }
  }
  return false;
}

function hasDOM() {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function toKebab(str) {
  return String(str)
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();
}

function isCustomElementTag(tag) {
  // Custom elements MUST contain a dash.
  return typeof tag === "string" && tag.includes("-");
}

function upgradeProperty(el, prop) {
  if (!el) return;
  if (Object.prototype.hasOwnProperty.call(el, prop)) {
    const value = el[prop];
    try { delete el[prop]; } catch {}
    el[prop] = value;
  }
}

function normalizeShadowOption(shadow) {
  if (shadow === false) return { enabled: false, mode: null, delegatesFocus: false };
  if (shadow === true || shadow == null) return { enabled: true, mode: "open", delegatesFocus: false };
  if (typeof shadow === "object") {
    return {
      enabled: true,
      mode: shadow.mode === "closed" ? "closed" : "open",
      delegatesFocus: !!shadow.delegatesFocus,
    };
  }
  return { enabled: true, mode: "open", delegatesFocus: false };
}

function normalizePropDef(key, raw) {
  // Short forms:
  //   props: ['foo', 'bar']
  //   props: { count: Number, enabled: Boolean }
  //   props: { user: 'json' }
  // Long form:
  //   props: { count: { type:Number, default:0, reflect:true, attr:'count' } }
  if (raw == null) return { type: "any" };
  if (raw === String || raw === Number || raw === Boolean || raw === Object || raw === Array) return { type: raw };
  if (typeof raw === "function") return { type: raw };
  if (typeof raw === "string") return { type: raw };
  if (typeof raw === "object") {
    const out = Object.assign({ type: "any" }, raw);
    if (!out.attr && out.attribute) out.attr = out.attribute;
    if (!out.attr && out.reflect === true) out.attr = toKebab(key);
    return out;
  }
  return { type: "any" };
}

function normalizePropsSchema(schema) {
  /** @type {Record<string, any>} */
  const propDefs = Object.create(null);
  /** @type {Record<string, string>} */
  const attrToProp = Object.create(null);
  /** @type {Record<string, string>} */
  const propToAttr = Object.create(null);

  if (Array.isArray(schema)) {
    for (let i = 0; i < schema.length; i++) {
      const key = String(schema[i]);
      const def = normalizePropDef(key, String);
      propDefs[key] = def;
      const attr = def.attr || toKebab(key);
      attrToProp[attr] = key;
      propToAttr[key] = attr;
    }
    return { propDefs, attrToProp, propToAttr };
  }

  if (schema && typeof schema === "object") {
    for (const key in schema) {
      const def = normalizePropDef(key, schema[key]);
      propDefs[key] = def;
      const attr = def.attr || toKebab(key);
      attrToProp[attr] = key;
      propToAttr[key] = attr;
    }
  }

  return { propDefs, attrToProp, propToAttr };
}

function parseAttributeValue(raw, def) {
  if (typeof def.parse === "function") {
    try { return def.parse(raw); } catch { return def.default; }
  }

  const t = def.type;
  if (t === Boolean || t === "boolean") return raw !== null;

  if (raw === null || raw === undefined) return def.default;

  if (t === Number || t === "number") {
    const n = Number(raw);
    return Number.isFinite(n) ? n : def.default;
  }

  if (t === Object || t === Array || t === "json") {
    try { return JSON.parse(String(raw)); } catch { return def.default; }
  }

  // default: string/any
  return String(raw);
}

function serializeAttributeValue(value, def) {
  if (typeof def.serialize === "function") {
    try { return def.serialize(value); } catch { return null; }
  }

  const t = def.type;
  if (t === Boolean || t === "boolean") return value ? "" : null;
  if (value === null || value === undefined) return null;

  if (t === Object || t === Array || t === "json") {
    try { return JSON.stringify(value); } catch { return null; }
  }

  return String(value);
}

function buildEmitter(host) {
  return function emit(type, detail, init = {}) {
    try {
      host.dispatchEvent(
        new CustomEvent(String(type), {
          detail,
          bubbles: init.bubbles !== false,
          composed: init.composed !== false,
          cancelable: !!init.cancelable,
        })
      );
    } catch {}
  };
}

function takeLightDomSlots(host, { preserveLightDom = false } = {}) {
  /** @type {Record<string, Node[]>} */
  const buckets = Object.create(null);

  if (!host) return Object.create(null);

  const nodes = Array.from(host.childNodes);
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    // ignore empty whitespace nodes by default
    if (n.nodeType === 3 && String(n.textContent || "").trim() === "") continue;

    let name = "default";
    if (n.nodeType === 1) {
      const attr = /** @type {Element} */ (n).getAttribute("slot");
      if (attr) name = attr;
    }
    if (!buckets[name]) buckets[name] = [];
    buckets[name].push(n);
  }

  if (!preserveLightDom) {
    for (let i = 0; i < nodes.length; i++) {
      try { host.removeChild(nodes[i]); } catch {}
    }
  }

  /** @type {Record<string, ()=>Node[]>} */
  const out = Object.create(null);
  for (const k in buckets) {
    const arr = buckets[k];
    out[k] = () => arr;
  }
  return out;
}

let _compileAll = null;
async function getCompileAll() {
  if (_compileAll) return _compileAll;
  const mod = await import("../libs/compile-all.js");
  _compileAll = mod.compileAll;
  return _compileAll;
}

let _createLiveDomAdapter = null;
async function getLiveDomAdapterFactory() {
  if (_createLiveDomAdapter) return _createLiveDomAdapter;
  const mod = await import("../libs/liveDomAdapter.js");
  _createLiveDomAdapter = mod.createLiveDomAdapter;
  return _createLiveDomAdapter;
}

const ENGINE_KEY = Symbol.for("RawNodeReactive.__BladeEngine__");
async function getBladeEngine(config = {}) {
  if (G[ENGINE_KEY]) return G[ENGINE_KEY];
  const mod = await import("../core/Engine.js");
  const Engine = mod.VanillaBlade || mod.default || mod.Engine;
  if (!Engine) throw new Error("[webComponent] Could not import Blade engine from ../core/Engine.js");
  G[ENGINE_KEY] = new Engine(config);
  return G[ENGINE_KEY];
}

async function loadBladeView(viewName) {
  const mod = await import("../core/ViewLoader.js");
  if (typeof mod.loadView !== "function") throw new Error("[webComponent] ViewLoader.loadView missing");
  return mod.loadView(viewName);
}

/**
 * Define a Custom Element powered by RawNode Reactive.
 *
 * @param {string} tag
 * @param {any} componentOrDefinition - createComponent() factory, or a component definition object.
 * @param {object} [options]
 * @param {object|Array<string>} [options.props]
 * @param {boolean|{mode?:'open'|'closed',delegatesFocus?:boolean}} [options.shadow]
 * @param {'native'|'manual'} [options.slots] - default: 'native' when shadow enabled, else 'manual'
 * @param {boolean} [options.compileSlots] - compile directives in light DOM slot content
 * @param {string|(()=>string)} [options.style] - CSS string (scoped via styleScope)
 * @param {string} [options.view] - If set, renders a Blade view from resources/views/* (via ViewLoader)
 * @param {'microtask'|'raf'|'idle'} [options.schedule] - used for LiveDOM morphing (Blade view mode)
 * @param {any} [options.engine] - optional engine instance (Blade view mode)
 */
export function defineWebComponent(tag, componentOrDefinition, options = {}) {
  if (!hasDOM()) {
    // SSR-safe no-op.
    return null;
  }
  if (!isCustomElementTag(tag)) throw new Error(`[webComponent] "${tag}" is not a valid custom element tag (must include a dash)`);
  if (typeof customElements === "undefined") throw new Error("[webComponent] customElements is not available in this environment");

  // Already defined? return existing.
  const existing = customElements.get(tag);
  if (existing) return existing;

  const ElementClass = createWebComponentClass(tag, componentOrDefinition, options);
  customElements.define(tag, ElementClass);
  try { REGISTRY.set(tag, ElementClass); } catch {}
  return ElementClass;
}

/** Convenience for Blade view custom elements. */
export function defineBladeComponent(tag, viewName, options = {}) {
  return defineWebComponent(tag, null, Object.assign({}, options, { view: viewName }));
}

/** Bulk define: { 'rn-foo': FooComp, 'rn-bar': {template(){...}} } */
export function defineWebComponents(map, commonOptions = {}) {
  if (!map || typeof map !== "object") return;
  for (const tag in map) defineWebComponent(tag, map[tag], commonOptions);
}

export function getWebComponent(tag) {
  if (typeof customElements !== "undefined") return customElements.get(tag) || null;
  return REGISTRY.get(tag) || null;
}

/**
 * Eagerly upgrade + hydrate SSR-rendered RawNode Reactive Web Components already in the DOM.
 *
 * Primary use-case: **streaming HTML** (or any incremental DOM injection)
 * where you want deterministic upgrade timing rather than waiting for the browser’s
 * upgrade queue.
 *
 * Typical usage:
 *   container.insertAdjacentHTML('beforeend', chunkHtml);
 *   hydrateWebComponents(container);
 *
 * Notes:
 * - By default we scan for `[data-rnr-ssr]` (what renderWebComponentToString emits).
 * - Upgrading triggers `connectedCallback()` immediately for already-connected nodes,
 *   which triggers our SSR hydrate-in-place path when SSR markers exist.
 *
 * @param {Document|Element|DocumentFragment|null|undefined} [root]
 * @param {{
 *   selector?: string,
 *   includeRoot?: boolean,
 *   batchSize?: number,
 *   waitForDefine?: boolean,
 *   timeoutMs?: number,
 * }} [options]
 * @returns {Promise<void>|void}
 */
export function hydrateWebComponents(root = (typeof document !== "undefined" ? document : null), options = {}) {
  if (!hasDOM()) return;
  if (!root) return;
  if (typeof customElements === "undefined" || typeof customElements.upgrade !== "function") return;

  const selector =
    typeof options.selector === "string" && options.selector
      ? options.selector
      : "[data-rnr-ssr]";

  const includeRoot = options.includeRoot !== false;

  const batchSize =
    Number.isFinite(options.batchSize) && options.batchSize > 0
      ? Math.floor(options.batchSize)
      : 64;

  const waitForDefine = options.waitForDefine === true;

  const timeoutMs =
    Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? Math.floor(options.timeoutMs)
      : 0;

  const scheduleMicrotask =
    typeof queueMicrotask === "function"
      ? queueMicrotask
      : (fn) => Promise.resolve().then(fn);

  /** @type {any[]} */
  const nodes = [];
  const base = /** @type {any} */ (root);

  // Include root itself if it matches
  try {
    if (includeRoot && base && base.nodeType === 1 && typeof base.matches === "function" && base.matches(selector)) {
      nodes.push(base);
    }
  } catch {}

  // Scan subtree
  try {
    if (base && typeof base.querySelectorAll === "function") {
      nodes.push(...base.querySelectorAll(selector));
    }
  } catch {}

  if (!nodes.length) return waitForDefine ? Promise.resolve() : undefined;

  // De-dupe (preserves first-seen order)
  const uniq = [];
  const seen = new Set();
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n || seen.has(n)) continue;
    seen.add(n);
    uniq.push(n);
  }

  const upgradeOne = (el) => {
    try {
      const tag = String(el.tagName || "").toLowerCase();
      if (!tag || tag.indexOf("-") === -1) return null;

      // Defined → upgrade synchronously now (deterministic).
      if (customElements.get(tag)) {
        try { customElements.upgrade(el); } catch {}
        return null;
      }

      // Not defined yet → best-effort: upgrade once it is.
      if (typeof customElements.whenDefined === "function") {
        const p = customElements.whenDefined(tag).then(() => {
          try { customElements.upgrade(el); } catch {}
        });
        if (timeoutMs > 0) return Promise.race([p, new Promise((r) => setTimeout(r, timeoutMs))]);
        return p;
      }
    } catch {}
    return null;
  };

  // Default: don't await definitions; chunk work to avoid long tasks.
  if (!waitForDefine) {
    let i = 0;
    const step = () => {
      const end = Math.min(i + batchSize, uniq.length);
      for (; i < end; i++) upgradeOne(uniq[i]);
      if (i < uniq.length) scheduleMicrotask(step);
    };
    step();
    return;
  }

  // Await mode: resolve once we've attempted to upgrade all discovered nodes.
  return (async () => {
    let i = 0;
    while (i < uniq.length) {
      const end = Math.min(i + batchSize, uniq.length);
      const jobs = [];
      for (; i < end; i++) {
        const p = upgradeOne(uniq[i]);
        if (p && typeof p.then === "function") jobs.push(p);
      }
      if (jobs.length) await Promise.allSettled(jobs);
      if (i < uniq.length) await Promise.resolve(); // yield
    }
  })();
}


/**
 * Built-in async boundary: <rn-suspense>
 *
 * Features:
 * - Can render a Blade view (view="...") or a dynamic module (module="...")
 * - Shows fallback content while awaiting
 * - If the renderer returns an AsyncIterable, progressively morphs streamed chunks
 * - Rebinds RawNode directives after each chunk (compileAll)
 */
export function defineSuspenseElement(tag = "rn-suspense", options = {}) {
  if (!hasDOM()) return null;
  if (!isCustomElementTag(tag)) throw new Error(`[webComponent] Suspense tag must contain a dash: ${tag}`);
  if (typeof HTMLElement === "undefined") throw new Error("[webComponent] HTMLElement is not available");

  // Avoid redefining
  try {
    if (typeof customElements !== "undefined" && customElements.get(tag)) return customElements.get(tag);
  } catch {}

  const shadowOpt = normalizeShadowOption(options.shadow === undefined ? false : options.shadow);
  const scheduleDefault = options.schedule || "microtask";
  const consumeSSR = options.consumeSSRProps !== false;
  const devtoolsEnabled = options.devtools !== false;

  class RawNodeSuspense extends HTMLElement {
    static get observedAttributes() {
      return ["view", "module", "export", "props", "schedule", "mode"];
    }

    constructor() {
      super();
      this.__rnrRoot = null;
      this.__rnrShadow = null;
      this.__rnrUnmount = null;
      this.__rnrToken = 0;
      this.__rnrUnbind = null;
      this.__rnrDevId = null;
      this.__rnrPerf = { renderCount: 0, lastRenderMs: 0, lastRenderedAt: 0 };
    }

    connectedCallback() {
      // Build root
      if (shadowOpt.enabled) {
        this.__rnrShadow = this.shadowRoot || this.attachShadow({ mode: shadowOpt.mode, delegatesFocus: shadowOpt.delegatesFocus });
        let root = this.__rnrShadow.querySelector("[data-rnr-root]");
        if (!root) {
          root = document.createElement("div");
          root.setAttribute("data-rnr-root", "");
          this.__rnrShadow.appendChild(root);
        }
        this.__rnrRoot = root;
      } else {
        this.__rnrRoot = this;
      }

      // DevTools register
      if (devtoolsEnabled) {
        try { this.__rnrDevId = getWcDevTools().register(this, { tag, mode: "suspense" }); } catch {}
      }

      this.__render();
    }

    disconnectedCallback() {
      this.__rnrToken++;
      try { this.__rnrUnbind && this.__rnrUnbind(); } catch {}
      this.__rnrUnbind = null;
      if (devtoolsEnabled) {
        try { getWcDevTools().unregister(this); } catch {}
        this.__rnrDevId = null;
      }
    }

    attributeChangedCallback() {
      this.__render();
    }

    __readProps() {
      // 1) explicit JSON attribute
      const attrRaw = this.getAttribute("props");
      const fromAttr = attrRaw ? safeJsonParse(attrRaw, null) : null;

      // 2) SSR payload script/template (same convention as web components)
      const ssr = readSSRPayload(this, { consume: consumeSSR });
      const fromSSR = ssr && ssr.props && typeof ssr.props === "object" ? ssr.props : null;

      const merged = Object.assign({}, fromAttr || {}, fromSSR || {});
      return merged;
    }

    __readFallback() {
      // Prefer an explicit fallback template
      const tpl = this.querySelector("template[data-fallback], template[slot=\"fallback\"]");
      if (tpl) {
        try {
          return tpl.content ? tpl.content.cloneNode(true) : document.createDocumentFragment();
        } catch {}
      }

      // Otherwise, use current DOM as fallback snapshot
      try {
        const frag = document.createDocumentFragment();
        const kids = Array.from(this.__rnrRoot.childNodes || []);
        for (let i = 0; i < kids.length; i++) frag.appendChild(kids[i].cloneNode(true));
        return frag;
      } catch {
        return null;
      }
    }

    async __render() {
      const root = this.__rnrRoot;
      if (!root) return;

      const my = ++this.__rnrToken;
      const scheduleMode = this.getAttribute("schedule") || scheduleDefault;
      const streamMode = this.getAttribute("mode") || "morph"; // "morph" | "append"

      const props = this.__readProps();
      const viewName = this.getAttribute("view");
      const moduleRef = this.getAttribute("module");
      const exportName = this.getAttribute("export") || "default";

      // fallback
      const fallback = this.__readFallback();
      try {
        if (fallback) {
          root.textContent = "";
          root.appendChild(fallback);
        }
      } catch {}

      try { this.dispatchEvent(new CustomEvent("rnr:suspense:pending", { detail: { view: viewName, module: moduleRef }, bubbles: false, composed: false })); } catch {}

      const t0 = perfNow();

      const compileAll = await getCompileAll();
      const createLiveDomAdapter = await getLiveDomAdapterFactory();
      const adapter = createLiveDomAdapter();

      // Helper: apply a "chunk" (string | Node | DocumentFragment)
      const applyChunk = async (chunk) => {
        if (my !== this.__rnrToken) return;

        if (chunk == null) chunk = "";

        if (streamMode === "append") {
          // Append HTML chunks progressively
          if (typeof chunk === "string") {
            try { root.insertAdjacentHTML("beforeend", chunk); } catch {}
          } else {
            try { root.appendChild(chunk.nodeType ? chunk : document.createTextNode(String(chunk))); } catch {}
          }
        } else {
          // Morph (childrenOnly)
          let frag;
          if (typeof chunk === "string") {
            const tpl = document.createElement("template");
            tpl.innerHTML = chunk;
            frag = tpl.content;
          } else if (chunk && chunk.nodeType) {
            frag = chunk.nodeType === 11 ? chunk : (() => { const f = document.createDocumentFragment(); f.appendChild(chunk); return f; })();
          } else {
            const tpl = document.createElement("template");
            tpl.innerHTML = String(chunk);
            frag = tpl.content;
          }

          try {
            await adapter.morph(root, frag, { morph: { childrenOnly: true }, schedule: scheduleMode });
          } catch {
            try {
              root.textContent = "";
              root.appendChild(frag);
            } catch {}
          }
        }

        // Rebind directives after each chunk
        try { this.__rnrUnbind && this.__rnrUnbind(); } catch {}
        try {
          const $emit = (name, detail) => {
            try { this.dispatchEvent(new CustomEvent(String(name), { detail, bubbles: false, composed: false })); } catch {}
          };
          this.__rnrUnbind = compileAll(root, Object.assign({ $host: this, $el: this, $emit }, props));
        } catch {}
      };

      // Resolve renderer
      let out;
      if (viewName) {
        const engine =
          options.engine && typeof options.engine === "object" && typeof options.engine._executeView === "function"
            ? options.engine
            : await getBladeEngine(options.engineConfig || {});
        const viewFn = await loadBladeView(String(viewName));
        const ctx = Object.assign({ $host: this, $el: this }, props);
        out = await engine._executeView(viewFn, ctx);
      } else if (moduleRef) {
        const mod = await import(/* @vite-ignore */ String(moduleRef));
        const fn = (mod && (mod[exportName] || mod.default || mod.render)) || null;
        if (typeof fn !== "function") throw new Error(`[rn-suspense] module '${moduleRef}' has no export '${exportName}'/default/render()`);
        out = fn({ props, host: this, el: this });
        if (out && typeof out.then === "function") out = await out;
      } else {
        out = "";
      }

      // Stream support
      if (out && typeof out === "object" && typeof out[Symbol.asyncIterator] === "function") {
        for await (const chunk of out) {
          if (my !== this.__rnrToken) return;
          await applyChunk(chunk);
        }
      } else {
        await applyChunk(out);
      }

      const dt = perfNow() - t0;
      this.__rnrPerf.renderCount++;
      this.__rnrPerf.lastRenderMs = dt;
      this.__rnrPerf.lastRenderedAt = Date.now();

      if (devtoolsEnabled) {
        try {
          getWcDevTools().update(this, {
            renderCount: this.__rnrPerf.renderCount,
            lastRenderMs: dt,
            lastRenderedAt: this.__rnrPerf.lastRenderedAt,
            props: Object.assign({}, props),
          });
        } catch {}
      }

      try { this.dispatchEvent(new CustomEvent("rnr:suspense:resolved", { detail: { ms: dt }, bubbles: false, composed: false })); } catch {}
    }
  }

  try {
    if (typeof customElements !== "undefined") customElements.define(tag, RawNodeSuspense);
    else REGISTRY.set(tag, RawNodeSuspense);
  } catch {}

  return RawNodeSuspense;
}

export function createWebComponentClass(tag, componentOrDefinition, options = {}) {
  if (!hasDOM()) return class {};
  if (typeof HTMLElement === "undefined") throw new Error("[webComponent] HTMLElement is not available");

  const shadowOpt = normalizeShadowOption(options.shadow);
  const slotMode = options.slots || (shadowOpt.enabled ? "native" : "manual");
  const compileSlots = options.compileSlots === true;

  // SSR islands / hydration
  //  - "auto" (default): hydrate when SSR markers/content exist
  //  - false: always client-render
  //  - "always": force hydrate (only use when you guarantee SSR markup exists)
  const hydrateMode =
    options.hydrate === false
      ? false
      : options.hydrate === "always"
      ? "always"
      : options.hydrate === "auto" || options.hydrate === true || options.hydrate == null
      ? "auto"
      : String(options.hydrate);

  const consumeSSRProps = options.consumeSSRProps !== false;

  // Devtools + perf
  const devtoolsEnabled = options.devtools !== false;

  // Form-associated element support
  const formAssociated = options.formAssociated === true;
  const formValueProp = typeof options.formValueProp === "string" ? options.formValueProp : "value";
  const formValueSerializer = typeof options.formValueSerializer === "function" ? options.formValueSerializer : null;

  const { propDefs, attrToProp, propToAttr } = normalizePropsSchema(options.props || {});
  const propKeys = Object.keys(propDefs);
  const observedAttributes = Object.keys(attrToProp);

  const isBlade = typeof options.view === "string" && options.view.length > 0;

  // Normalize component factory if this is a component-backed element.
  /** @type {any} */
  let factory = null;
  if (!isBlade) {
    if (componentOrDefinition && typeof componentOrDefinition.mount === "function") {
      factory = componentOrDefinition;
    } else if (componentOrDefinition && typeof componentOrDefinition === "object" && typeof componentOrDefinition.template === "function") {
      factory = createComponent(componentOrDefinition);
    } else {
      throw new TypeError(`[webComponent] defineWebComponent(${tag}) expects a createComponent() factory or a {template(ctx){...}} definition`);
    }
  }

  class RawNodeElement extends HTMLElement {
    static get observedAttributes() {
      return observedAttributes;
    }

    constructor() {
      super();

      /** @type {Record<string, any>} */
      this.__rnrProps = Object.create(null);
      /** @type {Record<string, any>} */
      this.__rnrPending = Object.create(null);

      this.__rnrMounted = false;
      this.__rnrAttrSync = false;
      this.__rnrUpdateQueued = false;

      this.__rnrShadow = null;
      this.__rnrRoot = null;

      // renderer state
      this.__rnrHandle = null; // createComponent handle
      this.__rnrBlade = null;  // { stop, unbind, data }

      // SSR / hydration payload (parsed from <script type="application/json" data-rnr-props>)
      this.__rnrSSR = null;
      this.__rnrHydrate = false;

      // Devtools/perf counters (cheap; used only when devtoolsEnabled)
      this.__rnrPerf = {
        mountCount: 0,
        updateCount: 0,
        renderCount: 0,
        lastUpdateMs: 0,
        lastRenderMs: 0,
        lastUpdatedAt: 0,
        lastRenderedAt: 0,
      };
      this.__rnrDevId = null;

      // Form-associated custom elements
      this.__rnrInternals = null;
      if (formAssociated && typeof this.attachInternals === "function") {
        try { this.__rnrInternals = this.attachInternals(); } catch {}
      }

      // userland convenience
      this.emit = buildEmitter(this);

      // Define props as real properties on the instance.
      for (let i = 0; i < propKeys.length; i++) {
        const key = propKeys[i];
        if (key in this) continue;
        Object.defineProperty(this, key, {
          configurable: true,
          enumerable: true,
          get: () => this.__getProp(key),
          set: (v) => this.__setProp(key, v, { from: "prop" }),
        });
      }
    }

    connectedCallback() {
      if (this.__rnrMounted) return;
      this.__rnrMounted = true;

      // Upgrade any pre-set properties
      for (let i = 0; i < propKeys.length; i++) upgradeProperty(this, propKeys[i]);

      // Build root
      // - Shadow DOM: use (or create) a single [data-rnr-root] container.
      //   If declarative shadow DOM already produced content, we wrap it to preserve SSR markup.
      if (shadowOpt.enabled) {
        // closed shadowRoot: keep private reference
        this.__rnrShadow = this.shadowRoot || this.attachShadow({ mode: shadowOpt.mode, delegatesFocus: shadowOpt.delegatesFocus });

        let root = this.__rnrShadow.querySelector("[data-rnr-root]");
        if (!root) {
          root = document.createElement("div");
          root.setAttribute("data-rnr-root", "");

          // SSR: if the shadow root already has content (declarative shadow DOM),
          // move it into our canonical root container.
          try {
            const existing = Array.from(this.__rnrShadow.childNodes);
            for (let i = 0; i < existing.length; i++) {
              const n = existing[i];
              if (n === root) continue;
              root.appendChild(n);
            }
          } catch {}

          this.__rnrShadow.appendChild(root);
        }
        this.__rnrRoot = root;
      } else {
        this.__rnrRoot = this;
      }

      // Apply style (optional)
      if (options.style) {
        const css = typeof options.style === "function" ? String(options.style()) : String(options.style);

        // styleScope can't mount into a closed shadowRoot (host.shadowRoot is null)
        if (shadowOpt.enabled && shadowOpt.mode === "closed") {
          try {
            const style = document.createElement("style");
            style.textContent = css;
            this.__rnrShadow && this.__rnrShadow.appendChild(style);
          } catch {}
        } else {
          try {
            const scope = styleScope(css, { mode: shadowOpt.enabled ? "shadow" : "attr", name: tag });
            scope.mount(this, { shadow: { open: true } });
          } catch {}
        }
      }

      // Initial props from defaults + attributes + any pre-set property values.
      const initial = this.__collectInitialProps();

      // Decide SSR hydration (SSR islands) after reading SSR payload.
      this.__rnrHydrate = this.__shouldHydrate();

      // Mount renderer
      if (isBlade) {
        this.__mountBlade(initial);
      } else {
        this.__mountComponent(factory, initial, slotMode);
      }

      // Form-associated sync (initial)
      try { this.__syncFormValue(); } catch {}

      // DevTools register
      if (devtoolsEnabled) {
        try {
          const dt = getWcDevTools();
          this.__rnrPerf.mountCount++;
          this.__rnrDevId = dt.register(this, {
            tag,
            mode: isBlade ? "blade" : "component",
            mountCount: this.__rnrPerf.mountCount,
            props: Object.assign({}, initial),
            state: this.__rnrSSR && this.__rnrSSR.state ? this.__rnrSSR.state : null,
          });
        } catch {}
      }

      try { this.dispatchEvent(new CustomEvent("rnr:connected", { detail: { tag }, bubbles: false, composed: false })); } catch {}
    }

    disconnectedCallback() {
      this.__rnrMounted = false;
      this.__rnrUpdateQueued = false;

      // Unmount component-backed renderer
      try {
        if (this.__rnrHandle && typeof this.__rnrHandle.unmount === "function") {
          this.__rnrHandle.unmount();
        }
      } catch {}
      this.__rnrHandle = null;

      // Unmount Blade-backed renderer
      try {
        if (this.__rnrBlade) {
          try { this.__rnrBlade.stop && this.__rnrBlade.stop(); } catch {}
          try { this.__rnrBlade.unbind && this.__rnrBlade.unbind(); } catch {}
          try { this.__rnrBlade.unbindSlots && this.__rnrBlade.unbindSlots(); } catch {}
        }
      } catch {}
      this.__rnrBlade = null;

      // DevTools unregister
      if (devtoolsEnabled) {
        try { getWcDevTools().unregister(this); } catch {}
        this.__rnrDevId = null;
      }

      try { this.dispatchEvent(new CustomEvent("rnr:disconnected", { bubbles: false, composed: false })); } catch {}
    }

    attributeChangedCallback(name, oldValue, newValue) {
      if (this.__rnrAttrSync) return;
      if (oldValue === newValue) return;

      const prop = attrToProp[name];
      if (!prop) return;

      const def = propDefs[prop] || {};
      const parsed = parseAttributeValue(newValue, def);
      this.__setProp(prop, parsed, { from: "attr", reflect: false });
    }

    __getProp(key) {
      // Blade renderer keeps the reactive props bag inside __rnrBlade.data.
      if (this.__rnrBlade && this.__rnrBlade.data) return this.__rnrBlade.data[key];
      if (this.__rnrProps) return this.__rnrProps[key];
      return undefined;
    }

    __setProp(key, value, { from = "prop", reflect = true } = {}) {
      // If we aren't connected yet, stash in pending.
      if (!this.__rnrMounted) {
        this.__rnrPending[key] = value;
        if (reflect) this.__reflectPropToAttr(key, value);
        return;
      }

      // Blade: write straight into reactive data.
      if (this.__rnrBlade && this.__rnrBlade.data) {
        try { this.__rnrBlade.data[key] = value; } catch {}
        if (reflect && from !== "attr") this.__reflectPropToAttr(key, value);
        try { this.__syncFormValue(key); } catch {}
        return;
      }

      // Component: stage into props bag + schedule update.
      this.__rnrProps[key] = value;
      if (reflect && from !== "attr") this.__reflectPropToAttr(key, value);
      try { this.__syncFormValue(key); } catch {}
      this.__queueUpdate();
    }

    __reflectPropToAttr(key, value) {
      const def = propDefs[key];
      if (!def || def.reflect !== true) return;
      const attr = propToAttr[key] || toKebab(key);
      const next = serializeAttributeValue(value, def);

      try {
        this.__rnrAttrSync = true;
        if (next === null) {
          if (this.hasAttribute(attr)) this.removeAttribute(attr);
        } else {
          if (this.getAttribute(attr) !== next) this.setAttribute(attr, next);
        }
      } catch {}
      finally {
        this.__rnrAttrSync = false;
      }
    }

    __collectInitialProps() {
      /** @type {Record<string, any>} */
      const out = Object.create(null);

      // defaults
      for (let i = 0; i < propKeys.length; i++) {
        const k = propKeys[i];
        const def = propDefs[k] || {};
        if (def.default !== undefined) out[k] = typeof def.default === "function" ? def.default() : def.default;
      }

      // attributes
      for (let i = 0; i < observedAttributes.length; i++) {
        const attr = observedAttributes[i];
        const prop = attrToProp[attr];
        const def = propDefs[prop] || {};
        const raw = this.getAttribute(attr);

        // For boolean, presence means true.
        if ((def.type === Boolean || def.type === "boolean") && this.hasAttribute(attr)) {
          out[prop] = true;
        } else if (raw !== null) {
          out[prop] = parseAttributeValue(raw, def);
        }
      }

      // SSR payload (script/template) overrides defaults/attrs.
      // This is what enables "SSR islands": server can embed initial props/state.
      try {
        const ssr = readSSRPayload(this, { consume: consumeSSRProps });
        this.__rnrSSR = ssr;
        if (ssr && ssr.props && typeof ssr.props === "object") {
          Object.assign(out, ssr.props);
        }
      } catch {
        this.__rnrSSR = null;
      }

      // pending explicit properties override
      for (const k in this.__rnrPending) out[k] = this.__rnrPending[k];
      this.__rnrPending = Object.create(null);

      return out;
    }

    __shouldHydrate() {
      // Force off
      if (hydrateMode === false) return false;
      // Force on (advanced)
      if (hydrateMode === "always") return true;

      // Auto: explicit SSR markers win
      try {
        if (this.__rnrSSR && this.__rnrSSR.hydrate === true) return true;
        if (this.hasAttribute("data-rnr-ssr")) return true;
        if (this.hasAttribute("data-rnr-hydrate") || this.hasAttribute("data-rnr-hydrated")) return true;
      } catch {}

      // Auto: treat existing meaningful children as SSR markup
      return hasMeaningfulChildren(this.__rnrRoot, { ignoreJsonScripts: true });
    }

    __syncFormValue(changedKey) {
      if (!formAssociated || !this.__rnrInternals) return;
      if (changedKey && changedKey !== formValueProp) return;

      let value = this.__getProp(formValueProp);
      if (formValueSerializer) {
        try { value = formValueSerializer(value, this); } catch {}
      } else {
        if (value == null) value = null;
        else if (typeof value === "string") value = value;
        else if (typeof value === "number" || typeof value === "boolean") value = String(value);
        else {
          try { value = JSON.stringify(value); } catch { value = String(value); }
        }
      }

      try { this.__rnrInternals.setFormValue(value); } catch {}
    }

    // Form-associated callbacks (native custom element forms)
    formAssociatedCallback(form) {
      try { this.__rnrForm = form || null; } catch {}
    }

    formDisabledCallback(disabled) {
      try {
        if (disabled) this.setAttribute("disabled", "");
        else this.removeAttribute("disabled");
      } catch {}
    }

    formResetCallback() {
      // Reset value prop to its default if defined
      const def = propDefs[formValueProp] || {};
      const dv = def.default !== undefined ? (typeof def.default === "function" ? def.default() : def.default) : null;
      try { this.__setProp(formValueProp, dv, { from: "form", reflect: true }); } catch {}
    }

    formStateRestoreCallback(state /*, mode */) {
      // Restore value prop
      try { this.__setProp(formValueProp, state, { from: "form", reflect: true }); } catch {}
    }

    setValidity(flags = {}, message = "", anchor = null) {
      if (!this.__rnrInternals || typeof this.__rnrInternals.setValidity !== "function") return;
      try { this.__rnrInternals.setValidity(flags, message, anchor); } catch {}
    }

    setCustomValidity(message = "") {
      if (!this.__rnrInternals || typeof this.__rnrInternals.setValidity !== "function") return;
      try { this.__rnrInternals.setValidity(message ? { customError: true } : {}, message); } catch {}
    }

    __queueUpdate() {
      if (this.__rnrUpdateQueued) return;
      this.__rnrUpdateQueued = true;

      queueMicrotask(() => {
        this.__rnrUpdateQueued = false;
        if (!this.__rnrMounted) return;

        try {
          if (this.__rnrHandle && typeof this.__rnrHandle.update === "function") {
            // Pass a fresh object reference so signal setters always see a change.
            const next = Object.assign({}, this.__rnrProps);
            this.__rnrProps = next;
            const t0 = perfNow();
            this.__rnrHandle.update(next);
            const dt = perfNow() - t0;

            // perf counters
            this.__rnrPerf.updateCount++;
            this.__rnrPerf.lastUpdateMs = dt;
            this.__rnrPerf.lastUpdatedAt = Date.now();

            // devtools
            if (devtoolsEnabled) {
              try {
                getWcDevTools().update(this, {
                  updateCount: this.__rnrPerf.updateCount,
                  lastUpdateMs: dt,
                  lastUpdatedAt: this.__rnrPerf.lastUpdatedAt,
                  props: Object.assign({}, next),
                });
              } catch {}
            }
            try {
              this.dispatchEvent(new CustomEvent("rnr:updated", { detail: { props: next, ms: dt }, bubbles: false, composed: false }));
            } catch {}
          }
        } catch {}
      });
    }

    __mountComponent(componentFactory, initialProps, slotMode) {
      const root = this.__rnrRoot;
      if (!root) return;

      const emit = this.emit;
      const parentCtx = { $host: this, $emit: emit, emit };

      // Slot strategy
      const useNativeSlots = slotMode === "native";
      const slots = useNativeSlots
        ? Object.create(null)
        : (this.__rnrHydrate ? Object.create(null) : takeLightDomSlots(this, { preserveLightDom: false }));

      // runtime.nativeSlots prevents createComponent from replacing <slot> tags (for real Shadow DOM slots)
      const runtime = {
        parentCtx,
        nativeSlots: useNativeSlots,
        hydrate: !!this.__rnrHydrate,
        ssr: this.__rnrSSR && this.__rnrSSR.state ? { state: this.__rnrSSR.state } : null,
      };

      try {
        this.__rnrProps = Object.assign({}, initialProps);
        this.__rnrHandle = componentFactory.mount(root, this.__rnrProps, slots, runtime);
      } catch (e) {
        try { console.error(`[webComponent:${tag}] mount failed`, e); } catch {}
      }

      // Optionally compile directives in the light DOM slot content
      if (compileSlots && useNativeSlots) {
        getCompileAll()
          .then((compileAll) => {
            try {
              if (!this.__rnrHandle || !this.__rnrHandle.ctx) return;
              const unbind = compileAll(this, this.__rnrHandle.ctx);
              this.__rnrBlade = this.__rnrBlade || {};
              this.__rnrBlade.unbindSlots = unbind;
            } catch {}
          })
          .catch(() => {});
      }

      try { this.dispatchEvent(new CustomEvent("rnr:mounted", { bubbles: false, composed: false })); } catch {}
    }

    __mountBlade(initialProps) {
      const root = this.__rnrRoot;
      if (!root) return;
      const viewName = String(options.view);

      // Blade mode is async (lazy imports). We intentionally don't block connectedCallback.
      (async () => {
        try {
          const { reactive, effect, untrack } = await import("../libs/reactivity.js");
          const compileAll = await getCompileAll();
          const createLiveDomAdapter = await getLiveDomAdapterFactory();

          const engine =
            options.engine && typeof options.engine === "object" && typeof options.engine._executeView === "function"
              ? options.engine
              : await getBladeEngine(options.engineConfig || {});

          // reactive data bag (prop writes trigger rerenders)
          const data = reactive(Object.assign({}, initialProps, {
            $host: this,
            $el: this,
            $emit: this.emit,
          }));

          // Give Blade engine store if present
          try { if (engine && engine.store) data.$store = engine.store; } catch {}

          const viewFn = await loadBladeView(viewName);

          // Proxy with Engine-like behavior for signals/computed and env bridging.
          const reactiveCache = new WeakMap();
          const viewProxy = new Proxy(data, {
            get(target, prop, receiver) {
              try {
                if (prop === "$store") return target.$store;
                if (target.__env && prop in target.__env) return target.__env[prop];

                const val = Reflect.get(target, prop, receiver);

                // Effect-shim signals/computed are functions with .set or ._isComputed
                if (typeof val === "function" && ("set" in val || val._isComputed)) return val();

                // Deep reactive wrapping (Engine parity)
                if (val && typeof val === "object") {
                  if (reactiveCache.has(val)) return reactiveCache.get(val);
                  const rx = reactive(val);
                  reactiveCache.set(val, rx);
                  return rx;
                }

                return val;
              } catch {
                return undefined;
              }
            },
          });

          // Ensure env helpers are installed (idempotent)
          try { engine._setupEnv(data, viewProxy); } catch {}

          const adapter = createLiveDomAdapter();
          const scheduleMode = options.schedule || "microtask";

          let unbind = null;
          let unbindSlots = null;
          let renderToken = 0;

          // Optional: compile light DOM directives too (slot content)
          if (options.compileSlots) {
            try { unbindSlots = compileAll(this, viewProxy); } catch {}
          }

          const hydrating = !!this.__rnrHydrate;
          let didHydrate = false;

          const stop = effect(async () => {
            const my = ++renderToken;
            const t0 = perfNow();

            let res = await engine._executeView(viewFn, viewProxy);

            // Minimal layout support: if a view returns {layout, sections}
            if (res && typeof res === "object" && res.layout) {
              try {
                const layoutFn = await loadBladeView(res.layout);
                const layoutCtx = Object.create(viewProxy);
                layoutCtx.__sections = res.sections || {};
                res = await engine._executeView(layoutFn, layoutCtx);
              } catch {}
            }

            if (my !== renderToken) return;

            // SSR islands: on first run, bind directives into existing SSR DOM without morphing.
            // We still execute the view function above to establish reactive dependencies.
            if (hydrating && !didHydrate && hasMeaningfulChildren(root, { ignoreJsonScripts: true })) {
              didHydrate = true;

              // Bind directives on the SSR HTML in-place.
              try { unbind && unbind(); } catch {}
              try { unbind = compileAll(root, viewProxy); } catch {}

              const dt = perfNow() - t0;
              this.__rnrPerf.renderCount++;
              this.__rnrPerf.lastRenderMs = dt;
              this.__rnrPerf.lastRenderedAt = Date.now();

              if (devtoolsEnabled) {
                try {
                  const propsSnap = untrack(() => {
                    try { return Object.assign({}, data); } catch { return {}; }
                  });
                  getWcDevTools().update(this, {
                    renderCount: this.__rnrPerf.renderCount,
                    lastRenderMs: dt,
                    lastRenderedAt: this.__rnrPerf.lastRenderedAt,
                    props: propsSnap,
                    state: this.__rnrSSR && this.__rnrSSR.state ? this.__rnrSSR.state : null,
                  });
                } catch {}
              }

              try {
                this.dispatchEvent(new CustomEvent("rnr:hydrated", { detail: { ms: dt }, bubbles: false, composed: false }));
              } catch {}
              return;
            }

            const html = res == null ? "" : String(res);
            const tpl = document.createElement("template");
            tpl.innerHTML = html;

            // childrenOnly morph keeps <slot> tags intact inside the shadow root (native slots supported)
            try {
              await adapter.morph(root, tpl.content, { morph: { childrenOnly: true }, schedule: scheduleMode });
            } catch {
              // Fallback: synchronous replace
              try {
                root.textContent = "";
                root.appendChild(tpl.content);
              } catch {}
            }

            // Rebind directives after each morph
            try { unbind && unbind(); } catch {}
            try { unbind = compileAll(root, viewProxy); } catch {}

            const dt = perfNow() - t0;
            this.__rnrPerf.renderCount++;
            this.__rnrPerf.lastRenderMs = dt;
            this.__rnrPerf.lastRenderedAt = Date.now();

            if (devtoolsEnabled) {
              try {
                const propsSnap = untrack(() => {
                  try { return Object.assign({}, data); } catch { return {}; }
                });
                getWcDevTools().update(this, {
                  renderCount: this.__rnrPerf.renderCount,
                  lastRenderMs: dt,
                  lastRenderedAt: this.__rnrPerf.lastRenderedAt,
                  props: propsSnap,
                  state: this.__rnrSSR && this.__rnrSSR.state ? this.__rnrSSR.state : null,
                });
              } catch {}
            }

            try {
              this.dispatchEvent(new CustomEvent("rnr:rendered", { detail: { ms: dt }, bubbles: false, composed: false }));
            } catch {}
          });

          this.__rnrBlade = {
            data,
            viewProxy,
            stop,
            unbind: () => { try { unbind && unbind(); } catch {} },
            unbindSlots: () => { try { unbindSlots && unbindSlots(); } catch {} },
          };

          this.__rnrProps = data;

          try { this.dispatchEvent(new CustomEvent("rnr:mounted", { bubbles: false, composed: false })); } catch {}
        } catch (e) {
          try { console.error(`[webComponent:${tag}] blade mount failed`, e); } catch {}
        }
      })();
    }
  }

  // Optional: nicer name in DevTools
  try {
    Object.defineProperty(RawNodeElement, "name", { value: `RawNodeElement_${tag.replace(/\W+/g, "_")}` });
  } catch {}

  // Form-associated custom elements support
  if (formAssociated) {
    try {
      Object.defineProperty(RawNodeElement, "formAssociated", { value: true });
    } catch {
      try { RawNodeElement.formAssociated = true; } catch {}
    }
  }

  return RawNodeElement;
}
```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

The full sources codes for these dependencies below are already added to the project files. Also I have shared them with you.

1. createComponent.js: resources/assets/js/reactive/component/createComponent.js

2. styleScope.js: resources/assets/js/reactive/component/styleScope.js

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

1. resources/assets/js/reactive/component/createComponent.js
2. resources/assets/js/reactive/component/styleScope.js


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

