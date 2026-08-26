# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 21 — Extensibility, Subclassing, Adapters, and Framework Integration**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/index.js`, `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/commands/methods.js`, `src/redis/commands/metadata.js`, `src/redis/skins/ioredis/adapter.js`, `src/redis/skins/cluster/index.js`, `src/redis/skins/sentinel/index.js`, `src/redis/features/codecs/index.js`, `src/redis/observability/index.js`, `src/redis/observability/RedisMetrics.js`, `src/redis/observability/FlightRecorder.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/public/errors.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Overview**

`RawNodeRedis` does not expose a formal plugin registry. Its extensibility model is instead built from ordinary JavaScript and several source-defined integration surfaces:

```txt
class inheritance
client-shape compatibility
public wrappers
custom codecs
named connection roles
event dispatchers
observability-object injection
custom bootstrap commands
composition around sendCommand()
```

The package itself uses more than one of these patterns:

* `IoRedisAdapter` is an empty subclass of `RawNodeRedis`.
* `RedisSentinel` subclasses `RawNodeRedis` and replaces topology-specific lifecycle behavior.
* `RedisCluster` does not subclass `RawNodeRedis`, but implements a compatible high-level client surface and installs the same generated command methods.
* `RedisNamespaceClient` and `RedisCodecClient` wrap an existing client instead of subclassing it.
* Script, Function, and transaction integrations use topology-neutral methods such as `sendCommandToKey()` and `forEachNode()`.

This chapter documents those extension boundaries and distinguishes supported public composition from unsafe access to command-dispatch internals.

---

# **2. What Problem Does Client Extensibility Solve?**

## **2.1 Challenge 1 — Applications need domain-specific APIs**

Raw Redis commands are intentionally generic:

```js
await redis.sendCommand([
  'GET',
  'account:42',
]);
```

An application may need higher-level operations such as:

```js
await accounts.getProfile('42');
```

A domain API should still preserve:

* Command policy enforcement.
* RESP encoding.
* Offline admission.
* Role routing.
* Command tickets.
* Timeouts and aborts.
* Reply ownership.
* Metrics and diagnostics.
* Graceful cleanup.

Building domain methods on top of `sendCommand()` preserves those client behaviors.

## **2.2 Challenge 2 — Different client skins should share one implementation**

The package’s ioredis-style adapter does not reimplement command dispatch:

```js
export class IoRedisAdapter extends RawNodeRedis {}
```

Generated command methods already live on `RawNodeRedis.prototype`, so the adapter inherits the complete standalone client behavior without maintaining duplicate command implementations.

## **2.3 Challenge 3 — Topology-aware clients need common manager integration**

A script manager can execute differently on:

* One standalone Redis endpoint.
* A Redis Cluster node selected by key.
* Every master in a topology.

The client-level hooks:

```js
sendCommandToKey()
forEachNode()
```

allow managers to express those requirements without embedding Cluster routing in the manager itself.

## **2.4 Challenge 4 — Different applications need different value formats**

Redis values are parser-shaped bytes or strings. Applications may require:

* Versioned JSON.
* Domain validation.
* Binary framing.
* String normalization.
* Custom type revival.

`RedisCodecClient` accepts any object with callable `encode()` and `decode()` methods.

## **2.5 Challenge 5 — Frameworks need operational event integration**

A framework may already have:

* An event bus.
* Request context storage.
* A metrics registry.
* A bounded diagnostic recorder.

`RawNodeRedis` can receive compatible dispatcher, `AsyncLocalStorage`, `RedisMetrics`, and `FlightRecorder` objects through its current observability options.

## **2.6 Challenge 6 — Specialized workloads need connection isolation**

Applications can create arbitrary named role pools through:

```js
acquireRole(role)
withRole(role, handler)
```

This supports connection isolation for application-defined roles without modifying the client’s command engine.

---

# **3. Extension Model at a Glance**

| Extension mechanism                   | Public entrypoint                                   | Resource ownership                              |              Preserves normal command lifecycle? | Stability                       |
| ------------------------------------- | --------------------------------------------------- | ----------------------------------------------- | -----------------------------------------------: | ------------------------------- |
| Subclass `RawNodeRedis`               | Package-root named export or `rawnode-redis/client` | Subclass and caller                             | Yes, when custom methods delegate to public APIs | Package-public class pattern    |
| Empty compatibility subclass          | Standard JavaScript inheritance                     | Subclass and caller                             |                                              Yes | Proven by `IoRedisAdapter`      |
| Topology-compatible client shape      | Implement compatible public methods                 | Custom topology                                 |                        Depends on implementation | Advanced integration contract   |
| Domain wrapper                        | Hold a client reference                             | Usually underlying client owner                 |           Yes, when delegating to public methods | Recommended composition pattern |
| Custom codec                          | `withCodec(codec)`                                  | No independent socket                           |                                              Yes | Public wrapper contract         |
| Namespace wrapper                     | `namespace(prefix, options)`                        | No independent socket                           |                                              Yes | Public wrapper contract         |
| Custom role name                      | `acquireRole()` / `withRole()`                      | Parent role pool                                |                                              Yes | Public instance API             |
| Event dispatcher                      | `observability.events` or `events`                  | Application                                     |                                   Not applicable | Public option behavior          |
| Custom metrics/context/flight objects | `observability` options                             | Application/client relationship                 |                                   Not applicable | Current observability contract  |
| Custom bootstrap commands             | `bootstrap.commands`                                | Every applicable connection using those options |             Bypasses high-level ticket lifecycle | Advanced configuration surface  |
| Direct low-level connection access    | `client.connection`                                 | Caller assumes unsafe responsibility            |                                           **No** | Visible but unstable            |
| `_`-prefixed methods or fields        | None                                                | Internal client                                 |                                           **No** | 🔒 Internal / unstable          |

---

# **4. This Is Not a Plugin System**

`RawNodeRedis` does not expose an API such as:

```txt
use(plugin)
registerPlugin()
registerDriver()
extendPrototype()
```

There is also no package-level registry through which applications can add a new `createClient()` driver.

The topology-neutral factory currently recognizes:

```txt
standalone
cluster
sentinel
```

and selected aliases normalized to those drivers.

An unsupported driver rejects with:

```txt
REDIS_DRIVER_UNSUPPORTED
```

Therefore:

* Use subclassing for a specialized standalone client.
* Use composition for domain APIs.
* Use the existing Cluster and Sentinel classes for those topologies.
* Instantiate a custom client implementation directly if building an entirely new topology owner.
* Do not expect `createClient({ driver: 'custom' })` to discover application code.

---

# **5. Subclassing `RawNodeRedis`**

## **5.1 Package-public class**

`RawNodeRedis` is available as a named package-root export:

```js
import {
  RawNodeRedis,
} from 'rawnode-redis';
```

It is also the default export of the client subpath:

```js
import RawNodeRedis from 'rawnode-redis/client';
```

The package itself proves that subclassing is an active integration pattern:

```js
export class IoRedisAdapter extends RawNodeRedis {}
```

`RedisSentinel` also extends `RawNodeRedis`, although it overrides topology-sensitive methods and owns an additional Sentinel topology lifecycle.

## **5.2 Basic subclass contract**

A conventional subclass should:

1. Accept one options object.
2. Pass that object to `super(options)`.
3. Add custom methods through its own prototype.
4. Delegate Redis commands through public client methods.
5. Preserve cleanup by calling the parent lifecycle methods.
6. Avoid mutating `pendingQueue`, `_demux`, or transport internals.

```js
import {
  Buffer,
} from 'node:buffer';

import {
  RawNodeRedis,
} from 'rawnode-redis';

export class ApplicationRedis extends RawNodeRedis {
  async getText(key, options = {}) {
    const value = await this.sendCommand(
      [
        'GET',
        key,
      ],
      options,
    );

    if (value == null) {
      return null;
    }

    return Buffer.isBuffer(value)
      ? value.toString('utf8')
      : String(value);
  }

  async getInteger(key, options = {}) {
    const text = await this.getText(
      key,
      options,
    );

    if (text == null) {
      return null;
    }

    const value = Number(text);

    if (!Number.isFinite(value)) {
      const error = new TypeError(
        `Redis value for ${String(key)} is not numeric.`,
      );

      error.code =
        'APPLICATION_REDIS_VALUE_INVALID';

      throw error;
    }

    return value;
  }
}
```

Usage:

```js
const redis = new ApplicationRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

try {
  await redis.connectAsync();

  await redis.set(
    'application:count',
    '42',
  );

  console.log(
    await redis.getInteger(
      'application:count',
    ),
  );
} finally {
  await redis.close({
    drain: true,
  });
}
```

## **5.3 Why custom methods should call `sendCommand()`**

Delegating to:

```js
this.sendCommand(args, options)
```

retains the base client’s source-defined path:

```txt
command validation
        │
        ▼
command policy
        │
        ▼
blocking-role detection
        │
        ▼
RESP encoding
        │
        ▼
CommandTicket
        │
        ▼
CommandEnvelope
        │
        ▼
RedisConnection admission
        │
        ▼
pending reply correlation
```

Calling lower-level methods such as:

```js
this.connection.write(...)
this.connection.submit(...)
this._sendEncoded(...)
```

does not provide the same public contract.

## **5.4 Request/reply separation for the subclass example**

| Layer                                   | Behavior                                                              |
| --------------------------------------- | --------------------------------------------------------------------- |
| RawNode Redis sends                     | `GET <key>` through the ordinary command path                         |
| Redis normally replies                  | ⚠️ **External Redis behavior:** a bulk value or null                  |
| `RawNodeRedis` exposes                  | Parser result, normally Buffer or `null`                              |
| `ApplicationRedis.getText()` exposes    | UTF-8 string or `null`                                                |
| `ApplicationRedis.getInteger()` exposes | Finite Number, `null`, or an application-defined validation rejection |

The subclass transformation is application behavior. It is not a change to the base client’s parser.

---

# **6. Generated Command Methods and Inheritance**

## **6.1 Installation point**

At module load, `client.js` executes:

```js
installCommandMethods(
  RawNodeRedis,
);
```

The installer defines convenience methods on:

```js
RawNodeRedis.prototype
```

It does so only when:

```js
name in Target.prototype
```

is false.

This prevents the installer from replacing an existing explicit method on the target prototype.

## **6.2 Subclasses inherit generated methods**

A normal subclass automatically inherits methods such as:

```txt
get
set
del
hset
scanIterator
```

without calling the installer again.

```js
const redis =
  new ApplicationRedis({
    autoConnect: false,
    lazyConnect: true,
  });

console.log(
  typeof redis.get,
  typeof redis.set,
  typeof redis.scanIterator,
);
```

Each generated command method ultimately delegates to:

```js
this.sendCommand(...)
```

A subclass that overrides `sendCommand()` changes the behavior of every inherited generated command method.

## **6.3 The installer is not a package-public extension API**

`installCommandMethods` is imported from an internal repository path:

```txt
src/redis/commands/methods.js
```

It is not re-exported by the package root and has no package export-map entry.

Application code should not import it through an unexported deep path.

The package’s Cluster implementation can use the internal installer because it is part of the same package source.

## **6.4 Compatibility-adapter pattern**

The current ioredis compatibility class contains no command duplication:

```js
export class IoRedisAdapter
  extends RawNodeRedis {}
```

This means:

* Command behavior remains centralized in `RawNodeRedis`.
* Generated methods remain inherited.
* Fixes to the base command path apply to the adapter.
* The adapter has no separate socket, queue, or cleanup implementation.

---

# **7. `duplicate()` and Subclass Preservation**

## **7.1 Dynamic constructor use**

The base method returns:

```js
new this.constructor(options)
```

For a subclass whose constructor accepts the same one-object signature, a duplicate preserves the subclass:

```js
const redis =
  new ApplicationRedis({
    autoConnect: false,
    lazyConnect: true,
  });

const duplicate =
  redis.duplicate({
    name:
      'application-maintenance',
  });

console.log(
  duplicate
    instanceof ApplicationRedis,
); // true
```

## **7.2 Duplicate defaults**

The base duplicate operation forces:

```txt
roles.enabled = false
publisher.enabled = false
```

and defaults to:

```txt
autoConnect = false
lazyConnect = true
```

unless the corresponding auto/lazy overrides are supplied.

The duplicate does not copy live runtime state such as:

* Event listeners.
* Pending tickets.
* Sockets.
* Role pools.
* Subscriptions.
* Tracking-cache entries.
* Custom ScriptManager registrations.
* Function-library registrations.
* Stream consumers.
* Metrics history.

## **7.3 Constructor-signature obligation**

Because the base implementation calls:

```js
new this.constructor(options)
```

a subclass constructor should normally retain:

```js
constructor(options = {})
```

An extension can place application-specific values inside that options object:

```js
export class TenantRedis
  extends RawNodeRedis {
  constructor(options = {}) {
    super(options);

    this.tenantId =
      String(
        options.tenantId || '',
      );
  }
}
```

This remains compatible with:

```js
tenantRedis.duplicate();
```

because the duplicate receives a single options object that still contains `tenantId`.

## **7.4 Different constructor signatures require a `duplicate()` override**

A subclass shaped as:

```js
constructor(
  firstArgument,
  secondArgument,
  options,
)
```

cannot rely on the base duplicate implementation.

The current Sentinel class demonstrates this requirement:

* Its constructor accepts Sentinel endpoints, a master name, and options.
* It overrides `duplicate()`.
* Its duplicate returns a standalone `RawNodeRedis` connected to the currently verified master endpoint.

> **Extension obligation**
>
> Any subclass whose constructor is incompatible with `new Subclass(options)` must override `duplicate()` or avoid exposing duplicate behavior.

## **7.5 Publisher override limitation**

The base `duplicate()` method constructs its own disabled publisher object after applying top-level overrides.

Consequently, this inherited method cannot be used to enable a publisher on the duplicate.

That also affects the current `publisherClient()` convenience method, whose requested publisher override is neutralized by `duplicate()`.

Use a separately constructed top-level client when an independently publisher-enabled client is required.

---

# **8. Public Command Extension Versus Internal Dispatch Extension**

## **8.1 Recommended application extension**

Wrap or subclass public methods:

```txt
sendCommand()
pipeline()
withTransaction()
withRole()
namespace()
withCodec()
trackingCache()
```

These surfaces preserve the base client’s ownership rules.

## **8.2 Unsafe internal extension**

Do not build application integrations around:

```txt
_sendEncoded()
_executePipeline()
_poolFor()
_init()
_rejectAllPending()
_scheduleTombstonePressureCheck()
_handleTombstonePressure()
_getJsonStringifyPool()
_closeJsonStringifyPool()
```

These methods are 🔒 **internal / unstable**.

Their signatures and ordering support the current implementation rather than a public extension contract.

## **8.3 Direct connection access bypasses client invariants**

The runtime-visible:

```js
client.connection
```

object can submit or write protocol data directly.

Doing so can bypass:

* Command policy.
* Command previews.
* `CommandTicket` creation.
* Timeout and AbortSignal behavior.
* Pending-reply ownership.
* High-level metrics.
* Command events.
* Role routing.
* Delivery metadata.

A reply-producing direct write on the main connection can cause:

```txt
REDIS_RESPONSE_WITHOUT_PENDING
```

because no corresponding ticket exists.

---

# **9. Application-Level Command Guards**

The built-in `commandPolicy` accepts data such as:

```txt
mode
dangerous
```

It does not accept an application callback for arbitrary command allowlisting.

A domain wrapper can impose additional application policy before delegating:

```js
export class RestrictedRedis {
  constructor(
    client,
    allowedCommands,
  ) {
    this.client = client;

    this.allowed =
      new Set(
        allowedCommands.map(
          (command) =>
            String(command)
              .toUpperCase(),
        ),
      );
  }

  sendCommand(
    args,
    options = {},
  ) {
    const command =
      String(args?.[0] || '')
        .toUpperCase();

    if (
      !this.allowed.has(command)
    ) {
      const error =
        new Error(
          `Application Redis command ${command} is not allowed.`,
        );

      error.code =
        'APPLICATION_REDIS_COMMAND_DENIED';

      return Promise.reject(error);
    }

    return this.client.sendCommand(
      args,
      options,
    );
  }
}
```

Usage:

```js
const restricted =
  new RestrictedRedis(
    redis,
    [
      'GET',
      'SET',
      'DEL',
    ],
  );

await restricted.sendCommand([
  'SET',
  'restricted:key',
  'value',
]);
```

The wrapper’s policy runs before the base client’s policy.

The underlying `RawNodeRedis` remains available to any code that holds its reference, so this wrapper is an application organization mechanism rather than a security sandbox.

---

# **10. Topology-Neutral Client Hooks**

## **10.1 Base standalone behavior**

`RawNodeRedis` exposes:

```js
sendCommandToKey(
  _key,
  args,
  options = {},
)

forEachNode(
  fn,
)
```

The standalone implementations are:

| Hook                                   | Base behavior                                                |
| -------------------------------------- | ------------------------------------------------------------ |
| `sendCommandToKey(key, args, options)` | Ignores `key` and delegates to `sendCommand(args, options)`  |
| `forEachNode(fn)`                      | Calls `fn(this)` once and returns a one-element result array |

The routing key does not change standalone connection selection.

## **10.2 Current manager integration**

Current adjacent modules consult these methods where topology-sensitive behavior is useful.

Examples include:

* `TransactionChain` routing an operation to a key.
* `ScriptManager` routing script operations or loading across nodes.
* `FunctionManager` routing calls or deploying libraries across nodes.

This allows one manager implementation to cooperate with both standalone and topology-owning clients.

## **10.3 Cluster implementation**

`RedisCluster` does not extend `RawNodeRedis`.

It implements compatible high-level methods, including:

```txt
sendCommand()
sendCommandToKey()
forEachNode()
pipeline()
multi()
acquireRole()
withRole()
```

Its `sendCommandToKey()` calculates a Redis Cluster slot and performs routed execution.

Its `forEachNode()` iterates selected topology nodes.

The Cluster class also installs the same generated command methods on its own prototype.

This is **interface-based composition**, not inheritance.

## **10.4 These two hooks are not a complete custom-topology interface**

Implementing only:

```txt
sendCommandToKey
forEachNode
```

does not create a complete RawNode Redis topology client.

Managers and application code can also depend on surfaces such as:

```txt
sendCommand
pipeline
multi
acquireRole
withRole
scripts
streams
functions
primitives
close
disconnect
isReady
```

A custom topology owner must define and test its complete intended client shape.

## **10.5 Factory boundary**

The package-level `createClient()` cannot register a new topology implementation dynamically.

A custom topology-compatible client must be instantiated directly unless the package source itself is extended.

---

# **11. Custom Value Codecs**

## **11.1 Codec contract**

`RedisCodecClient` requires an object with:

```js
{
  encode(value),
  decode(value),
}
```

The constructor rejects invalid codecs synchronously:

```txt
TypeError: Redis codec requires encode() and decode().
```

A `name` property is optional metadata used by convention; the wrapper does not require it.

## **11.2 Promise-compatible implementations**

Current codec wrapper methods invoke `encode()` and `decode()` from async methods.

For example:

```js
await this.codec.encode(value)
```

and async method return-value assimilation allow a codec implementation to return either:

* An immediate value.
* A Promise for a value.

## **11.3 Versioned JSON codec example**

```js
import {
  Buffer,
} from 'node:buffer';

import {
  RawNodeRedis,
} from 'rawnode-redis';

const versionedJsonCodec = {
  name:
    'application-json-v1',

  encode(value) {
    return JSON.stringify({
      version: 1,
      payload: value,
    });
  },

  decode(value) {
    if (value == null) {
      return value;
    }

    const text =
      Buffer.isBuffer(value)
        ? value.toString('utf8')
        : String(value);

    const decoded =
      JSON.parse(text);

    if (decoded?.version !== 1) {
      const error =
        new Error(
          'Unsupported Redis value version.',
        );

      error.code =
        'APPLICATION_CODEC_VERSION_UNSUPPORTED';

      throw error;
    }

    return decoded.payload;
  },
};

const redis =
  new RawNodeRedis({
    autoConnect: false,
    lazyConnect: true,
  });

redis.on('error', console.error);

const typed =
  redis.withCodec(
    versionedJsonCodec,
  );

try {
  await redis.connectAsync();

  await typed.set(
    'codec:profile',
    {
      name: 'Ada',
      active: true,
    },
  );

  console.log(
    await typed.get(
      'codec:profile',
    ),
  );
} finally {
  await redis.close({
    drain: true,
  });
}
```

## **11.4 Request/reply separation**

| Layer                            | Behavior                                                          |
| -------------------------------- | ----------------------------------------------------------------- |
| Codec sends to RawNode Redis     | Encoded versioned JSON string as the Redis value                  |
| RawNode Redis sends              | `SET codec:profile <encoded-value>` and later `GET codec:profile` |
| Redis normally replies           | ⚠️ Status reply for `SET`; bulk value or null for `GET`           |
| `RedisCodecClient.set()` exposes | Raw Redis status result                                           |
| `RedisCodecClient.get()` exposes | Decoded application payload or a decoding rejection               |

## **11.5 Command-aware limitation**

`RedisCodecClient.sendCommand()` decodes its result by default without checking the Redis command name.

A JSON codec can therefore reject while trying to decode a status reply such as:

```txt
OK
```

Use:

* Dedicated wrapper methods such as `set()` and `hset()`, which return raw write replies.
* `sendCommand(args, { decode: false })` for results that should remain raw.

## **11.6 Resource ownership**

A codec wrapper creates:

* No socket.
* No timer.
* No parser.
* No worker.
* No independent shutdown lifecycle.

Close the underlying client.

---

# **12. Namespaces and Domain-Oriented Wrappers**

## **12.1 Composable wrapper chain**

The client supports:

```js
redis
  .namespace(prefix, options)
  .withCodec(codec)
```

This creates:

```txt
RedisCodecClient
        │
        ▼
RedisNamespaceClient
        │
        ▼
RawNodeRedis
```

Value encoding occurs before the namespace wrapper sends the command. The namespace then prefixes identified key arguments.

## **12.2 Domain-store example**

```js
class ProfileStore {
  constructor(
    redis,
    tenantId,
  ) {
    this.client = redis
      .namespace(
        'profiles',
        {
          hashTag:
            String(tenantId),

          strict: true,

          tenant:
            String(tenantId),
        },
      )
      .withCodec(
        versionedJsonCodec,
      );
  }

  put(
    userId,
    profile,
  ) {
    return this.client.set(
      String(userId),
      profile,
    );
  }

  get(userId) {
    return this.client.get(
      String(userId),
    );
  }

  delete(userId) {
    return this.client
      .raw()
      .del(
        String(userId),
      );
  }
}
```

Usage:

```js
const profiles =
  new ProfileStore(
    redis,
    'tenant-42',
  );

await profiles.put(
  'user-7',
  {
    displayName:
      'Ada',
  },
);

console.log(
  await profiles.get(
    'user-7',
  ),
);
```

The generated key is shaped as:

```txt
{tenant-42}:profiles:user-7
```

## **12.3 Strict key-spec behavior**

With:

```js
{
  strict: true,
}
```

the namespace rejects commands whose key positions are unknown to the embedded key-spec implementation.

Without strict mode, unknown commands use the key-spec fallback behavior.

## **12.4 Wrapper ownership**

The domain wrapper and both Redis wrappers own no connection.

Only the underlying `RawNodeRedis` client should be closed.

## **12.5 Authorization boundary**

A namespace wrapper does not provide tenant authorization.

Code holding the underlying client can issue:

* Unprefixed commands.
* Commands for another namespace.
* Commands whose key grammar bypasses an unsuitable wrapper path.

Use application authorization and Redis ACL configuration separately.

---

# **13. Custom Named Connection Roles**

## **13.1 Arbitrary role names**

The base standalone client converts a role through:

```js
String(
  role || 'general',
)
```

It does not enforce a fixed allowlist for explicit role acquisition.

Source-defined convenience names include:

```txt
blocking
transaction
monitor
```

Applications can request another name:

```txt
maintenance
migration
reporting
```

For an unrecognized role, the base fallback maximum is:

```txt
2 role clients
```

unless role configuration overrides it.

## **13.2 Explicit role use is independent of automatic routing**

`roles.enabled` controls automatic blocking and transaction-role behavior.

It does not prevent:

```js
acquireRole('maintenance')
withRole('maintenance', handler)
```

## **13.3 Custom role example**

```js
const result =
  await redis.withRole(
    'maintenance',

    async (
      client,
      lease,
    ) => {
      try {
        return await client.sendCommand(
          [
            'PING',
          ],
          {
            dedicated: false,
            role:
              'maintenance',
            timeoutMs: 2_000,
          },
        );
      } catch (error) {
        lease.markDirty();
        throw error;
      }
    },

    {
      timeoutMs: 5_000,

      destroyOnError: true,

      pool: {
        min: 0,
        max: 1,
        acquireTimeoutMs:
          5_000,
        idleTimeoutMs:
          10_000,
        maxWaiters: 16,
      },
    },
  );

console.log(result);
```

## **13.4 Pool-option timing**

The first creation of a named role fixes that pool’s effective configuration.

Later calls with another:

```js
options.pool
```

object retrieve the existing pool and do not reconfigure it.

Define custom role settings before concurrent use begins.

## **13.5 Role clients are duplicates**

The role-pool factory creates a connected duplicate whose:

```txt
publisher is disabled
nested roles are disabled
autoConnect is false
lazyConnect is true
```

The factory then calls `connectAsync()` before lending the resource.

Each role resource is a complete client object with its own main Redis connection.

## **13.6 Dirty-resource handling**

Call:

```js
lease.markDirty()
```

or:

```js
lease.release({
  destroy: true,
})
```

when a connection must not return to the pool.

This is important after application use of connection-scoped state such as:

```txt
SELECT
MONITOR
WATCH
MULTI
CLIENT state changes
raw subscription mode
```

The default pool validator checks readiness, not every possible connection-local mutation.

---

# **14. Framework Event Dispatchers**

## **14.1 Dispatcher configuration**

The client selects an external dispatcher from:

```txt
observability.events
options.events
```

External forwarding is active when:

```txt
observability.enabled === true
or
observable === true
```

## **14.2 Supported dispatcher shapes**

The current client accepts an object with either:

```js
dispatch(
  eventName,
  payload,
)
```

or:

```js
emit(
  eventName,
  payload,
)
```

Forwarded event names use:

```txt
redis:<client-event>
```

Examples:

```txt
redis:ready
redis:command:start
redis:command:timeout
redis:disconnect
redis:close
```

## **14.3 Dispatcher example**

```js
import {
  RawNodeRedis,
} from 'rawnode-redis';

const applicationEvents = {
  dispatch(
    name,
    payload,
  ) {
    if (
      name ===
      'redis:command:start'
    ) {
      console.log({
        event: name,
        command:
          payload?.command,
        ticketId:
          payload?.ticketId,
      });
    }
  },
};

const redis =
  new RawNodeRedis({
    autoConnect: false,
    lazyConnect: true,

    observability: {
      enabled: true,
      events:
        applicationEvents,
    },
  });

redis.on('error', console.error);

try {
  await redis.connectAsync();

  await redis.sendCommand([
    'PING',
  ]);
} finally {
  await redis.close({
    drain: true,
  });
}
```

## **14.4 Error behavior**

Dispatcher invocation is best effort.

The client suppresses:

* Synchronous dispatcher throws.
* Rejected Promises returned by `dispatch()`.

The command or lifecycle operation does not reject because an external observability dispatcher failed.

## **14.5 Direct listener order**

For `_emitSafe()` events, the client:

1. Invokes direct client listeners defensively.
2. Checks whether external observability dispatching is enabled.
3. Invokes the configured dispatcher.

Direct listener exceptions are suppressed for these events.

## **14.6 Pub/Sub event boundary**

`PubSubManager` forwards most of its events through ordinary:

```js
client.emit(...)
```

rather than the client’s `_emitSafe()` path.

Consequently, events such as:

```txt
message
pmessage
smessage
pubsub:error
pubsub:handler_error
```

are not automatically forwarded as `redis:<event>` through the client dispatcher.

Integrate those events with direct client listeners or a separate Pub/Sub event bridge.

---

# **15. Custom Observability Objects**

## **15.1 Supported object injection**

`RedisObservability` accepts compatible instances for:

| Option                  | Required instance   |
| ----------------------- | ------------------- |
| `observability.context` | `AsyncLocalStorage` |
| `observability.metrics` | `RedisMetrics`      |
| `observability.flight`  | `FlightRecorder`    |

When the supplied value is not the expected instance type, `RedisObservability` creates its default object.

## **15.2 Shared context and bounded diagnostics example**

```js
import {
  AsyncLocalStorage,
} from 'node:async_hooks';

import {
  FlightRecorder,
  RawNodeRedis,
  RedisMetrics,
} from 'rawnode-redis';

const context =
  new AsyncLocalStorage();

const metrics =
  new RedisMetrics({
    prefix:
      'application_redis',

    maxSeries: 1_024,
  });

const flight =
  new FlightRecorder({
    limit: 256,
  });

const redis =
  new RawNodeRedis({
    autoConnect: false,
    lazyConnect: true,

    observability: {
      enabled: true,
      context,
      metrics,
      flight,
    },
  });

redis.on('error', console.error);

try {
  await redis.connectAsync();

  await redis.runWithContext(
    {
      requestId:
        'request-42',
    },

    () =>
      redis.sendCommand([
        'PING',
      ]),
  );

  console.log(
    redis
      .diagnostics()
      .snapshot(),
  );
} finally {
  await redis.close({
    drain: true,
  });
}
```

## **15.3 Ownership behavior**

The client stores and uses the supplied observability objects.

Client shutdown does not destroy an application-supplied `AsyncLocalStorage`, metrics registry, or flight recorder.

These objects do not own Redis sockets.

## **15.4 Context boundary**

Context is read when a flight record is created.

It is not stored permanently on every command ticket and is not automatically converted into metric labels or EventEmitter payload fields.

---

# **16. Custom Bootstrap Commands**

## **16.1 Configuration shapes**

A connection’s `bootstrap.commands` array accepts either:

### Command array

```js
[
  'PING',
]
```

### Descriptor object

```js
{
  name:
    'APPLICATION BOOTSTRAP CHECK',

  args: [
    'PING',
  ],

  optional: false,
}
```

The current connection code ignores entries whose `args` are not a non-empty array.

## **16.2 Execution point**

Custom bootstrap commands run after the built-in configured bootstrap stages, which can include:

```txt
HELLO or AUTH
CLIENT SETNAME
SELECT
CLIENT SETINFO
READONLY
CLIENT TRACKING
```

They complete before the connection emits `ready`.

## **16.3 Example**

```js
const redis =
  new RawNodeRedis({
    autoConnect: false,
    lazyConnect: true,

    bootstrap: {
      commands: [
        {
          name:
            'APPLICATION BOOTSTRAP PING',

          args: [
            'PING',
          ],

          optional: false,
        },
      ],
    },
  });
```

The `PING` reply is consumed as bootstrap state. It is not returned to application code as a command Promise result.

## **16.4 Bootstrap commands bypass high-level command orchestration**

Custom bootstrap commands are encoded and written by `RedisConnection`.

They do not pass through:

* `RawNodeRedis.sendCommand()`.
* `assertCommandAllowed()`.
* `CommandTicket`.
* `CommandEnvelope`.
* `pendingQueue`.
* `command:start`.
* Per-command timeout options.
* Application command metrics.

> **Security boundary**
>
> The strict command policy does not inspect custom bootstrap commands. Do not place destructive or untrusted command arrays in this option.

## **16.5 Failure behavior**

A required custom bootstrap failure prevents readiness and contributes to:

```txt
REDIS_BOOTSTRAP_FAILED
```

An optional command can be ignored when:

```txt
bootstrap.ignoreUnsupported !== false
```

and its Redis Error matches the current unsupported/permission compatibility conditions.

The exact Redis Error is ⚠️ **external Redis behavior**.

## **16.6 Multiplication across client-owned connections**

The base duplicate operation starts from:

```js
this.options
```

so custom bootstrap configuration is inherited unless overridden.

Role clients are created through `duplicate()`.

The dedicated publisher also begins from a spread of the normalized client options.

A custom bootstrap command can therefore execute on:

* The main connection.
* The dedicated publisher.
* Role-pool duplicates.
* Manually created duplicates.

Account for that multiplication before adding state-mutating bootstrap commands.

---

# **17. Adding Extension-Owned Resources**

A subclass that adds its own:

* Timer.
* Worker.
* Socket.
* Event listener.
* File handle.
* Queue.
* External client.

must clean that resource in both graceful and hard lifecycle paths.

## **17.1 Graceful and hard paths are separate**

The base client exposes:

```txt
close()       async staged cleanup
disconnect()  synchronous hard cleanup initiation
destroy()     marks destroyed and calls disconnect()
```

Overriding only `close()` is insufficient when application code can call `disconnect()` or `destroy()`.

## **17.2 Cleanup pattern**

```js
export class ExtendedRedis
  extends RawNodeRedis {
  #extensionTimer = null;

  startExtensionTimer() {
    if (this.#extensionTimer) {
      return this;
    }

    this.#extensionTimer =
      setInterval(
        () => {
          // Extension-owned local work.
        },
        30_000,
      );

    this.#extensionTimer
      .unref?.();

    return this;
  }

  #stopExtensionTimer() {
    if (
      this.#extensionTimer
    ) {
      clearInterval(
        this.#extensionTimer,
      );

      this.#extensionTimer =
        null;
    }
  }

  async close(options = {}) {
    this.#stopExtensionTimer();

    await super.close(
      options,
    );
  }

  disconnect() {
    this.#stopExtensionTimer();

    return super.disconnect();
  }
}
```

## **17.3 Parent cleanup must remain reachable**

A subclass should not replace the parent cleanup without invoking it.

Otherwise the following client-owned resources can remain active:

* Main connection.
* Publisher connection.
* Pub/Sub connections.
* Role pools.
* Stream consumers.
* JSON workers.
* Tracking listener and entries.
* Function-manager state.
* Pending command tickets.

---

# **18. Supported Extension Patterns**

## **18.1 Pattern A — Empty compatibility subclass**

```js
class CompatibilityClient
  extends RawNodeRedis {}
```

Use when behavior should remain identical while the exported class name or application type identity changes.

This is the pattern used by `IoRedisAdapter`.

## **18.2 Pattern B — Domain-method subclass**

```js
class ApplicationRedis
  extends RawNodeRedis {
  async getText(
    key,
    options,
  ) {
    // Delegate to public APIs.
  }
}
```

Use when application methods should remain available on duplicates and inheritance is desirable.

## **18.3 Pattern C — Domain wrapper**

```js
class ProfileStore {
  constructor(redis) {
    this.redis = redis;
  }
}
```

Use when domain behavior should not inherit the complete Redis client surface.

The wrapper normally does not own client shutdown unless explicitly designed as the client’s lifecycle owner.

## **18.4 Pattern D — Namespace and codec composition**

```js
redis
  .namespace(...)
  .withCodec(...)
```

Use for key scoping and application value transformation without subclassing.

## **18.5 Pattern E — Client-shape implementation**

A custom client or topology owner can implement the high-level methods required by managers and generated commands.

The current `RedisCluster` demonstrates this without extending `RawNodeRedis`.

This pattern requires the largest compatibility and lifecycle test surface.

## **18.6 Pattern F — Custom role isolation**

```js
redis.withRole(
  'maintenance',
  handler,
)
```

Use when an application workload requires a dedicated connection class without a new client subclass.

## **18.7 Pattern G — External observability adapter**

```js
{
  dispatch(
    `redis:${event}`,
    payload,
  )
}
```

Use to integrate safe-emitted lifecycle and command events into an existing event system.

---

# **19. Extension Errors and Failure Behavior**

| Error / condition                                        | Origin                 | Trigger                                                       | Delivery                                                 |
| -------------------------------------------------------- | ---------------------- | ------------------------------------------------------------- | -------------------------------------------------------- |
| `TypeError: Redis codec requires encode() and decode().` | `RedisCodecClient`     | Invalid custom codec                                          | Synchronous constructor throw                            |
| Custom codec Error                                       | Application codec      | Encoding or decoding rejects/throws                           | Rejected wrapper method Promise                          |
| `TypeError: withRole(role, handler) expects a function.` | `RawNodeRedis`         | Invalid role handler                                          | Synchronous throw                                        |
| `REDIS_POOL_CREATE_FAILED`                               | `ConnectionPool`       | Custom role duplicate cannot connect                          | Rejected acquisition Promise                             |
| `REDIS_POOL_ACQUIRE_TIMEOUT`                             | `ConnectionPool`       | Role pool is at capacity and waiter times out                 | Rejected acquisition Promise                             |
| `REDIS_BOOTSTRAP_FAILED`                                 | `RedisConnection`      | Required custom bootstrap command fails                       | Connection error and failed readiness                    |
| Subclass constructor Error during `duplicate()`          | Subclass               | Constructor incompatible with `new this.constructor(options)` | Synchronous throw from `duplicate()`                     |
| Dispatcher Error                                         | Application dispatcher | `dispatch()` or `emit()` fails                                | Suppressed by `_emitSafe()`                              |
| Domain wrapper Error                                     | Application wrapper    | Local validation fails                                        | Application-defined throw or rejection                   |
| Underflow after direct transport access                  | Client reply path      | Reply arrives without a ticket                                | `pending:underflow` and `REDIS_RESPONSE_WITHOUT_PENDING` |

---

# **20. Not Stable Extension Points**

| Surface                                      | Why it is not a stable application extension point                         |
| -------------------------------------------- | -------------------------------------------------------------------------- |
| `_sendEncoded()`                             | Internal ticket and envelope construction                                  |
| `_executePipeline()`                         | Internal pipeline lifecycle and accounting                                 |
| `_poolFor()`                                 | Internal pool memoization and factory behavior                             |
| `_init()`                                    | Internal event wiring                                                      |
| `_demux`                                     | Internal push/reply ownership                                              |
| `pendingQueue` mutation                      | Can corrupt Redis reply alignment                                          |
| `connection.submit()`                        | Bypasses high-level validation and observability assumptions               |
| `connection.write()`                         | Can create replies with no command tickets                                 |
| `publisher.write()`                          | Exposes lower-level ticketless transport without public publish validation |
| `pubsub._handlePushFrame()`                  | Internal Pub/Sub protocol integration                                      |
| `_observability`                             | Internal object layout; public methods expose diagnostics and metrics      |
| `_health`                                    | Internal probe coordinator                                                 |
| `_rolePools`                                 | Internal role registry and lifecycle owner                                 |
| `_jsonStringifyPool`                         | Internal lazy worker-pool reference                                        |
| Importing unexported repository paths        | Not guaranteed by the package export map                                   |
| Monkey-patching generated base methods       | Global process-wide prototype mutation with upgrade risk                   |
| Mutating `client.options` after construction | Already-created resources do not necessarily reconfigure                   |

---

# **21. Confirmed Extensibility Boundaries**

## **21.1 No custom driver registration**

`createClient()` recognizes only its current built-in driver set.

There is no public registration callback for additional driver names.

## **21.2 No application plugin registry**

The client has no plugin installation lifecycle or plugin cleanup contract.

## **21.3 Generated methods are inherited, not regenerated per subclass**

A normal subclass does not need to install them.

## **21.4 `duplicate()` assumes a one-object constructor**

Subclass constructors with another shape must override it.

## **21.5 A duplicate is not a live-state clone**

Registries, handlers, listeners, queues, metrics, and active resources are not copied.

## **21.6 Base topology hooks do not perform routing**

`sendCommandToKey()` ignores the key on standalone `RawNodeRedis`.

## **21.7 Wrappers own no Redis lifecycle**

Namespace and codec wrappers do not close the underlying client.

## **21.8 Custom role settings are fixed at first creation**

Later pool options for the same name are ignored.

## **21.9 Custom bootstrap bypasses policy and tickets**

It should accept trusted configuration only.

## **21.10 External dispatchers receive only safe-emitted client events**

Pub/Sub manager events require separate listener integration.

## **21.11 Low-level transport access can break reply ownership**

The visibility of `connection` does not make its write APIs safe high-level extension points.

## **21.12 A closed client is not fully reconstructed by reconnecting**

Extensions should treat completed client shutdown as terminal and construct a fresh instance for a complete new lifecycle.

---

# **22. Extension Verification Checklist**

Before publishing or deploying a client extension, verify:

| Contract                  | Verification                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| Constructor compatibility | `new Extension(options)` succeeds                                                          |
| Generated methods         | Inherited methods such as `get()` and `set()` remain callable                              |
| Command lifecycle         | Custom methods delegate through `sendCommand()` or another public API                      |
| Duplicate behavior        | `duplicate()` returns the intended class and preserves required extension options          |
| Role behavior             | Every acquired lease is released or destroyed                                              |
| Wrapper ownership         | Only the intended lifecycle owner closes the client                                        |
| Codec behavior            | Null, Buffer, invalid, and version-mismatch values are tested                              |
| Event integration         | Dispatcher names use `redis:<event>` and dispatcher failures do not affect commands        |
| Pub/Sub integration       | Pub/Sub events are bridged separately when required                                        |
| Bootstrap safety          | Custom bootstrap commands are trusted, bounded, and expected on every inherited connection |
| Cleanup                   | Both `close()` and `disconnect()` release extension-owned resources                        |
| Reply alignment           | No extension writes reply-producing data directly through the main connection              |
| Metrics                   | Custom `commandName` values remain stable and low-cardinality                              |
| Security                  | Domain wrappers are not treated as ACL or tenant-isolation boundaries                      |
| Shutdown                  | A fresh client is used after complete termination                                          |

A deterministic extension test should finish with:

```js
await redis.close({
  drain: true,
});

console.assert(
  redis.isClosed(),
);

console.assert(
  redis.snapshot().pending === 0,
);
```

---

# **23. Chapter Summary**

`RawNodeRedis` supports extensibility through ordinary JavaScript contracts rather than a dedicated plugin engine:

```txt
RawNodeRedis subclass
        │
        ├─► inherits generated command methods
        ├─► inherits EventEmitter behavior
        ├─► delegates through sendCommand()
        └─► can preserve its type through duplicate()

client-compatible implementation
        │
        ├─► sendCommand()
        ├─► sendCommandToKey()
        ├─► forEachNode()
        └─► required manager/lifecycle surfaces

composition
        │
        ├─► RedisNamespaceClient
        ├─► RedisCodecClient
        ├─► domain wrappers
        └─► custom named role pools

framework integration
        │
        ├─► redis:<event> dispatcher
        ├─► AsyncLocalStorage context
        ├─► RedisMetrics
        ├─► FlightRecorder
        └─► trusted bootstrap commands
```

The central extension rules are:

```txt
Use public client methods to preserve command tickets and reply ownership.

A normal subclass should retain the one-options-object constructor.

Generated command methods are inherited automatically.

duplicate() preserves compatible subclasses through this.constructor.

Subclass constructors with another signature must override duplicate().

The package itself proves both subclass-based and interface-based client patterns.

Custom codecs require encode() and decode().

Namespaces and codecs create wrappers, not new Redis connections.

Explicit role pools accept application-defined role names.

Observability dispatchers receive redis:<event> names on the safe event path.

Custom bootstrap commands execute before readiness but bypass command policy and tickets.

Do not extend _-prefixed internals, mutate pendingQueue, or write directly to the main connection.

A custom driver cannot be registered through createClient().

Extensions that add resources must clean them in both graceful and hard lifecycle paths.
```

Reply: “Begin Chapter 22” to continue.
