# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 17 — Copy/Paste Integration Templates and Safe Usage Patterns**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Source Availability Note**

Some previously uploaded files have expired in the file-search layer. This chapter continues from the established `redis-adapter.js` contract in this documentation set. Re-upload the source files if you want this chapter re-verified against fresh attachments.

---

## **2. Chapter Summary**

This chapter provides copy/paste-ready integration templates for using `RedisClusterAdapter` safely in application code. These templates do not add new module APIs. They wrap the confirmed adapter contract:

```txt
RedisClusterAdapter
├─ extends RoomManager
├─ stores local room membership only
├─ broadcasts locally first
├─ publishes to Redis only when _ready === true
├─ uses channel `${prefix}ws:rooms`
├─ includes `senderServer`, `nsp`, `room`, and `data` in relay packets
├─ accepts remote relay only when `room` and `data` are strings
└─ closes Redis clients best-effort through close()
```

All helpers in this chapter are **application-side wrappers**, not exports from `redis-adapter.js`.

---

## **3. Template Index**

| Template | Purpose                                  |
| -------: | ---------------------------------------- |
|        1 | Create a standalone Redis room adapter   |
|        2 | Install a Redis adapter into a namespace |
|        3 | Broadcast event packets safely           |
|        4 | Add startup diagnostics                  |
|        5 | Add local-only presence diagnostics      |
|        6 | Add Redis-readiness checks               |
|        7 | Add graceful shutdown handling           |
|        8 | Add relay-safe test fixtures             |
|        9 | Add namespace/prefix validation          |
|       10 | Add high-level deployment bootstrap      |

---

## **4. Template 1 — Standalone Redis Room Adapter**

Use this when you need a `RoomManager`-compatible adapter directly.

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter(
  {
    host: '127.0.0.1',
    port: 6379
  },
  'prod:',
  {
    namespace: '/'
  }
);

const socket = {
  id: 'socket-1',

  rawSend(message) {
    console.log('send to socket:', message);
  }
};

rooms.join('lobby', socket);

const data = JSON.stringify(['notice', {
  text: 'hello'
}]);

rooms.broadcast('lobby', data);
```

### **What This Uses**

| API                                              | Source                                     |
| ------------------------------------------------ | ------------------------------------------ |
| `new RedisClusterAdapter(options, prefix, meta)` | `redis-adapter.js`                         |
| `join(room, socket)`                             | inherited `RoomManager`                    |
| `broadcast(room, data, senderSocket)`            | `RedisClusterAdapter` override             |
| `rawSend(message)`                               | required by inherited local broadcast path |

### **Important Constraint**

For cross-node relay:

```txt
room must be a string
data must be a string
```

---

## **5. Template 2 — Install Into a RealtimeIO Namespace**

The visible `RealtimeIO` integration creates namespaces with a `.rooms` property. The source does not show a formal Redis adapter installer, so this is a manual startup pattern.

```js
import { RealtimeIO } from './src/ws/engine/RealtimeIO.js';
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const io = new RealtimeIO({
  path: '/ws'
});

const chat = io.of('/chat');

chat.rooms = new RedisClusterAdapter(
  {
    host: '127.0.0.1',
    port: 6379
  },
  'prod:',
  {
    namespace: chat.name
  }
);

chat.on('connection', (socket) => {
  socket.join('lobby');

  socket.on('chat:message', (payload) => {
    socket.to('lobby').emit('chat:message', payload);
  });
});
```

### **Startup Rule**

Assign:

```js
chat.rooms = new RedisClusterAdapter(...);
```

before sockets are created.

Existing sockets keep the room manager they were constructed with.

---

## **6. Template 3 — Safe Broadcast Helper**

This helper enforces the adapter’s remote relay requirements.

```js
export function broadcastEvent(rooms, room, event, payload, senderSocket = null) {
  if (typeof room !== 'string') {
    throw new TypeError('broadcastEvent(): room must be a string');
  }

  if (typeof event !== 'string') {
    throw new TypeError('broadcastEvent(): event must be a string');
  }

  const data = JSON.stringify([event, payload]);

  rooms.broadcast(room, data, senderSocket);
}
```

### **Usage**

```js
broadcastEvent(rooms, 'lobby', 'chat:message', {
  text: 'hello'
});
```

### **Sender-Excluding Usage**

```js
broadcastEvent(rooms, 'lobby', 'chat:message', {
  text: 'hello from this socket'
}, socket);
```

### **Why This Helper Is Safe**

| Adapter Requirement                   | Helper Behavior               |
| ------------------------------------- | ----------------------------- |
| remote `room` must be string          | validates `room`              |
| remote `data` must be string          | serializes `[event, payload]` |
| event packet stays RawNode-compatible | uses JSON array envelope      |
| sender exclusion stays local          | passes `senderSocket` through |

---

## **7. Template 4 — Redis Adapter Health Snapshot**

The adapter does not emit a public `ready` event. This helper inspects operational fields.

```js
export function inspectRedisClusterAdapter(label, rooms) {
  return {
    label,
    adapter: rooms.constructor?.name,
    prefix: rooms.prefix,
    channel: rooms.channel,
    namespace: rooms.namespace,
    ready: rooms._ready,
    localRooms: rooms.allRooms(),
    hasDirectRouting: typeof rooms.direct === 'function'
  };
}
```

### **Usage**

```js
console.log(inspectRedisClusterAdapter('chat', chat.rooms));
```

### **Expected Shape**

```js
{
  label: 'chat',
  adapter: 'RedisClusterAdapter',
  prefix: 'prod:',
  channel: 'prod:ws:rooms',
  namespace: '/chat',
  ready: false,
  localRooms: [],
  hasDirectRouting: false
}
```

> Note
> `_ready` is internal by convention. It is useful for diagnostics because the adapter has no formal readiness API.

---

## **8. Template 5 — Local Presence Diagnostic Helper**

Presence methods are local-only. This helper names them accordingly.

```js
export function inspectLocalRoomPresence(rooms, room) {
  return {
    room,
    localSize: rooms.size(room),
    localMembers: rooms.members(room),
    localRoomNames: rooms.allRooms()
  };
}
```

### **Usage**

```js
const presence = inspectLocalRoomPresence(chat.rooms, 'lobby');

console.log({
  room: presence.room,
  localSize: presence.localSize,
  localRoomNames: presence.localRoomNames
});
```

### **Correct Interpretation**

```txt
localSize means local socket count on this process only.
```

It does not include other server processes.

---

## **9. Template 6 — Readiness Guard for Optional Relay-Sensitive Sends**

Some applications may want to warn when Redis relay is not ready.

```js
export function warnIfRedisRelayNotReady(rooms) {
  if (rooms._ready !== true) {
    console.warn(`[redis-rooms] Redis relay is not ready for channel "${rooms.channel}".`);
    return false;
  }

  return true;
}
```

### **Usage**

```js
const relayReady = warnIfRedisRelayNotReady(chat.rooms);

broadcastEvent(chat.rooms, 'lobby', 'notice', {
  text: relayReady
    ? 'cluster relay should be active'
    : 'local delivery only until Redis relay is ready'
});
```

### **Important**

This does not guarantee remote delivery. It only checks that the adapter’s subscriber `ready` handler has set `_ready` to `true`.

---

## **10. Template 7 — Graceful Shutdown Helper**

`close()` is synchronous and best-effort. It calls optional Redis client `quit()` methods but does not await them.

```js
export function closeRedisRooms(label, rooms) {
  try {
    rooms.close();

    console.log(`[redis-rooms] closed ${label}`, {
      channel: rooms.channel,
      namespace: rooms.namespace
    });
  } catch (err) {
    console.error(`[redis-rooms] close wrapper failed for ${label}`, err);
  }
}
```

### **Usage**

```js
process.on('SIGTERM', () => {
  closeRedisRooms('chat', chat.rooms);
});
```

### **What `close()` Does Not Do**

| Behavior                 | Implemented by Adapter? |
| ------------------------ | ----------------------: |
| clear local rooms        |                      No |
| await Redis shutdown     |                      No |
| remove event listeners   |                      No |
| emit adapter close event |                      No |
| set `_ready = false`     |                      No |

---

## **11. Template 8 — Relay Payload Fixture Builder for Tests**

Use this only in tests. Application code normally should not publish adapter relay packets directly.

```js
export function buildRedisRoomRelayPayload({
  senderServer,
  namespace,
  room,
  data
}) {
  return JSON.stringify({
    senderServer,
    nsp: namespace,
    room,
    data
  });
}
```

### **Usage**

```js
const payload = buildRedisRoomRelayPayload({
  senderServer: 'remote-node',
  namespace: '/chat',
  room: 'lobby',
  data: JSON.stringify(['chat:message', {
    text: 'hello from a fixture'
  }])
});

chat.rooms._handleClusterPayload(payload);
```

### **Why This Matches the Current Wire Contract**

| Packet Field   | Meaning                  |
| -------------- | ------------------------ |
| `senderServer` | loop-protection metadata |
| `nsp`          | namespace metadata       |
| `room`         | target room string       |
| `data`         | raw message string       |

> Warning
> `_handleClusterPayload()` is internal. Use it for contract tests, not normal application delivery.

---

## **12. Template 9 — Relay Acceptance Mirror for Tests**

This helper mirrors the adapter’s current inbound acceptance rules.

```js
export function wouldRedisClusterAdapterAccept(packet, localServerId, localNamespace) {
  if (packet.senderServer === localServerId) {
    return false;
  }

  if (packet.nsp && packet.nsp !== localNamespace) {
    return false;
  }

  if (typeof packet.room !== 'string') {
    return false;
  }

  if (typeof packet.data !== 'string') {
    return false;
  }

  return true;
}
```

### **Usage**

```js
const packet = {
  senderServer: 'remote-node',
  nsp: '/chat',
  room: 'lobby',
  data: JSON.stringify(['chat:message', { text: 'hello' }])
};

console.log(
  wouldRedisClusterAdapterAccept(packet, chat.rooms.serverId, chat.rooms.namespace)
);
```

### **Important Compatibility Detail**

This helper intentionally accepts missing or falsy `packet.nsp`, matching the current adapter behavior.

---

## **13. Template 10 — Prefix and Namespace Assertion**

Use this during startup to catch accidental deployment mismatches.

```js
export function assertRedisRoomRouting(rooms, expected) {
  if (rooms.channel !== expected.channel) {
    throw new Error(
      `Redis room channel mismatch: expected "${expected.channel}", got "${rooms.channel}".`
    );
  }

  if (rooms.namespace !== expected.namespace) {
    throw new Error(
      `Redis room namespace mismatch: expected "${expected.namespace}", got "${rooms.namespace}".`
    );
  }
}
```

### **Usage**

```js
assertRedisRoomRouting(chat.rooms, {
  channel: 'prod:ws:rooms',
  namespace: '/chat'
});
```

### **What This Prevents**

| Mistake                        | Example                                  |
| ------------------------------ | ---------------------------------------- |
| staging/prod channel collision | accidentally using `rawnode:` everywhere |
| namespace mismatch             | one node uses `/chat`, another uses `/`  |
| tenant routing error           | wrong prefix for tenant deployment       |

---

## **14. Template 11 — Complete Namespace Bootstrap**

This helper combines installation, validation, and diagnostics.

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

export function installRedisClusterRooms(namespace, {
  redisOptions = {},
  prefix = 'rawnode:',
  expectedChannel = null
} = {}) {
  const rooms = new RedisClusterAdapter(redisOptions, prefix, {
    namespace: namespace.name
  });

  namespace.rooms = rooms;

  if (expectedChannel && rooms.channel !== expectedChannel) {
    throw new Error(
      `installRedisClusterRooms(): expected channel "${expectedChannel}", got "${rooms.channel}".`
    );
  }

  console.log('[redis-rooms] installed', {
    namespace: rooms.namespace,
    channel: rooms.channel,
    ready: rooms._ready
  });

  return rooms;
}
```

### **Usage**

```js
const chat = io.of('/chat');

const chatRooms = installRedisClusterRooms(chat, {
  redisOptions: {
    host: '127.0.0.1',
    port: 6379
  },
  prefix: 'prod:',
  expectedChannel: 'prod:ws:rooms'
});
```

### **Important**

This is an application helper. It is not part of `redis-adapter.js`.

---

## **15. Template 12 — Two-Node Smoke Test Shape**

### **Node A**

```js
const roomsA = new RedisClusterAdapter(redisOptions, 'prod:', {
  namespace: '/chat'
});

const data = JSON.stringify(['smoke:test', {
  from: 'node-a'
}]);

roomsA.broadcast('lobby', data);
```

### **Node B**

```js
const roomsB = new RedisClusterAdapter(redisOptions, 'prod:', {
  namespace: '/chat'
});

const received = [];

roomsB.join('lobby', {
  rawSend(message) {
    received.push(message);
    console.log('Node B received:', message);
  }
});
```

### **Required Conditions**

| Condition                               | Expected                                  |
| --------------------------------------- | ----------------------------------------- |
| `roomsA.channel === roomsB.channel`     | `true`                                    |
| `roomsA.namespace === roomsB.namespace` | `true`                                    |
| `roomsA._ready === true`                | before expecting relay                    |
| `roomsB._ready === true`                | before expecting relay                    |
| `roomsB.size('lobby') > 0`              | before expecting local delivery on Node B |
| broadcast `data` type                   | string                                    |

---

## **16. Template 13 — Local-Only Rollback Shape**

If Redis relay must be removed, restore local-only room behavior by using the default room manager during startup. This requires access to `RoomManager` in application code.

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const chat = io.of('/chat');

chat.rooms = new RoomManager();
```

### **Rollback Constraint**

Changing `chat.rooms` at runtime does not update existing sockets that were already created with a previous room manager. A restart or reconnection path is the clean rollback method.

---

## **17. Template 14 — External Redis Publish Instrumentation**

Because the adapter swallows Redis errors and does not expose publish metrics, a test or diagnostic wrapper can instrument `publish()` after construction.

```js
export function instrumentRedisRoomPublishing(rooms, onPublish) {
  const originalPublish = rooms.pub.publish.bind(rooms.pub);

  rooms.pub.publish = (channel, packet) => {
    onPublish({ channel, packet });
    return originalPublish(channel, packet);
  };

  return () => {
    rooms.pub.publish = originalPublish;
  };
}
```

### **Usage**

```js
const restorePublish = instrumentRedisRoomPublishing(chat.rooms, ({ channel, packet }) => {
  console.log('[redis publish]', {
    channel,
    packetLength: packet.length
  });
});

// Later, restore original method if needed:
restorePublish();
```

### **Warning**

This mutates the `pub` client at runtime. Use it carefully, preferably in tests or short-lived diagnostics.

---

## **18. Template 15 — Safe Broadcast Logging Wrapper**

Use this to log metadata without dumping full payloads.

```js
export function loggedBroadcastEvent(rooms, room, event, payload, senderSocket = null) {
  if (typeof room !== 'string') {
    throw new TypeError('loggedBroadcastEvent(): room must be a string');
  }

  if (typeof event !== 'string') {
    throw new TypeError('loggedBroadcastEvent(): event must be a string');
  }

  const data = JSON.stringify([event, payload]);

  console.log('[room:broadcast]', {
    channel: rooms.channel,
    namespace: rooms.namespace,
    ready: rooms._ready,
    room,
    event,
    localSize: rooms.size(room),
    dataBytes: Buffer.byteLength(data)
  });

  rooms.broadcast(room, data, senderSocket);
}
```

### **Why Not Log Full Payloads**

| Risk                    | Reason                                                  |
| ----------------------- | ------------------------------------------------------- |
| sensitive data exposure | payload may contain credentials or private user content |
| large logs              | room broadcasts may be frequent                         |
| debugging noise         | metadata is usually enough to confirm routing           |

---

## **19. Template 16 — Validate Cluster-Safe Inputs Without Sending**

```js
export function validateRedisRoomBroadcastInput(room, data) {
  if (typeof room !== 'string') {
    return {
      ok: false,
      reason: 'ROOM_MUST_BE_STRING'
    };
  }

  if (typeof data !== 'string') {
    return {
      ok: false,
      reason: 'DATA_MUST_BE_STRING'
    };
  }

  return {
    ok: true
  };
}
```

### **Usage**

```js
const data = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

const result = validateRedisRoomBroadcastInput('lobby', data);

if (result.ok) {
  rooms.broadcast('lobby', data);
}
```

---

## **20. Template 17 — Defensive Room Join Authorization**

`RedisClusterAdapter` does not authorize room joins. Authorize before calling `join()`.

```js
chat.on('connection', (socket) => {
  socket.on('room:join', async (payload, ack) => {
    const room = payload?.room;

    if (typeof room !== 'string') {
      ack?.({
        ok: false,
        code: 'BAD_ROOM'
      });
      return;
    }

    const allowed = await canJoinRoom(socket, room);

    if (!allowed) {
      ack?.({
        ok: false,
        code: 'FORBIDDEN'
      });
      return;
    }

    socket.join(room);

    ack?.({
      ok: true,
      room
    });
  });
});
```

### **Adapter Boundary**

| Concern             |       Handled by Redis Adapter? |
| ------------------- | ------------------------------: |
| room authorization  |                              No |
| user authentication |                              No |
| join validation     |                              No |
| local room mutation | Yes, through inherited `join()` |

---

## **21. Template 18 — Avoiding Reserved Event Bypass**

The Redis adapter relays raw strings and does not inspect event names. Validate before constructing room packets.

```js
const RESERVED_EVENTS = new Set([
  'connect',
  'disconnect',
  '__ack__'
]);

export function broadcastNonReservedEvent(rooms, room, event, payload, senderSocket = null) {
  if (RESERVED_EVENTS.has(event)) {
    throw new Error(`Event "${event}" is reserved and cannot be broadcast through this helper.`);
  }

  return broadcastEvent(rooms, room, event, payload, senderSocket);
}
```

### **Important**

The exact reserved event set should match the events skin source in your current codebase. This helper is an application-side guard, not `redis-adapter.js` behavior.

---

## **22. Integration Pattern Matrix**

| Need                          | Use                                                            |
| ----------------------------- | -------------------------------------------------------------- |
| basic cluster room relay      | `new RedisClusterAdapter(redisOptions, prefix, { namespace })` |
| RawNode namespace integration | assign `namespace.rooms` before sockets connect                |
| safe app broadcast            | `broadcastEvent()` helper                                      |
| local diagnostics             | `inspectLocalRoomPresence()`                                   |
| readiness diagnostics         | inspect `_ready` or wrapper                                    |
| shutdown                      | call `rooms.close()`                                           |
| testing inbound relay         | fixture builder + `_handleClusterPayload()`                    |
| deployment isolation          | explicit `prefix`                                              |
| namespace isolation           | explicit `meta.namespace`                                      |
| presence                      | local-only helper names                                        |
| direct routing                | not this adapter                                               |
| ack relay                     | not this adapter                                               |

---

## **23. Unsafe Patterns to Avoid**

| Unsafe Pattern                                                | Why                                      |
| ------------------------------------------------------------- | ---------------------------------------- |
| `rooms.broadcast('lobby', { event: 'x' })`                    | remote adapters reject non-string `data` |
| `rooms.broadcast(123, data)`                                  | remote adapters reject non-string `room` |
| replacing `namespace.rooms` after active connections          | existing sockets keep old manager        |
| relying on `rooms.size(room)` for global count                | local-only                               |
| expecting `rooms.close()` to clear room membership            | it does not                              |
| expecting Redis errors from adapter logs                      | errors are swallowed                     |
| direct publishing to adapter channel from untrusted producers | valid payloads can trigger broadcasts    |
| assuming namespace filtering blocks missing `nsp`             | missing/falsy `nsp` is accepted          |
| expecting WebRTC direct fallback                              | no `direct()` method exists              |
| expecting ack callbacks from room broadcasts                  | ack relay is not implemented             |

---

## **24. Complete Example — Safe Chat Namespace**

```js
import { RealtimeIO } from './src/ws/engine/RealtimeIO.js';
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

function broadcastEvent(rooms, room, event, payload, senderSocket = null) {
  if (typeof room !== 'string') {
    throw new TypeError('broadcastEvent(): room must be a string');
  }

  if (typeof event !== 'string') {
    throw new TypeError('broadcastEvent(): event must be a string');
  }

  const data = JSON.stringify([event, payload]);
  rooms.broadcast(room, data, senderSocket);
}

const io = new RealtimeIO({
  path: '/ws'
});

const chat = io.of('/chat');

chat.rooms = new RedisClusterAdapter(
  {
    host: '127.0.0.1',
    port: 6379
  },
  'prod:',
  {
    namespace: chat.name
  }
);

chat.on('connection', (socket) => {
  socket.on('room:join', (payload, ack) => {
    const room = payload?.room;

    if (typeof room !== 'string') {
      ack?.({ ok: false, code: 'BAD_ROOM' });
      return;
    }

    socket.join(room);
    ack?.({ ok: true, room });
  });

  socket.on('chat:message', (payload) => {
    const room = payload?.room;
    const text = payload?.text;

    if (typeof room !== 'string') return;
    if (typeof text !== 'string') return;

    broadcastEvent(chat.rooms, room, 'chat:message', {
      text
    }, socket);
  });
});

process.on('SIGTERM', () => {
  chat.rooms.close();
});
```

### **What This Example Does**

| Behavior                              | Implemented |
| ------------------------------------- | ----------: |
| manual namespace adapter installation |         Yes |
| string room validation                |         Yes |
| serialized event packet broadcast     |         Yes |
| local sender exclusion                |         Yes |
| Redis relay when ready                |         Yes |
| best-effort shutdown                  |         Yes |

### **What This Example Does Not Add**

| Feature                      |    Status |
| ---------------------------- | --------: |
| distributed presence         | Not added |
| ack relay                    | Not added |
| direct socket routing        | Not added |
| Redis payload authentication | Not added |
| adapter metrics              | Not added |

---

## **25. Chapter 17 Key Takeaways**

| Topic            | Safe Pattern                                                     |
| ---------------- | ---------------------------------------------------------------- |
| construction     | pass explicit Redis options, prefix, and namespace               |
| namespace wiring | assign `.rooms` before sockets connect                           |
| payloads         | use string room and serialized string data                       |
| event packets    | prefer `JSON.stringify([event, payload])`                        |
| sender exclusion | pass `senderSocket` only for local exclusion                     |
| readiness        | inspect `_ready` only as a diagnostic                            |
| presence         | label all presence as local-only                                 |
| testing          | use fixture builders for `_handleClusterPayload()` tests         |
| shutdown         | call `close()` but do not expect awaited cleanup                 |
| monitoring       | instrument outside the adapter                                   |
| security         | authorize room joins before `join()`                             |
| non-features     | do not expect distributed presence, direct routing, or ack relay |

---

Reply: “Begin Chapter 18” to continue.
