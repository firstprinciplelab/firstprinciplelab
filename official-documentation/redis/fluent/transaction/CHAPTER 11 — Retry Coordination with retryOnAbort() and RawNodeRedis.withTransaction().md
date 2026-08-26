# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 11 — Retry Coordination with `retryOnAbort()` and `RawNodeRedis.withTransaction()`**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/client.js`
> Source status: Current source verified for this chapter. 

RawNode Redis provides two callback-driven retry coordinators around `TransactionChain`:

* `TransactionChain.retryOnAbort(retries, fn)` operates from an existing transaction chain.
* `RawNodeRedis.withTransaction(options, handler)` creates and coordinates a new chain for every attempt.

Neither API is an automatic replay engine. A retry occurs only when the coordinator’s current result is **exactly `null`**. Neither method retries thrown errors, adds delay or backoff, proves idempotency, restores application state, or guarantees that repeating a transaction is safe.

---

# **1. Retry Coordination Mental Model**

```txt
retry coordinator
      │
      ▼
create or select attempt TransactionChain
      │
      ▼
invoke application callback
      │
      ├─ callback builds commands
      ├─ callback may WATCH
      ├─ callback may execute/discard
      └─ callback returns a value
      │
      ▼
derive attempt result
      │
      ├─ result !== null ──► stop and return
      └─ result === null ──► next attempt, when available
                                      │
                                      ▼
                                  retry exhausted
                                      │
                                      ▼
                                  return null
```

The two APIs differ substantially in how they:

* Construct later attempts.
* Establish `WATCH`.
* Decide whether to call `exec()`.
* Interpret the callback return value.
* Clean up after errors.
* Handle detailed execution results.

---

# **2. API Comparison**

| Behavior                                           | `TransactionChain.retryOnAbort()` | `RawNodeRedis.withTransaction()`                                                          |
| -------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------- |
| Called on                                          | Existing transaction chain        | Redis client                                                                              |
| Callback signature                                 | `(tx, attempt)`                   | `({ redis, tx, attempt })`                                                                |
| Attempt numbering                                  | Zero-based                        | Zero-based                                                                                |
| Total attempts                                     | `retries + 1`                     | `options.retries + 1`                                                                     |
| First attempt chain                                | The existing chain                | A newly constructed chain                                                                 |
| Later attempt chain                                | `this.clone().reset()`            | A new `TransactionChain`                                                                  |
| Automatic `WATCH` option                           | No                                | `options.watch` array                                                                     |
| Automatically calls `exec()`                       | No                                | Yes, when the handler leaves the chain nonterminal                                        |
| Automatically discards an empty early-return chain | No                                | Yes                                                                                       |
| Retries thrown errors                              | No                                | No                                                                                        |
| Retry sentinel                                     | Exact `null`                      | Exact `null`                                                                              |
| Delay or backoff                                   | None                              | None                                                                                      |
| Dedicated retry event                              | None                              | None                                                                                      |
| Error-path disposal                                | No coordinator-level disposal     | Best-effort `dispose()` before rethrow                                                    |
| Detailed-result retry caveat                       | Yes                               | Yes, but behavior differs                                                                 |
| Package-public status                              | Not established                   | Public instance integration on current `RawNodeRedis`; package entrypoint not established |

The current client implementation and its transaction overloads are defined in `src/redis/client.js`. 

---

# **3. `retryOnAbort(retries, fn)`**

## **3.1 Signature**

```js
async retryOnAbort(retries, fn)
```

## **3.2 Classification**

| Aspect                                      | Contract                                                                |
| ------------------------------------------- | ----------------------------------------------------------------------- |
| API classification                          | Public instance API                                                     |
| Return type                                 | Promise                                                                 |
| Callback arguments                          | Attempt transaction and zero-based attempt number                       |
| Redis I/O performed directly by coordinator | None                                                                    |
| Automatic transaction construction          | Only for attempts after attempt `0`                                     |
| Automatic `WATCH`                           | No                                                                      |
| Automatic `exec()`                          | No                                                                      |
| Automatic discard                           | No                                                                      |
| Automatic disposal                          | No                                                                      |
| Retry condition                             | Callback-controlled exact `null`, subject to executed-result precedence |

---

# **4. Retry-Count Normalization**

The method normalizes `retries` with:

```js
const max =
  Number.isSafeInteger(Number(retries)) &&
  Number(retries) >= 0
    ? Number(retries)
    : 0;
```

The loop then runs:

```js
for (let attempt = 0; attempt <= max; attempt++)
```

`retries` therefore means the number of attempts **after** the initial attempt.

| `retries` input | Normalized retries | Attempt numbers | Total attempts |
| --------------- | -----------------: | --------------- | -------------: |
| `0`             |                `0` | `0`             |            `1` |
| `2`             |                `2` | `0`, `1`, `2`   |            `3` |
| `'2'`           |                `2` | `0`, `1`, `2`   |            `3` |
| `-1`            |                `0` | `0`             |            `1` |
| `1.5`           |                `0` | `0`             |            `1` |
| `NaN`           |                `0` | `0`             |            `1` |
| `Infinity`      |                `0` | `0`             |            `1` |

There is no upper bound imposed by `retryOnAbort()` beyond JavaScript safe-integer validation. Large retry counts can therefore cause many sequential callback invocations.

---

# **5. Attempt Construction**

## **5.1 Attempt zero**

The first callback receives the same chain on which `retryOnAbort()` was called:

```js
const tx = attempt === 0
  ? this
  : this.clone().reset();
```

Attempt zero therefore inherits the chain’s current:

* Transaction ID.
* Pipeline.
* Watched-key metadata.
* Key hints.
* State.
* Results and errors.
* Route and lease state.

`retryOnAbort()` performs no entry-state validation. Calling it on an already executed, discarded, failed, or partially configured chain is mechanically possible, although the callback remains subject to the chain’s ordinary method guards.

## **5.2 Attempts after zero**

Every later attempt receives:

```js
this.clone().reset()
```

That sequence:

1. Constructs a new `TransactionChain`.
2. Assigns a new transaction ID.
3. Initially shallow-copies the original pipeline, watched keys, and active hints.
4. Immediately calls `reset()`.
5. Clears the copied pipeline and watched-key state.
6. Restores key hints from the normalized `options.keys` baseline.
7. Clears result, error, route, and terminal-state fields.

The retry chain therefore does **not** preserve the first attempt’s runtime plan.

| State from the original chain                 | Present in later retry chain? |
| --------------------------------------------- | ----------------------------: |
| Client reference                              |                           Yes |
| Normalized transaction options                |                           Yes |
| Initial constructor `options.keys`            |                           Yes |
| Commands queued before retry                  |                            No |
| Commands added during a previous attempt      |                            No |
| Runtime hints added with `key()` or `keys()`  |                            No |
| Watched-key metadata                          |                            No |
| Redis-side `WATCH`                            |                            No |
| Control Promises                              |                            No |
| Persistent route key                          |                            No |
| Active lease                                  |                            No |
| Cached execution client                       |                            No |
| Last result or error                          |                            No |
| Executed, discarded, failed, or aborted flags |                            No |
| Transaction ID                                |                        New ID |

> **Rebuild every attempt**
>
> A reliable callback should construct the complete watch/read/build/execute lifecycle every time. Pre-queueing commands only on the original chain produces a different first attempt from later attempts.

---

# **6. Exact `retryOnAbort()` Decision Logic**

After the callback resolves:

```js
last = await fn(tx, attempt);
```

the method applies two checks:

```js
if (tx.isExecuted()) {
  const result = tx.lastResult();
  if (result !== null) return result;
}

if (last !== null) return last;
```

A new attempt occurs only when neither check returns.

## **6.1 Decision matrix**

| Transaction after callback | `tx.lastResult()`                  | Callback result      | Coordinator behavior         |
| -------------------------- | ---------------------------------- | -------------------- | ---------------------------- |
| Executed                   | Non-`null`                         | Any value            | Returns `tx.lastResult()`    |
| Executed                   | `null`                             | `null`               | Retries when attempts remain |
| Executed                   | `null`                             | Any non-`null` value | Returns callback value       |
| Not executed               | Not consulted                      | `null`               | Retries when attempts remain |
| Not executed               | Not consulted                      | Any non-`null` value | Returns callback value       |
| Discarded                  | Not consulted unless also executed | `null`               | Retries                      |
| Discarded                  | Not consulted                      | Non-`null`           | Returns callback value       |

JavaScript `undefined` is not equal to `null`.

Therefore:

```js
return undefined;
```

stops retrying.

## **6.2 The method does not directly inspect `isAborted()`**

Despite its name, `retryOnAbort()` does not call:

```js
tx.isAborted()
```

It uses:

```txt
tx.isExecuted() && tx.lastResult() === null
```

together with the callback’s exact `null` return.

A callback can therefore trigger another attempt without executing Redis at all:

```js
await tx.retryOnAbort(2, async () => {
  return null;
});
```

That callback runs three times and the method ultimately returns `null`.

---

# **7. Return-Value Precedence**

When a transaction executed successfully with a non-null final result, that raw result takes precedence over the callback’s return value.

```js
const value = await tx.retryOnAbort(2, async (attemptTx) => {
  const result = await attemptTx.exec();

  return {
    applicationValue: true,
    result,
  };
});
```

When `result` is non-null, `value` is:

```js
attemptTx.lastResult()
```

not the callback’s object.

This precedence means `retryOnAbort()` is primarily a raw transaction-result coordinator once the callback executes a transaction successfully.

---

# **8. Detailed-Result Behavior**

Detailed mode requires special handling.

```js
const detail = await attemptTx.exec({
  detailed: true,
});
```

After detailed execution:

```js
attemptTx.lastResult() === detail.results
```

The chain stores the raw final `EXEC` result rather than the detailed wrapper.

## **8.1 Successful detailed execution**

When `detail.results` is non-null:

```txt
tx.isExecuted()       true
tx.lastResult()       raw EXEC results
callback return       ignored by retryOnAbort()
final coordinator     raw EXEC results
```

`retryOnAbort()` does not return the detailed wrapper on this path.

## **8.2 Aborted detailed execution**

When Redis produces an optimistic abort:

```txt
detail.aborted        true
detail.results        null
tx.lastResult()       null
```

Returning the detailed object stops retries because the object is not `null`:

```js
return detail; // Stops, even when detail.aborted === true.
```

To request another attempt:

```js
return detail.aborted
  ? null
  : detail;
```

However, on the successful branch, `retryOnAbort()` still returns the raw `tx.lastResult()` instead of `detail`.

If detailed metadata must be retained, application code must store it separately.

---

# **9. Cleanup and Failure Behavior of `retryOnAbort()`**

`retryOnAbort()` does not contain a `try`/`catch` or `finally` block around the callback.

## **9.1 Callback rejection**

When the callback throws or returns a rejected Promise:

* `retryOnAbort()` rejects immediately.
* No later attempt runs.
* The error is passed through unchanged.
* The coordinator does not call `discard()`.
* The coordinator does not call `dispose()`.
* The coordinator does not emit a retry-specific error event.

## **9.2 Returning `null` without terminal cleanup**

A callback can initiate `WATCH`, acquire a lease, and then return `null`:

```js
await tx.retryOnAbort(2, async (attemptTx) => {
  await attemptTx.watchNow('key:{42}');

  return null;
});
```

In that pattern, `retryOnAbort()` starts the next attempt without disposing the previous attempt.

Potential retained state includes:

* Redis-side watched keys.
* A transaction-role lease.
* A cached execution client.
* Stored control Promises.

> **Attempt cleanup requirement**
>
> Before returning `null`, each callback attempt should normally reach `exec()`, `discard()`, or an explicit `dispose()` path. `retryOnAbort()` does not clean up an abandoned attempt.

A normal `EXEC === null` path is different: `exec()` completes and releases its optional lease in its own `finally` block.

---

# **10. What `retryOnAbort()` Does Not Implement**

| Capability                                        | Status                                        |
| ------------------------------------------------- | --------------------------------------------- |
| Automatically call `watch()` or `watchNow()`      | ❌ Not implemented                             |
| Replay an earlier `WATCH`                         | ❌ Not implemented                             |
| Copy queued commands into later attempts          | ❌ Cleared by `reset()`                        |
| Automatically call `exec()`                       | ❌ Not implemented                             |
| Automatically call `discard()`                    | ❌ Not implemented                             |
| Automatically call `dispose()`                    | ❌ Not implemented                             |
| Retry thrown errors                               | ❌ Not implemented                             |
| Retry timeouts or connection errors automatically | ❌ Not implemented                             |
| Retry only verified optimistic aborts             | ❌ Callback `null` can retry without execution |
| Delay, exponential backoff, or jitter             | ❌ Not implemented                             |
| Attempt timeout covering the whole retry loop     | ❌ Not implemented                             |
| Idempotency verification                          | ❌ Not implemented                             |
| Exactly-once execution                            | ❌ Not established                             |
| Rollback                                          | ❌ Not implemented                             |
| Dedicated retry events                            | ❌ Not implemented                             |

---

# **11. Example: Correct `retryOnAbort()` Optimistic Update**

This example ensures that every attempt performs a complete watch/read/build/execute lifecycle.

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

const key = 'counter:{orders}';
const retryCoordinator = redis.multi();

try {
  const results = await retryCoordinator.retryOnAbort(
    3,
    async (attemptTx, attempt) => {
      await attemptTx.watchNow(key);

      const rawCurrent = await redis.sendCommand([
        'GET',
        key,
      ]);

      const textCurrent = Buffer.isBuffer(rawCurrent)
        ? rawCurrent.toString('utf8')
        : rawCurrent;

      const current = textCurrent == null
        ? 0
        : Number(textCurrent);

      attemptTx.set(
        key,
        String(current + 1),
      );

      const execResult = await attemptTx.exec();

      console.log('Attempt:', attempt);

      // A null EXEC result requests another attempt.
      return execResult;
    },
  );

  if (results === null) {
    console.log('All attempts ended in an optimistic conflict.');
  } else {
    console.log('Committed EXEC results:', results);
  }
} finally {
  await retryCoordinator.dispose();
  await redis.close({ drain: true });
}
```

## **11.1 Attempt sequence**

Each attempt performs:

```txt
WATCH counter:{orders}
GET counter:{orders}
MULTI
SET counter:{orders} <next-value>
EXEC
```

The `GET` is a direct client command and is not queued inside `MULTI`.

## **11.2 Return shape**

| Outcome                                          | `retryOnAbort()` result |
| ------------------------------------------------ | ----------------------- |
| An attempt executes with non-null `EXEC` results | Raw final result array  |
| Every attempt produces `EXEC === null`           | `null`                  |
| Callback or transaction rejects                  | Rejected Promise        |

## **11.3 Limitations**

* There is no delay between conflicts.
* The read and application computation repeat.
* The callback must be safe to invoke several times.
* Redis optimistic locking does not make arbitrary external side effects idempotent.
* An error is not retried.

---

# **12. `RawNodeRedis.withTransaction(options, handler)`**

## **12.1 Signature**

```js
async withTransaction(options = {}, handler)
```

## **12.2 Handler signature**

```js
async function handler({
  redis,
  tx,
  attempt,
}) {}
```

| Field     | Meaning                                                             |
| --------- | ------------------------------------------------------------------- |
| `redis`   | The `RawNodeRedis` instance on which `withTransaction()` was called |
| `tx`      | A new `TransactionChain` for the current attempt                    |
| `attempt` | Zero-based attempt number                                           |

## **12.3 Missing-handler error**

When `handler` is not a function, the method rejects with a native `TypeError`:

```txt
withTransaction(options, handler) expects a handler function.
```

No `TransactionChainError` code is created for this validation.

---

# **13. `withTransaction()` Coordinator Options**

Two options are consumed directly by the coordinator:

| Option    | Accepted input                  |            Default | Meaning                                                     |
| --------- | ------------------------------- | -----------------: | ----------------------------------------------------------- |
| `retries` | Number-convertible safe integer |                `0` | Number of attempts after the initial attempt                |
| `watch`   | Array                           | No automatic watch | Keys passed to `watchNow()` before every handler invocation |

All recognized `TransactionChain` options are also forwarded to every new chain.

The same options object is passed to automatic `tx.exec(options)`, so these execution options also apply:

```txt
detailed
timeoutMs
signal
```

## **13.1 Retry normalization**

```js
const retries = Number.isSafeInteger(Number(options.retries))
  ? Math.max(0, Number(options.retries))
  : 0;
```

Negative safe integers become `0`.

## **13.2 WATCH normalization**

Automatic watch setup occurs only when:

```js
Array.isArray(options.watch) &&
options.watch.length > 0
```

A single non-array key is ignored:

```js
{
  watch: 'key:{42}',
}
```

Use:

```js
{
  watch: ['key:{42}'],
}
```

The keys are watched again on every attempt because each attempt receives a new chain.

---

# **14. Exact `withTransaction()` Attempt Lifecycle**

```txt
construct new TransactionChain
          │
          ▼
options.watch is a non-empty array?
          │
          ├─ yes ─► await tx.watchNow(...options.watch)
          │
          └─ no
          │
          ▼
await handler({ redis, tx, attempt })
          │
          ▼
inspect transaction and handler result
          │
          ├─ tx executed or discarded
          │      └─► use handler result
          │
          ├─ handler returned non-undefined
          │   and tx.isEmpty()
          │      └─► discard, then use handler result
          │
          └─ otherwise
                 └─► await tx.exec(options)
          │
          ▼
result === null?
          │
          ├─ yes ─► construct next attempt
          └─ no  ─► return result
```

Every attempt receives:

* A new transaction ID.
* A new command queue.
* A new watched-key list.
* A new control ledger.
* No copied route key.
* No copied lease.
* The same client reference.
* The same normalized transaction configuration.

---

# **15. Handler-Result Decision Matrix**

The result returned by the handler does not always become the result returned by `withTransaction()`.

| State after handler        | Handler result  | Coordinator action       | Attempt result   |
| -------------------------- | --------------- | ------------------------ | ---------------- |
| `tx.isExecuted()` is true  | Any             | No automatic execution   | Handler result   |
| `tx.isDiscarded()` is true | Any             | No automatic discard     | Handler result   |
| Nonterminal and empty      | Non-`undefined` | Calls `tx.discard()`     | Handler result   |
| Nonterminal and empty      | `undefined`     | Calls `tx.exec(options)` | Execution result |
| Nonterminal and non-empty  | Any value       | Calls `tx.exec(options)` | Execution result |

## **15.1 Handler result is ignored for a non-empty automatic transaction**

```js
await redis.withTransaction({}, async ({ tx }) => {
  tx.set('key:{42}', 'value');

  return 'application-value';
});
```

Because the transaction is non-empty and nonterminal, the coordinator calls `tx.exec(options)` and returns the execution result. The string is ignored.

## **15.2 Non-undefined empty result is an early-return path**

```js
await redis.withTransaction({}, async () => {
  return 'nothing-to-change';
});
```

The transaction is empty, so the coordinator:

1. Calls `tx.discard()`.
2. Returns `'nothing-to-change'`.

This also applies to a watched but command-empty transaction because `tx.isEmpty()` examines only the command pipeline. `discard()` then performs the watched-key cleanup path.

## **15.3 Undefined empty result executes the empty transaction path**

```js
await redis.withTransaction({}, async () => {
  // No return and no commands.
});
```

The coordinator calls `tx.exec(options)`.

With no watched keys, the transaction’s empty fast path returns:

```js
[]
```

---

# **16. Exact Retry Condition in `withTransaction()`**

After each attempt:

```js
if (lastResult !== null) return lastResult;
```

The coordinator retries only when its selected attempt result is exactly `null`.

It does not inspect:

```txt
tx.isAborted()
tx.state()
tx.lastError()
detailedResult.aborted
Error elements inside an EXEC result array
```

## **16.1 Automatic execution path**

When the handler leaves a nonterminal chain, `lastResult` is the value returned by:

```js
await tx.exec(options)
```

With normal, non-detailed execution:

```txt
EXEC array  → stop
EXEC null   → retry
```

## **16.2 Manual execution path**

When the handler calls `tx.exec()` itself, `tx.isExecuted()` is true after the handler.

The retry sentinel is then the **handler’s return value**, not `tx.lastResult()`.

Correct manual pattern:

```js
return await tx.exec();
```

A raw optimistic abort produces `null`, so the coordinator retries.

Dangerous pattern:

```js
await tx.exec();

return null;
```

That return requests a retry even when `EXEC` succeeded, potentially repeating already committed commands.

Another non-retrying pattern:

```js
await tx.exec();

// `undefined !== null`, so no retry occurs—even if EXEC returned null.
```

## **16.3 Manual discard path**

If the handler discards and returns `null`, the coordinator retries:

```js
await tx.discard();

return null;
```

A discard is therefore not itself a stop condition. The handler’s return value controls the loop.

---

# **17. Detailed-Mode Retry Caveat**

When the coordinator automatically invokes:

```js
tx.exec(options)
```

and:

```js
options.detailed === true
```

an optimistic abort returns a detailed object:

```js
{
  ok: false,
  aborted: true,
  results: null,
  // ...
}
```

That object is not `null`.

Therefore, automatic `withTransaction()` retry stops after the first detailed abort.

```js
await redis.withTransaction(
  {
    watch: [key],
    retries: 3,
    detailed: true,
  },
  async ({ tx }) => {
    tx.incr(key);
  },
);
```

Current behavior:

```txt
EXEC returns null externally
TransactionChain returns detailed object
withTransaction sees non-null object
retry loop stops
```

> **Current-source limitation**
>
> Automatic retries and automatic detailed-result mode do not combine through the strict-null check.

## **17.1 Detailed results with explicit abort mapping**

Manually execute and map the abort back to the coordinator’s `null` sentinel:

```js
const detail = await redis.withTransaction(
  {
    watch: ['counter:{orders}'],
    retries: 3,
  },
  async ({ tx }) => {
    tx.incr('counter:{orders}');

    const attemptDetail = await tx.exec({
      detailed: true,
    });

    return attemptDetail.aborted
      ? null
      : attemptDetail;
  },
);
```

Behavior:

* An aborted detailed attempt returns `null` to the coordinator and retries.
* A successful detailed attempt returns the detailed object.
* A thrown execution error still stops the loop.

---

# **18. Errors and Cleanup in `withTransaction()`**

The attempt body is wrapped in:

```js
try {
  // watch, handler, discard or exec
} catch (error) {
  await tx.dispose?.().catch?.(() => {});
  throw error;
}
```

## **18.1 Error behavior**

Any error from:

* Automatic `watchNow()`.
* The handler.
* Automatic `discard()`.
* Automatic `exec()`.
* Manual transaction operations invoked by the handler.

causes:

1. Best-effort `tx.dispose()`.
2. Suppression of any disposal rejection.
3. Rethrow of the original error.
4. No additional retry attempt.

The coordinator does not wrap the error.

## **18.2 Normal-path cleanup**

`withTransaction()` does not call `dispose()` after every successful attempt. It relies on:

* `exec()` to release its optional lease.
* `discard()` to release its optional lease.
* A handler’s manually invoked terminal operation to manage its lifecycle.

A normal `EXEC === null` attempt has still completed `exec()` and therefore reaches its lease-release `finally`.

## **18.3 Empty-fast-path lease edge case**

The transaction’s empty `exec()` fast path does not release an already acquired lease.

A handler that manually:

1. Acquires a lease through `WATCH`.
2. Calls `UNWATCH`.
3. Calls empty `exec()`.
4. Returns normally.

can leave the chain executed while retaining its lease. Because `withTransaction()` does not call `dispose()` on the normal manually executed path, that unusual sequence does not receive an additional coordinator cleanup call.

Use a direct early return and let `withTransaction()` call `discard()`, or explicitly dispose such a manually managed lifecycle.

---

# **19. No Retry on Errors**

Both retry coordinators distinguish an optimistic `null` result from an error.

| Outcome                                                 | `retryOnAbort()`        | `withTransaction()`            |
| ------------------------------------------------------- | ----------------------- | ------------------------------ |
| Raw `EXEC` result is non-null                           | Returns                 | Returns                        |
| Raw `EXEC` result is `null` and callback exposes `null` | Retries                 | Retries                        |
| Handler throws                                          | Rejects immediately     | Disposes attempt, then rejects |
| `WATCH` rejects                                         | Rejects immediately     | Disposes attempt, then rejects |
| `exec()` rejects                                        | Rejects immediately     | Disposes attempt, then rejects |
| Local timeout                                           | Rejects immediately     | Disposes attempt, then rejects |
| AbortSignal rejection                                   | Rejects immediately     | Disposes attempt, then rejects |
| Error object inside fulfilled `EXEC` array              | Returns array; no retry | Returns array; no retry        |

Neither API implements retry classification for transient versus permanent errors.

---

# **20. Timing, Backoff, and Cancellation**

## **20.1 Sequential attempts**

Both methods await each callback and transaction result before constructing the next attempt.

Attempts do not overlap.

## **20.2 No delay**

There is no:

```txt
setTimeout
backoff
jitter
yield
rate limit
retry-after handling
```

between attempts.

A frequently conflicting transaction can therefore retry immediately.

## **20.3 Timeout scope**

For `withTransaction()`:

* `options.timeoutMs` is passed to each automatic `exec()`.
* The timeout applies separately to each attempt’s transaction execution.
* It is not a deadline for the whole retry loop.
* Time spent inside the handler before `exec()` is not covered by the transaction timeout helper.

For `retryOnAbort()`:

* The coordinator itself has no timeout option.
* Any timeout must be supplied by the callback to `exec()` or its own operations.

## **20.4 AbortSignal scope**

For `withTransaction()`:

* `options.signal` is passed to automatic `exec()`.
* It is not passed to the coordinator’s automatic `watchNow()`.
* The same signal object is reused across attempts.
* An abort causes rejection rather than another retry.

For `retryOnAbort()`, signal handling is entirely callback-controlled.

---

# **21. `RawNodeRedis.transaction()` and `tx()` Overloads**

The current client exposes several integration forms.

## **21.1 Builder form**

```js
redis.transaction(options)
redis.tx(options)
redis.multi(options)
```

All return a new `TransactionChain`.

```js
const tx = redis.transaction({
  isolate: true,
});

tx.set('key:{42}', 'value');

const results = await tx.exec();
```

## **21.2 Handler-only form**

```js
redis.transaction(handler)
redis.tx(handler)
```

The handler receives only the chain:

```js
const results = await redis.transaction(
  async (tx) => {
    tx
      .set('key:{42}', 'value')
      .incr('counter:{42}');
  },
);
```

Internally, this delegates to:

```js
withTransaction({}, async ({ tx }) => handler(tx))
```

Consequences:

* No coordinator retries unless configured through another overload.
* No automatic `watch` option is available in this one-argument form.
* The callback receives `tx`, not the context object.
* The coordinator automatically executes the non-empty chain.

## **21.3 Options-and-handler form**

```js
redis.transaction(options, handler)
redis.tx(options, handler)
```

The handler receives the full context object:

```js
const results = await redis.transaction(
  {
    watch: ['counter:{orders}'],
    retries: 3,
  },
  async ({
    redis: attemptRedis,
    tx,
    attempt,
  }) => {
    console.log('Attempt:', attempt);

    const current = await attemptRedis.sendCommand([
      'GET',
      'counter:{orders}',
    ]);

    tx.set(
      'counter:{orders}',
      current == null ? '1' : String(Number(current) + 1),
    );
  },
);
```

## **21.4 Overload matrix**

| Call                                | Return             | Callback argument        |
| ----------------------------------- | ------------------ | ------------------------ |
| `multi(options)`                    | `TransactionChain` | Not applicable           |
| `transaction(options)`              | `TransactionChain` | Not applicable           |
| `tx(options)`                       | `TransactionChain` | Not applicable           |
| `transaction(handler)`              | Promise            | `tx`                     |
| `tx(handler)`                       | Promise            | `tx`                     |
| `transaction(options, handler)`     | Promise            | `{ redis, tx, attempt }` |
| `tx(options, handler)`              | Promise            | `{ redis, tx, attempt }` |
| `withTransaction(options, handler)` | Promise            | `{ redis, tx, attempt }` |

`multi()` does not implement a handler overload.

---

# **22. Example: Managed `withTransaction()` Retry**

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

const key = 'account:{42}:version';

try {
  const results = await redis.withTransaction(
    {
      watch: [key],
      retries: 3,
    },
    async ({
      redis: attemptRedis,
      tx,
      attempt,
    }) => {
      const rawVersion = await attemptRedis.sendCommand([
        'GET',
        key,
      ]);

      const textVersion = Buffer.isBuffer(rawVersion)
        ? rawVersion.toString('utf8')
        : rawVersion;

      const version = textVersion == null
        ? 0
        : Number(textVersion);

      tx.set(
        key,
        String(version + 1),
      );

      console.log('Attempt:', attempt);

      // No explicit exec().
      // withTransaction() executes this non-empty chain.
    },
  );

  if (results === null) {
    console.log('All configured attempts conflicted.');
  } else {
    console.log('Committed EXEC results:', results);
  }
} finally {
  await redis.close({ drain: true });
}
```

## **22.1 Per-attempt sequence**

```txt
WATCH account:{42}:version
GET account:{42}:version
MULTI
SET account:{42}:version <next-value>
EXEC
```

## **22.2 Retry behavior**

* A raw `EXEC` array stops the loop.
* Raw `EXEC === null` creates a fresh transaction and repeats.
* A rejection stops the loop.
* Attempts are numbered from `0` through `3`.

---

# **23. Example: Early Return with Automatic UNWATCH**

```js
import { Buffer } from 'node:buffer';

const outcome = await redis.withTransaction(
  {
    watch: ['account:{42}:status'],
  },
  async ({ redis: attemptRedis, tx }) => {
    const rawStatus = await attemptRedis.sendCommand([
      'GET',
      'account:{42}:status',
    ]);

    const status = Buffer.isBuffer(rawStatus)
      ? rawStatus.toString('utf8')
      : rawStatus;

    if (status === 'closed') {
      // The chain is command-empty and this value is non-undefined.
      // withTransaction() calls discard(), which clears WATCH state.
      return 'already-closed';
    }

    tx.set(
      'account:{42}:status',
      'closed',
    );
  },
);

console.log(outcome);
```

Behavior:

| Branch                        | Coordinator action | Return              |
| ----------------------------- | ------------------ | ------------------- |
| Status already closed         | `discard()`        | `'already-closed'`  |
| Status changed by transaction | Automatic `exec()` | Final `EXEC` result |

Returning `null` from the empty early-return branch would request another attempt after the discard.

---

# **24. Example: Manual Detailed Execution with Retries**

```js
const detail = await redis.withTransaction(
  {
    watch: ['inventory:{42}:count'],
    retries: 3,
  },
  async ({ tx, attempt }) => {
    tx.incrBy(
      'inventory:{42}:count',
      -1,
    );

    const attemptDetail = await tx.exec({
      detailed: true,
    });

    console.log({
      attempt,
      aborted: attemptDetail.aborted,
    });

    // Map the detailed abort object to the coordinator's null sentinel.
    return attemptDetail.aborted
      ? null
      : attemptDetail;
  },
);

if (detail === null) {
  console.log('All attempts conflicted.');
} else {
  console.log(detail.results);
}
```

The successful return is the detailed wrapper because the handler executed the transaction and `withTransaction()` uses the handler’s return value for a terminal chain.

This differs from `retryOnAbort()`, which returns `tx.lastResult()` after a successful execution.

---

# **25. Redis Request/Reply Separation**

## **25.1 `retryOnAbort()`**

| Layer                    | Behavior                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends      | No fixed command; the callback controls `WATCH`, reads, queue construction, `MULTI`, commands, `EXEC`, discard, and cleanup     |
| Redis normally replies   | ⚠️ **External Redis behavior:** `EXEC` normally returns an array or null after a watched-key conflict                           |
| `retryOnAbort()` exposes | Raw `tx.lastResult()` after successful execution, otherwise the callback value; exact null can trigger another callback attempt |

## **25.2 `withTransaction()` with automatic watch and execution**

| Layer                       | Behavior                                                                                                                                                                                 |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends         | On each attempt, optional immediate `WATCH`; callback-controlled direct commands; then automatic `MULTI`, queued commands, and `EXEC`, unless the chain is discarded or already terminal |
| Redis normally replies      | ⚠️ **External Redis behavior:** WATCH acknowledgement, `MULTI` acknowledgement, `QUEUED` replies, then an `EXEC` result array or null                                                    |
| `withTransaction()` exposes | Handler result for handler-managed terminal or empty early-return paths; otherwise the result returned by `tx.exec(options)`                                                             |

## **25.3 Optimistic conflict**

| Layer                  | Behavior                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | A normal watched transaction attempt                                                          |
| Redis normally replies | ⚠️ **External Redis behavior:** null from `EXEC` when the optimistic condition is invalidated |
| Coordinator behavior   | Another attempt occurs only when the coordinator-selected JavaScript result is exactly `null` |

---

# **26. Selecting a Coordinator**

| Requirement                                                     | Prefer                                                  |
| --------------------------------------------------------------- | ------------------------------------------------------- |
| Start from an existing transaction object                       | `retryOnAbort()`                                        |
| Callback must control every `WATCH`, `exec()`, and cleanup step | `retryOnAbort()`                                        |
| Fresh transaction for every attempt                             | `withTransaction()`                                     |
| Automatic `watchNow()` on every attempt                         | `withTransaction({ watch: [...] })`                     |
| Automatic execution of queued commands                          | `withTransaction()`                                     |
| Automatic empty early-return discard                            | `withTransaction()`                                     |
| Best-effort disposal when callback throws                       | `withTransaction()`                                     |
| Preserve a detailed object after successful manual execution    | `withTransaction()` with explicit abort-to-null mapping |
| Return the raw final `EXEC` result after callback execution     | `retryOnAbort()`                                        |
| Error retries, backoff, or transient-error classification       | Neither API implements this                             |

---

# **27. Retry Safety**

A retry repeats application code, not only Redis protocol commands.

The callback can perform:

* Reads.
* Calculations.
* Logging.
* Metrics updates.
* Calls to other services.
* Local mutations.
* Redis commands outside the transaction.
* Other observable side effects.

Neither coordinator rolls those actions back.

> **Idempotency requirement**
>
> A callback used with retries should not assume it runs once. External side effects must be designed separately when repetition would be unsafe.

A timeout, connection failure, or AbortSignal rejection is not converted into a retry. Once Redis commands have been admitted, delivery or execution may be ambiguous, so automatically repeating them would not be safe without application-specific evidence.

---

# **28. Operational Caveats**

| Caveat                                                                 | Current behavior                                                    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Retry sentinel is strict null                                          | `undefined`, `false`, `0`, `''`, arrays, and objects stop retrying  |
| `retryOnAbort()` does not inspect `isAborted()`                        | Callback null can retry without any Redis execution                 |
| `retryOnAbort()` reuses the original chain on attempt zero             | Existing commands and state affect only the first attempt           |
| Later `retryOnAbort()` attempts are reset                              | Commands, watches, runtime hints, and route state are not preserved |
| `retryOnAbort()` does not dispose abandoned attempts                   | Callback must reach cleanup before returning null                   |
| Successful execution overrides the callback result in `retryOnAbort()` | Raw `lastResult()` is returned                                      |
| `withTransaction()` uses a fresh chain every attempt                   | Transaction IDs and resources differ                                |
| `withTransaction()` automatic watch requires an array                  | Scalar `watch` values are ignored                                   |
| Manual execution changes `withTransaction()` result precedence         | Handler return becomes the retry sentinel                           |
| Manual success followed by `return null` retries                       | This can repeat an already committed operation                      |
| Manual abort followed by implicit `undefined` does not retry           | `undefined !== null`                                                |
| Auto-exec detailed abort does not retry                                | The detailed wrapper is non-null                                    |
| Empty non-undefined return causes discard                              | This includes a watched but command-empty chain                     |
| Empty undefined return causes execution                                | It can produce the empty fast-path `[]`                             |
| Errors are never retried                                               | Both coordinators stop immediately                                  |
| Attempts have no delay                                                 | Conflicts retry immediately                                         |
| Timeout is not a whole-loop deadline                                   | It applies per execution attempt                                    |
| No retry-specific event exists                                         | Underlying transaction events can still fire                        |
| Result arrays containing Redis Error objects are non-null              | They do not trigger retry                                           |
| Redis rollback is not provided                                         | Repeating application work remains caller-controlled                |

---

# **29. Retry Coordination Invariants**

1. Both coordinators use zero-based attempt numbers.
2. `retries` means additional attempts after attempt zero.
3. Invalid retry counts normalize to zero.
4. Attempts run sequentially.
5. No retry delay or backoff is introduced.
6. Exact `null` is the only continuation sentinel.
7. `undefined` stops retrying.
8. Errors stop retrying.
9. Neither coordinator retries a nested Error inside a fulfilled `EXEC` array.
10. `retryOnAbort()` uses the existing chain for attempt zero.
11. Later `retryOnAbort()` attempts use `clone().reset()`.
12. Those reset attempts do not retain commands or server-side watch state.
13. `retryOnAbort()` does not automatically execute the callback’s transaction.
14. A successful executed transaction makes `retryOnAbort()` return `lastResult()`.
15. An aborted execution retries only when the callback also returns null.
16. `retryOnAbort()` does not automatically dispose callback attempts.
17. `withTransaction()` constructs a new chain for every attempt.
18. `options.watch` is applied with `watchNow()` before each handler invocation.
19. The handler receives `{ redis, tx, attempt }`.
20. A handler-only `transaction()` or `tx()` overload receives just `tx`.
21. `withTransaction()` trusts the handler result after manual execution or discard.
22. A non-empty nonterminal chain is automatically executed.
23. A non-undefined empty nonterminal chain is automatically discarded.
24. An undefined empty chain is automatically executed.
25. `withTransaction()` retries only when its selected attempt result is null.
26. Automatic detailed execution prevents strict-null abort retry.
27. Manual detailed execution can map `aborted` to null.
28. `withTransaction()` performs best-effort disposal only on an error path.
29. Disposal failure during that error path is swallowed.
30. Neither coordinator establishes idempotency, rollback, exactly-once behavior, or safe repetition after ambiguous delivery.

Reply: “Begin Chapter 12” to continue.
