# **RawNode Reactive — `offline-queue.js` Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Compatibility Overview**

`offline-queue.js` is written as a **modern ES module (ES2020)** with a small **UMD-style global publishing footer**. It is primarily intended to run **in the browser** and is defensive about missing browser APIs (it feature-detects and degrades gracefully in most places).  

This chapter documents:

* **What JavaScript level** the module assumes (syntax + runtime features)
* **What browser APIs** are required vs optional
* How persistence behaves across **memory / localStorage / IndexedDB**
* What happens in **SSR / Node-like runtimes**
* Practical constraints in **WordPress / embedded environments / strict CSP pages**

---

# **2. JavaScript & Module-System Requirements**

## **2.1 ES2020+ syntax (hard requirement)** ✅ Confirmed

This file is authored with `/* eslint-env es2020, browser */` and uses modern language/runtime features such as:

* `async`/`await`
* dynamic `import()`
* `Map`, `Set`
* arrow functions, template strings, destructuring
* top-level `export` (ESM)

If the browser cannot parse ES modules, this file will not load. 

> **Note**
> “Build-free” in this codebase means “no framework runtime dependencies” — **not** “runs in ES5 browsers”.

## **2.2 Supported consumption modes**

### **A) ESM import (recommended)** ✅ Confirmed

```js
import { createOfflineQueue } from "./libs/offline-queue.js";

const q = createOfflineQueue();
```

The module *also* executes a footer IIFE when loaded as ESM, but ESM import remains the primary supported path.  

### **B) AMD / CommonJS / Global namespace (UMD footer)** ✅ Confirmed

The footer supports:

* AMD (`define([], factory)`)
* CommonJS (`module.exports = { createOfflineQueue: ... }`)
* Global attachment (`globalThis.RawNodeReactive.OfflineQueue = { createOfflineQueue }`) 

> **Warning**
> The presence of a UMD footer does **not** remove the `export` keyword at the top of the file.
> If you load this file as a classic `<script>` (non-module), browsers will fail to parse it due to ESM syntax.
>
> If you want the global `RawNodeReactive.OfflineQueue` object in a browser without a bundler, load it as a module script:
>
> ```html
> <script type="module" src="/assets/reactive/libs/offline-queue.js"></script>
> ```

---

# **3. Browser API Feature Matrix**

The queue’s core logic runs on ES primitives, but several integrations depend on browser APIs.

## **3.1 Required vs optional APIs**

| Feature / API                             | Used for                                     |                                                    Required? | What happens if missing                                        |
| ----------------------------------------- | -------------------------------------------- | -----------------------------------------------------------: | -------------------------------------------------------------- |
| `Promise` / microtasks                    | cooperative scheduling fallback              |                                                   ✅ Required | Module can’t operate without Promises                          |
| `fetch`                                   | default HTTP dispatcher                      | ✅ Required *if you use* `kind:"http"` and default dispatcher | You must supply `opts.http.dispatcher`                         |
| `navigator.onLine`                        | heuristic online detection                   |                                                  🟡 Optional | Assumes online by default (see SSR notes)                      |
| `addEventListener("online")`              | resume drain on reconnect                    |                                                  🟡 Optional | Auto-resume won’t happen; you can call `resume()` or `flush()` |
| `localStorage`                            | persistence adapter `storage:"localstorage"` |                                                  🟡 Optional | Falls back to in-memory store                                  |
| `indexedDB`                               | persistence adapter `storage:"indexeddb"`    |                                                  🟡 Optional | Falls back to in-memory store                                  |
| `BroadcastChannel`                        | cross-tab wake/ping                          |                                                  🟡 Optional | Cross-tab sync disabled                                        |
| `requestAnimationFrame`                   | scheduler mode `"raf"`                       |                                                  🟡 Optional | `"raf"` behaves like microtask yield                           |
| `requestIdleCallback`                     | scheduler mode `"idle"`                      |                                                  🟡 Optional | `"idle"` behaves like microtask yield                          |
| WebSocket-like object (`send` or `emit*`) | default WS dispatcher                        |   ✅ Required *if you use* `kind:"ws"` and default dispatcher | You must supply `opts.ws.dispatcher`                           |

The module explicitly feature-detects these in its environment shims. 

---

# **4. Persistence Adapter Compatibility**

`createOfflineQueue()` supports three persistence modes:

* `"memory"` (default)
* `"localstorage"`
* `"indexeddb"` 

## **4.1 Automatic fallback rules** ✅ Confirmed

Storage adapter selection is:

* If `opts.storage === "indexeddb"` **and** `indexedDB` exists → IndexedDB store
* Else if `opts.storage === "localstorage"` **and** `localStorage` exists → localStorage store
* Else → memory store 

This means:

* Asking for `"indexeddb"` on a browser without IndexedDB **does not throw** — it silently falls back to memory.
* Asking for `"localstorage"` where `localStorage` is missing **does not throw** — it silently falls back to memory.

## **4.2 Memory store** ✅ Confirmed

* Uses `Map` internally (in-memory only, cleared on page refresh) 
* Accepts any JS payload type (no JSON serialization needed)

Use this when:

* You want queue semantics but **do not need persistence**
* You are running in SSR / Node-like contexts

## **4.3 localStorage store** ✅ Confirmed (with important constraints)

The localStorage adapter stores the full job list under:

* `rnr:offlineq:${namespace}`

Compatibility implications:

* **JSON-only**: localStorage persistence uses `JSON.stringify()` / `JSON.parse()` for the entire array. Non-serializable payloads will be dropped/flattened by JSON rules, or serialization may fail.
* **Quota / permission failures are swallowed**: read/write errors are caught and ignored, which can look like “the queue forgets items” in restricted contexts.

> **Tip**
> If you’re in an environment where storage access is unreliable (embedded webviews, strict privacy modes), prefer:
>
> * `storage:"memory"` **or**
> * `storage:"indexeddb"` (if available and stable for your target)

## **4.4 IndexedDB store** ✅ Confirmed

IndexedDB is used as a durable job store:

* DB name: `rnr_offlineq_${namespace}`
* Store: `"jobs"` with `keyPath: "id"`
* Indices are *attempted* for `meta.nextAt` and `meta.priority` (best-effort)

Compatibility implications:

* IndexedDB stores structured-clone-able payloads; functions and certain complex objects are not storable.
* Errors opening DB are not globally fatal at import time (feature detection controls whether it’s used), but runtime operations can still fail if the browser denies access.

> **Note**
> The module chooses IndexedDB only if `typeof indexedDB !== "undefined"`. It does not probe “is it usable in this context?” beyond that.  

---

# **5. Scheduler Mode Compatibility**

The queue supports cooperative “slicing” with three modes:

* `"microtask"` (default)
* `"raf"`
* `"idle"` 

## **5.1 Mode fallback behavior** ✅ Confirmed

* `"raf"` requires `requestAnimationFrame`
* `"idle"` requires `requestIdleCallback`
* If those APIs are missing, yielding falls back to microtask behavior (no hard crash). 

## **5.2 Shared policy with directives (RawNode integration)** ✅ Confirmed

If `directives.js` exposes `getDirectiveSchedulerPolicy()`, this module reads it and uses it to set:

* `DEFAULT_SCHED_MODE`
* `DEFAULT_SLICE_MS` 

This makes the queue’s drain cadence align with directive compilation/render budgets in a “full RawNode Reactive” app.

---

# **6. Network & Transport Compatibility**

## **6.1 Default HTTP dispatcher (`kind:"http"`)** ✅ Confirmed

If you enqueue `{ kind: "http", payload: ... }` and you did not provide `opts.http.dispatcher`, the module uses a built-in dispatcher that:

* Requires `fetch()`
* Adds an idempotency header (default `"Idempotency-Key"`) when configured
* Treats `2xx` as success
* Treats `409` and `412` as success (idempotent replay)
* Treats `429` and `>=500` as retryable failures
* Returns `http_${status}` errors otherwise 

If your environment does not provide `fetch`, you must provide a custom dispatcher:

```js
createOfflineQueue({
  http: {
    dispatcher: async (item) => {
      // your fetch/xhr/bridge here
      return { ok: true, acked: true };
    }
  }
});
```

## **6.2 Default WS dispatcher (`kind:"ws"`)** ✅ Confirmed

If you enqueue `{ kind:"ws" }` items, the default WS dispatcher expects a WebSocket-ish object from either:

* `payload.ws` (preferred), or
* `globalThis.__rawnodeWS` (fallback) 

It supports multiple capability shapes:

1. `ws.emitALO(event, data, { deadlineMs })` (preferred)
2. `ws.emitAck(event, data, timeoutMs)`
3. `ws.emit(event, data)` (fire-and-forget)
4. `ws.send(JSON.stringify(pkt))` (native WebSocket frame) 

It may optionally call `fetch(wsCfg.ackBridgeUrl, ...)` if `ackBridgeUrl` is configured. 

> **Warning**
> If you plan to use the default WS dispatcher, your runtime must provide:
>
> * a compatible ws client instance **and**
> * `fetch()` if you enable `ackBridgeUrl`

---

# **7. SSR / Node / Non-Browser Runtimes**

## **7.1 Import safety** ✅ Confirmed

At import time, the module guards many browser globals using `typeof ... !== "undefined"`, so importing it in non-browser contexts is generally safe (no immediate ReferenceErrors). 

## **7.2 “Online” detection in SSR** ✅ Confirmed (and important)

`isOnline()` behaves like this:

* If `navigator.onLine` exists → returns that
* Otherwise → returns `true` (“SSR or unknown → assume online”) 

**Implication:** In SSR/Node-like runtimes, the queue will consider itself “online” unless you explicitly pause it or use dispatchers that know they are offline.

> **Best practice (SSR hardening)**
> If you ever create the queue during SSR, do one of the following immediately:
>
> * call `pause()` right after creation, then `resume()` on the client, **or**
> * provide dispatchers that are explicitly no-ops on the server, **or**
> * only create the queue inside a browser-only entrypoint (hydration boundary)

## **7.3 Auto-drain triggers in SSR**

* The queue bootstraps persisted jobs and calls `requestDrain()` automatically. 
* It only attaches a browser “online” listener if `addEventListener` exists, so SSR won’t wire up that listener. 

---

# **8. WordPress / Embedded Context Constraints**

## **8.1 Storage may be present but unusable** ✅ Confirmed behavior pattern

The module’s storage selection uses “exists” checks (`typeof localStorage !== "undefined"`, `typeof indexedDB !== "undefined"`), but cannot guarantee the environment permits access.  

In restrictive contexts (certain iframes, privacy modes, locked-down webviews):

* localStorage reads/writes can fail (the adapter catches and swallows errors)
* IndexedDB open/transactions can fail (errors can surface as rejected promises)

**Recommendation for embedded/WordPress:** default to `storage:"memory"` unless you’ve validated persistence in your deployment environment.

## **8.2 Script loading & pathing**

Because this module imports internal files by relative path:

* `./effect-shim.js` (required)
* `./directives.js` (required)
* `./defer-dom.js` (optional, dynamic import) 

…you must ensure those files are deployed alongside `offline-queue.js` with matching paths (or configured via bundler aliasing).

---

# **9. Optional Defer-DOM Integration Compatibility**

## **9.1 Dynamic import is best-effort** ✅ Confirmed

The module tries to load `./defer-dom.js` asynchronously and ignores failures. 

So:

* If `defer-dom.js` is missing → no crash, the integration just becomes a no-op.
* If it loads successfully → some optional integration points activate.

## **9.2 `withDomGate()` call shape** ✅ Confirmed (potential mismatch)

`api.withDomGate(fn)` behaves like:

* If no defer-dom module / no `deferMorph` export → just executes `fn()`
* Otherwise → calls `deferDomMod.deferMorph(fn)` 

> **Warning**
> In the provided `defer-dom.js` dependency, `deferMorph` is defined as:
> `deferMorph(root, toNodeOrHtml, opts)` — it expects a **DOM root** and a **node/html target**, not a single function.
>
> That means `withDomGate(fn)` will likely throw if `defer-dom.js` is present and `deferMorph` is available (because it is called with the wrong argument shape).
>
> Treat `withDomGate()` as **🧪 Experimental / optional** until its call signature is aligned.

---

# **10. Summary**

Compatibility takeaways:

* **Target:** ES2020+ browsers using **ES modules**. 
* **Persistence:** memory/localStorage/IndexedDB; **falls back to memory** if requested storage API is missing. 
* **Default dispatchers:** assume `fetch` and (for WS) a compatible ws client or `.send()` interface.  
* **SSR:** import is generally safe, but `isOnline()` defaults to `true` when `navigator` is missing; consider pausing during SSR. 
* **Cross-tab:** BroadcastChannel-based wake/ping is best-effort; missing BC simply disables sync. 

---

# **CHAPTER 11 COMPLETE**

Reply: **“Begin Chapter 12”** to continue.
