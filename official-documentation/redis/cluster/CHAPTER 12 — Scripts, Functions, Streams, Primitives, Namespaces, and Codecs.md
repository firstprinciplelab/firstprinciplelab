# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 12 — Scripts, Functions, Streams, Primitives, Namespaces, and Codecs**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/utils/scripts.js`, `src/redis/utils/streams.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/features/primitives/index.js`, `src/redis/features/streams/EnterpriseStreams.js`, `src/redis/features/codecs/index.js`, `src/redis/utils/keyspec.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter. 
>
> Manager, primitive, stream, namespace, and codec behavior was verified against the current supporting implementation.     

# **1. Chapter Scope**

`RedisCluster` exposes a set of higher-level managers and wrappers above its normal slot-routing engine:

```txt
cluster.scripts
cluster.functions
cluster.streams
cluster.primitives
cluster.enterpriseStreams

cluster.namespace(prefix, options)
cluster.withCodec(codec)

cluster.lock(name)
cluster.rateLimit(name, options)
cluster.idempotent(name, ttlMs, handler)
```

These surfaces do not replace the cluster coordinator. They build Redis commands, maintain local registries or state, and delegate actual execution back through:

```txt
RedisCluster.sendCommand()
RedisCluster.sendCommandToKey()
RedisCluster.pipeline()
RedisCluster.forEachNode()
```

The principal exception is cluster-wide loading through `forEachNode()`: those operations send commands directly through each selected standalone node client.

This chapter documents the integration contracts established by `RedisCluster`. It does not replace the full standalone documentation for each imported manager.

---

# **2. What Problems Do These Integrations Solve?**

## **✔ Challenge 1 — Server-side logic must be routed to the correct node**

Lua scripts and Redis Functions can reference one or more keys. In Redis Cluster, those keys must be placed consistently, and execution must reach the responsible node.

The managers provide:

* First-key routing.
* Script-specific same-slot validation.
* Per-slot or per-topology load-state tracking.
* Cluster-master deployment helpers.
* Local invalidation when topology changes.

## **✔ Challenge 2 — Server-side code is not guaranteed to be loaded everywhere**

A script SHA or Function library can exist on one Redis node while being absent from another.

RawNode Redis therefore maintains local loaded-state records and provides explicit fan-out APIs:

```txt
ScriptManager.loadAll()
FunctionManager.loadAllNodes()
FunctionManager.deploy()
```

Topology refresh and `MOVED` handling invalidate local script and Function assumptions.

## **✔ Challenge 3 — Streams require more than individual commands**

A Redis Streams workload can require:

* Field encoding.
* Consumer-group creation.
* Blocking reads.
* Concurrent handlers.
* Acknowledgement.
* Pending-entry reclaiming.
* Dead-letter processing.
* Coordinated consumer shutdown.

`StreamManager` maintains these higher-level behaviors while using `RedisCluster` for the actual Redis commands.

## **✔ Challenge 4 — Common distributed patterns repeatedly use the same Lua logic**

Locks and sliding-window rate limits require several Redis operations to be coordinated server-side.

`RedisPrimitives` registers built-in Lua definitions into the cluster’s existing `ScriptManager` and exposes focused APIs for:

```txt
fenced locks
sliding-window rate limits
temporary idempotency suppression
```

## **✔ Challenge 5 — Applications need consistent key naming and value encoding**

`RedisNamespaceClient` transforms command keys before cluster routing.

`RedisCodecClient` encodes values before sending them and decodes selected replies after they return.

Neither wrapper opens a separate connection or owns topology.

---

# **3. Integration Architecture**

```txt
Application
    │
    ├─► cluster.scripts
    │       ├─ registry + SHA tracking
    │       ├─ same-slot validation
    │       └─ EVALSHA / SCRIPT LOAD / EVAL
    │
    ├─► cluster.functions
    │       ├─ library registry
    │       ├─ node/scope load state
    │       └─ FUNCTION LOAD / FCALL
    │
    ├─► cluster.streams
    │       ├─ XADD / XGROUP / XREADGROUP
    │       ├─ consumer controllers
    │       └─ ACK / reclaim / dead-letter operations
    │
    ├─► cluster.primitives
    │       └─ built-in scripts through cluster.scripts
    │
    ├─► cluster.enterpriseStreams
    │       └─ higher-level wrappers around cluster.streams
    │
    ├─► cluster.namespace(...)
    │       └─ prefixes detected Redis key arguments
    │
    └─► cluster.withCodec(...)
            └─ encodes values and decodes selected replies
                    │
                    ▼
            RedisCluster routing
                    │
                    ├─ slot calculation
                    ├─ master / replica selection
                    ├─ MOVED / ASK handling
                    └─ transient-retry coordination
                    │
                    ▼
            ClusterNodeRegistry
                    │
                    ▼
          standalone RawNodeRedis node client
                    │
                    ▼
                 Redis
```

The cluster remains the routing authority. The managers do not own a global cluster socket because:

```js
cluster.connection === null
```

Actual connections remain registry-owned per-node standalone clients.

---

# **4. Construction and Ownership**

All five manager properties are constructed synchronously by the `RedisCluster` constructor:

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

## **4.1 Construction order**

The construction order is operationally relevant:

```txt
ScriptManager
    │
    ▼
StreamManager
    │
    ▼
FunctionManager
    │
    ▼
RedisPrimitives
    │ registers built-in Lua scripts into ScriptManager
    ▼
EnterpriseStreams
      reuses the already-created StreamManager
```

`RedisPrimitives` immediately defines four scripts when their names are not already present:

```txt
rawnode:lock:acquire
rawnode:lock:release
rawnode:lock:extend
rawnode:rate:sliding
```

This registration is local and synchronous. It does not send `SCRIPT LOAD` during ordinary construction.

## **4.2 Network behavior at construction**

| Resource            |                          Direct network operation during construction |
| ------------------- | --------------------------------------------------------------------: |
| `ScriptManager`     | No, unless `scripts.preload === true` schedules its preload microtask |
| `StreamManager`     |                                                                    No |
| `FunctionManager`   |                                                                    No |
| `RedisPrimitives`   |                           No; it registers script definitions locally |
| `EnterpriseStreams` |                                                                    No |
| Namespace wrapper   |                                                                    No |
| Codec wrapper       |                                                                    No |

Cluster auto-connect is a separate constructor behavior documented in Chapters 2 and 3.

## **4.3 Ownership**

| Surface                     | Owner                              | Cleanup responsibility                                |
| --------------------------- | ---------------------------------- | ----------------------------------------------------- |
| `cluster.scripts`           | `RedisCluster`                     | Not explicitly closed by current cluster shutdown     |
| `cluster.streams`           | `RedisCluster`                     | Active consumers are stopped during cluster shutdown  |
| `cluster.functions`         | `RedisCluster`                     | `functions.close()` is called during cluster shutdown |
| `cluster.primitives`        | `RedisCluster`                     | No manager-level close API                            |
| `cluster.enterpriseStreams` | `RedisCluster`                     | Uses `cluster.streams`; no separate close API         |
| Namespace wrapper           | Caller-visible lightweight wrapper | No independent cleanup                                |
| Codec wrapper               | Caller-visible lightweight wrapper | No independent cleanup                                |
| Fenced lock lease           | Calling application                | Must be released or disposed                          |

---

# **5. Public Integration Surface**

| Surface             | Kind                     | Returns / exposes                      | Routing path                                                        | Stability                  |
| ------------------- | ------------------------ | -------------------------------------- | ------------------------------------------------------------------- | -------------------------- |
| `scripts`           | Public instance property | `ScriptManager`                        | Cluster command APIs and direct node iteration for `loadAll()`      | Public manager integration |
| `streams`           | Public instance property | `StreamManager`                        | Cluster command APIs                                                | Public manager integration |
| `functions`         | Public instance property | `FunctionManager`                      | Cluster command APIs and direct node iteration for `loadAllNodes()` | Public manager integration |
| `primitives`        | Public instance property | `RedisPrimitives`                      | Script manager and cluster commands                                 | Public manager integration |
| `enterpriseStreams` | Public instance property | `EnterpriseStreams`                    | Stream manager, pipeline, and raw commands                          | Public manager integration |
| `namespace()`       | Public instance API      | `RedisNamespaceClient`                 | Prefix, then normal cluster routing                                 | Public-by-return           |
| `withCodec()`       | Public instance API      | `RedisCodecClient`                     | Encode/decode around normal cluster routing                         | Public-by-return           |
| `lock()`            | Public instance API      | Object with `acquire()`                | Delegates to `primitives.lock()`                                    | Public-by-return           |
| `rateLimit()`       | Public instance API      | Promise for normalized decision object | Delegates to `primitives.rateLimit()`                               | Public                     |
| `idempotent()`      | Public instance API      | Promise for execution-status object    | Delegates to `primitives.idempotent()`                              | Public                     |

The manager and wrapper classes are also exported by the package’s current root or feature subpaths. They are not re-exported by the `rawnode-redis/cluster` subpath itself.

---

# **6. Shared Cluster-Routing Rules**

Most manager operations eventually call:

```js
cluster.sendCommand(args, options);
```

or:

```js
cluster.sendCommandToKey(key, args, options);
```

## **6.1 Keyed operations**

A keyed manager command generally receives:

* Slot calculation.
* Master or replica selection according to command metadata.
* Node-client acquisition.
* `MOVED` and `ASK` processing.
* Permitted transient retries.
* Terminal cluster error wrapping.

## **6.2 Keyless operations**

Commands such as:

```txt
SCRIPT LOAD
SCRIPT EXISTS
FUNCTION LOAD
FUNCTION LIST
FUNCTION DELETE
FUNCTION FLUSH
FUNCTION DUMP
FUNCTION RESTORE
```

are keyless under the current keyspec.

When sent through ordinary `cluster.sendCommand()`, one known master is selected using the coordinator’s shared round-robin cursor.

A keyless command is not automatically broadcast.

## **6.3 Direct node fan-out**

These APIs use `cluster.forEachNode()`:

```txt
cluster.scripts.loadAll()
cluster.functions.loadAllNodes()
cluster.functions.deploy()    by default
```

The current cluster `forEachNode()`:

* Connects the cluster when needed.
* Defaults to topology role `master`.
* Iterates selected nodes sequentially.
* Supplies each registry-owned standalone client to the manager callback.

Commands issued through those standalone clients bypass the cluster command router for that individual request.

## **6.4 Multi-key operations**

| Integration                       | Local same-slot validation                                        |
| --------------------------------- | ----------------------------------------------------------------- |
| Registered and direct Lua scripts | Yes by default                                                    |
| Redis Function calls              | No local FunctionManager validation; first key determines routing |
| Multi-stream `XREAD`              | Cluster keyspec validates stream slots                            |
| Namespace multi-key commands      | Cluster keyspec validates prefixed keys                           |
| Codec `mget()`                    | Cluster keyspec validates all supplied keys                       |
| Delayed-queue `promote()`         | Cluster keyspec validates the Lua command’s three keys            |

---

# **7. Topology Change Integration**

Both an accepted full topology refresh and an immediate `MOVED` patch execute:

```js
this.scripts?.markUnloaded?.();
this.functions?.invalidate?.();
```

```txt
Topology replacement or MOVED
              │
              ├─► ScriptManager.markUnloaded()
              │       └─ clears local loaded-scope assumptions
              │
              └─► FunctionManager.invalidate()
                      └─ clears local loaded-library scope state
```

## **7.1 What invalidation changes**

The invalidation is local bookkeeping.

It does not send:

```txt
SCRIPT FLUSH
FUNCTION FLUSH
FUNCTION DELETE
```

to Redis.

## **7.2 What happens on the next operation**

| Manager           | Behavior after invalidation                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| Scripts           | The optimistic `EVALSHA` path can receive `NOSCRIPT` and perform configured recovery                         |
| Functions         | `call()` sends `FCALL` or `FCALL_RO`; it does not automatically load a missing library                       |
| Streams           | No manager cache is invalidated; each command is routed through current cluster topology                     |
| Primitives        | Built-in definitions remain registered, but their loaded-script state is invalidated through `ScriptManager` |
| Namespaces/codecs | Stateless wrappers require no topology invalidation                                                          |

> **Function deployment requirement**
>
> A topology change can introduce a master that does not contain the registered Function library. `FunctionManager.call()` does not automatically deploy the library. Use an explicit deployment workflow when needed.

---

# **8. `cluster.scripts` — ScriptManager Integration**

## **8.1 Purpose**

`ScriptManager` maintains a named local registry of Lua source, SHA-1 hashes, metadata, loaded scopes, load promises, and execution metrics.

It supports:

* Registered scripts.
* Direct `EVAL`.
* Direct `EVALSHA`.
* `SCRIPT LOAD`.
* `SCRIPT EXISTS`.
* `NOSCRIPT` recovery.
* Same-slot validation.
* Cluster-master preload.

## **8.2 Main public surface**

| Member                            | Purpose                                     | Return                   |
| --------------------------------- | ------------------------------------------- | ------------------------ |
| `define(name, lua, metadata)`     | Registers or replaces a named script        | Manager                  |
| `has(name)`                       | Tests local registration                    | Boolean                  |
| `get(name)`                       | Returns script metadata including source    | Object or `undefined`    |
| `describe(name)`                  | Returns metadata without source             | Object                   |
| `list()`                          | Lists registered definitions                | Array                    |
| `delete(name)`                    | Deletes one definition                      | Boolean                  |
| `clear()`                         | Clears the local registry                   | Manager                  |
| `load(name, runOptions?)`         | Loads one registered definition             | Promise for SHA          |
| `reload(name, runOptions?)`       | Clears local load state and reloads         | Promise for SHA          |
| `exists(name, runOptions?)`       | Sends `SCRIPT EXISTS`                       | Promise for boolean      |
| `loadAll()` / `preload()`         | Loads definitions across known nodes        | Promise for SHA array    |
| `markUnloaded(name?)`             | Clears local load assumptions               | Manager                  |
| `run(name, spec, args?)`          | Executes registered script                  | Promise for Redis result |
| `call(name, keys, args, options)` | Structured alias for `run()`                | Promise                  |
| `runReadonly()`                   | Requests read-only execution mode           | Promise                  |
| `eval()`                          | Executes source directly                    | Promise                  |
| `evalSha()`                       | Executes SHA directly                       | Promise                  |
| `command()`                       | Builds a registered-script command array    | Array                    |
| `evalCommand()`                   | Builds an `EVAL` command array              | Array                    |
| `evalShaCommand()`                | Builds an `EVALSHA` command array           | Array                    |
| `metrics()`                       | Returns manager metrics                     | Object                   |
| `snapshot()`                      | Returns configuration, scripts, and metrics | Object                   |
| `health()`                        | Returns manager-local health                | Object                   |
| `close()`                         | Closes manager operations                   | Manager                  |
| `destroy()`                       | Closes and clears definitions               | Manager                  |

## **8.3 Built-in defaults**

| Option                      |               Default |
| --------------------------- | --------------------: |
| `maxScripts`                |              `10_000` |
| `maxScriptBytes`            |             `512 KiB` |
| `maxKeys`                   |             `100_000` |
| `maxArgs`                   |             `100_000` |
| `maxInFlightLoads`          |               `4_096` |
| `strict`                    |               `false` |
| `preload`                   |               `false` |
| `noscriptStrategy`          | `'load-then-evalsha'` |
| `loadBeforeRun`             |               `false` |
| `fallbackEvalOnLoadFailure` |                `true` |
| `useReadonlyCommands`       |               `false` |
| `validateClusterKeys`       |                `true` |
| `metrics`                   |               `false` |

These are `ScriptManager` defaults, not top-level `RedisCluster` defaults. They are configured through:

```js
{
  scripts: {
    // ScriptManager options
  }
}
```

---

# **9. Script Routing and Same-Slot Validation**

A structured script call:

```js
cluster.scripts.call(
  name,
  keys,
  args,
  options,
);
```

sets its routing key to the first script key.

```txt
keys[0]
   │
   ▼
calculate slot
   │
   ▼
cluster.sendCommandToKey(keys[0], command)
   │
   ▼
slot master or eligible read destination
```

For multiple keys, `ScriptManager` calls `assertSameSlot()` by default.

A mismatch throws or rejects with:

```txt
SCRIPT_CLUSTER_CROSS_SLOT
```

before the script is sent.

Use Redis hash tags for related script keys:

```txt
account:{42}:balance
account:{42}:ledger
```

## **9.1 Disabling validation**

A script call can disable the manager’s local validation:

```js
{
  validateClusterKeys: false
}
```

This does not make cross-slot Lua execution valid. It only removes the local check.

⚠️ Redis Cluster script-key restrictions remain external Redis behavior.

## **9.2 Keyless scripts**

A script called with no keys is sent through normal keyless command routing and therefore reaches one round-robin master.

It is not broadcast.

---

# **10. Script Load State and `NOSCRIPT` Recovery**

The default execution path is optimistic:

```txt
EVALSHA
   │
   ├─ success ─► return result
   │
   └─ NOSCRIPT
          │
          ▼
      SCRIPT LOAD
          │
          ▼
       EVALSHA
          │
          ├─ success ─► return result
          └─ load/retry failure
                  │
                  ├─ fallbackEvalOnLoadFailure true
                  │       └─► EVAL
                  │
                  └─ false ─► reject
```

Alternative configuration:

```js
{
  scripts: {
    noscriptStrategy: 'eval-fallback',
  },
}
```

uses:

```txt
EVALSHA → NOSCRIPT → EVAL
```

## **10.1 Per-slot load scope**

When a script operation has a routing key, its loaded state is tracked under:

```txt
slot:<calculated-slot>
```

Without a routing key, its scope is:

```txt
global
```

The `global` label records manager bookkeeping. It does not prove that every cluster master contains the script.

## **10.2 Cluster-wide `loadAll()`**

On `RedisCluster`, `loadAll()` uses `forEachNode()`.

Because the cluster’s default node roles are:

```js
['master']
```

the current implementation loads each registered script on known masters, not replicas.

> **Code/Name Mismatch**
>
> After this process, the manager sets its internal `loadedEverywhere` flag. Under the current cluster integration, “everywhere” means the nodes selected by default `forEachNode()`—the known masters—not every topology node including replicas.

## **10.3 Direct-node execution**

The `SCRIPT LOAD` commands used by `loadAll()` are sent directly through each selected standalone client.

They do not receive the cluster coordinator’s per-command `MOVED`, `ASK`, or route-history behavior.

---

# **11. Script Request and Reply Separation**

| Layer                        | Behavior                                                                         |
| ---------------------------- | -------------------------------------------------------------------------------- |
| RawNode Redis normally sends | `EVALSHA <sha> <numkeys> <keys...> <args...>`                                    |
| Recovery can send            | `SCRIPT LOAD <lua>`, another `EVALSHA`, or `EVAL <lua> ...`                      |
| Redis normally replies       | ⚠️ External Redis behavior: the Lua script result or an error such as `NOSCRIPT` |
| `ScriptManager` exposes      | The cluster/standalone parser result without general result normalization        |
| `load()` exposes             | Normalized textual SHA after validating the `SCRIPT LOAD` reply                  |
| `exists()` exposes           | Boolean                                                                          |

Buffers, arrays, integers, errors, and null values retain the underlying client’s parser shaping unless the manager explicitly normalizes them.

## **11.1 Manager timeout**

A script specification can include:

```js
{
  timeoutMs: 2_000
}
```

The manager implements this as a JavaScript `Promise.race()`.

A `SCRIPT_TIMEOUT` rejection does not prove that a command already submitted to Redis was cancelled.

---

# **12. Registered Script Example**

## **Prerequisites**

* A reachable Redis Cluster.
* Both script keys use the same hash tag.
* The Redis deployment permits script commands.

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

    scripts: {
      validateClusterKeys: true,
      noscriptStrategy: 'load-then-evalsha',
    },
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

cluster.scripts.define(
  'account:set-status',
  `
    redis.call('HSET', KEYS[1], 'status', ARGV[1])
    return redis.call('HGETALL', KEYS[1])
  `,
  {
    keys: 1,
    version: '1',
    description: 'Updates and returns account status fields.',
  },
);

try {
  await cluster.connect();

  const result = await cluster.scripts.call(
    'account:set-status',
    ['account:{42}:profile'],
    ['active'],
  );

  console.log('Script result:', result);
} finally {
  await cluster.close({
    drain: true,
  });
}
```

## **Behavior**

* The definition is registered locally before connection.
* The script routes by `account:{42}:profile`.
* The first run normally attempts `EVALSHA`.
* `NOSCRIPT` can trigger load-and-retry recovery.
* The Redis result is passed through.
* Cluster shutdown does not explicitly call `scripts.close()`.

---

# **13. `cluster.functions` — FunctionManager Integration**

## **13.1 Purpose**

`FunctionManager` maintains local Redis Function library records and local loaded-state information.

It supports:

* Library registration.
* Source-size and registry limits.
* SHA-256 checksums.
* Per-scope load deduplication.
* One-node loading.
* Master-node deployment.
* `FCALL` and `FCALL_RO`.
* Function administration commands.
* Topology-aware local invalidation.

## **13.2 Main public surface**

| Member                              | Purpose                                                | Return                     |
| ----------------------------------- | ------------------------------------------------------ | -------------------------- |
| `register(name, source, options)`   | Registers or replaces a local library record           | Manager                    |
| `unregister(name)`                  | Removes local record and load state                    | Boolean                    |
| `has(name)`                         | Tests local registration                               | Boolean                    |
| `get(name)`                         | Returns frozen record                                  | Record or `null`           |
| `load(name, options)`               | Loads library through one routed command               | Promise                    |
| `loadAllNodes(name, options)`       | Loads through selected topology nodes                  | Promise for result array   |
| `preload(options)`                  | Loads registered libraries with bounded concurrency    | Promise for status records |
| `deploy(options)`                   | Preloads on all selected nodes by default              | Promise                    |
| `call(name, keys, args, options)`   | Sends `FCALL` or `FCALL_RO`                            | Promise                    |
| `callReadonly()`                    | Sends `FCALL_RO`                                       | Promise                    |
| `list(options)`                     | Sends `FUNCTION LIST`                                  | Promise                    |
| `delete(name, options)`             | Sends `FUNCTION DELETE` and clears local state         | Promise                    |
| `flush(mode, options)`              | Sends `FUNCTION FLUSH` and invalidates local state     | Promise                    |
| `dump(options)`                     | Sends `FUNCTION DUMP`                                  | Promise                    |
| `restore(payload, policy, options)` | Sends `FUNCTION RESTORE`                               | Promise                    |
| `invalidate(name?, scope?)`         | Clears local loaded state                              | Manager                    |
| `isLoaded(name, scope?)`            | Tests local state                                      | Boolean                    |
| `manifest()`                        | Returns registry and load-state summary                | Array                      |
| `snapshot()`                        | Returns registry, metrics, and manifest                | Object                     |
| `close()`                           | Marks manager closed and clears loaded/in-flight state | `undefined`                |

## **13.3 Constructor defaults**

| Option           |     Default |
| ---------------- | ----------: |
| `prefix`         | `'rawnode'` |
| `maxLibraries`   |     `1_000` |
| `maxSourceBytes` |     `1 MiB` |
| `concurrency`    |         `4` |

Function options are configured under:

```js
{
  functions: {
    maxLibraries: 500,
    maxSourceBytes: 512 * 1024,
    concurrency: 4,
  },
}
```

## **13.4 Registration metadata**

A registered record contains:

```txt
name
version
source
sourceBytes
checksum
replace
minimumVersion
functions
metadata
registeredAt
```

The default `minimumVersion` string is:

```txt
7.0
```

> **Metadata limitation**
>
> The current manager stores `minimumVersion`, but it does not query or compare the connected Redis server version before loading or calling a Function.

Server support remains ⚠️ external Redis behavior.

---

# **14. Function Loading and Deployment**

## **14.1 `load()`**

Without a routing key:

```js
await cluster.functions.load('app');
```

the manager sends keyless:

```txt
FUNCTION LOAD [REPLACE] <source>
```

through one round-robin master.

Its local scope is recorded as:

```txt
topology:<generation>
```

This scope name does not prove that every master in that topology received the library.

## **14.2 Slot-routed load**

Supplying:

```js
{
  routeBy: key
}
```

or:

```js
{
  routeKey: key
}
```

uses:

```js
cluster.sendCommandToKey(
  key,
  ['FUNCTION', 'LOAD', ...],
);
```

and records a scope such as:

```txt
slot:10912
```

## **14.3 `loadAllNodes()`**

The default node-role filter is:

```js
['master']
```

The method:

1. Iterates current cluster masters.
2. Sends `FUNCTION LOAD` directly through each standalone node client.
3. Records one local `node:<identity>` loaded scope per result.
4. Returns the ordered result array.

Applications can explicitly supply another topology role set:

```js
{
  roles: ['master', 'replica']
}
```

Actual permission to load Functions on a replica is external Redis behavior.

## **14.4 `deploy()`**

`deploy()` delegates to `preload()` with:

```txt
allNodes = true
```

unless the caller explicitly sets:

```js
{
  allNodes: false
}
```

For cluster deployments, `deploy()` is the manager’s source-provided multi-master loading path.

## **14.5 No automatic Function recovery**

Unlike `ScriptManager`, `FunctionManager.call()` does not:

* Catch a missing-Function error.
* Issue `FUNCTION LOAD`.
* Retry the `FCALL`.

Function libraries must be deployed before calls reach each destination node.

---

# **15. Function Call Routing**

```js
cluster.functions.call(
  functionName,
  keys,
  args,
  options,
);
```

builds:

```txt
FCALL <function> <numkeys> <keys...> <args...>
```

or, with read-only mode:

```txt
FCALL_RO <function> <numkeys> <keys...> <args...>
```

When keys are present, the first key determines routing:

```txt
keys[0]
   │
   ▼
cluster.sendCommandToKey()
   │
   ▼
slot selected from first key
```

## **15.1 Cross-slot limitation**

`FunctionManager.call()` does not locally call `assertSameSlot()` for the complete key list.

Additional keys are included in the command but are not validated by the manager before `sendCommandToKey()` bypasses ordinary command-derived slot extraction.

> **Operational requirement**
>
> All keys supplied to one Function call should use one Redis Cluster slot. Redis can reject an invalid cross-slot `FCALL`; the exact error is external Redis behavior.

## **15.2 Administrative command placement**

These methods use keyless normal cluster routing and reach one selected master:

```txt
list()
delete()
flush()
dump()
restore()
```

They are not cluster-wide broadcasts.

For example, `functions.flush()` does not independently issue `FUNCTION FLUSH` to every known master.

---

# **16. Function Request and Reply Separation**

| Layer                     | Behavior                                                                  |
| ------------------------- | ------------------------------------------------------------------------- |
| RawNode Redis loads       | `FUNCTION LOAD [REPLACE] <source>`                                        |
| RawNode Redis calls       | `FCALL <name> <numkeys> ...` or `FCALL_RO ...`                            |
| Redis normally replies    | ⚠️ External Redis behavior: library name, Function result, or Redis error |
| `FunctionManager` exposes | Passed-through command result                                             |
| Stored load state         | Converts a Buffer load result to UTF-8 text before storing it locally     |
| Cluster topology change   | Clears local loaded-scope state; does not unload Redis libraries          |

---

# **17. Function Deployment Example**

## **Prerequisites**

* Redis server support for Redis Functions.
* Permission to run `FUNCTION LOAD` and `FCALL`.
* Every Function key supplied to one call uses one slot.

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

cluster.functions.register(
  'app',
  `#!lua name=app
redis.register_function(
  'read_value',
  function(keys, args)
    return redis.call('GET', keys[1])
  end
)`,
  {
    version: '1',
    functions: ['read_value'],
  },
);

try {
  await cluster.connect();

  const deployment = await cluster.functions.deploy({
    roles: ['master'],
    failFast: true,
  });

  console.log('Deployment:', deployment);

  const result = await cluster.functions.call(
    'read_value',
    ['profile:{42}'],
    [],
  );

  console.log('Function result:', result);
} finally {
  await cluster.close({
    drain: true,
  });
}
```

The exact Function source syntax, server support, and Redis replies are external Redis behavior.

---

# **18. `cluster.streams` — StreamManager Integration**

## **18.1 Purpose**

`StreamManager` builds and coordinates Redis Streams operations.

Its public surface includes:

```txt
XADD and field encoding
consumer groups
XREAD and XREADGROUP
consumer loops
acknowledgement
pending inspection
claim and auto-claim
stream ranges
stream information
dead-letter operations
consumer metrics and shutdown
```

## **18.2 Main API families**

| Family             | Methods                                                                |
| ------------------ | ---------------------------------------------------------------------- |
| Append and fields  | `add()`, `encodeFields()`, `decodeFields()`                            |
| Groups             | `createGroup()`, `ensureGroup()`, `destroyGroup()`, `deleteConsumer()` |
| Reading            | `read()`, `readGroup()`, `parseStreamReadResponse()`                   |
| Consumers          | `process()`, `stopAll()`                                               |
| Acknowledgement    | `ack()`, `nack()`                                                      |
| Entries and length | `del()`, `trim()`, `len()`, `range()`, `revRange()`                    |
| Pending work       | `pendingSummary()`, `pending()`                                        |
| Recovery           | `claim()`, `autoClaim()`                                               |
| Information        | `infoStream()`, `infoGroups()`, `infoConsumers()`                      |
| Dead letters       | `deadletter()`                                                         |
| Operations         | `metrics()`, `resetMetrics()`, `snapshot()`, `health()`                |

## **18.3 Manager defaults**

| Option                   |   Default |
| ------------------------ | --------: |
| `strict`                 |   `false` |
| `includePayloadInEvents` |   `false` |
| `maxFieldCount`          | `100_000` |
| `maxConsumers`           |  `10_000` |
| `observability`          |    `true` |
| `debug`                  |   `false` |
| `jsonFields`             |   `false` |
| `fieldPrefix`            |      `''` |

These options are supplied under:

```js
{
  streams: {
    maxConsumers: 1_000,
    jsonFields: true,
  },
}
```

---

# **19. Stream Routing**

Most StreamManager methods call the cluster’s ordinary `sendCommand()` API.

## **19.1 Single-stream commands**

Commands such as:

```txt
XADD
XACK
XDEL
XLEN
XRANGE
XGROUP
XPENDING
XCLAIM
XAUTOCLAIM
XINFO
```

are routed by their stream key.

## **19.2 Multi-stream reads**

`StreamManager.read()` can build:

```txt
XREAD ... STREAMS <stream1> <stream2> ... <id1> <id2> ...
```

The cluster keyspec identifies all stream names following `STREAMS`.

When several streams are supplied, ordinary cluster routing validates that all stream keys share one slot.

Use a shared hash tag:

```txt
events:{tenant-42}:orders
events:{tenant-42}:payments
```

## **19.3 Blocking reads**

`XREAD` and `XREADGROUP` can include `BLOCK`.

The command is routed to one node. Any dedicated blocking-role behavior after node selection belongs to the selected standalone node client.

## **19.4 Raw versus normalized reads**

`read()` and `readGroup()` return the underlying Redis reply.

They do not automatically call:

```js
parseStreamReadResponse();
```

The consumer controller uses that parser internally.

---

# **20. Public-by-Return API — Stream Consumer Controller**

`StreamManager.process()` is asynchronous and resolves to a callable controller:

```js
const consumer = await cluster.streams.process(
  options,
  handler,
);
```

Calling the returned function stops the consumer:

```js
await consumer();
```

## **20.1 Controller surface**

| Member              | Purpose                                        |
| ------------------- | ---------------------------------------------- |
| Callable controller | Stops consumer                                 |
| `stop(options)`     | Requests graceful or immediate stop            |
| `pause()`           | Pauses read-loop dispatch                      |
| `resume()`          | Resumes                                        |
| `close(options)`    | Alias for stop                                 |
| `destroy()`         | Aborts loop and clears tracked in-flight work  |
| `metrics()`         | Returns controller metrics                     |
| `snapshot()`        | Returns state and options                      |
| `health()`          | Returns controller-local health                |
| `isRunning()`       | Boolean                                        |
| `isPaused()`        | Boolean                                        |
| `isStopped()`       | Boolean                                        |
| `controller`        | Non-enumerable underlying controller reference |

## **20.2 Consumer defaults**

| Option              |                             Default |
| ------------------- | ----------------------------------: |
| `batchSize`         |                                 `1` |
| `blockMs`           |                             `2_000` |
| `readId`            |                               `'>'` |
| `startId`           |                               `'$'` |
| `autoAck`           |                              `true` |
| `handlerMode`       |                            `'auto'` |
| `concurrency`       |                                 `1` |
| `maxInFlight`       | At least `concurrency`, default `1` |
| `errorDelayMs`      |                             `1_000` |
| `reclaimPending`    |                             `false` |
| `minIdleMs`         |                            `60_000` |
| `claimBatchSize`    |                               `100` |
| `reclaimIntervalMs` |                            `30_000` |
| `maxAttempts`       |                                 `0` |
| `allowDuplicate`    |                             `false` |
| `ensureGroup`       |                              `true` |

## **20.3 Handler-mode behavior**

With:

```txt
handlerMode: 'auto'
```

the controller examines JavaScript function arity:

| Handler declaration             | Auto interpretation                              |
| ------------------------------- | ------------------------------------------------ |
| One declared parameter          | Message mode: `handler(message, context)`        |
| Two or more declared parameters | Legacy mode: `handler(message.id, message.data)` |

To reliably receive both message and context with a two-parameter handler, specify:

```js
{
  handlerMode: 'message'
}
```

## **20.4 Message shape**

In message mode, the current normalized object contains:

```js
{
  id,
  stream,
  group,
  consumer,
  data,
  rawFields,
  attempts,
  receivedAt,
}
```

The context can expose:

```txt
client
streams
stream
group
consumer
signal
logger
acked
ack()
fail()
retry()
deadletter()
```

## **20.5 Failure acknowledgement**

When a handler fails, the normal path does not acknowledge the message unless the configured dead-letter path explicitly does so.

⚠️ Pending-entry, reclaim, and delivery semantics remain external Redis behavior.

---

# **21. Stream Request and Reply Separation**

| Layer                               | Behavior                                                                                           |
| ----------------------------------- | -------------------------------------------------------------------------------------------------- |
| RawNode Redis sends                 | Confirmed Streams commands such as `XADD`, `XGROUP CREATE`, `XREADGROUP`, `XACK`, and `XAUTOCLAIM` |
| Redis normally replies              | ⚠️ External Redis behavior: stream IDs, arrays, counts, pending details, or errors                 |
| Direct StreamManager method exposes | Passed-through or method-specific normalized reply                                                 |
| Consumer controller exposes         | Normalized message objects to message-mode handlers                                                |
| `pending()` exposes                 | Normalized pending-entry records in detailed mode                                                  |
| `autoClaim()` exposes               | `{ nextId, messages, deleted }`                                                                    |
| `infoStream()` exposes              | Alternating reply array normalized into an object                                                  |

---

# **22. Stream Consumer Example**

## **Prerequisites**

* A reachable Redis Cluster.
* A stream and consumer group routed to one slot.
* The handler is safe to retry if pending work is reclaimed.

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,

    streams: {
      maxConsumers: 100,
      jsonFields: true,
    },
  },
);

cluster.on('error', console.error);

const stream = 'events:{tenant-42}';
let consumer;

try {
  await cluster.connect();

  const id = await cluster.streams.add(
    stream,
    {
      type: 'profile.updated',
      profile: {
        id: '42',
        active: true,
      },
    },
    {
      jsonFields: true,
    },
  );

  console.log('Added stream ID:', id);

  consumer = await cluster.streams.process(
    {
      stream,
      group: 'workers',
      consumer: 'worker-1',
      handlerMode: 'message',
      autoAck: false,
      blockMs: 1_000,
      batchSize: 10,
    },
    async (message, context) => {
      console.log({
        id: message.id,
        data: message.data,
      });

      await context.ack();
    },
  );

  console.log(consumer.snapshot());
} finally {
  await consumer?.stop({
    drain: true,
    timeoutMs: 5_000,
  });

  await cluster.close({
    drain: true,
  });
}
```

`XADD`, group creation, read, and acknowledgement results remain Redis-controlled.

---

# **23. Stream Events**

`StreamManager` extends `EventEmitter`, but its events are emitted on:

```js
cluster.streams
```

They are not automatically forwarded as `RedisCluster` events.

| Event                | Payload purpose                   |
| -------------------- | --------------------------------- |
| `stream:add`         | Appended stream and ID            |
| `group:created`      | New group                         |
| `group:exists`       | Existing `BUSYGROUP` was accepted |
| `consumer:start`     | Consumer loop started             |
| `consumer:stop`      | Consumer loop stopped             |
| `consumer:pause`     | Consumer paused                   |
| `consumer:resume`    | Consumer resumed                  |
| `backpressure`       | Handler in-flight limit reached   |
| `message:received`   | Message accepted for handling     |
| `message:processed`  | Handler completed                 |
| `message:ack`        | Acknowledgement completed         |
| `message:retry`      | Retry delay or request            |
| `message:failed`     | Handler failed                    |
| `pending:claimed`    | Pending message reclaimed         |
| `message:deadletter` | Dead-letter entry created         |
| `loop:error`         | Consumer read-loop failure        |

Manager event emission is disabled when:

```js
streams.observability === false
```

Listener exceptions are caught by `StreamManager` and sent to its optional logger rather than propagated into the consumer loop.

---

# **24. `cluster.enterpriseStreams` Integration**

`EnterpriseStreams` is constructed with:

```js
new EnterpriseStreams(
  cluster,
  cluster.streams,
);
```

It therefore shares the exact same `StreamManager` instance.

## **24.1 Public surface**

| Member                         | Purpose                                                 | Return                 |
| ------------------------------ | ------------------------------------------------------- | ---------------------- |
| `deadLetters(stream, options)` | Creates a `DeadLetterManager`                           | Manager                |
| `delayedQueue(name, options)`  | Creates a `DelayedStreamQueue`                          | Queue object           |
| `lag(stream, group)`           | Collects length, group information, and pending summary | Promise for lag object |

## **24.2 `lag()` return**

```js
{
  stream,
  group,
  length,
  pending,
  groupInfo,
  lag,
  lastDeliveredId,
}
```

The three source queries execute concurrently:

```txt
XLEN
XINFO GROUPS
XPENDING
```

They do not form one atomic Redis snapshot.

---

# **25. Delayed Stream Queue**

```js
const queue =
  cluster.enterpriseStreams.delayedQueue(name, options);
```

The default keys are:

```txt
rawnode:queue:{<tag>}:<name>:scheduled
rawnode:queue:{<tag>}:<name>:payloads
rawnode:queue:{<tag>}:<name>:stream
```

The default tag is the queue name.

## **25.1 `dispatch()`**

`dispatch(payload, options)`:

1. Creates or uses a job ID.
2. Calculates `availableAt`.
3. JSON-stringifies a local envelope.
4. Runs a two-command cluster pipeline:

```txt
HSET <payload-key> <id> <encoded-envelope>
ZADD <schedule-key> <availableAt> <id>
```

5. Returns:

```js
{
  id,
  availableAt,
  result,
}
```

`result` is the two-entry cluster pipeline result array.

> **Atomicity**
>
> The two commands are pipelined, not wrapped in `MULTI`/`EXEC`. A failure can leave one command applied without the other.

## **25.2 `promote()`**

`promote(options)` sends one `EVAL` command with three keys:

```txt
schedule key
payload hash
destination stream
```

The default generated keys share one hash tag.

Custom key overrides must preserve one slot or cluster keyspec validation can reject the command.

⚠️ The script’s exact server-side atomicity and reply remain external Redis behavior.

---

# **26. EnterpriseStreams Code/Integration Mismatches**

## **26.1 Delayed-queue processing**

`DelayedStreamQueue.process()` wraps the current `StreamManager.process()` handler as:

```js
async (message, context) => {
  const payloadRaw = message.fields?.payload;
  // ...
}
```

The current `StreamManager` message shape contains:

```txt
message.data
```

not:

```txt
message.fields
```

Additionally, the wrapper declares two parameters. Under default `handlerMode: 'auto'`, `StreamManager` treats a two-parameter handler as legacy mode and invokes it with:

```txt
message.id
message.data
```

> **Code/Integration Mismatch**
>
> The current `DelayedStreamQueue.process()` wrapper is not compatible with the current StreamManager message contract. It does not reliably expose the delayed-job envelope to the supplied handler.
>
> ❌ Do not rely on `DelayedStreamQueue.process()` as a production consumer path in this current revision.

## **26.2 Dead-letter replay**

`DeadLetterManager.list()` directly returns `StreamManager.range()`, whose current result is the raw `XRANGE` reply.

`replay()` then attempts to read object-style fields such as:

```txt
fields.sourceStream
fields.payload
```

from the returned entry, but its fallback can be the raw alternating field array.

> **Code/Integration Mismatch**
>
> Automatic extraction of the original payload and source stream is not established for the current raw range reply.
>
> Supply an explicit `options.target` and verify the replayed field shape before using this path. The returned `{ replayed, failed }` object can otherwise report entry-level failures or replay the raw dead-letter fields rather than only the original payload.

---

# **27. `cluster.primitives` — RedisPrimitives Integration**

## **27.1 Purpose**

`RedisPrimitives` builds focused coordination helpers from:

* Registered Lua scripts.
* Generated hash-tagged keys.
* Cluster-routed Redis commands.
* Local timers and tokens.

The cluster exposes shortcuts:

```js
cluster.lock(name);
cluster.rateLimit(name, options);
cluster.idempotent(name, ttlMs, handler);
```

These methods delegate directly to the `RedisPrimitives` instance.

## **27.2 Prefix**

The primitive-key prefix is:

```txt
rawnode
```

unless configured through:

```js
{
  primitives: {
    prefix: 'application',
  },
}
```

## **27.3 Built-in key shapes**

For a primitive name such as `invoice-42`:

```txt
rawnode:lock:{invoice-42}
rawnode:fence:{invoice-42}
rawnode:rate:{invoice-42}
rawnode:idempotency:{invoice-42}
```

The braces create a shared Redis Cluster hash tag for related lock and fence keys.

---

# **28. `lock(name)`**

## **28.1 Return shape**

```js
const lock = cluster.lock(name);
```

returns:

```js
{
  acquire(options = {}): Promise<FencedLockLease>
}
```

The returned facade itself does not acquire anything.

## **28.2 Acquire options**

| Option         |                                Default | Meaning                       |
| -------------- | -------------------------------------: | ----------------------------- |
| `ttlMs`        | Derived from `ttl`, otherwise `10_000` | Lease TTL                     |
| `ttl`          |                                `'10s'` | Duration string alternative   |
| `waitMs`       |     Derived from `wait`, otherwise `0` | Total local wait period       |
| `wait`         |                                    `0` | Duration alternative          |
| `retryMs`      |                      `50`, minimum `5` | Delay between failed attempts |
| `token`        |                         `randomUUID()` | Owner token                   |
| `signal`       |                                   None | Aborts the local wait delay   |
| `autoRenew`    |                                 Falsey | Starts renewal timer          |
| `renewEveryMs` |           `max(100, floor(ttlMs / 3))` | Auto-renew interval           |

A zero wait still performs one acquisition attempt.

## **28.3 Redis command path**

The lock calls the registered script:

```txt
rawnode:lock:acquire
```

with two same-slot keys:

```txt
lock key
fence key
```

The script:

* Checks for an existing lock value.
* Increments a fence counter.
* Stores a token-and-fence value with a TTL.
* Returns the fence and stored value.

The exact server-side result is external Redis behavior.

## **28.4 Signal scope**

The supplied `AbortSignal` is used by the local sleep between attempts.

It is not forwarded by `RedisPrimitives` to the underlying script command itself.

---

# **29. Public-by-Return API — `FencedLockLease`**

| Member                    | Kind            | Purpose                               |
| ------------------------- | --------------- | ------------------------------------- |
| `name`                    | Property        | Primitive name                        |
| `token`                   | Property        | Generated or supplied owner token     |
| `fence`                   | Number property | Fencing number returned by the script |
| `value`                   | Property        | Stored token/fence representation     |
| `ttlMs`                   | Number property | Acquisition TTL                       |
| `released`                | Boolean         | Local release state                   |
| `lost`                    | Boolean         | Local loss state                      |
| `extend(ttlMs?)`          | Async method    | Runs compare-and-expire script        |
| `release()`               | Async method    | Runs compare-and-delete script        |
| `dispose()`               | Async method    | Alias for release                     |
| `[Symbol.asyncDispose]()` | Async method    | Alias for release                     |

## **29.1 Release behavior**

The first release:

* Clears the auto-renew interval.
* Sends the release script.
* Resolves to `true` when the script reply converts to `1`.

A later release returns:

```js
false
```

without sending another script.

## **29.2 Auto-renew loss event**

If an auto-renew Promise rejects, the lease:

1. Sets `lost = true`.
2. Emits on the cluster:

```txt
lock:lost
```

with:

```js
{
  name,
  fence,
  error,
}
```

3. Clears the renewal interval.

A successful command returning zero marks the lease lost but does not emit this event through that branch.

## **29.3 Fencing responsibility**

The lease returns a fence number, but this module does not enforce it against an external protected resource.

> **Operational requirement**
>
> A fencing token prevents stale-owner actions only when the protected system compares and rejects older fence numbers. That enforcement is outside this Redis primitive.

---

# **30. `rateLimit(name, options)`**

## **30.1 Signature**

```js
rateLimit(
  name,
  options = {},
): Promise<RateLimitDecision>
```

## **30.2 Options**

| Option     |                                   Default |
| ---------- | ----------------------------------------: |
| `now`      |                              `Date.now()` |
| `windowMs` | Derived from `window`, otherwise `60_000` |
| `window`   |                                    `'1m'` |
| `limit`    |                                      `60` |

## **30.3 Return shape**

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

The method uses the built-in `rawnode:rate:sliding` Lua script.

⚠️ Clock assumptions, sliding-window semantics, and Redis server behavior remain external operational concerns.

---

# **31. `idempotent(name, ttlMs, handler)`**

## **31.1 Signature**

```js
idempotent(
  name,
  ttlMs,
  handler,
): Promise<
  | {
      executed: true,
      duplicate: false,
      value: unknown,
    }
  | {
      executed: false,
      duplicate: true,
    }
>
```

## **31.2 Execution flow**

```txt
SET idempotency-key token PX ttl NX
              │
       ┌──────┴──────┐
       │             │
   accepted        not accepted
       │             │
       ▼             ▼
 run handler       return duplicate result
       │
  ┌────┴─────┐
  │          │
success    throws
  │          │
  ▼          ▼
return      best-effort DEL
value       then rethrow
```

The TTL defaults to:

```txt
60_000 ms
```

when the provided value does not produce a nonzero number.

## **31.3 What the primitive does not store**

The success result is not written back to Redis.

A duplicate call returns:

```js
{
  executed: false,
  duplicate: true,
}
```

It does not return the original handler’s value.

> **No exactly-once guarantee**
>
> This primitive is a temporary duplicate-suppression gate. It does not establish exactly-once processing across crashes, network ambiguity, TTL expiry, or external side effects.

---

# **32. Primitive Example**

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,

    primitives: {
      prefix: 'application',
    },
  },
);

cluster.on('error', console.error);

cluster.on('lock:lost', ({ name, fence, error }) => {
  console.error('Lock lease lost:', {
    name,
    fence,
    error,
  });
});

let lease;

try {
  await cluster.connect();

  lease = await cluster
    .lock('invoice-42')
    .acquire({
      ttl: '5s',
      wait: '1s',
      retryMs: 50,
      autoRenew: true,
    });

  console.log({
    fence: lease.fence,
    token: lease.token,
  });

  const limit = await cluster.rateLimit(
    'customer-42',
    {
      limit: 20,
      window: '1m',
    },
  );

  console.log('Rate-limit decision:', limit);

  const execution = await cluster.idempotent(
    'settlement-42',
    60_000,
    async () => {
      return {
        accepted: true,
      };
    },
  );

  console.log('Idempotency result:', execution);
} finally {
  await lease?.release();

  await cluster.close({
    drain: true,
  });
}
```

---

# **33. Primitive Operational Limitations**

* Deleting or replacing the four built-in script definitions can break primitive operations.
* `ScriptManager.define()` allows replacing an existing definition with the same name.
* Lock auto-renew uses an unreferenced interval.
* Cluster shutdown does not directly discover or release active lock leases.
* A retained auto-renew lease should be released explicitly before cluster shutdown.
* Lock acquisition abort applies to local retry sleep, not necessarily an in-flight Redis command.
* Rate limiting depends on the supplied or local process time.
* Idempotent success values are not stored.
* A rejected idempotent handler triggers best-effort unconditional `DEL` of the idempotency key.
* None of these helpers establishes distributed-system correctness independently of application design and Redis availability.

---

# **34. `namespace(prefix, options)`**

## **34.1 Signature**

```js
namespace(
  prefix,
  options = {},
): RedisNamespaceClient
```

A new wrapper is created on every call.

## **34.2 Constructor options**

| Option          |                   Default | Meaning                            |
| --------------- | ------------------------: | ---------------------------------- |
| `separator`     |                     `':'` | Joins prefix and key               |
| `hashTag`       |               `undefined` | Optional Redis Cluster hash tag    |
| `hashTag: true` | Uses the namespace prefix | Pins namespaced keys to that tag   |
| `strict`        |                   `false` | Unknown command keyspec behavior   |
| `maxKeyBytes`   |                   `1_024` | Maximum generated key size         |
| `tenant`        |               `undefined` | Stored in oversize-key diagnostics |

Trailing colons are removed from the initial prefix.

## **34.3 Key generation**

Without a hash tag:

```js
cluster
  .namespace('tenant')
  .key('profile');
```

produces:

```txt
tenant:profile
```

With:

```js
{
  hashTag: 'tenant-42'
}
```

it produces:

```txt
{tenant-42}:tenant:profile
```

With `hashTag: true`, the namespace prefix itself becomes the hash tag.

## **34.4 Command transformation**

The wrapper:

1. Copies the input command array.
2. Obtains key argument indexes from the current keyspec.
3. Prefixes only those arguments.
4. Calls the wrapped cluster’s `sendCommand()`.

The caller’s input command array is not intentionally mutated.

## **34.5 Convenience methods**

```txt
set()
get()
del()
exists()
expire()
hset()
hget()
sendCommand()
namespace()
withCodec()
```

## **34.6 Strict mode**

With:

```js
{
  strict: true
}
```

an unknown command keyspec rejects with:

```txt
REDIS_KEYSPEC_UNKNOWN
```

Without strict mode, current compatibility behavior treats argument index `1` as the key for an unknown command when it exists.

> **Security boundary**
>
> A namespace is a key transformation, not an authorization or tenant-isolation mechanism.

---

# **35. Namespace Cluster Semantics**

## **35.1 Same-slot behavior**

Ordinary namespacing does not force keys into one slot:

```txt
tenant:a
tenant:b
```

can hash to different slots.

A multi-key namespaced command such as:

```js
namespace.mget(...); // No dedicated mget convenience is present.
namespace.del('a', 'b');
```

still has to satisfy normal cluster slot rules.

Using one hash tag places the namespace’s keys into one slot:

```js
cluster.namespace(
  'tenant',
  {
    hashTag: 'tenant-42',
  },
);
```

This helps same-slot operations but concentrates all of those namespaced keys onto one cluster slot.

## **35.2 No decomposed multi-key helpers**

`RedisNamespaceClient` does not expose namespace-aware versions of:

```txt
mgetAcrossSlots()
existsAcrossSlots()
delAcrossSlots()
unlinkAcrossSlots()
```

Its ordinary `del()` and `exists()` remain single Redis commands.

## **35.3 Nested namespaces**

```js
const tenant = cluster.namespace('tenant');
const sessions = tenant.namespace('sessions');
```

creates a new wrapper around the original cluster with the combined prefix.

It preserves inherited options unless the child overrides them.

---

# **36. Namespace `chain()` Integration Mismatch**

`RedisNamespaceClient` exposes:

```js
chain(key, options = {}) {
  return this.client.chain(
    this.key(key),
    options,
  );
}
```

The current `RedisCluster` target does not define:

```txt
chain()
key()
forKey()
```

> **Code/Integration Mismatch**
>
> `cluster.namespace(...).chain(...)` is visible on the returned wrapper but is not compatible with the current `RedisCluster` coordinator.
>
> Calling it reaches an undefined underlying `cluster.chain` function and produces a native `TypeError`.
>
> ❌ Use the namespace wrapper’s supported command methods or explicitly constructed command arrays instead.

---

# **37. `withCodec(codec)`**

## **37.1 Signature**

```js
withCodec(
  codec = codecs.json(),
): RedisCodecClient
```

A codec must provide:

```js
{
  encode(value),
  decode(value),
}
```

The constructor throws a `TypeError` when either method is missing.

## **37.2 Public-by-return surface**

| Member                       | Purpose                                                 |
| ---------------------------- | ------------------------------------------------------- |
| `raw()`                      | Returns the wrapped `RedisCluster` or namespace wrapper |
| `set(key, value, ...args)`   | Encodes value, sends `SET`, returns raw Redis result    |
| `get(key)`                   | Sends `GET`, decodes result                             |
| `mget(...keys)`              | Sends one `MGET`, decodes each array result             |
| `hset(key, field, value)`    | Encodes one value                                       |
| `hset(key, object)`          | Encodes values from `Object.entries()`                  |
| `hget(key, field)`           | Decodes one value                                       |
| `sendCommand(args, options)` | Sends raw command, then decodes result unless disabled  |

Codec `encode()` and `decode()` can return Promises; the wrapper awaits them where applicable.

## **37.3 Built-in codecs**

| Codec                  | Encoding                     | Decoding                                  |
| ---------------------- | ---------------------------- | ----------------------------------------- |
| `codecs.string`        | String; nullish becomes `''` | Buffer to UTF-8 string; preserves nullish |
| `codecs.buffer`        | Buffer or converted Buffer   | Buffer result                             |
| `codecs.json(options)` | Tagged JSON text             | Parsed JavaScript value                   |
| `codecs.number`        | `String(Number(value))`      | JavaScript number                         |

`codecs` is exported from the package root. It is not exported by the cluster subpath.

---

# **38. JSON Codec Behavior**

The default `cluster.withCodec()` codec supports tagged representations for:

```txt
bigint
Buffer
Date
Map
Set
```

For example, a Buffer is encoded as JSON containing:

```js
{
  __rn: 'buffer',
  value: '<base64>',
}
```

Top-level `undefined` becomes the literal text:

```txt
undefined
```

and decodes back to JavaScript `undefined`.

## **38.1 BigInt option**

```js
codecs.json({
  bigint: 'number',
});
```

converts BigInt values to JavaScript numbers during encoding.

Without that option, the tagged representation restores a BigInt.

## **38.2 Parse and stringify errors**

The codec does not catch:

* Circular-structure `JSON.stringify()` errors.
* Invalid JSON `SyntaxError`.
* Application codec errors.

These reject the calling wrapper method.

## **38.3 Untrusted tagged values**

Decoding tagged JSON can construct:

```txt
BigInt
Buffer
Map
Set
Date
```

Treat codec input stored by untrusted writers as untrusted application data.

---

# **39. Codec Cluster Semantics**

## **39.1 `mget()` is one command**

```js
await codec.mget(
  'a',
  'b',
);
```

sends:

```txt
MGET a b
```

It does not use `cluster.mgetAcrossSlots()`.

All supplied keys must satisfy normal cluster same-slot validation.

## **39.2 Raw command decoding**

By default:

```js
await codec.sendCommand(args);
```

decodes:

* The entire result when it is not an array.
* Every top-level array item when it is an array.

This is suitable only when the Redis result actually contains codec-encoded values.

For commands returning status text, counts, nested protocol structures, or mixed metadata, use:

```js
{
  decode: false
}
```

## **39.3 `SET` and `HSET` result behavior**

The convenience `set()` and `hset()` methods return the underlying Redis command result without applying the codec to the acknowledgement.

## **39.4 Object-form `hset()`**

Object-form encoding uses:

```js
Object.entries(field);
```

A `Map` is not converted through its entries by this branch.

---

# **40. Namespace and Codec Composition Example**

## **Prerequisites**

* The package root is available for the exported `codecs` collection.
* All namespaced multi-key operations use one hash tag when necessary.

```js
import {
  createCluster,
  codecs,
} from 'rawnode-redis';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
  },
);

cluster.on('error', console.error);

try {
  await cluster.connect();

  const tenant = cluster.namespace(
    'tenant',
    {
      hashTag: 'tenant-42',
      strict: true,
      maxKeyBytes: 2_048,
      tenant: '42',
    },
  );

  const profiles = tenant.withCodec(
    codecs.json(),
  );

  await profiles.set(
    'profile',
    {
      id: 42n,
      name: 'Ada',
      tags: new Set([
        'active',
        'verified',
      ]),
    },
  );

  const profile = await profiles.get(
    'profile',
  );

  console.log(profile);

  console.log(
    tenant.key('profile'),
  );
  // {tenant-42}:tenant:profile
} finally {
  await cluster.close({
    drain: true,
  });
}
```

The wrapper opens no additional sockets and requires no wrapper-specific cleanup.

---

# **41. Integration Request and Reply Matrix**

| Integration            | RawNode Redis sends                                        | Redis normally replies           | Exposed result                                      |
| ---------------------- | ---------------------------------------------------------- | -------------------------------- | --------------------------------------------------- |
| Registered script      | `EVALSHA`, with possible `SCRIPT LOAD`/`EVAL` recovery     | ⚠️ Script-specific reply         | Passed through                                      |
| Function load          | `FUNCTION LOAD [REPLACE]`                                  | ⚠️ Library name or error         | Passed through; textual copy retained in load state |
| Function call          | `FCALL` or `FCALL_RO`                                      | ⚠️ Function-specific reply       | Passed through                                      |
| Stream append          | `XADD`                                                     | ⚠️ Stream ID                     | Passed through                                      |
| Consumer read          | `XREADGROUP`                                               | ⚠️ Nested stream reply or null   | Internally normalized into messages                 |
| Stream acknowledgement | `XACK`                                                     | ⚠️ Integer count                 | Passed through                                      |
| Lock acquire           | `EVALSHA`/recovery for built-in script                     | ⚠️ Fence/value array or null     | `FencedLockLease` or rejection                      |
| Rate limit             | Built-in script call                                       | ⚠️ Decision array                | Normalized decision object                          |
| Idempotency gate       | `SET ... PX ... NX`, and possibly `DEL` on handler failure | ⚠️ Status/null and count         | Execution-status object                             |
| Namespace              | Original command with prefixed key arguments               | Command-specific                 | Passed through                                      |
| Codec get              | `GET` through wrapped client                               | Bulk value or null               | Decoded value                                       |
| Codec set              | `SET` with encoded value                                   | Status or command-specific reply | Raw result                                          |

---

# **42. Manager and Wrapper Cleanup**

## **42.1 Current cluster-close integration**

The current cluster shutdown performs:

```txt
streams.stopAll({
  timeoutMs: options.timeoutMs || 5_000
})
        │
        ▼
functions.close()
        │
        ▼
registry.close(options)
```

The stream stop rejection is caught and discarded by `RedisCluster.close()`.

`functions.close()` is called synchronously.

## **42.2 Not explicitly closed by `RedisCluster.close()`**

The current target does not call:

```txt
scripts.close()
scripts.destroy()
primitives.close()
enterpriseStreams.close()
```

`RedisPrimitives` and `EnterpriseStreams` expose no manager-level close method.

## **42.3 Wrappers**

Namespace and codec wrappers:

* Hold references to the underlying client.
* Own no node registry.
* Own no sockets.
* Own no timers.
* Require no separate close call.

## **42.4 Lock leases**

A lock lease can own an auto-renew interval.

Release or async-dispose it before cluster shutdown:

```js
await lease.release();
```

Cluster close does not enumerate active lock leases.

## **42.5 Stream consumer controllers**

Explicitly stop a controller when its application task ends.

Cluster shutdown also invokes `streams.stopAll()`, but application-level stop provides a clearer lifecycle boundary and lets the caller inspect the controller result and state.

---

# **43. Error Inventory**

| Error / Code                      | Origin                                 | Trigger                                                         | Delivery                                      |
| --------------------------------- | -------------------------------------- | --------------------------------------------------------------- | --------------------------------------------- |
| `SCRIPT_INVALID_NAME`             | ScriptManager                          | Invalid script name                                             | Synchronous manager-method throw              |
| `SCRIPT_INVALID_SOURCE`           | ScriptManager                          | Empty, invalid, oversized source, or registry limit             | Synchronous throw                             |
| `SCRIPT_INVALID_KEYS`             | ScriptManager                          | Invalid key list, expected-key mismatch, or invalid `numKeys`   | Throw or rejected async method                |
| `SCRIPT_INVALID_ARGS`             | ScriptManager                          | Invalid argument list or custom validation failure              | Throw or rejection                            |
| `SCRIPT_CLUSTER_CROSS_SLOT`       | ScriptManager                          | Script keys hash to different slots                             | Rejected execution Promise                    |
| `SCRIPT_NOT_DEFINED`              | ScriptManager                          | Requested name is absent                                        | Throw or rejection                            |
| `SCRIPT_MANAGER_CLOSED`           | ScriptManager                          | Operation requires an open manager                              | Throw or rejection                            |
| `SCRIPT_LOAD_FAILED`              | ScriptManager                          | Load fails or in-flight limit is reached                        | Rejected Promise                              |
| `SCRIPT_SHA_MISMATCH`             | ScriptManager                          | `SCRIPT LOAD` returns another SHA                               | Rejected Promise                              |
| `SCRIPT_NOSCRIPT`                 | ScriptManager                          | Script remains missing after load/retry                         | Rejected Promise                              |
| `SCRIPT_TIMEOUT`                  | ScriptManager                          | Manager-local timeout race expires                              | Rejected Promise                              |
| `REDIS_FUNCTION_NAME_INVALID`     | FunctionManager                        | Invalid library or Function name                                | Synchronous throw                             |
| `REDIS_FUNCTION_SOURCE_INVALID`   | FunctionManager                        | Empty source                                                    | Synchronous throw                             |
| `REDIS_FUNCTION_SOURCE_TOO_LARGE` | FunctionManager                        | Source exceeds configured limit                                 | Synchronous throw                             |
| `REDIS_FUNCTION_REGISTRY_FULL`    | FunctionManager                        | Local registry limit reached                                    | Synchronous throw                             |
| `REDIS_FUNCTION_NOT_REGISTERED`   | FunctionManager                        | Load requested for absent library                               | Throw or rejection                            |
| `REDIS_FUNCTION_MANAGER_CLOSED`   | FunctionManager                        | Open-only operation after close                                 | Throw or rejection                            |
| `STREAM_INVALID_KEY`              | StreamManager                          | Missing or invalid stream key                                   | Throw or rejection                            |
| `STREAM_INVALID_GROUP`            | StreamManager                          | Missing or invalid group                                        | Throw or rejection                            |
| `STREAM_INVALID_CONSUMER`         | StreamManager                          | Missing or invalid consumer                                     | Throw or rejection                            |
| `STREAM_INVALID_ID`               | StreamManager                          | Invalid stream ID                                               | Throw or rejection                            |
| `STREAM_INVALID_DATA`             | StreamManager                          | Malformed or empty stream fields                                | Throw or rejection                            |
| `STREAM_INVALID_HANDLER`          | StreamManager                          | `process()` handler is not a function                           | Rejected Promise                              |
| `STREAM_CONSUMER_EXISTS`          | StreamManager                          | Duplicate consumer loop                                         | Rejected Promise                              |
| `STREAM_BACKPRESSURE`             | StreamManager                          | Consumer count limit reached                                    | Rejected Promise                              |
| `STREAM_GROUP_CREATE_FAILED`      | StreamManager                          | Group creation fails                                            | Rejected Promise                              |
| `STREAM_CLAIM_FAILED`             | StreamManager                          | Auto-claim operation fails                                      | Rejected Promise                              |
| `STREAM_DEADLETTER_FAILED`        | StreamManager                          | Dead-letter operation fails                                     | Rejected Promise                              |
| `REDIS_OPERATION_ABORTED`         | RedisPrimitives                        | Lock wait signal aborts                                         | Rejected acquisition Promise                  |
| `REDIS_LOCK_NOT_ACQUIRED`         | RedisPrimitives                        | Lock not obtained before deadline                               | Rejected acquisition Promise                  |
| `REDIS_KEY_TOO_LONG`              | Namespace wrapper                      | Generated key exceeds `maxKeyBytes`                             | Synchronous `key()` throw or rejected command |
| `REDIS_KEYSPEC_UNKNOWN`           | Namespace / keyspec                    | Strict namespace cannot identify key arguments                  | Rejected wrapper command                      |
| Native `TypeError`                | Codec wrapper                          | Missing client, invalid codec, or incompatible use              | Synchronous constructor or method failure     |
| Native `SyntaxError`              | JSON codec / enterprise stream parsing | Invalid JSON text                                               | Rejected Promise or synchronous codec decode  |
| Routed cluster error              | RedisCluster                           | Connection, topology, redirect, timeout, or Redis reply failure | Passed through or wrapped rejection           |

Redis-controlled script, Function, and Streams errors can vary by Redis version, configuration, command support, and permissions.

---

# **44. Performance Characteristics**

## **44.1 Scripts**

* SHA-1 is calculated when a script is defined.
* Definitions and loaded scopes are retained in Maps and Sets.
* Concurrent loads for one scope are deduplicated.
* Script execution normally begins with `EVALSHA`.
* `NOSCRIPT` recovery adds one or more Redis round trips.
* `loadAll()` can start loading several definitions concurrently, while each definition’s node walk is sequential.

## **44.2 Functions**

* SHA-256 is calculated during local registration.
* Library records are frozen.
* In-flight loads are deduplicated by library and scope.
* `preload()` uses bounded worker-style concurrency over local library names.
* `loadAllNodes()` visits selected cluster nodes sequentially through `forEachNode()`.

## **44.3 Streams**

* Field encoding is linear in the number of supplied field/value pairs.
* Active consumers are retained in a Map.
* Handler concurrency and maximum in-flight work are bounded by consumer options.
* Blocking reads can keep per-node role resources occupied.
* Reclaiming and dead-letter handling add Redis commands.
* Stream consumer loops use timers and repeated command Promises.

## **44.4 Primitives**

* Lock acquisition can retry until `waitMs` expires.
* Auto-renew creates one interval per renewing lease.
* Rate limiting executes one Lua script per decision.
* Idempotency executes one `SET`, plus one `DEL` after handler failure.

## **44.5 Namespaces and codecs**

* Namespace operations allocate a command-array copy and new prefixed key strings.
* Key byte length is calculated for every generated key.
* JSON codec encoding and decoding run in the calling JavaScript environment.
* Codec wrappers do not use the standalone client’s JSON worker pool.
* Large JSON values can therefore contribute event-loop work.

> No benchmark result is established by this module. Measure topology-refresh cost, routed-command latency, redirect frequency, replica-read behavior, pipeline fan-out, node-connection pressure, allocations, and event-loop delay in the deployment environment.

---

# **45. Security and Operational Safety**

## **45.1 Lua and Function source**

Registered Lua and Function source is sent to Redis as supplied.

These programs can mutate Redis state, read keys, delete data, or invoke other allowed Redis commands.

RawNode Redis does not sandbox user-provided source.

## **45.2 Script and Function keys**

Use correct same-slot hash tags.

Disabling local script validation or passing inconsistent Function keys does not make cross-slot execution safe.

## **45.3 Namespace boundaries**

A namespace:

* Prefixes detected key arguments.
* Does not configure Redis ACLs.
* Does not prevent another client from reading the generated key.
* Does not create cryptographic tenant isolation.
* Can mis-prefix unknown commands under compatibility fallback mode.

Use strict mode when unknown command handling must fail closed.

## **45.4 Codec input**

Codec decoding can parse data written by other clients.

Treat decoded JSON and tagged values as untrusted input and validate them before application use.

## **45.5 Stream payloads**

Stream fields and dead-letter payloads are untrusted Redis data.

JSON parsing and handler execution can fail.

Handler failure can leave entries pending for later reclaiming.

## **45.6 Locks**

A successful Redis lock acquisition does not, by itself, establish correctness for an external resource.

Applications should:

* Enforce returned fences.
* Keep critical work shorter than the effective lease or renew it.
* Handle `lost`.
* Release the lease.
* Make protected operations safe under retries and ambiguous failures.

## **45.7 Idempotency**

The supplied handler can perform external side effects that Redis cannot roll back.

A process failure after an external effect but before the application observes the result remains an application-level ambiguity.

---

# **46. Decision Guide**

| Requirement                                              | Use                                                                                                             |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Reusable Lua with SHA tracking and `NOSCRIPT` recovery   | `cluster.scripts`                                                                                               |
| Deploy server-side Function libraries to cluster masters | `cluster.functions.deploy()`                                                                                    |
| Call a preloaded Redis Function                          | `cluster.functions.call()`                                                                                      |
| Append, read, acknowledge, and reclaim stream work       | `cluster.streams`                                                                                               |
| Long-running consumer loop                               | `cluster.streams.process()`                                                                                     |
| Stream length/group/pending operational summary          | `cluster.enterpriseStreams.lag()`                                                                               |
| Scheduled queue dispatch and promotion                   | `cluster.enterpriseStreams.delayedQueue()` with current limitations                                             |
| Compare-and-delete fenced lock                           | `cluster.lock()`                                                                                                |
| Sliding-window decision                                  | `cluster.rateLimit()`                                                                                           |
| Temporary duplicate suppression                          | `cluster.idempotent()`                                                                                          |
| Deterministic key prefixing                              | `cluster.namespace()`                                                                                           |
| Same-slot namespace                                      | `namespace(..., { hashTag })`                                                                                   |
| Typed value encoding and decoding                        | `cluster.withCodec()`                                                                                           |
| Namespacing plus typed values                            | `cluster.namespace(...).withCodec(codec)`                                                                       |
| Cross-slot decoded `MGET`                                | ❌ Not implemented by the codec wrapper; use explicit cluster-level decomposition and decode the returned values |

---

# **47. Confirmed Limitations**

| Limitation                                                    | Source-grounded behavior                                                              |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Managers are eagerly created                                  | All five manager properties exist immediately after construction                      |
| Managers share the cluster                                    | They do not own independent topology coordinators                                     |
| Keyless manager commands use one master                       | They are not automatically broadcast                                                  |
| Script load scope can be local                                | `load()` without key routing does not establish all-master loading                    |
| `loadAll()` defaults to masters                               | Its `loadedEverywhere` flag does not include replicas under current cluster defaults  |
| Function `load()` without route loads one selected master     | The topology-generation scope is local bookkeeping                                    |
| Function calls do not auto-deploy                             | Missing libraries are not recovered by `call()`                                       |
| Function multi-key same-slot validation is absent             | The first key determines client-side routing                                          |
| Function administrative methods are one-node commands         | `flush()`, `delete()`, `list()`, `dump()`, and `restore()` are not cluster broadcasts |
| `minimumVersion` is not enforced                              | It is registration metadata                                                           |
| Stream reads can require same-slot hash tags                  | Multi-stream `XREAD` is validated by cluster keyspec                                  |
| `read()` and `readGroup()` return raw replies                 | Normalization is separate                                                             |
| Consumer handler arity changes invocation mode                | Two declared parameters mean legacy mode unless explicitly overridden                 |
| Consumer processing is not exactly once                       | Failed work can remain pending                                                        |
| Cluster close catches stream-stop failures                    | A stream-stop rejection is not propagated from `close()`                              |
| Enterprise delayed-queue processing is mismatched             | Current wrapper expects a message shape StreamManager does not expose                 |
| Dead-letter replay shape is not fully aligned                 | Raw `XRANGE` entries are treated partly as object-shaped records                      |
| Delayed queue dispatch is not atomic                          | It uses a two-command pipeline                                                        |
| Custom delayed-queue keys can cross slots                     | The caller must preserve hash-tag consistency                                         |
| Primitive scripts can be replaced or deleted                  | Their names live in the shared ScriptManager registry                                 |
| Active lock leases are not tracked by cluster shutdown        | Explicit release is required                                                          |
| Lock abort does not cancel in-flight script execution         | The signal controls local retry delay                                                 |
| Lock correctness is not self-establishing                     | External systems must enforce fences                                                  |
| Idempotency does not store results                            | Duplicate callers receive no original value                                           |
| Idempotency is not exactly once                               | External side effects remain outside Redis rollback                                   |
| Namespace is not an ACL                                       | It only transforms keys                                                               |
| Unknown namespace commands can use fallback key index         | Set `strict: true` to reject unknown specs                                            |
| Namespace `chain()` is incompatible with current RedisCluster | The underlying coordinator has no `chain()` method                                    |
| Namespace multi-key commands are not decomposed               | Normal same-slot validation applies                                                   |
| Codec `mget()` is not cross-slot                              | It sends one `MGET`                                                                   |
| Codec `sendCommand()` can over-decode                         | Mixed or status replies may not be codec values                                       |
| JSON codec runs locally                                       | No worker-thread offload is used by this wrapper                                      |
| JSON parsing/stringifying can throw                           | Errors are passed to the caller                                                       |
| Namespace and codec wrappers have no independent cleanup      | They remain references to the underlying cluster                                      |
| ScriptManager is not explicitly closed by cluster shutdown    | Its registry remains in memory on the cluster object                                  |
| Functions are closed during cluster shutdown                  | Their local loaded/in-flight state is cleared                                         |
| Function and script invalidation is local only                | Redis server state is not removed                                                     |
| No benchmark guarantee                                        | Deployment measurement is required                                                    |

---

# **48. Chapter Summary**

The higher-level integrations all sit above the existing cluster router:

```txt
Manager or wrapper
        │
        ▼
Build or transform Redis command
        │
        ├─► validate keys or values
        ├─► track local registry/state
        └─► choose command-specific behavior
        │
        ▼
RedisCluster command path
        │
        ▼
per-node standalone client
```

The central integration rules are:

* `scripts`, `streams`, `functions`, `primitives`, and `enterpriseStreams` are constructed with the cluster.
* `RedisPrimitives` registers its built-in Lua definitions into the shared ScriptManager.
* Script calls validate multi-key slot consistency by default.
* Script execution supports optimistic `EVALSHA` and configurable `NOSCRIPT` recovery.
* Script `loadAll()` visits known masters through `forEachNode()`.
* Function libraries must be explicitly loaded or deployed.
* Function calls route by the first key but do not locally validate all Function keys against one slot.
* Function load state is invalidated after topology replacement and `MOVED`.
* Stream commands use ordinary cluster routing.
* Multi-stream reads must satisfy normal same-slot validation.
* `process()` returns a callable consumer controller with explicit stop, pause, metrics, snapshot, and health APIs.
* Cluster shutdown asks the StreamManager to stop active consumers.
* Enterprise delayed queues generate same-slot keys by default, but dispatch uses a non-atomic pipeline.
* The current delayed-queue processing and dead-letter replay integrations have documented shape mismatches.
* Locks and rate limits execute registered Lua scripts using hash-tagged keys.
* Lock leases must be explicitly released and external systems must enforce fences.
* The idempotency helper suppresses duplicate execution temporarily but does not store results or guarantee exactly-once effects.
* Namespace wrappers prefix detected Redis key arguments before cluster routing.
* Namespace hash tags can intentionally place related keys in one slot.
* Namespace wrappers do not provide security isolation or cross-slot decomposition.
* Codec wrappers encode values before commands and decode selected replies afterward.
* Codec `mget()` remains a normal same-slot `MGET`.
* Namespace and codec wrappers own no sockets and require no separate cleanup.
* Topology invalidation clears local script and Function load assumptions without deleting server-side state.

Reply: “Begin Chapter 13” to continue.
