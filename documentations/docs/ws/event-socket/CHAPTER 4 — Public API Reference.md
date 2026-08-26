# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 4 — Public API Reference**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/room-manager.js`, and `src/ws/skins/events/protocol.js`.   

# **1. API Reference Overview**

`EventSocket` exports one class:

```js
export class EventSocket extends EventEmitter
```

It exposes a server-side event socket API for:

* reading pause state
* pausing and resuming inbound event processing
* sending events to the client
* sending system/reserved events
* joining and leaving rooms
* broadcasting to rooms
* raw outbound sending
* flushing buffered outbound messages
* disconnecting the underlying core WebSocket connection

Because `EventSocket` extends `EventEmitter`, it also inherits `on()`, `once()`, `off()`, `removeListener()`, and related local listener APIs. However, it overrides `emit()` for **wire output**.

---

# **2. Export Table**

| Export        | Type                         | Purpose                                                                                        | Stable?                   |
| ------------- | ---------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------- |
| `EventSocket` | `class extends EventEmitter` | Server-side event-protocol wrapper around a lower-level WebSocket connection and room manager. | ✅ Confirmed public export |

---

# **3. Public Member Table**

| Member                              | Kind            | Purpose                                             | Returns                    | Notes                                                  |
| ----------------------------------- | --------------- | --------------------------------------------------- | -------------------------- | ------------------------------------------------------ |
| `id`                                | property        | Socket identifier.                                  | `string` or provided value | Defaults to `randomUUID()` when `options.id` is falsy. |
| `conn`                              | property        | Core WebSocket connection dependency.               | object                     | Stored directly from constructor.                      |
| `rooms`                             | property        | Room manager dependency.                            | object                     | Stored directly from constructor.                      |
| `paused`                            | getter          | Reports inbound pause state.                        | `boolean`                  | Reads `_paused`.                                       |
| `pause()`                           | method          | Starts buffering inbound packets.                   | `this`                     | Chainable.                                             |
| `resume()`                          | method          | Stops buffering and replays queued inbound packets. | `this`                     | Chainable.                                             |
| `disconnect(code, reason)`          | method          | Closes underlying connection.                       | `undefined`                | Calls `conn.close(code, reason)` inside `try/catch`.   |
| `join(room)`                        | method          | Adds socket to a room.                              | `this`                     | Delegates to `rooms.join(room, this)`.                 |
| `leave(room)`                       | method          | Removes socket from a room.                         | `this`                     | Delegates to `rooms.leave(room, this)`.                |
| `leaveAll()`                        | method          | Removes socket from all rooms.                      | `this`                     | Delegates to `rooms.leaveAll(this)`.                   |
| `to(room)`                          | method          | Creates a room-target broadcast object.             | `{ emit(event, data) }`    | Broadcast excludes sender.                             |
| `rawSend(message)`                  | method          | Sends raw message through core connection.          | `boolean`                  | Buffers when `conn.send()` returns `false`.            |
| `flushBuffer()`                     | method          | Attempts to flush buffered outbound messages.       | `boolean`                  | Called on core `drain`.                                |
| `emit(event, data, callback)`       | method override | Sends event packet to client.                       | `boolean`                  | Blocks reserved outbound events unless allowed.        |
| `systemEmit(event, data, callback)` | method          | Sends event packet to client as system/plugin code. | `boolean`                  | Bypasses app-level reserved outbound check.            |

---

# **4. Inherited EventEmitter API**

`EventSocket` inherits listener-registration methods from `EventEmitter`.

Common inherited methods:

```js
socket.on(event, listener)
socket.once(event, listener)
socket.off(event, listener)
socket.removeListener(event, listener)
socket.removeAllListeners(event)
socket.listenerCount(event)
```

Use inherited listener APIs to handle inbound events:

```js
socket.on('chat', (data) => {
  console.log(data);
});
```

Use `socket.emit(...)` to send outbound wire events, not to emit local events.

> Warning
> `EventSocket.emit()` is overridden. Application code should treat `socket.emit(event, data, callback)` as a **server-to-client send operation**. Local dispatch inside the class uses `super.emit(...)`.

---

# **5. `id`**

## **Signature**

```js
socket.id
```

## **Type**

```js
string | any truthy options.id value
```

## **Description**

`id` identifies the event socket. The constructor assigns it as:

```js
this.id = options.id || randomUUID();
```

## **Default**

If `options.id` is falsy, the module calls:

```js
randomUUID()
```

## **Side Effects**

None after construction.

## **State Changes**

None after construction unless userland mutates `socket.id` manually.

## **Example**

```js
const socket = new EventSocket(conn, rooms, {
  id: 'socket:user:42'
});

console.log(socket.id); // "socket:user:42"
```

## **Notes**

The module does not coerce `options.id` to a string. A truthy non-string value is accepted as-is.

---

# **6. `paused`**

## **Signature**

```js
get paused()
```

## **Returns**

```js
boolean
```

## **Description**

Reports whether inbound packets are currently being buffered instead of parsed and dispatched.

Implementation:

```js
get paused() {
  return this._paused;
}
```

## **Side Effects**

None.

## **State Changes**

None.

## **Example**

```js
if (socket.paused) {
  console.log('socket is waiting for middleware authorization');
}
```

---

# **7. `pause()`**

## **Signature**

```js
pause()
```

## **Parameters**

None.

## **Returns**

```js
this
```

## **Description**

Enables inbound packet buffering. While paused, `_handlePacket(payload)` stores incoming payloads in `_pausedQueue` instead of parsing them immediately.

Implementation:

```js
pause() {
  this._paused = true;
  return this;
}
```

## **Side Effects**

* Changes `_paused` to `true`.
* Future inbound packets are pushed into `_pausedQueue`.

## **State Changes**

| State          | Change                                                         |
| -------------- | -------------------------------------------------------------- |
| `_paused`      | Set to `true`.                                                 |
| `_pausedQueue` | Not changed immediately. Future inbound payloads may be added. |

## **Emitted Events**

None.

## **Close Behavior**

None directly. However, while paused, `_handlePacket()` closes with:

```txt
1008 Middleware overflow
```

if `_pausedQueue.length > _maxPausedBuffer`.

## **Example**

```js
socket.pause();

authorize(socket)
  .then(() => socket.resume())
  .catch(() => socket.disconnect(1008, 'Unauthorized'));
```

---

# **8. `resume()`**

## **Signature**

```js
resume()
```

## **Parameters**

None.

## **Returns**

```js
this
```

## **Description**

Disables inbound pause mode and replays every payload buffered in `_pausedQueue`.

Implementation behavior:

```js
if (!this._paused) return this;

this._paused = false;

const queue = this._pausedQueue;
this._pausedQueue = [];

for (const raw of queue) this._handlePacket(raw);

return this;
```

## **Side Effects**

* Sets `_paused` to `false`.
* Replaces `_pausedQueue` with a new empty array.
* Reprocesses previously buffered payloads through `_handlePacket(raw)`.

## **State Changes**

| State          | Change                                       |
| -------------- | -------------------------------------------- |
| `_paused`      | `true` → `false`                             |
| `_pausedQueue` | Existing queue captured, then reset to `[]`. |

## **Emitted Events**

May emit local inbound events while replaying queued packets.

Example:

```js
socket.on('chat', (data) => {
  console.log(data);
});

socket.resume();
```

If queued packets contain `["chat", data]`, the handler runs during `resume()`.

## **Errors**

No explicit errors are thrown.

Malformed queued packets are silently ignored by `_handlePacket()`.

## **Close Behavior**

If replayed packets trigger user handlers that call `disconnect()`, the underlying connection may close. `resume()` itself does not directly close the socket.

## **Example**

```js
const socket = new EventSocket(conn, rooms, {
  paused: true
});

socket.on('ready', (data) => {
  console.log('received after resume:', data);
});

// Inbound packets are buffered until:
socket.resume();
```

---

# **9. `disconnect(code = 1000, reason = '')`**

## **Signature**

```js
disconnect(code = 1000, reason = '')
```

## **Parameters**

| Parameter | Type   | Default | Meaning                                        |
| --------- | ------ | ------: | ---------------------------------------------- |
| `code`    | number |  `1000` | WebSocket close code passed to `conn.close()`. |
| `reason`  | string |    `''` | Close reason passed to `conn.close()`.         |

## **Returns**

```js
undefined
```

## **Description**

Closes the underlying core connection by calling:

```js
this.conn.close(code, reason);
```

inside a `try/catch`.

Implementation:

```js
disconnect(code = 1000, reason = '') {
  try {
    this.conn.close(code, reason);
  } catch (_) {}
}
```

## **Side Effects**

* Delegates close behavior to `conn.close(code, reason)`.
* Swallows any exception thrown by `conn.close()`.

## **State Changes**

No direct `EventSocket` state change occurs inside this method.

State cleanup happens later when `conn` emits `close`:

```js
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
```

## **Emitted Events**

Not emitted directly by `disconnect()`.

When the core connection later emits `close`, `EventSocket` emits:

```js
disconnect
```

with:

```js
(code, reason)
```

## **Close Behavior**

Delegated to `conn.close()`.

Known close calls from this module include:

| Trigger                   |   Code | Reason                    |
| ------------------------- | -----: | ------------------------- |
| Default `disconnect()`    | `1000` | `''`                      |
| Middleware pause overflow | `1008` | `'Middleware overflow'`   |
| Outbound buffer overflow  | `1013` | `'Backpressure overflow'` |

## **Example**

```js
socket.disconnect();
```

```js
socket.disconnect(1008, 'Unauthorized');
```

---

# **10. `join(room)`**

## **Signature**

```js
join(room)
```

## **Parameters**

| Parameter | Type | Required? | Meaning                                       |
| --------- | ---- | --------: | --------------------------------------------- |
| `room`    | any  |       Yes | Room key passed directly to the room manager. |

## **Returns**

```js
this
```

## **Description**

Adds the socket to a room by delegating to the room manager:

```js
this.rooms.join(room, this);
return this;
```

With the provided `RoomManager`, room membership is stored as:

```js
Map<room, Set<EventSocket>>
```

and joining creates the room set if missing. 

## **Side Effects**

* Mutates room manager state.
* Adds this socket to the room’s set.

## **State Changes**

No local `EventSocket` state is changed by this method.

Room manager state changes externally.

## **Emitted Events**

None.

## **Errors**

No explicit errors are thrown by `EventSocket.join()`.

If `rooms.join()` throws, the error propagates because `join()` does not catch it.

## **Example**

```js
socket.join('lobby');
```

Chainable use:

```js
socket
  .join('lobby')
  .join('presence:user:42');
```

---

# **11. `leave(room)`**

## **Signature**

```js
leave(room)
```

## **Parameters**

| Parameter | Type | Required? | Meaning                                       |
| --------- | ---- | --------: | --------------------------------------------- |
| `room`    | any  |       Yes | Room key passed directly to the room manager. |

## **Returns**

```js
this
```

## **Description**

Removes the socket from a room by delegating to:

```js
this.rooms.leave(room, this);
return this;
```

With the provided `RoomManager`, `leave()` deletes the room entirely when its member set becomes empty. 

## **Side Effects**

* Mutates room manager state.
* May remove an empty room from the room manager.

## **State Changes**

No local `EventSocket` state is changed by this method.

## **Emitted Events**

None.

## **Errors**

If `rooms.leave()` throws, the error propagates.

## **Example**

```js
socket.leave('lobby');
```

---

# **12. `leaveAll()`**

## **Signature**

```js
leaveAll()
```

## **Parameters**

None.

## **Returns**

```js
this
```

## **Description**

Removes this socket from all rooms by delegating to:

```js
this.rooms.leaveAll(this);
return this;
```

The provided `RoomManager.leaveAll(socket)` iterates over every room and removes the socket from each set. Empty rooms are deleted. 

## **Side Effects**

* Mutates room manager state.
* May delete any room that becomes empty.

## **State Changes**

No local `EventSocket` state is changed directly.

## **Emitted Events**

None directly.

## **Cleanup Lifecycle**

The constructor automatically calls `leaveAll()` when `conn` emits `close`:

```js
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
```

## **Errors**

When called directly, errors from `rooms.leaveAll(this)` propagate.

When called from the internal close listener, errors are swallowed.

## **Example**

```js
socket.leaveAll();
```

---

# **13. `to(room)`**

## **Signature**

```js
to(room)
```

## **Parameters**

| Parameter | Type | Required? | Meaning                                 |
| --------- | ---- | --------: | --------------------------------------- |
| `room`    | any  |       Yes | Room key passed to `rooms.broadcast()`. |

## **Returns**

```js
{
  emit(event, data) { ... }
}
```

## **Description**

Creates a room-target broadcast object.

Implementation:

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

This method does not send immediately. Sending happens when the returned object’s `emit()` function is called.

## **Wire Packet Shape**

```js
[event, data]
```

Example packet:

```json
["chat",{"text":"hello"}]
```

## **Sender Exclusion**

The current socket is passed as `senderSocket`:

```js
this.rooms.broadcast(room, msg, this);
```

The provided `RoomManager.broadcast(room, message, senderSocket)` skips the sender when `senderSocket` is provided. 

## **Side Effects**

* Calls `rooms.broadcast(...)`.
* Sends raw JSON packet to room members through each member’s `rawSend()` path.

## **State Changes**

No local `EventSocket` state changes directly.

Recipients may mutate their outbound buffers if backpressured.

## **Emitted Events**

None locally.

## **Return Value of `to(room).emit(...)`**

The returned `emit()` function does not explicitly return a value.

So:

```js
socket.to('lobby').emit('chat', {});
```

returns:

```js
undefined
```

## **Errors**

If `JSON.stringify([event, data])` throws, the error propagates.

If `rooms.broadcast()` throws, the error propagates.

## **Example**

```js
socket.join('lobby');

socket.on('chat', (data) => {
  socket.to('lobby').emit('chat', {
    from: socket.id,
    text: data.text
  });
});
```

> Note
> `to(room).emit(event, data)` does not support acknowledgement callbacks. It always sends `[event, data]`.

---

# **14. `rawSend(message)`**

## **Signature**

```js
rawSend(message)
```

## **Parameters**

| Parameter | Type                      | Required? | Meaning                                           |
| --------- | ------------------------- | --------: | ------------------------------------------------- |
| `message` | `string \| Buffer \| any` |       Yes | Raw outbound payload or object to JSON-stringify. |

## **Returns**

```js
boolean
```

## **Description**

Sends a raw message through `conn.send(message)` or buffers it if the socket is already buffering or if `conn.send()` returns `false`.

Implementation behavior:

```js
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
```

## **Message Normalization**

| Input       | Behavior                                  |
| ----------- | ----------------------------------------- |
| `string`    | Sent unchanged.                           |
| `Buffer`    | Sent unchanged.                           |
| Other value | Converted with `JSON.stringify(message)`. |

## **Return Values**

| Return  | Meaning                                                                   |
| ------- | ------------------------------------------------------------------------- |
| `true`  | `conn.send()` accepted the message without buffering.                     |
| `false` | Message was queued in `_buffer`, or buffer overflow triggered disconnect. |

## **Side Effects**

* May call `conn.send(message)`.
* May enqueue `message` in `_buffer`.
* May increase `_bufferBytes`.
* May disconnect with `1013` if buffer cap is exceeded.

## **State Changes**

| State          | Change                                                   |
| -------------- | -------------------------------------------------------- |
| `_buffer`      | Message appended when buffering.                         |
| `_bufferBytes` | Increased by `Buffer.byteLength(message)` when enqueued. |

## **Close Behavior**

If `_bufferBytes > _maxBufferBytes`, `_enqueue()` calls:

```js
this.disconnect(1013, 'Backpressure overflow');
```

## **Errors**

`rawSend()` does not wrap `JSON.stringify()` or `conn.send()` in `try/catch`.

Possible propagated errors:

* circular object passed to `JSON.stringify()`
* missing `Buffer`
* `conn.send()` throws

## **Example: Sending a pre-encoded packet**

```js
socket.rawSend(JSON.stringify(['notice', { ok: true }]));
```

## **Example: Sending an object**

```js
socket.rawSend(['notice', { ok: true }]);
```

This is normalized to:

```json
["notice",{"ok":true}]
```

> Warning
> `rawSend()` bypasses reserved-event checks. Use `emit()` for application events and `systemEmit()` for system/plugin events unless you intentionally need raw output.

---

# **15. `flushBuffer()`**

## **Signature**

```js
flushBuffer()
```

## **Parameters**

None.

## **Returns**

```js
boolean
```

## **Description**

Attempts to send messages stored in `_buffer` in FIFO order.

Implementation:

```js
while (this._buffer.length > 0) {
  const msg = this._buffer[0];
  const ok = this.conn.send(msg);
  if (!ok) return false;

  this._buffer.shift();
  this._bufferBytes -= Buffer.byteLength(msg);
}
return true;
```

## **Return Values**

| Return  | Meaning                                              |
| ------- | ---------------------------------------------------- |
| `true`  | Buffer fully flushed.                                |
| `false` | `conn.send(msg)` returned `false`; flushing stopped. |

## **Side Effects**

* Calls `conn.send(msg)` for queued messages.
* Removes sent messages from `_buffer`.
* Decreases `_bufferBytes`.

## **State Changes**

| State          | Change                                 |
| -------------- | -------------------------------------- |
| `_buffer`      | Removes successfully sent messages.    |
| `_bufferBytes` | Decreases by sent message byte length. |

## **Emitted Events**

None directly.

The method is automatically triggered when `conn` emits `drain`:

```js
this.conn.on('drain', () => this.flushBuffer());
```

## **Errors**

If `conn.send(msg)` throws, the error propagates. There is no `try/catch`.

## **Example**

```js
const flushed = socket.flushBuffer();

if (!flushed) {
  console.log('still waiting for drain');
}
```

---

# **16. `emit(event, data, callback)`**

## **Signature**

```js
emit(event, data, callback)
```

## **Parameters**

| Parameter  | Type     | Required? | Meaning                                   |
| ---------- | -------- | --------: | ----------------------------------------- |
| `event`    | any      |       Yes | Event name placed in outbound packet.     |
| `data`     | any      |        No | Payload placed in outbound packet.        |
| `callback` | function |        No | Ack callback stored until client replies. |

## **Returns**

```js
boolean
```

## **Description**

Sends a server-to-client event packet.

This method overrides `EventEmitter.emit()`.

Implementation:

```js
emit(event, data, callback) {
  if (this._reservedOutbound.has(event) && !this._allowReservedOutbound) {
    throw new Error(`Event "${event}" is reserved and cannot be emitted directly.`);
  }
  return this._wireEmit(event, data, callback);
}
```

## **Reserved Outbound Behavior**

If `event` is in `_reservedOutbound` and `_allowReservedOutbound !== true`, this method throws:

```txt
Event "<event>" is reserved and cannot be emitted directly.
```

## **Wire Packet Shape**

`emit()` delegates to `_wireEmit()`, which always builds:

```js
[event, data, ackId]
```

If no callback is provided:

```json
["chat",{"text":"hello"},null]
```

If a callback is provided:

```json
["chat",{"text":"hello"},1]
```

## **Acknowledgement Behavior**

When `callback` is a function:

```js
ackId = this._ackCounter++;
this._ackCallbacks.set(ackId, callback);
```

The callback is later invoked when an inbound ack packet is received:

```json
["__ack__",payload,ackId]
```

## **Side Effects**

* May throw for reserved outbound events.
* May increment `_ackCounter`.
* May store callback in `_ackCallbacks`.
* Calls `rawSend(JSON.stringify(packet))`.
* May buffer outbound message if backpressured.

## **State Changes**

| State           | Change                                        |
| --------------- | --------------------------------------------- |
| `_ackCounter`   | Incremented when `callback` is a function.    |
| `_ackCallbacks` | Adds `ackId → callback` when callback exists. |
| `_buffer`       | May append packet if backpressured.           |
| `_bufferBytes`  | May increase if packet is buffered.           |

## **Emitted Events**

None locally.

## **Errors**

Can throw:

```txt
Event "<event>" is reserved and cannot be emitted directly.
```

Can also propagate errors from:

* `JSON.stringify(packet)`
* `rawSend()`
* `conn.send()`

## **Close Behavior**

May indirectly close with:

```txt
1013 Backpressure overflow
```

if outbound buffering exceeds `_maxBufferBytes`.

## **Example: Send without ack**

```js
socket.emit('chat:received', {
  ok: true
});
```

## **Example: Send with ack callback**

```js
socket.emit('profile:get', { id: 'u1' }, (reply) => {
  console.log('client replied:', reply);
});
```

## **Example: Reserved outbound error**

```js
const socket = new EventSocket(conn, rooms, {
  reservedOutbound: new Set(['rtc:joined'])
});

socket.emit('rtc:joined', {});
// Error: Event "rtc:joined" is reserved and cannot be emitted directly.
```

---

# **17. `systemEmit(event, data, callback)`**

## **Signature**

```js
systemEmit(event, data, callback)
```

## **Parameters**

| Parameter  | Type     | Required? | Meaning                                   |
| ---------- | -------- | --------: | ----------------------------------------- |
| `event`    | any      |       Yes | Event name placed in outbound packet.     |
| `data`     | any      |        No | Payload placed in outbound packet.        |
| `callback` | function |        No | Ack callback stored until client replies. |

## **Returns**

```js
boolean
```

## **Description**

Sends a server-to-client event packet for system/plugin use.

Implementation:

```js
systemEmit(event, data, callback) {
  return this._wireEmit(event, data, callback, { allowReserved: true });
}
```

Unlike `emit()`, this method does not check `_reservedOutbound`.

## **Wire Packet Shape**

Same as `emit()`:

```js
[event, data, ackId]
```

Without callback:

```json
["rtc:joined",{"ok":true},null]
```

With callback:

```json
["rtc:joined",{"ok":true},2]
```

## **Side Effects**

Same as `_wireEmit()`:

* May increment `_ackCounter`.
* May store callback in `_ackCallbacks`.
* Sends through `rawSend()`.
* May buffer on backpressure.

## **Reserved Event Behavior**

`systemEmit()` bypasses the application-level reserved outbound check because it does not call `emit()`.

> Note
> `_wireEmit()` accepts a `meta` argument, but the current implementation does not read it. The bypass happens because `systemEmit()` calls `_wireEmit()` directly.

## **Errors**

Can propagate errors from:

* `JSON.stringify(packet)`
* `rawSend()`
* `conn.send()`

It does not throw the reserved outbound error.

## **Example**

```js
socket.systemEmit('rtc:joined', {
  ok: true,
  room: 'call-1'
});
```

This is the correct API for engine/plugin code that must emit reserved protocol events.

---

# **18. Local Events Emitted by `EventSocket`**

Although `emit()` is overridden for wire output, `EventSocket` uses `super.emit()` internally for local events.

| Event                         | Payload           | When It Fires                                  | Notes                                               |
| ----------------------------- | ----------------- | ---------------------------------------------- | --------------------------------------------------- |
| `disconnect`                  | `(code, reason)`  | When core `conn` emits `close`.                | `leaveAll()` is attempted first.                    |
| `error`                       | `(err)`           | When core `conn` emits `error`.                | Re-emitted from core connection.                    |
| Normal inbound event          | `(data)`          | When inbound packet is `[event, data]`.        | Uses `super.emit(event, data)`.                     |
| Normal inbound event with ack | `(data, respond)` | When inbound packet is `[event, data, ackId]`. | `respond(reply)` sends `["__ack__", reply, ackId]`. |

## **Example: Inbound Event Handler**

```js
socket.on('message:create', (data, respond) => {
  const result = {
    ok: true,
    id: 'msg-1'
  };

  if (typeof respond === 'function') {
    respond(result);
  }
});
```

---

# **19. Public-by-Return API: `to(room).emit(event, data)`**

`to(room)` returns an object with one method:

```js
{
  emit(event, data) { ... }
}
```

## **Signature**

```js
socket.to(room).emit(event, data)
```

## **Parameters**

| Parameter | Type | Required? | Meaning                                     |
| --------- | ---- | --------: | ------------------------------------------- |
| `event`   | any  |       Yes | Event name placed in room broadcast packet. |
| `data`    | any  |        No | Payload placed in room broadcast packet.    |

## **Returns**

```js
undefined
```

## **Wire Packet Shape**

```js
[event, data]
```

## **Side Effects**

* Calls `rooms.broadcast(room, msg, this)`.
* Excludes the sending socket when using the provided `RoomManager`.

## **Example**

```js
socket.to('lobby').emit('typing', {
  from: socket.id,
  active: true
});
```

---

# **20. Public API Usage Pattern**

A typical `EventSocket` handler looks like this:

```js
socket.on('join:lobby', (data, respond) => {
  socket.join('lobby');

  socket.to('lobby').emit('user:joined', {
    id: socket.id
  });

  if (typeof respond === 'function') {
    respond({
      ok: true,
      room: 'lobby'
    });
  }
});
```

This uses:

* inherited `on()`
* `join(room)`
* `to(room).emit(event, data)`
* inbound ack responder

---

# **21. Public API Boundary**

The following are public or public-by-return:

```js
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

The following are important internal implementation details, not stable public API:

```js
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

> Warning
> Avoid calling or mutating underscored members from application code. They are implementation details used by the event socket and higher-level realtime engine.

---

# **22. Method Return Summary**

| Method                              | Return Type | Chainable? |
| ----------------------------------- | ----------: | ---------: |
| `pause()`                           |      `this` |          ✅ |
| `resume()`                          |      `this` |          ✅ |
| `disconnect()`                      | `undefined` |          ❌ |
| `join(room)`                        |      `this` |          ✅ |
| `leave(room)`                       |      `this` |          ✅ |
| `leaveAll()`                        |      `this` |          ✅ |
| `to(room)`                          |      object |          ❌ |
| `to(room).emit(event, data)`        | `undefined` |          ❌ |
| `rawSend(message)`                  |   `boolean` |          ❌ |
| `flushBuffer()`                     |   `boolean` |          ❌ |
| `emit(event, data, callback)`       |   `boolean` |          ❌ |
| `systemEmit(event, data, callback)` |   `boolean` |          ❌ |

---

# **23. Chapter 4 Key Takeaways**

* `EventSocket` has one exported class and a compact public API.
* `socket.emit()` sends packets to the client; it is not local `EventEmitter.emit()`.
* Local inbound event listeners use inherited `socket.on()`.
* `pause()` and `resume()` support middleware-style deferred packet processing.
* `join()`, `leave()`, and `leaveAll()` delegate to the room manager.
* `to(room).emit()` broadcasts `[event, data]` and excludes the sender with the provided room manager.
* `rawSend()` bypasses event validation and reserved-event checks.
* `emit()` blocks reserved outbound events.
* `systemEmit()` is the system/plugin escape hatch for reserved events.
* Backpressure can cause outbound packets to buffer, and buffer overflow closes with `1013 Backpressure overflow`.

---

Reply: “Begin Chapter 5” to continue.
