# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 7 — Key Discovery, Route Keys, Redis Cluster Slots, and Cross-Slot Validation**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/utils/crc16.js`, `src/redis/client.js`, `src/redis/skins/cluster/index.js`
> Source status: Current source verified for this chapter. 

`TransactionChain` maintains a local key inventory for three related but distinct purposes:

1. Inspecting the keys associated with a transaction.
2. Calculating and validating Redis Cluster slots.
3. Selecting a route key for connection or node affinity.

The inventory combines explicit key hints, currently watched keys, and keys inferred from queued commands. The inference logic is intentionally pragmatic rather than a complete Redis command-key specification. Applications using unusual, module-provided, or dynamically shaped commands must not assume that automatic extraction is authoritative.

---

# **1. Responsibility Boundary**

| Responsibility                                           | `TransactionChain` behavior     |
| -------------------------------------------------------- | ------------------------------- |
| Store explicit key hints                                 | Yes                             |
| Include `WATCH` keys                                     | Yes                             |
| Infer keys from selected command shapes                  | Yes                             |
| Deduplicate the combined key list                        | Yes                             |
| Calculate Redis Cluster slots                            | Delegates to `calculateSlot()`  |
| Reject locally discovered cross-slot transactions        | Yes, when validation is invoked |
| Choose a route key                                       | Yes                             |
| Discover Redis Cluster topology                          | No                              |
| Maintain the 16,384-slot node map                        | No                              |
| Handle `MOVED` or `ASK` itself                           | No                              |
| Use the client’s full command metadata/key specification | No                              |
| Prove that every Redis command key was discovered        | No                              |
| Send key hints to Redis                                  | No                              |

The key APIs are local and synchronous. Calling `key()`, `keys()`, `allKeys()`, `slot()`, `slotInfo()`, or `assertSameSlot()` does not send a Redis command, acquire a connection, or contact a Redis Cluster node.

---

# **2. Public Key and Slot API**

| Member             | Kind                 | Purpose                                                          | Returns               | Redis I/O |
| ------------------ | -------------------- | ---------------------------------------------------------------- | --------------------- | --------: |
| `key(key)`         | Public instance API  | Append one explicit key hint                                     | Transaction Proxy     |      None |
| `keys(...keys)`    | Public instance API  | Add key hints, or inspect all keys when called with no arguments | Proxy or key array    |      None |
| `allKeys()`        | Public instance API  | Return the combined deduplicated key inventory                   | Key array             |      None |
| `slot()`           | Public instance API  | Validate the inventory and return its common slot                | Number or `undefined` |      None |
| `slotInfo()`       | Public-by-return API | Return aggregate transaction key and slot information            | Object                |      None |
| `assertSameSlot()` | Public instance API  | Assert that all discovered keys share a slot                     | Transaction Proxy     |      None |

The exact implementations and return shapes are defined directly by the target module. 

## **2.1 State restrictions**

| Operation                      | `building` | `watching` | `executing` | `executed` | `discarded` | `failed` |
| ------------------------------ | ---------: | ---------: | ----------: | ---------: | ----------: | -------: |
| `key(key)`                     |        Yes |        Yes |          No |         No |          No |       No |
| `keys(...keys)` with arguments |        Yes |        Yes |          No |         No |          No |       No |
| `keys()` with no arguments     |        Yes |        Yes |         Yes |        Yes |         Yes |      Yes |
| `allKeys()`                    |        Yes |        Yes |         Yes |        Yes |         Yes |      Yes |
| `slot()`                       |        Yes |        Yes |         Yes |        Yes |         Yes |      Yes |
| `slotInfo()`                   |        Yes |        Yes |         Yes |        Yes |         Yes |      Yes |
| `assertSameSlot()`             |        Yes |        Yes |         Yes |        Yes |         Yes |      Yes |

`key()` and mutating `keys(...)` calls use the normal mutable-state guard. The inspection and validation methods do not.

---

# **3. Key-Discovery Mental Model**

```txt
constructor options.keys
          │
          ▼
     explicit hints
  key() / keys(...)
          │
          ├──────────────────────┐
          │                      │
WATCH keys                       │
          │                      │
          ├──────────────────────┤
          │                      ▼
queued command arrays ──► internal command-key extraction
                                 │
                                 ▼
                       concatenate in source order
                                 │
                                 ▼
                          local deduplication
                                 │
                                 ▼
                              allKeys()
                                 │
                ┌────────────────┴────────────────┐
                ▼                                 ▼
       calculateSlot()                    route-key choice
                │                                 │
                ▼                                 ▼
       assertSameSlot()          acquireRole / sendCommandToKey
```

The key inventory and route key are related, but they are not the same state:

* `_allKeys()` does not include the persistent internal `_routeKey`.
* An existing route key can survive after its watched key has been removed.
* Slot validation examines the current discovered-key inventory, not necessarily the persistent route key.
* The route key controls delegation; it is not added to the Redis command arguments.

---

# **4. `key(key)`**

## **4.1 Signature**

```js
key(key)
```

## **4.2 Behavior**

`key()`:

1. Asserts that the transaction is mutable.
2. Appends the supplied value directly to the internal key-hint array.
3. Returns the transaction Proxy.

```js
tx.key('account:{42}:status');
```

The hint is local metadata. It does not:

* Queue a Redis command.
* Send `WATCH`.
* Increment `length`.
* Change transaction state.
* Immediately calculate a slot.
* Immediately set the persistent route key.
* Emit `transaction:queued`.

## **4.3 Input treatment**

`key()` performs no normalization or filtering.

These values are all retained:

```js
tx.key('name');
tx.key(Buffer.from('binary-key'));
tx.key(42);
tx.key(null);
tx.key(undefined);
tx.key({ tenant: 42 });
```

Because slot calculation uses permissive conversion by default, non-byte values can later be converted with `String(...)`. For example, `undefined` can be treated as the bytes of the string `"undefined"` for slot calculation even though the current command encoder normally rejects an undefined command argument.

> **Hint validity is not command validity**
>
> Successful key-hint capture does not prove that the same value is valid as a Redis command argument.

## **4.4 Ownership**

The hint value itself is not cloned.

```js
const key = Buffer.from('account:{42}');

tx.key(key);

key.fill(0);
```

The transaction retains the same Buffer reference. Later key inspection and slot calculation observe its current contents.

---

# **5. `keys(...keys)`**

## **5.1 Dual signature**

```js
keys(...keys)
keys()
```

This method has two modes:

| Call               | Behavior                                  | Return            |
| ------------------ | ----------------------------------------- | ----------------- |
| `keys('a', 'b')`   | Add explicit hints                        | Transaction Proxy |
| `keys(['a', 'b'])` | Add explicit hints from one array         | Transaction Proxy |
| `keys()`           | Return the current combined key inventory | Array             |

The no-argument form is equivalent to:

```js
tx.allKeys();
```

## **5.2 Input normalization**

When exactly one argument is an array, that array becomes the source list:

```js
tx.keys(['a', 'b']);
```

Otherwise, the argument list itself is used:

```js
tx.keys('a', 'b');
```

Only `undefined` and `null` are removed:

```js
tx.keys('a', null, undefined, '', 0, false);
```

adds:

```js
['a', '', 0, false]
```

The method does not recursively flatten nested arrays:

```js
tx.keys(['a'], ['b']);
```

adds two array values rather than the strings `'a'` and `'b'`.

Spread an existing key array to avoid nested values:

```js
const keys = ['a', 'b'];

tx.keys(...keys);
```

## **5.3 Empty mutator calls**

These calls are mutating-mode calls even though they add no keys:

```js
tx.keys([]);
tx.keys(undefined);
tx.keys(null);
```

They still perform the mutable-state check and return the Proxy.

By contrast:

```js
tx.keys();
```

is inspection mode and does not perform a mutable-state check.

---

# **6. `allKeys()` and the Combined Inventory**

## **6.1 Signature**

```js
allKeys()
```

## **6.2 Exact source order**

The internal inventory is assembled in this order:

```txt
1. Explicit key hints
2. Current watched keys
3. Extracted keys from queued command 1
4. Extracted keys from queued command 2
5. ...
```

It is then deduplicated while preserving the first occurrence.

```js
const tx = new TransactionChain(client, {
  keys: ['hint:{42}'],
});

tx
  .watch('watched:{42}')
  .set('value:{42}', 'ready');

tx.allKeys();
```

The conceptual order is:

```js
[
  'hint:{42}',
  'watched:{42}',
  'value:{42}',
]
```

The assembly, extraction, deduplication, and route-resolution helpers are internal implementation details rather than stable public APIs. 

## **6.3 Return ownership**

`allKeys()` returns a new outer array on every call.

```js
const first = tx.allKeys();
const second = tx.allKeys();

console.log(first === second); // false
```

Mutating the returned array does not modify the transaction’s hint, watch, or command arrays:

```js
const keys = tx.allKeys();

keys.length = 0;

console.log(tx.allKeys().length); // Unchanged by the local truncation.
```

Individual values are not deep-copied. Returned Buffers or objects can still refer to values retained by the transaction.

## **6.4 Inventory changes over time**

The combined list is recalculated on every call.

| Operation                            | Effect on `allKeys()`                                                                          |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `key()` / mutating `keys()`          | Adds hints                                                                                     |
| `watch()`                            | Adds watched keys                                                                              |
| `unwatch()`                          | Removes the watched-key portion                                                                |
| Queueing a command                   | Adds any internally inferred keys                                                              |
| `clear()`                            | Removes keys inferred from queued commands; hints and watched keys remain                      |
| `reset()`                            | Restores hints from normalized constructor `options.keys` and removes current watches/commands |
| Directly mutating `pipeline`         | Can immediately alter inferred keys                                                            |
| Mutating a retained Buffer or object | Can alter identity or slot calculation                                                         |

---

# **7. Key Deduplication**

The target does not compare every key by its final Redis byte representation.

It creates one identity string per value:

```txt
Buffer value      → value.toString('base64')
Other value       → String(value)
```

The first key with a given identity is retained.

## **7.1 Identity examples**

| Values                           | Deduplication behavior                                   |
| -------------------------------- | -------------------------------------------------------- |
| `'42'` and `42`                  | Collide because both identities are `'42'`               |
| `null` and `'null'`              | Collide                                                  |
| `undefined` and `'undefined'`    | Collide                                                  |
| `false` and `'false'`            | Collide                                                  |
| Two ordinary objects             | Often collide as `'[object Object]'`                     |
| Two Buffers with identical bytes | Collide through equal base64 text                        |
| `Uint8Array([1, 2])` and `'1,2'` | Collide through `String(...)`                            |
| `Buffer.from('a')` and `'YQ=='`  | Collide because the Buffer’s base64 identity is `'YQ=='` |

> **Deduplication is pragmatic**
>
> It is not a general byte-equality function across every supported Redis key representation. Applications should use consistent key types.

## **7.2 First occurrence wins**

Because hints are added before watched and inferred keys, an identity collision retains the hint representation.

```txt
hint representation
      │
      └── wins over matching watched or inferred identity
```

This retained value is then used for:

* `allKeys()`.
* Slot calculation.
* `slotInfo().keys`.
* The execution route fallback when no persistent route key exists.

## **7.3 Error indexes use the deduplicated order**

The `keyIndex` attached to a cross-slot error identifies the index in this combined, deduplicated key list.

It is not:

* A command index.
* An argument index in the pipeline.
* A watched-key index.
* A Redis server result index.

---

# **8. Internal Command-Key Extraction**

🔒 **Internal / unstable API**

`extractCommandKeys()` is not exported and is not a public command-metadata API. It recognizes selected command layouts and uses a fallback for everything else.

## **8.1 Extraction table**

| Command group                                                                                | Keys inferred                                                  |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `PING`, `AUTH`, `HELLO`, `SELECT`, `MULTI`, `EXEC`, `DISCARD`, `UNWATCH`, `SCRIPT`, `CLIENT` | No keys                                                        |
| `EVAL`, `EVALSHA`, `EVAL_RO`, `EVALSHA_RO`                                                   | `numKeys` arguments beginning at index `3`                     |
| `MGET`, `DEL`, `UNLINK`, `EXISTS`, `TOUCH`                                                   | Every argument beginning at index `1`                          |
| `MSET`, `MSETNX`                                                                             | Arguments at indexes `1`, `3`, `5`, …                          |
| `RENAME`, `RENAMENX`, `SMOVE`, `RPOPLPUSH`, `BRPOPLPUSH`, `LMOVE`, `BLMOVE`                  | Arguments at indexes `1` and `2`                               |
| `BLPOP`, `BRPOP`, `BZPOPMIN`, `BZPOPMAX`                                                     | Arguments beginning at index `1`, excluding the final argument |
| `XREAD`, `XREADGROUP`                                                                        | First half of arguments following the first `STREAMS` token    |
| Every other command                                                                          | Argument at index `1`, when present                            |

The exact switch is defined by the current target and does not consult the client’s broader key-specification module. 

## **8.2 Keyless command group**

The following return an empty inferred-key list:

```txt
PING
AUTH
HELLO
SELECT
MULTI
EXEC
DISCARD
UNWATCH
SCRIPT
CLIENT
```

This classification applies only to local key inference. It does not validate whether manually queueing transaction-control commands is meaningful or supported.

## **8.3 Script commands**

For:

```txt
EVAL
EVALSHA
EVAL_RO
EVALSHA_RO
```

the implementation reads:

```js
Number(command[2])
```

If the result is finite and greater than zero, it takes that number of items beginning at index `3`.

```js
tx.raw([
  'EVAL',
  'return 1',
  2,
  'script:{42}:a',
  'script:{42}:b',
  'argv-value',
]);
```

The inferred keys are:

```js
[
  'script:{42}:a',
  'script:{42}:b',
]
```

The target does not locally validate that the key count is an integer, that enough arguments exist, or that the Lua source uses those keys.

## **8.4 Multi-key commands**

For commands such as `MGET` and `DEL`, all remaining arguments are treated as keys.

```js
tx.raw([
  'MGET',
  'account:{42}:name',
  'account:{42}:status',
]);
```

For `MSET` and `MSETNX`, alternating key positions are used:

```js
tx.raw([
  'MSET',
  'account:{42}:name',
  'Ada',
  'account:{42}:status',
  'active',
]);
```

The inferred keys are:

```js
[
  'account:{42}:name',
  'account:{42}:status',
]
```

No local key/value-pair arity validation occurs during extraction.

## **8.5 Two-key movement commands**

The extractor treats arguments `1` and `2` as keys for:

```txt
RENAME
RENAMENX
SMOVE
RPOPLPUSH
BRPOPLPUSH
LMOVE
BLMOVE
```

Any additional arguments are not considered keys by this local switch.

## **8.6 Blocking pop commands**

For:

```txt
BLPOP
BRPOP
BZPOPMIN
BZPOPMAX
```

the last argument is treated as non-key data, and preceding arguments beginning at index `1` are treated as keys.

The implementation assumes the final-position timeout layout. It does not validate the timeout itself.

## **8.7 `XREAD` and `XREADGROUP`**

The target searches the full command array for the first value whose uppercase string representation equals:

```txt
STREAMS
```

It then assumes that the remaining arguments are divided evenly into:

```txt
stream keys
stream IDs
```

For example:

```js
tx.raw([
  'XREAD',
  'COUNT',
  10,
  'STREAMS',
  'events:{42}:a',
  'events:{42}:b',
  '0-0',
  '$',
]);
```

infers:

```js
[
  'events:{42}:a',
  'events:{42}:b',
]
```

If `STREAMS` is missing, no keys are inferred.

## **8.8 Default fallback**

Every command not explicitly listed uses:

```js
command[1]
```

when that argument is not `undefined`.

```js
tx.raw([
  'CUSTOM',
  'MODE',
  'actual:{42}:key',
]);
```

The fallback infers:

```js
['MODE']
```

It does not infer:

```js
['actual:{42}:key']
```

This behavior can produce:

* False positives for keyless commands whose first argument is a subcommand.
* False negatives for keys appearing after argument index `1`.
* Partial results for unlisted multi-key commands.
* Incorrect route selection.
* Incorrect local cross-slot validation.

> **No complete Redis key-spec guarantee**
>
> Dynamic Proxy command support is broader than the local key-extraction switch. The ability to queue a command does not mean its key layout is understood.

## **8.9 Explicit hints are additive**

A key hint does not replace an inferred key.

```js
tx
  .key('actual:{42}:key')
  .raw([
    'CUSTOM',
    'MODE',
    'actual:{42}:key',
  ]);
```

The inventory is conceptually:

```js
[
  'actual:{42}:key', // explicit hint
  'MODE',            // fallback inference
]
```

If those values hash to different slots, `assertSameSlot()` still rejects. There is no public API that suppresses extraction for one queued command.

For a command whose layout the target does not understand, disabling automatic validation and supplying an explicit first hint can establish a route key, but it transfers correctness responsibility to the application and delegated client.

## **8.10 Malformed direct pipeline entries**

Because `pipeline` is publicly mutable, application code can insert non-array values. The internal extractor returns no keys for a non-array or empty array.

That does not make the entry executable or valid. It only means the local inventory does not obtain a key from it.

---

# **9. Redis Cluster Slot Calculation**

`TransactionChain` imports and calls:

```js
calculateSlot(key)
```

without supplying slot-calculation options.

The supporting implementation uses:

```txt
CRC16/XMODEM(key hash bytes) & 0x3fff
```

This produces one of 16,384 slot numbers:

```txt
0 through 16,383
```

The current slot utility also implements Redis-style non-empty hash-tag selection. 

## **9.1 TransactionChain slot-calculation defaults**

Because no options are passed, the supporting defaults are:

| Slot option   |     Effective value |
| ------------- | ------------------: |
| `strictTypes` |             `false` |
| `maxKeyBytes` | `512 * 1024 * 1024` |
| `encoding`    |            `'utf8'` |

These are supporting-module defaults, not `TransactionChain` constructor options.

There is no transaction option for overriding:

```txt
strictTypes
maxKeyBytes
encoding
```

## **9.2 Key conversion**

| Key value                 | Slot-calculation representation      |
| ------------------------- | ------------------------------------ |
| `Buffer`                  | Existing bytes                       |
| String                    | Encoded with UTF-8                   |
| `ArrayBuffer`             | Buffer over its bytes                |
| Typed-array or `DataView` | Buffer view over its byte range      |
| Other value               | `String(value)`, then UTF-8 encoding |

Examples of permissive conversion include:

```txt
42         → "42"
null       → "null"
undefined  → "undefined"
false      → "false"
object     → result of its String conversion
```

A value can therefore have a locally calculated slot even when later command encoding rejects or transforms it differently.

## **9.3 Hash-tag behavior**

When a key contains a valid non-empty `{...}` segment, only the bytes inside the first recognized pair are hashed.

```txt
account:{42}:balance
account:{42}:version
```

both hash the bytes:

```txt
42
```

and therefore share a slot.

### **Hash-tag edge cases**

| Key shape              | Bytes hashed                                                      |
| ---------------------- | ----------------------------------------------------------------- |
| `account:{42}:balance` | `42`                                                              |
| `account:42:balance`   | Full key                                                          |
| `account:{}:balance`   | Full key because the first pair is empty                          |
| `account:{42`          | Full key because no closing brace exists                          |
| `foo{}{bar}`           | Full key; the empty first pair causes tag selection to be invalid |
| `foo{bar}{zap}`        | `bar`                                                             |
| `foo{{bar}}zap`        | `{bar`                                                            |

Hash tags coordinate slot selection. They do not merge or alias the actual Redis keys.

---

# **10. `slot()`**

## **10.1 Signature**

```js
slot()
```

## **10.2 Return value**

| Inventory                       | Result                                    |
| ------------------------------- | ----------------------------------------- |
| No discovered keys              | `undefined`                               |
| One discovered key              | That key’s slot                           |
| Several keys in one slot        | Their common slot                         |
| Several keys in different slots | Synchronous `TX_CLUSTER_CROSS_SLOT` throw |
| Key conversion or size failure  | Supporting `RedisSlotError` propagates    |

## **10.3 Exact process**

```txt
allKeys()
   │
   ├─ empty ──► undefined
   │
   ▼
assertSameSlot()
   │
   ▼
calculateSlot(first key)
   │
   ▼
slot number
```

For a multi-key inventory, the first key’s slot is calculated once inside `assertSameSlot()` and again when `slot()` returns it.

## **10.4 One-key validation nuance**

`assertSameSlot()` returns immediately when the inventory contains zero or one key. It does not call `calculateSlot()` in that case.

`slot()` subsequently calls `calculateSlot()` for the one-key case, so it can still reveal an invalid or oversized key.

```txt
assertSameSlot() with one key  → equality check succeeds without slot conversion
slot() with one key            → slot conversion occurs
```

## **10.5 No route-key guarantee**

`slot()` returns the slot of the current first discovered key.

It does not necessarily return the slot of an already persisted internal route key, because `_routeKey` is not part of `_allKeys()`.

---

# **11. `slotInfo()`**

## **11.1 Signature**

```js
slotInfo()
```

## **11.2 Exact result shape**

```js
{
  slot,
  keys,
  commandCount,
  watchedKeys,
}
```

| Field          | Meaning                                                       |
| -------------- | ------------------------------------------------------------- |
| `slot`         | Common discovered-key slot, or `undefined` when no keys exist |
| `keys`         | Fresh combined deduplicated key array                         |
| `commandCount` | Current `pipeline.length`                                     |
| `watchedKeys`  | Shallow copy of the raw watched-key array                     |

## **11.3 Example**

```js
const info = tx.slotInfo();

console.log(info);
```

Conceptual output:

```js
{
  slot: 8000,
  keys: [
    'account:{42}:status',
    'account:{42}:version',
  ],
  commandCount: 2,
  watchedKeys: [],
}
```

The actual slot depends on the key bytes.

## **11.4 Not a safe or redacted inspection API**

`slotInfo()` exposes raw key values:

* Explicit hints.
* Watched keys.
* Inferred command keys.
* Duplicated watched keys in `watchedKeys`.

It does not apply `preview()` redaction.

It can also throw because its `slot` field is obtained through `slot()`.

## **11.5 Different from `crc16.js` `slotInfo()`**

The supporting CRC16 module has its own diagnostic function named `slotInfo(key)`. `TransactionChain.slotInfo()` does not call or expose that richer helper.

The transaction result does not include:

```txt
CRC value
hash-tag text
hash-tag byte range
key byte count
hash-byte count
```

---

# **12. `assertSameSlot()`**

## **12.1 Signature**

```js
assertSameSlot()
```

## **12.2 Success behavior**

When the combined key inventory has zero, one, or several same-slot keys:

```js
const returned = tx.assertSameSlot();

console.log(returned === tx); // true
```

It is chainable and performs no Redis I/O.

## **12.3 Cross-slot error**

The first conflicting slot produces:

```txt
Transaction keys must hash to the same Redis Cluster slot.
```

Code:

```txt
TX_CLUSTER_CROSS_SLOT
```

Exact detail shape:

```js
{
  expectedSlot,
  actualSlot,
  keyIndex,
  key,
}
```

| Detail field   | Meaning                                         |
| -------------- | ----------------------------------------------- |
| `expectedSlot` | Slot calculated from the first deduplicated key |
| `actualSlot`   | Slot of the first conflicting key               |
| `keyIndex`     | Index in the combined deduplicated inventory    |
| `key`          | Raw conflicting key value                       |

The error also receives the current `transactionId`.

It does not attach:

* The first key.
* A command index.
* A command name.
* A Redis reply.
* A `cause`.

## **12.4 Stops at the first conflict**

The method does not collect every slot mismatch. It throws as soon as one key differs from the first key’s slot.

```txt
first key → expected slot
second key → same, continue
third key → different, throw
later keys → not inspected
```

## **12.5 Supporting slot errors pass through**

Failures thrown by `calculateSlot()` are not converted into `TransactionChainError`.

Possible supporting failures include:

| Supporting code            | Trigger                                                   |
| -------------------------- | --------------------------------------------------------- |
| `REDIS_SLOT_KEY_TOO_LARGE` | Key bytes exceed the supporting default limit             |
| `REDIS_SLOT_INVALID_KEY`   | A key cannot be converted to a string/byte representation |

These are `RedisSlotError` instances from `src/redis/utils/crc16.js`.

---

# **13. Automatic Validation During `exec()`**

The normalized transaction option is:

```js
validateClusterKeys: true
```

unless the supplied value is exactly `false`.

For a non-empty or watched transaction, `exec()` performs:

```js
if (this.options.validateClusterKeys) {
  this.assertSameSlot();
}
```

## **13.1 Validation position**

```txt
assert client
assert not executed/discarded
resolve exec options
check pre-aborted signal
empty fast path
        │
        ▼
assertSameSlot()
        │
        ▼
state = executing
emit transaction:exec:start
await control Promises
MULTI / commands / EXEC
```

Therefore, an automatic cross-slot failure occurs before:

* State becomes `'executing'`.
* `transaction:exec:start` is emitted.
* `MULTI` is initiated.
* The main execution `try`/`catch`/`finally` begins.

## **13.2 Promise behavior**

A direct call:

```js
tx.assertSameSlot();
```

throws synchronously.

An automatic failure from:

```js
await tx.exec();
```

is exposed as a rejected Promise because `exec()` is async.

The same `TX_CLUSTER_CROSS_SLOT` error is not wrapped as `TX_EXEC_FAILED`.

## **13.3 State after automatic failure**

The transaction remains in its prior local state:

```txt
building
or
watching
```

It is not marked:

```txt
executed
failed
aborted
discarded
```

## **13.4 Lease cleanup caveat**

A prior `watch()` may already have:

* Initiated Redis I/O.
* Acquired a transaction-role lease.
* Established a persistent route key.

The cross-slot preflight failure occurs before the execution release `finally`, so that existing lease is not released by the failed `exec()` call.

Retain explicit cleanup:

```js
try {
  await tx.exec();
} finally {
  await tx.dispose();
}
```

## **13.5 Empty fast-path exception**

The empty fast path checks only:

```txt
pipeline.length === 0
watchedKeys.length === 0
```

Explicit key hints do not make a transaction non-empty.

```js
const tx = redis.multi({
  keys: [
    'a:{1}',
    'b:{2}',
  ],
});

await tx.exec();
```

This path can return:

```js
[]
```

without validating the hints because the empty fast path occurs before `assertSameSlot()`.

## **13.6 Validation also applies to standalone clients**

The target does not test whether the supplied client is a Redis Cluster client.

With default options, a standalone transaction whose discovered keys calculate to different slots is rejected locally even though standalone Redis does not route through Cluster slots.

Disable this local check only through:

```js
const tx = redis.multi({
  validateClusterKeys: false,
});
```

This does not disable explicit APIs:

```js
tx.assertSameSlot();
tx.slot();
tx.slotInfo();
```

They continue to validate.

## **13.7 Disabling validation does not establish correctness**

With validation disabled:

* The route key is still selected.
* The transaction still uses one execution target when that integration is available.
* Incorrectly inferred or cross-slot keys are not repaired.
* The delegated client or Redis server can still reject the transaction.
* `TransactionChain` does not prove that all command keys are compatible.

⚠️ **External Redis behavior:** Redis Cluster transactions require their key operations to be valid for the selected node and slot. Local validation is a preflight aid, not a replacement for server enforcement.

---

# **14. Route-Key Selection**

The route key is a separate local value used to obtain or address the execution target.

It is not:

* Automatically sent as an extra Redis argument.
* Included in `allKeys()` merely because it was persisted.
* Guaranteed to equal the first current discovered key.
* Guaranteed to remain relevant after `unwatch()` or queue mutation.
* A public stable field.

## **14.1 Route-selection points**

| Operation                     | Route expression                                             |
| ----------------------------- | ------------------------------------------------------------ |
| `watch()`                     | Existing route, first new watched key, or first key hint     |
| `unwatch()`                   | Existing route, first current watched key, or first key hint |
| `exec()`                      | Existing route or first combined discovered key              |
| `preview()`                   | Existing route or first combined discovered key              |
| `discard()`                   | Existing route, first current watched key, or first key hint |
| `dispose()` cleanup `UNWATCH` | Existing route or first current watched key                  |

## **14.2 Persistent route establishment**

`watch()` calls the internal route resolver.

Conceptually:

```js
const routeKey =
  existingRoute ||
  firstNewWatchKey ||
  firstHint;
```

When that expression produces anything other than `undefined`, it is stored as the persistent route key.

Neither of these methods directly persists a route:

```js
tx.key(key);
tx.keys(key);
```

Their hints instead participate in the later `exec()` fallback.

## **14.3 Key-hint precedence during ordinary execution**

When no persistent route exists, `exec()` uses the first item returned by `allKeys()`.

Because hints come first:

```txt
first explicit hint
      │
      └── usually becomes the execution route fallback
```

This allows an explicit hint to direct execution when internal command extraction cannot identify the desired key.

## **14.4 WATCH establishes sticky routing**

Once a truthy watched key has established the persistent route, later hints and commands do not replace it.

```js
await tx.watchNow('watch:{42}');

tx
  .key('hint:{42}')
  .set('value:{42}', 'ready');
```

The persisted watched-key route continues to take precedence.

## **14.5 `unwatch()` does not clear the route**

`unwatch()`:

* Chooses a route.
* Clears `_watchedKeys`.
* Sends `UNWATCH`.
* Retains `_routeKey`.

This supports continued use of the same transaction execution target, but it also permits the route key and current key inventory to diverge.

## **14.6 Route key is not validated against current keys**

Consider:

```txt
1. WATCH lock:{1}       → persistent route is lock:{1}
2. UNWATCH              → watched-key inventory is cleared
3. queue SET value:{2}  → current allKeys() contains only value:{2}
4. assertSameSlot()     → one discovered key, so it succeeds
5. exec()               → route still prefers lock:{1}
```

The persistent route is not part of `_allKeys()`, so same-slot validation does not compare it with `value:{2}`.

> **Route and inventory can diverge**
>
> Reuse after `unwatch()` should remain within the same routing scope. Use a new transaction chain when moving to an unrelated Redis Cluster slot.

## **14.7 Reset and clone behavior**

| Operation           | Route behavior                                                   |
| ------------------- | ---------------------------------------------------------------- |
| `clear()`           | Retains persistent route                                         |
| `unwatch()`         | Retains persistent route                                         |
| `reset()`           | Clears persistent route                                          |
| `clone()`           | Does not copy persistent route                                   |
| Successful `exec()` | Lease is released, but local route field is not explicitly reset |
| `dispose()`         | Releases lease; does not reset route field                       |

A clone can contain copied watched-key values while having no copied persistent route or server-side watch state.

## **14.8 Truthiness nuance**

The source uses `||`, not `??`, for route precedence.

Consequences include:

* An existing falsy route such as `''`, `0`, `false`, or `null` does not win over the next candidate.
* The first watched key can be skipped when it is falsy and a hint follows it.
* A falsy final fallback can still be returned because it is the final operand.
* `_send()` treats every route except `undefined` as present.

Use ordinary non-empty string or Buffer keys for predictable route precedence.

---

# **15. Route-Key Delegation**

The internal send path first resolves the execution client. It then chooses:

```js
target.sendCommandToKey(routeKey, args, {
  dedicated: false,
  role: 'transaction',
});
```

when:

```txt
routeKey !== undefined
and
target.sendCommandToKey is a function
```

Otherwise it uses:

```js
target.sendCommand(args, {
  dedicated: false,
  role: 'transaction',
});
```

## **15.1 Request/reply separation**

| Layer                      | Behavior                                                               |
| -------------------------- | ---------------------------------------------------------------------- |
| RawNode Redis sends        | The original command array, such as `MULTI`, `SET ...`, or `EXEC`      |
| Routing metadata           | `routeKey` is passed to the client integration separately              |
| Redis normally replies     | ⚠️ External behavior determined by the actual command                  |
| `TransactionChain` exposes | The normal transaction result; the route key is not added to the reply |

The route key is client-side routing metadata. Redis does not receive it as an extra transaction argument.

---

# **16. Standalone and Cluster Integration**

## **16.1 Current standalone client**

The current `RawNodeRedis` implementation provides:

```js
sendCommandToKey(_key, args, options = {}) {
  return this.sendCommand(args, options);
}
```

For a standalone client, the route key is ignored and the command uses the same ordinary client path.

## **16.2 Current Cluster client without an isolated lease**

The current Cluster implementation’s `sendCommandToKey()`:

1. Calculates the slot of the supplied route key.
2. Obtains command metadata.
3. Routes the command using that explicit slot.

Because `TransactionChain` supplies the same execution route to `MULTI`, queued commands, and `EXEC`, the route key directs those calls toward the same slot-selection basis.

## **16.3 Current Cluster transaction-role lease**

When the transaction requests a role lease, the current Cluster client:

1. Reads `options.routeKey` or `options.routeBy`.
2. Calculates its slot when present.
3. Selects a master.
4. Gets that node’s client.
5. Delegates `acquireRole()` to the node client.

The transaction then caches the leased node-level execution client. 

```txt
TransactionChain routeKey
          │
          ▼
calculate Cluster slot
          │
          ▼
select master node
          │
          ▼
acquire transaction-role lease
          │
          ▼
WATCH / MULTI / commands / EXEC
on the cached node-level client
```

## **16.4 Missing route key**

When no usable route key is established:

* `TransactionChain` delegates without key affinity or requests a role with an undefined route.
* The supplied client decides which execution resource or node is used.
* Keyless Cluster transactions must not be assumed to remain connection-affine unless the selected integration provides that guarantee.
* `TransactionChain` itself does not select a topology node.

## **16.5 No topology ownership**

`TransactionChain` does not:

* Load `CLUSTER SLOTS`.
* Maintain slot-to-node mappings.
* Refresh topology.
* Parse `MOVED`.
* Send `ASKING`.
* Rebind an in-progress transaction after failover.
* Prove that a redirected sequence remains one Redis transaction.

Those responsibilities are delegated to the current Cluster client and Redis server.

---

# **17. Safe Slot Summaries**

🔒 **Internal / unstable API**

The target has a non-throwing slot-summary helper used by:

```txt
preview()
detailed exec results
transaction event payloads
```

It conceptually performs:

```js
try {
  return unique(
    allKeys().map((key) => calculateSlot(key)),
  );
} catch {
  return [];
}
```

## **17.1 Result meaning**

| Result           | Possible interpretation                  |
| ---------------- | ---------------------------------------- |
| `[]`             | No keys                                  |
| `[]`             | At least one key failed slot calculation |
| `[slot]`         | All calculated keys share that slot      |
| `[slotA, slotB]` | Multiple locally calculated slots        |
| More values      | More distinct locally calculated slots   |

An empty safe summary is therefore ambiguous. It does not always mean that the transaction is keyless.

## **17.2 All-or-nothing failure**

If one key throws during slot calculation, the helper discards the entire slot summary and returns `[]`. It does not return slots successfully calculated before the failure.

## **17.3 Safe summary does not validate**

The helper does not throw a cross-slot error. It reports distinct slot values when calculation succeeds.

The actual execution guard uses `assertSameSlot()`, not this safe summary.

---

# **18. Local Key APIs and Redis I/O**

| API                | RawNode Redis sends | Redis reply | Local result                |
| ------------------ | ------------------- | ----------- | --------------------------- |
| `key(key)`         | Nothing             | None        | Hint added; Proxy returned  |
| `keys(...keys)`    | Nothing             | None        | Hints added; Proxy returned |
| `keys()`           | Nothing             | None        | Combined key array          |
| `allKeys()`        | Nothing             | None        | Combined key array          |
| `slot()`           | Nothing             | None        | Slot number or `undefined`  |
| `slotInfo()`       | Nothing             | None        | Aggregate object            |
| `assertSameSlot()` | Nothing             | None        | Proxy or synchronous error  |

A later `exec()` uses the resulting inventory and route metadata, but these inspection calls themselves do not modify Redis state.

---

# **19. Error Reference for Key and Slot Operations**

| Error / code               | Trigger                                            | Direct API behavior                    | `exec()` behavior                       | State change                                   |
| -------------------------- | -------------------------------------------------- | -------------------------------------- | --------------------------------------- | ---------------------------------------------- |
| `TX_CLUSTER_CROSS_SLOT`    | Two discovered keys calculate to different slots   | Synchronous throw                      | Rejected Promise before execution state | None                                           |
| `REDIS_SLOT_KEY_TOO_LARGE` | A calculated key exceeds the supporting byte limit | Supporting `RedisSlotError` propagates | Rejected Promise if calculation occurs  | Depends on phase; preflight leaves prior state |
| `REDIS_SLOT_INVALID_KEY`   | Key cannot be converted to bytes                   | Supporting `RedisSlotError` propagates | Rejected Promise if calculation occurs  | Depends on phase                               |
| `TX_ALREADY_EXECUTED`      | `key()` or mutating `keys()` after execution       | Synchronous throw                      | Not applicable                          | None                                           |
| `TX_ALREADY_DISCARDED`     | `key()` or mutating `keys()` after discard         | Synchronous throw                      | Not applicable                          | None                                           |
| `TX_INVALID_STATE`         | Hint mutation while executing or after failure     | Synchronous throw                      | Not applicable                          | None                                           |

## **19.1 Cross-slot failure is local**

`TX_CLUSTER_CROSS_SLOT` is created before a Redis transaction command is sent by that execution path.

It is not:

* A Redis server `CROSSSLOT` message.
* A Redis `EXECABORT`.
* A topology error.
* A command-policy error.

## **19.2 Prior controls can already exist**

Although the cross-slot error is local, an earlier `WATCH` may already have reached Redis. Therefore, “local preflight failure” does not always mean that the chain caused no Redis I/O during its lifetime.

---

# **20. Security and Data-Exposure Considerations**

## **20.1 Raw keys are exposed**

These surfaces expose raw key values:

```txt
keys()
allKeys()
slotInfo().keys
slotInfo().watchedKeys
TX_CLUSTER_CROSS_SLOT.detail.key
preview().routeKey
```

Do not log them indiscriminately when Redis key names encode:

* Tenant identifiers.
* User identifiers.
* Resource names.
* Internal topology information.
* Operational metadata.

## **20.2 Slot numbers are not complete redaction**

A slot number does not directly reveal a key, but repeated slot values can still expose routing relationships between operations.

Transaction events can include:

```txt
keySlots
```

when observability is enabled.

## **20.3 `preview()` redaction does not redact its route key**

Even when command values and watched keys are redacted, `preview()` returns the selected `routeKey` as a raw value.

That behavior is documented fully in Chapter 10.

## **20.4 Conversion can execute application code**

For non-Buffer values, deduplication and slot calculation can call:

```js
String(value)
```

An object with a custom conversion method can:

* Throw.
* Mutate application state.
* Return unstable strings.
* Produce a value different from command encoding expectations.

Use strings or byte-oriented key types for deterministic behavior.

---

# **21. Example: Same-Slot Hints and Commands**

This example performs only local inspection. The client method is not invoked.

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
  keys: [
    'account:{42}:balance',
  ],
});

try {
  tx
    .key('account:{42}:version')
    .set('account:{42}:status', 'ready')
    .incr('account:{42}:version');

  console.log(tx.keys());
  // [
  //   'account:{42}:balance',
  //   'account:{42}:version',
  //   'account:{42}:status'
  // ]

  console.log(tx.slot());
  // One numeric slot in the range 0..16383.

  const returned = tx.assertSameSlot();

  console.log(returned === tx);
  // true

  console.log(tx.slotInfo());
} finally {
  await tx.dispose();
}
```

## **21.1 Behavior**

* Constructor `keys` contributes the first hint.
* `key()` contributes another hint.
* `SET` and `INCR` contribute inferred keys.
* The duplicate version key is deduplicated.
* Every key uses the `{42}` hash tag.
* No Redis command is sent.

## **21.2 Limitation**

This proves only local slot agreement. It does not prove that Redis accepts the queued commands or their arguments.

---

# **22. Example: Detect a Cross-Slot Transaction Before Execution**

```js
import {
  TransactionChain,
  TransactionChainError,
} from './src/redis/skins/fluent/transaction.js';

const client = {
  sendCommand() {
    throw new Error('No Redis I/O expected.');
  },
};

const tx = new TransactionChain(client);

try {
  tx
    .set('account:{1}:status', 'ready')
    .set('account:{2}:status', 'ready');

  try {
    tx.assertSameSlot();
  } catch (error) {
    if (
      error instanceof TransactionChainError &&
      error.code === 'TX_CLUSTER_CROSS_SLOT'
    ) {
      console.error({
        transactionId: error.transactionId,
        expectedSlot: error.detail.expectedSlot,
        actualSlot: error.detail.actualSlot,
        keyIndex: error.detail.keyIndex,
        conflictingKey: error.detail.key,
      });
    } else {
      throw error;
    }
  }
} finally {
  await tx.dispose();
}
```

## **22.1 Behavior**

* Both `SET` keys are inferred from argument index `1`.
* The hash tags contain different bytes.
* `assertSameSlot()` throws synchronously on the first conflict.
* Transaction state remains `'building'`.
* No Redis command is sent.

---

# **23. Example: Inspect Script and Stream-Key Extraction**

```js
import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

const tx = new TransactionChain({
  sendCommand() {
    throw new Error('No Redis I/O expected.');
  },
});

try {
  tx
    .raw([
      'EVAL',
      'return 1',
      2,
      'script:{42}:a',
      'script:{42}:b',
      'argv',
    ])
    .raw([
      'XREAD',
      'COUNT',
      10,
      'STREAMS',
      'events:{42}:a',
      'events:{42}:b',
      '0-0',
      '$',
    ]);

  console.log(tx.allKeys());
  // [
  //   'script:{42}:a',
  //   'script:{42}:b',
  //   'events:{42}:a',
  //   'events:{42}:b'
  // ]

  tx.assertSameSlot();
} finally {
  await tx.dispose();
}
```

## **23.1 Behavior**

* `EVAL` takes two keys from its declared key-count region.
* `XREAD` finds `STREAMS` and treats the first half of the remaining arguments as stream keys.
* All four keys share `{42}`.
* Script source and stream IDs are not treated as keys.

## **23.2 Limitations**

* The target does not validate Lua syntax.
* It does not validate the script’s declared key count against actual script behavior.
* It assumes the `XREAD` key/ID halves are correctly shaped.
* It does not consult Redis server command metadata.

---

# **24. Example: Explicit Hint Does Not Replace Fallback Extraction**

```js
import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

const tx = new TransactionChain({
  sendCommand() {
    throw new Error('No Redis I/O expected.');
  },
});

try {
  tx
    .key('actual:{42}:key')
    .raw([
      'CUSTOM',
      'MODE',
      'actual:{42}:key',
    ]);

  console.log(tx.allKeys());
  // [
  //   'actual:{42}:key',
  //   'MODE'
  // ]

  // This can reject because the hint and fallback-inferred value
  // can calculate to different slots.
  tx.assertSameSlot();
} finally {
  await tx.dispose();
}
```

## **24.1 Behavior**

The internal fallback assumes `command[1]` is the key. The explicit hint is additive, so both values remain in the inventory.

## **24.2 Limitation**

`CUSTOM` is not established as a Redis command by this module. This example demonstrates local extraction only and intentionally performs no execution.

---

# **25. Example: Persistent Route and Current Keys Can Diverge**

This example uses a local mock client to acknowledge immediate controls.

```js
import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

const controls = [];

const client = {
  options: {
    roles: {
      enabled: false,
    },
  },

  sendCommand(args) {
    controls.push({
      routeKey: undefined,
      args: args.slice(),
    });

    return Promise.resolve('OK');
  },

  sendCommandToKey(routeKey, args) {
    controls.push({
      routeKey,
      args: args.slice(),
    });

    return Promise.resolve('OK');
  },
};

const tx = new TransactionChain(client, {
  isolate: false,
});

try {
  await tx.watchNow('lock:{1}');
  await tx.unwatchNow();

  tx.set('value:{2}', 'ready');

  console.log(tx.allKeys());
  // ['value:{2}']

  console.log(tx.slotInfo().keys);
  // ['value:{2}']

  console.log(tx.preview().routeKey);
  // 'lock:{1}'

  console.log(controls);
  // WATCH and UNWATCH were both routed using 'lock:{1}'.
} finally {
  await tx.dispose();
}
```

## **25.1 Behavior**

* `WATCH` persists `lock:{1}` as the route key.
* `UNWATCH` clears the watched-key inventory.
* The persistent route survives.
* The new `SET` contributes only `value:{2}` to `allKeys()`.
* `slotInfo()` does not report the persistent route.
* `preview()` does.

## **25.2 Limitation**

Calling `exec()` after this sequence would use the persisted route preference even though local same-slot validation considers only the current discovered inventory. Begin a new transaction when changing routing scope.

---

# **26. Operational Guidance**

| Requirement                                               | Source-backed approach                                                                                       |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Keep several keys on one Cluster slot                     | Use a shared non-empty hash tag                                                                              |
| Inspect every locally discovered key                      | `allKeys()` or `keys()`                                                                                      |
| Add known routing context                                 | `key()` or mutating `keys()`                                                                                 |
| Validate before starting application-side execution logic | Call `assertSameSlot()` explicitly                                                                           |
| Obtain the common slot                                    | `slot()`                                                                                                     |
| Inspect slot, keys, command count, and watches            | `slotInfo()`                                                                                                 |
| Handle an unsupported command shape                       | Inspect `allKeys()` and add hints, recognizing that hints do not remove fallback keys                        |
| Move to an unrelated routing scope after WATCH            | Create a new transaction chain                                                                               |
| Avoid standalone cross-slot preflight                     | Set `validateClusterKeys: false` when that local policy is not desired                                       |
| Protect key names in logs                                 | Do not log `allKeys()`, `slotInfo()`, error detail, or raw route previews without application-level handling |

---

# **27. Key and Slot Caveats**

| Caveat                                                      | Current behavior                                                    |   |                                             |
| ----------------------------------------------------------- | ------------------------------------------------------------------- | - | ------------------------------------------- |
| Extraction is incomplete                                    | Unknown commands default to argument index `1`                      |   |                                             |
| Hints are additive                                          | They do not override or remove inferred keys                        |   |                                             |
| Hints are not commands                                      | Redis never receives them directly                                  |   |                                             |
| `key()` does not filter values                              | `null` and `undefined` can become hints                             |   |                                             |
| `keys()` filters only nullish items                         | It does not validate remaining key types                            |   |                                             |
| Deduplication is not universal byte equality                | Buffer base64 and `String(value)` identities are used               |   |                                             |
| `assertSameSlot()` with one key does not calculate its slot | `slot()` does                                                       |   |                                             |
| `slotInfo()` can throw                                      | It calls `slot()`                                                   |   |                                             |
| `slotInfo()` is unredacted                                  | Raw key values are returned                                         |   |                                             |
| Safe slot summaries can hide conversion errors              | They return `[]` on any calculation failure                         |   |                                             |
| Validation runs on standalone clients                       | No Cluster-capability test is made                                  |   |                                             |
| Empty execution ignores hints                               | The fast path depends only on commands and watched keys             |   |                                             |
| WATCH can precede local validation                          | Immediate control I/O may already have occurred                     |   |                                             |
| Route key is separate from `allKeys()`                      | A retained route can become stale                                   |   |                                             |
| `unwatch()` retains route state                             | It clears watches, not routing affinity                             |   |                                             |
| `clear()` retains hints and route                           | It removes queued commands only                                     |   |                                             |
| `reset()` clears route                                      | It restores initial constructor hints                               |   |                                             |
| `clone()` does not copy route state                         | It copies hints and watched-key values                              |   |                                             |
| Route precedence uses `                                     |                                                                     | ` | Falsy values can affect candidate selection |
| Disabling validation does not repair routing                | Correctness remains delegated to the application, client, and Redis |   |                                             |
| No topology discovery occurs here                           | Cluster node ownership belongs to the supplied client               |   |                                             |

---

# **28. Key-Discovery and Routing Invariants**

1. Explicit key hints are local metadata.
2. `key()` adds exactly one hint without normalization.
3. Mutating `keys()` removes only `null` and `undefined`.
4. `keys()` with no arguments is an inspection call.
5. `allKeys()` returns hints, watched keys, and inferred command keys in that order.
6. The returned inventory is freshly allocated.
7. Inventory values are not deep-copied.
8. Buffer identities use base64 text for deduplication.
9. Non-Buffer identities use `String(value)`.
10. The first colliding representation wins.
11. Command extraction is internal and non-exhaustive.
12. Unknown commands default to argument index `1`.
13. Explicit hints do not replace inferred keys.
14. Slot calculation uses the supporting module’s default permissive conversion.
15. Slot numbers range from `0` through `16,383`.
16. A valid non-empty hash tag controls the bytes being hashed.
17. Empty or incomplete hash tags cause the full key to be hashed.
18. `slot()` returns `undefined` when no keys exist.
19. `slot()` validates all discovered keys before returning a common slot.
20. `slotInfo()` exposes raw keys and can throw.
21. `assertSameSlot()` returns the Proxy on success.
22. `assertSameSlot()` stops at the first conflicting key.
23. Its `keyIndex` refers to the deduplicated combined inventory.
24. Supporting slot errors are not wrapped as transaction errors.
25. Automatic validation occurs before the `executing` state.
26. Automatic validation is enabled unless explicitly set to `false`.
27. Automatic validation is not conditioned on the client being clustered.
28. The empty execution fast path bypasses key-hint validation.
29. A prior `WATCH` can acquire resources before a later local slot failure.
30. The persistent route key is not part of `allKeys()`.
31. `unwatch()` does not clear the persistent route.
32. The execution route prefers a persisted route over the current first discovered key.
33. Route metadata is passed separately from Redis command arguments.
34. The current Cluster integration uses the route to select a master or explicitly routed slot.
35. The current standalone integration ignores the route key.
36. `TransactionChain` does not own topology discovery or redirection handling.
37. Local slot agreement does not prove command validity or successful Redis execution.
38. A new transaction chain is the clearest boundary when the routing scope changes.

Reply: “Begin Chapter 8” to continue.
