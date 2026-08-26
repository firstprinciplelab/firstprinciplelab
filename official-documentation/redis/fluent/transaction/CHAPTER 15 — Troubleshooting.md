# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 15 — Troubleshooting**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/config/options.js`, `src/redis/utils/crc16.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/skins/cluster/index.js`
> Source status: Current source verified for this chapter. 

Troubleshooting `TransactionChain` requires identifying **which lifecycle phase produced the symptom**. A command-capture error, failed `WATCH`, cross-slot preflight rejection, Redis error inside an `EXEC` array, local timeout, and lease-release failure can all look like “the transaction failed,” but they have different state, cleanup, retry, and delivery implications.

The most important distinctions are:

```txt
synchronous capture error
immediate control-command rejection
exec() preflight rejection
stored-control rejection
main transaction-phase rejection
fulfilled EXEC result containing Error objects
fulfilled EXEC === null optimistic abort
lease-release failure after the transaction outcome
```

---

# **1. Troubleshooting by Lifecycle Phase**

```txt
construct and capture
        │
        ├─ synchronous local validation error
        │
        ▼
WATCH / UNWATCH controls
        │
        ├─ immediate Promise rejection
        │
        ▼
exec() preflight
        │
        ├─ client, signal, or slot error
        │
        ▼
state = executing
        │
        ▼
await stored controls
        │
        ├─ control rejection outside main exec catch
        │
        ▼
MULTI / commands / EXEC
        │
        ├─ rejected Promise ───────────► failed
        │
        ├─ EXEC result is null ────────► executed + aborted
        │
        └─ EXEC result is array
                ├─ no Error elements ─► executed
                └─ Error elements ────► executed; caller must inspect
        │
        ▼
lease release
        │
        └─ release rejection ──────────► event only; result not replaced
```

## **1.1 Phase-identification table**

| Phase                             | Typical signal                      | Local state afterward               | `lastError()`         | Automatic lease cleanup   |
| --------------------------------- | ----------------------------------- | ----------------------------------- | --------------------- | ------------------------- |
| Command capture                   | Synchronous `TransactionChainError` | Usually unchanged                   | Not updated           | No                        |
| `watchNow()` / `unwatchNow()`     | Rejected Promise                    | `watching` or `building`            | Not updated           | No                        |
| `exec()` preflight                | Rejected Promise                    | Previous state                      | Not updated           | No                        |
| Stored-control barrier            | Rejected `exec()` Promise           | Can remain `executing`              | Not updated           | No                        |
| Main `MULTI`/command/`EXEC` phase | Rejected `exec()` Promise           | `failed`                            | Original caught error | Yes                       |
| Optimistic conflict               | Fulfilled value `null`              | `executed`                          | Normally `null`       | Yes                       |
| `EXEC` array with nested Error    | Fulfilled array                     | `executed`                          | Normally `null`       | Yes                       |
| Lease release                     | Optional `transaction:lease:error`  | Existing transaction state retained | Not updated           | Release already attempted |

> **Do not diagnose from `state()` alone**
>
> A chain can be in `watching` before Redis acknowledges `WATCH`, remain `executing` after a stored control rejects, or be `executed` while its result array contains one or more Redis Error objects.

---

# **2. Public Diagnostic Snapshot**

The following helper uses only public or runtime-visible transaction surfaces. It intentionally logs command names rather than complete command arguments.

```js
export function transactionDiagnostic(tx, error = undefined) {
  let keySlots = [];
  let slotInspectionError = null;

  try {
    keySlots = tx.preview({
      redact: true,
    }).keySlots;
  } catch (slotError) {
    slotInspectionError = {
      name: slotError?.name,
      code: slotError?.code,
      message: slotError?.message,
    };
  }

  let commandNames = [];

  try {
    commandNames = tx.commands().map((command) => (
      String(command?.[0] ?? '')
    ));
  } catch (commandInspectionError) {
    commandNames = [
      `[inspection failed: ${
        commandInspectionError?.message ||
        commandInspectionError
      }]`,
    ];
  }

  const lastError = tx.lastError();

  return {
    transactionId: tx.id,
    state: tx.state(),
    commandCount: tx.length,
    commandNames,
    keySlots,

    empty: tx.isEmpty(),
    executed: tx.isExecuted(),
    discarded: tx.isDiscarded(),
    aborted: tx.isAborted(),

    lastResultType:
      tx.lastResult() === null
        ? 'null'
        : Array.isArray(tx.lastResult())
          ? 'array'
          : typeof tx.lastResult(),

    lastError: lastError
      ? {
          name: lastError.name,
          code: lastError.code,
          message: lastError.message,
        }
      : null,

    currentError: error
      ? {
          name: error.name,
          code: error.code,
          message: error.message,
          causeCode: error.cause?.code,
          causeMessage: error.cause?.message,
          detail: error.detail,
        }
      : null,

    slotInspectionError,
  };
}
```

## **2.1 Data-exposure warning**

Even `preview({ redact: true })` is only partially redacted:

* Command keys remain visible in its command arrays.
* The preview’s `routeKey` remains raw.
* Unknown commands are not generally redacted.
* `EVAL` redaction hides the script source but not all following arguments.
* `commands()`, `toPipeline()`, `slotInfo()`, and `allKeys()` expose raw values.

The helper above deliberately omits the preview’s `routeKey` and does not log complete command arrays.

---

# **3. Quick Troubleshooting Matrix — Construction and Capture**

| Symptom                                                                        | Likely cause                                                                                                           | How to confirm                                                                                                                              | Fix                                                                                                            |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Chained commands do not change Redis                                           | Dynamic methods and typed helpers only append to the local `pipeline`                                                  | Check `tx.length` and `tx.commands()`; state remains `building` or `watching`                                                               | Call `await tx.exec()`                                                                                         |
| `await tx` returns immediately without executing                               | The Proxy exposes `then` as `undefined`, so it is deliberately non-thenable                                            | Check that state and command count are unchanged after `await tx`                                                                           | Use `await tx.exec()`                                                                                          |
| `tx.on(...)` unexpectedly becomes a Redis command                              | `TransactionChain` is not an `EventEmitter`; unknown properties become dynamic command builders                        | `tx.commands()` contains an `ON` command                                                                                                    | Register transaction events on the supplied client with `observable: true`, or use `observer`/`events` options |
| `TX_INVALID_COMMAND` occurs while building                                     | Empty command name, invalid raw array, malformed `HSET`/`XADD` form, or command-count limit                            | Inspect `error.message`, `error.command`, and `tx.length`                                                                                   | Correct the local command shape or configure a valid `commandLimit`                                            |
| Queueing succeeds, but `exec()` later rejects because an argument is undefined | Most typed helpers do not validate required arguments during capture; current client encoding rejects undefined values | Inspect `tx.commands()` and the rejected error’s `cause`; the current client can expose `REDIS_COMMAND_ENCODE_FAILED` with an encoder cause | Supply every required argument before calling `exec()`                                                         |
| A `SET` options object appears as one Redis argument                           | `set(key, value, ...options)` accepts positional Redis tokens; it does not expand an object                            | Inspect `tx.commands()`                                                                                                                     | Pass explicit tokens such as `'PX', 5000, 'NX'`                                                                |
| `del(['a', 'b'])` does not delete two keys                                     | `del(...keys)` does not flatten an array argument                                                                      | Inspect the queued shape; it contains one nested array                                                                                      | Use `tx.del(...keys)`                                                                                          |
| `HSET` pair arrays are not flattened as expected                               | `hset()` supports a flat array, object, or `Map`; nested pair arrays are not a special form                            | Inspect `tx.commands()`                                                                                                                     | Use `['field', value, 'field2', value2]`, an object, or a `Map`                                                |
| `XADD` treats a data object as the stream ID                                   | The second `xadd()` argument is always `id`                                                                            | Inspect the queued command                                                                                                                  | Pass `'*'` explicitly: `tx.xadd(stream, '*', data)`                                                            |
| Chaining stops after `tx.keys()`                                               | `keys()` with no arguments is inspection mode and returns an array                                                     | Test `Array.isArray(tx.keys())`                                                                                                             | Use `key(value)` or `keys(value1, value2)` when adding hints                                                   |
| `transaction:queued` is missing for a raw command                              | `raw()` and `add()` do not invoke the queued-event path                                                                | Compare `tx.length` with observed events                                                                                                    | Use `command()` or a typed/dynamic method when that event is required; otherwise inspect `length` directly     |

The current client validates command policy and encodes arguments only when the transaction delegates its commands during execution; capture success alone does not prove that the client or Redis will accept them. 

---

# **4. Quick Troubleshooting Matrix — WATCH and UNWATCH**

| Symptom                                                                 | Likely cause                                                                  | How to confirm                                                                                                  | Fix                                                                                                                    |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| A read begins before `WATCH` is active                                  | `watch()` returns the Proxy before its Redis reply settles                    | Code calls `watch()` and immediately performs a direct read                                                     | Use `await tx.watchNow(key)` before the read                                                                           |
| `state()` is `watching`, but `WATCH` was not confirmed                  | State changes before the delegated control Promise fulfills                   | `watch()` was used without awaiting a barrier                                                                   | Use `watchNow()` when acknowledgement matters                                                                          |
| `watch()` appears successful, but `exec()` later rejects before `MULTI` | The stored `WATCH` Promise rejected; `watch()` had already returned           | The error comes from the control phase; state can remain `executing`, and `lastError()` is not updated          | Prefer `watchNow()` so the failure is observed at the control boundary; always dispose the chain                       |
| `unwatch()` returns, but Redis-side cleanup is uncertain                | `unwatch()` clears local keys and changes state before `UNWATCH` settles      | State is `building`, but `await tx.unwatchNow()` rejects                                                        | Use `unwatchNow()` when acknowledgement is required; do not rely on local state alone                                  |
| `unwatch()` leaves commands queued                                      | `UNWATCH` affects optimistic-watch state, not `pipeline`                      | `tx.length` remains nonzero                                                                                     | Use `clear()` to remove only commands, or `discard()` to abandon commands and watched state together                   |
| A transaction with no commands still sends `MULTI` and `EXEC`           | The chain still has locally watched keys, so it is a watched-only transaction | `tx.isEmpty()` is true, but `tx.preview().watchedKeysCount > 0`                                                 | Call `unwatchNow()` or `discard()` before `exec()` when no transaction should run                                      |
| `exec()` remains in `executing` after a WATCH failure                   | The stored-control barrier is outside the main `exec()` catch/finally         | `state() === 'executing'`, `isExecuted() === false`, and `lastError() === null`                                 | Catch the rejection, call `await tx.dispose()`, and start a new transaction lifecycle                                  |
| Every later control barrier immediately rejects                         | A rejected control Promise remains in the internal control ledger             | A previous `WATCH` or `UNWATCH` failed, and later `watchNow()`, `unwatchNow()`, or `exec()` repeats the failure | Dispose the chain and use a new one; adding another successful control does not remove the rejected historical Promise |
| `watch()` with no key throws                                            | All supplied values were absent, `null`, or `undefined`                       | Error code is `TX_WATCH_FAILED`                                                                                 | Supply at least one non-nullish key                                                                                    |
| `unwatch()` sends a command even when nothing is locally watched        | The method always initiates `UNWATCH`                                         | Record delegated commands or await `unwatchNow()`                                                               | Treat this as current behavior; avoid calling it when no control action is needed                                      |

The target stores each immediate control Promise and `watchNow()`/`unwatchNow()` wait the complete current control ledger, not only the newest operation. Cleanup uses best-effort `UNWATCH` only while the local watched-key list still records keys. 

---

# **5. Quick Troubleshooting Matrix — Execution and Results**

| Symptom                                                                          | Likely cause                                                                                                   | How to confirm                                                                | Fix                                                                                                            |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `exec()` returns `[]` and Redis receives no transaction commands                 | The chain had no queued commands and no locally watched keys, activating the empty fast path                   | `tx.length === 0`; detailed result has `multi: undefined` and `durationMs: 0` | Queue a command or establish a watch when a Redis transaction is intended                                      |
| `EXEC` returns `null`                                                            | ⚠️ **External Redis behavior:** a watched key changed before `EXEC`                                            | `result === null`, `tx.isAborted() === true`, `tx.state() === 'executed'`     | Rebuild the optimistic read/transaction on a fresh attempt when repetition is safe                             |
| `exec()` resolves, but one command failed                                        | Redis returned an Error object inside the final `EXEC` result array                                            | Search `results` for `value instanceof Error`                                 | Inspect every result element; do not rely only on Promise fulfillment                                          |
| Detailed result says `ok: true`, but a result element is an Error                | `ok` means only that `results !== null`                                                                        | `detail.results` contains an Error while `detail.ok === true`                 | Add an all-elements-success check in application code                                                          |
| `exec()` rejects with `TX_EXEC_FAILED`                                           | A non-`TransactionChainError` was caught during the main transaction phase                                     | Inspect `error.cause` and `tx.lastError()`                                    | Resolve the delegated client, encoding, Redis, connection, or custom-client cause                              |
| `lastError()` differs from the error caught by the caller                        | The chain stores the original error while `exec()` can throw a `TX_EXEC_FAILED` wrapper                        | Compare `tx.lastError()` with `caughtError.cause`                             | Use the caught wrapper for transaction classification and its `cause` or `lastError()` for root-cause analysis |
| State is `failed`, and command mutation throws                                   | Main execution caught an error and `_assertMutable()` blocks failed-state mutation                             | `state() === 'failed'`; mutation rejects with `TX_INVALID_STATE`              | Dispose and reconcile the outcome; then use a new chain or reset only after cleanup                            |
| Transaction appears to execute twice                                             | `exec()` has no explicit concurrent-execution guard                                                            | Search for two overlapping `tx.exec()` calls                                  | Give one chain one execution owner and share the same execution Promise                                        |
| `discard()` did not send Redis `DISCARD`                                         | Current `discard()` clears commands before `MULTI` begins; it sends `UNWATCH` only when needed                 | Inspect the delegated command sequence                                        | Treat `discard()` as local transaction abandonment plus watch cleanup                                          |
| Calling `discard()` twice returns `'OK'`                                         | Discard is idempotent after the first local discard                                                            | `tx.isDiscarded() === true` before the second call                            | Treat the second `'OK'` as a local idempotent result, not a Redis reply                                        |
| Automatic retry stops on a detailed abort object                                 | Detailed execution returns an object, not exact `null`                                                         | `detail.aborted === true`, but coordinator result is a non-null object        | Execute manually and return `null` to the retry coordinator when `detail.aborted` is true                      |
| `retryOnAbort()` does not execute the commands                                   | The callback coordinator never calls `exec()` automatically                                                    | Callback queues commands but does not execute them                            | Call `await attemptTx.exec()` inside every callback attempt                                                    |
| Later `retryOnAbort()` attempts have no commands                                 | Later attempts use `clone().reset()`, clearing copied runtime commands                                         | Inspect `attemptTx.commands()` per attempt                                    | Build the complete watch/read/command/exec lifecycle inside the callback                                       |
| `withTransaction()` fails to retry a manually executed abort                     | After manual execution, the handler’s return becomes the coordinator result                                    | Handler calls `await tx.exec()` but returns `undefined`                       | Return the raw execution result, or map detailed `aborted` to `null`                                           |
| A handler returns a value, but `withTransaction()` returns Redis results instead | A non-empty, nonterminal chain is automatically executed, and that execution result replaces the handler value | Handler queued commands without manually executing                            | Manually execute when the handler’s own return object must be preserved                                        |

The current client-level coordinator creates a new chain for each attempt, automatically applies an array-form `watch` option, and retries only when its selected JavaScript result is exactly `null`. 

---

# **6. Distinguishing `[]`, `null`, Error Elements, and Rejection**

| Observed outcome                                             | Meaning                                                                      | State                   | Retry implication                                                                                                   |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `[]`, detailed `multi: undefined`                            | Empty fast path; no Redis transaction command was sent                       | `executed`              | Usually no retry required; inspect why no commands were queued                                                      |
| `[]`, detailed `multi` contains a Redis reply                | Watched-only transaction successfully reached `EXEC` with no queued commands | `executed`              | No optimistic conflict occurred                                                                                     |
| `null`                                                       | ⚠️ Watched-key optimistic conflict                                           | `executed`, aborted     | Fresh optimistic attempt can be considered when callback side effects are repeat-safe                               |
| Array without Error elements                                 | Transaction reply completed normally                                         | `executed`              | No retry based on transaction envelope                                                                              |
| Array containing Error objects                               | One or more commands failed during executed transaction                      | `executed`              | Do not blindly retry; other commands may already have executed                                                      |
| Rejected Promise before `executing`                          | Preflight or initial control problem                                         | Prior state             | Redis transaction-phase commands were not started by that `exec()` path, but earlier immediate controls might exist |
| Rejected Promise with state `executing` and no `lastError()` | Stored-control barrier failure                                               | `executing`             | Dispose; do not continue using the chain                                                                            |
| Rejected Promise with state `failed`                         | Main transaction-phase failure, timeout, or active abort                     | `failed`                | Delivery or execution can be ambiguous; reconcile before retrying                                                   |
| Successful transaction plus `transaction:lease:error`        | Transaction outcome completed; subsequent release failed                     | Existing terminal state | Treat as resource-management failure, not a changed Redis result                                                    |

## **6.1 Inspecting command-level Redis errors**

```js
function transactionResultErrors(results) {
  if (!Array.isArray(results)) return [];

  return results
    .map((value, index) => ({
      index,
      value,
    }))
    .filter(({ value }) => value instanceof Error)
    .map(({ index, value }) => ({
      index,
      name: value.name,
      code: value.code,
      message: value.message,
    }));
}

const detail = await tx.exec({
  detailed: true,
});

if (detail.aborted) {
  console.log('Optimistic conflict');
} else {
  const commandErrors = transactionResultErrors(
    detail.results,
  );

  if (commandErrors.length > 0) {
    console.error('Redis command errors:', commandErrors);
  }
}
```

⚠️ **External Redis behavior:** an error within an executed Redis transaction does not provide SQL-style rollback. Other commands in the same `EXEC` result may have succeeded.

---

# **7. Quick Troubleshooting Matrix — Cluster Keys and Routing**

| Symptom                                                                       | Likely cause                                                                                         | How to confirm                                                                                        | Fix                                                                                                                                          |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `TX_CLUSTER_CROSS_SLOT` occurs before execution                               | Discovered keys calculate to different Redis Cluster slots                                           | Inspect `error.detail.expectedSlot`, `actualSlot`, `keyIndex`, and `key`; call `slotInfo()` carefully | Use keys with one shared non-empty hash tag, or rebuild the operation so all transaction keys share a slot                                   |
| A standalone transaction rejects because keys have different calculated slots | Local validation is enabled regardless of client topology                                            | Client is standalone, but `validateClusterKeys` is true                                               | Set `validateClusterKeys: false` only when this local policy is not wanted                                                                   |
| A custom or module command produces the wrong inferred key                    | Internal extraction defaults unknown commands to argument index `1`                                  | Compare `tx.allKeys()` with the command’s real key layout                                             | Do not rely on automatic extraction for that shape; independently verify keys and routing                                                    |
| Adding a correct key hint does not remove the wrong inferred key              | Hints are additive                                                                                   | `allKeys()` contains both the hint and the fallback-inferred value                                    | Use a new chain; place the explicit route hint first and disable local validation only when independent same-slot correctness is established |
| Execution routes using an earlier watched key after `unwatch()`               | The persistent route key survives `unwatch()`                                                        | `preview().routeKey` differs from `allKeys()[0]`                                                      | Start a new transaction chain when changing to an unrelated routing scope                                                                    |
| `slotInfo()` exposes unexpected duplicate or converted keys                   | Deduplication uses Buffer base64 identities and `String(value)` for other types                      | Inspect raw key types before capture                                                                  | Use consistent string or byte-oriented key types                                                                                             |
| `assertSameSlot()` succeeds with one invalid key, but `slot()` throws         | One-key `assertSameSlot()` returns without calculating the slot; `slot()` subsequently calculates it | Compare the two calls                                                                                 | Use `slot()` when one-key conversion must also be validated                                                                                  |
| Empty `exec()` does not validate conflicting constructor key hints            | Empty fast path runs before slot validation                                                          | `tx.length === 0`, no watched keys, but `allKeys()` contains hints                                    | Call `assertSameSlot()` explicitly when validating a key-only plan                                                                           |
| Cluster transaction selects an unexpected master                              | Route key is absent, stale, or derived from an incorrectly extracted key                             | Inspect the current preview route and discovered keys without exposing them in logs                   | Establish a deterministic route through a correct watched key or first explicit hint on a new chain                                          |

The current Cluster integration calculates the role-acquisition slot from the transaction route key and selects a master before delegating transaction-role acquisition to that node’s client. 

## **7.1 Troubleshooting unsupported command-key layouts**

For a command whose key is not at argument index `1`:

```js
const tx = redis.multi({
  // Use only after independently establishing that the
  // command's keys are compatible with one routing slot.
  validateClusterKeys: false,
  keys: [
    'tenant:{42}:actual-key',
  ],
});

try {
  tx.raw([
    'CUSTOM.COMMAND',
    'MODE',
    'tenant:{42}:actual-key',
  ]);

  console.log(tx.allKeys());
  // Includes the explicit hint and can also include "MODE"
  // from the internal fallback extractor.

  const result = await tx.exec();
  console.log(result);
} finally {
  await tx.dispose();
}
```

This pattern does not make the target’s key extraction complete. It explicitly transfers key-layout and same-slot responsibility to the application and delegated client.

---

# **8. Quick Troubleshooting Matrix — Isolation, Pools, and Leases**

| Symptom                                                                     | Likely cause                                                                                     | How to confirm                                                                                   | Fix                                                                                                                    |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `isolate: true` does not create a transaction lease                         | Client lacks `acquireRole()`, roles are explicitly disabled, or isolation was disabled           | Inspect client capabilities and role configuration; no lease event occurs                        | Enable the client’s supported transaction role pool, or accept original-client fallback                                |
| `TX_LEASE_ACQUIRE_FAILED` with cause `REDIS_POOL_ACQUIRE_TIMEOUT`           | Pool is at capacity and the request remained a waiter beyond the acquisition timeout             | Inspect `error.cause?.code` and `redis.pressure().pools.transaction`                             | Shorten active transaction lifetimes, ensure disposal, adjust transaction pool capacity, or adjust acquisition timeout |
| Cause is `REDIS_POOL_WAITERS_EXCEEDED`                                      | Pool waiter limit was reached                                                                    | Inspect the nested cause code and pool pressure                                                  | Reduce concurrent lease demand or configure an appropriate `maxWaiters`                                                |
| Cause is `REDIS_POOL_CLOSED`                                                | Client or pool is closing/closed                                                                 | Inspect client state and nested cause                                                            | Do not begin new transactions after shutdown starts                                                                    |
| Cause is `REDIS_POOL_CREATE_FAILED`                                         | Pool resource creation or duplicate-client connection failed                                     | Inspect the nested `cause` chain                                                                 | Resolve the underlying connection/configuration failure                                                                |
| Caller receives `TX_LEASE_ACQUIRE_FAILED` whose cause is `TX_LEASE_INVALID` | Custom `acquireRole()` returned no truthy `lease.client` or `lease.resource`                     | Inspect `error.cause?.code`                                                                      | Return a compatible lease exposing an execution client/resource and `release()`                                        |
| Isolated transaction fails with a method error on the leased target         | Lease resource exists but lacks `sendCommand()` and `sendCommandToKey()`                         | Inspect the wrapped cause                                                                        | Correct the custom lease resource contract                                                                             |
| Pool stays active after a WATCH workflow was abandoned                      | `watchNow()` acquired a lease, but the chain never reached `exec()`, `discard()`, or `dispose()` | Inspect `redis.pressure().pools.transaction.active`                                              | Put `await tx.dispose()` in `finally`                                                                                  |
| Pool remains active after `watchNow()`, `unwatchNow()`, then empty `exec()` | Empty fast path does not enter the execution lease-release `finally`                             | Command count and watched-key count are zero, but transaction pool still reports an active lease | Always dispose after execution                                                                                         |
| `transaction:lease:error` occurs, but `exec()` still resolves               | `_releaseLease()` catches release failure and emits an optional event rather than rethrowing     | Transaction result is present and the event payload reports `errorCode`                          | Monitor the event and investigate the pool/client resource; do not assume result failure                               |
| No lease event is received                                                  | Transaction event gate is disabled                                                               | Client has a listener, but transaction was built without `observable`, `observer`, or `events`   | Construct with `observable: true` when using client listeners                                                          |
| A lease is destroyed after an error                                         | Main execution or discard failure dirtied the lease, and destructive cleanup remained enabled    | `transaction:lease:released` can report `destroyed: true`                                        | Treat this as protective cleanup; diagnose the original execution error                                                |

The current pool distinguishes waiter timeout, waiter-limit, closed-pool, aborted-acquisition, and resource-creation failures. Its active lease reserves a pooled resource until release, and a dirty lease requests destruction rather than normal reuse.  

## **8.1 Pool diagnostics with the current `RawNodeRedis` client**

```js
function transactionPoolSnapshot(redis) {
  return redis.pressure().pools.transaction || null;
}

try {
  await tx.exec();
} catch (error) {
  console.error({
    transactionCode: error.code,
    causeCode: error.cause?.code,
    transactionPool: transactionPoolSnapshot(redis),
  });

  throw error;
}
```

A missing transaction-pool entry can mean that the pool has not been created, roles were not used, or isolation fell back to the original client.

---

# **9. Quick Troubleshooting Matrix — Timeouts and AbortSignal**

| Symptom                                                                                             | Likely cause                                                                                     | How to confirm                                                              | Fix                                                                                                                                               |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TX_TIMEOUT` rejects locally                                                                        | Positive `timeoutMs` elapsed before the complete transaction Promise aggregate settled           | Error code is `TX_TIMEOUT`; state is normally `failed`                      | Dispose the chain, treat server outcome as potentially ambiguous, and reconcile before retrying                                                   |
| `TX_ABORTED` occurs before any execution                                                            | Signal was already aborted at `exec()` entry                                                     | State remains the prior state, often `building` or `watching`               | Supply a live signal or avoid calling `exec()` after cancellation                                                                                 |
| `TX_ABORTED` occurs while transaction commands are active                                           | Abort listener won the local execution race                                                      | State becomes `failed`; `lastError()?.code` is `TX_ABORTED`                 | Dispose and reconcile; cancellation does not prove Redis canceled admitted commands                                                               |
| Signal is aborted while a stored WATCH Promise is pending, but `exec()` does not reject immediately | The transaction race and active abort listener are created only after the stored-control barrier | State remains `executing` while control remains pending                     | Handle control timeouts at the delegated client layer and avoid unbounded control waits                                                           |
| Application retries immediately after timeout and duplicates effects                                | Local timeout did not cancel already admitted commands                                           | Client/Redis state shows the operation may have completed despite rejection | Do not automatically retry ambiguous failures; use application-specific reconciliation                                                            |
| `timeoutMs` appears not to include WATCH time                                                       | Stored control waiting occurs before the local transaction timeout race                          | Compare control duration with transaction-phase duration                    | Use acknowledged controls with delegated command timeout configuration where required; transaction `timeoutMs` covers the later transaction phase |

> **Ambiguity rule**
>
> Once `MULTI`, queued commands, or `EXEC` have been admitted, a local timeout or abort does not prove whether Redis executed the transaction. Dirty-lease destruction protects future pooled use; it is not rollback.

---

# **10. Quick Troubleshooting Matrix — State, Reset, Clone, and Cleanup**

| Symptom                                                                | Likely cause                                                              | How to confirm                                                                | Fix                                                                                                                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mutation throws `TX_ALREADY_EXECUTED`                                  | The transaction completed, including a null optimistic abort              | `isExecuted() === true`                                                       | Start a new chain, or reset only after the completed lifecycle is fully cleaned up                                                                    |
| Mutation throws `TX_ALREADY_DISCARDED`                                 | `discard()` already marked the chain discarded                            | `isDiscarded() === true`                                                      | Start a new chain or use `reset()` after cleanup                                                                                                      |
| Mutation throws `TX_INVALID_STATE` while executing                     | `exec()` is active                                                        | `state() === 'executing'`                                                     | Await the existing execution; do not mutate concurrently                                                                                              |
| Mutation throws `TX_INVALID_STATE` after an error                      | Main execution set state to `failed`                                      | `state() === 'failed'`                                                        | Dispose, reconcile uncertain delivery, and start a new lifecycle                                                                                      |
| A clone reports `watching` but does not detect conflicts               | `clone()` copied watched-key metadata but did not replay Redis `WATCH`    | Clone has `state() === 'watching'` and an empty control history               | Create a fresh chain and call `watchNow()` explicitly                                                                                                 |
| Disposing a clone sends `UNWATCH` even though it never watched         | Clone copied the watched-key array, and `dispose()` uses that local array | Record delegated commands from the clone                                      | Avoid cloning active watched state; reset the clone and establish a new explicit watch if required                                                    |
| `reset()` cleared local watched keys, but Redis watch state may remain | `reset()` does not send `UNWATCH` and clears local bookkeeping            | Reset was called before `unwatchNow()`, `discard()`, or `dispose()`           | Always clean up before reset                                                                                                                          |
| `dispose()` after an unsafe reset does not send `UNWATCH`              | Reset erased the local watched-key list used by disposal                  | The earlier lifecycle used WATCH, but post-reset preview reports zero watches | This module cannot reconstruct the erased watch record; retire the affected connection through the owning client lifecycle when certainty is required |
| `reset()` did not return a pool resource                               | Reset retains lease and execution-client fields                           | Pool pressure still shows an active transaction resource                      | Call `dispose()` before `reset()`                                                                                                                     |
| `dispose()` did not change state to `discarded`                        | Disposal is resource cleanup, not a state transition                      | State remains `building`, `watching`, `failed`, or a terminal state           | Use `discard()` when local discard state is required                                                                                                  |
| `dispose()` did not clear command or result data                       | Disposal releases external resources but retains diagnostic state         | `tx.length` and `lastResult()` remain populated                               | Use `clear()` or a completed-lifecycle `reset()` when retained data is no longer needed                                                               |
| `clear()` did not remove watched keys or lease state                   | `clear()` empties only `pipeline`                                         | `isEmpty()` becomes true while state can remain `watching`                    | Use `discard()` or explicit `unwatchNow()` plus disposal for broader cleanup                                                                          |
| Second `discard()` did not contact Redis                               | Already-discarded path returns local `'OK'`                               | No new delegated command appears                                              | Treat repeated discard as locally idempotent                                                                                                          |

## **10.1 Correct cleanup ordering**

```js
const tx = redis.multi();

try {
  await tx.watchNow('account:{42}:version');

  tx.incr('account:{42}:version');

  const result = await tx.exec();

  if (result === null) {
    console.log('Optimistic conflict');
  }
} finally {
  // Cleanup before any reset or abandonment.
  await tx.dispose();
}
```

When reusing the same Proxy is deliberately required:

```js
await tx.dispose();
tx.reset();
```

Do not reverse that order for a chain that may still own watched state or a lease.

---

# **11. Quick Troubleshooting Matrix — Observability and Redaction**

| Symptom                                                                 | Likely cause                                                                 | How to confirm                                                    | Fix                                                                                   |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Client transaction listener never fires                                 | The `_emit()` gate is disabled                                               | Transaction options have no `observable`, `observer`, or `events` | Use `observable: true`                                                                |
| `raw()` commands are absent from queued-event counts                    | `raw()` and `add()` do not invoke `transaction:queued`                       | `tx.length` changes while no queued event occurs                  | Inspect `length`, or use `command()` when that event is required                      |
| `preview()` exposes full values                                         | Per-call redaction was disabled or transaction default was configured false  | `preview.redacted === false`                                      | Use `preview({ redact: true })` and apply application-level sanitization              |
| A redacted preview still exposes a route key                            | `routeKey` is not passed through the command redactor                        | Compare `preview.redacted` and `preview.routeKey`                 | Omit or sanitize `routeKey` before logging                                            |
| A redacted preview exposes values from an unknown command               | Redaction covers only selected command names and positions                   | Inspect the command name                                          | Apply application-level redaction; do not treat preview as comprehensive sanitization |
| An async observer rejection appears outside the transaction catch       | Observer-returned Promises are not awaited or given a rejection handler      | Observer is declared `async` and rejects                          | Catch inside the observer                                                             |
| Dispatcher failure does not reject the transaction                      | Dispatcher errors are isolated; `dispatch()` rejection is caught             | Transaction succeeds while dispatcher logs failure separately     | Monitor dispatcher health independently                                               |
| Lease release failed, but no visible signal exists                      | Observability was disabled; release error was swallowed by `_releaseLease()` | No `transaction:lease:error` listener and result succeeded        | Enable transaction observability when release failures must be visible                |
| Custom EventEmitter-like client fails while emitting transaction events | Client exposes `listeners()` and `emit()` but lacks `listenerCount()`        | Failure appears only when observability is active                 | Implement the full expected EventEmitter capability or disable that delivery path     |
| `tx.on()` does not register an event                                    | The transaction Proxy converts unknown properties into commands              | An `ON` entry appears in `commands()`                             | Register on the client, observer, or dispatcher instead                               |

## **11.1 Source-valid event instrumentation**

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

redis.on('transaction:exec:error', (payload) => {
  console.error('Transaction execution error:', {
    transactionId: payload.transactionId,
    errorCode: payload.errorCode,
    durationMs: payload.durationMs,
  });
});

redis.on('transaction:lease:error', (payload) => {
  console.error('Transaction lease release error:', {
    transactionId: payload.transactionId,
    leaseId: payload.leaseId,
    errorCode: payload.errorCode,
  });
});

await redis.connectAsync();

const tx = redis.multi({
  observable: true,
});

try {
  tx.set('account:{42}:status', 'ready');

  await tx.exec();
} finally {
  await tx.dispose();
  await redis.close({
    drain: true,
  });
}
```

The lease-release event reports only its error code. The release rejection is not rethrown through the transaction result.

---

# **12. Error-Code Triage**

| Error code                       | Usual phase                                   | State impact                                |  Cause attached? | Immediate troubleshooting action                                 |
| -------------------------------- | --------------------------------------------- | ------------------------------------------- | ---------------: | ---------------------------------------------------------------- |
| `TX_ERROR`                       | Application-created/default transaction error | None inherently                             |         Optional | Inspect the construction site                                    |
| `TX_INVALID_COMMAND`             | Capture                                       | Usually unchanged                           |               No | Correct command name, array shape, field pairs, or command limit |
| `TX_WATCH_FAILED`                | Local WATCH validation                        | Unchanged                                   |               No | Supply at least one non-nullish key                              |
| `TX_CLUSTER_CROSS_SLOT`          | Explicit or automatic slot validation         | Automatic preflight leaves prior state      | No; has `detail` | Inspect discovered keys and hash tags                            |
| `TX_ABORTED`                     | Signal preflight or active race               | Preflight unchanged; race normally `failed` |               No | Distinguish pre-admission from ambiguous active execution        |
| `TX_TIMEOUT`                     | Main execution race                           | `failed`                                    |               No | Dispose and reconcile before retrying                            |
| `TX_EXEC_FAILED`                 | Main execution catch                          | `failed`                                    |              Yes | Inspect `cause` and `lastError()`                                |
| `TX_ALREADY_EXECUTED`            | Reuse after completion                        | No new change                               |               No | Start or reset a completed lifecycle                             |
| `TX_ALREADY_DISCARDED`           | Reuse after discard                           | No new change                               |               No | Start or reset a discarded lifecycle                             |
| `TX_DISCARD_FAILED`              | Discard control cleanup                       | Remains `discarded`                         |              Yes | Inspect cause; lease is treated as dirty                         |
| `TX_LEASE_INVALID`               | Lease validation                              | Phase-dependent                             |               No | Usually inspect it as the nested cause                           |
| `TX_LEASE_ACQUIRE_FAILED`        | Role acquisition                              | Phase-dependent                             |              Yes | Inspect pool/custom-client cause code                            |
| `TX_CLIENT_MISSING_SEND_COMMAND` | `exec()` or `discard()` preflight             | Unchanged                                   |               No | Supply a client implementing `sendCommand(args)`                 |
| `TX_INVALID_STATE`               | Mutation during execution or after failure    | Unchanged                                   |               No | Await/clean up the active lifecycle                              |

## **12.1 Delegated cause codes**

The following are not created by `TransactionChain`, but can appear beneath its wrappers in the current integration:

| Delegated code                    | Origin                  | Meaning                                          |
| --------------------------------- | ----------------------- | ------------------------------------------------ |
| `REDIS_POOL_ACQUIRE_TIMEOUT`      | Connection pool         | Saturated request timed out as a waiter          |
| `REDIS_POOL_WAITERS_EXCEEDED`     | Connection pool         | Waiter limit reached                             |
| `REDIS_POOL_CLOSED`               | Connection pool         | Acquisition attempted after pool shutdown        |
| `REDIS_POOL_CREATE_FAILED`        | Connection pool         | Resource factory or connection setup failed      |
| `REDIS_COMMAND_ENCODE_FAILED`     | Current client          | Command encoding failed before admission         |
| `RESP_ENCODER_UNDEFINED_ARGUMENT` | Canonical encoder cause | An argument was `undefined`                      |
| Redis server error code           | Redis reply             | Exact value depends on command and Redis version |

---

# **13. Client Compatibility Problems**

## **13.1 `TX_CLIENT_MISSING_SEND_COMMAND`**

`exec()` and `discard()` require the original supplied client to expose:

```js
client.sendCommand(args, options?)
```

A minimal compatible shape is:

```js
const client = {
  sendCommand(args, options = {}) {
    // Return a Promise for the delegated Redis reply.
  },
};
```

An optional client can additionally provide:

```js
client.sendCommandToKey(
  routeKey,
  args,
  options,
);

client.acquireRole(
  role,
  options,
);
```

If `sendCommand()` is missing, `exec()` rejects before the empty fast path and before state changes.

## **13.2 WATCH can fail differently**

`watch()` does not call the explicit client assertion. It initiates its asynchronous send path directly.

With an incompatible client:

```js
const tx = new TransactionChain({});

tx.watch('key');
// Returns the Proxy before the delegated Promise rejection is observed.
```

Use:

```js
await tx.watchNow('key');
```

to expose that failure at the operation boundary.

## **13.3 Incomplete custom lease**

A custom role provider must return a lease whose effective shape includes:

```js
{
  client,       // or resource
  release,
}
```

Optional fields used by the target include:

```js
{
  id,
  role,
  markDirty,
}
```

Returning an object without `client` or `resource` produces a nested `TX_LEASE_INVALID` under `TX_LEASE_ACQUIRE_FAILED`.

---

# **14. Why a Transaction Can Remain Pending**

A pending transaction Promise can be waiting in one of several places:

```txt
stored WATCH / UNWATCH Promise
transaction-role pool waiter
new pooled-resource connection
delegated command admission
offline command queue
Redis command reply
socket backpressure or reconnection
```

`TransactionChain` itself does not expose the exact current wait location.

## **14.1 How to narrow it down**

| Observation                                            | Likely wait                                               |
| ------------------------------------------------------ | --------------------------------------------------------- |
| State is `watching`; `watchNow()` pending              | Immediate `WATCH`, lease acquisition, or delegated client |
| State is `executing`; no transaction commands recorded | Stored-control barrier                                    |
| State is `executing`; pool shows waiter                | Transaction-role acquisition                              |
| State is `executing`; client pending count increased   | Redis transaction replies                                 |
| Client is not ready and offline queue is active        | Delegated client transport                                |
| Pool active count remains high                         | Earlier transactions still hold leases                    |

For the current `RawNodeRedis` integration:

```js
console.log({
  transaction: transactionDiagnostic(tx),
  client: redis.snapshot(),
  pressure: redis.pressure(),
});
```

These are supporting-client diagnostics, not `TransactionChain` methods.

---

# **15. Recovery Guidance by Failure Class**

| Failure class                           |                                 Were transaction commands necessarily sent? | Recommended recovery boundary                                              |
| --------------------------------------- | --------------------------------------------------------------------------: | -------------------------------------------------------------------------- |
| Local capture error                     |                                                                          No | Correct the command; same mutable chain can remain usable                  |
| Missing client in `exec()`              |                                                                          No | Supply a compatible client                                                 |
| Initial aborted signal                  |                                  No transaction-phase send by that `exec()` | Use a live signal or abandon the chain                                     |
| Cross-slot preflight                    |                                  No transaction-phase send by that `exec()` | Correct keys; dispose first if WATCH already occurred                      |
| WATCH/UNWATCH rejection                 |                                    Control command outcome can be uncertain | Dispose and use a new chain                                                |
| Main execution Redis syntax/queue error |       Some commands, including later sends, may already have been initiated | Do not assume no server-side transaction activity                          |
| `EXEC === null`                         | ⚠️ Redis transaction commands were not committed due to optimistic conflict | Fresh attempt can be considered when callback side effects are repeat-safe |
| Error inside `EXEC` array               |                                         ⚠️ Other commands may have executed | Inspect every result; reconcile actual state                               |
| Timeout or active AbortSignal           |                                      Delivery or execution may be ambiguous | Dispose, reconcile, and avoid blind retry                                  |
| Connection loss during execution        |                                                   Delivery may be ambiguous | Use application-level reconciliation                                       |
| Lease release error                     |                                       Transaction result already determined | Investigate resource cleanup separately                                    |

## **15.1 Safe `try`/`catch`/`finally` pattern**

```js
const tx = redis.multi({
  observable: true,
});

try {
  tx
    .set('account:{42}:status', 'ready')
    .incr('account:{42}:version');

  const detail = await tx.exec({
    detailed: true,
  });

  if (detail.aborted) {
    return {
      committed: false,
      reason: 'optimistic-conflict',
    };
  }

  const errors = Array.isArray(detail.results)
    ? detail.results.filter(
        (value) => value instanceof Error,
      )
    : [];

  if (errors.length > 0) {
    return {
      committed: true,
      commandErrors: errors,
    };
  }

  return {
    committed: true,
    results: detail.results,
  };
} catch (error) {
  console.error(
    transactionDiagnostic(tx, error),
  );

  throw error;
} finally {
  await tx.dispose();
}
```

The `committed` label in this application result should be interpreted carefully: a non-null Redis `EXEC` envelope can still contain individual command errors, and the module does not provide rollback.

---

# **16. Common Misdiagnoses**

## **16.1 “The transaction failed because `EXEC` returned `null`”**

A null result is not an exception. It is the optimistic conflict result.

```js
const result = await tx.exec();

if (result === null) {
  // Conflict, not a rejected execution.
}
```

The chain is locally `executed`, not `failed`.

## **16.2 “The transaction succeeded because the Promise resolved”**

Promise fulfillment proves only that the outer reply collection completed.

Inspect:

```js
results.some(
  (value) => value instanceof Error,
);
```

when every command must succeed.

## **16.3 “The transaction did nothing because `TX_TIMEOUT` was thrown”**

The local timeout won a Promise race. It does not prove that Redis did nothing.

## **16.4 “`isolate: true` guarantees a separate connection”**

Isolation is conditional on:

```txt
client.acquireRole exists
client roles are not explicitly disabled
transaction isolate option remains enabled
```

Otherwise, the original client is used.

## **16.5 “`reset()` cancels the transaction”**

Reset modifies local fields. It does not:

```txt
cancel delegated Promises
send UNWATCH
send DISCARD
release a lease
stop Redis work
```

## **16.6 “A clone in `watching` state is watched by Redis”**

Clone state is derived from copied local watched-key metadata. No `WATCH` is replayed.

## **16.7 “`discard()` sends Redis DISCARD”**

Current `TransactionChain.discard()` clears commands locally and optionally sends `UNWATCH`. It does not send Redis `DISCARD`.

## **16.8 “Redacted preview is safe to log everywhere”**

Redaction is incomplete. Route keys, command keys, and uncovered arguments can remain visible.

---

# **17. Production Troubleshooting Checklist**

Before classifying a transaction incident, capture:

| Check                 | Question                                                                         |
| --------------------- | -------------------------------------------------------------------------------- |
| Transaction ID        | Which chain produced the outcome?                                                |
| Local state           | Is it `building`, `watching`, `executing`, `executed`, `discarded`, or `failed`? |
| Flags                 | Are `isExecuted()`, `isDiscarded()`, or `isAborted()` true?                      |
| Queue size            | How many commands are still retained?                                            |
| Command names         | Which operations were planned, without logging sensitive arguments?              |
| Error code            | Is the error local, transaction-created, delegated, or Redis-controlled?         |
| Cause chain           | Does a transaction wrapper contain a pool, encoder, connection, or Redis cause?  |
| Result shape          | Is it `[]`, `null`, an array, or a detailed object?                              |
| Nested errors         | Does the final result array contain `Error` objects?                             |
| Key slots             | Does the safe slot summary contain one or several slots?                         |
| WATCH acknowledgement | Was `watchNow()` used before dependent reads?                                    |
| Pool pressure         | Is a transaction lease active or waiting?                                        |
| Cleanup               | Did an awaited `dispose()` execute in `finally`?                                 |
| Retry history         | Did the callback run multiple times, and were external side effects repeat-safe? |
| Observability gate    | Was `observable`, `observer`, or `events` enabled?                               |
| Data exposure         | Were raw keys, route keys, commands, or results written to logs?                 |

## **17.1 Final decision tree**

```txt
Did exec() fulfill?
    │
    ├─ no
    │   │
    │   ├─ state unchanged
    │   │      └─ preflight or initial control issue
    │   │
    │   ├─ state executing
    │   │      └─ stored control likely rejected
    │   │
    │   └─ state failed
    │          └─ inspect error code, cause, and ambiguity
    │
    └─ yes
        │
        ├─ result === null
        │      └─ optimistic conflict
        │
        ├─ result is []
        │      ├─ detailed multi undefined → empty fast path
        │      └─ detailed multi present   → watched-only EXEC
        │
        └─ result is array
               ├─ contains Error → command-level Redis failure
               └─ no Error       → normal transaction result
```

Reply: “Begin Chapter 16” to continue.
