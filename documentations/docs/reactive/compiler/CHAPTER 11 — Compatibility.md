# **RawNode Reactive — resources/assets/js/reactive/compiler/Compiler.js Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Compatibility Overview (Compiler vs Compiled Output)**

`Compiler.js` has **two distinct compatibility surfaces**:

1. **The Compiler runtime** (the thing that generates JavaScript source code)
2. **The Compiled View runtime** (the generated module that exports `render(ctx)` and runs later)

Understanding the difference is critical:

| Layer                     | What it is                                                    | Runs where                             | Key requirement                                               |
| ------------------------- | ------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------- |
| **Compiler runtime**      | `new Compiler(ast).compile()` produces a JS module **string** | Node.js or browser (any JS runtime)    | **ES2020+** language support                                  |
| **Compiled View runtime** | The generated module (`export function render(ctx) { ... }`)  | Wherever you execute the compiled view | **ES module loader + ES2020+**, plus a compatible `ctx.__env` |

✅ Confirmed: the compiler produces an **ES module** export (`export function render(ctx) { ... }`) and makes the render body **async** (`return async () => { ... }`).

---

# **2. JavaScript Language Level Requirements**

## **2.1 Compiler runtime language requirements (running `Compiler.js`)**

This module uses modern JS features directly, including:

* **ES Modules** (`export class Compiler`)
* **Nullish coalescing** (`??`) (e.g. in `__rn_escapeTemplateLiteral()` and the generated escape fallback)
* **Optional chaining** (`?.`) (e.g. `?.[1]` when reading slot names)
* **Classes, `Map`, `Set`, template literals**

✅ Confirmed minimum: **ES2020+**.

> Note
> If you need to run the compiler in older environments, you will need to **transpile** it first. The module is not written to support ES5/ES2015-only runtimes.

## **2.2 Compiled output language requirements (running the generated `render(ctx)` module)**

The generated output also requires **ES2020+**, because it emits:

* `export function render(ctx)` (ESM export)
* `return async () => { ... }` (async function)
* `v ?? ''` in the default escaping implementation
* Optional chaining (`?.`) injected by `transform()` for dotted paths

✅ Confirmed minimum: **ES2020+ + ES module loader**.

---

# **3. Browser Compatibility Notes**

## **3.1 Running the compiler in the browser**

✅ Confirmed: the compiler itself does **not** rely on DOM APIs. It is primarily string/AST processing and code generation.

However, **your surrounding app** must provide:

* A template parser that produces the AST shape expected by `processNodes()` (see §6.1).

## **3.2 Running compiled views in the browser**

Compiled views will run in the browser **if**:

1. You execute them as **ES modules** (because the generated code uses `export`).
2. You provide a valid `ctx` and (for most directives) a valid `ctx.__env` runtime interface (see §7).

> Warning
> The compiler’s identifier rewriting intentionally treats many browser globals as “do not rewrite” identifiers (e.g. `window`, `document`, `location`, `history`). If your templates reference them directly, the compiled view will also reference them directly. That’s great for CSR, but **not SSR-safe** unless guarded. (Details in §5 and §6.)

---

# **4. Node.js / SSR Compatibility Notes**

## **4.1 Can the compiler run in Node.js?**

✅ Confirmed: yes. `Compiler.js` does not use DOM APIs, and it does not require `window` or `document` to exist at compile time.

It only **defines** certain names as “global identifiers” so they will not be rewritten to `ctx.*` in expressions.

## **4.2 Can compiled views run in Node.js (SSR)?**

✅ Confirmed (conditionally): Yes, **as long as**:

* Your template expressions do not assume browser-only globals unless guarded
* You provide the `ctx.__env` interface for directives used in the template (includes/components/layout helpers/etc.)

The compiled renderer itself is pure string generation (`let html = ''`) and does not require DOM APIs.

### SSR-safe escaping fallback

Even if `ctx.__env.escape` is not provided, the compiled view still defines a default HTML-escape function for `{{ ... }}` interpolations.

---

# **5. Module Loading & Packaging Compatibility**

## **5.1 The compiler is ESM-only**

✅ Confirmed: `Compiler.js` uses `export class Compiler` and is written as an ES module.

## **5.2 The compiled output is also ESM-only**

✅ Confirmed: `compile()` emits `export function render(ctx) { ... }` at the top of the generated output.

That means you **cannot** execute compiled output via `new Function(code)` directly without modifying it, because `export` is not valid inside classic scripts.

### Practical implications

* **Browser**: use `<script type="module">` or a bundler that understands ESM.
* **Node.js**: run in ESM mode or through a bundler/build step that converts ESM to your target format.

> Tip
> In RawNode-style setups, compiled views are typically served as real `.js` module files and imported normally. This aligns with the compiler generating `export function render(ctx)` instead of a “string-to-function” wrapper.

---

# **6. Template Expression Compatibility (Transformer Constraints)**

The `transform()` function is the heart of compatibility across SSR/CSR, because it rewrites template expressions so identifiers become `ctx.*` accesses (except locals and globals).

## **6.1 AST compatibility expectations**

✅ Confirmed: `processNodes()` expects nodes shaped like:

* `type: 'TEXT'` → uses `node.value`
* `type: 'INTERPOLATION'` → uses `node.value`
* `type: 'RAW_INTERPOLATION'` → uses `node.value`
* `type: 'COMPONENT'` → uses `node.name`, `node.attrs`, `node.children`
* `type: 'DIRECTIVE'` → uses `node.name`, `node.args`, `node.children`

If your parser produces different node types or property names, the compiler will simply skip/ignore them.

## **6.2 Isomorphic “simple path” fast-path**

✅ Confirmed: if an expression is a *simple dotted path* (`user.name`, `$user.profile.name`, `user->profile->name`), the compiler rewrites it to use **optional chaining** so missing nested data does not throw.

Examples (confirmed by code comments + implementation):

* `user.name` → `ctx.user?.name`
* `$user.name` → `ctx.user?.name`
* `$item.name` where `$item` is a local → `item?.name`

This is a key SSR/CSR parity feature.

## **6.3 Globals that are never rewritten**

✅ Confirmed: the default global allowlist includes many built-ins, timer APIs, fetch APIs, and browser-ish globals:

`window`, `document`, `globalThis`, `location`, `history`, `navigator`, `localStorage`, `sessionStorage`, etc.

This means:

* `window.location` stays `window.location` (not `ctx.window.location`)
* `fetch('/api')` stays `fetch('/api')` (not `ctx.fetch('/api')`)

> Warning
> This is compatibility-positive for CSR, but SSR-dangerous if your template uses browser-only globals unguarded.

## **6.4 Regex-based rewriting limitations (important)**

✅ Confirmed: `transform()` is not a full JavaScript parser. It uses regex rules designed to avoid rewriting inside strings and property access, but it is still heuristic-based.

Practical constraints:

* Prefer **simple expressions** in `{{ ... }}` and directive arguments.
* Prefer dotted paths (which get the safe optional chaining behavior).
* Be cautious with tricky strings, nested template literals, or complex expressions with many operators.

## **6.5 Extending “globals” for your environment**

✅ Confirmed: you can pass a custom `globals` set via the constructor options to control rewriting behavior.

Because `DEFAULT_GLOBALS` is not exported, there are two realistic strategies:

### Strategy A — mutate after constructing

```js
import { Compiler } from "./Compiler.js";

const c = new Compiler(ast);

// Make Node SSR templates safer / more ergonomic:
c.globals.add("process");  // prevent "process" → "ctx.process"
c.globals.add("Buffer");   // prevent "Buffer" → "ctx.Buffer"
```

✅ Confirmed: `this.globals` is stored as a `Set` instance on the compiler instance.

### Strategy B — supply your own set upfront

```js
import { Compiler } from "./Compiler.js";

const globals = new Set([
  // Provide your own allowlist (copy from DEFAULT_GLOBALS if desired)
  "console",
  "Math",
  "process"
]);

const c = new Compiler(ast, { globals });
```

✅ Confirmed: the compiler will use `options.globals` if it is a `Set`, otherwise it falls back to `DEFAULT_GLOBALS`.

---

# **7. Runtime Contract Compatibility (`ctx` and `ctx.__env`)**

Most of the compiler’s directive support depends on a runtime environment object exposed as `ctx.__env`.

## **7.1 Minimum baseline for running a compiled view**

✅ Confirmed baseline: compiled output expects a `ctx` object and uses `ctx.__env.escape` if present, otherwise a built-in fallback is used.

So for “pure interpolation templates” (no includes, no components, no directives requiring env methods), `ctx.__env` can be absent.

## **7.2 Directives that require `ctx.__env`**

✅ Confirmed examples:

* Components:

  * `ctx.__env.renderComponent(...)` (used by `<Component />` nodes)
  * `ctx.__env.startComponent(...)` / `endComponent(...)` (used by `@component`)
* Includes:

  * `ctx.__env.include(...)` (and variants like `includeIf`, `includeWhen`, etc.)
* Iteration helpers:

  * `ctx.__env.toEntries(...)` used to normalize `@foreach` / `@forelse` collections into iterable entries
* Layout stacks:

  * `ctx.__env.push(...)`, `prepend(...)`, `stack(...)`
* Form helpers:

  * `ctx.__env.csrfField()`, `ctx.__env.methodField(...)`
* JSON rendering:

  * `ctx.__env.json(...)` is optional; falls back to `JSON.stringify`
* Docs tooling:

  * `ctx.__env.docsCode(...)`

> Note
> Because the compiler does not ship the `__env` implementation, compatibility here is an *integration contract*: your runtime must implement the methods your template uses.

---

# **8. WordPress / Embedded Environments (Practical Constraints)**

This section focuses on constraints implied by the compiler’s output format.

## **8.1 Script tag compatibility**

✅ Confirmed: compiled output is ESM (`export function render`), so it must run as a module or be bundled.

In platforms where you can’t easily use `<script type="module">`:

* You’ll need a bundling step that converts ESM exports into whatever your host supports.
* Or you’ll need a loader that can import ESM modules dynamically.

## **8.2 “No build step” vs “compiled output is ESM”**

This compiler is “zero dependency”, but it is still a **compiler**: it outputs module code, not a plain function. That’s a deliberate compatibility choice for RawNode-style module pipelines.

---

# **9. Summary**

✅ Confirmed compatibility guarantees from the source:

* **ES2020+** required for both compiler and output (uses `??`, `?.`, async, ESM).
* Compiler runs in **Node or browser** (no DOM dependency).
* Compiled views run in any ES2020+ environment **as modules**, but many templates require a compatible `ctx.__env` runtime contract. 
* The transformer provides SSR/CSR parity for simple dotted paths via optional chaining, but globals and complex expressions must be handled intentionally.

---

**Source (module):** `resources/assets/js/reactive/compiler/Compiler.js` 

---

Reply: **“Begin Chapter 12”** to continue.
