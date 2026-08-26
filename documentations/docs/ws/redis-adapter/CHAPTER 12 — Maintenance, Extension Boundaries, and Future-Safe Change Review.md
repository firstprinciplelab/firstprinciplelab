# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 12 — Maintenance, Extension Boundaries, and Future-Safe Change Review**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Source Availability Note**

Some earlier uploaded files appear expired in the file-search layer. This chapter continues from the available source files for `redis-adapter.js` and its direct integration context. Re-upload expired files if you want them reloaded or re-verified.

---

## **2. Chapter Summary**

This chapter defines how to maintain, extend, and review changes to `RedisClusterAdapter` without accidentally changing its documented contract. The current module is intentionally small: it extends `RoomManager`, keeps membership local, relays broadcasts over one Redis Pub/Sub channel, validates inbound relay packets minimally, and performs best-effort Redis client cleanup. Any change that adds distributed presence, direct routing, stronger delivery guarantees, metrics, stricter validation, or Redis client lifecycle management changes the adapter contract and should be documented as a new behavior.

---

## **3. Current Contract Baseline**

The current adapter contract is:

| Area                        | Current Behavior                                 |   |      |
| --------------------------- | ------------------------------------------------ | - | ---- |
| Main class                  | `RedisClusterAdapter extends RoomManager`        |   |      |
| Membership storage          | Local `Map` inherited from `RoomManager`         |   |      |
| Redis clients               | Two clients from `createClient(options)`         |   |      |
| Redis channel               | `${prefix}ws:rooms`                              |   |      |
| Default prefix              | `'rawnode:'`                                     |   |      |
| Default namespace           | `'/'` through `meta.namespace                    |   | '/'` |
| Outbound order              | Local broadcast first, Redis publish second      |   |      |
| Redis publish gate          | `_ready === true`                                |   |      |
| Relay packet fields         | `senderServer`, `nsp`, `room`, `data`            |   |      |
| Inbound loop protection     | Ignore same `senderServer`                       |   |      |
| Inbound namespace filtering | Ignore truthy mismatched `nsp`                   |   |      |
| Inbound type checks         | Require string `room` and string `data`          |   |      |
| Inbound delivery            | `super.broadcast(room, data, null)`              |   |      |
| Relay recursion             | Not performed                                    |   |      |
| Distributed presence        | Not implemented                                  |   |      |
| Direct socket routing       | Not implemented                                  |   |      |
| Ack relay                   | Not implemented                                  |   |      |
| Error visibility            | Redis errors and malformed payloads are silent   |   |      |
| Shutdown                    | Optional `pub.quit?.()` and `sub.quit?.()` calls |   |      |

---

## **4. Maintenance Principle**

Maintain this module as a **broadcast relay adapter**, not as a general distributed state system.

The adapter’s value is that it is simple and predictable:

```txt
local room state
   +
local broadcast
   +
Redis Pub/Sub relay
```

Any feature that requires global membership, reliable delivery, direct socket addressing, per-message acknowledgements, replay, persistence, or authorization should either be implemented in a separate module or explicitly documented as a breaking expansion of this adapter’s purpose.

---

## **5. Change Impact Matrix**

Use this matrix when reviewing proposed changes.

| Proposed Change                                  | Contract Impact                    | Documentation Required                                           |
| ------------------------------------------------ | ---------------------------------- | ---------------------------------------------------------------- |
| Change default `prefix`                          | Breaking for channel compatibility | Update constructor defaults, channel examples, migration notes   |
| Change channel formula                           | Breaking for all Redis relay users | Update relay chapter, troubleshooting, recipes                   |
| Add Redis key-based presence                     | Major feature expansion            | Add distributed presence API, consistency model, failure modes   |
| Add `direct()`                                   | Major feature expansion            | Document direct routing, socket identity, WebRTC integration     |
| Add ack relay                                    | Major feature expansion            | Document correlation IDs, response paths, timeouts               |
| Add strict namespace rejection for missing `nsp` | Behavior change                    | Update namespace filtering, security notes, legacy compatibility |
| Change `_ready` logic                            | Behavior change                    | Update readiness, startup, troubleshooting                       |
| Await `pub.publish()`                            | Behavior change                    | Update async behavior, error handling, performance               |
| Emit adapter `error` events                      | Behavior change                    | Update events table and operational guidance                     |
| Remove no-op Redis error handlers                | Behavior change                    | Update process-crash and error behavior                          |
| Clear rooms in `close()`                         | Behavior change                    | Update cleanup lifecycle                                         |
| Await Redis `quit()` in `close()`                | Behavior change                    | Update shutdown semantics                                        |
| Change `serverId` generation                     | Compatibility-sensitive            | Update loop protection notes                                     |
| Validate event packet inside `data`              | Behavior change                    | Update payload validation and reserved-event boundaries          |
| Support non-string `data` remotely               | Behavior change                    | Update relay packet schema                                       |
| Add binary relay                                 | Major feature expansion            | Document encoding, client compatibility, backpressure            |

---

## **6. Stable Contract Surfaces**

These are the surfaces application code is most likely to rely on.

| Surface                               | Current Status                | Maintenance Guidance                                     |
| ------------------------------------- | ----------------------------- | -------------------------------------------------------- |
| `RedisClusterAdapter` export          | Stable public export          | Do not rename without migration path                     |
| Constructor signature                 | Stable public API             | Preserve argument order unless major version change      |
| `broadcast(room, data, senderSocket)` | Stable public override        | Preserve local-first behavior unless explicitly breaking |
| `close()`                             | Stable public method          | Document any async change                                |
| inherited room methods                | Public by inheritance         | Keep compatible with `RoomManager`                       |
| `channel`                             | Operational field             | Avoid changing formula silently                          |
| `namespace`                           | Operational field             | Preserve default unless documented                       |
| `prefix`                              | Operational field             | Preserve default unless documented                       |
| `pub` / `sub`                         | Exposed implementation fields | Treat carefully; code may inspect or instrument them     |
| `_ready`                              | Internal by convention        | Do not promote as stable without formal readiness API    |
| `_handleClusterPayload()`             | Internal method               | Do not require application use                           |

---

## **7. Non-Stable Internals**

These fields and methods are visible because JavaScript object properties are public, but they should remain internal by convention unless deliberately formalized.

| Internal                         | Current Purpose               | Risk If Changed                            |
| -------------------------------- | ----------------------------- | ------------------------------------------ |
| `_ready`                         | Redis publish readiness gate  | Monitoring or diagnostics may depend on it |
| `_handleClusterPayload(payload)` | Inbound Redis packet handling | Tests may call it directly                 |
| `serverId`                       | Loop protection identity      | Affects duplicate suppression              |
| `pub`                            | Redis publisher client        | Instrumentation may wrap `publish()`       |
| `sub`                            | Redis subscriber client       | Instrumentation may inspect subscriptions  |
| Redis event handlers             | Internal lifecycle wiring     | Changes affect startup and observability   |

> Warning
> Internal does not mean irrelevant. Because this adapter has no formal readiness or metrics API, production users may inspect `_ready`, `pub`, or `sub` for diagnostics.

---

## **8. Extension Boundary: Distributed Presence**

### **Current State**

Distributed presence is not implemented.

Inherited methods remain local:

```js
size(room)
members(room)
allRooms()
```

### **Do Not Document Unless Code Adds It**

Do not claim support for:

| Feature                   |    Current Status |
| ------------------------- | ----------------: |
| global room size          | ❌ Not implemented |
| global room members       | ❌ Not implemented |
| global room list          | ❌ Not implemented |
| Redis membership keys     | ❌ Not implemented |
| join/leave Pub/Sub events | ❌ Not implemented |
| stale presence cleanup    | ❌ Not implemented |
| heartbeat-based presence  | ❌ Not implemented |

### **If Added Later**

A distributed presence implementation must document:

| Required Topic            | Why                                               |
| ------------------------- | ------------------------------------------------- |
| membership storage format | Defines Redis key schema                          |
| join/leave write path     | Defines state mutation                            |
| disconnect cleanup        | Prevents stale members                            |
| process crash behavior    | Defines consistency limits                        |
| TTL/heartbeat strategy    | Handles dead nodes                                |
| local vs global API names | Avoids changing existing local semantics silently |
| performance cost          | Presence queries may become Redis operations      |
| security assumptions      | Presence records may expose socket/user metadata  |

---

## **9. Extension Boundary: Direct Socket Routing**

### **Current State**

`RedisClusterAdapter` does not implement:

```js
direct()
```

### **Do Not Document Unless Code Adds It**

Do not claim support for:

| Feature                             |    Current Status |
| ----------------------------------- | ----------------: |
| `adapter.direct(socketId, message)` | ❌ Not implemented |
| remote socket lookup                | ❌ Not implemented |
| socket ID ownership map             | ❌ Not implemented |
| directed Redis channel per node     | ❌ Not implemented |
| direct WebRTC signaling relay       | ❌ Not implemented |
| direct ack response                 | ❌ Not implemented |

### **If Added Later**

A direct routing feature must document:

| Required Topic             | Why                                            |
| -------------------------- | ---------------------------------------------- |
| method signature           | Defines public API                             |
| target identity            | Socket ID, user ID, or other route key         |
| ownership discovery        | How a node finds the target                    |
| failure response           | What happens if target is absent               |
| cross-node loop protection | Prevents relay cycles                          |
| serialization format       | Defines Redis payload                          |
| WebRTC integration         | Needed because signaling checks for `direct()` |
| security model             | Prevents spoofed direct sends                  |

---

## **10. Extension Boundary: Acknowledgement Relay**

### **Current State**

Room broadcasts are raw one-way messages. The adapter does not maintain ack callbacks, ack IDs, response channels, or request/reply state.

### **Do Not Document Unless Code Adds It**

Do not claim support for:

| Feature                    |    Current Status |
| -------------------------- | ----------------: |
| room broadcast callback    | ❌ Not implemented |
| Redis ack response channel | ❌ Not implemented |
| distributed ack ID map     | ❌ Not implemented |
| timeout handling           | ❌ Not implemented |
| request/reply relay        | ❌ Not implemented |
| delivery confirmation      | ❌ Not implemented |

### **If Added Later**

A relay ack feature must document:

| Required Topic            | Why                              |
| ------------------------- | -------------------------------- |
| callback signature        | Defines application API          |
| ack ID generation         | Avoids collisions                |
| response routing          | Determines where replies go      |
| timeout behavior          | Prevents leaked callbacks        |
| multi-recipient semantics | Clarifies one ack vs many acks   |
| failure behavior          | Defines missed remote replies    |
| memory cleanup            | Prevents unbounded callback maps |

---

## **11. Extension Boundary: Reliability Guarantees**

### **Current State**

The adapter does not provide delivery guarantees. It calls `pub.publish()` when ready and does not await or retry the result.

### **Current Non-Guarantees**

| Guarantee                     |                 Current Status |
| ----------------------------- | -----------------------------: |
| Redis publish confirmation    |              ❌ Not implemented |
| retry on failure              |              ❌ Not implemented |
| durable queue                 |              ❌ Not implemented |
| replay after reconnect        |              ❌ Not implemented |
| exactly-once delivery         |              ❌ Not implemented |
| at-least-once delivery        |              ❌ Not implemented |
| message ordering across nodes | ❌ Not specified by this module |
| publish latency measurement   |              ❌ Not implemented |

### **If Added Later**

Reliability features must document:

| Required Topic          | Why                                      |
| ----------------------- | ---------------------------------------- |
| delivery model          | At-most-once, at-least-once, best-effort |
| retry policy            | Controls duplicate risk                  |
| queue limits            | Prevents memory growth                   |
| persistence layer       | Defines durability                       |
| ordering scope          | Per room, per node, per channel          |
| duplicate handling      | Important for clients                    |
| failure visibility      | Logs, metrics, events                    |
| shutdown drain behavior | Determines graceful shutdown semantics   |

---

## **12. Extension Boundary: Observability**

### **Current State**

The adapter does not emit its own events and swallows Redis client `error` events with no-op handlers.

### **Current Observability Limits**

| Signal                       | Current Adapter Support |
| ---------------------------- | ----------------------: |
| adapter `ready` event        |                    ❌ No |
| adapter `error` event        |                    ❌ No |
| adapter `close` event        |                    ❌ No |
| publish success metric       |                    ❌ No |
| publish failure metric       |                    ❌ No |
| malformed payload metric     |                    ❌ No |
| remote relay received metric |                    ❌ No |
| local fanout count metric    |                    ❌ No |

### **If Added Later**

Observability must document:

| Signal                      | Required Detail                               |
| --------------------------- | --------------------------------------------- |
| event names                 | Exact names and payloads                      |
| metric counters             | Increment points and labels                   |
| error propagation           | Whether Redis errors are emitted or swallowed |
| readiness state             | Public event or method                        |
| malformed payload reporting | Whether payload content is exposed            |
| performance overhead        | Cost in hot broadcast paths                   |

> Warning
> Adding adapter-level events changes operational behavior. It may also change process-crash behavior if Redis `error` events are no longer swallowed.

---

## **13. Extension Boundary: Payload Validation**

### **Current State**

Inbound Redis relay validation checks only:

```js
typeof room === 'string'
typeof data === 'string'
```

It does not parse `data` as an event envelope.

### **Current Non-Validation**

| Field / Structure        | Current Validation                 |
| ------------------------ | ---------------------------------- |
| `event` inside `data`    | None                               |
| `data` JSON array shape  | None                               |
| reserved event names     | None                               |
| payload schema           | None                               |
| room naming convention   | None beyond inbound string type    |
| maximum payload size     | None                               |
| maximum room name length | None                               |
| `senderServer` format    | None                               |
| `nsp` format             | None beyond comparison when truthy |

### **If Added Later**

Stricter validation must document:

| Topic                   | Why                                                |
| ----------------------- | -------------------------------------------------- |
| validation timing       | Before publish, after receive, or both             |
| rejection behavior      | Silent ignore, throw, close, or emit error         |
| backward compatibility  | Existing publishers may send loose payloads        |
| reserved event handling | Avoids bypassing `EventSocket.emit()` restrictions |
| max size limits         | Impacts large payload users                        |
| schema errors           | Needed for debugging                               |

---

## **14. Extension Boundary: Redis Client Lifecycle**

### **Current State**

The adapter creates both Redis clients in the constructor:

```js
this.pub = createClient(options);
this.sub = createClient(options);
```

It does not call `connect()`, accept prebuilt clients, accept separate publisher/subscriber options, or expose async readiness.

### **Potential Changes and Required Documentation**

| Change                          | Required Documentation                          |
| ------------------------------- | ----------------------------------------------- |
| accept external clients         | ownership, `close()` behavior, required methods |
| accept separate pub/sub clients | constructor signature and option precedence     |
| call `connect()` explicitly     | async lifecycle and error behavior              |
| expose `ready()` Promise        | timing, rejection, idempotence                  |
| support reconnection hooks      | relay behavior during reconnect                 |
| support unsubscribe             | channel cleanup behavior                        |
| await `quit()`                  | `close()` becomes async or returns Promise      |
| support Redis cluster Pub/Sub   | driver requirements and subscription behavior   |

---

## **15. Extension Boundary: Channel and Namespace Strategy**

### **Current State**

The channel is:

```js
`${prefix}ws:rooms`
```

The namespace is packet metadata:

```js
nsp: this.namespace
```

Inbound filtering rejects only truthy mismatched `nsp`.

### **Safe Change Rules**

| Rule                                                   | Rationale                                                |
| ------------------------------------------------------ | -------------------------------------------------------- |
| Preserve default channel unless intentionally breaking | Existing nodes expect `rawnode:ws:rooms`                 |
| Preserve packet field names unless versioned           | Remote nodes parse `senderServer`, `nsp`, `room`, `data` |
| Do not silently tighten `nsp` handling                 | Missing/falsy `nsp` currently passes                     |
| Do not silently remove `nsp`                           | Namespace isolation depends on it                        |
| Do not silently change prefix semantics                | Deployment isolation depends on it                       |

### **If Versioning Is Added**

A versioned packet might include a field such as:

```js
{
  version: 1,
  senderServer,
  nsp,
  room,
  data
}
```

But this is not present in current code and must not be documented as current behavior.

---

## **16. Migration Risk: Tightening Namespace Filtering**

### **Current Behavior**

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

Missing or falsy `packet.nsp` values are accepted if `room` and `data` are valid strings.

### **Potential Future Behavior**

A stricter version might require:

```js
if (packet.nsp !== this.namespace) return;
```

### **Migration Impact**

| Existing Packet                | Current Behavior | Strict Behavior |
| ------------------------------ | ---------------: | --------------: |
| `{ nsp: '/chat' }` on `/chat`  |         Accepted |        Accepted |
| `{ nsp: '/admin' }` on `/chat` |         Rejected |        Rejected |
| missing `nsp`                  |         Accepted |        Rejected |
| `nsp: ''`                      |         Accepted |        Rejected |
| `nsp: null`                    |         Accepted |        Rejected |

> Warning
> This would be a compatibility change. Legacy publishers that omit `nsp` would stop delivering messages.

---

## **17. Migration Risk: Making `close()` Async**

### **Current Behavior**

```js
close() {
  try { this.pub.quit?.(); } catch {}
  try { this.sub.quit?.(); } catch {}
}
```

`close()` returns `undefined` and does not await anything.

### **Potential Future Behavior**

```js
async close() {
  await this.pub.quit?.();
  await this.sub.quit?.();
}
```

### **Migration Impact**

| Concern              | Current               | Async Future                    |
| -------------------- | --------------------- | ------------------------------- |
| return type          | `undefined`           | `Promise`                       |
| shutdown timing      | immediate return      | caller may need `await`         |
| error propagation    | sync errors swallowed | errors may reject unless caught |
| tests                | simple call           | async assertions                |
| application shutdown | fire-and-forget       | coordinated shutdown possible   |

> Warning
> If `close()` becomes async, update every recipe, shutdown example, and troubleshooting note.

---

## **18. Migration Risk: Awaiting `pub.publish()`**

### **Current Behavior**

```js
try {
  this.pub.publish(this.channel, packet);
} catch {
  // ignore
}
```

The result is not awaited.

### **Potential Future Behavior**

```js
await this.pub.publish(this.channel, packet);
```

### **Migration Impact**

| Concern               | Current                 | Awaited Future                      |
| --------------------- | ----------------------- | ----------------------------------- |
| `broadcast()` return  | `undefined`             | likely `Promise`                    |
| latency               | does not wait for Redis | waits for Redis client result       |
| publish errors        | mostly silent           | may reject or require catch         |
| hot path              | synchronous-looking     | async                               |
| local-first semantics | local first             | can remain local first              |
| application callers   | no `await` needed       | may need `await` or fire-and-forget |

> Warning
> Turning `broadcast()` into an async method would be a major public API change because `EventSocket.to(room).emit(...)` currently calls it synchronously.

---

## **19. Migration Risk: Supporting Non-String Data**

### **Current Behavior**

Remote relay requires:

```js
typeof data === 'string'
```

### **Potential Future Behavior**

The adapter could serialize or normalize object payloads before relay.

### **Migration Impact**

| Concern                                    | Current                           | Expanded Future                |
| ------------------------------------------ | --------------------------------- | ------------------------------ |
| remote validation                          | string only                       | string/object/binary possible  |
| client receive type                        | raw string                        | may vary                       |
| event packet format                        | caller-controlled                 | adapter-controlled             |
| compatibility with `EventSocket.rawSend()` | string expected for event packets | broader but less deterministic |
| binary safety                              | not handled                       | requires encoding rules        |

> Warning
> Supporting non-string data requires a documented wire format. Do not rely on implicit JSON behavior.

---

## **20. Migration Risk: Adding Adapter Events**

### **Current Behavior**

No adapter-level events are emitted.

### **Potential Event Names**

These are examples of names that could be added later, not current behavior:

```txt
ready
error
publish
relay
malformed
close
```

### **Required Documentation If Added**

| Event       | Must Document                                     |
| ----------- | ------------------------------------------------- |
| `ready`     | when it fires, whether it can fire multiple times |
| `error`     | Redis errors vs adapter errors                    |
| `publish`   | payload shape and performance cost                |
| `relay`     | remote packet shape                               |
| `malformed` | whether raw payload is included                   |
| `close`     | shutdown semantics                                |

> Warning
> Do not document these as current events. The current adapter emits none.

---

## **21. Maintenance Checklist Before Editing Code**

Before changing `redis-adapter.js`, answer these questions.

| Question                                            | Why It Matters                                           |
| --------------------------------------------------- | -------------------------------------------------------- |
| Does this change alter local-first broadcast order? | Existing behavior sends locally before Redis             |
| Does this change alter channel naming?              | Nodes must agree on channel                              |
| Does this change alter packet fields?               | Remote nodes parse existing fields                       |
| Does this change alter namespace filtering?         | Existing legacy/malformed packets may behave differently |
| Does this change alter readiness semantics?         | Startup relay behavior may change                        |
| Does this change expose errors?                     | Current adapter is intentionally silent                  |
| Does this change make `broadcast()` async?          | EventSocket call sites may not await it                  |
| Does this change make `close()` async?              | Shutdown examples must change                            |
| Does this change local membership APIs?             | Inherited `RoomManager` contract may change              |
| Does this change direct/WebRTC routing?             | New API documentation required                           |
| Does this change presence scope?                    | Local-only documentation must be revised                 |
| Does this change payload validation?                | Recipes and troubleshooting must update                  |

---

## **22. Documentation Update Checklist After Editing Code**

After any code change, update these sections of the documentation set.

| Code Change Area            | Documentation Sections to Update |
| --------------------------- | -------------------------------- |
| constructor params/defaults | Chapters 2, 3, 10, 11            |
| channel formula             | Chapters 1, 4, 6, 9, 10          |
| namespace logic             | Chapters 4, 6, 8, 9, 11          |
| readiness logic             | Chapters 2, 4, 7, 9, 11          |
| `broadcast()` behavior      | Chapters 3, 4, 5, 7, 8           |
| `_handleClusterPayload()`   | Chapters 3, 4, 8, 9, 11          |
| `close()` behavior          | Chapters 3, 6, 8, 9, 10, 11      |
| Redis errors                | Chapters 7, 8, 9, 10             |
| payload schema              | Chapters 4, 6, 8, 9, 10          |
| distributed presence        | Chapters 5, 7, 10, 12            |
| direct routing              | Chapters 5, 8, 9, 10, 12         |
| testing strategy            | Chapter 11                       |

---

## **23. Release Note Template**

Use this template for changes to `redis-adapter.js`.

```md
## RedisClusterAdapter

### Changed
- ...

### Added
- ...

### Fixed
- ...

### Compatibility
- Channel compatibility:
- Packet compatibility:
- Namespace compatibility:
- Redis client compatibility:
- Runtime compatibility:

### Migration Notes
- ...

### Operational Notes
- ...
```

### **Fields to Always Consider**

| Field                      | Reason                                      |
| -------------------------- | ------------------------------------------- |
| channel compatibility      | Relay depends on shared channel names       |
| packet compatibility       | Nodes parse JSON packet fields              |
| namespace compatibility    | Filtering can silently drop messages        |
| Redis client compatibility | Subscriber must support `subscribe()`       |
| runtime compatibility      | ESM/server-side assumptions                 |
| migration notes            | Users may run mixed versions during deploys |
| operational notes          | Errors may be silent without monitoring     |

---

## **24. Mixed-Version Deployment Review**

When deploying changes across multiple server processes, consider whether old and new nodes can communicate.

### **Current Packet Shape**

```js
{
  senderServer,
  nsp,
  room,
  data
}
```

### **Mixed-Version Compatibility Questions**

| Question                                   | Safe Requirement                                         |
| ------------------------------------------ | -------------------------------------------------------- |
| Do old nodes understand new packet fields? | Extra fields should be harmless                          |
| Do new nodes still accept old packets?     | Required unless migration intentionally breaks           |
| Is `nsp` still optional or now required?   | Must be documented                                       |
| Are `room` and `data` still strings?       | Required for current compatibility                       |
| Has channel naming changed?                | Old and new nodes must share channel or migration bridge |
| Has loop protection changed?               | Avoid duplicate delivery                                 |
| Has inbound handler started republishing?  | Avoid relay storms                                       |
| Has error behavior changed?                | Avoid unexpected process failures                        |

---

## **25. Regression Test Set for Future Changes**

Keep these tests passing unless the change is intentionally breaking.

| Test                         | Expected Current Result                               |
| ---------------------------- | ----------------------------------------------------- |
| default channel              | `rawnode:ws:rooms`                                    |
| explicit prefix channel      | `${prefix}ws:rooms`                                   |
| default namespace            | `'/'`                                                 |
| local broadcast before ready | local delivery succeeds                               |
| no publish before ready      | `pub.publish()` not called                            |
| publish after ready          | packet includes `senderServer`, `nsp`, `room`, `data` |
| same `senderServer` inbound  | ignored                                               |
| truthy namespace mismatch    | ignored                                               |
| missing namespace inbound    | accepted if room/data strings                         |
| non-string inbound room      | ignored                                               |
| non-string inbound data      | ignored                                               |
| valid inbound packet         | local broadcast only                                  |
| inbound does not republish   | no Redis publish from handler                         |
| malformed inbound JSON       | ignored without throw                                 |
| `close()`                    | optional `quit()` calls attempted                     |
| inherited `size()`           | local-only                                            |

---

## **26. Red Flags During Review**

| Red Flag                                                  | Why It Matters                           |
| --------------------------------------------------------- | ---------------------------------------- |
| `this.broadcast()` inside `_handleClusterPayload()`       | Could create Redis relay recursion       |
| Redis publish before local broadcast                      | Changes local-first semantics            |
| removing `_ready` gate                                    | Publishes before subscriber readiness    |
| changing `channel` formula without migration              | Breaks cross-node communication          |
| removing `senderServer`                                   | Breaks loop protection                   |
| accepting arbitrary object `data` remotely without format | Makes wire behavior ambiguous            |
| adding global presence into `size()` silently             | Breaks local-only meaning                |
| making `broadcast()` async silently                       | Breaks synchronous call sites            |
| throwing on malformed Redis payload                       | Changes silent-ignore behavior           |
| removing Redis `error` no-op handlers                     | May expose unhandled EventEmitter errors |
| clearing rooms in `close()`                               | Changes cleanup semantics                |
| using Redis options not passed to both clients            | Changes construction assumptions         |

---

## **27. Safe Refactor Rules**

If refactoring without changing behavior, preserve these invariants.

| Invariant                    | Must Remain True                                   |   |      |
| ---------------------------- | -------------------------------------------------- | - | ---- |
| constructor defaults         | `options = {}`, `prefix = 'rawnode:'`, `meta = {}` |   |      |
| namespace default            | `meta.namespace                                    |   | '/'` |
| channel formula              | `${this.prefix}ws:rooms`                           |   |      |
| local-first broadcast        | `super.broadcast(...)` runs before Redis publish   |   |      |
| readiness gate               | publish skipped when `_ready` is false             |   |      |
| packet fields                | `senderServer`, `nsp`, `room`, `data`              |   |      |
| publish error handling       | synchronous publish errors ignored                 |   |      |
| inbound self-packet handling | same `senderServer` ignored                        |   |      |
| inbound namespace behavior   | truthy mismatched `nsp` ignored                    |   |      |
| inbound type checks          | string `room`, string `data`                       |   |      |
| inbound delivery             | parent local broadcast, not adapter broadcast      |   |      |
| close behavior               | optional `quit()` calls best-effort                |   |      |

---

## **28. Backward-Compatible Improvements**

These changes may be backward-compatible if implemented carefully, but still require documentation updates.

| Improvement                                   | Compatibility Notes                     |
| --------------------------------------------- | --------------------------------------- |
| add optional metrics hooks                    | Avoid changing default silent behavior  |
| add optional stricter validation mode         | Keep default current behavior           |
| add optional external Redis clients           | Preserve existing constructor signature |
| add public `isReady()` method                 | Keep `_ready` behavior unchanged        |
| add `ready` Promise                           | Do not make constructor async           |
| add logging callback option                   | Default should remain no-op             |
| add packet version field                      | Current receivers ignore extra fields   |
| add graceful async close method with new name | Avoid changing `close()` return type    |
| add separate `closeAsync()`                   | Preserves current `close()`             |

### **Example: Public Readiness Helper**

This is an example of a possible future addition, not current behavior:

```js
isReady() {
  return this._ready === true;
}
```

If added, document it as a public compatibility API and keep `_ready` semantics unchanged.

---

## **29. Breaking Changes**

These changes should be treated as breaking unless specifically versioned or migrated.

| Breaking Change                          | Why                                           |
| ---------------------------------------- | --------------------------------------------- |
| change default prefix                    | changes Redis channel                         |
| change channel formula                   | nodes stop communicating                      |
| require `nsp` on inbound packets         | legacy/missing-namespace packets stop working |
| make `broadcast()` async                 | call sites may ignore Promise/error           |
| make `close()` async                     | shutdown behavior changes                     |
| throw on malformed payloads              | current behavior is silent ignore             |
| emit Redis errors by default             | current behavior swallows them                |
| use `this.broadcast()` for inbound relay | can republish and duplicate messages          |
| make `size()` distributed                | changes local-only semantics                  |
| implement `members()` as distributed     | changes return shape and cost                 |
| support binary data without versioning   | changes wire contract                         |
| remove inherited room API                | breaks EventSocket compatibility              |

---

## **30. Recommended Documentation Language for Unimplemented Features**

Use precise language:

| Avoid                                    | Prefer                                                                        |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| “Cluster-aware presence”                 | “Broadcast-only Redis relay; presence is local-only.”                         |
| “Sends to any socket in the cluster”     | “Relays room broadcasts to remote nodes that have local members in the room.” |
| “Redis adapter handles acknowledgements” | “Acknowledgement relay is not implemented in this module.”                    |
| “Namespace isolation is secure”          | “Namespace filtering is a routing filter, not authentication.”                |
| “Redis errors are handled”               | “Redis client `error` events are swallowed by no-op listeners.”               |
| “Graceful shutdown waits for Redis”      | “`close()` calls optional `quit()` methods and does not await them.”          |
| “Supports Redis cluster Pub/Sub”         | “The subscriber client must support `subscribe(channel)`.”                    |

---

## **31. Maintainer Checklist**

Before merging a change to this module:

| Check                                        | Pass Criteria                               |
| -------------------------------------------- | ------------------------------------------- |
| source behavior matches documentation        | No invented APIs or stale descriptions      |
| constructor defaults unchanged or documented | Defaults table updated                      |
| public methods documented                    | Signature, params, return, side effects     |
| inherited behavior still correct             | `RoomManager` relationship documented       |
| Redis packet shape verified                  | Packet reference updated                    |
| namespace behavior verified                  | Missing/falsy `nsp` behavior documented     |
| local-first behavior verified                | Broadcast lifecycle unchanged or documented |
| error behavior verified                      | Silent vs emitted behavior updated          |
| close behavior verified                      | Awaiting/cleanup semantics updated          |
| tests updated                                | Contract tests reflect current behavior     |
| recipes updated                              | Examples still copy/paste-safe              |
| troubleshooting updated                      | Symptoms map to actual behavior             |
| security notes updated                       | Trust model remains accurate                |
| compatibility notes updated                  | Mixed-version behavior considered           |

---

## **32. Chapter 12 Key Takeaways**

| Topic                   | Maintenance Rule                                                                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| module identity         | Keep it documented as a broadcast-only Redis room adapter                                                         |
| membership              | Local-only unless code explicitly adds distributed presence                                                       |
| direct routing          | Not supported unless a real `direct()` API is added                                                               |
| ack relay               | Not supported unless correlation and response routing are added                                                   |
| readiness               | `_ready` currently gates Redis publish                                                                            |
| channel compatibility   | `${prefix}ws:rooms` is central to cross-node relay                                                                |
| namespace compatibility | Current filter accepts missing/falsy `nsp`                                                                        |
| payload compatibility   | Remote relay currently requires string `room` and string `data`                                                   |
| error behavior          | Redis errors and malformed payloads are currently silent                                                          |
| shutdown                | `close()` is currently best-effort and synchronous                                                                |
| future changes          | Treat async behavior, global presence, direct routing, stricter validation, and observability as contract changes |
| documentation rule      | Document only executable behavior; label future examples as non-current behavior                                  |

---

Reply: “Begin Chapter 13” to continue.
