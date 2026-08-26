# **RawNode Reactive — Controller.js Documentation**

## **CHAPTER 2 — Mental Model, Lifecycle & Execution Flow**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

Chapter 1 explained **why** `Controller.js` exists. This chapter explains **how it actually runs**.

If you understand this chapter, you will understand the controller’s real execution model:

* how a subclass is initialized
* how public methods become route handlers
* how one navigation creates one temporary execution scope
* how `ctx`, middleware, hooks, cleanup, redirects, cancellation, and errors fit together
* where the controller integrates with Router and Store, and where it deliberately does **not** own the behavior itself

This is the chapter that turns the module from “nice API” into a system you can reason about confidently in production.

---

# **2. The Core Mental Model**

`Controller` is best understood as a **class-to-handler compiler that runs at construction time**.

You subclass `Controller`, write normal public methods such as `index()`, `show()`, or `save()`, and the constructor immediately scans that subclass, binds each eligible method to the instance, wraps it in the controller runtime, and replaces the instance method with that wrapped handler. That is why route registration can safely pass `controller.home` directly without manual `.bind(this)`. Private helpers are excluded by convention via a leading `_`, and several lifecycle names are also reserved so they are not treated as actions.

At runtime, every wrapped action creates a temporary **navigation scope**. That scope holds the current request, response, start time, cleanup callbacks, an optional `AbortController`, and the generated `ctx` object. The controller stores that scope on `this._active` while the action is running, which is why `this.signal`, `this.onCleanup()`, and `this.ctx()` can all work without you manually threading state around yourself.

In other words:

### **A controller instance is long-lived.**

### **An action execution scope is short-lived.**

That distinction is the foundation of the whole module.

---

# **3. High-Level Execution Flow**

Here is the controller lifecycle in one picture:

```text
Subclass construction
    |
    +--> copy injected deps onto instance
    +--> attach default store / $store
    +--> configure dev error defaults
    +--> initialize internal registries
    +--> reserve non-action method names
    +--> auto-wrap public methods
    +--> run boot() if present
    |
Route handler invocation
    |
    +--> create request scope (_active)
    +--> build ctx
    +--> patch res.render() to merge shared data
    +--> add abort cleanup
    +--> run beforeEach hooks
    +--> run controller middleware
    +--> run raw action
    +--> run afterEach hooks
    +--> return one cleanup function to Router
    |
error?
    |
    +--> onError(err, ctx)
    +--> handled? return cleanup
    +--> not handled? rethrow
    |
finally
    |
    +--> restore res.render
    +--> restore previous _active
    +--> call onFinally(...)
```

Every major behavior in the file hangs off that flow: `share()` works because `res.render()` is temporarily patched, `ctx.fetch()` works because the scope owns an `AbortController`, and cleanup registration works because the scope owns a `cleanups` array.

---

# **4. Constructor Boot Sequence**

The constructor is not passive. It performs real setup work immediately. Specifically, it:

1. copies the injected `deps` object onto the controller instance
2. assigns the shared default Store when `this.store` is missing
3. derives `$store` from `store.getAsSignals()` when available, otherwise falls back to the store object itself
4. determines `devErrors` from `globalThis.__RN_DEV__` or `globalThis.__DEV__` when not explicitly provided
5. initializes `_shared`, `_middleware`, `_before`, `_after`, `_rawActions`, `_wrappedActions`, `_active`, and `_reserved`
6. adds `boot`, `onFinally`, `extendCtx`, and `routes` to the reserved method-name set
7. auto-wraps public actions
8. finally calls `boot()` if the subclass defines it

### **Internal controller state created by the constructor**

The following internal fields are guaranteed to exist after construction:

| Internal field         | Purpose                                                                        |
| ---------------------- | ------------------------------------------------------------------------------ |
| `this._shared`         | controller-wide data merged into every `res.render()` during wrapped execution |
| `this._middleware`     | controller middleware entries                                                  |
| `this._before`         | `beforeEach` hook entries                                                      |
| `this._after`          | `afterEach` hook entries                                                       |
| `this._rawActions`     | map of original bound action methods                                           |
| `this._wrappedActions` | map of wrapped route handlers                                                  |
| `this._active`         | current per-action scope, or `null` when idle                                  |
| `this._reserved`       | set of method names that must never become actions                             |

That state is established directly in the constructor before `boot()` is called, so `boot()` runs against a fully initialized controller instance.

> Note
> The reservation model is name-based. Any subclass method named like a base method or one of the added lifecycle names will not become a route action, even if it is public.

---

# **5. How Action Discovery Actually Works**

Action discovery is intentionally simple:

* the controller inspects the subclass prototype
* it skips `constructor`
* it skips names starting with `_`
* it skips any name present in `_reserved`
* it only wraps function-valued properties
* it binds the original method to `this`
* it stores that bound original in `_rawActions`
* it generates a wrapped handler through `this.action(name)`
* it overwrites the instance property with the wrapped handler

That means the following subclass:

```js
import Controller from "./Controller.js";

class DocsController extends Controller {
  home(ctx) {
    return ctx.json({ action: ctx.action });
  }

  _slugify(text) {
    return String(text).toLowerCase().replace(/\s+/g, "-");
  }

  boot() {
    this.share({ area: "docs" });
  }
}
```

behaves like this:

* `home` becomes a wrapped action
* `_slugify` stays a private helper
* `boot` runs as a lifecycle hook, not a route action

### **Why this matters**

This design eliminates two common sources of controller bugs:

* **lost `this` binding**
* **manual handler registration noise**

Once constructed, `controller.home` is already the safe handler version the Router should call.

> Warning
> Any public subclass helper that does **not** start with `_` can become an action unless its name is reserved. In practice, helper methods should be prefixed with `_` unless you intentionally want them routable.

---

# **6. One Action = One Execution Scope**

When a wrapped action runs, the controller creates a fresh request-scoped object and stores it on `this._active`:

```js
{
  action: name,
  req,
  res,
  next: safeNext,
  startedAt,
  cleanups,
  abortController,
  ctx: null
}
```

Immediately afterward, it builds `ctx`, assigns it back to `_active.ctx`, and temporarily patches `res.render()` so every render automatically merges `this._shared` first. If the platform supports `AbortController`, the wrapper also registers a cleanup that aborts the signal when the route disposer is later run.

### **The request scope contains**

| Scope member      | Meaning                                              |
| ----------------- | ---------------------------------------------------- |
| `action`          | current action name                                  |
| `req` / `res`     | request and response objects passed in by the Router |
| `next`            | controller-normalized `safeNext` function            |
| `startedAt`       | timestamp from `performance.now()` or `Date.now()`   |
| `cleanups`        | array of deferred disposer callbacks                 |
| `abortController` | optional per-navigation abort controller             |
| `ctx`             | generated route context object                       |

The controller restores both `res.render` and the previous `_active` value in `finally`, which is how one controller instance can be reused across multiple navigations safely.

### **Idle → active → restored**

```text
idle controller
   |
   +--> action starts
          this._active = new scope
          ctx created
          res.render patched
   |
   +--> action completes / short-circuits / errors
   |
   +--> finally
          res.render restored
          this._active = previous scope
```

This is why `this.signal` only has meaning while an action is active, and why `this.onCleanup()` silently does nothing outside that window unless `_active.cleanups` exists.

---

# **7. The Route Context (`ctx`)**

`ctx` is the controller’s higher-level execution object. It can be built explicitly with `this.ctx(req, res, next)` or implicitly by the action wrapper before the raw action runs. The builder also backfills missing `req`, `res`, `next`, `action`, `startedAt`, and `abortController` from the currently active scope when available, which makes it usable both inside wrapped actions and from explicit lifecycle code.

### **Confirmed `ctx` shape**

| `ctx` field                                      | Behavior                                                          |
| ------------------------------------------------ | ----------------------------------------------------------------- |
| `controller`                                     | the current controller instance                                   |
| `action`                                         | action name                                                       |
| `startedAt`                                      | start timestamp for this run                                      |
| `req`, `res`, `next`                             | current request/response/next references                          |
| `params`, `query`                                | derived from `req.params` and `req.query`, defaulting to `{}`     |
| `locals`                                         | taken from `req.locals` or `res.locals`, defaulting to `{}`       |
| `store`, `$store`                                | direct controller store references                                |
| `abortController`, `signal`                      | per-navigation abort objects when supported                       |
| `render`, `redirect`, `json`                     | response helpers                                                  |
| `route`, `redirectRoute`                         | Router integration helpers                                        |
| `flashErrors`, `flashOld`, `clearFlash`, `toast` | store-backed UI helpers                                           |
| `onCleanup`, `cleanup`                           | cleanup registration aliases                                      |
| `abort`                                          | throws `ControllerError`                                          |
| `fetch`                                          | fetch wrapper that injects `signal` unless one is already present |
| `resolveParam`                                   | delegates to `store.resolveParam()` when supported                |

All of those fields are created directly in `ctx()` and may be extended by an optional `extendCtx(ctx)` hook. Errors thrown by `extendCtx()` are swallowed and logged with `console.warn`, so extension is intentionally non-fatal.

### **Minimal `ctx`-style action**

```js
import Controller from "./Controller.js";

class ProfileController extends Controller {
  show(ctx) {
    return ctx.json({
      action: ctx.action,
      params: ctx.params,
      query: ctx.query,
    });
  }
}
```

Because `show` has only one declared parameter, the wrapper calls it as `show(ctx)`.

### **Express-ish action using `ctx` internally**

```js
import Controller from "./Controller.js";

class AccountController extends Controller {
  settings(req, res, next) {
    const ctx = this.ctx(req, res, next);

    if (!ctx.locals.user) {
      return next("/login");
    }

    return ctx.render("account.settings", {
      user: ctx.locals.user,
    });
  }
}
```

Because `settings` declares at least two parameters, the wrapper calls it as `settings(req, res, safeNext)`.

> Tip
> `ctx.route()` does **not** throw when no Router is available. It returns an empty string when neither an injected Router nor `globalThis.Router` exposes `route()` or `url()`. That makes it safe but also easy to miss misconfiguration if you never validate the returned URL.

---

# **8. Middleware and Hook Semantics**

`Controller` supports three pre/post-action execution layers:

* `beforeEach(fn, opts)`
* `use(fn, opts)` / `middleware(fn, opts)`
* `afterEach(fn, opts)`

All three store entries in the same shape:

```js
{ fn, only, except }
```

and all three are filtered through `_matchesAction(actionName, only, except)`, which turns scalars into arrays, drops falsey values, applies `only` as an allow-list, and applies `except` as a deny-list.

### **Supported hook/middleware signatures**

| Signature                           | Supported? | Notes                            |
| ----------------------------------- | ---------- | -------------------------------- |
| `(ctx) => ...`                      | yes        | context-style                    |
| `(req, res, next) => ...`           | yes        | Express-ish style                |
| async function returning a promise  | yes        | awaited                          |
| function returning cleanup callback | yes        | cleanup is registered            |
| function returning `false`          | yes        | cancel                           |
| function returning string           | yes        | redirect                         |
| function returning `Error`          | yes        | converted to error short-circuit |

That behavior is implemented in `_runList()` and `_callHookOrMiddleware()`. Express-ish hooks and middleware are wrapped in a Promise that resolves when they return a value, resolve a returned promise, or call `next(v)`. Context-style functions are simply awaited directly.

### **Return-value semantics**

| Return value      | Meaning          |
| ----------------- | ---------------- |
| `undefined`       | continue         |
| `false`           | cancel           |
| `"some/url"`      | redirect         |
| `Error`           | fail             |
| `() => cleanup()` | register cleanup |

A cancellation does not render anything. The code explicitly documents that in this case the Router keeps the previous view mounted if no render happens.

### **Important nuance: action semantics are not identical to middleware semantics**

Hooks and middleware are fully `next()`-aware because `_callHookOrMiddleware()` wraps Express-ish functions in a Promise and waits for `next(v)` when necessary. Actions are different: the wrapper directly does `await raw(req, res, safeNext)` or `await raw(ctx)`. That means Express-style actions should still return or await their async work; they are **not** completed by an internal Promise around `next()` the way middleware is.

This is the most important behavioral distinction in the file.

---

# **9. Full Action Lifecycle, Step by Step**

The wrapped action performs the following sequence:

| Phase | What happens                                                                        |
| ----- | ----------------------------------------------------------------------------------- |
| 1     | create `startedAt`, `cleanups`, optional `AbortController`, and `safeNext`          |
| 2     | set `this._active`                                                                  |
| 3     | build `ctx` and store it on `_active.ctx`                                           |
| 4     | patch `res.render()` to merge shared data                                           |
| 5     | register abort cleanup                                                              |
| 6     | run `beforeEach` hooks                                                              |
| 7     | run controller middleware                                                           |
| 8     | execute raw action                                                                  |
| 9     | interpret raw action return value (`false`, `string`, function, etc.)               |
| 10    | run `afterEach` hooks                                                               |
| 11    | merge any action-returned cleanup into `cleanups`                                   |
| 12    | return one cleanup function back to the Router                                      |
| 13    | if errors occur, call `onError(err, ctx)`                                           |
| 14    | always restore `res.render`, restore `_active`, and call `onFinally()` when defined |

Every item in that table is directly visible in `action()` and the surrounding internal methods.

### **Short-circuit behavior inside the lifecycle**

* `beforeEach` can cancel or redirect before controller middleware runs
* controller middleware can cancel or redirect before the action runs
* the action itself can return `false` or a `string` to cancel or redirect
* `afterEach` runs only if execution reaches it
* a function returned from the action is treated as cleanup and inserted at the front of the cleanup list

### **Example: full flow**

```js
import Controller from "./Controller.js";

class DocsController extends Controller {
  boot() {
    this.share({ section: "docs" });

    this.beforeEach((ctx) => {
      console.log("before:", ctx.action);
    });

    this.use((ctx) => {
      if (ctx.query.redirect === "1") return "/docs";
    });

    this.afterEach((ctx) => {
      console.log("after:", ctx.action);
    });
  }

  show(ctx) {
    if (!ctx.params.slug) return false;

    ctx.onCleanup(() => {
      console.log("disposed:", ctx.action);
    });

    return ctx.render("docs.show", {
      slug: ctx.params.slug,
    });
  }
}
```

This controller will:

* run `beforeEach`
* run controller middleware
* possibly redirect before `show()`
* execute `show()`
* register cleanup
* run `afterEach`
* return one disposer to the Router

---

# **10. Cleanup and Abort Semantics**

Cleanup is a first-class concept in this module, but it is important to understand **when cleanup is registered** versus **when cleanup is executed**.

`Controller` itself does not immediately run cleanup callbacks at the end of the action. Instead, it collects them into an array and returns **one final disposer function**. The Router is expected to hold that disposer and call it when the route is disposed during a later navigation.

### **How cleanup enters the array**

Cleanup callbacks can come from three places:

1. `ctx.onCleanup(fn)` / `this.onCleanup(fn)` during action execution
2. middleware or hooks returning a cleanup function
3. the action itself returning a function

### **Abort behavior**

If `AbortController` exists, the wrapper creates one per action and immediately pushes a cleanup callback that aborts it later. That means the signal is navigation-scoped, not controller-scoped. `ctx.fetch()` automatically injects that signal when you do not provide one yourself, which is the intended pattern for cancellable data loading inside controllers.

> Warning
> The controller returns cleanup functions; it does not call them in `finally`. On unhandled errors, the wrapper rethrows instead of returning a disposer. That is an important runtime fact if your outer Router or caller decides how error paths are disposed.

---

# **11. Error Path and Finalization**

The default `onError(err, ctx)` does three things:

1. logs the error with controller name and action name
2. if `devErrors` is enabled and `res.render()` exists, tries to render either a custom dev view or a built-in HTML debug panel
3. otherwise, if `res.json()` exists, sends a JSON payload shaped like:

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

If `onError()` returns `true`, the wrapper treats the error as handled and returns the accumulated cleanup disposer. If it returns anything else, the error is rethrown.

### **Development error rendering**

The dev renderer supports two override modes:

* `devErrorView = "some.view.name"` → render a named view with `{ error, status, message, action }`
* `devErrorView = async (err, ctx) => ...` → return either a string or an object like `{ view, data }`

If no custom renderer is supplied, the module builds an inline HTML panel and passes that raw HTML string to `res.render()`. The code comment explicitly notes that `res.render()` treats strings containing `<` as inline templates rather than file lookups.

### **`onFinally()` is the timing hook**

Regardless of success or failure, the wrapper’s `finally` block restores `res.render`, restores the previous `_active` scope, and calls `onFinally({ ...ctx, elapsedMs })` when the subclass provides it. This is the correct place to add tracing, metrics, or action timing instrumentation.

---

# **12. Integration Points with Store**

`Controller` is store-aware, but not hard-wired to one giant state model.

By default, the constructor imports and assigns the shared `store` from `../../reactive/core/Store.js`. When the store exposes `getAsSignals()`, the controller also derives `$store` from it; otherwise `$store` simply falls back to the store object itself.

In the provided Store implementation, `getAsSignals()` returns a `Proxy` that first exposes real store properties and methods, and for any other property name returns `cache.select(prop)`. That is why `$store.login()` and `$store.user`-style reactive access can coexist in one object model.

The same Store implementation also provides the flash/toast helpers that the controller checks for dynamically:

* `setErrors(errors)`
* `setOldInput(input)`
* `clearFlash()`
* `addNotification(message)`

It also provides `resolveParam(name, raw, ctx)` for model-like route parameter resolution, which is exactly what `ctx.resolveParam()` delegates to when available.

### **Important compatibility note**

`Controller.toast(message, type, ttlMs)` is backward-compatible. It checks the arity of `store.addNotification`. In the Store source you provided, `addNotification` accepts only one argument (`message`), so `type` and `ttlMs` are ignored by this specific Store version even though the controller API is prepared for richer stores.

---

# **13. Edge Cases and Gotchas**

### **1. Public helper methods can become actions**

A helper like `formatTitle()` becomes routable if it is public and not reserved. Prefix helpers with `_` unless they are genuine actions.

### **2. Action style is chosen by declared parameter count**

If `raw.length >= 2`, the wrapper treats it as Express-ish and calls `raw(req, res, safeNext)`. Otherwise it calls `raw(ctx)`. That choice is purely based on arity, not on runtime type inspection.

### **3. Middleware and actions do not complete the same way**

Middleware can complete through `next(v)`, a returned promise, or a returned value. Actions are simply awaited by their return value. Express-style actions should therefore still return or await their async work explicitly.

### **4. `afterEach` is not unconditional**

If `beforeEach`, middleware, or the action short-circuits earlier, `afterEach` is never reached.

### **5. Cancel means “do nothing”**

A cancel short-circuit does not render anything. The code explicitly expects the Router to keep the existing view mounted when no render happens.

### **6. `ctx.route()` can silently return `""`**

Missing Router integration does not throw in `ctx.route()`. It returns an empty string. That is safe, but it can hide bad setup if you do not validate URLs.

### **7. `extendCtx()` is safe-but-soft**

Errors inside `extendCtx(ctx)` are swallowed and logged, not rethrown. That protects navigation flow, but it also means extension bugs may fail quietly unless you watch the console.

---

# **14. Performance Notes for the Lifecycle Model**

This module is lightweight in the hot path.

Per action, the wrapper allocates:

* one `cleanups` array
* one optional `AbortController`
* one `ctx` object
* one temporary `res.render` wrapper when rendering is available

Action discovery happens once per controller construction, not per navigation, because wrapped handlers are cached in `_wrappedActions` and instance methods are overwritten up front. That means the expensive-looking part—method scanning and wrapping—is constructor-time work, while navigation-time work is mostly scope creation and hook execution.

The hook runner itself is O(n) in the number of matching hooks/middleware entries for the current action, with a simple allow/deny filter based on `only` and `except`. There is no complex dependency graph or nested pipeline compiler here; just ordered sequential execution.

---

# **15. Summary**

`Controller.js` is not just a base class. It is a **deterministic controller runtime** with four defining ideas:

1. **discover and wrap public actions once**
2. **create one disposable execution scope per action**
3. **normalize mixed handler styles around a common lifecycle**
4. **return disposal work to the Router instead of hiding it**

If Chapter 1 answered “why use this module?”, Chapter 2 answers:

### **What exactly happens when `Router` calls `controller.someAction`?**

And the answer is now precise:

* the controller enters an active scope
* builds `ctx`
* merges shared render data
* runs hooks and middleware
* executes the raw action
* collects cleanup
* handles or rethrows errors
* restores state
* optionally reports elapsed time

Chapter 3 will build on this mental model with the smallest working controllers and route-ready examples.

---

Reply: “Begin Chapter 3” to continue.
