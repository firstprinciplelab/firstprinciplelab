# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 9 — Reserved Event Plumbing**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/engine/RealtimeIO.js`, and `src/ws/signaling/webrtc.js`.  

# **1. Chapter Summary**

`EventSocket` includes reserved-event plumbing so higher-level RawNode WebSocket systems can protect internal protocol events from normal application traffic.

Reserved-event handling has two sides:

1. **Reserved inbound events**
   Client-sent events can be intercepted before application handlers receive them.

2. **Reserved outbound events**
   Application code can be blocked from directly emitting protocol-controlled server-to-client events.

This is used by `RealtimeIO` and plugins such as `WebRTCSignalingHub` to reserve events like:

```js
'rtc:join'
'rtc:leave'
'rtc:offer'
'rtc:answer'
'rtc:ice'
'rtc:joined'
'rtc:peers'
'rtc:error'
```

The event socket itself does not know WebRTC semantics. It only provides the reserved-event routing and blocking mechanism.

---

# **2. Reserved Event State**

The constructor initializes four reserved-event fields:

```js
this._reservedInbound = options.reservedInbound || new Set();
this._reservedOutbound = options.reservedOutbound || new Set();
this._onReserved = typeof options.onReserved === 'function' ? options.onReserved : null;
this._allowReservedOutbound = options.allowReservedOutbound === true;
```

| Field                    | Type            | Purpose                                                                         | Public API? |
| ------------------------ | --------------- | ------------------------------------------------------------------------------- | ----------: |
| `_reservedInbound`       | `Set`-like      | Events intercepted before normal local dispatch.                                |           ❌ |
| `_reservedOutbound`      | `Set`-like      | Events blocked from application-level `emit()`.                                 |           ❌ |
| `_onReserved`            | function | null | Dispatcher called for reserved inbound events.                                  |           ❌ |
| `_allowReservedOutbound` | boolean         | Allows app-level `emit()` to send reserved outbound events when exactly `true`. |           ❌ |

> Warning
> These fields are internal implementation details. Configure them through constructor options or through higher-level systems such as `RealtimeIO`.

---

# **3. Why Reserved Events Exist**

Reserved events protect protocol-level traffic.

Without reserved-event protection, application code could accidentally emit or intercept events intended for:

* WebRTC signaling
* namespace/session control
* plugin protocols
* future system-level control events
* engine-managed acknowledgements

Reserved events create a boundary:

```txt
Application events
  ├── chat:message
  ├── user:update
  └── notification:new

System/plugin events
  ├── rtc:join
  ├── rtc:offer
  ├── rtc:joined
  └── rtc:error
```

`EventSocket` enforces part of that boundary.

---

# **4. Reserved Inbound Flow**

Reserved inbound events are detected inside `_handlePacket(payload)` after JSON parsing.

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

## **4.1 Flow Diagram**

```txt
Client sends packet
        │
        ▼
["rtc:join", data, ackId]
        │
        ▼
_handlePacket(payload)
        │
        ▼
_reservedInbound.has("rtc:join")?
        │
        ├── no
        │     └── normal super.emit(event, data[, respond])
        │
        └── yes
              │
              ▼
        _onReserved(event, data, ack)
              │
              ▼
        return without normal app dispatch
```

## **4.2 Key Behavior**

When an inbound event is reserved and `_onReserved` exists:

* the event is **not** emitted to normal application listeners
* `onReserved(event, data, ack)` is called
* an `ack` function is provided only when the packet includes an ack ID
* errors thrown by `_onReserved` are swallowed
* packet handling returns immediately

---

# **5. Reserved Inbound With Ack**

Inbound packet:

```json
["rtc:join",{"room":"call-1"},7]
```

`EventSocket` creates:

```js
const ack = (reply) => this._sendAck(7, reply);
```

Then calls:

```js
this._onReserved('rtc:join', { room: 'call-1' }, ack);
```

If the reserved dispatcher calls:

```js
ack({
  ok: true,
  room: 'call-1'
});
```

`EventSocket` sends:

```json
["__ack__",{"ok":true,"room":"call-1"},7]
```

---

# **6. Reserved Inbound Without Ack**

Inbound packet:

```json
["rtc:join",{"room":"call-1"}]
```

`EventSocket` calls:

```js
this._onReserved('rtc:join', { room: 'call-1' }, null);
```

Because there is no ack ID, there is no reply function.

Reserved handlers should guard:

```js
if (typeof ack === 'function') {
  ack({ ok: true });
}
```

---

# **7. Reserved Inbound Requires `onReserved`**

A reserved inbound event is intercepted only when both conditions are true:

```js
this._reservedInbound.has(event)
this._onReserved
```

If the event is in `_reservedInbound` but `_onReserved` is `null`, the reserved branch is skipped and the event continues to normal application dispatch.

```txt
reservedInbound has event
_onReserved is null
        │
        ▼
normal inbound event path
```

> Note
> To actually reserve inbound events, pass both `reservedInbound` and `onReserved`.

---

# **8. Reserved Inbound Error Handling**

Errors thrown by `_onReserved` are swallowed:

```js
try {
  this._onReserved(event, data, ack);
} catch (_) {}
```

| Behavior                                    | Confirmed |
| ------------------------------------------- | --------: |
| Error is caught                             |         ✅ |
| Error is rethrown                           |         ❌ |
| Local `error` event is emitted              |         ❌ |
| Ack error is sent automatically             |         ❌ |
| Packet continues to app handler after error |         ❌ |

> Warning
> Reserved-event handlers should handle their own diagnostics. If a plugin fails silently, `EventSocket` will not report that failure.

---

# **9. Reserved Outbound Flow**

Application-level `emit()` blocks reserved outbound events.

```js
emit(event, data, callback) {
  if (this._reservedOutbound.has(event) && !this._allowReservedOutbound) {
    throw new Error(`Event "${event}" is reserved and cannot be emitted directly.`);
  }

  return this._wireEmit(event, data, callback);
}
```

## **9.1 Flow Diagram**

```txt
socket.emit(event, data)
        │
        ▼
_reservedOutbound.has(event)?
        │
        ├── no
        │     └── _wireEmit(event, data, callback)
        │
        └── yes
              │
              ▼
        _allowReservedOutbound === true?
              │
              ├── yes → _wireEmit(event, data, callback)
              └── no  → throw Error
```

## **9.2 Exact Error**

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

---

# **10. `systemEmit()` Bypasses Reserved Outbound Blocking**

System/plugin code can send reserved outbound events with:

```js
socket.systemEmit(event, data, callback);
```

Implementation:

```js
systemEmit(event, data, callback) {
  return this._wireEmit(event, data, callback, { allowReserved: true });
}
```

The bypass works because `systemEmit()` does not call `emit()`. It calls `_wireEmit()` directly.

> Note
> `_wireEmit()` accepts a `meta` argument but does not read it in the current implementation. The reserved-event bypass comes from skipping the `emit()` reserved check.

---

# **11. `allowReservedOutbound`**

`allowReservedOutbound` is a constructor option:

```js
{
  allowReservedOutbound: true
}
```

Initialization:

```js
this._allowReservedOutbound = options.allowReservedOutbound === true;
```

Only exact boolean `true` enables direct application-level reserved emits.

| Value       | Allows Reserved `emit()`? |
| ----------- | ------------------------: |
| `true`      |                         ✅ |
| `false`     |                         ❌ |
| `'true'`    |                         ❌ |
| `1`         |                         ❌ |
| `undefined` |                         ❌ |

## **11.1 Example**

```js
const socket = new EventSocket(conn, rooms, {
  reservedOutbound: new Set(['system:ready']),
  allowReservedOutbound: true
});

socket.emit('system:ready', {
  ok: true
});
```

This succeeds because `_allowReservedOutbound === true`.

## **11.2 Recommended Default**

Keep the default:

```js
allowReservedOutbound: false
```

Then use:

```js
socket.systemEmit('system:ready', payload);
```

for trusted engine/plugin sends.

---

# **12. Reserved Event Sets Must Be Set-Like**

`EventSocket` calls `.has(event)` on both reserved sets:

```js
this._reservedInbound.has(event)
this._reservedOutbound.has(event)
```

So these are valid:

```js
reservedInbound: new Set(['rtc:join'])
reservedOutbound: new Set(['rtc:joined'])
```

These are unsafe:

```js
reservedInbound: ['rtc:join']
reservedOutbound: ['rtc:joined']
```

Arrays do not implement `.has()`.

> Warning
> The constructor does not normalize arrays to sets. Pass `Set` instances or compatible objects with `.has(event)`.

---

# **13. Reference Semantics**

The reserved sets are stored by reference:

```js
this._reservedInbound = options.reservedInbound || new Set();
this._reservedOutbound = options.reservedOutbound || new Set();
```

That means mutating the original set after construction changes socket behavior.

```js
const reservedOutbound = new Set(['rtc:joined']);

const socket = new EventSocket(conn, rooms, {
  reservedOutbound
});

reservedOutbound.add('rtc:error');

socket.emit('rtc:error', {});
// throws because the same Set object is referenced
```

This is useful for engine-level dynamic event reservation, but application code should treat reserved sets as internal policy objects.

---

# **14. How `RealtimeIO` Uses Reserved Events**

`RealtimeIO` owns global reserved sets:

```js
this._reservedInbound = new Set();
this._reservedOutbound = new Set();
```

It exposes:

```js
reserveEvents(events, { inbound = true, outbound = true } = {})
```

Implementation:

```js
reserveEvents(events, { inbound = true, outbound = true } = {}) {
  const arr = Array.isArray(events) ? events : [events];

  for (const e of arr) {
    if (typeof e !== 'string') continue;
    if (inbound) this._reservedInbound.add(e);
    if (outbound) this._reservedOutbound.add(e);
  }

  return this;
}
```

Then `RealtimeIO` passes those sets into every new `EventSocket`:

```js
const socket = new EventSocket(coreConn, nsp.rooms, {
  paused: true,
  reservedInbound: this._reservedInbound,
  reservedOutbound: this._reservedOutbound,
  onReserved: (event, data, ack) =>
    this._dispatchReserved(nsp, socket, event, data, ack)
});
```

This means all sockets created by that `RealtimeIO` instance share the same reserved-event policy. 

---

# **15. `RealtimeIO` Reserved Dispatch**

`RealtimeIO` dispatches reserved events to plugins:

```js
_dispatchReserved(nsp, socket, event, data, ack) {
  for (const p of this._plugins) {
    if (typeof p.onReserved === 'function') {
      try {
        const handled = p.onReserved({ nsp, socket, event, data, ack });
        if (handled === true) return true;
      } catch (_) {}
    }
  }

  if (typeof ack === 'function') {
    try {
      ack({ ok: false, code: 'UNHANDLED_RESERVED_EVENT', event });
    } catch (_) {}
  }

  return false;
}
```

## **15.1 Dispatch Contract**

A plugin can handle a reserved event by returning:

```js
true
```

If no plugin handles the event and an ack function exists, `RealtimeIO` replies:

```js
{
  ok: false,
  code: 'UNHANDLED_RESERVED_EVENT',
  event
}
```

This default ack behavior belongs to `RealtimeIO`, not `EventSocket`.

---

# **16. WebRTC Signaling Reservation**

`WebRTCSignalingHub` reserves all `RTC_EVENTS` during plugin registration:

```js
register(io) {
  this.io = io;

  io.reserveEvents(Object.values(RTC_EVENTS), {
    inbound: true,
    outbound: true
  });

  return this;
}
```

`RTC_EVENTS` is defined as:

```js
export const RTC_EVENTS = Object.freeze({
  JOIN: 'rtc:join',
  LEAVE: 'rtc:leave',

  OFFER: 'rtc:offer',
  ANSWER: 'rtc:answer',
  ICE: 'rtc:ice',

  BYE: 'rtc:bye',
  RENEGOTIATE: 'rtc:renegotiate',

  JOINED: 'rtc:joined',
  PEERS: 'rtc:peers',
  PEER_JOINED: 'rtc:peer-joined',
  PEER_LEFT: 'rtc:peer-left',
  ERROR: 'rtc:error'
});
```

So WebRTC signaling events are protected from normal app-level emit/handler flow when the plugin is installed through `RealtimeIO`.

---

# **17. WebRTC Reserved Inbound Handling**

`WebRTCSignalingHub` handles reserved inbound events through:

```js
onReserved({ nsp, socket, event, data, ack }) {
  if (!this.options.enabled) return false;

  switch (event) {
    case RTC_EVENTS.JOIN:
      this._join(nsp, socket, data, ack);
      return true;

    case RTC_EVENTS.LEAVE:
      this._leave(nsp, socket, data, ack);
      return true;

    case RTC_EVENTS.OFFER:
    case RTC_EVENTS.ANSWER:
    case RTC_EVENTS.ICE:
    case RTC_EVENTS.BYE:
    case RTC_EVENTS.RENEGOTIATE:
      this._routeSignal(nsp, socket, event, data, ack);
      return true;

    default:
      return false;
  }
}
```

`EventSocket` only routes the reserved event to `onReserved`. The WebRTC plugin decides what `rtc:join`, `rtc:offer`, `rtc:answer`, and `rtc:ice` mean.

---

# **18. Reserved Outbound in WebRTC Signaling**

Because WebRTC outbound events are reserved, application code is blocked from direct sends like:

```js
socket.emit('rtc:joined', payload);
```

The plugin uses:

```js
socket.systemEmit(RTC_EVENTS.JOINED, joinedPayload);
socket.systemEmit(RTC_EVENTS.PEERS, { room, peers, topology: this.options.topology });
```

This is the intended system path.

```txt
Application code
  └── socket.emit("rtc:joined") → throws

System/plugin code
  └── socket.systemEmit("rtc:joined") → sends
```

---

# **19. Reserved Event Dispatch Matrix**

| Packet / Call                                    | Reserved Set                                | Dispatcher                        | Result                             |
| ------------------------------------------------ | ------------------------------------------- | --------------------------------- | ---------------------------------- |
| Client sends `[event, data]`                     | not in `_reservedInbound`                   | normal local event                | `super.emit(event, data)`          |
| Client sends `[event, data, ackId]`              | not in `_reservedInbound`                   | normal local event with responder | `super.emit(event, data, respond)` |
| Client sends reserved `[event, data]`            | in `_reservedInbound`, `_onReserved` exists | reserved dispatcher               | `_onReserved(event, data, null)`   |
| Client sends reserved `[event, data, ackId]`     | in `_reservedInbound`, `_onReserved` exists | reserved dispatcher               | `_onReserved(event, data, ack)`    |
| App calls `socket.emit(reserved, data)`          | in `_reservedOutbound`, allow is false      | app-level outbound check          | throws                             |
| App calls `socket.emit(reserved, data)`          | in `_reservedOutbound`, allow is true       | wire emit                         | sends                              |
| Plugin calls `socket.systemEmit(reserved, data)` | any                                         | system emit                       | sends                              |
| App calls `socket.to(room).emit(reserved, data)` | not checked                                 | room broadcast                    | sends                              |
| App calls `socket.rawSend(packet)`               | not checked                                 | raw send                          | sends/buffers                      |

---

# **20. Important Boundary: `to(room).emit()` Does Not Enforce Reserved Outbound**

Reserved outbound protection exists in `EventSocket.emit()`.

It is not applied to the room broadcast object returned by `to(room)`:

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

So this does not go through the reserved outbound check:

```js
socket.to('lobby').emit('rtc:joined', payload);
```

> Warning
> Reserved outbound blocking is not universal. It protects direct `socket.emit(...)`, not `to(room).emit(...)` or `rawSend(...)`.

---

# **21. Important Boundary: Reserved Inbound Requires `_onReserved`**

This branch only runs when `_onReserved` exists:

```js
if (this._reservedInbound.has(event) && this._onReserved) {
  // reserved dispatch
}
```

If a socket is constructed with reserved inbound events but no `onReserved`, reserved inbound events become normal application events.

```js
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:event'])
  // no onReserved
});

socket.on('system:event', (data) => {
  // This can still run.
});
```

> Tip
> When reserving inbound events manually, always provide `onReserved`.

---

# **22. Reserved Events and Ack Behavior**

Reserved inbound ack behavior is built into `EventSocket`.

Client sends:

```json
["rtc:join",{"room":"call-1"},9]
```

Reserved dispatcher receives:

```js
(event, data, ack)
```

where:

```js
ack(reply)
```

sends:

```json
["__ack__",reply,9]
```

If no ack ID is present, `ack` is `null`.

---

# **23. Reserved Event Error Strategy**

`EventSocket`, `RealtimeIO`, and `WebRTCSignalingHub` all use defensive `try/catch` patterns around plugin-like flows.

Confirmed in `EventSocket`:

```js
try {
  this._onReserved(event, data, ack);
} catch (_) {}
```

Confirmed in `RealtimeIO` reserved dispatch:

```js
try {
  const handled = p.onReserved({ nsp, socket, event, data, ack });
  if (handled === true) return true;
} catch (_) {}
```

## **Operational Meaning**

Reserved protocol errors are not automatically surfaced.

Recommended pattern:

```js
onReserved(event, data, ack) {
  try {
    // protocol work
  } catch (err) {
    if (ack) {
      ack({
        ok: false,
        code: 'RESERVED_HANDLER_ERROR'
      });
    }

    // log through your application observability system
  }
}
```

---

# **24. Reserved Event Security Notes**

Reserved-event plumbing helps protect internal protocol channels, but it is not full authentication or authorization.

| Concern                                              |    Implemented in `EventSocket`? | Notes                                             |
| ---------------------------------------------------- | -------------------------------: | ------------------------------------------------- |
| Block direct app emit of reserved outbound events    |                                ✅ | `emit()` throws unless allowed.                   |
| Route reserved inbound events away from app handlers | ✅ only when `_onReserved` exists | Reserved branch returns before `super.emit`.      |
| Validate event payload schema                        |                                ❌ | `data` is passed through.                         |
| Authenticate client                                  |                                ❌ | Belongs to middleware/engine layer.               |
| Authorize reserved event per socket                  |                                ❌ | Plugin/engine responsibility.                     |
| Block reserved room broadcast                        |                                ❌ | `to(room).emit()` does not check reserved events. |
| Block raw reserved packet send                       |                                ❌ | `rawSend()` sends raw content.                    |
| Report reserved handler errors                       |                                ❌ | Errors are swallowed unless handler reports.      |

---

# **25. Reserved Event Naming Guidance**

The code does not enforce naming rules, but the reserved sets are string-based in `RealtimeIO.reserveEvents(...)`.

Practical convention:

```txt
rtc:*       WebRTC signaling
system:*    Internal system events
__name__    Internal protocol sentinel events
```

Confirmed internal sentinel event:

```txt
__ack__
```

Confirmed WebRTC reserved events include:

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

---

# **26. Practical Recipe — Manual Reserved Event Dispatch**

```js
const reservedInbound = new Set([
  'system:ping'
]);

const reservedOutbound = new Set([
  'system:pong'
]);

const socket = new EventSocket(conn, rooms, {
  reservedInbound,
  reservedOutbound,

  onReserved(event, data, ack) {
    if (event === 'system:ping') {
      socket.systemEmit('system:pong', {
        now: Date.now()
      });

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
  }
});
```

Application code is blocked from:

```js
socket.emit('system:pong', {});
```

but system code can send:

```js
socket.systemEmit('system:pong', {});
```

---

# **27. Practical Recipe — Reserved Inbound With Validation**

```js
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:join-room']),

  onReserved(event, data, ack) {
    if (event !== 'system:join-room') return;

    if (!data || typeof data.room !== 'string') {
      if (ack) {
        ack({
          ok: false,
          code: 'BAD_PAYLOAD',
          message: 'room must be a string'
        });
      }
      return;
    }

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

This keeps schema validation in the reserved handler, which is where the module expects protocol-specific logic to live.

---

# **28. Practical Recipe — Prevent Application Emission of Plugin Events**

```js
const RTC_OUTBOUND = new Set([
  'rtc:joined',
  'rtc:peers',
  'rtc:peer-joined',
  'rtc:peer-left',
  'rtc:error'
]);

const socket = new EventSocket(conn, rooms, {
  reservedOutbound: RTC_OUTBOUND
});

function applicationHandler() {
  socket.emit('rtc:joined', {});
}
```

Result:

```txt
Event "rtc:joined" is reserved and cannot be emitted directly.
```

Correct trusted path:

```js
function pluginHandler() {
  socket.systemEmit('rtc:joined', {
    ok: true
  });
}
```

---

# **29. Practical Recipe — Dynamic Reservation Through Shared Set**

Because the set is stored by reference:

```js
const reservedOutbound = new Set();

const socket = new EventSocket(conn, rooms, {
  reservedOutbound
});

reservedOutbound.add('system:shutdown');

socket.emit('system:shutdown', {});
// throws
```

This pattern is useful when the engine owns the reserved set and plugins register later.

---

# **30. Troubleshooting Reserved Events**

| Symptom                                                          | Likely Cause                                                | How to Confirm                               | Fix                                                         |
| ---------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------- |
| Application handler receives a supposedly reserved inbound event | `onReserved` was not configured.                            | Check constructor options.                   | Pass both `reservedInbound` and `onReserved`.               |
| `socket.emit()` throws reserved-event error                      | Event exists in `_reservedOutbound`.                        | Inspect reserved outbound policy.            | Use `systemEmit()` for system/plugin sends.                 |
| Reserved handler never runs                                      | Event is not in `_reservedInbound`.                         | Log the set contents and inbound event name. | Add the event to `reservedInbound`.                         |
| Reserved handler runs but no ack is sent                         | Inbound packet had no ack ID or handler did not call `ack`. | Log the third packet slot and `typeof ack`.  | Send `[event,data,ackId]` and call `ack(reply)`.            |
| Reserved handler error disappears                                | Errors are swallowed.                                       | Add logging inside handler.                  | Catch/report errors in `onReserved`.                        |
| App can broadcast reserved event to a room                       | `to(room).emit()` does not check reserved outbound.         | Review call path.                            | Restrict room broadcast usage or wrap it in a policy layer. |
| `reservedInbound` array crashes                                  | Arrays do not have `.has()`.                                | Check option type.                           | Use `new Set([...])`.                                       |
| `allowReservedOutbound: 'true'` does not work                    | Only boolean `true` is accepted.                            | Check option value type.                     | Use `allowReservedOutbound: true`.                          |

---

# **31. Reserved Event Design Rules**

Use these rules when extending `EventSocket` through `RealtimeIO` or custom plugins:

1. Reserve protocol events in both directions when application code should not handle or emit them directly.
2. Always provide `onReserved` when reserving inbound events.
3. Use `systemEmit()` for trusted system/plugin outbound packets.
4. Keep application-level `emit()` for business/domain events.
5. Validate reserved event payloads inside the reserved handler.
6. Return structured ack errors for malformed reserved requests.
7. Do not rely on `EventSocket` to surface reserved handler errors.
8. Avoid sending reserved events through `rawSend()` unless implementing a lower-level protocol adapter.

---

# **32. Reserved Event Boundary Summary**

| API / Path                      |    Checks Reserved Inbound? | Checks Reserved Outbound? | Intended Use                         |
| ------------------------------- | --------------------------: | ------------------------: | ------------------------------------ |
| `_handlePacket()`               | ✅ when `_onReserved` exists |                       N/A | Route inbound system events.         |
| `socket.emit()`                 |                         N/A |                         ✅ | Application server-to-client events. |
| `socket.systemEmit()`           |                         N/A |                         ❌ | Trusted system/plugin sends.         |
| `socket.to(room).emit()`        |                         N/A |                         ❌ | Room broadcast.                      |
| `socket.rawSend()`              |                         N/A |                         ❌ | Low-level raw send.                  |
| `RealtimeIO.reserveEvents()`    |             Configures sets |           Configures sets | Engine/plugin policy.                |
| `WebRTCSignalingHub.register()` |         Reserves RTC events |       Reserves RTC events | WebRTC signaling plugin setup.       |

---

# **33. Chapter 9 Key Takeaways**

* `EventSocket` supports reserved inbound and reserved outbound event policies.
* Reserved inbound events are routed to `onReserved(event, data, ack)` before application handlers.
* Reserved inbound routing only works when both the event is reserved and `onReserved` exists.
* Reserved outbound events are blocked from application-level `socket.emit()`.
* The exact reserved outbound error is `Event "<event>" is reserved and cannot be emitted directly.`
* `systemEmit()` bypasses application-level reserved outbound blocking for trusted engine/plugin sends.
* `to(room).emit()` and `rawSend()` do not enforce reserved outbound protection.
* `RealtimeIO` owns shared reserved sets and passes them into `EventSocket`.
* `WebRTCSignalingHub` reserves `RTC_EVENTS` in both directions through `RealtimeIO.reserveEvents(...)`.
* Reserved event plumbing is not authentication, authorization, schema validation, or error reporting; those responsibilities belong to the engine/plugin/application layer.

---

Reply: “Begin Chapter 10” to continue.
