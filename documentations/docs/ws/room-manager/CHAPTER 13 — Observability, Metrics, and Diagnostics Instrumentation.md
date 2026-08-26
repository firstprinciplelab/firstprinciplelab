# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 13 — Observability, Metrics, and Diagnostics Instrumentation**

## *(Production-Grade, Enterprise-Level Documentation)*

> Note
> Some previously uploaded files may no longer be available through the file-search index. This chapter continues from the established `RoomManager` source behavior already documented in Chapters 1–12. Re-upload the source bundle if you want unavailable attachments reloaded for future verification.

# **1. Chapter Summary**

`RoomManager` does not include built-in logging, metrics, tracing, counters, health checks, or diagnostic events. This chapter explains how to observe it safely from the outside without changing its runtime contract.

The source-backed behavior remains unchanged:

```txt
RoomManager
  └── rooms: Map<room, Set<socket>>
        └── broadcast(room, message, senderSocket)
              └── socket.rawSend(message)
```

Observability must be added through wrappers, subclasses, adapter layers, or application code. Instrumentation should not imply that `RoomManager` itself emits events, catches errors, tracks delivery success, validates room names, or manages distributed presence.

---

# **2. Built-In Observability Surface**

`RoomManager` exposes only read helpers and a public backing field.

| Observable API          |    Type | Built In? | Notes                                            |
| ----------------------- | ------: | --------: | ------------------------------------------------ |
| `rooms.rooms`           |   `Map` |     ✅ Yes | Publicly reachable backing registry              |
| `rooms.size(room)`      |  Method |     ✅ Yes | Returns local room member count                  |
| `rooms.members(room)`   |  Method |     ✅ Yes | Returns snapshot array of local members          |
| `rooms.allRooms()`      |  Method |     ✅ Yes | Returns snapshot array of room keys              |
| Join event stream       |   Event |      ❌ No | No event emitter exists                          |
| Leave event stream      |   Event |      ❌ No | No hook exists                                   |
| Broadcast success count | Counter |      ❌ No | Must be measured externally                      |
| Broadcast failure count | Counter |      ❌ No | Requires wrapper or socket-level instrumentation |
| Distributed room count  |  Metric |      ❌ No | Base manager is local-only                       |

> Important
> `members()` and `allRooms()` allocate arrays. They are appropriate for diagnostics and periodic metrics, not for extremely high-frequency polling on hot paths.

---

# **3. What Can Be Measured Safely**

Because the manager exposes read methods, application code can measure local state.

| Metric              | How to Measure                                      | Meaning                                      |
| ------------------- | --------------------------------------------------- | -------------------------------------------- |
| Room count          | `rooms.allRooms().length`                           | Number of local room keys                    |
| Members in one room | `rooms.size(room)`                                  | Local member count for a room                |
| Total memberships   | Sum `rooms.size(room)` for all rooms                | Total room memberships, not unique sockets   |
| Largest room        | Iterate `allRooms()` and compare `size(room)`       | Worst-case local broadcast fan-out           |
| Empty room count    | Inspect `allRooms()` and `size(room)`               | Should normally be `0` through public APIs   |
| Member IDs          | `rooms.members(room).map(...)`                      | Diagnostic snapshot only                     |
| Stale references    | Application-specific predicate over `members(room)` | Requires socket metadata outside this module |

---

# **4. Basic Room Metrics Collector**

## **Purpose**

Collect a local snapshot of room counts without mutating state.

## **Code**

```js
export function collectRoomMetrics(rooms) {
  const roomNames = rooms.allRooms();

  let totalMemberships = 0;
  let largestRoom = null;

  const perRoom = roomNames.map((room) => {
    const members = rooms.size(room);
    totalMemberships += members;

    if (!largestRoom || members > largestRoom.members) {
      largestRoom = { room, members };
    }

    return { room, members };
  });

  return {
    roomCount: roomNames.length,
    totalMemberships,
    largestRoom,
    perRoom
  };
}
```

## **Example**

```js
const metrics = collectRoomMetrics(rooms);

console.log(metrics);
```

Example shape:

```js
{
  roomCount: 2,
  totalMemberships: 5,
  largestRoom: { room: 'lobby', members: 3 },
  perRoom: [
    { room: 'lobby', members: 3 },
    { room: 'support', members: 2 }
  ]
}
```

## **Notes**

| Detail                 | Behavior                                        |
| ---------------------- | ----------------------------------------------- |
| Mutates room state?    | ❌ No                                            |
| Uses snapshots?        | ✅ `allRooms()` returns an array                 |
| Distributed?           | ❌ Local manager only                            |
| Counts unique sockets? | ❌ Counts memberships, not unique socket objects |

---

# **5. Unique Socket Count Helper**

## **Purpose**

A socket can belong to multiple rooms. `totalMemberships` is not the same as the number of unique sockets.

## **Code**

```js
export function countUniqueSockets(rooms) {
  const unique = new Set();

  for (const room of rooms.allRooms()) {
    for (const socket of rooms.members(room)) {
      unique.add(socket);
    }
  }

  return unique.size;
}
```

## **Example**

```js
const socket = { id: 's1', rawSend() {} };

rooms.join('lobby', socket);
rooms.join('support', socket);

console.log(collectRoomMetrics(rooms).totalMemberships); // 2
console.log(countUniqueSockets(rooms));                  // 1
```

## **Why This Matters**

| Count             | Meaning                                     |
| ----------------- | ------------------------------------------- |
| Total memberships | Number of room entries across all sets      |
| Unique sockets    | Number of distinct socket object references |
| Room size         | Number of members in one local room         |

---

# **6. Diagnostic Room Dump**

## **Purpose**

Produce a readable local snapshot for debugging.

## **Code**

```js
export function dumpRoomState(rooms) {
  return rooms.allRooms().map((room) => ({
    room,
    size: rooms.size(room),
    members: rooms.members(room).map((socket) => ({
      id: socket.id,
      hasRawSend: typeof socket.rawSend === 'function'
    }))
  }));
}
```

## **Example**

```js
console.dir(dumpRoomState(rooms), { depth: null });
```

Example output:

```js
[
  {
    room: 'lobby',
    size: 2,
    members: [
      { id: 'alice', hasRawSend: true },
      { id: 'bob', hasRawSend: true }
    ]
  }
]
```

## **Safety Notes**

| Concern                      | Recommendation                                       |
| ---------------------------- | ---------------------------------------------------- |
| Sensitive socket metadata    | Do not dump full socket objects in production logs   |
| Large rooms                  | Limit member output                                  |
| Client-controlled room names | Sanitize before logging                              |
| High-frequency diagnostics   | Avoid frequent `members()` calls on very large rooms |

---

# **7. Redacted Diagnostic Dump**

## **Purpose**

Avoid leaking private socket metadata or credentials.

## **Code**

```js
export function dumpRoomStateRedacted(rooms, options = {}) {
  const {
    maxMembersPerRoom = 20,
    idField = 'id'
  } = options;

  return rooms.allRooms().map((room) => {
    const members = rooms.members(room);
    const visible = members.slice(0, maxMembersPerRoom);

    return {
      room: String(room),
      size: members.length,
      truncated: members.length > visible.length,
      members: visible.map((socket) => ({
        id: socket?.[idField] ?? '<unknown>',
        hasRawSend: typeof socket?.rawSend === 'function'
      }))
    };
  });
}
```

## **Example**

```js
console.log(JSON.stringify(dumpRoomStateRedacted(rooms), null, 2));
```

## **Why Redaction Matters**

`RoomManager` does not know what fields exist on socket objects. A socket may contain request metadata, headers, authentication state, or application-specific data. Logging the entire socket object can expose sensitive information.

---

# **8. Instrumented Wrapper for Join / Leave Metrics**

## **Purpose**

Track application-level join and leave counts without modifying `RoomManager`.

## **Code**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

export class InstrumentedRooms {
  constructor(inner = new RoomManager()) {
    this.inner = inner;

    this.metrics = {
      joins: 0,
      leaves: 0,
      leaveAlls: 0,
      broadcasts: 0
    };
  }

  join(room, socket) {
    this.metrics.joins += 1;
    return this.inner.join(room, socket);
  }

  leave(room, socket) {
    this.metrics.leaves += 1;
    return this.inner.leave(room, socket);
  }

  leaveAll(socket) {
    this.metrics.leaveAlls += 1;
    return this.inner.leaveAll(socket);
  }

  has(room, socket) {
    return this.inner.has(room, socket);
  }

  size(room) {
    return this.inner.size(room);
  }

  members(room) {
    return this.inner.members(room);
  }

  allRooms() {
    return this.inner.allRooms();
  }

  broadcast(room, message, senderSocket = null) {
    this.metrics.broadcasts += 1;
    return this.inner.broadcast(room, message, senderSocket);
  }
}
```

## **Behavior**

| Method        | Added Behavior     | Base Behavior Preserved? |
| ------------- | ------------------ | -----------------------: |
| `join()`      | Increments counter |                    ✅ Yes |
| `leave()`     | Increments counter |                    ✅ Yes |
| `leaveAll()`  | Increments counter |                    ✅ Yes |
| `broadcast()` | Increments counter |                    ✅ Yes |
| Read methods  | Delegated          |                    ✅ Yes |

> Warning
> The counters above count method calls, not successful delivery. A `broadcast()` call to a missing room still increments `broadcasts`.

---

# **9. Instrumented Broadcast with Delivery Attempt Counts**

## **Purpose**

Measure attempted recipients while preserving source-compatible delivery rules.

## **Important Distinction**

Built-in `broadcast()` does not return delivery count. To count attempted recipients, a wrapper must inspect members itself.

That means this wrapper uses `members(room)`, which snapshots the room first. This changes iteration behavior compared with the built-in live `Set` loop.

## **Code**

```js
export function broadcastWithAttemptMetrics(
  rooms,
  room,
  message,
  senderSocket = null
) {
  const members = rooms.members(room);

  let attempted = 0;
  let skippedSender = 0;

  for (const socket of members) {
    if (senderSocket && socket === senderSocket) {
      skippedSender += 1;
      continue;
    }

    attempted += 1;
    socket.rawSend(message);
  }

  return {
    room,
    attempted,
    skippedSender,
    memberSnapshotSize: members.length
  };
}
```

## **Example**

```js
const result = broadcastWithAttemptMetrics(
  rooms,
  'lobby',
  JSON.stringify(['notice', { ok: true }]),
  senderSocket
);

console.log(result);
```

## **Notes**

| Topic            | Behavior                                |
| ---------------- | --------------------------------------- |
| Missing room     | `members(room)` returns `[]`            |
| Sender exclusion | Same object-reference rule              |
| Message handling | Raw `message` passed unchanged          |
| Errors           | `rawSend()` errors still propagate      |
| Iteration        | Snapshot, unlike built-in `broadcast()` |

---

# **10. Best-Effort Broadcast Metrics**

## **Purpose**

Measure successes and failures while continuing after individual socket failures.

## **Code**

```js
export function broadcastBestEffortWithMetrics(
  rooms,
  room,
  message,
  senderSocket = null
) {
  const members = rooms.members(room);

  const result = {
    room,
    memberSnapshotSize: members.length,
    attempted: 0,
    succeeded: 0,
    failed: 0,
    skippedSender: 0,
    failures: []
  };

  for (const socket of members) {
    if (senderSocket && socket === senderSocket) {
      result.skippedSender += 1;
      continue;
    }

    result.attempted += 1;

    try {
      socket.rawSend(message);
      result.succeeded += 1;
    } catch (err) {
      result.failed += 1;
      result.failures.push({
        socketId: socket?.id,
        errorName: err?.name,
        errorMessage: err?.message
      });
    }
  }

  return result;
}
```

## **Example Result**

```js
{
  room: 'lobby',
  memberSnapshotSize: 3,
  attempted: 2,
  succeeded: 1,
  failed: 1,
  skippedSender: 1,
  failures: [
    {
      socketId: 'broken-socket',
      errorName: 'Error',
      errorMessage: 'send failed'
    }
  ]
}
```

## **Warning**

This wrapper intentionally changes built-in behavior.

| Built-In `broadcast()`       | Best-Effort Wrapper               |
| ---------------------------- | --------------------------------- |
| Iterates live set            | Uses snapshot array               |
| Does not catch errors        | Catches per-recipient errors      |
| Throws on first failing send | Continues after failures          |
| Returns `undefined`          | Returns metrics object            |
| Does not record failures     | Records redacted failure metadata |

Use it only when those differences are acceptable.

---

# **11. Metrics for Stale Socket Detection**

## **Purpose**

Find socket references that appear closed, disconnected, or invalid according to application metadata.

`RoomManager` does not know socket liveness. A stale check must be supplied by the caller.

## **Code**

```js
export function findStaleSockets(rooms, isStale) {
  const stale = [];

  for (const room of rooms.allRooms()) {
    for (const socket of rooms.members(room)) {
      if (isStale(socket)) {
        stale.push({
          room,
          socket
        });
      }
    }
  }

  return stale;
}
```

## **Example**

```js
const stale = findStaleSockets(rooms, (socket) => {
  return socket.closed === true || socket.connected === false;
});

console.log(stale.map((entry) => ({
  room: entry.room,
  socketId: entry.socket.id
})));
```

## **Optional Cleanup**

```js
export function pruneStaleSockets(rooms, isStale) {
  let removed = 0;

  for (const room of rooms.allRooms()) {
    for (const socket of rooms.members(room)) {
      if (isStale(socket)) {
        rooms.leave(room, socket);
        removed += 1;
      }
    }
  }

  return removed;
}
```

## **Warning**

Only prune sockets when the liveness predicate is reliable. `RoomManager` itself does not define `closed`, `connected`, or socket health fields.

---

# **12. Broadcast Latency Wrapper**

## **Purpose**

Measure how long a broadcast call takes.

## **Code**

```js
export function timedBroadcast(rooms, room, message, senderSocket = null) {
  const start = process.hrtime.bigint();

  try {
    rooms.broadcast(room, message, senderSocket);
    const end = process.hrtime.bigint();

    return {
      room,
      ok: true,
      durationNs: end - start
    };
  } catch (err) {
    const end = process.hrtime.bigint();

    return {
      room,
      ok: false,
      durationNs: end - start,
      errorName: err?.name,
      errorMessage: err?.message
    };
  }
}
```

## **Example**

```js
const result = timedBroadcast(rooms, 'lobby', 'hello');

console.log({
  room: result.room,
  ok: result.ok,
  durationMs: Number(result.durationNs) / 1_000_000
});
```

## **Runtime Note**

`process.hrtime.bigint()` is Node.js-specific. For browser-like environments, use an environment-appropriate timer such as `performance.now()`.

---

# **13. Room Growth Watchdog**

## **Purpose**

Detect unexpected room growth in long-running processes.

## **Code**

```js
export function createRoomGrowthWatchdog(rooms, options = {}) {
  const {
    maxRooms = 10_000,
    maxTotalMemberships = 100_000,
    onWarning = console.warn
  } = options;

  return function checkRoomGrowth() {
    const metrics = collectRoomMetrics(rooms);

    if (metrics.roomCount > maxRooms) {
      onWarning({
        type: 'room-count-threshold-exceeded',
        roomCount: metrics.roomCount,
        maxRooms
      });
    }

    if (metrics.totalMemberships > maxTotalMemberships) {
      onWarning({
        type: 'membership-threshold-exceeded',
        totalMemberships: metrics.totalMemberships,
        maxTotalMemberships
      });
    }

    return metrics;
  };
}
```

## **Example**

```js
const checkRooms = createRoomGrowthWatchdog(rooms, {
  maxRooms: 5000,
  maxTotalMemberships: 50000
});

// Call from application-owned monitoring loop.
const snapshot = checkRooms();
```

## **Important Boundary**

`RoomManager` does not create timers. The application owns any interval, scheduler, or monitoring loop.

---

# **14. Observability for Direct Rooms**

`RealtimeIO` attempts to join sockets to direct rooms named by `socket.id`. `RoomManager` itself does not treat these specially.

When using direct-room conventions, metrics may include many one-member rooms.

## **Diagnostic Helper**

```js
export function classifyRooms(rooms) {
  const out = {
    empty: [],
    singleMember: [],
    multiMember: []
  };

  for (const room of rooms.allRooms()) {
    const size = rooms.size(room);

    if (size === 0) out.empty.push(room);
    else if (size === 1) out.singleMember.push(room);
    else out.multiMember.push(room);
  }

  return out;
}
```

## **Interpretation**

| Category       | Meaning                                       |
| -------------- | --------------------------------------------- |
| `empty`        | Should normally be empty through public APIs  |
| `singleMember` | May include direct socket rooms               |
| `multiMember`  | Shared rooms such as lobby/project/game rooms |

---

# **15. Logging Guidelines**

## **Log These**

| Field              | Why                                   |
| ------------------ | ------------------------------------- |
| Room name          | Identify affected room                |
| Local member count | Estimate fan-out                      |
| Operation name     | Join, leave, leaveAll, broadcast      |
| Sender socket ID   | Useful for sender-excluded broadcasts |
| Error name/message | Diagnose failures                     |
| Duration           | Detect slow broadcast paths           |

## **Avoid Logging These**

| Field                    | Why                           |
| ------------------------ | ----------------------------- |
| Full socket object       | May contain private metadata  |
| Authentication headers   | Sensitive                     |
| Raw client query strings | May contain tokens            |
| Full message payloads    | May contain private user data |
| Large member arrays      | Noisy and expensive           |

## **Redacted Broadcast Log Example**

```js
function logBroadcastAttempt(rooms, room, senderSocket = null) {
  console.log({
    operation: 'room.broadcast',
    room: String(room),
    localMembers: rooms.size(room),
    senderId: senderSocket?.id ?? null
  });
}
```

---

# **16. Health Snapshot Endpoint Pattern**

## **Purpose**

Expose safe local room health to internal admin tooling.

## **Example**

```js
export function getRoomHealthSnapshot(rooms) {
  const metrics = collectRoomMetrics(rooms);

  return {
    roomCount: metrics.roomCount,
    totalMemberships: metrics.totalMemberships,
    largestRoom: metrics.largestRoom
      ? {
          room: String(metrics.largestRoom.room),
          members: metrics.largestRoom.members
        }
      : null
  };
}
```

## **Example Response**

```js
{
  "roomCount": 42,
  "totalMemberships": 318,
  "largestRoom": {
    "room": "tenant:acme:lobby",
    "members": 97
  }
}
```

## **Security Notes**

| Risk                         | Mitigation                             |
| ---------------------------- | -------------------------------------- |
| Revealing private room names | Redact or hash room names              |
| Exposing user IDs            | Do not include member lists by default |
| Expensive response           | Avoid full dumps for large managers    |
| Public access                | Keep endpoint internal/admin-only      |

---

# **17. Distributed Observability Boundary**

Base `RoomManager` is local-only.

A metric collected from one instance means:

```txt
local process
local manager
local rooms
local sockets
```

It does not mean:

```txt
all processes
all Redis-connected nodes
all namespace instances
all room members globally
```

## **Local vs Cluster Metrics**

| Metric                | Plain `RoomManager` | Redis / Cluster Context |
| --------------------- | ------------------: | ----------------------- |
| `rooms.size(room)`    |         Local count | Not global              |
| `rooms.allRooms()`    |     Local room keys | Not global              |
| `members(room)`       |       Local sockets | Not global              |
| Broadcast relay count |       Not available | Adapter-level metric    |
| Distributed presence  |     Not implemented | Must be separate        |

> Warning
> Do not expose `rooms.size(room)` as a global online-user count in a multi-process deployment.

---

# **18. Instrumentation Checklist**

Before adding instrumentation around `RoomManager`, decide:

| Question                                      | Why                                              |
| --------------------------------------------- | ------------------------------------------------ |
| Is this metric local or cluster-wide?         | Prevent misleading dashboards                    |
| Does this wrapper change iteration semantics? | `members()` snapshots; `broadcast()` does not    |
| Are errors caught or propagated?              | Built-in behavior propagates                     |
| Are room names safe to log?                   | Client-controlled names may leak or pollute logs |
| Are socket objects safe to inspect?           | They may hold private metadata                   |
| Is polling frequency reasonable?              | `allRooms()` and `members()` allocate arrays     |
| Are direct rooms expected?                    | Many single-member rooms may be normal           |
| Is stale detection reliable?                  | Requires external socket health fields           |

---

# **19. Common Observability Mistakes**

| Mistake                                                | Why It Is Wrong                                     | Safer Pattern                         |
| ------------------------------------------------------ | --------------------------------------------------- | ------------------------------------- |
| Treating `size(room)` as global presence               | Base manager is local-only                          | Label as local count                  |
| Logging full socket objects                            | May leak sensitive data                             | Log redacted IDs only                 |
| Polling `members()` every few milliseconds             | Allocates arrays and inspects sockets               | Use lower-frequency snapshots         |
| Assuming broadcast success from method return          | `broadcast()` returns `undefined`                   | Instrument `rawSend()` or use wrapper |
| Catching errors silently                               | Can hide broken sockets                             | Count and report failures             |
| Mutating `rooms.rooms` for metrics                     | Can corrupt state                                   | Use read helpers                      |
| Counting memberships as unique users                   | One socket can be in many rooms                     | Use a `Set` of socket references      |
| Assuming empty rooms never exist after direct mutation | Public APIs delete empties, direct mutation may not | Avoid direct mutation                 |

---

# **20. Recommended Metrics Names**

These names are examples for an application metrics system.

| Metric Name                                       | Type    | Meaning                                       |
| ------------------------------------------------- | ------- | --------------------------------------------- |
| `rawnode_room_manager_rooms_local`                | Gauge   | Local room count                              |
| `rawnode_room_manager_memberships_local`          | Gauge   | Local total memberships                       |
| `rawnode_room_manager_largest_room_members_local` | Gauge   | Largest local room size                       |
| `rawnode_room_manager_join_calls_total`           | Counter | Calls to wrapped `join()`                     |
| `rawnode_room_manager_leave_calls_total`          | Counter | Calls to wrapped `leave()`                    |
| `rawnode_room_manager_leave_all_calls_total`      | Counter | Calls to wrapped `leaveAll()`                 |
| `rawnode_room_manager_broadcast_calls_total`      | Counter | Calls to wrapped `broadcast()`                |
| `rawnode_room_manager_broadcast_failures_total`   | Counter | Failures observed by wrapper                  |
| `rawnode_room_manager_stale_memberships_local`    | Gauge   | Stale memberships found by external predicate |

> Note
> These metric names are not exported by RawNode WebSocket. They are suggested names for application instrumentation.

---

# **21. Minimal Production Instrumentation Example**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

function metric(name, value, labels = {}) {
  console.log({ name, value, labels });
}

function reportRoomMetrics() {
  const snapshot = collectRoomMetrics(rooms);

  metric('rawnode_room_manager_rooms_local', snapshot.roomCount);
  metric('rawnode_room_manager_memberships_local', snapshot.totalMemberships);

  if (snapshot.largestRoom) {
    metric(
      'rawnode_room_manager_largest_room_members_local',
      snapshot.largestRoom.members,
      { room: String(snapshot.largestRoom.room) }
    );
  }
}

function broadcastObserved(room, event, data, senderSocket = null) {
  const message = JSON.stringify([event, data]);

  const start = process.hrtime.bigint();

  try {
    rooms.broadcast(room, message, senderSocket);

    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;

    metric('rawnode_room_manager_broadcast_calls_total', 1, {
      room: String(room),
      ok: 'true'
    });

    metric('rawnode_room_manager_broadcast_duration_ms', durationMs, {
      room: String(room)
    });
  } catch (err) {
    metric('rawnode_room_manager_broadcast_calls_total', 1, {
      room: String(room),
      ok: 'false'
    });

    metric('rawnode_room_manager_broadcast_failures_total', 1, {
      room: String(room),
      error: err?.name ?? 'Error'
    });

    throw err;
  }
}
```

## **Behavior Preserved**

| Behavior                          |                               Preserved? |
| --------------------------------- | ---------------------------------------: |
| Raw message passed to manager     |                                        ✅ |
| Built-in error propagation        |                   ✅ The wrapper rethrows |
| Sender exclusion                  | ✅ Delegated to `RoomManager.broadcast()` |
| Local-only semantics              |                                        ✅ |
| No mutation from metrics snapshot |                                        ✅ |

---

# **22. Final Observability Guidance**

Instrument `RoomManager` from the outside. Use `size()`, `members()`, and `allRooms()` for local state snapshots; wrap `join()`, `leave()`, `leaveAll()`, and `broadcast()` when operation counters are needed; and instrument socket `rawSend()` or custom broadcast wrappers when delivery-level metrics are required.

Keep these boundaries explicit:

```txt
RoomManager tells you:
  local room keys
  local member counts
  local member references
  local raw broadcast attempts only if you instrument them

RoomManager does not tell you:
  global cluster presence
  delivery success
  client receipt
  ack completion
  authorization status
  socket liveness
  Redis relay health
```

Production dashboards should label all base `RoomManager` metrics as **local**, not distributed.

Reply: “Begin Chapter 14” to continue.
