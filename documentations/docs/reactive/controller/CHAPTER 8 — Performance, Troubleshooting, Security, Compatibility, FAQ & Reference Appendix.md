# **RawNode Reactive — Controller.js Documentation**

## **CHAPTER 8 — Performance, Troubleshooting, Security, Compatibility, FAQ & Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This final chapter closes the loop on `Controller.js` as a production module.

You already have the philosophy, lifecycle, API reference, configuration model, and real-world recipes. What remains are the questions that determine whether a controller layer is truly production-ready:

* How expensive is it?
* What are the real hot paths?
* How do you debug it quickly?
* What goes wrong most often?
* What is safe by default, and what is not?
* Where does it run well?
* What does it assume about Router, Store, and the host runtime?
* What internal state is useful to inspect when something behaves strangely?

This chapter answers those directly, using only behavior confirmed by the source.

---

# **2. Performance Characteristics & Optimizations**

## **2.1 What is fast, what is linear, and what is user-defined**

`Controller.js` is small, direct, and mostly constant-overhead. It does not walk the DOM, diff trees, compile templates, or maintain a large scheduler. Most of its work falls into one of three categories:

1. **constructor-time setup**
2. **per-action orchestration**
3. **user-supplied hook / middleware / store / Router work**

The first two are defined by the module. The third depends on your application.

---

## **2.2 Complexity at a glance**

| Operation                         | Real cost                      | Why                                                                       |
| --------------------------------- | ------------------------------ | ------------------------------------------------------------------------- |
| Controller construction           | **O(M)**                       | scans subclass prototype methods once during `_autoWrapActions()`         |
| `action(name)` lookup when cached | **O(1)**                       | reads `_wrappedActions` map                                               |
| `action(name)` first wrap         | **O(1)** plus wrapper creation | creates one wrapped handler and caches it                                 |
| `share(key, value)`               | **O(1)**                       | single property assignment                                                |
| `share(object)`                   | **O(K)**                       | shallow `Object.assign` over object keys                                  |
| `ctx()` build                     | **O(1)**                       | creates one plain object and helper closures                              |
| One wrapped action with no hooks  | **O(1)**                       | scope creation, optional patching, action call, cleanup disposer creation |
| Hook / middleware execution       | **O(B + W + A)**               | linear in matching `beforeEach`, `use`, and `afterEach` entries           |
| Match check per hook entry        | **O(O + E)**                   | normalizes and scans `only` and `except` lists                            |
| One render merge                  | **O(S + D)**                   | shallow merge of shared data and render data                              |
| Cleanup disposal                  | **O(C)**                       | iterates all registered cleanup functions                                 |
| Default dev error panel render    | **O(L)**                       | escapes and concatenates message / stack text                             |

### **Legend**

* `M` = public method count on the subclass prototype
* `K` = number of keys in an object passed to `share(object)`
* `B` = matching `beforeEach` hooks
* `W` = matching middleware entries
* `A` = matching `afterEach` hooks
* `O` = size of the `only` list for one entry
* `E` = size of the `except` list for one entry
* `S` = number of keys in `this._shared`
* `D` = number of keys in the action render payload
* `C` = number of collected cleanup callbacks
* `L` = size of message / stack text being escaped for the dev panel

> Note
> These costs describe the controller runtime itself. The heavy work in most real apps is usually inside your store calls, fetches, view rendering, Router logic, and action code.

---

## **2.3 Constructor-time cost**

The biggest one-time cost is `_autoWrapActions()`.

It:

* inspects the subclass prototype
* skips `constructor`
* skips underscore-prefixed names
* skips reserved names
* binds raw methods
* generates wrapped handlers
* overwrites instance methods with those handlers

This is why route registration later feels “free”: the action wrapping work has already been done.

### **Practical interpretation**

* A small controller with a handful of actions is very cheap to construct.
* A large controller with many public methods costs more to construct, but that cost is paid once per instance.
* Public helper methods you never intended to expose still cost wrap-time work unless you prefix them with `_`.

> Best practice
> Keep controllers action-focused. Put reusable utilities in private underscore helpers or separate modules.

---

## **2.4 Per-action hot path**

A wrapped action does a predictable amount of orchestration:

1. create a small scope object
2. create a small `ctx` object
3. patch `res.render()` when available
4. run hooks / middleware
5. run the action
6. collect cleanup
7. handle or rethrow errors
8. restore state in `finally`

That is intentionally lightweight. The hottest controller-managed paths are:

### **Hot path 1 — hook / middleware chains**

Every matching entry is checked and potentially run in sequence.

### **Hot path 2 — render merge**

Every render inside a wrapped action shallow-merges `this._shared` into action data.

### **Hot path 3 — cleanup disposal**

If you register many cleanup callbacks, the returned disposer runs all of them linearly.

### **Hot path 4 — Express-ish middleware wrapping**

Three-argument hooks and middleware are Promise-wrapped internally so they can complete through return values, promises, or `next(v)`.

---

## **2.5 Memory characteristics**

### **Persistent per-controller memory**

Each controller instance keeps:

* `_shared`
* `_middleware`
* `_before`
* `_after`
* `_rawActions`
* `_wrappedActions`
* `_reserved`

So the steady-state memory cost grows mostly with:

* number of shared keys
* number of registered hooks / middleware
* number of public wrapped actions

### **Ephemeral per-action memory**

Each wrapped action allocates:

* one `cleanups` array
* one `_active` scope object
* one `ctx` object
* one optional `AbortController`
* one optional patched `res.render` wrapper

That is all short-lived, except for cleanup functions returned to the Router or caller.

### **Most common avoidable memory mistake**

Putting large, frequently changing objects into `share()`.

Because render calls merge shared data every time, very large shared payloads create repeated object spread work and extra allocations.

> Best practice
> Keep `share()` for stable, small, controller-wide metadata. Pass large or action-specific payloads directly to `render()`.

---

## **2.6 Performance optimization checklist**

### **Use `ctx`-style hooks and middleware when possible**

Context-style entries avoid the extra Promise orchestration used for Express-ish hook/middleware compatibility.

### **Keep `only` / `except` lists short**

Matching is simple and linear. One or two clear action names is better than very long lists repeated across many middleware entries.

### **Prefer one targeted middleware over many broad ones**

A short, deliberate chain is easier to reason about and faster to execute than many overlapping broad entries.

### **Keep shared render data small**

Each render pays for shallow merge cost.

### **Register only the cleanup you need**

Cleanup is cheap, but a route disposer still runs every registered callback.

### **Do not over-build giant controller classes**

The constructor scans and wraps public methods once, so giant classes carry more setup and maintenance cost than focused controllers.

---

## **2.7 “Avoid this” list**

| Avoid this                                                               | Why                                                                  |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| One massive controller with dozens of public helper methods              | more wrap-time work, harder debugging, higher accidental action risk |
| Huge objects in `share()`                                                | extra object spread work on every render                             |
| Very long middleware chains                                              | linear overhead before the action even starts                        |
| Using `afterEach()` for logic that must always run                       | it does not run after early redirects, cancels, or thrown errors     |
| Treating cleanup as immediate teardown                                   | cleanup runs later when the returned disposer is called              |
| Reusing one controller instance across overlapping concurrent executions | instance-scoped `_active` makes that unsafe to rely on               |

---

## **2.8 Important performance caveat: one active scope per instance**

`Controller.js` stores the current execution scope on `this._active`.

That is elegant for single-navigation flows, but it also means:

### **The safest model is one active action at a time per controller instance.**

If the same controller instance is used for overlapping concurrent executions, helpers that rely on `this._active` — especially `this.signal`, `this.onCleanup()`, and `this.ctx()` fallback behavior — can observe the wrong active scope.

This is a real consequence of the implementation.

> Warning
> In client-side SPA navigation, one active action per controller instance is a natural fit. In server-side or multi-request runtimes, do not treat one controller instance as a concurrency-safe singleton unless you fully control and serialize its usage.

---

# **3. Debugging & Troubleshooting**

## **3.1 The fastest debugging approach**

When a controller behaves unexpectedly, debug in this order:

1. **verify the action style**

   * is the method being called as `ctx`-style or Express-ish?
2. **verify the Router / response contract**

   * do `res.render`, `res.redirect`, or `res.json` actually exist?
3. **inspect hook short-circuits**

   * did `beforeEach` or middleware return `false`, a string, or an error?
4. **inspect current store capabilities**

   * are flash/toast methods actually present?
5. **check whether cleanup is being called later**

   * did the Router or outer caller invoke the disposer?

That order solves most issues quickly.

---

## **3.2 A practical debug base controller**

A small debug-oriented base controller can make action flow obvious:

```js
import Controller from "./Controller.js";

export class DebugController extends Controller {
  boot() {
    this.beforeEach((ctx) => {
      console.debug("[start]", ctx.action, {
        params: ctx.params,
        query: ctx.query,
      });
    });

    this.afterEach((ctx) => {
      console.debug("[afterEach]", ctx.action);
    });
  }

  onFinally(info) {
    console.debug("[finally]", info.action, {
      elapsedMs: info.elapsedMs,
    });
  }

  async onError(err, ctx) {
    console.debug("[error]", ctx?.action, err);
    return super.onError(err, ctx);
  }
}
```

### **Why this helps**

* `beforeEach()` confirms action entry and input
* `afterEach()` confirms whether the action reached the post-action phase
* `onFinally()` confirms whether execution exited cleanly or through error
* `onError()` shows what the controller actually caught

> Tip
> If `beforeEach()` logs but `afterEach()` does not, you almost certainly hit a redirect, cancel, or thrown error before the action completed normally.

---

## **3.3 Inspecting internal state**

`Controller.js` uses plain instance fields and maps, so the current controller state is inspectable without special tooling.

### **Useful internal fields**

| Field             | What it tells you                                |
| ----------------- | ------------------------------------------------ |
| `_shared`         | current shared render data                       |
| `_middleware`     | registered controller middleware entries         |
| `_before`         | registered `beforeEach` hooks                    |
| `_after`          | registered `afterEach` hooks                     |
| `_rawActions`     | raw bound action methods keyed by name           |
| `_wrappedActions` | cached wrapped handlers keyed by name            |
| `_active`         | current active execution scope, or `null`        |
| `_reserved`       | names that will never be auto-wrapped as actions |

### **Quick inspection snippet**

```js
console.log({
  shared: controller._shared,
  beforeCount: controller._before.length,
  middlewareCount: controller._middleware.length,
  afterCount: controller._after.length,
  rawActions: [...controller._rawActions.keys()],
  wrappedActions: [...controller._wrappedActions.keys()],
  active: controller._active,
});
```

> Note
> These are real fields in the current implementation, but they are still internal structure. Use them for debugging, testing, and tooling — not as part of a long-term public application contract unless you control both sides.

---

## **3.4 Troubleshooting matrix**

### **Symptom → Cause → Fix**

| Symptom                                                                   | Likely cause                                                                                | Fix                                                                                             |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| A helper method became routable                                           | it was public, function-valued, not reserved, and did not start with `_`                    | rename it to `_helperName()` or move it out of the controller                                   |
| My action received `ctx` instead of `req, res, next`                      | the method declares fewer than 2 parameters                                                 | declare at least two parameters, or use `ctx`-style intentionally                               |
| `afterEach()` never runs                                                  | execution short-circuited earlier or errored                                                | inspect `beforeEach`, middleware, and action returns; use `onFinally()` for always-run logic    |
| `ctx.route(...)` returns `""`                                             | no compatible Router was found                                                              | inject `router` or `Router`, or define a compatible global Router                               |
| `ctx.redirectRoute(...)` redirects to an empty string                     | `ctx.route(...)` returned `""`                                                              | fix Router injection before using route-based redirects                                         |
| `[Controller.render] res.render missing`                                  | response contract does not provide `render()`                                               | provide `res.render`, or avoid render helpers in that route                                     |
| `[Controller.redirect] res.redirect missing`                              | response contract does not provide `redirect()`                                             | provide `res.redirect`, or return a string only when the runtime can redirect                   |
| `[Controller.json] res.json missing`                                      | response contract does not provide `json()`                                                 | provide `res.json`, or use another response path                                                |
| Flash or toast helpers do nothing                                         | injected store lacks the needed methods                                                     | inject a compatible store, or call your own store/service directly                              |
| `toast(type, ttlMs)` appears ignored                                      | current store only accepts `addNotification(message)`                                       | use a richer store implementation, or encode metadata yourself                                  |
| `ctx.resolveParam(...)` does not receive `req` / `res`                    | current store method advertises length `< 3`                                                | call `ctx.store.resolveParam(name, raw, { req, res })` directly when needed                     |
| Cleanup never runs                                                        | nobody called the disposer returned by the wrapped action                                   | keep the returned cleanup function and invoke it on route disposal                              |
| Dev error panel does not show                                             | `devErrors` is false, `res.render` is missing, or custom error logic handled it differently | enable `devErrors`, verify `res.render`, or inspect `onError()` override                        |
| Error is “handled” but still bubbles                                      | your `onError()` override forgot to return `true`                                           | return `true` after handling                                                                    |
| `onCleanup()` seems to register against the wrong action                  | same controller instance is handling overlapping executions                                 | do not share one controller instance across parallel active requests                            |
| Controller module still loads the default Store even when I inject my own | `Controller.js` statically imports the shared Store module at load time                     | verify Store-module compatibility in the host runtime, or alias/mock it at build time if needed |

---

## **3.5 Logging surfaces in the default implementation**

The module does not emit custom app events, but it does log through `console.*`.

### **Built-in logging points**

| Level           | Origin                | What it indicates                          |
| --------------- | --------------------- | ------------------------------------------ |
| `console.error` | `onError()`           | the controller caught an error             |
| `console.warn`  | `toast()`             | store notification integration threw       |
| `console.warn`  | `extendCtx()` wrapper | context extension threw                    |
| `console.warn`  | cleanup runner        | one cleanup callback threw during disposal |
| `console.warn`  | dev error render path | custom or default dev rendering failed     |

If you are debugging strange behavior, open the console first. Several important failure modes are intentionally softened into warnings rather than hard crashes.

---

## **3.6 How to inspect the active scope**

When a wrapped action is running, `_active` looks roughly like this:

```js
{
  action: "show",
  req,
  res,
  next,
  startedAt,
  cleanups: [],
  abortController,
  ctx
}
```

### **Useful checks during debugging**

```js
console.log(controller._active?.action);
console.log(controller._active?.cleanups?.length);
console.log(!!controller._active?.abortController);
console.log(controller._active?.ctx?.params);
```

> Warning
> `_active` is meaningful only while a wrapped action is actually running.

---

# **4. Security & Safety Notes**

## **4.1 What is safe by default**

### **Built-in dev panel escapes HTML**

The default development error panel escapes:

* action name
* status
* error name
* message
* stack trace

before inserting them into the inline HTML string.

That is a real safety measure built into the module.

### **No direct DOM/event interception logic**

`Controller.js` does not add DOM listeners, morph HTML, patch browser history, or directly manipulate the document. Its only HTML-related behavior is constructing the inline dev error panel string for `res.render(...)`.

### **Capability-based helpers fail softly**

Missing store methods do not automatically crash the controller. Missing response methods do throw when you call the specific helper, which is safer than silent failure.

---

## **4.2 Real risk areas**

### **Risk 1 — development error leakage**

The dev error path can expose:

* stack traces
* raw error messages
* status codes
* payloads, depending on your error object and renderer

That is useful in development and dangerous in production.

### **Risk 2 — custom `devErrorView` can bypass built-in escaping**

If you provide a custom `devErrorView` string or function, your renderer decides how safe that output is. The built-in `_escapeHtml()` protections apply only to the default inline panel.

### **Risk 3 — JSON fallback exposes `message`, `status`, and `payload`**

The default JSON error shape includes:

```js
{
  ok: false,
  error: {
    name,
    message,
    status,
    payload
  }
}
```

Do not put secrets into error messages or `ControllerError.payload` unless your response layer guarantees they will stay private.

### **Risk 4 — redirect targets are trusted**

If an action returns a string, or if you call `redirect(...)`, the controller does not validate whether the destination is internal, external, safe, or malicious. That validation belongs to your routing and policy layers.

### **Risk 5 — `ctx.fetch()` does not sanitize URLs**

`ctx.fetch()` only injects the current abort signal. It does not validate or normalize the URL or request options you pass.

### **Risk 6 — logs may contain sensitive data**

The default `onError()` logs the error object with `console.error(...)`. In shared or production logging environments, that may expose data you would rather redact.

---

## **4.3 Hardening checklist**

| Recommendation                                                       | Why                                                                 |
| -------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Set `devErrors = false` in production                                | prevents dev HTML error rendering and stack exposure                |
| Keep `ControllerError.payload` minimal and non-sensitive             | default JSON fallback can expose it                                 |
| Prefer custom `onError()` in public-facing controllers               | lets you redact internal details and render stable user-safe errors |
| Validate redirect destinations before returning strings              | controller does not protect against bad redirect targets            |
| Validate params/query before using them in `fetch()` or render logic | controller does not sanitize inputs                                 |
| Treat `ctx.route()` output as Router-owned, not automatically safe   | a broken Router can still generate bad URLs                         |
| Avoid shared controller instances across overlapping requests        | reduces cross-request state bleed risk through `_active`            |
| Audit custom `devErrorView` implementations                          | they can bypass the built-in escaped panel behavior                 |

> Warning
> `Controller.js` is an orchestration module, not a security framework. It does not do authentication, authorization, CSRF protection, URL allow-listing, input validation, or secret redaction for you.

---

## **4.4 DOM injection / XSS relevance**

### **✅ Confirmed**

The default inline dev error panel escapes dynamic values before embedding them in HTML.

### **⚠️ Needs care**

Custom `devErrorView` implementations may render unsafe HTML if your renderer treats raw strings or templates unsafely.

### **Not directly applicable**

This module does not morph arbitrary HTML into the DOM and does not implement event interception. If those risks exist in your app, they come from the renderer, Router, templates, or other modules — not from `Controller.js` itself.

---

# **5. Compatibility**

## **5.1 Runtime feature compatibility matrix**

| Feature / contract                                                           | Used by                                   | Required for all usage? | Behavior if missing                                     |
| ---------------------------------------------------------------------------- | ----------------------------------------- | ----------------------- | ------------------------------------------------------- |
| Modern ESM + classes + async/await + Maps/Sets + optional chaining           | entire module                             | **yes**                 | module will not run in very old JS engines              |
| `globalThis` / `window`                                                      | dev flag detection, Router fallback       | no                      | code falls back safely where possible                   |
| `performance.now()`                                                          | action timing                             | no                      | falls back to `Date.now()`                              |
| `AbortController`                                                            | per-action abort support                  | no                      | `signal` becomes `undefined`; abort cleanup is skipped  |
| `fetch`                                                                      | `ctx.fetch()` only                        | no                      | `ctx.fetch()` throws when called                        |
| `res.render()`                                                               | render helpers, dev error panel           | no                      | render helpers throw when used; dev panel cannot render |
| `res.redirect()`                                                             | redirect helpers, redirect short-circuits | no                      | redirect helper throws when used                        |
| `res.json()`                                                                 | JSON helpers, JSON error fallback         | no                      | JSON helper throws when used; JSON fallback unavailable |
| `Router.controller()`                                                        | `controller()` sugar                      | no                      | `controller()` throws when used                         |
| `Router.resource()`                                                          | `resource()` sugar                        | no                      | `resource()` throws when used                           |
| `Router.resources()`                                                         | `resources()` sugar                       | no                      | `resources()` throws when used                          |
| `Router.route()` / `Router.url()`                                            | `ctx.route()` / `ctx.redirectRoute()`     | no                      | `ctx.route()` returns `""`                              |
| `store.getAsSignals()`                                                       | automatic `$store` derivation             | no                      | `$store` falls back to `store`                          |
| `store.setErrors()` / `setOldInput()` / `clearFlash()` / `addNotification()` | flash + toast helpers                     | no                      | those helpers become no-ops or simple passthroughs      |
| `store.resolveParam()`                                                       | `ctx.resolveParam()`                      | no                      | raw param value is returned unchanged                   |

---

## **5.2 Browser compatibility assumptions**

### **✅ Confirmed**

The controller itself has no direct dependency on:

* `document`
* the DOM
* `History` API
* `URL` API
* `requestAnimationFrame`

### **✅ Confirmed**

It gracefully handles missing:

* `performance.now()`
* `AbortController`
* `fetch` (unless you call `ctx.fetch()`)

### **Best interpretation**

This is a modern JavaScript controller runtime with optional browser enhancements, not a browser-only DOM utility.

---

## **5.3 SSR and server-side usage**

### **✅ Confirmed**

The controller logic itself is largely environment-agnostic:

* it can work with plain `req` / `res` objects
* it does not need the DOM
* its core helpers are ordinary JavaScript

### **⚠️ Needs verification**

`Controller.js` statically imports the shared Store module at load time:

```js
import { store as defaultStore } from "../../reactive/core/Store.js";
```

So even if you later inject a custom store at construction time, the host runtime still needs to successfully load the default Store module and its transitive dependencies.

### **Practical recommendation**

For SSR or non-browser runtimes:

* verify the Store module import path works in that environment
* inject an explicit store and Router
* avoid sharing one controller instance across overlapping requests

---

## **5.4 RawNode / WordPress / custom host environments**

### **RawNode Reactive**

This module is a natural fit. The default Store and Router conventions line up with its design.

### **WordPress or other embedded hosts**

`Controller.js` uses no WordPress-specific APIs. That is good news.

But it still assumes your host environment can provide:

* module loading
* response helpers such as `render`, `redirect`, or `json`
* Router integration if you want route sugar or named route helpers

### **Best practice for non-standard hosts**

Inject dependencies explicitly instead of leaning on globals:

```js
new MyController({
  store,
  router,
  devErrors: false,
});
```

> Tip
> Explicit injection is the most portable way to use this module across different runtimes.

---

## **5.5 Single-instance concurrency compatibility**

This is the most important compatibility caveat in the whole module.

### **✅ Confirmed implementation fact**

The active request scope is stored on `this._active`.

### **⚠️ Operational consequence**

One controller instance is best treated as:

### **safe for sequential use**

but

### **not something you should assume is safe for overlapping concurrent active actions**

### **Recommended patterns**

| Environment     | Safe pattern                                                                |
| --------------- | --------------------------------------------------------------------------- |
| client-side SPA | one controller instance per route/controller family, sequential navigation  |
| tests           | one fresh controller instance per test or test case                         |
| server / SSR    | one controller instance per request, or otherwise ensure no overlapping use |

---

# **6. FAQ**

## **Q1 — Do I need to call `controller.action("name")` manually?**

No. In most cases, no.

Eligible public methods are auto-wrapped during construction and written back onto the instance, so code like:

```js
Router.get("/docs", controller.index);
```

already works.

Use `action("name")` when you explicitly want the wrapped handler by name.

---

## **Q2 — Why did one of my helper methods become a route action?**

Because it was:

* public
* function-valued
* not reserved
* not prefixed with `_`

That is exactly how action discovery works.

### **Fix**

Rename helpers to `_helperName()` or move them out of the controller.

---

## **Q3 — Can one controller mix `ctx`-style and `req, res, next` actions?**

Yes.

That is explicitly supported. The wrapper decides call style by declared parameter count:

* fewer than 2 parameters → `ctx`-style
* 2 or more parameters → Express-ish style

---

## **Q4 — What happens if an action returns `false`?**

The controller treats it as **cancel**.

No render and no redirect happen automatically. In the intended Router flow, the previous view may remain mounted if nothing new is rendered.

---

## **Q5 — What happens if an action returns a string?**

The controller treats it as a **redirect target** and calls `res.redirect(to)` when that method exists.

If your response contract does not support redirects, that flow is not usable.

---

## **Q6 — What is the difference between `this.abort(...)` and `ctx.abort(...)`?**

`this.abort(...)` returns a `ControllerError`.

`ctx.abort(...)` throws a `ControllerError` immediately.

### **Use these patterns**

```js
throw this.abort(404, "Not Found");
```

or:

```js
ctx.abort(404, "Not Found");
```

---

## **Q7 — Does `afterEach()` always run?**

No.

`afterEach()` runs only if execution reaches the post-action phase. It does **not** run after:

* earlier cancel
* earlier redirect
* thrown error before that phase

If you need always-run logic, use `onFinally()` instead.

---

## **Q8 — Can I replace `controller.store` after construction?**

Yes, but be careful.

The controller does not automatically recompute `$store` when `store` changes later.

### **Recommended update pattern**

```js
controller.store = nextStore;
controller.$store = typeof nextStore.getAsSignals === "function"
  ? nextStore.getAsSignals()
  : nextStore;
```

---

## **Q9 — Is `ctx.resolveParam(...)` guaranteed to pass `req` and `res` into the Store?**

No.

It only forwards contextual data when the store advertises a `resolveParam` signature length of at least 3.

With the provided default Store implementation, the helper currently chooses the 2-argument path because the third parameter has a default value and does not count toward function length.

### **If you need the third argument now**

Call:

```js
ctx.store.resolveParam(name, raw, { req: ctx.req, res: ctx.res });
```

directly.

---

## **Q10 — Is `Controller.js` browser-only?**

No, not by its own logic.

The controller itself is mostly environment-agnostic. But your actual runtime still needs to satisfy the pieces you use:

* response helpers
* Router helpers
* optional `fetch`
* optional `AbortController`
* successful loading of the imported Store module

---

## **Q11 — Can I use one controller instance as a singleton across many parallel requests?**

You should not assume that is safe.

Because active execution state lives on `this._active`, overlapping active actions on the same instance can interfere with helpers that rely on the current active scope.

### **Safer rule**

Treat one controller instance as **sequential-use**, not **parallel-use**.

---

## **Q12 — Are there any custom events emitted by this module?**

No.

There is no event emitter and no named custom event surface in `Controller.js`.

Observable outputs are:

* returned cleanup disposer functions
* response helper calls
* thrown / handled errors
* `console.error` / `console.warn`
* subclass hooks like `onFinally()` and `onError()`

---

# **7. Reference Appendix**

## **7.1 Glossary**

| Term                       | Meaning in `Controller.js`                                                     |
| -------------------------- | ------------------------------------------------------------------------------ |
| **action**                 | a public controller method that has been wrapped into a route handler          |
| **raw action**             | the original bound method stored in `_rawActions`                              |
| **wrapped action**         | the runtime handler stored in `_wrappedActions` and assigned onto the instance |
| **active scope**           | the current per-action execution state stored in `_active`                     |
| **`ctx`**                  | the route context object built by `ctx()`                                      |
| **short-circuit**          | early termination via cancel, redirect, or error                               |
| **cancel**                 | a `false` result from hooks/middleware or action, meaning “do nothing further” |
| **redirect**               | a string result interpreted as a redirect target                               |
| **shared view data**       | controller-wide render payload stored in `_shared`                             |
| **cleanup**                | work registered for later route disposal                                       |
| **`safeNext`**             | normalized `next` function used inside the wrapped action                      |
| **dev error panel**        | default inline HTML debug panel rendered by `onError()` in dev mode            |
| **reserved name**          | method name that will not be auto-wrapped as an action                         |
| **signal view (`$store`)** | optional signal-oriented projection of the store                               |

---

## **7.2 Event names emitted**

### **Custom events**

None.

`Controller.js` does not define or emit named framework events.

---

## **7.3 Observable logging surfaces**

| Surface               | Exact prefix / behavior                           | When it happens                             |
| --------------------- | ------------------------------------------------- | ------------------------------------------- |
| `onError()`           | `console.error([ClassName:action], err)`          | controller catches an error                 |
| `toast()` warning     | `"[Controller.toast] addNotification failed:"`    | store notification call throws              |
| `extendCtx()` warning | `"[Controller.extendCtx] error:"`                 | custom context extension throws             |
| cleanup warning       | `"[Controller.cleanup] error:"`                   | one cleanup callback throws during disposal |
| dev render warning    | `"[Controller.onError] dev error render failed:"` | custom or default dev render path fails     |

> Note
> These are not lifecycle hooks by themselves, but they are the built-in observability points you will most often see during debugging.

---

## **7.4 Lifecycle hooks and extension points**

| Hook / point                 | Public?       | Called by base class?         | Timing                               | Purpose                                                                 |
| ---------------------------- | ------------- | ----------------------------- | ------------------------------------ | ----------------------------------------------------------------------- |
| `boot()`                     | yes           | yes                           | once, after auto-wrap in constructor | setup shared data, hooks, middleware                                    |
| `beforeEach(fn)`             | yes           | yes, through wrapper          | before middleware and action         | cross-cutting pre-action logic                                          |
| `use(fn)` / `middleware(fn)` | yes           | yes, through wrapper          | after `beforeEach`, before action    | policy / guards / setup                                                 |
| action method                | yes           | yes, through wrapper          | main execution phase                 | actual route logic                                                      |
| `afterEach(fn)`              | yes           | yes, through wrapper          | after action if reached              | post-action success-path logic                                          |
| `onCleanup(fn)`              | yes           | indirectly via route disposer | later, on disposal                   | tear down background work                                               |
| `extendCtx(ctx)`             | reserved hook | yes                           | every `ctx()` build                  | add custom fields / helpers                                             |
| `onError(err, ctx)`          | yes           | yes                           | when wrapped execution throws        | error handling / render / redirect / fallback                           |
| `onFinally(info)`            | reserved hook | yes                           | wrapper `finally` block              | timing / tracing / metrics                                              |
| `routes`                     | reserved name | no                            | never by base class                  | safe place for Router-related metadata or helpers without auto-wrapping |

---

## **7.5 Internal state shape snapshot**

### **Controller instance snapshot**

```js
{
  store,
  $store,
  devErrors,
  devErrorView,

  _shared: {},
  _middleware: [],
  _before: [],
  _after: [],

  _rawActions: Map(),
  _wrappedActions: Map(),

  _active: null,

  _reserved: Set(...)
}
```

### **Current active scope snapshot**

```js
{
  action: "show",
  req,
  res,
  next,
  startedAt: 1234.56,
  cleanups: [],
  abortController,
  ctx
}
```

### **`ctx` snapshot**

```js
{
  controller,
  action,
  startedAt,

  req,
  res,
  next,

  params,
  query,
  locals,

  store,
  $store,

  abortController,
  signal,

  render(viewName, data = {}, opts = {}),
  redirect(to),
  json(data),

  route(name, params, query),
  redirectRoute(name, params, query),

  flashErrors(errors = {}),
  flashOld(input = {}),
  clearFlash(),
  toast(message, type = "info", ttlMs),

  onCleanup(fn),
  cleanup(fn),

  abort(status = 500, message = "Aborted", payload = null),
  fetch(input, init = {}),
  resolveParam(nameOrAlias, raw, opts = {})
}
```

> Warning
> These snapshots describe the current implementation accurately, but they include internal fields and runtime shapes. Treat them as debugging and documentation aids, not as permission to tightly couple application logic to every private field.

---

## **7.6 Reserved-name summary**

The controller prevents these kinds of names from becoming route actions:

### **1. All base-class method names**

Anything already present on `Controller.prototype` is reserved.

### **2. Additional lifecycle names**

These are explicitly added to `_reserved`:

* `boot`
* `onFinally`
* `extendCtx`
* `routes`

### **3. Underscore-prefixed methods**

Any method starting with `_` is skipped during auto-wrapping.

---

## **7.7 Minimal “known-good” controller skeleton**

```js
import Controller from "./Controller.js";

export class AppController extends Controller {
  boot() {
    this.share({
      appName: "RawNode Reactive",
    });

    this.beforeEach((ctx) => {
      console.debug("[start]", ctx.action);
    });
  }

  extendCtx(ctx) {
    ctx.isAuthenticated = !!ctx.locals.user;
  }

  async onError(err, ctx) {
    if (ctx.res?.json) {
      return super.onError(err, ctx);
    }
    return false;
  }

  onFinally(info) {
    console.debug("[done]", info.action, info.elapsedMs);
  }
}
```

This skeleton uses the module the way it was designed:

* one-time setup in `boot()`
* shared data through `share()`
* safe context enrichment through `extendCtx()`
* explicit error policy through `onError()`
* always-run timing through `onFinally()`

---

# **8. Final Summary**

`Controller.js` stays production-friendly because it does **not** try to do everything.

It owns exactly the right layer of responsibility:

* action discovery and wrapping
* request-scope orchestration
* hook / middleware sequencing
* shared render data merging
* cleanup collection
* abort-aware convenience
* error shaping and debug rendering
* Store and Router integration through narrow contracts

And it deliberately leaves the rest to the surrounding system:

* Router decides route semantics
* `res` decides rendering / redirect / JSON behavior
* Store decides flash, notifications, and param resolution details
* your application decides security policy, validation, and redirect safety

The most important production takeaway is this:

### **`Controller.js` is small, predictable, and powerful — as long as you respect its execution model.**

That means:

* keep controllers focused
* use underscore helpers for non-actions
* do not assume `afterEach()` is “finally”
* dispose returned cleanup functions
* disable dev errors in production
* inject Router and Store explicitly when portability matters
* avoid overlapping concurrent use of the same controller instance

With that model in mind, `Controller.js` is not just a convenient base class. It is a clean controller runtime for real applications.

---

*Documentation complete.*
