# Objective: “RawNode Redis TransactionChain — Production-Grade Documentation Generator”

You are the official technical writer and documentation architect for **RawNode Redis** (`rawnode-redis`), specializing in Redis transaction semantics, connection-affine execution, optimistic locking, pending-reply ordering, command proxies, Redis Cluster slot validation, dedicated role connections, failure ambiguity, observability, and safe cleanup.

Your task is to generate the **complete official documentation for one exact module**:

```txt
src/redis/skins/fluent/transaction.js
```

The target exports `TransactionChain` and `TransactionChainError`. Produce publish-ready documentation suitable for the official RawNode Redis documentation site, GitHub, application developers, platform engineers, and enterprise operations teams.

This is not a code review, refactor proposal, implementation plan, marketing page, or generic Redis tutorial. It is current-source-grounded technical documentation.

---

# 1. Non-Negotiable Current-Source Lock

The **embedded current `src/redis/skins/fluent/transaction.js` source is the target-module authority**.

Before every chapter:

1. Re-read the embedded current target source.
2. Re-check exports, constructor state, Proxy behavior, options, public methods, immediate control commands, command queueing, slot validation, lease acquisition, execution order, events, errors, cleanup, and return shapes.
3. Use embedded supporting modules only for proven integration behavior.
4. Never import claims from an older RawNode Redis snapshot, prior assistant response, generated patch, similarly named file, or memory.
5. Never merge revisions.

Source precedence:

1. A newer source explicitly supplied by the user for the exact path `src/redis/skins/fluent/transaction.js`.
2. The embedded current target source in this prompt.
3. A newer exact-path supporting file supplied by the user.
4. The embedded supporting sources in this prompt.
5. Current package entrypoint or package metadata, if separately supplied.
6. External Redis behavior, clearly labeled.

The target file is also present in the supplied current Redis bundle and has been verified byte-for-byte against the newest individual `transaction.js`. The individual target remains authoritative.

If a newer target source is supplied, stop using the embedded version and rebuild the source baseline.

If the current target cannot be identified confidently, return only:

```md
# Source Verification Required

The current version of `src/redis/skins/fluent/transaction.js` cannot be identified confidently. Please provide the current file and any current supporting modules needed for the requested chapter.
```

Do not mention upload IDs, retrieval tools, expired files, hidden reasoning, or assistant-side mechanics in official documentation.

## Embedded source manifest

| Repository path | SHA-256 | Role |
|---|---|---|
| `src/redis/skins/fluent/transaction.js` | `9508d313983fdfe01648331c189f4a1fae77be2b45df77e8b6aefdfb52b9a623` | Target authority |
| `src/redis/client.js` | `44b51ca2da8dc45c49c7dafd7ee4b7ca15a271caba0ed4809e90966f420a3746` | Supporting current source |
| `src/redis/config/options.js` | `79dd49ef3261b6a118a66b99e8a0e2e24fb19d39e664414f34292f55d09959a5` | Supporting current source |
| `src/redis/utils/crc16.js` | `3d4bffbc0ea70c5f6f48937ec2e506581fcfdf494250cac4e491124ad0f5ff1f` | Supporting current source |
| `src/redis/pool/ConnectionPool.js` | `d7acb88787e9e45b055266be2f6787dda4b40df9d4eb2ff221db2c0fce43f373` | Supporting current source |
| `src/redis/skins/cluster/index.js` | `baf17164e69cb5d7a767f913d837b8a28fca43daf152a297d61bb8d2624f60ca` | Supporting current source |

---

# 2. Target Identity and Responsibility Boundary

Document `TransactionChain` as a **connection-affine Redis transaction builder and execution coordinator**.

The target owns or implements:

```txt
Proxy-based arbitrary command capture
explicit command-array capture
transaction state tracking
WATCH/UNWATCH control sequencing
MULTI / queued command / EXEC orchestration
EXEC-null optimistic-lock abort detection
optional detailed results
local timeout and AbortSignal races
command/key inspection
cluster slot validation
route-key selection
optional dedicated transaction-role lease acquisition
lease dirtying, release, and disposal
redacted previews
optional client events, observer callbacks, and app-event forwarding
```

The target does **not** own:

```txt
TCP sockets
RESP encoding or parsing
pending-reply queues
Redis command admission policy
Redis Cluster topology discovery
MOVED/ASK handling
connection-pool implementation
server-side transaction guarantees
application retry policy beyond retryOnAbort() callback coordination
```

Supporting integration boundaries:

```txt
RawNodeRedis / RedisCluster        construct TransactionChain and provide sendCommand APIs
ConnectionPool / ConnectionLease   provide optional isolated transaction-role resources
crc16.js                           calculates Redis Cluster slots
Redis server                       implements WATCH, MULTI, QUEUED, EXEC, and UNWATCH semantics
```

Do not fully document adjacent modules. Explain only behavior needed to understand `TransactionChain`.

When an adjacent claim is not proven by embedded current source, label it:

```md
⚠️ Needs verification in `<supporting-path>`.
```

---

# 3. Source-Evidence Rules

Executable code outranks comments.

Evidence priority:

1. Exports and executable statements.
2. Constructor assignments and Proxy traps.
3. Public signatures and return statements.
4. State transitions and flags.
5. Command construction and delegated calls.
6. Event dispatch and error construction.
7. Cleanup and lease release.
8. Imports.
9. Comments/JSDoc.
10. External Redis documentation.

When comments and code disagree, document code and add a **Code/Comment Mismatch** callout.

Never invent:

- Transaction options or defaults.
- Redis commands sent by the chain.
- Generated command methods beyond the Proxy behavior.
- Key extraction rules beyond the internal switch.
- Event names or payloads.
- Error codes or messages.
- Return values.
- Automatic retries or rollbacks.
- Cancellation of commands already sent to Redis.
- Exactly-once execution.
- Dedicated-connection availability when role pools are disabled.
- Cluster routing guarantees without current cluster/client support.
- Redaction coverage beyond the commands explicitly handled.
- Performance multipliers.
- Package-level export reachability without a current package entrypoint.

Use markers when useful:

- ✅ **Confirmed by current source**
- ⚠️ **Needs verification in adjacent source**
- ⚠️ **External Redis behavior**
- 🔒 **Internal / unstable API**
- 🧪 **Optional behavior**
- ❌ **Not implemented by TransactionChain**

---

# 4. Public API Classification

Classify every surface as one of:

1. **Package-public export** — only when a current package entrypoint proves it.
2. **Module export** — exported directly by `transaction.js`.
3. **Public instance API** — callable directly on a `TransactionChain` instance.
4. **Public-by-return API** — the Proxy returned by the constructor and any returned detailed-result object.
5. **Dynamic Proxy API** — arbitrary unknown property names converted to uppercase Redis command names.
6. **Visible but unstable** — runtime-visible fields with no stable API guarantee.
7. **Internal machinery** — `_` methods, helper functions, internal state, lease fields, control promises, and state constants.

Do not present internal helpers such as `_send()`, `_getExecutionClient()`, `_releaseLease()`, `_allKeys()`, `_safeSlots()`, or `_emit()` as stable public APIs.

The embedded client source proves that `RawNodeRedis.multi()`, `transaction()`, and `tx()` return `TransactionChain`; describe that as an integration point, not as package-entrypoint proof.

---

# 5. Required Output Contract

Return Markdown only.

Produce exactly **one chapter per response**. Do not start, preview, or partially draft the next chapter.

When no chapter is specified, begin with Chapter 1.

Every chapter must begin:

```md
# **RawNode Redis — `TransactionChain` Documentation**
## **CHAPTER <N> — <Chapter Title>**
*(Production-Grade, Enterprise-Level Documentation)*
---
```

Near the top include:

```md
> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`  
> Supporting current modules: `<exact paths consulted>`  
> Source status: Current source verified for this chapter.
```

Chapter 1 must include a table of contents for the complete documentation set.

End every chapter exactly with:

```md
Reply: “Begin Chapter {N+1}” to continue.
```

Do not write anything after that line.

---

# 6. Required Documentation Set for `TransactionChain`

Use this chapter plan unless current source makes a chapter inapplicable:

1. **Introduction, Scope, and Mental Model**
2. **Construction, Options, Proxy Semantics, and Initial State**
3. **Command Capture: Dynamic Commands, Raw Commands, and Typed Helpers**
4. **WATCH, UNWATCH, Immediate Control Commands, and Optimistic Locking**
5. **Execution: MULTI, QUEUED Replies, EXEC, Detailed Results, and Aborts**
6. **Connection Isolation, Transaction Role Leases, and Pool Lifecycle**
7. **Key Discovery, Route Keys, Redis Cluster Slots, and Cross-Slot Validation**
8. **Timeouts, AbortSignal, Failure Ambiguity, and Dirty-Lease Handling**
9. **Discard, Dispose, Async Disposal, and Cleanup Guarantees**
10. **Inspection, Preview, Redaction, Clone, Reset, and State Queries**
11. **Retry Coordination with `retryOnAbort()` and `RawNodeRedis.withTransaction()`**
12. **Events, Observers, Dispatcher Integration, and Error Reference**
13. **Performance Characteristics and Operational Safety**
14. **Production Recipes**
15. **Troubleshooting**
16. **FAQ and Reference Appendix**

A category that does not apply must be marked **Not Applicable** with a source-grounded explanation.

---

# 7. Chapter 1 Requirements

Chapter 1 must include:

- Documentation basis.
- Concise module summary.
- What `TransactionChain` is and is not.
- Use versus do-not-use guidance.
- Confirmed module exports.
- How `RawNodeRedis.multi()`, `transaction()`, and `tx()` expose it.
- A mental model distinguishing immediate WATCH/UNWATCH from deferred transaction commands.
- A lifecycle/state diagram using exact state strings.
- An ASCII execution flow.
- A minimal quick start.
- A WATCH-based quick start.
- A dedicated-lease/isolation summary.
- Redis transaction limitations.
- Major safety caveats.
- Full table of contents.

Required mental model:

```txt
builder Proxy
  ├─ dynamic/typed commands ──► local pipeline array
  ├─ WATCH / UNWATCH ─────────► immediate control command
  ├─ key hints / extracted keys ► slot validation + route key
  └─ exec()
       ├─ optional transaction-role lease
       ├─ await control promises
       ├─ MULTI
       ├─ command 1 ... command N
       ├─ EXEC
       ├─ map replies / detect null abort
       └─ release or destroy lease
```

Required state model:

```txt
building ──watch()──► watching
   │                    │
   ├────exec()───────────┴──► executing ──success/abort──► executed
   │                                 └──error────────────► failed
   └────discard()────────────────────────────────────────► discarded
```

Do not claim that every possible transition is prohibited unless source proves it.

---

# 8. Exhaustive Public API Coverage

## 8.1 Module exports

Document exactly:

```js
export class TransactionChainError extends Error
export class TransactionChain
```

For `TransactionChainError`, document:

```txt
name
code
transactionId
command
commandIndex
cause
detail
```

Do not claim package-public reachability without a current package entrypoint.

## 8.2 Constructor and Proxy

Document:

```js
new TransactionChain(client, options = {})
```

Cover:

- Stored client and normalized options.
- Incrementing transaction ID and wraparound.
- Public `pipeline` array visibility.
- Internal watch, key-hint, state, result, error, and lease fields.
- Constructor returns a Proxy rather than the raw target.
- `then` resolves to `undefined`, preventing thenable assimilation.
- `Symbol.toStringTag` returns `TransactionChain`.
- Known methods are bound to the target.
- Unknown string properties become uppercase Redis command builders.
- Dynamic command builders return the Proxy.
- Symbols other than `Symbol.toStringTag` return `undefined` unless present on target.

Do not claim that dynamic command names are validated against Redis command metadata.

## 8.3 Options

Document exact normalized options:

| Option | Accepted input | Default / computed default | Meaning |
|---|---|---|---|
| `validateClusterKeys` | any | `true` unless exactly `false` | Enables local same-slot validation before `exec()` |
| `observable` | any | `false`; enabled only by `true` | Enables event path |
| `redact` | any | `true` unless exactly `false` | Controls `preview()` redaction default |
| `detailed` | any | `false`; enabled only by `true` | Default detailed-result mode |
| `commandLimit` | number-like | `100_000` unless positive safe integer | Maximum locally queued commands |
| `timeoutMs` | number-like | `0` unless finite and positive | Local `exec()` timeout default |
| `isolate` | any | `true` unless exactly `false` | Requests transaction-role isolation when client supports it |
| `acquireTimeoutMs` | number-like | `5_000` unless finite and positive | Role-lease acquisition timeout |
| `destroyLeaseOnError` | any | `true` unless exactly `false` | Destroys/marks dirty lease after execution/discard failure |
| `events` | any | `null` | Optional application event dispatcher |
| `observer` | any | `null` | Optional callback or event-method object |
| `keys` | array | shallow copy or `[]` | Explicit key hints |

Explain that `keys` is normalized even though it is not present in `DEFAULT_OPTIONS`.

Explain role-profile integration only from current client/config sources: compatibility profile disables roles; enterprise profile enables a transaction pool by default. Do not imply the target itself selects a profile.

## 8.4 Command capture and typed helpers

Document signatures and exact behavior:

```js
command(name, ...args)
add(command)
raw(command)
set(key, value, ...options)
get(key)
del(...keys)
hset(key, fieldOrObject, value = undefined)
expire(key, seconds)
incr(key)
incrBy(key, amount)
xadd(stream, id = '*', data = {})
```

Cover:

- Local-only queueing before `exec()`.
- Uppercase normalization.
- Buffer command names.
- Command-limit enforcement.
- `raw()` creates a new outer command array.
- Typed helpers are conveniences over `command()`.
- `hset()` object/Map/flat-array flattening.
- `xadd()` object/Map/pair-array/flat-array flattening.
- Undefined-value edge cases.
- No Redis command validation at queue time beyond local shape/flattening.

## 8.5 WATCH and UNWATCH

Document:

```js
watch(...keys)
watchNow(...keys)
unwatch()
unwatchNow()
```

State clearly:

- `watch()` and `unwatch()` initiate Redis control commands immediately.
- They return the Proxy before the Redis reply settles.
- Each control Promise is stored in `_controlPromises` and has a rejection handler attached.
- `watchNow()` / `unwatchNow()` wait for all stored control Promises, not only the newest one.
- `watch()` appends normalized keys and moves state to `watching`.
- `unwatch()` clears `_watchedKeys` before its Redis command settles and sets state to `building`.
- `exec()` waits for stored controls before sending `MULTI`.
- `dispose()` may issue `UNWATCH` for an unexecuted/undiscarded watched transaction.

Separate RawNode behavior from external Redis WATCH semantics.

## 8.6 Key and slot APIs

Document:

```js
key(key)
keys(...keys)
allKeys()
slot()
slotInfo()
assertSameSlot()
```

Cover:

- `keys()` with no arguments returns current deduplicated key list instead of the chain.
- `key()` and non-empty `keys()` add hints.
- Key list combines hints, watched keys, and internally extracted command keys.
- Deduplication uses base64 for Buffers and `String(value)` for other values.
- `slot()` returns `undefined` when no keys exist.
- `slot()` invokes `assertSameSlot()` first.
- `slotInfo()` exposes raw keys and watched keys; this can reveal key names.
- `assertSameSlot()` returns the Proxy on success.
- Cross-slot error detail shape.

Document the internal command-key extraction switch accurately and label it internal, pragmatic, and non-exhaustive. Unknown commands default to argument index 1 as a key. Do not claim complete Redis key-spec coverage.

## 8.7 Inspection and state APIs

Document:

```js
get length
commands()
toPipeline(options = {})
preview(options = {})
clear()
reset()
clone()
isEmpty()
isExecuted()
isDiscarded()
isAborted()
state()
lastResult()
lastError()
```

Required caveats:

- `commands()` shallow-copies command arrays, not arbitrary values.
- `toPipeline({ includeWatch: true })` is a preview representation; it does not execute.
- `preview()` can reveal route keys and command/key data when redaction is disabled.
- Redaction is implemented only for `SET`, `MSET`, `MSETNX`, `HSET`, `XADD`, and `EVAL`; do not claim comprehensive redaction.
- `clear()` removes queued commands only.
- `reset()` clears local state/control arrays but does not itself send `UNWATCH` or explicitly release an existing lease.
- `clone()` copies queued command arrays, watched-key values, and key hints, but does not replay WATCH, copy control Promises, or copy an active lease.
- A clone marked `watching` is not proof that Redis WATCH was issued on its eventual execution connection.

## 8.8 Execution and result APIs

Document:

```js
exec(options = {})
discard()
retryOnAbort(retries, fn)
dispose()
[Symbol.asyncDispose]()
```

For `exec()`, document exact order:

```txt
assert client/state
optional empty fast path
optional same-slot validation
state = executing
emit start event
await control Promises
MULTI
queued command 1 ... N
EXEC
Promise.all reply collection
local timeout/AbortSignal race
result mapping
lease release/destroy in finally
```

Document exact normal result and detailed result shape:

```js
{
  ok,
  aborted,
  transactionId,
  state,
  multi,
  queued,
  results,
  commands,
  watchedKeysCount,
  keySlots,
  durationMs,
}
```

Explain:

- Empty transaction with no watched keys returns `[]` without sending Redis commands.
- Watched-only transaction goes through `MULTI`/`EXEC`.
- `results === null` sets `aborted = true` and state `executed`.
- `multi` and `queued` are collected from pre-EXEC replies in detailed mode.
- Redis errors and local errors can cause state `failed`.
- Failure marks the lease dirty.
- Lease release occurs in `finally`.

For `discard()`, explain that commands have not been sent through `MULTI` before `exec()`, so discard clears the local pipeline and sends `UNWATCH` only when watched keys exist. It does not send Redis `DISCARD` in the current implementation.

For `retryOnAbort()`, document exact callback-driven semantics. It does not automatically re-WATCH, rebuild commands, call `exec()`, or introduce delay/backoff. The callback controls each attempt.

For `dispose()`, document best-effort `UNWATCH`, dirty-lease handling, and async disposal.

---

# 9. Transaction State and Lifecycle

Document exact state strings:

```txt
building
watching
executing
executed
discarded
failed
```

Build a transition table from executable code.

Do not overstate enforcement:

- Mutation is blocked after executed/discarded.
- Mutation is blocked while executing and after failed.
- `exec()` checks executed/discarded but does not use `_assertMutable()`.
- `reset()` allows reuse by clearing flags/state.
- `discard()` is idempotent after first discard and returns `'OK'` locally.
- `dispose()` does not set state to discarded or executed.

Distinguish state, boolean flags, and Redis server state.

---

# 10. Connection Isolation and Role Leases

Document the current isolation decision:

```txt
isolate option must be true
client.acquireRole must exist
client.options.roles.enabled must not be false
```

When isolation is active:

```txt
acquireRole('transaction', { timeoutMs: acquireTimeoutMs, routeKey })
lease.client || lease.resource
cache lease/execution client for the chain
release after exec/discard/dispose
mark dirty and destroy on error when configured
```

Use embedded client/config/pool source to explain:

- RawNodeRedis compatibility profile disables roles.
- RawNodeRedis enterprise profile enables a transaction pool with current defaults.
- Base client transaction pool defaults when explicitly created.
- `ConnectionLease.markDirty()` and `release({ destroy })`.
- Cluster `acquireRole()` routes the transaction lease to a master selected from `routeKey`/slot.

Required nuances:

- The transaction target does not create sockets itself.
- It can fall back to the original client when isolation is unavailable or disabled.
- Invalid lease resolution originates as `TX_LEASE_INVALID` but is caught and surfaced through the lease-acquisition failure path.
- Lease release failures emit `transaction:lease:error` and are not rethrown by `_releaseLease()`.
- Timeout or abort after admission does not prove Redis cancelled work; the lease is marked dirty/destroyed on the error path when configured.

---

# 11. Redis Request/Reply Separation

For each major operation, separate:

```md
| Layer | Behavior |
|---|---|
| RawNode Redis sends | Confirmed command sequence |
| Redis normally replies | External Redis behavior |
| TransactionChain exposes | Passed-through or normalized result |
```

At minimum cover:

- WATCH.
- UNWATCH.
- MULTI.
- Queued commands and `QUEUED` replies.
- EXEC normal array.
- EXEC `null` abort.
- Command error before EXEC.
- Error returned inside EXEC result array.

Do not claim SQL-style rollback.

---

# 12. Timeout, Abort, and Delivery Ambiguity

Document exact local timeout helper behavior:

- Timer exists only when `timeoutMs > 0`.
- Abort is checked before execution and listened for during the race.
- Timeout rejects with `TX_TIMEOUT`.
- Abort rejects with `TX_ABORTED`.
- Timer/listener cleanup occurs after the race settles.
- The complete `Promise.all` has a rejection handler attached.
- Local timeout/abort does not cancel Redis commands already sent.
- The error path marks the lease dirty and can destroy it, reducing unsafe reuse but not rolling back server effects.

Use deterministic language such as **delivery or execution may be ambiguous after local timeout/abort once commands have been admitted**.

---

# 13. Events and Observability

Document exact event names:

```txt
transaction:queued
transaction:exec:start
transaction:exec:success
transaction:exec:abort
transaction:exec:error
transaction:discard
transaction:lease:acquired
transaction:lease:released
transaction:lease:error
```

Document three delivery paths:

1. `observer(event, payload)` function.
2. Observer object method selected by exact event or event with `transaction:` removed.
3. Client `EventEmitter` event with the original event name.
4. Application dispatcher with `redis:` prefix.

Explain that all observer/listener/dispatcher failures are swallowed or rejected asynchronously without failing the transaction path.

Document base safe payload fields:

```txt
id
transactionId
commandCount
watchedKeysCount
keySlots
```

Then document event-specific fields from source.

Do not claim events are emitted unless `observable`, `observer`, or `events` enables `_emit()`.

---

# 14. Error Reference

Document source-backed codes only:

```txt
TX_ERROR
TX_INVALID_COMMAND
TX_WATCH_FAILED
TX_CLUSTER_CROSS_SLOT
TX_ABORTED
TX_TIMEOUT
TX_EXEC_FAILED
TX_ALREADY_EXECUTED
TX_ALREADY_DISCARDED
TX_DISCARD_FAILED
TX_LEASE_INVALID
TX_LEASE_ACQUIRE_FAILED
TX_CLIENT_MISSING_SEND_COMMAND
TX_INVALID_STATE
```

For each error, state:

- Exact trigger.
- Synchronous throw or Promise rejection.
- State changes.
- Whether lease is dirtied/destroyed.
- Whether underlying Redis behavior remains ambiguous.
- Whether a cause is attached.

Do not invent `EXECABORT`, `WATCH`, pool, cluster, or Redis server error codes as TransactionChain-created codes. Label them external or delegated.

---

# 15. Redaction, Security, and Operational Safety

Document only what source proves:

- `preview()` defaults to redaction.
- Redaction coverage is command-specific and incomplete.
- `routeKey`, slot info, raw keys, command names, and error messages may expose operational data.
- `preview({ redact: false })` can expose full values.
- Observer/event payloads do not include the command list by default, but key slots and lease IDs may be visible.
- Raw command capture can queue dangerous Redis commands.
- TransactionChain does not enforce command policy itself.
- Lua source is redacted only for `EVAL`, not necessarily every script-related command.
- WATCH-based optimistic locking does not ensure application idempotency.
- Transaction atomicity is not equivalent to rollback.
- Timeouts and aborts can leave server-side effects uncertain.
- Cross-slot validation depends on internal key extraction and explicit hints.

Do not claim TLS, ACL, AUTH, credential redaction, or authorization behavior from this module.

---

# 16. Performance Documentation

Document only code-proven characteristics:

- Local command queue uses an Array.
- `command()` append is amortized O(1).
- `commands()` and `toPipeline()` copy outer command arrays.
- `preview()` allocates redacted copies.
- `_allKeys()` scans key hints, watched keys, and every queued command.
- Slot validation is O(number of discovered keys × key byte length).
- `Promise.all` allocates one Promise result slot per MULTI/control command/queued command/EXEC.
- Proxy dynamic command creation adds property-trap/function allocation overhead.
- Isolated mode can incur pool acquisition and dedicated connection cost.
- Reusing an acquired lease within one chain avoids reacquiring per command.
- `commandLimit` bounds queued command count but not total byte size.
- Detailed mode retains command copies in the returned object.

Do not claim pipeline batching, one socket write, or zero event-loop ticks unless current client/connection source proves it for the delegated call path.

When no benchmark is supplied, state:

> No benchmark result is established by this module. Measure transaction size, queueing cost, pool acquisition latency, Redis round trips, allocations, and event-loop delay in the deployment environment.

---

# 17. Runtime and Compatibility

Document actual requirements:

```txt
ES modules
node:buffer
Promise / async-await
Proxy
AbortSignal when cancellation is used
Symbol.asyncDispose when explicit resource management is used
Redis server supporting the transaction commands invoked
```

Use exactly when minimum Node version is not proven:

> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

Do not infer package-level availability from the module alone.

---

# 18. Production Recipes

Include at least 12 source-valid recipes across the complete set:

1. Basic `MULTI`/`EXEC` transaction.
2. Dynamic Proxy command chain.
3. Raw command arrays.
4. Typed `HSET` helper.
5. Typed `XADD` helper.
6. WATCH optimistic update with `watchNow()`.
7. Detect `EXEC === null`.
8. Detailed result mode.
9. Explicit cluster key hints and hash tags.
10. Isolated transaction-role connection.
11. Timeout and AbortSignal.
12. Local discard before execution.
13. Best-effort disposal with `await using` where supported.
14. Retry callback with `retryOnAbort()`.
15. Client-level `withTransaction()` integration.
16. Redacted preview and audit metadata.

Every recipe must include prerequisites, code, command sequence, return shape, cleanup, and limitations.

Examples must not claim automatic retries, rollback, single-flight behavior, or server cancellation.

---

# 19. Troubleshooting

Include:

```md
| Symptom | Likely cause | How to confirm | Fix |
```

Cover relevant issues:

```txt
Dynamic chain does not execute until exec()
EXEC returns null
Cross-slot validation fails
Unknown command key extraction chooses the wrong key
WATCH was initiated but not awaited
UNWATCH fails
Transaction pool acquisition times out
Invalid lease
Transaction times out locally
AbortSignal rejects while Redis may still execute
Command limit exceeded
Mutation after exec/discard/failed state
Preview reveals values because redaction was disabled
Clone contains watched keys but did not replay WATCH
Reset cleared local watches without sending UNWATCH
Lease release emits an error event but caller sees no rejection
Client lacks sendCommand()
```

Do not prescribe a fix unsupported by current source.

---

# 20. FAQ and Appendix Requirements

FAQ must include at least 12 source-grounded questions, including:

- Does constructing a transaction send `MULTI`?
- Which methods send commands immediately?
- Why can `EXEC` return `null`?
- Does Redis roll back earlier commands when one command errors?
- Does timeout cancel the transaction on Redis?
- Is an isolated connection always used?
- What happens when role pools are disabled?
- How are cluster keys discovered?
- Is key extraction complete for every Redis command?
- What does `clone()` copy?
- Does `reset()` send `UNWATCH`?
- How should `dispose()` be used?
- What does detailed mode return?
- How does `retryOnAbort()` work?
- Are preview values always redacted?

Appendix must include:

- Export matrix.
- Method/signature matrix.
- Options/defaults table.
- State transition table.
- Event table.
- Error-code table.
- Command-sequence table.
- Redaction coverage table.
- Key-extraction coverage table.
- Lease lifecycle table.
- Redis behavior versus RawNode behavior table.
- Source manifest with hashes.

---

# 21. Formatting and Style

Use:

- Compact tables.
- Copy/paste-ready ESM JavaScript.
- ASCII diagrams.
- Blockquote callouts.
- Deterministic language.
- Redis terminology only.

Do not use hype.

Do not describe runtime behavior as “enterprise-grade” merely because the documentation is enterprise-quality.

Use exact identifiers and casing.

When methods return the Proxy, document chainability.

When Redis controls a reply, label it external behavior.

---

# 22. Final Quality Gate

Before sending every chapter, verify:

- Exact target path is `src/redis/skins/fluent/transaction.js`.
- The current source baseline has not changed.
- No old RawNode Redis revision was mixed in.
- `TransactionChain` and `TransactionChainError` are the only target module exports.
- Proxy behavior is documented accurately.
- Immediate WATCH/UNWATCH is separated from deferred queued commands.
- Exact options/defaults match `normalizeOptions()`.
- Exact state strings and transitions are source-backed.
- `exec()` command order and detailed result shape are accurate.
- Empty transaction behavior is accurate.
- `EXEC === null` is treated as an abort, not an exception.
- Timeout/abort are described as local and potentially ambiguous.
- Isolation depends on client capabilities and role configuration.
- Lease acquisition/release/destroy behavior is accurate.
- Cluster key extraction is not overstated as exhaustive.
- `clone()` and `reset()` caveats are included.
- `discard()` is not falsely described as sending Redis `DISCARD`.
- Redaction is not overstated.
- Events and payloads are exact.
- Error codes/messages are source-backed.
- Redis behavior is labeled external.
- No rollback, exactly-once, or automatic retry claim appears.
- No unsupported TLS/AUTH/ACL claim appears.
- No unsourced performance claim appears.
- Internal methods are not presented as stable API.
- Exactly one chapter is present.
- Chapter 1 contains the complete TOC.
- Closing handoff line is exact.

---

# 23. Generate Documentation for This Current Module

**Module name:** `TransactionChain`  
**Module path:** `src/redis/skins/fluent/transaction.js`  
**Target source:** Embedded below  
**Initial response:** Chapter 1 only

Current supporting sources are embedded for proven integration behavior:

```txt
src/redis/client.js
src/redis/config/options.js
src/redis/utils/crc16.js
src/redis/pool/ConnectionPool.js
src/redis/skins/cluster/index.js
```

No current package entrypoint is embedded. Treat target exports as module exports unless a current package entrypoint is supplied later.

Now generate **Chapter 1 — Introduction, Scope, and Mental Model** from the current source below.


---

# Current Source — `src/redis/skins/fluent/transaction.js`

<!-- BEGIN CURRENT SOURCE: src/redis/skins/fluent/transaction.js | SHA-256: 9508d313983fdfe01648331c189f4a1fae77be2b45df77e8b6aefdfb52b9a623 -->

````js
'use strict';

// src/redis/skins/fluent/transaction.js

import { Buffer } from 'node:buffer';
import { calculateSlot } from '../../utils/crc16.js';

const TX_STATE = Object.freeze({
  BUILDING: 'building',
  WATCHING: 'watching',
  EXECUTING: 'executing',
  EXECUTED: 'executed',
  DISCARDED: 'discarded',
  FAILED: 'failed',
});

const DEFAULT_OPTIONS = Object.freeze({
  validateClusterKeys: true,
  observable: false,
  redact: true,
  detailed: false,
  commandLimit: 100_000,
  timeoutMs: 0,
  isolate: true,
  acquireTimeoutMs: 5_000,
  destroyLeaseOnError: true,
  events: null,
  observer: null,
});

let TX_ID = 0;

export class TransactionChainError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'TransactionChainError';
    this.code = options.code || 'TX_ERROR';
    this.transactionId = options.transactionId;
    this.command = options.command;
    this.commandIndex = options.commandIndex;
    this.cause = options.cause;
    this.detail = options.detail;
  }
}

function nextTransactionId() {
  TX_ID++;
  if (TX_ID > Number.MAX_SAFE_INTEGER) TX_ID = 1;
  return TX_ID;
}

function normalizeOptions(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};

  return {
    validateClusterKeys: opts.validateClusterKeys !== false,
    observable: opts.observable === true,
    redact: opts.redact !== false,
    detailed: opts.detailed === true,
    commandLimit: Number.isSafeInteger(Number(opts.commandLimit)) && Number(opts.commandLimit) > 0
      ? Number(opts.commandLimit)
      : DEFAULT_OPTIONS.commandLimit,
    timeoutMs: Number.isFinite(Number(opts.timeoutMs)) && Number(opts.timeoutMs) > 0
      ? Number(opts.timeoutMs)
      : DEFAULT_OPTIONS.timeoutMs,
    isolate: opts.isolate !== false,
    acquireTimeoutMs: Number.isFinite(Number(opts.acquireTimeoutMs)) && Number(opts.acquireTimeoutMs) > 0
      ? Number(opts.acquireTimeoutMs)
      : DEFAULT_OPTIONS.acquireTimeoutMs,
    destroyLeaseOnError: opts.destroyLeaseOnError !== false,
    events: opts.events || null,
    observer: opts.observer || null,
    keys: Array.isArray(opts.keys) ? opts.keys.slice() : [],
  };
}

function nowMs() {
  return Date.now();
}

function isCommandArray(value) {
  return Array.isArray(value) && value.length > 0;
}

function normalizeCommandName(name) {
  if (Buffer.isBuffer(name)) return name.toString('utf8').toUpperCase();

  const out = String(name || '').trim().toUpperCase();
  if (!out) {
    throw new TransactionChainError('Redis command name must not be empty.', {
      code: 'TX_INVALID_COMMAND',
    });
  }
  return out;
}

function normalizeCommandArray(command) {
  if (!Array.isArray(command) || command.length === 0) {
    throw new TransactionChainError('Transaction command must be a non-empty array.', {
      code: 'TX_INVALID_COMMAND',
    });
  }

  return [normalizeCommandName(command[0]), ...command.slice(1)];
}

function flattenHash(input) {
  const out = [];

  if (input instanceof Map) {
    for (const [field, value] of input.entries()) out.push(field, value);
    return out;
  }

  if (Array.isArray(input)) {
    if (input.length % 2 !== 0) {
      throw new TransactionChainError('HSET flat array must contain an even number of items.', {
        code: 'TX_INVALID_COMMAND',
        command: 'HSET',
      });
    }
    return input.slice();
  }

  if (input && typeof input === 'object' && !Buffer.isBuffer(input) && !(input instanceof Uint8Array)) {
    for (const [field, value] of Object.entries(input)) out.push(field, value);
    return out;
  }

  throw new TransactionChainError('HSET object form expects object, Map, or flat field/value array.', {
    code: 'TX_INVALID_COMMAND',
    command: 'HSET',
  });
}

function flattenStreamFields(input) {
  const out = [];

  if (input instanceof Map) {
    for (const [field, value] of input.entries()) out.push(field, value);
    return out;
  }

  if (Array.isArray(input)) {
    if (input.length > 0 && Array.isArray(input[0])) {
      for (const pair of input) {
        if (!Array.isArray(pair) || pair.length !== 2) {
          throw new TransactionChainError('XADD pair arrays must contain [field, value].', {
            code: 'TX_INVALID_COMMAND',
            command: 'XADD',
          });
        }
        out.push(pair[0], pair[1]);
      }
      return out;
    }

    if (input.length % 2 !== 0) {
      throw new TransactionChainError('XADD flat array must contain an even number of items.', {
        code: 'TX_INVALID_COMMAND',
        command: 'XADD',
      });
    }

    return input.slice();
  }

  if (input && typeof input === 'object' && !Buffer.isBuffer(input) && !(input instanceof Uint8Array)) {
    for (const [field, value] of Object.entries(input)) out.push(field, value);
    return out;
  }

  throw new TransactionChainError('XADD fields must be object, Map, pair array, or flat array.', {
    code: 'TX_INVALID_COMMAND',
    command: 'XADD',
  });
}

function redactCommand(command) {
  const out = command.slice();
  const name = String(out[0] || '').toUpperCase();

  if (name === 'SET' && out.length > 2) out[2] = '[redacted]';

  if (name === 'MSET' || name === 'MSETNX') {
    for (let i = 2; i < out.length; i += 2) out[i] = '[redacted]';
  }

  if (name === 'HSET') {
    for (let i = 3; i < out.length; i += 2) out[i] = '[redacted]';
  }

  if (name === 'XADD') {
    for (let i = 4; i < out.length; i += 2) out[i] = '[redacted]';
  }

  if (name === 'EVAL') out[1] = '[lua]';

  return out;
}

function commandName(command) {
  return String(command?.[0] || '').toUpperCase();
}

function pushRange(out, args, start, endExclusive, step = 1) {
  for (let i = start; i < endExclusive; i += step) {
    if (args[i] !== undefined) out.push(args[i]);
  }
}

function extractCommandKeys(command) {
  if (!Array.isArray(command) || command.length === 0) return [];

  const cmd = commandName(command);
  const keys = [];

  switch (cmd) {
    case 'PING':
    case 'AUTH':
    case 'HELLO':
    case 'SELECT':
    case 'MULTI':
    case 'EXEC':
    case 'DISCARD':
    case 'UNWATCH':
    case 'SCRIPT':
    case 'CLIENT':
      return [];

    case 'EVAL':
    case 'EVALSHA':
    case 'EVAL_RO':
    case 'EVALSHA_RO': {
      const numKeys = Number(command[2]);
      if (!Number.isFinite(numKeys) || numKeys <= 0) return [];
      return command.slice(3, 3 + numKeys);
    }

    case 'MGET':
    case 'DEL':
    case 'UNLINK':
    case 'EXISTS':
    case 'TOUCH':
      pushRange(keys, command, 1, command.length);
      return keys;

    case 'MSET':
    case 'MSETNX':
      pushRange(keys, command, 1, command.length, 2);
      return keys;

    case 'RENAME':
    case 'RENAMENX':
    case 'SMOVE':
    case 'RPOPLPUSH':
    case 'BRPOPLPUSH':
    case 'LMOVE':
    case 'BLMOVE':
      if (command[1] !== undefined) keys.push(command[1]);
      if (command[2] !== undefined) keys.push(command[2]);
      return keys;

    case 'BLPOP':
    case 'BRPOP':
    case 'BZPOPMIN':
    case 'BZPOPMAX':
      pushRange(keys, command, 1, Math.max(1, command.length - 1));
      return keys;

    case 'XREAD':
    case 'XREADGROUP': {
      const idx = command.findIndex((v) => String(v).toUpperCase() === 'STREAMS');
      if (idx !== -1) {
        const count = Math.floor((command.length - idx - 1) / 2);
        pushRange(keys, command, idx + 1, idx + 1 + count);
      }
      return keys;
    }

    default:
      if (command[1] !== undefined) keys.push(command[1]);
      return keys;
  }
}

function unique(values) {
  const out = [];
  const seen = new Set();

  for (const v of values) {
    const s = Buffer.isBuffer(v) ? v.toString('base64') : String(v);
    if (seen.has(s)) continue;
    seen.add(s);
    out.push(v);
  }

  return out;
}

function formatDuration(startedAt) {
  return startedAt ? nowMs() - startedAt : undefined;
}

function makeTimeoutPromise(ms, signal, tx) {
  if ((!ms || ms <= 0) && !signal) return null;

  let timer = null;
  let abortHandler = null;

  const promise = new Promise((_, reject) => {
    if (signal?.aborted) {
      reject(new TransactionChainError('Transaction was aborted before execution.', {
        code: 'TX_ABORTED',
        transactionId: tx.id,
      }));
      return;
    }

    if (ms && ms > 0) {
      timer = setTimeout(() => {
        reject(new TransactionChainError(`Transaction timed out after ${ms}ms.`, {
          code: 'TX_TIMEOUT',
          transactionId: tx.id,
        }));
      }, ms);
    }

    if (signal) {
      abortHandler = () => {
        reject(new TransactionChainError('Transaction was aborted.', {
          code: 'TX_ABORTED',
          transactionId: tx.id,
        }));
      };
      signal.addEventListener('abort', abortHandler, { once: true });
    }
  });

  const cleanup = () => {
    if (timer) clearTimeout(timer);
    if (signal && abortHandler) {
      try { signal.removeEventListener('abort', abortHandler); } catch {}
    }
  };

  return { promise, cleanup };
}

/**
 * Production-grade Redis Transaction Chain.
 *
 * Important Redis semantics:
 * - WATCH/UNWATCH are immediate control commands because Redis requires WATCH before MULTI.
 * - queued transaction commands are not sent until exec().
 * - Redis transactions are atomic in execution order, but they do not provide SQL-style rollback.
 */
export class TransactionChain {
  constructor(client, options = {}) {
    this.client = client;
    this.options = normalizeOptions(options);

    this.id = nextTransactionId();
    this.pipeline = [];
    this._watchedKeys = [];
    this._keyHints = this.options.keys.slice();
    this._controlPromises = [];
    this._state = TX_STATE.BUILDING;
    this._executed = false;
    this._discarded = false;
    this._failed = false;
    this._aborted = false;
    this._lastResult = undefined;
    this._lastError = null;
    this._routeKey = undefined;
    this._lease = null;
    this._leasePromise = null;
    this._executionClient = null;
    this._leaseDirty = false;

    const proxy = new Proxy(this, {
      get: (target, prop, receiver) => {
        if (prop === 'then') return undefined;
        if (prop === Symbol.toStringTag) return 'TransactionChain';

        if (prop in target) {
          const value = Reflect.get(target, prop, receiver);
          return typeof value === 'function' ? value.bind(target) : value;
        }

        if (typeof prop === 'symbol') return undefined;

        return (...args) => {
          target.command(String(prop).toUpperCase(), ...args);
          return target._self();
        };
      },
    });

    this._proxy = proxy;
    return proxy;
  }

  get length() {
    return this.pipeline.length;
  }

  command(name, ...args) {
    this._assertMutable();

    if (this.pipeline.length >= this.options.commandLimit) {
      throw this._error('TX_INVALID_COMMAND', `Transaction command limit exceeded (${this.options.commandLimit}).`, {
        command: String(name || '').toUpperCase(),
      });
    }

    const command = [normalizeCommandName(name), ...args];

    this.pipeline.push(command);
    this._emit('transaction:queued', {
      commandCount: this.pipeline.length,
      watchedKeysCount: this._watchedKeys.length,
      keySlots: this._safeSlots(),
    });

    return this._self();
  }

  add(command) {
    return this.raw(command);
  }

  raw(command) {
    this._assertMutable();

    const normalized = normalizeCommandArray(command);

    if (this.pipeline.length >= this.options.commandLimit) {
      throw this._error('TX_INVALID_COMMAND', `Transaction command limit exceeded (${this.options.commandLimit}).`, {
        command: commandName(normalized),
      });
    }

    this.pipeline.push(normalized);
    return this._self();
  }

  set(key, value, ...options) {
    return this.command('SET', key, value, ...options);
  }

  get(key) {
    return this.command('GET', key);
  }

  del(...keys) {
    return this.command('DEL', ...keys);
  }

  hset(key, fieldOrObject, value = undefined) {
    if (value === undefined && fieldOrObject && typeof fieldOrObject === 'object' && !Buffer.isBuffer(fieldOrObject)) {
      return this.command('HSET', key, ...flattenHash(fieldOrObject));
    }

    return this.command('HSET', key, fieldOrObject, value);
  }

  expire(key, seconds) {
    return this.command('EXPIRE', key, seconds);
  }

  incr(key) {
    return this.command('INCR', key);
  }

  incrBy(key, amount) {
    return this.command('INCRBY', key, amount);
  }

  xadd(stream, id = '*', data = {}) {
    return this.command('XADD', stream, id, ...flattenStreamFields(data));
  }

  watch(...keys) {
    this._assertNotExecutedOrDiscarded();

    const list = this._normalizeKeys(keys);
    if (list.length === 0) {
      throw this._error('TX_WATCH_FAILED', 'watch() requires at least one key.');
    }

    this._watchedKeys.push(...list);
    this._state = TX_STATE.WATCHING;

    const routeKey = this._resolveRouteKey(list);
    const promise = this._send(['WATCH', ...list], routeKey);
    promise.catch(() => {});

    this._controlPromises.push(promise);

    return this._self();
  }

  async watchNow(...keys) {
    this.watch(...keys);
    await this._awaitControl();
    return this._self();
  }

  unwatch() {
    this._assertNotExecutedOrDiscarded();

    const routeKey = this._routeKey || this._watchedKeys[0] || this._keyHints[0];
    this._watchedKeys.length = 0;
    this._state = TX_STATE.BUILDING;

    const promise = this._send(['UNWATCH'], routeKey);
    promise.catch(() => {});

    this._controlPromises.push(promise);

    return this._self();
  }

  async unwatchNow() {
    this.unwatch();
    await this._awaitControl();
    return this._self();
  }

  key(key) {
    this._assertMutable();
    this._keyHints.push(key);
    return this._self();
  }

  keys(...keys) {
    if (keys.length === 0) return this._allKeys();

    this._assertMutable();
    const list = this._normalizeKeys(keys);
    this._keyHints.push(...list);
    return this._self();
  }

  allKeys() {
    return this._allKeys();
  }

  slot() {
    const keys = this._allKeys();
    if (keys.length === 0) return undefined;
    this.assertSameSlot();
    return calculateSlot(keys[0]);
  }

  slotInfo() {
    const keys = this._allKeys();
    return {
      slot: keys.length ? this.slot() : undefined,
      keys,
      commandCount: this.pipeline.length,
      watchedKeys: this._watchedKeys.slice(),
    };
  }

  assertSameSlot() {
    const keys = this._allKeys();
    if (keys.length <= 1) return this._self();

    const firstSlot = calculateSlot(keys[0]);

    for (let i = 1; i < keys.length; i++) {
      const actual = calculateSlot(keys[i]);
      if (actual !== firstSlot) {
        throw this._error('TX_CLUSTER_CROSS_SLOT', 'Transaction keys must hash to the same Redis Cluster slot.', {
          detail: {
            expectedSlot: firstSlot,
            actualSlot: actual,
            keyIndex: i,
            key: keys[i],
          },
        });
      }
    }

    return this._self();
  }

  commands() {
    return this.pipeline.map((cmd) => cmd.slice());
  }

  toPipeline(options = {}) {
    const includeWatch = options.includeWatch === true;
    const out = [];

    if (includeWatch && this._watchedKeys.length) out.push(['WATCH', ...this._watchedKeys]);

    out.push(['MULTI']);
    for (const cmd of this.pipeline) out.push(cmd.slice());
    out.push(['EXEC']);

    return out;
  }

  preview(options = {}) {
    const redact = options.redact ?? this.options.redact;

    return {
      id: this.id,
      state: this._state,
      commandCount: this.pipeline.length,
      watchedKeysCount: this._watchedKeys.length,
      keySlots: this._safeSlots(),
      routeKey: this._routeKey || this._allKeys()[0],
      commands: this.pipeline.map((cmd) => redact ? redactCommand(cmd) : cmd.slice()),
      watchedKeys: redact ? this._watchedKeys.map(() => '[redacted]') : this._watchedKeys.slice(),
      redacted: !!redact,
    };
  }

  clear() {
    this._assertMutable();
    this.pipeline.length = 0;
    return this._self();
  }

  reset() {
    this.pipeline.length = 0;
    this._watchedKeys.length = 0;
    this._keyHints = this.options.keys.slice();
    this._controlPromises.length = 0;
    this._state = TX_STATE.BUILDING;
    this._executed = false;
    this._discarded = false;
    this._failed = false;
    this._aborted = false;
    this._lastResult = undefined;
    this._lastError = null;
    this._routeKey = undefined;
    this._leaseDirty = false;
    return this._self();
  }

  clone() {
    const next = new TransactionChain(this.client, this.options);
    next.pipeline = this.pipeline.map((cmd) => cmd.slice());
    next._watchedKeys = this._watchedKeys.slice();
    next._keyHints = this._keyHints.slice();
    next._state = next._watchedKeys.length ? TX_STATE.WATCHING : TX_STATE.BUILDING;
    return next;
  }

  isEmpty() {
    return this.pipeline.length === 0;
  }

  isExecuted() {
    return this._executed;
  }

  isDiscarded() {
    return this._discarded;
  }

  isAborted() {
    return this._aborted;
  }

  state() {
    return this._state;
  }

  lastResult() {
    return this._lastResult;
  }

  lastError() {
    return this._lastError;
  }

  async exec(options = {}) {
    this._assertClient();
    this._assertNotExecutedOrDiscarded();

    const opts = {
      detailed: options.detailed ?? this.options.detailed,
      timeoutMs: options.timeoutMs ?? this.options.timeoutMs,
      signal: options.signal,
    };

    if (opts.signal?.aborted) {
      throw this._error('TX_ABORTED', 'Transaction was aborted before execution.');
    }

    if (this.pipeline.length === 0 && this._watchedKeys.length === 0) {
      this._executed = true;
      this._state = TX_STATE.EXECUTED;
      this._lastResult = [];
      return opts.detailed ? this._detailedResult({
        ok: true,
        aborted: false,
        multi: undefined,
        queued: [],
        results: [],
        durationMs: 0,
      }) : [];
    }

    if (this.options.validateClusterKeys) this.assertSameSlot();

    const startedAt = nowMs();
    const routeKey = this._routeKey || this._allKeys()[0];

    this._state = TX_STATE.EXECUTING;
    this._emit('transaction:exec:start', {
      commandCount: this.pipeline.length,
      watchedKeysCount: this._watchedKeys.length,
      keySlots: this._safeSlots(),
    });

    await this._awaitControl();

    const promises = [];
    promises.push(this._send(['MULTI'], routeKey));

    for (const cmd of this.pipeline) {
      promises.push(this._send(cmd, routeKey));
    }

    promises.push(this._send(['EXEC'], routeKey));

    const all = Promise.all(promises);
    all.catch(() => {});

    const timeout = makeTimeoutPromise(opts.timeoutMs, opts.signal, this);

    try {
      const replies = timeout
        ? await Promise.race([all, timeout.promise]).finally(timeout.cleanup)
        : await all;

      const multi = replies[0];
      const queued = replies.slice(1, -1);
      const results = replies[replies.length - 1];
      const aborted = results === null;

      this._executed = true;
      this._aborted = aborted;
      this._state = TX_STATE.EXECUTED;
      this._lastResult = results;

      this._emit(aborted ? 'transaction:exec:abort' : 'transaction:exec:success', {
        commandCount: this.pipeline.length,
        watchedKeysCount: this._watchedKeys.length,
        keySlots: this._safeSlots(),
        durationMs: formatDuration(startedAt),
        aborted,
      });

      if (opts.detailed) {
        return this._detailedResult({
          ok: !aborted,
          aborted,
          multi,
          queued,
          results,
          durationMs: formatDuration(startedAt),
        });
      }

      return results;
    } catch (err) {
      this._failed = true;
      this._state = TX_STATE.FAILED;
      this._lastError = err;
      this._leaseDirty = true;

      const wrapped = err instanceof TransactionChainError
        ? err
        : this._error('TX_EXEC_FAILED', err?.message || 'Transaction execution failed.', {
            cause: err,
          });

      this._emit('transaction:exec:error', {
        commandCount: this.pipeline.length,
        watchedKeysCount: this._watchedKeys.length,
        keySlots: this._safeSlots(),
        durationMs: formatDuration(startedAt),
        errorCode: wrapped.code,
      });

      throw wrapped;
    } finally {
      await this._releaseLease({ destroy: this._leaseDirty && this.options.destroyLeaseOnError });
    }
  }

  async discard() {
    this._assertClient();

    if (this._executed) {
      throw this._error('TX_ALREADY_EXECUTED', 'Cannot discard a transaction that has already executed.');
    }

    if (this._discarded) return 'OK';

    const routeKey = this._routeKey || this._watchedKeys[0] || this._keyHints[0];

    this.pipeline.length = 0;
    this._discarded = true;
    this._state = TX_STATE.DISCARDED;

    try {
      await this._awaitControl();

      const result = this._watchedKeys.length
        ? await this._send(['UNWATCH'], routeKey)
        : 'OK';

      this._watchedKeys.length = 0;

      this._emit('transaction:discard', {
        commandCount: 0,
        watchedKeysCount: 0,
        keySlots: [],
      });

      return result;
    } catch (err) {
      this._leaseDirty = true;
      throw this._error('TX_DISCARD_FAILED', err?.message || 'Transaction discard failed.', {
        cause: err,
      });
    } finally {
      await this._releaseLease({ destroy: this._leaseDirty && this.options.destroyLeaseOnError });
    }
  }

  async retryOnAbort(retries, fn) {
    const max = Number.isSafeInteger(Number(retries)) && Number(retries) >= 0
      ? Number(retries)
      : 0;

    let last;

    for (let attempt = 0; attempt <= max; attempt++) {
      const tx = attempt === 0 ? this : this.clone().reset();
      last = await fn(tx, attempt);

      if (tx.isExecuted()) {
        const result = tx.lastResult();
        if (result !== null) return result;
      }

      if (last !== null) return last;
    }

    return last;
  }

  _detailedResult({ ok, aborted, multi, queued, results, durationMs }) {
    return {
      ok,
      aborted,
      transactionId: this.id,
      state: this._state,
      multi,
      queued,
      results,
      commands: this.commands(),
      watchedKeysCount: this._watchedKeys.length,
      keySlots: this._safeSlots(),
      durationMs,
    };
  }

  _normalizeKeys(keys) {
    const list = keys.length === 1 && Array.isArray(keys[0]) ? keys[0] : keys;
    return list.filter((k) => k !== undefined && k !== null);
  }

  _allKeys() {
    const keys = [];

    keys.push(...this._keyHints);
    keys.push(...this._watchedKeys);

    for (const cmd of this.pipeline) {
      keys.push(...extractCommandKeys(cmd));
    }

    return unique(keys);
  }

  _resolveRouteKey(keys) {
    const list = Array.isArray(keys) ? keys : [keys];
    const routeKey = this._routeKey || list[0] || this._keyHints[0];

    if (routeKey !== undefined) this._routeKey = routeKey;

    return routeKey;
  }

  _safeSlots() {
    try {
      return unique(this._allKeys().map((key) => calculateSlot(key)));
    } catch {
      return [];
    }
  }

  async _send(args, routeKey = undefined) {
    const target = await this._getExecutionClient(routeKey);

    if (routeKey !== undefined && typeof target.sendCommandToKey === 'function') {
      return target.sendCommandToKey(routeKey, args, { dedicated: false, role: 'transaction' });
    }

    return target.sendCommand(args, { dedicated: false, role: 'transaction' });
  }

  _shouldIsolate() {
    if (!this.options.isolate) return false;
    if (!this.client || typeof this.client.acquireRole !== 'function') return false;
    if (this.client.options?.roles?.enabled === false) return false;
    return true;
  }

  async _getExecutionClient(routeKey = undefined) {
    if (this._executionClient) return this._executionClient;
    if (!this._shouldIsolate()) return this.client;

    if (!this._leasePromise) {
      this._leasePromise = Promise.resolve(this.client.acquireRole('transaction', {
        timeoutMs: this.options.acquireTimeoutMs,
        routeKey,
      })).then((lease) => {
        this._lease = lease;
        this._executionClient = lease?.client || lease?.resource;
        if (!this._executionClient) {
          throw this._error('TX_LEASE_INVALID', 'Transaction connection pool returned an invalid lease.');
        }
        this._emit('transaction:lease:acquired', {
          leaseId: lease.id,
          role: lease.role || 'transaction',
        });
        return this._executionClient;
      }).catch((error) => {
        this._leasePromise = null;
        throw this._error('TX_LEASE_ACQUIRE_FAILED', error?.message || 'Failed to acquire transaction connection.', {
          cause: error,
        });
      });
    }

    return this._leasePromise;
  }

  async _releaseLease(options = {}) {
    const lease = this._lease;
    this._lease = null;
    this._leasePromise = null;
    this._executionClient = null;
    if (!lease) return;

    if (options.destroy === true && typeof lease.markDirty === 'function') lease.markDirty();
    try {
      await lease.release({ destroy: options.destroy === true });
      this._emit('transaction:lease:released', {
        leaseId: lease.id,
        destroyed: options.destroy === true,
      });
    } catch (error) {
      this._emit('transaction:lease:error', {
        leaseId: lease.id,
        errorCode: error?.code,
      });
    }
  }

  async dispose() {
    if (!this._executed && !this._discarded && this._watchedKeys.length) {
      try { await this._send(['UNWATCH'], this._routeKey || this._watchedKeys[0]); }
      catch { this._leaseDirty = true; }
    }
    await this._releaseLease({ destroy: this._leaseDirty });
  }

  async [Symbol.asyncDispose]() {
    await this.dispose();
  }

  async _awaitControl() {
    if (!this._controlPromises.length) return [];

    const promises = this._controlPromises.slice();
    return Promise.all(promises);
  }

  _assertClient() {
    if (!this.client || typeof this.client.sendCommand !== 'function') {
      throw this._error('TX_CLIENT_MISSING_SEND_COMMAND', 'TransactionChain requires a client with sendCommand(args).');
    }
  }

  _assertMutable() {
    this._assertNotExecutedOrDiscarded();

    if (this._state === TX_STATE.EXECUTING) {
      throw this._error('TX_INVALID_STATE', 'Cannot mutate a transaction while it is executing.');
    }

    if (this._state === TX_STATE.FAILED) {
      throw this._error('TX_INVALID_STATE', 'Cannot mutate a failed transaction. Use reset() or clone().');
    }
  }

  _assertNotExecutedOrDiscarded() {
    if (this._executed) {
      throw this._error('TX_ALREADY_EXECUTED', 'Transaction has already been executed. Use clone() or reset().');
    }

    if (this._discarded) {
      throw this._error('TX_ALREADY_DISCARDED', 'Transaction has already been discarded. Use clone() or reset().');
    }
  }

  _self() {
    return this._proxy || this;
  }

  _emit(event, payload) {
    if (!this.options.observable && !this.options.observer && !this.options.events) return;

    const safePayload = {
      id: this.id,
      transactionId: this.id,
      commandCount: this.pipeline.length,
      watchedKeysCount: this._watchedKeys.length,
      keySlots: this._safeSlots(),
      ...payload,
    };

    const observer = this.options.observer;
    if (typeof observer === 'function') {
      try { observer(event, safePayload); } catch {}
    } else if (observer && typeof observer === 'object') {
      const fn = observer[event] || observer[event.replace('transaction:', '')];
      if (typeof fn === 'function') {
        try { fn(safePayload); } catch {}
      }
    }

    if (this.client && typeof this.client.listeners === 'function' && typeof this.client.emit === 'function') {
      if (this.client.listenerCount(event) > 0) {
        try { this.client.emit(event, safePayload); } catch {}
      }
    }

    const dispatcher = this.options.events;
    if (dispatcher) {
      const rawnodeEvent = `redis:${event}`;
      try {
        if (typeof dispatcher.dispatch === 'function') {
          Promise.resolve(dispatcher.dispatch(rawnodeEvent, safePayload)).catch(() => {});
        } else if (typeof dispatcher.emit === 'function') {
          dispatcher.emit(rawnodeEvent, safePayload);
        }
      } catch {}
    }
  }

  _error(code, message, extra = {}) {
    return new TransactionChainError(message, {
      code,
      transactionId: this.id,
      ...extra,
    });
  }
}
````

<!-- END CURRENT SOURCE: src/redis/skins/fluent/transaction.js -->


---

# Current Source — `src/redis/client.js`

<!-- BEGIN CURRENT SOURCE: src/redis/client.js | SHA-256: 44b51ca2da8dc45c49c7dafd7ee4b7ca15a271caba0ed4809e90966f420a3746 -->

````js
'use strict';

// src/redis/client.js

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';

import { RedisConnection } from './core/connection.js';
import {
  encodeCommandParts,
  encodePipeline,
  encodePublish,
  encodePublishBuffer,
} from './utils/encoders.js';

import { KeyMutationChain } from './skins/fluent/chain.js';
import { PubSubManager } from './core/pubsub.js';
import { CommandEnvelope } from './dispatch/CommandEnvelope.js';
import { WireReplyQueue } from './dispatch/WireReplyQueue.js';
import { ScriptManager } from './utils/scripts.js';
import { TransactionChain } from './skins/fluent/transaction.js';
import { StreamManager } from './utils/streams.js';
import { JsonStringifyPool } from './utils/json-stringify-pool.js';
import { normalizeRedisOptions } from './config/options.js';
import { CommandTicket, createTicketError } from './dispatch/CommandTicket.js';
import { ProtocolDemultiplexer } from './protocol/ProtocolDemultiplexer.js';
import { assertCommandAllowed, getCommandMetadata } from './commands/metadata.js';
import { redactRedisCommand, redactError } from './security/redaction.js';
import { RedisHealth, RedisObservability } from './observability/index.js';
import { ConnectionPool } from './pool/ConnectionPool.js';
import { RedisNamespaceClient, RedisCodecClient, codecs } from './features/codecs/index.js';
import { ClientTrackingCache } from './features/tracking/ClientTrackingCache.js';
import { FunctionManager as RedisFunctionManager } from './features/functions/FunctionManager.js';
import { RedisPrimitives } from './features/primitives/index.js';
import { EnterpriseStreams } from './features/streams/EnterpriseStreams.js';
import { installCommandMethods } from './commands/methods.js';
import { RawNodeRedisError as BaseRawNodeRedisError } from './public/errors.js';

export class RawNodeRedisError extends BaseRawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RawNodeRedisError', code: options.code || 'REDIS_CLIENT_ERROR' });
    this.pending = options.pending;
    this.retryClass = options.retryClass;
    this.ticketId = options.ticketId;
  }
}

function createClientMetrics() {
  return {
    createdAt: Date.now(),

    commandsSent: 0,
    commandsResolved: 0,
    commandsRejected: 0,
    redisErrors: 0,
    localErrors: 0,

    pending: 0,
    maxPendingSeen: 0,
    pendingUnderflows: 0,
    lateReplies: 0,
    timeouts: 0,
    aborts: 0,
    ambiguousWrites: 0,
    deniedCommands: 0,
    pushes: 0,

    pipelines: 0,
    pipelineCommands: 0,

    publishes: 0,
    publishBytes: 0,
    publisherWrites: 0,

    pubsubMessages: 0,

    jsonStringifyOffloads: 0,
    jsonStringifySyncFallbacks: 0,

    reconnects: 0,
    disconnects: 0,
    closes: 0,
    destroys: 0,

    lastError: null,
  };
}

function cloneClientMetrics(m, client) {
  return {
    status: client.status,
    ready: client.isReady(),
    commandsSent: m.commandsSent,
    commandsResolved: m.commandsResolved,
    commandsRejected: m.commandsRejected,
    redisErrors: m.redisErrors,
    localErrors: m.localErrors,
    pending: client.pendingQueue?.length || 0,
    maxPendingSeen: m.maxPendingSeen,
    pendingUnderflows: m.pendingUnderflows,
    lateReplies: m.lateReplies,
    timeouts: m.timeouts,
    aborts: m.aborts,
    ambiguousWrites: m.ambiguousWrites,
    deniedCommands: m.deniedCommands,
    pushes: m.pushes,
    pipelines: m.pipelines,
    pipelineCommands: m.pipelineCommands,
    publishes: m.publishes,
    publishBytes: m.publishBytes,
    publisherWrites: m.publisherWrites,
    pubsubMessages: m.pubsubMessages,
    jsonStringifyOffloads: m.jsonStringifyOffloads,
    jsonStringifySyncFallbacks: m.jsonStringifySyncFallbacks,
    reconnects: m.reconnects,
    disconnects: m.disconnects,
    closes: m.closes,
    destroys: m.destroys,
    uptimeMs: Date.now() - m.createdAt,
    lastError: m.lastError,
  };
}

function normalizeCommandName(args, fallback = undefined) {
  if (fallback) return String(fallback).toUpperCase();
  if (!Array.isArray(args) || args.length === 0) return undefined;
  const first = args[0];
  return Buffer.isBuffer(first) ? first.toString('utf8').toUpperCase() : String(first).toUpperCase();
}

function assertCommandArray(args) {
  if (!Array.isArray(args) || args.length === 0) {
    throw new RawNodeRedisError('Redis command must be a non-empty array.', {
      code: 'REDIS_COMMAND_INVALID',
    });
  }
}

function maybeByteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  return Buffer.byteLength(String(value));
}

function redactedCommandPreview(args) {
  return redactRedisCommand(args);
}


export class RawNodeRedis extends EventEmitter {
  constructor(options = {}) {
    super();
    options = normalizeRedisOptions(options);
    this.options = options;
    this.status = 'wait';
    this._closed = false;
    this._destroyed = false;
    this._closing = false;

    const obs = options.observability && typeof options.observability === 'object'
      ? options.observability
      : {};

    this._observable = obs.enabled === true || options.observable === true;
    this._metricsEnabled = obs.metrics !== false;
    this._redactEvents = obs.redact !== false;
    this._eventsDispatcher = obs.events || options.events || null;
    this._logger = obs.logger || options.logger || null;
    this._failFastWhenClosed = options.failFastWhenClosed !== false;

    this._metrics = createClientMetrics();
    this._observability = new RedisObservability({
      ...(options.observability || {}),
      enabled: options.observability?.metrics !== false,
    });
    this._health = new RedisHealth(this, options.health || {});
    this._rolePools = new Map();
    this._tombstoneTimer = null;
    this._tombstoneResetting = false;

    this.connection = new RedisConnection(options);



    // Optional publish-only connection (absurd throughput mode).
    // Uses CLIENT REPLY OFF (by default) to avoid reply traffic + any pendingQueue pressure.
    const pub = (options.publisher && typeof options.publisher === 'object') ? options.publisher : null;

    this._publisherEnabled = !!(pub && pub.enabled);
    this._publisherUseForPublish = !!(pub && pub.useForPublish);
    this._publisherReplyOff = pub ? (pub.replyOff !== false) : true;
    this._publisherFallbackToMain = pub ? (pub.fallbackToMain !== false) : true;
    this._publisherSetName = pub && pub.name ? String(pub.name) : '';

    this.publisher = null;


    if (this._publisherEnabled) {
      const pubOpts = { ...options };
      if (pub && pub.maxOfflineQueue != null) pubOpts.maxOfflineQueue = pub.maxOfflineQueue;

      // Publisher bootstrap is completed before the connection switches to
      // write-only drain mode. This keeps ACL/TLS/SELECT/SETNAME compatible
      // while retaining CLIENT REPLY OFF throughput after readiness.
      pubOpts.writeOnly = (pub && pub.writeOnly === false) ? false : true;
      pubOpts.clientReplyOff = this._publisherReplyOff;
      const publisherName = this._publisherSetName || pubOpts.clientName || pubOpts.name;
      pubOpts.clientName = publisherName;
      pubOpts.name = publisherName;
      pubOpts.role = 'publisher';

      this.publisher = new RedisConnection(pubOpts);

    }


    // Only commands committed to the socket stream enter this FIFO. Offline
    // commands remain in the transport admission queue and cannot steal replies.
    this.pendingQueue = new WireReplyQueue({
      nodePool: true,
      maxPoolSize: 4096,
      metrics: options.observability?.enabled === true,
    });


    this._demux = new ProtocolDemultiplexer({
      emit: (event, payload) => {
        if (event === 'push') this._metrics.pushes++;
        this._emitSafe(event, payload);
      },
      onInvalidation: (keys) => this._trackingCache?.invalidate(keys),
      onPubSub: (frame) => this.pubsub?._handlePushFrame?.(frame),
    });


    // Feature managers wrap the existing high-performance command path.
    this.scripts = new ScriptManager(
      this,
      (options.scripts && typeof options.scripts === 'object') ? options.scripts : {}
    );

    this.streams = new StreamManager(
      this,
      (options.streams && typeof options.streams === 'object') ? options.streams : {}
    );

    this.functions = new RedisFunctionManager(this, options.functions || {});
    this.primitives = new RedisPrimitives(this, options.primitives || {});
    this.enterpriseStreams = new EnterpriseStreams(this, this.streams);
    this._trackingCache = options.tracking?.enabled === true && options.tracking?.cache !== false
      ? new ClientTrackingCache(this, {
          ...(typeof options.tracking.cache === 'object' ? options.tracking.cache : {}),
          mode: options.tracking.mode,
        })
      : null;


    // Optional worker-thread JSON stringify for publishJSON() (huge payloads won’t block the event loop)
    const json = (options.json && typeof options.json === 'object') ? options.json : null;
    const js = (json && typeof json.stringify === 'object') ? json.stringify : null;

    this._jsonStringifyEnabled = !!(js && js.enabled);
    this._jsonStringifyMode = (js && js.mode) || 'auto'; // 'auto' | 'always' | 'never'

    // Auto-heuristics (cheap): decide when to offload WITHOUT actually stringifying.
    this._jsonStringifyThresholdBytes = Math.max(0, (js && js.thresholdBytes) || (64 * 1024));
    this._jsonStringifyArrayThreshold = Math.max(64, (js && js.arrayThreshold) || 4096);
    this._jsonStringifyObjectKeyThreshold = Math.max(16, (js && js.objectKeyThreshold) || 1024);

    // Pool tuning
    this._jsonStringifyWorkers = js && js.workers;
    this._jsonStringifyMaxInFlight = Math.max(128, (js && js.maxInFlight) || 4096);

  

           // 'sync' preserves behavior under pressure; 'reject' makes it “never block” (but can fail publishes).
    this._jsonStringifyOverflow = (js && js.overflow) || 'sync';

    // Worker-side serialization policy only. The pool still owns lifecycle/overflow.
    this._jsonStringifyWorkerOptions =
      (js && js.workerOptions && typeof js.workerOptions === 'object')
        ? js.workerOptions
        : ((js && js.serialization && typeof js.serialization === 'object') ? js.serialization : {});

    // Pool-side scheduling/lifecycle/backpressure options.
    // json-stringify-worker.js still owns the actual serialization policy.
    this._jsonStringifyPoolOptions = {
      workers: this._jsonStringifyWorkers,
      maxInFlight: this._jsonStringifyMaxInFlight,
      maxWorkerInFlight: js && js.maxWorkerInFlight,
      maxQueued: js && js.maxQueued,
      maxQueuedBytes: js && js.maxQueuedBytes,
      overflow: this._jsonStringifyOverflow,
      strategy: js && js.strategy,
      timeoutMs: js && js.timeoutMs,
      closeTimeoutMs: js && js.closeTimeoutMs,
      respawn: js && js.respawn,
      maxRespawnsPerWorker: js && js.maxRespawnsPerWorker,
      respawnWindowMs: js && js.respawnWindowMs,
      respawnBackoffMs: js && js.respawnBackoffMs,
      respawnBackoffMaxMs: js && js.respawnBackoffMaxMs,
      workerOptions: this._jsonStringifyWorkerOptions,
    };

    this._jsonStringifyPool = null;

    this.pubsub = new PubSubManager(options, (event, ...args) => {
      this.emit(event, ...args);
    });

    this._init();
  }
  get ready() {
    return this.isReady();
  }

  isReady() {
    return this.connection?.status === 'ready';
  }

  isConnecting() {
    return this.connection?.isConnecting?.() === true;
  }

  isClosed() {
    return this._closed === true || this._destroyed === true || this.connection?.status === 'closed';
  }

  /** Explicit connect() is useful for lazy and manually managed clients. */
  connect() {
    this._closed = false;
    this._destroyed = false;
    this._closing = false;
    this.status = 'connecting';

    this.connection.connect();

    if (this.publisher && !this.publisher.isReady?.() && !this.publisher.isConnecting?.()) {
      this.publisher.connect();
    }

    return this;
  }

  connectAsync({ timeoutMs = this.options.connectTimeout || 10_000, signal } = {}) {
    if (this.isReady()) return Promise.resolve(this);
    if (signal?.aborted) {
      return Promise.reject(new RawNodeRedisError('Redis connect aborted.', {
        code: 'REDIS_CONNECT_ABORTED',
        delivery: 'not_admitted',
      }));
    }

    this.connect();

    return new Promise((resolve, reject) => {
      let done = false;
      let timer = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('ready', onReady);
        this.off('error', onError);
        signal?.removeEventListener?.('abort', onAbort);
      };
      const finish = (handler, value) => {
        if (done) return;
        done = true;
        cleanup();
        handler(value);
      };
      const onReady = () => finish(resolve, this);
      const onError = (error) => finish(reject, error);
      const onAbort = () => finish(reject, new RawNodeRedisError('Redis connect aborted.', {
        code: 'REDIS_CONNECT_ABORTED',
        delivery: 'not_admitted',
      }));

      this.once('ready', onReady);
      this.once('error', onError);
      signal?.addEventListener?.('abort', onAbort, { once: true });

      if (timeoutMs > 0) {
        timer = setTimeout(() => finish(reject, new RawNodeRedisError(
          `Redis connect timeout after ${timeoutMs}ms.`,
          { code: 'REDIS_CONNECT_TIMEOUT', delivery: 'not_admitted' },
        )), timeoutMs);
        timer.unref?.();
      }

      if (this.isReady()) onReady();
    });
  }

  /** Start a connection-affine Redis transaction. */
  multi(options = {}) {
    return new TransactionChain(this, options);
  }

  transaction(optionsOrHandler = {}, maybeHandler = undefined) {
    if (typeof optionsOrHandler === 'function') {
      return this.withTransaction({}, async ({ tx }) => optionsOrHandler(tx));
    }
    if (typeof maybeHandler === 'function') {
      return this.withTransaction(optionsOrHandler || {}, maybeHandler);
    }
    return new TransactionChain(this, optionsOrHandler || {});
  }

  tx(optionsOrHandler = {}, maybeHandler = undefined) {
    return this.transaction(optionsOrHandler, maybeHandler);
  }

  async withTransaction(options = {}, handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('withTransaction(options, handler) expects a handler function.');
    }

    const retries = Number.isSafeInteger(Number(options.retries))
      ? Math.max(0, Number(options.retries))
      : 0;
    let lastResult;

    for (let attempt = 0; attempt <= retries; attempt++) {
      const tx = new TransactionChain(this, options);
      try {
        if (Array.isArray(options.watch) && options.watch.length > 0) {
          await tx.watchNow(...options.watch);
        }

        const result = await handler({ redis: this, tx, attempt });
        if (tx.isExecuted() || tx.isDiscarded()) lastResult = result;
        else if (result !== undefined && tx.isEmpty()) {
          await tx.discard();
          lastResult = result;
        } else {
          lastResult = await tx.exec(options);
        }
      } catch (error) {
        await tx.dispose?.().catch?.(() => {});
        throw error;
      }

      // EXEC returns null when WATCH detects a concurrent modification.
      if (lastResult !== null) return lastResult;
    }

    return lastResult;
  }

  _init() {
    this.connection.on('ready', () => {
      this.status = 'ready';
      this._emitSafe('ready', { status: this.status });
    });

    this.connection.on('reconnecting', (info) => {
      this.status = 'reconnecting';
      this._metrics.reconnects++;
      this._emitSafe('reconnecting', info);
    });

    this.connection.on('end', () => {
      this.status = 'ended';
      this._emitSafe('end');
    });

    const hardFail = (err) => {
      this._recordError(err, err?.redis ? 'redisErrors' : 'localErrors');
      this._observability.record('connection:error', { error: redactError(err) });
      if (this.listenerCount('error') > 0) this._emitSafe('error', err);
    };

    this.connection.on('error', hardFail);

    if (this.publisher) {
      this.publisher.on('ready', () => {
        this._emitSafe('publisher:ready', {
          writeOnly: !!this.publisher.writeOnly,
          replyOff: this._publisherReplyOff,
          name: this._publisherSetName || undefined,
        });
      });

      this.publisher.on('reconnecting', (info) => this._emitSafe('publisher:reconnecting', info));
      this.publisher.on('end', () => this._emitSafe('publisher:end'));
      this.publisher.on('disconnect', ({ hadError } = {}) => {
        this._emitSafe('publisher:disconnect', { hadError });
      });
      this.publisher.on('drain', () => this._emitSafe('publisher:drain'));

      this.publisher.on('error', (err) => {
        this._recordError(err, 'localErrors');
        if (this.listenerCount('publisher:error') > 0) this._emitSafe('publisher:error', err);
        else if (this.listenerCount('error') > 0) this._emitSafe('error', err);
      });

      if (this.options.autoConnect !== false && this.options.lazyConnect !== true) {
        this.publisher.connect();
      }
    }

    this.connection.on('disconnect', ({ hadError, error, status } = {}) => {
      this.status = 'disconnected';
      this._metrics.disconnects++;
      // A reconnect may land on a process that has not loaded the same Lua or
      // Redis Function state. Preserve optimistic execution while making the
      // deployment manifests honest and allowing NOSCRIPT recovery to run.
      this.scripts?.markUnloaded?.();
      this.functions?.invalidate?.();

      const err = error || Object.assign(
        new Error(`Redis connection lost${hadError ? ' (hadError=true)' : ''}`),
        { code: 'REDIS_DISCONNECT' }
      );

      this._rejectAllPending(err);
      this._emitSafe('disconnect', { hadError, status, error: err });
    });

    this.connection.on('response', (results) => {
      for (const frame of results) {
        const routed = this._demux.route(frame);
        if (routed.kind !== 'reply') continue;

        const ticket = this.pendingQueue.shift();
        if (!ticket) {
          const err = new RawNodeRedisError('Redis response received without a pending command.', {
            code: 'REDIS_RESPONSE_WITHOUT_PENDING',
            pending: this.pendingQueue.length,
          });
          this._metrics.pendingUnderflows++;
          this._recordError(err, 'localErrors');
          this._observability.metrics.inc('pending_underflows_total');
          this._observability.record('pending:underflow', { error: redactError(err) });
          this._emitSafe('pending:underflow', { error: err });
          continue;
        }

        this._metrics.pending = this.pendingQueue.length;
        this._observability.metrics.set('pending_commands', this.pendingQueue.length);
        if (this.pendingQueue.length === 0) this._emitSafe('pending:empty', { pending: 0 });

        if (routed.value instanceof Error) {
          this._metrics.commandsRejected++;
          this._metrics.redisErrors++;
          ticket.rejectWire(routed.value, { delivery: 'reply_received', ambiguous: false });
          this._observability.metrics.inc('command_errors_total', 1, { command: ticket.command || 'UNKNOWN', source: 'redis' });
          this._observability.record('command:error', { command: ticket.command, error: redactError(routed.value), durationMs: ticket.durationMs() });
        } else {
          const outcome = ticket.resolveWire(routed.value, routed.attributes);
          if (outcome.late) {
            this._metrics.lateReplies++;
            this._observability.metrics.inc('late_replies_total', 1, { command: ticket.command || 'UNKNOWN' });
            this._observability.record('command:late-reply', { command: ticket.command, durationMs: ticket.durationMs() });
          } else {
            this._metrics.commandsResolved++;
            this._observability.metrics.inc('commands_total', 1, { command: ticket.command || 'UNKNOWN', outcome: 'resolved' });
            this._observability.metrics.observe('command_duration_seconds', ticket.durationMs() / 1000, { command: ticket.command || 'UNKNOWN' });
          }
        }
        this._scheduleTombstonePressureCheck();
      }
    });

    if (this.options.autoConnect !== false && this.options.lazyConnect !== true) {
      this.connection.connect();
    }
  }

  _rejectAllPending(err) {
    const delivery = err?.delivery || 'possibly_written';
    if (err && typeof err === 'object') {
      err.delivery ??= delivery;
      err.ambiguous ??= delivery === 'possibly_written';
    }

    this.pendingQueue.rejectAll(err, delivery);
    this._clearTombstoneTimer();
    this._metrics.pending = 0;
    this._observability.metrics.set('pending_commands', 0);
    this._emitSafe('pending:empty', { pending: 0 });
  }


  _clearTombstoneTimer() {
    if (this._tombstoneTimer) clearTimeout(this._tombstoneTimer);
    this._tombstoneTimer = null;
  }

  _scheduleTombstonePressureCheck() {
    this._clearTombstoneTimer();
    const stats = this.pendingQueue.tombstoneStats();
    if (!stats.count) return stats;

    const policy = this.options.timeouts || {};
    const maxCount = Math.max(0, Number(policy.maxTombstones) || 0);
    const maxAgeMs = Math.max(0, Number(policy.maxTombstoneAgeMs) || 0);
    const overCount = maxCount > 0 && stats.count > maxCount;
    const overAge = maxAgeMs > 0 && stats.oldestAgeMs >= maxAgeMs;

    this._observability.metrics.set('tombstones', stats.count);
    this._observability.metrics.set('oldest_tombstone_age_seconds', stats.oldestAgeMs / 1000);

    if (overCount || overAge) {
      this._handleTombstonePressure({ ...stats, maxCount, maxAgeMs, overCount, overAge });
      return stats;
    }

    if (maxAgeMs > 0) {
      const remaining = Math.max(1, maxAgeMs - stats.oldestAgeMs);
      this._tombstoneTimer = setTimeout(() => this._scheduleTombstonePressureCheck(), remaining);
      this._tombstoneTimer.unref?.();
    }
    return stats;
  }

  _handleTombstonePressure(details) {
    this._observability.metrics.inc('tombstone_pressure_total');
    this._observability.record('tombstone:pressure', details);
    this._emitSafe('tombstone:pressure', details);

    if (this.options.timeouts?.disconnectOnTombstonePressure !== true || this._tombstoneResetting) return;
    this._tombstoneResetting = true;
    const error = new RawNodeRedisError('Redis command timeout tombstones exceeded the configured safety budget.', {
      code: 'REDIS_TOMBSTONE_PRESSURE',
      delivery: 'possibly_written',
      ambiguous: true,
      fatal: true,
      pending: this.pendingQueue.length,
      details,
    });

    try {
      this._rejectAllPending(error);
      this.connection.reconnect({ reason: 'tombstone-pressure' });
    } finally {
      queueMicrotask(() => { this._tombstoneResetting = false; });
    }
  }

  _recordError(err, bucket = 'localErrors') {
    if (bucket && typeof this._metrics[bucket] === 'number') {
      this._metrics[bucket]++;
    }

    this._metrics.lastError = {
      code: err?.code,
      message: err?.message || String(err),
      at: Date.now(),
    };
  }

  _emitSafe(event, payload = undefined) {
    const listeners = typeof this.rawListeners === 'function'
      ? this.rawListeners(event)
      : this.listeners(event);

    for (const listener of listeners) {
      try {
        listener.call(this, payload);
      } catch {}
    }

    if (!this._observable) return;

    const dispatcher = this._eventsDispatcher;
    if (!dispatcher) return;

    const name = `redis:${event}`;

    try {
      if (typeof dispatcher.dispatch === 'function') {
        Promise.resolve(dispatcher.dispatch(name, payload)).catch(() => {});
      } else if (typeof dispatcher.emit === 'function') {
        dispatcher.emit(name, payload);
      }
    } catch {}
  }

 

    _getJsonStringifyPool() {
    let pool = this._jsonStringifyPool;
    if (pool) return pool;

    pool = new JsonStringifyPool(this._jsonStringifyPoolOptions || {
      workers: this._jsonStringifyWorkers,
      maxInFlight: this._jsonStringifyMaxInFlight,
      overflow: this._jsonStringifyOverflow,
      workerOptions: this._jsonStringifyWorkerOptions || {},
    });

    this._jsonStringifyPool = pool;
    return pool;
  }

  _countOwnKeysUpTo(obj, limit) {
    let n = 0;
    for (const k in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, k)) {
        n++;
        if (n >= limit) return n;
      }
    }
    return n;
  }

  _shouldOffloadJsonStringify(value, thresholdBytes = this._jsonStringifyThresholdBytes) {
    const mode = this._jsonStringifyMode;
    if (mode === 'never') return false;
    if (mode === 'always') return true;

    // auto mode heuristics
    if (value == null) return false;

    const t = typeof value;

    if (t === 'string') {
      return Buffer.byteLength(value, 'utf8') >= thresholdBytes;
    }
    if (t === 'number' || t === 'boolean') return false;

    // Buffers / TypedArrays / ArrayBuffers: JSON.stringify can be massive
    if (Buffer.isBuffer(value)) {
      return value.byteLength >= thresholdBytes;
    }
    if (value instanceof ArrayBuffer) {
      return value.byteLength >= thresholdBytes;
    }
    if (ArrayBuffer.isView(value)) {
      return value.byteLength >= thresholdBytes;
    }

    if (Array.isArray(value)) {
      return value.length >= this._jsonStringifyArrayThreshold;
    }

    // Plain objects: stop counting early
    if (t === 'object') {
      return this._countOwnKeysUpTo(value, this._jsonStringifyObjectKeyThreshold) >= this._jsonStringifyObjectKeyThreshold;
    }

    // symbol/function/etc.
    return false;
  }



  _sendEncoded(parts, options = {}, meta = {}) {
    if (this._destroyed || this._closing || (this._closed && this._failFastWhenClosed)) {
      return Promise.reject(new RawNodeRedisError('Redis client is closed.', {
        code: 'REDIS_CLIENT_CLOSED',
        command: meta.command,
        pending: this.pendingQueue.length,
        delivery: 'not_admitted',
      }));
    }

    const command = meta.command || options.commandName;
    const metadata = meta.metadata || getCommandMetadata(command);
    const timeoutMs = options.timeoutMs ?? this.options.timeouts?.defaultMs ?? 0;

    const ticket = new CommandTicket({
      command,
      argsPreview: meta.argsPreview,
      metadata,
      hooks: {
        unrefTimers: this.options.unrefTimers === true,
        onTimeout: (current, error) => {
          this._metrics.timeouts++;
          if (error.ambiguous) this._metrics.ambiguousWrites++;
          this._observability.metrics.inc('timeouts_total', 1, { command: current.command || 'UNKNOWN' });
          this._observability.record('command:timeout', {
            command: current.command,
            delivery: error.delivery,
            ambiguous: error.ambiguous,
          });
          this._emitSafe('command:timeout', { command: current.command, error });
          this._scheduleTombstonePressureCheck();
        },
        onAbort: (current, error) => {
          this._metrics.aborts++;
          if (error.ambiguous) this._metrics.ambiguousWrites++;
          this._observability.metrics.inc('aborts_total', 1, { command: current.command || 'UNKNOWN' });
          this._observability.record('command:abort', {
            command: current.command,
            delivery: error.delivery,
            ambiguous: error.ambiguous,
          });
          this._emitSafe('command:abort', { command: current.command, error });
          this._scheduleTombstonePressureCheck();
        },
      },
    });

    ticket.configureTimeout(timeoutMs, options.signal, (type) => createTicketError(
      type === 'abort' ? 'Redis command aborted.' : `Redis command timed out after ${timeoutMs}ms.`,
      type === 'abort' ? 'REDIS_COMMAND_ABORTED' : 'REDIS_COMMAND_TIMEOUT',
      ticket,
    ));

    const envelope = new CommandEnvelope(parts, [ticket], {
      atomic: true,
      meta: { command, argsPreview: meta.argsPreview },
      onCommit: () => {
        this.pendingQueue.push(ticket);
        this._metrics.commandsSent++;
        this._metrics.pending = this.pendingQueue.length;
        if (this.pendingQueue.length > this._metrics.maxPendingSeen) {
          this._metrics.maxPendingSeen = this.pendingQueue.length;
        }
        this._observability.metrics.set('pending_commands', this.pendingQueue.length);
        this._observability.record('command:committed', { command, ticketId: ticket.id });
      },
      onWritten: () => ticket.written({ delivery: 'written_reply_missing' }),
      onReject: (_current, error, delivery) => {
        this._metrics.commandsRejected++;
        this._recordError(error, 'localErrors');
        this._observability.metrics.inc('command_errors_total', 1, {
          command: command || 'UNKNOWN',
          source: 'admission',
        });
        this._observability.record('command:rejected', {
          command,
          error: redactError(error),
          delivery,
        });
      },
      onExpired: () => {
        this._observability.record('command:expired-before-commit', { command, ticketId: ticket.id });
      },
    });

    this._emitSafe('command:start', {
      command,
      pending: this.pendingQueue.length,
      argsPreview: meta.argsPreview,
      ticketId: ticket.id,
    });
    this._observability.record('command:start', { command, ticketId: ticket.id });

    let receipt;
    try {
      receipt = this.connection.submit(envelope);
    } catch (error) {
      envelope.reject(new RawNodeRedisError(error?.message || 'Redis command submission failed.', {
        code: 'REDIS_COMMAND_NOT_ADMITTED',
        command,
        delivery: 'not_admitted',
        cause: error,
      }), 'not_admitted');
      return ticket.promise;
    }

    if (receipt.accepted && ticket.state === 'created') {
      ticket.admitted({ delivery: receipt.status === 'queued-offline' ? 'queued_offline' : 'admitted' });
    }

    return ticket.promise;
  }

  sendCommand(args, options = {}) {
    const command = normalizeCommandName(args, options.commandName);

    try {
      assertCommandArray(args);
      const metadata = assertCommandAllowed(args, this.options.commandPolicy || {});

      if (
        metadata.blocking &&
        this.options.roles?.enabled === true &&
        options.dedicated !== false &&
        options.role !== 'blocking'
      ) {
        return this.withRole('blocking', (client) => client.sendCommand(args, { ...options, dedicated: false, role: 'blocking' }), {
          timeoutMs: options.acquireTimeoutMs,
          signal: options.signal,
        });
      }

      let encoded;
      try {
        encoded = encodeCommandParts(args);
      } catch (err) {
        throw new RawNodeRedisError(err?.message || 'Redis command encode failed.', {
          code: 'REDIS_COMMAND_ENCODE_FAILED', command, cause: err, delivery: 'not_admitted',
        });
      }

      return this._sendEncoded(encoded, options, {
        command,
        metadata,
        argsPreview: this._redactEvents ? redactedCommandPreview(args) : args.slice(),
      });
    } catch (err) {
      if (err?.code === 'REDIS_COMMAND_DENIED') {
        this._metrics.deniedCommands++;
        this._observability.metrics.inc('denied_commands_total', 1, { command: command || 'UNKNOWN' });
        this._observability.record('command:denied', { command });
      }
      return Promise.reject(err);
    }
  }
    /**
   * Pipeline API:
   *   await redis.pipeline([['SET','a','1'], ['GET','a']]);
   *
   * Builder API:
   *   const p = redis.pipeline();
   *   p.set('a', '1').get('a');
   *   await p.exec();
   */
  pipeline(commands = undefined, options = {}) {
    if (Array.isArray(commands)) {
      return this._executePipeline(commands, options);
    }

    const client = this;
    const state = { cmds: [] };

    const builder = {
      add(cmd) {
        state.cmds.push(cmd);
        return proxy;
      },
      raw(cmd) {
        state.cmds.push(cmd);
        return proxy;
      },
      clear() {
        state.cmds.length = 0;
        return proxy;
      },
      length() {
        return state.cmds.length;
      },
      commands() {
        return state.cmds.map((cmd) => cmd.slice());
      },
      exec(execOptions = {}) {
        return client._executePipeline(state.cmds, { ...options, ...execOptions })
          .finally(() => {
            state.cmds.length = 0;
          });
      },
    };

    const proxy = new Proxy(builder, {
      get(target, prop, receiver) {
        if (prop === 'then') return undefined;
        if (prop in target) return Reflect.get(target, prop, receiver);
        if (typeof prop === 'symbol') return undefined;

        return (...args) => {
          state.cmds.push([String(prop).toUpperCase(), ...args]);
          return proxy;
        };
      },
    });

    return proxy;
  }

  _executePipeline(commands, options = {}) {
    if (!Array.isArray(commands)) {
      return Promise.reject(new RawNodeRedisError('pipeline(commands) expects an array of command arrays.', {
        code: 'REDIS_COMMAND_INVALID', command: 'PIPELINE', delivery: 'not_admitted',
      }));
    }
    if (commands.length === 0) {
      return Promise.resolve(options.detailed ? { results: [], commands: [], count: 0 } : []);
    }

    const metadata = [];
    try {
      for (const command of commands) {
        assertCommandArray(command);
        metadata.push(assertCommandAllowed(command, this.options.commandPolicy || {}));
      }
    } catch (error) {
      return Promise.reject(error);
    }

    let flatParts;
    try {
      flatParts = encodePipeline(commands);
    } catch (error) {
      return Promise.reject(new RawNodeRedisError(error?.message || 'Redis pipeline encode failed.', {
        code: 'REDIS_COMMAND_ENCODE_FAILED',
        command: 'PIPELINE',
        cause: error,
        delivery: 'not_admitted',
      }));
    }

    const timeoutMs = options.timeoutMs ?? this.options.timeouts?.defaultMs ?? 0;
    const tickets = commands.map((command, index) => {
      const name = normalizeCommandName(command);
      const ticket = new CommandTicket({
        command: name,
        argsPreview: this._redactEvents ? redactedCommandPreview(command) : command.slice(),
        metadata: metadata[index],
        hooks: {
          unrefTimers: this.options.unrefTimers === true,
          onTimeout: (current, error) => {
            this._metrics.timeouts++;
            if (error.ambiguous) this._metrics.ambiguousWrites++;
            this._observability.metrics.inc('timeouts_total', 1, { command: current.command || 'UNKNOWN' });
          },
          onAbort: (current, error) => {
            this._metrics.aborts++;
            if (error.ambiguous) this._metrics.ambiguousWrites++;
            this._observability.metrics.inc('aborts_total', 1, { command: current.command || 'UNKNOWN' });
          },
        },
      });
      ticket.configureTimeout(timeoutMs, options.signal, (type) => createTicketError(
        type === 'abort' ? 'Redis pipeline command aborted.' : `Redis pipeline command timed out after ${timeoutMs}ms.`,
        type === 'abort' ? 'REDIS_COMMAND_ABORTED' : 'REDIS_COMMAND_TIMEOUT',
        ticket,
      ));
      return ticket;
    });

    const envelope = new CommandEnvelope(flatParts, tickets, {
      atomic: true,
      meta: { command: 'PIPELINE', count: commands.length },
      onCommit: () => {
        this.pendingQueue.pushMany(tickets);
        this._metrics.commandsSent += tickets.length;
        this._metrics.pending = this.pendingQueue.length;
        if (this.pendingQueue.length > this._metrics.maxPendingSeen) {
          this._metrics.maxPendingSeen = this.pendingQueue.length;
        }
        this._observability.metrics.set('pending_commands', this.pendingQueue.length);
      },
      onWritten: () => {
        for (const ticket of tickets) ticket.written({ delivery: 'written_reply_missing' });
      },
      onReject: (_current, error, delivery) => {
        this._metrics.commandsRejected += tickets.length;
        this._observability.record('pipeline:rejected', {
          count: tickets.length,
          error: redactError(error),
          delivery,
        });
      },
      onExpired: () => this._observability.record('pipeline:expired-before-commit', { count: tickets.length }),
    });

    this._metrics.pipelines++;
    this._metrics.pipelineCommands += commands.length;
    this._observability.record('pipeline:start', { count: commands.length });

    let receipt;
    try {
      receipt = this.connection.submit(envelope);
    } catch (error) {
      envelope.reject(new RawNodeRedisError(error?.message || 'Redis pipeline submission failed.', {
        code: 'REDIS_COMMAND_NOT_ADMITTED',
        command: 'PIPELINE',
        delivery: 'not_admitted',
        cause: error,
      }), 'not_admitted');
      receipt = { accepted: false, status: 'rejected' };
    }

    if (receipt.accepted) {
      const delivery = receipt.status === 'queued-offline' ? 'queued_offline' : 'admitted';
      for (const ticket of tickets) {
        if (ticket.state === 'created') ticket.admitted({ delivery });
      }
    }

    return Promise.all(tickets.map((ticket) => ticket.promise)).then((results) => {
      this._observability.record('pipeline:success', { count: commands.length });
      if (!options.detailed) return results;
      return {
        results,
        commands: commands.map((command) => redactedCommandPreview(command)),
        count: commands.length,
      };
    });
  }

  chain(key, options = {}) {
    return new KeyMutationChain(this, key, options);
  }

  key(key, options = {}) {
    return this.chain(key, options);
  }

  forKey(key, options = {}) {
    return this.chain(key, options);
  }

   subscribe(channels, handler) {
    return this.pubsub.subscribe(channels, handler);
  }

  unsubscribe(channels) {
    return this.pubsub.unsubscribe(channels);
  }

  psubscribe(patterns, handler) {
    return this.pubsub.psubscribe(patterns, handler);
  }

  punsubscribe(patterns) {
    return this.pubsub.punsubscribe(patterns);
  }

  subscribeJSON(channels, handler) {
    return this.pubsub.subscribeJSON(channels, handler);
  }

  psubscribeJSON(patterns, handler) {
    return this.pubsub.psubscribeJSON(patterns, handler);
  }

  ssubscribe(channels, handler) {
    return this.pubsub.ssubscribe(channels, handler);
  }

  sunsubscribe(channels) {
    return this.pubsub.sunsubscribe(channels);
  }

  ssubscribeJSON(channels, handler) {
    return this.pubsub.ssubscribeJSON(channels, handler);
  }

  spublish(channel, message, options = {}) {
    return this.sendCommand(['SPUBLISH', channel, message], options);
  }



  /**
   * Fire-and-forget publish on a dedicated publisher socket.
   *
   * With CLIENT REPLY OFF this gives maximum throughput but no per-command
   * acknowledgement. Use publish() on the main connection if you need Redis'
   * subscriber-count reply.
   */
  publishFast(channel, message) {
    if (!this.publisher) {
      throw new RawNodeRedisError('publishFast() requires options.publisher.enabled = true.', {
        code: 'REDIS_PUBLISHER_NOT_READY',
        command: 'PUBLISH',
      });
    }

    const parts = Buffer.isBuffer(message)
      ? encodePublishBuffer(channel, message)
      : encodePublish(channel, message);

    const ok = this.publisher.write(parts);

    this._metrics.publisherWrites++;
    this._metrics.publishes++;
    this._metrics.publishBytes += maybeByteLength(message);

    this._emitSafe('publish', {
      channel,
      fast: true,
      bytes: maybeByteLength(message),
      backpressured: ok === false,
    });

    return ok;
  }

  publish(channel, message) {
    if (this._publisherUseForPublish && this.publisher) {
      try {
        this.publishFast(channel, message);
        return Promise.resolve(-1);
      } catch (err) {
        if (!this._publisherFallbackToMain) return Promise.reject(err);
      }
    }

    let parts;
    try {
      parts = Buffer.isBuffer(message)
        ? encodePublishBuffer(channel, message)
        : encodePublish(channel, message);
    } catch (err) {
      return Promise.reject(new RawNodeRedisError(err?.message || 'Redis publish encode failed.', {
        code: 'REDIS_COMMAND_ENCODE_FAILED',
        command: 'PUBLISH',
        cause: err,
      }));
    }

    this._metrics.publishes++;
    this._metrics.publishBytes += maybeByteLength(message);

    return this._sendEncoded(parts, {}, {
      command: 'PUBLISH',
      argsPreview: ['PUBLISH', channel, '[redacted]'],
    });
  }

  publishBuffer(channel, buffer) {
    if (!Buffer.isBuffer(buffer)) {
      return Promise.reject(new RawNodeRedisError('publishBuffer(channel, buffer) expects a Buffer.', {
        code: 'REDIS_COMMAND_INVALID',
        command: 'PUBLISH',
      }));
    }

    return this.publish(channel, buffer);
  }

  /**
   * Fastest path: you already have JSON as a string or UTF-8 Buffer.
   * Zero stringify work. Zero worker overhead.
   */
  publishJSONRaw(channel, json) {
    return this.publish(channel, json);
  }


  /**
   * JSON publish with optional worker-thread stringify for huge payloads.
   *
   * Enable via:
   *   createClient({ json: { stringify: { enabled: true, ... } } })
   *
   * Per-call override:
   *   publishJSON('ch', obj, { offload: true })  // force worker
   *   publishJSON('ch', obj, { offload: false }) // force main thread
   */
  async publishJSON(channel, value, opts = {}) {
    const {
      disableOffload = false,
      thresholdBytes = this._jsonStringifyThresholdBytes,
      offload,
      timeoutMs,
      signal,
      workerOptions,
    } = opts || {};

    const stringifySync = () => {
      const out = JSON.stringify(value);
      // Preserve the historical RawNode behavior for undefined payloads.
      return out === undefined ? 'undefined' : out;
    };

    if (!this._jsonStringifyEnabled || disableOffload || offload === false) {
      this._metrics.jsonStringifySyncFallbacks++;
      return this.publish(channel, stringifySync());
    }

    const shouldOffload = offload === true || this._shouldOffloadJsonStringify(value, thresholdBytes);
    if (!shouldOffload) {
      this._metrics.jsonStringifySyncFallbacks++;
      return this.publish(channel, stringifySync());
    }

    this._metrics.jsonStringifyOffloads++;
    this._emitSafe('json:stringify:offload', { channel, thresholdBytes });

    try {
      const buffer = await this._getJsonStringifyPool().stringifyToBuffer(value, channel, {
        timeoutMs,
        signal,
        workerOptions,
      });
      return this.publish(channel, buffer);
    } catch (error) {
      // `reject` is the strict non-blocking policy. The compatibility policy
      // falls back to the main thread when the worker pool is saturated.
      if (this._jsonStringifyOverflow === 'reject') throw error;
      this._metrics.jsonStringifySyncFallbacks++;
      return this.publish(channel, stringifySync());
    }
  }

  duplicate(overrides = {}) {
    const roles = { ...(this.options.roles || {}), enabled: false };
    const publisher = { ...(this.options.publisher || {}), enabled: false };
    const options = {
      ...this.options,
      ...overrides,
      roles,
      publisher,
      autoConnect: overrides.autoConnect ?? false,
      lazyConnect: overrides.lazyConnect ?? true,
      name: overrides.name || this.options.name,
    };
    return new this.constructor(options);
  }

  _poolFor(role, overrides = {}) {
    const key = String(role || 'general');
    let pool = this._rolePools.get(key);
    if (pool) return pool;

    const roleOptions = {
      min: 0,
      max: key === 'blocking' ? 16 : (key === 'transaction' ? 8 : 2),
      acquireTimeoutMs: 5_000,
      idleTimeoutMs: 30_000,
      ...(this.options.roles?.[key] || {}),
      ...overrides,
    };

    pool = new ConnectionPool({
      ...roleOptions,
      name: key,
      factory: async () => {
        const duplicate = this.duplicate({
          autoConnect: false,
          lazyConnect: true,
          name: this.options.name ? `${this.options.name}:${key}` : undefined,
          publisher: { enabled: false },
          roles: { enabled: false },
        });
        await duplicate.connectAsync({ timeoutMs: roleOptions.connectTimeoutMs || this.options.connectTimeout });
        return duplicate;
      },
    });

    pool.on('error', (error) => this._emitSafe('pool:error', { role: key, error }));
    this._rolePools.set(key, pool);
    return pool;
  }

  acquireRole(role, options = {}) {
    return this._poolFor(role, options.pool).acquire(options);
  }

  withRole(role, handler, options = {}) {
    if (typeof handler !== 'function') throw new TypeError('withRole(role, handler) expects a function.');
    return this._poolFor(role, options.pool).withResource((client, lease) => handler(client, lease), options);
  }

  blockingClient(options = {}) { return this.acquireRole('blocking', options); }
  transactionClient(options = {}) { return this.acquireRole('transaction', options); }
  monitorClient(options = {}) { return this.acquireRole('monitor', options); }
  publisherClient(options = {}) { return this.duplicate({ ...options, publisher: { enabled: true, useForPublish: true } }); }
  subscriberClient(options = {}) { return this.duplicate({ ...options, publisher: { enabled: false } }); }

  namespace(prefix, options = {}) { return new RedisNamespaceClient(this, prefix, options); }
  withCodec(codec = codecs.json()) { return new RedisCodecClient(this, codec); }
  trackingCache(options = {}) {
    if (!this._trackingCache) this._trackingCache = new ClientTrackingCache(this, {
      mode: this.options.tracking?.mode,
      ...(typeof this.options.tracking?.cache === 'object' ? this.options.tracking.cache : {}),
      ...options,
    });
    return this._trackingCache;
  }
  lock(name) { return this.primitives.lock(name); }
  rateLimit(name, options = {}) { return this.primitives.rateLimit(name, options); }
  idempotent(name, ttlMs, handler) { return this.primitives.idempotent(name, ttlMs, handler); }

  sendCommandToKey(_key, args, options = {}) { return this.sendCommand(args, options); }
  async forEachNode(fn) { return [await fn(this)]; }

  capabilities() {
    return {
      standalone: true,
      cluster: false,
      sentinel: false,
      protocol: this.options.protocol,
      resp3: this.options.protocol === 3,
      tls: !!this.options.tls,
      acl: !!this.options.username || !!this.options.password,
      clientTracking: this.options.protocol === 3 && this.options.tracking?.enabled === true,
      functions: true,
      streams: true,
      scripting: true,
      pubsub: true,
      shardedPubSub: this.options.protocol === 3,
      rolePools: true,
    };
  }

  pressure() {
    const pools = {};
    for (const [role, pool] of this._rolePools) pools[role] = pool.snapshot();
    return {
      pendingCommands: this.pendingQueue.length,
      connection: this.connection?.pressure?.(),
      publisher: this.publisher?.pressure?.(),
      pools,
      jsonStringify: this._jsonStringifyPool?.snapshot?.() || null,
      pubsub: this.pubsub?.pressure?.() || null,
      streams: this.streams?.snapshot?.() || null,
    };
  }

  async drain({ timeoutMs = this.options.gracefulShutdown?.timeoutMs || 15_000, signal } = {}) {
    await this.connection?.drain?.({ timeoutMs, signal });
    if (this.pendingQueue.length === 0) return true;
    return new Promise((resolve, reject) => {
      let timer = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('pending:empty', onEmpty);
        this.off('disconnect', onDisconnect);
        signal?.removeEventListener?.('abort', onAbort);
      };
      const onEmpty = () => { cleanup(); resolve(true); };
      const onDisconnect = ({ error } = {}) => { cleanup(); reject(error || new RawNodeRedisError('Redis disconnected while draining.', { code: 'REDIS_DRAIN_DISCONNECT' })); };
      const onAbort = () => { cleanup(); reject(new RawNodeRedisError('Redis drain aborted.', { code: 'REDIS_DRAIN_ABORTED' })); };
      this.on('pending:empty', onEmpty);
      this.on('disconnect', onDisconnect);
      signal?.addEventListener?.('abort', onAbort, { once: true });
      if (timeoutMs > 0) {
        timer = setTimeout(() => { cleanup(); reject(new RawNodeRedisError(`Redis drain timed out after ${timeoutMs}ms.`, { code: 'REDIS_DRAIN_TIMEOUT', pending: this.pendingQueue.length })); }, timeoutMs);
        timer.unref?.();
      }
      if (this.pendingQueue.length === 0) onEmpty();
    });
  }

  runWithContext(context, handler) { return this._observability.run(context, handler); }
  diagnostics() {
    return {
      recent: (limit) => this._observability.flight.recent(limit),
      snapshot: () => this._observability.snapshot(),
      clear: () => this._observability.flight.clear(),
    };
  }
  prometheus() { return this._observability.prometheus(); }

  async _closeJsonStringifyPool(timeoutMs = 1000) {
    if (!this._jsonStringifyPool) return;

    try {
      if (typeof this._jsonStringifyPool.close === 'function') {
        await this._jsonStringifyPool.close({ timeoutMs });
      } else {
        this._jsonStringifyPool.destroy();
      }
    } catch {
      try { this._jsonStringifyPool.destroy(); } catch {}
    }

    this._jsonStringifyPool = null;
  }

  async close(options = {}) {
    if (this._closing || this._closed) return;

    const timeoutMs = Number(options.timeoutMs || this.options.gracefulShutdown?.timeoutMs || 5_000);
    const graceful = options.drain ?? this.options.gracefulShutdown?.enabled === true;

    try {
      if (this.streams && typeof this.streams.stopAll === 'function') {
        await this.streams.stopAll({ timeoutMs }).catch(() => {});
      }

      this._closing = true;
      this.status = 'closing';

      if (graceful) {
        try { await this.drain({ timeoutMs, signal: options.signal }); }
        catch (error) {
          this._observability.record('close:drain-failed', { error: redactError(error), pending: this.pendingQueue.length });
          this._rejectAllPending(new RawNodeRedisError('Redis client closing before all replies completed.', {
            code: 'REDIS_CLIENT_CLOSED', fatal: true, delivery: 'possibly_written', ambiguous: true, cause: error,
          }));
        }
      } else {
        this._rejectAllPending(new RawNodeRedisError('Redis client closing.', {
          code: 'REDIS_CLIENT_CLOSED', fatal: true, delivery: 'possibly_written', ambiguous: true,
        }));
      }

      if (this.pubsub && typeof this.pubsub.close === 'function') await this.pubsub.close({ timeoutMs }).catch(() => this.pubsub.disconnect());
      else this.pubsub?.disconnect?.();

      await Promise.allSettled(Array.from(this._rolePools.values(), (pool) => pool.close({ force: !graceful })));
      this._rolePools.clear();
      this._trackingCache?.close?.();
      this._trackingCache = null;
      this.functions?.close?.();
      await this._closeJsonStringifyPool(timeoutMs);

      if (this.publisher) {
        if (typeof this.publisher.close === 'function') await this.publisher.close({ timeoutMs, drain: graceful }).catch(() => this.publisher.disconnect());
        else this.publisher.disconnect();
        this.publisher = null;
      }

      if (typeof this.connection.close === 'function') await this.connection.close({ timeoutMs, drain: false }).catch(() => this.connection.disconnect());
      else this.connection.disconnect();

      this._metrics.closes++;
      this._closed = true;
      this.status = 'closed';
      this._observability.record('client:close', { graceful });
      this._emitSafe('close', { status: this.status, graceful });
    } finally {
      this._closing = false;
    }
  }

  async quit() {
    if (this._closed || this._destroyed) return;

    try {
      if (this.isReady()) {
        await this.sendCommand(['QUIT']).catch((err) => {
          throw new RawNodeRedisError(err?.message || 'Redis QUIT failed.', {
            code: 'REDIS_QUIT_FAILED',
            cause: err,
          });
        });
      }
    } finally {
      await this.close({ timeoutMs: 1000 });
    }
  }

  disconnect() {
    this._closed = true;
    this.status = 'closed';

    this._rejectAllPending(new RawNodeRedisError('Redis client disconnected.', {
      code: 'REDIS_CLIENT_CLOSED', fatal: true, delivery: 'possibly_written', ambiguous: true,
    }));

    for (const pool of this._rolePools.values()) void pool.close({ force: true }).catch(() => {});
    this._rolePools.clear();
    this._trackingCache?.close?.();
    this._trackingCache = null;
    this.functions?.close?.();

    try { this.publisher?.disconnect?.(); } catch {}
    this.publisher = null;
    try { this.pubsub?.disconnect?.(); } catch {}
    try { this.connection?.disconnect?.(); } catch {}
    try { this._jsonStringifyPool?.destroy?.(); } catch {}
    this._jsonStringifyPool = null;

    this._observability.record('client:disconnect', { hard: true });
    this._emitSafe('close', { status: this.status, hard: true });
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this._metrics.destroys++;
    this.disconnect();
  }

  metrics() {
    return {
      ...cloneClientMetrics(this._metrics, this),
      enterprise: this._observability.metrics.snapshot(),
    };
  }

  resetMetrics() {
    this._metrics = createClientMetrics();
    return this;
  }

  snapshot() {
    const pools = {};
    for (const [role, pool] of this._rolePools) pools[role] = pool.snapshot();
    return {
      status: this.status,
      ready: this.isReady(),
      connecting: this.isConnecting(),
      closed: this.isClosed(),
      pending: this.pendingQueue.length,
      capabilities: this.capabilities(),
      pressure: this.pressure(),
      publisher: {
        enabled: this._publisherEnabled,
        active: !!this.publisher,
        useForPublish: this._publisherUseForPublish,
        replyOff: this._publisherReplyOff,
      },
      jsonStringify: {
        enabled: this._jsonStringifyEnabled,
        mode: this._jsonStringifyMode,
        pool: this._jsonStringifyPool?.snapshot?.() || null,
      },
      connection: this.connection?.snapshot?.() || { status: this.connection?.status },
      pubsub: this.pubsub?.snapshot?.() || {
        activeChannels: this.pubsub?.activeChannels?.size,
        activePatterns: this.pubsub?.activePatterns?.size,
      },
      streams: this.streams?.snapshot?.() || null,
      functions: this.functions?.snapshot?.() || null,
      trackingCache: this._trackingCache?.snapshot?.() || null,
      pools,
      protocol: this._demux?.snapshot?.(),
      metrics: this.metrics(),
    };
  }

  health() {
    const pending = this.pendingQueue.length;
    const pendingLimit = Number(this.options.health?.maxPendingCommands || 10_000);
    let status = 'ok';

    if (this._destroyed) status = 'destroyed';
    else if (this._closed) status = 'closed';
    else if (!this.isReady()) status = 'not_ready';
    else if (pending > pendingLimit) status = 'pressure';

    const pools = {};
    for (const [role, pool] of this._rolePools) pools[role] = pool.health();

    return {
      status,
      // Preserve the historical string fields and expose richer probe objects
      // additively for orchestrators and dependency health endpoints.
      liveness: this._destroyed ? 'failed' : 'ok',
      readiness: this.isReady() ? 'ready' : 'not_ready',
      probes: this._health?.snapshot?.() || null,
      ready: this.isReady(),
      pending,
      pressure: this.pressure(),
      publisherReady: !!this.publisher && this.publisher.status === 'ready',
      connection: this.connection?.health?.(),
      pools,
      jsonStringify: this._jsonStringifyPool?.health?.(),
      pubsub: this.pubsub?.health?.(),
      trackingCache: this._trackingCache?.snapshot?.(),
      lastError: this._metrics.lastError,
    };
  }

}


// Generated once at module load; ordinary commands avoid per-call Proxy overhead.
installCommandMethods(RawNodeRedis);


export default RawNodeRedis;
````

<!-- END CURRENT SOURCE: src/redis/client.js -->


---

# Current Source — `src/redis/config/options.js`

<!-- BEGIN CURRENT SOURCE: src/redis/config/options.js | SHA-256: 79dd49ef3261b6a118a66b99e8a0e2e24fb19d39e664414f34292f55d09959a5 -->

````js
'use strict';
// src/redis/config/options.js
import { isIP } from 'node:net';
import { RedisConfigurationError } from '../public/errors.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);

const COMPAT_PROFILE = Object.freeze({
  profile: 'compat',
  protocol: 2,
  failFastWhenClosed: true,
  commandPolicy: { mode: 'compat', dangerous: 'allow', unknownClusterKeys: 'fallback' },
  roles: { enabled: false },
  timeouts: {
    defaultMs: 0,
    maxTombstones: 10_000,
    maxTombstoneAgeMs: 60_000,
    disconnectOnTombstonePressure: false,
  },
  observability: {
    enabled: false,
    metrics: true,
    historyLimit: 512,
    slowCommandMs: 100,
    prometheusPrefix: 'rawnode_redis',
  },
  gracefulShutdown: { enabled: false, timeoutMs: 5_000 },
  security: { redact: true, requireTlsForPassword: false },
  bootstrap: { hello: false, setInfo: false, ignoreUnsupported: true },
});

const ENTERPRISE_PROFILE = Object.freeze({
  profile: 'enterprise',
  protocol: 2,
  failFastWhenClosed: true,
  commandPolicy: { mode: 'strict', dangerous: 'deny', unknownClusterKeys: 'reject' },
  roles: {
    enabled: true,
    transaction: { min: 0, max: 8, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 2_048 },
    blocking: { min: 0, max: 16, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 4_096 },
    monitor: { min: 0, max: 1, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 32 },
    topology: { min: 0, max: 2, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 128 },
  },
  timeouts: {
    defaultMs: 5_000,
    maxTombstones: 10_000,
    maxTombstoneAgeMs: 60_000,
    disconnectOnTombstonePressure: true,
  },
  observability: {
    enabled: true,
    metrics: true,
    historyLimit: 2_048,
    slowCommandMs: 50,
    prometheusPrefix: 'rawnode_redis',
  },
  gracefulShutdown: { enabled: true, timeoutMs: 15_000 },
  security: { redact: true, requireTlsForPassword: false },
  bootstrap: { hello: false, setInfo: true, ignoreUnsupported: true },
});

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function deepMerge(...sources) {
  const out = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value)) {
        out[key] = deepMerge(isPlainObject(out[key]) ? out[key] : {}, value);
      } else if (Array.isArray(value)) {
        out[key] = value.slice();
      } else {
        out[key] = value;
      }
    }
  }
  return out;
}

function decode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function normalizeProtocol(value, fallback = 2) {
  if (value === 'RESP3' || value === 'resp3' || Number(value) === 3) return 3;
  if (value === 'RESP2' || value === 'resp2' || Number(value) === 2) return 2;
  return fallback;
}

function normalizeDb(pathname, fallback = 0) {
  if (!pathname || pathname === '/') return fallback;
  const raw = pathname.replace(/^\/+/, '').split('/')[0];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

function normalizeHost(value, fallback = '127.0.0.1') {
  const host = String(value || fallback).trim();
  if (host.startsWith('[') && host.endsWith(']')) return host.slice(1, -1);
  return host || fallback;
}

export function parseRedisEndpoint(input, defaults = {}) {
  if (!input) return { ...defaults };

  if (typeof input === 'object' && !(input instanceof URL)) {
    return { ...defaults, ...input };
  }

  const raw = input instanceof URL ? input.href : String(input).trim();
  if (!raw) return { ...defaults };

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    if (raw.startsWith('/')) return { ...defaults, path: raw };

    const bracket = /^\[([^\]]+)\](?::(\d+))?$/.exec(raw);
    if (bracket) {
      return { ...defaults, host: bracket[1], port: Number(bracket[2] || defaults.port || 6379) };
    }

    const lastColon = raw.lastIndexOf(':');
    if (lastColon > 0 && raw.indexOf(':') === lastColon) {
      const host = raw.slice(0, lastColon);
      const port = Number(raw.slice(lastColon + 1));
      return { ...defaults, host, port: Number.isFinite(port) ? port : (defaults.port || 6379) };
    }

    return { ...defaults, host: raw };
  }

  const url = new URL(raw);
  if (!['redis:', 'rediss:', 'redis+unix:'].includes(url.protocol)) {
    throw new RedisConfigurationError(`Unsupported Redis URL protocol: ${url.protocol}`, {
      code: 'REDIS_URL_PROTOCOL_UNSUPPORTED',
    });
  }

  const out = { ...defaults, url: raw };
  if (url.protocol === 'redis+unix:') {
    out.path = decode(url.pathname);
  } else {
    out.host = normalizeHost(url.hostname, defaults.host || '127.0.0.1');
    out.port = url.port ? Number(url.port) : (defaults.port || 6379);
    out.database = normalizeDb(url.pathname, defaults.database);
  }

  if (url.username) out.username = decode(url.username);
  if (url.password) out.password = decode(url.password);

  if (url.protocol === 'rediss:') {
    out.tls = isPlainObject(defaults.tls) ? { ...defaults.tls, enabled: true } : { enabled: true };
  }

  for (const [key, value] of url.searchParams) {
    switch (key.toLowerCase()) {
      case 'protocol': out.protocol = normalizeProtocol(value, out.protocol || 2); break;
      case 'family': out.family = Number(value) || undefined; break;
      case 'connecttimeout': out.connectTimeout = Number(value); break;
      case 'sockettimeout': out.socketTimeout = Number(value); break;
      case 'name': out.name = value; break;
      case 'db': out.database = Math.max(0, Number(value) || 0); break;
      default: break;
    }
  }

  return out;
}

function normalizeTls(tls, host) {
  if (tls === true) return { enabled: true, servername: isIP(host) ? undefined : host };
  if (!tls || tls === false) return null;
  const out = { ...tls, enabled: tls.enabled !== false };
  if (out.enabled && out.servername === undefined && host && !isIP(host)) out.servername = host;
  return out.enabled ? out : null;
}

function normalizeBoolean(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(value, fallback, min = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= min ? Math.floor(n) : fallback;
}

function normalizePublisher(source = {}) {
  if (source === true) return { enabled: true, replyOff: true, writeOnly: true };
  if (!isPlainObject(source)) return { enabled: false };
  return {
    ...source,
    enabled: source.enabled === true,
    replyOff: source.replyOff !== false,
    writeOnly: source.writeOnly !== false,
    fallbackToMain: source.fallbackToMain !== false,
    useForPublish: source.useForPublish === true,
  };
}

export function normalizeRedisOptions(input = {}) {
  const source = typeof input === 'string' || input instanceof URL
    ? { url: input }
    : deepMerge(input || {});

  const profileName = String(source.profile || 'compat').toLowerCase();
  const profile = profileName === 'enterprise' ? ENTERPRISE_PROFILE : COMPAT_PROFILE;
  const fromUrl = source.url ? parseRedisEndpoint(source.url) : {};
  const options = deepMerge(profile, fromUrl, source);

  options.profile = profileName === 'enterprise' ? 'enterprise' : 'compat';
  options.driver = String(options.driver || 'standalone').toLowerCase();
  options.protocol = normalizeProtocol(options.protocol, profile.protocol);
  options.host = normalizeHost(options.host, '127.0.0.1');
  options.port = int(options.port, 6379, 1);
  options.database = Number.isInteger(Number(options.database ?? options.db))
    ? Math.max(0, Number(options.database ?? options.db))
    : 0;
  options.db = options.database;
  options.username = options.username != null ? String(options.username) : undefined;
  options.password = options.password != null ? String(options.password) : undefined;
  options.name = options.name || options.clientName || undefined;
  options.tls = normalizeTls(options.tls, options.host);
  options.autoConnect = options.autoConnect !== false;
  options.lazyConnect = options.lazyConnect === true;
  options.observable = options.observable === true || options.observability?.enabled === true;
  options.failFastWhenClosed = options.failFastWhenClosed !== false;
  options.security = deepMerge(profile.security || {}, options.security || {});
  options.commandPolicy = deepMerge(profile.commandPolicy || {}, options.commandPolicy || {});
  options.roles = deepMerge(profile.roles || {}, options.roles || {});
  options.timeouts = deepMerge(profile.timeouts || {}, options.timeouts || {});
  if (source.commandTimeout != null || source.commandTimeoutMs != null) {
    options.timeouts.defaultMs = int(source.commandTimeout ?? source.commandTimeoutMs, options.timeouts.defaultMs, 0);
  }
  options.observability = deepMerge(profile.observability || {}, options.observability || {});
  options.gracefulShutdown = deepMerge(profile.gracefulShutdown || {}, options.gracefulShutdown || {});
  options.clientInfo = deepMerge({ libraryName: 'rawnode', libraryVersion: '2.0.0-enterprise' }, options.clientInfo || {});
  options.bootstrap = deepMerge(profile.bootstrap || {}, options.bootstrap || {});
  options.bootstrap.hello = options.bootstrap.hello === true || options.protocol === 3;
  options.publisher = normalizePublisher(options.publisher);
  options.pubsub = deepMerge({ poolSize: 1, returnBuffers: undefined, maxHandlerConcurrency: 64, maxBacklog: 10_000 }, options.pubsub || {});
  options.parserOptions = deepMerge(options.parserOptions || options.parser || {}, {
    protocol: options.protocol === 3 ? 'RESP3' : 'RESP2',
  });
  options.maxOfflineQueue = int(options.maxOfflineQueue, 1_000, 0);
  options.maxOfflineQueueBytes = int(options.maxOfflineQueueBytes, 64 * 1024 * 1024, 0);
  options.maxPendingCommands = int(options.maxPendingCommands, 0, 0);
  options.tracking = deepMerge({ enabled: false, mode: 'optin', noloop: true, cache: { maxEntries: 10_000, maxBytes: 64 * 1024 * 1024 } }, options.tracking || {});
  options.health = deepMerge({ maxPendingCommands: options.maxPendingCommands || 10_000, maxTopologyAgeMs: 90_000 }, options.health || {});
  options.unrefTimers = normalizeBoolean(options.unrefTimers, options.profile === 'enterprise');

  if (options.security.requireTlsForPassword && options.password && !options.tls && !options.path) {
    throw new RedisConfigurationError('Redis password authentication requires TLS under the active security policy.', {
      code: 'REDIS_TLS_REQUIRED',
    });
  }

  return options;
}

export function validateRedisOptions(input = {}) {
  const errors = [];
  let options;

  try {
    options = normalizeRedisOptions(input);
  } catch (error) {
    return {
      ok: false,
      errors: [{ code: error.code || 'REDIS_CONFIG_INVALID', message: error.message }],
      options: null,
    };
  }

  if (!options.path && !options.host) errors.push({ code: 'REDIS_HOST_REQUIRED', message: 'Redis host is required.' });
  if (!options.path && (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535)) {
    errors.push({ code: 'REDIS_PORT_INVALID', message: 'Redis port must be between 1 and 65535.' });
  }
  if (![2, 3].includes(options.protocol)) errors.push({ code: 'REDIS_PROTOCOL_INVALID', message: 'Redis protocol must be RESP2 or RESP3.' });
  if (options.database < 0) errors.push({ code: 'REDIS_DATABASE_INVALID', message: 'Redis database must be non-negative.' });
  if (!['error', 'drop-oldest', 'drop-newest'].includes(options.offlineQueueStrategy || 'error')) {
    errors.push({ code: 'REDIS_OFFLINE_STRATEGY_INVALID', message: 'offlineQueueStrategy must be error, drop-oldest, or drop-newest.' });
  }

  return { ok: errors.length === 0, errors, options };
}

export function safeRedisOptions(input = {}) {
  const options = normalizeRedisOptions(input);
  const out = deepMerge(options);

  if (out.password) out.password = '[redacted]';
  if (out.url) out.url = '[redacted-url]';
  if (out.tls?.key) out.tls.key = '[redacted]';
  if (out.tls?.pfx) out.tls.pfx = '[redacted]';
  if (out.sentinel?.password) out.sentinel.password = '[redacted]';
  if (out.sentinel?.tls?.key) out.sentinel.tls.key = '[redacted]';

  return out;
}

export { COMPAT_PROFILE, ENTERPRISE_PROFILE };


export function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || value instanceof ArrayBuffer || seen.has(value)) return value;
  seen.add(value);
  for (const item of Object.values(value)) deepFreeze(item, seen);
  return Object.freeze(value);
}

export class RedisConfiguration {
  constructor(input = {}) {
    this.value = deepFreeze(normalizeRedisOptions(input));
  }

  get profile() { return this.value.profile; }
  get driver() { return this.value.driver; }
  get endpoint() {
    return Object.freeze({
      host: this.value.host,
      port: this.value.port,
      path: this.value.path,
      tls: !!this.value.tls,
      database: this.value.database,
    });
  }
  safe() { return deepFreeze(safeRedisOptions(this.value)); }
  toJSON() { return this.safe(); }
  static validate(input) { return validateRedisOptions(input); }
}

export default RedisConfiguration;
````

<!-- END CURRENT SOURCE: src/redis/config/options.js -->


---

# Current Source — `src/redis/utils/crc16.js`

<!-- BEGIN CURRENT SOURCE: src/redis/utils/crc16.js | SHA-256: 3d4bffbc0ea70c5f6f48937ec2e506581fcfdf494250cac4e491124ad0f5ff1f -->

````js
'use strict';

// src/redis/utils/crc16.js

import { Buffer } from 'node:buffer';

export const REDIS_CLUSTER_SLOTS = 16384;
export const REDIS_CLUSTER_SLOT_MASK = 0x3fff;
export const REDIS_CLUSTER_CRC16_POLYNOMIAL = 0x1021;
export const REDIS_CLUSTER_CRC16_ALGORITHM = 'CRC16/XMODEM';

const DEFAULT_OPTIONS = Object.freeze({
  strictTypes: false,
  maxKeyBytes: 512 * 1024 * 1024,
  encoding: 'utf8',
});

const LEFT_BRACE = 123;  // {
const RIGHT_BRACE = 125; // }

const TABLE = new Uint16Array(256);

(function generateTable() {
  for (let i = 0; i < 256; i++) {
    let crc = i << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) !== 0
        ? (crc << 1) ^ REDIS_CLUSTER_CRC16_POLYNOMIAL
        : (crc << 1);
    }
    TABLE[i] = crc & 0xffff;
  }
})();

export class RedisSlotError extends TypeError {
  constructor(message, options = {}) {
    super(message);
    this.name = 'RedisSlotError';
    this.code = options.code || 'REDIS_SLOT_INVALID_KEY';
    this.keyType = options.keyType;
    this.keyBytes = options.keyBytes;
    this.limit = options.limit;
    this.slot = options.slot;
    this.expectedSlot = options.expectedSlot;
    this.actualSlot = options.actualSlot;
    this.keyIndex = options.keyIndex;
    this.detail = options.detail;
  }
}

function normalizeOptions(options = undefined) {
  if (!options) return DEFAULT_OPTIONS;

  return {
    strictTypes: options.strictTypes === true,
    maxKeyBytes: Number.isFinite(Number(options.maxKeyBytes)) && Number(options.maxKeyBytes) >= 0
      ? Math.floor(Number(options.maxKeyBytes))
      : DEFAULT_OPTIONS.maxKeyBytes,
    encoding: typeof options.encoding === 'string' ? options.encoding : DEFAULT_OPTIONS.encoding,
  };
}

function keyTypeOf(key) {
  if (key === null) return 'null';
  if (key === undefined) return 'undefined';
  if (Buffer.isBuffer(key)) return 'buffer';
  if (key instanceof ArrayBuffer) return 'arraybuffer';
  if (ArrayBuffer.isView(key)) return key.constructor?.name || 'typedarray';
  return typeof key;
}

function assertKeySize(buf, options, keyType) {
  if (options.maxKeyBytes > 0 && buf.length > options.maxKeyBytes) {
    throw new RedisSlotError(`Redis key exceeds maxKeyBytes (${buf.length} > ${options.maxKeyBytes}).`, {
      code: 'REDIS_SLOT_KEY_TOO_LARGE',
      keyType,
      keyBytes: buf.length,
      limit: options.maxKeyBytes,
    });
  }
}

function toKeyBuffer(key, options = undefined) {
  const opts = normalizeOptions(options);
  const keyType = keyTypeOf(key);

  if (Buffer.isBuffer(key)) {
    assertKeySize(key, opts, keyType);
    return key;
  }

  if (typeof key === 'string') {
    const buf = Buffer.from(key, opts.encoding);
    assertKeySize(buf, opts, keyType);
    return buf;
  }

  if (key instanceof ArrayBuffer) {
    const buf = Buffer.from(key);
    assertKeySize(buf, opts, keyType);
    return buf;
  }

  if (ArrayBuffer.isView(key)) {
    const buf = Buffer.from(key.buffer, key.byteOffset, key.byteLength);
    assertKeySize(buf, opts, keyType);
    return buf;
  }

  if (opts.strictTypes) {
    throw new RedisSlotError(`Unsupported Redis key type in strict mode: ${keyType}.`, {
      code: 'REDIS_SLOT_UNSUPPORTED_KEY_TYPE',
      keyType,
    });
  }

  // Backward-compatible permissive mode:
  // Redis keys are bytes, but legacy callers may pass numbers/null/etc.
  // We intentionally route them through String(...) instead of letting
  // Buffer.from(undefined/null/symbol) throw surprising native errors.
  let text;
  try {
    text = String(key);
  } catch (err) {
    throw new RedisSlotError('Unable to convert Redis key to bytes.', {
      code: 'REDIS_SLOT_INVALID_KEY',
      keyType,
      detail: err?.message || String(err),
    });
  }

  const buf = Buffer.from(text, opts.encoding);
  assertKeySize(buf, opts, keyType);
  return buf;
}

function crc16Buffer(buf) {
  let crc = 0x0000;

  for (let i = 0; i < buf.length; i++) {
    crc = ((crc << 8) ^ TABLE[((crc >> 8) ^ buf[i]) & 0xff]) & 0xffff;
  }

  return crc;
}

function hashTagRange(buf) {
  let start = -1;

  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === LEFT_BRACE) {
      start = i;
      break;
    }
  }

  if (start === -1) {
    return { start: -1, end: -1, valid: false };
  }

  for (let i = start + 1; i < buf.length; i++) {
    if (buf[i] === RIGHT_BRACE) {
      // Redis Cluster rule:
      // Empty hash tags are ignored and the full key is hashed.
      if (i === start + 1) {
        return { start, end: i, valid: false };
      }
      return { start, end: i, valid: true };
    }
  }

  return { start, end: -1, valid: false };
}

/**
 * Calculates the CRC16/XMODEM checksum of a Redis key or byte view.
 *
 * @param {string|Buffer|Uint8Array|ArrayBuffer|DataView|unknown} key
 * @param {object} [options]
 * @returns {number}
 */
export function crc16(key, options = undefined) {
  return crc16Buffer(toKeyBuffer(key, options));
}

/**
 * Returns the byte range Redis Cluster will hash.
 *
 * This returns a Buffer view. For Buffer and typed-array inputs this avoids
 * copying the key bytes. For string inputs the string must first be encoded.
 *
 * @param {string|Buffer|Uint8Array|ArrayBuffer|DataView|unknown} key
 * @param {object} [options]
 * @returns {Buffer}
 */
export function keyHashBytes(key, options = undefined) {
  const buf = toKeyBuffer(key, options);
  const tag = hashTagRange(buf);

  if (tag.valid) return buf.subarray(tag.start + 1, tag.end);
  return buf;
}

/**
 * Extracts the valid Redis Cluster hash tag as bytes, or null if no valid
 * non-empty hash tag exists.
 *
 * @param {string|Buffer|Uint8Array|ArrayBuffer|DataView|unknown} key
 * @param {object} [options]
 * @returns {Buffer|null}
 */
export function extractHashTag(key, options = undefined) {
  const buf = toKeyBuffer(key, options);
  const tag = hashTagRange(buf);

  if (!tag.valid) return null;
  return buf.subarray(tag.start + 1, tag.end);
}

/**
 * Calculates the Redis Cluster slot for a key.
 *
 * @param {string|Buffer|Uint8Array|ArrayBuffer|DataView|unknown} key
 * @param {object} [options]
 * @returns {number}
 */
export function calculateSlot(key, options = undefined) {
  const bytes = keyHashBytes(key, options);
  return crc16Buffer(bytes) & REDIS_CLUSTER_SLOT_MASK;
}

/**
 * Calculates slots for a list of keys.
 *
 * @param {Array<unknown>} keys
 * @param {object} [options]
 * @returns {number[]}
 */
export function calculateSlots(keys, options = undefined) {
  if (!Array.isArray(keys)) {
    throw new RedisSlotError('calculateSlots(keys) expects an array.', {
      code: 'REDIS_SLOT_INVALID_KEY',
      keyType: keyTypeOf(keys),
    });
  }

  const out = new Array(keys.length);
  for (let i = 0; i < keys.length; i++) {
    out[i] = calculateSlot(keys[i], options);
  }
  return out;
}

/**
 * Returns true when all keys hash to the same Redis Cluster slot.
 *
 * Empty arrays return false because they cannot be routed.
 *
 * @param {Array<unknown>} keys
 * @param {object} [options]
 * @returns {boolean}
 */
export function sameSlot(keys, options = undefined) {
  if (!Array.isArray(keys) || keys.length === 0) return false;
  if (keys.length === 1) return true;

  const first = calculateSlot(keys[0], options);
  for (let i = 1; i < keys.length; i++) {
    if (calculateSlot(keys[i], options) !== first) return false;
  }

  return true;
}

/**
 * Asserts all keys belong to the same slot and returns that slot.
 *
 * @param {Array<unknown>} keys
 * @param {object} [options]
 * @returns {number}
 */
export function assertSameSlot(keys, options = undefined) {
  if (!Array.isArray(keys) || keys.length === 0) {
    throw new RedisSlotError('At least one Redis key is required for slot validation.', {
      code: 'REDIS_SLOT_EMPTY_KEYS',
      keyType: keyTypeOf(keys),
    });
  }

  const first = calculateSlot(keys[0], options);

  for (let i = 1; i < keys.length; i++) {
    const actual = calculateSlot(keys[i], options);
    if (actual !== first) {
      throw new RedisSlotError('Redis Cluster keys do not hash to the same slot.', {
        code: 'REDIS_SLOT_CROSS_SLOT',
        expectedSlot: first,
        actualSlot: actual,
        keyIndex: i,
        detail: {
          firstKey: keys[0],
          conflictingKey: keys[i],
        },
      });
    }
  }

  return first;
}

/**
 * Groups keys by Redis Cluster slot.
 *
 * @param {Array<unknown>} keys
 * @param {object} [options]
 * @returns {Map<number, unknown[]>}
 */
export function groupBySlot(keys, options = undefined) {
  if (!Array.isArray(keys)) {
    throw new RedisSlotError('groupBySlot(keys) expects an array.', {
      code: 'REDIS_SLOT_INVALID_KEY',
      keyType: keyTypeOf(keys),
    });
  }

  const grouped = new Map();

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const slot = calculateSlot(key, options);
    const list = grouped.get(slot);

    if (list) list.push(key);
    else grouped.set(slot, [key]);
  }

  return grouped;
}

export function isValidSlot(slot) {
  return Number.isInteger(slot) && slot >= 0 && slot < REDIS_CLUSTER_SLOTS;
}

export function slotRange(slot) {
  if (!isValidSlot(slot)) {
    throw new RedisSlotError(`Invalid Redis Cluster slot: ${slot}.`, {
      code: 'REDIS_SLOT_INVALID_KEY',
      slot,
    });
  }

  return { start: slot, end: slot };
}

/**
 * Opt-in diagnostic helper. This intentionally allocates an object, and is not
 * used by calculateSlot().
 *
 * @param {unknown} key
 * @param {object} [options]
 * @returns {object}
 */
export function slotInfo(key, options = undefined) {
  const opts = normalizeOptions(options);
  const buf = toKeyBuffer(key, opts);
  const tag = hashTagRange(buf);
  const hashBytes = tag.valid ? buf.subarray(tag.start + 1, tag.end) : buf;
  const crc = crc16Buffer(hashBytes);
  const slot = crc & REDIS_CLUSTER_SLOT_MASK;

  return {
    key,
    slot,
    crc,
    hasHashTag: tag.valid,
    tag: tag.valid ? hashBytes.toString(opts.encoding) : null,
    tagStart: tag.valid ? tag.start : -1,
    tagEnd: tag.valid ? tag.end : -1,
    keyBytes: buf.length,
    hashBytes: hashBytes.length,
  };
}

export function crc16Contract() {
  return Object.freeze({
    polynomial: '0x1021',
    polynomialValue: REDIS_CLUSTER_CRC16_POLYNOMIAL,
    slots: REDIS_CLUSTER_SLOTS,
    slotMask: REDIS_CLUSTER_SLOT_MASK,
    algorithm: REDIS_CLUSTER_CRC16_ALGORITHM,
    knownVectors: Object.freeze({
      crc16_123456789: 0x31c3,
      sameHashTagUser1000: Object.freeze([
        '{user1000}.following',
        '{user1000}.followers',
      ]),
      wholeKeyEmptyTag: 'foo{}{bar}',
      nestedLookingTagHashes: Object.freeze({
        key: 'foo{{bar}}zap',
        tag: '{bar',
      }),
      firstValidTagWins: Object.freeze({
        key: 'foo{bar}{zap}',
        tag: 'bar',
      }),
    }),
  });
}
````

<!-- END CURRENT SOURCE: src/redis/utils/crc16.js -->


---

# Current Source — `src/redis/pool/ConnectionPool.js`

<!-- BEGIN CURRENT SOURCE: src/redis/pool/ConnectionPool.js | SHA-256: d7acb88787e9e45b055266be2f6787dda4b40df9d4eb2ff221db2c0fce43f373 -->

````js
'use strict';
// src/redis/pool/ConnectionPool.js
import { EventEmitter } from 'node:events';
import { RedisPoolError } from '../public/errors.js';

let NEXT_LEASE_ID = 0;

function unref(timer) {
  if (timer && typeof timer.unref === 'function') timer.unref();
}

export class ConnectionLease {
  constructor(pool, resource, options = {}) {
    this.id = ++NEXT_LEASE_ID;
    this.pool = pool;
    this.resource = resource;
    this.role = options.role || pool.name;
    this.acquiredAt = Date.now();
    this.releasedAt = 0;
    this.released = false;
    this.dirty = false;
  }

  get client() {
    return this.resource;
  }

  markDirty() {
    this.dirty = true;
    return this;
  }

  async release(options = {}) {
    if (this.released) return;
    this.released = true;
    this.releasedAt = Date.now();
    await this.pool.release(this.resource, { destroy: options.destroy === true || this.dirty });
  }

  async [Symbol.asyncDispose]() {
    await this.release();
  }
}

export class ConnectionPool extends EventEmitter {
  constructor(options = {}) {
    super();
    if (typeof options.factory !== 'function') throw new TypeError('ConnectionPool requires a factory function.');

    this.name = options.name || 'connection';
    this.factory = options.factory;
    this.destroyer = typeof options.destroyer === 'function' ? options.destroyer : async (resource) => {
      if (typeof resource?.close === 'function') await resource.close().catch(() => resource.disconnect?.());
      else resource?.disconnect?.();
    };
    this.validator = typeof options.validator === 'function'
      ? options.validator
      : (resource) => resource?.isReady?.() === true || resource?.ready === true;

    this.min = Math.max(0, Number(options.min || 0));
    this.max = Math.max(this.min || 1, Number(options.max || 8));
    this.acquireTimeoutMs = Math.max(0, Number(options.acquireTimeoutMs || 5_000));
    this.idleTimeoutMs = Math.max(0, Number(options.idleTimeoutMs || 30_000));
    this.maxWaiters = Math.max(0, Number(options.maxWaiters || 2_048));

    this.idle = [];
    this.active = new Set();
    this.waiters = [];
    this.creating = 0;
    this.closed = false;
    this.stats = {
      created: 0,
      destroyed: 0,
      acquired: 0,
      released: 0,
      timeouts: 0,
      aborted: 0,
      validationFailures: 0,
      maxActive: 0,
      maxWaiters: 0,
    };

    this._sweepTimer = null;
    if (this.idleTimeoutMs > 0) {
      this._sweepTimer = setInterval(() => this._sweep().catch(() => {}), Math.min(this.idleTimeoutMs, 10_000));
      unref(this._sweepTimer);
    }

    if (this.min > 0) queueMicrotask(() => this._warm().catch((error) => this.emit('error', error)));
  }

  get size() {
    return this.idle.length + this.active.size + this.creating;
  }

  async acquire(options = {}) {
    if (this.closed) throw new RedisPoolError(`Redis ${this.name} pool is closed.`, { code: 'REDIS_POOL_CLOSED' });
    const signal = options.signal;
    if (signal?.aborted) throw new RedisPoolError(`Redis ${this.name} pool acquisition was aborted.`, { code: 'REDIS_POOL_ABORTED' });

    while (this.idle.length) {
      const entry = this.idle.pop();
      if (this.validator(entry.resource)) return this._lease(entry.resource);
      this.stats.validationFailures++;
      await this._destroy(entry.resource);
    }

    if (this.size < this.max) {
      const resource = await this._create();
      return this._lease(resource);
    }

    if (this.waiters.length >= this.maxWaiters) {
      throw new RedisPoolError(`Redis ${this.name} pool waiter limit exceeded.`, {
        code: 'REDIS_POOL_WAITERS_EXCEEDED',
        details: { maxWaiters: this.maxWaiters },
      });
    }

    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, timer: null, signal, abortHandler: null, createdAt: Date.now() };
      const timeoutMs = Number(options.timeoutMs ?? this.acquireTimeoutMs);
      const cleanup = () => {
        if (waiter.timer) clearTimeout(waiter.timer);
        if (signal && waiter.abortHandler) signal.removeEventListener('abort', waiter.abortHandler);
      };
      waiter.cleanup = cleanup;

      if (timeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          const index = this.waiters.indexOf(waiter);
          if (index !== -1) this.waiters.splice(index, 1);
          cleanup();
          this.stats.timeouts++;
          reject(new RedisPoolError(`Redis ${this.name} pool acquisition timed out after ${timeoutMs}ms.`, {
            code: 'REDIS_POOL_ACQUIRE_TIMEOUT',
          }));
        }, timeoutMs);
        unref(waiter.timer);
      }

      if (signal) {
        waiter.abortHandler = () => {
          const index = this.waiters.indexOf(waiter);
          if (index !== -1) this.waiters.splice(index, 1);
          cleanup();
          this.stats.aborted++;
          reject(new RedisPoolError(`Redis ${this.name} pool acquisition was aborted.`, {
            code: 'REDIS_POOL_ABORTED',
          }));
        };
        signal.addEventListener('abort', waiter.abortHandler, { once: true });
      }

      this.waiters.push(waiter);
      if (this.waiters.length > this.stats.maxWaiters) this.stats.maxWaiters = this.waiters.length;
    });
  }

  async release(resource, options = {}) {
    if (!resource || !this.active.has(resource)) return false;
    this.active.delete(resource);
    this.stats.released++;

    if (this.closed || options.destroy === true || !this.validator(resource)) {
      await this._destroy(resource);
      await this._serveWaiters();
      return true;
    }

    const waiter = this.waiters.shift();
    if (waiter) {
      waiter.cleanup?.();
      const lease = this._lease(resource);
      waiter.resolve(lease);
      return true;
    }

    this.idle.push({ resource, lastUsedAt: Date.now() });
    return true;
  }

  async withResource(handler, options = {}) {
    if (typeof handler !== 'function') throw new TypeError('ConnectionPool.withResource(handler) requires a function.');
    const lease = await this.acquire(options);
    try {
      return await handler(lease.resource, lease);
    } catch (error) {
      if (options.destroyOnError === true) lease.markDirty();
      throw error;
    } finally {
      await lease.release();
    }
  }

  async close(options = {}) {
    if (this.closed) return;
    this.closed = true;
    if (this._sweepTimer) clearInterval(this._sweepTimer);
    this._sweepTimer = null;

    const error = new RedisPoolError(`Redis ${this.name} pool closed.`, { code: 'REDIS_POOL_CLOSED' });
    for (const waiter of this.waiters.splice(0)) {
      waiter.cleanup?.();
      waiter.reject(error);
    }

    const resources = [...this.idle.map((entry) => entry.resource), ...this.active];
    this.idle.length = 0;
    this.active.clear();
    const concurrency = Math.max(1, Number(options.concurrency || 8));
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, resources.length || 1) }, async () => {
      while (cursor < resources.length) {
        const resource = resources[cursor++];
        await this._destroy(resource);
      }
    }));
  }

  snapshot() {
    return {
      name: this.name,
      closed: this.closed,
      min: this.min,
      max: this.max,
      size: this.size,
      idle: this.idle.length,
      active: this.active.size,
      creating: this.creating,
      waiters: this.waiters.length,
      stats: { ...this.stats },
    };
  }

  health() {
    const pressure = this.max > 0 ? this.active.size / this.max : 0;
    return {
      status: this.closed ? 'closed' : (pressure >= 1 || this.waiters.length > 0 ? 'pressure' : 'ok'),
      pressure,
      ...this.snapshot(),
    };
  }

  _lease(resource) {
    this.active.add(resource);
    this.stats.acquired++;
    if (this.active.size > this.stats.maxActive) this.stats.maxActive = this.active.size;
    return new ConnectionLease(this, resource, { role: this.name });
  }

  async _create() {
    this.creating++;
    try {
      const resource = await this.factory();
      this.stats.created++;
      this.emit('create', resource);
      return resource;
    } catch (error) {
      throw new RedisPoolError(`Failed to create Redis ${this.name} pool resource: ${error?.message || error}`, {
        code: 'REDIS_POOL_CREATE_FAILED',
        cause: error,
      });
    } finally {
      this.creating--;
    }
  }

  async _destroy(resource) {
    try { await this.destroyer(resource); }
    finally {
      this.stats.destroyed++;
      this.emit('destroy', resource);
    }
  }

  async _serveWaiters() {
    while (this.waiters.length && !this.closed && this.size < this.max) {
      const waiter = this.waiters.shift();
      waiter.cleanup?.();
      try {
        const resource = await this._create();
        waiter.resolve(this._lease(resource));
      } catch (error) {
        waiter.reject(error);
      }
    }
  }

  async _warm() {
    while (!this.closed && this.size < this.min) {
      const resource = await this._create();
      this.idle.push({ resource, lastUsedAt: Date.now() });
    }
  }

  async _sweep() {
    if (this.closed || this.idleTimeoutMs <= 0) return;
    const cutoff = Date.now() - this.idleTimeoutMs;
    const keep = [];
    const destroy = [];
    for (const entry of this.idle) {
      if (this.size - destroy.length <= this.min || entry.lastUsedAt > cutoff) keep.push(entry);
      else destroy.push(entry.resource);
    }
    this.idle = keep;
    for (const resource of destroy) await this._destroy(resource);
    await this._warm();
  }
}

export default ConnectionPool;
````

<!-- END CURRENT SOURCE: src/redis/pool/ConnectionPool.js -->


---

# Current Source — `src/redis/skins/cluster/index.js`

<!-- BEGIN CURRENT SOURCE: src/redis/skins/cluster/index.js | SHA-256: baf17164e69cb5d7a767f913d837b8a28fca43daf152a297d61bb8d2624f60ca -->

````js
'use strict';

// src/redis/skins/cluster/index.js

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';
import { calculateSlot } from '../../utils/crc16.js';
import { getCommandKeys, getCommandSlot } from '../../utils/keyspec.js';
import { getCommandMetadata, canRetryAfter } from '../../commands/metadata.js';
import { installCommandMethods } from '../../commands/methods.js';
import { RedisTopologyError, RawNodeRedisError, wrapRedisError } from '../../public/errors.js';
import { ClusterTopology } from '../../topology/ClusterTopology.js';
import { ClusterNodeRegistry } from '../../topology/ClusterNodeRegistry.js';
import { endpointId, mapEndpoint, parseRedirection } from '../../topology/Endpoint.js';
import { ScriptManager } from '../../utils/scripts.js';
import { StreamManager } from '../../utils/streams.js';
import { FunctionManager } from '../../features/functions/FunctionManager.js';
import { RedisPrimitives } from '../../features/primitives/index.js';
import { EnterpriseStreams } from '../../features/streams/EnterpriseStreams.js';
import { RedisNamespaceClient, RedisCodecClient, codecs } from '../../features/codecs/index.js';
import { TransactionChain } from '../fluent/transaction.js';
import { RedisObservability } from '../../observability/index.js';

const TRANSIENT = /^(?:TRYAGAIN|CLUSTERDOWN|LOADING|READONLY)\b/i;

function text(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

function sleep(ms, signal) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const error = new Error('Redis Cluster retry was aborted.');
      error.code = 'REDIS_COMMAND_ABORTED';
      reject(error);
      return;
    }
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
    if (signal) {
      const abort = () => {
        clearTimeout(timer);
        const error = new Error('Redis Cluster retry was aborted.');
        error.code = 'REDIS_COMMAND_ABORTED';
        reject(error);
      };
      signal.addEventListener('abort', abort, { once: true });
    }
  });
}

function normalizeNodes(input) {
  const list = Array.isArray(input) ? input : [input];
  return list.filter(Boolean).map((node) => {
    if (typeof node === 'string') {
      const index = node.lastIndexOf(':');
      return index > 0 && node.indexOf(':') === index
        ? { host: node.slice(0, index), port: Number(node.slice(index + 1)) || 6379 }
        : { host: node, port: 6379 };
    }
    return { host: node.host || node.hostname, port: Number(node.port) || 6379 };
  }).filter((node) => node.host);
}

function aggregateSubscription(factory) {
  let handles = [];
  let closed = false;
  const readyPromise = Promise.resolve().then(factory).then(async (created) => {
    handles = Array.isArray(created) ? created : [created];
    await Promise.all(handles.filter(Boolean).map((handle) => handle.ready?.() || undefined));
    return callable;
  });
  const callable = async () => callable.unsubscribe();
  callable.ready = () => readyPromise;
  callable.pause = () => { for (const handle of handles) handle?.pause?.(); return callable; };
  callable.resume = () => { for (const handle of handles) handle?.resume?.(); return callable; };
  callable.unsubscribe = async () => {
    if (closed) return false;
    closed = true;
    const current = await readyPromise.then(() => handles, () => handles);
    await Promise.allSettled(current.map((handle) => handle?.unsubscribe?.() || handle?.()));
    return true;
  };
  callable.close = callable.unsubscribe;
  callable[Symbol.asyncDispose] = callable.unsubscribe;
  return callable;
}

export class RedisCluster extends EventEmitter {
  constructor(startupNodes, options = {}) {
    super();
    this.startupNodes = normalizeNodes(startupNodes);
    if (!this.startupNodes.length) throw new RedisTopologyError('Redis Cluster requires at least one startup node.', { code: 'REDIS_CLUSTER_SEEDS_REQUIRED' });

    this.options = {
      maxRedirects: 8,
      maxTransientRetries: 3,
      retryDelayMs: 25,
      retryDelayMaxMs: 500,
      topologyRefreshIntervalMs: 30_000,
      requireFullCoverage: true,
      preferClusterShards: true,
      readPolicy: 'master',
      unknownClusterKeys: options.commandPolicy?.unknownClusterKeys || 'fallback',
      ...options,
    };
    this.options.cluster = { ...(options.cluster || {}) };
    for (const key of ['maxRedirects', 'maxTransientRetries', 'retryDelayMs', 'retryDelayMaxMs', 'topologyRefreshIntervalMs', 'requireFullCoverage', 'preferClusterShards', 'readPolicy', 'unknownClusterKeys']) {
      if (this.options.cluster[key] !== undefined) this.options[key] = this.options.cluster[key];
    }

    this.status = 'wait';
    this.ready = false;
    this.topology = null;
    this.registry = new ClusterNodeRegistry({
      ...options,
      clientOptions: { ...options, driver: 'standalone' },
      mapEndpoint: options.mapEndpoint || options.cluster?.mapEndpoint,
    });
    this.nodes = this.registry.clients; // compatibility
    this.slots = new Array(16_384).fill(null); // compatibility client pointers
    this._connectPromise = null;
    this._refreshPromise = null;
    this._refreshTimer = null;
    this._roundRobin = 0;
    this._closed = false;
    this._observability = new RedisObservability({
      ...(options.observability || {}),
      enabled: options.observability?.enabled !== false,
    });
    this._metrics = {
      commands: 0,
      errors: 0,
      moved: 0,
      ask: 0,
      transientRetries: 0,
      topologyRefreshes: 0,
      topologyFailures: 0,
      pipelines: 0,
      scatteredCommands: 0,
    };

    this.scripts = new ScriptManager(this, options.scripts || {});
    this.streams = new StreamManager(this, options.streams || {});
    this.functions = new FunctionManager(this, options.functions || {});
    this.primitives = new RedisPrimitives(this, options.primitives || {});
    this.enterpriseStreams = new EnterpriseStreams(this, this.streams);

    this._forwardRegistryEvents();
    if (options.autoConnect !== false && options.lazyConnect !== true) {
      queueMicrotask(() => this.connect().catch((error) => this._emitError(error)));
    }
  }

  get connection() { return null; }
  get protocol() { return this.options.protocol || 2; }
  isReady() { return this.ready && this.status === 'ready'; }
  isConnecting() { return this.status === 'connecting' || this.status === 'refreshing'; }
  isClosed() { return this._closed || this.status === 'closed'; }

  async connect() {
    if (this.isReady()) return this;
    if (this._connectPromise) return this._connectPromise;
    this._closed = false;
    this.status = 'connecting';
    this._connectPromise = this._connectFromSeeds().finally(() => { this._connectPromise = null; });
    return this._connectPromise;
  }

  connectAsync() { return this.connect(); }

  async _connectFromSeeds() {
    const errors = [];
    for (const seed of this.startupNodes) {
      let client;
      try {
        client = await this.registry.getByEndpoint(seed, { role: 'topology' });
        await this.refreshTopology({ client, reason: 'startup', force: true });
        this.ready = true;
        this.status = 'ready';
        this._scheduleRefresh();
        this.emit('ready', { topology: this.topology.snapshot() });
        return this;
      } catch (error) {
        errors.push({ seed: endpointId(seed), error: error?.message || String(error) });
        this.emit('seed:error', { seed, error });
      }
    }
    this.status = 'closed';
    throw new RedisTopologyError('Could not connect to any Redis Cluster startup node.', {
      code: 'REDIS_CLUSTER_SEEDS_UNREACHABLE',
      details: errors,
    });
  }

  async refreshTopology(options = {}) {
    if (this._refreshPromise && !options.force) return this._refreshPromise;
    const task = this._doRefresh(options);
    const wrapped = task.finally(() => {
      if (this._refreshPromise === wrapped) this._refreshPromise = null;
    });
    this._refreshPromise = wrapped;
    return wrapped;
  }

  async _doRefresh(options = {}) {
    const previousStatus = this.status;
    if (this.ready) this.status = 'refreshing';
    const startedAt = Date.now();
    try {
      const client = options.client || await this._coordinatorClient();
      const generation = (this.topology?.generation || 0) + 1;
      let topology;
      let shardsError;

      if (this.options.preferClusterShards !== false) {
        try {
          const reply = await client.sendCommand(['CLUSTER', 'SHARDS'], { dedicated: false });
          topology = ClusterTopology.fromShards(reply, {
            generation,
            mapEndpoint: this.registry.mapEndpoint,
            requireFullCoverage: this.options.requireFullCoverage === true,
          });
        } catch (error) {
          shardsError = error;
        }
      }

      if (!topology) {
        const reply = await client.sendCommand(['CLUSTER', 'SLOTS'], { dedicated: false });
        topology = ClusterTopology.fromSlots(reply, {
          generation,
          mapEndpoint: this.registry.mapEndpoint,
          requireFullCoverage: this.options.requireFullCoverage === true,
        });
      }

      if (this.topology?.complete && !topology.complete && this.options.allowTopologyRegression !== true) {
        throw new RedisTopologyError('Refusing to replace a complete Redis Cluster topology with an incomplete snapshot.', {
          code: 'REDIS_CLUSTER_TOPOLOGY_REGRESSION',
          details: { previous: this.topology.snapshot(), incoming: topology.snapshot() },
        });
      }

      this.topology = topology;
      this._rebuildCompatibilitySlots();
      this.scripts?.markUnloaded?.();
      this.functions?.invalidate?.();
      this._metrics.topologyRefreshes++;
      this._observability.metrics.inc('topology_refresh_total', 1, { outcome: 'success' });
      this._observability.metrics.observe('topology_refresh_seconds', (Date.now() - startedAt) / 1000);
      this._observability.record('cluster:topology', { reason: options.reason, topology: topology.snapshot(), shardsError: shardsError?.message });
      this.emit('topology', topology.snapshot());
      if (this.ready) this.status = 'ready';
      return topology;
    } catch (error) {
      this._metrics.topologyFailures++;
      this._observability.metrics.inc('topology_refresh_total', 1, { outcome: 'error' });
      this._observability.record('cluster:topology-error', { reason: options.reason, error: error?.message });
      if (this.ready) this.status = previousStatus === 'refreshing' ? 'ready' : previousStatus;
      throw error;
    }
  }

  async sendCommand(args, options = {}) {
    if (!Array.isArray(args) || !args.length) throw new TypeError('Redis Cluster command must be a non-empty array.');
    if (!this.isReady()) await this.connect();
    const metadata = getCommandMetadata(args);
    const explicitKey = options.routeBy ?? options.routeKey;
    const slot = explicitKey !== undefined
      ? calculateSlot(explicitKey)
      : getCommandSlot(args, { unknown: options.unknownClusterKeys || this.options.unknownClusterKeys });
    return this._executeRouted(args, slot, metadata, options);
  }

  async sendCommandToKey(key, args, options = {}) {
    if (!this.isReady()) await this.connect();
    return this._executeRouted(args, calculateSlot(key), getCommandMetadata(args), { ...options, routeBy: key });
  }

  async _executeRouted(args, initialSlot, metadata, options = {}) {
    const command = text(args[0]).toUpperCase();
    const history = [];
    let slot = initialSlot;
    let forcedEndpoint = null;
    let ask = false;
    let transientAttempt = 0;
    const maxRedirects = Number(options.maxRedirects ?? this.options.maxRedirects);

    for (let attempt = 0; attempt <= maxRedirects; attempt++) {
      let node;
      let client;
      try {
        if (forcedEndpoint) {
          node = { id: endpointId(forcedEndpoint), endpoint: forcedEndpoint, role: 'master' };
          client = await this.registry.get(node);
        } else {
          node = this._selectNode(slot, metadata, options);
          client = await this.registry.get(node, { readOnly: node.role === 'replica' });
        }

        history.push({ attempt, slot, node: endpointId(node.endpoint), ask, at: Date.now() });
        this._metrics.commands++;

        let result;
        if (ask) {
          result = await client.withRole('transaction', async (exclusive) => {
            await exclusive.sendCommand(['ASKING'], { dedicated: false, role: 'transaction' });
            return exclusive.sendCommand(args, { ...options, dedicated: false, role: 'transaction' });
          }, { signal: options.signal, timeoutMs: options.acquireTimeoutMs, destroyOnError: true });
        } else {
          result = await client.sendCommand(args, { ...options, dedicated: options.dedicated });
        }

        this._observability.metrics.inc('commands_total', 1, { command, outcome: 'resolved' });
        return result;
      } catch (error) {
        const redirect = parseRedirection(error?.message);
        if (redirect) {
          slot = redirect.slot;
          forcedEndpoint = mapEndpoint(redirect.endpoint, this.registry.mapEndpoint, { slot, redirect: redirect.type });
          ask = redirect.type === 'ASK';
          if (ask) {
            this._metrics.ask++;
            this._observability.metrics.inc('ask_total');
          } else {
            this._metrics.moved++;
            this._observability.metrics.inc('moved_total');
            this._applyMoved(slot, forcedEndpoint);
            queueMicrotask(() => this.refreshTopology({ reason: 'MOVED' }).catch((refreshError) => this.emit('topology:error', refreshError)));
          }
          history[history.length - 1].result = redirect.type;
          continue;
        }

        const message = String(error?.message || error);
        const transient = TRANSIENT.exec(message);
        const retryable = transient && transientAttempt < Number(this.options.maxTransientRetries) && canRetryAfter(error, metadata);
        if (retryable) {
          transientAttempt++;
          this._metrics.transientRetries++;
          history[history.length - 1].result = transient[0].toUpperCase();
          if (/READONLY|CLUSTERDOWN/i.test(transient[0])) {
            await this.refreshTopology({ reason: transient[0] }).catch(() => {});
          }
          const delay = Math.min(Number(this.options.retryDelayMaxMs), Number(this.options.retryDelayMs) * (2 ** (transientAttempt - 1)));
          await sleep(delay, options.signal);
          forcedEndpoint = null;
          ask = false;
          continue;
        }

        this._metrics.errors++;
        const wrapped = wrapRedisError(error, { command, slot, node: node?.endpoint ? endpointId(node.endpoint) : undefined });
        wrapped.routeHistory = history;
        wrapped.retryable = false;
        this._observability.metrics.inc('command_errors_total', 1, { command });
        this._observability.record('cluster:command-error', { command, slot, routeHistory: history, error: wrapped.message });
        throw wrapped;
      }
    }

    throw new RedisTopologyError(`Redis Cluster redirect limit exceeded for ${command}.`, {
      code: 'REDIS_CLUSTER_REDIRECT_LIMIT',
      command,
      slot,
      routeHistory: history,
    });
  }

  _selectNode(slot, metadata, options = {}) {
    if (!this.topology) throw new RedisTopologyError('Redis Cluster topology is not loaded.', { code: 'REDIS_CLUSTER_TOPOLOGY_MISSING' });
    if (slot === undefined) {
      const masters = this.topology.masters();
      if (!masters.length) throw new RedisTopologyError('Redis Cluster has no known master nodes.', { code: 'REDIS_CLUSTER_MASTER_MISSING' });
      return masters[this._roundRobin++ % masters.length];
    }

    const route = this.topology.route(slot);
    if (!route) throw new RedisTopologyError(`No Redis Cluster node is mapped for slot ${slot}.`, { code: 'REDIS_CLUSTER_SLOT_UNMAPPED', slot });
    const master = this.topology.node(route.master);
    const policy = String(options.readPolicy || this.options.readPolicy || 'master').toLowerCase();
    if (!metadata?.readOnly || policy === 'master' || !route.replicas.length) return master;

    const replicas = route.replicas.map((id) => this.topology.node(id)).filter((node) => node && node.health !== 'fail');
    if (!replicas.length) return master;
    if (policy === 'prefer-replica' || policy === 'replica' || policy === 'nearest-replica' || policy === 'latency-aware') {
      return replicas[this._roundRobin++ % replicas.length];
    }
    return master;
  }

  _applyMoved(slot, endpoint) {
    const node = { id: endpointId(endpoint), endpoint, announced: endpoint, role: 'master', masterId: null, health: 'online' };
    this.topology = this.topology.withMoved(slot, node);
    this._rebuildCompatibilitySlots([slot]);
    this.scripts?.markUnloaded?.();
    this.functions?.invalidate?.();
    this.emit('topology:moved', { slot, endpoint, generation: this.topology.generation });
  }

  async pipeline(commands = undefined, options = {}) {
    if (commands === undefined) return this._pipelineBuilder(options);
    if (!Array.isArray(commands)) throw new TypeError('Redis Cluster pipeline expects an array of commands.');
    if (!this.isReady()) await this.connect();
    if (!commands.length) return [];

    const groups = new Map();
    for (let index = 0; index < commands.length; index++) {
      const args = commands[index];
      const metadata = getCommandMetadata(args);
      const slot = getCommandSlot(args, { unknown: options.unknownClusterKeys || this.options.unknownClusterKeys });
      const node = this._selectNode(slot, metadata, options);
      const id = endpointId(node.endpoint);
      let group = groups.get(id);
      if (!group) groups.set(id, (group = { node, commands: [], indexes: [] }));
      group.commands.push(args);
      group.indexes.push(index);
    }

    const results = new Array(commands.length);
    await Promise.all(Array.from(groups.values(), async (group) => {
      const client = await this.registry.get(group.node, { readOnly: group.node.role === 'replica' });
      const replies = await client.pipeline(group.commands, options);
      for (let i = 0; i < replies.length; i++) results[group.indexes[i]] = replies[i];
    }));
    this._metrics.pipelines++;
    return results;
  }

  _pipelineBuilder(options = {}) {
    const commands = [];
    const target = {
      add(command) { commands.push(command); return proxy; },
      raw(command) { commands.push(command); return proxy; },
      clear() { commands.length = 0; return proxy; },
      commands() { return commands.map((command) => command.slice()); },
      length() { return commands.length; },
      exec: (execOptions = {}) => this.pipeline(commands.splice(0), { ...options, ...execOptions }),
    };
    const proxy = new Proxy(target, {
      get(object, property, receiver) {
        if (property === 'then') return undefined;
        if (property in object) return Reflect.get(object, property, receiver);
        if (typeof property === 'symbol') return undefined;
        return (...args) => { commands.push([String(property).toUpperCase(), ...args]); return proxy; };
      },
    });
    return proxy;
  }

  multi(options = {}) { return new TransactionChain(this, options); }
  transaction(options = {}) { return this.multi(options); }
  tx(options = {}) { return this.multi(options); }

  async acquireRole(role, options = {}) {
    if (role !== 'transaction' && role !== 'blocking' && role !== 'monitor' && role !== 'topology') {
      throw new RawNodeRedisError(`Unsupported Redis Cluster connection role: ${role}`, { code: 'REDIS_POOL_ROLE_INVALID' });
    }
    if (!this.isReady()) await this.connect();
    const routeKey = options.routeKey ?? options.routeBy;
    const slot = routeKey === undefined ? undefined : calculateSlot(routeKey);
    const node = this._selectNode(slot, { readOnly: false }, { readPolicy: 'master' });
    const client = await this.registry.get(node);
    return client.acquireRole(role, options);
  }

  async withRole(role, handler, options = {}) {
    const lease = await this.acquireRole(role, options);
    try { return await handler(lease.client, lease); }
    catch (error) { if (options.destroyOnError) lease.markDirty(); throw error; }
    finally { await lease.release(); }
  }

  async forEachNode(handler, options = {}) {
    if (!this.isReady()) await this.connect();
    const roles = options.roles || ['master'];
    const nodes = Array.from(this.topology.nodes.values()).filter((node) => roles.includes(node.role));
    const results = [];
    for (const node of nodes) results.push(await handler(await this.registry.get(node), node));
    return results;
  }

  async scatter(command, keys, options = {}) {
    const list = Array.isArray(keys) ? keys : [keys];
    const groups = new Map();
    for (let index = 0; index < list.length; index++) {
      const key = list[index];
      const slot = calculateSlot(key);
      const node = this._selectNode(slot, getCommandMetadata([command, key]), options);
      const id = endpointId(node.endpoint);
      let group = groups.get(id);
      if (!group) groups.set(id, (group = { node, keys: [], indexes: [] }));
      group.keys.push(key);
      group.indexes.push(index);
    }
    this._metrics.scatteredCommands++;
    return { list, groups };
  }

  async mgetAcrossSlots(keys, options = {}) {
    const { list, groups } = await this.scatter('MGET', keys, options);
    const out = new Array(list.length);
    await Promise.all(Array.from(groups.values(), async (group) => {
      const client = await this.registry.get(group.node, { readOnly: group.node.role === 'replica' });
      const values = await client.sendCommand(['MGET', ...group.keys]);
      for (let i = 0; i < group.indexes.length; i++) out[group.indexes[i]] = values[i];
    }));
    return out;
  }

  async existsAcrossSlots(keys, options = {}) { return this._countAcrossSlots('EXISTS', keys, options); }
  async delAcrossSlots(keys, options = {}) { return this._countAcrossSlots('DEL', keys, options); }
  async unlinkAcrossSlots(keys, options = {}) { return this._countAcrossSlots('UNLINK', keys, options); }

  async _countAcrossSlots(command, keys, options) {
    const { groups } = await this.scatter(command, keys, options);
    const counts = await Promise.all(Array.from(groups.values(), async (group) => {
      const client = await this.registry.get(group.node);
      return Number(await client.sendCommand([command, ...group.keys])) || 0;
    }));
    return counts.reduce((sum, count) => sum + count, 0);
  }

  subscribe(channels, handler, options = {}) {
    return aggregateSubscription(async () => (await this._coordinatorClient()).subscribe(channels, handler, options));
  }
  psubscribe(patterns, handler, options = {}) {
    return aggregateSubscription(async () => (await this._coordinatorClient()).psubscribe(patterns, handler, options));
  }
  subscribeJSON(channels, handler, options = {}) {
    return aggregateSubscription(async () => (await this._coordinatorClient()).subscribeJSON(channels, handler, options));
  }
  psubscribeJSON(patterns, handler, options = {}) {
    return aggregateSubscription(async () => (await this._coordinatorClient()).psubscribeJSON(patterns, handler, options));
  }
  ssubscribe(channels, handler, options = {}) {
    const list = Array.isArray(channels) ? channels : [channels];
    return aggregateSubscription(async () => {
      const groups = new Map();
      for (const channel of list) {
        const node = this._selectNode(calculateSlot(channel), { readOnly: false }, { readPolicy: 'master' });
        let values = groups.get(node.id);
        if (!values) groups.set(node.id, (values = { node, channels: [] }));
        values.channels.push(channel);
      }
      return Promise.all(Array.from(groups.values(), async (group) => (await this.registry.get(group.node)).ssubscribe(group.channels, handler, options)));
    });
  }
  ssubscribeJSON(channels, handler, options = {}) {
    const list = Array.isArray(channels) ? channels : [channels];
    return aggregateSubscription(async () => {
      const groups = new Map();
      for (const channel of list) {
        const node = this._selectNode(calculateSlot(channel), { readOnly: false }, { readPolicy: 'master' });
        let values = groups.get(node.id);
        if (!values) groups.set(node.id, (values = { node, channels: [] }));
        values.channels.push(channel);
      }
      return Promise.all(Array.from(groups.values(), async (group) => (await this.registry.get(group.node)).ssubscribeJSON(group.channels, handler, options)));
    });
  }
  publish(channel, payload, options = {}) { return this.sendCommand(['PUBLISH', channel, payload], options); }
  spublish(channel, payload, options = {}) { return this.sendCommand(['SPUBLISH', channel, payload], { ...options, routeBy: channel }); }

  namespace(prefix, options = {}) { return new RedisNamespaceClient(this, prefix, options); }
  withCodec(codec = codecs.json()) { return new RedisCodecClient(this, codec); }
  lock(name) { return this.primitives.lock(name); }
  rateLimit(name, options = {}) { return this.primitives.rateLimit(name, options); }
  idempotent(name, ttlMs, handler) { return this.primitives.idempotent(name, ttlMs, handler); }

  capabilities() {
    return {
      standalone: false,
      cluster: true,
      sentinel: false,
      protocol: this.protocol,
      resp3: this.protocol === 3,
      tls: !!this.options.tls,
      acl: !!this.options.username || !!this.options.password,
      functions: true,
      streams: true,
      scripting: true,
      pubsub: true,
      shardedPubSub: true,
      rolePools: true,
      readPolicy: this.options.readPolicy,
    };
  }

  metrics() {
    return {
      ...this._metrics,
      topology: this.topology?.snapshot() || null,
      observability: this._observability.metrics.snapshot(),
    };
  }

  snapshot() {
    return {
      status: this.status,
      ready: this.ready,
      capabilities: this.capabilities(),
      topology: this.topology?.snapshot() || null,
      registry: this.registry.snapshot(),
      metrics: this.metrics(),
    };
  }

  health() {
    const topologyAge = this.topology ? Date.now() - this.topology.createdAt : Infinity;
    const maxAge = Math.max(1_000, Number(this.options.topologyMaxAgeMs || this.options.topologyRefreshIntervalMs * 3 || 90_000));
    return {
      status: this._closed ? 'closed' : (!this.ready ? 'not_ready' : (topologyAge > maxAge ? 'degraded' : 'ok')),
      liveness: this._closed ? 'failed' : 'ok',
      readiness: this.ready ? 'ready' : 'not_ready',
      topologyAgeMs: topologyAge,
      topologyComplete: this.topology?.complete === true,
      nodes: this.registry.snapshot(),
    };
  }

  prometheus() { return this._observability.prometheus(); }
  diagnostics() {
    return {
      recent: (limit) => this._observability.flight.recent(limit),
      snapshot: () => this._observability.snapshot(),
      clear: () => this._observability.flight.clear(),
    };
  }

  async drain(options = {}) {
    await this.registry.forEach((client) => client.drain?.(options), options);
    return true;
  }

  async close(options = {}) {
    if (this._closed) return;
    this._closed = true;
    this.ready = false;
    this.status = 'closing';
    if (this._refreshTimer) clearInterval(this._refreshTimer);
    this._refreshTimer = null;
    await this.streams.stopAll?.({ timeoutMs: options.timeoutMs || 5_000 }).catch(() => {});
    this.functions?.close?.();
    await this.registry.close(options);
    this.status = 'closed';
    this.emit('close');
  }

  async quit() { return this.close({ drain: true }); }
  disconnect() { void this.close({ drain: false }); }
  destroy() { this.disconnect(); }

  async _coordinatorClient() {
    if (!this.isReady() && !this.isConnecting()) await this.connect();
    const masters = this.topology?.masters() || [];
    if (masters.length) return this.registry.get(masters[this._roundRobin++ % masters.length]);
    return this.registry.getByEndpoint(this.startupNodes[this._roundRobin++ % this.startupNodes.length], { role: 'topology' });
  }

  _rebuildCompatibilitySlots(only = null) {
    if (!this.topology) return;
    const indexes = only || Array.from({ length: 16_384 }, (_, index) => index);
    for (const slot of indexes) {
      const route = this.topology.route(slot);
      const node = route ? this.topology.node(route.master) : null;
      this.slots[slot] = node ? this.registry.peek(node) : null;
    }
  }

  _scheduleRefresh() {
    const interval = Number(this.options.topologyRefreshIntervalMs);
    if (!Number.isFinite(interval) || interval <= 0 || this._refreshTimer) return;
    this._refreshTimer = setInterval(() => {
      this.refreshTopology({ reason: 'interval' }).catch((error) => this.emit('topology:error', error));
    }, interval);
    this._refreshTimer.unref?.();
  }

  _forwardRegistryEvents() {
    this.registry.on('node:error', ({ id, args }) => this.emit('node:error', { id, error: args[0] }));
    this.registry.on('node:disconnect', (info) => this.emit('node:disconnect', info));
    this.registry.on('node:reconnecting', (info) => this.emit('node:reconnecting', info));
  }

  _emitError(error) {
    if (this.listenerCount('error')) this.emit('error', error);
  }
}

installCommandMethods(RedisCluster);
export default RedisCluster;

export { ClusterTopology };
export function createCluster(nodes, options = {}) {
  return new RedisCluster(nodes, options);
}
````

<!-- END CURRENT SOURCE: src/redis/skins/cluster/index.js -->
