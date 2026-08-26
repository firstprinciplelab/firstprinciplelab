# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 9 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`Model.js` is not a DOM renderer, template engine, sanitizer, router, authentication layer, authorization layer, or validation framework.

It is a **frontend model/data layer**.

That matters because its security responsibilities are specific:

* building URLs safely
* serializing request bodies predictably
* preserving structured HTTP errors
* keeping cache data raw and serializable
* avoiding accidental persistence of live model instances
* supporting route-param constraints through `bindParam()`
* making transport overrides explicit

This chapter documents the safety guarantees the module actually provides, the risks it does **not** solve for you, and the hardening patterns that should be used in production applications.

---

# **2. Security Philosophy of `Model.js`**

The security model of `Model.js` is best summarized as:

> **Make data transport predictable, but do not pretend the model layer can sanitize the entire application.**

The module has several safe-by-design choices:

* item URL keys are encoded with `encodeURIComponent()`
* query strings are built with `URLSearchParams`
* non-`FormData` request bodies are JSON-serialized by default
* failed HTTP responses become structured `HttpError` objects
* cache storage uses raw JSON-like objects, not live class instances
* `bindParam()` avoids Store-level caching of live model instances
* route param constraints can be passed through `where`

But it also intentionally leaves several responsibilities to the app:

* authorization
* CSRF token policy
* server-side validation
* output escaping
* HTML sanitization
* sensitive-data redaction
* cache invalidation policy
* custom fetcher hardening

That separation is healthy. `Model.js` gives you a disciplined data layer, not a false sense of full-stack security.

---

# **3. Safety Surface Overview**

| Area             | Built-In Protection                                               | Still Your Responsibility                                                  |
| ---------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Item URL keys    | `showUrl()` encodes the dynamic path segment                      | Use correct endpoint and avoid trusting user-controlled route keys blindly |
| Query strings    | `list()` uses `URLSearchParams` through `toQueryString()`         | Validate allowed filters server-side                                       |
| Request bodies   | Built-in `request()` JSON-serializes non-`FormData` bodies        | Avoid sending secret/internal fields through `toJSON()`                    |
| Failed responses | Built-in `request()` throws `HttpError(status, message, payload)` | Do not leak sensitive payloads into user-facing UI                         |
| Cache storage    | `upsert()` stores raw objects, not model instances                | Avoid caching sensitive attributes in persistent/broadcast caches          |
| Identity map     | In-memory only                                                    | Clear identities on auth/session boundaries                                |
| Route params     | `bindParam()` supports `where` constraints                        | Define constraints for public route keys                                   |
| Custom transport | `fetcher` hook is explicit                                        | Re-implement safe parsing, headers, credentials, and errors yourself       |

---

# **4. URL Handling Safety**

`Model.js` builds URLs through two methods:

```js
static indexUrl()
static showUrl(key)
```

The collection URL comes from `static endpoint`.

The item URL is built from:

```js
joinUrl(this.indexUrl(), encodePathSegment(key))
```

Where `encodePathSegment(key)` uses:

```js
encodeURIComponent(String(key ?? ""))
```

---

## **4.1 What this protects against**

Encoding the dynamic path segment protects against malformed path values such as:

```txt
hello world
a/b
../../admin
?x=1
```

For example:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

console.log(Doc.showUrl("a/b"));
// "/api/docs/a%2Fb"

console.log(Doc.showUrl("../../admin"));
// "/api/docs/..%2F..%2Fadmin"
```

The key remains a **single encoded segment**, not a path that can break out into another route segment.

---

## **4.2 What this does not protect against**

This does **not** prove that a route value is allowed.

For example:

```js
await Doc.findByRouteKey("private-admin-doc");
```

may produce a safely encoded URL, but the server still must decide whether the current user is allowed to read that document.

### **Required server-side controls**

Always enforce:

* authentication
* authorization
* ownership checks
* tenant boundaries
* record visibility rules

on the backend.

> **Warning**
> URL encoding prevents path-shape corruption. It does **not** provide authorization.

---

# **5. Query String Safety**

`Model.list(params)` builds the query string using `URLSearchParams`.

The conversion rules are:

* `null` and `undefined` values are skipped
* arrays become repeated keys
* scalar values are stringified
* empty query objects produce no suffix

Example:

```js
await Doc.list({
  page: 2,
  tag: ["js", "reactive"],
  q: "RawNode docs"
});
```

Produces a URL shaped like:

```txt
/api/docs?page=2&tag=js&tag=reactive&q=RawNode+docs
```

---

## **5.1 What this protects against**

Using `URLSearchParams` avoids fragile manual string concatenation such as:

```js
"/api/docs?q=" + userInput
```

That prevents malformed query strings caused by characters like:

```txt
&
=
?
#
spaces
```

---

## **5.2 What this does not protect against**

Query-string encoding does **not** validate whether the filter is safe, allowed, or meaningful.

A user could still send:

```js
await Doc.list({
  role: "admin",
  includeDeleted: true,
  tenant_id: "other-tenant"
});
```

The frontend can encode that safely, but the backend must reject unauthorized filters.

### **Production rule**

Treat every query parameter as untrusted input on the server.

---

# **6. Route-Key Trust Boundaries**

Route keys are convenient, especially with slugs:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

Then:

```js
doc.toRouteKey();
Doc.findByRouteKey("intro-to-rawnode");
```

becomes natural.

But route keys often come from public URLs. That makes them user-controlled input.

---

## **6.1 Use `where` constraints in `bindParam()`**

When binding route params, use the `where` option whenever possible:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i,
  ttlMs: 60_000
});
```

This rejects obviously invalid route values before resolution.

---

## **6.2 Good route-key constraints**

### **Slug**

```js
where: /^[a-z0-9-]+$/i
```

### **UUID-like**

```js
where: /^[0-9a-f-]{36}$/i
```

### **Numeric ID**

```js
where: /^\d+$/
```

### **Custom function**

```js
where: (value) => {
  const s = String(value);
  return s.length >= 3 && s.length <= 80 && /^[a-z0-9-]+$/i.test(s);
}
```

---

## **6.3 Why constraints matter**

Constraints reduce:

* accidental bad requests
* noisy logs
* route probing
* malformed route values
* cache pollution from obviously invalid keys

They do **not** replace server authorization.

> **Important**
> `where` is a client-side or Store-side constraint. It is helpful, but it is not a security boundary by itself.

---

# **7. Request Body Safety**

The built-in `request()` method has predictable body behavior.

If `opts.body` is present and not `FormData`:

* `Content-Type` defaults to `application/json`
* string bodies are sent as-is
* non-string bodies are `JSON.stringify(...)`-ed

If `opts.body` is `FormData`, the module does not force JSON headers.

---

## **7.1 Safe default JSON behavior**

```js
await Doc.request("POST", "/api/docs", {
  body: {
    title: "Hello",
    slug: "hello"
  }
});
```

The built-in path sends JSON with a `Content-Type` header unless one was already provided.

---

## **7.2 FormData behavior**

```js
const form = new FormData();
form.append("title", "Upload");
form.append("file", file);

await Doc.request("POST", "/api/docs", {
  body: form
});
```

Because `FormData` is detected, the module leaves the body alone.

This is correct because browsers need to set multipart boundaries themselves.

---

## **7.3 What to watch for**

`save()` sends:

```js
this.toJSON()
```

That means **every top-level attribute in `_attrs`** is part of the outgoing payload.

### **Risky example**

```js
const user = new User({
  id: 1,
  name: "Ada",
  role: "admin",
  internal_notes: "Do not expose",
  auth_token: "secret"
});

await user.save();
```

All of those fields are eligible to be sent.

---

## **7.4 Safer pattern: override `toJSON()` for write payloads**

If a model should not send every attribute, override `toJSON()`.

```js
class User extends Model {
  static endpoint = "/api/users";

  toJSON() {
    return {
      name: this.get("name"),
      email: this.get("email")
    };
  }
}
```

### **Why this helps**

It prevents accidental over-posting from the client.

### **Important tradeoff**

`toJSON()` is also used by dirty tracking, cache commits, and persistence flows. If you override it, understand that you are changing the model’s serialized state everywhere, not only in `save()`.

---

# **8. Mass Assignment and Over-Posting**

`Model.js` does not implement a fillable/guarded field system.

These methods accept arbitrary keys:

```js
set(key, value)
fill(obj)
constructor(attrs)
from(raw)
upsert(raw)
```

That is intentional. The model is a generic data layer.

But it means client code can easily create attributes the server should not accept.

---

## **8.1 Risky pattern**

```js
const user = await User.find(1);

user.fill({
  name: "New Name",
  role: "admin",
  is_superuser: true
});

await user.save();
```

The model layer does not know which fields are allowed.

---

## **8.2 Safer pattern: explicit form mapping**

```js
function applyProfileForm(user, form) {
  user.fill({
    name: form.name,
    bio: form.bio,
    timezone: form.timezone
  });
}
```

---

## **8.3 Safer pattern: subclass helper**

```js
class Profile extends Model {
  static endpoint = "/api/profile";

  applyForm(input = {}) {
    return this.fill({
      name: input.name,
      bio: input.bio,
      timezone: input.timezone
    });
  }

  toJSON() {
    return {
      name: this.get("name"),
      bio: this.get("bio"),
      timezone: this.get("timezone")
    };
  }
}
```

---

## **8.4 Server rule**

Even with careful frontend code, the server must still enforce allowed fields.

Frontend filtering improves UX and reduces accidental mistakes. It is not a replacement for server-side mass-assignment protection.

---

# **9. Cache Persistence and Sensitive Data**

This is the most important security topic for `Model.js`.

The module’s own comment is explicit:

> The cache stores raw JSON objects, not Model instances.

By default, `Model.getCache()` prefers:

1. `static cache`
2. `store.models`
3. `store.cache`

In the provided `Store.js`, `store.models` is a dedicated cache configured for model data and persistence/cross-tab behavior.

That means model records may be persisted and broadcast depending on the active cache.

---

## **9.1 What this means in practice**

If your API returns:

```js
{
  id: 1,
  name: "Ada",
  email: "ada@example.com",
  token: "secret-token",
  private_notes: "internal"
}
```

and you call:

```js
User.upsert(payload);
```

then the raw object may be written into the model cache.

If the default model cache persists or broadcasts, sensitive fields may live longer and travel farther than intended.

---

## **9.2 Do not cache secrets casually**

Avoid storing these in ordinary model attributes:

* access tokens
* refresh tokens
* API keys
* password reset tokens
* private admin notes
* highly sensitive personal data
* server-only authorization flags
* raw secrets returned by mistake

---

## **9.3 Safer pattern: sanitize server payload before `upsert()`**

```js
class User extends Model {
  static endpoint = "/api/users";

  static sanitize(raw = {}) {
    const {
      token,
      refresh_token,
      password_hash,
      internal_notes,
      ...safe
    } = raw || {};

    return safe;
  }

  static upsert(raw, opts) {
    if (Array.isArray(raw)) {
      return super.upsert(raw.map((row) => this.sanitize(row)), opts);
    }

    return super.upsert(this.sanitize(this._ingestPayload(raw)), opts);
  }
}
```

---

## **9.4 Safer pattern: use a non-persistent cache for sensitive models**

```js
const volatileCache = {
  map: new Map(),

  get(key) {
    return this.map.get(key);
  },

  set(key, value) {
    this.map.set(key, value);
    return value;
  },

  del(key) {
    this.map.delete(key);
  },

  has(key) {
    return this.map.has(key);
  },

  select(key) {
    return () => this.map.get(key);
  },

  subscribe() {
    return () => {};
  }
};

class SensitiveSession extends Model {
  static endpoint = "/api/session";
  static cache = volatileCache;
}
```

This keeps sensitive records out of the default persistent model cache.

---

# **10. Identity Map Safety**

The identity map is in-memory only.

That is good for persistence safety: live class instances are not serialized into cache.

But identity still has operational safety implications.

---

## **10.1 Clear identity on auth/session boundaries**

If the current user logs out or switches accounts, clear relevant identity maps.

```js
async function logout() {
  User.clearIdentityMap();
  Doc.clearIdentityMap();

  // Continue with app logout flow...
}
```

### **Why**

A live identity-mapped instance may still contain attributes from the previous session.

Even if the raw cache is cleared elsewhere, the identity map is separate in-memory state.

---

## **10.2 Forget sensitive records after use**

```js
const session = await Session.find("current");

// use it

Session.forgetIdentity(session.id());
```

This releases the live object from the identity map.

---

## **10.3 Be careful with dirty preservation**

Default identity config includes:

```js
preserveDirty: true
```

That protects local edits, but in some security-sensitive workflows, remote state should always win.

Example: permissions, roles, approval states, lock flags.

For those models:

```js
class PermissionState extends Model {
  static endpoint = "/api/permissions";
}

PermissionState.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: false
});
```

### **Why**

You do not want local unsaved edits to preserve stale privilege-like fields when fresh server data arrives.

---

# **11. Custom Fetcher Safety**

A custom `fetcher` is the most powerful extension point in the transport layer.

It is also the easiest place to accidentally remove built-in safety behavior.

When you define:

```js
static fetcher = async (method, url, opts) => {
  // ...
};
```

the built-in `request()` logic is bypassed.

That means you are now responsible for:

* JSON serialization
* `FormData` handling
* credentials policy
* CSRF headers
* auth headers
* response parsing
* `HttpError` behavior
* abort signal support

---

## **11.1 Safe custom fetcher baseline**

```js
import { Model, HttpError } from "./Model.js";

class ApiModel extends Model {
  static fetcher = async (method, url, opts = {}) => {
    const headers = {
      "Accept": "application/json",
      ...(opts.headers || {})
    };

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
      credentials: opts.credentials || "same-origin",
      signal: opts.signal
    });

    const ct = (res.headers.get("content-type") || "").toLowerCase();

    const payload = ct.includes("application/json")
      ? await res.json().catch(() => null)
      : await res.text().catch(() => null);

    if (!res.ok) {
      throw new HttpError(
        res.status,
        payload && typeof payload === "object" && payload.message
          ? payload.message
          : res.statusText,
        payload
      );
    }

    return payload;
  };
}
```

---

## **11.2 Add CSRF headers where your backend requires them**

`Model.js` does not automatically add CSRF tokens.

If your backend requires a CSRF header, add it through headers or a custom fetcher.

```js
class ApiModel extends Model {
  static endpoint = "/api";

  static csrfToken() {
    return document
      .querySelector('meta[name="csrf-token"]')
      ?.getAttribute("content") || "";
  }

  static fetcher = async (method, url, opts = {}) => {
    const headers = {
      "Accept": "application/json",
      ...(opts.headers || {})
    };

    const token = this.csrfToken();
    if (token) headers["X-CSRF-Token"] = token;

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

## **11.3 Preserve abort signal support**

Always pass:

```js
signal: opts.signal
```

when your custom fetcher uses `fetch()`.

Otherwise APIs like:

```js
await doc.refresh({ signal: controller.signal });
```

will appear to support cancellation but will not actually cancel the request.

---

# **12. Credentials and Same-Origin Requests**

The built-in fetch path uses:

```js
credentials: opts.credentials || "same-origin"
```

That is a sensible default for same-origin app APIs.

---

## **12.1 What it means**

Cookies and credentials are included for same-origin requests.

They are not automatically included for cross-origin requests unless you explicitly pass another credentials mode.

---

## **12.2 Production guidance**

For same-origin APIs:

```js
await Doc.find(1);
```

is usually appropriate.

For cross-origin APIs, define a clear policy:

```js
await Doc.request("GET", "https://api.example.com/docs/1", {
  credentials: "include",
  headers: {
    "Accept": "application/json"
  }
});
```

But only use cross-origin credentials when:

* the API is trusted
* CORS is configured correctly
* cookies are secure
* CSRF implications are understood

---

# **13. Error Payload Safety**

`HttpError` stores the parsed response payload:

```js
err.payload
```

This is very useful for validation and diagnostics.

It can also be unsafe if exposed directly.

---

## **13.1 Risky pattern**

```js
try {
  await doc.save();
} catch (err) {
  document.body.innerHTML = err.payload.message;
}
```

This is dangerous for two reasons:

1. error payloads may contain unsafe text
2. direct `innerHTML` insertion can create XSS risks

---

## **13.2 Safer UI pattern**

```js
try {
  await doc.save();
} catch (err) {
  if (err instanceof HttpError) {
    errorBox.textContent = err.message;
  } else {
    errorBox.textContent = "Something went wrong.";
  }
}
```

Use text insertion, not raw HTML.

---

## **13.3 Safer validation mapping**

```js
try {
  await doc.save();
} catch (err) {
  if (err instanceof HttpError && err.status === 422) {
    doc.errors = err.payload?.errors || {};
  } else {
    throw err;
  }
}
```

This keeps structured validation data in the model without rendering it unsafely.

---

# **14. XSS and Rendering Model Values**

`Model.js` itself does not insert HTML into the DOM.

That means it does not directly create XSS by rendering.

But model values often flow into views.

---

## **14.1 Safe rendering pattern**

```js
titleEl.textContent = doc.title;
```

or:

```js
titleEl.textContent = doc.get("title", "");
```

---

## **14.2 Risky rendering pattern**

```js
contentEl.innerHTML = doc.body;
```

This becomes risky if `doc.body` contains untrusted HTML.

---

## **14.3 Safer app-level rule**

Use escaped text by default.

Only render HTML when all of the following are true:

* the field is explicitly intended to contain HTML
* the source is trusted or sanitized
* the rendering layer has a deliberate “unsafe HTML” opt-in
* the backend also enforces sanitation or trust boundaries

> **Warning**
> `Model.js` does not sanitize model fields. Do not treat model instances as safe HTML containers.

---

# **15. Cache Poisoning and Payload Shape**

`Model._ingestPayload()` accepts common response envelopes:

* `{ data: ... }`
* `{ item: ... }`
* direct payload objects

`upsert()` then stores the resulting object if it has a primary key.

This is flexible, but flexible payload ingestion means the app should keep API responses disciplined.

---

## **15.1 Risk: unexpected fields enter cache**

If the server returns extra fields:

```js
{
  data: {
    id: 1,
    title: "Hello",
    debug_secret: "internal",
    can_delete_everything: true
  }
}
```

`upsert()` does not filter them.

---

## **15.2 Mitigation: sanitize or normalize per model**

```js
class Doc extends Model {
  static endpoint = "/api/docs";

  static normalize(raw = {}) {
    return {
      id: raw.id,
      slug: raw.slug,
      title: raw.title,
      body: raw.body,
      updated_at: raw.updated_at
    };
  }

  static upsert(raw, opts) {
    const data = this._ingestPayload(raw);

    if (Array.isArray(data)) {
      return super.upsert(data.map((row) => this.normalize(row)), opts);
    }

    return super.upsert(this.normalize(data || {}), opts);
  }
}
```

---

# **16. `bindParam()` Safety**

`bindParam()` intentionally avoids Store-level caching of live model instances by registering:

```js
cache: "none"
```

That is a safety-positive design because it prevents the Store param resolver from storing model instances in persistent/broadcast caches.

Instead:

* Store resolves the param
* `Model.findByRouteKey()` performs the model lookup
* `Model.upsert()` stores raw data only

---

## **16.1 Recommended route binding**

```js
class Product extends Model {
  static endpoint = "/api/products";
  static routeKeyName = "slug";
}

Product.bindParam("product", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i,
  ttlMs: 60_000
});
```

---

## **16.2 Avoid unconstrained public params**

Less safe:

```js
Product.bindParam("product", {
  routeParam: "slug"
});
```

Better:

```js
Product.bindParam("product", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i
});
```

---

## **16.3 Do not trust reverse serialization as authorization**

This is convenient:

```js
store.serializeParam("slug", product);
```

But it only serializes a value. It does not prove the current user can access the route.

---

# **17. Delete Safety and Stale Route Indexes**

`delete()` removes the primary raw record cache entry and forgets the identity entry.

It does **not** explicitly remove the route-key index entry.

---

## **17.1 Why this matters**

After deleting:

```js
await doc.delete();
```

the cache may still contain:

```txt
model:Doc:route:some-slug -> 123
```

while:

```txt
model:Doc:123
```

has been removed.

That stale route index can cause an extra cache lookup or confusing debugging state until it is overwritten, expired, or cleared.

---

## **17.2 Security impact**

This usually does **not** reveal deleted data by itself, because the primary raw record is gone.

But it can still be operationally confusing and may cause unnecessary requests.

---

## **17.3 Hardening options**

### **Use TTLs**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
  static cacheTtlMs = 60_000;
}
```

### **Clear identity after sensitive flows**

```js
Doc.clearIdentityMap();
```

### **Manually clear broader cache state if your cache supports it**

```js
Doc.getCache().clear();
```

Use this carefully because it clears more than one model.

---

# **18. SSR and Hydration Safety**

`Model.js` can be imported in non-browser environments as long as the imported Store/cache path is compatible.

The model itself uses browser-only APIs only in guarded or runtime-dependent places:

* `structuredClone` is checked before use
* `fetch` is checked before use
* `FormData` is checked before `instanceof`
* `URLSearchParams` is used for query construction

---

## **18.1 Server-side rendering concerns**

When using models during SSR:

* provide a `fetcher` if global `fetch` is not available
* avoid relying on browser-only persistent caches
* be careful not to serialize sensitive model cache snapshots into HTML
* avoid putting secrets in hydration state

---

## **18.2 Hydration state concern**

If server-rendered state includes model payloads, those payloads become visible to the browser.

That means SSR data should be treated as public-to-the-current-user client data.

Do not embed:

* tokens
* server secrets
* internal-only fields
* cross-tenant data
* admin-only fields not needed by the client

---

# **19. Production Hardening Checklist**

Use this checklist before shipping a model-heavy app.

## **19.1 Model subclass checklist**

* `endpoint` points to the intended collection URL
* `primaryKey` matches the backend canonical key
* `routeKeyName` is only set when the backend supports that route value
* `cacheTtlMs` is appropriate for the sensitivity and freshness of the data
* `useProxy` is acceptable for the codebase
* identity behavior is appropriate for the workload
* sensitive models use a non-persistent cache or sanitized payloads

---

## **19.2 Transport checklist**

* CSRF policy is handled where required
* auth headers are handled consistently
* `opts.signal` is preserved in custom fetchers
* non-OK responses still throw structured errors
* JSON vs `FormData` behavior is preserved
* credentials policy is intentional

---

## **19.3 Cache checklist**

* sensitive fields are not cached by default
* logout/session switches clear relevant cache and identity state
* route-key cache behavior is understood
* model data persistence is acceptable
* cross-tab/cross-device sync rules are appropriate

---

## **19.4 Rendering checklist**

* model values are rendered as text by default
* raw HTML rendering is explicitly opt-in
* error messages are not inserted with `innerHTML`
* server-provided fields are not assumed safe
* validation errors are mapped structurally, not rendered blindly

---

# **20. Safe Base Model Example**

A shared base model can enforce many production defaults.

```js
import { Model, HttpError } from "./Model.js";

export class ApiModel extends Model {
  static cachePrefix = "app";
  static cacheTtlMs = 60_000;

  static csrfToken() {
    if (typeof document === "undefined") return "";

    return document
      .querySelector('meta[name="csrf-token"]')
      ?.getAttribute("content") || "";
  }

  static fetcher = async function fetcher(method, url, opts = {}) {
    const headers = {
      "Accept": "application/json",
      ...(opts.headers || {})
    };

    const csrf = this.csrfToken();
    if (csrf) headers["X-CSRF-Token"] = csrf;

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
      credentials: opts.credentials || "same-origin",
      signal: opts.signal
    });

    const ct = (res.headers.get("content-type") || "").toLowerCase();

    const payload = ct.includes("application/json")
      ? await res.json().catch(() => null)
      : await res.text().catch(() => null);

    if (!res.ok) {
      throw new HttpError(
        res.status,
        payload && typeof payload === "object" && payload.message
          ? payload.message
          : res.statusText,
        payload
      );
    }

    return payload;
  };
}

ApiModel.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: true
});
```

Then individual models stay simple:

```js
class Doc extends ApiModel {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";

  toJSON() {
    return {
      title: this.get("title"),
      slug: this.get("slug"),
      body: this.get("body")
    };
  }
}
```

This pattern gives you:

* consistent transport
* consistent CSRF behavior
* consistent error handling
* predictable JSON serialization
* per-model payload allowlisting

---

# **21. Safety Anti-Patterns**

Avoid these in production.

---

## **21.1 Caching secrets in model attributes**

```js
User.upsert({
  id: 1,
  name: "Ada",
  access_token: "secret"
});
```

Avoid this unless the cache is explicitly non-persistent and non-broadcast.

---

## **21.2 Rendering model fields as raw HTML**

```js
content.innerHTML = doc.body;
```

Use text rendering or a deliberate sanitizer/unsafe-HTML policy outside `Model.js`.

---

## **21.3 Using route keys without constraints**

```js
Doc.bindParam("doc", { routeParam: "slug" });
```

Prefer:

```js
Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i
});
```

---

## **21.4 Overriding `fetcher` without preserving errors**

```js
static fetcher = async (method, url, opts) => {
  return fetch(url, { method }).then((r) => r.json());
};
```

This ignores:

* request body
* headers
* credentials
* abort signals
* non-OK status handling

---

## **21.5 Treating frontend filtering as security**

```js
doc.fill(allowedFieldsOnly);
```

Good for UX. Not sufficient for security.

The server must still validate and authorize everything.

---

# **22. Summary**

`Model.js` has a practical, disciplined safety model.

It does several important things well:

* encodes item URL path segments
* builds query strings safely
* serializes JSON request bodies predictably
* keeps cache entries raw instead of storing live instances
* preserves structured HTTP errors
* avoids Store-level caching of model instances in `bindParam()`
* supports route-param constraints
* keeps identity maps in memory only

But it intentionally does **not** solve everything.

Production applications must still handle:

* server-side authorization
* server-side validation
* CSRF policy
* safe rendering and escaping
* sensitive-data redaction
* cache persistence decisions
* custom fetcher correctness
* logout/session cleanup

The safest way to use `Model.js` is to treat each model subclass as a **data contract**:

* define exactly where it loads from
* define exactly how it identifies records
* define exactly what it serializes
* define exactly how long it may be cached
* define exactly whether it can persist sensitive fields

Chapter 10 will cover **Compatibility**, including browser APIs, SSR behavior, fetch/FormData/URLSearchParams requirements, Store/cache assumptions, and RawNode/WordPress environment notes.

---

Reply: **“Begin Chapter 10”** to continue.
