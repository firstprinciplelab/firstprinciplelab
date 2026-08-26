# **RawMongo — Pool (`src/rawmongo/core/pool.js`) Documentation**

## **CHAPTER 2 — Construction, Configuration, and Public API**

*(Production-Grade, Enterprise-Level Documentation)*

---

`ConnectionPool` is the only top-level export in `pool.js`. Its API surface is small, but its runtime behavior matters: constructor inputs are normalized, borrowing returns an internal `Connection` handle, idle reuse is LIFO, saturation uses a polling wait path, and some lifecycle edges do not behave like a fully tracked production pool. This chapter documents the exported class exactly as implemented.

---

# **1. Public Surface at a Glance**

## **Top-level export**

| Export           | Type  | Purpose                                                            | Stable?                                                              |
| ---------------- | ----- | ------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `ConnectionPool` | Class | Manages ready MongoDB connections for one `host` + `port` endpoint | ⚠️ File-exported, internal-facing, not re-exported from package root |

## **Class members**

| Member                      | Kind         | Purpose                                                | Returns                   | Notes                                                                             |
| --------------------------- | ------------ | ------------------------------------------------------ | ------------------------- | --------------------------------------------------------------------------------- |
| `constructor(options = {})` | constructor  | Captures endpoint, sizing, TLS, and auth settings      | `ConnectionPool` instance | No network I/O                                                                    |
| `connect()`                 | async method | Warm-creates `minPoolSize` connections                 | `Promise<void>`           | Current implementation does not track warmed connections in `available` / `inUse` |
| `acquire()`                 | async method | Borrows a ready connection                             | `Promise<Connection>`     | Returns the internal `Connection` class, not a raw socket                         |
| `release(conn)`             | method       | Returns a borrowed connection to the idle stack        | `void`                    | No ownership or duplicate-release guard                                           |
| `close()`                   | async method | Marks the pool closed and destroys tracked connections | `Promise<void>`           | Does not wait for graceful remote close                                           |

> **Note**
> `ConnectionPool` extends `EventEmitter`, but this file does not emit pool-level events itself.

---

# **2. Import Path and Runtime Assumptions**

## **Direct import path**

`ConnectionPool` is imported from the file itself, not from RawMongo’s package root.

```js
import { ConnectionPool } from './src/rawmongo/core/pool.js';
```

> **Tip**
> For normal application code, prefer `MongoClient`. Use `ConnectionPool` directly when you are working on driver internals, building custom infrastructure around RawMongo, or testing low-level lifecycle behavior.

## **Runtime assumptions**

| Concern             | Status                    |
| ------------------- | ------------------------- |
| Runtime             | Node.js only              |
| Network layer       | `node:net` and `node:tls` |
| Eventing            | `node:events`             |
| URI parsing         | Not handled here          |
| Multi-host topology | Not handled here          |
| TLS config surface  | Boolean switch only       |
| Package-root export | No                        |

This class is endpoint-scoped. It manages one host and one port.

---

# **3. Constructor — `new ConnectionPool(options = {})`**

## **Signature**

```js
new ConnectionPool(options = {})
```

## **What the constructor does**

The constructor:

1. stores the original `options` object by reference as `this.options`,
2. snapshots `host`, `port`, `tls`, and size settings onto instance fields,
3. initializes empty bookkeeping collections,
4. does **not** open any socket.

## **Constructor options**

| Option        | Type      |            Default | Meaning                                                         | Notes                                                       |   |                                         |
| ------------- | --------- | -----------------: | --------------------------------------------------------------- | ----------------------------------------------------------- | - | --------------------------------------- |
| `host`        | `string`  |      `'localhost'` | Target server hostname                                          | Uses `options.host                                          |   | 'localhost'`, so falsy values fall back |
| `port`        | `number`  |            `27017` | Target server port                                              | Uses `options.port                                          |   | 27017`, so `0` does not survive         |
| `minPoolSize` | `number`  |                `1` | Preferred warm-up count                                         | Wins over `minSize` when not `null` / `undefined`           |   |                                         |
| `minSize`     | `number`  |              alias | Alias for `minPoolSize`                                         | Used only when `minPoolSize` is absent                      |   |                                         |
| `maxPoolSize` | `number`  |               `10` | Upper bound used by `acquire()` for tracked connection creation | Wins over `maxSize` when not `null` / `undefined`           |   |                                         |
| `maxSize`     | `number`  |              alias | Alias for `maxPoolSize`                                         | Used only when `maxPoolSize` is absent                      |   |                                         |
| `tls`         | `boolean` |            `false` | Use `tls.connect()` instead of `net.connect()`                  | Only a boolean switch is exposed here                       |   |                                         |
| `auth`        | `object`  |               none | Forwarded auth credentials for new connections                  | Expected shape later is `{ username, password }`            |   |                                         |
| `authSource`  | `string`  | none at pool level | Database used for auth                                          | Actual fallback to `'admin'` happens later during handshake |   |                                         |
| other keys    | `any`     |             stored | Retained on `this.options`                                      | Not generally used by the pool                              |   |                                         |

## **Computed defaults and normalization**

The size logic is:

```js
const min = options.minPoolSize ?? options.minSize ?? 1;
const max = options.maxPoolSize ?? options.maxSize ?? 10;

this.minPoolSize = Math.max(1, min);
this.maxPoolSize = Math.max(this.minPoolSize, max);
```

That means:

* the minimum can never be below `1`,
* the maximum can never be below the effective minimum,
* `minPoolSize` takes precedence over `minSize`,
* `maxPoolSize` takes precedence over `maxSize`.

## **Examples**

### **Default construction**

```js
import { ConnectionPool } from './src/rawmongo/core/pool.js';

const pool = new ConnectionPool();

console.log(pool.host);        // 'localhost'
console.log(pool.port);        // 27017
console.log(pool.minPoolSize); // 1
console.log(pool.maxPoolSize); // 10
console.log(pool.tls);         // false
```

### **Alias and clamp behavior**

```js
import { ConnectionPool } from './src/rawmongo/core/pool.js';

const pool = new ConnectionPool({
  minSize: 4,
  maxSize: 2
});

console.log(pool.minPoolSize); // 4
console.log(pool.maxPoolSize); // 4
```

### **Precedence behavior**

```js
import { ConnectionPool } from './src/rawmongo/core/pool.js';

const pool = new ConnectionPool({
  minPoolSize: 3,
  minSize: 9,
  maxPoolSize: 2,
  maxSize: 20
});

console.log(pool.minPoolSize); // 3
console.log(pool.maxPoolSize); // 3
```

## **Initialized state**

| Property       | Initial value             | Why it exists                                 |
| -------------- | ------------------------- | --------------------------------------------- |
| `options`      | original `options` object | retained for later auth forwarding            |
| `host`         | normalized host           | endpoint selection                            |
| `port`         | normalized port           | endpoint selection                            |
| `minPoolSize`  | clamped number            | warm-up batch size                            |
| `maxPoolSize`  | clamped number            | tracked creation limit                        |
| `tls`          | boolean-ish snapshot      | transport choice                              |
| `available`    | `[]`                      | idle LIFO stack                               |
| `inUse`        | `new Set()`               | borrowed connection tracking                  |
| `connectionId` | `0`                       | monotonically increasing connection id source |
| `closed`       | `false`                   | pool lifecycle guard                          |

> **Warning**
> The constructor stores `options` by reference. It does **not** clone it.

That matters because `_createConnection()` later reads `this.options.auth` and `this.options.authSource`. If you mutate the original options object after construction, future connections can see those new values.

```js
const cfg = {
  auth: { username: 'app', password: 'old-secret' }
};

const pool = new ConnectionPool(cfg);

// This can affect future connections created by acquire() / connect()
cfg.auth.password = 'new-secret';
```

## **What the constructor does not do**

* It does not parse MongoDB URIs.
* It does not open sockets.
* It does not validate credentials.
* It does not expose replica-set or topology configuration.
* It does not expose custom TLS parameters such as `ca`, `cert`, or `servername`.

---

# **4. Method Reference — `connect()`**

## **Signature**

```js
await pool.connect()
```

## **Contract**

| Aspect               | Behavior                                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Return value         | `Promise<void>`                                                                                                  |
| Purpose              | Warm-create `minPoolSize` connections                                                                            |
| Creation mode        | Parallel, via `Promise.all(...)`                                                                                 |
| Connection readiness | Each created connection is fully connected, handshaken, and optionally authenticated before `connect()` resolves |
| Pool bookkeeping     | Current implementation does **not** push warmed connections into `available` or `inUse`                          |
| Error path           | Rejects if any warm-created connection rejects                                                                   |

## **What it actually does**

`connect()` loops `minPoolSize` times, calls `_createConnection()` for each slot, and awaits all of them.

It does **not** call `acquire()`. It does **not** store the resulting connections in the pool’s public bookkeeping structures.

> **Warning**
> In the current source, `connect()` warms connections but does not track them. That has three practical consequences:
>
> 1. `available.length` does not increase after `await pool.connect()`.
> 2. `close()` does not destroy those warmed connections because it only iterates tracked `available` and `inUse` connections.
> 3. repeated `connect()` calls create additional connections again.

## **Important source-truth caveats**

### **`maxPoolSize` is not a full cap when `connect()` is used**

Because warmed connections are not tracked, later `acquire()` calls can still create up to `maxPoolSize` more tracked connections. In other words, the current code can exceed the apparent pool limit.

### **`connect()` has no closed-state guard**

`acquire()` throws once the pool is closed. `connect()` does not check `this.closed`. Calling `connect()` after `close()` can still create new connections even though the pool remains unusable for `acquire()`.

### **Partial failure can leave successful warm-ups alive**

Because `Promise.all(...)` rejects on the first failure, any earlier warm-created connections that succeeded remain open in the current implementation.

## **When to call it**

Use `connect()` only if you explicitly want warm-up behavior and you understand the current tracking caveat.

For direct low-level use, `acquire()` is the more predictable entry point because it creates tracked connections on demand.

## **Example**

```js
import { ConnectionPool } from './src/rawmongo/core/pool.js';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  minPoolSize: 2,
  maxPoolSize: 8
});

// Current source note: this opens two ready connections,
// but does not place them into pool.available.
await pool.connect();
```

---

# **5. Method Reference — `acquire()`**

## **Signature**

```js
const conn = await pool.acquire()
```

## **Contract**

| Aspect            | Behavior                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------- |
| Return value      | `Promise<Connection>`                                                                    |
| Precondition      | `pool.closed` must be `false`                                                            |
| Reuse policy      | LIFO reuse from `available`                                                              |
| Creation policy   | Creates a new tracked connection when no idle one is used and `inUse.size < maxPoolSize` |
| Saturation policy | Polling wait path                                                                        |
| Closed error      | Throws `Error('Pool is closed')`                                                         |
| Wait timeout      | Rejects with `Error('Connection pool wait queue timeout')` after 5 seconds               |

## **Borrow algorithm**

`acquire()` follows this order:

1. If `closed`, throw immediately.
2. If `available` has at least one entry, pop one.
3. If that popped connection is not destroyed, add it to `inUse` and return it.
4. Otherwise, if `inUse.size < maxPoolSize`, create a new connection, add it to `inUse`, and return it.
5. Otherwise, start a simple wait path that polls every 10 ms for `available.length > 0`, and give up after 5 seconds.

## **Returned handle type**

The return value is **not** a Node socket. It is the module-private `Connection` class.

That handle is internal-facing, but in practice it exposes these important members:

| Borrowed handle member        | Kind                | Purpose                                                | Stable?            |
| ----------------------------- | ------------------- | ------------------------------------------------------ | ------------------ |
| `id`                          | property            | Pool-assigned numeric id                               | ⚠️ Internal-facing |
| `command(doc, options)`       | method              | Send one MongoDB command and await reply               | ⚠️ Internal-facing |
| `destroy(error?)`             | method              | Tear down the connection and reject in-flight requests | ⚠️ Internal-facing |
| `isReady`                     | property            | Handshake/auth finished successfully                   | ⚠️ Internal-facing |
| `isDestroyed`                 | property            | Connection has been torn down                          | ⚠️ Internal-facing |
| `on('error')` / `on('close')` | inherited event API | Observe internal connection lifecycle                  | ⚠️ Internal-facing |

> **Note**
> New connections returned by `acquire()` are ready-to-use. `_createConnection()` awaits socket connect, hello handshake, and optional SCRAM authentication before returning.

## **Behavior details that matter**

### **LIFO reuse**

The pool reuses the most recently released connection first.

### **No full scan of `available`**

Only the single popped connection is checked for `isDestroyed`. If that popped entry is destroyed, the method does not continue scanning the rest of `available` for another live one before deciding whether to create or wait.

### **Polling, not queued fairness**

The wait path is a repeated `setInterval(..., 10)` poll. There is no explicit FIFO wait queue data structure.

### **No early failure on pool close while waiting**

If a waiter is already pending and the pool closes later, the current code does not cancel that waiter immediately. It continues until a connection becomes available or the 5-second timeout fires.

## **Examples**

### **Borrow, run a command, release safely**

```js
import { ConnectionPool } from './src/rawmongo/core/pool.js';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017
});

const conn = await pool.acquire();

try {
  const reply = await conn.command({
    ping: 1,
    $db: 'admin'
  });

  console.log(reply.ok); // 1 on success
} finally {
  pool.release(conn);
  await pool.close();
}
```

### **Direct use without calling `connect()` first**

```js
import { ConnectionPool } from './src/rawmongo/core/pool.js';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  auth: { username: 'app', password: process.env.DB_PASSWORD },
  authSource: 'admin'
});

const conn = await pool.acquire();

try {
  const reply = await conn.command({
    ping: 1,
    $db: 'admin'
  });

  console.log(reply.ok);
} finally {
  pool.release(conn);
  await pool.close();
}
```

> **Tip**
> This on-demand pattern is the most predictable direct-use path in the current implementation because `acquire()` returns tracked connections.

---

# **6. Method Reference — `release(conn)`**

## **Signature**

```js
pool.release(conn)
```

## **Contract**

| Aspect                | Behavior                                                           |
| --------------------- | ------------------------------------------------------------------ |
| Return value          | `void`                                                             |
| Main effect           | Removes `conn` from `inUse`                                        |
| Idle reuse            | Pushes live connections to `available` when the pool is open       |
| Destroyed connections | Not returned to `available`                                        |
| Closed pool           | Connections are not returned to `available` once `closed === true` |

## **What it actually does**

`release(conn)` is simple:

1. `this.inUse.delete(conn)`
2. if the connection is not destroyed and the pool is not closed, `this.available.push(conn)`

That means the method does **not** reset the socket, re-handshake, or verify ownership.

## **Release rules you must follow**

### **Release exactly once per successful acquire**

The method has no duplicate-release protection. Releasing the same live connection twice pushes the same object into `available` twice.

That can make the same underlying connection borrowable more than once.

### **Do not release a connection while work is still in flight**

The pool does not know whether you are still using the handle. Release only after all commands using that connection are finished.

### **Do not pass foreign objects**

The method trusts its input. There is no runtime check that `conn` was created by this pool.

> **Warning**
> `release(conn)` is a bookkeeping operation, not a safety wrapper.

## **Example**

```js
const conn = await pool.acquire();

try {
  const result = await conn.command({
    ping: 1,
    $db: 'admin'
  });

  console.log(result.ok);
} finally {
  // Correct: release exactly once, after the awaited operation is complete
  pool.release(conn);
}
```

---

# **7. Method Reference — `close()`**

## **Signature**

```js
await pool.close()
```

## **Contract**

| Aspect                       | Behavior                          |
| ---------------------------- | --------------------------------- |
| Return value                 | `Promise<void>`                   |
| Primary effect               | Sets `closed = true`              |
| Tracked idle connections     | Destroyed                         |
| Tracked borrowed connections | Destroyed                         |
| Bookkeeping cleanup          | `available = []`, `inUse.clear()` |
| Future `acquire()` calls     | Throw `Error('Pool is closed')`   |

## **What it actually does**

`close()` marks the pool closed, destroys every connection currently stored in `available` and `inUse`, then clears both collections.

Because the method body itself performs synchronous destruction and does not await remote close acknowledgements, `await pool.close()` means:

* all tracked connections have had `destroy()` invoked,
* bookkeeping has been cleared,
* the pool is closed for future `acquire()` calls.

It does **not** mean that every OS- or server-level socket teardown callback has fully completed.

## **Important caveats**

### **Untracked warm-up connections are not closed**

Connections created by `connect()` are not in `available` or `inUse` in the current source, so `close()` does not iterate them.

### **`close()` is terminal for `acquire()`, but not enforced for `connect()`**

After `close()`:

* `acquire()` fails immediately with `Pool is closed`
* `connect()` still has no closed-state guard and can create more connections

### **Pending waiters are not explicitly canceled**

Any acquisition waiters already polling keep polling until availability appears or the 5-second timeout expires.

## **Example**

```js
import { ConnectionPool } from './src/rawmongo/core/pool.js';

const pool = new ConnectionPool({ host: 'localhost', port: 27017 });

const conn = await pool.acquire();

try {
  await conn.command({ ping: 1, $db: 'admin' });
} finally {
  pool.release(conn);
}

await pool.close();
```

---

# **8. Events and Observability**

## **Pool-level events**

| Event                        | Payload | When it fires | Notes                                                                                             |
| ---------------------------- | ------- | ------------- | ------------------------------------------------------------------------------------------------- |
| none confirmed at pool level | —       | —             | `ConnectionPool` extends `EventEmitter`, but this file does not call `this.emit(...)` on the pool |

This matters because adjacent code can attach listeners such as:

```js
pool.on('error', handler);
pool.on('close', handler);
```

but those listeners do not receive events from `pool.js` itself in the current implementation.

## **Internal connection events**

The internal `Connection` class does emit events.

| Event     | Payload | When it fires                                         | Notes           |
| --------- | ------- | ----------------------------------------------------- | --------------- |
| `'error'` | `Error` | When the underlying socket emits an error             | Internal-facing |
| `'close'` | none    | When the connection is destroyed or the socket closes | Internal-facing |

> **Note**
> Because `acquire()` returns this internal `Connection` object, direct pool users can observe these events. They are still not a stable package-level API.

---

# **9. Configuration Deep Dive**

## **What you can configure here**

| Concern          | Supported here? | Notes                          |
| ---------------- | --------------- | ------------------------------ |
| single host      | Yes             | `host`                         |
| single port      | Yes             | `port`                         |
| min warm-up size | Yes             | `minPoolSize` / `minSize`      |
| max tracked size | Yes             | `maxPoolSize` / `maxSize`      |
| TLS on/off       | Yes             | `tls` boolean only             |
| auth credentials | Yes             | `auth: { username, password }` |
| auth database    | Yes             | `authSource`                   |

## **What you cannot configure here**

| Concern                                | Current behavior                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------- |
| wait queue timeout                     | fixed at 5000 ms                                                                |
| wait queue polling interval            | fixed at 10 ms                                                                  |
| connection reader backpressure knobs   | internal `Connection` supports them, but `ConnectionPool` does not forward them |
| TLS certificates / CA / SNI options    | not exposed here                                                                |
| URI parsing                            | not exposed here                                                                |
| multi-host topology / server selection | not exposed here                                                                |
| automatic minimum-pool maintenance     | not present                                                                     |
| idle pruning / max idle time           | not present                                                                     |
| pool-level event emission              | not present                                                                     |

> **Warning**
> Low-level `Connection` supports fields such as `maxMessageSizeBytes`, `maxMessagesPerTick`, `inboundHighWaterMark`, and `inboundLowWaterMark`, but `_createConnection()` does not pass those through from pool options. Supplying them to `ConnectionPool` has no effect in the current code.

## **Recommended construction patterns**

### **Local development**

```js
const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  minPoolSize: 1,
  maxPoolSize: 5,
  tls: false
});
```

Use this when you want the simplest possible direct connection behavior.

### **Authenticated single-node deployment**

```js
const pool = new ConnectionPool({
  host: 'db.internal',
  port: 27017,
  tls: true,
  auth: {
    username: 'app',
    password: process.env.DB_PASSWORD
  },
  authSource: 'admin',
  minPoolSize: 1,
  maxPoolSize: 10
});
```

Use this when the server requires SCRAM-SHA-256 authentication.

### **Predictable direct-use pattern**

```js
const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  maxPoolSize: 10
});

// Prefer on-demand tracked creation
const conn = await pool.acquire();

try {
  await conn.command({ ping: 1, $db: 'admin' });
} finally {
  pool.release(conn);
  await pool.close();
}
```

Use this pattern when you want predictable bookkeeping in the current implementation.

---

# **10. Public vs Internal Behavior**

## **Public API**

The stable surface of this file is the exported `ConnectionPool` class and its instance methods:

* `constructor(options = {})`
* `connect()`
* `acquire()`
* `release(conn)`
* `close()`

## **Important internal machinery**

| Symbol                | Why it matters                                                               |
| --------------------- | ---------------------------------------------------------------------------- |
| `Connection`          | This is the actual borrowed handle type returned by `acquire()`              |
| `_createConnection()` | Central factory for new ready connections                                    |
| `available`           | LIFO idle stack                                                              |
| `inUse`               | Active borrowed-set and the only counter used for tracked creation decisions |
| `connectionId`        | Monotonic id allocator; ids can skip if creation fails                       |

## **Not part of the stable API**

Treat these as implementation details even though JavaScript makes them visible:

* `available`
* `inUse`
* `connectionId`
* `options`
* raw `Connection` reader helpers such as `readBytes()` or `skipCString()`
* direct mutation of `pool.host`, `pool.port`, `pool.tls`, or size fields after construction

> **Warning**
> Visible instance fields are not the same thing as a supported reconfiguration API.

---

This chapter covered how to construct `ConnectionPool`, what options are actually honored, how each public method behaves, and where the current implementation has important lifecycle caveats.

Reply: “Begin Chapter 3” to continue.
