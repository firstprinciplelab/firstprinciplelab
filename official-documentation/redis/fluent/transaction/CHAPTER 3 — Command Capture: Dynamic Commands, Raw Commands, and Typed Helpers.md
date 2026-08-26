# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 3 — Command Capture: Dynamic Commands, Raw Commands, and Typed Helpers**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/utils/encoders.js`, `src/redis/core/encoders.js`
> Source status: Current source verified for this chapter. 

`TransactionChain` provides three command-capture paths:

1. Dynamic methods created by the constructor-returned `Proxy`.
2. Explicit capture through `command()`, `raw()`, and `add()`.
3. Typed convenience helpers for selected Redis commands.

All three paths build the local `pipeline`. They do not send ordinary transaction commands to Redis. Sending begins only when `exec()` orchestrates `MULTI`, the captured commands, and `EXEC`.

---

# **1. Command-Capture Mental Model**

```txt
application call
      │
      ├── tx.zadd(...)             dynamic Proxy API
      ├── tx.command(...)          explicit name + arguments
      ├── tx.raw([...])            explicit command array
      └── tx.set()/hset()/xadd()   typed helper
                    │
                    ▼
        synchronous local validation
                    │
                    ▼
        command-name normalization
                    │
                    ▼
           local pipeline Array
                    │
                    │ no Redis I/O yet
                    ▼
                  exec()
                    │
                    ▼
        delegated client validation,
        encoding, sending, and replies
```

## **1.1 Common capture contract**

| Characteristic                    | Behavior                                                                                  |
| --------------------------------- | ----------------------------------------------------------------------------------------- |
| Timing                            | Synchronous                                                                               |
| Promise returned                  | No                                                                                        |
| Redis command sent                | No                                                                                        |
| Connection required               | No                                                                                        |
| Client validated                  | No                                                                                        |
| Queue destination                 | Publicly visible `pipeline` array                                                         |
| Return value                      | The constructor-returned transaction Proxy                                                |
| Chainable                         | Yes                                                                                       |
| State change                      | None; `building` remains `building`, and `watching` remains `watching`                    |
| Command count                     | One queued array per successful capture call                                              |
| Argument validation               | Limited to command name, command-array shape, helper flattening, state, and command count |
| Redis syntax validation           | ❌ Not implemented at capture time                                                         |
| Redis command metadata validation | ❌ Not implemented by `TransactionChain` at capture time                                   |
| External resource allocation      | None                                                                                      |
| Socket or lease acquisition       | None                                                                                      |

The chain can therefore be built before the client connects. Successful capture proves only that a local command representation was accepted.

---

# **2. Command-Capture API Surface**

| Member                            | Classification      | Purpose                                        | Queued shape                      | Returns           |
| --------------------------------- | ------------------- | ---------------------------------------------- | --------------------------------- | ----------------- |
| Unknown Proxy property            | Dynamic Proxy API   | Capture an arbitrary command name              | `[UPPERCASE_PROPERTY, ...args]`   | Transaction Proxy |
| `command(name, ...args)`          | Public instance API | Capture an explicit command name and arguments | `[NORMALIZED_NAME, ...args]`      | Transaction Proxy |
| `raw(command)`                    | Public instance API | Capture a non-empty command array              | Normalized shallow outer copy     | Transaction Proxy |
| `add(command)`                    | Public instance API | Alias for `raw()`                              | Same as `raw()`                   | Transaction Proxy |
| `set(key, value, ...options)`     | Public instance API | Capture `SET`                                  | `['SET', key, value, ...options]` | Transaction Proxy |
| `get(key)`                        | Public instance API | Capture `GET`                                  | `['GET', key]`                    | Transaction Proxy |
| `del(...keys)`                    | Public instance API | Capture `DEL`                                  | `['DEL', ...keys]`                | Transaction Proxy |
| `hset(key, fieldOrObject, value)` | Public instance API | Capture scalar or flattened `HSET`             | Form-dependent                    | Transaction Proxy |
| `expire(key, seconds)`            | Public instance API | Capture `EXPIRE`                               | `['EXPIRE', key, seconds]`        | Transaction Proxy |
| `incr(key)`                       | Public instance API | Capture `INCR`                                 | `['INCR', key]`                   | Transaction Proxy |
| `incrBy(key, amount)`             | Public instance API | Capture `INCRBY`                               | `['INCRBY', key, amount]`         | Transaction Proxy |
| `xadd(stream, id, data)`          | Public instance API | Capture an `XADD` with flattened fields        | Form-dependent                    | Transaction Proxy |

Every typed helper ultimately calls `command()`. As a result, typed and dynamic commands share the same state checks, command-limit check, queue append, chainable return, and conditional `transaction:queued` event path.

---

# **3. Dynamic Proxy Commands**

## **3.1 Conceptual signature**

```js
tx.<unknownProperty>(...args)
```

When a string property does not exist on the transaction target or its prototype chain, the Proxy creates a function equivalent to:

```js
(...args) => {
  tx.command(propertyName.toUpperCase(), ...args);
  return tx;
}
```

Example:

```js
tx.zadd('scores:{42}', 100, 'member');
```

queues:

```js
['ZADD', 'scores:{42}', 100, 'member']
```

Because `zadd` is not an existing `TransactionChain` member, it becomes a dynamic command builder.

## **3.2 Dynamic command behavior**

| Aspect              | Behavior                                    |
| ------------------- | ------------------------------------------- |
| Command name source | Property name                               |
| Normalization       | Uppercased, then passed through `command()` |
| Arguments           | Retained in the order supplied              |
| Queue count         | Increases by one                            |
| Event               | Uses the `command()` event path             |
| Return              | Transaction Proxy                           |
| Redis validation    | None at capture time                        |
| Client validation   | None at capture time                        |

Dynamic property access is case-sensitive:

```js
tx.set('key', 'value');       // Existing typed `set()` helper
tx.SET('key', 'value');       // Dynamic Proxy command
```

Both queue `SET`, but they reach the queue through different property-resolution paths.

## **3.3 Existing names take precedence**

The Proxy first checks:

```js
prop in target
```

That includes own properties and inherited properties. Existing names therefore do not become dynamic Redis commands.

Examples include:

```txt
command
raw
add
set
get
exec
client
options
pipeline
constructor
toString
```

Use `command()` or `raw()` when a desired command name collides with an existing JavaScript property:

```js
tx.command(commandName, ...args);
tx.raw([commandName, ...args]);
```

## **3.4 Commands containing punctuation**

Bracket notation can represent command names that are not convenient JavaScript identifiers:

```js
tx['CUSTOM.COMMAND']('key:{42}', 'argument');
```

This queues:

```js
['CUSTOM.COMMAND', 'key:{42}', 'argument']
```

The presence of a dynamic method does not prove that Redis, a Redis module, or the delegated client recognizes that command.

## **3.5 Reserved Proxy behavior**

The following accesses do not create dynamic commands:

```js
tx.then;                    // undefined
tx[Symbol.toStringTag];     // 'TransactionChain'
tx[Symbol('unknown')];      // undefined
```

`then` is reserved to prevent thenable assimilation. Unknown symbols are not command builders.

---

# **4. `command(name, ...args)`**

## **4.1 Signature**

```js
command(name, ...args)
```

## **4.2 Parameters**

| Parameter | Accepted locally                                                     | Meaning                                        |
| --------- | -------------------------------------------------------------------- | ---------------------------------------------- |
| `name`    | A `Buffer` or a value convertible to a non-empty command-name string | Redis command name                             |
| `...args` | Any values                                                           | Command arguments retained for later execution |

## **4.3 Capture sequence**

`command()` performs these operations in order:

```txt
1. Assert that the transaction is mutable
2. Check pipeline length against commandLimit
3. Normalize the command name
4. Create a new outer command array
5. Append it to pipeline
6. Invoke the conditional transaction:queued event path
7. Return the transaction Proxy
```

The command-limit check occurs before command-name normalization.

## **4.4 Command-name normalization**

### Non-Buffer names

Non-Buffer values use the equivalent of:

```js
String(name || '').trim().toUpperCase()
```

| Input       | Normalized result           |
| ----------- | --------------------------- |
| `'get'`     | `'GET'`                     |
| `' get '`   | `'GET'`                     |
| `'mSet'`    | `'MSET'`                    |
| `''`        | Throws `TX_INVALID_COMMAND` |
| `'   '`     | Throws `TX_INVALID_COMMAND` |
| `undefined` | Throws `TX_INVALID_COMMAND` |
| `null`      | Throws `TX_INVALID_COMMAND` |
| `false`     | Throws `TX_INVALID_COMMAND` |
| `0`         | Throws `TX_INVALID_COMMAND` |

The empty-name error is:

```txt
Redis command name must not be empty.
```

### Buffer names

A `Buffer` command name is decoded as UTF-8 and uppercased:

```js
tx.command(Buffer.from('get'), 'key');
```

queues:

```js
['GET', 'key']
```

> **Normalization asymmetry**
>
> Buffer command names are not trimmed and are not checked for emptiness by the Buffer branch. For example, a whitespace-only or empty command-name Buffer can enter the local queue. Do not rely on local rejection of malformed Buffer command names.

Only Node.js `Buffer` receives this special decoding. A general `Uint8Array` command name is handled through `String(value)`, not decoded as UTF-8.

## **4.5 Return value**

```js
const returned = tx.command('SET', 'key', 'value');

console.log(returned === tx); // true
```

It does not return a Redis reply or Promise.

## **4.6 Side effects**

A successful call:

* Allocates a new outer command array.
* Appends exactly one item to `pipeline`.
* Retains argument values without deep-copying them.
* May invoke the `transaction:queued` observability path.
* Does not alter transaction state.
* Does not acquire a lease.
* Does not send data to Redis.

---

# **5. `raw(command)`**

## **5.1 Signature**

```js
raw(command)
```

## **5.2 Accepted input**

`command` must be a non-empty JavaScript array:

```js
tx.raw(['SET', 'key', 'value']);
```

These inputs throw synchronously:

```js
tx.raw();
tx.raw(null);
tx.raw([]);
tx.raw('GET key');
```

The exact error is:

```txt
Transaction command must be a non-empty array.
```

with code:

```txt
TX_INVALID_COMMAND
```

## **5.3 Normalization and copy behavior**

`raw()` produces a new outer array:

```js
[
  normalizeCommandName(command[0]),
  ...command.slice(1),
]
```

Example:

```js
const input = ['get', Buffer.from('key')];

tx.raw(input);
```

The queued command is:

```js
['GET', Buffer.from('key')]
```

The original outer array is not stored directly.

```js
const input = ['get', 'key'];

tx.raw(input);
input[0] = 'DEL';

console.log(tx.commands());
// [['GET', 'key']]
```

However, values inside the array are shallowly retained:

```js
const value = Buffer.from('original');
const input = ['SET', 'key', value];

tx.raw(input);

value.fill(0); // Also changes the queued Buffer argument.
```

`raw()` does not deep-copy Buffers, objects, Maps, nested arrays, or other reference values.

## **5.4 Validation order**

`raw()` performs:

```txt
1. Mutable-state check
2. Command-array shape and name normalization
3. Command-limit check
4. Queue append
5. Return Proxy
```

This differs from `command()`, which checks the command limit before command-name normalization.

## **5.5 Observability difference**

`raw()` does **not** call `_emit('transaction:queued', ...)`.

Therefore:

```txt
command()                 conditional transaction:queued event
dynamic Proxy commands    conditional transaction:queued event
typed helpers             conditional transaction:queued event
raw()                     no queued event
add()                     no queued event
direct pipeline mutation  no queued event
```

This is current executable behavior, not an indication that `raw()` failed to queue the command.

---

# **6. `add(command)`**

## **6.1 Signature**

```js
add(command)
```

`add()` is an exact public alias for `raw()`:

```js
add(command) {
  return this.raw(command);
}
```

It therefore has the same:

* Non-empty-array requirement.
* Command-name normalization.
* Outer-array copy.
* Shallow argument ownership.
* Command-limit enforcement.
* State checks.
* Lack of `transaction:queued` emission.
* Proxy return value.

```js
tx.add(['GET', 'account:{42}:status']);
```

is equivalent to:

```js
tx.raw(['GET', 'account:{42}:status']);
```

---

# **7. `command()` Versus `raw()`**

| Behavior                | `command(name, ...args)`    | `raw(command)` / `add(command)` |
| ----------------------- | --------------------------- | ------------------------------- |
| Input form              | Separate name and arguments | One command array               |
| Requires array          | No                          | Yes                             |
| Normalizes command name | Yes                         | Yes                             |
| Creates new outer array | Yes                         | Yes                             |
| Deep-copies values      | No                          | No                              |
| State check             | Before other work           | Before normalization            |
| Command-limit check     | Before name normalization   | After command normalization     |
| Queued event path       | Yes                         | No                              |
| Return                  | Proxy                       | Proxy                           |

Use `command()` when a command name and its arguments are already separate:

```js
tx.command('ZADD', key, score, member);
```

Use `raw()` when the complete command already exists as an array:

```js
tx.raw(['ZADD', key, score, member]);
```

---

# **8. Typed Helper Contract**

The typed helpers are small conveniences over `command()`. They do not implement general Redis command metadata or argument schemas.

| Behavior                      | Typed helpers       |
| ----------------------------- | ------------------- |
| Queue one Redis command       | Yes                 |
| Return Proxy                  | Yes                 |
| Send immediately              | No                  |
| Normalize command name        | Through `command()` |
| Validate key presence         | No                  |
| Validate Redis arity          | No                  |
| Validate number ranges        | No                  |
| Convert numbers               | No                  |
| Serialize JSON                | No                  |
| Parse replies                 | No                  |
| Expand all structured options | No                  |
| Conditional queued event      | Yes                 |

A typed helper may therefore accept a locally representable call that Redis later rejects.

---

# **9. `set(key, value, ...options)`**

## **9.1 Signature**

```js
set(key, value, ...options)
```

## **9.2 Queued shape**

```js
['SET', key, value, ...options]
```

Example:

```js
tx.set('session:{42}', 'active', 'EX', 300, 'NX');
```

queues:

```js
['SET', 'session:{42}', 'active', 'EX', 300, 'NX']
```

## **9.3 The rest parameter is raw Redis syntax**

Despite the parameter name `options`, this method does not interpret an options object.

This call:

```js
tx.set('key', 'value', {
  px: 5_000,
  nx: true,
});
```

queues:

```js
[
  'SET',
  'key',
  'value',
  { px: 5000, nx: true },
]
```

It does **not** expand the object into:

```js
['SET', 'key', 'value', 'PX', 5000, 'NX']
```

Use explicit Redis command tokens:

```js
tx.set('key', 'value', 'PX', 5_000, 'NX');
```

Alternatively, use the general capture API:

```js
tx.raw(['SET', 'key', 'value', 'PX', 5_000, 'NX']);
```

## **9.4 Missing values**

No local key or value validation occurs:

```js
tx.set('key');
```

queues:

```js
['SET', 'key', undefined]
```

With the current `RawNodeRedis` command path, `undefined` is rejected when the command is later encoded. It is not rejected by `TransactionChain.set()` itself.

---

# **10. `get(key)`**

## **10.1 Signature**

```js
get(key)
```

## **10.2 Queued shape**

```js
['GET', key]
```

Example:

```js
tx.get('account:{42}:status');
```

The helper performs no local key-type or key-presence check:

```js
tx.get();
```

queues:

```js
['GET', undefined]
```

The current delegated encoder rejects that undefined argument during execution rather than during capture.

---

# **11. `del(...keys)`**

## **11.1 Signature**

```js
del(...keys)
```

## **11.2 Queued shape**

```js
['DEL', ...keys]
```

Example:

```js
tx.del(
  'cache:{42}:profile',
  'cache:{42}:permissions',
);
```

queues:

```js
[
  'DEL',
  'cache:{42}:profile',
  'cache:{42}:permissions',
]
```

## **11.3 No array flattening**

The rest parameter is not flattened:

```js
tx.del(['key:1', 'key:2']);
```

queues:

```js
['DEL', ['key:1', 'key:2']]
```

It does not queue:

```js
['DEL', 'key:1', 'key:2']
```

Pass keys separately, or spread an existing array:

```js
const keys = ['key:1', 'key:2'];

tx.del(...keys);
```

## **11.4 Empty calls**

```js
tx.del();
```

queues:

```js
['DEL']
```

There is no local arity error. Whether Redis accepts the resulting command is external Redis behavior.

---

# **12. `hset(key, fieldOrObject, value = undefined)`**

## **12.1 Signature**

```js
hset(key, fieldOrObject, value = undefined)
```

`hset()` supports:

1. A scalar field/value call.
2. A `Map`.
3. A flat field/value array.
4. An object whose own enumerable string-keyed properties are flattened.

It does not have a special pair-array format.

## **12.2 Scalar form**

```js
tx.hset('profile:{42}', 'name', 'Ada');
```

queues:

```js
['HSET', 'profile:{42}', 'name', 'Ada']
```

Whenever `value` is not `undefined`, scalar form is used regardless of the `fieldOrObject` type:

```js
tx.hset('profile:{42}', ['field'], 'value');
```

queues the array as the field argument; it does not flatten it.

## **12.3 Object form selection**

Structured flattening is selected only when all these conditions are true:

```txt
value === undefined
fieldOrObject is truthy
typeof fieldOrObject === 'object'
fieldOrObject is not a Buffer
```

The value is then passed to the internal hash flattener.

## **12.4 Plain object and object-like input**

```js
tx.hset('profile:{42}', {
  name: 'Ada',
  role: 'architect',
});
```

queues:

```js
[
  'HSET',
  'profile:{42}',
  'name',
  'Ada',
  'role',
  'architect',
]
```

The implementation uses `Object.entries()`. Therefore:

* Own enumerable string-keyed properties are included.
* Inherited properties are excluded.
* Symbol-keyed properties are excluded.
* Keys produced by `Object.entries()` are strings.
* Property values are retained without deep copying.
* The input object is not mutated.

The implementation does not require a plain object. A custom object, `Date`, `Set`, or other object can reach `Object.entries()`. Objects with no enumerable entries produce no field/value arguments and are still accepted locally.

## **12.5 Map input**

```js
tx.hset(
  'profile:{42}',
  new Map([
    ['name', 'Ada'],
    ['role', 'architect'],
  ]),
);
```

queues:

```js
[
  'HSET',
  'profile:{42}',
  'name',
  'Ada',
  'role',
  'architect',
]
```

Map iteration order is preserved.

## **12.6 Flat-array input**

```js
tx.hset(
  'profile:{42}',
  ['name', 'Ada', 'role', 'architect'],
);
```

queues:

```js
[
  'HSET',
  'profile:{42}',
  'name',
  'Ada',
  'role',
  'architect',
]
```

The array must have an even number of items.

An odd-length array throws synchronously:

```js
tx.hset('profile:{42}', ['name', 'Ada', 'role']);
```

Error:

```txt
HSET flat array must contain an even number of items.
```

Code:

```txt
TX_INVALID_COMMAND
```

The error’s `command` field is:

```txt
HSET
```

## **12.7 Pair arrays are not specially flattened**

Unlike `xadd()`, `hset()` does not interpret nested arrays as `[field, value]` pairs:

```js
tx.hset('profile:{42}', [
  ['name', 'Ada'],
  ['role', 'architect'],
]);
```

The outer array has two items, so it passes the even-length check. The two inner arrays are retained as two command arguments:

```js
[
  'HSET',
  'profile:{42}',
  ['name', 'Ada'],
  ['role', 'architect'],
]
```

Use a flat array or `Map` instead.

## **12.8 Buffer and Uint8Array edge cases**

A `Buffer` is excluded from object-form detection:

```js
tx.hset('profile:{42}', Buffer.from('name'));
```

queues scalar form with an undefined value:

```js
[
  'HSET',
  'profile:{42}',
  Buffer.from('name'),
  undefined,
]
```

A `Uint8Array` with no explicit value reaches structured detection but is rejected by the hash flattener:

```txt
HSET object form expects object, Map, or flat field/value array.
```

with code:

```txt
TX_INVALID_COMMAND
```

Providing a non-undefined scalar value avoids structured flattening:

```js
tx.hset(
  'profile:{42}',
  new Uint8Array([110, 97, 109, 101]),
  'Ada',
);
```

## **12.9 Missing scalar value**

```js
tx.hset('profile:{42}', 'name');
```

queues:

```js
['HSET', 'profile:{42}', 'name', undefined]
```

It does not throw during capture. With current `RawNodeRedis`, encoding later rejects the undefined value.

The hash and stream flattening rules are implemented directly by the target module. 

---

# **13. `expire(key, seconds)`**

## **13.1 Signature**

```js
expire(key, seconds)
```

## **13.2 Queued shape**

```js
['EXPIRE', key, seconds]
```

Example:

```js
tx.expire('session:{42}', 300);
```

`seconds` is retained unchanged. `TransactionChain` does not verify that it is:

* Numeric.
* Finite.
* An integer.
* Positive.
* Within a Redis-supported range.

No unit conversion occurs.

---

# **14. `incr(key)`**

## **14.1 Signature**

```js
incr(key)
```

## **14.2 Queued shape**

```js
['INCR', key]
```

Example:

```js
tx.incr('account:{42}:version');
```

The helper does not inspect the existing Redis value or perform local numeric conversion.

---

# **15. `incrBy(key, amount)`**

## **15.1 Signature**

```js
incrBy(key, amount)
```

## **15.2 Queued shape**

```js
['INCRBY', key, amount]
```

Example:

```js
tx.incrBy('account:{42}:version', 5);
```

`amount` is retained unchanged. The helper does not validate that it is an integer or otherwise valid for Redis.

---

# **16. `xadd(stream, id = '*', data = {})`**

## **16.1 Signature**

```js
xadd(stream, id = '*', data = {})
```

## **16.2 General queued shape**

```js
['XADD', stream, id, ...flattenedFields]
```

Example:

```js
tx.xadd('events:{42}', '*', {
  type: 'created',
  actor: 'system',
});
```

queues:

```js
[
  'XADD',
  'events:{42}',
  '*',
  'type',
  'created',
  'actor',
  'system',
]
```

## **16.3 Object input**

Object fields are flattened with `Object.entries()`:

```js
tx.xadd('events:{42}', '*', {
  type: 'updated',
  field: 'status',
});
```

The same own-enumerable-string-property rules described for `hset()` apply.

## **16.4 Map input**

```js
tx.xadd(
  'events:{42}',
  '*',
  new Map([
    ['type', 'created'],
    ['actor', 'system'],
  ]),
);
```

queues one field and value argument for each Map entry.

## **16.5 Pair-array input**

`xadd()` supports arrays of exact two-item arrays:

```js
tx.xadd('events:{42}', '*', [
  ['type', 'updated'],
  ['field', 'status'],
]);
```

queues:

```js
[
  'XADD',
  'events:{42}',
  '*',
  'type',
  'updated',
  'field',
  'status',
]
```

Pair-array mode is selected when the data array is non-empty and its first item is itself an array.

Every item must then be an array of exactly two elements. Otherwise, `xadd()` throws:

```txt
XADD pair arrays must contain [field, value].
```

with code:

```txt
TX_INVALID_COMMAND
```

## **16.6 Flat-array input**

```js
tx.xadd(
  'events:{42}',
  '*',
  ['type', 'deleted', 'actor', 'system'],
);
```

queues the flat items directly.

An odd-length flat array throws:

```txt
XADD flat array must contain an even number of items.
```

with code:

```txt
TX_INVALID_COMMAND
```

## **16.7 Unsupported data forms**

These data forms are rejected by the local flattener:

```txt
null
string
number
boolean
Buffer
Uint8Array
```

The error is:

```txt
XADD fields must be object, Map, pair array, or flat array.
```

with code:

```txt
TX_INVALID_COMMAND
```

## **16.8 Empty data**

The default `data` value is `{}`. Therefore:

```js
tx.xadd('events:{42}');
```

queues:

```js
['XADD', 'events:{42}', '*']
```

No local error is produced even though no field/value pairs are present.

Whether Redis accepts such a command is external Redis behavior.

## **16.9 No `id`/data overload**

The second positional argument is always interpreted as `id`.

This does not use the object as `data`:

```js
tx.xadd('events:{42}', {
  type: 'created',
});
```

Instead, it queues the object as the ID and uses the default empty data object.

Use an explicit ID:

```js
tx.xadd('events:{42}', '*', {
  type: 'created',
});
```

Passing `undefined` also activates the default parameter:

```js
tx.xadd('events:{42}', undefined, {
  type: 'created',
});
```

## **16.10 No XADD option builder**

The typed helper does not represent command options that precede the stream ID.

Use `command()` or `raw()` for an exact advanced command shape:

```js
tx.raw([
  'XADD',
  'events:{42}',
  'MAXLEN',
  '~',
  1_000,
  '*',
  'type',
  'created',
]);
```

`TransactionChain` does not validate those option tokens.

---

# **17. Local Validation Versus Deferred Client Validation**

Capture-time acceptance is intentionally narrower than execution-time acceptance.

```txt
TransactionChain capture
        │
        ├─ state checks
        ├─ command count
        ├─ name/array shape
        └─ HSET/XADD flattening
                  │
                  ▼
             later exec()
                  │
                  ▼
         delegated sendCommand()
                  │
                  ├─ client command policy
                  ├─ argument encoding
                  └─ Redis server
```

The current `RawNodeRedis.sendCommand()` applies its command-policy check and encodes each command after capture. 

## **17.1 Current RawNodeRedis boundary**

| Locally captured value             | Current delegated behavior during execution                 |
| ---------------------------------- | ----------------------------------------------------------- |
| `undefined` argument               | Encoder rejects it by default                               |
| `Buffer` argument                  | Preserved as binary command data                            |
| `Uint8Array` argument              | Encoded from its byte view                                  |
| String                             | UTF-8 encoded                                               |
| Finite number                      | Converted to its decimal string form                        |
| Boolean                            | Encoded as `true` or `false`                                |
| `null`                             | Encoded as `null` under the current defaults                |
| General object or array            | String-coerced under the current non-strict encoder default |
| Command denied by client policy    | Rejected before Redis admission                             |
| Encodable but invalid Redis syntax | Redis controls the resulting error                          |

The canonical encoder defaults to `allowUndefined: false` and `strictTypes: false`.  

Consequently, calls such as these can enter the local queue but fail later:

```js
tx.set('key');
tx.get();
tx.hset('hash', 'field');
tx.command('CUSTOM', 'arg', undefined);
```

With the current RawNodeRedis path, an encoder failure is first represented as a client-side `REDIS_COMMAND_ENCODE_FAILED` rejection. The transaction execution path then handles that rejection according to its own execution-error behavior.

A custom client supplied to `TransactionChain` may apply different policy or encoding rules.

---

# **18. Command-Limit Enforcement**

`commandLimit` is a count of queued command arrays, not arguments or bytes.

With the default limit:

```txt
maximum successfully captured commands: 100,000
next capture attempt: rejected
```

A single `HSET` containing many fields still counts as one command.

## **18.1 Exact check**

The common check is:

```js
this.pipeline.length >= this.options.commandLimit
```

The call that would exceed the limit throws:

```txt
Transaction command limit exceeded (<limit>).
```

with code:

```txt
TX_INVALID_COMMAND
```

## **18.2 Limit path by capture method**

| Capture path             | Limit enforced? | Event emitted on rejection? |
| ------------------------ | --------------: | --------------------------: |
| Dynamic Proxy command    |             Yes |                          No |
| `command()`              |             Yes |                          No |
| `raw()`                  |             Yes |                          No |
| `add()`                  |             Yes |                          No |
| Typed helpers            |             Yes |                          No |
| Direct `pipeline.push()` |              No |                          No |

Directly mutating `pipeline` bypasses:

* Command-limit enforcement.
* Mutable-state checks.
* Command-name normalization.
* Raw-array validation.
* Helper flattening.
* `transaction:queued` events.

Treat direct `pipeline` mutation as a visible but unsafe escape hatch rather than the normal capture API.

## **18.3 Error-ordering details**

| Method path         | Checks or preprocessing before the limit                        |
| ------------------- | --------------------------------------------------------------- |
| `command()`         | Mutable-state check                                             |
| Dynamic Proxy       | Same as `command()`                                             |
| Most typed helpers  | Same as `command()`                                             |
| `raw()` / `add()`   | Mutable state, array validation, and command-name normalization |
| Structured `hset()` | Hash flattening occurs before `command()` is entered            |
| `xadd()`            | Stream-field flattening occurs before `command()` is entered    |

Therefore, malformed structured `hset()` or `xadd()` input can throw its form-specific `TX_INVALID_COMMAND` error even when the transaction would otherwise fail a later state or command-limit check.

---

# **19. Mutation-State Guards**

The ordinary capture APIs call the internal mutable-state assertion.

## **19.1 Allowed states**

| State       | Capture allowed? |
| ----------- | ---------------: |
| `building`  |              Yes |
| `watching`  |              Yes |
| `executing` |               No |
| `executed`  |               No |
| `discarded` |               No |
| `failed`    |               No |

Capturing a command while `watching` leaves the state as `watching`.

## **19.2 Capture-time state errors**

| Code                   | Message                                                           | Trigger               | Transaction ID attached? |
| ---------------------- | ----------------------------------------------------------------- | --------------------- | -----------------------: |
| `TX_ALREADY_EXECUTED`  | `Transaction has already been executed. Use clone() or reset().`  | `_executed === true`  |                      Yes |
| `TX_ALREADY_DISCARDED` | `Transaction has already been discarded. Use clone() or reset().` | `_discarded === true` |                      Yes |
| `TX_INVALID_STATE`     | `Cannot mutate a transaction while it is executing.`              | State is `executing`  |                      Yes |
| `TX_INVALID_STATE`     | `Cannot mutate a failed transaction. Use reset() or clone().`     | State is `failed`     |                      Yes |

All are synchronous throws because command-capture methods do not return Promises.

## **19.3 No client requirement during capture**

`_assertClient()` is not called by the capture APIs.

This succeeds locally:

```js
const tx = new TransactionChain(null);

tx.set('key', 'value');
```

Execution cannot succeed without a compatible client, but capture itself does not require one.

---

# **20. Capture-Time `TX_INVALID_COMMAND` Errors**

| Trigger                                     | Exact message                                                      | `command` field      | Transaction ID         |
| ------------------------------------------- | ------------------------------------------------------------------ | -------------------- | ---------------------- |
| Empty non-Buffer command name               | `Redis command name must not be empty.`                            | `undefined`          | `undefined`            |
| `raw()` receives a non-array or empty array | `Transaction command must be a non-empty array.`                   | `undefined`          | `undefined`            |
| Queue reaches `commandLimit`                | `Transaction command limit exceeded (<limit>).`                    | Derived command name | Current transaction ID |
| Odd HSET flat array                         | `HSET flat array must contain an even number of items.`            | `HSET`               | `undefined`            |
| Unsupported HSET object form                | `HSET object form expects object, Map, or flat field/value array.` | `HSET`               | `undefined`            |
| Invalid XADD pair item                      | `XADD pair arrays must contain [field, value].`                    | `XADD`               | `undefined`            |
| Odd XADD flat array                         | `XADD flat array must contain an even number of items.`            | `XADD`               | `undefined`            |
| Unsupported XADD data form                  | `XADD fields must be object, Map, pair array, or flat array.`      | `XADD`               | `undefined`            |

The difference in `transactionId` comes from error construction:

* State and limit errors use the chain’s `_error()` helper.
* Name, array-shape, and flattening errors are constructed directly by module-level helpers.

No `cause` is attached to these locally created capture errors.

User-defined conversion behavior can also throw native errors. For example, an object whose `toString()` implementation throws is not guaranteed to be wrapped in `TransactionChainError`.

---

# **21. Capture Observability**

`command()` invokes:

```txt
transaction:queued
```

after successfully appending the command.

Because dynamic commands and typed helpers call `command()`, they use the same event path.

## **21.1 Payload**

The effective payload contains:

```js
{
  id,
  transactionId,
  commandCount,
  watchedKeysCount,
  keySlots,
}
```

The event does not include:

* The command name.
* Command arguments.
* Command values.
* A copy of the pipeline.

`keySlots` is calculated through the chain’s safe slot-inspection path. If slot calculation fails, that field becomes an empty array rather than causing capture to fail.

## **21.2 Event activation**

The event path is skipped unless at least one of these transaction options is active:

```txt
observable
observer
events
```

`raw()` and `add()` do not invoke this event path even when observability is enabled.

Observer, client-listener, and dispatcher failures are isolated by `_emit()` and do not reverse a successful queue append.

---

# **22. Argument Ownership and Mutation**

The transaction queue stores argument references rather than immutable serialized bytes.

| Capture path           | Outer array                  | Nested/reference values           |
| ---------------------- | ---------------------------- | --------------------------------- |
| `command()`            | Newly created                | Shared                            |
| Dynamic Proxy          | Newly created by `command()` | Shared                            |
| Simple typed helper    | Newly created by `command()` | Shared                            |
| `raw()` / `add()`      | Newly created shallow copy   | Shared                            |
| `hset()` object or Map | New flattened argument list  | Field and value references shared |
| `hset()` flat array    | Shallow array copy           | Nested/reference values shared    |
| `xadd()` object or Map | New flattened argument list  | Field and value references shared |
| `xadd()` pair array    | New flattened argument list  | Pair members shared               |
| `xadd()` flat array    | Shallow array copy           | Nested/reference values shared    |

Example:

```js
const payload = Buffer.from('ready');

tx.set('status:{42}', payload);

payload.write('stale');
```

The queued command refers to the same Buffer. Unless the value is copied by application code, execution observes its later contents.

General objects passed as unflattened arguments are also retained until the delegated encoder processes them during execution.

---

# **23. Ordering and Concurrency**

Capture operations append synchronously with `Array.prototype.push()`.

```js
tx
  .set('a:{42}', '1')
  .incr('b:{42}')
  .get('a:{42}');
```

produces this local order:

```txt
1. SET
2. INCR
3. GET
```

There is no internal command reordering.

When multiple asynchronous application flows share one transaction, the final order is the order in which their capture calls actually execute:

```js
await Promise.all([
  taskA(tx),
  taskB(tx),
]);
```

`TransactionChain` does not serialize application tasks or assign command ownership to them. Sharing one mutable builder across competing asynchronous flows can therefore make command order depend on scheduling.

Once `exec()` has synchronously moved the chain into `executing`, later ordinary mutation attempts receive `TX_INVALID_STATE`.

---

# **24. Redis Request/Reply Separation During Capture**

| Layer                      | Behavior                                                                      |
| -------------------------- | ----------------------------------------------------------------------------- |
| RawNode Redis sends        | Nothing for dynamic commands, `command()`, `raw()`, `add()`, or typed helpers |
| Redis normally replies     | No reply exists because no command has been sent                              |
| `TransactionChain` exposes | The same transaction Proxy and the updated local queue                        |

A captured command becomes part of the later transaction sequence only when `exec()` runs.

> **Control-command warning**
>
> `raw(['WATCH', key])` or `command('WATCH', key)` captures `WATCH` as an ordinary deferred transaction command. It does not perform the immediate control behavior of `watch()`. The same lack of special treatment applies to manually captured `MULTI`, `EXEC`, `DISCARD`, and `UNWATCH` command names.

---

# **25. Example: Dynamic, Explicit, and Raw Capture**

This example uses a minimal compatible client to prove that capture itself performs no Redis I/O.

```js
import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

const sends = [];

const client = {
  sendCommand(args) {
    sends.push(args);
    return Promise.resolve('OK');
  },
};

const tx = new TransactionChain(client, {
  commandLimit: 20,
});

try {
  tx
    .set('account:{42}:status', 'ready', 'EX', 300)
    .zadd('scores:{42}', 100, 'member')
    .command('ZREM', 'scores:{42}', 'old-member')
    .raw(['GET', 'account:{42}:status']);

  console.log(sends.length);
  // 0 — capture sent nothing.

  console.log(tx.commands());
  // [
  //   ['SET', 'account:{42}:status', 'ready', 'EX', 300],
  //   ['ZADD', 'scores:{42}', 100, 'member'],
  //   ['ZREM', 'scores:{42}', 'old-member'],
  //   ['GET', 'account:{42}:status']
  // ]
} finally {
  // No WATCH or lease was acquired, so this performs no client command.
  await tx.dispose();
}
```

## **25.1 Behavior**

* `set()` uses the typed helper.
* `zadd()` is created dynamically.
* `command()` captures an explicit name.
* `raw()` captures an explicit array.
* Each call returns the same Proxy.
* No `sendCommand()` call occurs.
* Four command arrays are retained locally.

---

# **26. Example: HSET Input Forms**

```js
import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

const tx = new TransactionChain({
  sendCommand() {
    return Promise.resolve('OK');
  },
});

try {
  tx
    .hset('profile:{42}', 'name', 'Ada')
    .hset('profile:{42}', {
      role: 'architect',
      active: 'yes',
    })
    .hset(
      'profile:{42}',
      new Map([
        ['region', 'us-east'],
        ['tier', 'primary'],
      ]),
    )
    .hset(
      'profile:{42}',
      ['language', 'JavaScript', 'runtime', 'Node.js'],
    );

  console.log(tx.commands());
  // [
  //   ['HSET', 'profile:{42}', 'name', 'Ada'],
  //   ['HSET', 'profile:{42}', 'role', 'architect', 'active', 'yes'],
  //   ['HSET', 'profile:{42}', 'region', 'us-east', 'tier', 'primary'],
  //   ['HSET', 'profile:{42}', 'language', 'JavaScript', 'runtime', 'Node.js']
  // ]
} finally {
  await tx.dispose();
}
```

Each `hset()` call adds one command, regardless of the number of flattened fields.

---

# **27. Example: XADD Input Forms**

```js
import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

const tx = new TransactionChain({
  sendCommand() {
    return Promise.resolve('OK');
  },
});

try {
  tx
    .xadd('events:{42}', '*', {
      type: 'created',
      actor: 'system',
    })
    .xadd(
      'events:{42}',
      '*',
      new Map([
        ['type', 'updated'],
        ['field', 'status'],
      ]),
    )
    .xadd('events:{42}', '*', [
      ['type', 'audited'],
      ['result', 'accepted'],
    ])
    .xadd(
      'events:{42}',
      '*',
      ['type', 'deleted', 'actor', 'system'],
    );

  console.log(tx.commands());
} finally {
  await tx.dispose();
}
```

All four calls remain local until execution.

Limitations:

* No stream ID or field validation occurs.
* Empty data is accepted locally.
* XADD trimming or retention options require `command()` or `raw()`.
* The helper does not treat the second argument as data.

---

# **28. Example: Capture and Execute Through `RawNodeRedis`**

This example requires a reachable Redis server.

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

const tx = redis.multi();

try {
  tx
    .set('account:{42}:status', 'ready')
    .incr('account:{42}:version')
    .expire('account:{42}:status', 300);

  console.log(tx.length);
  // 3

  const results = await tx.exec();

  // `results` is the final Redis EXEC reply.
  // Its element values and parser types are controlled by Redis
  // and the delegated RawNode Redis command path.
  console.log(results);
} finally {
  await tx.dispose();
  await redis.close({ drain: true });
}
```

RawNode Redis later sends the captured commands in this transaction sequence:

```txt
MULTI
SET account:{42}:status ready
INCR account:{42}:version
EXPIRE account:{42}:status 300
EXEC
```

---

# **29. Command-Capture Invariants**

| Invariant                                            | Current behavior                                              |
| ---------------------------------------------------- | ------------------------------------------------------------- |
| Ordinary capture is local                            | No ordinary command is sent before `exec()`                   |
| Every successful capture adds one queue item         | Helper field expansion does not add extra commands            |
| Command names become strings                         | Typed/dynamic names are strings; raw Buffer names are decoded |
| Arguments are not deeply copied                      | Mutable values can change before execution                    |
| Dynamic names are unrestricted locally               | Existence and validity are not proven by capture              |
| Typed helpers are thin                               | Only `hset()` and `xadd()` provide structured flattening      |
| SET options are positional                           | No structured SET options object is expanded                  |
| DEL does not flatten an array argument               | Spread the key array explicitly                               |
| HSET supports flat arrays, not pair arrays           | Nested pair arrays remain nested arguments                    |
| XADD supports pair arrays and flat arrays            | Pair mode requires every item to contain exactly two elements |
| Undefined values can enter the queue                 | Current RawNodeRedis encoding rejects them later              |
| Command limit counts commands, not bytes             | One large command still counts as one                         |
| Queue order is invocation order                      | No internal reordering occurs                                 |
| `raw()` and `add()` do not emit `transaction:queued` | Dynamic, explicit `command()`, and typed helpers do           |
| Capture does not validate the client                 | Client capability is deferred until execution                 |
| Capture allocates no external resource               | No socket or lease is acquired                                |

Reply: “Begin Chapter 4” to continue.
