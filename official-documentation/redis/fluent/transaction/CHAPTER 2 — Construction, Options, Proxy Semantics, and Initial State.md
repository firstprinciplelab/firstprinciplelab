# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 2 — Construction, Options, Proxy Semantics, and Initial State**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/config/options.js`
> Source status: Current source verified for this chapter. 

`TransactionChain` construction is entirely local. The constructor stores the supplied client reference, creates a normalized transaction-options object, assigns a module-scoped transaction ID, initializes the command and lifecycle state, and returns a `Proxy` around the newly created instance.

Construction does **not** send `WATCH`, `MULTI`, `EXEC`, or any other Redis command. It does not validate the client, open a connection, acquire a transaction-role lease, calculate key slots, start a timeout, or emit a transaction event.

---

# **1. Constructor Contract**

## **1.1 Signature**

```js
new TransactionChain(client, options = {})
```

## **1.2 Return value**

The constructor explicitly returns a JavaScript `Proxy` whose target is the newly initialized `TransactionChain` instance.

```txt
new TransactionChain(...)
          │
          ▼
raw TransactionChain target
          │
          ├── initialize fields
          ├── create Proxy
          ├── store Proxy in _proxy
          └── return Proxy
```

The object received by application code is therefore the Proxy, not the unwrapped constructor target.

| Aspect                | Behavior                                    |
| --------------------- | ------------------------------------------- |
| API classification    | `TransactionChain` is a module export       |
| Constructor result    | Public-by-return Proxy                      |
| Proxy target          | The initialized `TransactionChain` instance |
| Promise behavior      | The Proxy is deliberately non-thenable      |
| Initial Redis I/O     | None                                        |
| Initial state         | `'building'`                                |
| Initial command count | `0`                                         |
| Initial lease         | None                                        |
| Initial route key     | `undefined`                                 |

No current package entrypoint is part of this documentation baseline, so direct package-public reachability is not established here.

---

# **2. Constructor Parameters**

| Parameter | Accepted at construction                  | Stored behavior                   | Validation timing                                       |
| --------- | ----------------------------------------- | --------------------------------- | ------------------------------------------------------- |
| `client`  | Any value                                 | Stored unchanged as `this.client` | Required command capabilities are checked or used later |
| `options` | Any value; an object is the intended form | Normalized into a new object      | During synchronous construction                         |

## **2.1 `client`**

The constructor stores the exact reference supplied through `client`:

```js
this.client = client;
```

It does not clone, wrap, connect, or validate that value.

A fully usable execution client must eventually provide:

```js
client.sendCommand(args, options?)
```

These capabilities are optional and used only when available:

```js
client.sendCommandToKey(routeKey, args, options?)
client.acquireRole(role, options?)
```

The absence of `sendCommand()` does not cause constructor failure. It is detected later by operations such as `exec()` and `discard()`, or may surface through an immediate control command such as `watch()`.

> **Deferred validation**
>
> Successful construction proves only that local builder state was created. It does not prove that the supplied client can execute the transaction.

## **2.2 `options`**

The constructor calls the internal option normalizer and stores its returned object:

```js
this.options = normalizeOptions(options);
```

If `options` is falsy or is not an object, it is treated as an empty option object.

```js
const opts = options && typeof options === 'object'
  ? options
  : {};
```

Consequences include:

* `undefined`, `null`, `false`, numbers, strings, and functions normally use transaction defaults.
* Arrays satisfy `typeof value === 'object'`; named properties can technically be read from them, although an ordinary configuration object is the intended form.
* Unknown option names are omitted from `this.options`.
* The original options object is not retained as `this.options`.
* Referenced objects such as `events` and `observer` are not deep-cloned.
* `keys` receives special shallow-copy handling.

---

# **3. Construction Sequence**

The exact high-level sequence is:

```txt
client + options
      │
      ▼
store client reference
      │
      ▼
normalize recognized options
      │
      ▼
increment module-scoped transaction ID
      │
      ▼
initialize pipeline, state flags, key hints,
control promises, result state, and lease state
      │
      ▼
create Proxy with get trap
      │
      ▼
store Proxy as _proxy
      │
      ▼
return Proxy
```

## **3.1 Construction-time side effects**

| Side effect                       | Occurs during construction? | Notes                                                            |
| --------------------------------- | --------------------------: | ---------------------------------------------------------------- |
| Send a Redis command              |                          No | No command path is invoked                                       |
| Send `MULTI`                      |                          No | `MULTI` is deferred until `exec()`                               |
| Send `WATCH`                      |                          No | Only an explicit `watch()` or `watchNow()` initiates it          |
| Validate client capabilities      |                          No | Deferred                                                         |
| Open a socket                     |                          No | Socket ownership belongs to the client or its supporting modules |
| Acquire a transaction lease       |                          No | Lease acquisition is lazy                                        |
| Calculate Redis Cluster slots     |                          No | Key hints are copied but not validated                           |
| Start `timeoutMs` timer           |                          No | The timer is created only by execution                           |
| Attach an `AbortSignal` listener  |                          No | Execution-time behavior only                                     |
| Emit a transaction event          |                          No | There is no constructor event                                    |
| Allocate local arrays and options |                         Yes | Builder and lifecycle state are allocated                        |
| Allocate a Proxy                  |                         Yes | The Proxy is the constructor result                              |

---

# **4. Exact Option Normalization**

The target defines these internal defaults:

```js
{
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
}
```

`keys` is not present in that internal default object, but `normalizeOptions()` always adds it to the normalized result.

## **4.1 Complete options table**

| Option                | Accepted input           | Normalized default | Exact normalization                               | Meaning                                                               |
| --------------------- | ------------------------ | -----------------: | ------------------------------------------------- | --------------------------------------------------------------------- |
| `validateClusterKeys` | Any                      |             `true` | Enabled unless the value is exactly `false`       | Enables local same-slot validation before ordinary `exec()`           |
| `observable`          | Any                      |            `false` | Enabled only when the value is exactly `true`     | Enables the transaction event-delivery path                           |
| `redact`              | Any                      |             `true` | Enabled unless the value is exactly `false`       | Default redaction choice used by `preview()`                          |
| `detailed`            | Any                      |            `false` | Enabled only when the value is exactly `true`     | Default detailed-result mode for `exec()`                             |
| `commandLimit`        | Number-convertible value |          `100_000` | Must convert to a positive safe integer           | Maximum number of locally queued commands                             |
| `timeoutMs`           | Number-convertible value |                `0` | Must convert to a finite number greater than zero | Default local execution timeout                                       |
| `isolate`             | Any                      |             `true` | Enabled unless the value is exactly `false`       | Requests a transaction-role lease when supported                      |
| `acquireTimeoutMs`    | Number-convertible value |            `5_000` | Must convert to a finite number greater than zero | Timeout passed to transaction-role acquisition                        |
| `destroyLeaseOnError` | Any                      |             `true` | Enabled unless the value is exactly `false`       | Requests destructive release of a dirty lease on relevant error paths |
| `events`              | Any                      |             `null` | Truthy value retained; falsy value becomes `null` | Optional application event dispatcher                                 |
| `observer`            | Any                      |             `null` | Truthy value retained; falsy value becomes `null` | Optional function or observer object                                  |
| `keys`                | Array                    |               `[]` | Array is shallow-copied; non-array becomes `[]`   | Initial explicit key hints                                            |

---

# **5. Boolean Option Semantics**

The options do not all use ordinary truthiness.

## **5.1 Enabled unless exactly `false`**

These options remain enabled for values such as `undefined`, `null`, `0`, `''`, or `'false'`:

```txt
validateClusterKeys
redact
isolate
destroyLeaseOnError
```

Only the primitive boolean `false` disables them.

```js
const tx = new TransactionChain(redis, {
  validateClusterKeys: false,
  redact: false,
  isolate: false,
  destroyLeaseOnError: false,
});
```

## **5.2 Enabled only by exactly `true`**

These options ignore truthy non-boolean values:

```txt
observable
detailed
```

For example:

```js
const tx = new TransactionChain(redis, {
  observable: 1,
  detailed: 'true',
});

console.log(tx.options.observable); // false
console.log(tx.options.detailed);   // false
```

Use literal booleans for deterministic configuration.

---

# **6. Numeric Option Coercion**

`commandLimit`, `timeoutMs`, and `acquireTimeoutMs` are converted with `Number(...)`.

## **6.1 `commandLimit`**

A value is retained only when its numeric conversion is:

* A safe integer.
* Greater than zero.

```js
const tx = new TransactionChain(redis, {
  commandLimit: '250',
});

console.log(tx.options.commandLimit); // 250
```

| Input      | Normalized result |
| ---------- | ----------------: |
| `250`      |             `250` |
| `'250'`    |             `250` |
| `1.5`      |         `100_000` |
| `0`        |         `100_000` |
| `-1`       |         `100_000` |
| `NaN`      |         `100_000` |
| `Infinity` |         `100_000` |
| `true`     |               `1` |

The limit constrains the number of command arrays in the local queue. It does not establish a byte-size limit for the transaction.

## **6.2 `timeoutMs`**

A value is retained when its numeric conversion is finite and greater than zero.

Unlike `commandLimit`, it does not have to be an integer.

| Input      | Normalized result |
| ---------- | ----------------: |
| `2_000`    |           `2_000` |
| `'250.5'`  |           `250.5` |
| `0`        |               `0` |
| `-10`      |               `0` |
| `NaN`      |               `0` |
| `Infinity` |               `0` |

A normalized value of `0` means that `TransactionChain` does not create its local execution-time timeout Promise by default.

## **6.3 `acquireTimeoutMs`**

The same positive-finite-number rule is used, with a fallback of `5_000`.

```js
const tx = new TransactionChain(redis, {
  acquireTimeoutMs: '7500',
});

console.log(tx.options.acquireTimeoutMs); // 7500
```

> **Numeric-conversion errors**
>
> The constructor does not wrap failures thrown by `Number(...)`. A value such as a `Symbol`, or an object whose numeric conversion throws, can cause a native synchronous construction error rather than a `TransactionChainError`.

---

# **7. `keys` Option and Initial Key Hints**

The `keys` option is normalized separately:

```js
keys: Array.isArray(opts.keys)
  ? opts.keys.slice()
  : []
```

The constructor then creates a second shallow copy for active key hints:

```js
this._keyHints = this.options.keys.slice();
```

The resulting ownership model is:

```txt
caller keys array
      │ shallow copy
      ▼
tx.options.keys
      │ shallow copy
      ▼
internal active key hints
```

## **7.1 Consequences**

* Mutating the original input array after construction does not immediately change the transaction’s active hints.
* Mutating `tx.options.keys` after construction does not immediately change the active `_keyHints` array.
* Objects or Buffers inside the array are not deep-cloned.
* Elements are not validated or filtered during construction.
* Hints do not send `WATCH`.
* Hints do not immediately select `_routeKey`.
* Hints do not immediately calculate or validate Redis Cluster slots.
* Hints do not add commands to `pipeline`.

```js
const configuredKeys = ['account:{42}:status'];

const tx = new TransactionChain(redis, {
  keys: configuredKeys,
});

configuredKeys.push('account:{42}:version');

console.log(tx.options.keys);
// ['account:{42}:status']
```

Key normalization, deduplication, slot calculation, and routing behavior are separate from constructor normalization.

---

# **8. Options Are Normalized but Not Frozen**

`DEFAULT_OPTIONS` is internally frozen, but the normalized object stored on the transaction is not.

```js
tx.options.timeoutMs = 1_000;
```

Such a mutation is technically visible to later methods that read `this.options`. It is not necessary for normal use and should not be treated as a substitute for construction options or method-specific overrides.

Important exceptions and risks include:

* Active key hints are stored separately from `options.keys`.
* Replacing or deleting expected option fields can produce behavior not represented by the documented normalization contract.
* Direct mutation bypasses construction-time validation.
* `events` and `observer` retain the supplied references.

For predictable behavior, configure the chain during construction and use documented method options where provided.

---

# **9. When Each Option Takes Effect**

Most options do not cause work during construction.

| Option                | First relevant use                                          |
| --------------------- | ----------------------------------------------------------- |
| `validateClusterKeys` | Slot validation during `exec()` or explicit slot inspection |
| `observable`          | When `_emit()` is reached by a later transaction operation  |
| `redact`              | `preview()` when no per-call redaction choice is supplied   |
| `detailed`            | `exec()` when no per-call detailed choice is supplied       |
| `commandLimit`        | Every command-queueing operation                            |
| `timeoutMs`           | `exec()`                                                    |
| `isolate`             | When the first command needs an execution client            |
| `acquireTimeoutMs`    | Transaction-role lease acquisition                          |
| `destroyLeaseOnError` | Dirty-lease release after relevant failures                 |
| `events`              | Later transaction event delivery                            |
| `observer`            | Later transaction event delivery                            |
| `keys`                | Initial local key-hint state                                |

> **No eager isolation**
>
> `isolate: true` does not acquire a lease during construction. It records the request for later use.

---

# **10. Role-Profile Integration**

`TransactionChain` does not select a RawNode Redis profile. It only inspects the supplied client when an execution client is eventually needed.

The current client configuration defines:

| RawNode Redis profile | Role configuration                                           |
| --------------------- | ------------------------------------------------------------ |
| `compat`              | `roles.enabled: false`                                       |
| `enterprise`          | `roles.enabled: true` and a configured transaction-role pool |

The enterprise transaction-role defaults are:

```js
{
  min: 0,
  max: 8,
  acquireTimeoutMs: 5_000,
  idleTimeoutMs: 30_000,
  maxWaiters: 2_048,
}
```



These profile settings belong to client configuration, not to `TransactionChain` itself.

A chain whose normalized option is `isolate: true` still falls back to the supplied client when:

* `client.acquireRole` is not a function, or
* `client.options.roles.enabled` is exactly `false`.

No pool or connection is created merely by constructing the chain.

---

# **11. Transaction ID Assignment**

Transaction identifiers come from a module-scoped numeric counter:

```js
let TX_ID = 0;
```

Each construction calls the equivalent of:

```js
TX_ID++;

if (TX_ID > Number.MAX_SAFE_INTEGER) {
  TX_ID = 1;
}
```

## **11.1 ID characteristics**

| Characteristic               | Behavior                  |
| ---------------------------- | ------------------------- |
| First ordinary ID            | `1`                       |
| Increment                    | One per constructed chain |
| Maximum before wrap          | `Number.MAX_SAFE_INTEGER` |
| Value after wrap             | `1`                       |
| Random                       | No                        |
| Cryptographically unique     | No                        |
| Persisted                    | No                        |
| Distributed across processes | No                        |
| Guaranteed never to repeat   | No                        |

The identifier is suitable for local correlation in events, previews, detailed results, and transaction-created errors. It is not a distributed transaction identifier.

Constructing a clone also constructs a new chain and therefore consumes a new ID.

---

# **12. Exact Initial State**

Immediately before the Proxy is returned, the target has the following state.

## **12.1 Public and runtime-visible fields**

| Field      | Initial value                | Meaning                         |
| ---------- | ---------------------------- | ------------------------------- |
| `client`   | Supplied reference           | Delegated execution client      |
| `options`  | New normalized object        | Transaction configuration       |
| `id`       | Next positive transaction ID | Local correlation identifier    |
| `pipeline` | `[]`                         | Local transaction-command queue |
| `length`   | `0`                          | Getter over `pipeline.length`   |

## **12.2 Internal state**

| Internal field     | Initial value           | Purpose                                       |
| ------------------ | ----------------------- | --------------------------------------------- |
| `_watchedKeys`     | `[]`                    | Locally recorded watched keys                 |
| `_keyHints`        | Copy of `options.keys`  | Explicit routing and slot hints               |
| `_controlPromises` | `[]`                    | Immediate `WATCH`/`UNWATCH` Promises          |
| `_state`           | `'building'`            | Current local lifecycle state                 |
| `_executed`        | `false`                 | Whether execution completed                   |
| `_discarded`       | `false`                 | Whether the chain was discarded               |
| `_failed`          | `false`                 | Whether execution entered the failure path    |
| `_aborted`         | `false`                 | Whether `EXEC` returned `null`                |
| `_lastResult`      | `undefined`             | Most recent final execution result            |
| `_lastError`       | `null`                  | Most recent recorded execution error          |
| `_routeKey`        | `undefined`             | Selected routing key                          |
| `_lease`           | `null`                  | Active role lease                             |
| `_leasePromise`    | `null`                  | In-progress lease acquisition                 |
| `_executionClient` | `null`                  | Cached client used by the chain               |
| `_leaseDirty`      | `false`                 | Whether the lease should be treated as unsafe |
| `_proxy`           | The newly created Proxy | Stable chainable return object                |

All members prefixed with `_` are internal machinery and are not stable public APIs.

## **12.3 Initial state through public methods**

For a chain constructed without initial `keys`:

```js
tx.length;          // 0
tx.state();         // 'building'
tx.isEmpty();       // true
tx.isExecuted();    // false
tx.isDiscarded();   // false
tx.isAborted();     // false
tx.lastResult();    // undefined
tx.lastError();     // null
tx.allKeys();       // []
```

Supplying `keys` can make `allKeys()` non-empty, but it does not change the initial state from `'building'`.

---

# **13. Proxy Property Resolution**

The Proxy implements only a `get` trap. Property reads follow this exact order:

```txt
property read
    │
    ├─ prop === "then"
    │      └─► undefined
    │
    ├─ prop === Symbol.toStringTag
    │      └─► "TransactionChain"
    │
    ├─ prop exists on target or its prototype chain
    │      ├─ function ─► function bound to raw target
    │      └─ other    ─► value
    │
    ├─ unknown Symbol
    │      └─► undefined
    │
    └─ unknown string property
           └─► dynamic Redis command-builder function
```

## **13.1 Property behavior table**

| Property access           | Result                                                  |
| ------------------------- | ------------------------------------------------------- |
| `tx.then`                 | `undefined`                                             |
| `tx[Symbol.toStringTag]`  | `'TransactionChain'`                                    |
| `tx.set`                  | Existing method bound to the raw target                 |
| `tx.pipeline`             | The target’s live array                                 |
| `tx.id`                   | The target’s current ID                                 |
| `tx.zadd`                 | Newly created dynamic command-builder function          |
| `tx[Symbol.asyncDispose]` | Existing method, because it is present on the prototype |
| `tx[Symbol('unknown')]`   | `undefined`                                             |

The `prop in target` test includes inherited properties, not only own properties.

---

# **14. Non-Thenable Behavior**

The special handling of `then` prevents Promise and `await` machinery from treating the chain as a thenable.

```js
console.log(tx.then); // undefined

const resolved = await tx;

console.log(resolved === tx); // true
```

Awaiting the chain does **not**:

* Send `MULTI`.
* Execute queued commands.
* Wait for Redis.
* Acquire a lease.
* Change the transaction state.

It simply produces the same Proxy value.

```txt
await tx
   │
   ├─ reads tx.then
   ├─ receives undefined
   └─ returns tx unchanged
```

> **Execution boundary**
>
> Only an explicit execution API such as `exec()` begins the transaction execution path. `await tx` is not an execution shorthand.

The `then` name is reserved by the Proxy trap. Even if a `then` property is assigned to the target, ordinary reads through the Proxy still return `undefined`.

---

# **15. `Symbol.toStringTag`**

The Proxy reports:

```js
tx[Symbol.toStringTag] === 'TransactionChain'
```

This allows standard object-tag inspection:

```js
Object.prototype.toString.call(tx);
// '[object TransactionChain]'
```

The tag is descriptive only. It does not execute commands or expose transaction state.

Unknown symbols return `undefined` unless the symbol is already implemented by the target or its prototype chain. For example, the current asynchronous disposal method remains accessible because `Symbol.asyncDispose` is present on the class prototype.

---

# **16. Known Methods Are Bound to the Raw Target**

When an existing property is a function, the Proxy returns:

```js
value.bind(target)
```

This makes detached method invocation work without losing the transaction instance:

```js
const queueSet = tx.set;

queueSet('account:{42}', 'ready');

console.log(tx.length); // 1
```

## **16.1 Binding consequences**

* The method’s `this` value is the unwrapped target.
* Public methods that return `_self()` still return the Proxy.
* Extracted methods can operate on the same transaction.
* Repeated property reads create new bound function objects.

Therefore, function-reference identity should not be assumed:

```js
console.log(tx.set === tx.set); // false
```

This does not change method behavior, but it can matter when application code attempts to use method references as stable map keys or listener identities.

---

# **17. Dynamic Proxy Commands**

When a string property does not exist on the target or its prototype chain, the Proxy returns a command-builder function.

For example:

```js
tx.zadd('scores:{42}', 100, 'member');
```

is routed through the equivalent local capture operation:

```js
tx.command('ZADD', 'scores:{42}', 100, 'member');
```

The generated function:

1. Converts the property name to uppercase.
2. Calls the target’s `command()` method.
3. Returns the Proxy through `_self()`.

```js
const returned = tx.zadd('scores:{42}', 100, 'member');

console.log(returned === tx); // true
```

Because dynamic commands pass through `command()`, they receive the same local:

* Mutable-state checks.
* Command-limit check.
* Command-name normalization.
* Queue append.
* Optional `transaction:queued` event path.

> **No Redis metadata validation at capture time**
>
> The Proxy does not verify that the generated command name exists in Redis, is allowed by the supplied client, has valid arguments, or uses the expected key positions. Those concerns are deferred to later local validation, delegated client behavior, or Redis.

---

# **18. Existing Property Names Take Precedence**

Dynamic command generation happens only for unknown string properties.

Examples:

| Expression       | Meaning                                             |
| ---------------- | --------------------------------------------------- |
| `tx.exec`        | Existing transaction execution method               |
| `tx.get`         | Existing typed `GET` helper                         |
| `tx.client`      | Stored client reference                             |
| `tx.options`     | Normalized transaction options                      |
| `tx.commands`    | Existing inspection method                          |
| `tx.constructor` | Existing inherited constructor property             |
| `tx.zadd`        | Dynamic `ZADD` builder when no such property exists |

A Redis command whose desired property name collides with an existing member cannot be selected through that exact property access. Explicit capture APIs avoid this ambiguity:

```js
tx.command(commandName, ...args);
tx.raw([commandName, ...args]);
```

This is also useful when the command name is determined dynamically.

---

# **19. Public Fields and Internal Machinery**

## **19.1 Surface classification**

| Surface                   | Classification                          | Guidance                                            |
| ------------------------- | --------------------------------------- | --------------------------------------------------- |
| `id`                      | Publicly visible transaction identifier | Read for correlation; do not replace it             |
| `pipeline`                | Publicly reachable mutable array        | Inspect with care; prefer command APIs for mutation |
| `length`                  | Public instance getter                  | Safe command-count view                             |
| `client`                  | Runtime-visible reference               | Do not replace during an active transaction         |
| `options`                 | Runtime-visible normalized options      | Prefer constructor and method options over mutation |
| Public methods            | Public instance API through the Proxy   | Supported interaction path                          |
| Unknown string properties | Dynamic Proxy API                       | Queue arbitrary command names                       |
| `_...` fields and methods | Internal machinery                      | Do not depend on their layout or mutate them        |

## **19.2 Direct `pipeline` mutation**

The source exposes `pipeline` as a normal mutable array:

```js
tx.pipeline.push(['SET', 'key', 'value']);
```

Direct mutation is possible, but it bypasses behavior performed by `command()` and `raw()`, including:

* Mutable-state checks.
* Command-limit enforcement.
* Command-name normalization.
* `transaction:queued` event delivery.
* Command-array shape checks performed by `raw()`.

Replacing the array is also technically possible because the Proxy does not define a `set` trap.

```js
tx.pipeline = [];
```

For deterministic behavior, treat `pipeline` as an inspection surface and use `command()`, `raw()`, dynamic Proxy commands, or typed helpers to populate it.

---

# **20. Construction Example**

Because a current package entrypoint is not part of this documentation baseline, this example uses repository-relative source imports.

```js
import { RawNodeRedis } from './src/redis/client.js';
import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

const tx = new TransactionChain(redis, {
  keys: ['scores:{42}'],
  commandLimit: '250',
  timeoutMs: 2_000,
  detailed: true,
  isolate: true,
});

try {
  console.log(tx.state());       // 'building'
  console.log(tx.length);        // 0
  console.log(tx.isEmpty());     // true
  console.log(tx.isExecuted());  // false
  console.log(tx.lastResult());  // undefined
  console.log(tx.lastError());   // null

  console.log(tx.options.commandLimit); // 250
  console.log(tx.allKeys());             // ['scores:{42}']

  const chained = tx
    .zadd('scores:{42}', 100, 'member')
    .expire('scores:{42}', 3_600);

  console.log(chained === tx); // true
  console.log(tx.length);      // 2

  console.log(tx.pipeline);
  // [
  //   ['ZADD', 'scores:{42}', 100, 'member'],
  //   ['EXPIRE', 'scores:{42}', 3600]
  // ]

  const awaited = await tx;

  console.log(awaited === tx); // true
  console.log(tx.state());     // still 'building'
} finally {
  // No WATCH or lease exists in this example, so disposal performs no Redis I/O.
  await tx.dispose();
  await redis.close({ drain: false });
}
```

## **20.1 Behavior**

* Constructing `redis` with lazy, manual connection options avoids an automatic connection in this example.
* Constructing `tx` sends no Redis command.
* `keys` creates an initial local hint.
* `'250'` is converted to numeric `250`.
* `zadd()` is created dynamically by the Proxy.
* `expire()` is an existing typed method.
* Both calls append to the local `pipeline`.
* Neither command is sent because `exec()` is not called.
* Awaiting `tx` returns the same Proxy.
* State remains `'building'`.

---

# **21. Construction-Time Error Behavior**

Construction does not intentionally create Redis server errors because it performs no Redis request.

Possible synchronous failures are limited primarily to ordinary JavaScript initialization and option coercion.

| Condition                                         | Construction result                              |
| ------------------------------------------------- | ------------------------------------------------ |
| Missing or unusable `client`                      | Construction still succeeds; failure is deferred |
| Non-object `options`                              | Defaults are used                                |
| Unknown option                                    | Silently omitted                                 |
| Invalid `commandLimit` value                      | Falls back to `100_000`                          |
| Invalid `timeoutMs` value                         | Falls back to `0`                                |
| Invalid `acquireTimeoutMs` value                  | Falls back to `5_000`                            |
| Non-array `keys`                                  | Becomes `[]`                                     |
| `Number(...)` conversion throws                   | Native synchronous error propagates              |
| Initial key is invalid for later slot calculation | Not detected during construction                 |

No constructor-specific `TransactionChainError` code is emitted solely because the client is absent or an ordinary numeric option falls outside its accepted range.

---

# **22. Initial-State Invariants**

Immediately after successful construction:

1. The returned value is the transaction Proxy.
2. `state()` returns `'building'`.
3. `pipeline` is empty.
4. `length` is `0`.
5. No transaction protocol command has been sent.
6. No Redis-side transaction exists.
7. No key is watched.
8. No control Promise exists.
9. No route key has been selected.
10. No lease has been requested.
11. No execution timeout or abort listener exists.
12. No result or error has been recorded.
13. `await tx` does not execute the transaction.
14. Initial `keys` are hints, not Redis operations.
15. Dynamic property names are not Redis-command-metadata validated.
16. Direct mutation of visible fields can bypass documented safeguards.

Reply: “Begin Chapter 3” to continue.
