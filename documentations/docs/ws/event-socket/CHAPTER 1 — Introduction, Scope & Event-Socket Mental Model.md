# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 1 — Introduction, Scope & Event-Socket Mental Model**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js` and the provided RawNode WebSocket documentation-generation contract.  

# **1. Module Summary**

`src/ws/skins/events/socket.js` defines **`EventSocket`**, the RawNode WebSocket event-protocol wrapper around a lower-level `WebSocketConnection`. It converts raw WebSocket messages into JSON event packets, supports acknowledgement callbacks, joins and leaves local rooms through a room manager, buffers inbound packets during middleware authorization, buffers outbound messages during backpressure, blocks direct application emission of reserved outbound events, and dispatches reserved inbound events to system/plugin handlers.

`EventSocket` is not the frame parser, handshake layer, HTTP router, namespace engine, Redis adapter, WebRTC signaling hub, or browser client. It is the **server-side event socket abstraction** used by higher-level realtime modules such as `RealtimeIO`, `SocketIOSkin`, room broadcasting, and reserved protocol plugins.

---

# **2. Table of Contents**

| Chapter | Title                                           | Coverage                                                                                                                                           |
| ------: | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
|       1 | Introduction, Scope & Event-Socket Mental Model | Purpose, module boundaries, lifecycle overview, integration points                                                                                 |
|       2 | Construction & Runtime Dependencies             | Constructor signature, required `conn`, required `rooms`, Node built-ins                                                                           |
|       3 | Event Packet Protocol & Wire Format             | JSON envelopes, normal events, acknowledgements, reserved events                                                                                   |
|       4 | Public API Reference                            | `paused`, `pause()`, `resume()`, `disconnect()`, `join()`, `leave()`, `leaveAll()`, `to()`, `rawSend()`, `flushBuffer()`, `emit()`, `systemEmit()` |
|       5 | Options Deep Dive                               | `id`, reserved sets, pause behavior, buffer limits, reserved dispatch                                                                              |
|       6 | Lifecycle, State & Cleanup                      | Listener registration, close cleanup, room cleanup, drain handling                                                                                 |
|       7 | Rooms & Broadcast Semantics                     | Local room manager integration, sender exclusion, raw forwarding                                                                                   |
|       8 | Acknowledgement System                          | Ack IDs, callback storage, `__ack__` handling, callback cleanup                                                                                    |
|       9 | Reserved Event Plumbing                         | Inbound reserved dispatch, outbound blocking, plugin/system use                                                                                    |
|      10 | Backpressure & Buffering                        | Outbound queue, byte accounting, `1013 Backpressure overflow`                                                                                      |
|      11 | Recipes                                         | Practical server-side event socket patterns                                                                                                        |
|      12 | Performance & Optimization                      | Buffer sizing, JSON cost, room broadcast behavior, drain strategy                                                                                  |
|      13 | Troubleshooting Matrix                          | Ignored packets, missing acks, reserved errors, disconnect causes                                                                                  |
|      14 | Security & Safety Notes                         | JSON validation limits, reserved-event blocking, buffer caps                                                                                       |
|      15 | Compatibility & Runtime Assumptions             | Node/server-only assumptions and core connection dependency                                                                                        |
|      16 | FAQ & Reference Appendix                        | Direct Q&A, packet shapes, close reasons, stable/unstable boundaries                                                                               |

---

# **3. Export Surface**

This module exports exactly one public class.

| Export        | Type                         | Purpose                                                                                     | Stable?                   |
| ------------- | ---------------------------- | ------------------------------------------------------------------------------------------- | ------------------------- |
| `EventSocket` | `class extends EventEmitter` | Server-side event-protocol wrapper around a core `WebSocketConnection` plus a room manager. | ✅ Confirmed public export |

Internal module constant:

| Symbol      | Type            | Purpose                                         | Stable?                           |
| ----------- | --------------- | ----------------------------------------------- | --------------------------------- |
| `ACK_EVENT` | string constant | Internal acknowledgement event name: `__ack__`. | ⚠️ Internal implementation detail |

```js
const ACK_EVENT = '__ack__';
```

---

# **4. What This Module Does**

`EventSocket` turns a lower-level WebSocket connection into an event-oriented server socket.

At runtime, it:

1. Receives core `message` events from `conn`.
2. Parses each message as JSON.
3. Accepts array-shaped event packets.
4. Emits normal inbound events through `EventEmitter`.
5. Supports acknowledgement callbacks through `__ack__`.
6. Sends outbound packets as JSON strings.
7. Joins, leaves, and broadcasts to rooms through a provided room manager.
8. Buffers inbound packets while paused.
9. Buffers outbound messages when `conn.send()` reports backpressure.
10. Cleans up room membership on connection close.

---

# **5. What This Module Does Not Do**

| Capability                   | Status                           | Reason                                                            |
| ---------------------------- | -------------------------------- | ----------------------------------------------------------------- |
| HTTP Upgrade handshake       | ❌ Not implemented in this module | Handshake is handled by the core handshake/router/engine layers.  |
| WebSocket frame parsing      | ❌ Not implemented in this module | `EventSocket` consumes already-decoded messages from `conn`.      |
| WebSocket masking validation | ❌ Not implemented in this module | Masking is a receiver/core protocol concern.                      |
| Compression negotiation      | ❌ Not implemented in this module | Compression is handled by handshake and core connection code.     |
| Namespace resolution         | ❌ Not implemented directly       | `RealtimeIO` attaches namespace metadata to sockets.              |
| Distributed room presence    | ❌ Not implemented in this module | This module delegates only to the provided `rooms` object.        |
| Redis Pub/Sub relay          | ❌ Not implemented in this module | Redis behavior belongs to the Redis room adapter.                 |
| WebRTC signaling logic       | ❌ Not implemented directly       | Reserved event dispatch enables plugins such as WebRTC signaling. |
| Browser reconnect logic      | ❌ Not implemented                | This is a server-side Node class.                                 |
| Payload schema validation    | ❌ Not implemented                | JSON array shape is checked; event data is not schema-validated.  |

---

# **6. When to Use `EventSocket`**

Use `EventSocket` when you already have:

```js
const coreConn = new WebSocketConnection(socket, head, extensions);
const rooms = new RoomManager();
const eventSocket = new EventSocket(coreConn, rooms);
```

and you want:

| Use Case                            | Why `EventSocket` Fits                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------ |
| Event-style server sockets          | It maps JSON packets to named `EventEmitter` events.                           |
| Acknowledgement callbacks           | It stores ack callbacks and replies with `__ack__` packets.                    |
| Local rooms                         | It delegates `join()`, `leave()`, `leaveAll()`, and room broadcast to `rooms`. |
| Middleware authorization buffering  | `pause()` and `resume()` buffer inbound packets while authorization runs.      |
| Reserved protocol events            | It lets engine/plugin code intercept reserved inbound events.                  |
| Backpressure-safe application sends | It buffers outbound messages when the core connection reports pressure.        |

---

# **7. When Not to Use `EventSocket` Directly**

Do not use `EventSocket` directly when:

| Situation                                        | Preferred Layer                                       |
| ------------------------------------------------ | ----------------------------------------------------- |
| You need HTTP `upgrade` handling                 | Use router/engine/server attachment APIs.             |
| You need namespaces and middleware authorization | Use `RealtimeIO`.                                     |
| You need Socket.IO-style compatibility surface   | Use `SocketIOSkin`.                                   |
| You need Redis-backed cross-node room broadcasts | Use the Redis room adapter with the event/room stack. |
| You need browser-side event emission             | Use the browser client helper.                        |
| You need raw WebSocket frames                    | Use `WebSocketConnection` directly.                   |

> Note
> `EventSocket` assumes the lower-level WebSocket connection already exists and emits decoded `message`, `close`, `error`, and `drain` events.

---

# **8. Mental Model**

`EventSocket` is a **thin event-protocol adapter**.

It does not own the TCP socket directly. It owns event-protocol state on top of a core connection.

```txt
Client JSON packet
        │
        ▼
Core WebSocketConnection
  - frame parsing already done
  - emits "message"
        │
        ▼
EventSocket._handlePacket(payload)
  - pause buffer check
  - JSON.parse()
  - array validation
  - event/data/ackId extraction
        │
        ├── "__ack__"
        │       └── resolve stored callback
        │
        ├── reserved inbound event
        │       └── call options.onReserved(event, data, ack)
        │
        └── normal event
                └── super.emit(event, data[, respond])
```

Outbound flow:

```txt
Application / system code
        │
        ├── socket.emit(event, data, cb)
        │       └── blocks reserved outbound unless allowed
        │
        ├── socket.systemEmit(event, data, cb)
        │       └── intended for RealtimeIO/plugins
        │
        └── socket.rawSend(message)
                │
                ▼
        conn.send(message)
                │
                ├── true  → sent/flushed
                └── false → enqueue until conn "drain"
```

Room flow:

```txt
socket.join(room)
        │
        ▼
rooms.join(room, socket)

socket.to(room).emit(event, data)
        │
        ▼
JSON.stringify([event, data])
        │
        ▼
rooms.broadcast(room, msg, senderSocket = socket)
        │
        ▼
Other sockets receive rawSend(msg)
```

---

# **9. Lifecycle Overview**

## **9.1 Construction**

```js
const socket = new EventSocket(conn, rooms, options);
```

The constructor stores:

| State               | Meaning                                                     |
| ------------------- | ----------------------------------------------------------- |
| `conn`              | Lower-level core WebSocket connection dependency.           |
| `rooms`             | Room manager dependency.                                    |
| `id`                | `options.id` or `randomUUID()`.                             |
| `_reservedInbound`  | Set of inbound event names routed to `_onReserved`.         |
| `_reservedOutbound` | Set of outbound event names blocked for app-level `emit()`. |
| `_paused`           | Whether inbound packets are buffered.                       |
| `_pausedQueue`      | Inbound packet buffer while paused.                         |
| `_buffer`           | Outbound message buffer while backpressured.                |
| `_ackCounter`       | Incrementing counter for outbound ack IDs.                  |
| `_ackCallbacks`     | Map of ack ID to callback.                                  |

---

## **9.2 Listener Registration**

During construction, `EventSocket` attaches listeners to the core connection:

| Core connection event | `EventSocket` behavior                           |
| --------------------- | ------------------------------------------------ |
| `message`             | Calls `_handlePacket(payload)`.                  |
| `close`               | Calls `leaveAll()` and emits local `disconnect`. |
| `error`               | Re-emits local `error`.                          |
| `drain`               | Calls `flushBuffer()`.                           |

> Warning
> The module does not expose a method to remove these listeners independently. Cleanup is driven by the underlying connection lifecycle.

---

## **9.3 Disconnect Cleanup**

When `conn` emits `close`, `EventSocket` attempts:

```js
this.leaveAll();
```

Then emits:

```js
super.emit('disconnect', code, reason);
```

This means application listeners can subscribe to:

```js
socket.on('disconnect', (code, reason) => {
  console.log(code, reason);
});
```

---

# **10. Confirmed Public Members**

| Member                              | Kind            | Purpose                                                 | Returns                 | Notes                                                      |
| ----------------------------------- | --------------- | ------------------------------------------------------- | ----------------------- | ---------------------------------------------------------- |
| `id`                                | property        | Socket identifier.                                      | `string`                | Defaults to `options.id` or `randomUUID()`.                |
| `conn`                              | property        | Core connection reference.                              | object                  | Public by assignment, but dependency behavior is external. |
| `rooms`                             | property        | Room manager reference.                                 | object                  | Must provide expected room methods.                        |
| `paused`                            | getter          | Reports pause state.                                    | `boolean`               | Reads `_paused`.                                           |
| `pause()`                           | method          | Starts buffering inbound packets.                       | `this`                  | Chainable.                                                 |
| `resume()`                          | method          | Stops buffering and replays queued inbound packets.     | `this`                  | Chainable.                                                 |
| `disconnect(code, reason)`          | method          | Calls `conn.close(code, reason)` inside `try/catch`.    | `undefined`             | Default code `1000`, reason `''`.                          |
| `join(room)`                        | method          | Delegates to `rooms.join(room, this)`.                  | `this`                  | Chainable.                                                 |
| `leave(room)`                       | method          | Delegates to `rooms.leave(room, this)`.                 | `this`                  | Chainable.                                                 |
| `leaveAll()`                        | method          | Delegates to `rooms.leaveAll(this)`.                    | `this`                  | Chainable.                                                 |
| `to(room)`                          | method          | Creates a room-target emitter object.                   | `{ emit(event, data) }` | Broadcast excludes sender.                                 |
| `rawSend(message)`                  | method          | Sends raw string/Buffer or JSON-stringified object.     | `boolean`               | May buffer on backpressure.                                |
| `flushBuffer()`                     | method          | Attempts to drain buffered outbound messages.           | `boolean`               | Called on core `drain`.                                    |
| `emit(event, data, callback)`       | method override | Sends an event packet to the client.                    | `boolean`               | Throws for reserved outbound events unless allowed.        |
| `systemEmit(event, data, callback)` | method          | Sends event packet without app-level reserved blocking. | `boolean`               | Intended for engine/plugin protocols.                      |

---

# **11. Event Model**

`EventSocket` extends `EventEmitter`, but it overrides `emit()` for **wire output**.

That has an important consequence:

```js
socket.emit('chat', { text: 'hello' });
```

does **not** emit a local Node.js event. It sends a JSON event packet to the connected client.

To emit internal/local events, the class itself uses:

```js
super.emit(...)
```

Internally confirmed local events:

| Local Event           | Payload                       | When it fires                                     | Notes                                               |
| --------------------- | ----------------------------- | ------------------------------------------------- | --------------------------------------------------- |
| `disconnect`          | `(code, reason)`              | When core `conn` emits `close`.                   | `leaveAll()` is attempted first.                    |
| `error`               | `(err)`                       | When core `conn` emits `error`.                   | Re-emitted through `super.emit`.                    |
| Any inbound app event | `(data)` or `(data, respond)` | When a valid inbound non-reserved packet arrives. | `respond` exists only when packet includes `ackId`. |

---

# **12. Wire Packet Shapes**

## **12.1 Outbound normal event without callback**

Actual `EventSocket.emit()` output always goes through `_wireEmit()` and produces:

```js
[event, data, null]
```

Example:

```js
socket.emit('chat', { text: 'hello' });
```

Wire payload:

```json
["chat",{"text":"hello"},null]
```

> Note
> This differs from the helper protocol module, where `pack(event, data)` may produce `[event, data]`. `EventSocket._wireEmit()` always includes the third slot, using `null` when no callback is provided.

---

## **12.2 Outbound event with callback**

```js
socket.emit('profile:get', { id: 1 }, (reply) => {
  console.log(reply);
});
```

Wire payload:

```json
["profile:get",{"id":1},1]
```

The ack ID increments from `_ackCounter`, which starts at `1`.

---

## **12.3 Ack reply packet sent by server**

When responding to an inbound packet with an ack ID, `EventSocket` sends:

```js
["__ack__", payload, ackId]
```

Example server handler:

```js
socket.on('sum', (data, reply) => {
  reply({ total: data.a + data.b });
});
```

Wire payload:

```json
["__ack__",{"total":3},7]
```

---

## **12.4 Room broadcast packet**

`socket.to(room).emit(event, data)` sends:

```js
[event, data]
```

Example:

```js
socket.to('lobby').emit('chat', { text: 'hello' });
```

Wire payload:

```json
["chat",{"text":"hello"}]
```

> Warning
> Room broadcast through `to(room).emit(...)` does not include ack IDs and does not support acknowledgement callbacks.

---

# **13. Quick Start**

## **13.1 Basic Event Socket over an Existing Core Connection**

```js
import { EventSocket } from './src/ws/skins/events/socket.js';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

// `conn` must be an existing core WebSocketConnection-like object.
const socket = new EventSocket(conn, rooms);

socket.on('chat', (data) => {
  console.log('client chat:', data);

  socket.emit('chat:received', {
    ok: true
  });
});
```

---

## **13.2 Event With Acknowledgement**

```js
socket.on('profile:update', async (data, reply) => {
  // `reply` is provided only when the inbound packet contains an ack ID.
  if (typeof reply === 'function') {
    reply({
      ok: true,
      saved: data
    });
  }
});
```

Inbound packet:

```json
["profile:update",{"name":"Ada"},42]
```

Server ack packet:

```json
["__ack__",{"ok":true,"saved":{"name":"Ada"}},42]
```

---

## **13.3 Joining a Room and Broadcasting to Others**

```js
socket.join('lobby');

socket.on('chat', (data) => {
  socket.to('lobby').emit('chat', {
    from: socket.id,
    text: data.text
  });
});
```

The sender is excluded because `to(room).emit(...)` passes the current socket as `senderSocket`.

---

## **13.4 Middleware-Style Pause and Resume**

```js
const socket = new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 128
});

authorize(socket)
  .then(() => {
    socket.resume();
  })
  .catch(() => {
    socket.disconnect(1008, 'Unauthorized');
  });
```

While paused, inbound packets are stored in `_pausedQueue`. If the queue grows beyond `_maxPausedBuffer`, the socket disconnects with:

```txt
1008 Middleware overflow
```

---

# **14. Integration Points**

## **14.1 Core Connection Dependency**

`EventSocket` expects `conn` to behave like a RawNode core WebSocket connection with:

| Required `conn` member     | Used for                                 |
| -------------------------- | ---------------------------------------- |
| `conn.on('message', fn)`   | Inbound packet handling.                 |
| `conn.on('close', fn)`     | Room cleanup and `disconnect` event.     |
| `conn.on('error', fn)`     | Error forwarding.                        |
| `conn.on('drain', fn)`     | Outbound buffer flushing.                |
| `conn.send(message)`       | Sending raw JSON/string/Buffer messages. |
| `conn.close(code, reason)` | Disconnecting the underlying connection. |

---

## **14.2 Room Manager Dependency**

`EventSocket` expects `rooms` to provide:

| Required `rooms` method                  | Used by                               |
| ---------------------------------------- | ------------------------------------- |
| `join(room, socket)`                     | `socket.join(room)`                   |
| `leave(room, socket)`                    | `socket.leave(room)`                  |
| `leaveAll(socket)`                       | `socket.leaveAll()` and close cleanup |
| `broadcast(room, message, senderSocket)` | `socket.to(room).emit(event, data)`   |

The default local room manager implements these methods, but this module only requires the dependency shape.

---

## **14.3 RealtimeIO Integration**

`RealtimeIO` constructs `EventSocket` with:

* `paused: true`
* shared namespace room manager
* reserved inbound event set
* reserved outbound event set
* `onReserved` dispatcher

This is why `EventSocket` contains middleware pause buffering and reserved-event plumbing.

---

# **15. Stability Boundary**

## **15.1 Public API**

The following are public and intended for application or engine use:

```js
socket.id
socket.paused
socket.pause()
socket.resume()
socket.disconnect()
socket.join()
socket.leave()
socket.leaveAll()
socket.to(room).emit(event, data)
socket.rawSend(message)
socket.flushBuffer()
socket.emit(event, data, callback)
socket.systemEmit(event, data, callback)
socket.on(event, listener)
socket.off(event, listener)
```

`on()` and `off()` are inherited from `EventEmitter`.

---

## **15.2 Important Internal Machinery**

These are important for understanding behavior but are not stable public API:

```js
socket._reservedInbound
socket._reservedOutbound
socket._onReserved
socket._allowReservedOutbound
socket._pausedQueue
socket._maxPausedBuffer
socket._buffer
socket._bufferBytes
socket._maxBufferBytes
socket._ackCounter
socket._ackCallbacks
socket._enqueue()
socket._wireEmit()
socket._sendAck()
socket._handlePacket()
```

> Warning
> Do not mutate internal queues, maps, counters, or reserved sets from application code unless you are intentionally extending RawNode internals.

---

# **16. Confirmed Defaults**

| Option / State          |           Default | Meaning                                                  |
| ----------------------- | ----------------: | -------------------------------------------------------- |
| `id`                    |    `randomUUID()` | Socket ID when `options.id` is not provided.             |
| `reservedInbound`       |       `new Set()` | No inbound events are reserved by default.               |
| `reservedOutbound`      |       `new Set()` | No outbound events are blocked by default.               |
| `allowReservedOutbound` |           `false` | App-level `emit()` cannot emit reserved outbound events. |
| `paused`                |           `false` | Inbound packets are processed immediately by default.    |
| `maxPausedBuffer`       |             `128` | Maximum queued inbound packets while paused.             |
| `maxBufferBytes`        | `2 * 1024 * 1024` | Maximum outbound buffer bytes before close.              |
| `_ackCounter`           |               `1` | First outbound ack ID.                                   |

---

# **17. Exact Errors and Close Reasons**

| Condition                                      | Behavior                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------- |
| App calls `emit()` for reserved outbound event | Throws `Event "<event>" is reserved and cannot be emitted directly.` |
| Paused inbound queue exceeds limit             | Calls `disconnect(1008, 'Middleware overflow')`.                     |
| Outbound buffer exceeds byte limit             | Calls `disconnect(1013, 'Backpressure overflow')`.                   |

---

# **18. Chapter 1 Key Takeaways**

* `EventSocket` is the **server-side event-protocol socket**.
* It wraps a core WebSocket connection; it does not parse frames or perform handshakes.
* `emit()` is overridden to send wire packets, not local events.
* Inbound normal packets become local `EventEmitter` events.
* Inbound ack replies use `__ack__`.
* Reserved inbound events are routed to `options.onReserved`.
* Reserved outbound events are blocked from application-level `emit()`.
* Rooms are delegated to the provided room manager.
* Backpressure and middleware buffering have hard safety caps.

---

Reply: “Begin Chapter 2” to continue.
