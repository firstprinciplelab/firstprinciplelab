---
title: Final Code-Truth Audit
description: CHAPTER 13 — Final Code-Truth Audit, Verified Guarantees & Release Checklist
section: rawmongo-collection
docPath: rawmongo-collection
category: Final Code-Truth Audit
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This closing chapter separates three things cleanly: what `Collection` **definitely** guarantees because the code proves it, what is exposed mainly for compatibility or convenience, and what still deserves explicit verification before you treat it as production-stable behavior. `Collection` is a first-class package export, it is instantiated directly by `Db.collection(name, options)`, it is returned unchanged by `Mongo.collection(name)`, and it is also the raw driver handle cached behind `Model.native()`. `Collection.table()` builds a plain `QueryBuilder`, while `Model.query()` builds a model-aware `QueryBuilder`.

### **1. What Is Hard-Guaranteed by the Code**

The `Collection` handle itself is intentionally tiny. Its constructor stores only `db`, `collectionName`, and `options`; `client` and `dbName` are simple forwarding getters; and `execute()` is just a thin pass-through to `db.client.executeCommand(db.databaseName, command, options)`. The object does not own connections, sessions, or a private event system. That makes handle allocation cheap and explains why most real behavior begins only when a helper runs a command or when a cursor/stream is consumed.

The collection’s three most important factory methods are also explicit in code: `find()` returns a `FindCursor`, `aggregate()` returns an `AggregationCursor`, and `watch()` returns a `ChangeStream`. `table()` returns `new QueryBuilder(this)`, and `query()` is only an alias for `table()`. Because `QueryBuilder` defaults `modelClass = null` and `cache = null`, the builder you get from a plain `Collection` is fluent but still raw-document oriented unless you come through the model layer instead.

Several helper semantics are also fully settled by executable code. `estimatedDocumentCount()` is not a distinct estimator here; it simply calls `countDocuments({}, options)`. `insertMany()` mutates input documents by assigning `_id` when it is missing. `bulkWrite()` is a sequential JavaScript loop over helper methods rather than one server-side bulk command. `upsert()` always wraps the payload in `$set`, and `latest()` / `oldest()` always sort by `_id`, not by `createdAt`. `chunk()` only treats `false` as an early-stop signal inside the full-batch branch; the final partial batch is still delivered normally.

Database delegation is equally clear. `Collection.drop(options)` forwards to `Db.dropCollection(this.collectionName, options)`, but `Db.dropCollection(name)` only emits `{ drop: name }`, so collection-level drop options do not affect the command in the current implementation. `Db.renameCollection()` runs on the `admin` database and defaults `dropTarget` with `options.dropTarget || false`. `Db.createIndexes()` mutates unnamed specs by generating `spec.name`, and `Db.listIndexes()` returns only `res.cursor?.firstBatch || []`. Those downstream behaviors are part of the real `Collection` contract because the collection methods delegate directly into them.

### **2. What Is Deliberate but Compatibility-Oriented**

Some public methods are real API, but they are clearly positioned as compatibility or convenience layers rather than the preferred modern core. `remove()` is explicitly marked deprecated and just maps into the shared delete path. `count()` is a legacy alias that routes either to `estimatedDocumentCount()` or `countDocuments()`. The legacy bulk initializers return internal compatibility builders, and those builders eventually funnel non-empty work back into `collection.bulkWrite(...)`. This means the legacy bulk API is a wrapper over the already compatibility-oriented `bulkWrite()` implementation, not a separate optimized execution engine.

The `Mongo` facade also belongs in this category. It is intentionally convenient and shell-like, but it does not create a new abstraction layer. Its constructor resolves a client and db name, then returns `client.db(dbName).collection(collectionName)`. So `Mongo.collection("users")` is not “Mongo-style collection behavior”; it is the same raw `Collection` type you would get from `Db.collection("users")`, just through a globally wired shortcut. That makes it excellent for tooling and concise scripts, but it is still a convenience facade, not a distinct collection implementation.

The same layer distinction appears between `Collection.table()` and `Model.query()`. `Collection.table()` creates a raw `QueryBuilder(this)`, while `Model.query()` creates `new QueryBuilder(this._collection(), this, this._cacheEngine())`. That difference is why the same builder class can behave as a raw-document fluent query API in one path and a model-hydrating query API in another. It also explains why similarly named helpers across the stack are not always semantically identical.

### **3. What Still Needs Verification Before You Promise It as Stable**

The first unresolved area is the `explain()` convenience path. `Collection.explain()` returns helper methods whose `find()` and `aggregate()` branches call `cursor.explain(verbosity)`. `QueryBuilder.explain()` does the same thing through `collection.find(...).explain(...)` or `collection.aggregate(...).explain(...)`. In the supplied cursor implementation, the visible public methods include iteration, `toArray()`, `forEach()`, `close()`, `rewind()`, status helpers, and the `FindCursor` modifiers/builders—but no visible `explain()` method appears in the cited cursor code. Treat `collection.explain().find()`, `collection.explain().aggregate()`, and `builder.explain()` as **⚠️ Needs verification** until the runtime build proves that cursor method exists elsewhere.

The second unresolved area is sessions and transactions. `MongoClient.executeCommand()` injects `lsid`, `txnNumber`, `autocommit`, and `startTransaction` only when `options.session` is present in the third-argument execution-options bag. But `ClientSession.id` is already initialized as `{ id: new BSON.UUID() }`, while `executeCommand()` then injects `finalCommand.lsid = { id: session.id }`, which creates a visible shape mismatch in this snapshot. On top of that, `Collection` does not route options uniformly across every helper: some methods forward execution options cleanly, while others merge or selectively consume them. For transaction-heavy production use, treat session support in this module snapshot as **⚠️ Needs verification** rather than fully signed off.

There is also one small but real cursor quirk worth treating as implementation detail, not public contract: `AbstractCursor` sets `this.isClosed = false` as an instance property and also defines an `isClosed()` method later on the class. That name collision means the property shadows the method on instances. It is another example of why internal cursor details should not be promoted into stable public guarantees unless the code is cleaned up first.

### **4. Release Checklist for Real Applications**

For reusable application services, prefer `db.collection(name)` because it is explicit and dependency-friendly. Use `Mongo.collection(name)` for scripts, migrations, or shell-style tooling where globally wired state is acceptable. Use `collection.table()` when you want fluent raw-document queries, and use `Model.query()` when you want the same fluent style but with model hydration and cache context attached.

Prefer explicit collection helpers when semantics matter. Use `updateOne(..., { upsert: true })` instead of `upsert()` when you need anything beyond a `$set` upsert. Use explicit sorting when “latest” really means a timestamp column rather than `_id`. Use `deleteOne()` / `deleteMany()` instead of deprecated `remove()`. And do not choose `bulkWrite()` because you expect one optimized server-side bulk command; choose it only when you want one mixed-operation API surface and accept per-operation dispatch.

When option routing must be exact—especially for sessions—prefer `collection.execute(command, { session })` or other paths that clearly preserve the execution-options bag. For debugging fluent queries in long-running processes, use `dump()` rather than `dd()`, because `dd()` calls `process.exit(1)`. And for long-lived reads or watches, explicitly close cursors and change streams rather than relying on convenience paths except where the method clearly owns cleanup itself, such as the normal success path of `findOne()`.

### **5. Final Verdict**

`Collection` is ready to be treated as RawMongo’s raw collection hub. The code clearly supports CRUD, indexes, Atlas Search helpers, stats/management commands, change streams, a raw command escape hatch, and a clean bridge into `QueryBuilder`. It is also the common raw handle shared across `Db`, `Mongo`, and `Model.native()`, which makes it the right foundational abstraction for the rest of the stack.

The only places I would still label as not fully signed off are `explain()` on cursor-backed paths and transaction/session-heavy usage in this exact snapshot. Everything else is much more deterministic: the code is explicit about what is raw, what is normalized, what is lazy, what is compatibility-only, and what is merely a thin wrapper over lower layers. In practical terms, that makes `Collection` a solid production-facing driver layer for non-ORM work, as long as you use the convenience helpers with their real semantics rather than their names alone.

