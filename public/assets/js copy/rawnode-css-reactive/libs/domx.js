/* eslint-env es2020, browser */
"use strict";

// resources/assets/js/rawnode-css-reactive/libs/domx.js

/**
 * DomX — build‑free, chainable DOM utility with cooperative scheduling
 * and signal‑aware bindings. Safe by default (strings → Text nodes).
 *
 * Public:
 * - $(), default export
 * - configureDomxScheduler({ mode:'microtask'|'raf'|'idle', sliceMs })
 * - use(plugin)               // plugin bus
 * - DomX (class)              // optional direct access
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
// Plugin & Internal Utils
// ─────────────────────────────────────────────────────────────────────────────
const PLUGS = new Set();
export function use(p) {
	if (p && typeof p === "object") PLUGS.add(p);
	return () => PLUGS.delete(p);
}
function plug(name, ...args) {
	PLUGS.forEach((p) => {
		try {
			typeof p[name] === "function" && p[name](...args);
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
function toArray(sel, root) {
    if (!HAS_DOC) return [];

    // 1. Unwrap DomX wrapper if passed as root
    let context = root;
    // If it acts like a wrapper (has .el) and isn't a DOM node itself
    if (context && typeof context.el !== 'undefined' && context.nodeType == null) {
        context = context.el;
    }

    // 2. Default to document if context is null/undefined
    const scope = context || document;

    // 3. Safety Check: Ensure the scope actually supports querying
    // (Prevents the "querySelectorAll is not a function" crash)
    if (typeof scope.querySelectorAll !== 'function') {
        return [];
    }

    if (typeof sel === "string") return Array.from(scope.querySelectorAll(sel));
    if (!sel) return [];
    if (sel.nodeType != null) return [sel];
    if (sel instanceof NodeList || Array.isArray(sel)) return Array.from(sel);
    return [];
}
// function toArray(sel, root) {
// 	if (!HAS_DOC) return [];
// 	if (typeof sel === "string") return Array.from((root || document).querySelectorAll(sel));
// 	if (!sel) return [];
// 	if (sel.nodeType != null) return [sel];
// 	if (sel instanceof NodeList || Array.isArray(sel)) return Array.from(sel);
// 	return [];
// }
function toNode(x, { unsafe = false } = {}) {
	if (x == null) return document.createTextNode("");
	if (x && x.nodeType != null) return x;
	if (typeof x === "string") {
		if (unsafe !== true) return document.createTextNode(x);
		const tpl = document.createElement("template");
		tpl.innerHTML = x;
		return tpl.content;
	}
	return document.createTextNode(String(x));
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

	get el() { return Array.isArray(this._) ? (this._[0] || null) : (this._ || null); }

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

	// ——— Geometry & Inspection (UPGRADED)
	/** Get bounding client rect of the first element */
	rect() {
		return this.get(0)?.getBoundingClientRect();
	}

	/** Clone elements (deep by default) */
	clone(deep = true) {
		const out = [];
		this.each(el => out.push(el.cloneNode(deep)));
		return new DomX(out);
	}

	// ——— Content (safe-by-default)
	text(v) {
		if (v === undefined) return this.get(0)?.textContent ?? "";
		return this.each((el) => {
			el.textContent = String(v ?? "");
			plug("onUpdate", el);
		});
	}
	html(v, { unsafe = false } = {}) {
		if (v === undefined) return this.get(0)?.innerHTML ?? "";
		return this.each((el) => {
			if (unsafe === true) {
				plug("beforeHtml", el, v);
				el.innerHTML = String(v ?? "");
				plug("afterHtml", el);
			} else {
				el.textContent = String(v ?? "");
			}
			plug("onUpdate", el);
		});
	}
	htmlUnsafe(v) { return this.html(v, { unsafe: true }); }

	bindHtml(getter, { unsafe = false, sanitize } = {}) {
		return this.each((el) => {
			const stop = effect(() => {
				let next = getter();
				if (unsafe === true) {
					if (typeof sanitize === "function") next = sanitize(next);
					plug("beforeHtml", el, next);
					el.innerHTML = String(next ?? "");
					plug("afterHtml", el);
				} else {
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
			return this.each((el) => {
				for (const k in o) el.setAttribute(k, String(o[k]));
			});
		}
		if (val === undefined) return this.get(0)?.getAttribute(name);
		return this.each((el) => el.setAttribute(name, String(val)));
	}
	removeAttr(name) { return this.each((el) => el.removeAttribute(name)); }
	prop(name, val) {
		if (val === undefined) return this.get(0)?.[name];
		return this.each((el) => { el[name] = val; });
	}
	data(name, val) {
		if (typeof name === "object") {
			const o = name;
			return this.each((el) => {
				for (const k in o) el.dataset[k] = String(o[k]);
			});
		}
		if (val === undefined) return this.get(0)?.dataset?.[name];
		return this.each((el) => { el.dataset[name] = String(val); });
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
			return this.each((el) => {
				for (const k in o) el.style[k] = String(o[k]);
			});
		}
		if (val === undefined) {
			 const el = this.get(0);
			 return el ? getComputedStyle(el)[name] : undefined;
		}
		return this.each((el) => { el.style[name] = String(val); });
	}

	/** Set/Get CSS Custom Properties (--var) */
	cssVar(name, val) {
		const fix = n => n.startsWith('--') ? n : `--${n}`;
		if (typeof name === "object") {
			 return this.each((el) => {
				for (const k in name) el.style.setProperty(fix(k), String(name[k]));
			});
		}
		if (val === undefined) {
			const el = this.get(0);
			return el ? getComputedStyle(el).getPropertyValue(fix(name)).trim() : "";
		}
		return this.each(el => el.style.setProperty(fix(name), String(val)));
	}

	addClass(c) {
		return this.each((el) => el.classList.add(...String(c).split(/\s+/).filter(Boolean)));
	}
	removeClass(c) {
		return this.each((el) => el.classList.remove(...String(c).split(/\s+/).filter(Boolean)));
	}
	toggleClass(c, force) {
		return this.each((el) => el.classList.toggle(String(c), !!force));
	}
	hasClass(c) {
		const el = this.get(0);
		return !!(el && el.classList.contains(String(c)));
	}

	// ——— Animation (UPGRADED: Web Animations API)
	/** * Native WAAPI animation.
	 * .animate({ opacity: [0, 1] }, 500)
	 */
	animate(keyframes, options) {
		return this.each(el => {
			if (el.animate) el.animate(keyframes, options);
		});
	}

	// ——— Value helpers
	val(v) {
		if (v === undefined) {
			const el = this.get(0);
			return el ? ("value" in el ? el.value : "") : "";
		}
		return this.each((el) => {
			if ("value" in el) el.value = v;
		});
	}

	// ——— DOM insert/remove
	append(x, opts) { return this.each((el) => el.append(toNode(x, opts))); }
	prepend(x, opts) { return this.each((el) => el.prepend(toNode(x, opts))); }
	before(x, opts) { return this.each((el) => el.before(toNode(x, opts))); }
	after(x, opts) { return this.each((el) => el.after(toNode(x, opts))); }
	replaceWith(x, opts) { return this.each((el) => el.replaceWith(toNode(x, opts))); }
	wrap(wrapper) {
		return this.each((el) => {
			const w = wrapper && wrapper.nodeType != null ? wrapper.cloneNode(true) : toNode(String(wrapper), { unsafe: true });
			const parent = el.parentNode;
			if (!parent) return;
			parent.insertBefore(w, el);
			w.appendChild(el);
		});
	}
	unwrap() {
		return this.each((el) => {
			const p = el.parentNode;
			if (!p || !p.parentNode) return;
			p.parentNode.insertBefore(el, p);
			if (p.childNodes.length === 0) p.parentNode.removeChild(p);
		});
	}
	empty() {
		return this.each((el) => {
			runCleanups(el);
			el.textContent = "";
			plug("onUpdate", el);
		});
	}
	remove() {
		return this.each((el) => {
			runCleanups(el);
			if (el.parentNode) el.parentNode.removeChild(el);
		});
	}
	appendTo(t) { $(t).append(this._.slice()); return this; }
	prependTo(t) { $(t).prepend(this._.slice()); return this; }

	// ——— Events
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
		return this.on(
			type,
			(e) => {
				try { handler.call(e.currentTarget, e); }
				finally { e.currentTarget && e.currentTarget.removeEventListener(type, handler, opts); }
			},
			opts
		);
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

	/** Trigger click if user clicks OUTSIDE these elements */
	onClickOutside(handler) {
		return this.each(el => {
			const fn = (e) => {
				if (!el.contains(e.target) && el !== e.target) handler(e, el);
			};
			setTimeout(() => document.addEventListener('click', fn), 0);
			keepCleanup(el, () => document.removeEventListener('click', fn));
		});
	}

	/** * Trigger callback when element enters/leaves viewport (IntersectionObserver)
	 * .onIntersect((entry) => console.log('Entered'), { threshold: 0.5 })
	 */
	onIntersect(enterFn, exitFnOrOpts, opts) {
		const exitFn = typeof exitFnOrOpts === 'function' ? exitFnOrOpts : null;
		const options = typeof exitFnOrOpts === 'object' ? exitFnOrOpts : (opts || {});

		if (!('IntersectionObserver' in window)) return this;

		const observer = new IntersectionObserver((entries) => {
			entries.forEach(entry => {
				if (entry.isIntersecting) {
					if (enterFn) enterFn(entry);
				} else {
					if (exitFn) exitFn(entry);
				}
			});
		}, options);

		return this.each(el => {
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

	// ——— Reactive bindings (fine-grained)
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
				const propIsBool = (name in el) && (typeof el[name] === 'boolean');
				if (propIsBool) {
					el[name] = !!v;
					if (v) el.setAttribute(name, '');
					else el.removeAttribute(name);
				} else {
					if (v == null || v === false) el.removeAttribute(name);
					else el.setAttribute(name, v === true ? '' : String(v));
				}
				try { plug && plug('onUpdate', el); } catch {}
			});
			keepCleanup(el, stop);
		});
	}
	bindProp(name, sig) {
		return this.each((el) => {
			const stop = effect(() => {
				el[name] = sig();
				try { plug && plug('onUpdate', el); } catch {}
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

	// ——— Model Binding (Two-way)
	model(sig, { parse, format } = {}) {
		const isSig = sig && typeof sig === "function" && typeof sig.set === "function";
		if (!isSig) return this;
		return this.each((el) => {
			// view → model
			const on = (e) => {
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
			el.addEventListener("input", on, { passive: true });
			el.addEventListener("change", on, { passive: true });
			keepCleanup(el, () => {
				try {
					el.removeEventListener("input", on);
					el.removeEventListener("change", on);
				} catch {}
			});

			// model → view
			const stop = effect(() => {
				const src = sig();
				const t = el.type && el.type.toLowerCase();
				const v = typeof format === "function" ? format(src, el) : src;
				if (t === "checkbox") {
					el.checked = !!v;
				} else if (t === "radio") {
					el.checked = String(v) === el.value;
				} else if (el.tagName === "SELECT" && el.multiple && Array.isArray(v)) {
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
		const policy = (typeof getHelpersPolicy === 'function' && getHelpersPolicy()) || { mode:'microtask', sliceMs:7 };
		const keyOf  = typeof opts.keyOf  === 'function' ? opts.keyOf  : (_x,i) => i;
		const render = typeof opts.render === 'function' ? opts.render : (x) => document.createTextNode(String(x));
		const update = (typeof opts.update === 'function') ? opts.update : null;
		const empty  = (typeof opts.empty  === 'function') ? opts.empty  : null;

		return this.each((root) => {
			/** @type {Map<any, Node>} */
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
				const nextKeys  = new Array(next.length);
				const nextNodes = new Array(next.length);

				for (let i = 0; i < next.length; i++) {
					const item = next[i];
					const key  = keyOf(item, i);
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
							try { runCleanups && runCleanups(n); } catch {}
							if (n.parentNode === root) root.removeChild(n);
						}
					}
				}

				const budgeted = nextNodes.length >= 400;
				const placeOne = (i) => {
					const want = nextNodes[i];
					const at   = root.childNodes[i] || null;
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
				const arr = (typeof getter === 'function' ? getter() : getter) || [];
				reconcile(arr);
			});
			keepCleanup(root, stop);
		});
	};

	// ——— Misc utilities
	toggle(show, display = "") {
		return this.each((el) => {
			el.style.display = show ? display : "none";
		});
	}
	focus(opts) {
		return this.each((el) => {
			try { el.focus(opts || {}); } catch {}
		});
	}
	scrollIntoView(opts) {
		return this.each((el) => {
			try { el.scrollIntoView(opts || { block: "nearest" }); } catch {}
		});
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
Object.defineProperty(DomX.prototype, 'el', {
  get() { return this.get(0); }
});

export function $(sel, root) {
	return new DomX(toArray(sel, root));
}
export default $;

// Plugin Bridge
(function publishDXBridge() {
	const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : /** @type any */ ({});
	G.__DX__ = G.__DX__ || { proto: null, wait: [] };
	if (!G.__DX__.proto) {
		G.__DX__.proto = DomX.prototype;
		const queued = Array.isArray(G.__DX__.wait) ? G.__DX__.wait.splice(0) : [];
		for (let i = 0; i < queued.length; i++) {
			try { queued[i](DomX.prototype); } catch {}
		}
	}
	G.__DOMX__ = G.__DOMX__ || G.__DX__;
})();
