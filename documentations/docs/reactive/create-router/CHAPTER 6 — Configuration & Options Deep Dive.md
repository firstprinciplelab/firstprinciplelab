# **RawNode Reactive — createRouter.js Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Purpose**

This chapter is a **deep dive into `createRouter(userRoutes, opts)` configuration**—what each option does, how defaults behave, and how the options interact (especially the **RawPress “server-driven SPA” mode**).

Everything here is grounded in the current implementation in `createRouter.js`, plus supporting router internals like `history.js`, `matcher.js`, and `prefetch.js`. 

---

# **2. Router Options (`opts`) — Complete Reference**

All options are optional. If you pass nothing, the router uses sane defaults. 

## **2.1 `opts` Table**

| Option              | Type                                       |       Default | Meaning                                                               | Notes                                                                                              |
| ------------------- | ------------------------------------------ | ------------: | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `base`              | `string`                                   |          `""` | Path prefix stripped off **before matching routes**.                  | Trailing `/` is removed (except root). Does **not** automatically prefix outgoing navigations. ✅   |
| `mode`              | `"history" \| "hash"`                      |   `"history"` | History mode uses `pushState`. Hash mode uses `location.hash`.        | Used by `createHistory`. ✅                                                                         |
| `hashFallback`      | `boolean`                                  |        `true` | If History API isn’t available, fall back to hash mode.               | Enabled unless explicitly set to `false`. ✅                                                        |
| `outlet`            | `Element \| string`                        |          auto | Where client-route VDOM mounts (and may also be used by `serverSpa`). | Falls back to `document.getElementById(outletId)` if not set. ✅                                    |
| `outletId`          | `string`                                   |   `"__app__"` | Fallback element id if `outlet` isn’t provided.                       | Used in both client-mounting and serverSpa outlet resolution. ✅                                    |
| `scrollRestoration` | `"auto" \| "manual" \| function`           |      `"auto"` | Controls scroll behavior after navigation.                            | Function form gets `(to, from, { kind })`. ✅                                                       |
| `schedule`          | `"microtask" \| "raf" \| "idle" \| string` | `"microtask"` | Cooperative scheduling mode for yielding between heavy steps.         | Affects loader yielding and is also passed to serverSpa morph. ✅                                   |
| `budgetMs`          | `number`                                   |           `7` | Budget used when `schedule: "idle"` (idle callback timeout clamp).    | Clamped to `[4..50]` for idle scheduling. ✅                                                        |
| `serverSpa`         | `object \| null`                           |        `null` | Enables “server-driven SPA mode” (RawPress integration).              | If provided (even `{}`), it’s enabled unless `enabled: false`. ✅                                   |

---

# **3. `base` — Subdirectory Deployments & Matching Semantics**

## **3.1 What `base` actually does**

`base` is normalized via `normalizeBase()`—it removes a trailing slash (except if the base is just `/`). 

That normalized base is then used to **strip a prefix off incoming paths before route matching**:

* If `pathname.startsWith(base)`, the router matches against `pathname.slice(base.length)` (or `"/"`).
* Otherwise it matches against the raw pathname. 

## **3.2 Critical gotcha: `base` does not prefix outgoing navigations**

The router passes your navigation target directly into the history writer:

* `hist.write(path, ...)` uses that string as-is (either to `pushState/replaceState` or to `location.hash`).  

So: **`base` affects matching, not URL construction.**

If your app is deployed at `/app`, you generally want your links and `navigate()` calls to target `/app/...` in the browser bar (unless you intentionally have server rewrites to map `/...` back to the SPA).

### Example: app hosted at `/app`

```js
import { createRouter } from "./router/createRouter.js";

const router = createRouter(routes, {
  base: "/app",          // matching strips "/app"
  mode: "history",
});

// When navigating, still include "/app" in the browser URL:
router.navigate("/app/dashboard");
router.start();
```

✅ Matching behavior is base-stripped; ✅ outgoing URL strings are not auto-prefixed.  

---

# **4. History vs Hash Mode (`mode`, `hashFallback`)**

## **4.1 How the router chooses hash vs history**

`createHistory({ mode, hashFallback, ... })` computes whether it will use hash URLs:

* `mode === "hash"` forces hash mode.
* Otherwise, if History API isn’t supported and `hashFallback` is true, it uses hash mode. 

`createRouter` wires these defaults as:

* `mode: opts.mode || "history"`
* `hashFallback: opts.hashFallback !== false` 

## **4.2 State keys (`__rnr_key`) and the “hash mode” limitation**

In History mode, the history writer injects a `__rnr_key` into `history.state` (used later for scroll restoration). 

In hash mode, the implementation notes that **hash writes do not set `history.state`** (and that a separate map would be needed). 

Practical implication:

* **History mode** supports robust per-entry state keys (better scroll restoration).
* **Hash mode** may limit state-based features depending on environment/browser.

---

# **5. Outlet Configuration (`outlet`, `outletId`)**

## **5.1 Client-route mounting outlet

When a **client route matches**, the router mounts your rendered chain into:

* `opts.outlet`, or
* `document.getElementById(opts.outletId || "__app__")` 

If an existing mount exists, it unmounts first, then mounts the new `RouteView`. 

### Example: using a selector (common)

```html
<div id="app"></div>
```

```js
const router = createRouter(routes, { outlet: "#app" });
router.start();
```

## **5.2 ServerSpa outlet resolution is slightly different**

When serverSpa is active, the router finds the outlet by:

1. `serverSpa.outlet` if provided (Element or selector string),
2. else `opts.outlet`,
3. else `document.getElementById(opts.outletId || "__app__")`. 

That behavior is encapsulated in `_resolveServerSpaOutlet()`. 

---

# **6. Cooperative Scheduling (`schedule`, `budgetMs`)**

The router uses a tiny cooperative scheduler (`scheduleSlice`) to yield control back to the browser between heavy operations. 

## **6.1 Supported scheduling modes**

| `schedule` value        | Behavior                                            |
| ----------------------- | --------------------------------------------------- |
| `"microtask"` (default) | `Promise.resolve().then(fn)`                        |
| `"raf"`                 | `requestAnimationFrame(fn)` if available            |
| `"idle"`                | `requestIdleCallback(fn, { timeout })` if available |
| anything else           | treated like microtask                              |

✅ This is directly implemented by `scheduleSlice(mode, budgetMs, fn)`. 

## **6.2 Where scheduling is used**

### A) Between route loaders

`runLoaders()` yields before executing each loader:

```js
await new Promise((r) => scheduleSlice(schedule, budgetMs, r));
```

✅ This keeps long loader sequences from freezing the main thread. 

### B) In serverSpa morphing

When the Live DOM adapter is available, the router calls:

* `adapter.morph(outletEl, wrap, { schedule, ctx, morph: { childrenOnly: true } })`  

So your `schedule` choice can also affect serverSpa DOM updates.

## **6.3 `budgetMs` specifics

`budgetMs` only matters when `schedule === "idle"`:

* It clamps `timeout` to `min(50, max(4, budgetMs))`. 

### Recommended presets

* **Default**: `schedule: "microtask"` (good general-purpose)
* **Animation-heavy UI**: `schedule: "raf"`
* **Background-ish work**: `schedule: "idle", budgetMs: 10`

---

# **7. Scroll Restoration (`scrollRestoration`)**

The router has an internal scroll store:

* `saveScroll(key)` stores `{x,y}` from `document.scrollingElement`.
* `restoreScroll(policy, to, from, kind)` restores based on the policy and navigation kind. 

## **7.1 Policy modes**

### `"auto"` (default)

* On `"popstate"`: if `from.state.__rnr_key` exists and is in the store, it scrolls back to that saved `{x,y}`. 
* Otherwise: if `to.path` contains `#hash`, it tries `getElementById(hash)` or `[name="hash"]`. 
* Else it scrolls to top (implementation continues after the shown snippet). 

### `"manual"`

* Router performs **no scroll restoration**. 

### Custom function

If `scrollRestoration` is a function, it is called as:

```js
policy(to, from, { kind })
```

and the router does nothing else. 

### Example: custom scroll policy

```js
const router = createRouter(routes, {
  scrollRestoration(to, from, { kind }) {
    // Example: only restore on back/forward, otherwise keep current scroll
    if (kind !== "popstate") return;
    // (If you want a full custom system, you'd store/restore your own positions here.)
  },
});
```

## **7.2 How scroll keys are generated**

* `createHistory.write()` injects a `__rnr_key` into `history.state` (or preserves an existing one). 
* `createRouter.internalNavigate()` tries to carry forward the current key when replacing. 

---

# **8. `serverSpa` — RawPress “Server-Driven SPA” Mode**

This is the biggest configuration surface in the router.

## **8.1 What “serverSpa” means

If `serverSpa` is enabled:

* When **no client route matches**, the router can fetch server-rendered markup and morph it into the outlet. 
* There is also a runtime escape hatch: navigation can request `forceServerSpa` to bypass client routing (used internally). 

Enabling rule:

* `serverSpaEnabled = !!(serverSpa && serverSpa.enabled !== false)`
* i.e. passing `serverSpa: {}` enables it by default.  

## **8.2 `serverSpa` options table

| Option               | Type                |                   Default | Meaning                                              | Notes                                                                  |
| -------------------- | ------------------- | ------------------------: | ---------------------------------------------------- | ---------------------------------------------------------------------- |
| `enabled`            | `boolean`           | `true` (if object exists) | Turns serverSpa on/off.                              | Only disabled if explicitly `false`. ✅                                 |
| `header`             | `string`            |        `"X-RawPress-SPA"` | Request header sent to server on SPA fetch.          | Used as `[serverSpaHeader]: "1"`. ✅                                    |
| `queryParam`         | `string`            |        `"__raw_spa_mode"` | Query param appended to **fetch request only**.      | URL bar stays clean. ✅                                                 |
| `stateId`            | `string`            |     `"__RAWNODE_STATE__"` | Element id to read JSON SSR state from.              | JSON is parsed and merged into globals. ✅                              |
| `fetchOnStart`       | `boolean`           |                   `false` | Whether to refetch on initial `start()`.             | Default is “don’t refetch server-rendered first paint”. ✅              |
| `captureLinks`       | `boolean`           |                    `true` | Whether `start()` installs click-capture navigation. | Only used if `serverSpaEnabled`. ✅                                     |
| `fallbackHardReload` | `boolean`           |                    `true` | If fetch/morph fails, do `location.href = url.href`. | Safer than leaving a broken UI. ✅                                      |
| `outlet`             | `Element \| string` |                  inherits | Outlet override for serverSpa morphing.              | Used by `_resolveServerSpaOutlet()`. ✅                                 |
| `driveRoot`          | `Element \| string` |                `document` | Root element for click capture.                      | Uses capture phase (`addEventListener(..., true)`). ✅                  |
| `extract`            | `string`            |                    `null` | Selector to extract outlet content from full HTML.   | If missing, falls back to `serverSpa.outlet` selector or outlet id. ✅  |
| `afterApply`         | `function`          |                      none | Hook after DOM commit (client route or serverSpa).   | Great for re-hydration / controller mount. ✅                           |

## **8.3 What the serverSpa request looks like**

When serverSpa fetches, it:

1. Clones the URL (`new URL(url.href)`),
2. sets `req.searchParams.set(serverSpaQueryParam, "1")` **only on the request**, 
3. fetches with:

   * `credentials: "same-origin"`
   * headers: `X-RawPress-SPA: "1"`, `X-Requested-With: "XMLHttpRequest"`, `Accept: "text/html"`
   * `signal` from an `AbortController` (if available). 

This design is intentional: the server can detect SPA fetches and return partial markup, while the browser URL stays unchanged.

## **8.4 What the fetched HTML must contain**

The router parses the returned HTML into a `<template>` and then:

### A) Optional “head template” hook

If the fetched HTML contains:

```html
<template id="__RAWPRESS_SPA_HEAD__">
  <title>New Title</title>
  <link rel="stylesheet" href="...">
  <style>...</style>
</template>
```

The router will:

* Remove previously injected nodes marked with `data-rawpress-spa-head`,
* Apply `<title>` if present,
* Append `link`/`style` into `<head>` and mark them with `data-rawpress-spa-head="1"`,
* Remove the template.  

### B) JSON state payload (optional but recommended)

It looks for an element with id `serverSpaStateId` (default `__RAWNODE_STATE__`) and parses its `textContent` as JSON. 

That parsed object is merged into globals:

* `state.ctx` merges into `globalThis.__RAW_STATE__`
* the whole payload merges into `globalThis.__RAWNODE_STATE__` 

### C) Scripts are stripped

After state extraction, it removes all `<script>` tags from the fragment to keep serverSpa markup “markup-only”.  

> **Note:** This is not a security sandbox—just a pragmatic “don’t execute server-returned scripts during morph” behavior.

## **8.5 Morphing behavior (and extraction for full documents)**

After parsing, serverSpa:

1. Resolves `outletEl` (and hard reloads if missing when fallback is enabled). 
2. Loads a “Live DOM adapter” if available (dynamic import), otherwise continues without it. 
3. Prepares a wrapper element matching `outletEl.tagName` for stability. 
4. Chooses the “source root” for content:

   * `serverSpa.extract` selector, else
   * `serverSpa.outlet` selector (if it’s a string), else
   * element with the same id as the outlet. 
5. Then:

   * If a source root is found, it moves **children** into the wrapper
   * Otherwise, it treats the response as a “SPA partial” and uses all template content. 
6. Finally, it morphs (preferred) or `replaceChildren` (fallback).  

## **8.6 `afterApply` hook: where to put your hydration / controller logic**

After commit, if `serverSpa.afterApply` is defined, it is called with a payload including:

* `outlet`
* `ctx` (from `__RAW_STATE__`)
* `state` (from `__RAWNODE_STATE__`)
* `to`, `from`
* `url`, `pathname`, `query`
* `navKind` 

It runs:

* after serverSpa DOM morph commits, **and**
* after normal client-route mounts (same hook shape). 

### Example: serverSpa config with `afterApply`

```js
const router = createRouter(routes, {
  outlet: "#app",
  serverSpa: {
    // enabled: true,               // default if object exists
    // header: "X-RawPress-SPA",    // default
    // queryParam: "__raw_spa_mode",// default
    // stateId: "__RAWNODE_STATE__",// default

    captureLinks: true,
    fetchOnStart: false,
    fallbackHardReload: true,

    afterApply({ outlet, ctx, state, to, from, navKind }) {
      // Example: re-run bindings on server-rendered markup
      // hydrateBindings(outlet, ctx, state);

      // Example: analytics
      // trackPageView(to.path, { navKind });
    },
  },
});

router.start();
```

## **8.7 Link capture (`captureLinks`) and opt-out attributes**

If enabled, `start()` installs a **capturing** click listener. 

It ignores clicks when:

* not left-click, modifier keys pressed, `download` attribute, `target` not `_self`,
* `data-no-spa` or `data-no-reactive` is present,
* cross-origin,
* WordPress admin/auth routes (`/wp-admin`, `/wp-login`),
* hash-only navigation on the same page (browser handles scrolling).  

To force a normal hard navigation:

```html
<a href="/somewhere" data-no-spa>Go (hard load)</a>
```

---

# **9. Prefetch (`createPrefetch`) and Schedule Pass-through**

The router creates a SWR/prefetch helper by calling `createPrefetch({ resolve, parseQuery, runLoaders, schedule })`. 

In `prefetch.js`, `schedule` is accepted in the factory signature, but the main logic is driven by `runLoaders()` (which already yields using `scheduleSlice`).  

---

# **10. Practical Configuration Presets**

## **10.1 Default SPA (minimal)**

```js
const router = createRouter(routes);
router.start();
```

Uses:

* `mode: "history"`
* `hashFallback: true`
* outlet: `#__app__`
* `schedule: "microtask"`
* no serverSpa.  

## **10.2 Static hosting friendly**

```js
const router = createRouter(routes, { mode: "hash" });
router.start();
```

(Useful when you can’t configure server rewrites.)

## **10.3 RawPress hybrid (client routes + server fallback)**

```js
const router = createRouter(routes, {
  outletId: "app",
  serverSpa: {
    captureLinks: true,
    fallbackHardReload: true,
  },
});
router.start();
```

This lets:

* matched client routes render normally,
* unknown paths fetch/morph server markup.

---

# **11. Gotchas & Version-Accurate Notes**

## **11.1 Hash fragments are included in route `path`**

The router constructs:

* `pathname = url.pathname + (url.hash || "")` 

That means `to.path` includes `#fragment`, which is how the scroll manager finds anchors (`to.path.split("#")[1]`). 

If your route matching should ignore hashes, design your links so hash-only changes are handled by the browser (which the serverSpa drive intentionally allows). 

## **11.2 serverSpa “fetch on start” defaults to off**

On initial `router.start()`, serverSpa **does not refetch** what the server already rendered unless `fetchOnStart: true`. 

---

# **12. Chapter Summary**

In this router:

* **`base`** is a **matching prefix** (not a navigation-prefix).
* **`mode` + `hashFallback`** choose history vs hash behavior.
* **`outlet/outletId`** control where client routes mount and where serverSpa morphs.
* **`schedule/budgetMs`** provide cooperative yielding between loaders and potentially during serverSpa morphs.
* **`scrollRestoration`** supports auto/manual/custom scroll management.
* **`serverSpa`** enables a hybrid model where unknown routes (or forced navigations) fetch server HTML and morph it into the SPA outlet, with a strong hook (`afterApply`) for re-hydration/controller wiring.

---

Reply: **“Begin Chapter 7”** to continue.
