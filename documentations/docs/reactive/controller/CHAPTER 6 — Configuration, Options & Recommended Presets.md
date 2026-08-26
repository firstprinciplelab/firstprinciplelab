# **RawNode Reactive — Controller.js Documentation**

## **CHAPTER 6 — Configuration, Options & Recommended Presets**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

`Controller.js` does **not** use one giant options object.

Instead, it is configured through a small set of focused surfaces:

* constructor dependency injection
* global development flags
* subclass lifecycle hooks
* middleware / hook matching options
* Router delegation inputs
* manual `ctx()` overrides

That design keeps the class small, but it also means the configuration model is easy to misunderstand if you expect a single `opts` bag.

This chapter documents every real configuration surface the module exposes, how defaults are computed, what is forwarded unchanged to external modules, and which setups are recommended for development, production, APIs, and tests.

---

# **2. How Configuration Works in `Controller.js`**

## **2.1 Configuration surface overview**

| Surface                     | Configured via                                                      | Evaluated when                              | Default behavior                                                        | Recomputed automatically?          |
| --------------------------- | ------------------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------- |
| Dependency injection        | `new Controller(deps)`                                              | construction time                           | missing pieces are filled in by the constructor                         | no                                 |
| Development mode            | `devErrors` or global flags                                         | construction time                           | derived from `__RN_DEV__` / `__DEV__` when `devErrors` is not a boolean | no                                 |
| Dev error rendering         | `devErrorView`                                                      | when `onError()` runs                       | `null`                                                                  | yes, because it is read at runtime |
| Shared render data          | `share(...)`                                                        | each wrapped `res.render()` call            | empty shared map                                                        | yes                                |
| Middleware / hook targeting | `{ only, except }`                                                  | each hook/middleware run                    | applies to all actions when omitted                                     | yes                                |
| Router delegation           | explicit Router arg, `this.router`, `this.Router`, or global Router | each route-sugar call or `ctx.route()` call | no Router by default                                                    | yes                                |
| Route context overrides     | `ctx(req, res, next, extra)`                                        | each `ctx()` build                          | uses active scope or safe fallbacks                                     | yes                                |
| Lifecycle customization     | subclass methods like `boot()`, `extendCtx()`, `onFinally()`        | at their call sites                         | optional                                                                | yes                                |

## **2.2 The important architectural idea**

`Controller.js` is configured through a mix of:

* **constructor-time defaults**
* **runtime instance properties**
* **subclass override hooks**
* **forwarded external options**

So the right question is not “what are all the constructor options?” but rather:

### **Which part of controller behavior do you want to customize?**

That determines whether you should use:

* `deps`
* `boot()`
* `share()`
* `use()` / `beforeEach()` / `afterEach()`
* `ctx(..., extra)`
* `onError()`
* `extendCtx()`
* `onFinally()`

> Note
> This module is intentionally permissive. It does very little schema validation and assumes you know what kind of runtime you are plugging it into.

---

# **3. Constructor Configuration (`deps`)**

## **3.1 Signature**

```js
new Controller(deps = {})
```

The constructor shallow-copies any object-like `deps` onto the controller instance with `Object.assign(this, deps)`, then computes missing defaults such as `store`, `$store`, and `devErrors`.

That means constructor configuration is:

* **shallow**
* **permissive**
* **instance-based**
* **not validated by schema**

---

## **3.2 Recognized dependency keys**

These keys are not the only keys you may pass, but they are the ones `Controller.js` itself actively reads.

| Key            | Type                         |                                        Default | Meaning                                   | Notes                                             |
| -------------- | ---------------------------- | ---------------------------------------------: | ----------------------------------------- | ------------------------------------------------- |
| `store`        | truthy object                |                 imported shared `defaultStore` | Main store used by helper methods         | Any falsy value triggers the default store        |
| `$store`       | any                          | derived from `store.getAsSignals()` or `store` | Signal-style store view                   | Only computed if missing                          |
| `devErrors`    | boolean                      |                      derived from global flags | Enables dev error rendering branch        | Must be a real boolean to override auto-detection |
| `devErrorView` | `string \| function \| null` |                                         `null` | Custom dev error renderer                 | Falsy values become `null`                        |
| `router`       | object                       |                                           none | Preferred instance Router injection key   | Used by route sugar and `ctx.route()`             |
| `Router`       | object                       |                                           none | Alternative instance Router injection key | Same purpose as `router`                          |
| `boot`         | function                     |                                           none | Optional boot-time setup hook             | Can be injected as an instance property           |
| `extendCtx`    | function                     |                                           none | Optional context-extension hook           | Safe extension point                              |
| `onFinally`    | function                     |                                           none | Optional finalization hook                | Receives `{ ...ctx, elapsedMs }`                  |
| any other key  | any                          |                                           none | Arbitrary dependency or instance field    | Copied unchanged onto the controller              |

> Tip
> Because `deps` is copied directly onto the instance, you can inject plain services like `api`, `logger`, `auth`, or `router` without any container framework.

---

## **3.3 Defaults and how they are computed**

### **`store`**

If `this.store` is falsy after dependency injection, the controller assigns the imported shared store.

That means these values **do not** suppress the default store:

```js
null
undefined
false
0
""
```

If you want to avoid the default store, pass a **truthy** custom object.

---

### **`$store`**

If `this.$store` is falsy after dependency injection, the controller computes it like this:

```js
this.store && typeof this.store.getAsSignals === "function"
  ? this.store.getAsSignals()
  : this.store
```

So there are three real modes:

| Input                                     | Result                                   |
| ----------------------------------------- | ---------------------------------------- |
| custom `$store` provided                  | controller keeps your `$store` unchanged |
| no `$store`, store has `getAsSignals()`   | `$store` becomes `store.getAsSignals()`  |
| no `$store`, store lacks `getAsSignals()` | `$store` becomes `store`                 |

---

### **`devErrors`**

If `typeof this.devErrors !== "boolean"`, the constructor computes it from development globals.

This is a strict boolean check.

So these values **do not count** as explicit configuration:

```js
"true"
"false"
1
0
null
undefined
```

They are ignored for override purposes, and the constructor falls back to global detection.

---

### **`devErrorView`**

The constructor normalizes `devErrorView` with:

```js
this.devErrorView = this.devErrorView || null;
```

So all falsy values become `null`.

That includes:

```js
undefined
null
false
0
""
```

If you want a custom view name, use a non-empty string. If you want a custom renderer, use a function.

---

## **3.4 Example: explicit constructor configuration**

```js
import Controller from "./Controller.js";

class DocsController extends Controller {
  index(ctx) {
    return ctx.json({
      hasStore: !!this.store,
      hasSignalView: !!this.$store,
      devErrors: this.devErrors,
      hasRouter: !!this.router,
      hasApi: !!this.api,
    });
  }
}

const customStore = {
  getAsSignals() {
    return { mode: "signals" };
  },
};

const controller = new DocsController({
  store: customStore,
  devErrors: true,
  router: {
    route(name) {
      return `/${name}`;
    },
  },
  api: {
    baseUrl: "/api",
  },
});

controller.index(
  { params: {}, query: {}, locals: {} },
  { json: console.log }
);
```

---

## **3.5 Example: disabling the default store correctly**

```js
import Controller from "./Controller.js";

class MinimalController extends Controller {
  index(ctx) {
    return ctx.json({
      storeKeys: Object.keys(ctx.store),
      sameStore: ctx.store === ctx.$store,
    });
  }
}

// Truthy stub object: prevents fallback to the shared default store
const inertStore = {
  getAsSignals() {
    return this;
  },
};

const controller = new MinimalController({
  store: inertStore,
  $store: inertStore,
});

controller.index(
  { params: {}, query: {}, locals: {} },
  { json: console.log }
);
```

> Warning
> `new Controller({ store: null })` does **not** disable store integration. It activates the default shared store because `null` is falsy.

---

## **3.6 Runtime mutability rules**

Constructor defaults are **not** automatically recomputed later.

That leads to three important rules:

| Change you make later                       | What happens                                                      |
| ------------------------------------------- | ----------------------------------------------------------------- |
| `controller.devErrors = true`               | takes effect immediately, because `onError()` reads it at runtime |
| `controller.devErrorView = "x"`             | takes effect immediately                                          |
| `controller.router = Router`                | takes effect immediately for future route lookups                 |
| `controller.store = newStore`               | takes effect for `ctx.store` and store-backed helpers             |
| `controller.$store` after replacing `store` | **does not** auto-update unless you assign it yourself            |

### **Practical consequence**

If you swap out `store` after construction, you should usually also refresh `$store`.

```js
controller.store = anotherStore;
controller.$store = typeof anotherStore.getAsSignals === "function"
  ? anotherStore.getAsSignals()
  : anotherStore;
```

> Warning
> `$store` is computed once when missing. It is not a live derived getter.

---

# **4. Development Mode & `devErrors`**

`devErrors` decides whether the controller’s error handling prefers the development rendering branch.

---

## **4.1 Global auto-detection**

When `devErrors` is not explicitly boolean, the controller checks these globals:

| Global flag                      | Meaning          |
| -------------------------------- | ---------------- |
| `globalThis.__RN_DEV__ === true` | development mode |
| `globalThis.__DEV__ === true`    | development mode |

If neither flag is `true`, `devErrors` becomes `false`.

The helper uses a guarded global lookup, so missing globals do not crash the constructor.

---

## **4.2 Precedence rules**

| Configuration       | Result                                       |
| ------------------- | -------------------------------------------- |
| `devErrors: true`   | always uses `true`                           |
| `devErrors: false`  | always uses `false`                          |
| `devErrors` omitted | derives from globals                         |
| `devErrors: "true"` | ignored as non-boolean; derives from globals |
| `devErrors: null`   | ignored as non-boolean; derives from globals |

---

## **4.3 Best practice**

Set global dev flags **before** constructing controllers.

```js
globalThis.__RN_DEV__ = true;

const controller = new DocsController();
console.log(controller.devErrors); // true
```

If you flip the global later, existing controllers do not automatically re-read it.

---

## **4.4 Recommended usage**

| Scenario                             | Recommended `devErrors`                                    |
| ------------------------------------ | ---------------------------------------------------------- |
| Local development                    | `true` or global flag                                      |
| Visual debugging of view controllers | `true`                                                     |
| Production page controllers          | `false`                                                    |
| JSON/API controllers                 | usually `false`                                            |
| Tests                                | explicit `false` unless you are testing the dev panel path |

> Tip
> Prefer explicit booleans in reusable base controllers. Use global flags when you want bootstrap-driven defaults for many controllers at once.

---

# **5. `devErrorView` Deep Dive**

`devErrorView` customizes the **development rendering** branch of `onError()`.

It is only relevant when:

* `devErrors === true`, and
* `ctx.res.render` exists

If either condition is not satisfied, the controller falls through toward JSON fallback or “not handled”.

---

## **5.1 Supported values**

| Value            | Behavior                                                   | Notes                                   |
| ---------------- | ---------------------------------------------------------- | --------------------------------------- |
| `null`           | use built-in inline dev error panel                        | default                                 |
| non-empty string | `res.render(viewName, { error, status, message, action })` | string is treated as a view name        |
| function         | `await devErrorView(err, ctx)`                             | may return `{ view, data }` or a string |

---

## **5.2 Function return shapes**

If `devErrorView` is a function, these return values are supported:

| Function return value | Result                                                         |   |      |
| --------------------- | -------------------------------------------------------------- | - | ---- |
| `{ view, data }`      | controller calls `res.render(view, data                        |   | {})` |
| string                | controller calls `res.render(string)`                          |   |      |
| anything else         | controller ignores it and continues its normal dev error logic |   |      |

### **Important nuance**

A string returned from a custom `devErrorView` function is passed directly to `res.render(out)`.

That means its final interpretation depends on your response renderer:

* some renderers may treat it as a view name
* renderers that support inline template strings may treat HTML strings as templates

The built-in default panel assumes your renderer treats strings containing `<` as inline templates.

---

## **5.3 Example: named dev error view**

```js
import Controller from "./Controller.js";

class DocsController extends Controller {
  constructor(deps = {}) {
    super({
      ...deps,
      devErrors: true,
      devErrorView: "errors.controller-debug",
    });
  }
}
```

This will render:

```js
"errors.controller-debug"
```

with:

```js
{
  error,
  status,
  message,
  action
}
```

---

## **5.4 Example: function-based dev error renderer**

```js
import Controller from "./Controller.js";

class DebugController extends Controller {
  constructor(deps = {}) {
    super({
      ...deps,
      devErrors: true,
      devErrorView: async (err, ctx) => {
        return {
          view: "errors.debug",
          data: {
            action: ctx.action,
            status: err?.status || 500,
            message: err?.message || String(err),
          },
        };
      },
    });
  }
}
```

---

## **5.5 Recommended presets for `devErrorView`**

| Controller type                                   | Recommended setting                                         |
| ------------------------------------------------- | ----------------------------------------------------------- |
| page controllers in development                   | `devErrors: true`, optional custom `devErrorView`           |
| production page controllers                       | `devErrors: false`                                          |
| API/JSON controllers                              | `devErrors: false`, leave `devErrorView` unused             |
| white-label apps with branded local error screens | `devErrors: true`, custom `devErrorView` string or function |

> Warning
> `devErrorView` does nothing on its own. It is not a global error page feature. It only participates inside the controller’s `onError()` path.

---

# **6. Store Integration Modes**

The controller is store-aware, but capability-based. It only uses store methods that exist.

---

## **6.1 Store capability matrix**

| Store capability               | Used by controller feature            | Required? | Behavior if missing             |
| ------------------------------ | ------------------------------------- | --------- | ------------------------------- |
| `getAsSignals()`               | automatic `$store` derivation         | no        | `$store` falls back to `store`  |
| `setErrors(errors)`            | `flashErrors()` / `ctx.flashErrors()` | no        | helper simply returns the input |
| `setOldInput(input)`           | `flashOld()` / `ctx.flashOld()`       | no        | helper simply returns the input |
| `clearFlash()`                 | `clearFlash()` / `ctx.clearFlash()`   | no        | helper becomes a no-op          |
| `addNotification(...)`         | `toast()` / `ctx.toast()`             | no        | helper becomes a no-op          |
| `resolveParam(name, raw, ...)` | `ctx.resolveParam()`                  | no        | raw value is returned unchanged |

---

## **6.2 Default Store behavior in this codebase**

When you do not inject a custom store, `Controller.js` imports the framework’s shared singleton store.

That default store:

* is a single exported instance
* supports `getAsSignals()`
* supports flash helpers
* supports notifications
* supports param resolution

So out of the box, controllers get a fully capable store integration.

---

## **6.3 Important compatibility note: notification arity**

`Controller.toast(message, type, ttlMs)` is written to support both old and newer store styles.

It checks `store.addNotification.length`:

| Store signature                                   | Controller call pattern                      |
| ------------------------------------------------- | -------------------------------------------- |
| `addNotification(message)`                        | controller calls it with only `message`      |
| `addNotification(message, type, ttlMs)` or longer | controller calls it with all three arguments |

In the provided default `Store.js`, `addNotification` accepts only one argument. So `type` and `ttlMs` are ignored by that Store version.

---

## **6.4 Important compatibility note: `resolveParam` context forwarding**

`ctx.resolveParam(nameOrAlias, raw, opts)` tries to detect whether the store supports:

```js
resolveParam(name, raw)
resolveParam(name, raw, ctx)
```

It does that with:

```js
if (self.store.resolveParam.length >= 3)
```

The provided `Store.js` defines:

```js
async resolveParam(name, raw, ctx = {})
```

Because the third parameter has a default value, the function’s advertised length is `2`.

### **Practical consequence**

With the provided Store implementation, `ctx.resolveParam(...)` will call:

```js
store.resolveParam(nameOrAlias, raw)
```

and will **not** forward `{ req, res, ...opts }` through the helper.

This is a subtle but real interoperability detail.

---

## **6.5 Example: custom store with explicit `$store`**

```js
import Controller from "./Controller.js";

class DashboardController extends Controller {
  index(ctx) {
    return ctx.json({
      storeMode: ctx.store.mode,
      signalMode: ctx.$store.mode,
    });
  }
}

const store = {
  mode: "raw-store",
  setErrors() {},
  setOldInput() {},
  clearFlash() {},
  addNotification() {},
};

const signalView = {
  mode: "manual-signal-view",
};

const controller = new DashboardController({
  store,
  $store: signalView,
});

controller.index(
  { params: {}, query: {}, locals: {} },
  { json: console.log }
);
```

---

## **6.6 Example: isolated test store**

```js
import Controller from "./Controller.js";

class UsersController extends Controller {
  create(ctx) {
    ctx.flashErrors({ name: "Required" });
    ctx.toast("Validation failed");
    return ctx.json({ ok: false });
  }
}

const calls = [];

const testStore = {
  getAsSignals() {
    return this;
  },
  setErrors(errors) {
    calls.push(["setErrors", errors]);
  },
  setOldInput(input) {
    calls.push(["setOldInput", input]);
  },
  clearFlash() {
    calls.push(["clearFlash"]);
  },
  addNotification(message) {
    calls.push(["addNotification", message]);
  },
};

const controller = new UsersController({
  store: testStore,
  $store: testStore,
  devErrors: false,
});

controller.create(
  { params: {}, query: {}, locals: {} },
  { json: console.log }
);

console.log(calls);
```

> Tip
> Injecting a truthy custom store is the cleanest way to avoid shared singleton state in tests.

---

# **7. Router Configuration & Forwarded Route Options**

Router integration is intentionally lightweight. `Controller.js` does not define route schemas. It just finds a Router and forwards arguments.

---

## **7.1 Router lookup order**

### **For `controller()`, `resource()`, and `resources()`**

| Priority | Source                     |
| -------- | -------------------------- |
| 1        | explicit `Router` argument |
| 2        | `this.router`              |
| 3        | `this.Router`              |
| 4        | `globalThis.Router`        |

If the expected Router method is missing, these helpers throw.

---

### **For `ctx.route()` and `ctx.redirectRoute()`**

| Priority | Source                                              |
| -------- | --------------------------------------------------- |
| 1        | `this.router`                                       |
| 2        | `this.Router`                                       |
| 3        | global Router from `globalThis` / `window` fallback |

If no usable `route()` or `url()` function is found, `ctx.route()` returns an empty string.

---

## **7.2 Route sugar option ownership**

These APIs do **not** define their own option schemas. They forward options to the external Router.

| API                                   | Input                | Meaning in `Controller.js`                                        | Ownership      |
| ------------------------------------- | -------------------- | ----------------------------------------------------------------- | -------------- |
| `controller(Router, "/prefix", opts)` | `opts`               | forwarded unchanged to `Router.controller("/prefix", this, opts)` | Router-defined |
| `controller(Router, optsObject)`      | `optsObject`         | forwarded unchanged to `Router.controller(this, optsObject)`      | Router-defined |
| `resource(Router, uri, opts)`         | `opts`               | forwarded unchanged to `Router.resource(uri, this, opts)`         | Router-defined |
| `resources(Router, defs, sharedOpts)` | `defs`, `sharedOpts` | forwarded unchanged to `Router.resources(defs, sharedOpts)`       | Router-defined |

### **Important nuance**

`resources()` is different from `controller()` and `resource()`:

### **It does not automatically pass `this`.**

It just forwards `defs` and `sharedOpts` to the Router.

---

## **7.3 Example: explicit Router injection**

```js
import Controller from "./Controller.js";

class DocsController extends Controller {
  show(ctx) {
    return ctx.redirectRoute("docs.show", { slug: "intro" });
  }
}

const Router = {
  route(name, params) {
    return `/docs/${params.slug}`;
  },
  controller(prefix, controller, opts) {
    console.log("controller", prefix, controller.constructor.name, opts);
  },
};

const controller = new DocsController({ router: Router });

controller.controller(Router, "/docs", { name: "docs" });

controller.show(
  { params: {}, query: {}, locals: {} },
  {
    redirect(to) {
      console.log("redirect:", to);
    },
  }
);
```

---

## **7.4 Example: global Router fallback**

```js
import Controller from "./Controller.js";

globalThis.Router = {
  route(name, params) {
    return `/users/${params.id}`;
  },
};

class UsersController extends Controller {
  show(ctx) {
    return ctx.json({
      url: ctx.route("users.show", { id: 42 }),
    });
  }
}

const controller = new UsersController();

controller.show(
  { params: {}, query: {}, locals: {} },
  { json: console.log }
);
```

> Warning
> Global Router fallback is convenient, but explicit injection through `router` is usually easier to test and reason about.

---

# **8. Middleware & Hook Options Deep Dive**

`use()`, `middleware()`, `beforeEach()`, and `afterEach()` all share the same options object.

---

## **8.1 Options table**

| Option   | Type                        | Default | Meaning                    | Notes                                      |
| -------- | --------------------------- | ------: | -------------------------- | ------------------------------------------ |
| `only`   | `string \| string[] \| any` |    none | Allow-list of action names | Non-array values are wrapped into an array |
| `except` | `string \| string[] \| any` |    none | Deny-list of action names  | Non-array values are wrapped into an array |

Falsey values inside these lists are filtered out.

---

## **8.2 Matching algorithm**

The controller normalizes both options, then checks them in this order:

1. if `only` is present and the current action is **not** included → skip
2. if `except` is present and the current action **is** included → skip
3. otherwise → run

### **Practical consequence**

When the same action appears in both lists, `except` wins.

---

## **8.3 Example: targeted middleware**

```js
import Controller from "./Controller.js";

class PostsController extends Controller {
  boot() {
    this.use((ctx) => {
      if (!ctx.locals.user) return "/login";
    }, {
      only: ["create", "store", "edit", "update", "destroy"],
    });
  }

  index(ctx) {
    return ctx.json({ action: "index" });
  }

  create(ctx) {
    return ctx.json({ action: "create" });
  }
}
```

The middleware applies only to the listed actions.

---

## **8.4 Example: `except` overriding `only`**

```js
import Controller from "./Controller.js";

class DocsController extends Controller {
  boot() {
    this.beforeEach((ctx) => {
      console.log("before", ctx.action);
    }, {
      only: ["index", "show", "preview"],
      except: ["preview"],
    });
  }

  index(ctx) {
    return ctx.json({ action: "index" });
  }

  preview(ctx) {
    return ctx.json({ action: "preview" });
  }
}
```

Here the hook runs for `index` and `show`, but not for `preview`.

---

## **8.5 Recommended targeting patterns**

| Goal                            | Recommended pattern                                      |
| ------------------------------- | -------------------------------------------------------- |
| apply to almost everything      | use `except` for the few exceptions                      |
| apply to a sensitive subset     | use `only`                                               |
| stage multiple policies         | register multiple hooks/middleware in a deliberate order |
| keep large controllers readable | centralize registration in `boot()`                      |

> Tip
> `boot()` is the cleanest place to register `share()`, middleware, and hooks because it runs once after action wrapping is prepared.

---

# **9. Manual `ctx()` Overrides (`extra`)**

When you call `ctx(req, res, next, extra)`, the last argument lets you override a few context fields manually.

---

## **9.1 `extra` options table**

| Option            | Type            |                      Default resolution | Meaning                                      | Notes                                                 |
| ----------------- | --------------- | --------------------------------------: | -------------------------------------------- | ----------------------------------------------------- |
| `action`          | any             |           active scope action or `null` | Action name placed on `ctx.action`           | Stored unchanged                                      |
| `startedAt`       | number          | active scope start or current timestamp | Start time for the context                   | Used for timing metadata                              |
| `abortController` | object | `null` |       active scope controller or `null` | Abort controller used to derive `ctx.signal` | Lets manual contexts participate in abort-aware fetch |

---

## **9.2 When this is useful**

Manual `extra` overrides are useful when:

* you build a context outside the normal wrapper
* you want a stable synthetic `action` name
* you want deterministic timing in tests
* you want `ctx.fetch()` to use a custom `AbortController`

---

## **9.3 Example: synthetic preview context**

```js
import Controller from "./Controller.js";

class PreviewController extends Controller {}

const controller = new PreviewController();

const abortController = new AbortController();

const ctx = controller.ctx(
  { params: { slug: "intro" }, query: {}, locals: {} },
  { json: console.log },
  null,
  {
    action: "previewDraft",
    startedAt: 12345,
    abortController,
  }
);

console.log(ctx.action);          // "previewDraft"
console.log(ctx.startedAt);       // 12345
console.log(ctx.signal === abortController.signal); // true
```

---

## **9.4 Example: deterministic test timing**

```js
import Controller from "./Controller.js";

class TimingController extends Controller {
  measure(ctx) {
    return ctx.json({
      action: ctx.action,
      startedAt: ctx.startedAt,
    });
  }
}

const controller = new TimingController();

const ctx = controller.ctx(
  { params: {}, query: {}, locals: {} },
  { json: console.log },
  null,
  { action: "testRun", startedAt: 5000 }
);

controller.measure(ctx);
```

> Note
> `ctx()` does not validate the semantic correctness of your overrides. If you pass unusual values, the context will simply contain them.

---

# **10. Subclass-Based Configuration Hooks**

Not all controller configuration is data-driven. Some of it is best expressed as subclass hooks.

---

## **10.1 Hook reference**

| Hook / reserved name | Called by `Controller.js`? | When                                     | Purpose                                                        |
| -------------------- | -------------------------- | ---------------------------------------- | -------------------------------------------------------------- |
| `boot()`             | yes                        | after auto-wrapping, during construction | one-time controller setup                                      |
| `extendCtx(ctx)`     | yes                        | every time `ctx()` builds a context      | add app-specific fields or helpers                             |
| `onFinally(info)`    | yes                        | wrapped action `finally` block           | metrics, tracing, timing, logging                              |
| `routes`             | no                         | never called by base class               | reserved so you can define it without making it a route action |

### **Important nuance**

`routes` is reserved, but the base class does **not** call it. It is purely excluded from action wrapping.

---

## **10.2 Best use for each hook**

| Hook                | Best for                                                   | Avoid using it for                     |
| ------------------- | ---------------------------------------------------------- | -------------------------------------- |
| `boot()`            | `share()`, middleware registration, initial instance setup | per-request logic                      |
| `extendCtx(ctx)`    | extra context helpers or derived flags                     | heavy async work                       |
| `onFinally(info)`   | timing, logging, metrics                                   | cleanup that belongs in route disposal |
| `onError(err, ctx)` | error policy                                               | ordinary success-path configuration    |

---

## **10.3 Example: clean base controller setup**

```js
import Controller from "./Controller.js";

class AppController extends Controller {
  boot() {
    this.share({
      appName: "RawNode Reactive",
    });

    this.beforeEach((ctx) => {
      console.debug("start", ctx.action);
    });
  }

  extendCtx(ctx) {
    ctx.isAuthenticated = !!ctx.locals.user;
  }

  onFinally(info) {
    console.debug("done", info.action, info.elapsedMs);
  }
}
```

> Tip
> If a behavior is “always true for this controller”, it usually belongs in `boot()`, `extendCtx()`, or `onError()`, not repeated in every action.

---

# **11. Recommended Presets**

This module does not ship named presets, but a few patterns work especially well.

---

## **11.1 Preset summary**

| Preset                      | Recommended configuration                                             |
| --------------------------- | --------------------------------------------------------------------- |
| Development page controller | `devErrors: true`, shared view data in `boot()`, optional debug hooks |
| Production page controller  | `devErrors: false`, custom `onError()` for user-facing views          |
| JSON/API controller         | `devErrors: false`, rely on JSON fallback or custom JSON `onError()`  |
| Test-isolated controller    | explicit stub `store`, explicit stub `router`, explicit `devErrors`   |

---

## **11.2 Development page controller**

```js
import Controller from "./Controller.js";

export class DevPageController extends Controller {
  constructor(deps = {}) {
    super({
      ...deps,
      devErrors: true,
    });
  }

  boot() {
    this.share({
      appName: "RawNode Reactive",
    });

    this.beforeEach((ctx) => {
      console.debug("[controller:start]", ctx.action, {
        params: ctx.params,
        query: ctx.query,
      });
    });
  }

  onFinally(info) {
    console.debug("[controller:end]", info.action, info.elapsedMs);
  }
}
```

### **Why this works**

* fast visual debugging
* shared view metadata
* simple action tracing
* no dependence on global dev flags

---

## **11.3 Production page controller**

```js
import Controller from "./Controller.js";

export class PageController extends Controller {
  constructor(deps = {}) {
    super({
      ...deps,
      devErrors: false,
    });
  }

  async onError(err, ctx) {
    if (ctx.res?.render) {
      ctx.res.render("errors.generic", {
        status: err?.status || 500,
        message: "Something went wrong.",
      });
      return true;
    }

    return super.onError(err, ctx);
  }
}
```

### **Why this works**

* disables dev-only rendering behavior
* gives you a stable user-facing error page
* still allows JSON fallback when a renderer is unavailable

---

## **11.4 JSON/API controller**

```js
import Controller from "./Controller.js";

export class ApiController extends Controller {
  constructor(deps = {}) {
    super({
      ...deps,
      devErrors: false,
      devErrorView: null,
    });
  }
}
```

### **Why this works**

* keeps controller errors machine-friendly
* avoids inline dev HTML in API flows
* works well with the default JSON fallback when `res.json()` exists

---

## **11.5 Test-isolated controller**

```js
import Controller from "./Controller.js";

const testStore = {
  getAsSignals() {
    return this;
  },
  setErrors() {},
  setOldInput() {},
  clearFlash() {},
  addNotification() {},
};

const testRouter = {
  route(name, params = {}) {
    return `/test/${name}/${params.id ?? ""}`;
  },
};

export function makeTestController(ControllerClass, extraDeps = {}) {
  return new ControllerClass({
    store: testStore,
    $store: testStore,
    router: testRouter,
    devErrors: false,
    ...extraDeps,
  });
}
```

### **Why this works**

* avoids shared singleton store state
* avoids global Router coupling
* gives deterministic controller behavior in tests

> Warning
> Do not rely on the default shared store in tests unless you explicitly want cross-test shared state.

---

# **12. Configuration Anti-Patterns**

| Anti-pattern                                                                 | Why it fails                                            | Better approach                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `devErrors: "true"`                                                          | non-boolean values do not override auto-detection       | use `true` or `false`                                                            |
| `store: null`                                                                | falsy values trigger the default store                  | pass a truthy stub store                                                         |
| replacing `store` without updating `$store`                                  | `$store` is not recomputed automatically                | reassign both                                                                    |
| assuming `controller()` / `resource()` validate Router options               | options are forwarded unchanged                         | document those options in Router docs                                            |
| expecting `share()` to deep-merge nested objects                             | merge is shallow                                        | merge nested structures yourself before rendering                                |
| relying on global Router everywhere                                          | harder to test and reason about                         | inject `router` explicitly                                                       |
| returning a custom `devErrorView` string without understanding your renderer | `res.render(string)` interpretation is renderer-defined | use `{ view, data }` or explicit inline HTML only when your renderer supports it |

---

# **13. Summary**

`Controller.js` keeps configuration deliberately small and direct.

There is no central “mega config” object. Instead, you configure the controller through:

* constructor dependency injection
* explicit booleans for `devErrors`
* optional `devErrorView`
* truthy store injection when you want to avoid the default singleton store
* explicit Router injection for predictable URL generation and route sugar
* `only` / `except` targeting rules for hooks and middleware
* `ctx(..., extra)` overrides when you build contexts manually
* subclass hooks like `boot()`, `extendCtx()`, and `onFinally()`

The most important configuration truths to remember are these:

### **1. Falsy `store` values still activate the default store**

### **2. `devErrors` only honors real booleans**

### **3. `$store` does not auto-refresh if you replace `store` later**

### **4. Route-sugar options belong to the Router, not to `Controller.js`**

Chapter 7 will now move from configuration into **real-world recipes** — practical controller patterns for auth guards, flash flows, redirects, abortable fetches, resource-style controllers, shared view data, and more.

---

Reply: “Begin Chapter 7” to continue.
