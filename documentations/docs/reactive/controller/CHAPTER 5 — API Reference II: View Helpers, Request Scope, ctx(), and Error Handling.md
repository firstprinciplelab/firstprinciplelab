# **RawNode Reactive — Controller.js Documentation**

## **CHAPTER 5 — API Reference II: View Helpers, Request Scope, `ctx()`, and Error Handling**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

Chapter 4 documented the controller’s outer control plane: the constructor, route sugar, hook registration, and the action wrapper entry point.

This chapter covers the rest of the public API surface — the helpers you use **inside** actions and around action execution:

* shared render data
* render/redirect/json passthrough helpers
* store-backed flash and toast helpers
* request-scope helpers such as cleanup registration and abort signals
* the full `ctx()` route-context builder
* the default `onError()` behavior

This is the “working surface” of `Controller.js`: the API you touch while building real controllers.

---

# **2. API Surface in This Chapter**

| API                                   | Type   | Purpose                                                    | Stable?     |
| ------------------------------------- | ------ | ---------------------------------------------------------- | ----------- |
| `share(key, value)` / `share(object)` | method | Register controller-wide data merged into every render     | ✅ Confirmed |
| `render(res, viewName, data?, opts?)` | method | Safe passthrough to `res.render(...)`                      | ✅ Confirmed |
| `redirect(res, to)`                   | method | Safe passthrough to `res.redirect(...)`                    | ✅ Confirmed |
| `json(res, data)`                     | method | Safe passthrough to `res.json(...)`                        | ✅ Confirmed |
| `flashErrors(errors?)`                | method | Push validation/server errors into the store               | ✅ Confirmed |
| `flashOld(input?)`                    | method | Push old input into the store                              | ✅ Confirmed |
| `clearFlash()`                        | method | Clear flash errors and old input                           | ✅ Confirmed |
| `toast(message, type?, ttlMs?)`       | method | Push a notification through the store when supported       | ✅ Confirmed |
| `onCleanup(fn)`                       | method | Register route-disposal cleanup work for the active action | ✅ Confirmed |
| `signal`                              | getter | Expose the active action’s abort signal                    | ✅ Confirmed |
| `abort(status?, message?, payload?)`  | method | Build a `ControllerError` instance                         | ✅ Confirmed |
| `ctx(req?, res?, next?, extra?)`      | method | Build the full route context object                        | ✅ Confirmed |
| `onError(err, ctx)`                   | method | Default error logger + dev renderer + JSON fallback        | ✅ Confirmed |

> Note
> Some helpers are capability-based. They only do work when the injected `store` or `res` object exposes the method being used. `Controller.js` is intentionally flexible here.

---

# **3. `share()` — Controller-Wide Render Data**

## **3.1 What it does**

`share()` registers data that will be merged into **every** `res.render()` call executed during a wrapped controller action.

Internally, shared data is stored in `this._shared`. During action execution, the controller temporarily patches `res.render()` so that any later call receives:

```js
{ ...this._shared, ...(data || {}) }
```

That merge order matters:

### **Per-render data wins over shared data**

If both shared data and action-specific data contain the same key, the action-specific value overrides the shared one.

---

## **3.2 Signature**

```js
share(object)
share(key, value)
```

---

## **3.3 Parameters**

| Parameter | Type   | Required?              | Meaning                              | Notes                  |
| --------- | ------ | ---------------------- | ------------------------------------ | ---------------------- |
| `object`  | object | yes, in object form    | Shallowly merged into `this._shared` | Uses `Object.assign()` |
| `key`     | string | yes, in key/value form | Shared data key                      | Must be a string       |
| `value`   | any    | yes, in key/value form | Shared data value                    | Stored unchanged       |

---

## **3.4 Return value**

Returns the controller instance (`this`) for chaining.

---

## **3.5 Side effects**

* Mutates `this._shared`
* Affects every later `res.render()` call executed through the wrapped controller runtime

---

## **3.6 Throws**

Throws:

```txt
[Controller.share] use share(object) or share(key, value)
```

when called with an unsupported signature.

---

## **3.7 Runtime environment**

General JavaScript environment. It does not require a browser by itself. It becomes meaningful only when actions later call `res.render()`.

---

## **3.8 Example: object form**

```js
import Controller from "./Controller.js";

class DocsController extends Controller {
  boot() {
    this.share({
      appName: "RawNode Reactive",
      section: "docs",
    });
  }

  home(ctx) {
    return ctx.render("docs.home", {
      title: "Welcome",
    });
  }
}

const controller = new DocsController();

controller.home(
  { params: {}, query: {}, locals: {} },
  {
    render(view, data) {
      console.log(view);
      console.log(data);
    },
  }
);
```

### **Expected payload**

```js
{
  appName: "RawNode Reactive",
  section: "docs",
  title: "Welcome"
}
```

---

## **3.9 Example: key/value form and override precedence**

```js
import Controller from "./Controller.js";

class BlogController extends Controller {
  boot() {
    this.share("title", "Default Title");
    this.share("layout", "blog");
  }

  show(ctx) {
    return ctx.render("blog.show", {
      title: "Specific Post Title",
    });
  }
}

const controller = new BlogController();

controller.show(
  { params: {}, query: {}, locals: {} },
  {
    render(view, data) {
      console.log(data);
    },
  }
);
```

### **Expected result**

```js
{
  title: "Specific Post Title",
  layout: "blog"
}
```

`title` from the render call overrides the shared `title`.

---

## **3.10 Important behavior note**

`share()` performs a **shallow** merge, not a deep merge.

```js
this.share({ seo: { title: "Docs", robots: "index" } });
ctx.render("x", { seo: { title: "Home" } });
```

The final `seo` object will be `{ title: "Home" }`, not a deep merge that preserves `robots`.

> Warning
> Shared data is only auto-merged while a wrapped action is running, because that is when `res.render()` is temporarily patched.

---

# **4. Response Helpers: `render()`, `redirect()`, and `json()`**

These helpers are thin validation layers around response methods. They do not add extra rendering logic beyond checking that the needed response function exists.

---

## **4.1 `render(res, viewName, data = {}, opts = {})`**

### **Signature**

```js
render(res, viewName, data = {}, opts = {})
```

### **Parameters**

| Parameter  | Type   | Default | Meaning                                      | Notes                                               |
| ---------- | ------ | ------: | -------------------------------------------- | --------------------------------------------------- |
| `res`      | object |    none | Response object                              | Must expose `render()`                              |
| `viewName` | string |    none | View name or renderer-specific render target | Passed through unchanged                            |
| `data`     | object |    `{}` | Render payload                               | Merged with `share()` data during wrapped execution |
| `opts`     | object |    `{}` | Renderer-specific options                    | Forwarded unchanged                                 |

### **Opaque `opts` contract**

| Option  | Type | Default | Meaning                                      | Notes                                   |
| ------- | ---- | ------: | -------------------------------------------- | --------------------------------------- |
| any key | any  |     n/a | Passed to `res.render(viewName, data, opts)` | `Controller.js` does not inspect `opts` |

### **Return value**

Returns whatever `res.render(...)` returns.

### **Side effects**

None on its own. During wrapped action execution, the actual `res.render()` method may already be patched to merge shared data.

### **Throws**

Throws:

```txt
[Controller.render] res.render missing
```

when `res.render` is missing or not callable.

### **Runtime environment**

Any environment where a compatible `res.render()` exists.

---

## **4.2 `redirect(res, to)`**

### **Signature**

```js
redirect(res, to)
```

### **Parameters**

| Parameter | Type   | Required? | Meaning                               |
| --------- | ------ | --------- | ------------------------------------- |
| `res`     | object | yes       | Response object exposing `redirect()` |
| `to`      | string | yes       | Redirect target                       |

### **Return value**

Returns whatever `res.redirect(to)` returns.

### **Throws**

Throws:

```txt
[Controller.redirect] res.redirect missing
```

when `res.redirect` is missing or not callable.

### **Runtime environment**

Any environment where a compatible `res.redirect()` exists.

---

## **4.3 `json(res, data)`**

### **Signature**

```js
json(res, data)
```

### **Parameters**

| Parameter | Type   | Required? | Meaning                           |
| --------- | ------ | --------- | --------------------------------- |
| `res`     | object | yes       | Response object exposing `json()` |
| `data`    | any    | yes       | JSON payload                      |

### **Return value**

Returns whatever `res.json(data)` returns.

### **Throws**

Throws:

```txt
[Controller.json] res.json missing
```

when `res.json` is missing or not callable.

### **Runtime environment**

Any environment where a compatible `res.json()` exists.

---

## **4.4 Example: `this.render()` inside an Express-ish action**

```js
import Controller from "./Controller.js";

class AccountController extends Controller {
  settings(req, res, next) {
    return this.render(res, "account.settings", {
      title: "Settings",
    });
  }
}

const controller = new AccountController();

controller.settings(
  { params: {}, query: {}, locals: {} },
  {
    render(view, data, opts) {
      console.log(view, data, opts);
    },
  }
);
```

---

## **4.5 Example: `this.redirect()` and `this.json()`**

```js
import Controller from "./Controller.js";

class SessionController extends Controller {
  logout(ctx) {
    if (!ctx.locals.user) {
      return this.redirect(ctx.res, "/login");
    }

    return this.json(ctx.res, {
      ok: true,
      message: "Logged out",
    });
  }
}
```

---

## **4.6 Practical guidance**

| Helper                                     | Best when                                                                  |
| ------------------------------------------ | -------------------------------------------------------------------------- |
| `ctx.render(...)`                          | you are already writing `ctx`-style actions                                |
| `this.render(res, ...)`                    | you are in Express-ish code or helper methods                              |
| `ctx.redirect(...)` / `this.redirect(...)` | you want explicit redirect behavior instead of returning a redirect string |
| `ctx.json(...)` / `this.json(...)`         | you want explicit response handling                                        |

> Tip
> Returning a string from an action is also a redirect signal, but `redirect()` is clearer when you want response logic to be obvious in code review.

---

# **5. Store-Backed UI Helpers**

These helpers cooperate with the injected `store` when the relevant methods exist. They never force a particular Store implementation.

---

## **5.1 `flashErrors(errors = {})`**

### **Signature**

```js
flashErrors(errors = {})
```

### **Behavior**

If `this.store.setErrors` exists and is callable, it is invoked with `errors`.

### **Return value**

Returns the same `errors` object/value that was passed in.

### **Throws**

No explicit throws inside `Controller.js`.

### **Runtime environment**

Any environment with an optional compatible store.

---

## **5.2 `flashOld(input = {})`**

### **Signature**

```js
flashOld(input = {})
```

### **Behavior**

If `this.store.setOldInput` exists and is callable, it is invoked with `input`.

### **Return value**

Returns the same `input` object/value that was passed in.

### **Throws**

No explicit throws inside `Controller.js`.

---

## **5.3 `clearFlash()`**

### **Signature**

```js
clearFlash()
```

### **Behavior**

If `this.store.clearFlash` exists and is callable, it is invoked.

### **Return value**

`undefined`

### **Throws**

No explicit throws inside `Controller.js`.

---

## **5.4 `toast(message, type = "info", ttlMs)`**

### **Signature**

```js
toast(message, type = "info", ttlMs)
```

### **Parameters**

| Parameter | Type   |  Default | Meaning                     | Notes                               |
| --------- | ------ | -------: | --------------------------- | ----------------------------------- |
| `message` | any    |     none | Notification message        | Forwarded to the store              |
| `type`    | string | `"info"` | Notification type           | Used only by stores that support it |
| `ttlMs`   | number |     none | Notification lifetime in ms | Used only by stores that support it |

### **Behavior**

* If there is no `store`, it returns immediately
* If `store.addNotification` exists:

  * when `addNotification.length >= 2`, it calls `addNotification(message, type, ttlMs)`
  * otherwise it calls `addNotification(message)`
* if the store notification call throws, the controller catches it and logs a warning with `console.warn(...)`

### **Return value**

Returns whatever `store.addNotification(...)` returns, or `undefined`.

### **Throws**

No explicit throw escapes from `toast()` itself; store notification errors are caught and warned.

### **Runtime environment**

Any environment with an optional compatible store.

---

## **5.5 Example: form validation flow**

```js
import Controller from "./Controller.js";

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

    return ctx.json({
      ok: true,
      email: form.email,
    });
  }
}

const store = {
  setErrors(errors) {
    console.log("errors:", errors);
  },
  setOldInput(input) {
    console.log("old:", input);
  },
  clearFlash() {
    console.log("flash cleared");
  },
  addNotification(message) {
    console.log("toast:", message);
  },
  getAsSignals() {
    return this;
  },
};

const controller = new LoginController({ store });

controller.submit(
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
```

---

## **5.6 Example: direct controller calls outside `ctx`**

```js
import Controller from "./Controller.js";

class ProfileController extends Controller {}

const store = {
  setErrors(errors) {
    console.log("errors", errors);
  },
  setOldInput(input) {
    console.log("old input", input);
  },
  clearFlash() {
    console.log("cleared");
  },
  addNotification(message) {
    console.log("note", message);
  },
  getAsSignals() {
    return this;
  },
};

const controller = new ProfileController({ store });

controller.flashErrors({ name: "Required" });
controller.flashOld({ name: "" });
controller.toast("Saved");
controller.clearFlash();
```

---

## **5.7 Compatibility note with the provided Store**

In the `Store.js` source you provided, `addNotification(message)` accepts only a single `message` argument. That means the default framework Store currently ignores `type` and `ttlMs`, even though `Controller.toast()` is forward-compatible with richer stores.

> Note
> This is intentional backward compatibility in `Controller.js`, not a documentation guess.

---

# **6. Request-Scope Helpers**

These helpers work only in the context of an actively executing wrapped action.

---

## **6.1 `onCleanup(fn)`**

### **Signature**

```js
onCleanup(fn)
```

### **Behavior**

If `fn` is callable **and** there is an active action scope with a `cleanups` array, the function is pushed into that array.

If `fn` is not callable, or there is no active scope, the method does nothing.

### **Return value**

`undefined`

### **Side effects**

Mutates the current action’s cleanup registry.

### **Throws**

No explicit throws.

### **Runtime environment**

Any environment. The cleanup itself is later executed by the Router or outer caller when the returned disposer is run.

---

## **6.2 `signal` getter**

### **Signature**

```js
get signal()
```

### **Behavior**

Returns the current active scope’s `abortController.signal` when an `AbortController` exists for the active action. Otherwise returns `undefined`.

### **Return value**

`AbortSignal | undefined`

### **Runtime environment**

Environment-dependent. Requires `AbortController` support during action execution.

---

## **6.3 `abort(status = 500, message = "Aborted", payload = null)`**

### **Signature**

```js
abort(status = 500, message = "Aborted", payload = null)
```

### **Behavior**

Builds and returns a new `ControllerError`.

### **Return value**

`ControllerError`

### **Throws**

The method itself does **not** throw. It returns an error object for you to throw or return from your own code path.

### **Runtime environment**

General JavaScript environment.

---

## **6.4 Example: cleanup registration**

```js
import Controller from "./Controller.js";

class ClockController extends Controller {
  show(ctx) {
    const timer = setInterval(() => {
      console.log("tick");
    }, 1000);

    ctx.onCleanup(() => {
      clearInterval(timer);
      console.log("timer cleaned");
    });

    return ctx.json({ ok: true });
  }
}

const controller = new ClockController();

controller.show(
  { params: {}, query: {}, locals: {} },
  { json: console.log }
).then((dispose) => {
  if (typeof dispose === "function") {
    dispose();
  }
});
```

---

## **6.5 Example: `this.abort()` vs `ctx.abort()`**

```js
import Controller from "./Controller.js";

class DemoController extends Controller {
  fromController(ctx) {
    throw this.abort(404, "Not found");
  }

  fromContext(ctx) {
    ctx.abort(403, "Forbidden");
  }
}
```

### **Important difference**

| API               | Behavior                               |
| ----------------- | -------------------------------------- |
| `this.abort(...)` | returns a `ControllerError`            |
| `ctx.abort(...)`  | throws a `ControllerError` immediately |

That distinction is intentional and often useful.

> Warning
> `onCleanup()` only registers cleanup. It does **not** execute cleanup immediately. Cleanup runs later when the returned route disposer is called.

---

# **7. `ctx()` — The Route Context Builder**

`ctx()` is the controller’s most important helper. It lets the same controller support both:

* `show(ctx)` style actions
* `show(req, res, next)` style actions that still want higher-level helpers

---

## **7.1 Signature**

```js
ctx(req = null, res = null, next = null, extra = {})
```

---

## **7.2 Parameters**

| Parameter | Type              | Default | Meaning                  | Notes                                             |
| --------- | ----------------- | ------: | ------------------------ | ------------------------------------------------- |
| `req`     | object | `null`   |  `null` | Request object           | Falls back to active scope when omitted           |
| `res`     | object | `null`   |  `null` | Response object          | Falls back to active scope when omitted           |
| `next`    | function | `null` |  `null` | Next callback            | Falls back to active scope when omitted           |
| `extra`   | object            |    `{}` | Manual context overrides | Supports `action`, `startedAt`, `abortController` |

### **`extra` object options**

| Option            | Type            |                Default resolution | Meaning                           | Notes                                   |
| ----------------- | --------------- | --------------------------------: | --------------------------------- | --------------------------------------- |
| `action`          | any             |          `active?.action ?? null` | Action name                       | Stored as-is                            |
| `startedAt`       | number          |   `active?.startedAt ?? _nowMs()` | Start timestamp                   | Uses `performance.now()` when available |
| `abortController` | object | `null` | `active?.abortController ?? null` | Abort controller for this context | Used to derive `signal`                 |

---

## **7.3 Return value**

Returns a plain `ctx` object.

---

## **7.4 Runtime environment**

General JavaScript environment. Some individual helpers inside `ctx` depend on optional platform APIs or injected dependencies:

* `ctx.fetch(...)` requires global `fetch`
* `ctx.signal` depends on `AbortController`
* `ctx.route(...)` depends on an injected or global Router
* `ctx.resolveParam(...)` depends on `store.resolveParam`

---

## **7.5 Full `ctx` reference**

### **Core identity and timing**

| Field        | Type                  | Meaning                             |
| ------------ | --------------------- | ----------------------------------- |
| `controller` | `Controller` instance | Current controller instance         |
| `action`     | any                   | Current action name                 |
| `startedAt`  | number                | Start timestamp for the current run |

### **Request/response references**

| Field    | Type              | Meaning                                    |
| -------- | ----------------- | ------------------------------------------ |
| `req`    | object | `null`   | Current request                            |
| `res`    | object | `null`   | Current response                           |
| `next`   | function | `null` | Current next callback                      |
| `params` | object            | `req.params` or `{}`                       |
| `query`  | object            | `req.query` or `{}`                        |
| `locals` | object            | `req.locals`, else `res.locals`, else `{}` |

### **Store access**

| Field    | Type | Meaning                                |
| -------- | ---- | -------------------------------------- |
| `store`  | any  | Controller store                       |
| `$store` | any  | Signal-style store view when available |

### **Abortable async**

| Field             | Type                       | Meaning                                  |
| ----------------- | -------------------------- | ---------------------------------------- |
| `abortController` | object | `null`            | Active abort controller                  |
| `signal`          | `AbortSignal \| undefined` | Signal derived from the abort controller |

### **Response helpers**

| Method     | Signature                                | Meaning                         |
| ---------- | ---------------------------------------- | ------------------------------- |
| `render`   | `render(viewName, data = {}, opts = {})` | Calls `self.render(_res, ...)`  |
| `redirect` | `redirect(to)`                           | Calls `self.redirect(_res, to)` |
| `json`     | `json(data)`                             | Calls `self.json(_res, data)`   |

### **Routing helpers**

| Method          | Signature                            | Meaning                                                      |
| --------------- | ------------------------------------ | ------------------------------------------------------------ |
| `route`         | `route(name, params, query)`         | Uses `Router.route(...)` or `Router.url(...)` when available |
| `redirectRoute` | `redirectRoute(name, params, query)` | Resolves a route URL and redirects to it                     |

### **Store/UI helpers**

| Method        | Signature                              | Meaning                       |
| ------------- | -------------------------------------- | ----------------------------- |
| `flashErrors` | `flashErrors(errors = {})`             | Delegates to controller/store |
| `flashOld`    | `flashOld(input = {})`                 | Delegates to controller/store |
| `clearFlash`  | `clearFlash()`                         | Delegates to controller/store |
| `toast`       | `toast(message, type = "info", ttlMs)` | Delegates to controller/store |

### **Cleanup helpers**

| Method      | Signature       | Meaning                   |
| ----------- | --------------- | ------------------------- |
| `onCleanup` | `onCleanup(fn)` | Registers route cleanup   |
| `cleanup`   | `cleanup(fn)`   | Alias for `onCleanup(fn)` |

### **Error and async helpers**

| Method         | Signature                                                  | Meaning                                               |
| -------------- | ---------------------------------------------------------- | ----------------------------------------------------- |
| `abort`        | `abort(status = 500, message = "Aborted", payload = null)` | Throws `ControllerError` immediately                  |
| `fetch`        | `fetch(input, init = {})`                                  | Calls global `fetch`, injecting `signal` if needed    |
| `resolveParam` | `resolveParam(nameOrAlias, raw, opts = {})`                | Delegates to `store.resolveParam(...)` when supported |

---

## **7.6 Important behavioral details**

### **`params`, `query`, and `locals` are raw references**

These are not clones. They are direct references to the underlying request/response objects, or fresh empty objects when missing.

### **`locals` precedence**

`ctx.locals` uses:

1. `req.locals`
2. otherwise `res.locals`
3. otherwise `{}`

### **Route helper lookup order**

`ctx.route(...)` looks for a Router in this order:

1. `this.router`
2. `this.Router`
3. `globalThis.Router` (or `window` fallback)

It uses `Router.route(...)` if available, otherwise `Router.url(...)`. If neither exists, it returns `""`.

### **`redirectRoute(...)` can redirect to an empty string**

Because `ctx.route(...)` returns `""` when no Router is available, `ctx.redirectRoute(...)` can end up doing `redirect("")` if you call it without a compatible Router present.

### **`ctx.fetch(...)` signal injection**

`ctx.fetch(input, init)`:

* throws if global `fetch` is unavailable
* shallow-clones `init`
* injects `ctx.signal` only when:

  * a signal exists, and
  * `init.signal` was not already set

It does not add retries, timeouts, JSON parsing, or response validation.

### **`ctx.resolveParam(...)` compatibility behavior**

If `store.resolveParam` does not exist, `ctx.resolveParam(...)` simply returns the raw value unchanged.

If it does exist, the controller tries to support two store signatures:

```js
resolveParam(name, raw)
resolveParam(name, raw, ctx)
```

It decides between them using `store.resolveParam.length >= 3`.

---

## **7.7 Important compatibility note with the provided Store**

The provided `Store.js` defines:

```js
async resolveParam(name, raw, ctx = {})
```

Because JavaScript function length ignores parameters after the first defaulted parameter, this method reports a length of `2`, not `3`.

That means:

### **With the provided Store implementation, `ctx.resolveParam(...)` will call:**

```js
store.resolveParam(nameOrAlias, raw)
```

### **It will not forward `{ req, res, ...opts }` through the controller helper.**

This is a subtle but real consequence of the current source code. If you want `ctx.resolveParam(...)` to forward contextual data through this controller helper, your injected store method must advertise at least three non-defaulted parameters.

---

## **7.8 `extendCtx(ctx)` extension point**

If the controller defines `extendCtx(ctx)`, `ctx()` calls it in a `try/catch`. Any thrown error is swallowed and logged with `console.warn(...)`.

That means `extendCtx()` is a **safe extension point**, not a fatal hook.

### **Practical example**

```js
import Controller from "./Controller.js";

class BaseController extends Controller {
  extendCtx(ctx) {
    ctx.isAdmin = !!ctx.locals.user?.isAdmin;
  }
}

class AdminController extends BaseController {
  dashboard(ctx) {
    return ctx.json({
      isAdmin: ctx.isAdmin,
    });
  }
}
```

---

## **7.9 Example: explicit `ctx()` inside an Express-ish action**

```js
import Controller from "./Controller.js";

class ReportsController extends Controller {
  index(req, res, next) {
    const ctx = this.ctx(req, res, next);

    if (!ctx.locals.user) {
      return ctx.redirect("/login");
    }

    return ctx.render("reports.index", {
      title: "Reports",
    });
  }
}
```

---

## **7.10 Example: standalone context construction**

```js
import Controller from "./Controller.js";

class DemoController extends Controller {}

const controller = new DemoController();

const ctx = controller.ctx(
  { params: { slug: "a" }, query: { page: "2" }, locals: {} },
  { json: console.log },
  null,
  { action: "manualPreview" }
);

console.log(ctx.action);      // "manualPreview"
console.log(ctx.params.slug); // "a"
console.log(ctx.query.page);  // "2"
```

> Tip
> `ctx()` is not limited to the action wrapper. You can build a route context manually whenever that shape helps your code.

---

# **8. `onError(err, ctx)` — Default Error Handling**

`onError()` is the controller’s default failure surface. It is public, async, and overrideable.

---

## **8.1 Signature**

```js
async onError(err, ctx)
```

---

## **8.2 What it does by default**

The default implementation follows this sequence:

1. log the error with `console.error(...)`
2. if there is no `res`, return `false`
3. if `devErrors` is truthy and `res.render()` exists:

   * try custom `devErrorView` handling
   * otherwise render the built-in inline debug panel
4. if dev rendering is unavailable or fails, and `res.json()` exists:

   * return a structured JSON error payload
5. otherwise return `false`

The wrapped action interprets the result like this:

| `onError()` result | Meaning                                         |
| ------------------ | ----------------------------------------------- |
| `true`             | error handled; wrapper returns cleanup disposer |
| anything else      | wrapper rethrows the original error             |

---

## **8.3 Signature details**

| Parameter | Type   | Required? | Meaning               |
| --------- | ------ | --------- | --------------------- |
| `err`     | any    | yes       | The thrown error      |
| `ctx`     | object | yes       | Current route context |

---

## **8.4 Return value**

`Promise<boolean | any>`, but in practice the default implementation uses:

* `true` → handled
* `false` → not handled

---

## **8.5 Runtime environment**

Any environment with optional response helpers. Dev HTML rendering becomes meaningful only when `res.render()` exists and your response layer supports inline template rendering from strings.

---

## **8.6 Default JSON fallback shape**

When `res.json()` exists and dev rendering does not handle the error, the controller sends:

```js
{
  ok: false,
  error: {
    name: err?.name || "Error",
    message: err?.message || String(err),
    status: err?.status || 500,
    payload: err?.payload || null,
  },
}
```

This is the module’s default machine-friendly error response.

---

## **8.7 `devErrorView` modes**

`onError()` supports three dev rendering modes.

### **Mode A — `devErrorView` is a function**

The function is called as:

```js
await this.devErrorView(err, ctx)
```

Supported return shapes:

| Function result  | Behavior                                                         |   |                    |
| ---------------- | ---------------------------------------------------------------- | - | ------------------ |
| `{ view, data }` | `res.render(view, data                                           |   | {})`, then handled |
| `string`         | `res.render(string)`, then handled                               |   |                    |
| anything else    | ignored; controller falls through to the next dev error strategy |   |                    |

### **Mode B — `devErrorView` is a string**

The controller does:

```js
res.render(this.devErrorView, {
  error: err,
  status: err?.status || 500,
  message: err?.message || String(err),
  action: ctx?.action,
});
```

and treats the error as handled.

### **Mode C — no usable custom renderer**

The controller builds an inline HTML panel and calls:

```js
res.render(html)
```

The panel includes:

* action name
* status
* error name
* message
* stack trace when present

The implementation escapes those values before inserting them into the inline HTML string.

---

## **8.8 Example: custom view name**

```js
import Controller from "./Controller.js";

class DocsController extends Controller {
  constructor(deps) {
    super({
      ...deps,
      devErrors: true,
      devErrorView: "errors.controller-debug",
    });
  }

  show(ctx) {
    ctx.abort(404, "Document not found");
  }
}
```

When `res.render()` exists, the controller will render:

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

## **8.9 Example: custom function renderer**

```js
import Controller from "./Controller.js";

class ApiController extends Controller {
  constructor(deps) {
    super({
      ...deps,
      devErrors: true,
      devErrorView: async (err, ctx) => {
        return {
          view: "errors.api-debug",
          data: {
            action: ctx.action,
            status: err.status || 500,
            message: err.message || String(err),
          },
        };
      },
    });
  }

  index(ctx) {
    ctx.abort(500, "Boom");
  }
}
```

---

## **8.10 Example: override `onError()` in a subclass**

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
```

This is the correct pattern when you want custom controller-level error policy but still want the default fallback behavior for everything else.

---

## **8.11 Important behavior notes**

### **Dev rendering failures are softened**

If the dev rendering branch itself throws, the controller catches that failure, logs a warning, and then continues toward JSON fallback if possible.

### **No `res` means “not handled”**

If `ctx.res` is missing, `onError()` returns `false`.

### **The controller assumes inline string rendering support**

The built-in dev panel passes raw HTML to `res.render(html)`. The source comment explicitly assumes the response renderer treats strings containing `<` as inline templates rather than view names.

> Warning
> That inline-render behavior is not created by `Controller.js`. It is expected from the response layer you are using with it.

---

# **9. Practical Edge Cases & Gotchas**

## **9.1 `share()` is shallow**

Nested objects are replaced, not deep-merged.

## **9.2 Per-render data overrides shared keys**

Because the merge order is `{ ...shared, ...data }`, render-time keys always win.

## **9.3 `ctx.abort()` throws, `this.abort()` does not**

This is one of the easiest distinctions to forget.

## **9.4 `toast()` may ignore `type` and `ttlMs`**

The helper supports richer stores, but the provided default Store currently accepts only `message`.

## **9.5 `ctx.route()` can quietly return `""`**

That can make `ctx.redirectRoute(...)` redirect to an empty string when Router integration is missing.

## **9.6 `ctx.resolveParam(...)` does not always forward context**

With the provided `Store.js`, the helper chooses the 2-argument call path because of the method’s advertised function length.

## **9.7 `onCleanup()` needs an active wrapped action**

Calling it outside a running wrapped action does nothing.

## **9.8 `onError()` only handles errors when it returns `true`**

If your override forgets to return `true` after handling a failure, the wrapper will still rethrow the original error.

---

# **10. Summary**

This chapter completes the second half of the public API reference for `Controller.js`.

You now have the exact behavior for:

* shared render data via `share()`
* safe response passthrough helpers
* store-backed flash and toast helpers
* request-scoped cleanup and abort helpers
* the full `ctx()` object, including routing and param-resolution helpers
* the default `onError()` pipeline and its override points

At this point, the full public controller surface is documented.

Chapter 6 will move from raw API reference into **configuration and options deep dive** — especially dependency injection choices, `devErrors`, `devErrorView`, store integration modes, Router lookup strategies, and recommended production vs development controller setups.

---

Reply: “Begin Chapter 6” to continue.
