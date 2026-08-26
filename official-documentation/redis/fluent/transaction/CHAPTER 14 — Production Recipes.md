# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 14 — Production Recipes**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/config/options.js`, `src/redis/utils/crc16.js`, `src/redis/pool/ConnectionPool.js`
> Source status: Current source verified for this chapter. 

This chapter provides source-valid recipes for constructing, inspecting, executing, retrying, and cleaning up `TransactionChain` instances.

The networked examples use repository-relative imports because package-entrypoint reachability is not part of this documentation baseline. The current client source proves that `RawNodeRedis.multi()`, `transaction()`, `tx()`, and `withTransaction()` integrate with `TransactionChain`. 

---

# **1. Recipe Conventions**

Unless a recipe says otherwise, it assumes:

| Requirement           | Assumption                                          |
| --------------------- | --------------------------------------------------- |
| Runtime               | Node.js ESM                                         |
| Redis server          | Reachable at `127.0.0.1:6379`                       |
| Authentication        | Not required by the shown server                    |
| Parser behavior       | Bulk-string replies can be Buffers                  |
| Package import        | Repository-relative source import                   |
| Error handling        | A client `error` listener is installed              |
| Transaction cleanup   | `await tx.dispose()` is retained in `finally`       |
| Client cleanup        | `await redis.close({ drain: true })`                |
| Cluster-safe examples | Related keys use one Redis Cluster hash tag         |
| Redis replies         | Labeled as external Redis behavior where applicable |

> **Cleanup rule**
>
> `exec()` and `discard()` release a lease on their normal main paths, but `dispose()` remains the final cleanup boundary for preflight failures, abandoned transactions, control failures, and other early exits.

---

# **2. Recipe Index**

| Recipe | Primary APIs                                      |                                  Redis I/O |
| -----: | ------------------------------------------------- | -----------------------------------------: |
|      1 | `multi()`, typed helpers, `exec()`                |                                        Yes |
|      2 | Dynamic Proxy commands                            |                                        Yes |
|      3 | `raw()`, `add()`                                  |                                        Yes |
|      4 | `hset()` structured forms                         |                                        Yes |
|      5 | `xadd()` structured forms                         |                                        Yes |
|      6 | `watchNow()` optimistic update                    |                                        Yes |
|      7 | Detect `EXEC === null`                            |                           Yes, two clients |
|      8 | Detailed execution results                        |                                        Yes |
|      9 | `key()`, `keys`, `slotInfo()`, `assertSameSlot()` |                                         No |
|     10 | Isolated transaction-role lease                   |                                        Yes |
|     11 | `timeoutMs`, `AbortSignal`                        | Deterministic compatible-client simulation |
|     12 | `discard()` before execution                      |                         WATCH/UNWATCH only |
|     13 | `Symbol.asyncDispose`, `await using`              |                                        Yes |
|     14 | `retryOnAbort()`                                  |                           Yes, two clients |
|     15 | `withTransaction()`                               |                           Yes, two clients |
|     16 | `preview()` and redaction                         |                                         No |

---

# **3. Recipe 1 — Basic `MULTI`/`EXEC` Transaction**

## **Scenario**

Update several related keys and read one of them in the same Redis transaction.

## **Prerequisites**

* A reachable Redis server.
* The keys use the same `{basic}` hash tag.
* The `enterprise` profile is used so transaction role pools are enabled by current client configuration.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const statusKey = 'recipe:{basic}:status';
const versionKey = 'recipe:{basic}:version';

await redis.sendCommand([
  'DEL',
  statusKey,
  versionKey,
]);

const tx = redis.multi();

try {
  tx
    .set(statusKey, 'ready')
    .incr(versionKey)
    .get(statusKey);

  const results = await tx.exec();

  if (results === null) {
    console.log('Transaction was aborted.');
  } else {
    const [
      setReply,
      version,
      rawStatus,
    ] = results;

    const status = Buffer.isBuffer(rawStatus)
      ? rawStatus.toString('utf8')
      : rawStatus;

    console.log({
      setReply,
      version,
      status,
    });
  }
} finally {
  await tx.dispose();

  await redis.sendCommand([
    'DEL',
    statusKey,
    versionKey,
  ]).catch(() => {});

  await redis.close({
    drain: true,
  });
}
```

## **Command and result contract**

| Aspect                     | Behavior                                                                 |
| -------------------------- | ------------------------------------------------------------------------ |
| RawNode Redis sends        | `MULTI`, `SET`, `INCR`, `GET`, `EXEC`                                    |
| Redis normally replies     | ⚠️ `OK`, three `QUEUED` replies, then an `EXEC` result array             |
| `TransactionChain` returns | The final `EXEC` result array                                            |
| Typical result             | `['OK', 1, Buffer.from('ready')]`                                        |
| Transaction cleanup        | `exec()` normally releases its lease; `dispose()` covers remaining paths |
| Data cleanup               | The example deletes both keys before closing                             |

## **Limitations**

* A non-null result array can still contain Redis Error objects.
* The transaction does not provide SQL-style rollback.
* No optimistic locking is used in this recipe.
* `EXEC === null` is not normally expected without `WATCH`, but the code handles it defensively.

---

# **4. Recipe 2 — Dynamic Proxy Command Chain**

## **Scenario**

Use Redis commands for which `TransactionChain` has no dedicated typed helper.

Unknown string properties become uppercase command builders.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const scoresKey = 'recipe:{scores}:members';

await redis.sendCommand([
  'DEL',
  scoresKey,
]);

const tx = redis.multi();

try {
  tx
    .zadd(scoresKey, 100, 'alice')
    .zadd(scoresKey, 125, 'bob')
    .zrange(scoresKey, 0, -1, 'WITHSCORES');

  console.log(tx.commands());
  // [
  //   ['ZADD', scoresKey, 100, 'alice'],
  //   ['ZADD', scoresKey, 125, 'bob'],
  //   ['ZRANGE', scoresKey, 0, -1, 'WITHSCORES']
  // ]

  const results = await tx.exec();

  if (results === null) {
    console.log('Transaction aborted.');
  } else {
    const members = Array.isArray(results[2])
      ? results[2].map((value) => (
          Buffer.isBuffer(value)
            ? value.toString('utf8')
            : value
        ))
      : results[2];

    console.log({
      firstZadd: results[0],
      secondZadd: results[1],
      members,
    });
  }
} finally {
  await tx.dispose();
  await redis.sendCommand(['DEL', scoresKey]).catch(() => {});
  await redis.close({ drain: true });
}
```

## **Command and result contract**

| Aspect                     | Behavior                                                  |
| -------------------------- | --------------------------------------------------------- |
| Dynamic properties read    | `zadd`, `zrange`                                          |
| Locally queued names       | `ZADD`, `ZADD`, `ZRANGE`                                  |
| RawNode Redis sends        | `MULTI`, both `ZADD` commands, `ZRANGE`, `EXEC`           |
| Redis normally returns     | Integer `ZADD` results and a range result array           |
| `TransactionChain` returns | Final `EXEC` array                                        |
| Cleanup                    | Explicit transaction disposal, key deletion, client close |

## **Limitations**

* Dynamic property creation does not prove that a Redis command exists.
* Command arity and argument validity are not checked during capture.
* An existing JavaScript member name takes precedence over dynamic command generation.
* Use `command()` or `raw()` when a Redis command name collides with an existing transaction property.

---

# **5. Recipe 3 — Explicit Raw Command Arrays**

## **Scenario**

Capture commands that already exist as complete arrays.

`raw()` and `add()` normalize the command name and create a shallow outer-array copy.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const nameKey = 'recipe:{raw}:name';
const stateKey = 'recipe:{raw}:state';

await redis.sendCommand([
  'DEL',
  nameKey,
  stateKey,
]);

const msetCommand = [
  'mset',
  nameKey,
  'Ada',
  stateKey,
  'active',
];

const tx = redis.multi();

try {
  tx
    .raw(msetCommand)
    .add([
      'MGET',
      nameKey,
      stateKey,
    ]);

  // The queued command has its own outer array.
  msetCommand[0] = 'GET';

  console.log(tx.commands()[0][0]);
  // 'MSET'

  const results = await tx.exec();

  if (results !== null) {
    const values = Array.isArray(results[1])
      ? results[1].map((value) => (
          Buffer.isBuffer(value)
            ? value.toString('utf8')
            : value
        ))
      : results[1];

    console.log({
      msetReply: results[0],
      values,
    });
  }
} finally {
  await tx.dispose();

  await redis.sendCommand([
    'DEL',
    nameKey,
    stateKey,
  ]).catch(() => {});

  await redis.close({
    drain: true,
  });
}
```

## **Command and result contract**

| Aspect                     | Behavior                                                          |
| -------------------------- | ----------------------------------------------------------------- |
| Local capture              | `raw(['mset', ...])` becomes `['MSET', ...]`                      |
| Alias                      | `add(command)` delegates to `raw(command)`                        |
| RawNode Redis sends        | `MULTI`, `MSET`, `MGET`, `EXEC`                                   |
| Redis normally returns     | `OK` and an array containing both values                          |
| `TransactionChain` returns | Final result array                                                |
| Copy boundary              | Outer command array copied; nested/reference values remain shared |

## **Limitations**

* `raw()` and `add()` do not emit `transaction:queued`.
* Buffers and objects inside the input array are not deep-copied.
* The complete command is not validated against Redis metadata during capture.
* Both keys must remain compatible with the transaction’s slot policy.

---

# **6. Recipe 4 — Typed `HSET` Helper**

## **Scenario**

Queue hash fields using object, `Map`, and flat-array forms.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const profileKey = 'recipe:{hash}:profile';

await redis.sendCommand([
  'DEL',
  profileKey,
]);

const tx = redis.multi();

try {
  tx
    .hset(profileKey, {
      name: 'Ada',
      role: 'architect',
    })
    .hset(
      profileKey,
      new Map([
        ['region', 'us-east'],
        ['tier', 'primary'],
      ]),
    )
    .hset(
      profileKey,
      [
        'language',
        'JavaScript',
        'runtime',
        'Node.js',
      ],
    )
    .hgetall(profileKey);

  const results = await tx.exec();

  if (results !== null) {
    const rawHash = results[3];

    const hashItems = Array.isArray(rawHash)
      ? rawHash.map((value) => (
          Buffer.isBuffer(value)
            ? value.toString('utf8')
            : value
        ))
      : rawHash;

    console.log({
      firstHset: results[0],
      secondHset: results[1],
      thirdHset: results[2],
      hashItems,
    });
  }
} finally {
  await tx.dispose();
  await redis.sendCommand(['DEL', profileKey]).catch(() => {});
  await redis.close({ drain: true });
}
```

## **Command and result contract**

| Aspect                     | Behavior                                                     |
| -------------------------- | ------------------------------------------------------------ |
| Object form                | Flattened through own enumerable string-keyed entries        |
| `Map` form                 | Flattened in Map iteration order                             |
| Flat-array form            | Must contain an even number of items                         |
| RawNode Redis sends        | Three `HSET` commands, `HGETALL`, enclosed by `MULTI`/`EXEC` |
| Redis normally returns     | Integer field-addition counts and an alternating hash result |
| `TransactionChain` returns | Final result array                                           |

## **Limitations**

* `HSET` pair arrays are not specially supported; use a flat array or `Map`.
* An odd flat array throws `TX_INVALID_COMMAND` synchronously.
* Structured values are flattened but not deeply copied.
* The order returned by Redis for `HGETALL` should not be treated as an application ordering contract.

---

# **7. Recipe 5 — Typed `XADD` Helper**

## **Scenario**

Append stream entries from an object and from `[field, value]` pairs.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const streamKey = 'recipe:{stream}:events';

await redis.sendCommand([
  'DEL',
  streamKey,
]);

const tx = redis.multi();

try {
  tx
    .xadd(streamKey, '*', {
      type: 'created',
      actor: 'system',
    })
    .xadd(streamKey, '*', [
      ['type', 'updated'],
      ['field', 'status'],
    ])
    .xlen(streamKey);

  const results = await tx.exec();

  if (results !== null) {
    const firstId = Buffer.isBuffer(results[0])
      ? results[0].toString('utf8')
      : results[0];

    const secondId = Buffer.isBuffer(results[1])
      ? results[1].toString('utf8')
      : results[1];

    console.log({
      firstId,
      secondId,
      streamLength: results[2],
    });
  }
} finally {
  await tx.dispose();
  await redis.sendCommand(['DEL', streamKey]).catch(() => {});
  await redis.close({ drain: true });
}
```

## **Command and result contract**

| Aspect                 | Behavior                                                |
| ---------------------- | ------------------------------------------------------- |
| Object input           | Flattened through `Object.entries()`                    |
| Pair-array input       | Every item must be exactly `[field, value]`             |
| RawNode Redis sends    | Two `XADD` commands, `XLEN`, enclosed by `MULTI`/`EXEC` |
| Redis normally returns | Two generated stream IDs and an integer length          |
| Bulk-string handling   | Stream IDs can be Buffers under current parser defaults |
| Cleanup                | Deletes the stream key and closes the client            |

## **Limitations**

* The helper’s second argument is always the stream ID.
* There is no `xadd(stream, data)` overload.
* Advanced `XADD` options that precede the ID require `raw()` or `command()`.
* Empty field data is accepted locally even though Redis controls whether the resulting command is valid.

---

# **8. Recipe 6 — WATCH-Based Optimistic Update**

## **Scenario**

Read a counter only after `WATCH` is acknowledged, then conditionally write a new value.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const key = 'recipe:{optimistic}:counter';

await redis.sendCommand([
  'SET',
  key,
  '0',
]);

const tx = redis.multi();

try {
  await tx.watchNow(key);

  const rawCurrent = await redis.sendCommand([
    'GET',
    key,
  ]);

  const currentText = Buffer.isBuffer(rawCurrent)
    ? rawCurrent.toString('utf8')
    : rawCurrent;

  const current = currentText == null
    ? 0
    : Number(currentText);

  tx.set(
    key,
    String(current + 1),
  );

  const results = await tx.exec();

  if (results === null) {
    console.log('Concurrent modification detected.');
  } else {
    console.log('Committed:', results);
  }
} finally {
  await tx.dispose();
  await redis.sendCommand(['DEL', key]).catch(() => {});
  await redis.close({ drain: true });
}
```

## **Command and result contract**

| Layer                      | Behavior                                                                 |
| -------------------------- | ------------------------------------------------------------------------ |
| RawNode Redis sends        | `WATCH key`; direct `GET`; then `MULTI`, `SET`, `EXEC`                   |
| Redis normally replies     | ⚠️ `OK` for WATCH, current value for GET, then an `EXEC` array or `null` |
| `TransactionChain` exposes | Final `EXEC` array or `null`                                             |
| State on commit            | `executed`, `isAborted() === false`                                      |
| State on conflict          | `executed`, `isAborted() === true`                                       |
| Cleanup                    | `dispose()` covers any uncompleted watch or retained lease               |

## **Limitations**

* `WATCH` is optimistic conflict detection, not a mutex.
* The direct read is outside the queued transaction.
* Another client can write between the read and `EXEC`.
* No automatic retry occurs.
* Application computation must be safe to repeat when retrying.

---

# **9. Recipe 7 — Force and Detect `EXEC === null`**

## **Scenario**

Use a second client to modify a watched key before `EXEC`, producing a deterministic optimistic-lock conflict.

```js
import { RawNodeRedis } from './src/redis/client.js';

const connection = {
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
};

const redis = new RawNodeRedis(connection);
const contender = new RawNodeRedis(connection);

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

contender.on('error', (error) => {
  console.error('Contender error:', error);
});

await Promise.all([
  redis.connectAsync(),
  contender.connectAsync(),
]);

const key = 'recipe:{abort}:counter';

await redis.sendCommand([
  'SET',
  key,
  '0',
]);

const tx = redis.multi();

try {
  await tx.watchNow(key);

  tx.incr(key);

  // Invalidates the optimistic condition before tx reaches EXEC.
  await contender.sendCommand([
    'INCR',
    key,
  ]);

  const results = await tx.exec();

  console.log({
    results,
    state: tx.state(),
    executed: tx.isExecuted(),
    aborted: tx.isAborted(),
    lastResult: tx.lastResult(),
  });

  // Normal conflict shape:
  // {
  //   results: null,
  //   state: 'executed',
  //   executed: true,
  //   aborted: true,
  //   lastResult: null
  // }
} finally {
  await tx.dispose();

  await redis.sendCommand([
    'DEL',
    key,
  ]).catch(() => {});

  await Promise.all([
    redis.close({ drain: true }),
    contender.close({ drain: true }),
  ]);
}
```

## **Command and result contract**

| Aspect                 | Behavior                                  |
| ---------------------- | ----------------------------------------- |
| Transaction connection | `WATCH key`, then `MULTI`, `INCR`, `EXEC` |
| Contender connection   | `INCR key` after WATCH but before EXEC    |
| Redis normally returns | ⚠️ `null` from `EXEC`                     |
| JavaScript Promise     | Fulfilled, not rejected                   |
| Transaction state      | `'executed'`                              |
| Abort flag             | `true`                                    |
| Last error             | Normally remains `null`                   |

## **Limitations**

* A null `EXEC` result is not a transport failure.
* The transaction cannot call `exec()` again without a new/reset lifecycle.
* Redis clears server-side watched state during the completed `EXEC` attempt.
* Application code decides whether another attempt is appropriate.

---

# **10. Recipe 8 — Detailed Result Mode**

## **Scenario**

Inspect the `MULTI` acknowledgement, immediate queued-command replies, final results, command copies, slots, and duration.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const key = 'recipe:{detail}:version';

await redis.sendCommand([
  'DEL',
  key,
]);

const tx = redis.multi({
  detailed: true,
});

try {
  tx
    .set(key, '1')
    .incr(key)
    .get(key);

  const detail = await tx.exec();

  const readableResults = Array.isArray(detail.results)
    ? detail.results.map((value) => (
        Buffer.isBuffer(value)
          ? value.toString('utf8')
          : value
      ))
    : detail.results;

  console.log({
    ok: detail.ok,
    aborted: detail.aborted,
    transactionId: detail.transactionId,
    state: detail.state,
    multi: detail.multi,
    queued: detail.queued,
    results: readableResults,
    commands: detail.commands,
    watchedKeysCount: detail.watchedKeysCount,
    keySlots: detail.keySlots,
    durationMs: detail.durationMs,
  });

  console.log(
    tx.lastResult() === detail.results,
  );
  // true
} finally {
  await tx.dispose();
  await redis.sendCommand(['DEL', key]).catch(() => {});
  await redis.close({ drain: true });
}
```

## **Detailed return shape**

```js
{
  ok,
  aborted,
  transactionId,
  state,
  multi,
  queued,
  results,
  commands,
  watchedKeysCount,
  keySlots,
  durationMs,
}
```

| Field      | Meaning                                                  |
| ---------- | -------------------------------------------------------- |
| `multi`    | Reply associated with `MULTI`                            |
| `queued`   | Immediate replies associated with commands before `EXEC` |
| `results`  | Final `EXEC` reply                                       |
| `commands` | Shallow command-array copies                             |
| `ok`       | `true` when `results !== null`                           |
| `aborted`  | `true` only when `results === null`                      |

## **Limitations**

* `ok: true` does not prove every result element succeeded.
* `results` can contain Redis Error objects.
* `commands` is not redacted.
* `durationMs` excludes preflight validation and lease release.
* `lastResult()` stores only `detail.results`, not the detailed wrapper.

---

# **11. Recipe 9 — Explicit Key Hints and Cluster Hash Tags**

## **Scenario**

Prepare and validate a same-slot transaction plan without contacting Redis.

This is useful before handing the transaction to a Cluster-capable client.

```js
import {
  TransactionChain,
  TransactionChainError,
} from './src/redis/skins/fluent/transaction.js';

const noIoClient = {
  sendCommand() {
    throw new Error(
      'No Redis I/O expected in this recipe.',
    );
  },
};

const tx = new TransactionChain(noIoClient, {
  keys: [
    'account:{42}:balance',
  ],
});

try {
  tx
    .key('account:{42}:version')
    .raw([
      'MGET',
      'account:{42}:name',
      'account:{42}:status',
    ]);

  const returned = tx.assertSameSlot();
  const info = tx.slotInfo();

  console.log({
    chainable: returned === tx,
    slot: info.slot,
    keys: info.keys,
    commandCount: info.commandCount,
    watchedKeys: info.watchedKeys,
  });
} finally {
  await tx.dispose();
}

const invalid = new TransactionChain(noIoClient);

try {
  invalid
    .set('account:{1}:status', 'ready')
    .set('account:{2}:status', 'ready');

  invalid.assertSameSlot();
} catch (error) {
  if (
    error instanceof TransactionChainError &&
    error.code === 'TX_CLUSTER_CROSS_SLOT'
  ) {
    console.error({
      expectedSlot: error.detail.expectedSlot,
      actualSlot: error.detail.actualSlot,
      keyIndex: error.detail.keyIndex,
      conflictingKey: error.detail.key,
    });
  } else {
    throw error;
  }
} finally {
  await invalid.dispose();
}
```

## **Local behavior**

| Aspect                     | Behavior                                                   |
| -------------------------- | ---------------------------------------------------------- |
| Redis commands sent        | None                                                       |
| Key inventory              | Constructor hints, `key()` hints, and inferred `MGET` keys |
| Hash tag                   | Every valid key in the first chain uses `{42}`             |
| `assertSameSlot()` success | Returns the transaction Proxy                              |
| `slotInfo()` return        | `{ slot, keys, commandCount, watchedKeys }`                |
| Cross-slot failure         | Synchronous `TX_CLUSTER_CROSS_SLOT`                        |

## **Limitations**

* Local command-key extraction is pragmatic and non-exhaustive.
* Unknown commands default to argument index `1` as a key.
* Explicit hints are additive; they do not suppress inferred keys.
* `slotInfo()` exposes raw key names.
* Local slot agreement does not prove current Cluster topology or server acceptance.

---

# **12. Recipe 10 — Isolated Transaction-Role Connection**

## **Scenario**

Request a transaction-role lease and observe its acquisition and release.

The current enterprise profile enables role pools. The transaction must also enable its event path for client listeners to receive transaction events.

```js
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,

  roles: {
    transaction: {
      min: 0,
      max: 4,
      acquireTimeoutMs: 2_000,
      idleTimeoutMs: 30_000,
      maxWaiters: 256,
    },
  },
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

redis.on(
  'transaction:lease:acquired',
  ({
    transactionId,
    leaseId,
    role,
  }) => {
    console.log('Acquired:', {
      transactionId,
      leaseId,
      role,
    });
  },
);

redis.on(
  'transaction:lease:released',
  ({
    transactionId,
    leaseId,
    destroyed,
  }) => {
    console.log('Released:', {
      transactionId,
      leaseId,
      destroyed,
    });
  },
);

redis.on(
  'transaction:lease:error',
  ({
    transactionId,
    leaseId,
    errorCode,
  }) => {
    console.error('Release error:', {
      transactionId,
      leaseId,
      errorCode,
    });
  },
);

await redis.connectAsync();

const statusKey = 'recipe:{lease}:status';
const versionKey = 'recipe:{lease}:version';

await redis.sendCommand([
  'DEL',
  statusKey,
  versionKey,
]);

const tx = redis.multi({
  isolate: true,
  acquireTimeoutMs: 2_000,
  observable: true,
});

try {
  tx
    .set(statusKey, 'ready')
    .incr(versionKey);

  const results = await tx.exec();

  console.log({
    results,
    transactionPool:
      redis.pressure().pools.transaction,
  });
} finally {
  await tx.dispose();

  await redis.sendCommand([
    'DEL',
    statusKey,
    versionKey,
  ]).catch(() => {});

  await redis.close({
    drain: true,
  });
}
```

## **Lease lifecycle**

```txt
first transaction send
        │
        ▼
acquireRole("transaction", {
  timeoutMs,
  routeKey
})
        │
        ▼
cache lease client
        │
        ├─ MULTI
        ├─ SET
        ├─ INCR
        └─ EXEC
        │
        ▼
release lease in exec() finally
```

| Aspect                  | Behavior                                                           |
| ----------------------- | ------------------------------------------------------------------ |
| Resource creation       | Delegated to the client and its transaction pool                   |
| Commands per lease      | The chain reuses one cached execution client                       |
| Normal release          | Lease returned after execution                                     |
| Error release           | Lease can be marked dirty and destruction requested                |
| `destroyed` event field | Records the requested release mode, not confirmed pool disposition |

## **Limitations**

* `isolate: true` is a request, not an unconditional guarantee.
* The client must implement `acquireRole()`.
* `client.options.roles.enabled` must not be exactly `false`.
* First use can include pool-resource connection latency.
* A long WATCH/read/compute phase can hold one active pool resource.

---

# **13. Recipe 11 — Local Timeout and `AbortSignal`**

## **Scenario**

Demonstrate deterministic `TX_TIMEOUT` and `TX_ABORTED` behavior with a compatible delayed client.

No Redis server is used in this recipe.

```js
import {
  TransactionChain,
  TransactionChainError,
} from './src/redis/skins/fluent/transaction.js';

function createDelayedClient(delayMs = 100) {
  return {
    options: {
      roles: {
        enabled: false,
      },
    },

    sendCommand(args) {
      const name = String(args[0]).toUpperCase();

      return new Promise((resolve) => {
        setTimeout(() => {
          if (name === 'MULTI') {
            resolve('OK');
          } else if (name === 'EXEC') {
            resolve(['OK']);
          } else {
            resolve('QUEUED');
          }
        }, delayMs);
      });
    },
  };
}

const client = createDelayedClient(100);

const timeoutTx = new TransactionChain(client, {
  isolate: false,
});

timeoutTx.set(
  'recipe:{timeout}:value',
  'ready',
);

try {
  await timeoutTx.exec({
    timeoutMs: 10,
  });
} catch (error) {
  if (
    error instanceof TransactionChainError &&
    error.code === 'TX_TIMEOUT'
  ) {
    console.log({
      code: error.code,
      state: timeoutTx.state(),
      lastError: timeoutTx.lastError()?.code,
    });
  } else {
    throw error;
  }
} finally {
  await timeoutTx.dispose();
}

const abortTx = new TransactionChain(client, {
  isolate: false,
});

abortTx.set(
  'recipe:{abort-signal}:value',
  'ready',
);

const controller = new AbortController();

const pending = abortTx.exec({
  signal: controller.signal,
});

setTimeout(() => {
  controller.abort();
}, 10);

try {
  await pending;
} catch (error) {
  if (
    error instanceof TransactionChainError &&
    error.code === 'TX_ABORTED'
  ) {
    console.log({
      code: error.code,
      state: abortTx.state(),
      lastError: abortTx.lastError()?.code,
    });
  } else {
    throw error;
  }
} finally {
  await abortTx.dispose();
}
```

## **Behavior**

| Aspect            | Timeout path           | Abort path             |
| ----------------- | ---------------------- | ---------------------- |
| Local error       | `TX_TIMEOUT`           | `TX_ABORTED`           |
| Promise           | Rejected               | Rejected               |
| State             | `'failed'`             | `'failed'`             |
| Lease dirty flag  | Set internally         | Set internally         |
| Underlying sends  | Continue independently | Continue independently |
| Redis server used | No                     | No                     |

## **Command sequence seen by the compatible client**

```txt
MULTI
SET recipe:{...}:value ready
EXEC
```

All send Promises are created before the local timeout or abort wins its race.

## **Limitations**

* A local timeout or abort does not cancel delegated command work.
* With a real Redis client, delivery or execution may be ambiguous after admission.
* Destructive dirty-lease release reduces unsafe resource reuse; it does not roll back Redis.
* Transaction timeout starts after stored control Promises have settled.

---

# **14. Recipe 12 — Discard Before Execution**

## **Scenario**

Begin a watched transaction, queue a write, then abandon it before `MULTI`.

```js
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const key = 'recipe:{discard}:status';

await redis.sendCommand([
  'DEL',
  key,
]);

const tx = redis.multi();

try {
  await tx.watchNow(key);

  tx.set(
    key,
    'should-not-be-written',
  );

  const discardReply = await tx.discard();

  const current = await redis.sendCommand([
    'GET',
    key,
  ]);

  console.log({
    discardReply,
    state: tx.state(),
    discarded: tx.isDiscarded(),
    commandCount: tx.length,
    current,
  });
} finally {
  await tx.dispose();
  await redis.sendCommand(['DEL', key]).catch(() => {});
  await redis.close({ drain: true });
}
```

## **Command and result contract**

| Layer                  | Behavior                                       |
| ---------------------- | ---------------------------------------------- |
| RawNode Redis sends    | `WATCH key`, then `UNWATCH`                    |
| Commands not sent      | `MULTI`, queued `SET`, `EXEC`, Redis `DISCARD` |
| Redis normally replies | ⚠️ `OK` for WATCH and `OK` for UNWATCH         |
| `discard()` returns    | The `UNWATCH` reply; normally `'OK'`           |
| Local state            | `'discarded'`                                  |
| Local pipeline         | Cleared                                        |
| Watched-key list       | Cleared after successful UNWATCH               |

## **Limitations**

* `discard()` does not send Redis `DISCARD` in the current implementation.
* The queued commands were still local and had not entered `MULTI`.
* The transaction is marked discarded before its control cleanup finishes.
* A cleanup failure rejects with `TX_DISCARD_FAILED` while the chain remains discarded.
* Calling `discard()` again returns the local value `'OK'`.

---

# **15. Recipe 13 — Automatic Disposal with `await using`**

## **Scenario**

Use the module’s asynchronous disposal symbol through explicit resource-management syntax.

## **Runtime prerequisite**

The JavaScript runtime must support:

```txt
Symbol.asyncDispose
await using
```

The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const key = 'recipe:{async-dispose}:status';

async function runTransaction() {
  await using tx = redis.multi();

  tx
    .set(key, 'ready')
    .get(key);

  return tx.exec();
}

try {
  const results = await runTransaction();

  if (results !== null) {
    const value = Buffer.isBuffer(results[1])
      ? results[1].toString('utf8')
      : results[1];

    console.log({
      setReply: results[0],
      value,
    });
  }
} finally {
  await redis.sendCommand(['DEL', key]).catch(() => {});
  await redis.close({ drain: true });
}
```

## **Lifecycle**

```txt
enter runTransaction()
        │
        ▼
construct TransactionChain
        │
        ▼
queue SET and GET
        │
        ▼
exec()
        │
        ▼
leave function scope
        │
        ▼
await tx[Symbol.asyncDispose]()
        │
        ▼
dispose()
```

| Aspect                     | Behavior                                  |
| -------------------------- | ----------------------------------------- |
| RawNode Redis sends        | `MULTI`, `SET`, `GET`, `EXEC`             |
| `runTransaction()` returns | Final `EXEC` result                       |
| Scope cleanup              | `dispose()` is awaited automatically      |
| Error scope exit           | Async disposal still runs                 |
| Client ownership           | The surrounding code still closes `redis` |

## **Limitations**

* `dispose()` is best-effort for cleanup `UNWATCH`.
* Lease release failures are not rethrown by the target’s release helper.
* Disposal does not clear command arrays, results, hints, or preview data.
* On runtimes without explicit resource-management syntax, use manual `try`/`finally`.

Manual equivalent:

```js
const tx = redis.multi();

try {
  tx.set(key, 'ready');
  await tx.exec();
} finally {
  await tx.dispose();
}
```

---

# **16. Recipe 14 — Retry an Optimistic Conflict with `retryOnAbort()`**

## **Scenario**

Force the first attempt to abort, then allow the second attempt to commit.

Every callback invocation rebuilds the complete WATCH/read/build/execute lifecycle.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const connection = {
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
};

const redis = new RawNodeRedis(connection);
const contender = new RawNodeRedis(connection);

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

contender.on('error', (error) => {
  console.error('Contender error:', error);
});

await Promise.all([
  redis.connectAsync(),
  contender.connectAsync(),
]);

const key = 'recipe:{retry-on-abort}:counter';

await redis.sendCommand([
  'SET',
  key,
  '0',
]);

const coordinator = redis.multi();

try {
  const results = await coordinator.retryOnAbort(
    2,
    async (attemptTx, attempt) => {
      await attemptTx.watchNow(key);

      const rawCurrent = await redis.sendCommand([
        'GET',
        key,
      ]);

      const currentText = Buffer.isBuffer(rawCurrent)
        ? rawCurrent.toString('utf8')
        : rawCurrent;

      const current = currentText == null
        ? 0
        : Number(currentText);

      if (attempt === 0) {
        // Force the first WATCH condition to become invalid.
        await contender.sendCommand([
          'INCR',
          key,
        ]);
      }

      attemptTx.set(
        key,
        String(current + 1),
      );

      const execResult = await attemptTx.exec();

      console.log({
        attempt,
        aborted: execResult === null,
      });

      // Exact null requests another attempt.
      return execResult;
    },
  );

  if (results === null) {
    console.log('Every configured attempt conflicted.');
  } else {
    console.log('Committed results:', results);
  }
} finally {
  await coordinator.dispose();

  await redis.sendCommand([
    'DEL',
    key,
  ]).catch(() => {});

  await Promise.all([
    redis.close({ drain: true }),
    contender.close({ drain: true }),
  ]);
}
```

## **Attempt flow**

```txt
attempt 0
  WATCH
  GET
  contender INCR
  MULTI
  SET
  EXEC → null

attempt 1
  WATCH
  GET
  MULTI
  SET
  EXEC → result array
```

| Aspect                     | Behavior                                       |
| -------------------------- | ---------------------------------------------- |
| `retries`                  | `2`, allowing attempts `0`, `1`, and `2`       |
| Actual attempts in example | Normally `0` and `1`                           |
| Retry sentinel             | Exact `null`                                   |
| Later transaction objects  | Created through `clone().reset()`              |
| Successful return          | Raw `lastResult()` from the successful attempt |
| Error behavior             | Callback or execution rejection stops the loop |

## **Limitations**

* `retryOnAbort()` does not automatically call `WATCH`.
* It does not automatically call `exec()`.
* It provides no delay, backoff, or jitter.
* Later attempts do not retain the earlier command queue or active watch.
* The callback must rebuild the full operation.
* External callback side effects can repeat.
* Abandoned attempts are not automatically disposed by the coordinator.

---

# **17. Recipe 15 — Client-Level `withTransaction()`**

## **Scenario**

Let `RawNodeRedis.withTransaction()` create a fresh chain, apply `watchNow()` before the handler, automatically execute queued commands, and retry exact-null results.

The first attempt is deliberately invalidated.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const connection = {
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
};

const redis = new RawNodeRedis(connection);
const contender = new RawNodeRedis(connection);

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

contender.on('error', (error) => {
  console.error('Contender error:', error);
});

await Promise.all([
  redis.connectAsync(),
  contender.connectAsync(),
]);

const key = 'recipe:{with-transaction}:version';

await redis.sendCommand([
  'SET',
  key,
  '0',
]);

try {
  const results = await redis.withTransaction(
    {
      watch: [key],
      retries: 2,
    },
    async ({
      redis: attemptRedis,
      tx,
      attempt,
    }) => {
      const rawVersion = await attemptRedis.sendCommand([
        'GET',
        key,
      ]);

      const versionText = Buffer.isBuffer(rawVersion)
        ? rawVersion.toString('utf8')
        : rawVersion;

      const version = versionText == null
        ? 0
        : Number(versionText);

      if (attempt === 0) {
        await contender.sendCommand([
          'INCR',
          key,
        ]);
      }

      tx.set(
        key,
        String(version + 1),
      );

      console.log('Built attempt:', attempt);

      // No explicit exec().
      // withTransaction() executes this non-empty chain.
    },
  );

  if (results === null) {
    console.log('All attempts conflicted.');
  } else {
    console.log('Committed results:', results);
  }
} finally {
  await redis.sendCommand([
    'DEL',
    key,
  ]).catch(() => {});

  await Promise.all([
    redis.close({ drain: true }),
    contender.close({ drain: true }),
  ]);
}
```

## **Coordinator behavior**

| Stage                        | Behavior                                   |
| ---------------------------- | ------------------------------------------ |
| Attempt construction         | New `TransactionChain` for every attempt   |
| Automatic watch              | `await tx.watchNow(...options.watch)`      |
| Handler                      | Receives `{ redis, tx, attempt }`          |
| Non-empty nonterminal chain  | Automatically passed to `tx.exec(options)` |
| Raw `EXEC === null`          | Starts another attempt when available      |
| Handler or transaction error | Best-effort `dispose()`, then rethrow      |
| Successful return            | The automatic `exec()` return value        |

## **Command sequence**

```txt
attempt 0:
  WATCH
  GET
  contender INCR
  MULTI
  SET
  EXEC → null

attempt 1:
  WATCH
  GET
  MULTI
  SET
  EXEC → result array
```

## **Limitations**

* `watch` must be an array; a scalar value is ignored by the coordinator.
* There is no retry delay or backoff.
* Errors are not retried.
* A non-empty handler return value does not replace automatic execution results.
* Automatic `detailed: true` execution returns a non-null abort wrapper, so strict-null retry stops. Manual detailed execution must map `aborted` back to `null` when retrying.
* The handler can execute several times and must be repeat-safe.

---

# **18. Recipe 16 — Redacted Preview and Audit Metadata**

## **Scenario**

Inspect a transaction before execution without contacting Redis.

The example also demonstrates the limits of the source’s command-specific redaction.

```js
import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

const noIoClient = {
  sendCommand() {
    throw new Error(
      'No Redis I/O expected in this recipe.',
    );
  },
};

const tx = new TransactionChain(noIoClient, {
  redact: true,
  keys: [
    'tenant:{42}:route',
  ],
});

try {
  tx
    .set(
      'tenant:{42}:value',
      'sensitive-value',
      'EX',
      300,
    )
    .hset(
      'tenant:{42}:profile',
      {
        apiKey: 'sensitive-api-key',
        region: 'us-east',
      },
    )
    .raw([
      'EVAL',
      'return ARGV[1]',
      1,
      'tenant:{42}:script',
      'sensitive-lua-argument',
    ]);

  const preview = tx.preview();

  console.log(preview);
  // Important:
  // - SET and HSET values are replaced.
  // - EVAL source becomes "[lua]".
  // - The EVAL ARGV value remains visible.
  // - routeKey remains visible.

  const applicationAuditRecord = {
    transactionId: preview.id,
    state: preview.state,
    commandCount: preview.commandCount,
    watchedKeysCount: preview.watchedKeysCount,
    keySlots: preview.keySlots,

    // Application-level handling because TransactionChain
    // does not redact routeKey.
    routeKey: preview.routeKey === undefined
      ? undefined
      : '[application-redacted]',

    commands: preview.commands,
    redacted: preview.redacted,
  };

  console.log(applicationAuditRecord);
} finally {
  await tx.dispose();
}
```

## **Preview return shape**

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

| Aspect              | Behavior                                               |
| ------------------- | ------------------------------------------------------ |
| Redis commands sent | None                                                   |
| Default redaction   | Enabled unless constructor `redact` is exactly `false` |
| Redacted commands   | `SET`, `MSET`, `MSETNX`, `HSET`, `XADD`, `EVAL`        |
| Watched-key field   | Replaced with one placeholder per watched key          |
| Route key           | Returned raw                                           |
| Command keys        | Returned raw                                           |
| `EVAL` behavior     | Script source redacted; remaining arguments preserved  |
| Cleanup             | No external resource exists in this example            |

## **Limitations**

* `preview()` is not comprehensive secret sanitization.
* Unknown dynamic commands are not redacted.
* Nested objects are not recursively inspected.
* `commands()`, `toPipeline()`, `pipeline`, and detailed execution command copies remain unredacted.
* Slot numbers and key structure can reveal operational relationships.
* `preview({ redact: false })` exposes full queued values.

---

# **19. Recipe Selection Guide**

| Requirement                                    | Recipe |
| ---------------------------------------------- | -----: |
| Execute a normal transaction                   |      1 |
| Use commands without typed helpers             |      2 |
| Queue prebuilt command arrays                  |      3 |
| Flatten hash fields                            |      4 |
| Append stream entries                          |      5 |
| Perform optimistic read-modify-write           |      6 |
| Test conflict handling                         |      7 |
| Inspect pre-EXEC and final replies             |      8 |
| Validate Cluster hash tags locally             |      9 |
| Reserve a transaction-role resource            |     10 |
| Handle timeout or signal cancellation          |     11 |
| Abandon commands before `MULTI`                |     12 |
| Use explicit resource management               |     13 |
| Coordinate callback-driven retries             |     14 |
| Use the client-managed transaction coordinator |     15 |
| Inspect a partially redacted transaction       |     16 |

---

# **20. Production Recipe Invariants**

1. Ordinary command capture remains local until `exec()`.
2. `watchNow()` is used before a read that depends on acknowledged WATCH state.
3. `WATCH` and `UNWATCH` are immediate control operations.
4. `exec()` sends `MULTI`, every queued command, and `EXEC`.
5. Raw execution returns only the final `EXEC` reply.
6. Detailed execution also exposes the `MULTI` and immediate queued-command replies.
7. `EXEC === null` is a fulfilled optimistic-abort result.
8. A non-null result can contain individual Redis Error objects.
9. Redis does not provide SQL-style rollback.
10. Dynamic Proxy commands are not validated during capture.
11. Raw command arrays receive only local shape and name normalization.
12. `HSET` and `XADD` structured inputs are flattened locally.
13. Key hints assist inspection and routing but do not replace inferred keys.
14. Cluster key extraction is pragmatic rather than exhaustive.
15. `isolate: true` depends on client role-pool capability.
16. A timeout or AbortSignal rejection is local and does not cancel admitted Redis work.
17. `discard()` clears the local queue and does not send Redis `DISCARD`.
18. `dispose()` remains necessary for abandoned and early-failure paths.
19. `retryOnAbort()` requires the callback to rebuild and execute every attempt.
20. `withTransaction()` retries only an exact-null coordinator result.
21. Transaction retries do not establish idempotency.
22. Preview redaction is partial and command-specific.
23. Application code must protect raw keys, route keys, command arrays, and results.
24. Every client-owning example closes the client explicitly.

Reply: “Begin Chapter 15” to continue.
