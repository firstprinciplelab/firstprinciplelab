# **RawNode Reactive — createRouter.js Documentation**

## **CHAPTER 2 — When to Use createRouter (and When Not To)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is a **decision guide**.

You’ll learn:

* **When `createRouter()` is the right tool** in RawNode Reactive
* **When it’s the wrong tool** (and what will break / feel painful)
* How to choose between:

  * **Client-driven SPA routing**
  * **Server-driven SPA mode** (`serverSpa`)
  * A **hybrid** approach

> Note
> This chapter stays **high-level by design**. The internal algorithm, full API surface, and option-by-option reference come in later chapters.

---

# **2. When You Should Use createRouter**

`createRouter()` is a **browser router with reactive state**, built for RawNode Reactive’s “DOM-first + fine-grained reactivity” approach.

Use it when you want:

---

## **2.1 SPA navigation with nested layouts (no virtual DOM)** ✅ Confirmed

If your routes naturally form a tree like:

* `/` → App layout
* `/account` → Account layout
* `/account/settings` → Settings page

`createRouter()` resolves a **chain** (parent → child) and renders layouts/components from that chain.

What the code supports:

* Nested route definitions (`children`)
* Layout components (`layout`)
* Leaf components (`component`)
* Per-record error boundary (`error`) used if the component throws

---

## **2.2 Route-level data loading (with cancellation)** ✅ Confirmed

Each route record may define a `load()` function.

On navigation, loaders run:

* **In chain order**
* **One at a time**
* With cooperative yielding between loaders (`scheduleSlice()`)

Each loader receives:

* `params`
* `query`
* `signal` (AbortSignal when AbortController exists)

This is ideal for:

* “Fetch before render” route workflows
* Simple SSR-ish patterns on the client (resolve data, then mount)

---

## **2.3 Navigation guards (global + per-route)** ✅ Confirmed

Use `createRouter()` if you need guard hooks like:

* auth gates
* role checks
* unsaved changes prompts
* redirect-on-condition rules

Supported guard layers:

* Global:

  * `beforeEach`
  * `beforeResolve`
  * `afterEach`
* Per-route-record:

  * `beforeEnter`
  * `beforeLeave`

Guard return semantics are simple and powerful:

* `false` cancels
* a `string` redirects
* `{ redirect: string, replace?: boolean }` redirects with replace control

---

## **2.4 Prefetching + SWR-ish reuse for “fast next click”** ✅ Confirmed

If you want:

* “prefetch this route’s loaders”
* “reuse prefetched data if still fresh”
* “avoid re-running loaders on immediate navigation”

`createRouter()` wires a prefetch subsystem that can:

* prefetch loaders for a path
* cache results briefly (TTL)
* reuse cached loader output **when the matched chain is the same**

This fits:

* hover-to-prefetch navigation
* “view list → view detail” patterns
* latency-sensitive flows

---

## **2.5 Scroll restoration that feels native** ✅ Confirmed

If you want native-like UX:

* back/forward restores scroll
* new navigations scroll to top
* `#hash` anchors scroll into view
* custom policy allowed

`createRouter()` includes a built-in scroll store keyed by history state.

---

## **2.6 RawPress / WordPress-style server-driven SPA mode** 🧪 Optional / integration feature

If your app is primarily server-rendered (RawPress / RawNode View style), but you still want SPA-like transitions, `createRouter()` can run in **server-driven SPA mode**:

* If no client route matches, it can:

  * fetch HTML for the target URL with a special query param + header
  * extract JSON state from a non-executing `<script type="application/json">`
  * strip `<script>` tags from the fragment
  * morph the outlet DOM using a Live DOM adapter (if available)
  * optionally run a post-apply hook (`serverSpa.afterApply`) to re-hydrate bindings

This is the “SDSPA” (Server-Driven SPA) path:

* Client router when possible
* Server morph fallback when needed

---

# **3. When You Should NOT Use createRouter**

This section calls out **hard mismatches** between what you need and what the module is built to do.

---

## **3.1 You need SSR execution of the router itself** ✅ Confirmed

This module is **browser-first**:

* uses `window`, `document`, `location`, `history`
* uses DOM APIs for rendering/mounting
* uses `fetch` and `AbortController` in multiple paths

If you need to run routing logic on the server:

* Don’t use `createRouter()` directly server-side.
* Use it only during client hydration / client runtime.

> Warning
> `getRouterSnapshot()` / `restoreRouterState()` only manage module-level snapshot variables. They do **not** make the router SSR-executable by themselves.

---

## **3.2 You want a “string template router” or virtual-DOM router** ✅ Confirmed

Your route components must ultimately produce **real DOM Nodes**.

In `renderChain()`:

* If a component returns something that is not a DOM node, the router falls back to an **empty text node**.
* If a component returns a Promise, it is awaited, and must resolve to a DOM node.

> Warning
> Returning `"hello"` (a string) does **not** render `"hello"`.
> It becomes an empty text node fallback. Your components must return DOM nodes.

This router is built for RawNode Reactive’s DOM-first rendering primitives (like `mount()`).

---

## **3.3 You need advanced router features not present in the code** ✅ Confirmed

`createRouter()` is intentionally compact.

It does **not** expose (in this module) features such as:

* named routes
* route generation helpers (`toRoute({ name, params })`)
* dynamic route registration after creation
* route meta systems
* sophisticated transition orchestration or suspense primitives

If those are requirements, you’ll either:

* compose them around this router, or
* choose a router that explicitly provides them.

---

## **3.4 You rely heavily on hash-based routing** ⚠️ Needs verification in your app, but mismatch is visible in code

The history driver supports `mode: "hash"`, but `createRouter()` currently calls navigation resolution using `location.href` and then derives the match input as:

* `url.pathname + url.hash`

In hash mode, `url.pathname` is typically `/` and `url.hash` holds the app route (like `#/users`), which produces match strings like:

* `"/#/users"`

Unless your route definitions are designed to match that shape, routes may fail to resolve.

Practical guidance:

* Prefer `mode: "history"` unless you have a specific reason.
* If you must use hash URLs, test matching thoroughly in your environment.

---

# **4. Decision Matrix**

Use this quick matrix to pick the right configuration strategy.

| Scenario                                                   | Use createRouter? | Suggested Approach                                                  | Why                                                                   |
| ---------------------------------------------------------- | ----------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Pure SPA app (client owns all routes)                      | ✅ Yes             | Define full route table, `mode: "history"`                          | You get nested layouts, loaders, guards, prefetch, scroll restoration |
| “Hybrid” app (some routes are client, most are server)     | ✅ Yes             | Enable `serverSpa`, define only “interactive islands” routes        | Client handles known pages, server morph covers the rest              |
| WordPress/RawPress site wanting SPA feel                   | ✅ Yes             | `serverSpa.enabled`, `serverSpa.captureLinks`                       | Router becomes a link interceptor + outlet morph engine               |
| You need SSR route matching + server-side route resolution | ❌ No              | Use server router for SSR; mount client router only after hydration | This module assumes DOM + browser APIs                                |
| You need named routes and route generation helpers         | ⚠️ Depends        | Wrap createRouter with your own name → path map                     | Not included in this module’s API                                     |
| You need hash routing to work out-of-box                   | ⚠️ Depends        | Prefer history mode; validate hash mode carefully                   | Matching uses `pathname + hash`, which is atypical for hash routers   |

---

# **5. Common Anti-Patterns & “Gotchas” (Read Before Shipping)**

These are issues that typically show up late (during integration or production hardening).

---

## **5.1 Expecting query parsing to coerce types** ✅ Confirmed

Query parsing (`parseQuery`) returns:

* strings
* arrays of strings (when repeated keys exist)

No automatic coercion:

* `"1"` stays `"1"`
* `"true"` stays `"true"`

If you need typed query values, do it in your loaders/components.

---

## **5.2 Expecting loaders to run in parallel** ✅ Confirmed

Loaders run sequentially across the route chain.

If you want parallel fetching, do it inside a single loader:

```js
async function load({ signal }) {
  const [a, b] = await Promise.all([
    fetch("/api/a", { signal }).then(r => r.json()),
    fetch("/api/b", { signal }).then(r => r.json()),
  ]);

  return { a, b };
}
```

---

## **5.3 Expecting hash anchors to “just work” on routed navigation** ✅ Confirmed (behavior comes from match input)

The router’s match key includes the `#hash` in the same string used for route matching.

If you navigate to `/docs#intro`, that hash becomes part of the match input, which can prevent the route from matching typical patterns like `/docs`.

Practical guidance:

* For same-page anchors, let the browser handle it (don’t route it).
* For cross-route anchors, consider:

  * navigating to the path first, then
  * performing anchor scrolling as a follow-up step

---

## **5.4 Assuming server-driven SPA mode executes scripts** ✅ Confirmed

In `serverSpa` mode, fetched markup has scripts removed.

That means:

* inline scripts won’t run
* `<script src="...">` won’t run

State is expected to be delivered via **JSON-in-script-tag** (`type="application/json"`) and merged into globals.

---

## **5.5 Forgetting teardown in embedded environments** ✅ Confirmed

If your router is used inside:

* microfrontends
* widget mounts/unmounts
* admin panels that hot-reload sections

Call:

* `router.destroy()`

It cleans up:

* serverSpa link capture listener
* active AbortController work
* mounted route component tree

---

# **6. Summary**

`createRouter()` is the right router when you want:

* a **minimal but serious** SPA router
* DOM-first nested layouts/components
* route loaders + guard pipelines
* prefetch + reuse
* scroll restoration
* optional server-driven SPA fallback for RawPress/RawNode View sites

Avoid it when you need:

* SSR execution of the router itself
* a template-string router or VDOM-based router
* named routes + route generation built-in
* hash routing without careful validation

---

Reply: **“Begin Chapter 3”** to continue.
