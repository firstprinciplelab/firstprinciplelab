# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 13 — Debugging & Troubleshooting Matrix**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/room-manager.js`, `src/ws/engine/RealtimeIO.js`, and `src/ws/client/RawSocketClient.js`.    

# **1. Chapter Summary**

This chapter documents how to diagnose `EventSocket` behavior in production: missing handlers, ignored packets, acknowledgement problems, reserved-event errors, room broadcast surprises, middleware buffering issues, and backpressure closes.

`EventSocket` is intentionally quiet in several failure paths. Malformed JSON packets are ignored. Reserved-handler errors are swallowed. Ack callback errors are swallowed. Backpressure is primarily visible through boolean return values and close reasons.

---

# **2. Troubleshooting Matrix**

| Symptom                                                                              | Likely Cause                                                                                                                                | How to Confirm                                                                  | Fix                                                                                                     |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Inbound event handler never fires                                                    | Packet is invalid JSON, not an array, or has fewer than two items.                                                                          | Log raw `conn` messages before `_handlePacket()`.                               | Send valid packets shaped as `[event, data]` or `[event, data, ackId]`.                                 |
| Inbound event handler never fires for a reserved event                               | Event exists in `reservedInbound` and `onReserved` is configured, so it is routed away from normal handlers.                                | Check `reservedInbound.has(event)` and `onReserved`.                            | Handle it inside `onReserved`, or remove it from the reserved set.                                      |
| Reserved event unexpectedly reaches normal handler                                   | `reservedInbound` was configured but `onReserved` was not provided.                                                                         | Inspect constructor options.                                                    | Pass both `reservedInbound` and `onReserved`.                                                           |
| `socket.emit()` sends data instead of triggering local listeners                     | `EventSocket` overrides `emit()` for wire output.                                                                                           | Check whether the code expects local `EventEmitter.emit()`.                     | Use `socket.on()` for inbound listeners. Only class internals use `super.emit()`.                       |
| `socket.emit()` throws `Event "<event>" is reserved and cannot be emitted directly.` | Event is in `_reservedOutbound` and `allowReservedOutbound` is not exactly `true`.                                                          | Inspect `reservedOutbound` and the event name.                                  | Use `socket.systemEmit()` from trusted engine/plugin code, or remove the event from `reservedOutbound`. |
| `socket.systemEmit()` succeeds for reserved event                                    | `systemEmit()` bypasses app-level reserved outbound blocking.                                                                               | Confirm call path uses `systemEmit()`, not `emit()`.                            | This is intended for trusted system/plugin sends.                                                       |
| `socket.to(room).emit()` can send a reserved event                                   | Room broadcast path does not check `_reservedOutbound`.                                                                                     | Review `to(room).emit()` path.                                                  | Restrict reserved room broadcasts to trusted code or wrap broadcasting in a policy layer.               |
| Client receives three-slot packet with `null` ack ID                                 | Direct `socket.emit(event, data)` always sends `[event, data, null]`.                                                                       | Inspect outbound packet.                                                        | Client parser should tolerate the third `null` slot.                                                    |
| Room broadcast packet has only two slots                                             | `socket.to(room).emit()` serializes `[event, data]`.                                                                                        | Inspect room broadcast packet.                                                  | This is expected; room broadcasts do not support ack IDs.                                               |
| Ack callback never fires on server                                                   | Client did not send `["__ack__", payload, ackId]`.                                                                                          | Log inbound ack packet shape.                                                   | Make client reply using `["__ack__", payload, ackId]`.                                                  |
| Ack callback never fires even though ack arrived                                     | Ack ID type mismatch, for example `1` versus `"1"`.                                                                                         | Inspect `_ackCallbacks` keys and inbound packet slot 2.                         | Use numeric ack IDs consistently.                                                                       |
| Ack callback receives wrong value                                                    | Ack payload and ack ID are in the wrong slots.                                                                                              | Inspect `__ack__` packet.                                                       | For `EventSocket`, use `["__ack__", payload, ackId]`.                                                   |
| Browser `RawSocketClient` callback does not align with server ack                    | Uploaded `RawSocketClient` treats slot 1 as ack ID and slot 2 as payload, while `EventSocket` sends slot 1 as payload and slot 2 as ack ID. | Compare `EventSocket._sendAck()` with `RawSocketClient` ack handler.            | Align one side before relying on browser/server acknowledgements.                                       |
| Ack callback throws but nothing logs                                                 | `EventSocket` catches and ignores ack callback errors.                                                                                      | Wrap callback body in a local `try/catch`.                                      | Handle logging and failure reporting inside the callback.                                               |
| Reserved handler throws but nothing logs                                             | `_onReserved` errors are swallowed.                                                                                                         | Add logging inside `onReserved`.                                                | Catch/report errors in the reserved handler and optionally reply with an ack error.                     |
| Socket closes with `1008 Middleware overflow`                                        | Socket is paused and `_pausedQueue.length > _maxPausedBuffer`.                                                                              | Check close code/reason and whether `paused` is true.                           | Keep middleware fast, call `resume()`, or increase `maxPausedBuffer` carefully.                         |
| Socket closes with `1013 Backpressure overflow`                                      | `EventSocket` outbound buffer exceeded `_maxBufferBytes`.                                                                                   | Check close reason exactly.                                                     | Reduce send rate, drop optional events, or tune `maxBufferBytes`.                                       |
| Socket closes with `1013 Backpressure: outgoing buffer overflow`                     | Core `WebSocketConnection` outgoing queue exceeded its own cap.                                                                             | Compare exact close reason.                                                     | Tune core connection `outgoingHighWaterMark` or reduce outbound volume.                                 |
| `socket.emit()` returns `false`                                                      | Message was buffered or overflow protection path was reached.                                                                               | Check return value from `emit()` or `rawSend()`.                                | Treat `false` as pressure; slow down optional sends.                                                    |
| `flushBuffer()` keeps returning `false`                                              | Core `conn.send()` continues to report pressure.                                                                                            | Log `flushBuffer()` result after `drain`.                                       | Wait for future `drain`, reduce output, or disconnect slow clients.                                     |
| Room broadcast does not reach sender                                                 | `socket.to(room).emit()` passes current socket as sender and default `RoomManager` excludes it.                                             | Check whether sender is in the room and whether `to(room)` was used.            | Send directly with `socket.emit()` as well if sender should receive the event.                          |
| Room broadcast does not reach anyone                                                 | Room does not exist or has no members.                                                                                                      | Use `rooms.size(room)` or `rooms.members(room)` with the default `RoomManager`. | Ensure sockets joined the exact same room key before broadcasting.                                      |
| Room remains after users leave                                                       | Custom room manager may not delete empty rooms.                                                                                             | Inspect adapter implementation.                                                 | With default `RoomManager`, empty rooms are deleted; fix custom adapter if needed.                      |
| Socket still appears in application registry after disconnect                        | Application code retained a reference.                                                                                                      | Check app-level socket maps.                                                    | Remove socket references in `socket.on('disconnect', ...)`.                                             |
| Memory grows after clients disconnect                                                | App retains disconnected sockets, keeping `_ackCallbacks`, `_buffer`, or `_pausedQueue` reachable.                                          | Inspect socket registries and pending callbacks.                                | Delete socket references on `disconnect`.                                                               |
| `reservedInbound: ['x']` crashes                                                     | Arrays do not have `.has()`.                                                                                                                | Check option type.                                                              | Use `new Set(['x'])`.                                                                                   |
| `reservedOutbound: ['x']` crashes when emitting                                      | Arrays do not have `.has()`.                                                                                                                | Check option type.                                                              | Use `new Set(['x'])`.                                                                                   |
| `paused: 'true'` does not pause                                                      | `paused` must be exact boolean `true`.                                                                                                      | Inspect option value type.                                                      | Use `paused: true`.                                                                                     |
| `allowReservedOutbound: 'true'` does not allow reserved emit                         | Must be exact boolean `true`.                                                                                                               | Inspect option value type.                                                      | Use `allowReservedOutbound: true`.                                                                      |
| `maxBufferBytes: Infinity` does not disable cap                                      | Non-finite value falls back to default `2 MiB`.                                                                                             | Inspect constructor initialization.                                             | Use a finite byte value.                                                                                |
| `maxPausedBuffer: Infinity` does not disable pause cap                               | Non-finite value falls back to `128`.                                                                                                       | Inspect constructor initialization.                                             | Use a finite number.                                                                                    |
| Circular payload crashes send                                                        | `JSON.stringify()` throws.                                                                                                                  | Try serializing payload before send.                                            | Send plain JSON-serializable data only.                                                                 |
| Error event appears from socket                                                      | Core connection emitted `error` and `EventSocket` re-emitted it locally.                                                                    | Register `socket.on('error', fn)`.                                              | Handle/log the error; connection lifecycle remains controlled by lower layers.                          |
| Namespace socket not receiving events                                                | `EventSocket` itself does not manage namespace maps.                                                                                        | Check `RealtimeIO` namespace resolution and `nsp.sockets`.                      | Debug at `RealtimeIO` layer, not inside `EventSocket`.                                                  |
| Socket closes with `1008 Unauthorized`                                               | `RealtimeIO` middleware authorization failed and called `socket.disconnect(1008, 'Unauthorized')`.                                          | Check middleware chain.                                                         | Fix middleware rejection or authentication logic.                                                       |
| Socket closes with `1008 Unknown namespace`                                          | `RealtimeIO` denied unknown namespace when dynamic namespaces are disabled.                                                                 | Check namespace path/query and `dynamicNamespaces`.                             | Create namespace before connection or enable dynamic namespaces.                                        |

---

# **3. Debugging Inbound Packet Handling**

Inbound handling starts here:

```js id="t5khg3"
this.conn.on('message', (payload) => this._handlePacket(payload));
```

`_handlePacket()` then:

1. buffers when paused
2. parses JSON
3. requires an array with at least two items
4. checks `__ack__`
5. checks reserved inbound events
6. emits normal local events

## **3.1 Minimal Inbound Diagnostic Wrapper**

When using a fake or custom connection during testing:

```js id="mh33mx"
conn.on('message', (payload) => {
  console.log('[raw inbound]', payload);
});
```

For production, prefer controlled diagnostics instead of logging every payload.

## **3.2 Common Invalid Packets**

These are ignored silently:

```js id="fevfg8"
not-json
{}
[]
["eventOnly"]
```

These are accepted structurally:

```json id="tvnl2s"
["chat",{"text":"hello"}]
["chat",{"text":"hello"},1]
```

> Note
> `EventSocket._handlePacket()` does not enforce `typeof event === 'string'`, even though `protocol.js` helpers do. If strict event-name validation is required, enforce it before or inside handlers.

---

# **4. Debugging Ack Problems**

## **4.1 Confirm Server-Sent Ack IDs**

Server sends:

```js id="k5bp3z"
socket.emit('client:confirm', data, callback);
```

Expected outbound packet:

```json id="7utacy"
["client:confirm",data,1]
```

Expected client reply:

```json id="wusg1s"
["__ack__",reply,1]
```

## **4.2 Confirm Client-Sent Ack Requests**

Client sends:

```json id="v87mjr"
["message:create",{"text":"hello"},42]
```

Server handler receives:

```js id="pjl9aj"
socket.on('message:create', (data, respond) => {
  respond({ ok: true });
});
```

Server sends:

```json id="nukvxp"
["__ack__",{"ok":true},42]
```

## **4.3 Ack Shape Warning With Uploaded Browser Client**

The uploaded `RawSocketClient` ack handler looks up callback by `data` and passes `ackId` to the callback:

```js id="4bbb9x"
if (event === '__ack__') {
  const cb = this.ackCallbacks.get(data);
  if (cb) {
    this.ackCallbacks.delete(data);
    cb(ackId);
  }
  return;
}
```

That expects:

```json id="zcqb7o"
["__ack__",ackId,response]
```

`EventSocket` sends:

```json id="24jqxf"
["__ack__",response,ackId]
```

> Compatibility warning
> Align the `__ack__` packet shape before relying on `EventSocket` and the uploaded `RawSocketClient` together for ack callbacks.

---

# **5. Debugging Reserved Events**

## **5.1 Confirm Inbound Reservation**

Reserved inbound only works when both are configured:

```js id="47cnfv"
reservedInbound: new Set(['system:event']),
onReserved(event, data, ack) {
  // handler
}
```

If `onReserved` is missing, the event can still reach normal handlers.

## **5.2 Confirm Outbound Reservation**

Direct outbound emit checks:

```js id="z19h1b"
this._reservedOutbound.has(event)
```

and throws:

```txt id="sj1u0z"
Event "<event>" is reserved and cannot be emitted directly.
```

Correct system path:

```js id="knb25b"
socket.systemEmit('system:event', data);
```

## **5.3 Reserved Event Debug Wrapper**

```js id="2xn5z4"
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:ping']),
  reservedOutbound: new Set(['system:pong']),

  onReserved(event, data, ack) {
    try {
      console.log('[reserved]', event, data);

      if (event === 'system:ping') {
        if (ack) ack({ ok: true });
        socket.systemEmit('system:pong', { ok: true });
      }
    } catch (err) {
      if (ack) {
        ack({
          ok: false,
          code: 'RESERVED_HANDLER_ERROR'
        });
      }
    }
  }
});
```

---

# **6. Debugging Pause and Middleware Buffering**

Pause buffering happens before JSON parsing:

```js id="p6tpxv"
if (this._paused) {
  this._pausedQueue.push(payload);
  if (this._pausedQueue.length > this._maxPausedBuffer) {
    this.disconnect(1008, 'Middleware overflow');
  }
  return;
}
```

## **6.1 Symptoms**

| Symptom                                | Cause                                       |
| -------------------------------------- | ------------------------------------------- |
| Events arrive only after authorization | Socket started with `paused: true`.         |
| Events never arrive                    | `resume()` was never called.                |
| Socket closes during authorization     | `_pausedQueue` exceeded `_maxPausedBuffer`. |
| Ack callbacks delayed                  | Ack packet is buffered while paused.        |

## **6.2 Diagnostic Pattern**

```js id="2kte46"
console.log({
  paused: socket.paused
});
```

For controlled engine-level debugging only:

```js id="d0s6eq"
console.log({
  pausedQueueLength: socket._pausedQueue.length
});
```

> Warning
> `_pausedQueue` is internal. Inspect it only during diagnostics, not as application logic.

---

# **7. Debugging Backpressure**

Backpressure is visible through boolean return values.

```js id="d8751g"
const ok = socket.emit('event', data);

if (ok === false) {
  console.log('event socket is buffering or overflow path was reached');
}
```

## **7.1 Exact Close Reasons**

| Layer                      |   Code | Reason                                   |
| -------------------------- | -----: | ---------------------------------------- |
| `EventSocket`              | `1013` | `Backpressure overflow`                  |
| Core `WebSocketConnection` | `1013` | `Backpressure: outgoing buffer overflow` |

Use the exact reason string to identify which layer closed the socket.

## **7.2 Diagnostic Pattern**

```js id="78ya74"
function emitMeasured(socket, event, data) {
  const ok = socket.emit(event, data);

  if (ok === false) {
    console.log('[pressure]', {
      socketId: socket.id,
      event
    });
  }

  return ok;
}
```

For engine-level debugging only:

```js id="f7bdbx"
console.log({
  bufferLength: socket._buffer.length,
  bufferBytes: socket._bufferBytes
});
```

---

# **8. Debugging Room Broadcasts**

## **8.1 Sender Exclusion**

This excludes sender:

```js id="31kve3"
socket.to('lobby').emit('chat:message', data);
```

To include sender:

```js id="kdk9pw"
socket.emit('chat:message', data);
socket.to('lobby').emit('chat:message', data);
```

## **8.2 Confirm Membership With Default `RoomManager`**

```js id="rez46j"
console.log({
  inRoom: rooms.has('lobby', socket),
  size: rooms.size('lobby'),
  members: rooms.members('lobby').map((s) => s.id)
});
```

`has`, `size`, `members`, and `allRooms` are methods of the provided `RoomManager`, not `EventSocket`. 

## **8.3 Confirm Broadcast Packet Shape**

Room broadcast:

```json id="3lgzop"
["chat:message",data]
```

Direct emit:

```json id="s025lx"
["chat:message",data,null]
```

---

# **9. Debugging Disconnect Cleanup**

When core `conn` emits `close`, `EventSocket` runs:

```js id="qn56ye"
try { this.leaveAll(); } catch (_) {}
super.emit('disconnect', code, reason);
```

## **9.1 Confirm Cleanup Runs**

```js id="xawz25"
socket.on('disconnect', (code, reason) => {
  console.log('disconnect', {
    id: socket.id,
    code,
    reason
  });
});
```

## **9.2 Release References**

```js id="g2q2ft"
const active = new Map();

function track(socket) {
  active.set(socket.id, socket);

  socket.on('disconnect', () => {
    active.delete(socket.id);
  });
}
```

Because `_ackCallbacks`, `_buffer`, and `_pausedQueue` are not cleared by the close handler, releasing the socket reference is the safest cleanup strategy.

---

# **10. Debugging Integration With `RealtimeIO`**

`RealtimeIO` constructs sockets in paused mode and resumes them after middleware authorization:

```js id="ok8ujo"
const socket = new EventSocket(coreConn, nsp.rooms, {
  paused: true,
  reservedInbound: this._reservedInbound,
  reservedOutbound: this._reservedOutbound,
  onReserved: (event, data, ack) =>
    this._dispatchReserved(nsp, socket, event, data, ack)
});
```

Then `_authorize(socket)` eventually calls:

```js id="75fim3"
socket.resume();
```

and emits connection events. 

## **10.1 Integration Symptoms**

| Symptom                                      | Likely Layer                                   |
| -------------------------------------------- | ---------------------------------------------- |
| Socket closes with `1008 Unauthorized`       | `RealtimeIO` middleware failure                |
| Socket closes with `1008 Unknown namespace`  | `RealtimeIO` namespace resolution              |
| Application connection handler never fires   | `RealtimeIO` authorization did not complete    |
| Reserved `rtc:*` event not handled           | Plugin registration or reserved event dispatch |
| Room exists in one namespace but not another | Namespace-scoped room managers                 |

Debug these at the `RealtimeIO` layer first, not inside `EventSocket`.

---

# **11. Debugging Checklist**

Use this sequence when diagnosing `EventSocket` issues:

1. Confirm the core connection emits `message`.
2. Confirm payload is valid JSON.
3. Confirm packet shape is `[event, data]` or `[event, data, ackId]`.
4. Confirm socket is not paused, or that `resume()` is called.
5. Confirm event is not reserved inbound.
6. Confirm handler is attached with `socket.on(...)`.
7. Confirm outbound sends are not returning `false` repeatedly.
8. Confirm room membership before broadcasting.
9. Confirm ack packet shape when using callbacks.
10. Confirm application removes socket references on `disconnect`.

---

# **12. Production Logging Recommendations**

Use structured logs at layer boundaries.

## **12.1 Inbound Parse Failures**

`EventSocket` does not log malformed JSON. Add optional diagnostics in a wrapper layer, not by modifying event handlers blindly.

```js id="xv3ftz"
function safeLogInbound(raw) {
  try {
    const parsed = JSON.parse(String(raw));
    if (!Array.isArray(parsed) || parsed.length < 2) {
      console.log('[ws:event:ignored]', { reason: 'BAD_PACKET_SHAPE' });
    }
  } catch {
    console.log('[ws:event:ignored]', { reason: 'BAD_JSON' });
  }
}
```

## **12.2 Backpressure**

```js id="l2scbd"
function emitLogged(socket, event, data) {
  const ok = socket.emit(event, data);

  if (ok === false) {
    console.log('[ws:event:backpressure]', {
      socketId: socket.id,
      event
    });
  }

  return ok;
}
```

## **12.3 Disconnect**

```js id="gqyrl5"
socket.on('disconnect', (code, reason) => {
  console.log('[ws:event:disconnect]', {
    socketId: socket.id,
    code,
    reason
  });
});
```

---

# **13. What Not to Debug in `EventSocket`**

Some symptoms belong to adjacent modules.

| Symptom                                                  | Correct Layer                     |
| -------------------------------------------------------- | --------------------------------- |
| HTTP upgrade returns `400 Bad Request`                   | `handshake.js`                    |
| HTTP upgrade returns `426 Upgrade Required`              | `handshake.js`                    |
| HTTP upgrade returns `403 Forbidden`                     | `handshake.js`                    |
| Route upgrade returns `404 Not Found`                    | router skin                       |
| Client frame not masked                                  | `FrameReceiver`                   |
| Payload too large at frame length                        | `FrameReceiver` / core connection |
| Invalid UTF-8 or compressed payload close                | core connection                   |
| Ping/pong heartbeat timeout                              | core connection                   |
| Unknown namespace                                        | `RealtimeIO`                      |
| WebRTC `BAD_JOIN`, `NO_TARGET`, `CROSS_NODE_UNAVAILABLE` | `WebRTCSignalingHub`              |
| Redis adapter readiness                                  | Redis room adapter                |
| Browser WebSocket not open                               | browser client                    |

`EventSocket` receives decoded messages and emits encoded event packets. It does not own lower-level transport behavior.

---

# **14. Debugging Anti-Patterns**

| Anti-Pattern                                  | Why It Is Risky                                     | Better Approach                                                         |
| --------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------- |
| Mutating `_buffer` manually                   | Breaks ordering and byte accounting.                | Use public send APIs and observe return values.                         |
| Clearing `_ackCallbacks` manually in app code | Can break pending request/response flows.           | Avoid unlimited ack use; release socket on disconnect.                  |
| Calling `_handlePacket()` from app code       | Bypasses connection-layer assumptions.              | Emit messages through `conn` in tests only.                             |
| Using `socket.emit()` for local server events | Sends a wire packet.                                | Use `socket.on()` for inbound; design separate local emitter if needed. |
| Ignoring `false` send returns                 | Pressure accumulates unnoticed.                     | Treat `false` as a signal to slow down or drop optional events.         |
| Logging every packet in production            | High overhead and possible sensitive data exposure. | Use sampled or structured diagnostics.                                  |
| Using arrays for reserved event sets          | `.has()` is required.                               | Use `Set`.                                                              |
| Holding socket references forever             | Retains queues and callbacks.                       | Delete references on `disconnect`.                                      |

---

# **15. Chapter 13 Key Takeaways**

* `EventSocket` silently ignores invalid JSON and malformed packet shapes.
* `socket.emit()` is outbound wire send, not local event emission.
* Reserved inbound events are routed to `onReserved` only when `onReserved` exists.
* Reserved outbound errors are expected when application code emits protected events.
* Ack packets must use `["__ack__", payload, ackId]` for `EventSocket`.
* The uploaded `RawSocketClient` uses a different ack slot interpretation and must be aligned.
* `1008 Middleware overflow` means paused inbound buffering exceeded its cap.
* `1013 Backpressure overflow` means `EventSocket` outbound buffering exceeded its cap.
* Room broadcasts exclude the sender and do not support acknowledgements.
* Disconnect cleanup removes room membership but does not clear ack maps or buffers.
* Most transport, handshake, frame, compression, namespace, Redis, and WebRTC-specific issues belong to adjacent modules.

---

Reply: “Begin Chapter 14” to continue.
