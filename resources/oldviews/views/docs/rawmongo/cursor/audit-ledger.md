---
title: Final Audit Ledger,
description: CHAPTER 8 — Final Audit Ledger, Production Checklist & Reviewer Reference
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Final Audit Ledger,
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Introduction**

This chapter closes the `src/rawmongo/driver/cursor.js` documentation set with an audit-oriented summary of what is safe to rely on, what is implementation detail, what deserves explicit tests, and what should be treated as a source-visible mismatch until verified in a wider code review.

Earlier chapters explained the API, lifecycle, configuration flow, recipes, performance, troubleshooting, integration contracts, and operating guidance. This chapter distills all of that into a final reviewer-ready reference.

---

### **2. Executive Summary**

`cursor.js` is a **lazy, batch-oriented cursor engine** for RawMongo driver reads.

It provides:

* `FindCursor` for `find()` results
* `AggregationCursor` for `aggregate()` results
* lazy first execution
* batch-by-batch traversal
* async iteration
* `next()` / `hasNext()`
* `toArray()` / `forEach()`
* per-document transform via `map(fn)`
* lazy BSON deserialization
* explicit best-effort close semantics

It does **not** provide:

* model hydration
* a Node stream interface
* a documented evented cursor contract
* stable subclassing hooks
* strong guardrails against all misuse patterns

The core production takeaway is simple:

> **Use plain cursors for result traversal. Use `ChangeStream` for evented database change delivery. Use `Collection.findOne()` when you want exactly one result and do not want to own cursor lifecycle.**

---

### **3. Final Production-Readiness Verdict**

#### **3.1 Overall assessment**

| Area                            | Verdict                | Notes                                                                        |
| ------------------------------- | ---------------------- | ---------------------------------------------------------------------------- |
| Core cursor traversal           | ✅ Ready                | lazy execution, batching, async iteration, explicit close                    |
| Find query consumption          | ✅ Ready                | `FindCursor` behavior is direct and source-clear                             |
| Aggregation result consumption  | ✅ Ready                | `AggregationCursor` works for collection and DB/cluster wrapper flows        |
| Session-aware iteration         | ✅ Ready with caveats   | main iteration path forwards execution options correctly                     |
| Evented change delivery         | ✅ Use `ChangeStream`   | wrapper layer is the intended event abstraction                              |
| API sharp-edge tolerance        | ⚠️ Requires discipline | several quirks are source-visible and should be known by users               |
| Internal contract stability     | ⚠️ Limited             | adjacent modules rely on internal spread-order and namespace tricks          |
| Cursor-level `explain()` parity | ⚠️ Needs verification  | collection/query layers expect it, but it is not visible in `cursor.js` here |

---

### **4. Behavioral Guarantee Ledger**

#### **4.1 Confirmed guarantees**

These are safe, source-backed behaviors to design around.

| Behavior                                             | Status      | Why it is safe to rely on                                          |
| ---------------------------------------------------- | ----------- | ------------------------------------------------------------------ |
| Cursor creation is lazy                              | ✅ Confirmed | commands run on first consumption, not at construction             |
| Async iteration is supported                         | ✅ Confirmed | implemented directly via `[Symbol.asyncIterator]()`                |
| `next()` returns `null` on exhaustion                | ✅ Confirmed | explicit exhausted sentinel                                        |
| `hasNext()` may perform I/O                          | ✅ Confirmed | it can trigger `_getMore()`                                        |
| `toArray()` materializes all remaining results       | ✅ Confirmed | it iterates and accumulates                                        |
| `forEach(fn)` is sequential and awaited              | ✅ Confirmed | callback runs one document at a time                               |
| `map(fn)` stores one transform                       | ✅ Confirmed | applied inside `next()` after decode                               |
| Cursor execution forces lazy BSON materialization    | ✅ Confirmed | `_initialize()` and `_getMore()` inject `lazyDocuments: true`      |
| `close()` is best-effort                             | ✅ Confirmed | sends `killCursors` when possible, ignores cleanup errors          |
| `FindCursor.size()` is `count(true)`                 | ✅ Confirmed | no hidden alternate path                                           |
| `Collection.findOne()` owns temporary cursor cleanup | ✅ Confirmed | it creates, reads, closes                                          |
| `ChangeStream` supports async iteration and events   | ✅ Confirmed | wrapper adds `change`, `error`, `close`, and resume-token tracking |

#### **4.2 Source-visible caveats**

These are also confirmed, but they are important enough to call out separately.

| Caveat                                                              | Status      | Meaning                                                                |
| ------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------- |
| `isClosed` field shadows `isClosed()` method                        | ✅ Confirmed | read `cursor.isClosed` as state; do not rely on calling it as a method |
| `count()` does not use the same execution-options path as iteration | ✅ Confirmed | treat it as a separate command helper                                  |
| `rewind()` only resets local state                                  | ✅ Confirmed | it does not send `killCursors`                                         |
| `map(fn)` is a single slot                                          | ✅ Confirmed | later `map()` calls overwrite earlier ones                             |
| `clone()` does not copy `_transform`                                | ✅ Confirmed | mapped clones must reapply `map(fn)`                                   |
| `itcount()` depends on truthy `next()` returns                      | ✅ Confirmed | falsy transformed values can stop counting early                       |
| `AggregationCursor` strips `noCursorTimeout`                        | ✅ Confirmed | do not rely on that option through this builder                        |
| Raw option keys can override builder output                         | ✅ Confirmed | spread order is part of current behavior                               |
| `close()` before first use is not strongly terminal                 | ✅ Confirmed | later `next()` / `hasNext()` can still initialize in this snapshot     |

#### **4.3 Items that need verification outside this file**

| Item                                                                   | Status                | Why it remains open                                                                                             |
| ---------------------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------- |
| Cursor-level `explain()` support                                       | ⚠️ Needs verification | collection and query-builder layers call `cursor.explain(...)`, but `cursor.js` does not visibly define it here |
| Any undocumented external code relying on `AbstractCursor` subclassing | ⚠️ Needs verification | `_initialize()` dispatch is hard-coded with `instanceof`, so generic subclassing is not obviously supported     |

> **Warning**
> The `explain()` point is the one notable compatibility question left standing in this source snapshot.

---

### **5. Public API vs Important Internals vs Non-Stable Details**

#### **5.1 Public API you can document and use directly**

| Category              | Surface                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public classes        | `FindCursor`, `AggregationCursor`                                                                                                                             |
| Shared traversal      | `[Symbol.asyncIterator]()`, `toArray()`, `forEach()`, `map(fn)`, `next()`, `hasNext()`                                                                        |
| Lifecycle             | `close()`, `rewind()`                                                                                                                                         |
| Shared modifiers      | `batchSize()`, `maxTimeMS()`, `comment()`, `collation()`, `hint()`, `readConcern()`, `readPref()`                                                             |
| Shared status helpers | `isExhausted()`, `objsLeftInBatch()`, `itcount()`                                                                                                             |
| Find-only API         | `clone()`, `limit()`, `sort()`, `skip()`, `project()`, `allowDiskUse()`, `min()`, `max()`, `returnKey()`, `showRecordId()`, `tailable()`, `count()`, `size()` |
| Aggregate-only API    | `clone()`, `allowDiskUse()`                                                                                                                                   |

#### **5.2 Important internal machinery**

These are important for understanding behavior, but should not be presented as stable public extension points.

| Internal piece                                       | Why it matters                              |
| ---------------------------------------------------- | ------------------------------------------- |
| `initCommand`                                        | internal escape hatch for prebuilt commands |
| `_initialize()`                                      | first execution boundary                    |
| `_getMore()`                                         | batch refresh path                          |
| `_coalesceIovec()`                                   | lazy BSON/iovec materialization support     |
| `_bsonSlab`, `_bsonSlabOffset`                       | scratch allocation optimization             |
| `namespace` parsing                                  | command target derivation                   |
| `instanceof FindCursor / AggregationCursor` dispatch | builder selection strategy                  |

#### **5.3 Not part of the stable API**

| Detail                                           | Why not to depend on it                 |
| ------------------------------------------------ | --------------------------------------- |
| `batch` and `_batchIndex`                        | local cursor state only                 |
| `__iovec === 1` shape                            | protocol/cursor implementation boundary |
| DB-level `aggregate: 1` override trick           | internal integration mechanism          |
| cluster-level `'admin.1'` cursor namespace trick | change-stream implementation detail     |
| field/method name collision on `isClosed`        | source-visible bug, not contract        |
| pre-execution `close()` reuse behavior           | accidental behavior, not stable API     |

---

### **6. Production Checklist**

#### **6.1 Application developer checklist**

Before using `cursor.js` directly in production code, confirm all of the following:

| Check                                                                              | Why it matters                                                            |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Use `for await...of` or `next()` for large/unknown result sets                     | avoids unbounded memory from `toArray()`                                  |
| Wrap early-exit traversal in `try/finally`                                         | plain cursors do not auto-close on break/throw                            |
| Use `project()` when you only need some fields                                     | reduces payload and decode work                                           |
| Use a positive integer `batchSize` when tuning throughput                          | `getMore()` and aggregate cursor defaults fall back to `1000` otherwise   |
| Prefer `clone()` or a fresh cursor over `rewind()` once execution may have started | `rewind()` does not clean up a live server cursor                         |
| Reapply `map(fn)` after cloning                                                    | transforms are not cloned                                                 |
| Treat `count()` / `size()` as separate commands                                    | they are not derived from buffered results                                |
| Do not pass raw overlapping option keys unless override is intentional             | command-builder spread order allows override collisions                   |
| Treat closed cursors as terminal by convention                                     | current implementation does not fully enforce that before first execution |

#### **6.2 Wrapper-author checklist**

Use this when building helpers on top of `Collection.find()` or `Collection.aggregate()`.

| Decision                   | Recommended pattern                                                                     |
| -------------------------- | --------------------------------------------------------------------------------------- |
| Helper returns final value | own the cursor internally and always close it                                           |
| Helper returns a cursor    | clearly document that the caller owns lifecycle                                         |
| Need one document          | mirror `Collection.findOne()` style                                                     |
| Need event delivery        | wrap `ChangeStream`, not plain cursors                                                  |
| Need reruns                | use fresh cursors or `clone()`                                                          |
| Need transaction support   | forward `session` through standard iteration path, and treat helper commands separately |

---

### **7. Code Review Checklist**

#### **7.1 What reviewers should actively look for**

| Review question                                                                   | Pass condition                                               |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Does the code accidentally call `cursor.isClosed()`?                              | It should read the property, not rely on the method call     |
| Does any path break iteration early without cleanup?                              | There should be explicit `finally { await cursor.close(); }` |
| Is `toArray()` used on an unbounded result set?                                   | Prefer streaming/iteration for large scans                   |
| Is `rewind()` used after the cursor may already have opened?                      | Prefer fresh cursor or `clone()`                             |
| Is `map(fn)` combined with `itcount()`?                                           | Check for falsy transformed values                           |
| Are raw command keys being placed into `options`?                                 | Confirm overrides are intentional                            |
| Is code assuming `count()` shares the same session/transaction flow as iteration? | That assumption should be avoided                            |
| Is `noCursorTimeout` being relied on via `AggregationCursor`?                     | That should be removed or verified elsewhere                 |
| Is code using plain cursors for event delivery?                                   | Prefer `ChangeStream` for that role                          |
| Is code assuming cursor-level `explain()` exists?                                 | Mark and verify against wider codebase                       |

#### **7.2 Best review-time question**

> **Does this code rely on cursor behavior that is explicitly implemented, or on behavior that merely happens to fall out of current local state?**

That question catches most of the real risks in this module.

---

### **8. Suggested Test Coverage for RawMongo Maintainers**

#### **8.1 Minimum high-value test set**

| Test                                      | What it should prove                                                                    |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| Lazy execution test                       | no command until first read                                                             |
| Async iterator parity test                | iterator yields same sequence as manual `next()`                                        |
| Lazy BSON decode test                     | raw batch docs are decoded only on read                                                 |
| Iovec coalescing test                     | iovec-backed docs deserialize correctly                                                 |
| `hasNext()` fetch test                    | empty local batch with live cursor triggers `getMore()`                                 |
| Local batch clearing test                 | final read clears local batch state                                                     |
| `close()` cleanup test                    | `killCursors` is attempted and cleanup errors are swallowed                             |
| `rewind()` behavior test                  | local state resets; closed cursor throws                                                |
| `clone()` transform test                  | `_transform` is not copied                                                              |
| `itcount()` truthiness test               | falsy transformed values stop counting                                                  |
| `count()` path test                       | separate from normal iteration options flow                                             |
| `AggregationCursor` option strip test     | `noCursorTimeout` is removed in builder                                                 |
| DB-level aggregate override test          | `Db.aggregate()` works via `aggregate: 1`                                               |
| ChangeStream wrapper test                 | `change`, `error`, `close`, and resume-token update behavior                            |
| `Collection.findOne()` ownership test     | temporary cursor is closed after reading one document                                   |
| `Collection.explain()` compatibility test | verify whether cursor-level `explain()` exists elsewhere or expose the mismatch clearly |

#### **8.2 Why these tests matter**

This module’s biggest risks are not basic happy-path iteration. They are:

* lifecycle edges
* separate helper-command paths
* wrapper compatibility
* internal override assumptions
* evented-vs-non-evented abstraction boundaries

---

### **9. Final Dos and Don’ts**

#### **9.1 Do**

* use `FindCursor` and `AggregationCursor` through `Collection` and `Db`
* use async iteration for large scans
* close cursors explicitly when stopping early
* use `Collection.findOne()` when you need exactly one result
* use `ChangeStream` for event delivery
* keep transforms cheap and predictable
* treat `clone()` as shallow
* treat `count()` and `size()` as separate commands

#### **9.2 Don’t**

* don’t rely on `cursor.isClosed()` being callable
* don’t assume `hasNext()` is local-only
* don’t use `toArray()` on unbounded result sets
* don’t assume `rewind()` cleans up server state
* don’t assume `map()` composes
* don’t rely on `noCursorTimeout` through `AggregationCursor`
* don’t build on `batch`, `_batchIndex`, or `__iovec` as if they were public
* don’t assume cursor-level `explain()` is proven by `cursor.js` itself in this snapshot

---

### **10. Final Closing Summary**

`src/rawmongo/driver/cursor.js` is a strong low-level result-consumption module when used on its own terms.

Those terms are:

* lazy first execution
* explicit batching
* explicit ownership of early-exit cleanup
* lazy BSON materialization
* plain document return values
* fluent but mutable option state
* a clear divide between plain cursors and `ChangeStream`

Its real strengths are simplicity, directness, and close alignment with driver-style MongoDB cursor behavior.

Its real risks are also clear:

* some helper paths are not execution-equivalent to the main iteration path
* a few source-visible quirks should be treated as bugs or compatibility questions, not stable contracts
* adjacent modules rely on some internal override behavior that should stay documented for maintainers

With those boundaries understood, `cursor.js` is fully documentable, production-usable, and maintainable without inventing behavior beyond what the source actually proves.
