# **RawNode Reactive — Controller.js Documentation**

## **CHAPTER 4 — API Reference I: Exports, Constructor, Middleware & Action Wrapping**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is the first formal API reference for `Controller.js`.

Its focus is the controller’s outer shell: the exported symbols, constructor behavior, route-mapping sugar, middleware/hook registration, and the `action()` wrapping API that turns plain class methods into Router-ready handlers. The lower-level request helpers such as `ctx()`, rendering helpers, flash helpers, cleanup registration, and error rendering are covered in the next chapter.  

---

# **2. API Surface in This Chapter**

| Export / API                              | Type        | Purpose                                                                                  | Stable?     |
| ----------------------------------------- | ----------- | ---------------------------------------------------------------------------------------- | ----------- |
| `ControllerError`                         | class       | Structured controller error with `status`, `message`, and `payload`                      | ✅ Confirmed |
| `default` (`Controller`)                  | class       | Base controller runtime                                                                  | ✅ Confirmed |
| `new Controller(deps?)`                   | constructor | Initializes dependencies, defaults, registries, reserved names, and auto-wrapped actions | ✅ Confirmed |
| `controller(Router, prefixOrOpts, opts?)` | method      | Delegates to `Router.controller(...)`                                                    | ✅ Confirmed |
| `resource(Router, uri, opts?)`            | method      | Delegates to `Router.resource(...)`                                                      | ✅ Confirmed |
| `resources(Router, defs, sharedOpts?)`    | method      | Delegates to `Router.resources(...)`                                                     | ✅ Confirmed |
| `use(fn, opts?)`                          | method      | Registers controller middleware                                                          | ✅ Confirmed |
| `middleware(fn, opts?)`                   | method      | Alias for `use()`                                                                        | ✅ Confirmed |
| `beforeEach(fn, opts?)`                   | method      | Registers pre-action hooks                                                               | ✅ Confirmed |
| `afterEach(fn, opts?)`                    | method      | Registers post-action hooks                                                              | ✅ Confirmed |
| `action(actionName)`                      | method      | Returns a cached wrapped handler for a named action                                      | ✅ Confirmed |

> Note
> This chapter intentionally stops before the full `ctx()` API surface. `action()` is documented here because it is the public entry point to the controller wrapper runtime, but the full route context object is documented in Chapter 5.  

---

# **3. Export: `ControllerError`**

## **3.1 What it is**

`ControllerError` is a small `Error` subclass designed for controller flow. It gives you a throwable error object that carries a numeric-ish HTTP-style status code and an optional payload. The intended usage is exactly what the source comment shows: `throw this.abort(404, "Not Found")` or `throw this.abort(403, "Forbidden", { ... })`. 

## **3.2 Signature**

```js
new ControllerError(status = 500, message = "ControllerError", payload = null)
```

## **3.3 Constructor behavior**

| Parameter | Type                         |             Default | Meaning                         | Notes                                |
| --------- | ---------------------------- | ------------------: | ------------------------------- | ------------------------------------ |
| `status`  | any finite number-like value |               `500` | Status code stored on the error | Non-finite values fall back to `500` |
| `message` | string                       | `"ControllerError"` | Standard `Error.message`        | Passed to `super(message)`           |
| `payload` | any                          |              `null` | Optional structured metadata    | Stored unchanged                     |

### **Confirmed instance fields**

| Field     | Value                                   |
| --------- | --------------------------------------- |
| `name`    | `"ControllerError"`                     |
| `message` | whatever was passed to `super(...)`     |
| `status`  | finite numeric status or `500` fallback |
| `payload` | the provided payload                    |

The constructor does not add custom methods. It is a plain data-carrying error object. 

## **3.4 Return value**

A `ControllerError` instance.

## **3.5 Side effects**

None beyond standard `Error` construction.

## **3.6 Throws?**

The constructor itself does not intentionally throw.

## **3.7 Runtime environment**

General JavaScript environment. No browser-only APIs are used here.

## **3.8 Example: direct throw**

```js
import Controller, { ControllerError } from "./Controller.js";

class DocsController extends Controller {
  show(ctx) {
    throw new ControllerError(404, "Document not found", {
      slug: ctx.params.slug,
    });
  }
}
```

## **3.9 Example: preferred controller usage**

```js
import Controller from "./Controller.js";

class AdminController extends Controller {
  dashboard(ctx) {
    const user = ctx.locals.user;

    if (!user || user.isAdmin !== true) {
      throw this.abort(403, "Forbidden", {
        reason: "admin-only",
      });
    }

    return ctx.json({ ok: true });
  }
}
```

> Tip
> `this.abort(...)` and `ctx.abort(...)` are convenience builders around the same error type. The class itself is the canonical payload carrier.  

---

# **4. Default Export: `Controller`**

## **4.1 What the constructor actually does**

The constructor is active, not ceremonial.

When you instantiate a controller, it shallow-copies any dependency object onto the instance, fills in framework defaults such as `store`, `$store`, and `devErrors`, initializes internal registries, reserves specific method names so they are not treated as route actions, auto-wraps eligible public subclass methods, and finally calls `boot()` when the subclass provides it. 

## **4.2 Signature**

```js
new Controller(deps = {})
```

## **4.3 Parameters**

| Parameter | Type   | Default | Meaning                          | Notes                            |
| --------- | ------ | ------: | -------------------------------- | -------------------------------- |
| `deps`    | object |    `{}` | Shallow dependency injection bag | Only copied when it is an object |

## **4.4 Dependency injection contract**

Any object properties in `deps` are copied directly onto the controller instance via `Object.assign(this, deps)`. That means dependency injection is shallow and permissive, not schema-driven. Some keys have special meaning because the constructor or later controller APIs read them explicitly. 

### **Recognized constructor injection keys**

| Key            | Type                         | Default behavior                                                                        | Meaning                                      |
| -------------- | ---------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------- |
| `store`        | object                       | Falls back to imported shared `defaultStore` when missing                               | Main store used by controller helpers        |
| `$store`       | any                          | When missing, becomes `store.getAsSignals()` if that function exists, otherwise `store` | Signal-oriented store view                   |
| `devErrors`    | boolean                      | When not a boolean, derived from global dev flags                                       | Controls dev error panel behavior            |
| `devErrorView` | `string \| function \| null` | Defaults to `null`                                                                      | Optional custom dev error renderer           |
| `router`       | object                       | No default                                                                              | Used by route sugar and `ctx.route()` lookup |
| `Router`       | object                       | No default                                                                              | Alternative Router injection key             |
| any other key  | any                          | No transformation                                                                       | Copied onto the instance unchanged           |

## **4.5 Constructor defaults**

### **`store`**

If `this.store` is absent after dependency injection, the controller assigns the imported shared store from `../../reactive/core/Store.js`. 

### **`$store`**

If `this.$store` is absent, the constructor checks whether `this.store.getAsSignals` is a function. If it is, `$store` becomes `this.store.getAsSignals()`. Otherwise `$store` simply reuses `this.store`. In the provided `Store.js`, `getAsSignals()` returns a `Proxy` that exposes real store methods/properties first and falls back to reactive `cache.select(prop)` reads for state keys.  

### **`devErrors`**

If `devErrors` is not already a boolean, the constructor derives it from global development flags. The helper checks `globalThis.__RN_DEV__ === true` or `globalThis.__DEV__ === true`, using a guarded global lookup and falling back to `false` when neither flag is present. 

### **`devErrorView`**

If `devErrorView` is falsy, it becomes `null`. The allowed override shapes are hinted directly in the source:

* string → a view name
* function → custom renderer
* `null` → default `onError()` behavior 

## **4.6 Internal state initialized by the constructor**

| Internal field         | Initial value                                               | Purpose                                   |
| ---------------------- | ----------------------------------------------------------- | ----------------------------------------- |
| `this._shared`         | `{}`                                                        | Shared view data merged into every render |
| `this._middleware`     | `[]`                                                        | Registered controller middleware          |
| `this._before`         | `[]`                                                        | Registered `beforeEach` hooks             |
| `this._after`          | `[]`                                                        | Registered `afterEach` hooks              |
| `this._rawActions`     | `new Map()`                                                 | Bound original action methods             |
| `this._wrappedActions` | `new Map()`                                                 | Cached wrapped handlers                   |
| `this._active`         | `null`                                                      | Current per-action execution scope        |
| `this._reserved`       | `new Set(Object.getOwnPropertyNames(Controller.prototype))` | Names that must not become route actions  |

The reserved set is then extended with four additional lifecycle-style names: `boot`, `onFinally`, `extendCtx`, and `routes`. After that, `_autoWrapActions()` is run and `boot()` is called if present. 

## **4.7 Important constructor consequence**

Because `_reserved` starts with **all method names on `Controller.prototype`**, any subclass method that reuses one of those names is automatically excluded from action wrapping. This is broader than “don’t wrap base methods”; it means names like `use`, `render`, `ctx`, `json`, `action`, and `onError` are all reserved even when overridden by a subclass. 

## **4.8 Example: dependency injection and `boot()`**

```js
import Controller from "./Controller.js";

class DocsController extends Controller {
  boot() {
    this.share({
      area: "docs",
      version: "1.0",
    });
  }

  index(ctx) {
    return ctx.json({
      area: this._shared.area,
      hasStore: !!ctx.store,
      hasSignalView: !!ctx.$store,
    });
  }
}

const store = {
  getAsSignals() {
    return { fromSignals: true };
  },
};

const controller = new DocsController({
  store,
  api: { baseUrl: "/api" },
  devErrors: true,
});

controller.index(
  { params: {}, query: {}, locals: {} },
  { json: console.log }
);
```

## **4.9 Example: relying on defaults**

```js
import Controller from "./Controller.js";

class PingController extends Controller {
  index(ctx) {
    return ctx.json({
      hasDefaultStore: !!this.store,
      hasDefaultSignalView: !!this.$store,
    });
  }
}

const controller = new PingController();

controller.index(
  { params: {}, query: {}, locals: {} },
  { json: console.log }
);
```

> Warning
> The constructor’s dependency injection is shallow. Passing nested objects does not clone them. The controller stores your references exactly as provided. 

---

# **5. Route Mapping Sugar**

`Controller` exposes three Router delegation helpers. They are convenience methods only; they do not implement routing logic themselves. Each method resolves a Router from the explicit argument first, then from `this.router`, then `this.Router`, then `globalThis.Router`. If the required Router method is unavailable, the controller throws. 

---

## **5.1 `controller(Router, prefixOrOpts, opts?)`**

### **Signature**

```js
controller(Router, prefixOrOpts, opts)
```

### **Behavior**

* If `prefixOrOpts` is a string, it calls:

```js
R.controller(prefixOrOpts, this, opts || {})
```

* Otherwise it calls:

```js
R.controller(this, prefixOrOpts || {})
```

### **Throws**

```txt
[Controller.controller] Router.controller(...) is not available
```

when no compatible Router can be resolved. 

### **Example**

```js
import Controller from "./Controller.js";

class DocsController extends Controller {
  index(ctx) {
    return ctx.render("docs.index");
  }
}

const Router = {
  controller(prefix, controller, opts) {
    console.log("Router.controller", prefix, controller.constructor.name, opts);
  },
};

const docs = new DocsController();

docs.controller(Router, "/docs", { name: "docs", param: "slug" });
```

---

## **5.2 `resource(Router, uri, opts = {})`**

### **Signature**

```js
resource(Router, uri, opts = {})
```

### **Behavior**

Delegates to:

```js
R.resource(uri, this, opts)
```

### **Throws**

```txt
[Controller.resource] Router.resource(...) is not available
```

when no compatible Router can be resolved. 

### **Example**

```js
import Controller from "./Controller.js";

class PostsController extends Controller {
  index(ctx) { return ctx.render("posts.index"); }
  show(ctx)  { return ctx.render("posts.show", { post: ctx.params.post }); }
}

const Router = {
  resource(uri, controller, opts) {
    console.log("Router.resource", uri, controller.constructor.name, opts);
  },
};

const posts = new PostsController();

posts.resource(Router, "/posts", { name: "posts", param: "post" });
```

---

## **5.3 `resources(Router, defs, sharedOpts = {})`**

### **Signature**

```js
resources(Router, defs, sharedOpts = {})
```

### **Behavior**

Delegates to:

```js
R.resources(defs, sharedOpts)
```

### **Important difference**

Unlike `controller()` and `resource()`, this method does **not** inject `this` into the call. It simply forwards `defs` and `sharedOpts` to the Router. That detail is easy to miss and matters for how you structure `defs`. The exact shape of `defs` is **Router-defined**, not defined by `Controller.js`. 

### **Throws**

```txt
[Controller.resources] Router.resources(...) is not available
```

when no compatible Router can be resolved. 

### **Example**

```js
import Controller from "./Controller.js";

class ExampleController extends Controller {}

const Router = {
  resources(defs, sharedOpts) {
    console.log("Router.resources", defs, sharedOpts);
  },
};

const controller = new ExampleController();

controller.resources(Router, [{ uri: "/posts" }], { namePrefix: "admin" });
```

> Note
> `Controller.js` confirms only the delegation behavior. It does not document what `Router.resources()` expects inside `defs`. 

---

# **6. Middleware & Hook Registration**

The controller exposes four registration methods for cross-cutting behavior:

* `use(fn, opts?)`
* `middleware(fn, opts?)`
* `beforeEach(fn, opts?)`
* `afterEach(fn, opts?)`

All of them store entries in the same shape:

```js
{ fn, only: opts.only, except: opts.except }
```

All of them preserve registration order, and all of them return `this` for chaining. 

---

## **6.1 Shared options object**

| Option   | Type                        | Default | Meaning                    | Notes                                        |
| -------- | --------------------------- | ------: | -------------------------- | -------------------------------------------- |
| `only`   | `string \| string[] \| any` |    none | Allow-list of action names | Non-arrays are wrapped into a one-item array |
| `except` | `string \| string[] \| any` |    none | Deny-list of action names  | Non-arrays are wrapped into a one-item array |

### **Matching rules**

Internally, `only` and `except` are normalized through `_toArray(...)`, then filtered to remove falsey entries.

The matching algorithm is:

* if `only` has entries and the current action is **not** included → skip
* if `except` has entries and the current action **is** included → skip
* otherwise → run the hook/middleware

So the API accepts both scalars and arrays, and it safely ignores `null`, `undefined`, `false`, `""`, and other falsey list entries. 

---

## **6.2 `use(fn, opts = {})`**

### **Signature**

```js
use(fn, opts = {})
```

### **Purpose**

Registers controller middleware that runs **after** `beforeEach` hooks and **before** the action.  

### **Parameters**

| Parameter | Type     | Required? | Meaning                             |
| --------- | -------- | --------- | ----------------------------------- |
| `fn`      | function | yes       | Middleware function                 |
| `opts`    | object   | no        | Matching options (`only`, `except`) |

### **Supported middleware signatures**

```js
(ctx) => ...
(req, res, next) => ...
```

### **Return semantics**

At runtime, middleware can produce the following results:

| Result            | Meaning                                      |
| ----------------- | -------------------------------------------- |
| `undefined`       | continue                                     |
| `false`           | cancel                                       |
| `"/path"`         | redirect                                     |
| `Error` instance  | error short-circuit                          |
| `() => cleanup()` | register cleanup                             |
| `Promise<...>`    | awaited and interpreted using the same rules |

The code comment mentions `false|string|void|cleanupFn`, and the runtime additionally treats a returned `Error` instance as an error short-circuit. That extra behavior is confirmed by `_runList()`.  

### **Throws**

Immediately throws:

```txt
[Controller.use] fn must be a function
```

when `fn` is not callable. 

### **Return value**

The controller instance (`this`).

### **Example: auth middleware**

```js
import Controller from "./Controller.js";

class AdminController extends Controller {
  boot() {
    this.use((ctx) => {
      if (!ctx.locals.user) return "/login";
    });
  }

  dashboard(ctx) {
    return ctx.render("admin.dashboard");
  }
}
```

### **Example: Express-ish middleware**

```js
import Controller from "./Controller.js";

class ReportsController extends Controller {
  boot() {
    this.use((req, res, next) => {
      if (!req.locals || !req.locals.user) {
        return next("/login");
      }

      next();
    });
  }

  index(ctx) {
    return ctx.json({ ok: true });
  }
}
```

---

## **6.3 `middleware(fn, opts = {})`**

### **Signature**

```js
middleware(fn, opts = {})
```

### **Purpose**

A pure alias for `use()`. It exists for readability and Laravel-style controller ergonomics. It performs no additional wrapping or behavior changes. 

### **Return value**

The controller instance (`this`).

### **Example**

```js
class AccountController extends Controller {
  boot() {
    this.middleware((ctx) => {
      if (!ctx.locals.user) return "/login";
    });
  }
}
```

---

## **6.4 `beforeEach(fn, opts = {})`**

### **Signature**

```js
beforeEach(fn, opts = {})
```

### **Purpose**

Registers hooks that run **before** controller middleware and **before** the action. These are the earliest controller-level hooks in the wrapped execution flow. 

### **Throws**

Immediately throws:

```txt
[Controller.beforeEach] fn must be a function
```

when `fn` is not callable. 

### **Return value**

The controller instance (`this`).

### **Example**

```js
import Controller from "./Controller.js";

class DocsController extends Controller {
  boot() {
    this.beforeEach((ctx) => {
      console.log("before:", ctx.action);
    }, { except: "health" });
  }

  index(ctx) {
    return ctx.json({ action: ctx.action });
  }

  health(ctx) {
    return ctx.json({ ok: true });
  }
}
```

---

## **6.5 `afterEach(fn, opts = {})`**

### **Signature**

```js
afterEach(fn, opts = {})
```

### **Purpose**

Registers hooks that run **after** the action, but only if execution reaches that phase. If `beforeEach`, middleware, or the action itself short-circuits earlier, `afterEach` is not reached. 

### **Throws**

Immediately throws:

```txt
[Controller.afterEach] fn must be a function
```

when `fn` is not callable. 

### **Return value**

The controller instance (`this`).

### **Example**

```js
import Controller from "./Controller.js";

class MetricsController extends Controller {
  boot() {
    this.afterEach((ctx) => {
      console.log("completed:", ctx.action);
    });
  }

  index(ctx) {
    return ctx.json({ ok: true });
  }
}
```

---

## **6.6 Registration order is execution order**

Hooks and middleware are stored in arrays and iterated in insertion order. There is no priority system in this module. The first hook you register is the first matching hook that runs. The same rule applies independently to `_before`, `_middleware`, and `_after`.  

---

## **6.7 One practical pattern**

```js
import Controller from "./Controller.js";

class BillingController extends Controller {
  boot() {
    this.beforeEach((ctx) => {
      console.log("starting:", ctx.action);
    });

    this.use((ctx) => {
      if (!ctx.locals.user) return "/login";
    });

    this.use((ctx) => {
      if (ctx.locals.user && ctx.locals.user.suspended) {
        throw this.abort(403, "Suspended account");
      }
    }, { only: ["invoices", "paymentMethods"] });

    this.afterEach((ctx) => {
      console.log("finished:", ctx.action);
    });
  }

  invoices(ctx) {
    return ctx.render("billing.invoices");
  }

  paymentMethods(ctx) {
    return ctx.render("billing.payment-methods");
  }

  publicPricing(ctx) {
    return ctx.render("billing.pricing");
  }
}
```

This gives you:

* a universal pre-start hook
* a universal auth gate
* a targeted account-state gate
* a universal post-action hook

without repeating the logic in every action method.  

> Warning
> Returning an `Error` object from middleware/hook code is treated as an error short-circuit. Returning an `Error` object from an **action** is **not** treated the same way; actions must throw to fail. That difference is real and code-defined.  

---

# **7. `action(actionName)` — Explicit Wrapped Handler Access**

## **7.1 What it is**

`action(actionName)` is the public API for obtaining the wrapped route handler for a named action. Most of the time you do not need it because the constructor already auto-wraps eligible public actions directly onto the instance. But it is useful when you want explicit, cached access to the wrapper by name. 

## **7.2 Signature**

```js
action(actionName)
```

## **7.3 Parameters**

| Parameter    | Type        | Required? | Meaning                                    |
| ------------ | ----------- | --------- | ------------------------------------------ |
| `actionName` | string-like | yes       | The action method name to wrap or retrieve |

The name is coerced to a trimmed string. Empty names throw immediately. 

## **7.4 Return value**

A cached async route handler function shaped like:

```js
async function wrappedHandler(req, res, next) { ... }
```

That wrapped handler resolves to either:

* a cleanup disposer function, or
* `undefined`

depending on what cleanup work was registered during execution.  

## **7.5 Throws**

### **When `action()` is called**

```txt
[Controller.action] actionName required
```

if the name is empty after trimming. 

### **When the wrapped handler later runs**

The wrapped handler may throw or rethrow:

* `ControllerError(500, "[Controller] Missing action 'x' on ClassName")` if the raw action is missing from `_rawActions`
* any unhandled error from hooks, middleware, or the action
* any error rethrown after `onError()` declines to handle it  

## **7.6 Side effects of the wrapper**

When the wrapped handler executes, it does all of the following:

1. creates a new execution scope with `startedAt`, `cleanups`, and an optional `AbortController`
2. creates `safeNext`
3. sets `this._active`
4. builds `ctx`
5. temporarily patches `res.render()` so shared data merges automatically
6. registers abort cleanup when supported
7. runs `beforeEach`
8. runs controller middleware
9. runs the raw action
10. interprets action short-circuit returns (`false` and `string`)
11. runs `afterEach`
12. merges any action-returned cleanup
13. returns a final cleanup disposer
14. restores `res.render`
15. restores the previous `_active`
16. calls `onFinally(...)` when present   

## **7.7 Action call style heuristic**

The wrapper decides how to invoke the raw action using declared parameter count:

* `raw.length >= 2` → call as `raw(req, res, safeNext)`
* otherwise → call as `raw(ctx)`

That is the entire rule. There is no runtime argument inspection beyond this arity heuristic. 

## **7.8 Action return semantics**

| Action return value | Meaning                     |
| ------------------- | --------------------------- |
| `false`             | cancel                      |
| string              | redirect                    |
| function            | cleanup callback            |
| anything else       | ignored as a control signal |

### **Important edge case**

A returned `Error` instance from an action is **not** converted into an error short-circuit. Only thrown errors are treated as failures in actions. This differs from hook/middleware behavior.  

## **7.9 Example: explicit wrapper retrieval**

```js
import Controller from "./Controller.js";

class PostsController extends Controller {
  show(ctx) {
    return ctx.json({
      slug: ctx.params.slug,
    });
  }
}

const posts = new PostsController();

const wrappedShow = posts.action("show");

wrappedShow(
  { params: { slug: "hello-world" }, query: {}, locals: {} },
  { json: console.log }
);
```

## **7.10 Example: manual route binding**

```js
import Controller from "./Controller.js";

class HealthController extends Controller {
  status(ctx) {
    return ctx.json({ ok: true });
  }
}

const Router = {
  get(path, handler) {
    console.log("registered", path, typeof handler === "function");
  },
};

const controller = new HealthController();

// Explicit
Router.get("/health", controller.action("status"));

// Equivalent in most cases because status was auto-wrapped at construction time
Router.get("/healthz", controller.status);
```

> Note
> `action("name")` is cached. Repeated calls for the same name return the same wrapped handler from `_wrappedActions` instead of rebuilding it. 

---

# **8. How Auto-Wrapping Really Works**

Although `_autoWrapActions()` is internal, it is one of the most important behaviors to understand because it determines what becomes routable. The algorithm is small and deterministic:

1. inspect the subclass prototype
2. skip `constructor`
3. skip names starting with `_`
4. skip any name in `_reserved`
5. require the property descriptor to be a function-valued method
6. bind the raw method to the controller instance
7. store that bound raw method in `_rawActions`
8. generate a wrapped handler with `this.action(name)`
9. overwrite the instance property with that wrapped handler via `Object.defineProperty(...)` 

## **8.1 What becomes an action**

```js
class ExampleController extends Controller {
  index(ctx) {}      // yes
  show(ctx) {}       // yes
  _helper() {}       // no
  boot() {}          // no
  onFinally() {}     // no
  routes() {}        // no
}
```

## **8.2 Why direct method passing works**

Because the instance property itself is overwritten with the wrapped handler, code like this is safe:

```js
Router.get("/", controller.index);
```

You are not passing the original class method anymore. You are passing the already-bound, already-wrapped route handler. 

## **8.3 One subtle reservation rule**

The reserved set begins with `Object.getOwnPropertyNames(Controller.prototype)`, then adds `boot`, `onFinally`, `extendCtx`, and `routes`. That means the reservation system is broader than a simple underscore convention. Reusing a base method name in a subclass does not make it routable. 

---

# **9. Practical Edge Cases & Gotchas**

## **9.1 Public helper methods become actions**

```js
class BadController extends Controller {
  formatDate() {} // routable unless reserved
}
```

If it is public, function-valued, not reserved, and not underscore-prefixed, it will be auto-wrapped. Use `_formatDate()` for helpers. 

## **9.2 `resources()` does not inject `this`**

This surprises people because `controller()` and `resource()` do inject the controller instance. `resources()` does not. It simply forwards `defs` and `sharedOpts`. 

## **9.3 Hook error returns and action error returns are different**

* hooks/middleware: returning `Error` becomes an error short-circuit
* actions: returning `Error` is just a normal return value

If an action should fail, throw. Do not return an error object.  

## **9.4 Express-ish middleware is more `next()`-aware than Express-ish actions**

Hooks and middleware are Promise-wrapped so they can complete by return value, promise resolution, or `next(v)`. Actions are simply awaited as function calls. An Express-style action should still return or await its own async work explicitly.  

## **9.5 `boot()` runs after auto-wrapping**

This is usually what you want, but it means any boot-time logic sees the controller after its action methods have already been replaced with wrapped handlers. 

## **9.6 The constructor uses shallow dependency copying**

Passing mutable services or configuration objects means the controller holds those exact references. No defensive copy is made. 

---

# **10. Summary**

This chapter establishes the public control plane of `Controller.js`:

* `ControllerError` is the module’s structured throwable error
* the `Controller` constructor performs real runtime setup, not just field assignment
* route-mapping sugar delegates cleanly to Router APIs
* middleware and hooks all share the same matching model and ordered execution
* `action(actionName)` is the public entry point to the wrapper runtime
* auto-wrapping is convention-based, deterministic, and powerful enough to make plain class methods route-ready without manual binding   

Chapter 5 will continue the API reference with the rest of the public controller surface: `share()`, `render()`, `redirect()`, `json()`, flash/toast helpers, `onCleanup()`, `signal`, `abort()`, `ctx()`, and default `onError()` behavior.

---

Reply: “Begin Chapter 5” to continue.
