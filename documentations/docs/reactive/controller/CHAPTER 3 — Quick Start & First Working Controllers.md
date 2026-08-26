# **RawNode Reactive — Controller.js Documentation**

## **CHAPTER 3 — Quick Start & First Working Controllers**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is the hands-on entry point for `Controller.js`.

You have already seen the philosophy and lifecycle. Now the goal is practical: go from **zero** to a **working controller** quickly, without glossing over what the module really does. A controller instance copies injected dependencies onto itself, falls back to the shared Store when `store` is missing, derives `$store` from `store.getAsSignals()` when available, auto-wraps eligible public methods as actions, and then runs `boot()` if the subclass defines it.

By the end of this chapter, you will have working examples for:

* a minimal `ctx`-style controller
* a render-oriented controller with shared view data
* an Express-ish controller using `req`, `res`, and `next`
* redirects, cancellation, and controller-thrown errors
* store-backed flash and toast helpers
* cleanup and abort-aware async work
* direct Router registration and controller route sugar

---

# **2. The Smallest Useful Controller**

A minimal controller needs only two things:

1. a class that extends `Controller`
2. at least one **public** method to act as a route action

That public method is auto-wrapped during construction, which is why you can pass `controller.home` directly to a Router later without manually binding `this`. Methods starting with `_` are excluded from action wrapping by convention.

## **2.1 Action style quick reference**

| You write              | Wrapper calls it as              | Best fit                                         |
| ---------------------- | -------------------------------- | ------------------------------------------------ |
| `home(ctx)`            | `await home(ctx)`                | preferred style for new controllers              |
| `home(req, res, next)` | `await home(req, res, safeNext)` | Express-like migration or low-level handler work |

The choice is based on declared parameter count: if the raw action declares **2 or more parameters**, it is treated as Express-ish; otherwise it is called with the generated `ctx` object.

## **2.2 Minimal runnable example**

```js
import Controller from "./Controller.js";

(async () => {
  class HelloController extends Controller {
    index(ctx) {
      return ctx.json({
        ok: true,
        action: ctx.action,
        params: ctx.params,
        query: ctx.query,
      });
    }
  }

  const controller = new HelloController();

  const req = {
    params: { slug: "welcome" },
    query: { lang: "en" },
    locals: {},
  };

  const res = {
    json(data) {
      console.log("json:", JSON.stringify(data, null, 2));
    },
  };

  await controller.index(req, res);
})();
```

### **Expected result**

```txt
json: {
  "ok": true,
  "action": "index",
  "params": { "slug": "welcome" },
  "query": { "lang": "en" }
}
```

This works because `ctx()` exposes `action`, `req`, `res`, `params`, `query`, `locals`, `store`, `$store`, and helper methods such as `render()`, `redirect()`, and `json()`.

> Tip
> This is the fastest way to test a controller in isolation. You do not need a Router just to verify action behavior.

---

# **3. First Render Example**

A render-oriented controller usually starts with `boot()` and `share()`.

`share()` stores controller-wide data in `this._shared`, and during wrapped action execution the controller temporarily patches `res.render()` so every render merges that shared data into the render payload automatically. `boot()` is reserved from action wrapping and is called after auto-wrapping completes.

## **3.1 Render with shared view data**

```js
import Controller from "./Controller.js";

(async () => {
  class DocsController extends Controller {
    boot() {
      this.share({
        appName: "RawNode Reactive",
        section: "docs",
      });
    }

    home(ctx) {
      return ctx.render("docs.home", {
        title: "Controller Quick Start",
      });
    }
  }

  const controller = new DocsController();

  const req = {
    params: {},
    query: {},
    locals: {},
  };

  const res = {
    render(viewName, data, opts) {
      console.log("view:", viewName);
      console.log("data:", JSON.stringify(data, null, 2));
      console.log("opts:", opts || {});
    },
  };

  await controller.home(req, res);
})();
```

### **Expected result**

```txt
view: docs.home
data: {
  "appName": "RawNode Reactive",
  "section": "docs",
  "title": "Controller Quick Start"
}
opts: {}
```

The merge happens whether you call `ctx.render(...)` or `res.render(...)` inside the action, because the wrapper patches the response object for the duration of the action run.

## **3.2 `ctx.render()` vs `this.render()`**

| Helper                               | Use it when                          | Notes                                                         |
| ------------------------------------ | ------------------------------------ | ------------------------------------------------------------- |
| `ctx.render(view, data, opts)`       | you are already in `ctx`-style code  | the cleanest day-to-day option                                |
| `this.render(res, view, data, opts)` | you are inside an Express-ish action | validates that `res.render` exists                            |
| `res.render(view, data, opts)`       | you want the lowest-level call       | still receives merged `share()` data during wrapped execution |

`Controller.render()`, `Controller.redirect()`, and `Controller.json()` all validate that the expected response method exists before delegating.

> Warning
> `ctx.render()` does not invent a renderer. Your response object still needs a real `render()` method supplied by your Router/runtime. The same rule applies to `json()` and `redirect()`.

---

# **4. Choosing an Action Style**

The module deliberately supports both **context-style** and **Express-ish** actions, but you should choose intentionally.

## **4.1 Prefer `ctx`-style for new code**

`ctx`-style actions are usually shorter and easier to compose because the route context already bundles request data, response helpers, store access, cleanup hooks, routing helpers, and abort-aware fetch support.

```js
import Controller from "./Controller.js";

(async () => {
  class ArticleController extends Controller {
    show(ctx) {
      const slug = ctx.params.slug || "untitled";

      return ctx.json({
        ok: true,
        slug,
        routeUrl: ctx.route("articles.show", { slug }),
      });
    }
  }

  const controller = new ArticleController({
    router: {
      route(name, params) {
        return `/articles/${params.slug}`;
      },
    },
  });

  const req = {
    params: { slug: "quick-start" },
    query: {},
    locals: {},
  };

  const res = {
    json(data) {
      console.log(data);
    },
  };

  await controller.show(req, res);
})();
```

## **4.2 Use Express-ish when migrating older handlers**

When an action declares at least two parameters, the wrapper calls it as `(req, res, safeNext)`. Inside that action, you can still create `ctx` manually with `this.ctx(req, res, next)`.

```js
import Controller from "./Controller.js";

(async () => {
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

  const controller = new AccountController();

  const req = {
    params: {},
    query: {},
    locals: {
      user: { id: 1, name: "Ada" },
    },
  };

  const res = {
    render(viewName, data) {
      console.log(viewName, data);
    },
    redirect(to) {
      console.log("redirect:", to);
    },
  };

  await controller.settings(req, res, (val) => {
    if (typeof val === "string") res.redirect(val);
  });
})();
```

## **4.3 Mixing styles in one controller is supported**

```js
import Controller from "./Controller.js";

class MixedController extends Controller {
  index(ctx) {
    return ctx.json({ mode: "ctx-style" });
  }

  save(req, res, next) {
    const ctx = this.ctx(req, res, next);
    return ctx.json({ mode: "express-style" });
  }
}
```

That is a supported design, not a workaround. The wrapper explicitly handles both styles.

> Note
> `ctx.route()` uses `this.router`, `this.Router`, or `globalThis.Router` when available, and returns an empty string if no compatible Router is present.

---

# **5. Your First Navigation Rules: Redirect, Cancel, and Errors**

Three control-flow behaviors matter immediately:

* returning a **string** from an action redirects
* returning **`false`** cancels without rendering
* throwing `ctx.abort(...)` or `this.abort(...)` raises a `ControllerError`

Those behaviors are built directly into the wrapped action runtime. Redirects are forwarded to `res.redirect()` when available, cancellation is a deliberate no-op, and `ControllerError` carries `status`, `message`, and `payload`.

## **5.1 Minimal control-flow example**

```js
import Controller from "./Controller.js";

(async () => {
  class GuardedController extends Controller {
    dashboard(ctx) {
      if (!ctx.locals.user) {
        return "/login";
      }

      return ctx.render("dashboard", {
        user: ctx.locals.user,
      });
    }

    maybe(ctx) {
      if (!ctx.query.run) {
        return false;
      }

      return ctx.json({ ok: true });
    }

    forbidden(ctx) {
      ctx.abort(403, "Forbidden", { reason: "members-only" });
    }
  }

  const controller = new GuardedController();

  const redirectRes = {
    redirect(to) {
      console.log("redirect:", to);
    },
  };

  await controller.dashboard(
    { params: {}, query: {}, locals: {} },
    redirectRes
  );

  await controller.maybe(
    { params: {}, query: {}, locals: {} },
    {
      json(data) {
        console.log("json:", data);
      },
    }
  );

  await controller.forbidden(
    { params: {}, query: {}, locals: {} },
    {
      json(data) {
        console.log("error json:", JSON.stringify(data, null, 2));
      },
    }
  );
})();
```

### **What happens here**

| Action                        | Result                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------- |
| `dashboard()` with no user    | redirects to `/login`                                                                                 |
| `maybe()` with no `run` query | cancels; nothing is rendered                                                                          |
| `forbidden()`                 | throws `ControllerError`, then the default error handler falls back to `res.json(...)` when available |

The built-in error path gives the subclass a chance to handle failures via `onError(err, ctx)`. If that handler reports success, the action is considered handled; otherwise the error is rethrown.

> Warning
> A cancellation is intentionally silent. It does not render a fallback view for you. In the intended Router flow, the previous view can remain mounted if nothing new is rendered.

---

# **6. First Store-Aware Controller**

The controller offers a set of store-backed convenience helpers:

| Helper                        | Available on       | Behavior                                                     |
| ----------------------------- | ------------------ | ------------------------------------------------------------ |
| `flashErrors(errors)`         | controller + `ctx` | forwards to `store.setErrors(...)` when present              |
| `flashOld(input)`             | controller + `ctx` | forwards to `store.setOldInput(...)` when present            |
| `clearFlash()`                | controller + `ctx` | forwards to `store.clearFlash()` when present                |
| `toast(message, type, ttlMs)` | controller + `ctx` | forwards to `store.addNotification(...)` when present        |
| `store` / `$store`            | controller + `ctx` | exposes the injected store and optional signal-friendly view |

These helpers are capability-based. If the matching store method exists, it is called. If not, the helper degrades gracefully instead of crashing the controller.

## **6.1 Runnable form example with an injected store**

```js
import Controller from "./Controller.js";

(async () => {
  const store = {
    errors: {},
    old: {},
    notifications: [],

    getAsSignals() {
      return this;
    },

    setErrors(errors) {
      this.errors = errors;
      console.log("errors:", errors);
    },

    setOldInput(input) {
      this.old = input;
      console.log("old input:", input);
    },

    clearFlash() {
      this.errors = {};
      this.old = {};
      console.log("flash cleared");
    },

    addNotification(message) {
      this.notifications.push(message);
      console.log("toast:", message);
    },
  };

  class LoginController extends Controller {
    submit(ctx) {
      const form = ctx.req.body || {};

      if (!form.email) {
        ctx.flashErrors({ email: "Email is required." });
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

  const controller = new LoginController({ store });

  await controller.submit(
    {
      params: {},
      query: {},
      locals: {},
      body: {},
    },
    {
      redirect(to) {
        console.log("redirect:", to);
      },
      json(data) {
        console.log("json:", data);
      },
    }
  );
})();
```

### **What this example proves**

* `ctx.req` is just the request object passed into the controller, so body parsing is external
* flash helpers work from `ctx`
* `toast()` is just another store-backed UI helper
* the controller does not require a specific store class, only matching methods

That flexibility comes directly from the controller implementation: it checks for the required store methods instead of hard-coding one strict store interface.

> Tip
> This is an excellent testing pattern. Inject a tiny mock store and assert on calls or captured state without booting the full application Store.

---

# **7. Async Work, Cleanup, and Abort**

Every wrapped action gets a per-run cleanup registry and, when supported by the environment, a per-run `AbortController`. `ctx.onCleanup(fn)` registers work to be executed later when the route is disposed, `ctx.signal` exposes the abort signal, and `ctx.fetch(input, init)` automatically attaches that signal unless you provided one yourself. The wrapper then returns a single disposer function that runs every collected cleanup callback.

## **7.1 Runnable cleanup example**

```js
import Controller from "./Controller.js";

(async () => {
  globalThis.fetch = async (input, init = {}) => ({
    ok: true,
    async json() {
      return {
        input,
        hasSignal: !!init.signal,
        abortedAtReadTime: !!init.signal?.aborted,
      };
    },
  });

  class SearchController extends Controller {
    async results(ctx) {
      const interval = setInterval(() => {}, 1000);

      ctx.onCleanup(() => {
        clearInterval(interval);
        console.log("interval cleanup");
      });

      const response = await ctx.fetch(
        `/api/search?q=${encodeURIComponent(ctx.query.q || "")}`
      );

      const data = await response.json();

      ctx.json(data);

      return () => {
        console.log("action cleanup");
      };
    }
  }

  const controller = new SearchController();

  const dispose = await controller.results(
    {
      params: {},
      query: { q: "rawnode" },
      locals: {},
    },
    {
      json(data) {
        console.log("json:", data);
      },
    }
  );

  console.log("dispose type:", typeof dispose);

  if (typeof dispose === "function") {
    dispose();
  }
})();
```

### **Expected behavior**

* `ctx.fetch(...)` receives a signal when the platform supports `AbortController`
* `ctx.onCleanup(...)` registers cleanup work during the active action
* returning a function from the action adds one more cleanup callback
* the final returned disposer runs both cleanup callbacks

The important design point is that cleanup is **collected now** and **executed later**. The controller prepares disposal work; the outer Router or caller decides when to dispose the route.

> Note
> `this.signal` is simply a convenience getter over the current active scope. It only has meaning while an action is actively running.

---

# **8. Registering Controllers with a Router**

`Controller` supports two route-registration styles:

1. **direct handler registration** using auto-wrapped methods like `posts.index`
2. **route sugar** using `controller()`, `resource()`, and `resources()`

All three sugar methods are just delegators. They look up a Router from the argument you pass, `this.router`, `this.Router`, or `globalThis.Router`, and then call the corresponding Router method. If the needed Router method is unavailable, they throw.

## **8.1 Direct registration**

```js
import Controller from "./Controller.js";

class PostsController extends Controller {
  index(ctx) {
    return ctx.render("posts.index");
  }

  show(ctx) {
    return ctx.render("posts.show", {
      slug: ctx.params.slug,
    });
  }
}

const Router = {
  get(path, handler) {
    console.log("GET", path, typeof handler === "function");
  },
};

const posts = new PostsController();

Router.get("/posts", posts.index);
Router.get("/posts/:slug", posts.show);
```

This works because `posts.index` and `posts.show` are already wrapped, instance-bound action handlers.

## **8.2 Route sugar**

```js
import Controller from "./Controller.js";

class DocsController extends Controller {
  index(ctx) {
    return ctx.render("docs.index");
  }
}

const Router = {
  controller(prefix, controller, opts) {
    console.log("controller()", prefix, controller.constructor.name, opts);
  },

  resource(uri, controller, opts) {
    console.log("resource()", uri, controller.constructor.name, opts);
  },

  resources(defs, sharedOpts) {
    console.log("resources()", defs, sharedOpts);
  },
};

const docs = new DocsController({ router: Router });

// Matches the examples described by the controller API
docs.controller(Router, "/docs", { name: "docs", param: "slug" });
docs.resource(Router, "/posts", { name: "posts", param: "post" });

// `defs` is Router-defined; Controller just forwards it.
docs.resources(Router, [{ name: "example" }], { area: "admin" });
```

### **When to choose which**

| Pattern                               | Best when                                                      |
| ------------------------------------- | -------------------------------------------------------------- |
| `Router.get("/x", controller.action)` | you want explicit route-by-route wiring                        |
| `controller.controller(...)`          | your Router supports controller-style grouping                 |
| `controller.resource(...)`            | you are mapping REST-like resource actions                     |
| `controller.resources(...)`           | you want bulk forwarding to Router-defined plural registration |

> Warning
> `resources()` is only forwarding. The structure of `defs` is not defined by `Controller.js`; it is defined by the external Router implementation.

---

# **9. Quick-Start Troubleshooting**

The first mistakes with `Controller.js` are usually structural, not algorithmic.

## **9.1 Symptom → Cause → Fix**

| Symptom                                    | Likely cause                                                                      | Fix                                                                |
| ------------------------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| A helper method became routable            | it was public and did not start with `_`                                          | rename it to `_helperName()` or reserve it architecturally         |
| `ctx.route(...)` returned `""`             | no compatible Router was injected or published globally                           | inject `router`, set `this.Router`, or provide `globalThis.Router` |
| `ctx.render(...)` threw                    | `res.render` was missing                                                          | ensure your response object implements `render()`                  |
| Returning `false` appeared to “do nothing” | cancel is intentionally a no-op                                                   | render something explicitly or redirect instead                    |
| `afterEach()` did not run                  | execution short-circuited earlier via redirect, cancel, or error                  | inspect `beforeEach`, middleware, and action return values         |
| Cleanup never ran                          | you forgot to call the returned disposer, or your Router never disposed the route | make sure the outer Router stores and invokes the cleanup function |

These behaviors follow directly from action auto-wrapping, `ctx.route()` lookup rules, response helper validation, and short-circuit handling in the controller runtime.

## **9.2 The one rule that avoids most pain**

### **Treat every non-underscore public method as if it were a route action.**

That single habit prevents the most common accidental misuse of the module.

---

# **10. Summary**

At this point, you have seen the shortest practical path into `Controller.js`:

* extend `Controller`
* add a public action
* choose `ctx`-style or Express-ish style
* call `render()`, `json()`, or return a redirect/cancel signal
* use store helpers when present
* register cleanup for async work
* hand the wrapped methods directly to your Router or use route sugar

That is the day-one usage model of the module. The important thing to notice is that even the “simple” examples are already using the full controller runtime: action wrapping, context generation, response helper delegation, cleanup collection, and route-aware control flow.

Chapter 4 will now shift from “how to start” to **formal API reference** for the constructor, exports, middleware registration, hooks, and action wrapping surfaces.

---

Reply: “Begin Chapter 4” to continue.
