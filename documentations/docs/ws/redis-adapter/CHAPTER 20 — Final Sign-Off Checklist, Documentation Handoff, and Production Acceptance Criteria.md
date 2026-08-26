# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 20 — Final Sign-Off Checklist, Documentation Handoff, and Production Acceptance Criteria**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Source Availability Note**

Some previously uploaded source files have expired in the file-search layer. Local workspace copies of the relevant module files have been used throughout the later chapters where available:

```txt
/mnt/data/redis-adapter.js
/mnt/data/room-manager.js
```

Re-upload the source files if you want future chapters or revisions re-verified against fresh attachments.

---

## **2. Chapter Summary**

This chapter provides the final sign-off checklist for the `RedisClusterAdapter` documentation set. It is intended for maintainers, reviewers, and operators who need to confirm that the documentation accurately represents the actual module contract before publishing, merging, or deploying.

This chapter does not introduce new APIs, options, events, protocol fields, close codes, examples, or behavior. It consolidates the production acceptance criteria for the documented module.

---

## **3. Documentation Handoff Statement**

`src/ws/skins/events/redis-adapter.js` is documented as a **broadcast-only Redis Pub/Sub room adapter** for the RawNode WebSocket events skin.

The documentation set consistently treats the module as:

```txt
RoomManager-compatible local room storage
+
local-first room broadcast
+
best-effort Redis Pub/Sub relay
```

It does **not** treat the module as:

```txt
distributed presence storage
direct socket router
acknowledgement relay
durable delivery queue
Redis security layer
event schema validator
metrics emitter
automatic RealtimeIO installer
```

---

## **4. Final Public Contract**

### **Public Export**

| Export                | Type                        | Purpose                                                    |
| --------------------- | --------------------------- | ---------------------------------------------------------- |
| `RedisClusterAdapter` | `class extends RoomManager` | Local room manager with Redis Pub/Sub room-broadcast relay |

### **Constructor**

```js
new RedisClusterAdapter(options = {}, prefix = 'rawnode:', meta = {})
```

### **Public / Operational Methods**

| Method                                       | Source                  | Scope                                       |
| -------------------------------------------- | ----------------------- | ------------------------------------------- |
| `broadcast(room, data, senderSocket = null)` | `RedisClusterAdapter`   | Local broadcast plus Redis relay when ready |
| `close()`                                    | `RedisClusterAdapter`   | Best-effort Redis client cleanup            |
| `join(room, socket)`                         | inherited `RoomManager` | Local-only                                  |
| `leave(room, socket)`                        | inherited `RoomManager` | Local-only                                  |
| `leaveAll(socket)`                           | inherited `RoomManager` | Local-only                                  |
| `has(room, socket)`                          | inherited `RoomManager` | Local-only                                  |
| `size(room)`                                 | inherited `RoomManager` | Local-only                                  |
| `members(room)`                              | inherited `RoomManager` | Local-only                                  |
| `allRooms()`                                 | inherited `RoomManager` | Local-only                                  |

### **Important Internal Machinery**

| Internal Member                  | Purpose                             |
| -------------------------------- | ----------------------------------- |
| `_handleClusterPayload(payload)` | Handles inbound Redis relay packets |
| `_ready`                         | Internal publish-readiness flag     |
| `serverId`                       | Loop-protection identity            |
| `pub`                            | Redis publisher client              |
| `sub`                            | Redis subscriber client             |

---

## **5. Final Runtime Contract Snapshot**

| Area                    | Contract                                                      |   |      |
| ----------------------- | ------------------------------------------------------------- | - | ---- |
| local room state        | Stored in local `RoomManager` map                             |   |      |
| Redis channel           | `${prefix}ws:rooms`                                           |   |      |
| default channel         | `rawnode:ws:rooms`                                            |   |      |
| namespace               | `meta.namespace                                               |   | '/'` |
| Redis clients           | One publisher, one subscriber                                 |   |      |
| Redis options           | Same `options` object passed to both clients                  |   |      |
| readiness               | `_ready` starts `false`; subscriber `ready` sets it `true`    |   |      |
| outbound broadcast      | Local first, Redis second                                     |   |      |
| Redis publish gate      | `_ready === true`                                             |   |      |
| outbound packet         | JSON object string with `senderServer`, `nsp`, `room`, `data` |   |      |
| inbound packet          | Parsed JSON string                                            |   |      |
| loop protection         | Ignore same `senderServer`                                    |   |      |
| namespace filter        | Ignore truthy mismatched `nsp`                                |   |      |
| inbound room validation | `typeof room === 'string'`                                    |   |      |
| inbound data validation | `typeof data === 'string'`                                    |   |      |
| inbound delivery        | `super.broadcast(room, data, null)`                           |   |      |
| inbound republish       | Not performed                                                 |   |      |
| Redis errors            | Swallowed by no-op listeners                                  |   |      |
| malformed payloads      | Ignored silently                                              |   |      |
| shutdown                | Optional `pub.quit?.()` and `sub.quit?.()` calls              |   |      |
| distributed presence    | Not implemented                                               |   |      |
| direct routing          | Not implemented                                               |   |      |
| ack relay               | Not implemented                                               |   |      |

---

## **6. Publish-Ready Acceptance Criteria**

Before publishing this documentation, confirm the following statements remain true in the source.

| Check                                                  | Required Result                                    |   |      |
| ------------------------------------------------------ | -------------------------------------------------- | - | ---- |
| The module exports `RedisClusterAdapter`               | Yes                                                |   |      |
| `RedisClusterAdapter` extends `RoomManager`            | Yes                                                |   |      |
| Constructor defaults are unchanged                     | `options = {}`, `prefix = 'rawnode:'`, `meta = {}` |   |      |
| Namespace fallback is unchanged                        | `meta.namespace                                    |   | '/'` |
| Channel formula is unchanged                           | `${this.prefix}ws:rooms`                           |   |      |
| Redis clients are created with `createClient(options)` | Yes, twice                                         |   |      |
| `_ready` starts as `false`                             | Yes                                                |   |      |
| subscriber `ready` sets `_ready = true`                | Yes                                                |   |      |
| subscriber `ready` subscribes to `this.channel`        | Yes                                                |   |      |
| subscriber `message` filters exact channel             | Yes                                                |   |      |
| Redis `error` handlers are no-op                       | Yes                                                |   |      |
| inbound handler parses JSON                            | Yes                                                |   |      |
| inbound self-packets are ignored                       | Yes                                                |   |      |
| inbound truthy namespace mismatches are ignored        | Yes                                                |   |      |
| inbound string checks remain                           | `room` and `data`                                  |   |      |
| inbound delivery uses `super.broadcast()`              | Yes                                                |   |      |
| outbound `broadcast()` calls `super.broadcast()` first | Yes                                                |   |      |
| outbound publish is readiness-gated                    | Yes                                                |   |      |
| outbound packet has four documented fields             | `senderServer`, `nsp`, `room`, `data`              |   |      |
| `close()` remains best-effort                          | Yes                                                |   |      |
| no distributed presence code exists                    | Yes                                                |   |      |
| no `direct()` method exists                            | Yes                                                |   |      |
| no ack relay code exists                               | Yes                                                |   |      |

---

## **7. Deployment Acceptance Criteria**

A deployment using this adapter is production-ready only when these conditions are satisfied.

| Area                   | Acceptance Criteria                                                                                 |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| namespace installation | Adapter is assigned to namespace `.rooms` before sockets connect                                    |
| prefix strategy        | Prefix is explicit for environment, tenant, or deployment group                                     |
| namespace strategy     | `meta.namespace` matches the actual RawNode namespace                                               |
| Redis subscriber       | Supports `.on('ready')`, `.subscribe(channel)`, and `.on('message')`                                |
| Redis publisher        | Supports `.publish(channel, packet)`                                                                |
| Redis trust            | Redis Pub/Sub channel is private to trusted server processes                                        |
| room names             | Application uses string room names for cluster relay                                                |
| message payloads       | Application broadcasts string `data`, usually `JSON.stringify([event, payload])`                    |
| authorization          | Room joins are authorized before `socket.join(room)`                                                |
| observability          | Redis health is monitored outside this adapter                                                      |
| presence usage         | `size()`, `members()`, and `allRooms()` are treated as local-only                                   |
| WebRTC expectations    | Direct cross-node routing is not expected from this adapter                                         |
| shutdown               | `close()` is called during process shutdown                                                         |
| rollback               | Operators understand that replacing `.rooms` after sockets connect does not update existing sockets |

---

## **8. Security Acceptance Criteria**

| Security Concern       | Required Understanding                             |
| ---------------------- | -------------------------------------------------- |
| Redis transport        | Trusted infrastructure; not secured by this module |
| payload authentication | Not implemented                                    |
| namespace filtering    | Routing filter only; not authorization             |
| missing `nsp`          | Accepted if other inbound checks pass              |
| `serverId`             | Loop guard only; not identity proof                |
| room joins             | Must be authorized outside this adapter            |
| event names            | Not inspected by this adapter                      |
| reserved events        | Not enforced by this adapter’s raw relay           |
| payload size           | No adapter-level max                               |
| publish failures       | Can be silent                                      |
| malformed payloads     | Ignored silently                                   |
| Redis client errors    | Swallowed by no-op listeners                       |

### **Minimum Safe Use Pattern**

```js
const data = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', data, senderSocket);
```

---

## **9. Operational Acceptance Criteria**

Operators should be able to inspect these fields during runtime:

```js
{
  adapter: rooms.constructor?.name,
  prefix: rooms.prefix,
  channel: rooms.channel,
  namespace: rooms.namespace,
  ready: rooms._ready,
  localRooms: rooms.allRooms(),
  hasDirectRouting: typeof rooms.direct === 'function'
}
```

Expected interpretation:

| Field              | Meaning                                                 |
| ------------------ | ------------------------------------------------------- |
| `adapter`          | Should be `'RedisClusterAdapter'`                       |
| `prefix`           | Determines Redis channel                                |
| `channel`          | Must match across nodes that should exchange broadcasts |
| `namespace`        | Must match logical namespace                            |
| `ready`            | Indicates subscriber `ready` handler ran                |
| `localRooms`       | Local-only room list                                    |
| `hasDirectRouting` | Expected to be `false` for this adapter                 |

---

## **10. Documentation Quality Gate**

### **Required Sections Covered**

| Requirement              |    Status |
| ------------------------ | --------: |
| module summary           | ✅ Covered |
| when to use / not use    | ✅ Covered |
| mental model             | ✅ Covered |
| lifecycle                | ✅ Covered |
| ASCII diagrams           | ✅ Covered |
| quick start              | ✅ Covered |
| exhaustive API reference | ✅ Covered |
| constructor options      | ✅ Covered |
| Redis Pub/Sub behavior   | ✅ Covered |
| local room semantics     | ✅ Covered |
| inherited API            | ✅ Covered |
| recipes                  | ✅ Covered |
| performance guidance     | ✅ Covered |
| troubleshooting matrix   | ✅ Covered |
| security notes           | ✅ Covered |
| compatibility notes      | ✅ Covered |
| FAQ                      | ✅ Covered |
| reference appendix       | ✅ Covered |
| wire protocol fixtures   | ✅ Covered |
| runtime contract         | ✅ Covered |
| source traceability      | ✅ Covered |
| production checklist     | ✅ Covered |

### **Accuracy Constraints Met**

| Constraint                                          | Status |
| --------------------------------------------------- | -----: |
| no invented APIs                                    |      ✅ |
| no invented options                                 |      ✅ |
| no invented events                                  |      ✅ |
| no invented close codes for this module             |      ✅ |
| no invented Redis packet fields                     |      ✅ |
| no invented distributed presence                    |      ✅ |
| no invented direct routing                          |      ✅ |
| no invented ack relay                               |      ✅ |
| no invented automatic installer                     |      ✅ |
| internal machinery marked as internal               |      ✅ |
| adjacent modules treated as integration points only |      ✅ |

---

## **11. Final Non-Feature Verification**

The documentation explicitly does **not** promise the following.

| Non-Feature                     | Current Documentation Position |
| ------------------------------- | ------------------------------ |
| distributed presence            | Explicitly not implemented     |
| Redis-backed `size()`           | Explicitly not implemented     |
| Redis-backed `members()`        | Explicitly not implemented     |
| global `allRooms()`             | Explicitly not implemented     |
| direct socket routing           | Explicitly not implemented     |
| `direct()` API                  | Explicitly not implemented     |
| WebRTC direct relay             | Not provided by this adapter   |
| room broadcast acknowledgements | Explicitly not implemented     |
| durable queue                   | Explicitly not implemented     |
| publish retry                   | Explicitly not implemented     |
| publish confirmation            | Explicitly not implemented     |
| adapter metrics                 | Explicitly not implemented     |
| adapter `ready` event           | Explicitly not implemented     |
| adapter `error` event           | Explicitly not implemented     |
| strict namespace requirement    | Explicitly not implemented     |
| Redis payload signing           | Explicitly not implemented     |
| binary relay protocol           | Explicitly not implemented     |
| event-envelope validation       | Explicitly not implemented     |
| Redis authentication handling   | External to this module        |

---

## **12. Final Copy/Paste Safe Setup**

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
    const data = JSON.stringify(['chat:message', payload]);

    socket.to('lobby').emit('chat:message', payload);

    // Alternative raw room-manager path:
    // chat.rooms.broadcast('lobby', data, socket);
  });
});
```

> Note
> In normal `EventSocket` usage, `socket.to('lobby').emit(...)` delegates to the room manager. If `chat.rooms` is a `RedisClusterAdapter`, that path becomes local-first plus Redis relay when ready.

---

## **13. Final Safe Broadcast Helper**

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

### **Use**

```js
broadcastEvent(chat.rooms, 'lobby', 'chat:message', {
  text: 'hello'
}, socket);
```

---

## **14. Final Troubleshooting Shortcut**

| Symptom                       | First Thing to Check                              |
| ----------------------------- | ------------------------------------------------- |
| no remote delivery            | `rooms._ready`                                    |
| nodes not exchanging messages | `rooms.channel`                                   |
| namespace messages ignored    | `rooms.namespace` and packet `nsp`                |
| local works, remote rejects   | `typeof room` and `typeof data`                   |
| room appears empty            | remember `size()` is local-only                   |
| Redis errors missing          | adapter swallows Redis `error` events             |
| duplicate messages            | application may be sending through multiple paths |
| sender excluded unexpectedly  | `senderSocket` exclusion is local object identity |
| WebRTC direct unavailable     | adapter has no `direct()` method                  |
| shutdown incomplete           | `close()` is best-effort and not awaited          |

---

## **15. Final Production Review Form**

```txt
RedisClusterAdapter Production Review

Module:
  [ ] src/ws/skins/events/redis-adapter.js

Construction:
  [ ] Constructor uses expected Redis options.
  [ ] Prefix is explicit.
  [ ] Namespace is explicit.
  [ ] Computed channel is verified.

Runtime:
  [ ] Adapter is installed before sockets connect.
  [ ] Subscriber supports ready/message/subscribe.
  [ ] Publisher supports publish.
  [ ] _ready is monitored diagnostically.
  [ ] Redis is monitored externally.

Payloads:
  [ ] Room names are strings.
  [ ] Broadcast data is a string.
  [ ] Event packets use JSON array envelope where appropriate.
  [ ] Reserved events are guarded outside the adapter if needed.

Security:
  [ ] Redis is private/trusted.
  [ ] Room joins are authorized before join().
  [ ] Namespace is not treated as authentication.
  [ ] Local presence is not used for global authorization.

Operations:
  [ ] close() is called during shutdown.
  [ ] Operators understand close() is not awaited.
  [ ] Operators understand presence is local-only.
  [ ] Operators understand direct routing is not implemented.
```

---

## **16. Final Handoff Notes for Maintainers**

When maintaining this module, do not silently change these without updating the documentation:

| Behavior                            | Why It Matters                             |
| ----------------------------------- | ------------------------------------------ |
| constructor defaults                | affects deployment defaults                |
| channel formula                     | affects all cross-node relay               |
| packet fields                       | affects mixed-version compatibility        |
| namespace filter                    | affects routing and safety assumptions     |
| `_ready` transition                 | affects startup behavior                   |
| local-first broadcast order         | affects Redis failure behavior             |
| inbound `super.broadcast()` call    | prevents relay recursion                   |
| string-only inbound `room` / `data` | affects payload compatibility              |
| Redis error no-op handlers          | affects observability and process behavior |
| `close()` semantics                 | affects shutdown procedures                |
| inherited local room methods        | affects EventSocket compatibility          |

---

## **17. Final Publication Recommendation**

The documentation set is ready to publish if the source still matches the following compressed contract:

```txt
RedisClusterAdapter extends RoomManager.
It stores room membership locally.
It creates pub/sub Redis clients with createClient(options).
It uses channel `${prefix}ws:rooms`.
It defaults prefix to `rawnode:` and namespace to `/`.
It sets _ready true when the subscriber emits ready.
It broadcasts locally first.
It publishes `{ senderServer, nsp, room, data }` only when ready.
It ignores inbound self-packets.
It ignores truthy namespace mismatches.
It requires inbound room and data to be strings.
It rebroadcasts inbound packets locally with super.broadcast().
It does not implement distributed presence, direct routing, ack relay, retry, durability, metrics, or payload authentication.
It closes Redis clients best-effort with optional quit calls.
```

---

## **18. Chapter 20 Key Takeaways**

| Topic                      | Final Acceptance Rule                                                             |
| -------------------------- | --------------------------------------------------------------------------------- |
| module identity            | Broadcast-only Redis room adapter                                                 |
| export                     | `RedisClusterAdapter`                                                             |
| base class                 | `RoomManager`                                                                     |
| room state                 | Local-only                                                                        |
| Redis relay                | Pub/Sub, one channel per prefix                                                   |
| namespace                  | Packet metadata and routing filter                                                |
| readiness                  | Internal `_ready` gate                                                            |
| broadcast order            | Local first, Redis second                                                         |
| packet shape               | `senderServer`, `nsp`, `room`, `data`                                             |
| inbound validation         | JSON parse, loop check, namespace check, string checks                            |
| error behavior             | Mostly silent                                                                     |
| shutdown                   | Best-effort, not awaited                                                          |
| production safety          | Use explicit prefix, explicit namespace, trusted Redis, string rooms, string data |
| biggest non-feature        | Distributed presence                                                              |
| second biggest non-feature | Direct socket routing                                                             |
| documentation status       | Complete for the current source contract                                          |

---

Reply: “Begin Chapter 21” to continue.
