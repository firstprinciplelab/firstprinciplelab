# **RawNode Redis — `src/redis/skins/fluent/chain.js` Documentation**

## **CHAPTER 7 — GET, JSON Parsing, Key Lifecycle, and Rename Operations**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/chain.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/index.js`, `src/redis/core/parser.js`, `src/redis/core/encoders.js`, `src/redis/utils/crc16.js`
> Source status: Current source verified for this chapter.

# **1. Chapter Scope**

This chapter documents the chain’s immediate read and key-lifecycle methods:

```js
get()

del()
delete()

ttl()
pttl()
persist()
touch()
type()

rename(newKey)
renameNX(newKey)
renameNx(newKey)

applyTTL()
```

It covers:

* Raw `GET` result pass-through.
* Optional local JSON parsing.
* Buffer and `Uint8Array` decoding before `JSON.parse()`.
* Missing-key handling.
* Key deletion.
* TTL inspection in seconds and milliseconds.
* Removing a key’s expiration.
* Updating key-access metadata.
* Inspecting the Redis value type.
* Unconditional and conditional renaming.
* Default same-slot prevalidation for rename commands.
* Applying previously configured fluent TTL state as a standalone Redis command.
* Synchronous prevalidation errors versus Promise rejections.
* The fact that these methods do not clear pending fluent state.

The methods execute through the retained client’s:

```js
client.sendCommand(commandArray)
```

except for failures that occur locally before command execution begins. 

---

# **2. Public API Summary**

| Method             | Category                         | Command or behavior                                                           | Return                                            |
| ------------------ | -------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------- |
| `get()`            | Immediate async terminator       | `GET key`, optionally followed by local JSON parsing                          | Promise of the client result or parsed JSON value |
| `del()`            | Immediate command terminator     | `DEL key`                                                                     | Promise of client/Redis result                    |
| `delete()`         | Alias                            | Calls `del()`                                                                 | Promise of client/Redis result                    |
| `ttl()`            | Immediate command terminator     | `TTL key`                                                                     | Promise of client/Redis result                    |
| `pttl()`           | Immediate command terminator     | `PTTL key`                                                                    | Promise of client/Redis result                    |
| `persist()`        | Immediate command terminator     | `PERSIST key`                                                                 | Promise of client/Redis result                    |
| `touch()`          | Immediate command terminator     | `TOUCH key`                                                                   | Promise of client/Redis result                    |
| `type()`           | Immediate command terminator     | `TYPE key`                                                                    | Promise of client/Redis result                    |
| `rename(newKey)`   | Validating immediate terminator  | Local same-slot check, then `RENAME key newKey`                               | Promise, or synchronous prevalidation error       |
| `renameNX(newKey)` | Validating immediate terminator  | Local same-slot check, then `RENAMENX key newKey`                             | Promise, or synchronous prevalidation error       |
| `renameNx(newKey)` | Alias                            | Calls `renameNX(newKey)`                                                      | Same as `renameNX()`                              |
| `applyTTL()`       | State-aware immediate terminator | Selects `EXPIRE`, `PEXPIRE`, `EXPIREAT`, or `PEXPIREAT` from stored TTL state | Promise, or synchronous chain error               |

All are public instance APIs. None returns the chain itself.

`get()` is declared `async`. The other command helpers directly return the Promise created by the internal async execution method, after completing any synchronous prevalidation.

---

# **3. Immediate-Execution Mental Model**

These methods do not compile the pending fluent `SET` command.

Instead, each constructs its own command array and executes immediately.

```txt
KeyMutationChain
   │
   ├── key ─────────────────────────────────────┐
   │                                             │
   ├── get() ───────────────► ['GET', key]       │
   ├── del() ───────────────► ['DEL', key]       │
   ├── ttl() ───────────────► ['TTL', key]       │
   ├── persist() ───────────► ['PERSIST', key]   │
   ├── type() ──────────────► ['TYPE', key]      │
   │                                             │
   ├── rename(newKey)                            │
   │      ├── local same-slot validation         │
   │      └──► ['RENAME', key, newKey]           │
   │                                             │
   └── applyTTL()                                │
          ├── inspect stored TTL mode            │
          └──► expiration command                │
                                                   ▼
                                      client.sendCommand(args)
                                                   │
                                                   ▼
                                              Redis server
                                                   │
                                                   ▼
                                        client/parser result
                                                   │
                              ┌────────────────────┴─────────────┐
                              ▼                                  ▼
                         pass through                  optional JSON.parse()
```

Except for `get()` JSON parsing, these methods expose the result returned by the client without chain-level normalization. 

---

# **4. State Interaction Rules**

The methods in this chapter use only selected portions of chain state.

| Method category                                              | Chain state read                           |
| ------------------------------------------------------------ | ------------------------------------------ |
| `get()`                                                      | `key` and current GET parsing mode         |
| `del()`, `ttl()`, `pttl()`, `persist()`, `touch()`, `type()` | `key`                                      |
| `rename()` and `renameNX()`                                  | `key`, `validateClusterKeys`, and `newKey` |
| `applyTTL()`                                                 | `key` and configured TTL record            |

They do not consume:

* The pending `SET` value.
* `NX` or `XX` `SET` condition state.
* The `SET GET` old-value flag.
* A pending counter operation.
* The counter `ifNew()` flag.

They also do not clear those fields.

```js
const chain = redis
  .chain('profile:42')
  .text('active')
  .ex(60)
  .nx();

await chain.type();

// The pending SET remains fully configured.
console.log(chain.toCommand());
// ['SET', 'profile:42', 'active', 'EX', 60, 'NX']
```

Immediate execution is therefore independent from pending `save()` or `exec()` work unless the specific method explicitly reads the corresponding state.

---

# **5. `get()` — Raw Read and Optional JSON Parsing**

## **5.1 Signature**

```js
async get()
```

## **5.2 Execution sequence**

`get()` performs these steps:

```txt
1. Execute ['GET', key].
2. Await the client result.
3. If JSON parsing is disabled, return it unchanged.
4. If the result is null, return null unchanged.
5. Otherwise convert the result to text.
6. Run JSON.parse(text).
7. Return the parsed JavaScript value.
```

The source path is:

```js
const value = await this._executeCommand(
  ['GET', this.key],
  { command: 'GET' },
);
```

It then checks the internal parsing mode and the result’s null status. 

---

# **6. Raw GET Mode**

Raw mode is the default unless JSON parsing was enabled through constructor options or `asJson()`.

```js
const value = await redis
  .chain('profile:42')
  .get();
```

## **6.1 Request and reply separation**

| Layer                     | Behavior                                                                                                                                |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['GET', chain.key]`                                                                                                                    |
| Redis normally replies    | ⚠️ External Redis behavior: a bulk-string value, null when the key is absent, or a server error when the key holds an incompatible type |
| Chain exposes             | The client result unchanged in raw mode                                                                                                 |

Redis documents `GET` as returning the stored string value, null for a missing key, and an error when the stored value is not a Redis string. ([Redis][1])

## **6.2 Result shape with the current standard client**

The current RawNode Redis parser defaults to:

```js
returnBuffers: true
```

Under that default:

* An existing Redis bulk-string value is exposed as a `Buffer`.
* A missing key is exposed as JavaScript `null`.
* Redis server errors are represented by the client’s error path rather than returned as successful values.

If parser configuration changes `returnBuffers` to `false`, a bulk-string result is decoded to a UTF-8 string by the parser. A different compatible client can expose another result shape because the chain itself does not impose raw-mode conversion.  

```js
const value = await redis
  .chain('profile:42')
  .get();

if (Buffer.isBuffer(value)) {
  console.log(value.toString('utf8'));
} else {
  console.log(value);
}
```

---

# **7. Enabling JSON GET Mode**

JSON parsing can be enabled in four source-proven ways.

## **7.1 `asJson()`**

```js
const value = await redis
  .chain('profile:42')
  .asJson()
  .get();
```

`asJson()` changes the chain’s later GET parsing mode. It does not execute a read by itself.

## **7.2 Constructor `parseJson`**

```js
const chain = redis.chain('profile:42', {
  parseJson: true,
});

const value = await chain.get();
```

## **7.3 Constructor `asJson` alias**

```js
const chain = redis.chain('profile:42', {
  asJson: true,
});
```

`asJson` contributes to the normalized `parseJson` value but is not retained as a separate normalized option property.

## **7.4 Constructor `json`**

```js
const chain = redis.chain('profile:42', {
  json: true,
});
```

The constructor’s `json: true` option also enables the initial GET JSON parsing mode.

> **Important distinction**
>
> Calling the builder method:
>
> ```js
> chain.json(value)
> ```
>
> serializes a pending write value, but does not itself enable JSON parsing for later `get()` calls.
>
> By contrast, the constructor option:
>
> ```js
> { json: true }
> ```
>
> contributes to the initial parsing mode through option normalization.

---

# **8. Exact JSON Text Conversion**

Before `JSON.parse()`, the chain converts the successful non-null GET result with its internal `asString()` helper.

| Client result    | Text supplied to `JSON.parse()`                                       |
| ---------------- | --------------------------------------------------------------------- |
| `Buffer`         | `value.toString('utf8')`                                              |
| `Uint8Array`     | UTF-8 decoding of its represented byte range                          |
| String           | The same string through `String(value)`                               |
| Number           | JavaScript numeric string                                             |
| Boolean          | `'true'` or `'false'`                                                 |
| Arbitrary object | Ordinary JavaScript string coercion                                   |
| `ArrayBuffer`    | Ordinary `String(value)` conversion; no dedicated ArrayBuffer decoder |
| `null`           | Not converted or parsed; returned immediately                         |

The dedicated binary decoding paths cover `Buffer` and `Uint8Array`. Other values use:

```js
String(value)
```

The current standard parser normally exposes Redis bulk strings as Buffer or string rather than ArrayBuffer. 

## **8.1 Parsed return types**

Any valid JSON top-level value can be returned:

```txt
object
array
string
number
boolean
null
```

Examples:

| Stored Redis text | `asJson().get()` result |
| ----------------- | ----------------------- |
| `{"active":true}` | `{ active: true }`      |
| `[1,2,3]`         | `[1, 2, 3]`             |
| `"hello"`         | `'hello'`               |
| `42`              | `42`                    |
| `true`            | `true`                  |
| `null`            | `null`                  |

The chain does not require the JSON result to be an object or array.

---

# **9. Missing Key Versus Stored JSON `null`**

There are two paths that publicly return JavaScript `null`.

## **9.1 Missing Redis key**

Redis returns a null reply. The chain detects:

```js
value == null
```

and returns it without calling `JSON.parse()`. ([Redis][1])

## **9.2 Stored JSON text `null`**

Redis returns the non-null bytes:

```txt
null
```

The chain decodes them and evaluates:

```js
JSON.parse('null')
```

which also returns JavaScript `null`.

Therefore:

```js
const value = await redis
  .chain(key)
  .asJson()
  .get();
```

cannot distinguish these two cases from `value` alone:

```txt
key absent                 -> null
key contains JSON "null"   -> null
```

An application that must distinguish them needs an additional existence check or a storage convention that does not use top-level JSON `null`.

---

# **10. JSON Parse Failures**

If the GET command succeeds but the returned non-null data is not valid JSON, `get()` creates:

```txt
name: KeyMutationChainError
code: CHAIN_JSON_PARSE_FAILED
message: JSON parse failed.
command: GET
key: chain.key
cause: original JSON.parse error
```

Example:

```js
try {
  await redis
    .chain('profile:42')
    .asJson()
    .get();
} catch (error) {
  if (error?.code === 'CHAIN_JSON_PARSE_FAILED') {
    console.error('Stored value is not valid JSON.');
  }
}
```

Because `get()` is declared `async`, this failure is exposed as a rejected Promise.

## **10.1 Side effects before failure**

The Redis GET has already completed successfully before local parsing begins.

```txt
Redis GET succeeds
        │
        ▼
client result is resolved
        │
        ▼
local JSON.parse() fails
        │
        ▼
get() rejects with CHAIN_JSON_PARSE_FAILED
```

No Redis mutation occurs, but command execution and local decoding are separate success domains.

## **10.2 Metrics and callback nuance**

When chain metrics are enabled, malformed JSON can produce:

```txt
commands         +1
successes        +1
validationErrors +1
errors           unchanged by the parse failure
```

This occurs because `_executeCommand()` has already recorded command success before `get()` calls `JSON.parse()`. The later `_error()` call records a chain validation error.

Similarly, optional chain callbacks can observe:

```txt
chain:command
chain:success
chain:validation-error
```

for one `get()` call whose final Promise rejects because parsing failed. 

---

# **11. `del()` and `delete()`**

## **11.1 Signatures**

```js
del()
delete()
```

`delete()` is a direct alias:

```js
delete() {
  return this.del();
}
```

## **11.2 Command**

Both execute:

```js
['DEL', this.key]
```

## **11.3 Return behavior**

| Layer                     | Behavior                                                     |
| ------------------------- | ------------------------------------------------------------ |
| RawNode Redis chain sends | `['DEL', chain.key]`                                         |
| Redis normally replies    | ⚠️ External Redis behavior: an integer count of removed keys |
| Chain exposes             | Client result unchanged                                      |

Although Redis `DEL` supports multiple keys, this chain method always submits exactly one associated key. Redis ignores a missing key and counts only keys that were removed. ([Redis][2])

With the current parser defaults, the integer reply is normally exposed as a JavaScript number.

```js
const removed = await redis
  .chain('profile:42')
  .del();

console.log(removed);
```

The chain does not convert the result to a Boolean.

## **11.4 State after deletion**

Deleting the server-side key does not alter the chain object.

```js
const chain = redis
  .chain('profile:42')
  .text('active')
  .ex(60);

await chain.del();

console.log(chain.toCommand());
// The pending SET is still configured.
```

A later `save()` can recreate the deleted key using the retained pending value and TTL.

---

# **12. `ttl()` and `pttl()`**

## **12.1 Signatures**

```js
ttl()
pttl()
```

## **12.2 Commands**

```js
ttl();
// ['TTL', key]

pttl();
// ['PTTL', key]
```

## **12.3 Request and reply separation**

| Method   | RawNode Redis chain sends | Redis normally replies                                                                                                         | Chain exposes           |
| -------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------- |
| `ttl()`  | `['TTL', key]`            | ⚠️ External Redis behavior: remaining TTL in seconds, `-1` when the key has no expiration, or `-2` when it does not exist      | Client result unchanged |
| `pttl()` | `['PTTL', key]`           | ⚠️ External Redis behavior: remaining TTL in milliseconds, `-1` when the key has no expiration, or `-2` when it does not exist | Client result unchanged |

Redis documents those negative sentinel values for current Redis behavior. ([Redis][3])

With the current standard parser, these integer replies are ordinarily JavaScript numbers.

## **12.4 No local interpretation**

The chain does not map:

```txt
-2 -> null
-1 -> Infinity
positive number -> Duration object
```

Callers receive the client result and must interpret Redis’s sentinel values themselves.

```js
const ttl = await redis
  .chain('session:42')
  .ttl();

if (ttl === -2) {
  console.log('Key does not exist.');
} else if (ttl === -1) {
  console.log('Key exists without an expiration.');
} else {
  console.log(`Approximately ${ttl} seconds remain.`);
}
```

## **12.5 Pending TTL is not inspected**

`ttl()` and `pttl()` ask Redis about the server-side key. They do not report the chain’s locally configured `_ttl`.

```js
const chain = redis
  .chain('session:42')
  .ex(60);

const serverTtl = await chain.ttl();
```

The local `EX 60` builder state may not yet have been executed. `serverTtl` reflects Redis, not the pending builder.

---

# **13. `persist()`**

## **13.1 Signature**

```js
persist()
```

## **13.2 Command**

```js
['PERSIST', this.key]
```

## **13.3 Request and reply separation**

| Layer                     | Behavior                                                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['PERSIST', chain.key]`                                                                                        |
| Redis normally replies    | ⚠️ External Redis behavior: `1` when an expiration was removed; `0` when the key is absent or has no expiration |
| Chain exposes             | Client result unchanged                                                                                         |

Redis documents the integer result as `1` for a removed timeout and `0` otherwise. ([Redis][4])

The chain does not convert that result to Boolean.

## **13.4 Local TTL state remains configured**

`persist()` changes Redis state but does not clear the chain’s pending TTL builder.

```js
const chain = redis
  .chain('session:42')
  .ex(60);

await chain.persist();

// The chain still retains EX 60.
await chain.applyTTL();
```

The last call can reapply a 60-second expiration because the local fluent TTL state was not cleared.

---

# **14. `touch()`**

## **14.1 Signature**

```js
touch()
```

## **14.2 Command**

```js
['TOUCH', this.key]
```

## **14.3 Request and reply separation**

| Layer                     | Behavior                                                                                |
| ------------------------- | --------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['TOUCH', chain.key]`                                                                  |
| Redis normally replies    | ⚠️ External Redis behavior: an integer count of keys whose last-access time was updated |
| Chain exposes             | Client result unchanged                                                                 |

The chain supplies one key, so the Redis count is normally `1` for an existing touched key or `0` for a missing key. Redis ignores keys that do not exist. ([Redis][5])

`touch()` does not read or modify the key’s stored value through this module.

---

# **15. `type()`**

## **15.1 Signature**

```js
type()
```

## **15.2 Command**

```js
['TYPE', this.key]
```

## **15.3 Request and reply separation**

| Layer                     | Behavior                                                                                |
| ------------------------- | --------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['TYPE', chain.key]`                                                                   |
| Redis normally replies    | ⚠️ External Redis behavior: a simple-string type name, or `none` when the key is absent |
| Chain exposes             | Client result unchanged                                                                 |

Redis controls the set of type-name strings supported by the deployed server and modules. ([Redis][6])

With the current standard parser, a Redis simple-string reply is exposed as a JavaScript string.

```js
const keyType = await redis
  .chain('profile:42')
  .type();

console.log(keyType);
```

No enum or wrapper object is created by `KeyMutationChain`.

---

# **16. Rename API**

## **16.1 Signatures**

```js
rename(newKey)
renameNX(newKey)
renameNx(newKey)
```

`renameNx()` is an alias for `renameNX()`.

| Method             | Redis command         | Destination handling                                   |
| ------------------ | --------------------- | ------------------------------------------------------ |
| `rename(newKey)`   | `RENAME key newKey`   | Redis may overwrite an existing destination            |
| `renameNX(newKey)` | `RENAMENX key newKey` | Redis renames only when the destination does not exist |
| `renameNx(newKey)` | Same as `renameNX()`  | Alias                                                  |

---

# **17. Rename Execution Sequence**

By default, both rename methods perform local Redis Cluster slot validation before calling the client.

```txt
rename(newKey)
      │
      ▼
validateClusterKeys enabled?
      │
      ├── no ───────────────────────────────┐
      │                                      │
      └── yes                                │
            │                                │
            ▼                                │
 calculateSlot(currentKey)                   │
 calculateSlot(newKey)                       │
            │                                │
            ├── different ──► throw          │
            │                   synchronously│
            │                                │
            └── same                         │
                 │                           │
                 └───────────────────────────┘
                              │
                              ▼
             client.sendCommand(['RENAME', ...])
```

The slot utility applies Redis Cluster slot calculation and hash-tag behavior. The chain uses the result only for local comparison; it does not select a node or route the command. 

---

# **18. Default Same-Slot Validation**

The normalized default is:

```js
validateClusterKeys: true
```

Therefore:

```js
redis
  .chain('source-key')
  .rename('destination-key');
```

can fail locally when the two names hash to different Redis Cluster slots—even when the retained client is a standalone client.

This is intentional executable behavior of the chain, not evidence that the chain detected a cluster topology.

## **18.1 Same-slot hash tags**

Keys containing the same effective Redis Cluster hash tag can pass the local check:

```js
const source = 'profile:{42}:draft';
const destination = 'profile:{42}:active';

await redis
  .chain(source)
  .rename(destination);
```

Both keys are hashed according to the shared `{42}` tag by the imported slot utility. Actual command routing remains the responsibility of the retained client. 

## **18.2 Cross-slot error**

When the calculated slots differ, the chain creates:

```txt
name: KeyMutationChainError
code: CHAIN_CLUSTER_CROSS_SLOT
message: Keys do not hash to the same Redis Cluster slot.
command: RENAME or RENAMENX
key: original chain key
detail:
  expectedSlot
  actualSlot
  otherKey
```

The error is thrown synchronously before `client.sendCommand()` is called.

No Redis operation has occurred at that point.

---

# **19. Disabling Local Rename Validation**

Construct the chain with:

```js
{
  validateClusterKeys: false,
}
```

Example:

```js
const result = await redis
  .chain('source-key', {
    validateClusterKeys: false,
  })
  .rename('destination-key');
```

This disables only the chain’s local precheck.

It does not guarantee that:

* A cluster client will route the command successfully.
* Redis will permit cross-slot rename.
* The client’s command-policy or topology layer will accept it.
* The destination argument can be encoded.
* The source key exists.

Redis itself requires source and destination to belong to the same slot in Cluster mode. ([Redis][7])

---

# **20. Destination-Key Validation Boundary**

The constructor validates the chain’s original key as one of:

```txt
string
Buffer
Uint8Array
ArrayBuffer
```

`rename(newKey)` and `renameNX(newKey)` do not call that constructor key validator for `newKey`.

With local slot validation enabled, `newKey` is passed to the adjacent `calculateSlot()` utility. With validation disabled, it proceeds directly into the command array and is delegated to the client and encoder.

Therefore, successful local rename prevalidation does not prove that:

* `newKey` belongs to the constructor’s four accepted key types.
* The client encoder will accept it.
* Redis will accept it.
* A topology client will route it.

Slot validation and command-argument validation are separate concerns.

---

# **21. Redis Rename Semantics**

## **21.1 `rename(newKey)`**

| Layer                     | Behavior                                                                                     |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['RENAME', chain.key, newKey]` after local slot validation                                  |
| Redis normally replies    | ⚠️ External Redis behavior: `OK` on success; server error when the source key does not exist |
| Chain exposes             | Client result unchanged                                                                      |

Redis `RENAME` overwrites an existing destination. In Cluster mode, both keys must be in the same slot. ([Redis][7])

## **21.2 `renameNX(newKey)`**

| Layer                     | Behavior                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['RENAMENX', chain.key, newKey]` after local slot validation                         |
| Redis normally replies    | ⚠️ External Redis behavior: `1` when renamed; `0` when the destination already exists |
| Chain exposes             | Client result unchanged                                                               |

Redis documents `RENAMENX` as the destination-not-exists variant. ([Redis][8])

The chain does not convert the integer result to Boolean.

---

# **22. A Rename Does Not Retarget the Chain**

A successful rename changes Redis server state, but it does not change:

```js
chain.key
```

Example:

```js
const chain = redis.chain(
  'profile:{42}:draft',
);

await chain.rename(
  'profile:{42}:active',
);

console.log(chain.key);
// 'profile:{42}:draft'
```

A subsequent call:

```js
await chain.get();
```

still sends:

```js
[
  'GET',
  'profile:{42}:draft',
]
```

It does not address the destination key.

> **Operational rule**
>
> After a successful rename, create another chain for the destination key:
>
> ```js
> const activeProfile = redis.chain(
>   'profile:{42}:active',
> );
> ```

The same rule applies to `renameNX()` when Redis reports a successful rename.

---

# **23. Rename and TTL Transfer**

Redis normally transfers the source key’s associated expiration to the destination when a rename succeeds. If an existing destination is overwritten by `RENAME`, the renamed source key’s characteristics replace those of the previous destination. This behavior is owned by Redis, not implemented by the chain. ([Redis][9])

The chain does not:

* Read the source TTL before renaming.
* Reapply a TTL after renaming.
* Update its local TTL builder state.
* Verify that the server transferred the expiration.

---

# **24. `applyTTL()`**

## **24.1 Signature**

```js
applyTTL()
```

`applyTTL()` converts a previously configured fluent TTL mode into a standalone Redis expiration command.

It does not require a pending value.

```js
const chain = redis
  .chain('session:42')
  .ex(60);

await chain.applyTTL();
```

The chain sends:

```js
[
  'EXPIRE',
  'session:42',
  60,
]
```

## **24.2 Mode-to-command mapping**

| Configured builder state | Standalone command                                           |
| ------------------------ | ------------------------------------------------------------ |
| `ex(seconds)`            | `['EXPIRE', key, seconds]`                                   |
| `px(milliseconds)`       | `['PEXPIRE', key, milliseconds]`                             |
| `exAt(timestampSeconds)` | `['EXPIREAT', key, timestampSeconds]`                        |
| `pxAt(timestampMs)`      | `['PEXPIREAT', key, timestampMs]`                            |
| `keepTTL()`              | Rejected locally; no standalone command exists in this chain |

The mapping is literal and contains no condition token.

## **24.3 No configured TTL**

Calling:

```js
redis
  .chain('session:42')
  .applyTTL();
```

throws synchronously:

```txt
code: CHAIN_INVALID_TTL
message: No TTL option is configured.
command: EXPIRE
```

No Redis command is sent.

## **24.4 `KEEPTTL` rejection**

```js
redis
  .chain('session:42')
  .keepTTL()
  .applyTTL();
```

throws synchronously:

```txt
code: CHAIN_INVALID_TTL
message: KEEPTTL cannot be applied as a standalone TTL command.
command: EXPIRE
option: KEEPTTL
```

`KEEPTTL` is a `SET` option in this chain, not a standalone key-lifecycle command.

---

# **25. `applyTTL()` Is Independent of `save()`**

A configured value is ignored by `applyTTL()`.

```js
const chain = redis
  .chain('session:42')
  .text('new-value')
  .ex(60);

await chain.applyTTL();
```

This sends only:

```js
[
  'EXPIRE',
  'session:42',
  60,
]
```

It does not send the pending `SET`.

The command affects the key currently stored in Redis, if one exists. The pending `"new-value"` remains local until `save()` is called.

```js
await chain.save();
```

A later `save()` sends the separately compiled `SET` with `EX 60`.

---

# **26. Standalone Expiration Replies**

| Configured mode | RawNode Redis sends              | Redis normally replies                                                 | Chain exposes           |
| --------------- | -------------------------------- | ---------------------------------------------------------------------- | ----------------------- |
| `EX`            | `EXPIRE key seconds`             | ⚠️ External Redis behavior: `1` when the timeout is set; `0` otherwise | Client result unchanged |
| `PX`            | `PEXPIRE key milliseconds`       | ⚠️ External Redis behavior: `1` when set; `0` otherwise                | Client result unchanged |
| `EXAT`          | `EXPIREAT key unixSeconds`       | ⚠️ External Redis behavior: `1` when set; `0` otherwise                | Client result unchanged |
| `PXAT`          | `PEXPIREAT key unixMilliseconds` | ⚠️ External Redis behavior: `1` when set; `0` otherwise                | Client result unchanged |

Redis controls expiration semantics and the result. ([Redis][9])

With the current parser defaults, those integer replies are ordinarily JavaScript numbers.

## **26.1 No conditional expiration options**

Redis supports optional expiration conditions on relevant server versions, but this chain’s `applyTTL()` emits no:

```txt
NX
XX
GT
LT
```

It always builds only:

```txt
COMMAND key value
```

`NX` or `XX` state configured for a pending `SET` is not added to `applyTTL()`.

## **26.2 Past absolute timestamps**

The TTL builder requires a positive safe integer, but it does not verify that an `EXAT` or `PXAT` timestamp is in the future.

Redis treats an absolute timestamp in the past as immediate deletion behavior. ([Redis][10])

---

# **27. Repeated Lifecycle Calls**

The chain does not mark lifecycle methods as consumed.

```js
const chain = redis
  .chain('session:42')
  .ex(60);

await chain.applyTTL();
await chain.applyTTL();
```

Both calls send an expiration command.

For relative modes, each successful call asks Redis to establish a new relative timeout from that call. For absolute modes, each call submits the same stored timestamp. Those timeout effects are external Redis behavior. ([Redis][9])

Likewise:

```js
await chain.del();
await chain.del();
```

sends `DEL` twice.

There is no local idempotency, deduplication, or one-shot protection.

---

# **28. Result-Shaping Summary**

| Command                              | Chain-level normalization                                   |
| ------------------------------------ | ----------------------------------------------------------- |
| `GET` in raw mode                    | None                                                        |
| `GET` in JSON mode                   | UTF-8 conversion for Buffer/Uint8Array, then `JSON.parse()` |
| `DEL`                                | None                                                        |
| `TTL`                                | None                                                        |
| `PTTL`                               | None                                                        |
| `PERSIST`                            | None                                                        |
| `TOUCH`                              | None                                                        |
| `TYPE`                               | None                                                        |
| `RENAME`                             | None                                                        |
| `RENAMENX`                           | None                                                        |
| `EXPIRE` family through `applyTTL()` | None                                                        |

Under the current standard parser defaults:

| Redis reply category | Typical JavaScript representation               |
| -------------------- | ----------------------------------------------- |
| Bulk string          | `Buffer`                                        |
| Null bulk/null reply | `null`                                          |
| Simple string        | String                                          |
| Integer              | Number, subject to parser integer configuration |

These are properties of the current parser and client integration, not transformations performed by most methods in `KeyMutationChain`. 

---

# **29. Error and Failure Matrix**

| Code / error                        | Trigger                                          | Failure form                                      | Side effects before failure      | Notes                                    |
| ----------------------------------- | ------------------------------------------------ | ------------------------------------------------- | -------------------------------- | ---------------------------------------- |
| `CHAIN_JSON_PARSE_FAILED`           | Successful non-null GET result is not valid JSON | Rejected Promise from async `get()`               | GET already succeeded            | Wraps original parse error as `cause`    |
| `CHAIN_CLUSTER_CROSS_SLOT`          | Rename keys calculate to different slots         | Synchronous throw                                 | No Redis command sent            | `command` becomes `RENAME` or `RENAMENX` |
| Adjacent slot error                 | `calculateSlot()` cannot process a key           | Synchronous throw                                 | No Redis command sent            | May not be a `KeyMutationChainError`     |
| `CHAIN_INVALID_TTL`                 | `applyTTL()` called without TTL state            | Synchronous throw                                 | No Redis command sent            | `command: EXPIRE`                        |
| `CHAIN_INVALID_TTL`                 | `applyTTL()` called with `KEEPTTL`               | Synchronous throw                                 | No Redis command sent            | `option: KEEPTTL`                        |
| `CHAIN_CLIENT_MISSING_SEND_COMMAND` | Execution client lacks `sendCommand()`           | Rejected Promise from the internal async executor | No command submitted             | Applies to immediate command methods     |
| Client encoding/admission error     | Client rejects command before Redis execution    | Promise rejection                                 | Depends on client delivery stage | Passed through unchanged by the chain    |
| Redis server error                  | Redis rejects GET, RENAME, or another command    | Promise rejection                                 | Command reached Redis            | Exact message is external Redis behavior |
| Connection error                    | Transport fails before or during completion      | Promise rejection                                 | Delivery state belongs to client | Chain rethrows original delegated error  |

The internal command executor does not wrap client or Redis errors. It records optional metrics/callback information and rethrows the same error object. 

---

# **30. Source-Valid Examples**

## **30.1 Raw and JSON GET**

Prerequisite: a reachable Redis server at `127.0.0.1:6379`.

```js
import {
  RawNodeRedis,
} from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis client error:', error);
});

await redis.connectAsync();

try {
  const key = 'profile:42';

  await redis
    .chain(key)
    .json({
      active: true,
      role: 'member',
    })
    .save();

  const raw = await redis
    .chain(key)
    .get();

  console.log({
    rawIsBuffer: Buffer.isBuffer(raw),
    raw,
  });

  const parsed = await redis
    .chain(key)
    .asJson()
    .get();

  console.log(parsed);
} finally {
  await redis.close();
}
```

The first read exposes the current client/parser result. The second read locally parses a non-null result as JSON.

---

## **30.2 Inspect and remove expiration**

```js
import {
  RawNodeRedis,
} from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis client error:', error);
});

await redis.connectAsync();

try {
  const chain = redis
    .chain('session:42')
    .text('active')
    .ex(300);

  await chain.save();

  const seconds = await chain.ttl();
  const milliseconds = await chain.pttl();
  const persistResult = await chain.persist();
  const ttlAfterPersist = await chain.ttl();

  console.log({
    seconds,
    milliseconds,
    persistResult,
    ttlAfterPersist,
  });
} finally {
  await redis.close();
}
```

`ttl()` and `pttl()` read server state. `persist()` removes the server-side timeout but leaves the chain’s local `EX 300` state configured.

---

## **30.3 Apply TTL without compiling SET**

```js
import {
  RawNodeRedis,
} from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis client error:', error);
});

await redis.connectAsync();

try {
  const key = 'cache:item:42';

  await redis
    .chain(key)
    .text('ready')
    .save();

  const ttlChain = redis
    .chain(key)
    .px(30_000);

  const result = await ttlChain.applyTTL();

  console.log(result);
} finally {
  await redis.close();
}
```

`applyTTL()` sends:

```js
[
  'PEXPIRE',
  'cache:item:42',
  30_000,
]
```

It does not require or send a pending value.

---

## **30.4 Same-slot rename**

```js
import {
  RawNodeRedis,
} from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis client error:', error);
});

await redis.connectAsync();

try {
  const source = 'profile:{42}:draft';
  const destination = 'profile:{42}:active';

  const sourceChain = redis
    .chain(source)
    .json({
      active: true,
    });

  await sourceChain.save();
  await sourceChain.rename(destination);

  // rename() does not retarget sourceChain.
  const moved = await redis
    .chain(destination)
    .asJson()
    .get();

  console.log(moved);
} finally {
  await redis.close();
}
```

The shared `{42}` hash tag allows the local same-slot precheck to pass. Actual routing and Redis execution remain delegated to the client.

---

## **30.5 Handle conditional rename**

```js
const source = 'cache:{42}:candidate';
const destination = 'cache:{42}:current';

const renamed = await redis
  .chain(source)
  .renameNX(destination);

if (renamed === 1) {
  console.log('Rename completed.');
} else if (renamed === 0) {
  console.log('Destination already exists.');
}
```

The `1` and `0` meanings are external Redis semantics. The chain passes the integer result through rather than converting it to Boolean. ([Redis][8])

---

# **31. Performance Characteristics**

## **31.1 Immediate command allocation**

Each method allocates a small JavaScript command array before delegating to the client.

Examples:

```js
['GET', key]
['DEL', key]
['RENAME', key, newKey]
```

The chain does not encode RESP bytes itself.

## **31.2 JSON parsing**

JSON-mode `get()` performs synchronous work after the asynchronous Redis command completes:

1. Optional UTF-8 conversion.
2. `JSON.parse()`.

Parsing a large JSON string can consume event-loop time. No worker-thread offload exists in this method.

## **31.3 Slot calculation**

Rename prevalidation calculates two slots synchronously. Slot calculation processes the selected key bytes and does not contact Redis.

## **31.4 Command round trips**

Each method normally represents one Redis command:

```txt
get()       one GET
del()       one DEL
ttl()       one TTL
persist()   one PERSIST
rename()    one RENAME after local validation
applyTTL()  one expiration command
```

No batching or pipelining is introduced by this module.

> No benchmark result is established by this module. Measure command latency, JSON parsing cost, slot-calculation cost, allocation rate, and event-loop delay in the deployment environment.

---

# **32. Atomicity and Concurrency**

Each immediate method sends one Redis command. Any atomicity of that command is **⚠️ external Redis behavior**.

The chain does not add:

* A transaction.
* A pipeline.
* A compare-and-set wrapper.
* A retry loop.
* A lock around lifecycle commands.
* Version checking between GET and later mutation.
* Automatic concurrency control.

Important consequences:

* A result from `ttl()` can become stale immediately after it is returned.
* Another client can recreate a key after `del()`.
* Another writer can alter a key between separate `get()` and `persist()` calls.
* `renameNX()` delegates the destination-existence condition to one Redis command.
* Local same-slot validation does not reserve the keys or inspect topology state.

---

# **33. Security and Operational Safety**

## **33.1 JSON data is treated as parseable application input**

`asJson().get()` parses the entire non-null value with `JSON.parse()`.

Malformed or unexpectedly large stored values can cause:

* A parse rejection.
* Synchronous CPU work after the read.
* Allocation proportional to the parsed structure.

The chain does not validate a JSON schema.

## **33.2 Key names remain visible**

Keys are included in:

* Command arrays.
* Slot diagnostics.
* Optional chain callback payloads.
* Errors such as `CHAIN_CLUSTER_CROSS_SLOT`.

The chain does not redact key names.

## **33.3 Rename can overwrite data**

`rename()` delegates Redis’s overwrite behavior for an existing destination. Use `renameNX()` when destination replacement is not intended. ([Redis][7])

## **33.4 Local slot validation is not authorization**

Passing the same-slot check does not prove that:

* The caller has Redis permission.
* The destination is safe to overwrite.
* The key belongs to the expected tenant.
* The command will be accepted by a cluster topology.
* The client is connected to the intended Redis deployment.

## **33.5 Expiration can remove data**

Absolute timestamps in the past can cause Redis to delete the key immediately. The chain validates only that its TTL builder received a positive safe integer; it does not compare absolute timestamps with the current time. ([Redis][10])

---

# **34. Confirmed Limitations**

| Limitation                                                              | Consequence                                                  |
| ----------------------------------------------------------------------- | ------------------------------------------------------------ |
| `get()` supports only raw pass-through or JSON parsing                  | No built-in text, number, date, schema, or custom-codec mode |
| JSON parsing runs on the main thread                                    | Large payloads can consume event-loop time                   |
| Missing key and stored JSON `null` both return `null`                   | The final value alone cannot distinguish them                |
| `json(value)` does not automatically enable read parsing                | Use `asJson()` or a parsing constructor option               |
| `del()` accepts no additional keys                                      | The fluent helper deletes only its associated key            |
| TTL results are not normalized                                          | Callers must interpret Redis sentinel values                 |
| `persist()` does not clear local TTL builder state                      | A later `save()` or `applyTTL()` can reintroduce expiration  |
| Rename validates same-slot placement by default                         | Standalone cross-slot names can be rejected locally          |
| Rename validation does not route the command                            | Routing belongs to the retained client                       |
| `newKey` does not receive constructor key-type validation               | Slot utility and client/encoder validation are separate      |
| `rename()` does not update `chain.key`                                  | Subsequent methods still target the original key             |
| `applyTTL()` ignores pending values and SET conditions                  | It sends only a standalone expiration command                |
| `applyTTL()` supports no `NX`, `XX`, `GT`, or `LT` expiration condition | Those tokens are never emitted                               |
| `KEEPTTL` cannot be applied standalone                                  | `applyTTL()` throws before Redis I/O                         |
| Immediate methods do not reset fluent state                             | Pending SET and operation state remain reusable              |
| Client and Redis failures are not wrapped by the chain                  | The original delegated error is rethrown                     |

---

# **35. Chapter Invariants**

| Invariant                                                                            | Confirmed behavior                                      |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| `get()` always sends `GET` before parsing                                            | Yes                                                     |
| Raw `get()` converts Buffers to strings                                              | No                                                      |
| JSON-mode `get()` decodes Buffer and Uint8Array as UTF-8                             | Yes                                                     |
| JSON-mode `get()` parses a Redis null reply                                          | No                                                      |
| JSON-mode `get()` can return JSON primitives                                         | Yes                                                     |
| Missing key and stored JSON `null` are distinguishable from the returned value alone | No                                                      |
| JSON parse failure occurs before Redis GET                                           | No; GET has already succeeded                           |
| JSON parse failure increments chain command-error metrics                            | No; it records a validation error after command success |
| `delete()` differs from `del()`                                                      | No                                                      |
| `del()` can delete multiple supplied keys                                            | No                                                      |
| `ttl()` returns local builder state                                                  | No                                                      |
| `ttl()` and `pttl()` normalize negative values                                       | No                                                      |
| `persist()` clears local `_ttl` state                                                | No                                                      |
| `touch()` changes the stored value through this module                               | No                                                      |
| `type()` converts the reply into an enum                                             | No                                                      |
| Rename same-slot validation is enabled by default                                    | Yes                                                     |
| Rename same-slot validation proves the client is clustered                           | No                                                      |
| `validateClusterKeys: false` disables server cluster rules                           | No                                                      |
| `renameNx()` aliases `renameNX()`                                                    | Yes                                                     |
| Successful rename mutates `chain.key`                                                | No                                                      |
| `applyTTL()` requires a pending SET value                                            | No                                                      |
| `applyTTL()` uses the configured TTL mode                                            | Yes                                                     |
| `applyTTL()` supports `KEEPTTL`                                                      | No                                                      |
| `applyTTL()` clears TTL state after execution                                        | No                                                      |
| Immediate lifecycle methods clear pending SET state                                  | No                                                      |
| Client and Redis errors pass through unchanged                                       | Yes                                                     |

Reply: “Begin Chapter 8” to continue.

[1]: https://redis.io/docs/latest/commands/get/?utm_source=chatgpt.com "GET | Docs"
[2]: https://redis.io/docs/latest/commands/del/ "DEL | Docs"
[3]: https://redis.io/docs/latest/commands/ttl/?utm_source=chatgpt.com "TTL | Docs"
[4]: https://redis.io/docs/latest/commands/persist/ "PERSIST | Docs"
[5]: https://redis.io/docs/latest/commands/touch/ "TOUCH | Docs"
[6]: https://redis.io/docs/latest/commands/type/ "TYPE | Docs"
[7]: https://redis.io/docs/latest/commands/rename/ "RENAME | Docs"
[8]: https://redis.io/docs/latest/commands/renamenx/ "RENAMENX | Docs"
[9]: https://redis.io/docs/latest/commands/expire/?utm_source=chatgpt.com "EXPIRE | Docs"
[10]: https://redis.io/docs/latest/commands/expireat/ "EXPIREAT | Docs"
