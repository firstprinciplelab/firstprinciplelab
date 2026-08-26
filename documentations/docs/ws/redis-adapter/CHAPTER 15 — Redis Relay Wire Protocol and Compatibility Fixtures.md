# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 15 — Redis Relay Wire Protocol and Compatibility Fixtures**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Source Availability Note**

Some earlier uploaded files have expired in the file-search layer. This chapter is based on the available local workspace copy of:

```txt
/mnt/data/redis-adapter.js
```

Re-upload the source files whenever you want this chapter re-verified through the file-search citation layer.

---

## **2. Chapter Summary**

This chapter documents the Redis relay wire contract used by `RedisClusterAdapter`. The adapter publishes one JSON object string to one Redis Pub/Sub channel. Remote adapters parse that object, reject self-originated messages, apply conditional namespace filtering, require `room` and `data` to be strings, and then rebroadcast `data` locally through the inherited `RoomManager` path.

This chapter does not introduce a new protocol version, packet type, acknowledgement format, binary format, direct-routing format, or distributed presence format. None of those are present in `redis-adapter.js`.

---

## **3. Wire Contract at a Glance**

### **Channel**

```js
`${prefix}ws:rooms`
```

Default:

```txt
rawnode:ws:rooms
```

### **Outbound Redis Payload**

```js
JSON.stringify({
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
})
```

### **Inbound Acceptance Rules**

A remote adapter accepts the payload only when all of these are true:

| Rule                                                     | Required |
| -------------------------------------------------------- | -------: |
| payload parses as JSON                                   |      Yes |
| `packet.senderServer !== this.serverId`                  |      Yes |
| `packet.nsp` is missing/falsy or equals `this.namespace` |      Yes |
| `typeof packet.room === 'string'`                        |      Yes |
| `typeof packet.data === 'string'`                        |      Yes |

### **Inbound Delivery**

```js
super.broadcast(room, data, null);
```

The inbound path does not call `this.broadcast()` and therefore does not republish the packet to Redis.

---

## **4. Channel Contract**

The channel is computed once during construction:

```js
this.channel = `${this.prefix}ws:rooms`;
```

### **Examples**

| Constructor `prefix` | Redis Channel        |
| -------------------- | -------------------- |
| omitted              | `rawnode:ws:rooms`   |
| `'rawnode:'`         | `rawnode:ws:rooms`   |
| `'prod:'`            | `prod:ws:rooms`      |
| `'staging:'`         | `staging:ws:rooms`   |
| `'prod:chat:'`       | `prod:chat:ws:rooms` |
| `''`                 | `ws:rooms`           |

### **Compatibility Rule**

Nodes exchange broadcasts only when their computed channels match.

```txt
same prefix  -> same channel -> possible relay
different prefix -> different channel -> no relay through this adapter
```

---

## **5. Packet Field Reference**

### **Outbound Packet Object**

```js
{
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
}
```

### **Field Table**

| Field          | Produced By                     |       Receiver Requires? | Meaning                                 |
| -------------- | ------------------------------- | -----------------------: | --------------------------------------- |
| `senderServer` | `this.serverId`                 | Used for loop protection | Identifies originating adapter instance |
| `nsp`          | `this.namespace`                |    Conditionally checked | Namespace routing metadata              |
| `room`         | `broadcast(room, ...)` argument |   Must be string inbound | Target local room name                  |
| `data`         | `broadcast(..., data)` argument |   Must be string inbound | Raw message sent to local room members  |

### **No Additional Fields Are Produced**

The current adapter does not include:

| Field       | Present? |
| ----------- | -------: |
| `version`   |       No |
| `type`      |       No |
| `event`     |       No |
| `ackId`     |       No |
| `socketId`  |       No |
| `userId`    |       No |
| `timestamp` |       No |
| `ttl`       |       No |
| `signature` |       No |
| `encoding`  |       No |
| `binary`    |       No |

---

## **6. Canonical Valid Packet**

For namespace `/chat`, room `lobby`, and event packet `["chat:message",{"text":"hello"}]`, the Redis relay payload is:

```json
{
  "senderServer": "abc123xyz",
  "nsp": "/chat",
  "room": "lobby",
  "data": "[\"chat:message\",{\"text\":\"hello\"}]"
}
```

The actual value of `senderServer` is generated per adapter instance:

```js
Math.random().toString(36).substr(2, 9)
```

The adapter does not guarantee a stable server ID across restarts.

---

## **7. Canonical Broadcast Input**

A cluster-safe room broadcast should use a string room and string data:

```js
const data = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', data);
```

### **Why This Is Cluster-Safe**

| Requirement                   | Satisfied By                                    |
| ----------------------------- | ----------------------------------------------- |
| `room` must be string inbound | `'lobby'`                                       |
| `data` must be string inbound | `JSON.stringify([...])`                         |
| event envelope is preserved   | `data` contains the RawNode event packet string |
| local delivery works          | `super.broadcast('lobby', data, senderSocket)`  |
| remote delivery works         | remote handler accepts string `room` and `data` |

---

## **8. Valid Packet Fixtures**

Use these fixtures for tests, examples, and compatibility checks.

### **8.1 Default Namespace Packet**

```json
{
  "senderServer": "remote-node",
  "nsp": "/",
  "room": "lobby",
  "data": "[\"notice\",{\"ok\":true}]"
}
```

Accepted by an adapter whose namespace is:

```txt
/
```

---

### **8.2 Named Namespace Packet**

```json
{
  "senderServer": "remote-node",
  "nsp": "/chat",
  "room": "lobby",
  "data": "[\"chat:message\",{\"text\":\"hello\"}]"
}
```

Accepted by an adapter whose namespace is:

```txt
/chat
```

Ignored by an adapter whose namespace is:

```txt
/admin
```

---

### **8.3 Missing Namespace Packet**

```json
{
  "senderServer": "remote-node",
  "room": "lobby",
  "data": "[\"legacy:event\",{\"ok\":true}]"
}
```

Accepted if `senderServer` differs and both `room` and `data` are strings.

> Warning
> Missing `nsp` is accepted because the namespace filter only rejects truthy mismatches.

---

### **8.4 Empty Namespace Packet**

```json
{
  "senderServer": "remote-node",
  "nsp": "",
  "room": "lobby",
  "data": "[\"legacy:event\",{\"ok\":true}]"
}
```

Accepted if `room` and `data` are strings.

`nsp: ""` is falsy, so the namespace mismatch check does not reject it.

---

### **8.5 Null Namespace Packet**

```json
{
  "senderServer": "remote-node",
  "nsp": null,
  "room": "lobby",
  "data": "[\"legacy:event\",{\"ok\":true}]"
}
```

Accepted if `room` and `data` are strings.

`nsp: null` is falsy, so the namespace mismatch check does not reject it.

---

## **9. Invalid Packet Fixtures**

These payloads are ignored by `_handleClusterPayload(payload)`.

### **9.1 Malformed JSON**

```txt
not-json
```

Reason:

```js
JSON.parse(payload)
```

throws, and the catch block ignores it.

---

### **9.2 Same Server ID**

```json
{
  "senderServer": "same-as-local-serverId",
  "nsp": "/chat",
  "room": "lobby",
  "data": "[\"chat:message\",{\"text\":\"hello\"}]"
}
```

Reason:

```js
if (packet.senderServer === this.serverId) return;
```

---

### **9.3 Truthy Namespace Mismatch**

```json
{
  "senderServer": "remote-node",
  "nsp": "/admin",
  "room": "lobby",
  "data": "[\"chat:message\",{\"text\":\"hello\"}]"
}
```

Ignored by an adapter whose namespace is:

```txt
/chat
```

Reason:

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

---

### **9.4 Non-String Room**

```json
{
  "senderServer": "remote-node",
  "nsp": "/chat",
  "room": 123,
  "data": "[\"chat:message\",{\"text\":\"hello\"}]"
}
```

Reason:

```js
if (typeof room !== 'string') return;
```

---

### **9.5 Non-String Data Object**

```json
{
  "senderServer": "remote-node",
  "nsp": "/chat",
  "room": "lobby",
  "data": {
    "event": "chat:message",
    "payload": {
      "text": "hello"
    }
  }
}
```

Reason:

```js
if (typeof data !== 'string') return;
```

---

### **9.6 Non-String Data Array**

```json
{
  "senderServer": "remote-node",
  "nsp": "/chat",
  "room": "lobby",
  "data": ["chat:message", {"text": "hello"}]
}
```

Reason:

```js
typeof data
```

is:

```txt
object
```

not:

```txt
string
```

---

### **9.7 Missing Data**

```json
{
  "senderServer": "remote-node",
  "nsp": "/chat",
  "room": "lobby"
}
```

Reason:

```js
typeof packet.data
```

is:

```txt
undefined
```

---

### **9.8 Missing Room**

```json
{
  "senderServer": "remote-node",
  "nsp": "/chat",
  "data": "[\"chat:message\",{\"text\":\"hello\"}]"
}
```

Reason:

```js
typeof packet.room
```

is:

```txt
undefined
```

---

## **10. Namespace Compatibility Matrix**

The namespace check is:

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

### **Matrix**

| Local `this.namespace` | Incoming `packet.nsp` | Accepted? | Reason              |
| ---------------------- | --------------------- | --------: | ------------------- |
| `'/'`                  | `'/'`                 |       Yes | same namespace      |
| `'/'`                  | `'/chat'`             |        No | truthy mismatch     |
| `'/chat'`              | `'/chat'`             |       Yes | same namespace      |
| `'/chat'`              | `'/admin'`            |        No | truthy mismatch     |
| `'/chat'`              | missing               |       Yes | falsy / not checked |
| `'/chat'`              | `''`                  |       Yes | falsy / not checked |
| `'/chat'`              | `null`                |       Yes | falsy / not checked |
| `'/chat'`              | `false`               |       Yes | falsy / not checked |
| `'/chat'`              | `0`                   |       Yes | falsy / not checked |

> Warning
> The adapter’s namespace behavior is permissive for missing or falsy `nsp`. Treat this as compatibility behavior, not authorization.

---

## **11. Type Compatibility Matrix**

### **Outbound vs Inbound**

The local broadcast path can pass many JavaScript values to `socket.rawSend(message)`, but the remote relay path accepts only string `room` and string `data`.

| Input to `broadcast()`          |                       Local Delivery |         Outbound JSON Packet |                         Remote Delivery |
| ------------------------------- | -----------------------------------: | ---------------------------: | --------------------------------------: |
| `room: 'lobby'`, `data: '...'`  |                                  Yes |                          Yes |                                     Yes |
| `room: 123`, `data: '...'`      |  Possible locally if room key exists |                          Yes |                                      No |
| `room: 'lobby'`, `data: {}`     |                     Possible locally |                          Yes |                                      No |
| `room: 'lobby'`, `data: []`     |                     Possible locally |                          Yes |                                      No |
| `room: 'lobby'`, `data: null`   |                     Possible locally |                          Yes |                                      No |
| `room: 'lobby'`, `data: Buffer` | Possible locally depending on socket |             JSON object form |                                      No |
| `room: 'lobby'`, `data: Date`   |                     Possible locally | Date may serialize to string | Possibly yes if parsed `data` is string |

### **Operational Rule**

Use this shape for predictable cluster behavior:

```txt
room: string
data: string
```

---

## **12. Event Envelope Compatibility**

`RedisClusterAdapter` does not parse the event envelope inside `data`.

### **Common Events-Skin Envelope**

```js
JSON.stringify([event, payload])
```

Example:

```js
const data = JSON.stringify(['chat:message', {
  text: 'hello'
}]);
```

### **Adapter Interpretation**

| Layer                         | Interpretation                         |
| ----------------------------- | -------------------------------------- |
| Redis adapter                 | opaque string                          |
| remote Redis adapter          | opaque string                          |
| receiving socket/client layer | interprets according to event protocol |

### **Not Checked by Redis Adapter**

| Property                                 | Checked? |
| ---------------------------------------- | -------: |
| event name is string                     |       No |
| event name is reserved                   |       No |
| payload is object                        |       No |
| envelope is an array                     |       No |
| JSON string is parseable as event packet |       No |
| ack ID exists                            |       No |
| ack ID is valid                          |       No |

> Warning
> The adapter can relay any string. Validate event envelopes before calling `broadcast()` when application safety requires it.

---

## **13. Sender Exclusion Compatibility**

### **Local Sender Exclusion**

Outbound `broadcast()` calls:

```js
super.broadcast(room, data, senderSocket);
```

The inherited room manager can skip the exact `senderSocket` object locally.

### **Remote Sender Behavior**

Inbound relay calls:

```js
super.broadcast(room, data, null);
```

No sender object is available or excluded remotely.

### **Compatibility Table**

| Scenario                                               | Sender Excluded? |
| ------------------------------------------------------ | ---------------: |
| publishing node, exact object passed as `senderSocket` |              Yes |
| publishing node, `senderSocket = null`                 |               No |
| remote node                                            |               No |
| same user connected on remote process                  |               No |
| same socket ID represented as different object         |               No |

### **Wire Contract**

The Redis packet does not include:

| Field            | Present? |
| ---------------- | -------: |
| `senderSocket`   |       No |
| `senderSocketId` |       No |
| `userId`         |       No |
| `connectionId`   |       No |

---

## **14. Loop Protection Compatibility**

### **Loop Field**

```js
senderServer
```

### **Local Server Identity**

```js
this.serverId
```

### **Rule**

```js
if (packet.senderServer === this.serverId) return;
```

### **Compatibility Table**

| Incoming `senderServer`       | Result                                                       |
| ----------------------------- | ------------------------------------------------------------ |
| same as local `this.serverId` | ignored                                                      |
| different string              | accepted if remaining checks pass                            |
| missing                       | accepted if remaining checks pass                            |
| `null`                        | accepted if remaining checks pass                            |
| number                        | accepted unless equal by strict equality to local `serverId` |

Because `serverId` is generated as a string, normal same-server loop protection relies on string equality.

> Warning
> `senderServer` is trusted as packet metadata. It is not authenticated or verified.

---

## **15. Publish Compatibility**

### **Outbound Publish Call**

```js
this.pub.publish(this.channel, packet);
```

### **Assumptions**

| Requirement                      | Required By                          |
| -------------------------------- | ------------------------------------ |
| `this.pub.publish` exists        | `broadcast()`                        |
| first argument is channel        | Redis client API expected by adapter |
| second argument is packet string | Redis client API expected by adapter |
| return value is not needed       | adapter ignores it                   |
| synchronous errors may occur     | adapter catches them                 |
| async rejections may occur       | adapter does not await or catch them |

### **No Publish Confirmation**

The adapter does not produce:

| Signal                  | Present? |
| ----------------------- | -------: |
| publish success return  |       No |
| publish acknowledgement |       No |
| retry                   |       No |
| delivery receipt        |       No |
| metric                  |       No |
| event                   |       No |

---

## **16. Subscribe Compatibility**

### **Subscriber Ready Handler**

```js
this.sub.on('ready', () => {
  this._ready = true;
  this.sub.subscribe(this.channel);
});
```

### **Message Handler Shape**

```js
this.sub.on('message', (channel, payload) => {
  if (channel !== this.channel) return;
  this._handleClusterPayload(payload);
});
```

### **Required Subscriber Interface**

| Capability                                 | Required |
| ------------------------------------------ | -------: |
| `.on('ready', handler)`                    |      Yes |
| `.subscribe(channel)`                      |      Yes |
| `.on('message', (channel, payload) => {})` |      Yes |
| `.on('error', handler)`                    |      Yes |

### **Unsupported Subscriber Shapes**

This adapter does not directly support alternate callback shapes such as:

```js
subscribe(channel, callback)
```

unless the Redis client also emits the expected `'message'` event.

---

## **17. Mixed-Version Compatibility**

Because the packet is plain JSON, mixed-version deployments are possible only when both old and new nodes agree on these fields:

```js
senderServer
nsp
room
data
```

### **Safe Additions**

Adding extra fields is likely harmless for current receivers because `_handleClusterPayload()` ignores unknown fields.

Example extra field:

```json
{
  "senderServer": "remote-node",
  "nsp": "/chat",
  "room": "lobby",
  "data": "[\"event\",{}]",
  "extra": "ignored-by-current-code"
}
```

Current code ignores `extra`.

### **Breaking Changes**

| Change                  | Why It Breaks                                    |
| ----------------------- | ------------------------------------------------ |
| rename `room`           | receiver cannot find string `packet.room`        |
| rename `data`           | receiver cannot find string `packet.data`        |
| remove `senderServer`   | loop protection no longer works for self-packets |
| change `data` to object | receiver rejects non-string `data`               |
| require `nsp` strictly  | legacy missing-namespace packets stop delivering |
| change channel formula  | nodes stop seeing each other’s messages          |

---

## **18. Packet Versioning Status**

The current packet does not contain a version field.

### **Current Packet**

```js
{
  senderServer,
  nsp,
  room,
  data
}
```

### **Not Current Behavior**

```js
{
  version: 1,
  senderServer,
  nsp,
  room,
  data
}
```

> Warning
> Do not document `version` as current behavior. If packet versioning is added later, update constructor docs, relay docs, compatibility docs, and mixed-version rollout guidance.

---

## **19. Compatibility Fixtures for Tests**

### **19.1 Accepted: Same Namespace**

```js
const payload = JSON.stringify({
  senderServer: 'remote-node',
  nsp: '/chat',
  room: 'lobby',
  data: JSON.stringify(['chat:message', { text: 'hello' }])
});
```

Expected result:

```txt
local room "lobby" receives data
```

---

### **19.2 Ignored: Namespace Mismatch**

```js
const payload = JSON.stringify({
  senderServer: 'remote-node',
  nsp: '/admin',
  room: 'lobby',
  data: JSON.stringify(['chat:message', { text: 'hello' }])
});
```

Expected result for local namespace `/chat`:

```txt
ignored
```

---

### **19.3 Accepted: Missing Namespace**

```js
const payload = JSON.stringify({
  senderServer: 'remote-node',
  room: 'lobby',
  data: JSON.stringify(['legacy:event', { ok: true }])
});
```

Expected result:

```txt
accepted if room/data are strings and senderServer differs
```

---

### **19.4 Ignored: Self-Originated**

```js
const payload = JSON.stringify({
  senderServer: rooms.serverId,
  nsp: rooms.namespace,
  room: 'lobby',
  data: JSON.stringify(['self:event', { ok: true }])
});
```

Expected result:

```txt
ignored
```

---

### **19.5 Ignored: Non-String Data**

```js
const payload = JSON.stringify({
  senderServer: 'remote-node',
  nsp: rooms.namespace,
  room: 'lobby',
  data: ['event', {}]
});
```

Expected result:

```txt
ignored
```

---

## **20. Reference Validator for Application Tests**

The adapter does not export a validator. This helper mirrors the current inbound acceptance rules for tests or application-side validation.

```js
function wouldRedisClusterAdapterAccept(packet, localServerId, localNamespace) {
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

### **Important**

This helper is not part of `redis-adapter.js`. It is a testing utility that reflects the current implementation.

---

## **21. Reference Packet Builder for Application Code**

The adapter builds packets internally. Application code normally should not publish Redis packets directly. If tests need to build a fixture, use the current packet shape:

```js
function buildRedisRoomRelayPacket({ senderServer, namespace, room, data }) {
  return JSON.stringify({
    senderServer,
    nsp: namespace,
    room,
    data
  });
}
```

### **Safe Fixture Usage**

```js
const payload = buildRedisRoomRelayPacket({
  senderServer: 'remote-node',
  namespace: '/chat',
  room: 'lobby',
  data: JSON.stringify(['chat:message', { text: 'hello' }])
});

rooms._handleClusterPayload(payload);
```

> Warning
> Direct Redis publishing from application code should be treated carefully. The adapter trusts valid payloads on its channel.

---

## **22. Wire Contract Security Notes**

| Topic                 | Current Behavior         | Operational Meaning                                  |
| --------------------- | ------------------------ | ---------------------------------------------------- |
| packet authentication | none                     | Redis must be trusted                                |
| packet signature      | none                     | payload can be forged by any trusted Redis publisher |
| namespace validation  | conditional route filter | not authorization                                    |
| sender identity       | random loop guard        | not cryptographic identity                           |
| room authorization    | none                     | authorize before `join()` or broadcast               |
| event validation      | none                     | validate before raw relay                            |
| payload size limit    | none in this module      | enforce elsewhere if needed                          |
| replay protection     | none                     | duplicate/replayed valid packets can be delivered    |

---

## **23. Wire Contract Operational Checklist**

Before troubleshooting application code, verify the wire contract:

| Check                  | Expected                                     |
| ---------------------- | -------------------------------------------- |
| channel                | same on all intended nodes                   |
| namespace              | same on all nodes for same logical namespace |
| senderServer           | differs across nodes                         |
| room                   | string                                       |
| data                   | string                                       |
| data envelope          | usually `JSON.stringify([event, payload])`   |
| subscriber ready       | `_ready === true`                            |
| remote room membership | `rooms.size(room) > 0` on receiving node     |
| inbound handler        | receives matching channel                    |
| Redis client           | emits `(channel, payload)`                   |

---

## **24. Common Wire Contract Mistakes**

| Mistake                               | Symptom                        | Fix                                        |
| ------------------------------------- | ------------------------------ | ------------------------------------------ |
| numeric room name                     | local may work, remote ignored | use string room names                      |
| object `data`                         | local may work, remote ignored | serialize event packet                     |
| mismatched prefix                     | no cross-node messages         | use same prefix                            |
| mismatched namespace                  | messages ignored               | use same `meta.namespace`                  |
| missing `nsp` from external publisher | may reach unintended namespace | include truthy `nsp`                       |
| same `serverId` in fixture            | test receives nothing          | use different `senderServer`               |
| expecting ack                         | no callback fires              | Redis adapter does not implement ack relay |
| expecting direct route                | no remote socket delivery      | adapter has no `direct()`                  |
| expecting publish errors              | no logs                        | instrument Redis externally                |

---

## **25. Final Wire Contract Summary**

| Contract Item              | Current Value                                      |
| -------------------------- | -------------------------------------------------- |
| channel formula            | `${prefix}ws:rooms`                                |
| default channel            | `rawnode:ws:rooms`                                 |
| packet encoding            | JSON string                                        |
| packet fields              | `senderServer`, `nsp`, `room`, `data`              |
| event envelope             | opaque string inside `data`                        |
| inbound parser             | `JSON.parse(payload)`                              |
| loop protection            | same `senderServer` ignored                        |
| namespace filter           | truthy mismatched `nsp` ignored                    |
| room validation            | must be string inbound                             |
| data validation            | must be string inbound                             |
| inbound delivery           | `super.broadcast(room, data, null)`                |
| inbound republish          | no                                                 |
| malformed payload behavior | silent ignore                                      |
| publish behavior           | one `pub.publish(channel, packet)` call when ready |
| publish result             | ignored                                            |
| delivery guarantee         | best-effort only                                   |
| protocol version field     | none                                               |
| authentication             | none                                               |
| distributed presence       | none                                               |
| direct routing             | none                                               |
| ack relay                  | none                                               |

---

## **26. Chapter 15 Key Takeaways**

| Topic                               | Source-Level Rule                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------ |
| Redis relay channel                 | determined only by `prefix`                                                    |
| payload format                      | JSON object string                                                             |
| required packet fields for delivery | string `room`, string `data`                                                   |
| loop protection                     | `senderServer` equal to local `serverId` is ignored                            |
| namespace behavior                  | missing/falsy `nsp` is accepted; truthy mismatch is ignored                    |
| data semantics                      | opaque raw string, usually event packet JSON                                   |
| sender exclusion                    | local only; not encoded in Redis packet                                        |
| mixed-version safety                | preserve `senderServer`, `nsp`, `room`, and `data`                             |
| non-string payloads                 | may work locally but fail remotely                                             |
| direct Redis publishing             | possible externally but trusted and unsafe without validation                  |
| protocol extensions                 | must be documented as new behavior                                             |
| safest application shape            | `rooms.broadcast('room-name', JSON.stringify([event, payload]), senderSocket)` |

---

Reply: “Begin Chapter 16” to continue.
