# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 20 — Testing, Contract Verification, and Production Acceptance**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/index.js`, `src/redis/testing/FakeRedisServer.js`, `src/redis/testing/FaultInjector.js`, `tests/unit/command-lifecycle.test.js`, `tests/unit/pubsub-ownership.test.js`, `tests/unit/transaction-affinity.test.js`, `tests/contract/package-surface.test.js`, `tests/contract/bootstrap-config.test.js`, `tests/contract/features-observability-doctor.test.js`, `tools/check-source.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Scope**

This chapter documents how to verify the public and operational contracts of `RawNodeRedis`.

The testing strategy separates four different questions:

```txt
Does the source satisfy package invariants?
    └─► source checks

Does the client preserve its internal command/reply contracts?
    └─► deterministic unit tests

Does the published package surface compose correctly?
    └─► contract tests

Does the configured Redis deployment behave as required?
    └─► live acceptance tests
```

These layers are complementary. A deterministic test server can verify command ordering, timeout tombstones, Pub/Sub ownership, and connection affinity, but it is not a complete Redis implementation. A live Redis test can verify deployment-specific behavior, but it is generally less deterministic for exact timing and injected protocol failures.

> **Scope boundary**
>
> `FakeRedisServer` and `FaultInjector` are package-public testing utilities, not members of `RawNodeRedis`. They are included here only as current-source-supported tools for verifying the client’s observable behavior.

---

# **2. What Problem Does Client Verification Solve?**

## **2.1 Challenge 1 — Asynchronous success can hide transport ambiguity**

A rejected command Promise does not always mean Redis skipped the command.

A timeout can occur:

* Before transport admission.
* While an envelope is offline-queued.
* After admission but before commitment.
* After commitment.
* After every command byte was handed to the socket.

Tests must inspect:

```txt
error.delivery
error.ambiguous
error.retryClass
```

rather than asserting only the error code.

## **2.2 Challenge 2 — RESP push frames and replies share one input stream**

Under RESP3, tracking invalidations and Pub/Sub pushes can arrive between ordinary command replies.

A critical client invariant is:

> A push frame must not consume the next normal command ticket.

This requires a protocol-level test that injects a push before a command reply and then confirms reply alignment remains intact.

## **2.3 Challenge 3 — Caller timeouts must not misroute later replies**

A timed-out committed command remains represented by a tombstone until its late reply is consumed.

Without that behavior:

```txt
late reply for command A
        │
        ▼
incorrectly resolves command B
```

A deterministic delayed-reply test verifies that command B still receives its own reply.

## **2.4 Challenge 4 — Connection-affine operations must remain on one socket**

Transactions require connection affinity across:

```txt
WATCH
MULTI
queued commands
EXEC
```

A result-value test alone does not prove that these commands used one physical Redis connection. A test server that records connection IDs can verify the connection-ownership contract directly.

## **2.5 Challenge 5 — Subscription ownership is local as well as server-side**

Two local subscription handles can subscribe to the same Redis channel.

Unsubscribing one handle must not remove the channel’s remaining local handler. Testing only the first message does not verify this ownership behavior; the test must unsubscribe one handle and publish again.

## **2.6 Challenge 6 — Dedicated publishing changes acknowledgement semantics**

The dedicated publisher can perform bootstrap and then enter reply-suppressed, write-only operation.

Tests must distinguish:

* Publisher readiness.
* Bootstrap ordering.
* Local write acceptance.
* Actual command observation by the test server.
* Absence of a per-publication Redis reply.

## **2.7 Challenge 7 — Cleanup failures can remain invisible until process shutdown**

A test can pass its primary assertion while leaving:

* A Redis socket open.
* A role lease active.
* A subscriber connection active.
* A Stream loop running.
* A JSON worker alive.
* An offline or committed command unresolved.

Every test must own its cleanup path.

---

# **3. Verification Layers**

```txt
┌───────────────────────────────────────────────────────┐
│ 1. Static source and package checks                   │
│    syntax, exports, dependency contract, import scan  │
└──────────────────────────┬────────────────────────────┘
                           │
                           ▼
┌───────────────────────────────────────────────────────┐
│ 2. Deterministic client unit tests                    │
│    fake TCP/RESP server, delays, pushes, connections  │
└──────────────────────────┬────────────────────────────┘
                           │
                           ▼
┌───────────────────────────────────────────────────────┐
│ 3. Package contract tests                             │
│    public specifiers, configuration, feature composition│
└──────────────────────────┬────────────────────────────┘
                           │
                           ▼
┌───────────────────────────────────────────────────────┐
│ 4. Live Redis acceptance tests                        │
│    real server version, ACL, TLS, commands, topology  │
└──────────────────────────┬────────────────────────────┘
                           │
                           ▼
┌───────────────────────────────────────────────────────┐
│ 5. Deployment smoke test and monitored rollout       │
│    application endpoint, credentials, cleanup, health │
└───────────────────────────────────────────────────────┘
```

## **3.1 What each layer proves**

| Layer                   | Can prove                                                                  | Cannot prove alone                   |
| ----------------------- | -------------------------------------------------------------------------- | ------------------------------------ |
| Source check            | Syntax, export targets, dependency declarations, import constraints        | Runtime Redis semantics              |
| Deterministic unit test | Exact command order, connection identity, delayed replies, injected pushes | Full Redis compatibility             |
| Package contract test   | Public import surface and composition                                      | Network deployment correctness       |
| Live Redis acceptance   | Actual server support, authentication, selected commands, real replies     | Every injected race or failure mode  |
| Production smoke test   | Deployed endpoint and credentials work in the target environment           | Long-term reliability or performance |

---

# **4. Current Repository Validation Commands**

The current package metadata defines these scripts:

| Command                 | Current invocation                                          | Purpose established by source                               |
| ----------------------- | ----------------------------------------------------------- | ----------------------------------------------------------- |
| `npm run check`         | `node tools/check-source.js`                                | Run source, package-contract, dependency, and import checks |
| `npm test`              | `node --test tests/unit/*.test.js tests/contract/*.test.js` | Run current unit and contract suites                        |
| `npm run test:unit`     | `node --test tests/unit/*.test.js`                          | Run deterministic unit tests                                |
| `npm run test:contract` | `node --test tests/contract/*.test.js`                      | Run package and feature contract tests                      |
| `npm run check:types`   | `tsc -p tsconfig.types.json`                                | Type-check declarations and type tests                      |
| `npm run doctor`        | `node bin/rawnode-redis.js doctor`                          | Invoke the package doctor command                           |
| `npm run bench`         | `node benchmarks/run.js`                                    | Invoke the current benchmark runner                         |
| `npm run prepack`       | `npm run check && npm test && npm run check:types`          | Run source checks, tests, and type checks before packing    |

> **Tooling boundary**
>
> The package declares no dependencies, optional dependencies, or peer dependencies. The `check:types` script invokes `tsc`, but current package metadata does not declare TypeScript as a package dependency. The release environment must provide the command through its surrounding development toolchain.

`prepack` does not run:

```txt
doctor
bench
```

Those are separate operations.

---

# **5. Source and Package Quality Gate**

`tools/check-source.js` performs several checks before packaging.

## **5.1 JavaScript syntax**

It discovers JavaScript files and runs:

```txt
node --check <file>
```

Checks run with bounded concurrency.

A syntax failure causes the source check to fail.

## **5.2 Zero-dependency package contract**

The checker rejects non-empty:

```txt
dependencies
optionalDependencies
peerDependencies
```

This validates package metadata. It does not prove that every possible runtime path avoids network services or Node.js built-ins.

## **5.3 ESM and Node engine declarations**

The checker requires:

```json
{
  "type": "module",
  "engines": {
    "node": "..."
  }
}
```

Current package metadata declares:

```txt
Node.js >=20.0.0
```

## **5.4 Public export targets**

For every package export, the checker verifies that:

* A runtime import/default target exists.
* A declared type target exists.
* JavaScript export targets can be imported.

This includes the client subpath:

```txt
rawnode-redis/client
```

whose current public surface includes:

```txt
default
RawNodeRedis
RawNodeRedisError
```

## **5.5 Runtime import scan**

The checker allows:

* Relative package imports.
* `node:` built-ins.
* Node built-in module names.
* The package’s own public specifiers.

Other runtime package imports are reported as external dependencies.

## **5.6 Synchronous filesystem scan**

The checker scans runtime source for a defined set of synchronous filesystem API patterns.

This is a source-pattern quality gate. It is not a formal proof that every possible operation in every imported module is asynchronous.

## **5.7 Binary and declaration checks**

The checker verifies:

* Package binaries exist.
* Binaries begin with the Node.js shebang expected by the current source checker.
* Package declaration targets exist.

---

# **6. Current Source-Backed Client Contract Coverage**

The current tests verify these client contracts:

| Contract                                                                                                 | Current test evidence                                  |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Offline `drop-newest` preserves the retained command’s reply alignment                                   | `tests/unit/command-lifecycle.test.js`                 |
| Offline `drop-oldest` rejects the displaced command and preserves the retained command                   | `tests/unit/command-lifecycle.test.js`                 |
| Offline overflow under `error` does not poison an already retained command                               | `tests/unit/command-lifecycle.test.js`                 |
| RESP3 pushes do not consume normal reply tickets                                                         | `tests/unit/command-lifecycle.test.js`                 |
| A timed-out committed command retains a tombstone until its late reply                                   | `tests/unit/command-lifecycle.test.js`                 |
| A subsequent command receives its own reply after an earlier timeout                                     | `tests/unit/command-lifecycle.test.js`                 |
| Fluent pipeline builders are deliberately non-thenable                                                   | `tests/unit/command-lifecycle.test.js`                 |
| Enterprise tombstone pressure can reset the socket and restore future alignment                          | `tests/unit/command-lifecycle.test.js`                 |
| Unsubscribing one handle does not remove another handle on the same channel                              | `tests/unit/pubsub-ownership.test.js`                  |
| Pause, resume, JSON, pattern, and sharded subscription delivery compose                                  | `tests/unit/pubsub-ownership.test.js`                  |
| WATCH, MULTI, queued commands, and EXEC use one transaction connection                                   | `tests/unit/transaction-affinity.test.js`              |
| The transaction connection differs from the shared main connection                                       | `tests/unit/transaction-affinity.test.js`              |
| Failed transaction handlers release or destroy their lease                                               | `tests/unit/transaction-affinity.test.js`              |
| Current package subpaths resolve with their expected public exports                                      | `tests/contract/package-surface.test.js`               |
| Runtime and declaration export targets exist                                                             | `tests/contract/package-surface.test.js`               |
| The topology-neutral factory selects standalone, Cluster, and Sentinel client classes without connecting | `tests/contract/package-surface.test.js`               |
| URL parsing, credential handling, IPv6, database selection, and safe option redaction compose            | `tests/contract/bootstrap-config.test.js`              |
| RESP3 bootstrap ordering includes HELLO authentication, database selection, metadata, and tracking       | `tests/contract/bootstrap-config.test.js`              |
| Dedicated publisher bootstrap precedes `CLIENT REPLY OFF`                                                | `tests/contract/bootstrap-config.test.js`              |
| Generated methods, structured SET options, namespaces, codecs, and scan iterators compose                | `tests/contract/features-observability-doctor.test.js` |
| Tracking-cache concurrent reads are coalesced                                                            | `tests/contract/features-observability-doctor.test.js` |
| RESP3 invalidation removes tracked cache state                                                           | `tests/contract/features-observability-doctor.test.js` |
| Enterprise command policy denies a dangerous command before Redis receives it                            | `tests/contract/features-observability-doctor.test.js` |
| Context, flight recording, metrics, health, and Prometheus output compose                                | `tests/contract/features-observability-doctor.test.js` |

These tests are current-source evidence for those contracts. They are not proof of behavior absent from their assertions.

---

# **7. Deterministic Test Server**

`rawnode-redis/testing` publicly re-exports `FakeRedisServer`.

`FakeRedisServer` is a Node.js TCP test server with a source-defined RESP command decoder and a limited in-memory command implementation.

## **7.1 Public testing surface used by current tests**

| Member                               | Purpose                                        | Returns                      |
| ------------------------------------ | ---------------------------------------------- | ---------------------------- |
| `new FakeRedisServer(options)`       | Create an unbound test server                  | Server instance              |
| `listen(port = 0, host = this.host)` | Open a local TCP server                        | Promise for `{ host, port }` |
| `address()`                          | Return the current endpoint                    | `{ host, port }`             |
| `close()`                            | Destroy accepted sockets and close the server  | Promise                      |
| `onCommand(name, handler)`           | Install a command-specific handler             | Same server                  |
| `delayCommand(name, ms)`             | Delay dispatch of one command name             | Same server                  |
| `broadcastPush(values)`              | Send a RESP3 push to every accepted connection | `undefined`                  |
| `commands`                           | Recorded command entries                       | Array                        |
| `store`                              | In-memory string-value store                   | `Map`                        |
| `hashes`                             | In-memory hash store                           | `Map`                        |

Recorded command entries contain:

```js
{
  connectionId,
  command,
  args,
  at,
}
```

This enables tests that verify:

* Command ordering.
* Physical connection affinity.
* Bootstrap ordering.
* Whether a locally denied command reached the server.
* Which connection carried a publisher command.

## **7.2 Custom command handler context**

A custom handler receives:

```js
{
  args,
  command,
  socket,
  state,
  server,
}
```

The handler can:

* Return a source-supported encoded response.
* Return an ordinary value that the fake server can encode.
* Write a push frame before returning a reply.
* Destroy the socket.
* Delay or reject the operation.

## **7.3 Fake server limitations**

`FakeRedisServer` is not a complete Redis server.

Its current command implementation is intentionally limited and includes simplified or canned behavior for several command groups.

It must not be used to prove:

* Full Redis command compatibility.
* Real Redis persistence.
* Replication behavior.
* Cluster slot ownership.
* Sentinel failover.
* Redis ACL enforcement.
* TLS certificate behavior.
* Script or Function execution semantics.
* Actual Redis memory, eviction, or latency behavior.
* Production throughput.

Use it for client protocol and lifecycle contracts.

Use a real Redis deployment for Redis server behavior.

---

# **8. Source-Valid Deterministic Client Test Suite**

The following test file uses the package-public client and testing subpaths.

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RawNodeRedis,
} from 'rawnode-redis/client';

import {
  FakeRedisServer,
  encodePush,
  encodeSimple,
} from 'rawnode-redis/testing';

async function createHarness(
  t,
  {
    connect = true,
    options = {},
    configureServer,
  } = {},
) {
  const server = new FakeRedisServer();

  await server.listen();

  configureServer?.(server);

  const client = new RawNodeRedis({
    ...server.address(),

    autoConnect: false,
    lazyConnect: true,

    reconnectJitter: false,
    retryStrategy: () => null,
    connectTimeout: 1_000,

    bootstrap: {
      setInfo: false,
    },

    publisher: {
      enabled: false,
    },

    ...options,
  });

  // Capture or ignore expected connection-level test errors deliberately.
  client.on('error', () => {});

  t.after(async () => {
    await client.close({
      drain: false,
      timeoutMs: 500,
    }).catch(() => {});

    await server.close();
  });

  if (connect) {
    await client.connectAsync({
      timeoutMs: 1_000,
    });
  }

  return {
    server,
    client,
  };
}

test(
  'offline drop-newest preserves the retained command',
  async (t) => {
    const {
      client,
    } = await createHarness(t, {
      connect: false,

      options: {
        maxOfflineQueue: 1,
        offlineQueueStrategy: 'drop-newest',
      },
    });

    const retained = client.sendCommand([
      'PING',
    ]);

    const dropped = client.sendCommand([
      'ECHO',
      'second',
    ]);

    await assert.rejects(
      dropped,
      (error) => (
        error.code ===
        'REDIS_OFFLINE_QUEUE_DROPPED'
      ),
    );

    await client.connectAsync({
      timeoutMs: 1_000,
    });

    assert.equal(
      await retained,
      'PONG',
    );

    assert.equal(
      client.snapshot().pending,
      0,
    );
  },
);

test(
  'RESP3 push does not consume the PING ticket',
  async (t) => {
    const invalidations = [];

    const {
      client,
    } = await createHarness(t, {
      options: {
        protocol: 3,

        tracking: {
          enabled: false,
        },

        parserOptions: {
          mapsAsObjects: true,
        },
      },

      configureServer(server) {
        server.onCommand(
          'PING',
          ({
            socket,
          }) => {
            socket.write(
              encodePush([
                'invalidate',
                [
                  'cache:key',
                ],
              ]),
            );

            return encodeSimple(
              'PONG',
            );
          },
        );
      },
    });

    client.on(
      'tracking:invalidate',
      ({
        keys,
      }) => {
        invalidations.push(keys);
      },
    );

    assert.equal(
      await client.sendCommand([
        'PING',
      ]),
      'PONG',
    );

    assert.equal(
      invalidations.length,
      1,
    );

    assert.equal(
      client.snapshot().pending,
      0,
    );
  },
);

test(
  'a timed-out reply cannot resolve the next command',
  async (t) => {
    const {
      client,
    } = await createHarness(t, {
      configureServer(server) {
        server.delayCommand(
          'ECHO',
          40,
        );
      },
    });

    const timedOut =
      client.sendCommand(
        [
          'ECHO',
          'late',
        ],
        {
          timeoutMs: 5,
        },
      );

    const next =
      client.sendCommand(
        [
          'PING',
        ],
        {
          timeoutMs: 500,
        },
      );

    await assert.rejects(
      timedOut,
      (error) => (
        error.code ===
        'REDIS_COMMAND_TIMEOUT'
      ),
    );

    assert.equal(
      await next,
      'PONG',
    );

    assert.equal(
      client.metrics().lateReplies,
      1,
    );

    assert.equal(
      client.snapshot().pending,
      0,
    );
  },
);

test(
  'pipeline builder is fluent and non-thenable',
  async (t) => {
    const {
      client,
    } = await createHarness(t);

    const pipeline =
      client.pipeline();

    assert.equal(
      pipeline.then,
      undefined,
    );

    assert.equal(
      await pipeline,
      pipeline,
    );

    const result = await pipeline
      .set(
        'pipeline:key',
        'value',
      )
      .get(
        'pipeline:key',
      )
      .exec({
        timeoutMs: 1_000,
      });

    assert.equal(
      result[0],
      'OK',
    );

    assert.equal(
      result[1].toString('utf8'),
      'value',
    );

    assert.equal(
      client.snapshot().pending,
      0,
    );
  },
);
```

## **8.1 What these tests verify**

| Test            | Verified client contract                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------- |
| Offline drop    | Offline overflow affects the intended envelope without corrupting later reply ownership        |
| Push injection  | Demultiplexed push frames do not shift a normal ticket                                         |
| Delayed reply   | Timeout tombstones preserve FIFO alignment                                                     |
| Fluent pipeline | Builder Proxy is non-thenable, executes captured commands, and clears reply ownership normally |

## **8.2 What these tests do not verify**

They do not establish:

* Real Redis latency.
* Real Redis server command semantics beyond the fake server’s subset.
* Authentication against an actual ACL configuration.
* TLS certificate validation.
* Redis persistence or failover.
* Production performance.

---

# **9. Testing Pub/Sub Handle Ownership**

A subscription test should verify local ownership—not merely that one message was received.

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RawNodeRedis,
} from 'rawnode-redis/client';

import {
  FakeRedisServer,
} from 'rawnode-redis/testing';

function waitForMessage(register, timeoutMs = 1_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `Message was not received within ${timeoutMs}ms.`,
        ),
      );
    }, timeoutMs);

    timer.unref?.();

    register((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

test(
  'unsubscribing one handle preserves another handle',
  async (t) => {
    const server =
      new FakeRedisServer();

    await server.listen();

    const client =
      new RawNodeRedis({
        ...server.address(),

        autoConnect: false,
        lazyConnect: true,

        bootstrap: {
          setInfo: false,
        },

        pubsub: {
          returnBuffers: false,
          maxHandlerConcurrency: 2,
          maxBacklog: 4,
        },
      });

    client.on(
      'error',
      () => {},
    );

    t.after(async () => {
      await client.close({
        drain: false,
      }).catch(() => {});

      await server.close();
    });

    await client.connectAsync();

    const firstMessages = [];
    const secondMessages = [];

    let resolveFirst;
    let resolveSecondFirst;
    let resolveSecondSecond;

    const firstSeen =
      waitForMessage((resolve) => {
        resolveFirst = resolve;
      });

    const secondFirstSeen =
      waitForMessage((resolve) => {
        resolveSecondFirst = resolve;
      });

    const secondSecondSeen =
      waitForMessage((resolve) => {
        resolveSecondSecond = resolve;
      });

    const first =
      client.subscribe(
        'orders',
        (payload) => {
          firstMessages.push(
            String(payload),
          );

          resolveFirst?.(
            payload,
          );

          resolveFirst = null;
        },
      );

    const second =
      client.subscribe(
        'orders',
        (payload) => {
          secondMessages.push(
            String(payload),
          );

          if (
            secondMessages.length === 1
          ) {
            resolveSecondFirst?.(
              payload,
            );

            resolveSecondFirst = null;
          } else {
            resolveSecondSecond?.(
              payload,
            );

            resolveSecondSecond = null;
          }
        },
      );

    first.on(
      'error',
      () => {},
    );

    second.on(
      'error',
      () => {},
    );

    await Promise.all([
      first.ready(),
      second.ready(),
    ]);

    await client.publish(
      'orders',
      'one',
    );

    await Promise.all([
      firstSeen,
      secondFirstSeen,
    ]);

    await first.unsubscribe();

    assert.equal(
      client.pubsub.activeChannels.has(
        'orders',
      ),
      true,
    );

    await client.publish(
      'orders',
      'two',
    );

    await secondSecondSeen;

    assert.deepEqual(
      firstMessages,
      [
        'one',
      ],
    );

    assert.deepEqual(
      secondMessages,
      [
        'one',
        'two',
      ],
    );

    await second.unsubscribe();

    assert.equal(
      client.pubsub.activeChannels.has(
        'orders',
      ),
      false,
    );
  },
);
```

## **9.1 Required assertions**

A complete ownership test verifies:

1. Both handles reach readiness.
2. Both handlers receive the first message.
3. One handle unsubscribes.
4. The Redis channel remains locally active.
5. Only the remaining handler receives the second message.
6. The final unsubscribe removes the channel.

> **Handler-completion boundary**
>
> `publish()` completion does not prove that local subscription handlers have completed. Tests must await handler-owned Promises or another explicit completion signal.

---

# **10. Testing Transaction Connection Affinity**

The current enterprise transaction path can acquire an exclusive transaction-role client.

A deterministic test can prove physical connection affinity by inspecting the fake server’s recorded connection IDs.

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RawNodeRedis,
} from 'rawnode-redis/client';

import {
  FakeRedisServer,
} from 'rawnode-redis/testing';

test(
  'transaction-scoped commands use one exclusive connection',
  async (t) => {
    const server =
      new FakeRedisServer();

    await server.listen();

    const client =
      new RawNodeRedis({
        ...server.address(),

        profile: 'enterprise',

        autoConnect: false,
        lazyConnect: true,

        bootstrap: {
          setInfo: false,
        },
      });

    client.on(
      'error',
      () => {},
    );

    t.after(async () => {
      await client.close({
        drain: false,
      }).catch(() => {});

      await server.close();
    });

    await client.connectAsync();

    await client.sendCommand([
      'PING',
    ]);

    const mainConnectionId =
      server.commands.find(
        (entry) => (
          entry.command === 'PING'
        ),
      ).connectionId;

    const transaction =
      client.multi();

    await transaction.watchNow(
      'account:{42}',
    );

    transaction
      .set(
        'account:{42}',
        'ready',
      )
      .get(
        'account:{42}',
      );

    const result =
      await transaction.exec();

    assert.deepEqual(
      result.map((value) => (
        Buffer.isBuffer(value)
          ? value.toString('utf8')
          : value
      )),
      [
        'OK',
        'ready',
      ],
    );

    const transactionCommands =
      new Set([
        'WATCH',
        'MULTI',
        'SET',
        'GET',
        'EXEC',
      ]);

    const records =
      server.commands.filter(
        (entry) => (
          transactionCommands.has(
            entry.command,
          )
        ),
      );

    const connectionIds =
      new Set(
        records.map(
          (entry) => (
            entry.connectionId
          ),
        ),
      );

    assert.equal(
      connectionIds.size,
      1,
    );

    assert.notEqual(
      [...connectionIds][0],
      mainConnectionId,
    );

    assert.equal(
      client
        .pressure()
        .pools
        .transaction
        .active,
      0,
    );
  },
);
```

## **10.1 What the test proves**

* WATCH and transaction execution shared one physical connection.
* That connection was not the shared main command connection.
* The role lease was returned after execution.

## **10.2 What the test does not prove**

It does not prove:

* SQL-style rollback.
* Exactly-once transaction effects.
* Production Redis Cluster behavior.
* That every application handler is safe to retry after WATCH invalidation.

Those remain separate concerns.

---

# **11. Testing Bootstrap and Publisher Ordering**

The current contract suite verifies two distinct bootstraps.

## **11.1 RESP3 main connection**

For a RESP3 client with credentials, database selection, client naming, metadata, and tracking, the test verifies command ordering that includes:

```txt
HELLO 3 AUTH <username> <password> SETNAME <name>
SELECT <database>
CLIENT SETINFO ...
CLIENT TRACKING ON ...
ready
```

The exact commands depend on normalized configuration.

## **11.2 Dedicated publisher**

The dedicated publisher test verifies that these operations occur before:

```txt
CLIENT REPLY OFF
```

Current verified ordering includes:

```txt
AUTH
SELECT
CLIENT SETNAME
CLIENT REPLY OFF
```

The test then calls:

```js
client.publishFast(
  'events',
  'payload',
);
```

and confirms that the fake server observed a `PUBLISH` frame on the publisher connection.

## **11.3 Why both assertions are necessary**

```js
client.publishFast(...) === true
```

is only a local transport result.

It does not prove Redis observed the command.

The deterministic contract test therefore checks both:

1. The immediate Boolean.
2. The fake server’s recorded command stream.

---

# **12. Live Redis Acceptance Test**

A deterministic fake-server test must be supplemented by a real Redis acceptance test before deployment.

The environment-variable name below belongs to the test harness. `RawNodeRedis` does not automatically read it.

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  randomUUID,
} from 'node:crypto';

import {
  RawNodeRedis,
} from 'rawnode-redis/client';

const redisUrl =
  process.env.RAWNODE_REDIS_TEST_URL;

test(
  'live RawNodeRedis acceptance',
  {
    skip: !redisUrl,
  },
  async () => {
    const client =
      new RawNodeRedis({
        url: redisUrl,

        autoConnect: false,
        lazyConnect: true,

        publisher: {
          enabled: false,
        },
      });

    const errors = [];

    client.on(
      'error',
      (error) => {
        errors.push(error);
      },
    );

    const key =
      `rawnode:acceptance:{${randomUUID()}}`;

    try {
      await client.connectAsync({
        timeoutMs: 5_000,
      });

      assert.equal(
        client.isReady(),
        true,
      );

      const pong =
        await client.sendCommand(
          [
            'PING',
          ],
          {
            timeoutMs: 2_000,
          },
        );

      assert.equal(
        String(pong),
        'PONG',
      );

      const setResult =
        await client.sendCommand(
          [
            'SET',
            key,
            'ready',
            'PX',
            30_000,
          ],
          {
            timeoutMs: 2_000,
          },
        );

      assert.equal(
        String(setResult),
        'OK',
      );

      const getResult =
        await client.sendCommand(
          [
            'GET',
            key,
          ],
          {
            timeoutMs: 2_000,
          },
        );

      assert.equal(
        Buffer.isBuffer(getResult)
          ? getResult.toString('utf8')
          : getResult,
        'ready',
      );

      const pipelineResult =
        await client.pipeline(
          [
            [
              'EXISTS',
              key,
            ],
            [
              'PTTL',
              key,
            ],
          ],
          {
            timeoutMs: 2_000,
          },
        );

      assert.equal(
        Number(pipelineResult[0]),
        1,
      );

      assert.ok(
        Number(pipelineResult[1]) >= 0,
      );

      const health =
        client.health();

      assert.equal(
        health.ready,
        true,
      );

      assert.equal(
        health.probes
          ?.readiness
          ?.ready,
        true,
      );

      assert.equal(
        client.snapshot().pending,
        0,
      );

      assert.equal(
        client.metrics()
          .pendingUnderflows,
        0,
      );

      assert.equal(
        errors.length,
        0,
      );
    } finally {
      if (client.isReady()) {
        await client.sendCommand([
          'DEL',
          key,
        ]).catch(() => {});
      }

      await client.close({
        drain: true,
        timeoutMs: 5_000,
      });
    }

    assert.equal(
      client.isClosed(),
      true,
    );
  },
);
```

## **12.1 What RawNode Redis sends**

The acceptance test can send:

```txt
PING
SET <unique-key> ready PX 30000
GET <unique-key>
EXISTS <unique-key>
PTTL <unique-key>
DEL <unique-key>
```

## **12.2 What Redis normally returns**

⚠️ **External Redis behavior:**

* `PING` normally returns `PONG`.
* `SET` normally returns a status reply.
* `GET` returns a bulk value or null.
* `EXISTS` returns an integer count.
* `PTTL` returns an integer TTL state.
* `DEL` returns a deletion count.

## **12.3 What RawNode Redis exposes**

* Simple-string replies as strings.
* Bulk values normally as Buffers under current parser defaults.
* Integer replies as parsed numeric values under the active parser configuration.
* Pipeline results in command order.
* Local health and metrics without another Redis command.

## **12.4 Live-test safety**

The test uses:

* A unique key.
* A bounded key TTL.
* Explicit cleanup.
* No database-wide destructive command.

Do not run acceptance tests with `FLUSHALL`, `FLUSHDB`, or broad wildcard deletion.

---

# **13. Fault Injection**

The testing subpath also exports `FaultInjector`.

## **13.1 Public testing API**

| Member                                  | Purpose                                             | Return                                   |
| --------------------------------------- | --------------------------------------------------- | ---------------------------------------- |
| `new FaultInjector()`                   | Create an empty rule set                            | Injector                                 |
| `when(predicate, action, options = {})` | Add a rule                                          | Same injector                            |
| `apply(context)`                        | Run the first matching rule with remaining capacity | Promise for action result or `undefined` |
| `clear()`                               | Remove every rule                                   | `undefined`                              |

A rule’s `times` option defaults to unlimited applications.

Invalid predicates or actions cause:

```txt
TypeError: FaultInjector.when() requires predicate and action functions.
```

## **13.2 Inject one Redis Error reply**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RawNodeRedis,
} from 'rawnode-redis/client';

import {
  FakeRedisServer,
  FaultInjector,
  encodeBulk,
} from 'rawnode-redis/testing';

test(
  'one GET failure is passed through as a Redis reply error',
  async (t) => {
    const faults =
      new FaultInjector()
        .when(
          ({
            command,
          }) => (
            command === 'GET'
          ),
          () => (
            new Error(
              'ERR injected read failure',
            )
          ),
          {
            times: 1,
          },
        );

    const server =
      new FakeRedisServer();

    server.onCommand(
      'GET',
      async (context) => (
        await faults.apply(context) ??
        encodeBulk(null)
      ),
    );

    await server.listen();

    const client =
      new RawNodeRedis({
        ...server.address(),

        autoConnect: false,
        lazyConnect: true,

        bootstrap: {
          setInfo: false,
        },
      });

    client.on(
      'error',
      () => {},
    );

    t.after(async () => {
      await client.close({
        drain: false,
      }).catch(() => {});

      await server.close();
    });

    await client.connectAsync();

    await assert.rejects(
      client.get(
        'fault:key',
      ),
      (error) => (
        error.delivery ===
          'reply_received' &&
        error.ambiguous ===
          false
      ),
    );

    assert.equal(
      await client.get(
        'fault:key',
      ),
      null,
    );
  },
);
```

## **13.3 Other source-supported fault patterns**

| Fault                 | Test-server mechanism                              | Client behavior to inspect                |
| --------------------- | -------------------------------------------------- | ----------------------------------------- |
| Delayed reply         | `delayCommand(name, ms)`                           | Timeout, tombstone, late reply            |
| Push before reply     | `onCommand()` plus `socket.write(encodePush(...))` | Demultiplexing and ticket preservation    |
| Connection loss       | Destroy the handler’s `socket`                     | Disconnect errors and delivery ambiguity  |
| Redis Error reply     | Return an `Error` from the handler                 | `reply_received`, non-ambiguous rejection |
| Custom command result | Return a value or encoded frame                    | Parser result shape                       |
| Global invalidation   | `broadcastPush([...])`                             | Tracking-cache invalidation               |

---

# **14. Assertions by Client Subsystem**

## **14.1 Main connection**

Assert:

```txt
connectAsync() resolves
isReady() is true
snapshot().connection.status is ready
```

After cleanup, assert:

```txt
isClosed() is true
```

## **14.2 Command lifecycle**

After a completed test with no intentionally outstanding work:

```js
assert.equal(
  client.snapshot().pending,
  0,
);

assert.equal(
  client.metrics().pendingUnderflows,
  0,
);
```

A test that intentionally creates a timeout can additionally assert:

```js
assert.equal(
  client.metrics().lateReplies,
  1,
);
```

after the late reply has been consumed.

## **14.3 Pipelines**

Verify:

* Builder `then` is `undefined`.
* Results preserve command order.
* Bulk values are handled as Buffers where applicable.
* Pending count returns to zero.
* The builder command list clears after `exec()`.

## **14.4 Transactions**

Verify:

* Transaction commands share one connection.
* The transaction connection differs from the main connection when isolation is expected.
* The transaction role’s active lease count returns to zero.
* Failed transaction handlers release or destroy their lease.

## **14.5 Pub/Sub**

Verify:

* Each handle reaches `ready()`.
* Each expected handler runs.
* Handler completion is awaited separately from publishing.
* One handle can unsubscribe without removing another owner.
* The final handle removal removes the locally active name.
* Handle-level `error` listeners are attached.

## **14.6 Dedicated publisher**

Verify:

* `publisher:ready` occurs.
* Bootstrap commands precede `CLIENT REPLY OFF`.
* `publishFast()` returns the expected local Boolean.
* The test server observes the PUBLISH frame.
* No subscriber-count assertion is made for the ticketless path.

## **14.7 Tracking cache**

Verify:

* Concurrent same-key loads produce one Redis `GET`.
* The cache reports a coalesced load.
* A pushed invalidation removes the entry.
* A later `getRedis()` reloads the value.

## **14.8 Observability**

Verify:

* A contextual command produces a matching flight record.
* Prometheus text contains expected metric names.
* Health readiness is true while the main connection is ready.
* Metric-series and flight-recorder bounds are configured for the test.

## **14.9 Shutdown**

Verify cleanup through public state:

```js
await client.close({
  drain: true,
});

assert.equal(
  client.isClosed(),
  true,
);
```

For tests that create managers or role resources, inspect their public snapshots before close and confirm no active work remains.

---

# **15. Production Acceptance Criteria**

A client deployment can use the following acceptance criteria.

| Area                     | Pass condition                                                           |
| ------------------------ | ------------------------------------------------------------------------ |
| Package import           | `rawnode-redis/client` imports successfully                              |
| Runtime                  | Deployed Node.js version satisfies the package engine declaration        |
| Main connection          | `connectAsync()` reaches ready within the deployment’s expected deadline |
| Authentication/bootstrap | No required bootstrap error occurs                                       |
| Basic command            | `PING` and a unique-key SET/GET/DEL cycle succeed                        |
| Reply shape              | Application handles Buffer bulk replies correctly                        |
| Pipeline                 | Ordered results match the submitted commands                             |
| Command policy           | Locally denied dangerous commands report `not_admitted`                  |
| Pending queue            | Pending count returns to zero after tests                                |
| Underflow                | No unexpected pending-reply underflow occurs                             |
| Pub/Sub                  | Subscription readiness and handler delivery succeed where required       |
| Publisher                | Publisher readiness and intended acknowledgement mode are verified       |
| Role pools               | Active role leases return to zero                                        |
| Tracking                 | Invalidation is verified when the deployment requires it                 |
| Health                   | Rich readiness is true before application traffic begins                 |
| Cleanup                  | `close()` is awaited and the client reports closed                       |
| Errors                   | No unexpected client or manager errors were captured                     |

A deployment that does not use a feature does not need that feature’s acceptance test.

For example:

* No dedicated publisher: skip publisher acceptance.
* No RESP3 tracking: skip tracking acceptance.
* No Stream consumers: skip Stream-consumer shutdown acceptance.
* No role pools: skip role-affinity acceptance.

---

# **16. Testing Anti-Patterns**

## **16.1 Asserting only an error code**

This is incomplete:

```js
await assert.rejects(
  promise,
  (error) => (
    error.code ===
    'REDIS_COMMAND_TIMEOUT'
  ),
);
```

Also inspect:

```txt
delivery
ambiguous
retryClass
```

when testing retry-sensitive behavior.

## **16.2 Using shared persistent keys**

A shared key can create:

* Cross-test interference.
* Stale values.
* Accidental deletion of unrelated data.

Use unique names and bounded TTLs.

## **16.3 Assuming `publish()` completion means handler completion**

The publish command and local subscription handler have separate completion paths.

Await a handler-owned Promise.

## **16.4 Using fixed sleeps as the primary synchronization mechanism**

Prefer:

* `connectAsync()`.
* Subscription `ready()`.
* A handler-owned Promise.
* A client event.
* A bounded polling predicate when no direct event exists.

A short delay can still be needed when explicitly testing asynchronous fire-and-forget observation, but it should be bounded and justified.

## **16.5 Treating the fake server as Redis compatibility proof**

The fake server provides deterministic client tests.

It is not a substitute for a real Redis acceptance suite.

## **16.6 Testing connection affinity from results alone**

Correct transaction results do not prove one physical connection was used.

Use recorded connection IDs in deterministic tests.

## **16.7 Ignoring Buffer return shapes**

This can make a correct client result appear to fail:

```js
assert.equal(
  await client.get('key'),
  'value',
);
```

Use:

```js
const value =
  await client.get('key');

assert.equal(
  Buffer.isBuffer(value)
    ? value.toString('utf8')
    : value,
  'value',
);
```

## **16.8 Failing to attach subscription-handle error listeners**

A subscription handle uses ordinary EventEmitter `error` behavior.

Attach its listener before awaiting `ready()`.

## **16.9 Calling `disconnect()` and assuming cleanup is complete**

`disconnect()` is synchronous and does not await all delegated cleanup.

Use awaited `close()` for tests that must finish with all owned resources shut down.

## **16.10 Reusing a fully closed client across tests**

A high-level reconnect does not reconstruct every removed or closed subsystem.

Create one fresh client per independent test or test fixture.

## **16.11 Inspecting internals when a public snapshot exists**

Package-maintainer tests can inspect exact implementation invariants such as `pendingQueue`.

Application tests should prefer:

```txt
snapshot()
metrics()
health()
pressure()
manager snapshots
```

to reduce coupling to internal structure.

---

# **17. What Deterministic Tests Cannot Establish**

| Concern                                     | Required verification                              |
| ------------------------------------------- | -------------------------------------------------- |
| Actual TLS trust and certificate validation | Live TLS Redis endpoint                            |
| Redis ACL permissions                       | Live Redis identity and ACL configuration          |
| Redis version compatibility                 | Live supported Redis versions                      |
| Cluster MOVED/ASK behavior                  | Real or topology-specific Cluster test environment |
| Sentinel discovery and failover             | Real or controlled Sentinel environment            |
| Persistence and durability                  | Redis persistence configuration and restart tests  |
| Replication consistency                     | Multi-node Redis deployment tests                  |
| Lua semantics                               | Real Redis script execution                        |
| Redis Functions semantics                   | Redis version supporting Functions                 |
| Stream redelivery and pending behavior      | Real Redis Streams tests                           |
| Memory eviction                             | Redis maxmemory and eviction configuration         |
| Production throughput                       | Deployment benchmark and load test                 |
| Production latency                          | Deployment network and server measurements         |

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

---

# **18. Maintainer Release Gate**

A source-aligned release sequence is:

```txt
npm run check
       │
       ▼
npm run test:unit
       │
       ▼
npm run test:contract
       │
       ▼
npm run check:types
       │
       ▼
live Redis acceptance
       │
       ▼
deployment smoke test
```

Current `prepack` combines the first four package-defined categories as:

```txt
check
test
check:types
```

## **18.1 Required release observations**

Before release, confirm:

* Every JavaScript file passes syntax validation.
* Every public runtime and type target exists.
* Public export specifiers import successfully.
* Dependency fields remain empty under the package’s zero-dependency contract.
* Unit tests preserve reply alignment.
* Contract tests preserve package surface and bootstrap behavior.
* Type declarations pass the configured type-check command.
* A real Redis endpoint passes the deployment acceptance suite.
* No test leaves active sockets, role leases, Stream loops, or workers.

## **18.2 Failure classification**

| Failure               | Interpretation                                                                   |
| --------------------- | -------------------------------------------------------------------------------- |
| Source check fails    | Package/source invariant failure                                                 |
| Unit test fails       | Client algorithm, lifecycle, or deterministic integration regression             |
| Contract test fails   | Public surface, composition, configuration, or packaging regression              |
| Type check fails      | Declaration/runtime contract mismatch or type-test regression                    |
| Live acceptance fails | Deployment, server compatibility, credentials, network, or real behavior failure |
| Process does not exit | Cleanup or resource-ownership failure requiring investigation                    |

---

# **19. Deployment Rollout Verification**

A production rollout should not begin with full traffic immediately after a successful package test.

A client-specific rollout sequence can be:

```txt
construct client
      │
      ▼
attach error and lifecycle listeners
      │
      ▼
connectAsync()
      │
      ▼
verify health probes
      │
      ▼
run unique-key smoke commands
      │
      ▼
verify optional subsystems
      │
      ▼
admit application traffic
      │
      ▼
monitor pending, underflow, timeout, pool, and backlog state
```

## **19.1 Early operational signals**

Monitor:

```txt
pending
maxPendingSeen
pendingUnderflows
timeouts
ambiguousWrites
lateReplies
disconnects
reconnects
role-pool waiters
Pub/Sub handler backlog
JSON worker pressure
Stream consumer health
tracking-cache invalidations
```

## **19.2 Conditions that should stop rollout**

Pause or reverse rollout when observing unexplained:

* `pending:underflow`.
* Tombstone-pressure resets.
* Repeated ambiguous writes.
* Reconnect loops.
* Role-pool waiter growth.
* Pub/Sub backlog drops.
* JSON worker saturation followed by unwanted synchronous fallback.
* Stream loops repeatedly emitting errors.
* Failure to complete graceful cleanup.

---

# **20. Chapter Summary**

RawNode Redis client verification is strongest when it combines:

```txt
source checks
deterministic client tests
package contract tests
live Redis acceptance tests
deployment smoke tests
```

The central testing rules are:

```txt
Test delivery and ambiguity, not only error codes.

Inject RESP3 pushes before replies to verify ticket ownership.

Delay one reply to verify timeout tombstones protect the next caller.

Record connection IDs to verify transaction affinity.

Test multiple local subscription handles on the same Redis name.

Verify publisher bootstrap ordering before CLIENT REPLY OFF.

Treat publishFast() as a local transport result, not a Redis acknowledgement.

Use FakeRedisServer for deterministic client contracts.

Use a real Redis endpoint for actual Redis behavior.

Use unique keys and bounded TTLs in live acceptance tests.

Await handler completion separately from command completion.

Await close() and verify no active client-owned work remains.

Run source, unit, contract, type, and deployment checks as separate gates.
```

Reply: “Begin Chapter 21” to continue.
