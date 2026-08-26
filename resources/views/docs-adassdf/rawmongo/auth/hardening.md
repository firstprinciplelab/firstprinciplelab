---
title: Hardening Roadmap
description: CHAPTER 15 — Hardening Roadmap, Safe Refactors, and Acceptance Criteria
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/hardening
category: Hardening Roadmap
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Chapter Scope**

This chapter is a maintainer-facing hardening guide. It does **not** describe new public API. Instead, it identifies the safest improvement opportunities around `auth.js` and its immediate bootstrap path, based strictly on the current code in:

* `src/rawmongo/core/auth.js`
* `src/rawmongo/core/pool.js`
* `src/rawmongo/driver/mongo_client.js`
* `src/rawmongo/driver/db.js`
* `src/rawmongo/index.js`

The goal is to answer three practical questions:

1. **Which current behaviors should be preserved exactly?**
2. **Which weak spots can be improved without changing the intended architecture?**
3. **What tests should pass before calling the auth/bootstrap path stable?**

This chapter matters because the current design is conceptually clean — URI credentials flow into the pool, `hello` runs, SCRAM auth runs, and later commands use pooled connections — but the implementation also shows several sharp edges around pool bookkeeping, failed-connect cleanup, and event forwarding (`auth.js`:22-117; `pool.js`:54-121, 613-698; `mongo_client.js`:36-89, 115-160; `db.js`:223-227; `index.js`:37-42).

---

### **2. Preserve These Behaviors Exactly**

Before hardening anything, it is important to separate **intentional behavior** from **accidental rough edges**.

#### **2.1 Contract-level behaviors to preserve**

| Behavior                                           | Why it should be preserved                                      | Source                                                   |
| -------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------- |
| `hello` runs before SCRAM auth                     | This is the current bootstrap sequence                          | `pool.js`:89-121                                         |
| `ScramSHA256` is created per connection handshake  | Keeps nonce lifetime aligned with one socket                    | `pool.js`:108-119; `auth.js`:13-15                       |
| `execute(...)` returns `Promise<void>`             | Success is “no exception,” not a token or wrapped object        | `auth.js`:22-117                                         |
| Auth database falls back to `admin`                | Current behavior is consistent across client and auth layers    | `mongo_client.js`:51-54; `auth.js`:33-39, 79-84, 101-107 |
| App-facing auth uses connection-string credentials | `Db.authenticate()` is explicitly unsupported                   | `mongo_client.js`:47-68; `db.js`:223-227                 |
| `ScramSHA256` remains outside package-root exports | Keeps internal bootstrap machinery separate from public surface | `index.js`:17-42                                         |
| Sessions/transactions stay outside `auth.js`       | Those are injected later in `executeCommand(...)`               | `mongo_client.js`:128-155                                |

These are the “do not casually change” rules. Most of the hardening work in this chapter assumes these remain true.

#### **2.2 Why these are different from implementation flaws**

Some current behaviors are architectural choices. Others look unintentional.

For example:

* **per-handshake auth instance creation** looks intentional
* **warm-up connections not being inserted into `available` or `inUse`** does **not** look like an intended stable contract, because it conflicts with later shutdown and acquisition logic (`pool.js`:619-625, 670-698)

That distinction is the foundation for safe refactoring.

---

### **3. Highest-Value Hardening Targets**

#### **3.1 Tier 1 — Pool bookkeeping consistency**

This is the most important issue exposed by the current code.

##### **Observed current behavior**

`ConnectionPool.connect()` warms the pool by calling `_createConnection()` `minPoolSize` times and awaiting `Promise.all(...)`, but those created connections are not inserted into `available` or `inUse` during warm-up (`pool.js`:619-625). The only additions to tracked containers happen later in `acquire()` and `release()` (`pool.js`:631-667).

##### **Why this matters**

It creates a mismatch between:

* “connections that were opened successfully”
* “connections the pool actually tracks as idle or active”

That mismatch affects:

* first later `acquire()`
* shutdown coverage in `close()`
* cleanup expectations after partial warm-up failure

##### **Hardening goal**

> Every pool-owned live connection should be represented in pool bookkeeping.

##### **Safe improvement direction**

A safe implementation direction would be to ensure that a connection created during warm-up lands in `available` once `conn.connect()` succeeds.

That preserves the existing architecture:

* pool still owns warm-up
* connection still owns socket bootstrap
* auth still runs inside handshake
* later commands still use `acquire()` / `release()`

But it closes the current tracking gap.

#### **3.2 Tier 2 — Failure cleanup during pool warm-up**

##### **Observed current behavior**

`ConnectionPool.connect()` does:

```js picker
await Promise.all(promises);
```

over multiple `_createConnection()` calls (`pool.js`:619-625).

If one creation fails, the whole promise rejects. The current method does not then iterate already-open sibling connections and destroy them.

##### **Why this matters**

That means one failed bootstrap can leave already-open warm-up connections behind, especially when combined with the bookkeeping gap described above.

##### **Hardening goal**

> A failed warm-up should either fully clean up previously opened pool-owned connections or intentionally preserve them in tracked state.

The current implementation does neither explicitly.

#### **3.3 Tier 3 — Client rollback semantics after failed `connect()`**

##### **Observed current behavior**

Before success is known, `MongoClient.connect()` already assigns:

* `this.s.parsedUrl`
* `this.s.pool`

and attaches pool listeners (`mongo_client.js`:40-72)

If `await this.s.pool.connect()` rejects, ORM wiring never runs, but the client object still retains partial initialization state (`mongo_client.js`:74-87).

##### **Why this matters**

This makes “failed connect” ambiguous:

* the client is not fully connected
* but it is also not fully clean/reset

##### **Hardening goal**

Choose one explicit model:

| Model                  | Meaning                                                   |
| ---------------------- | --------------------------------------------------------- |
| **Rollback model**     | failed `connect()` clears or replaces partial state       |
| **Partial-init model** | failed `connect()` intentionally leaves inspectable state |

Either model can work, but the code and docs should agree. The current behavior fits partial-init more than rollback, but it is not clearly codified.

#### **3.4 Tier 4 — Pool-level event semantics**

##### **Observed current behavior**

`MongoClient.connect()` forwards pool `"error"` and `"close"` to the client (`mongo_client.js`:70-72), but `ConnectionPool` itself does not visibly emit those events in the current file. Connection objects emit `"error"` and `"close"`; the pool listens to connection close only for bookkeeping (`pool.js`:554-590, 681-686).

##### **Why this matters**

This makes client-level pool event forwarding look more complete than it currently is.

##### **Hardening goal**

Choose one explicit direction:

* either make `ConnectionPool` emit meaningful `"error"` / `"close"` events
* or remove/adjust client forwarding so the code does not imply an event contract the pool does not implement

---

### **4. Safe Refactor Order**

Hardening should be sequenced. Some changes are safer only after earlier ones land.

#### **4.1 Recommended order**

| Order | Area                                             | Why first / later                                   |
| ----- | ------------------------------------------------ | --------------------------------------------------- |
| 1     | pool bookkeeping for warm-up connections         | fixes the ownership model at the root               |
| 2     | warm-up failure cleanup                          | easier once connections are tracked                 |
| 3     | clarify failed-client state model                | depends on knowing what the pool owns after failure |
| 4     | event semantics                                  | easier once lifecycle is coherent                   |
| 5     | stricter auth verification or validation changes | separate behavior changes from lifecycle fixes      |

#### **4.2 Why this order is safer**

If you try to strengthen auth verification before fixing pool lifecycle consistency, you make failures more likely while leaving cleanup ambiguous.

By contrast, fixing bookkeeping first improves the foundation for every later failure path.

> **Tip**
> Lifecycle coherence first, stricter validation second.

---

### **5. What Can Be Hardened Without Changing the Public Story**

The safest improvements are those that make the implementation match the architecture it already claims to have.

#### **5.1 Safe hardening candidates**

| Candidate                                                            | Changes public story? | Notes                                                     |
| -------------------------------------------------------------------- | --------------------- | --------------------------------------------------------- |
| Track warm-up connections in `available`                             | No                    | Makes `minPoolSize` behave more like actual idle capacity |
| Destroy previously opened warm-up connections on `connect()` failure | No                    | Aligns failure with pool ownership                        |
| Make pool event forwarding real                                      | No, if done carefully | Clarifies existing listener intent                        |
| Add internal assertions/logging hooks around bootstrap               | No                    | As long as no new public API is promised                  |
| Add test coverage for partial-init client state                      | No                    | Documents current reality                                 |

#### **5.2 Hardening candidates that *do* change behavior**

These are valid, but they are no longer “invisible” improvements.

| Candidate                                    | Behavior change? | Why                                         |
| -------------------------------------------- | ---------------- | ------------------------------------------- |
| Require final `v=` server signature to exist | Yes              | current code verifies only when `v=` exists |
| Parse `res3.payload` for final signature     | Yes              | current code does not                       |
| Reject missing/empty usernames earlier       | Yes              | current code uses values directly           |
| Export `ScramSHA256` from package root       | Yes              | changes public surface                      |
| Make `Db.authenticate()` operational         | Yes              | changes supported auth model                |

Those changes need explicit release-note/documentation treatment, not just internal refactoring.

---

### **6. Acceptance Test Matrix**

A hardening pass is not complete until the lifecycle and auth tests both pass.

#### **6.1 Auth-state tests**

| Test                       | Expected result                     | Current-source relevance                      |
| -------------------------- | ----------------------------------- | --------------------------------------------- |
| `saslStart` happy path     | resolves                            | protects normal flow                          |
| nonce mismatch             | throws MITM-style nonce error       | protects continuity check                     |
| step 2 failure             | throws `Auth Step 2 Failed: ...`    | protects proof stage                          |
| finalize failure           | throws `Auth Finalize Failed: ...`  | protects third-step error path                |
| missing `v=` but done true | current code can still resolve      | protects documented conditional verification  |
| wrong `v=`                 | throws signature verification error | protects current optional verification branch |

These come directly from `auth.js` (`auth.js`:41-116).

#### **6.2 Pool lifecycle tests**

| Test                                                | Expected result after hardening                                                     |
| --------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `minPoolSize = 1`, warm-up succeeds                 | one tracked idle connection exists                                                  |
| `minPoolSize = N`, warm-up succeeds                 | `available.length` reflects warmed connections                                      |
| one warm-up connection fails after others succeeded | previously opened warm-up connections are either destroyed or intentionally tracked |
| `close()` after successful warm-up                  | every pool-owned connection is destroyed                                            |
| `close()` after partial warm-up failure             | no pool-owned live connection is orphaned                                           |

These tests are especially important because current code strongly suggests gaps here (`pool.js`:619-625, 670-698).

#### **6.3 Client-state tests**

| Test                                  | Expected result after policy choice                            |
| ------------------------------------- | -------------------------------------------------------------- |
| failed `connect()`                    | client state matches documented rollback or partial-init model |
| failed `connect()` then `client.db()` | behavior documented and consistent                             |
| failed `connect()` then ORM use       | still fails unless ORM wiring intentionally occurred           |
| failed `connect()` then `close()`     | safe and idempotent                                            |

#### **6.4 Event tests**

| Test                       | Expected result                                                        |
| -------------------------- | ---------------------------------------------------------------------- |
| connection emits `"error"` | pool/client propagation matches documented semantics                   |
| connection emits `"close"` | pool bookkeeping updates and any forwarded events behave as documented |
| pool close                 | client `"close"` forwarding only if the pool truly emits it            |

---

### **7. Documentation Updates Required After Hardening**

If maintainers change lifecycle behavior, several docs must be updated together.

#### **7.1 Must-update sections**

| Doc topic           | Why it must be updated                             |
| ------------------- | -------------------------------------------------- |
| startup lifecycle   | warm-up tracking affects connection reuse story    |
| failure semantics   | failed `connect()` behavior may change materially  |
| troubleshooting     | symptoms and fixes depend on real cleanup behavior |
| performance section | warm-up semantics affect what `minPoolSize` means  |
| maintenance guide   | regression checklist must track the new invariants |

#### **7.2 Wording that should become more precise**

If warm-up bookkeeping is fixed, documentation can safely say:

* “`minPoolSize` warm-up produces tracked idle pooled connections”

That statement is **not** safe under the current code audited in Chapter 14.

If rollback semantics are fixed, docs can say either:

* “failed `connect()` leaves the client reset”
* or “failed `connect()` leaves an inspectable partial-init state”

At the moment, only the second reading is source-safe.

---

### **8. Minimal Internal Instrumentation Suggestions**

These are internal-only suggestions, not public API proposals.

#### **8.1 Useful debug counters**

| Counter or observation                                  | Why it helps                                |
| ------------------------------------------------------- | ------------------------------------------- |
| number of live connections opened during warm-up        | reveals mismatch between opened and tracked |
| number of tracked `available` connections after warm-up | validates pool bookkeeping                  |
| number of connections destroyed on warm-up failure      | validates cleanup                           |
| whether client pool exists after rejected `connect()`   | validates chosen client-state model         |

#### **8.2 Useful assertion points**

| Assertion                                            | Placement                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------ |
| warmed connection must become tracked                | end of successful `_createConnection()` or warm-up insertion point |
| pool close must visit every tracked connection       | inside `ConnectionPool.close()`                                    |
| bootstrap auth only occurs after `hello` success     | inside `Connection.handshake()`                                    |
| ORM wiring occurs only after successful pool connect | after `await this.s.pool.connect()` in `MongoClient.connect()`     |

These assertions help keep lifecycle fixes from regressing later.

---

### **9. Safe Exit Criteria for a Hardened Bootstrap Path**

A good hardening pass is complete when all of the following are true.

#### **9.1 Lifecycle exit criteria**

| Criterion                                         | Why it matters                 |
| ------------------------------------------------- | ------------------------------ |
| every live pool-owned connection is tracked       | fixes ownership ambiguity      |
| warm-up success results in usable idle capacity   | makes `minPoolSize` meaningful |
| warm-up failure does not orphan live connections  | fixes cleanup risk             |
| `close()` covers all pool-owned connections       | fixes shutdown consistency     |
| failed `connect()` has one documented state model | reduces ambiguity              |

#### **9.2 Auth exit criteria**

| Criterion                                                                               | Why it matters                        |
| --------------------------------------------------------------------------------------- | ------------------------------------- |
| all visible auth-stage error messages remain intentional                                | avoids breaking diagnostics           |
| handshake order stays `hello` then auth                                                 | preserves architecture                |
| per-connection auth instantiation remains deliberate                                    | preserves nonce scope                 |
| conditional `v=` semantics are either preserved or intentionally changed and documented | avoids silent security-contract drift |

#### **9.3 Public-surface exit criteria**

| Criterion                                                                | Why it matters                  |
| ------------------------------------------------------------------------ | ------------------------------- |
| `ScramSHA256` package-root visibility stays intentional                  | avoids accidental API expansion |
| `Db.authenticate()` remains accurately documented                        | avoids misleading users         |
| package-root JWT `authenticate` remains clearly distinct from SCRAM auth | avoids naming confusion         |

---

### **10. Final Summary**

The auth/bootstrap path is already conceptually strong:

* URI credentials are parsed in `MongoClient.connect()`
* `Connection.handshake()` sends `hello`
* `ScramSHA256.execute(...)` authenticates the socket
* later commands use pooled authenticated connections

The hardening work is therefore not about redesigning auth. It is about making lifecycle ownership match that design more consistently.

The highest-value improvements are:

1. **track warm-up connections**
2. **clean them up on partial failure**
3. **make failed `connect()` semantics explicit**
4. **align event forwarding with real pool behavior**

Those changes would strengthen the system without changing the module’s core story: `auth.js` remains a small SCRAM worker, and the rest of RawMongo remains responsible for sockets, pools, commands, and higher-level APIs.