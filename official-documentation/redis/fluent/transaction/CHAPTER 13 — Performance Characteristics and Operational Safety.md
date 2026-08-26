# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 13 — Performance Characteristics and Operational Safety**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/core/connection.js`, `src/redis/core/encoders.js`, `src/redis/utils/encoders.js`, `src/redis/utils/crc16.js`, `src/redis/pool/ConnectionPool.js`
> Source status: Current source verified for this chapter. 

`TransactionChain` performs synchronous local command capture, key discovery, slot diagnostics, transaction-state coordination, Promise aggregation, optional role-lease management, and result shaping. It does not own RESP encoding, pending-reply queues, TCP sockets, write batching, parser behavior, or Redis server execution.

Performance therefore has two layers:

```txt
TransactionChain local work
  ├─ Proxy dispatch
  ├─ command-array allocation
  ├─ pipeline retention
  ├─ key extraction and deduplication
  ├─ CRC16 slot calculation
  ├─ Promise construction and aggregation
  ├─ diagnostic/result copies
  └─ lease coordination
             │
             ▼
delegated client and connection work
  ├─ command policy
  ├─ RESP encoding
  ├─ pending-reply ownership
  ├─ write admission and batching
  ├─ socket backpressure
  ├─ reply parsing
  └─ Redis network/server latency
```

This chapter documents both the target’s direct costs and the current `RawNodeRedis` integration boundary without treating adjacent implementation details as guarantees of every compatible client.

---

# **1. Performance Scope and Terminology**

The following symbols are used in the complexity descriptions:

| Symbol | Meaning                                                |
| ------ | ------------------------------------------------------ |
| `C`    | Number of queued transaction commands                  |
| `A`    | Total number of items across all queued command arrays |
| `H`    | Number of explicit key hints                           |
| `W`    | Number of locally recorded watched-key entries         |
| `K`    | Number of deduplicated discovered keys                 |
| `B`    | Total key bytes processed by a slot-calculation pass   |
| `P`    | Number of stored `WATCH`/`UNWATCH` control Promises    |
| `F`    | Number of fields flattened by `HSET` or `XADD` helpers |
| `M`    | Number of arguments in one command                     |

These are local algorithmic descriptions. JavaScript engine object overhead, Array capacity, Promise implementation details, and garbage-collection timing remain runtime-dependent.

---

# **2. Performance Summary**

| Operation                           | Source-backed local cost                                             | Important allocation or retention                                         |
| ----------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Construction                        | `O(H)` when initial key hints exist                                  | Proxy, options object, state arrays, two shallow key-array copies         |
| Dynamic property access             | Constant lookup plus closure allocation                              | A new command-builder function is returned for each unknown-property read |
| Known method access through Proxy   | Constant lookup plus binding                                         | A new bound function is created on each method-property read              |
| `command()`                         | Command-array creation plus a current key/slot diagnostic pass       | One queued command array; can repeatedly rescan the growing transaction   |
| `raw()` / `add()`                   | `O(M)` outer-array normalization and copy                            | One new command array; nested values remain shared                        |
| `hset()` / `xadd()` structured form | `O(F)` flattening before command capture                             | New flattened argument list                                               |
| `watch()` / `unwatch()`             | Local array/state work plus immediate delegated I/O                  | One retained control Promise per call                                     |
| `watchNow()` / `unwatchNow()`       | `O(P)` Promise snapshot and aggregation                              | New control-Promise snapshot and result array                             |
| `allKeys()`                         | `O(H + W + A)` plus identity conversion                              | Combined key array and deduplication `Set`                                |
| `assertSameSlot()`                  | Key discovery plus `O(B)` slot hashing                               | Combined key list; key conversion can allocate                            |
| `commands()`                        | `O(A)`                                                               | New outer list and one shallow copy per command                           |
| `toPipeline()`                      | `O(A + W)`                                                           | Conceptual sequence plus copied command arrays                            |
| `preview()`                         | Command copies plus key discovery and slot diagnostics               | Preview object, command copies, watched-key copy/placeholders             |
| `exec()`                            | Preflight scans, `O(P)`, and `O(C)` Promise orchestration            | `C + 2` send Promises and aggregate replies                               |
| Detailed `exec()`                   | Normal execution plus `O(A)` command copies and another slot summary | Detailed wrapper and copied command arrays                                |
| `clone()`                           | `O(A + W + H)`                                                       | New chain, Proxy, arrays, and shallow command copies                      |
| `reset()`                           | Clears existing arrays and restores `O(H)` initial hints             | Does not release a retained lease                                         |
| `dispose()`                         | Constant local work plus optional `UNWATCH` and lease release        | Does not clear commands, results, or control Promises                     |

---

# **3. Construction and Proxy Overhead**

## **3.1 Constructor allocations**

Each construction creates:

```txt
normalized options object
pipeline array
watched-key array
active key-hint array
control-Promise array
Proxy
transaction state fields
lease coordination fields
```

When `options.keys` is an array, it is copied twice:

1. `normalizeOptions()` creates `options.keys` with `slice()`.
2. The constructor creates `_keyHints` with another `slice()`.

The values inside those arrays are not deep-copied.

## **3.2 Proxy cost**

The constructor returns a Proxy with a `get` trap.

For a known method:

```js
tx.set
```

the trap retrieves the method and returns:

```js
value.bind(target)
```

This creates a new bound function for each property read:

```js
tx.set === tx.set;
// false
```

For an unknown string property:

```js
tx.zadd
```

the trap creates and returns a new dynamic command-builder closure. There is no dynamic-method cache.

```txt
property read
     │
     ├─ known function ──► allocate bound function
     └─ unknown string ──► allocate command-builder closure
```

The Proxy does not generate all Redis command methods eagerly. Its cost is paid as properties are accessed.

## **3.3 Extracted method references**

Repeatedly reading and storing a method reference creates repeated bound functions:

```js
const first = tx.set;
const second = tx.set;

console.log(first === second);
// false
```

Calling one extracted reference repeatedly avoids additional Proxy property reads for that reference, while still operating on the same transaction target.

## **3.4 Non-thenable behavior**

The special `then` branch returns `undefined`. This prevents Promise assimilation and avoids accidental execution through:

```js
await tx;
```

Awaiting the chain returns the same Proxy and does not allocate transaction execution state beyond normal Promise machinery used by `await`.

---

# **4. Local Command Queue Characteristics**

## **4.1 Array-backed queue**

Queued commands are retained in:

```js
this.pipeline = [];
```

Successful capture uses:

```js
this.pipeline.push(command);
```

The Array append itself is amortized `O(1)`. The complete `command()` method has additional costs, especially key and slot diagnostics.

## **4.2 Command representation**

Each command is represented as a JavaScript array:

```js
[
  'SET',
  key,
  value,
  ...options,
]
```

The outer command array is newly allocated by the normal capture APIs.

Arguments are retained by reference:

```js
const value = Buffer.from('ready');

tx.set('status:{42}', value);

value.fill(0);
```

The queued command observes the modified Buffer because `TransactionChain` does not copy it.

This applies to:

```txt
Buffers
typed arrays
objects
nested arrays
Maps passed as unflattened arguments
other reference values
```

## **4.3 `commandLimit` bounds count, not memory**

The normalized default is:

```txt
100,000 commands
```

The limit checks:

```js
pipeline.length >= commandLimit
```

It does not bound:

* Total argument count.
* Total string bytes.
* Total Buffer bytes.
* Object graph size.
* Number of discovered keys.
* Number of stored control Promises.
* Size of Redis replies.
* Size of detailed results.

One command containing a very large value still counts as one command.

> **Count limit is not a byte budget**
>
> `commandLimit` prevents ordinary capture APIs from adding more than the configured number of command arrays. It does not establish a transaction memory or wire-size ceiling.

The current delegated encoder applies its own argument and byte limits later, but those limits are not enforced by `TransactionChain` during capture.

## **4.4 Direct queue mutation bypasses the limit**

Because `pipeline` is publicly mutable:

```js
tx.pipeline.push(command);
```

can bypass:

```txt
commandLimit
state guards
name normalization
shape validation
queued-event behavior
structured helper flattening
```

Direct mutation also permits non-array values that later inspection or execution paths may not handle predictably.

---

# **5. Capture-Path Cost Differences**

## **5.1 `command()` and typed helpers**

`command()` performs:

```txt
mutable-state validation
command-count validation
command-name normalization
new command-array allocation
Array push
slot-summary calculation
conditional event delivery
```

Typed helpers and dynamic Proxy commands ultimately use this path.

The Array push is amortized `O(1)`, but the method as a whole is not necessarily constant-time because it calculates the current safe slot summary after each append.

## **5.2 Current repeated slot-summary behavior**

The source calls:

```js
this._emit('transaction:queued', {
  commandCount: this.pipeline.length,
  watchedKeysCount: this._watchedKeys.length,
  keySlots: this._safeSlots(),
});
```

JavaScript evaluates `_safeSlots()` before `_emit()` is entered. Therefore, one complete key-discovery and slot-calculation pass occurs even when the transaction’s event path is disabled.

When observability is enabled, `_emit()` constructs its base payload using another:

```js
keySlots: this._safeSlots()
```

before the caller-supplied `keySlots` field overrides it.

The current method therefore performs:

| Event configuration                      | Slot-summary passes after a successful `command()` capture |
| ---------------------------------------- | ---------------------------------------------------------: |
| No `observable`, `observer`, or `events` |                                                        One |
| Event path enabled                       |                                                        Two |

The same pattern applies to execution event calls that calculate `keySlots` before invoking `_emit()`.

> **Current implementation characteristic**
>
> Building a growing transaction through `command()`, typed helpers, or dynamic Proxy commands repeatedly scans the command set. In a simple one-key-per-command transaction, cumulative key visits can grow quadratically with the command count before key-byte hashing costs are included.

This is an implementation cost, not a Redis server cost.

## **5.3 `raw()` and `add()`**

`raw()`:

1. Validates that the input is a non-empty array.
2. Normalizes the command name.
3. Creates a new outer array.
4. Checks the command limit.
5. Appends the command.

It does not invoke `transaction:queued` and does not calculate `_safeSlots()` during capture.

Its local cost is primarily proportional to the command-array length.

This semantic difference matters:

| Capture path             | Slot summary during capture | `transaction:queued` path |
| ------------------------ | --------------------------: | ------------------------: |
| Dynamic Proxy command    |                         Yes |                       Yes |
| `command()`              |                         Yes |                       Yes |
| Typed helper             |                         Yes |                       Yes |
| `raw()`                  |                          No |                        No |
| `add()`                  |                          No |                        No |
| Direct `pipeline.push()` |                          No |                        No |

The paths are not interchangeable from an observability standpoint.

## **5.4 Structured helper flattening**

`hset()` and `xadd()` can flatten:

```txt
object properties
Map entries
flat arrays
XADD pair arrays
```

Flattening is linear in the number of input fields and creates a new argument list.

For example, an object-form `HSET` with `F` fields produces:

```txt
2 × F flattened field/value entries
```

before `command()` creates the final command array.

Neither helper deeply copies field values.

---

# **6. Control-Promise Growth**

Every `watch()` and `unwatch()` call appends its Promise to:

```js
this._controlPromises
```

Settled entries are not removed.

```txt
watch()      ──► Promise 1 retained
watch()      ──► Promise 2 retained
unwatch()    ──► Promise 3 retained
watch()      ──► Promise 4 retained
```

## **6.1 Barrier cost**

The internal control barrier performs:

```js
const promises = this._controlPromises.slice();
return Promise.all(promises);
```

For `P` stored controls, every barrier:

* Allocates a `P`-entry shallow copy.
* Creates a `Promise.all()` aggregate.
* Produces a `P`-entry result array when all controls fulfill.

`watchNow()`, `unwatchNow()`, and the normal `exec()` path can therefore revisit all historical control Promises.

## **6.2 Historical rejection retention**

A rejected control Promise remains in the ledger. Every later barrier can reject immediately from that historical entry.

This affects both correctness and cost: adding another successful control does not remove or replace the rejected Promise.

## **6.3 Reset boundary**

`reset()` clears the ledger with:

```js
_controlPromises.length = 0;
```

`discard()` and `dispose()` do not clear it.

A chain retained after completion can therefore continue retaining its settled control Promises until reset or garbage collection.

---

# **7. Key Discovery and Slot-Calculation Cost**

`TransactionChain` combines:

```txt
explicit hints
watched keys
keys extracted from every queued command
```

and deduplicates the result.

## **7.1 Key-discovery scan**

The internal key-discovery path scans:

* `H` explicit hints.
* `W` watched-key entries.
* All `C` command arrays.
* Relevant argument positions inside those commands.

Its baseline cost is proportional to:

```txt
H + W + A
```

before key-identity and slot-calculation costs.

## **7.2 Command-specific extraction**

Some internal extraction branches copy or scan many arguments:

| Command form                               | Extraction cost                                          |
| ------------------------------------------ | -------------------------------------------------------- |
| Default single-key fallback                | Reads argument index `1`                                 |
| `MGET`, `DEL`, `UNLINK`, `EXISTS`, `TOUCH` | Scans all arguments after the command name               |
| `MSET`, `MSETNX`                           | Scans alternating argument positions                     |
| Script commands                            | Slices the declared key range                            |
| `XREAD`, `XREADGROUP`                      | Searches for `STREAMS`, then scans the inferred key half |
| Two-key movement commands                  | Reads two positions                                      |

The extraction switch is internal and non-exhaustive. An unknown multi-key command can be cheaper to inspect only because the fallback reads one position—not because all its keys were discovered.

## **7.3 Deduplication allocations**

Deduplication creates a `Set` of identities.

For a Buffer key, identity generation uses:

```js
buffer.toString('base64')
```

which allocates a base64 string proportional to the Buffer size.

Other values use:

```js
String(value)
```

which can allocate and can invoke application-defined conversion behavior.

The first representation with a matching identity is retained.

## **7.4 CRC16 slot calculation**

The current slot utility:

1. Normalizes the key into bytes.
2. Scans for a valid Redis Cluster hash tag.
3. Calculates CRC16/XMODEM over the selected bytes.
4. Applies the 16,384-slot mask.

The hashing work is linear in the number of bytes hashed. String keys require UTF-8 encoding into a Buffer. Buffer and typed-array inputs can use byte views rather than first encoding a string. 

```txt
string key
   └─► UTF-8 Buffer allocation
          └─► hash-tag scan
                 └─► CRC16 byte scan

Buffer key
   └─► byte view/reference
          └─► hash-tag scan
                 └─► CRC16 byte scan
```

## **7.5 Public diagnostic methods can repeat scans**

Several public methods favor direct recomputation over cached diagnostics.

### `slot()`

```txt
_allKeys()
assertSameSlot()
    └─ _allKeys() again
calculateSlot(first key) again
```

### `slotInfo()`

```txt
_allKeys()
slot()
    ├─ _allKeys() again
    ├─ assertSameSlot()
    │    └─ _allKeys() again
    └─ calculateSlot(first key)
```

### `preview()`

```txt
_safeSlots()
    └─ _allKeys()
routeKey fallback
    └─ _allKeys() again when no persistent route exists
command copies
watched-key copies/placeholders
```

These are diagnostic APIs. Their returned data is not maintained through a cached slot inventory.

## **7.6 Validation option scope**

Setting:

```js
validateClusterKeys: false
```

disables the automatic `assertSameSlot()` call in `exec()`.

It does not disable slot calculations performed by:

```txt
command() event payload preparation
preview()
detailed result construction
enabled transaction events
explicit slot()
explicit slotInfo()
explicit assertSameSlot()
```

Disabling automatic validation therefore does not eliminate every key-discovery or CRC16 cost.

---

# **8. Inspection and Copying Costs**

## **8.1 `commands()`**

`commands()` performs:

```js
pipeline.map((cmd) => cmd.slice())
```

For `C` commands and `A` total command items, it allocates:

* One outer Array.
* `C` new command Arrays.
* `A` copied array slots.

Argument objects remain shared.

## **8.2 `toPipeline()`**

`toPipeline()` allocates:

```txt
one output Array
optional WATCH Array
one MULTI Array
C copied command Arrays
one EXEC Array
```

When `includeWatch` is enabled, the WATCH row copies all current watched-key references.

An empty chain still creates conceptual `MULTI` and `EXEC` rows even though actual empty `exec()` sends neither.

## **8.3 `preview()`**

`preview()` allocates:

* A preview object.
* A command output Array.
* One copy of each command Array.
* A watched-key copy or placeholder Array.
* A slot summary Array.
* Key-discovery and deduplication intermediates.
* Potentially a second key-discovery result for route-key fallback.

Redaction adds per-command index traversal, but even unredacted preview mode still shallow-copies each command.

## **8.4 Detailed result mode**

Detailed execution calls:

```js
this.commands()
```

and:

```js
this._safeSlots()
```

after transaction replies have already been collected.

For a `C`-command transaction, detailed mode therefore retains:

```txt
raw EXEC result
multi reply
queued-reply Array
C copied command Arrays
keySlots Array
detailed wrapper object
```

The `commands` field is not redacted.

## **8.5 `clone()`**

`clone()` allocates:

* A new `TransactionChain`.
* A new Proxy.
* New normalized options.
* New constructor state Arrays.
* A shallow copy of every command Array.
* A copied watched-key Array.
* A copied active key-hint Array.

Nested argument values remain shared between the source and clone.

## **8.6 `retryOnAbort()` later attempts**

Later `retryOnAbort()` attempts use:

```js
this.clone().reset()
```

The current sequence first performs the clone allocations and shallow command copies, then immediately clears the clone’s pipeline and watched-key state through `reset()`.

The copied runtime command plan is therefore not retained for the later attempt, but its temporary allocation cost still occurs.

---

# **9. Execution Promise Topology**

For a transaction with:

```txt
C queued commands
P stored control Promises
```

the normal execution path creates two distinct Promise aggregates.

```txt
control barrier
  └─ Promise.all(P controls)

transaction phase
  ├─ MULTI Promise
  ├─ C command Promises
  ├─ EXEC Promise
  └─ Promise.all(C + 2 sends)
```

## **9.1 Transaction-phase allocation**

The target creates:

```js
const promises = [];
```

and appends:

```txt
1 MULTI Promise
C queued-command Promises
1 EXEC Promise
```

Total:

```txt
C + 2 send Promises
```

`Promise.all()` produces one ordered reply Array with `C + 2` positions when all Promises fulfill.

For the default maximum `commandLimit` of `100,000`, the target can create:

```txt
100,002 transaction-phase send Promises
```

before accounting for control Promises, delegated client tickets, command Arrays, or reply objects.

## **9.2 All sends are created before aggregation is awaited**

The source creates every `_send()` Promise before awaiting `Promise.all()`.

Consequences:

* A later send can already have been initiated when an earlier Promise rejects.
* The target does not stop creating later sends after the first command-level failure.
* `EXEC`’s `_send()` Promise is created before the aggregate result is known.
* A rejected aggregate does not imply that only commands preceding the rejected item were admitted.

## **9.3 Aggregate rejection handler**

The source attaches:

```js
all.catch(() => {});
```

to the complete aggregate.

This prevents the aggregate from becoming an unobserved rejection if the local timeout or abort Promise wins the race first.

It does not cancel the underlying command Promises.

## **9.4 No execution chunking**

`TransactionChain` does not divide a large transaction into bounded command groups.

Every queued command participates in the same local execution attempt:

```txt
MULTI
all C commands
EXEC
```

There is no transaction-chain option for:

```txt
chunk size
maximum in-flight sends
concurrency limit
incremental Promise aggregation
streamed detailed results
```

---

# **10. Delegated RawNodeRedis Command Path**

`TransactionChain` does not call the client’s pipeline API. It delegates `MULTI`, every queued command, and `EXEC` as separate `sendCommand()` or `sendCommandToKey()` operations.

With the current `RawNodeRedis` implementation:

1. Each delegated command is checked against the client’s command policy.
2. Each is encoded through `encodeCommandParts()`.
3. Each receives its own `CommandTicket`.
4. Each receives its own `CommandEnvelope`.
5. Each committed command receives one pending-reply queue entry.
6. Replies resolve or reject those tickets in wire order. 

## **10.1 Layered command cost**

| Layer                 | Per transaction command                                                      |
| --------------------- | ---------------------------------------------------------------------------- |
| `TransactionChain`    | One `_send()` Promise and one entry in its transaction aggregate             |
| Current client        | Command-policy lookup, encoding, ticket, envelope                            |
| Current pending queue | One reply ticket after admission                                             |
| Current connection    | Envelope admission and possible write-batch participation                    |
| Redis                 | One transaction-phase command and one corresponding immediate or final reply |

For `C` queued commands, the current delegated path handles:

```txt
C + 2 transaction commands
```

plus any preceding `WATCH` or `UNWATCH` controls.

## **10.2 Encoder behavior**

The current client imports `encodeCommandParts()` through the compatibility re-export at `src/redis/utils/encoders.js`; the canonical implementation resides in `src/redis/core/encoders.js`.

The canonical encoder returns a `Buffer[]` representation. It can retain a Buffer argument as the payload Buffer, while strings and several other values require conversion into new Buffers.

This encoder behavior occurs after transaction capture. `TransactionChain` itself does not pre-encode or cache RESP frames.

## **10.3 Connection batching**

The current connection can:

* Admit several command envelopes into an online write batch.
* Schedule a flush through `process.nextTick()`.
* Use `socket.cork()` and `socket.uncork()` around a flush.
* Call `socket.write()` for the encoded parts.
* Stop on stream backpressure and continue after `drain`.

This means several separately delegated transaction commands may participate in the same connection flush.

It does **not** mean that `TransactionChain` creates:

```txt
one pipeline envelope
one encoded transaction Buffer
one socket.write() call
one guaranteed event-loop turn
```

The connection can flush early because of thresholds, part limits, budgets, or backpressure. Each command remains separately ticketed.

> **Wire-batching boundary**
>
> The target establishes logical command order. Current connection code may coalesce admitted writes, but one-write or one-packet behavior is not a `TransactionChain` guarantee.

## **10.4 Backpressure**

`TransactionChain` has no public backpressure API.

It does not inspect:

```txt
socket.write() return values
connection drain state
write-batch bytes
pending-command count
offline-queue pressure
```

The returned command Promises depend on the delegated client and connection to handle admission, backpressure, replies, and connection loss.

---

# **11. Isolation and Pool Costs**

When isolation is active, the first immediate control or execution send can trigger:

```js
client.acquireRole('transaction', {
  timeoutMs: acquireTimeoutMs,
  routeKey,
});
```

## **11.1 One acquisition per active chain**

The first acquisition is stored in `_leasePromise`.

Concurrent `_send()` calls from the same chain reuse that acquisition Promise:

```txt
MULTI ───────┐
command 1 ───┤
command 2 ───┼──► shared lease acquisition
EXEC ────────┘
```

After resolution, the chain caches `_executionClient`. It does not reacquire a role resource per transaction command.

## **11.2 First-use latency**

The current `RawNodeRedis` role pool is created lazily.

For the transaction role, the current base defaults are:

```txt
min                  0
max                  8
acquireTimeoutMs     5,000
idleTimeoutMs        30,000
maxWaiters           2,048
```

With `min: 0`, the first isolated transaction can require:

```txt
pool creation
duplicate-client construction
connection establishment
lease creation
```

before its first control or transaction command proceeds.

The current lease and pool track active, idle, creating, and waiting resources, and dirty release can request resource destruction rather than reuse. 

## **11.3 WATCH can hold a resource across application work**

When `watchNow()` acquires the transaction lease, that resource can remain active during:

```txt
WATCH acknowledgement
application read
application computation
command construction
later exec()
```

Long application work between `watchNow()` and `exec()` therefore extends active-lease duration and can contribute to pool pressure.

## **11.4 `UNWATCH` does not release the lease**

`unwatch()` and `unwatchNow()` retain:

```txt
_lease
_leasePromise
_executionClient
```

The chain can continue using the same resource, but the resource remains unavailable to other pool users until a release path executes.

## **11.5 Acquisition timeout distinction**

`acquireTimeoutMs` is passed to `acquireRole()`.

In the current pool, the timeout applies to the waiter path after capacity is reached. Direct resource creation follows the resource factory and duplicate client’s connection timeout instead.

The transaction’s `exec({ signal })` signal is not passed to `acquireRole()`. It therefore does not directly cancel a pool acquisition through the target’s acquisition call.

## **11.6 Dirty-resource replacement cost**

A main execution failure sets:

```js
_leaseDirty = true;
```

With the default `destroyLeaseOnError: true`, release requests destruction.

This reduces reuse of a resource whose protocol or delivery state may be unsafe, but replacement can add:

```txt
connection destruction cost
future resource-creation cost
future connection-establishment latency
```

---

# **12. Timeout and Abort Overhead**

The local timeout helper is created only when:

```txt
timeoutMs > 0
or
an AbortSignal is supplied
```

## **12.1 Timer and listener allocation**

A positive timeout creates:

```js
setTimeout(...)
```

A signal creates one:

```js
abort
```

listener with `{ once: true }`.

After the race settles, cleanup:

* Clears the timer.
* Removes the abort listener.

The target does not call `unref()` on its transaction timeout timer.

## **12.2 Timeout coverage**

The local execution timeout is created after:

```txt
client/state validation
empty fast-path check
same-slot validation
start-event processing
stored control-Promise barrier
creation of MULTI/command/EXEC send Promises
```

It therefore does not bound:

* Key preflight work.
* Synchronous observer work before the race.
* Waiting for historical `WATCH`/`UNWATCH` control Promises.

It does race the aggregate that includes transaction-phase lease acquisition and command replies.

## **12.3 Abort coverage**

An already-aborted signal is checked before preflight execution.

After that initial check, the active abort listener is not attached until after the stored control barrier. An abort occurring while a control Promise remains pending is observed only after that barrier returns and the timeout helper is constructed.

## **12.4 Work continues after a local race is lost**

A timeout or abort rejection does not cancel:

```txt
the already-created _send Promises
client command envelopes
pending reply tickets
socket writes
Redis transaction processing
```

The complete aggregate’s no-op catch handles its later rejection, but completion continues outside the Promise result returned to the application.

> **Delivery ambiguity**
>
> Once transaction commands have been admitted, delivery or execution may be ambiguous after a local timeout or abort. Destroying a dirty lease reduces unsafe connection reuse; it does not establish that Redis performed no writes.

---

# **13. Observability Cost**

## **13.1 Synchronous paths**

When enabled, `_emit()` can synchronously invoke:

```txt
observer function
observer object method
matching client EventEmitter listeners
dispatcher dispatch() or emit() invocation
```

A slow synchronous observer or listener adds directly to:

* Command-capture latency.
* Execution-start latency.
* Execution-completion latency.
* Lease acquisition or release latency.

Synchronous exceptions are swallowed, but execution time already spent in the callback is not recovered.

## **13.2 Detached asynchronous paths**

A Promise returned by:

```js
dispatcher.dispatch(...)
```

receives a rejection handler but is not awaited.

Promises returned by observer functions or client listeners are not explicitly handled by the target.

Asynchronous event processing therefore does not extend the awaited transaction duration unless the callback performs substantial synchronous work before returning.

## **13.3 Slot-summary overhead**

Enabled events construct a base payload containing `_safeSlots()`.

For event call sites that already supplied `keySlots`, this results in a second slot-summary calculation before the supplied field overrides the base field.

The principal affected paths are:

```txt
transaction:queued
transaction:exec:start
transaction:exec:success
transaction:exec:abort
transaction:exec:error
```

## **13.4 Event payload allocation**

Each enabled event creates one payload object containing:

```txt
id
transactionId
commandCount
watchedKeysCount
keySlots
event-specific fields
```

The same mutable payload object is delivered sequentially to observer, client, and dispatcher paths.

## **13.5 Duration fields are partial measurements**

Execution duration uses `Date.now()`.

It begins after same-slot validation and ends before lease release.

It includes:

```txt
start-event work
control-Promise waiting
transaction-phase acquisition
Redis command/reply waiting
result mapping
```

It excludes:

```txt
client/state preflight
same-slot validation
lease release or destruction
application work before exec()
```

The success/abort event and detailed result calculate duration separately, so their millisecond values can differ slightly.

`TransactionChain` exposes no dedicated `metrics()` method.

---

# **14. Memory Retention Across the Lifecycle**

Completing or disposing a transaction does not automatically clear every retained value.

| Retained field     | What it can hold                                     | Cleared by                                                                  |
| ------------------ | ---------------------------------------------------- | --------------------------------------------------------------------------- |
| `pipeline`         | Command arrays and argument references               | `clear()`, `reset()`, `discard()`, or garbage collection                    |
| `_watchedKeys`     | Raw key values, including duplicates                 | `unwatch()`, successful `discard()`, `reset()`, or garbage collection       |
| `_keyHints`        | Explicit key references                              | `reset()` restores initial hints; otherwise garbage collection              |
| `_controlPromises` | Every historical control Promise                     | `reset()` or garbage collection                                             |
| `_lastResult`      | Final `EXEC` reply, potentially a large nested array | `reset()` or garbage collection                                             |
| `_lastError`       | Main execution error and its attached data           | `reset()` or garbage collection                                             |
| `options`          | Observer, dispatcher, and initial key references     | Lifetime of the chain                                                       |
| `_routeKey`        | Routing key reference                                | `reset()` or garbage collection                                             |
| Lease fields       | Pooled execution resource                            | Execution/discard/disposal release paths, except documented early-path gaps |

## **14.1 Execution retains the command plan**

Successful and aborted execution do not clear `pipeline`.

This allows post-execution inspection, but it also retains command arguments.

```js
await tx.exec();

console.log(tx.length);
// Still the original command count.
```

## **14.2 Execution retains local watched keys**

⚠️ **External Redis behavior:** Redis normally clears server-side watched state during `EXEC`.

The target does not clear `_watchedKeys` after normal or aborted execution. The raw key references remain available through local inspection until reset or garbage collection.

## **14.3 Disposal releases resources, not data**

`dispose()`:

* Can issue best-effort `UNWATCH`.
* Releases or destroys a lease.

It does not clear:

```txt
pipeline
key hints
control Promises
last result
last error
route key
options
```

Use the documented local mutation APIs when retained diagnostic state is no longer required.

## **14.4 `reset()` retains lease fields**

`reset()` clears most local planning and result state but does not clear:

```txt
_lease
_leasePromise
_executionClient
```

It is not a substitute for disposal.

## **14.5 Result ownership**

Raw and detailed result objects are returned directly to application code.

`lastResult()` retains the same raw final result reference. Mutating a returned result Array can therefore also affect what `lastResult()` later exposes.

---

# **15. Operational Safety: Command Authority**

## **15.1 Arbitrary command capture**

The Proxy and `command()` can capture any command name:

```js
tx.someCommand(...args);
tx.command(name, ...args);
tx.raw([name, ...args]);
```

`TransactionChain` does not validate the name against Redis command metadata during capture.

It also does not classify a captured command as:

```txt
safe
read-only
destructive
blocking
administrative
transaction-compatible
```

The current `RawNodeRedis` client applies its command policy when `_send()` delegates to `sendCommand()`. A different compatible client can apply different or no policy.

> **Builder acceptance is not authorization**
>
> Successfully queueing a command proves only that the local command representation was accepted.

## **15.2 Manually captured control commands**

These calls do not activate dedicated transaction-control behavior:

```js
tx.raw(['WATCH', key]);
tx.command('UNWATCH');
tx.raw(['MULTI']);
tx.raw(['EXEC']);
tx.raw(['DISCARD']);
```

They enter the ordinary deferred pipeline.

Only `watch()`, `watchNow()`, `unwatch()`, and `unwatchNow()` use the immediate control path.

Manually adding transaction-control commands can produce an invalid or confusing Redis sequence.

---

# **16. Operational Safety: Argument Ownership**

Because command arguments are shallowly retained, application mutation can change what is eventually encoded.

```txt
capture mutable value
        │
        ▼
value remains shared
        │
        ├─ application mutates it
        └─ later exec() encodes current contents
```

This is especially relevant for:

```txt
Buffer payloads
typed arrays
object values relying on String conversion
nested arrays
custom conversion objects
```

If a stable snapshot is required, application code must create it before capture.

The chain itself does not freeze or clone arbitrary arguments.

---

# **17. Operational Safety: Size and Pressure**

## **17.1 No transaction byte limit**

The target has no option named:

```txt
maxTransactionBytes
maxArgumentBytes
maxResultBytes
maxWatchedKeys
maxKeyHints
maxControlPromises
```

A transaction can remain below `commandLimit` while retaining substantial memory.

## **17.2 Execution fan-out**

At execution time, every queued command produces a delegated send Promise.

A very large transaction can therefore create a short-lived burst of:

```txt
Promises
command tickets
command envelopes
pending reply entries
encoded Buffer parts
Redis QUEUED replies
detailed-result copies
```

The target does not expose a transaction-specific pressure or health API.

The current `RawNodeRedis` client exposes broader pressure and pending-command diagnostics, but those belong to the client rather than the transaction module.

## **17.3 Offline and connection pressure**

If the supplied client admits commands while offline, the entire transaction command sequence can depend on that client’s offline-queue behavior.

`TransactionChain` does not reserve offline-queue capacity or perform an all-or-nothing local admission check for its `C + 2` transaction-phase commands.

---

# **18. Operational Safety: Cluster Validation**

## **18.1 Internal extraction is non-exhaustive**

Unknown commands default to treating argument index `1` as a key.

This can:

* Miss additional keys.
* Treat a non-key option as a key.
* Produce an incorrect route key.
* Produce a false local cross-slot rejection.
* Fail to detect an actual cross-slot transaction.

## **18.2 Key hints are additive**

Explicit hints do not suppress inferred keys.

Adding a correct hint cannot remove an incorrectly inferred fallback key.

## **18.3 Route-key divergence**

A persistent route established by `WATCH` remains after `unwatch()`.

The persistent route is not automatically added to the current discovered-key inventory. Local same-slot validation can therefore validate current command keys without comparing them to the retained route.

Create a separate chain when changing to an unrelated routing scope.

## **18.4 Validation is local preflight**

Passing local same-slot validation does not prove that:

* Every real command key was discovered.
* The Redis Cluster topology is current.
* The selected node accepts every command.
* Redis will not return a Cluster error.
* A failover will not interrupt the transaction.

---

# **19. Operational Safety: WATCH and Isolation**

## **19.1 Await WATCH before dependent reads**

`watch()` returns before Redis acknowledgement.

When application logic reads a value and computes a conditional update, use the awaited control path:

```js
await tx.watchNow(key);
```

Otherwise, the application read can begin before the WATCH control Promise fulfills.

## **19.2 WATCH is not a lock**

⚠️ **External Redis behavior**

WATCH is optimistic conflict detection. It does not block another client from writing.

The application must be prepared for:

```js
results === null
```

and must decide whether repeating the operation is safe.

## **19.3 Resource occupancy**

In isolated mode, `watchNow()` can hold one transaction-role resource while application code reads and computes.

Do not treat that resource as unlimited or free merely because command capture itself is local.

## **19.4 Fallback isolation**

When role acquisition is unavailable or disabled, the chain uses the original client.

The target does not establish an exclusive connection lane in that mode.

---

# **20. Operational Safety: Result Interpretation**

## **20.1 Non-null does not mean every command succeeded**

Detailed mode calculates:

```js
ok: results !== null
```

An `EXEC` result Array can contain `Error` objects while:

```js
detail.ok === true
detail.aborted === false
tx.state() === 'executed'
```

Applications requiring all commands to succeed must inspect individual result elements.

## **20.2 Null is not an exception**

`EXEC === null` produces:

```txt
state       executed
aborted     true
lastResult  null
```

The Promise resolves.

## **20.3 No rollback assumption**

⚠️ **External Redis behavior**

Redis transactions do not provide SQL-style rollback for command errors inside the executed transaction.

Do not assume that an Error element means preceding or following successful commands were undone.

## **20.4 Result-array retention**

Large Redis reply Arrays remain reachable through:

```js
tx.lastResult()
```

until reset or garbage collection.

---

# **21. Operational Safety: Timeout and Delivery Ambiguity**

A local `TX_TIMEOUT` or `TX_ABORTED` error indicates that the local Promise race completed through its timeout or signal branch.

It does not establish:

```txt
that MULTI was not sent
that queued commands were not sent
that EXEC was not sent
that Redis did not execute the transaction
that Redis rolled back anything
```

The error path marks the lease dirty and can request destructive release. This protects future users of the pooled resource from a potentially misaligned reply stream, but it does not determine server outcome.

Do not automatically replay an operation after an ambiguous failure unless application-specific evidence establishes that repetition is safe.

---

# **22. Operational Safety: Concurrency**

## **22.1 Shared builder ordering**

Command capture is synchronous, but a chain shared across asynchronous workflows receives commands in actual invocation order.

```js
await Promise.all([
  buildPartA(tx),
  buildPartB(tx),
]);
```

The source does not assign commands to a particular task or stabilize ordering across competing application flows.

## **22.2 Concurrent `exec()`**

The target does not have an explicit `executing` guard inside `exec()`.

Two calls made before `_executed` becomes true can begin overlapping execution attempts:

```js
const first = tx.exec();
const second = tx.exec();
```

This can duplicate the transaction sequence and cause both calls to compete over:

```txt
state fields
last result
last error
lease fields
release behavior
```

One chain should have one serial execution owner.

## **22.3 Concurrent control mutation**

`watch()` and `unwatch()` use the narrower executed/discarded guard. They are not explicitly blocked solely by the `executing` or `failed` state.

Do not add immediate control operations after `exec()` has begun.

## **22.4 Reset during active work**

`reset()` has no state guard.

Calling it while control or execution Promises are active can clear local bookkeeping while delegated work continues.

It does not cancel that work.

---

# **23. Operational Safety: Retry Behavior**

`retryOnAbort()` and `RawNodeRedis.withTransaction()` retry only when their coordinator-selected result is exactly `null`.

They do not provide:

```txt
backoff
jitter
error classification
idempotency
exactly-once execution
automatic rollback
safe repetition after timeout
```

A callback can run several times. Side effects outside the final Redis transaction can also repeat.

Detailed result objects are non-null, including an aborted detailed result, unless application code explicitly maps that abort back to the coordinator’s `null` sentinel.

---

# **24. Operational Safety: Redaction and Data Exposure**

## **24.1 Preview redaction is partial**

`preview()` defaults to redaction, but only selected command positions are handled for:

```txt
SET
MSET
MSETNX
HSET
XADD
EVAL
```

It does not comprehensively sanitize arbitrary dynamic commands.

## **24.2 EVAL limitation**

For `EVAL`, only the script-source position becomes:

```txt
[lua]
```

Keys and `ARGV` values remain present.

Other script command names are not handled by this redactor.

## **24.3 Raw surfaces**

These expose unredacted command or key data:

```txt
pipeline
commands()
toPipeline()
slotInfo()
allKeys()
detailedResult.commands
preview({ redact: false })
cross-slot error detail
```

Even a redacted preview preserves:

```txt
command names
command keys
routeKey
slot numbers
counts
non-covered values
```

## **24.4 Event metadata**

Built-in transaction event payloads do not include the command list, but they can include:

```txt
transaction IDs
command counts
watched-key counts
Cluster slot numbers
lease IDs
error codes
durations
```

Treat these as operational data.

---

# **25. Operational Safety: Cleanup and Release Errors**

## **25.1 Always retain a disposal boundary**

An application-level cleanup boundary is important because automatic execution cleanup does not cover every path.

Examples outside the main execution `finally` include:

```txt
client preflight rejection
same-slot preflight rejection
stored-control rejection
empty fast path
```

A prior control can already have acquired a lease before one of these paths occurs.

Use:

```js
const tx = redis.multi();

try {
  // Build and execute.
} finally {
  await tx.dispose();
}
```

## **25.2 Reset is not cleanup**

`reset()`:

* Does not send `UNWATCH`.
* Does not await controls.
* Does not release a lease.
* Clears `_leaseDirty`.
* Retains `_lease`, `_leasePromise`, and `_executionClient`.

Dispose before resetting a lifecycle that may own Redis watch state or a transaction-role resource.

## **25.3 Clone is not WATCH replay**

A clone can contain copied watched-key metadata and state `'watching'`, but it has:

```txt
no copied control Promises
no copied lease
no replayed WATCH
```

Do not execute a clone as though its copied watch metadata established a server-side optimistic condition.

## **25.4 Lease release failure**

`_releaseLease()` catches release errors and does not rethrow them.

The optional target-level signal is:

```txt
transaction:lease:error
```

When observability is disabled, an otherwise successful transaction can resolve without exposing that release failure through its returned Promise.

---

# **26. Operational Tuning Levers**

| Lever                                           | Exact effect                                                    | Limitation                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `commandLimit`                                  | Bounds ordinary queued-command count                            | Does not bound bytes and can be bypassed by direct `pipeline` mutation              |
| `validateClusterKeys: false`                    | Skips automatic `assertSameSlot()` in `exec()`                  | Does not eliminate preview/event slot summaries or server-side Cluster requirements |
| `detailed: false`                               | Avoids detailed wrapper, command copies, and extra slot summary | Raw final result still remains in `lastResult()`                                    |
| Avoid frequent `preview()` in a hot path        | Avoids repeated command copies and key/slot scans               | Diagnostic visibility is reduced                                                    |
| Keep observer/listener work small               | Limits synchronous event-path latency                           | Asynchronous observer Promise rejection must still be handled by the observer       |
| Reuse one acquired lease within one transaction | Avoids reacquisition per command                                | Long-lived WATCH workflows occupy the pool resource                                 |
| `isolate: false`                                | Avoids role-pool acquisition                                    | Transaction-exclusive resource ownership is not established                         |
| Shared Redis Cluster hash tag                   | Allows local same-slot checks to pass for related keys          | Key extraction must still identify the relevant keys                                |
| `clear()`                                       | Drops queued command references                                 | Retains watches, hints, route, controls, and lease                                  |
| `reset()` after disposal                        | Reuses the same Proxy and ID with cleared local state           | Reset alone is unsafe as cleanup                                                    |
| New chain per unrelated operation               | Separates route, controls, results, and lifecycle state         | Adds constructor and Proxy allocation                                               |
| `dispose()` in `finally`                        | Releases retained transaction resources                         | Does not clear diagnostic data or command arguments                                 |

---

# **27. Capacity Planning Model**

For a transaction containing `C` commands and `P` historical controls, an application should account for at least these target-level structures:

```txt
persistent before execution
  C command Arrays
  argument references
  H key hints
  W watched-key entries
  P control Promises

transient during execution
  P-entry control snapshot
  C + 2 send Promises
  C + 2 aggregate-reply positions
  timeout Promise/timer/listener when configured
  repeated key-discovery and slot arrays

additional in detailed mode
  C copied command Arrays
  queued-reply slice
  detailed wrapper
  another slot summary
```

With the current `RawNodeRedis` client, transaction-phase execution can additionally create one command ticket and envelope per `MULTI`, queued command, and `EXEC`.

Actual byte use depends primarily on:

```txt
argument sizes
result sizes
key lengths
command arity
event configuration
client encoding behavior
pool state
```

---

# **28. Benchmark Status**

> No benchmark result is established by this module. Measure transaction size, queueing cost, pool acquisition latency, Redis round trips, allocations, and event-loop delay in the deployment environment.

Useful measurements include:

| Measurement                        | What it reveals                                                 |
| ---------------------------------- | --------------------------------------------------------------- |
| Build time versus command count    | Proxy, command-array, and repeated slot-summary costs           |
| Heap growth while building         | Retained command and argument size                              |
| `preview()` latency                | Diagnostic copying and key/slot scan cost                       |
| `exec()` latency without isolation | Client, network, Redis, and reply-processing cost               |
| First isolated `exec()` latency    | Pool creation and connection setup                              |
| Warm isolated `exec()` latency     | Idle-resource acquisition and Redis execution                   |
| Active lease duration              | Pool occupancy, especially around WATCH workflows               |
| Event-loop delay                   | Impact of large synchronous scans, copies, and observers        |
| Pending-command peak               | Delegated `C + 2` transaction command fan-out                   |
| Dirty lease destruction rate       | Frequency of ambiguous or failed execution paths                |
| Error elements inside EXEC arrays  | Command-level failures not represented by transaction rejection |

---

# **29. Runtime Requirements**

The target directly or conditionally relies on:

```txt
ES modules
node:buffer
Proxy
Promise and async/await
Array, Map, Set, and Symbol
AbortSignal-compatible objects when cancellation is used
setTimeout and clearTimeout when timeoutMs is positive
Symbol.asyncDispose for explicit asynchronous resource management
a Redis-compatible client exposing sendCommand(args)
optional sendCommandToKey() and acquireRole()
```

The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

`TransactionChain` is server-oriented JavaScript because it imports `node:buffer` and delegates to a Redis client. It does not itself create worker threads or use synchronous filesystem APIs.

---

# **30. Production Safety Checklist**

| Check                               | Required interpretation                                                                |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| Transaction size is bounded         | Bound commands and bytes at the application boundary; `commandLimit` covers only count |
| Keys are immutable during planning  | Copy mutable key/value Buffers when a stable snapshot is required                      |
| WATCH is acknowledged               | Use `watchNow()` before read-dependent computation                                     |
| One chain has one execution owner   | Do not share a chain across concurrent `exec()` calls                                  |
| Cluster key discovery was reviewed  | Internal extraction is pragmatic, not complete Redis metadata                          |
| Route scope remains consistent      | Create a new chain when moving to an unrelated slot after WATCH/UNWATCH                |
| Detailed results are inspected      | Check individual result elements for `Error` objects                                   |
| Null is handled explicitly          | Treat `EXEC === null` as an optimistic conflict                                        |
| Timeout is treated as ambiguous     | Do not assume Redis canceled already admitted work                                     |
| Retry callbacks are repeat-safe     | No coordinator establishes idempotency                                                 |
| Preview output is protected         | Redaction is command-specific and route keys remain visible                            |
| Observers are lightweight           | Synchronous observers and listeners run on the transaction path                        |
| Async observers handle rejection    | Their returned Promises are not managed by the target                                  |
| Lease pressure is monitored         | WATCH can retain an isolated resource during application work                          |
| Disposal is awaited                 | Retain `await tx.dispose()` in `finally`                                               |
| Reset follows cleanup               | Reset does not send `UNWATCH` or release a lease                                       |
| Clone WATCH metadata is not trusted | Clone does not replay the server-side control command                                  |
| Release errors are observable       | Enable and monitor `transaction:lease:error` when release visibility is required       |

---

# **31. Performance and Safety Invariants**

1. The local command queue is an Array.
2. The Array append itself is amortized `O(1)`.
3. `command()` performs additional slot-summary work after every successful capture.
4. Dynamic and typed command capture use the `command()` path.
5. `raw()` and `add()` copy the outer command array but skip the queued-event path.
6. Command arguments are retained by reference.
7. `commandLimit` bounds command count only.
8. Direct `pipeline` mutation bypasses the limit and state checks.
9. Unknown Proxy properties allocate command-builder closures.
10. Known method reads allocate bound functions.
11. Structured `HSET` and `XADD` forms allocate flattened argument lists.
12. Every control call adds a retained Promise.
13. Control barriers copy and revisit all stored control Promises.
14. Key discovery scans hints, watched keys, and queued commands.
15. Buffer deduplication identities allocate base64 strings.
16. String key slot calculation requires UTF-8 byte conversion.
17. CRC16 work is linear in hashed key bytes.
18. Public slot diagnostics can recompute the same inventory several times.
19. Disabling automatic cross-slot validation does not disable every slot summary.
20. `commands()`, `toPipeline()`, `preview()`, detailed mode, and `clone()` allocate command-array copies.
21. Those copies are shallow.
22. A normal execution creates `C + 2` transaction-phase send Promises.
23. Stored controls use a separate Promise aggregate.
24. Every transaction-phase send is created before the aggregate is awaited.
25. The target does not stop later send creation after an earlier rejection.
26. The target does not call the client pipeline API.
27. Current RawNodeRedis assigns each transaction command its own ticket and envelope.
28. Current connection batching can coalesce writes but does not establish a one-write guarantee.
29. Isolated sends share one lease acquisition Promise per chain.
30. The first isolated operation can incur connection creation cost.
31. WATCH can hold a lease during application computation.
32. `UNWATCH` does not release the lease.
33. Timeout and AbortSignal create local race machinery only.
34. Local timeout does not cover the stored control barrier.
35. Local timeout or abort does not cancel admitted Redis work.
36. Main execution failures dirty the lease.
37. Dirty-resource destruction can shift cost to later pool creation.
38. Synchronous observers and listeners add directly to operation latency.
39. Event-enabled paths can calculate slot summaries more than once per event.
40. Execution retains pipeline commands and local watched-key values.
41. Disposal releases resources but does not clear retained command or result data.
42. Reset clears local state but does not release retained lease fields.
43. Clone copies watch metadata without replaying WATCH.
44. Non-null `EXEC` results can still contain command Error objects.
45. Detailed `ok` does not mean every command succeeded.
46. TransactionChain does not implement rollback.
47. TransactionChain does not establish exactly-once execution.
48. TransactionChain does not establish retry idempotency.
49. TransactionChain does not enforce command authorization during capture.
50. Performance and safety must be measured across the target, delegated client, connection, Redis server, and deployment network.

Reply: “Begin Chapter 14” to continue.
