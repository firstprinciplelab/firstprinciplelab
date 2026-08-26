# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 16 — FAQ & Reference Appendix**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/protocol.js`, `src/ws/skins/events/room-manager.js`, `src/ws/engine/RealtimeIO.js`, and `src/ws/client/RawSocketClient.js`.     

# **1. Chapter Summary**

This chapter provides the final FAQ and reference appendix for `src/ws/skins/events/socket.js`.

It consolidates:

* direct questions and answers
* public API summary
* option defaults
* packet shapes
* event names
* close codes
* internal state map
* stable vs internal boundaries
* integration notes
* final quality gate

`EventSocket` is the RawNode WebSocket server-side event socket wrapper. It converts decoded WebSocket messages into JSON event packets, supports acknowledgement callbacks, delegates rooms to a room manager, supports middleware pause buffering, applies event-level backpressure buffering, and protects reserved protocol events when configured. 

---

# **2. FAQ**

## **Q1. What is `EventSocket`?**

`EventSocket` is a server-side event-protocol wrapper around a lower-level WebSocket connection.

It receives decoded `message` payloads from `conn`, parses JSON event packets, emits local inbound events through `EventEmitter`, sends outbound JSON packets through `conn.send(...)`, manages acknowledgement callbacks, delegates room membership to `rooms`, and handles reserved event routing.

It does not perform HTTP Upgrade, frame parsing, compression, masking validation, heartbeat, Redis relay, WebRTC signaling semantics, or browser reconnect behavior.

---

## **Q2. Is `EventSocket` the same as `WebSocketConnection`?**

No.

`WebSocketConnection` is the lower-level core WebSocket connection. It owns frame handling, message emission, ping/pong heartbeat, close behavior, compression decisions, and lower-level backpressure behavior.

`EventSocket` sits above it and adds the JSON event envelope layer:

```txt id="4qhwpv"
WebSocketConnection
  └── emits decoded "message" payloads
        └── EventSocket parses JSON event packets
```

`EventSocket` requires a `conn` object with:

```js id="r5nsvr"
conn.on(...)
conn.send(...)
conn.close(...)
```

---

## **Q3. Why does `socket.emit()` send data instead of triggering local listeners?**

`EventSocket` overrides `EventEmitter.emit()`.

In this module:

```js id="609pea"
socket.emit(event, data, callback)
```

means:

```txt id="kfd8fp"
send event packet to the connected client
```

Local inbound event dispatch is performed internally with:

```js id="exfbnd"
super.emit(event, data);
```

Application code should use:

```js id="n4ih2j"
socket.on('chat', handler);
```

to receive inbound events.

---

## **Q4. What packet shape does `EventSocket.emit()` send?**

`EventSocket.emit(event, data)` sends:

```json id="b9brqf"
["event",data,null]
```

`EventSocket.emit(event, data, callback)` sends:

```json id="gm3zmm"
["event",data,ackId]
```

This is because `_wireEmit()` always builds:

```js id="fws9p1"
[event, data, ackId]
```

with `ackId` set to `null` when no callback exists.

---

## **Q5. Why do room broadcasts use a different packet shape?**

`socket.to(room).emit(event, data)` serializes:

```js id="o96wxu"
[event, data]
```

not:

```js id="4zyag1"
[event, data, null]
```

The implementation is:

```js id="4w0dln"
const msg = JSON.stringify([event, data]);
this.rooms.broadcast(room, msg, this);
```

Room broadcasts do not support acknowledgement callbacks.

---

## **Q6. How do acknowledgements work?**

There are two directions.

Server sends event and waits for client reply:

```js id="p0apnv"
socket.emit('client:confirm', data, (reply) => {
  console.log(reply);
});
```

Server sends:

```json id="aq3nvc"
["client:confirm",data,1]
```

Client must reply in the shape expected by `EventSocket`:

```json id="a0dxgk"
["__ack__",reply,1]
```

Client sends event and waits for server reply:

```json id="1m22r2"
["message:create",{"text":"hello"},42]
```

Server handler receives a responder:

```js id="sn9sss"
socket.on('message:create', (data, respond) => {
  respond({ ok: true });
});
```

Server sends:

```json id="zugtpj"
["__ack__",{"ok":true},42]
```

---

## **Q7. Are ack callbacks automatically cleaned up?**

Only when a matching `__ack__` packet arrives.

The module does not implement:

* ack timeout
* ack retry
* ack cancellation
* ack cleanup on disconnect

Pending callbacks remain in `_ackCallbacks` while the `EventSocket` object remains reachable.

Release disconnected socket references in application code:

```js id="wk1lsc"
socket.on('disconnect', () => {
  activeSockets.delete(socket.id);
});
```

---

## **Q8. Is `EventSocket` compatible with the uploaded `RawSocketClient` acknowledgements?**

Not exactly as shown.

`EventSocket` sends ack packets as:

```json id="ozjzy7"
["__ack__",payload,ackId]
```

The uploaded `RawSocketClient` ack handler looks up the callback using the second slot and passes the third slot to the callback, which implies:

```json id="1mkdpc"
["__ack__",ackId,payload]
```

So the ack slot order differs. Align one side before relying on browser/server acknowledgement callbacks together. 

---

## **Q9. What are reserved events?**

Reserved events are protocol/system events that should not be handled or emitted like normal application events.

`EventSocket` supports:

```js id="1ygc9x"
reservedInbound
reservedOutbound
onReserved
systemEmit()
```

Reserved inbound events are routed to:

```js id="m7tiw9"
onReserved(event, data, ack)
```

Reserved outbound events are blocked from normal app-level `socket.emit(...)`.

---

## **Q10. What exact error is thrown for reserved outbound events?**

If application code calls `socket.emit(event, data)` and `event` exists in `_reservedOutbound`, the module throws:

```txt id="gwdrbt"
Event "<event>" is reserved and cannot be emitted directly.
```

Example:

```js id="k77hko"
const socket = new EventSocket(conn, rooms, {
  reservedOutbound: new Set(['rtc:joined'])
});

socket.emit('rtc:joined', {});
```

Throws:

```txt id="xje7z9"
Event "rtc:joined" is reserved and cannot be emitted directly.
```

---

## **Q11. How should system/plugin code emit reserved events?**

Use:

```js id="4uy4qf"
socket.systemEmit(event, data, callback);
```

`systemEmit()` bypasses application-level reserved outbound blocking by calling `_wireEmit()` directly.

This is the intended path for trusted engine/plugin protocols such as WebRTC signaling.

---

## **Q12. Does `socket.to(room).emit(...)` enforce reserved outbound protection?**

No.

Reserved outbound checks are implemented only in:

```js id="xf6hzr"
socket.emit(...)
```

The room broadcast path:

```js id="r3so44"
socket.to(room).emit(event, data)
```

does not check `_reservedOutbound`.

Treat room broadcasting of reserved protocol events as trusted engine/plugin behavior.

---

## **Q13. How does pause buffering work?**

When the socket is paused, inbound payloads are stored without being parsed:

```js id="if3gm7"
this._pausedQueue.push(payload);
```

If the queue exceeds `_maxPausedBuffer`, the socket disconnects with:

```txt id="tum0yi"
1008 Middleware overflow
```

When `resume()` is called, queued payloads are replayed in stored order.

This is used by `RealtimeIO` to buffer inbound packets while middleware authorization runs. 

---

## **Q14. How does outbound backpressure work?**

Outbound sends go through `rawSend()`.

If `conn.send(message)` returns `false`, the message is queued in `_buffer`.

When `conn` emits `drain`, `flushBuffer()` retries queued messages.

If `_bufferBytes` exceeds `_maxBufferBytes`, the socket disconnects with:

```txt id="j3sufg"
1013 Backpressure overflow
```

---

## **Q15. Does `EventSocket` validate event payload schemas?**

No.

It checks only that inbound data parses as JSON, is an array, and has at least two slots.

It does not validate:

* event name type
* payload schema
* ack ID type
* room names
* authorization
* payload size at this layer

Validate payloads in application handlers, middleware, or reserved protocol handlers.

---

## **Q16. Does `EventSocket` authenticate clients?**

No.

Authentication and authorization belong to higher layers such as `RealtimeIO` middleware or application code.

`RealtimeIO` runs middleware before adding the socket to the namespace socket map and before calling `socket.resume()`. 

---

## **Q17. Does `EventSocket` support binary event packets?**

Not as part of its event protocol.

Event APIs use JSON:

```js id="kyyvzk"
socket.emit(event, data)
socket.systemEmit(event, data)
socket.to(room).emit(event, data)
```

However, `rawSend(Buffer)` can send a raw Buffer through the core connection.

Inbound non-string payloads are converted with:

```js id="cfdc1k"
payload.toString()
```

then parsed as JSON.

---

## **Q18. Does `EventSocket` remove a socket from rooms on disconnect?**

Yes.

When `conn` emits `close`, `EventSocket` runs:

```js id="h904tw"
try { this.leaveAll(); } catch (_) {}
super.emit('disconnect', code, reason);
```

So it attempts room cleanup before emitting local `disconnect`.

With the provided `RoomManager`, `leaveAll(socket)` removes the socket from every room and deletes empty rooms. 

---

## **Q19. Does `EventSocket` clear buffers or ack callbacks on disconnect?**

No.

The close handler does not clear:

```js id="o7xy1q"
_ackCallbacks
_buffer
_pausedQueue
```

The recommended cleanup strategy is to release all application references to the socket on `disconnect`.

---

## **Q20. Is `EventSocket` browser-compatible?**

No.

It imports Node built-ins:

```js id="yx20yj"
node:events
node:crypto
```

and uses `Buffer`.

Use the browser client module for browser-side code.

---

# **3. Public API Reference Appendix**

## **3.1 Export**

```js id="nnrren"
export class EventSocket extends EventEmitter
```

| Export        | Type  | Purpose                                | Stable? |
| ------------- | ----- | -------------------------------------- | ------- |
| `EventSocket` | class | Server-side JSON event socket wrapper. | ✅       |

---

## **3.2 Constructor**

```js id="2jq6k5"
new EventSocket(conn, rooms, options = {})
```

| Parameter | Required | Meaning                                |
| --------- | -------: | -------------------------------------- |
| `conn`    |        ✅ | Core WebSocket connection-like object. |
| `rooms`   |        ✅ | Room manager-like object.              |
| `options` |        ❌ | Event socket configuration.            |

---

## **3.3 Public Members**

| Member                              | Kind            |               Returns | Purpose                                                 |
| ----------------------------------- | --------------- | --------------------: | ------------------------------------------------------- |
| `id`                                | property        | configured ID or UUID | Socket identifier.                                      |
| `conn`                              | property        |                object | Core connection dependency.                             |
| `rooms`                             | property        |                object | Room manager dependency.                                |
| `paused`                            | getter          |               boolean | Reports inbound pause state.                            |
| `pause()`                           | method          |                `this` | Enables inbound buffering.                              |
| `resume()`                          | method          |                `this` | Disables inbound buffering and replays queued payloads. |
| `disconnect(code, reason)`          | method          |           `undefined` | Calls `conn.close(code, reason)`.                       |
| `join(room)`                        | method          |                `this` | Delegates to `rooms.join(room, this)`.                  |
| `leave(room)`                       | method          |                `this` | Delegates to `rooms.leave(room, this)`.                 |
| `leaveAll()`                        | method          |                `this` | Delegates to `rooms.leaveAll(this)`.                    |
| `to(room)`                          | method          |                object | Returns room-target emitter.                            |
| `rawSend(message)`                  | method          |               boolean | Sends raw message or buffers under pressure.            |
| `flushBuffer()`                     | method          |               boolean | Attempts to flush outbound buffer.                      |
| `emit(event, data, callback)`       | method override |               boolean | Sends application event to client.                      |
| `systemEmit(event, data, callback)` | method          |               boolean | Sends system/plugin event to client.                    |

---

# **4. Options Reference Appendix**

| Option                  | Type             |           Default | Notes                           |
| ----------------------- | ---------------- | ----------------: | ------------------------------- |
| `id`                    | any truthy value |    `randomUUID()` | Used as-is when truthy.         |
| `reservedInbound`       | Set-like         |       `new Set()` | Must support `.has(event)`.     |
| `reservedOutbound`      | Set-like         |       `new Set()` | Must support `.has(event)`.     |
| `onReserved`            | function         |            `null` | Called as `(event, data, ack)`. |
| `allowReservedOutbound` | boolean          |           `false` | Must be exactly `true`.         |
| `paused`                | boolean          |           `false` | Must be exactly `true`.         |
| `maxPausedBuffer`       | finite number    |             `128` | Queue cap while paused.         |
| `maxBufferBytes`        | finite number    | `2 * 1024 * 1024` | Outbound buffer cap.            |

---

# **5. Packet Shape Appendix**

## **5.1 Direct Event Without Callback**

```js id="iil86s"
socket.emit('event', data);
```

Packet:

```json id="x0s0sm"
["event",data,null]
```

---

## **5.2 Direct Event With Callback**

```js id="k1kd4s"
socket.emit('event', data, callback);
```

Packet:

```json id="vpotqq"
["event",data,ackId]
```

---

## **5.3 System Event Without Callback**

```js id="ckv9x4"
socket.systemEmit('event', data);
```

Packet:

```json id="ijracl"
["event",data,null]
```

---

## **5.4 Room Broadcast**

```js id="qhfvuo"
socket.to(room).emit('event', data);
```

Packet:

```json id="yi1gpd"
["event",data]
```

---

## **5.5 Server Ack Reply**

```js id="xnntte"
respond(reply);
```

Packet:

```json id="l5u8ka"
["__ack__",reply,ackId]
```

---

## **5.6 Expected Client Ack Reply to Server Callback**

```json id="n71cgd"
["__ack__",reply,ackId]
```

---

# **6. Event Appendix**

## **6.1 Local Events Emitted by `EventSocket`**

| Event                      | Payload           | When                                                           |
| -------------------------- | ----------------- | -------------------------------------------------------------- |
| `disconnect`               | `(code, reason)`  | After core `conn` emits `close` and `leaveAll()` is attempted. |
| `error`                    | `(err)`           | When core `conn` emits `error`.                                |
| inbound app event          | `(data)`          | When inbound packet is `[event, data]`.                        |
| inbound app event with ack | `(data, respond)` | When inbound packet is `[event, data, ackId]`.                 |

---

## **6.2 Internal Sentinel Event**

| Event     | Purpose                                |
| --------- | -------------------------------------- |
| `__ack__` | Internal acknowledgement packet event. |

---

## **6.3 Confirmed Reserved Event Examples From WebRTC Plugin**

The WebRTC signaling module defines RTC events such as:

```txt id="u7oxey"
rtc:join
rtc:leave
rtc:offer
rtc:answer
rtc:ice
rtc:bye
rtc:renegotiate
rtc:joined
rtc:peers
rtc:peer-joined
rtc:peer-left
rtc:error
```

These are reserved by `WebRTCSignalingHub.register(io)` through `io.reserveEvents(...)`.

---

# **7. Close Code Appendix**

`EventSocket` directly uses these close codes/reasons:

| Trigger                  |   Code | Reason                  |
| ------------------------ | -----: | ----------------------- |
| `disconnect()` default   | `1000` | `''`                    |
| pause queue overflow     | `1008` | `Middleware overflow`   |
| outbound buffer overflow | `1013` | `Backpressure overflow` |

Adjacent layers may emit other close codes/reasons through the core connection. `EventSocket` forwards them through local `disconnect`.

---

# **8. Internal State Appendix**

| Internal Field           | Purpose                                     |
| ------------------------ | ------------------------------------------- |
| `_reservedInbound`       | Reserved inbound event set.                 |
| `_reservedOutbound`      | Reserved outbound event set.                |
| `_onReserved`            | Reserved event dispatcher.                  |
| `_allowReservedOutbound` | Boolean reserved outbound override.         |
| `_paused`                | Current pause state.                        |
| `_pausedQueue`           | Raw inbound payloads buffered while paused. |
| `_maxPausedBuffer`       | Pause queue cap.                            |
| `_buffer`                | Outbound message buffer.                    |
| `_bufferBytes`           | Approximate outbound buffered bytes.        |
| `_maxBufferBytes`        | Outbound buffer cap.                        |
| `_ackCounter`            | Next server-generated ack ID.               |
| `_ackCallbacks`          | Pending server ack callbacks.               |

These are not stable public API.

---

# **9. Internal Method Appendix**

| Internal Method                          | Purpose                                                           |
| ---------------------------------------- | ----------------------------------------------------------------- |
| `_enqueue(message)`                      | Adds outbound message to buffer or closes on overflow.            |
| `_wireEmit(event, data, callback, meta)` | Builds `[event, data, ackId]` packet and sends it.                |
| `_sendAck(ackId, payload)`               | Sends `["__ack__", payload, ackId]`.                              |
| `_handlePacket(payload)`                 | Parses inbound payload and dispatches ack/reserved/normal events. |

Do not call these from application code unless intentionally extending RawNode internals.

---

# **10. Dependency Shape Appendix**

## **10.1 Required `conn` Shape**

```js id="v7nw24"
conn.on(event, listener)
conn.send(message)
conn.close(code, reason)
```

Expected events:

```txt id="glf3ve"
message
close
error
drain
```

---

## **10.2 Required `rooms` Shape**

```js id="yrk3cl"
rooms.join(room, socket)
rooms.leave(room, socket)
rooms.leaveAll(socket)
rooms.broadcast(room, message, senderSocket)
```

The provided `RoomManager` also includes:

```js id="9mpknr"
has(room, socket)
size(room)
members(room)
allRooms()
```

Those are `RoomManager` APIs, not `EventSocket` APIs. 

---

# **11. Stable vs Internal Boundary**

## **11.1 Stable Public Surface**

```js id="tcoekp"
socket.id
socket.conn
socket.rooms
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
socket.once(event, listener)
socket.off(event, listener)
```

## **11.2 Internal / Non-Stable Surface**

```js id="1l0n2m"
socket._reservedInbound
socket._reservedOutbound
socket._onReserved
socket._allowReservedOutbound
socket._paused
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

---

# **12. Final Quality Gate**

| Required Category                 | Covered? | Location           |
| --------------------------------- | -------: | ------------------ |
| Title and one-paragraph summary   |        ✅ | Chapter 1          |
| When to use vs not use            |        ✅ | Chapter 1          |
| Mental model and ASCII flow       |        ✅ | Chapters 1, 6      |
| Quick start                       |        ✅ | Chapters 1, 2      |
| Exhaustive API reference          |        ✅ | Chapter 4          |
| Configuration/options deep dive   |        ✅ | Chapter 5          |
| At least 8 relevant recipes       |        ✅ | Chapter 11         |
| Performance guidance              |        ✅ | Chapter 12         |
| Debugging/troubleshooting matrix  |        ✅ | Chapter 13         |
| Security/safety notes             |        ✅ | Chapter 14         |
| Compatibility/runtime assumptions |        ✅ | Chapter 15         |
| FAQ with at least 8 questions     |        ✅ | Chapter 16         |
| Reference appendix                |        ✅ | Chapter 16         |
| Wire packet details               |        ✅ | Chapters 3, 8, 16  |
| Close code details                |        ✅ | Chapters 6, 10, 16 |
| Cleanup lifecycle                 |        ✅ | Chapter 6          |
| Options tables                    |        ✅ | Chapters 2, 5, 16  |
| Event tables                      |        ✅ | Chapters 4, 16     |

---

# **13. Final Module Summary**

`EventSocket` is the RawNode WebSocket event-envelope layer for server-side realtime communication. It is intentionally small, direct, and dependency-light: it wraps an existing core WebSocket connection, uses JSON array packets, exposes familiar event-socket APIs, delegates room behavior to a room manager, supports acknowledgements, protects reserved protocol events when configured, buffers inbound packets during middleware authorization, and protects outbound memory with a finite backpressure buffer.

Its boundaries are equally important: it is not the handshake layer, not the frame parser, not the browser client, not the Redis adapter, not the WebRTC signaling hub, and not an authentication system. Used correctly, it provides the clean event-protocol foundation that higher-level RawNode realtime systems build on.

---

Reply: “Begin Chapter 17” to continue.
