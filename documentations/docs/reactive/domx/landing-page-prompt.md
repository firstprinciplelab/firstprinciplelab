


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
  `resources/assets/js/reactive/libs/domx.js`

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

**Module name:** `Rawnode Reactive DomX`
**Module path:** `resources/assets/js/reactive/libs/domx.js`
**Source code:** (provided below)

```js
/* eslint-env es2020, browser */
"use strict";

// resources/assets/js/reactive/libs/domx.js

/**
 * DomX — build‑free, chainable DOM utility with cooperative scheduling
 * and signal‑aware bindings. Safe by default (strings → Text nodes).
 *
 * Public:
 * - $(), default export
 * - configureDomxScheduler({ mode:'microtask'|'raf'|'idle', sliceMs })
 * - use(plugin)                // plugin installer + hook bus
 * - on/off/emit                // DomX phase/event bus (for plugins & devtools)
 * - domx                        // namespace (plugins mutate/extend this)
 * - DomX (class)                // optional direct access
 */

import { effect } from "./effect-shim.js";
import { getHelpersPolicy, setHelpersPolicy, timeSlice } from "./helpers.js";

// ─────────────────────────────────────────────────────────────────────────────
// Scheduler policy (Auto-config logic preserved)
// ─────────────────────────────────────────────────────────────────────────────
let _getDirectiveSchedulerPolicy = null;
Promise.resolve()
	.then(() => import("./directives.js"))
	.then((m) => {
		if (m && typeof m.getDirectiveSchedulerPolicy === "function") {
			_getDirectiveSchedulerPolicy = m.getDirectiveSchedulerPolicy;
			const dp = _getDirectiveSchedulerPolicy();
			if (dp && dp.mode && dp.budgetMs) {
				POLICY.mode = dp.mode;
				POLICY.sliceMs = dp.budgetMs | 0;
				try {
					setHelpersPolicy({ mode: POLICY.mode, sliceMs: POLICY.sliceMs });
				} catch {}
			}
		}
	})
	.catch(() => {});

let POLICY = (() => {
	const hp = getHelpersPolicy && getHelpersPolicy();
	return { mode: (hp && hp.mode) || "microtask", sliceMs: (hp && hp.sliceMs) || 7 };
})();

export function configureDomxScheduler({ mode, sliceMs } = {}) {
	if (mode === "microtask" || mode === "raf" || mode === "idle") POLICY.mode = mode;
	if (typeof sliceMs === "number" && sliceMs > 0) POLICY.sliceMs = sliceMs | 0;
	try {
		setHelpersPolicy({ mode: POLICY.mode, sliceMs: POLICY.sliceMs });
	} catch {}
}

// ─────────────────────────────────────────────────────────────────────────────
// DomX global bus (phases & plugin orchestration)
//  - Used by plugins like transitions/instrumentation
//  - Ultra-tiny + never-throw
// ─────────────────────────────────────────────────────────────────────────────
const BUS = new Map(); // event -> Set<fn>

/**
 * Subscribe to a DomX event (e.g. "insert:end", "mutate:start").
 * Returns an unsubscribe function.
 */
export function on(event, handler) {
	if (!event || typeof handler !== "function") return () => {};
	const k = String(event);
	let set = BUS.get(k);
	if (!set) {
		set = new Set();
		BUS.set(k, set);
	}
	set.add(handler);
	return () => off(k, handler);
}

export function off(event, handler) {
	const k = String(event);
	const set = BUS.get(k);
	if (!set) return;
	try {
		set.delete(handler);
		if (set.size === 0) BUS.delete(k);
	} catch {}
}

export function emit(event, payload) {
	const k = String(event);
	const set = BUS.get(k);
	if (!set || set.size === 0) return 0;
	let n = 0;
	for (const fn of set) {
		try {
			fn(payload);
		} catch {}
		n++;
	}
	return n;
}

function hasListeners(event) {
	const set = BUS.get(String(event));
	return !!(set && set.size);
}

function phase(name, ctx, fn) {
	const startEv = `${name}:start`;
	const endEv = `${name}:end`;
	const doStart = hasListeners(startEv);
	const doEnd = hasListeners(endEv);
	if (!doStart && !doEnd) return fn();
	if (doStart) emit(startEv, ctx);
	try {
		return fn();
	} finally {
		if (doEnd) emit(endEv, ctx);
	}
}

async function phaseAsync(name, ctx, fn) {
	const startEv = `${name}:start`;
	const endEv = `${name}:end`;
	const doStart = hasListeners(startEv);
	const doEnd = hasListeners(endEv);
	if (doStart) emit(startEv, ctx);
	try {
		return await fn();
	} finally {
		if (doEnd) emit(endEv, ctx);
	}
}

// Public namespace (plugins may add helpers here, e.g. domx.enter/domx.leave)
export const domx = Object.create(null);
domx.policy = POLICY;
domx.configureScheduler = configureDomxScheduler;
domx.on = on;
domx.off = off;
domx.emit = emit;

// ─────────────────────────────────────────────────────────────────────────────
// Plugin system (install/uninstall + legacy hook bus)
// ─────────────────────────────────────────────────────────────────────────────
const PLUGS = new Set();

/**
 * use(plugin)
 * - Adds plugin (idempotent by object identity)
 * - If plugin.install(domx) exists, it is invoked once
 * - If plugin.uninstall(domx) exists, it is invoked on dispose
 * Returns an uninstaller.
 */
export function use(p) {
	if (!p || typeof p !== "object") return () => {};
	if (PLUGS.has(p)) return () => PLUGS.delete(p);

	PLUGS.add(p);

	let uninstallFromInstall = null;
	try {
		if (typeof p.install === "function") {
			const ret = p.install(domx);
			if (typeof ret === "function") uninstallFromInstall = ret;
		}
	} catch {}

	try { emit("plugin:install", { plugin: p }); } catch {}

	return () => {
		if (!PLUGS.has(p)) return;
		PLUGS.delete(p);
		try { typeof p.uninstall === "function" && p.uninstall(domx); } catch {}
		try { typeof uninstallFromInstall === "function" && uninstallFromInstall(); } catch {}
		try { emit("plugin:uninstall", { plugin: p }); } catch {}
	};
}

function plug(name, ...args) {
	PLUGS.forEach((p) => {
		try {
			const fn = p && p[name];
			if (typeof fn === "function") fn(...args);
		} catch {}
	});
}

const HAS_DOC = typeof document !== "undefined" && !!document;
const CLEANUPS = new WeakMap();

function keepCleanup(el, fn) {
	if (!fn) return;
	let set = CLEANUPS.get(el);
	if (!set) {
		set = new Set();
		CLEANUPS.set(el, set);
	}
	set.add(fn);
}

function runCleanups(el) {
	const set = CLEANUPS.get(el);
	if (!set || set.size === 0) return;
	set.forEach((fn) => {
		try { fn(); } catch {}
	});
	set.clear();
}

/** Cleanup for all *descendant elements* of `root` (not including root). */
function runDescendantCleanups(root) {
	if (!root || root.nodeType !== 1 || typeof root.querySelectorAll !== "function") return;
	const kids = root.querySelectorAll("*");
	for (let i = 0; i < kids.length; i++) runCleanups(kids[i]);
}

/** Cleanup for root + all descendants. */
function runTreeCleanups(root) {
	if (!root || root.nodeType !== 1) return;
	runDescendantCleanups(root);
	runCleanups(root);
}

// ─────────────────────────────────────────────────────────────────────────────
// Auto-dispose (optional): MutationObserver → runs DomX cleanups when nodes leave DOM
//  - Helps avoid leaks when nodes are removed outside DomX APIs (e.g. template re-render)
//  - Safe for moves: we defer + skip nodes that are still connected
// ─────────────────────────────────────────────────────────────────────────────
const G_DOMX = typeof globalThis !== "undefined"
	? globalThis
	: typeof window !== "undefined"
		? window
		: /** @type any */ ({});

const HAS_MO = typeof MutationObserver !== "undefined";
const HAS_RAF = typeof G_DOMX.requestAnimationFrame === "function";
const HAS_RIC = typeof G_DOMX.requestIdleCallback === "function";
const qMicro = typeof queueMicrotask === "function" ? queueMicrotask : (fn) => Promise.resolve().then(fn);

const AUTO_DISPOSE = {
	enabled: false,
	observer: null,
	root: null,
	pending: new Set(),
	scheduled: false,
	running: false,
	subtree: true
};

function _isConnected(node) {
	if (!node) return false;
	// Standard
	if (typeof node.isConnected === "boolean") return node.isConnected;
	// Fallback
	try {
		const r = document && document.documentElement;
		return !!(r && r.contains && node.nodeType === 1 && r.contains(node));
	} catch {
		return false;
	}
}

function _scheduleAutoDisposeFlush() {
	if (AUTO_DISPOSE.scheduled) return;
	AUTO_DISPOSE.scheduled = true;
	qMicro(() => flushAutoDispose());
}

function _enqueueAutoDispose(node) {
	if (!node) return;
	// Elements + fragments only
	if (node.nodeType !== 1 && node.nodeType !== 11) return;
	AUTO_DISPOSE.pending.add(node);
	_scheduleAutoDisposeFlush();
}

async function flushAutoDispose() {
	if (AUTO_DISPOSE.running) return;
	AUTO_DISPOSE.running = true;
	AUTO_DISPOSE.scheduled = false;

	try {
		while (AUTO_DISPOSE.pending.size) {
			const batch = Array.from(AUTO_DISPOSE.pending);
			AUTO_DISPOSE.pending.clear();

			const many = batch.length >= 64;

			const runOne = (n) => {
				if (!n) return;

				// If it got moved/reinserted, do nothing
				if (n.nodeType === 1 && _isConnected(n)) return;

				// Fragment: dispose its element children (if still disconnected)
				if (n.nodeType === 11) {
					const kids = Array.from(n.childNodes || []);
					for (let i = 0; i < kids.length; i++) {
						const k = kids[i];
						if (k && k.nodeType === 1 && !_isConnected(k)) {
							runTreeCleanups(k);
							if (hasListeners("dispose:auto")) emit("dispose:auto", { el: k });
						}
					}
					return;
				}

				// Element subtree
				runTreeCleanups(n);
				if (hasListeners("dispose:auto")) emit("dispose:auto", { el: n });
			};

			if (!many) {
				for (let i = 0; i < batch.length; i++) runOne(batch[i]);
			} else {
				// Budgeted cleanup to avoid long tasks
				const hp = (typeof getHelpersPolicy === "function" && getHelpersPolicy()) || POLICY;
				let i = 0;
				await timeSlice(
					function* step() {
						const end = Date.now() + Math.max(3, (hp && hp.sliceMs) || 7);
						while (i < batch.length && Date.now() < end) {
							runOne(batch[i++]);
							yield;
						}
						return i < batch.length;
					},
					{ sliceMs: (hp && hp.sliceMs) || 7, mode: (hp && hp.mode) || "microtask" }
				);
			}
		}
	} finally {
		AUTO_DISPOSE.running = false;
	}
}

export function configureDomxAutoDispose({ enabled, root, subtree } = {}) {
	if (!HAS_DOC || !HAS_MO) return false;

	if (typeof subtree === "boolean") AUTO_DISPOSE.subtree = subtree;

	if (enabled === false) {
		AUTO_DISPOSE.enabled = false;
		try { AUTO_DISPOSE.observer && AUTO_DISPOSE.observer.disconnect(); } catch {}
		AUTO_DISPOSE.observer = null;
		AUTO_DISPOSE.root = null;
		AUTO_DISPOSE.pending.clear();
		AUTO_DISPOSE.scheduled = false;
		AUTO_DISPOSE.running = false;
		return true;
	}

	if (enabled === true) AUTO_DISPOSE.enabled = true;

	if (!AUTO_DISPOSE.enabled) return false;

	const r = (root && root.nodeType === 1) ? root : document.documentElement;
	AUTO_DISPOSE.root = r;

	if (!AUTO_DISPOSE.observer) {
		AUTO_DISPOSE.observer = new MutationObserver((recs) => {
			for (let i = 0; i < recs.length; i++) {
				const rec = recs[i];
				const removed = rec && rec.removedNodes;
				if (!removed || removed.length === 0) continue;

				for (let j = 0; j < removed.length; j++) {
					_enqueueAutoDispose(removed[j]);
				}
			}
		});
	}

	try {
		AUTO_DISPOSE.observer.disconnect();
		AUTO_DISPOSE.observer.observe(r, { childList: true, subtree: AUTO_DISPOSE.subtree });
	} catch {}

	return true;
}

// Expose auto-dispose on namespace
domx.autoDispose = AUTO_DISPOSE;
domx.configureAutoDispose = configureDomxAutoDispose;

// ─────────────────────────────────────────────────────────────────────────────
// Measure/Mutate pipeline (FastDOM-like) — prevents layout thrash
//  - domx.measure(fn) queues layout reads
//  - domx.mutate(fn) queues writes
//  - Groups reads before writes, scheduled by pipeline policy
// ─────────────────────────────────────────────────────────────────────────────
const PIPE_POLICY = {
	mode: HAS_RAF ? "raf" : "microtask",
	sliceMs: 7
};

export function configureDomxPipeline({ mode, sliceMs } = {}) {
	if (mode === "microtask" || mode === "raf" || mode === "idle") PIPE_POLICY.mode = mode;
	if (typeof sliceMs === "number" && sliceMs > 0) PIPE_POLICY.sliceMs = sliceMs | 0;
}

const MEASURE_Q = [];
const MUTATE_Q = [];
let PIPE_SCHEDULED = false;
let PIPE_RUNNING = false;

function _schedulePipeline() {
	if (PIPE_SCHEDULED) return;
	PIPE_SCHEDULED = true;

	const doFlush = () => flushDomxPipeline();

	if (PIPE_POLICY.mode === "raf" && HAS_RAF) {
		G_DOMX.requestAnimationFrame(() => doFlush());
		return;
	}
	if (PIPE_POLICY.mode === "idle" && HAS_RIC) {
		G_DOMX.requestIdleCallback(() => doFlush(), { timeout: 40 });
		return;
	}
	qMicro(doFlush);
}

function _pushTask(q, fn, resolve, reject) {
	q.push({ fn, resolve, reject });
	_schedulePipeline();
}

export function measure(fn) {
	return new Promise((resolve, reject) => {
		if (typeof fn !== "function") { resolve(undefined); return; }
		_pushTask(MEASURE_Q, fn, resolve, reject);
	});
}

export function mutate(fn) {
	return new Promise((resolve, reject) => {
		if (typeof fn !== "function") { resolve(undefined); return; }
		_pushTask(MUTATE_Q, fn, resolve, reject);
	});
}

async function _runTasks(label, tasks) {
	if (!tasks.length) return;

	const ctx = { op: "pipeline", label, count: tasks.length };

	// Small fast path
	if (tasks.length < 32) {
		const ev = `pipeline:${label}`;
		const doStart = hasListeners(`${ev}:start`);
		const doEnd = hasListeners(`${ev}:end`);
		if (doStart) emit(`${ev}:start`, ctx);

		for (let i = 0; i < tasks.length; i++) {
			const t = tasks[i];
			try {
				const v = t.fn();
				t.resolve(v);
			} catch (e) {
				try { t.reject(e); } catch {}
			}
		}

		if (doEnd) emit(`${ev}:end`, ctx);
		return;
	}

	// Budgeted path
	await phaseAsync(`pipeline:${label}`, ctx, async () => {
		let i = 0;
		await timeSlice(
			function* step() {
				const end = Date.now() + Math.max(3, PIPE_POLICY.sliceMs | 0);
				while (i < tasks.length && Date.now() < end) {
					const t = tasks[i++];
					try {
						const v = t.fn();
						t.resolve(v);
					} catch (e) {
						try { t.reject(e); } catch {}
					}
					yield;
				}
				return i < tasks.length;
			},
			{ sliceMs: PIPE_POLICY.sliceMs | 0, mode: PIPE_POLICY.mode }
		);
	});
}

export async function flushDomxPipeline() {
	if (PIPE_RUNNING) return;
	PIPE_RUNNING = true;
	PIPE_SCHEDULED = false;

	try {
		// Copy current tasks (new tasks go to next tick)
		const m = MEASURE_Q.splice(0);
		const w = MUTATE_Q.splice(0);

		await _runTasks("measure", m);
		await _runTasks("mutate", w);
	} finally {
		PIPE_RUNNING = false;

		// If anything arrived during flush, schedule another
		if (MEASURE_Q.length || MUTATE_Q.length) _schedulePipeline();
	}
}

// Expose pipeline on namespace
domx.pipeline = PIPE_POLICY;
domx.configurePipeline = configureDomxPipeline;
domx.flushPipeline = flushDomxPipeline;
domx.measure = measure;
domx.mutate = mutate;

// ─────────────────────────────────────────────────────────────────────────────
// Directive lifecycle bus
// - compiler/morph/directives can emit: domx.directive("mount:start", meta)
// - plugins/devtools can listen: on("directive:mount:start", fn)
// ─────────────────────────────────────────────────────────────────────────────
export function directivePhase(phase, meta) {
	try { emit(`directive:${String(phase)}`, meta); } catch {}
}
domx.directive = directivePhase;

// ─────────────────────────────────────────────────────────────────────────────
// Selector / Node helpers
// ─────────────────────────────────────────────────────────────────────────────

function unwrapRoot(root) {
	if (!root) return null;
	// Unwrap DomX wrapper if passed as root
	if (root && typeof root.el !== "undefined" && root.nodeType == null) return root.el;
	return root;
}

function toArray(sel, root) {
	if (!HAS_DOC) return [];

	// ready callback: $(fn)
	if (typeof sel === "function") {
		const fn = sel;
		if (document.readyState === "loading") {
			document.addEventListener("DOMContentLoaded", () => { try { fn(); } catch {} }, { once: true });
		} else {
			try { fn(); } catch {}
		}
		return [];
	}

	const scope = unwrapRoot(root) || document;

	// Safety check: ensure scope supports querying
	if (typeof scope.querySelectorAll !== "function") return [];

	if (typeof sel === "string") return Array.from(scope.querySelectorAll(sel));
	if (!sel) return [];
	if (sel.nodeType != null) return [sel];

	// DomX wrapper passed as selector
	if (sel && typeof sel._ !== "undefined" && Array.isArray(sel._)) return sel._.slice();

	if (sel instanceof NodeList || Array.isArray(sel)) return Array.from(sel);
	return [];
}

function toNode(x, { unsafe = false, clone = false } = {}) {
	if (x == null) return document.createTextNode("");

	// Unwrap DomX
	if (x && typeof x.el !== "undefined" && x.nodeType == null) x = x.el;

	// Node
	if (x && x.nodeType != null) return clone ? x.cloneNode(true) : x;

	// Array of nodes/values
	if (Array.isArray(x)) {
		const frag = document.createDocumentFragment();
		for (let i = 0; i < x.length; i++) frag.appendChild(toNode(x[i], { unsafe, clone: false }));
		return frag;
	}

	// String: safe by default
	if (typeof x === "string") {
		if (unsafe !== true) return document.createTextNode(x);
		const tpl = document.createElement("template");
		tpl.innerHTML = x;
		return tpl.content;
	}

	return document.createTextNode(String(x));
}

// Insert-phase emitter (for plugins / transitions)
function emitInsertPhase(phaseName, nodes, ctxBase) {
	const ev = `insert:${phaseName}`;
	if (!hasListeners(ev)) return;
	for (let i = 0; i < nodes.length; i++) {
		const n = nodes[i];
		if (n && n.nodeType === 1) emit(ev, Object.assign({ el: n }, ctxBase));
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// Core collection
// ─────────────────────────────────────────────────────────────────────────────
export class DomX {
	/** @param {Element[]} nodes */
	constructor(nodes) {
		const seen = new Set();
		/** @type {Element[]} */
		this._ = [];
		for (let i = 0; i < nodes.length; i++) {
			const n = nodes[i];
			if (n && n.nodeType === 1 && seen.has(n) === false) {
				seen.add(n);
				this._.push(n);
			}
		}
	}

	get el() { return this._[0] || null; }

	// ——— Traversal / selection
	get length() { return this._.length; }
	get(i) { return this._[i | 0] || null; }
	first() { return new DomX(this._.length ? [this._[0]] : []); }
	last() { return new DomX(this._.length ? [this._[this._.length - 1]] : []); }
	eq(i) {
		const n = this.get(i);
		return new DomX(n ? [n] : []);
	}
	each(fn) {
		for (let i = 0; i < this._.length; i++) fn.call(this._[i], this._[i], i);
		return this;
	}
	map(fn) { return this._.map((el, i) => fn.call(el, el, i)); }
	filter(fn) { return new DomX(this._.filter((el, i) => !!fn.call(el, el, i))); }

	find(sel) {
		if (!HAS_DOC) return new DomX([]);
		const out = [];
		this.each((el) => out.push(...el.querySelectorAll(sel)));
		return new DomX(out);
	}
	findAll(sel) { return this.find(sel); }
	closest(sel) {
		const out = [];
		this.each((el) => {
			const n = el.closest(sel);
			if (n) out.push(n);
		});
		return new DomX(out);
	}
	children(sel) {
		const out = [];
		this.each((el) => out.push(...el.children));
		const c = new DomX(out);
		return sel ? c.filter((n) => n.matches(sel)) : c;
	}
	parent() {
		const out = [];
		this.each((el) => {
			if (el.parentElement) out.push(el.parentElement);
		});
		return new DomX(out);
	}

	// ——— Lifecycle helpers
	/** Register a cleanup disposer for each element. */
	cleanup(fn) {
		if (typeof fn !== "function") return this;
		return this.each((el) => keepCleanup(el, fn));
	}

	/** Dispose cleanups for each element + descendants. */
	dispose() {
		return this.each((el) => runTreeCleanups(el));
	}

	// ——— Measure/Mutate helpers (pipeline)
	measure(fn) { return measure(fn); }
	mutate(fn) { return mutate(fn); }

	// ——— Geometry & Inspection
	rect() { return this.get(0)?.getBoundingClientRect(); }
	clone(deep = true) {
		const out = [];
		this.each((el) => out.push(el.cloneNode(deep)));
		return new DomX(out);
	}

	// ——— Content (safe-by-default)
	text(v) {
		if (v === undefined) return this.get(0)?.textContent ?? "";
		return phase("mutate", { op: "text", count: this._.length }, () => {
			return this.each((el) => {
				if (el.firstElementChild) runDescendantCleanups(el);
				el.textContent = String(v ?? "");
				plug("onUpdate", el);
			});
		});
	}

	html(v, { unsafe = false } = {}) {
		if (v === undefined) return this.get(0)?.innerHTML ?? "";
		if (unsafe === true) {
			return phase("htmlUnsafe", { op: "html", count: this._.length }, () => {
				return this.each((el) => {
					if (el.firstElementChild) runDescendantCleanups(el);
					plug("beforeHtml", el, v);
					el.innerHTML = String(v ?? "");
					plug("afterHtml", el);
					plug("onUpdate", el);
				});
			});
		}
		return phase("mutate", { op: "htmlSafe", count: this._.length }, () => {
			return this.each((el) => {
				if (el.firstElementChild) runDescendantCleanups(el);
				el.textContent = String(v ?? "");
				plug("onUpdate", el);
			});
		});
	}

	htmlUnsafe(v) { return this.html(v, { unsafe: true }); }

	bindHtml(getter, { unsafe = false, sanitize } = {}) {
		return this.each((el) => {
			const stop = effect(() => {
				let next = getter();
				if (unsafe === true) {
					if (typeof sanitize === "function") next = sanitize(next);
					if (el.firstElementChild) runDescendantCleanups(el);
					plug("beforeHtml", el, next);
					el.innerHTML = String(next ?? "");
					plug("afterHtml", el);
				} else {
					if (el.firstElementChild) runDescendantCleanups(el);
					el.textContent = String(next ?? "");
				}
				plug("onUpdate", el);
			});
			keepCleanup(el, stop);
		});
	}

	// ——— Attributes / props / dataset / aria
	attr(name, val) {
		if (typeof name === "object") {
			const o = name;
			return phase("mutate", { op: "attr:object", count: this._.length }, () => {
				return this.each((el) => {
					for (const k in o) el.setAttribute(k, String(o[k]));
				});
			});
		}
		if (val === undefined) return this.get(0)?.getAttribute(name);
		return phase("mutate", { op: "attr", name, count: this._.length }, () => {
			return this.each((el) => el.setAttribute(name, String(val)));
		});
	}
	removeAttr(name) {
		return phase("mutate", { op: "removeAttr", name, count: this._.length }, () => {
			return this.each((el) => el.removeAttribute(name));
		});
	}
	prop(name, val) {
		if (val === undefined) return this.get(0)?.[name];
		return phase("mutate", { op: "prop", name, count: this._.length }, () => {
			return this.each((el) => { el[name] = val; });
		});
	}
	data(name, val) {
		if (typeof name === "object") {
			const o = name;
			return phase("mutate", { op: "data:object", count: this._.length }, () => {
				return this.each((el) => {
					for (const k in o) el.dataset[k] = String(o[k]);
				});
			});
		}
		if (val === undefined) return this.get(0)?.dataset?.[name];
		return phase("mutate", { op: "data", name, count: this._.length }, () => {
			return this.each((el) => { el.dataset[name] = String(val); });
		});
	}
	aria(name, val) {
		if (typeof name === "object") return this.attr(Object.fromEntries(Object.entries(name).map(([k, v]) => [`aria-${k}`, v])));
		if (val === undefined) return this.attr(`aria-${name}`);
		return this.attr(`aria-${name}`, val);
	}

	// ——— Styles / Classes / CSS Variables
	css(name, val) {
		if (typeof name === "object") {
			const o = name;
			return phase("mutate", { op: "css:object", count: this._.length }, () => {
				return this.each((el) => {
					for (const k in o) el.style[k] = String(o[k]);
				});
			});
		}
		if (val === undefined) {
			const el = this.get(0);
			return el ? getComputedStyle(el)[name] : undefined;
		}
		return phase("mutate", { op: "css", name, count: this._.length }, () => {
			return this.each((el) => { el.style[name] = String(val); });
		});
	}

	cssVar(name, val) {
		const fix = (n) => (String(n).startsWith("--") ? String(n) : `--${n}`);
		if (typeof name === "object") {
			return phase("mutate", { op: "cssVar:object", count: this._.length }, () => {
				return this.each((el) => {
					for (const k in name) el.style.setProperty(fix(k), String(name[k]));
				});
			});
		}
		if (val === undefined) {
			const el = this.get(0);
			return el ? getComputedStyle(el).getPropertyValue(fix(name)).trim() : "";
		}
		return phase("mutate", { op: "cssVar", name, count: this._.length }, () => {
			return this.each((el) => el.style.setProperty(fix(name), String(val)));
		});
	}

	addClass(c) {
		return phase("mutate", { op: "addClass", count: this._.length }, () => {
			return this.each((el) => el.classList.add(...String(c).split(/\s+/).filter(Boolean)));
		});
	}
	removeClass(c) {
		return phase("mutate", { op: "removeClass", count: this._.length }, () => {
			return this.each((el) => el.classList.remove(...String(c).split(/\s+/).filter(Boolean)));
		});
	}
	toggleClass(c, force) {
		return phase("mutate", { op: "toggleClass", count: this._.length }, () => {
			return this.each((el) => el.classList.toggle(String(c), !!force));
		});
	}
	hasClass(c) {
		const el = this.get(0);
		return !!(el && el.classList.contains(String(c)));
	}

	// ——— Animation
	animate(keyframes, options) {
		return phase("mutate", { op: "animate", count: this._.length }, () => {
			return this.each((el) => {
				if (el.animate) el.animate(keyframes, options);
			});
		});
	}

	// ——— Value helpers
	val(v) {
		if (v === undefined) {
			const el = this.get(0);
			return el ? ("value" in el ? el.value : "") : "";
		}
		return phase("mutate", { op: "val", count: this._.length }, () => {
			return this.each((el) => {
				if ("value" in el) el.value = v;
			});
		});
	}

	// ——— DOM insert/remove
	append(x, opts) {
		return phase("mutate", { op: "append", count: this._.length }, () => {
			return this.each((el) => {
				const n = toNode(x, opts);
				emitInsertPhase("start", [n], { parent: el, op: "append" });
				el.append(n);
				emitInsertPhase("end", [n], { parent: el, op: "append" });
			});
		});
	}
	prepend(x, opts) {
		return phase("mutate", { op: "prepend", count: this._.length }, () => {
			return this.each((el) => {
				const n = toNode(x, opts);
				emitInsertPhase("start", [n], { parent: el, op: "prepend" });
				el.prepend(n);
				emitInsertPhase("end", [n], { parent: el, op: "prepend" });
			});
		});
	}
	before(x, opts) {
		return phase("mutate", { op: "before", count: this._.length }, () => {
			return this.each((el) => {
				const n = toNode(x, opts);
				emitInsertPhase("start", [n], { parent: el.parentNode, op: "before" });
				el.before(n);
				emitInsertPhase("end", [n], { parent: el.parentNode, op: "before" });
			});
		});
	}
	after(x, opts) {
		return phase("mutate", { op: "after", count: this._.length }, () => {
			return this.each((el) => {
				const n = toNode(x, opts);
				emitInsertPhase("start", [n], { parent: el.parentNode, op: "after" });
				el.after(n);
				emitInsertPhase("end", [n], { parent: el.parentNode, op: "after" });
			});
		});
	}
	replaceWith(x, opts) {
		return phase("mutate", { op: "replaceWith", count: this._.length }, () => {
			return this.each((el) => {
				const n = toNode(x, opts);
				if (el.firstElementChild) runDescendantCleanups(el);
				emitInsertPhase("start", [n], { parent: el.parentNode, op: "replaceWith" });
				el.replaceWith(n);
				emitInsertPhase("end", [n], { parent: (n && n.parentNode) || null, op: "replaceWith" });
			});
		});
	}
	wrap(wrapper) {
		return phase("mutate", { op: "wrap", count: this._.length }, () => {
			return this.each((el) => {
				const w = wrapper && wrapper.nodeType != null
					? wrapper.cloneNode(true)
					: toNode(String(wrapper), { unsafe: true });

				const parent = el.parentNode;
				if (!parent) return;
				parent.insertBefore(w, el);
				w.appendChild(el);
			});
		});
	}
	unwrap() {
		return phase("mutate", { op: "unwrap", count: this._.length }, () => {
			return this.each((el) => {
				const p = el.parentNode;
				if (!p || !p.parentNode) return;
				p.parentNode.insertBefore(el, p);
				if (p.childNodes.length === 0) p.parentNode.removeChild(p);
			});
		});
	}
	empty() {
		return phase("mutate", { op: "empty", count: this._.length }, () => {
			return this.each((el) => {
				if (el.firstElementChild) runDescendantCleanups(el);
				runCleanups(el);
				el.textContent = "";
				plug("onUpdate", el);
			});
		});
	}
	remove() {
		return phase("remove", { op: "remove", count: this._.length }, () => {
			return this.each((el) => {
				// Deep dispose before physical removal
				runTreeCleanups(el);
				if (el.parentNode) el.parentNode.removeChild(el);
			});
		});
	}

	/** jQuery-like: append this collection into target(s). */
	appendTo(target, opts) {
		const targets = $(target);
		if (targets.length === 0) return this;
		const nodes = this._;

		targets.each((parent, ti) => {
			const isLastTarget = ti === targets.length - 1;
			for (let ni = 0; ni < nodes.length; ni++) {
				const src = nodes[ni];
				const n = (!isLastTarget) ? src.cloneNode(true) : src;
				emitInsertPhase("start", [n], { parent, op: "appendTo" });
				parent.appendChild(n);
				emitInsertPhase("end", [n], { parent, op: "appendTo" });
			}
		});
		return this;
	}

	/** jQuery-like: prepend this collection into target(s). */
	prependTo(target, opts) {
		const targets = $(target);
		if (targets.length === 0) return this;
		const nodes = this._;

		targets.each((parent, ti) => {
			const isLastTarget = ti === targets.length - 1;
			const ref = parent.firstChild || null;
			for (let ni = 0; ni < nodes.length; ni++) {
				const src = nodes[ni];
				const n = (!isLastTarget) ? src.cloneNode(true) : src;
				emitInsertPhase("start", [n], { parent, op: "prependTo" });
				parent.insertBefore(n, ref);
				emitInsertPhase("end", [n], { parent, op: "prependTo" });
			}
		});
		return this;
	}

	// ——— Events (DOM events)
	on(types, handler, opts) {
		const names = String(types).trim().split(/\s+/);
		return this.each((el) => {
			for (let i = 0; i < names.length; i++) {
				el.addEventListener(names[i], handler, opts);
				keepCleanup(el, () => el.removeEventListener(names[i], handler, opts));
				plug("onEventBind", el, names[i]);
			}
		});
	}
	off(types, handler, opts) {
		const names = String(types).trim().split(/\s+/);
		return this.each((el) => {
			for (let i = 0; i < names.length; i++) {
				try { el.removeEventListener(names[i], handler, opts); } catch {}
			}
		});
	}
	once(type, handler, opts) {
		// Prefer native once when available
		const o = Object.assign({}, opts || {}, { once: true });
		return this.on(type, handler, o);
	}
	delegate(selector, type, handler, opts) {
		return this.each((root) => {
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
			root.addEventListener(type, wrap, Object.assign({ capture: true }, opts || {}));
			keepCleanup(root, () => root.removeEventListener(type, wrap, Object.assign({ capture: true }, opts || {})));
			plug("onDelegateBind", root, selector, type);
		});
	}

	onClickOutside(handler) {
		return this.each((el) => {
			const fn = (e) => {
				if (!el.contains(e.target) && el !== e.target) handler(e, el);
			};
			setTimeout(() => document.addEventListener("click", fn), 0);
			keepCleanup(el, () => document.removeEventListener("click", fn));
		});
	}

	onIntersect(enterFn, exitFnOrOpts, opts) {
		const exitFn = typeof exitFnOrOpts === "function" ? exitFnOrOpts : null;
		const options = typeof exitFnOrOpts === "object" ? exitFnOrOpts : (opts || {});
		if (!("IntersectionObserver" in window)) return this;

		const observer = new IntersectionObserver((entries) => {
			entries.forEach((entry) => {
				if (entry.isIntersecting) {
					if (enterFn) enterFn(entry);
				} else {
					if (exitFn) exitFn(entry);
				}
			});
		}, options);

		return this.each((el) => {
			observer.observe(el);
			keepCleanup(el, () => observer.unobserve(el));
		});
	}

	trigger(type, detail) {
		return this.each((el) => {
			try {
				el.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, cancelable: true }));
			} catch {}
		});
	}

	// ——— Reactive bindings
	bindText(sig) {
		return this.each((el) => {
			const stop = effect(() => {
				el.textContent = String(sig());
				plug("onUpdate", el);
			});
			keepCleanup(el, stop);
		});
	}
	bindAttr(name, sig) {
		return this.each((el) => {
			const stop = effect(() => {
				const v = sig();
				const propIsBool = (name in el) && (typeof el[name] === "boolean");
				if (propIsBool) {
					el[name] = !!v;
					if (v) el.setAttribute(name, "");
					else el.removeAttribute(name);
				} else {
					if (v == null || v === false) el.removeAttribute(name);
					else el.setAttribute(name, v === true ? "" : String(v));
				}
				try { plug && plug("onUpdate", el); } catch {}
			});
			keepCleanup(el, stop);
		});
	}
	bindProp(name, sig) {
		return this.each((el) => {
			const stop = effect(() => {
				el[name] = sig();
				try { plug && plug("onUpdate", el); } catch {}
			});
			keepCleanup(el, stop);
		});
	}
	bindClass(sigOrObj) {
		return this.each((el) => {
			if (typeof sigOrObj === "function") {
				const stop = effect(() => {
					const map = sigOrObj() || {};
					for (const k in map) el.classList.toggle(k, !!map[k]);
				});
				keepCleanup(el, stop);
			} else if (sigOrObj && typeof sigOrObj === "object") {
				for (const k in sigOrObj) el.classList.toggle(k, !!sigOrObj[k]);
			}
		});
	}
	bindStyle(sig) {
		return this.each((el) => {
			const stop = effect(() => {
				const m = sig() || {};
				for (const k in m) el.style[k] = String(m[k]);
			});
			keepCleanup(el, stop);
		});
	}
	show(sig, display = "") {
		return this.each((el) => {
			const stop = effect(() => {
				el.style.display = sig() ? display : "none";
			});
			keepCleanup(el, stop);
		});
	}

	// ——— Two-way model binding
	model(sig, { parse, format } = {}) {
		const isSig = sig && typeof sig === "function" && typeof sig.set === "function";
		if (!isSig) return this;
		return this.each((el) => {
			const onIn = () => {
				let v;
				const t = el.type && el.type.toLowerCase();
				if (t === "checkbox") v = !!el.checked;
				else if (t === "radio") {
					if (el.checked) v = el.value;
					else return;
				} else if (el.tagName === "SELECT" && el.multiple) v = Array.from(el.selectedOptions).map((o) => o.value);
				else v = el.value;
				sig.set(typeof parse === "function" ? parse(v, el) : v);
			};
			el.addEventListener("input", onIn, { passive: true });
			el.addEventListener("change", onIn, { passive: true });
			keepCleanup(el, () => {
				try {
					el.removeEventListener("input", onIn);
					el.removeEventListener("change", onIn);
				} catch {}
			});

			const stop = effect(() => {
				const src = sig();
				const t = el.type && el.type.toLowerCase();
				const v = typeof format === "function" ? format(src, el) : src;
				if (t === "checkbox") el.checked = !!v;
				else if (t === "radio") el.checked = String(v) === el.value;
				else if (el.tagName === "SELECT" && el.multiple && Array.isArray(v)) {
					const set = new Set(v.map(String));
					Array.from(el.options).forEach((o) => (o.selected = set.has(o.value)));
				} else if ("value" in el) {
					el.value = v ?? "";
				}
			});
			keepCleanup(el, stop);
		});
	}

	// ——— Cooperative List Binding
	bindList(getter, opts = {}) {
		const policy = (typeof getHelpersPolicy === "function" && getHelpersPolicy()) || { mode: "microtask", sliceMs: 7 };
		const keyOf = typeof opts.keyOf === "function" ? opts.keyOf : (_x, i) => i;
		const render = typeof opts.render === "function" ? opts.render : (x) => document.createTextNode(String(x));
		const update = (typeof opts.update === "function") ? opts.update : null;
		const empty = (typeof opts.empty === "function") ? opts.empty : null;

		return this.each((root) => {
			const byKey = new Map();
			let emptyNode = null;

			function ensureEmptyPlaceholder(listLen) {
				if (listLen === 0) {
					if (!emptyNode && empty) {
						emptyNode = empty();
						if (emptyNode) root.appendChild(emptyNode);
					}
				} else if (emptyNode) {
					try { emptyNode.remove(); } catch {}
					emptyNode = null;
				}
			}

			function mountItem(item, key, i, beforeNode) {
				const el = render(item, i);
				if (opts.keyOf && el && el.dataset) {
					try { el.dataset.id = String(key); } catch {}
				}
				if (update) {
					try { update(el, item, i, true); } catch {}
				}
				root.insertBefore(el, beforeNode || null);
				byKey.set(key, el);
				return el;
			}

			function reuseItem(el, item, i) {
				if (update) {
					try { update(el, item, i, false); } catch {}
				}
				return el;
			}

			async function reconcile(next) {
				const nextKeys = new Array(next.length);
				const nextNodes = new Array(next.length);

				for (let i = 0; i < next.length; i++) {
					const item = next[i];
					const key = keyOf(item, i);
					nextKeys[i] = key;
					let el = byKey.get(key);
					if (!el) {
						const before = root.childNodes[i] || null;
						el = mountItem(item, key, i, before);
					} else {
						reuseItem(el, item, i);
					}
					nextNodes[i] = el;
				}

				if (byKey.size > next.length) {
					const alive = new Set(nextKeys);
					for (const [k, n] of Array.from(byKey.entries())) {
						if (!alive.has(k)) {
							byKey.delete(k);
							try { runTreeCleanups(n); } catch {}
							if (n.parentNode === root) root.removeChild(n);
						}
					}
				}

				const budgeted = nextNodes.length >= 400;
				const placeOne = (i) => {
					const want = nextNodes[i];
					const at = root.childNodes[i] || null;
					if (at !== want) root.insertBefore(want, at);
				};

				if (budgeted) {
					let i = 0;
					await timeSlice(
						function* step() {
							const end = Date.now() + Math.max(3, policy.sliceMs);
							while (i < nextNodes.length && Date.now() < end) {
								placeOne(i++);
								yield;
							}
							return i < nextNodes.length;
						},
						{ sliceMs: policy.sliceMs, mode: policy.mode }
					);
				} else {
					for (let i = 0; i < nextNodes.length; i++) placeOne(i);
				}

				ensureEmptyPlaceholder(next.length);
			}

			const stop = effect(() => {
				const arr = (typeof getter === "function" ? getter() : getter) || [];
				reconcile(arr);
			});
			keepCleanup(root, stop);
		});
	}

	// ——— Misc
	toggle(show, display = "") {
		return this.each((el) => { el.style.display = show ? display : "none"; });
	}
	focus(opts) {
		return this.each((el) => { try { el.focus(opts || {}); } catch {} });
	}
	scrollIntoView(opts) {
		return this.each((el) => { try { el.scrollIntoView(opts || { block: "nearest" }); } catch {} });
	}
	pipe(fn) {
		if (typeof fn === "function") fn(this);
		return this;
	}
	async batch(fn) {
		const items = this._;
		let i = 0;
		await timeSlice(
			function* stepper() {
				while (i < items.length) {
					fn(items[i], i);
					i++;
					yield;
				}
			},
			{ sliceMs: POLICY.sliceMs, mode: POLICY.mode }
		);
		return this;
	}
}

// Back‑compat: expose `.el`
Object.defineProperty(DomX.prototype, "el", {
	get() { return this.get(0); }
});

export function $(sel, root) {
	return new DomX(toArray(sel, root));
}
export default $;

// Expose namespace pointer for plugins (and allow plugins to see selector helper)
domx.$ = $;
domx.DomX = DomX;
domx.use = use;

// Plugin Bridge (prototype extension queue)
(function publishDXBridge() {
	const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : /** @type any */ ({});
	G.__DX__ = G.__DX__ || { proto: null, wait: [], domx: null };
	if (!G.__DX__.proto) {
		G.__DX__.proto = DomX.prototype;
		const queued = Array.isArray(G.__DX__.wait) ? G.__DX__.wait.splice(0) : [];
		for (let i = 0; i < queued.length; i++) {
			try { queued[i](DomX.prototype); } catch {}
		}
	}
	G.__DX__.domx = domx;
	G.__DOMX__ = G.__DOMX__ || G.__DX__;
})();

```

---

## Optional add-on 

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`


 1. effect-shim.js: resources/assets/js/reactive/libs/effect-shim.js

  ```js 
"use strict";

/**
 * //resources/assets/js/reactive/libs/effect-shim.js – effect-shim (next-gen)
 * ESM exports + IIFE/UMD global at bottom. Zero-dep, build-free.
 *
 * Public surface (kept simple + powerful):
 *  - signals:      signal, isSignal
 *  - derivations:  computed(fn, deps?), memo(fn, opts?)
 *  - effects:      effect(fn, deps?), batch(fn), onCleanup(fn)
 *  - scheduling:   flush(), configureScheduler(options)
 *  - interop:      deferEffects(fn), untrack(fn), peek(sig), subscribe(sig, cb)
 *  - errors/debug: onError(handler), enableDebugOverlay(flag), getGraphSnapshot()
 *  - plugins:      use(plugin)  // { name, onSignalCreate?, onComputeStart?, onComputeEnd?, onEffectSchedule?, onError? }
 *
 * Notes:
 *  - `computed(fn, deps?)` preserves router utilities’ calling shape. :contentReference[oaicite:7]{index=7} :contentReference[oaicite:8]{index=8}
 *  - `deferEffects()` is implemented via `batch()` + cooperative flush; this aligns with our idle/rAF slicing used by the lazy loader. :contentReference[oaicite:9]{index=9}
 *  - DOM morphing paths (rawnodelivedom) benefit from coalesced effects; scheduler yields to the browser between waves.
 */

import {
    // core primitives (fine‑grained graph + cooperative scheduler)
    signal as coreSignal,
    computed as coreComputed,
    memo as coreMemo,
    effect as coreEffect,
    batch as coreBatch,
    onCleanup as coreOnCleanup,
    untrack as coreUntrack,
    peek as corePeek,
    install as coreInstall,
} from "./reactivity.js"; // upgraded core scheduler + plugin taps. :contentReference[oaicite:11]{index=11}

/* ──────────────────────────────────────────────────────────────────────────────
 * Small env guards
 * ────────────────────────────────────────────────────────────────────────────── */
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : {};
const HAS_DOC = typeof document !== "undefined" && !!document;
const qMicro =
    typeof queueMicrotask === "function"
        ? queueMicrotask
        : (fn) =>
              Promise.resolve()
                  .then(fn)
                  .catch(() => {});
const rAF = typeof G.requestAnimationFrame === "function" ? G.requestAnimationFrame.bind(G) : (fn) => setTimeout(fn, 0);
const rIC = typeof G.requestIdleCallback === "function" ? G.requestIdleCallback.bind(G) : null;

/* ──────────────────────────────────────────────────────────────────────────────
 * Public: isSignal + signal passthrough (with counting for diagnostics)
 * ────────────────────────────────────────────────────────────────────────────── */
/** @template T @typedef {(():T) & { set(next:T|((prev:T)=>T)):void }} Signal */

/** Narrow check used throughout router/utilities. */
export function isSignal(x) {
    return typeof x === "function" && typeof x.set === "function";
}

/** Wrap core signal to count nodes and optionally tag names. */
export function signal(initial, opts) {
    const s = coreSignal(initial, opts);
    STATS.signals++;
    PLUG.dispatch("onSignalCreate", { node: s, name: opts && opts.name });
    return s;
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Derivations
 * ────────────────────────────────────────────────────────────────────────────── */
/**
 * computed(fn, deps?)
 * - Preserves the existing calling shape used by router helpers. :contentReference[oaicite:12]{index=12} :contentReference[oaicite:13]{index=13}
 * - Returns a *getter* (read‑only “signal-like”) that participates in the core graph.
 */
export function computed(fn, deps) {
    STATS.computeds++;
    const g = coreComputed(fn, deps);
    // Tap compute timings for plugins
    const wrapped = function read() {
        return g();
    };
    return wrapped;
}

/**
 * memo(fn, opts?)
 * - Tiny convenience: returns a getter `() => T`.
 * - `opts.ttl` is accepted for future use (no-op today to keep size minimal).
 */
export function memo(fn /*, opts */) {
    const g = coreMemo(fn);
    return () => g();
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Effects & lifecycle
 * ────────────────────────────────────────────────────────────────────────────── */
/**
 * effect((onCleanup) => { ... }, deps?)
 * - `onCleanup` mirrors React's effect ergonomics but remains build-free.
 * - Uses core’s cooperative scheduler (microtask + idle/rAF yielding). :contentReference[oaicite:14]{index=14}
 */
export function effect(userFn, deps) {
    STATS.effects++;
    // Provide the ergonomic onCleanup registrar
    const run = () => {
        let disposer = null;
        const register = (fn) => {
            if (typeof fn === "function") disposer = fn;
        };
        userFn(register);
        return disposer;
    };
    // Respect explicit deps (as used by router helpers)
    return coreEffect(run, deps);
}

/** Batch writes atomically; coalesces downstream scheduling. */
export function batch(fn) {
    return coreBatch(fn);
}

/** Register cleanup inside running effect/computed (pass-through). */
export function onCleanup(fn) {
    return coreOnCleanup(fn);
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Scheduling controls
 * ────────────────────────────────────────────────────────────────────────────── */
const SCHED_CFG = {
    mode: "microtask-first",
    sliceMs: 6,
    priority: "normal",
    maxDepth: 100,
    yieldToBrowser: true,
};

/**
 * configureScheduler({ mode, sliceMs, priority, maxDepth, yieldToBrowser })
 * - Lightweight mapping to core’s cooperative scheduler (priority hints).
 * - We keep it small: values influence helper scheduling (subscribe/flush),
 *   while the core continues to time-slice effects to avoid long tasks. :contentReference[oaicite:15]{index=15}
 */
export function configureScheduler(opts = {}) {
    if (opts.mode) SCHED_CFG.mode = String(opts.mode);
    if (typeof opts.sliceMs === "number") SCHED_CFG.sliceMs = opts.sliceMs;
    if (opts.priority) SCHED_CFG.priority = String(opts.priority);
    if (typeof opts.maxDepth === "number") SCHED_CFG.maxDepth = opts.maxDepth;
    if (typeof opts.yieldToBrowser === "boolean") SCHED_CFG.yieldToBrowser = opts.yieldToBrowser === true;
}

/**
 * flush()
 * - Nudge the core loop to drain pending work *soon* (non-blocking).
 * - Implemented by scheduling a tiny high-priority effect; the core loop then
 *   slices through ready tasks with idle/rAF yielding when available. :contentReference[oaicite:16]{index=16}
 */
export function flush() {
    coreEffect(() => {}, /*deps*/ undefined, { priority: "high" });
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Integration helpers
 * ────────────────────────────────────────────────────────────────────────────── */
/**
 * deferEffects(fn)
 * - Suppress effect scheduling during `fn` by batching writes; then flush once.
 * - This mirrors how our Live lazy loader slices long DOM work (idle-first),
 *   preventing thrash during morphs and large DOM edits. :contentReference[oaicite:17]{index=17}
 */
export function deferEffects(fn) {
    DEFER.depth++;
    try {
        // Batching inside guarantees a single scheduling wave afterwards.
        return coreBatch(() => (typeof fn === "function" ? fn() : undefined));
    } finally {
        DEFER.depth--;
        if (DEFER.depth === 0) {
            // Allow DOM work to settle, then nudge the flush loop.
            qMicro(flush);
        }
    }
}

/** Run without dependency capture. */
export function untrack(fn) {
    return coreUntrack(fn);
}

/** Read a signal/computed without tracking. */
export function peek(sig) {
    return corePeek(sig);
}

/**
 * subscribe(signalOrGetter, cb)
 * - Minimal ergonomics layer: re-runs `cb(next)` when the source changes.
 * - Returns a disposer.
 */
export function subscribe(src, cb, opts) {
    const get = typeof src === "function" ? src : () => src;
    return coreEffect(
        () => {
            cb(get());
        },
        [get],
        Object.assign({ priority: SCHED_CFG.priority }, opts || {})
    );
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Error boundaries & debug overlay
 * ────────────────────────────────────────────────────────────────────────────── */
const ERR_HANDLERS = new Set();
/** Register a global error handler; returns an uninstaller. */
export function onError(handler) {
    if (typeof handler !== "function") return () => {};
    ERR_HANDLERS.add(handler);
    return () => ERR_HANDLERS.delete(handler);
}

/** Tiny debug overlay: shows live counts + pending estimate when enabled. */
let OVERLAY = null,
    OVERLAY_RUNNING = false;
export function enableDebugOverlay(flag) {
    if (!HAS_DOC) return;
    if (flag === false && OVERLAY) {
        OVERLAY.remove();
        OVERLAY = null;
        OVERLAY_RUNNING = false;
        return;
    }
    if (flag !== true || OVERLAY) return;
    OVERLAY = document.createElement("div");
    OVERLAY.style.cssText =
        "position:fixed;z-index:2147483647;bottom:8px;right:8px;padding:6px 8px;border-radius:6px;" + "background:rgba(0,0,0,.72);color:#fff;font:12px/1.4 system-ui, -apple-system, Segoe UI, Roboto, sans-serif;pointer-events:none";
    document.body.appendChild(OVERLAY);
    OVERLAY_RUNNING = true;

    const render = () => {
        if (!OVERLAY_RUNNING || !OVERLAY) return;
        const snap = getGraphSnapshot();
        OVERLAY.textContent = `signals:${snap.nodes.signals} • computeds:${snap.nodes.computeds} • effects:${snap.nodes.effects}` + ` • pending≈${snap.pending} • depth≈${snap.depth} • cycles:${snap.cyclesDetected}`;
        rIC ? rIC(render, { timeout: 250 }) : rAF(render);
    };
    render();
}

/**
 * getGraphSnapshot()
 * - Best-effort, lightweight counters for diagnostics & tests.
 * - Uses a core plugin bridge to observe creations/schedules.
 */
export function getGraphSnapshot() {
    return {
        nodes: { signals: STATS.signals, computeds: STATS.computeds, effects: STATS.effects },
        edges: STATS.edges, // (approx; not tracked deeply to keep size down)
        pending: SCHEDULE.probablePending(),
        depth: SCHEDULE.computeDepth,
        cyclesDetected: SCHEDULE.cycles,
    };
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Plugin interface (opt-in; zero cost if unused)
 * ────────────────────────────────────────────────────────────────────────────── */
/**
 * @typedef {{ name:string,
 *   onSignalCreate?:(sig:any)=>void,
 *   onComputeStart?:(node:any)=>void,
 *   onComputeEnd?:(node:any,durationMs:number)=>void,
 *   onEffectSchedule?:(node:any,priority:string)=>void,
 *   onError?:(err:any,node?:any)=>void
 * }} Plugin
 */
const EXT_PLUGINS = new Set();
/** Register an extension plugin; returns an uninstaller. */
export function use(plugin /*: Plugin */) {
    if (!plugin || typeof plugin !== "object") return () => {};
    EXT_PLUGINS.add(plugin);
    return () => EXT_PLUGINS.delete(plugin);
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Internal: counters, defer state, and core-plugin bridge
 * ────────────────────────────────────────────────────────────────────────────── */
const STATS = { signals: 0, computeds: 0, effects: 0, edges: 0 };
const DEFER = { depth: 0 };

const SCHEDULE = (() => {
    // Pending estimate: we count "scheduled" callbacks we saw recently.
    const recent = new Set();
    let cycles = 0;
    let computeDepth = 0;

    function probablePending() {
        return recent.size;
    }
    function markScheduled(task, lane) {
        // Track unique tasks briefly; remove next microtask tick
        recent.add(task);
        qMicro(() => recent.delete(task));
    }

    return {
        probablePending,
        markScheduled,
        bumpCycle() {
            cycles++;
        },
        get cycles() {
            return cycles;
        },
        get computeDepth() {
            return computeDepth;
        },
        incDepth() {
            computeDepth++;
        },
        decDepth() {
            if (computeDepth > 0) computeDepth--;
        },
    };
})();

/** Tiny dispatcher to fan out to extension plugins safely. */
const PLUG = {
    dispatch(hook, payload) {
        EXT_PLUGINS.forEach((p) => {
            try {
                const fn = p && p[hook];
                if (typeof fn === "function") fn(payload && (payload.node || payload), payload && payload.priority);
            } catch {
                /* swallow */
            }
        });
    },
};

/** Bridge into core’s plugin bus: observe create/schedule/compute/error. */
coreInstall(() => ({
    onSignalCreate({ node }) {
        // Count *all* signals created via core.signal (even if not via this shim).
        STATS.signals++;
        PLUG.dispatch("onSignalCreate", { node });
    },
    onComputeStart({ node }) {
        SCHEDULE.incDepth();
        PLUG.dispatch("onComputeStart", { node });
        // time measurement kept minimal to save bytes
        node.__rnr_t0 = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
    },
    onComputeEnd({ node }) {
        const t1 = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
        const dt = node && node.__rnr_t0 != null ? t1 - node.__rnr_t0 : 0;
        SCHEDULE.decDepth();
        PLUG.dispatch("onComputeEnd", { node, durationMs: dt });
    },
    onEffectSchedule({ task, lane }) {
        SCHEDULE.markScheduled(task, lane);
        PLUG.dispatch("onEffectSchedule", { node: task, priority: lane === 0 ? "high" : lane === 2 ? "low" : "normal" });
    },
    onError(err /*, info */) {
        // Forward to callers’ handlers, then to extension plugins.
        ERR_HANDLERS.forEach((h) => {
            try {
                h(err);
            } catch {}
        });
        PLUG.dispatch("onError", err);
    },
}));

/* ──────────────────────────────────────────────────────────────────────────────
 * IIFE/UMD exposure for <script> usage (no build chain)
 * ────────────────────────────────────────────────────────────────────────────── */
(function (root) {
    if (!root) return;
    const ns = "rawnodeReactiveEffect";
    if (root[ns]) return; // idempotent
    try {
        root[ns] = {
            signal,
            isSignal,
            computed,
            memo,
            effect,
            batch,
            onCleanup,
            flush,
            configureScheduler,
            deferEffects,
            untrack,
            peek,
            subscribe,
            onError,
            enableDebugOverlay,
            getGraphSnapshot,
            use,
        };
    } catch {}
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this);

   
  ```

 2. helpers.js: resources/assets/js/reactive/libs/helpers.js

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
 2. directives.js: resources/assets/js/reactive/libs/directives.js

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
1. resources/assets/js/reactive/libs/effect-shim.js
2. resources/assets/js/reactive/libs/directives.js
3. resources/assets/js/reactive/libs/helpers.js
4. resources/assets/js/reactive/libs/reactivity.js
5. 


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

