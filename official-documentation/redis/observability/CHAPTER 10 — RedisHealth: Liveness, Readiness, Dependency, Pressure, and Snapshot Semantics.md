# **RawNode Redis — Observability Documentation**

## **CHAPTER 10 — `RedisHealth`: Liveness, Readiness, Dependency, Pressure, and Snapshot Semantics**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/core/connection.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/config/options.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Introduction**

`RedisHealth` is RawNode Redis Observability’s synchronous, pull-based health-report builder.

It reads local state from a supplied client-like object and produces four distinct reports:

```txt
liveness
readiness
dependency
pressure
```

Its public API is:

```js
new RedisHealth(client, options = {})

liveness()
readiness()
dependency()
pressure()
snapshot()
```

`RedisHealth` does not own the supplied client, open a Redis connection, send commands, emit events, start polling, or cache previous reports.

Every method calculates a new plain JavaScript object from the client’s state at the time of the call.

> **Critical operating boundary**
>
> `RedisHealth` performs local state projection. It does not send `PING`, execute another Redis command, measure round-trip latency, or independently verify that a Redis server is reachable.

The current `RawNodeRedis` client constructs one `RedisHealth` instance internally and exposes its combined report under:

```js
client.health().probes
```

`RedisObservability` does not construct or own `RedisHealth`.

---

# **2. What Problem Does `RedisHealth` Solve?**

A Redis client can be healthy in one sense and unhealthy in another. A single boolean cannot represent all operational questions accurately.

## **2.1 Challenge 1 — Process liveness is different from Redis availability**

A client object may still be alive while:

* Its connection is closed.
* It is reconnecting.
* Redis is unavailable.
* It has not connected yet.
* It has accumulated queue pressure.

`liveness()` answers only whether the client has been marked destroyed according to the exact local field it reads.

It does not answer whether Redis is available.

## **2.2 Challenge 2 — Readiness can depend on pressure**

A client may report its main connection as ready while its pending-command, offline-byte, or timeout-tombstone usage has reached a configured safety threshold.

`readiness()` combines:

```txt
client.isReady() === true
        +
pressure status is not "critical"
```

to produce its result.

## **2.3 Challenge 3 — Dependency reporting needs useful local metadata**

An application may need to report:

* Whether the Redis client currently considers itself ready.
* Which endpoint the connection is configured to use.
* Which client capabilities are active.

`dependency()` collects those values from optional client methods.

## **2.4 Challenge 4 — Capacity signals exist in different structures**

Pressure inputs are spread across:

```txt
client.pendingQueue.length
connection.snapshot().offlineQueueBytes
connection.snapshot().needDrain
pendingQueue.tombstoneStats()
client option limits
```

`pressure()` projects those values into one normalized status and a set of component ratios.

---

# **`RedisHealth` addresses these concerns through four independent local reports.**

## **✓ Liveness projection**

Checks only whether:

```js
client._destroyed === true
```

## **✓ Pressure-aware readiness**

Requires the client to report ready and the calculated pressure status to be below `critical`.

## **✓ Dependency projection**

Reports local availability, endpoint metadata, and client capabilities.

## **✓ Capacity-pressure calculation**

Calculates independent pending-command, offline-byte, and tombstone-count ratios.

## **✓ Aggregate pull snapshot**

Calls all four report methods and returns their results in one object.

---

# **3. Responsibility Boundary**

| Capability                           | Status                                      |
| ------------------------------------ | ------------------------------------------- |
| Local liveness projection            | ✅ **Confirmed by current source**           |
| Local readiness projection           | ✅ **Confirmed by current source**           |
| Local dependency projection          | ✅ **Confirmed by current source**           |
| Pending-command pressure ratio       | ✅ **Confirmed by current source**           |
| Offline-byte pressure ratio          | ✅ **Confirmed by current source**           |
| Timeout-tombstone count ratio        | ✅ **Confirmed by current source**           |
| Backpressure reporting               | ✅ **Confirmed as an informational boolean** |
| Endpoint and capability pass-through | ✅ **Confirmed by current source**           |
| Fresh report objects on demand       | ✅ **Confirmed by current source**           |
| Redis `PING` probe                   | ❌ **Not implemented**                       |
| Command round-trip measurement       | ❌ **Not implemented**                       |
| Active network probe                 | ❌ **Not implemented**                       |
| Server-role verification             | ❌ **Not implemented**                       |
| Authentication verification          | ❌ **Not implemented**                       |
| TLS-certificate verification         | ❌ **Not implemented by this class**         |
| Cluster-slot health                  | ❌ **Not implemented by this class**         |
| Sentinel quorum or master discovery  | ❌ **Not implemented by this class**         |
| Publisher health                     | ❌ **Not included in `RedisHealth` reports** |
| Pub/Sub health                       | ❌ **Not included in `RedisHealth` reports** |
| Worker-pool health                   | ❌ **Not included in `RedisHealth` reports** |
| Role-pool health                     | ❌ **Not included in `RedisHealth` reports** |
| Stream-consumer health               | ❌ **Not included in `RedisHealth` reports** |
| Automatic polling                    | ❌ **Not implemented**                       |
| Cached report state                  | ❌ **Not implemented**                       |
| EventEmitter events                  | ❌ **Not implemented**                       |
| HTTP health endpoints                | ❌ **Not implemented**                       |
| Report persistence                   | ❌ **Not implemented**                       |
| Automatic redaction                  | ❌ **Not implemented**                       |

Applications may use these objects as inputs to their own health endpoints, but routing, HTTP status selection, authentication, and exposure policy are external responsibilities.

---

# **4. Exports and Stability**

`RedisHealth.js` defines:

```js
export class RedisHealth
export default RedisHealth
```

The observability entrypoint re-exports the named class:

```js
export {
  RedisHealth,
} from './RedisHealth.js';
```

The active package root also re-exports the observability entrypoint, and the package export map declares the dedicated subpath:

```txt
rawnode-redis/observability
```

## **4.1 Export matrix**

| Export              | Kind       | Observability entrypoint |  Package root | Stability                |
| ------------------- | ---------- | -----------------------: | ------------: | ------------------------ |
| Named `RedisHealth` | Class      |              Re-exported |   Re-exported | Package-public           |
| Component default   | Same class |            Not forwarded | Not forwarded | Component-module default |

## **4.2 Recommended import**

```js
import {
  RedisHealth,
} from 'rawnode-redis/observability';
```

The package root also supports:

```js
import {
  RedisHealth,
} from 'rawnode-redis';
```

The dedicated observability subpath makes the component boundary clearer.

## **4.3 No default export from the observability subpath**

This is not supported:

```js
import RedisHealth from 'rawnode-redis/observability';
```

The component file has a default export, but the observability entrypoint does not forward that default.

## **4.4 Public instance surface**

| Member         | Kind   | Purpose                                             | Returns           | Side effects                                | Stability           |
| -------------- | ------ | --------------------------------------------------- | ----------------- | ------------------------------------------- | ------------------- |
| `liveness()`   | Method | Projects whether the client is locally destroyed    | Liveness report   | Reads client state; calls `Date.now()`      | Public instance API |
| `readiness()`  | Method | Combines local readiness with pressure status       | Readiness report  | Calls client and connection methods         | Public instance API |
| `dependency()` | Method | Projects local dependency availability and metadata | Dependency report | Calls client and connection methods         | Public instance API |
| `pressure()`   | Method | Calculates queue and tombstone pressure             | Pressure report   | Calls snapshot and queue-inspection methods | Public instance API |
| `snapshot()`   | Method | Calls all four methods                              | Aggregate report  | Repeats some calculations                   | Public instance API |

## **4.5 Visible but unstable properties**

| Property  | Runtime value               | Purpose                                         | Stability            |
| --------- | --------------------------- | ----------------------------------------------- | -------------------- |
| `client`  | Supplied client-like object | Live data source for all reports                | Visible but unstable |
| `options` | Supplied options reference  | Retained but not read by current report methods | Visible but unstable |

The class defines no setters or validation for replacing these references after construction.

Direct reassignment is possible JavaScript behavior, but it is not a documented lifecycle or reconfiguration API.

---

# **5. Core Mental Model**

`RedisHealth` reads a client-like object rather than maintaining its own health state.

```txt
client-like object
│
├─ _destroyed
│     └─► liveness()
│
├─ isReady()
│     ├─► readiness()
│     └─► dependency()
│
├─ connection.health()
│     └─► readiness().connection
│
├─ connection.snapshot()
│     ├─► offline queue length
│     ├─► offline queue bytes
│     └─► needDrain / backpressure
│
├─ connection.endpoint()
│     └─► dependency().endpoint
│
├─ capabilities()
│     └─► dependency().capabilities
│
├─ pendingQueue.length
│     └─► pending-command pressure
│
├─ pendingQueue.tombstoneStats()
│     ├─► tombstone-count pressure
│     └─► oldest tombstone age
│
└─ client.options
      ├─ health.maxPendingCommands
      ├─ maxPendingCommands
      ├─ maxOfflineQueueBytes
      └─ timeouts.maxTombstones
```

The report builder does not subscribe to changes.

```txt
client state changes
       │
       ▼
no automatic RedisHealth action
       │
       ▼
caller invokes report method
       │
       ▼
fresh local projection
```

---

# **6. Construction**

## **6.1 Signature**

```js
new RedisHealth(client, options = {})
```

## **6.2 Constructor behavior**

The constructor performs only two assignments:

```js
this.client = client;
this.options = options;
```

It does not:

* Validate `client`.
* Validate `options`.
* Clone either value.
* Freeze either value.
* Call any client method.
* Connect the client.
* Send a Redis command.
* Start polling.
* Create a timer.
* Register a listener.
* Create a snapshot.

## **6.3 Constructor parameter matrix**

| Parameter |  Required in signature? | Runtime validation | Stored by reference? | Used by current methods? |
| --------- | ----------------------: | ------------------ | -------------------: | -----------------------: |
| `client`  | No formal runtime check | None               |                  Yes |                      Yes |
| `options` |        Defaults to `{}` | None               |                  Yes |                       No |

A meaningful report requires a compatible client-like object, but construction itself permits:

```js
new RedisHealth();
new RedisHealth(null);
new RedisHealth({});
```

## **6.4 The `options` argument is currently inactive**

The current methods do not read:

```js
this.options
```

This does not configure pressure:

```js
const health = new RedisHealth(client, {
  maxPendingCommands: 10,
});
```

The pending-command threshold is still read from:

```txt
client.options.health.maxPendingCommands
```

or, if that value is falsy:

```txt
client.options.maxPendingCommands
```

> **Configuration rule**
>
> `RedisHealth` retains its constructor `options` argument, but current calculations obtain limits from `client.options`. Passing thresholds only as the second constructor argument has no effect.

## **6.5 No client validation**

A missing client produces fallback-based reports rather than a constructor error.

```js
const health = new RedisHealth(null);

console.log(health.liveness().status);
// 'up'

console.log(health.readiness().status);
// 'not_ready'

console.log(health.dependency().status);
// 'unavailable'

console.log(health.pressure().status);
// 'normal'
```

The liveness result is `up` because the exact check is:

```js
client?._destroyed === true
```

and no client means that comparison is false.

---

# **7. Client-Like Dependency Contract**

The class uses optional chaining extensively, but it expects present methods to be callable and synchronous.

| Client surface                      | Used by                       | Required result                       | Missing/nullish behavior       |
| ----------------------------------- | ----------------------------- | ------------------------------------- | ------------------------------ |
| `_destroyed`                        | `liveness()`                  | Compared strictly with `true`         | Treated as not destroyed       |
| `isReady()`                         | `readiness()`, `dependency()` | Must return literal `true` to pass    | Treated as false               |
| `connection.health()`               | `readiness()`                 | Any truthy value is passed through    | `null`                         |
| `connection.snapshot()`             | `pressure()`                  | Object-like snapshot expected         | `{}`                           |
| `connection.endpoint()`             | `dependency()`                | Any truthy value is passed through    | `null`                         |
| `capabilities()`                    | `dependency()`                | Any truthy value is passed through    | `null`                         |
| `pendingQueue.length`               | `pressure()`                  | Normally a non-negative number        | `0`                            |
| `pendingQueue.tombstoneStats()`     | `pressure()`                  | Object with `count` and `oldestAgeMs` | `{ count: 0, oldestAgeMs: 0 }` |
| `options.health.maxPendingCommands` | `pressure()`                  | Numeric-convertible denominator       | Falls through to root value    |
| `options.maxPendingCommands`        | `pressure()`                  | Numeric-convertible denominator       | `0`                            |
| `options.maxOfflineQueueBytes`      | `pressure()`                  | Numeric-convertible denominator       | `0`                            |
| `options.timeouts.maxTombstones`    | `pressure()`                  | Numeric-convertible denominator       | `0`                            |

## **7.1 Methods must be synchronous**

`RedisHealth` does not use `await`.

If a supplied client method returns a Promise:

* `isReady()` does not pass the strict `=== true` check.
* `connection.health()` can place a Promise object into `readiness.connection`.
* `connection.endpoint()` can place a Promise object into `dependency.endpoint`.
* `capabilities()` can place a Promise object into `dependency.capabilities`.
* `connection.snapshot()` can be treated as a truthy object whose expected fields are absent.

The current `RawNodeRedis` methods read by `RedisHealth` are synchronous.

## **7.2 Optional call does not validate callability**

This expression:

```js
this.client?.isReady?.()
```

skips the call when `isReady` is `null` or `undefined`.

If `isReady` is present but is not a function, JavaScript throws a `TypeError`.

The same applies to:

```txt
connection.health
connection.snapshot
connection.endpoint
capabilities
pendingQueue.tombstoneStats
```

---

# **8. Probe Independence and Status Vocabulary**

The four reports are calculated independently.

| Report     | Primary question                                          | Status values                            |
| ---------- | --------------------------------------------------------- | ---------------------------------------- |
| Liveness   | Has the client been marked destroyed?                     | `up`, `down`                             |
| Readiness  | Is the client ready and below critical pressure?          | `ready`, `not_ready`                     |
| Dependency | Does the client report itself ready?                      | `available`, `unavailable`               |
| Pressure   | How close are selected local counts to configured limits? | `normal`, `elevated`, `high`, `critical` |

## **8.1 Reports do not enforce cross-probe consistency**

`readiness()` does not call `liveness()`.

`dependency()` does not call `liveness()` or `readiness()`.

`pressure()` does not inspect `_destroyed`.

A custom client-like object can therefore produce contradictory reports.

The current `RawNodeRedis` implementation normally keeps its ready and destroyed state coherent, but `RedisHealth` itself imposes no invariant.

## **8.2 Common state combinations**

| Local client state       | Pressure   | Liveness | Readiness   | Dependency    |
| ------------------------ | ---------- | -------- | ----------- | ------------- |
| Not destroyed, not ready | `normal`   | `up`     | `not_ready` | `unavailable` |
| Destroyed, not ready     | `normal`   | `down`   | `not_ready` | `unavailable` |
| Not destroyed, ready     | `normal`   | `up`     | `ready`     | `available`   |
| Not destroyed, ready     | `elevated` | `up`     | `ready`     | `available`   |
| Not destroyed, ready     | `high`     | `up`     | `ready`     | `available`   |
| Not destroyed, ready     | `critical` | `up`     | `not_ready` | `available`   |

The final row is intentional source behavior:

* Dependency availability depends only on `isReady()`.
* Readiness additionally rejects `critical` pressure.

---

# **9. `liveness()`**

## **9.1 Signature**

```js
liveness()
```

## **9.2 Exact algorithm**

```js
const destroyed =
  this.client?._destroyed === true;
```

The result is:

```js
{
  status: destroyed ? 'down' : 'up',
  alive: !destroyed,
  checkedAt: Date.now(),
}
```

## **9.3 Return shape**

```js
{
  status: 'up' | 'down',
  alive: boolean,
  checkedAt: number,
}
```

| Field       | Meaning                                                |
| ----------- | ------------------------------------------------------ |
| `status`    | `down` only when `_destroyed === true`; otherwise `up` |
| `alive`     | Boolean inverse of the destroyed check                 |
| `checkedAt` | Timestamp captured with `Date.now()`                   |

## **9.4 What liveness does not inspect**

`liveness()` does not read:

```txt
client._closed
client.status
client.isClosed()
client.isReady()
connection.status
connection health
pending commands
offline queue
tombstones
pressure
last error
```

## **9.5 Current `RawNodeRedis` lifecycle consequences**

The current high-level client behaves as follows:

| Client operation/state       |     `_destroyed` | `RedisHealth.liveness()` |
| ---------------------------- | ---------------: | ------------------------ |
| Newly constructed            |          `false` | `up`                     |
| Connecting                   |          `false` | `up`                     |
| Ready                        |          `false` | `up`                     |
| Reconnecting                 |          `false` | `up`                     |
| `close()` completed          |          `false` | `up`                     |
| `disconnect()` called        |          `false` | `up`                     |
| `destroy()` called           |           `true` | `down`                   |
| `connect()` called afterward | Reset to `false` | `up`                     |

> **Liveness meaning**
>
> In the current client integration, `up` means “not marked destroyed.” It does not mean “connected,” “ready,” or “able to reach Redis.”

## **9.6 Example**

```js
import {
  RedisHealth,
} from 'rawnode-redis/observability';

const client = {
  _destroyed: false,
};

const health = new RedisHealth(client);

console.log(health.liveness());
// {
//   status: 'up',
//   alive: true,
//   checkedAt: <number>
// }

client._destroyed = true;

console.log(health.liveness());
// {
//   status: 'down',
//   alive: false,
//   checkedAt: <number>
// }
```

Direct mutation of `_destroyed` is shown only to demonstrate the input contract. On `RawNodeRedis`, `_destroyed` is internal and should not be modified directly.

---

# **10. `readiness()`**

## **10.1 Signature**

```js
readiness()
```

## **10.2 Exact algorithm**

`readiness()` performs these steps:

1. Calls `client.connection.health()` when available.
2. Calls `this.pressure()`.
3. Calls `client.isReady()` when available.
4. Requires the return value to be exactly `true`.
5. Rejects readiness when pressure status is `critical`.
6. Captures a timestamp.

Conceptually:

```js
const connection =
  this.client?.connection?.health?.() || null;

const pressure =
  this.pressure();

const ready =
  this.client?.isReady?.() === true &&
  pressure.status !== 'critical';
```

## **10.3 Return shape**

```js
{
  status: 'ready' | 'not_ready',
  ready: boolean,
  connection: connectionHealthOrNull,
  pressure: RedisHealthPressureReport,
  checkedAt: number,
}
```

| Field        | Meaning                                                            |
| ------------ | ------------------------------------------------------------------ |
| `status`     | `ready` when both readiness conditions pass; otherwise `not_ready` |
| `ready`      | Boolean form of the same result                                    |
| `connection` | Pass-through result of `connection.health()`, or `null`            |
| `pressure`   | Newly calculated pressure report                                   |
| `checkedAt`  | Timestamp captured after the calculations                          |

## **10.4 Exact readiness condition**

```txt
client.isReady() === true
             AND
pressure.status !== "critical"
```

Pressure statuses that still permit readiness are:

```txt
normal
elevated
high
```

Only:

```txt
critical
```

blocks readiness.

## **10.5 Connection health is informational**

The value returned by:

```js
connection.health()
```

is included in the report but is not used to calculate `ready`.

`readiness()` does not inspect:

```txt
connection.status
connection.ready
connection.backpressure
connection.offlineQueuePressureRatio
connection.lastError
```

inside that returned object.

A custom client could return:

```js
{
  status: 'closed',
  ready: false,
}
```

from `connection.health()` while its separate `client.isReady()` returns `true`.

If pressure is not critical, `RedisHealth.readiness()` would still report ready.

The current `RawNodeRedis` and `RedisConnection` implementations are expected to supply coherent local state, but the health class does not enforce that relationship.

## **10.6 Backpressure alone does not block readiness**

The pressure report contains:

```js
backpressure: connection.needDrain === true
```

That boolean does not participate in the pressure-status ratio.

Therefore:

```txt
isReady() === true
backpressure === true
all configured ratios below critical
```

still produces:

```txt
readiness.status === "ready"
```

## **10.7 Example: high pressure remains ready**

```js
const client = {
  _destroyed: false,

  isReady() {
    return true;
  },

  connection: {
    health() {
      return {
        status: 'backpressure',
        ready: true,
      };
    },

    snapshot() {
      return {
        offlineQueueLength: 0,
        offlineQueueBytes: 0,
        needDrain: true,
      };
    },
  },

  pendingQueue: {
    length: 80,

    tombstoneStats() {
      return {
        count: 0,
        oldestAgeMs: 0,
      };
    },
  },

  options: {
    health: {
      maxPendingCommands: 100,
    },

    maxOfflineQueueBytes: 1_000,

    timeouts: {
      maxTombstones: 100,
    },
  },
};

const health = new RedisHealth(client);

console.log(health.readiness().status);
// 'ready'

console.log(health.readiness().pressure.status);
// 'high'
```

The pending ratio is:

```txt
80 / 100 = 0.8
```

which maps to `high`, not `critical`.

---

# **11. `dependency()`**

## **11.1 Signature**

```js
dependency()
```

## **11.2 Exact algorithm**

```js
const ready =
  this.client?.isReady?.() === true;
```

The method then calls optional endpoint and capability methods independently.

## **11.3 Return shape**

```js
{
  status: 'available' | 'unavailable',
  available: boolean,
  endpoint: endpointOrNull,
  capabilities: capabilitiesOrNull,
  checkedAt: number,
}
```

| Field          | Meaning                                                  |
| -------------- | -------------------------------------------------------- |
| `status`       | `available` only when `isReady()` returns literal `true` |
| `available`    | Boolean form of the readiness check                      |
| `endpoint`     | Result of `connection.endpoint()`, or `null`             |
| `capabilities` | Result of `client.capabilities()`, or `null`             |
| `checkedAt`    | Timestamp captured with `Date.now()`                     |

## **11.4 Dependency availability does not use pressure**

Unlike `readiness()`:

```js
dependency()
```

does not call `pressure()`.

A ready client under critical pressure can therefore report:

```txt
dependency.status = "available"
readiness.status  = "not_ready"
pressure.status   = "critical"
```

## **11.5 Endpoint and capabilities do not control availability**

The following client can report available even though no endpoint or capabilities methods exist:

```js
const client = {
  isReady() {
    return true;
  },
};

const health = new RedisHealth(client);

console.log(health.dependency());
// {
//   status: 'available',
//   available: true,
//   endpoint: null,
//   capabilities: null,
//   checkedAt: <number>
// }
```

## **11.6 Metadata is collected even when unavailable**

`dependency()` calls `endpoint()` and `capabilities()` regardless of whether `isReady()` returned true.

A disconnected client can therefore report:

```js
{
  status: 'unavailable',
  available: false,
  endpoint: {
    host: '127.0.0.1',
    port: 6379,
  },
  capabilities: {
    standalone: true,
  },
}
```

## **11.7 No active dependency probe**

`dependency()` does not:

* Send `PING`.
* Send `ROLE`.
* Reconnect.
* Authenticate.
* Query server capabilities.
* Measure latency.
* Validate the configured endpoint.
* Verify that the endpoint corresponds to the active socket.

It uses only local methods on the supplied client-like object.

---

# **12. `pressure()`**

## **12.1 Signature**

```js
pressure()
```

## **12.2 Purpose**

Calculates one status from the maximum of three independently derived ratios:

```txt
pending-command ratio
offline-byte ratio
timeout-tombstone-count ratio
```

It also returns informational queue, age, and backpressure fields.

## **12.3 Exact data reads**

```js
const connection =
  this.client?.connection?.snapshot?.() || {};

const pending =
  this.client?.pendingQueue?.length || 0;

const tombstones =
  this.client?.pendingQueue?.tombstoneStats?.() ||
  {
    count: 0,
    oldestAgeMs: 0,
  };
```

## **12.4 Exact denominator reads**

### Pending-command denominator

```js
Number(
  client.options.health.maxPendingCommands ||
  client.options.maxPendingCommands ||
  0
)
```

Precedence is:

```txt
truthy client.options.health.maxPendingCommands
             │
             ▼
truthy client.options.maxPendingCommands
             │
             ▼
0
```

### Offline-byte denominator

```js
Number(
  client.options.maxOfflineQueueBytes || 0
)
```

### Tombstone-count denominator

```js
Number(
  client.options.timeouts.maxTombstones || 0
)
```

The constructor’s own:

```js
this.options
```

reference does not participate.

## **12.5 Exact ratio formulas**

```js
pendingRatio =
  maxPending > 0
    ? pending / maxPending
    : 0;
```

```js
offlineRatio =
  offlineLimit > 0
    ? Number(connection.offlineQueueBytes || 0) /
      offlineLimit
    : 0;
```

```js
tombstoneRatio =
  maxTombstones > 0
    ? tombstones.count / maxTombstones
    : 0;
```

The overall ratio is:

```js
Math.max(
  pendingRatio,
  offlineRatio,
  tombstoneRatio,
);
```

The overall ratio itself is not returned as a report field.

## **12.6 Status thresholds**

|        Maximum ratio | Status     |
| -------------------: | ---------- |
|              `< 0.5` | `normal`   |
| `>= 0.5` and `< 0.8` | `elevated` |
|   `>= 0.8` and `< 1` | `high`     |
|               `>= 1` | `critical` |

Threshold comparisons are inclusive at:

```txt
0.5
0.8
1
```

## **12.7 Return shape**

```js
{
  status:
    'normal' |
    'elevated' |
    'high' |
    'critical',

  pending,
  pendingRatio,

  offlineQueueLength,
  offlineQueueBytes,
  offlineRatio,

  backpressure,

  tombstones,
  oldestTombstoneAgeMs,
  tombstoneRatio,
}
```

## **12.8 Field matrix**

| Field                  | Source                                      | Used to calculate `status`? |
| ---------------------- | ------------------------------------------- | --------------------------: |
| `pending`              | `pendingQueue.length`                       |      Through `pendingRatio` |
| `pendingRatio`         | `pending / maxPending`                      |                         Yes |
| `offlineQueueLength`   | `connection.snapshot().offlineQueueLength`  |                          No |
| `offlineQueueBytes`    | `connection.snapshot().offlineQueueBytes`   |      Through `offlineRatio` |
| `offlineRatio`         | Offline bytes divided by configured limit   |                         Yes |
| `backpressure`         | `connection.snapshot().needDrain === true`  |                          No |
| `tombstones`           | `tombstoneStats().count`                    |    Through `tombstoneRatio` |
| `oldestTombstoneAgeMs` | `tombstoneStats().oldestAgeMs`              |                          No |
| `tombstoneRatio`       | Tombstone count divided by configured limit |                         Yes |

## **12.9 Values are not clamped**

Ratios can exceed one.

```txt
pending = 250
maxPending = 100
pendingRatio = 2.5
```

The returned ratio remains:

```txt
2.5
```

and status becomes:

```txt
critical
```

The class does not clamp ratios into the range `0..1`.

---

# **13. Pressure Inputs That Do Not Affect Status**

Several returned or adjacent values are informational only.

## **13.1 Offline queue length**

`offlineQueueLength` is included in the report.

The status calculation uses:

```txt
offlineQueueBytes
```

not:

```txt
offlineQueueLength
```

A large number of small offline entries may therefore remain below the byte threshold.

## **13.2 Socket backpressure**

`backpressure` reports:

```js
connection.needDrain === true
```

It does not directly raise pressure to `elevated`, `high`, or `critical`.

## **13.3 Oldest tombstone age**

`oldestTombstoneAgeMs` is returned but is not compared with:

```txt
client.options.timeouts.maxTombstoneAgeMs
```

`RedisHealth` does not calculate a tombstone-age ratio.

The current `RawNodeRedis` client contains separate tombstone-pressure handling that can inspect age, but that is not part of `RedisHealth.pressure()`.

## **13.4 Connection health status**

`pressure()` calls:

```js
connection.snapshot()
```

not:

```js
connection.health()
```

It does not inspect a connection health status such as:

```txt
closed
connecting
backpressure
queued
not_ready
```

## **13.5 Wider subsystem pressure**

`RedisHealth.pressure()` does not inspect:

```txt
publisher pressure
role pools
Pub/Sub backlog
JSON worker queues
stream-consumer state
tracking cache
connection-pool waiters
```

Those concerns may appear in the broader current `RawNodeRedis.health()` or `RawNodeRedis.pressure()` output, but they are outside this component report.

---

# **14. Current `RawNodeRedis` Threshold Sources**

`RedisHealth` defines no threshold defaults itself.

When used with the current `RawNodeRedis`, thresholds come from normalized client options.

| Effective client option      | Current normalized default |               Used by `RedisHealth` |         |     |
| ---------------------------- | -------------------------: | ----------------------------------: | ------- | --- |
| `health.maxPendingCommands`  |        `maxPendingCommands |                                     | 10_000` | Yes |
| `maxPendingCommands`         |                        `0` | Fallback when nested value is falsy |         |     |
| `maxOfflineQueueBytes`       |         `64 * 1024 * 1024` |                                 Yes |         |     |
| `timeouts.maxTombstones`     |                   `10_000` |                                 Yes |         |     |
| `timeouts.maxTombstoneAgeMs` |                   `60_000` |                                  No |         |     |
| `health.maxTopologyAgeMs`    |                   `90_000` |                                  No |         |     |

These are current `RawNodeRedis` option-normalization defaults, not `RedisHealth` constructor defaults.

## **14.1 Pending threshold precedence**

Suppose the normalized client has:

```js
{
  maxPendingCommands: 500,
  health: {
    maxPendingCommands: 100,
  },
}
```

`RedisHealth` uses:

```txt
100
```

If the nested value is:

```js
0
```

the `||` expression falls through to:

```txt
client.options.maxPendingCommands
```

## **14.2 Disabling a ratio**

A denominator that is not greater than zero causes its ratio to become zero.

```txt
maxPending <= 0      → pendingRatio = 0
offlineLimit <= 0    → offlineRatio = 0
maxTombstones <= 0   → tombstoneRatio = 0
```

If all three effective limits are zero or otherwise fail the positive comparison, pressure reports:

```txt
normal
```

regardless of the raw counts.

---

# **15. Exact Pressure Scenarios**

## **15.1 Normal**

```txt
pendingRatio   = 0.20
offlineRatio   = 0.10
tombstoneRatio = 0.05

maximum        = 0.20
status         = normal
```

## **15.2 Elevated**

```txt
pendingRatio   = 0.30
offlineRatio   = 0.50
tombstoneRatio = 0.10

maximum        = 0.50
status         = elevated
```

## **15.3 High**

```txt
pendingRatio   = 0.80
offlineRatio   = 0.20
tombstoneRatio = 0.10

maximum        = 0.80
status         = high
```

## **15.4 Critical**

```txt
pendingRatio   = 0.70
offlineRatio   = 1.10
tombstoneRatio = 0.20

maximum        = 1.10
status         = critical
```

## **15.5 Backpressure without ratio pressure**

```txt
pendingRatio   = 0
offlineRatio   = 0
tombstoneRatio = 0
backpressure   = true

status         = normal
```

`backpressure` remains visible, but it does not alter the status.

---

# **16. Direct Client-Like Example**

```js
import {
  RedisHealth,
} from 'rawnode-redis/observability';

const client = {
  _destroyed: false,

  isReady() {
    return true;
  },

  connection: {
    health() {
      return {
        status: 'backpressure',
        ready: true,
      };
    },

    snapshot() {
      return {
        offlineQueueLength: 3,
        offlineQueueBytes: 500,
        needDrain: true,
      };
    },

    endpoint() {
      return {
        host: '127.0.0.1',
        port: 6379,
      };
    },
  },

  pendingQueue: {
    length: 40,

    tombstoneStats() {
      return {
        count: 2,
        oldestAgeMs: 2_500,
      };
    },
  },

  options: {
    health: {
      maxPendingCommands: 100,
    },

    maxOfflineQueueBytes: 1_000,

    timeouts: {
      maxTombstones: 10,
    },
  },

  capabilities() {
    return {
      standalone: true,
      protocol: 2,
    };
  },
};

const health = new RedisHealth(client);

console.log(health.liveness());
// {
//   status: 'up',
//   alive: true,
//   checkedAt: <number>
// }

console.log(health.pressure());
// {
//   status: 'elevated',
//   pending: 40,
//   pendingRatio: 0.4,
//   offlineQueueLength: 3,
//   offlineQueueBytes: 500,
//   offlineRatio: 0.5,
//   backpressure: true,
//   tombstones: 2,
//   oldestTombstoneAgeMs: 2500,
//   tombstoneRatio: 0.2
// }

console.log(health.readiness().status);
// 'ready'

console.log(health.dependency().status);
// 'available'
```

The status is `elevated` because:

```txt
max(0.4, 0.5, 0.2) = 0.5
```

Backpressure is reported but does not change readiness.

No cleanup is required because `RedisHealth` allocates no external resource and registers no listener.

---

# **17. Invalid and Unusual Pressure Inputs**

`RedisHealth` performs no configuration-schema validation.

## **17.1 Invalid denominators**

Each configured denominator is passed through `Number()`.

| Supplied denominator    | Effective comparison    | Ratio behavior                                    |
| ----------------------- | ----------------------- | ------------------------------------------------- |
| Positive number         | `> 0`                   | Calculated                                        |
| Positive numeric string | `> 0`                   | Calculated                                        |
| `0`                     | False                   | Zero                                              |
| Negative number         | False                   | Zero                                              |
| `undefined`             | Converted fallback      | Zero unless another fallback exists               |
| Nonnumeric string       | `NaN > 0` is false      | Zero                                              |
| `Infinity`              | True                    | Finite numerator divided by infinity becomes zero |
| Symbol                  | `Number(Symbol)` throws | Synchronous exception                             |

## **17.2 `NaN` component ratios**

Malformed custom client data can produce a `NaN` ratio.

Because:

```js
Math.max(value, NaN)
```

is `NaN`, every status comparison then evaluates false:

```txt
NaN >= 1   → false
NaN >= .8  → false
NaN >= .5  → false
```

The final status becomes:

```txt
normal
```

The current normalized `RawNodeRedis`, `RedisConnection`, and `WireReplyQueue` paths provide numeric values, but `RedisHealth` itself does not validate custom client-like inputs.

## **17.3 Falsy field fallback**

Several values use `|| 0`.

This means a valid numeric zero and a missing value are treated identically.

Truthful unusual values are retained or coerced according to ordinary JavaScript behavior.

---

# **18. Current Connection Snapshot Inputs**

With the current `RedisConnection`, `pressure()` calls the complete:

```js
connection.snapshot()
```

method.

That snapshot contains many fields, but `RedisHealth` reads only:

```txt
offlineQueueLength
offlineQueueBytes
needDrain
```

## **18.1 Relevant current connection fields**

| Connection snapshot field | RedisHealth use                                |
| ------------------------- | ---------------------------------------------- |
| `offlineQueueLength`      | Included in output                             |
| `offlineQueueBytes`       | Included and divided by `maxOfflineQueueBytes` |
| `needDrain`               | Converted to the `backpressure` boolean        |
| `status`                  | Ignored by `pressure()`                        |
| `writeBatchBytes`         | Ignored                                        |
| `writeBatchParts`         | Ignored                                        |
| `reconnectAttempts`       | Ignored                                        |
| `endpoint`                | Ignored by `pressure()`                        |
| `metrics`                 | Ignored                                        |
| `parser`                  | Ignored                                        |

The full connection snapshot is still constructed before those fields are read.

## **18.2 Current connection-health pass-through**

`readiness()` separately calls:

```js
connection.health()
```

The current connection returns a shape equivalent to:

```js
{
  status,
  connectionStatus,
  ready,
  backpressure,
  offlineQueueLength,
  offlineQueueBytes,
  offlineQueuePressureRatio,
  writeBatchBytes,
  writeBatchParts,
  reconnectAttempts,
  endpoint,
  lastError,
}
```

`RedisHealth` passes that object through as:

```js
readiness.connection
```

It does not copy, freeze, reinterpret, or validate it.

---

# **19. Current Pending Queue and Tombstone Inputs**

The current `RawNodeRedis.pendingQueue` is a `WireReplyQueue`.

## **19.1 Pending count**

`pendingQueue.length` is the underlying reply-queue length.

The current client places tickets into this queue when their command envelope is committed to the socket-write stream.

Offline commands waiting in the connection’s offline queue are not counted as `pending`.

This produces two separate pressure dimensions:

```txt
pendingRatio   → committed reply-bearing commands
offlineRatio   → transport offline-queue bytes
```

## **19.2 Tombstone meaning**

A current `CommandTicket` is a tombstone when:

```txt
the caller has already settled
AND
the wire reply has not been settled
AND
the command was committed
```

This can occur after a timeout or abort where a late Redis reply must still be consumed in wire order.

## **19.3 Tombstone statistics**

The current queue returns:

```js
{
  count,
  oldestCreatedAt,
  oldestCommittedAt,
  oldestAgeMs,
}
```

`RedisHealth` reads only:

```txt
count
oldestAgeMs
```

## **19.4 Tombstone age is informational**

Even though the current queue calculates `oldestAgeMs`, `RedisHealth` does not compare it with the client’s configured maximum tombstone age.

---

# **20. `snapshot()`**

## **20.1 Signature**

```js
snapshot()
```

## **20.2 Return shape**

```js
{
  liveness: RedisHealthLivenessReport,
  readiness: RedisHealthReadinessReport,
  dependency: RedisHealthDependencyReport,
  pressure: RedisHealthPressureReport,
}
```

## **20.3 Exact behavior**

The method calls:

```js
this.liveness()
this.readiness()
this.dependency()
this.pressure()
```

independently and places each result into a new object.

## **20.4 Pressure is calculated twice**

`readiness()` calls:

```js
this.pressure()
```

The aggregate `snapshot()` later calls:

```js
this.pressure()
```

again for its top-level `pressure` field.

Consequently:

```js
const report = health.snapshot();

console.log(
  report.readiness.pressure === report.pressure,
);
// false
```

The two objects may contain equal values when client state remains stable, but they are distinct calculations.

## **20.5 Reports are not atomic**

Client state can change between component calls.

Possible differences include:

* Pending queue length.
* Offline queue bytes.
* Tombstone count.
* Oldest tombstone age.
* Connection state.
* Endpoint.
* Capabilities.
* Destroyed flag.
* Ready state.

The aggregate object is not a transactional or locked snapshot.

## **20.6 Timestamp behavior**

`liveness()`, `readiness()`, and `dependency()` each call `Date.now()` independently.

The aggregate report has no top-level `checkedAt`.

The `pressure()` report has no timestamp field.

Individual timestamps can be equal when calls occur within the same millisecond, but equality is not guaranteed.

## **20.7 Snapshot example**

```js
const report = health.snapshot();

console.log(report);
// {
//   liveness: {
//     status: 'up',
//     alive: true,
//     checkedAt: <number>
//   },
//   readiness: {
//     status: 'ready',
//     ready: true,
//     connection: <value-or-null>,
//     pressure: <pressure-report>,
//     checkedAt: <number>
//   },
//   dependency: {
//     status: 'available',
//     available: true,
//     endpoint: <value-or-null>,
//     capabilities: <value-or-null>,
//     checkedAt: <number>
//   },
//   pressure: <separately-calculated-pressure-report>
// }
```

---

# **21. Return Ownership and Mutability**

## **21.1 Newly allocated report wrappers**

Every public method creates a new outer report object.

```js
const first = health.liveness();
const second = health.liveness();

console.log(first === second);
// false
```

The same applies to:

```txt
readiness()
dependency()
pressure()
snapshot()
```

## **21.2 Reports are not frozen**

`RedisHealth` does not call:

```js
Object.freeze()
```

on its returned reports.

Changing a report’s primitive fields does not directly rewrite the client:

```js
const report = health.pressure();

report.status = 'custom';
report.pending = 0;
```

A later call calculates a new object from current client state.

## **21.3 Delegated nested values are passed through**

The class does not clone values returned by:

```txt
connection.health()
connection.endpoint()
client.capabilities()
```

Their reference behavior is determined by the supplied client.

In the current integration:

* `RedisConnection.endpoint()` returns a frozen object.
* `RawNodeRedis.capabilities()` returns a newly created plain object.
* `RedisConnection.health()` returns a newly created object but can include nested state such as `lastError` by reference.

`RedisHealth` adds no additional clone or immutability boundary.

## **21.4 Constructor references are retained**

The class retains the exact supplied references:

```js
const options = {};
const health = new RedisHealth(client, options);

console.log(health.client === client);
// true

console.log(health.options === options);
// true
```

---

# **22. Current `RawNodeRedis` Integration**

The current high-level client constructs:

```js
this._health =
  new RedisHealth(
    this,
    options.health || {},
  );
```

The field is underscore-prefixed and internal.

Do not use:

```js
client._health
```

as a stable public access path.

## **22.1 Public exposure**

The current public client method returns:

```js
client.health()
```

and includes:

```js
{
  probes:
    this._health?.snapshot?.() || null,
}
```

Use:

```js
const report = client.health();

console.log(report.probes);
```

to access the `RedisHealth` aggregate through the current client API.

## **22.2 Source-valid client example**

This example requires an accessible Redis server at the configured endpoint.

```js
import {
  RawNodeRedis,
} from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

try {
  await redis.connectAsync();

  const health = redis.health();

  console.log(health.probes.liveness);
  console.log(health.probes.readiness);
  console.log(health.probes.dependency);
  console.log(health.probes.pressure);
} finally {
  await redis.close();
}
```

`RedisHealth` itself performs no network command during `redis.health()`.

The earlier `connectAsync()` call is what establishes the client connection.

---

# **23. `RawNodeRedis.health()` Versus `RedisHealth` Probes**

The current high-level client retains historical top-level health fields and adds the richer `RedisHealth` result under `probes`.

These surfaces are related but not equivalent.

| `client.health()` field | Source                     | Semantics                                        |
| ----------------------- | -------------------------- | ------------------------------------------------ |
| `status`                | `RawNodeRedis.health()`    | Client-specific status logic                     |
| `liveness`              | `RawNodeRedis.health()`    | `'failed'` only when destroyed; otherwise `'ok'` |
| `readiness`             | `RawNodeRedis.health()`    | Based only on `isReady()`                        |
| `probes.liveness`       | `RedisHealth.liveness()`   | `up` or `down`                                   |
| `probes.readiness`      | `RedisHealth.readiness()`  | `isReady()` plus critical-pressure gate          |
| `probes.dependency`     | `RedisHealth.dependency()` | Local availability plus endpoint/capabilities    |
| `probes.pressure`       | `RedisHealth.pressure()`   | Thresholded pending/offline/tombstone report     |
| `pressure`              | `RawNodeRedis.pressure()`  | Broader subsystem-pressure object                |

## **23.1 Top-level readiness is not pressure-aware**

The current high-level client sets:

```js
readiness:
  this.isReady()
    ? 'ready'
    : 'not_ready'
```

It does not apply the `RedisHealth` critical-pressure gate.

This means the fields can differ:

```txt
client.health().readiness
    = "ready"

client.health().probes.readiness.status
    = "not_ready"
```

when the client is connected but `RedisHealth.pressure()` is `critical`.

## **23.2 Exact pending-limit boundary differs**

The current high-level client’s overall `status` changes to `pressure` when:

```js
pending > pendingLimit
```

`RedisHealth.pressure()` becomes `critical` when:

```js
pending / maxPending >= 1
```

which includes:

```js
pending === maxPending
```

At the exact limit, the current top-level client status can remain `ok` while the probe readiness becomes `not_ready`.

## **23.3 Top-level pressure has another shape**

`client.health().pressure` delegates to the broader:

```js
client.pressure()
```

report.

It is not the same shape as:

```js
client.health().probes.pressure
```

Use the `probes` object when the semantics documented in this chapter are required.

---

# **24. Current Dependency Metadata**

When the supplied client is the current standalone `RawNodeRedis`, `dependency()` receives endpoint metadata from:

```js
RedisConnection.endpoint()
```

## **24.1 Current endpoint shape**

```js
{
  host,
  port,
  path,
  tls,
}
```

The current connection freezes that endpoint object before returning it.

## **24.2 Current standalone capability shape**

`RawNodeRedis.capabilities()` currently returns:

```js
{
  standalone: true,
  cluster: false,
  sentinel: false,
  protocol,
  resp3,
  tls,
  acl,
  clientTracking,
  functions: true,
  streams: true,
  scripting: true,
  pubsub: true,
  shardedPubSub,
  rolePools: true,
}
```

`RedisHealth` passes this object through unchanged.

These fields describe current client-local capability configuration. `RedisHealth` does not verify each capability against a live Redis server when the report is generated.

---

# **25. Lifecycle and Resource Ownership**

`RedisHealth` has no external-resource lifecycle.

```txt
new RedisHealth(client, options)
          │
          ├─► retain client reference
          └─► retain options reference
          │
          ▼
usable immediately
          │
          ├─► liveness()
          ├─► readiness()
          ├─► dependency()
          ├─► pressure()
          └─► snapshot()
```

## **25.1 No lifecycle methods**

The class defines no:

```txt
connect()
close()
disconnect()
destroy()
reset()
clear()
start()
stop()
dispose()
```

## **25.2 No ownership of client resources**

The class does not own:

* The Redis socket.
* The client connection.
* Pending command tickets.
* The offline queue.
* Timers.
* Publisher sockets.
* Pub/Sub subscriptions.
* Worker pools.
* Connection pools.
* Stream consumers.

Cleaning up `RedisHealth` does not clean up the supplied client.

Clean up the client through its own public lifecycle API.

## **25.3 No polling lifetime**

There is no health-polling interval to stop.

The class remains inert between method calls.

## **25.4 Reference lifetime**

A `RedisHealth` instance keeps its client reference reachable for as long as the health instance remains reachable.

It provides no method for releasing that reference other than ordinary application reference management or unstable direct reassignment.

---

# **26. Error and Failure Behavior**

`RedisHealth` defines no custom error class, code, or message.

All public methods are synchronous.

## **26.1 Error matrix**

| Failure source                                 | Affected methods                | Behavior                       |
| ---------------------------------------------- | ------------------------------- | ------------------------------ |
| Present client method is not callable          | Any method using that member    | Native synchronous `TypeError` |
| Client method throws                           | Calling report method           | Original error propagates      |
| Connection method throws                       | Readiness, dependency, pressure | Original error propagates      |
| `tombstoneStats()` throws                      | Pressure, readiness, snapshot   | Original error propagates      |
| Property getter or Proxy throws                | Any affected access             | Original error propagates      |
| Threshold `Number()` conversion throws         | Pressure, readiness, snapshot   | Original error propagates      |
| Arithmetic receives incompatible numeric types | Pressure                        | Native synchronous error       |
| `Date.now()` failure                           | Timestamped reports             | External runtime failure       |

## **26.2 Optional chaining is not error isolation**

Optional chaining handles missing or nullish members.

It does not catch an exception thrown inside a method:

```js
const client = {
  isReady() {
    throw new Error('state unavailable');
  },
};

const health = new RedisHealth(client);

health.readiness();
// Throws synchronously.
```

## **26.3 `snapshot()` can partially execute before failing**

Because component methods are called independently, earlier report objects may have been created before a later call throws.

The method returns nothing when an exception interrupts aggregate construction.

## **26.4 No Promise rejection**

No method is declared `async`.

The class returns no Promise and creates no asynchronous error channel.

## **26.5 No `error` event**

`RedisHealth` is not an `EventEmitter`.

It emits no:

```txt
error
liveness
readiness
dependency
pressure
change
```

events.

---

# **27. Performance Characteristics**

## **27.1 Pull-based execution**

There is no background cost between calls.

Work occurs only when a report method is invoked.

## **27.2 `liveness()`**

Performs:

* One optional property read.
* One strict comparison.
* One `Date.now()` call.
* One object allocation.

Its work is constant with respect to queue size.

## **27.3 `dependency()`**

Under the current `RawNodeRedis` integration, it performs:

* One ready-state check.
* One endpoint-object construction.
* One capability-object construction.
* One timestamp read.
* One report allocation.

## **27.4 `pressure()`**

Under the current integration, it performs:

1. A full `RedisConnection.snapshot()` call.
2. A pending-queue length read.
3. A `WireReplyQueue.tombstoneStats()` call.
4. Three denominator conversions.
5. Three ratio calculations.
6. One maximum calculation.
7. One report allocation.

## **27.5 Tombstone scan complexity**

The current `WireReplyQueue.tombstoneStats()` walks every node in the pending queue.

With:

```txt
N = pending queue length
```

the queue scan is:

```txt
O(N)
```

It also calls `Date.now()` by default and calculates the oldest tombstone age.

## **27.6 Aggregate snapshot repeats pressure work**

`RedisHealth.snapshot()` calculates pressure:

1. Once inside `readiness()`.
2. Once again for its top-level `pressure` field.

Under the current queue integration, one aggregate health snapshot can therefore perform two complete tombstone scans.

## **27.7 Connection snapshot allocation**

The current `RedisConnection.snapshot()` builds a broader connection report including parser, capability, and metrics data, even though `RedisHealth.pressure()` reads only three fields from it.

## **27.8 No caching**

Repeated calls do not reuse:

* Previous ratios.
* Previous queue scans.
* Previous connection snapshots.
* Previous endpoint objects.
* Previous capability objects.
* Previous aggregate reports.

> No benchmark result is established by this subsystem. Measure instrumentation overhead, series cardinality, snapshot cost, formatter allocations, retained flight-record data, and AsyncLocalStorage impact in the deployment environment.

For health-specific evaluation, also measure queue-scan cost and report-generation frequency under realistic pending-command counts.

---

# **28. Security and Privacy**

## **28.1 Endpoint disclosure**

`dependency()` can expose the result of:

```js
connection.endpoint()
```

With the current connection, this can reveal:

```txt
host
port
Unix-domain socket path
whether TLS is configured
```

## **28.2 Capability disclosure**

`dependency()` can expose:

```txt
protocol mode
TLS configuration state
authentication configuration state
client-tracking state
enabled feature categories
topology mode
```

The exact contents are defined by the supplied client’s `capabilities()` method.

## **28.3 Connection health disclosure**

`readiness.connection` can expose:

* Connection status.
* Queue lengths and bytes.
* Backpressure state.
* Reconnect attempts.
* Endpoint metadata.
* Last-error information.

`RedisHealth` applies no redaction.

## **28.4 Queue-pressure disclosure**

The pressure report exposes:

```txt
pending command count
offline queue length
offline queue bytes
timeout tombstone count
oldest tombstone age
configured-limit ratios
```

These values may reveal workload or failure conditions.

## **28.5 No access control**

The class does not provide:

```txt
authentication
authorization
HTTP route protection
TLS for a health endpoint
response filtering
rate limiting
auditing
```

Any application endpoint exposing the reports must provide its own controls.

## **28.6 No credential verification**

The dependency report can state that a client is ready and return capability metadata, but it does not inspect or expose credentials itself.

It also does not independently verify authentication during report generation.

## **28.7 Custom client data is passed through**

A custom client’s endpoint, capability, or connection-health method can return arbitrary data.

`RedisHealth` does not sanitize those values before including them in a report.

---

# **29. Runtime and Compatibility**

`RedisHealth.js` imports no Node.js built-in module directly.

It uses standard JavaScript operations:

```txt
optional chaining
strict equality
Number()
Math.max()
Date.now()
plain object construction
```

The current package contract declares:

```txt
ES modules
Node.js >= 20.0.0
```

## **29.1 Runtime matrix**

| Requirement                   | Status                                  |
| ----------------------------- | --------------------------------------- |
| Node.js runtime               | Required by current package contract    |
| ESM import/export             | Used by package                         |
| Redis server                  | Not required to construct `RedisHealth` |
| Redis connection              | Not required for fallback/local reports |
| Compatible client-like object | Required for meaningful reports         |
| `AsyncLocalStorage`           | Not used by `RedisHealth`               |
| `node:perf_hooks`             | Not used by `RedisHealth`               |
| Worker threads                | Not used                                |
| Network access                | Not performed by this class             |
| Browser support               | Not established by the package          |

---

# **30. Redis Request and Reply Behavior**

## **Not Applicable**

`RedisHealth` does not issue a Redis command.

| Layer                  | Behavior                                    |
| ---------------------- | ------------------------------------------- |
| RawNode Redis sends    | Nothing                                     |
| Redis normally replies | Not applicable                              |
| RawNode Redis exposes  | Locally generated JavaScript report objects |

No RESP encoding, socket write, pending command, parser reply, or Redis server error participates in report generation.

---

# **31. Practical Guidance**

## **Use `RedisHealth` when:**

* An application needs separate local liveness, readiness, dependency, and pressure reports.
* A custom client-like object exposes the synchronous fields and methods the class reads.
* A service wants to build its own protected health endpoint.
* A test needs deterministic health projection from controlled local state.
* Pending, offline-byte, and tombstone thresholds should be represented through one pressure status.
* The current `RawNodeRedis` probe object is needed through `client.health().probes`.

## **Do not use `RedisHealth` as:**

* A Redis `PING` monitor.
* A network reachability probe.
* A latency measurement tool.
* A Redis server-role validator.
* A cluster topology monitor.
* A Sentinel quorum monitor.
* A replacement for the broader `RawNodeRedis.health()` report.
* A credential or TLS verifier.
* A cross-process health aggregator.
* A polling service.
* A secured HTTP endpoint.
* A persistent incident record.

## **Use the report fields deliberately**

A typical application mapping may distinguish:

```txt
liveness    → whether the client object is destroyed
readiness   → whether new application work should use this client
dependency  → whether the client locally reports Redis as available
pressure    → which selected capacity limit is being approached
```

The application remains responsible for mapping those objects to HTTP status codes or orchestration behavior.

---

# **32. Common Semantic Traps**

| Assumption                                                            | Actual behavior                                                |
| --------------------------------------------------------------------- | -------------------------------------------------------------- |
| Liveness means Redis is reachable                                     | Liveness checks only `_destroyed === true`                     |
| A closed client reports liveness down                                 | Current `close()` and `disconnect()` leave `_destroyed` false  |
| Readiness sends `PING`                                                | No Redis command is sent                                       |
| Dependency availability checks pressure                               | It depends only on `isReady()`                                 |
| Connection health determines readiness                                | It is reported but not used in the readiness boolean           |
| Backpressure makes pressure status high                               | `needDrain` is informational only                              |
| Old tombstones raise health pressure                                  | Age is reported but not used in status                         |
| Offline queue length drives status                                    | Only offline queue bytes are ratioed                           |
| `RedisHealth` constructor options configure limits                    | Current methods read limits from `client.options`              |
| A zero denominator makes usage critical                               | A non-positive denominator disables that ratio                 |
| Ratios are clamped to one                                             | They can exceed one                                            |
| Pressure returns the maximum ratio                                    | It returns component ratios but not the aggregate maximum      |
| `snapshot()` calculates pressure once                                 | It calculates pressure inside readiness and again at top level |
| Snapshot timestamps are identical                                     | Each timestamped report calls `Date.now()` independently       |
| Snapshot is atomic                                                    | Client state can change between component calls                |
| Returned reports are frozen                                           | They are mutable plain objects                                 |
| Delegated endpoint/capability values are cloned                       | They are passed through                                        |
| `client.health().readiness` equals `client.health().probes.readiness` | The top-level string ignores critical pressure                 |
| `client.health().pressure` is the RedisHealth pressure report         | It is the broader client-pressure surface                      |
| Missing client means liveness down                                    | Missing `_destroyed === true` produces liveness up             |
| Optional chaining catches method exceptions                           | Exceptions inside existing methods propagate                   |

---

# **33. Confirmed Limitations**

| Limitation                                    | Consequence                                                          |
| --------------------------------------------- | -------------------------------------------------------------------- |
| Local projection only                         | Reports do not prove network reachability                            |
| No `PING`                                     | Redis server response is not checked                                 |
| Liveness uses one internal flag               | Closed and disconnected clients can remain `up`                      |
| Readiness uses literal `true`                 | Truthy non-boolean `isReady()` results do not pass                   |
| Readiness ignores connection-health fields    | Connection report is informational                                   |
| Dependency ignores pressure                   | Available and not-ready reports can coexist                          |
| Options argument is unused                    | Thresholds must be present on `client.options`                       |
| No client-shape validation                    | Missing members fall back; malformed members can throw               |
| No asynchronous method support                | Promise-returning client methods are not awaited                     |
| Three pressure ratios only                    | Other subsystem pressure is excluded                                 |
| Backpressure is informational                 | It does not change pressure status                                   |
| Offline queue length is informational         | Only bytes affect the ratio                                          |
| Tombstone age is informational                | No age threshold is applied                                          |
| No ratio clamping                             | Values can exceed one                                                |
| No aggregate ratio field                      | Consumers must derive it again if needed                             |
| Invalid custom numeric data is not validated  | `NaN` or native arithmetic errors are possible                       |
| Snapshot repeats pressure                     | Queue scanning and snapshot work are duplicated                      |
| Snapshot is not atomic                        | Component reports can reflect slightly different states              |
| No aggregate timestamp                        | There is no one authoritative check time                             |
| Report objects are not frozen                 | Consumers can mutate returned wrappers                               |
| Delegated nested values are not cloned        | Reference behavior is controlled by the supplied client              |
| No cached state                               | Every call recalculates reports                                      |
| No events                                     | Health changes do not trigger notifications                          |
| No polling                                    | Callers must invoke report methods                                   |
| No lifecycle method                           | The class retains references until released by application ownership |
| No HTTP endpoint                              | Exposure is external                                                 |
| No redaction                                  | Endpoint, error, capability, and queue data can be exposed           |
| No cross-process aggregation                  | Each client is evaluated independently                               |
| Current client wrapper has parallel semantics | Top-level and `probes` fields can disagree at pressure boundaries    |

---

# **34. API Summary**

```js
import {
  RedisHealth,
} from 'rawnode-redis/observability';

const health = new RedisHealth(client);

// Is the client object marked destroyed?
const liveness = health.liveness();

// Is the client locally ready and below critical pressure?
const readiness = health.readiness();

// Does the client locally report Redis as available?
const dependency = health.dependency();

// How close are selected counts to configured limits?
const pressure = health.pressure();

// Calculate all reports independently.
const snapshot = health.snapshot();

console.log({
  liveness,
  readiness,
  dependency,
  pressure,
  snapshot,
});
```

The complete operating model is:

```txt
supplied client-like object
          │
          ├─► destroyed flag
          │       └─► liveness
          │
          ├─► ready method
          │       ├─► readiness
          │       └─► dependency
          │
          ├─► connection and queue state
          │       └─► pressure
          │
          └─► endpoint and capabilities
                  └─► dependency metadata
```

`RedisHealth` provides fresh, local report objects without active Redis probing, cached state, network ownership, polling, events, or automatic endpoint exposure.

Reply: “Begin Chapter 11” to continue.
