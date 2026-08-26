---
title: Production Patterns
description: CHAPTER 16 — Production Usage Patterns and Defensive Wrappers
section: rawmongo-pool
docPath: rawmongo/pool/production-patterns
category: Production Patterns
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`pool.js` intentionally exposes a small low-level surface. It does not provide built-in metrics, retries, per-request deadlines, graceful drain orchestration, resource registries, rich TLS configuration, or command validation. This chapter shows how to build **caller-side guardrails** around the current source without pretending those guardrails exist inside RawMongo.

The examples here are user-land patterns. They do not change the module. They are safe because they use only behavior confirmed in earlier chapters:

* `pool.acquire()`
* `pool.release(conn)`
* `pool.close()`
* `conn.command(doc, options)`
* `conn.destroy(error)`
* visible diagnostic fields such as `pool.available`, `pool.inUse`, and `conn.pendingRequests`

> **Warning**
> These wrappers are not part of RawMongo’s source. They are operational patterns for applications, tests, or internal tooling that use `ConnectionPool` directly.

---

### **1. Constraints These Wrappers Must Respect**

Before adding helper code around the pool, design around the module’s real boundaries.

| Constraint                                                | What it means for wrapper design                                         |
| --------------------------------------------------------- | ------------------------------------------------------------------------ |
| `pool.connect()` warm-created connections are not tracked | Prefer on-demand `acquire()` in direct-use wrappers                      |
| `release(conn)` has no duplicate guard                    | A wrapper must own release responsibility and release exactly once       |
| Direct `conn.command(...)` does not inject `$db`          | A wrapper can validate `$db` before sending                              |
| There is no request timeout                               | A wrapper can enforce a destructive timeout by destroying the connection |
| There is no cancellation API                              | Do not abandon pending pool work without cleanup                         |
| Pool-level events are not emitted in this file            | Observe borrowed connections directly                                    |
| `isReady` is not a liveness flag                          | Use `conn.isDestroyed` for liveness checks                               |
| `pool.options` may contain credentials                    | Never log it raw                                                         |

---

### **2. Pattern: Safe Borrow/Release Helper**

Use this when you call `ConnectionPool` directly and want `MongoClient.executeCommand()`-style release behavior.

```js picker
export async function withConnection(pool, fn) {
  const conn = await pool.acquire();

  try {
    return await fn(conn);
  } finally {
    if (!conn.isDestroyed) {
      pool.release(conn);
    }
  }
}
```

#### **What it guarantees**

| Guarantee                | Explanation                                        |
| ------------------------ | -------------------------------------------------- |
| release in `finally`     | Works for success and failure                      |
| no release after destroy | Destroyed connections are not returned to idle use |
| one ownership path       | The helper, not the callback, owns release         |

#### **Usage**

```js picker
import { ConnectionPool } from '#rawmongo';
import { withConnection } from './pool-helpers.js';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  maxPoolSize: 4
});

try {
  const reply = await withConnection(pool, (conn) => {
    return conn.command({
      ping: 1,
      $db: 'admin'
    });
  });

  console.log(reply.ok);
} finally {
  await pool.close();
}
```

> **Warning**
> Do not call `pool.release(conn)` inside the callback. `withConnection()` already owns release.

---

### **3. Pattern: Direct Command Guard With Required `$db`**

Direct pool commands must already include `$db`. This wrapper makes that requirement explicit.

```js picker
export async function runDirectCommand(pool, command, options = {}) {
  if (!command || typeof command !== 'object') {
    throw new TypeError('RawMongo direct command must be an object.');
  }

  if (!command.$db) {
    throw new Error('RawMongo direct pool command requires a $db field.');
  }

  return withConnection(pool, (conn) => {
    return conn.command(command, options);
  });
}
```

#### **Usage**

```js picker
const reply = await runDirectCommand(pool, {
  buildInfo: 1,
  $db: 'admin'
});

console.log(reply.version);
```

#### **Why this helper exists**

`MongoClient.executeCommand()` injects `$db`. `Connection.command()` does not. This guard prevents a common direct-use mistake before bytes are written to the socket.

---

### **4. Pattern: Destructive Command Deadline**

`pool.js` has no per-request timeout and no command-cancellation API. The only reliable direct-pool way to break a stuck command is to destroy the connection, which rejects all pending requests on that connection.

```js picker
export async function commandWithDeadline(conn, command, options = {}, timeoutMs = 10_000) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError('timeoutMs must be a positive number.');
  }

  const timeoutError = new Error(`RawMongo command timed out after ${timeoutMs}ms`);

  const timer = setTimeout(() => {
    if (!conn.isDestroyed) {
      conn.destroy(timeoutError);
    }
  }, timeoutMs);

  try {
    return await conn.command(command, options);
  } finally {
    clearTimeout(timer);
  }
}
```

#### **Usage**

```js picker
const result = await withConnection(pool, (conn) => {
  return commandWithDeadline(
    conn,
    {
      ping: 1,
      $db: 'admin'
    },
    {},
    5_000
  );
});
```

#### **Behavior**

| Outcome                                              | Result                                               |
| ---------------------------------------------------- | ---------------------------------------------------- |
| command replies before deadline                      | timer is cleared, reply returned                     |
| deadline fires first                                 | connection is destroyed with the timeout error       |
| multiple requests are pending on the same connection | all pending requests on that connection are rejected |

> **Warning**
> This is destructive cancellation. It protects the caller from waiting forever, but it sacrifices the connection.

---

### **5. Pattern: Avoid Abandoned `Promise.race()` Around `acquire()`**

This is an anti-pattern:

```js picker
// Avoid this pattern.
const conn = await Promise.race([
  pool.acquire(),
  delay(1000).then(() => {
    throw new Error('Timed out');
  })
]);
```

#### **Why it is unsafe**

If `pool.acquire()` eventually resolves after the timeout branch wins, the acquired connection may be left borrowed with no release path. The pool has no explicit cancellation API for an already-waiting acquire request.

#### **Safer approach**

Use pool sizing, caller-side concurrency limits, and normal `acquire()` error handling instead of abandoning acquire promises.

```js picker
try {
  const conn = await pool.acquire();

  try {
    await conn.command({ ping: 1, $db: 'admin' });
  } finally {
    if (!conn.isDestroyed) pool.release(conn);
  }
} catch (err) {
  console.error(err.message);
}
```

---

### **6. Pattern: Caller-Side Concurrency Limit**

`acquire()` waits by polling and times out after 5 seconds when all tracked connections are busy. A caller-side limiter can keep pressure below `maxPoolSize`.

```js picker
export function createLimiter(maxConcurrent) {
  if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) {
    throw new TypeError('maxConcurrent must be a positive integer.');
  }

  let active = 0;
  const queue = [];

  function runNext() {
    if (active >= maxConcurrent || queue.length === 0) return;

    const item = queue.shift();
    active += 1;

    Promise.resolve()
      .then(item.fn)
      .then(item.resolve, item.reject)
      .finally(() => {
        active -= 1;
        runNext();
      });
  }

  return function limit(fn) {
    return new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      runNext();
    });
  };
}
```

#### **Usage with a direct pool**

```js picker
const limit = createLimiter(pool.maxPoolSize);

const tasks = Array.from({ length: 100 }, (_, index) => {
  return limit(() => {
    return runDirectCommand(pool, {
      ping: 1,
      comment: `task-${index}`,
      $db: 'admin'
    });
  });
});

const replies = await Promise.all(tasks);
console.log(replies.length);
```

#### **Why this helps**

| Without limiter                                      | With limiter                                 |
| ---------------------------------------------------- | -------------------------------------------- |
| callers can pile up in the pool wait path            | callers queue before borrowing               |
| waiters can hit `Connection pool wait queue timeout` | pressure stays closer to configured capacity |
| less control over application backpressure           | explicit caller-owned backpressure           |

> **Note**
> This does not change RawMongo’s internal wait queue. It reduces how often your application reaches it.

---

### **7. Pattern: Redacted Diagnostics Snapshot**

The pool stores the original options object by reference. That object may contain credentials. Diagnostics should avoid logging raw options.

```js picker
export function poolSnapshot(pool) {
  return {
    closed: pool.closed,
    host: pool.host,
    port: pool.port,
    tls: Boolean(pool.tls),
    minPoolSize: pool.minPoolSize,
    maxPoolSize: pool.maxPoolSize,
    available: pool.available.length,
    inUse: pool.inUse.size,
    nextConnectionId: pool.connectionId
  };
}

export function connectionSnapshot(conn) {
  return {
    id: conn.id,
    host: conn.host,
    port: conn.port,
    tls: Boolean(conn.tls),
    isReady: conn.isReady,
    isDestroyed: conn.isDestroyed,
    pendingRequests: conn.pendingRequests.size,
    bufferedBytes: conn._bufferedBytes,
    paused: conn._isPaused
  };
}
```

#### **Usage**

```js picker
console.log('pool:', poolSnapshot(pool));

const conn = await pool.acquire();

try {
  console.log('connection:', connectionSnapshot(conn));
  await conn.command({ ping: 1, $db: 'admin' });
} finally {
  if (!conn.isDestroyed) pool.release(conn);
}
```

#### **Never log these directly**

```js picker
console.log(pool.options); // Avoid
console.log(conn.options); // Avoid
```

They may contain:

* usernames,
* passwords,
* auth database names,
* deployment metadata.

---

### **8. Pattern: Command Logging With Redaction**

For low-level debugging, log command shape without leaking secrets or full payloads.

```js picker
const DEFAULT_REDACT_KEYS = new Set([
  'password',
  'pwd',
  'credentials',
  'saslStart',
  'saslContinue',
  'payload',
  'speculativeAuthenticate'
]);

export function redactCommand(value, redactKeys = DEFAULT_REDACT_KEYS) {
  if (Array.isArray(value)) {
    return value.map((item) => redactCommand(item, redactKeys));
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  const out = {};

  for (const [key, nested] of Object.entries(value)) {
    if (redactKeys.has(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactCommand(nested, redactKeys);
    }
  }

  return out;
}
```

#### **Usage**

```js picker
await withConnection(pool, async (conn) => {
  const command = {
    ping: 1,
    $db: 'admin'
  };

  console.log('sending command:', redactCommand(command));

  return conn.command(command);
});
```

> **Warning**
> Be careful with `err.cause`. Server replies can contain detailed command failure data. Redact before sending logs to shared systems.

---

### **9. Pattern: Attach Connection Observers on Borrow**

The pool class itself does not emit pool-level events in this file. Direct users can observe each borrowed connection.

```js picker
const observedConnections = new WeakSet();

export function observeConnection(conn, logger = console) {
  if (observedConnections.has(conn)) return conn;
  observedConnections.add(conn);

  conn.on('error', (err) => {
    logger.error('RawMongo connection error', {
      id: conn.id,
      message: err.message
    });
  });

  conn.on('close', () => {
    logger.warn('RawMongo connection closed', {
      id: conn.id,
      destroyed: conn.isDestroyed
    });
  });

  return conn;
}
```

#### **Usage**

```js picker
const conn = observeConnection(await pool.acquire());

try {
  await conn.command({ ping: 1, $db: 'admin' });
} finally {
  if (!conn.isDestroyed) pool.release(conn);
}
```

#### **Why use a `WeakSet`**

A connection can be borrowed more than once. The `WeakSet` prevents attaching duplicate listeners every time the same connection is reused.

---

### **10. Pattern: Resource Registry Above `MongoClient`**

`MongoClient.close()` closes the pool only. It does not automatically end sessions, close cursors, or close change streams. A caller-side registry can enforce shutdown order.

```js picker
export function createRawMongoResourceRegistry(client) {
  const sessions = new Set();
  const cursors = new Set();
  const streams = new Set();

  return {
    startSession(options) {
      const session = client.startSession(options);
      sessions.add(session);
      return session;
    },

    trackCursor(cursor) {
      cursors.add(cursor);
      return cursor;
    },

    trackChangeStream(stream) {
      streams.add(stream);

      if (typeof stream.once === 'function') {
        stream.once('close', () => streams.delete(stream));
      }

      return stream;
    },

    async closeAll() {
      for (const stream of Array.from(streams)) {
        await stream.close().catch(() => {});
        streams.delete(stream);
      }

      for (const cursor of Array.from(cursors)) {
        await cursor.close().catch(() => {});
        cursors.delete(cursor);
      }

      for (const session of Array.from(sessions)) {
        try {
          session.endSession();
        } finally {
          sessions.delete(session);
        }
      }

      await client.close();
    }
  };
}
```

#### **Usage**

```js picker
import { MongoClient } from './src/rawmongo/index.js';
import { createRawMongoResourceRegistry } from './rawmongo-registry.js';

const client = new MongoClient('mongodb://localhost:27017/app');
await client.connect();

const registry = createRawMongoResourceRegistry(client);

const session = registry.startSession();
const cursor = registry.trackCursor(
  client.db('app').collection('users').find({}, { session })
);
const stream = registry.trackChangeStream(
  client.db('app').collection('users').watch([], { session })
);

try {
  // application work
} finally {
  await registry.closeAll();
}
```

#### **What the registry improves**

| Resource       | Built-in automatic close on `client.close()`? | Registry behavior                                  |
| -------------- | --------------------------------------------- | -------------------------------------------------- |
| sessions       | No                                            | calls `endSession()` before closing client         |
| cursors        | No                                            | calls `cursor.close()` before closing client       |
| change streams | No                                            | calls `changeStream.close()` before closing client |
| pool           | Yes, through `client.close()`                 | closes last                                        |

> **Note**
> This still cannot guarantee server-side cleanup if the server or network is already unavailable. It only preserves the correct local shutdown order.

---

### **11. Pattern: Safe Session-Aware Raw Commands**

When session correctness matters, stay above the pool and use APIs that preserve separate execution options. `Collection.execute()` is a useful escape hatch.

```js picker
async function sessionSafeInsert(collection, documents, session) {
  return collection.execute(
    {
      insert: collection.collectionName,
      ordered: true
    },
    {
      session,
      identifier: 'documents',
      documents
    }
  );
}
```

#### **Usage**

```js picker
const client = new MongoClient('mongodb://localhost:27017/app');
await client.connect();

const session = client.startSession();
const users = client.db('app').collection('users');

try {
  await sessionSafeInsert(
    users,
    [
      { _id: 1, name: 'Ada' },
      { _id: 2, name: 'Lin' }
    ],
    session
  );
} finally {
  session.endSession();
  await client.close();
}
```

#### **Why this is safer**

This pattern keeps `session` in the execution-options object that reaches `MongoClient.executeCommand()`. Direct pool usage cannot inject session fields automatically.

---

### **12. Operational Anti-Patterns**

| Anti-pattern                                                                                   | Why it is unsafe                                                    |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `await pool.connect()` and assuming `available.length === minPoolSize`                         | warm-created connections are not tracked in `available`             |
| releasing a connection before all `conn.command()` promises settle                             | the same socket can become borrowable while work is still in flight |
| using `conn.isReady` as a live check                                                           | it is not reset on destroy                                          |
| logging `pool.options` or `conn.options`                                                       | credentials may be present                                          |
| relying on `pool.on('error')` for this file’s connection errors                                | pool-level emits are not present in `pool.js`                       |
| wrapping `pool.acquire()` in abandoned `Promise.race()` timeouts                               | a later acquire resolution can leak a borrowed connection           |
| closing the client before closing cursors/change streams/sessions                              | later cleanup commands can fail silently                            |
| trying to implement retries inside `Connection.command()` wrappers without operation semantics | the pool does not classify commands as retry-safe                   |

---

### **13. Production Checklist for Direct Pool Users**

Use this checklist before direct `ConnectionPool` use in application or infrastructure code.

| Check            | Required practice                                                     |
| ---------------- | --------------------------------------------------------------------- |
| command shape    | every direct command includes `$db`                                   |
| borrow lifecycle | every successful `acquire()` has exactly one release or destroy path  |
| timeout policy   | deadlines destroy the connection rather than abandoning promises      |
| concurrency      | caller limits fan-out before pool saturation                          |
| diagnostics      | snapshots are redacted and do not include raw options                 |
| event handling   | borrowed connections have `'error'` / `'close'` observers when needed |
| shutdown         | close streams, cursors, and sessions before closing the client/pool   |
| sessions         | use higher APIs for session-aware commands                            |
| liveness         | check `conn.isDestroyed`, not `conn.isReady`                          |
| warm-up          | do not depend on current `connect()` as a tracked prefill             |

---

### **14. Maintainer Takeaway**

The current `pool.js` implementation gives callers enough primitives to build safe operational wrappers, but it does not include those wrappers itself.

A source-faithful production posture is:

* keep `pool.js` focused on connection readiness, borrow/release, socket I/O, and pending-request correlation,
* keep command semantics, sessions, retries, and resource registries above the pool,
* and make caller-side wrappers explicit rather than relying on hidden behavior that the module does not implement.

That keeps direct pool usage predictable without misrepresenting the module’s actual API.


