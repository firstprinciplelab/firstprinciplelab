---
title: Refactor Blueprint
description: CHAPTER 18 — Compatibility-Preserving Refactor Blueprint
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Refactor Blueprint
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This chapter is a **refactor blueprint** for `src/rawmongo/driver/cursor.js`.

It does **not** describe behavior already implemented unless explicitly marked as current behavior. Instead, it outlines safe patch directions for maintainers who want to harden the cursor module while preserving the contracts already used by `Collection`, `Db`, `MongoClient`, and `ChangeStream`.

The source snapshot shows that `AbstractCursor` currently owns lazy execution, async iteration, `next()`, `hasNext()`, lazy BSON materialization, `getMore`, `close()`, `rewind()`, shared option writers, and local status helpers. `FindCursor` and `AggregationCursor` add command-building behavior on top.   

---

### **2. Refactor Goals**

A safe refactor should improve correctness without changing RawMongo’s proven module boundaries.

#### **2.1 Preserve these behaviors**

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

#### **2.2 Improve these areas**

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

### **3. Refactor Priority Map**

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

### **4. Patch 1 — Replace `isClosed` Field/Method Collision**

#### **4.1 Current behavior**

The constructor assigns `this.isClosed = false`, while the class also defines `isClosed() { return this.isClosed; }`. That means the instance field shadows the prototype method on normal instances.  

#### **4.2 Proposed internal state shape**

```js picker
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

#### **4.3 Compatibility notes**

| Existing usage                | Compatibility guidance                        |
| ----------------------------- | --------------------------------------------- |
| `cursor.isClosed` as property | can be supported temporarily through a getter |
| `cursor.isClosed()` as method | should become callable if method form is kept |
| internal checks               | should switch to `this._closed`               |

#### **4.4 Migration-safe variant**

If maintainers need to preserve property access:

```js picker
get isClosed() {
  return this._closed;
}

set isClosed(value) {
  this._closed = !!value;
}
```

This avoids breaking existing code that reads `cursor.isClosed`, while allowing a future cleanup to move to `cursor.closed` or `cursor.isClosed()` consistently.

---

### **5. Patch 2 — Make `close()` Terminal Before First Execution**

#### **5.1 Current behavior**

`next()` and `hasNext()` currently call `_initialize()` before checking whether the cursor is already closed. `close()` sets the closed flag and may send `killCursors`, but it does not prevent a never-executed cursor from initializing later if the caller reuses it incorrectly.  

#### **5.2 Proposed `next()` guard**

```js picker
async next() {
  if (this._closed) return null;

  if (!this.executed) {
    await this._initialize();
  }

  while (this._batchIndex