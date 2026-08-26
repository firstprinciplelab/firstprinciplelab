# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 5 — Execution: MULTI, QUEUED Replies, EXEC, Detailed Results, and Aborts**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/core/parser.js`
> Source status: Current source verified for this chapter. 

`exec()` is the execution boundary of `TransactionChain`. Before it is called, ordinary transaction commands exist only in the local `pipeline`. During execution, the chain validates its client and key-slot assumptions, waits for immediate `WATCH`/`UNWATCH` controls, creates one send operation for `MULTI`, every queued command, and `EXEC`, collects their replies, detects `EXEC === null`, updates local state, emits the applicable event, and releases the optional transaction-role lease.

---

# **1. Public Execution API**

## **1.1 Signature**

```js
async exec(options = {})
```

## **1.2 Classification**

| Aspect                   | Contract                                                        |
| ------------------------ | --------------------------------------------------------------- |
| API category             | Public instance API                                             |
| Called through           | The constructor-returned transaction Proxy                      |
| Return type              | Promise                                                         |
| Primary purpose          | Execute the locally captured transaction                        |
| Redis commands initiated | `MULTI`, each queued command, then `EXEC`                       |
| Ordinary success value   | Final `EXEC` reply                                              |
| Detailed success value   | Structured result object                                        |
| Optimistic-lock abort    | Resolves with `null`, or a detailed object with `aborted: true` |
| Failure                  | Returns a rejected Promise                                      |
| Chainable                | No; `exec()` returns execution results, not the Proxy           |
| Reusable after execution | No, unless local state is explicitly reset or cloned            |

## **1.3 Per-call options**

```js
await tx.exec({
  detailed,
  timeoutMs,
  signal,
});
```

| Option      | Resolution rule                             | Meaning                                                    |
| ----------- | ------------------------------------------- | ---------------------------------------------------------- |
| `detailed`  | `options.detailed ?? tx.options.detailed`   | Selects raw final results or a structured execution result |
| `timeoutMs` | `options.timeoutMs ?? tx.options.timeoutMs` | Configures the local execution race                        |
| `signal`    | `options.signal`                            | Optional `AbortSignal` used by the local execution race    |

The per-call values are not passed through the constructor’s complete option normalizer.

Consequences include:

* `detailed: false` explicitly disables constructor-level detailed mode.
* `detailed: true` explicitly enables it.
* Other non-nullish values are tested by ordinary JavaScript truthiness.
* `timeoutMs` is interpreted later by the timeout helper.
* Passing `null` as the whole `options` argument is not supported because `exec()` reads properties from it.

---

# **2. Exact Execution Order**

For a transaction containing `N` queued commands, the normal execution path is:

```txt
exec(options)
    │
    ├─ validate original client
    ├─ reject already-executed/discarded chains
    ├─ resolve per-call options
    ├─ reject an already-aborted signal
    │
    ├─ empty fast path?
    │      └─► [] without Redis I/O
    │
    ├─ optional same-slot validation
    ├─ capture start time and route key
    ├─ state = "executing"
    ├─ emit transaction:exec:start
    ├─ await stored WATCH / UNWATCH controls
    │
    ├─ create send Promise: MULTI
    ├─ create send Promise: command 1
    ├─ create send Promise: command 2
    ├─ ...
    ├─ create send Promise: command N
    ├─ create send Promise: EXEC
    │
    ├─ aggregate with Promise.all()
    ├─ optionally race aggregate against timeout / AbortSignal
    │
    ├─ replies[0]          → multi
    ├─ replies[1 ... N]    → queued
    ├─ replies[N + 1]      → results
    │
    ├─ results === null?
    │      ├─ yes → aborted = true
    │      └─ no  → aborted = false
    │
    ├─ state = "executed"
    ├─ record lastResult
    ├─ emit success or abort event
    ├─ return raw or detailed result
    │
    └─ finally: release or destroy optional lease
```

The target creates all transaction-phase send Promises before awaiting their aggregate. It does not await the `MULTI` acknowledgement before creating command send operations, and it does not await each `QUEUED` reply before creating the `EXEC` send operation. 

> **Ordering boundary**
>
> `TransactionChain` creates the logical command sequence in `MULTI` → queued commands → `EXEC` order. The supplied execution client remains responsible for connection affinity, admission, wire ordering, and reply matching.

---

# **3. Preconditions and Initial Rejections**

Because `exec()` is an `async` method, failures raised before its first internal `await` are exposed to the caller as rejected Promises.

## **3.1 Required client capability**

The original supplied client must expose:

```js
client.sendCommand
```

If it does not, `exec()` rejects with:

```txt
TransactionChain requires a client with sendCommand(args).
```

Code:

```txt
TX_CLIENT_MISSING_SEND_COMMAND
```

This check occurs before:

* Empty-transaction handling.
* Same-slot validation.
* State transition to `executing`.
* Transaction events.
* Lease acquisition.
* Redis I/O.

Even an empty transaction requires a client with `sendCommand()` because client validation runs before the empty fast path.

## **3.2 Already executed**

If `_executed` is already true, `exec()` rejects with:

```txt
Transaction has already been executed. Use clone() or reset().
```

Code:

```txt
TX_ALREADY_EXECUTED
```

An optimistic-lock abort also sets `_executed` to true, so the same transaction cannot simply call `exec()` again after receiving `null`.

## **3.3 Already discarded**

If `_discarded` is true, `exec()` rejects with:

```txt
Transaction has already been discarded. Use clone() or reset().
```

Code:

```txt
TX_ALREADY_DISCARDED
```

## **3.4 Already-aborted signal**

Before the empty fast path or any Redis transaction command, `exec()` checks:

```js
options.signal?.aborted
```

When true, it rejects with:

```txt
Transaction was aborted before execution.
```

Code:

```txt
TX_ABORTED
```

The local state remains unchanged because this happens before the transition to `executing`.

## **3.5 Optional same-slot validation**

When `validateClusterKeys` is enabled, `exec()` calls `assertSameSlot()` before changing state or initiating `MULTI`.

A mismatch rejects with:

```txt
Transaction keys must hash to the same Redis Cluster slot.
```

Code:

```txt
TX_CLUSTER_CROSS_SLOT
```

Slot validation occurs after the empty fast path but before:

* `startedAt` is captured.
* State becomes `executing`.
* `transaction:exec:start` is emitted.
* Transaction-phase send operations are created.

If an earlier `WATCH` operation already acquired a lease, a preflight slot failure does not reach the main execution `finally`. Explicit disposal remains necessary.

---

# **4. Empty Transaction Fast Path**

An empty fast path is used only when both conditions are true:

```txt
pipeline.length === 0
watchedKeys.length === 0
```

The chain then performs:

```txt
_executed = true
_state = "executed"
_lastResult = []
```

and resolves with:

```js
[]
```

No Redis command is sent.

## **4.1 Commands not sent**

The empty fast path sends none of the following:

```txt
MULTI
EXEC
WATCH
UNWATCH
DISCARD
```

It also does not:

* Run same-slot validation.
* Set state to `executing`.
* Emit `transaction:exec:start`.
* Emit `transaction:exec:success`.
* Await stored control Promises.
* Create a timeout timer.
* Attach an abort listener.
* Enter the execution `try`/`catch`/`finally`.
* Release an already-acquired transaction lease.

> **Control-ledger caveat**
>
> The empty fast path tests the current command count and watched-key count, not the historical control-Promise ledger. For example, an earlier non-awaited `unwatch()` can leave a pending control Promise while the fast path still returns `[]`.

## **4.2 Detailed empty result**

With detailed mode enabled, the empty result is:

```js
{
  ok: true,
  aborted: false,
  transactionId: tx.id,
  state: 'executed',
  multi: undefined,
  queued: [],
  results: [],
  commands: [],
  watchedKeysCount: 0,
  keySlots: txKeySlots,
  durationMs: 0,
}
```

`keySlots` can still contain calculated slots when explicit key hints were supplied, even though no Redis transaction command was sent.

---

# **5. Watched-Only Transactions Are Not Empty**

A transaction with no queued commands but at least one locally watched key does not use the empty fast path.

```js
await tx.watchNow(key);
const result = await tx.exec();
```

The transaction phase still creates:

```txt
MULTI
EXEC
```

There are no intermediate transaction commands, so:

```js
queued.length === 0
```

⚠️ **External Redis behavior**

Redis normally returns:

* An empty `EXEC` result array when the watched condition remains valid.
* A null `EXEC` reply when a watched key changed.

In detailed mode, the shape is therefore normally one of:

```js
{
  multi: 'OK',
  queued: [],
  results: [],
  aborted: false,
  ok: true,
}
```

or:

```js
{
  multi: 'OK',
  queued: [],
  results: null,
  aborted: true,
  ok: false,
}
```

---

# **6. Transition to `executing`**

After preflight succeeds, `exec()` records:

```js
const startedAt = Date.now();
const routeKey = this._routeKey || this._allKeys()[0];
```

It then performs:

```js
this._state = 'executing';
```

and conditionally emits:

```txt
transaction:exec:start
```

The event occurs before the chain waits for stored controls.

```txt
state = executing
      │
      ├─ emit start event
      │
      └─ await WATCH / UNWATCH controls
```

The `startedAt` timestamp is captured after same-slot validation. Therefore, `durationMs` does not include:

* Client validation.
* Option resolution.
* The initial abort check.
* Empty-path selection.
* Same-slot validation.

It does include:

* Start-event delivery.
* Control-Promise waiting.
* Transaction-role lease acquisition that occurs during transaction-phase sends.
* Transaction command/reply time.
* Result mapping.

It does not include optional lease-release latency because duration is calculated before the `finally` block releases the lease.

---

# **7. Stored Control Barrier**

Before creating the `MULTI` send operation, `exec()` awaits the current control-Promise snapshot:

```js
await this._awaitControl();
```

The barrier can include Promises created by:

```txt
watch()
watchNow()
unwatch()
unwatchNow()
```

The replies from these controls are not included in either raw or detailed `exec()` results.

## **7.1 Successful barrier**

When all stored controls fulfill, transaction-phase execution proceeds to `MULTI`.

## **7.2 Rejected barrier**

The control wait occurs outside the main execution `try`/`catch`/`finally`.

If it rejects:

* `MULTI` is not created by this execution path.
* State remains `'executing'`.
* `_executed` remains false.
* `_failed` is not set to true.
* `_lastError` is not updated.
* `transaction:exec:error` is not emitted.
* The optional lease is not released by the main execution `finally`.
* The original control rejection passes through.

The chain may already have emitted `transaction:exec:start`.

```txt
state = executing
emit transaction:exec:start
await control Promise
        │
        └─ rejection
             ├─ no MULTI
             ├─ no failed state
             ├─ no exec:error event
             └─ no execution-finally lease release
```

Retain `dispose()` in an application-level `finally` block.

---

# **8. MULTI, Queued Commands, and EXEC Submission**

After the control barrier, `exec()` creates an ordered Promise array:

```js
const promises = [];

promises.push(send(['MULTI']));

for (const command of pipeline) {
  promises.push(send(command));
}

promises.push(send(['EXEC']));
```

For `N` local commands, the array contains `N + 2` Promises.

| Promise index | Command                   | Mapped field             |
| ------------: | ------------------------- | ------------------------ |
|           `0` | `MULTI`                   | `multi`                  |
|           `1` | First queued command      | `queued[0]`              |
|           `2` | Second queued command     | `queued[1]`              |
|         `...` | Remaining queued commands | Remaining `queued` items |
|       `N + 1` | `EXEC`                    | `results`                |

## **8.1 Same execution target**

Every transaction-phase send uses:

* The same local `routeKey`.
* The same cached isolated execution client when isolation is active.
* Otherwise, the same original client reference.

When the selected target implements `sendCommandToKey()`, each operation is delegated with the route key. Otherwise, `sendCommand()` is used.

The delegated command options include:

```js
{
  dedicated: false,
  role: 'transaction',
}
```

These internal calls are not stable public API, but they establish that the transaction chain asks the selected client to avoid acquiring another dedicated command role for each individual transaction command.

## **8.2 Not the client pipeline API**

`TransactionChain` does not call:

```js
client.pipeline(...)
```

It creates one delegated command Promise for each of:

```txt
MULTI
queued command 1
queued command 2
...
EXEC
```

The current RawNode Redis client gives each command its own pending ticket and matches replies through its FIFO pending-reply queue. A top-level parsed `Error` rejects the matching ticket; a non-Error reply resolves it. 

> **No single-write guarantee**
>
> The target module does not prove that the whole transaction is encoded into one Buffer, admitted through one envelope, or written in one socket operation. Any batching belongs to the delegated client and connection layers.

## **8.3 Later sends are created before earlier replies**

All send Promises are created before `Promise.all()` is awaited.

Therefore, a rejection associated with one command does not prevent the chain from having already created later send attempts, including the `EXEC` send attempt.

This distinction matters for:

* Client-side encoding failures.
* Command-policy rejections.
* Redis queue-time command errors.
* Connection failures.
* Timeout and abort ambiguity.

The target does not implement a “stop sending after first failed queued command” mechanism.

---

# **9. Promise Aggregation**

The transaction-phase Promises are aggregated with:

```js
const all = Promise.all(promises);
all.catch(() => {});
```

The attached no-op rejection handler prevents the aggregate from becoming an unobserved rejection when a timeout or abort wins the later race.

## **9.1 Result ordering**

`Promise.all()` preserves the order of its input Promises. As a result, reply mapping is based on command position, not resolution timing.

```js
const multi = replies[0];
const queued = replies.slice(1, -1);
const results = replies[replies.length - 1];
```

## **9.2 Aggregate rejection**

If any transaction-phase Promise rejects, `Promise.all()` rejects.

The detailed result object is not created in this case, even if some other command Promises have already fulfilled.

Potential rejection sources include:

* `MULTI` reply error.
* A queued command reply error.
* `EXEC` reply error.
* Command encoding or policy rejection.
* Command admission failure.
* Connection loss.
* Lease acquisition failure.
* Local timeout.
* Local abort.

## **9.3 No acknowledgement validation**

When every Promise fulfills, `TransactionChain` does not verify that:

```txt
multi === "OK"
every queued item === "QUEUED"
results.length === pipeline.length
```

It maps and returns whatever fulfilled values the delegated client exposes.

A custom client that fulfills a Promise with an `Error` object instead of rejecting it can therefore produce an `Error` in `multi` or `queued` without triggering the main catch.

---

# **10. Redis Request/Reply Separation**

## **10.1 `MULTI`**

| Layer                      | Behavior                                                 |
| -------------------------- | -------------------------------------------------------- |
| RawNode Redis sends        | `MULTI`                                                  |
| Redis normally replies     | ⚠️ **External Redis behavior:** simple-string `OK`       |
| `TransactionChain` exposes | `multi` in detailed mode; omitted from the normal return |

With the current RawNode parser, RESP simple strings are exposed as JavaScript strings.

## **10.2 Commands between `MULTI` and `EXEC`**

| Layer                      | Behavior                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------- |
| RawNode Redis sends        | Every captured command array, in pipeline order                                         |
| Redis normally replies     | ⚠️ **External Redis behavior:** `QUEUED` for each command accepted into the transaction |
| `TransactionChain` exposes | The immediate replies as the detailed `queued` array                                    |
| Normal non-detailed mode   | These replies are not returned                                                          |

The `queued` array represents Redis’s immediate responses before `EXEC`. It does not contain the final command results.

## **10.3 Normal `EXEC`**

| Layer                      | Behavior                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| RawNode Redis sends        | `EXEC`                                                                                     |
| Redis normally replies     | ⚠️ **External Redis behavior:** an array whose elements correspond to transaction commands |
| `TransactionChain` exposes | The array directly, or as detailed `results`                                               |
| Local state                | `executed`                                                                                 |
| `aborted`                  | `false`                                                                                    |
| Detailed `ok`              | `true`                                                                                     |

## **10.4 Optimistic-lock abort**

| Layer                      | Behavior                                                                     |
| -------------------------- | ---------------------------------------------------------------------------- |
| RawNode Redis sends        | `EXEC` after an earlier `WATCH`                                              |
| Redis normally replies     | ⚠️ **External Redis behavior:** null when a watched condition is invalidated |
| `TransactionChain` exposes | `null`, or a detailed result with `results: null`                            |
| Local state                | `executed`                                                                   |
| `aborted`                  | `true`                                                                       |
| Detailed `ok`              | `false`                                                                      |
| Promise rejection          | No                                                                           |

## **10.5 Queue-time command error**

| Layer                          | Behavior                                                                                                              |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends            | The malformed or rejected command between `MULTI` and `EXEC`                                                          |
| Redis normally replies         | ⚠️ **External Redis behavior:** a command error instead of `QUEUED`; Redis normally treats the transaction as invalid |
| Current RawNode client exposes | A rejected Promise for that command because the top-level reply is an `Error`                                         |
| `TransactionChain` exposes     | Rejected `exec()` Promise, normally wrapped as `TX_EXEC_FAILED`                                                       |
| Local state                    | `failed` when the rejection reaches the main catch                                                                    |

The exact Redis error text and server error code are external behavior.

## **10.6 Error inside the final `EXEC` array**

| Layer                          | Behavior                                                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends            | A syntactically queueable command that fails when executed                                                 |
| Redis normally replies         | ⚠️ **External Redis behavior:** an error element at that command’s position inside the `EXEC` result array |
| Current RawNode parser exposes | An `Error` object nested inside the array                                                                  |
| Current RawNode client exposes | The top-level array as a fulfilled reply because the array itself is not an `Error`                        |
| `TransactionChain` exposes     | A normal result array containing the `Error` object                                                        |
| Detailed `ok`                  | Still `true` because `results !== null`                                                                    |
| Local state                    | `executed`, not `failed`                                                                                   |

The current parser recursively parses array elements. A RESP error element becomes an `Error`, but an array containing that element remains an array. 

---

# **11. Normal Return Mode**

Detailed mode is disabled by default.

```js
const results = await tx.exec();
```

The return value is the final `EXEC` reply only.

| Outcome                            | Return value                          |
| ---------------------------------- | ------------------------------------- |
| Empty transaction, no watched keys | `[]`                                  |
| Normal transaction execution       | Final `EXEC` reply, normally an array |
| WATCH conflict                     | `null`                                |
| Execution failure                  | Rejected Promise                      |

The following are not returned in normal mode:

```txt
MULTI acknowledgement
QUEUED acknowledgements
transaction ID
duration
command copies
watched-key count
slot information
```

## **11.1 No result normalization**

`TransactionChain` does not:

* Convert Buffers to strings.
* Parse JSON.
* Replace Error objects.
* Convert `null`.
* Add command names to result entries.
* Attach result indexes.
* Verify result-array length.
* Remove or suppress Error elements.

The final value is passed through from the delegated execution client.

## **11.2 Current RawNode reply types**

With the current default RawNode parser configuration:

| Redis reply category  | Typical JavaScript shape              |
| --------------------- | ------------------------------------- |
| Simple string         | `string`                              |
| Integer               | `number`                              |
| Bulk string           | `Buffer` by default                   |
| Null bulk/array       | `null`                                |
| Array                 | `Array`                               |
| Error inside an array | `Error` object at that array position |

Parser configuration can alter some shaping, particularly Buffer-versus-string behavior for bulk strings.

---

# **12. Detailed Result Mode**

Detailed mode can be configured at construction:

```js
const tx = redis.multi({
  detailed: true,
});
```

or per execution:

```js
const detail = await tx.exec({
  detailed: true,
});
```

Per-call `detailed` takes precedence when it is not `null` or `undefined`.

## **12.1 Exact detailed shape**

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

The shape is created after state and `lastResult` have been updated but before the optional lease is released. 

## **12.2 Field reference**

| Field              | Type or shape                  | Meaning                                                      | Important caveat                                                                            |
| ------------------ | ------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `ok`               | Boolean                        | `true` when `results !== null`                               | Does not inspect Error elements inside `results`                                            |
| `aborted`          | Boolean                        | Whether `results === null`                                   | Represents WATCH abort detection only                                                       |
| `transactionId`    | Number                         | This chain’s local ID                                        | Not globally unique across processes or wraparound                                          |
| `state`            | String                         | Current local state                                          | Normal and aborted completion both use `'executed'`                                         |
| `multi`            | Delegated reply or `undefined` | Reply corresponding to `MULTI`                               | `undefined` on the empty fast path                                                          |
| `queued`           | Array                          | Replies corresponding to commands between `MULTI` and `EXEC` | Normally contains `QUEUED`, but values are not validated                                    |
| `results`          | Delegated final reply          | Final `EXEC` reply                                           | Can be an array, `null`, or another fulfilled custom-client value                           |
| `commands`         | Array of command arrays        | Shallow command copies                                       | Not encoded wire bytes; nested values remain shared                                         |
| `watchedKeysCount` | Number                         | Current local watched-key-array length                       | Redis normally clears server-side watches after `EXEC`, but this local array is not cleared |
| `keySlots`         | Array                          | Safely calculated unique local slots                         | Returns `[]` when slot calculation throws                                                   |
| `durationMs`       | Number                         | Locally measured transaction-phase duration                  | Excludes preflight validation and lease release                                             |

## **12.3 Meaning of `ok`**

`ok` is calculated as:

```js
ok: !aborted
```

It does not mean:

* Every command succeeded.
* Every `results` element is non-Error.
* The result count matches the command count.
* Redis performed SQL-style rollback checks.
* The result was durably persisted.

A result can therefore have:

```js
detail.ok === true
```

while also containing:

```js
detail.results.some((value) => value instanceof Error)
```

## **12.4 `commands` is not a wire audit record**

The command list is generated through `commands()` after replies have been collected.

It shallow-copies each outer command array:

```js
commands: this.pipeline.map((command) => command.slice())
```

It does not capture:

* Encoded RESP bytes.
* Client policy transformations.
* Deep copies of Buffers or objects.
* An immutable pre-execution snapshot.
* Commands sent by `WATCH` or `UNWATCH`.
* `MULTI` or `EXEC`.

Direct external mutation of `pipeline` or retained argument objects can therefore affect this representation.

## **12.5 Duration timing**

`durationMs` is calculated with `Date.now()`.

It normally covers:

```txt
state transition
start event
control barrier
execution-client acquisition
MULTI / command / EXEC replies
result mapping
```

It excludes:

```txt
client/state preflight
initial abort check
same-slot validation
lease release or destruction
```

The success or abort event calculates duration separately from the detailed result. The two values can differ slightly.

---

# **13. Successful Execution State**

When the Promise aggregate fulfills and the final result is not `null`, the chain performs:

```txt
_executed  = true
_aborted   = false
_state     = "executed"
_lastResult = results
```

It then conditionally emits:

```txt
transaction:exec:success
```

and returns either:

```js
results
```

or:

```js
{
  ok: true,
  aborted: false,
  ...
}
```

## **13.1 What remains after success**

The target does not clear:

* `pipeline`.
* `_watchedKeys`.
* `_keyHints`.
* `_controlPromises`.
* `_lastResult`.

Consequently:

```js
tx.length;       // still reports the queued command count
tx.commands();   // still returns command copies
tx.lastResult(); // returns the final EXEC reply
tx.isExecuted(); // true
tx.state();      // 'executed'
```

Ordinary mutation is blocked because `_executed` is true.

## **13.2 Detailed result is not retained**

The chain retains:

```js
_lastResult = results;
```

It does not retain the detailed wrapper.

After detailed execution:

```js
const detail = await tx.exec({ detailed: true });

console.log(tx.lastResult() === detail.results);
// true
```

There is no `lastDetailedResult()` API.

---

# **14. Optimistic-Lock Abort**

The only condition used to classify an execution as aborted is:

```js
results === null
```

When true:

```txt
_executed   = true
_aborted    = true
_state      = "executed"
_lastResult = null
```

The chain emits:

```txt
transaction:exec:abort
```

rather than `transaction:exec:success`.

## **14.1 Raw return**

```js
const result = await tx.exec();

if (result === null) {
  // Optimistic-lock abort.
}
```

## **14.2 Detailed return**

```js
const detail = await tx.exec({
  detailed: true,
});

if (detail.aborted) {
  console.log(detail.ok);      // false
  console.log(detail.results); // null
}
```

## **14.3 Abort is not failure**

For an `EXEC === null` result:

| Query              | Value                                                         |
| ------------------ | ------------------------------------------------------------- |
| `state()`          | `'executed'`                                                  |
| `isExecuted()`     | `true`                                                        |
| `isAborted()`      | `true`                                                        |
| `lastResult()`     | `null`                                                        |
| `lastError()`      | `null` unless previously altered outside the normal lifecycle |
| `exec()` rejects   | No                                                            |
| Lease marked dirty | No                                                            |
| Automatic retry    | No                                                            |

A null result is a completed execution attempt whose optimistic condition failed.

## **14.4 The same chain cannot execute again immediately**

Because `_executed` is true, another call to `exec()` rejects with `TX_ALREADY_EXECUTED`.

Retry coordination requires a fresh, cloned, or reset transaction lifecycle. Rebuilding the optimistic read and watched condition remains application-controlled.

---

# **15. Errors Inside the EXEC Result Array**

Redis distinguishes an error that prevents a command from being queued from an error that occurs while a queued command is being executed.

⚠️ **External Redis behavior**

For an execution-time error:

* Redis places an error at the corresponding position in the `EXEC` result array.
* Other queued commands can still execute.
* Redis does not perform SQL-style rollback.

The current RawNode parser represents nested Redis errors as `Error` objects. Since the top-level `EXEC` reply remains an array, the current client resolves the `EXEC` Promise rather than rejecting it. `TransactionChain` does not inspect array elements.

Example result shape:

```js
[
  'OK',
  Error,
  1,
]
```

In this case:

```js
detail.ok === true;
detail.aborted === false;
tx.state() === 'executed';
tx.lastError() === null;
```

Applications that require every command to succeed must inspect the result array:

```js
const errors = detail.results.filter(
  (value) => value instanceof Error,
);

if (errors.length > 0) {
  // One or more transaction commands returned Redis errors.
}
```

> **`ok` is transaction-envelope status**
>
> In detailed mode, `ok: true` means that the transaction’s reply collection completed and `EXEC` did not return `null`. It is not an all-command-success predicate.

---

# **16. Queue-Time and Top-Level Redis Errors**

A top-level Redis error reply is treated differently by the current RawNode client.

The client:

1. Matches the reply to the next pending command ticket.
2. Detects `routed.value instanceof Error`.
3. Rejects that command’s Promise.

Because `TransactionChain` aggregates command Promises with `Promise.all()`, any such rejection enters the main execution catch.

Examples can include:

* An error returned for `MULTI`.
* An invalid command or arity error before `EXEC`.
* A top-level `EXEC` error.
* An externally generated Redis transaction-abort error.

The exact Redis error code and message are controlled by Redis and can vary.

## **16.1 Main catch behavior**

When an error reaches the main catch:

```txt
_failed     = true
_state      = "failed"
_lastError  = original error
_leaseDirty = true
```

If the error is already a `TransactionChainError`, it is rethrown unchanged.

Otherwise, the caller receives:

```txt
TX_EXEC_FAILED
```

with:

```js
error.cause === originalError
```

and message:

```txt
originalError.message
```

or:

```txt
Transaction execution failed.
```

## **16.2 `lastError()` versus the thrown wrapper**

For a non-`TransactionChainError` failure:

```js
try {
  await tx.exec();
} catch (error) {
  console.log(error.code);       // TX_EXEC_FAILED
  console.log(error.cause);      // delegated original error
  console.log(tx.lastError());   // delegated original error
}
```

`lastError()` stores the original caught error, not the newly created `TX_EXEC_FAILED` wrapper.

## **16.3 Dirty lease**

Every error caught by the main execution catch marks the lease dirty, including:

* Deterministic Redis command errors.
* Connection errors.
* Local timeouts.
* Local aborts.
* Lease-acquisition errors.

The final lease-release call requests destruction only when both are true:

```txt
_leaseDirty === true
destroyLeaseOnError === true
```

---

# **17. Main Execution Failure State**

A failure caught by the main execution catch produces:

| State query       | Result                                            |
| ----------------- | ------------------------------------------------- |
| `state()`         | `'failed'`                                        |
| `isExecuted()`    | `false`                                           |
| `isAborted()`     | Usually `false`                                   |
| `lastResult()`    | Remains its previous value, initially `undefined` |
| `lastError()`     | Original caught error                             |
| Command pipeline  | Retained                                          |
| Watched-key list  | Retained                                          |
| Ordinary mutation | Rejected with `TX_INVALID_STATE`                  |
| Lease             | Released or destroyed in `finally`                |

The target does not send Redis `DISCARD` from this error path.

Because all transaction send attempts were already created, the local `failed` state must not be interpreted as proof that Redis executed no commands.

---

# **18. Failure-Phase Matrix**

| Failure phase                  | Local state afterward   |                      Wrapped by main catch? | Lease released by execution `finally`? |              Exec error event? |
| ------------------------------ | ----------------------- | ------------------------------------------: | -------------------------------------: | -----------------------------: |
| Missing `sendCommand()`        | Previous state          |                                          No |                                     No |                             No |
| Already executed/discarded     | Previous terminal state |                                          No |                                     No |                             No |
| Signal already aborted         | Previous state          |                                          No |                                     No |                             No |
| Same-slot validation failure   | Previous state          |                                          No |                                     No |                             No |
| Stored control Promise rejects | `'executing'`           |                                          No |                                     No |                             No |
| `MULTI` Promise rejects        | `'failed'`              | Yes, unless already `TransactionChainError` |                                    Yes |                            Yes |
| Queued-command Promise rejects | `'failed'`              | Yes, unless already `TransactionChainError` |                                    Yes |                            Yes |
| `EXEC` Promise rejects         | `'failed'`              | Yes, unless already `TransactionChainError` |                                    Yes |                            Yes |
| Local timeout wins race        | `'failed'`              |                   Preserved as `TX_TIMEOUT` |                                    Yes |                            Yes |
| AbortSignal wins race          | `'failed'`              |                   Preserved as `TX_ABORTED` |                                    Yes |                            Yes |
| Error nested in `EXEC` array   | `'executed'`            |                                          No |                                    Yes | Success event, not error event |

This table distinguishes three separate concepts:

```txt
preflight rejection
control-phase rejection
main transaction-phase failure
```

They do not have identical cleanup or state behavior.

---

# **19. Execution Events**

The execution path can invoke:

```txt
transaction:exec:start
transaction:exec:success
transaction:exec:abort
transaction:exec:error
```

Events run only when at least one event path is enabled through transaction options.

## **19.1 Event timing**

```txt
state = executing
      │
      └─ transaction:exec:start
              │
              ▼
       await controls
              │
              ▼
     MULTI / commands / EXEC
              │
              ├─ non-null result → transaction:exec:success
              ├─ null result     → transaction:exec:abort
              └─ caught error    → transaction:exec:error
                                      │
                                      ▼
                               lease release
```

Success, abort, and error events occur before the lease-release `finally` completes.

## **19.2 Execution-event fields**

All events receive the base transaction payload:

```txt
id
transactionId
commandCount
watchedKeysCount
keySlots
```

Success and abort add:

```txt
durationMs
aborted
```

Error adds:

```txt
durationMs
errorCode
```

The execution events do not include:

* `multi`.
* `queued`.
* `results`.
* Full command arrays.
* Command values.
* The thrown error object.

## **19.3 Empty and control-failure event exceptions**

| Path                       | Events                   |
| -------------------------- | ------------------------ |
| Empty fast path            | No execution event       |
| Normal transaction start   | `transaction:exec:start` |
| Control barrier rejection  | Start event only         |
| Normal non-null completion | Start, then success      |
| `EXEC === null`            | Start, then abort        |
| Main caught error          | Start, then error        |

---

# **20. Concurrency and Re-Execution**

## **20.1 No explicit concurrent-`exec()` guard**

`exec()` checks only:

```txt
already executed
already discarded
```

It does not reject solely because current state is:

```txt
executing
failed
```

Therefore, the source does not prevent:

```js
const first = tx.exec();
const second = tx.exec();
```

from starting overlapping execution attempts before either one sets `_executed`.

> **Do not execute one chain concurrently**
>
> A transaction builder is mutable, connection-affine lifecycle state. Concurrent `exec()` calls can duplicate `MULTI`/command/`EXEC` attempts and compete over shared lease and result fields. No safe concurrent-execution guarantee is implemented.

## **20.2 Calling `exec()` again after failure**

A main caught failure sets:

```txt
state = failed
executed = false
discarded = false
```

Because `exec()` does not call the full mutable-state assertion, the source does not mechanically prohibit another direct `exec()` call.

However:

* Ordinary command mutation is blocked while state is `failed`.
* The command pipeline remains unchanged.
* The previous operation may have been partially or fully admitted.
* Server-side effects can be uncertain for transport, timeout, or abort failures.
* No built-in direct re-execution safety guarantee exists.

Use a clearly defined new transaction lifecycle rather than treating direct re-execution of a failed chain as an automatic retry mechanism.

## **20.3 After normal or aborted completion**

Both outcomes set `_executed = true`.

A second `exec()` therefore rejects with:

```txt
TX_ALREADY_EXECUTED
```

---

# **21. Example: Basic Raw EXEC Result**

This example requires a reachable Redis server.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const key = 'account:{42}:status';
const tx = redis.multi();

try {
  tx
    .set(key, 'ready')
    .get(key);

  const results = await tx.exec();

  if (results === null) {
    console.log('Transaction aborted.');
  } else {
    const [setReply, getReply] = results;

    console.log('SET reply:', setReply);
    console.log(
      'GET reply:',
      Buffer.isBuffer(getReply)
        ? getReply.toString('utf8')
        : getReply,
    );
  }
} finally {
  await tx.dispose();
  await redis.close({ drain: true });
}
```

## **21.1 RawNode Redis sends**

```txt
MULTI
SET account:{42}:status ready
GET account:{42}:status
EXEC
```

## **21.2 Redis normally replies**

⚠️ **External Redis behavior**

```txt
OK
QUEUED
QUEUED
[OK, "ready"]
```

The actual bulk-string representation depends on parser configuration. With the current default parser behavior, the `GET` value is normally a `Buffer`.

## **21.3 Exposed return**

Normal mode returns only the final array:

```js
[
  'OK',
  Buffer.from('ready'),
]
```

The intermediate `OK` and `QUEUED` acknowledgements are not returned.

---

# **22. Example: Detailed Execution Result**

```js
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const counterKey = 'account:{42}:version';
const tx = redis.multi({
  detailed: true,
});

try {
  tx
    .set(counterKey, '1')
    .incr(counterKey);

  const detail = await tx.exec();

  console.log({
    ok: detail.ok,
    aborted: detail.aborted,
    transactionId: detail.transactionId,
    state: detail.state,
    multi: detail.multi,
    queued: detail.queued,
    results: detail.results,
    commandCount: detail.commands.length,
    watchedKeysCount: detail.watchedKeysCount,
    keySlots: detail.keySlots,
    durationMs: detail.durationMs,
  });

  console.log(
    tx.lastResult() === detail.results,
  );
  // true
} finally {
  await tx.dispose();
  await redis.close({ drain: true });
}
```

A normal detailed result resembles:

```js
{
  ok: true,
  aborted: false,
  transactionId: 1,
  state: 'executed',
  multi: 'OK',
  queued: ['QUEUED', 'QUEUED'],
  results: ['OK', 2],
  commands: [
    ['SET', 'account:{42}:version', '1'],
    ['INCR', 'account:{42}:version'],
  ],
  watchedKeysCount: 0,
  keySlots: [/* calculated slot */],
  durationMs: 1,
}
```

The shown Redis replies and duration are illustrative, not fixed values.

---

# **23. Example: Detect an Error Element Inside EXEC**

This example intentionally creates a Redis execution-time type error and then removes the temporary key in the same transaction.

```js
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const key = 'transaction:{error-demo}';
const tx = redis.multi({
  detailed: true,
});

try {
  tx
    .set(key, 'not-an-integer')
    .incr(key)
    .del(key);

  const detail = await tx.exec();

  const commandErrors = Array.isArray(detail.results)
    ? detail.results.filter((value) => value instanceof Error)
    : [];

  console.log('Envelope OK:', detail.ok);
  console.log('Aborted:', detail.aborted);
  console.log('Command errors:', commandErrors);
} finally {
  await tx.dispose();
  await redis.close({ drain: true });
}
```

⚠️ **External Redis behavior**

A normal result shape is conceptually:

```js
[
  'OK',
  Error,
  1,
]
```

The important distinctions are:

```js
detail.ok === true;
detail.aborted === false;
commandErrors.length === 1;
```

The later `DEL` can still execute. Redis does not roll back the earlier `SET` merely because `INCR` failed.

---

# **24. Example: Observe an Optimistic Abort in Detailed Mode**

This example uses a second Redis client to modify the watched key before `EXEC`.

```js
import { RawNodeRedis } from './src/redis/client.js';

const connection = {
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
};

const redis = new RawNodeRedis(connection);
const contender = new RawNodeRedis(connection);

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

contender.on('error', (error) => {
  console.error('Contender Redis error:', error);
});

await Promise.all([
  redis.connectAsync(),
  contender.connectAsync(),
]);

const key = 'account:{42}:version';
const tx = redis.multi();

try {
  await tx.watchNow(key);

  tx.incr(key);

  // Modify the watched key before the transaction reaches EXEC.
  await contender.sendCommand([
    'SET',
    key,
    '100',
  ]);

  const detail = await tx.exec({
    detailed: true,
  });

  console.log(detail.aborted); // normally true
  console.log(detail.ok);      // normally false
  console.log(detail.results); // normally null

  console.log(tx.state());      // 'executed'
  console.log(tx.isExecuted()); // true
  console.log(tx.isAborted());  // true
  console.log(tx.lastResult()); // null
} finally {
  await tx.dispose();

  await Promise.all([
    redis.close({ drain: true }),
    contender.close({ drain: true }),
  ]);
}
```

The command sequence on the transaction connection is:

```txt
WATCH account:{42}:version
MULTI
INCR account:{42}:version
EXEC
```

The contender’s `SET` occurs after `WATCH` and before `EXEC`, so Redis normally returns a null `EXEC` reply.

---

# **25. Example: Per-Call Detailed Override**

Constructor-level detailed mode can be overridden per call:

```js
const tx = redis.multi({
  detailed: true,
});

tx.set('key:{42}', 'value');

const rawResults = await tx.exec({
  detailed: false,
});
```

`rawResults` is the final `EXEC` reply, not the detailed wrapper.

Conversely:

```js
const tx = redis.multi({
  detailed: false,
});

tx.get('key:{42}');

const detail = await tx.exec({
  detailed: true,
});
```

returns the detailed object.

The detailed choice affects only the JavaScript return shape. It does not change the Redis command sequence.

---

# **26. Result-State Matrix**

| Outcome                          | Promise   | `state()`      | `isExecuted()` |   `isAborted()` | `lastResult()`         | `lastError()`         |
| -------------------------------- | --------- | -------------- | -------------: | --------------: | ---------------------- | --------------------- |
| Empty fast path                  | Fulfilled | `'executed'`   |         `true` |         `false` | `[]`                   | `null` initially      |
| Normal `EXEC` array              | Fulfilled | `'executed'`   |         `true` |         `false` | Final array            | `null` initially      |
| `EXEC === null`                  | Fulfilled | `'executed'`   |         `true` |          `true` | `null`                 | `null` initially      |
| Error nested in `EXEC` array     | Fulfilled | `'executed'`   |         `true` |         `false` | Array containing Error | `null` initially      |
| Main transaction-phase rejection | Rejected  | `'failed'`     |        `false` | Usually `false` | Previous value         | Original caught error |
| Control-Promise rejection        | Rejected  | `'executing'`  |        `false` |         `false` | Previous value         | Not updated           |
| Preflight rejection              | Rejected  | Previous state | Previous value |  Previous value | Previous value         | Previous value        |

---

# **27. Execution Safety Limitations**

| Concern                                                   | Current behavior                        |
| --------------------------------------------------------- | --------------------------------------- |
| SQL-style rollback                                        | ❌ Not implemented                       |
| Automatic retry after `null`                              | ❌ Not implemented by `exec()`           |
| Inspection of Error elements in `results`                 | ❌ Not implemented                       |
| Validation that `MULTI` returned `OK`                     | ❌ Not implemented                       |
| Validation that every immediate command reply is `QUEUED` | ❌ Not implemented                       |
| Validation that result count equals command count         | ❌ Not implemented                       |
| Command index on `TX_EXEC_FAILED`                         | Not attached by `exec()`                |
| One encoded transaction envelope                          | ❌ Not implemented by `TransactionChain` |
| Single socket-write guarantee                             | Not established                         |
| Concurrent-`exec()` prevention                            | ❌ Not implemented                       |
| Stop later sends after one Promise rejects                | ❌ Not implemented                       |
| Pipeline clearing after success                           | ❌ Not implemented                       |
| Local watched-key clearing after `EXEC`                   | ❌ Not implemented                       |
| Empty-path event emission                                 | ❌ Not implemented                       |
| Empty-path control waiting                                | ❌ Not implemented                       |
| Empty-path lease release                                  | ❌ Not implemented                       |
| Control-failure failed-state transition                   | ❌ Not implemented                       |
| Control-failure execution-finally cleanup                 | ❌ Not implemented                       |
| Server cancellation on local timeout/abort                | ❌ Not implemented                       |
| Exactly-once transaction execution                        | ❌ Not established                       |

---

# **28. Execution Invariants**

1. `exec()` requires the original client to expose `sendCommand()`.
2. An already-aborted signal is checked before the empty fast path.
3. An empty transaction with no watched keys returns `[]` without Redis I/O.
4. A watched-only transaction still sends `MULTI` and `EXEC`.
5. Same-slot validation occurs before state becomes `executing`.
6. `transaction:exec:start` occurs before stored control Promises are awaited.
7. Stored control replies are not included in detailed execution results.
8. `MULTI`, every queued command, and `EXEC` each receive their own send Promise.
9. All transaction-phase send Promises are created before their aggregate is awaited.
10. The target does not call the client’s pipeline API.
11. Reply mapping is positional: first is `multi`, middle replies are `queued`, last is `results`.
12. The target does not validate `OK` or `QUEUED` acknowledgements.
13. Normal mode returns only the final `EXEC` reply.
14. Detailed mode includes pre-EXEC replies and local metadata.
15. `results === null` is the only optimistic-abort test.
16. A null result resolves rather than rejects.
17. Normal and aborted completion both use state `'executed'`.
18. Detailed `ok` means non-null `EXEC`, not all commands succeeded.
19. Error objects inside an `EXEC` array do not make the chain state `failed`.
20. A top-level command Error from the current client rejects its command Promise.
21. Main caught failures use state `'failed'` and dirty the lease.
22. `lastError()` retains the original caught error, not necessarily the wrapper thrown to the caller.
23. The command pipeline remains available after execution.
24. The local watched-key list remains populated after execution.
25. Duration excludes preflight validation and lease release.
26. Success, abort, and error events occur before lease release completes.
27. Control-barrier rejection is outside the main execution catch and cleanup `finally`.
28. The source does not prevent concurrent `exec()` calls on one chain.
29. `dispose()` remains the application’s final cleanup boundary.
30. Redis controls transaction execution semantics and final command replies.

Reply: “Begin Chapter 6” to continue.
