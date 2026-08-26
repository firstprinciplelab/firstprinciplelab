# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 6 — MOVED, ASK, Transient Errors, Retry Safety, and Route History**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/topology/Endpoint.js`, `src/redis/topology/ClusterTopology.js`, `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/commands/metadata.js`, `src/redis/public/errors.js`, `src/redis/client.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/utils/scripts.js`, `src/redis/features/functions/FunctionManager.js`
> Source status: Current source verified for this chapter.  

# **1. Chapter Scope**

This chapter documents the routed execution loop used by the public cluster command APIs:

```js
sendCommand(args, options = {})
sendCommandToKey(key, args, options = {})
```

After a command’s initial slot and metadata have been determined, `RedisCluster` must account for four possible outcomes:

1. The selected node returns a successful command result.
2. Redis returns a `MOVED` redirection.
3. Redis returns an `ASK` redirection.
4. Redis or the transport produces another error, including one of the recognized transient prefixes.

The core retry coordinator is the internal method:

```js
_executeRouted(args, initialSlot, metadata, options)
```

🔒 **Internal / unstable API:** `_executeRouted()` is not a public method. Applications interact with this behavior through `sendCommand()`, `sendCommandToKey()`, and generated command methods that ultimately use the routed command path.

---

# **2. What Problem Does Redirect and Retry Coordination Solve?**

A command can be routed correctly according to the current topology and still reach a node whose view of the cluster has changed.

This can happen while:

* A slot changes ownership.
* A slot is being migrated.
* A node has become read-only.
* The cluster is temporarily unavailable.
* Redis is loading data.
* A command should be retried after `TRYAGAIN`.
* The transport reports an ambiguous failure after bytes may have been written.

`RedisCluster` therefore needs to distinguish between errors that require:

* A permanent local slot update.
* A temporary connection-affine retry.
* A metadata-approved delayed retry.
* Immediate terminal rejection.

The implemented decision order is:

```txt
Caught command error
        │
        ▼
Parse MOVED or ASK?
        │
   ┌────┴────┐
   │         │
  yes        no
   │         │
   ▼         ▼
Redirect    Message starts with a
handling    recognized transient code?
                 │
            ┌────┴────┐
            │         │
           yes        no
            │         │
            ▼         ▼
     Retry-safety   Terminal error
         gate       wrapping
            │
       ┌────┴────┐
       │         │
    approved   denied
       │         │
       ▼         ▼
 delay/retry   Terminal error
               wrapping
```

A redirection is processed before transient-prefix matching.

---

# **3. Routed Execution Mental Model**

```txt
Initial command, slot, and metadata
              │
              ▼
      Select topology node
              │
              ▼
 Acquire per-node standalone client
              │
              ▼
    Record route-history attempt
              │
              ▼
       Send original command
              │
 ┌────────────┼─────────────────────────────┐
 │            │                             │
 ▼            ▼                             ▼
Success      MOVED / ASK                   Other error
 │            │                             │
 │      parse redirected slot               ▼
 │      and endpoint                  Recognized transient?
 │            │                        │             │
 │       ┌────┴────┐                  yes            no
 │       │         │                   │             │
 │     MOVED      ASK          canRetryAfter()?      │
 │       │         │              │        │         │
 │       ▼         ▼             yes       no        │
 │  patch slot   mark next        │         │         │
 │  schedule     attempt as       ▼         └─────────┤
 │  refresh      ASK retry   optional refresh         │
 │       │         │         exponential delay        │
 │       └────┬────┘                │                 │
 │            ▼                     ▼                 ▼
 │     force redirect endpoint   retry normally   wrap and reject
 │            │
 │            ▼
 │       next attempt
 │
 ▼
Return per-node command result
```

The retry state belongs to one logical command call. It is not stored globally on the cluster object.

---

# **4. Retry State Maintained Per Command**

The routed loop creates the following local state:

| State              |                                Initial value | Purpose                                               |
| ------------------ | -------------------------------------------: | ----------------------------------------------------- |
| `command`          |             Uppercase text form of `args[0]` | Metrics and error context                             |
| `history`          |                                         `[]` | Records attempted routes                              |
| `slot`             | Computed or explicitly supplied initial slot | Current routing slot                                  |
| `forcedEndpoint`   |                                       `null` | Redirect destination that bypasses topology selection |
| `ask`              |                                      `false` | Whether the next attempt must send `ASKING` first     |
| `transientAttempt` |                                          `0` | Number of approved transient retries                  |
| `maxRedirects`     |          Per-call override or cluster option | Outer routed-attempt budget                           |

The command name is normalized by:

```js
const command = text(args[0]).toUpperCase();
```

A Buffer command name is converted as UTF-8 before uppercasing.

---

# **5. Attempt and Retry Budgets**

## **5.1 Outer loop**

The retry loop is:

```js
for (
  let attempt = 0;
  attempt <= maxRedirects;
  attempt++
) {
  // ...
}
```

With the default:

```txt
maxRedirects = 8
```

the loop permits at most nine execution attempts:

```txt
attempt 0  initial attempt
attempt 1  first retry
...
attempt 8  eighth retry
```

A successful result exits immediately.

## **5.2 `maxRedirects` is also the outer transient-attempt limit**

Despite its name, `maxRedirects` controls the complete routed loop. Both of the following consume an outer iteration:

* `MOVED` or `ASK` retries.
* Approved transient retries.

> **Naming caveat**
>
> `maxRedirects` is not exclusively a redirection counter. A mixed sequence of redirects and transient retries shares the same outer attempt budget.

For example, with:

```js
{
  maxRedirects: 2,
  maxTransientRetries: 10,
}
```

the routed loop still permits only three command attempts.

If a retry is approved on the final permitted iteration, the loop exits and rejects with the redirect-limit error even when the final retry-causing response was transient.

## **5.3 Relevant options**

| Option                |         Default |                       Per-command override | Runtime behavior                                                         |
| --------------------- | --------------: | -----------------------------------------: | ------------------------------------------------------------------------ |
| `maxRedirects`        |             `8` |        Yes, through `options.maxRedirects` | Converted with `Number()` and used as the outer loop limit               |
| `maxTransientRetries` |             `3` | No direct per-call override in this method | Limits approved transient retries                                        |
| `retryDelayMs`        |            `25` |                No direct per-call override | Base exponential delay                                                   |
| `retryDelayMaxMs`     |           `500` |                No direct per-call override | Caps exponential delay                                                   |
| `signal`              |            None |                                        Yes | Forwarded to command execution and used to abort local retry delay       |
| `acquireTimeoutMs`    |       Delegated |                                        Yes | Used as the ASK transaction-role acquisition timeout                     |
| `dedicated`           |       Delegated |                                        Yes | Used by ordinary attempts; forced to `false` for ASK handling            |
| `readPolicy`          | Cluster default |                                        Yes | Used for ordinary topology selection; not for a forced redirect endpoint |

The constructor permits `options.cluster` to override all four numeric retry options:

```txt
maxRedirects
maxTransientRetries
retryDelayMs
retryDelayMaxMs
```

Only `maxRedirects` is read from the individual command options by `_executeRouted()`.

## **5.4 No numeric validation in this coordinator**

The retry options are converted with `Number()` but are not otherwise validated by this module.

Consequences include:

* A negative `maxRedirects` skips the command-attempt loop.
* `NaN` also prevents the loop from running.
* `Infinity` creates no finite outer limit.
* Fractional values participate directly in the numeric loop comparison.
* Invalid delay values can result in immediate retry behavior.

Use finite, non-negative values.

---

# **6. Error Classification Order**

Each caught error follows this exact order:

```js
const redirect = parseRedirection(error?.message);

if (redirect) {
  // MOVED or ASK
}

const message = String(error?.message || error);
const transient = TRANSIENT.exec(message);

if (retryable) {
  // delayed transient retry
}

// terminal wrapping
```

| Priority | Classification       | Detection                                    |
| -------: | -------------------- | -------------------------------------------- |
|        1 | `MOVED` or `ASK`     | `parseRedirection(error.message)`            |
|        2 | Recognized transient | Message-prefix regular expression            |
|        3 | Terminal             | Any error not retried by the first two paths |

Redirection detection is therefore attempted even when the caught error has a different JavaScript error class.

---

# **7. Redirection Parsing**

The current endpoint helper recognizes:

```txt
MOVED <slot> <endpoint>
ASK <slot> <endpoint>
```

using a case-insensitive expression that accepts the redirection token:

* At the beginning of the error message.
* After whitespace within the error message.

The slot must consist of decimal digits.

## **7.1 Parsed result**

```js
{
  type: 'MOVED' | 'ASK',
  slot: Number,
  endpoint: { host, port },
  rawEndpoint: String,
}
```

`RedisCluster` uses:

```txt
type
slot
endpoint
```

The `rawEndpoint` string is not retained in route history or in the immediate MOVED topology node.

## **7.2 Redirect endpoint formats**

The supporting endpoint parser handles:

* `host:port`
* Bracketed IPv6 endpoints such as `[::1]:7000`
* A Redis cluster bus-port suffix such as `host:7000@17000`

The text after `@` is removed before endpoint normalization.

An endpoint without a numeric final port uses the endpoint parser’s default Redis port.

## **7.3 No slot-range validation in the redirection parser**

`parseRedirection()` converts the slot to a number but does not check that it is within:

```txt
0–16,383
```

A valid Redis Cluster redirection is expected to supply a valid cluster slot. That expectation is ⚠️ **external Redis behavior**.

## **7.4 Endpoint mapping**

After parsing, the coordinator applies:

```js
mapEndpoint(
  redirect.endpoint,
  this.registry.mapEndpoint,
  {
    slot,
    redirect: redirect.type,
  },
);
```

The configured mapper therefore receives context containing:

```js
{
  host,
  port,
  slot,
  redirect: 'MOVED' | 'ASK',
}
```

The mapped endpoint becomes the forced retry destination.

> **Mapper idempotence**
>
> The coordinator maps the redirect endpoint before storing it as `forcedEndpoint`. The current registry maps the node endpoint again during `registry.get()`. A redirect mapper should therefore be deterministic and idempotent.

An invalid parsed or mapped endpoint can reject with:

```txt
REDIS_ENDPOINT_INVALID
```

Errors thrown while parsing or mapping a redirection occur inside the redirect-processing branch and are not passed through the later terminal `wrapRedisError()` path.

---

# **8. `MOVED` Handling**

⚠️ **External Redis behavior:** `MOVED` normally indicates that the command’s slot is owned by a different node and that the client should update its routing knowledge.

The current coordinator treats `MOVED` as an immediate local topology correction followed by a background full refresh.

## **8.1 Exact MOVED sequence**

```txt
Selected node returns MOVED
          │
          ▼
Parse redirected slot and endpoint
          │
          ▼
Apply configured endpoint mapping
          │
          ▼
Increment MOVED metrics
          │
          ▼
Immediately patch one topology slot
          │
          ├─► add mapped master node
          ├─► increment topology generation
          ├─► set topology source to MOVED
          └─► preserve existing replica IDs
          │
          ▼
Rebuild that compatibility slot pointer
          │
          ▼
Mark scripts unloaded
          │
          ▼
Invalidate Redis Function loaded state
          │
          ▼
Emit topology:moved
          │
          ▼
Queue background full topology refresh
          │
          ▼
Retry original command at forced endpoint
```

## **8.2 Forced node**

The next attempt constructs a synthetic master-node record:

```js
{
  id: endpointId(forcedEndpoint),
  endpoint: forcedEndpoint,
  role: 'master',
}
```

It then asks the registry for that node client:

```js
client = await this.registry.get(node);
```

The forced retry bypasses normal slot-route and read-policy selection.

A command originally sent to a replica is therefore retried against the redirected endpoint as a master-role node.

## **8.3 Immediate topology patch**

The patched node stored by `_applyMoved()` is:

```js
{
  id: endpointId(endpoint),
  endpoint,
  announced: endpoint,
  role: 'master',
  masterId: null,
  health: 'online',
}
```

Both `endpoint` and `announced` contain the mapped endpoint, not the original raw redirect text.

The supporting `ClusterTopology.withMoved()`:

* Copies the topology slot array.
* Copies the node Map.
* Adds or replaces the mapped master node.
* Replaces the route for one slot.
* Preserves the previous route’s replica IDs when available.
* Sets the route range to that single slot.
* Sets `source` to `'MOVED'`.
* Increments the generation by one.
* Preserves the previous `complete` flag.
* Increments `coveredSlots` only when the slot was previously unmapped.
* Assigns a new topology creation timestamp.

## **8.4 Compatibility slot pointer**

The coordinator immediately rebuilds only:

```js
cluster.slots[redirectedSlot]
```

The rebuild uses:

```js
registry.peek(node)
```

`peek()` does not create or connect a client.

Because the forced endpoint client is normally acquired on the following loop iteration, the compatibility pointer can remain `null` even though `cluster.topology.route(slot)` already points to the new master.

The canonical routing change is stored in `cluster.topology`, not in the compatibility pointer array.

## **8.5 Script and Function invalidation**

A MOVED patch calls:

```js
this.scripts?.markUnloaded?.();
this.functions?.invalidate?.();
```

With the current manager implementations:

* `markUnloaded()` clears recorded loaded scopes for all registered scripts.
* `invalidate()` clears the Function manager’s loaded-state map and increments its invalidation metric.

This does not itself send `SCRIPT LOAD`, `FUNCTION LOAD`, or another Redis command.

## **8.6 Event**

The coordinator emits:

```js
'topology:moved'
```

with:

```js
{
  slot,
  endpoint,
  generation,
}
```

| Field        | Meaning                                        |
| ------------ | ---------------------------------------------- |
| `slot`       | Redirected Redis Cluster slot                  |
| `endpoint`   | Mapped endpoint                                |
| `generation` | Generation of the immediately patched topology |

There is no raw announced endpoint field in this payload.

## **8.7 Background full refresh**

After the immediate patch, a microtask starts:

```js
refreshTopology({
  reason: 'MOVED',
});
```

The refresh is not forced. It can adopt an already active normal refresh.

A failed background refresh emits:

```js
'topology:error'
```

The command retry does not wait for this background refresh before proceeding.

Consequently:

* The command may succeed against the forced endpoint while the full refresh later fails.
* A later full refresh can replace the immediate MOVED patch.
* Several concurrent MOVED responses can schedule several microtasks, although active normal refresh work may be deduplicated.

## **8.8 Redis request/reply separation**

| Layer                                     | Behavior                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| RawNode Redis initially sends             | The original command to the topology-selected node                                   |
| Redis normally replies                    | ⚠️ External Redis behavior: a `MOVED <slot> <endpoint>` error                        |
| RawNode Redis updates locally             | One slot route, script loaded state, Function loaded state, metrics, and event state |
| RawNode Redis retries                     | The original command at the mapped forced endpoint                                   |
| RawNode Redis refreshes in the background | `CLUSTER SHARDS`, with `CLUSTER SLOTS` fallback when applicable                      |
| RawNode Redis exposes                     | The successful retried command result, or a later terminal rejection                 |

The `MOVED` reply itself is not returned when the retry succeeds.

## **8.9 No rollback**

The immediate topology patch occurs before the forced endpoint client is necessarily connected.

If the forced client connection or retry later fails:

* The topology remains patched.
* Script and Function state remains invalidated.
* The `topology:moved` event has already fired.
* No rollback restores the preceding slot route.

---

# **9. `ASK` Handling**

⚠️ **External Redis behavior:** `ASK` normally represents a temporary slot migration condition. Redis requires `ASKING` and the redirected command to use the same connection.

`RedisCluster` does not permanently patch topology for `ASK`.

## **9.1 Exact ASK sequence**

```txt
Selected node returns ASK
          │
          ▼
Parse redirected slot and endpoint
          │
          ▼
Apply configured endpoint mapping
          │
          ▼
Increment ASK metrics
          │
          ▼
Set forced endpoint
Set ask = true
          │
          ▼
Next routed-loop attempt
          │
          ▼
Acquire transaction-role connection
from redirected standalone client
          │
          ▼
Send ASKING
          │
          ▼
Send original command
through the same leased client
          │
          ▼
Release or destroy lease
          │
          ▼
Return original command result
```

## **9.2 Connection affinity**

The ASK retry calls:

```js
client.withRole(
  'transaction',
  async (exclusive) => {
    await exclusive.sendCommand(
      ['ASKING'],
      {
        dedicated: false,
        role: 'transaction',
      },
    );

    return exclusive.sendCommand(
      args,
      {
        ...options,
        dedicated: false,
        role: 'transaction',
      },
    );
  },
  {
    signal: options.signal,
    timeoutMs: options.acquireTimeoutMs,
    destroyOnError: true,
  },
);
```

Both commands are sent through the same `exclusive` client:

```txt
ASKING
original command
```

The `ASKING` result is awaited and discarded. The original command’s result becomes the cluster command result.

## **9.3 Dedicated-role behavior**

The ASK path forces:

```txt
role: transaction
dedicated: false
```

on both per-node command calls.

The role client is already the dedicated pooled resource, so the commands are prevented from requesting another nested dedicated role.

## **9.4 Acquisition controls**

| Per-command option | ASK behavior                                                                   |
| ------------------ | ------------------------------------------------------------------------------ |
| `signal`           | Passed to transaction-role acquisition and forwarded with the original command |
| `acquireTimeoutMs` | Passed as the role pool’s `timeoutMs`                                          |
| `dedicated`        | Ignored for the ASK sequence; forced to `false`                                |
| `role`             | Ignored for the ASK sequence; forced to `'transaction'`                        |

The `ASKING` command itself is not explicitly passed the caller’s signal.

## **9.5 `destroyOnError`**

The cluster passes:

```js
destroyOnError: true
```

With the current default standalone client and `ConnectionPool` implementation:

1. The transaction-role resource is acquired through a lease.
2. If `ASKING` or the original command rejects, the lease is marked dirty.
3. The handler error is rethrown.
4. The lease is released in `finally`.
5. A dirty resource is destroyed instead of being returned to the idle pool.

A custom node-client implementation can define different delegated role behavior.

## **9.6 ASK does not mutate topology**

The ASK path does not call:

```js
topology.withMoved()
```

It therefore does not:

* Change the current slot owner.
* Increment topology generation.
* Invalidate script state.
* Invalidate Function state.
* Rebuild compatibility slots.
* Emit `topology:moved`.
* Schedule a MOVED background refresh.

The forced endpoint applies only to the retry state for that logical command.

## **9.7 Redis request/reply separation**

| Layer                         | Behavior                                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------- |
| RawNode Redis initially sends | The original command to the topology-selected node                                                             |
| Redis normally replies        | ⚠️ External Redis behavior: an `ASK <slot> <endpoint>` error                                                   |
| RawNode Redis then sends      | `ASKING`, followed by the original command on the same leased client                                           |
| Redis normally replies        | ⚠️ External Redis behavior: an acknowledgement to `ASKING`, followed by the original command’s result or error |
| RawNode Redis exposes         | Only the original command’s result, or a terminal rejection                                                    |

## **9.8 Subsequent failure behavior**

If the ASK retry produces another redirection:

* A new `ASK` updates the forced endpoint and retains ASK mode.
* A `MOVED` changes ASK mode to false, applies the MOVED patch, and schedules a full refresh.

If the ASK retry produces an approved transient error:

```js
forcedEndpoint = null;
ask = false;
```

The next retry returns to ordinary topology-based selection rather than reusing the ASK destination.

---

# **10. Recognized Transient Errors**

The target recognizes four error-message prefixes:

```js
/^(?:TRYAGAIN|CLUSTERDOWN|LOADING|READONLY)\b/i
```

| Prefix        | Recognized | Topology refresh before retry |
| ------------- | ---------: | ----------------------------: |
| `TRYAGAIN`    |        Yes |                            No |
| `CLUSTERDOWN` |        Yes |              Yes, best effort |
| `LOADING`     |        Yes |                            No |
| `READONLY`    |        Yes |              Yes, best effort |

The match is:

* Case-insensitive.
* Anchored to the beginning of the error message.
* Required to end at a word boundary.

These do not match:

```txt
ERR TRYAGAIN ...
A node returned READONLY ...
```

unless the message itself begins with the recognized token.

The target does not locally classify the following as transient:

```txt
BUSY
MASTERDOWN
NOSCRIPT
NOREPLICAS
OOM
connection reset
socket timeout
```

Some of those conditions may be handled by an adjacent manager or underlying standalone client, but they are not part of this coordinator’s transient-prefix branch.

---

# **11. Transient Retry Gate**

A matching prefix is not sufficient.

The retry condition is:

```js
transient &&
transientAttempt <
  Number(this.options.maxTransientRetries) &&
canRetryAfter(error, metadata)
```

All three conditions must pass.

```txt
Recognized prefix
      │
      ▼
Transient retry budget remains?
      │
      ▼
Metadata and ambiguity permit retry?
      │
      ├─ no ─► terminal error
      │
      └─ yes
           │
           ▼
     increment retry count
           │
           ▼
 optional topology refresh
           │
           ▼
       backoff delay
           │
           ▼
       retry command
```

## **11.1 No per-call transient-count override**

The code reads:

```js
this.options.maxTransientRetries
```

It does not read:

```js
options.maxTransientRetries
```

An individual command cannot override this count through the cluster coordinator’s current retry gate.

Likewise, the backoff uses cluster-level:

```txt
retryDelayMs
retryDelayMaxMs
```

rather than command-local values.

---

# **12. Retry Safety From Command Metadata**

The current metadata helper classifies the command before entering the routed loop.

`canRetryAfter(error, metadata)` implements:

```js
if (!metadata) return false;

if (error?.ambiguous) {
  return metadata.readOnly;
}

return metadata.readOnly || metadata.idempotent;
```

## **12.1 Safety matrix**

| Incoming error state       | Read-only command | Metadata-idempotent write | Other write or unknown command |
| -------------------------- | ----------------: | ------------------------: | -----------------------------: |
| `error.ambiguous !== true` |   Retry permitted |           Retry permitted |                   Retry denied |
| `error.ambiguous === true` |   Retry permitted |              Retry denied |                   Retry denied |

An ambiguous error is therefore retried only for commands classified as read-only.

## **12.2 Meaning of ambiguous**

The current public error base marks an error ambiguous when either:

```js
options.ambiguous === true
```

or:

```js
options.delivery === 'possibly_written'
```

An ambiguous failure means the local client cannot establish that Redis did not receive or act on the command.

The retry gate sees the caught error before the cluster’s terminal wrapping step.

## **12.3 Metadata-idempotent writes**

The current metadata source marks these command names idempotent:

```txt
SET
MSET
DEL
UNLINK
EXPIRE
PEXPIRE
EXPIREAT
PEXPIREAT
PERSIST
HSET
HMSET
HDEL
SADD
SREM
ZADD
ZREM
LTRIM
RENAME
RENAMENX
XACK
XDEL
XTRIM
SCRIPT
FUNCTION
```

When the incoming error is not marked ambiguous, these command names can pass `canRetryAfter()`.

> **Classification scope**
>
> Retry classification is command-name based. For `SCRIPT` and `FUNCTION`, this metadata does not distinguish every subcommand.

## **12.4 Explicit non-idempotent metadata**

The current metadata source explicitly identifies these command names as non-idempotent:

```txt
INCR
INCRBY
INCRBYFLOAT
DECR
DECRBY
APPEND
LPUSH
RPUSH
LPOP
RPOP
LINSERT
SPOP
SMOVE
ZINCRBY
XADD
PUBLISH
SPUBLISH
EVAL
EVALSHA
FCALL
```

These commands do not pass `canRetryAfter()` merely because the error begins with a recognized transient prefix.

## **12.5 Read-only classification**

Read-only commands pass the retry gate even when an error is ambiguous.

The current metadata source includes command names such as:

```txt
GET, MGET
HGET, HMGET, HGETALL, HEXISTS, HLEN, HKEYS, HVALS
LRANGE, LINDEX, LLEN
SCARD, SISMEMBER, SMEMBERS, SRANDMEMBER
ZCARD, ZCOUNT, ZRANGE, ZRANGEBYSCORE, ZRANK, ZSCORE, ZMSCORE
EXISTS, TYPE, TTL, PTTL, STRLEN, GETRANGE, BITCOUNT, PFCOUNT
XREAD, XRANGE, XREVRANGE, XLEN, XPENDING, XINFO
PING, ECHO, INFO, TIME, DBSIZE
SCAN, SSCAN, HSCAN, ZSCAN
COMMAND, ROLE
```

Although the source’s base set also contains `SCRIPT`, `FUNCTION`, `CLUSTER`, and `SENTINEL`, those four names are explicitly excluded from `readOnly: true`.

## **12.6 Unknown commands**

A command not recognized as read-only or metadata-idempotent does not pass the retry-safety gate.

The coordinator does not infer idempotency from:

* The command arguments.
* A caller-provided description.
* A route key.
* Redis server error text.
* The application’s intent.

---

# **13. Topology Refresh for `READONLY` and `CLUSTERDOWN`**

Before delaying a permitted `READONLY` or `CLUSTERDOWN` retry, the coordinator executes:

```js
await this.refreshTopology({
  reason: transient[0],
}).catch(() => {});
```

## **13.1 Behavior**

* The refresh is awaited.
* It is not forced.
* An active normal refresh may be reused.
* The refresh error is discarded.
* No `topology:error` event is emitted by this catch block.
* The command retry proceeds whether the refresh succeeds or fails.

The caller’s command `AbortSignal` is not passed to `refreshTopology()`.

An abort during this stage therefore does not cancel the topology refresh. The signal is observed later by the retry delay or delegated command path.

## **13.2 Other transient prefixes**

`TRYAGAIN` and `LOADING` do not trigger topology refresh in this coordinator.

---

# **14. Exponential Retry Delay**

After an approved transient retry, the counter is incremented and the delay is calculated as:

```txt
min(
  retryDelayMaxMs,
  retryDelayMs × 2^(transientAttempt - 1)
)
```

With the defaults:

```txt
retryDelayMs     = 25
retryDelayMaxMs  = 500
```

the first retries use:

| Approved transient retry | Uncapped delay | Effective delay |
| -----------------------: | -------------: | --------------: |
|                        1 |        `25 ms` |         `25 ms` |
|                        2 |        `50 ms` |         `50 ms` |
|                        3 |       `100 ms` |        `100 ms` |

If more retries are configured:

| Retry | Uncapped | Default cap applied |
| ----: | -------: | ------------------: |
|     4 | `200 ms` |            `200 ms` |
|     5 | `400 ms` |            `400 ms` |
|     6 | `800 ms` |            `500 ms` |

There is no retry jitter in this cluster loop.

## **14.1 Timer lifecycle**

The retry timer calls:

```js
timer.unref?.();
```

It does not, by itself, keep the Node.js process running.

The timer is unreferenced regardless of the cluster’s general timer options.

## **14.2 State reset after a transient retry**

Before retrying, the coordinator sets:

```js
forcedEndpoint = null;
ask = false;
```

The next attempt therefore performs ordinary node selection from the current topology.

This applies even when the transient response occurred during a forced MOVED or ASK attempt.

---

# **15. Abort Behavior During Retry Delay**

The local delay helper accepts:

```js
sleep(delay, options.signal)
```

## **15.1 Already aborted**

For a positive delay, an already-aborted signal rejects with:

```txt
Redis Cluster retry was aborted.
```

and code:

```txt
REDIS_COMMAND_ABORTED
```

## **15.2 Abort while sleeping**

When the signal aborts during the delay:

1. The retry timer is cleared.
2. The sleep Promise rejects with the same message and code.
3. No further routed attempt begins.

## **15.3 Error class and wrapping**

The local helper constructs a plain JavaScript `Error` and assigns:

```js
error.code = 'REDIS_COMMAND_ABORTED';
```

The rejected sleep occurs outside the routed attempt’s terminal wrapping branch.

As a result, this local abort error is not guaranteed to contain:

```txt
routeHistory
command
slot
node
retryable
```

It also does not increment the cluster’s terminal command-error counter or create the `cluster:command-error` flight record.

## **15.4 Zero or negative delay**

The helper begins with:

```js
if (!ms || ms <= 0) {
  return Promise.resolve();
}
```

When the computed delay is zero, negative, or another falsey numeric value:

* No timer is created.
* No local abort check occurs.
* The retry continues immediately.

## **15.5 Abort-listener lifetime**

For a positive delay, the current helper adds a once-only abort listener.

It removes that listener when an abort occurs, through the browser/Node event target’s `{ once: true }` behavior. It does not explicitly remove the listener when the timer resolves normally, so the listener can remain attached until the signal later aborts or the signal becomes unreachable.

## **15.6 Delegated command abort behavior**

The caller’s `signal` is also forwarded:

* In ordinary command options to the selected standalone client.
* To ASK role acquisition.
* In the original command options during an ASK retry.

Exact in-flight transport and command-ticket abort semantics are delegated to the standalone client and its dispatch implementation.

---

# **16. Route History**

Each attempt that reaches the command-send stage records:

```js
{
  attempt,
  slot,
  node,
  ask,
  at,
}
```

A retry-causing server result adds:

```js
result
```

## **16.1 Route-history field contract**

| Field     | Type                  | Meaning                                               |
| --------- | --------------------- | ----------------------------------------------------- |
| `attempt` | Number                | Zero-based outer loop iteration                       |
| `slot`    | Number or `undefined` | Slot used for that attempt                            |
| `node`    | String                | Canonical endpoint identifier                         |
| `ask`     | Boolean               | Whether the attempt used the ASKING sequence          |
| `at`      | Number                | `Date.now()` timestamp taken before command execution |
| `result`  | Optional string       | `MOVED`, `ASK`, or recognized transient token         |

The endpoint identifier uses:

```txt
host:port
[IPv6-host]:port
```

## **16.2 When an entry is created**

The history entry is appended after:

* Node selection or forced-node construction.
* Registry client acquisition.

It is appended before sending the command.

A failure during node selection or client acquisition can therefore occur without a route-history entry for that attempted iteration.

## **16.3 Result annotations**

A history result is assigned for:

```txt
MOVED
ASK
TRYAGAIN
CLUSTERDOWN
LOADING
READONLY
```

A successful final attempt has no `result` field.

A terminal non-retried error also normally leaves that final entry without a result annotation.

## **16.4 MOVED example shape**

```js
[
  {
    attempt: 0,
    slot: 10912,
    node: 'redis-a.internal:6379',
    ask: false,
    at: 1784810000000,
    result: 'MOVED',
  },
  {
    attempt: 1,
    slot: 10912,
    node: 'redis-b.internal:6379',
    ask: false,
    at: 1784810000004,
  },
]
```

## **16.5 ASK example shape**

```js
[
  {
    attempt: 0,
    slot: 10912,
    node: 'redis-a.internal:6379',
    ask: false,
    at: 1784810000000,
    result: 'ASK',
  },
  {
    attempt: 1,
    slot: 10912,
    node: 'redis-b.internal:6379',
    ask: true,
    at: 1784810000003,
  },
]
```

The first entry records the response that requested ASK handling. The second entry indicates that the ASKING path was actually used.

## **16.6 When route history is exposed**

Route history is attached to:

* Terminal errors processed through `wrapRedisError()`.
* `REDIS_CLUSTER_REDIRECT_LIMIT`.

It is not returned alongside a successful command result.

Successful redirects can instead be observed cumulatively through:

* `metrics().moved`
* `metrics().ask`
* `topology:moved` for MOVED
* General topology and diagnostics state

There is no cluster-level ASK event.

## **16.7 Mutability**

The route-history array and its entry objects are not frozen or cloned before being attached to an error.

Treat them as diagnostic output rather than mutable coordinator state.

## **16.8 Operational sensitivity**

Route history contains:

* Node endpoints.
* Slot numbers.
* Attempt timestamps.
* Redirect and transient outcomes.

The terminal observability record also retains this route history. Consider endpoint identifiers operational metadata when exporting diagnostics.

---

# **17. Terminal Error Wrapping**

An error becomes terminal when it is not a redirection and either:

* It has no recognized transient prefix.
* The transient retry budget is exhausted.
* `canRetryAfter()` rejects the retry.

The terminal path performs:

```js
this._metrics.errors++;

const wrapped = wrapRedisError(error, {
  command,
  slot,
  node: node?.endpoint
    ? endpointId(node.endpoint)
    : undefined,
});

wrapped.routeHistory = history;
wrapped.retryable = false;
```

It then records observability data and rejects.

## **17.1 Non-RawNode errors**

For an error that is not already a `RawNodeRedisError`, `wrapRedisError()` creates:

```txt
RawNodeRedisError
```

and uses:

* The original message.
* The original code when available.
* The supplied command, slot, and node.
* The original error as `cause`.

The cluster then attaches route history and sets `retryable = false`.

## **17.2 Existing RawNode errors**

When the caught error is already a `RawNodeRedisError`, the current wrapper returns the same object.

It can fill a missing command, but it does not currently add the supplied `slot` or `node` fields to an existing RawNode error.

The cluster still mutates that existing error by assigning:

```txt
routeHistory
retryable = false
```

Therefore slot and node context is guaranteed for a newly created wrapper, but not necessarily added to every pre-existing RawNode error.

## **17.3 Promise rejection, not cluster `error` event**

`sendCommand()` and `sendCommandToKey()` are async APIs.

A terminal routed failure rejects the returned Promise. This path does not emit a cluster-level:

```txt
error
```

event.

Applications must catch the command rejection.

## **17.4 Terminal observability**

The terminal wrapping path records:

```txt
command_errors_total{command}
```

and a flight record named:

```txt
cluster:command-error
```

with:

```js
{
  command,
  slot,
  routeHistory: history,
  error: wrapped.message,
}
```

---

# **18. Redirect-Limit Failure**

If the outer loop completes without returning or throwing through the terminal branch, the coordinator rejects with:

```txt
Redis Cluster redirect limit exceeded for <COMMAND>.
```

and code:

```txt
REDIS_CLUSTER_REDIRECT_LIMIT
```

The error is a `RedisTopologyError` containing:

```js
{
  command,
  slot,
  routeHistory,
}
```

## **18.1 Limit semantics**

The error can follow:

* Repeated MOVED responses.
* Repeated ASK responses.
* A mixture of MOVED and ASK.
* A mixture of redirects and approved transient retries.
* An approved transient retry on the last available outer iteration.

## **18.2 Metrics difference**

The redirect-limit path does not execute the normal terminal wrapping block.

It therefore does not directly increment:

```txt
_metrics.errors
command_errors_total
```

and does not create:

```txt
cluster:command-error
```

through that block.

The individual redirect and transient counters have already been updated as their responses were processed.

---

# **19. Error and Failure Matrix**

| Error / Code                        | Origin                      | Trigger                                                 | Delivery                                               |
| ----------------------------------- | --------------------------- | ------------------------------------------------------- | ------------------------------------------------------ |
| Redis `MOVED` message               | Redis server                | Current node reports another slot owner                 | Consumed and retried until loop limit                  |
| Redis `ASK` message                 | Redis server                | Temporary migration destination is required             | Consumed; retried with `ASKING`                        |
| `TRYAGAIN`                          | Redis server                | Message begins with recognized prefix                   | Retried only when metadata and budgets permit          |
| `CLUSTERDOWN`                       | Redis server                | Message begins with recognized prefix                   | Best-effort topology refresh, then approved retry      |
| `LOADING`                           | Redis server                | Message begins with recognized prefix                   | Approved retry after delay                             |
| `READONLY`                          | Redis server                | Message begins with recognized prefix                   | Best-effort topology refresh, then approved retry      |
| `REDIS_CLUSTER_REDIRECT_LIMIT`      | `RedisCluster`              | Outer routed loop is exhausted                          | Rejected Promise with route history                    |
| `REDIS_COMMAND_ABORTED`             | Local retry delay           | Signal aborts a positive retry delay                    | Direct rejected Promise; plain `Error`                 |
| `REDIS_ENDPOINT_INVALID`            | Endpoint helper             | Redirect endpoint or mapped endpoint is invalid         | Rejected Promise; may bypass terminal wrapping         |
| `REDIS_CLUSTER_REGISTRY_CLOSED`     | Node registry               | Redirect retry requests a client after registry closure | Normally terminal rejected command                     |
| `REDIS_CLUSTER_NODE_CONNECT_FAILED` | Node registry               | Forced redirect client cannot connect                   | Normally terminal rejected command                     |
| `REDIS_POOL_ABORTED`                | Role pool                   | ASK lease acquisition is aborted                        | Terminal rejected command                              |
| `REDIS_POOL_ACQUIRE_TIMEOUT`        | Role pool                   | ASK lease cannot be obtained before timeout             | Terminal rejected command                              |
| `REDIS_POOL_WAITERS_EXCEEDED`       | Role pool                   | ASK role pool waiter limit is exceeded                  | Terminal rejected command                              |
| Wrapped command error               | Cluster/public error helper | Error is neither retried nor redirected                 | Rejected Promise with `retryable = false`              |
| Listener exception                  | Application event listener  | `topology:moved` or `topology:error` listener throws    | Can interrupt redirect/background-refresh control flow |

Exact Redis server messages remain ⚠️ **external Redis behavior** and can vary by Redis version and cluster state.

---

# **20. Metrics Semantics**

The cluster’s counters are updated at different levels.

| Counter             | Increment condition                                 |
| ------------------- | --------------------------------------------------- |
| `commands`          | Every routed attempt after node-client acquisition  |
| `moved`             | Every parsed MOVED response                         |
| `ask`               | Every parsed ASK response                           |
| `transientRetries`  | Every transient response approved for retry         |
| `errors`            | Terminal errors passing through the wrapping branch |
| `topologyRefreshes` | Successful full topology refresh                    |
| `topologyFailures`  | Failed full topology refresh                        |

## **20.1 Attempt-based command count**

`_metrics.commands` counts routed attempts, not only logical user calls.

One command that succeeds after two redirects contributes:

```txt
3
```

to this counter.

## **20.2 ASK command accounting**

At the cluster layer, an ASK attempt increments `_metrics.commands` once.

The leased standalone client actually sends two Redis commands:

```txt
ASKING
original command
```

Its own command metrics can therefore count both commands.

## **20.3 Resolved command metric**

The observability metric:

```txt
commands_total{command, outcome="resolved"}
```

is incremented only when the logical routed call finally returns successfully.

Intermediate failed attempts do not add a cluster-level resolved entry.

---

# **21. Events Related to Redirection**

| Event               | Payload                          | When it fires                              | Notes                                          |
| ------------------- | -------------------------------- | ------------------------------------------ | ---------------------------------------------- |
| `topology:moved`    | `{ slot, endpoint, generation }` | Immediately after a one-slot MOVED patch   | Synchronous; endpoint is mapped                |
| `topology:error`    | Error                            | MOVED-triggered background refresh rejects | The command retry may already have succeeded   |
| `topology`          | Topology snapshot                | The later full refresh succeeds            | General topology event                         |
| `node:error`        | `{ id, error }`                  | A registry node client emits `error`       | Does not itself describe a redirect            |
| `node:disconnect`   | Registry node info               | A node client disconnects                  | Cluster readiness is not automatically cleared |
| `node:reconnecting` | Registry node info               | A node client reconnects                   | Separate from routed retries                   |

There are no direct cluster events named:

```txt
moved
ask
retry
transient
command:retry
```

ASK and transient activity is observable through cumulative metrics and terminal route history.

## **21.1 Event-listener exceptions**

The target uses direct `EventEmitter.emit()` calls.

A throwing `topology:moved` listener can interrupt `_applyMoved()` before the command reaches its next retry.

A throwing `topology:error` listener can propagate from the background refresh rejection handler.

Keep operational listeners non-throwing:

```js
cluster.on('topology:moved', (event) => {
  try {
    recordTopologyRedirect(event);
  } catch (error) {
    console.error('Unable to record MOVED event:', error);
  }
});
```

---

# **22. Concurrency and Shared Topology**

## **22.1 Per-command retry isolation**

Each logical routed command has its own:

```txt
route history
forced endpoint
ASK state
transient retry count
outer attempt counter
```

One command’s retry counter does not consume another command’s retry budget.

## **22.2 Shared topology mutation**

MOVED handling mutates the cluster’s shared topology reference:

```js
this.topology =
  this.topology.withMoved(slot, node);
```

Concurrent commands can observe the new route immediately.

ASK does not mutate shared topology.

## **22.3 Concurrent MOVED responses**

Concurrent commands can each:

* Patch one slot.
* Increment topology generation.
* Invalidate script and Function state.
* Emit `topology:moved`.
* Queue a full refresh.

Normal refresh Promise deduplication can combine some background refresh work, but each immediate MOVED patch still occurs independently.

## **22.4 Full-refresh overwrite**

A full topology refresh that began before a MOVED patch can later complete and replace the topology with its parsed snapshot.

The coordinator does not compare the refresh result’s age against the MOVED generation before assignment.

A subsequent redirect can patch the route again.

## **22.5 Shutdown during retry**

If the registry is closed while a retry is attempting to acquire a node client, the acquisition rejects with:

```txt
REDIS_CLUSTER_REGISTRY_CLOSED
```

The routed command normally processes that as a terminal error.

The coordinator does not maintain a separate cancellation controller for all active routed commands during `close()`.

---

# **23. Example — Observe MOVED Corrections**

## **Prerequisites**

* A reachable Redis Cluster.
* Startup endpoints reachable by the application.
* An `error` listener for cluster-level asynchronous errors.
* A non-throwing `topology:moved` listener.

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
    maxRedirects: 8,
    maxTransientRetries: 3,
    retryDelayMs: 25,
    retryDelayMaxMs: 500,
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

cluster.on(
  'topology:moved',
  ({ slot, endpoint, generation }) => {
    console.warn('Slot owner corrected:', {
      slot,
      endpoint,
      generation,
    });
  },
);

cluster.on('topology:error', (error) => {
  console.error(
    'Background topology refresh failed:',
    error,
  );
});

const key = 'account:{42}:profile';

try {
  await cluster.connect();

  const value = await cluster.sendCommand(
    ['GET', key],
    {
      routeBy: key,
    },
  );

  console.log('GET result:', value);
} finally {
  await cluster.close({
    drain: true,
  });
}
```

## **Behavior**

If Redis returns MOVED:

1. The slot is patched locally.
2. `topology:moved` fires.
3. A full refresh is queued.
4. `GET` is retried at the mapped redirect endpoint.
5. The successful underlying result is returned.

The exact value type depends on the standalone client’s parser configuration.

---

# **24. Example — Configure Retry Backoff and Abort**

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,

    maxRedirects: 8,
    maxTransientRetries: 4,
    retryDelayMs: 50,
    retryDelayMaxMs: 400,
  },
);

cluster.on('error', console.error);

const controller = new AbortController();
const abortTimer = setTimeout(() => {
  controller.abort();
}, 250);

const key = 'cache:{42}:entry';

try {
  await cluster.connect();

  const result = await cluster.sendCommand(
    ['GET', key],
    {
      routeBy: key,
      signal: controller.signal,
    },
  );

  console.log(result);
} catch (error) {
  if (error.code === 'REDIS_COMMAND_ABORTED') {
    console.error('Command or retry was aborted.');
  } else {
    console.error('Command failed:', error);
  }
} finally {
  clearTimeout(abortTimer);

  await cluster.close({
    drain: false,
  });
}
```

The signal can affect delegated command execution and the coordinator’s positive retry delays.

It does not cancel the best-effort topology refresh performed before a `READONLY` or `CLUSTERDOWN` retry.

---

# **25. Example — Inspect Terminal Route History**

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
    maxRedirects: 4,
  },
);

cluster.on('error', console.error);

const key = 'order:{981}:status';

try {
  await cluster.connect();

  await cluster.sendCommand(
    ['GET', key],
    {
      routeBy: key,
    },
  );
} catch (error) {
  console.error({
    name: error.name,
    code: error.code,
    message: error.message,
    command: error.command,
    slot: error.slot,
    node: error.node,
    retryable: error.retryable,
    routeHistory: Array.isArray(error.routeHistory)
      ? error.routeHistory.map((entry) => ({
          attempt: entry.attempt,
          slot: entry.slot,
          node: entry.node,
          ask: entry.ask,
          result: entry.result,
          at: entry.at,
        }))
      : [],
  });
} finally {
  await cluster.close({
    drain: false,
  });
}
```

`routeHistory` may be absent on failures that bypass both the terminal wrapper and redirect-limit constructor, including the coordinator’s local retry-delay abort.

---

# **26. Example — Map Redirected Endpoints**

Redis can announce endpoints that differ from addresses reachable by the application.

Use an idempotent mapper:

```js
import { createCluster } from 'rawnode-redis/cluster';

const translations = new Map([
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
  slot,
  redirect,
}) {
  const mapped =
    translations.get(`${host}:${port}`);

  if (mapped) {
    console.warn('Mapped Redis endpoint:', {
      original: { host, port },
      mapped,
      slot,
      redirect,
    });

    return mapped;
  }

  // Returning the input unchanged keeps repeated mapping idempotent.
  return {
    host,
    port,
  };
}

const cluster = createCluster(
  [
    {
      host: 'redis-a.internal',
      port: 6379,
    },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
    mapEndpoint,
  },
);

cluster.on('error', console.error);

try {
  await cluster.connect();

  await cluster.sendCommand(
    ['GET', 'session:{17}'],
    {
      routeBy: 'session:{17}',
    },
  );
} finally {
  await cluster.close({
    drain: false,
  });
}
```

The mapper is used for topology announcements and redirection endpoints. It may be invoked more than once for the same logical endpoint.

---

# **27. Operational Decision Matrix**

| Condition                                              | Coordinator action                                                  |
| ------------------------------------------------------ | ------------------------------------------------------------------- |
| Command succeeds                                       | Return the standalone client’s result                               |
| MOVED parsed                                           | Patch one slot, emit event, schedule refresh, retry forced endpoint |
| ASK parsed                                             | Retry forced endpoint using `ASKING` and the same leased client     |
| TRYAGAIN and retry-safe                                | Delay and retry                                                     |
| CLUSTERDOWN and retry-safe                             | Attempt topology refresh, delay, and retry                          |
| LOADING and retry-safe                                 | Delay and retry                                                     |
| READONLY and retry-safe                                | Attempt topology refresh, delay, and retry                          |
| Recognized transient but command is unsafe             | Wrap and reject                                                     |
| Recognized transient but transient budget is exhausted | Wrap and reject                                                     |
| Error is marked ambiguous and command is not read-only | Wrap and reject                                                     |
| Unrecognized error                                     | Wrap and reject                                                     |
| Retry delay is aborted                                 | Reject directly with `REDIS_COMMAND_ABORTED`                        |
| Outer attempt budget is exhausted                      | Reject with `REDIS_CLUSTER_REDIRECT_LIMIT`                          |

---

# **28. Confirmed Limitations**

| Limitation                                                    | Source-grounded behavior                                                             |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Redirect parsing is message-based                             | The coordinator examines `error.message`, not a structured redirect field            |
| Only MOVED and ASK are redirect types                         | Other topology error forms are not parsed as redirects                               |
| Only four transient prefixes are recognized                   | `TRYAGAIN`, `CLUSTERDOWN`, `LOADING`, and `READONLY`                                 |
| Transient matching is anchored                                | The token must begin the error message                                               |
| Outer budget is shared                                        | Redirects and approved transient retries consume the same `maxRedirects` loop        |
| No per-command transient-count override                       | `_executeRouted()` reads only the cluster-level `maxTransientRetries`                |
| No per-command backoff override                               | Delay values are read from cluster options                                           |
| No retry jitter                                               | Delay is capped exponential backoff only                                             |
| No topology refresh for TRYAGAIN or LOADING                   | Only READONLY and CLUSTERDOWN trigger best-effort refresh                            |
| Refresh errors are discarded for transient recovery           | The command proceeds to delay and retry                                              |
| ASK does not patch topology                                   | Its destination remains command-local                                                |
| ASKING reply is not exposed                                   | Only the retried command result is returned                                          |
| No ASK event                                                  | ASK is represented through metrics and terminal route history                        |
| Successful route history is not returned                      | It is attached only to selected failures                                             |
| Immediate MOVED patch is not rolled back                      | Later retry failure leaves the patch installed                                       |
| MOVED compatibility pointer may remain null                   | The patch uses `registry.peek()` before the forced client necessarily exists         |
| Background refresh can replace a MOVED patch                  | No stale-generation guard protects the immediate patch                               |
| Existing RawNode errors may not gain slot/node context        | The current wrapper returns them without filling those fields                        |
| Delay-abort error bypasses terminal wrapping                  | It may lack route history and command context                                        |
| Zero delay bypasses the local abort check                     | The helper resolves immediately                                                      |
| Normal delay completion does not remove the abort listener    | The once listener remains until later abort or collection                            |
| Event listeners are not isolated                              | Throwing listeners can interrupt redirect handling                                   |
| Redirect-processing errors can bypass wrapping                | Endpoint mapping, topology patching, manager hooks, or listeners can reject directly |
| Redirect-limit accounting differs                             | It does not use the normal terminal-error metrics path                               |
| No automatic application-level retry after terminal rejection | The returned Promise rejects                                                         |
| No cross-command retry coordination                           | Every routed command maintains its own counters and history                          |

---

# **29. Chapter Summary**

The routed command loop distinguishes three recoverable server conditions:

```txt
MOVED
ASK
recognized transient error
```

Its core behavior is:

```txt
MOVED
  ├─ map redirect endpoint
  ├─ patch one slot immediately
  ├─ invalidate script/Function state
  ├─ emit topology:moved
  ├─ schedule full refresh
  └─ retry original command at forced endpoint

ASK
  ├─ map redirect endpoint
  ├─ acquire transaction-role lease
  ├─ send ASKING
  ├─ send original command on the same client
  └─ release or destroy the leased resource

Transient
  ├─ recognize one of four message prefixes
  ├─ check transient retry count
  ├─ apply metadata and ambiguity safety gate
  ├─ optionally refresh topology
  ├─ apply capped exponential delay
  └─ retry through ordinary topology selection
```

The central safety rule is:

```txt
non-ambiguous error:
  read-only or metadata-idempotent commands may retry

ambiguous error:
  only read-only commands may retry
```

Route history records each send attempt’s slot, endpoint, ASK state, timestamp, and retry-causing result. It is attached to terminal wrapped errors and redirect-limit errors, but it is not returned on success.

The most important operational nuance is that `maxRedirects` controls the entire routed loop. MOVED, ASK, and approved transient retries all consume the same outer attempt budget.

Reply: “Begin Chapter 7” to continue.
