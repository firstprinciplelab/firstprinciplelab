# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 4 — API Reference: Instance API, State, Dirty Tracking & Persistence**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

Chapter 3 covered the class-level API: configuration, caching, fetching, identity controls, events, and Store integration.

This chapter covers the **instance side** of `Model`:

* how an instance is constructed
* what instance state exists
* how proxy-backed attribute access behaves
* how attributes are read and written
* how route identity is derived
* how serialization works
* how dirty tracking works
* how local commit/rollback works
* how remote `refresh()`, `save()`, and `delete()` work

This is the chapter you read when you want to know:

> **“Once I have a model instance in hand, what exactly can I do with it?”**

---

# **2. Instance Surface Overview**

## **2.1 Instance State Table**

| Surface     | Type    | Purpose                                            | Serialized by `toJSON()`? | Stable?                   |
| ----------- | ------- | -------------------------------------------------- | ------------------------- | ------------------------- |
| `_attrs`    | object  | Current working attribute bag                      | Indirectly, yes           | ⚠️ Internal-by-convention |
| `_original` | object  | Baseline snapshot for dirty tracking and rollback  | No                        | ⚠️ Internal-by-convention |
| `exists`    | boolean | Whether the model is treated as persisted/existing | No                        | ✅ Public                  |
| `errors`    | object  | Caller-managed error bag                           | No                        | ✅ Public                  |
| `meta`      | object  | Caller-managed metadata bag                        | No                        | ✅ Public                  |
| `relations` | object  | Caller-managed relation bag / placeholder          | No                        | ✅ Public                  |

---

## **2.2 Instance Method Table**

| Method                        | Type                 | Purpose                                                             | Stable?                            |
| ----------------------------- | -------------------- | ------------------------------------------------------------------- | ---------------------------------- |
| `constructor(attrs, opts)`    | instance constructor | Build a model instance, optionally proxy-wrapped                    | ✅ Public                           |
| `get(key, fallback)`          | instance method      | Read an attribute                                                   | ✅ Public                           |
| `set(key, value)`             | instance method      | Write one attribute                                                 | ✅ Public                           |
| `fill(obj)`                   | instance method      | Shallow-assign many attributes                                      | ✅ Public                           |
| `has(key)`                    | instance method      | Check whether an attribute exists                                   | ✅ Public                           |
| `id()`                        | instance method      | Read primary key value                                              | ✅ Public                           |
| `routeKey()`                  | instance method      | Read route key field value                                          | ✅ Public                           |
| `getRouteKey()`               | instance method      | Read route key, falling back to primary key                         | ✅ Public                           |
| `toRouteKey()`                | instance method      | Alias of `getRouteKey()`                                            | ✅ Public                           |
| `toJSON()`                    | instance method      | Serialize `_attrs` into plain output                                | ✅ Public                           |
| `_identityHydrate(raw, opts)` | instance method      | Update existing instance from raw data in-place                     | ⚠️ Advanced/Internal-by-convention |
| `isDirty()`                   | instance method      | Check whether current state differs from baseline                   | ✅ Public                           |
| `dirtyKeys()`                 | instance method      | List changed top-level keys                                         | ✅ Public                           |
| `commit(opts)`                | instance method      | Write current serialized state into cache and reset dirty baseline  | ✅ Public                           |
| `rollback()`                  | instance method      | Restore `_attrs` from `_original`                                   | ✅ Public                           |
| `refresh(opts)`               | instance method      | Reload current record and replace local state                       | ✅ Public                           |
| `save(opts)`                  | instance method      | Create or update the record remotely                                | ✅ Public                           |
| `delete(opts)`                | instance method      | Delete the record remotely and clear local existence/cache identity | ✅ Public                           |

---

# **3. Constructing a Model Instance**

## **3.1 Signature**

```js
new ModelSubclass(attrs = {}, opts = {})
```

### **Constructor Options Table**

| Option   | Type      | Default | Meaning                                         | Notes                                                                     |
| -------- | --------- | ------: | ----------------------------------------------- | ------------------------------------------------------------------------- |
| `exists` | `boolean` | `false` | Explicitly hint that this record already exists | The constructor still also treats presence of the primary key as existing |

---

## **3.2 Parameters**

| Parameter | Type     | Default | Required | Meaning                |
| --------- | -------- | ------: | -------- | ---------------------- |
| `attrs`   | `object` |    `{}` | No       | Initial attribute data |
| `opts`    | `object` |    `{}` | No       | Construction hints     |

---

## **3.3 What the Constructor Does**

The constructor initializes:

```js
this._attrs
this._original
this.exists
this.errors
this.meta
this.relations
```

Then, if `this.constructor.useProxy !== false`, it returns:

```js
new Proxy(this, this._proxyHandler())
```

So the “instance” you usually interact with is a **Proxy wrapper around the underlying model object**.

---

## **3.4 Attribute Initialization Rules**

The constructor uses this logic:

* if `attrs` is a plain object, shallow-spread it
* otherwise, if `attrs` is any object, shallow-spread it
* otherwise, use `{}`

That means the constructor is designed for **plain object payloads**.

### **Good input**

```js
new Doc({ id: 1, title: "Hello" })
```

### **Unexpected input**

```js
new Doc(["a", "b"])
```

Because arrays are object-spread into plain objects, that becomes something closer to:

```js
{ 0: "a", 1: "b" }
```

That is usually not what you want.

> **Warning**
> `Model` instances expect plain object attribute payloads. Arrays, `Date` objects, class instances, and other non-plain objects are not the intended constructor input shape.

---

## **3.5 `exists` Resolution**

The constructor computes `exists` like this:

```js
this.exists = !!opts.exists || (this._attrs[this.constructor.pk()] != null);
```

So a model is considered existing if either:

* `opts.exists` is truthy
* or the primary key field is present and not `null` / `undefined`

### **Example — Unsaved draft**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Draft" });
console.log(doc.exists); // false
```

### **Example — Existing record inferred from PK**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ id: 15, title: "Persisted" });
console.log(doc.exists); // true
```

### **Example — Forced existing without ID**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Odd case" }, { exists: true });
console.log(doc.exists); // true
```

> **Note**
> The third example is supported by the code, but it creates an awkward state. Existing-record operations such as `save()`, `refresh()`, and `delete()` work best when the model also has a usable route key or primary key.

---

# **4. Proxy-Based Attribute Access**

Proxy support is one of the most visible instance-level features in `Model.js`.

By default:

```js
static useProxy = true;
```

That means instances support:

* `doc.title`
* `doc.slug = "new-slug"`
* `"title" in doc`
* enumeration of attribute keys

without requiring `doc.get("title")` for every read.

---

## **4.1 What the Proxy Actually Does**

The internal `_proxyHandler()` defines traps for:

* `get`
* `has`
* `set`
* `ownKeys`
* `getOwnPropertyDescriptor`

### **`get` behavior**

When reading `doc.someKey`:

1. if `someKey` is a symbol, use the real object
2. if `someKey` exists on the target object, return that

   * methods are returned bound to the underlying target
3. otherwise, read from `_attrs` via `target.get(prop)`

### **`set` behavior**

When assigning `doc.someKey = value`:

1. if `someKey` is a symbol, or already exists on the real instance:

   * assign to the real instance property
2. otherwise:

   * write into `_attrs` via `target.set(prop, value)`

### **`has` behavior**

`"title" in doc` checks:

* real instance properties first
* then `_attrs`

### **Enumeration behavior**

`Object.keys(doc)` and similar operations expose:

* real own properties of the instance
* plus attribute keys from `_attrs`

---

## **4.2 Example — Natural property reads and writes**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ id: 1, title: "Hello" });

console.log(doc.title); // "Hello"

doc.title = "Updated";
console.log(doc.get("title")); // "Updated"
```

---

## **4.3 Example — `in` checks**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Hello" });

console.log("title" in doc);   // true
console.log("exists" in doc);  // true
console.log("missing" in doc); // false
```

---

## **4.4 Example — Enumeration**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ id: 1, title: "Hello" });

console.log(Object.keys(doc));
```

This will include **real instance fields** such as:

* `_attrs`
* `_original`
* `exists`
* `errors`
* `meta`
* `relations`

and also attribute keys such as:

* `id`
* `title`

> **Warning**
> A proxied model does **not** enumerate like a plain attribute object. If you want plain serialized data, use `toJSON()`, not `Object.keys()`, object spread, or `JSON.stringify(doc)` on the instance itself.

---

## **4.5 Disabling Proxy Mode**

You may disable proxy behavior at the class level:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static useProxy = false;
}

const doc = new Doc({ title: "Hello" });

console.log(doc.title);          // undefined
console.log(doc.get("title"));   // "Hello"
```

This makes behavior more explicit and avoids proxy-specific edge cases.

---

## **4.6 Critical Proxy Gotcha: Method Returns**

Because the proxy binds methods to the **underlying target object**, methods that return `this` return the **raw target**, not the outer Proxy wrapper.

That means this can surprise you:

```js
const doc = new Doc({ title: "Hello" });
const same = doc.set("title", "Updated");

console.log(same.get("title")); // "Updated"
console.log(same.title);        // usually undefined
```

Why?

* `doc` is the Proxy
* `same` is the raw underlying instance returned by `set()`

### **Safe pattern**

Use the original proxied variable for proxy-style property access:

```js
const doc = new Doc({ title: "Hello" });
doc.set("title", "Updated");

console.log(doc.title); // "Updated"
```

Or use method-style access on the returned value:

```js
const same = doc.set("title", "Updated");
console.log(same.get("title")); // "Updated"
```

> **Warning**
> When proxying is enabled, do not assume that `doc.set(...).title`, `await doc.save()).title`, or `(await doc.refresh()).slug` will behave like proxy-backed property reads. Use the original proxy variable or use `get()`.

This is one of the most important real-world gotchas in the file.

---

# **5. Basic Attribute Access APIs**

These are the simplest, most direct instance methods.

---

## **5.1 `get(key, fallback)`**

### **Signature**

```js
get(key, fallback)
```

### **Parameters**

| Parameter  | Type  |     Default | Required | Meaning                              |
| ---------- | ----- | ----------: | -------- | ------------------------------------ |
| `key`      | `any` |           — | Yes      | Attribute key to read                |
| `fallback` | `any` | `undefined` | No       | Fallback when the key is `undefined` |

### **Returns**

The stored value, or `fallback` if the stored value is strictly `undefined`.

### **Side Effects**

None.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic.

### **Behavior Notes**

* keys are stringified with `String(key)`
* `null`, `0`, `false`, and `''` are returned as-is
* only `undefined` triggers the fallback

### **Example — Normal read**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Intro" });

console.log(doc.get("title")); // "Intro"
```

### **Example — Fallback only for undefined**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: null });

console.log(doc.get("title", "Default"));   // null
console.log(doc.get("slug", "Default"));    // "Default"
```

---

## **5.2 `set(key, value)`**

### **Signature**

```js
set(key, value)
```

### **Returns**

`this`

### **Side Effects**

Updates `_attrs[String(key)]`.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic.

### **Example — Explicit set**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Intro" });
doc.set("title", "Updated");

console.log(doc.get("title")); // "Updated"
```

### **Example — Numeric key coercion**

```js
class Weird extends Model {
  static endpoint = "/api/weird";
}

const item = new Weird({});
item.set(123, "value");

console.log(item.get("123")); // "value"
```

> **Note**
> `set()` does not validate keys or values. It is a direct assignment helper.

---

## **5.3 `fill(obj = {})`**

### **Signature**

```js
fill(obj = {})
```

### **Parameters**

| Parameter | Type     | Default | Required | Meaning                             |
| --------- | -------- | ------: | -------- | ----------------------------------- |
| `obj`     | `object` |    `{}` | No       | Plain object of attributes to merge |

### **Returns**

`this`

### **Side Effects**

Shallow-assigns each enumerable entry of `obj` into `_attrs`.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic.

### **Behavior Notes**

* if `obj` is missing or not an object, the method is a no-op
* this is a **shallow** fill, not a deep merge

### **Example — Fill multiple fields**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Old" });
doc.fill({ title: "New", slug: "new-doc" });

console.log(doc.get("title")); // "New"
console.log(doc.get("slug"));  // "new-doc"
```

### **Example — No-op for invalid input**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Hello" });
doc.fill(null);

console.log(doc.get("title")); // "Hello"
```

---

## **5.4 `has(key)`**

### **Signature**

```js
has(key)
```

### **Returns**

`boolean`

### **Side Effects**

None.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic.

### **Behavior**

Uses `Object.prototype.hasOwnProperty.call(this._attrs, String(key))`.

That means it checks whether the attribute exists, not whether it is truthy.

### **Example — Present but falsy**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ published: false });

console.log(doc.has("published")); // true
```

### **Example — Missing field**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({});
console.log(doc.has("slug")); // false
```

---

# **6. Identity and Route-Key Instance Helpers**

These methods expose the model’s identity fields at the instance level.

---

## **6.1 `id()`**

### **Signature**

```js
id()
```

### **Returns**

The value of the current model’s primary key field.

### **Behavior**

Equivalent to:

```js
this.get(this.constructor.pk())
```

### **Examples**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ id: 10 });
console.log(doc.id()); // 10
```

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static primaryKey = "uuid";
}

const doc = new Doc({ uuid: "abc-123" });
console.log(doc.id()); // "abc-123"
```

---

## **6.2 `routeKey()`**

### **Signature**

```js
routeKey()
```

### **Returns**

The value of the configured route key field.

### **Behavior**

Equivalent to:

```js
this.get(this.constructor.rk())
```

### **Examples**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = new Doc({ slug: "intro" });
console.log(doc.routeKey()); // "intro"
```

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ id: 1 });
console.log(doc.routeKey()); // 1, because rk() falls back to pk()
```

---

## **6.3 `getRouteKey()`**

### **Signature**

```js
getRouteKey()
```

### **Returns**

`routeKey() ?? id()`

### **Purpose**

This is the main route-facing serializer used by the model instance itself.

### **Examples**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = new Doc({ id: 1, slug: "intro" });
console.log(doc.getRouteKey()); // "intro"
```

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = new Doc({ id: 1 });
console.log(doc.getRouteKey()); // 1
```

---

## **6.4 `toRouteKey()`**

### **Signature**

```js
toRouteKey()
```

### **Returns**

Exactly the same value as `getRouteKey()`.

### **Why it exists**

This gives routers and serializer helpers a conventional “object → route value” hook.

### **Examples**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = new Doc({ id: 1, slug: "intro" });
console.log(doc.toRouteKey()); // "intro"
```

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ id: 5 });
console.log(doc.toRouteKey()); // 5
```

---

# **7. Serialization API**

## **7.1 `toJSON()`**

### **Signature**

```js
toJSON()
```

### **Returns**

A plain object containing top-level entries from `_attrs`.

### **Side Effects**

None.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic.

---

## **7.2 Serialization Rules**

For each `[key, value]` in `_attrs`:

* if the value is a valid `Date`, serialize it as `toISOString()`
* otherwise copy the value as-is

### **What is included**

Only `_attrs`

### **What is not included**

* `exists`
* `errors`
* `meta`
* `relations`
* `_original`

---

## **7.3 Example — Standard plain-object serialization**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({
  id: 1,
  title: "Intro",
  published: true
});

console.log(doc.toJSON());
// { id: 1, title: "Intro", published: true }
```

---

## **7.4 Example — Top-level Date conversion**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({
  published_at: new Date("2026-01-01T10:00:00Z")
});

console.log(doc.toJSON());
// { published_at: "2026-01-01T10:00:00.000Z" }
```

---

## **7.5 Important Serialization Limits**

### **Limit 1 — Only top-level Dates are converted**

Nested Dates inside arrays or nested objects are **not** specially converted by `toJSON()`.

### **Limit 2 — Values are not deep-cloned**

Non-Date values are copied by reference at the top level.

### **Limit 3 — JSON-safety is intended, not fully enforced**

The method is optimized for JSON-like payloads, but it does not strip every non-JSON value type itself.

> **Tip**
> Think of `toJSON()` as a model payload serializer for ordinary endpoint data, not as a general-purpose deep normalization engine.

---

# **8. Dirty Tracking API**

Dirty tracking compares the current serialized state against the `_original` snapshot.

This is simple, fast enough for typical record objects, and very important for model editing workflows.

---

## **8.1 `isDirty()`**

### **Signature**

```js
isDirty()
```

### **Returns**

`boolean`

### **Side Effects**

None.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic.

### **Behavior**

1. compute `now = this.toJSON()`
2. compute `orig = this._original || {}`
3. build the union of keys from both
4. if any `now[k] !== orig[k]`, return `true`

### **Example — Dirty after change**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Old" });
doc.set("title", "New");

console.log(doc.isDirty()); // true
```

### **Example — Clean after rollback**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Old" });
doc.set("title", "New");
doc.rollback();

console.log(doc.isDirty()); // false
```

---

## **8.2 `dirtyKeys()`**

### **Signature**

```js
dirtyKeys()
```

### **Returns**

`string[]`

### **Side Effects**

None.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic.

### **Behavior**

Uses the same comparison logic as `isDirty()`, but returns the list of changed top-level keys.

### **Example — One changed field**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "A", slug: "a" });
doc.set("slug", "b");

console.log(doc.dirtyKeys()); // ["slug"]
```

### **Example — Added field**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "A" });
doc.set("summary", "Short text");

console.log(doc.dirtyKeys()); // ["summary"]
```

---

## **8.3 Critical Dirty-Tracking Semantics**

Dirty tracking is **shallow and strict**.

That has important consequences.

### **Top-level primitives behave well**

These are the most reliable:

* strings
* numbers
* booleans
* `null`
* server-style JSON scalar fields

### **Top-level objects and arrays are problematic**

Because `_original` is cloned and `toJSON()` returns current top-level references, values like this:

```js
{
  settings: { dark: true },
  tags: ["a", "b"]
}
```

will usually compare by reference and therefore appear dirty even if you never changed them after construction or commit.

### **Top-level Dates are also problematic**

`toJSON()` converts current `Date` values to strings, while `_original` commonly holds a cloned `Date` object. That usually causes immediate inequality.

> **Warning**
> Dirty tracking is most accurate when top-level model fields are ordinary JSON-like primitives or already-normalized server payload values. It is **not** a deep structural diff engine.

This is an extremely important practical limitation of the current implementation.

---

# **9. Local Persistence Helpers**

These methods let you manage the local baseline and cache without necessarily touching the network.

---

## **9.1 `commit({ ttlMs } = {})`**

### **Signature**

```js
commit({ ttlMs } = {})
```

### **Options Table**

| Option  | Type                  |     Default | Meaning                                 |
| ------- | --------------------- | ----------: | --------------------------------------- |
| `ttlMs` | `number \| undefined` | `undefined` | TTL metadata passed to `Model.upsert()` |

### **Returns**

`this`

### **Side Effects**

* if the model has an ID, writes `this.toJSON()` into cache via `constructor.upsert(...)`
* resets `_original`
* sets `exists = true`

### **Throws**

Depends on cache implementation.

### **Runtime Environment**

Depends on cache implementation, not on browser APIs.

---

### **Behavior Summary**

If `this.id() == null`, `commit()` is a no-op and returns the instance unchanged.

If an ID exists:

1. serialize current state
2. upsert it into cache
3. refresh `_original`
4. mark `exists = true`

### **Example — Commit local draft into cache**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ id: 1, title: "Draft" });
doc.set("title", "Committed locally");
doc.commit();

console.log(doc.isDirty()); // false
```

### **Example — No-op without ID**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Unsaved draft" });
doc.commit();

console.log(doc.exists); // still false
```

> **Note**
> `commit()` does **not** send an HTTP request. It is local cache + dirty-baseline management only.

---

## **9.2 `rollback()`**

### **Signature**

```js
rollback()
```

### **Returns**

`this`

### **Side Effects**

Replaces `_attrs` with a cloned copy of `_original`.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic.

### **Example — Restore original state**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Original" });
doc.set("title", "Changed");

doc.rollback();

console.log(doc.get("title")); // "Original"
```

### **Example — Roll back after fill**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "A", slug: "a" });
doc.fill({ title: "B", slug: "b" });

console.log(doc.isDirty()); // true

doc.rollback();

console.log(doc.get("title")); // "A"
console.log(doc.get("slug"));  // "a"
```

### **Important Behavior**

`rollback()` does **not** reset `exists`.

If you changed `exists` manually, or created an unusual state, rollback only restores `_attrs`.

---

# **10. Identity Hydration API**

## **10.1 `_identityHydrate(raw, opts = {})`**

### **Signature**

```js
_identityHydrate(raw, { preserveDirty = true, exists, meta } = {})
```

### **Status**

Advanced/internal-by-convention, but essential to understand because it powers identity-map refresh behavior.

### **Options Table**

| Option          | Type                   |     Default | Meaning                                         | Notes                         |
| --------------- | ---------------------- | ----------: | ----------------------------------------------- | ----------------------------- |
| `preserveDirty` | `boolean`              |      `true` | Preserve dirty top-level fields while hydrating | Used by identity map          |
| `exists`        | `boolean \| undefined` | `undefined` | Optional existence override                     | Applied if explicitly boolean |
| `meta`          | `object \| undefined`  | `undefined` | Metadata to merge into `this.meta`              | Shallow merge                 |

### **Returns**

`this`

### **Side Effects**

May:

* update `_attrs`
* update `_original`
* update `exists`
* merge `meta`

### **Throws**

No intentional throws for invalid raw data; invalid payloads simply return `this`.

### **Runtime Environment**

Environment-agnostic.

---

## **10.2 Canonical Replace Mode**

If dirty preservation does **not** apply, the method does a full replace:

```js
this._attrs = cloneJsonSafe(obj);
this._original = cloneJsonSafe(obj);
```

That makes the model fully mirror the new incoming raw state.

### **Example**

```js
const doc = new Doc({ id: 1, title: "Old" }, { exists: true });

doc._identityHydrate({ id: 1, title: "Fresh" });

console.log(doc.get("title")); // "Fresh"
console.log(doc.isDirty());    // false
```

---

## **10.3 Dirty-Preserving Mode**

If both are true:

* `preserveDirty === true`
* `this.isDirty() === true`

then the method:

* computes `dirtyKeys()`
* updates only non-dirty incoming keys
* updates `_original` for those same non-dirty keys
* leaves dirty keys untouched

### **Example**

```js
const doc = new Doc(
  { id: 1, title: "Published", slug: "intro" },
  { exists: true }
);

doc.set("title", "Local draft edit");

doc._identityHydrate(
  { id: 1, title: "Published", slug: "intro-v2" },
  { preserveDirty: true }
);

console.log(doc.get("title")); // "Local draft edit"
console.log(doc.get("slug"));  // "intro-v2"
```

---

## **10.4 Important Hydration Edge Case**

In dirty-preserving mode, the method iterates only over keys present in the incoming object.

That means keys **missing from the incoming payload are not removed** from `_attrs` or `_original` in that branch.

> **Warning**
> Dirty-preserving hydration is intentionally conservative. It protects local edits, but it can also leave old keys in place when the server payload becomes smaller.

---

# **11. Remote Lifecycle APIs**

These are the network-backed instance operations.

---

## **11.1 `refresh(opts = {})`**

### **Signature**

```js
async refresh(opts = {})
```

### **Options Table**

| Option    | Type                       |     Default | Meaning                                | Notes                                                                                             |
| --------- | -------------------------- | ----------: | -------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `force`   | `boolean`                  |      `true` | Whether to bypass cache-first behavior | Because the method calls `{ force: true, ...opts }`, passing `force: false` overrides the default |
| `signal`  | `AbortSignal \| undefined` | `undefined` | Abort signal                           | Passed to `findByRouteKey()`                                                                      |
| `headers` | `object \| undefined`      | `undefined` | Request headers                        | Passed to `findByRouteKey()`                                                                      |
| `ttlMs`   | `number \| undefined`      | `undefined` | Cache TTL metadata                     | Passed to `findByRouteKey()`                                                                      |

### **Returns**

A promise resolving to `this`.

### **Side Effects**

* performs a fetch flow through `constructor.findByRouteKey(...)`
* replaces `_attrs`
* replaces `_original`
* sets `exists = true`

### **Throws**

* any error thrown by `findByRouteKey()`
* runtime errors if the resolved value is not a model instance with `toJSON()`

### **Runtime Environment**

Requires the same transport prerequisites as `findByRouteKey()`.

---

### **Behavior Summary**

`refresh()` computes:

```js
const key = this.getRouteKey();
const fresh = await this.constructor.findByRouteKey(key, { force: true, ...opts });
```

Then it copies `fresh.toJSON()` into the current instance.

### **Example — Refresh in place**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = new Doc({ id: 1, slug: "intro" }, { exists: true });

await doc.refresh();

console.log(doc.exists); // true
```

### **Example — Allow cache hit during refresh**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ id: 1 }, { exists: true });

// This overrides the method's built-in force:true default
await doc.refresh({ force: false });
```

> **Important**
> `refresh()` updates the current instance in place. It does not replace your local variable with a different instance.

---

## **11.2 `save(opts = {})`**

### **Signature**

```js
async save(opts = {})
```

### **Options Table**

| Option    | Type                       |             Default | Meaning              | Notes                                                 |
| --------- | -------------------------- | ------------------: | -------------------- | ----------------------------------------------------- |
| `method`  | `string`                   | `'PUT'` or `'POST'` | Override HTTP method | Defaults to `PUT` when `exists`, else `POST`          |
| `url`     | `string \| undefined`      |            computed | Override target URL  | Existing: `showUrl(getRouteKey())`; new: `indexUrl()` |
| `headers` | `object \| undefined`      |         `undefined` | Request headers      | Passed to `request()`                                 |
| `signal`  | `AbortSignal \| undefined` |         `undefined` | Abort signal         | Passed to `request()`                                 |

### **Returns**

A promise resolving to `this`.

### **Side Effects**

* awaits `constructor.emit('saving', this)`
* serializes current data with `toJSON()`
* sends request
* writes returned payload into cache via `upsert()` when possible
* replaces `_attrs`
* replaces `_original`
* sets `exists = true`
* awaits `constructor.emit('saved', this, response)`

### **Throws**

* transport errors from `request()`
* listener errors are caught inside `emit()`, not rethrown
* runtime errors if the server response cannot be converted into a single model instance with `toJSON()`

### **Runtime Environment**

Requires configured endpoint and transport.

---

### **Default Save Logic**

#### **New record**

* method: `POST`
* URL: `constructor.indexUrl()`

#### **Existing record**

* method: `PUT`
* URL: `constructor.showUrl(this.getRouteKey())`

This is a very important distinction.

### **Example — Create a new record**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "New doc" });

await doc.save();

console.log(doc.exists); // true
```

### **Example — Update an existing record**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ id: 1, title: "Old" }, { exists: true });
doc.set("title", "Updated");

await doc.save();

console.log(doc.isDirty()); // false
```

### **Example — Custom method / custom URL**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ id: 1, title: "Updated" }, { exists: true });

await doc.save({
  method: "PATCH",
  url: "/api/docs/1/publish",
  headers: {
    "X-Action": "publish"
  }
});
```

> **Note**
> `save()` always serializes from `_attrs` only. `errors`, `meta`, and `relations` are not sent unless you manually place data into `_attrs`.

---

## **11.3 `delete(opts = {})`**

### **Signature**

```js
async delete(opts = {})
```

### **Options Table**

| Option    | Type                       |                              Default | Meaning             |
| --------- | -------------------------- | -----------------------------------: | ------------------- |
| `url`     | `string \| undefined`      | `constructor.showUrl(getRouteKey())` | Override delete URL |
| `headers` | `object \| undefined`      |                          `undefined` | Request headers     |
| `signal`  | `AbortSignal \| undefined` |                          `undefined` | Abort signal        |

### **Returns**

A promise resolving to:

* `false` when `this.exists` is falsy before any request
* `true` after successful remote deletion

### **Side Effects**

When deletion runs successfully:

* awaits `constructor.emit('deleting', this)`
* sends `DELETE` request
* removes raw cache entry for the current primary key if present
* calls `constructor.forgetIdentity(id)` if ID is present
* sets `exists = false`
* awaits `constructor.emit('deleted', this)`

### **Throws**

Transport errors from `request()`.

### **Runtime Environment**

Requires configured endpoint and transport.

---

### **Example — Delete existing record**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ id: 1 }, { exists: true });

const ok = await doc.delete();
console.log(ok);        // true
console.log(doc.exists); // false
```

### **Example — No-op delete for non-existing instance**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Draft only" });

const ok = await doc.delete();
console.log(ok); // false
```

### **Example — Custom delete endpoint**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ id: 1 }, { exists: true });

await doc.delete({
  url: "/api/docs/1/archive-delete"
});
```

> **Important**
> `delete()` does **not** remove the route-key index entry from cache. It only removes the primary raw record cache entry and forgets the identity-map instance when an ID exists.

That is a confirmed implementation detail and can matter in long-lived caches.

---

# **12. Lifecycle Events Triggered by Instance Methods**

While events are class-level APIs, the instance methods are what trigger them.

## **12.1 Event Table**

| Method      | Before Request | After Success |
| ----------- | -------------- | ------------- |
| `save()`    | `saving`       | `saved`       |
| `delete()`  | `deleting`     | `deleted`     |
| `refresh()` | —              | —             |

`refresh()` does not emit a dedicated refresh event in this file.

---

## **12.2 Async Listener Behavior**

Because `Model.emit()` awaits promise-returning handlers:

* `save()` waits for `saving` handlers before sending the request
* `save()` waits for `saved` handlers before resolving
* `delete()` waits for `deleting` and `deleted` handlers the same way

### **Example — Pre-save async hook**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.on("saving", async (doc) => {
  if (!doc.get("slug")) {
    doc.set("slug", "generated-slug");
  }
});

const doc = new Doc({ title: "Hello" });
await doc.save();
```

### **Example — Post-delete audit**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.on("deleted", async (doc) => {
  console.log("Deleted:", doc.id());
});
```

> **Tip**
> Event handlers can mutate the model before save, but keep them deterministic and lightweight. Because they are awaited, slow handlers slow down the lifecycle.

---

# **13. Real-World Usage Patterns**

This section shows how the instance API feels in realistic code.

---

## **13.1 Pattern — Edit form with rollback**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = await Doc.find(1);

doc.title = "Draft change";
doc.slug = "new-slug";

if (doc.isDirty()) {
  console.log("Changed fields:", doc.dirtyKeys());
}

// User cancels edit
doc.rollback();

console.log(doc.title); // original value
```

### **Why it works**

* proxy attribute writes go into `_attrs`
* `dirtyKeys()` detects changed top-level fields
* `rollback()` restores `_attrs` from `_original`

---

## **13.2 Pattern — Local optimistic cache commit**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = await Doc.find(1);

doc.title = "Optimistic title";
doc.commit({ ttlMs: 30_000 });

// later, sync remotely
await doc.save();
```

### **Why it works**

* `commit()` updates local cache and resets dirty state
* `save()` later sends the remote update
* the two operations are intentionally separate

---

## **13.3 Pattern — Refresh after server-side change**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = await Doc.findByRouteKey("intro");

// server-side change happens elsewhere

await doc.refresh();

console.log(doc.title); // latest server title
```

---

## **13.4 Pattern — Route-key-aware updates**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = new Doc(
  { id: 1, slug: "my-doc", title: "Hello" },
  { exists: true }
);

await doc.save(); // PUT /api/docs/my-doc
```

This is one of the major ergonomic goals of the file.

---

## **13.5 Pattern — Safe use of `save()` return value**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Hello" });

const rawInstance = await doc.save();

// Safe:
console.log(rawInstance.get("title"));
console.log(doc.title);

// Unsafe assumption in proxy mode:
console.log(rawInstance.title); // do not rely on this
```

---

# **14. Performance Notes for the Instance API**

## **14.1 Cheap operations**

These are effectively O(number of top-level fields) at most, and usually very cheap:

* `get()`
* `set()`
* `has()`
* `id()`
* `routeKey()`
* `getRouteKey()`

## **14.2 Serialization / dirty-check operations**

These scale with the number of top-level keys:

* `toJSON()`
* `isDirty()`
* `dirtyKeys()`

## **14.3 Hydration / rollback / commit**

These scale with object size and clone cost:

* `_identityHydrate()`
* `rollback()`
* `commit()`
* `refresh()`
* `save()`

## **14.4 Practical recommendation**

Keep top-level model payloads reasonably flat and JSON-like.

That fits:

* the cache model
* the clone strategy
* dirty tracking
* serialization

and avoids several subtle comparison issues.

---

# **15. Edge Cases and Gotchas**

This is the section that will save you the most debugging time.

---

## **15.1 Top-level objects/arrays can look dirty immediately**

Because `_original` is cloned and dirty tracking uses strict inequality, top-level objects and arrays typically compare unequal even when you did not edit them after construction.

### **Bad fit example**

```js
const doc = new Doc({
  settings: { dark: true },
  tags: ["a", "b"]
});

console.log(doc.isDirty()); // often true
```

### **Best practice**

Store normalized primitives at the top level whenever possible.

---

## **15.2 Top-level Date fields can also look dirty immediately**

`toJSON()` converts current `Date` values to strings, but `_original` often stores cloned `Date` objects.

### **Example**

```js
const doc = new Doc({
  published_at: new Date()
});

console.log(doc.isDirty()); // may already be true
```

### **Best practice**

Prefer ISO strings from the server/API boundary rather than live `Date` objects in `_attrs`.

---

## **15.3 Returned `this` is not the Proxy wrapper in proxy mode**

This affects:

* `set()`
* `fill()`
* `commit()`
* `rollback()`
* `_identityHydrate()`
* `refresh()`
* `save()`

and any other bound method returning `this`.

### **Practical rule**

Keep using the original proxied variable for property-style attribute access.

---

## **15.4 Spreading a model instance is not the same as serializing it**

This is wrong for plain payload extraction:

```js
const data = { ...doc };
```

Why?
Because enumeration includes internal instance fields too.

### **Correct**

```js
const data = doc.toJSON();
```

---

## **15.5 `save()` expects a single-record response shape**

The implementation does:

```js
const saved = C.upsert(res) || C.from(C._ingestPayload(res), { exists: true });
this._attrs = cloneJsonSafe(saved.toJSON());
```

If the response is:

* an array
* a scalar
* or anything that does not resolve to a single model-like object

then `saved.toJSON()` can fail.

> **Warning**
> `save()` expects the server to return a single record payload or an envelope resolving to a single record object.

---

## **15.6 `refresh()` also assumes a valid model result**

`refresh()` calls:

```js
const fresh = await this.constructor.findByRouteKey(...);
this._attrs = cloneJsonSafe(fresh.toJSON());
```

So it expects `fresh` to be a real model instance.

---

## **15.7 Existing-record operations depend on route identity**

For existing models, `save()`, `refresh()`, and `delete()` use `getRouteKey()`.

If you mutate the route key locally before saving:

```js
doc.slug = "new-slug";
await doc.save();
```

the target URL changes with it.

This is often desirable, but it is important to understand.

---

## **15.8 Existing record with missing route key / ID is awkward**

If `exists === true` but both route key and primary key are missing, then:

* `showUrl(undefined)` effectively collapses toward the collection URL
* delete cache cleanup cannot remove the primary raw cache entry because there is no ID

This is an edge state supported by the constructor logic, but not a healthy long-term model state.

---

## **15.9 `delete()` does not clear the route-key index**

Only the primary raw record cache key is removed.

If your cache lives a long time, stale route-key → ID mappings may persist until overwritten, expired, or manually cleared by a broader cache strategy.

---

## **15.10 `errors`, `meta`, and `relations` are not managed automatically**

This file initializes them, but does not implement:

* validation population
* automatic relation loading
* meta synchronization in save/refresh payloads

You can use them, but this file does not define a richer policy around them.

---

# **16. Summary**

The instance side of `Model.js` is designed to make a record feel like a real working object:

* `_attrs` holds current data
* `_original` holds the rollback/dirty baseline
* proxy mode makes attribute access ergonomic
* `get()` / `set()` / `fill()` / `has()` give explicit control
* `id()` and `getRouteKey()` make routing and persistence predictable
* `toJSON()` defines what gets sent and cached
* `isDirty()` / `dirtyKeys()` / `commit()` / `rollback()` support edit workflows
* `refresh()` / `save()` / `delete()` define the remote lifecycle

But the chapter also reveals the file’s most important sharp edges:

### **1. Dirty tracking is shallow**

Great for simple JSON-like primitives, not for rich nested graphs.

### **2. Proxy ergonomics are real, but method returns are raw-target returns**

You should keep using the original proxied variable.

### **3. Serialization is explicit**

Use `toJSON()` when you want payload data.

### **4. Route keys matter deeply**

They influence refresh, save, delete, Store integration, and reverse routing.

Chapter 5 will move from API reference into **configuration, defaults, recommended subclass patterns, and integration guidance** for real applications.

---

Reply: **“Begin Chapter 5”** to continue.
