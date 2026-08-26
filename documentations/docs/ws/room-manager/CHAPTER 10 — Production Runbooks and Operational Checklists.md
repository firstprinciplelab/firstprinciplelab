# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 10 — Production Runbooks and Operational Checklists**

## *(Production-Grade, Enterprise-Level Documentation)*

> Note
> Some previously uploaded files may no longer be available through the file-search index. This chapter continues from the already established `RoomManager` source behavior. Re-upload the source bundle if future chapters need fresh file-index validation.

# **1. Chapter Summary**

This chapter provides production runbooks for operating `RoomManager` safely in real deployments. It focuses on operational workflows: onboarding sockets into rooms, cleaning up disconnects, diagnosing stale memberships, handling broadcast failures, choosing between local and Redis-backed room behavior, and reviewing room-related code before release.

`RoomManager` remains a local-only adapter. It stores rooms in `this.rooms = new Map()`, creates `Set` values for room membership, removes empty rooms on `leave()` and `leaveAll()`, and broadcasts by calling `socket.rawSend(message)` on local room members.

---

# **2. Source Anchors**

| File                                   | Relevant Lines | Behavior                                                                                                  |
| -------------------------------------- | -------------: | --------------------------------------------------------------------------------------------------------- |
| `src/ws/skins/events/room-manager.js`  |         `5-63` | Defines `RoomManager`, local room map, join/leave helpers, snapshot helpers, and raw broadcast            |
| `src/ws/skins/events/socket.js`        |        `78-99` | `EventSocket` delegates `join()`, `leave()`, `leaveAll()`, and `to(room).emit()` to the room manager      |
| `src/ws/skins/events/socket.js`        |      `105-131` | `EventSocket.rawSend()` normalizes outbound messages and handles backpressure buffering                   |
| `src/ws/engine/RealtimeIO.js`          |        `36-85` | Each namespace creates a `RoomManager`; namespace `to(room).emit()` broadcasts with `senderSocket = null` |
| `src/ws/engine/RealtimeIO.js`          |      `267-268` | Sockets are joined to a direct room named by `socket.id`                                                  |
| `src/ws/skins/events/redis-adapter.js` |       `20-105` | Redis adapter extends `RoomManager`, broadcasts locally first, and relays through Redis when ready        |

---

# **3. Operational Model**

`RoomManager` should be treated as a synchronous in-memory room index.

```txt
Application / EventSocket / Namespace
        │
        ▼
RoomManager
        │
        ├── rooms: Map
        │     ├── "room:a" -> Set(socket1, socket2)
        │     └── "room:b" -> Set(socket3)
        │
        └── broadcast(room, message, senderSocket)
              └── socket.rawSend(message)
```

Production code should assume:

| Rule                          | Meaning                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------- |
| Room state is local           | A plain `RoomManager` only knows about sockets in the current process                       |
| Membership is reference-based | The exact socket object must be used for `join()`, `leave()`, `has()`, and sender exclusion |
| Broadcast is raw              | The message must already be in the correct shape for the socket/client layer                |
| Cleanup is explicit           | Direct users must call `leaveAll(socket)` when a socket disconnects                         |
| Errors are not isolated       | `broadcast()` does not catch `rawSend()` errors                                             |
| Authorization is external     | Room access must be checked before calling `join()` or `broadcast()`                        |

---

# **4. Runbook: Adding a Socket to a Room**

## **Use This When**

A connected socket should begin receiving room broadcasts.

## **Standard Flow**

```js
function joinRoom(rooms, room, socket) {
  rooms.join(room, socket);
}
```

## **Safer Application Flow**

```js
function assertCanJoin(socket, room) {
  if (typeof room !== 'string') {
    throw new TypeError('room must be a string');
  }

  if (!room.startsWith(`tenant:${socket.tenantId}:`)) {
    throw new Error('socket is not allowed to join this room');
  }
}

function joinRoomChecked(rooms, room, socket) {
  assertCanJoin(socket, room);
  rooms.join(room, socket);
}
```

## **Confirm**

```js
console.log(rooms.has(room, socket)); // true
console.log(rooms.size(room));        // >= 1
```

## **Expected `RoomManager` Behavior**

| Step                  | Behavior                                                  |
| --------------------- | --------------------------------------------------------- |
| Room does not exist   | `join()` creates `new Set()`                              |
| Room exists           | `join()` reuses the existing set                          |
| Socket already joined | `Set.add()` keeps one reference                           |
| Socket shape invalid  | Still added; failure may occur later during `broadcast()` |

## **Operational Warning**

`RoomManager` does not authorize room joins. Never pass untrusted client room names directly into `join()` without application-level checks.

---

# **5. Runbook: Removing a Socket from One Room**

## **Use This When**

A socket intentionally leaves one room but remains connected.

## **Standard Flow**

```js
function leaveRoom(rooms, room, socket) {
  rooms.leave(room, socket);
}
```

## **Confirm**

```js
console.log(rooms.has(room, socket)); // false
```

## **Expected Behavior**

| Case                                         | Result               |
| -------------------------------------------- | -------------------- |
| Room is missing                              | No-op                |
| Socket is not in the room                    | No membership change |
| Socket is removed and room still has members | Room remains         |
| Socket is removed and room becomes empty     | Room key is deleted  |

## **Operational Warning**

`leave(room, socket)` does not disconnect the socket. It only removes one room membership reference.

---

# **6. Runbook: Cleaning Up on Disconnect**

## **Use This When**

A socket closes and must be removed from all local rooms.

## **Direct `RoomManager` Usage**

```js
function onSocketClosed(rooms, socket) {
  rooms.leaveAll(socket);
}
```

## **Event Layer Behavior**

`EventSocket` already wires cleanup to the underlying connection close event:

```js
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
```

## **Confirm Cleanup**

```js
function findSocketRooms(rooms, socket) {
  return rooms.allRooms().filter((room) => rooms.has(room, socket));
}

console.log(findSocketRooms(rooms, socket)); // []
```

## **Expected Behavior**

| Case                               | Result                           |
| ---------------------------------- | -------------------------------- |
| Socket is in no rooms              | No-op                            |
| Socket is in one room              | Removed from that room           |
| Socket is in many rooms            | Removed from every matching room |
| A room becomes empty               | Room is deleted                  |
| Other sockets are in the same room | Room remains                     |

## **Operational Warning**

`leaveAll(socket)` scans every room in the manager. In deployments with very high room counts, use namespace- or tenant-scoped managers to limit scan size.

---

# **7. Runbook: Broadcasting a Server Message to a Room**

## **Use This When**

The server needs to fan out one finalized message to all room members.

## **Standard Flow**

```js
const message = JSON.stringify(['server:notice', {
  text: 'Maintenance starts soon'
}]);

rooms.broadcast('lobby', message);
```

## **Confirm Delivery with Fake Sockets**

```js
const socket = {
  sent: [],
  rawSend(message) {
    this.sent.push(message);
  }
};

rooms.join('lobby', socket);
rooms.broadcast('lobby', JSON.stringify(['notice', { ok: true }]));

console.log(socket.sent.length); // 1
```

## **Expected Behavior**

| Case                     | Result                                   |
| ------------------------ | ---------------------------------------- |
| Room exists              | Calls `rawSend(message)` for each member |
| Room missing             | No-op                                    |
| Member lacks `rawSend()` | Runtime error possible                   |
| `rawSend()` throws       | Error propagates                         |
| Message is not a string  | Forwarded unchanged by `RoomManager`     |

## **Operational Warning**

Serialize once before broadcasting. `RoomManager` does not call `JSON.stringify()`.

---

# **8. Runbook: Broadcasting to Everyone Except Sender**

## **Use This When**

A socket sends a message to other members in the same room.

## **Standard Flow**

```js
const msg = JSON.stringify(['chat:message', {
  from: socket.id,
  text: 'hello'
}]);

rooms.broadcast('lobby', msg, socket);
```

## **EventSocket Flow**

`EventSocket.to(room).emit(event, data)` performs this pattern:

```js
const msg = JSON.stringify([event, data]);
this.rooms.broadcast(room, msg, this);
```

## **Expected Behavior**

| Sender Argument                 | Result                 |
| ------------------------------- | ---------------------- |
| Exact socket object             | That socket is skipped |
| Different object with same `id` | Not skipped            |
| `null`                          | Nobody is skipped      |
| `undefined`                     | Nobody is skipped      |
| `false`                         | Nobody is skipped      |

## **Operational Warning**

Sender exclusion is not authorization. It only controls whether one exact object reference receives the broadcast.

---

# **9. Runbook: Broadcasting to Include Sender**

## **Use This When**

The sender should receive the same room message as everyone else.

## **Standard Flow**

```js
rooms.broadcast('lobby', message);
```

or:

```js
rooms.broadcast('lobby', message, null);
```

## **Namespace Flow**

Namespace-level `to(room).emit()` passes `null` as the sender:

```js
this.rooms.broadcast(room, msg, null);
```

So namespace broadcasts exclude nobody.

## **Confirm**

```js
rooms.join('lobby', sender);
rooms.broadcast('lobby', 'hello', null);

console.log(sender.sent); // ["hello"]
```

---

# **10. Runbook: Handling `rawSend()` Failures**

## **Use This When**

Production delivery should continue even if one socket fails during broadcast.

## **Built-In Behavior**

`RoomManager.broadcast()` does not catch errors:

```js
socket.rawSend(message);
```

A thrown error can stop the loop.

## **Best-Effort Wrapper**

```js
function broadcastBestEffort(rooms, room, message, senderSocket = null) {
  const failures = [];

  for (const socket of rooms.members(room)) {
    if (senderSocket && socket === senderSocket) continue;

    try {
      socket.rawSend(message);
    } catch (err) {
      failures.push({ socket, err });
      rooms.leave(room, socket);
    }
  }

  return failures;
}
```

## **Operational Policy Choices**

| Policy                  | When to Use                                         |
| ----------------------- | --------------------------------------------------- |
| Let errors propagate    | Tests, strict delivery paths, fail-fast systems     |
| Catch and remove socket | Broken local socket should not block others         |
| Catch and log only      | Temporary send failures should not alter membership |
| Catch and disconnect    | Application wants hard cleanup after send failure   |

## **Operational Warning**

A wrapper changes semantics. The built-in method does not remove failed sockets, retry sends, log errors, or continue after a thrown error.

---

# **11. Runbook: Diagnosing Stale Room Members**

## **Symptoms**

| Symptom                                           | Possible Cause                        |
| ------------------------------------------------- | ------------------------------------- |
| Room count grows over time                        | Sockets are not removed on disconnect |
| Broadcast tries to send to closed sockets         | Stale references remain in room sets  |
| Memory usage increases                            | Room sets retain socket references    |
| `members(room)` shows sockets that should be gone | `leaveAll(socket)` was not called     |

## **Inspection Helper**

```js
function dumpRooms(rooms) {
  return rooms.allRooms().map((room) => ({
    room,
    size: rooms.size(room),
    members: rooms.members(room).map((socket) => socket.id ?? '<unknown>')
  }));
}

console.log(dumpRooms(rooms));
```

## **Cleanup Helper**

```js
function pruneWhere(rooms, predicate) {
  for (const room of rooms.allRooms()) {
    for (const socket of rooms.members(room)) {
      if (predicate(socket)) {
        rooms.leave(room, socket);
      }
    }
  }
}
```

Example:

```js
pruneWhere(rooms, (socket) => socket.closed === true);
```

## **Operational Warning**

`RoomManager` does not know whether a socket is open or closed. Any liveness check must come from the socket object or surrounding connection layer.

---

# **12. Runbook: Choosing Local `RoomManager` vs Redis Adapter**

## **Use Plain `RoomManager` When**

| Scenario                        | Fit        |
| ------------------------------- | ---------- |
| Single Node.js process          | ✅ Good fit |
| Unit tests                      | ✅ Good fit |
| Local-only namespace rooms      | ✅ Good fit |
| No cross-node fan-out required  | ✅ Good fit |
| Distributed presence not needed | ✅ Good fit |

## **Use Redis Adapter When**

| Scenario                                        | Fit                                       |
| ----------------------------------------------- | ----------------------------------------- |
| Multiple Node.js processes need broadcast relay | ✅ Redis adapter fit                       |
| Cluster nodes share room broadcast events       | ✅ Redis adapter fit                       |
| Local delivery must still happen immediately    | ✅ Adapter calls `super.broadcast()` first |

## **Do Not Use Either as Distributed Presence**

The Redis adapter relays broadcasts but does not implement distributed room presence. It does not provide a cluster-wide list of all room members.

## **Decision Flow**

```txt
Do broadcasts need to reach sockets in other processes?
│
├─ No
│  └─ Use RoomManager
│
└─ Yes
   └─ Use RedisClusterAdapter or another compatible adapter
      │
      └─ Build separate distributed presence if needed
```

---

# **13. Runbook: Reviewing Room Authorization**

## **Use This When**

Room names come from clients or untrusted input.

## **Review Questions**

| Question                           | Why It Matters                       |
| ---------------------------------- | ------------------------------------ |
| Who can create a room name?        | Prevent unbounded dynamic rooms      |
| Who can join a room?               | Prevent private-room leakage         |
| Who can broadcast to a room?       | Prevent unauthorized fan-out         |
| Is the room tenant-scoped?         | Prevent cross-tenant collision       |
| Is the room a system/direct room?  | Prevent users joining reserved rooms |
| Is the room name length-limited?   | Reduce memory pressure               |
| Are allowed characters restricted? | Keep logs and metrics predictable    |

## **Example Guard**

```js
function canJoinProjectRoom(socket, projectId) {
  return socket.projectIds?.includes(projectId) === true;
}

function joinProjectRoom(rooms, socket, projectId) {
  if (!canJoinProjectRoom(socket, projectId)) {
    throw new Error('not allowed to join project room');
  }

  rooms.join(`project:${projectId}`, socket);
}
```

## **Operational Warning**

`RoomManager` will accept any room key. Security policy must happen before `join()` and before application code calls `broadcast()`.

---

# **14. Runbook: Avoiding Room Name Collisions**

## **Problem**

Using generic room names can accidentally merge unrelated audiences:

```js
rooms.join('lobby', tenantASocket);
rooms.join('lobby', tenantBSocket);
```

## **Preferred Pattern**

```js
rooms.join(`tenant:${tenantId}:lobby`, socket);
rooms.join(`project:${projectId}`, socket);
rooms.join(`user:${socket.id}`, socket);
rooms.join(`game:${gameId}`, socket);
```

## **Namespace Pattern**

When using `RealtimeIO`, each namespace owns its own `RoomManager`:

```txt
/chat namespace
  rooms: "lobby"

/admin namespace
  rooms: "lobby"
```

These are isolated when each namespace has its own manager.

## **Operational Warning**

`RoomManager` has no namespace field. Namespace isolation is provided by the caller creating separate manager instances.

---

# **15. Runbook: Monitoring Room Health**

## **Basic Metrics Collector**

```js
function collectRoomHealth(rooms) {
  const roomNames = rooms.allRooms();

  let totalMembers = 0;
  let largestRoom = null;

  const perRoom = roomNames.map((room) => {
    const size = rooms.size(room);
    totalMembers += size;

    if (!largestRoom || size > largestRoom.size) {
      largestRoom = { room, size };
    }

    return { room, size };
  });

  return {
    roomCount: roomNames.length,
    totalMembers,
    largestRoom,
    perRoom
  };
}
```

## **Metrics to Track**

| Metric                  | Why                                              |
| ----------------------- | ------------------------------------------------ |
| Room count              | Detect unbounded room creation                   |
| Members per room        | Detect unexpectedly large fan-out                |
| Largest room            | Estimate worst-case broadcast cost               |
| Total memberships       | Estimate memory footprint                        |
| Empty room count        | Should normally be `0` through public APIs       |
| Broadcast failure count | Requires wrapper or socket-level instrumentation |

## **Operational Warning**

`allRooms()` and `members()` allocate arrays. Poll metrics at a reasonable interval in large systems.

---

# **16. Release Checklist for Code Using `RoomManager`**

Before shipping room-related code, verify:

| Check                              | Required Outcome                                          |
| ---------------------------------- | --------------------------------------------------------- |
| Room names are stable strings      | No accidental object-key identity bugs                    |
| Client room names are validated    | No arbitrary system-room joins                            |
| Room joins are authorized          | Socket can only join allowed rooms                        |
| Broadcast payloads are finalized   | `RoomManager` is not expected to serialize                |
| Sender behavior is intentional     | Sender included or excluded deliberately                  |
| Disconnect cleanup exists          | `leaveAll(socket)` runs directly or through `EventSocket` |
| `rawSend()` failures have a policy | Either propagate or use wrapper                           |
| Namespace boundaries are clear     | Separate managers where rooms should be isolated          |
| Cross-node assumptions are correct | Plain manager is local-only                               |
| Presence requirements are separate | Distributed presence is not provided                      |

---

# **17. Incident Checklist**

Use this checklist during production incidents involving rooms.

## **17.1 Users Not Receiving Room Messages**

Check:

```js
rooms.has(room, socket)
rooms.size(room)
rooms.allRooms()
```

Likely causes:

| Cause                   | Fix                                                 |
| ----------------------- | --------------------------------------------------- |
| Socket never joined     | Call `join()` after authorization                   |
| Wrong room key          | Use stable string names and consistent prefixes     |
| Wrong namespace manager | Broadcast through the correct namespace             |
| Sender excluded         | Omit sender argument when sender should receive     |
| Cross-node assumption   | Use Redis adapter for multi-process broadcast relay |

---

## **17.2 Unexpected Users Receiving Messages**

Check:

```js
rooms.members(room).map((socket) => socket.id)
```

Likely causes:

| Cause                            | Fix                                                 |
| -------------------------------- | --------------------------------------------------- |
| Room name collision              | Add tenant/project/user prefixes                    |
| Missing authorization            | Validate before `join()`                            |
| Shared manager across namespaces | Use separate managers                               |
| Direct room name exposed         | Protect `socket.id` room joins at application level |

---

## **17.3 Memory Growth**

Check:

```js
const health = collectRoomHealth(rooms);
console.log(health.roomCount, health.totalMembers, health.largestRoom);
```

Likely causes:

| Cause                        | Fix                                |
| ---------------------------- | ---------------------------------- |
| Missing disconnect cleanup   | Call `leaveAll(socket)`            |
| Unbounded dynamic room names | Validate and cap room creation     |
| Direct backing-map mutation  | Use public methods                 |
| Long-lived direct rooms      | Ensure final member removal occurs |

---

## **17.4 Broadcast Throws**

Check:

```js
for (const socket of rooms.members(room)) {
  console.log(socket.id, typeof socket.rawSend);
}
```

Likely causes:

| Cause                                     | Fix                                    |
| ----------------------------------------- | -------------------------------------- |
| Member lacks `rawSend()`                  | Only join valid socket objects         |
| `rawSend()` implementation throws         | Use wrapper or fix socket layer        |
| Backing map was mutated                   | Restore `Set`-based room values        |
| Payload rejected by socket implementation | Send finalized supported payload shape |

---

# **18. Safe Operational Defaults**

For most applications, use these defaults:

| Area                      | Recommended Default                                                         |
| ------------------------- | --------------------------------------------------------------------------- |
| Room key type             | String                                                                      |
| Room naming               | Prefix by tenant/user/project/system purpose                                |
| Join policy               | Validate and authorize before `join()`                                      |
| Disconnect cleanup        | Always call `leaveAll(socket)` unless `EventSocket` path already handles it |
| Broadcast payload         | Serialize once before `broadcast()`                                         |
| Sender inclusion          | Use `socket.to(room).emit()` style when sender should be excluded           |
| Server announcements      | Use namespace/server-level broadcast when sender exclusion is not needed    |
| Error handling            | Decide whether to fail fast or use best-effort wrapper                      |
| Multi-process deployments | Use adapter for relay                                                       |
| Presence                  | Implement separately from room broadcast                                    |

---

# **19. Final Runbook Summary**

`RoomManager` is production-safe when it is treated as a narrow local primitive:

```txt
validated room name
+ authorized socket
+ finalized message
+ explicit cleanup
+ known local/distributed boundary
```

The module should not be used as an authorization system, packet encoder, socket liveness tracker, distributed room registry, or error-isolating broadcast engine. Those responsibilities belong to surrounding application code, `EventSocket`, `RealtimeIO`, `RedisClusterAdapter`, or other dedicated layers.

Reply: “Begin Chapter 11” to continue.
