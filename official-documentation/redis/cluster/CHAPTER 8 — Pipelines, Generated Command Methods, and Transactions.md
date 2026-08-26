# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 8 — Pipelines, Generated Command Methods, and Transactions**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/commands/methods.js`, `src/redis/utils/keyspec.js`, `src/redis/commands/metadata.js`, `src/redis/client.js`, `src/redis/skins/fluent/transaction.js`, `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.  

# **1. Overview**

`RedisCluster` exposes three related but operationally different ways to execute Redis commands:

| Surface                              | Purpose                                                              | Node placement                                     | Atomicity                                                                   |
| ------------------------------------ | -------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------- |
| Generated command method             | Convenient execution of one command                                  | Normal slot-aware cluster routing                  | One Redis command only                                                      |
| `pipeline()`                         | Batch independent commands and reduce per-node transport round trips | Commands are partitioned by selected endpoint      | ❌ No cluster-wide atomicity                                                 |
| `multi()` / `transaction()` / `tx()` | Build a connection-affine `MULTI`/`EXEC` sequence                    | One master selected from a transaction routing key | ⚠️ Redis transaction semantics; no cross-slot support or SQL-style rollback |

These surfaces share command arrays and cluster routing, but they do not share the same execution algorithm:

```txt
Generated method
      │
      ▼
sendCommand()
      │
      ▼
normal MOVED / ASK / transient retry loop


Cluster pipeline
      │
      ▼
calculate every command's destination
      │
      ▼
partition by endpoint
      │
      ▼
one standalone pipeline per endpoint
      │
      ▼
restore original result order


TransactionChain
      │
      ▼
collect commands locally
      │
      ▼
validate one cluster slot
      │
      ▼
acquire transaction-role lease on one master
      │
      ▼
WATCH? → MULTI → commands → EXEC
```

---

# **2. What Problems Do These APIs Solve?**

## **✔ Challenge 1 — Independent commands may belong to different nodes**

A logical application batch can contain keys from several Redis Cluster slots. Sending the entire batch through one node would be incorrect.

The cluster pipeline solves this by selecting the destination for each command before any endpoint group is executed.

## **✔ Challenge 2 — Callers still need convenient command methods**

Writing this repeatedly is explicit but verbose:

```js
await cluster.sendCommand(['GET', key]);
```

The generated runtime API adds methods such as:

```js
await cluster.get(key);
await cluster.set(key, value);
await cluster.hget(key, field);
```

Every generated method ultimately delegates to `sendCommand()`, preserving normal cluster routing and redirection handling.

## **✔ Challenge 3 — Pipeline results must preserve application order**

Commands grouped onto different nodes finish independently. The coordinator must return results in the order of the original command list rather than in node-completion order.

## **✔ Challenge 4 — Redis transactions require one connection and one slot**

`MULTI`, queued commands, and `EXEC` must operate through one connection-affine execution path.

In Redis Cluster, all transaction keys must also belong to the same slot. `TransactionChain` therefore:

* Tracks key hints, watched keys, and command-derived keys.
* Validates one cluster slot by default.
* Acquires a `transaction` role lease.
* Reuses that leased execution client for control and transaction commands.

## **✔ Challenge 5 — Optimistic transactions require immediate control commands**

`WATCH` must be sent before `MULTI`; it cannot merely be appended to the later command queue.

`TransactionChain.watch()` therefore starts the `WATCH` request immediately while ordinary transaction commands remain local until `exec()`.

---

# **3. Public Surface**

| Member                    | Classification                                 | Signature                                | Returns                                   |
| ------------------------- | ---------------------------------------------- | ---------------------------------------- | ----------------------------------------- |
| `pipeline()`              | Public instance API                            | `pipeline(commands?, options?)`          | Promise resolving to results or a builder |
| Pipeline builder          | Public-by-return API                           | Obtained from `await cluster.pipeline()` | Non-thenable Proxy                        |
| Generated command methods | Generated runtime API                          | Method-specific                          | Usually command Promise                   |
| `multi()`                 | Public instance API                            | `multi(options = {})`                    | `TransactionChain` Proxy                  |
| `transaction()`           | Public instance API                            | `transaction(options = {})`              | `TransactionChain` Proxy                  |
| `tx()`                    | Public instance API                            | `tx(options = {})`                       | `TransactionChain` Proxy                  |
| `TransactionChain`        | Public-by-return API; also package-root export | Constructed by the three methods above   | Chainable non-thenable Proxy              |

The package root also re-exports `TransactionChain`, while `RedisCluster` is reachable from both the package root and the `rawnode-redis/cluster` subpath. 

---

# **4. Direct Cluster Pipelines**

## **4.1 Signature**

```js
async pipeline(
  commands = undefined,
  options = {},
): Promise<unknown[] | ClusterPipelineBuilder>
```

The method has two modes:

```js
await cluster.pipeline(commands, options); // Direct execution

await cluster.pipeline();                  // Builder creation
```

Because the method is declared `async`, builder creation also returns a Promise. The builder must be awaited before its methods are used.

## **4.2 Direct execution**

```js
const results = await cluster.pipeline([
  ['SET', 'user:{1}:name', 'Ada'],
  ['SET', 'user:{2}:name', 'Grace'],
  ['GET', 'user:{1}:name'],
  ['GET', 'user:{2}:name'],
]);
```

The resolved array has the same logical length and ordering as the input command array.

## **4.3 Input and return contract**

| Behavior                   | Direct pipeline result                                       |
| -------------------------- | ------------------------------------------------------------ |
| `commands` omitted         | Resolves to a pipeline-builder Proxy                         |
| `commands` is not an array | Rejects with `TypeError`                                     |
| Empty command array        | Resolves to `[]` after ensuring the cluster is connected     |
| Non-empty array            | Resolves to an array reconstructed in original command order |
| Input array mutation       | No intentional mutation by direct mode                       |
| Command-array mutation     | No intentional mutation by this coordinator                  |
| Chainability               | No; direct mode returns a Promise                            |
| Cluster pipeline metric    | Increments once after complete success                       |
| Redis error in any group   | Overall Promise rejects                                      |
| Group failure              | Other concurrently started groups are not rolled back        |

The exact validation and encoding of each individual command is delegated to the selected standalone client’s pipeline implementation.

---

# **5. Pipeline Routing Algorithm**

The coordinator calculates the routing destination for every command before creating the result array.

```txt
pipeline(commands, options)
          │
          ├─► connect when not strictly ready
          │
          ▼
For each command at original index i:
          │
          ├─► getCommandMetadata(command)
          ├─► getCommandSlot(command, unknown-key policy)
          ├─► select master or eligible replica
          ├─► calculate selected endpoint ID
          └─► append command and index i to endpoint group
          │
          ▼
Map<endpointId, {
  node,
  commands,
  indexes
}>
          │
          ▼
Acquire every group client concurrently
          │
          ▼
client.pipeline(group.commands, options)
          │
          ▼
Place group reply j into:
results[group.indexes[j]]
          │
          ▼
Return results in original command order
```

The implementation groups by selected **endpoint identity**, not by slot. Commands from several slots can share one group when those slots are currently served by the same endpoint. 

## **5.1 Per-command routing**

Every command independently receives:

* Command metadata.
* Command key extraction.
* Slot validation.
* Master or replica selection.
* Endpoint grouping.

A mixed pipeline can therefore fan out to:

* Several masters.
* Masters and replicas.
* Several endpoint groups even when it contains only read commands.
* One endpoint group when all selected commands resolve to one node.

## **5.2 Read policy**

The pipeline-wide `options.readPolicy` is supplied to `_selectNode()` for every command.

```js
const results = await cluster.pipeline(commands, {
  readPolicy: 'prefer-replica',
});
```

Read-only commands can be placed on eligible replicas. Writes remain master-routed.

The policy is applied before endpoint grouping, so reads and writes for the same slot can be assigned to separate node groups.

## **5.3 Unknown command-key policy**

Pipeline slot discovery uses:

```js
options.unknownClusterKeys ||
cluster.options.unknownClusterKeys
```

A falsey per-pipeline value does not override a truthy cluster-level setting.

When the effective policy is:

* `'fallback'`: the shared keyspec implementation can use compatibility fallback behavior.
* `'none'`: an unknown command can be treated as slotless.
* `'reject'`: unknown command-key specifications reject routing.

## **5.4 No per-command route override**

The direct pipeline does not read:

```txt
routeBy
routeKey
```

It always calls `getCommandSlot()` for each command array.

Therefore, the pipeline API does not provide a per-command equivalent of:

```js
cluster.sendCommand(args, {
  routeBy: key,
});
```

Commands requiring an explicit routing override must be issued separately through `sendCommand()` or `sendCommandToKey()`, or represented through a command whose current keyspec can determine the correct slot.

---

# **6. Pipeline Grouping Example**

Suppose the application supplies:

```txt
Index 0: SET account:{1}:name ...
Index 1: GET account:{2}:name
Index 2: GET account:{1}:name
Index 3: SET account:{3}:name ...
Index 4: GET account:{2}:status
```

The selected topology might produce:

```txt
Master A
  commands: [index 0, index 2]

Replica B
  commands: [index 1, index 4]

Master C
  commands: [index 3]
```

All three groups begin concurrently:

```txt
                ┌─► Master A pipeline ─┐
Application ────┼─► Replica B pipeline ├─► ordered reconstruction
                └─► Master C pipeline ─┘
```

Even when Master C finishes first, its result is stored at index `3`, not appended as the first result.

---

# **7. Per-Node Standalone Pipeline Behavior**

For every endpoint group, `RedisCluster` calls:

```js
client.pipeline(group.commands, options);
```

The current standalone client:

1. Validates every command array in that group.
2. Applies its active command policy.
3. Encodes the complete group.
4. Creates one command ticket per command.
5. Submits the group through one transport envelope.
6. Resolves tickets in Redis reply order.
7. Uses `Promise.all()` to produce the group result. 

> **Transport grouping is not Redis transaction atomicity**
>
> A per-node pipeline is a batch of independent Redis commands. It does not send `MULTI` or `EXEC` and does not provide rollback.

## **7.1 Redis request and reply separation**

| Layer                          | Behavior                                                                  |
| ------------------------------ | ------------------------------------------------------------------------- |
| RawNode Redis sends            | One pipelined sequence per selected endpoint                              |
| Redis normally replies         | ⚠️ External Redis behavior: one reply for each command, in protocol order |
| Standalone node client exposes | An array of group replies when every command Promise resolves             |
| `RedisCluster` exposes         | One array reconstructed in the original global command order              |

Reply values retain the standalone node client’s parser shaping. This cluster method does not independently convert Buffers, strings, integers, arrays, Maps, or `null`.

---

# **8. Ordering Guarantees and Failure Boundaries**

## **8.1 Order within one endpoint group**

Commands are appended to each endpoint group in original input order.

The selected standalone client executes that ordered command array through its pipeline path.

## **8.2 Order across endpoint groups**

Endpoint groups run concurrently. Completion order does not determine the final result order.

Original indexes are retained separately and used for reconstruction.

## **8.3 One group failure rejects the entire pipeline**

The cluster awaits:

```js
Promise.all(endpointGroupPromises);
```

If one group rejects:

* `cluster.pipeline()` rejects.
* The cluster does not return successful results from the other groups.
* Other groups can already have been submitted or completed.
* No cross-node rollback is attempted.
* No compensating commands are issued.

## **8.4 Partial effects are possible**

Consider a pipeline split across three masters:

```txt
Master A group succeeds
Master B group rejects
Master C group succeeds
```

The overall JavaScript Promise rejects, but commands accepted by Masters A and C are not reversed.

> **Operational rule**
>
> Treat a cross-node pipeline as concurrent independent endpoint batches, not as an all-or-nothing unit.

## **8.5 Validation timing**

Routing-level validation occurs before endpoint execution begins:

* Key extraction.
* Cross-slot validation for each ordinary multi-key command.
* Topology route lookup.
* Node selection.

Standalone command-policy and encoding validation then occurs inside each endpoint group. Since endpoint groups start concurrently, a delegated validation failure in one group does not cancel another group that has already begun.

---

# **9. Pipeline Redirections and Retries**

Direct pipeline execution does not pass each item through the cluster’s `_executeRouted()` loop.

Consequently, the cluster pipeline itself does not provide item-level handling for:

```txt
MOVED
ASK
TRYAGAIN
CLUSTERDOWN
LOADING
READONLY
```

A Redis error reply from a per-node pipeline command is handled by the standalone client’s command ticket and causes that group Promise to reject.

The cluster pipeline does not:

* Patch a slot after a pipeline `MOVED`.
* Send `ASKING` for one pipeline item.
* Replay only the redirected command.
* Replay the complete endpoint group.
* Apply the cluster’s transient retry delay.
* Attach cluster route history to the pipeline failure.
* Increment the cluster’s redirect counters for a pipeline item.

A later ordinary routed command or topology refresh can correct stale routing, but the failed pipeline call is not automatically reconstructed and retried by this method.

---

# **10. Pipeline Options**

The cluster reads a small subset of the options directly and forwards the complete object to every standalone endpoint pipeline.

| Option                 | Cluster-level behavior                            | Delegated behavior                                                                              |
| ---------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `unknownClusterKeys`   | Controls pipeline key-spec fallback               | Also forwarded                                                                                  |
| `readPolicy`           | Controls master/replica selection                 | Also forwarded                                                                                  |
| `signal`               | Not inspected by the cluster grouping loop        | Current standalone pipeline applies it to command tickets                                       |
| `timeoutMs`            | Not inspected by the cluster grouping loop        | Current standalone pipeline applies it to every group command ticket                            |
| `detailed`             | Not supported correctly by cluster reconstruction | Current standalone pipeline changes its return shape                                            |
| `routeBy` / `routeKey` | ❌ Not read                                        | No per-command cluster override                                                                 |
| `maxRedirects`         | ❌ No cluster pipeline retry loop                  | No cluster redirection effect                                                                   |
| `dedicated`            | No cluster role acquisition                       | Forwarded, but current standalone pipeline does not use its normal blocking-command role branch |

## **10.1 Shared signal and timeout**

The same `signal` and `timeoutMs` values are forwarded to every endpoint group.

There is no separate cluster-wide timeout wrapper around the complete fan-out operation.

## **10.2 Blocking commands**

The standalone client’s ordinary `sendCommand()` path can acquire a dedicated blocking role for commands classified as blocking.

Its direct pipeline path does not enter that per-command blocking-role branch.

Therefore, a blocking command included in a cluster pipeline is not automatically isolated by this pipeline coordinator.

---

# **11. Delegated Return-Shape Mismatch — `detailed: true`**

The current standalone pipeline supports:

```js
{
  detailed: true
}
```

and then returns:

```js
{
  results,
  commands,
  count,
}
```

The cluster pipeline assumes each group returned an array and reads:

```js
replies.length
replies[i]
```

A detailed group object has no array `length`, so the cluster’s reconstruction loop does not populate the corresponding result indexes.

> **Current-source limitation**
>
> Do not use `detailed: true` with `RedisCluster.pipeline()` or its builder. The cluster coordinator does not reconstruct the standalone detailed return shape and can return a sparse result array instead of a detailed object.

This is a delegated return-shape integration mismatch, not a supported cluster pipeline mode.

---

# **12. Pipeline Metrics**

After all endpoint groups complete successfully:

```js
this._metrics.pipelines++;
```

## **12.1 Metric behavior**

| Scenario                      |             Cluster `pipelines` counter |
| ----------------------------- | --------------------------------------: |
| Successful non-empty pipeline |                       Increments by `1` |
| Empty pipeline                |                      Does not increment |
| Routing failure               |                      Does not increment |
| Endpoint-group rejection      |                      Does not increment |
| Builder execution success     | Increments through direct pipeline path |
| Builder creation only         |                      Does not increment |

## **12.2 Command attempts are not counted by the routed-command metric**

Pipeline items bypass `_executeRouted()`.

The cluster-level:

```txt
commands
errors
moved
ask
transientRetries
```

counters are therefore not updated for each pipeline item through that routed path.

The underlying standalone node clients maintain their own command and pipeline metrics.

---

# **13. Pipeline Error Inventory**

| Error / Code                                           | Origin                                         | Trigger                                                   | Delivery                                   |
| ------------------------------------------------------ | ---------------------------------------------- | --------------------------------------------------------- | ------------------------------------------ |
| `Redis Cluster pipeline expects an array of commands.` | `RedisCluster`                                 | First argument is defined but not an array                | Rejected Promise with `TypeError`          |
| Keyspec error                                          | `src/redis/utils/keyspec.js` / slot calculator | Unknown key specification or multi-key cross-slot command | Rejected Promise before endpoint execution |
| `REDIS_CLUSTER_TOPOLOGY_MISSING`                       | Cluster selector                               | No topology is installed                                  | Rejected Promise                           |
| `REDIS_CLUSTER_MASTER_MISSING`                         | Cluster selector                               | Slotless command has no known master                      | Rejected Promise                           |
| `REDIS_CLUSTER_SLOT_UNMAPPED`                          | Cluster selector                               | Command targets an uncovered slot                         | Rejected Promise                           |
| `REDIS_CLUSTER_NODE_CONNECT_FAILED`                    | Node registry                                  | Selected endpoint client cannot connect                   | Rejected Promise                           |
| `REDIS_COMMAND_INVALID`                                | Standalone node client                         | An endpoint group contains an invalid command array       | Rejected Promise                           |
| `REDIS_COMMAND_DENIED`                                 | Standalone node client policy                  | A command is denied by the node client’s active policy    | Rejected Promise                           |
| `REDIS_COMMAND_ENCODE_FAILED`                          | Standalone node client                         | Group command encoding fails                              | Rejected Promise                           |
| Redis reply error                                      | Redis server                                   | One pipelined command returns an error                    | Endpoint group and overall pipeline reject |
| Timeout / abort                                        | Standalone command ticket                      | Delegated timeout or signal settles a ticket as failed    | Endpoint group and overall pipeline reject |

Exact Redis server messages are ⚠️ **external Redis behavior**.

---

# **14. Pipeline Builder**

## **14.1 Creating the builder**

```js
const pipeline = await cluster.pipeline();
```

The `await` is required because `RedisCluster.pipeline()` is an async method.

Builder creation itself:

* Does not connect the cluster.
* Does not select nodes.
* Does not validate commands.
* Does not allocate node clients.
* Does not send Redis commands.

Routing begins only when `exec()` calls the direct pipeline path.

## **14.2 Public-by-return shape**

| Member         | Signature                 | Behavior                                        | Returns      |
| -------------- | ------------------------- | ----------------------------------------------- | ------------ |
| `add()`        | `add(command)`            | Appends the supplied value as one command       | Same builder |
| `raw()`        | `raw(command)`            | Same behavior as `add()`                        | Same builder |
| `clear()`      | `clear()`                 | Removes all currently queued commands           | Same builder |
| `commands()`   | `commands()`              | Returns shallow copies of queued command arrays | Array        |
| `length()`     | `length()`                | Returns queued command count                    | Number       |
| `exec()`       | `exec(execOptions = {})`  | Drains the current queue and executes it        | Promise      |
| Dynamic method | `builder.<name>(...args)` | Queues `[NAME.toUpperCase(), ...args]`          | Same builder |

## **14.3 Dynamic capture**

An unknown string property becomes a command-building function:

```js
pipeline
  .set('user:{1}:name', 'Ada')
  .get('user:{1}:name')
  .ttl('user:{1}:name');
```

The queued arrays are:

```js
[
  ['SET', 'user:{1}:name', 'Ada'],
  ['GET', 'user:{1}:name'],
  ['TTL', 'user:{1}:name'],
]
```

## **14.4 Non-thenable Proxy**

The Proxy returns `undefined` for:

```js
property === 'then'
```

This is essential because the async `pipeline()` method resolves with the Proxy. Without that guard, Promise resolution could interpret the dynamic builder as a thenable and capture `THEN` as a Redis command.

Symbol properties that are not explicitly present also return `undefined`.

## **14.5 Queue draining**

`exec()` uses:

```js
commands.splice(0)
```

The builder’s current queue is emptied immediately when execution begins.

Consequences:

* `length()` becomes `0` before the returned Promise settles.
* A failed execution does not restore the drained commands.
* Commands added after `exec()` begins belong to a later execution.
* Two overlapping `exec()` calls operate on separate drained command sets.

## **14.6 Option precedence**

Builder creation options are merged with execution options:

```txt
options supplied to pipeline(undefined, options)
                 │
                 ▼
exec(execOptions)
                 │
                 ▼
{ ...builderOptions, ...execOptions }
```

Execution-time values win.

Because the simplest builder call is:

```js
await cluster.pipeline()
```

options are commonly supplied to `exec()`:

```js
await pipeline.exec({
  readPolicy: 'master',
  timeoutMs: 2_000,
});
```

## **14.7 Builder command semantics are raw**

Dynamic builder methods only uppercase the property name and append arguments.

They do not use the generated command-method special handling described later in this chapter.

For example:

```js
pipeline.set(key, value, {
  ex: 60,
});
```

queues the object itself as a raw command argument. It does **not** expand that object into:

```txt
EX 60
```

Use raw Redis tokens:

```js
pipeline.set(key, value, 'EX', 60);
```

Likewise, `pipeline.commandRaw(...)` would be interpreted as a Redis command named `COMMANDRAW`; the builder does not inherit `RedisCluster`’s generated helper implementation.

---

# **15. Direct Pipeline Example**

## **Prerequisites**

* A reachable Redis Cluster.
* All selected master and replica endpoints reachable from the application.
* Hash tags where one individual multi-key command requires a common slot.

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
    readPolicy: 'master',
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

try {
  await cluster.connect();

  const commands = [
    ['SET', 'user:{1}:name', 'Ada'],
    ['SET', 'user:{2}:name', 'Grace'],
    ['GET', 'user:{1}:name'],
    ['GET', 'user:{2}:name'],
  ];

  const replies = await cluster.pipeline(commands, {
    timeoutMs: 2_000,
  });

  console.log(replies);
} finally {
  await cluster.close({
    drain: true,
  });
}
```

## **Behavior**

* The four commands are routed independently.
* Commands selected for the same endpoint share one node pipeline.
* Endpoint groups execute concurrently.
* `replies[0]` corresponds to `commands[0]`, regardless of group completion order.
* A failure in one group rejects the complete call.
* Successful writes in other groups are not rolled back.

---

# **16. Builder Pipeline Example**

```js
import { createCluster } from 'rawnode-redis/cluster';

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

  const pipeline = await cluster.pipeline();

  pipeline
    .set('profile:{42}:name', 'Ada')
    .set('profile:{42}:state', 'active')
    .get('profile:{42}:name')
    .get('profile:{42}:state');

  console.log(pipeline.length());   // 4
  console.log(pipeline.commands()); // Shallow command-array copies

  const replies = await pipeline.exec({
    readPolicy: 'master',
    timeoutMs: 2_000,
  });

  console.log(replies);
  console.log(pipeline.length()); // 0
} finally {
  await cluster.close({
    drain: true,
  });
}
```

The builder is reusable after execution:

```js
pipeline.get('profile:{42}:name');

const nextReplies = await pipeline.exec();
```

---

# **17. Generated Runtime Command Methods**

At module load, the cluster module executes:

```js
installCommandMethods(RedisCluster);
```

This installs command conveniences directly on `RedisCluster.prototype`. 

## **17.1 Installation characteristics**

Each method is installed with `Object.defineProperty()` and is:

```txt
configurable: true
writable: true
enumerable: false
```

A method is skipped when its name already exists anywhere in the target prototype chain:

```js
if (name in Target.prototype) return;
```

The generator therefore does not overwrite an existing cluster method.

## **17.2 Classification**

These methods are **generated runtime APIs**:

* They are not declared as class method syntax in `cluster/index.js`.
* They are present on ordinary `RedisCluster` instances after module evaluation.
* They delegate to the public `sendCommand()` method.
* They use the same topology routing, read policy, redirection, retry, and error path as ordinary routed commands.

## **17.3 Return behavior**

Most generated methods return:

```js
this.sendCommand([...]);
```

For `RedisCluster`, this is a Promise resolving to the underlying command result or rejecting through the normal routed-command path.

The four scan iterators return async-generator objects instead.

---

# **18. Generated Simple Method Inventory**

The current generator installs 170 direct command wrappers.

Each method queues or sends:

```js
[UPPERCASE_COMMAND_NAME, ...args]
```

The `_ro` suffix is converted to Redis’s `_RO` form.

## **18.1 Server and introspection**

```txt
ping
echo
info
time
dbsize
command
role
```

## **18.2 Strings, expiry, and generic key operations**

```txt
append
decr
decrby
exists
expire
expireat
getdel
getex
getrange
getset
incr
incrby
incrbyfloat
mget
mset
msetnx
persist
pexpire
pexpireat
pexpiretime
psetex
pttl
setex
setnx
strlen
touch
ttl
expiretime
type
unlink
```

## **18.3 Hashes**

```txt
hdel
hexists
hget
hgetall
hincrby
hincrbyfloat
hkeys
hlen
hmget
hrandfield
hscan
hstrlen
hvals
```

## **18.4 Lists and blocking list operations**

```txt
lindex
linsert
llen
lmove
lmpop
lpop
lpos
lpush
lpushx
lrange
lrem
lset
ltrim
rpop
rpoplpush
rpush
rpushx
blmpop
blpop
brpop
brpoplpush
blmove
```

## **18.5 Sets**

```txt
sadd
scard
sdiff
sdiffstore
sinter
sintercard
sinterstore
sismember
smembers
smismember
smove
spop
srandmember
srem
sscan
sunion
sunionstore
```

## **18.6 Sorted sets**

```txt
zadd
zcard
zcount
zdiff
zdiffstore
zincrby
zinter
zintercard
zinterstore
zlexcount
zmpop
zmscore
zpopmax
zpopmin
zrandmember
zrange
zrangebylex
zrangebyscore
zrangestore
zrank
zrem
zremrangebylex
zremrangebyrank
zremrangebyscore
zrevrange
zrevrangebylex
zrevrangebyscore
zrevrank
zscan
zscore
zunion
zunionstore
bzmpop
bzpopmax
bzpopmin
```

## **18.7 Streams**

```txt
xack
xadd
xautoclaim
xclaim
xdel
xgroup
xinfo
xlen
xpending
xrange
xread
xreadgroup
xrevrange
xtrim
```

## **18.8 Geospatial commands**

```txt
geoadd
geodist
geohash
geopos
georadius
georadiusbymember
geosearch
geosearchstore
```

## **18.9 Bit, HyperLogLog, scan, and other generic commands**

```txt
getbit
setbit
bitcount
bitfield
bitfield_ro
bitop
bitpos
pfadd
pfcount
pfmerge
scan
randomkey
keys
rename
renamenx
copy
restore
dump
object
memory
sort
sort_ro
wait
waitaof
```

The generator also installs ten special helpers, producing 180 generated runtime methods on the current `RedisCluster` prototype when no name is pre-existing.

---

# **19. Special Generated Methods**

## **19.1 `set()`**

```js
set(key, value, ...args)
```

When there is exactly one trailing argument and it is a plain object, the generator translates supported fields:

| Object field                  | Redis arguments |
| ----------------------------- | --------------- |
| `ex`                          | `EX <value>`    |
| `px`                          | `PX <value>`    |
| `exat`                        | `EXAT <value>`  |
| `pxat`                        | `PXAT <value>`  |
| `nx` truthy                   | `NX`            |
| `xx` truthy                   | `XX`            |
| `keepttl` or `keepTtl` truthy | `KEEPTTL`       |
| `get` truthy                  | `GET`           |

```js
await cluster.set(
  'session:{42}',
  'active',
  {
    px: 30_000,
    nx: true,
  },
);
```

This sends the equivalent command array:

```js
[
  'SET',
  'session:{42}',
  'active',
  'PX',
  30_000,
  'NX',
]
```

Otherwise, trailing arguments are passed through unchanged.

> **Cluster options are not accepted here**
>
> A trailing object is interpreted as Redis `SET` options, not as `sendCommand()` routing or timeout options. Use `commandRaw()` or `sendCommand()` when command-execution options are needed.

## **19.2 `hset()`**

```js
hset(key, ...values)
```

When exactly one value is supplied and it is either:

* A plain object.
* A `Map`.

the entries are flattened into field/value arguments.

```js
await cluster.hset(
  'profile:{42}',
  {
    name: 'Ada',
    state: 'active',
  },
);
```

Otherwise, values are passed through as supplied.

## **19.3 `get()`**

```js
get(key)
```

Delegates to:

```js
sendCommand(['GET', key])
```

## **19.4 `del()`**

```js
del(...keys)
```

The method applies one level of array flattening:

```js
await cluster.del(
  ['cache:{42}:a', 'cache:{42}:b'],
);
```

It then delegates to one ordinary `DEL` command.

All resulting keys must satisfy normal single-command cluster slot validation. This method does not decompose cross-slot deletion; use `delAcrossSlots()` for that behavior.

## **19.5 `call()`**

```js
call(command, ...args)
```

Delegates to:

```js
sendCommand([command, ...args])
```

No separate execution-options parameter is recognized.

## **19.6 `commandRaw()`**

```js
commandRaw(args, options = {})
```

This is the generated helper that exposes both the command array and normal `sendCommand()` options:

```js
const result = await cluster.commandRaw(
  ['GET', 'profile:{42}'],
  {
    routeBy: 'profile:{42}',
    readPolicy: 'master',
    timeoutMs: 2_000,
  },
);
```

## **19.7 Scan iterators**

```js
scanIterator(options = {})
sscanIterator(key, options = {})
hscanIterator(key, options = {})
zscanIterator(key, options = {})
```

These return async generators.

---

# **20. Generated Scan Iterators**

## **20.1 Iterator options**

The iterator helper recognizes:

| Option      | Behavior                                               |
| ----------- | ------------------------------------------------------ |
| `cursor`    | Initial cursor; defaults to textual `'0'`              |
| `match`     | Adds `MATCH <value>`                                   |
| `count`     | Adds `COUNT <value>`                                   |
| `type`      | Adds `TYPE <value>`                                    |
| `signal`    | Checked between pages and forwarded to `sendCommand()` |
| `timeoutMs` | Forwarded to each page command                         |

## **20.2 Yield shapes**

| Iterator          | Yielded values               |
| ----------------- | ---------------------------- |
| `scanIterator()`  | One raw scan item at a time  |
| `sscanIterator()` | One raw set member at a time |
| `hscanIterator()` | `[field, value]` pairs       |
| `zscanIterator()` | `[member, score]` pairs      |

The generator converts a Buffer cursor to UTF-8 text before comparing it with `'0'`.

If a page reply is not an array containing at least two entries, iteration stops without producing a separate shape error.

## **20.3 Abort behavior**

Before each page request:

```js
if (options.signal?.aborted) {
  const error = new Error(
    'Redis scan iteration was aborted.',
  );

  error.code = 'REDIS_COMMAND_ABORTED';
  throw error;
}
```

This is a plain `Error`, not a cluster-specific wrapped error.

## **20.4 Cluster-wide `SCAN` limitation**

`SCAN` has no routing slot. On `RedisCluster`, each page request from `scanIterator()` enters the slotless master-selection path.

The coordinator can therefore select different masters on successive pages while carrying forward one cursor value.

> **Current-source limitation**
>
> `cluster.scanIterator()` is not a systematic cluster-wide scan and is not pinned to one master. It does not independently iterate every cluster master, and its cursor can be reused against a different selected master.

For per-master scanning, obtain node clients through `forEachNode()` and run a node client’s iterator inside the handler.

## **20.5 Keyed scan iterators and replicas**

`SSCAN`, `HSCAN`, and `ZSCAN` are routed by key. With the default `master` read policy, pages for an unchanged topology route to that slot’s master.

Under a replica-oriented cluster read policy, successive pages can select different eligible replicas because replica selection uses the shared round-robin cursor.

The iterator does not expose a per-page `readPolicy` override. Applications requiring one-node cursor continuity should not assume replica pinning from these generated iterators.

---

# **21. Generated Method Example**

```js
import { createCluster } from 'rawnode-redis/cluster';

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

const key = 'profile:{42}';

try {
  await cluster.connect();

  await cluster.set(
    key,
    'active',
    {
      ex: 60,
      nx: true,
    },
  );

  const value = await cluster.get(key);

  const masterValue = await cluster.commandRaw(
    ['GET', key],
    {
      routeBy: key,
      readPolicy: 'master',
    },
  );

  console.log({
    value,
    masterValue,
  });
} finally {
  await cluster.close({
    drain: true,
  });
}
```

The generated methods return the same routed-command result shapes as `sendCommand()`.

---

# **22. Cluster Transaction Entry Points**

`RedisCluster` defines:

```js
multi(options = {})
transaction(options = {})
tx(options = {})
```

All three return:

```js
new TransactionChain(this, options)
```

## **22.1 Alias behavior**

| Method                 | Behavior                      |
| ---------------------- | ----------------------------- |
| `multi(options)`       | Constructs `TransactionChain` |
| `transaction(options)` | Calls `multi(options)`        |
| `tx(options)`          | Calls `multi(options)`        |

## **22.2 No callback overload**

The cluster coordinator does not implement the standalone client’s handler-style transaction overload.

This is valid cluster usage:

```js
const tx = cluster.transaction({
  keys: ['account:{42}:status'],
});
```

This is **not** a handler API in `RedisCluster`:

```js
cluster.transaction(async (tx) => {
  // The function would be treated as the options value and ignored
  // by TransactionChain option normalization.
});
```

Use the returned `TransactionChain` explicitly.

---

# **23. `TransactionChain` Mental Model**

`TransactionChain` is a non-thenable Proxy around a local command queue and optional immediate `WATCH` state.

```txt
cluster.multi(options)
        │
        ▼
TransactionChain Proxy
        │
        ├─► queue commands locally
        ├─► collect key hints
        ├─► send WATCH immediately when requested
        └─► validate one cluster slot
                  │
                  ▼
         acquire transaction role
         on selected slot master
                  │
                  ▼
       one leased execution client
                  │
                  ├─► MULTI
                  ├─► queued command 1
                  ├─► queued command 2
                  └─► EXEC
                  │
                  ▼
       release or destroy role lease
```

The Proxy returns `undefined` for `then`, preventing Promise assimilation.

Unknown string properties dynamically queue uppercase Redis commands:

```js
tx
  .set('account:{42}:state', 'active')
  .get('account:{42}:state')
  .ttl('account:{42}:state');
```

---

# **24. Transaction Options**

The returned chain normalizes these options:

| Option                | Type                   |   Default | Meaning                                                                       |
| --------------------- | ---------------------- | --------: | ----------------------------------------------------------------------------- |
| `validateClusterKeys` | Boolean                |    `true` | Validate all known transaction keys against one cluster slot before execution |
| `observable`          | Boolean                |   `false` | Enables transaction event forwarding                                          |
| `redact`              | Boolean                |    `true` | Redacts selected values in `preview()`                                        |
| `detailed`            | Boolean                |   `false` | Makes `exec()` return a detailed result object                                |
| `commandLimit`        | Positive safe integer  | `100_000` | Maximum locally queued commands                                               |
| `timeoutMs`           | Positive finite number |       `0` | Transaction execution timeout; `0` means no local timeout                     |
| `isolate`             | Boolean                |    `true` | Acquire a transaction-role lease when the client supports it                  |
| `acquireTimeoutMs`    | Positive finite number |   `5_000` | Timeout supplied when acquiring the transaction role                          |
| `destroyLeaseOnError` | Boolean                |    `true` | Marks the lease for destruction after execution failure                       |
| `events`              | Dispatcher object      |    `null` | Optional external event dispatcher                                            |
| `observer`            | Function or object     |    `null` | Optional transaction observer                                                 |
| `keys`                | Array                  |      `[]` | Initial routing and slot-validation key hints                                 |

`exec()` additionally accepts:

```js
{
  detailed,
  timeoutMs,
  signal,
}
```

Execution-time `detailed` and `timeoutMs` values override the normalized chain defaults using nullish precedence.

---

# **25. Transaction States**

```txt
building
watching
executing
executed
discarded
failed
```

## **25.1 State diagram**

```txt
new TransactionChain
        │
        ▼
     building
        │
        ├─ watch() ─────────────► watching
        │                           │
        │                           ├─ unwatch() ─► building
        │                           │
        └──────── exec() ◄─────────┘
                    │
                    ▼
                executing
                    │
          ┌─────────┴─────────┐
          │                   │
       success              error
          │                   │
          ▼                   ▼
       executed             failed

building / watching
        │
        └─ discard() ───────► discarded
```

An `EXEC` result of `null` still produces:

```txt
state === 'executed'
isAborted() === true
```

---

# **26. Transaction Queueing API**

## **26.1 Public-by-return members**

| Member                             | Behavior                                             | Return             |
| ---------------------------------- | ---------------------------------------------------- | ------------------ |
| `length`                           | Current queued command count                         | Number             |
| `command(name, ...args)`           | Queues a normalized uppercase command                | Chain              |
| `add(command)`                     | Alias for `raw()`                                    | Chain              |
| `raw(command)`                     | Queues a non-empty command array                     | Chain              |
| Dynamic method                     | Queues uppercase property name plus arguments        | Chain              |
| `set(key, value, ...options)`      | Queues raw `SET` arguments                           | Chain              |
| `get(key)`                         | Queues `GET`                                         | Chain              |
| `del(...keys)`                     | Queues one `DEL`                                     | Chain              |
| `hset(key, fieldOrObject, value?)` | Queues `HSET`, with object/Map/flat-array support    | Chain              |
| `expire(key, seconds)`             | Queues `EXPIRE`                                      | Chain              |
| `incr(key)`                        | Queues `INCR`                                        | Chain              |
| `incrBy(key, amount)`              | Queues `INCRBY`                                      | Chain              |
| `xadd(stream, id, data)`           | Queues `XADD`, flattening supported field structures | Chain              |
| `clear()`                          | Clears queued commands only                          | Chain              |
| `commands()`                       | Returns shallow command-array copies                 | Array              |
| `toPipeline(options)`              | Returns a preview command sequence                   | Array              |
| `preview(options)`                 | Returns redacted or unredacted metadata              | Object             |
| `clone()`                          | Copies local queued state into another chain         | `TransactionChain` |
| `reset()`                          | Resets local transaction state                       | Chain              |

## **26.2 Command limit**

When the queue already contains `commandLimit` commands, another `command()` or `raw()` call throws:

```txt
Transaction command limit exceeded (<limit>).
```

with code:

```txt
TX_INVALID_COMMAND
```

## **26.3 Transaction `set()` uses raw Redis tokens**

Unlike the generated `cluster.set()` method, `TransactionChain.set()` does not translate a structured option object.

Use:

```js
tx.set(
  key,
  value,
  'EX',
  60,
  'NX',
);
```

Do not rely on:

```js
tx.set(key, value, {
  ex: 60,
  nx: true,
});
```

The object would remain a raw command argument.

## **26.4 `hset()` convenience**

The transaction helper accepts:

* One plain object.
* One `Map`.
* One flat field/value array.
* One field plus one value.

A flat array must contain an even number of entries.

## **26.5 `xadd()` convenience**

`xadd()` accepts fields as:

* Plain object.
* `Map`.
* Pair arrays such as `[[field, value]]`.
* Flat field/value array.

Malformed pairs or odd flat arrays produce `TX_INVALID_COMMAND`.

---

# **27. Transaction Key Hints and Slot Validation**

## **27.1 Key APIs**

| Method             | Behavior                                                               |
| ------------------ | ---------------------------------------------------------------------- |
| `key(key)`         | Adds one key hint                                                      |
| `keys(...keys)`    | Adds key hints; with no arguments, returns all known keys              |
| `allKeys()`        | Returns all unique key hints, watched keys, and extracted command keys |
| `slot()`           | Validates one slot and returns it                                      |
| `slotInfo()`       | Returns slot, keys, command count, and watched-key copy                |
| `assertSameSlot()` | Throws when known keys span different slots                            |

## **27.2 Default validation**

Before sending `MULTI`, the chain performs:

```js
if (this.options.validateClusterKeys) {
  this.assertSameSlot();
}
```

A conflict produces:

```txt
Transaction keys must hash to the same Redis Cluster slot.
```

with code:

```txt
TX_CLUSTER_CROSS_SLOT
```

## **27.3 Key sources**

The chain combines:

```txt
options.keys
.key() / .keys() hints
watched keys
keys extracted from queued command arrays
```

Duplicate string keys are removed by string identity. Buffer keys are deduplicated using their Base64 representation.

## **27.4 Transaction key extraction is independent**

`TransactionChain` contains its own key extractor. It does not call the shared pipeline `getCommandSlot()` implementation.

Its special rules include:

| Command family                                                                               | Transaction key extraction              |
| -------------------------------------------------------------------------------------------- | --------------------------------------- |
| `PING`, `AUTH`, `HELLO`, `SELECT`, `MULTI`, `EXEC`, `DISCARD`, `UNWATCH`, `SCRIPT`, `CLIENT` | No keys                                 |
| `EVAL`, `EVALSHA`, `EVAL_RO`, `EVALSHA_RO`                                                   | Uses declared `numkeys`                 |
| `MGET`, `DEL`, `UNLINK`, `EXISTS`, `TOUCH`                                                   | Every argument after command name       |
| `MSET`, `MSETNX`                                                                             | Alternating key arguments               |
| `RENAME`, `RENAMENX`, `SMOVE`, `RPOPLPUSH`, `BRPOPLPUSH`, `LMOVE`, `BLMOVE`                  | First two arguments                     |
| `BLPOP`, `BRPOP`, `BZPOPMIN`, `BZPOPMAX`                                                     | Every key before final timeout argument |
| `XREAD`, `XREADGROUP`                                                                        | Stream names following `STREAMS`        |
| Other commands                                                                               | Argument index `1` when present         |

> **Routing safety**
>
> For a command whose keys are not represented correctly by this embedded extractor, supply explicit transaction key hints through `options.keys`, `.key()`, or `.keys()`.

Disabling `validateClusterKeys` removes this local protection but does not make cross-slot Redis transactions valid.

---

# **28. Routing Key Selection**

The transaction execution route is selected from:

```txt
previously established _routeKey
        │
        ▼
first known transaction key
        │
        ▼
first options.keys hint
```

`watch()` establishes the route from its first watched key.

For a transaction with no known keys, the route remains undefined. Cluster role acquisition then uses the coordinator’s slotless master-selection behavior.

---

# **29. `WATCH` and `UNWATCH`**

## **29.1 `watch()`**

```js
watch(...keys)
```

`watch()`:

1. Requires at least one key.
2. Records the keys locally.
3. Changes the chain state to `watching`.
4. Resolves the routing key.
5. Starts `WATCH` immediately.
6. Stores the resulting Promise.
7. Returns the chain without awaiting server confirmation.

The method attaches a rejection handler to prevent an unhandled Promise rejection. The actual error is surfaced when a later operation awaits the stored control Promises.

## **29.2 `watchNow()`**

```js
await tx.watchNow(...keys);
```

This calls `watch()` and then waits for all pending transaction control commands.

## **29.3 `unwatch()`**

```js
tx.unwatch();
```

`unwatch()`:

* Clears the local watched-key list.
* Changes state back to `building`.
* Starts `UNWATCH`.
* Returns the chain immediately.

## **29.4 `unwatchNow()`**

```js
await tx.unwatchNow();
```

This waits for the control request to settle.

## **29.5 Cross-slot WATCH timing**

`watch()` starts the Redis request before `exec()` performs its normal full transaction slot assertion.

Applications must therefore ensure watched keys share one slot before calling `watch()`.

---

# **30. Transaction Role Isolation**

By default:

```txt
isolate = true
```

The chain acquires:

```js
client.acquireRole(
  'transaction',
  {
    timeoutMs: acquireTimeoutMs,
    routeKey,
  },
);
```

For `RedisCluster`, its public `acquireRole()`:

* Calculates the route-key slot.
* Forces master selection.
* Acquires a transaction role through the selected per-node standalone client.

## **30.1 Lease reuse**

The chain stores:

```txt
lease
execution client
lease acquisition Promise
```

Once acquired, the same execution client is reused for:

* `WATCH`
* `UNWATCH`
* `MULTI`
* Every queued command
* `EXEC`

## **30.2 Lease release**

After `exec()` or `discard()`:

* The lease is released.
* Execution-client references are cleared.
* A dirty lease can be marked for destruction.
* Lease-release errors are reported through optional transaction observability but are not rethrown from `_releaseLease()`.

## **30.3 Failure behavior**

An execution failure sets:

```txt
state = failed
leaseDirty = true
```

When `destroyLeaseOnError` remains enabled, final cleanup requests destruction of the dirty lease.

## **30.4 Disabling isolation**

Isolation is skipped when any of these conditions applies:

```txt
options.isolate === false
client has no acquireRole()
client.options.roles.enabled === false
```

> **Cluster connection-affinity warning**
>
> With isolation disabled, `TransactionChain` uses the cluster coordinator directly. The target source does not establish exclusive physical-connection ownership for that path. Keep the default isolated role-lease path for connection-affine cluster transactions.

---

# **31. `exec()`**

## **31.1 Signature**

```js
async exec(options = {})
```

## **31.2 Execution sequence**

```txt
exec()
  │
  ├─► validate client
  ├─► reject executed/discarded chain
  ├─► check pre-aborted signal
  ├─► return [] locally when no commands and no WATCH
  ├─► validate one slot when enabled
  ├─► await WATCH / UNWATCH control Promises
  ├─► acquire or reuse transaction-role execution client
  ├─► send MULTI
  ├─► send every queued command
  ├─► send EXEC
  ├─► await all command Promises
  ├─► expose EXEC result
  └─► release or destroy the lease
```

The method invokes `_send()` in this order:

```js
['MULTI']
queued command 0
queued command 1
...
['EXEC']
```

It then waits for all resulting Promises with `Promise.all()`.

## **31.3 Empty transaction**

When both conditions are true:

```txt
pipeline.length === 0
watchedKeys.length === 0
```

`exec()` does not send Redis commands.

It returns:

```js
[]
```

or a detailed local result when detailed mode is enabled.

## **31.4 Redis request and reply separation**

| Layer                      | Behavior                                                                                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends        | `MULTI`, each queued command, then `EXEC`, through one leased execution client                                                                            |
| Redis normally replies     | ⚠️ External Redis behavior: acknowledgement for `MULTI`, queued acknowledgements, then an `EXEC` result array or `null` after an optimistic-lock conflict |
| `TransactionChain` exposes | The `EXEC` result by default                                                                                                                              |
| Detailed mode exposes      | `MULTI` reply, queued replies, final results, state, commands, slots, and duration                                                                        |

## **31.5 Normal return**

By default:

```js
const results = await tx.exec();
```

returns the reply from `EXEC`.

Intermediate `MULTI` and queued-command replies are not returned.

## **31.6 WATCH abort**

When:

```js
results === null
```

the chain records:

```txt
executed = true
aborted = true
state = executed
lastResult = null
```

and returns `null` unless detailed mode is active.

## **31.7 No automatic transaction replay**

The chain does not automatically replay a transaction after:

* `EXEC` returns `null`.
* `MOVED`.
* `ASK`.
* A transport failure.
* A topology change.
* A timeout or abort.

`retryOnAbort()` provides an explicit callback-based helper for optimistic aborts, but the callback must rebuild and execute each retry attempt.

## **31.8 No SQL-style rollback**

⚠️ **External Redis behavior:** `MULTI`/`EXEC` executes queued commands according to Redis transaction semantics.

This module does not implement:

* SQL-style rollback.
* Cross-node rollback.
* Compensating operations.
* Automatic reversal of earlier writes.
* Distributed transactions across slots.

---

# **32. Detailed Transaction Result**

Enable detailed mode either during construction:

```js
const tx = cluster.multi({
  detailed: true,
});
```

or execution:

```js
await tx.exec({
  detailed: true,
});
```

The result has this shape:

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

| Field              | Meaning                                                   |
| ------------------ | --------------------------------------------------------- |
| `ok`               | `true` when `EXEC` did not return `null`                  |
| `aborted`          | `true` when the final result was `null`                   |
| `transactionId`    | Process-local transaction identifier                      |
| `state`            | Current chain state                                       |
| `multi`            | Reply to `MULTI`                                          |
| `queued`           | Replies to the commands queued between `MULTI` and `EXEC` |
| `results`          | Final `EXEC` result                                       |
| `commands`         | Shallow copies of queued command arrays                   |
| `watchedKeysCount` | Number of locally tracked watched keys                    |
| `keySlots`         | Unique calculated slot list                               |
| `durationMs`       | Elapsed execution time                                    |

Reply values are passed through from the execution client. No transaction-specific Buffer/string conversion is applied.

---

# **33. Transaction Timeout and Abort**

The chain creates a local timeout/abort Promise and races it against the complete transaction Promise set.

## **33.1 Timeout**

A positive `timeoutMs` can reject with:

```txt
Transaction timed out after <ms>ms.
```

and code:

```txt
TX_TIMEOUT
```

## **33.2 Abort**

An already-aborted signal rejects with:

```txt
Transaction was aborted before execution.
```

A later abort rejects with:

```txt
Transaction was aborted.
```

Both use:

```txt
TX_ABORTED
```

## **33.3 No cancellation guarantee after sending**

The timeout or signal settles the caller-facing `exec()` race.

It does not prove that commands already submitted to Redis were cancelled. The chain marks the execution as failed and the lease dirty, then releases or destroys the lease.

Applications must treat an execution timeout or abort after submission as operationally ambiguous unless the underlying error proves otherwise.

---

# **34. `discard()`**

## **34.1 Signature**

```js
async discard()
```

Because transaction commands remain local until `exec()`, `discard()` does not send Redis `DISCARD` in this implementation.

It:

1. Rejects when the transaction has already executed.
2. Returns `'OK'` when already discarded.
3. Clears the local command queue.
4. Marks the chain discarded.
5. Waits for pending control commands.
6. Sends `UNWATCH` only when watched keys remain.
7. Releases the role lease.

## **34.2 Return**

| Condition         | Return                             |
| ----------------- | ---------------------------------- |
| No watched keys   | Local string `'OK'`                |
| Watched keys      | Underlying `UNWATCH` result        |
| Already discarded | Local string `'OK'`                |
| Already executed  | Rejects with `TX_ALREADY_EXECUTED` |

---

# **35. Retry, Reset, Clone, and Cleanup**

## **35.1 `retryOnAbort()`**

```js
await tx.retryOnAbort(
  retries,
  async (attemptTx, attempt) => {
    // Rebuild WATCH and queued commands for this attempt.
    return attemptTx.exec();
  },
);
```

The method:

* Uses the original chain on attempt `0`.
* Uses `clone().reset()` on later attempts.
* Stops when an executed transaction’s result is not `null`.
* Returns the last callback result after all attempts.

Because later chains are reset, the callback must re-add commands and WATCH state on every attempt.

## **35.2 `reset()`**

`reset()` clears local fields such as:

* Queued commands.
* Watched-key tracking.
* Key hints back to constructor defaults.
* Control-Promise list.
* Execution/discard/failure flags.
* Last result and error.
* Route key.

It does not itself send `UNWATCH` or explicitly release an already acquired lease.

Use `dispose()` when server-side WATCH state or a lease may exist.

## **35.3 `clone()`**

`clone()` copies:

* Queued command arrays.
* Watched-key list.
* Key hints.
* Local building/watching state.

It does not copy:

* The active lease.
* The execution client.
* Control Promises.
* Confirmed server-side WATCH state.

A cloned watched-key list is local metadata; cloning does not send a new `WATCH`.

## **35.4 `dispose()`**

```js
await tx.dispose();
```

When the chain has not executed or been discarded and it still tracks watched keys, `dispose()` attempts `UNWATCH`.

It then releases the role lease.

## **35.5 Async disposal**

The chain implements:

```js
tx[Symbol.asyncDispose]()
```

as an alias for awaited disposal.

---

# **36. Transaction Observation Events**

Transaction events are generated only when at least one of these options is enabled:

```txt
observable
observer
events
```

Adding a listener to `RedisCluster` alone does not bypass that initial option gate.

| Event                        | Payload additions                 | When it fires                 |
| ---------------------------- | --------------------------------- | ----------------------------- |
| `transaction:queued`         | Current command and key counts    | `command()` queues an item    |
| `transaction:exec:start`     | Command count, watch count, slots | Execution begins              |
| `transaction:exec:success`   | Duration and `aborted: false`     | `EXEC` returns non-null       |
| `transaction:exec:abort`     | Duration and `aborted: true`      | `EXEC` returns `null`         |
| `transaction:exec:error`     | Duration and error code           | Execution rejects             |
| `transaction:discard`        | Empty command/watch counts        | Discard succeeds              |
| `transaction:lease:acquired` | Lease ID and role                 | Transaction lease is acquired |
| `transaction:lease:released` | Lease ID and destruction flag     | Lease release succeeds        |
| `transaction:lease:error`    | Lease ID and error code           | Lease release fails           |

Every event payload is supplemented with:

```js
{
  id,
  transactionId,
  commandCount,
  watchedKeysCount,
  keySlots,
}
```

## **36.1 Delivery paths**

When enabled, events can be delivered to:

* `options.observer` function.
* A named callback on an observer object.
* Matching listeners on the `RedisCluster` instance.
* `options.events.dispatch()` with a `redis:` prefix.
* `options.events.emit()` with a `redis:` prefix.

Transaction observer and event-listener errors are caught and do not alter transaction execution.

This differs from several direct cluster events whose listener exceptions are not isolated.

---

# **37. Transaction Error Inventory**

| Error / Code                     | Trigger                                                        | Delivery                                                  |
| -------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------- |
| `TX_INVALID_COMMAND`             | Empty command, invalid helper input, or command-limit overflow | Synchronous chain-method throw or rejected async call     |
| `TX_WATCH_FAILED`                | `watch()` receives no usable keys                              | Synchronous throw                                         |
| `TX_CLUSTER_CROSS_SLOT`          | Known transaction keys span multiple slots                     | Synchronous `assertSameSlot()` throw or rejected `exec()` |
| `TX_ABORTED`                     | Signal is aborted before or during execution                   | Rejected `exec()` Promise                                 |
| `TX_TIMEOUT`                     | Local transaction timeout expires                              | Rejected `exec()` Promise                                 |
| `TX_EXEC_FAILED`                 | A non-TransactionChain error occurs during execution           | Rejected `exec()` Promise                                 |
| `TX_ALREADY_EXECUTED`            | Mutating, executing, or discarding an executed chain           | Throw or rejection according to caller                    |
| `TX_ALREADY_DISCARDED`           | Mutating or executing a discarded chain                        | Throw or rejection                                        |
| `TX_INVALID_STATE`               | Mutating while executing or after failure                      | Synchronous throw                                         |
| `TX_DISCARD_FAILED`              | `UNWATCH` or delegated discard cleanup fails                   | Rejected `discard()` Promise                              |
| `TX_LEASE_INVALID`               | Acquired lease has no usable client/resource                   | Rejected operation                                        |
| `TX_LEASE_ACQUIRE_FAILED`        | Transaction role acquisition fails                             | Rejected operation                                        |
| `TX_CLIENT_MISSING_SEND_COMMAND` | Supplied client lacks `sendCommand()`                          | Rejected execution/discard                                |

Underlying errors can also originate from:

* Cluster role acquisition.
* Per-node connection creation.
* Command encoding.
* Redis server replies.
* Connection loss.
* Role-pool timeout or abort.

---

# **38. Same-Slot Transaction Example**

## **Prerequisites**

* A reachable Redis Cluster.
* Keys using one hash tag or otherwise calculating to the same slot.
* Transaction roles enabled through the underlying node clients.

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

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

const balanceKey = 'account:{42}:balance';
const statusKey = 'account:{42}:status';

let tx;

try {
  await cluster.connect();

  tx = cluster.multi({
    keys: [
      balanceKey,
      statusKey,
    ],
  });

  tx
    .set(balanceKey, '100')
    .set(statusKey, 'active')
    .get(balanceKey)
    .get(statusKey);

  const result = await tx.exec({
    detailed: true,
    timeoutMs: 3_000,
  });

  console.log({
    ok: result.ok,
    aborted: result.aborted,
    results: result.results,
    slot: result.keySlots[0],
  });
} finally {
  await tx?.dispose();

  await cluster.close({
    drain: true,
  });
}
```

## **Behavior**

* Both keys use hash tag `{42}`.
* Local validation confirms one slot.
* The cluster acquires a transaction-role lease on that slot’s master.
* `MULTI`, all four commands, and `EXEC` use the leased execution client.
* Detailed mode exposes the intermediate and final reply groups.
* Cleanup releases any remaining transaction resources.

---

# **39. Optimistic WATCH Example**

```js
import { createCluster } from 'rawnode-redis/cluster';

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

const key = 'claim:{42}:owner';

async function attemptClaim(owner) {
  const tx = cluster.multi({
    keys: [key],
  });

  try {
    await tx.watchNow(key);

    tx.set(
      key,
      owner,
      'NX',
    );

    return await tx.exec();
  } finally {
    await tx.dispose();
  }
}

try {
  await cluster.connect();

  let result = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    result = await attemptClaim(`worker-${attempt}`);

    if (result !== null) {
      break;
    }
  }

  console.log({
    abortedByWatch: result === null,
    result,
  });
} finally {
  await cluster.close({
    drain: true,
  });
}
```

⚠️ The meaning of a `null` `EXEC` result and the effects of `SET ... NX` are external Redis behavior.

The retry loop is application-controlled; `RedisCluster` does not automatically replay the transaction.

---

# **40. Pipeline Versus Transaction Decision Table**

| Requirement                                                  | Use                                                 |
| ------------------------------------------------------------ | --------------------------------------------------- |
| One ordinary routed command                                  | Generated method or `sendCommand()`                 |
| Several independent commands                                 | `pipeline()`                                        |
| Commands may target several cluster nodes                    | `pipeline()`                                        |
| Preserve result order across node groups                     | `pipeline()`                                        |
| Need automatic MOVED/ASK handling for each call              | Separate generated methods or `sendCommand()` calls |
| Need one connection-affine `MULTI`/`EXEC` sequence           | `multi()` / `transaction()` / `tx()`                |
| Need optimistic locking with `WATCH`                         | `TransactionChain`                                  |
| Need atomic execution across different slots                 | ❌ Not implemented                                   |
| Need rollback after one queued command fails                 | ❌ Not implemented                                   |
| Need cross-slot MGET/DEL decomposition                       | Cross-slot helpers documented separately            |
| Need explicit cluster route options on a convenience command | `commandRaw()` or `sendCommand()`                   |

---

# **41. Performance Characteristics**

## **41.1 Pipeline grouping**

For `N` commands, the cluster performs one routing pass over the command array.

It allocates:

* One endpoint-group `Map`.
* One group command array per selected endpoint.
* One index array per selected endpoint.
* One final result array of length `N`.

## **41.2 Endpoint concurrency**

If the pipeline resolves to `G` endpoint groups:

```txt
G registry acquisitions and node pipeline calls
```

can progress concurrently through `Promise.all()`.

Commands within one endpoint group remain in that group’s input order.

## **41.3 No cluster-level command retry overhead**

The pipeline avoids the per-command `_executeRouted()` redirect loop, but this also means pipeline items do not receive cluster MOVED/ASK recovery.

## **41.4 Builder allocation**

The builder allocates:

* One mutable command array.
* One target object.
* One Proxy.

Dynamic command properties create closures when accessed.

## **41.5 Generated methods**

Generated command methods are installed once at module evaluation. Ordinary generated calls directly invoke a prototype function rather than creating a per-call command Proxy.

## **41.6 Transaction allocation**

Each transaction creates:

* One process-local ID.
* One command array.
* Key and control-Promise arrays.
* One Proxy.
* Optional timeout and abort resources.
* An optional transaction-role lease.

Slot validation calculates the slot for every unique known transaction key.

> No benchmark result is established by this module. Measure topology-refresh cost, routed-command latency, redirect frequency, replica-read behavior, pipeline fan-out, node-connection pressure, allocations, and event-loop delay in the deployment environment.

---

# **42. Confirmed Limitations**

| Limitation                                              | Source-grounded behavior                                               |
| ------------------------------------------------------- | ---------------------------------------------------------------------- |
| Pipeline builder must be awaited                        | `RedisCluster.pipeline()` is async even in builder mode                |
| Pipeline grouping is endpoint-based                     | Several slots can share one endpoint group                             |
| No per-command pipeline options                         | One options object applies to every command                            |
| No pipeline route override                              | `routeBy` and `routeKey` are not read by the grouping loop             |
| No cluster pipeline redirection recovery                | Pipeline items bypass `_executeRouted()`                               |
| No pipeline transient retry loop                        | TRYAGAIN/CLUSTERDOWN/LOADING/READONLY are not retried here             |
| One group failure rejects all results                   | Successful results from other groups are not returned                  |
| Cross-node partial effects are possible                 | Other groups are not cancelled or rolled back                          |
| Pipeline is not atomic                                  | No `MULTI` or `EXEC` is sent by `pipeline()`                           |
| Blocking pipeline commands are not auto-isolated        | The standalone pipeline path bypasses ordinary blocking-role selection |
| Cluster pipeline `detailed` mode is incompatible        | Detailed standalone objects are not reconstructed                      |
| Empty direct pipeline can connect                       | Readiness is checked before the empty-list return                      |
| Pipeline success metric is coarse                       | It counts successful calls, not commands or endpoint groups            |
| Generated methods do not accept send options generally  | Use `commandRaw()` or `sendCommand()`                                  |
| Generated multi-key methods remain same-slot commands   | They do not automatically scatter across nodes                         |
| Builder dynamic methods are raw                         | Special generated `SET`/`HSET` normalization does not apply            |
| `scanIterator()` is not cluster-wide                    | It can rotate masters between pages                                    |
| Keyed scan iterators are not replica-pinned             | Replica-oriented policy can select different replicas                  |
| Cluster transaction aliases have no handler overload    | All three return `TransactionChain`                                    |
| Transaction keys must share one slot by default         | Cross-slot validation rejects locally                                  |
| Transaction key extraction is independent               | It does not use the shared keyspec module                              |
| Default transaction extraction falls back to argument 1 | Explicit key hints may be required                                     |
| `watch()` starts before full `exec()` validation        | Cross-slot WATCH keys can fail during the immediate control request    |
| Transaction isolation can be disabled                   | Connection affinity is then not established by the coordinator         |
| Transaction timeout does not prove cancellation         | Submitted Redis commands may still have progressed                     |
| No automatic transaction MOVED/ASK replay               | Active transactions are not rerouted and reconstructed                 |
| No automatic optimistic retry                           | Applications control retry behavior                                    |
| `discard()` does not send Redis `DISCARD`               | Commands remain local until `exec()`                                   |
| `reset()` is local state reset                          | It does not itself send `UNWATCH` or release a lease                   |
| `clone()` does not clone server WATCH state             | Watched-key arrays are copied only as local metadata                   |
| No SQL-style rollback                                   | Redis transaction execution is not reversed by this module             |
| No cross-slot transaction                               | One transaction role lease targets one selected master                 |

---

# **43. Chapter Summary**

Generated methods, pipelines, and transactions serve three different execution models:

```txt
Generated command method
  └─ one normal routed command
     with MOVED / ASK / transient handling

Cluster pipeline
  ├─ route every command before execution
  ├─ group by selected endpoint
  ├─ run endpoint groups concurrently
  └─ reconstruct results in original order

TransactionChain
  ├─ collect commands locally
  ├─ send WATCH immediately when requested
  ├─ validate one cluster slot
  ├─ acquire one transaction-role lease
  ├─ send MULTI → commands → EXEC
  └─ release or destroy the lease
```

The defining rules are:

* `pipeline()` is async in both direct and builder modes.
* Builder mode returns a non-thenable Proxy only after awaiting `cluster.pipeline()`.
* Direct pipelines group by selected endpoint rather than by slot.
* Endpoint groups execute concurrently, while results are restored to original indexes.
* One group failure rejects the overall pipeline without rolling back other groups.
* Pipeline items do not use the cluster command redirection/retry loop.
* `detailed: true` is not compatible with the current cluster reconstruction code.
* 180 generated runtime methods are installed when their names are not already present.
* Most generated methods are direct `sendCommand()` wrappers.
* `commandRaw()` is the generated helper that accepts command-execution options.
* Generated multi-key commands still require normal same-slot routing.
* The generated cluster-wide `scanIterator()` is not pinned to one master.
* `multi()`, `transaction()`, and `tx()` all return a `TransactionChain`; the cluster aliases do not accept callback handlers.
* Transactions validate one cluster slot by default.
* Default transaction isolation acquires a master-routed `transaction` role lease.
* `WATCH`, `MULTI`, queued commands, and `EXEC` reuse that leased execution client.
* An `EXEC` result of `null` is exposed as an optimistic abort, not automatically retried.
* Transaction timeout or abort does not establish that already submitted Redis commands were cancelled.
* Neither pipelines nor transactions provide cross-node rollback.

Reply: “Begin Chapter 9” to continue.
