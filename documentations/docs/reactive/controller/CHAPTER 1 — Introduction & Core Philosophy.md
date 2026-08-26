# **RawNode Reactive — Controller.js Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

*Module path: `resources/assets/js/app/controllers/Controller.js`*

---

# **Documentation Map**

| Chapter   | Focus                                                                    |
| --------- | ------------------------------------------------------------------------ |
| Chapter 1 | Introduction, philosophy, fit, and use cases                             |
| Chapter 2 | Mental model, lifecycle, and action wrapping                             |
| Chapter 3 | Quick start and first working controllers                                |
| Chapter 4 | API reference: exports, constructor, middleware, hooks                   |
| Chapter 5 | API reference: rendering, store helpers, `ctx`, errors, route sugar      |
| Chapter 6 | Configuration and options deep dive                                      |
| Chapter 7 | Recipes and real-world controller patterns                               |
| Chapter 8 | Performance, troubleshooting, security, compatibility, FAQ, and appendix |

> Note
> This chapter documents only behavior confirmed in `Controller.js` and the shared `Store.js` dependency. Router internals are referenced only where this module explicitly delegates to them.  

---

# **1. Introduction**

`Controller.js` is RawNode Reactive’s class-based controller foundation. The module exports a default `Controller` base class and a named `ControllerError` error type. Its role is to turn controller classes into router-ready execution units: public methods are auto-wrapped as actions, controller-level middleware and hooks are supported, shared view data is merged into every render, cleanup work is tracked per navigation, async work can be aborted, and failures can be surfaced through a development error panel or JSON fallback. It is built for applications that want Laravel-like controller ergonomics, Express-like handler compatibility, and RawNode Reactive’s client/runtime execution model in one place. 

### **Module surface at a glance**

| Export                   | Type  | Purpose                                                                                             | Status      |
| ------------------------ | ----- | --------------------------------------------------------------------------------------------------- | ----------- |
| `default` (`Controller`) | class | Base controller runtime for actions, hooks, middleware, context, rendering helpers, and route sugar | ✅ Confirmed |
| `ControllerError`        | class | Throw-friendly error carrying `status`, `message`, and `payload`                                    | ✅ Confirmed |

No other public exports are defined in the provided module source. 

> Note
> This module is not the Router, not the Store, and not the renderer. It is the orchestration layer that sits between them.  

---

# **2. What Problem Does Controller.js Solve?**

Modern controller code usually repeats the same glue code:

### **✔ Challenge 1 — Route handlers lose class context**

Passing `router.get("/", controller.home)` often breaks `this`, or forces manual binding everywhere.

### **✔ Challenge 2 — Cross-cutting behavior gets duplicated**

Auth checks, preconditions, shared view data, cleanup registration, and navigation guards often get copied into every action.

### **✔ Challenge 3 — Navigation-scoped async work leaks**

Fetches, observers, timers, and subscriptions started by one route need a reliable way to stop when the user navigates away.

### **✔ Challenge 4 — Teams mix action styles**

Some handlers want `(req, res, next)`. Others want a richer `ctx` object. Without a unified wrapper, codebases fragment.

### **✔ Challenge 5 — Controller failures are inconsistent**

In development you want a readable failure surface. In runtime flows you still want a predictable structured fallback.

`Controller.js` addresses all five directly: it auto-wraps public methods, provides controller-wide middleware and `beforeEach`/`afterEach` hooks, creates a per-action cleanup and abort scope, supports both Express-ish and context-style actions, and centralizes failures through `ControllerError` and `onError()`.   

---

# **3. What This Module Actually Is**

At a practical level, `Controller` is a **request-scoped action wrapper hidden inside a class-based API**.

### **✅ Confirmed**

* The constructor copies any dependency object directly onto the instance.
* If no `store` is injected, the controller falls back to the shared default Store.
* If no `$store` is injected, it uses `store.getAsSignals()` when available, otherwise the plain store object.
* Public subclass methods are auto-wrapped into route handlers during construction.
* Methods prefixed with `_` are treated as private helpers and are not wrapped as actions.
* `boot`, `onFinally`, `extendCtx`, and `routes` are reserved names and are also excluded from action wrapping.
* `boot()` runs after auto-wrapping, so setup code executes with the controller already initialized.   

### **⚠️ External dependencies**

* Route registration semantics come from an external Router object. `Controller` only delegates to `Router.controller()`, `Router.resource()`, and `Router.resources()` when those methods exist.
* Rendering semantics come from the response object passed into the action. The controller expects `res.render()`, `res.redirect()`, and `res.json()` when those helpers are used.
* Store-backed helpers are capability-based. They only do work when the injected store implements the expected methods. With the shared Store source provided here, `setErrors()`, `setOldInput()`, `clearFlash()`, `addNotification()`, `getAsSignals()`, and `resolveParam()` are available.    

> Warning
> Any public subclass method that is not reserved and does not start with `_` becomes a candidate action. Helper methods such as `formatDate()` or `loadDraft()` should be named `_formatDate()` or `_loadDraft()` unless you intentionally want them exposed to the Router. 

---

# **4. Core Philosophy**

### **4.1 Public methods are actions; private methods are explicit**

RawNode Reactive’s controller base chooses convention over registration boilerplate. You write class methods, and the constructor turns them into stable, bound, wrapped route handlers. That keeps route declarations clean and lets `Router.get("/", controller.home)` work without extra `.bind(this)` calls. Private helpers are explicit through the `_` prefix instead of hidden magic.  

### **4.2 Dependency injection is simple, not ceremonial**

The controller does not ship its own container. It simply copies the `deps` object onto `this`, then fills in missing defaults such as `store`, `$store`, and `devErrors`. That keeps the base class lightweight and makes test doubles easy to inject. 

### **4.3 One navigation equals one execution scope**

Every wrapped action builds a fresh scope containing the current request, response, cleanup list, start time, and—when available—an `AbortController`. This is the heart of the design: a controller action is not just a function call, it is a disposable navigation unit. Cleanup registration and abort signaling are first-class because page transitions are first-class.  

### **4.4 Cross-cutting behavior should compose, not scatter**

Middleware, `beforeEach`, and `afterEach` all use the same matching model (`only` / `except`) and the same short-circuit semantics: `false` cancels, a `string` redirects, an `Error` fails, and a returned function is treated as cleanup work. This keeps the controller’s control plane uniform instead of fragmenting behavior across multiple patterns.  

### **4.5 A controller should not force one programming style**

The wrapper supports both:

* **Express-ish actions** — `action(req, res, next)`
* **Context-style actions** — `action(ctx)`

The decision is made by a simple heuristic: if the raw method expects at least two arguments, it is called in Express-like mode; otherwise it receives the controller-generated context object. That makes gradual migration practical and allows mixed controller codebases without special adapters.  

### **4.6 Development errors should be readable; runtime fallbacks should be predictable**

The default `onError()` implementation logs the failure, optionally renders a dev panel when `devErrors` is on and `res.render()` exists, and otherwise falls back to structured JSON when `res.json()` is available. It also supports a custom `devErrorView` as either a view name or a function. The goal is fast debugging without giving up deterministic fallback behavior.  

### **4.7 State integration is helpful, but optional**

The base controller clearly wants to cooperate with the shared Store, but it does so by feature detection rather than hard coupling. Flash helpers, toasts, signal exposure, and param resolution all check whether the store supports the needed methods. That keeps the controller opinionated enough for the framework, but still portable in custom runtimes and tests.   

---

# **5. Relationship to the RawNode Reactive Stack**

### **5.1 Router relationship**

`Controller` provides route-mapping sugar, but it does not define routing rules itself. Its `controller()`, `resource()`, and `resources()` methods simply look for an appropriate Router instance from the argument, `this.router`, `this.Router`, or `globalThis.Router`, and then delegate. The same pattern appears inside `ctx.route()` and `ctx.redirectRoute()`, which depend on an injected or global Router that implements `route()` or `url()`.  

### **5.2 Store relationship**

If you do nothing, controllers receive the framework’s shared `store`. If that store supports `getAsSignals()`, the controller also creates `$store`, a signals-oriented view over the store. In the provided Store implementation, that proxy exposes real store methods first and otherwise returns reactive selections for state keys. This is what makes controller actions able to reach plain store methods and signal-like state access through the same injected object model.  

The shared Store also defines the flash and param features the controller expects: `setErrors()`, `setOldInput()`, `clearFlash()`, `addNotification()`, and `resolveParam()`. That is why controller helpers such as `flashErrors()`, `flashOld()`, `clearFlash()`, `toast()`, and `ctx.resolveParam()` work out of the box with this store version.   

> Note
> In the shared Store source you provided, `addNotification()` currently accepts only `message`. `Controller.toast()` is backward-compatible and attempts the richer `(message, type, ttlMs)` call only when the store function advertises a longer signature. With this specific Store version, `type` and `ttlMs` are effectively ignored.  

### **5.3 Response layer relationship**

The controller assumes a response contract rather than a specific renderer implementation. `render()`, `redirect()`, and `json()` are thin pass-through helpers that validate the existence of `res.render`, `res.redirect`, and `res.json`. During action execution, the wrapper temporarily patches `res.render()` so that anything registered via `share()` is merged into every render call automatically.  

### **5.4 Platform primitive relationship**

The base class uses `performance.now()` when available, falls back to `Date.now()`, creates an `AbortController` only when the platform provides one, and exposes a `ctx.fetch()` convenience that throws if global `fetch()` does not exist. The controller code itself stays conservative about platform assumptions; browser or server specifics are pushed to the edges through capability checks and dependency injection.   

---

# **6. When to Use It vs Not Use It**

| Use `Controller` when…                                                  | Reach for something simpler when…                             |
| ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| You want class-based route handlers with automatic binding              | A single standalone function already does the job             |
| You want controller-wide middleware and before/after hooks              | You do not need shared policy across actions                  |
| You need navigation-scoped cleanup or request cancellation              | Your handler performs no async work and no cleanup            |
| You want shared render data via `share()`                               | You always call a renderer manually with fully explicit data  |
| You want one controller to support both `ctx` and `req/res/next` styles | Your app enforces exactly one handler style everywhere        |
| You want store-backed flash/toast/param helpers                         | You do not use the shared Store or do not want store coupling |

### **Good fits**

* Resource-style page controllers
* Authenticated dashboard controllers
* Search/detail pages that start cancellable fetches
* Isomorphic view controllers that repeatedly call `res.render()`
* Teams migrating from Express-style handlers to a higher-level context API

### **Poor fits / anti-patterns**

* Utility classes full of public helper methods
* Tiny one-off routes where class setup adds more ceremony than value
* Environments with no compatible Router or response contract
* Codebases that forbid convention-based auto-discovery of public methods  

> Warning
> The most common anti-pattern with this module is accidentally treating a helper like an action. If a method is not meant to be called by the Router, make it reserved through architecture or prefix it with `_`. 

---

# **7. Who Should Use It**

`Controller.js` is a strong fit for developers who want:

* **MVC-style structure** without a heavy container or decorator system
* **Laravel-like ergonomics** such as controller middleware aliases, resource mapping sugar, and shared render data
* **Express-like compatibility** for teams already comfortable with `req`, `res`, and `next`
* **Navigation-safe async work** through cleanup registration and abort signals
* **Store-aware UI helpers** for flash errors, old input, toast notifications, and param resolution
* **Incremental adoption** inside existing RawNode Reactive applications rather than a forced all-or-nothing rewrite  

---

# **8. High-Level Mental Model**

Think of the controller as a **class whose public methods are automatically turned into disposable route actions**.

```text
new MyController(deps)
        |
        +--> copy injected deps onto instance
        +--> attach default store / $store / dev flags
        +--> reserve non-action lifecycle names
        +--> auto-wrap public methods as actions
        +--> run boot()

Router calls controller.someAction(req, res, next)
        |
        +--> create request scope
        |      - startedAt
        |      - cleanups[]
        |      - AbortController?
        |      - active ctx
        |
        +--> build ctx(...)
        +--> patch res.render() to merge shared data
        +--> run beforeEach hooks
        +--> run controller middleware
        +--> run raw action
        |      - action(req, res, next) OR action(ctx)
        |
        +--> run afterEach hooks
        +--> return cleanup function to Router
        +--> onError(err, ctx) if anything fails
        +--> onFinally({ ...ctx, elapsedMs }) at the end
```

That lifecycle explains almost every major feature in the module:

* `share()` works because `res.render()` is patched during the wrapped action.
* `onCleanup()` works because the wrapper owns a `cleanups` array for the active action.
* `this.signal` and `ctx.fetch()` work because the wrapper creates an `AbortController` per navigation when the platform supports it.
* Mixed handler styles work because the wrapper decides whether to call the raw method with `(req, res, next)` or a generated `ctx`.    

---

# **9. Quick Preview**

### **9.1 Small controller preview**

```js
import Controller from "./Controller.js";

class HelloController extends Controller {
  boot() {
    this.share({ appName: "RawNode Reactive" });
  }

  index(ctx) {
    return ctx.render("hello.index", {
      title: "Hello from Controller.js",
    });
  }

  about(ctx) {
    return ctx.json({
      ok: true,
      route: "about",
      query: ctx.query,
    });
  }
}

const controller = new HelloController({
  store: {
    getAsSignals() {
      return this;
    },
    setErrors() {},
    setOldInput() {},
    clearFlash() {},
    addNotification(message) {
      console.log("toast:", message);
    },
  },
});

const req = { params: {}, query: { lang: "en" }, locals: {} };
const res = {
  render(viewName, data) {
    console.log("render:", viewName, data);
  },
  redirect(to) {
    console.log("redirect:", to);
  },
  json(data) {
    console.log("json:", data);
  },
};

// Because `index(ctx)` has a single parameter, the wrapper calls it in ctx-style.
await controller.index(req, res);
await controller.about(req, res);
```

### **Expected behavior**

* `boot()` runs during construction.
* `share()` contributes `appName` to the render payload.
* `index()` receives `ctx`, not raw `req` and `res`.
* `about()` can use the same context object to return JSON.

### **9.2 Throwing a controller error**

```js
import Controller from "./Controller.js";

class AdminController extends Controller {
  dashboard(ctx) {
    const user = ctx.locals.user;

    if (!user || user.isAdmin !== true) {
      ctx.abort(403, "Forbidden", { reason: "admin-only" });
    }

    return ctx.json({ ok: true });
  }
}
```

This throws a `ControllerError` with `status`, `message`, and `payload`, which then flows through `onError()`.  

---

# **10. Summary**

`Controller.js` establishes the personality of RawNode Reactive’s controller layer:

* **Class-first**
* **Convention-driven**
* **Router-friendly**
* **Cleanup-aware**
* **Abort-aware**
* **Store-aware**
* **Flexible about action style**
* **Helpful in development, predictable in failure paths**

The most important idea to carry into the next chapter is this:

### **A RawNode Reactive controller action is not just a method.**

### **It is a wrapped navigation lifecycle with context, middleware, cleanup, and error policy.**

That single design choice explains why the module can stay small while still feeling production-ready.   

---

Reply: “Begin Chapter 2” to continue.
