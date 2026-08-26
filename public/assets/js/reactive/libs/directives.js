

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
const BOUND_NODES = new WeakSet();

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
	try { BOUND_NODES.delete(target); } catch {}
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
    effect,
    signal,
    batch,
    onEffectCleanup: onCleanup,
    schedule: (fn, mode) => _schedule(fn, mode),
    onCleanup(fn) { trackDispose(el, fn); },
    onDispose(fn) { trackDispose(el, fn); },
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
        // Prevent duplicate binding without mutating user DOM nodes.
        if (BOUND_NODES.has(el)) continue;

        const off = applyDirectivesToElement(el, ctx);
        disposers.push(off);
        BOUND_NODES.add(el);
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
    if (t !== null) clearTimeout(t);
    t = null;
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

  const byKey = new Map(); // key -> { node, item, index }
  let revision = 0;
  let disposed = false;

  async function reconcile(items, runRevision) {
    const parent = end.parentNode;
    if (!parent || disposed || runRevision !== revision) return;

    const nextKeys = new Array(items.length);
    const nextSet = new Set();

    for (let index = 0; index < items.length; index++) {
      if (disposed || runRevision !== revision) return;
      const item = items[index];
      const key = String(keyFn(item, index));
      if (nextSet.has(key)) throw new Error(`[r-for] duplicate key: ${key}`);
      nextSet.add(key);
      nextKeys[index] = key;

      let record = byKey.get(key);
      if (!record) {
        const node = asNode(render(item, index));
        record = { node, item, index };
        byKey.set(key, record);
        if (typeof spec.mount === "function") {
          const cleanup = await spec.mount(node, item, index);
          if (typeof cleanup === "function") trackDispose(node, cleanup);
        }
      } else {
        record.item = item;
        record.index = index;
        if (typeof spec.update === "function") await spec.update(record.node, item, index);
      }
    }

    const stale = [];
    for (const [key, record] of byKey) {
      if (!nextSet.has(key)) stale.push([key, record]);
    }
    await forEachArrayChunked(stale, ([key, record]) => {
      if (disposed || runRevision !== revision) return;
      try { disposeNode(record.node); } catch {}
      try { record.node.remove(); } catch {}
      byKey.delete(key);
    }, _policy.budgetMs, 64);

    // Walk backwards so every insertion has a stable anchor. Existing keyed
    // nodes retain identity, focus and local state.
    let anchor = end;
    const operations = [];
    for (let index = nextKeys.length - 1; index >= 0; index--) {
      const record = byKey.get(nextKeys[index]);
      if (record) operations.push({ node: record.node, anchor });
      if (record) anchor = record.node;
    }
    await forEachArrayChunked(operations, (operation) => {
      if (disposed || runRevision !== revision) return;
      if (operation.node.nextSibling !== operation.anchor) parent.insertBefore(operation.node, operation.anchor);
    }, _policy.budgetMs, 64);
  }

  const stop = effect(() => {
    const items = Array.from(eachGet() || []);
    const runRevision = ++revision;
    void reconcile(items, runRevision).catch((error) => {
      try { console.error("[r-for] reconcile error", error); } catch {}
    });
  });

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    revision++;
    stop();
    for (const record of byKey.values()) {
      try { disposeNode(record.node); } catch {}
      try { record.node.remove(); } catch {}
    }
    byKey.clear();
  };
  trackDispose(end, dispose);
  return { start, end, dispose };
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
