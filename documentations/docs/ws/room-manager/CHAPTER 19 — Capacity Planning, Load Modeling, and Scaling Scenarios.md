# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 19 — Capacity Planning, Load Modeling, and Scaling Scenarios**

## *(Production-Grade, Enterprise-Level Documentation)*

> Note
> Some previously uploaded source files have expired from the file index. This chapter continues from the established `RoomManager` source behavior documented in Chapters 1–18. Re-upload the source bundle if fresh file-index verification is needed.

# **1. Chapter Summary**

This chapter explains how to reason about `RoomManager` capacity in production: room counts, membership counts, broadcast fan-out, disconnect cleanup cost, memory retention, local-only scaling, namespace partitioning, and adapter-based scaling.

`RoomManager` itself does not enforce capacity limits. It has no maximum room count, no maximum members per room, no rate limiter, no delivery queue, no metrics, no distributed presence, and no built-in backpressure policy. It stores local room state in memory:

```txt
rooms: Map<room, Set<socket>>
```

and broadcasts with a direct loop:

```txt
for each socket in room Set:
  socket.rawSend(message)
```

Capacity planning must therefore happen at the application, namespace, socket, adapter, and deployment layers.

---

# **2. Capacity Model**

A `RoomManager` instance has three primary capacity dimensions.

| Dimension         | Meaning                                      | Source-Backed Behavior                   |
| ----------------- | -------------------------------------------- | ---------------------------------------- |
| Room count        | Number of keys in `this.rooms`               | Grows when `join()` creates new rooms    |
| Membership count  | Total socket references across all room sets | Grows when sockets join rooms            |
| Broadcast fan-out | Number of members in a target room           | `broadcast()` loops over that room’s set |

Useful symbols:

```txt
R = number of local rooms
N = number of members in one target room
M = total local memberships across all rooms
S = number of unique local socket objects
```

These are not tracked as stored counters by `RoomManager`. They can be derived with inspection helpers.

```js
function capacitySnapshot(rooms) {
  const roomNames = rooms.allRooms();

  let totalMemberships = 0;
  let largestRoom = null;

  for (const room of roomNames) {
    const size = rooms.size(room);
    totalMemberships += size;

    if (!largestRoom || size > largestRoom.size) {
      largestRoom = { room, size };
    }
  }

  return {
    roomCount: roomNames.length,
    totalMemberships,
    largestRoom
  };
}
```

---

# **3. Operation Cost Model**

| Operation                                | Approximate Cost | Why                                                  |
| ---------------------------------------- | ---------------: | ---------------------------------------------------- |
| `constructor()`                          |             O(1) | Creates one `Map`                                    |
| `join(room, socket)`                     |     O(1) average | `Map.has()`, optional `Map.set()`, `Set.add()`       |
| `leave(room, socket)`                    |     O(1) average | `Map.has()`, `Set.delete()`, optional `Map.delete()` |
| `leaveAll(socket)`                       |             O(R) | Scans every room in the manager                      |
| `has(room, socket)`                      |     O(1) average | `Map.get()`, `Set.has()`                             |
| `size(room)`                             |     O(1) average | `Map.get()`, `set.size`                              |
| `members(room)`                          |             O(N) | Allocates an array from the room set                 |
| `allRooms()`                             |             O(R) | Allocates an array of map keys                       |
| `broadcast(room, message, senderSocket)` |             O(N) | Calls `rawSend(message)` for each eligible member    |

> Important
> `broadcast()` cost is usually dominated by `socket.rawSend(message)`, not by the loop itself. `RoomManager` does not know whether `rawSend()` writes immediately, buffers, throws, compresses, or triggers backpressure.

---

# **4. Broadcast Fan-Out Planning**

## **4.1 Basic Fan-Out Formula**

For a room with `N` local members:

```txt
broadcast work ≈ N rawSend calls
```

If `senderSocket` is provided and is a member of the room:

```txt
broadcast work ≈ N - 1 rawSend calls
```

If `senderSocket` is `null`, omitted, or not the exact member object:

```txt
broadcast work ≈ N rawSend calls
```

## **4.2 Example**

```js
const localMembers = rooms.size('lobby');

const message = JSON.stringify(['notice', { text: 'hello' }]);

rooms.broadcast('lobby', message);

console.log({
  room: 'lobby',
  expectedLocalFanout: localMembers
});
```

## **4.3 Sender-Excluded Example**

```js
const localMembers = rooms.size('lobby');
const senderIsMember = rooms.has('lobby', senderSocket);

rooms.broadcast('lobby', message, senderSocket);

console.log({
  expectedLocalFanout: senderIsMember
    ? Math.max(0, localMembers - 1)
    : localMembers
});
```

## **4.4 Planning Rule**

Large rooms should be treated as fan-out multipliers.

```txt
1 broadcast to 10,000 local members
=
up to 10,000 rawSend calls
```

The manager does not batch, shard, throttle, or schedule those sends.

---

# **5. Room Count Planning**

Every distinct room key created by `join()` can add a `Set` to the local `Map`.

```js
if (!this.rooms.has(room)) this.rooms.set(room, new Set());
```

## **Room Count Growth Sources**

| Source                      | Example                                      |
| --------------------------- | -------------------------------------------- |
| Direct socket rooms         | `socket:${socket.id}`                        |
| Tenant rooms                | `tenant:${tenantId}:lobby`                   |
| Project rooms               | `project:${projectId}`                       |
| Game/session rooms          | `game:${gameId}`                             |
| Random client-created rooms | `room:${clientRandom}`                       |
| Namespace-local rooms       | Same room name repeated in separate managers |

## **Risk Pattern**

```js
rooms.join(`room:${crypto.randomUUID()}`, socket);
```

This creates one room per call if room names are not reused.

## **Hardening Pattern**

Use bounded, validated room names:

```js
function assertRoomName(room) {
  if (typeof room !== 'string') {
    throw new TypeError('room must be a string');
  }

  if (!/^[a-zA-Z0-9:_-]{1,128}$/.test(room)) {
    throw new Error('invalid room name');
  }

  return room;
}
```

---

# **6. Membership Count Planning**

A socket can join many rooms. `RoomManager` stores one reference per room membership.

```txt
socketA in 1 room  -> 1 membership
socketA in 5 rooms -> 5 memberships
```

## **Example**

```js
rooms.join('lobby', socket);
rooms.join('project:1', socket);
rooms.join('project:2', socket);
rooms.join(`socket:${socket.id}`, socket);

console.log(rooms.size('lobby')); // per-room count
```

Total memberships require aggregation:

```js
function totalMemberships(rooms) {
  let total = 0;

  for (const room of rooms.allRooms()) {
    total += rooms.size(room);
  }

  return total;
}
```

## **Capacity Rule**

Memory growth is closer to:

```txt
number of room memberships
```

than:

```txt
number of unique sockets
```

A single socket in many rooms increases membership count in many sets.

---

# **7. Unique Socket Count vs Membership Count**

`RoomManager` does not maintain a unique socket registry. It stores room memberships.

A socket in multiple rooms appears in multiple sets.

```js
function countUniqueSockets(rooms) {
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
rooms.join('a', socket);
rooms.join('b', socket);
rooms.join('c', socket);

console.log(totalMemberships(rooms)); // 3
console.log(countUniqueSockets(rooms)); // 1
```

## **Planning Difference**

| Metric            | Meaning                            |
| ----------------- | ---------------------------------- |
| Unique sockets    | Number of distinct socket objects  |
| Total memberships | Total room references              |
| Room size         | Members in one specific local room |
| Largest room      | Worst-case local broadcast fan-out |

---

# **8. Disconnect Cleanup Cost**

`leaveAll(socket)` scans every room in the manager:

```js
for (const [room, set] of this.rooms) {
  if (set.has(socket)) {
    set.delete(socket);
    if (set.size === 0) this.rooms.delete(room);
  }
}
```

## **Cost**

```txt
leaveAll(socket) cost ≈ O(R)
```

where `R` is the number of rooms in the manager.

## **Operational Impact**

| Deployment Shape                   | Cleanup Impact                    |
| ---------------------------------- | --------------------------------- |
| Few rooms, many sockets            | Usually manageable                |
| Many rooms, sparse membership      | Cleanup scans many sets           |
| Many disconnects per second        | `leaveAll()` scans can accumulate |
| One global manager for all tenants | Cleanup scans all tenant rooms    |
| One manager per namespace/tenant   | Cleanup scan is scoped            |

## **Mitigation**

Use separate managers for large independent domains:

```js
const tenantManagers = new Map();

function roomsForTenant(tenantId) {
  if (!tenantManagers.has(tenantId)) {
    tenantManagers.set(tenantId, new RoomManager());
  }

  return tenantManagers.get(tenantId);
}
```

This does not change `RoomManager`; it changes how many rooms each instance must scan.

---

# **9. Namespace Partitioning Strategy**

Partitioning with multiple `RoomManager` instances can reduce accidental room collisions and limit cleanup scans.

## **Single Manager**

```txt
globalRooms
  tenant:a:lobby
  tenant:b:lobby
  tenant:c:lobby
  project:1
  project:2
  ...
```

`leaveAll(socket)` scans all rooms.

## **Partitioned Managers**

```txt
tenant:a RoomManager
  lobby
  project:1

tenant:b RoomManager
  lobby
  project:2
```

`leaveAll(socket)` scans only rooms in the selected manager.

## **Template**

```js
class PartitionedRooms {
  constructor() {
    this.partitions = new Map();
  }

  get(partitionKey) {
    if (!this.partitions.has(partitionKey)) {
      this.partitions.set(partitionKey, new RoomManager());
    }

    return this.partitions.get(partitionKey);
  }

  join(partitionKey, room, socket) {
    this.get(partitionKey).join(room, socket);
  }

  leaveAll(partitionKey, socket) {
    this.get(partitionKey).leaveAll(socket);
  }

  broadcast(partitionKey, room, message, senderSocket = null) {
    this.get(partitionKey).broadcast(room, message, senderSocket);
  }
}
```

## **Tradeoff**

| Benefit                           | Cost                                     |
| --------------------------------- | ---------------------------------------- |
| Smaller room maps per manager     | More manager instances                   |
| Reduced cleanup scan scope        | Need correct partition routing           |
| Better tenant/namespace isolation | Metrics must aggregate across partitions |
| Lower collision risk              | More operational bookkeeping             |

---

# **10. Large Room Strategy**

A large room is any room where one broadcast may fan out to many local sockets.

Examples:

```txt
"global"
"tenant:acme:lobby"
"market:prices"
"game:large-session"
```

## **Risks**

| Risk                   | Why                                               |
| ---------------------- | ------------------------------------------------- |
| High CPU per broadcast | One loop over every local member                  |
| Backpressure pressure  | Every recipient receives a send attempt           |
| Failure propagation    | One thrown `rawSend()` can stop the built-in loop |
| Latency spikes         | Large synchronous loops can take longer           |
| No internal throttling | Manager does not schedule sends                   |

## **Application-Level Mitigations**

| Mitigation                          | Pattern                              |
| ----------------------------------- | ------------------------------------ |
| Serialize once                      | Build `message` before broadcast     |
| Avoid unnecessary broadcasts        | Check event relevance before fan-out |
| Use smaller rooms                   | Partition by topic, tenant, or shard |
| Use best-effort wrapper             | Catch per-socket failures if desired |
| Use adapter for multi-process relay | Keep local fan-out per node          |
| Monitor largest room size           | Detect unexpected growth             |

## **Example Guard**

```js
function guardedBroadcast(rooms, room, message, senderSocket = null) {
  const size = rooms.size(room);

  if (size > 50_000) {
    throw new Error('room too large for direct broadcast policy');
  }

  rooms.broadcast(room, message, senderSocket);
}
```

> Note
> The threshold above is an application policy example. `RoomManager` has no built-in size limit.

---

# **11. Broadcast Rate Planning**

`RoomManager` does not rate-limit broadcasts. If application code calls:

```js
rooms.broadcast('lobby', message);
```

1,000 times per second, the manager attempts those broadcasts.

## **Work Estimate**

```txt
rawSend calls per second ≈ broadcastsPerSecond × localRoomMembers
```

Example:

```txt
100 broadcasts/sec × 2,000 local members
=
200,000 rawSend calls/sec
```

## **Rate-Limited Wrapper Example**

```js
class RateLimitedBroadcaster {
  constructor(rooms, options = {}) {
    this.rooms = rooms;
    this.maxPerRoomPerSecond = options.maxPerRoomPerSecond ?? 100;
    this.counts = new Map();
  }

  broadcast(room, message, senderSocket = null) {
    const key = String(room);
    const now = Math.floor(Date.now() / 1000);
    const bucketKey = `${key}:${now}`;

    const count = this.counts.get(bucketKey) ?? 0;

    if (count >= this.maxPerRoomPerSecond) {
      throw new Error('room broadcast rate limit exceeded');
    }

    this.counts.set(bucketKey, count + 1);

    return this.rooms.broadcast(room, message, senderSocket);
  }
}
```

## **Boundary**

This wrapper adds policy. Base `RoomManager` does not track rate, time, or buckets.

---

# **12. Memory Retention Planning**

`RoomManager` stores strong references to sockets in room sets.

```txt
room set -> socket object reference
```

A socket remains reachable as long as at least one room set contains it.

## **Required Cleanup**

```js
rooms.leaveAll(socket);
```

during disconnect cleanup.

## **Memory Risk Patterns**

| Pattern                       | Risk                                     |
| ----------------------------- | ---------------------------------------- |
| Missing disconnect cleanup    | Stale sockets remain referenced          |
| Many direct rooms             | Many room keys and sets                  |
| Unbounded client rooms        | Room map grows unpredictably             |
| Sockets join many rooms       | Membership count grows                   |
| Direct `rooms.rooms` mutation | Empty sets or invalid members can remain |

## **Inspection Helper**

```js
function findSocketRooms(rooms, socket) {
  return rooms.allRooms().filter((room) => rooms.has(room, socket));
}
```

## **Cleanup Assertion**

```js
function assertSocketCleanedUp(rooms, socket) {
  const stillJoined = findSocketRooms(rooms, socket);

  if (stillJoined.length > 0) {
    throw new Error(`socket still joined to ${stillJoined.length} rooms`);
  }
}
```

---

# **13. Local-Only Scaling**

A plain `RoomManager` instance scales only within the process and instance that owns it.

```txt
Process A
  RoomManager
    lobby -> socketA, socketB

Process B
  RoomManager
    lobby -> socketC
```

A broadcast in Process A reaches only Process A members.

```js
rooms.broadcast('lobby', message);
```

## **Implication**

| Requirement                      |          Plain `RoomManager` Fit? |
| -------------------------------- | --------------------------------: |
| Single-process local rooms       |                             ✅ Yes |
| Per-namespace local fan-out      |                             ✅ Yes |
| Multi-process room broadcast     |                   ❌ Needs adapter |
| Cluster-wide room member count   |         ❌ Needs separate presence |
| Cross-node direct socket routing | ❌ Needs additional infrastructure |

---

# **14. Adapter-Based Scaling**

An adapter can extend `RoomManager` and preserve local delivery while adding relay behavior.

## **Compatible Pattern**

```js
class ClusterAdapter extends RoomManager {
  constructor(relay, nodeId) {
    super();

    this.relay = relay;
    this.nodeId = nodeId;
  }

  broadcast(room, message, senderSocket = null) {
    super.broadcast(room, message, senderSocket);

    this.relay.publish({
      type: 'room:broadcast',
      nodeId: this.nodeId,
      room,
      message
    });
  }

  receiveRemote(packet) {
    if (packet.nodeId === this.nodeId) return;

    super.broadcast(packet.room, packet.message, null);
  }
}
```

## **Scaling Semantics**

| Step                             | Behavior                                              |
| -------------------------------- | ----------------------------------------------------- |
| Local broadcast                  | Uses base `super.broadcast()`                         |
| Relay publish                    | Adapter-defined                                       |
| Remote receive                   | Calls `super.broadcast()` on receiving node           |
| Distributed presence             | Still not provided by base behavior                   |
| Sender exclusion on remote nodes | Usually `null`, unless sender object is known locally |

---

# **15. Capacity Threshold Examples**

The following thresholds are examples for application policy. They are not built into `RoomManager`.

```js
const CAPACITY_POLICY = {
  maxRoomsPerManager: 10_000,
  maxMembersPerRoom: 25_000,
  maxMembershipsPerManager: 100_000,
  maxBroadcastsPerRoomPerSecond: 100
};
```

## **Policy Enforcement Example**

```js
function enforceCapacityBeforeJoin(rooms, room) {
  const existingRooms = rooms.allRooms();

  if (!rooms.size(room) && existingRooms.length >= CAPACITY_POLICY.maxRoomsPerManager) {
    throw new Error('room capacity exceeded');
  }
}

function enforceCapacityBeforeBroadcast(rooms, room) {
  if (rooms.size(room) > CAPACITY_POLICY.maxMembersPerRoom) {
    throw new Error('room fan-out exceeds capacity policy');
  }
}
```

## **Important Correction**

This condition:

```js
!rooms.size(room)
```

does not perfectly distinguish missing room from empty existing room if the backing map was directly mutated. Through public methods, empty rooms are normally deleted, so it is usually sufficient. For exact detection, inspect `rooms.rooms.has(room)` only if direct backing-state access is acceptable in your policy layer.

---

# **16. Capacity Dashboard Snapshot**

## **Code**

```js
function capacityDashboard(rooms) {
  const roomNames = rooms.allRooms();

  let totalMemberships = 0;
  let largestRoom = { room: null, size: 0 };

  for (const room of roomNames) {
    const size = rooms.size(room);
    totalMemberships += size;

    if (size > largestRoom.size) {
      largestRoom = { room, size };
    }
  }

  return {
    local: true,
    roomCount: roomNames.length,
    totalMemberships,
    largestRoom,
    averageMembersPerRoom: roomNames.length === 0
      ? 0
      : totalMemberships / roomNames.length
  };
}
```

## **Example Output**

```js
{
  local: true,
  roomCount: 120,
  totalMemberships: 8400,
  largestRoom: {
    room: 'tenant:acme:lobby',
    size: 2100
  },
  averageMembersPerRoom: 70
}
```

## **Dashboard Labels**

Always label these as local:

```txt
local room count
local memberships
local largest room
local fan-out
```

Do not label them as global cluster metrics unless an external aggregator provides that guarantee.

---

# **17. Load Testing Template**

## **Purpose**

Estimate local fan-out cost using fake sockets.

## **Code**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

function fakeSocket(id) {
  return {
    id,
    sent: 0,
    rawSend() {
      this.sent += 1;
    }
  };
}

function loadTestRoomBroadcast(memberCount, broadcastCount) {
  const rooms = new RoomManager();

  for (let i = 0; i < memberCount; i += 1) {
    rooms.join('load:test', fakeSocket(`s${i}`));
  }

  const message = JSON.stringify(['load:test', { ok: true }]);

  const start = process.hrtime.bigint();

  for (let i = 0; i < broadcastCount; i += 1) {
    rooms.broadcast('load:test', message);
  }

  const end = process.hrtime.bigint();

  return {
    memberCount,
    broadcastCount,
    attemptedRawSends: memberCount * broadcastCount,
    durationMs: Number(end - start) / 1_000_000
  };
}

console.log(loadTestRoomBroadcast(10_000, 100));
```

## **Interpretation**

This measures the manager loop plus fake `rawSend()` cost. It does not measure real network writes, socket buffering, compression, TLS, kernel behavior, client latency, or backpressure.

---

# **18. Scenario: Single Tenant Chat**

## **Shape**

```txt
Rooms:
  lobby
  topic:general
  topic:support
  socket:<id>
```

## **Recommended Manager Layout**

```js
const rooms = new RoomManager();
```

## **Capacity Notes**

| Concern      | Guidance                         |
| ------------ | -------------------------------- |
| Room names   | Use stable string prefixes       |
| Direct rooms | Use `socket:<id>`                |
| Cleanup      | `leaveAll(socket)` on disconnect |
| Broadcast    | Serialize once per event         |
| Metrics      | Monitor largest topic room       |

This is a good fit for plain `RoomManager` if the app runs in one process or if cross-process relay is not required.

---

# **19. Scenario: Multi-Tenant Realtime App**

## **Shape**

```txt
tenant:acme:lobby
tenant:acme:project:p1
tenant:beta:lobby
tenant:beta:project:p8
```

## **Option A — One Manager with Prefixed Rooms**

```js
rooms.join(`tenant:${tenantId}:lobby`, socket);
```

Good when total room count is moderate.

## **Option B — One Manager Per Tenant**

```js
const rooms = roomsForTenant(tenantId);

rooms.join('lobby', socket);
```

Better when each tenant has many rooms or cleanup scans should be scoped.

## **Tradeoff**

| Strategy                  | Pros                | Cons                                          |
| ------------------------- | ------------------- | --------------------------------------------- |
| One manager with prefixes | Simpler global view | Larger `leaveAll()` scan                      |
| Per-tenant managers       | Better isolation    | Requires tenant routing and aggregate metrics |

---

# **20. Scenario: High-Fan-Out Notification Room**

## **Shape**

```txt
room: global:announcements
members: many local sockets
broadcasts: occasional
```

## **Capacity Guidance**

This can be acceptable when broadcasts are infrequent.

Use:

```js
const message = JSON.stringify(['announcement', data]);
rooms.broadcast('global:announcements', message);
```

Monitor:

```js
rooms.size('global:announcements')
```

## **Risk**

If broadcasts become frequent, raw send volume grows quickly:

```txt
members × broadcasts/sec
```

## **Mitigation**

Partition by audience:

```txt
announcement:tenant:acme
announcement:tenant:beta
announcement:region:us-west
```

---

# **21. Scenario: High-Frequency Topic Updates**

## **Shape**

```txt
topic:prices:AAPL
topic:prices:MSFT
topic:prices:BTC
```

## **Capacity Guidance**

High-frequency topics should keep fan-out as targeted as possible.

```js
rooms.join(`topic:prices:${symbol}`, socket);

rooms.broadcast(
  `topic:prices:${symbol}`,
  JSON.stringify(['price:update', data])
);
```

Avoid broadcasting every update to a broad room and filtering on the client.

## **Reason**

`RoomManager` does not inspect message content. If a socket is in the room, it receives the raw send attempt.

---

# **22. Scenario: Game or Session Rooms**

## **Shape**

```txt
game:<gameId>
match:<matchId>
```

## **Capacity Guidance**

Game/session rooms usually fit well because rooms are bounded by participant count.

Recommended cleanup:

```js
function leaveGame(rooms, gameId, socket) {
  rooms.leave(`game:${gameId}`, socket);
}

function disconnect(socket) {
  rooms.leaveAll(socket);
}
```

## **Risk**

If game IDs are client-generated without validation, room count can grow unexpectedly.

Validate:

```js
if (!/^[a-zA-Z0-9_-]{1,64}$/.test(gameId)) {
  throw new Error('invalid game id');
}
```

---

# **23. Scaling Checklist**

Before scaling a deployment, answer these questions:

| Question                                 | Why                                   |
| ---------------------------------------- | ------------------------------------- |
| What is the largest local room?          | Determines worst-case fan-out         |
| What is total membership count?          | Estimates memory and cleanup pressure |
| How many rooms exist per manager?        | Determines `leaveAll()` scan cost     |
| Are room names bounded and validated?    | Prevents unbounded map growth         |
| Are namespaces/tenants partitioned?      | Reduces collisions and scan scope     |
| Is broadcast frequency measured?         | Estimates rawSend rate                |
| Are send failures handled?               | Built-in broadcast propagates errors  |
| Is backpressure handled by socket layer? | Manager does not manage it            |
| Is the deployment multi-process?         | Plain manager is local-only           |
| Is distributed presence required?        | Must be separate from base manager    |

---

# **24. Capacity Planning Summary**

`RoomManager` capacity is governed by simple local collection behavior:

```txt
room count       -> Map size
membership count -> sum of Set sizes
broadcast cost   -> target Set size
cleanup cost     -> number of rooms scanned by leaveAll()
```

The module does not enforce quotas, throttle sends, distribute state, catch errors, or manage socket backpressure. Production scaling should therefore combine:

```txt
validated room names
bounded room creation
explicit disconnect cleanup
room/tenant/namespace partitioning
local metrics
adapter-based relay when needed
separate distributed presence when needed
```

`RoomManager` remains the local primitive. Capacity policy belongs outside it.

Reply: “Begin Chapter 20” to continue.
