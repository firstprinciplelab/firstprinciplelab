# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 10 — Inspection, Preview, Redaction, Clone, Reset, and State Queries**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/utils/crc16.js`
> Source status: Current source verified for this chapter. 

`TransactionChain` provides local inspection APIs for examining queued commands, constructing a conceptual transaction sequence, producing a partially redacted diagnostic preview, and reading lifecycle state. It also provides three distinct local mutation mechanisms:

* `clear()` removes queued commands while preserving the surrounding lifecycle.
* `reset()` reinitializes most local transaction state on the same Proxy and transaction ID.
* `clone()` creates a new Proxy-backed transaction with a new ID and shallow copies of selected planning state.

None of these methods sends an ordinary Redis transaction command. Inspection is not execution, cloning does not replay `WATCH`, and resetting is not resource cleanup.

---

# **1. API Overview**

| Member                     | Classification                     | Purpose                                                               | Returns                 | Redis I/O |
| -------------------------- | ---------------------------------- | --------------------------------------------------------------------- | ----------------------- | --------: |
| `length`                   | Public instance getter             | Current queued-command count                                          | Number                  |      None |
| `pipeline`                 | Visible but unstable mutable field | Live command-array storage                                            | Array                   |      None |
| `commands()`               | Public instance API                | Snapshot queued commands                                              | Array of command arrays |      None |
| `toPipeline(options = {})` | Public instance API                | Construct a conceptual `WATCH`/`MULTI`/commands/`EXEC` representation | Array of command arrays |      None |
| `preview(options = {})`    | Public instance API                | Produce diagnostic metadata and command previews                      | Preview object          |      None |
| `clear()`                  | Public instance API                | Remove queued commands only                                           | Transaction Proxy       |      None |
| `reset()`                  | Public instance API                | Reset most local transaction state                                    | Transaction Proxy       |      None |
| `clone()`                  | Public instance API                | Create a new transaction from shallow-copied planning state           | New Transaction Proxy   |      None |
| `isEmpty()`                | Public instance API                | Test whether `pipeline.length === 0`                                  | Boolean                 |      None |
| `isExecuted()`             | Public instance API                | Read the executed flag                                                | Boolean                 |      None |
| `isDiscarded()`            | Public instance API                | Read the discarded flag                                               | Boolean                 |      None |
| `isAborted()`              | Public instance API                | Read the `EXEC === null` abort flag                                   | Boolean                 |      None |
| `state()`                  | Public instance API                | Read the local state string                                           | String                  |      None |
| `lastResult()`             | Public instance API                | Read the last final `EXEC` result                                     | Any                     |      None |
| `lastError()`              | Public instance API                | Read the last error caught by the main execution phase                | Error or `null`         |      None |

The inspection, mutation, cloning, and state-query methods are implemented directly by the target module. 

---

# **2. Inspection Mental Model**

```txt
live transaction target
      │
      ├─ pipeline ───────────────► live mutable Array
      │
      ├─ length ─────────────────► live command count
      │
      ├─ commands() ─────────────► shallow command snapshot
      │
      ├─ toPipeline() ───────────► conceptual protocol sequence
      │
      ├─ preview() ──────────────► diagnostic snapshot
      │                              ├─ state/counts
      │                              ├─ slots/route key
      │                              ├─ optional value redaction
      │                              └─ current watched-key representation
      │
      ├─ state queries ──────────► local flags and stored outcome
      │
      ├─ clear() ────────────────► same lifecycle, empty command queue
      │
      ├─ reset() ────────────────► same Proxy and ID, local state reinitialized
      │
      └─ clone() ────────────────► new Proxy and ID, selected state copied
```

These representations answer different questions:

| Question                                                                   | Appropriate API                      |
| -------------------------------------------------------------------------- | ------------------------------------ |
| How many commands are currently queued?                                    | `length`                             |
| What exact local command arrays are queued?                                | `commands()`                         |
| What would a conceptual transaction sequence look like?                    | `toPipeline()`                       |
| What can be logged or inspected with limited value masking?                | `preview()`                          |
| Has the transaction completed, aborted, failed, or been discarded locally? | State-query methods                  |
| How do I remove only the queued commands?                                  | `clear()`                            |
| How do I reinitialize this same transaction object?                        | `reset()`, after appropriate cleanup |
| How do I create a separate local copy?                                     | `clone()`                            |

---

# **3. `length` and the Visible `pipeline`**

## **3.1 `length`**

### **Signature**

```js
get length()
```

The getter returns:

```js
this.pipeline.length
```

It counts only queued command arrays.

It does not count:

* `WATCH` operations.
* `UNWATCH` operations.
* `MULTI`.
* `EXEC`.
* Explicit key hints.
* Stored control Promises.
* An active transaction-role lease.

```js
tx.watch('account:{42}');
console.log(tx.length); // 0

tx.set('account:{42}', 'ready');
console.log(tx.length); // 1
```

The first call initiates an immediate control command, but it does not enter the ordinary pipeline.

## **3.2 `pipeline`**

`pipeline` is initialized as a normal public property:

```js
this.pipeline = [];
```

It is therefore runtime-visible and mutable:

```js
console.log(tx.pipeline);
```

However, direct mutation bypasses normal safeguards:

```js
tx.pipeline.push(['SET', 'key', 'value']);
```

This bypasses:

* Mutable-state validation.
* `commandLimit`.
* Command-name normalization.
* `raw()` array validation.
* Typed-helper flattening.
* `transaction:queued` event delivery.

Treat `pipeline` as **visible but unstable storage**, not the preferred command-building API.

---

# **4. `commands()`**

## **4.1 Signature**

```js
commands()
```

## **4.2 Return value**

Returns a new outer array containing a shallow copy of every queued command array:

```js
return this.pipeline.map((cmd) => cmd.slice());
```

Example:

```js
tx
  .set('account:{42}:status', 'ready')
  .incr('account:{42}:version');

console.log(tx.commands());
// [
//   ['SET', 'account:{42}:status', 'ready'],
//   ['INCR', 'account:{42}:version']
// ]
```

## **4.3 Copy boundary**

```txt
pipeline outer array          copied
each command outer array      copied
Buffer arguments              shared
objects                       shared
nested arrays                 shared
Map instances                 shared
typed arrays                  shared
primitive values              copied by value
```

Changing the returned command-array structure does not change the queued command-array structure:

```js
const copy = tx.commands();

copy[0][0] = 'GET';

console.log(tx.pipeline[0][0]);
// 'SET'
```

Reference values remain shared:

```js
const payload = Buffer.from('ready');

tx.set('account:{42}:status', payload);

const copy = tx.commands();

console.log(copy[0][2] === payload);          // true
console.log(copy[0][2] === tx.pipeline[0][2]); // true
```

Mutating that Buffer would affect the value later observed through both representations.

## **4.4 What `commands()` excludes**

The result does not include:

```txt
WATCH
UNWATCH
MULTI
EXEC
route key
key hints
slot information
execution results
state metadata
```

## **4.5 State and side effects**

`commands()`:

* Is synchronous.
* Does not validate client capabilities.
* Does not validate Redis command syntax.
* Does not validate Cluster slots.
* Does not change transaction state.
* Does not emit an event.
* Can be called before, during, or after execution.
* Does not redact values.

> **Security note**
>
> `commands()` always exposes raw queued arguments. Constructor-level `redact` settings do not affect it.

---

# **5. `toPipeline(options = {})`**

## **5.1 Signature**

```js
toPipeline(options = {})
```

## **5.2 Option**

| Option         | Accepted behavior                | Default |
| -------------- | -------------------------------- | ------: |
| `includeWatch` | Enabled only when exactly `true` | `false` |

Use a literal boolean:

```js
tx.toPipeline({
  includeWatch: true,
});
```

A truthy value such as `1` or `'true'` does not enable the option because the source checks:

```js
options.includeWatch === true
```

## **5.3 Return shape**

The method constructs:

```txt
optional WATCH row
MULTI
command 1
command 2
...
EXEC
```

Example:

```js
tx
  .set('account:{42}:status', 'ready')
  .incr('account:{42}:version');

console.log(tx.toPipeline());
// [
//   ['MULTI'],
//   ['SET', 'account:{42}:status', 'ready'],
//   ['INCR', 'account:{42}:version'],
//   ['EXEC']
// ]
```

With current locally watched keys:

```js
console.log(tx.toPipeline({
  includeWatch: true,
}));
// [
//   ['WATCH', ...currentWatchedKeys],
//   ['MULTI'],
//   ...queuedCommands,
//   ['EXEC']
// ]
```

Each queued command array is shallow-copied.

## **5.4 This is a representation, not execution**

`toPipeline()` does not:

* Send `WATCH`.
* Send `MULTI`.
* Send queued commands.
* Send `EXEC`.
* Wait for control Promises.
* Acquire a transaction lease.
* Validate slots.
* Return Redis replies.

No Redis request/reply table is required for this method because it performs no Redis request.

## **5.5 Important differences from the real lifecycle**

### **Immediate WATCH history is not reconstructed**

Multiple calls:

```js
tx.watch('key:{42}:a');
tx.watch('key:{42}:b');
```

initiate two immediate Redis controls:

```txt
WATCH key:{42}:a
WATCH key:{42}:b
```

`toPipeline({ includeWatch: true })` instead creates one current-state representation:

```txt
WATCH key:{42}:a key:{42}:b
```

It does not retain the historical control-command boundaries.

### **UNWATCH history is omitted**

After:

```js
await tx.unwatchNow();
```

the returned plan contains no `WATCH` or `UNWATCH` row because the local watched-key list is empty.

### **Empty transaction mismatch**

An entirely empty chain returns:

```js
[
  ['MULTI'],
  ['EXEC'],
]
```

from `toPipeline()`.

However, actual `exec()` uses its empty fast path when there are no commands and no watched keys, returning `[]` without sending either command.

### **Executed transactions remain inspectable**

Successful `exec()` does not clear `pipeline` or the local watched-key array. Therefore, `toPipeline()` can still show:

* The previous queued commands.
* A `WATCH` row when `includeWatch` is enabled.

⚠️ **External Redis behavior:** Redis normally clears watched keys during `EXEC`, but the target’s local watched-key array remains populated.

### **Manually queued control commands are not special-cased**

If application code captured:

```js
tx.raw(['MULTI']);
```

`toPipeline()` still adds its own surrounding `MULTI` and `EXEC` rows.

## **5.6 No redaction**

`toPipeline()` always exposes raw:

* Keys.
* Values.
* Script source.
* Command arguments.
* Watched keys when included.

Use `preview()` when its limited redaction coverage is appropriate.

---

# **6. `preview(options = {})`**

## **6.1 Signature**

```js
preview(options = {})
```

## **6.2 Option resolution**

```js
const redact =
  options.redact ??
  this.options.redact;
```

| Per-call value          | Behavior                                            |
| ----------------------- | --------------------------------------------------- |
| `undefined`             | Uses the transaction’s configured redaction default |
| `null`                  | Uses the transaction’s configured redaction default |
| `true`                  | Enables redaction                                   |
| `false`                 | Disables redaction                                  |
| Other non-nullish value | Used through JavaScript truthiness                  |

Use literal booleans for deterministic behavior.

There is an option-normalization difference:

* Constructor `redact` is enabled unless the value is exactly `false`.
* Per-call `preview({ redact })` uses the supplied non-nullish value through truthiness.

For example:

```js
const tx = new TransactionChain(client, {
  redact: 0,
});

// Constructor normalization treats 0 as enabled.
console.log(tx.options.redact); // true

// Per-call 0 is falsy and disables preview redaction.
console.log(tx.preview({ redact: 0 }).redacted); // false
```

## **6.3 Exact preview shape**

```js
{
  id,
  state,
  commandCount,
  watchedKeysCount,
  keySlots,
  routeKey,
  commands,
  watchedKeys,
  redacted,
}
```

## **6.4 Field reference**

| Field              | Meaning                                               |         Redacted? |
| ------------------ | ----------------------------------------------------- | ----------------: |
| `id`               | Local transaction ID                                  |                No |
| `state`            | Current local state string                            |                No |
| `commandCount`     | Current `pipeline.length`                             |                No |
| `watchedKeysCount` | Current local watched-key count                       |                No |
| `keySlots`         | Safely calculated distinct local slot numbers         |                No |
| `routeKey`         | Existing route key or first discovered key            |            **No** |
| `commands`         | Shallow command copies, optionally position-redacted  |         Partially |
| `watchedKeys`      | Raw shallow copy or one `'[redacted]'` marker per key | Yes, when enabled |
| `redacted`         | Boolean truthiness of the effective redaction value   |                No |

## **6.5 `keySlots` behavior**

The preview uses the target’s non-throwing slot-summary path.

When slot calculation succeeds:

* Same-slot keys normally produce one slot number.
* Cross-slot keys can produce several slot numbers.
* No same-slot exception is thrown merely because several slots are shown.

When any slot calculation throws, `keySlots` becomes:

```js
[]
```

An empty slot list can therefore mean either:

* There are no discovered keys.
* At least one key could not be converted or calculated.

## **6.6 `routeKey` remains raw**

The route field is selected through:

```js
this._routeKey || this._allKeys()[0]
```

It is not passed through the command redactor.

A preview can therefore contain:

```js
{
  watchedKeys: ['[redacted]'],
  routeKey: 'private:tenant:{42}:record',
}
```

even when redaction is enabled.

> **Redaction limitation**
>
> Redacting `watchedKeys` does not guarantee that the same key is absent elsewhere. The route key, command keys, slot data, command names, and counts remain visible.

## **6.7 Preview allocation and ownership**

The returned object is newly allocated.

Its arrays are newly allocated, but arbitrary nested values are not deeply copied:

```txt
preview object                  new
commands outer array            new
each command outer array        new
unredacted Buffers/objects      shared
unredacted nested arrays        shared
raw routeKey object/Buffer      shared
raw watched values when enabled shared
```

The redaction helper mutates only copied command arrays, not `pipeline`.

---

# **7. Exact Command Redaction Coverage**

The redactor recognizes exactly these command names:

| Command             | Redacted positions               | Preserved positions                                   |
| ------------------- | -------------------------------- | ----------------------------------------------------- |
| `SET`               | Argument index `2`, when present | Command, key, options                                 |
| `MSET`              | Indexes `2`, `4`, `6`, …         | Command and alternating key positions                 |
| `MSETNX`            | Indexes `2`, `4`, `6`, …         | Command and alternating key positions                 |
| `HSET`              | Indexes `3`, `5`, `7`, …         | Command, hash key, field names                        |
| `XADD`              | Indexes `4`, `6`, `8`, …         | Command, stream key, assumed ID, field names          |
| `EVAL`              | Index `1` becomes `'[lua]'`      | Declared key count, keys, and all remaining arguments |
| Every other command | Nothing                          | Entire command remains unchanged                      |

## **7.1 Examples**

### **SET**

```js
['SET', 'account:{42}', 'sensitive-value', 'EX', 300]
```

becomes:

```js
['SET', 'account:{42}', '[redacted]', 'EX', 300]
```

### **HSET**

```js
[
  'HSET',
  'profile:{42}',
  'token',
  'sensitive-value',
  'region',
  'us-east',
]
```

becomes:

```js
[
  'HSET',
  'profile:{42}',
  'token',
  '[redacted]',
  'region',
  '[redacted]',
]
```

### **EVAL**

```js
[
  'EVAL',
  'return ARGV[1]',
  1,
  'script:{42}',
  'sensitive-argument',
]
```

becomes:

```js
[
  'EVAL',
  '[lua]',
  1,
  'script:{42}',
  'sensitive-argument',
]
```

The `ARGV` value remains visible.

## **7.2 Position-based limitations**

Redaction is based only on command name and array index.

It does not:

* Parse Redis command metadata.
* Validate command arity.
* Identify sensitive fields by name.
* Recursively inspect objects.
* Redact nested arrays.
* Redact all Lua-related command forms.
* Redact arbitrary dynamic commands.
* Redact command keys.
* Redact the route key.
* Redact detailed execution results.

For raw advanced `XADD` shapes containing options before the ID, the simple index assumptions may not align with actual field/value positions.

## **7.3 Redaction applies only to `preview()`**

| Surface                                      | Redacted? |
| -------------------------------------------- | --------: |
| `preview()` with effective redaction enabled | Partially |
| `preview({ redact: false })`                 |        No |
| `commands()`                                 |        No |
| `toPipeline()`                               |        No |
| Public `pipeline`                            |        No |
| `clone()`                                    |        No |
| Detailed `exec()` result’s `commands` field  |        No |

> **Do not treat `redacted: true` as comprehensive sanitization**
>
> It confirms only that the source’s command-position redactor and watched-key placeholder mapping were selected.

---

# **8. Example: Redacted Diagnostic Preview**

```js
import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

const client = {
  sendCommand() {
    throw new Error('No Redis I/O expected in this example.');
  },
};

const tx = new TransactionChain(client, {
  keys: ['account:{42}:status'],
});

try {
  tx
    .set(
      'account:{42}:status',
      'sensitive-status',
      'EX',
      300,
    )
    .hset('account:{42}:profile', {
      token: 'sensitive-token',
      region: 'us-east',
    })
    .raw([
      'EVAL',
      'return ARGV[1]',
      1,
      'account:{42}:script',
      'sensitive-argument',
    ]);

  const preview = tx.preview();

  console.log(preview.state);
  // 'building'

  console.log(preview.redacted);
  // true

  console.log(preview.commands);
  // [
  //   [
  //     'SET',
  //     'account:{42}:status',
  //     '[redacted]',
  //     'EX',
  //     300
  //   ],
  //   [
  //     'HSET',
  //     'account:{42}:profile',
  //     'token',
  //     '[redacted]',
  //     'region',
  //     '[redacted]'
  //   ],
  //   [
  //     'EVAL',
  //     '[lua]',
  //     1,
  //     'account:{42}:script',
  //     'sensitive-argument'
  //   ]
  // ]

  console.log(preview.routeKey);
  // 'account:{42}:status' — route keys are not redacted.
} finally {
  await tx.dispose();
}
```

No Redis command is sent. The example’s `dispose()` performs no Redis I/O because there are no watched keys or acquired lease.

---

# **9. `clear()`**

## **9.1 Signature**

```js
clear()
```

## **9.2 Behavior**

`clear()`:

1. Applies the full mutable-state guard.

2. Sets:

   ```js
   this.pipeline.length = 0;
   ```

3. Returns the transaction Proxy.

```js
const returned = tx.clear();

console.log(returned === tx); // true
console.log(tx.length);       // 0
```

## **9.3 What `clear()` removes**

Only queued transaction commands are removed.

## **9.4 What `clear()` preserves**

| State or resource               | Preserved? |
| ------------------------------- | ---------: |
| Transaction ID                  |        Yes |
| Current lifecycle state         |        Yes |
| Watched keys                    |        Yes |
| Stored control Promises         |        Yes |
| Explicit key hints              |        Yes |
| Route key                       |        Yes |
| Optional lease                  |        Yes |
| Execution client                |        Yes |
| Executed/discarded/failed flags |        Yes |
| Last result                     |        Yes |
| Last error                      |        Yes |
| Options                         |        Yes |

## **9.5 WATCH interaction**

```js
await tx.watchNow('account:{42}');

tx
  .set('account:{42}', 'ready')
  .clear();

console.log(tx.isEmpty()); // true
console.log(tx.state());   // 'watching'
```

A subsequent `exec()` is a **watched-only transaction**, not the empty fast path, because the local watched-key array remains non-empty. It proceeds through `MULTI` and `EXEC`.

Use `discard()`, `unwatchNow()`, or `dispose()` when the watch lifecycle also needs to be ended.

## **9.6 State restrictions and errors**

| Current condition    | Error code             | Exact message                                                     |
| -------------------- | ---------------------- | ----------------------------------------------------------------- |
| Already executed     | `TX_ALREADY_EXECUTED`  | `Transaction has already been executed. Use clone() or reset().`  |
| Already discarded    | `TX_ALREADY_DISCARDED` | `Transaction has already been discarded. Use clone() or reset().` |
| State is `executing` | `TX_INVALID_STATE`     | `Cannot mutate a transaction while it is executing.`              |
| State is `failed`    | `TX_INVALID_STATE`     | `Cannot mutate a failed transaction. Use reset() or clone().`     |

These are synchronous throws.

`clear()` emits no dedicated event.

---

# **10. `reset()`**

## **10.1 Signature**

```js
reset()
```

## **10.2 Return value**

Returns the same transaction Proxy synchronously:

```js
const returned = tx.reset();

console.log(returned === tx); // true
```

It does not allocate a new transaction ID.

## **10.3 Exact local reset**

`reset()` performs:

```txt
pipeline.length             = 0
watchedKeys.length          = 0
keyHints                    = current options.keys shallow copy
controlPromises.length      = 0
state                       = "building"
executed                    = false
discarded                   = false
failed                      = false
aborted                     = false
lastResult                  = undefined
lastError                   = null
routeKey                    = undefined
leaseDirty                  = false
```

## **10.4 Reset versus retained state**

| Member or resource                 | After `reset()`                           |
| ---------------------------------- | ----------------------------------------- |
| `id`                               | Retained                                  |
| Proxy identity                     | Retained                                  |
| Original client reference          | Retained                                  |
| Normalized options object          | Retained                                  |
| Pipeline array object              | Retained but emptied                      |
| Watched-key array object           | Retained but emptied                      |
| Control-Promise array object       | Retained but emptied                      |
| Key-hint array                     | Replaced with `this.options.keys.slice()` |
| Current route key                  | Cleared                                   |
| Last result and error              | Cleared                                   |
| `_lease`                           | **Retained**                              |
| `_leasePromise`                    | **Retained**                              |
| `_executionClient`                 | **Retained**                              |
| Observer and dispatcher references | Retained through options                  |

`options.keys` was originally created as a shallow normalized constructor copy. Because `reset()` reads the current `this.options.keys`, later direct mutation of that visible options array can change the baseline restored by reset.

## **10.5 `reset()` is not cleanup**

`reset()` does not:

* Send `UNWATCH`.
* Wait for pending `WATCH` or `UNWATCH`.
* Release a transaction-role lease.
* Destroy a dirty lease.
* Cancel an in-progress `exec()`.
* Cancel already delegated Redis commands.
* Emit a reset event.

> **Critical WATCH consequence**
>
> Resetting a live watched chain clears the local watched-key list and control ledger without sending `UNWATCH`. Because `dispose()` decides whether to send `UNWATCH` by inspecting the current local watched-key list, resetting first can erase the information needed for that cleanup path.

A problematic sequence is:

```txt
WATCH is active or pending
        │
        ▼
reset()
  ├─ local watched keys cleared
  ├─ control ledger cleared
  ├─ route cleared
  └─ existing lease retained
        │
        ▼
dispose()
  ├─ sees no local watched keys
  └─ can release the retained lease without issuing UNWATCH
```

Use an awaited cleanup boundary before resetting a chain that may own watch state or a lease:

```js
await tx.dispose();
tx.reset();
```

## **10.6 No state guard**

Unlike `clear()`, `reset()` does not call a state assertion.

It can mechanically be invoked while the local state is:

```txt
building
watching
executing
executed
discarded
failed
```

Calling it while an asynchronous control or execution is still active is not concurrency-safe.

Possible races include:

* A pending execution later overwriting the reset state with `executed` or `failed`.
* An execution iterating a pipeline that reset has just cleared.
* A stored control operation continuing after its ledger entry was removed.
* A dirty flag being cleared before a retained lease is released.
* Server-side transaction activity continuing despite the local state returning to `building`.

> **Lifecycle rule**
>
> `reset()` is a local reuse mechanism, not an interruption or cancellation mechanism.

## **10.7 State after reset**

```js
tx.length;          // 0
tx.state();         // 'building'
tx.isEmpty();       // true
tx.isExecuted();    // false
tx.isDiscarded();   // false
tx.isAborted();     // false
tx.lastResult();    // undefined
tx.lastError();     // null
```

---

# **11. `clone()`**

## **11.1 Signature**

```js
clone()
```

## **11.2 Return value**

Returns a new constructor-created transaction Proxy.

The clone receives:

* A new transaction ID.
* A new normalized options object.
* The same client reference.
* A new local lifecycle.

```js
const copy = tx.clone();

console.log(copy === tx);       // false
console.log(copy.id === tx.id); // false
```

## **11.3 Copied state**

| State                        | Copy behavior                                                       |
| ---------------------------- | ------------------------------------------------------------------- |
| Queued commands              | Each command outer array is shallow-copied                          |
| Watched-key values           | Watched-key array is shallow-copied                                 |
| Active key hints             | Key-hint array is shallow-copied                                    |
| Client                       | Same reference                                                      |
| Options                      | Re-normalized into a new options object                             |
| `events` / `observer` values | Same referenced objects or functions when retained by normalization |

## **11.4 State not copied**

| State                     | Clone value |
| ------------------------- | ----------- |
| Transaction ID            | New ID      |
| Control Promises          | Empty       |
| Persistent route key      | `undefined` |
| Lease                     | `null`      |
| Lease acquisition Promise | `null`      |
| Cached execution client   | `null`      |
| Lease dirty flag          | `false`     |
| Executed flag             | `false`     |
| Discarded flag            | `false`     |
| Failed flag               | `false`     |
| Aborted flag              | `false`     |
| Last result               | `undefined` |
| Last error                | `null`      |

## **11.5 Clone state selection**

The clone’s state is based only on the copied watched-key count:

```txt
copied watched keys exist     → "watching"
no copied watched keys        → "building"
```

It does not preserve the source transaction’s exact state.

Examples:

| Source state |                       Watched keys copied? | Clone state |
| ------------ | -----------------------------------------: | ----------- |
| `executed`   |                                         No | `building`  |
| `failed`     |                                         No | `building`  |
| `discarded`  |                                         No | `building`  |
| `executed`   | Yes, because local array remains populated | `watching`  |
| `watching`   |                                        Yes | `watching`  |

## **11.6 Shallow command ownership**

Like `commands()`, cloning does not deep-copy values:

```js
const payload = Buffer.from('ready');

tx.set('account:{42}', payload);

const copy = tx.clone();

console.log(
  copy.pipeline[0][2] === tx.pipeline[0][2],
);
// true
```

Mutating a shared Buffer or object can affect both chains.

## **11.7 WATCH is not replayed**

A copied watched-key array does not create a Redis-side watch.

`clone()` does not call:

```txt
WATCH
watch()
watchNow()
```

It also copies no control Promise proving that `WATCH` settled.

```txt
source transaction
  watchedKeys = [key]
  controlPromises = [WATCH promise]
          │
          ▼ clone()
clone
  watchedKeys = [key]
  state = "watching"
  controlPromises = []
  Redis WATCH replay = none
```

> **A clone’s `watching` state is local metadata**
>
> It is not proof that Redis is watching those keys on the clone’s eventual execution connection.

A direct `exec()` on such a clone:

* Sees locally watched keys, so it does not use the empty fast path.
* Awaits an empty clone control ledger.
* Sends `MULTI`, queued commands, and `EXEC`.
* Does not send `WATCH` on behalf of the copied metadata.

## **11.8 `toPipeline()` can overstate clone behavior**

For a clone containing copied watched keys:

```js
clone.toPipeline({
  includeWatch: true,
});
```

includes a conceptual `WATCH` row even though the clone did not actually initiate that command.

This is another reason `toPipeline()` must not be treated as a historical wire trace.

## **11.9 Disposal consequence**

Because `dispose()` examines the clone’s copied watched-key list, disposing an unexecuted clone can attempt `UNWATCH` even though that clone never replayed `WATCH`.

## **11.10 Retrying with a clone**

A clone can provide a fresh local transaction lifecycle, but it does not establish that repeating the copied commands is safe.

After a failed or timed-out transaction:

* Prior delivery may be ambiguous.
* Server-side effects may already have occurred.
* Shared argument objects may have changed.
* Copied watch metadata does not recreate optimistic locking.

For a new optimistic attempt, establish a fresh watch and rebuild the read-dependent commands rather than treating copied state as a completed retry policy.

---

# **12. Example: Verify That Clone Does Not Replay WATCH**

This example uses a local recording client and performs no network access.

```js
import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

const sent = [];

const client = {
  options: {
    roles: {
      enabled: false,
    },
  },

  sendCommand(args) {
    sent.push(args.slice());
    return Promise.resolve('OK');
  },
};

const original = new TransactionChain(client, {
  isolate: false,
});

let copy;

try {
  await original.watchNow('account:{42}:version');

  original.set(
    'account:{42}:version',
    '2',
  );

  copy = original.clone();

  console.log(copy.state());
  // 'watching'

  console.log(copy.toPipeline({
    includeWatch: true,
  }));
  // [
  //   ['WATCH', 'account:{42}:version'],
  //   ['MULTI'],
  //   ['SET', 'account:{42}:version', '2'],
  //   ['EXEC']
  // ]

  console.log(sent);
  // [
  //   ['WATCH', 'account:{42}:version']
  // ]
  //
  // Only the original initiated WATCH.
  // clone() did not send another WATCH command.
} finally {
  await Promise.allSettled([
    original.dispose(),
    copy?.dispose(),
  ]);
}
```

The clone preview can describe copied watched keys, but it cannot prove server-side watch state.

---

# **13. `clear()` Versus `reset()` Versus `clone()`**

| Behavior                               | `clear()` |           `reset()` |                                   `clone()` |
| -------------------------------------- | --------: | ------------------: | ------------------------------------------: |
| Returns same Proxy                     |       Yes |                 Yes |                                          No |
| Creates new transaction ID             |        No |                  No |                                         Yes |
| Clears queued commands                 |       Yes |                 Yes |                             No; copies them |
| Copies queued commands                 |        No |                  No |                              Yes, shallowly |
| Clears watched keys                    |        No |                 Yes |                             No; copies them |
| Sends `UNWATCH`                        |        No |                  No |                                          No |
| Clears control ledger                  |        No |                 Yes |                          Clone starts empty |
| Preserves exact current state          |       Yes | No; sets `building` |             No; derives from copied watches |
| Clears results/errors                  |        No |                 Yes |                          Clone starts empty |
| Clears route key                       |        No |                 Yes |                    Clone starts without one |
| Releases a lease                       |        No |                  No |                  No; clone does not copy it |
| Retains source lease                   |       Yes |                 Yes | Source retains it; clone starts without one |
| Subject to mutable-state guard         |       Yes |                  No |                                          No |
| Emits an event                         |        No |                  No |                                          No |
| Appropriate for removing commands only |       Yes |                  No |                                          No |
| Appropriate for making a separate plan |        No |                  No |                                         Yes |
| Safe substitute for cleanup            |        No |                  No |                                          No |

---

# **14. State Query APIs**

All state queries are synchronous, local, and side-effect-free.

They do not:

* Contact Redis.
* Inspect the execution connection.
* Await controls.
* Validate the current server transaction state.
* Acquire or release a lease.
* Emit events.

## **14.1 `isEmpty()`**

### **Signature**

```js
isEmpty()
```

Returns:

```js
this.pipeline.length === 0
```

It ignores:

```txt
watched keys
key hints
control Promises
route key
active lease
execution client
```

Therefore:

```js
await tx.watchNow('account:{42}');

console.log(tx.isEmpty());
// true
```

The chain can be command-empty while still owning an active optimistic-lock lifecycle.

## **14.2 `isExecuted()`**

### **Signature**

```js
isExecuted()
```

Returns the `_executed` flag.

It becomes true for:

* The empty `exec()` fast path.
* A fulfilled non-null `EXEC`.
* `EXEC === null`.

It normally remains false for:

* Main execution failure.
* Control-barrier rejection.
* Preflight failure.
* Discard.

`isExecuted() === true` does not prove that every command result succeeded. The final `EXEC` array can contain nested Redis Error objects.

## **14.3 `isDiscarded()`**

### **Signature**

```js
isDiscarded()
```

Returns the `_discarded` flag.

`discard()` sets this flag before it waits for stored controls or cleanup `UNWATCH`.

Consequently, `isDiscarded()` can be true even while discard cleanup is still pending or after `discard()` rejects with `TX_DISCARD_FAILED`.

## **14.4 `isAborted()`**

### **Signature**

```js
isAborted()
```

Returns the `_aborted` flag.

The normal execution path sets it only when:

```js
results === null
```

This represents a Redis optimistic-lock abort.

It does **not** identify:

* An `AbortSignal` rejection.
* A timeout.
* Discard.
* Connection failure.
* Command rejection.
* Error elements inside an `EXEC` result array.

> **Naming distinction**
>
> `isAborted()` means “the final `EXEC` result was `null`,” not “an AbortSignal aborted local execution.”

## **14.5 `state()`**

### **Signature**

```js
state()
```

Returns one exact local state string:

```txt
building
watching
executing
executed
discarded
failed
```

It is not a Redis server status query.

Notable cases include:

* `watch()` changes state to `watching` before Redis acknowledgement.
* `unwatch()` changes state to `building` before Redis acknowledgement.
* `EXEC === null` uses `executed`, not `failed`.
* A stored-control rejection during `exec()` can leave state as `executing`.
* `reset()` can change state to `building` while older asynchronous work is still active.

There is no dedicated:

```txt
isWatching()
isExecuting()
isFailed()
```

Use `state()` when those distinctions are needed.

## **14.6 `lastResult()`**

### **Signature**

```js
lastResult()
```

Initial value:

```js
undefined
```

Possible normal values include:

| Outcome                | `lastResult()`               |
| ---------------------- | ---------------------------- |
| Empty fast path        | `[]`                         |
| Normal execution       | Final `EXEC` reply           |
| Optimistic abort       | `null`                       |
| Main execution failure | Normally remains `undefined` |
| Discard                | Unchanged                    |
| Reset                  | `undefined`                  |

Detailed execution mode still stores only the raw final `EXEC` result:

```js
const detail = await tx.exec({
  detailed: true,
});

console.log(tx.lastResult() === detail.results);
// true
```

There is no `lastDetailedResult()` API.

## **14.7 `lastError()`**

### **Signature**

```js
lastError()
```

Initial value:

```js
null
```

It is assigned only by the main `exec()` catch:

```js
this._lastError = err;
```

It is not updated by every possible error associated with the chain.

| Error path                                                 | Stored in `lastError()`? |
| ---------------------------------------------------------- | -----------------------: |
| Main `MULTI`/command/`EXEC` phase rejection                |                      Yes |
| Local timeout caught by main execution phase               |                      Yes |
| Local AbortSignal rejection caught by main execution phase |                      Yes |
| Client preflight failure                                   |                       No |
| Same-slot preflight failure                                |                       No |
| Stored control rejection before the main execution `try`   |                       No |
| `watchNow()` rejection                                     |                       No |
| `unwatchNow()` rejection                                   |                       No |
| `discard()` failure                                        |                       No |
| Lease-release failure                                      |                       No |
| Preview or inspection error                                |                       No |

For a non-`TransactionChainError` execution failure, `exec()` throws a new `TX_EXEC_FAILED` wrapper, while `lastError()` retains the original caught error.

---

# **15. State and Flag Matrix**

| Lifecycle point                   | `state()`   |               `isEmpty()` | `isExecuted()` | `isDiscarded()` |   `isAborted()` | `lastResult()` | `lastError()`         |
| --------------------------------- | ----------- | ------------------------: | -------------: | --------------: | --------------: | -------------- | --------------------- |
| New chain                         | `building`  |                    `true` |        `false` |         `false` |         `false` | `undefined`    | `null`                |
| Watched, no commands              | `watching`  |                    `true` |        `false` |         `false` |         `false` | `undefined`    | `null`                |
| Executing                         | `executing` |          Depends on queue |        `false` |         `false` |         `false` | Previous value | Previous value        |
| Empty fast-path completion        | `executed`  |                    `true` |         `true` |         `false` |         `false` | `[]`           | Normally `null`       |
| Normal `EXEC` completion          | `executed`  | Depends on retained queue |         `true` |         `false` |         `false` | Final result   | Normally `null`       |
| `EXEC === null`                   | `executed`  | Depends on retained queue |         `true` |         `false` |          `true` | `null`         | Normally `null`       |
| Main execution failure            | `failed`    | Depends on retained queue |        `false` |         `false` | Usually `false` | Previous value | Original caught error |
| Control rejection during `exec()` | `executing` |          Depends on queue |        `false` |         `false` |         `false` | Previous value | Not updated           |
| Discard initiated/completed       | `discarded` |                    `true` |        `false` |          `true` |  Previous value | Previous value | Previous value        |
| After reset                       | `building`  |                    `true` |        `false` |         `false` |         `false` | `undefined`    | `null`                |

The state string and flags are separate fields. They should be interpreted together rather than assuming that one field fully describes server-side status.

---

# **16. Example: Execute, Inspect, and Reset**

This example uses a minimal in-memory compatible client.

```js
import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

const sent = [];

const client = {
  options: {
    roles: {
      enabled: false,
    },
  },

  sendCommand(args) {
    sent.push(args.slice());

    switch (String(args[0]).toUpperCase()) {
      case 'MULTI':
        return Promise.resolve('OK');

      case 'EXEC':
        return Promise.resolve(['OK']);

      default:
        return Promise.resolve('QUEUED');
    }
  },
};

const tx = new TransactionChain(client, {
  isolate: false,
});

try {
  tx.set(
    'account:{42}:status',
    'ready',
  );

  console.log(tx.state());      // 'building'
  console.log(tx.isEmpty());    // false
  console.log(tx.commands());   // [['SET', ...]]

  const result = await tx.exec();

  console.log(result);          // ['OK']
  console.log(tx.state());      // 'executed'
  console.log(tx.isExecuted()); // true
  console.log(tx.lastResult()); // ['OK']
  console.log(tx.length);       // 1 — execution retains the queue

  tx.reset();

  console.log(tx.state());       // 'building'
  console.log(tx.isEmpty());     // true
  console.log(tx.isExecuted());  // false
  console.log(tx.lastResult());  // undefined
  console.log(tx.lastError());   // null
  console.log(tx.id);            // Same transaction ID as before reset
} finally {
  await tx.dispose();
}
```

The sent sequence is:

```txt
MULTI
SET account:{42}:status ready
EXEC
```

`reset()` occurs after that completed lifecycle. It sends nothing.

---

# **17. Inspection Error Behavior**

The ordinary, source-valid inspection path does not create a transaction-specific error.

Edge cases can still produce synchronous native or supporting errors.

| Operation                | Possible failure                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| `commands()`             | A directly corrupted pipeline item with no usable `.slice()` can cause a native error              |
| `toPipeline(null)`       | Native property-access `TypeError` because only omitted/`undefined` activates the default object   |
| `preview(null)`          | Native property-access `TypeError`                                                                 |
| `preview()`              | Custom key string conversion can throw while current keys are assembled                            |
| `preview()` slot summary | Slot-calculation failures are swallowed and represented by `keySlots: []`                          |
| `clone()`                | Directly corrupted command entries can fail during `.slice()`                                      |
| `clone()`                | User-mutated options with throwing numeric/string conversion can cause a native construction error |
| `clear()`                | Source-created state errors described earlier                                                      |
| State-query methods      | No target-created errors in ordinary use                                                           |

These inspection failures do not automatically:

* Change state to `failed`.
* Set `lastError()`.
* Dirty a lease.
* Emit `transaction:exec:error`.

---

# **18. No Inspection Events**

The target does not define events named:

```txt
transaction:preview
transaction:clear
transaction:reset
transaction:clone
transaction:state
```

Calling the APIs in this chapter does not invoke the transaction event path.

A later execution, discard, command capture, or lease operation can still emit its own documented events.

---

# **19. Inspection Is Not an Audit Log**

None of these representations is a complete historical wire record.

| Missing information               | `commands()` | `toPipeline()` | `preview()` |
| --------------------------------- | -----------: | -------------: | ----------: |
| Historical separate WATCH calls   |          Yes |            Yes |         Yes |
| Historical UNWATCH calls          |          Yes |            Yes |         Yes |
| Control-Promise status            |          Yes |            Yes |         Yes |
| Actual connection or node         |          Yes |            Yes |         Yes |
| Lease acquisition status          |          Yes |            Yes |         Yes |
| Encoded RESP bytes                |          Yes |            Yes |         Yes |
| Redis acknowledgements            |          Yes |            Yes |         Yes |
| Command admission result          |          Yes |            Yes |         Yes |
| Final results                     |          Yes |            Yes |         Yes |
| Last error                        |          Yes |            Yes |         Yes |
| Whether timeout created ambiguity |          Yes |            Yes |         Yes |
| Deep immutable command snapshot   |          Yes |            Yes |         Yes |

`toPipeline()` is a conceptual sequence, and `preview()` is a current diagnostic summary. Neither proves what Redis received.

---

# **20. Security and Operational Guidance**

| Concern                           | Current behavior                                               |
| --------------------------------- | -------------------------------------------------------------- |
| Default preview redaction         | Enabled unless constructor `redact` is exactly `false`         |
| Per-call redaction override       | `preview({ redact: false })` exposes raw command values        |
| Command coverage                  | Limited to `SET`, `MSET`, `MSETNX`, `HSET`, `XADD`, and `EVAL` |
| Keys                              | Preserved in command previews                                  |
| Route key                         | Always returned raw                                            |
| Watched keys                      | Replaced with placeholders only in the `watchedKeys` field     |
| Key slots                         | Preserved                                                      |
| Unknown commands                  | Entire command remains unredacted                              |
| Nested object data                | Not recursively redacted                                       |
| `commands()`                      | Always raw                                                     |
| `toPipeline()`                    | Always raw                                                     |
| Detailed execution command copies | Always raw                                                     |
| Clone data                        | Copied without redaction                                       |
| Reset after WATCH                 | Can erase local cleanup knowledge without sending `UNWATCH`    |
| Clone after WATCH                 | Copies metadata without replaying server-side WATCH            |
| Clone after ambiguous failure     | Does not establish retry safety                                |
| State queries                     | Describe local fields, not Redis server state                  |

Use `preview()` only as a limited diagnostic aid. Apply application-level logging and data-handling policy before exposing any returned object.

---

# **21. Operational Invariants**

1. `length` counts queued commands only.
2. `pipeline` is live mutable storage.
3. `commands()` creates new outer command arrays.
4. `commands()` does not deep-copy arbitrary values.
5. `commands()` never applies redaction.
6. `toPipeline()` always includes conceptual `MULTI` and `EXEC` rows.
7. `toPipeline()` includes `WATCH` only when `includeWatch === true` and local watched keys exist.
8. `toPipeline()` does not include `UNWATCH`.
9. `toPipeline()` does not reproduce historical control-command boundaries.
10. An empty `toPipeline()` representation differs from the actual empty `exec()` fast path.
11. `preview()` is local and synchronous.
12. Preview redaction defaults to enabled.
13. Preview redaction is command- and position-specific.
14. `routeKey` is not redacted.
15. Command keys are not redacted.
16. `EVAL` redaction hides only the script-source position.
17. `commands()`, `toPipeline()`, cloning, and detailed results remain unredacted.
18. `clear()` empties only the command pipeline.
19. `clear()` preserves watched keys, controls, route, hints, and lease state.
20. `clear()` is blocked after execution, discard, failure, and during execution.
21. `reset()` returns the same Proxy and preserves the same ID.
22. `reset()` clears most local lifecycle fields.
23. `reset()` does not send `UNWATCH`.
24. `reset()` does not release or clear a retained lease or execution client.
25. `reset()` has no state guard.
26. Resetting during active asynchronous work is not concurrency-safe.
27. Cleanup should precede reset when watch or lease state may exist.
28. `clone()` returns a new Proxy with a new transaction ID.
29. Clone command arrays, watched-key arrays, and key-hint arrays are shallow copies.
30. Clone argument objects and Buffers remain shared.
31. Clone does not copy control Promises.
32. Clone does not copy a route key.
33. Clone does not copy an active lease.
34. Clone does not copy results, errors, or terminal flags.
35. Clone state is derived only from copied watched-key count.
36. A clone in `watching` state has not necessarily sent `WATCH`.
37. `isEmpty()` ignores watched keys and resources.
38. `isAborted()` represents `EXEC === null`, not AbortSignal cancellation.
39. `lastResult()` stores the raw final result, not the detailed wrapper.
40. `lastError()` is not a universal record of every chain-related error.
41. `state()` reports local lifecycle state, not Redis server state.
42. No method in this chapter emits a dedicated transaction event.
43. No method in this chapter executes queued commands.
44. Inspection output is not an immutable wire audit record.
45. Explicit disposal remains the resource-cleanup boundary.

Reply: “Begin Chapter 11” to continue.
