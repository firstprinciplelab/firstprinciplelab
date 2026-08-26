# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 5 — Configuration & Options Deep Dive**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/engine/RealtimeIO.js`, and the RawNode WebSocket documentation contract.   

# **1. Options Summary**

`EventSocket` accepts an optional third constructor argument:

```js
new EventSocket(conn, rooms, options = {})
```

The options object controls:

* socket identity
* reserved event routing
* reserved outbound protection
* middleware pause buffering
* outbound backpressure buffering

It does **not** configure the WebSocket handshake, compression, heartbeat interval, namespace path, Redis behavior, WebRTC behavior, or HTTP routing.

---

# **2. Full Options Table**

| Option                  | Type                            |           Default | Meaning                                                     | Notes                                                      |
| ----------------------- | ------------------------------- | ----------------: | ----------------------------------------------------------- | ---------------------------------------------------------- |
| `id`                    | any truthy value                |    `randomUUID()` | Socket identifier.                                          | Used as-is when truthy.                                    |
| `reservedInbound`       | `Set`-like object with `.has()` |       `new Set()` | Events routed to `onReserved`.                              | Not normalized or copied.                                  |
| `reservedOutbound`      | `Set`-like object with `.has()` |       `new Set()` | Events blocked from app-level `emit()`.                     | Not normalized or copied.                                  |
| `onReserved`            | function                        |            `null` | Dispatcher for reserved inbound packets.                    | Used only when `typeof options.onReserved === 'function'`. |
| `allowReservedOutbound` | boolean                         |           `false` | Allows app-level `emit()` to send reserved outbound events. | Must be exactly `true`.                                    |
| `paused`                | boolean                         |           `false` | Starts the socket in inbound buffering mode.                | Must be exactly `true`.                                    |
| `maxPausedBuffer`       | finite number                   |             `128` | Maximum inbound packets buffered while paused.              | No minimum enforced.                                       |
| `maxBufferBytes`        | finite number                   | `2 * 1024 * 1024` | Maximum outbound buffered bytes.                            | No minimum enforced.                                       |

---

# **3. Option Initialization Block**

The constructor initializes all options directly:

```js
this.id = options.id || randomUUID();

this._reservedInbound = options.reservedInbound || new Set();
this._reservedOutbound = options.reservedOutbound || new Set();
this._onReserved = typeof options.onReserved === 'function' ? options.onReserved : null;
this._allowReservedOutbound = options.allowReservedOutbound === true;

this._paused = options.paused === true;
this._pausedQueue = [];
this._maxPausedBuffer = Number.isFinite(options.maxPausedBuffer) ? options.maxPausedBuffer : 128;

this._buffer = [];
this._bufferBytes = 0;
this._maxBufferBytes = Number.isFinite(options.maxBufferBytes)
  ? options.maxBufferBytes
  : (2 * 1024 * 1024);
```

The constructor does not validate option object shape beyond `typeof` and `Number.isFinite(...)` checks.

---

# **4. `id`**

## **Signature**

```js
{
  id: value
}
```

## **Default**

```js
randomUUID()
```

## **Initialization**

```js
this.id = options.id || randomUUID();
```

## **Behavior**

If `options.id` is truthy, it becomes `socket.id`.

If `options.id` is falsy, `randomUUID()` is called.

| Passed Value | Result            |
| ------------ | ----------------- |
| `'abc'`      | `'abc'`           |
| `123`        | `123`             |
| `{ id: 1 }`  | object used as-is |
| `''`         | generated UUID    |
| `null`       | generated UUID    |
| `undefined`  | generated UUID    |
| `0`          | generated UUID    |
| `false`      | generated UUID    |

> Warning
> The module does not coerce `id` to a string. For predictable room names, direct routing, logging, and namespace maps, pass a stable string.

## **Example**

```js
const socket = new EventSocket(conn, rooms, {
  id: 'user:42'
});
```

---

# **5. `reservedInbound`**

## **Signature**

```js
{
  reservedInbound: new Set(['rtc:join', 'rtc:offer'])
}
```

## **Default**

```js
new Set()
```

## **Initialization**

```js
this._reservedInbound = options.reservedInbound || new Set();
```

## **Behavior**

Inbound packets whose event name exists in `_reservedInbound` are routed to `_onReserved` when `_onReserved` exists.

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

## **Required Shape**

`reservedInbound` must be `Set`-like.

The code calls:

```js
this._reservedInbound.has(event)
```

So this works:

```js
reservedInbound: new Set(['rtc:join'])
```

This does **not** work safely:

```js
reservedInbound: ['rtc:join']
```

because arrays do not have `.has()`.

## **Side Effects**

The set is stored by reference, not copied.

```js
const reserved = new Set(['rtc:join']);

const socket = new EventSocket(conn, rooms, {
  reservedInbound: reserved,
  onReserved(event, data, ack) {}
});

reserved.add('rtc:offer');
```

After `reserved.add(...)`, the socket sees the new reserved event because it holds the same `Set`.

## **Example**

```js
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:ping']),
  onReserved(event, data, ack) {
    if (event === 'system:ping' && ack) {
      ack({ ok: true });
    }
  }
});
```

---

# **6. `reservedOutbound`**

## **Signature**

```js
{
  reservedOutbound: new Set(['rtc:joined', 'rtc:error'])
}
```

## **Default**

```js
new Set()
```

## **Initialization**

```js
this._reservedOutbound = options.reservedOutbound || new Set();
```

## **Behavior**

Application-level `socket.emit(...)` checks `_reservedOutbound`.

```js
if (this._reservedOutbound.has(event) && !this._allowReservedOutbound) {
  throw new Error(`Event "${event}" is reserved and cannot be emitted directly.`);
}
```

If an event is reserved and `allowReservedOutbound` is not exactly `true`, `emit()` throws.

## **Exact Error**

```txt
Event "<event>" is reserved and cannot be emitted directly.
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

## **System Escape Hatch**

Reserved outbound events can still be sent with:

```js
socket.systemEmit('rtc:joined', payload);
```

`systemEmit()` bypasses the `emit()` reserved-event check by calling `_wireEmit()` directly.

## **Required Shape**

`reservedOutbound` must be `Set`-like.

This is correct:

```js
reservedOutbound: new Set(['rtc:joined'])
```

This is unsafe:

```js
reservedOutbound: ['rtc:joined']
```

because `emit()` calls:

```js
this._reservedOutbound.has(event)
```

## **Reference Semantics**

Like `reservedInbound`, this set is stored by reference.

Mutating the original set after construction affects the socket.

---

# **7. `onReserved`**

## **Signature**

```js
{
  onReserved(event, data, ack) {
    // system/plugin dispatch
  }
}
```

## **Default**

```js
null
```

## **Initialization**

```js
this._onReserved = typeof options.onReserved === 'function'
  ? options.onReserved
  : null;
```

## **Behavior**

`onReserved` is called only when:

1. inbound packet is valid enough to parse
2. event exists in `_reservedInbound`
3. `_onReserved` is a function

Call shape:

```js
this._onReserved(event, data, ack);
```

| Argument | Meaning                                                          |
| -------- | ---------------------------------------------------------------- |
| `event`  | Inbound reserved event name.                                     |
| `data`   | Packet payload.                                                  |
| `ack`    | Function when inbound packet includes `ackId`; otherwise `null`. |

## **Ack Behavior**

If the inbound reserved packet contains an ack ID:

```json
["rtc:join",{"room":"call-1"},7]
```

`onReserved` receives an `ack` function.

```js
onReserved(event, data, ack) {
  ack({ ok: true });
}
```

The server sends:

```json
["__ack__",{"ok":true},7]
```

If the inbound packet does not include an ack ID, `ack` is `null`.

## **Error Handling**

Errors thrown inside `onReserved` are swallowed:

```js
try {
  this._onReserved(event, data, ack);
} catch (_) {}
```

No local `error` event is emitted by this path.

> Warning
> Because `onReserved` errors are swallowed, plugin/engine code should handle and report its own operational errors before returning.

## **Example**

```js
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:join']),
  onReserved(event, data, ack) {
    if (event !== 'system:join') return;

    socket.join(data.room);

    if (ack) {
      ack({
        ok: true,
        room: data.room
      });
    }
  }
});
```

---

# **8. `allowReservedOutbound`**

## **Signature**

```js
{
  allowReservedOutbound: true
}
```

## **Default**

```js
false
```

## **Initialization**

```js
this._allowReservedOutbound = options.allowReservedOutbound === true;
```

## **Behavior**

Only exact `true` enables direct app-level reserved outbound emission.

| Value       | Result                                                  |
| ----------- | ------------------------------------------------------- |
| `true`      | Allows app-level `emit()` for reserved outbound events. |
| `false`     | Blocks reserved outbound events.                        |
| `'true'`    | Blocks reserved outbound events.                        |
| `1`         | Blocks reserved outbound events.                        |
| `undefined` | Blocks reserved outbound events.                        |

## **Example: Allow Direct Reserved Emit**

```js
const socket = new EventSocket(conn, rooms, {
  reservedOutbound: new Set(['system:event']),
  allowReservedOutbound: true
});

socket.emit('system:event', {
  ok: true
});
```

## **Recommended Usage**

For application code, keep the default:

```js
allowReservedOutbound: false
```

Use `systemEmit()` from trusted engine/plugin code instead:

```js
socket.systemEmit('system:event', payload);
```

This preserves a clear boundary between application events and internal protocol events.

---

# **9. `paused`**

## **Signature**

```js
{
  paused: true
}
```

## **Default**

```js
false
```

## **Initialization**

```js
this._paused = options.paused === true;
```

## **Behavior**

When `paused` is `true`, inbound packets are queued instead of parsed.

```js
if (this._paused) {
  this._pausedQueue.push(payload);
  if (this._pausedQueue.length > this._maxPausedBuffer) {
    this.disconnect(1008, 'Middleware overflow');
  }
  return;
}
```

## **Exact Matching**

Only exact `true` starts the socket paused.

| Value       | Starts Paused? |
| ----------- | -------------: |
| `true`      |              ✅ |
| `false`     |              ❌ |
| `'true'`    |              ❌ |
| `1`         |              ❌ |
| `undefined` |              ❌ |

## **Integration Purpose**

`RealtimeIO` constructs `EventSocket` with `paused: true` so middleware authorization can run asynchronously while inbound packets buffer safely. After middleware passes, `RealtimeIO` calls `socket.resume()`. 

## **Example**

```js
const socket = new EventSocket(conn, rooms, {
  paused: true
});

authorize(socket)
  .then(() => socket.resume())
  .catch(() => socket.disconnect(1008, 'Unauthorized'));
```

---

# **10. `maxPausedBuffer`**

## **Signature**

```js
{
  maxPausedBuffer: 128
}
```

## **Default**

```js
128
```

## **Initialization**

```js
this._maxPausedBuffer = Number.isFinite(options.maxPausedBuffer)
  ? options.maxPausedBuffer
  : 128;
```

## **Behavior**

Controls how many inbound payloads can accumulate while the socket is paused.

If the queue length becomes greater than `_maxPausedBuffer`, the socket disconnects:

```js
this.disconnect(1008, 'Middleware overflow');
```

## **Important Boundary Behavior**

The comparison is:

```js
this._pausedQueue.length > this._maxPausedBuffer
```

So with:

```js
maxPausedBuffer: 2
```

the third queued packet triggers disconnect.

## **No Minimum Enforced**

The constructor accepts any finite number.

|      Value | Result                                        |
| ---------: | --------------------------------------------- |
|      `128` | Allows 128 queued packets; 129th disconnects. |
|        `0` | First queued packet disconnects.              |
|       `-1` | First queued packet disconnects.              |
| `Infinity` | Not accepted; falls back to `128`.            |
|      `NaN` | Not accepted; falls back to `128`.            |

## **Example: Strict Middleware Buffer**

```js
const socket = new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 8
});
```

## **Operational Guidance**

Use a small but realistic value.

For authentication middleware, the socket normally needs only a small buffer because authorization should complete quickly.

---

# **11. `maxBufferBytes`**

## **Signature**

```js
{
  maxBufferBytes: 2 * 1024 * 1024
}
```

## **Default**

```js
2 * 1024 * 1024
```

That is:

```txt
2 MiB
```

## **Initialization**

```js
this._maxBufferBytes = Number.isFinite(options.maxBufferBytes)
  ? options.maxBufferBytes
  : (2 * 1024 * 1024);
```

## **Behavior**

Controls the maximum byte count of messages buffered by `EventSocket.rawSend()` when the underlying `conn.send()` path returns `false`.

Enqueue logic:

```js
const bytes = Buffer.byteLength(message);
this._bufferBytes += bytes;

if (this._bufferBytes > this._maxBufferBytes) {
  this.disconnect(1013, 'Backpressure overflow');
  return false;
}

this._buffer.push(message);
return false;
```

## **Close Behavior**

When exceeded, the socket closes with:

```txt
1013 Backpressure overflow
```

## **No Minimum Enforced**

The constructor accepts any finite number.

|             Value | Result                                      |
| ----------------: | ------------------------------------------- |
| `2 * 1024 * 1024` | Default 2 MiB cap.                          |
|      `512 * 1024` | Smaller 512 KiB cap.                        |
|               `0` | First queued non-empty message disconnects. |
|              `-1` | First queued message disconnects.           |
|        `Infinity` | Not accepted; falls back to default.        |
|             `NaN` | Not accepted; falls back to default.        |

## **Example: Smaller Backpressure Cap**

```js
const socket = new EventSocket(conn, rooms, {
  maxBufferBytes: 256 * 1024
});
```

## **Operational Guidance**

For high-volume room broadcasts, keep this cap finite. It protects the process from unbounded memory growth when a client is slow or disconnected but not fully cleaned up yet.

---

# **12. Complete Configuration Example**

```js
const reservedInbound = new Set([
  'rtc:join',
  'rtc:leave',
  'rtc:offer',
  'rtc:answer',
  'rtc:ice'
]);

const reservedOutbound = new Set([
  'rtc:joined',
  'rtc:peers',
  'rtc:peer-joined',
  'rtc:peer-left',
  'rtc:error'
]);

const socket = new EventSocket(conn, rooms, {
  id: 'socket:42',

  reservedInbound,
  reservedOutbound,

  onReserved(event, data, ack) {
    if (event === 'rtc:join') {
      if (ack) {
        ack({
          ok: true
        });
      }
      return;
    }

    if (ack) {
      ack({
        ok: false,
        code: 'UNHANDLED_RESERVED_EVENT',
        event
      });
    }
  },

  allowReservedOutbound: false,

  paused: true,
  maxPausedBuffer: 128,

  maxBufferBytes: 2 * 1024 * 1024
});
```

---

# **13. Minimal Application Configuration**

For direct application use without reserved protocol plugins:

```js
const socket = new EventSocket(conn, rooms);
```

Equivalent effective defaults:

```js
const socket = new EventSocket(conn, rooms, {
  id: undefined,
  reservedInbound: undefined,
  reservedOutbound: undefined,
  onReserved: undefined,
  allowReservedOutbound: false,
  paused: false,
  maxPausedBuffer: 128,
  maxBufferBytes: 2 * 1024 * 1024
});
```

---

# **14. Middleware Authorization Configuration**

```js
const socket = new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 64
});

try {
  await authorize(socket);
  socket.resume();
} catch {
  socket.disconnect(1008, 'Unauthorized');
}
```

## **Why this works**

While authorization runs, inbound packets are held in `_pausedQueue`.

After authorization succeeds, `resume()` replays them in arrival order.

If the client floods messages during authorization, the socket closes with:

```txt
1008 Middleware overflow
```

---

# **15. Reserved Event Configuration Pattern**

```js
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:join']),
  reservedOutbound: new Set(['system:joined']),

  onReserved(event, data, ack) {
    if (event === 'system:join') {
      socket.join(data.room);

      socket.systemEmit('system:joined', {
        room: data.room
      });

      if (ack) {
        ack({
          ok: true
        });
      }
    }
  }
});
```

Application code remains blocked from:

```js
socket.emit('system:joined', {});
```

but trusted system code can call:

```js
socket.systemEmit('system:joined', {});
```

---

# **16. Backpressure Configuration Pattern**

```js
const socket = new EventSocket(conn, rooms, {
  maxBufferBytes: 1024 * 1024
});

socket.on('metrics:update', (data) => {
  const ok = socket.emit('metrics:ack', {
    received: true
  });

  if (!ok) {
    // The packet was buffered or the connection is under pressure.
    // The socket will try again on conn "drain".
  }
});
```

## **What happens under pressure**

1. `socket.emit(...)` calls `rawSend(...)`.
2. `rawSend(...)` calls `conn.send(...)`.
3. If `conn.send(...)` returns `false`, the packet enters `_buffer`.
4. When `conn` emits `drain`, `flushBuffer()` runs.
5. If `_bufferBytes` exceeds `_maxBufferBytes`, the socket disconnects with `1013`.

---

# **17. Options Used by `RealtimeIO`**

`RealtimeIO` constructs `EventSocket` with a subset of options:

```js
const socket = new EventSocket(coreConn, nsp.rooms, {
  paused: true,
  reservedInbound: this._reservedInbound,
  reservedOutbound: this._reservedOutbound,
  onReserved: (event, data, ack) =>
    this._dispatchReserved(nsp, socket, event, data, ack)
});
```

This means `RealtimeIO` uses:

| Option             | Why                                                               |
| ------------------ | ----------------------------------------------------------------- |
| `paused`           | Buffers inbound messages until middleware authorization finishes. |
| `reservedInbound`  | Routes system/plugin events.                                      |
| `reservedOutbound` | Blocks application-level emission of system/plugin events.        |
| `onReserved`       | Dispatches reserved events to registered plugins.                 |

`RealtimeIO` does not pass `maxPausedBuffer` or `maxBufferBytes` in the shown code, so `EventSocket` uses its defaults for those values unless the source is modified. 

---

# **18. Options This Module Does Not Support**

These options are not read by `EventSocket`:

| Unsupported Option      | Correct Layer                                 |
| ----------------------- | --------------------------------------------- |
| `allowedOrigins`        | Handshake/router/engine layer                 |
| `compress`              | Handshake and core connection layer           |
| `heartbeatIntervalMs`   | Core `WebSocketConnection`                    |
| `outgoingHighWaterMark` | Core `WebSocketConnection`                    |
| `path`                  | `RealtimeIO` / router layer                   |
| `dynamicNamespaces`     | `RealtimeIO`                                  |
| `namespaceQueryKey`     | `RealtimeIO`                                  |
| `webrtc`                | `SocketIOSkin` / `WebRTCSignalingHub`         |
| `stun`                  | `SocketIOSkin` / `StunServer`                 |
| `redis`                 | Redis adapter layer                           |
| `reconnect`             | Browser/client layer if implemented elsewhere |

Passing these keys to `EventSocket` has no effect unless another wrapper reads them before construction.

---

# **19. Configuration Safety Matrix**

| Configuration Issue             | What Happens                                          | Safer Practice                    |
| ------------------------------- | ----------------------------------------------------- | --------------------------------- |
| `reservedInbound` is an array   | Runtime failure when `.has()` is called.              | Use `new Set([...])`.             |
| `reservedOutbound` is an array  | Runtime failure when `emit()` calls `.has()`.         | Use `new Set([...])`.             |
| `onReserved` throws             | Error is swallowed.                                   | Catch/report inside `onReserved`. |
| `maxPausedBuffer: 0`            | First paused packet disconnects.                      | Use a positive integer.           |
| `maxPausedBuffer: Infinity`     | Falls back to `128`.                                  | Use a finite number.              |
| `maxBufferBytes: 0`             | First buffered non-empty outbound packet disconnects. | Use a positive byte cap.          |
| `maxBufferBytes: Infinity`      | Falls back to `2 MiB`.                                | Use a finite byte cap.            |
| `allowReservedOutbound: 'true'` | Still blocked.                                        | Use boolean `true`.               |
| `paused: 'true'`                | Socket starts unpaused.                               | Use boolean `true`.               |
| Non-string `id`                 | Stored as-is.                                         | Use stable string IDs.            |

---

# **20. Recommended Defaults**

For normal application sockets:

```js
new EventSocket(conn, rooms)
```

For middleware-protected sockets:

```js
new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 128
})
```

For plugin/system protocol sockets:

```js
new EventSocket(conn, rooms, {
  paused: true,
  reservedInbound: new Set([...systemInboundEvents]),
  reservedOutbound: new Set([...systemOutboundEvents]),
  onReserved(event, data, ack) {
    // dispatch to engine/plugin
  }
})
```

For high-throughput broadcast-heavy environments:

```js
new EventSocket(conn, rooms, {
  maxBufferBytes: 2 * 1024 * 1024
})
```

Tune downward for strict memory protection; tune upward only when the deployment has enough memory and slow clients are expected.

---

# **21. Chapter 5 Key Takeaways**

* `EventSocket` has a small but important option surface.
* `id` defaults to `randomUUID()` and is not coerced.
* Reserved event sets must be `Set`-like objects with `.has()`.
* `onReserved(event, data, ack)` is the reserved inbound dispatch hook.
* `allowReservedOutbound` must be exactly `true` to allow app-level reserved emits.
* `paused` must be exactly `true` to start in middleware-buffering mode.
* `maxPausedBuffer` defaults to `128` and protects authorization pauses from inbound floods.
* `maxBufferBytes` defaults to `2 MiB` and protects the process from unbounded outbound buffering.
* Handshake, compression, heartbeat, namespaces, Redis, STUN, and WebRTC options belong to adjacent modules, not this one.

---

Reply: “Begin Chapter 6” to continue.
