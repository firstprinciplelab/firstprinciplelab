---
title: Defect Audit
description: CHAPTER 11 — Defect Audit, Risk Ranking & Remediation Guidance
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Defect Audit
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Introduction**

This chapter turns the `cursor.js` documentation into an engineering audit.

The goal is not to restate the API. The goal is to identify the **highest-risk source-visible defects, compatibility gaps, and hardening priorities** in the current `src/rawmongo/driver/cursor.js` snapshot, while keeping the analysis strictly grounded in the shipped code and its immediate integration points. The cursor engine is small, but it sits on several important boundaries: lazy execution, `getMore`, session forwarding, `ChangeStream`, database-level aggregation reuse, and collection/query-builder explain helpers.

---

### **2. Audit Method**

This chapter separates findings into three categories:

| Category                 | Meaning                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| **✅ Confirmed defect**   | The current source shows a behavior that is internally inconsistent, unsafe, or very likely wrong at runtime |
| **⚠️ Compatibility gap** | Adjacent modules expect a behavior that `cursor.js` does not visibly provide in this snapshot                |
| **🧪 Design sharp edge** | The behavior may be intentional, but it is risky enough that it should be documented, tested, or normalized  |

The ranking below uses practical patch urgency:

| Rank   | Meaning                                                                                    |
| ------ | ------------------------------------------------------------------------------------------ |
| **P0** | correctness bug or contract break with immediate runtime impact                            |
| **P1** | strong candidate for near-term patch; can affect transactions, wrappers, or explainability |
| **P2** | hardening issue; not always fatal but can create leaks or brittle behavior                 |
| **P3** | design/documentation sharp edge; usually survivable but should be made explicit            |

---

### **3. Risk Summary Table**

| Finding                                                                         | Rank | Status               | Why it matters                                                  |
| ------------------------------------------------------------------------------- | ---- | -------------------- | --------------------------------------------------------------- |
| `isClosed` boolean shadows `isClosed()` method                                  | P0   | ✅ Confirmed defect   | runtime API collision                                           |
| `close()` is not terminal before first execution                                | P0   | ✅ Confirmed defect   | a “closed” cursor can still initialize and send a command       |
| Cursor-level `explain()` is expected by wrappers but not visible in `cursor.js` | P1   | ⚠️ Compatibility gap | `Collection.explain()` / `QueryBuilder.explain()` may be broken |
| `count()` / `size()` bypass the normal execution-options path                   | P1   | ✅ Confirmed defect   | session/transaction handling can diverge from iteration         |
| `rewind()` can discard a live server cursor without `killCursors`               | P2   | ✅ Confirmed defect   | resource-leak risk                                              |
| `_getMore()` assumes returned `cursor.id` is always present                     | P2   | ✅ Confirmed defect   | malformed replies can crash at `toString()`                     |
| `itcount()` counts truthy values, not guaranteed documents                      | P3   | ✅ Confirmed defect   | transformed falsy values can undercount                         |
| `clone()` does not copy the active transform                                    | P3   | 🧪 Design sharp edge | clones do not fully preserve behavior                           |
| Raw `options` override builder-generated fields                                 | P3   | 🧪 Design sharp edge | fluent modifiers can be silently overridden                     |
| `AggregationCursor` strips `noCursorTimeout`                                    | P3   | 🧪 Design sharp edge | accepted option has no effect on initial aggregate command      |

The rest of the chapter explains each item in source order.

---

### **4. P0 Findings**

#### **4.1 `isClosed` state collides with `isClosed()`**

The constructor stores `this.isClosed = false`, but the class also defines `isClosed() { return this.isClosed; }`. In normal JavaScript instance lookup, the instance field shadows the prototype method, so `cursor.isClosed()` is not a reliable callable method on real instances.

##### **Why this is a real defect**

This is not merely naming style. It changes the runtime shape of the public object. Callers expecting:

```js picker
cursor.isClosed()
```

can instead hit a non-function because `cursor.isClosed` is already a boolean.

##### **Recommended patch**

Pick one stable shape and keep it everywhere:

```js picker
this._isClosed = false;
isClosed() { return this._isClosed; }
```

or expose a getter property and remove the method entirely. The key point is to stop using the same identifier for both storage and callable API.

> **Warning**
> This is the most obvious cursor-surface bug in the file because it affects even simple status inspection.

---

#### **4.2 `close()` is not terminal before first use**

`next()` begins with `if (!this.executed) await this._initialize();`, and `hasNext()` does the same. Only after initialization does `next()` check `this.isClosed` inside the batch loop. `close()` sets `this.isClosed = true`, but it does not set `executed`, and it does not prevent later `_initialize()` on a never-used cursor.

##### **Why this is a real defect**

This sequence is source-valid in the current implementation:

```js picker
const cursor = collection.find({});
await cursor.close();
await cursor.next(); // still able to initialize first
```

That means “closed” is not a true terminal state on the pre-execution path.

##### **Recommended patch**

Guard earlier, before initialization:

```js picker
if (this.isClosed) return null;
if (!this.executed) await this._initialize();
```

The same principle should be applied to `hasNext()` as well.

##### **Why this patch is low-risk**

It does not alter the lazy-execution design. It only makes the local closed state authoritative.

---

### **5. P1 Findings**

#### **5.1 Cursor-level `explain()` is a compatibility seam**

`Collection.explain(verbosity)` builds a cursor and then calls `cursor.explain(verbosity)` for both `find()` and `aggregate()`. `QueryBuilder.explain()` does the same. In the reviewed `cursor.js` implementation, the visible inherited and public methods include async iteration, `toArray()`, `forEach()`, `map()`, `next()`, `hasNext()`, `close()`, `rewind()`, shared option writers, `count()`, `size()`, and the builder methods, but no visible `explain()` implementation appears in the file.

##### **Why this matters**

This is the clearest cross-module contract mismatch in the driver layer:

* collection layer expects `cursor.explain(...)`
* query-builder layer expects `cursor.explain(...)`
* `cursor.js` does not visibly define it in this snapshot

##### **Recommended patch direction**

Choose one of these and make it explicit:

1. **Implement `explain(verbosity)` on cursors**
2. **Stop wrappers from calling cursor-level `explain()` and issue standalone explain commands instead**

The collection layer already shows how the standalone count-explain path works:

```js picker
return self.execute({ explain: cmd, verbosity });
```

so there is already a proven non-cursor pattern inside adjacent code.

> **⚠️ Needs verification**
> This is documented here as a compatibility gap because the wider codebase may define or monkey-patch `explain()` elsewhere, but it is not visible in the reviewed `cursor.js` file itself.

---

#### **5.2 `count()` / `size()` do not follow the normal session/transaction path**

The main iteration path in `_initialize()` and `_getMore()` calls:

```js picker
this.client.executeCommand(dbName, cmd, execOptions)
```

where `execOptions` come from `this.options` plus `lazyDocuments: true`. `MongoClient.executeCommand()` is the layer that injects `$db`, `lsid`, `txnNumber`, `autocommit`, and `startTransaction` when `options.session` is present, and `ClientSession.startTransaction()` is what flips `inTransaction` and `isStartingTransaction` for that later injection path.

`FindCursor.count()` does something different. It spreads `...this.options` directly into the command document and then calls `this.client.executeCommand(dbName, cmd)` **without** a third execution-options object.

##### **Why this is a real defect**

That creates two separate execution contracts on the same cursor object:

* **iteration path** → session handled through execute options
* **count path** → options are embedded directly into the command body

So `count()` / `size()` are not equivalent to normal cursor execution in session-sensitive code.

##### **Recommended patch**

Refactor `count()` to mirror the main path:

* strip `session` out of the command body
* pass execution options separately
* reuse a shared helper for cursor execute options

That keeps `count()` aligned with the rest of the cursor runtime instead of piggybacking on `...this.options`.

---

### **6. P2 Findings**

#### **6.1 `rewind()` can drop a live server cursor without cleanup**

`close()` sends `killCursors` when `this.id` exists and is not `'0'`. `rewind()`, by contrast, only checks `this.isClosed`, then resets `executed`, `id`, `batch`, and `_batchIndex` locally. It does not send `killCursors`.

##### **Why this is a real defect**

If the cursor already opened a live server cursor ID, `rewind()` forgets that ID and the local batch state without first closing the server cursor. That is a resource-lifecycle mismatch.

##### **Recommended patch**

Either:

* explicitly document `rewind()` as **pre-execution-only**, or
* make rewind semantics safe by closing first when a live server cursor exists

The current version behaves more like a local debug reset than a complete cursor reset.

---

#### **6.2 `_getMore()` assumes `cursorData.id` is always present**

After `getMore`, the code assigns `this.id = cursorData.id` and later checks only `if (this.id.toString() === '0')`. `_initialize()` is more defensive and checks `if (!this.id || this.id.toString() === '0')`. The asymmetry is visible directly in the source.

##### **Why this is a real defect**

A malformed or unexpected reply shape on the `getMore` path can throw a local `TypeError` at `this.id.toString()` rather than yielding a cleaner driver error.

##### **Recommended patch**

Use the same guard style in both paths:

```js picker
if (!this.id || this.id.toString() === '0') {
  this.isClosed = true;
}
```

That makes `_initialize()` and `_getMore()` consistent.

---

### **7. P3 Findings**

#### **7.1 `itcount()` counts truthy return values, not documents**

`itcount()` is implemented as:

```js picker
let count = 0;
while (await this.next()) {
  count++;
}
```

But `next()` returns the transformed value when `map(fn)` is active, not necessarily the raw document.

##### **Practical effect**

A transform such as:

```js picker
.map(() => 0)
```

or

```js picker
.map(doc => !!doc.flag)
```

can stop `itcount()` early or undercount.

##### **Recommended patch**

Count exhaustion explicitly instead of truthiness, for example by looping until `next()` returns `null`.

---

#### **7.2 `clone()` does not copy `_transform`**

`FindCursor.clone()` copies `options` and `modifiers`, and `AggregationCursor.clone()` copies `options` and the pipeline array. Neither clone copies `_transform`.

##### **Why this matters**

The clone is not behaviorally identical if the original cursor used `map(fn)`.

##### **Recommended action**

This does not have to be patched, but it should be either:

* documented explicitly as non-copying behavior, or
* normalized by copying `_transform`

At minimum, tests should lock the chosen behavior.

---

#### **7.3 Raw `options` override builder-generated fields**

`_buildFindCommand()` returns `{ find, filter, ...this.modifiers, ...commandOptions }`, and `_buildAggCommand()` returns `{ aggregate, pipeline, cursor: { batchSize: ... }, ...cmdOptions }`. In both cases, raw options are spread late enough to override earlier generated fields. `Db.aggregate()` and `ChangeStream` rely on that for `aggregate: 1` reuse, so the behavior is real, not hypothetical.

##### **Why this is a sharp edge**

This is powerful, but it also means chain methods and generated builder defaults can be silently replaced by constructor options.

##### **Recommended action**

Keep the override-friendly design only if it is intentional. If preserved, document it as a low-level escape hatch rather than ordinary ergonomic behavior.

---

#### **7.4 `AggregationCursor` silently strips `noCursorTimeout`**

`_buildAggCommand()` destructures:

```js picker
const { session, noCursorTimeout, ...cmdOptions } = this.options;
```

and never puts `noCursorTimeout` back into the aggregate command.

##### **Why this is a sharp edge**

The option is accepted by shape but has no effect on the built aggregate command in this file.

##### **Recommended action**

Either document that it is intentionally unsupported here, or stop accepting it at this layer.

---

### **8. What Should Not Be “Fixed” Accidentally**

Any patch set for `cursor.js` should preserve these integration contracts.

#### **8.1 Preserve lazy BSON cursor behavior**

`_initialize()` and `_getMore()` both force `lazyDocuments: true`, and `next()` handles `Buffer` and iovec-backed batch entries lazily at read time. That is a core design choice, not an accident.

#### **8.2 Preserve DB-level and cluster-level aggregation reuse**

`Db.aggregate()` uses namespace `${databaseName}.1` plus `aggregate: 1`, and `ChangeStream` does the same for DB- and cluster-scoped watches. Those flows depend on the current aggregate builder being override-friendly enough to accept `aggregate: 1`.

#### **8.3 Preserve wrapper-owned cleanup where it already exists**

`Collection.findOne()` owns its temporary cursor and closes it itself, and both `Collection.chunk()` and `QueryBuilder.chunk()` explicitly close the cursor on early `false` returns from the callback. Those are good existing ownership patterns that should not regress.

---

### **9. Patch Order Recommendation**

#### **9.1 Suggested patch sequence**

| Order | Patch                                                                                              | Why first                                        |
| ----- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 1     | Fix `isClosed` field/method collision                                                              | public-surface bug with immediate runtime effect |
| 2     | Make `close()` terminal before first execution                                                     | prevents “closed but still executable” behavior  |
| 3     | Align `count()` / `size()` with execute-options session path                                       | prevents session/transaction divergence          |
| 4     | Resolve cursor-level `explain()` contract                                                          | removes cross-module compatibility uncertainty   |
| 5     | Make `rewind()` safe or clearly limited                                                            | prevents silent server-cursor leaks              |
| 6     | Harden `_getMore()` null guarding                                                                  | improves protocol-path robustness                |
| 7     | Decide/document clone-transform behavior, `itcount()`, `noCursorTimeout`, and raw option overrides | these are important, but less urgent             |

#### **9.2 Why this order is sane**

The first four items affect either:

* public API correctness
* visible wrapper compatibility
* or transaction/session correctness

Those are higher-value than the later sharp-edge cleanups.

---

### **10. Regression Test Matrix**

A patch to `cursor.js` should come with targeted regression tests.

| Test                                 | Expected result                                                 |
| ------------------------------------ | --------------------------------------------------------------- |
| `cursor.isClosed` runtime shape      | no field/method collision                                       |
| `close()` before first `next()`      | later reads do not initialize or send commands                  |
| `Collection.explain().find()`        | works or fails only if intentionally unsupported and documented |
| `QueryBuilder.explain()`             | same as above                                                   |
| `count()` with session / transaction | uses the same session injection model as iteration              |
| `rewind()` after live cursor         | no leaked server cursor, or explicit rejection                  |
| `_getMore()` malformed reply         | graceful failure, not `toString()` crash                        |
| `itcount()` after `map(() => 0)`     | deterministic count behavior                                    |
| `clone()` after `map(fn)`            | documented or tested transform-copy behavior                    |
| `Db.aggregate()` and `ChangeStream`  | still work with `aggregate: 1` override patterns                |

---

### **11. Summary**

The code in `cursor.js` is small, but the audit surface is real.

The highest-priority source-visible issues are:

* the `isClosed` field/method collision
* non-terminal pre-execution close semantics
* the `count()` / `size()` session-path divergence
* and the unresolved cursor-level `explain()` compatibility seam between `cursor.js`, `Collection`, and `QueryBuilder`.

Below that, the module needs hardening around `rewind()`, `_getMore()` null-guard symmetry, and several behavior edges that should be either documented or normalized, such as transform loss on clone, truthiness-sensitive `itcount()`, and silent aggregate option stripping.

The key maintenance rule is straightforward:

> **Patch the correctness bugs first, but do not break the proven integration contracts around lazy BSON decoding, `Db.aggregate()`, `ChangeStream`, and wrapper-owned cleanup.**