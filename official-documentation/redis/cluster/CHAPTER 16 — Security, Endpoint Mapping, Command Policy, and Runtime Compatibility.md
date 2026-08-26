# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 16 — Security, Endpoint Mapping, Command Policy, and Runtime Compatibility**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/topology/Endpoint.js`, `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/topology/ClusterTopology.js`, `src/redis/commands/metadata.js`, `src/redis/utils/keyspec.js`, `src/redis/utils/crc16.js`, `src/redis/client.js`, `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/security/redaction.js`, `src/redis/public/errors.js`, `src/redis/index.js`, `package.json`, `tsconfig.types.json`
> Source status: Current source verified for this chapter. 

# **1. Security Overview**

`RedisCluster` is a routing coordinator, not a security sandbox.

Its security model is layered:

1. The cluster coordinator validates command-array shape, determines routing keys, validates known multi-key commands, selects nodes, and coordinates redirects and retries.
2. `ClusterNodeRegistry` creates or reuses one standalone `RawNodeRedis` client per mapped endpoint.
3. The default standalone node client applies command-policy checks before encoding and admitting commands to its transport.
4. `RedisConnection` owns TLS, authentication bootstrap, socket creation, Redis protocol selection, and per-node connection state.
5. Redis remains the final authority for ACL permissions, command availability, cluster ownership, authentication, and command execution.

```txt
Application input
      │
      ├─ raw command arguments
      ├─ routeBy / routeKey
      ├─ startup endpoints
      ├─ credentials and TLS options
      └─ endpoint mapper
      │
      ▼
RedisCluster
      │
      ├─ command metadata
      ├─ key specification
      ├─ slot calculation
      ├─ topology selection
      ├─ redirect and retry policy
      └─ diagnostics
      │
      ▼
ClusterNodeRegistry
      │
      ├─ endpoint mapping
      ├─ endpoint identity
      └─ per-node client ownership
      │
      ▼
RawNodeRedis
      │
      ├─ dangerous-command policy
      ├─ command encoding
      ├─ timeout / delivery tracking
      └─ optional command-preview redaction
      │
      ▼
RedisConnection
      │
      ├─ node:net or node:tls
      ├─ HELLO / AUTH
      ├─ SELECT
      ├─ READONLY for replicas
      └─ RESP transport
      │
      ▼
Redis server
```

> **Security boundary**
>
> Code that can call `sendCommand()` has access to the complete raw Redis command surface permitted by the active client-side policy and Redis server ACLs. The coordinator does not create users, roles, tenants, or authorization domains of its own.

---

# **2. Trust Boundaries**

The cluster coordinator processes data from several independently trusted sources.

| Boundary                     | Input                                                   | Current protection                                                    | Remaining responsibility                                                                     |
| ---------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Application command boundary | Command arrays and arguments                            | Non-empty-array validation, keyspec routing, delegated command policy | Validate application intent and prevent untrusted users from constructing arbitrary commands |
| Explicit-route boundary      | `routeBy` / `routeKey`                                  | Slot calculation of supplied value                                    | Ensure the supplied routing key matches the actual command semantics                         |
| Topology boundary            | `CLUSTER SHARDS` / `CLUSTER SLOTS` replies              | Endpoint parsing, topology validation, optional endpoint mapping      | Restrict which announced addresses may be connected                                          |
| Redirect boundary            | `MOVED` / `ASK` error text                              | Structured redirection parser, endpoint validation, optional mapping  | Treat redirected endpoints as untrusted infrastructure input                                 |
| Transport boundary           | Host, port, TLS, credentials                            | Node-client option normalization and socket bootstrap                 | Configure certificates, Redis ACLs, network policy, and secret management                    |
| Retry boundary               | Redis and transport errors                              | Static command metadata and ambiguity-aware retry gate                | Design mutating operations for ambiguity and duplicate-risk handling                         |
| Observability boundary       | Errors, routes, topology, context                       | Partial command-preview redaction in default node clients             | Protect logs, metrics, diagnostics, and application context                                  |
| Extension boundary           | `clientFactory`, custom mapper, supplied refresh client | No sandbox around user extensions                                     | Treat extensions as privileged code                                                          |

---

# **3. Security Controls and Non-Controls**

## **3.1 Confirmed controls**

| Control                        | Confirmed behavior                                                                                          |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Command-array validation       | `sendCommand()` rejects a missing, empty, or non-array command                                              |
| Known command-key extraction   | `getCommandSlot()` uses the current embedded keyspec                                                        |
| Known multi-key validation     | Commands whose keys are identified are locally checked for one Redis Cluster slot                           |
| Unknown-command routing policy | Supports `fallback`, `none`, and `reject`                                                                   |
| Dangerous-command policy       | The default standalone node clients can deny current source-classified dangerous commands                   |
| Retry-safety gate              | Transient retries require current metadata to classify the command as safe for that error’s ambiguity state |
| Endpoint syntax validation     | Topology and redirection endpoints must normalize to a host and valid port                                  |
| Endpoint rewriting             | `mapEndpoint` can translate or reject topology endpoints                                                    |
| TLS transport                  | Per-node clients can use `node:tls` through `tls.connect()`                                                 |
| Authentication bootstrap       | Per-node clients can send `HELLO ... AUTH` or `AUTH`                                                        |
| Password-over-TLS policy       | `security.requireTlsForPassword` can reject non-TLS password configuration                                  |
| Command-preview redaction      | Default node clients redact selected command arguments in observability previews                            |
| Safe configuration projection  | `safeRedisOptions()` produces an explicitly redacted configuration view                                     |
| Cleanup                        | Awaited `close()` coordinates per-node client and subordinate-resource cleanup                              |

## **3.2 Not implemented as cluster-level security controls**

| Security capability                                            | Status                                         |
| -------------------------------------------------------------- | ---------------------------------------------- |
| Automatic endpoint allowlist                                   | ❌ Not implemented                              |
| CIDR or network-zone validation                                | ❌ Not implemented                              |
| DNS pinning or rebinding protection                            | ❌ Not implemented                              |
| Certificate pinning                                            | ❌ Not implemented by `RedisCluster`            |
| Per-command application authorization                          | ❌ Not implemented                              |
| Per-tenant Redis ACL selection                                 | ❌ Not implemented                              |
| Automatic credential rotation                                  | ❌ Not implemented                              |
| Per-node credential callback                                   | ❌ Not implemented by the default registry path |
| Full secret detection in arbitrary nested options              | ❌ Not implemented                              |
| Lua or Function sandboxing                                     | ❌ Not implemented                              |
| Exactly-once command execution                                 | ❌ Not implemented                              |
| Cross-node transaction rollback                                | ❌ Not implemented                              |
| Global Pub/Sub delivery guarantee                              | ❌ Not implemented                              |
| Strict replica freshness guarantee                             | ❌ Not implemented                              |
| Automatic validation that `routeBy` matches command keys       | ❌ Not implemented                              |
| Automatic security classification of arbitrary module commands | ❌ Not implemented                              |

---

# **4. Raw Command Execution Is a Privileged API**

## **4.1 `sendCommand()` accepts raw command arrays**

```js
sendCommand(args, options = {})
```

A valid call can represent any Redis command:

```js
await cluster.sendCommand([
  'SET',
  'account:{42}:status',
  'active',
]);
```

The cluster does not automatically:

* JSON-stringify object arguments.
* Encrypt payloads.
* Hash keys.
* Redact values before sending.
* Restrict commands to a high-level convenience API.
* Validate business authorization.
* Prevent a caller from supplying connection-scoped commands.
* Ensure that keys belong to an application namespace.

The arguments ultimately reach a standalone node client and the RESP encoder.

## **4.2 Argument conversion**

The current default node-client encoder applies these relevant rules:

| Argument                                | Encoding behavior                                              |
| --------------------------------------- | -------------------------------------------------------------- |
| `Buffer`                                | Used as binary argument bytes                                  |
| String                                  | UTF-8 encoded                                                  |
| Finite number                           | Converted to decimal text                                      |
| `bigint`                                | Converted to decimal text                                      |
| Boolean                                 | Encoded as `true` or `false`                                   |
| `null`                                  | Encoded as textual `null` under current default encoder policy |
| `undefined`                             | Rejected by the encoder                                        |
| Typed-array view                        | Used through a Buffer view                                     |
| Other object in non-strict encoder mode | Converted with `String(value)`                                 |

There is no automatic structured-object serialization for raw commands.

Use a codec wrapper when object serialization is intentional:

```js
const json = cluster.withCodec();

await json.set(
  'profile:{42}',
  {
    active: true,
  },
);
```

> **Serialization safety**
>
> Accidentally passing a plain object to a raw command can produce textual coercion such as `[object Object]`. It does not produce JSON unless a codec or explicit `JSON.stringify()` is used.

## **4.3 Raw commands can mutate server state**

The coordinator does not distinguish “administrative” from “application” access at the API boundary. The active command policy and Redis ACLs determine what is admitted.

A caller allowed to use `sendCommand()` should be treated as privileged Redis application code.

---

# **5. Command-Policy Enforcement Architecture**

The cluster coordinator itself calls:

```js
getCommandMetadata(args)
```

It does not call:

```js
assertCommandAllowed(args, policy)
```

The dangerous-command policy is enforced later by the default registry-created `RawNodeRedis` client.

```txt
cluster.sendCommand(args)
         │
         ├─ validate array
         ├─ classify metadata
         ├─ extract / override route
         ├─ select node
         └─ acquire node client
                    │
                    ▼
          RawNodeRedis.sendCommand(args)
                    │
                    ├─ assertCommandAllowed()
                    ├─ encode command
                    └─ submit to transport
```

With the default `ClusterNodeRegistry` factory, a denied command is rejected before it is encoded or admitted to the Redis socket. Node acquisition or initial connection can already have occurred before that rejection. 

## **5.1 Policy is delegated, not absolute**

The registry supports a custom:

```js
clientFactory
```

A custom client implementation can change or omit:

* Command-policy enforcement.
* TLS behavior.
* Authentication.
* Command redaction.
* Timeout semantics.
* Role-pool behavior.
* Pub/Sub behavior.

Similarly, `refreshTopology({ client })` can use a caller-supplied command client.

> **Privileged extension point**
>
> `clientFactory`, custom refresh clients, and direct registry access are infrastructure extension points. They should not be configurable by untrusted application input.

## **5.2 Client policy is not Redis ACL**

The client-side command policy:

* Runs in the application process.
* Recognizes a fixed current-source command set.
* Can prevent selected commands from being sent.
* Produces a local `REDIS_COMMAND_DENIED` error.

Redis ACLs:

* Run on the Redis server.
* Apply independently to every authenticated connection.
* Remain authoritative even when client policy allows a command.

Use both layers when command restriction is required. A client-side policy must not be treated as a replacement for server ACL configuration.

---

# **6. Dangerous Command Classification**

The current command metadata marks the following complete command names as dangerous:

```txt
FLUSHALL
FLUSHDB
SHUTDOWN
DEBUG
MODULE
MIGRATE
REPLICAOF
SLAVEOF
SWAPDB
ACL
```

It also classifies selected subcommands as dangerous.

| Command    | Dangerous subcommands                                         |
| ---------- | ------------------------------------------------------------- |
| `CONFIG`   | `SET`, `REWRITE`, `RESETSTAT`                                 |
| `SCRIPT`   | `FLUSH`, `KILL`                                               |
| `FUNCTION` | `FLUSH`, `DELETE`, `RESTORE`, `KILL`                          |
| `CLUSTER`  | `RESET`, `FAILOVER`, `FORGET`, `MEET`, `REPLICATE`, `SETSLOT` |

Policy resolution is:

```txt
commandPolicy.dangerous supplied
              │
              ▼
use that value
              │
              └─ otherwise:
                   mode === 'strict' ? 'deny' : 'allow'
```

A dangerous command is admitted only when the resulting value is exact string:

```txt
allow
```

The denial error is:

```txt
Redis command <COMMAND> is denied by the active command policy.
```

with code:

```txt
REDIS_COMMAND_DENIED
```

and delivery classification:

```txt
not_admitted
```

The command metadata and policy behavior are static and source-defined. 

## **6.1 Strict policy example**

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    {
      host: '127.0.0.1',
      port: 7000,
    },
  ],
  {
    autoConnect: false,
    lazyConnect: true,

    commandPolicy: {
      mode: 'strict',
      dangerous: 'deny',
      unknownClusterKeys: 'reject',
    },

    unknownClusterKeys: 'reject',
  },
);

cluster.on('error', console.error);

try {
  await cluster.connect();

  try {
    await cluster.sendCommand([
      'FLUSHALL',
    ]);
  } catch (error) {
    console.error({
      code: error.code,
      message: error.message,
      delivery: error.delivery,
      routeHistory: error.routeHistory,
    });
  }
} finally {
  await cluster.close({
    drain: true,
  });
}
```

With the default node-client implementation, the Redis command is denied before transport admission.

## **6.2 Administrative manager operations can also be denied**

Higher-level APIs still delegate commands to node clients.

For example, strict policy can deny operations that issue:

```txt
SCRIPT FLUSH
FUNCTION DELETE
FUNCTION FLUSH
FUNCTION RESTORE
CLUSTER FAILOVER
```

The fact that an operation is exposed through a manager does not bypass command policy.

## **6.3 Static classification limitations**

The policy does not infer danger from:

* Arbitrary module commands.
* Unknown custom commands.
* Lua source contents.
* Function library source.
* Command argument values.
* The identity of the current application user.
* The business purpose of the call.

A custom Redis module can expose a destructive command that is not present in the current dangerous-command set. Redis ACLs and application authorization remain necessary.

---

# **7. Connection-Scoped Commands**

The current metadata identifies these commands as connection-scoped:

```txt
AUTH
HELLO
SELECT
CLIENT
READONLY
READWRITE
ASKING
WATCH
UNWATCH
MULTI
EXEC
DISCARD
SUBSCRIBE
UNSUBSCRIBE
PSUBSCRIBE
PUNSUBSCRIBE
SSUBSCRIBE
SUNSUBSCRIBE
MONITOR
QUIT
```

This field is metadata. `RedisCluster` does not use `metadata.connectionScoped` to reject, isolate, or specially route those raw commands.

A raw connection-scoped command is sent to one selected node client.

## **7.1 Security and correctness implications**

| Raw command family                  | Risk when sent through ordinary cluster routing                           | Supported source-backed alternative                            |
| ----------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `AUTH`, `HELLO`                     | Changes or renegotiates one node connection                               | Configure `username`, `password`, and `protocol`               |
| `SELECT`                            | Changes one selected node connection; cluster server behavior is external | Configure database only when deployment behavior is verified   |
| `READONLY`, `READWRITE`             | Mutates one connection’s read-routing state                               | Replica clients are bootstrapped with `READONLY` automatically |
| `WATCH`, `MULTI`, `EXEC`, `DISCARD` | Requires one connection-affine sequence                                   | Use `multi()`, `transaction()`, or `tx()`                      |
| Subscribe commands                  | Places a connection into Pub/Sub behavior                                 | Use `subscribe()`, `psubscribe()`, or `ssubscribe()`           |
| `MONITOR`                           | Long-lived connection-scoped operation                                    | Use a dedicated `monitor` role                                 |
| `QUIT`                              | Affects one selected node client, not the whole cluster                   | Use awaited `cluster.close()` or `cluster.quit()`              |

> **Operational rule**
>
> Prefer the cluster’s dedicated high-level APIs for connection-affine behavior. Raw command routing does not automatically transform a connection-scoped command into a cluster-wide operation.

---

# **8. Unknown Command-Key Policy**

The cluster must identify the Redis key or keys before it can choose a slot.

For commands represented in the current keyspec, this is automatic. For unknown commands, the current keyspec supports three modes:

| Mode       | Behavior                                                  |
| ---------- | --------------------------------------------------------- |
| `fallback` | Uses argument index `1` as the routing key when it exists |
| `none`     | Treats the command as keyless                             |
| `reject`   | Rejects with `REDIS_KEYSPEC_UNKNOWN`                      |

The rejection message is:

```txt
No embedded Redis key specification is available for command <COMMAND>. Supply routeBy(key) or use compatibility fallback mode.
```

## **8.1 Why `reject` is safer**

Compatibility fallback assumes:

```txt
args[1] is the key
```

That assumption can be wrong for:

* Custom module commands.
* Administrative commands.
* Commands with a subcommand before the key.
* Commands whose destination and source keys have special positions.
* Commands with a dynamic key count.

Incorrect fallback can route a command to the wrong node.

Strict rejection forces the application to supply an explicit routing key.

## **8.2 Current precedence**

For one command, the cluster resolves the unknown-key policy as:

```js
options.unknownClusterKeys ||
this.options.unknownClusterKeys
```

A falsey per-command value does not override the cluster-level policy.

Use exact string values:

```txt
fallback
none
reject
```

## **8.3 Cluster default**

The target establishes:

```txt
unknownClusterKeys =
  options.commandPolicy?.unknownClusterKeys ||
  'fallback'
```

before applying the top-level options spread and allowed nested cluster overrides.

The effective field can therefore be set through:

```js
{
  unknownClusterKeys: 'reject',
}
```

or:

```js
{
  cluster: {
    unknownClusterKeys: 'reject',
  },
}
```

or initially through:

```js
{
  commandPolicy: {
    unknownClusterKeys: 'reject',
  },
}
```

## **8.4 Enterprise-profile integration mismatch**

The default standalone node-client configuration normalizer defines an enterprise command policy whose unknown-cluster-key setting is `reject`.

However, the `RedisCluster` constructor does not normalize its own coordinator options through `normalizeRedisOptions()`.

Consequently:

```js
{
  profile: 'enterprise',
}
```

can cause newly created standalone node clients to receive strict dangerous-command policy while the cluster coordinator’s own unknown-command routing remains at its source default:

```txt
fallback
```

unless `unknownClusterKeys` is explicitly configured.

> **Code/Integration Mismatch**
>
> Set `unknownClusterKeys: 'reject'` explicitly when strict cluster routing is required. Do not rely only on `profile: 'enterprise'` to change the coordinator’s key-spec policy.

## **8.5 Unknown-command example**

```js
try {
  await cluster.sendCommand([
    'CUSTOM.READ',
    'tenant:{42}',
  ]);
} catch (error) {
  console.error(error.code);
  // REDIS_KEYSPEC_UNKNOWN when configured with 'reject'
}

const result = await cluster.sendCommand(
  [
    'CUSTOM.READ',
    'tenant:{42}',
  ],
  {
    routeBy: 'tenant:{42}',
    readPolicy: 'master',
  },
);
```

Whether Redis supports `CUSTOM.READ` is ⚠️ **external Redis behavior**.

---

# **9. Known Multi-Key Validation**

For known commands, `getCommandSlot()` extracts all source-defined Redis keys.

When more than one key is found, it uses `assertSameSlot()`.

A conflict rejects with:

```txt
Redis Cluster keys do not hash to the same slot.
```

and code:

```txt
REDIS_SLOT_CROSS_SLOT
```

The error can contain:

```txt
expectedSlot
actualSlot
keyIndex
detail.firstKey
detail.conflictingKey
```

## **9.1 Hash tags**

Redis hash tags can place related keys into one slot:

```txt
account:{42}:profile
account:{42}:permissions
account:{42}:sessions
```

The slot calculator hashes the first valid non-empty value inside `{...}`.

⚠️ Redis Cluster’s hash-tag semantics are external protocol behavior; the current slot calculator implements those semantics locally for routing.

## **9.2 Validation applies before node selection**

For an automatically routed known multi-key command:

```js
await cluster.sendCommand([
  'MGET',
  'account:{42}:name',
  'account:{42}:status',
]);
```

same-slot validation occurs before a node is selected.

For a conflicting command, no Redis command is sent through the normal automatic-routing path.

---

# **10. Explicit Routing Overrides**

`sendCommand()` gives explicit routing this precedence:

```js
options.routeBy ?? options.routeKey
```

When either value is supplied:

1. The coordinator calculates its slot.
2. Automatic command key extraction is skipped.
3. Automatic multi-key same-slot validation is skipped.
4. The original command array is sent unchanged.

```txt
routeBy / routeKey
        │
        ▼
calculateSlot(explicit value)
        │
        ▼
choose node for that slot
        │
        ▼
send original command arguments
```

## **10.1 The routing key is not added to the command**

This:

```js
await cluster.sendCommand(
  [
    'CUSTOMCMD',
    'actual-key',
    'value',
  ],
  {
    routeBy: 'routing-key',
  },
);
```

sends:

```txt
CUSTOMCMD actual-key value
```

It does not send `routing-key`.

## **10.2 Security and correctness risks**

An inconsistent route override can:

* Send a custom command to a node unrelated to its actual key.
* Bypass local same-slot validation.
* Produce Redis `MOVED`, `ASK`, or cross-slot errors.
* Cause module-specific behavior that the coordinator cannot interpret.
* Route a keyless administrative command to a selected data node.
* Hide a defective or missing embedded key specification.

Redis may redirect a recognized keyed command, but that is external server behavior and must not be treated as validation of the application’s routing intent.

## **10.3 `sendCommandToKey()` has the same trust requirement**

```js
sendCommandToKey(key, args, options)
```

routes by the supplied `key`.

It does not compare that value with keys contained in `args`.

## **10.4 Safe rule**

Use an explicit route only when the application can state:

```txt
The supplied route key is one of the command’s actual Redis keys,
or it intentionally shares that key’s hash tag and slot.
```

---

# **11. Retry Safety and Delivery Ambiguity**

Transient retry eligibility is delegated to:

```js
canRetryAfter(error, metadata)
```

The current rule is:

```txt
error is ambiguous?
        │
        ├─ yes ─► retry only read-only commands
        │
        └─ no  ─► retry read-only or metadata-idempotent commands
```

| Error state   |       Read-only | Idempotent write | Other write / unknown command |
| ------------- | --------------: | ---------------: | ----------------------------: |
| Non-ambiguous | Retry permitted |  Retry permitted |                  Retry denied |
| Ambiguous     | Retry permitted |     Retry denied |                  Retry denied |

## **11.1 Why ambiguity matters**

A transport error can occur after command bytes may have been written but before a reply arrives.

For a mutating command, repeating that command can duplicate an effect.

The default node-client command lifecycle can mark such failures with:

```txt
delivery = possibly_written
ambiguous = true
```

The cluster checks those fields before transient replay.

## **11.2 Classification is command-name based**

The idempotent set includes current command names such as:

```txt
SET
MSET
DEL
UNLINK
EXPIRE
HSET
SADD
ZADD
RENAME
XACK
XDEL
XTRIM
SCRIPT
FUNCTION
```

The non-idempotent set includes:

```txt
INCR
DECR
APPEND
LPUSH
RPUSH
SPOP
ZINCRBY
XADD
PUBLISH
SPUBLISH
EVAL
EVALSHA
FCALL
```

This metadata is coarse.

For example:

* `SCRIPT` idempotence is classified by top-level command name, not every subcommand.
* `FUNCTION` idempotence is classified by top-level name, not every subcommand.
* Unknown commands receive no application-defined idempotency override.

## **11.3 Redirects are handled before the transient-safety gate**

`MOVED` and `ASK` are parsed before transient retry classification.

The coordinator can therefore reroute a command after a Redis redirection even when its metadata classifies it as non-idempotent.

That behavior relies on ⚠️ **external Redis redirection semantics**. The cluster does not independently prove whether a server executed a command before returning its redirect.

## **11.4 No custom retry-class API**

The public command options do not accept a field that overrides command metadata with:

```txt
this custom command is idempotent
```

An unknown command is not transient-retried merely because the application believes it is safe.

## **11.5 Retry budget remains finite only when configured finitely**

The outer route loop uses numeric `maxRedirects`, and transient retries use numeric `maxTransientRetries`.

These values are not strongly validated by the cluster constructor.

Use finite non-negative numbers.

---

# **12. Startup-Endpoint Normalization**

The direct target constructor and the `createCluster()` exported from `rawnode-redis/cluster` use the target’s local `normalizeNodes()` helper.

## **12.1 Accepted forms**

```js
createCluster(
  'redis-a.internal:6379',
);

createCluster([
  {
    host: 'redis-a.internal',
    port: 6379,
  },
  {
    hostname: 'redis-b.internal',
    port: 6379,
  },
]);
```

## **12.2 Direct normalization rules**

| Input                                 | Result                                            |   |           |
| ------------------------------------- | ------------------------------------------------- | - | --------- |
| Scalar                                | Wrapped into a one-element list                   |   |           |
| Array                                 | Used as the input list                            |   |           |
| Falsey list entry                     | Removed                                           |   |           |
| String with exactly one colon         | Split at the colon                                |   |           |
| String without exactly one colon      | Entire string becomes `host`; port becomes `6379` |   |           |
| Invalid, zero, or falsey numeric port | Falls back to `6379`                              |   |           |
| Object                                | Uses `host                                        |   | hostname` |
| Object without host                   | Removed                                           |   |           |

## **12.3 Security-relevant limitations**

The local constructor normalizer does not:

* Parse Redis URLs.
* Validate host syntax.
* Validate port range itself.
* Reject unexpected schemes.
* Parse bracketed IPv6 plus explicit port correctly.
* Accept a Unix-socket `path`.
* Decode credentials.
* Enable TLS from a `rediss://` scheme.

Endpoint validation occurs later when the registry maps or normalizes a node, but a malformed local string can already have been transformed into an unintended host.

## **12.4 Prefer object-form IPv6 with the cluster subpath**

For the direct cluster subpath, use:

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster([
  {
    host: '2001:db8::10',
    port: 7000,
  },
]);
```

Do not rely on:

```js
createCluster([
  '[2001:db8::10]:7000',
]);
```

with the target-local normalizer. The multiple colons prevent its simple string split.

---

# **13. Root Factory Versus Cluster-Subpath Factory**

There are two package-public `createCluster` functions:

| Import                  | Factory implementation       | Seed normalization                                                                |
| ----------------------- | ---------------------------- | --------------------------------------------------------------------------------- |
| `rawnode-redis/cluster` | Defined in the target module | Local `normalizeNodes()`                                                          |
| `rawnode-redis`         | Defined in the package root  | `parseRedisAddress()` / `parseRedisEndpoint()` before constructing `RedisCluster` |

The package root also provides:

```js
createClient({
  driver: 'cluster',
  nodes,
});
```

The root factory supports richer seed parsing, including:

* Bracketed IPv6.
* Redis URL syntax for seed addresses.
* Comma-separated seed strings.
* Validated endpoint ports.

It explicitly rejects Unix-domain socket URLs for Cluster and Sentinel topology. 

## **13.1 Factory comparison**

```js
// Target subpath factory:
import {
  createCluster as createClusterDirect,
} from 'rawnode-redis/cluster';

// Root factory:
import {
  createCluster as createClusterNormalized,
} from 'rawnode-redis';
```

These names are package-public, but they are not the same factory function.

## **13.2 Seed URLs are address inputs, not full node configuration**

The root seed normalizer converts a URL seed into:

```js
{
  host,
  port,
}
```

It does not retain URL credentials or carry a `rediss:` scheme into the returned seed object.

Therefore:

```txt
rediss://user:password@redis-a:7000
```

in a cluster seed list does not, by itself, establish TLS or authentication for registry node clients.

Supply transport security explicitly:

```js
{
  tls: true,
  username: 'application',
  password: process.env.REDIS_PASSWORD,
}
```

> **Security rule**
>
> Treat cluster seed values as discovery addresses. Configure credentials and TLS as top-level cluster options shared by the per-node clients.

---

# **14. Endpoint Parsing and Identity**

Topology and redirect endpoints are normalized by `src/redis/topology/Endpoint.js`.

## **14.1 Object endpoint**

The parser accepts host aliases:

```txt
host
hostname
ip
address
```

The port must become an integer from `1` through `65,535`.

## **14.2 String endpoint**

Supported forms include:

```txt
redis.internal
redis.internal:6379
[2001:db8::10]
[2001:db8::10]:7000
redis.internal:6379@16379
```

The `@...` suffix used by Redis node announcements is removed before endpoint validation.

## **14.3 Canonical identity**

`endpointId()` produces:

```txt
redis.internal:6379
[2001:db8::10]:7000
```

IPv6 hosts are bracketed in the identity string.

The registry keys clients by this mapped endpoint identity.

## **14.4 Validation boundary**

Endpoint parsing validates:

* Non-empty host.
* Integer port.
* Port range.
* Bracket syntax for bracketed IPv6.

It does not validate:

* DNS ownership.
* Resolved IP address.
* Network zone.
* Whether the endpoint belongs to the intended Redis deployment.
* Whether the TLS certificate will match.
* Whether a host is public, private, loopback, or link-local.

The endpoint helper’s current parsing and mapping behavior is source-defined. 

---

# **15. Endpoint Mapping**

## **15.1 Configuration**

The registry receives its mapper from:

```js
options.mapEndpoint ||
options.cluster?.mapEndpoint
```

A truthy top-level mapper wins.

A falsey top-level value allows the nested cluster mapper to be used.

## **15.2 Callback model**

Conceptually:

```js
function mapEndpoint({
  host,
  port,
  ...context
}) {
  return {
    host,
    port,
  };
}
```

The callback is synchronous.

The implementation does not await a Promise returned by the mapper.

> **Async mapper status**
>
> ❌ Asynchronous endpoint mapping is not implemented. Return a host/port value synchronously or throw synchronously.

## **15.3 Return behavior**

| Mapper result         | Behavior                                                                              |
| --------------------- | ------------------------------------------------------------------------------------- |
| Truthy endpoint value | Parsed and validated                                                                  |
| Falsey value          | Original normalized endpoint is retained                                              |
| Throw                 | Current operation rejects or, for SHARDS discovery, can enter the SLOTS fallback path |

Returning:

```js
null
```

does not reject the endpoint.

To deny an endpoint, throw.

## **15.4 Where mapping is applied**

The mapper can be invoked for:

* Startup seeds when the registry first acquires them.
* Masters announced by `CLUSTER SLOTS`.
* Replicas announced by `CLUSTER SLOTS`.
* Masters and replicas announced by `CLUSTER SHARDS`.
* Nodes requested later from the registry.
* `MOVED` redirect endpoints.
* `ASK` redirect endpoints.

An endpoint already mapped by topology parsing can be mapped again when the registry acquires its client.

## **15.5 Mapper contexts**

| Origin                  | Additional context                                 |
| ----------------------- | -------------------------------------------------- |
| `CLUSTER SLOTS` master  | `rangeIndex`, `nodeId`, `role`, `announced`        |
| `CLUSTER SLOTS` replica | Above, plus `masterId`                             |
| `CLUSTER SHARDS` node   | `nodeId`, `role`, `announcedHostname`, `announced` |
| Registry normalization  | `nodeId`, `role`, `announced`                      |
| `MOVED` / `ASK`         | `slot`, `redirect`                                 |

## **15.6 Idempotence requirement**

Because mapping can occur more than once:

```txt
map(map(endpoint)) must equal map(endpoint)
```

A stateful or non-idempotent mapper can create:

* Different endpoint identities for the same node.
* Duplicate registry clients.
* Unexpected TLS hostnames.
* Redirect loops.
* Inconsistent topology snapshots.

## **15.7 Endpoint collisions**

If two announced nodes map to the same host and port, the registry uses the same endpoint identity and can reuse one standalone client.

The mapper is responsible for avoiding accidental collisions.

## **15.8 MOVED announcement representation**

A normal topology node can retain both:

```txt
announced endpoint
mapped endpoint
```

An immediate `MOVED` patch constructs its node using the mapped endpoint for both fields.

The original redirect text is not retained in that patched node’s `announced` field.

---

# **16. Endpoint Mapping as an Allowlist**

A mapper can implement both translation and rejection.

```js
import { createCluster } from 'rawnode-redis/cluster';

const endpointMap = new Map([
  // Startup and already-mapped identities:
  [
    'redis-a.internal:6379',
    {
      host: 'redis-a.internal',
      port: 6379,
    },
  ],
  [
    'redis-b.internal:6379',
    {
      host: 'redis-b.internal',
      port: 6379,
    },
  ],

  // Private addresses announced by Redis:
  [
    '10.0.0.11:6379',
    {
      host: 'redis-a.internal',
      port: 6379,
    },
  ],
  [
    '10.0.0.12:6379',
    {
      host: 'redis-b.internal',
      port: 6379,
    },
  ],
]);

function mapAllowedEndpoint({
  host,
  port,
}) {
  const key = `${host}:${port}`;
  const mapped = endpointMap.get(key);

  if (!mapped) {
    const error = new Error(
      `Redis endpoint is not allowed: ${key}`,
    );

    error.code =
      'REDIS_ENDPOINT_NOT_ALLOWED';

    throw error;
  }

  return mapped;
}

const cluster = createCluster(
  [
    {
      host: 'redis-a.internal',
      port: 6379,
    },
    {
      host: 'redis-b.internal',
      port: 6379,
    },
  ],
  {
    autoConnect: false,
    lazyConnect: true,

    mapEndpoint: mapAllowedEndpoint,

    tls: true,
    username: 'application',
    password: process.env.REDIS_PASSWORD,

    security: {
      requireTlsForPassword: true,
    },

    unknownClusterKeys: 'reject',

    commandPolicy: {
      mode: 'strict',
      dangerous: 'deny',
      unknownClusterKeys: 'reject',
    },

    observability: {
      redact: true,
    },
  },
);

cluster.on('error', (error) => {
  console.error(
    'Redis Cluster error:',
    error,
  );
});

cluster.on('node:error', ({ id, error }) => {
  console.error(
    `Redis node ${id} error:`,
    error,
  );
});

try {
  await cluster.connect();

  const result =
    await cluster.sendCommand([
      'PING',
    ]);

  console.log(result);
} finally {
  await cluster.close({
    drain: true,
  });
}
```

## **16.1 Behavior**

* Unknown announced endpoints cause setup or routing failure.
* Announced private addresses are translated to approved application-reachable names.
* Identity entries make repeated mapping idempotent.
* TLS and authentication are forwarded to every default registry node client.
* Unknown command keys are rejected unless explicitly routed.
* Current dangerous commands are denied before transport admission.

## **16.2 Limitations**

This allowlist compares textual host and port values.

It does not:

* Resolve DNS and verify the resulting address.
* Pin a hostname to a particular IP.
* Prevent DNS rebinding.
* Validate a certificate before connection.
* Prove that an allowed host belongs to the intended Redis deployment.

Use network policy and TLS verification in addition to endpoint mapping.

---

# **17. TLS Transport**

`RedisCluster` forwards top-level TLS options to each default registry-created node client.

The current node connection uses:

```txt
node:tls tls.connect()
```

when normalized TLS configuration is present, and:

```txt
node:net net.createConnection()
```

otherwise.

## **17.1 TLS normalization**

The current configuration normalizer behaves as follows:

| Input                   | Normalized behavior                                        |
| ----------------------- | ---------------------------------------------------------- |
| `tls: true`             | Enables TLS                                                |
| Non-IP endpoint host    | Sets `servername` to the host when not explicitly supplied |
| IP endpoint host        | Does not infer a `servername`                              |
| TLS object              | Preserves supplied Node TLS options                        |
| `tls.enabled === false` | Disables TLS                                               |

When an endpoint mapper translates an announced IP into a hostname, a per-node client configured with `tls: true` can infer that mapped hostname as its TLS server name.

When connecting to an IP while the certificate is issued for a DNS name, supply an appropriate TLS `servername`.

## **17.2 Node TLS options are security-sensitive**

The TLS option object is forwarded to `tls.connect()`.

Values such as certificate material, CA configuration, or certificate-verification settings therefore follow Node.js TLS behavior.

The cluster coordinator does not prevent an application from supplying options that weaken certificate validation.

## **17.3 One TLS policy is shared by default**

The default registry applies the cluster’s top-level connection configuration to every mapped node endpoint.

There is no standard callback that returns different TLS credentials for each node.

A custom `clientFactory` could implement per-node configuration, but that becomes privileged custom infrastructure.

## **17.4 TLS capability is declarative**

```js
cluster.capabilities().tls
```

is based on:

```js
!!cluster.options.tls
```

It does not prove that:

* A TLS socket connected.
* Certificate validation passed.
* Every node used TLS.
* A custom client used TLS.
* TLS was derived later from another normalized source.

---

# **18. Authentication and ACL Bootstrap**

Every default registry node is a standalone client receiving the cluster’s top-level credentials.

During connection bootstrap, the current transport can send:

## **18.1 RESP3 bootstrap**

```txt
HELLO 3
```

When a password exists, the command can include:

```txt
AUTH <username-or-default> <password>
```

A configured connection name can also be included through `SETNAME`.

## **18.2 RESP2 bootstrap**

With a username and password:

```txt
AUTH <username> <password>
```

With only a password:

```txt
AUTH <password>
```

A connection name is configured separately with:

```txt
CLIENT SETNAME <name>
```

## **18.3 Other bootstrap commands**

The current node connection can also send:

```txt
SELECT <database>
READONLY
```

`READONLY` is added for clients created for topology replicas.

`SELECT` is added when the normalized database number is greater than zero.

⚠️ Redis Cluster database-selection support and behavior are external Redis behavior and must be verified against the deployment.

## **18.4 Password-over-TLS policy**

When configured:

```js
{
  security: {
    requireTlsForPassword: true,
  },
}
```

a password without TLS or a Unix-domain socket is rejected by node-client option normalization with:

```txt
Redis password authentication requires TLS under the active security policy.
```

and code:

```txt
REDIS_TLS_REQUIRED
```

## **18.5 Validation can be deferred**

The cluster constructor does not normalize every standalone connection option itself.

A configuration error such as `REDIS_TLS_REQUIRED` can therefore surface when the first registry node client is constructed or connected, rather than when `new RedisCluster(...)` returns.

## **18.6 Redis remains authoritative**

Client bootstrap proves only what RawNode Redis attempts to send.

⚠️ External Redis behavior controls:

* Whether the user exists.
* Whether the password is valid.
* Which ACL categories are allowed.
* Whether `HELLO` is supported.
* Whether authentication is required.
* Whether the selected command is permitted.
* The exact Redis error message.

---

# **19. ACL Capability Caveats**

The cluster reports:

```js
acl:
  !!this.options.username ||
  !!this.options.password
```

This is a declaration that credential-related fields were supplied.

It is not proof of ACL authentication.

A username without a password can make:

```js
capabilities().acl === true
```

while the current bootstrap sends authentication only when a password exists.

Similarly:

```js
capabilities().resp3
```

is true only when the coordinator’s reported protocol is numeric `3`.

```js
{
  protocol: '3',
}
```

can report:

```js
{
  protocol: '3',
  resp3: false,
}
```

even though downstream node-client option normalization can convert the value.

> **Operational rule**
>
> Use `capabilities()` as a coordinator configuration summary, not as a negotiated transport or authorization report.

---

# **20. Credential Scope and Rotation**

The default registry copies one top-level credential and TLS configuration into every newly created node client.

This means:

* The same Redis username is used across mapped masters and replicas.
* The same password is used across mapped masters and replicas.
* The same base TLS configuration is used across mapped masters and replicas.
* A topology refresh can introduce a new endpoint that receives those credentials when its client is created.

## **20.1 No public credential-rotation API**

`RedisCluster` does not expose a method such as:

```txt
setCredentials()
rotatePassword()
reauthenticateAllNodes()
```

Mutating:

```js
cluster.options
```

is not a documented rotation mechanism and does not reliably reconfigure clients already created in the registry.

For deterministic credential rotation, create a new cluster coordinator with the new configuration and perform an application-controlled handover.

---

# **21. Secret Handling and Redaction**

## **21.1 The cluster options object is not redacted**

The visible:

```js
cluster.options
```

property contains the coordinator’s effective raw option object.

When credentials or TLS material were supplied, that object can contain them.

Do not log:

```js
cluster.options
```

directly.

## **21.2 Explicit safe configuration view**

The package config surface exports:

```js
safeRedisOptions()
```

```js
import {
  safeRedisOptions,
} from 'rawnode-redis/config';

const configuration = {
  nodes: [
    'redis-a.internal:6379',
  ],
  username: 'application',
  password: process.env.REDIS_PASSWORD,
  tls: {
    enabled: true,
    key: process.env.REDIS_TLS_KEY,
    pfx: process.env.REDIS_TLS_PFX,
  },
};

console.log(
  safeRedisOptions(configuration),
);
```

The current helper explicitly replaces:

```txt
password
url
tls.key
tls.pfx
sentinel.password
sentinel.tls.key
```

with redacted markers where present. 

## **21.3 Redaction is not universal secret discovery**

`safeRedisOptions()` does not claim to identify every secret in:

* Custom nested objects.
* Custom bootstrap commands.
* Arbitrary event context.
* Custom TLS fields.
* Application-specific option extensions.
* Mapper closures.
* Custom client-factory options.

Review the safe output before exposing it.

## **21.4 Default command-preview redaction**

The current default standalone node client redacts selected command previews, including:

* `AUTH`.
* Authentication fields inside `HELLO`.
* Values for common string write commands.
* Values for `MSET` and `HSET` families.
* `XADD` field values.
* Lua source for `EVAL`.
* Function source for `FUNCTION LOAD`.
* The value in `CONFIG SET`.

Keys, command names, and some non-value arguments can remain visible.

## **21.5 Code/Integration Mismatch — redaction option path**

The configuration profile defines:

```js
security: {
  redact: true,
}
```

The current default node client controls its command-preview redaction through:

```js
observability.redact !== false
```

not through `security.redact`.

> **Code/Integration Mismatch**
>
> Under the current source, configure:
>
> ```js
> {
>   observability: {
>     redact: true,
>   },
> }
> ```
>
> for node-client command-preview redaction. Do not assume that `security.redact` alone is the active switch for that path.

## **21.6 Cluster-level error recording**

The cluster coordinator’s terminal command flight record contains:

```txt
command name
slot
route history
error message
```

It does not store the complete command arguments in that record.

However, the target records the error message without applying `redactError()`, and events can expose original error objects.

Do not assume every Redis or application error message has been sanitized.

---

# **22. Observability Data Exposure**

Operational APIs can expose infrastructure information.

| Surface                       | Potentially exposed data                                                  |
| ----------------------------- | ------------------------------------------------------------------------- |
| `snapshot().topology`         | Node IDs, mapped endpoints, announced endpoints, roles, topology health   |
| `snapshot().registry`         | Instantiated endpoint IDs and metadata                                    |
| `health().nodes`              | Registry clients and delegated node-health data                           |
| Terminal error `routeHistory` | Slot numbers, endpoint IDs, attempt timestamps, redirect outcomes         |
| `diagnostics().recent()`      | Topology snapshots, command names, route history, error messages, context |
| `seed:error`                  | Startup endpoint object and original error                                |
| `node:error`                  | Endpoint identity and original node-client error                          |
| `topology:moved`              | Redirected slot and mapped endpoint                                       |
| `prometheus()`                | Command names, topology-refresh outcomes, aggregate counters              |

## **22.1 Application context**

When a custom `AsyncLocalStorage` context is supplied to observability, that context can be retained in flight records.

Do not place secrets, raw credentials, session tokens, or complete sensitive payloads in observability context unless retention is intentional.

## **22.2 Protect operational endpoints**

Health, snapshot, diagnostics, and metrics endpoints should be treated as operational interfaces.

At minimum, consider:

* Network restriction.
* Authentication.
* Output minimization.
* Retention controls.
* Log-access policy.
* Endpoint-name sensitivity.
* Error-message sensitivity.

The cluster module does not start or secure an HTTP endpoint itself.

---

# **23. Internal and Compatibility Surfaces Are Not Security Boundaries**

The cluster exposes runtime-visible infrastructure objects:

```txt
registry
topology
nodes
slots
```

`nodes` and `slots` are explicitly compatibility surfaces.

Directly obtaining a node client through those surfaces can bypass:

* Cluster slot calculation.
* Read-policy selection.
* Route-key validation.
* `MOVED` and `ASK` coordination.
* Cluster transient retry handling.
* Cluster route-history recording.

The default node client can still enforce its own command policy, but coordinator-level safeguards are skipped.

> **Security guidance**
>
> Do not expose `registry`, `nodes`, `slots`, topology-node objects, or role clients to untrusted application code.

---

# **24. Custom Client Factory Security**

`ClusterNodeRegistry` accepts:

```js
clientFactory
```

The current factory receives:

```txt
clientOptions
normalized topology node
```

This allows advanced control over per-node clients, but also permits replacing the default security behavior.

A custom factory can accidentally remove:

* TLS.
* AUTH.
* Command policy.
* Redaction.
* Timeouts.
* Pending-command delivery tracking.
* Replica `READONLY`.
* Graceful cleanup.
* Role pools.

## **24.1 Required properties are delegated contracts**

The cluster expects created clients to provide methods or behaviors such as:

```txt
connectAsync()
sendCommand()
pipeline()
isClosed()
isReady()
close()
disconnect()
acquireRole()
withRole()
subscription methods
health()
```

The coordinator does not certify a custom implementation’s security.

Treat a custom factory as trusted infrastructure code and test it against the complete cluster lifecycle.

---

# **25. Replica Reads and Data Consistency**

A replica-oriented read policy can route metadata-read-only commands to topology replicas.

The coordinator excludes only replicas whose topology health is exact string:

```txt
fail
```

It does not measure:

* Replication lag.
* Last-applied offset.
* Read freshness.
* Geographic locality.
* TLS strength.
* Redis ACL differences.
* Registry-client health before selection.
* Per-node latency.

⚠️ Replica consistency and lag are external Redis behavior.

## **25.1 Security implications**

A replica read can expose:

* Older authorization state.
* Older session state.
* Older revocation state.
* Data that has not yet reflected a recent write.

Use master routing when application correctness requires the cluster’s master-selection path:

```js
await cluster.sendCommand(
  [
    'GET',
    'session:{42}',
  ],
  {
    readPolicy: 'master',
  },
);
```

This is a routing choice. It does not establish transactional, linearizable, or cross-command consistency guarantees.

## **25.2 Policy names are not proximity controls**

`nearest-replica` and `latency-aware` currently use the same round-robin eligible-replica branch as the other replica policies.

They do not enforce network-local or low-latency data placement.

---

# **26. Pipeline and Cross-Slot Security Boundaries**

## **26.1 Cluster pipelines are not atomic**

A cluster pipeline can be divided into several endpoint groups.

```txt
group A succeeds
group B rejects
group C succeeds
```

The overall Promise rejects, but writes already accepted by A or C are not rolled back.

Do not use a cluster pipeline as a security-sensitive all-or-nothing authorization update.

## **26.2 Pipeline item policy**

With the default registry clients, each per-node pipeline validates its commands under that node client’s command policy.

A single denied item can reject its endpoint group and therefore reject the overall cluster pipeline.

Other groups may already have progressed.

## **26.3 No item-level redirect recovery**

Cluster pipeline items bypass the coordinator’s ordinary `_executeRouted()` loop.

A stale route can expose a Redis error without item-level `MOVED` or `ASK` replay.

## **26.4 Cross-slot helpers are not atomic**

`mgetAcrossSlots()`, `existsAcrossSlots()`, `delAcrossSlots()`, and `unlinkAcrossSlots()` issue independent commands to selected endpoint groups.

For deletion helpers, a rejection does not prove that no keys were removed.

## **26.5 Endpoint grouping is not slot grouping**

The current cross-slot helpers group by selected endpoint.

Different slots served by one endpoint can enter the same generated multi-key command.

Redis can reject that command under its cluster key rules.

---

# **27. Transaction Security Boundaries**

`TransactionChain` provides connection affinity and same-slot validation under its current defaults.

It does not provide:

* Cross-slot transactions.
* Distributed rollback.
* SQL-style rollback.
* Automatic retry after every ambiguous transport failure.
* Exactly-once external side effects.
* Automatic authorization isolation.

An `EXEC` result of `null` represents an optimistic conflict under ⚠️ external Redis transaction behavior.

Application code must decide whether and how to retry the complete transaction.

Commands inside a transaction still execute under the selected node client’s command policy.

---

# **28. Scripts and Redis Functions**

Lua scripts and Redis Function libraries are executable server-side code.

The cluster does not inspect or sandbox their source.

## **28.1 Security properties**

| Concern                    | Current behavior                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| Script source validation   | Size and manager metadata validation; no semantic sandbox                                |
| Function source validation | Name/source limits; no semantic sandbox                                                  |
| Key routing                | Script manager validates known script keys; Function calls route by first key            |
| Cross-slot Functions       | Not locally validated by current FunctionManager                                         |
| Dangerous admin commands   | Strict node-client policy can deny current dangerous `SCRIPT` and `FUNCTION` subcommands |
| Server permission          | Redis ACL and server behavior remain authoritative                                       |
| Source redaction           | Selected command-preview paths replace Lua or Function source                            |
| Server persistence         | Function libraries can remain loaded after client shutdown                               |

Treat script and Function definitions as privileged code.

Do not accept arbitrary Lua or Function source from untrusted users.

---

# **29. Streams and Handler Input**

Redis Streams handlers receive data originating from Redis.

That data should be treated as untrusted application input.

The stream manager does not automatically:

* Validate a business schema.
* Authorize a producer.
* Sanitize JSON fields.
* Guarantee exactly-once handler execution.
* Roll back external effects after handler failure.

⚠️ Redis Streams pending-entry and redelivery behavior is external Redis behavior.

Handlers should be idempotent when redelivery is possible.

---

# **30. Pub/Sub Payload Safety**

Regular and sharded Pub/Sub handlers process data published through Redis.

Raw subscriptions can deliver Buffer or string payloads according to node-client configuration.

JSON subscriptions parse payloads before invoking application handlers.

The cluster does not automatically:

* Authenticate individual publishers.
* Validate message schemas.
* Limit application object depth after JSON parsing.
* Store durable messages.
* Acknowledge consumer processing.
* Replay messages after pause.
* Guarantee global ordering across sharded node groups.

Treat every incoming payload as untrusted.

Catch handler errors locally when application-specific reporting or recovery is required.

---

# **31. Namespace and Codec Boundaries**

## **31.1 Namespace is not authorization**

`RedisNamespaceClient` transforms source-identified command keys.

It does not:

* Create a Redis ACL.
* Prevent another client from accessing the generated key.
* Establish tenant isolation.
* Encrypt key names.
* Validate an application user’s tenant membership.

## **31.2 Strict namespace keyspec**

A strict namespace wrapper can reject commands whose key positions are unknown.

That protects key-prefix correctness, not command authorization.

## **31.3 Codec input is untrusted**

The JSON codec can reconstruct tagged values such as:

```txt
BigInt
Buffer
Date
Map
Set
```

Data written by another client can therefore affect the decoded JavaScript type.

Validate decoded values before using them in security-sensitive application logic.

## **31.4 Codec errors**

JSON parsing and serialization can throw.

The codec does not convert malformed or hostile data into a safe default value.

---

# **32. Hardened Cluster Configuration Pattern**

The following configuration combines the current source-supported security controls.

```js
import {
  createCluster,
} from 'rawnode-redis/cluster';

const endpointMap = new Map([
  [
    'redis-a.internal:6379',
    {
      host: 'redis-a.internal',
      port: 6379,
    },
  ],
  [
    'redis-b.internal:6379',
    {
      host: 'redis-b.internal',
      port: 6379,
    },
  ],
  [
    '10.0.0.11:6379',
    {
      host: 'redis-a.internal',
      port: 6379,
    },
  ],
  [
    '10.0.0.12:6379',
    {
      host: 'redis-b.internal',
      port: 6379,
    },
  ],
]);

function mapEndpoint({
  host,
  port,
}) {
  const key = `${host}:${port}`;
  const endpoint = endpointMap.get(key);

  if (!endpoint) {
    const error = new Error(
      `Redis endpoint rejected: ${key}`,
    );

    error.code =
      'REDIS_ENDPOINT_NOT_ALLOWED';

    throw error;
  }

  return endpoint;
}

const cluster = createCluster(
  [
    {
      host: 'redis-a.internal',
      port: 6379,
    },
    {
      host: 'redis-b.internal',
      port: 6379,
    },
  ],
  {
    autoConnect: false,
    lazyConnect: true,

    profile: 'enterprise',

    protocol: 3,

    tls: {
      enabled: true,
      minVersion: 'TLSv1.2',
    },

    username: 'application',
    password: process.env.REDIS_PASSWORD,

    security: {
      requireTlsForPassword: true,
    },

    commandPolicy: {
      mode: 'strict',
      dangerous: 'deny',
      unknownClusterKeys: 'reject',
    },

    // Explicitly configure coordinator routing strictness.
    unknownClusterKeys: 'reject',

    requireFullCoverage: true,
    allowTopologyRegression: false,
    readPolicy: 'master',

    mapEndpoint,

    observability: {
      enabled: true,
      metrics: true,
      redact: true,
      historyLimit: 256,
    },
  },
);

cluster.on('error', (error) => {
  console.error(
    'Redis Cluster error:',
    {
      name: error.name,
      code: error.code,
      message: error.message,
    },
  );
});

cluster.on('seed:error', ({ seed, error }) => {
  console.error(
    'Redis startup seed failed:',
    {
      seed,
      code: error?.code,
      message: error?.message,
    },
  );
});

cluster.on('node:error', ({ id, error }) => {
  console.error(
    'Redis node failed:',
    {
      id,
      code: error?.code,
      message: error?.message,
    },
  );
});

try {
  await cluster.connect();

  const result =
    await cluster.sendCommand([
      'GET',
      'security-state:{42}',
    ]);

  console.log(result);
} finally {
  await cluster.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

## **32.1 What this pattern establishes**

* Manual connection and deterministic listener registration.
* Endpoint translation with rejection of unknown endpoints.
* TLS transport requested for every default node client.
* Password-without-TLS rejection.
* RESP3 requested for every node client.
* Current dangerous commands denied locally.
* Unknown command keys rejected by the cluster coordinator.
* Full topology coverage required.
* Complete-to-incomplete topology regression rejected.
* Master-only reads.
* Selected node-client command previews redacted.
* Awaited cleanup.

## **32.2 What it still does not establish**

* Redis server identity beyond configured TLS verification.
* Correct Redis ACL permissions.
* DNS pinning.
* Exactly-once writes.
* Global transactions.
* Endpoint ownership.
* Business authorization.
* Schema validation.
* Cross-node rollback.
* Replica freshness.
* Complete log redaction.

---

# **33. Runtime Environment**

## **33.1 Package runtime**

The current package metadata declares:

```json
{
  "type": "module",
  "engines": {
    "node": ">=20.0.0"
  }
}
```

The package exposes import targets rather than a CommonJS `require` condition.

RawNode Redis Cluster is therefore a Node.js ESM, server-side module. 

## **33.2 Direct built-ins used by the target**

| Built-in / runtime feature      | Use                                                                         |
| ------------------------------- | --------------------------------------------------------------------------- |
| `node:events`                   | `RedisCluster` extends `EventEmitter`                                       |
| `node:buffer`                   | Command-name and endpoint-value text conversion                             |
| `queueMicrotask()`              | Auto-connect and `MOVED` background refresh scheduling                      |
| `setTimeout()`                  | Transient retry delay                                                       |
| `clearTimeout()`                | Retry abort cleanup                                                         |
| `setInterval()`                 | Periodic topology refresh                                                   |
| `clearInterval()`               | Cluster shutdown                                                            |
| `AbortSignal`-compatible events | Retry sleep and delegated command or lease cancellation                     |
| `Symbol.asyncDispose`           | Aggregate subscription cleanup alias                                        |
| `Map`                           | Registry, pipeline, scatter, and sharded-subscription grouping              |
| `Proxy`                         | Pipeline builder and returned transaction behavior through adjacent modules |

## **33.3 Transitive built-ins used by current dependencies**

| Built-in              | Supporting responsibility                           |
| --------------------- | --------------------------------------------------- |
| `node:net`            | TCP node connections and IP detection               |
| `node:tls`            | TLS node connections                                |
| `node:crypto`         | Script hashes, Function checksums, primitive tokens |
| `node:async_hooks`    | Observability context                               |
| `node:perf_hooks`     | Metrics timing                                      |
| `node:worker_threads` | Optional JSON parse/stringify pools                 |
| `node:os`             | Optional worker-pool sizing                         |
| `process.nextTick()`  | Per-node write batching                             |

## **33.4 No browser runtime**

The module depends on:

* Node.js built-ins.
* TCP/TLS sockets.
* Buffers.
* EventEmitter.
* Optional worker threads.
* Node package ESM resolution.

It is not a browser Redis client.

## **33.5 Async disposal**

The aggregate subscription handle assigns:

```js
handle[Symbol.asyncDispose]
```

Meaningful integration with language-level `await using` depends on the deployment runtime’s support for that symbol and syntax.

Direct cleanup remains available through:

```js
await handle.unsubscribe();
```

## **33.6 Type-system target**

The current type-check configuration uses:

```txt
target: ES2022
module: NodeNext
moduleResolution: NodeNext
strict: true
ESNext.Disposable library
```

---

# **34. Package Surface**

The current package exposes the cluster module through:

```txt
rawnode-redis/cluster
```

with:

```txt
default
RedisCluster
ClusterTopology
createCluster
```

The package root also exposes:

```txt
RedisCluster
Cluster
createCluster
createClient
```

The root default export is the topology-neutral `createClient`, not `RedisCluster`.

## **34.1 Import matrix**

| Import                                                    | Result                           |
| --------------------------------------------------------- | -------------------------------- |
| `import RedisCluster from 'rawnode-redis/cluster'`        | Target class default export      |
| `import { RedisCluster } from 'rawnode-redis/cluster'`    | Target class named export        |
| `import { ClusterTopology } from 'rawnode-redis/cluster'` | Topology class re-export         |
| `import { createCluster } from 'rawnode-redis/cluster'`   | Target-local factory             |
| `import { RedisCluster } from 'rawnode-redis'`            | Root re-export of target class   |
| `import { Cluster } from 'rawnode-redis'`                 | Root alias for `RedisCluster`    |
| `import { createCluster } from 'rawnode-redis'`           | Root-normalizing cluster factory |
| `import createClient from 'rawnode-redis'`                | Topology-neutral root factory    |

## **34.2 Zero external package dependencies**

The package manifest declares empty:

```txt
dependencies
optionalDependencies
peerDependencies
```

The module still depends on Node.js built-ins and its internal RawNode Redis modules.

---

# **35. Redis Protocol and Server Compatibility**

## **35.1 RESP**

The coordinator reports protocol:

```js
this.options.protocol || 2
```

Per-node client normalization supports numeric RESP2 and RESP3 configuration.

RESP2 is the current profile default.

## **35.2 Cluster topology commands**

The coordinator prefers:

```txt
CLUSTER SHARDS
```

and falls back to:

```txt
CLUSTER SLOTS
```

after a SHARDS-path error.

This permits operation with a Redis deployment where SHARDS is unavailable but SLOTS succeeds.

The exact Redis versions and command permissions supporting each topology command are ⚠️ external Redis behavior.

## **35.3 Server features are not probed by `capabilities()`**

The coordinator reports these as available integration surfaces:

```txt
functions
streams
scripting
pubsub
shardedPubSub
rolePools
```

This does not prove that the connected Redis deployment supports or permits:

* Redis Functions.
* Sharded Pub/Sub.
* Every Streams command.
* Every generated command.
* RedisJSON.
* RediSearch.
* RedisTimeSeries.
* Administrative script commands.

## **35.4 Custom and module commands**

The current keyspec recognizes a broad set of core and selected module command names.

Recognition means that RawNode Redis knows where current-source-defined key positions are.

It does not prove that the Redis server has the corresponding module installed.

## **35.5 Cluster versus Sentinel**

This target reports:

```txt
cluster: true
sentinel: false
```

It does not perform Sentinel discovery.

Use the separate Sentinel topology surface when Sentinel semantics are required.

## **35.6 Unix-domain sockets**

The target topology model is host-and-port based.

The package root explicitly rejects Unix-domain socket URLs for Cluster and Sentinel endpoints.

❌ Unix-domain socket topology is not implemented by this coordinator.

---

# **36. Security-Related Error Matrix**

| Error / Code                                                                         | Origin                              | Trigger                                                    | Delivery                                                |
| ------------------------------------------------------------------------------------ | ----------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------- |
| `Redis Cluster requires at least one startup node.` / `REDIS_CLUSTER_SEEDS_REQUIRED` | `RedisCluster`                      | No usable startup node survives local normalization        | Synchronous constructor throw                           |
| `REDIS_ENDPOINT_INVALID`                                                             | Endpoint utilities                  | Empty, malformed, or out-of-range endpoint                 | Rejected async operation or synchronous supporting call |
| Custom mapper error                                                                  | Application mapper                  | Endpoint is rejected by application policy                 | Propagates according to mapping path                    |
| `REDIS_KEYSPEC_UNKNOWN`                                                              | Keyspec                             | Unknown command under `reject` policy                      | Rejected `sendCommand()` Promise                        |
| `REDIS_SLOT_CROSS_SLOT`                                                              | Slot calculator / keyspec           | Known multi-key command spans slots                        | Rejected Promise before node execution                  |
| `REDIS_SLOT_KEY_TOO_LARGE`                                                           | Slot calculator                     | Routing key exceeds current slot-calculation limit         | Rejected Promise                                        |
| `REDIS_SLOT_INVALID_KEY`                                                             | Slot calculator                     | Key cannot be converted to bytes                           | Rejected Promise                                        |
| `REDIS_COMMAND_DENIED`                                                               | Default node client policy          | Current dangerous command is not allowed                   | Rejected Promise; delivery `not_admitted`               |
| `REDIS_COMMAND_ENCODE_FAILED`                                                        | Default node client                 | Command argument cannot be encoded                         | Rejected Promise before transport admission             |
| Encoder cause `RESP_ENCODER_UNDEFINED_ARGUMENT`                                      | RESP encoder                        | An argument is `undefined`                                 | Wrapped as command encode failure                       |
| `REDIS_TLS_REQUIRED`                                                                 | Node-client configuration           | Password policy requires TLS but TLS is absent             | Registry connection path rejection                      |
| `REDIS_BOOTSTRAP_FAILED`                                                             | Per-node connection                 | AUTH, HELLO, READONLY, SELECT, or required bootstrap fails | Node connection failure, later wrapped by registry      |
| `REDIS_CLUSTER_NODE_CONNECT_FAILED`                                                  | Registry                            | Per-node client cannot become ready                        | Rejected cluster operation                              |
| Redis `NOPERM` or authentication error                                               | Redis server                        | ACL or authentication rejects command/bootstrap            | External Redis error, possibly wrapped                  |
| `REDIS_COMMAND_ABORTED`                                                              | Cluster retry delay or node command | AbortSignal interrupts supported operation                 | Rejected Promise                                        |
| `REDIS_CLUSTER_REDIRECT_LIMIT`                                                       | Cluster router                      | Route/retry loop exhausts its outer budget                 | Rejected Promise with route history                     |
| `REDIS_TOPOLOGY_UNIX_SOCKET_UNSUPPORTED`                                             | Package root factory                | Cluster/Sentinel seed URL resolves to Unix socket path     | Synchronous factory throw                               |

The exact Redis server message can vary by Redis version, ACL configuration, command, and deployment state.

---

# **37. Deployment Security Checklist**

Before operating `RedisCluster` in a production environment, verify the following against the actual deployment:

1. Supply startup nodes from trusted configuration.
2. Prefer object-form endpoints when using the direct cluster subpath.
3. Set TLS explicitly; do not rely on `rediss:` inside a seed list.
4. Configure `security.requireTlsForPassword` when plaintext password transport must be rejected.
5. Configure Redis ACLs on the server.
6. Set `commandPolicy.mode: 'strict'` and `dangerous: 'deny'` when current dangerous commands should be blocked locally.
7. Explicitly set `unknownClusterKeys: 'reject'`.
8. Use `routeBy` only when its relationship to command keys is proven.
9. Add an idempotent, deterministic endpoint mapper.
10. Throw from the mapper for unapproved endpoints.
11. Apply network policy in addition to mapper checks.
12. Verify TLS hostname and certificate behavior for every mapped endpoint.
13. Protect `cluster.options`, snapshots, diagnostics, and error logs.
14. Use `safeRedisOptions()` for configuration logging.
15. Keep `observability.redact` enabled unless raw command previews are intentionally required.
16. Do not place secrets in observability context.
17. Treat Lua, Function, Streams, codec, and Pub/Sub inputs as untrusted.
18. Do not expose registry clients or role leases to untrusted code.
19. Use master reads where stale authorization or revocation state is unacceptable.
20. Bound pipeline and cross-slot operation sizes.
21. Design mutating operations for ambiguous delivery.
22. Release subscriptions, consumers, role leases, and lock leases.
23. Await `cluster.close()` rather than relying on fire-and-forget `disconnect()` or `destroy()`.
24. Create a new cluster instance for credential rotation or post-close reconnection.

---

# **38. Confirmed Limitations**

| Limitation                                                        | Current behavior                                                                        |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Raw command access is broad                                       | Any command not denied by policy and Redis ACL can be attempted                         |
| Cluster policy is delegated                                       | `RedisCluster` itself does not call `assertCommandAllowed()`                            |
| Custom clients can alter enforcement                              | `clientFactory` is a privileged security boundary                                       |
| Dangerous classification is static                                | Unknown custom administrative commands are not inferred as dangerous                    |
| Dangerous policy is not an ACL                                    | Redis server permissions remain independent                                             |
| Connection-scoped metadata is not enforced by the coordinator     | Raw connection-state commands can reach one selected node client                        |
| Enterprise profile does not normalize coordinator routing options | Explicit `unknownClusterKeys: 'reject'` is required for strict cluster keyspec behavior |
| Fallback routing guesses argument `1`                             | Unknown commands can be misrouted under compatibility mode                              |
| Explicit routing bypasses keyspec validation                      | `routeBy` and `routeKey` are trusted application assertions                             |
| Explicit routing bypasses multi-key same-slot checks              | Redis can later reject the command                                                      |
| No custom idempotency declaration                                 | Unknown commands cannot opt into transient retries                                      |
| Idempotence is command-name based                                 | Some top-level command families contain subcommands with differing effects              |
| Redirect handling precedes retry-safety classification            | MOVED and ASK are followed independently of transient metadata gating                   |
| No endpoint allowlist by default                                  | Every syntactically valid announced endpoint can be considered                          |
| Endpoint mapper is synchronous                                    | Promise-returning mappers are not supported                                             |
| Falsey mapper result does not reject                              | It preserves the original endpoint                                                      |
| Mapper can run more than once                                     | It must be deterministic and idempotent                                                 |
| No CIDR or DNS validation                                         | Host and port syntax are validated, not infrastructure ownership                        |
| No DNS pinning                                                    | Hostname resolution remains delegated to Node networking                                |
| No certificate pinning                                            | TLS behavior follows supplied Node TLS options                                          |
| Credentials are shared across default node clients                | No standard per-node credential callback is provided                                    |
| Credential validation can be deferred                             | Some configuration errors appear when the first node client is created                  |
| Capability TLS/ACL fields are declarative                         | They do not prove negotiation or authentication                                         |
| Seed URLs are not complete cluster credentials                    | Root seed normalization retains only host and port                                      |
| Direct subpath seeds do not parse URLs                            | Use objects or the package-root normalizing factory                                     |
| Direct subpath string IPv6 with explicit port is unreliable       | Use object-form endpoints                                                               |
| Unix-socket cluster topology is unsupported                       | The topology model uses host and port                                                   |
| `cluster.options` can contain secrets                             | It is not an automatically redacted view                                                |
| Safe-option redaction is field-specific                           | Arbitrary custom secrets are not discovered                                             |
| Cluster error messages are not generally redacted                 | Diagnostics and events can retain original messages                                     |
| Command-preview redaction uses `observability.redact`             | `security.redact` is not the active switch in the default client path                   |
| Keys can remain visible in previews                               | Value redaction does not imply key redaction                                            |
| Diagnostics expose topology                                       | Mapped and announced endpoints can be visible                                           |
| Replica routing does not check lag                                | Freshness remains external Redis behavior                                               |
| `nearest-replica` is not network-nearest                          | It currently uses round-robin                                                           |
| `latency-aware` is not measured latency                           | It currently uses round-robin                                                           |
| Pipelines are not atomic                                          | Endpoint groups can partially succeed                                                   |
| Cross-slot helpers are not atomic                                 | Mutations are not rolled back                                                           |
| Transactions do not provide cross-node rollback                   | Redis transaction semantics remain node- and slot-scoped                                |
| Scripts and Functions are not sandboxed by the client             | Their source can mutate Redis state                                                     |
| Namespace wrappers are not authorization                          | Prefixing does not establish tenant isolation                                           |
| Codec decoding is not schema validation                           | Decoded values remain untrusted                                                         |
| Pub/Sub has no sender authentication layer                        | Redis ACLs and application message validation remain necessary                          |
| No CommonJS package export is declared                            | The current package surface is ESM import-based                                         |
| Browser runtime is unsupported                                    | The module depends on Node sockets and built-ins                                        |
| Server feature support is not probed                              | Capability booleans do not verify Redis version or permissions                          |
| Fire-and-forget cleanup is not completion                         | `disconnect()` and `destroy()` do not return the close Promise                          |

---

# **39. Chapter Summary**

`RedisCluster` applies security through layered coordination rather than one global security switch:

```txt
application command
       │
       ▼
cluster key and slot policy
       │
       ▼
topology and endpoint mapping
       │
       ▼
default node-client command policy
       │
       ▼
TLS / AUTH bootstrap
       │
       ▼
Redis ACL and server execution
```

The defining security rules are:

* `sendCommand()` is a privileged raw Redis API.
* The cluster validates routing shape but delegates dangerous-command enforcement to default node clients.
* Strict client policy denies a current source-defined set of commands and subcommands before transport admission.
* Client policy is defense in depth, not a Redis ACL replacement.
* Unknown command-key routing defaults to compatibility fallback unless explicitly changed.
* `profile: 'enterprise'` alone does not make the coordinator’s unknown-key policy strict.
* `routeBy` and `routeKey` are trusted routing assertions and bypass automatic key extraction and same-slot validation.
* Transient retries are gated by static metadata and delivery ambiguity.
* `MOVED` and `ASK` are handled before the transient retry-safety gate.
* Topology and redirect endpoints should be treated as untrusted network destinations.
* `mapEndpoint` can implement translation and rejection, but it is synchronous and must be idempotent.
* No endpoint allowlist, CIDR restriction, DNS pinning, or certificate pinning is built in.
* TLS, AUTH, `HELLO`, `SELECT`, and replica `READONLY` are implemented by per-node standalone connections.
* `capabilities().tls` and `capabilities().acl` report supplied coordinator options rather than negotiated security state.
* Cluster seed URLs are discovery addresses; set TLS and credentials explicitly.
* The direct cluster-subpath factory uses simpler seed parsing than the package-root cluster factory.
* Raw cluster options can contain secrets and should not be logged directly.
* `safeRedisOptions()` provides a field-specific redacted configuration view.
* Default command-preview redaction is controlled through `observability.redact`.
* Snapshots, diagnostics, errors, and route history can expose infrastructure metadata.
* Replica reads can expose stale state under external Redis replication behavior.
* Pipelines, scatter helpers, transactions, Pub/Sub, scripts, Functions, Streams, namespaces, codecs, and primitives retain their documented security and atomicity limitations.
* The current package is a Node.js ESM package requiring Node.js `>=20.0.0` and declares no external npm dependencies.
* Redis server versions, ACLs, TLS acceptance, command support, module support, and data-consistency behavior remain external deployment responsibilities.

Reply: “Begin Chapter 17” to continue.
