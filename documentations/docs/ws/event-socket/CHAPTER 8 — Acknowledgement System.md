# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 8 — Acknowledgement System**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/protocol.js`, and `src/ws/client/RawSocketClient.js`.   

# **1. Chapter Summary**

`EventSocket` implements a small callback-based acknowledgement system on top of the JSON event packet protocol.

It supports two acknowledgement directions:

1. **Server waits for client reply**
   `socket.emit(event, data, callback)` stores a callback under an incrementing ack ID.

2. **Server replies to client event**
   If the client sends `[event, data, ackId]`, the server handler receives a `respond(reply)` function that sends `["__ack__", reply, ackId]`.

The system is intentionally lightweight. It does not include ack timeouts, retry logic, callback cancellation, schema validation, or disconnect cleanup for pending callbacks.

---

# **2. Internal Ack Constant**

The module defines one internal ack event name:

```js
const ACK_EVENT = '__ack__';
```

| Symbol      | Value       | Purpose                                               | Stable API?         |
| ----------- | ----------- | ----------------------------------------------------- | ------------------- |
| `ACK_EVENT` | `'__ack__'` | Internal event name used for acknowledgement packets. | ❌ Internal constant |

`ACK_EVENT` is not exported.

---

# **3. Ack State**

The constructor initializes two ack-related fields:

```js
this._ackCounter = 1;
this._ackCallbacks = new Map();
```

| State           | Type   | Initial Value | Purpose                                                                    |
| --------------- | ------ | ------------: | -------------------------------------------------------------------------- |
| `_ackCounter`   | number |           `1` | Next outbound ack ID for server-initiated ack callbacks.                   |
| `_ackCallbacks` | `Map`  |   `new Map()` | Stores `ackId -> callback` for server-sent events awaiting client replies. |

> Warning
> Both fields are internal. Application code should not mutate them directly.

---

# **4. Ack Packet Shapes**

`EventSocket` uses this acknowledgement packet shape:

```js
['__ack__', payload, ackId]
```

JSON form:

```json
["__ack__",{"ok":true},7]
```

| Slot | Meaning                     |
| ---: | --------------------------- |
|  `0` | Ack event name: `"__ack__"` |
|  `1` | Ack payload                 |
|  `2` | Ack ID                      |

This shape is used by `_sendAck()` and expected by `_handlePacket()` when resolving stored server-side callbacks.

---

# **5. Server-Sent Event With Ack Callback**

When server code calls:

```js
socket.emit('profile:get', { id: 'u1' }, (reply) => {
  console.log(reply);
});
```

`EventSocket.emit()` delegates to `_wireEmit()`.

Relevant implementation:

```js
_wireEmit(event, data, callback, meta = {}) {
  let ackId = null;

  if (typeof callback === 'function') {
    ackId = this._ackCounter++;
    this._ackCallbacks.set(ackId, callback);
  }

  const packet = [event, data, ackId];
  return this.rawSend(JSON.stringify(packet));
}
```

## **5.1 State Transition**

```txt
Before:
  _ackCounter = 1
  _ackCallbacks = Map {}

Call:
  socket.emit('profile:get', { id: 'u1' }, callback)

After:
  ackId = 1
  _ackCounter = 2
  _ackCallbacks = Map { 1 => callback }

Wire:
  ["profile:get",{"id":"u1"},1]
```

## **5.2 Return Value**

The method returns whatever `rawSend(...)` returns:

```js
boolean
```

| Return  | Meaning                                                                                      |
| ------- | -------------------------------------------------------------------------------------------- |
| `true`  | Packet was accepted by `conn.send()` without `EventSocket` buffering.                        |
| `false` | Packet was queued in the `EventSocket` outbound buffer or overflow protection was triggered. |

The callback being stored does not guarantee the client will reply.

---

# **6. Server-Sent Event Without Ack Callback**

When no callback is provided:

```js
socket.emit('chat:notice', {
  text: 'hello'
});
```

`_wireEmit()` sets:

```js
ackId = null;
```

and sends:

```json
["chat:notice",{"text":"hello"},null]
```

> Note
> `EventSocket._wireEmit()` always includes the third packet slot. When no callback exists, the third slot is `null`.

---

# **7. Receiving an Ack Reply From the Client**

Inbound packets are parsed by `_handlePacket(payload)`.

Ack reply path:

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

## **7.1 Expected Client Reply Shape**

For a server-sent event with ack ID `1`, `EventSocket` expects the client to reply:

```json
["__ack__",{"ok":true},1]
```

Then:

```js
const cb = this._ackCallbacks.get(1);
```

If found:

1. callback is deleted from `_ackCallbacks`
2. callback is called with `data`
3. callback errors are swallowed
4. packet handling returns

## **7.2 Callback Argument**

Given:

```json
["__ack__",{"ok":true},1]
```

the callback receives:

```js
{ ok: true }
```

not:

```js
["__ack__", { ok: true }, 1]
```

---

# **8. Missing Ack Callback Behavior**

If the inbound ack packet references an unknown ack ID:

```json
["__ack__",{"ok":true},999]
```

then:

```js
const cb = this._ackCallbacks.get(999);
```

returns `undefined`.

The packet is ignored after the lookup.

No error is emitted.

---

# **9. Ack Packet Without Ack ID**

If an inbound ack packet has no third slot:

```json
["__ack__",{"ok":true}]
```

then:

```js
ackId == null
```

is true, and `_handlePacket()` returns immediately.

No callback is called.

No error is emitted.

---

# **10. Ack Callback Error Handling**

If a stored callback throws:

```js
socket.emit('x', {}, () => {
  throw new Error('callback failed');
});
```

and the client replies:

```json
["__ack__",{"ok":true},1]
```

the error is swallowed:

```js
try { cb(data); } catch (_) {}
```

| Behavior                                           | Confirmed |
| -------------------------------------------------- | --------: |
| Callback is deleted before invocation              |         ✅ |
| Callback receives `data`                           |         ✅ |
| Callback errors are caught                         |         ✅ |
| Local `error` event is emitted for callback errors |         ❌ |
| Callback error is rethrown                         |         ❌ |

---

# **11. Client-Sent Event With Ack ID**

When a client sends a normal event with an ack ID:

```json
["message:create",{"text":"hello"},42]
```

`EventSocket` dispatches the local server handler with a `respond` function:

```js
if (ackId != null) {
  const respond = (reply) => this._sendAck(ackId, reply);
  super.emit(event, data, respond);
} else {
  super.emit(event, data);
}
```

Server handler:

```js
socket.on('message:create', (data, respond) => {
  respond({
    ok: true,
    id: 'msg-1'
  });
});
```

Server reply:

```json
["__ack__",{"ok":true,"id":"msg-1"},42]
```

---

# **12. `_sendAck(ackId, payload)`**

## **Signature**

```js
_sendAck(ackId, payload)
```

## **Implementation**

```js
_sendAck(ackId, payload) {
  const packet = [ACK_EVENT, payload, ackId];
  return this.rawSend(JSON.stringify(packet));
}
```

## **Return Value**

```js
boolean
```

The return value comes from `rawSend(...)`.

## **Side Effects**

* Builds an ack packet.
* Serializes it with `JSON.stringify(...)`.
* Sends or buffers it through `rawSend(...)`.

## **Stable API?**

❌ `_sendAck()` is internal.

Application code should use the `respond` function passed to inbound handlers instead.

---

# **13. Respond Function**

When a client includes an ack ID, the normal inbound event handler receives:

```js
(data, respond)
```

`respond` is created as:

```js
const respond = (reply) => this._sendAck(ackId, reply);
```

## **13.1 Example**

```js
socket.on('math:add', (data, respond) => {
  const total = data.a + data.b;

  respond({
    ok: true,
    total
  });
});
```

Inbound packet:

```json
["math:add",{"a":2,"b":3},10]
```

Outbound ack packet:

```json
["__ack__",{"ok":true,"total":5},10]
```

## **13.2 Return Value**

Because `respond(reply)` returns `_sendAck(...)`, it returns the boolean from `rawSend(...)`.

```js
const ok = respond({ ok: true });
```

| Return  | Meaning                                                   |
| ------- | --------------------------------------------------------- |
| `true`  | Ack was accepted by `conn.send()` immediately.            |
| `false` | Ack was buffered or buffer overflow protection triggered. |

---

# **14. Reserved Inbound Event With Ack**

Reserved inbound events use a similar ack path.

If a reserved inbound event includes an ack ID:

```json
["rtc:join",{"room":"call-1"},12]
```

`EventSocket` creates:

```js
const ack = (reply) => this._sendAck(ackId, reply);
```

and calls:

```js
this._onReserved(event, data, ack);
```

Example:

```js
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['rtc:join']),
  onReserved(event, data, ack) {
    if (event === 'rtc:join' && ack) {
      ack({
        ok: true,
        room: data.room
      });
    }
  }
});
```

Reply packet:

```json
["__ack__",{"ok":true,"room":"call-1"},12]
```

---

# **15. Reserved Inbound Event Without Ack**

If a reserved event has no ack ID:

```json
["rtc:join",{"room":"call-1"}]
```

the third argument passed to `onReserved` is:

```js
null
```

Example:

```js
onReserved(event, data, ack) {
  if (ack) {
    ack({ ok: true });
  }
}
```

In this case no ack is sent because `ack` is `null`.

---

# **16. Ack ID Type Handling**

`EventSocket` does not enforce that `ackId` is a number.

It accepts any value that is not `null` or `undefined`.

```js
const ackId = packet.length >= 3 ? packet[2] : null;
```

Then checks:

```js
ackId != null
```

This means these are considered ack IDs:

```js
0
1
"abc"
false
{}
[]
```

## **Practical Risk**

Because `_ackCallbacks` is a `Map`, key type matters.

A callback stored under numeric key `1` will not match string key `"1"`.

```txt
Map key 1 !== Map key "1"
```

## **Best Practice**

Use numeric ack IDs consistently.

The server-generated `_ackCounter` produces numeric IDs.

---

# **17. Ack Counter Behavior**

The server ack counter starts at `1`.

```js
this._ackCounter = 1;
```

Each callback-backed outbound event increments it:

```js
ackId = this._ackCounter++;
```

## **Sequence Example**

```js
socket.emit('a', {}, () => {});
socket.emit('b', {}, () => {});
socket.emit('c', {}, () => {});
```

Generated packets:

```json
["a",{},1]
["b",{},2]
["c",{},3]
```

Internal state after these sends:

```txt
_ackCounter = 4
_ackCallbacks = Map {
  1 => callbackA,
  2 => callbackB,
  3 => callbackC
}
```

---

# **18. Ack Callback Lifecycle**

```txt
socket.emit(event, data, callback)
        │
        ▼
typeof callback === 'function'?
        │
        ├── no
        │     └── send [event, data, null]
        │
        └── yes
              │
              ▼
        ackId = _ackCounter++
              │
              ▼
        _ackCallbacks.set(ackId, callback)
              │
              ▼
        send [event, data, ackId]
              │
              ▼
        receive ["__ack__", payload, ackId]
              │
              ▼
        cb = _ackCallbacks.get(ackId)
              │
              ▼
        _ackCallbacks.delete(ackId)
              │
              ▼
        cb(payload)
```

---

# **19. No Ack Timeout**

The module does not implement a timeout for pending ack callbacks.

There is no code equivalent to:

```js
setTimeout(...)
clearTimeout(...)
```

for ack callbacks.

## **Implication**

If the client never replies:

```js
socket.emit('profile:get', { id: 1 }, callback);
```

then the callback remains in:

```js
socket._ackCallbacks
```

until:

* a matching `__ack__` arrives
* or the entire `EventSocket` object becomes unreachable and is garbage collected

> Warning
> For long-lived sockets with many server-initiated ack callbacks, application or engine code should avoid unbounded callback accumulation.

---

# **20. No Ack Retry**

The module does not retry unanswered ack requests.

If an outbound packet is sent successfully but the client never replies, `EventSocket` does not resend it.

Retry behavior, if needed, belongs to a higher-level application protocol.

---

# **21. No Ack Cancellation API**

The module does not expose a public method such as:

```js
cancelAck(ackId)
clearAcks()
```

The only built-in deletion path is:

```js
this._ackCallbacks.delete(ackId);
```

inside the inbound `__ack__` path.

---

# **22. No Ack Cleanup on Disconnect**

The constructor’s close handler performs room cleanup and emits `disconnect`:

```js
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
```

It does not clear:

```js
this._ackCallbacks
```

## **Operational Impact**

Pending callbacks may remain on a disconnected `EventSocket` object.

The expected cleanup strategy is to release references to disconnected sockets:

```js
const sockets = new Map();

socket.on('disconnect', () => {
  sockets.delete(socket.id);
});
```

---

# **23. Ack and Backpressure**

Ack packets are sent through `rawSend(...)`.

That means ack replies are subject to the same outbound buffer behavior as normal events.

```txt
respond(reply)
    │
    ▼
_sendAck(ackId, reply)
    │
    ▼
rawSend(JSON.stringify(["__ack__", reply, ackId]))
    │
    ├── conn.send(...) true  → sent
    └── conn.send(...) false → queued
```

If the outbound buffer exceeds `_maxBufferBytes`, the socket disconnects with:

```txt
1013 Backpressure overflow
```

---

# **24. Ack and Pause Buffering**

Pause buffering affects inbound packets before parsing.

If the socket is paused and an ack packet arrives:

```json
["__ack__",{"ok":true},1]
```

it is stored in `_pausedQueue` as raw payload.

It is not processed until `resume()`.

```txt
paused = true
receive __ack__
  │
  ▼
_pausedQueue.push(payload)
  │
  ▼
resume()
  │
  ▼
_handlePacket(payload)
  │
  ▼
callback resolved
```

If too many packets arrive while paused, the socket disconnects with:

```txt
1008 Middleware overflow
```

---

# **25. Ack and Reserved Events**

Reserved inbound events receive an `ack` function only when the packet includes an ack ID.

```js
const ack = (ackId != null)
  ? (reply) => this._sendAck(ackId, reply)
  : null;
```

This allows plugin systems such as WebRTC signaling to reply to reserved requests without exposing reserved protocol events to application-level handlers.

---

# **26. Protocol Helper Comparison**

`src/ws/skins/events/protocol.js` provides helper functions:

```js
pack(event, data, ackId)
unpack(raw)
unpacked(raw)
```

Its `pack(...)` behavior is:

```js
if (ackId === undefined || ackId === null) {
  return JSON.stringify([event, data]);
}
return JSON.stringify([event, data, ackId]);
```

So `pack('x', 1, null)` returns:

```json
["x",1]
```

But `EventSocket._wireEmit('x', 1)` sends:

```json
["x",1,null]
```

> Code-level distinction
> `EventSocket` does not call `pack()` from `protocol.js`. Its direct `_wireEmit()` implementation always includes the ack slot.

---

# **27. Browser Client Compatibility Warning**

The uploaded `RawSocketClient.js` handles incoming `__ack__` packets differently from `EventSocket`.

Client-side ack handler:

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

This expects:

```json
["__ack__",ackId,response]
```

because it looks up the callback using `data` and passes `ackId` to the callback.

`EventSocket` sends:

```json
["__ack__",response,ackId]
```

because `_sendAck()` builds:

```js
[ACK_EVENT, payload, ackId]
```

> Compatibility warning
> As shown, `EventSocket` and `RawSocketClient` use opposite positions for ack payload and ack ID in `__ack__` packets. They must be aligned before relying on client/server acknowledgement callbacks together.

---

# **28. Recommended Ack Shape for `EventSocket`**

When interacting directly with `EventSocket`, use this shape:

## **Client replies to server event**

```json
["__ack__",{"ok":true},1]
```

## **Server replies to client event**

```json
["__ack__",{"ok":true},42]
```

That is:

```txt
["__ack__", payload, ackId]
```

---

# **29. Practical Recipe — Server Handles Client Ack Request**

```js
socket.on('user:update', (data, respond) => {
  if (typeof respond !== 'function') {
    return;
  }

  if (!data || typeof data.name !== 'string') {
    respond({
      ok: false,
      code: 'BAD_PAYLOAD'
    });
    return;
  }

  respond({
    ok: true,
    user: {
      name: data.name
    }
  });
});
```

Client packet expected by `EventSocket`:

```json
["user:update",{"name":"Ada"},100]
```

Server ack:

```json
["__ack__",{"ok":true,"user":{"name":"Ada"}},100]
```

---

# **30. Practical Recipe — Server Sends Event and Waits for Client Ack**

```js
const ok = socket.emit('client:confirm', {
  action: 'refresh-cache'
}, (reply) => {
  if (!reply || reply.ok !== true) {
    return;
  }

  console.log('client confirmed refresh-cache');
});

if (ok === false) {
  console.log('packet buffered because the connection is under pressure');
}
```

Expected client ack packet:

```json
["__ack__",{"ok":true},1]
```

---

# **31. Practical Recipe — Reserved Event Ack**

```js
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:ping']),
  onReserved(event, data, ack) {
    if (event === 'system:ping' && ack) {
      ack({
        ok: true,
        now: Date.now()
      });
    }
  }
});
```

Inbound:

```json
["system:ping",null,9]
```

Outbound:

```json
["__ack__",{"ok":true,"now":1710000000000},9]
```

---

# **32. Ack System Limitations**

| Capability                                | Implemented? | Notes                               |
| ----------------------------------------- | -----------: | ----------------------------------- |
| Server-sent event with callback           |            ✅ | `emit(event, data, callback)`       |
| System event with callback                |            ✅ | `systemEmit(event, data, callback)` |
| Client-sent event with `respond` function |            ✅ | Inbound `[event, data, ackId]`      |
| Reserved event ack callback               |            ✅ | `onReserved(event, data, ack)`      |
| Ack timeout                               |            ❌ | Not implemented.                    |
| Ack retry                                 |            ❌ | Not implemented.                    |
| Ack cancellation                          |            ❌ | Not implemented.                    |
| Ack cleanup on disconnect                 |            ❌ | Not implemented.                    |
| Ack ID type validation                    |            ❌ | Any non-nullish value is accepted.  |
| Ack payload validation                    |            ❌ | Payload passed through as-is.       |
| Ack error event on callback throw         |            ❌ | Callback errors are swallowed.      |

---

# **33. Ack Troubleshooting Matrix**

| Symptom                                                     | Likely Cause                                                      | How to Confirm                                                       | Fix                                                       |
| ----------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------- |
| Server callback never fires                                 | Client did not send `__ack__`.                                    | Log inbound packets before `_handlePacket()`.                        | Client must send `["__ack__", payload, ackId]`.           |
| Server callback never fires even though client sent ack     | Ack ID type mismatch, such as `"1"` vs `1`.                       | Inspect `_ackCallbacks` keys and inbound packet slot 2.              | Use numeric ack IDs consistently.                         |
| Server callback receives unexpected value                   | Client placed payload in wrong slot.                              | Inspect `__ack__` packet shape.                                      | Use `["__ack__", payload, ackId]`.                        |
| Client callback never fires with uploaded `RawSocketClient` | Client/server ack slot mismatch.                                  | Compare `EventSocket._sendAck()` with `RawSocketClient` ack handler. | Align one side’s ack packet interpretation.               |
| Ack callback throws but no error appears                    | Callback errors are swallowed.                                    | Wrap callback body in own `try/catch` or log inside callback.        | Handle callback errors in userland.                       |
| Memory grows over time                                      | Pending callbacks never receive replies.                          | Inspect `_ackCallbacks.size` in diagnostics.                         | Avoid unbounded ack usage; release sockets on disconnect. |
| Ack reply is delayed                                        | Socket is paused or outbound is backpressured.                    | Check `socket.paused` and send return values.                        | Resume after middleware; monitor backpressure.            |
| Reserved event does not reply                               | Reserved packet had no ack ID or `onReserved` did not call `ack`. | Log `(event, data, ack)` in `onReserved`.                            | Send reserved request with ack ID and call `ack(reply)`.  |

---

# **34. Security and Safety Notes**

| Concern               | Behavior                | Recommendation                                   |
| --------------------- | ----------------------- | ------------------------------------------------ |
| Ack payload schema    | Not validated.          | Validate `data` and ack replies in handlers.     |
| Ack ID type           | Not validated.          | Use numeric IDs only.                            |
| Callback accumulation | No timeout or cleanup.  | Avoid unlimited outstanding ack callbacks.       |
| Callback errors       | Swallowed.              | Catch/log inside callbacks.                      |
| Malformed ack packets | Silently ignored.       | Add higher-level diagnostics if needed.          |
| Reserved ack handlers | Errors swallowed.       | Report plugin errors internally.                 |
| Backpressure          | Ack packets may buffer. | Treat `false` return values as pressure signals. |

---

# **35. Chapter 8 Key Takeaways**

* `EventSocket` uses `__ack__` as its internal acknowledgement event.
* Server-generated ack IDs start at `1`.
* `emit(event, data, callback)` stores the callback and sends `[event, data, ackId]`.
* Without a callback, direct `emit()` sends `[event, data, null]`.
* Client-sent `[event, data, ackId]` gives the server handler a `respond(reply)` function.
* `respond(reply)` sends `["__ack__", reply, ackId]`.
* Incoming `["__ack__", data, ackId]` resolves a stored server callback with `data`.
* Ack callbacks are deleted before invocation.
* Ack callback errors are swallowed.
* There are no ack timeouts, retries, cancellation APIs, or disconnect cleanup for pending callbacks.
* The uploaded `RawSocketClient` ack shape differs from `EventSocket`; align the protocol before relying on browser/server ack callbacks together.

---

Reply: “Begin Chapter 9” to continue.
