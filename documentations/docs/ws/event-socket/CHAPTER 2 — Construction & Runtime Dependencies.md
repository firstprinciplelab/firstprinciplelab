# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 2 — Construction & Runtime Dependencies**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js` and the RawNode WebSocket documentation contract.  

# **1. Constructor Summary**

`EventSocket` is constructed with an already-created lower-level WebSocket connection, a room manager, and an optional configuration object.

```js
new EventSocket(conn, rooms, options = {})
```

The constructor does four things:

1. Stores the core connection and room manager.
2. Initializes event-protocol state.
3. Initializes buffering and acknowledgement state.
4. Registers listeners on the underlying connection.

It does **not** create an HTTP server, perform an HTTP Upgrade, parse WebSocket frames, or create a `RoomManager` internally.

---

# **2. Import Dependencies**

The module imports only Node.js built-ins.

```js
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
```

| Import         | Source        | Used For                                                  | Runtime |
| -------------- | ------------- | --------------------------------------------------------- | ------- |
| `EventEmitter` | `node:events` | Base class for local event dispatch.                      | Node.js |
| `randomUUID`   | `node:crypto` | Default socket ID generation when `options.id` is absent. | Node.js |

The module also uses `Buffer` directly:

```js
Buffer.isBuffer(message)
Buffer.byteLength(message)
```

`Buffer` is not imported in this file, so it depends on the Node.js global `Buffer`.

> Compatibility note
> This module is server-side Node.js code. It is not a browser client module.

---

# **3. Constructor Signature**

```js
constructor(conn, rooms, options = {})
```

| Parameter | Type                            | Required? | Purpose                                                                     |
| --------- | ------------------------------- | --------: | --------------------------------------------------------------------------- |
| `conn`    | WebSocketConnection-like object |       Yes | Core connection dependency that emits decoded messages and sends wire data. |
| `rooms`   | RoomManager-like object         |       Yes | Room membership and broadcast dependency.                                   |
| `options` | object                          |        No | Configures ID, reserved events, pause buffering, and outbound buffer caps.  |

---

# **4. Construction Flow**

The constructor initializes state in this order:

```txt
new EventSocket(conn, rooms, options)
        │
        ├── EventEmitter initialization
        │
        ├── store conn and rooms
        │
        ├── assign socket id
        │
        ├── configure reserved-event plumbing
        │
        ├── configure middleware pause buffer
        │
        ├── configure outbound backpressure buffer
        │
        ├── configure ack map/counter
        │
        └── attach conn listeners
```

---

# **5. Required `conn` Dependency**

`EventSocket` expects `conn` to be an already-upgraded WebSocket connection-like object.

The file proves that `conn` must support these members:

| Required Member            | Kind           | Used By                      | Required Behavior                          |
| -------------------------- | -------------- | ---------------------------- | ------------------------------------------ |
| `conn.on('message', fn)`   | Event listener | Constructor                  | Delivers decoded message payloads.         |
| `conn.on('close', fn)`     | Event listener | Constructor                  | Delivers close code and reason.            |
| `conn.on('error', fn)`     | Event listener | Constructor                  | Delivers connection errors.                |
| `conn.on('drain', fn)`     | Event listener | Constructor                  | Signals that buffered writes may resume.   |
| `conn.send(message)`       | Method         | `rawSend()`, `flushBuffer()` | Sends outbound data and returns a boolean. |
| `conn.close(code, reason)` | Method         | `disconnect()`               | Closes the underlying connection.          |

The module does not validate the dependency shape before using it.

```js
this.conn = conn;

this.conn.on('message', (payload) => this._handlePacket(payload));
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
this.conn.on('error', (err) => super.emit('error', err));
this.conn.on('drain', () => this.flushBuffer());
```

> Warning
> Passing a plain object without `.on()`, `.send()`, or `.close()` will fail at runtime. The constructor does not guard against missing methods.

---

# **6. Required `rooms` Dependency**

`EventSocket` expects `rooms` to be a room manager-like object.

The file proves that `rooms` must support:

| Required Member                                | Kind   | Used By                        | Required Behavior                                                 |
| ---------------------------------------------- | ------ | ------------------------------ | ----------------------------------------------------------------- |
| `rooms.join(room, socket)`                     | Method | `join(room)`                   | Adds this socket to a room.                                       |
| `rooms.leave(room, socket)`                    | Method | `leave(room)`                  | Removes this socket from a room.                                  |
| `rooms.leaveAll(socket)`                       | Method | `leaveAll()` and close cleanup | Removes this socket from all rooms.                               |
| `rooms.broadcast(room, message, senderSocket)` | Method | `to(room).emit(...)`           | Broadcasts raw message to a room, excluding sender when provided. |

The module stores the dependency directly:

```js
this.rooms = rooms;
```

Then delegates room methods without validation:

```js
join(room) {
  this.rooms.join(room, this);
  return this;
}
```

---

# **7. Constructor Options**

## **7.1 Options Table**

| Option                  | Type          |           Default | Meaning                                                | Notes                               |
| ----------------------- | ------------- | ----------------: | ------------------------------------------------------ | ----------------------------------- |
| `id`                    | string        |    `randomUUID()` | Socket identifier.                                     | Used directly when truthy.          |
| `reservedInbound`       | `Set<string>` |       `new Set()` | Events routed to `onReserved`.                         | No array normalization.             |
| `reservedOutbound`      | `Set<string>` |       `new Set()` | Events blocked from app-level `emit()`.                | Checked with `.has(event)`.         |
| `onReserved`            | function      |            `null` | Reserved inbound dispatcher.                           | Used only when function.            |
| `allowReservedOutbound` | boolean       |           `false` | Allows app-level `emit()` of reserved outbound events. | Must be exactly `true`.             |
| `paused`                | boolean       |           `false` | Starts socket in middleware-pause mode.                | Must be exactly `true`.             |
| `maxPausedBuffer`       | number        |             `128` | Maximum inbound messages buffered while paused.        | Accepted if `Number.isFinite(...)`. |
| `maxBufferBytes`        | number        | `2 * 1024 * 1024` | Maximum outbound buffered bytes.                       | Accepted if `Number.isFinite(...)`. |

---

## **7.2 Default ID Behavior**

```js
this.id = options.id || randomUUID();
```

If `options.id` is truthy, it is used directly.

If absent or falsy, `randomUUID()` generates the ID.

```js
const socket = new EventSocket(conn, rooms, {
  id: 'socket-42'
});

console.log(socket.id); // "socket-42"
```

> Note
> The constructor does not coerce `id` to a string. If a truthy non-string value is passed, the file does not normalize it.

---

# **8. Reserved Event Configuration**

Reserved event plumbing is initialized during construction:

```js
this._reservedInbound = options.reservedInbound || new Set();
this._reservedOutbound = options.reservedOutbound || new Set();
this._onReserved = typeof options.onReserved === 'function' ? options.onReserved : null;
this._allowReservedOutbound = options.allowReservedOutbound === true;
```

## **8.1 Reserved Inbound Events**

Reserved inbound events are routed to `_onReserved` inside `_handlePacket()`.

This path is used by higher-level engine/plugin layers such as `RealtimeIO` and WebRTC signaling.

```js
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['rtc:join']),
  onReserved(event, data, ack) {
    // reserved system event dispatch
  }
});
```

## **8.2 Reserved Outbound Events**

Application-level `emit()` blocks reserved outbound events unless `allowReservedOutbound` is exactly `true`.

```js
const socket = new EventSocket(conn, rooms, {
  reservedOutbound: new Set(['rtc:joined'])
});

socket.emit('rtc:joined', {});
// throws:
// Event "rtc:joined" is reserved and cannot be emitted directly.
```

System code can use:

```js
socket.systemEmit('rtc:joined', payload);
```

---

# **9. Pause Buffer Configuration**

Middleware pause state is initialized during construction:

```js
this._paused = options.paused === true;
this._pausedQueue = [];
this._maxPausedBuffer = Number.isFinite(options.maxPausedBuffer)
  ? options.maxPausedBuffer
  : 128;
```

| State              | Initial Value             | Purpose                                          |
| ------------------ | ------------------------- | ------------------------------------------------ |
| `_paused`          | `options.paused === true` | Determines whether inbound packets are buffered. |
| `_pausedQueue`     | `[]`                      | Stores inbound packets while paused.             |
| `_maxPausedBuffer` | finite option or `128`    | Caps paused inbound packet queue length.         |

This allows `RealtimeIO`-style middleware authorization to create the socket immediately, buffer inbound packets, then replay them after authorization.

```js
const socket = new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 64
});
```

> Warning
> If more than `_maxPausedBuffer` inbound packets arrive while paused, the socket calls:
>
> ```js
> this.disconnect(1008, 'Middleware overflow');
> ```

---

# **10. Outbound Backpressure Buffer Configuration**

Outbound buffering state is initialized during construction:

```js
this._buffer = [];
this._bufferBytes = 0;
this._maxBufferBytes = Number.isFinite(options.maxBufferBytes)
  ? options.maxBufferBytes
  : (2 * 1024 * 1024);
```

| State             |            Initial Value | Purpose                                                      |
| ----------------- | -----------------------: | ------------------------------------------------------------ |
| `_buffer`         |                     `[]` | Stores outbound messages when `conn.send()` returns `false`. |
| `_bufferBytes`    |                      `0` | Tracks approximate buffered outbound byte count.             |
| `_maxBufferBytes` | finite option or `2 MiB` | Hard safety cap for outbound buffering.                      |

Example:

```js
const socket = new EventSocket(conn, rooms, {
  maxBufferBytes: 512 * 1024
});
```

If the buffer grows beyond the configured cap, the module calls:

```js
this.disconnect(1013, 'Backpressure overflow');
```

---

# **11. Acknowledgement State**

The acknowledgement system is initialized as:

```js
this._ackCounter = 1;
this._ackCallbacks = new Map();
```

| State           | Initial Value | Purpose                                  |
| --------------- | ------------: | ---------------------------------------- |
| `_ackCounter`   |           `1` | Next outbound acknowledgement ID.        |
| `_ackCallbacks` |   `new Map()` | Stores outbound ack callbacks by ack ID. |

When outbound `emit()` receives a callback, `_wireEmit()` assigns an ID and stores the callback.

```js
socket.emit('profile:get', { id: 1 }, (reply) => {
  console.log(reply);
});
```

The first callback-backed event uses ack ID `1`.

---

# **12. Listener Registration**

The constructor attaches four listeners to the underlying core connection.

## **12.1 `message` Listener**

```js
this.conn.on('message', (payload) => this._handlePacket(payload));
```

Purpose:

* receives decoded WebSocket messages from the core connection
* forwards payloads into event-packet parsing
* supports string and Buffer-like payloads through `_handlePacket()`

---

## **12.2 `close` Listener**

```js
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
```

Purpose:

1. Attempts to remove the socket from all rooms.
2. Emits local `disconnect`.

The cleanup attempt intentionally swallows errors.

```js
socket.on('disconnect', (code, reason) => {
  console.log('closed:', code, reason);
});
```

---

## **12.3 `error` Listener**

```js
this.conn.on('error', (err) => super.emit('error', err));
```

Purpose:

* forwards core connection errors to local `EventSocket` listeners
* uses `super.emit()` because `EventSocket.emit()` is overridden for wire output

```js
socket.on('error', (err) => {
  console.error(err);
});
```

---

## **12.4 `drain` Listener**

```js
this.conn.on('drain', () => this.flushBuffer());
```

Purpose:

* resumes sending messages buffered by `rawSend()`
* calls `flushBuffer()` whenever the core connection says writes may continue

---

# **13. Constructor Side Effects**

Constructing an `EventSocket` has immediate side effects.

| Side Effect                            | Confirmed? | Details                                                            |
| -------------------------------------- | ---------: | ------------------------------------------------------------------ |
| Registers `message` listener on `conn` |          ✅ | Calls `_handlePacket(payload)`.                                    |
| Registers `close` listener on `conn`   |          ✅ | Calls `leaveAll()` and emits `disconnect`.                         |
| Registers `error` listener on `conn`   |          ✅ | Re-emits local `error`.                                            |
| Registers `drain` listener on `conn`   |          ✅ | Calls `flushBuffer()`.                                             |
| Joins any room automatically           |          ❌ | Not done by constructor. Higher layers may call `join(socket.id)`. |
| Starts timers                          |          ❌ | No timers in this module.                                          |
| Performs handshake                     |          ❌ | Not part of this module.                                           |
| Creates WebSocket frames               |          ❌ | Delegated to `conn.send()`.                                        |
| Creates a room manager                 |          ❌ | `rooms` must be supplied.                                          |

---

# **14. Minimal Construction Example**

```js
import { EventSocket } from './src/ws/skins/events/socket.js';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

// `conn` must already be a WebSocketConnection-like object.
const rooms = new RoomManager();

const socket = new EventSocket(conn, rooms, {
  id: 'user-socket-1',
  paused: true,
  maxPausedBuffer: 128,
  maxBufferBytes: 2 * 1024 * 1024
});

socket.on('disconnect', (code, reason) => {
  console.log('socket disconnected:', code, reason);
});

socket.resume();
```

---

# **15. Minimal Dependency Shape for Testing**

For unit tests, the constructor can be exercised with a small connection-like object.

```js
import { EventEmitter } from 'node:events';
import { EventSocket } from './src/ws/skins/events/socket.js';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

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

const conn = new FakeConnection();
const rooms = new RoomManager();

const socket = new EventSocket(conn, rooms, {
  id: 'test-socket'
});

socket.on('chat', (data) => {
  console.log(data);
});

conn.emit('message', JSON.stringify(['chat', { text: 'hello' }]));
```

This test shape is valid because it implements the members `EventSocket` actually uses: `.on()`, `.send()`, and `.close()`.

---

# **16. Runtime Assumptions**

| Assumption                                       | Confirmed by Code | Notes                                                       |
| ------------------------------------------------ | ----------------: | ----------------------------------------------------------- |
| Node.js runtime                                  |                 ✅ | Uses `node:events`, `node:crypto`, and `Buffer`.            |
| Core connection already exists                   |                 ✅ | Constructor accepts `conn`; it does not create it.          |
| Room manager already exists                      |                 ✅ | Constructor accepts `rooms`; it does not create it.         |
| Incoming payloads are decoded WebSocket messages |                 ✅ | Listens to `conn.on('message')`, not TCP data or frames.    |
| Outbound messages are sent through `conn.send()` |                 ✅ | No frame encoding in this file.                             |
| `conn.send()` returns boolean                    |                 ✅ | `rawSend()` and `flushBuffer()` branch on the return value. |
| `conn.close()` accepts `(code, reason)`          |                 ✅ | Used by `disconnect()`.                                     |
| Browser runtime support                          |                 ❌ | This is not browser client code.                            |

---

# **17. Integration With `RealtimeIO`**

`RealtimeIO` creates `EventSocket` instances after constructing or receiving a core `WebSocketConnection`.

The integration pattern shown by the engine is:

```js
const socket = new EventSocket(coreConn, nsp.rooms, {
  paused: true,
  reservedInbound: this._reservedInbound,
  reservedOutbound: this._reservedOutbound,
  onReserved: (event, data, ack) =>
    this._dispatchReserved(nsp, socket, event, data, ack)
});
```

This proves why the constructor supports:

* `paused`
* `reservedInbound`
* `reservedOutbound`
* `onReserved`

It also shows that namespace metadata such as `socket.server`, `socket.nsp`, `socket.request`, `socket.handshake`, and `socket.data` is attached by `RealtimeIO`, not by `EventSocket` itself. 

---

# **18. Construction-Time Non-Goals**

`EventSocket` does not perform the following at construction time:

| Non-Goal                              | Why                                                                                                                    |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Does not validate event names         | Event validation happens minimally during `_handlePacket()`, and outbound `emit()` only checks reserved outbound sets. |
| Does not validate room names          | Room values are passed directly to `rooms`.                                                                            |
| Does not validate JSON schemas        | Payload `data` is forwarded as-is.                                                                                     |
| Does not authenticate clients         | Middleware/authorization belongs to `RealtimeIO` or application code.                                                  |
| Does not remove listeners manually    | No explicit dispose method exists in this module.                                                                      |
| Does not close on constructor failure | Missing dependencies will throw naturally if methods are absent.                                                       |

---

# **19. Constructor Reference**

```js
new EventSocket(conn, rooms, options = {})
```

## **Parameters**

### **`conn`**

Core WebSocket connection dependency.

Required capabilities:

```js
conn.on(event, listener)
conn.send(message)
conn.close(code, reason)
```

### **`rooms`**

Room manager dependency.

Required capabilities:

```js
rooms.join(room, socket)
rooms.leave(room, socket)
rooms.leaveAll(socket)
rooms.broadcast(room, message, senderSocket)
```

### **`options`**

Optional configuration object.

```js
{
  id,
  reservedInbound,
  reservedOutbound,
  onReserved,
  allowReservedOutbound,
  paused,
  maxPausedBuffer,
  maxBufferBytes
}
```

## **Return Value**

The constructor returns a new `EventSocket` instance.

## **Throws**

The constructor does not explicitly throw custom errors. It may throw naturally if:

* `conn` is missing
* `conn.on` is not a function
* dependency methods are absent during construction-time listener registration

## **State Changes**

On successful construction, the instance contains initialized connection, room, reserved-event, pause-buffer, outbound-buffer, and ack state.

## **Resource Lifecycle**

The constructor registers listeners on `conn`. Cleanup is driven by the underlying core connection `close`, `error`, and `drain` events. This module does not expose a dedicated `dispose()` method.

---

# **20. Chapter 2 Key Takeaways**

* `EventSocket` requires an already-created core WebSocket connection.
* `EventSocket` requires an external room manager.
* The constructor attaches `message`, `close`, `error`, and `drain` listeners immediately.
* Socket IDs default to `randomUUID()`.
* Middleware pause buffering defaults to disabled, with a queue cap of `128`.
* Outbound buffer cap defaults to `2 MiB`.
* Ack IDs begin at `1`.
* This module is Node/server-only and depends on Node built-ins plus the global `Buffer`.

---

Reply: “Begin Chapter 3” to continue.
