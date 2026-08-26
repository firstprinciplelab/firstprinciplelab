# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 2 — Construction, Startup-Node Normalization, Options, and Owned Resources**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/observability/index.js`, `src/redis/utils/scripts.js`, `src/redis/utils/streams.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/features/primitives/index.js`, `src/redis/features/streams/EnterpriseStreams.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter. 

# **1. Construction Overview**

A `RedisCluster` instance is constructed synchronously from:

1. One startup-node value or an array of startup-node values.
2. An optional configuration object.
3. A set of internally created coordinators, managers, compatibility structures, metrics, and event forwarders.

Construction itself does not return a Promise. The constructor either returns a `RedisCluster` instance or throws synchronously when no usable startup node remains after local normalization.

Unless automatic connection is disabled, construction also schedules `connect()` through `queueMicrotask()`. The network connection attempt therefore begins after the current synchronous JavaScript stack, not inside the constructor call itself.

```js
new RedisCluster(startupNodes, options = {})
```

The module-local factory is a direct constructor wrapper:

```js
createCluster(nodes, options = {})
```

```js
export function createCluster(nodes, options = {}) {
  return new RedisCluster(nodes, options);
}
```

| Surface                                   | Classification                 | Return         | Synchronous failure                                              | Connection behavior                     |
| ----------------------------------------- | ------------------------------ | -------------- | ---------------------------------------------------------------- | --------------------------------------- |
| `new RedisCluster(startupNodes, options)` | Public constructor             | `RedisCluster` | May throw during normalization or delegated manager construction | May schedule `connect()` in a microtask |
| `createCluster(nodes, options)`           | Package-public subpath factory | `RedisCluster` | Propagates constructor errors                                    | Exactly the same as direct construction |
| `RedisCluster` default export             | Package-public subpath export  | Constructor    | Same as named class                                              | Same as named class                     |

The current package surface exposes the class, default export, factory, and `ClusterTopology` through `rawnode-redis/cluster`. 

---

# **2. Constructor Signature**

```js
new RedisCluster(startupNodes, options = {})
```

## **2.1 Parameters**

| Parameter      | Required | Accepted by this constructor | Purpose                                                                                     |
| -------------- | -------: | ---------------------------- | ------------------------------------------------------------------------------------------- |
| `startupNodes` |      Yes | A single value or an array   | Supplies initial endpoints for topology discovery                                           |
| `options`      |       No | Object; defaults to `{}`     | Configures cluster coordination and forwards selected configuration to supporting resources |

The constructor does not explicitly verify that `options` is a plain object. It immediately reads properties from it and uses object spread syntax.

## **2.2 Return and side effects**

| Behavior                                        | Result                        |
| ----------------------------------------------- | ----------------------------- |
| Return value                                    | A `RedisCluster` instance     |
| Promise returned                                | No                            |
| Input startup array mutated                     | No                            |
| Input startup objects mutated                   | No                            |
| Input `options` object mutated                  | No                            |
| New objects allocated                           | Yes                           |
| Per-node clients created synchronously          | No                            |
| TCP sockets opened synchronously by this module | No                            |
| Automatic connection potentially scheduled      | Yes                           |
| Event listeners installed                       | Yes, on the new node registry |
| Managers constructed                            | Yes                           |

> **Construction is synchronous; connection may not be**
>
> A successfully returned instance may already have a queued auto-connect microtask. Use `autoConnect: false` or `lazyConnect: true` when no connection attempt should begin automatically.

---

# **3. Startup-Node Normalization**

Before creating any registry or manager, the constructor calls the module-local `normalizeNodes()` function:

```js
function normalizeNodes(input) {
  const list = Array.isArray(input) ? input : [input];

  return list
    .filter(Boolean)
    .map((node) => {
      if (typeof node === 'string') {
        const index = node.lastIndexOf(':');

        return index > 0 && node.indexOf(':') === index
          ? {
              host: node.slice(0, index),
              port: Number(node.slice(index + 1)) || 6379,
            }
          : {
              host: node,
              port: 6379,
            };
      }

      return {
        host: node.host || node.hostname,
        port: Number(node.port) || 6379,
      };
    })
    .filter((node) => node.host);
}
```

This is a deliberately narrow constructor-level normalizer. It is not the package’s general Redis URL or endpoint parser. 

## **3.1 Normalization algorithm**

```txt
startupNodes
     │
     ├─ array? ─► use that array
     │
     └─ otherwise ─► wrap as [startupNodes]
                     │
                     ▼
              remove falsey entries
                     │
                     ▼
       ┌─────────────┴─────────────┐
       │                           │
     string                      object
       │                           │
       ▼                           ▼
exactly one ":"?            host || hostname
       │                    Number(port) || 6379
       ├─ yes: split
       └─ no: whole string
              as host
                     │
                     ▼
             remove entries
             without a host
```

## **3.2 Supported local forms**

| Input                                            | Stored result                              |
| ------------------------------------------------ | ------------------------------------------ |
| `'redis-a.internal'`                             | `{ host: 'redis-a.internal', port: 6379 }` |
| `'redis-a.internal:7000'`                        | `{ host: 'redis-a.internal', port: 7000 }` |
| `{ host: 'redis-a.internal', port: 7000 }`       | `{ host: 'redis-a.internal', port: 7000 }` |
| `{ hostname: 'redis-a.internal', port: '7000' }` | `{ host: 'redis-a.internal', port: 7000 }` |
| `[null, 'redis-a:7000', false]`                  | `[{ host: 'redis-a', port: 7000 }]`        |
| `{ host: 'redis-a.internal' }`                   | `{ host: 'redis-a.internal', port: 6379 }` |

The result is always a newly allocated array containing newly allocated `{ host, port }` objects.

## **3.3 String splitting rule**

A string is split into host and port only when:

```js
node.lastIndexOf(':') > 0 &&
node.indexOf(':') === node.lastIndexOf(':')
```

In practical terms, the string must contain exactly one colon, and that colon cannot be its first character.

| Input                 | Constructor interpretation             |
| --------------------- | -------------------------------------- |
| `'host:7000'`         | Host `host`, port `7000`               |
| `'host:not-a-port'`   | Host `host`, port `6379`               |
| `'host:0'`            | Host `host`, port `6379`               |
| `'host:-1'`           | Host `host`, port `-1`                 |
| `'host:7000:extra'`   | Entire string is the host; port `6379` |
| `'2001:db8::1'`       | Entire string is the host; port `6379` |
| `'redis://host:7000'` | Entire string is the host; port `6379` |

> **No URL parser is used here**
>
> The target constructor does not parse Redis URLs, schemes, credentials, database components, bracketed IPv6 endpoint syntax, comma-separated seed strings, or Unix-domain socket paths.

The package-root `createCluster()` is a separate factory implementation that performs broader seed normalization before constructing `RedisCluster`. Those package-root input forms must not be assumed for the module-local `rawnode-redis/cluster` factory, which directly invokes the constructor.

## **3.4 Object normalization**

For object inputs, only these fields are read:

```txt
host
hostname
port
```

The stored object is rebuilt as:

```js
{
  host: node.host || node.hostname,
  port: Number(node.port) || 6379,
}
```

Consequences include:

* `host` takes precedence over `hostname` when `host` is truthy.
* A string port such as `'7000'` becomes the number `7000`.
* A falsey or non-numeric port becomes `6379`.
* A negative or fractional numeric port is not rejected by `normalizeNodes()`.
* Extra fields on an individual startup-node object are not copied into `startupNodes`.
* A path-only object is removed because it has no `host` or `hostname`.
* Duplicate endpoints are not deduplicated.
* Startup-node strings are not trimmed.

Later registry endpoint normalization may reject invalid endpoint objects when a connection is attempted, but the cluster constructor itself performs no integer-range validation for ports.

## **3.5 Empty-result error**

After normalization:

```js
if (!this.startupNodes.length) {
  throw new RedisTopologyError(
    'Redis Cluster requires at least one startup node.',
    { code: 'REDIS_CLUSTER_SEEDS_REQUIRED' },
  );
}
```

| Error                          | Trigger                                             | Delivery                      |
| ------------------------------ | --------------------------------------------------- | ----------------------------- |
| `REDIS_CLUSTER_SEEDS_REQUIRED` | No truthy entry with a resulting `host`             | Synchronous constructor throw |
| Message                        | `Redis Cluster requires at least one startup node.` | Exact source-defined message  |

Examples that produce this error include:

```js
new RedisCluster([]);
new RedisCluster(null);
new RedisCluster([false, undefined, '']);
new RedisCluster([{ port: 7000 }]);
```

---

# **4. Effective Option Resolution**

The constructor creates a new `this.options` object in three stages.

```txt
Built-in coordinator defaults
              │
              ▼
     top-level ...options
              │
              ▼
options.cluster allowlisted overrides
              │
              ▼
      effective this.options
```

## **4.1 Stage 1 — Built-in defaults**

```js
{
  maxRedirects: 8,
  maxTransientRetries: 3,
  retryDelayMs: 25,
  retryDelayMaxMs: 500,
  topologyRefreshIntervalMs: 30_000,
  requireFullCoverage: true,
  preferClusterShards: true,
  readPolicy: 'master',
  unknownClusterKeys:
    options.commandPolicy?.unknownClusterKeys || 'fallback',
}
```

## **4.2 Stage 2 — Top-level options**

The complete input object is spread over those defaults:

```js
this.options = {
  // defaults...
  ...options,
};
```

Any top-level property with the same name replaces its built-in value.

## **4.3 Stage 3 — Nested cluster overrides**

The constructor then creates a shallow copy:

```js
this.options.cluster = {
  ...(options.cluster || {}),
};
```

Only the following nested keys are promoted to top-level effective options:

```txt
maxRedirects
maxTransientRetries
retryDelayMs
retryDelayMaxMs
topologyRefreshIntervalMs
requireFullCoverage
preferClusterShards
readPolicy
unknownClusterKeys
```

Promotion occurs when the nested value is not `undefined`:

```js
if (this.options.cluster[key] !== undefined) {
  this.options[key] = this.options.cluster[key];
}
```

Therefore `null`, `false`, `0`, and `''` are all explicit nested overrides.

```js
const cluster = new RedisCluster(nodes, {
  maxRedirects: 4,
  readPolicy: 'master',

  cluster: {
    maxRedirects: 12,
    readPolicy: 'prefer-replica',
  },

  autoConnect: false,
  lazyConnect: true,
});

console.log(cluster.options.maxRedirects); // 12
console.log(cluster.options.readPolicy);   // 'prefer-replica'

await cluster.close({ drain: false });
```

The nested `cluster` values win for the allowlisted keys. 

---

# **5. Coordinator Option Defaults**

The following defaults are established directly by this module.

| Option                      | Expected role                                         |               Built-in or computed default | Nested `cluster` override | Constructor validation |     |      |
| --------------------------- | ----------------------------------------------------- | -----------------------------------------: | ------------------------: | ---------------------- | --- | ---- |
| `maxRedirects`              | Maximum routed redirect-loop setting                  |                                        `8` |                       Yes | None                   |     |      |
| `maxTransientRetries`       | Maximum transient retries                             |                                        `3` |                       Yes | None                   |     |      |
| `retryDelayMs`              | Initial transient retry delay                         |                                       `25` |                       Yes | None                   |     |      |
| `retryDelayMaxMs`           | Maximum transient retry delay                         |                                      `500` |                       Yes | None                   |     |      |
| `topologyRefreshIntervalMs` | Periodic topology refresh interval                    |                                   `30_000` |                       Yes | None                   |     |      |
| `requireFullCoverage`       | Requests full slot coverage from topology parsing     |                                     `true` |                       Yes | None                   |     |      |
| `preferClusterShards`       | Attempts `CLUSTER SHARDS` before fallback             |                                     `true` |                       Yes | None                   |     |      |
| `readPolicy`                | Default node-selection policy                         |                                 `'master'` |                       Yes | None                   |     |      |
| `unknownClusterKeys`        | Unknown command-key policy delegated to keyspec logic | `options.commandPolicy?.unknownClusterKeys |                           | 'fallback'`            | Yes | None |

## **5.1 `unknownClusterKeys` precedence**

This option has a computed starting value before the top-level spread:

```txt
options.commandPolicy.unknownClusterKeys
              │
              └─ falsey/missing ─► 'fallback'
                           │
                           ▼
          top-level options.unknownClusterKeys
                           │
                           ▼
       options.cluster.unknownClusterKeys
```

For example:

```js
const cluster = new RedisCluster(nodes, {
  commandPolicy: {
    unknownClusterKeys: 'reject',
  },

  unknownClusterKeys: 'fallback',

  cluster: {
    unknownClusterKeys: 'reject',
  },

  autoConnect: false,
  lazyConnect: true,
});

console.log(cluster.options.unknownClusterKeys); // 'reject'

await cluster.close({ drain: false });
```

## **5.2 No constructor-level range validation**

The constructor stores option values without validating ranges or normalizing types.

Later code may apply local conversion or exact-boolean checks. Examples include:

* `Number(options.maxRedirects)` in routed execution.
* `Number(options.topologyRefreshIntervalMs)` when scheduling refresh.
* `requireFullCoverage === true` when constructing topology.
* `preferClusterShards !== false` when choosing the discovery command.
* String conversion and lowercasing for `readPolicy`.

An invalid value may therefore be accepted during construction and fail, disable behavior, or produce unusual behavior later.

---

# **6. Additional Options Read by the Coordinator**

The following options do not all have built-in defaults in this constructor, but the target reads them directly during construction or subsequent coordinator operations.

| Option                    | Direct use in this module                                           | Default behavior when absent                                            |
| ------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `autoConnect`             | Controls constructor-scheduled `connect()`                          | Auto-connect is enabled unless exactly `false`                          |
| `lazyConnect`             | Suppresses constructor-scheduled `connect()`                        | Lazy mode is off unless exactly `true`                                  |
| `mapEndpoint`             | Preferred endpoint mapper passed to the registry                    | Falls back to `options.cluster?.mapEndpoint`                            |
| `observability`           | Passed to `RedisObservability`                                      | Object is created; `enabled` is treated as on unless explicitly `false` |
| `scripts`                 | Passed to `ScriptManager`                                           | `{}`                                                                    |
| `streams`                 | Passed to `StreamManager`                                           | `{}`                                                                    |
| `functions`               | Passed to `FunctionManager`                                         | `{}`                                                                    |
| `primitives`              | Passed to `RedisPrimitives`                                         | `{}`                                                                    |
| `allowTopologyRegression` | Permits replacing complete topology with incomplete topology        | Regression is rejected unless exactly `true`                            |
| `topologyMaxAgeMs`        | Used later by `health()`                                            | Derived later from refresh interval                                     |
| `protocol`                | Returned by the `protocol` getter                                   | Getter returns `2` when value is falsey                                 |
| `tls`                     | Reflected by `capabilities()` and forwarded to node clients         | Falsey capability flag                                                  |
| `username`                | Reflected by `capabilities()` and forwarded                         | No ACL flag from username                                               |
| `password`                | Reflected by `capabilities()` and forwarded                         | No ACL flag from password                                               |
| `commandPolicy`           | Supplies the computed `unknownClusterKeys` default and is forwarded | No constructor-owned policy object is created                           |

> **Reported options versus proven transport behavior**
>
> The cluster coordinator stores and forwards options such as `tls`, `username`, and `password`. Actual authentication, encryption, socket, bootstrap, and protocol behavior belongs to the standalone clients created through `ClusterNodeRegistry`.

---

# **7. Shallow-Copy Semantics**

`this.options` is a new top-level object, but it is not deeply cloned or frozen.

```js
const commandPolicy = {
  unknownClusterKeys: 'fallback',
};

const options = {
  commandPolicy,
  autoConnect: false,
};

const cluster = new RedisCluster('redis-a:7000', options);

commandPolicy.unknownClusterKeys = 'reject';

// The nested object is shared by reference:
console.log(cluster.options.commandPolicy.unknownClusterKeys); // 'reject'

await cluster.close({ drain: false });
```

## **7.1 Copy behavior**

| Value                       | Copy behavior                |
| --------------------------- | ---------------------------- |
| Top-level `options` object  | New shallow object           |
| `options.cluster`           | New shallow object           |
| Other nested option objects | Shared by reference          |
| Startup-node array          | New array                    |
| Startup-node objects        | New `{ host, port }` objects |
| Effective options           | Mutable                      |
| Startup-node list           | Mutable                      |
| Compatibility arrays/maps   | Mutable                      |

The constructor does not call `Object.freeze()` on `startupNodes`, `options`, or its visible operational state.

> **Operational caution**
>
> Mutating `cluster.options`, `cluster.startupNodes`, or their nested objects after construction can change later coordinator behavior. The module does not establish such mutation as a stable configuration API.

---

# **8. Registry Construction**

After setting the initial lifecycle fields, the constructor creates one `ClusterNodeRegistry`:

```js
this.registry = new ClusterNodeRegistry({
  ...options,

  clientOptions: {
    ...options,
    driver: 'standalone',
  },

  mapEndpoint:
    options.mapEndpoint ||
    options.cluster?.mapEndpoint,
});
```

The registry receives the original constructor options, not the coordinator’s fully resolved `this.options` object.

This distinction means that coordinator defaults such as `maxRedirects` and `topologyRefreshIntervalMs` are stored on `RedisCluster`, but they are not automatically copied into the registry’s `clientOptions` unless the caller supplied them.

## **8.1 Registry configuration flow**

```txt
original constructor options
          │
          ├─► spread into registry options
          │
          ├─► clientOptions
          │       └─ original options
          │          + driver: 'standalone'
          │
          └─► mapEndpoint
                  ├─ top-level options.mapEndpoint when truthy
                  └─ otherwise options.cluster.mapEndpoint
```

## **8.2 Endpoint-mapper precedence**

Unlike the scalar cluster-option allowlist, endpoint mapping uses:

```js
options.mapEndpoint || options.cluster?.mapEndpoint
```

Therefore:

* A truthy top-level `mapEndpoint` wins.
* A falsey top-level value falls back to `options.cluster.mapEndpoint`.
* No mapper is created when neither value is supplied.
* The mapper is delegated to `ClusterNodeRegistry` and supporting endpoint utilities.

## **8.3 No per-node client is created by the registry constructor**

A newly constructed registry initializes:

```txt
clients   Map
metadata  Map
closed    false
```

It does not immediately create a standalone `RawNodeRedis` client.

A node client is created later when the cluster asks the registry for an endpoint through operations such as `get()` or `getByEndpoint()`. The current registry then forces that node client into standalone mode, disables its own automatic connection, disables its publisher connection, and explicitly awaits `connectAsync()`. 

```txt
new RedisCluster()
      │
      ▼
new ClusterNodeRegistry()
      │
      ├─ clients = empty Map
      ├─ metadata = empty Map
      └─ no node client yet
                 │
                 ▼ later
       registry.get(node)
                 │
                 ▼
       create standalone client
                 │
                 ▼
       await client.connectAsync()
```

## **8.4 Custom client factory**

Because the original `options` object is spread into the registry options, a supplied `clientFactory` is available to `ClusterNodeRegistry`.

The current registry uses:

```js
options.clientFactory ||
((clientOptions) => new RawNodeRedis(clientOptions))
```

The factory’s detailed contract belongs to `ClusterNodeRegistry`; it is not defined by `RedisCluster` itself.

---

# **9. Compatibility Properties**

Immediately after creating the registry, the constructor creates two explicitly marked compatibility surfaces.

## **9.1 `nodes`**

```js
this.nodes = this.registry.clients;
```

`nodes` is not a snapshot or copied map. It is the same live `Map` object used internally by the registry.

```js
cluster.nodes === cluster.registry.clients; // true
```

| Characteristic | Behavior                                             |
| -------------- | ---------------------------------------------------- |
| Initial type   | `Map`                                                |
| Initial size   | `0`                                                  |
| Identity       | Exact alias of `registry.clients`                    |
| Population     | Changes when registry clients are created or removed |
| Classification | Compatibility-visible surface                        |
| Stability      | Do not treat as a canonical long-term API contract   |

Directly mutating this map can break registry ownership and metadata consistency.

## **9.2 `slots`**

```js
this.slots = new Array(16_384).fill(null);
```

| Characteristic                  | Behavior                                           |
| ------------------------------- | -------------------------------------------------- |
| Type                            | Array                                              |
| Length                          | `16_384`                                           |
| Initial entries                 | All `null`                                         |
| Intended contents after rebuild | Existing registry client pointers for slot masters |
| Canonical topology              | No                                                 |
| Classification                  | Compatibility-visible surface                      |

The array does not initially contain slot-route descriptions. It contains no clients until topology is discovered and matching clients already exist in the registry.

Use `cluster.topology` for route data rather than treating `cluster.slots` as the canonical topology representation.

---

# **10. Initial Lifecycle and Coordination State**

The constructor initializes the following state before any connection attempt succeeds:

```js
this.status = 'wait';
this.ready = false;
this.topology = null;

this._connectPromise = null;
this._refreshPromise = null;
this._refreshTimer = null;
this._roundRobin = 0;
this._closed = false;
```

| Field             | Initial value | Purpose                              | Classification           |
| ----------------- | ------------: | ------------------------------------ | ------------------------ |
| `status`          |      `'wait'` | Current coordinator lifecycle status | Public operational state |
| `ready`           |       `false` | Readiness flag                       | Public operational state |
| `topology`        |        `null` | Current topology                     | Public operational state |
| `_connectPromise` |        `null` | Deduplicates active connection work  | 🔒 Internal              |
| `_refreshPromise` |        `null` | Coordinates topology refresh work    | 🔒 Internal              |
| `_refreshTimer`   |        `null` | Holds later periodic-refresh timer   | 🔒 Internal              |
| `_roundRobin`     |           `0` | Shared selection cursor              | 🔒 Internal              |
| `_closed`         |       `false` | Internal terminal/closing marker     | 🔒 Internal              |

No periodic topology interval exists at construction time. `_refreshTimer` remains `null` until a successful connection calls the internal refresh scheduler.

---

# **11. Observability Resources**

The constructor always creates a `RedisObservability` object:

```js
this._observability = new RedisObservability({
  ...(options.observability || {}),
  enabled: options.observability?.enabled !== false,
});
```

The `enabled` value passed to the supporting object is:

| Input                    | Passed `enabled` value |
| ------------------------ | ---------------------: |
| No observability options |                 `true` |
| `{ enabled: true }`      |                 `true` |
| `{ enabled: false }`     |                `false` |
| `{ enabled: null }`      |                 `true` |

The supporting `RedisObservability` constructor creates:

* An `AsyncLocalStorage` context unless one is supplied.
* A `RedisMetrics` instance unless one is supplied.
* A `FlightRecorder` instance unless one is supplied.

The observability object therefore exists even when its `enabled` option is false. Exact disabled behavior inside its metrics and flight-recorder dependencies belongs to those modules. 

## **11.1 Coordinator counters**

The cluster also creates its own internal counters:

```js
this._metrics = {
  commands: 0,
  errors: 0,
  moved: 0,
  ask: 0,
  transientRetries: 0,
  topologyRefreshes: 0,
  topologyFailures: 0,
  pipelines: 0,
  scatteredCommands: 0,
};
```

| Counter             | Initial value |
| ------------------- | ------------: |
| `commands`          |           `0` |
| `errors`            |           `0` |
| `moved`             |           `0` |
| `ask`               |           `0` |
| `transientRetries`  |           `0` |
| `topologyRefreshes` |           `0` |
| `topologyFailures`  |           `0` |
| `pipelines`         |           `0` |
| `scatteredCommands` |           `0` |

`_metrics` is internal. Its values are later copied into the public result of `metrics()`.

---

# **12. Manager and Wrapper Construction**

The constructor creates five visible integration objects in a fixed order:

```js
this.scripts = new ScriptManager(
  this,
  options.scripts || {},
);

this.streams = new StreamManager(
  this,
  options.streams || {},
);

this.functions = new FunctionManager(
  this,
  options.functions || {},
);

this.primitives = new RedisPrimitives(
  this,
  options.primitives || {},
);

this.enterpriseStreams = new EnterpriseStreams(
  this,
  this.streams,
);
```

## **12.1 Construction matrix**

| Property            | Constructed object  | Arguments                                   | Construction role           |     |                                           |
| ------------------- | ------------------- | ------------------------------------------- | --------------------------- | --- | ----------------------------------------- |
| `scripts`           | `ScriptManager`     | Cluster instance, `options.scripts          |                             | {}` | Script registry and execution integration |
| `streams`           | `StreamManager`     | Cluster instance, `options.streams          |                             | {}` | Redis Streams integration                 |
| `functions`         | `FunctionManager`   | Cluster instance, `options.functions        |                             | {}` | Redis Functions integration               |
| `primitives`        | `RedisPrimitives`   | Cluster instance, `options.primitives       |                             | {}` | Distributed primitive integration         |
| `enterpriseStreams` | `EnterpriseStreams` | Cluster instance, the same `streams` object | Higher-level stream wrapper |     |                                           |

These are visible manager properties, but their complete APIs and guarantees belong to their own modules.

## **12.2 `ScriptManager`**

The current `ScriptManager` constructor:

* Stores the cluster as its client.
* Normalizes its own script options.
* Creates a public script registry `Map`.
* Initializes internal load and metrics state.
* May queue a preload microtask when `options.scripts.preload` is enabled.

> **Auto-connect distinction**
>
> Disabling the cluster’s constructor-scheduled auto-connect does not by itself establish that every optional manager is idle. In particular, script preloading can schedule independent asynchronous work when explicitly enabled.

## **12.3 `StreamManager`**

The current stream manager stores:

* The cluster client reference.
* Its normalized options.
* A metrics object.
* A consumer map.

No stream consumer is started merely by constructing `RedisCluster`. 

## **12.4 `FunctionManager`**

The function manager creates in-memory registries for:

* Registered libraries.
* Loaded scopes.
* In-flight loads.
* Metrics and closed state.

No Redis Function library is loaded merely because the cluster object is constructed. 

## **12.5 `RedisPrimitives`**

The primitive manager stores the cluster and synchronously registers its built-in Lua script definitions through the already-created `ScriptManager`.

This mutates the cluster’s in-memory script registry during construction. It does not, by itself, prove that the scripts have been loaded onto any Redis node.

## **12.6 `EnterpriseStreams`**

`EnterpriseStreams` is a lightweight wrapper holding:

```txt
client   → the RedisCluster instance
streams  → the same StreamManager exposed as cluster.streams
```

It does not create a second `StreamManager`. 

---

# **13. Registry Event Forwarding**

Construction calls:

```js
this._forwardRegistryEvents();
```

This installs registry listeners that forward three node-level event families:

| Registry event      | Cluster event       | Cluster payload                     |
| ------------------- | ------------------- | ----------------------------------- |
| `node:error`        | `node:error`        | `{ id, error: args[0] }`            |
| `node:disconnect`   | `node:disconnect`   | The registry-provided `info` object |
| `node:reconnecting` | `node:reconnecting` | The registry-provided `info` object |

No node clients need to exist before these forwarding listeners are installed.

`node:ready` is emitted by the current registry, but this target’s `_forwardRegistryEvents()` does not forward it as a cluster event.

---

# **14. Automatic Connection Scheduling**

The constructor ends with:

```js
if (
  options.autoConnect !== false &&
  options.lazyConnect !== true
) {
  queueMicrotask(() => {
    this.connect().catch((error) => this._emitError(error));
  });
}
```

## **14.1 Auto-connect condition**

```txt
schedule auto-connect =
  autoConnect is not exactly false
  AND
  lazyConnect is not exactly true
```

| `autoConnect` | `lazyConnect` | Cluster schedules `connect()` |
| ------------- | ------------- | ----------------------------: |
| Omitted       | Omitted       |                           Yes |
| `true`        | `false`       |                           Yes |
| `true`        | Omitted       |                           Yes |
| Omitted       | `true`        |                            No |
| `false`       | Omitted       |                            No |
| `false`       | `false`       |                            No |
| `false`       | `true`        |                            No |

## **14.2 Microtask timing**

Because `queueMicrotask()` is used, this is safe:

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster([
  { host: '127.0.0.1', port: 7000 },
]);

// Runs before the queued cluster auto-connect callback.
cluster.on('error', (error) => {
  console.error('Cluster error:', error);
});
```

The listener is installed synchronously before the microtask queue is processed.

## **14.3 Auto-connect error handling**

The queued callback catches `connect()` rejection and calls:

```js
_emitError(error) {
  if (this.listenerCount('error')) {
    this.emit('error', error);
  }
}
```

For this constructor-scheduled path:

* The rejection does not escape the microtask as an unhandled rejection.
* An `error` event is emitted only when the cluster has an `error` listener.
* Without an `error` listener, this specific failure is not emitted by `_emitError()`.

This does not replace `seed:error` or other operational event handling documented in later chapters.

---

# **15. Construction Resource Model**

The constructor creates coordinator resources, not one permanent Redis connection.

```txt
new RedisCluster()
       │
       ├─ normalized startup-node array
       ├─ effective coordinator options
       ├─ lifecycle fields
       ├─ ClusterNodeRegistry
       │      ├─ empty clients Map
       │      └─ empty metadata Map
       ├─ compatibility nodes alias
       ├─ 16,384-entry null slot array
       ├─ observability object
       ├─ coordinator metrics
       ├─ ScriptManager
       ├─ StreamManager
       ├─ FunctionManager
       ├─ RedisPrimitives
       ├─ EnterpriseStreams
       ├─ registry event listeners
       └─ optional connect microtask
```

## **15.1 Synchronously created resources**

| Resource                  | Created during constructor | Network resource | Initial state                         |
| ------------------------- | -------------------------: | ---------------: | ------------------------------------- |
| EventEmitter base         |                        Yes |               No | No cluster listeners of its own       |
| `startupNodes`            |                        Yes |               No | Normalized endpoint list              |
| `options`                 |                        Yes |               No | Effective shallow configuration       |
| Registry                  |                        Yes |               No | Empty client and metadata maps        |
| `nodes`                   |                        Yes |               No | Alias of empty registry client map    |
| `slots`                   |                        Yes |               No | 16,384 `null` entries                 |
| Observability object      |                        Yes |               No | Supporting in-memory components       |
| Cluster metrics           |                        Yes |               No | All counters zero                     |
| Script manager            |                        Yes | No direct socket | In-memory registry                    |
| Stream manager            |                        Yes | No direct socket | No consumers started                  |
| Function manager          |                        Yes | No direct socket | Empty library/load registries         |
| Primitive manager         |                        Yes | No direct socket | Built-in scripts registered in memory |
| Enterprise stream wrapper |                        Yes |               No | References cluster and stream manager |
| Registry forwarders       |                        Yes |               No | Three event families attached         |

## **15.2 Deferred resources**

| Resource                           | Initial state              | Created later by                                     |
| ---------------------------------- | -------------------------- | ---------------------------------------------------- |
| Per-node `RawNodeRedis` clients    | None                       | `ClusterNodeRegistry.get()` / `getByEndpoint()`      |
| Node TCP/TLS connections           | None from this constructor | Per-node standalone client connection                |
| Cluster topology                   | `null`                     | Successful topology discovery                        |
| Compatibility slot client pointers | All `null`                 | Compatibility rebuild after topology changes         |
| Periodic topology timer            | `null`                     | Successful connection followed by refresh scheduling |
| Dedicated role leases              | None                       | Role acquisition                                     |
| Pub/Sub handles                    | None                       | Subscription methods                                 |
| Stream consumers                   | None                       | Stream processing APIs                               |
| Pipeline command groups            | None                       | A pipeline execution                                 |
| Redirect/retry history             | None                       | Routed command execution                             |

---

# **16. Public Connection and Protocol Getters**

Two public getters describe the coordinator’s construction model.

## **16.1 `connection`**

```js
get connection() {
  return null;
}
```

The getter always returns `null`.

This is intentional: a cluster coordinator does not own one representative connection. Actual node clients and their connections belong to `ClusterNodeRegistry`.

```js
const cluster = new RedisCluster(nodes, {
  autoConnect: false,
  lazyConnect: true,
});

console.log(cluster.connection); // null

await cluster.close({ drain: false });
```

## **16.2 `protocol`**

```js
get protocol() {
  return this.options.protocol || 2;
}
```

| Stored `this.options.protocol` | Getter result |
| ------------------------------ | ------------- |
| `undefined`                    | `2`           |
| `null`                         | `2`           |
| `0`                            | `2`           |
| `2`                            | `2`           |
| `3`                            | `3`           |
| `'3'`                          | `'3'`         |

This getter applies only a falsey fallback. It does not validate or numerically coerce the stored value.

Actual RESP configuration is delegated to the standalone node clients.

---

# **17. Construction Entry Points**

## **17.1 Direct class construction**

```js
import { RedisCluster } from 'rawnode-redis/cluster';

const cluster = new RedisCluster(
  [
    '127.0.0.1:7000',
    { hostname: '127.0.0.1', port: 7001 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

console.log(cluster.status);       // 'wait'
console.log(cluster.ready);        // false
console.log(cluster.topology);     // null
console.log(cluster.nodes.size);   // 0
console.log(cluster.slots.length); // 16384
console.log(cluster.connection);   // null

try {
  await cluster.connect();
} finally {
  await cluster.close({ drain: false });
}
```

### Construction behavior

* Both startup nodes are normalized.
* No cluster auto-connect task is queued.
* The registry begins empty.
* The topology remains `null` until connection and discovery succeed.
* `connect()` and cleanup are explicitly awaited.

## **17.2 Module-local factory**

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
    { host: '127.0.0.1', port: 7001 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
  },
);

cluster.on('error', console.error);

try {
  await cluster.connect();
} finally {
  await cluster.close({ drain: false });
}
```

The subpath factory performs no additional preprocessing:

```txt
createCluster(nodes, options)
          │
          ▼
new RedisCluster(nodes, options)
```

## **17.3 Package-root factory distinction**

The package root also exports a function named `createCluster()`, but it is a separate implementation:

```txt
rawnode-redis/cluster createCluster()
    └─ direct new RedisCluster(nodes, options)

rawnode-redis createCluster()
    ├─ normalizeSeedList(nodes, 6379)
    ├─ set driver: 'cluster'
    └─ new RedisCluster(normalizedNodes, options)
```

This distinction matters when documenting accepted input forms. The target module’s local factory supports exactly what the target constructor’s `normalizeNodes()` handles.

---

# **18. Safe Manual-Connection Pattern**

Use both `autoConnect: false` and `lazyConnect: true` when construction and connection should be clearly separated:

```js
import { RedisCluster } from 'rawnode-redis/cluster';

const cluster = new RedisCluster(
  [
    'cluster-a.internal:7000',
    'cluster-b.internal:7001',
  ],
  {
    autoConnect: false,
    lazyConnect: true,

    maxRedirects: 8,
    topologyRefreshIntervalMs: 30_000,

    cluster: {
      requireFullCoverage: true,
      preferClusterShards: true,
      readPolicy: 'master',
    },
  },
);

cluster.on('error', (error) => {
  console.error('Cluster error:', error);
});

cluster.on('seed:error', ({ seed, error }) => {
  console.error('Startup node failed:', seed, error);
});

try {
  await cluster.connect();

  const reply = await cluster.sendCommand(
    ['PING'],
  );

  console.log(reply);
} finally {
  await cluster.close({ drain: true });
}
```

| Layer                  | Behavior                                                 |
| ---------------------- | -------------------------------------------------------- |
| Construction           | Creates only coordinator-side state and managers         |
| `connect()`            | Begins seed acquisition and topology discovery           |
| `PING` routing         | Slotless command selection is handled by the coordinator |
| Redis normally replies | ⚠️ External Redis behavior                               |
| RawNode Redis exposes  | The selected standalone client’s parsed result           |
| Cleanup                | `close()` is awaited                                     |

---

# **19. Construction Failure Modes**

| Failure                                              | Origin                                | Timing                       | Result                                          |
| ---------------------------------------------------- | ------------------------------------- | ---------------------------- | ----------------------------------------------- |
| No normalized startup nodes                          | `RedisCluster` constructor            | Synchronous                  | Throws `REDIS_CLUSTER_SEEDS_REQUIRED`           |
| Invalid delegated manager configuration              | Supporting manager constructor        | Synchronous                  | Error propagates; constructor does not catch it |
| Registry-constructor failure                         | `ClusterNodeRegistry`                 | Synchronous                  | Error propagates                                |
| Script preload failure                               | `ScriptManager` optional preload task | Asynchronous                 | Handled by the script manager’s preload path    |
| Automatic connection failure                         | Constructor-scheduled `connect()`     | Asynchronous                 | Passed to `_emitError()`                        |
| Invalid node endpoint discovered during registry use | Registry/endpoint utilities           | Asynchronous connection path | Connection Promise rejects                      |

The constructor does not implement transactional rollback across partially created JavaScript resources. A thrown constructor does not return a usable cluster instance.

---

# **20. Construction Invariants**

After a successful synchronous constructor return, and before queued microtasks run, these invariants hold:

```txt
startupNodes.length >= 1
status === 'wait'
ready === false
topology === null
connection === null
nodes === registry.clients
nodes.size === 0
slots.length === 16_384
every slots entry is null
_connectPromise === null
_refreshPromise === null
_refreshTimer === null
_roundRobin === 0
_closed === false
```

The following manager relationships also hold:

```txt
scripts.client === cluster
streams.client === cluster
functions.client === cluster
primitives.client === cluster

enterpriseStreams.client === cluster
enterpriseStreams.streams === cluster.streams
```

These relationships establish the coordinator as the routing client used by its feature managers.

---

# **21. Stability and Direct-Use Guidance**

| Surface                                | Classification                     | Direct use guidance                                                 |
| -------------------------------------- | ---------------------------------- | ------------------------------------------------------------------- |
| `RedisCluster` constructor             | Package-public export              | Supported construction entry point                                  |
| Module-local `createCluster()`         | Package-public subpath export      | Supported direct factory                                            |
| `startupNodes`                         | Visible operational state          | Read for inspection; mutation is not established as safe            |
| `options`                              | Visible effective configuration    | Read for inspection; mutation is not a documented configuration API |
| `status`                               | Public operational state           | Read-only usage recommended                                         |
| `ready`                                | Public operational state           | Prefer `isReady()` for readiness checks                             |
| `topology`                             | Public operational object          | Read-only usage recommended                                         |
| `registry`                             | Visible but infrastructure-coupled | Avoid direct mutation                                               |
| `nodes`                                | Compatibility-visible              | Avoid mutation; not canonical topology                              |
| `slots`                                | Compatibility-visible              | Avoid mutation; not canonical topology                              |
| `scripts`                              | Public manager exposure            | Use its documented manager API                                      |
| `streams`                              | Public manager exposure            | Use its documented manager API                                      |
| `functions`                            | Public manager exposure            | Use its documented manager API                                      |
| `primitives`                           | Public manager exposure            | Use its documented manager API                                      |
| `enterpriseStreams`                    | Public manager exposure            | Use its documented wrapper API                                      |
| `_connectPromise` and other `_` fields | 🔒 Internal / unstable             | Do not use directly                                                 |

---

# **22. Confirmed Construction Limitations**

| Limitation                             | Source-grounded meaning                                                                        |   |            |
| -------------------------------------- | ---------------------------------------------------------------------------------------------- | - | ---------- |
| No general URL parsing                 | The local constructor’s string normalizer only recognizes an exact single-colon host/port form |   |            |
| No bracketed IPv6 parser               | Multiple-colon strings are retained as the host and receive port `6379`                        |   |            |
| No startup-node deduplication          | Duplicate normalized nodes remain in the array                                                 |   |            |
| No local port-range validation         | `normalizeNodes()` applies `Number(port)                                                       |   | 6379` only |
| No per-seed option preservation        | Individual node objects are rebuilt with only `host` and `port`                                |   |            |
| No path-only startup nodes             | Entries without a truthy host are removed                                                      |   |            |
| No deep option clone                   | Most nested option objects remain shared by reference                                          |   |            |
| No frozen configuration                | `startupNodes` and `options` remain mutable                                                    |   |            |
| No single cluster connection           | `connection` always returns `null`                                                             |   |            |
| No topology at construction            | `topology` starts as `null`                                                                    |   |            |
| No eager node-client set               | The registry starts with an empty client map                                                   |   |            |
| No eager slot clients                  | All 16,384 compatibility entries begin as `null`                                               |   |            |
| No refresh interval yet                | The timer is created only after successful connection                                          |   |            |
| No comprehensive option validation     | Many values are stored and interpreted later                                                   |   |            |
| Nested cluster precedence is limited   | Only nine allowlisted keys are promoted                                                        |   |            |
| Auto-connect is asynchronous           | The constructor can return before connection failure becomes visible                           |   |            |
| Auto-connect errors may be silent      | `_emitError()` emits only when an `error` listener exists                                      |   |            |
| Optional manager work may be scheduled | Script preloading can queue asynchronous work when enabled                                     |   |            |

---

# **23. Chapter Summary**

Constructing `RedisCluster` establishes an in-memory coordinator around a lazily populated `ClusterNodeRegistry`.

The construction flow is:

```txt
constructor input
      │
      ▼
narrow startup-node normalization
      │
      ├─ no usable nodes ─► synchronous error
      │
      ▼
resolve coordinator options
      │
      ├─ built-in defaults
      ├─ top-level overrides
      └─ allowlisted options.cluster overrides
      │
      ▼
create registry and compatibility structures
      │
      ▼
create observability and manager objects
      │
      ▼
install registry event forwarding
      │
      ▼
optionally queue connect() in a microtask
```

The most important construction rules are:

* The local constructor accepts only its narrow startup-node forms.
* `options.cluster` has highest precedence only for nine specific coordinator keys.
* The registry receives the original options and creates standalone node clients later.
* `nodes` is a live compatibility alias to the registry’s client map.
* `slots` is a fixed 16,384-entry compatibility array initialized entirely to `null`.
* Managers are created immediately, but most Redis-facing resources are deferred.
* `connection` is always `null` because the cluster owns multiple node clients through the registry.
* Use explicit manual-connection options when listener registration and startup sequencing must be deterministic.

Reply: “Begin Chapter 3” to continue.
