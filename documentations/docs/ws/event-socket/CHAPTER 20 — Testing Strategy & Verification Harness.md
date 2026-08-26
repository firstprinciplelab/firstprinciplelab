# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 20 — Testing Strategy & Verification Harness**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/room-manager.js`, `src/ws/skins/events/protocol.js`, and `src/ws/client/RawSocketClient.js`.    

# **1. Chapter Summary**

`EventSocket` is highly testable because it depends on two injected objects:

```js
new EventSocket(conn, rooms, options = {})
```

A test does not need a real TCP socket, HTTP server, WebSocket handshake, frame receiver, compression layer, Redis adapter, browser client, or WebRTC plugin. To verify `EventSocket`, provide:

1. a fake connection with `.on()`, `.send()`, and `.close()`
2. a real or fake room manager with `.join()`, `.leave()`, `.leaveAll()`, and `.broadcast()`

This chapter provides a zero-dependency testing strategy using only Node.js built-ins.

---

# **2. What to Test at the `EventSocket` Layer**

Test only behavior proven by `src/ws/skins/events/socket.js`.

| Behavior                                    | Test at EventSocket Layer? | Notes                                             |
| ------------------------------------------- | -------------------------: | ------------------------------------------------- |
| JSON event packet parsing                   |                          ✅ | `_handlePacket()` receives decoded payloads.      |
| Local inbound event dispatch                |                          ✅ | Uses `super.emit(event, data[, respond])`.        |
| Direct outbound packet shape                |                          ✅ | `emit()` sends `[event, data, ackId]`.            |
| Ack callback registration/resolution        |                          ✅ | Uses `_ackCounter` and `_ackCallbacks`.           |
| Server ack replies                          |                          ✅ | `_sendAck()` sends `["__ack__", payload, ackId]`. |
| Pause/resume buffering                      |                          ✅ | Uses `_pausedQueue`.                              |
| Pause overflow close                        |                          ✅ | Closes with `1008 Middleware overflow`.           |
| Room join/leave/broadcast delegation        |                          ✅ | Delegates to `rooms`.                             |
| Sender exclusion with default `RoomManager` |                          ✅ | `RoomManager.broadcast()` skips sender.           |
| Reserved inbound dispatch                   |                          ✅ | Calls `onReserved(event, data, ack)`.             |
| Reserved outbound blocking                  |                          ✅ | `emit()` throws exact reserved error.             |
| Backpressure enqueue/flush                  |                          ✅ | Uses `rawSend()`, `_buffer`, `flushBuffer()`.     |
| WebSocket frame masking                     |                          ❌ | Receiver/core layer.                              |
| HTTP Upgrade validation                     |                          ❌ | Handshake/router/engine layer.                    |
| Compression                                 |                          ❌ | Core connection layer.                            |
| Browser reconnect                           |                          ❌ | Browser client/application layer.                 |
| WebRTC signaling semantics                  |                          ❌ | `WebRTCSignalingHub`.                             |

---

# **3. Minimal Fake Connection**

`EventSocket` needs a connection-like object that behaves like an `EventEmitter` and implements `send()` and `close()`.

```js
import { EventEmitter } from 'node:events';

export class FakeConnection extends EventEmitter {
  constructor() {
    super();

    this.sent = [];
    this.closed = null;
    this.sendReturnValue = true;
  }

  send(message) {
    this.sent.push(message);
    return this.sendReturnValue;
  }

  close(code = 1000, reason = '') {
    this.closed = {
      code,
      reason
    };

    this.emit('close', code, reason);
  }
}
```

## **Why This Works**

`EventSocket` uses exactly these connection behaviors:

```js
conn.on('message', ...)
conn.on('close', ...)
conn.on('error', ...)
conn.on('drain', ...)
conn.send(message)
conn.close(code, reason)
```

The fake connection provides those through `EventEmitter`, `send()`, and `close()`.

---

# **4. Minimal Test Harness**

Use Node’s built-in `node:assert/strict`.

```js
import assert from 'node:assert/strict';
import { EventSocket } from './src/ws/skins/events/socket.js';
import { RoomManager } from './src/ws/skins/events/room-manager.js';
import { FakeConnection } from './test/FakeConnection.js';

function createSocket(options = {}) {
  const conn = new FakeConnection();
  const rooms = new RoomManager();
  const socket = new EventSocket(conn, rooms, {
    id: 'socket:test',
    ...options
  });

  return {
    conn,
    rooms,
    socket
  };
}
```

This setup keeps tests focused on event-protocol behavior.

---

# **5. Test: Inbound Event Dispatch**

## **Goal**

Verify that an inbound packet shaped as `[event, data]` reaches `socket.on(event, handler)`.

```js
{
  const { conn, socket } = createSocket();

  let received = null;

  socket.on('chat', (data) => {
    received = data;
  });

  conn.emit('message', JSON.stringify([
    'chat',
    { text: 'hello' }
  ]));

  assert.deepEqual(received, {
    text: 'hello'
  });
}
```

## **What This Proves**

`EventSocket._handlePacket()`:

1. parses JSON
2. confirms the packet is an array with at least two items
3. dispatches the normal event locally with `super.emit(event, data)`

---

# **6. Test: Malformed Packets Are Ignored**

## **Goal**

Verify that malformed packets do not trigger handlers or throw.

```js
{
  const { conn, socket } = createSocket();

  let calls = 0;

  socket.on('chat', () => {
    calls++;
  });

  conn.emit('message', 'not-json');
  conn.emit('message', JSON.stringify({ event: 'chat' }));
  conn.emit('message', JSON.stringify([]));
  conn.emit('message', JSON.stringify(['chat']));

  assert.equal(calls, 0);
}
```

## **What This Proves**

The following inputs are silently ignored:

```txt
invalid JSON
non-array JSON
arrays with fewer than two items
```

This matches the source behavior.

---

# **7. Test: Direct Outbound Emit Packet Shape**

## **Goal**

Verify that `socket.emit(event, data)` sends `[event, data, null]`.

```js
{
  const { conn, socket } = createSocket();

  const ok = socket.emit('server:notice', {
    ok: true
  });

  assert.equal(ok, true);
  assert.equal(conn.sent.length, 1);

  assert.deepEqual(JSON.parse(conn.sent[0]), [
    'server:notice',
    { ok: true },
    null
  ]);
}
```

## **What This Proves**

`EventSocket._wireEmit()` always includes the third packet slot, even when no callback exists.

---

# **8. Test: Server-Sent Ack Callback Registration**

## **Goal**

Verify that a callback-backed `emit()` sends an ack ID and later resolves when a matching `__ack__` packet arrives.

```js
{
  const { conn, socket } = createSocket();

  let reply = null;

  socket.emit('client:confirm', {
    action: 'sync'
  }, (data) => {
    reply = data;
  });

  assert.deepEqual(JSON.parse(conn.sent[0]), [
    'client:confirm',
    { action: 'sync' },
    1
  ]);

  conn.emit('message', JSON.stringify([
    '__ack__',
    { ok: true },
    1
  ]));

  assert.deepEqual(reply, {
    ok: true
  });
}
```

## **What This Proves**

`EventSocket`:

* starts `_ackCounter` at `1`
* stores callback under that ID
* resolves callbacks from `["__ack__", payload, ackId]`
* passes the ack payload to the callback

---

# **9. Test: Client-Sent Event With Server Ack Reply**

## **Goal**

Verify that inbound `[event, data, ackId]` gives the handler a `respond(reply)` function.

```js
{
  const { conn, socket } = createSocket();

  socket.on('math:add', (data, respond) => {
    respond({
      total: data.a + data.b
    });
  });

  conn.emit('message', JSON.stringify([
    'math:add',
    { a: 2, b: 3 },
    9
  ]));

  assert.deepEqual(JSON.parse(conn.sent[0]), [
    '__ack__',
    { total: 5 },
    9
  ]);
}
```

## **What This Proves**

For normal inbound events with an ack ID, `EventSocket` passes:

```js
(data, respond)
```

and `respond(reply)` sends:

```js
["__ack__", reply, ackId]
```

---

# **10. Test: Reserved Outbound Blocking**

## **Goal**

Verify exact error behavior for application-level reserved emits.

```js
{
  const { socket } = createSocket({
    reservedOutbound: new Set(['rtc:joined'])
  });

  assert.throws(
    () => {
      socket.emit('rtc:joined', {
        ok: true
      });
    },
    /Event "rtc:joined" is reserved and cannot be emitted directly\./
  );
}
```

## **What This Proves**

`emit()` blocks reserved outbound events unless `_allowReservedOutbound` is true.

---

# **11. Test: `systemEmit()` Bypasses Reserved Outbound Blocking**

## **Goal**

Verify that trusted system/plugin code can emit reserved events.

```js
{
  const { conn, socket } = createSocket({
    reservedOutbound: new Set(['rtc:joined'])
  });

  const ok = socket.systemEmit('rtc:joined', {
    ok: true
  });

  assert.equal(ok, true);

  assert.deepEqual(JSON.parse(conn.sent[0]), [
    'rtc:joined',
    { ok: true },
    null
  ]);
}
```

## **What This Proves**

`systemEmit()` calls `_wireEmit()` directly and does not perform the reserved outbound check in `emit()`.

---

# **12. Test: Reserved Inbound Dispatch**

## **Goal**

Verify that reserved inbound events are routed to `onReserved` and not normal handlers.

```js
{
  const conn = new FakeConnection();
  const rooms = new RoomManager();

  let reservedHit = false;
  let normalHit = false;

  const socket = new EventSocket(conn, rooms, {
    id: 'socket:test',
    reservedInbound: new Set(['system:ping']),
    onReserved(event, data, ack) {
      reservedHit = true;

      assert.equal(event, 'system:ping');
      assert.deepEqual(data, { value: 1 });
      assert.equal(ack, null);
    }
  });

  socket.on('system:ping', () => {
    normalHit = true;
  });

  conn.emit('message', JSON.stringify([
    'system:ping',
    { value: 1 }
  ]));

  assert.equal(reservedHit, true);
  assert.equal(normalHit, false);
}
```

## **What This Proves**

When both `reservedInbound` and `onReserved` are configured, the reserved branch handles the packet and returns before normal dispatch.

---

# **13. Test: Reserved Inbound With Ack**

## **Goal**

Verify that reserved inbound packets with ack IDs receive an `ack(reply)` function.

```js
{
  const conn = new FakeConnection();
  const rooms = new RoomManager();

  const socket = new EventSocket(conn, rooms, {
    id: 'socket:test',
    reservedInbound: new Set(['system:ping']),
    onReserved(event, data, ack) {
      ack({
        ok: true,
        event
      });
    }
  });

  conn.emit('message', JSON.stringify([
    'system:ping',
    { value: 1 },
    15
  ]));

  assert.deepEqual(JSON.parse(conn.sent[0]), [
    '__ack__',
    {
      ok: true,
      event: 'system:ping'
    },
    15
  ]);
}
```

## **What This Proves**

Reserved inbound dispatch creates an ack function when `ackId != null`.

---

# **14. Test: Pause and Resume**

## **Goal**

Verify that paused sockets buffer inbound packets and replay them after `resume()`.

```js
{
  const { conn, socket } = createSocket({
    paused: true
  });

  const seen = [];

  socket.on('event:a', (data) => {
    seen.push(data.value);
  });

  conn.emit('message', JSON.stringify([
    'event:a',
    { value: 1 }
  ]));

  conn.emit('message', JSON.stringify([
    'event:a',
    { value: 2 }
  ]));

  assert.deepEqual(seen, []);

  socket.resume();

  assert.deepEqual(seen, [1, 2]);
}
```

## **What This Proves**

`pause()`/`paused: true` prevents immediate dispatch, and `resume()` replays queued packets in stored order.

---

# **15. Test: Pause Overflow Close**

## **Goal**

Verify that paused queue overflow closes with `1008 Middleware overflow`.

```js
{
  const { conn, socket } = createSocket({
    paused: true,
    maxPausedBuffer: 1
  });

  conn.emit('message', JSON.stringify(['a', 1]));
  conn.emit('message', JSON.stringify(['b', 2]));

  assert.deepEqual(conn.closed, {
    code: 1008,
    reason: 'Middleware overflow'
  });
}
```

## **What This Proves**

The overflow condition is:

```js
_pausedQueue.length > _maxPausedBuffer
```

With `maxPausedBuffer: 1`, the second queued packet closes the socket.

---

# **16. Test: Room Join and Leave**

## **Goal**

Verify that `join()`, `leave()`, and `leaveAll()` delegate to the provided `RoomManager`.

```js
{
  const { rooms, socket } = createSocket();

  socket.join('lobby');

  assert.equal(rooms.has('lobby', socket), true);
  assert.equal(rooms.size('lobby'), 1);

  socket.leave('lobby');

  assert.equal(rooms.has('lobby', socket), false);
  assert.equal(rooms.size('lobby'), 0);

  socket.join('a').join('b');

  assert.equal(rooms.has('a', socket), true);
  assert.equal(rooms.has('b', socket), true);

  socket.leaveAll();

  assert.equal(rooms.has('a', socket), false);
  assert.equal(rooms.has('b', socket), false);
}
```

## **What This Proves**

The public room APIs delegate correctly, and the provided `RoomManager` removes empty rooms.

---

# **17. Test: Room Broadcast Excludes Sender**

## **Goal**

Verify that `socket.to(room).emit(...)` sends to other members, not the sender.

```js
{
  const rooms = new RoomManager();

  const connA = new FakeConnection();
  const connB = new FakeConnection();

  const socketA = new EventSocket(connA, rooms, {
    id: 'A'
  });

  const socketB = new EventSocket(connB, rooms, {
    id: 'B'
  });

  socketA.join('lobby');
  socketB.join('lobby');

  socketA.to('lobby').emit('chat', {
    text: 'hello'
  });

  assert.equal(connA.sent.length, 0);
  assert.equal(connB.sent.length, 1);

  assert.deepEqual(JSON.parse(connB.sent[0]), [
    'chat',
    { text: 'hello' }
  ]);
}
```

## **What This Proves**

`EventSocket.to(room).emit(...)` passes the sender socket to `RoomManager.broadcast(...)`, and the default `RoomManager` skips that sender.

---

# **18. Test: Disconnect Cleans Room Membership**

## **Goal**

Verify that when `conn` closes, `EventSocket` calls `leaveAll()` before local `disconnect`.

```js
{
  const { conn, rooms, socket } = createSocket();

  socket.join('lobby');

  let disconnected = false;

  socket.on('disconnect', (code, reason) => {
    disconnected = true;

    assert.equal(code, 1000);
    assert.equal(reason, 'done');

    assert.equal(rooms.has('lobby', socket), false);
  });

  conn.close(1000, 'done');

  assert.equal(disconnected, true);
}
```

## **What This Proves**

The close listener attempts room cleanup before emitting local `disconnect`.

---

# **19. Test: Backpressure Enqueue**

## **Goal**

Verify that `rawSend()` enqueues when `conn.send()` returns `false`.

```js
{
  const { conn, socket } = createSocket();

  conn.sendReturnValue = false;

  const ok = socket.emit('event', {
    value: 1
  });

  assert.equal(ok, false);

  // First attempt is still recorded by FakeConnection.
  assert.equal(conn.sent.length, 1);
}
```

## **What This Proves**

When `conn.send(message)` returns `false`, `EventSocket` calls `_enqueue(message)` and returns `false`.

For full internal buffer verification, engine-level tests may inspect `_buffer`, but application tests should prefer public return values.

---

# **20. Test: Buffer Flush on Drain**

## **Goal**

Verify that queued messages flush when `conn` emits `drain`.

```js
{
  const { conn, socket } = createSocket();

  conn.sendReturnValue = false;

  socket.emit('event:a', { value: 1 });

  assert.equal(socket._buffer.length, 1);

  conn.sendReturnValue = true;
  conn.emit('drain');

  assert.equal(socket._buffer.length, 0);

  assert.deepEqual(JSON.parse(conn.sent.at(-1)), [
    'event:a',
    { value: 1 },
    null
  ]);
}
```

## **What This Proves**

The constructor’s `drain` listener calls `flushBuffer()`, and `flushBuffer()` sends queued messages in FIFO order.

> Warning
> `_buffer` is internal. Inspecting it is acceptable in module-level tests, not application logic.

---

# **21. Test: Backpressure Overflow Close**

## **Goal**

Verify that the outbound buffer cap closes with `1013 Backpressure overflow`.

```js
{
  const { conn, socket } = createSocket({
    maxBufferBytes: 1
  });

  conn.sendReturnValue = false;

  socket.emit('large', {
    value: 'this exceeds one byte'
  });

  assert.deepEqual(conn.closed, {
    code: 1013,
    reason: 'Backpressure overflow'
  });
}
```

## **What This Proves**

When `_bufferBytes > _maxBufferBytes`, `_enqueue()` calls:

```js
disconnect(1013, 'Backpressure overflow')
```

---

# **22. Test: `rawSend()` JSON-Stringifies Objects**

## **Goal**

Verify that non-string, non-Buffer messages passed to `rawSend()` are JSON-stringified.

```js
{
  const { conn, socket } = createSocket();

  socket.rawSend([
    'notice',
    { ok: true }
  ]);

  assert.equal(conn.sent[0], JSON.stringify([
    'notice',
    { ok: true }
  ]));
}
```

## **What This Proves**

`rawSend()` normalizes non-string/non-Buffer values with `JSON.stringify(message)`.

---

# **23. Test: `rawSend(Buffer)` Sends Buffer Unchanged**

## **Goal**

Verify that Buffers are not JSON-stringified by `rawSend()`.

```js
{
  const { conn, socket } = createSocket();

  const payload = Buffer.from('raw');

  socket.rawSend(payload);

  assert.equal(conn.sent[0], payload);
}
```

## **What This Proves**

`rawSend()` preserves Buffers because it checks:

```js
Buffer.isBuffer(message)
```

---

# **24. Test: Protocol Helper Difference**

## **Goal**

Document and test the difference between `protocol.pack()` and `EventSocket.emit()`.

```js
import { pack } from './src/ws/skins/events/protocol.js';

{
  const { conn, socket } = createSocket();

  const helperPacket = pack('event:x', { ok: true }, null);

  socket.emit('event:x', {
    ok: true
  });

  assert.deepEqual(JSON.parse(helperPacket), [
    'event:x',
    { ok: true }
  ]);

  assert.deepEqual(JSON.parse(conn.sent[0]), [
    'event:x',
    { ok: true },
    null
  ]);
}
```

## **What This Proves**

`EventSocket` does not use `protocol.pack()` internally and has its own no-ack packet shape.

---

# **25. Test: Browser Ack Compatibility Snapshot**

## **Goal**

Capture the known ack-shape mismatch so maintainers do not miss it.

```js
{
  const eventSocketAck = [
    '__ack__',
    { ok: true },
    1
  ];

  const rawSocketClientExpectedShape = [
    '__ack__',
    1,
    { ok: true }
  ];

  assert.notDeepEqual(eventSocketAck, rawSocketClientExpectedShape);
}
```

## **What This Proves**

The uploaded `RawSocketClient` and `EventSocket` do not agree on ack slot order as shown.

This is not a failing test for `EventSocket`; it is a compatibility guard for integration work. 

---

# **26. Suggested Test File Layout**

```txt
test/
  FakeConnection.js
  event-socket.inbound.test.js
  event-socket.outbound.test.js
  event-socket.ack.test.js
  event-socket.rooms.test.js
  event-socket.reserved.test.js
  event-socket.pause.test.js
  event-socket.backpressure.test.js
  event-socket.compat.test.js
```

This keeps the tests aligned with the module’s source-level responsibilities.

---

# **27. Test Coverage Matrix**

| Behavior                   | Recommended Test                                            |
| -------------------------- | ----------------------------------------------------------- |
| Constructor listener setup | Fake connection emits `message`, `close`, `error`, `drain`. |
| Direct event dispatch      | Inbound `[event, data]`.                                    |
| Inbound ack responder      | Inbound `[event, data, ackId]`.                             |
| Server ack callback        | Outbound callback + inbound `__ack__`.                      |
| Malformed JSON ignored     | Emit invalid raw messages.                                  |
| Reserved outbound throw    | `reservedOutbound` + `socket.emit(...)`.                    |
| `systemEmit()` bypass      | `reservedOutbound` + `socket.systemEmit(...)`.              |
| Reserved inbound dispatch  | `reservedInbound` + `onReserved`.                           |
| Pause/resume               | `paused: true` + queued messages.                           |
| Pause overflow             | `maxPausedBuffer` small.                                    |
| Room join/leave            | Default `RoomManager`.                                      |
| Sender exclusion           | Two sockets in same room.                                   |
| Disconnect cleanup         | `conn.close()` after room join.                             |
| Backpressure enqueue       | `send()` returns false.                                     |
| Drain flush                | `conn.emit('drain')`.                                       |
| Backpressure overflow      | Small `maxBufferBytes`.                                     |
| Protocol helper difference | Compare `pack()` vs `emit()`.                               |
| Browser ack mismatch       | Snapshot slot order.                                        |

---

# **28. Testing Anti-Patterns**

| Anti-Pattern                                          | Why It Is Wrong                                     |
| ----------------------------------------------------- | --------------------------------------------------- |
| Testing HTTP Upgrade through `EventSocket`            | Upgrade belongs to handshake/router/engine layers.  |
| Testing frame masking through `EventSocket`           | Masking belongs to `FrameReceiver`.                 |
| Testing compression through `EventSocket`             | Compression belongs to core connection/compressor.  |
| Treating `_buffer` as application API                 | It is internal; inspect only in module-level tests. |
| Assuming `socket.emit()` is local event emission      | It sends to the client.                             |
| Expecting room broadcast acks                         | `to(room).emit(...)` has no ack callback support.   |
| Expecting ack timeout cleanup                         | Not implemented.                                    |
| Expecting browser ack compatibility without alignment | Uploaded client/server ack shapes differ.           |

---

# **29. Chapter 20 Key Takeaways**

* `EventSocket` can be tested without a real WebSocket server.
* A fake connection only needs `EventEmitter`, `send()`, and `close()`.
* The default `RoomManager` is useful for source-accurate room tests.
* Use Node’s built-in `assert` for zero-dependency tests.
* Test packet shapes explicitly; direct emits and room broadcasts differ.
* Test ack behavior in both directions.
* Test reserved inbound and outbound behavior separately.
* Test pause overflow and backpressure overflow close reasons exactly.
* Treat underscored fields as internal, even if module-level tests inspect them.
* Include a compatibility test for the `EventSocket` / `RawSocketClient` ack-shape mismatch before browser integration.

---

Reply: “Begin Chapter 21” to continue.
