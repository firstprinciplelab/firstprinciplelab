---
title: Observability
description: CHAPTER 20 — Observability, Diagnostics, and Production Monitoring
section: rawmongo-model
docPath: rawmongo/model
category: Observability
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`model.js` does not implement a full observability framework. It exposes several useful diagnostic surfaces by delegating to `QueryBuilder`, `Collection`, and `ChangeStream`: query inspection through builder state, collection metrics through stats helpers, live collection monitoring through `watch()`, scalar health checks through count/existence helpers, and lower-level escape hatches through `native()`.

This chapter documents how to observe `Model` safely in production without mistaking debug helpers for monitoring systems or exposing sensitive data through logs.

---

### **1. Observability Mental Model**

`Model` provides four practical observability paths:

```text picker
Model observability
├─ query inspection
│  ├─ QueryBuilder.dump()
│  ├─ selected explain helpers
│  └─ explicit logging around filters/options
├─ collection diagnostics
│  ├─ stats()
│  ├─ dataSize()
│  ├─ storageSize()
│  ├─ totalIndexSize()
│  ├─ totalSize()
│  ├─ isCapped()
│  └─ latencyStats()
├─ live change monitoring
│  └─ watch()
└─ write-result inspection
   ├─ update result counts
   ├─ delete result counts
   ├─ bulkWrite result counts
   └─ atomic metadata when requested
```

The key rule is that **observability is mostly collection-level**, not model-instance-level. `Model` has no `beforeSave`, `afterSave`, `saved`, `deleted`, or `updated` event system. Live monitoring uses change streams; write confirmation uses returned raw result objects; query inspection uses builder/collection diagnostics.

---

### **2. What `Model` Does Not Observe Automatically**

Before adding monitoring around `Model`, it is important to know what does **not** exist in this module.

| Feature                                 | Status          | Recommended substitute                       |
| --------------------------------------- | --------------- | -------------------------------------------- |
| model lifecycle events                  | Not implemented | explicit service-layer logging or `watch()`  |
| automatic query logging                 | Not implemented | wrap service methods or builders             |
| automatic slow-query detection          | Not implemented | measure around awaited calls                 |
| automatic write audit records           | Not implemented | create audit documents explicitly            |
| automatic error classification          | Not implemented | catch and classify at application boundaries |
| automatic metric emission               | Not implemented | instrument service functions                 |
| automatic redaction                     | Not implemented | sanitize logs manually                       |
| automatic request/user context tracking | Not implemented | pass context through application code        |

> **Warning**
> Do not rely on `Model` itself to emit operational events. If you need request-aware audit logs, create them explicitly in your application/service layer.

---

### **3. Query Inspection**

#### **3.1 Use `dump()` for local debugging**

`QueryBuilder.dump()` prints the current query state.

```js picker
User
  .where("role", "admin")
  .orderBy("_id", "desc")
  .dump();
```

It is useful for development because it exposes the builder’s assembled state.

##### **Best uses**

* checking generated filters
* checking sort/limit/projection options
* confirming aggregation pipeline state
* debugging relation-scoped queries

##### **Production caution**

Filters and options can contain sensitive values such as emails, tokens, tenant ids, or internal status flags.

> **Warning**
> Avoid calling `dump()` in production paths unless the logged data has been reviewed and redacted.

---

#### **3.2 Never use `dd()` in production**

`dd()` calls `dump()` and then terminates the process.

```js picker
User.where("role", "admin").dd();
```

This is useful only for local throwaway debugging.

| Environment            | Use `dd()`?              |
| ---------------------- | ------------------------ |
| local manual debugging | acceptable               |
| automated tests        | avoid                    |
| CLI scripts            | avoid unless intentional |
| web server             | never                    |
| worker process         | never                    |
| production             | never                    |

> **Warning**
> `dd()` is an availability risk because it calls `process.exit(1)`.

---

#### **3.3 Prefer structured query logging in application code**

Instead of dumping full query objects, log safe metadata.

```js picker
const started = Date.now();

const users = await User
  .where("role", "admin")
  .limit(50)
  .get();

logger.info({
  event: "users.admins.query",
  collection: User.collectionName,
  count: users.length,
  duration_ms: Date.now() - started,
});
```

This gives operational value without exposing raw filters.

#### **3.4 Log raw filters only after redaction**

When you must log a filter, redact known sensitive fields first.

```js picker
function redactFilter(filter) {
  const copy = structuredClone(filter);

  for (const key of ["password", "token", "reset_token", "api_key"]) {
    if (key in copy) {
      copy[key] = "[REDACTED]";
    }
  }

  return copy;
}

const filter = { email: "ada@example.com", reset_token: "secret" };

logger.debug({
  event: "users.lookup",
  collection: User.collectionName,
  filter: redactFilter(filter),
});
```

> **Note**
> `Model` does not redact logs. Redaction belongs to application code.

---

### **4. Collection Diagnostics**

`Model` exposes collection-level diagnostic helpers through static methods. These are not model-aware; they are collection metrics.

#### **4.1 Stats helpers**

| Method                  | Purpose                        | Return style     |
| ----------------------- | ------------------------------ | ---------------- |
| `stats(options)`        | raw collection stats command   | raw stats object |
| `dataSize()`            | document data size helper      | number           |
| `storageSize()`         | storage allocation helper      | number           |
| `totalIndexSize()`      | total index size helper        | number           |
| `totalSize()`           | storage + index size helper    | number           |
| `isCapped()`            | capped collection check        | boolean          |
| `latencyStats(options)` | latency diagnostic aggregation | array            |

Example:

```js picker
const stats = await User.stats({ scale: 1024 });

logger.info({
  event: "users.collection.stats",
  collection: User.collectionName,
  count: stats.count,
  size_kb: stats.size,
  storage_size_kb: stats.storageSize,
  total_index_size_kb: stats.totalIndexSize,
});
```

#### **4.2 Derived size helpers**

Use derived helpers when you only need scalar values.

```js picker
const dataSize = await User.dataSize();
const storageSize = await User.storageSize();
const indexSize = await User.totalIndexSize();
const totalSize = await User.totalSize();

logger.info({
  collection: User.collectionName,
  dataSize,
  storageSize,
  indexSize,
  totalSize,
});
```

##### **When to use derived helpers**

| Need                      | Recommended helper |
| ------------------------- | ------------------ |
| document data footprint   | `dataSize()`       |
| allocated storage         | `storageSize()`    |
| index footprint           | `totalIndexSize()` |
| storage + index footprint | `totalSize()`      |
| raw stats details         | `stats()`          |

#### **4.3 Capped collection check**

```js picker
const capped = await User.isCapped();

logger.info({
  collection: User.collectionName,
  capped,
});
```

This is a diagnostic helper, not a schema assertion system.

#### **4.4 Latency stats**

```js picker
const latency = await User.latencyStats();

logger.info({
  collection: User.collectionName,
  latency,
});
```

`latencyStats()` returns collection-layer aggregation output. Treat the shape as raw diagnostic data from the lower collection/server layer.

---

### **5. Live Collection Monitoring With `watch()`**

`Model.watch()` returns a raw `ChangeStream`.

```js picker
const stream = User.watch();
```

This is collection-level observation. It is not a model lifecycle hook system.

#### **5.1 Event-mode monitoring**

```js picker
const stream = User.watch();

stream.on("change", (change) => {
  logger.info({
    event: "users.change",
    operationType: change.operationType,
    documentKey: change.documentKey,
  });
});

stream.on("error", (err) => {
  logger.error({
    event: "users.change_stream.error",
    message: err.message,
  });
});

stream.on("close", () => {
  logger.warn({
    event: "users.change_stream.close",
  });
});
```

#### **5.2 Async-iterator monitoring**

```js picker
const stream = User.watch();

try {
  for await (const change of stream) {
    logger.info({
      event: "users.change",
      operationType: change.operationType,
      documentKey: change.documentKey,
    });
  }
} catch (err) {
  logger.error({
    event: "users.change_stream.error",
    message: err.message,
  });
} finally {
  await stream.close();
}
```

#### **5.3 Redaction is required**

Change documents are raw stream events. They do not apply:

* `hidden`
* `appends`
* `toJSON()`
* `toPublicJSON()`
* authorization filters
* nested redaction

Do not broadcast raw change documents directly to clients.

```js picker
stream.on("change", (change) => {
  const safe = {
    operationType: change.operationType,
    documentKey: change.documentKey,
  };

  auditLogger.info(safe);
});
```

> **Warning**
> A change stream is a powerful diagnostic tool, but it can expose raw document data depending on pipeline/options. Redact before logging or broadcasting.

---

### **6. Write Result Monitoring**

Raw/static write helpers return result objects that should be inspected when operational certainty matters.

#### **6.1 Update monitoring**

```js picker
const result = await User.updateOne(
  { _id: userId },
  { $set: { active: false } }
);

logger.info({
  event: "users.update_one",
  matched: result.matchedCount,
  modified: result.modifiedCount,
  upserted: result.upsertedCount,
});
```

##### **Operational interpretation**

| Field           | Meaning                               |
| --------------- | ------------------------------------- |
| `matchedCount`  | how many documents matched the filter |
| `modifiedCount` | how many were changed                 |
| `upsertedCount` | how many were inserted through upsert |
| `upsertedId`    | inserted id when applicable           |

> **Warning**
> Instance `save()` ignores the update result. If you need matched/modified counts, use raw update helpers directly.

---

#### **6.2 Delete monitoring**

```js picker
const result = await User.deleteMany({ inactive: true });

logger.info({
  event: "users.delete_many",
  deleted: result.deletedCount,
});
```

Use this for cleanup jobs, maintenance tasks, and admin actions where deletion count matters.

#### **6.3 Bulk write monitoring**

```js picker
const result = await User.bulkWrite(
  [
    { insertOne: { document: { email: "a@example.com" } } },
    { deleteMany: { filter: { inactive: true } } },
  ],
  { ordered: false }
);

logger.info({
  event: "users.bulk_write",
  inserted: result.insertedCount,
  matched: result.matchedCount,
  modified: result.modifiedCount,
  deleted: result.deletedCount,
  upserted: result.upsertedCount,
});
```

##### **Important limitation**

`bulkWrite()` is a sequential client-side convenience loop in the current implementation. Monitor it as a convenience helper, not as a single high-throughput server bulk primitive.

---

### **7. Read Result Monitoring**

#### **7.1 Counting documents**

```js picker
const count = await User.countDocuments({ active: true });

logger.info({
  event: "users.active.count",
  count,
});
```

#### **7.2 Existence checks**

```js picker
const hasAdmins = await User.exists({ role: "admin" });

logger.info({
  event: "users.admins.exists",
  exists: hasAdmins,
});
```

Use `exists()` when you only need a boolean.

#### **7.3 Pluck-based diagnostics**

```js picker
const roles = await User.distinct("role");

logger.info({
  event: "users.roles.distinct",
  roles,
});
```

or:

```js picker
const emails = await User.pluck("email", { active: true });

logger.info({
  event: "users.active.emails.sample",
  count: emails.length,
});
```

> **Warning**
> Avoid logging full plucked arrays when they contain personal or sensitive data.

---

### **8. Explaining Queries**

`Model.explain(verbosity)` exposes a helper object for explain-style operations, but not every path is equally reliable in the current implementation.

#### **8.1 Safer path: count explain**

```js picker
const plan = await User
  .explain("executionStats")
  .count({ role: "admin" });
```

This is the explain path documented as wired through an explicit command.

#### **8.2 Avoid unsupported builder explain**

Avoid:

```js picker
await User.where("role", "admin").explain();
```

The current builder-level `explain()` path references a missing builder method.

#### **8.3 Be careful with `Model.explain().find()` and `.aggregate()`**

The model/collection explain helper exposes `find` and `aggregate` methods, but the current cursor classes do not provide a reliable `explain()` implementation for those paths. Use the count explain path unless the lower cursor implementation has been verified in your source snapshot.

> **Warning**
> Do not advertise or rely on unsupported explain paths in operational tooling.

---

### **9. Observing Query Cache Behavior**

`Model.setCache(cache)` only injects a cache engine into new model builders. Caching only happens when the builder uses `.cache(seconds)`.

#### **9.1 Instrument the cache engine**

Because `Model` does not expose cache metrics, wrap the cache engine.

```js picker
function observableCache(cache, logger) {
  return {
    async getOrFetch(key, fetchFn, ttl) {
      const started = Date.now();

      try {
        const value = await cache.getOrFetch(key, fetchFn, ttl);

        logger.info({
          event: "cache.get_or_fetch",
          ttl,
          duration_ms: Date.now() - started,
        });

        return value;
      } catch (err) {
        logger.error({
          event: "cache.get_or_fetch.error",
          message: err.message,
        });

        throw err;
      }
    },
  };
}

Model.setCache(observableCache(cache, logger));
```

#### **9.2 Do not log raw cache keys blindly**

The generated key is derived from collection name, filter, options, and pipeline. It may encode sensitive query values.

Prefer:

```js picker
logger.info({
  event: "cache.get_or_fetch",
  ttl,
  collection: User.collectionName,
});
```

over logging the complete key.

#### **9.3 Monitor cache correctness boundaries**

Track these conditions manually:

| Boundary             | Why it matters                                                       |
| -------------------- | -------------------------------------------------------------------- |
| database namespace   | cache key does not include db name                                   |
| tenant/user boundary | cache key has no authorization context unless the filter includes it |
| query options        | options affect key shape                                             |
| aggregation pipeline | pipeline affects key shape                                           |
| mutable builders     | reused builders can produce unexpected keys                          |

---

### **10. Relation Diagnostics**

Relations return builders, so diagnostics usually means inspecting the generated builder or measuring the executed query.

#### **10.1 Relation-scoped query timing**

```js picker
const started = Date.now();

const posts = await user
  .hasMany(Post, "author_id")
  .where("status", "published")
  .get();

logger.info({
  event: "user.posts.query",
  user_id: user._id,
  count: posts.length,
  duration_ms: Date.now() - started,
});
```

#### **10.2 Polymorphic resolution diagnostics**

```js picker
const type = comment.get("commentable_type");
const registered = Model.resolve(type);

logger.debug({
  event: "comment.morph.resolve",
  type,
  registered: !!registered,
});
```

Then resolve:

```js picker
const parent = await comment.morphTo("commentable");
```

##### **What to monitor**

| Signal                  | Why it matters                          |
| ----------------------- | --------------------------------------- |
| missing type/id         | `morphTo()` returns `null`              |
| unregistered type       | fallback dynamic model may be used      |
| unexpected target class | registry or stored type mismatch        |
| null parent             | missing related document or bad id/type |

> **Tip**
> In production, explicit `Model.register(...)` at boot is better than discovering fallback morph behavior through logs.

---

### **11. Monitoring Long-Running Reads**

Large reads should avoid `get()` unless the full array is truly needed.

#### **11.1 Monitor `lazy()` loops**

```js picker
let count = 0;
const started = Date.now();

for await (const user of User.where("active", true).lazy()) {
  count++;

  if (count % 1000 === 0) {
    logger.info({
      event: "users.lazy.progress",
      count,
      duration_ms: Date.now() - started,
    });
  }
}
```

#### **11.2 Monitor `chunk()` jobs**

```js picker
let total = 0;
const started = Date.now();

await User
  .where("active", true)
  .chunk(500, async (batch) => {
    total += batch.length;

    logger.info({
      event: "users.chunk.progress",
      batch_size: batch.length,
      total,
      duration_ms: Date.now() - started,
    });
  });
```

#### **11.3 Aggregation warning**

Do not use `lazy()` or `chunk()` as monitoring-friendly replacements for `get()` on aggregation-backed builders such as `hasManyThrough()` or `join()` queries. Those executors do not preserve aggregation semantics in the current implementation.

---

### **12. Monitoring Index and Search Operations**

Index and search helpers return raw command-style results or normalized names. Treat them as operational events.

#### **12.1 Index creation**

```js picker
const result = await User.createIndex(
  { email: 1 },
  { unique: true, name: "email_unique" }
);

logger.info({
  event: "users.index.create",
  index: "email_unique",
  result,
});
```

#### **12.2 Index listing**

```js picker
const indexes = await User.listIndexes();

logger.info({
  event: "users.index.list",
  count: indexes.length,
  names: indexes.map(index => index.name),
});
```

#### **12.3 Search index listing**

```js picker
const searchIndexes = await User.listSearchIndexes();

logger.info({
  event: "users.search_indexes.list",
  count: searchIndexes.length,
});
```

> **Warning**
> Do not expose index definitions directly to untrusted users. They can reveal internal field names and search design.

---

### **13. Operational Dashboards**

A practical dashboard around a `Model` subclass can be built from these metrics.

#### **13.1 Suggested model-level metrics**

| Metric                        | Source                         |
| ----------------------------- | ------------------------------ |
| collection document count     | `countDocuments({})`           |
| active subset count           | `countDocuments(filter)`       |
| existence of critical records | `exists(filter)`               |
| collection size               | `dataSize()` / `storageSize()` |
| index size                    | `totalIndexSize()`             |
| total size                    | `totalSize()`                  |
| capped status                 | `isCapped()`                   |
| latency diagnostics           | `latencyStats()`               |
| write matched/modified counts | raw update results             |
| delete counts                 | raw delete results             |
| change activity               | `watch()`                      |
| cache activity                | wrapped cache engine           |

#### **13.2 Example health snapshot**

```js picker
async function userCollectionHealth() {
  const [
    count,
    storageSize,
    indexSize,
    capped,
  ] = await Promise.all([
    User.countDocuments({}),
    User.storageSize(),
    User.totalIndexSize(),
    User.isCapped(),
  ]);

  return {
    collection: User.collectionName,
    count,
    storageSize,
    indexSize,
    capped,
  };
}
```

#### **13.3 Use caution with `Promise.all()`**

Parallel diagnostics are useful, but avoid running expensive diagnostics too frequently on hot production systems. `stats()`, `latencyStats()`, and large counts may have operational cost depending on server behavior and deployment size.

---

### **14. Troubleshooting Matrix**

| Symptom                                                 | Likely cause                                         | How to observe                                            | Fix                                             |
| ------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------- |
| query returned raw docs instead of models               | used raw path such as `findOne()` or `Mongo.table()` | check `instanceof ModelSubclass`                          | use `query()`, `findById()`, or hydrated helper |
| query produced too many logs                            | full filters dumped in production                    | search for `dump()` or raw filter logging                 | replace with structured redacted logs           |
| process exited during debugging                         | `dd()` was called                                    | inspect server logs / exit code                           | remove `dd()` from runtime code                 |
| update “succeeded” but changed nothing                  | matched or modified count was zero                   | log raw update result                                     | inspect `matchedCount` / `modifiedCount`        |
| delete job removed unexpected number                    | broad filter or raw user input                       | log redacted filter and `deletedCount`                    | build filters explicitly and add safeguards     |
| cache returned surprising data                          | shared cache key across db/user/tenant context       | instrument cache namespace and query boundary             | namespace cache or include boundary in filter   |
| relation query appears wrong                            | default key inference mismatch                       | log explicit relation key and local value                 | pass foreign/local keys explicitly              |
| `hasManyThrough()` diagnostics disagree with pagination | aggregation pipeline ignored by `paginate()`         | compare `.get()` vs `.paginate()`                         | avoid non-pipeline-aware executors              |
| change stream logs sensitive data                       | raw change document logged                           | inspect logged payload                                    | redact or transform change events               |
| collection size grows unexpectedly                      | large docs or index growth                           | monitor `dataSize()`, `storageSize()`, `totalIndexSize()` | review indexes and document growth              |

---

### **15. Observability Anti-Patterns**

| Anti-pattern                                        | Why it is risky                   | Better pattern                               |
| --------------------------------------------------- | --------------------------------- | -------------------------------------------- |
| relying on model lifecycle events                   | none exist                        | explicit service logging or `watch()`        |
| logging raw filters globally                        | sensitive data exposure           | structured redacted logs                     |
| using `dd()` in a server                            | exits process                     | use `dump()` locally or logger               |
| broadcasting raw change stream docs                 | leaks raw document data           | transform and authorize                      |
| treating `save()` as confirmation of matched update | update result is ignored          | use raw update helper and inspect counts     |
| using cache without namespace in multi-db apps      | cross-db collision risk           | namespaced cache wrapper                     |
| monitoring aggregation queries through `paginate()` | pipeline not preserved            | use `get()` / explicit aggregation-safe path |
| assuming `stats()` is free                          | diagnostic commands can have cost | sample at controlled intervals               |

---

### **16. Production Observability Checklist**

Use this checklist when adding monitoring around a model.

| Check                                                    | Desired state |
| -------------------------------------------------------- | ------------- |
| queries timed at service boundaries                      | Yes           |
| raw filters redacted before logging                      | Yes           |
| `dump()` limited to development                          | Yes           |
| `dd()` absent from server code                           | Yes           |
| write result counts inspected for critical writes        | Yes           |
| delete counts inspected for destructive jobs             | Yes           |
| change streams have `"error"` and `"close"` handlers     | Yes           |
| change stream payloads redacted before output            | Yes           |
| cache engine instrumented outside `Model`                | Yes           |
| cache namespaces include db/tenant context when needed   | Yes           |
| collection stats sampled intentionally                   | Yes           |
| long-running jobs report progress                        | Yes           |
| aggregation-backed builders use pipeline-aware executors | Yes           |

---

### **17. Final Monitoring Guidance**

The safest way to observe `Model` is to instrument around the boundaries that already exist:

```text picker
before/after awaited queries
raw write result objects
change stream event handlers
collection diagnostic helpers
cache engine wrapper
service-layer audit records
```

Do not wait for `Model` to emit lifecycle events, because it does not. Do not rely on debug helpers as production tooling. Use `watch()` for live collection changes, result counts for write confirmation, stats helpers for collection health, and explicit structured logging for application context.

`Model` is observable when application code treats it as a thin coordination layer and measures the actual delegated operations it performs.


