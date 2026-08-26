# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 11 — Production Validation, Contract Tests, and Deployment Audit**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Summary**

This chapter provides a practical validation plan for `src/ws/skins/events/redis-adapter.js`. It focuses on contract tests, deployment checks, and operational assertions that prove the adapter is wired correctly without inventing behavior beyond the source. The adapter’s production contract is narrow: local room management is inherited from `RoomManager`, Redis Pub/Sub relay is added only through `broadcast()`, inbound relay packets are validated minimally, and `close()` performs best-effort Redis client cleanup.

---

## **2. Validation Goals**

A production validation suite should prove these behaviors:

| Goal                                      | Expected Result                                                            |   |      |
| ----------------------------------------- | -------------------------------------------------------------------------- | - | ---- |
| Construction creates local room state     | `rooms` exists through `RoomManager` inheritance                           |   |      |
| Construction creates Redis clients        | `pub` and `sub` are created through `createClient(options)`                |   |      |
| Channel is deterministic                  | `${prefix}ws:rooms`                                                        |   |      |
| Namespace default is deterministic        | `meta.namespace                                                            |   | '/'` |
| Local broadcast runs first                | room members receive before Redis relay matters                            |   |      |
| Redis relay is readiness-gated            | publish happens only when `_ready === true`                                |   |      |
| Outbound relay shape is stable            | JSON object with `senderServer`, `nsp`, `room`, `data`                     |   |      |
| Inbound self-packets are ignored          | `senderServer === this.serverId` returns early                             |   |      |
| Inbound namespace mismatches are ignored  | truthy mismatched `nsp` returns early                                      |   |      |
| Inbound non-string room/data are ignored  | remote relay requires string `room` and string `data`                      |   |      |
| Inbound valid packets rebroadcast locally | calls parent local broadcast only                                          |   |      |
| Inbound relay does not recurse            | `_handleClusterPayload()` uses `super.broadcast()`, not `this.broadcast()` |   |      |
| Presence remains local                    | inherited `size()`, `members()`, `allRooms()` do not query Redis           |   |      |
| Shutdown is best-effort                   | `close()` calls optional `quit()` methods and does not await them          |   |      |

---

## **3. Test Harness Boundary**

`redis-adapter.js` imports Redis directly:

```js
import { createClient } from '#redis';
```

The module does not expose a dependency-injection parameter for Redis clients. Therefore, tests that need fake Redis clients must provide `#redis` through the runtime’s module aliasing, import-map, bundler, or test-loader setup.

### **Confirmed Test Boundary**

| Test Need                     | Built Into This Module? | Required Test Approach                                     |
| ----------------------------- | ----------------------: | ---------------------------------------------------------- |
| Inject fake publisher         |                      No | Mock or alias `#redis`                                     |
| Inject fake subscriber        |                      No | Mock or alias `#redis`                                     |
| Directly test local rooms     |                     Yes | Use inherited `join()`, `broadcast()`, `size()`            |
| Directly test inbound relay   |       Yes, but internal | Call `_handleClusterPayload()` in focused tests            |
| Observe Redis publish packets |                Indirect | Use fake `pub.publish()` or instrument `rooms.pub.publish` |
| Observe Redis subscription    |                Indirect | Use fake `sub.on('ready')` and `sub.subscribe()`           |

> Warning
> `_handleClusterPayload()` is internal machinery. It is appropriate for contract tests, but application code should use `broadcast()` and room APIs instead.

---

## **4. Minimal Fake Redis Client Shape**

A fake Redis client for this adapter only needs the methods/events that `redis-adapter.js` uses.

```js
class FakeRedisClient {
  constructor() {
    this.handlers = new Map();
    this.published = [];
    this.subscriptions = [];
    this.quitCalled = false;
  }

  on(event, handler) {
    this.handlers.set(event, handler);
    return this;
  }

  emit(event, ...args) {
    const handler = this.handlers.get(event);
    if (handler) handler(...args);
  }

  subscribe(channel) {
    this.subscriptions.push(channel);
  }

  publish(channel, packet) {
    this.published.push({ channel, packet });
  }

  quit() {
    this.quitCalled = true;
  }
}
```

### **Required Behavior Covered**

| Adapter Call                    | Fake Method   |
| ------------------------------- | ------------- |
| `client.on('ready', fn)`        | `on()`        |
| `client.on('message', fn)`      | `on()`        |
| `client.on('error', fn)`        | `on()`        |
| `sub.subscribe(channel)`        | `subscribe()` |
| `pub.publish(channel, packet)`  | `publish()`   |
| `pub.quit?.()` / `sub.quit?.()` | `quit()`      |

---

## **5. Contract Test — Constructor Defaults**

### **Purpose**

Verify default construction values.

### **Expected Defaults**

| Field       | Expected                                         |
| ----------- | ------------------------------------------------ |
| `prefix`    | `'rawnode:'`                                     |
| `namespace` | `'/'`                                            |
| `channel`   | `'rawnode:ws:rooms'`                             |
| `_ready`    | `false`                                          |
| `serverId`  | string                                           |
| `pub`       | Redis client returned by `createClient(options)` |
| `sub`       | Redis client returned by `createClient(options)` |

### **Test Shape**

```js
const rooms = new RedisClusterAdapter();

assert.equal(rooms.prefix, 'rawnode:');
assert.equal(rooms.namespace, '/');
assert.equal(rooms.channel, 'rawnode:ws:rooms');
assert.equal(rooms._ready, false);
assert.equal(typeof rooms.serverId, 'string');
assert.ok(rooms.pub);
assert.ok(rooms.sub);
```

---

## **6. Contract Test — Explicit Prefix and Namespace**

### **Purpose**

Verify constructor metadata and channel computation.

```js
const rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'prod:',
  { namespace: '/chat' }
);

assert.equal(rooms.prefix, 'prod:');
assert.equal(rooms.namespace, '/chat');
assert.equal(rooms.channel, 'prod:ws:rooms');
```

### **Production Relevance**

This test catches deployment mistakes where staging, production, or tenant prefixes are accidentally shared.

---

## **7. Contract Test — Subscriber Ready Event**

### **Purpose**

Verify that subscriber readiness flips `_ready` and subscribes to the computed channel.

### **Expected Behavior**

When `sub` emits `ready`:

```js
this._ready = true;
this.sub.subscribe(this.channel);
```

### **Test Shape**

```js
const rooms = new RedisClusterAdapter({}, 'test:', { namespace: '/' });

assert.equal(rooms._ready, false);

rooms.sub.emit('ready');

assert.equal(rooms._ready, true);
assert.deepEqual(rooms.sub.subscriptions, ['test:ws:rooms']);
```

### **Failure Meaning**

| Failure                  | Likely Cause                                                      |
| ------------------------ | ----------------------------------------------------------------- |
| `_ready` remains false   | subscriber did not emit `ready` or fake client shape is wrong     |
| no subscription recorded | fake client lacks `subscribe()` or ready handler was not attached |
| wrong channel            | prefix mismatch or constructor argument mismatch                  |

---

## **8. Contract Test — Local Broadcast Before Redis Ready**

### **Purpose**

Verify that local delivery works even when Redis relay is not ready.

```js
const rooms = new RedisClusterAdapter();

const received = [];

const socket = {
  rawSend(message) {
    received.push(message);
  }
};

rooms.join('lobby', socket);

rooms.broadcast('lobby', JSON.stringify(['notice', { ok: true }]));

assert.deepEqual(received, [
  '["notice",{"ok":true}]'
]);

assert.equal(rooms._ready, false);
assert.equal(rooms.pub.published.length, 0);
```

### **Expected Result**

| Behavior                      | Expected           |
| ----------------------------- | ------------------ |
| local socket receives message | Yes                |
| Redis publish occurs          | No                 |
| reason                        | `_ready === false` |

---

## **9. Contract Test — Redis Publish After Ready**

### **Purpose**

Verify outbound relay packet shape once `_ready === true`.

```js
const rooms = new RedisClusterAdapter({}, 'test:', {
  namespace: '/chat'
});

rooms.sub.emit('ready');

const msg = JSON.stringify(['chat', { text: 'hello' }]);

rooms.broadcast('lobby', msg);

assert.equal(rooms.pub.published.length, 1);

const publish = rooms.pub.published[0];

assert.equal(publish.channel, 'test:ws:rooms');

const packet = JSON.parse(publish.packet);

assert.equal(packet.senderServer, rooms.serverId);
assert.equal(packet.nsp, '/chat');
assert.equal(packet.room, 'lobby');
assert.equal(packet.data, msg);
```

### **Expected Packet**

```js
{
  senderServer: rooms.serverId,
  nsp: '/chat',
  room: 'lobby',
  data: '["chat",{"text":"hello"}]'
}
```

---

## **10. Contract Test — Sender Exclusion Is Local**

### **Purpose**

Verify that `senderSocket` is excluded on the publishing node.

```js
const rooms = new RedisClusterAdapter();

const receivedA = [];
const receivedB = [];

const socketA = {
  rawSend(message) {
    receivedA.push(message);
  }
};

const socketB = {
  rawSend(message) {
    receivedB.push(message);
  }
};

rooms.join('lobby', socketA);
rooms.join('lobby', socketB);

const msg = JSON.stringify(['chat', { text: 'from A' }]);

rooms.broadcast('lobby', msg, socketA);

assert.deepEqual(receivedA, []);
assert.deepEqual(receivedB, [msg]);
```

### **Expected Result**

| Socket    | Receives? | Why                                 |
| --------- | --------: | ----------------------------------- |
| `socketA` |        No | exact object matches `senderSocket` |
| `socketB` |       Yes | different object in same room       |

---

## **11. Contract Test — Inbound Self-Packet Is Ignored**

### **Purpose**

Verify loop protection.

```js
const rooms = new RedisClusterAdapter({}, 'test:', {
  namespace: '/'
});

const received = [];

rooms.join('lobby', {
  rawSend(message) {
    received.push(message);
  }
});

rooms._handleClusterPayload(JSON.stringify({
  senderServer: rooms.serverId,
  nsp: '/',
  room: 'lobby',
  data: JSON.stringify(['notice', { ok: true }])
}));

assert.deepEqual(received, []);
```

### **Expected Rule**

```js
if (packet.senderServer === this.serverId) return;
```

---

## **12. Contract Test — Inbound Namespace Mismatch Is Ignored**

### **Purpose**

Verify namespace filtering for truthy mismatched namespace values.

```js
const rooms = new RedisClusterAdapter({}, 'test:', {
  namespace: '/chat'
});

const received = [];

rooms.join('lobby', {
  rawSend(message) {
    received.push(message);
  }
});

rooms._handleClusterPayload(JSON.stringify({
  senderServer: 'remote-node',
  nsp: '/admin',
  room: 'lobby',
  data: JSON.stringify(['chat', { text: 'blocked' }])
}));

assert.deepEqual(received, []);
```

### **Expected Rule**

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

---

## **13. Contract Test — Missing Namespace Is Accepted**

### **Purpose**

Verify the exact namespace behavior: missing or falsy `nsp` is not rejected by the adapter’s namespace condition.

```js
const rooms = new RedisClusterAdapter({}, 'test:', {
  namespace: '/chat'
});

const received = [];

rooms.join('lobby', {
  rawSend(message) {
    received.push(message);
  }
});

const msg = JSON.stringify(['legacy', { ok: true }]);

rooms._handleClusterPayload(JSON.stringify({
  senderServer: 'remote-node',
  room: 'lobby',
  data: msg
}));

assert.deepEqual(received, [msg]);
```

### **Security Interpretation**

This confirms that namespace filtering is a routing filter, not a strict authorization boundary.

---

## **14. Contract Test — Inbound Non-String Room Is Ignored**

### **Purpose**

Verify remote type validation for `room`.

```js
const rooms = new RedisClusterAdapter();

const received = [];

rooms.join('123', {
  rawSend(message) {
    received.push(message);
  }
});

rooms._handleClusterPayload(JSON.stringify({
  senderServer: 'remote-node',
  nsp: '/',
  room: 123,
  data: JSON.stringify(['event', {}])
}));

assert.deepEqual(received, []);
```

### **Expected Rule**

```js
if (typeof room !== 'string') return;
```

---

## **15. Contract Test — Inbound Non-String Data Is Ignored**

### **Purpose**

Verify remote type validation for `data`.

```js
const rooms = new RedisClusterAdapter();

const received = [];

rooms.join('lobby', {
  rawSend(message) {
    received.push(message);
  }
});

rooms._handleClusterPayload(JSON.stringify({
  senderServer: 'remote-node',
  nsp: '/',
  room: 'lobby',
  data: { event: 'chat' }
}));

assert.deepEqual(received, []);
```

### **Expected Rule**

```js
if (typeof data !== 'string') return;
```

---

## **16. Contract Test — Inbound Valid Packet Broadcasts Locally**

### **Purpose**

Verify that a valid remote packet is delivered to local members.

```js
const rooms = new RedisClusterAdapter({}, 'test:', {
  namespace: '/chat'
});

const received = [];

rooms.join('lobby', {
  rawSend(message) {
    received.push(message);
  }
});

const msg = JSON.stringify(['chat', { text: 'remote hello' }]);

rooms._handleClusterPayload(JSON.stringify({
  senderServer: 'remote-node',
  nsp: '/chat',
  room: 'lobby',
  data: msg
}));

assert.deepEqual(received, [msg]);
```

### **Expected Behavior**

Valid inbound packets call:

```js
super.broadcast(room, data, null);
```

They do not republish to Redis.

---

## **17. Contract Test — Inbound Relay Does Not Recurse**

### **Purpose**

Verify that receiving a Redis packet does not publish another Redis packet.

```js
const rooms = new RedisClusterAdapter({}, 'test:', {
  namespace: '/'
});

rooms.sub.emit('ready');

const msg = JSON.stringify(['remote', { ok: true }]);

rooms._handleClusterPayload(JSON.stringify({
  senderServer: 'remote-node',
  nsp: '/',
  room: 'lobby',
  data: msg
}));

assert.equal(rooms.pub.published.length, 0);
```

### **Expected Reason**

`_handleClusterPayload()` calls the parent local broadcast method directly:

```js
super.broadcast(room, data, null);
```

It does not call:

```js
this.broadcast(room, data, null);
```

---

## **18. Contract Test — Malformed Payload Is Ignored**

### **Purpose**

Verify that malformed inbound Redis payloads do not throw.

```js
const rooms = new RedisClusterAdapter();

assert.doesNotThrow(() => {
  rooms._handleClusterPayload('not-json');
});
```

### **Expected Behavior**

The handler catches malformed payloads and returns silently.

---

## **19. Contract Test — Local Presence Is Not Distributed**

### **Purpose**

Verify inherited room APIs are local-only.

```js
const nodeA = new RedisClusterAdapter({}, 'test:', {
  namespace: '/'
});

const nodeB = new RedisClusterAdapter({}, 'test:', {
  namespace: '/'
});

const socketA = { rawSend() {} };
const socketB = { rawSend() {} };

nodeA.join('lobby', socketA);
nodeB.join('lobby', socketB);

assert.equal(nodeA.size('lobby'), 1);
assert.equal(nodeB.size('lobby'), 1);

assert.equal(nodeA.members('lobby').includes(socketA), true);
assert.equal(nodeA.members('lobby').includes(socketB), false);
```

### **Expected Result**

Each adapter instance reports only its own local room map.

---

## **20. Contract Test — `close()` Calls Optional Quit Methods**

### **Purpose**

Verify best-effort Redis cleanup.

```js
const rooms = new RedisClusterAdapter();

rooms.close();

assert.equal(rooms.pub.quitCalled, true);
assert.equal(rooms.sub.quitCalled, true);
```

### **Expected Non-Behavior**

`close()` does not:

| Action               | Expected |
| -------------------- | -------: |
| clear `rooms` map    |       No |
| set `_ready = false` |       No |
| remove listeners     |       No |
| await `quit()`       |       No |
| emit close event     |       No |

---

## **21. Deployment Preflight Checklist**

Run these checks before expecting cross-node room broadcast relay.

| Check                                                                    | Expected    |
| ------------------------------------------------------------------------ | ----------- |
| All participating nodes use `RedisClusterAdapter` for the same namespace | Yes         |
| Namespace room manager is replaced before sockets are accepted           | Yes         |
| `rooms.channel` matches across nodes that should communicate             | Yes         |
| `rooms.namespace` matches across nodes for the same logical namespace    | Yes         |
| Redis subscriber supports `.subscribe(channel)`                          | Yes         |
| Redis subscriber emits `ready`                                           | Yes         |
| Redis subscriber emits `message` as `(channel, payload)`                 | Yes         |
| `rooms._ready` becomes `true`                                            | Yes         |
| Room names are strings                                                   | Yes         |
| Broadcast data is a string                                               | Yes         |
| Redis is private/trusted                                                 | Yes         |
| Production monitoring exists outside this adapter                        | Recommended |

---

## **22. Runtime Self-Diagnostic Snippet**

Use this at startup or in a health/debug route.

```js
function inspectRedisRooms(label, rooms) {
  return {
    label,
    constructor: rooms.constructor?.name,
    prefix: rooms.prefix,
    channel: rooms.channel,
    namespace: rooms.namespace,
    ready: rooms._ready,
    localRooms: rooms.allRooms(),
    hasDirectRouting: typeof rooms.direct === 'function'
  };
}

console.log(inspectRedisRooms('chat namespace', chat.rooms));
```

### **Expected for This Adapter**

```js
{
  constructor: 'RedisClusterAdapter',
  prefix: 'rawnode:',
  channel: 'rawnode:ws:rooms',
  namespace: '/chat',
  ready: false, // until subscriber ready
  localRooms: [],
  hasDirectRouting: false
}
```

---

## **23. Production Smoke Test — Two-Node Broadcast**

### **Scenario**

Validate that Node A can relay a room message to Node B.

### **Node A Setup**

```js
const roomsA = new RedisClusterAdapter(redisOptions, 'prod:', {
  namespace: '/chat'
});
```

### **Node B Setup**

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

### **Broadcast**

```js
const msg = JSON.stringify(['chat:test', {
  text: 'hello from node A'
}]);

roomsA.broadcast('lobby', msg);
```

### **Expected Conditions**

| Condition                               | Expected                             |
| --------------------------------------- | ------------------------------------ |
| `roomsA.channel === roomsB.channel`     | `true`                               |
| `roomsA.namespace === roomsB.namespace` | `true`                               |
| `roomsA._ready`                         | `true` before cross-node expectation |
| `roomsB._ready`                         | `true` before cross-node expectation |
| Node B has local member in `lobby`      | `true`                               |
| Node B receives raw message string      | `true`                               |

---

## **24. Production Smoke Test — Namespace Isolation**

### **Scenario**

Verify that `/admin` does not receive `/chat` broadcasts when `nsp` is present.

```js
const chatRooms = new RedisClusterAdapter(redisOptions, 'prod:', {
  namespace: '/chat'
});

const adminRooms = new RedisClusterAdapter(redisOptions, 'prod:', {
  namespace: '/admin'
});

const received = [];

adminRooms.join('lobby', {
  rawSend(message) {
    received.push(message);
  }
});

adminRooms._handleClusterPayload(JSON.stringify({
  senderServer: 'chat-node',
  nsp: '/chat',
  room: 'lobby',
  data: JSON.stringify(['chat:test', {}])
}));

assert.deepEqual(received, []);
```

### **Expected Result**

A truthy mismatched namespace is ignored.

---

## **25. Production Smoke Test — Prefix Isolation**

### **Scenario**

Verify that staging and production do not share a Redis channel.

```js
const prodRooms = new RedisClusterAdapter(redisOptions, 'prod:', {
  namespace: '/'
});

const stagingRooms = new RedisClusterAdapter(redisOptions, 'staging:', {
  namespace: '/'
});

assert.equal(prodRooms.channel, 'prod:ws:rooms');
assert.equal(stagingRooms.channel, 'staging:ws:rooms');
assert.notEqual(prodRooms.channel, stagingRooms.channel);
```

### **Expected Result**

Different prefixes produce different channels.

---

## **26. Risk Register for Production Reviews**

| Risk                                  | Cause                                   | Detection                                 | Mitigation                                      |
| ------------------------------------- | --------------------------------------- | ----------------------------------------- | ----------------------------------------------- |
| remote broadcasts missing             | `_ready === false`                      | inspect `_ready`, Redis subscription logs | ensure subscriber emits `ready`                 |
| wrong environment receives broadcasts | shared prefix                           | compare channels                          | use environment-specific prefixes               |
| wrong namespace receives broadcasts   | missing/falsy `nsp` in external payload | inspect Pub/Sub payloads                  | enforce strict publisher validation             |
| remote packet ignored                 | non-string `room` or `data`             | inspect packet shape                      | standardize string room and event packet        |
| local presence misread as global      | inherited local `RoomManager` methods   | compare per-node counts                   | build separate presence layer                   |
| Redis errors invisible                | no-op `error` handlers                  | external Redis monitoring                 | instrument client/deployment layer              |
| relay publish failure silent          | publish errors ignored/not awaited      | instrument `publish()`                    | external metrics/logging                        |
| duplicate application delivery        | multiple send paths                     | trace send calls                          | use one broadcast path                          |
| WebRTC direct fallback unavailable    | no `direct()` method                    | `typeof adapter.direct`                   | use separate direct-routing adapter if required |
| shutdown not awaited                  | `close()` is synchronous best-effort    | inspect shutdown sequence                 | coordinate Redis shutdown externally            |

---

## **27. CI Checklist**

| Test Category                | Required Assertions                                |
| ---------------------------- | -------------------------------------------------- |
| constructor defaults         | prefix, namespace, channel, `_ready`               |
| constructor explicit args    | custom prefix and namespace                        |
| readiness                    | subscriber `ready` flips `_ready` and subscribes   |
| local room membership        | `join()`, `leave()`, `leaveAll()`, `size()`        |
| local broadcast              | socket receives through `rawSend()`                |
| sender exclusion             | sender skipped locally                             |
| relay readiness gate         | no publish before `_ready`                         |
| relay packet shape           | `senderServer`, `nsp`, `room`, `data`              |
| inbound loop protection      | same `senderServer` ignored                        |
| inbound namespace filter     | truthy mismatched `nsp` ignored                    |
| inbound type checks          | non-string `room` or `data` ignored                |
| inbound valid packet         | local broadcast occurs                             |
| inbound recursion prevention | no publish from `_handleClusterPayload()`          |
| malformed payload            | ignored without throw                              |
| close behavior               | optional `quit()` calls made                       |
| local-only presence          | separate adapter instances do not share membership |

---

## **28. Safe Application Wrapper for Validated Broadcasts**

Use a small wrapper to keep application code aligned with the adapter’s relay contract.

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

### **Why This Wrapper Is Safe**

| Adapter Requirement                     | Wrapper Behavior              |
| --------------------------------------- | ----------------------------- |
| remote `room` must be string            | validates `room`              |
| remote `data` must be string            | creates JSON string           |
| event packet shape should be consistent | uses `[event, payload]`       |
| sender exclusion is optional            | passes `senderSocket` through |

---

## **29. Safe Namespace Installation Helper**

The visible source does not provide a formal `io.adapter(...)` installer. If the application uses manual namespace replacement, keep it explicit and early.

```js
export function installRedisRooms(namespace, redisOptions, prefix = 'rawnode:') {
  namespace.rooms = new RedisClusterAdapter(redisOptions, prefix, {
    namespace: namespace.name
  });

  return namespace.rooms;
}
```

### **Usage**

```js
const chat = io.of('/chat');

const rooms = installRedisRooms(chat, redisOptions, 'prod:');

console.log({
  namespace: rooms.namespace,
  channel: rooms.channel
});
```

### **Constraints**

| Constraint                         | Reason                                                          |
| ---------------------------------- | --------------------------------------------------------------- |
| call before sockets connect        | new `EventSocket` instances receive `nsp.rooms` at construction |
| one adapter per namespace          | adapter stores one namespace value                              |
| do not expect distributed presence | inherited methods remain local                                  |
| do not expect `direct()`           | this adapter does not implement it                              |

---

## **30. Audit Questions for Code Review**

Use these questions when reviewing a deployment that uses `RedisClusterAdapter`.

### **Construction**

| Question                                                                         | Correct Answer |
| -------------------------------------------------------------------------------- | -------------- |
| Is the prefix explicit for production?                                           | Prefer yes     |
| Is `meta.namespace` set to the actual namespace?                                 | Yes            |
| Are all nodes in the same logical namespace using the same prefix and namespace? | Yes            |
| Are unrelated environments using different prefixes?                             | Yes            |

### **Payloads**

| Question                                                | Correct Answer             |
| ------------------------------------------------------- | -------------------------- |
| Are room names strings?                                 | Yes                        |
| Is broadcast data a string?                             | Yes                        |
| Is event payload serialized before `broadcast()`?       | Yes                        |
| Are reserved events blocked before raw relay if needed? | Application responsibility |

### **Redis**

| Question                                          | Correct Answer |
| ------------------------------------------------- | -------------- |
| Does the subscriber support `subscribe(channel)`? | Yes            |
| Does it emit `message` as `(channel, payload)`?   | Yes            |
| Are Redis errors monitored outside this adapter?  | Yes            |
| Is Redis trusted/private?                         | Yes            |

### **Presence and Routing**

| Question                                      | Correct Answer            |
| --------------------------------------------- | ------------------------- |
| Is `size()` used only as a local count?       | Yes                       |
| Is `members()` used only for local sockets?   | Yes                       |
| Is direct cross-node socket routing expected? | No, not from this adapter |
| Is distributed presence expected?             | No, not from this adapter |

### **Shutdown**

| Question                                                               | Correct Answer |
| ---------------------------------------------------------------------- | -------------- |
| Are sockets cleaned up with `leaveAll()` or connection close handling? | Yes            |
| Is `close()` called during process shutdown?                           | Yes            |
| Does shutdown depend on `close()` awaiting Redis `quit()`?             | No             |

---

## **31. Deployment Readiness Matrix**

| Area                  | Ready Signal                                       | Not Ready Signal                         |
| --------------------- | -------------------------------------------------- | ---------------------------------------- |
| adapter construction  | `rooms.constructor.name === 'RedisClusterAdapter'` | namespace still has `RoomManager`        |
| channel alignment     | same `rooms.channel` across intended nodes         | prefixes differ unexpectedly             |
| namespace alignment   | same `rooms.namespace` across intended nodes       | namespace mismatch                       |
| Redis subscription    | `_ready === true`                                  | `_ready === false`                       |
| local room membership | `rooms.size(room) > 0` where recipients expected   | remote node has no local members         |
| payload shape         | string `room`, string `data`                       | object `data` or non-string room         |
| security boundary     | Redis private/trusted                              | untrusted producers can publish          |
| presence expectations | local-only metrics                                 | global decisions based on local `size()` |
| shutdown              | `close()` called                                   | Redis clients left unmanaged             |

---

## **32. Chapter 11 Key Takeaways**

| Topic                      | Confirmed Validation Rule                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| test strategy              | mock or alias `#redis`; no built-in Redis injection hook                                                |
| constructor contract       | options, prefix, namespace, serverId, channel, pub/sub, `_ready`                                        |
| local broadcast            | works before Redis readiness                                                                            |
| Redis publish              | requires `_ready === true`                                                                              |
| relay packet               | JSON object with `senderServer`, `nsp`, `room`, `data`                                                  |
| inbound loop protection    | same `senderServer` ignored                                                                             |
| inbound namespace behavior | truthy mismatched `nsp` ignored; missing/falsy `nsp` accepted                                           |
| inbound type checks        | string `room` and string `data` required                                                                |
| inbound delivery           | local parent broadcast only                                                                             |
| recursion prevention       | inbound handler does not call `this.broadcast()`                                                        |
| presence                   | local-only through inherited `RoomManager`                                                              |
| direct routing             | not available                                                                                           |
| shutdown                   | optional `quit()` calls, not awaited                                                                    |
| production audit           | verify prefix, namespace, readiness, payload shape, trusted Redis, and local-only presence expectations |

---

Reply: “Begin Chapter 12” to continue.
