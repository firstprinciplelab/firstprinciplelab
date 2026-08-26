# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 11 — Scripts, Functions, Streams, and Distributed Primitives**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/index.js`, `src/redis/config/options.js`, `src/redis/commands/metadata.js`, `src/redis/core/connection.js`, `src/redis/utils/scripts.js`, `src/redis/utils/streams.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/features/primitives/index.js`, `src/redis/features/streams/index.js`, `src/redis/features/streams/EnterpriseStreams.js`, `src/redis/utils/crc16.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Integration Overview**

`RawNodeRedis` eagerly creates five higher-level integration objects:

```txt
client.scripts
client.streams
client.functions
client.primitives
client.enterpriseStreams
```

These objects do not replace the client’s command lifecycle. They validate or shape higher-level operations and then delegate Redis commands through the same `sendCommand()`, `sendCommandToKey()`, pipeline, and topology-hook surfaces used elsewhere by the client.

The client also exposes three primitive convenience methods:

```js
client.lock(name)
client.rateLimit(name, options)
client.idempotent(name, ttlMs, handler)
```

They delegate directly to `client.primitives`.

---

# **2. What Problem Do These Integrations Solve?**

## **2.1 Challenge 1 — Reusable Lua scripts need identity and `NOSCRIPT` recovery**

Using raw `EVAL` for every operation repeatedly sends the full Lua source. Using `EVALSHA` requires applications to calculate a SHA, load the source, recognize `NOSCRIPT`, and retry correctly.

`ScriptManager` provides:

* Local named-script registration.
* SHA-1 calculation.
* Optional preload.
* `EVALSHA`-first execution.
* Configurable `NOSCRIPT` recovery.
* Per-scope loaded-state tracking.
* Load-operation deduplication.
* Optional same-slot validation.
* Direct `EVAL` and `EVALSHA` helpers.

## **2.2 Challenge 2 — Redis Functions have deployment state separate from ordinary commands**

A Redis Function call requires the library to exist on the target Redis process. Reconnects or topology changes can invalidate the client’s assumptions about which libraries are loaded.

`FunctionManager` provides:

* A local function-library registry.
* SHA-256 source checksums.
* `FUNCTION LOAD`.
* Per-scope loaded-state tracking.
* Concurrent-load deduplication.
* Multi-node deployment through the client’s topology hook.
* `FCALL` and `FCALL_RO`.
* Function administration commands.
* Explicit invalidation after connection loss.

## **2.3 Challenge 3 — Redis Streams consumers are long-lived resources**

A consumer loop must coordinate:

* Consumer-group creation.
* Blocking reads.
* Message decoding.
* Handler concurrency.
* Acknowledgements.
* Handler failures.
* Pending-message recovery.
* Optional dead-letter handling.
* Pause, resume, stop, and shutdown behavior.

`StreamManager` owns these application-level loops while continuing to use the client’s command path.

## **2.4 Challenge 4 — Coordination primitives require several Redis operations**

Locks, rate limits, and idempotency gates require more than a single generic command.

`RedisPrimitives` supplies source-defined implementations using:

* Registered Lua scripts.
* Hash-tagged keys.
* Fence counters.
* TTL-bearing keys.
* Local retry loops.
* Normalized result objects.

These helpers are convenience mechanisms. They do not establish exactly-once execution or a complete multi-node distributed-lock protocol.

## **2.5 Challenge 5 — Higher-level stream workflows combine several lower-level operations**

`EnterpriseStreams` builds on `StreamManager` and the base client to expose:

* Dead-letter stream helpers.
* Delayed stream queues.
* Consumer-group lag aggregation.

It owns no socket or consumer registry of its own.

## **2.6 Challenge 6 — Connection loss invalidates deployment assumptions**

A reconnect can reach a Redis process that does not contain the same loaded Lua scripts or Function libraries.

On every main-connection `disconnect`, `RawNodeRedis` performs:

```js
this.scripts?.markUnloaded?.();
this.functions?.invalidate?.();
```

This changes local deployment state only. It does not send `SCRIPT FLUSH`, `FUNCTION FLUSH`, or a reload command during the disconnect handler.

---

# **3. Construction Order and Owned State**

The constructor creates the integrations in this order:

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
     │
     ├─► defines four built-in Lua scripts
     │
     ▼
EnterpriseStreams
     └─► reuses the existing StreamManager
```

## **3.1 Construction matrix**

| Client property     | Constructed type    | Package reachability                       | Immediate state                                         |                       Immediate Redis I/O? |
| ------------------- | ------------------- | ------------------------------------------ | ------------------------------------------------------- | -----------------------------------------: |
| `scripts`           | `ScriptManager`     | Package root and `rawnode-redis/scripts`   | Script registry, metrics, loaded-state maps             | Only when `scripts.preload` schedules work |
| `streams`           | `StreamManager`     | Package root and `rawnode-redis/streams`   | Empty consumer registry and metrics                     |                                         No |
| `functions`         | `FunctionManager`   | Package root and `rawnode-redis/functions` | Empty library, loaded-state, and in-flight maps         |                                         No |
| `primitives`        | `RedisPrimitives`   | Package root                               | Primitive facade; four script definitions added locally |                                         No |
| `enterpriseStreams` | `EnterpriseStreams` | Package root and `rawnode-redis/streams`   | References to the client and existing `StreamManager`   |                                         No |

> **Function-manager identity**
>
> `client.js` imports:
>
> ```js
> import {
>   FunctionManager as RedisFunctionManager
> } from './features/functions/FunctionManager.js';
> ```
>
> The local name `RedisFunctionManager` is an alias for the module’s `FunctionManager` class. The client does not instantiate the separately exported empty subclass named `RedisFunctionManager`.

## **3.2 No additional socket at construction**

None of these integrations directly constructs a `RedisConnection`.

Later operations can indirectly use more sockets:

* Blocking Stream reads can be routed through the client’s blocking-role pool.
* Cluster clients can route script or Function operations to node clients.
* A stream consumer can repeatedly acquire blocking-role resources through `sendCommand()` routing.

## **3.3 Primitive script registration**

`RedisPrimitives` synchronously defines these scripts in `client.scripts`:

| Script name            | Key count | Purpose                                          |
| ---------------------- | --------: | ------------------------------------------------ |
| `rawnode:lock:acquire` |       `2` | Acquire a TTL lock and increment a fence counter |
| `rawnode:lock:release` |       `1` | Compare the stored value and delete the lock     |
| `rawnode:lock:extend`  |       `1` | Compare the stored value and extend the lock TTL |
| `rawnode:rate:sliding` |       `1` | Apply a sliding-window rate check                |

No `SCRIPT LOAD` command is sent during this registration.

If restrictive `scripts.maxScripts` or `scripts.maxScriptBytes` settings reject one of these definitions, `RawNodeRedis` construction can fail synchronously.

## **3.4 Preload ordering**

When:

```js
scripts: {
  preload: true,
}
```

`ScriptManager` schedules `preload()` with `queueMicrotask()`.

`RedisPrimitives` registers its four scripts later in the same synchronous constructor call, before that microtask executes. The primitive scripts can therefore be included in the preload operation.

---

# **4. Responsibility and Command Flow**

```txt
Application
    │
    ├─► client.scripts
    │      ├─ local registry and SHA-1
    │      ├─ EVALSHA / SCRIPT LOAD / EVAL
    │      └─ sendCommandToKey / forEachNode hooks
    │
    ├─► client.functions
    │      ├─ local library manifest and SHA-256
    │      ├─ FUNCTION LOAD / FCALL
    │      └─ sendCommandToKey / forEachNode hooks
    │
    ├─► client.streams
    │      ├─ XADD / XGROUP / XREADGROUP / XACK / ...
    │      └─ long-lived StreamConsumerController loops
    │
    ├─► client.primitives
    │      ├─ ScriptManager-backed locks and rate limits
    │      └─ SET NX idempotency gate
    │
    └─► client.enterpriseStreams
           ├─ StreamManager delegation
           ├─ client.pipeline()
           └─ raw EVAL for delayed promotion
                    │
                    ▼
              RawNodeRedis command path
                    │
                    ├─ command policy
                    ├─ RESP encoder
                    ├─ CommandTicket
                    ├─ CommandEnvelope
                    ├─ RedisConnection
                    └─ parsed Redis reply
```

Unless a manager explicitly normalizes a reply, returned Redis values retain the parser’s normal shapes. With the current parser defaults, bulk strings are generally Buffers.

---

# **5. Topology Integration Hooks**

Scripts and Functions can call two topology-neutral client methods:

```js
sendCommandToKey(key, args, options)
forEachNode(handler)
```

## **5.1 Standalone base behavior**

In the base `RawNodeRedis` class:

```js
sendCommandToKey(_key, args, options) {
  return this.sendCommand(args, options);
}
```

The key is ignored. No Cluster slot routing is performed.

The base implementation of:

```js
forEachNode(fn)
```

calls the handler once with the current client and returns a one-element result array.

Consequently:

| Manager operation             | Base standalone meaning                                                 |
| ----------------------------- | ----------------------------------------------------------------------- |
| `scripts.loadAll()`           | Loads every registered script on the one standalone endpoint            |
| `functions.loadAllNodes()`    | Loads the selected library through the one standalone client            |
| `functions.deploy()`          | Uses the same one-node hook unless a topology-aware client overrides it |
| Script or Function `routeKey` | Does not change standalone connection selection                         |

Cluster-aware clients can override these hooks. That behavior is outside the base `src/redis/client.js` contract.

## **5.2 Local slot validation can still apply**

`ScriptManager` validates multi-key Lua calls against Redis Cluster hash slots by default—even when used with the standalone base client.

This means a standalone multi-key script can be rejected locally if the keys calculate to different slots.

Use matching Redis hash tags:

```txt
account:{42}:state
account:{42}:history
```

or explicitly disable validation for that call when standalone behavior is intended.

`FunctionManager.call()` does not perform an equivalent local same-slot check. Redis controls any resulting cross-slot failure on a topology that enforces it.

---

# **6. `client.scripts` — Lua Script Integration**

## **6.1 Property contract**

```js
client.scripts: ScriptManager
```

`ScriptManager` is package-public from:

```js
import { ScriptManager } from 'rawnode-redis';
```

and:

```js
import ScriptManager from 'rawnode-redis/scripts';
```

The instance is created unconditionally.

## **6.2 Script-manager defaults**

| Option                      | Type    |             Default | Meaning                                                  |
| --------------------------- | ------- | ------------------: | -------------------------------------------------------- |
| `maxScripts`                | Number  |             `10000` | Maximum local script definitions                         |
| `maxScriptBytes`            | Number  |            `524288` | Maximum UTF-8 bytes per Lua source                       |
| `maxKeys`                   | Number  |            `100000` | Maximum keys supplied to one execution                   |
| `maxArgs`                   | Number  |            `100000` | Maximum non-key arguments                                |
| `maxInFlightLoads`          | Number  |              `4096` | Maximum concurrent `SCRIPT LOAD` operations              |
| `strict`                    | Boolean |             `false` | Require source-supported argument types and array inputs |
| `preload`                   | Boolean |             `false` | Schedule `loadAll()` in a microtask                      |
| `noscriptStrategy`          | String  | `load-then-evalsha` | `NOSCRIPT` recovery mode                                 |
| `loadBeforeRun`             | Boolean |             `false` | Load before the first `EVALSHA` attempt                  |
| `fallbackEvalOnLoadFailure` | Boolean |              `true` | Use `EVAL` if load/retry fails                           |
| `useReadonlyCommands`       | Boolean |             `false` | Use `EVALSHA_RO` or `EVAL_RO`                            |
| `validateClusterKeys`       | Boolean |              `true` | Require multi-key calls to use one Cluster slot          |
| `metrics`                   | Boolean |             `false` | Stored manager option                                    |

Readonly script commands are disabled by default because server support is version-dependent.

## **6.3 Public surface summary**

| Area                 | Members                                                    | Behavior                                         |
| -------------------- | ---------------------------------------------------------- | ------------------------------------------------ |
| Definition registry  | `define()`, `has()`, `get()`, `describe()`, `list()`       | Define and inspect named Lua scripts             |
| Local removal        | `delete()`, `clear()`                                      | Modify the local registry only                   |
| Loading              | `load()`, `reload()`, `exists()`, `loadAll()`, `preload()` | Load or verify script SHA state                  |
| Loaded-state control | `markUnloaded()`                                           | Clear local loaded-state assumptions             |
| Named execution      | `run()`, `call()`, `runReadonly()`                         | Execute a registered script                      |
| Direct execution     | `eval()`, `evalSha()`                                      | Execute caller-supplied source or SHA            |
| Command construction | `command()`, `evalCommand()`, `evalShaCommand()`           | Return command arrays without sending them       |
| Operations           | `metrics()`, `resetMetrics()`, `snapshot()`, `health()`    | Inspect manager state                            |
| Manager lifecycle    | `close()`, `destroy()`                                     | Mark closed; `destroy()` also clears definitions |

The public `scripts` Map is retained as a backward-compatible registry, but direct mutation bypasses normal definition validation.

## **6.4 Definition contract**

```js
client.scripts.define(name, lua, metadata = {})
```

`define()`:

* Validates the script name.
* Accepts a string or Buffer source.
* Rejects empty or oversized source.
* Calculates a SHA-1 digest locally.
* Stores optional metadata.
* Returns the same `ScriptManager` instance.

Supported metadata includes:

```txt
keys
readonly
description
tags
namespace
version
validate
```

`metadata.keys` declares an exact expected key count.

`metadata.validate`, when supplied, runs locally before execution. Returning `false` rejects the call.

## **6.5 Named execution signatures**

```js
scripts.run(name, {
  keys,
  args,
  readonly,
  timeoutMs,
  validateClusterKeys,
})
```

Compatibility form:

```js
scripts.run(
  name,
  numKeys,
  [...keys, ...arguments],
)
```

Convenience form:

```js
scripts.call(
  name,
  keys,
  args,
  options,
)
```

Readonly form:

```js
scripts.runReadonly(
  name,
  keys,
  args,
  options,
)
```

## **6.6 Default execution and `NOSCRIPT` recovery**

With default settings:

```txt
EVALSHA <sha> <numkeys> ...
        │
        ├─ success ─► return Redis reply
        │
        └─ NOSCRIPT
             │
             ▼
      SCRIPT LOAD <source>
             │
             ▼
      EVALSHA <sha> <numkeys> ...
             │
             ├─ success ─► return Redis reply
             │
             └─ load/retry failure
                    │
                    ├─ fallbackEvalOnLoadFailure=true
                    │      └─► EVAL <source> ...
                    │
                    └─ false ─► reject
```

With:

```js
noscriptStrategy: 'eval-fallback'
```

the manager skips `SCRIPT LOAD` after `NOSCRIPT` and sends `EVAL`.

## **6.7 Load deduplication**

Loads are deduplicated by:

```txt
script definition
+
loaded-state scope
```

Concurrent callers loading the same script in the same scope share one in-flight Promise.

The manager enforces `maxInFlightLoads` across active load operations.

## **6.8 Script timeout scope**

A script execution option:

```js
{
  timeoutMs: 2_000,
}
```

creates a `ScriptManager`-level `Promise.race()` around the underlying command Promise.

It does not pass that timeout to `sendCommand()`.

Therefore:

* The client’s normal default command timeout still applies independently.
* A `SCRIPT_TIMEOUT` does not cancel the underlying Redis command.
* The Redis command can still execute and settle internally after the manager Promise rejects.
* `SCRIPT_TIMEOUT` does not carry the client ticket’s delivery or ambiguity fields.

The script-manager timeout timer is not unreferenced by the current implementation.

## **6.9 Disconnect behavior**

On main-connection loss:

```js
client.scripts.markUnloaded();
```

clears local loaded-state markers for every definition.

It does not remove definitions or source text. A later call can use the normal `NOSCRIPT` recovery path.

## **6.10 Client-close behavior**

`RawNodeRedis.close()` and `disconnect()` do not call:

```js
client.scripts.close()
```

or:

```js
client.scripts.destroy()
```

The local script registry therefore remains present after client shutdown. Attempts that require Redis still fail through the closed client.

## **6.11 Request/reply separation**

| Layer                  | Behavior                                                                                                 |
| ---------------------- | -------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | Normally `EVALSHA`; on recovery, `SCRIPT LOAD`, another `EVALSHA`, or `EVAL`                             |
| Redis normally replies | ⚠️ **External Redis behavior:** script-specific result or an error such as `NOSCRIPT`                    |
| RawNode Redis exposes  | The parsed script result; `load()` returns the locally expected SHA string; `exists()` returns a Boolean |

## **6.12 Example — Define and run a script**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', {
    code: error.code,
    message: error.message,
  });
});

redis.scripts.define(
  'counter:increment',
  `
  return redis.call('INCRBY', KEYS[1], ARGV[1])
  `,
  {
    keys: 1,
    version: '1',
    description: 'Increment one counter by the supplied amount.',
  },
);

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const value = await redis.scripts.call(
    'counter:increment',
    ['counter:{account-42}'],
    [2],
    {
      timeoutMs: 2_000,
    },
  );

  console.log({ value });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* SHA-1 is calculated when `define()` runs.
* The first execution normally attempts `EVALSHA`.
* `NOSCRIPT` can trigger load and retry.
* The script result is passed through from the Redis parser.
* The manager-level timeout does not cancel the Redis operation.

---

# **7. `client.functions` — Redis Functions Integration**

## **7.1 Property contract**

```js
client.functions: FunctionManager
```

`FunctionManager` and the separately exported `RedisFunctionManager` subclass are package-public from the root and `rawnode-redis/functions`.

The client constructs the base `FunctionManager` under a local import alias.

## **7.2 Function-manager defaults**

| Option           | Type   |   Default | Meaning                        |
| ---------------- | ------ | --------: | ------------------------------ |
| `prefix`         | String | `rawnode` | Stored manager prefix          |
| `maxLibraries`   | Number |    `1000` | Maximum registered libraries   |
| `maxSourceBytes` | Number | `1048576` | Maximum UTF-8 bytes per source |
| `concurrency`    | Number |       `4` | Default preload concurrency    |

> **Option boundary**
>
> The current `FunctionManager` stores `prefix`, but its registration, load, and call methods do not apply it automatically to library or function names.

## **7.3 Public surface summary**

| Area                    | Members                                                | Behavior                                              |
| ----------------------- | ------------------------------------------------------ | ----------------------------------------------------- |
| Registry                | `register()`, `unregister()`, `has()`, `get()`         | Maintain local Function-library manifests             |
| Loading                 | `load()`, `loadAllNodes()`, `preload()`, `deploy()`    | Send `FUNCTION LOAD`                                  |
| Calls                   | `call()`, `callReadonly()`                             | Send `FCALL` or `FCALL_RO`                            |
| Administration          | `list()`, `delete()`, `flush()`, `dump()`, `restore()` | Send Redis Function administration commands           |
| Loaded-state management | `invalidate()`, `isLoaded()`                           | Maintain local deployment assumptions                 |
| Inspection              | `manifest()`, `snapshot()`                             | Return local registry and loaded-state data           |
| Lifecycle               | `close()`                                              | Mark closed and clear in-flight and loaded-state maps |

## **7.4 Registering a library**

```js
functions.register(name, source, options)
```

Registration:

* Validates the local library name.
* Accepts a string or Buffer source.
* Rejects empty or oversized source.
* Calculates a local SHA-256 checksum.
* Does not contact Redis.
* Invalidates previous local loaded state for that name.
* Returns the manager.

Registered metadata includes:

```txt
version
replace
minimumVersion
functions
metadata
```

`replace` defaults to true.

`minimumVersion` defaults to the string `7.0`, but it is stored as metadata only. The manager does not negotiate or enforce the connected server version.

## **7.5 Loading**

```js
await functions.load(name, options)
```

The manager sends:

```txt
FUNCTION LOAD [REPLACE] <source>
```

Options can include:

```txt
force
replace
routeBy
routeKey
scope
timeoutMs
signal
```

The command options are passed into the client command path.

When the current loaded-state checksum matches and `force` is not enabled, `load()` returns the previously stored load result without sending another command.

Concurrent loads for the same library and scope share one in-flight Promise.

## **7.6 Loading every known node**

```js
await functions.loadAllNodes(name, options)
```

uses the client’s `forEachNode()` hook.

On base standalone `RawNodeRedis`, that hook invokes the operation once on the current client.

```js
await functions.deploy(options)
```

delegates to preload with:

```txt
allNodes = true
```

unless explicitly disabled.

## **7.7 Calls do not load automatically**

```js
functions.call(functionName, keys, args, options)
```

sends:

```txt
FCALL <functionName> <numkeys> <keys...> <args...>
```

`callReadonly()` sends `FCALL_RO`.

The manager does not:

* Identify which registered library owns the function.
* Automatically call `load()` first.
* Recover an unknown function by loading a library.
* Enforce the registered `functions` metadata list.

Load or deploy the library before relying on `call()`.

## **7.8 Disconnect and shutdown**

On main disconnect:

```js
client.functions.invalidate();
```

clears local loaded-state records.

During graceful and hard client shutdown:

```js
client.functions.close();
```

is called synchronously.

`close()`:

* Marks the manager closed.
* Clears local in-flight tracking.
* Clears loaded-state tracking.
* Retains registered library records.

Clearing `inFlight` does not cancel Redis commands that were already submitted.

## **7.9 Command policy interaction**

Function operations pass through the client’s command policy.

Under the enterprise profile’s default strict policy, these subcommands are classified as dangerous:

```txt
FUNCTION DELETE
FUNCTION FLUSH
FUNCTION RESTORE
FUNCTION KILL
```

`FunctionManager` exposes `delete()`, `flush()`, and `restore()`. These can reject locally with:

```txt
REDIS_COMMAND_DENIED
```

unless the active command policy permits them.

`FUNCTION LOAD`, `FUNCTION LIST`, `FUNCTION DUMP`, `FCALL`, and `FCALL_RO` are not denied by that specific dangerous-subcommand list.

## **7.10 Request/reply separation**

| API              | RawNode Redis sends                   | Redis normally replies                 | RawNode Redis exposes                      |
| ---------------- | ------------------------------------- | -------------------------------------- | ------------------------------------------ |
| `load()`         | `FUNCTION LOAD [REPLACE] <source>`    | ⚠️ External Redis load result or error | Parsed load result                         |
| `call()`         | `FCALL <name> <numkeys> ...`          | ⚠️ Function-specific reply             | Parsed reply                               |
| `callReadonly()` | `FCALL_RO <name> <numkeys> ...`       | ⚠️ Function-specific reply             | Parsed reply                               |
| `list()`         | `FUNCTION LIST [WITHCODE]`            | ⚠️ Function-library data               | Parsed reply without manager normalization |
| `dump()`         | `FUNCTION DUMP`                       | ⚠️ Serialized function state           | Parser result, normally a Buffer           |
| `restore()`      | `FUNCTION RESTORE <payload> <policy>` | ⚠️ Restore acknowledgement or error    | Parsed reply                               |

## **7.11 Example — Register, load, and call a Redis Function**

> **Prerequisite**
>
> The Redis endpoint must support Redis Functions. Server version, Function syntax, and execution behavior are ⚠️ **external Redis behavior**.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

redis.functions.register(
  'rawnode_math',
  `#!lua name=rawnode_math
redis.register_function('increment', function(keys, args)
  return redis.call('INCRBY', keys[1], args[1])
end)`,
  {
    version: '1',
    functions: ['increment'],
    minimumVersion: '7.0',
  },
);

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await redis.functions.load('rawnode_math', {
    timeoutMs: 5_000,
  });

  const value = await redis.functions.call(
    'increment',
    ['counter:{account-42}'],
    [2],
    {
      timeoutMs: 2_000,
    },
  );

  console.log({ value });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* Registration is local.
* Loading and calling are separate operations.
* `minimumVersion` is not enforced by the manager.
* The final Function result is passed through from Redis.

---

# **8. `client.streams` — Redis Streams Integration**

## **8.1 Property contract**

```js
client.streams: StreamManager
```

`StreamManager` is package-public from:

```js
import { StreamManager } from 'rawnode-redis';
```

and:

```js
import StreamManager from 'rawnode-redis/streams';
```

It extends `EventEmitter`.

## **8.2 Manager defaults**

| Option                   | Type       |      Default | Meaning                                      |
| ------------------------ | ---------- | -----------: | -------------------------------------------- |
| `strict`                 | Boolean    |      `false` | Apply stricter field-value validation        |
| `includePayloadInEvents` | Boolean    |      `false` | Include message data in manager events       |
| `maxFieldCount`          | Number     |     `100000` | Maximum fields encoded into a message        |
| `maxConsumers`           | Number     |      `10000` | Maximum active consumer controllers          |
| `observability`          | Boolean    |       `true` | Enable StreamManager event emission          |
| `debug`                  | Boolean    |      `false` | Stored debug setting                         |
| `jsonFields`             | Boolean    |      `false` | JSON-stringify object field values           |
| `fieldPrefix`            | String     | Empty string | Prefix encoded field names                   |
| `events`                 | Dispatcher |  `undefined` | Optional stream-specific external dispatcher |
| `logger`                 | Object     |  `undefined` | Optional logging target                      |

The top-level client event dispatcher is not automatically passed into `options.streams.events`. Stream-specific dispatch must be configured under the `streams` options object.

## **8.3 Public method groups**

| Area                | Methods                                                                |
| ------------------- | ---------------------------------------------------------------------- |
| Message creation    | `add()`, `encodeFields()`, `decodeFields()`                            |
| Group management    | `createGroup()`, `ensureGroup()`, `destroyGroup()`, `deleteConsumer()` |
| Consumer processing | `process()`                                                            |
| Reading             | `read()`, `readGroup()`, `parseStreamReadResponse()`                   |
| Acknowledgement     | `ack()`, `nack()`                                                      |
| Entry management    | `del()`, `trim()`, `len()`, `range()`, `revRange()`                    |
| Pending work        | `pendingSummary()`, `pending()`, `claim()`, `autoClaim()`              |
| Information         | `infoStream()`, `infoGroups()`, `infoConsumers()`                      |
| Dead-letter writing | `deadletter()`                                                         |
| Operations          | `metrics()`, `resetMetrics()`, `snapshot()`, `health()`, `stopAll()`   |

## **8.4 `add()`**

```js
await streams.add(
  stream,
  id,
  data,
  options,
)
```

`data` can be:

* A plain object.
* A `Map`.
* An array of `[field, value]` pairs.
* A flat field/value array.

When the second argument is an object, it is treated as `data` and the ID defaults to `*`.

Options can add `XADD` trim arguments.

The returned stream ID is the parser result. With current parser defaults, it is normally a Buffer.

## **8.5 Field conversion**

`encodeFields()` applies these source-defined conversions:

| Input value                      | Encoded field value                        |
| -------------------------------- | ------------------------------------------ |
| `undefined`, non-strict          | Empty string                               |
| `undefined`, strict              | `STREAM_INVALID_DATA`                      |
| Boolean                          | `true` or `false` text                     |
| BigInt                           | Decimal text                               |
| Object with `jsonFields` enabled | `JSON.stringify(value)`                    |
| Buffer or typed array            | Passed to the client encoder               |
| Other value                      | Passed through for normal command encoding |

`decodeFields()` converts field names to strings.

Field values remain in their parser-provided form unless:

```js
{
  parseJson: true,
}
```

is supplied. JSON parsing is attempted only for values beginning with `{` or `[`. Parse failures are silently ignored and the original value is retained.

JSON field encoding and parsing occur on the main JavaScript thread.

---

# **9. Stream Consumer Processing**

## **9.1 `process()` signature**

```js
await streams.process(options, handler)
```

The method:

1. Validates stream, group, consumer, and handler.
2. Creates the consumer group by default.
3. Rejects duplicate active stream/group/consumer combinations by default.
4. Creates and starts a `StreamConsumerController`.
5. Returns a callable controller function.

Because `process()` is async, validation failures are Promise rejections.

## **9.2 Process defaults**

| Option              |                           Default | Meaning                                          |
| ------------------- | --------------------------------: | ------------------------------------------------ |
| `batchSize`         |                               `1` | `COUNT` used for reads                           |
| `blockMs`           |                            `2000` | `BLOCK` value used by `XREADGROUP`               |
| `readId`            |                               `>` | Consumer-group read ID                           |
| `startId`           |                               `$` | Group creation starting ID                       |
| `autoAck`           |                            `true` | Ack after successful handler completion          |
| `handlerMode`       |                            `auto` | Select message/context or legacy handler shape   |
| `concurrency`       |                               `1` | Lower bound used while normalizing `maxInFlight` |
| `maxInFlight`       | At least concurrency; default `1` | Maximum concurrent handler Promises              |
| `readDelayMs`       |                               `0` | Delay after processing a read batch              |
| `idleDelayMs`       |                               `0` | Delay after an empty read                        |
| `errorDelayMs`      |                            `1000` | Delay after loop errors                          |
| `maxLoopErrors`     |                        `Infinity` | Loop errors before stopping                      |
| `reclaimPending`    |                           `false` | Periodically use `XAUTOCLAIM`                    |
| `minIdleMs`         |                           `60000` | Minimum idle time for reclaim                    |
| `claimBatchSize`    |                             `100` | Maximum reclaimed entries per pass               |
| `reclaimIntervalMs` |                           `30000` | Interval between reclaim attempts                |
| `maxAttempts`       |                               `0` | Automatic dead-letter threshold; disabled        |
| `deadLetterStream`  |                       `undefined` | Target dead-letter stream                        |
| `retryBackoffMs`    |                               `0` | Local delay after handler failure                |
| `allowDuplicate`    |                           `false` | Permit duplicate local consumer controllers      |
| `ensureGroup`       |                            `true` | Create the consumer group before starting        |

## **9.3 Handler modes**

### **Message mode**

```js
{
  handlerMode: 'message',
}
```

Handler signature:

```js
async (message, context) => {}
```

Message shape:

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

Context shape includes:

```js
{
  client,
  streams,
  stream,
  group,
  consumer,
  signal,
  logger,
  acked,
  ack(),
  fail(error),
  retry(delayMs),
  deadletter(reason),
}
```

### **Legacy mode**

```js
{
  handlerMode: 'legacy',
}
```

Handler signature:

```js
async (id, data) => {}
```

### **Automatic mode**

In `auto` mode:

```txt
handler.length < 2  ─► message mode
handler.length >= 2 ─► legacy id/data mode
```

A conventional two-argument `(message, context)` function must explicitly request:

```js
handlerMode: 'message'
```

or it receives `(id, data)` instead.

## **9.4 Acknowledgement behavior**

With `autoAck: true`, the controller sends `XACK` after the handler resolves unless the handler already called `context.ack()`.

When the handler throws or rejects:

* No automatic acknowledgement occurs.
* The message remains pending unless the dead-letter path explicitly acknowledges it.
* The controller records a handler failure.
* Processing continues unless other stop conditions apply.

⚠️ **External Redis behavior:** Redis Streams consumer groups provide pending-entry and redelivery semantics. This integration does not establish exactly-once processing.

## **9.5 `nack()` behavior**

Redis Streams has no native `XNACK`.

Current `nack()`:

* Returns `0` without acknowledging by default.
* Can write one or more dead-letter records.
* Can then acknowledge the original IDs unless `options.ack === false`.

## **9.6 Blocking-role integration**

`readGroup()` sends an `XREADGROUP` command containing `BLOCK`.

The ordinary client command path classifies that command as blocking.

When role pools are enabled:

```txt
XREADGROUP ... BLOCK ...
        │
        ▼
automatic blocking-role acquisition
```

When role pools are disabled, the blocking read uses the main client connection.

The `StreamManager` itself does not hold a persistent dedicated Redis client. Blocking-role selection occurs through each `sendCommand()` call.

## **9.7 External `signal` option boundary**

`normalizeProcessOptions()` retains `options.signal`, but the current `StreamConsumerController` creates its own `AbortController` and does not subscribe to the supplied signal.

> **Code/Option Mismatch**
>
> Passing `signal` to `streams.process()` does not currently stop the consumer loop. Use the returned controller’s `stop()` or `destroy()` methods.

The `context.signal` supplied to message-mode handlers is the controller’s internal signal.

---

# **10. Stream Consumer Controller**

`streams.process()` resolves to a function with attached methods.

```js
const consumer = await streams.process(options, handler);
```

## **10.1 Callable shape**

| Surface                    | Return          | Behavior                                                  |
| -------------------------- | --------------- | --------------------------------------------------------- |
| `consumer(options?)`       | Promise         | Calls `stop(options)`                                     |
| `consumer.stop(options?)`  | Promise         | Stop, optionally draining in-flight handlers              |
| `consumer.close(options?)` | Promise         | Alias of `stop()`                                         |
| `consumer.pause()`         | Same controller | Pause new reads locally                                   |
| `consumer.resume()`        | Same controller | Resume reads                                              |
| `consumer.destroy()`       | `undefined`     | Abort and clear local in-flight tracking without awaiting |
| `consumer.metrics()`       | Object          | Consumer metrics                                          |
| `consumer.snapshot()`      | Object          | State and option snapshot                                 |
| `consumer.health()`        | Object          | Consumer health                                           |
| `consumer.isRunning()`     | Boolean         | Running state                                             |
| `consumer.isPaused()`      | Boolean         | Pause state                                               |
| `consumer.isStopped()`     | Boolean         | Stopped state                                             |

The non-enumerable `consumer.controller` property exposes the internal `StreamConsumerController`. Treat it as 🔒 **internal / unstable**.

## **10.2 Stop behavior**

```js
await consumer.stop({
  drain: true,
  timeoutMs: 5_000,
  reason: 'shutdown',
});
```

With drain enabled, the controller waits for current handler Promises before waiting for the read loop.

With drain disabled, it aborts the controller’s internal signal and clears local in-flight tracking.

Neither mode passes a cancellation signal to an already active `XREADGROUP` command.

A finite `blockMs` therefore improves stop responsiveness.

With `blockMs: 0`, Redis normally treats the blocking read as indefinite. The controller stop timeout can return before that underlying read loop has actually exited.

## **10.3 Example — Stream consumer with manual acknowledgement**

> **Prerequisite**
>
> The Redis endpoint must support the Streams and consumer-group commands used below.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

redis.streams.on('loop:error', ({ error }) => {
  console.error('Stream loop error:', error);
});

let consumer;
let resolveProcessed;

const processed = new Promise((resolve) => {
  resolveProcessed = resolve;
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  consumer = await redis.streams.process(
    {
      stream: 'events:{account-42}',
      group: 'account-workers',
      consumer: 'worker-1',
      handlerMode: 'message',
      blockMs: 1_000,
      autoAck: false,
      maxInFlight: 4,
    },
    async (message, context) => {
      const type = Buffer.isBuffer(message.data.type)
        ? message.data.type.toString('utf8')
        : String(message.data.type);

      console.log({
        id: message.id,
        type,
      });

      await context.ack();
      resolveProcessed();
    },
  );

  const id = await redis.streams.add(
    'events:{account-42}',
    '*',
    {
      type: 'account.updated',
      accountId: '42',
    },
  );

  console.log({
    id: Buffer.isBuffer(id) ? id.toString('utf8') : id,
  });

  await processed;
} finally {
  await consumer?.stop({
    drain: true,
    timeoutMs: 5_000,
  }).catch(() => {});

  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* `process()` ensures the consumer group exists.
* The repeated blocking read can use a blocking-role client under the enterprise profile.
* Stream field names become strings.
* Stream values remain Buffers by default.
* The handler explicitly acknowledges the message.
* The returned controller is stopped before client cleanup.

---

# **11. Stream Lifecycle and Client Shutdown**

## **11.1 Graceful client close**

Before setting the client’s own status to `closing`, `RawNodeRedis.close()` runs:

```js
await this.streams.stopAll({ timeoutMs });
```

Failures are caught and ignored by the client shutdown path.

This is the only client shutdown path that explicitly stops all active Stream consumers.

## **11.2 Main connection disconnect**

An ordinary connection-loss event does not call `streams.stopAll()`.

Consumer loops can:

* Receive a command rejection.
* Record `loop:error`.
* Sleep for `errorDelayMs`.
* Retry after the client reconnects.

There is no separate stream resubscription operation; the loop simply sends another Stream read command.

## **11.3 Hard client disconnect**

`RawNodeRedis.disconnect()` does not stop or destroy Stream consumer controllers.

With the default:

```txt
maxLoopErrors = Infinity
errorDelayMs = 1000
```

a consumer can continue attempting reads against the closed client indefinitely.

The StreamManager’s sleep timers are referenced timers. An active consumer loop can therefore keep the Node.js process alive after hard client disconnect.

> **Operational rule**
>
> Stop active consumer controllers or use awaited `client.close()` before hard disconnecting a client that owns Stream consumers.

## **11.4 Stream events**

`StreamManager` emits events on:

```js
client.streams
```

not directly on the parent client.

| Event                | Typical payload purpose            |
| -------------------- | ---------------------------------- |
| `stream:add`         | Added stream and resulting ID      |
| `group:created`      | Group creation                     |
| `group:exists`       | Existing group detected            |
| `consumer:start`     | Consumer loop started              |
| `consumer:stop`      | Consumer loop stopped              |
| `consumer:pause`     | Controller paused                  |
| `consumer:resume`    | Controller resumed                 |
| `message:received`   | Message entered handler processing |
| `message:processed`  | Handler completed                  |
| `message:ack`        | Message acknowledgement            |
| `message:failed`     | Handler failure                    |
| `message:retry`      | Local retry/backoff reporting      |
| `message:deadletter` | Dead-letter write                  |
| `pending:claimed`    | Pending message reclaimed          |
| `backpressure`       | In-flight handler limit reached    |
| `loop:error`         | Read or loop failure               |

Event emission is disabled when:

```js
streams: {
  observability: false,
}
```

Listener exceptions are caught inside `StreamManager` and optionally passed to its logger.

---

# **12. Stream Request/Reply Separation**

| API             | RawNode Redis sends                                                               | Redis normally replies                  | RawNode Redis exposes                                       |
| --------------- | --------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------- |
| `add()`         | `XADD`                                                                            | ⚠️ Stream entry ID                      | Parsed ID, normally Buffer                                  |
| `createGroup()` | `XGROUP CREATE ... [MKSTREAM]`                                                    | ⚠️ Group acknowledgement or `BUSYGROUP` | Parsed reply or `StreamManagerError` wrapper                |
| `ensureGroup()` | Same creation command                                                             | ⚠️ Success or existing-group error      | `true` when created; `false` when `BUSYGROUP` is recognized |
| `read()`        | `XREAD`                                                                           | ⚠️ Nested stream/message arrays or null | Raw parser result                                           |
| `readGroup()`   | `XREADGROUP GROUP ... BLOCK ... COUNT ...`                                        | ⚠️ Nested stream/message arrays or null | Raw parser result                                           |
| `process()`     | Group creation, repeated `XREADGROUP`, optional `XACK`, reclaim, and DLQ commands | ⚠️ Command-specific replies             | Callable consumer controller and handler callbacks          |
| `pending()`     | `XPENDING`                                                                        | ⚠️ Summary or entry arrays              | Summary pass-through or normalized entry objects            |
| `autoClaim()`   | `XAUTOCLAIM`                                                                      | ⚠️ Cursor, entries, and deleted IDs     | `{ nextId, messages, deleted }`                             |
| `nack()`        | No command by default; optional DLQ and `XACK`                                    | ⚠️ Command-specific replies             | `0`, acknowledgement count, or rejection                    |

---

# **13. `client.enterpriseStreams`**

## **13.1 Property contract**

```js
client.enterpriseStreams: EnterpriseStreams
```

`EnterpriseStreams`, `DeadLetterManager`, and `DelayedStreamQueue` are package-public from the root and `rawnode-redis/streams`.

The facade owns no independent queue, consumer registry, socket, timer, or metrics object.

## **13.2 Public surface**

| Member                         | Return                          | Purpose                                              |
| ------------------------------ | ------------------------------- | ---------------------------------------------------- |
| `deadLetters(stream, options)` | `DeadLetterManager`             | List and replay dead-letter entries                  |
| `delayedQueue(name, options)`  | `DelayedStreamQueue`            | Schedule, promote, and process delayed jobs          |
| `lag(stream, group)`           | Promise for an aggregate object | Combine stream length, group info, and pending state |

## **13.3 Dead-letter manager**

```js
const dlq = redis.enterpriseStreams.deadLetters(
  'events:dead',
  {
    sourceStream: 'events',
  },
);
```

The manager exposes:

```js
dlq.list(options)
dlq.replay(options)
```

`list()` delegates to `streams.range()` and therefore returns its raw `XRANGE` parser result.

`replay()`:

1. Lists entries.
2. Determines a target stream.
3. Attempts to identify and parse a `payload` field.
4. Adds the data to the target.
5. Deletes the dead-letter entry unless disabled.
6. Returns:

```js
{
  replayed,
  failed,
}
```

These add and delete operations are not wrapped in one Redis transaction.

## **13.4 Delayed queue**

A delayed queue derives three keys:

```txt
rawnode:queue:{<tag>}:<name>:scheduled
rawnode:queue:{<tag>}:<name>:payloads
rawnode:queue:{<tag>}:<name>:stream
```

The default tag is the queue name.

### **Dispatch**

```js
await queue.dispatch(payload, options)
```

uses one client pipeline:

```txt
HSET <payload-key> <id> <json-envelope>
ZADD <schedule-key> <available-at> <id>
```

It returns:

```js
{
  id,
  availableAt,
  result,
}
```

The pipeline is a grouped transport operation, not a Redis transaction. One command can succeed even when another command returns an error.

### **Promote**

```js
await queue.promote(options)
```

sends an inline `EVAL` script using the schedule, payload, and stream keys.

The script:

* Finds due IDs.
* Reads stored payloads.
* Appends Stream entries.
* Removes payload and schedule records.
* Returns generated Stream IDs.

Server-side Lua execution semantics are ⚠️ **external Redis behavior**.

## **13.5 Current delayed-queue processing mismatch**

`DelayedStreamQueue.process()` currently delegates to `StreamManager.process()` using a two-argument callback.

Two current-source incompatibilities apply:

1. Under StreamManager’s default `handlerMode: 'auto'`, a two-argument function is invoked as legacy `(id, data)`, not `(message, context)`.
2. The delayed-queue callback reads `message.fields`, while current StreamManager message objects expose `message.data` and `message.rawFields`.

> **Current Integration Mismatch**
>
> `DelayedStreamQueue.process()` cannot reliably extract its job envelope from current `StreamManager` message objects. Use `client.streams.process()` directly for consumer processing under this source baseline.

## **13.6 Lag reply-shape boundary**

`EnterpriseStreams.lag()` requests:

```txt
XLEN
XINFO GROUPS
XPENDING
```

and returns:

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

`StreamManager.infoGroups()` passes through its Redis reply without normalizing entries into named objects.

`EnterpriseStreams.lag()` expects object-like fields such as:

```txt
lag
last-delivered-id
```

Under raw array reply shaping, those fields can remain unavailable, causing:

```txt
lag = 0
lastDeliveredId = null
```

even when Redis returned more detailed group information.

## **13.7 Dead-letter replay reply-shape boundary**

`DeadLetterManager.replay()` looks for named fields such as:

```txt
sourceStream
payload
```

but `StreamManager.range()` returns raw `XRANGE` entries.

With the default reply shape:

* An explicit replay target may be required.
* Original payload extraction is not guaranteed.
* A raw alternating field array can be re-added rather than its nested original payload.

Verify entry shaping before using this helper for automated production replay.

---

# **14. `client.primitives` — Coordination Helpers**

## **14.1 Property contract**

```js
client.primitives: RedisPrimitives
```

`RedisPrimitives` and `FencedLockLease` are package-public from the package root.

`src/redis/client.js` constructs `RedisPrimitives`. It does not construct the separately exported `DistributedPrimitives` class.

## **14.2 Primitive options**

| Option   | Type                    |   Default | Meaning                         |
| -------- | ----------------------- | --------: | ------------------------------- |
| `prefix` | String-compatible value | `rawnode` | Prefix for generated Redis keys |

The generated key pattern is:

```txt
<prefix>:<kind>:{<name>}
```

The braces create a Redis hash tag around `name`.

## **14.3 Client convenience methods**

| Client method                      | Delegates to              | Return                              |
| ---------------------------------- | ------------------------- | ----------------------------------- |
| `lock(name)`                       | `primitives.lock(name)`   | Lock facade with `acquire()`        |
| `rateLimit(name, options)`         | `primitives.rateLimit()`  | Promise for normalized rate result  |
| `idempotent(name, ttlMs, handler)` | `primitives.idempotent()` | Promise for execution-result object |

---

# **15. Fenced Locks**

## **15.1 Lock facade**

```js
const lock = client.lock(name);
```

The returned object exposes:

```js
await lock.acquire(options)
```

## **15.2 Acquire options**

| Option         |                                       Default | Meaning                                           |
| -------------- | --------------------------------------------: | ------------------------------------------------- |
| `ttlMs`        |                                       `10000` | Lock expiration in milliseconds                   |
| `ttl`          |                                         `10s` | Duration-string alias used when `ttlMs` is absent |
| `waitMs`       |                                           `0` | Maximum local acquisition wait                    |
| `wait`         |                                           `0` | Duration-string alias                             |
| `retryMs`      |                             `50`, minimum `5` | Delay between failed attempts                     |
| `token`        |                                `randomUUID()` | Caller or generated lock owner token              |
| `signal`       |                                   `undefined` | Aborts local retry sleeps                         |
| `autoRenew`    |                                       `false` | Start a lease-renewal interval                    |
| `renewEveryMs` | Approximately one-third of TTL, minimum `100` | Renewal interval                                  |

Duration strings accept:

```txt
ms
s
m
h
d
```

## **15.3 Lock keys**

For:

```js
client.lock('billing-42')
```

the default keys are:

```txt
rawnode:lock:{billing-42}
rawnode:fence:{billing-42}
```

Both share the same Redis hash tag.

## **15.4 Acquisition script**

The registered script:

1. Reads the lock key.
2. Returns no lease when the key exists.
3. Increments the fence key.
4. Stores `<token>:<fence>` with `PSETEX`.
5. Returns the fence and stored value.

The resulting `FencedLockLease` contains:

| Property   | Meaning                                  |
| ---------- | ---------------------------------------- |
| `name`     | Lock name                                |
| `token`    | Acquisition token                        |
| `fence`    | Numeric fence counter                    |
| `value`    | Stored compare-and-release value         |
| `ttlMs`    | Current lease TTL                        |
| `released` | Whether local release has been initiated |
| `lost`     | Whether extension failed                 |

## **15.5 Lease methods**

| Method                    | Return             | Behavior                                 |
| ------------------------- | ------------------ | ---------------------------------------- |
| `extend(ttlMs?)`          | `Promise<boolean>` | Compare stored value and apply `PEXPIRE` |
| `release()`               | `Promise<boolean>` | Compare stored value and delete the lock |
| `dispose()`               | `Promise<boolean>` | Alias of `release()`                     |
| `[Symbol.asyncDispose]()` | `Promise<boolean>` | Alias of `release()`                     |

## **15.6 Auto-renewal**

When enabled, the lease starts an unreferenced interval.

If extension rejects:

* `lease.lost` becomes true.
* The interval is cleared.
* The parent client directly emits:

```js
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

This event uses ordinary `EventEmitter.emit()`, not the client’s defensive `_emitSafe()` path. Listener exceptions are not suppressed by `RawNodeRedis`.

## **15.7 Fencing responsibility**

The Redis script produces a monotonically incremented fence value from the fence key.

The library does not enforce that fence at the protected resource.

Applications must pass and validate the fence at the external mutation boundary for fencing to have practical effect.

## **15.8 Lock example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

redis.on('lock:lost', ({ name, fence, error }) => {
  console.error('Redis lock lost:', {
    name,
    fence,
    code: error?.code,
  });
});

let lease;

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  lease = await redis
    .lock('billing-account-42')
    .acquire({
      ttlMs: 10_000,
      waitMs: 2_000,
      retryMs: 50,
    });

  console.log({
    fence: lease.fence,
  });

  // Perform the protected operation and enforce `lease.fence`
  // at the resource boundary.
} finally {
  await lease?.release().catch(() => {});

  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

## **15.9 Lock limitations**

* This is one Redis-backed lock implementation, not a multi-node Redlock implementation.
* There is no acquisition fairness queue.
* `signal` is observed during local retry sleeps, not attached to the script command.
* The fence key receives no expiration in the current script and remains after lock release.
* `release()` sets `released = true` before awaiting Redis. If the release command rejects, the same lease returns `false` on another release attempt.
* Client shutdown does not automatically release active leases.
* Lock expiration and Lua-script atomicity remain ⚠️ **external Redis behavior**.

---

# **16. Sliding-Window Rate Limiting**

## **16.1 Signature**

```js
await client.rateLimit(name, options)
```

## **16.2 Options**

| Option     |      Default | Meaning                              |
| ---------- | -----------: | ------------------------------------ |
| `now`      | `Date.now()` | Timestamp used by the script         |
| `windowMs` |      `60000` | Sliding-window duration              |
| `window`   |         `1m` | Duration-string alias                |
| `limit`    |         `60` | Maximum entries in the active window |

The key pattern is:

```txt
rawnode:rate:{<name>}
```

## **16.3 Script behavior**

The script:

1. Removes sorted-set entries older than the window.
2. Counts remaining entries.
3. Rejects when count is already at the limit.
4. Otherwise inserts a unique timestamp/UUID member.
5. Applies a key TTL equal to the window.

## **16.4 Return shape**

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

### **Example**

```js
const rate = await redis.rateLimit(
  'api-account-42',
  {
    window: '1m',
    limit: 60,
  },
);

if (!rate.allowed) {
  console.error('Rate limit exceeded.');
}
```

## **16.5 Current reset-time mismatch**

On an allowed request, the script returns:

```txt
now + window
```

as its third value.

On a denied request, it returns the oldest active entry’s score without adding the window.

The JavaScript wrapper labels that value `resetAt` and computes:

```js
retryAfterMs = Math.max(0, resetAt - now);
```

> **Code/Result Mismatch**
>
> A denied request can report `retryAfterMs: 0` even though the sliding window has not expired. Do not rely on the current `resetAt` or `retryAfterMs` fields as an exact denied-request delay.

---

# **17. Idempotency Gate**

## **17.1 Signature**

```js
await client.idempotent(
  name,
  ttlMs,
  handler,
)
```

The helper creates:

```txt
rawnode:idempotency:{<name>}
```

and sends:

```txt
SET <key> <random-token> PX <ttl> NX
```

## **17.2 Return shapes**

When the SET condition fails:

```js
{
  executed: false,
  duplicate: true,
}
```

When the caller acquires the key and the handler resolves:

```js
{
  executed: true,
  duplicate: false,
  value: handlerResult,
}
```

When the handler rejects:

1. The helper sends `DEL <key>` and suppresses deletion failure.
2. The original handler error is rethrown.

## **17.3 Example**

```js
const outcome = await redis.idempotent(
  'job-account-42',
  60_000,
  async () => {
    return redis.sendCommand([
      'INCR',
      'job-runs:{account-42}',
    ]);
  },
);

console.log(outcome);
```

## **17.4 Idempotency boundaries**

This helper is an execution gate. It does not provide:

* Stored result replay.
* Waiting for the original caller.
* Exactly-once execution.
* Exactly-once external side effects.
* A lease renewal mechanism.
* Ownership verification before deleting the key after handler failure.

The error path performs an unconditional `DEL`.

If the original TTL expires, another caller acquires the key, and the first handler then fails, the first caller’s cleanup can delete the newer caller’s key.

Use application-level reconciliation for externally visible side effects.

---

# **18. Primitive Request/Reply Separation**

| API                         | RawNode Redis sends                                | Redis normally replies        | RawNode Redis exposes                                |
| --------------------------- | -------------------------------------------------- | ----------------------------- | ---------------------------------------------------- |
| Lock acquire                | Script-manager execution using lock and fence keys | ⚠️ Fence/value array or null  | `FencedLockLease` or `REDIS_LOCK_NOT_ACQUIRED`       |
| Lock extend                 | Compare-and-`PEXPIRE` script                       | ⚠️ Integer result             | Boolean                                              |
| Lock release                | Compare-and-`DEL` script                           | ⚠️ Deletion count             | Boolean                                              |
| Rate limit                  | Sliding-window Lua script                          | ⚠️ Three-element result array | Normalized rate-result object                        |
| Idempotency acquire         | `SET ... PX ... NX`                                | ⚠️ Success or null            | Execution-result object                              |
| Idempotency failure cleanup | `DEL <key>`                                        | ⚠️ Deletion count             | Reply is ignored; original handler error is rethrown |

---

# **19. Connection-Loss and Shutdown Matrix**

| Integration         | Main disconnect                                     | Graceful `close()`                                      | Hard `disconnect()`        |
| ------------------- | --------------------------------------------------- | ------------------------------------------------------- | -------------------------- |
| `scripts`           | `markUnloaded()` clears local loaded state          | No `scripts.close()` call                               | No `scripts.close()` call  |
| `functions`         | `invalidate()` clears loaded-state assumptions      | `functions.close()`                                     | `functions.close()`        |
| `streams`           | Active loops observe command failures and can retry | `streams.stopAll({ timeoutMs })` is awaited best-effort | No consumer stop call      |
| `primitives`        | No direct manager hook                              | No primitive cleanup hook                               | No primitive cleanup hook  |
| Lock leases         | Future extend can fail; auto-renew can mark lost    | Not released automatically                              | Not released automatically |
| `enterpriseStreams` | No direct hook                                      | Relies on underlying Stream controllers                 | No direct hook             |

## **19.1 Pending manager commands**

All manager-issued commands still use the normal command-ticket lifecycle.

On disconnect, committed commands are rejected as potentially written. Managers do not automatically replay those ambiguous command operations except where their own source explicitly implements recovery, such as ScriptManager’s future `NOSCRIPT` handling.

## **19.2 Stream cleanup is the significant long-lived resource**

Registered scripts and Function manifests are local data.

Active Stream consumer controllers own:

* A read loop.
* An internal `AbortController`.
* In-flight handler Promises.
* Sleep timers.
* Repeated blocking Redis reads.

They require explicit stop or awaited client close.

## **19.3 Primitive leases are caller-owned**

`FencedLockLease` is a public-by-return resource.

The caller owns:

* Release.
* Renewal policy.
* Fence enforcement.
* Handling `lost`.
* Cleanup before client shutdown.

---

# **20. Events and Observability**

## **20.1 Client-level event**

| Event       | Payload                  | Origin                           | Listener behavior                                      |
| ----------- | ------------------------ | -------------------------------- | ------------------------------------------------------ |
| `lock:lost` | `{ name, fence, error }` | Fenced lock auto-renewal failure | Standard `EventEmitter`; exceptions are not suppressed |

## **20.2 Stream-manager events**

Stream events belong to:

```js
client.streams
```

They use StreamManager’s defensive listener loop. Listener exceptions are caught and optionally logged.

They do not automatically pass through the parent client’s `_emitSafe()` dispatcher.

## **20.3 Script manager**

`ScriptManager` does not extend `EventEmitter`.

Use:

```js
client.scripts.metrics()
client.scripts.snapshot()
client.scripts.health()
```

for inspection.

## **20.4 Function manager**

`FunctionManager` does not extend `EventEmitter`.

Use:

```js
client.functions.manifest()
client.functions.snapshot()
```

Its metrics record is available as:

```js
client.functions.metrics
```

## **20.5 Primitive and enterprise facades**

`RedisPrimitives` and `EnterpriseStreams` expose no manager-level metrics or snapshot methods in the current source.

## **20.6 Parent-client snapshot integration**

`client.snapshot()` currently includes:

```txt
streams
functions
```

It does not add dedicated top-level snapshots for:

```txt
scripts
primitives
enterpriseStreams
```

Use those manager objects directly where they expose inspection methods.

---

# **21. Error Inventory**

## **21.1 Script errors**

| Error / Code                | Trigger                                                 | Delivery                                                   |
| --------------------------- | ------------------------------------------------------- | ---------------------------------------------------------- |
| `SCRIPT_INVALID_NAME`       | Invalid local script name                               | Synchronous throw or rejected async call, depending method |
| `SCRIPT_INVALID_SOURCE`     | Empty, invalid, oversized source, or registry limit     | Usually synchronous during `define()`                      |
| `SCRIPT_INVALID_KEYS`       | Invalid key count, undefined key, expected-key mismatch | Throw or rejected Promise                                  |
| `SCRIPT_INVALID_ARGS`       | Invalid arguments or custom validation failure          | Throw or rejected Promise                                  |
| `SCRIPT_NOT_DEFINED`        | Referenced local definition does not exist              | Throw or rejected Promise                                  |
| `SCRIPT_CLUSTER_CROSS_SLOT` | Multi-key script keys calculate to different slots      | Throw or rejected Promise                                  |
| `SCRIPT_LOAD_FAILED`        | Load failure or in-flight-load pressure                 | Rejected Promise                                           |
| `SCRIPT_SHA_MISMATCH`       | Redis load reply does not match local SHA               | Rejected Promise                                           |
| `SCRIPT_NOSCRIPT`           | Script remains unavailable after recovery               | Rejected Promise                                           |
| `SCRIPT_TIMEOUT`            | Manager-level timeout race expires                      | Rejected Promise; underlying command is not canceled       |
| `SCRIPT_MANAGER_CLOSED`     | A guarded operation runs after manager close            | Throw or rejected Promise                                  |

Redis/client command errors can also pass through directly.

## **21.2 Function errors**

| Error / Code                      | Trigger                                             | Delivery                                  |
| --------------------------------- | --------------------------------------------------- | ----------------------------------------- |
| `REDIS_FUNCTION_NAME_INVALID`     | Invalid library or function name                    | Synchronous throw or async rejection      |
| `REDIS_FUNCTION_SOURCE_INVALID`   | Empty source                                        | Synchronous `TypeError` from `register()` |
| `REDIS_FUNCTION_SOURCE_TOO_LARGE` | Source exceeds configured limit                     | Synchronous `RangeError`                  |
| `REDIS_FUNCTION_REGISTRY_FULL`    | Library count exceeds configured limit              | Synchronous `RangeError`                  |
| `REDIS_FUNCTION_NOT_REGISTERED`   | Load references an unknown library                  | Rejected Promise                          |
| `REDIS_FUNCTION_MANAGER_CLOSED`   | Guarded method runs after close                     | Throw or rejected Promise                 |
| `REDIS_COMMAND_DENIED`            | Dangerous Function administration blocked by policy | Rejected command Promise                  |

Server Function errors are passed through from Redis.

## **21.3 Stream errors**

| Error / Code                 | Trigger                                          |
| ---------------------------- | ------------------------------------------------ |
| `STREAM_INVALID_KEY`         | Missing or invalid stream                        |
| `STREAM_INVALID_GROUP`       | Missing or invalid group                         |
| `STREAM_INVALID_CONSUMER`    | Missing or invalid consumer                      |
| `STREAM_INVALID_ID`          | Invalid Stream ID                                |
| `STREAM_INVALID_DATA`        | Invalid field data, trim options, or field count |
| `STREAM_INVALID_HANDLER`     | `process()` handler is not a function            |
| `STREAM_CONSUMER_EXISTS`     | Duplicate active consumer controller             |
| `STREAM_BACKPRESSURE`        | Active consumer count reaches `maxConsumers`     |
| `STREAM_GROUP_CREATE_FAILED` | Wrapped group-creation failure                   |
| `STREAM_CLAIM_FAILED`        | Wrapped `XAUTOCLAIM` failure                     |
| `STREAM_DEADLETTER_FAILED`   | Wrapped dead-letter operation failure            |
| `STREAM_HANDLER_FAILED`      | Explicit `context.fail()` without another error  |

Many direct Stream methods pass Redis/client errors through without a StreamManager wrapper.

## **21.4 Primitive errors**

| Error / Code              | Trigger                                                  |
| ------------------------- | -------------------------------------------------------- |
| `REDIS_LOCK_NOT_ACQUIRED` | Lock remains unavailable through the local wait deadline |
| `REDIS_OPERATION_ABORTED` | Lock retry sleep observes an aborted signal              |
| Script/client error       | Lock or rate-limit script fails                          |
| Client command error      | Idempotency SET or handler cleanup command fails         |

---

# **22. Security and Operational Safety**

## **22.1 Lua and Function source can mutate Redis state**

RawNode Redis does not sandbox supplied Lua or Function source beyond Redis’s own execution environment.

Review source before registration and deployment.

## **22.2 Manager calls still use command policy**

Higher-level managers do not bypass the client’s command policy.

This is especially relevant to destructive Function administration.

## **22.3 Timeouts are not cancellation**

A ScriptManager timeout is an outer Promise race.

A client command timeout attached to Function or Stream commands can occur after wire commitment.

Neither proves that Redis skipped the command.

## **22.4 Stream payloads are untrusted input**

`decodeFields()` performs optional JSON parsing but no schema validation.

Validate message structure before using fields in:

* Commands.
* File paths.
* HTML.
* Authorization decisions.
* External requests.

## **22.5 Stream dead-letter JSON runs on the main thread**

`deadletter()` calls:

```js
JSON.stringify(message.data || {})
```

on the main JavaScript thread.

Circular structures or unsupported values can reject dead-letter handling.

## **22.6 Function version metadata is not compatibility enforcement**

`minimumVersion` is descriptive registry metadata. It does not verify Redis version support.

## **22.7 Client capability flags are surface declarations**

`client.capabilities()` reports:

```txt
scripting: true
functions: true
streams: true
```

These values confirm that the client exposes the integration surfaces. They do not prove that the connected Redis endpoint supports or permits every command.

## **22.8 Primitive correctness remains application-dependent**

* Lock fencing must be enforced externally.
* Rate-limit time fields have the current mismatch documented above.
* Idempotency does not store or replay results.
* Stream processing is not exactly once.
* Delayed queue dispatch is not transactional.
* Dead-letter replay is not an atomic move.

---

# **23. Performance and Resource Characteristics**

## **23.1 Script registration**

`ScriptManager.define()` calculates SHA-1 synchronously with `node:crypto`.

Large sources can consume event-loop time up to `maxScriptBytes`.

## **23.2 Function registration**

`FunctionManager.register()` calculates SHA-256 synchronously.

It stores the full source and manifest record in memory.

## **23.3 Load deduplication**

Both script and Function managers deduplicate relevant concurrent loads through Maps of in-flight Promises.

## **23.4 Stream consumers**

Each consumer can retain:

* A controller.
* A loop Promise.
* An internal abort controller.
* An in-flight Promise Set.
* Message objects.
* Backoff and polling timers.

`maxInFlight` bounds active handlers per consumer. `maxConsumers` bounds controllers per manager.

## **23.5 Blocking reads**

Stream consumer reads use `XREADGROUP ... BLOCK`.

With roles enabled, the command can use a blocking-role client. Role-pool use increases socket count.

## **23.6 Primitive lock retries**

Lock acquisition can issue repeated script calls until `waitMs` expires.

The retry sleep timer is unreferenced.

Auto-renew intervals are also unreferenced.

## **23.7 Persistent fence keys**

The current lock implementation does not expire or remove fence-counter keys. One fence key can remain for every distinct lock name used.

## **23.8 Enterprise delayed dispatch**

`DelayedStreamQueue.dispatch()` uses one pipeline containing `HSET` and `ZADD`.

Pipeline preparation, command tickets, and both encoded commands consume memory until replies settle.

## **23.9 No benchmark result**

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

---

# **24. Confirmed Limitations and Boundaries**

## **24.1 Managers do not verify server support before use**

Lua scripting, Redis Functions, Streams, sharded topology, and individual commands remain server-dependent.

## **24.2 Function calls do not auto-load registered libraries**

Call `load()`, `preload()`, or `deploy()` explicitly.

## **24.3 Function minimum-version metadata is not enforced**

The server controls command availability.

## **24.4 Script same-slot validation applies on standalone clients**

Disable it explicitly when appropriate or use matching hash tags.

## **24.5 Script timeout does not cancel its command**

The Redis operation can complete after `SCRIPT_TIMEOUT`.

## **24.6 Script manager is not closed by client shutdown**

Its local registry remains present.

## **24.7 Function close does not cancel in-flight Redis work**

It clears local tracking only.

## **24.8 External Stream process signals are not wired**

Use the returned controller to stop processing.

## **24.9 A Stream consumer stop timeout can return before an indefinite read exits**

Avoid `blockMs: 0` when predictable graceful stop time is required.

## **24.10 Hard client disconnect does not stop Stream consumers**

Active loops can continue retrying and keep the process active.

## **24.11 Stream handler auto mode depends on function arity**

Explicitly select `handlerMode: 'message'` when using `(message, context)`.

## **24.12 Stream processing is not exactly once**

Successful handler completion followed by acknowledgement failure can lead to redelivery.

## **24.13 `nack()` is not a Redis command**

Without dead-letter options, it returns `0` and leaves the entry pending.

## **24.14 Delayed queue dispatch is not a transaction**

Its `HSET` and `ZADD` results are independent Redis command results.

## **24.15 Delayed queue processing currently mismatches StreamManager messages**

The current wrapper should not be treated as reliable under this source baseline.

## **24.16 Enterprise lag fields depend on unnormalized reply shapes**

`lag` and `lastDeliveredId` can remain their fallback values.

## **24.17 Dead-letter replay does not atomically move an entry**

Add and delete are separate commands.

## **24.18 Client shutdown does not release lock leases**

Call `release()` explicitly.

## **24.19 Lock fence keys persist**

They have no TTL in the current script.

## **24.20 Rate-limit denied timing fields can be inaccurate**

The current denied result does not add the window to the oldest timestamp.

## **24.21 Idempotency is an execution gate, not result memoization**

Duplicate callers do not receive the original result.

## **24.22 Idempotency failure cleanup is unconditional**

It does not compare the stored ownership token before deleting the key.

## **24.23 `client.primitives` is not `DistributedPrimitives`**

The client constructs `RedisPrimitives`; the separately exported `DistributedPrimitives` class is not the implementation behind this property.

---

# **25. Chapter Summary**

`RawNodeRedis` constructs and exposes five higher-level Redis integration objects:

```txt
scripts
streams
functions
primitives
enterpriseStreams
```

Their common design is delegation:

```txt
local validation and orchestration
              │
              ▼
RawNodeRedis command path
              │
              ▼
RedisConnection and parser
```

The central integration rules are:

```txt
ScriptManager registers Lua source locally and performs EVALSHA/NOSCRIPT recovery.

FunctionManager registers libraries locally but does not auto-load before FCALL.

Main disconnect marks scripts unloaded and invalidates Function deployment state.

StreamManager owns consumer loops and callable stop controllers.

Graceful client close stops Stream consumers; hard disconnect does not.

RedisPrimitives defines four scripts during client construction.

Locks return caller-owned FencedLockLease objects.

Rate limiting returns a normalized object, but denied timing fields have a current mismatch.

Idempotency is a SET NX execution gate, not exactly-once execution or result caching.

EnterpriseStreams owns no independent connection, but several current reply-shape and processing mismatches limit its higher-level helpers.

Client capability flags report implemented surfaces, not verified Redis server support.
```

Reply: “Begin Chapter 12” to continue.
