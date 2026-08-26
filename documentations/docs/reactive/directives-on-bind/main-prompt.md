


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
  `resources/assets/js/reactive/libs/directives-on-bind.js`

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

**Module name:** `Rawnode Reactive Directives On Bind`
**Module path:** `resources/assets/js/reactive/libs/directives-on-bind.js`
**Source code:** (provided below)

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

---

## Optional add-on 

If you have dependent modules, paste them too under:

### Dependency: `NO INTERNAL OR EXTERNAL DEPENDENCIES`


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
Since the documentation may be long you can do a chapter at the time.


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

