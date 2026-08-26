# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 9 — Cross-Slot Scatter Operations and Ordered Result Reconstruction**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/utils/crc16.js`, `src/redis/commands/metadata.js`, `src/redis/topology/ClusterTopology.js`, `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/topology/Endpoint.js`, `src/redis/client.js`, `src/redis/core/parser.js`, `src/redis/core/encoders.js`, `src/redis/public/errors.js`
> Source status: Current source verified for this chapter. 
>
> Slot calculation, command classification, registry acquisition, per-node command execution, parser result shaping, and encoder limits were verified against the current supporting source.    

# **1. Overview**

`RedisCluster` provides five public methods related to scatter planning and decomposed multi-key operations:

```js
scatter(command, keys, options = {})
mgetAcrossSlots(keys, options = {})
existsAcrossSlots(keys, options = {})
delAcrossSlots(keys, options = {})
unlinkAcrossSlots(keys, options = {})
```

These methods take one key or a list of keys, calculate one Redis Cluster slot per key, select a topology node for each key, and group keys by the selected node’s endpoint.

The methods then diverge:

* `scatter()` returns the endpoint-grouping plan without sending a Redis command.
* `mgetAcrossSlots()` sends one `MGET` to every endpoint group and reconstructs values into the original key order.
* `existsAcrossSlots()`, `delAcrossSlots()`, and `unlinkAcrossSlots()` send one command per endpoint group and add the numeric group replies together.

```txt
Input keys
    │
    ├─► calculate slot for each key
    ├─► select master or eligible replica
    └─► group by selected endpoint
             │
             ├─► scatter()
             │      └─ return plan only
             │
             ├─► mgetAcrossSlots()
             │      ├─ send MGET per group
             │      └─ reconstruct original order
             │
             └─► count helpers
                    ├─ send command per group
                    └─ sum numeric replies
```

> **Critical implementation boundary**
>
> The current source groups keys by **selected endpoint**, not by exact Redis Cluster slot. One endpoint can own more than one slot. Consequently, a generated multi-key command can still contain keys from different slots.
>
> ⚠️ **External Redis behavior:** Redis Cluster may reject such a command with a cross-slot error. The `AcrossSlots` method names do not establish that arbitrary cross-slot key sets will always be accepted by Redis.

---

# **2. What Problem Do Cross-Slot Helpers Solve?**

Ordinary multi-key Redis commands present several coordination problems in a cluster.

## **✔ Challenge 1 — One application list can span multiple topology nodes**

A caller may need values or counts for keys distributed throughout the cluster:

```txt
user:{1}:name
user:{2}:name
user:{3}:name
```

Each key must first be mapped to its own slot and current route.

## **✔ Challenge 2 — Read policy can change the selected endpoint**

`MGET` and `EXISTS` are classified as read-only by the current metadata source. A replica-oriented read policy can therefore select eligible replicas.

`DEL` and `UNLINK` are not read-only and remain master-routed.

## **✔ Challenge 3 — Concurrent group completion must not reorder values**

Endpoint requests can finish in any order.

For `mgetAcrossSlots()`, the returned value at index `i` must still correspond to the key supplied at index `i`.

## **✔ Challenge 4 — Count replies need aggregation**

`EXISTS`, `DEL`, and `UNLINK` return one count from each endpoint command. The caller needs one combined number.

## **✔ Challenge 5 — Grouping is not atomic execution**

Several endpoint commands can execute independently. If one group fails, another group may already have completed.

The coordinator must therefore expose the result or rejection without claiming cluster-wide rollback.

---

# **3. Public API Summary**

| Method                             | Classification      | Network action                  | Return                                      |
| ---------------------------------- | ------------------- | ------------------------------- | ------------------------------------------- |
| `scatter(command, keys, options)`  | Public instance API | None                            | Promise resolving to `{ list, groups }`     |
| `mgetAcrossSlots(keys, options)`   | Public instance API | One `MGET` per endpoint group   | Promise resolving to an ordered value array |
| `existsAcrossSlots(keys, options)` | Public instance API | One `EXISTS` per endpoint group | Promise resolving to a JavaScript number    |
| `delAcrossSlots(keys, options)`    | Public instance API | One `DEL` per endpoint group    | Promise resolving to a JavaScript number    |
| `unlinkAcrossSlots(keys, options)` | Public instance API | One `UNLINK` per endpoint group | Promise resolving to a JavaScript number    |

The shared count implementation is:

```js
_countAcrossSlots(command, keys, options)
```

🔒 **Internal / unstable API:** `_countAcrossSlots()` is implementation machinery and should not be invoked directly.

---

# **4. End-to-End Mental Model**

```txt
keys = [K0, K1, K2, K3, ...]
          │
          ▼
Array input?
  │
  ├─ yes ─► use the original array reference
  └─ no  ─► wrap as [keys]
          │
          ▼
For every key Ki:
  │
  ├─► calculateSlot(Ki)
  ├─► getCommandMetadata([command, Ki])
  ├─► _selectNode(slot, metadata, options)
  └─► endpointId(node.endpoint)
          │
          ▼
Map<endpointId, {
  node,
  keys: [...],
  indexes: [...]
}>
          │
    ┌─────┴─────────────────────────┐
    │                               │
scatter()                      execution helper
    │                               │
    ▼                               ▼
return plan                 Promise.all(groups)
                                    │
                      ┌─────────────┴──────────────┐
                      │                            │
                    MGET                   EXISTS / DEL / UNLINK
                      │                            │
            values[group position]       Number(group reply) || 0
                      │                            │
            output[original index]             sum counts
```

The grouping phase processes keys sequentially. Endpoint command execution uses `Promise.all()` and is concurrent across groups. 

---

# **5. Key Input Normalization**

All five methods ultimately use the normalization performed by `scatter()`:

```js
const list = Array.isArray(keys)
  ? keys
  : [keys];
```

## **5.1 Accepted container forms**

| Input                | Effective `list`                                                           |
| -------------------- | -------------------------------------------------------------------------- |
| `'key'`              | `['key']`                                                                  |
| `Buffer.from('key')` | `[Buffer.from('key')]`                                                     |
| `['a', 'b']`         | The same array object                                                      |
| `[]`                 | The same empty array                                                       |
| `null`               | `[null]`                                                                   |
| `undefined`          | `[undefined]`                                                              |
| Nested array         | Treated as one key value when the outer value is not the intended key list |

The cluster method does not require a non-empty key list.

It also does not:

* Flatten nested arrays.
* Remove falsey keys.
* Remove duplicates.
* Sort keys.
* Clone key values.
* Validate that every key will later be accepted by the command encoder.

## **5.2 Array aliasing**

When `keys` is already an array:

```js
result.list === keys
```

The returned `list` is not a defensive copy.

The group-specific `keys` and `indexes` arrays are new arrays, but the key values themselves are retained by reference.

## **5.3 Slot calculation**

Every key is passed directly to:

```js
calculateSlot(key)
```

The helper does not pass slot-calculation options.

The current slot calculator:

* Uses CRC16/XMODEM.
* Maps into 16,384 slots.
* Honors the first valid non-empty Redis hash tag.
* Accepts strings, Buffers, ArrayBuffers, and typed-array views directly.
* Uses permissive `String(value)` conversion for other values under its default non-strict policy.
* Applies its built-in key-size limit. 

> **Encoding compatibility caution**
>
> Slot calculation can permissively stringify some unusual values that the command encoder later rejects or encodes differently. Use Redis command-compatible key values—normally strings, Buffers, or byte views.

---

# **6. `scatter()`**

## **6.1 Signature**

```js
async scatter(
  command,
  keys,
  options = {},
): Promise<{
  list: unknown[],
  groups: Map<string, ScatterGroup>,
}>
```

## **6.2 Purpose**

`scatter()` creates an endpoint-level execution plan.

It does **not**:

* Connect the cluster.
* Acquire a node client.
* Send the supplied command.
* Pipeline commands.
* Retry redirections.
* Return Redis replies.
* Validate that the eventual grouped multi-key command is valid for Redis.

## **6.3 Parameters**

| Parameter | Required | Current use                                                             |
| --------- | -------: | ----------------------------------------------------------------------- |
| `command` |      Yes | Used to obtain command metadata for node selection                      |
| `keys`    |      Yes | One key or an array of keys                                             |
| `options` |       No | Passed to `_selectNode()`; currently `readPolicy` is the relevant field |

The command value is placed into:

```js
[command, key]
```

only for metadata classification.

`scatter()` does not include `command` in its returned object.

## **6.4 Readiness behavior**

Unlike `sendCommand()`, `pipeline()`, `acquireRole()`, and `forEachNode()`, `scatter()` does not contain:

```js
if (!this.isReady()) {
  await this.connect();
}
```

It immediately calls `_selectNode()`.

Therefore:

* A loaded topology is required.
* Calling it before initial topology discovery normally rejects with `REDIS_CLUSTER_TOPOLOGY_MISSING`.
* Constructor auto-connect does not guarantee that an immediate `scatter()` call will wait for readiness.
* An explicit `await cluster.connect()` should precede normal use.
* `scatter()` can still read an installed topology while the status is `refreshing`.

## **6.5 Algorithm**

For every input key:

1. Calculate its Redis Cluster slot.
2. Derive metadata from `[command, key]`.
3. Select a master or eligible replica.
4. Normalize the selected endpoint to an endpoint ID.
5. Find or create the group for that endpoint.
6. Append the key.
7. Append its original input index.

After all keys have been processed:

```js
this._metrics.scatteredCommands++;
```

The method then resolves to the grouping plan.

---

# **7. `scatter()` Return Shape**

A successful result has the form:

```js
{
  list,
  groups,
}
```

## **7.1 `list`**

| Characteristic     | Behavior                        |
| ------------------ | ------------------------------- |
| Array input        | Exact same array reference      |
| Scalar input       | Newly created one-element array |
| Ordering           | Original input ordering         |
| Duplicate handling | Duplicates are retained         |
| Mutability         | Mutable                         |
| Key cloning        | No                              |

## **7.2 `groups`**

`groups` is a mutable JavaScript `Map`.

```js
Map<endpointId, {
  node,
  keys,
  indexes,
}>
```

| Group field | Meaning                                                |
| ----------- | ------------------------------------------------------ |
| Map key     | Canonical endpoint identity returned by `endpointId()` |
| `node`      | Selected topology-node object for that endpoint        |
| `keys`      | Keys assigned to the endpoint, in relative input order |
| `indexes`   | Corresponding indexes from `list`                      |

Example conceptual result:

```js
{
  list: [
    'user:{1}:name',
    'user:{2}:name',
    'user:{1}:status',
  ],

  groups: new Map([
    [
      'redis-a.internal:6379',
      {
        node: masterA,
        keys: [
          'user:{1}:name',
          'user:{1}:status',
        ],
        indexes: [0, 2],
      },
    ],
    [
      'redis-b.internal:6379',
      {
        node: masterB,
        keys: [
          'user:{2}:name',
        ],
        indexes: [1],
      },
    ],
  ]),
}
```

This example shows endpoint grouping only. It does not establish that the first endpoint group’s keys belong to one slot.

## **7.3 Mutable operational plan**

Neither the returned Map nor its group records are frozen.

The `node` field is the topology-node object selected by the coordinator, not a cloned snapshot.

Treat the result as read-only operational metadata. Mutating it does not update the cluster topology and can make later custom processing inconsistent.

---

# **8. Grouping Unit — Endpoint, Not Slot**

The executable grouping key is:

```js
const id = endpointId(node.endpoint);
```

It is not:

```js
slot
node.id
`${endpointId}:${slot}`
```

## **8.1 Consequence**

Two different slots owned by the same endpoint enter one group:

```txt
Key A
  slot: 100
  selected endpoint: redis-a:6379

Key B
  slot: 9000
  selected endpoint: redis-a:6379

Result:
  one endpoint group
  keys: [Key A, Key B]
```

`mgetAcrossSlots()` then attempts:

```txt
MGET Key-A Key-B
```

The count helpers likewise attempt one multi-key command containing both keys.

## **8.2 Why endpoint co-location is not a local same-slot proof**

The helper never invokes:

```js
assertSameSlot(group.keys)
```

It also does not retain the individual slots in each group.

Therefore, this coordinator has not locally established that one grouped command is valid under Redis Cluster multi-key routing rules.

> **Naming/behavior boundary**
>
> `mgetAcrossSlots()`, `existsAcrossSlots()`, `delAcrossSlots()`, and `unlinkAcrossSlots()` are named as cross-slot helpers, but the current executable decomposition is only **cross-endpoint decomposition**.
>
> Arbitrary keys can still produce a multi-slot command within one endpoint group.

## **8.3 Hash tags**

Keys with the same valid Redis hash tag calculate to the same slot:

```txt
profile:{42}:name
profile:{42}:status
profile:{42}:plan
```

Such keys remain same-slot even when processed through these helpers.

Using one hash tag avoids the endpoint-versus-slot ambiguity, but it also means that particular key set is not actually spread across slots.

---

# **9. Command Metadata and Read Policy**

`scatter()` obtains metadata from:

```js
getCommandMetadata([command, key])
```

The current metadata source classifies:

| Command  | `readOnly` | Selection consequence                     |
| -------- | ---------: | ----------------------------------------- |
| `MGET`   |     `true` | Eligible for configured replica selection |
| `EXISTS` |     `true` | Eligible for configured replica selection |
| `DEL`    |    `false` | Master-selected                           |
| `UNLINK` |    `false` | Master-selected                           |

The selector recognizes these replica-oriented policy names:

```txt
prefer-replica
replica
nearest-replica
latency-aware
```

All four currently perform round-robin selection among eligible topology replicas and fall back to the master when none is eligible.

The policy names do not provide measured-latency or nearest-node selection in this module.

## **9.1 Per-key selection**

Node selection is performed separately for every key.

With multiple eligible replicas, even two occurrences of the same key can be assigned to different replica endpoints as the shared round-robin cursor advances.

⚠️ **External Redis behavior:** replicas can expose different replication moments. A replica-oriented multi-key plan does not establish read-after-write consistency or identical freshness across groups.

## **9.2 Master-only writes**

Passing:

```js
{
  readPolicy: 'replica',
}
```

does not make `DEL` or `UNLINK` replica-routed. Their metadata is not read-only.

---

# **10. `mgetAcrossSlots()`**

## **10.1 Signature**

```js
async mgetAcrossSlots(
  keys,
  options = {},
): Promise<unknown[]>
```

## **10.2 Execution sequence**

```txt
mgetAcrossSlots(keys, options)
             │
             ▼
scatter('MGET', keys, options)
             │
             ▼
Allocate output array with list.length
             │
             ▼
For every endpoint group concurrently:
             │
             ├─► registry.get(group.node, {
             │      readOnly: group.node.role === 'replica'
             │    })
             │
             ├─► client.sendCommand([
             │      'MGET',
             │      ...group.keys
             │    ])
             │
             └─► output[group.indexes[i]] = values[i]
             │
             ▼
Return output
```

The grouping and reconstruction implementation is defined directly by the cluster module. 

## **10.3 Per-group request**

One command is sent for every selected endpoint:

```js
['MGET', ...group.keys]
```

The method does not send:

* One `GET` per key.
* One `MGET` per exact slot.
* A cluster pipeline.
* A transaction.
* A Lua script.
* A broadcast command.

## **10.4 Concurrent execution**

All endpoint-group functions are created and awaited through `Promise.all()`.

Requests to different groups can therefore overlap.

There is no helper-level concurrency option or group scheduler.

## **10.5 Ordered result reconstruction**

The method allocates:

```js
const out = new Array(list.length);
```

For group-local result index `i`:

```js
out[group.indexes[i]] = values[i];
```

This restores results to original input positions.

Example:

```txt
Input:
  index 0 → key A → endpoint X
  index 1 → key B → endpoint Y
  index 2 → key C → endpoint X

Group X MGET reply:
  [value A, value C]

Group Y MGET reply:
  [value B]

Final output:
  [value A, value B, value C]
```

Group completion order does not change the final array ordering.

## **10.6 Duplicate keys**

Duplicates remain separate input entries.

```js
const keys = [
  'profile:{42}:name',
  'profile:{42}:name',
];
```

The helper retains both indexes and reconstructs both output positions.

It does not deduplicate network arguments or result entries.

## **10.7 Empty input**

```js
await cluster.mgetAcrossSlots([]);
```

resolves to:

```js
[]
```

No node client is acquired and no Redis command is sent.

`scatter()` still increments the `scatteredCommands` counter for the empty plan.

## **10.8 Reply-shape assumption**

The code assumes that each per-node `MGET` result is indexable and aligned with `group.keys`.

It does not explicitly verify that:

* The result is an array.
* The result length equals `group.keys.length`.
* Every expected position is present.

If a delegated client returns fewer entries, the missing output positions become `undefined`.

Additional reply entries beyond the number of group indexes are ignored.

---

# **11. `MGET` Request and Reply Separation**

| Layer                          | Behavior                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| RawNode Redis sends            | One `MGET <key...>` command to each selected endpoint                                                              |
| Redis normally replies         | ⚠️ External Redis behavior: normally one ordered array entry per supplied key, with a null value for a missing key |
| Standalone node client exposes | Its parsed per-node reply                                                                                          |
| `RedisCluster` exposes         | One globally ordered array reconstructed from group replies                                                        |

The cluster helper does not transform individual values.

With the current parser defaults:

* Bulk-string values are Buffers.
* Missing bulk values are `null`.
* Configuring the underlying parser with `returnBuffers: false` changes bulk-string results to strings.
* No JSON parsing or codec decoding is performed by `mgetAcrossSlots()`.

Possible effective output forms include:

```js
[
  Buffer.from('Ada'),
  null,
  Buffer.from('active'),
]
```

or, with string-return parsing:

```js
[
  'Ada',
  null,
  'active',
]
```

---

# **12. `existsAcrossSlots()`**

## **12.1 Signature**

```js
async existsAcrossSlots(
  keys,
  options = {},
): Promise<number>
```

The method delegates to:

```js
_countAcrossSlots(
  'EXISTS',
  keys,
  options,
);
```

## **12.2 Node selection**

`EXISTS` is classified read-only.

The configured or per-call read policy can therefore select eligible replicas before endpoint grouping.

## **12.3 Return**

Each group reply is converted using:

```js
Number(reply) || 0
```

The resulting numbers are added together.

The final value is always intended to be a JavaScript number.

## **12.4 Empty input**

```js
await cluster.existsAcrossSlots([]);
```

resolves to:

```js
0
```

No Redis command is sent.

## **12.5 Duplicate keys**

Duplicates are not removed before the grouped `EXISTS` command is sent.

⚠️ The exact count Redis assigns to duplicate arguments is external Redis command behavior.

---

# **13. `delAcrossSlots()`**

## **13.1 Signature**

```js
async delAcrossSlots(
  keys,
  options = {},
): Promise<number>
```

The method delegates to:

```js
_countAcrossSlots(
  'DEL',
  keys,
  options,
);
```

## **13.2 Node selection**

`DEL` is not read-only.

Every key is master-selected regardless of a replica-oriented `readPolicy`.

## **13.3 Return**

Group replies are numerically coerced and summed.

The final result represents the sum of the returned per-group counts.

## **13.4 Mutation boundary**

Each endpoint receives an independent `DEL` command.

There is no:

* Cross-group transaction.
* Two-phase commit.
* Rollback.
* Compensating delete.
* Per-key mutation report.

If one endpoint command succeeds and another fails, successful deletions are not reversed.

---

# **14. `unlinkAcrossSlots()`**

## **14.1 Signature**

```js
async unlinkAcrossSlots(
  keys,
  options = {},
): Promise<number>
```

The method delegates to:

```js
_countAcrossSlots(
  'UNLINK',
  keys,
  options,
);
```

## **14.2 Node selection**

`UNLINK` is not read-only, so the helper selects slot masters.

## **14.3 Return**

The helper converts each endpoint reply to a number and returns their sum.

## **14.4 Redis-side behavior**

⚠️ **External Redis behavior:** `UNLINK` and `DEL` have different server-side deletion behavior.

This coordinator does not normalize or emulate those differences. It only selects endpoints, sends the chosen command, and aggregates numeric replies.

---

# **15. Shared Count Algorithm**

The internal implementation is:

```txt
scatter(command, keys, options)
            │
            ▼
For every endpoint group concurrently:
            │
            ├─► registry.get(group.node)
            ├─► client.sendCommand([
            │      command,
            │      ...group.keys
            │    ])
            └─► Number(reply) || 0
            │
            ▼
sum all group counts
```

## **15.1 Numeric normalization**

The expression:

```js
Number(reply) || 0
```

has these consequences:

| Per-node reply     |                              Group contribution |
| ------------------ | ----------------------------------------------: |
| `3`                |                                             `3` |
| `'3'`              |                                             `3` |
| `Buffer.from('3')` | `3` when JavaScript numeric conversion succeeds |
| `0`                |                                             `0` |
| `null`             |                                             `0` |
| `undefined`        |                                             `0` |
| Non-numeric value  |                                             `0` |
| `NaN`              |                                             `0` |

The helper does not reject merely because a reply cannot be converted to a useful number.

This can hide an unexpected delegated reply shape by treating it as zero.

## **15.2 No per-group return details**

The public count methods expose only the sum.

They do not return:

* Counts by endpoint.
* Counts by slot.
* Counts by key.
* Selected node metadata.
* Group errors alongside successful counts.

Use `scatter()` separately when the endpoint plan itself needs to be inspected.

---

# **16. Count Request and Reply Separation**

| Layer                          | Behavior                                                       |   |                   |
| ------------------------------ | -------------------------------------------------------------- | - | ----------------- |
| RawNode Redis sends            | One `EXISTS`, `DEL`, or `UNLINK` command per selected endpoint |   |                   |
| Redis normally replies         | ⚠️ External Redis behavior: normally an integer count          |   |                   |
| Standalone node client exposes | Its parsed integer or equivalent result                        |   |                   |
| `RedisCluster` normalizes      | `Number(reply)                                                 |   | 0` for each group |
| `RedisCluster` returns         | Sum of all normalized group counts                             |   |                   |

The final return loses information about which group contributed each portion of the total.

---

# **17. Options Contract**

The methods accept `options = {}`, but the options object is not forwarded to the per-node `sendCommand()` calls.

## **17.1 Options used by the current implementation**

| Option       |            `scatter()` |                 `mgetAcrossSlots()` |                       Count helpers |
| ------------ | ---------------------: | ----------------------------------: | ----------------------------------: |
| `readPolicy` | Used by node selection | Used indirectly through `scatter()` | Used indirectly through `scatter()` |

For `MGET` and `EXISTS`, a replica-oriented read policy can affect placement.

For `DEL` and `UNLINK`, command metadata prevents replica selection.

## **17.2 Options not forwarded to node execution**

The following per-call options do not reach the generated per-node command in the current implementation:

```txt
signal
timeoutMs
dedicated
acquireTimeoutMs
maxRedirects
maxTransientRetries
retryDelayMs
retryDelayMaxMs
routeBy
routeKey
unknownClusterKeys
commandName
```

For example:

```js
await cluster.mgetAcrossSlots(keys, {
  readPolicy: 'master',
  timeoutMs: 2_000,
  signal,
});
```

uses `readPolicy` during grouping, but the helper sends:

```js
client.sendCommand(
  ['MGET', ...group.keys],
);
```

without `timeoutMs` or `signal`.

Underlying standalone-client defaults can still apply, but these helper-level values are not forwarded.

## **17.3 No explicit routing override**

`routeBy` and `routeKey` are irrelevant to the grouping phase.

Each supplied key is always passed directly to `calculateSlot()`.

## **17.4 No unknown-key-spec policy**

The helpers do not call `getCommandSlot()`.

They therefore do not use:

```txt
unknownClusterKeys
```

Every supplied key is treated as the routing key for its own group placement.

---

# **18. No Automatic Connection**

None of the five public methods starts cluster connection work.

This differs from:

```txt
sendCommand()
sendCommandToKey()
pipeline()
acquireRole()
forEachNode()
```

Normal usage should explicitly establish readiness:

```js
await cluster.connect();

const values = await cluster.mgetAcrossSlots(keys);
```

Without a current topology, the Promise rejects during `_selectNode()`.

> **Auto-connect race**
>
> Even when constructor auto-connect is enabled, calling a cross-slot helper immediately after construction can run before topology discovery has completed. The helper does not join `_connectPromise`.

---

# **19. Registry Client Acquisition**

`scatter()` itself does not acquire clients.

The execution helpers call:

```js
registry.get(group.node, ...)
```

for every endpoint group.

The current registry:

* Reuses an existing non-closed client for that endpoint.
* Otherwise constructs a standalone node client.
* Disables that node client’s constructor auto-connect.
* Explicitly awaits its connection.
* Enables read-only bootstrap when the selected node is a replica.
* Removes and disconnects a newly created client when connection fails.
* Retains successful clients for later coordinator operations. 

The cross-slot helpers do not close these clients after execution.

Client ownership remains with `ClusterNodeRegistry`, and cluster cleanup should be awaited through:

```js
await cluster.close(...);
```

---

# **20. Redirections and Transient Errors**

The helpers send commands directly through standalone node clients:

```js
client.sendCommand(...)
```

They do not call the cluster’s routed command loop:

```js
_executeRouted(...)
```

## **20.1 Behaviors not applied**

A per-group failure does not receive cluster-level:

* `MOVED` parsing and immediate slot patching.
* `ASK` handling with `ASKING`.
* Forced-endpoint retry.
* Transient `TRYAGAIN` retry.
* Transient `CLUSTERDOWN` retry.
* Transient `LOADING` retry.
* Transient `READONLY` retry.
* Exponential cluster backoff.
* Route-history attachment.
* `retryable = false` assignment by the cluster wrapper.
* Redirect-limit handling.

## **20.2 Error exposure**

A per-node command failure rejects the overall helper Promise with the delegated error.

The cross-slot coordinator adds no helper-specific error wrapper.

A `MOVED`, `ASK`, or cross-slot Redis error can therefore be exposed directly rather than consumed and retried by `RedisCluster`.

## **20.3 Metrics consequence**

Because `_executeRouted()` is bypassed, per-group attempts do not increment these cluster-level routed-command counters:

```txt
commands
errors
moved
ask
transientRetries
```

The standalone node clients maintain their own command metrics.

---

# **21. Failure and Partial-Completion Semantics**

All endpoint commands are started through `Promise.all()`.

## **21.1 One failure rejects the complete helper**

If any group rejects:

* The public helper rejects.
* Successful group values or counts are not returned.
* Other already-started groups are not automatically cancelled.
* No group is replayed through another node.
* No aggregate partial-success result is produced.

## **21.2 Read helpers**

For `mgetAcrossSlots()` and `existsAcrossSlots()`:

* Other reads may still complete after the outward Promise has rejected.
* Their results are discarded by the failed aggregate operation.
* No data mutation is performed by this coordinator.

## **21.3 Write helpers**

For `delAcrossSlots()` and `unlinkAcrossSlots()`:

```txt
Group A succeeds
Group B fails
Group C succeeds
```

can produce:

```txt
Overall Promise: rejected
Group A changes: retained
Group C changes: retained
```

There is no rollback.

> **Atomicity**
>
> These helpers are not atomic across endpoints, slots, or commands. They do not create a Redis transaction.

---

# **22. Ordering Semantics**

| Surface                    | Ordering behavior                                      |
| -------------------------- | ------------------------------------------------------ |
| `scatter().list`           | Original input order                                   |
| `group.keys`               | Original relative order of keys assigned to the group  |
| `group.indexes`            | Original indexes corresponding to `group.keys`         |
| `groups` Map               | Endpoint insertion order based on first selected key   |
| Endpoint execution         | Concurrent; completion order is unspecified            |
| `mgetAcrossSlots()` return | Reconstructed original input order                     |
| Count-helper return        | No per-key ordering; replies are reduced to one number |

The coordinator does not sort by:

* Slot number.
* Endpoint.
* Master ID.
* Replica ID.
* Input key text.
* Group completion time.

---

# **23. Empty and Single-Key Behavior**

## **23.1 Empty list**

| Method                  | Result                            | Redis commands |
| ----------------------- | --------------------------------- | -------------: |
| `scatter(command, [])`  | `{ list: [], groups: new Map() }` |            `0` |
| `mgetAcrossSlots([])`   | `[]`                              |            `0` |
| `existsAcrossSlots([])` | `0`                               |            `0` |
| `delAcrossSlots([])`    | `0`                               |            `0` |
| `unlinkAcrossSlots([])` | `0`                               |            `0` |

Every successful empty call still performs one successful `scatter()` operation and increments `scatteredCommands`.

## **23.2 One key**

A scalar key is wrapped into a one-element array.

`mgetAcrossSlots('key')` still sends:

```txt
MGET key
```

and returns a one-element array.

It does not substitute `GET`.

The count helpers return one numeric count.

---

# **24. Duplicate-Key Behavior**

The methods preserve duplicates throughout grouping.

```js
const keys = [
  'item:{42}',
  'item:{42}',
  'item:{42}',
];
```

The endpoint command can contain:

```txt
MGET item:{42} item:{42} item:{42}
```

or:

```txt
EXISTS item:{42} item:{42} item:{42}
```

For `mgetAcrossSlots()`, each duplicate has its own output position.

For count helpers, duplicate behavior is controlled by Redis’s command semantics and then folded into the returned sum.

No deduplication optimization is implemented.

---

# **25. Metric Semantics**

The constructor initializes:

```js
scatteredCommands: 0
```

Every successful `scatter()` call performs:

```js
this._metrics.scatteredCommands++;
```

## **25.1 What the counter means**

It counts completed scatter-plan creations.

It does not count:

* Input keys.
* Slots.
* Endpoint groups.
* Redis commands.
* Successful group commands.
* Successful helper executions.

## **25.2 Examples**

| Operation                                | Counter increment |
| ---------------------------------------- | ----------------: |
| `scatter('MGET', 100 keys)`              |               `1` |
| `mgetAcrossSlots(100 keys)`              |               `1` |
| `existsAcrossSlots(100 keys)`            |               `1` |
| `scatter('GET', [])`                     |               `1` |
| Slot calculation fails before return     |               `0` |
| Scatter succeeds, later MGET group fails |               `1` |

The counter is exposed by:

```js
cluster.metrics().scatteredCommands
```

## **25.3 No direct helper events**

These methods emit no events specifically named:

```txt
scatter
scatter:error
cross-slot
cross-slot:error
mget:group
```

Node lifecycle events can still be forwarded when registry clients connect, disconnect, or reconnect.

---

# **26. Error Inventory**

All five public methods are declared `async`. Errors raised inside them are exposed as rejected Promises.

| Error / Code                        | Origin                         | Trigger                                                     | Delivery                                            |
| ----------------------------------- | ------------------------------ | ----------------------------------------------------------- | --------------------------------------------------- |
| `REDIS_CLUSTER_TOPOLOGY_MISSING`    | Cluster selector               | No topology is installed                                    | Rejected Promise                                    |
| `REDIS_CLUSTER_SLOT_UNMAPPED`       | Cluster selector               | A key calculates to a slot absent from the current topology | Rejected Promise                                    |
| `REDIS_SLOT_KEY_TOO_LARGE`          | Slot calculator                | Key bytes exceed the calculator’s limit                     | Rejected Promise                                    |
| `REDIS_SLOT_INVALID_KEY`            | Slot calculator                | A key cannot be converted to bytes                          | Rejected Promise                                    |
| `REDIS_CLUSTER_REGISTRY_CLOSED`     | Node registry                  | Execution helper requests a client after registry closure   | Rejected Promise                                    |
| `REDIS_CLUSTER_NODE_CONNECT_FAILED` | Node registry                  | A selected endpoint client cannot become ready              | Rejected Promise                                    |
| `REDIS_COMMAND_ENCODE_FAILED`       | Standalone node client         | A grouped command cannot be encoded                         | Rejected Promise                                    |
| `REDIS_CLIENT_CLOSED`               | Standalone node client         | A group command reaches a closed client path                | Rejected Promise                                    |
| Redis server error                  | Redis / standalone node client | Server rejects a grouped command                            | Rejected Promise                                    |
| `MOVED` or `ASK` server reply       | Redis / standalone node client | Topology is stale or a slot is migrating                    | Rejected Promise; no helper-level redirection retry |
| Cross-slot server error             | Redis                          | One endpoint group still contains keys from different slots | Rejected Promise                                    |

The exact Redis-controlled message and code may vary with Redis version and server state.

## **26.1 No route history**

Errors from these methods do not receive the cluster command loop’s:

```txt
routeHistory
retryable = false
```

assignments.

## **26.2 Count reply coercion is not an error**

An unexpected non-numeric successful reply is converted to zero rather than rejected by the count helper.

---

# **27. Inspect an Endpoint Scatter Plan**

## **Prerequisites**

* The cluster has completed topology discovery.
* The supplied command name accurately represents the intended read/write classification.
* Endpoint information can be treated as operationally sensitive metadata.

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

try {
  await cluster.connect();

  const keys = [
    'profile:{1}:name',
    'profile:{2}:name',
    'profile:{1}:status',
  ];

  const plan = await cluster.scatter(
    'MGET',
    keys,
    {
      readPolicy: 'master',
    },
  );

  console.log('Input list:', plan.list);

  for (const [endpoint, group] of plan.groups) {
    console.log({
      endpoint,
      indexes: group.indexes,
      keys: group.keys,
      role: group.node.role,
    });
  }
} finally {
  await cluster.close({
    drain: false,
  });
}
```

## **Behavior**

* No `MGET` is sent.
* No group client is acquired.
* The result identifies endpoint groups and original indexes.
* The plan does not include slot numbers.
* A group can contain more than one slot.

---

# **28. Ordered `MGET` Reconstruction**

The following example deliberately uses one hash tag so that all keys are same-slot under the current grouping implementation.

## **Prerequisites**

* A reachable Redis Cluster.
* The supplied keys exist or are allowed to return `null`.
* The underlying parser return mode is understood.

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
    readPolicy: 'master',
  },
);

cluster.on('error', console.error);

const keys = [
  'profile:{42}:name',
  'profile:{42}:status',
  'profile:{42}:plan',
];

try {
  await cluster.connect();

  const values = await cluster.mgetAcrossSlots(
    keys,
    {
      readPolicy: 'master',
    },
  );

  for (let index = 0; index < keys.length; index++) {
    const value = values[index];

    console.log({
      key: keys[index],
      value:
        Buffer.isBuffer(value)
          ? value.toString('utf8')
          : value,
    });
  }
} finally {
  await cluster.close({
    drain: true,
  });
}
```

## **Return shape**

```txt
Array with the same logical length and ordering as keys
```

Each entry is passed through from the per-node `MGET` result.

## **Limitation**

This example uses same-slot keys. Arbitrary keys can be grouped into one endpoint command without being same-slot.

---

# **29. Count and Remove Same-Slot Keys**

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

const keys = [
  'cache:{batch-17}:a',
  'cache:{batch-17}:b',
  'cache:{batch-17}:c',
];

try {
  await cluster.connect();

  const existing = await cluster.existsAcrossSlots(
    keys,
    {
      readPolicy: 'master',
    },
  );

  console.log('Existing count:', existing);

  const unlinked = await cluster.unlinkAcrossSlots(keys);

  console.log('Unlinked count:', unlinked);
} finally {
  await cluster.close({
    drain: true,
  });
}
```

## **Behavior**

* `EXISTS` can use the supplied master-only override.
* `UNLINK` is master-routed by command metadata.
* Each method returns one aggregated number.
* The operations are separate and are not enclosed in a transaction.
* The returned `EXISTS` count and later `UNLINK` count can differ if state changes between calls.

---

# **30. Arbitrary-Slot Ordered Reads Through Routed Single-Key Commands**

When arbitrary keys must avoid endpoint-level multi-key grouping, one source-valid alternative is one routed `GET` per key:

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

const keys = [
  'profile:{1}:name',
  'profile:{2}:name',
  'profile:{3}:name',
];

try {
  await cluster.connect();

  const values = await Promise.all(
    keys.map((key) =>
      cluster.sendCommandToKey(
        key,
        ['GET', key],
        {
          readPolicy: 'master',
        },
      ),
    ),
  );

  console.log(values);
} finally {
  await cluster.close({
    drain: true,
  });
}
```

## **Behavior**

* Each Redis command contains one key.
* `Promise.all()` preserves input Promise ordering.
* Every call uses the cluster routed-command loop.
* MOVED, ASK, and permitted transient handling remain available.
* This performs one logical Redis command per key rather than one command per endpoint group.

---

# **31. Resource Ownership**

| Resource                         | `scatter()` | Execution helpers |
| -------------------------------- | ----------: | ----------------: |
| New result arrays / Map          |         Yes |               Yes |
| Topology read                    |         Yes |               Yes |
| Node-client lookup               |          No |               Yes |
| New standalone client possible   |          No |               Yes |
| Dedicated role lease             |          No |                No |
| Retry timer                      |          No |                No |
| Cluster refresh                  |          No |                No |
| Client cleanup performed locally |          No |                No |

Any standalone client created for an endpoint remains in the registry.

Cleanup remains a cluster-level responsibility:

```js
await cluster.close({
  drain: true,
});
```

---

# **32. Performance Characteristics**

Let:

```txt
K = number of input keys
G = number of selected endpoint groups
```

## **32.1 Grouping work**

The grouping phase performs:

* `K` slot calculations.
* `K` node selections.
* `K` endpoint-ID calculations.
* `K` Map lookups or insertions.
* `K` key appends.
* `K` index appends.

The grouping work is linear in the number of keys, in addition to the byte-processing cost of calculating each key’s slot.

## **32.2 Allocation**

`scatter()` allocates:

* One Map.
* Up to `G` group records.
* Up to `G` key arrays.
* Up to `G` index arrays.
* One wrapper array only when the input was not already an array.

`mgetAcrossSlots()` additionally allocates one output array of length `K`.

The count helpers allocate one count-Promise/result entry per group.

## **32.3 Endpoint concurrency**

The execution helpers start up to `G` endpoint commands concurrently.

There is no cross-slot-helper concurrency limit.

## **32.4 Command count**

The intended network-command count is:

```txt
G
```

not:

```txt
K
```

However, grouping by endpoint rather than exact slot can reduce the command count by combining keys that are not locally proven valid in one cluster multi-key command.

## **32.5 No chunking**

One endpoint group becomes one command regardless of group size.

The helper does not split a large group by:

* Key count.
* Encoded command bytes.
* Slot.
* Batch size.
* Node pressure.

Large groups can reach encoder or Redis command limits.

## **32.6 No benchmark guarantee**

> No benchmark result is established by this module. Measure topology-refresh cost, routed-command latency, redirect frequency, replica-read behavior, pipeline fan-out, node-connection pressure, allocations, and event-loop delay in the deployment environment.

---

# **33. Security and Operational Safety**

## **33.1 Raw key material**

Keys are sent to standalone node clients as provided.

The helper does not redact, hash, namespace, or validate application key contents.

## **33.2 Endpoint metadata exposure**

`scatter()` exposes:

* Canonical endpoint IDs.
* Topology-node records.
* Original keys.
* Original indexes.

Do not export the plan to untrusted logs or diagnostics without considering topology and key sensitivity.

## **33.3 Large or hostile key lists**

Every key is hashed and retained in a group array.

A large list can increase:

* CPU time for CRC16 calculation.
* Map and array allocations.
* Command encoding size.
* Pending work on several node clients.

No helper-level key-count limit is enforced.

## **33.4 Replica reads**

`MGET` and `EXISTS` can be routed to replicas.

⚠️ Replica freshness and replication lag are external Redis behavior.

Use:

```js
{
  readPolicy: 'master',
}
```

when the current source’s master-selection path is required.

## **33.5 Partial writes**

`delAcrossSlots()` and `unlinkAcrossSlots()` can mutate some endpoint groups before another group rejects.

Do not treat a rejected Promise as proof that no key was changed.

## **33.6 No helper-level cancellation**

A passed `AbortSignal` is not forwarded to the endpoint `sendCommand()` calls by these helpers.

Once group requests have begun, this coordinator provides no public helper-level cancellation controller for them.

---

# **34. Confirmed Limitations**

| Limitation                                                        | Current behavior                                                   |
| ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| No automatic connection                                           | The helpers do not call `connect()`                                |
| Topology required                                                 | `scatter()` immediately uses `_selectNode()`                       |
| Endpoint grouping, not slot grouping                              | Different slots on one endpoint enter one multi-key command        |
| Arbitrary cross-slot success is not established                   | Redis may reject an endpoint group containing multiple slots       |
| `scatter()` does not execute                                      | It only returns `{ list, groups }`                                 |
| No slot details in plan                                           | Group records contain node, keys, and indexes only                 |
| No defensive copy of array input                                  | `result.list` aliases the supplied array                           |
| Mutable plan                                                      | Map, group arrays, and node references are not frozen              |
| No key flattening                                                 | Nested arrays are treated as key values rather than expanded lists |
| No duplicate removal                                              | Every input occurrence is retained                                 |
| No helper-level command validation                                | `command` is used only for metadata classification                 |
| Only `readPolicy` is operationally consumed from per-call options | Other execution options are not forwarded                          |
| No per-call timeout forwarding                                    | `timeoutMs` is ignored by endpoint command calls                   |
| No per-call abort forwarding                                      | `signal` is ignored by endpoint command calls                      |
| No route override                                                 | `routeBy` and `routeKey` do not affect grouping                    |
| No cluster redirect loop                                          | MOVED and ASK are not consumed by these helpers                    |
| No transient retry loop                                           | TRYAGAIN, CLUSTERDOWN, LOADING, and READONLY are not retried here  |
| No route history                                                  | Errors do not gain cross-slot helper attempt records               |
| No group concurrency limit                                        | Every endpoint group starts through `Promise.all()`                |
| No group chunking                                                 | One endpoint produces one potentially large command                |
| One failure rejects the aggregate                                 | Successful group results are not returned                          |
| No cancellation of sibling groups                                 | Other endpoint requests can continue after one rejects             |
| No cross-group atomicity                                          | DEL and UNLINK can partially succeed                               |
| No rollback                                                       | Successful mutations are retained after aggregate failure          |
| MGET reply shape is assumed                                       | The helper does not verify array type or length                    |
| Missing MGET entries can become `undefined`                       | Short delegated replies are not rejected locally                   |
| Count replies are coerced                                         | Non-numeric successful replies become zero                         |
| Count methods lose per-group detail                               | Only one summed number is returned                                 |
| Metric naming is coarse                                           | `scatteredCommands` counts completed scatter-plan calls            |
| Empty plans increment the metric                                  | No Redis command is required for the increment                     |
| Cluster routed-command counters are bypassed                      | Per-group work occurs on standalone node clients                   |
| No helper-specific events                                         | Operations are observed through Promises and broader node events   |
| No benchmark result                                               | Performance must be measured in the deployment environment         |

---

# **35. Chapter Summary**

The cross-slot helper flow begins with one slot calculation and one node selection per key:

```txt
key
  │
  ▼
calculateSlot()
  │
  ▼
select master or eligible replica
  │
  ▼
group by endpoint
```

The public methods then behave as follows:

```txt
scatter()
  └─ returns the endpoint plan without sending Redis commands

mgetAcrossSlots()
  ├─ sends one MGET per endpoint group
  └─ reconstructs values by original input indexes

existsAcrossSlots()
delAcrossSlots()
unlinkAcrossSlots()
  ├─ send one command per endpoint group
  ├─ convert each reply with Number(reply) || 0
  └─ return the sum
```

The defining rules are:

* Scalar key input is wrapped into an array; array input is retained by reference.
* Keys and duplicates remain in original order.
* Every key is individually hashed and individually node-selected.
* `MGET` and `EXISTS` can use eligible replicas.
* `DEL` and `UNLINK` remain master-routed.
* Groups are keyed by endpoint identity rather than exact slot.
* Endpoint grouping does not establish same-slot validity for the resulting multi-key command.
* `mgetAcrossSlots()` restores original value ordering through stored indexes.
* Count helpers discard per-group details and return one JavaScript number.
* Endpoint groups execute concurrently with no helper-level concurrency limit.
* One failure rejects the entire aggregate operation without cancelling sibling groups.
* Write helpers provide no cross-group atomicity or rollback.
* Helper options are not forwarded to per-node command execution; only read policy currently affects grouping.
* These methods bypass the cluster MOVED, ASK, transient retry, and route-history loop.
* `scatter()` increments `scatteredCommands` once per completed plan, not once per key or network command.
* Registry clients created during execution remain registry-owned and must be cleaned up through awaited cluster shutdown.

Reply: “Begin Chapter 10” to continue.
