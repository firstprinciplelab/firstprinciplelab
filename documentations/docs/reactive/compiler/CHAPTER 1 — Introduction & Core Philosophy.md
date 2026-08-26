# **RawNode Reactive — Compiler.js Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

Source of truth: `resources/assets/js/reactive/compiler/Compiler.js` 

---

## **Table of Contents**

* **CHAPTER 1 — Introduction & Core Philosophy** *(you are here)*
* **CHAPTER 2 — When to Use It vs Not Use It**
* **CHAPTER 3 — Mental Model (How Compilation Works) + AST Shape**
* **CHAPTER 4 — Quick Start (Minimal, Runnable End‑to‑End Example)**
* **CHAPTER 5 — API Reference (Exhaustive): `Compiler`**
* **CHAPTER 6 — Expression Rewriting & Scope (The `transform()` Engine)**
* **CHAPTER 7 — Built‑In Directives & Components (What Actually Compiles)**
* **CHAPTER 8 — Configuration & Options Deep Dive (`globals`, `directives`, `libPath`)**
* **CHAPTER 9 — Recipes (8+ Real‑World Patterns)**
* **CHAPTER 10 — Performance Characteristics & Optimizations**
* **CHAPTER 11 — Debugging & Troubleshooting (Symptom → Cause → Fix)**
* **CHAPTER 12 — Security, Safety Notes & Compatibility**
* **CHAPTER 13 — FAQ**
* **CHAPTER 14 — Reference Appendix (Glossary, Runtime Contract, State Snapshots)**

---

# **1. Introduction**

`Compiler.js` is RawNode Reactive’s **template compiler** for Blade-like, directive-driven templates.

It takes a **template AST** and compiles it into a **JavaScript ES module string** that exports:

* **`render(ctx)`** → returns an **async render function** that builds a single HTML string buffer
* **optional layout metadata** (`{ layout, sections }`) when `@extends(...)` is used

This is a **string compiler** in the most literal sense: it produces JavaScript source code by appending lines into an internal `code[]` array, then returns `code.join("\n")`. ✅ Confirmed. 

The generated output has a consistent runtime structure:

* `let html = ''` as the output buffer
* `__escape` uses `ctx.__env.escape` if available, otherwise a built-in HTML escape fallback
* `sections = {}` and `layout = null` for Blade-like `@section/@yield/@extends` support
* `return async () => { ... }` so includes/components can be awaited ✅ Confirmed 

> Note
> This module **does not parse templates itself**. It assumes you already have an AST (e.g., from RawNode’s template parser). The AST format is inferred by how this compiler reads node fields (documented in Chapter 3).

### **What it’s designed to feel like**

If you know Laravel Blade, you’ll recognize the intent immediately:

* `{{ ... }}` style interpolation (escaped by default)
* `{!! ... !!}` style raw output (unescaped)
* `@if/@elseif/@else`
* `@foreach/@forelse` with `$key => $value` support
* `@section/@yield/@extends/@parent`
* `@push/@prepend/@stack`
* `@component/@slot`
* plus frontend-oriented additions like component nodes and attribute props parsing

The “RawNode Reactive” twist: expressions are compiled to **`ctx.<name>`** access, and **functions are treated like signals/getters** (invoked automatically in output and conditionals). ✅ Confirmed

---

# **2. What Problem Does Compiler.js Solve?**

Modern isomorphic UI systems (SSR → hydrate → reactive updates) have a predictable set of pain points.

### **✔ Challenge 1 — You need one template source of truth**

If SSR uses Blade-like templates but the client uses a different rendering system, you drift:

* different edge cases
* different escaping rules
* different “missing data” behavior

`Compiler.js` solves that by compiling the same AST into a render function that can be executed wherever you run JavaScript.

### **✔ Challenge 2 — Templates need *safe-by-default* output**

Escaped interpolation is the default for `INTERPOLATION` nodes, using `__escape(...)` with a fallback that encodes `& < > " '`. ✅ Confirmed

Raw interpolation exists explicitly (`RAW_INTERPOLATION`) and bypasses escaping. ✅ Confirmed

### **✔ Challenge 3 — Reactive data wants “getter-friendly” evaluation**

RawNode Reactive signals are commonly functions (`count()`), but templates shouldn’t need to care.

This compiler normalizes that pattern by emitting:

```js
(typeof expr === "function" ? expr() : expr)
```

…in multiple places, including interpolation and many directives. ✅ Confirmed

### **✔ Challenge 4 — Blade-like directives need to become real JavaScript control flow**

Directives compile into native JS constructs:

* `@if` → `if (...) { ... }`
* `@foreach` → `for (const [k, v] of ctx.__env.toEntries(...)) { ... }`
* `@switch/@case/@default` → `switch/case/default`
* etc.

This keeps runtime overhead low: the “control flow” is not interpreted; it’s compiled to JS.

### **✔ Challenge 5 — Components and includes should be async-capable**

Components and includes frequently require:

* async fetches
* async partial loads
* async component rendering hooks

So the compiler makes the render function async and uses `await` for:

* `ctx.__env.renderComponent(...)` ✅ Confirmed
* `ctx.__env.include(...)` and variants (documented later)

---

# **Compiler.js solves these by emitting a predictable render function with a strict runtime boundary.**

### **✓ A stable output contract**

Every compiled template is a module exporting the same function shape:

```js
export function render(ctx) {
  return async () => {
    let html = "";
    // ...
    return html;
  };
}
```

✅ Confirmed.

### **✓ Isomorphic “missing data shouldn’t throw” behavior**

There’s an **isomorphic fast-path** for “simple dotted paths” like `user.profile.name`:

* compiled using **optional chaining** (`ctx.user?.profile?.name`)
* prevents runtime `TypeError` when data is missing in CSR JIT
* aligns with SSR output expectations (as noted in code comments)

✅ Confirmed.

### **✓ Blade ergonomics without a JS parser dependency**

The compiler includes lightweight, best-effort argument splitting utilities:

* split top-level CSV (`a, b, c`) without breaking on strings/brackets
* locate top-level `:` and `=>` for `@props(...)` parsing

✅ Confirmed.

---

# **3. Why “Zero Dependencies” Matters Here**

This file has **no imports** and relies only on:

* string processing
* regex rewriting
* simple delimiter scanning for directive arguments
* deterministic code emission (`this.code.push(...)`)

That yields two key benefits:

### **✔ Benefit 1 — Build-time or runtime compilation**

Because it doesn’t rely on Node-only APIs or DOM APIs, this compiler can run:

* in build tooling
* in SSR environments
* in client-side “JIT compile” environments

(Where you run it is up to your system architecture; the module itself is not browser-bound.)

### **✔ Benefit 2 — It stays aligned with RawNode’s “single source template” philosophy**

The compiler’s job is not to invent a new template language.

It’s to make the Blade-like AST executable in JS with minimal interpretation overhead.

> Warning
> “Zero dependencies” does **not** mean “sandboxed.”
> The compiler supports directives like `@php` that inject raw JavaScript statements into generated output. If you compile templates from untrusted sources, you are effectively compiling arbitrary code. (Deep security guidance is in Chapter 12.) ✅ Confirmed raw JS injection behavior *(compile emits executable JS)*

---

# **4. Relationship to the RawNode Reactive Ecosystem**

`Compiler.js` sits at an important boundary:

* **Input:** AST nodes (produced elsewhere)
* **Output:** JavaScript source code
* **Runtime:** a `ctx` object with a required `ctx.__env` interface

### **4.1 The `ctx` contract (high-level)**

The compiled output assumes:

* `ctx` is your data scope object
* expressions are rewritten to read from `ctx` (`ctx.user`, `ctx.items`, etc.)
* special case: `store` is rewritten to `ctx.$store` ✅ Confirmed

### **4.2 The `ctx.__env` contract (high-level)**

The compiled output calls runtime hooks such as:

* `ctx.__env.escape` (optional) → custom escaping
* `ctx.__env.renderComponent(name, props, slots, defaultSlot, ctx)` → component rendering ✅ Confirmed
* `ctx.__env.toEntries(value)` → iterate “collections” safely in loops ✅ Confirmed
* plus many directive-specific hooks (includes, stacks, csrf/method fields, etc. — fully enumerated in Chapter 7)

This is deliberate: the compiler stays small, and the environment provides framework-specific behavior.

---

# **5. Philosophical Goals of Compiler.js**

Compiler modules tend to rot when they’re overly clever.

This one is intentionally opinionated about what “good template compilation” means:

### **1) Deterministic output shape**

Every compile produces the same structural skeleton (`render(ctx) → async () => ...`). ✅ Confirmed

### **2) Escape-by-default semantics**

Escaped interpolation is the default path; raw output is explicit. ✅ Confirmed

### **3) “Signals just work” pragmatism**

Rather than requiring template authors to remember `count()` vs `count`, the compiler treats “function-like values” as getters in key rendering positions. ✅ Confirmed

### **4) Isomorphic tolerance for missing data**

Optional chaining fast-path prevents common CSR runtime errors in template reads. ✅ Confirmed

### **5) Scope hygiene without a full JS parser**

The compiler tracks locals in `scopeStack` and avoids rewriting those identifiers into `ctx.*`. ✅ Confirmed scope stack storage and local detection

This is the foundation for:

* loop variables (`@foreach ... as $item`)
* macro params
* internal variables like `$message` (though see Chapter 7/11 for caveats)

---

# **6. Who Should Use Compiler.js?**

This module is ideal for:

* **RawNode Reactive maintainers** implementing the client-side rendering pipeline
* **Isomorphic template authors** who want Blade-like templates to hydrate consistently
* **Runtime implementers** building or extending the `ctx.__env` contract (components, includes, stacks)
* **Directive extension authors** providing custom directive handlers via `options.directives` ✅ Confirmed default directives map is `new Map()`

It is *not* a good fit if you need:

* a true sandbox (templates can emit executable JS)
* a full JavaScript parser / AST transform for expressions (this is regex-based rewriting)
* automatic local scoping for every JS construct (only certain constructs push locals; details in Chapter 6/7)

---

# **7. Chapter 1 Summary**

You now know what `Compiler.js` is at a high level:

* It compiles a template AST into JS source code exporting `render(ctx)` ✅ Confirmed
* The render function is async to support awaited includes/components ✅ Confirmed
* Interpolation is escaped by default, raw output is explicit ✅ Confirmed
* Expressions are rewritten toward `ctx.*`, with local-scope exceptions and an isomorphic optional-chaining fast path ✅ Confirmed

Next, we’ll make the decision boundary crystal clear: **when you should reach for this compiler** vs when you should not.

---

Reply: **“Begin Chapter 2”** to continue.
