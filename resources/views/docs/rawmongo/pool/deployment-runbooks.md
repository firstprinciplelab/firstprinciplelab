---
title: Deployment Runbooks
description: CHAPTER 17 — Deployment Runbooks, Incident Response, and Operational Playbooks
section: rawmongo-pool
docPath: rawmongo/pool/deployment-runbooks
category: Deployment Runbooks
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`pool.js` does not include a production operations layer. It does not publish metrics, expose health probes, retry operations, drain gracefully, or classify failures. This chapter documents how to operate systems that depend on it anyway, using only confirmed behavior from the source.

The focus here is practical:

* how to detect pool pressure,
* how to distinguish command failures from transport failures,
* how to shut down safely,
* how to respond to connection churn,
* how to design health checks without depending on unstable internals,
* and how to avoid masking helper-layer session bugs as pool failures.

> **Warning**
> Everything in this chapter is an operational playbook around the current source. It does not claim that RawMongo ships these observability, retry, or health-check features inside `pool.js`.

---

### **1. Operational Model**

At runtime, a RawMongo deployment that uses the driver stack normally looks like this:

```text picker
application request
  ->
Db / Collection / Admin / Cursor / ChangeStream
  ->
MongoClient.executeCommand(...)
  ->
ConnectionPool.acquire()
  ->
Connection.command(...)
  ->
socket write
  ->
socket read
  ->
decode reply
  ->
resolve / reject
  ->
ConnectionPool.release(conn)
```

For operational purposes, failures fall into four groups:

| Group                        | Example                                                | Owner                                   |
| ---------------------------- | ------------------------------------------------------ | --------------------------------------- |
| local lifecycle failure      | `Pool is closed`, `Connection destroyed`               | pool / connection lifecycle             |
| pool pressure                | `Connection pool wait queue timeout`                   | caller concurrency + pool sizing        |
| server command failure       | rejected command with `err.cause`                      | MongoDB server response                 |
| protocol / transport failure | `Connection closed`, `Protocol: ...`, socket `'error'` | connection, protocol, network, endpoint |

A good runbook starts by separating those groups before changing code.

---

### **2. Minimal Health Check Strategy**

A health check should verify the layer you actually care about.

### **2.1 Client-level health check**

Use the normal driver path when the application normally uses `MongoClient`.

```js picker
export async function rawMongoHealthCheck(client) {
  const startedAt = Date.now();

  try {
    const reply = await client.db('admin').command({ ping: 1 });

    return {
      ok: reply && reply.ok === 1,
      latencyMs: Date.now() - startedAt
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: err.message,
      hasServerCause: Boolean(err.cause)
    };
  }
}
```

#### **Why this path is preferred**

It validates:

* the client has a pool,
* `MongoClient.executeCommand()` can acquire a connection,
* `$db` injection works,
* the connection can send and receive a command,
* the server accepts the command.

It does **not** validate every collection helper, cursor behavior, change streams, or transactions.

---

### **2.2 Direct pool health check**

Use this only for infrastructure code that directly owns a `ConnectionPool`.

```js picker
export async function directPoolHealthCheck(pool) {
  const startedAt = Date.now();
  let conn = null;

  try {
    conn = await pool.acquire();

    const reply = await conn.command({
      ping: 1,
      $db: 'admin'
    });

    return {
      ok: reply && reply.ok === 1,
      latencyMs: Date.now() - startedAt,
      pool: {
        closed: pool.closed,
        available: pool.available.length,
        inUse: pool.inUse.size,
        maxPoolSize: pool.maxPoolSize
      }
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: err.message,
      hasServerCause: Boolean(err.cause),
      pool: {
        closed: pool.closed,
        available: pool.available.length,
        inUse: pool.inUse.size,
        maxPoolSize: pool.maxPoolSize
      }
    };
  } finally {
    if (conn && !conn.isDestroyed) {
      pool.release(conn);
    }
  }
}
```

> **Warning**
> This direct check reads internal fields such as `available` and `inUse`. That is useful for diagnostics, but it is not a stable public API contract.

---

### **3. Operational Signals to Track**

`pool.js` does not emit metrics, but callers can sample safe diagnostic fields.

### **3.1 Pool pressure signals**

| Signal                   | How to inspect                                           | Meaning                                    |
| ------------------------ | -------------------------------------------------------- | ------------------------------------------ |
| `pool.closed`            | read boolean                                             | whether future `acquire()` calls will fail |
| `pool.available.length`  | read array length                                        | tracked idle connection count              |
| `pool.inUse.size`        | read set size                                            | tracked borrowed connection count          |
| `pool.maxPoolSize`       | read number                                              | tracked creation ceiling                   |
| wait queue timeout count | count caught `Connection pool wait queue timeout` errors | saturation or leaked borrows               |

A simple pressure snapshot:

```js picker
export function poolPressureSnapshot(pool) {
  const available = pool.available.length;
  const inUse = pool.inUse.size;
  const max = pool.maxPoolSize;

  return {
    closed: pool.closed,
    available,
    inUse,
    maxPoolSize: max,
    saturated: inUse >= max && available === 0
  };
}
```

### **3.2 Connection health signals**

| Signal                      | How to inspect | Meaning                                     |
| --------------------------- | -------------- | ------------------------------------------- |
| `conn.isDestroyed`          | read boolean   | terminal connection state                   |
| `conn.pendingRequests.size` | read map size  | unresolved commands on this connection      |
| `conn._bufferedBytes`       | read number    | inbound bytes waiting in the chunk queue    |
| `conn._isPaused`            | read boolean   | inbound socket reads paused by backpressure |

> **Tip**
> For direct pool users, collect connection diagnostics only while you own the borrowed connection. Avoid walking private pool internals in production loops unless you control the whole deployment.

---

### **4. Incident Runbook: `Pool is closed`**

### **4.1 Meaning**

`Pool is closed` comes from `ConnectionPool.acquire()` after `pool.close()` has set `closed = true`.

It means the pool object is terminal for borrowing.

### **4.2 Common causes**

| Cause                                         | How to confirm                                  |
| --------------------------------------------- | ----------------------------------------------- |
| application called `client.close()` too early | check shutdown logs and request lifecycle       |
| singleton client reused after shutdown        | operations fail after a previous close          |
| direct pool was closed in a helper            | inspect ownership path for `pool.close()`       |
| test cleanup leaked into later tests          | failures happen only after a previous test case |

### **4.3 Fix**

Create a new client or pool. Do not try to reopen the same closed pool through `acquire()`.

```js picker
// Correct: create a new client lifecycle.
const client = new MongoClient('mongodb://localhost:27017/app');
await client.connect();

try {
  await client.db('admin').command({ ping: 1 });
} finally {
  await client.close();
}
```

> **Warning**
> In the current source, `connect()` has no closed-state guard, but `acquire()` does. Treat a closed pool as terminal anyway. Reusing it creates confusing lifecycle behavior.

---

### **5. Incident Runbook: `Connection pool wait queue timeout`**

### **5.1 Meaning**

`acquire()` could not obtain a tracked connection within its fixed wait period.

Current behavior:

* reuse idle connection if available,
* create a new tracked connection while `inUse.size < maxPoolSize`,
* otherwise poll every 10 ms,
* reject after 5 seconds.

### **5.2 Likely causes**

| Cause                                           | How to confirm                                                |
| ----------------------------------------------- | ------------------------------------------------------------- |
| legitimate concurrency exceeds `maxPoolSize`    | `inUse.size >= maxPoolSize`, many concurrent operations       |
| borrowed connections are not released           | `inUse.size` stays high after operations should have finished |
| direct caller releases too late                 | long callback work happens while holding a connection         |
| direct caller abandoned acquire/command promise | request path has timeout race without cleanup                 |
| commands hang because no request timeout exists | `pendingRequests.size` remains non-zero                       |

### **5.3 Immediate mitigation**

Reduce incoming concurrency before it reaches the pool.

```js picker
const limit = createLimiter(pool.maxPoolSize);

await Promise.all(
  jobs.map((job) => {
    return limit(() => runDirectCommand(pool, {
      ping: 1,
      comment: job.id,
      $db: 'admin'
    }));
  })
);
```

### **5.4 Long-term fix**

| Situation                                   | Fix                                                      |
| ------------------------------------------- | -------------------------------------------------------- |
| pool too small for normal concurrency       | increase `maxPoolSize`                                   |
| commands are slow                           | optimize queries, indexes, server resources, or workload |
| direct pool code holds connections too long | move non-database work outside borrow window             |
| leaked borrows                              | enforce `withConnection(pool, fn)` wrapper               |
| long-running commands need deadlines        | add destructive command deadlines above the pool         |

> **Warning**
> Increasing `maxPoolSize` does not fix leaked borrows. It only delays saturation.

---

### **6. Incident Runbook: `Connection destroyed`**

### **6.1 Meaning**

A caller attempted to run `conn.command(...)` after `conn.destroy(...)` had already made the connection terminal.

### **6.2 Common causes**

| Cause                                          | Example                                        |
| ---------------------------------------------- | ---------------------------------------------- |
| caller retained a borrowed connection too long | store `conn` globally and reuse later          |
| timeout wrapper destroyed the connection       | command deadline fired                         |
| protocol failure destroyed the connection      | decode path failed                             |
| pool shutdown destroyed borrowed connections   | `pool.close()` ran while work was still active |

### **6.3 Fix**

Re-acquire a fresh connection.

```js picker
const conn = await pool.acquire();

try {
  await conn.command({ ping: 1, $db: 'admin' });
} finally {
  if (!conn.isDestroyed) {
    pool.release(conn);
  }
}
```

Do not cache internal `Connection` handles across independent operations.

---

### **7. Incident Runbook: Pending Commands Never Finish**

### **7.1 Meaning**

`pool.js` has no per-request timeout. A command promise can stay pending until:

* a matching reply arrives,
* the connection is destroyed,
* caller-side code destroys the connection.

### **7.2 How to confirm**

When using a direct borrowed connection:

```js picker
console.log({
  id: conn.id,
  pendingRequests: conn.pendingRequests.size,
  destroyed: conn.isDestroyed,
  bufferedBytes: conn._bufferedBytes
});
```

### **7.3 Possible causes**

| Cause                               | Signal                                                               |
| ----------------------------------- | -------------------------------------------------------------------- |
| server is slow or blocked           | pending request remains, no protocol error                           |
| network stalled                     | pending request remains, no close/error yet                          |
| request-id mismatch                 | reply may be ignored because `responseTo` does not match pending map |
| decode failure destroyed connection | pending requests reject together                                     |
| abandoned caller timeout            | caller stopped waiting but command is still active                   |

### **7.4 Mitigation**

Use a destructive deadline wrapper around direct commands.

```js picker
const reply = await withConnection(pool, (conn) => {
  return commandWithDeadline(
    conn,
    { ping: 1, $db: 'admin' },
    {},
    5000
  );
});
```

> **Warning**
> Destroying the connection rejects all pending requests on that same connection, not just the one command you were waiting for.

---

### **8. Incident Runbook: Server Command Failure**

### **8.1 Meaning**

The server returned an ordinary MongoDB reply with `ok === 0`.

`Connection.command()` rejects with:

```js picker
new Error(msg.errmsg || 'Unknown MongoDB Error', { cause: msg })
```

### **8.2 How to distinguish it**

```js picker
try {
  await client.db('admin').command({ definitelyInvalid: 1 });
} catch (err) {
  if (err.cause) {
    console.error('server rejected command:', err.message);
    console.error('server reply:', err.cause);
  } else {
    console.error('local driver failure:', err.message);
  }
}
```

### **8.3 Fix**

Fix the command, permissions, namespace, index, server state, or input data. Do not treat this as a pool failure unless the connection also closes or protocol errors appear.

---

### **9. Incident Runbook: Protocol Errors**

### **9.1 Meaning**

Protocol errors come from local framing or decode behavior.

Examples include:

```text picker
Protocol: invalid message length <n>
Protocol: Unsupported OpCode <n>. Only OP_MSG (2013) is supported.
Protocol: unterminated CString
Protocol: truncated BSON in document sequence
```

### **9.2 Current recovery behavior**

Protocol errors are connection-fatal. `_drainIncoming()` catches the failure and calls `destroy(error)`.

### **9.3 Possible causes**

| Cause                                     | Notes                                                                         |
| ----------------------------------------- | ----------------------------------------------------------------------------- |
| endpoint is not MongoDB-compatible OP_MSG | unsupported opcode or invalid framing                                         |
| TLS mismatch                              | plaintext/TLS confusion can appear as protocol garbage                        |
| protocol implementation edge              | current `protocol.js` has duplicate method definitions and known decode risks |
| corrupted stream                          | local or network-level data corruption                                        |
| server/proxy incompatibility              | reply format not supported by this minimal protocol layer                     |

### **9.4 Fix path**

1. Confirm endpoint and TLS mode.
2. Reproduce with `{ ping: 1, $db: 'admin' }`.
3. Check whether the error appears only on cursor/document-sequence paths.
4. If cursor-specific, inspect `protocol.js` and cursor lazy materialization behavior.
5. Reconnect by acquiring a new connection or recreating the client.

---

### **10. Incident Runbook: Cursor or Change Stream Cleanup Does Not Reach Server**

### **10.1 Meaning**

Local cleanup methods can complete or appear complete while server-side cleanup fails silently.

Confirmed cleanup behavior:

| Resource      | Cleanup method         | Server command            | Error handling           |
| ------------- | ---------------------- | ------------------------- | ------------------------ |
| session       | `endSession()`         | `endSessions`             | swallowed                |
| cursor        | `cursor.close()`       | `killCursors`             | swallowed                |
| change stream | `changeStream.close()` | delegates to cursor close | inherits cursor behavior |

### **10.2 Common cause**

The client or pool was closed before long-lived resources were closed.

### **10.3 Correct shutdown order**

```js picker
await changeStream.close().catch(() => {});
await cursor.close().catch(() => {});
session.endSession();
await client.close();
```

### **10.4 Operational guidance**

Track long-lived resources explicitly. Do not assume `client.close()` knows about active sessions, cursors, or change streams.

---

### **11. Incident Runbook: Sessions or Transactions Behave Incorrectly**

### **11.1 First question**

Did the call path preserve `options.session` as a separate execution option all the way to `MongoClient.executeCommand()`?

If not, the pool will never see a command with correctly injected session fields.

### **11.2 Session-safe paths**

Use:

* `Db.command(command, { session })`
* `Collection.execute(command, { session })`
* `Admin.command(command, { session })`
* cursor-producing paths like `find()` and `aggregate()` when their options are preserved

### **11.3 Riskier helper paths**

Some helpers merge options into the command body or forward only selected options. Those paths can lose session semantics before the pool is involved.

### **11.4 Fix**

Use an escape hatch that preserves execution options.

```js picker
await collection.execute(
  {
    update: collection.collectionName,
    updates: [
      {
        q: { _id: 1 },
        u: { $set: { active: true } },
        multi: false,
        upsert: false
      }
    ],
    ordered: true
  },
  { session }
);
```

> **Warning**
> Do not patch `pool.js` to guess sessions from command bodies. The correct fix is to preserve execution options above the pool.

---

### **12. Deployment Checklist**

Before deploying RawMongo code paths that rely on `pool.js`, verify these points.

| Area                 | Check                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| connection lifecycle | one shared `MongoClient` per intended lifecycle, not per command                                   |
| shutdown             | streams/cursors/sessions close before client                                                       |
| pool size            | `maxPoolSize` matches expected concurrent database work                                            |
| concurrency          | application has a limiter if bursts can exceed pool capacity                                       |
| command deadlines    | long-running direct pool operations have caller-side timeout policy                                |
| logging              | no raw `pool.options`, `conn.options`, auth payloads, or unredacted `err.cause` in production logs |
| health check         | uses `client.db('admin').command({ ping: 1 })` for normal app paths                                |
| direct pool use      | every direct command includes `$db`                                                                |
| sessions             | session-sensitive code uses execution-option-preserving APIs                                       |
| failure handling     | server command failures are distinguished from local protocol/transport failures                   |

---

### **13. Suggested Alert Conditions**

Because the module does not emit metrics, these are conditions to implement in your application layer.

| Alert                     | Suggested trigger                                              |
| ------------------------- | -------------------------------------------------------------- |
| pool saturation           | repeated `Connection pool wait queue timeout` errors           |
| unexpected pool closure   | any production `Pool is closed` outside shutdown               |
| connection churn          | frequent connection `'close'` events during normal traffic     |
| protocol failure          | any `Protocol: ...` error                                      |
| command hang              | direct command deadline destroys connection                    |
| cleanup degradation       | resource registry closes resources after client already closed |
| session propagation issue | transaction command missing expected server-side behavior      |

> **Tip**
> Count error messages by category. Raw messages are more useful here than a single generic “database error” counter.

---

### **14. Minimal Error Classifier**

A small classifier can make logs and alerts cleaner.

```js picker
export function classifyRawMongoError(err) {
  const message = err && err.message ? err.message : String(err);

  if (message === 'Pool is closed') {
    return 'pool_closed';
  }

  if (message === 'Connection pool wait queue timeout') {
    return 'pool_saturated';
  }

  if (message === 'Connection destroyed' || message === 'Connection closed') {
    return 'connection_lifecycle';
  }

  if (message.startsWith('Protocol:')) {
    return 'protocol';
  }

  if (message.startsWith('Auth ')) {
    return 'auth';
  }

  if (message === 'Handshake failed') {
    return 'handshake';
  }

  if (err && err.cause) {
    return 'server_command';
  }

  return 'unknown';
}
```

#### **Usage**

```js picker
try {
  await client.db('admin').command({ ping: 1 });
} catch (err) {
  console.error({
    category: classifyRawMongoError(err),
    message: err.message
  });
}
```

---

### **15. Operational Boundaries**

`pool.js` is not responsible for:

* choosing safe retry rules,
* classifying MongoDB operations by idempotency,
* tracking sessions/cursors/change streams globally,
* exposing metrics,
* performing graceful drain,
* validating application commands,
* repairing helper-layer option propagation,
* masking protocol implementation issues.

It is responsible for:

* creating ready connections,
* borrowing and releasing tracked connections,
* writing encoded commands,
* decoding replies,
* correlating replies to requests,
* rejecting pending work on connection teardown,
* and closing tracked connections when the pool closes.

That separation is the safest operating model.

---

### **16. Final Takeaway**

A production deployment around this module should treat `pool.js` as a low-level transport primitive, not a full operations framework.

The reliable operational pattern is:

```text picker
limit concurrency above the pool
  ->
use high-level APIs for sessions and normal commands
  ->
use direct pool commands only with explicit $db and release discipline
  ->
add caller-side deadlines when needed
  ->
track long-lived resources above the client
  ->
close resources before closing the pool
  ->
classify failures by layer
```

That keeps the module’s actual behavior clear and avoids building operational assumptions on features the source does not implement.


