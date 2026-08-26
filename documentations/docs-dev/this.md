Yep — let’s ship the “limit push” set **now**: **(1) Request/Response pooling for wrapped routes**, **(2) per-route precomputed responses**, and **(3) Ultra mode v2: precompiled raw dispatch**.

I’m basing the patches below on the versions you shared where:

* `Kernel.handle()` is the fast non-async pipeline (no per-request Promise wrapping)【turn41file4†rawnode-src-http-full-code.txt†L33-L90】
* `Kernel.handleUltra()` does a raw fast-path and otherwise falls back to wrapped execution【turn41file0†Kernel.js†L58-L112】
* `Router` already has allocation-free matching via `_matchOut` and a lazy `_compileRoute()` pipeline【turn41file12†rawnode-src-http-full-code.txt†L64-L115】【turn41file7†Router.js†L24-L60】

---

## 1) Request pooling (wrapped routes)

### File: `./Request.js`

Right now `Request.capture()` always allocates a new Request【turn41file8†rawnode-src-http-full-code.txt†L96-L99】. Replace it with a tiny pool and a `_reset()` method.

**Patch (drop-in replacement for constructor + static capture):**

```js
// Add near the top (after constants / helpers)
const REQ_POOL_MAX = 8192;
const REQ_POOL = [];

export class Request {
  constructor(rawReq) {
    // Allocate once per Request instance
    this.query = Object.create(null);

    // Hot fields (set/reset per request)
    this.raw = null;
    this.method = "";
    this.url = "";
    this.headers = Object.create(null);

    // Per-request state
    this.body = undefined;
    this.params = null;
    this.user = null;

    this.app = null;
    this.session = null;

    // Caches
    this._path = null;
    this._queryParsed = false;

    if (rawReq) this._reset(rawReq);
  }

  _reset(rawReq) {
    this.raw = rawReq;
    this.method = rawReq ? rawReq.method : "";
    this.url = rawReq ? rawReq.url : "";
    this.headers = rawReq ? (rawReq.headers || {}) : Object.create(null);

    this.body = undefined;
    this.params = null;
    this.user = null;

    this.app = null;
    this.session = null;

    this._path = null;

    // Clear query object if we ever parsed it
    if (this._queryParsed) {
      const q = this.query;
      for (const k in q) delete q[k];
    }
    this._queryParsed = false;

    return this;
  }

  static capture(rawReq) {
    const req = REQ_POOL.pop();
    if (req) return req._reset(rawReq);
    return new Request(rawReq);
  }

  static release(req) {
    if (!req) return;
    req._reset(null);
    if (REQ_POOL.length < REQ_POOL_MAX) REQ_POOL.push(req);
  }

  // ... keep the rest of your Request methods unchanged ...
}
```

---

## 2) Response pooling + auto-release on `finish/close`

### File: `./Response.js`

Your current `Response` is a wrapper and `headersSent` is used as “ended” (guarding double `end()`)【turn41file8†rawnode-src-http-full-code.txt†L21-L28】. We’ll keep that behavior, and add:

* `Response.capture(rawRes, app, req)` — reuse Response objects
* auto-release of **both** Response and Request on rawRes `finish/close`

**Patch (add at the top of `Response.js`):**

```js
import { Request } from "./Request.js";

const RES_POOL_MAX = 8192;
const RES_POOL = [];

const RN_REQ = "__rn_req";
const RN_RES = "__rn_res";

function releaseFromRaw() {
  const raw = this;
  const res = raw[RN_RES];
  const req = raw[RN_REQ];

  // prevent double-release
  raw[RN_RES] = null;
  raw[RN_REQ] = null;

  raw.removeListener("finish", releaseFromRaw);
  raw.removeListener("close", releaseFromRaw);

  if (res) Response.release(res);
  if (req) Request.release(req);
}
```

**Patch (add these methods inside `export class Response { ... }`):**

```js
  _reset(rawRes, app, req) {
    this.raw = rawRes;
    this.app = app;
    this.req = req;
    this.headersSent = false;
    return this;
  }

  static capture(rawRes, app, req) {
    const pooled = RES_POOL.pop();
    const res = pooled ? pooled._reset(rawRes, app, req) : new Response(rawRes, app, req);

    // auto-release both Request and Response after the response completes
    rawRes[RN_RES] = res;
    rawRes[RN_REQ] = req;
    rawRes.on("finish", releaseFromRaw);
    rawRes.on("close", releaseFromRaw);

    return res;
  }

  static release(res) {
    if (!res) return;
    res.raw = null;
    res.app = null;
    res.req = null;
    res.headersSent = false;

    if (RES_POOL.length < RES_POOL_MAX) RES_POOL.push(res);
  }
```

✅ No other code needs to manually call `release()` — the response lifecycle does it.

---

## 3) Kernel: use pooled wrappers + shared onError + Ultra v2 raw dispatch

### File: `./Kernel.js`

#### 3.1 Use `Response.capture()` instead of `new Response(...)`

Right now you do:

* `const request = Request.capture(rawReq);`
* `const response = new Response(rawRes, ...)`【turn41file4†rawnode-src-http-full-code.txt†L36-L39】

Change to:

```js
const request = Request.capture(rawReq);
const response = Response.capture(rawRes, this.app, request);
```

…and do the same in the wrapped portion of `handleUltra()` where you currently allocate `new Response(...)`【turn41file0†Kernel.js†L107-L112】.

#### 3.2 Replace per-request `onError` closures with one shared handler

You currently allocate a new `onError` closure per request in both `handle()` and `handleUltra()`【turn41file4†rawnode-src-http-full-code.txt†L58-L65】【turn41file0†Kernel.js†L18-L25】.

Add a precomputed error payload once:

```js
const INTERNAL_ERROR_JSON = Buffer.from('{"error":"Internal Server Error"}');
const INTERNAL_ERROR_JSON_HEADERS = Object.freeze({
  "Content-Type": "application/json; charset=utf-8",
  "Content-Length": String(INTERNAL_ERROR_JSON.length),
});
```

Then in the `Kernel` constructor, add:

```js
this._onError = (err, req, res) => {
  try {
    if (!res || res.headersSent) return;
    res.writeHead(500, INTERNAL_ERROR_JSON_HEADERS);
    res.end(INTERNAL_ERROR_JSON);
  } catch (_) {}
};
```

Now update `handle()` to use it:

* Replace `const onError = (err) => { ... }` with:

```js
const onError = this._onError;
```

* Update calls that currently do `onError(err)` to pass req/res:

```js
if (err) return onError(err, request, response);
...
if (sessErr) return onError(sessErr, request, response);
...
this.router.dispatch(request, response, onError);
```

This matches the next Router patch (onError becomes `(err, req, res)`).

#### 3.3 Ultra mode v2: call a precompiled `route._ultra` function (no branching soup)

Right now your ultra raw path checks 4 conditions every request and then calls `route.handler(...)`【turn41file0†Kernel.js†L72-L105】.

Replace that whole `if (...) { ... }` block with:

```js
const ultra = route._ultra;
if (ultra) {
  ultra(rawReq, rawRes, app, params);
  return;
}
```

That’s the entire “Ultra v2” dispatch: after match, it’s basically one property read + one call.

---

## 4) Router: Ultra v2 compilation + precomputed responses + onError signature

### File: `./Router.js`

#### 4.1 Add `route._ultra` field

Your route object currently ends with `_raw: false`【turn41file12†rawnode-src-http-full-code.txt†L1-L3】. Add `_ultra: null`:

```js
const route = {
  method,
  path: fullPath,
  handler,
  middleware: groupMw ? groupMw.slice() : [],
  _compiled: null,
  _controllerInstance: null,

  // Precompiled raw ultra dispatcher (set by .raw() when eligible)
  _ultra: null,

  // Eligible for Kernel.handleUltra raw fast-path (if no middleware)
  _raw: false
};
```

#### 4.2 Invalidate `_ultra` when middleware is added

In `middleware(middleware)` you already invalidate `_compiled`【turn41file12†rawnode-src-http-full-code.txt†L17-L24】. Also nuke `_ultra`:

```js
lastRoute._compiled = null;
lastRoute._ultra = null;
```

#### 4.3 Compile ultra dispatcher when `.raw()` is called

Your current `.raw()` only sets `_raw = true`【turn41file12†rawnode-src-http-full-code.txt†L35-L39】. Replace with:

```js
raw() {
  const lastRoute = this._lastRoute;
  if (lastRoute) {
    lastRoute._raw = true;
    lastRoute._ultra = this._compileUltra(lastRoute);
  }
  return this;
}
```

#### 4.4 Add `_compileUltra(route)` internal method

Add this method somewhere in Router internals (before `_compileHandler` is a good spot):

```js
const ULTRA_INTERNAL_ERROR = Buffer.from("Internal Server Error");

_compileUltra(route) {
  // Only raw + no middleware + plain function handler (no controller arrays)
  if (route._raw !== true) return null;
  if (route.middleware && route.middleware.length) return null;

  const h = route.handler;
  if (typeof h !== "function") return null;
  if (Array.isArray(h)) return null;

  return (rawReq, rawRes, app, params) => {
    rawReq.app = app;
    rawReq.params = params;

    try {
      const r = h(rawReq, rawRes);
      if (r && typeof r.then === "function") {
        r.catch(() => {
          try {
            if (!rawRes.headersSent) {
              rawRes.statusCode = 500;
              rawRes.end(ULTRA_INTERNAL_ERROR);
            }
          } catch (_) {}
        });
      }
    } catch (_) {
      try {
        if (!rawRes.headersSent) {
          rawRes.statusCode = 500;
          rawRes.end(ULTRA_INTERNAL_ERROR);
        }
      } catch (_) {}
    }
  };
}
```

Now Kernel’s ultra path can just call `route._ultra(...)`.

---

## 5) Router: precomputed static JSON/text responses (buffer + headers)

Add these helpers to Router (public API section is fine):

```js
static precomputedText(text, options = {}) {
  const status = options.status ?? 200;
  const buf = Buffer.isBuffer(text)
    ? text
    : Buffer.from(String(text), options.encoding || "utf8");

  const headers = Object.assign(Object.create(null), options.headers || null);
  if (!headers["Content-Type"] && !headers["content-type"]) {
    headers["Content-Type"] = options.contentType || "text/plain; charset=utf-8";
  }
  if (!headers["Content-Length"] && !headers["content-length"]) {
    headers["Content-Length"] = String(buf.length);
  }

  return function precomputed(req, res) {
    res.writeHead(status, headers);
    if (req.method === "HEAD") return res.end();
    res.end(buf);
  };
}

static precomputedJson(obj, options = {}) {
  const status = options.status ?? 200;
  const json = options.stringify ? options.stringify(obj) : JSON.stringify(obj);
  const buf = Buffer.from(json);

  const headers = Object.assign(Object.create(null), options.headers || null);
  if (!headers["Content-Type"] && !headers["content-type"]) {
    headers["Content-Type"] = options.contentType || "application/json; charset=utf-8";
  }
  if (!headers["Content-Length"] && !headers["content-length"]) {
    headers["Content-Length"] = String(buf.length);
  }

  return function precomputed(req, res) {
    res.writeHead(status, headers);
    if (req.method === "HEAD") return res.end();
    res.end(buf);
  };
}

// Convenience registration helpers (auto .raw())
getText(path, text, options) {
  return this.add("GET", path, Router.precomputedText(text, options)).raw();
}

getJson(path, obj, options) {
  return this.add("GET", path, Router.precomputedJson(obj, options)).raw();
}
```

These handlers are:

* **zero allocations per request** (no stringify, no header building)
* eligible for `route._ultra` (because they’re plain functions and no middleware)

---

## 6) Router: change `onError` signature to `(err, req, res)`

In `_compileRoute()`, you currently do `onError(err)` and `r.catch(onError)`【turn41file7†Router.js†L26-L56】.

Update it so it always calls:

* `onError(err, req, res)`
* and for promise catches: `r.catch((e) => onError(e, req, res))`

Minimal edits:

* In the “no middleware” fast-path:

```js
if (stack.length === 0) {
  return (req, res, onError) => {
    try {
      const r = handler(req, res);
      if (r && typeof r.then === 'function') r.catch((e) => onError(e, req, res));
    } catch (e) {
      onError(e, req, res);
    }
  };
}
```

* In the middleware pipeline:

```js
const next = (err) => {
  if (err) return onError(err, req, res);
  ...
  try {
    const r = handler(req, res);
    if (r && typeof r.then === 'function') r.catch((e) => onError(e, req, res));
  } catch (e) {
    onError(e, req, res);
  }
};
```

This matches your new shared Kernel handler (`this._onError(err, req, res)`).

---

## How you use it after patches

### Precomputed JSON/text routes

```js
router.getText("/ping", "pong");
router.getJson("/health", { ok: true }, {
  headers: { "Cache-Control": "public, max-age=60" }
});
```

Both become Ultra-v2 eligible automatically (GET, no middleware, raw + compiled).

### Pooling behavior reminder

Pooling is safe **as long as app code does not keep references to `req`/`res` after the request ends** (same rule most high-perf servers have). Your wrappers will be reused after `finish/close`.

---

## What you’ll feel in benchmarks

* **Pooling**: reduces GC pressure under sustained load (especially when responses are short and throughput is high).
* **Precomputed routes**: makes “health/ping/version/static JSON config” basically just `writeHead + end` with a pre-built Buffer.
* **Ultra v2**: reduces hot-path branching in `handleUltra()` to “match + call compiled function”.

If you want the next step after this: the biggest remaining “real” win is **JSON body parsing** (SIMD-style / native) like you hinted — routing/matching is already extremely tight in your current trie setup.
