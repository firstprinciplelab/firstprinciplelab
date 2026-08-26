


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
  `resources/assets/js/reactive/component/ssr.js`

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

**Module name:** `Rawnode Reactive SSR`
**Module path:** `resources/assets/js/reactive/component/ssr.js`
**Source code:** (provided below)

```js
/* eslint-env es2020 */
// resources/assets/js/reactive/component/ssr.js

// Shared helpers (SSR-safe)
import { escapeHtml } from "../libs/helpers.js"; // escaping primitives.  (safe for Node)
// import { scopeCssForSSR } from "./styleScope.js"; // stable scoping IDs (same as current)
import { styleScope } from './styleScope.js';

// ─────────────────────────────────────────────────────────────────────────────
// Types (JSDoc) — small and local to keep TS optional
// ─────────────────────────────────────────────────────────────────────────────
/**
 * @typedef {Object} SSRIslands
 * @property {string} selector
 * @property {string} module
 * @property {any} [props]
 */

/**
 * @typedef {Object} SSROptions
 * @property {string} [url='/']
 * @property {Record<string,string>} [headers]
 * @property {string} [lang]
 * @property {'ltr'|'rtl'} [dir]
 * @property {Array<string|Record<string,string>>} [meta]
 * @property {Array<Record<string,string>>} [links]
 * @property {Array<{href:string, as:string, type?:string, crossorigin?:''|'anonymous'|'use-credentials'}>} [preloads]
 * @property {string} [nonce]
 * @property {boolean} [inlineCriticalCss=false]
 * @property {Record<string,any>} [data]
 * @property {Array<SSRIslands>} [islands]
 * @property {(data:any)=>string} [serialize]
 */

// ─────────────────────────────────────────────────────────────────────────────
// Public API — server side
// ─────────────────────────────────────────────────────────────────────────────


// ADDED STARTS 
// --- SSR helper: extract scoped <style> and rewrite with the stable scope id ---
function extractScopedCss(v, scopeName) {
  let html = v == null ? '' : String(v);

  // Support <style scoped> and <style data-scope>
  const re = /<style\s+(?:scoped|data-scope)[^>]*>([\s\S]*?)<\/style>/gi;
  const blocks = html.match(re);
  if (!blocks || blocks.length === 0) return { html, css: '' };

  // Concatenate styles in document order, then remove them from the html
  let cssText = '';
  for (const s of blocks) {
    const body = (s.match(/<style[^>]*>([\s\S]*?)<\/style>/i) || [, ''])[1];
    cssText += (body || '') + '\n';
  }
  html = html.replace(re, '');

  // Ask runtime to derive the SAME id the client will use; server-safe.
  // styleScope() returns a handle whose .attr is ['data-rn-scope', id]
  const scope = styleScope(cssText, { name: scopeName || '' });
  const id = scope && scope.attr ? scope.attr[1] : null;
  const prefix = id ? `[data-rn-scope="${id}"]` : '';

  // Rewrite selectors so styles apply immediately but don’t leak globally.
  const scopedCss = id ? rewriteCssForSSR(cssText, prefix) : cssText;
  return { html, css: scopedCss };
}

/**
 * Server‑side CSS rewriter (sync, tiny).
 * Mirrors the runtime’s attr‑mode prefixing: `[data-rn-scope="<id>"]`
 * and maps :host/:scope/:root to the scope root. DOM‑free.
 */
function rewriteCssForSSR(css, prefix) {
  const src = String(css || '');
  let i = 0, out = '';
  const len = src.length;

  const mapSel = (sel) => sel
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => s
      .replace(/:host\b/g,  prefix)
      .replace(/:scope\b/g, prefix)
      .replace(/:root\b/g,  prefix)
    )
    .map(s => s.startsWith(prefix) ? s : (prefix ? `${prefix} ${s}` : s))
    .join(', ');

  function readBlock() {
    let depth = 1, body = '';
    for (; i < len && depth > 0; i++) {
      const c = src[i], n = src[i + 1];
      if (c === '/' && n === '*') { i += 2; while (i < len && !(src[i] === '*' && src[i+1] === '/')) i++; i += 2; continue; }
      if (c === '{') depth++;
      else if (c === '}') depth--;
      if (depth > 0) body += c;
    }
    return body;
  }

  while (i < len) {
    const c = src[i], n = src[i + 1];
    // skip comments + whitespace
    if (c === '/' && n === '*') { i += 2; while (i < len && !(src[i] === '*' && src[i+1] === '/')) i++; i += 2; continue; }
    if (/\s/.test(c)) { out += c; i++; continue; }

    if (c === '@') {
      // at‑rule with optional block
      const start = i;
      while (i < len && src[i] !== '{' && src[i] !== ';') i++;
      const head = src.slice(start, i);
      if (src[i] === ';') { out += head + ';'; i++; continue; }
      if (src[i] === '{') {
        i++; // skip "{"
        const body = readBlock();
        // rewrite nested one level deep
        const rewritten = body.replace(/([^{}]+)\{([^{}]*)\}/g, (_, sel, b) => `${mapSel(sel)}{${b}}`);
        out += head + '{' + rewritten + '}';
        continue;
      }
    }

    // normal rule
    const selStart = i;
    while (i < len && src[i] !== '{') i++;
    const sel = src.slice(selStart, i).trim();
    if (src[i] !== '{') { out += sel; break; }
    i++; // skip "{"
    const body = readBlock();
    out += mapSel(sel) + '{' + body + '}';
  }

  // Harden against accidental </script> if ever inlined
  return out.replace(/<\/(script)/gi, '<\\/$1');
}


// ADDED ENDS

/**
 * Synchronous HTML render (fast path). If the view is a legacy component factory,
 * we preserve the original behavior and CSS scoping.
 * @param {any} view
 * @param {SSROptions} [options]
 * @returns {{ html:string, head?:string, css?:string, data?:Record<string,any> }}
 */
export function renderToString(view, options = {}) {
    // Legacy factory compatibility (keeps existing behavior)
    const legacy = isLegacyFactory(view);
    if (legacy) {
        return { html: legacyRender(view, options) };
    }

    const ctx = normalizeOptions(options);
    const rendered = toHtml(view, ctx); // string only (safe-by-default)
    const { html, css } = extractScopedCss(rendered, view && view.name ? String(view.name) : "rnr");

    // Document vs fragment: we do not enforce a <html> wrapper; caller decides.
    // However we return head/css/data to enable split injection if desired.
    const head = buildHead(ctx, css);
    const payload = serializeData(ctx);
    const boot = buildCaptureBootstrap(ctx); // CSP-safe capture stub

    const doc =
        head || ctx.lang || ctx.dir
            ? ["<!doctype html>", `<html${ctx.lang ? ` lang="${attr(ctx.lang)}"` : ""}${ctx.dir ? ` dir="${attr(ctx.dir)}"` : ""}>`, "<head>", head, "</head>", "<body>", html, payload, boot, "</body></html>"].join("")
            : // Fragment mode (return the HTML as-is and let caller place head/payload)
              html;

    return {
        html: doc,
        head: head || undefined,
        css: css || undefined,
        data: ctx.data || undefined,
    };
}

/**
 * Progressive streaming renderer (Node core Readable + WHATWG ReadableStream).
 * Head and critical CSS flush first; respects backpressure naturally via async iterator.
 * @param {any} view
 * @param {SSROptions} [options]
 * @returns {Promise<{ node: any, web: ReadableStream, abortController: AbortController }>}
 */
export async function renderToStream(view, options = {}) {
    const ctx = normalizeOptions(options);
    const abortController = new AbortController();

    // Build all static head bits eagerly (small and deterministic).
    const headStr = buildHead(ctx, /*css*/ "");
    const payloadStr = serializeData(ctx);
    const bootStr = buildCaptureBootstrap(ctx);

    // We may need Node's stream only on Node; import lazily to keep the module browserable.
    const Readable = await importNodeReadable();

    // Async generator that yields chunks cooperatively.
    async function* chunks() {
        yield "<!doctype html>";
        yield `<html${ctx.lang ? ` lang="${attr(ctx.lang)}"` : ""}${ctx.dir ? ` dir="${attr(ctx.dir)}"` : ""}>`;
        yield "<head>";
        if (headStr) yield headStr;

        // If inlineCriticalCss is requested, extract now and inline before body.
        let bodyHtml = "";
        if (isLegacyFactory(view)) {
            bodyHtml = legacyRender(view, ctx);
        } else {
            const rendered = toHtml(view, ctx);
            const { html, css } = extractScopedCss(rendered, view && view.name ? String(view.name) : "rnr");
            bodyHtml = html;
            if (ctx.inlineCriticalCss && css) {
                yield `<style data-rnr-critical>${css}</style>`;
            } else {
                // caller may want css separately; we skip inlining here
            }
        }

        yield "</head><body>";

        // Yield body in slices to avoid long tasks (backpressure-aware for Node; cooperative for web)
        const sliceSize = 16 * 1024; // 16KB slices
        for (let i = 0; i < bodyHtml.length; i += sliceSize) {
            if (abortController.signal.aborted) return;
            yield bodyHtml.slice(i, i + sliceSize);
            // Yield to the loop between big chunks
            // (microtask — aligns with our default policy; idle/raf can be added if needed)
            /* eslint-disable no-await-in-loop */
            await Promise.resolve();
            /* eslint-enable no-await-in-loop */
        }

        // Emit bootstrap + data at the end of body so paints are not delayed.
        yield payloadStr;
        yield bootStr;
        yield "</body></html>";
    }

    // Node core stream (if available)
    const node = Readable ? Readable.from(chunks(), { encoding: "utf8" }) : null;

    // WHATWG ReadableStream (edge runtimes, workers)
    const web = new ReadableStream({
        start(controller) {
            const enc = new TextEncoder();
            (async () => {
                try {
                    for await (const c of chunks()) {
                        if (abortController.signal.aborted) break;
                        controller.enqueue(enc.encode(c));
                    }
                    controller.close();
                } catch (e) {
                    try {
                        controller.error(e);
                    } catch {}
                }
            })();
        },
        cancel() {
            try {
                abortController.abort();
            } catch {}
        },
    });

    return { node, web, abortController };
}

/**
 * SSR helper: wrap server-rendered HTML into a Web Component island, with embedded
 * initial props/state for client-side hydration.
 *
 * This pairs with `readSSRPayload()` in the web component runtime, enabling:
 *   - server: <rn-foo>...html...</rn-foo>
 *   - client: upgrade + bind directives in-place (no rerender)
 *
 * @param {string} tag Custom element tag (must include a dash), e.g. "rn-counter"
 * @param {string} [innerHTML] Already-rendered HTML for inside the component
 * @param {{
 *   props?: any,
 *   state?: any,
 *   attrs?: Record<string, any>,
 *   id?: string,
 *   hydrate?: boolean,
 *   shadow?: boolean | { mode?: 'open'|'closed', rootAttr?: string },
 * }} [options]
 */
export function renderWebComponentToString(tag, innerHTML = "", options = {}) {
    const t = String(tag || "").trim();
    if (!t || t.indexOf("-") === -1) throw new Error(`[ssr] Web component tag must contain a dash: ${t}`);

    const hydrate = options.hydrate !== false;
    const attrs = Object.assign({}, options.attrs || null);
    if (options.id) attrs.id = String(options.id);
    if (hydrate && attrs["data-rnr-ssr"] === undefined) attrs["data-rnr-ssr"] = "";

    const attrsStr = Object.keys(attrs || {}).reduce((s, k) => {
        const v = attrs[k];
        if (v === false || v == null) return s;
        if (v === true || v === "") return s + ` ${k}`;
        return s + ` ${k}="${attr(v)}"`;
    }, "");

    const payload = { props: options.props || {}, state: options.state || null };
    const json = safeSerializeJSON(payload);
    const payloadScript = hydrate ? `<script type="application/json" data-rnr-props>${json}</script>` : "";

    const shadowOpt = options.shadow;
    const useShadow = !!shadowOpt;
    if (useShadow) {
        const mode = typeof shadowOpt === "object" && shadowOpt.mode ? String(shadowOpt.mode) : "open";
        const rootAttr =
            typeof shadowOpt === "object" && typeof shadowOpt.rootAttr === "string" && /^[a-zA-Z][\w:-]*$/.test(shadowOpt.rootAttr)
                ? shadowOpt.rootAttr
                : "data-rnr-root";
        const rootAttrStr = rootAttr === "data-rnr-root" ? "data-rnr-root" : rootAttr;
        return `<${t}${attrsStr}><template shadowrootmode="${attr(mode)}"><div ${rootAttrStr}>${innerHTML}</div></template>${payloadScript}</${t}>`;
    }

    return `<${t}${attrsStr}>${innerHTML}${payloadScript}</${t}>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API — client side (browser ESM)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Minimal, attach‑in‑place hydration.
 * - Respects our cooperative schedulers.
 * - Hydrates islands lazily (dynamic import) and replays buffered events in order.
 * - Never re-renders the full page; binds directives and events in place.
 * @param {Element|Document} root
 * @param {{
 *   islands?: Array<SSRIslands>,
 *   schedule?: 'microtask'|'raf'|'idle',
 *   webComponents?: boolean | {
 *     selector?: string,
 *     includeRoot?: boolean,
 *     batchSize?: number,
 *     waitForDefine?: boolean,
 *     timeoutMs?: number,
 *   },
 *   hydrateWebComponents?: boolean | {
 *     selector?: string,
 *     includeRoot?: boolean,
 *     batchSize?: number,
 *     waitForDefine?: boolean,
 *     timeoutMs?: number,
 *   },
 * }} [options]
 */
export function hydrate(root, options = {}) {
    // Launch asynchronously; don't block caller (void return).
    (async () => {
        const G = typeof globalThis !== "undefined" ? globalThis : window;
        const doc = /** @type {Document} */ (root && root.ownerDocument ? root.ownerDocument : typeof document !== "undefined" ? document : null);
        if (!doc) return;

        // Load cooperative tools lazily to keep this file small & browser-friendly.
        let deferEffects = (fn) => fn();
        try {
            const eff = await import("../core/effect-shim.js");
            if (typeof eff.deferEffects === "function") deferEffects = eff.deferEffects; // coalesces effect waves
        } catch {}

        let deferDOM = null;
        try {
            const d = await import("../live/defer-dom.js");
            deferDOM = typeof d.deferDOM === "function" ? d.deferDOM : null;
        } catch {}

        // Compiler / (re)binder for directives/bindings (attach-in-place)
        let compileAll = null;
        try {
            const m = await import("../dom/compile-all.js");
            compileAll = m && (m.compileAll || m.default);
        } catch {}

        const dataEl = doc.getElementById("rnr-data");
        let payload = null;
        try {
            payload = dataEl ? JSON.parse(dataEl.textContent || "{}") : {};
        } catch {
            payload = {};
        }

        const islands = Array.isArray(options.islands) ? options.islands : payload && Array.isArray(payload.islands) ? payload.islands : [];

        // Hydrate the whole root first (fast) to attach static directives.
        const doHydrateRoot = async () => {
            if (!compileAll) return;
            if (deferDOM) {
                await deferDOM(doc, () => compileAll(root, { mode: options.schedule || "microtask" }), { rebootstrap: true });
            } else {
                compileAll(root, { mode: options.schedule || "microtask" });
            }
        };

        // Island loader + event replay
        const replay = G.__RNR && typeof G.__RNR.replayForRoot === "function" ? (sel) => G.__RNR.replayForRoot(sel) : () => {};

        const loadOneIsland = async (it) => {
            const target = doc.querySelector(it.selector);
            if (!target) return;
            // Mark for hydration (so capture stub knows which subtree to replay)
            if (!target.hasAttribute("data-rnr-hydrate")) target.setAttribute("data-rnr-hydrate", it.selector);

            // Lazy import the island module; call the most common hydrators if present.
            let mod = null;
                       try {
                mod = await import(/* @vite-ignore */ it.module);
            } catch {}
            return deferEffects(async () => {

                if (mod) {
                    if (typeof mod.hydrate === "function") {
                        await mod.hydrate(target, it.props || {});
                    } else if (typeof mod.mount === "function") {
                        await mod.mount(target, it.props || {});
                    } else if (typeof mod.default === "function") {
                        await mod.default(target, it.props || {});
                    } else {
                        // Fallback: just (re)bind directives under the island root
                        if (compileAll) compileAll(target, { mode: options.schedule || "microtask" });
                    }
                } else if (compileAll) {
                    compileAll(target, { mode: options.schedule || "microtask" });
                }
                replay(it.selector);
            });
        };

        // Hydration order: root first (fast), then islands (can be concurrent)
          // Hydration order: root first (fast), then islands (can be concurrent)
        await doHydrateRoot();
        await Promise.all(islands.map(loadOneIsland));

        // Deterministic upgrade pass for SSR Web Components (<rn-*>).
        // Enabled by default; disable with: hydrate(root, { webComponents: false })
        // const wcCfg = (options && options.webComponents === undefined) ? options.hydrateWebComponents : options.webComponents;

        // if (wcCfg !== false) {
        //     try {
        //         const wc = await import("../component/webComponent.js");
        //         const hydrateWc = wc && wc.hydrateWebComponents;

        //         if (typeof hydrateWc === "function") {
        //             const opt = wcCfg && typeof wcCfg === "object" ? wcCfg : {};
        //             const ret = hydrateWc(root, opt);
        //             if (ret && typeof ret.then === "function") await ret;
        //         }
        //     } catch {}
        // }
                // Deterministic upgrade pass for SSR Web Components (<rn-*>).
        // Enabled by default; disable with: hydrate(root, { webComponents: false })
        await maybeHydrateWebComponents(root, options);
    })();
}


// ─────────────────────────────────────────────────────────────────────────────
// Helpers (shared)
// ─────────────────────────────────────────────────────────────────────────────


async function maybeHydrateWebComponents(root, options) {
    // Enabled by default; disable with: hydrate(root, { webComponents: false })
    try {
        // Back-compat: allow `{ hydrateWebComponents: ... }` as the old option name.
        const o = options && typeof options === "object" ? options : {};
        const wcCfg = o.webComponents === undefined ? o.hydrateWebComponents : o.webComponents;

        if (wcCfg === false) return;

        const wc = await import("../component/webComponent.js");
        const hydrateWc = wc && wc.hydrateWebComponents;
        if (typeof hydrateWc !== "function") return;

        const opt = wcCfg && typeof wcCfg === "object" ? wcCfg : {};
        const ret = hydrateWc(root, opt);
        if (ret && typeof ret.then === "function") await ret;
    } catch {}
}

function isLegacyFactory(Factory) {
    return Factory && Factory.__rnr && typeof Factory.__setup === "function";
}

// Original minimal SSR path kept intact for legacy factories.
// NOTE: This preserves behavior (including scoped-CSS handling).
function legacyRender(Factory, { url = "/", props = {}, slots = {}, ctx = {} } = {}) {
    const meta = Factory.__rnr;
    const ssrSlots = normalizeSlots(slots);
    const sctx = {
        name: meta.name,
        id: "ssr",
        props,
        slots: ssrSlots,
        provide() {},
        use() {
            return undefined;
        },
        onMount() {},
        onUnmount() {},
        onError() {},
        emit() {},
        on() {
            return () => {};
        },
        schedule: (meta.options && meta.options.schedule) || "microtask",
        url,
    };
    let out = Factory.__setup(props, sctx);
    if (out && typeof out.then === "function") {
        out = ssrSlots.fallback ? ssrSlots.fallback() : "";
    }
    const { html, css } = extractScopedCss(out, meta.name);
    return css ? `<style data-rnr-scope="${escapeHtml(meta.name)}">${css}</style>${html}` : html;
}

function normalizeOptions(opt) {
    const o = Object.assign(
        {
            url: "/",
            headers: {},
            lang: "",
            dir: "",
            meta: [],
            links: [],
            preloads: [],
            nonce: "",
            inlineCriticalCss: false,
            data: {},
            islands: [],
        },
        opt || {}
    );
    return o;
}

function toHtml(view, ctx) {
    if (view == null) return "";
    if (typeof view === "string") return view;
    if (typeof view === "function") {
        const v = safeCall(() => view(ctx));
        return v == null ? "" : String(v);
    }
    return String(view);
}

function extractScopedCssss(v, scopeName) {
    let html = v == null ? "" : String(v);
    // pull out <style scoped>…</style> into CSS text, then scope it
    const m = html.match(/<style\s+scoped[^>]*>([\s\S]*?)<\/style>/gi);
    let cssText = "";
    if (m && m.length) {
        for (const s of m) {
            const body = (s.match(/<style[^>]*>([\s\S]*?)<\/style>/i) || [, ""])[1];
            cssText += body;
        }
        html = html.replace(/<style\s+scoped[^>]*>[\s\S]*?<\/style>/gi, "");
        const scoped = scopeCssForSSR(cssText, scopeName);
        return { html, css: scoped.cssText || "" };
    }
    return { html, css: "" };
}

function buildHead(ctx, cssInline) {
    const parts = [];
    parts.push('<meta charset="utf-8">');
    parts.push('<meta name="viewport" content="width=device-width, initial-scale=1">');

    if (Array.isArray(ctx.meta)) {
        for (const m of ctx.meta) {
            if (typeof m === "string") parts.push(m);
            else if (m && typeof m === "object") {
                const attrs = Object.keys(m)
                    .map((k) => `${k}="${attr(m[k])}"`)
                    .join(" ");
                parts.push(`<meta ${attrs}>`);
            }
        }
    }
    if (Array.isArray(ctx.links)) {
        for (const l of ctx.links) {
            const attrs = Object.keys(l || {})
                .map((k) => `${k}="${attr(l[k])}"`)
                .join(" ");
            parts.push(`<link ${attrs}>`);
        }
    }
    if (Array.isArray(ctx.preloads)) {
        for (const p of ctx.preloads) {
            const attrs = Object.keys(p || {})
                .map((k) => `${k}="${attr(p[k])}"`)
                .join(" ");
            parts.push(`<link rel="preload" ${attrs}>`);
            if (p.as === "script" && p.href) {
                // also emit modulepreload for ESM islands
                parts.push(`<link rel="modulepreload" href="${attr(p.href)}">`);
            }
        }
    }
    // if (ctx.inlineCriticalCss && cssInline) {
    //     parts.push(`<style data-rnr-critical>${cssInline}</style>`);
    // }
     if (ctx.inlineCriticalCss && cssInline) {
   parts.push(`<style data-rn-critical>${cssInline}</style>`);
 }
    return parts.join("");
}

function serializeData(ctx) {
    const data = Object.assign({}, ctx.data || {}, ctx.islands && ctx.islands.length ? { islands: ctx.islands } : {});
    const json = typeof ctx.serialize === "function" ? String(ctx.serialize(data)) : safeSerializeJSON(data);
    return `<script type="application/json" id="rnr-data"${ctx.nonce ? ` nonce="${attr(ctx.nonce)}"` : ""}>${json}</script>`;
}

/**
 * CSP-safe inline capture stub to buffer user events until islands hydrate.
 * The heavy hydrator lives in ESM (this module's hydrate()).
 */
function buildCaptureBootstrap(ctx) {
    // Tiny, no network, nonce'd.
    const code = `(function(){try{
    var W=typeof globalThis!=='undefined'?globalThis:window;
    var D=document;
    var Q=[];                       // queued serialized events
     var REPLAYING=false;            // guard against capturing synthetic events during replay
    var EV=['click','input','change','submit','keydown','keyup','pointerdown','pointerup'];
    function selFor(el){
      if(!el||!el.getAttribute) return '';
      var id=el.getAttribute('id'); if(id) return '#'+id;
      var nm=el.getAttribute('name'); if(nm) return el.tagName.toLowerCase()+'[name="'+nm.replace(/"/g,'\\"')+'"]';
      var cls=el.className&&typeof el.className==='string'?('.'+el.className.trim().split(/\\s+/).join('.')):'';
      return el.tagName?el.tagName.toLowerCase()+cls:'';
    }
    function serialize(e){
      var t=e.target;
      var r={t:e.type,p:[],v:null};
      for(var n=t;n&&n!==D;n=n.parentNode){
        var s=selFor(n); if(s) r.p.push(s);
        if(n.hasAttribute && n.hasAttribute('data-rnr-hydrate')) break; // bound inside island root
      }
      try{ if(t && ('value' in t)) r.v=t.value; }catch(_){}
      return r;
    }
    function pathFind(root, p){
      if(!root||!p||!p.length) return null;
      var cur=root; var i=p.length-1; // walk from inner -> outward target under root
      for(;i>=0;i--){
        var list=(cur.matches && cur.matches(p[i]))?[cur]:Array.prototype.slice.call(cur.querySelectorAll(p[i]));
        if(!list||list.length===0) return null;
        cur=list[0];
      }
      return cur;
    }
    EV.forEach(function(n){
      D.addEventListener(n,function(e){
        if(!e||!e.target) return;
        if(REPLAYING===true) return; // ← prevent recursion
        // only buffer events that happen inside an island subtree
        var node=e.target;
        while(node && node!==D){
          if(node.hasAttribute && node.hasAttribute('data-rnr-hydrate')) { Q.push(serialize(e)); break; }
          node=node.parentNode;
        }
      },{capture:true,passive:true});
    });
    W.__RNR=W.__RNR||{};
    W.__RNR.replayForRoot=function(sel){
      try{
              if(REPLAYING===true) return;
        REPLAYING=true;
        var root=D.querySelector(sel);
        if(!root) return;
        var left=[];
        for(var i=0;i<Q.length;i++){
          var rec=Q[i];
          var el=pathFind(root,rec.p);
          if(!el) { left.push(rec); continue; }
          if(rec.t==='click' && el.click) el.click();
          else if((rec.t==='input'||rec.t==='change') && ('value' in el)){
            try{ el.value=rec.v; }catch(_){}
            try{ el.dispatchEvent(new Event(rec.t,{bubbles:true})); }catch(_){}
          } else {
            try{ el.dispatchEvent(new Event(rec.t,{bubbles:true})); }catch(_){}
          }
        }
        Q=left; // keep any unreplayed (e.g., still not mounted)
      }catch(_){}
       finally{ REPLAYING=false; }
    };
  }catch(_){}})();`;

    return `<script${ctx.nonce ? ` nonce="${attr(ctx.nonce)}"` : ""}>${code}</script>`;
}

// Attr escaping (quotes + specials)
function attr(v) {
    const s = String(v == null ? "" : v);
    return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function safeSerializeJSON(obj) {
    const json = JSON.stringify(obj == null ? {} : obj);
    // Prevent </script> and other breakers
    return json
        .replace(/</g, "\\u003c")
        .replace(/-->/g, "--\\u003e")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
}

function safeCall(fn) {
    try {
        return fn();
    } catch {
        return "";
    }
}

function normalizeSlots(slots) {
    const out = Object.create(null);
    if (!slots) return out;
    Object.keys(slots).forEach((k) => {
        const v = slots[k];
        out[k] = typeof v === "function" ? () => String(v()) : () => String(v);
    });
    return out;
}

// Lazy Node import so browser can still import this module for `hydrate()`.
async function importNodeReadable() {
    try {
        const m = await import("node:stream");
        return (m && (m.Readable || (m.default && m.default.Readable))) || null;
    } catch {
        return null;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Tiny IIFE attach for browsers that just want hydrate() as a global.
// This does NOT add any new global singletons on Node.
// ─────────────────────────────────────────────────────────────────────────────
(function attachGlobal() {
    try {
        const g = typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : null;
        if (!g) return;
        g.RawNodeReactiveSSR = g.RawNodeReactiveSSR || {};
        if (typeof g.RawNodeReactiveSSR.hydrate !== "function") g.RawNodeReactiveSSR.hydrate = hydrate;
    } catch {}
})();
```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

1. helpers.js: resources/assets/js/reactive/libs/helpers.js

```js
'use strict';

// resources/assets/js/reactive/libs/helpers.js
/**
 * DomX Helpers Library
 * --------------------
 * Zero-deps, build-free. ESM by default; tiny UMD attach at bottom.
 * Non-blocking by default; SSR-safe (guards document/window).
 *
 * Public API:
 * - Scheduling: raf, idle, microtask, nextFrame, timeSlice, withBudget
 * - Safety: escapeHtml, escapeAttr, safeUrl
 * - Utilities: once, noop, assert
 * - DOM-lite: hasDoc, qs, qsa, on, off, delegate
 * - Objects: shallowMerge, deepMergeShallowLeaf, stableStringify, memoWeak, LRU, Ring
 * - Strings: kebabToCamel, camelToKebab, trimNullish
 * - Type guards: isPromise, isNode, isElement, isSignal
 * - Timing: sleep (wait), measure
 *
 * Advanced:
 * - setHelpersPolicy, getHelpersPolicy
 *
 * Extras:
/* eslint-env es2020 */
/* ───────────────────────────────────────────────────────────────────────────*\
 * DomX Helpers Library
 * Zero-deps, build-free. ESM by default; tiny UMD attach at bottom.
 * Non-blocking by default; SSR-safe (guards document/window).
 */

/** @typedef {'microtask'|'raf'|'idle'} ScheduleMode */

/*───────────────────────────────────────────────────────────────────────────*\
  Environment & policy
\*───────────────────────────────────────────────────────────────────────────*/
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : {};

const HAS_DOC = typeof document !== "undefined" && !!document;
const HAS_RAF = !!(G && typeof G.requestAnimationFrame === "function");
const HAS_RIC = !!(G && typeof G.requestIdleCallback === "function");
const qMicro =
    typeof queueMicrotask === "function"
        ? queueMicrotask
        : (fn) =>
              Promise.resolve()
                  .then(fn)
                  .catch(() => {});
const _now = G && G.performance && typeof G.performance.now === "function" ? () => G.performance.now() : () => Date.now();

/** @type {{ mode:ScheduleMode, sliceMs:number }} */
let _policy = { mode: "microtask", sliceMs: 7 };

/** Update shared policy (kept in sync with DOM/directives/bindings by callers). */
export function setHelpersPolicy(p = {}) {
    if (p.mode === "microtask" || p.mode === "raf" || p.mode === "idle") _policy.mode = p.mode;
    if (typeof p.sliceMs === "number" && p.sliceMs > 0) _policy.sliceMs = p.sliceMs | 0;
}

/** Read current policy (immutable copy). */
export function getHelpersPolicy() {
    return { mode: _policy.mode, sliceMs: _policy.sliceMs };
}

/** High-resolution time (perf.now if available). */
export function now() {
    return _now();
}

/*───────────────────────────────────────────────────────────────────────────*\
  Scheduler guards & yielding
\*───────────────────────────────────────────────────────────────────────────*/

/** Run in next animation frame (fallback to macrotask). */
export function raf(cb) {
    return HAS_RAF ? G.requestAnimationFrame(cb) : setTimeout(() => cb(now()), 0);
}

/** Run in next idle callback (fallback to microtask). */
export function idle(cb, opts = {}) {
    if (HAS_RIC) return G.requestIdleCallback(cb, { timeout: (opts && opts.timeout) | 0 || 50 });
    qMicro(() => cb({ didTimeout: true, timeRemaining: () => 0 }));
    return 0;
}

/** Run in next microtask. */
export function microtask(cb) {
    qMicro(cb);
}

/** Two RAFs to ensure layout+paint have happened before cb. */
export function nextFrame(cb) {
    if (!HAS_RAF) return setTimeout(() => setTimeout(cb, 0), 0);
    return G.requestAnimationFrame(() => G.requestAnimationFrame(cb));
}

/** Internal: await a yield once according to mode. */
function _yieldOnce(mode) {
    if (mode === "raf" && HAS_RAF) return new Promise((r) => G.requestAnimationFrame(() => r()));
    if (mode === "idle" && HAS_RIC) return new Promise((r) => G.requestIdleCallback(() => r(), { timeout: Math.max(4, Math.min(50, _policy.sliceMs)) }));
    return Promise.resolve(); // microtask
}

/**
 * Non-blocking time-sliced runner.
 * - Accepts: generator / asyncGenerator / array (of steps) / function that returns one of those.
 * - Returns a Promise for the final value (generators) or undefined (arrays/steps).
 */
export async function timeSlice(work, { sliceMs = _policy.sliceMs, mode = _policy.mode } = {}) {
    // Normalize "work" to an iterator-like stepper.
    let it = null;

    const asIterator = (v) => v && (typeof v[Symbol.asyncIterator] === "function" || typeof v[Symbol.iterator] === "function");

    if (typeof work === "function") {
        const r = work();
        if (asIterator(r)) it = r;
        else if (Array.isArray(r)) it = r[Symbol.iterator]();
        else if (r == null) return;
        else it = [r][Symbol.iterator]();
    } else if (Array.isArray(work)) {
        it = work[Symbol.iterator]();
    } else if (asIterator(work)) {
        it = work;
    } else {
        return;
    }

    const isAsync = typeof it[Symbol.asyncIterator] === "function";
    const next = (...args) => (isAsync ? it.next(...args) : Promise.resolve(it.next(...args)));

    while (true) {
        const start = now();
        do {
            const r = await next();
            if (r && r.done) return r.value;
        } while (now() - start < sliceMs);
        await _yieldOnce(mode);
    }
}

/** Run a CPU-heavy function cooperatively under a budget; returns fn’s return. */
export async function withBudget(fn, { sliceMs = _policy.sliceMs, mode = _policy.mode } = {}) {
    // If fn returns a generator/array, delegate to timeSlice; else execute in chunks if it yields a thunk.
    const r = fn && fn();
    if (r && (typeof r[Symbol.iterator] === "function" || typeof r[Symbol.asyncIterator] === "function" || Array.isArray(r))) {
        return timeSlice(r, { sliceMs, mode });
    }
    // trivial fast path
    return r;
}

/*───────────────────────────────────────────────────────────────────────────*\
  Safety & security
\*───────────────────────────────────────────────────────────────────────────*/

const _escMap = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const _escRe = /[&<>"']/g;

/** Escape a string for safe HTML text nodes. */
export function escapeHtml(str) {
    const s = String(str == null ? "" : str);
    return s.replace(_escRe, (ch) => _escMap[ch]);
}

/** Escape for safe attribute values (quotes + HTML specials). */
export function escapeAttr(str) {
    return escapeHtml(str);
}

/** Very small URL sanitizer (allow-list). */
export function safeUrl(url, fallback = "about:blank") {
    const s = String(url == null ? "" : url).trim();
    const m = s.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
    const scheme = m ? m[1].toLowerCase() : "relative";
    const ok = scheme === "relative" || scheme === "http" || scheme === "https" || scheme === "mailto" || scheme === "tel" || scheme === "ws" || scheme === "wss";
    return ok ? s : fallback;
}

/** Identity no-op. */
export function noop() {}

/** Call once; memoizes last result with no args; if fn expects args, memoizes per first-arg identity. */
export function once(fn) {
    let called = false,
        val,
        map;
    return function wrapped(first, ...rest) {
        if (arguments.length === 0) {
            if (called) return val;
            called = true;
            val = fn();
            return val;
        }
        if (!map) map = new WeakMap();
        if (first && typeof first === "object") {
            if (map.has(first)) return map.get(first);
            const v = fn(first, ...rest);
            map.set(first, v);
            return v;
        }
        if (!called) {
            called = true;
            val = fn(first, ...rest);
        }
        return val;
    };
}

/** Assert condition; throws Error on failure. */
export function assert(cond, msg = "Assertion failed") {
    if (!cond) throw new Error(msg);
}

/*───────────────────────────────────────────────────────────────────────────*\
  DOM-lite (SSR-safe)
\*───────────────────────────────────────────────────────────────────────────*/

export function hasDoc() {
    return HAS_DOC;
}

export function qs(root, sel) {
    if (!HAS_DOC || !root || !root.querySelector) return null;
    return root.querySelector(sel);
}
export function qsa(root, sel) {
    if (!HAS_DOC || !root || !root.querySelectorAll) return [];
    return Array.prototype.slice.call(root.querySelectorAll(sel));
}
export function on(el, type, fn, opts) {
    if (!HAS_DOC || !el || !el.addEventListener) return () => {};
    el.addEventListener(type, fn, opts);
    return () => {
        try {
            el.removeEventListener(type, fn, opts);
        } catch {}
    };
}
export function off(el, type, fn, opts) {
    if (!HAS_DOC || !el || !el.removeEventListener) return;
    try {
        el.removeEventListener(type, fn, opts);
    } catch {}
}
/** Event delegation (uses capture by default for robustness). */
export function delegate(root, type, selector, handler, opts) {
    if (!HAS_DOC || !root) return () => {};
    const wrap = (e) => {
        let n = e.target;
        while (n && n !== root) {
            if (n.matches && n.matches(selector)) {
                handler.call(n, e, n);
                break;
            }
            n = n.parentNode;
        }
    };
    root.addEventListener(type, wrap, Object.assign({ capture: true, passive: true }, opts || {}));
    return () => {
        try {
            root.removeEventListener(type, wrap, Object.assign({ capture: true }, opts || {}));
        } catch {}
    };
}

/*───────────────────────────────────────────────────────────────────────────*\
  Objects & collections
\*───────────────────────────────────────────────────────────────────────────*/

export function shallowMerge(a, b) {
    return Object.assign({}, a || {}, b || {});
}

/** Merge up to 'depth' levels; arrays are copied; leaves beyond depth are overwritten. */
export function deepMergeShallowLeaf(a, b, depth = 1) {
    if (depth <= 0 || a == null || b == null || typeof a !== "object" || typeof b !== "object") {
        return b;
    }
    const out = Array.isArray(a) ? a.slice() : Object.assign({}, a);
    for (const k in b)
        if (Object.prototype.hasOwnProperty.call(b, k)) {
            const av = out[k],
                bv = b[k];
            if (Array.isArray(bv)) out[k] = bv.slice();
            else if (bv && typeof bv === "object" && av && typeof av === "object") out[k] = deepMergeShallowLeaf(av, bv, depth - 1);
            else out[k] = bv;
        }
    return out;
}

/** Stable JSON stringify (sorted keys). Optional 'limit' truncates output length. */
export function stableStringify(x, limit) {
    const seen = new WeakSet();
    const s = JSON.stringify(x, function (k, v) {
        if (v && typeof v === "object") {
            if (seen.has(v)) return "[Circular]";
            seen.add(v);
            const keys = Object.keys(v).sort();
            const o = Array.isArray(v) ? v.slice() : {};
            if (!Array.isArray(v)) for (let i = 0; i < keys.length; i++) o[keys[i]] = v[keys[i]];
            return o;
        }
        return v;
    });
    if (typeof limit === "number" && limit > 0 && s.length > limit) return s.slice(0, limit) + "…";
    return s;
}

/** Memoize by first object argument (WeakMap) else by stringified first arg (Map). */
export function memoWeak(fn) {
    const wm = new WeakMap();
    const m = new Map();
    return function memo(first, ...rest) {
        if (first && typeof first === "object") {
            if (wm.has(first)) return wm.get(first);
            const v = fn(first, ...rest);
            wm.set(first, v);
            return v;
        }
        const k = String(first);
        if (m.has(k)) return m.get(k);
        const v = fn(first, ...rest);
        m.set(k, v);
        return v;
    };
}

/** Tiny LRU (Map-based). */
export function LRU(cap = 256) {
    const map = new Map();
    return {
        get(k) {
            if (!map.has(k)) return undefined;
            const v = map.get(k);
            map.delete(k);
            map.set(k, v);
            return v;
        },
        set(k, v) {
            if (map.has(k)) map.delete(k);
            map.set(k, v);
            if (map.size > cap) map.delete(map.keys().next().value);
            return this;
        },
        has(k) {
            return map.has(k);
        },
        delete(k) {
            return map.delete(k);
        },
        clear() {
            map.clear();
        },
        size() {
            return map.size;
        },
        keys() {
            return map.keys();
        },
    };
}

/** Fixed-size ring buffer for small histories. */
export function Ring(cap = 32) {
    let arr = new Array(Math.max(1, cap | 0)),
        i = 0,
        n = 0;
    return {
        push(v) {
            arr[i] = v;
            i = (i + 1) % arr.length;
            if (n < arr.length) n++;
            return n;
        },
        toArray() {
            const out = new Array(n);
            for (let k = 0; k < n; k++) out[k] = arr[(i - n + k + arr.length) % arr.length];
            return out;
        },
        clear() {
            arr = new Array(arr.length);
            i = 0;
            n = 0;
        },
        size() {
            return n;
        },
        capacity() {
            return arr.length;
        },
    };
}

/*───────────────────────────────────────────────────────────────────────────*\
  Strings & cases
\*───────────────────────────────────────────────────────────────────────────*/
export function kebabToCamel(s) {
    return String(s || "").replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}
export function camelToKebab(s) {
    return String(s || "")
        .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
        .toLowerCase();
}
export function trimNullish(x, fallback = "") {
    return x == null ? fallback : typeof x === "string" ? x.trim() : x;
}

/*───────────────────────────────────────────────────────────────────────────*\
  Type guards
\*───────────────────────────────────────────────────────────────────────────*/
export function isPromise(x) {
    return !!(x && typeof x.then === "function");
}
export function isNode(x) {
    if (!HAS_DOC) return !!(x && typeof x === "object" && "nodeType" in x);
    return x instanceof Node;
}
export function isElement(x) {
    if (!HAS_DOC) return !!(x && typeof x === "object" && x.nodeType === 1);
    return x instanceof Element;
}
/** Heuristic signal detection: function with .set field (our signals), or {value,get,set} pattern. */
export function isSignal(x) {
    return !!(typeof x === "function" && typeof x.set === "function") || !!(x && typeof x === "object" && typeof x.get === "function" && typeof x.set === "function");
}

/*───────────────────────────────────────────────────────────────────────────*\
  Timing utilities (keeps legacy wait)
\*───────────────────────────────────────────────────────────────────────────*/
export function sleep(ms, signal) {
    return new Promise((res, rej) => {
        const id = setTimeout(res, ms | 0);
        if (signal && typeof signal.addEventListener === "function") {
            signal.addEventListener(
                "abort",
                () => {
                    clearTimeout(id);
                    rej(new DOMException("Aborted", "AbortError"));
                },
                { once: true }
            );
        }
    });
}
/** Back-compat alias. */
export const wait = sleep;

/*───────────────────────────────────────────────────────────────────────────*\
  Perf hook
\*───────────────────────────────────────────────────────────────────────────*/
/** Measure sync/async fn; returns {name,durationMs,result}. */
export async function measure(name, fn) {
    const t0 = now();
    const out = fn && fn();
    const r = isPromise(out) ? await out : out;
    return { name: String(name || ""), durationMs: now() - t0, result: r };
}


// tiny fallback if helpers are absent
export const timeSliceFallback = async (work) => {
  let it = typeof work === 'function' ? work() : work;
  if (Array.isArray(it)) it = it[Symbol.iterator]();
  // run to completion in microtasks
  for (let r = it.next(); !r.done; r = it.next()) { /* no-op yield */ }
};

/*───────────────────────────────────────────────────────────────────────────*\
  UMD attach (tiny, optional)
\*───────────────────────────────────────────────────────────────────────────*/
const __bundle = {
    setHelpersPolicy,
    getHelpersPolicy,
    now,
    raf,
    idle,
    microtask,
    nextFrame,
    timeSlice,
    withBudget,
    escapeHtml,
    escapeAttr,
    safeUrl,
    once,
    noop,
    assert,
    hasDoc,
    qs,
    qsa,
    on,
    off,
    delegate,
    shallowMerge,
    deepMergeShallowLeaf,
    stableStringify,
    memoWeak,
    LRU,
    Ring,
    kebabToCamel,
    camelToKebab,
    trimNullish,
    isSignal,
    isNode,
    isElement,
    isPromise,
    sleep,
    wait,
    measure,
    timeSliceFallback,
};

export default __bundle;


```

2. styleScope.js: resources/assets/js/reactive/component/styleScope.js

```js
/* eslint-env browser */
"use strict";

// resources/assets/js/reactive/component/styleScope.js

/**
 * Runtime CSS scoping for RawNode‑Reactive.
 * - Zero deps, build-free.
 * - Non-blocking (time-sliced) rewriting + effect-coalesced mount/update.
 * - Respects directive scheduler policy (mode/budget) and plays with morph/defer.
 *
 * Security:
 * - CSP nonce on <style> tags.
 * - @import sanitized (disallow javascript:).
 * - Never rewrites url(...) or external imports.
 *
 * Notes:
 * - Advanced-first directive installer provided below (r-scope).
 * - Uses Constructable StyleSheets when available; falls back to <style>.
 */

const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const DOC = typeof document !== "undefined" ? document : null;
const HAS_ADOPT = !!(DOC && "adoptedStyleSheets" in Document.prototype && "replace" in CSSStyleSheet.prototype);
const HAS_SHADOW = !!(G && "attachShadow" in Element.prototype);

// ──────────────────────────────────────────────────────────────────────────────
// Lightweight integration: scheduler policy + deferEffects()
// ──────────────────────────────────────────────────────────────────────────────
let getPolicyOnce = null;
let deferEffects = (fn) => (typeof fn === "function" ? fn() : undefined);

// lazy wire to keep this module tiny & standalone when used in isolation
(async () => {
    try {
        const m = await import("../libs/directives.js"); // policy lives here (advanced-first compile)
        if (typeof m.getDirectiveSchedulerPolicy === "function") {
            getPolicyOnce = () => m.getDirectiveSchedulerPolicy() || { mode: "microtask", budgetMs: 7 };
        }
    } catch {}
    try {
        const s = await import("../libs/effect-shim.js");
        if (typeof s.deferEffects === "function") deferEffects = s.deferEffects;
    } catch {}
})();

// local yield by policy (microtask/RAF/Idle)
const qMicro = typeof queueMicrotask === "function" ? queueMicrotask : (f) => Promise.resolve().then(f);
const now = () => (G.performance && typeof G.performance.now === "function" ? performance.now() : Date.now());
function yieldOnce(mode) {
    if (mode === "raf" && typeof requestAnimationFrame === "function") {
        return new Promise((r) => requestAnimationFrame(() => r()));
    }
    if (mode === "idle" && typeof requestIdleCallback === "function") {
        return new Promise((r) => requestIdleCallback(() => r(), { timeout: 50 }));
    }
    return Promise.resolve(); // microtask
}

// ──────────────────────────────────────────────────────────────────────────────
// Plugin bus (never-throw)
// ──────────────────────────────────────────────────────────────────────────────
const PLUGS = new Set();
function plugCall(name, ...args) {
    PLUGS.forEach((p) => {
        try {
            const fn = p && p[name];
            if (typeof fn === "function") fn(...args);
        } catch {}
    });
}
export function useStyleScopePlugin(p) {
    if (!p || typeof p !== "object") return () => {};
    PLUGS.add(p);
    return () => PLUGS.delete(p);
}

// ──────────────────────────────────────────────────────────────────────────────
// Stable id: FNV-1a 32 → base36
// ──────────────────────────────────────────────────────────────────────────────
function hash32(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
}

// ──────────────────────────────────────────────────────────────────────────────
const ATTR = "data-rn-scope";
const SHEETS = new Map(); // id -> { css, sheet, el, refs, mode, nonce }
const MOUNTED = new WeakMap(); // root -> Set(ids)
const CRIT = { ids: [], css: "" }; // SSR collection (server-side)

// sanitize @import: ignore javascript: urls
function sanitizeImports(css) {
    // naive but safe: if "@import" has "javascript:" after url( or quoted, drop the whole line
    return css.replace(/@import\s+([^;]+);/g, (m, prelude) => {
        const s = String(prelude || "");
        const lower = s.toLowerCase();
        if (lower.includes("javascript:")) return "/* dropped unsafe @import */";
        return m;
    });
}

// split selectors on top-level commas (aware of [], (), and quoting)
function splitSelectors(sel) {
    const out = [];
    let buf = "",
        lvlSq = 0,
        lvlPar = 0,
        inStr = false,
        q = "";
    for (let i = 0; i < sel.length; i++) {
        const c = sel[i];
        if (inStr) {
            buf += c;
            if (c === q && sel[i - 1] !== "\\") inStr = false;
            continue;
        }
        if (c === '"' || c === "'") {
            inStr = true;
            q = c;
            buf += c;
            continue;
        }
        if (c === "[") {
            lvlSq++;
            buf += c;
            continue;
        }
        if (c === "]") {
            lvlSq = Math.max(0, lvlSq - 1);
            buf += c;
            continue;
        }
        if (c === "(") {
            lvlPar++;
            buf += c;
            continue;
        }
        if (c === ")") {
            lvlPar = Math.max(0, lvlPar - 1);
            buf += c;
            continue;
        }
        if (c === "," && lvlSq === 0 && lvlPar === 0) {
            out.push(buf.trim());
            buf = "";
            continue;
        }
        buf += c;
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
}

function rewriteSelectorOne(s, prefix) {
    let x = s.trim();
    // map :host / :scope / :root to scope root
    x = x
        .replace(/:host\b/g, prefix)
        .replace(/:scope\b/g, prefix)
        .replace(/:root\b/g, prefix);
    // if already starts with prefix (after mapping), keep as-is
    const startsScoped = x.startsWith(prefix) || x.startsWith(`${prefix}`); // safe enough
    return startsScoped ? x : `${prefix} ${x}`;
}

function rewriteSelectorsGroup(sel, prefix) {
    const parts = splitSelectors(sel);
    const out = new Array(parts.length);
    for (let i = 0; i < parts.length; i++) out[i] = rewriteSelectorOne(parts[i], prefix);
    return out.join(", ");
}

function rewriteCss(css, prefix, { mode, budgetMs }) {
    // Non-blocking: tokenize to chunks, then slice rewrite
    const src = sanitizeImports(String(css || ""));
    const len = src.length;
    const chunks = []; // array of { kind:'at'|'rule', head, body }
    let i = 0;

    function skipWs() {
        while (i < len && /\s/.test(src[i])) i++;
    }

    while (i < len) {
        skipWs();
        if (i >= len) break;

        if (src[i] === "/" && src[i + 1] === "*") {
            i += 2;
            while (i < len && !(src[i] === "*" && src[i + 1] === "/")) i++;
            i += 2;
            continue;
        }

        if (src[i] === "@") {
            // at-rule
            const start = i;
            // read ident
            while (i < len && src[i] !== "{" && src[i] !== ";") i++;
            const head = src.slice(start, i).trim();
            if (src[i] === ";") {
                chunks.push({ kind: "raw", text: src.slice(start, i + 1) });
                i++;
                continue;
            }
            // block at-rule
            if (src[i] === "{") {
                let depth = 0;
                const bStart = i + 1;
                i++;
                depth++;
                while (i < len && depth > 0) {
                    if (src[i] === "/" && src[i + 1] === "*") {
                        // skip comments
                        i += 2;
                        while (i < len && !(src[i] === "*" && src[i + 1] === "/")) i++;
                        i += 2;
                        continue;
                    }
                    if (src[i] === "{") depth++;
                    else if (src[i] === "}") depth--;
                    i++;
                }
                const body = src.slice(bStart, i - 1);
                chunks.push({ kind: "at", head, body });
                continue;
            }
        }

        // normal rule (selector { body })
        const selStart = i;
        while (i < len && src[i] !== "{") i++;
        const sel = src.slice(selStart, i).trim();
        if (src[i] !== "{") {
            chunks.push({ kind: "raw", text: sel });
            break;
        }
        i++; // skip "{"
        const bodyStart = i;
        let depth2 = 1;
        while (i < len && depth2 > 0) {
            if (src[i] === "/" && src[i + 1] === "*") {
                i += 2;
                while (i < len && !(src[i] === "*" && src[i + 1] === "/")) i++;
                i += 2;
                continue;
            }
            if (src[i] === "{") depth2++;
            else if (src[i] === "}") depth2--;
            i++;
        }
        const body = src.slice(bodyStart, i - 1);
        chunks.push({ kind: "rule", head: sel, body });
    }

    const out = [];
    // slice under budget
    function isKeyframes(h) {
        return /^@(-\w+-)?keyframes\b/i.test(h);
    }
    function isFontFace(h) {
        return /^@font-face\b/i.test(h);
    }
    function isPage(h) {
        return /^@page\b/i.test(h);
    }
    function isScopedBlock(h) {
        // @media, @supports, @container, @layer → recurse
        return /^@(media|supports|container|layer)\b/i.test(h);
    }

    return (async () => {
        let idx = 0;
        while (idx < chunks.length) {
            const t0 = now();
            do {
                const c = chunks[idx++];
                if (!c) break;
                if (c.kind === "raw") {
                    out.push(c.text);
                    continue;
                }
                if (c.kind === "rule") {
                    const rSel = rewriteSelectorsGroup(c.head, prefix);
                    out.push(rSel + "{" + c.body + "}");
                    continue;
                }
                // at-rule with block
                if (isKeyframes(c.head) || isFontFace(c.head) || isPage(c.head)) {
                    out.push(c.head + "{" + c.body + "}");
                } else if (isScopedBlock(c.head)) {
                    const inner = await rewriteCss(c.body, prefix, { mode, budgetMs });
                    out.push(c.head + "{" + inner + "}");
                } else {
                    // unknown at-rule → pass-through
                    out.push(c.head + "{" + c.body + "}");
                }
            } while (idx < chunks.length && now() - t0 < (budgetMs || 7));
            if (idx < chunks.length) await yieldOnce(mode || "microtask");
        }
        return out.join("");
    })();
}

// ──────────────────────────────────────────────────────────────────────────────
// Sheet manager
// ──────────────────────────────────────────────────────────────────────────────
function ensureMountedSet(root) {
    let set = MOUNTED.get(root);
    if (!set) {
        set = new Set();
        MOUNTED.set(root, set);
    }
    return set;
}

async function ensureSheet(id, css, mode, nonce) {
    let rec = SHEETS.get(id);
    if (rec) return rec;

    const pol = (getPolicyOnce && getPolicyOnce()) || { mode: "microtask", budgetMs: 7 };
    const prefix = `[${ATTR}="${id}"]`;

    let finalCss = css;
    if (mode === "attr") {
        finalCss = await rewriteCss(css, prefix, { mode: pol.mode, budgetMs: pol.budgetMs | 0 || 7 });
    }

    // record
    rec = { css: finalCss, sheet: null, el: null, refs: 0, mode, nonce: nonce || null };
    SHEETS.set(id, rec);

    // Constructable if possible (attr/global both can live at document)
    if (HAS_ADOPT) {
        try {
            const sheet = new CSSStyleSheet();
            // replace() is async but yields off the main thread; fine here
            await sheet.replace(finalCss);
            rec.sheet = sheet;
            // adopt once at document level for attr/global
            if (DOC && DOC.adoptedStyleSheets && !DOC.adoptedStyleSheets.includes(sheet)) {
                DOC.adoptedStyleSheets = DOC.adoptedStyleSheets.concat([sheet]);
            }
            return rec;
        } catch (e) {
            plugCall("onError", e, { phase: "adopt" });
            // fall through to <style> on failure
        }
    }

    // <style> fallback
    if (DOC) {
        const tag = DOC.createElement("style");
        tag.setAttribute("data-rn-scope-sheet", id);
        if (nonce) tag.setAttribute("nonce", String(nonce));
        tag.textContent = finalCss;
        (DOC.head || DOC.documentElement).appendChild(tag);
        rec.el = tag;
    }

    return rec;
}

function incRef(id) {
    const r = SHEETS.get(id);
    if (r) r.refs++;
}
function decRef(id) {
    const r = SHEETS.get(id);
    if (!r) return;
    r.refs = Math.max(0, r.refs - 1);
    if (r.refs === 0) {
        // lazy GC on idle
        const pol = (getPolicyOnce && getPolicyOnce()) || { mode: "microtask", budgetMs: 7 };
        yieldOnce(pol.mode).then(() => {
            const rr = SHEETS.get(id);
            if (!rr || rr.refs !== 0) return;
            try {
                if (rr.sheet && DOC && Array.isArray(DOC.adoptedStyleSheets)) {
                    DOC.adoptedStyleSheets = DOC.adoptedStyleSheets.filter((s) => s !== rr.sheet);
                }
                if (rr.el && rr.el.parentNode) rr.el.parentNode.removeChild(rr.el);
            } catch {}
            SHEETS.delete(id);
        });
    }
}

// ──────────────────────────────────────────────────────────────────────────────
// Public factory
// ──────────────────────────────────────────────────────────────────────────────


// optional legacy shim (use only if you must keep <style scoped>)
export function applyScoped(root, view, name='cmp') {
  if (!root || !view) return null;
  const list = [];
  if (view.nodeType === 1 && view.matches && view.matches('style[scoped]')) {
    list.push(view.textContent || '');
    view.remove();
  }
  if (view.querySelectorAll) {
    view.querySelectorAll('style[scoped]').forEach(s => { list.push(s.textContent || ''); s.remove(); });
  }
  if (list.length === 0) return null;
  const scope = styleScope(list.join('\n'), { name });
  scope.mount(root);
  // r-scope is explicit; we mirror the attr so templates can target it
  try { root.setAttribute(scope.attr[0], scope.attr[1]); } catch {}
  return scope;
}


/**
 * processScopedStyles(root, frag, nameOrOpts?)
 * - Find <style scoped> / <style data-scope> in `frag`
 * - Hoist + scope CSS to `root` via styleScope()
 * - Remove consumed <style> tags to avoid duplicate inserts
 * - Remember scope for unmount; returns the created StyleScope or null
 *
 * @param {Element} root
 * @param {DocumentFragment|Element} frag
 * @param {string|{name?:string, mode?:'attr'|'shadow'|'global', nonce?:string}} [nameOrOpts]
 */
export function processScopedStyles(root, frag, nameOrOpts) {
  if (!root || !frag || !frag.querySelectorAll) return null;

  const styles = frag.querySelectorAll('style[scoped], style[data-scope], style[data-rn-scope-inline]');
  if (!styles || styles.length === 0) return null;

  // Preserve order
  let css = '';
  for (let i = 0; i < styles.length; i++) {
    const n = styles[i];
    css += '\n' + (n.textContent || '');
  }
  // Remove inline <style> blocks from the fragment we’re about to insert
  for (let i = 0; i < styles.length; i++) {
    const n = styles[i];
    if (n.parentNode) try { n.parentNode.removeChild(n); } catch {}
  }

  const opts = (nameOrOpts && typeof nameOrOpts === 'object')
    ? nameOrOpts
    : { name: nameOrOpts };

  // Create & mount the scoped sheet (non-blocking; effect-coalesced)
  const scope = styleScope(css, opts);
  scope.mount(root);

  // Track for unmount (multiple scopes are supported / nested)
  try {
    root.__rnrStyleScopes = root.__rnrStyleScopes || [];
    root.__rnrStyleScopes.push(scope);
  } catch {}

  return scope;
}
export function styleScope(cssText, opts = {}) {
    const mode = opts.mode === "shadow" || opts.mode === "global" ? opts.mode : "attr";
    const id = "s_" + hash32(String(cssText || "") + "|" + String(mode) + "|" + String(opts.name || ""));
    const attrPair = [ATTR, id];

    plugCall("onCreate", { id, mode });

    // Server-side: collect & return a shallow handle (no DOM)
    const IS_SERVER = !DOC || !DOC.createElement;
    if (IS_SERVER) {
        // attr mode rewrites to prefix at hydration time; for SSR we keep original
        if (!CRIT.ids.includes(id)) CRIT.ids.push(id);
        CRIT.css += (mode === "global" ? cssText : cssText) + "\n";
    }

    let record = null; // lazily created on first mount/update
    let currentCss = String(cssText || "");
    const mountedRoots = new WeakSet();

    function cx(...tokens) {
        let out = "";
        for (let i = 0; i < tokens.length; i++) {
            const v = tokens[i];
            if (!v) continue;
            out += (out ? " " : "") + String(v);
        }
        return out;
    }

    function toString() {
        return `${ATTR}="${id}"`;
    }

    function applyAttr(root) {
        if (!root) return;
        if (root.nodeType === 11) return; // fragment: ignore
        if (root.nodeType === 1) {
            const el = /** @type {Element} */ (root);
            if (mode === "attr") {
                // idempotent
                if (el.getAttribute(ATTR) !== id) el.setAttribute(ATTR, id);
            }
        }
    }

    async function doMount(root, mountOpts) {
        if (!DOC || !root) return;
        const pol = (getPolicyOnce && getPolicyOnce()) || { mode: "microtask", budgetMs: 7 };

        // shadow mode: upgrade to shadow root if supported; else fallback to attr
        let effectiveMode = mode;
        let attachTarget = root;
        if (mode === "shadow") {
            if (HAS_SHADOW && root.nodeType === 1) {
                const host = /** @type {Element} */ (root);
                // attach once
                let sr = host.shadowRoot;
                if (!sr) {
                    const open = mountOpts && mountOpts.shadow && mountOpts.shadow.open === true;
                    sr = host.attachShadow({ mode: open ? "open" : "closed" });
                }
                attachTarget = sr;
            } else {
                effectiveMode = "attr";
            }
        }

        // ensure (or rebuild) sheet
        if (!record || record.mode !== effectiveMode) {
            record = await ensureSheet(id, currentCss, effectiveMode, opts.nonce);
        }

        // adopt into a ShadowRoot when using constructables
        if (effectiveMode === "shadow" && attachTarget && attachTarget instanceof ShadowRoot) {
            if (HAS_ADOPT && record.sheet) {
                if (!attachTarget.adoptedStyleSheets.includes(record.sheet)) {
                    attachTarget.adoptedStyleSheets = attachTarget.adoptedStyleSheets.concat([record.sheet]);
                }
            } else if (record.el) {
                // clone a <style> into the shadow root to keep encapsulation
                const tag = DOC.createElement("style");
                if (opts.nonce) tag.setAttribute("nonce", String(opts.nonce));
                tag.textContent = record.css;
                attachTarget.appendChild(tag);
            }
        } else {
            // attr/global: attribute on host, sheet is already at document
            applyAttr(root);
        }

        // bookkeeping
        ensureMountedSet(root).add(id);
        mountedRoots.add(root);
        incRef(id);

        plugCall("onMount", api, root);
        return;
    }

    function doUnmount(root) {
        if (!DOC) return;
        if (root && mountedRoots.has(root)) {
            mountedRoots.delete(root);
            try {
                if (mode === "attr" && root.nodeType === 1) {
                    const el = /** @type {Element} */ (root);
                    if (el.getAttribute(ATTR) === id) el.removeAttribute(ATTR);
                }
            } catch {}
            const set = ensureMountedSet(root);
            set.delete(id);
            decRef(id);
            plugCall("onUnmount", api, root);
        }
    }

    async function doUpdate(nextCss) {
        currentCss = String(nextCss || "");
        const pol = (getPolicyOnce && getPolicyOnce()) || { mode: "microtask", budgetMs: 7 };
        // re-create/replace underlying sheet content non-blockingly
        const effectiveMode = mode;
        const prefix = `[${ATTR}="${id}"]`;
        deferEffects(async () => {
            // rewrite (attr) in slices; global/shadow pass-through
            const finalCss = effectiveMode === "attr" ? await rewriteCss(currentCss, prefix, { mode: pol.mode, budgetMs: pol.budgetMs | 0 || 7 }) : currentCss;

            if (!record) record = await ensureSheet(id, currentCss, effectiveMode, opts.nonce);
            record.css = finalCss;

            if (record.sheet) {
                try {
                    await record.sheet.replace(finalCss);
                } catch (e) {
                    plugCall("onError", e, { phase: "sheet.replace" });
                }
            } else if (record.el) {
                try {
                    record.el.textContent = finalCss;
                } catch {}
            }
            plugCall("onUpdate", api);
        });
    }

    const api = {
        id,
        mode,
        attr: attrPair,
        sheet: null,
        cx,
        mount(root, mountOpts) {
            deferEffects(() => {
                doMount(root, mountOpts);
            });
        },
        unmount(root) {
            deferEffects(() => {
                doUnmount(root);
            });
        },
        update(nextCss) {
            doUpdate(nextCss);
        },
        toString,
    };

    // NOTE: we expose the sheet lazily via getter to keep ref in sync
    Object.defineProperty(api, "sheet", {
        get() {
            const r = SHEETS.get(id);
            return (r && r.sheet) || null;
        },
    });

    return api;
}

// ──────────────────────────────────────────────────────────────────────────────
// SSR helpers
// ──────────────────────────────────────────────────────────────────────────────
export function collectCriticalCSS() {
    // This is deliberately tiny: we depend on the user calling styleScope() on the server.
    return { ids: Array.from(new Set(CRIT.ids)), css: String(CRIT.css || "") };
}
export function hydrateCriticalCSS(bundle) {
    if (!DOC || !bundle || !bundle.css) return;
    // De-dupe: if a sheet with the same id exists, skip
    const seen = new Set();
    (bundle.ids || []).forEach((id) => seen.add(String(id)));
    // one <style data-rn-critical> for simplicity (ordered early)
    const tag = DOC.createElement("style");
    tag.setAttribute("data-rn-critical", "true");
    tag.textContent = String(bundle.css || "");
    (DOC.head || DOC.documentElement).insertBefore(tag, (DOC.head && DOC.head.firstChild) || null);
}

// ──────────────────────────────────────────────────────────────────────────────
// Directive: r-scope (advanced-first; idempotent; safe)
// ──────────────────────────────────────────────────────────────────────────────
export async function installStyleScopeDirective() {
    try {
        const m = await import("../libs/directives.js");
        const pol = (typeof m.getDirectiveSchedulerPolicy === "function" && m.getDirectiveSchedulerPolicy()) || { mode: "microtask", budgetMs: 7 };

        const def = {
            name: "r-scope",
            // mark as advanced so it runs before base bindings (compileAll honors this order)
            advanced: true,
            scheduler: pol,
            mount(el, value /* StyleScope|string */, ctx) {
                let scope = value;
                if (!value || (typeof value !== "object" && typeof value !== "string")) return;
                if (typeof value === "string") scope = styleScope(value);
                try {
                    scope.mount(el);
                } catch (e) {
                    plugCall("onError", e, { phase: "directive.mount" });
                }
                // ensure attribute is present for declarative template usage too
                try {
                    el.setAttribute(scope.attr[0], scope.attr[1]);
                } catch {}
                return () => {
                    try {
                        scope.unmount(el);
                    } catch {}
                };
            },
        };

        if (typeof m.registerAdvancedDirective === "function") {
            m.registerAdvancedDirective("r-scope", def);
        } else if (typeof m.registerDirective === "function") {
            // fall back; most compilers check `advanced` flag
            m.registerDirective("r-scope", def);
        } else if (typeof G !== "undefined") {
            // last-resort: expose a global hook point if present
            G.RawNodeReactiveDirectives = G.RawNodeReactiveDirectives || new Map();
            G.RawNodeReactiveDirectives.set("r-scope", def);
        }
    } catch {
        /* isolate */
    }
}

// auto-install (best effort)
installStyleScopeDirective().catch(() => {});
  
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

1. resources/assets/js/reactive/libs/helpers.js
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

