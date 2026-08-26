# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 17 — Production Recipes**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/index.js`, `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/core/pubsub.js`, `src/redis/commands/metadata.js`, `src/redis/commands/methods.js`, `src/redis/skins/fluent/transaction.js`, `src/redis/skins/fluent/chain.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/features/codecs/index.js`, `src/redis/features/tracking/ClientTrackingCache.js`, `src/redis/utils/scripts.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/utils/streams.js`, `src/redis/features/primitives/index.js`, `src/redis/utils/json-stringify-pool.js`, `src/redis/observability/index.js`, `src/redis/public/errors.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Recipe Conventions**

The recipes in this chapter use the package-public `RawNodeRedis` export:

```js
import { RawNodeRedis } from 'rawnode-redis';
```

Unless a recipe states otherwise, it assumes:

```txt
Redis host: 127.0.0.1
Redis port: 6379
Topology: standalone
Runtime: Node.js 20 or later
Module format: ESM
```

The examples use explicit connection management:

```js
autoConnect: false,
lazyConnect: true,
```

This keeps resource creation visible and ensures that the `error` listener is attached before `connectAsync()` starts the connection.

## **1.1 Operational rules used throughout**

1. **Await `connectAsync()`** before treating the main command connection as ready.
2. **Attach an `error` listener** before connecting.
3. **Expect Buffers for bulk replies** unless a wrapper or manager performs decoding.
4. **Do not interpret a timeout as command cancellation.**
5. **Release returned leases, subscription handles, Stream controllers, and lock leases.**
6. **Await `close()`** for normal shutdown.
7. **Treat Redis command results and delivery semantics as external Redis behavior where identified.**

---

# **2. Recipe Index**

| Recipe | Scenario                                                | Primary API                                      |
| -----: | ------------------------------------------------------- | ------------------------------------------------ |
|      1 | Explicit construction, connection, command, and close   | `connectAsync()`, `sendCommand()`, `close()`     |
|      2 | Bound connection waiting with timeout and abort         | `connectAsync({ timeoutMs, signal })`            |
|      3 | Send a raw command with per-command timeout             | `sendCommand()`                                  |
|      4 | Handle local command-policy denial                      | `commandPolicy`, `sendCommand()`                 |
|      5 | Submit a direct pipeline with detailed results          | `pipeline(commands, options)`                    |
|      6 | Build a fluent pipeline dynamically                     | `pipeline()` builder                             |
|      7 | Perform a WATCH transaction with retries                | `withTransaction()`                              |
|      8 | Build a conditional JSON SET through a fluent key chain | `key()` / `KeyMutationChain`                     |
|      9 | Publish with a correlated Redis reply                   | `publish()`                                      |
|     10 | Use the dedicated ticketless publisher                  | `publishFast()` and publisher-routed `publish()` |
|     11 | Publish exact binary payload bytes                      | `publishBuffer()`                                |
|     12 | Offload selected JSON stringification to workers        | `publishJSON()`                                  |
|     13 | Use channel and pattern subscriptions together          | `subscribe()`, `psubscribe()`                    |
|     14 | Receive parsed JSON Pub/Sub messages                    | `subscribeJSON()`                                |
|     15 | Use sharded Pub/Sub commands                            | `ssubscribe()`, `spublish()`                     |
|     16 | Create and own an independent duplicate client          | `duplicate()`                                    |
|     17 | Run a blocking command on a role-pool client            | `withRole()`                                     |
|     18 | Combine key namespaces and tagged JSON codecs           | `namespace()`, `withCodec()`                     |
|     19 | Use RESP3 client tracking with a local cache            | `trackingCache()`                                |
|     20 | Run reusable Lua and Redis Function code                | `scripts`, `functions`                           |
|     21 | Process Redis Streams with manual acknowledgement       | `streams.process()`                              |
|     22 | Use locks, rate limiting, and idempotency gates         | `lock()`, `rateLimit()`, `idempotent()`          |
|     23 | Inspect diagnostics, metrics, Prometheus, and health    | Operations APIs                                  |
|     24 | Coordinate one shared graceful shutdown                 | `close()`                                        |

---

# **3. Connection and Command Recipes**

## **3.1 Recipe 1 — Explicit Construction, Connection, Command, and Close**

> **Prerequisite**
>
> A reachable Redis endpoint.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', {
    code: error.code,
    message: error.message,
  });
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const reply = await redis.sendCommand([
    'PING',
  ]);

  console.log({ reply });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

| Aspect                 | Source-backed behavior                                                                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis does     | Creates the client object graph immediately, opens the main connection during `connectAsync()`, and submits `PING` through the command-ticket path |
| Redis normally replies | ⚠️ **External Redis behavior:** normally a `PONG` simple-string reply                                                                              |
| RawNode Redis exposes  | The parser result from Redis                                                                                                                       |
| Cleanup                | `close()` drains current main-command work and closes owned resources                                                                              |
| Limitation             | `connectAsync()` waits for the main connection only; it does not wait for publisher or subscription readiness                                      |

---

## **3.2 Recipe 2 — Bound Connection Waiting With Timeout and Abort**

`connectAsync()` supports both a local wait timeout and an `AbortSignal`.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

const controller = new AbortController();

const abortTimer = setTimeout(() => {
  controller.abort();
}, 2_000);

abortTimer.unref?.();

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
    signal: controller.signal,
  });

  console.log('Redis main connection is ready.');
} catch (error) {
  console.error('Connection wait failed:', {
    code: error.code,
    message: error.message,
    delivery: error.delivery,
  });
} finally {
  clearTimeout(abortTimer);

  await redis.close({
    drain: false,
    timeoutMs: 1_000,
  });
}
```

| Outcome                             | Error/result                                           |
| ----------------------------------- | ------------------------------------------------------ |
| Main connection becomes ready first | Promise resolves with the same `RawNodeRedis` instance |
| Signal aborts first                 | Promise rejects with `REDIS_CONNECT_ABORTED`           |
| Local wait timer expires first      | Promise rejects with `REDIS_CONNECT_TIMEOUT`           |

> **Abort boundary**
>
> Aborting `connectAsync()` rejects the caller’s wait. It does not call `disconnect()` and does not independently cancel the lower connection attempt.

---

## **3.3 Recipe 3 — Raw Command With Per-Command Timeout**

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const key = 'recipe:command:state';

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await redis.sendCommand(
    ['SET', key, 'active'],
    {
      timeoutMs: 2_000,
    },
  );

  const value = await redis.sendCommand(
    ['GET', key],
    {
      timeoutMs: 2_000,
    },
  );

  console.log({
    value: Buffer.isBuffer(value)
      ? value.toString('utf8')
      : value,
  });

  await redis.del(key);
} catch (error) {
  console.error('Command failed:', {
    code: error.code,
    command: error.command,
    delivery: error.delivery,
    ambiguous: error.ambiguous,
    retryClass: error.retryClass,
    ticketId: error.ticketId,
  });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

| Layer                  | Behavior                                                                  |
| ---------------------- | ------------------------------------------------------------------------- |
| RawNode Redis sends    | `SET recipe:command:state active`, followed by `GET recipe:command:state` |
| Redis normally replies | ⚠️ A status reply for `SET`; a bulk value or null for `GET`               |
| RawNode Redis exposes  | Raw parser results; `GET` is normally a Buffer or `null`                  |

> **Timeout boundary**
>
> A command timeout rejects the caller’s Promise. If the ticket had already committed, the Error can be ambiguous and Redis can still execute the command. The base client does not automatically retry it.

---

## **3.4 Recipe 4 — Handle Command-Policy Denial Before Connection**

The enterprise profile denies the current fixed set of dangerous commands.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

try {
  await redis.sendCommand([
    'FLUSHALL',
  ]);
} catch (error) {
  console.error({
    name: error.name,
    code: error.code,
    command: error.command,
    delivery: error.delivery,
    details: error.details,
  });
} finally {
  await redis.close({
    drain: false,
  });
}
```

Expected source-defined fields include:

```txt
code     = REDIS_COMMAND_DENIED
command  = FLUSHALL
delivery = not_admitted
```

No command is encoded, no ticket is created, and no Redis connection is required for this denial.

> **Policy boundary**
>
> The strict policy denies a fixed administrative set. It is not a general command allowlist, key-level authorization system, or replacement for Redis ACLs.

---

# **4. Pipeline and Transaction Recipes**

## **4.1 Recipe 5 — Direct Pipeline With Detailed Results**

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const key = 'recipe:pipeline:state';

try {
  await redis.connectAsync();

  const detail = await redis.pipeline(
    [
      ['SET', key, 'ready'],
      ['GET', key],
    ],
    {
      timeoutMs: 5_000,
      detailed: true,
    },
  );

  const [setReply, getReply] = detail.results;

  console.log({
    count: detail.count,
    commands: detail.commands,
    setReply,
    value: Buffer.isBuffer(getReply)
      ? getReply.toString('utf8')
      : getReply,
  });

  await redis.del(key);
} finally {
  await redis.close({
    drain: true,
  });
}
```

Detailed mode returns:

```js
{
  results,
  commands,
  count,
}
```

| Aspect     | Source-backed behavior                                                                                   |
| ---------- | -------------------------------------------------------------------------------------------------------- |
| Validation | Every command is shape- and policy-checked before pipeline encoding                                      |
| Admission  | The encoded pipeline uses one atomic `CommandEnvelope` admission unit                                    |
| Replies    | Every command still owns its own `CommandTicket` and Redis reply                                         |
| Failure    | `Promise.all()` rejects when a ticket rejects; remaining replies continue through normal FIFO processing |
| Atomicity  | The envelope has atomic transport admission; this is not a Redis transaction                             |

---

## **4.2 Recipe 6 — Fluent Pipeline Builder**

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const key = 'recipe:pipeline:builder';

try {
  await redis.connectAsync();

  const pipeline = redis.pipeline();

  pipeline
    .set(key, 'ready')
    .get(key)
    .ttl(key);

  console.log({
    commandCountBeforeExec: pipeline.length(),
    commands: pipeline.commands(),
  });

  const [setReply, getReply, ttlReply] = await pipeline.exec({
    timeoutMs: 5_000,
  });

  console.log({
    setReply,
    value: Buffer.isBuffer(getReply)
      ? getReply.toString('utf8')
      : getReply,
    ttlReply,
    commandCountAfterExec: pipeline.length(),
  });

  await redis.del(key);
} finally {
  await redis.close({
    drain: true,
  });
}
```

The builder:

* Is deliberately non-thenable.
* Uppercases dynamically captured property names.
* Clears its command list in `exec().finally(...)`.
* Returns shallow command-array copies from `commands()`.

> **Typographical-error boundary**
>
> An unknown builder property becomes a Redis command name. For example, `.gett(key)` queues `GETT`, rather than producing a local method-not-found error.

---

## **4.3 Recipe 7 — WATCH Transaction With Retry**

> **Prerequisite**
>
> Redis must support `WATCH`, `MULTI`, and `EXEC`.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const key = 'recipe:transaction:{account-42}';

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await redis.set(key, '0');

  const execResult = await redis.withTransaction(
    {
      watch: [key],
      retries: 3,
      timeoutMs: 5_000,
    },
    async ({ redis: client, tx, attempt }) => {
      const currentReply = await client.get(key);

      const current = currentReply == null
        ? 0
        : Number(
            Buffer.isBuffer(currentReply)
              ? currentReply.toString('utf8')
              : currentReply
          );

      if (!Number.isFinite(current)) {
        throw new TypeError('Current value is not numeric.');
      }

      tx.set(key, String(current + 1));

      console.log({
        attempt,
        previousValue: current,
      });
    },
  );

  const finalReply = await redis.get(key);

  console.log({
    execResult,
    finalValue: Buffer.isBuffer(finalReply)
      ? finalReply.toString('utf8')
      : finalReply,
  });

  await redis.del(key);
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

| Layer                  | Behavior                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------- |
| RawNode Redis sends    | `WATCH`, the application read, then `MULTI`, queued `SET`, and `EXEC` for each attempt |
| Redis normally replies | ⚠️ `EXEC` normally returns an array, or `null` when the watch was invalidated          |
| RawNode Redis exposes  | Final `EXEC` result; the managed wrapper retries only strict `null` results            |

> **Retry requirement**
>
> The handler can run up to `retries + 1` times. Keep handler-side work safe to repeat. The wrapper does not retry thrown errors, command failures, pool failures, timeouts, or aborts.

> **Transaction boundary**
>
> Redis transactions do not provide SQL-style rollback.

---

## **4.4 Recipe 8 — Conditional JSON SET With a Fluent Key Chain**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const key = 'recipe:profile:{42}';

try {
  await redis.connectAsync();

  await redis.del(key);

  const chain = redis
    .key(key, {
      parseJson: true,
    })
    .json({
      name: 'Ada',
      role: 'architect',
    })
    .ex(300)
    .nx();

  console.log(chain.preview());

  const setReply = await chain.save();

  const profile = await redis
    .key(key, {
      parseJson: true,
    })
    .get();

  console.log({
    setReply,
    profile,
  });

  await redis.del(key);
} finally {
  await redis.close({
    drain: true,
  });
}
```

RawNode Redis sends:

```txt
SET recipe:profile:{42} <serialized-json> EX 300 NX
GET recipe:profile:{42}
```

| Result               | Shape                                    |
| -------------------- | ---------------------------------------- |
| `save()`             | Parsed Redis `SET` result                |
| JSON-enabled `get()` | Parsed JavaScript value, or `null`       |
| `preview()`          | `{ key, slot, command, args, redacted }` |

> **Builder boundary**
>
> `redis.key(key).set(value)` stores a pending builder value; it does not immediately send `SET`. Use `save()` or `exec()`.

> **State boundary**
>
> Builder state remains present after execution. Use a new chain or call `reset()` before reconfiguring the same object.

---

# **5. Publishing Recipes**

## **5.1 Recipe 9 — Acknowledged Main-Connection Publish**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  publisher: {
    enabled: false,
  },
});

redis.on('error', console.error);

try {
  await redis.connectAsync();

  const subscriberCount = await redis.publish(
    'recipe:events',
    'account-updated',
  );

  console.log({ subscriberCount });
} finally {
  await redis.close({
    drain: true,
  });
}
```

| Layer                  | Behavior                                                                    |
| ---------------------- | --------------------------------------------------------------------------- |
| RawNode Redis sends    | `PUBLISH recipe:events account-updated` through the main command connection |
| Redis normally replies | ⚠️ Ordinarily an integer recipient count                                    |
| RawNode Redis exposes  | The parsed Redis reply                                                      |

The main path creates a ticket, occupies one pending-reply position, and waits for Redis’s response.

The reply does not prove that subscribers completed their application handlers.

---

## **5.2 Recipe 10 — Dedicated Ticketless Publisher**

```js
import { RawNodeRedis } from 'rawnode-redis';

function waitForPublisherReady(client, timeoutMs = 5_000) {
  return new Promise((resolve, reject) => {
    let timer = null;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      client.off('publisher:ready', onReady);
      client.off('publisher:error', onError);
    };

    const onReady = () => {
      cleanup();
      resolve();
    };

    const onError = (error) => {
      cleanup();
      reject(error);
    };

    client.once('publisher:ready', onReady);
    client.once('publisher:error', onError);

    timer = setTimeout(() => {
      cleanup();
      reject(new Error('Dedicated Redis publisher did not become ready.'));
    }, timeoutMs);

    timer.unref?.();
  });
}

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  publisher: {
    enabled: true,
    useForPublish: true,
    replyOff: true,
    writeOnly: true,
    fallbackToMain: true,
    name: 'recipe-publisher',
  },
});

redis.on('error', console.error);
redis.on('publisher:error', console.error);

try {
  const publisherReady = waitForPublisherReady(redis);

  await Promise.all([
    redis.connectAsync({
      timeoutMs: 5_000,
    }),
    publisherReady,
  ]);

  const acceptedNow = redis.publishFast(
    'recipe:events',
    'fast-message',
  );

  const routedPublishResult = await redis.publish(
    'recipe:events',
    'publisher-routed-message',
  );

  console.log({
    acceptedNow,
    routedPublishResult, // -1
  });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

| API                          | Exposed result                        |
| ---------------------------- | ------------------------------------- |
| `publishFast()`              | Immediate local Boolean               |
| Publisher-routed `publish()` | Promise resolving with synthetic `-1` |

`publishFast()` returning `true` means that the envelope entered the online transport path without current drain pressure. It is not a Redis acknowledgement.

A false result can mean:

* Offline queueing.
* Rejection.
* Existing socket backpressure.

Publisher-routed `publish()` discards that Boolean and resolves with `-1` whenever `publishFast()` does not throw.

> **Fallback boundary**
>
> `fallbackToMain` applies when `publishFast()` throws. It does not run merely because `publishFast()` returned `false`.

---

## **5.3 Recipe 11 — Exact Binary Publishing**

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const payload = Buffer.from([
  0x00,
  0x01,
  0x7f,
  0xff,
]);

try {
  await redis.connectAsync();

  const subscriberCount = await redis.publishBuffer(
    'recipe:binary',
    payload,
  );

  console.log({
    bytes: payload.length,
    subscriberCount,
  });
} finally {
  await redis.close({
    drain: true,
  });
}
```

`publishBuffer()` requires a Node.js `Buffer`. A plain `Uint8Array` is rejected by this wrapper.

The optimized encoder retains the payload Buffer as an encoded part. Do not mutate it before the returned Promise settles.

---

## **5.4 Recipe 12 — Automatic and Forced JSON Stringification Paths**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  json: {
    stringify: {
      enabled: true,
      mode: 'auto',
      arrayThreshold: 1_024,
      maxInFlight: 1_024,
      overflow: 'reject',
    },
  },
});

redis.on('error', console.error);

redis.on('json:stringify:offload', ({ channel, thresholdBytes }) => {
  console.log('JSON worker offload selected:', {
    channel,
    thresholdBytes,
  });
});

const largeValue = Array.from(
  { length: 5_000 },
  (_, index) => ({
    index,
    active: true,
  }),
);

try {
  await redis.connectAsync();

  const automaticResult = await redis.publishJSON(
    'recipe:json:auto',
    largeValue,
    {
      timeoutMs: 5_000,
    },
  );

  const forcedSyncResult = await redis.publishJSON(
    'recipe:json:sync',
    {
      type: 'small-message',
    },
    {
      offload: false,
    },
  );

  console.log({
    automaticResult,
    forcedSyncResult,
    metrics: redis.metrics(),
  });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

| Operation            | Behavior                                                              |
| -------------------- | --------------------------------------------------------------------- |
| Large array          | Meets the configured array threshold and selects the lazy worker pool |
| `offload: false`     | Uses native main-thread `JSON.stringify()`                            |
| `overflow: 'reject'` | Prevents client compatibility fallback after a worker-pool rejection  |

> **Timeout boundary**
>
> The `timeoutMs` supplied to `publishJSON()` controls the worker job only. It does not apply a per-call timeout to the subsequent Redis `PUBLISH`.

> **Resource boundary**
>
> The first selected worker offload creates the worker pool. Await client `close()` to terminate its workers.

---

# **6. Pub/Sub Recipes**

The following helper is used in the subscription examples to avoid waiting indefinitely:

```js
function withTimeout(promise, timeoutMs) {
  let timer = null;

  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    timer.unref?.();
  });

  return Promise.race([
    promise,
    timeout,
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}
```

## **6.1 Recipe 13 — Channel and Pattern Subscriptions**

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from 'rawnode-redis';

function withTimeout(promise, timeoutMs) {
  let timer = null;

  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    timer.unref?.();
  });

  return Promise.race([promise, timeout])
    .finally(() => clearTimeout(timer));
}

function text(value) {
  return Buffer.isBuffer(value)
    ? value.toString('utf8')
    : String(value);
}

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  pubsub: {
    returnBuffers: false,
  },
});

redis.on('error', console.error);
redis.on('pubsub:error', console.error);
redis.on('pubsub:handler_error', console.error);

let channelSubscription;
let patternSubscription;

const messages = [];

let resolveMessages;

const bothReceived = new Promise((resolve) => {
  resolveMessages = resolve;
});

function record(message) {
  messages.push(message);

  if (messages.length === 2) {
    resolveMessages(messages);
  }
}

try {
  await redis.connectAsync();

  channelSubscription = redis.subscribe(
    'recipe:events:orders',
    (payload, channel) => {
      record({
        kind: 'channel',
        channel,
        payload: text(payload),
      });
    },
  );

  patternSubscription = redis.psubscribe(
    'recipe:events:*',
    (payload, channel, pattern) => {
      record({
        kind: 'pattern',
        pattern,
        channel,
        payload: text(payload),
      });
    },
  );

  channelSubscription.on('error', console.error);
  patternSubscription.on('error', console.error);

  await Promise.all([
    channelSubscription.ready(),
    patternSubscription.ready(),
  ]);

  const subscriberCount = await redis.publish(
    'recipe:events:orders',
    'created',
  );

  console.log({
    subscriberCount,
    messages: await withTimeout(bothReceived, 5_000),
  });
} finally {
  const unsubscriptions = [
    channelSubscription,
    patternSubscription,
  ]
    .filter(Boolean)
    .map((subscription) => subscription.unsubscribe());

  await Promise.allSettled(unsubscriptions);

  await redis.close({
    drain: true,
  });
}
```

| Subscription | Handler signature             |
| ------------ | ----------------------------- |
| Channel      | `(payload, channel)`          |
| Pattern      | `(payload, channel, pattern)` |

Subscription calls return callable handles immediately. `handle.ready()` waits for initial Redis acknowledgement.

> **Completion boundary**
>
> `publish()` completing does not mean either application handler has completed. The recipe waits separately for both handler calls.

---

## **6.2 Recipe 14 — Parsed JSON Subscription**

```js
import { RawNodeRedis } from 'rawnode-redis';

function withTimeout(promise, timeoutMs) {
  let timer = null;

  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    timer.unref?.();
  });

  return Promise.race([promise, timeout])
    .finally(() => clearTimeout(timer));
}

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  pubsub: {
    json: {
      enabled: true,
      thresholdBytes: 64 * 1024,
      detect: true,
      overflow: 'reject',
      preserveOrder: true,
    },
  },
});

redis.on('error', console.error);
redis.on('pubsub:json_error', console.error);
redis.on('pubsub:handler_error', console.error);

let subscription;
let resolveMessage;

const received = new Promise((resolve) => {
  resolveMessage = resolve;
});

try {
  await redis.connectAsync();

  subscription = redis.subscribeJSON(
    'recipe:json:events',
    (value, channel) => {
      resolveMessage({
        channel,
        value,
      });
    },
  );

  subscription.on('error', console.error);

  await subscription.ready();

  await redis.publishJSONRaw(
    'recipe:json:events',
    JSON.stringify({
      type: 'account.updated',
      accountId: 42,
    }),
  );

  console.log(
    await withTimeout(received, 5_000),
  );
} finally {
  await subscription?.unsubscribe().catch(() => {});

  await redis.close({
    drain: true,
  });
}
```

The JSON handler receives:

```js
(parsedValue, channel)
```

For small payloads, parsing uses native `JSON.parse()` on the main thread. Larger qualifying payloads can create the Pub/Sub JSON parse worker pool.

> **Detection boundary**
>
> With `detect: true`, the current implementation attempts parsing only for object- or array-looking payloads. JSON primitives are ignored. A parsed JSON `null` is not delivered to the JSON handler.

---

## **6.3 Recipe 15 — Sharded Pub/Sub**

> **Prerequisite**
>
> The Redis endpoint must support `SSUBSCRIBE`, `SUNSUBSCRIBE`, and `SPUBLISH`. Command availability and sharded delivery are ⚠️ **external Redis behavior**.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from 'rawnode-redis';

function withTimeout(promise, timeoutMs) {
  let timer = null;

  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    timer.unref?.();
  });

  return Promise.race([promise, timeout])
    .finally(() => clearTimeout(timer));
}

const redis = new RawNodeRedis({
  protocol: 3,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);
redis.on('pubsub:error', console.error);

let subscription;
let resolveMessage;

const received = new Promise((resolve) => {
  resolveMessage = resolve;
});

try {
  await redis.connectAsync();

  subscription = redis.ssubscribe(
    'recipe:{tenant-42}:events',
    (payload, channel) => {
      resolveMessage({
        channel,
        payload: Buffer.isBuffer(payload)
          ? payload.toString('utf8')
          : String(payload),
      });
    },
  );

  subscription.on('error', console.error);

  await subscription.ready();

  const subscriberCount = await redis.spublish(
    'recipe:{tenant-42}:events',
    'changed',
    {
      timeoutMs: 2_000,
    },
  );

  console.log({
    subscriberCount,
    message: await withTimeout(received, 5_000),
  });
} finally {
  await subscription?.unsubscribe().catch(() => {});

  await redis.close({
    drain: true,
  });
}
```

`spublish()` uses the main ticketed command path and supports command options.

The base standalone client does not perform Redis Cluster node routing for this operation. It sends `SPUBLISH` to its configured endpoint.

---

# **7. Duplicate, Pool, Wrapper, and Cache Recipes**

## **7.1 Recipe 16 — Caller-Owned Duplicate Client**

```js
import { RawNodeRedis } from 'rawnode-redis';

const parent = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  name: 'recipe-parent',
});

const duplicate = parent.duplicate({
  name: 'recipe-duplicate',
});

parent.on('error', (error) => {
  console.error('Parent error:', error);
});

duplicate.on('error', (error) => {
  console.error('Duplicate error:', error);
});

try {
  await Promise.all([
    parent.connectAsync(),
    duplicate.connectAsync(),
  ]);

  const [parentReply, duplicateReply] = await Promise.all([
    parent.sendCommand(['PING']),
    duplicate.sendCommand(['PING']),
  ]);

  console.log({
    parentReply,
    duplicateReply,
    separateConnections:
      parent.connection !== duplicate.connection,
  });
} finally {
  await Promise.allSettled([
    duplicate.close({
      drain: true,
    }),
    parent.close({
      drain: true,
    }),
  ]);
}
```

`duplicate()` creates a new complete client object graph.

Its computed defaults include:

```txt
autoConnect = false
lazyConnect = true
roles.enabled = false
publisher.enabled = false
```

The parent does not own a manually created duplicate. The caller must close both clients.

---

## **7.2 Recipe 17 — Dedicated Blocking Role**

> **Prerequisite**
>
> Redis blocking-list behavior is ⚠️ **external Redis behavior**.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const key = 'recipe:blocking:{worker-1}';

try {
  await redis.connectAsync();

  await redis.del(key);

  const result = await redis.withRole(
    'blocking',
    async (client) => client.sendCommand(
      ['BLPOP', key, '1'],
      {
        dedicated: false,
        role: 'blocking',
        timeoutMs: 2_500,
      },
    ),
    {
      timeoutMs: 5_000,
      destroyOnError: true,
    },
  );

  console.log({ result });

  await redis.del(key);
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

Two timeout domains are present:

| Timeout                           | Scope                                                       |
| --------------------------------- | ----------------------------------------------------------- |
| `withRole(..., { timeoutMs })`    | Waiting for a pool resource after the pool reaches capacity |
| `sendCommand(..., { timeoutMs })` | The Redis command ticket                                    |

`destroyOnError: true` marks the lease dirty if the handler rejects, causing the pooled client to be destroyed rather than reused.

Each role resource is a full connected duplicate client and therefore adds another Redis socket and client object graph.

---

## **7.3 Recipe 18 — Namespace Plus Tagged JSON Codec**

```js
import { Buffer } from 'node:buffer';
import {
  RawNodeRedis,
  codecs,
} from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const profiles = redis
  .namespace('tenant', {
    hashTag: '42',
    strict: true,
    maxKeyBytes: 512,
    tenant: '42',
  })
  .withCodec(codecs.json());

try {
  await redis.connectAsync();

  const setReply = await profiles.set(
    'profile',
    {
      id: 42n,
      createdAt: new Date(
        '2026-07-22T12:00:00.000Z'
      ),
      payload: Buffer.from('rawnode'),
      roles: new Set([
        'admin',
      ]),
      attributes: new Map([
        ['region', 'us-east'],
      ]),
    },
  );

  const profile = await profiles.get(
    'profile',
  );

  console.log({
    generatedKey: profiles.raw().key('profile'),
    setReply,
    id: profile.id,
    createdAt: profile.createdAt.toISOString(),
    payload: profile.payload.toString('utf8'),
    roles: [...profile.roles],
    region: profile.attributes.get('region'),
  });

  await profiles.raw().del('profile');
} finally {
  await redis.close({
    drain: true,
  });
}
```

RawNode Redis sends a key shaped as:

```txt
{42}:tenant:profile
```

The JSON codec restores its source-defined tagged values:

```txt
BigInt
Buffer
Date
Map
Set
```

> **Security boundary**
>
> A namespace is a key-rewriting convenience, not tenant authorization. The underlying client remains able to issue unprefixed commands.

> **Codec boundary**
>
> Tagged JSON objects using recognized `__rn` values are revived as special JavaScript types. Validate untrusted decoded values.

---

## **7.4 Recipe 19 — RESP3 Client-Tracking Cache**

> **Prerequisite**
>
> The Redis endpoint must support RESP3 client tracking and permit `CLIENT TRACKING` and `CLIENT CACHING`.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from 'rawnode-redis';

function withTimeout(promise, timeoutMs) {
  let timer = null;

  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    timer.unref?.();
  });

  return Promise.race([promise, timeout])
    .finally(() => clearTimeout(timer));
}

function text(value) {
  return Buffer.isBuffer(value)
    ? value.toString('utf8')
    : value;
}

const reader = new RawNodeRedis({
  protocol: 3,
  autoConnect: false,
  lazyConnect: true,
  tracking: {
    enabled: true,
    required: true,
    mode: 'optin',
    cache: {
      maxEntries: 1_000,
      maxBytes: 8 * 1024 * 1024,
      ttlMs: 30_000,
    },
  },
});

const writer = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

reader.on('error', console.error);
writer.on('error', console.error);

const key = 'recipe:tracking:profile';

try {
  await Promise.all([
    reader.connectAsync(),
    writer.connectAsync(),
  ]);

  await writer.set(key, 'first');

  const cache = reader.trackingCache();

  const first = await cache.getRedis(key);
  const cached = await cache.getRedis(key);

  const invalidation = withTimeout(
    new Promise((resolve) => {
      reader.once(
        'tracking:invalidate',
        resolve,
      );
    }),
    5_000,
  );

  await writer.set(key, 'second');

  const invalidationEvent = await invalidation;
  const refreshed = await cache.getRedis(key);

  console.log({
    first: text(first),
    cached: text(cached),
    invalidationEvent,
    refreshed: text(refreshed),
    cache: cache.snapshot(),
  });

  await writer.del(key);
} finally {
  await Promise.allSettled([
    writer.close({
      drain: true,
    }),
    reader.close({
      drain: true,
    }),
  ]);
}
```

On an opt-in cache miss, RawNode Redis sends one pipeline:

```txt
CLIENT CACHING YES
GET recipe:tracking:profile
```

A cache hit sends no Redis command.

The separate writer is intentional. With the normalized `NOLOOP` tracking default, a same-connection write might not produce an invalidation for that connection.

Automatic invalidation remains ⚠️ **external Redis behavior**.

---

# **8. Server-Side Execution and Stream Recipes**

## **8.1 Recipe 20A — Reusable Lua Script With `NOSCRIPT` Recovery**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const key = 'recipe:script:{42}:counter';

redis.scripts.define(
  'recipe:counter:increment',
  `
return redis.call(
  'INCRBY',
  KEYS[1],
  ARGV[1]
)
`,
  {
    keys: 1,
    version: '1',
    description:
      'Increment one counter.',
  },
);

try {
  await redis.connectAsync();

  await redis.del(key);

  const value = await redis.scripts.call(
    'recipe:counter:increment',
    [key],
    [2],
    {
      timeoutMs: 2_000,
    },
  );

  console.log({ value });

  await redis.del(key);
} finally {
  await redis.close({
    drain: true,
  });
}
```

The normal default execution flow is:

```txt
EVALSHA
   │
   └─► NOSCRIPT?
          │
          ▼
     SCRIPT LOAD
          │
          ▼
       EVALSHA
```

The script result is passed through from Redis.

> **Timeout boundary**
>
> `ScriptManager` applies its own outer timeout race. That timeout does not cancel an underlying Redis command already in progress.

---

## **8.2 Recipe 20B — Register, Load, Call, and Optionally Delete a Redis Function**

> **Prerequisite**
>
> The Redis endpoint must support Redis Functions. Function syntax and server version support are ⚠️ **external Redis behavior**.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'compat',
  autoConnect: false,
  lazyConnect: true,
  commandPolicy: {
    dangerous: 'allow',
  },
});

redis.on('error', console.error);

const key = 'recipe:function:{42}:counter';

redis.functions.register(
  'recipe_math',
  `#!lua name=recipe_math
redis.register_function(
  'recipe_increment',
  function(keys, args)
    return redis.call(
      'INCRBY',
      keys[1],
      args[1]
    )
  end
)`,
  {
    version: '1',
    functions: [
      'recipe_increment',
    ],
  },
);

let loaded = false;

try {
  await redis.connectAsync();

  await redis.del(key);

  await redis.functions.load(
    'recipe_math',
    {
      timeoutMs: 5_000,
    },
  );

  loaded = true;

  const value = await redis.functions.call(
    'recipe_increment',
    [key],
    [3],
    {
      timeoutMs: 2_000,
    },
  );

  console.log({ value });

  await redis.del(key);
} finally {
  if (loaded) {
    await redis.functions
      .delete(
        'recipe_math',
        {
          timeoutMs: 2_000,
        },
      )
      .catch(() => {});
  }

  await redis.close({
    drain: true,
  });
}
```

RawNode Redis sends:

```txt
FUNCTION LOAD REPLACE <library-source>
FCALL recipe_increment 1 <key> 3
```

Registration is local. `call()` does not automatically load the owning library.

`FUNCTION DELETE` is classified as dangerous by the local policy. The example explicitly permits it for cleanup. The enterprise profile denies it by default.

---

## **8.3 Recipe 21 — Redis Streams With Manual Acknowledgement**

> **Prerequisite**
>
> Redis must support Streams and consumer-group commands.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

redis.streams.on(
  'loop:error',
  ({ error }) => {
    console.error(
      'Stream loop error:',
      error,
    );
  },
);

const stream =
  'recipe:stream:{account-42}';

let consumer;
let resolveProcessed;
let processedTimer = null;

const processed = new Promise(
  (resolve, reject) => {
    resolveProcessed = resolve;

    processedTimer = setTimeout(() => {
      reject(
        new Error(
          'Timed out waiting for Stream processing.'
        ),
      );
    }, 5_000);

    processedTimer.unref?.();
  },
);

try {
  await redis.connectAsync();

  await redis.del(stream);

  consumer = await redis.streams.process(
    {
      stream,
      group: 'recipe-workers',
      consumer: 'worker-1',
      handlerMode: 'message',
      blockMs: 1_000,
      batchSize: 10,
      maxInFlight: 2,
      autoAck: false,
    },
    async (message, context) => {
      const type = Buffer.isBuffer(
        message.data.type
      )
        ? message.data.type.toString(
            'utf8'
          )
        : String(
            message.data.type
          );

      const acknowledged =
        await context.ack();

      resolveProcessed({
        id: message.id,
        type,
        acknowledged,
      });
    },
  );

  const id = await redis.streams.add(
    stream,
    '*',
    {
      type: 'account.updated',
      accountId: '42',
    },
  );

  console.log({
    addedId: Buffer.isBuffer(id)
      ? id.toString('utf8')
      : id,
    processed: await processed,
  });
} finally {
  if (processedTimer) {
    clearTimeout(processedTimer);
  }

  await consumer?.stop({
    drain: true,
    timeoutMs: 5_000,
  }).catch(() => {});

  await redis.del(stream).catch(() => {});

  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

The manager performs operations including:

```txt
XGROUP CREATE ... MKSTREAM
XREADGROUP GROUP ... BLOCK 1000 COUNT 10 STREAMS ...
XADD ...
XACK ...
```

Because the enterprise profile enables roles, the blocking `XREADGROUP` command can use the client’s blocking-role pool.

> **Delivery boundary**
>
> Successful handler completion followed by acknowledgement failure can allow later redelivery. The Stream integration does not establish exactly-once processing.

> **Current integration guidance**
>
> This recipe intentionally uses `client.streams` directly. The current higher-level delayed-queue processing wrapper has source-confirmed message-shape integration limitations.

---

# **9. Distributed Primitive Recipes**

## **9.1 Recipe 22 — Fenced Lock, Sliding Rate Limit, and Idempotency Gate**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

redis.on(
  'lock:lost',
  ({ name, fence, error }) => {
    console.error(
      'Lock lost:',
      {
        name,
        fence,
        code: error?.code,
      },
    );
  },
);

const lockName = 'recipe-resource';
const rateName = 'recipe-api';
const idempotencyName = 'recipe-job';

const lockKey =
  'rawnode:lock:{recipe-resource}';

const rateKey =
  'rawnode:rate:{recipe-api}';

const idempotencyKey =
  'rawnode:idempotency:{recipe-job}';

const counterKey =
  'recipe:idempotency:counter';

let lease;

try {
  await redis.connectAsync();

  await redis.del(
    lockKey,
    rateKey,
    idempotencyKey,
    counterKey,
  );

  lease = await redis
    .lock(lockName)
    .acquire({
      ttlMs: 10_000,
      waitMs: 2_000,
      retryMs: 50,
    });

  console.log({
    lockFence: lease.fence,
  });

  // The protected resource must validate
  // this fence value externally.

  const rate = await redis.rateLimit(
    rateName,
    {
      window: '1m',
      limit: 60,
    },
  );

  const first = await redis.idempotent(
    idempotencyName,
    60_000,
    async () => redis.incr(
      counterKey
    ),
  );

  const duplicate = await redis.idempotent(
    idempotencyName,
    60_000,
    async () => redis.incr(
      counterKey
    ),
  );

  console.log({
    rate,
    first,
    duplicate,
  });
} finally {
  await lease?.release().catch(() => {});

  await redis.del(
    lockKey,
    rateKey,
    idempotencyKey,
    counterKey,
  ).catch(() => {});

  await redis.close({
    drain: true,
  });
}
```

## **9.2 Returned shapes**

### Fenced lock

```js
{
  name,
  token,
  fence,
  value,
  ttlMs,
  released,
  lost,
  extend(),
  release(),
  dispose(),
}
```

The lock is one Redis-backed fenced-lock helper. It is not a multi-node Redlock implementation. Fence enforcement belongs at the protected resource boundary.

The fence-counter key is not expired by the current lock script.

### Rate limiting

```js
{
  allowed,
  count,
  remaining,
  limit,
  resetAt,
  retryAfterMs,
}
```

> **Current result limitation**
>
> On denied requests, the current Lua script can return the oldest active timestamp without adding the window duration. The wrapper’s denied `resetAt` and `retryAfterMs` values should not be treated as an exact retry delay.

### Idempotency

Successful owner:

```js
{
  executed: true,
  duplicate: false,
  value,
}
```

Duplicate caller:

```js
{
  executed: false,
  duplicate: true,
}
```

The helper does not store or replay the original result. It is an execution gate, not exactly-once execution.

On handler failure, it performs an unconditional `DEL` of the gate key before rethrowing the handler error.

---

# **10. Operations Recipes**

## **10.1 Recipe 23 — Context, Diagnostics, Metrics, Prometheus, and Health**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
  observability: {
    enabled: true,
    metrics: true,
    historyLimit: 128,
    prometheusPrefix:
      'recipe_redis',
  },
});

redis.on('error', console.error);

const key =
  'recipe:observability';

try {
  await redis.connectAsync();

  await redis.runWithContext(
    {
      requestId: 'request-42',
      tenantId: 'tenant-7',
    },
    () => redis.set(
      key,
      'ready',
    ),
  );

  const diagnostics =
    redis.diagnostics();

  const recent =
    diagnostics.recent(10);

  const metrics =
    redis.metrics();

  const prometheus =
    redis.prometheus();

  const health =
    redis.health();

  console.log({
    recent,
    commandsSent:
      metrics.commandsSent,
    healthStatus:
      health.status,
    readiness:
      health.probes?.readiness,
  });

  console.log(prometheus);

  await redis.del(key);
} finally {
  await redis.close({
    drain: true,
  });
}
```

| API                |                          Redis I/O |
| ------------------ | ---------------------------------: |
| `runWithContext()` | Only whatever the handler performs |
| `diagnostics()`    |                               None |
| `metrics()`        |                               None |
| `prometheus()`     |                               None |
| `health()`         |                               None |

`prometheus()` formats the client’s internal labeled `RedisMetrics` series. It does not automatically include every basic, connection, pool, Pub/Sub, Stream, worker, or tracking-cache metric.

`runWithContext()` supplies context to flight records at record time. It does not permanently attach the context to command tickets for guaranteed reply-phase correlation.

---

## **10.2 Recipe 24 — One Shared Graceful-Shutdown Promise**

`close()` does not return an already-running close Promise to later callers. Production applications can coordinate shutdown through one application-owned Promise.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', {
    code: error.code,
    message: error.message,
  });
});

let shutdownPromise = null;

function closeRedis() {
  shutdownPromise ??= redis.close({
    drain: true,
    timeoutMs: 15_000,
  });

  return shutdownPromise;
}

function beginSignalShutdown(signal) {
  void closeRedis().catch((error) => {
    console.error(
      `Redis shutdown after ${signal} failed:`,
      error,
    );
  });
}

process.once('SIGTERM', () => {
  beginSignalShutdown('SIGTERM');
});

process.once('SIGINT', () => {
  beginSignalShutdown('SIGINT');
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await redis.set(
    'recipe:service:state',
    'ready',
  );

  // Application work runs here.
} finally {
  await closeRedis();
}
```

A graceful `close()` currently performs staged cleanup including:

```txt
stop Stream consumers
attempt main-command drain
close Pub/Sub
close role pools
close tracking cache
close Function manager
close JSON stringify workers
close dedicated publisher
close main Redis connection
```

## **10.3 Shutdown limitations**

* `close()` does not send Redis `QUIT`.
* `quit()` sends `QUIT` only when the main connection is ready, then runs `close()`.
* One `timeoutMs` value is reused by several stages; it is not one global wall-clock deadline.
* Caller-owned manual duplicates are not closed by the parent.
* Caller-owned lock leases are not released automatically.
* Hard `disconnect()` and `destroy()` do not stop Stream consumer controllers.
* A terminated client does not reconstruct all removed managers and connections when `connect()` is called again. Use a new client for a fresh complete lifecycle.

---

# **11. Production Recipe Checklist**

Before adapting any recipe, confirm these deployment decisions:

| Decision             | Questions to answer                                                                     |
| -------------------- | --------------------------------------------------------------------------------------- |
| Connection lifecycle | Is the client explicitly connected, and is one awaited shutdown owner defined?          |
| Reply shape          | Does the application correctly handle Buffer bulk replies and nulls?                    |
| Timeout policy       | Can the command safely be retried when `error.ambiguous` is true?                       |
| Pipeline size        | Is the pipeline bounded at the application layer?                                       |
| Blocking operations  | Should the command use a dedicated role client?                                         |
| Transactions         | Are all handler-side effects safe to repeat after a WATCH abort?                        |
| Publishing           | Is a Redis reply required, or is local fire-and-forget admission sufficient?            |
| Pub/Sub              | Does the application await handle readiness and separately track handler completion?    |
| Workers              | Is synchronous fallback acceptable, or should `overflow: 'reject'` be used?             |
| Caching              | Is server-assisted invalidation configured, and are same-client writes handled?         |
| Streams              | Is handler idempotency sufficient for possible redelivery?                              |
| Locks                | Is the returned fence validated by the protected resource?                              |
| Observability        | Are contexts, error messages, metric labels, and snapshots safe to expose?              |
| Cleanup              | Are subscriptions, consumers, leases, duplicates, locks, sockets, and workers released? |

Reply: “Begin Chapter 18” to continue.
