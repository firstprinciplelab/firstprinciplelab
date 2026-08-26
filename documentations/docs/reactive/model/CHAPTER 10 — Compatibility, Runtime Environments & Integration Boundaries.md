# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 10 — Compatibility, Runtime Environments & Integration Boundaries**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`Model.js` is designed to be small, modern, and framework-friendly.

It does not depend on the DOM directly. It does not render HTML. It does not require a virtual DOM. It does not require a compiler. Most of its logic is plain JavaScript object, cache, URL, and fetch behavior.

But compatibility still matters.

This chapter documents exactly what the module assumes about:

* browser APIs
* Node.js / SSR environments
* Store/cache compatibility
* fetch and custom transport layers
* persistent model caches
* route and router integrations
* RawNode / WordPress-style environments
* progressive enhancement and hydration scenarios

The goal is to make deployment expectations clear before you wire `Model.js` into production applications.

---

# **2. Compatibility Summary**

## **2.1 Quick Compatibility Table**

| Feature                                              | Required For                                 | Compatibility Status                                   |
| ---------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------ |
| ES modules                                           | Importing `Model.js` directly                | Required                                               |
| JavaScript classes                                   | `HttpError`, `Model`, `ModelQuery`           | Required                                               |
| Static class fields                                  | `static endpoint`, `static primaryKey`, etc. | Required                                               |
| `Proxy`                                              | Proxy-backed attribute access                | Required only when `useProxy !== false`                |
| `Map` / `Set`                                        | Identity map, events, inflight tracking      | Required                                               |
| `URLSearchParams`                                    | `list(params)` query-string generation       | Required for collection query URLs                     |
| `encodeURIComponent`                                 | Item URL key encoding                        | Standard JavaScript                                    |
| `fetch`                                              | Built-in HTTP transport                      | Required unless `static fetcher` is provided           |
| `FormData`                                           | Upload/body detection                        | Optional, guarded by `typeof FormData !== 'undefined'` |
| `AbortController` / `AbortSignal`                    | Request cancellation                         | Optional; supported when caller provides `signal`      |
| `structuredClone`                                    | Best-effort deep clone path                  | Optional; JSON clone fallback exists                   |
| Cache `get` / `set` / `del` / `select` / `subscribe` | Store-backed caching and reactivity          | Depends on feature used                                |
| Store `param(...)`                                   | `Model.bindParam(...)`                       | Required only for route-param binding                  |

---

# **3. Baseline JavaScript Environment**

`Model.js` is a modern JavaScript module.

It uses:

* `import` / `export`
* classes
* class static fields
* async/await
* `Map`
* `Set`
* `Proxy`
* object spread
* optional chaining in a few internal cleanup paths
* `URLSearchParams`
* `Promise`

This places the module firmly in **modern browser / modern runtime** territory.

---

## **3.1 Recommended Browser Baseline**

Use `Model.js` in browsers that support:

* ES modules
* class fields
* `Proxy`
* `fetch`
* `URLSearchParams`
* `Map`
* `Set`

In practical terms, this means current evergreen browsers.

Examples:

* Chromium-based browsers
* Firefox
* Safari
* Edge

---

## **3.2 No Build Step Required, But Modern Syntax Is Required**

The file is build-free in the sense that it can be imported directly as an ES module:

```js
import { Model } from "/resources/assets/js/reactive/core/Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}
```

But “build-free” does not mean “legacy JavaScript.”

If you need to support very old browsers, you would need a build/transpile pipeline outside this file.

---

# **4. Browser Compatibility**

## **4.1 Built-in Browser APIs Used by `Model.js`**

| API               | Used By                                        | Required?                         | Fallback                                   |
| ----------------- | ---------------------------------------------- | --------------------------------- | ------------------------------------------ |
| `fetch`           | `Model.request()` built-in transport           | Yes, unless `fetcher` is provided | Custom `static fetcher`                    |
| `FormData`        | Request body detection                         | No                                | Guarded check                              |
| `URLSearchParams` | `toQueryString()` / `list()`                   | Yes for list query building       | None in this file                          |
| `structuredClone` | `cloneJsonSafe()`                              | No                                | JSON clone fallback, then shallow fallback |
| `Proxy`           | Instance constructor when `useProxy !== false` | Yes for proxy mode                | Disable with `static useProxy = false`     |
| `AbortSignal`     | Passed through as `opts.signal`                | No                                | Only active if caller supplies one         |

---

## **4.2 `fetch` Compatibility**

The built-in request path requires:

```js
typeof fetch === "function"
```

If not, `Model.request()` throws:

```txt
[Model] global fetch() is not available
```

### **Browser use**

Modern browsers provide `fetch`.

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = await Doc.find(1);
```

### **Non-fetch runtime**

Provide a custom fetcher:

```js
class Doc extends Model {
  static endpoint = "/api/docs";

  static fetcher = async (method, url, opts = {}) => {
    // Use your runtime's HTTP client here.
    // Must return the parsed payload expected by Model APIs.
  };
}
```

---

## **4.3 `FormData` Compatibility**

The code checks:

```js
const isForm = (typeof FormData !== 'undefined') && body instanceof FormData;
```

So environments without `FormData` do not crash merely because `FormData` is missing.

### **Meaning**

* if `FormData` exists and the body is a `FormData` instance, JSON serialization is skipped
* otherwise, non-null bodies are treated as JSON/string payloads

### **Example**

```js
const form = new FormData();
form.append("title", "Upload");
form.append("file", file);

await Doc.request("POST", "/api/docs", {
  body: form
});
```

---

## **4.4 `URLSearchParams` Compatibility**

`Model.list(params)` depends on `URLSearchParams` through the internal query-string builder.

```js
await Doc.list({
  page: 2,
  tag: ["js", "rawnode"]
});
```

The module does not include a fallback implementation for `URLSearchParams`.

### **Compatibility rule**

If your target runtime does not provide `URLSearchParams`, polyfill it before using `list()` with query params.

---

## **4.5 `Proxy` Compatibility**

Proxy-backed attribute access is enabled by default:

```js
static useProxy = true;
```

That means this works:

```js
const doc = await Doc.find(1);
console.log(doc.title);
doc.title = "Updated";
```

This requires JavaScript `Proxy`.

### **Fallback for stricter or older environments**

Disable proxy mode:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static useProxy = false;
}

const doc = await Doc.find(1);

console.log(doc.get("title"));
doc.set("title", "Updated");
```

> **Note**
> Disabling proxy mode does not disable model behavior. It only removes automatic attribute property access.

---

## **4.6 `structuredClone` Compatibility**

`cloneJsonSafe()` first attempts:

```js
structuredClone(v)
```

If that fails or is unavailable, it falls back to:

```js
JSON.parse(JSON.stringify(v))
```

If that also fails, it uses a shallow fallback for arrays and plain objects.

### **Compatibility meaning**

`structuredClone` is optional.

### **Data-shape recommendation**

Use JSON-like records:

```js
{
  id: 1,
  title: "Intro",
  slug: "intro",
  published: true
}
```

Avoid relying on preservation of complex class instances, functions, DOM nodes, cyclic objects, or exotic runtime objects.

---

# **5. Node.js and SSR Compatibility**

`Model.js` itself is mostly SSR-friendly, but the full import path includes `Store.js`, and the default store/cache implementation may involve browser-oriented persistence depending on the active modules.

This distinction matters.

---

## **5.1 What is SSR-safe in `Model.js` itself**

The model file does not directly touch:

* `window`
* `document`
* DOM nodes
* browser event listeners
* layout APIs

Most of the class logic is plain JavaScript.

These are safe in server-like runtimes:

```js
Doc.modelName();
Doc.pk();
Doc.rk();
Doc.from({ id: 1, title: "SSR" });
Doc.make({ title: "Draft" });
doc.toJSON();
doc.isDirty();
```

---

## **5.2 What needs runtime support during SSR**

Networked model calls need either:

* global `fetch`
* or custom `static fetcher`

Examples:

```js
await Doc.find(1);
await Doc.list();
await doc.save();
await doc.delete();
```

If the runtime lacks global `fetch`, define `fetcher`.

---

## **5.3 SSR-safe custom fetcher pattern**

```js
import { Model, HttpError } from "./Model.js";

class ApiModel extends Model {
  static fetcher = async (method, url, opts = {}) => {
    const res = await fetch(url, {
      method,
      headers: {
        "Accept": "application/json",
        ...(opts.headers || {})
      },
      body: opts.body == null ? undefined : JSON.stringify(opts.body),
      signal: opts.signal
    });

    const payload = await res.json().catch(() => null);

    if (!res.ok) {
      throw new HttpError(res.status, payload?.message || res.statusText, payload);
    }

    return payload;
  };
}
```

### **Why this helps**

It makes the model layer independent of whether the built-in request path is sufficient for your runtime.

---

## **5.4 SSR data leakage warning**

When using models during SSR, be careful what gets serialized into HTML.

This is risky:

```js
const user = await User.find(session.userId);

return `
  <script>
    window.__USER__ = ${JSON.stringify(user.toJSON())}
  </script>
`;
```

If `user.toJSON()` contains sensitive fields, they become visible to the browser.

### **Safer pattern**

Use explicit serialization:

```js
function publicUserPayload(user) {
  return {
    id: user.id(),
    name: user.get("name"),
    avatar_url: user.get("avatar_url")
  };
}
```

---

# **6. Store and Cache Compatibility**

`Model.js` integrates with the RawNode store by default:

```js
import { store as defaultStore } from './Store.js';
```

The active cache is resolved as:

```js
this.cache || this.getStore().models || this.getStore().cache
```

That means compatibility depends on which model features you use.

---

## **6.1 Minimum Cache Contract by Feature**

| Model Feature                      | Required Cache Methods          |
| ---------------------------------- | ------------------------------- |
| `upsert()`                         | `set(key, value, meta?)`        |
| `peek()`                           | `get(key)`                      |
| `findByRouteKey()` route-index hit | `get(key)`                      |
| `delete()` cache cleanup           | `del(key)`                      |
| `select()`                         | `select(key)`                   |
| identity cache subscription        | `subscribe(keyOrPattern, fn)`   |
| Store param caching behavior       | depends on Store implementation |

---

## **6.2 Fully Compatible Cache Shape**

A fully compatible cache should look like this:

```js
const cache = {
  get(key) {},
  set(key, value, meta) {},
  del(key) {},
  has(key) {},
  select(key) {},
  subscribe(pattern, fn) {}
};
```

For examples and tests, a simple in-memory cache can work:

```js
function createMemoryCache() {
  const map = new Map();
  const listeners = new Map();

  function notify(key, evt) {
    const exact = listeners.get(String(key));
    if (exact) exact.forEach((fn) => fn(evt));

    const all = listeners.get("*");
    if (all) all.forEach((fn) => fn(evt));
  }

  return {
    get(key) {
      return map.get(String(key));
    },

    set(key, value, meta) {
      const k = String(key);
      map.set(k, value);
      notify(k, { type: "set", key: k, value, meta });
      return value;
    },

    del(key) {
      const k = String(key);
      map.delete(k);
      notify(k, { type: "delete", key: k });
    },

    has(key) {
      return map.has(String(key));
    },

    select(key) {
      const k = String(key);
      return () => map.get(k);
    },

    subscribe(pattern, fn) {
      const k = String(pattern);
      if (!listeners.has(k)) listeners.set(k, new Set());
      listeners.get(k).add(fn);

      return () => {
        listeners.get(k)?.delete(fn);
      };
    },

    clear() {
      map.clear();
      notify("*", { type: "clear" });
    }
  };
}
```

---

## **6.3 Model-Specific Cache Override**

Use `static cache` for models that should not use the default store cache:

```js
class PreviewDoc extends Model {
  static endpoint = "/api/preview-docs";
  static cache = createMemoryCache();
}
```

This is especially useful for:

* tests
* temporary preview records
* sensitive records
* non-persistent data
* isolated feature modules

---

# **7. Default Store Compatibility**

The provided `Store.js` is designed to be compatible with `Model.js`.

It provides:

* `store.models`
* `store.cache`
* `store.param(...)`
* `store.resolveParam(...)`
* `store.serializeParam(...)`
* route param aliasing
* persistent and broadcast-capable caches
* a vault for encrypted at-rest storage

`Model.js` uses only a small slice of that Store functionality:

* `getStore()`
* `getCache()`
* `bindParam()`

---

## **7.1 Dedicated Model Cache**

The default store creates a dedicated `models` cache.

That means this default model:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}
```

uses:

```js
store.models
```

unless the subclass overrides `static cache`.

---

## **7.2 Store Param Compatibility**

`Model.bindParam(...)` requires:

```js
store.param(name, loader, opts)
```

The provided Store supports that.

### **Compatible example**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i
});
```

### **Incompatible store example**

```js
const storeWithoutParam = {
  models: createMemoryCache()
};

class Doc extends Model {
  static endpoint = "/api/docs";
  static store = storeWithoutParam;
}

Doc.bindParam("doc"); // throws
```

---

## **7.3 `bindParam()` Compatibility Rule**

`bindParam()` is optional.

If your app does not use Store-based route param resolution, you do not need `store.param(...)`.

These still work:

```js
await Doc.find(1);
await Doc.findByRouteKey("intro");
await Doc.list();
await doc.save();
```

Only this requires Store param support:

```js
Doc.bindParam("doc");
```

---

# **8. RawNode Router Compatibility**

`Model.js` does not import the router.

Instead, compatibility is achieved through a small object contract:

```js
model.toRouteKey()
model.getRouteKey()
```

and optional Store param binding:

```js
Model.bindParam(...)
```

---

## **8.1 Reverse Routing Compatibility**

Any router or URL builder can serialize a model by checking:

```js
if (typeof value.toRouteKey === "function") {
  return value.toRouteKey();
}
```

The provided Store serialization path follows this general style.

### **Example**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = Doc.from({
  id: 1,
  slug: "intro-to-rawnode"
});

console.log(doc.toRouteKey());
// "intro-to-rawnode"
```

---

## **8.2 Route Param Resolution Compatibility**

A route system can resolve route params through the Store:

```js
Doc.bindParam("doc", {
  routeParam: "slug"
});

const doc = await store.resolveParam("doc", "intro-to-rawnode");
```

This makes the model compatible with router/controller patterns that expect resolved models instead of raw strings.

---

## **8.3 No Hard Router Dependency**

Because `Model.js` does not import router modules, it can be used in:

* RawNode client routers
* server-driven SPA flows
* controller-style route handlers
* standalone model layers
* custom routers

The only requirement is that the surrounding system understands `toRouteKey()` or uses `bindParam()` through the Store.

---

# **9. RawNode View, Hydration, and Isomorphic Template Compatibility**

`Model.js` does not hydrate DOM itself.

But it is compatible with RawNode’s isomorphic approach because model instances can be created from raw state at runtime:

```js
const doc = Doc.from(window.__RAWNODE_STATE__.doc);
```

or cached from preloaded payloads:

```js
Doc.upsert(window.__RAWNODE_STATE__.doc);
```

---

## **9.1 SSR → Hydrate → Reactive Update Flow**

A typical flow looks like this:

```text
Server renders page with raw JSON payload
              │
              ▼
Client boot reads JSON payload
              │
              ▼
Model.upsert(raw)
              │
              ▼
Raw record enters store.models cache
              │
              ▼
Model.from(raw) creates/reuses live instance
              │
              ▼
Views/controllers use model instance
```

This works because `Model.js` is intentionally raw-data-friendly.

---

## **9.2 Hydration Example**

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "doc": {
    "id": 1,
    "slug": "intro",
    "title": "Intro"
  }
}
</script>

<script type="module">
  import { Model } from "/resources/assets/js/reactive/core/Model.js";

  class Doc extends Model {
    static endpoint = "/api/docs";
    static routeKeyName = "slug";
  }

  const stateEl = document.getElementById("__RAWNODE_STATE__");
  const state = JSON.parse(stateEl.textContent || "{}");

  const doc = Doc.upsert(state.doc);

  console.log(doc.title);
</script>
```

---

## **9.3 Hydration Safety Rule**

Hydration payloads are browser-visible.

Only include fields that are safe for the current user to see.

Do not embed:

* access tokens
* refresh tokens
* password hashes
* private admin notes
* cross-tenant records
* server-only authorization state

---

# **10. WordPress / RawPress / RawNode Environment Notes**

RawNode Reactive is designed to work in server-rendered and progressively enhanced environments, including WordPress-like or RawPress-style pages.

`Model.js` fits that world because it does not require owning the entire page.

---

## **10.1 Works Well in Progressive Enhancement**

You can use `Model.js` inside a small widget on a server-rendered page:

```html
<div id="doc-title"></div>

<script type="module">
  import { Model } from "/resources/assets/js/reactive/core/Model.js";

  class Doc extends Model {
    static endpoint = "/api/docs";
  }

  const title = document.getElementById("doc-title");
  const doc = await Doc.find(1);

  title.textContent = doc.title;
</script>
```

The model does not need a full SPA shell.

---

## **10.2 Same-Origin API Defaults**

The built-in request path uses:

```js
credentials: opts.credentials || "same-origin"
```

This is a good default for WordPress/RawPress-style APIs where authentication cookies often live on the same origin.

### **Example**

```js
await Doc.find(1, {
  headers: {
    "Accept": "application/json"
  }
});
```

---

## **10.3 CSRF / Nonce Headers**

`Model.js` does not automatically add WordPress nonces, Laravel CSRF tokens, or RawPress-specific headers.

Add them through:

* `headers` per call
* or a shared base model `fetcher`

### **Per-call header**

```js
await doc.save({
  headers: {
    "X-WP-Nonce": window.wpApiSettings?.nonce
  }
});
```

### **Base model**

```js
class RawPressModel extends Model {
  static fetcher = async (method, url, opts = {}) => {
    const headers = {
      "Accept": "application/json",
      ...(opts.headers || {})
    };

    if (globalThis.wpApiSettings?.nonce) {
      headers["X-WP-Nonce"] = globalThis.wpApiSettings.nonce;
    }

    let body = opts.body;
    const isForm = typeof FormData !== "undefined" && body instanceof FormData;

    if (body != null && !isForm) {
      headers["Content-Type"] = headers["Content-Type"] || "application/json";
      body = typeof body === "string" ? body : JSON.stringify(body);
    }

    const res = await fetch(url, {
      method,
      headers,
      body,
      credentials: "same-origin",
      signal: opts.signal
    });

    const payload = await res.json().catch(() => null);

    if (!res.ok) {
      throw new HttpError(res.status, payload?.message || res.statusText, payload);
    }

    return payload;
  };
}
```

---

## **10.4 Avoid Interfering with Admin or Non-SPA Areas**

`Model.js` itself does not intercept links, forms, or browser navigation.

That makes it safe to use in mixed server/client pages.

Any interception behavior belongs to routers, directives, or app code—not this model module.

---

# **11. Offline, Persistence, and Cross-Tab Compatibility**

`Model.js` does not implement offline queues by itself.

It delegates storage behavior to the active cache.

With the provided Store, the default `models` cache can persist and broadcast depending on cache configuration.

---

## **11.1 What `Model.js` does**

`Model.js` writes raw records into cache:

```js
cache.set(Model.cacheKey(id), raw, meta);
```

and optionally writes route index entries:

```js
cache.set(Model.routeIndexKey(routeValue), id, meta);
```

That is all.

---

## **11.2 What the cache may do**

Depending on the active cache implementation, those writes may:

* stay in memory only
* persist to IndexedDB or another storage layer
* broadcast across tabs
* expire using TTL metadata
* sync remotely

Those behaviors are not implemented in `Model.js`.

---

## **11.3 Compatibility Recommendation**

Treat model cache persistence as an app-level policy.

For ordinary content models:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static cacheTtlMs = 60_000;
}
```

For sensitive models:

```js
class SessionInfo extends Model {
  static endpoint = "/api/session";
  static cache = createMemoryCache();
}
```

---

# **12. Abort and Cancellation Compatibility**

`Model.js` supports request cancellation by forwarding `opts.signal`.

Supported APIs include:

* `find(id, { signal })`
* `findByRouteKey(routeValue, { signal })`
* `list(params, { signal })`
* `refresh({ signal })`
* `save({ signal })`
* `delete({ signal })`
* `request(method, url, { signal })`

---

## **12.1 Browser Fetch Path**

```js
const controller = new AbortController();

const promise = Doc.find(1, {
  force: true,
  signal: controller.signal
});

controller.abort();

await promise;
```

The built-in fetch path passes the signal to `fetch()`.

---

## **12.2 Custom Fetcher Rule**

If you define `static fetcher`, you must pass the signal yourself:

```js
static fetcher = async (method, url, opts = {}) => {
  return fetch(url, {
    method,
    signal: opts.signal
  }).then((res) => res.json());
};
```

Without that, cancellation-compatible model APIs will appear to accept `signal`, but the actual request will not be cancelled.

---

# **13. HTTP Response Compatibility**

The built-in `request()` parser supports two broad response classes:

| Response Content-Type       | Parser       |
| --------------------------- | ------------ |
| includes `application/json` | `res.json()` |
| anything else               | `res.text()` |

Parser failures become `null`.

---

## **13.1 Compatible JSON payloads**

`Model.js` recognizes these common shapes:

```js
{ data: { id: 1, title: "Doc" } }
```

```js
{ item: { id: 1, title: "Doc" } }
```

```js
{ id: 1, title: "Doc" }
```

For lists:

```js
{ data: [{ id: 1 }, { id: 2 }] }
```

or:

```js
[{ id: 1 }, { id: 2 }]
```

---

## **13.2 Save/Refresh Response Compatibility**

`save()` and `refresh()` expect a single-record-compatible result.

Good:

```json
{
  "data": {
    "id": 1,
    "title": "Saved"
  }
}
```

Good:

```json
{
  "id": 1,
  "title": "Saved"
}
```

Risky for `save()`:

```json
[
  { "id": 1, "title": "Saved" }
]
```

Why?

Because `save()` expects to update the current instance from a single saved model result.

---

## **13.3 List Response Compatibility**

`list()` always returns an array.

If the response data is:

* array → upsert all and return array
* object → upsert one and return one-item array if possible
* anything else → return `[]`

---

# **14. Import Path Compatibility**

The source path is:

```txt
resources/assets/js/reactive/core/Model.js
```

It imports Store from:

```js
import { store as defaultStore } from './Store.js';
```

That means relative file layout matters.

---

## **14.1 Direct import example**

```js
import { Model, HttpError, ModelQuery } from "./core/Model.js";
```

---

## **14.2 App-level barrel export**

In larger apps, prefer a stable barrel file:

```js
// models/base.js
export { Model, HttpError, ModelQuery } from "../core/Model.js";
```

Then:

```js
import { Model } from "./models/base.js";
```

This reduces churn if internal file locations change.

---

# **15. Testing Compatibility**

`Model.js` is straightforward to test if you replace the two external systems:

* cache
* transport

---

## **15.1 Test with memory cache and custom fetcher**

```js
import { Model } from "./Model.js";

function createMemoryCache() {
  const map = new Map();

  return {
    get: (key) => map.get(String(key)),
    set: (key, value) => {
      map.set(String(key), value);
      return value;
    },
    del: (key) => map.delete(String(key)),
    has: (key) => map.has(String(key)),
    select: (key) => () => map.get(String(key)),
    subscribe: () => () => {},
    clear: () => map.clear()
  };
}

class TestDoc extends Model {
  static endpoint = "/api/docs";
  static cache = createMemoryCache();

  static fetcher = async (method, url, opts = {}) => {
    if (method === "GET" && url === "/api/docs/1") {
      return { id: 1, title: "Test" };
    }

    if (method === "PUT") {
      return { ...opts.body, id: 1 };
    }

    return null;
  };
}

const doc = await TestDoc.find(1);

console.assert(doc.get("title") === "Test");

doc.set("title", "Updated");
await doc.save();

console.assert(doc.get("title") === "Updated");
```

---

## **15.2 Reset identity between tests**

Because identity maps are in-memory static state, reset them between tests:

```js
afterEach(() => {
  TestDoc.clearIdentityMap();
});
```

Also consider clearing listeners if your tests register events:

```js
TestDoc._events = new Map();
```

> **Note**
> `_events` is internal-by-convention, but resetting it in tests may be useful because the event registry is static.

---

# **16. Compatibility With Plain JavaScript Apps**

`Model.js` does not require a component framework.

You can use it in plain JavaScript:

```html
<ul id="docs"></ul>

<script type="module">
  import { Model } from "/resources/assets/js/reactive/core/Model.js";

  class Doc extends Model {
    static endpoint = "/api/docs";
  }

  const docs = await Doc.list({ limit: 10 });
  const ul = document.getElementById("docs");

  for (const doc of docs) {
    const li = document.createElement("li");
    li.textContent = doc.get("title", "Untitled");
    ul.appendChild(li);
  }
</script>
```

This works because the model layer only returns data objects. Rendering is up to you.

---

# **17. Compatibility With Reactive Views**

`Model.select(id)` adapts a cache selector into a model-returning selector.

```js
const selectedDoc = Doc.select(1);
```

The returned function has this shape:

```js
() => ModelInstance | null
```

This is compatible with any reactive system that can call a getter during render/effect execution.

### **Example**

```js
const selectedDoc = Doc.select(1);

effect(() => {
  const doc = selectedDoc();
  titleEl.textContent = doc ? doc.get("title") : "Loading...";
});
```

The exact reactivity behavior depends on the cache’s `select()` implementation.

---

# **18. Known Compatibility Boundaries**

These are not bugs. They are explicit boundaries of this file.

---

## **18.1 No built-in relation loader**

The instance initializes:

```js
this.relations = {};
```

But this file does not implement relation loading.

Compatible pattern:

```js
doc.relations.author = await User.find(doc.get("user_id"));
```

Unsupported assumption:

```js
await doc.load("author"); // not implemented
```

---

## **18.2 No built-in schema validation**

The instance initializes:

```js
this.errors = {};
```

But this file does not validate fields automatically.

Compatible pattern:

```js
if (!doc.get("title")) {
  doc.errors.title = ["Title is required."];
}
```

Unsupported assumption:

```js
await doc.validate(); // not implemented
```

---

## **18.3 No automatic CSRF/nonces**

Compatible:

```js
await doc.save({
  headers: {
    "X-CSRF-Token": token
  }
});
```

Unsupported assumption:

```js
await doc.save(); // automatically includes CSRF token
```

---

## **18.4 No built-in offline queue**

Compatible:

```js
try {
  await doc.save();
} catch (err) {
  // app-level queue can capture doc.toJSON()
}
```

Unsupported assumption:

```js
await doc.save(); // automatically queues offline writes
```

---

## **18.5 No automatic DOM binding**

Compatible:

```js
titleEl.textContent = doc.title;
```

Unsupported assumption:

```js
doc.bindTo(titleEl); // not implemented
```

---

# **19. Recommended Compatibility Presets**

## **19.1 Modern browser CRUD app**

```js
class ApiModel extends Model {
  static cacheTtlMs = 60_000;
}

ApiModel.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: true
});
```

Use when:

* global `fetch` exists
* default Store is available
* model persistence is acceptable

---

## **19.2 SSR / Node-friendly model base**

```js
class ServerModel extends Model {
  static useProxy = false;

  static fetcher = async (method, url, opts = {}) => {
    const res = await fetch(url, {
      method,
      headers: {
        "Accept": "application/json",
        ...(opts.headers || {})
      },
      body: opts.body == null ? undefined : JSON.stringify(opts.body),
      signal: opts.signal
    });

    const payload = await res.json().catch(() => null);

    if (!res.ok) {
      throw new HttpError(res.status, payload?.message || res.statusText, payload);
    }

    return payload;
  };
}
```

Use when:

* you want explicit `get()` / `set()`
* proxy semantics are unnecessary
* transport should be runtime-controlled

---

## **19.3 Sensitive model base**

```js
const volatileCache = createMemoryCache();

class SensitiveModel extends Model {
  static cache = volatileCache;
  static useProxy = false;
}

SensitiveModel.identity({
  enabled: true,
  subscribe: false,
  preserveDirty: false
});
```

Use when:

* persistence is not acceptable
* data should not be broadcast
* remote state should override local state

---

## **19.4 WordPress / RawPress API base**

```js
class RawPressModel extends Model {
  static fetcher = async (method, url, opts = {}) => {
    const headers = {
      "Accept": "application/json",
      ...(opts.headers || {})
    };

    const nonce = globalThis.wpApiSettings?.nonce;
    if (nonce) headers["X-WP-Nonce"] = nonce;

    let body = opts.body;
    const isForm = typeof FormData !== "undefined" && body instanceof FormData;

    if (body != null && !isForm) {
      headers["Content-Type"] = headers["Content-Type"] || "application/json";
      body = typeof body === "string" ? body : JSON.stringify(body);
    }

    const res = await fetch(url, {
      method,
      headers,
      body,
      credentials: "same-origin",
      signal: opts.signal
    });

    const payload = await res.json().catch(() => null);

    if (!res.ok) {
      throw new HttpError(res.status, payload?.message || res.statusText, payload);
    }

    return payload;
  };
}
```

Use when:

* authentication relies on same-origin cookies
* API calls require nonce headers
* the site is progressively enhanced rather than fully SPA-owned

---

# **20. Compatibility Checklist**

Before shipping a model subclass, verify these points.

## **20.1 Runtime Checklist**

* ES modules are supported or bundled
* class static fields are supported or transpiled
* `URLSearchParams` exists
* `fetch` exists or `static fetcher` is defined
* `Proxy` exists or `static useProxy = false`
* `AbortController` exists if cancellation is required

---

## **20.2 Store/Cache Checklist**

* `getCache()` resolves to a cache object
* cache has `get()` and `set()`
* cache has `del()` if using `delete()`
* cache has `select()` if using `Model.select()`
* cache has `subscribe()` if using identity subscriptions
* store has `param()` if using `bindParam()`

---

## **20.3 API Shape Checklist**

* `endpoint` is a collection URL
* item URLs match `showUrl(key)` or `showUrl()` is overridden
* single-record responses resolve to one object
* list responses resolve to an array or object
* saved responses include the primary key when caching is expected
* route-key fields are present when route-key lookup is expected

---

## **20.4 Security/Deployment Checklist**

* sensitive fields are not persisted accidentally
* CSRF/nonces are handled if required
* auth headers are handled if required
* SSR payloads expose only client-safe data
* identity maps are cleared on logout/session switch
* custom fetchers preserve `signal`, credentials, parsing, and error behavior

---

# **21. Summary**

`Model.js` is compatible with modern browser and server-like JavaScript environments because it keeps its core responsibilities small:

* data objects
* cache keys
* route keys
* HTTP transport
* identity maps
* dirty state
* Store param binding

Its strongest compatibility traits are:

### **1. No DOM dependency**

The model can be used without a renderer.

### **2. Fetch is replaceable**

Use `static fetcher` when the built-in browser fetch path is not enough.

### **3. Store/cache behavior is pluggable**

Use the default Store for RawNode apps or provide a model-specific cache for tests and sensitive data.

### **4. Router compatibility is convention-based**

`toRouteKey()` and `bindParam()` are enough to integrate with route systems without importing a router.

### **5. SSR compatibility is realistic, not magical**

Raw model creation and serialization work well server-side, but network transport, cache persistence, and hydration payload safety remain app-level responsibilities.

The practical rule is simple:

> **Use `Model.js` anywhere you can provide a modern JavaScript runtime, a compatible cache, and either `fetch` or a custom `fetcher`.**

Chapter 11 will cover the **FAQ**, answering the most common production questions about identity maps, caching, dirty tracking, route keys, custom fetchers, Store binding, SSR, and model persistence.

---

Reply: **“Begin Chapter 11”** to continue.
