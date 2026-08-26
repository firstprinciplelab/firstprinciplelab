# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 15 — Compatibility & Runtime Assumptions**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/engine/RealtimeIO.js`, `src/ws/skins/events/room-manager.js`, `src/ws/client/RawSocketClient.js`, and the RawNode WebSocket documentation contract.     

# **1. Chapter Summary**

`src/ws/skins/events/socket.js` is a **Node.js/server-side event socket module**. It depends on Node built-ins, a core WebSocket connection-like object, a room manager-like object, and the global `Buffer`.

It is not browser-compatible by itself. Browser-side behavior belongs to `RawSocketClient.js`, which relies on the global browser `WebSocket` API and has its own packet handling rules. 

---

# **2. Runtime Classification**

| Runtime               | Supported by `EventSocket`? | Notes                                                                     |
| --------------------- | --------------------------: | ------------------------------------------------------------------------- |
| Node.js server        |                           ✅ | Uses `node:events`, `node:crypto`, and `Buffer`.                          |
| Browser main thread   |                           ❌ | Imports Node built-ins and expects a server-side connection object.       |
| Service Worker        |                           ❌ | No browser WebSocket client implementation here.                          |
| Deno                  |       ⚠️ Needs verification | Node built-in import compatibility depends on runtime configuration.      |
| Bun                   |       ⚠️ Needs verification | May support Node built-ins, but this module’s target is Node server code. |
| Edge runtime          |                           ❌ | Requires Node built-ins and `Buffer`.                                     |
| UDP/STUN runtime      |                           ❌ | STUN is handled by `StunServer`, not `EventSocket`.                       |
| Redis adapter runtime |                           ❌ | Redis room relay is handled by the Redis adapter, not this module.        |

---

# **3. Node.js Built-In Dependencies**

The module imports:

```js id="j1de0a"
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
```

It also uses `Buffer`:

```js id="lndizj"
Buffer.isBuffer(message)
Buffer.byteLength(message)
```

| Dependency    | Required? | Used For                                                        |
| ------------- | --------: | --------------------------------------------------------------- |
| `node:events` |         ✅ | `EventSocket extends EventEmitter`.                             |
| `node:crypto` |         ✅ | `randomUUID()` for default `socket.id`.                         |
| `Buffer`      |         ✅ | Detecting raw buffer messages and computing queued byte length. |

> Compatibility note
> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

---

# **4. Core Connection Compatibility**

`EventSocket` requires an already-created core connection object.

The constructor immediately calls:

```js id="gkambr"
this.conn.on('message', (payload) => this._handlePacket(payload));
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
this.conn.on('error', (err) => super.emit('error', err));
this.conn.on('drain', () => this.flushBuffer());
```

And methods later call:

```js id="dkc4xs"
this.conn.send(message)
this.conn.close(code, reason)
```

## **4.1 Required Connection Shape**

| Required Member       | Required Type              | Used By                          |
| --------------------- | -------------------------- | -------------------------------- |
| `on(event, listener)` | function                   | Constructor listener attachment. |
| `send(message)`       | function returning boolean | `rawSend()` and `flushBuffer()`. |
| `close(code, reason)` | function                   | `disconnect()`.                  |

## **4.2 Expected Connection Events**

| Event     | Expected Payload | Used For                             |
| --------- | ---------------- | ------------------------------------ |
| `message` | `payload`        | Event packet parsing.                |
| `close`   | `(code, reason)` | Room cleanup and local `disconnect`. |
| `error`   | `(err)`          | Local `error` re-emission.           |
| `drain`   | none required    | Outbound buffer flushing.            |

---

# **5. Compatibility With `WebSocketConnection`**

`EventSocket` is designed to wrap the RawNode core `WebSocketConnection`.

The core connection emits decoded `message` events and exposes `send(...)`, `close(...)`, and `drain` behavior. `EventSocket` then adds event envelopes, room delegation, reserved event dispatch, acknowledgement callbacks, and additional outbound buffering.

```txt id="2yxv7y"
WebSocketConnection
  - frame parsing
  - compression/decompression
  - ping/pong heartbeat
  - close frame behavior
  - core send queue
  - drain event

EventSocket
  - JSON event packets
  - local event handlers
  - acks
  - rooms
  - reserved events
  - pause buffer
  - event-level backpressure buffer
```

The core connection owns WebSocket protocol mechanics. `EventSocket` owns event-protocol mechanics.

---

# **6. Room Manager Compatibility**

`EventSocket` requires a room manager-like dependency.

It calls:

```js id="hm8s5c"
this.rooms.join(room, this);
this.rooms.leave(room, this);
this.rooms.leaveAll(this);
this.rooms.broadcast(room, msg, this);
```

## **6.1 Required Room Manager Shape**

| Required Method                          | Used By                               | Expected Behavior                 |
| ---------------------------------------- | ------------------------------------- | --------------------------------- |
| `join(room, socket)`                     | `socket.join(room)`                   | Add socket to room.               |
| `leave(room, socket)`                    | `socket.leave(room)`                  | Remove socket from room.          |
| `leaveAll(socket)`                       | `socket.leaveAll()` and close cleanup | Remove socket from all rooms.     |
| `broadcast(room, message, senderSocket)` | `socket.to(room).emit(...)`           | Send raw message to room members. |

The provided `RoomManager` stores rooms as:

```js id="o5x13k"
this.rooms = new Map(); // room -> Set<EventSocket>
```

and broadcasts by calling:

```js id="dh2haf"
socket.rawSend(message);
```

on each room member except the sender when sender exclusion is requested. 

---

# **7. Browser Compatibility Boundary**

`EventSocket` is not the browser client.

The browser client module is `RawSocketClient.js`, which:

* has no imports
* relies on the global `WebSocket`
* implements a small `TinyEmitter`
* connects with `new WebSocket(this.url, this.options.protocols)`
* sends JSON event envelopes through `ws.send(...)` 

## **7.1 Server Module vs Browser Module**

| Capability                       |     `EventSocket` |                     `RawSocketClient` |
| -------------------------------- | ----------------: | ------------------------------------: |
| Runs in Node.js                  |                 ✅ |                    ❌ browser-oriented |
| Runs in browser                  |                 ❌ |                                     ✅ |
| Uses `node:events`               |                 ✅ |                                     ❌ |
| Uses `node:crypto`               |                 ✅ |                                     ❌ |
| Uses global `WebSocket`          |                 ❌ |                                     ✅ |
| Wraps core server connection     |                 ✅ |                                     ❌ |
| Creates browser WebSocket        |                 ❌ |                                     ✅ |
| Supports local rooms             | ✅ through `rooms` |                                     ❌ |
| Supports reserved event plumbing |                 ✅ |                                     ❌ |
| Supports ack callbacks           |                 ✅ | ✅, but shape differs in uploaded code |

---

# **8. Acknowledgement Compatibility Warning**

`EventSocket` uses:

```js id="cb7uae"
["__ack__", payload, ackId]
```

The uploaded `RawSocketClient` ack handler interprets `__ack__` differently:

```js id="v7p354"
if (event === '__ack__') {
  const cb = this.ackCallbacks.get(data);
  if (cb) {
    this.ackCallbacks.delete(data);
    cb(ackId);
  }
  return;
}
```

This means the uploaded browser client expects the second slot to be the ack ID and the third slot to be the payload:

```json id="x71xnk"
["__ack__",ackId,payload]
```

But `EventSocket` sends:

```json id="mu580y"
["__ack__",payload,ackId]
```

> Compatibility warning
> As shown, `EventSocket` and the uploaded `RawSocketClient` do not agree on `__ack__` slot order. Align one side before relying on browser/server acknowledgement callbacks.

---

# **9. Protocol Helper Compatibility**

The protocol helper module defines:

```js id="sccxeb"
pack(event, data, ackId)
unpack(raw)
unpacked(raw)
```

`pack(event, data, ackId)` omits the ack slot when `ackId` is `undefined` or `null`:

```js id="k61ylv"
if (ackId === undefined || ackId === null) {
  return JSON.stringify([event, data]);
}
return JSON.stringify([event, data, ackId]);
```

`EventSocket._wireEmit()` does not use `pack()` and always includes the third slot:

```js id="m6f650"
const packet = [event, data, ackId];
return this.rawSend(JSON.stringify(packet));
```

## **Compatibility Impact**

| Producer                                 | No-Ack Packet Shape   |
| ---------------------------------------- | --------------------- |
| `protocol.pack(event, data, null)`       | `[event, data]`       |
| `EventSocket.emit(event, data)`          | `[event, data, null]` |
| `EventSocket.to(room).emit(event, data)` | `[event, data]`       |

Client parsers should tolerate both two-slot and three-slot packets where the third slot is `null`.

---

# **10. Module System Assumptions**

The source uses ES module syntax:

```js id="m34ck4"
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';

export class EventSocket extends EventEmitter {
  // ...
}
```

## **Implications**

| Environment         | Requirement                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------- |
| Node.js ESM project | Compatible with `import`.                                                                                     |
| CommonJS project    | Requires transpilation, dynamic import, or an ESM-compatible loading strategy.                                |
| Bundler             | Must understand `node:` built-in specifiers.                                                                  |
| Browser bundling    | Not appropriate unless Node built-ins and server dependencies are shimmed, which is not the intended runtime. |

---

# **11. `Buffer` Assumption**

`EventSocket` uses `Buffer` without importing it:

```js id="autndn"
Buffer.isBuffer(message)
Buffer.byteLength(message)
```

In Node.js, `Buffer` is available globally.

In strict non-Node runtimes, `Buffer` may be absent unless provided.

## **Practical Guidance**

For Node server usage, no action is needed.

For alternative runtimes, verify `Buffer` availability before using this module.

---

# **12. EventEmitter Compatibility**

`EventSocket` extends Node’s `EventEmitter`:

```js id="xovrim"
export class EventSocket extends EventEmitter
```

This means local listener APIs come from Node:

```js id="b45fsw"
socket.on(event, listener)
socket.once(event, listener)
socket.off(event, listener)
socket.removeListener(event, listener)
```

## **Important Override**

`EventSocket` overrides:

```js id="07z203"
emit(event, data, callback)
```

So inherited `emit()` semantics are replaced for application calls.

| Method             | Meaning on `EventSocket`               |
| ------------------ | -------------------------------------- |
| `socket.on(...)`   | Register local inbound event listener. |
| `socket.emit(...)` | Send server-to-client event packet.    |
| `super.emit(...)`  | Internal local event dispatch.         |

> Warning
> Do not use `socket.emit(...)` expecting normal Node `EventEmitter` local dispatch.

---

# **13. Compatibility With `RealtimeIO`**

`RealtimeIO` constructs `EventSocket` with:

```js id="jjlm6w"
const socket = new EventSocket(coreConn, nsp.rooms, {
  paused: true,
  reservedInbound: this._reservedInbound,
  reservedOutbound: this._reservedOutbound,
  onReserved: (event, data, ack) =>
    this._dispatchReserved(nsp, socket, event, data, ack)
});
```

Then attaches metadata:

```js id="g6xjj0"
socket.server = this;
socket.nsp = nsp;
socket.request = req || null;
socket.handshake = this._makeHandshake(req);
socket.data = {};
```

and joins a direct room:

```js id="qhk935"
try { socket.join(socket.id); } catch (_) {}
```

These compatibility fields are not created by `EventSocket`; they are added by `RealtimeIO`. 

## **13.1 EventSocket Alone vs RealtimeIO Socket**

| Field / Behavior         | Direct `EventSocket` | `RealtimeIO`-created socket |
| ------------------------ | -------------------: | --------------------------: |
| `id`                     |                    ✅ |                           ✅ |
| `conn`                   |                    ✅ |                           ✅ |
| `rooms`                  |                    ✅ |                           ✅ |
| `server`                 |                    ❌ |                           ✅ |
| `nsp`                    |                    ❌ |                           ✅ |
| `request`                |                    ❌ |                           ✅ |
| `handshake`              |                    ❌ |                           ✅ |
| `data`                   |                    ❌ |                           ✅ |
| starts paused            |         configurable |                           ✅ |
| middleware authorization |                    ❌ |                           ✅ |
| namespace socket map     |                    ❌ |                           ✅ |

---

# **14. Namespace Assumptions**

`EventSocket` itself has no namespace logic.

Namespaces are handled by `RealtimeIO`, which maintains:

```js id="o582fd"
this._namespaces = new Map();
```

and each namespace has:

```js id="i6zdxm"
this.rooms = new RoomManager();
this.sockets = new Map();
```

Because `EventSocket` receives `nsp.rooms`, room membership is namespace-scoped when the socket is created by `RealtimeIO`.

## **Compatibility Note**

Direct `EventSocket` usage has no namespace isolation unless the caller supplies separate room managers.

---

# **15. WebRTC Signaling Compatibility**

`EventSocket` does not implement WebRTC signaling.

It supports WebRTC signaling indirectly through reserved events.

`WebRTCSignalingHub` reserves RTC events through `RealtimeIO`:

```js id="hsg39t"
io.reserveEvents(Object.values(RTC_EVENTS), {
  inbound: true,
  outbound: true
});
```

Then the plugin handles reserved events through:

```js id="cdfwu8"
onReserved({ nsp, socket, event, data, ack }) {
  // WebRTC signaling dispatch
}
```

`EventSocket` only provides:

* reserved inbound routing
* reserved outbound blocking
* `systemEmit()`
* room join/broadcast primitives

It does not validate SDP, ICE candidates, peer IDs, topologies, or RTC sessions.

---

# **16. Redis Adapter Compatibility**

`EventSocket` does not import or depend on Redis.

It depends only on a room manager shape:

```js id="el3tsk"
rooms.join(...)
rooms.leave(...)
rooms.leaveAll(...)
rooms.broadcast(...)
```

A Redis-backed adapter can be compatible if it implements the same methods.

## **Important Boundary**

`EventSocket` does not provide:

| Redis Capability                 | Implemented Here? |
| -------------------------------- | ----------------: |
| Pub/Sub relay                    |                 ❌ |
| Redis connection management      |                 ❌ |
| Cross-node presence              |                 ❌ |
| Direct cross-node socket routing |                 ❌ |
| Adapter readiness                |                 ❌ |

Redis behavior belongs to the Redis room adapter module.

---

# **17. STUN Compatibility**

`EventSocket` does not interact with UDP or STUN.

The STUN helper is a separate module and uses UDP-style attach modes. `EventSocket` operates over an already-established WebSocket connection and JSON event messages.

| Capability                   | EventSocket |
| ---------------------------- | ----------: |
| UDP receive                  |           ❌ |
| STUN Binding Request parsing |           ❌ |
| XOR-MAPPED-ADDRESS response  |           ❌ |
| ICE server behavior          |           ❌ |
| WebSocket event relay        |           ✅ |

---

# **18. Compression Compatibility**

`EventSocket` is compression-agnostic.

It sends strings/Buffers to:

```js id="ir51by"
conn.send(message)
```

The core connection decides whether compression applies.

`EventSocket` does not pass compression options to `conn.send(...)`.

## **Implication**

| Compression Concern                  | EventSocket |
| ------------------------------------ | ----------: |
| `permessage-deflate` negotiation     |           ❌ |
| RSV1 handling                        |           ❌ |
| Deflate/inflate                      |           ❌ |
| Compression threshold                |           ❌ |
| Works above compressed core messages |           ✅ |

---

# **19. Frame Protocol Compatibility**

`EventSocket` receives decoded messages only.

It does not handle:

| Frame Concern           | Implemented Here? |
| ----------------------- | ----------------: |
| FIN bit                 |                 ❌ |
| Opcode                  |                 ❌ |
| RSV1                    |                 ❌ |
| Mask bit                |                 ❌ |
| Masking key             |                 ❌ |
| Extended payload length |                 ❌ |
| Fragment reassembly     |                 ❌ |
| Close frames            |                 ❌ |
| Ping/pong frames        |                 ❌ |

These belong to the receiver/core connection layer.

---

# **20. Close Code Compatibility**

`EventSocket` directly calls `disconnect(...)` with these close codes/reasons:

| Trigger                  | Close Code | Reason                  |
| ------------------------ | ---------: | ----------------------- |
| default `disconnect()`   |     `1000` | `''`                    |
| paused queue overflow    |     `1008` | `Middleware overflow`   |
| outbound buffer overflow |     `1013` | `Backpressure overflow` |

Other close codes and reasons can flow through from the core connection’s `close` event and are emitted locally through:

```js id="x52y2e"
super.emit('disconnect', code, reason);
```

`EventSocket` does not normalize or reinterpret close codes from the core connection.

---

# **21. Error Compatibility**

`EventSocket` forwards core connection errors:

```js id="oo2rsa"
this.conn.on('error', (err) => super.emit('error', err));
```

It does not require a specific error class.

| Behavior                                           |                Implemented |
| -------------------------------------------------- | -------------------------: |
| Re-emits `err` locally                             |                          ✅ |
| Converts error to close                            |                          ❌ |
| Adds error code                                    |                          ❌ |
| Emits structured error object                      |                          ❌ |
| Catches handler errors for local `error` listeners | Node EventEmitter behavior |

---

# **22. Serialization Compatibility**

Outbound event APIs use native JSON serialization:

```js id="jfialf"
JSON.stringify(packet)
```

Inbound event parsing uses:

```js id="5vtmij"
JSON.parse(...)
```

## **JSON Compatibility Rules**

| Value                         | Behavior                                                                 |
| ----------------------------- | ------------------------------------------------------------------------ |
| Plain objects                 | Supported.                                                               |
| Arrays                        | Supported.                                                               |
| Strings/numbers/booleans/null | Supported.                                                               |
| `undefined` in object fields  | Omitted by JSON.                                                         |
| `undefined` as array slot     | Serialized as `null`.                                                    |
| Functions                     | Omitted in objects or `null` in arrays.                                  |
| BigInt                        | `JSON.stringify` throws.                                                 |
| Circular references           | `JSON.stringify` throws.                                                 |
| Buffers in `emit()` data      | Serialized as normal JSON object form unless transformed before sending. |

`EventSocket` does not customize JSON serialization.

---

# **23. Compatibility With Binary Data**

`rawSend(message)` accepts Buffers:

```js id="mtif8i"
if (typeof message !== 'string' && !Buffer.isBuffer(message)) {
  message = JSON.stringify(message);
}
```

But event APIs use JSON strings:

```js id="8l46m5"
socket.emit(event, data)
socket.systemEmit(event, data)
socket.to(room).emit(event, data)
```

## **Boundary**

| API                             |                            Binary-Friendly? | Notes                                         |
| ------------------------------- | ------------------------------------------: | --------------------------------------------- |
| `rawSend(Buffer)`               |                                           ✅ | Sends Buffer through core connection.         |
| `emit(event, data)`             |                         ❌ JSON event packet | Data is JSON-stringified.                     |
| `systemEmit(event, data)`       |                         ❌ JSON event packet | Data is JSON-stringified.                     |
| `to(room).emit(event, data)`    |                         ❌ JSON event packet | Data is JSON-stringified.                     |
| inbound `_handlePacket(Buffer)` | ⚠️ expects Buffer to stringify to JSON text | Calls `payload.toString()` then `JSON.parse`. |

If binary events are needed, they require a protocol extension outside this module.

---

# **24. Dependency Injection Compatibility**

`EventSocket` is dependency-injection friendly because it accepts `conn` and `rooms`.

Minimal fake connection:

```js id="5t7vu2"
import { EventEmitter } from 'node:events';

class FakeConnection extends EventEmitter {
  constructor() {
    super();
    this.sent = [];
  }

  send(message) {
    this.sent.push(message);
    return true;
  }

  close(code = 1000, reason = '') {
    this.emit('close', code, reason);
  }
}
```

Minimal room manager can be the provided `RoomManager`:

```js id="55jkh2"
const rooms = new RoomManager();
```

This allows testing event-protocol behavior without opening real sockets.

---

# **25. Unsupported Compatibility Claims**

Do not claim this module provides:

| Claim                                       | Status                                |
| ------------------------------------------- | ------------------------------------- |
| Full Socket.IO protocol compatibility       | ❌ Not in this module.                 |
| Browser reconnect                           | ❌ Browser client concern, not here.   |
| Binary event packet protocol                | ❌ Event APIs are JSON-envelope based. |
| Distributed room presence                   | ❌ Not implemented here.               |
| Cross-node direct socket routing            | ❌ Not implemented here.               |
| WebRTC media routing                        | ❌ Not implemented here.               |
| TURN server behavior                        | ❌ Not implemented here.               |
| TLS termination                             | ❌ External HTTP/TLS layer.            |
| Cookie/session authentication               | ❌ Middleware/application concern.     |
| Schema validation                           | ❌ Application/plugin concern.         |
| Automatic ack timeout/retry                 | ❌ Not implemented.                    |
| Automatic cleanup of ack callbacks on close | ❌ Not implemented.                    |

---

# **26. Recommended Compatibility Matrix**

| Usage Pattern                                                  |                           Recommended? | Notes                                                      |
| -------------------------------------------------------------- | -------------------------------------: | ---------------------------------------------------------- |
| Direct server usage with `WebSocketConnection` + `RoomManager` |                                      ✅ | Valid low-level event socket usage.                        |
| Use through `RealtimeIO`                                       |                                      ✅ | Provides namespaces, middleware, reserved plugin dispatch. |
| Use through `SocketIOSkin`                                     |                                      ✅ | Higher-level compatibility skin delegates to `RealtimeIO`. |
| Use directly in browser                                        |                                      ❌ | Use `RawSocketClient` instead.                             |
| Use with custom room adapter                                   | ✅ if adapter implements required shape | Must provide `join`, `leave`, `leaveAll`, `broadcast`.     |
| Use with custom connection object                              |  ✅ if object implements required shape | Must provide `on`, `send`, `close`.                        |
| Use for binary events                                          |                             ⚠️ Limited | Only `rawSend(Buffer)` supports raw Buffer sends.          |
| Use for authenticated sockets                                  |        ✅ only with external middleware | `EventSocket` itself does not authenticate.                |

---

# **27. Chapter 15 Key Takeaways**

* `EventSocket` is Node/server-side code.
* It depends on `node:events`, `node:crypto`, and Node’s global `Buffer`.
* It requires an already-created core connection-like object.
* It requires an external room manager-like object.
* It is compatible with RawNode `WebSocketConnection` and `RoomManager`.
* It is not a browser client; use `RawSocketClient` for browser-side WebSocket events.
* The uploaded `RawSocketClient` has an ack-slot mismatch with `EventSocket`.
* `EventSocket` does not implement namespace logic, but `RealtimeIO` attaches namespace metadata and passes namespace-local room managers.
* Redis, WebRTC, STUN, compression, frame parsing, handshake, heartbeat, and transport concerns belong to adjacent modules.
* Event APIs are JSON-envelope based; raw binary sends are only available through `rawSend(Buffer)`.
* The exact minimum Node.js version is not declared in this module.

---

Reply: “Begin Chapter 16” to continue.
