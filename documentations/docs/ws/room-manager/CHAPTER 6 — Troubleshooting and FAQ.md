# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 6 — Troubleshooting and FAQ**

## *(Production-Grade, Enterprise-Level Documentation)*

# **1. Chapter Summary**

This chapter documents practical failure modes for `RoomManager`: missing room broadcasts, sender exclusion surprises, stale socket references, object-identity mismatches, non-socket room members, local-only behavior, and integration confusion with `EventSocket`, `RealtimeIO`, and `RedisClusterAdapter`. The core rule remains: `RoomManager` stores local room membership in `Map<room, Set<socket>>` and broadcasts by calling `socket.rawSend(message)` on members. It does not serialize packets, catch send failures, validate room names, enforce authorization, or coordinate distributed presence. 

---

# **2. Troubleshooting Matrix**

| Symptom                                                           | Likely cause                                                                                              | How to confirm                                                                              | Fix                                                                                 |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `broadcast()` sends nothing                                       | The room does not exist                                                                                   | `rooms.size(room)` returns `0`; `rooms.allRooms()` does not include the room                | Call `rooms.join(room, socket)` before broadcasting                                 |
| `broadcast()` sends nothing, but the room name “looks right”      | Room key identity mismatch                                                                                | Check whether the room key is an object, not a stable string                                | Use stable string room names like `"lobby"` or `"user:abc"`                         |
| A socket does not receive a room broadcast                        | The socket was never joined to that exact room                                                            | `rooms.has(room, socket)` returns `false`                                                   | Join the same socket object reference with `rooms.join(room, socket)`               |
| A socket with the same `id` does not match membership             | Membership is object-reference based, not ID-based                                                        | `rooms.has(room, originalSocket)` is `true`, but `rooms.has(room, clonedSocket)` is `false` | Keep and reuse the same socket object reference                                     |
| Sender does not receive `socket.to(room).emit(...)`               | `EventSocket.to(room).emit()` passes the sending socket as `senderSocket`                                 | Room contains the sender, but only other members receive the message                        | Use namespace/server-level broadcast when the sender should receive it too          |
| Server-originated namespace broadcast reaches the sender          | Namespace `to(room).emit()` passes `senderSocket = null`                                                  | Inspect `RealtimeIO` namespace `to(room)` behavior                                          | This is expected; namespace broadcasts exclude nobody                               |
| Runtime error: `socket.rawSend is not a function`                 | A non-socket object was added to the room                                                                 | Inspect `rooms.members(room)` for objects without `rawSend`                                 | Only join `EventSocket` instances or socket-like objects with `rawSend(message)`    |
| Broadcast stops after one socket throws                           | `broadcast()` does not catch `rawSend()` errors                                                           | Wrap call in `try/catch` and observe thrown error                                           | Use a safe wrapper around `rooms.members(room)` if best-effort delivery is required |
| Closed sockets remain in rooms                                    | Direct `RoomManager` usage did not call `leaveAll(socket)` on disconnect                                  | `rooms.members(room)` still includes a stale socket reference                               | Call `rooms.leaveAll(socket)` during disconnect cleanup                             |
| Empty room still exists                                           | The room still has members, or backing state was mutated directly                                         | `rooms.size(room)` is greater than `0`, or `rooms.rooms` was manually changed               | Use `leave()` / `leaveAll()` instead of direct `rooms.rooms` mutation               |
| `members(room)` array was cleared, but room still has members     | `members()` returns a snapshot array                                                                      | `rooms.size(room)` is unchanged after mutating the returned array                           | Use `leave()` or `leaveAll()` to mutate membership                                  |
| `allRooms()` array was modified, but manager state did not change | `allRooms()` returns a snapshot array                                                                     | Calling `rooms.allRooms()` again returns the original registry state                        | Mutate rooms through `join()`, `leave()`, or `leaveAll()`                           |
| Broadcast reaches only one Node.js process                        | Base `RoomManager` is local-only                                                                          | Another process has its own separate `RoomManager`                                          | Use `RedisClusterAdapter` for broadcast relay if cross-node broadcast is required   |
| Distributed presence is missing                                   | Distributed presence is not implemented by `RoomManager` or the Redis adapter                             | Redis broadcast may relay messages, but there is no cluster-wide membership table           | Build presence separately or document local-only presence                           |
| Ack callback does not fire for room broadcast                     | `RoomManager` does not implement acknowledgements, and `EventSocket.to(room).emit()` uses `[event, data]` | Packet has no ack ID                                                                        | Use direct `EventSocket.emit(event, data, callback)` for ack-capable direct emits   |
| Event handler does not fire on client                             | Message may not be a valid event packet for the client layer                                              | Log the raw `message` passed to `broadcast()`                                               | Pass finalized event packets such as `JSON.stringify([event, data])`                |
| Reserved event was broadcast anyway                               | `RoomManager` does not inspect event names                                                                | Packet is forwarded as raw message                                                          | Enforce reserved-event policy before calling `broadcast()`                          |
| Room count grows over time                                        | Stale sockets or unbounded dynamic room names                                                             | Monitor `rooms.allRooms().length` and per-room `size()`                                     | Validate room names and ensure disconnect cleanup                                   |
| `leave(room, socket)` appears to do nothing                       | Wrong socket object reference was passed                                                                  | `rooms.has(room, socket)` was already `false` before leaving                                | Pass the exact object reference originally joined                                   |
| `leaveAll(socket)` is slow in large deployments                   | It scans every room in the manager                                                                        | Many rooms exist in `rooms.allRooms()`                                                      | Scope managers by namespace/tenant or reduce room cardinality                       |

---

# **3. Troubleshooting Detail — Broadcast Does Nothing**

## **Confirmed Behavior**

```js
broadcast(room, message, senderSocket = null) {
  const set = this.rooms.get(room);
  if (!set) return;

  for (const socket of set) {
    if (senderSocket && socket === senderSocket) continue;
    socket.rawSend(message);
  }
}
```

If the room does not exist, `broadcast()` returns immediately. It does not throw, create the room, log, or emit an event. 

## **Confirm**

```js
console.log(rooms.size('lobby'));    // 0
console.log(rooms.allRooms());       // []
```

## **Fix**

```js
rooms.join('lobby', socket);
rooms.broadcast('lobby', JSON.stringify(['notice', { text: 'hello' }]));
```

---

# **4. Troubleshooting Detail — Sender Does Not Receive the Message**

`RoomManager.broadcast()` can exclude a sender when the third argument is provided:

```js
if (senderSocket && socket === senderSocket) continue;
```

`EventSocket.to(room).emit(event, data)` uses that path:

```js
const msg = JSON.stringify([event, data]);
this.rooms.broadcast(room, msg, this);
```

So this pattern sends to everyone else in the room, not the sender. 

## **Confirm**

```js
console.log(rooms.has('lobby', sender)); // true
rooms.broadcast('lobby', msg, sender);   // sender skipped
```

## **Fix: Include the Sender**

Call `broadcast()` without `senderSocket`:

```js
rooms.broadcast('lobby', msg);
```

Or use a namespace-level broadcast in `RealtimeIO`, where namespace `to(room).emit()` passes `null` as the sender and therefore excludes nobody. 

---

# **5. Troubleshooting Detail — `rawSend` Failure**

`RoomManager` assumes each member supports:

```js
socket.rawSend(message)
```

It does not validate this when joining:

```js
this.rooms.get(room).add(socket);
```

That means invalid objects can be stored without error, but `broadcast()` can fail later.

## **Bad Example**

```js
rooms.join('lobby', { id: 'not-a-socket' });

rooms.broadcast('lobby', 'hello');
// TypeError at runtime: rawSend is missing
```

## **Fix**

Use socket-like objects:

```js
rooms.join('lobby', {
  id: 'socket-1',
  rawSend(message) {
    // write or buffer the message
  }
});
```

When used through RawNode’s event layer, the stored object is normally an `EventSocket`, and `EventSocket` implements `rawSend(message)`. 

---

# **6. Troubleshooting Detail — Broadcast Error Stops Later Sends**

`broadcast()` has no internal `try/catch`.

```js
socket.rawSend(message);
```

If one socket throws, the exception propagates to the caller. Later sockets in the room may not receive the message.

## **Confirm**

```js
const broken = {
  rawSend() {
    throw new Error('send failed');
  }
};

const healthy = {
  rawSend(message) {
    console.log('healthy received:', message);
  }
};

rooms.join('lobby', broken);
rooms.join('lobby', healthy);

rooms.broadcast('lobby', 'hello'); // throws
```

## **Fix**

Use a wrapper when best-effort delivery is required:

```js
function safeBroadcast(rooms, room, message, senderSocket = null) {
  for (const socket of rooms.members(room)) {
    if (senderSocket && socket === senderSocket) continue;

    try {
      socket.rawSend(message);
    } catch {
      rooms.leave(room, socket);
    }
  }
}
```

> Warning
> This wrapper changes behavior. The built-in `broadcast()` does not catch, remove, retry, or log failed sends.

---

# **7. Troubleshooting Detail — Stale Socket References**

`RoomManager` stores strong references in room sets. It does not know when a socket has closed unless caller code removes it.

When using `RoomManager` directly, cleanup should call:

```js
rooms.leaveAll(socket);
```

`EventSocket` wires this into its underlying connection close event:

```js
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
```

So automatic room cleanup exists when the `EventSocket` integration path is used, but not when direct users store arbitrary socket-like objects. 

## **Confirm**

```js
for (const room of rooms.allRooms()) {
  console.log(room, rooms.members(room).map((s) => s.id));
}
```

## **Fix**

```js
function onSocketClosed(socket) {
  rooms.leaveAll(socket);
}
```

---

# **8. Troubleshooting Detail — Namespace Mismatch**

`RoomManager` itself has no namespace field. Namespace isolation is achieved because `RealtimeIO` creates a separate room manager per namespace:

```js
this.rooms = new RoomManager();
this.sockets = new Map();
```

A room named `"lobby"` in one namespace manager is separate from `"lobby"` in another namespace manager. 

## **Confirm**

```js
console.log(rootNamespace.rooms.allRooms());
console.log(chatNamespace.rooms.allRooms());
```

## **Fix**

Broadcast through the correct namespace:

```js
io.of('/chat').to('lobby').emit('notice', { text: 'hello chat' });
```

For the default namespace:

```js
io.to('lobby').emit('notice', { text: 'hello default namespace' });
```

---

# **9. Troubleshooting Detail — Cross-Node Broadcast Assumptions**

Base `RoomManager` is local-only. It does not publish to Redis and does not track distributed presence.

`RedisClusterAdapter` extends `RoomManager` and overrides `broadcast()` to perform local broadcast first, then publish to Redis when ready. The adapter source describes itself as broadcast-only and explicitly does not implement distributed room presence. 

## **Confirm**

```js
console.log(rooms.constructor.name); // "RoomManager" or "RedisClusterAdapter"
```

If it is plain `RoomManager`, cross-node relay is not active.

## **Fix**

Use the Redis adapter only when the deployment requires broadcast relay across processes.

> Warning
> Redis relay does not make `RoomManager` a distributed presence store. Presence must be designed separately if needed.

---

# **10. Troubleshooting Detail — Ack Callback Does Not Fire**

`RoomManager` does not implement acknowledgements.

It forwards raw messages:

```js
socket.rawSend(message);
```

`EventSocket.to(room).emit(event, data)` builds:

```js
JSON.stringify([event, data])
```

and does not include an ack ID in that path. 

By contrast, direct `EventSocket.emit(event, data, callback)` uses the socket ack machinery and creates a packet with an ack ID. That behavior belongs to `EventSocket`, not `RoomManager`. 

## **Fix**

Use direct emits for ack flows:

```js
socket.emit('question', { text: 'ready?' }, (reply) => {
  console.log('ack reply:', reply);
});
```

Use room broadcasts for fan-out messages that do not require per-recipient acknowledgement.

---

# **11. Troubleshooting Detail — Room Name Collisions**

`RoomManager` accepts the `room` value as a `Map` key. It does not validate, prefix, or scope room names.

## **Risky**

```js
rooms.join('lobby', tenantASocket);
rooms.join('lobby', tenantBSocket);
```

Both tenants share the same room if they use the same manager.

## **Fix**

Use explicit prefixes:

```js
rooms.join(`tenant:${tenantId}:lobby`, socket);
rooms.join(`project:${projectId}`, socket);
rooms.join(`user:${socket.id}`, socket);
```

For namespace isolation, use separate namespace managers as `RealtimeIO` does internally. 

---

# **12. Debugging Helpers**

## **12.1 Print All Rooms and Member Counts**

```js
function printRoomSummary(rooms) {
  for (const room of rooms.allRooms()) {
    console.log(room, rooms.size(room));
  }
}
```

## **12.2 Print Members of One Room**

```js
function printMembers(rooms, room) {
  console.log(
    rooms.members(room).map((socket) => socket.id ?? '<no id>')
  );
}
```

## **12.3 Assert Socket Shape Before Joining**

```js
function joinChecked(rooms, room, socket) {
  if (!socket || typeof socket.rawSend !== 'function') {
    throw new TypeError('room member must provide rawSend(message)');
  }

  rooms.join(room, socket);
}
```

## **12.4 Verify Sender Exclusion**

```js
function debugBroadcast(rooms, room, senderSocket = null) {
  for (const socket of rooms.members(room)) {
    console.log({
      id: socket.id,
      willReceive: !(senderSocket && socket === senderSocket)
    });
  }
}
```

---

# **13. Common Anti-Patterns**

## **13.1 Mutating `rooms.rooms` Directly**

Avoid:

```js
rooms.rooms.set('lobby', []);
```

The public methods expect room values to be `Set` instances.

Use:

```js
rooms.join('lobby', socket);
```

---

## **13.2 Joining New Objects with the Same ID**

Avoid:

```js
rooms.join('lobby', { id: 'abc', rawSend() {} });
rooms.leave('lobby', { id: 'abc', rawSend() {} }); // does not remove original
```

Use the original object reference:

```js
const socket = { id: 'abc', rawSend() {} };

rooms.join('lobby', socket);
rooms.leave('lobby', socket);
```

---

## **13.3 Treating `RoomManager` as a Packet Encoder**

Avoid:

```js
rooms.broadcast('lobby', ['chat', { text: 'hello' }]);
```

Unless every member’s `rawSend()` expects arrays, this is usually wrong. `RoomManager` forwards the value unchanged.

Prefer:

```js
rooms.broadcast('lobby', JSON.stringify(['chat', { text: 'hello' }]));
```

Or use `EventSocket.to(room).emit(...)` / namespace `to(room).emit(...)` when operating at the event layer. 

---

## **13.4 Assuming Room Broadcasts Are Distributed**

Avoid:

```js
const rooms = new RoomManager();
rooms.broadcast('lobby', msg); // local only
```

Use an adapter when cross-node relay is required:

```js
// RedisClusterAdapter extends RoomManager and overrides broadcast()
```

The Redis adapter relays broadcasts, but it still does not implement distributed presence. 

---

# **14. FAQ**

## **Q1. What does `RoomManager` export?**

It exports one class:

```js
export class RoomManager
```

There is no default export and no additional helper export in this module. 

---

## **Q2. Does `RoomManager` create WebSocket connections?**

No. It does not open sockets, register upgrade listeners, parse frames, or create `WebSocketConnection` instances. It only stores room membership and calls `socket.rawSend(message)` during broadcast.

---

## **Q3. Does `RoomManager` require room names to be strings?**

No. The implementation uses the `room` argument directly as a JavaScript `Map` key. Strings are recommended for predictable application behavior, but the module does not enforce string-only room keys. 

---

## **Q4. Is `join(room, socket)` idempotent?**

Yes, for the same socket object reference. Each room stores members in a `Set`, so adding the same object reference more than once keeps only one entry.

```js
rooms.join('lobby', socket);
rooms.join('lobby', socket);

console.log(rooms.size('lobby')); // 1
```

---

## **Q5. Does `join()` return `this`?**

No. `RoomManager.join()` does not return anything, so its return value is `undefined`.

At the higher layer, `EventSocket.join(room)` delegates to `this.rooms.join(room, this)` and then returns the `EventSocket` instance. That chainability belongs to `EventSocket`, not `RoomManager`. 

---

## **Q6. Does `leave(room, socket)` delete empty rooms?**

Yes. After removing the socket, `leave()` checks `set.size === 0` and deletes the room key when the room is empty. 

---

## **Q7. Does `leaveAll(socket)` disconnect the socket?**

No. It only removes the socket reference from every room set. It does not call `socket.close()`, `socket.disconnect()`, `socket.terminate()`, or any connection method.

---

## **Q8. Does `broadcast(room, message)` serialize the message?**

No. The message is passed to `rawSend()` unchanged:

```js
socket.rawSend(message);
```

If the event layer expects JSON packets, the caller must provide a JSON string such as:

```js
JSON.stringify(['event:name', data])
```

---

## **Q9. Does `broadcast()` catch errors from `rawSend()`?**

No. `broadcast()` has no `try/catch`. If a socket’s `rawSend()` throws, the error propagates to the caller.

---

## **Q10. How does sender exclusion work?**

Sender exclusion is object-reference based:

```js
if (senderSocket && socket === senderSocket) continue;
```

It does not compare `socket.id`, room name, user ID, or metadata. 

---

## **Q11. Does `members(room)` return the live `Set`?**

No. It returns an array snapshot:

```js
return set ? Array.from(set) : [];
```

Mutating the returned array does not mutate the room set. 

---

## **Q12. Does `allRooms()` return a live iterator?**

No. It returns an array snapshot:

```js
return Array.from(this.rooms.keys());
```

Mutating the returned array does not mutate the manager.

---

## **Q13. Does `RoomManager` implement acknowledgements?**

No. Ack handling belongs to `EventSocket`. `RoomManager` does not track ack IDs, callbacks, `__ack__` packets, or responses. 

---

## **Q14. Does `RoomManager` enforce reserved event rules?**

No. It does not inspect event names. If the caller passes a packet for a reserved event, `RoomManager` forwards it as a raw message.

Reserved inbound/outbound event plumbing belongs to `EventSocket` and `RealtimeIO` plugin paths.  

---

## **Q15. Does `RoomManager` manage backpressure?**

No. Backpressure belongs to the socket’s `rawSend()` implementation and the underlying connection.

For `EventSocket`, `rawSend()` can enqueue messages and disconnect with close code `1013` and reason `"Backpressure overflow"` if its buffer cap is exceeded. 

---

## **Q16. Is `RoomManager` distributed across Node.js processes?**

No. Base `RoomManager` is local-only. `RedisClusterAdapter` extends it for broadcast relay, but even that adapter is broadcast-only and does not implement distributed room presence. 

---

## **Q17. Can I use `RoomManager` in tests without real sockets?**

Yes. Use fake socket objects that implement `rawSend(message)`.

```js
const socket = {
  sent: [],
  rawSend(message) {
    this.sent.push(message);
  }
};
```

This works because `RoomManager` only calls `rawSend()` during broadcast.

---

## **Q18. Does `RoomManager` emit events when a socket joins or leaves?**

No. It does not extend `EventEmitter` and emits no events. Join, leave, and broadcast operations are silent unless the socket’s `rawSend()` or external wrapper code performs logging.

---

# **15. Troubleshooting Checklist**

Before debugging adjacent modules, verify the local room manager basics:

| Check                                | Code                                                   |
| ------------------------------------ | ------------------------------------------------------ |
| Room exists                          | `rooms.size(room) > 0`                                 |
| Socket is in room                    | `rooms.has(room, socket)`                              |
| Socket has `rawSend()`               | `typeof socket.rawSend === 'function'`                 |
| Sender is not excluded accidentally  | `senderSocket === null` or `senderSocket !== socket`   |
| Message is already encoded correctly | `typeof message === 'string'` for JSON event clients   |
| Stale sockets were cleaned up        | `rooms.leaveAll(socket)` on disconnect                 |
| Correct namespace manager is used    | Inspect `socket.nsp` or namespace object               |
| Cross-node behavior is not assumed   | Confirm whether using base `RoomManager` or an adapter |

---

# **16. Chapter Summary**

Most `RoomManager` issues come from a small set of facts: rooms are local `Map` keys, members are exact object references, broadcast is a raw synchronous loop, sender exclusion uses `socket === senderSocket`, and cleanup only occurs when `leave()` or `leaveAll()` is called. The module does not serialize packets, validate room names, authorize membership, catch send errors, implement acknowledgements, enforce reserved events, manage backpressure, or provide distributed presence. Those responsibilities belong to surrounding RawNode WebSocket layers or application code. 

Reply: “Begin Chapter 7” to continue.
