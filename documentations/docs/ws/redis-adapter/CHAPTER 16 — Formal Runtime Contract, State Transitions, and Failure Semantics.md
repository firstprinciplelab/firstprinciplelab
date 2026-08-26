# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 16 — Formal Runtime Contract, State Transitions, and Failure Semantics**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Source Availability Note**

Some earlier uploaded files have expired in the file-search layer. Re-upload them if you want those files loaded or re-verified again. This chapter is based on the available local workspace copy of:

```txt
/mnt/data/redis-adapter.js
/mnt/data/room-manager.js
```

---

## **2. Chapter Summary**

This chapter defines the formal runtime contract of `RedisClusterAdapter`: what state it owns, how that state changes, what each method guarantees, what inputs are accepted or ignored, what failures are swallowed, and which behaviors are delegated to adjacent layers. The adapter’s runtime model is intentionally small:

```txt
constructor state
   ↓
local room operations through RoomManager
   ↓
Redis readiness transition
   ↓
local-first outbound broadcast
   ↓
best-effort Redis relay
   ↓
local-only inbound relay delivery
   ↓
best-effort close
```

The adapter does not implement distributed presence, direct routing, durable delivery, acknowledgements, retries, event validation, or Redis authentication.

---

## **3. Runtime State Owned by the Adapter**

`RedisClusterAdapter` owns or inherits the following runtime state.

| State Field | Source                       |             Initial Value | Mutated By                        | Purpose                    |                        |                          |
| ----------- | ---------------------------- | ------------------------: | --------------------------------- | -------------------------- | ---------------------- | ------------------------ |
| `rooms`     | inherited from `RoomManager` |               `new Map()` | `join()`, `leave()`, `leaveAll()` | Local room membership      |                        |                          |
| `options`   | adapter constructor          |     constructor `options` | not mutated by adapter            | Stored Redis options       |                        |                          |
| `prefix`    | adapter constructor          |      constructor `prefix` | not mutated by adapter            | Redis channel prefix       |                        |                          |
| `namespace` | adapter constructor          |           `meta.namespace |                                   | '/'`                       | not mutated by adapter | Relay namespace metadata |
| `serverId`  | adapter constructor          |  random base-36 substring | not mutated by adapter            | Loop-protection identity   |                        |                          |
| `channel`   | adapter constructor          | `` `${prefix}ws:rooms` `` | not mutated by adapter            | Redis Pub/Sub channel      |                        |                          |
| `pub`       | adapter constructor          |   `createClient(options)` | not replaced by adapter           | Redis publisher            |                        |                          |
| `sub`       | adapter constructor          |   `createClient(options)` | not replaced by adapter           | Redis subscriber           |                        |                          |
| `_ready`    | adapter constructor          |                   `false` | subscriber `ready` handler        | Enables Redis publish path |                        |                          |

### **Important State Boundary**

The adapter does **not** store:

| State                               | Stored? |
| ----------------------------------- | ------: |
| remote room members                 |      No |
| global room sizes                   |      No |
| socket ownership by server          |      No |
| pending acknowledgements            |      No |
| publish retry queue                 |      No |
| durable message history             |      No |
| packet deduplication cache          |      No |
| Redis health status beyond `_ready` |      No |

---

## **4. Lifecycle State Machine**

```txt
┌─────────────────────────────┐
│ Constructed                 │
│ _ready = false              │
│ rooms = local Map           │
└──────────────┬──────────────┘
               │ sub emits "ready"
               ▼
┌─────────────────────────────┐
│ Relay-Ready                 │
│ _ready = true               │
│ sub.subscribe(channel)      │
└──────────────┬──────────────┘
               │ broadcast(room, data)
               ▼
┌─────────────────────────────┐
│ Local-first Broadcast       │
│ super.broadcast(...)        │
└──────────────┬──────────────┘
               │ if _ready === true
               ▼
┌─────────────────────────────┐
│ Redis Publish Attempt       │
│ pub.publish(channel, packet)│
└──────────────┬──────────────┘
               │ sub receives message
               ▼
┌─────────────────────────────┐
│ Inbound Relay Handling      │
│ parse / filter / validate   │
│ super.broadcast(..., null)  │
└──────────────┬──────────────┘
               │ close()
               ▼
┌─────────────────────────────┐
│ Best-Effort Closed State    │
│ pub.quit?.() / sub.quit?.() │
│ rooms Map not cleared       │
└─────────────────────────────┘
```

> Note
> The source does not create a formal `closed` flag. “Best-Effort Closed State” describes the operational result after `close()` is called, not a stored adapter state.

---

## **5. Constructor Contract**

### **Signature**

```js
new RedisClusterAdapter(options = {}, prefix = 'rawnode:', meta = {})
```

### **Preconditions**

The constructor assumes:

| Requirement                                           | Reason                                             |
| ----------------------------------------------------- | -------------------------------------------------- |
| `createClient(options)` is available from `#redis`    | Called twice                                       |
| returned clients support `.on()`                      | Used for `ready`, `message`, and `error` listeners |
| subscriber client supports `.subscribe(channel)`      | Called after `ready`                               |
| publisher client supports `.publish(channel, packet)` | Called by `broadcast()`                            |
| clients may support `.quit()`                         | Called optionally by `close()`                     |

The adapter does not validate these assumptions during construction.

### **Postconditions**

After successful construction:

```txt
rooms exists
options is stored
prefix is stored
namespace is computed
serverId is generated
channel is computed
pub is created
sub is created
_ready is false
Redis event listeners are registered
```

### **Constructor Side Effects**

| Side Effect                              | Happens? |
| ---------------------------------------- | -------: |
| creates local room map through `super()` |      Yes |
| creates Redis publisher                  |      Yes |
| creates Redis subscriber                 |      Yes |
| subscribes to Redis immediately          |       No |
| subscribes after subscriber `ready`      |      Yes |
| emits adapter event                      |       No |
| connects Redis explicitly                |       No |
| writes room membership to Redis          |       No |

---

## **6. Readiness Transition Contract**

### **Trigger**

```js
this.sub.on('ready', () => {
  this._ready = true;
  this.sub.subscribe(this.channel);
});
```

### **State Transition**

| Before             | Event                    | After                                              |
| ------------------ | ------------------------ | -------------------------------------------------- |
| `_ready === false` | subscriber emits `ready` | `_ready === true`; `sub.subscribe(channel)` called |

### **Guarantees**

When the ready handler runs:

| Guarantee                                      | Confirmed |
| ---------------------------------------------- | --------: |
| `_ready` becomes `true`                        |       Yes |
| subscription is attempted on `this.channel`    |       Yes |
| adapter emits a public `ready` event           |        No |
| Redis publish success is guaranteed afterward  |        No |
| Redis message delivery is guaranteed afterward |        No |

### **Failure Semantics**

If `sub.subscribe(this.channel)` throws inside the `ready` handler, the source does not catch that exception in the handler. The adapter only registers no-op `error` listeners; it does not wrap the `subscribe()` call.

> Warning
> `_ready` can become `true` before subscription success is externally proven, because `_ready = true` is set before `sub.subscribe(this.channel)` is called.

---

## **7. Local Room Mutation Contract**

Room membership behavior is inherited from `RoomManager`.

### **State Shape**

```js
this.rooms = new Map(); // room -> Set<EventSocket>
```

### **Mutation Operations**

| Operation             | State Change                                             |
| --------------------- | -------------------------------------------------------- |
| `join(room, socket)`  | creates room set if missing; adds socket                 |
| `leave(room, socket)` | removes socket from room; deletes empty room             |
| `leaveAll(socket)`    | removes socket from all local rooms; deletes empty rooms |

### **Read Operations**

| Operation           | Reads                    |
| ------------------- | ------------------------ |
| `has(room, socket)` | local `rooms` map only   |
| `size(room)`        | local room set size only |
| `members(room)`     | local room set only      |
| `allRooms()`        | local room keys only     |

### **No Redis Side Effects**

None of the inherited membership methods use Redis.

```txt
join()      -> no Redis
leave()     -> no Redis
leaveAll()  -> no Redis
has()       -> no Redis
size()      -> no Redis
members()   -> no Redis
allRooms()  -> no Redis
```

---

## **8. Outbound Broadcast Contract**

### **Signature**

```js
broadcast(room, data, senderSocket = null)
```

### **Execution Order**

```txt
1. super.broadcast(room, data, senderSocket)
2. if _ready is false, return
3. JSON.stringify({ senderServer, nsp, room, data })
4. pub.publish(channel, packet)
```

### **Preconditions for Predictable Cluster Delivery**

| Input          | Required for Remote Delivery |
| -------------- | ---------------------------- |
| `room`         | string                       |
| `data`         | string                       |
| `senderSocket` | optional local socket object |

Local delivery may work with non-string values, but remote relay validation requires string `room` and string `data`.

### **Postconditions**

| Condition                            | Postcondition                                       |
| ------------------------------------ | --------------------------------------------------- |
| local room exists                    | local members receive `data`, except `senderSocket` |
| local room missing                   | local broadcast does nothing                        |
| `_ready === false`                   | Redis publish is skipped                            |
| `_ready === true`                    | adapter attempts Redis publish                      |
| `pub.publish()` throws synchronously | error is swallowed                                  |
| `pub.publish()` returns a Promise    | result is not awaited                               |

---

## **9. Outbound Broadcast State Transition**

```txt
Before:
  rooms may contain room members
  _ready may be true or false

Call:
  broadcast(room, data, senderSocket)

Local transition:
  no membership mutation
  local rawSend(message) calls may occur

Redis transition:
  if _ready false:
    no Redis publish
  if _ready true:
    one publish attempt

After:
  rooms map unchanged
  _ready unchanged
  pub/sub fields unchanged
```

### **Important**

`broadcast()` does not mutate room membership. It only sends.

---

## **10. Outbound Broadcast Failure Semantics**

| Failure / Edge Case                  | Behavior                                    |
| ------------------------------------ | ------------------------------------------- |
| no local room set                    | inherited `RoomManager.broadcast()` returns |
| `senderSocket` is only member        | no local sends                              |
| local socket `rawSend()` throws      | not caught by adapter before Redis relay    |
| `_ready === false`                   | local send only; no publish                 |
| `JSON.stringify()` throws            | not caught by publish `try/catch`           |
| `pub.publish()` throws synchronously | caught and ignored                          |
| `pub.publish()` async rejection      | not awaited or caught                       |
| Redis client emits `error`           | swallowed by no-op listener                 |
| Redis publish succeeds               | no adapter event emitted                    |

> Warning
> The Redis publish `try/catch` covers only `this.pub.publish(...)`, not the earlier `JSON.stringify(...)`.

---

## **11. Inbound Redis Message Contract**

### **Subscriber Handler**

```js
this.sub.on('message', (channel, payload) => {
  if (channel !== this.channel) return;
  this._handleClusterPayload(payload);
});
```

### **Channel Filter**

| Incoming Channel     | Result          |
| -------------------- | --------------- |
| exact `this.channel` | payload handled |
| any other channel    | ignored         |

### **Payload Handler**

```js
_handleClusterPayload(payload)
```

The handler parses, filters, validates, and locally rebroadcasts.

---

## **12. Inbound Relay Acceptance Contract**

A payload is accepted only when:

```txt
payload is valid JSON
AND packet.senderServer !== this.serverId
AND (packet.nsp is falsy OR packet.nsp === this.namespace)
AND typeof packet.room === 'string'
AND typeof packet.data === 'string'
```

### **Accepted Packet Example**

```json
{
  "senderServer": "remote-node",
  "nsp": "/chat",
  "room": "lobby",
  "data": "[\"chat:message\",{\"text\":\"hello\"}]"
}
```

### **Accepted Missing Namespace Example**

```json
{
  "senderServer": "remote-node",
  "room": "lobby",
  "data": "[\"legacy:event\",{\"ok\":true}]"
}
```

Missing or falsy `nsp` is accepted if the other checks pass.

---

## **13. Inbound Relay Rejection Contract**

| Rejection Case                            | Reason           |
| ----------------------------------------- | ---------------- |
| malformed JSON                            | parse failure    |
| same `senderServer` as local `serverId`   | loop protection  |
| truthy `nsp` differs from local namespace | namespace filter |
| `room` is not a string                    | type validation  |
| `data` is not a string                    | type validation  |

### **Silent Rejection**

Rejected inbound payloads produce no:

| Signal         |                                     Produced? |
| -------------- | --------------------------------------------: |
| return value   |                                            No |
| thrown error   | No, inside handler catch for malformed/errors |
| log            |                                            No |
| metric         |                                            No |
| adapter event  |                                            No |
| Redis response |                                            No |

---

## **14. Inbound Relay State Transition**

```txt
Before:
  rooms may contain local members
  payload arrives from Redis subscriber

Handler:
  parse payload
  apply loop protection
  apply namespace filter
  apply room/data type checks
  call super.broadcast(room, data, null)

After:
  rooms map unchanged
  _ready unchanged
  no Redis publish occurs
```

### **Important**

Inbound relay uses:

```js
super.broadcast(room, data, null);
```

It does not use:

```js
this.broadcast(room, data, null);
```

Therefore, inbound relay does not recursively publish back to Redis.

---

## **15. Close Contract**

### **Signature**

```js
close()
```

### **Execution**

```js
try { this.pub.quit?.(); } catch {}
try { this.sub.quit?.(); } catch {}
```

### **Postconditions**

| Behavior                                | Confirmed |
| --------------------------------------- | --------: |
| attempts publisher `quit()` if present  |       Yes |
| attempts subscriber `quit()` if present |       Yes |
| catches synchronous `quit()` errors     |       Yes |
| awaits async `quit()` result            |        No |
| clears local `rooms` map                |        No |
| removes Redis event listeners           |        No |
| sets `_ready = false`                   |        No |
| emits close event                       |        No |

### **Operational Meaning**

`close()` is best-effort Redis client cleanup. It is not a full adapter state reset.

---

## **16. Formal Method Contract Table**

| Method                                | Mutates Room State? | Sends Local Messages? | Publishes Redis? | Handles Redis Input? | Return      |
| ------------------------------------- | ------------------: | --------------------: | ---------------: | -------------------: | ----------- |
| `constructor()`                       |    initializes only |                    No |               No |    registers handler | instance    |
| `join(room, socket)`                  |                 Yes |                    No |               No |                   No | `undefined` |
| `leave(room, socket)`                 |                 Yes |                    No |               No |                   No | `undefined` |
| `leaveAll(socket)`                    |                 Yes |                    No |               No |                   No | `undefined` |
| `has(room, socket)`                   |                  No |                    No |               No |                   No | `boolean`   |
| `size(room)`                          |                  No |                    No |               No |                   No | `number`    |
| `members(room)`                       |                  No |                    No |               No |                   No | `Array`     |
| `allRooms()`                          |                  No |                    No |               No |                   No | `Array`     |
| `broadcast(room, data, senderSocket)` |                  No |                   Yes |    Yes, if ready |                   No | `undefined` |
| `_handleClusterPayload(payload)`      |                  No |         Yes, if valid |               No |                  Yes | `undefined` |
| `close()`                             |                  No |                    No |               No |                   No | `undefined` |

---

## **17. Input/Output Contract for `broadcast()`**

### **Input**

```js
broadcast(room, data, senderSocket = null)
```

### **Observable Outputs**

| Output Type         | Description                                               |
| ------------------- | --------------------------------------------------------- |
| local socket writes | `socket.rawSend(data)`                                    |
| Redis publish       | `pub.publish(channel, JSON.stringify(packet))` when ready |
| return value        | `undefined`                                               |

### **No Output**

| Output           | Present? |
| ---------------- | -------: |
| success boolean  |       No |
| publish result   |       No |
| delivery receipt |       No |
| ack callback     |       No |
| adapter event    |       No |
| error object     |       No |

---

## **18. Input/Output Contract for `_handleClusterPayload()`**

### **Input**

```js
_handleClusterPayload(payload)
```

where `payload` should be a JSON string.

### **Observable Outputs**

| Valid Packet?                      | Observable Output                  |
| ---------------------------------- | ---------------------------------- |
| No                                 | none                               |
| Yes, but room has no local members | none                               |
| Yes, and room has local members    | local `socket.rawSend(data)` calls |

### **No Output**

| Output          | Present? |
| --------------- | -------: |
| Redis republish |       No |
| return status   |       No |
| error event     |       No |
| log             |       No |
| metric          |       No |
| ack             |       No |

---

## **19. Deterministic Behavior Invariants**

These invariants are true for the current implementation.

| Invariant                 | Statement                                                                   |
| ------------------------- | --------------------------------------------------------------------------- |
| local-first               | `broadcast()` always calls `super.broadcast()` before Redis readiness check |
| readiness-gated publish   | Redis publish is skipped when `_ready` is false                             |
| one channel               | each adapter instance uses exactly one computed channel                     |
| one namespace value       | each adapter instance stores one namespace                                  |
| same options              | publisher and subscriber are created with the same `options` object         |
| local presence            | room membership is local memory only                                        |
| no inbound recursion      | inbound relay calls `super.broadcast()`, not `this.broadcast()`             |
| no adapter events         | adapter emits no public events                                              |
| silent Redis errors       | Redis client `error` events are swallowed                                   |
| silent malformed payloads | malformed inbound payloads are ignored                                      |
| no async waiting          | neither `broadcast()` nor `close()` awaits Redis operations                 |
| no direct routing         | no `direct()` method exists                                                 |
| no ack relay              | no ack state exists                                                         |

---

## **20. Non-Deterministic Elements**

Only a small part of the adapter is intentionally non-deterministic.

| Element                | Non-Determinism                    | Purpose                                            |
| ---------------------- | ---------------------------------- | -------------------------------------------------- |
| `serverId`             | random base-36 substring           | distinguishes adapter instance for loop protection |
| Redis readiness timing | external Redis client event timing | determines when relay begins                       |
| Redis publish delivery | external Redis infrastructure      | determines remote receipt                          |
| socket send behavior   | external socket implementation     | determines local send buffering/failure            |

The adapter itself does not randomize channels, namespaces, room names, payloads, or delivery targets.

---

## **21. Delegated Behaviors**

The adapter delegates several important behaviors to other layers.

| Behavior                       | Delegated To                   |
| ------------------------------ | ------------------------------ |
| local room membership storage  | `RoomManager`                  |
| local socket send/backpressure | socket object’s `rawSend()`    |
| Redis connection behavior      | `createClient(options)` result |
| Redis authentication/TLS       | Redis client/deployment        |
| Redis reconnection             | Redis client                   |
| WebSocket close behavior       | socket/connection layer        |
| event envelope validation      | events protocol/application    |
| room join authorization        | application/middleware         |
| cluster-wide presence          | not implemented                |
| direct socket routing          | not implemented                |

---

## **22. Failure Visibility Matrix**

| Failure                              |    Visible Through Adapter? | Adapter Behavior            |
| ------------------------------------ | --------------------------: | --------------------------- |
| Redis client `error` event           |                          No | no-op handler               |
| malformed inbound payload            |                          No | catch and ignore            |
| inbound wrong namespace              |                          No | return silently             |
| inbound non-string room/data         |                          No | return silently             |
| same-server packet                   |                          No | return silently             |
| `_ready === false`                   | Only by inspecting `_ready` | skip publish                |
| synchronous `pub.publish()` throw    |                          No | catch and ignore            |
| async publish rejection              |          No direct handling | not awaited                 |
| local `rawSend()` throw              |             Potentially yes | not caught by adapter       |
| `JSON.stringify()` throw             |             Potentially yes | not caught by publish catch |
| `close()` synchronous `quit()` throw |                          No | catch and ignore            |

---

## **23. Safety-Critical Interpretations**

### **23.1 `_ready` Means “Subscriber Ready Event Fired”**

It does not mean:

| Misinterpretation           | Correct Meaning |
| --------------------------- | --------------- |
| Redis publish is guaranteed | No              |
| remote nodes are subscribed | No              |
| Redis is healthy forever    | No              |
| relay delivery is confirmed | No              |

### **23.2 `namespace` Means “Routing Metadata”**

It does not mean:

| Misinterpretation                    | Correct Meaning |
| ------------------------------------ | --------------- |
| namespace is authenticated           | No              |
| namespace is mandatory inbound       | No              |
| namespace blocks missing/falsy `nsp` | No              |
| namespace controls Redis channel     | No              |

### **23.3 `serverId` Means “Loop Guard”**

It does not mean:

| Misinterpretation                | Correct Meaning |
| -------------------------------- | --------------- |
| server identity is verified      | No              |
| server identity is cryptographic | No              |
| server identity survives restart | No              |

---

## **24. Contract-Safe Application Wrapper**

Use a wrapper to enforce the adapter’s predictable input contract.

```js
function emitRoomEvent(rooms, room, event, payload, senderSocket = null) {
  if (typeof room !== 'string') {
    throw new TypeError('emitRoomEvent(): room must be a string');
  }

  if (typeof event !== 'string') {
    throw new TypeError('emitRoomEvent(): event must be a string');
  }

  const data = JSON.stringify([event, payload]);

  rooms.broadcast(room, data, senderSocket);
}
```

### **Why This Wrapper Matches the Contract**

| Contract Requirement         | Wrapper Behavior                |
| ---------------------------- | ------------------------------- |
| remote `room` must be string | validates room                  |
| remote `data` must be string | serializes `[event, payload]`   |
| sender exclusion is local    | passes `senderSocket` unchanged |
| adapter returns no status    | wrapper does not expect one     |

---

## **25. Contract-Safe Inbound Fixture Builder**

For tests only, build inbound payloads with the current packet shape.

```js
function buildInboundRelayPayload({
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

### **Example**

```js
const payload = buildInboundRelayPayload({
  senderServer: 'remote-node',
  namespace: '/chat',
  room: 'lobby',
  data: JSON.stringify(['chat:message', { text: 'hello' }])
});

rooms._handleClusterPayload(payload);
```

> Warning
> `_handleClusterPayload()` remains internal. Use this only for contract tests.

---

## **26. Formal Non-Features**

The current runtime contract excludes the following.

| Non-Feature                   | Reason                               |
| ----------------------------- | ------------------------------------ |
| distributed presence          | no Redis membership storage or query |
| global room count             | inherited `size()` is local          |
| global room member list       | inherited `members()` is local       |
| direct socket delivery        | no `direct()` method                 |
| message acknowledgement relay | no ack IDs or response path          |
| durable delivery              | no queue or persistence              |
| publish retry                 | publish result ignored               |
| publish confirmation          | no return/await/event                |
| event schema validation       | `data` is opaque string              |
| reserved event enforcement    | event name not inspected             |
| Redis payload authentication  | no signature or auth check           |
| binary relay protocol         | inbound `data` must be string        |
| adapter metrics               | no counters or hooks                 |
| adapter readiness event       | no public event                      |
| async shutdown                | `close()` does not await             |

---

## **27. Contract Regression Checklist**

When reviewing or testing the adapter, these behaviors should remain true unless intentionally changed.

| Check                             | Expected                              |
| --------------------------------- | ------------------------------------- |
| default prefix                    | `'rawnode:'`                          |
| default namespace                 | `'/'`                                 |
| channel formula                   | `${prefix}ws:rooms`                   |
| `_ready` initial value            | `false`                               |
| `sub.ready` handler               | sets `_ready = true` and subscribes   |
| local broadcast order             | before Redis publish                  |
| publish readiness gate            | `_ready === true` required            |
| outbound packet fields            | `senderServer`, `nsp`, `room`, `data` |
| inbound self packet               | ignored                               |
| inbound truthy namespace mismatch | ignored                               |
| inbound missing/falsy namespace   | accepted if other checks pass         |
| inbound non-string room           | ignored                               |
| inbound non-string data           | ignored                               |
| inbound valid packet              | local broadcast only                  |
| malformed payload                 | ignored                               |
| Redis errors                      | swallowed                             |
| `close()`                         | optional `quit()` calls only          |
| local presence methods            | local-only                            |

---

## **28. Chapter 16 Key Takeaways**

| Topic                   | Formal Runtime Contract                                                          |
| ----------------------- | -------------------------------------------------------------------------------- |
| state                   | local rooms, Redis clients, channel metadata, readiness flag                     |
| construction            | creates local room map and two Redis clients                                     |
| readiness               | subscriber `ready` sets `_ready` and subscribes                                  |
| room membership         | local-only inherited `RoomManager` behavior                                      |
| outbound broadcast      | local first, Redis second when ready                                             |
| inbound relay           | parse/filter/validate, then local broadcast only                                 |
| channel filter          | exact channel match required                                                     |
| namespace filter        | truthy mismatch rejected; missing/falsy accepted                                 |
| payload types           | remote relay requires string `room` and string `data`                            |
| loop protection         | same `senderServer` ignored                                                      |
| error behavior          | mostly silent except uncaught local send/stringify failures                      |
| close                   | best-effort optional Redis `quit()` calls                                        |
| no distributed features | no presence, direct routing, ack relay, retry, or durability                     |
| safest use              | explicit prefix, explicit namespace, string room, serialized string event packet |

---

Reply: “Begin Chapter 17” to continue.
