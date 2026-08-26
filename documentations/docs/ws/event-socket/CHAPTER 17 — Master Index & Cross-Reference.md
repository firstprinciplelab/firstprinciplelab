# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 17 — Master Index & Cross-Reference**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/room-manager.js`, `src/ws/skins/events/protocol.js`, and `src/ws/engine/RealtimeIO.js`.    

# **1. Chapter Summary**

This chapter is the searchable master index for `EventSocket`. It consolidates the module’s public API, internal machinery, packet shapes, lifecycle hooks, options, close reasons, reserved-event behavior, room behavior, acknowledgement behavior, and integration points.

It does not introduce new behavior. It is a lookup map for the source-proven API documented across Chapters 1–16.

---

# **2. Module Identity**

| Item            | Value                             |
| --------------- | --------------------------------- |
| Module name     | `Rawnode Websocket Event Socket`  |
| Module path     | `src/ws/skins/events/socket.js`   |
| Primary export  | `EventSocket`                     |
| Base class      | `EventEmitter` from `node:events` |
| Runtime         | Node.js/server-side               |
| Core dependency | WebSocket connection-like object  |
| Room dependency | Room manager-like object          |
| Packet format   | JSON arrays                       |
| Ack event       | `__ack__`                         |
| Browser module? | No                                |

---

# **3. Top-Level Export Index**

| Export        | Type                         | Purpose                                    | Stable? |
| ------------- | ---------------------------- | ------------------------------------------ | ------- |
| `EventSocket` | `class extends EventEmitter` | Server-side event-envelope socket wrapper. | ✅       |

```js
export class EventSocket extends EventEmitter {
  // ...
}
```

---

# **4. Constructor Index**

```js
new EventSocket(conn, rooms, options = {})
```

| Parameter | Required | Expected Shape                                       | Purpose                                                                        |
| --------- | -------: | ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| `conn`    |        ✅ | `.on()`, `.send()`, `.close()`                       | Lower-level WebSocket connection dependency.                                   |
| `rooms`   |        ✅ | `.join()`, `.leave()`, `.leaveAll()`, `.broadcast()` | Room manager dependency.                                                       |
| `options` |        ❌ | object                                               | Configures identity, reserved events, pause buffering, and outbound buffering. |

---

# **5. Public API Index**

| API                                        | Kind             | Category               | Returns                  | Notes                                                          |
| ------------------------------------------ | ---------------- | ---------------------- | ------------------------ | -------------------------------------------------------------- |
| `socket.id`                                | property         | Identity               | configured value or UUID | Defaults to `randomUUID()` when `options.id` is falsy.         |
| `socket.conn`                              | property         | Dependency             | object                   | Core connection reference.                                     |
| `socket.rooms`                             | property         | Dependency             | object                   | Room manager reference.                                        |
| `socket.paused`                            | getter           | State                  | boolean                  | Reads internal `_paused`.                                      |
| `socket.pause()`                           | method           | Middleware buffering   | `this`                   | Enables inbound queueing.                                      |
| `socket.resume()`                          | method           | Middleware buffering   | `this`                   | Replays queued inbound packets.                                |
| `socket.disconnect(code, reason)`          | method           | Lifecycle              | `undefined`              | Calls `conn.close(code, reason)`.                              |
| `socket.join(room)`                        | method           | Rooms                  | `this`                   | Delegates to `rooms.join(room, this)`.                         |
| `socket.leave(room)`                       | method           | Rooms                  | `this`                   | Delegates to `rooms.leave(room, this)`.                        |
| `socket.leaveAll()`                        | method           | Rooms / cleanup        | `this`                   | Delegates to `rooms.leaveAll(this)`.                           |
| `socket.to(room)`                          | method           | Rooms                  | object                   | Returns room-target emitter.                                   |
| `socket.to(room).emit(event, data)`        | public-by-return | Rooms                  | `undefined`              | Broadcasts `[event, data]`, excluding sender.                  |
| `socket.rawSend(message)`                  | method           | Low-level send         | boolean                  | Sends string/Buffer or JSON-stringifies other values.          |
| `socket.flushBuffer()`                     | method           | Backpressure           | boolean                  | Flushes outbound buffer.                                       |
| `socket.emit(event, data, callback)`       | override         | Outbound events        | boolean                  | Sends `[event, data, ackId]`; blocks reserved outbound events. |
| `socket.systemEmit(event, data, callback)` | method           | System outbound events | boolean                  | Sends reserved/system events.                                  |

---

# **6. Inherited EventEmitter API Index**

`EventSocket` inherits listener registration methods from `EventEmitter`.

| API                                      | Purpose                           | Notes                              |
| ---------------------------------------- | --------------------------------- | ---------------------------------- |
| `socket.on(event, listener)`             | Register local inbound listener.  | Use for client-sent event packets. |
| `socket.once(event, listener)`           | Register one-time local listener. | Inherited.                         |
| `socket.off(event, listener)`            | Remove listener.                  | Inherited.                         |
| `socket.removeListener(event, listener)` | Remove listener.                  | Inherited.                         |
| `socket.removeAllListeners(event?)`      | Remove listeners.                 | Inherited.                         |
| `socket.listenerCount(event)`            | Count listeners.                  | Inherited.                         |

> Warning
> `socket.emit(...)` is not normal local `EventEmitter.emit(...)` on this class. It sends a packet to the connected client.

---

# **7. Options Index**

| Option                  |           Default | Category             | Behavior                                                     |
| ----------------------- | ----------------: | -------------------- | ------------------------------------------------------------ |
| `id`                    |    `randomUUID()` | Identity             | Used as `socket.id` when truthy.                             |
| `reservedInbound`       |       `new Set()` | Reserved events      | Events routed to `onReserved`.                               |
| `reservedOutbound`      |       `new Set()` | Reserved events      | Events blocked from app-level `emit()`.                      |
| `onReserved`            |            `null` | Reserved events      | Called as `(event, data, ack)`.                              |
| `allowReservedOutbound` |           `false` | Reserved events      | Allows app-level reserved `emit()` only when exactly `true`. |
| `paused`                |           `false` | Middleware buffering | Starts inbound buffering only when exactly `true`.           |
| `maxPausedBuffer`       |             `128` | Safety cap           | Max inbound packets queued while paused.                     |
| `maxBufferBytes`        | `2 * 1024 * 1024` | Safety cap           | Max outbound buffered bytes before close.                    |

---

# **8. Packet Shape Index**

| Operation                                 | Packet Shape                  |
| ----------------------------------------- | ----------------------------- |
| Direct emit without callback              | `[event, data, null]`         |
| Direct emit with callback                 | `[event, data, ackId]`        |
| System emit without callback              | `[event, data, null]`         |
| System emit with callback                 | `[event, data, ackId]`        |
| Room broadcast                            | `[event, data]`               |
| Server ack reply                          | `["__ack__", payload, ackId]` |
| Expected client ack reply                 | `["__ack__", payload, ackId]` |
| Protocol helper `pack(event, data, null)` | `[event, data]`               |

`EventSocket._wireEmit()` always includes the third packet slot. The standalone `protocol.js` helper omits it when `ackId` is `null` or `undefined`. 

---

# **9. Inbound Dispatch Index**

| Inbound Packet                                   | Result                                    |
| ------------------------------------------------ | ----------------------------------------- |
| Invalid JSON                                     | Ignored silently.                         |
| Non-array JSON                                   | Ignored silently.                         |
| Array with fewer than 2 items                    | Ignored silently.                         |
| `["__ack__", data, ackId]`                       | Resolves stored callback for `ackId`.     |
| `[reservedEvent, data]` with `onReserved`        | Calls `onReserved(event, data, null)`.    |
| `[reservedEvent, data, ackId]` with `onReserved` | Calls `onReserved(event, data, ack)`.     |
| `[event, data]`                                  | Calls `super.emit(event, data)`.          |
| `[event, data, ackId]`                           | Calls `super.emit(event, data, respond)`. |

---

# **10. Outbound Send Index**

| API                                        | Reserved Check? | Ack Support? | Backpressure Handling? |
| ------------------------------------------ | --------------: | -----------: | ---------------------: |
| `socket.emit(event, data)`                 |               ✅ |            ❌ |                      ✅ |
| `socket.emit(event, data, callback)`       |               ✅ |            ✅ |                      ✅ |
| `socket.systemEmit(event, data)`           |               ❌ |            ❌ |                      ✅ |
| `socket.systemEmit(event, data, callback)` |               ❌ |            ✅ |                      ✅ |
| `socket.to(room).emit(event, data)`        |               ❌ |            ❌ |  Recipient `rawSend()` |
| `socket.rawSend(message)`                  |               ❌ |            ❌ |                      ✅ |
| `respond(reply)`                           |               ❌ |          N/A |                      ✅ |

---

# **11. Room API Index**

| API                                 | Delegates To                         | Sender Included? | Packet Shape    |
| ----------------------------------- | ------------------------------------ | ---------------: | --------------- |
| `socket.join(room)`                 | `rooms.join(room, socket)`           |              N/A | None            |
| `socket.leave(room)`                | `rooms.leave(room, socket)`          |              N/A | None            |
| `socket.leaveAll()`                 | `rooms.leaveAll(socket)`             |              N/A | None            |
| `socket.to(room).emit(event, data)` | `rooms.broadcast(room, msg, socket)` |               No | `[event, data]` |

With the provided `RoomManager`, room state is stored as `Map<room, Set<EventSocket>>`, and `broadcast()` sends via each recipient’s `rawSend(message)`. 

---

# **12. Ack System Index**

| Item                         | Behavior                             |
| ---------------------------- | ------------------------------------ |
| Ack event name               | `__ack__`                            |
| Initial server ack ID        | `1`                                  |
| Ack counter field            | `_ackCounter`                        |
| Ack callback map             | `_ackCallbacks`                      |
| Server callback registration | `_ackCallbacks.set(ackId, callback)` |
| Server callback resolution   | inbound `["__ack__", data, ackId]`   |
| Callback argument            | `data`                               |
| Callback deletion            | before callback invocation           |
| Callback errors              | swallowed                            |
| Ack timeout                  | ❌ Not implemented                    |
| Ack retry                    | ❌ Not implemented                    |
| Ack cleanup on disconnect    | ❌ Not implemented                    |

---

# **13. Reserved Event Index**

| Mechanism                           | Purpose                                                          |
| ----------------------------------- | ---------------------------------------------------------------- |
| `reservedInbound`                   | Intercepts inbound protocol/system events.                       |
| `reservedOutbound`                  | Blocks app-level direct emission of protocol/system events.      |
| `onReserved(event, data, ack)`      | Handles reserved inbound events.                                 |
| `systemEmit(event, data, callback)` | Sends reserved outbound events from trusted code.                |
| `allowReservedOutbound`             | Allows direct app-level reserved emits only when exactly `true`. |

Confirmed reserved WebRTC event examples:

```txt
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

# **14. Buffering Index**

## **14.1 Inbound Pause Buffer**

| Field              | Purpose                               |
| ------------------ | ------------------------------------- |
| `_paused`          | Whether inbound packets are buffered. |
| `_pausedQueue`     | Raw inbound payload queue.            |
| `_maxPausedBuffer` | Queue cap; default `128`.             |

Overflow close:

```txt
1008 Middleware overflow
```

## **14.2 Outbound Backpressure Buffer**

| Field             | Purpose                        |
| ----------------- | ------------------------------ |
| `_buffer`         | Queued outbound messages.      |
| `_bufferBytes`    | Approximate queued byte count. |
| `_maxBufferBytes` | Byte cap; default `2 MiB`.     |

Overflow close:

```txt
1013 Backpressure overflow
```

---

# **15. Local Event Index**

| Local Event                | Payload           | Trigger                              |
| -------------------------- | ----------------- | ------------------------------------ |
| `disconnect`               | `(code, reason)`  | Core `conn` emits `close`.           |
| `error`                    | `(err)`           | Core `conn` emits `error`.           |
| inbound app event          | `(data)`          | Client sends `[event, data]`.        |
| inbound app event with ack | `(data, respond)` | Client sends `[event, data, ackId]`. |

---

# **16. Core Connection Event Index**

`EventSocket` listens to these `conn` events:

| `conn` Event | EventSocket Action                               |
| ------------ | ------------------------------------------------ |
| `message`    | Calls `_handlePacket(payload)`.                  |
| `close`      | Calls `leaveAll()` and emits local `disconnect`. |
| `error`      | Emits local `error`.                             |
| `drain`      | Calls `flushBuffer()`.                           |

---

# **17. Close Code Index**

|   Code | Reason                  | Trigger                                   |
| -----: | ----------------------- | ----------------------------------------- |
| `1000` | `''`                    | Default `disconnect()`.                   |
| `1008` | `Middleware overflow`   | Paused inbound queue exceeded cap.        |
| `1013` | `Backpressure overflow` | EventSocket outbound buffer exceeded cap. |

Adjacent layers may emit other close reasons, including core connection backpressure and namespace authorization outcomes.

---

# **18. Integration Index**

| Module                | Integration Point                                                               |
| --------------------- | ------------------------------------------------------------------------------- |
| `WebSocketConnection` | Provides decoded `message`, `send()`, `close()`, `drain`.                       |
| `RoomManager`         | Provides local room membership and broadcast.                                   |
| `RealtimeIO`          | Creates `EventSocket`, passes namespace rooms, reserved sets, and `onReserved`. |
| `WebRTCSignalingHub`  | Uses reserved events and `systemEmit()` through `RealtimeIO`.                   |
| `RawSocketClient`     | Browser-side event client; ack shape requires alignment with `EventSocket`.     |
| `protocol.js`         | Defines helper packet functions; `EventSocket` does not directly use them.      |

---

# **19. Internal Machinery Index**

| Internal Member          | Category        | Purpose                               |
| ------------------------ | --------------- | ------------------------------------- |
| `_reservedInbound`       | Reserved events | Set-like inbound reserved policy.     |
| `_reservedOutbound`      | Reserved events | Set-like outbound reserved policy.    |
| `_onReserved`            | Reserved events | Reserved inbound dispatcher.          |
| `_allowReservedOutbound` | Reserved events | App-level reserved emit override.     |
| `_paused`                | Middleware      | Inbound pause state.                  |
| `_pausedQueue`           | Middleware      | Raw inbound queue while paused.       |
| `_maxPausedBuffer`       | Safety          | Inbound queue cap.                    |
| `_buffer`                | Backpressure    | Outbound queue.                       |
| `_bufferBytes`           | Backpressure    | Outbound byte count.                  |
| `_maxBufferBytes`        | Safety          | Outbound byte cap.                    |
| `_ackCounter`            | Ack             | Next server-generated ack ID.         |
| `_ackCallbacks`          | Ack             | Pending callback map.                 |
| `_enqueue()`             | Backpressure    | Adds outbound message to queue.       |
| `_wireEmit()`            | Outbound        | Builds `[event, data, ackId]` packet. |
| `_sendAck()`             | Ack             | Sends `["__ack__", payload, ackId]`.  |
| `_handlePacket()`        | Inbound         | Parses and dispatches inbound packet. |

---

# **20. Error Message Index**

| Error / Reason                                                | Source                                                               |
| ------------------------------------------------------------- | -------------------------------------------------------------------- |
| `Event "<event>" is reserved and cannot be emitted directly.` | Thrown by `emit()` for reserved outbound events.                     |
| `Middleware overflow`                                         | Close reason for paused inbound queue overflow.                      |
| `Backpressure overflow`                                       | Close reason for EventSocket outbound buffer overflow.               |
| `UNHANDLED_RESERVED_EVENT`                                    | Default `RealtimeIO` ack code when no plugin handles reserved event. |

---

# **21. Search Terms Index**

| Search Term             | Meaning                                   |
| ----------------------- | ----------------------------------------- |
| `EventSocket`           | Main exported class.                      |
| `ACK_EVENT`             | Internal `__ack__` constant.              |
| `paused`                | Inbound buffering state.                  |
| `resume`                | Replays paused inbound queue.             |
| `rawSend`               | Low-level outbound send path.             |
| `flushBuffer`           | Drains outbound buffer.                   |
| `systemEmit`            | Trusted reserved-event send path.         |
| `reservedInbound`       | Inbound system event interception.        |
| `reservedOutbound`      | Outbound system event blocking.           |
| `onReserved`            | Reserved event dispatcher.                |
| `Backpressure overflow` | EventSocket outbound buffer close reason. |
| `Middleware overflow`   | Pause-buffer close reason.                |
| `RoomManager`           | Local room storage dependency.            |
| `RealtimeIO`            | Higher-level namespace/middleware engine. |

---

# **22. Final Cross-Reference by Task**

| Task                                | Use                                  |
| ----------------------------------- | ------------------------------------ |
| Receive a client event              | `socket.on(event, listener)`         |
| Send a direct event                 | `socket.emit(event, data)`           |
| Send direct event with client reply | `socket.emit(event, data, callback)` |
| Reply to a client event             | `respond(reply)`                     |
| Send a trusted protocol event       | `socket.systemEmit(event, data)`     |
| Join a room                         | `socket.join(room)`                  |
| Leave a room                        | `socket.leave(room)`                 |
| Leave all rooms                     | `socket.leaveAll()`                  |
| Broadcast to others in room         | `socket.to(room).emit(event, data)`  |
| Send raw pre-encoded packet         | `socket.rawSend(message)`            |
| Pause inbound packets               | `socket.pause()`                     |
| Resume inbound packets              | `socket.resume()`                    |
| Close socket                        | `socket.disconnect(code, reason)`    |
| Flush outbound buffer               | `socket.flushBuffer()`               |
| Handle cleanup                      | `socket.on('disconnect', fn)`        |
| Handle core errors                  | `socket.on('error', fn)`             |

---

# **23. Chapter 17 Key Takeaways**

* `EventSocket` has one public export: `EventSocket`.
* The constructor requires `conn` and `rooms`.
* Public methods are intentionally small and direct.
* `socket.emit()` is outbound wire send, not local event emission.
* `socket.on()` is the primary inbound application event API.
* Packet shapes differ between direct emit, room broadcast, and protocol helpers.
* Ack packets use `["__ack__", payload, ackId]` in `EventSocket`.
* Reserved outbound protection applies to `socket.emit()`, not `rawSend()` or `to(room).emit()`.
* Backpressure and middleware buffering have explicit caps and close reasons.
* Room behavior is delegated to the injected room manager.
* `RealtimeIO` adds namespaces, middleware authorization, metadata, and plugin dispatch on top of `EventSocket`.

---

Reply: “Begin Chapter 18” to continue.
