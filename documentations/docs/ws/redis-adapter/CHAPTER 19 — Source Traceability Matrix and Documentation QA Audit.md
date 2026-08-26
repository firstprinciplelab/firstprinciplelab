# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 19 — Source Traceability Matrix and Documentation QA Audit**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Source Availability Note**

Some previously uploaded files have expired in the file-search layer. Local workspace copies of the Redis adapter and room manager are still available in the current session:

```txt
/mnt/data/redis-adapter.js
/mnt/data/room-manager.js
```

Re-upload the source files if you want future chapters reloaded or re-verified through the file-search citation layer.

---

## **2. Chapter Summary**

This chapter provides a source-traceability audit for the `RedisClusterAdapter` documentation. It maps documented behavior back to concrete implementation locations in the current local source files, identifies which claims are directly proven by code, and marks which statements depend on adjacent modules or operational interpretation.

This chapter does not introduce new APIs. It is a documentation-quality gate for the existing module contract.

---

## **3. Traceability Scope**

### **Primary Source**

```txt
src/ws/skins/events/redis-adapter.js
```

### **Direct Dependency Source**

```txt
src/ws/skins/events/room-manager.js
```

### **Line Reference Basis**

Line references in this chapter are based on the current local workspace copies.

| File               | Local Workspace Path         |
| ------------------ | ---------------------------- |
| `redis-adapter.js` | `/mnt/data/redis-adapter.js` |
| `room-manager.js`  | `/mnt/data/room-manager.js`  |

---

## **4. Primary Source Map — `redis-adapter.js`**

| Source Area                      |     Lines | Behavior Proven                                                                                                    |
| -------------------------------- | --------: | ------------------------------------------------------------------------------------------------------------------ |
| strict directive and file marker |     `1–2` | File is strict-mode JavaScript and identifies itself as `src/ws/skins/events/redis-adapter.js`                     |
| imports                          |     `4–7` | Imports `RoomManager`, `createClient`, `RedisConnection`, and `encodeCommand`                                      |
| design comment                   |   `10–19` | Describes Redis Pub/Sub cluster room adapter, local-first broadcast, single Redis channel, no distributed presence |
| class declaration                |      `20` | Exports `RedisClusterAdapter` and extends `RoomManager`                                                            |
| constructor signature            |      `26` | Constructor defaults: `options = {}`, `prefix = 'rawnode:'`, `meta = {}`                                           |
| base initialization              |      `27` | Calls `super()`                                                                                                    |
| stored metadata                  |   `28–31` | Stores `options`, `prefix`, computes `namespace`, generates `serverId`                                             |
| channel computation              |      `33` | Computes `${this.prefix}ws:rooms`                                                                                  |
| Redis client creation            |   `35–36` | Creates `pub` and `sub` via `createClient(options)`                                                                |
| readiness flag                   |      `38` | Initializes `_ready = false`                                                                                       |
| subscriber ready handler         |   `40–43` | Sets `_ready = true` and subscribes to channel                                                                     |
| subscriber message handler       |   `45–48` | Processes only matching channel and delegates to `_handleClusterPayload()`                                         |
| Redis error handlers             |   `50–52` | Adds no-op `error` listeners                                                                                       |
| inbound handler                  |   `55–76` | Parses, filters, validates, and locally rebroadcasts Redis payloads                                                |
| outbound broadcast override      |  `81–100` | Local-first broadcast, readiness gate, packet serialization, Redis publish                                         |
| close method                     | `102–105` | Best-effort optional `quit()` calls                                                                                |

---

## **5. Direct Dependency Source Map — `room-manager.js`**

| Source Area   |   Lines | Behavior Proven                                                                                |
| ------------- | ------: | ---------------------------------------------------------------------------------------------- |
| class export  |     `5` | Exports `RoomManager`                                                                          |
| constructor   |   `6–8` | Initializes `this.rooms = new Map()`                                                           |
| `join()`      | `10–13` | Adds socket to local room set, creates set if missing                                          |
| `leave()`     | `15–20` | Removes socket and deletes empty room                                                          |
| `leaveAll()`  | `22–29` | Removes socket from all local rooms and deletes empty rooms                                    |
| `has()`       | `31–34` | Checks local room membership                                                                   |
| `size()`      | `36–39` | Returns local room size or `0`                                                                 |
| `members()`   | `41–44` | Returns local members as array or `[]`                                                         |
| `allRooms()`  | `46–48` | Returns local room keys                                                                        |
| `broadcast()` | `54–61` | Sends raw message to local members through `socket.rawSend(message)`, excluding `senderSocket` |

---

## **6. Export Traceability**

### **Documented Claim**

`redis-adapter.js` exports one public class:

```js
RedisClusterAdapter
```

### **Source Basis**

```js
export class RedisClusterAdapter extends RoomManager
```

Located at:

```txt
redis-adapter.js:20
```

### **QA Result**

✅ Confirmed.

There is no default export and no additional named export in the module.

---

## **7. Import Traceability**

### **Source Imports**

```js
import { RoomManager } from './room-manager.js';
import { createClient } from '#redis';
import { RedisConnection } from '#redis/core/connection.js';
import { encodeCommand } from '#redis/utils/encoders.js';
```

Located at:

```txt
redis-adapter.js:4–7
```

### **Usage Audit**

| Imported Symbol   | Used by Code? | Source Evidence                      |
| ----------------- | ------------: | ------------------------------------ |
| `RoomManager`     |           Yes | class extends it at line `20`        |
| `createClient`    |           Yes | called at lines `35–36`              |
| `RedisConnection` |            No | no executable reference after import |
| `encodeCommand`   |            No | no executable reference after import |

### **QA Result**

✅ Documentation may mention `RedisConnection` and `encodeCommand` only as unused imports.
❌ Documentation must not describe them as active adapter behavior.

---

## **8. Constructor Traceability**

### **Documented Signature**

```js
new RedisClusterAdapter(options = {}, prefix = 'rawnode:', meta = {})
```

### **Source Basis**

```js
constructor(options = {}, prefix = 'rawnode:', meta = {}) {
```

Located at:

```txt
redis-adapter.js:26
```

### **Constructor Field Audit**

| Documented Field | Source Line | Confirmed Value          |   |      |
| ---------------- | ----------: | ------------------------ | - | ---- |
| `options`        |        `28` | constructor `options`    |   |      |
| `prefix`         |        `29` | constructor `prefix`     |   |      |
| `namespace`      |        `30` | `meta.namespace          |   | '/'` |
| `serverId`       |        `31` | random base-36 substring |   |      |
| `channel`        |        `33` | `${this.prefix}ws:rooms` |   |      |
| `pub`            |        `35` | `createClient(options)`  |   |      |
| `sub`            |        `36` | `createClient(options)`  |   |      |
| `_ready`         |        `38` | `false`                  |   |      |

### **QA Result**

✅ Constructor documentation is source-backed.

---

## **9. Default Value Traceability**

| Documented Default         |       Source Location | Confirmed? |
| -------------------------- | --------------------: | ---------: |
| `options = {}`             | `redis-adapter.js:26` |          ✅ |
| `prefix = 'rawnode:'`      | `redis-adapter.js:26` |          ✅ |
| `meta = {}`                | `redis-adapter.js:26` |          ✅ |
| `namespace = '/'` fallback | `redis-adapter.js:30` |          ✅ |
| `_ready = false`           | `redis-adapter.js:38` |          ✅ |

### **Important Derived Default**

Because:

```js
this.channel = `${this.prefix}ws:rooms`;
```

and the default prefix is:

```js
'rawnode:'
```

the default channel is:

```txt
rawnode:ws:rooms
```

### **QA Result**

✅ Default-channel documentation is a valid derivation from source.

---

## **10. Local Room Inheritance Traceability**

### **Documented Claim**

`RedisClusterAdapter` inherits local room membership behavior from `RoomManager`.

### **Source Basis**

```js
export class RedisClusterAdapter extends RoomManager
```

Located at:

```txt
redis-adapter.js:20
```

`RoomManager` initializes:

```js
this.rooms = new Map(); // room -> Set<EventSocket>
```

Located at:

```txt
room-manager.js:6–8
```

### **Inherited Methods**

| Method                |         Source Location |
| --------------------- | ----------------------: |
| `join(room, socket)`  | `room-manager.js:10–13` |
| `leave(room, socket)` | `room-manager.js:15–20` |
| `leaveAll(socket)`    | `room-manager.js:22–29` |
| `has(room, socket)`   | `room-manager.js:31–34` |
| `size(room)`          | `room-manager.js:36–39` |
| `members(room)`       | `room-manager.js:41–44` |
| `allRooms()`          | `room-manager.js:46–48` |
| base `broadcast()`    | `room-manager.js:54–61` |

### **QA Result**

✅ Local-only presence documentation is source-backed.
✅ Distributed presence absence is supported by both the explicit comment and lack of Redis membership code.

---

## **11. Redis Client Creation Traceability**

### **Documented Claim**

The adapter creates two Redis clients with the same options object.

### **Source Basis**

```js
this.pub = createClient(options);
this.sub = createClient(options);
```

Located at:

```txt
redis-adapter.js:35–36
```

### **Implications Proven by Code**

| Claim                                       | Confirmed? |
| ------------------------------------------- | ---------: |
| One publisher client is created             |          ✅ |
| One subscriber client is created            |          ✅ |
| Both use the same `options` argument        |          ✅ |
| Separate publisher/subscriber options exist |          ❌ |
| Externally supplied clients are accepted    |          ❌ |
| Constructor calls Redis `connect()`         |          ❌ |

### **QA Result**

✅ Redis client dependency documentation is accurate when described as pass-through.

---

## **12. Readiness Traceability**

### **Documented Claim**

`_ready` starts as `false`, then becomes `true` when the subscriber emits `ready`.

### **Source Basis**

Initialization:

```js
this._ready = false;
```

Located at:

```txt
redis-adapter.js:38
```

Ready handler:

```js
this.sub.on('ready', () => {
  this._ready = true;
  this.sub.subscribe(this.channel);
});
```

Located at:

```txt
redis-adapter.js:40–43
```

### **QA Result**

✅ Readiness documentation is source-backed.

### **Important Precision**

The source sets `_ready = true` before calling:

```js
this.sub.subscribe(this.channel);
```

Therefore, documentation must not claim that `_ready === true` proves subscription success. It only proves that the subscriber `ready` handler ran.

---

## **13. Subscriber Message Traceability**

### **Documented Claim**

The subscriber processes only messages whose `channel` equals `this.channel`.

### **Source Basis**

```js
this.sub.on('message', (channel, payload) => {
  if (channel !== this.channel) return;
  this._handleClusterPayload(payload);
});
```

Located at:

```txt
redis-adapter.js:45–48
```

### **QA Result**

✅ Exact channel filtering is source-backed.

### **Dependency Assumption**

The Redis subscriber must emit messages in this shape:

```js
(channel, payload)
```

This shape is assumed by the adapter but not validated.

---

## **14. Redis Error Handler Traceability**

### **Documented Claim**

Redis client errors are swallowed by no-op handlers.

### **Source Basis**

```js
this.pub.on('error', () => {});
this.sub.on('error', () => {});
```

Located at:

```txt
redis-adapter.js:50–52
```

### **QA Result**

✅ Silent Redis error behavior is source-backed.

### **Documentation Boundary**

Documentation may state:

```txt
Redis client error events are swallowed.
```

Documentation must not state:

```txt
Redis errors are logged, emitted, retried, or surfaced.
```

---

## **15. Inbound Payload Handler Traceability**

### **Documented Claim**

`_handleClusterPayload(payload)` parses JSON, applies loop protection, applies namespace filtering, validates `room` and `data`, then locally broadcasts.

### **Source Basis**

```js
_handleClusterPayload(payload) {
  try {
    const packet = JSON.parse(payload);

    if (packet.senderServer === this.serverId) return;

    if (packet.nsp && packet.nsp !== this.namespace) return;

    const room = packet.room;
    const data = packet.data;

    if (typeof room !== 'string') return;
    if (typeof data !== 'string') return;

    super.broadcast(room, data, null);
  } catch {
    // ignore malformed payload
  }
}
```

Located at:

```txt
redis-adapter.js:55–76
```

### **Behavior Audit**

| Inbound Behavior            | Source Lines | Confirmed? |
| --------------------------- | -----------: | ---------: |
| JSON parsing                |         `57` |          ✅ |
| same-server loop protection |         `60` |          ✅ |
| namespace filter            |         `63` |          ✅ |
| room extraction             |         `65` |          ✅ |
| data extraction             |         `66` |          ✅ |
| string room validation      |         `68` |          ✅ |
| string data validation      |         `69` |          ✅ |
| local parent broadcast      |         `72` |          ✅ |
| malformed payload ignored   |      `73–75` |          ✅ |

### **QA Result**

✅ Inbound relay documentation is source-backed.

---

## **16. Namespace Filtering Traceability**

### **Documented Claim**

Inbound namespace filtering rejects only truthy mismatched `nsp` values.

### **Source Basis**

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

Located at:

```txt
redis-adapter.js:63
```

### **Truth Table Derived from Source**

| `packet.nsp` | `this.namespace` | Result                        |
| ------------ | ---------------- | ----------------------------- |
| `'/chat'`    | `'/chat'`        | accepted                      |
| `'/admin'`   | `'/chat'`        | ignored                       |
| missing      | `'/chat'`        | accepted if other checks pass |
| `''`         | `'/chat'`        | accepted if other checks pass |
| `null`       | `'/chat'`        | accepted if other checks pass |

### **QA Result**

✅ Documentation correctly marks namespace filtering as permissive for missing/falsy `nsp`.

---

## **17. Loop Protection Traceability**

### **Documented Claim**

Packets with the same `senderServer` as local `serverId` are ignored.

### **Source Basis**

```js
if (packet.senderServer === this.serverId) return;
```

Located at:

```txt
redis-adapter.js:60
```

### **Server ID Source**

```js
this.serverId = Math.random().toString(36).substr(2, 9);
```

Located at:

```txt
redis-adapter.js:31
```

### **QA Result**

✅ Loop-protection documentation is source-backed.

### **Security Precision**

Because `serverId` is random metadata and not cryptographic, documentation correctly avoids calling it authentication.

---

## **18. Remote Type Validation Traceability**

### **Documented Claim**

Remote relay delivery requires `room` and `data` to be strings.

### **Source Basis**

```js
if (typeof room !== 'string') return;
if (typeof data !== 'string') return;
```

Located at:

```txt
redis-adapter.js:68–69
```

### **QA Result**

✅ String-only remote relay documentation is source-backed.

### **Important Distinction**

Local broadcast uses `RoomManager.broadcast()` and does not enforce string message type. Remote relay does.

---

## **19. Inbound Non-Recursion Traceability**

### **Documented Claim**

Inbound Redis messages are not republished to Redis.

### **Source Basis**

```js
super.broadcast(room, data, null);
```

Located at:

```txt
redis-adapter.js:72
```

The inbound handler does not call:

```js
this.broadcast(...)
```

### **QA Result**

✅ Relay non-recursion documentation is source-backed.

### **Why This Matters**

This prevents a Redis relay storm where every node republishes every message it receives.

---

## **20. Outbound Broadcast Traceability**

### **Documented Claim**

`broadcast()` sends locally first, then publishes to Redis only if `_ready === true`.

### **Source Basis**

```js
broadcast(room, data, senderSocket = null) {
  // 1) local first
  super.broadcast(room, data, senderSocket);

  // 2) cluster relay
  if (!this._ready) return;

  const packet = JSON.stringify({
    senderServer: this.serverId,
    nsp: this.namespace,
    room,
    data
  });

  try {
    this.pub.publish(this.channel, packet);
  } catch {
    // ignore
  }
}
```

Located at:

```txt
redis-adapter.js:81–100
```

### **Behavior Audit**

| Outbound Behavior                 | Source Lines | Confirmed? |
| --------------------------------- | -----------: | ---------: |
| method signature                  |         `81` |          ✅ |
| local broadcast first             |         `83` |          ✅ |
| readiness gate                    |         `86` |          ✅ |
| relay packet serialization        |      `88–93` |          ✅ |
| Redis publish call                |         `96` |          ✅ |
| synchronous publish error ignored |      `95–99` |          ✅ |

### **QA Result**

✅ Outbound broadcast documentation is source-backed.

---

## **21. Relay Packet Traceability**

### **Documented Packet Shape**

```js
{
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
}
```

### **Source Basis**

```js
const packet = JSON.stringify({
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
});
```

Located at:

```txt
redis-adapter.js:88–93
```

### **QA Result**

✅ Redis relay packet documentation is source-backed.

### **Absent Fields**

Because no other fields are included, documentation correctly excludes:

| Field       | Present in Source? |
| ----------- | -----------------: |
| `version`   |                 No |
| `type`      |                 No |
| `event`     |                 No |
| `ackId`     |                 No |
| `socketId`  |                 No |
| `userId`    |                 No |
| `timestamp` |                 No |
| `ttl`       |                 No |
| `signature` |                 No |

---

## **22. Publish Error Traceability**

### **Documented Claim**

Synchronous `pub.publish()` errors are caught and ignored.

### **Source Basis**

```js
try {
  this.pub.publish(this.channel, packet);
} catch {
  // ignore
}
```

Located at:

```txt
redis-adapter.js:95–99
```

### **Important Precision**

The `JSON.stringify(...)` call occurs before the `try/catch`.

```js
const packet = JSON.stringify(...)
```

Located at:

```txt
redis-adapter.js:88–93
```

Therefore, documentation correctly states:

| Failure                           | Caught by Publish Catch? |
| --------------------------------- | -----------------------: |
| synchronous `pub.publish()` throw |                      Yes |
| `JSON.stringify()` error          |                       No |
| async publish rejection           |       Not awaited/caught |

---

## **23. Close Method Traceability**

### **Documented Claim**

`close()` calls optional `quit()` methods on Redis clients and catches synchronous errors.

### **Source Basis**

```js
close() {
  try { this.pub.quit?.(); } catch {}
  try { this.sub.quit?.(); } catch {}
}
```

Located at:

```txt
redis-adapter.js:102–105
```

### **QA Result**

✅ Shutdown documentation is source-backed.

### **Non-Behavior Confirmed by Absence**

`close()` does not:

| Behavior              | Source Contains? |
| --------------------- | ---------------: |
| `await`               |               No |
| `this.rooms.clear()`  |               No |
| `this._ready = false` |               No |
| `removeListener()`    |               No |
| `unsubscribe()`       |               No |
| `emit('close')`       |               No |

---

## **24. RoomManager Broadcast Traceability**

### **Documented Claim**

Local room broadcast calls `socket.rawSend(message)` for each local member, excluding `senderSocket` when provided.

### **Source Basis**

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

Located at:

```txt
room-manager.js:54–61
```

### **QA Result**

✅ Sender-exclusion and raw-send documentation is source-backed.

---

## **25. Local Presence Traceability**

### **Documented Claim**

Presence methods are local-only.

### **Source Basis**

`RoomManager` uses:

```js
this.rooms = new Map();
```

Located at:

```txt
room-manager.js:6–8
```

Membership methods read or mutate that local `Map`:

| Method       | Source Lines |
| ------------ | -----------: |
| `join()`     |      `10–13` |
| `leave()`    |      `15–20` |
| `leaveAll()` |      `22–29` |
| `has()`      |      `31–34` |
| `size()`     |      `36–39` |
| `members()`  |      `41–44` |
| `allRooms()` |      `46–48` |

### **QA Result**

✅ Documentation correctly states that these APIs do not query Redis or other nodes.

---

## **26. Non-Feature Traceability**

This section verifies that major non-features are not present in source.

| Non-Feature               | Source Check                                                   |   Result |
| ------------------------- | -------------------------------------------------------------- | -------: |
| distributed presence      | no Redis membership writes/reads; comment says not implemented | ✅ Absent |
| global `size()`           | no override of `size()` in `RedisClusterAdapter`               | ✅ Absent |
| global `members()`        | no override of `members()`                                     | ✅ Absent |
| direct socket routing     | no `direct()` method                                           | ✅ Absent |
| ack relay                 | no ack maps, ack IDs, response channels                        | ✅ Absent |
| durable queue             | no queue/persistence/retry storage                             | ✅ Absent |
| adapter metrics           | no counters/hooks/events                                       | ✅ Absent |
| adapter `ready` event     | no adapter event emitter or `emit()` call                      | ✅ Absent |
| binary relay              | inbound `data` must be string                                  | ✅ Absent |
| payload authentication    | no signature/HMAC/token check                                  | ✅ Absent |
| event-envelope validation | `data` is never parsed as event packet                         | ✅ Absent |

### **QA Result**

✅ Non-feature documentation is accurate and should remain explicit.

---

## **27. Documentation Claim Classification**

| Claim Type                 | Example                                                 | Status                                        |
| -------------------------- | ------------------------------------------------------- | --------------------------------------------- |
| Direct source claim        | Constructor defaults                                    | Proven by source                              |
| Derived source claim       | Default channel is `rawnode:ws:rooms`                   | Derived from default prefix + channel formula |
| Absence claim              | No distributed presence                                 | Proven by comment + lack of code              |
| Adjacent integration claim | `EventSocket.to(room).emit()` delegates to room manager | Requires adjacent source                      |
| Operational guidance       | Use explicit prefixes for staging/prod                  | Recommended practice from channel behavior    |
| Security warning           | Redis must be trusted                                   | Derived from lack of payload authentication   |

### **QA Rule**

Documentation must distinguish between:

```txt
what the module does
```

and:

```txt
what operators should do because of what the module does not do
```

---

## **28. High-Risk Documentation Statements to Keep Precise**

| Statement                | Required Precision                                                               |
| ------------------------ | -------------------------------------------------------------------------------- |
| “Redis relay is ready”   | Means `_ready === true`; does not prove publish/delivery success                 |
| “Namespace filtering”    | Rejects truthy mismatches only; missing/falsy `nsp` can pass                     |
| “Sender excluded”        | Local object identity only; not cluster-wide                                     |
| “Local broadcast first”  | Redis publish happens after local broadcast                                      |
| “Publish errors ignored” | Synchronous `pub.publish()` errors only; `JSON.stringify()` happens before catch |
| “Presence”               | Local-only; not distributed                                                      |
| “Close”                  | Best-effort Redis client `quit?.()` only; no room cleanup                        |
| “Redis errors handled”   | Swallowed, not surfaced                                                          |
| “Event packets”          | Adapter relays raw strings; does not parse event envelope                        |

---

## **29. Source-Backed Behavior Checklist**

Use this checklist after any code change.

```txt
[ ] RedisClusterAdapter still extends RoomManager.
[ ] Constructor defaults are unchanged or documented.
[ ] namespace still uses meta.namespace || '/'.
[ ] channel still uses `${prefix}ws:rooms`.
[ ] pub and sub still use createClient(options).
[ ] _ready still starts false.
[ ] subscriber ready still sets _ready and subscribes.
[ ] subscriber message handler still filters exact channel.
[ ] Redis error handlers are still documented correctly.
[ ] _handleClusterPayload still parses JSON.
[ ] same senderServer is still ignored.
[ ] namespace filter behavior is still documented exactly.
[ ] room and data type checks are still documented exactly.
[ ] inbound relay still uses super.broadcast(), not this.broadcast().
[ ] outbound broadcast still local-first.
[ ] outbound publish still readiness-gated.
[ ] close() behavior is still best-effort and documented.
[ ] non-features remain explicitly documented.
```

---

## **30. Documentation QA Findings**

| Area                 | QA Finding                                                     |
| -------------------- | -------------------------------------------------------------- |
| Export surface       | Accurate: one class export                                     |
| Constructor          | Accurate: defaults and fields are source-backed                |
| Redis client wiring  | Accurate: two clients with same options                        |
| Readiness            | Accurate with caveat that `_ready` does not guarantee delivery |
| Channel              | Accurate: `${prefix}ws:rooms`                                  |
| Namespace            | Accurate: permissive for missing/falsy `nsp`                   |
| Local broadcast      | Accurate: inherited `RoomManager.broadcast()`                  |
| Sender exclusion     | Accurate: local object identity only                           |
| Redis relay packet   | Accurate: four fields only                                     |
| Inbound relay        | Accurate: parse/filter/validate/local broadcast                |
| Presence             | Accurate: local-only                                           |
| Direct routing       | Accurate: absent                                               |
| Ack relay            | Accurate: absent                                               |
| Error behavior       | Accurate: mostly silent                                        |
| Shutdown             | Accurate: best-effort optional `quit()` calls                  |
| Operational guidance | Consistent with source behavior                                |

---

## **31. Recommended Doc Maintenance Process**

When source changes, update docs in this order:

1. Re-read `redis-adapter.js`.
2. Re-read `room-manager.js`.
3. Verify constructor defaults.
4. Verify Redis packet shape.
5. Verify inbound acceptance/rejection rules.
6. Verify local-first broadcast order.
7. Verify `close()` behavior.
8. Update examples.
9. Update troubleshooting.
10. Update security notes.
11. Update non-feature list.
12. Update this traceability matrix.

### **Reason**

Most dangerous documentation drift will happen in these areas:

| Drift Area              | Risk                                            |
| ----------------------- | ----------------------------------------------- |
| namespace filtering     | unintended cross-namespace delivery assumptions |
| readiness               | false delivery guarantees                       |
| payload type validation | remote delivery failures                        |
| Redis error handling    | missing operational alerts                      |
| distributed presence    | accidental overclaiming                         |
| direct routing          | WebRTC integration confusion                    |
| `close()` behavior      | shutdown misunderstanding                       |

---

## **32. Maintainer Diff Review Prompts**

Use these prompts when reviewing a pull request that touches `redis-adapter.js`.

| Prompt                                               | Why It Matters                                 |
| ---------------------------------------------------- | ---------------------------------------------- |
| Did the channel formula change?                      | Affects every cluster deployment               |
| Did the packet shape change?                         | Affects mixed-version compatibility            |
| Did the namespace condition change?                  | Affects routing and security assumptions       |
| Did local-first broadcast order change?              | Affects delivery behavior during Redis failure |
| Did `broadcast()` become async?                      | Affects `EventSocket` call sites               |
| Did `close()` become async?                          | Affects shutdown examples                      |
| Were Redis errors surfaced differently?              | Affects process behavior and observability     |
| Was distributed presence added?                      | Requires new API and consistency docs          |
| Was `direct()` added?                                | Requires WebRTC and routing documentation      |
| Was `data` validation changed?                       | Requires wire protocol update                  |
| Was `super.broadcast()` replaced in inbound handler? | Could create relay recursion                   |

---

## **33. Chapter 19 Key Takeaways**

| Topic             | QA Conclusion                                                                                                           |   |                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- | - | ------------------------------------------------------- |
| source mapping    | Core documentation is traceable to `redis-adapter.js` and `room-manager.js`                                             |   |                                                         |
| public export     | `RedisClusterAdapter` only                                                                                              |   |                                                         |
| constructor       | defaults, fields, and Redis client creation are source-backed                                                           |   |                                                         |
| channel           | `${prefix}ws:rooms` is source-backed                                                                                    |   |                                                         |
| namespace         | `meta.namespace                                                                                                         |   | '/'` and permissive inbound filtering are source-backed |
| readiness         | `_ready` is source-backed but should be described narrowly                                                              |   |                                                         |
| local rooms       | inherited local `Map` behavior is source-backed                                                                         |   |                                                         |
| broadcast         | local-first and readiness-gated Redis publish are source-backed                                                         |   |                                                         |
| inbound relay     | parse/filter/type-check/local broadcast behavior is source-backed                                                       |   |                                                         |
| failure semantics | silent Redis errors and malformed payload ignores are source-backed                                                     |   |                                                         |
| shutdown          | optional `quit?.()` calls only are source-backed                                                                        |   |                                                         |
| non-features      | distributed presence, direct routing, ack relay, durable delivery, and metrics are absent                               |   |                                                         |
| maintenance       | future documentation must update whenever channel, packet shape, readiness, namespace, error, or close behavior changes |   |                                                         |

---

Reply: “Begin Chapter 20” to continue.
