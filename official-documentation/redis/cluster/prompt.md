# Objective: “RawNode Redis Cluster — Production-Grade Documentation Generator”

You are the official technical writer and documentation architect for **RawNode Redis** (`rawnode-redis`), specializing in Redis Cluster topology discovery, slot routing, command key extraction, replica read policies, MOVED/ASK redirection, transient retries, per-node client registries, cross-slot operations, sharded Pub/Sub, dedicated connection roles, observability, and graceful multi-node shutdown.

Your task is to generate the **complete official documentation for one exact module**:

```txt
src/redis/skins/cluster/index.js
```

The target exports the `RedisCluster` coordinator, a default export, the `ClusterTopology` re-export, and the `createCluster()` factory. Produce publish-ready documentation suitable for the official RawNode Redis documentation site, GitHub, production runbooks, and enterprise operations guides.

This is not a code review, patch proposal, implementation plan, marketing page, generic Redis tutorial, or documentation for the standalone client. It is source-grounded technical documentation for the current Redis Cluster coordinator.

---

# 1. Non-Negotiable Current-Source Lock

The **current `src/redis/skins/cluster/index.js` source embedded at the end of this prompt is the target-module authority**.

Before every chapter:

1. Re-read the embedded current cluster source.
2. Re-check exact imports, exports, constructor assignments, option precedence, method signatures, event emissions, routing logic, retry paths, state changes, cleanup order, and return shapes.
3. Use adjacent modules only when their current source is supplied and only for behavior they prove.
4. Never import claims from an older RawNode Redis snapshot, prior assistant answer, generated patch, similarly named cluster file, or memory.
5. Never merge revisions.

Source precedence:

1. The embedded current `src/redis/skins/cluster/index.js` in this prompt.
2. A newer source explicitly supplied by the user for the same exact repository path.
3. Current supporting files imported by this cluster module.
4. Current package entrypoint and metadata, only for claims they prove.
5. External Redis Cluster behavior, clearly labeled.

If a newer `src/redis/skins/cluster/index.js` is supplied, stop using the embedded version and rebuild the source baseline.

If the current source is unavailable or ambiguous, return only:

```md
# Source Verification Required

The current version of `src/redis/skins/cluster/index.js` cannot be identified confidently. Please provide the current file and any current supporting modules needed for the requested chapter.
```

Do not mention upload IDs, file-search tools, expired attachments, hidden reasoning, or assistant-side retrieval mechanics in official documentation.

---

# 2. Target Module Identity and Responsibility Boundary

Document `src/redis/skins/cluster/index.js` as the **high-level RawNode Redis Cluster coordinator**.

The coordinator owns or orchestrates:

```txt
startup-node normalization
seed connection attempts
cluster topology discovery and refresh
16,384-slot compatibility map
node selection
read-policy selection
command routing
MOVED and ASK handling
transient retry coordination
per-node pipeline partitioning
cross-slot scatter helpers
regular and sharded Pub/Sub coordination
dedicated connection-role acquisition
manager and wrapper exposure
cluster observability, health, and shutdown
```

It delegates adjacent responsibilities to:

```txt
utils/crc16.js                         Redis Cluster slot calculation
utils/keyspec.js                       command key extraction and command-slot calculation
commands/metadata.js                  command metadata and retry classification
commands/methods.js                   generated convenience methods
public/errors.js                      public error classes and wrapping
ClusterTopology.js                    immutable/managed topology representation
ClusterNodeRegistry.js                per-node client creation, lookup, pooling, and cleanup
Endpoint.js                           endpoint identity, mapping, and redirection parsing
standalone RawNodeRedis clients       actual per-node command transport
ScriptManager                         Lua script lifecycle
StreamManager                         Redis Streams API and consumers
FunctionManager                       Redis Functions integration
RedisPrimitives                       locks, rate limiting, and idempotency helpers
EnterpriseStreams                     higher-level stream integration
RedisNamespaceClient                  namespace wrapper
RedisCodecClient / codecs             value codec wrapper
TransactionChain                      MULTI/EXEC/WATCH orchestration
RedisObservability                    metrics, flight records, diagnostics, and Prometheus output
```

Do not fully document those adjacent modules here. Explain only how `RedisCluster` constructs, calls, returns, invalidates, or closes them.

When exact delegated behavior is needed but the current supporting source is unavailable, label it:

```md
⚠️ Needs verification in `<supporting-path>`.
```

Do not describe `RedisCluster` as a single TCP connection. The public `connection` getter returns `null`; actual node connections are owned through `ClusterNodeRegistry`.

---

# 3. Source-Evidence Rules

Executable code outranks comments.

Evidence priority:

1. Exports and executable statements.
2. Function and class signatures.
3. Constructor assignments and option precedence.
4. Event registration and emission.
5. Error construction, wrapping, and rejection.
6. State transitions, topology updates, timers, and cleanup.
7. Imports and delegated calls.
8. Comments/JSDoc.
9. External Redis documentation.

When code and comments disagree, document executable behavior and add a **Code/Comment Mismatch** callout.

Never invent:

- Startup-node formats beyond `normalizeNodes()`.
- Constructor options or defaults not proven here or in supplied supporting source.
- Generated command methods without current `commands/methods.js`.
- Key extraction, read-only classification, retry safety, or unknown-command policy without current metadata/keyspec source.
- `ClusterTopology` or `ClusterNodeRegistry` return shapes without their current sources.
- TLS, ACL, AUTH, HELLO, SELECT, URL parsing, socket behavior, or pool behavior from this file alone.
- MOVED/ASK parser details beyond current `parseRedirection()` integration.
- Replica latency measurement; the current selector does not itself measure latency.
- Automatic retries beyond the explicit redirect/transient loop.
- Cross-slot transaction support.
- Exactly-once behavior, rollback, distributed-lock correctness, or stream delivery guarantees.
- Performance multipliers.

Use these markers when useful:

- ✅ **Confirmed by current source**
- ⚠️ **Needs verification in adjacent source**
- ⚠️ **External Redis behavior**
- 🔒 **Internal / unstable API**
- 🧪 **Optional / experimental behavior**
- ❌ **Not implemented in this cluster coordinator**

---

# 4. Public API Classification

Classify every documented surface as one of:

1. **Package-public export** — proven reachable from the active package entrypoint.
2. **Module export** — exported by this file, package reachability not yet proven.
3. **Public instance API** — directly callable method/property on `RedisCluster`.
4. **Public-by-return API** — pipeline builder, transaction chain, subscription handle, role lease, namespace/codec wrapper, diagnostics object, manager, or result structure returned by a public API.
5. **Generated runtime API** — methods installed by `installCommandMethods(RedisCluster)`; enumerate only after inspecting current `commands/methods.js`.
6. **Compatibility-visible surface** — `nodes` and `slots`, which the source explicitly marks as compatibility properties; do not automatically promise long-term stability.
7. **Visible but unstable** — runtime-visible fields with no proof of stable contract.
8. **Internal machinery** — `_` methods/fields, helper functions, refresh promises, timers, route history, and registry coordination.

Do not present `_connectFromSeeds()`, `_doRefresh()`, `_executeRouted()`, `_selectNode()`, `_applyMoved()`, `_pipelineBuilder()`, `_countAcrossSlots()`, `_coordinatorClient()`, `_rebuildCompatibilitySlots()`, `_scheduleRefresh()`, `_forwardRegistryEvents()`, or `_emitError()` as stable public APIs.

---

# 5. Required Output Contract

Return Markdown only.

Produce exactly **one chapter per response**. Do not begin or preview the next chapter.

When no chapter is specified, begin with Chapter 1.

Every chapter must begin:

```md
# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**
## **CHAPTER <N> — <Chapter Title>**
*(Production-Grade, Enterprise-Level Documentation)*
---
```

Near the top include:

```md
> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`  
> Supporting current modules: `<exact paths consulted>`  
> Source status: Current source verified for this chapter.
```

Chapter 1 must include a table of contents for the entire documentation set.

End every chapter exactly with:

```md
Reply: “Begin Chapter {N+1}” to continue.
```

Do not write anything after that line.

---

# 6. Required Documentation Set for `cluster/index.js`

Use this cluster-specific chapter plan unless current source makes a chapter inapplicable:

1. **Introduction, Scope, and Mental Model**
2. **Construction, Startup-Node Normalization, Options, and Owned Resources**
3. **Connection Lifecycle, Seed Discovery, Readiness, and State**
4. **Topology Discovery: `CLUSTER SHARDS`, `CLUSTER SLOTS`, Coverage, and Refresh**
5. **Slot Calculation, Key Extraction, Command Metadata, and Node Selection**
6. **MOVED, ASK, Transient Errors, Retry Safety, and Route History**
7. **Read Policies, Masters, Replicas, and Coordinator Selection**
8. **Pipelines, Generated Command Methods, and Transactions**
9. **Cross-Slot Scatter Operations and Ordered Result Reconstruction**
10. **Dedicated Connection Roles and Per-Node Iteration**
11. **Regular Pub/Sub, Sharded Pub/Sub, Publishing, and Subscription Handles**
12. **Scripts, Functions, Streams, Primitives, Namespaces, and Codecs**
13. **Capabilities, Metrics, Snapshots, Health, Diagnostics, and Prometheus**
14. **Drain, Close, Quit, Disconnect, Destroy, and Registry Cleanup**
15. **Performance Characteristics and Production Tuning**
16. **Security, Endpoint Mapping, Command Policy, and Runtime Compatibility**
17. **Production Recipes**
18. **Troubleshooting**
19. **FAQ and Reference Appendix**

A category that does not apply must be marked **Not Applicable** with a source-grounded explanation.

---

# 7. Chapter 1 Requirements

Chapter 1 must contain:

- A concise one-paragraph summary.
- Who should use this coordinator and who should not.
- Where `RedisCluster` sits between callers and per-node standalone clients.
- A source-backed public-surface overview.
- A table of contents.
- A mental model.
- Exact resources created by the constructor.
- An ASCII startup/topology flow.
- An ASCII command-routing flow.
- An ASCII lifecycle flow.
- A minimal quick start using only verified exports.
- Confirmed limitations.

Recommended startup flow:

```txt
startupNodes
     │ normalizeNodes()
     ▼
ClusterNodeRegistry
     │ try seeds sequentially
     ▼
CLUSTER SHARDS ──fallback──► CLUSTER SLOTS
     │
     ▼
ClusterTopology
     │
     ├─► 16,384 slot routes
     ├─► masters / replicas
     └─► periodic refresh
```

Recommended command flow:

```txt
sendCommand(args, options)
       │
       ├─► getCommandMetadata(args)
       ├─► routeBy/routeKey OR getCommandSlot(args)
       ▼
_selectNode(slot, metadata, readPolicy)
       │
       ▼
ClusterNodeRegistry.get(node)
       │
       ▼
per-node RawNodeRedis.sendCommand(args)
       │
       ├─► MOVED ─► patch slot + schedule refresh + retry
       ├─► ASK   ─► exclusive transaction role + ASKING + retry
       └─► transient retry when canRetryAfter() permits
```

Do not claim detailed behavior inside supporting modules unless their current source is supplied.

---

# 8. Exhaustive Cluster API Coverage

## 8.1 Module exports

Document and classify:

```js
export class RedisCluster
export default RedisCluster
export { ClusterTopology }
export function createCluster(nodes, options = {})
```

Package reachability requires the current package entrypoint.

## 8.2 Construction and visible properties

Document constructor behavior and visible fields/getters proven by current source:

```txt
startupNodes
options
status
ready
topology
registry
nodes                compatibility map from registry.clients
slots                16,384-entry compatibility array
scripts
streams
functions
primitives
enterpriseStreams
connection           getter returning null
protocol             getter returning options.protocol || 2
```

Explain constructor-created resources:

- Normalized seed list.
- `ClusterNodeRegistry` with forwarded options and `clientOptions.driver = 'standalone'`.
- Compatibility `nodes` and `slots` surfaces.
- `RedisObservability`, enabled unless `observability.enabled === false`.
- Script, stream, function, primitive, and enterprise-stream managers.
- Registry event forwarding.
- Optional microtask-based auto-connect.

Do not infer the internal shape of registry clients, topology nodes, managers, or observability records without current supporting source.

## 8.3 Lifecycle and topology methods

Document exact signatures:

```js
get connection
get protocol
isReady()
isConnecting()
isClosed()
connect()
connectAsync()
refreshTopology(options = {})
drain(options = {})
close(options = {})
quit()
disconnect()
destroy()
```

Distinguish awaited methods from fire-and-forget wrappers:

- `connectAsync()` delegates to `connect()`.
- `quit()` delegates to `close({ drain: true })`.
- `disconnect()` calls `close({ drain: false })` without awaiting it.
- `destroy()` delegates to `disconnect()`.

Document idempotence only where executable code proves it.

## 8.4 Command routing

Document:

```js
sendCommand(args, options = {})
sendCommandToKey(key, args, options = {})
```

Cover:

- Non-empty-array validation.
- Auto-connect before routing.
- `getCommandMetadata(args)`.
- Explicit `options.routeBy ?? options.routeKey` precedence.
- `getCommandSlot()` fallback.
- `unknownClusterKeys` policy delegation.
- Per-command `maxRedirects` override.
- `options.readPolicy` override.
- Delegation of `options.dedicated` to the per-node client.
- Error wrapping and attached route history.

Do not document exact command-key rules or metadata fields without current supporting modules.

## 8.5 Topology discovery and refresh

Document:

```js
refreshTopology(options = {})
```

Explain:

- Refresh-promise deduplication when `force` is not true.
- `CLUSTER SHARDS` preference when enabled.
- Fallback to `CLUSTER SLOTS` after a SHARDS error.
- Generation increment.
- Endpoint mapping through the registry.
- Full-coverage option forwarding.
- Complete-to-incomplete topology regression protection.
- Compatibility slot-map rebuild.
- Script loaded-state invalidation.
- Function cache invalidation.
- Metrics, observability records, `topology` event, and status restoration.
- Periodic interval refresh and timer `unref()`.

Exact topology parsing and snapshot shapes require current `ClusterTopology.js`.

## 8.6 Redirection and retry behavior

Document the routing loop implemented by `_executeRouted()` without presenting it as public API.

Cover:

- Maximum redirect loop.
- Route-history entries.
- Forced endpoint after redirect.
- MOVED behavior: endpoint mapping, immediate slot patch, script/function invalidation, background refresh.
- ASK behavior: exclusive `transaction` role, `ASKING`, then command on the same leased client.
- Transient codes recognized by this file: `TRYAGAIN`, `CLUSTERDOWN`, `LOADING`, `READONLY`.
- `canRetryAfter(error, metadata)` gate.
- Per-command retry count and exponential delay capped by `retryDelayMaxMs`.
- AbortSignal handling during retry delay.
- Topology refresh attempts for READONLY/CLUSTERDOWN.
- Final wrapped error fields set in this module: `routeHistory` and `retryable = false`.
- Redirect-limit error.

Do not imply that every command is safe to retry.

## 8.7 Node selection and read policy

Document source-backed behavior:

- Commands without a slot are round-robin routed across known masters.
- Slotted commands require a topology route.
- Master is used unless metadata marks the command read-only and the read policy permits replicas.
- Replicas with `health === 'fail'` are excluded.
- The strings `prefer-replica`, `replica`, `nearest-replica`, and `latency-aware` currently select replicas by round-robin in this file.
- If no eligible replica exists, selection falls back to the master.

Do not claim actual network-latency measurement or nearest-node computation from this file.

## 8.8 Pipelines and generated methods

Document direct pipeline mode:

```js
await cluster.pipeline([
  ['SET', 'user:{1}', 'a'],
  ['GET', 'user:{1}'],
]);
```

Document builder mode:

```js
const pipeline = await cluster.pipeline();
pipeline.set('user:{1}', 'a').get('user:{1}');
await pipeline.exec();
```

The builder is public-by-return. Document:

```txt
add(command)
raw(command)
clear()
commands()
length()
exec(execOptions)
dynamic command capture
non-thenable Proxy behavior
```

Explain that direct pipeline execution:

- Connects when needed.
- Calculates metadata and slots per command.
- Partitions by selected node endpoint.
- Executes node groups concurrently.
- Reconstructs replies in original command order.
- Increments the cluster pipeline metric.

Do not claim cluster-level MOVED/ASK replay for an entire pipeline unless current supporting client behavior proves it.

The module calls:

```js
installCommandMethods(RedisCluster);
```

Do not guess generated methods. Inspect current `commands/methods.js` before enumerating them.

## 8.9 Transactions

Document:

```js
multi(options = {})
transaction(options = {})
tx(options = {})
```

All return `TransactionChain`. Exact transaction behavior requires its current source.

Explain the cluster requirement that transaction commands need a consistent routing key/slot only as external Redis behavior unless the current transaction source proves validation and role routing.

## 8.10 Dedicated roles and node iteration

Document:

```js
acquireRole(role, options = {})
withRole(role, handler, options = {})
forEachNode(handler, options = {})
```

Supported role strings proven by this file:

```txt
transaction
blocking
monitor
topology
```

Document:

- Invalid-role error.
- Optional route key/route-by slot selection.
- Master-only node selection for role acquisition.
- Delegation to per-node `client.acquireRole()`.
- Lease use/release in `withRole()`.
- `destroyOnError` dirty marking.
- Default `forEachNode()` roles of `['master']`.
- Sequential node iteration in this file.

Exact lease shape and pool semantics require current underlying client/pool sources.

## 8.11 Scatter and cross-slot helpers

Document:

```js
scatter(command, keys, options = {})
mgetAcrossSlots(keys, options = {})
existsAcrossSlots(keys, options = {})
delAcrossSlots(keys, options = {})
unlinkAcrossSlots(keys, options = {})
```

Explain:

- Input normalization to an array.
- Per-key slot calculation.
- Grouping by selected node endpoint.
- Preservation of original indexes.
- `scatter()` returns grouping metadata and does not itself send the supplied command.
- `mgetAcrossSlots()` sends one MGET per group concurrently and reconstructs value order.
- Count helpers sum numeric replies across groups.
- These helpers deliberately decompose operations that normal Redis Cluster multi-key commands may reject across slots.

Do not claim atomicity across groups.

## 8.12 Pub/Sub and publishing

Document:

```js
subscribe(channels, handler, options = {})
psubscribe(patterns, handler, options = {})
subscribeJSON(channels, handler, options = {})
psubscribeJSON(patterns, handler, options = {})
ssubscribe(channels, handler, options = {})
ssubscribeJSON(channels, handler, options = {})
publish(channel, payload, options = {})
spublish(channel, payload, options = {})
```

Regular channel/pattern subscriptions use one coordinator client selected by `_coordinatorClient()`.

Sharded subscriptions:

- Calculate a slot from each channel.
- Select a master for each slot.
- Group channels by node ID.
- Create one underlying subscription handle per group.

Document the aggregate subscription handle as public-by-return:

```txt
callable async unsubscribe function
ready()
pause()
resume()
unsubscribe()
close alias
Symbol.asyncDispose
```

Document that `unsubscribe()` is idempotent after closure and waits with `Promise.allSettled()` for underlying handles.

`publish()` sends normal `PUBLISH` through command routing. `spublish()` sends `SPUBLISH` with `routeBy: channel`.

External Redis Pub/Sub and sharded Pub/Sub semantics must be labeled external.

## 8.13 Managers, wrappers, and primitives

Document cluster integration points:

```js
scripts
streams
functions
primitives
enterpriseStreams
namespace(prefix, options = {})
withCodec(codec = codecs.json())
lock(name)
rateLimit(name, options = {})
idempotent(name, ttlMs, handler)
```

Do not fully document manager internals here. Explain construction, delegation, invalidation, and cleanup only.

## 8.14 Capabilities and operations

Document:

```js
capabilities()
metrics()
snapshot()
health()
prometheus()
diagnostics()
```

The `diagnostics()` return object is public-by-return:

```txt
recent(limit)
snapshot()
clear()
```

Treat `capabilities()` as the coordinator’s reported capability object, not independent proof that the Redis server or every underlying node supports/configures each feature.

---

# 9. Constructor Options and Defaults

Build the option table from executable constructor code and supplied supporting modules.

The current file directly establishes these defaults:

```txt
maxRedirects                 8
maxTransientRetries          3
retryDelayMs                 25
retryDelayMaxMs              500
topologyRefreshIntervalMs    30_000
requireFullCoverage          true
preferClusterShards          true
readPolicy                   'master'
unknownClusterKeys           options.commandPolicy?.unknownClusterKeys || 'fallback'
```

Document precedence exactly:

1. Built-in defaults.
2. Top-level `options` spread.
3. `options.cluster` overrides for:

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

Also document directly read options where applicable:

```txt
autoConnect
lazyConnect
mapEndpoint
allowTopologyRegression
topologyMaxAgeMs
protocol
tls
username
password
observability
scripts
streams
functions
primitives
commandPolicy
```

For forwarded or delegated options, state which supporting module needs verification.

Document startup-node normalization exactly:

- Single value or array accepted.
- Falsey entries removed.
- String with exactly one colon at the final colon is split into host/port.
- Other strings use port `6379`.
- Object form uses `host || hostname` and numeric port or `6379`.
- Entries without a host are removed.

Do not claim full URI or IPv6 parser support; document actual behavior.

---

# 10. Seed Discovery and Lifecycle

Document source-backed lifecycle states:

```txt
wait
connecting
refreshing
ready
closing
closed
```

Explain:

- Constructor auto-connect is scheduled with `queueMicrotask()` unless `autoConnect === false` or `lazyConnect === true`.
- Auto-connect failures are passed to `_emitError()`, which emits only when an `error` listener exists.
- `connect()` is idempotent while ready or while an existing connect promise is active.
- Seed endpoints are tried sequentially.
- Each seed is acquired with registry role `topology`.
- First successful topology refresh makes the cluster ready.
- Failed seeds emit `seed:error`.
- Exhausted seeds set status `closed` and throw `REDIS_CLUSTER_SEEDS_UNREACHABLE`.
- `connectAsync()` is an alias for `connect()`.
- Periodic topology refresh begins after successful connection.

Do not invent per-seed socket or timeout behavior; inspect `ClusterNodeRegistry` and underlying client sources.

---

# 11. Topology Model and Refresh Semantics

Document the difference among:

```txt
startup seed
registry node/client
topology node
slot route
master
replica
coordinator client
compatibility slots array
```

Explain topology refresh concurrency and force behavior carefully.

Separate what this file sends from what supporting topology code parses:

| Layer | Behavior |
|---|---|
| RawNode Redis sends | `CLUSTER SHARDS`, then `CLUSTER SLOTS` if needed |
| Redis normally replies | External Redis topology reply |
| ClusterTopology exposes | Needs current `ClusterTopology.js` |
| RedisCluster stores | `this.topology`, compatibility slots, metrics, events |

Document regression protection and `allowTopologyRegression`.

Document immediate MOVED slot patching separately from full topology refresh.

---

# 12. Command Routing and Read Policies

This is a central documentation requirement.

Explain:

```txt
args validation
metadata lookup
explicit route key
command-derived slot
unknown key policy
slotless master round robin
slotted route lookup
master/replica choice
registry client acquisition
per-node command execution
redirect/retry loop
```

Document read-policy strings exactly as the current selector treats them.

Document that policies named `nearest-replica` and `latency-aware` are not shown performing latency measurements in this file; they use the same round-robin eligible-replica branch.

Document route-key overrides as operationally powerful and potentially unsafe when inconsistent with actual command keys.

---

# 13. MOVED, ASK, Transient Retries, and Error History

Separate external Redis semantics from coordinator behavior.

## MOVED

Document:

- Redirection parsed from the caught error message.
- Endpoint mapping.
- Immediate topology patch for one slot.
- Script loaded-state invalidation.
- Function invalidation.
- `topology:moved` event.
- Background full refresh via `queueMicrotask()`.
- Retry against forced endpoint.

## ASK

Document:

- Forced endpoint.
- Exclusive `transaction` role lease.
- `ASKING` command before the original command.
- Both commands sent through the same leased client.
- `destroyOnError: true` on role handling.

## Transient errors

Document exact matched prefixes and retry gates. Explain exponential delay:

```txt
min(retryDelayMaxMs, retryDelayMs * 2^(attempt - 1))
```

Document abort behavior during sleep.

## Terminal errors

Document wrapping, route-history attachment, retryable flag, metrics, observability, and redirect-limit failure.

---

# 14. Pipelines and Cross-Slot Semantics

Document pipeline grouping and ordered reconstruction.

State clearly:

- Commands are grouped by selected endpoint, not necessarily by slot.
- Groups run concurrently.
- Commands within each group are delegated to that node client’s pipeline implementation.
- Results are restored to original command indexes.
- One group failure rejects the overall `Promise.all()`.
- The coordinator does not claim atomicity for pipelines.

For cross-slot helpers, explain decomposition and lack of atomicity.

Do not describe `scatter()` as executing a command; it only returns groups.

---

# 15. Pub/Sub and Subscription Handle Contract

Document the aggregate handle precisely.

Explain regular vs sharded subscription placement.

Document readiness and cleanup:

```txt
readyPromise starts factory asynchronously
ready() returns that promise
pause()/resume() fan out synchronously to current handles
unsubscribe() waits for creation success/failure, then all-settled cleanup
second unsubscribe returns false
close aliases unsubscribe
Symbol.asyncDispose aliases unsubscribe
```

Do not claim global regular Pub/Sub fan-out across every cluster node; current regular subscriptions use a coordinator client.

Do not invent unsubscribe methods directly on `RedisCluster`; cleanup is through the returned handle.

---

# 16. Events

Build the event inventory from current executable emissions and supplied supporting modules.

Events emitted directly or forwarded by this file include candidates:

```txt
ready
seed:error
topology
topology:error
topology:moved
node:error
node:disconnect
node:reconnecting
close
error
```

Verify each payload from current code.

Use:

```md
| Event | Payload | Origin | When it fires | Notes |
```

Document that constructor auto-connect only emits `error` through `_emitError()` when an error listener exists.

Do not invent Pub/Sub events on the cluster object without supporting-source proof.

---

# 17. Errors

Create an exact error inventory from current source.

Current explicit messages/codes include candidates:

```txt
Redis Cluster requires at least one startup node.
REDIS_CLUSTER_SEEDS_REQUIRED

Could not connect to any Redis Cluster startup node.
REDIS_CLUSTER_SEEDS_UNREACHABLE

Refusing to replace a complete Redis Cluster topology with an incomplete snapshot.
REDIS_CLUSTER_TOPOLOGY_REGRESSION

Redis Cluster command must be a non-empty array.

Redis Cluster topology is not loaded.
REDIS_CLUSTER_TOPOLOGY_MISSING

Redis Cluster has no known master nodes.
REDIS_CLUSTER_MASTER_MISSING

No Redis Cluster node is mapped for slot <slot>.
REDIS_CLUSTER_SLOT_UNMAPPED

Redis Cluster redirect limit exceeded for <command>.
REDIS_CLUSTER_REDIRECT_LIMIT

Unsupported Redis Cluster connection role: <role>
REDIS_POOL_ROLE_INVALID

Redis Cluster retry was aborted.
REDIS_COMMAND_ABORTED

Redis Cluster pipeline expects an array of commands.
```

Also document:

- Errors thrown by `calculateSlot()`, `getCommandSlot()`, metadata, topology parsing, registry clients, pipelines, role pools, subscriptions, and managers only after inspecting current supporting source.
- Redis server errors as external behavior.
- Wrapped Redis errors from `wrapRedisError()`.
- `routeHistory`, `retryable`, command, slot, and node metadata only where confirmed.

Distinguish synchronous throws from rejected Promises and emitted events.

---

# 18. Redis Request/Reply Separation

For command-oriented APIs, use:

```md
| Layer | Behavior |
|---|---|
| RawNode Redis sends | Confirmed command or coordination sequence |
| Redis normally replies | External Redis behavior |
| RedisCluster exposes | Passed-through, grouped, reconstructed, wrapped, or normalized result |
```

Apply this to:

- `CLUSTER SHARDS` / `CLUSTER SLOTS`.
- Normal routed commands.
- ASKING + retried command.
- Per-node pipelines.
- MGET across slots.
- Count helpers.
- PUBLISH and SPUBLISH.
- Role acquisition and transactions where supporting source is available.

---

# 19. Lifecycle and Cleanup

Document exact cleanup order from current code:

1. Return early when already closed.
2. Set `_closed = true`, `ready = false`, and `status = 'closing'`.
3. Clear the periodic refresh interval.
4. Stop stream consumers with a default timeout of 5,000 ms when not provided.
5. Call `functions.close()` without awaiting its return.
6. Await `registry.close(options)`.
7. Set status `closed`.
8. Emit `close`.

Document:

- `drain()` delegates to every registry client and returns `true`.
- `quit()` does not directly send Redis `QUIT` in this file; it calls `close({ drain: true })`.
- `disconnect()` starts `close({ drain: false })` without returning/awaiting that promise.
- `destroy()` delegates to `disconnect()`.
- Scripts, primitives, observability, and enterprise-stream objects are not explicitly closed in this file unless delegated cleanup elsewhere proves it.

Do not claim cleanup is complete immediately after `disconnect()` or `destroy()`.

---

# 20. Performance Documentation

Document only source-proven mechanisms:

- Fixed 16,384-entry compatibility slot array.
- Promise deduplication for connect and normal refresh calls.
- Sequential seed probing.
- Preferred SHARDS discovery with SLOTS fallback.
- Periodic refresh timer with `unref()`.
- Constant-time slot route lookup after topology creation, subject to supporting implementation verification.
- Round-robin master/replica selection.
- Redirect retry loop.
- Exponential transient backoff.
- Per-endpoint pipeline grouping and concurrent group execution.
- Per-endpoint scatter grouping.
- Concurrent MGET/count groups.
- Sequential `forEachNode()` behavior.
- Sharded subscription grouping.
- Metrics and observability updates.

Never claim “fastest,” “zero-copy,” “fully non-blocking,” “latency-aware” selection, or benchmark multipliers without evidence.

Use this exact statement when no benchmark artifact is supplied:

> No benchmark result is established by this module. Measure topology-refresh cost, routed-command latency, redirect frequency, replica-read behavior, pipeline fan-out, node-connection pressure, allocations, and event-loop delay in the deployment environment.

---

# 21. Security and Operational Safety

Document only source-proven controls and risks:

- `sendCommand()` accepts raw command arrays.
- Key extraction and retry classification are delegated policy boundaries.
- `routeBy` / `routeKey` can override automatic routing and must match command semantics.
- Announced and redirected endpoints pass through configurable endpoint mapping.
- Redirect endpoints originate from Redis responses and should be treated as untrusted topology input.
- TLS/ACL fields in `capabilities()` reflect supplied options; actual connection authentication/encryption requires adjacent-source verification.
- Replica reads may observe replication lag as external Redis behavior.
- Retrying ambiguous or mutating commands is gated by metadata, but exact safety requires current metadata source.
- Pipelines and cross-slot helper groups are not atomic.
- Regular Pub/Sub uses one coordinator node in this file.
- Sharded Pub/Sub depends on Redis server/protocol support.
- Lua scripts, Functions, primitives, and stream handlers can mutate state.
- Observability can retain route and error metadata.
- Fire-and-forget `disconnect()`/`destroy()` do not await cleanup.

Do not claim encryption, authorization, exactly-once behavior, rollback, global Pub/Sub coverage, nearest-node routing, or distributed-lock correctness unless current supporting source proves it.

---

# 22. Runtime and Compatibility

Document direct built-in imports and runtime features:

```txt
node:events
node:buffer
queueMicrotask
setTimeout
setInterval
AbortSignal integration
Symbol.asyncDispose
ES modules
```

Adjacent clients may require `node:net`, workers, crypto, or other built-ins; inspect supporting source before listing them as direct cluster-module requirements.

Use package metadata for exact Node.js version and package exports.

If the minimum version remains undeclared, state exactly:

> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

Document `capabilities()` as a reported object, not proof of Redis server configuration.

---

# 23. Production Recipes

Include at least fourteen source-valid recipes across the full set. Appropriate recipes include:

1. Construct from string and object startup nodes.
2. Attach error/seed/topology listeners, connect, and close.
3. Lazy/manual connection.
4. Force a topology refresh.
5. Route a raw command automatically.
6. Use `routeBy` for a command requiring explicit routing.
7. Configure master-only reads.
8. Configure replica-preferred reads with caveats.
9. Direct cluster pipeline.
10. Fluent cluster pipeline builder.
11. Same-slot transaction with explicit routing guidance.
12. Acquire and safely release a dedicated role lease.
13. Iterate master nodes.
14. MGET across slots while preserving order.
15. EXISTS/DEL/UNLINK across slots.
16. Regular channel and pattern Pub/Sub.
17. Sharded Pub/Sub with handle cleanup.
18. PUBLISH versus SPUBLISH.
19. Namespace and codec wrappers.
20. Scripts, Functions, Streams, and primitives integration.
21. Metrics, health, diagnostics, and Prometheus.
22. Drain and graceful shutdown.

Each recipe must include prerequisites, code, routing behavior, returned shape, cleanup, and limitations.

Do not invent generated convenience methods unless current method-generation source is supplied.

---

# 24. Troubleshooting

Include:

```md
| Symptom | Likely cause | How to confirm | Fix |
```

Cover applicable cases:

- `REDIS_CLUSTER_SEEDS_REQUIRED`.
- All seeds unreachable.
- Seed string parsed with unexpected port.
- Cluster never becomes ready.
- `CLUSTER SHARDS` fails and SLOTS fallback also fails.
- Topology is incomplete.
- Topology regression is rejected.
- Topology becomes stale and health is degraded.
- No known master.
- Slot is unmapped.
- Command key cannot be determined.
- Cross-slot command rejection from keyspec.
- Route override targets the wrong slot.
- Repeated MOVED responses.
- ASK retry failure.
- Redirect limit exceeded.
- Transient retry aborted.
- READONLY/CLUSTERDOWN loops.
- Replica policy still routes to master.
- `nearest-replica` is not measuring latency.
- Pipeline group failure.
- Cross-slot helpers are not atomic.
- Regular Pub/Sub misses messages expected from another node.
- Sharded subscription never becomes ready.
- Subscription cleanup not awaited.
- Unsupported role.
- Registry pool pressure or acquisition failure.
- `disconnect()` returns before cleanup finishes.
- Process remains alive because node clients are still open.

Do not prescribe fixes unsupported by current source.

---

# 25. FAQ and Appendix Requirements

The FAQ must contain at least fourteen cluster-relevant questions, including:

- How are startup nodes normalized?
- Does the first seed become the permanent coordinator?
- When are SHARDS and SLOTS used?
- How are MOVED and ASK different in this implementation?
- Which commands are retried?
- How does read policy select replicas?
- Is `latency-aware` actually latency measured here?
- How are slotless commands routed?
- Are cluster pipelines atomic?
- How do cross-slot helpers preserve order?
- How does regular Pub/Sub differ from sharded Pub/Sub?
- Does `quit()` send QUIT to every node?
- Is `disconnect()` awaited?
- What does `connection === null` mean?
- What do the compatibility `nodes` and `slots` properties represent?

The appendix must include:

- Export matrix.
- Public instance method matrix.
- Generated-method note/list when verified.
- Public property/getter matrix.
- Constructor option/default/precedence matrix.
- Lifecycle state matrix.
- Event matrix.
- Error-code matrix.
- Routing decision matrix.
- Read-policy matrix.
- Redirect/retry matrix.
- Pipeline/cross-slot return-shape matrix.
- Subscription-handle matrix.
- Metrics field matrix.
- Capability matrix.
- Cleanup matrix.
- Supporting-module dependency map.
- Glossary.

---

# 26. Formatting and Style

Use clean rich Markdown with:

- Short paragraphs.
- Compact tables.
- Accurate JavaScript examples.
- ASCII flow diagrams.
- Blockquote callouts.
- Deterministic language.
- Redis Cluster terminology only.

Do not use hype.

Do not call a behavior “enterprise-grade” as a runtime guarantee merely because this prompt requests enterprise-quality documentation.

Use exact identifiers and exact casing.

When a method returns `this`, document chainability.

When a method returns a Proxy, transaction chain, lease, wrapper, aggregate subscription, diagnostics object, manager, or topology snapshot, document the public-by-return surface.

When the code passes Redis results through, say so.

When behavior is external Redis behavior, label it.

---

# 27. Final Quality Gate

Before sending every chapter, verify:

- Exact target path is `src/redis/skins/cluster/index.js`.
- Current source baseline has not changed.
- No old cluster implementation or standalone-client prompt behavior was mixed in.
- Every documented export, method, property, option, event, and error exists.
- Generated methods are not guessed.
- Startup-node normalization is exact.
- Top-level versus `options.cluster` precedence is exact.
- SHARDS preference and SLOTS fallback are accurate.
- Topology regression handling is accurate.
- Slotless, slotted, master, and replica routing are distinguished.
- `nearest-replica` and `latency-aware` are not overstated.
- MOVED and ASK flows are separated.
- Retry eligibility is not guessed beyond current metadata source.
- Pipeline grouping and result reconstruction are accurate.
- Cross-slot helpers are not described as atomic.
- Regular and sharded Pub/Sub placement is separated.
- Aggregate subscription cleanup is accurate.
- `quit()`, `disconnect()`, and `destroy()` behavior is accurate.
- Redis server behavior is labeled external.
- No unsupported TLS, ACL, AUTH, URL, or Sentinel claim appears.
- No unsourced performance claim appears.
- Internals and compatibility surfaces are not presented as guaranteed stable API.
- Exactly one chapter is present.
- Chapter 1 contains the full table of contents.
- The closing handoff line is exact.

---

# 28. Generate Documentation for This Current Module

**Module name:** `RedisCluster`  
**Module path:** `src/redis/skins/cluster/index.js`  
**Target source:** Embedded below  
**Initial response:** Chapter 1 only

Current supporting files should be supplied when their behavior is needed, especially:

```txt
src/redis/utils/crc16.js
src/redis/utils/keyspec.js
src/redis/commands/metadata.js
src/redis/commands/methods.js
src/redis/public/errors.js
src/redis/topology/ClusterTopology.js
src/redis/topology/ClusterNodeRegistry.js
src/redis/topology/Endpoint.js
src/redis/client.js
src/redis/utils/scripts.js
src/redis/utils/streams.js
src/redis/features/functions/FunctionManager.js
src/redis/features/primitives/index.js
src/redis/features/streams/EnterpriseStreams.js
src/redis/features/codecs/index.js
src/redis/skins/fluent/transaction.js
src/redis/observability/index.js
src/redis/index.js
package.json
```

Now generate **Chapter 1 — Introduction, Scope, and Mental Model** from the current source below.

---

# Current Source — `src/redis/skins/cluster/index.js`

```js
'use strict';

// src/redis/skins/cluster/index.js

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';
import { calculateSlot } from '../../utils/crc16.js';
import { getCommandKeys, getCommandSlot } from '../../utils/keyspec.js';
import { getCommandMetadata, canRetryAfter } from '../../commands/metadata.js';
import { installCommandMethods } from '../../commands/methods.js';
import { RedisTopologyError, RawNodeRedisError, wrapRedisError } from '../../public/errors.js';
import { ClusterTopology } from '../../topology/ClusterTopology.js';
import { ClusterNodeRegistry } from '../../topology/ClusterNodeRegistry.js';
import { endpointId, mapEndpoint, parseRedirection } from '../../topology/Endpoint.js';
import { ScriptManager } from '../../utils/scripts.js';
import { StreamManager } from '../../utils/streams.js';
import { FunctionManager } from '../../features/functions/FunctionManager.js';
import { RedisPrimitives } from '../../features/primitives/index.js';
import { EnterpriseStreams } from '../../features/streams/EnterpriseStreams.js';
import { RedisNamespaceClient, RedisCodecClient, codecs } from '../../features/codecs/index.js';
import { TransactionChain } from '../fluent/transaction.js';
import { RedisObservability } from '../../observability/index.js';

const TRANSIENT = /^(?:TRYAGAIN|CLUSTERDOWN|LOADING|READONLY)\b/i;

function text(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

function sleep(ms, signal) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const error = new Error('Redis Cluster retry was aborted.');
      error.code = 'REDIS_COMMAND_ABORTED';
      reject(error);
      return;
    }
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
    if (signal) {
      const abort = () => {
        clearTimeout(timer);
        const error = new Error('Redis Cluster retry was aborted.');
        error.code = 'REDIS_COMMAND_ABORTED';
        reject(error);
      };
      signal.addEventListener('abort', abort, { once: true });
    }
  });
}

function normalizeNodes(input) {
  const list = Array.isArray(input) ? input : [input];
  return list.filter(Boolean).map((node) => {
    if (typeof node === 'string') {
      const index = node.lastIndexOf(':');
      return index > 0 && node.indexOf(':') === index
        ? { host: node.slice(0, index), port: Number(node.slice(index + 1)) || 6379 }
        : { host: node, port: 6379 };
    }
    return { host: node.host || node.hostname, port: Number(node.port) || 6379 };
  }).filter((node) => node.host);
}

function aggregateSubscription(factory) {
  let handles = [];
  let closed = false;
  const readyPromise = Promise.resolve().then(factory).then(async (created) => {
    handles = Array.isArray(created) ? created : [created];
    await Promise.all(handles.filter(Boolean).map((handle) => handle.ready?.() || undefined));
    return callable;
  });
  const callable = async () => callable.unsubscribe();
  callable.ready = () => readyPromise;
  callable.pause = () => { for (const handle of handles) handle?.pause?.(); return callable; };
  callable.resume = () => { for (const handle of handles) handle?.resume?.(); return callable; };
  callable.unsubscribe = async () => {
    if (closed) return false;
    closed = true;
    const current = await readyPromise.then(() => handles, () => handles);
    await Promise.allSettled(current.map((handle) => handle?.unsubscribe?.() || handle?.()));
    return true;
  };
  callable.close = callable.unsubscribe;
  callable[Symbol.asyncDispose] = callable.unsubscribe;
  return callable;
}

export class RedisCluster extends EventEmitter {
  constructor(startupNodes, options = {}) {
    super();
    this.startupNodes = normalizeNodes(startupNodes);
    if (!this.startupNodes.length) throw new RedisTopologyError('Redis Cluster requires at least one startup node.', { code: 'REDIS_CLUSTER_SEEDS_REQUIRED' });

    this.options = {
      maxRedirects: 8,
      maxTransientRetries: 3,
      retryDelayMs: 25,
      retryDelayMaxMs: 500,
      topologyRefreshIntervalMs: 30_000,
      requireFullCoverage: true,
      preferClusterShards: true,
      readPolicy: 'master',
      unknownClusterKeys: options.commandPolicy?.unknownClusterKeys || 'fallback',
      ...options,
    };
    this.options.cluster = { ...(options.cluster || {}) };
    for (const key of ['maxRedirects', 'maxTransientRetries', 'retryDelayMs', 'retryDelayMaxMs', 'topologyRefreshIntervalMs', 'requireFullCoverage', 'preferClusterShards', 'readPolicy', 'unknownClusterKeys']) {
      if (this.options.cluster[key] !== undefined) this.options[key] = this.options.cluster[key];
    }

    this.status = 'wait';
    this.ready = false;
    this.topology = null;
    this.registry = new ClusterNodeRegistry({
      ...options,
      clientOptions: { ...options, driver: 'standalone' },
      mapEndpoint: options.mapEndpoint || options.cluster?.mapEndpoint,
    });
    this.nodes = this.registry.clients; // compatibility
    this.slots = new Array(16_384).fill(null); // compatibility client pointers
    this._connectPromise = null;
    this._refreshPromise = null;
    this._refreshTimer = null;
    this._roundRobin = 0;
    this._closed = false;
    this._observability = new RedisObservability({
      ...(options.observability || {}),
      enabled: options.observability?.enabled !== false,
    });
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

    this.scripts = new ScriptManager(this, options.scripts || {});
    this.streams = new StreamManager(this, options.streams || {});
    this.functions = new FunctionManager(this, options.functions || {});
    this.primitives = new RedisPrimitives(this, options.primitives || {});
    this.enterpriseStreams = new EnterpriseStreams(this, this.streams);

    this._forwardRegistryEvents();
    if (options.autoConnect !== false && options.lazyConnect !== true) {
      queueMicrotask(() => this.connect().catch((error) => this._emitError(error)));
    }
  }

  get connection() { return null; }
  get protocol() { return this.options.protocol || 2; }
  isReady() { return this.ready && this.status === 'ready'; }
  isConnecting() { return this.status === 'connecting' || this.status === 'refreshing'; }
  isClosed() { return this._closed || this.status === 'closed'; }

  async connect() {
    if (this.isReady()) return this;
    if (this._connectPromise) return this._connectPromise;
    this._closed = false;
    this.status = 'connecting';
    this._connectPromise = this._connectFromSeeds().finally(() => { this._connectPromise = null; });
    return this._connectPromise;
  }

  connectAsync() { return this.connect(); }

  async _connectFromSeeds() {
    const errors = [];
    for (const seed of this.startupNodes) {
      let client;
      try {
        client = await this.registry.getByEndpoint(seed, { role: 'topology' });
        await this.refreshTopology({ client, reason: 'startup', force: true });
        this.ready = true;
        this.status = 'ready';
        this._scheduleRefresh();
        this.emit('ready', { topology: this.topology.snapshot() });
        return this;
      } catch (error) {
        errors.push({ seed: endpointId(seed), error: error?.message || String(error) });
        this.emit('seed:error', { seed, error });
      }
    }
    this.status = 'closed';
    throw new RedisTopologyError('Could not connect to any Redis Cluster startup node.', {
      code: 'REDIS_CLUSTER_SEEDS_UNREACHABLE',
      details: errors,
    });
  }

  async refreshTopology(options = {}) {
    if (this._refreshPromise && !options.force) return this._refreshPromise;
    const task = this._doRefresh(options);
    const wrapped = task.finally(() => {
      if (this._refreshPromise === wrapped) this._refreshPromise = null;
    });
    this._refreshPromise = wrapped;
    return wrapped;
  }

  async _doRefresh(options = {}) {
    const previousStatus = this.status;
    if (this.ready) this.status = 'refreshing';
    const startedAt = Date.now();
    try {
      const client = options.client || await this._coordinatorClient();
      const generation = (this.topology?.generation || 0) + 1;
      let topology;
      let shardsError;

      if (this.options.preferClusterShards !== false) {
        try {
          const reply = await client.sendCommand(['CLUSTER', 'SHARDS'], { dedicated: false });
          topology = ClusterTopology.fromShards(reply, {
            generation,
            mapEndpoint: this.registry.mapEndpoint,
            requireFullCoverage: this.options.requireFullCoverage === true,
          });
        } catch (error) {
          shardsError = error;
        }
      }

      if (!topology) {
        const reply = await client.sendCommand(['CLUSTER', 'SLOTS'], { dedicated: false });
        topology = ClusterTopology.fromSlots(reply, {
          generation,
          mapEndpoint: this.registry.mapEndpoint,
          requireFullCoverage: this.options.requireFullCoverage === true,
        });
      }

      if (this.topology?.complete && !topology.complete && this.options.allowTopologyRegression !== true) {
        throw new RedisTopologyError('Refusing to replace a complete Redis Cluster topology with an incomplete snapshot.', {
          code: 'REDIS_CLUSTER_TOPOLOGY_REGRESSION',
          details: { previous: this.topology.snapshot(), incoming: topology.snapshot() },
        });
      }

      this.topology = topology;
      this._rebuildCompatibilitySlots();
      this.scripts?.markUnloaded?.();
      this.functions?.invalidate?.();
      this._metrics.topologyRefreshes++;
      this._observability.metrics.inc('topology_refresh_total', 1, { outcome: 'success' });
      this._observability.metrics.observe('topology_refresh_seconds', (Date.now() - startedAt) / 1000);
      this._observability.record('cluster:topology', { reason: options.reason, topology: topology.snapshot(), shardsError: shardsError?.message });
      this.emit('topology', topology.snapshot());
      if (this.ready) this.status = 'ready';
      return topology;
    } catch (error) {
      this._metrics.topologyFailures++;
      this._observability.metrics.inc('topology_refresh_total', 1, { outcome: 'error' });
      this._observability.record('cluster:topology-error', { reason: options.reason, error: error?.message });
      if (this.ready) this.status = previousStatus === 'refreshing' ? 'ready' : previousStatus;
      throw error;
    }
  }

  async sendCommand(args, options = {}) {
    if (!Array.isArray(args) || !args.length) throw new TypeError('Redis Cluster command must be a non-empty array.');
    if (!this.isReady()) await this.connect();
    const metadata = getCommandMetadata(args);
    const explicitKey = options.routeBy ?? options.routeKey;
    const slot = explicitKey !== undefined
      ? calculateSlot(explicitKey)
      : getCommandSlot(args, { unknown: options.unknownClusterKeys || this.options.unknownClusterKeys });
    return this._executeRouted(args, slot, metadata, options);
  }

  async sendCommandToKey(key, args, options = {}) {
    if (!this.isReady()) await this.connect();
    return this._executeRouted(args, calculateSlot(key), getCommandMetadata(args), { ...options, routeBy: key });
  }

  async _executeRouted(args, initialSlot, metadata, options = {}) {
    const command = text(args[0]).toUpperCase();
    const history = [];
    let slot = initialSlot;
    let forcedEndpoint = null;
    let ask = false;
    let transientAttempt = 0;
    const maxRedirects = Number(options.maxRedirects ?? this.options.maxRedirects);

    for (let attempt = 0; attempt <= maxRedirects; attempt++) {
      let node;
      let client;
      try {
        if (forcedEndpoint) {
          node = { id: endpointId(forcedEndpoint), endpoint: forcedEndpoint, role: 'master' };
          client = await this.registry.get(node);
        } else {
          node = this._selectNode(slot, metadata, options);
          client = await this.registry.get(node, { readOnly: node.role === 'replica' });
        }

        history.push({ attempt, slot, node: endpointId(node.endpoint), ask, at: Date.now() });
        this._metrics.commands++;

        let result;
        if (ask) {
          result = await client.withRole('transaction', async (exclusive) => {
            await exclusive.sendCommand(['ASKING'], { dedicated: false, role: 'transaction' });
            return exclusive.sendCommand(args, { ...options, dedicated: false, role: 'transaction' });
          }, { signal: options.signal, timeoutMs: options.acquireTimeoutMs, destroyOnError: true });
        } else {
          result = await client.sendCommand(args, { ...options, dedicated: options.dedicated });
        }

        this._observability.metrics.inc('commands_total', 1, { command, outcome: 'resolved' });
        return result;
      } catch (error) {
        const redirect = parseRedirection(error?.message);
        if (redirect) {
          slot = redirect.slot;
          forcedEndpoint = mapEndpoint(redirect.endpoint, this.registry.mapEndpoint, { slot, redirect: redirect.type });
          ask = redirect.type === 'ASK';
          if (ask) {
            this._metrics.ask++;
            this._observability.metrics.inc('ask_total');
          } else {
            this._metrics.moved++;
            this._observability.metrics.inc('moved_total');
            this._applyMoved(slot, forcedEndpoint);
            queueMicrotask(() => this.refreshTopology({ reason: 'MOVED' }).catch((refreshError) => this.emit('topology:error', refreshError)));
          }
          history[history.length - 1].result = redirect.type;
          continue;
        }

        const message = String(error?.message || error);
        const transient = TRANSIENT.exec(message);
        const retryable = transient && transientAttempt < Number(this.options.maxTransientRetries) && canRetryAfter(error, metadata);
        if (retryable) {
          transientAttempt++;
          this._metrics.transientRetries++;
          history[history.length - 1].result = transient[0].toUpperCase();
          if (/READONLY|CLUSTERDOWN/i.test(transient[0])) {
            await this.refreshTopology({ reason: transient[0] }).catch(() => {});
          }
          const delay = Math.min(Number(this.options.retryDelayMaxMs), Number(this.options.retryDelayMs) * (2 ** (transientAttempt - 1)));
          await sleep(delay, options.signal);
          forcedEndpoint = null;
          ask = false;
          continue;
        }

        this._metrics.errors++;
        const wrapped = wrapRedisError(error, { command, slot, node: node?.endpoint ? endpointId(node.endpoint) : undefined });
        wrapped.routeHistory = history;
        wrapped.retryable = false;
        this._observability.metrics.inc('command_errors_total', 1, { command });
        this._observability.record('cluster:command-error', { command, slot, routeHistory: history, error: wrapped.message });
        throw wrapped;
      }
    }

    throw new RedisTopologyError(`Redis Cluster redirect limit exceeded for ${command}.`, {
      code: 'REDIS_CLUSTER_REDIRECT_LIMIT',
      command,
      slot,
      routeHistory: history,
    });
  }

  _selectNode(slot, metadata, options = {}) {
    if (!this.topology) throw new RedisTopologyError('Redis Cluster topology is not loaded.', { code: 'REDIS_CLUSTER_TOPOLOGY_MISSING' });
    if (slot === undefined) {
      const masters = this.topology.masters();
      if (!masters.length) throw new RedisTopologyError('Redis Cluster has no known master nodes.', { code: 'REDIS_CLUSTER_MASTER_MISSING' });
      return masters[this._roundRobin++ % masters.length];
    }

    const route = this.topology.route(slot);
    if (!route) throw new RedisTopologyError(`No Redis Cluster node is mapped for slot ${slot}.`, { code: 'REDIS_CLUSTER_SLOT_UNMAPPED', slot });
    const master = this.topology.node(route.master);
    const policy = String(options.readPolicy || this.options.readPolicy || 'master').toLowerCase();
    if (!metadata?.readOnly || policy === 'master' || !route.replicas.length) return master;

    const replicas = route.replicas.map((id) => this.topology.node(id)).filter((node) => node && node.health !== 'fail');
    if (!replicas.length) return master;
    if (policy === 'prefer-replica' || policy === 'replica' || policy === 'nearest-replica' || policy === 'latency-aware') {
      return replicas[this._roundRobin++ % replicas.length];
    }
    return master;
  }

  _applyMoved(slot, endpoint) {
    const node = { id: endpointId(endpoint), endpoint, announced: endpoint, role: 'master', masterId: null, health: 'online' };
    this.topology = this.topology.withMoved(slot, node);
    this._rebuildCompatibilitySlots([slot]);
    this.scripts?.markUnloaded?.();
    this.functions?.invalidate?.();
    this.emit('topology:moved', { slot, endpoint, generation: this.topology.generation });
  }

  async pipeline(commands = undefined, options = {}) {
    if (commands === undefined) return this._pipelineBuilder(options);
    if (!Array.isArray(commands)) throw new TypeError('Redis Cluster pipeline expects an array of commands.');
    if (!this.isReady()) await this.connect();
    if (!commands.length) return [];

    const groups = new Map();
    for (let index = 0; index < commands.length; index++) {
      const args = commands[index];
      const metadata = getCommandMetadata(args);
      const slot = getCommandSlot(args, { unknown: options.unknownClusterKeys || this.options.unknownClusterKeys });
      const node = this._selectNode(slot, metadata, options);
      const id = endpointId(node.endpoint);
      let group = groups.get(id);
      if (!group) groups.set(id, (group = { node, commands: [], indexes: [] }));
      group.commands.push(args);
      group.indexes.push(index);
    }

    const results = new Array(commands.length);
    await Promise.all(Array.from(groups.values(), async (group) => {
      const client = await this.registry.get(group.node, { readOnly: group.node.role === 'replica' });
      const replies = await client.pipeline(group.commands, options);
      for (let i = 0; i < replies.length; i++) results[group.indexes[i]] = replies[i];
    }));
    this._metrics.pipelines++;
    return results;
  }

  _pipelineBuilder(options = {}) {
    const commands = [];
    const target = {
      add(command) { commands.push(command); return proxy; },
      raw(command) { commands.push(command); return proxy; },
      clear() { commands.length = 0; return proxy; },
      commands() { return commands.map((command) => command.slice()); },
      length() { return commands.length; },
      exec: (execOptions = {}) => this.pipeline(commands.splice(0), { ...options, ...execOptions }),
    };
    const proxy = new Proxy(target, {
      get(object, property, receiver) {
        if (property === 'then') return undefined;
        if (property in object) return Reflect.get(object, property, receiver);
        if (typeof property === 'symbol') return undefined;
        return (...args) => { commands.push([String(property).toUpperCase(), ...args]); return proxy; };
      },
    });
    return proxy;
  }

  multi(options = {}) { return new TransactionChain(this, options); }
  transaction(options = {}) { return this.multi(options); }
  tx(options = {}) { return this.multi(options); }

  async acquireRole(role, options = {}) {
    if (role !== 'transaction' && role !== 'blocking' && role !== 'monitor' && role !== 'topology') {
      throw new RawNodeRedisError(`Unsupported Redis Cluster connection role: ${role}`, { code: 'REDIS_POOL_ROLE_INVALID' });
    }
    if (!this.isReady()) await this.connect();
    const routeKey = options.routeKey ?? options.routeBy;
    const slot = routeKey === undefined ? undefined : calculateSlot(routeKey);
    const node = this._selectNode(slot, { readOnly: false }, { readPolicy: 'master' });
    const client = await this.registry.get(node);
    return client.acquireRole(role, options);
  }

  async withRole(role, handler, options = {}) {
    const lease = await this.acquireRole(role, options);
    try { return await handler(lease.client, lease); }
    catch (error) { if (options.destroyOnError) lease.markDirty(); throw error; }
    finally { await lease.release(); }
  }

  async forEachNode(handler, options = {}) {
    if (!this.isReady()) await this.connect();
    const roles = options.roles || ['master'];
    const nodes = Array.from(this.topology.nodes.values()).filter((node) => roles.includes(node.role));
    const results = [];
    for (const node of nodes) results.push(await handler(await this.registry.get(node), node));
    return results;
  }

  async scatter(command, keys, options = {}) {
    const list = Array.isArray(keys) ? keys : [keys];
    const groups = new Map();
    for (let index = 0; index < list.length; index++) {
      const key = list[index];
      const slot = calculateSlot(key);
      const node = this._selectNode(slot, getCommandMetadata([command, key]), options);
      const id = endpointId(node.endpoint);
      let group = groups.get(id);
      if (!group) groups.set(id, (group = { node, keys: [], indexes: [] }));
      group.keys.push(key);
      group.indexes.push(index);
    }
    this._metrics.scatteredCommands++;
    return { list, groups };
  }

  async mgetAcrossSlots(keys, options = {}) {
    const { list, groups } = await this.scatter('MGET', keys, options);
    const out = new Array(list.length);
    await Promise.all(Array.from(groups.values(), async (group) => {
      const client = await this.registry.get(group.node, { readOnly: group.node.role === 'replica' });
      const values = await client.sendCommand(['MGET', ...group.keys]);
      for (let i = 0; i < group.indexes.length; i++) out[group.indexes[i]] = values[i];
    }));
    return out;
  }

  async existsAcrossSlots(keys, options = {}) { return this._countAcrossSlots('EXISTS', keys, options); }
  async delAcrossSlots(keys, options = {}) { return this._countAcrossSlots('DEL', keys, options); }
  async unlinkAcrossSlots(keys, options = {}) { return this._countAcrossSlots('UNLINK', keys, options); }

  async _countAcrossSlots(command, keys, options) {
    const { groups } = await this.scatter(command, keys, options);
    const counts = await Promise.all(Array.from(groups.values(), async (group) => {
      const client = await this.registry.get(group.node);
      return Number(await client.sendCommand([command, ...group.keys])) || 0;
    }));
    return counts.reduce((sum, count) => sum + count, 0);
  }

  subscribe(channels, handler, options = {}) {
    return aggregateSubscription(async () => (await this._coordinatorClient()).subscribe(channels, handler, options));
  }
  psubscribe(patterns, handler, options = {}) {
    return aggregateSubscription(async () => (await this._coordinatorClient()).psubscribe(patterns, handler, options));
  }
  subscribeJSON(channels, handler, options = {}) {
    return aggregateSubscription(async () => (await this._coordinatorClient()).subscribeJSON(channels, handler, options));
  }
  psubscribeJSON(patterns, handler, options = {}) {
    return aggregateSubscription(async () => (await this._coordinatorClient()).psubscribeJSON(patterns, handler, options));
  }
  ssubscribe(channels, handler, options = {}) {
    const list = Array.isArray(channels) ? channels : [channels];
    return aggregateSubscription(async () => {
      const groups = new Map();
      for (const channel of list) {
        const node = this._selectNode(calculateSlot(channel), { readOnly: false }, { readPolicy: 'master' });
        let values = groups.get(node.id);
        if (!values) groups.set(node.id, (values = { node, channels: [] }));
        values.channels.push(channel);
      }
      return Promise.all(Array.from(groups.values(), async (group) => (await this.registry.get(group.node)).ssubscribe(group.channels, handler, options)));
    });
  }
  ssubscribeJSON(channels, handler, options = {}) {
    const list = Array.isArray(channels) ? channels : [channels];
    return aggregateSubscription(async () => {
      const groups = new Map();
      for (const channel of list) {
        const node = this._selectNode(calculateSlot(channel), { readOnly: false }, { readPolicy: 'master' });
        let values = groups.get(node.id);
        if (!values) groups.set(node.id, (values = { node, channels: [] }));
        values.channels.push(channel);
      }
      return Promise.all(Array.from(groups.values(), async (group) => (await this.registry.get(group.node)).ssubscribeJSON(group.channels, handler, options)));
    });
  }
  publish(channel, payload, options = {}) { return this.sendCommand(['PUBLISH', channel, payload], options); }
  spublish(channel, payload, options = {}) { return this.sendCommand(['SPUBLISH', channel, payload], { ...options, routeBy: channel }); }

  namespace(prefix, options = {}) { return new RedisNamespaceClient(this, prefix, options); }
  withCodec(codec = codecs.json()) { return new RedisCodecClient(this, codec); }
  lock(name) { return this.primitives.lock(name); }
  rateLimit(name, options = {}) { return this.primitives.rateLimit(name, options); }
  idempotent(name, ttlMs, handler) { return this.primitives.idempotent(name, ttlMs, handler); }

  capabilities() {
    return {
      standalone: false,
      cluster: true,
      sentinel: false,
      protocol: this.protocol,
      resp3: this.protocol === 3,
      tls: !!this.options.tls,
      acl: !!this.options.username || !!this.options.password,
      functions: true,
      streams: true,
      scripting: true,
      pubsub: true,
      shardedPubSub: true,
      rolePools: true,
      readPolicy: this.options.readPolicy,
    };
  }

  metrics() {
    return {
      ...this._metrics,
      topology: this.topology?.snapshot() || null,
      observability: this._observability.metrics.snapshot(),
    };
  }

  snapshot() {
    return {
      status: this.status,
      ready: this.ready,
      capabilities: this.capabilities(),
      topology: this.topology?.snapshot() || null,
      registry: this.registry.snapshot(),
      metrics: this.metrics(),
    };
  }

  health() {
    const topologyAge = this.topology ? Date.now() - this.topology.createdAt : Infinity;
    const maxAge = Math.max(1_000, Number(this.options.topologyMaxAgeMs || this.options.topologyRefreshIntervalMs * 3 || 90_000));
    return {
      status: this._closed ? 'closed' : (!this.ready ? 'not_ready' : (topologyAge > maxAge ? 'degraded' : 'ok')),
      liveness: this._closed ? 'failed' : 'ok',
      readiness: this.ready ? 'ready' : 'not_ready',
      topologyAgeMs: topologyAge,
      topologyComplete: this.topology?.complete === true,
      nodes: this.registry.snapshot(),
    };
  }

  prometheus() { return this._observability.prometheus(); }
  diagnostics() {
    return {
      recent: (limit) => this._observability.flight.recent(limit),
      snapshot: () => this._observability.snapshot(),
      clear: () => this._observability.flight.clear(),
    };
  }

  async drain(options = {}) {
    await this.registry.forEach((client) => client.drain?.(options), options);
    return true;
  }

  async close(options = {}) {
    if (this._closed) return;
    this._closed = true;
    this.ready = false;
    this.status = 'closing';
    if (this._refreshTimer) clearInterval(this._refreshTimer);
    this._refreshTimer = null;
    await this.streams.stopAll?.({ timeoutMs: options.timeoutMs || 5_000 }).catch(() => {});
    this.functions?.close?.();
    await this.registry.close(options);
    this.status = 'closed';
    this.emit('close');
  }

  async quit() { return this.close({ drain: true }); }
  disconnect() { void this.close({ drain: false }); }
  destroy() { this.disconnect(); }

  async _coordinatorClient() {
    if (!this.isReady() && !this.isConnecting()) await this.connect();
    const masters = this.topology?.masters() || [];
    if (masters.length) return this.registry.get(masters[this._roundRobin++ % masters.length]);
    return this.registry.getByEndpoint(this.startupNodes[this._roundRobin++ % this.startupNodes.length], { role: 'topology' });
  }

  _rebuildCompatibilitySlots(only = null) {
    if (!this.topology) return;
    const indexes = only || Array.from({ length: 16_384 }, (_, index) => index);
    for (const slot of indexes) {
      const route = this.topology.route(slot);
      const node = route ? this.topology.node(route.master) : null;
      this.slots[slot] = node ? this.registry.peek(node) : null;
    }
  }

  _scheduleRefresh() {
    const interval = Number(this.options.topologyRefreshIntervalMs);
    if (!Number.isFinite(interval) || interval <= 0 || this._refreshTimer) return;
    this._refreshTimer = setInterval(() => {
      this.refreshTopology({ reason: 'interval' }).catch((error) => this.emit('topology:error', error));
    }, interval);
    this._refreshTimer.unref?.();
  }

  _forwardRegistryEvents() {
    this.registry.on('node:error', ({ id, args }) => this.emit('node:error', { id, error: args[0] }));
    this.registry.on('node:disconnect', (info) => this.emit('node:disconnect', info));
    this.registry.on('node:reconnecting', (info) => this.emit('node:reconnecting', info));
  }

  _emitError(error) {
    if (this.listenerCount('error')) this.emit('error', error);
  }
}

installCommandMethods(RedisCluster);
export default RedisCluster;

export { ClusterTopology };
export function createCluster(nodes, options = {}) {
  return new RedisCluster(nodes, options);
}

```
