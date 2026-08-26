# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 14 — TypeScript Typings & Integration Stubs (Addendum)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Why This Chapter Exists**

`directives-on-bind.js` ships as plain JavaScript, but it has a **very stable, type-friendly surface**:

* event binding: `ron(el, type, spec)`
* DOM binding: `rbind(el, key, source)`
* cleanup: `disposeOnBind(el)`
* extension points: `registerBinder`, `registerEventModifier`
* legacy bridge: `compileOnBind(root, ctx)` 

This addendum provides:

* **copy/paste `.d.ts` typings** for the module exports
* **minimal ambient stubs** for the external symbols this file expects (`rxEffect`, `isSignal`)

> Note
> These typings are derived from the module’s *actual runtime behavior and JSDoc contract*. They do **not** add new API; they only describe what already exists. 

---

# **2. Drop-In Type Definitions**

## **2.1 Recommended file layout**

Create:

```
types/
  directives-on-bind.d.ts
  rawnode-reactive-globals.d.ts   (optional, for rxEffect/isSignal)
```

Then include `"types/**/*.d.ts"` in your `tsconfig.json` `include`, or add them under `typeRoots`.

---

## **2.2 `directives-on-bind.d.ts` (copy/paste)**

```ts
// types/directives-on-bind.d.ts

export type NonBlockingMode = "microtask" | "raf" | "idle";

/**
 * Internal scheduling policy:
 * - "microtask" (default)
 * - "raf" (frame-aligned)
 * - "idle" (uses requestIdleCallback if available; else coerces to microtask)
 *
 * Runtime note: passing any other string coerces to "microtask".
 */
export function setNonBlockingMode(mode: NonBlockingMode | string): void;

/**
 * Sets the default event delegation root (document by default).
 * Returns the resolved root (passed root or document if available).
 */
export function setEventDelegationRoot(
  root: Document | Element | null | undefined
): Document | Element | null;

/**
 * An event handler called with `this` bound to the element passed to ron().
 */
export type RonHandler<E extends Event = Event> = (this: Element, ev: E) => any;

/**
 * The normalized options object used internally to wrap handlers.
 * Note: This is *not* necessarily identical to the user spec; it’s the internal subset.
 */
export interface RonNormalizedOptions {
  once: boolean;
  capture: boolean;
  passive: boolean;

  stop: boolean;
  prevent: boolean;
  self: boolean;
  outside: boolean;

  key?: string;
  code?: string;
  button?: 0 | 1 | 2;

  meta: boolean;
  alt: boolean;
  shift: boolean;
  ctrl: boolean;

  throttleMs: number;
  debounceMs: number;

  // Future-proof: plugin modifiers may read additional flags if present.
  [k: string]: any;
}

/**
 * Event modifier wrapper:
 * wrap(handler, options, el) => newHandler
 *
 * ✅ Confirmed: module stores these wrappers and applies them around handlers.
 */
export type EventModifierWrap = (
  handler: (ev: Event) => any,
  options: RonNormalizedOptions,
  el: Element
) => (ev: Event) => any;

export function registerEventModifier(name: string, wrap: EventModifierWrap): void;

/**
 * ron() spec object (public-facing).
 * ✅ Confirmed fields are listed here exactly as used in code.
 */
export interface RonSpec<E extends Event = Event> {
  handler?: RonHandler<E> | any;
  when?: any;

  once?: boolean;
  throttleMs?: number;
  debounceMs?: number;

  passive?: boolean;
  capture?: boolean;

  stop?: boolean;
  prevent?: boolean;

  self?: boolean;
  outside?: boolean;

  key?: string;
  code?: string;
  button?: 0 | 1 | 2;

  meta?: boolean;
  alt?: boolean;
  shift?: boolean;
  ctrl?: boolean;

  /**
   * Delegation is ON by default.
   * Set delegate:false to attach directly to el.
   */
  delegate?: boolean;

  /**
   * Custom delegation root / outside root.
   */
  delegateRoot?: Document | Element;
}

/**
 * r-on binding.
 *
 * handlerOrSpec can be:
 * - a function handler
 * - a signal-like handler (if your runtime provides isSignal)
 * - a spec object (RonSpec)
 *
 * Runtime note:
 * - If "when" resolves falsy, the handler detaches / never attaches.
 * - If the resolved handler is not a function, nothing attaches.
 */
export function ron<E extends Event = Event>(
  el: Element,
  type: string,
  handlerOrSpec: RonHandler<E> | RonSpec<E> | any
): void;

// ──────────────────────────────────────────────────────────────────────────────
// rbind()
// ──────────────────────────────────────────────────────────────────────────────

export type BindKey =
  | "text"
  | "textContent"
  | "value"
  | "checked"
  | "disabled"
  | "class"
  | "style"
  | `dataset.${string}`
  | `aria-${string}`
  | `attr:${string}`
  | `prop:${string}`
  | string;

/**
 * Source can be:
 * - a constant value (captured)
 * - a getter function returning a value (reactive or not)
 */
export type BindSource<T = any> = T | (() => T);

/**
 * r-bind binding.
 *
 * Notes:
 * - Text shorthands ("text"/"textContent"/empty key) write to el.textContent.
 * - "value"/"checked"/"disabled" use special value-like logic.
 * - attr:* writes/removes attributes.
 * - prop:* writes properties (value-like path).
 * - default: property if (key in el) else attribute.
 */
export function rbind<T = any>(el: Element, key: BindKey, source: BindSource<T>): void;

// ──────────────────────────────────────────────────────────────────────────────
// Binder plugin API
// ──────────────────────────────────────────────────────────────────────────────

export type BinderMatcher =
  | string
  | RegExp
  | ((key: string) => boolean);

export type BinderFn = (
  el: Element,
  key: string,
  getValue: () => any,
  ctx: any
) => void | (() => void);

/**
 * Register a binder for rbind keys.
 * ✅ Confirmed: last-registered binder wins (reverse scan).
 */
export function registerBinder(matcher: BinderMatcher, binderFn: BinderFn): void;

// ──────────────────────────────────────────────────────────────────────────────
// Disposal
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Runs and clears all per-node disposers registered for `el`.
 */
export function disposeOnBind(el: Element): void;

// ──────────────────────────────────────────────────────────────────────────────
// Legacy compilation bridge
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Legacy scanner for r-on / r-bind attributes.
 * Returns a function that disposes bindings for all nodes it bound.
 */
export function compileOnBind(
  root: Element | DocumentFragment | null | undefined,
  ctx?: Record<string, any> | null
): () => void;
```

✅ This matches the exported surface and the option names used by the module. 

---

# **3. Ambient Stubs for External Dependencies**

This module references `rxEffect` and `isSignal` without defining or importing them. At runtime, those names must be in-scope (bundled/imported/global-injected by your framework build). 

If you want TypeScript to type-check cleanly, add an ambient declaration file.

## **3.1 `rawnode-reactive-globals.d.ts` (copy/paste)**

```ts
// types/rawnode-reactive-globals.d.ts

/**
 * ⚠️ External dependency (not defined in directives-on-bind.js)
 *
 * ✅ Confirmed expectation from usage:
 * - rxEffect(fn, depsArray) is called
 * - and its return value is called later to dispose
 *
 * Beyond that, exact semantics depend on your reactivity engine.
 */
declare function rxEffect(
  fn: () => void | (() => void),
  deps?: any[]
): () => void;

/**
 * ⚠️ External dependency (not defined in directives-on-bind.js)
 *
 * ✅ Confirmed expectation from usage:
 * - module checks: (isSignal && isSignal(x))
 * - and if true, it calls x() to read the current value
 *
 * This matches the “callable signal” pattern.
 */
declare const isSignal:
  | undefined
  | ((v: any) => boolean);
```

> Tip
> If your project already imports `rxEffect` / `isSignal` from a reactivity module, you may not need ambient declarations—just ensure your TS build knows where those symbols come from (real imports or global typing). 

---

# **4. Strictness Notes (So Types Don’t Lie)**

## **4.1 `ron()` only attaches if the resolved handler is a function**

Even if you pass a `RonSpec`, the module ultimately checks:

* enabled? (`when`)
* handler is a function?

If either fails, it does not attach. 

**Type consequence:** `handler?: any` is accurate, but you should *author* it as a real function (or a signal returning a function).

---

## **4.2 Delegated `.once` is implemented as “remove target after first call”**

The module supports `.once` in delegated mode by deleting the element from the delegated target set after running the handler once. 

**Type consequence:** `.once?: boolean` is accurate, but its internal mechanics differ from the browser’s native `{ once:true }` when delegated.

---

## **4.3 `BindKey` is intentionally “open”**

The module supports custom binders for *any key string*, and the default fallback path attempts property-then-attribute. 

**Type consequence:** `BindKey` includes `| string` on purpose.

---

# **5. Summary**

You now have:

* a **drop-in `.d.ts`** for the module exports
* optional **ambient stubs** for `rxEffect` and `isSignal`
* strictness notes that match runtime behavior (no “types that promise more than the code does”) 

---

Reply: **“Begin Chapter 15”** to continue.
