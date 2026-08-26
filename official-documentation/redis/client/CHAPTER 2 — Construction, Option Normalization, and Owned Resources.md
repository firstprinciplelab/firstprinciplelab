# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 2 — Construction, Option Normalization, and Owned Resources**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/core/pubsub.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/utils/queue.js`, `src/redis/protocol/ProtocolDemultiplexer.js`, `src/redis/observability/index.js`, `src/redis/observability/RedisMetrics.js`, `src/redis/observability/FlightRecorder.js`, `src/redis/observability/RedisHealth.js`, `src/redis/utils/scripts.js`, `src/redis/utils/streams.js`, `src/redis/utils/json-stringify-pool.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/features/primitives/index.js`, `src/redis/features/streams/EnterpriseStreams.js`, `src/redis/features/tracking/ClientTrackingCache.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Construction Overview**

`RawNodeRedis` performs substantially more work than storing connection options. Construction:

1. Normalizes the supplied configuration.
2. Establishes client-level lifecycle state.
3. Creates metrics, observability, and health objects.
4. Constructs the main `RedisConnection`.
5. Optionally constructs a dedicated publisher connection.
6. Creates the pending wire-reply queue and protocol demultiplexer.
7. Constructs script, stream, Function, primitive, and enterprise-stream managers.
8. Optionally creates a client-tracking cache.
9. Stores JSON stringify offload policy without creating workers.
10. Creates the Pub/Sub manager without creating subscriber sockets.
11. Installs connection event handlers.
12. Optionally begins publisher and main connection attempts before the constructor returns.

The constructor itself is synchronous. Socket connection, bootstrap, queued script preloading, and later feature operations are asynchronous.

---

# **2. Constructor Contract**

## **2.1 Signature**

```js
new RawNodeRedis(options = {})
```

| Parameter | Runtime-accepted form | Required | Meaning                                          |
| --------- | --------------------- | -------: | ------------------------------------------------ |
| `options` | Plain object          |       No | Full client configuration                        |
| `options` | Redis endpoint string |       No | Parsed by `normalizeRedisOptions()`              |
| `options` | `URL` instance        |       No | Parsed as a Redis URL                            |
| Omitted   | —                     |       No | Uses the `compat` profile and universal defaults |

The constructor returns a `RawNodeRedis` instance. It does not return a Promise.

## **2.2 Runtime string forms**

The normalizer accepts these string categories:

| Form            | Example                         | Normalized intent                                 |
| --------------- | ------------------------------- | ------------------------------------------------- |
| Redis URL       | `redis://cache.internal:6379/2` | Host, port, database, credentials, query settings |
| TLS Redis URL   | `rediss://cache.internal:6380`  | Redis endpoint with TLS enabled                   |
| Unix-socket URL | `redis+unix:///run/redis.sock`  | Unix-domain socket path                           |
| Host and port   | `cache.internal:6379`           | TCP host and port                                 |
| Bracketed IPv6  | `[2001:db8::10]:6379`           | IPv6 host and port                                |
| Host only       | `cache.internal`                | Host with the default port                        |
| Absolute path   | `/run/redis.sock`               | Unix-domain socket path                           |

### **Example: direct URL construction**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis(
  'redis://cache.internal:6379/2?protocol=3&name=orders'
);
```

Under the current default connection policy, this begins an automatic connection attempt during construction.

For deterministic listener registration, use a configuration object and disable automatic connection:

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  url: 'redis://cache.internal:6379/2?protocol=3&name=orders',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error(error);
});

try {
  await redis.connectAsync();
} finally {
  await redis.close({ drain: true });
}
```

---

# **3. Option-Normalization Pipeline**

The first executable constructor operation after `super()` is:

```js
options = normalizeRedisOptions(options);
```

The normalization flow is:

```txt
Constructor input
      │
      ├─ string or URL
      │      └─► { url: input }
      │
      └─ plain object
             └─► defensive deep merge
                      │
                      ▼
              Select profile baseline
             compat or enterprise
                      │
                      ▼
             Parse options.url, if any
                      │
                      ▼
          Merge profile < URL < input
                      │
                      ▼
       Normalize endpoint, protocol, TLS,
       database, booleans, nested groups
                      │
                      ▼
       Enforce configured TLS/password rule
                      │
                      ▼
             Store as client.options
```

## **3.1 Precedence**

The merge order is:

```txt
profile defaults
      overridden by
URL-derived options
      overridden by
explicit input properties
```

| Source                   | Relative precedence | Example                                          |
| ------------------------ | ------------------: | ------------------------------------------------ |
| Profile                  |              Lowest | `enterprise` supplies a 5-second command timeout |
| URL                      |              Middle | `/3` supplies database `3`                       |
| Explicit object property |             Highest | `database: 7` overrides the URL database         |

### **Example: explicit input overrides URL settings**

```js
const redis = new RawNodeRedis({
  url: 'redis://cache.internal:6379/2?protocol=3',
  database: 7,
  protocol: 2,
  autoConnect: false,
  lazyConnect: true,
});

console.log(redis.options.database); // 7
console.log(redis.options.protocol); // 2

await redis.close({ drain: false });
```

## **3.2 Nested merge behavior**

`deepMerge()` applies these rules:

| Value kind                                            | Behavior                     |
| ----------------------------------------------------- | ---------------------------- |
| Plain object                                          | Recursively merged           |
| Array                                                 | Replaced with a shallow copy |
| Function                                              | Assigned by reference        |
| Buffer, URL, class instance, or other non-plain value | Assigned by reference        |
| `__proto__`, `prototype`, or `constructor` property   | Ignored                      |

Arrays are not concatenated.

For example:

```js
const redis = new RawNodeRedis({
  profile: 'enterprise',
  roles: {
    blocking: {
      max: 4,
    },
  },
  autoConnect: false,
  lazyConnect: true,
});
```

The explicit `max: 4` replaces only that field. Other enterprise blocking-pool defaults remain available in the normalized nested object.

## **3.3 Input mutation**

For ordinary plain-object input, the normalizer builds a new options object instead of mutating the supplied object.

This is not a complete structural clone of every possible value. Non-plain nested values—such as functions, Buffers, TLS material, or custom objects—can remain shared by reference.

## **3.4 Stored options are not frozen**

`RawNodeRedis` stores the normalized object directly:

```js
this.options = options;
```

The object is publicly visible and mutable. The client does not freeze it.

> **Configuration mutation warning**
>
> Mutating `client.options` after construction is not a supported reconfiguration mechanism. The main connection creates its own separately normalized options object, and the optional publisher connection is constructed from another derived copy. Changing `client.options.host`, `client.options.tls`, or similar fields does not automatically rebuild or reconfigure those resources.

> **Sensitive-data warning**
>
> `client.options` can contain the Redis password, raw connection URL, and TLS key material. The constructor does not replace it with `safeRedisOptions()`. Do not log or serialize `client.options` without explicit redaction.

---

# **4. Configuration Profiles**

The default profile is `compat`.

Only a case-insensitive value equal to `enterprise` selects the enterprise profile. Every other profile value falls back to `compat`.

```js
new RawNodeRedis();                        // compat
new RawNodeRedis({ profile: 'compat' });  // compat
new RawNodeRedis({ profile: 'ENTERPRISE' }); // enterprise
new RawNodeRedis({ profile: 'custom' });  // compat
```

## **4.1 Profile baseline comparison**

| Group                                    | `compat` baseline | `enterprise` baseline |
| ---------------------------------------- | ----------------- | --------------------- |
| `protocol`                               | `2`               | `2`                   |
| `failFastWhenClosed`                     | `true`            | `true`                |
| `commandPolicy.mode`                     | `compat`          | `strict`              |
| `commandPolicy.dangerous`                | `allow`           | `deny`                |
| `commandPolicy.unknownClusterKeys`       | `fallback`        | `reject`              |
| `roles.enabled`                          | `false`           | `true`                |
| `timeouts.defaultMs`                     | `0`               | `5000`                |
| `timeouts.maxTombstones`                 | `10000`           | `10000`               |
| `timeouts.maxTombstoneAgeMs`             | `60000`           | `60000`               |
| `timeouts.disconnectOnTombstonePressure` | `false`           | `true`                |
| `observability.enabled`                  | `false`           | `true`                |
| `observability.metrics`                  | `true`            | `true`                |
| `observability.historyLimit`             | `512`             | `2048`                |
| `observability.slowCommandMs`            | `100`             | `50`                  |
| `observability.prometheusPrefix`         | `rawnode_redis`   | `rawnode_redis`       |
| `gracefulShutdown.enabled`               | `false`           | `true`                |
| `gracefulShutdown.timeoutMs`             | `5000`            | `15000`               |
| `security.redact`                        | `true`            | `true`                |
| `security.requireTlsForPassword`         | `false`           | `false`               |
| `bootstrap.hello`                        | `false`           | `false`               |
| `bootstrap.setInfo`                      | `false`           | `true`                |
| `bootstrap.ignoreUnsupported`            | `true`            | `true`                |
| Computed `unrefTimers` default           | `false`           | `true`                |

These are baselines. Explicit nested options override them through recursive merging.

## **4.2 Enterprise role baselines**

The enterprise profile enables role support but does not construct role pools immediately.

| Role          | `min` | `max` | Acquire timeout | Idle timeout | Maximum waiters |
| ------------- | ----: | ----: | --------------: | -----------: | --------------: |
| `transaction` |   `0` |   `8` |        `5000ms` |    `30000ms` |          `2048` |
| `blocking`    |   `0` |  `16` |        `5000ms` |    `30000ms` |          `4096` |
| `monitor`     |   `0` |   `1` |        `5000ms` |    `30000ms` |            `32` |
| `topology`    |   `0` |   `2` |        `5000ms` |    `30000ms` |           `128` |

At `RawNodeRedis` construction time, only an empty role-pool registry is created:

```js
this._rolePools = new Map();
```

A `ConnectionPool` is created later when a role API first requests that role.

---

# **5. Endpoint, Identity, and TLS Normalization**

## **5.1 Universal endpoint defaults**

| Option     |   Computed default | Normalization                              |
| ---------- | -----------------: | ------------------------------------------ |
| `driver`   |       `standalone` | Converted to lowercase text                |
| `host`     |        `127.0.0.1` | Trimmed; surrounding IPv6 brackets removed |
| `port`     |             `6379` | Converted to an integer of at least `1`    |
| `database` |                `0` | Non-negative integer                       |
| `db`       | Same as `database` | Alias synchronized during normalization    |
| `username` |        `undefined` | Converted to string when supplied          |
| `password` |        `undefined` | Converted to string when supplied          |
| `name`     |        `undefined` | Uses `name`, then `clientName`             |
| `tls`      |             `null` | Normalized from boolean or object          |
| `path`     |        `undefined` | Preserved for Unix-domain sockets          |

> **Direct-class topology boundary**
>
> `driver` is normalized and stored, but the `RawNodeRedis` constructor does not branch on it. Directly constructing `RawNodeRedis({ driver: 'cluster' })` still creates the standalone client implementation. Topology selection belongs to the package factory.

## **5.2 Supported URL protocols**

| URL protocol           | Normalized behavior                   |
| ---------------------- | ------------------------------------- |
| `redis:`               | TCP endpoint                          |
| `rediss:`              | TCP endpoint with TLS enabled         |
| `redis+unix:`          | Unix-domain socket path               |
| Any other URL protocol | Synchronous `RedisConfigurationError` |

An unsupported protocol produces:

```txt
Code: REDIS_URL_PROTOCOL_UNSUPPORTED
Message: Unsupported Redis URL protocol: <protocol>
```

## **5.3 URL-derived fields**

For `redis:` and `rediss:` URLs, the normalizer can derive:

* Host
* Port
* Database from the first path segment
* Username
* Password
* TLS state
* URL query settings

Recognized URL query parameters are case-insensitive:

| Query parameter  | Target option    |
| ---------------- | ---------------- |
| `protocol`       | `protocol`       |
| `family`         | `family`         |
| `connecttimeout` | `connectTimeout` |
| `sockettimeout`  | `socketTimeout`  |
| `name`           | `name`           |
| `db`             | `database`       |

Unknown query parameters are ignored.

## **5.4 TLS normalization**

| Input                               | Normalized result                      |
| ----------------------------------- | -------------------------------------- |
| `tls: false`, `null`, or omitted    | `null`                                 |
| `tls: true`                         | `{ enabled: true, servername? }`       |
| TLS object with `enabled !== false` | Copied TLS object with `enabled: true` |
| TLS object with `enabled: false`    | `null`                                 |

When TLS is enabled and the host is not an IP address, `servername` defaults to that host if no server name was supplied.

For IP endpoints, the normalizer does not synthesize a `servername`.

## **5.5 Password/TLS construction policy**

When all of these conditions are true:

```txt
security.requireTlsForPassword === true
password is present
tls is not enabled
path is not configured
```

construction fails synchronously with:

```txt
Code: REDIS_TLS_REQUIRED
Message: Redis password authentication requires TLS under the active security policy.
```

A Unix-domain socket path bypasses this specific TLS requirement because the executable check permits `password` when `path` is present.

The built-in `compat` and `enterprise` profiles both default `requireTlsForPassword` to `false`.

---

# **6. Universal Normalized Defaults**

After profile and URL merging, `normalizeRedisOptions()` computes the following common fields.

| Option                         | Computed default                                  | Normalization or interaction                                        |
| ------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------- |
| `profile`                      | `compat`                                          | Only `enterprise` selects the other profile                         |
| `driver`                       | `standalone`                                      | Lowercase string                                                    |
| `protocol`                     | Profile protocol, currently `2`                   | Accepts `2`, `3`, `RESP2`, or `RESP3`; invalid values fall back     |
| `autoConnect`                  | `true`                                            | Disabled only by the boolean `false`                                |
| `lazyConnect`                  | `false`                                           | Enabled only by the boolean `true`                                  |
| `observable`                   | `false` under `compat`; `true` under `enterprise` | True when top-level `observable` or `observability.enabled` is true |
| `failFastWhenClosed`           | `true`                                            | Disabled only by `false`                                            |
| `maxOfflineQueue`              | `1000`                                            | Non-negative integer                                                |
| `maxOfflineQueueBytes`         | `67108864`                                        | Non-negative integer                                                |
| `maxPendingCommands`           | `0`                                               | Health-related setting; does not bound `pendingQueue`               |
| `health.maxPendingCommands`    | `10000` when `maxPendingCommands` is `0`          | Explicit `health` fields override                                   |
| `health.maxTopologyAgeMs`      | `90000`                                           | Stored for health consumers                                         |
| `clientInfo.libraryName`       | `rawnode`                                         | Explicit nested value overrides                                     |
| `clientInfo.libraryVersion`    | `2.0.0-enterprise`                                | Literal source default; not dynamically read from package metadata  |
| `tracking.enabled`             | `false`                                           | Tracking cache remains absent unless enabled                        |
| `tracking.mode`                | `optin`                                           | Passed to connection and cache                                      |
| `tracking.noloop`              | `true`                                            | Passed to connection bootstrap                                      |
| `tracking.cache.maxEntries`    | `10000`                                           | Used if the client cache is created                                 |
| `tracking.cache.maxBytes`      | `67108864`                                        | Used if the client cache is created                                 |
| `pubsub.poolSize`              | `1`                                               | Allocates that many slot records, not sockets                       |
| `pubsub.returnBuffers`         | `undefined`                                       | `PubSubManager` computes its effective setting                      |
| `pubsub.maxHandlerConcurrency` | `64`                                              | Stored for Pub/Sub handler scheduling                               |
| `pubsub.maxBacklog`            | `10000`                                           | Stored for Pub/Sub handler scheduling                               |
| `unrefTimers`                  | `false` in `compat`, `true` in `enterprise`       | Supports boolean-like strings through `normalizeBoolean()`          |

## **6.1 Command-timeout aliases**

These top-level aliases update `timeouts.defaultMs`:

```txt
commandTimeout
commandTimeoutMs
```

When both are absent, the selected profile supplies the default.

When one is present, it is converted to a non-negative integer.

## **6.2 Parser protocol cannot contradict client protocol**

The normalizer merges:

```js
options.parserOptions || options.parser
```

and then overwrites the parser protocol with:

```txt
RESP2 when protocol === 2
RESP3 when protocol === 3
```

A contradictory `parserOptions.protocol` value does not win over the normalized client protocol.

## **6.3 RESP3 forces `bootstrap.hello`**

After merging bootstrap settings:

```js
options.bootstrap.hello =
  options.bootstrap.hello === true ||
  options.protocol === 3;
```

Therefore:

* RESP2 uses `bootstrap.hello` only when it is explicitly true.
* RESP3 always enables the HELLO bootstrap path.
* Setting `bootstrap.hello: false` does not disable HELLO when `protocol` is `3`.

---

# **7. Publisher Normalization**

`publisher` is normalized separately from other nested groups.

## **7.1 Accepted forms**

| Input                             | Normalized result                                    |
| --------------------------------- | ---------------------------------------------------- |
| Omitted or `false`                | `{ enabled: false }`                                 |
| `true`                            | `{ enabled: true, replyOff: true, writeOnly: true }` |
| Plain object                      | Object copied with computed publisher booleans       |
| Non-plain value other than `true` | `{ enabled: false }`                                 |

For a publisher object:

| Field             |                           Computed default | Meaning at construction                                        |
| ----------------- | -----------------------------------------: | -------------------------------------------------------------- |
| `enabled`         |                                    `false` | A publisher connection is created only when exactly `true`     |
| `replyOff`        |                                     `true` | Passed to the connection as `clientReplyOff`                   |
| `writeOnly`       |                                     `true` | Publisher parser is removed after bootstrap                    |
| `fallbackToMain`  |                                     `true` | Stored for `publish()` fallback behavior                       |
| `useForPublish`   |                                    `false` | `publish()` continues using the main connection unless enabled |
| `name`            | Inherits top-level client name when absent | Publisher client identity                                      |
| `maxOfflineQueue` |                  Inherits the main setting | May be overridden for the publisher                            |

> **Important**
>
> `publisher: true` creates a dedicated publisher but does not set `useForPublish: true`. It enables `publishFast()`, while normal `publish()` continues to use the main command path unless `useForPublish` is explicitly enabled.

## **7.2 Derived publisher connection options**

When publisher support is enabled, the client creates a new options object:

```js
const pubOpts = { ...options };
```

It then applies these publisher-specific changes:

```txt
role = "publisher"
writeOnly = publisher.writeOnly !== false
clientReplyOff = publisher.replyOff !== false
clientName = publisher.name or inherited client name
name = same publisher name
maxOfflineQueue = publisher override, when supplied
```

The resulting object is passed to a second `RedisConnection`.

This second connection is independent of the main connection’s pending-reply queue.

---

# **8. Construction Sequence**

The current constructor executes in this order:

```txt
new RawNodeRedis(input)
        │
        ├─► EventEmitter initialization
        ├─► normalizeRedisOptions(input)
        ├─► store options and initialize status flags
        ├─► derive observability/event configuration
        ├─► create client metrics
        ├─► create RedisObservability
        ├─► create RedisHealth
        ├─► create empty role-pool map
        ├─► initialize tombstone state
        │
        ├─► create main RedisConnection
        ├─► derive publisher configuration
        ├─► optionally create publisher RedisConnection
        │
        ├─► create WireReplyQueue
        ├─► create ProtocolDemultiplexer
        │
        ├─► create ScriptManager
        ├─► create StreamManager
        ├─► create RedisFunctionManager
        ├─► create RedisPrimitives
        ├─► create EnterpriseStreams
        ├─► optionally create ClientTrackingCache
        │
        ├─► store JSON stringify policy
        ├─► leave JSON worker pool as null
        │
        ├─► create PubSubManager
        └─► _init()
               ├─► install connection listeners
               ├─► install publisher listeners
               ├─► optionally connect publisher
               ├─► install reply/disconnect handling
               └─► optionally connect main connection
```

The optional publisher connection starts before the main connection when both are automatically connected by `_init()`.

---

# **9. Owned-Resource Matrix**

| Resource                               | Created during construction? | Active socket, timer, or worker immediately? | Ownership                                       |
| -------------------------------------- | ---------------------------: | -------------------------------------------- | ----------------------------------------------- |
| Client `EventEmitter` state            |                       Always | No                                           | `RawNodeRedis`                                  |
| Normalized `options`                   |                       Always | No                                           | `RawNodeRedis`                                  |
| Client metrics record                  |                       Always | No                                           | `RawNodeRedis`                                  |
| `RedisObservability`                   |                       Always | No active timer                              | `RawNodeRedis`                                  |
| `RedisHealth`                          |                       Always | No                                           | `RawNodeRedis`                                  |
| Main `RedisConnection`                 |                       Always | Socket may start during `_init()`            | `RawNodeRedis`                                  |
| Publisher `RedisConnection`            |     When `publisher.enabled` | Socket may start during `_init()`            | `RawNodeRedis`                                  |
| `WireReplyQueue`                       |                       Always | No                                           | `RawNodeRedis`                                  |
| `ProtocolDemultiplexer`                |                       Always | No                                           | `RawNodeRedis`                                  |
| `ScriptManager`                        |                       Always | Optional preload microtask                   | `RawNodeRedis`                                  |
| `StreamManager`                        |                       Always | No consumers started                         | `RawNodeRedis`                                  |
| `RedisFunctionManager`                 |                       Always | No Function load performed                   | `RawNodeRedis`                                  |
| `RedisPrimitives`                      |                       Always | No socket; registers built-in scripts        | `RawNodeRedis`                                  |
| `EnterpriseStreams`                    |                       Always | No                                           | `RawNodeRedis`                                  |
| `ClientTrackingCache`                  |                  Conditional | No timer; installs an event listener         | `RawNodeRedis`                                  |
| JSON stringify worker pool             |                           No | No workers                                   | Created lazily and then owned by `RawNodeRedis` |
| `PubSubManager`                        |                       Always | No subscriber socket                         | `RawNodeRedis`                                  |
| Role-specific `ConnectionPool` objects |                           No | None                                         | Created lazily and then owned by `RawNodeRedis` |
| External event dispatcher              |              Only referenced | Not created or closed by client              | Caller-owned                                    |
| External logger                        |              Only referenced | Not created or closed by client              | Caller-owned                                    |

---

# **10. Client-Level State Created Immediately**

The constructor initializes:

```js
this.status = 'wait';
this._closed = false;
this._destroyed = false;
this._closing = false;
```

It also initializes:

```js
this._rolePools = new Map();
this._tombstoneTimer = null;
this._tombstoneResetting = false;
```

No tombstone timer exists at construction. A timer is scheduled only after committed command timeouts create tombstones and the configured age policy requires a future check.

## **10.1 Client metrics**

`createClientMetrics()` creates counters for:

* Commands
* Pending replies
* Underflows
* Timeouts and aborts
* Ambiguous writes
* Pipelines
* Publishing
* Pub/Sub messages
* JSON stringify paths
* Reconnects
* Disconnects
* Closes
* Destroys
* Last error
* Creation time

These basic client counters exist regardless of whether enterprise observability is enabled.

---

# **11. Observability and Health Construction**

## **11.1 External event forwarding**

The constructor computes:

```js
this._observable =
  observability.enabled === true ||
  options.observable === true;
```

It stores an optional dispatcher from:

```txt
observability.events
then
options.events
```

When safe-emitted client events occur later, `_emitSafe()` can forward them under names such as:

```txt
redis:<event>
```

The client stores the dispatcher by reference. It does not construct, close, or otherwise own it.

## **11.2 Internal observability**

The client always creates:

```js
new RedisObservability(...)
```

That object creates:

* An `AsyncLocalStorage` context unless a current one was supplied.
* A `RedisMetrics` registry unless one was supplied.
* A `FlightRecorder` unless one was supplied.

### **Current enablement distinction**

The client passes this computed value to `RedisObservability`:

```js
enabled: options.observability?.metrics !== false
```

Consequently, these settings control different behaviors:

| Setting                 | Current effect                                                              |
| ----------------------- | --------------------------------------------------------------------------- |
| `observability.enabled` | Enables `_observable` external event dispatching                            |
| `observable`            | Also enables external event dispatching                                     |
| `observability.metrics` | Controls whether the internal observability object receives `enabled: true` |

Under the default `compat` profile:

```txt
observability.enabled = false
observability.metrics = true
historyLimit = 512
```

Therefore:

* External dispatcher forwarding is disabled by default.
* Internal observability metrics remain enabled.
* The flight recorder allocates a 512-entry ring buffer.

Under the default enterprise profile, the flight-recorder limit is `2048`.

To disable that internal recorder and metric registry through the client’s current construction path:

```js
const redis = new RawNodeRedis({
  observability: {
    enabled: false,
    metrics: false,
    historyLimit: 0,
  },
  autoConnect: false,
  lazyConnect: true,
});
```

The basic `this._metrics` client counters still exist.

## **11.3 Metrics series bound**

The current `RedisMetrics` default maximum is:

```txt
4096 series
```

Counter, gauge, and histogram maps are initially empty. Series are allocated as metrics are recorded.

## **11.4 Health object**

`RedisHealth` stores:

* The client reference.
* The normalized health options.

It creates no timer, socket, or background probe. Health data is calculated when its methods are called.

---

# **12. Main `RedisConnection` Construction**

The main connection is always constructed:

```js
this.connection = new RedisConnection(options);
```

## **12.1 Separate connection options**

`RedisConnection` calls its own normalizer and merges transport defaults. Therefore:

```txt
client.options !== client.connection.options
```

They are separate objects with overlapping values.

Changing one after construction does not automatically change the other.

## **12.2 Immediate connection allocations**

The `RedisConnection` constructor creates:

* Its own normalized options.
* A `RespParser`.
* An empty offline-envelope array.
* An empty write-batch array.
* Batch counters and offsets.
* Reconnect and connect timer references set to `null`.
* Connection metrics.
* Internal bootstrap and capability state.
* No socket until `connect()` is invoked.

## **12.3 Current transport fallbacks**

These are transport defaults applied by `RedisConnection` when not overridden by normalized client options:

| Transport option       |      Fallback |
| ---------------------- | ------------: |
| `host`                 |   `127.0.0.1` |
| `port`                 |        `6379` |
| `keepAlive`            |        `true` |
| `keepAliveDelay`       |      `5000ms` |
| `noDelay`              |        `true` |
| `connectTimeout`       |     `10000ms` |
| `socketTimeout`        |           `0` |
| `idleTimeout`          |           `0` |
| `closeTimeout`         |      `2000ms` |
| `autoReconnect`        |        `true` |
| `maxReconnectAttempts` |    `Infinity` |
| `reconnectJitter`      |        `true` |
| `reconnectJitterRatio` |        `0.15` |
| `maxOfflineQueue`      |        `1000` |
| `maxOfflineQueueBytes` |    `67108864` |
| `offlineQueueStrategy` |       `error` |
| `failFastWhenOffline`  |       `false` |
| `batchThreshold`       | `16384` bytes |
| `maxWriteBatchBytes`   |    `67108864` |
| `maxWriteBatchParts`   |       `65536` |
| `flushBudgetParts`     |        `8192` |
| `writeOnly`            |       `false` |
| `clientReplyOff`       |       `false` |

Detailed socket, batching, reconnect, and offline-queue behavior belongs to `RedisConnection` documentation.

> **Main-connection reply requirement**
>
> The high-level client does not reject top-level `writeOnly: true` or `clientReplyOff: true`. Those settings are forwarded to the main connection if supplied. Enabling them on the main connection can suppress parsing or replies while `RawNodeRedis` continues creating pending command tickets. Use the nested publisher configuration for reply-suppressed publishing rather than applying those transport modes to the main command connection.

---

# **13. Optional Publisher Construction**

The public `publisher` property begins as:

```js
this.publisher = null;
```

When publisher support is enabled, it becomes a second `RedisConnection`.

## **13.1 Publisher connection state at construction**

The connection object is created immediately, including its parser and transport queues.

When its bootstrap completes:

* `clientReplyOff` can activate `CLIENT REPLY OFF`.
* `writeOnly` mode can remove its parser.

Those transitions occur in the connection layer, not directly in the `RawNodeRedis` constructor.

## **13.2 Socket impact**

| Configuration                                 | Connection objects constructed | Automatic socket attempts under default auto-connect |
| --------------------------------------------- | -----------------------------: | ---------------------------------------------------: |
| Publisher disabled                            |                              1 |                                               1 main |
| Publisher enabled                             |                              2 |                                 1 publisher + 1 main |
| Publisher enabled with manual/lazy connection |                              2 |                                  0 until `connect()` |

A nested publisher setting does not have an independent `autoConnect` flag in `client.js`. The publisher follows the top-level condition:

```txt
autoConnect !== false
and
lazyConnect !== true
```

## **13.3 Naming**

Publisher identity is selected in this order:

```txt
publisher.name
top-level clientName
top-level name
```

The selected value is assigned to both `pubOpts.clientName` and `pubOpts.name`.

If no dedicated publisher name is provided, main and publisher connections can use the same inherited name.

---

# **14. Pending Wire-Reply Queue**

The constructor always creates:

```js
this.pendingQueue = new WireReplyQueue({
  nodePool: true,
  maxPoolSize: 4096,
  metrics: options.observability?.enabled === true,
});
```

## **14.1 Initial state**

```txt
length = 0
head = null
tail = null
```

No queue nodes are preallocated.

## **14.2 Node-pool setting**

`nodePool: true` allows dequeued linked-list nodes to be retained and reused.

`maxPoolSize: 4096` limits that reusable free-node cache.

> **Not a pending-command limit**
>
> `maxPoolSize: 4096` does not cap the number of pending command tickets. The underlying queue is constructed without `maxLength`, so the pending reply FIFO is not bounded by this value.

## **14.3 `maxPendingCommands` does not bound the queue**

The normalized top-level option:

```txt
maxPendingCommands
```

is not passed to `WireReplyQueue`.

In the current client it contributes to health-pressure thresholds, not admission control. Applications must not assume that setting it limits pending-command memory.

## **14.4 Queue metrics**

Wire-queue operation metrics are enabled only when:

```js
options.observability?.enabled === true
```

This differs from the internal observability enablement derived from `observability.metrics`.

---

# **15. Protocol Demultiplexer Construction**

The constructor creates one `ProtocolDemultiplexer` for the main connection’s response path.

It receives three callbacks:

| Callback               | Client integration                                             |
| ---------------------- | -------------------------------------------------------------- |
| `emit(event, payload)` | Increments the push counter for `push` and calls `_emitSafe()` |
| `onInvalidation(keys)` | Invalidates the current tracking cache, when present           |
| `onPubSub(frame)`      | Passes the frame to `PubSubManager._handlePushFrame()`         |

The demultiplexer starts with:

```txt
pendingAttributes = null
reply count = 0
push count = 0
attribute count = 0
invalidation count = 0
Pub/Sub push count = 0
```

It creates no socket, timer, or worker.

The demultiplexer is internal machinery, even though its snapshot appears inside the client’s diagnostic snapshot.

---

# **16. Feature-Manager Construction**

The constructor creates all primary feature managers whether or not the application later uses them.

| Public property     | Constructed type       | Initial allocation                               | Immediate Redis I/O? |
| ------------------- | ---------------------- | ------------------------------------------------ | -------------------: |
| `scripts`           | `ScriptManager`        | Script registry `Map`, metrics, load state       |          Normally no |
| `streams`           | `StreamManager`        | Consumer `Map`, metrics                          |                   No |
| `functions`         | `RedisFunctionManager` | Library, loaded-state, and in-flight maps        |                   No |
| `primitives`        | `RedisPrimitives`      | Primitive facade and built-in script definitions |                   No |
| `enterpriseStreams` | `EnterpriseStreams`    | References to client and `StreamManager`         |                   No |

## **16.1 Script manager**

`ScriptManager` receives `options.scripts` only when that value is an object; otherwise it receives `{}`.

Its current defaults include:

```txt
maxScripts = 10000
maxScriptBytes = 524288
maxKeys = 100000
maxArgs = 100000
maxInFlightLoads = 4096
preload = false
```

The script registry is empty immediately after `ScriptManager` construction, but `RedisPrimitives` is constructed later in the same `RawNodeRedis` constructor and adds built-in definitions.

## **16.2 Built-in primitive scripts**

`RedisPrimitives` synchronously defines these scripts in the client’s script registry:

```txt
rawnode:lock:acquire
rawnode:lock:release
rawnode:lock:extend
rawnode:rate:sliding
```

This performs local script validation and SHA-1 calculation. It does not load the scripts into Redis at that moment.

Consequences:

* A newly constructed client already has primitive script definitions.
* The script registry is not empty after construction.
* An unusually restrictive `scripts.maxScripts` or `scripts.maxScriptBytes` can cause construction to fail while those built-ins are being registered.

## **16.3 Optional script preloading**

When:

```js
options.scripts.preload === true
```

the `ScriptManager` schedules:

```js
queueMicrotask(() => this.preload())
```

That microtask runs after the synchronous constructor stack.

Because `RedisPrimitives` defines its built-in scripts before the microtask executes, those definitions can be included in the preload operation.

If the client is manually managed and not ready, preload commands can enter the main connection’s offline admission queue rather than opening a new connection.

## **16.4 Stream manager**

`StreamManager` creates an empty consumer registry:

```js
this._consumers = new Map();
```

No consumer loop, timer, blocking role, or stream command starts during ordinary construction.

## **16.5 Function manager**

`RedisFunctionManager` begins with empty:

* Library registry
* Per-scope loaded-state registry
* In-flight operation registry

It performs no `FUNCTION LOAD` command during construction.

## **16.6 Enterprise Streams**

`EnterpriseStreams` is a facade over the existing client and `StreamManager`.

It does not construct a second stream manager, consumer, socket, queue, or timer.

---

# **17. Client-Tracking Cache Construction**

The constructor creates the cache only when:

```txt
tracking.enabled === true
and
tracking.cache !== false
```

Otherwise:

```js
this._trackingCache = null;
```

## **17.1 Initial cache resources**

When enabled, `ClientTrackingCache` creates:

* A cache `Map`.
* An in-flight loader `Map`.
* Byte and operation counters.
* A `tracking:invalidate` listener on the client.

It does not create another Redis connection.

## **17.2 Current default cache bounds**

| Setting                 |    Default |
| ----------------------- | ---------: |
| Maximum entries         |    `10000` |
| Maximum estimated bytes | `67108864` |
| TTL                     |        `0` |
| Mode                    |    `optin` |

The cache starts empty.

## **17.3 Cache creation does not prove server tracking readiness**

Constructing the local cache does not itself send `CLIENT TRACKING ON`.

The main connection’s bootstrap path owns that command when tracking is enabled. Server support and permission remain dependent on the Redis endpoint and connection bootstrap result.

## **17.4 Lazy public creation**

Even when the constructor does not create a cache, a later call to:

```js
client.trackingCache(options)
```

creates one and stores it in `_trackingCache`.

---

# **18. JSON Stringify Configuration and Lazy Workers**

The constructor parses:

```txt
options.json.stringify
```

and stores its policy in internal fields.

It explicitly leaves:

```js
this._jsonStringifyPool = null;
```

Therefore enabling JSON offload does not spawn workers during client construction.

## **18.1 Client-side JSON policy defaults**

| Setting              | Client-side default | Current normalization                                                       |   |   |
| -------------------- | ------------------: | --------------------------------------------------------------------------- | - | - |
| `enabled`            |             `false` | Boolean coercion of `json.stringify.enabled`                                |   |   |
| `mode`               |              `auto` | `always`, `never`, or otherwise auto-like behavior                          |   |   |
| `thresholdBytes`     |             `65536` | Minimum `0`, although numeric `0` falls through to the default because of ` |   | ` |
| `arrayThreshold`     |              `4096` | Minimum `64`                                                                |   |   |
| `objectKeyThreshold` |              `1024` | Minimum `16`                                                                |   |   |
| `workers`            |         `undefined` | Worker pool computes a CPU-based default later                              |   |   |
| `maxInFlight`        |              `4096` | Minimum `128`                                                               |   |   |
| `overflow`           |              `sync` | Stored without client-side validation                                       |   |   |
| `workerOptions`      |                `{}` | Takes precedence over legacy `serialization`                                |   |   |

## **18.2 Forwarded pool settings**

The client stores these for eventual `JsonStringifyPool` construction:

```txt
workers
maxInFlight
maxWorkerInFlight
maxQueued
maxQueuedBytes
overflow
strategy
timeoutMs
closeTimeoutMs
respawn
maxRespawnsPerWorker
respawnWindowMs
respawnBackoffMs
respawnBackoffMaxMs
workerOptions
```

## **18.3 First offload creates the pool**

The pool is created by the internal `_getJsonStringifyPool()` path.

At that time, `JsonStringifyPool`:

1. Computes its normalized worker count.
2. Allocates its job queue and metrics state.
3. Spawns every configured worker immediately.

When `workers` is absent, the pool computes:

```txt
min(4, max(1, available CPU count - 1))
```

with a minimum of one worker.

## **18.4 No constructor-time worker overhead**

These options alone do not create a worker:

```js
const redis = new RawNodeRedis({
  json: {
    stringify: {
      enabled: true,
      mode: 'auto',
    },
  },
  autoConnect: false,
  lazyConnect: true,
});
```

Workers appear only after `publishJSON()` selects or is forced onto the offload path.

---

# **19. Pub/Sub Manager Construction**

The constructor always creates:

```js
this.pubsub = new PubSubManager(options, callback);
```

The callback forwards Pub/Sub manager events through:

```js
this.emit(event, ...args);
```

This is distinct from the client’s `_emitSafe()` path.

## **19.1 Immediate allocations**

`PubSubManager` constructs:

* Active channel, pattern, and sharded-channel sets.
* Compatibility handler maps.
* Internal subscription-record maps.
* Subscription-handle map.
* Handler backlog array.
* Metrics.
* A slot array of length `pubsub.poolSize`.

Each slot contains:

```txt
conn = null
channel map
pattern map
sharded map
```

## **19.2 No subscriber socket at client construction**

Even with:

```js
pubsub: {
  poolSize: 8,
}
```

the constructor allocates eight slot records, not eight connections.

A slot-specific `RedisConnection` is created only when a subscription is assigned to that slot.

The first subscription for a slot causes the Pub/Sub manager to:

1. Construct a subscriber `RedisConnection`.
2. Disable publisher and role behavior for that connection.
3. Set manual/lazy connection options internally.
4. Attach Pub/Sub listeners.
5. Call `connect()`.

## **19.3 Current Pub/Sub construction defaults**

| Setting                 |       Default |
| ----------------------- | ------------: |
| `poolSize`              |           `1` |
| `maxHandlerConcurrency` |          `64` |
| `maxBacklog`            |       `10000` |
| Handler overflow        | `drop-oldest` |
| Handler timeout         |           `0` |
| JSON parse threshold    | `65536` bytes |
| JSON overflow           |      `reject` |
| JSON maximum in flight  |        `4096` |
| Preserve JSON order     |        `true` |

The JSON parse pool inside `PubSubManager` is also lazy:

```js
this._jsonPool = null;
```

---

# **20. Auto-Connect and Lazy-Connect Semantics**

The normalized defaults are:

```txt
autoConnect = true
lazyConnect = false
```

The constructor’s `_init()` method starts connections only when:

```txt
autoConnect !== false
and
lazyConnect !== true
```

## **20.1 Connection matrix**

| `autoConnect` | `lazyConnect` | Main connection starts during construction? | Publisher starts during construction? |
| ------------: | ------------: | ------------------------------------------: | ------------------------------------: |
|        `true` |       `false` |                                         Yes |                     Yes, when enabled |
|       `false` |       `false` |                                          No |                                    No |
|        `true` |        `true` |                                          No |                                    No |
|       `false` |        `true` |                                          No |                                    No |

`lazyConnect: true` suppresses automatic connection even when `autoConnect` remains true.

## **20.2 Boolean handling**

These two options use exact boolean checks:

```js
options.autoConnect = options.autoConnect !== false;
options.lazyConnect = options.lazyConnect === true;
```

Use real booleans:

```js
autoConnect: false
lazyConnect: true
```

A string such as `"false"` does not disable `autoConnect`.

## **20.3 Order when both connections are enabled**

During `_init()`:

```txt
publisher listeners are installed
publisher.connect() is called
main disconnect/response listeners are installed
main connection.connect() is called
```

The publisher connection attempt therefore begins before the main connection attempt.

## **20.4 Construction can initiate network activity**

With default settings:

```js
const redis = new RawNodeRedis();
```

the constructor begins a network connection before returning the instance.

Construction remains synchronous; it does not wait for:

* TCP connection
* TLS negotiation
* Authentication
* Database selection
* Client configuration
* Redis readiness

## **20.5 Deterministic listener-first construction**

Use manual/lazy construction when event handlers must be installed before any connection attempt:

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('ready', () => {
  console.log('Redis is ready');
});

redis.on('reconnecting', ({ attempt, delay } = {}) => {
  console.log({ attempt, delay });
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

try {
  await redis.connectAsync();
} finally {
  await redis.close({ drain: true });
}
```

---

# **21. Default Construction Footprints**

## **21.1 Default `compat` client**

Immediately after:

```js
const redis = new RawNodeRedis();
```

the current implementation has:

| Resource                 | Default state                       |
| ------------------------ | ----------------------------------- |
| Main connection object   | Present                             |
| Main socket attempt      | Started                             |
| Publisher connection     | Absent                              |
| Subscriber connections   | Absent                              |
| Role pools               | Absent                              |
| JSON workers             | Absent                              |
| Tracking cache           | Absent                              |
| Pending reply queue      | Present and empty                   |
| Script registry          | Present with four primitive scripts |
| Stream consumers         | None                                |
| Function libraries       | None                                |
| Pub/Sub slots            | One idle slot                       |
| Flight-recorder capacity | `512`                               |
| Client metrics           | Present                             |
| Tombstone timer          | Absent                              |

## **21.2 Default `enterprise` client**

```js
const redis = new RawNodeRedis({
  profile: 'enterprise',
});
```

changes policy and observability defaults but does not automatically create role pools.

| Resource                     | Enterprise default state |
| ---------------------------- | ------------------------ |
| Main socket attempt          | Started                  |
| Publisher                    | Absent                   |
| Role-pool registry           | Empty                    |
| Role clients                 | None                     |
| Tracking cache               | Absent                   |
| JSON workers                 | None                     |
| Pub/Sub connections          | None                     |
| Flight-recorder capacity     | `2048`                   |
| Timer unref default          | Enabled                  |
| Primitive script definitions | Four                     |

## **21.3 Manual, no-socket construction**

```js
const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});
```

creates all constructor-owned in-memory objects but opens no main or publisher socket.

A later Pub/Sub subscription can still create its own subscriber connection, and script preloading can still enqueue commands if explicitly enabled.

## **21.4 Publisher-enabled construction**

```js
const redis = new RawNodeRedis({
  publisher: {
    enabled: true,
    useForPublish: true,
  },
});
```

creates two connection objects and, under the default auto-connect policy, starts two socket connection attempts.

## **21.5 Tracking-enabled construction**

```js
const redis = new RawNodeRedis({
  protocol: 3,
  tracking: {
    enabled: true,
    cache: {
      maxEntries: 5000,
      maxBytes: 16 * 1024 * 1024,
    },
  },
});
```

creates one local tracking cache but no extra socket.

The main connection remains responsible for server-side tracking bootstrap.

---

# **22. Resource Creation by Feature**

| Feature configuration          | Immediate construction effect          | Deferred effect                                        |
| ------------------------------ | -------------------------------------- | ------------------------------------------------------ |
| `publisher.enabled: true`      | Constructs a second `RedisConnection`  | Socket starts according to top-level connection policy |
| `roles.enabled: true`          | No pool or client created              | Pool appears on first role use                         |
| `tracking.enabled: true`       | Constructs cache and installs listener | Tracking command occurs during connection bootstrap    |
| `json.stringify.enabled: true` | Stores policy only                     | Pool and workers appear on first selected offload      |
| `pubsub.poolSize: N`           | Allocates `N` slot records             | Connections appear on subscription demand              |
| `scripts.preload: true`        | Schedules preload microtask            | Script commands execute or queue after construction    |
| `streams` options              | Constructs manager                     | Consumers appear only when started                     |
| `functions` options            | Constructs registry manager            | Loads occur only through Function APIs                 |
| `primitives` options           | Defines four local scripts             | Redis execution occurs only when a primitive is used   |
| `observability.historyLimit`   | Allocates recorder ring size           | Entries populate as operations occur                   |
| `health` options               | Stores thresholds                      | Evaluated when health data is requested                |

---

# **23. Construction-Time Errors**

| Error / Code                                                 | Origin                                      | Trigger                                                       | Delivery                                                  |
| ------------------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------- |
| `RedisConfigurationError` / `REDIS_URL_PROTOCOL_UNSUPPORTED` | Option normalization                        | URL scheme is not `redis:`, `rediss:`, or `redis+unix:`       | Synchronous throw                                         |
| `RedisConfigurationError` / `REDIS_TLS_REQUIRED`             | Option normalization                        | Password violates `requireTlsForPassword` policy              | Synchronous throw                                         |
| Native URL parsing error                                     | Node `URL` implementation                   | Scheme-like URL is malformed                                  | Synchronous throw                                         |
| `ScriptManagerError` / `SCRIPT_INVALID_SOURCE`               | Built-in primitive script registration      | Script limits reject a built-in primitive definition          | Synchronous throw                                         |
| Parser/configuration error from delegated constructor        | Supporting module                           | Invalid delegated parser or connection value                  | Synchronous throw where supporting constructor rejects it |
| Connection/bootstrap error                                   | `RedisConnection` after auto-connect starts | TCP, TLS, authentication, selection, or configuration failure | Asynchronous connection behavior                          |

Because construction is synchronous, a synchronous error means no usable client instance is returned.

## **23.1 Normalization is not full validation**

`RawNodeRedis` calls:

```js
normalizeRedisOptions()
```

It does not call:

```js
validateRedisOptions()
```

Normalization can coerce or fall back from some invalid values. It does not enforce every rule checked by the separate validator.

For example:

* An invalid protocol value falls back to the profile protocol.
* Construction does not run the validator’s explicit port-range report.
* Some transport options are normalized later by `RedisConnection`.

Applications requiring a preflight validation result can use the package configuration surface:

```js
import { RawNodeRedis } from 'rawnode-redis';
import { validateRedisOptions } from 'rawnode-redis/config';

const candidate = {
  host: 'cache.internal',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
};

const validation = validateRedisOptions(candidate);

if (!validation.ok) {
  throw new Error(
    validation.errors
      .map(({ code, message }) => `${code}: ${message}`)
      .join('\n')
  );
}

const redis = new RawNodeRedis(validation.options);

redis.on('error', (error) => {
  console.error(error);
});

try {
  await redis.connectAsync();
} finally {
  await redis.close({ drain: true });
}
```

---

# **24. Construction Patterns**

## **24.1 Minimal manually managed client**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

try {
  await redis.connectAsync();

  const pong = await redis.sendCommand(['PING']);
  console.log(pong);
} finally {
  await redis.close({ drain: true });
}
```

### **Resources**

* One main connection object.
* One main socket after `connectAsync()`.
* No publisher, subscriber socket, role pool, tracking cache, or JSON worker.

## **24.2 Enterprise policy without eager role connections**

```js
const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});
```

This enables enterprise role policy and defaults, but role pools remain absent until a role API is used.

## **24.3 Dedicated publisher without automatic sockets**

```js
const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  publisher: {
    enabled: true,
    useForPublish: true,
    replyOff: true,
    writeOnly: true,
    name: 'orders-publisher',
  },
});
```

At this point:

```txt
main connection object: present
publisher connection object: present
open sockets: none
```

Calling:

```js
await redis.connectAsync();
```

starts both existing connection objects through `connect()`.

## **24.4 Tracking cache with bounded local memory**

```js
const redis = new RawNodeRedis({
  protocol: 3,
  tracking: {
    enabled: true,
    mode: 'optin',
    cache: {
      maxEntries: 5000,
      maxBytes: 32 * 1024 * 1024,
      ttlMs: 30_000,
    },
  },
  autoConnect: false,
  lazyConnect: true,
});
```

Construction creates the local cache and its invalidation listener. Redis tracking activation remains part of connection bootstrap.

## **24.5 JSON offload configured but still lazy**

```js
const redis = new RawNodeRedis({
  json: {
    stringify: {
      enabled: true,
      mode: 'auto',
      thresholdBytes: 128 * 1024,
      maxInFlight: 1024,
      overflow: 'reject',
    },
  },
  autoConnect: false,
  lazyConnect: true,
});

console.log(redis.snapshot().jsonStringify.pool); // null

await redis.close({ drain: false });
```

No worker pool exists until an eligible `publishJSON()` call requests it.

## **24.6 Reduced internal observability allocation**

```js
const redis = new RawNodeRedis({
  observability: {
    enabled: false,
    metrics: false,
    historyLimit: 0,
  },
  autoConnect: false,
  lazyConnect: true,
});
```

This disables the internal `RedisObservability` metric and flight-recorder paths. The client’s fixed basic metrics record remains present.

---

# **25. Confirmed Construction Boundaries**

## **25.1 `client.options` is configuration state, not a live control plane**

Mutating it does not reconstruct:

* The main connection.
* The publisher connection.
* The parser.
* The Pub/Sub slot layout.
* The existing tracking cache.
* The observability recorder.
* The JSON pool, if already created.

## **25.2 Role enablement does not eagerly create sockets**

Even the enterprise profile creates only an empty role-pool map.

Role pool creation and duplicate-client creation are deferred until role acquisition.

## **25.3 Pub/Sub capacity is not socket count at construction**

`pubsub.poolSize` controls slot allocation. Subscriber connections remain `null` until subscriptions are registered.

## **25.4 JSON enablement is not worker creation**

`json.stringify.enabled` only enables policy evaluation. Workers are spawned when the lazy pool is first requested.

## **25.5 Tracking cache creation is local**

It creates local memory and an event listener. It does not independently prove that the server accepted client tracking.

## **25.6 The pending queue is not bounded by `maxPendingCommands`**

The current queue is unbounded at construction. `maxPendingCommands` feeds health thresholds, not queue admission.

## **25.7 Publisher construction is opt-in, publisher routing is separately opt-in**

`publisher.enabled` creates the connection.

`publisher.useForPublish` controls whether normal `publish()` attempts that route.

`publishFast()` directly requires the publisher connection.

## **25.8 Construction does not await readiness**

A successfully returned instance can still be:

```txt
wait
connecting
tls_connecting
bootstrapping
authenticating
selecting
configuring
```

Readiness belongs to the asynchronous lifecycle.

## **25.9 Direct construction does not select Cluster or Sentinel**

The normalized `driver` value does not alter the class instantiated by `new RawNodeRedis()`.

Use the package factory for topology selection.

---

# **26. Chapter Summary**

`RawNodeRedis` construction is a two-stage process:

```txt
Normalize configuration
        │
        ▼
Build the orchestration graph
```

The normalized configuration is assembled using:

```txt
profile < URL < explicit input
```

The constructor then creates the main connection, pending queue, protocol demultiplexer, observability components, health object, feature managers, and Pub/Sub manager. A dedicated publisher and tracking cache are conditional. Role pools, Pub/Sub connections, and JSON workers are lazy.

Under the default configuration, the constructor begins a main socket connection attempt before returning. Manual construction with:

```js
{
  autoConnect: false,
  lazyConnect: true,
}
```

creates the in-memory client graph without opening sockets and allows event listeners to be attached before `connectAsync()`.

The most important resource distinctions are:

```txt
publisher.enabled      ─► creates another connection object
roles.enabled          ─► does not create a pool yet
pubsub.poolSize        ─► creates slot records, not sockets
tracking.enabled       ─► creates a local cache
json.stringify.enabled ─► stores policy, not workers
scripts.preload        ─► schedules asynchronous preload work
```

Reply: “Begin Chapter 3” to continue.
