# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 8 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`Model.js` is compact, but it coordinates a surprising number of moving parts:

* raw cache storage
* live model instances
* identity reuse
* route-key lookups
* request serialization
* response ingestion
* lifecycle events
* Store param binding

When something goes wrong, the failure is rarely “random.” It usually falls into one of a handful of predictable buckets:

* the wrong key is being used
* the wrong URL is being built
* the cache contains something different from what you expect
* identity reuse is hiding or preserving state
* dirty tracking is working differently than assumed
* a custom fetcher changed the transport contract
* Store param binding is misconfigured

This chapter gives you a practical debugging framework for all of those cases.

---

# **2. The Debugging Mindset for `Model.js`**

The safest way to debug this module is to treat it as **three layers**:

## **Layer 1 — Transport**

Questions:

* What URL was requested?
* What method was used?
* What payload was sent?
* What payload came back?
* Was an `HttpError` thrown?

## **Layer 2 — Raw cache**

Questions:

* What raw object is stored under the record cache key?
* What route-key → ID mapping exists?
* Did `upsert()` write what you expected?
* Did `delete()` actually remove the raw record?

## **Layer 3 — Live instance**

Questions:

* Is this the same identity-mapped object as before?
* Is the model dirty?
* Is `_original` what you think it is?
* Is proxy mode affecting what you see?

When debugging, start with the layer closest to the symptom.

> **Tip**
> If the wrong network request is going out, inspect transport first.
> If the network response is correct but the UI is wrong, inspect cache and identity next.

---

# **3. Fast Debug Checklist**

Before diving deep, run this quick checklist.

## **3.1 One-minute checklist**

* Is `static endpoint` defined correctly?
* Is `primaryKey` correct?
* Is `routeKeyName` correct?
* Is the backend item URL pattern compatible with `showUrl()`?
* Are you accidentally using `commit()` when you meant `save()`?
* Are you accidentally reading a stale identity-mapped instance?
* Are top-level arrays/objects/Dates making dirty tracking look strange?
* Did a custom `fetcher` change error or parsing behavior?
* Is the Store actually compatible with `bindParam()`?

## **3.2 Immediate inspection snippet**

```js
function debugModel(ModelClass, keyOrId) {
  const cache = ModelClass.getCache();

  const idKey = ModelClass.cacheKey(keyOrId);
  const routeKey = ModelClass.routeIndexKey(keyOrId);

  console.log("Model:", ModelClass.modelName());
  console.log("Primary cache entry:", cache?.get?.(idKey));
  console.log("Route index entry:", cache?.get?.(routeKey));
  console.log("Identity instance:", ModelClass.getIdentity(keyOrId));
}
```

This is not magic, but it gives you a fast view into the most common problem areas.

---

# **4. Inspecting the Right State**

A large amount of debugging pain disappears once you inspect the correct representation.

---

## **4.1 Inspect raw cache state**

Use `getCache()` with `cacheKey(id)` and `routeIndexKey(routeValue)`.

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

function inspectDocCache(id, slug) {
  const cache = Doc.getCache();

  console.log("Raw record:", cache.get(Doc.cacheKey(id)));
  console.log("Route index:", cache.get(Doc.routeIndexKey(slug)));
}
```

### **When to use this**

* `findByRouteKey()` is returning the wrong record
* cache hits seem stale
* delete seems incomplete
* route lookups behave inconsistently

---

## **4.2 Inspect live identity state**

Use `getIdentity(id)`.

```js
function inspectLiveDoc(id) {
  const doc = Doc.getIdentity(id);

  console.log("Live instance:", doc);
  console.log("Dirty:", doc?.isDirty?.());
  console.log("Dirty keys:", doc?.dirtyKeys?.());
  console.log("Current JSON:", doc?.toJSON?.());
}
```

### **When to use this**

* multiple screens seem to “share” the same object unexpectedly
* unsaved edits survive refreshes
* you suspect identity preservation is involved

---

## **4.3 Inspect the current instance correctly**

When proxy mode is enabled, logging the instance directly can be misleading because enumeration includes both internal fields and attribute keys.

### **Better**

```js
console.log(doc.toJSON());
console.log(doc.isDirty());
console.log(doc.dirtyKeys());
console.log(doc.exists);
```

### **Less useful**

```js
console.log(doc);
console.log({ ...doc });
```

### **Why**

`toJSON()` shows the payload state. A raw object spread of the instance shows internal structure too.

---

## **4.4 Inspect request inputs**

If you suspect a transport issue, inspect:

* `doc.exists`
* `doc.getRouteKey()`
* `Doc.indexUrl()`
* `Doc.showUrl(doc.getRouteKey())`
* `doc.toJSON()`

```js
console.log("Exists:", doc.exists);
console.log("Route key:", doc.getRouteKey());
console.log("Index URL:", Doc.indexUrl());
console.log("Show URL:", Doc.showUrl(doc.getRouteKey()));
console.log("Payload:", doc.toJSON());
```

This is the fastest way to explain most save/delete surprises.

---

# **5. Structured Troubleshooting Matrix**

This is the primary symptom → cause → fix reference for `Model.js`.

---

## **5.1 Loading and Fetching Problems**

| Symptom                                             | Likely Cause                                                                                       | Fix                                                              |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `find()` throws before any request                  | `static endpoint` missing or empty                                                                 | Define `static endpoint = "/api/resource"`                       |
| `findByRouteKey()` hits the wrong URL               | Default `showUrl()` does not match backend item path pattern                                       | Override `showUrl(key)`                                          |
| `find()` always goes to network                     | `force: true` is being used, or cache miss, or cache not persisted as expected                     | Remove forced loads where not needed, inspect cache entries      |
| Two concurrent `find()` calls still feel duplicated | They may use different model names or different keys, or a custom fetcher adds its own duplication | Verify `modelName()` and the requested ID/key                    |
| `list()` is slower than expected                    | It has no in-flight de-duplication and performs per-record upsert/materialization                  | Paginate, reduce repeated list calls, or cache at a higher layer |

---

## **5.2 Routing and Route-Key Problems**

| Symptom                                                      | Likely Cause                                                                                | Fix                                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `save()` goes to `/api/docs/undefined` or the collection URL | Existing record has no usable route key / primary key                                       | Ensure `exists` records have a valid route key or ID                   |
| `delete()` targets a slug URL when you expected an ID URL    | `routeKeyName` is set, and existing-record URLs use `getRouteKey()`                         | Remove/adjust `routeKeyName`, or override `showUrl()`                  |
| Reverse routing serializes the wrong value                   | `routeKeyName` or `bindParam()` route field does not match your app’s actual route contract | Align `routeKeyName`, `bindParam()`, and backend route expectations    |
| `findByRouteKey()` returns a stale record                    | Route index still maps route value to an old ID, or cache is stale                          | Inspect `routeIndexKey(routeValue)` and clear/refresh relevant entries |

---

## **5.3 Dirty Tracking and Edit-State Problems**

| Symptom                                          | Likely Cause                                                                   | Fix                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Model looks dirty immediately after construction | Top-level arrays, objects, or `Date` values compare poorly against `_original` | Prefer flat JSON-like scalar top-level fields                       |
| `rollback()` does not seem to fix everything     | It restores `_attrs`, but does not reset `exists` or other external state      | Treat `rollback()` as field-state reset only                        |
| Dirty keys look incomplete or surprising         | Dirty tracking is shallow and top-level only                                   | Normalize data shape or move complex comparisons outside `Model.js` |
| Local edits survive hydration unexpectedly       | Identity config uses `preserveDirty: true`                                     | Disable it for that model if remote state should always win         |

---

## **5.4 Cache and Identity Problems**

| Symptom                                                   | Likely Cause                                                                                                   | Fix                                                                              |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Two parts of the UI are editing the same live object      | Identity mapping is enabled and both resolved the same primary key                                             | This is expected; disable identity for that model if you want isolated instances |
| Changes appear to “stick around” longer than expected     | Identity map retains live instances until forgotten or cleared                                                 | Use `forgetIdentity(id)` or `clearIdentityMap()`                                 |
| Deleting a model does not fully clear route-based lookups | `delete()` removes the raw record but not the route-index entry                                                | Use TTL, cache clears, or broader invalidation when route-key churn matters      |
| A selected model seems stale                              | Cache was not updated, selector is reading a stale raw entry, or you are looking at an older identity instance | Inspect raw cache entry and live identity separately                             |

---

## **5.5 Save/Delete Problems**

| Symptom                                                | Likely Cause                                                                | Fix                                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `save()` throws on `toJSON()` or later internal access | Server/custom fetcher returned a non-record payload shape for create/update | Ensure save responses resolve to a single record object                      |
| `delete()` returns `false` without requesting anything | `this.exists` is falsy                                                      | Ensure the instance really represents an existing record                     |
| `save()` uses `POST` when you expected `PUT`           | `exists` is false                                                           | Confirm how the instance was constructed and whether it has an ID            |
| `save()` uses `PUT` when you expected `POST`           | Constructor inferred `exists` from a present primary key                    | Do not include the primary key for unsaved drafts unless that is intentional |

---

## **5.6 Store Binding Problems**

| Symptom                                                 | Likely Cause                                                         | Fix                                                                         |
| ------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `bindParam()` throws immediately                        | Active store has no `param(...)` method                              | Use the provided `Store.js` or a compatible store                           |
| Store route resolution works, but persistence feels odd | You expected Store-level param caching to hold model instances       | `bindParam()` intentionally disables Store-side caching for resolved models |
| Route serialization falls back unexpectedly             | `Store.serializeParam()` could not use the configured key serializer | Check the bound `routeParam`, `routeKeyName`, and model instance methods    |

---

# **6. Common Failure Modes Explained in Depth**

Some bugs show up often enough that they deserve a fuller explanation.

---

## **6.1 “My model is dirty even though I did not change anything.”**

### **What is usually happening**

Your model has one or more top-level values like:

* arrays
* nested objects
* `Date` objects

Dirty tracking in `Model.js` is shallow and strict. It compares:

```js
now[k] !== orig[k]
```

not deep structural equality.

### **Example**

```js
const doc = new Doc({
  settings: { dark: true },
  tags: ["js", "reactive"]
});

console.log(doc.isDirty()); // often true
```

### **How to fix it**

Prefer normalized top-level values:

```js
const doc = new Doc({
  dark_mode: true,
  tag_count: 2,
  tags_csv: "js,reactive"
});
```

Or move deeper structural comparison out of `Model.js`.

---

## **6.2 “`save()` is sending to the wrong URL.”**

### **What is usually happening**

For existing records, `save()` computes:

```js
const key = this.getRouteKey();
const url = opts.url || C.showUrl(key);
```

So the URL is shaped by:

* `exists`
* `routeKeyName`
* current route-key field value
* `showUrl()`

### **Debug it like this**

```js
console.log("exists:", doc.exists);
console.log("primary key:", doc.id());
console.log("route key:", doc.getRouteKey());
console.log("save URL:", Doc.showUrl(doc.getRouteKey()));
```

### **Typical root causes**

* `routeKeyName` points to the wrong field
* the route key was edited locally
* the backend uses a different item URL pattern
* the instance is marked existing but lacks a usable route key

---

## **6.3 “I changed one instance and another part of the app changed too.”**

### **What is usually happening**

Identity mapping is working exactly as designed.

By default, the same primary key resolves to one live in-memory instance per model subclass.

### **Debug it like this**

```js
const a = await Doc.find(1);
const b = Doc.peek(1);

console.log(a === b); // often true
```

### **Fix options**

#### **Option A — keep identity, accept shared object behavior**

Best for editor/detail UIs.

#### **Option B — disable identity for that model**

```js
Doc.identity(false);
```

#### **Option C — use `from(raw, { identity: false })` in the special case**

Useful when you explicitly want a one-off fresh object.

---

## **6.4 “`delete()` succeeded, but route-based lookup still feels weird.”**

### **What is usually happening**

`delete()` does this on success:

* deletes the primary raw record cache entry
* forgets the identity entry
* sets `exists = false`

But it does **not** explicitly delete the route-index entry.

So a stale route index may still exist until:

* overwritten
* expired by the cache
* cleared by a broader invalidation strategy

### **How to inspect it**

```js
console.log(Doc.getCache().get(Doc.routeIndexKey("my-slug")));
```

### **How to respond**

* accept it if the TTL is short
* clear relevant cache entries on destructive admin flows
* use broader invalidation when slugs change or deletes are frequent

---

## **6.5 “`bindParam()` is registered, but route resolution still fails.”**

### **What is usually happening**

One of these is off:

* the Store does not actually support `param(...)`
* the route field alias is wrong
* the incoming value fails the `where` constraint
* the backend item URL pattern and `showUrl()` disagree
* the route key field is not present on returned records

### **Debug it step by step**

```js
console.log("rk:", Doc.rk());

Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i
});

// Then inspect:
console.log(store.getParam?.("doc")); // if your store exposes it
```

And separately verify:

```js
const doc = await Doc.findByRouteKey("intro-to-rawnode");
console.log(doc?.toRouteKey?.());
```

If direct model loading fails, Store binding will fail too.

---

# **7. Logging Hooks and Diagnostic Instrumentation**

The event system is one of the easiest built-in debugging tools in the file.

---

## **7.1 Confirmed lifecycle events you can log**

| Event      | When It Fires                                                       | Arguments           |
| ---------- | ------------------------------------------------------------------- | ------------------- |
| `hydrated` | `from()` creates or refreshes a live instance from raw data         | `(model, raw)`      |
| `saving`   | right before `.save()` sends the request                            | `(model)`           |
| `saved`    | right after `.save()` updates the instance from the server response | `(model, response)` |
| `deleting` | right before `.delete()` sends the request                          | `(model)`           |
| `deleted`  | right after `.delete()` cleanup completes                           | `(model)`           |

---

## **7.2 Minimal event logger**

```js
function attachModelDebugLogging(ModelClass) {
  const onHydrated = (model, raw) => {
    console.log(`[${ModelClass.modelName()}] hydrated`, {
      id: model.id?.(),
      routeKey: model.getRouteKey?.(),
      raw
    });
  };

  const onSaving = (model) => {
    console.log(`[${ModelClass.modelName()}] saving`, {
      exists: model.exists,
      id: model.id?.(),
      routeKey: model.getRouteKey?.(),
      payload: model.toJSON?.()
    });
  };

  const onSaved = (model, response) => {
    console.log(`[${ModelClass.modelName()}] saved`, {
      id: model.id?.(),
      routeKey: model.getRouteKey?.(),
      response
    });
  };

  const onDeleting = (model) => {
    console.log(`[${ModelClass.modelName()}] deleting`, {
      id: model.id?.(),
      routeKey: model.getRouteKey?.()
    });
  };

  const onDeleted = (model) => {
    console.log(`[${ModelClass.modelName()}] deleted`, {
      id: model.id?.(),
      exists: model.exists
    });
  };

  ModelClass.on("hydrated", onHydrated);
  ModelClass.on("saving", onSaving);
  ModelClass.on("saved", onSaved);
  ModelClass.on("deleting", onDeleting);
  ModelClass.on("deleted", onDeleted);

  return () => {
    ModelClass.off("hydrated", onHydrated);
    ModelClass.off("saving", onSaving);
    ModelClass.off("saved", onSaved);
    ModelClass.off("deleting", onDeleting);
    ModelClass.off("deleted", onDeleted);
  };
}
```

### **Why this is useful**

This gives you visibility into:

* materialization frequency
* payload shape
* route-key usage
* lifecycle order

---

## **7.3 Transport-level logging via a custom fetcher**

If you need to see requests and responses clearly, the cleanest approach is a temporary custom `fetcher`.

```js
import { Model, HttpError } from "./Model.js";

class DebugDoc extends Model {
  static endpoint = "/api/docs";

  static fetcher = async (method, url, opts = {}) => {
    console.log("[request]", { method, url, opts });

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

    console.log("[response]", { status: res.status, payload });

    if (!res.ok) {
      throw new HttpError(res.status, payload?.message || res.statusText, payload);
    }

    return payload;
  };
}
```

### **When to use this**

* save/delete URLs look wrong
* the server response shape is unclear
* you need to confirm what the model layer is really sending

---

# **8. Inspecting Internal State Safely**

There are a few internal-by-convention fields and helpers that are extremely useful in debugging.

> **Note**
> These are great for diagnostics, but they are not the first choice for ordinary application logic.

---

## **8.1 Inspect `_attrs` and `_original`**

```js
console.log("attrs:", doc._attrs);
console.log("original:", doc._original);
console.log("dirty:", doc.isDirty());
console.log("dirtyKeys:", doc.dirtyKeys());
```

### **Why this helps**

It immediately shows:

* current working state
* dirty baseline
* whether you are fighting clone/reference issues

---

## **8.2 Inspect identity settings**

```js
console.log("identity enabled:", Doc.identityEnabled());
```

If you need deeper inspection in debugging-only code, the internal state method exists:

```js
const state = Doc._identityState();
console.log(state.cfg);
console.log(state.map);
console.log(state.unsubs);
```

### **Use with care**

This is useful for diagnostics, but it is still internal-by-convention.

---

## **8.3 Inspect live in-flight requests**

`find()` stores pending requests in `Model._inflight`.

Because the keys include model name, you can inspect them:

```js
console.log(Doc._inflight);
```

### **What to look for**

* is a request already pending?
* are keys accumulating unexpectedly?
* are duplicate logical requests using slightly different IDs/route values?

> **Note**
> `_inflight` is an implementation detail. It is excellent for debugging, but do not build application logic around it.

---

## **8.4 Inspect registered listeners**

The internal event registry is visible as:

```js
console.log(Doc._events);
```

This can help when:

* a listener seems to run twice
* a test forgot to unregister hooks
* hot-reload left extra listeners behind

---

# **9. A Repeatable Debugging Workflow**

When a model bug is hard to explain, use this exact sequence.

---

## **Step 1 — Confirm class configuration**

```js
console.log("modelName:", Doc.modelName());
console.log("endpoint:", Doc.endpoint);
console.log("pk:", Doc.pk());
console.log("rk:", Doc.rk());
console.log("useProxy:", Doc.useProxy);
console.log("identity:", Doc.identityEnabled());
```

This catches surprising subclass configuration problems immediately.

---

## **Step 2 — Inspect the current instance**

```js
console.log("exists:", doc.exists);
console.log("id:", doc.id());
console.log("routeKey:", doc.getRouteKey());
console.log("json:", doc.toJSON());
console.log("dirty:", doc.isDirty());
console.log("dirtyKeys:", doc.dirtyKeys());
```

This tells you whether the object itself is already in a surprising state.

---

## **Step 3 — Inspect raw cache and route index**

```js
const cache = Doc.getCache();

console.log("raw by id:", cache.get(Doc.cacheKey(doc.id())));
console.log("route->id:", cache.get(Doc.routeIndexKey(doc.getRouteKey())));
```

This tells you whether the cache and the live object disagree.

---

## **Step 4 — Inspect identity reuse**

```js
console.log("identity instance:", Doc.getIdentity(doc.id()));
console.log("same object?", Doc.getIdentity(doc.id()) === doc);
```

This tells you whether identity reuse is shaping the behavior you are seeing.

---

## **Step 5 — Log transport and lifecycle**

Temporarily:

* attach event loggers
* use a logging fetcher
* inspect the actual request URL and response shape

This is especially valuable for save/delete issues.

---

# **10. Common Mistakes That Look Like Bugs**

These are not code defects in `Model.js`. They are normal consequences of the design.

---

## **10.1 Mistaking `commit()` for remote persistence**

### **Looks like**

“Why didn’t the server update?”

### **Reality**

`commit()` writes to cache and resets dirty state. It does not send a request.

### **Correct mental model**

* `commit()` = local checkpoint
* `save()` = remote persistence

---

## **10.2 Treating proxy enumeration like plain payload serialization**

### **Looks like**

“Why does spreading the model include weird fields?”

### **Reality**

A proxied instance exposes internal fields too.

### **Fix**

Use:

```js
doc.toJSON()
```

not:

```js
{ ...doc }
```

---

## **10.3 Expecting `save()` or `refresh()` to return the Proxy wrapper**

### **Looks like**

“Why does `(await doc.save()).title` not behave as expected?”

### **Reality**

Methods are bound to the raw target object, and `this` returns that raw instance.

### **Fix**

Use the original proxied variable:

```js
await doc.save();
console.log(doc.title);
```

or explicit access:

```js
const saved = await doc.save();
console.log(saved.get("title"));
```

---

## **10.4 Assuming delete fully clears every cache-related entry**

### **Looks like**

“Why is there still route-key-related behavior after delete?”

### **Reality**

The primary raw record cache entry is removed. The route-index entry is not explicitly removed by this file.

---

## **10.5 Assuming a custom fetcher preserves built-in error behavior**

### **Looks like**

“Why am I not getting `HttpError` anymore?”

### **Reality**

A custom `fetcher` bypasses built-in response parsing and error conversion.

### **Fix**

Re-create the desired behavior inside the custom fetcher.

---

# **11. Troubleshooting by Code Example**

This section turns the most common debugging scenarios into direct copy/paste patterns.

---

## **11.1 Example — Why is this record using the wrong save URL?**

```js
function debugSaveUrl(ModelClass, model) {
  console.log("exists:", model.exists);
  console.log("pk:", ModelClass.pk());
  console.log("rk:", ModelClass.rk());
  console.log("id:", model.id());
  console.log("routeKey:", model.getRouteKey());
  console.log("indexUrl:", ModelClass.indexUrl());
  console.log("showUrl(routeKey):", ModelClass.showUrl(model.getRouteKey()));
  console.log("payload:", model.toJSON());
}
```

Use this right before `save()`.

---

## **11.2 Example — Why is this model still dirty?**

```js
function debugDirty(model) {
  console.log("attrs:", model._attrs);
  console.log("original:", model._original);
  console.log("json:", model.toJSON());
  console.log("dirty:", model.isDirty());
  console.log("dirtyKeys:", model.dirtyKeys());
}
```

This quickly reveals:

* shallow comparison issues
* unexpected key additions
* Date/object/array problems

---

## **11.3 Example — Why is route-based loading stale?**

```js
function debugRouteLookup(ModelClass, routeValue) {
  const cache = ModelClass.getCache();
  const routeIndex = cache.get(ModelClass.routeIndexKey(routeValue));

  console.log("route value:", routeValue);
  console.log("mapped id:", routeIndex);

  if (routeIndex != null) {
    console.log("raw record:", cache.get(ModelClass.cacheKey(routeIndex)));
    console.log("live identity:", ModelClass.getIdentity(routeIndex));
  }
}
```

---

## **11.4 Example — Are listeners or hot reload causing duplicate behavior?**

```js
function debugListeners(ModelClass) {
  console.log("events map:", ModelClass._events);
}
```

Use this when:

* a hook seems to run twice
* save/delete side effects are duplicated
* test runs become inconsistent

---

# **12. Summary**

`Model.js` is easiest to debug when you stop treating it as one black box.

Instead, inspect it as:

### **1. Transport**

What URL, method, payload, and response are actually in play?

### **2. Raw cache**

What raw record and route-index entries are actually stored?

### **3. Live instance**

What does the current model think its state is, and is identity reuse involved?

The most common debugging wins come from these tools:

* `toJSON()`
* `isDirty()` / `dirtyKeys()`
* `getCache().get(cacheKey(...))`
* `getCache().get(routeIndexKey(...))`
* `getIdentity(id)`
* lifecycle event loggers
* temporary custom fetcher logging

And the most common root causes are these:

* wrong `endpoint`
* wrong `routeKeyName`
* wrong item URL pattern
* shallow dirty-tracking assumptions
* identity reuse behaving exactly as designed
* custom fetchers changing built-in behavior
* Store param misconfiguration

Chapter 9 will move into **Security & Safety Notes**, covering safe URL handling, raw cache persistence implications, transport safety, route-key trust boundaries, and how to avoid accidental misuse of model payloads in UI and storage layers.

---

Reply: **“Begin Chapter 9”** to continue.
