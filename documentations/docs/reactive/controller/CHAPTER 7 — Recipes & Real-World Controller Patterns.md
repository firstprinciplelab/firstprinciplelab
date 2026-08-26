# **RawNode Reactive — Controller.js Documentation**

## **CHAPTER 7 — Recipes & Real-World Controller Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter turns the API into working patterns.

Everything here is built from behavior confirmed in `Controller.js` and the shared `Store.js` you provided. There is no invented API and no framework magic beyond what the source actually does. Each recipe is designed to answer a practical question:

* How do I share data across renders?
* How do I protect actions?
* How do I cancel or redirect cleanly?
* How do I handle forms, flash data, and toasts?
* How do I deal with cleanup and long-lived async work?
* How do I mix `ctx` and Express-style handlers?
* How do I integrate with Router helpers and Store param resolution?
* How should I shape controller-level error policy?

> Note
> These recipes are intentionally incremental. Start with the early ones if you are new to the module, then move toward the later integration-heavy patterns.

---

# **2. Recipe Map**

| Recipe | Scenario                                                      | Main APIs                                                        |
| ------ | ------------------------------------------------------------- | ---------------------------------------------------------------- |
| 1      | Share layout/page metadata across all renders                 | `boot()`, `share()`, `ctx.render()`                              |
| 2      | Layer controller-wide policy and auth checks                  | `beforeEach()`, `use()`, `afterEach()`                           |
| 3      | Cancel a navigation without replacing the current view        | `beforeEach()`, `use()`, `return false`, `only` / `except`       |
| 4      | Handle form validation with flash state and redirects         | `flashErrors()`, `flashOld()`, `clearFlash()`, `toast()`         |
| 5      | Start long-lived async work and dispose it safely             | `ctx.fetch()`, `ctx.signal`, `ctx.onCleanup()`, returned cleanup |
| 6      | Generate named URLs and redirect by route name                | `ctx.route()`, `ctx.redirectRoute()`                             |
| 7      | Register grouped or resource-style routes from the controller | `controller()`, `resource()`, `resources()`                      |
| 8      | Migrate gradually between `ctx`-style and Express-ish actions | `ctx()`, action arity rules                                      |
| 9      | Apply controller-specific error policy                        | `onError()`, `abort()`, `super.onError()`                        |
| 10     | Resolve model-like route params through the store             | `ctx.resolveParam()`, `ctx.store.resolveParam()`                 |

---

# **3. Tiny Harness Used in the Snippets**

To keep the recipes focused, most code blocks assume these tiny helpers:

```js
import Controller from "./Controller.js";

function makeReq({
  params = {},
  query = {},
  locals = {},
  body = {},
} = {}) {
  return { params, query, locals, body };
}

function makeRes(label = "res") {
  return {
    render(view, data = {}, opts = {}) {
      console.log(`[${label}] render ->`, view, data, opts);
    },
    redirect(to) {
      console.log(`[${label}] redirect ->`, to);
    },
    json(data) {
      console.log(`[${label}] json ->`, data);
    },
  };
}
```

> Tip
> These helpers are only for demonstration. In a real app, `req`, `res`, and `Router` come from your actual runtime.

---

# **4. Recipe 1 — Share Layout Data Across Every Render**

## **Scenario**

You want one controller to contribute common render data to every page it renders: app name, section name, navigation metadata, layout hints, or any other shared payload.

## **Code**

```js
import Controller from "./Controller.js";

function makeReq({ params = {}, query = {}, locals = {} } = {}) {
  return { params, query, locals };
}

function makeRes() {
  return {
    render(view, data = {}, opts = {}) {
      console.log("render:", view, data, opts);
    },
  };
}

class DocsController extends Controller {
  boot() {
    this.share({
      appName: "RawNode Reactive",
      section: "docs",
      layout: "documentation",
    });
  }

  home(ctx) {
    return ctx.render("docs.home", {
      title: "Welcome",
    });
  }

  gettingStarted(ctx) {
    return ctx.render("docs.getting-started", {
      title: "Getting Started",
    });
  }
}

const controller = new DocsController();

await controller.home(makeReq(), makeRes());
await controller.gettingStarted(makeReq(), makeRes());
```

## **Why this works**

`share()` writes into `this._shared`, and the wrapped action temporarily patches `res.render()` so every render receives:

```js
{ ...this._shared, ...(data || {}) }
```

That means you do not need to repeat the same `appName`, `layout`, or `section` fields in every action.

## **Gotchas + best practices**

* `share()` is a **shallow** merge, not a deep merge.
* Render-time keys override shared keys, because render data is spread **after** shared data.
* Shared data is auto-merged only while the action is running through the controller wrapper.
* `boot()` is the cleanest place to register shared data because it runs once during construction.

> Best practice
> Put stable controller-wide metadata in `share()`, and keep action-specific data local to the action.

---

# **5. Recipe 2 — Layer Controller-Wide Policy with Hooks and Middleware**

## **Scenario**

You want one place to define:

* request logging before each action
* authentication checks before protected actions
* completion logging after successful action flow

## **Code**

```js
import Controller from "./Controller.js";

class AdminController extends Controller {
  boot() {
    this.beforeEach((ctx) => {
      console.log("starting:", ctx.action);
    });

    this.use((ctx) => {
      if (!ctx.locals.user) {
        return "/login";
      }
    }, { except: ["landing"] });

    this.afterEach((ctx) => {
      console.log("finished:", ctx.action);
    });
  }

  landing(ctx) {
    return ctx.render("admin.landing", {
      title: "Admin Landing",
    });
  }

  dashboard(ctx) {
    return ctx.render("admin.dashboard", {
      title: "Dashboard",
      user: ctx.locals.user,
    });
  }
}

const controller = new AdminController();

// Public action
await controller.landing(
  { params: {}, query: {}, locals: {} },
  makeRes("public")
);

// Protected action without a user
await controller.dashboard(
  { params: {}, query: {}, locals: {} },
  makeRes("guest")
);

// Protected action with a user
await controller.dashboard(
  { params: {}, query: {}, locals: { user: { id: 1, name: "Ada" } } },
  makeRes("authed")
);
```

## **Why this works**

The wrapped action runs in this order:

1. `beforeEach`
2. controller middleware from `use()`
3. the action itself
4. `afterEach`

Because the auth middleware returns `"/login"` for missing users, the flow short-circuits before the protected action runs.

## **Gotchas + best practices**

* `afterEach()` only runs if execution reaches it. If middleware redirects or cancels earlier, `afterEach()` is skipped.
* `only` / `except` matching is string-based and action-name-based.
* Returning a string from middleware means “redirect”.
* Returning `false` from middleware means “cancel”.

> Best practice
> Use `beforeEach()` for tracing or cross-cutting setup, `use()` for policy, and `afterEach()` for success-path instrumentation.

---

# **6. Recipe 3 — Cancel a Navigation Without Replacing the Current View**

## **Scenario**

You want to block a specific action when a precondition is missing, but you do **not** want to redirect. You want the attempted action to do nothing so the current mounted view can remain unchanged.

## **Code**

```js
import Controller from "./Controller.js";

class PreviewController extends Controller {
  boot() {
    this.beforeEach((ctx) => {
      if (!ctx.locals.allowPreview) {
        return false;
      }
    }, { only: ["preview"] });
  }

  index(ctx) {
    return ctx.render("preview.index", {
      title: "Preview Index",
    });
  }

  preview(ctx) {
    return ctx.render("preview.show", {
      title: "Live Preview",
    });
  }
}

const controller = new PreviewController();

// Allowed
await controller.preview(
  { params: {}, query: {}, locals: { allowPreview: true } },
  makeRes("allowed")
);

// Blocked
await controller.preview(
  { params: {}, query: {}, locals: { allowPreview: false } },
  makeRes("blocked")
);
```

## **Why this works**

Returning `false` from a matching hook or middleware produces a **cancel** short-circuit. The controller deliberately does nothing in that case. The source code comment explicitly notes that when cancel happens and nothing renders, the Router can keep the previous view mounted.

## **Gotchas + best practices**

* Cancel is silent. No render and no redirect happens automatically.
* Use cancel when “stay where you are” is the correct behavior.
* Use redirect when you want a clear destination such as `/login` or `/forbidden`.
* `only: ["preview"]` is the safest pattern when the rule should apply to exactly one or a few actions.

> Best practice
> Prefer cancel for temporary or local gating, such as “feature unavailable right now” or “precondition missing, keep current screen”.

---

# **7. Recipe 4 — Handle Form Validation with Flash Data and Redirects**

## **Scenario**

You want a controller action to validate input, persist validation state into the store, redirect back to the form, and clear flash state on success.

## **Code**

```js
import Controller from "./Controller.js";

const store = {
  getAsSignals() {
    return this;
  },
  setErrors(errors) {
    console.log("setErrors:", errors);
  },
  setOldInput(input) {
    console.log("setOldInput:", input);
  },
  clearFlash() {
    console.log("clearFlash");
  },
  addNotification(message) {
    console.log("addNotification:", message);
  },
};

class LoginController extends Controller {
  constructor(deps = {}) {
    super({
      ...deps,
      store,
    });
  }

  submit(ctx) {
    const form = ctx.req.body || {};
    const errors = {};

    if (!form.email) errors.email = "Email is required.";
    if (!form.password) errors.password = "Password is required.";

    if (Object.keys(errors).length > 0) {
      ctx.flashErrors(errors);
      ctx.flashOld(form);
      ctx.toast("Please correct the form.");
      return "/login";
    }

    ctx.clearFlash();
    ctx.toast("Welcome back.");

    return ctx.json({
      ok: true,
      email: form.email,
    });
  }
}

const controller = new LoginController();

// Invalid
await controller.submit(
  makeReq({
    body: { email: "" },
  }),
  makeRes("invalid")
);

// Valid
await controller.submit(
  makeReq({
    body: { email: "ada@example.com", password: "secret" },
  }),
  makeRes("valid")
);
```

## **Why this works**

The controller’s flash helpers are thin store-backed wrappers:

* `flashErrors()` → `store.setErrors(...)`
* `flashOld()` → `store.setOldInput(...)`
* `clearFlash()` → `store.clearFlash()`
* `toast()` → `store.addNotification(...)`

That makes the action concise while keeping UI state outside the controller itself.

## **Gotchas + best practices**

* `Controller.js` does **not** parse the request body. `ctx.req.body` must already exist.
* The provided default Store in your project accepts only `addNotification(message)`, so `type` and `ttlMs` are ignored by that Store version.
* Flash helpers degrade gracefully if the store method is missing, but you should still test your injected store contract.

> Best practice
> Redirect after invalid form submission, and keep the controller responsible only for deciding what to flash and where to go next.

---

# **8. Recipe 5 — Start Long-Lived Async Work and Dispose It Safely**

## **Scenario**

You want the controller to kick off async work that may still be running after the action returns. You want disposal to abort the request and run your own cleanup logic.

This is the most natural use case for the controller’s cleanup registry and abort support.

## **Code**

```js
import Controller from "./Controller.js";

// Tiny abort-aware fetch stub for demo purposes
globalThis.fetch = (input, init = {}) => {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      resolve({
        ok: true,
        async json() {
          return { input, done: true };
        },
      });
    }, 2000);

    if (init.signal) {
      init.signal.addEventListener("abort", () => {
        clearTimeout(timer);
        const err = new Error("Aborted");
        err.name = "AbortError";
        console.log("fetch aborted:", input);
        reject(err);
      }, { once: true });
    }
  });
};

class SearchController extends Controller {
  results(ctx) {
    ctx.fetch(`/api/search?q=${encodeURIComponent(ctx.query.q || "")}`)
      .then((res) => res.json())
      .then((data) => {
        console.log("background data:", data);
      })
      .catch((err) => {
        if (err?.name !== "AbortError") {
          console.error(err);
        }
      });

    ctx.onCleanup(() => {
      console.log("registered cleanup");
    });

    ctx.json({
      ok: true,
      started: true,
      query: ctx.query.q || "",
    });

    return () => {
      console.log("action-returned cleanup");
    };
  }
}

const controller = new SearchController();

const dispose = await controller.results(
  makeReq({ query: { q: "rawnode" } }),
  makeRes("search")
);

// Simulate route disposal
if (typeof dispose === "function") {
  dispose();
}
```

## **Why this works**

Every wrapped action gets:

* an optional per-run `AbortController`
* a cleanup array
* automatic abort cleanup registration
* support for both `ctx.onCleanup(fn)` and an action-returned cleanup function

Because the action starts the fetch **without awaiting it**, the action can finish quickly and return the disposer. Later, when the disposer runs, the built-in abort cleanup and your custom cleanup are executed.

## **Gotchas + best practices**

* The cleanup returned by the controller is most obviously useful for work that continues **after** the action returns.
* If you fully `await` a long request before the action returns, the disposer is not available until that action completes.
* `ctx.fetch()` injects the current `signal` only when you do not pass `init.signal` yourself.
* If the action returns a cleanup function **and** you also call `ctx.onCleanup(...)`, the action-returned cleanup runs first because the wrapper uses `cleanups.unshift(result)`.

> Best practice
> Use this pattern for long-lived background work, subscriptions, polling, observers, or async side effects tied to the mounted route.

---

# **9. Recipe 6 — Generate Named URLs and Redirect by Route Name**

## **Scenario**

You want your controller to generate URLs from named routes instead of hard-coding strings. You also want to redirect to a named route directly.

## **Code**

```js
import Controller from "./Controller.js";

const router = {
  route(name, params = {}, query = {}) {
    const path = (name === "posts.show")
      ? `/posts/${params.slug}`
      : "/";
    const search = new URLSearchParams(query).toString();
    return search ? `${path}?${search}` : path;
  },
};

class PostsController extends Controller {
  constructor(deps = {}) {
    super({
      ...deps,
      router,
    });
  }

  show(ctx) {
    const canonical = ctx.route(
      "posts.show",
      { slug: ctx.params.slug },
      { ref: "controller" }
    );

    return ctx.json({
      canonical,
    });
  }

  goHome(ctx) {
    return ctx.redirectRoute("posts.show", {
      slug: "hello-world",
    }, {
      from: "redirectRoute",
    });
  }
}

const controller = new PostsController();

await controller.show(
  makeReq({ params: { slug: "rawnode-reactive" } }),
  makeRes("show")
);

await controller.goHome(
  makeReq(),
  makeRes("redirect-route")
);
```

## **Why this works**

`ctx.route()` looks up a Router from:

1. `this.router`
2. `this.Router`
3. global Router

It then prefers `route()` and falls back to `url()` if available. `ctx.redirectRoute()` simply calls `ctx.route(...)` and feeds the result into `redirect(...)`.

## **Gotchas + best practices**

* If no compatible Router is available, `ctx.route()` returns `""` instead of throwing.
* That means `ctx.redirectRoute(...)` can redirect to an empty string if Router integration is missing.
* Validate route generation in tests when URLs are important.
* Prefer explicit `router` injection over global Router fallback for predictability.

> Best practice
> Use named routes for navigation that may change structure later. It keeps controllers focused on intent instead of URL string construction.

---

# **10. Recipe 7 — Register Grouped or Resource-Style Routes from the Controller**

## **Scenario**

You want the controller to participate directly in route registration using Router sugar such as `controller()` or `resource()`.

## **Code**

```js
import Controller from "./Controller.js";

const Router = {
  controller(prefix, controller, opts) {
    console.log("Router.controller:", prefix, controller.constructor.name, opts);
  },
  resource(uri, controller, opts) {
    console.log("Router.resource:", uri, controller.constructor.name, opts);
  },
  resources(defs, sharedOpts) {
    console.log("Router.resources:", defs, sharedOpts);
  },
};

class DocsController extends Controller {
  index(ctx) {
    return ctx.render("docs.index");
  }
}

class PostsController extends Controller {
  index(ctx) {
    return ctx.render("posts.index");
  }

  show(ctx) {
    return ctx.render("posts.show", {
      post: ctx.params.post,
    });
  }
}

const docs = new DocsController({ router: Router });
const posts = new PostsController({ router: Router });

// Prefix-based grouping
docs.controller(Router, "/docs", {
  name: "docs",
  param: "slug",
});

// Resource-style grouping
posts.resource(Router, "/posts", {
  name: "posts",
  param: "post",
});

// Plural forwarding
posts.resources(Router, [
  { uri: "/posts", controller: posts },
  { uri: "/docs", controller: docs },
], {
  area: "admin",
});
```

## **Why this works**

`Controller.js` exposes three Router delegation helpers:

* `controller(...)`
* `resource(...)`
* `resources(...)`

They only resolve a Router and forward arguments. They do **not** define route semantics themselves.

## **Gotchas + best practices**

* `controller()` and `resource()` inject the current controller instance into the Router call.
* `resources()` is different: it forwards `defs` and `sharedOpts` only. It does **not** inject `this`.
* Option shapes such as `{ name, param }` are Router-defined, not Controller-defined.
* If the expected Router method is unavailable, these helpers throw immediately.

> Best practice
> Use the sugar when your Router already understands controller or resource mapping. Otherwise, passing `controller.actionName` directly is often clearer.

---

# **11. Recipe 8 — Migrate Gradually Between `ctx`-Style and Express-ish Actions**

## **Scenario**

You already have handlers that look like Express, but you want to adopt the richer `ctx` style over time without rewriting everything at once.

## **Code**

```js
import Controller from "./Controller.js";

class AccountController extends Controller {
  // ctx-style
  profile(ctx) {
    return ctx.json({
      mode: "ctx-style",
      action: ctx.action,
      user: ctx.locals.user || null,
    });
  }

  // Express-ish style
  update(req, res, next) {
    const ctx = this.ctx(req, res, next);

    if (!ctx.locals.user) {
      return next("/login");
    }

    return ctx.json({
      mode: "express-style",
      action: ctx.action,
      updated: true,
    });
  }
}

const controller = new AccountController();

await controller.profile(
  makeReq({ locals: { user: { id: 1, name: "Ada" } } }),
  makeRes("profile")
);

await controller.update(
  makeReq({ locals: { user: { id: 1, name: "Ada" } } }),
  makeRes("update"),
  (val) => {
    if (typeof val === "string") {
      console.log("next redirect:", val);
    }
  }
);
```

## **Why this works**

The wrapper decides how to call the raw action using a simple rule:

* if the raw method declares **2 or more parameters**, it is called as `(req, res, safeNext)`
* otherwise it is called as `(ctx)`

That means you can mix styles inside the same controller as long as you are deliberate about method signatures.

## **Gotchas + best practices**

* This is an **arity-based** rule, not a type-based rule.
* `save(req)` is **not** treated as Express-ish. It gets `ctx`, not `req`.
* If you want Express-ish behavior, declare at least two parameters.
* In Express-ish actions, use `this.ctx(req, res, next)` to access the higher-level helper surface.

> Best practice
> Use `ctx`-style for new code, and reserve Express-ish actions for migrations or low-level interop.

---

# **12. Recipe 9 — Apply Controller-Specific Error Policy**

## **Scenario**

You want one controller family to redirect unauthenticated errors to login, while still using the default error fallback for everything else.

## **Code**

```js
import Controller from "./Controller.js";

class SecureController extends Controller {
  async onError(err, ctx) {
    if (err?.status === 401 && ctx?.res?.redirect) {
      ctx.res.redirect("/login");
      return true;
    }

    return super.onError(err, ctx);
  }
}

class BillingController extends SecureController {
  invoices(ctx) {
    if (!ctx.locals.user) {
      throw this.abort(401, "Authentication required");
    }

    return ctx.json({
      ok: true,
      invoices: [],
    });
  }
}

const controller = new BillingController({
  devErrors: false,
});

await controller.invoices(
  makeReq({ locals: {} }),
  makeRes("billing")
);
```

## **Why this works**

The wrapped action catches errors and calls `onError(err, ctx)`. If `onError()` returns `true`, the controller treats the error as handled. If it returns anything else, the original error is rethrown.

That makes `onError()` the correct place for controller-level error policy.

## **Gotchas + best practices**

* If you handle an error, return `true`. Forgetting that causes the wrapper to rethrow.
* `this.abort(...)` builds a `ControllerError`; it does not throw on its own. Use `throw this.abort(...)` or `ctx.abort(...)`.
* `devErrors` affects whether the default `super.onError()` prefers a dev render path or JSON fallback.

> Best practice
> Override `onError()` only for policy that belongs to the controller family. For everything else, delegate to `super.onError(err, ctx)`.

---

# **13. Recipe 10 — Resolve Model-Like Route Params Through the Store**

## **Scenario**

You want the controller to turn raw route params such as `slug` or `id` into resolved domain objects through the store.

## **Code**

```js
import Controller from "./Controller.js";

const store = {
  getAsSignals() {
    return this;
  },

  async resolveParam(name, raw) {
    if (name === "doc") {
      return {
        slug: raw,
        title: `Document: ${raw}`,
      };
    }

    return raw;
  },
};

class DocsController extends Controller {
  constructor(deps = {}) {
    super({
      ...deps,
      store,
    });
  }

  async show(ctx) {
    const doc = await ctx.resolveParam("doc", ctx.params.slug);

    return ctx.json({
      doc,
    });
  }
}

const controller = new DocsController();

await controller.show(
  makeReq({ params: { slug: "introduction" } }),
  makeRes("doc")
);
```

## **Why this works**

`ctx.resolveParam(...)` is a controller convenience around `store.resolveParam(...)`.

If the store does not support param resolution, the helper simply returns the raw value unchanged. If it does support resolution, the controller awaits the store result and returns the resolved value.

## **Gotchas + best practices**

* In the provided default Store source, `resolveParam(name, raw, ctx = {})` advertises a function length of `2` because of the default parameter.
* The controller uses function length to decide whether to forward request/response context.
* That means the default `ctx.resolveParam(...)` path will call the Store as `resolveParam(name, raw)` rather than passing `{ req, res, ...opts }`.

### **If you need explicit request/response context right now**

Call the store directly:

```js
const doc = await ctx.store.resolveParam("doc", ctx.params.slug, {
  req: ctx.req,
  res: ctx.res,
});
```

That stays fully within the real API surface.

> Best practice
> Use `ctx.resolveParam(...)` for the common path, and drop to `ctx.store.resolveParam(...)` when you need full control over the third argument.

---

# **14. Summary**

These recipes show the real personality of `Controller.js` in practice:

* it is excellent at **controller-wide conventions**
* it handles **short-circuit navigation** cleanly
* it makes **flash flows** concise
* it supports **route-bound cleanup** and **abort-aware async**
* it works with **named routes** and **Router delegation**
* it allows **mixed action styles** during migrations
* it gives you a clean place for **controller-level error policy**
* it can cooperate with Store-backed **param resolution**

The most important pattern across all recipes is this:

### **Let the controller own orchestration, not everything.**

Use it to coordinate rendering, policy, cleanup, routing, and store-aware helpers — but keep rendering semantics in `res`, route semantics in `Router`, and state semantics in `store`.

Chapter 8 will finish the documentation with:

* performance characteristics
* debugging and troubleshooting
* security and safety notes
* compatibility
* FAQ
* reference appendix

---

Reply: “Begin Chapter 8” to continue.
