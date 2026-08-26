# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 3 — Event Packet Protocol & Wire Format**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/protocol.js`, and the RawNode WebSocket documentation contract.   

# **1. Chapter Summary**

`EventSocket` uses a compact JSON array protocol over the lower-level WebSocket connection. Incoming WebSocket messages are parsed as JSON arrays, then dispatched as local server-side events, acknowledgement replies, or reserved system/plugin events. Outgoing server events are serialized as JSON arrays and sent through `rawSend()`, which delegates to `conn.send()` and applies an outbound backpressure buffer when needed.

This chapter documents the exact packet shapes that `EventSocket` accepts and produces.

---

# **2. Protocol Layer**

`EventSocket` operates above the WebSocket frame layer.

```txt
TCP bytes
  │
  ▼
FrameReceiver
  │
  ▼
WebSocketConnection
  │ emits decoded "message"
  ▼
EventSocket
  │ parses JSON event packet
  ▼
Application / RealtimeIO / Plugin handlers
```

`EventSocket` does **not** see raw RFC 6455 frames. It receives already-decoded payloads through:

```js
this.conn.on('message', (payload) => this._handlePacket(payload));
```

---

# **3. Packet Format Overview**

The event protocol is JSON-array based.

| Packet Shape                  | Direction                                 | Meaning                                       |
| ----------------------------- | ----------------------------------------- | --------------------------------------------- |
| `[event, data]`               | Client → server or broadcast path         | Event with payload and no acknowledgement ID. |
| `[event, data, ackId]`        | Client → server or server → client        | Event with acknowledgement ID.                |
| `["__ack__", payload, ackId]` | Server → client in `EventSocket`          | Server acknowledgement reply.                 |
| `["__ack__", data, ackId]`    | Client → server expected by `EventSocket` | Client acknowledgement reply.                 |

The protocol helper module documents the canonical packet helper behavior:

```js
pack(event, data)
pack(event, data, ackId)
unpack(raw)
unpacked(raw)
```

`pack(event, data, ackId)` returns `[event, data]` when `ackId` is `undefined` or `null`, otherwise `[event, data, ackId]`. 

---

# **4. Important Packet Shape Difference**

`EventSocket._wireEmit()` does **not** use `pack()` from `protocol.js`.

It builds packets directly:

```js
const packet = [event, data, ackId];
return this.rawSend(JSON.stringify(packet));
```

That means `EventSocket.emit(event, data)` produces:

```json
["eventName",{"some":"data"},null]
```

not:

```json
["eventName",{"some":"data"}]
```

> Note
> `protocol.js` omits the third array slot when `ackId` is `null`, but `EventSocket._wireEmit()` always includes the third slot and sets it to `null` when no callback exists. This is a real implementation detail, not an inferred behavior.

---

# **5. Inbound Packet Parsing**

Inbound payloads enter `_handlePacket(payload)`.

```js
_handlePacket(payload) {
  let packet;
  try {
    packet = typeof payload === 'string'
      ? JSON.parse(payload)
      : JSON.parse(payload.toString());
  } catch (_) {
    return;
  }

  if (!Array.isArray(packet) || packet.length < 2) return;

  const event = packet[0];
  const data = packet[1];
  const ackId = packet.length >= 3 ? packet[2] : null;

  // ...
}
```

## **5.1 Accepted Payload Input Types**

| Payload Type | Behavior                                             |
| ------------ | ---------------------------------------------------- |
| `string`     | Parsed directly with `JSON.parse(payload)`.          |
| Non-string   | Converted through `payload.toString()`, then parsed. |

## **5.2 Ignored Payloads**

The method silently ignores:

| Payload                       | Reason                               |
| ----------------------------- | ------------------------------------ |
| Invalid JSON                  | `JSON.parse()` throws and is caught. |
| Non-array JSON                | Fails `Array.isArray(packet)`.       |
| Array with fewer than 2 items | Fails `packet.length < 2`.           |

Example ignored payloads:

```js
'not json'
'{}'
'[]'
'["eventOnly"]'
```

> Warning
> The module does not emit an error for malformed event packets. Invalid packets are dropped silently.

---

# **6. Event Name Validation**

`EventSocket._handlePacket()` does **not** explicitly verify that `event` is a string.

It extracts:

```js
const event = packet[0];
```

Then compares it against:

```js
event === ACK_EVENT
this._reservedInbound.has(event)
super.emit(event, ...)
```

By contrast, `protocol.js` does check that `parsed[0]` is a string inside `unpack()` and `unpacked()`. 

> Code-level distinction
> The standalone protocol helpers validate event name type. `EventSocket._handlePacket()` does not use those helpers and therefore does not enforce the same event-name string check before dispatch.

---

# **7. Normal Inbound Events**

A normal inbound event is any valid packet where:

1. `event !== "__ack__"`
2. `event` is not in `_reservedInbound`, or no `_onReserved` handler is configured
3. the packet has at least `[event, data]`

## **7.1 Without Ack ID**

Inbound packet:

```json
["chat",{"text":"hello"}]
```

Dispatch:

```js
super.emit("chat", { text: "hello" });
```

Application handler:

```js
socket.on('chat', (data) => {
  console.log(data.text);
});
```

## **7.2 With Ack ID**

Inbound packet:

```json
["chat",{"text":"hello"},17]
```

Dispatch:

```js
const respond = (reply) => this._sendAck(17, reply);
super.emit("chat", { text: "hello" }, respond);
```

Application handler:

```js
socket.on('chat', (data, respond) => {
  respond({
    ok: true,
    received: data.text
  });
});
```

Server acknowledgement packet:

```json
["__ack__",{"ok":true,"received":"hello"},17]
```

---

# **8. Outbound Events**

Application code sends an outbound event by calling:

```js
socket.emit(event, data, callback);
```

`EventSocket` overrides `EventEmitter.emit()`. In this module, `socket.emit()` means **send to the client**, not **emit a local Node.js event**.

## **8.1 Without Callback**

```js
socket.emit('chat:received', {
  ok: true
});
```

Generated packet:

```json
["chat:received",{"ok":true},null]
```

## **8.2 With Callback**

```js
socket.emit('profile:get', { id: 7 }, (reply) => {
  console.log(reply);
});
```

Internal behavior:

```js
ackId = this._ackCounter++;
this._ackCallbacks.set(ackId, callback);
const packet = [event, data, ackId];
```

Generated first callback-backed packet:

```json
["profile:get",{"id":7},1]
```

The callback is stored in:

```js
this._ackCallbacks
```

under key:

```js
1
```

---

# **9. Acknowledgement Reply Path**

`EventSocket` uses the internal constant:

```js
const ACK_EVENT = '__ack__';
```

## **9.1 Server Receives Client Ack**

Inbound ack packet shape expected by `EventSocket`:

```json
["__ack__",{"ok":true},1]
```

Processing behavior:

```js
if (event === ACK_EVENT) {
  if (ackId == null) return;
  const cb = this._ackCallbacks.get(ackId);
  if (cb) {
    this._ackCallbacks.delete(ackId);
    try { cb(data); } catch (_) {}
  }
  return;
}
```

So the callback receives:

```js
data
```

not the entire packet.

Example:

```js
socket.emit('profile:get', { id: 1 }, (reply) => {
  console.log(reply); // data from ["__ack__", data, ackId]
});
```

## **9.2 Server Sends Ack to Client**

When an inbound event includes an `ackId`, `EventSocket` creates a responder:

```js
const respond = (reply) => this._sendAck(ackId, reply);
```

`_sendAck()` sends:

```js
const packet = [ACK_EVENT, payload, ackId];
return this.rawSend(JSON.stringify(packet));
```

Example:

```js
socket.on('sum', (data, respond) => {
  respond({ total: data.a + data.b });
});
```

Inbound:

```json
["sum",{"a":2,"b":3},9]
```

Outbound ack:

```json
["__ack__",{"total":5},9]
```

---

# **10. Ack Packet Compatibility Warning**

The browser `RawSocketClient` included in the uploaded source uses a different ack interpretation:

```js
if (event === '__ack__') {
  const cb = this.ackCallbacks.get(data);
  if (cb) {
    this.ackCallbacks.delete(data);
    cb(ackId);
  }
  return;
}
```

That client treats the second slot as the ack ID and the third slot as the callback payload. 

`EventSocket`, however, sends server ack packets as:

```json
["__ack__", payload, ackId]
```

and expects inbound ack packets in that same shape.

> Code/comment mismatch / compatibility warning
> `EventSocket` uses `["__ack__", payload, ackId]`. The shown `RawSocketClient` ack handler expects `["__ack__", ackId, payload]`. If these two files are used together exactly as shown, acknowledgement callbacks may not line up correctly without adapting one side.

---

# **11. Reserved Inbound Events**

Reserved inbound events are system/plugin events.

They are configured through:

```js
reservedInbound: Set<string>
onReserved: Function
```

Processing path:

```js
if (this._reservedInbound.has(event) && this._onReserved) {
  const ack = (ackId != null)
    ? (reply) => this._sendAck(ackId, reply)
    : null;

  try {
    this._onReserved(event, data, ack);
  } catch (_) {}

  return;
}
```

## **11.1 Reserved Inbound Without Ack**

Inbound:

```json
["rtc:join",{"room":"lobby"}]
```

Dispatcher call:

```js
_onReserved("rtc:join", { room: "lobby" }, null);
```

## **11.2 Reserved Inbound With Ack**

Inbound:

```json
["rtc:join",{"room":"lobby"},12]
```

Dispatcher call:

```js
_onReserved("rtc:join", { room: "lobby" }, ack);
```

Where:

```js
ack(reply)
```

sends:

```json
["__ack__", reply, 12]
```

## **11.3 Reserved Dispatch Errors**

Reserved dispatch errors are swallowed:

```js
try {
  this._onReserved(event, data, ack);
} catch (_) {}
```

No local `error` event is emitted by this catch block.

---

# **12. Reserved Outbound Events**

Reserved outbound events are blocked only for application-level `emit()`.

```js
emit(event, data, callback) {
  if (this._reservedOutbound.has(event) && !this._allowReservedOutbound) {
    throw new Error(`Event "${event}" is reserved and cannot be emitted directly.`);
  }
  return this._wireEmit(event, data, callback);
}
```

Example:

```js
const socket = new EventSocket(conn, rooms, {
  reservedOutbound: new Set(['rtc:joined'])
});

socket.emit('rtc:joined', {});
```

Throws:

```txt
Event "rtc:joined" is reserved and cannot be emitted directly.
```

System code may bypass that block:

```js
socket.systemEmit('rtc:joined', {
  ok: true
});
```

---

# **13. `systemEmit()` Wire Behavior**

`systemEmit()` calls `_wireEmit()` directly:

```js
systemEmit(event, data, callback) {
  return this._wireEmit(event, data, callback, { allowReserved: true });
}
```

The fourth `meta` parameter is accepted by `_wireEmit()` but is not used by the current implementation:

```js
_wireEmit(event, data, callback, meta = {}) {
  // meta is not read
}
```

> Note
> `systemEmit()` permits reserved outbound events because it bypasses the reserved-outbound check in `emit()`, not because `_wireEmit()` reads `meta.allowReserved`.

---

# **14. Room Broadcast Wire Format**

`socket.to(room).emit(event, data)` creates an object with an `emit()` function.

```js
to(room) {
  return {
    emit: (event, data) => {
      const msg = JSON.stringify([event, data]);
      this.rooms.broadcast(room, msg, this);
    }
  };
}
```

This produces a two-item packet:

```json
["eventName",{"some":"data"}]
```

Example:

```js
socket.to('lobby').emit('chat', {
  from: socket.id,
  text: 'hello'
});
```

Generated packet:

```json
["chat",{"from":"socket-id","text":"hello"}]
```

The sender socket is passed as the third argument to `rooms.broadcast()`:

```js
this.rooms.broadcast(room, msg, this);
```

The local `RoomManager` excludes the sender when `senderSocket` is provided. 

---

# **15. Raw Send Wire Behavior**

`rawSend(message)` sends raw content to the lower-level connection.

```js
rawSend(message) {
  if (typeof message !== 'string' && !Buffer.isBuffer(message)) {
    message = JSON.stringify(message);
  }

  if (this._buffer.length > 0) {
    return this._enqueue(message);
  }

  const ok = this.conn.send(message);

  if (!ok) {
    return this._enqueue(message);
  }

  return true;
}
```

## **15.1 Message Normalization**

| Input           | Behavior                                  |
| --------------- | ----------------------------------------- |
| `string`        | Sent unchanged.                           |
| `Buffer`        | Sent unchanged.                           |
| Any other value | Converted with `JSON.stringify(message)`. |

Example:

```js
socket.rawSend(['notice', { ok: true }]);
```

Converted to:

```json
["notice",{"ok":true}]
```

Then sent through:

```js
conn.send(message)
```

> Warning
> `rawSend()` bypasses reserved-event checks. It sends whatever string or buffer is provided after minimal normalization.

---

# **16. Packet Dispatch Matrix**

| Inbound Packet             | Condition                                 | Result                                         |
| -------------------------- | ----------------------------------------- | ---------------------------------------------- |
| Invalid JSON               | Parse fails                               | Ignored silently.                              |
| `{}`                       | Not array                                 | Ignored silently.                              |
| `["x"]`                    | Too short                                 | Ignored silently.                              |
| `["__ack__", data, ackId]` | `ackId != null` and callback exists       | Callback called with `data`; callback removed. |
| `["__ack__", data]`        | `ackId == null`                           | Ignored.                                       |
| `[reserved, data]`         | Reserved inbound and `_onReserved` exists | `_onReserved(event, data, null)`.              |
| `[reserved, data, ackId]`  | Reserved inbound and `_onReserved` exists | `_onReserved(event, data, ackFn)`.             |
| `[event, data]`            | Normal event                              | `super.emit(event, data)`.                     |
| `[event, data, ackId]`     | Normal event with ack                     | `super.emit(event, data, respond)`.            |

---

# **17. Outbound Packet Matrix**

| API Call                             | Packet Shape                | Reserved Check? | Ack Callback Stored? |
| ------------------------------------ | --------------------------- | --------------: | -------------------: |
| `socket.emit(event, data)`           | `[event, data, null]`       |             Yes |                   No |
| `socket.emit(event, data, cb)`       | `[event, data, ackId]`      |             Yes |                  Yes |
| `socket.systemEmit(event, data)`     | `[event, data, null]`       |              No |                   No |
| `socket.systemEmit(event, data, cb)` | `[event, data, ackId]`      |              No |                  Yes |
| `socket.to(room).emit(event, data)`  | `[event, data]`             |              No |                   No |
| `socket.rawSend(string)`             | Raw string                  |              No |                   No |
| `socket.rawSend(Buffer)`             | Raw buffer                  |              No |                   No |
| `socket.rawSend(object)`             | `JSON.stringify(object)`    |              No |                   No |
| `respond(reply)`                     | `["__ack__", reply, ackId]` |              No |                   No |

---

# **18. JSON Validation Limits**

`EventSocket` validates only the outer packet enough to avoid obvious parse errors.

| Validation                    |                           Implemented? |
| ----------------------------- | -------------------------------------: |
| JSON parses successfully      |                                      ✅ |
| Packet is array               |                                      ✅ |
| Packet has at least two items |                                      ✅ |
| `event` is a string           | ❌ Not in `EventSocket._handlePacket()` |
| `ackId` is a number           |                                      ❌ |
| `data` schema is valid        |                                      ❌ |
| Event name is allowed         |    ❌ except reserved outbound blocking |
| Payload size limit            |                   ❌ Not in this module |
| Binary packet schema          |                                      ❌ |

Payload-size enforcement belongs to lower layers such as `FrameReceiver` and `WebSocketConnection`, not this event socket module.

---

# **19. Protocol Examples**

## **19.1 Client Sends Fire-and-Forget Event**

Wire packet:

```json
["typing",{"room":"lobby","active":true}]
```

Server:

```js
socket.on('typing', (data) => {
  socket.to(data.room).emit('typing', {
    from: socket.id,
    active: data.active
  });
});
```

---

## **19.2 Client Sends Event With Ack**

Wire packet:

```json
["message:create",{"room":"lobby","text":"hello"},41]
```

Server:

```js
socket.on('message:create', (data, respond) => {
  respond({
    ok: true,
    id: 'msg-1'
  });
});
```

Server ack:

```json
["__ack__",{"ok":true,"id":"msg-1"},41]
```

---

## **19.3 Server Sends Event With Ack Callback**

Server:

```js
socket.emit('profile:get', { id: 'u1' }, (reply) => {
  console.log('client replied:', reply);
});
```

Server sends:

```json
["profile:get",{"id":"u1"},1]
```

Client is expected to reply in the shape `EventSocket` expects:

```json
["__ack__",{"ok":true,"name":"Ada"},1]
```

---

## **19.4 Reserved Plugin Event**

Configuration:

```js
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['rtc:join']),
  reservedOutbound: new Set(['rtc:joined']),
  onReserved(event, data, ack) {
    if (event === 'rtc:join' && ack) {
      ack({ ok: true });
    }
  }
});
```

Client sends:

```json
["rtc:join",{"room":"call-1"},5]
```

Server sends ack:

```json
["__ack__",{"ok":true},5]
```

Application code cannot directly send:

```js
socket.emit('rtc:joined', {});
```

unless `allowReservedOutbound: true` was set.

---

# **20. Protocol Boundary**

`EventSocket` is an event-envelope layer. It does not implement:

| Concern                             | Owner                                      |
| ----------------------------------- | ------------------------------------------ |
| WebSocket frame FIN/opcode handling | `WebSocketConnection` / `FrameReceiver`    |
| Client frame masking validation     | `FrameReceiver`                            |
| Compression/decompression           | `WebSocketConnection` / compressor helpers |
| HTTP Upgrade validation             | Handshake/router/engine layers             |
| Namespace resolution                | `RealtimeIO`                               |
| Room storage                        | `RoomManager` or compatible adapter        |
| Distributed broadcast relay         | Redis adapter                              |
| WebRTC signaling semantics          | WebRTC signaling hub                       |
| Browser reconnect behavior          | Browser client layer                       |

---

# **21. Chapter 3 Key Takeaways**

* `EventSocket` uses JSON array event packets.
* Inbound packets must be valid JSON arrays with at least two items.
* Invalid inbound packets are silently ignored.
* Normal inbound packets become local `EventEmitter` events through `super.emit()`.
* `socket.emit()` sends to the client; it does not emit local events.
* `_wireEmit()` always sends `[event, data, ackId]`, using `null` when no callback exists.
* Room broadcasts use `[event, data]`.
* Server ack replies use `["__ack__", payload, ackId]`.
* Reserved outbound events are blocked from application-level `emit()`.
* `systemEmit()` bypasses application-level reserved-event blocking.
* `EventSocket` and the shown `RawSocketClient` have an ack-shape mismatch that must be resolved before relying on cross-side callbacks.

---

Reply: “Begin Chapter 4” to continue.
