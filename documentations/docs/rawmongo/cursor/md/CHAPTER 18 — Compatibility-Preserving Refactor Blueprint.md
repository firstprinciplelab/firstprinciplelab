# **RawMongo — src/rawmongo/driver/cursor.js Documentation**

## **CHAPTER 18 — Compatibility-Preserving Refactor Blueprint**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is a **refactor blueprint** for `src/rawmongo/driver/cursor.js`.

It does **not** describe behavior already implemented unless explicitly marked as current behavior. Instead, it outlines safe patch directions for maintainers who want to harden the cursor module while preserving the contracts already used by `Collection`, `Db`, `MongoClient`, and `ChangeStream`.

The source snapshot shows that `AbstractCursor` currently owns lazy execution, async iteration, `next()`, `hasNext()`, lazy BSON materialization, `getMore`, `close()`, `rewind()`, shared option writers, and local status helpers. `FindCursor` and `AggregationCursor` add command-building behavior on top.   

---

# **2. Refactor Goals**

A safe refactor should improve correctness without changing RawMongo’s proven module boundaries.

## **2.1 Preserve these behaviors**

| Behavior                                         | Preserve? | Why                                                                   |
| ------------------------------------------------ | --------- | --------------------------------------------------------------------- |
| Lazy first execution                             | ✅ Yes     | `next()` / `hasNext()` currently initialize only on first consumption |
| Async iteration                                  | ✅ Yes     | `[Symbol.asyncIterator]()` is a core consumption path                 |
| Lazy BSON decode                                 | ✅ Yes     | `next()` decodes `Buffer` and iovec-backed documents only when read   |
| `getMore` batching                               | ✅ Yes     | `_getMore()` fetches the next server batch                            |
| `Collection.find()` / `aggregate()` construction | ✅ Yes     | these are the primary raw cursor entry points                         |
| `Db.aggregate()` override compatibility          | ✅ Yes     | DB-level aggregation relies on `aggregate: 1` override behavior       |
| `ChangeStream` wrapping                          | ✅ Yes     | change streams wrap an underlying `AggregationCursor`                 |

`Collection.find()` returns `FindCursor`, `Collection.aggregate()` returns `AggregationCursor`, `Collection.findOne()` uses a temporary cursor and closes it, and `Collection.watch()` returns `ChangeStream`.  `Db.aggregate()` uses `AggregationCursor` with a `.1` namespace and `aggregate: 1`, while `ChangeStream` also constructs aggregation cursors for DB-level and cluster-level watch paths.  

## **2.2 Improve these areas**

| Area                     | Current issue                                                     | Refactor target                        |
| ------------------------ | ----------------------------------------------------------------- | -------------------------------------- |
| Closed-state API         | `isClosed` field shadows `isClosed()` method                      | unambiguous state shape                |
| Pre-execution close      | closed cursor can still initialize later                          | close becomes terminal                 |
| `count()` session path   | `count()` embeds options into command and skips execution options | align with cursor execution path       |
| `rewind()`               | local reset without server cleanup                                | safe or explicitly limited behavior    |
| `_getMore()` robustness  | assumes returned `cursor.id` exists before `.toString()`          | consistent null guard                  |
| `itcount()`              | counts truthy values, not exhausted sentinel                      | count until `next()` returns `null`    |
| `clone()`                | does not copy `_transform`                                        | document or intentionally copy         |
| cursor-level `explain()` | adjacent wrappers expect it, cursor file does not show it         | implement or remove wrapper dependency |

---

# **3. Refactor Priority Map**

| Priority | Patch                                              | Reason                                               |
| -------- | -------------------------------------------------- | ---------------------------------------------------- |
| P0       | Rename closed-state storage                        | fixes runtime method/property collision              |
| P0       | Guard `next()` / `hasNext()` before initialization | makes `close()` terminal                             |
| P1       | Align `count()` with execute-options flow          | improves session/transaction consistency             |
| P1       | Resolve cursor-level `explain()` seam              | fixes wrapper compatibility uncertainty              |
| P2       | Harden `_getMore()` response handling              | prevents local `toString()` crash on malformed reply |
| P2       | Define safe `rewind()` semantics                   | reduces server-cursor leak risk                      |
| P3       | Normalize `itcount()` and `clone()` behavior       | removes surprising edge cases                        |
| P3       | Decide explicit policy for raw option override     | preserves power while documenting risk               |

---

# **4. Patch 1 — Replace `isClosed` Field/Method Collision**

## **4.1 Current behavior**

The constructor assigns `this.isClosed = false`, while the class also defines `isClosed() { return this.isClosed; }`. That means the instance field shadows the prototype method on normal instances.  

## **4.2 Proposed internal state shape**

```js
class AbstractCursor extends EventEmitter {
  constructor(client, namespace, command, options = {}) {
    super();

    this.client = client;
    this.namespace = namespace;
    this.initCommand = command;
    this.options = options;

    this.id = null;
    this.batch = [];
    this._batchIndex = 0;

    this._closed = false;
    this.executed = false;
    this._transform = null;

    this._bsonSlab = null;
    this._bsonSlabOffset = 0;
  }

  isClosed() {
    return this._closed;
  }

  get closed() {
    return this._closed;
  }
}
```

## **4.3 Compatibility notes**

| Existing usage                | Compatibility guidance                        |
| ----------------------------- | --------------------------------------------- |
| `cursor.isClosed` as property | can be supported temporarily through a getter |
| `cursor.isClosed()` as method | should become callable if method form is kept |
| internal checks               | should switch to `this._closed`               |

## **4.4 Migration-safe variant**

If maintainers need to preserve property access:

```js
get isClosed() {
  return this._closed;
}

set isClosed(value) {
  this._closed = !!value;
}
```

This avoids breaking existing code that reads `cursor.isClosed`, while allowing a future cleanup to move to `cursor.closed` or `cursor.isClosed()` consistently.

---

# **5. Patch 2 — Make `close()` Terminal Before First Execution**

## **5.1 Current behavior**

`next()` and `hasNext()` currently call `_initialize()` before checking whether the cursor is already closed. `close()` sets the closed flag and may send `killCursors`, but it does not prevent a never-executed cursor from initializing later if the caller reuses it incorrectly.  

## **5.2 Proposed `next()` guard**

```js
async next() {
  if (this._closed) return null;

  if (!this.executed) {
    await this._initialize();
  }

  while (this._batchIndex >= this.batch.length) {
    if (this._closed) return null;

    await this._getMore();

    if (this._batchIndex >= this.batch.length) {
      if (!this.id || this.id.toString() === '0') {
        this._closed = true;
        return null;
      }
    }
  }

  let doc = this.batch[this._batchIndex++];

  if (this._batchIndex >= this.batch.length) {
    this.batch = [];
    this._batchIndex = 0;
  }

  if (Buffer.isBuffer(doc)) {
    doc = BSON.deserialize(doc);
  } else if (doc && doc.__iovec === 1) {
    doc = BSON.deserialize(this._coalesceIovec(doc));
  }

  return this._transform ? this._transform(doc) : doc;
}
```

## **5.3 Proposed `hasNext()` guard**

```js
async hasNext() {
  if (this._closed) return false;

  if (!this.executed) {
    await this._initialize();
  }

  if (this._batchIndex < this.batch.length) return true;

  if (!this._closed && this.id && this.id.toString() !== '0') {
    await this._getMore();
    return this._batchIndex < this.batch.length;
  }

  return false;
}
```

## **5.4 Acceptance criteria**

| Test                                                             | Expected result                                     |
| ---------------------------------------------------------------- | --------------------------------------------------- |
| `await cursor.close(); await cursor.next();` before first use    | returns `null` and sends no initial find/aggregate  |
| `await cursor.close(); await cursor.hasNext();` before first use | returns `false` and sends no initial find/aggregate |
| normal unclosed cursor iteration                                 | unchanged                                           |

---

# **6. Patch 3 — Align `count()` / `size()` With Execution Options**

## **6.1 Current behavior**

`FindCursor.count()` builds a standalone `count` command with `...this.options`, optionally applies `limit` and `skip`, and calls `this.client.executeCommand(dbName, cmd)` without a third execution-options argument. `size()` delegates to `count(true)`. 

This differs from `_initialize()` and `_getMore()`, which build execution options from `this.options` and force `lazyDocuments: true` before calling `executeCommand(...)`. 

## **6.2 Proposed helper**

```js
_getExecutionOptions(extra = {}) {
  return this.options && typeof this.options === 'object'
    ? { ...this.options, ...extra }
    : { ...extra };
}
```

## **6.3 Proposed `count()`**

```js
async count(applySkipLimit = false) {
  const dotIndex = this.namespace.indexOf('.');
  const dbName = this.namespace.slice(0, dotIndex);
  const collName = this.namespace.slice(dotIndex + 1);

  const { session, ...commandOptions } = this.options || {};

  const cmd = {
    count: collName,
    query: this.filter,
    ...commandOptions,
  };

  if (applySkipLimit) {
    if (this.modifiers.limit) cmd.limit = this.modifiers.limit;
    if (this.modifiers.skip) cmd.skip = this.modifiers.skip;
  }

  const res = await this.client.executeCommand(
    dbName,
    cmd,
    this._getExecutionOptions()
  );

  return res.n;
}
```

## **6.4 Why this is safer**

`MongoClient.executeCommand()` is the layer that injects session and transaction metadata when `options.session` exists, including logical session ID and transaction fields.  Aligning `count()` with the same execution-options pattern keeps it closer to normal cursor iteration.

## **6.5 Compatibility note**

This patch changes where `session` appears:

| Before                                                                  | After                                                                  |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `session` can be spread into the command body through `...this.options` | `session` is stripped from command body and passed as execution option |

That is consistent with `_buildFindCommand()` and `_buildAggCommand()`, both of which strip `session` before returning command documents. 

---

# **7. Patch 4 — Resolve Cursor-Level `explain()`**

## **7.1 Current compatibility seam**

`Collection.explain()` and `QueryBuilder.explain()` expect a cursor-level `explain(verbosity)` method, but the reviewed `cursor.js` implementation does not visibly define one. Earlier chapters marked this as `⚠️ Needs verification`.

## **7.2 Option A — Implement `explain()` on `AbstractCursor`**

```js
async explain(verbosity = 'queryPlanner') {
  const dotIndex = this.namespace.indexOf('.');
  const dbName = this.namespace.slice(0, dotIndex);

  let cmd = this.initCommand;
  if (this instanceof FindCursor) cmd = this._buildFindCommand();
  else if (this instanceof AggregationCursor) cmd = this._buildAggCommand();

  const execOptions = this._getExecutionOptions();

  return this.client.executeCommand(dbName, {
    explain: cmd,
    verbosity,
  }, execOptions);
}
```

## **7.3 Option B — Remove cursor-level dependency from wrappers**

Instead of cursor methods, wrappers can build explain commands directly. That would make `Collection.explain()` independent of cursor internals.

## **7.4 Recommendation**

| If maintainers want...        | Prefer                                          |
| ----------------------------- | ----------------------------------------------- |
| driver-like cursor ergonomics | implement `cursor.explain()`                    |
| fewer cursor responsibilities | move explain into `Collection` / `QueryBuilder` |
| smallest compatibility patch  | implement `cursor.explain()`                    |

> **Warning**
> Do not document `explain()` as a confirmed cursor method until it is implemented or proven elsewhere in the runtime.

---

# **8. Patch 5 — Harden `_getMore()` Null Guarding**

## **8.1 Current behavior**

`_initialize()` checks for missing or zero-like cursor IDs before marking closed, but `_getMore()` assigns `this.id = cursorData.id` and later calls `this.id.toString()` without the same missing-ID guard. 

## **8.2 Proposed patch**

```js
const cursorData = response.cursor || {};
this.id = cursorData.id;

const newBatch = cursorData.nextBatch || [];
this.batch = newBatch;
this._batchIndex = 0;

if (!this.id || this.id.toString() === '0') {
  this._closed = true;
}
```

## **8.3 Acceptance criteria**

| Scenario                                  | Expected result                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------- |
| valid `getMore` response with non-zero id | cursor remains open                                                             |
| valid `getMore` response with id `0`      | cursor closes                                                                   |
| malformed response without `cursor.id`    | cursor closes or throws a controlled driver error, not local `toString()` crash |

---

# **9. Patch 6 — Define Safe `rewind()` Semantics**

## **9.1 Current behavior**

`rewind()` throws `Error('Cursor is closed')` when closed, otherwise resets local state and returns `this`. It does not send `killCursors`. 

## **9.2 Option A — Pre-execution-only rewind**

```js
rewind() {
  if (this._closed) throw new Error('Cursor is closed');
  if (this.executed || this.id) {
    throw new Error('Cannot rewind an executed cursor; create a fresh cursor or clone() instead');
  }

  this.executed = false;
  this.id = null;
  this.batch = [];
  this._batchIndex = 0;

  return this;
}
```

## **9.3 Option B — Close-before-rewind helper**

Because `rewind()` is synchronous today, making it close a live server cursor would require either:

* converting `rewind()` to async, which is a breaking API change
* or adding a new `async reset()` / `async rewindSafe()` helper

## **9.4 Recommended documentation posture**

Until semantics are changed, keep recommending:

```js
const again = cursor.clone();
```

or:

```js
const again = collection.find(filter, options);
```

instead of using `rewind()` after execution has started.

---

# **10. Patch 7 — Normalize `itcount()` Exhaustion Logic**

## **10.1 Current behavior**

`itcount()` loops with:

```js
while (await this.next()) {
  count++;
}
```

Because `next()` returns transformed values, falsy transform outputs can stop counting early. 

## **10.2 Proposed patch**

```js
async itcount() {
  let count = 0;

  while (true) {
    const doc = await this.next();
    if (doc === null) break;
    count++;
  }

  return count;
}
```

## **10.3 Behavior change**

| Transform result | Current `itcount()` | Proposed `itcount()` |
| ---------------- | ------------------: | -------------------: |
| `{ _id: 1 }`     |              counts |               counts |
| `0`              |               stops |               counts |
| `false`          |               stops |               counts |
| `''`             |               stops |               counts |
| `null`           |               stops |                stops |

> **Note**
> Because `next()` uses `null` as the exhausted sentinel, a user transform that intentionally returns `null` remains indistinguishable from exhaustion. A fully robust fix would need a lower-level “next raw item with status” internal helper.

---

# **11. Patch 8 — Decide Whether `clone()` Copies `_transform`**

## **11.1 Current behavior**

`FindCursor.clone()` shallow-copies options and modifiers. `AggregationCursor.clone()` shallow-copies the pipeline array and options. Neither clone copies `_transform`.  

## **11.2 Option A — Keep current behavior and document it**

```js
const base = collection.find({ active: true }).map(doc => doc.email);

const clone = base.clone();
// clone has no transform unless map(fn) is called again
```

## **11.3 Option B — Copy transform intentionally**

```js
clone() {
  const clone = new FindCursor(
    this.client,
    this.namespace,
    this.filter,
    { ...this.options }
  );

  clone.modifiers = { ...this.modifiers };
  clone._transform = this._transform;

  return clone;
}
```

For aggregation:

```js
clone() {
  const clone = new AggregationCursor(
    this.client,
    this.namespace,
    [...this.pipeline],
    { ...this.options }
  );

  clone._transform = this._transform;

  return clone;
}
```

## **11.4 Recommendation**

| Goal                               | Choice                                        |
| ---------------------------------- | --------------------------------------------- |
| preserve exact current behavior    | keep transform out of clone                   |
| make clone behavior more intuitive | copy `_transform`                             |
| minimize surprise in future docs   | explicitly state whichever behavior is chosen |

---

# **12. Patch 9 — Centralize Command Target Parsing**

## **12.1 Current behavior**

Multiple methods manually split `namespace` at the first `.` to derive `dbName` and collection-like target names.

## **12.2 Proposed helper**

```js
_parseNamespace() {
  const dotIndex = this.namespace.indexOf('.');

  if (dotIndex === -1) {
    throw new Error(`Invalid namespace: ${this.namespace}`);
  }

  return {
    dbName: this.namespace.slice(0, dotIndex),
    collName: this.namespace.slice(dotIndex + 1),
  };
}
```

## **12.3 Refactor usage**

```js
const { dbName, collName } = this._parseNamespace();
```

## **12.4 Compatibility notes**

This helper must preserve support for special internal namespaces such as:

* `${databaseName}.1`
* `admin.1`

Those are used by `Db.aggregate()` and `ChangeStream` DB/cluster-level flows.  

---

# **13. Patch 10 — Preserve Aggregate Override Semantics Deliberately**

## **13.1 Current behavior**

`AggregationCursor._buildAggCommand()` builds:

```js
{
  aggregate: collName,
  pipeline: this.pipeline,
  cursor: { batchSize: cmdOptions.batchSize || 1000 },
  ...cmdOptions
}
```

Because `cmdOptions` is spread last, `aggregate: 1` can override the namespace-derived aggregate target. 

## **13.2 Why not “fix” this casually**

`Db.aggregate()` and `ChangeStream` rely on this override-friendly behavior for database-level and cluster-level aggregation paths.  

## **13.3 Safer explicit version**

If maintainers want to make the behavior clearer without breaking it:

```js
_buildAggCommand() {
  const { collName } = this._parseNamespace();
  const { session, noCursorTimeout, aggregate, cursor, ...cmdOptions } = this.options;

  return {
    aggregate: aggregate ?? collName,
    pipeline: cmdOptions.pipeline ?? this.pipeline,
    cursor: cursor ?? { batchSize: cmdOptions.batchSize || 1000 },
    ...cmdOptions,
  };
}
```

## **13.4 Tradeoff**

This version makes override fields explicit, but it slightly changes spread behavior. It must be tested against:

* collection aggregation
* `Db.aggregate()`
* `ChangeStream` collection scope
* `ChangeStream` DB scope
* `ChangeStream` client/cluster scope

---

# **14. Proposed Refactor Sequence**

## **14.1 Safe order**

```text
1. Add _closed while preserving isClosed property compatibility
2. Guard next()/hasNext() before initialization
3. Add _parseNamespace() and _getExecutionOptions()
4. Align count() with execution-options path
5. Harden _getMore() missing-id guard
6. Resolve explain() seam
7. Decide rewind() semantics
8. Decide clone-transform behavior
9. Normalize itcount()
10. Re-run wrapper integration tests
```

## **14.2 Why this order works**

The first five steps improve internal correctness without needing major wrapper changes. The later steps affect more visible semantics and should be paired with tests and release notes.

---

# **15. Compatibility Test Matrix**

| Test                                                                | Must remain true after refactor |
| ------------------------------------------------------------------- | ------------------------------- |
| `collection.find()` returns usable `FindCursor`                     | ✅                               |
| `collection.aggregate()` returns usable `AggregationCursor`         | ✅                               |
| `collection.findOne()` reads one document and closes                | ✅                               |
| async iteration still works                                         | ✅                               |
| `next()` still lazily decodes raw BSON buffers                      | ✅                               |
| `_getMore()` still sends `{ getMore, collection, batchSize }`       | ✅                               |
| `Db.aggregate()` still sends `aggregate: 1`                         | ✅                               |
| `ChangeStream` still wraps aggregation cursor by scope              | ✅                               |
| `close()` still attempts `killCursors` for live IDs                 | ✅                               |
| `count()` still returns `res.n`                                     | ✅                               |
| cursor-level `explain()` either works or wrappers no longer call it | ✅                               |

---

# **16. Release Note Guidance**

## **16.1 Patch release candidates**

These are good patch-release changes because they correct defects without intentionally changing ordinary use:

* closed-state collision fix with backward-compatible property getter
* pre-execution `close()` guard
* `_getMore()` missing-ID guard
* shared namespace helper
* shared execution-options helper

## **16.2 Minor release candidates**

These may be observable and should be documented more prominently:

* making `count()` session-aware via execution options
* adding cursor-level `explain()`
* changing `itcount()` from truthy counting to `null`-sentinel counting
* copying `_transform` in `clone()`

## **16.3 Breaking or semi-breaking candidates**

These need extra caution:

* making `rewind()` throw after execution
* changing `rewind()` from sync to async
* removing raw option override behavior
* changing aggregate builder spread order

---

# **17. Summary**

A safe `cursor.js` refactor should fix correctness issues without disturbing RawMongo’s proven cursor integration points.

The highest-value changes are:

* remove the `isClosed` field/method collision
* make `close()` terminal before first execution
* align `count()` with the same execution-options model used by normal iteration
* harden `_getMore()` response handling
* resolve the cursor-level `explain()` mismatch
* preserve `Db.aggregate()` and `ChangeStream` aggregate override behavior

The central maintenance rule is:

> Patch the cursor state machine, but do not break the surrounding construction and wrapper contracts that already depend on it.

Those wrapper contracts are visible in `Collection.find()`, `Collection.aggregate()`, `Collection.findOne()`, `Db.aggregate()`, and `ChangeStream`’s scope-specific aggregation cursor setup.   

---

Reply: “Begin Chapter 19” to continue.
