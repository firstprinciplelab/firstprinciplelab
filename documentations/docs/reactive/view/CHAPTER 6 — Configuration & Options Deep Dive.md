# **RawNode Reactive View — `resources/assets/js/reactive/renderer/view.js` Documentation**

Source (module bundle): 

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents **every configurable surface area** in `renderer/view.js`—specifically:

* **HTTP configuration** via `createClient()` / `HTTPClient` (defaults, per-request overrides, caching, interceptors).
* **WebSocket configuration** via `createSocket()` / `RawSocket` (auto-connect + reconnect policy).
* **Reconciliation configuration** via `reconcile(..., options)` (keying strategy).
* **Template evaluation “configuration”** via how you shape the `context` object for `view()` (identifier rules + `$` aliasing).

> Note
> Several option fields exist in the code but are **not currently used** by the runtime logic (they appear to be forward-looking). This chapter explicitly marks those as “present but unused” so you don’t rely on behavior that isn’t implemented yet.

---

# **2. Configuration Surfaces at a Glance**

| Surface                    | Where                                             | What you can configure                                                 | Status                     |
| -------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------- |
| HTTP defaults              | `new HTTPClient(baseURL, defaultOptions)`         | retries, timeout, headers, etc. (merged into `this.defaultOptions`)    | ✅ Confirmed                |
| HTTP per-request overrides | `client.request(method, path, data, opts)`        | overrides defaults for one request + custom localStorage cache options | ✅ Confirmed                |
| HTTP localStorage caching  | `opts.cache = { prefix, ttl }`                    | TTL caching for **GET only** using localStorage                        | ✅ Confirmed (with caveats) |
| HTTP interceptors          | `client.useRequest(fn)`, `client.useResponse(fn)` | mutate request ctx / wrap response                                     | ✅ Confirmed                |
| RawSocket options          | `new RawSocket(url, opts)`                        | `autoConnect`, `reconnectInterval`                                     | ✅ Confirmed                |
| reconcile options          | `reconcile(fromNode, toNodeOrHtml, options)`      | `getNodeKey(node)`                                                     | ✅ Confirmed                |
| view context behavior      | `view(templateStr, context)`                      | variable naming + `$var` aliasing                                      | ✅ Confirmed                |

---

# **3. HTTP Client Configuration (`createClient` / `HTTPClient`)**

## **3.1 The merge model (how defaults are computed)**

There are **two layers** of configuration:

1. **Constructor defaults**: `this.defaultOptions = { ...DEFAULT_OPTIONS, ...defaultOptions }`
2. **Per-request overrides**: `options = { ...this.defaultOptions, ...opts, method }`

Then the client enforces JSON defaults:

* `options.headers = { "Content-Type": "application/json", ...options.headers }` (your provided `"Content-Type"` overrides the default if you set one).

And if `data != null`, it sets:

* `options.body = JSON.stringify(data)`

> Tip
> Treat `defaultOptions` as your “global preset”, and `opts` as your “one request override”.

---

## **3.2 `DEFAULT_OPTIONS` reference**

These are the built-in defaults used when you create a client (and can override via `defaultOptions`).

| Option            | Type          |                                                        Default | Meaning                           | Notes                                               |
| ----------------- | ------------- | -------------------------------------------------------------: | --------------------------------- | --------------------------------------------------- |
| `headers`         | `object`      |                                                           `{}` | base headers merged into requests | ✅ Confirmed                                         |
| `retries`         | `number`      |                                                            `1` | max number of retry attempts      | ✅ Used by retry loop                                |
| `retryDelay`      | `number` (ms) |                                                         `1000` | base delay for exponential retry  | ✅ Used by delay formula                             |
| `timeout`         | `number` (ms) |                                                        `10000` | abort timeout per attempt         | ✅ Uses `AbortController`                            |
| `backoffStrategy` | `string`      |                                                `"exponential"` | intended retry strategy           | ⚠️ Present but unused (logic always exponential)    |
| `backoffFactor`   | `number`      |                                                            `2` | intended multiplier               | ⚠️ Present but unused (factor hard-coded as base-2) |
| `circuitBreaker`  | `object`      | `{ enabled:false, failureThreshold:5, recoveryTimeout:60000 }` | intended circuit breaker config   | ⚠️ Present but unused in `request()`                |
| `metricsEnabled`  | `boolean`     |                                                        `false` | intended metrics toggle           | ⚠️ Present but unused in `request()`                |

---

## **3.3 Per-request `opts` (`client.request(..., opts)`): what actually happens**

Because `opts` is spread into `options` passed to `fetch()`, you can pass most standard `fetch` init fields (like `credentials`, `mode`, etc.). But the module will overwrite a few:

* `method` is forced to the method you call (`GET`, `POST`, etc.).
* `signal` is forced (AbortController per attempt).
* `body` is set if you pass `data != null`.
* `headers` is always merged with `"Content-Type": "application/json"`.

**Retry behavior is exponential (base 2)**:

```js
const delay = options.retryDelay * Math.pow(2, attempt - 1);
```



> Note
> `backoffStrategy` / `backoffFactor` exist, but the current implementation ignores them and always uses `Math.pow(2, attempt - 1)` (base-2 exponential).

---

## **3.4 Custom localStorage cache (`opts.cache`)**

### **3.4.1 Cache defaults**

The instance has:

```js
this.cacheDefaults = { prefix: "rn_cache_", ttl: 0 };
```



### **3.4.2 Cache enablement rules**

Caching triggers only when:

* `method === "GET"`
* `cacheOpts.ttl > 0`

Then it:

1. Reads `localStorage.getItem(prefix + path)`
2. If present, parses `{ ts, body }` and checks TTL
3. If valid, returns a “fake” `ResponseWrapper` with `.json()` supported

On **successful network GET**, it caches the JSON body:

```js
const body = await wrapper.clone().json();
localStorage.setItem(prefix + path, JSON.stringify({ ts: Date.now(), body }));
```



### **Cache options table**

| Option         | Type          |       Default | Meaning                     | Notes                |
| -------------- | ------------- | ------------: | --------------------------- | -------------------- |
| `cache.prefix` | `string`      | `"rn_cache_"` | key prefix for localStorage | ✅ Confirmed          |
| `cache.ttl`    | `number` (ms) |           `0` | time-to-live window         | `0` disables caching |

### **Critical caveats (read before using caching)**

> Warning — `opts.cache` conflicts with Fetch’s `cache` option
> This module uses `opts.cache` as an **object** (for `{ prefix, ttl }`) **and also spreads it into `fetch` options**.
> In browsers, `RequestInit.cache` is normally a string (like `"no-store"`). Passing an object may throw a `TypeError` in some runtimes.
> **Workaround:** delete `options.cache` in a request interceptor (example below).

> Warning — Cached ResponseWrapper limitations
> The cached response wrapper is built from a minimal object that supports `.json()` and headers, but does **not** implement `.clone()` or `.text()`. If you call those on a cached response, you may get errors.

> Warning — Cache assumes JSON
> Caching reads via `wrapper.clone().json()`. If the server returns non-JSON, JSON parsing can throw and the request will be treated as a failure (and possibly retried).

### **Example: enable TTL caching safely (with interceptor)**

```js
import { createClient } from "./view.js";

const client = createClient("/api", {
  timeout: 10_000,
  retries: 1,
});

// Remove the custom cache object before fetch() sees it
client.useRequest(({ url, options }) => {
  if (options.cache && typeof options.cache === "object") {
    delete options.cache;
  }
  return { url, options };
});

// GET with 30s localStorage cache
const res = await client.get("/profile", {
  cache: { prefix: "rn_cache_", ttl: 30_000 },
});

const data = await res.json();
console.log(data);
```

---

## **3.5 Interceptors (request + response)**

Interceptors are registered on arrays:

* `this.interceptors.request = []`
* `this.interceptors.response = []`

And are executed in order:

* Request interceptors receive `{ url, options }` and may return a replacement context.
* Response interceptors receive a `ResponseWrapper` and may return a replacement wrapper.

### **Example: add auth header + log timing**

```js
import { createClient } from "./view.js";

const client = createClient("/api");

client.useRequest(({ url, options }) => {
  const headers = { ...(options.headers || {}) };

  headers.Authorization = `Bearer ${localStorage.getItem("token") || ""}`;

  return {
    url,
    options: {
      ...options,
      headers,
      // avoid passing our custom cache object to fetch if present
      ...(options.cache && typeof options.cache === "object" ? { cache: undefined } : {}),
    },
  };
});

client.useResponse((res) => {
  // You can wrap or replace `res` here.
  // NOTE: res is a ResponseWrapper, not a raw Response.
  console.log("HTTP", res.status, res.ok);
  return res;
});
```

---

# **4. Socket Configuration (`createSocket` / `RawSocket`)**

## **4.1 Options and defaults**

`RawSocket` accepts an `opts` object and merges:

```js
this.opts = {
  autoConnect: true,
  reconnectInterval: 2000,
  ...opts
};
```



| Option              | Type          | Default | Meaning                            | Notes                                     |
| ------------------- | ------------- | ------: | ---------------------------------- | ----------------------------------------- |
| `autoConnect`       | `boolean`     |  `true` | connect immediately in constructor | If true, calls `.connect()` automatically |
| `reconnectInterval` | `number` (ms) |  `2000` | auto-reconnect delay after close   | Set `0` to disable reconnects             |

## **4.2 Reconnect mechanics (what actually happens)**

On close:

* status becomes `'closed'`
* fires `'disconnect'`
* if `reconnectInterval` is truthy, schedules `connect()` after that delay

`.disconnect()` forces `reconnectInterval = 0` and closes the socket—so it won’t reconnect.

## **4.3 Message format contract**

Incoming messages are parsed as JSON; if the payload is:

```js
[event, data]
```

then `event` is emitted and `data` is passed to listeners.

> Note
> If parsing fails, it warns and drops the payload (no fallback event is emitted).

### **Example: manual connect + custom reconnect**

```js
import { createSocket } from "./view.js";

const sock = createSocket("wss://example.com/ws", {
  autoConnect: false,
  reconnectInterval: 5000,
});

sock.on("connect", () => console.log("socket connected"));
sock.on("disconnect", () => console.log("socket disconnected"));

// custom app event emitted by the server as ["chat:message", {...}]
sock.on("chat:message", (msg) => console.log("chat", msg));

// connect when you're ready
sock.connect();
```

---

# **5. Reconciliation Configuration (`reconcile(..., options)`)**

## **5.1 The only supported option: `getNodeKey(node)`**

`reconcile(fromNode, toNodeOrHtml, options = {})` reads:

```js
const getNodeKey = options.getNodeKey || getNodeKeyDefault;
```



So your configuration surface is:

| Option       | Type                             |          Default | Meaning                             |
| ------------ | -------------------------------- | ---------------: | ----------------------------------- |
| `getNodeKey` | `(node: Node) => string \| null` | internal default | how nodes are keyed for moves/reuse |

## **5.2 Default keying behavior**

The default key resolver checks, in order:

1. `wire:key`
2. `data-key`
3. `node.id`

This is critical because keyed nodes can be **moved** and **reused** across renders, preserving things like:

* element identity
* input cursor position (when matched)
* event handlers (the reconciler explicitly syncs “event-like” properties)

## **5.3 Example: custom keying with `data-id`**

```js
import { reconcile } from "./view.js";

reconcile(existingListEl, nextListEl, {
  getNodeKey(node) {
    if (node.nodeType !== 1) return null;         // only elements
    return node.getAttribute("data-id") || null;  // custom key
  }
});
```

> Note
> `view()` currently calls `reconcile(listContainer, newNodes, { childrenOnly: true })` in `@foreach`, but `reconcile()` does not read `childrenOnly` at all (so it has no effect in this build).

---

# **6. `view()` Context Configuration (Evaluation Scope Rules)**

While `view(templateStr, context)` doesn’t accept an explicit `opts` object, the **shape of `context` is effectively your configuration** for:

* what names exist in expressions
* whether `$user` and `user` both work
* which keys are legal identifiers

## **6.1 Identifier rules (important)**

`buildEvalArgs(context)` only passes **valid JavaScript identifiers** into the generated function scope:

```js
/^[A-Za-z_$][A-Za-z0-9_$]*$/
```



So keys like:

* `"user-name"`
* `"some.value"`
* `"1st"`

will be ignored as top-level variables.

✅ **Recommended pattern:** normalize keys to valid identifiers, or provide an alias:

```js
const ctx = {
  user_name: user,
  // or give the template access to the whole ctx as "ctx"
  ctx: { "user-name": user }
};
```

Then in the template you can safely use:

```blade
{{ user_name }}
{{ ctx["user-name"] }}
```

## **6.2 `$` aliasing (“Blade-style” ergonomics)**

For every key in the context object, the binder makes **both versions available**:

* `user` → `$user` also exists
* `$user` → `user` also exists

This is a deliberate compatibility bridge to Blade-like patterns.

---

# **7. Recommended Presets (Production vs Dev)**

These are **configuration presets you can apply today**, based strictly on what the code supports.

## **7.1 Production HTTP preset (predictable + conservative)**

```js
import { createClient } from "./view.js";

export const client = createClient("/api", {
  timeout: 10_000,
  retries: 1,
  retryDelay: 1000,
  headers: {
    "X-Requested-With": "XMLHttpRequest",
  },
});
```

*Matches the built-in defaults but makes intent explicit.*

## **7.2 Dev HTTP preset (fail fast + verbose via interceptors)**

```js
import { createClient } from "./view.js";

export const client = createClient("/api", {
  timeout: 5_000,
  retries: 0,
});

client.useRequest((ctx) => {
  console.debug("[HTTP:req]", ctx.url, ctx.options);
  return ctx;
});

client.useResponse((res) => {
  console.debug("[HTTP:res]", res.status, res.ok);
  return res;
});
```

Because retries can mask server errors in development, `retries: 0` helps surface failures immediately.

## **7.3 Socket preset (stable reconnect + explicit lifecycle)**

```js
import { createSocket } from "./view.js";

export const socket = createSocket("wss://example.com/ws", {
  autoConnect: true,
  reconnectInterval: 2000,
});
```

Defaults shown here are exactly what the module uses when you don’t pass options.

---

# **8. Summary**

In this build, configuration is intentionally minimal and predictable:

* `HTTPClient` supports **constructor defaults**, **per-request overrides**, **basic retries + timeout**, **interceptors**, and a **custom localStorage TTL cache** for GET. The cache works but requires care due to the `opts.cache` vs fetch `cache` name collision.
* `RawSocket` exposes only **two knobs** (`autoConnect`, `reconnectInterval`) and a clean `.on()` API that returns a cleanup function.
* `reconcile()` is configurable solely through `getNodeKey(node)`—this is the correct way to enable stable DOM reuse for large lists.
* `view()` is “configured” by how you name keys in `context`, with strict identifier filtering and `$var` alias support.

---

## **Reply: “Begin Chapter 7” to continue.**
