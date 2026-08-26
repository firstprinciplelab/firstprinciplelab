# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 7 — Performance Characteristics & Optimization Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`Model.js` is small, but it is not trivial.

A single call such as:

```js
await Doc.find(1);
```

can involve several layers:

* cache lookup
* route-key mapping
* identity-map reuse
* raw-to-instance materialization
* cloning
* lifecycle events
* network I/O
* cache writes
* optional cache subscriptions

That is a good thing. It means the module gives you real functionality. But it also means performance depends on **how you use it**, **how large your records are**, and **which features you leave enabled**.

This chapter explains the module’s actual runtime cost profile:

* what is effectively O(1)
* what scales with record size
* what scales with list size
* where memory goes
* which features cost the most
* how to configure models for editor-heavy vs read-heavy workloads

---

# **2. How to Read Performance Claims in This Chapter**

Performance discussions only stay trustworthy when they are honest about what the code proves vs what must be inferred.

## **✅ Confirmed by `Model.js`**

These statements come directly from the file:

* `find()` performs cache-first reads unless `force` is truthy
* `find()` de-duplicates concurrent in-flight loads by model name and ID
* `list()` does **not** have the same in-flight de-duplication layer
* `upsert()` writes raw records into cache and also writes a route-key → ID mapping when the route key exists
* `from()` can reuse a live identity-map instance
* `_identityHydrate()` can preserve dirty fields
* `select(id)` re-wraps cache results into model instances on each read
* `save()` and `refresh()` both perform cloning and instance-state replacement after the request path completes
* lifecycle hooks can add synchronous or awaited work

## **⚠️ Inference / dependent on external contracts**

These are strongly suggested, but depend on the configured store/cache implementation:

* cache `get` / `set` / `has` / `del` / `select` are treated as effectively constant-time if the cache is map-like
* TTL metadata helps only if the cache honors it
* cache subscription fan-out cost depends on how the underlying cache implements `subscribe()`

That distinction matters. `Model.js` is a model layer; it sits on top of other abstractions.

---

# **3. Cost Model: The Four Dimensions That Actually Matter**

To talk about performance clearly, it helps to name the variables.

| Symbol | Meaning                                                                                       |
| ------ | --------------------------------------------------------------------------------------------- |
| `k`    | Size of one record payload in practical terms: top-level fields plus clone/serialization work |
| `r`    | Number of records in a list response                                                          |
| `h`    | Number of registered handlers for the lifecycle event being emitted                           |
| `p`    | Number of query parameters, including repeated array values                                   |

In real applications, the cost of `Model.js` is mostly shaped by four things:

### **1. Record size**

Large records cost more to:

* clone
* serialize
* dirty-check
* hydrate
* keep in memory

### **2. List size**

Large list responses multiply per-record work:

* cache writes
* route-index writes
* model materialization
* hydration events
* optional identity subscriptions

### **3. Identity behavior**

Identity reuse is great for coherence, but it can also increase:

* memory retention
* subscription count
* repeated hydration work

### **4. Event handlers**

Lifecycle events are convenient, but synchronous handlers run real code in the hot path.

---

# **4. Complexity Reference Table**

The table below describes the cost inside `Model.js` itself.

> **Note**
> “O(1)” below should be read as **effectively constant-time assuming a map-like cache/store**, which is the intended shape, not as a mathematical guarantee imposed by this file.

| API / Path                                  | Real-World Cost                      | What Dominates                                                       |
| ------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------- |
| `modelName()`, `pk()`, `rk()`               | O(1)                                 | Static property resolution                                           |
| `cacheKey(id)`, `routeIndexKey(routeValue)` | O(1)                                 | String construction                                                  |
| `getStore()`, `getCache()`                  | O(1)                                 | Static/store property lookup                                         |
| `getIdentity(id)`                           | O(1)                                 | Identity-map lookup                                                  |
| `forgetIdentity(id)`                        | O(1)                                 | Map delete + optional unsubscribe                                    |
| `clearIdentityMap()`                        | O(n identities)                      | Iterating all identity subscriptions                                 |
| `new Model(attrs)` / `make(attrs)`          | O(k)                                 | Attribute copy + `_original` clone                                   |
| `from(raw)`                                 | O(1) lookup + O(k) construct/hydrate | Identity-map check + instance creation or hydration                  |
| `upsert(one record)`                        | O(k)                                 | payload unwrap, ID extraction, up to 2 cache writes, materialization |
| `upsert(array)`                             | O(r × k)                             | Repeats per record                                                   |
| `peek(id)`                                  | O(1) + `from(raw)`                   | Cache read + materialization                                         |
| `select(id)` setup                          | O(1)                                 | Cache selector creation                                              |
| `select(id)` read                           | O(1) + `from(raw)`                   | Raw selector read + materialization                                  |
| `find(id)` cache hit                        | O(1) + `peek(id)`                    | Cache read path                                                      |
| `find(id)` miss                             | O(1) bookkeeping + network + O(k)    | In-flight map, request, upsert/materialize                           |
| `findByRouteKey(routeValue)` hit            | O(1) + `peek(id)`                    | Route-index lookup + cache read                                      |
| `findByRouteKey(routeValue)` miss           | Same as `find(...)`                  | Fallback request path                                                |
| `list(params)`                              | O(p) + network + O(r × k)            | Query-string build + per-record upsert/materialization               |
| `query().where/page/limit`                  | O(1)                                 | Params mutation                                                      |
| `toJSON()`                                  | O(k top-level)                       | Top-level iteration                                                  |
| `isDirty()`                                 | O(k top-level)                       | `toJSON()` + union-of-keys comparison                                |
| `dirtyKeys()`                               | O(k top-level)                       | Same as `isDirty()`, but collecting changed keys                     |
| `_identityHydrate(raw)`                     | O(k)                                 | Dirty check + clone/assignment                                       |
| `commit()`                                  | O(k)                                 | `toJSON()`, `upsert()`, `_original` reset                            |
| `rollback()`                                | O(k)                                 | Cloning `_original`                                                  |
| `refresh()`                                 | network + O(k)                       | Remote lookup + final local copy/reset                               |
| `save()`                                    | network + O(k) + O(h)                | serialize, request, response materialization, event hooks            |
| `delete()`                                  | network + O(1) + O(h)                | request, cache cleanup, identity cleanup, event hooks                |
| `emit(event, ...args)`                      | O(h) + handler time                  | Listener count and callback work                                     |

---

# **5. What the Hot Paths Really Are**

Not every method matters equally.

In practice, almost all real performance cost clusters into five hotspots.

---

## **5.1 Hot Path A — Large List Responses**

This is the biggest local CPU path in the module.

When `list()` receives an array of `r` records, it eventually does:

1. `request()`
2. `_ingestPayload()`
3. `upsert(array)`
4. for each record:

   * unwrap
   * extract ID
   * write raw record into cache
   * write route-index entry into cache
   * materialize a model instance with `from()`
   * maybe attach an identity subscription
   * emit `hydrated`

That means a list of 200 rows is **not** “one operation.” It is 200 per-record flows.

### **Per-record local work on list load**

Each record can produce up to:

* 1 raw cache write
* 1 route-index cache write
* 1 model instance creation or hydration
* 1 `hydrated` event emission
* 1 identity subscription attachment if it is the first live instance for that ID and subscriptions are enabled

> **Important**
> Even when `routeKeyName` is not custom, `rk()` falls back to the primary key. So keyed records still typically produce a route-index entry such as `id -> id`.

That is a confirmed implementation detail and an important one for large collections.

---

## **5.2 Hot Path B — Repeated Materialization of the Same Record**

This happens more often than people expect.

These APIs all call `from(...)`:

* `peek()`
* `select()` reads
* `upsert()`
* `find()`
* `list()`

With identity mapping enabled, `from(...)` does **not** simply return the existing live instance. It first attempts to hydrate it in place with `_identityHydrate(...)`.

That means repeated materialization of the same record is not free.

### **Why this matters**

If you keep calling:

```js
const doc = selectedDoc();
```

many times inside one render/effect/computation, you are paying:

* raw read
* identity lookup
* hydration logic
* possible dirty-key calculation
* possible cloning

more than once.

---

## **5.3 Hot Path C — Save / Refresh on Large Records**

Write paths are more expensive than they look.

A successful `save()` on an existing record can involve:

1. `emit("saving", this)`
2. `toJSON()`
3. request body serialization
4. network request
5. response parsing
6. `upsert(response)`
7. `from(...)`
8. possible identity hydration
9. copy `saved.toJSON()` into `_attrs`
10. reset `_original`
11. `emit("saved", this, response)`

`refresh()` has a similar pattern:

1. compute route key
2. force a remote load
3. go through `findByRouteKey() -> find() -> request() -> upsert() -> from()`
4. then copy `fresh.toJSON()` into the current instance
5. reset `_original`

So the network is usually the largest cost, but the local work is still non-trivial, especially for large records or frequent autosave patterns.

---

## **5.4 Hot Path D — Dirty Tracking on Edit-Heavy Models**

`isDirty()` and `dirtyKeys()` are easy to call, so they tend to get called often.

They both:

* build `now = toJSON()`
* compare against `_original`
* iterate the union of keys

For ordinary small record objects, this is fine.

For larger records or frequent repeated calls during input handling, it becomes noticeable.

### **Practical implication**

This is usually still fast enough for typical forms, but you should avoid calling `dirtyKeys()` or `isDirty()` dozens of times per render pass on large model objects.

---

## **5.5 Hot Path E — Event Handlers**

Events are not free, especially the `hydrated` event.

### **Why `hydrated` is special**

It can fire during:

* `from()`
* `peek()`
* `select()` reads
* `upsert()`
* `find()`
* `list()`

For a large list response, a synchronous `hydrated` listener may run once per record.

### **Example of a potentially expensive pattern**

```js
Doc.on("hydrated", (doc) => {
  // expensive synchronous work here
  console.log(doc.id(), doc.title);
});
```

Now imagine a `Doc.list()` returning 300 rows.

That handler can run 300 times during the list materialization path.

> **Warning**
> `save()` and `delete()` await their lifecycle hooks. Slow `saving`, `saved`, `deleting`, or `deleted` handlers directly slow those operations.

---

# **6. Memory Model: Where the Bytes Go**

CPU time matters, but memory is the other half of the story.

A single keyed record can exist simultaneously in several places.

## **6.1 Common memory footprint for one identity-mapped record**

| Layer                 | What is stored                                           |
| --------------------- | -------------------------------------------------------- |
| Cache raw entry       | Plain raw payload object                                 |
| Cache route index     | Route value → primary key scalar mapping                 |
| Identity map          | One live model instance                                  |
| Instance `_attrs`     | Current working attribute object                         |
| Instance `_original`  | Baseline clone for dirty tracking                        |
| Identity subscription | One unsubscribe closure/reference when `subscribe: true` |

So in the common identity-enabled case, one record may exist as:

* **1 raw cached payload**
* **1 live `_attrs` copy**
* **1 live `_original` copy**
* **1 route-index entry**
* **1 live subscription reference**

That is not a bug. It is the architecture.

But it does mean high-cardinality model sets can grow memory quickly if identity entries are never cleared.

---

## **6.2 Transient memory spikes**

Some operations temporarily create even more copies.

### **Examples**

* constructor:

  * shallow `_attrs`
  * cloned `_original`

* full `_identityHydrate(...)`:

  * clone incoming object into `_attrs`
  * clone incoming object into `_original`

* `refresh()`:

  * `fresh.toJSON()`
  * clone into `_attrs`
  * clone again into `_original`

* `save()`:

  * `toJSON()` request payload
  * response payload
  * possible identity hydration
  * final copy into `_attrs`
  * final copy into `_original`

These extra copies are usually brief, but they matter when records are large.

---

## **6.3 Identity map retention**

Identity-mapped instances remain in memory until one of these happens:

* `forgetIdentity(id)`
* `clearIdentityMap()`
* `delete()` of that record
* full runtime teardown / page reload

That means a long-lived SPA tab can accumulate many live instances if the app continuously materializes new IDs and never forgets them.

### **Practical consequence**

Identity is excellent for active working sets.
It is less ideal for huge, ever-growing browsing sessions unless you clean it up.

---

# **7. The Fastest and Slowest Paths**

A quick ranking is often more useful than raw Big-O.

## **7.1 Fastest practical read paths**

### **Fastest live-instance lookup**

```js
Doc.getIdentity(id)
```

Why:

* direct identity-map lookup
* no cache read
* no hydration
* no new instance work

### **Fastest cache-based read**

```js
Doc.peek(id)
```

Why:

* one cache read
* one `from(...)` pass

### **Fastest full API fallback**

```js
await Doc.find(id)
```

Why:

* cache-first
* network only when needed
* in-flight de-duplication on misses

> **Tip**
> Use `getIdentity(id)` only when you truly want “return the already-live instance if it exists.” It is an advanced lookup, not a network-capable loader.

---

## **7.2 Slowest common paths**

These tend to cost the most:

### **1. Large `list()` responses with identity + subscriptions + hydrated listeners**

This is the heaviest local combination.

### **2. Repeated `selectedModel()` calls in one render/effect**

Every call can trigger another materialization/hydration pass.

### **3. Frequent `save()` calls on large records**

Especially with lifecycle listeners and large payload serialization.

### **4. High-cardinality browsing with identity never cleared**

This shifts cost from CPU to memory/subscription retention.

---

# **8. Optimization Patterns That Actually Match the Code**

This section focuses on changes you can make **without inventing APIs**.

---

## **8.1 Pattern A — Disable identity for high-volume, read-only models**

If a model is used mostly for:

* logs
* reporting rows
* import/export snapshots
* one-shot list display

then identity reuse may not be worth the memory and subscription cost.

### **Example**

```js
import { Model } from "./Model.js";

class AuditLog extends Model {
  static endpoint = "/api/audit-logs";
  static useProxy = false;
}

AuditLog.identity(false);
```

### **Why this helps**

* no identity-map retention
* no cache subscription attachment
* repeated materialization returns fresh instances
* explicit access avoids proxy overhead and confusion in bulk processing code

---

## **8.2 Pattern B — Keep identity, but disable subscriptions**

This is a good middle ground.

### **Example**

```js
import { Model } from "./Model.js";

class Report extends Model {
  static endpoint = "/api/reports";
}

Report.identity({
  enabled: true,
  subscribe: false,
  preserveDirty: true
});
```

### **Why this helps**

* you still get one live instance per ID
* repeated materialization reuses that instance
* but cache writes do not attach a live subscription per identity entry

This is useful when object stability matters more than real-time cache-driven hydration.

---

## **8.3 Pattern C — Read a selector once per render/effect**

### **Good**

```js
const selectedDoc = Doc.select(1);

function render() {
  const doc = selectedDoc();
  console.log(doc?.title, doc?.slug);
}
```

### **Avoid**

```js
const selectedDoc = Doc.select(1);

function render() {
  console.log(selectedDoc()?.title);
  console.log(selectedDoc()?.slug);
}
```

### **Why this helps**

Each selector read can go through:

* raw cache read
* `from(...)`
* identity lookup
* hydration

So dereference once, then reuse the returned model inside that render pass.

---

## **8.4 Pattern D — Keep `hydrated` listeners rare and lightweight**

### **Better**

```js
Doc.on("hydrated", (doc) => {
  // tiny sync work only
  doc.meta.lastHydratedAt = Date.now();
});
```

### **Avoid**

```js
Doc.on("hydrated", (doc) => {
  // expensive sync work for every materialization
  heavySynchronousFormatting(doc);
  heavySynchronousAnalytics(doc);
});
```

### **Why this helps**

`hydrated` can fire a lot:

* once per record in a list
* on cache peeks
* on select reads
* during upserts

The more data you load, the more this matters.

---

## **8.5 Pattern E — Do not spam `force: true`**

### **Prefer**

```js
const doc = await Doc.find(1);
```

### **Use force intentionally**

```js
const doc = await Doc.find(1, { force: true });
```

### **Why this helps**

Without `force`, `find()` can:

* return a cached hit immediately
* avoid a network round-trip
* still de-duplicate concurrent misses

Serial forced finds skip that short-circuit and pay the remote path every time.

---

## **8.6 Pattern F — Debounce or batch save triggers outside the model**

`Model.js` does not implement debounce itself, but the write path is heavy enough that UI/controller code should avoid saving on every keystroke.

### **Example**

```js
let saveTimer = null;

function scheduleSave(doc) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    doc.save().catch(console.error);
  }, 300);
}
```

### **Why this helps**

A save includes:

* `toJSON()`
* request serialization
* response parsing
* upsert/materialization
* final copy/reset
* lifecycle hooks

That is too much work for ultra-high-frequency input events.

---

## **8.7 Pattern G — Clear identities when the working set changes**

If your app navigates between large, unrelated data sets, cleanup matters.

### **Example**

```js
function leaveDocsArea() {
  Doc.clearIdentityMap();
}
```

Or for a single record:

```js
function closeDoc(doc) {
  const id = doc.id();
  if (id != null) Doc.forgetIdentity(id);
}
```

### **Why this helps**

It releases:

* live instance retention
* subscription references for those identities

This is especially helpful in long-lived SPA sessions.

---

## **8.8 Pattern H — Keep top-level model fields flat and JSON-like**

This helps both CPU and correctness.

### **Better**

```js
const doc = new Doc({
  id: 1,
  title: "Intro",
  slug: "intro",
  published: true
});
```

### **Riskier**

```js
const doc = new Doc({
  id: 1,
  settings: { dark: true, compact: false },
  tags: ["js", "reactive"],
  publishedAt: new Date()
});
```

### **Why this helps**

Flat JSON-like fields reduce surprise in:

* dirty tracking
* cloning
* hydration
* serialization

This is a performance optimization **and** a predictability optimization.

---

# **9. Workload-Specific Recommendations**

The right configuration depends on the workload.

## **9.1 Interactive editor / detail page**

### **Recommended**

```js
Doc.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: true
});
```

### **Why**

* one live object per record
* cache-driven coherence
* unsaved edits are protected

### **Tradeoff**

More memory per active record.

---

## **9.2 Large read-only index pages**

### **Recommended**

```js
SearchResult.identity(false);
```

Or:

```js
SearchResult.identity({
  enabled: true,
  subscribe: false,
  preserveDirty: false
});
```

### **Why**

* avoids subscription fan-out
* reduces retained live instances
* list-heavy pages are usually the heaviest local CPU path

---

## **9.3 Background processing / bulk transforms**

### **Recommended**

```js
class AuditLog extends Model {
  static endpoint = "/api/audit-logs";
  static useProxy = false;
}

AuditLog.identity(false);
```

### **Why**

* explicit instance behavior
* no proxy-return confusion
* no identity retention
* less runtime baggage for bulk loops

---

## **9.4 Route-heavy content pages**

### **Recommended**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
  static cacheTtlMs = 60_000;
}
```

### **Why**

* route identity is first-class
* cache can stay reasonably warm
* repeated route-based fetches can hit route-index mapping and cache before network

---

# **10. “Avoid This” List**

These are the performance anti-patterns most likely to bite real apps.

---

## **10.1 Avoid calling `selectedModel()` repeatedly in the same render/effect**

Bad:

```js
console.log(selectedDoc()?.title);
console.log(selectedDoc()?.slug);
```

Better:

```js
const doc = selectedDoc();
console.log(doc?.title, doc?.slug);
```

---

## **10.2 Avoid expensive `hydrated` listeners on list-heavy models**

Bad:

```js
Doc.on("hydrated", heavySyncWork);
```

Especially bad when:

```js
await Doc.list({ page: 1, limit: 200 });
```

---

## **10.3 Avoid identity subscriptions for massive, disposable working sets**

If the page constantly materializes new IDs and does not revisit them, `subscribe: true` may cost more than it helps.

---

## **10.4 Avoid top-level `Date`, array, and nested object fields in dirty-check-heavy forms**

The module’s dirty tracking is shallow. Flat JSON-like fields are much cheaper and much more predictable.

---

## **10.5 Avoid repeated `force: true` reads unless freshness is truly required**

The cache-first path exists for a reason.

---

## **10.6 Avoid saving on every keystroke**

The write path is too heavy for that unless the payload is tiny and the UX absolutely requires it.

---

## **10.7 Avoid assuming `delete()` fully clears all related cache bookkeeping**

The primary raw record is removed. The route-index entry is not explicitly removed in this file.

That means:

* some stale route-index mappings can linger
* they cause minor extra lookup work
* they can add memory churn until expiry/overwrite/clear

---

# **11. Performance Symptom Matrix**

This is a quick operational guide for likely causes.

| Symptom                                          | Likely Cause                                                                    | Fix                                                                                           |
| ------------------------------------------------ | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Large list pages feel heavy                      | Per-record upsert/materialization + hydrated listeners + identity subscriptions | Paginate server-side, reduce listeners, disable identity or subscriptions for that model      |
| Re-renders feel more expensive than expected     | Repeated selector dereferences in one render/effect                             | Read the selector once and reuse the model                                                    |
| Memory grows during long SPA sessions            | Identity map retains many live instances                                        | Use `forgetIdentity()` / `clearIdentityMap()` or disable identity for high-cardinality models |
| Save feels slow even on a fast network           | Large payload clone/serialize cost or slow lifecycle hooks                      | Keep payload flatter, debounce saves, keep hooks light                                        |
| Refresh feels redundant/heavy                    | `refresh()` goes through remote load + final local copy/reset                   | Use refresh intentionally, abort stale refreshes, avoid forcing too often                     |
| Route-based lookups do extra work after deletion | Route-index entry may still exist                                               | Accept minor overhead, use TTL/clears, or broader invalidation strategy                       |

---

# **12. A Practical Optimization Checklist**

When a model starts feeling “too heavy,” work through this list in order.

## **Step 1 — Check the workload**

Is this model:

* editable and long-lived?
* read-only and high-volume?
* transient and disposable?

The answer should shape identity and proxy settings.

## **Step 2 — Look at record shape**

Are top-level fields mostly:

* strings
* numbers
* booleans
* nulls

or mostly:

* arrays
* nested objects
* `Date` instances

The former fits the module much better.

## **Step 3 — Check event handlers**

Are there `hydrated`, `saving`, or `saved` listeners doing real work?
If yes, keep them tiny.

## **Step 4 — Check selector usage**

Are you dereferencing `selectedModel()` many times per render/effect?
If yes, collapse that to one read.

## **Step 5 — Check identity scope**

Do you really need:

* identity reuse
* subscriptions
* dirty preservation

for this model type?

## **Step 6 — Check write frequency**

If the app saves too often, fix it at the UI/controller layer.

---

# **13. Summary**

`Model.js` performs well when it is matched to the right workload.

Its key performance characteristics are:

### **1. Single-record paths are usually cheap**

Especially:

* `getIdentity()`
* `peek()`
* cache-hit `find()`

### **2. List responses are the main local hotspot**

Because every returned record can trigger:

* two cache writes
* materialization
* hydration events
* optional identity subscriptions

### **3. Identity is powerful, but not free**

It improves coherence, but increases:

* memory retention
* subscription count
* repeated hydration work

### **4. Dirty tracking is lightweight for flat records**

It becomes more costly and less predictable with nested or non-JSON-like top-level values.

### **5. Write paths are real workflows**

`save()` and `refresh()` do more than just “hit the network.”

### **6. The biggest wins are configuration wins**

The most effective performance improvements usually come from:

* choosing the right identity mode
* keeping payloads flat
* limiting sync event work
* dereferencing selectors once
* cleaning up identity maps when the working set changes

Chapter 8 will move into **debugging and troubleshooting**, including symptom-to-cause-to-fix guidance for route-key mismatches, cache confusion, dirty-state surprises, proxy behavior, Store binding errors, and failed save/delete flows.

---

Reply: **“Begin Chapter 8”** to continue.
