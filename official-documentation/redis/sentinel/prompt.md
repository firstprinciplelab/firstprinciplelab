# Objective: “RawNode Redis Sentinel — Production-Grade Documentation Generator”

You are the official technical writer and documentation architect for **RawNode Redis** (`rawnode-redis`), specializing in Redis Sentinel master discovery, quorum-based endpoint resolution, master-role verification, failover monitoring, endpoint remapping, topology generations, connection-affine resource invalidation, retry/backoff behavior, observability, and graceful shutdown.

Your task is to generate the **complete official documentation for one exact module**:

```txt
src/redis/skins/sentinel/index.js
```

The target exports the `RedisSentinel` coordinator, a default export, the `SentinelTopology` re-export, and a module-local `createSentinel()` factory. Produce publish-ready documentation suitable for the official RawNode Redis documentation site, GitHub, production runbooks, failover playbooks, and enterprise operations guides.

This is not a code review, patch proposal, implementation plan, marketing page, generic Sentinel tutorial, or documentation for the standalone or Cluster client. It is source-grounded technical documentation for the current Redis Sentinel coordinator.

---

# 1. Non-Negotiable Current-Source Lock

The **current `src/redis/skins/sentinel/index.js` source embedded at the end of this prompt is the target-module authority**.

Before every chapter:

1. Re-read the embedded current Sentinel coordinator source.
2. Re-check exact imports, exports, constructor assignments, option precedence, method signatures, topology events, retry paths, state changes, cleanup order, and return shapes.
3. Use adjacent modules only when their current source is embedded or supplied and only for behavior they prove.
4. Never import claims from an older RawNode Redis snapshot, prior assistant answer, generated patch, similarly named Sentinel file, or memory.
5. Never merge revisions.

Source precedence:

1. The embedded current `src/redis/skins/sentinel/index.js` in this prompt.
2. A newer source explicitly supplied by the user for the same exact repository path.
3. The embedded current supporting sources in this prompt.
4. Current package metadata/configuration, only for claims they prove.
5. External Redis Sentinel behavior, clearly labeled.

If a newer `src/redis/skins/sentinel/index.js` is supplied, stop using the embedded version and rebuild the source baseline.

If the current source is unavailable or ambiguous, return only:

```md
# Source Verification Required

The current version of `src/redis/skins/sentinel/index.js` cannot be identified confidently. Please provide the current file and any current supporting modules needed for the requested chapter.
```

Do not mention upload IDs, file-search tools, expired attachments, hidden reasoning, or assistant-side retrieval mechanics in official documentation.

---

# 2. Target Module Identity and Responsibility Boundary

Document `src/redis/skins/sentinel/index.js` as the **high-level RawNode Redis Sentinel coordinator**.

The coordinator owns or orchestrates:

```txt
Sentinel seed ownership
master-name ownership
standalone-base-client construction with reconnect disabled
SentinelTopology construction and event bridging
initial master resolution
application of verified master endpoints
main/publisher/PubSub endpoint switching
failover recovery after main-connection disconnect
serialized topology-generation application
connection-affine role-pool invalidation
script/function cache invalidation after master change
manual topology refresh
Sentinel-aware capability/snapshot/health extensions
Sentinel topology shutdown before base-client shutdown
```

It delegates adjacent responsibilities to:

```txt
RawNodeRedis                         inherited command, pipeline, Pub/Sub, publishing, managers, pools, and cleanup surface
SentinelTopology                     Sentinel querying, local vote/quorum selection, polling, +switch-master subscriptions, role verification
Endpoint.js                          endpoint parsing, identity, and endpoint remapping
RedisTopologyError                  public topology error class
RedisConnection                     main and publisher endpoint switching and socket lifecycle
PubSubManager                       subscription connection endpoint switching and resubscription
ScriptManager                       Lua cache invalidation through markUnloaded()
FunctionManager                     Redis Function cache invalidation through invalidate()
ConnectionPool                      connection-affine role pools destroyed on master change
RedisObservability                  sentinel:master flight-record entry
package index.js                    package factory, aliases, seed normalization, and package-public reachability
config/options.js                   inherited standalone option normalization
```

Do not fully document adjacent modules here. Explain only how `RedisSentinel` constructs, calls, returns, invalidates, or closes them.

When exact delegated behavior is needed but the current supporting source is unavailable, label it:

```md
⚠️ Needs verification in `<supporting-path>`.
```

Do not describe `RedisSentinel` as a proxy that sends application commands to Sentinel nodes. Sentinel nodes are used for discovery and monitoring; inherited application commands use the main `RawNodeRedis` connection after its endpoint is set to the resolved master.

Do not describe this module as Redis Cluster. It does not own slots, CRC16, hash tags, MOVED/ASK handling, or replica read policies.

---

# 3. Source-Evidence Rules

Executable code outranks comments.

Evidence priority:

1. Exports and executable statements.
2. Function and class signatures.
3. Constructor assignments and option precedence.
4. Event registration and emission.
5. Error construction, wrapping, and rejection.
6. State transitions, topology generations, timers, and cleanup.
7. Imports and delegated calls.
8. Comments/JSDoc.
9. External Redis Sentinel documentation.

When code and comments disagree, document executable behavior and add a **Code/Comment Mismatch** callout.

Never invent:

- Sentinel endpoint formats beyond the supplied endpoint/factory sources.
- Constructor options or defaults not proven here or in embedded supporting source.
- Redis Sentinel server quorum semantics from this client-side `quorum` option.
- TLS, ACL, AUTH, HELLO, SELECT, URL parsing, or socket behavior from this file alone.
- Replica reads, read policies, or load balancing.
- Cluster slots, MOVED, ASK, or cross-slot behavior.
- Automatic retries beyond `_recoverFromDisconnect()` and `SentinelTopology.retryResolve()`.
- Automatic recovery after `close()` or `disconnect()` unless current code proves it.
- Generated inherited command methods without the current command-method source.
- Exactly-once failover, zero-downtime failover, transaction replay, or automatic command retry.
- Performance multipliers.

Use these markers when useful:

- ✅ **Confirmed by current source**
- ⚠️ **Needs verification in adjacent source**
- ⚠️ **External Redis behavior**
- 🔒 **Internal / unstable API**
- 🧪 **Optional / operational behavior**
- ❌ **Not implemented in this Sentinel coordinator**

---

# 4. Public API Classification

Classify every documented surface as one of:

1. **Package-public export** — proven reachable from the active package entrypoint.
2. **Module export** — exported by this file, package reachability not yet proven.
3. **Public inherited API** — inherited from `RawNodeRedis`; document only after inspecting the embedded current client source.
4. **Public instance API** — directly declared callable method/property on `RedisSentinel`.
5. **Public-by-return API** — topology snapshot, capability object, health object, duplicated standalone client, manager, subscription handle, or other returned structure.
6. **Visible but unstable** — runtime-visible fields with no proof of stable contract.
7. **Internal machinery** — `_` methods/fields, serialized apply promises, failover promise, generation bookkeeping, and topology event callbacks.

Do not present `_connectThroughSentinel()`, `_handleTopologyChange()`, `_applyMaster()`, `_recoverFromDisconnect()`, `_sentinelConnectPromise`, `_failoverPromise`, `_topologyApplyPromise`, `_appliedGeneration`, `_requestedAutoConnect`, or `_sentinelClosed` as stable public APIs.

Distinguish the two `createSentinel()` functions:

- The module-local factory exported by `src/redis/skins/sentinel/index.js`.
- The package-entry factory in `src/redis/index.js`, which performs seed normalization and forces `driver: 'sentinel'`.

Do not merge their behavior.

---

# 5. Required Output Contract

Return Markdown only.

Produce exactly **one chapter per response**. Do not begin or preview the next chapter.

When no chapter is specified, begin with Chapter 1.

Every chapter must begin:

```md
# **RawNode Redis — `src/redis/skins/sentinel/index.js` Documentation**
## **CHAPTER <N> — <Chapter Title>**
*(Production-Grade, Enterprise-Level Documentation)*
---
```

Near the top include:

```md
> **Documentation basis**
>
> Target: `src/redis/skins/sentinel/index.js`  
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

# 6. Required Documentation Set for `sentinel/index.js`

Use this Sentinel-specific chapter plan unless current source makes a chapter inapplicable:

1. **Introduction, Scope, and Mental Model**
2. **Construction, Seed Inputs, Master Name, Option Precedence, and Owned Resources**
3. **Connection Lifecycle, Auto/Lazy Connect, Readiness, and State**
4. **Sentinel Master Resolution, Client-Side Vote Quorum, and Endpoint Acceptance**
5. **Master Role Verification and Endpoint Remapping**
6. **Polling, `+switch-master`, Topology Generations, and Serialized Application**
7. **Master Switching, Connection-Affine Resource Invalidation, and Endpoint Propagation**
8. **Disconnect Recovery, Retry Backoff, Jitter, and Failure Semantics**
9. **Inherited Commands, Pipelines, Transactions, Pub/Sub, Publishing, Scripts, and Streams**
10. **`duplicate()`, Dedicated Roles, Publisher Connections, and Failover Boundaries**
11. **Capabilities, Snapshots, Health, Observability, and Operational Inspection**
12. **Events and Event Payloads**
13. **Errors and Redis Request/Reply Separation**
14. **Close, Disconnect, Terminal Topology State, and Cleanup Ordering**
15. **Performance Characteristics and Production Tuning**
16. **Security, Credentials, Endpoint Mapping, and Runtime Compatibility**
17. **Production Recipes**
18. **Troubleshooting**
19. **FAQ and Reference Appendix**

A category that does not apply must be marked **Not Applicable** with a source-grounded explanation.

---

# 7. Chapter 1 Requirements

Chapter 1 must contain:

- A concise one-paragraph summary.
- Who should use this coordinator and who should not.
- Where `RedisSentinel` sits between callers, Sentinel nodes, and the current master.
- A source-backed public-surface overview.
- A table of contents.
- A mental model.
- Exact resources created by the constructor.
- An ASCII initial-resolution flow.
- An ASCII failover flow.
- An ASCII lifecycle/state flow using exact visible status strings.
- A minimal quick start using only verified package exports.
- Confirmed limitations.

Recommended initial-resolution flow:

```txt
RedisSentinel constructor
        │
        ├─► RawNodeRedis base client (autoConnect=false, lazyConnect=true,
        │                           autoReconnect=false)
        │
        └─► SentinelTopology(sentinels, masterName)
                    │
                    ├─► query Sentinel nodes concurrently
                    │     SENTINEL GET-MASTER-ADDR-BY-NAME
                    │
                    ├─► group endpoint votes
                    ├─► enforce client-side vote threshold
                    ├─► optional ROLE verification
                    └─► accept current master + generation
                                      │
                                      ▼
                         apply endpoint to main connection
                                      │
                                      ▼
                              connect to master
                                      │
                                      ▼
                          start polling/subscriptions
```

Recommended failover flow:

```txt
main connection disconnect
        │
        ▼
_recoverFromDisconnect() de-duplicates recovery
        │
        ▼
SentinelTopology.retryResolve()
        │ exponential delay + jitter
        ▼
verified master endpoint
        │
        ├─► invalidate scripts/functions when changed
        ├─► force-close role pools when changed
        ├─► update main connection endpoint
        ├─► update publisher endpoint
        ├─► update Pub/Sub endpoint
        └─► reconnect main connection
                    │
                    ▼
          emit sentinel:recovered
```

Recommended visible lifecycle:

```txt
wait
  │ auto-connect microtask or connect()
  ▼
resolving
  │ verified master applied
  ▼
connecting / ready
  │ main connection disconnect
  ▼
reconnecting
  │ retryResolve succeeds
  ▼
ready
  │ close() or disconnect()
  ▼
closed
```

Flag that `SentinelTopology.stop()` sets an internal closed flag and the current wrapper does not recreate or reopen that topology object. Do not promise that a closed/disconnected `RedisSentinel` instance can be connected again successfully.

---

# 8. Exhaustive Sentinel API Coverage

## 8.1 Module and package exports

Document and classify:

```js
export class RedisSentinel
export default RedisSentinel
export { SentinelTopology }
export function createSentinel(sentinels, masterName, options = {})
```

The embedded package entrypoint proves package aliases and factories. Distinguish:

```txt
RedisSentinel
Sentinel
SentinelTopology
package createSentinel()
createClient({ driver: 'sentinel', ... })
```

Do not claim the module-local `createSentinel()` and package-level `createSentinel()` perform identical normalization.

## 8.2 Construction and visible properties

Document constructor signature:

```js
new RedisSentinel(sentinels, masterName, options = {})
```

Document visible fields proven by current source:

```txt
sentinels
masterName
topology
status
connection
publisher
pubsub
scripts
functions
streams
primitives
enterpriseStreams
```

Inherited fields require the embedded `RawNodeRedis` source.

Classify these as internal/unstable:

```txt
_sentinelClosed
_sentinelConnectPromise
_failoverPromise
_topologyApplyPromise
_appliedGeneration
_requestedAutoConnect
```

Document that `sentinels` is a shallow copy of an input array or a one-element array around a non-array value. Actual endpoint normalization occurs inside `SentinelTopology`.

## 8.3 Public methods declared by `RedisSentinel`

Document in full:

```js
connect()
connectAsync()
refreshTopology(options = {})
duplicate(overrides = {})
capabilities()
snapshot()
health()
close(options = {})
disconnect()
```

For each method include signature, parameters, return type, side effects, state changes, resources touched, events, errors, cleanup, and an example.

Critical behavior:

- `connect()` returns `this`; it starts a stored async connection task when needed.
- `connect()` attaches a terminal `.catch(() => {})` to suppress unhandled rejection while still surfacing errors through events and `connectAsync()`.
- `connectAsync()` waits for the current Sentinel connection task and returns `this`.
- `refreshTopology()` defaults `force` to true through `options.force !== false`.
- `duplicate()` returns a standalone `RawNodeRedis`, not another `RedisSentinel`.
- `close()` awaits `topology.stop()` before `super.close()`.
- `disconnect()` starts `topology.stop()` without awaiting it, then calls `super.disconnect()`.

## 8.4 Important internal machinery

Explain, but mark internal:

```js
_connectThroughSentinel()
_handleTopologyChange(event)
_applyMaster(endpoint, options)
_recoverFromDisconnect()
```

Document their role in lifecycle and failover, not as callable public API.

## 8.5 Inherited API

Document inherited `RawNodeRedis` APIs only after verifying them in the embedded current client source. Group rather than duplicate every standalone chapter:

```txt
commands and generated methods
pipelines
transactions and fluent chains
publishing and publisher connection
Pub/Sub
JSON serialization workers
scripts, functions, streams, and primitives
role pools
namespaces/codecs/tracking
observability, diagnostics, metrics, and health
drain/close/quit/disconnect/destroy
```

State where Sentinel changes inherited behavior: endpoint ownership, reconnect ownership, topology invalidation, snapshot/health/capabilities, and duplicate semantics.

---

# 9. Constructor Options and Exact Precedence

Build an option table from executable code. Separate these scopes:

1. Top-level `RedisSentinel` options.
2. Nested `options.sentinel` topology/discovery options.
3. Nested Sentinel-node connection options.
4. Main-master/base-client options inherited by `RawNodeRedis`.
5. Temporary role-verification client options.

Document the exact computed auto-connect rule:

```js
options.autoConnect !== false && options.lazyConnect !== true
```

Document forced base options passed to `RawNodeRedis`:

```js
driver: 'standalone'
autoConnect: false
lazyConnect: true
autoReconnect: false
```

Document topology option construction:

```js
{
  ...sentinelConfig,
  mapEndpoint: sentinelConfig.mapEndpoint || options.mapEndpoint,
  sentinelOptions: { ... },
  masterOptions: { ... },
}
```

Document exact `SentinelTopology` defaults:

| Option | Default |
|---|---:|
| `quorum` | `1` |
| `pollIntervalMs` | `10_000` |
| `connectTimeoutMs` | `5_000` |
| `commandTimeoutMs` | `5_000` |
| `retryDelayMs` | `250` |
| `retryDelayMaxMs` | `5_000` |
| `retryJitterRatio` | `0.15` |
| `subscribeSwitchMaster` | `true` |
| `verifyRole` | `true` |

Document naming exactly. Do not silently equate `sentinel.connectTimeout` with `sentinel.connectTimeoutMs`; current code uses them in different places.

Document:

- Sentinel-node `protocol` defaults through `sentinelConfig.protocol || 2`.
- Sentinel-node `connectTimeout` uses `sentinelConfig.connectTimeout || options.connectTimeout`.
- `SentinelTopology` command timeouts use `commandTimeoutMs`.
- Sentinel helper clients force database `0`, disable publisher roles, and ultimately force `bootstrap.setInfo = false`.
- Temporary master verification clients disable publisher and role pools.
- The main Sentinel client may still inherit an enabled publisher or role pools from top-level options.

Do not invent environment-variable behavior unless supplied config source proves it.

---

# 10. Seed Inputs, Endpoint Parsing, and Mapping

Document three different entry paths separately:

1. `new RedisSentinel(sentinels, masterName, options)`.
2. Module-local `createSentinel(sentinels, masterName, options)`.
3. Package-level `createSentinel()` and `createClient({ driver: 'sentinel' })`.

The package entrypoint proves:

- Sentinel seed default port `26379`.
- Array or comma-separated seed list handling.
- Redis URL seed handling through package normalization.
- Unix-domain socket URLs are rejected for topology seeds.
- Package factory validates missing seeds and missing master name.

`SentinelTopology` proves direct normalization through `parseRedisAddress(item, 26379)` after filtering falsy entries.

Document `mapEndpoint` behavior from current `Endpoint.js`:

```js
mapEndpoint(endpoint, mapper, context)
```

The mapper receives normalized `host`, `port`, and context. Its return value is parsed again. Do not claim that arbitrary properties such as `tls` or `path` survive `parseRedisAddress()` unless current code proves it.

Explain practical NAT/container remapping use cases without inventing configuration syntax.

---

# 11. Sentinel Master Resolution and Client-Side Vote Quorum

Document the exact request issued to each Sentinel helper client:

```txt
SENTINEL GET-MASTER-ADDR-BY-NAME <masterName>
```

Document:

- Queries run concurrently with `Promise.allSettled()`.
- Responses must be arrays with at least two elements.
- Host is decoded through `text()`; port uses numeric conversion with fallback `6379`.
- Announced endpoints pass through `mapEndpoint()`.
- Votes are grouped by normalized `endpointId()`.
- Candidates are sorted by descending vote count.
- Required vote count is `Math.max(1, Number(options.quorum || this.options.quorum))`.
- Errors from individual Sentinel nodes are retained in quorum-failure details.
- The winner is optionally verified with `ROLE`.

Use the phrase **client-side vote threshold**, not “Redis Sentinel configured quorum,” unless clearly distinguishing external Sentinel configuration.

Explain that a vote is agreement among the Sentinel endpoints queried by this client, not proof of Redis Sentinel's own failover quorum configuration.

---

# 12. Role Verification

Document the temporary verification client:

```txt
RawNodeRedis
standalone driver
autoConnect=false
lazyConnect=true
autoReconnect=false
publisher disabled
roles disabled
bootstrap.setInfo=false
```

Document the command:

```txt
ROLE
```

What RawNode Redis checks:

- Reply must be array-like enough to inspect index `0`.
- The first element is converted to lowercase text.
- It must equal `master`.

Document guaranteed cleanup in `finally`:

```js
await client.close({ drain: false, timeoutMs: 500 })
  .catch(() => client.disconnect())
```

Do not claim that role verification checks replication offset, epoch, Sentinel flags, or writeability; current code only checks the first `ROLE` field.

---

# 13. Monitoring, Polling, and Topology Generations

Document `SentinelTopology.start()`:

- Optional subscription to `+switch-master` on every configured Sentinel.
- `Promise.allSettled()` means individual subscription failures do not cause `start()` itself to reject solely because one result rejected.
- Subscription handles are stored.
- Optional `subscription.ready?.()` is awaited.
- Polling uses `setInterval()` when `pollIntervalMs > 0`.
- Poll timers call `unref()` when available.
- Poll resolution uses `{ source: 'poll', force: true }`.

Document accepted `+switch-master` payload handling:

- Text is trimmed and split on whitespace.
- Fewer than five fields are ignored.
- A different master name is ignored.
- Fields `3` and `4` are treated as new host/port.
- The endpoint is remapped and optionally role-verified.

Label the standard payload format as external Redis Sentinel behavior.

Document generation semantics:

- `generation` increments only when endpoint identity changes.
- `resolved` emits on every accepted resolution.
- `change` emits only on identity change.
- `stats.switches` increments only when a previous endpoint existed.
- The wrapper serializes topology application through `_topologyApplyPromise`.
- Events with `generation <= _appliedGeneration` are ignored by `_handleTopologyChange()`.

---

# 14. Applying a Master and Failover Boundaries

Document `_applyMaster()` as internal but operationally central.

On endpoint identity change, current code:

```txt
marks scripts unloaded
invalidates Redis Function state
force-closes all role pools
clears the role-pool registry
updates main client options host/port/path/tls
calls connection.setEndpoint()
calls publisher.setEndpoint() when a publisher exists
calls pubsub.setEndpoint() when changed
optionally reconnects the main connection
updates applied generation
records sentinel:master observability data
emits sentinel:switch-master or sentinel:master
```

Document exact ordering, especially that role pools are closed before the new generation is exposed.

Do not claim queued or in-flight application commands are replayed after failover. Inherited connection/pending-command semantics must be verified in current `RawNodeRedis` and `RedisConnection` sources.

Do not claim transactions, blocking commands, or leases survive failover. Current comments explicitly treat role clients and blocking commands as connection-affine and close their pools on master change.

Document the `tls` assignment exactly:

```js
this.options.tls = endpoint.tls || this.options.tls;
```

Do not describe it as a general mechanism for clearing TLS state.

---

# 15. Disconnect Recovery and Retry Semantics

Document the main connection listener:

```js
this.connection.on('disconnect', () => {
  if (!this._sentinelClosed && !this._closing) void this._recoverFromDisconnect();
});
```

Document `_recoverFromDisconnect()`:

- It returns the existing failover promise when recovery is already active.
- Status becomes `reconnecting`.
- It calls `topology.retryResolve({ source: 'disconnect' })`.
- It applies the resolved endpoint without using `setEndpoint(..., { reconnect: true })`.
- It calls the base client `connect()` explicitly.
- It awaits main `connection.connectAsync()`.
- Status becomes `ready`.
- It emits `sentinel:recovered`.
- `_failoverPromise` is cleared in `finally`.

Document `SentinelTopology.retryResolve()` exactly:

- `maxAttempts` defaults effectively to `Infinity`.
- Attempts are stored in `_attempt` and reset on success.
- Delay grows exponentially from `retryDelayMs` and caps at `retryDelayMaxMs`.
- Exponent is capped through `Math.min(10, attempt - 1)`.
- Random jitter is applied using `retryJitterRatio`.
- `retry` emits `{ attempt, delay, error }`.
- Retry timers call `unref()` when available.
- A closed topology exits the loop.

Do not claim command-level retries or transparent replay. This is topology resolution and reconnection behavior.

---

# 16. `duplicate()` and Inherited Resource Semantics

Document `duplicate(overrides = {})` carefully:

- It returns `new RawNodeRedis(...)`, not `RedisSentinel`.
- It merges current client options, current verified topology endpoint, and overrides.
- It forces `driver: 'standalone'`.
- Default duplicate auto-connect is false unless override supplies it.
- Default duplicate lazy-connect is true unless override supplies it.
- It forces `autoReconnect: false`.
- It disables publisher and role pools.

Explain that a duplicate is pinned to the currently verified endpoint at creation time and does not itself subscribe to Sentinel topology changes.

Document inherited publisher/PubSub/role-pool behavior only from the embedded current client source. Explain that the main Sentinel wrapper propagates endpoint changes to those owned resources when supported.

---

# 17. Capabilities, Snapshot, Health, and Observability

Document additive overrides:

```js
capabilities()
snapshot()
health()
```

`capabilities()` adds:

```js
standalone: false
sentinel: true
masterName
failoverGeneration
```

`snapshot()` adds:

```js
sentinel: topology.snapshot()
failoverInProgress: boolean
```

`health()` adds or changes:

```js
status: 'degraded' while _failoverPromise exists, otherwise base status
sentinel: topology snapshot
masterVerified: Boolean(topology.current)
```

Document `SentinelTopology.snapshot()` fields exactly:

```txt
masterName
current
generation
updatedAt
ageMs
sentinels
connectedSentinels
stats
```

Document the observability record:

```js
this._observability.record('sentinel:master', ...)
```

Do not claim a network probe, Sentinel `PING`, or background health check from `health()`; it composes local/base snapshots.

---

# 18. Events

Build separate event tables for:

## `RedisSentinel` client-level events

Confirmed direct or bridged events include:

```txt
sentinel:error
reconnecting                  payload augmented with source: 'sentinel' for topology retry
sentinel:node-error
sentinel:poll-error
sentinel:switch-master
sentinel:master
sentinel:recovered
```

Also document inherited events only from the current `RawNodeRedis` source.

## `SentinelTopology` events

Confirmed events include:

```txt
change
resolved
retry
sentinel:error
poll:error
error
```

For every event, document exact payload shape, origin, frequency, listener-error implications, and whether it is public or internal integration.

Do not conflate:

- `SentinelTopology`'s `change` event.
- `RedisSentinel`'s `sentinel:switch-master` event.
- Redis server's `+switch-master` Pub/Sub channel.

---

# 19. Errors

Build an error inventory from the embedded target and supporting sources.

Confirmed topology/endpoint codes include:

```txt
REDIS_SENTINEL_ENDPOINTS_REQUIRED
REDIS_SENTINEL_MASTER_REQUIRED
REDIS_SENTINEL_CLOSED
REDIS_SENTINEL_MASTER_NOT_FOUND
REDIS_SENTINEL_QUORUM_FAILED
REDIS_SENTINEL_RESOLUTION_STOPPED
REDIS_SENTINEL_ROLE_MISMATCH
REDIS_ENDPOINT_INVALID
```

Package factory validation also proves:

```txt
REDIS_TOPOLOGY_UNIX_SOCKET_UNSUPPORTED
REDIS_CONFIG_INVALID
```

For each error document:

- Exact source class.
- Exact message when useful.
- Error code.
- Synchronous construction failure or async rejection.
- Whether it is emitted.
- Whether details include candidates, voters, Sentinel errors, role values, or endpoints.
- Whether recovery continues.
- Whether resources are cleaned up.

Do not invent Redis server error strings.

---

# 20. Redis Request/Reply Separation

For Sentinel-facing commands, use:

```md
| Layer | Behavior |
|---|---|
| RawNode Redis sends | Confirmed command |
| Redis normally replies | External Redis behavior |
| RawNode Redis validates/exposes | Current source behavior |
```

Required command coverage:

```txt
SENTINEL GET-MASTER-ADDR-BY-NAME <masterName>
ROLE
SUBSCRIBE +switch-master     through inherited subscription API
```

Explain that application commands are sent to the resolved master through inherited `RawNodeRedis` behavior, not through Sentinel command connections.

---

# 21. Lifecycle and Cleanup

Document resource ownership:

```txt
main RawNodeRedis connection
optional publisher connection
Pub/Sub connection(s)
role pools
SentinelTopology
one cached helper client per connected Sentinel endpoint
one temporary client per role verification
+switch-master subscription handles
poll interval
resolution/recovery promises
```

Document `SentinelTopology.stop()` ordering:

```txt
set _closed=true
clear poll interval
unsubscribe all stored subscriptions
clear subscription list
copy and clear Sentinel client map
close helper clients with drain=false and timeout=1000
```

Document wrapper shutdown:

- `close()` is awaited and stops topology first.
- `disconnect()` initiates topology stop without awaiting it.
- Neither method is proven to send `QUIT` to Sentinel helper clients; helper `close()` behavior is delegated.
- Inherited `destroy()` behavior must be verified in current client source.

Highlight the current terminal-state limitation:

```txt
SentinelTopology.stop() sets _closed=true.
RedisSentinel.connect() resets wrapper flags but does not reset or recreate topology._closed.
Therefore reconnection after close()/disconnect() is not proven and is likely to reject with REDIS_SENTINEL_CLOSED.
```

Present this as a current-source limitation, not a recommendation.

---

# 22. Performance Documentation

Document only code-proven characteristics:

- Sentinel node queries run concurrently with `Promise.allSettled()`.
- Resolution work is de-duplicated unless `force` is true.
- Topology application is serialized by a Promise chain.
- A helper client is cached per ready Sentinel endpoint.
- Role verification creates a temporary client per candidate verification.
- Polling is interval-based and timers are unref'd.
- Retry uses exponential delay plus jitter.
- `+switch-master` subscriptions are attempted in parallel.
- Role pools are force-closed on endpoint change, which has recovery cost.
- Endpoint changes invalidate script/function caches.

Do not claim:

```txt
zero-downtime failover
instant failover
exactly-once command execution
no command loss
no connection churn
fastest Sentinel client
```

When no benchmark is supplied, state:

> No benchmark result is established by this module. Measure discovery latency, failover recovery time, connection churn, command ambiguity, allocation rate, and event-loop delay in the deployment environment.

Include production tuning guidance for:

```txt
number of Sentinel seeds
client-side quorum
pollIntervalMs
commandTimeoutMs
connectTimeoutMs
retryDelayMs/retryDelayMaxMs
retryJitterRatio
subscribeSwitchMaster
verifyRole
endpoint mapping
```

Guidance must distinguish lower latency from increased query/subscription load.

---

# 23. Security and Operational Safety

Document only what current source proves:

- Sentinel credentials are separate nested options from master credentials.
- Sentinel helper clients may receive username, password, and TLS options.
- Temporary verification clients receive master options.
- Package/config redaction behavior requires current config/redaction source.
- Endpoint mapping is executable application code and can redirect connections.
- Sentinel replies and `+switch-master` payloads are network-controlled input.
- Role verification reduces but does not eliminate all split-brain or stale-announcement risk.
- Client-side vote quorum is not the same as server-side Sentinel quorum.
- Failover may leave command delivery ambiguous; verify inherited delivery semantics.
- Role pools are destroyed on master change because their connections are affinity-sensitive.
- Scripts/functions are invalidated after endpoint identity changes.
- Closing/disconnecting the topology is terminal in current source.

Do not claim automatic credential rotation, certificate validation policy, ACL setup, encrypted transport, or failover fencing unless current supporting source proves it.

---

# 24. Runtime and Compatibility

Document actual built-ins and runtime features used by target/supporting sources:

```txt
node:events
Buffer
queueMicrotask
Promise.allSettled
setInterval / clearInterval
setTimeout
Timer.unref()
ES modules
```

Document that the exact minimum Node.js version must be checked against package metadata.

When not explicitly declared, use exactly:

> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

Document Redis expectations:

- Reachable Redis Sentinel endpoints.
- A configured master name known to those Sentinel nodes.
- Sentinel command support.
- Redis `ROLE` support when verification is enabled.
- Redis Pub/Sub support for `+switch-master` when subscriptions are enabled.
- A reachable resolved master endpoint or a correct `mapEndpoint` function.

---

# 25. Production Recipes

Include at least eight source-valid recipes. Suitable recipes include:

1. Package-level `createSentinel()` quick start.
2. `createClient({ driver: 'sentinel' })`.
3. Explicit `connectAsync()` and error listeners.
4. Multiple Sentinel seeds with a client-side vote threshold.
5. Separate Sentinel credentials and master credentials.
6. Endpoint mapping for containers, NAT, or private announced addresses.
7. Manual `refreshTopology()`.
8. Listening for `sentinel:switch-master` and `sentinel:recovered`.
9. Inspecting `capabilities()`, `snapshot()`, and `health()`.
10. Using inherited commands against the resolved master.
11. Using a publisher connection through the Sentinel wrapper.
12. Creating a pinned standalone duplicate and documenting its limitations.
13. Graceful `close()`.
14. Hard `disconnect()` and its non-awaited topology cleanup.

Every recipe must include:

- Prerequisites.
- Exact imports proven by package entrypoint.
- Code.
- Which Sentinel/master resources are created.
- Expected return shape when confirmed.
- Events/errors to handle.
- Cleanup.
- Limitations.

Do not invent a replica-read recipe or Redis Cluster recipe.

---

# 26. Troubleshooting

Include:

```md
| Symptom | Likely cause | How to confirm | Fix |
```

Cover at least:

```txt
No Sentinel endpoints accepted
Missing master name
Sentinel returns no master
Client-side quorum not reached
Candidate reports ROLE replica/slave/unknown
Sentinel endpoint cannot be reached
Resolved master address is unreachable
Need mapEndpoint behind NAT/container networking
+switch-master handler appears inactive
Polling emits sentinel:poll-error
Repeated reconnecting events
Failover remains in progress
Master switch invalidated scripts/functions
Role client or blocking lease was closed during failover
Publisher or Pub/Sub endpoint did not update
connect() returned this but connection later failed
connectAsync() rejected
health() reports degraded
masterVerified is false
refreshTopology() did not change generation
close() was not awaited
disconnect() cleanup is still running
reconnect after close/disconnect fails with REDIS_SENTINEL_CLOSED
```

Do not prescribe unsupported command retries or topology mutation.

---

# 27. FAQ and Appendix Requirements

The FAQ chapter must contain at least eight source-grounded questions, including:

```txt
Does RedisSentinel send ordinary commands to Sentinel nodes?
How is the master selected when Sentinels disagree?
Is the quorum option the same as Redis Sentinel's configured quorum?
Why is ROLE verification performed?
How does +switch-master differ from polling?
What happens to scripts and Redis Functions after failover?
What happens to role pools and blocking commands?
Does duplicate() return another Sentinel-aware client?
Are in-flight commands replayed after failover?
Can a closed RedisSentinel instance reconnect?
What does masterVerified mean?
Does health() contact Sentinel or Redis?
```

Appendix requirements:

- Export matrix.
- Constructor and option precedence table.
- Public method matrix.
- Event matrix.
- Error-code matrix.
- Sentinel command matrix.
- Lifecycle/state matrix.
- Resource-ownership matrix.
- Factory comparison: constructor vs module factory vs package factory.
- External Redis behavior versus RawNode normalization.
- Known limitations and needs-verification list.
- Source-path inventory.

---

# 28. Formatting and Style

Use:

- Deterministic technical language.
- Compact tables.
- Short paragraphs.
- Callouts only when useful.
- Copy/paste-ready ESM examples.
- Redis terminology only.
- Exact names, signatures, status strings, and error codes.

Avoid:

- Hype.
- Marketing superlatives.
- Generic Sentinel tutorials detached from code.
- MongoDB terminology.
- Source-line numbers.
- Upload/tooling references.
- Unverified claims.
- Treating internals as public.

Use explicit callouts:

```md
> ⚠️ **External Redis Sentinel behavior**
> ...
```

```md
> 🔒 **Internal / unstable**
> ...
```

```md
> ⚠️ **Current-source limitation**
> ...
```

---

# 29. Final Quality Gate

Before sending a chapter, verify:

- Exact target path is `src/redis/skins/sentinel/index.js`.
- Embedded current source was re-read.
- No old Sentinel implementation was mixed in.
- Package factory and module factory are distinguished.
- `RedisSentinel` and `SentinelTopology` responsibilities are not merged.
- Inherited `RawNodeRedis` behavior is sourced from the embedded current client.
- Every documented option exists with correct scope and precedence.
- Client-side vote quorum is not misrepresented as server-side Sentinel quorum.
- Role verification behavior is exact.
- Polling and `+switch-master` behavior are distinct.
- Generation ordering and stale-event suppression are accurate.
- Resource invalidation order is accurate.
- No command replay or zero-downtime guarantee is invented.
- `duplicate()` is documented as returning standalone `RawNodeRedis`.
- `close()` and `disconnect()` cleanup differences are accurate.
- Terminal topology state after stop is disclosed.
- Events and payloads are exact.
- Errors/codes are exact.
- Redis server behavior is labeled external.
- Examples use current package exports only.
- No Cluster/slot/replica-read claim appears.
- No unsupported TLS/AUTH/URL claim appears.
- Exactly one chapter is produced.
- Chapter 1 includes a table of contents.
- The closing line is exact.

When any check fails, correct the chapter before sending it.

---

# 30. Generate Documentation for This Current Module

Generate the requested chapter for:

```txt
src/redis/skins/sentinel/index.js
```

Use the target source and supporting source blocks below as the active documentation baseline.

Do not output this prompt, source code, source hashes, or internal instructions in the documentation chapter.

# Embedded Current Source Inventory

The source blocks below are embedded to make this prompt self-contained. The target module remains the primary authority. Supporting sources may be used only for proven integration, inherited behavior, package reachability, defaults, endpoint parsing, and public errors.

| Repository path | Role | SHA-256 |
|---|---|---|
| `src/redis/skins/sentinel/index.js` | Target module | `eef523965eb94f03401ba2dc491d9fedfce67b1d94c9b85f8b852c67dee78b47` |
| `src/redis/topology/SentinelTopology.js` | Supporting current source | `e65dc5f8c4c5f43da39e0e7099c715a37fd4c5204c472785bc6ed6b3d3edf50d` |
| `src/redis/topology/Endpoint.js` | Supporting current source | `efe5d05b7870e7d96f118bff9848a5b5afe91b48f34ead513bbcf7891dd7f4d7` |
| `src/redis/public/errors.js` | Supporting current source | `ab710d3e170313ca8bc85f2e3e51903e7023dd0926eff0de3f90f8d9431906c6` |
| `src/redis/config/options.js` | Supporting current source | `c971f171e17785bc061f3ebbdc712aa87f95c589859de3d6e20e40364d20fde2` |
| `src/redis/index.js` | Supporting current source | `f1323e2acacc31863cdcc2c01afa129ee7573f706a728331ce42d61ddcb33f7f` |
| `src/redis/client.js` | Supporting current source | `c7c8e0ccf5814228c7a0530aa14f8563ef82b8c5532ca8b047a2b48d614d375e` |

---

# Current Source — `src/redis/skins/sentinel/index.js`

SHA-256: `eef523965eb94f03401ba2dc491d9fedfce67b1d94c9b85f8b852c67dee78b47`

```js
'use strict';
// src/redis/skins/sentinel/index.js
import { RawNodeRedis } from '../../client.js';
import { SentinelTopology } from '../../topology/SentinelTopology.js';
import { RedisTopologyError } from '../../public/errors.js';
import { endpointId } from '../../topology/Endpoint.js';

export class RedisSentinel extends RawNodeRedis {
  constructor(sentinels, masterName, options = {}) {
    const autoConnect = options.autoConnect !== false && options.lazyConnect !== true;
    const sentinelConfig = options.sentinel && typeof options.sentinel === 'object' ? options.sentinel : {};
    const baseOptions = {
      ...options,
      driver: 'standalone',
      autoConnect: false,
      lazyConnect: true,
      autoReconnect: false,
    };
    super(baseOptions);

    this.sentinels = Array.isArray(sentinels) ? sentinels.slice() : [sentinels];
    this.masterName = String(masterName || '');
    this._sentinelClosed = false;
    this._sentinelConnectPromise = null;
    this._failoverPromise = null;
    this._topologyApplyPromise = Promise.resolve();
    this._appliedGeneration = 0;
    this._requestedAutoConnect = autoConnect;

    this.topology = new SentinelTopology(this.sentinels, this.masterName, {
      ...sentinelConfig,
      mapEndpoint: sentinelConfig.mapEndpoint || options.mapEndpoint,
      sentinelOptions: {
        profile: options.profile,
        username: sentinelConfig.username,
        password: sentinelConfig.password,
        tls: sentinelConfig.tls,
        connectTimeout: sentinelConfig.connectTimeout || options.connectTimeout,
        protocol: sentinelConfig.protocol || 2,
        bootstrap: { setInfo: false, ...(sentinelConfig.bootstrap || {}) },
      },
      masterOptions: {
        ...baseOptions,
        autoConnect: false,
        lazyConnect: true,
        autoReconnect: false,
        publisher: { enabled: false },
        roles: { enabled: false },
      },
    });

    this.topology.on('change', (event) => {
      this._handleTopologyChange(event).catch((error) => this._emitSafe('sentinel:error', error));
    });
    this.topology.on('retry', (info) => this._emitSafe('reconnecting', { source: 'sentinel', ...info }));
    this.topology.on('sentinel:error', (info) => this._emitSafe('sentinel:node-error', info));
    this.topology.on('poll:error', (error) => this._emitSafe('sentinel:poll-error', error));
    this.topology.on('error', (error) => this._emitSafe('sentinel:error', error));

    this.connection.on('disconnect', () => {
      if (!this._sentinelClosed && !this._closing) void this._recoverFromDisconnect();
    });

    if (autoConnect) queueMicrotask(() => this.connect());
  }

  connect() {
    if (this._sentinelClosed) {
      this._sentinelClosed = false;
      this._closed = false;
    }
    if (!this._sentinelConnectPromise && !this.isReady()) {
      this._sentinelConnectPromise = this._connectThroughSentinel()
        .catch((error) => {
          if (this.listenerCount('error')) this.emit('error', error);
          else this._emitSafe('sentinel:error', error);
          throw error;
        })
        .finally(() => { this._sentinelConnectPromise = null; });
      this._sentinelConnectPromise.catch(() => {});
    }
    return this;
  }

  async connectAsync() {
    if (this.isReady()) return this;
    this.connect();
    await this._sentinelConnectPromise;
    return this;
  }

  async _connectThroughSentinel() {
    this.status = 'resolving';
    const endpoint = await this.topology.resolve({ source: 'connect', force: true });
    await this._applyMaster(endpoint, { reconnect: false, generation: this.topology.generation, source: 'connect' });
    RawNodeRedis.prototype.connect.call(this);
    await this.connection.connectAsync({ timeoutMs: this.options.connectTimeout });
    await this.topology.start();
    this.status = 'ready';
    return this;
  }

  _handleTopologyChange(event) {
    const task = this._topologyApplyPromise.then(async () => {
      if (event.generation <= this._appliedGeneration) return this.topology.current;
      return this._applyMaster(event.endpoint, {
        reconnect: this.connection?.socket != null || this.isReady(),
        generation: event.generation,
        source: event.metadata?.source || event.source || 'sentinel-change',
        previous: event.previous,
      });
    });
    this._topologyApplyPromise = task.catch(() => {});
    return task;
  }

  async _applyMaster(endpoint, options = {}) {
    if (!endpoint) throw new RedisTopologyError('Redis Sentinel resolved an empty master endpoint.', { code: 'REDIS_SENTINEL_MASTER_NOT_FOUND' });
    const previous = { host: this.options.host, port: this.options.port };
    const changed = endpointId(previous) !== endpointId(endpoint);
    if (changed) {
      this.scripts?.markUnloaded?.();
      this.functions?.invalidate?.();
    }

    this.options.host = endpoint.host;
    this.options.port = endpoint.port;
    this.options.path = endpoint.path;
    this.options.tls = endpoint.tls || this.options.tls;

    // Leases and blocking commands are connection-affine. Destroy all role
    // pools before exposing the new generation so no stale master connection
    // can be returned to application code.
    if (changed && this._rolePools.size) {
      await Promise.allSettled(Array.from(this._rolePools.values(), (pool) => pool.close({ force: true })));
      this._rolePools.clear();
    }

    const reconnect = options.reconnect === true;
    this.connection.setEndpoint(endpoint, { reconnect });
    if (this.publisher) this.publisher.setEndpoint(endpoint, { reconnect });
    if (changed) await this.pubsub?.setEndpoint?.(endpoint, { reconnect: true, timeoutMs: 500 });
    if (reconnect) {
      await this.connection.connectAsync({ timeoutMs: this.options.connectTimeout });
    }

    this._appliedGeneration = Math.max(this._appliedGeneration, Number(options.generation || 0));
    this._observability.record('sentinel:master', {
      endpoint,
      previous,
      changed,
      generation: this._appliedGeneration,
      source: options.source,
    });
    this._emitSafe(changed ? 'sentinel:switch-master' : 'sentinel:master', {
      endpoint,
      previous,
      generation: this._appliedGeneration,
      source: options.source,
    });
    return endpoint;
  }

  async _recoverFromDisconnect() {
    if (this._failoverPromise || this._sentinelClosed) return this._failoverPromise;
    this.status = 'reconnecting';
    this._failoverPromise = (async () => {
      const endpoint = await this.topology.retryResolve({ source: 'disconnect' });
      await this._applyMaster(endpoint, {
        reconnect: false,
        generation: this.topology.generation,
        source: 'disconnect',
      });
      RawNodeRedis.prototype.connect.call(this);
      await this.connection.connectAsync({ timeoutMs: this.options.connectTimeout });
      this.status = 'ready';
      this._emitSafe('sentinel:recovered', { endpoint, generation: this.topology.generation });
      return this;
    })().finally(() => { this._failoverPromise = null; });
    return this._failoverPromise;
  }

  async refreshTopology(options = {}) {
    const endpoint = await this.topology.resolve({
      source: options.source || 'manual-refresh',
      force: options.force !== false,
      quorum: options.quorum,
    });
    await this._handleTopologyChange({
      endpoint,
      generation: this.topology.generation,
      source: options.source || 'manual-refresh',
    });
    return endpoint;
  }

  duplicate(overrides = {}) {
    // Role clients inherit the currently verified master endpoint. Pools are
    // destroyed and rebuilt automatically whenever the topology generation
    // changes, keeping this hot path lightweight and failover-safe.
    return new RawNodeRedis({
      ...this.options,
      ...this.topology.current,
      ...overrides,
      driver: 'standalone',
      autoConnect: overrides.autoConnect ?? false,
      lazyConnect: overrides.lazyConnect ?? true,
      autoReconnect: false,
      publisher: { ...(this.options.publisher || {}), enabled: false },
      roles: { ...(this.options.roles || {}), enabled: false },
    });
  }

  capabilities() {
    return {
      ...super.capabilities(),
      standalone: false,
      sentinel: true,
      masterName: this.masterName,
      failoverGeneration: this.topology.generation,
    };
  }

  snapshot() {
    return {
      ...super.snapshot(),
      sentinel: this.topology.snapshot(),
      failoverInProgress: !!this._failoverPromise,
    };
  }

  health() {
    const base = super.health();
    const topology = this.topology.snapshot();
    return {
      ...base,
      status: this._failoverPromise ? 'degraded' : base.status,
      sentinel: topology,
      masterVerified: !!topology.current,
    };
  }

  async close(options = {}) {
    if (this._sentinelClosed) return;
    this._sentinelClosed = true;
    await this.topology.stop();
    await super.close(options);
  }

  disconnect() {
    this._sentinelClosed = true;
    void this.topology.stop();
    super.disconnect();
  }
}

export default RedisSentinel;

export { SentinelTopology };
export function createSentinel(sentinels, masterName, options = {}) {
  return new RedisSentinel(sentinels, masterName, options);
}
```

---

# Current Source — `src/redis/topology/SentinelTopology.js`

SHA-256: `e65dc5f8c4c5f43da39e0e7099c715a37fd4c5204c472785bc6ed6b3d3edf50d`

```js
'use strict';
// src/redis/topology/SentinelTopology.js
import { EventEmitter } from 'node:events';
import { RawNodeRedis } from '../client.js';
import { RedisTopologyError } from '../public/errors.js';
import { endpointId, mapEndpoint, parseRedisAddress } from './Endpoint.js';

function text(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

function normalizeSentinels(input) {
  const list = Array.isArray(input) ? input : [input];
  return list.filter(Boolean).map((item) => parseRedisAddress(item, 26379));
}

function jitter(delay, ratio = 0.15) {
  const spread = Math.max(0, delay * ratio);
  return Math.max(0, Math.floor(delay + Math.random() * spread * 2 - spread));
}

export class SentinelTopology extends EventEmitter {
  constructor(sentinels, masterName, options = {}) {
    super();
    this.sentinels = normalizeSentinels(sentinels);
    if (!this.sentinels.length) throw new RedisTopologyError('At least one Redis Sentinel endpoint is required.', { code: 'REDIS_SENTINEL_ENDPOINTS_REQUIRED' });
    if (!masterName) throw new RedisTopologyError('Redis Sentinel masterName is required.', { code: 'REDIS_SENTINEL_MASTER_REQUIRED' });

    this.masterName = String(masterName);
    this.options = {
      quorum: 1,
      pollIntervalMs: 10_000,
      connectTimeoutMs: 5_000,
      commandTimeoutMs: 5_000,
      retryDelayMs: 250,
      retryDelayMaxMs: 5_000,
      retryJitterRatio: 0.15,
      subscribeSwitchMaster: true,
      verifyRole: true,
      ...options,
    };
    this.current = null;
    this.generation = 0;
    this.updatedAt = 0;
    this.clients = new Map();
    this.subscriptions = [];
    this._pollTimer = null;
    this._resolvePromise = null;
    this._closed = false;
    this._attempt = 0;
    this.stats = {
      resolutions: 0,
      resolutionErrors: 0,
      switches: 0,
      polls: 0,
      switchMessages: 0,
      verificationFailures: 0,
    };
  }

  async resolve(options = {}) {
    if (this._resolvePromise && !options.force) return this._resolvePromise;
    const task = this._resolve(options);
    const wrapped = task.finally(() => {
      if (this._resolvePromise === wrapped) this._resolvePromise = null;
    });
    this._resolvePromise = wrapped;
    return wrapped;
  }

  async _resolve(options = {}) {
    if (this._closed) throw new RedisTopologyError('Redis Sentinel topology is closed.', { code: 'REDIS_SENTINEL_CLOSED' });
    this.stats.resolutions++;
    const results = await Promise.allSettled(this.sentinels.map(async (sentinel) => {
      const client = await this._sentinelClient(sentinel);
      const reply = await client.sendCommand(['SENTINEL', 'GET-MASTER-ADDR-BY-NAME', this.masterName], {
        timeoutMs: this.options.commandTimeoutMs,
        dedicated: false,
      });
      if (!Array.isArray(reply) || reply.length < 2) {
        throw new RedisTopologyError(`Sentinel ${endpointId(sentinel)} returned no master for ${this.masterName}.`, {
          code: 'REDIS_SENTINEL_MASTER_NOT_FOUND',
        });
      }
      const announced = { host: text(reply[0]), port: Number(text(reply[1])) || 6379 };
      const endpoint = mapEndpoint(announced, this.options.mapEndpoint, {
        masterName: this.masterName,
        sentinel,
        announced,
      });
      return { sentinel, endpoint, announced };
    }));

    const votes = new Map();
    const errors = [];
    for (let index = 0; index < results.length; index++) {
      const result = results[index];
      if (result.status === 'fulfilled') {
        const id = endpointId(result.value.endpoint);
        let vote = votes.get(id);
        if (!vote) votes.set(id, (vote = { ...result.value, id, votes: 0, voters: [] }));
        vote.votes++;
        vote.voters.push(endpointId(result.value.sentinel));
      } else {
        errors.push({ sentinel: endpointId(this.sentinels[index]), error: result.reason?.message || String(result.reason) });
      }
    }

    const candidates = Array.from(votes.values()).sort((a, b) => b.votes - a.votes);
    const winner = candidates[0];
    const quorum = Math.max(1, Number(options.quorum || this.options.quorum));
    if (!winner || winner.votes < quorum) {
      this.stats.resolutionErrors++;
      throw new RedisTopologyError(`Redis Sentinel quorum was not reached for master ${this.masterName}.`, {
        code: 'REDIS_SENTINEL_QUORUM_FAILED',
        details: { quorum, candidates, errors },
      });
    }

    if (this.options.verifyRole !== false) await this._verifyMaster(winner.endpoint);
    return this._accept(winner.endpoint, {
      source: options.source || 'sentinel-query',
      votes: winner.votes,
      voters: winner.voters,
      announced: winner.announced,
    });
  }

  async start() {
    if (this._closed) return;
    if (this.options.subscribeSwitchMaster !== false && !this.subscriptions.length) {
      await Promise.allSettled(this.sentinels.map(async (sentinel) => {
        const client = await this._sentinelClient(sentinel);
        const subscription = client.subscribe('+switch-master', (payload) => {
          this._handleSwitchMaster(payload, sentinel).catch((error) => this.emit('error', error));
        });
        this.subscriptions.push(subscription);
        await subscription.ready?.();
      }));
    }
    const interval = Number(this.options.pollIntervalMs);
    if (interval > 0 && !this._pollTimer) {
      this._pollTimer = setInterval(() => {
        this.stats.polls++;
        this.resolve({ source: 'poll', force: true }).catch((error) => this.emit('poll:error', error));
      }, interval);
      this._pollTimer.unref?.();
    }
  }

  async stop() {
    this._closed = true;
    if (this._pollTimer) clearInterval(this._pollTimer);
    this._pollTimer = null;
    await Promise.allSettled(this.subscriptions.splice(0).map((subscription) => subscription.unsubscribe?.() || subscription?.()));
    const clients = Array.from(this.clients.values());
    this.clients.clear();
    await Promise.allSettled(clients.map((client) => client.close?.({ drain: false, timeoutMs: 1_000 })));
  }

  async retryResolve(options = {}) {
    let lastError;
    const maxAttempts = Math.max(1, Number(options.maxAttempts || Infinity));
    while (!this._closed && this._attempt < maxAttempts) {
      this._attempt++;
      try {
        const endpoint = await this.resolve({ source: options.source || 'retry', force: true });
        this._attempt = 0;
        return endpoint;
      } catch (error) {
        lastError = error;
        const raw = Math.min(Number(this.options.retryDelayMaxMs), Number(this.options.retryDelayMs) * (2 ** Math.min(10, this._attempt - 1)));
        const delay = jitter(raw, Number(this.options.retryJitterRatio));
        this.emit('retry', { attempt: this._attempt, delay, error });
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, delay);
          timer.unref?.();
        });
      }
    }
    throw lastError || new RedisTopologyError('Redis Sentinel resolution stopped.', { code: 'REDIS_SENTINEL_RESOLUTION_STOPPED' });
  }

  snapshot() {
    return {
      masterName: this.masterName,
      current: this.current ? { ...this.current } : null,
      generation: this.generation,
      updatedAt: this.updatedAt,
      ageMs: this.updatedAt ? Date.now() - this.updatedAt : null,
      sentinels: this.sentinels.map((endpoint) => ({ ...endpoint })),
      connectedSentinels: this.clients.size,
      stats: { ...this.stats },
    };
  }

  async _sentinelClient(endpoint) {
    const id = endpointId(endpoint);
    let client = this.clients.get(id);
    if (client && client.isReady?.()) return client;
    if (client) this.clients.delete(id);

    const sentinelOptions = this.options.sentinelOptions || {};
    client = new RawNodeRedis({
      ...sentinelOptions,
      ...endpoint,
      driver: 'standalone',
      autoConnect: false,
      lazyConnect: true,
      autoReconnect: true,
      profile: sentinelOptions.profile || 'enterprise',
      protocol: sentinelOptions.protocol || 2,
      username: sentinelOptions.username,
      password: sentinelOptions.password,
      tls: sentinelOptions.tls,
      database: 0,
      bootstrap: { ...(sentinelOptions.bootstrap || {}), setInfo: false },
      publisher: { enabled: false },
      roles: { enabled: false },
    });
    client.on('error', (error) => this.emit('sentinel:error', { sentinel: endpoint, error }));
    await client.connectAsync({ timeoutMs: this.options.connectTimeoutMs });
    this.clients.set(id, client);
    return client;
  }

  async _verifyMaster(endpoint) {
    const masterOptions = this.options.masterOptions || {};
    const client = new RawNodeRedis({
      ...masterOptions,
      ...endpoint,
      driver: 'standalone',
      autoConnect: false,
      lazyConnect: true,
      autoReconnect: false,
      bootstrap: { ...(masterOptions.bootstrap || {}), setInfo: false },
      publisher: { enabled: false },
      roles: { enabled: false },
    });
    try {
      await client.connectAsync({ timeoutMs: this.options.connectTimeoutMs });
      const role = await client.sendCommand(['ROLE'], { timeoutMs: this.options.commandTimeoutMs, dedicated: false });
      const actual = Array.isArray(role) ? text(role[0]).toLowerCase() : '';
      if (actual !== 'master') {
        this.stats.verificationFailures++;
        throw new RedisTopologyError(`Sentinel candidate ${endpointId(endpoint)} reported ROLE ${actual || 'unknown'}.`, {
          code: 'REDIS_SENTINEL_ROLE_MISMATCH',
          details: { expected: 'master', actual },
        });
      }
    } finally {
      await client.close({ drain: false, timeoutMs: 500 }).catch(() => client.disconnect());
    }
  }

  _accept(endpoint, metadata = {}) {
    const changed = !this.current || endpointId(this.current) !== endpointId(endpoint);
    const previous = this.current;
    this.current = Object.freeze({ ...endpoint });
    this.updatedAt = Date.now();
    if (changed) {
      this.generation++;
      if (previous) this.stats.switches++;
      const event = { endpoint: this.current, previous, generation: this.generation, metadata };
      this.emit('change', event);
    }
    this.emit('resolved', { endpoint: this.current, generation: this.generation, metadata });
    return this.current;
  }

  async _handleSwitchMaster(payload, sentinel) {
    this.stats.switchMessages++;
    const parts = text(payload).trim().split(/\s+/);
    if (parts.length < 5 || parts[0] !== this.masterName) return;
    const announced = { host: parts[3], port: Number(parts[4]) || 6379 };
    const endpoint = mapEndpoint(announced, this.options.mapEndpoint, {
      masterName: this.masterName,
      sentinel,
      announced,
      source: '+switch-master',
    });
    if (this.options.verifyRole !== false) await this._verifyMaster(endpoint);
    this._accept(endpoint, { source: '+switch-master', sentinel: endpointId(sentinel), announced });
  }
}

export default SentinelTopology;
```

---

# Current Source — `src/redis/topology/Endpoint.js`

SHA-256: `efe5d05b7870e7d96f118bff9848a5b5afe91b48f34ead513bbcf7891dd7f4d7`

```js
'use strict';
// src/redis/topology/Endpoint.js
import { RedisTopologyError } from '../public/errors.js';

function text(value) {
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  return value == null ? '' : String(value);
}

export function parseRedisAddress(input, defaultPort = 6379) {
  if (!input) throw new RedisTopologyError('Redis endpoint is empty.', { code: 'REDIS_ENDPOINT_INVALID' });
  if (typeof input === 'object' && !Buffer.isBuffer(input)) {
    const host = text(input.host || input.hostname || input.ip || input.address);
    const port = Number(input.port ?? defaultPort);
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new RedisTopologyError('Redis endpoint object is invalid.', { code: 'REDIS_ENDPOINT_INVALID', details: input });
    }
    return { host, port };
  }

  let value = text(input).trim();
  if (!value) throw new RedisTopologyError('Redis endpoint is empty.', { code: 'REDIS_ENDPOINT_INVALID' });

  // Redis redirections may append an announced node id: host:port@bus-port.
  const at = value.indexOf('@');
  if (at !== -1) value = value.slice(0, at);

  if (value.startsWith('[')) {
    const match = /^\[([^\]]+)\](?::(\d+))?$/.exec(value);
    if (!match) throw new RedisTopologyError(`Invalid bracketed Redis endpoint: ${value}`, { code: 'REDIS_ENDPOINT_INVALID' });
    const port = Number(match[2] || defaultPort);
    return { host: match[1], port };
  }

  const lastColon = value.lastIndexOf(':');
  if (lastColon === -1) return { host: value, port: defaultPort };
  const possiblePort = value.slice(lastColon + 1);
  if (!/^\d+$/.test(possiblePort)) return { host: value, port: defaultPort };
  const port = Number(possiblePort);
  const host = value.slice(0, lastColon);
  if (!host || port < 1 || port > 65535) {
    throw new RedisTopologyError(`Invalid Redis endpoint: ${value}`, { code: 'REDIS_ENDPOINT_INVALID' });
  }
  return { host, port };
}

export function endpointId(endpoint) {
  const { host, port } = parseRedisAddress(endpoint);
  const printable = host.includes(':') ? `[${host}]` : host;
  return `${printable}:${port}`;
}

export function mapEndpoint(endpoint, mapper, context = {}) {
  const normalized = parseRedisAddress(endpoint);
  if (typeof mapper !== 'function') return normalized;
  const mapped = mapper({ ...normalized, ...context });
  return mapped ? parseRedisAddress(mapped, normalized.port) : normalized;
}

export function parseRedirection(message) {
  const match = /(?:^|\s)(MOVED|ASK)\s+(\d+)\s+([^\s]+)/i.exec(text(message));
  if (!match) return null;
  return {
    type: match[1].toUpperCase(),
    slot: Number(match[2]),
    endpoint: parseRedisAddress(match[3]),
    rawEndpoint: match[3],
  };
}

export function textValue(value) { return text(value); }
```

---

# Current Source — `src/redis/public/errors.js`

SHA-256: `ab710d3e170313ca8bc85f2e3e51903e7023dd0926eff0de3f90f8d9431906c6`

```js
'use strict';

/**
 * Base error for every public RawNode Redis failure.
 *
 * The delivery field answers the most important retry question:
 * - not_admitted: never entered a transport queue
 * - queued_offline: retained locally but not written
 * - not_written: rejected before any socket write
 * - possibly_written: bytes may have reached Redis
 * - reply_received: Redis replied (success or error)
 */
export class RawNodeRedisError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || 'RawNodeRedisError';
    this.code = options.code || 'REDIS_CLIENT_ERROR';
    this.command = options.command;
    this.pending = options.pending;
    this.fatal = options.fatal === true;
    this.delivery = options.delivery;
    this.ambiguous = options.ambiguous === true || options.delivery === 'possibly_written';
    this.retryable = options.retryable === true;
    this.details = options.details || null;
    this.status = options.status;
    this.node = options.node;
    this.slot = options.slot;
    this.routeHistory = options.routeHistory;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      command: this.command,
      fatal: this.fatal,
      delivery: this.delivery,
      ambiguous: this.ambiguous,
      retryable: this.retryable,
      status: this.status,
      node: this.node,
      slot: this.slot,
      details: this.details,
      routeHistory: this.routeHistory,
    };
  }
}

export class RedisConfigurationError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisConfigurationError', code: options.code || 'REDIS_CONFIG_INVALID' });
  }
}

export class RedisCommandError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisCommandError', code: options.code || 'REDIS_COMMAND_ERROR' });
  }
}

export class RedisCommandPolicyError extends RedisCommandError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisCommandPolicyError', code: options.code || 'REDIS_COMMAND_DENIED' });
  }
}

export class RedisTimeoutError extends RedisCommandError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisTimeoutError', code: options.code || 'REDIS_COMMAND_TIMEOUT' });
  }
}

export class RedisAbortError extends RedisCommandError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisAbortError', code: options.code || 'REDIS_COMMAND_ABORTED' });
  }
}

export class RedisDeliveryError extends RedisCommandError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      name: 'RedisDeliveryError',
      code: options.code || 'REDIS_DELIVERY_ERROR',
      ambiguous: options.ambiguous === true || options.delivery === 'possibly_written',
    });
  }
}

export class RedisTopologyError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisTopologyError', code: options.code || 'REDIS_TOPOLOGY_ERROR' });
  }
}

export class RedisPoolError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisPoolError', code: options.code || 'REDIS_POOL_ERROR' });
  }
}

export class RedisDoctorError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisDoctorError', code: options.code || 'REDIS_DOCTOR_ERROR' });
  }
}

export function wrapRedisError(error, options = {}) {
  if (error instanceof RawNodeRedisError) {
    if (options.delivery !== undefined && error.delivery === undefined) error.delivery = options.delivery;
    if (options.command !== undefined && error.command === undefined) error.command = options.command;
    if (options.retryable !== undefined && error.retryable === false) error.retryable = options.retryable === true;
    if (options.delivery === 'possibly_written') error.ambiguous = true;
    return error;
  }

  return new RawNodeRedisError(error?.message || String(error), {
    ...options,
    code: options.code || error?.code || 'REDIS_CLIENT_ERROR',
    cause: error,
  });
}

export function deliveryError(message, delivery, options = {}) {
  return new RedisDeliveryError(message, {
    ...options,
    delivery,
    ambiguous: delivery === 'possibly_written',
  });
}
```

---

# Current Source — `src/redis/config/options.js`

SHA-256: `c971f171e17785bc061f3ebbdc712aa87f95c589859de3d6e20e40364d20fde2`

```js
'use strict';
// src/redis/config/options.js
import { isIP } from 'node:net';
import { RedisConfigurationError } from '../public/errors.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);

const COMPAT_PROFILE = Object.freeze({
  profile: 'compat',
  protocol: 2,
  failFastWhenClosed: true,
  commandPolicy: { mode: 'compat', dangerous: 'allow', unknownClusterKeys: 'fallback' },
  roles: { enabled: false },
  timeouts: {
    defaultMs: 0,
    maxTombstones: 10_000,
    maxTombstoneAgeMs: 60_000,
    disconnectOnTombstonePressure: false,
  },
  observability: {
    enabled: false,
    metrics: true,
    historyLimit: 512,
    slowCommandMs: 100,
    prometheusPrefix: 'rawnode_redis',
  },
  gracefulShutdown: { enabled: false, timeoutMs: 5_000 },
  security: { redact: true, requireTlsForPassword: false },
  bootstrap: { hello: false, setInfo: false, ignoreUnsupported: true },
});

const ENTERPRISE_PROFILE = Object.freeze({
  profile: 'enterprise',
  protocol: 2,
  failFastWhenClosed: true,
  commandPolicy: { mode: 'strict', dangerous: 'deny', unknownClusterKeys: 'reject' },
  roles: {
    enabled: true,
    transaction: { min: 0, max: 8, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 2_048 },
    blocking: { min: 0, max: 16, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 4_096 },
    monitor: { min: 0, max: 1, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 32 },
    topology: { min: 0, max: 2, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 128 },
  },
  timeouts: {
    defaultMs: 5_000,
    maxTombstones: 10_000,
    maxTombstoneAgeMs: 60_000,
    disconnectOnTombstonePressure: true,
  },
  observability: {
    enabled: true,
    metrics: true,
    historyLimit: 2_048,
    slowCommandMs: 50,
    prometheusPrefix: 'rawnode_redis',
  },
  gracefulShutdown: { enabled: true, timeoutMs: 15_000 },
  security: { redact: true, requireTlsForPassword: false },
  bootstrap: { hello: false, setInfo: true, ignoreUnsupported: true },
});

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function deepMerge(...sources) {
  const out = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value)) {
        out[key] = deepMerge(isPlainObject(out[key]) ? out[key] : {}, value);
      } else if (Array.isArray(value)) {
        out[key] = value.slice();
      } else {
        out[key] = value;
      }
    }
  }
  return out;
}

function decode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function normalizeProtocol(value, fallback = 2) {
  if (value === 'RESP3' || value === 'resp3' || Number(value) === 3) return 3;
  if (value === 'RESP2' || value === 'resp2' || Number(value) === 2) return 2;
  return fallback;
}

function normalizeDb(pathname, fallback = 0) {
  if (!pathname || pathname === '/') return fallback;
  const raw = pathname.replace(/^\/+/, '').split('/')[0];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

function normalizeHost(value, fallback = '127.0.0.1') {
  const host = String(value || fallback).trim();
  if (host.startsWith('[') && host.endsWith(']')) return host.slice(1, -1);
  return host || fallback;
}

export function parseRedisEndpoint(input, defaults = {}) {
  if (!input) return { ...defaults };

  if (typeof input === 'object' && !(input instanceof URL)) {
    return { ...defaults, ...input };
  }

  const raw = input instanceof URL ? input.href : String(input).trim();
  if (!raw) return { ...defaults };

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    if (raw.startsWith('/')) return { ...defaults, path: raw };

    const bracket = /^\[([^\]]+)\](?::(\d+))?$/.exec(raw);
    if (bracket) {
      return { ...defaults, host: bracket[1], port: Number(bracket[2] || defaults.port || 6379) };
    }

    const lastColon = raw.lastIndexOf(':');
    if (lastColon > 0 && raw.indexOf(':') === lastColon) {
      const host = raw.slice(0, lastColon);
      const port = Number(raw.slice(lastColon + 1));
      return { ...defaults, host, port: Number.isFinite(port) ? port : (defaults.port || 6379) };
    }

    return { ...defaults, host: raw };
  }

  const url = new URL(raw);
  if (!['redis:', 'rediss:', 'redis+unix:'].includes(url.protocol)) {
    throw new RedisConfigurationError(`Unsupported Redis URL protocol: ${url.protocol}`, {
      code: 'REDIS_URL_PROTOCOL_UNSUPPORTED',
    });
  }

  const out = { ...defaults, url: raw };
  if (url.protocol === 'redis+unix:') {
    out.path = decode(url.pathname);
  } else {
    out.host = normalizeHost(url.hostname, defaults.host || '127.0.0.1');
    out.port = url.port ? Number(url.port) : (defaults.port || 6379);
    out.database = normalizeDb(url.pathname, defaults.database);
  }

  if (url.username) out.username = decode(url.username);
  if (url.password) out.password = decode(url.password);

  if (url.protocol === 'rediss:') {
    out.tls = isPlainObject(defaults.tls) ? { ...defaults.tls, enabled: true } : { enabled: true };
  }

  for (const [key, value] of url.searchParams) {
    switch (key.toLowerCase()) {
      case 'protocol': out.protocol = normalizeProtocol(value, out.protocol || 2); break;
      case 'family': out.family = Number(value) || undefined; break;
      case 'connecttimeout': out.connectTimeout = Number(value); break;
      case 'sockettimeout': out.socketTimeout = Number(value); break;
      case 'name': out.name = value; break;
      case 'db': out.database = Math.max(0, Number(value) || 0); break;
      default: break;
    }
  }

  return out;
}

function normalizeTls(tls, host) {
  if (tls === true) return { enabled: true, servername: isIP(host) ? undefined : host };
  if (!tls || tls === false) return null;
  const out = { ...tls, enabled: tls.enabled !== false };
  if (out.enabled && out.servername === undefined && host && !isIP(host)) out.servername = host;
  return out.enabled ? out : null;
}

function normalizeBoolean(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(value, fallback, min = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= min ? Math.floor(n) : fallback;
}

function normalizePublisher(source = {}) {
  if (source === true) return { enabled: true, replyOff: true, writeOnly: true };
  if (!isPlainObject(source)) return { enabled: false };
  return {
    ...source,
    enabled: source.enabled === true,
    replyOff: source.replyOff !== false,
    writeOnly: source.writeOnly !== false,
    fallbackToMain: source.fallbackToMain !== false,
    useForPublish: source.useForPublish === true,
  };
}

export function normalizeRedisOptions(input = {}) {
  const source = typeof input === 'string' || input instanceof URL
    ? { url: input }
    : deepMerge(input || {});

  const profileName = String(source.profile || 'compat').toLowerCase();
  const profile = profileName === 'enterprise' ? ENTERPRISE_PROFILE : COMPAT_PROFILE;
  const fromUrl = source.url ? parseRedisEndpoint(source.url) : {};
  const options = deepMerge(profile, fromUrl, source);

  options.profile = profileName === 'enterprise' ? 'enterprise' : 'compat';
  options.driver = String(options.driver || 'standalone').toLowerCase();
  options.protocol = normalizeProtocol(options.protocol, profile.protocol);
  options.host = normalizeHost(options.host, '127.0.0.1');
  options.port = int(options.port, 6379, 1);
  options.database = Number.isInteger(Number(options.database ?? options.db))
    ? Math.max(0, Number(options.database ?? options.db))
    : 0;
  options.db = options.database;
  options.username = options.username != null ? String(options.username) : undefined;
  options.password = options.password != null ? String(options.password) : undefined;
  options.name = options.name || options.clientName || undefined;
  options.tls = normalizeTls(options.tls, options.host);
  options.autoConnect = options.autoConnect !== false;
  options.lazyConnect = options.lazyConnect === true;
  options.observable = options.observable === true || options.observability?.enabled === true;
  options.failFastWhenClosed = options.failFastWhenClosed !== false;
  options.security = deepMerge(profile.security || {}, options.security || {});
  options.commandPolicy = deepMerge(profile.commandPolicy || {}, options.commandPolicy || {});
  options.roles = deepMerge(profile.roles || {}, options.roles || {});
  options.timeouts = deepMerge(profile.timeouts || {}, options.timeouts || {});
  if (source.commandTimeout != null || source.commandTimeoutMs != null) {
    options.timeouts.defaultMs = int(source.commandTimeout ?? source.commandTimeoutMs, options.timeouts.defaultMs, 0);
  }
  options.observability = deepMerge(profile.observability || {}, options.observability || {});
  options.gracefulShutdown = deepMerge(profile.gracefulShutdown || {}, options.gracefulShutdown || {});
  options.clientInfo = deepMerge({ libraryName: 'rawnode', libraryVersion: '2.0.0-enterprise' }, options.clientInfo || {});
  options.bootstrap = deepMerge(profile.bootstrap || {}, options.bootstrap || {});
  options.bootstrap.hello = options.bootstrap.hello === true || options.protocol === 3;
  options.publisher = normalizePublisher(options.publisher);
  options.pubsub = deepMerge({ poolSize: 1, returnBuffers: undefined, maxHandlerConcurrency: 64, maxBacklog: 10_000 }, options.pubsub || {});
  options.parserOptions = deepMerge(options.parserOptions || options.parser || {}, {
    protocol: options.protocol === 3 ? 'RESP3' : 'RESP2',
  });
  options.maxOfflineQueue = int(options.maxOfflineQueue, 1_000, 0);
  options.maxOfflineQueueBytes = int(options.maxOfflineQueueBytes, 64 * 1024 * 1024, 0);
  options.maxPendingCommands = int(options.maxPendingCommands, 0, 0);
  options.tracking = deepMerge({ enabled: false, mode: 'optin', noloop: true, cache: { maxEntries: 10_000, maxBytes: 64 * 1024 * 1024 } }, options.tracking || {});
  options.health = deepMerge({ maxPendingCommands: options.maxPendingCommands || 10_000, maxTopologyAgeMs: 90_000 }, options.health || {});
  options.unrefTimers = normalizeBoolean(options.unrefTimers, options.profile === 'enterprise');

  if (options.security.requireTlsForPassword && options.password && !options.tls && !options.path) {
    throw new RedisConfigurationError('Redis password authentication requires TLS under the active security policy.', {
      code: 'REDIS_TLS_REQUIRED',
    });
  }

  return options;
}

export function validateRedisOptions(input = {}) {
  const errors = [];
  let options;

  try {
    options = normalizeRedisOptions(input);
  } catch (error) {
    return {
      ok: false,
      errors: [{ code: error.code || 'REDIS_CONFIG_INVALID', message: error.message }],
      options: null,
    };
  }

  if (!options.path && !options.host) errors.push({ code: 'REDIS_HOST_REQUIRED', message: 'Redis host is required.' });
  if (!options.path && (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535)) {
    errors.push({ code: 'REDIS_PORT_INVALID', message: 'Redis port must be between 1 and 65535.' });
  }
  if (![2, 3].includes(options.protocol)) errors.push({ code: 'REDIS_PROTOCOL_INVALID', message: 'Redis protocol must be RESP2 or RESP3.' });
  if (options.database < 0) errors.push({ code: 'REDIS_DATABASE_INVALID', message: 'Redis database must be non-negative.' });
  if (!['error', 'drop-oldest', 'drop-newest'].includes(options.offlineQueueStrategy || 'error')) {
    errors.push({ code: 'REDIS_OFFLINE_STRATEGY_INVALID', message: 'offlineQueueStrategy must be error, drop-oldest, or drop-newest.' });
  }

  return { ok: errors.length === 0, errors, options };
}

export function safeRedisOptions(input = {}) {
  const options = normalizeRedisOptions(input);
  const out = deepMerge(options);

  if (out.password) out.password = '[redacted]';
  if (out.url) out.url = '[redacted-url]';
  if (out.tls?.key) out.tls.key = '[redacted]';
  if (out.tls?.pfx) out.tls.pfx = '[redacted]';
  if (out.sentinel?.password) out.sentinel.password = '[redacted]';
  if (out.sentinel?.tls?.key) out.sentinel.tls.key = '[redacted]';

  return out;
}

export { COMPAT_PROFILE, ENTERPRISE_PROFILE };


export function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || value instanceof ArrayBuffer || seen.has(value)) return value;
  seen.add(value);
  for (const item of Object.values(value)) deepFreeze(item, seen);
  return Object.freeze(value);
}

export class RedisConfiguration {
  constructor(input = {}) {
    this.value = deepFreeze(normalizeRedisOptions(input));
  }

  get profile() { return this.value.profile; }
  get driver() { return this.value.driver; }
  get endpoint() {
    return Object.freeze({
      host: this.value.host,
      port: this.value.port,
      path: this.value.path,
      tls: !!this.value.tls,
      database: this.value.database,
    });
  }
  safe() { return deepFreeze(safeRedisOptions(this.value)); }
  toJSON() { return this.safe(); }
  static validate(input) { return validateRedisOptions(input); }
}

export default RedisConfiguration;
```

---

# Current Source — `src/redis/index.js`

SHA-256: `f1323e2acacc31863cdcc2c01afa129ee7573f706a728331ce42d61ddcb33f7f`

```js
'use strict';

// RawNode Redis public entry point. Every topology exposes the same high-level
// surface; only routing and failover ownership differ internally.

import { IoRedisAdapter } from './skins/ioredis/adapter.js';
import { RedisCluster } from './skins/cluster/index.js';
import { RedisSentinel } from './skins/sentinel/index.js';
import { normalizeRedisOptions, parseRedisEndpoint } from './config/options.js';
import { parseRedisAddress } from './topology/Endpoint.js';
import { RedisConfigurationError } from './public/errors.js';

function normalizeDriver(value) {
  const driver = String(value || 'standalone').trim().toLowerCase();
  if (['single', 'normal', 'default', 'redis'].includes(driver)) return 'standalone';
  if (['redis-cluster', 'clustered'].includes(driver)) return 'cluster';
  if (['redis-sentinel', 'failover'].includes(driver)) return 'sentinel';
  return driver;
}

function normalizeFactoryInput(input, overrides = undefined) {
  if (typeof input === 'string' || input instanceof URL) {
    return { ...(overrides || {}), url: String(input) };
  }
  if (input == null) return { ...(overrides || {}) };
  if (typeof input !== 'object' || Array.isArray(input)) {
    throw new RedisConfigurationError('createClient(options) expects a Redis URL or configuration object.', {
      code: 'REDIS_CONFIG_INVALID',
    });
  }
  return { ...input, ...(overrides || {}) };
}

function normalizeSeed(input, defaultPort = 6379) {
  if (typeof input === 'string' && /^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
    const parsed = parseRedisEndpoint(input, { port: defaultPort });
    if (parsed.path) {
      throw new RedisConfigurationError('Redis Cluster and Sentinel endpoints cannot use Unix-domain socket URLs.', {
        code: 'REDIS_TOPOLOGY_UNIX_SOCKET_UNSUPPORTED',
      });
    }
    return { host: parsed.host, port: parsed.port };
  }
  return parseRedisAddress(input, defaultPort);
}

function normalizeSeedList(input, defaultPort) {
  if (input == null) return [];
  const values = Array.isArray(input)
    ? input
    : String(input).split(',').map((entry) => entry.trim()).filter(Boolean);
  return values.map((entry) => normalizeSeed(entry, defaultPort));
}

function clusterSeeds(options) {
  return normalizeSeedList(
    options.nodes ?? options.startupNodes ?? options.clusterNodes ?? options.cluster?.nodes,
    6379,
  );
}

function sentinelSeeds(options) {
  return normalizeSeedList(
    options.sentinels ?? options.sentinel?.sentinels,
    26379,
  );
}

/**
 * Create a topology-neutral Redis client.
 *
 * Supported inputs:
 *   createClient('redis://user:pass@127.0.0.1:6379/0')
 *   createClient({ profile: 'enterprise', host: '127.0.0.1' })
 *   createClient({ driver: 'cluster', nodes: [...] })
 *   createClient({ driver: 'sentinel', sentinels: [...], masterName: 'main' })
 */
export function createClient(input = {}, overrides = undefined) {
  const source = normalizeFactoryInput(input, overrides);
  const driver = normalizeDriver(source.driver || source.cluster?.enabled && 'cluster' || source.sentinel?.enabled && 'sentinel');

  if (driver === 'cluster') {
    const nodes = clusterSeeds(source);
    if (!nodes.length) {
      throw new RedisConfigurationError('Redis Cluster requires nodes, startupNodes, or cluster.nodes.', {
        code: 'REDIS_CLUSTER_SEEDS_REQUIRED',
      });
    }
    return new RedisCluster(nodes, { ...source, driver: 'cluster' });
  }

  if (driver === 'sentinel') {
    const sentinels = sentinelSeeds(source);
    const masterName = source.masterName ?? source.master ?? source.sentinel?.masterName;
    if (!sentinels.length) {
      throw new RedisConfigurationError('Redis Sentinel requires sentinels or sentinel.sentinels.', {
        code: 'REDIS_SENTINEL_ENDPOINTS_REQUIRED',
      });
    }
    if (!masterName) {
      throw new RedisConfigurationError('Redis Sentinel requires masterName or sentinel.masterName.', {
        code: 'REDIS_SENTINEL_MASTER_REQUIRED',
      });
    }
    return new RedisSentinel(sentinels, masterName, { ...source, driver: 'sentinel' });
  }

  if (driver !== 'standalone') {
    throw new RedisConfigurationError(`Unsupported Redis driver: ${driver}`, {
      code: 'REDIS_DRIVER_UNSUPPORTED',
      details: { driver },
    });
  }

  return new IoRedisAdapter(normalizeRedisOptions({ ...source, driver: 'standalone' }));
}

export function createCluster(nodes, options = {}) {
  return new RedisCluster(normalizeSeedList(nodes, 6379), { ...options, driver: 'cluster' });
}

export function createSentinel(sentinels, masterName, options = {}) {
  return new RedisSentinel(normalizeSeedList(sentinels, 26379), masterName, { ...options, driver: 'sentinel' });
}

export { RawNodeRedis, RawNodeRedisError, RawNodeRedis as Redis } from './client.js';
export { RedisConnection, RedisConnection as Connection, RedisConnectionError, REDIS_CONNECTION_STATUS } from './core/connection.js';
export { IoRedisAdapter } from './skins/ioredis/adapter.js';
export { RedisCluster, RedisCluster as Cluster } from './skins/cluster/index.js';
export { RedisSentinel, RedisSentinel as Sentinel } from './skins/sentinel/index.js';
export { KeyMutationChain } from './skins/fluent/chain.js';
export { TransactionChain } from './skins/fluent/transaction.js';
export { ScriptManager } from './utils/scripts.js';
export { StreamManager } from './utils/streams.js';
export { FunctionManager, RedisFunctionManager } from './features/functions/FunctionManager.js';
export { RedisPrimitives, FencedLockLease } from './features/primitives/index.js';
export { DistributedPrimitives, RedisLease } from './features/primitives/DistributedPrimitives.js';
export { EnterpriseStreams, DeadLetterManager, DelayedStreamQueue } from './features/streams/EnterpriseStreams.js';
export { RedisCodecClient, RedisNamespaceClient, codecs } from './features/codecs/index.js';
export { ClientTrackingCache } from './features/tracking/ClientTrackingCache.js';
export { PubSubManager } from './core/pubsub.js';
export { ConnectionPool, ConnectionLease } from './pool/ConnectionPool.js';
export { ClusterTopology } from './topology/ClusterTopology.js';
export { SentinelTopology } from './topology/SentinelTopology.js';
export { normalizeRedisOptions, parseRedisEndpoint, validateRedisOptions, safeRedisOptions, RedisConfiguration, RedisConfiguration as Configuration } from './config/options.js';
export * from './public/errors.js';
export * from './observability/index.js';
export { RedisDoctor, RedisDoctor as Doctor, runRedisDoctor, formatDoctorReport } from './doctor/index.js';
export { RedisRoleManager, RedisRoleManager as RoleManager  } from './pool/RedisRoleManager.js';
export { RedisNamespaceClient as RedisNamespace } from './features/codecs/index.js';

export default createClient;
```

---

# Current Source — `src/redis/client.js`

SHA-256: `c7c8e0ccf5814228c7a0530aa14f8563ef82b8c5532ca8b047a2b48d614d375e`

```js
'use strict';

// src/redis/client.js

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';

import { RedisConnection } from './core/connection.js';
import {
  encodeCommandParts,
  encodePipeline,
  encodePublish,
  encodePublishBuffer,
} from './utils/encoders.js';

import { KeyMutationChain } from './skins/fluent/chain.js';
import { PubSubManager } from './core/pubsub.js';
import { CommandEnvelope } from './dispatch/CommandEnvelope.js';
import { WireReplyQueue } from './dispatch/WireReplyQueue.js';
import { ScriptManager } from './utils/scripts.js';
import { TransactionChain } from './skins/fluent/transaction.js';
import { StreamManager } from './utils/streams.js';
import { JsonStringifyPool } from './utils/json-stringify-pool.js';
import { normalizeRedisOptions } from './config/options.js';
import { CommandTicket, createTicketError } from './dispatch/CommandTicket.js';
import { ProtocolDemultiplexer } from './protocol/ProtocolDemultiplexer.js';
import { assertCommandAllowed, getCommandMetadata } from './commands/metadata.js';
import { redactRedisCommand, redactError } from './security/redaction.js';
import { RedisHealth, RedisObservability } from './observability/index.js';
import { ConnectionPool } from './pool/ConnectionPool.js';
import { RedisNamespaceClient, RedisCodecClient, codecs } from './features/codecs/index.js';
import { ClientTrackingCache } from './features/tracking/ClientTrackingCache.js';
import { FunctionManager as RedisFunctionManager } from './features/functions/FunctionManager.js';
import { RedisPrimitives } from './features/primitives/index.js';
import { EnterpriseStreams } from './features/streams/EnterpriseStreams.js';
import { installCommandMethods } from './commands/methods.js';
import { RawNodeRedisError as BaseRawNodeRedisError } from './public/errors.js';

export class RawNodeRedisError extends BaseRawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RawNodeRedisError', code: options.code || 'REDIS_CLIENT_ERROR' });
    this.pending = options.pending;
    this.retryClass = options.retryClass;
    this.ticketId = options.ticketId;
  }
}

function createClientMetrics() {
  return {
    createdAt: Date.now(),

    commandsSent: 0,
    commandsResolved: 0,
    commandsRejected: 0,
    redisErrors: 0,
    localErrors: 0,

    pending: 0,
    maxPendingSeen: 0,
    pendingUnderflows: 0,
    lateReplies: 0,
    timeouts: 0,
    aborts: 0,
    ambiguousWrites: 0,
    deniedCommands: 0,
    pushes: 0,

    pipelines: 0,
    pipelineCommands: 0,

    publishes: 0,
    publishBytes: 0,
    publisherWrites: 0,

    pubsubMessages: 0,

    jsonStringifyOffloads: 0,
    jsonStringifySyncFallbacks: 0,

    reconnects: 0,
    disconnects: 0,
    closes: 0,
    destroys: 0,

    lastError: null,
  };
}

function cloneClientMetrics(m, client) {
  return {
    status: client.status,
    ready: client.isReady(),
    commandsSent: m.commandsSent,
    commandsResolved: m.commandsResolved,
    commandsRejected: m.commandsRejected,
    redisErrors: m.redisErrors,
    localErrors: m.localErrors,
    pending: client.pendingQueue?.length || 0,
    maxPendingSeen: m.maxPendingSeen,
    pendingUnderflows: m.pendingUnderflows,
    lateReplies: m.lateReplies,
    timeouts: m.timeouts,
    aborts: m.aborts,
    ambiguousWrites: m.ambiguousWrites,
    deniedCommands: m.deniedCommands,
    pushes: m.pushes,
    pipelines: m.pipelines,
    pipelineCommands: m.pipelineCommands,
    publishes: m.publishes,
    publishBytes: m.publishBytes,
    publisherWrites: m.publisherWrites,
    pubsubMessages: m.pubsubMessages,
    jsonStringifyOffloads: m.jsonStringifyOffloads,
    jsonStringifySyncFallbacks: m.jsonStringifySyncFallbacks,
    reconnects: m.reconnects,
    disconnects: m.disconnects,
    closes: m.closes,
    destroys: m.destroys,
    uptimeMs: Date.now() - m.createdAt,
    lastError: m.lastError,
  };
}

function normalizeCommandName(args, fallback = undefined) {
  if (fallback) return String(fallback).toUpperCase();
  if (!Array.isArray(args) || args.length === 0) return undefined;
  const first = args[0];
  return Buffer.isBuffer(first) ? first.toString('utf8').toUpperCase() : String(first).toUpperCase();
}

function assertCommandArray(args) {
  if (!Array.isArray(args) || args.length === 0) {
    throw new RawNodeRedisError('Redis command must be a non-empty array.', {
      code: 'REDIS_COMMAND_INVALID',
    });
  }
}

function maybeByteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  return Buffer.byteLength(String(value));
}

function redactedCommandPreview(args) {
  return redactRedisCommand(args);
}


export class RawNodeRedis extends EventEmitter {
  constructor(options = {}) {
    super();
    options = normalizeRedisOptions(options);
    this.options = options;
    this.status = 'wait';
    this._closed = false;
    this._destroyed = false;
    this._closing = false;

    const obs = options.observability && typeof options.observability === 'object'
      ? options.observability
      : {};

    this._observable = obs.enabled === true || options.observable === true;
    this._metricsEnabled = obs.metrics !== false;
    this._redactEvents = obs.redact !== false;
    this._eventsDispatcher = obs.events || options.events || null;
    this._logger = obs.logger || options.logger || null;
    this._failFastWhenClosed = options.failFastWhenClosed !== false;

    this._metrics = createClientMetrics();
    this._observability = new RedisObservability({
      ...(options.observability || {}),
      enabled: options.observability?.metrics !== false,
    });
    this._health = new RedisHealth(this, options.health || {});
    this._rolePools = new Map();
    this._tombstoneTimer = null;
    this._tombstoneResetting = false;

    this.connection = new RedisConnection(options);



    // Optional publish-only connection (absurd throughput mode).
    // Uses CLIENT REPLY OFF (by default) to avoid reply traffic + any pendingQueue pressure.
    const pub = (options.publisher && typeof options.publisher === 'object') ? options.publisher : null;

    this._publisherEnabled = !!(pub && pub.enabled);
    this._publisherUseForPublish = !!(pub && pub.useForPublish);
    this._publisherReplyOff = pub ? (pub.replyOff !== false) : true;
    this._publisherFallbackToMain = pub ? (pub.fallbackToMain !== false) : true;
    this._publisherSetName = pub && pub.name ? String(pub.name) : '';

    this.publisher = null;


    if (this._publisherEnabled) {
      const pubOpts = { ...options };
      if (pub && pub.maxOfflineQueue != null) pubOpts.maxOfflineQueue = pub.maxOfflineQueue;

      // Publisher bootstrap is completed before the connection switches to
      // write-only drain mode. This keeps ACL/TLS/SELECT/SETNAME compatible
      // while retaining CLIENT REPLY OFF throughput after readiness.
      pubOpts.writeOnly = (pub && pub.writeOnly === false) ? false : true;
      pubOpts.clientReplyOff = this._publisherReplyOff;
      const publisherName = this._publisherSetName || pubOpts.clientName || pubOpts.name;
      pubOpts.clientName = publisherName;
      pubOpts.name = publisherName;
      pubOpts.role = 'publisher';

      this.publisher = new RedisConnection(pubOpts);

    }


    // Only commands committed to the socket stream enter this FIFO. Offline
    // commands remain in the transport admission queue and cannot steal replies.
    this.pendingQueue = new WireReplyQueue({
      nodePool: true,
      maxPoolSize: 4096,
      metrics: options.observability?.enabled === true,
    });


    this._demux = new ProtocolDemultiplexer({
      emit: (event, payload) => {
        if (event === 'push') this._metrics.pushes++;
        this._emitSafe(event, payload);
      },
      onInvalidation: (keys) => this._trackingCache?.invalidate(keys),
      onPubSub: (frame) => this.pubsub?._handlePushFrame?.(frame),
    });


    // Feature managers wrap the existing high-performance command path.
    this.scripts = new ScriptManager(
      this,
      (options.scripts && typeof options.scripts === 'object') ? options.scripts : {}
    );

    this.streams = new StreamManager(
      this,
      (options.streams && typeof options.streams === 'object') ? options.streams : {}
    );

    this.functions = new RedisFunctionManager(this, options.functions || {});
    this.primitives = new RedisPrimitives(this, options.primitives || {});
    this.enterpriseStreams = new EnterpriseStreams(this, this.streams);
    this._trackingCache = options.tracking?.enabled === true && options.tracking?.cache !== false
      ? new ClientTrackingCache(this, {
          ...(typeof options.tracking.cache === 'object' ? options.tracking.cache : {}),
          mode: options.tracking.mode,
        })
      : null;


    // Optional worker-thread JSON stringify for publishJSON() (huge payloads won’t block the event loop)
    const json = (options.json && typeof options.json === 'object') ? options.json : null;
    const js = (json && typeof json.stringify === 'object') ? json.stringify : null;

    this._jsonStringifyEnabled = !!(js && js.enabled);
    this._jsonStringifyMode = (js && js.mode) || 'auto'; // 'auto' | 'always' | 'never'

    // Auto-heuristics (cheap): decide when to offload WITHOUT actually stringifying.
    this._jsonStringifyThresholdBytes = Math.max(0, (js && js.thresholdBytes) || (64 * 1024));
    this._jsonStringifyArrayThreshold = Math.max(64, (js && js.arrayThreshold) || 4096);
    this._jsonStringifyObjectKeyThreshold = Math.max(16, (js && js.objectKeyThreshold) || 1024);

    // Pool tuning
    this._jsonStringifyWorkers = js && js.workers;
    this._jsonStringifyMaxInFlight = Math.max(128, (js && js.maxInFlight) || 4096);

  

           // 'sync' preserves behavior under pressure; 'reject' makes it “never block” (but can fail publishes).
    this._jsonStringifyOverflow = (js && js.overflow) || 'sync';

    // Worker-side serialization policy only. The pool still owns lifecycle/overflow.
    this._jsonStringifyWorkerOptions =
      (js && js.workerOptions && typeof js.workerOptions === 'object')
        ? js.workerOptions
        : ((js && js.serialization && typeof js.serialization === 'object') ? js.serialization : {});

    // Pool-side scheduling/lifecycle/backpressure options.
    // json-stringify-worker.js still owns the actual serialization policy.
    this._jsonStringifyPoolOptions = {
      workers: this._jsonStringifyWorkers,
      maxInFlight: this._jsonStringifyMaxInFlight,
      maxWorkerInFlight: js && js.maxWorkerInFlight,
      maxQueued: js && js.maxQueued,
      maxQueuedBytes: js && js.maxQueuedBytes,
      overflow: this._jsonStringifyOverflow,
      strategy: js && js.strategy,
      timeoutMs: js && js.timeoutMs,
      closeTimeoutMs: js && js.closeTimeoutMs,
      respawn: js && js.respawn,
      maxRespawnsPerWorker: js && js.maxRespawnsPerWorker,
      respawnWindowMs: js && js.respawnWindowMs,
      respawnBackoffMs: js && js.respawnBackoffMs,
      respawnBackoffMaxMs: js && js.respawnBackoffMaxMs,
      workerOptions: this._jsonStringifyWorkerOptions,
    };

    this._jsonStringifyPool = null;

    this.pubsub = new PubSubManager(options, (event, ...args) => {
      this.emit(event, ...args);
    });

    this._init();
  }
  get ready() {
    return this.isReady();
  }

  isReady() {
    return this.connection?.status === 'ready';
  }

  isConnecting() {
    return this.connection?.isConnecting?.() === true;
  }

  isClosed() {
    return this._closed === true || this._destroyed === true || this.connection?.status === 'closed';
  }

  /** Explicit connect() is useful for lazy and manually managed clients. */
  connect() {
    this._closed = false;
    this._destroyed = false;
    this._closing = false;
    this.status = 'connecting';

    this.connection.connect();

    if (this.publisher && !this.publisher.isReady?.() && !this.publisher.isConnecting?.()) {
      this.publisher.connect();
    }

    return this;
  }

  connectAsync({ timeoutMs = this.options.connectTimeout || 10_000, signal } = {}) {
    if (this.isReady()) return Promise.resolve(this);
    if (signal?.aborted) {
      return Promise.reject(new RawNodeRedisError('Redis connect aborted.', {
        code: 'REDIS_CONNECT_ABORTED',
        delivery: 'not_admitted',
      }));
    }

    this.connect();

    return new Promise((resolve, reject) => {
      let done = false;
      let timer = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('ready', onReady);
        this.off('error', onError);
        signal?.removeEventListener?.('abort', onAbort);
      };
      const finish = (handler, value) => {
        if (done) return;
        done = true;
        cleanup();
        handler(value);
      };
      const onReady = () => finish(resolve, this);
      const onError = (error) => finish(reject, error);
      const onAbort = () => finish(reject, new RawNodeRedisError('Redis connect aborted.', {
        code: 'REDIS_CONNECT_ABORTED',
        delivery: 'not_admitted',
      }));

      this.once('ready', onReady);
      this.once('error', onError);
      signal?.addEventListener?.('abort', onAbort, { once: true });

      if (timeoutMs > 0) {
        timer = setTimeout(() => finish(reject, new RawNodeRedisError(
          `Redis connect timeout after ${timeoutMs}ms.`,
          { code: 'REDIS_CONNECT_TIMEOUT', delivery: 'not_admitted' },
        )), timeoutMs);
        timer.unref?.();
      }

      if (this.isReady()) onReady();
    });
  }

  /** Start a connection-affine Redis transaction. */
  multi(options = {}) {
    return new TransactionChain(this, options);
  }

  transaction(optionsOrHandler = {}, maybeHandler = undefined) {
    if (typeof optionsOrHandler === 'function') {
      return this.withTransaction({}, async ({ tx }) => optionsOrHandler(tx));
    }
    if (typeof maybeHandler === 'function') {
      return this.withTransaction(optionsOrHandler || {}, maybeHandler);
    }
    return new TransactionChain(this, optionsOrHandler || {});
  }

  tx(optionsOrHandler = {}, maybeHandler = undefined) {
    return this.transaction(optionsOrHandler, maybeHandler);
  }

  async withTransaction(options = {}, handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('withTransaction(options, handler) expects a handler function.');
    }

    const retries = Number.isSafeInteger(Number(options.retries))
      ? Math.max(0, Number(options.retries))
      : 0;
    let lastResult;

    for (let attempt = 0; attempt <= retries; attempt++) {
      const tx = new TransactionChain(this, options);
      try {
        if (Array.isArray(options.watch) && options.watch.length > 0) {
          await tx.watchNow(...options.watch);
        }

        const result = await handler({ redis: this, tx, attempt });
        if (tx.isExecuted() || tx.isDiscarded()) lastResult = result;
        else if (result !== undefined && tx.isEmpty()) {
          await tx.discard();
          lastResult = result;
        } else {
          lastResult = await tx.exec(options);
        }
      } catch (error) {
        await tx.dispose?.().catch?.(() => {});
        throw error;
      }

      // EXEC returns null when WATCH detects a concurrent modification.
      if (lastResult !== null) return lastResult;
    }

    return lastResult;
  }

  _init() {
    this.connection.on('ready', () => {
      this.status = 'ready';
      this._emitSafe('ready', { status: this.status });
    });

    this.connection.on('reconnecting', (info) => {
      this.status = 'reconnecting';
      this._metrics.reconnects++;
      this._emitSafe('reconnecting', info);
    });

    this.connection.on('end', () => {
      this.status = 'ended';
      this._emitSafe('end');
    });

    const hardFail = (err) => {
      this._recordError(err, err?.redis ? 'redisErrors' : 'localErrors');
      this._observability.record('connection:error', { error: redactError(err) });
      if (this.listenerCount('error') > 0) this._emitSafe('error', err);
    };

    this.connection.on('error', hardFail);

    if (this.publisher) {
      this.publisher.on('ready', () => {
        this._emitSafe('publisher:ready', {
          writeOnly: !!this.publisher.writeOnly,
          replyOff: this._publisherReplyOff,
          name: this._publisherSetName || undefined,
        });
      });

      this.publisher.on('reconnecting', (info) => this._emitSafe('publisher:reconnecting', info));
      this.publisher.on('end', () => this._emitSafe('publisher:end'));
      this.publisher.on('disconnect', ({ hadError } = {}) => {
        this._emitSafe('publisher:disconnect', { hadError });
      });
      this.publisher.on('drain', () => this._emitSafe('publisher:drain'));

      this.publisher.on('error', (err) => {
        this._recordError(err, 'localErrors');
        if (this.listenerCount('publisher:error') > 0) this._emitSafe('publisher:error', err);
        else if (this.listenerCount('error') > 0) this._emitSafe('error', err);
      });

      if (this.options.autoConnect !== false && this.options.lazyConnect !== true) {
        this.publisher.connect();
      }
    }

    this.connection.on('disconnect', ({ hadError, error, status } = {}) => {
      this.status = 'disconnected';
      this._metrics.disconnects++;
      // A reconnect may land on a process that has not loaded the same Lua or
      // Redis Function state. Preserve optimistic execution while making the
      // deployment manifests honest and allowing NOSCRIPT recovery to run.
      this.scripts?.markUnloaded?.();
      this.functions?.invalidate?.();

      const err = error || Object.assign(
        new Error(`Redis connection lost${hadError ? ' (hadError=true)' : ''}`),
        { code: 'REDIS_DISCONNECT' }
      );

      this._rejectAllPending(err);
      this._emitSafe('disconnect', { hadError, status, error: err });
    });

    this.connection.on('response', (results) => {
      for (const frame of results) {
        const routed = this._demux.route(frame);
        if (routed.kind !== 'reply') continue;

        const ticket = this.pendingQueue.shift();
        if (!ticket) {
          const err = new RawNodeRedisError('Redis response received without a pending command.', {
            code: 'REDIS_RESPONSE_WITHOUT_PENDING',
            pending: this.pendingQueue.length,
          });
          this._metrics.pendingUnderflows++;
          this._recordError(err, 'localErrors');
          this._observability.metrics.inc('pending_underflows_total');
          this._observability.record('pending:underflow', { error: redactError(err) });
          this._emitSafe('pending:underflow', { error: err });
          continue;
        }

        this._metrics.pending = this.pendingQueue.length;
        this._observability.metrics.set('pending_commands', this.pendingQueue.length);
        if (this.pendingQueue.length === 0) this._emitSafe('pending:empty', { pending: 0 });

        if (routed.value instanceof Error) {
          this._metrics.commandsRejected++;
          this._metrics.redisErrors++;
          ticket.rejectWire(routed.value, { delivery: 'reply_received', ambiguous: false });
          this._observability.metrics.inc('command_errors_total', 1, { command: ticket.command || 'UNKNOWN', source: 'redis' });
          this._observability.record('command:error', { command: ticket.command, error: redactError(routed.value), durationMs: ticket.durationMs() });
        } else {
          const outcome = ticket.resolveWire(routed.value, routed.attributes);
          if (outcome.late) {
            this._metrics.lateReplies++;
            this._observability.metrics.inc('late_replies_total', 1, { command: ticket.command || 'UNKNOWN' });
            this._observability.record('command:late-reply', { command: ticket.command, durationMs: ticket.durationMs() });
          } else {
            this._metrics.commandsResolved++;
            this._observability.metrics.inc('commands_total', 1, { command: ticket.command || 'UNKNOWN', outcome: 'resolved' });
            this._observability.metrics.observe('command_duration_seconds', ticket.durationMs() / 1000, { command: ticket.command || 'UNKNOWN' });
          }
        }
        this._scheduleTombstonePressureCheck();
      }
    });

    if (this.options.autoConnect !== false && this.options.lazyConnect !== true) {
      this.connection.connect();
    }
  }

  _rejectAllPending(err) {
    const delivery = err?.delivery || 'possibly_written';
    if (err && typeof err === 'object') {
      err.delivery ??= delivery;
      err.ambiguous ??= delivery === 'possibly_written';
    }

    this.pendingQueue.rejectAll(err, delivery);
    this._clearTombstoneTimer();
    this._metrics.pending = 0;
    this._observability.metrics.set('pending_commands', 0);
    this._emitSafe('pending:empty', { pending: 0 });
  }


  _clearTombstoneTimer() {
    if (this._tombstoneTimer) clearTimeout(this._tombstoneTimer);
    this._tombstoneTimer = null;
  }

  _scheduleTombstonePressureCheck() {
    this._clearTombstoneTimer();
    const stats = this.pendingQueue.tombstoneStats();
    if (!stats.count) return stats;

    const policy = this.options.timeouts || {};
    const maxCount = Math.max(0, Number(policy.maxTombstones) || 0);
    const maxAgeMs = Math.max(0, Number(policy.maxTombstoneAgeMs) || 0);
    const overCount = maxCount > 0 && stats.count > maxCount;
    const overAge = maxAgeMs > 0 && stats.oldestAgeMs >= maxAgeMs;

    this._observability.metrics.set('tombstones', stats.count);
    this._observability.metrics.set('oldest_tombstone_age_seconds', stats.oldestAgeMs / 1000);

    if (overCount || overAge) {
      this._handleTombstonePressure({ ...stats, maxCount, maxAgeMs, overCount, overAge });
      return stats;
    }

    if (maxAgeMs > 0) {
      const remaining = Math.max(1, maxAgeMs - stats.oldestAgeMs);
      this._tombstoneTimer = setTimeout(() => this._scheduleTombstonePressureCheck(), remaining);
      this._tombstoneTimer.unref?.();
    }
    return stats;
  }

  _handleTombstonePressure(details) {
    this._observability.metrics.inc('tombstone_pressure_total');
    this._observability.record('tombstone:pressure', details);
    this._emitSafe('tombstone:pressure', details);

    if (this.options.timeouts?.disconnectOnTombstonePressure !== true || this._tombstoneResetting) return;
    this._tombstoneResetting = true;
    const error = new RawNodeRedisError('Redis command timeout tombstones exceeded the configured safety budget.', {
      code: 'REDIS_TOMBSTONE_PRESSURE',
      delivery: 'possibly_written',
      ambiguous: true,
      fatal: true,
      pending: this.pendingQueue.length,
      details,
    });

    try {
      this._rejectAllPending(error);
      this.connection.reconnect({ reason: 'tombstone-pressure' });
    } finally {
      queueMicrotask(() => { this._tombstoneResetting = false; });
    }
  }

  _recordError(err, bucket = 'localErrors') {
    if (bucket && typeof this._metrics[bucket] === 'number') {
      this._metrics[bucket]++;
    }

    this._metrics.lastError = {
      code: err?.code,
      message: err?.message || String(err),
      at: Date.now(),
    };
  }

  _emitSafe(event, payload = undefined) {
    const listeners = typeof this.rawListeners === 'function'
      ? this.rawListeners(event)
      : this.listeners(event);

    for (const listener of listeners) {
      try {
        listener.call(this, payload);
      } catch {}
    }

    if (!this._observable) return;

    const dispatcher = this._eventsDispatcher;
    if (!dispatcher) return;

    const name = `redis:${event}`;

    try {
      if (typeof dispatcher.dispatch === 'function') {
        Promise.resolve(dispatcher.dispatch(name, payload)).catch(() => {});
      } else if (typeof dispatcher.emit === 'function') {
        dispatcher.emit(name, payload);
      }
    } catch {}
  }

 

    _getJsonStringifyPool() {
    let pool = this._jsonStringifyPool;
    if (pool) return pool;

    pool = new JsonStringifyPool(this._jsonStringifyPoolOptions || {
      workers: this._jsonStringifyWorkers,
      maxInFlight: this._jsonStringifyMaxInFlight,
      overflow: this._jsonStringifyOverflow,
      workerOptions: this._jsonStringifyWorkerOptions || {},
    });

    this._jsonStringifyPool = pool;
    return pool;
  }

  _countOwnKeysUpTo(obj, limit) {
    let n = 0;
    for (const k in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, k)) {
        n++;
        if (n >= limit) return n;
      }
    }
    return n;
  }

  _shouldOffloadJsonStringify(value, thresholdBytes = this._jsonStringifyThresholdBytes) {
    const mode = this._jsonStringifyMode;
    if (mode === 'never') return false;
    if (mode === 'always') return true;

    // auto mode heuristics
    if (value == null) return false;

    const t = typeof value;

    if (t === 'string') {
      return Buffer.byteLength(value, 'utf8') >= thresholdBytes;
    }
    if (t === 'number' || t === 'boolean') return false;

    // Buffers / TypedArrays / ArrayBuffers: JSON.stringify can be massive
    if (Buffer.isBuffer(value)) {
      return value.byteLength >= thresholdBytes;
    }
    if (value instanceof ArrayBuffer) {
      return value.byteLength >= thresholdBytes;
    }
    if (ArrayBuffer.isView(value)) {
      return value.byteLength >= thresholdBytes;
    }

    if (Array.isArray(value)) {
      return value.length >= this._jsonStringifyArrayThreshold;
    }

    // Plain objects: stop counting early
    if (t === 'object') {
      return this._countOwnKeysUpTo(value, this._jsonStringifyObjectKeyThreshold) >= this._jsonStringifyObjectKeyThreshold;
    }

    // symbol/function/etc.
    return false;
  }



  _sendEncoded(parts, options = {}, meta = {}) {
    if (this._destroyed || this._closing || (this._closed && this._failFastWhenClosed)) {
      return Promise.reject(new RawNodeRedisError('Redis client is closed.', {
        code: 'REDIS_CLIENT_CLOSED',
        command: meta.command,
        pending: this.pendingQueue.length,
        delivery: 'not_admitted',
      }));
    }

    const command = meta.command || options.commandName;
    const metadata = meta.metadata || getCommandMetadata(command);
    const timeoutMs = options.timeoutMs ?? this.options.timeouts?.defaultMs ?? 0;

    const ticket = new CommandTicket({
      command,
      argsPreview: meta.argsPreview,
      metadata,
      hooks: {
        unrefTimers: this.options.unrefTimers === true,
        onTimeout: (current, error) => {
          this._metrics.timeouts++;
          if (error.ambiguous) this._metrics.ambiguousWrites++;
          this._observability.metrics.inc('timeouts_total', 1, { command: current.command || 'UNKNOWN' });
          this._observability.record('command:timeout', {
            command: current.command,
            delivery: error.delivery,
            ambiguous: error.ambiguous,
          });
          this._emitSafe('command:timeout', { command: current.command, error });
          this._scheduleTombstonePressureCheck();
        },
        onAbort: (current, error) => {
          this._metrics.aborts++;
          if (error.ambiguous) this._metrics.ambiguousWrites++;
          this._observability.metrics.inc('aborts_total', 1, { command: current.command || 'UNKNOWN' });
          this._observability.record('command:abort', {
            command: current.command,
            delivery: error.delivery,
            ambiguous: error.ambiguous,
          });
          this._emitSafe('command:abort', { command: current.command, error });
          this._scheduleTombstonePressureCheck();
        },
      },
    });

    ticket.configureTimeout(timeoutMs, options.signal, (type) => createTicketError(
      type === 'abort' ? 'Redis command aborted.' : `Redis command timed out after ${timeoutMs}ms.`,
      type === 'abort' ? 'REDIS_COMMAND_ABORTED' : 'REDIS_COMMAND_TIMEOUT',
      ticket,
    ));

    const envelope = new CommandEnvelope(parts, [ticket], {
      atomic: true,
      meta: { command, argsPreview: meta.argsPreview },
      onCommit: () => {
        this.pendingQueue.push(ticket);
        this._metrics.commandsSent++;
        this._metrics.pending = this.pendingQueue.length;
        if (this.pendingQueue.length > this._metrics.maxPendingSeen) {
          this._metrics.maxPendingSeen = this.pendingQueue.length;
        }
        this._observability.metrics.set('pending_commands', this.pendingQueue.length);
        this._observability.record('command:committed', { command, ticketId: ticket.id });
      },
      onWritten: () => ticket.written({ delivery: 'written_reply_missing' }),
      onReject: (_current, error, delivery) => {
        this._metrics.commandsRejected++;
        this._recordError(error, 'localErrors');
        this._observability.metrics.inc('command_errors_total', 1, {
          command: command || 'UNKNOWN',
          source: 'admission',
        });
        this._observability.record('command:rejected', {
          command,
          error: redactError(error),
          delivery,
        });
      },
      onExpired: () => {
        this._observability.record('command:expired-before-commit', { command, ticketId: ticket.id });
      },
    });

    this._emitSafe('command:start', {
      command,
      pending: this.pendingQueue.length,
      argsPreview: meta.argsPreview,
      ticketId: ticket.id,
    });
    this._observability.record('command:start', { command, ticketId: ticket.id });

    let receipt;
    try {
      receipt = this.connection.submit(envelope);
    } catch (error) {
      envelope.reject(new RawNodeRedisError(error?.message || 'Redis command submission failed.', {
        code: 'REDIS_COMMAND_NOT_ADMITTED',
        command,
        delivery: 'not_admitted',
        cause: error,
      }), 'not_admitted');
      return ticket.promise;
    }

    if (receipt.accepted && ticket.state === 'created') {
      ticket.admitted({ delivery: receipt.status === 'queued-offline' ? 'queued_offline' : 'admitted' });
    }

    return ticket.promise;
  }

  sendCommand(args, options = {}) {
    const command = normalizeCommandName(args, options.commandName);

    try {
      assertCommandArray(args);
      const metadata = assertCommandAllowed(args, this.options.commandPolicy || {});

      if (
        metadata.blocking &&
        this.options.roles?.enabled === true &&
        options.dedicated !== false &&
        options.role !== 'blocking'
      ) {
        return this.withRole('blocking', (client) => client.sendCommand(args, { ...options, dedicated: false, role: 'blocking' }), {
          timeoutMs: options.acquireTimeoutMs,
          signal: options.signal,
        });
      }

      let encoded;
      try {
        encoded = encodeCommandParts(args);
      } catch (err) {
        throw new RawNodeRedisError(err?.message || 'Redis command encode failed.', {
          code: 'REDIS_COMMAND_ENCODE_FAILED', command, cause: err, delivery: 'not_admitted',
        });
      }

      return this._sendEncoded(encoded, options, {
        command,
        metadata,
        argsPreview: this._redactEvents ? redactedCommandPreview(args) : args.slice(),
      });
    } catch (err) {
      if (err?.code === 'REDIS_COMMAND_DENIED') {
        this._metrics.deniedCommands++;
        this._observability.metrics.inc('denied_commands_total', 1, { command: command || 'UNKNOWN' });
        this._observability.record('command:denied', { command });
      }
      return Promise.reject(err);
    }
  }
    /**
   * Pipeline API:
   *   await redis.pipeline([['SET','a','1'], ['GET','a']]);
   *
   * Builder API:
   *   const p = redis.pipeline();
   *   p.set('a', '1').get('a');
   *   await p.exec();
   */
  pipeline(commands = undefined, options = {}) {
    if (Array.isArray(commands)) {
      return this._executePipeline(commands, options);
    }

    const client = this;
    const state = { cmds: [] };

    const builder = {
      add(cmd) {
        state.cmds.push(cmd);
        return proxy;
      },
      raw(cmd) {
        state.cmds.push(cmd);
        return proxy;
      },
      clear() {
        state.cmds.length = 0;
        return proxy;
      },
      length() {
        return state.cmds.length;
      },
      commands() {
        return state.cmds.map((cmd) => cmd.slice());
      },
      exec(execOptions = {}) {
        return client._executePipeline(state.cmds, { ...options, ...execOptions })
          .finally(() => {
            state.cmds.length = 0;
          });
      },
    };

    const proxy = new Proxy(builder, {
      get(target, prop, receiver) {
        if (prop === 'then') return undefined;
        if (prop in target) return Reflect.get(target, prop, receiver);
        if (typeof prop === 'symbol') return undefined;

        return (...args) => {
          state.cmds.push([String(prop).toUpperCase(), ...args]);
          return proxy;
        };
      },
    });

    return proxy;
  }

  _executePipeline(commands, options = {}) {
    if (!Array.isArray(commands)) {
      return Promise.reject(new RawNodeRedisError('pipeline(commands) expects an array of command arrays.', {
        code: 'REDIS_COMMAND_INVALID', command: 'PIPELINE', delivery: 'not_admitted',
      }));
    }
    if (commands.length === 0) {
      return Promise.resolve(options.detailed ? { results: [], commands: [], count: 0 } : []);
    }

    const metadata = [];
    try {
      for (const command of commands) {
        assertCommandArray(command);
        metadata.push(assertCommandAllowed(command, this.options.commandPolicy || {}));
      }
    } catch (error) {
      return Promise.reject(error);
    }

    let flatParts;
    try {
      flatParts = encodePipeline(commands);
    } catch (error) {
      return Promise.reject(new RawNodeRedisError(error?.message || 'Redis pipeline encode failed.', {
        code: 'REDIS_COMMAND_ENCODE_FAILED',
        command: 'PIPELINE',
        cause: error,
        delivery: 'not_admitted',
      }));
    }

    const timeoutMs = options.timeoutMs ?? this.options.timeouts?.defaultMs ?? 0;
    const tickets = commands.map((command, index) => {
      const name = normalizeCommandName(command);
      const ticket = new CommandTicket({
        command: name,
        argsPreview: this._redactEvents ? redactedCommandPreview(command) : command.slice(),
        metadata: metadata[index],
        hooks: {
          unrefTimers: this.options.unrefTimers === true,
          onTimeout: (current, error) => {
            this._metrics.timeouts++;
            if (error.ambiguous) this._metrics.ambiguousWrites++;
            this._observability.metrics.inc('timeouts_total', 1, { command: current.command || 'UNKNOWN' });
          },
          onAbort: (current, error) => {
            this._metrics.aborts++;
            if (error.ambiguous) this._metrics.ambiguousWrites++;
            this._observability.metrics.inc('aborts_total', 1, { command: current.command || 'UNKNOWN' });
          },
        },
      });
      ticket.configureTimeout(timeoutMs, options.signal, (type) => createTicketError(
        type === 'abort' ? 'Redis pipeline command aborted.' : `Redis pipeline command timed out after ${timeoutMs}ms.`,
        type === 'abort' ? 'REDIS_COMMAND_ABORTED' : 'REDIS_COMMAND_TIMEOUT',
        ticket,
      ));
      return ticket;
    });

    const envelope = new CommandEnvelope(flatParts, tickets, {
      atomic: true,
      meta: { command: 'PIPELINE', count: commands.length },
      onCommit: () => {
        this.pendingQueue.pushMany(tickets);
        this._metrics.commandsSent += tickets.length;
        this._metrics.pending = this.pendingQueue.length;
        if (this.pendingQueue.length > this._metrics.maxPendingSeen) {
          this._metrics.maxPendingSeen = this.pendingQueue.length;
        }
        this._observability.metrics.set('pending_commands', this.pendingQueue.length);
      },
      onWritten: () => {
        for (const ticket of tickets) ticket.written({ delivery: 'written_reply_missing' });
      },
      onReject: (_current, error, delivery) => {
        this._metrics.commandsRejected += tickets.length;
        this._observability.record('pipeline:rejected', {
          count: tickets.length,
          error: redactError(error),
          delivery,
        });
      },
      onExpired: () => this._observability.record('pipeline:expired-before-commit', { count: tickets.length }),
    });

    this._metrics.pipelines++;
    this._metrics.pipelineCommands += commands.length;
    this._observability.record('pipeline:start', { count: commands.length });

    let receipt;
    try {
      receipt = this.connection.submit(envelope);
    } catch (error) {
      envelope.reject(new RawNodeRedisError(error?.message || 'Redis pipeline submission failed.', {
        code: 'REDIS_COMMAND_NOT_ADMITTED',
        command: 'PIPELINE',
        delivery: 'not_admitted',
        cause: error,
      }), 'not_admitted');
      receipt = { accepted: false, status: 'rejected' };
    }

    if (receipt.accepted) {
      const delivery = receipt.status === 'queued-offline' ? 'queued_offline' : 'admitted';
      for (const ticket of tickets) {
        if (ticket.state === 'created') ticket.admitted({ delivery });
      }
    }

    return Promise.all(tickets.map((ticket) => ticket.promise)).then((results) => {
      this._observability.record('pipeline:success', { count: commands.length });
      if (!options.detailed) return results;
      return {
        results,
        commands: commands.map((command) => redactedCommandPreview(command)),
        count: commands.length,
      };
    });
  }

  chain(key, options = {}) {
    return new KeyMutationChain(this, key, options);
  }

  key(key, options = {}) {
    return this.chain(key, options);
  }

  forKey(key, options = {}) {
    return this.chain(key, options);
  }

   subscribe(channels, handler) {
    return this.pubsub.subscribe(channels, handler);
  }

  unsubscribe(channels) {
    return this.pubsub.unsubscribe(channels);
  }

  psubscribe(patterns, handler) {
    return this.pubsub.psubscribe(patterns, handler);
  }

  punsubscribe(patterns) {
    return this.pubsub.punsubscribe(patterns);
  }

  subscribeJSON(channels, handler) {
    return this.pubsub.subscribeJSON(channels, handler);
  }

  psubscribeJSON(patterns, handler) {
    return this.pubsub.psubscribeJSON(patterns, handler);
  }

  ssubscribe(channels, handler) {
    return this.pubsub.ssubscribe(channels, handler);
  }

  sunsubscribe(channels) {
    return this.pubsub.sunsubscribe(channels);
  }

  ssubscribeJSON(channels, handler) {
    return this.pubsub.ssubscribeJSON(channels, handler);
  }

  spublish(channel, message, options = {}) {
    return this.sendCommand(['SPUBLISH', channel, message], options);
  }



  /**
   * Fire-and-forget publish on a dedicated publisher socket.
   *
   * With CLIENT REPLY OFF this gives maximum throughput but no per-command
   * acknowledgement. Use publish() on the main connection if you need Redis'
   * subscriber-count reply.
   */
  publishFast(channel, message) {
    if (!this.publisher) {
      throw new RawNodeRedisError('publishFast() requires options.publisher.enabled = true.', {
        code: 'REDIS_PUBLISHER_NOT_READY',
        command: 'PUBLISH',
      });
    }

    const parts = Buffer.isBuffer(message)
      ? encodePublishBuffer(channel, message)
      : encodePublish(channel, message);

    const ok = this.publisher.write(parts);

    this._metrics.publisherWrites++;
    this._metrics.publishes++;
    this._metrics.publishBytes += maybeByteLength(message);

    this._emitSafe('publish', {
      channel,
      fast: true,
      bytes: maybeByteLength(message),
      backpressured: ok === false,
    });

    return ok;
  }

  publish(channel, message) {
    if (this._publisherUseForPublish && this.publisher) {
      try {
        this.publishFast(channel, message);
        return Promise.resolve(-1);
      } catch (err) {
        if (!this._publisherFallbackToMain) return Promise.reject(err);
      }
    }

    let parts;
    try {
      parts = Buffer.isBuffer(message)
        ? encodePublishBuffer(channel, message)
        : encodePublish(channel, message);
    } catch (err) {
      return Promise.reject(new RawNodeRedisError(err?.message || 'Redis publish encode failed.', {
        code: 'REDIS_COMMAND_ENCODE_FAILED',
        command: 'PUBLISH',
        cause: err,
      }));
    }

    this._metrics.publishes++;
    this._metrics.publishBytes += maybeByteLength(message);

    return this._sendEncoded(parts, {}, {
      command: 'PUBLISH',
      argsPreview: ['PUBLISH', channel, '[redacted]'],
    });
  }

  publishBuffer(channel, buffer) {
    if (!Buffer.isBuffer(buffer)) {
      return Promise.reject(new RawNodeRedisError('publishBuffer(channel, buffer) expects a Buffer.', {
        code: 'REDIS_COMMAND_INVALID',
        command: 'PUBLISH',
      }));
    }

    return this.publish(channel, buffer);
  }

  /**
   * Fastest path: you already have JSON as a string or UTF-8 Buffer.
   * Zero stringify work. Zero worker overhead.
   */
  publishJSONRaw(channel, json) {
    return this.publish(channel, json);
  }


  /**
   * JSON publish with optional worker-thread stringify for huge payloads.
   *
   * Enable via:
   *   createClient({ json: { stringify: { enabled: true, ... } } })
   *
   * Per-call override:
   *   publishJSON('ch', obj, { offload: true })  // force worker
   *   publishJSON('ch', obj, { offload: false }) // force main thread
   */
  async publishJSON(channel, value, opts = {}) {
    const {
      disableOffload = false,
      thresholdBytes = this._jsonStringifyThresholdBytes,
      offload,
      timeoutMs,
      signal,
      workerOptions,
    } = opts || {};

    const stringifySync = () => {
      const out = JSON.stringify(value);
      // Preserve the historical RawNode behavior for undefined payloads.
      return out === undefined ? 'undefined' : out;
    };

    if (!this._jsonStringifyEnabled || disableOffload || offload === false) {
      this._metrics.jsonStringifySyncFallbacks++;
      return this.publish(channel, stringifySync());
    }

    const shouldOffload = offload === true || this._shouldOffloadJsonStringify(value, thresholdBytes);
    if (!shouldOffload) {
      this._metrics.jsonStringifySyncFallbacks++;
      return this.publish(channel, stringifySync());
    }

    this._metrics.jsonStringifyOffloads++;
    this._emitSafe('json:stringify:offload', { channel, thresholdBytes });

    try {
      const buffer = await this._getJsonStringifyPool().stringifyToBuffer(value, channel, {
        timeoutMs,
        signal,
        workerOptions,
      });
      return this.publish(channel, buffer);
    } catch (error) {
      // `reject` is the strict non-blocking policy. The compatibility policy
      // falls back to the main thread when the worker pool is saturated.
      if (this._jsonStringifyOverflow === 'reject') throw error;
      this._metrics.jsonStringifySyncFallbacks++;
      return this.publish(channel, stringifySync());
    }
  }

  duplicate(overrides = {}) {
    const roles = { ...(this.options.roles || {}), enabled: false };
    const publisher = { ...(this.options.publisher || {}), enabled: false };
    const options = {
      ...this.options,
      ...overrides,
      roles,
      publisher,
      autoConnect: overrides.autoConnect ?? false,
      lazyConnect: overrides.lazyConnect ?? true,
      name: overrides.name || this.options.name,
    };
    return new this.constructor(options);
  }

  _poolFor(role, overrides = {}) {
    const key = String(role || 'general');
    let pool = this._rolePools.get(key);
    if (pool) return pool;

    const roleOptions = {
      min: 0,
      max: key === 'blocking' ? 16 : (key === 'transaction' ? 8 : 2),
      acquireTimeoutMs: 5_000,
      idleTimeoutMs: 30_000,
      ...(this.options.roles?.[key] || {}),
      ...overrides,
    };

    pool = new ConnectionPool({
      ...roleOptions,
      name: key,
      factory: async () => {
        const duplicate = this.duplicate({
          autoConnect: false,
          lazyConnect: true,
          name: this.options.name ? `${this.options.name}:${key}` : undefined,
          publisher: { enabled: false },
          roles: { enabled: false },
        });
        await duplicate.connectAsync({ timeoutMs: roleOptions.connectTimeoutMs || this.options.connectTimeout });
        return duplicate;
      },
    });

    pool.on('error', (error) => this._emitSafe('pool:error', { role: key, error }));
    this._rolePools.set(key, pool);
    return pool;
  }

  acquireRole(role, options = {}) {
    return this._poolFor(role, options.pool).acquire(options);
  }

  withRole(role, handler, options = {}) {
    if (typeof handler !== 'function') throw new TypeError('withRole(role, handler) expects a function.');
    return this._poolFor(role, options.pool).withResource((client, lease) => handler(client, lease), options);
  }

  blockingClient(options = {}) { return this.acquireRole('blocking', options); }
  transactionClient(options = {}) { return this.acquireRole('transaction', options); }
  monitorClient(options = {}) { return this.acquireRole('monitor', options); }
  publisherClient(options = {}) { return this.duplicate({ ...options, publisher: { enabled: true, useForPublish: true } }); }
  subscriberClient(options = {}) { return this.duplicate({ ...options, publisher: { enabled: false } }); }

  namespace(prefix, options = {}) { return new RedisNamespaceClient(this, prefix, options); }
  withCodec(codec = codecs.json()) { return new RedisCodecClient(this, codec); }
  trackingCache(options = {}) {
    if (!this._trackingCache) this._trackingCache = new ClientTrackingCache(this, {
      mode: this.options.tracking?.mode,
      ...(typeof this.options.tracking?.cache === 'object' ? this.options.tracking.cache : {}),
      ...options,
    });
    return this._trackingCache;
  }
  lock(name) { return this.primitives.lock(name); }
  rateLimit(name, options = {}) { return this.primitives.rateLimit(name, options); }
  idempotent(name, ttlMs, handler) { return this.primitives.idempotent(name, ttlMs, handler); }

  sendCommandToKey(_key, args, options = {}) { return this.sendCommand(args, options); }
  async forEachNode(fn) { return [await fn(this)]; }

  capabilities() {
    return {
      standalone: true,
      cluster: false,
      sentinel: false,
      protocol: this.options.protocol,
      resp3: this.options.protocol === 3,
      tls: !!this.options.tls,
      acl: !!this.options.username || !!this.options.password,
      clientTracking: this.options.protocol === 3 && this.options.tracking?.enabled === true,
      functions: true,
      streams: true,
      scripting: true,
      pubsub: true,
      shardedPubSub: this.options.protocol === 3,
      rolePools: true,
    };
  }

  pressure() {
    const pools = {};
    for (const [role, pool] of this._rolePools) pools[role] = pool.snapshot();
    return {
      pendingCommands: this.pendingQueue.length,
      connection: this.connection?.pressure?.(),
      publisher: this.publisher?.pressure?.(),
      pools,
      jsonStringify: this._jsonStringifyPool?.snapshot?.() || null,
      pubsub: this.pubsub?.pressure?.() || null,
      streams: this.streams?.snapshot?.() || null,
    };
  }

  async drain({ timeoutMs = this.options.gracefulShutdown?.timeoutMs || 15_000, signal } = {}) {
    await this.connection?.drain?.({ timeoutMs, signal });
    if (this.pendingQueue.length === 0) return true;
    return new Promise((resolve, reject) => {
      let timer = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('pending:empty', onEmpty);
        this.off('disconnect', onDisconnect);
        signal?.removeEventListener?.('abort', onAbort);
      };
      const onEmpty = () => { cleanup(); resolve(true); };
      const onDisconnect = ({ error } = {}) => { cleanup(); reject(error || new RawNodeRedisError('Redis disconnected while draining.', { code: 'REDIS_DRAIN_DISCONNECT' })); };
      const onAbort = () => { cleanup(); reject(new RawNodeRedisError('Redis drain aborted.', { code: 'REDIS_DRAIN_ABORTED' })); };
      this.on('pending:empty', onEmpty);
      this.on('disconnect', onDisconnect);
      signal?.addEventListener?.('abort', onAbort, { once: true });
      if (timeoutMs > 0) {
        timer = setTimeout(() => { cleanup(); reject(new RawNodeRedisError(`Redis drain timed out after ${timeoutMs}ms.`, { code: 'REDIS_DRAIN_TIMEOUT', pending: this.pendingQueue.length })); }, timeoutMs);
        timer.unref?.();
      }
      if (this.pendingQueue.length === 0) onEmpty();
    });
  }

  runWithContext(context, handler) { return this._observability.run(context, handler); }
  diagnostics() {
    return {
      recent: (limit) => this._observability.flight.recent(limit),
      snapshot: () => this._observability.snapshot(),
      clear: () => this._observability.flight.clear(),
    };
  }
  prometheus() { return this._observability.prometheus(); }

  async _closeJsonStringifyPool(timeoutMs = 1000) {
    if (!this._jsonStringifyPool) return;

    try {
      if (typeof this._jsonStringifyPool.close === 'function') {
        await this._jsonStringifyPool.close({ timeoutMs });
      } else {
        this._jsonStringifyPool.destroy();
      }
    } catch {
      try { this._jsonStringifyPool.destroy(); } catch {}
    }

    this._jsonStringifyPool = null;
  }

  async close(options = {}) {
    if (this._closing || this._closed) return;

    const timeoutMs = Number(options.timeoutMs || this.options.gracefulShutdown?.timeoutMs || 5_000);
    const graceful = options.drain ?? this.options.gracefulShutdown?.enabled === true;

    try {
      if (this.streams && typeof this.streams.stopAll === 'function') {
        await this.streams.stopAll({ timeoutMs }).catch(() => {});
      }

      this._closing = true;
      this.status = 'closing';

      if (graceful) {
        try { await this.drain({ timeoutMs, signal: options.signal }); }
        catch (error) {
          this._observability.record('close:drain-failed', { error: redactError(error), pending: this.pendingQueue.length });
          this._rejectAllPending(new RawNodeRedisError('Redis client closing before all replies completed.', {
            code: 'REDIS_CLIENT_CLOSED', fatal: true, delivery: 'possibly_written', ambiguous: true, cause: error,
          }));
        }
      } else {
        this._rejectAllPending(new RawNodeRedisError('Redis client closing.', {
          code: 'REDIS_CLIENT_CLOSED', fatal: true, delivery: 'possibly_written', ambiguous: true,
        }));
      }

      if (this.pubsub && typeof this.pubsub.close === 'function') await this.pubsub.close({ timeoutMs }).catch(() => this.pubsub.disconnect());
      else this.pubsub?.disconnect?.();

      await Promise.allSettled(Array.from(this._rolePools.values(), (pool) => pool.close({ force: !graceful })));
      this._rolePools.clear();
      this._trackingCache?.close?.();
      this._trackingCache = null;
      this.functions?.close?.();
      await this._closeJsonStringifyPool(timeoutMs);

      if (this.publisher) {
        if (typeof this.publisher.close === 'function') await this.publisher.close({ timeoutMs, drain: graceful }).catch(() => this.publisher.disconnect());
        else this.publisher.disconnect();
        this.publisher = null;
      }

      if (typeof this.connection.close === 'function') await this.connection.close({ timeoutMs, drain: false }).catch(() => this.connection.disconnect());
      else this.connection.disconnect();

      this._metrics.closes++;
      this._closed = true;
      this.status = 'closed';
      this._observability.record('client:close', { graceful });
      this._emitSafe('close', { status: this.status, graceful });
    } finally {
      this._closing = false;
    }
  }

  async quit() {
    if (this._closed || this._destroyed) return;

    try {
      if (this.isReady()) {
        await this.sendCommand(['QUIT']).catch((err) => {
          throw new RawNodeRedisError(err?.message || 'Redis QUIT failed.', {
            code: 'REDIS_QUIT_FAILED',
            cause: err,
          });
        });
      }
    } finally {
      await this.close({ timeoutMs: 1000 });
    }
  }

  disconnect() {
    this._closed = true;
    this.status = 'closed';

    this._rejectAllPending(new RawNodeRedisError('Redis client disconnected.', {
      code: 'REDIS_CLIENT_CLOSED', fatal: true, delivery: 'possibly_written', ambiguous: true,
    }));

    for (const pool of this._rolePools.values()) void pool.close({ force: true }).catch(() => {});
    this._rolePools.clear();
    this._trackingCache?.close?.();
    this._trackingCache = null;
    this.functions?.close?.();

    try { this.publisher?.disconnect?.(); } catch {}
    this.publisher = null;
    try { this.pubsub?.disconnect?.(); } catch {}
    try { this.connection?.disconnect?.(); } catch {}
    try { this._jsonStringifyPool?.destroy?.(); } catch {}
    this._jsonStringifyPool = null;

    this._observability.record('client:disconnect', { hard: true });
    this._emitSafe('close', { status: this.status, hard: true });
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this._metrics.destroys++;
    this.disconnect();
  }

  metrics() {
    return {
      ...cloneClientMetrics(this._metrics, this),
      enterprise: this._observability.metrics.snapshot(),
    };
  }

  resetMetrics() {
    this._metrics = createClientMetrics();
    return this;
  }

  snapshot() {
    const pools = {};
    for (const [role, pool] of this._rolePools) pools[role] = pool.snapshot();
    return {
      status: this.status,
      ready: this.isReady(),
      connecting: this.isConnecting(),
      closed: this.isClosed(),
      pending: this.pendingQueue.length,
      capabilities: this.capabilities(),
      pressure: this.pressure(),
      publisher: {
        enabled: this._publisherEnabled,
        active: !!this.publisher,
        useForPublish: this._publisherUseForPublish,
        replyOff: this._publisherReplyOff,
      },
      jsonStringify: {
        enabled: this._jsonStringifyEnabled,
        mode: this._jsonStringifyMode,
        pool: this._jsonStringifyPool?.snapshot?.() || null,
      },
      connection: this.connection?.snapshot?.() || { status: this.connection?.status },
      pubsub: this.pubsub?.snapshot?.() || {
        activeChannels: this.pubsub?.activeChannels?.size,
        activePatterns: this.pubsub?.activePatterns?.size,
      },
      streams: this.streams?.snapshot?.() || null,
      functions: this.functions?.snapshot?.() || null,
      trackingCache: this._trackingCache?.snapshot?.() || null,
      pools,
      protocol: this._demux?.snapshot?.(),
      metrics: this.metrics(),
    };
  }

  health() {
    const pending = this.pendingQueue.length;
    const pendingLimit = Number(this.options.health?.maxPendingCommands || 10_000);
    let status = 'ok';

    if (this._destroyed) status = 'destroyed';
    else if (this._closed) status = 'closed';
    else if (!this.isReady()) status = 'not_ready';
    else if (pending > pendingLimit) status = 'pressure';

    const pools = {};
    for (const [role, pool] of this._rolePools) pools[role] = pool.health();

    return {
      status,
      // Preserve the historical string fields and expose richer probe objects
      // additively for orchestrators and dependency health endpoints.
      liveness: this._destroyed ? 'failed' : 'ok',
      readiness: this.isReady() ? 'ready' : 'not_ready',
      probes: this._health?.snapshot?.() || null,
      ready: this.isReady(),
      pending,
      pressure: this.pressure(),
      publisherReady: !!this.publisher && this.publisher.status === 'ready',
      connection: this.connection?.health?.(),
      pools,
      jsonStringify: this._jsonStringifyPool?.health?.(),
      pubsub: this.pubsub?.health?.(),
      trackingCache: this._trackingCache?.snapshot?.(),
      lastError: this._metrics.lastError,
    };
  }

}


// Generated once at module load; ordinary commands avoid per-call Proxy overhead.
installCommandMethods(RawNodeRedis);

export default RawNodeRedis;
```

