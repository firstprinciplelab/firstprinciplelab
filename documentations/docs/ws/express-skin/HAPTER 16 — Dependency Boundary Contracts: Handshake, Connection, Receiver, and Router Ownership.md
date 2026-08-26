# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 16 — Dependency Boundary Contracts: Handshake, Connection, Receiver, and Router Ownership**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter documents the exact dependency boundaries around `ExpressSkin`. The router module is not a full WebSocket implementation. It is a pre-handshake routing layer that imports `handleUpgrade()` from the core handshake module and `WebSocketConnection` from the core connection module. Its job is to decide whether an incoming HTTP upgrade request belongs to a registered path, run middleware, delegate handshake validation, construct a connection after success, and call the route handler.

> Source availability note
> Some earlier uploaded files have expired from the file-search layer. Re-upload them if you want a fresh line-cited audit. This chapter continues from the local router/core source already available in the workspace.

---

## 2. Dependency Boundary Overview

`ExpressSkin` imports exactly three dependencies:

```js
import { EventEmitter } from 'node:events';
import { handleUpgrade } from '../../core/handshake.js';
import { WebSocketConnection } from '../../core/connection.js';
```

| Dependency            | Module                     | Router role                                              |
| --------------------- | -------------------------- | -------------------------------------------------------- |
| `EventEmitter`        | Node built-in              | Base class only. The router does not emit custom events. |
| `handleUpgrade`       | `../../core/handshake.js`  | Validates and writes the HTTP WebSocket handshake.       |
| `WebSocketConnection` | `../../core/connection.js` | Owns the socket after a successful handshake.            |

The router’s dependency chain is:

```txt
ExpressSkin
  │
  ├─ EventEmitter
  │    └─ inherited methods only; no custom router events emitted
  │
  ├─ handleUpgrade(req, socket, head, options)
  │    └─ HTTP Upgrade validation + 101 response + extension negotiation
  │
  └─ new WebSocketConnection(socket, head, extensions, connectionOptions)
       └─ frame parsing, messages, heartbeat, close, compression, backpressure
```

---

## 3. Router-Owned vs Dependency-Owned Behavior

| Concern                                     |     `ExpressSkin` owns? | Owning dependency                       |
| ------------------------------------------- | ----------------------: | --------------------------------------- |
| HTTP server `upgrade` listener registration |                   ✅ Yes | N/A                                     |
| Exact route matching                        |                   ✅ Yes | N/A                                     |
| Query stripping for route lookup            |                   ✅ Yes | N/A                                     |
| Global middleware storage/execution         |                   ✅ Yes | N/A                                     |
| Route middleware storage/execution          |                   ✅ Yes | N/A                                     |
| Unmatched-route `404`                       |                   ✅ Yes | N/A                                     |
| Middleware failure HTTP response            |                   ✅ Yes | N/A                                     |
| HTTP Upgrade header validation              |                    ❌ No | `handleUpgrade()`                       |
| WebSocket version validation                |                    ❌ No | `handleUpgrade()`                       |
| Origin allowlist enforcement                |        ❌ Forwarded only | `handleUpgrade()`                       |
| `Sec-WebSocket-Accept` generation           |                    ❌ No | `handleUpgrade()`                       |
| `permessage-deflate` negotiation            |        ❌ Forwarded only | `handleUpgrade()`                       |
| Frame parsing                               |                    ❌ No | `WebSocketConnection` + `FrameReceiver` |
| Client masking validation                   |                    ❌ No | `FrameReceiver`                         |
| Fragmentation handling                      |                    ❌ No | `WebSocketConnection`                   |
| RSV1 compression handling                   |                    ❌ No | `WebSocketConnection`                   |
| Heartbeat ping/pong                         |                    ❌ No | `WebSocketConnection`                   |
| Outbound backpressure                       | ❌ Option forwarded only | `WebSocketConnection`                   |
| Close frame lifecycle                       |                    ❌ No | `WebSocketConnection`                   |
| JSON event protocol                         |                    ❌ No | Event/realtime modules                  |

---

## 4. Handshake Delegation Contract

After route matching and middleware success, the router calls:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
if (extensions === null) return;
```

### Router contract

| Contract point               | Behavior                                |
| ---------------------------- | --------------------------------------- |
| Called after middleware      | ✅ Yes                                   |
| Receives original `req`      | ✅ Yes                                   |
| Receives original `socket`   | ✅ Yes                                   |
| Receives original `head`     | ✅ Yes                                   |
| Receives full `this.options` | ✅ Yes                                   |
| Returns `null` on failure    | Router stops                            |
| Returns string on success    | Router constructs `WebSocketConnection` |

The router does not inspect the returned extension string except to compare it to `null`.

---

## 5. What `handleUpgrade()` Validates

The handshake dependency validates the HTTP upgrade request. The router does not duplicate these checks.

| Validation               | Handshake behavior                                                   |
| ------------------------ | -------------------------------------------------------------------- |
| Socket readable/writable | Destroys socket and returns `null` if not readable/writable.         |
| HTTP method              | Requires `GET`.                                                      |
| `Upgrade` header         | Requires `websocket`.                                                |
| `Connection` header      | Requires value including `upgrade`.                                  |
| `Sec-WebSocket-Key`      | Required.                                                            |
| `Sec-WebSocket-Version`  | Must equal strict version `13`.                                      |
| Origin allowlist         | Enforced when `options.allowedOrigins` is truthy.                    |
| Compression request      | Checks `Sec-WebSocket-Extensions` when `options.compress` is truthy. |

### Handshake failure responses

| Failure                                                | Response owner    | Response                                                         |
| ------------------------------------------------------ | ----------------- | ---------------------------------------------------------------- |
| Invalid method/header/key                              | `handleUpgrade()` | `HTTP/1.1 400 Bad Request`                                       |
| Wrong WebSocket version                                | `handleUpgrade()` | `HTTP/1.1 426 Upgrade Required` plus `Sec-WebSocket-Version: 13` |
| Disallowed/missing origin when allowlist is configured | `handleUpgrade()` | `HTTP/1.1 403 Forbidden`                                         |
| Unmatched route                                        | `ExpressSkin`     | `HTTP/1.1 404 Not Found`                                         |
| Middleware rejection                                   | `ExpressSkin`     | `HTTP/1.1 <status> <message>`                                    |

---

## 6. `allowedOrigins` Boundary

`ExpressSkin` stores and forwards `allowedOrigins`:

```js
this.options = {
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
};
```

Then:

```js
handleUpgrade(req, socket, head, this.options);
```

### What the router does

| Behavior                                   |          Router |
| ------------------------------------------ | --------------: |
| Stores `allowedOrigins`                    |           ✅ Yes |
| Forwards it to handshake                   |           ✅ Yes |
| Reads `req.headers.origin`                 |            ❌ No |
| Compares origin strings                    |            ❌ No |
| Writes `403 Forbidden` for origin mismatch | ❌ No, delegated |

### What the handshake does

When `options.allowedOrigins` is truthy, the handshake checks:

```js
if (!origin || !options.allowedOrigins.includes(origin)) {
  abortHandshake(socket, 403, 'Forbidden');
  return null;
}
```

### Operational rule

Use `allowedOrigins` as a handshake policy input, not as user authentication.

```js
const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com']
});
```

---

## 7. `compress` Boundary

`ExpressSkin` stores and forwards `compress`:

```js
compress: options.compress || false
```

The handshake dependency checks whether the client requested `permessage-deflate`:

```js
if (options.compress && headers['sec-websocket-extensions']) {
  if (headers['sec-websocket-extensions'].includes('permessage-deflate')) {
    negotiatedExtensions = 'permessage-deflate';
    responseHeaders.push(`Sec-WebSocket-Extensions: ${negotiatedExtensions}`);
  }
}
```

### Router behavior

| Compression concern               | Router |
| --------------------------------- | -----: |
| Stores `compress` option          |  ✅ Yes |
| Forwards `compress` to handshake  |  ✅ Yes |
| Reads extension request header    |   ❌ No |
| Writes `Sec-WebSocket-Extensions` |   ❌ No |
| Compresses outbound messages      |   ❌ No |
| Decompresses inbound messages     |   ❌ No |

### Connection behavior

The connection receives the negotiated extension string:

```js
new WebSocketConnection(socket, head, extensions, ...)
```

Then connection state is derived from:

```js
this.isCompressed = extensions.includes('permessage-deflate');
```

### Important limitation

The visible handshake code accepts default `permessage-deflate` negotiation. It does not expose advanced RFC 7692 tuning such as explicit context-takeover policies in this router module.

---

## 8. Successful Handshake Boundary

When `handleUpgrade()` succeeds, it writes the `101 Switching Protocols` response and returns a string:

```js
return negotiatedExtensions;
```

Possible return values visible from the handshake behavior:

| Return value           | Meaning to router                                             |
| ---------------------- | ------------------------------------------------------------- |
| `''`                   | Handshake succeeded with no negotiated extension.             |
| `'permessage-deflate'` | Handshake succeeded and compression extension was negotiated. |
| `null`                 | Handshake failed; router stops.                               |

The router does not parse extension parameters. It passes the string directly into `WebSocketConnection`.

---

## 9. Connection Construction Contract

The router constructs the connection exactly after a non-`null` handshake result:

```js
const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

### Constructor arguments

| Argument                | Source                               | Meaning                                |
| ----------------------- | ------------------------------------ | -------------------------------------- |
| `socket`                | Node upgrade event                   | Raw socket after successful handshake. |
| `head`                  | Node upgrade event                   | Any extra bytes already read by Node.  |
| `extensions`            | `handleUpgrade()` return value       | Negotiated extension string.           |
| `heartbeatIntervalMs`   | `this.options.heartbeatIntervalMs`   | Forwarded connection heartbeat option. |
| `outgoingHighWaterMark` | `this.options.outgoingHighWaterMark` | Forwarded outbound queue cap option.   |

### Not passed as connection options

| Router option        | Why                                                                                      |
| -------------------- | ---------------------------------------------------------------------------------------- |
| `allowedOrigins`     | Used by handshake before connection creation.                                            |
| `compress`           | Used by handshake; negotiated string is passed instead.                                  |
| Extra caller options | Preserved and forwarded to handshake, but not explicitly included in connection options. |

---

## 10. Socket Ownership Transition

Before handshake success, the socket is still in the pre-WebSocket upgrade path.

After successful handshake and `WebSocketConnection` construction, socket ownership effectively transitions to the connection layer.

```txt
Before route match
  │
  └─ Node HTTP server owns upgrade event

Matched route + middleware
  │
  └─ ExpressSkin controls whether handshake is attempted

Successful handleUpgrade()
  │
  └─ HTTP 101 written

new WebSocketConnection(...)
  │
  └─ Connection owns frame parsing, heartbeat, close, cleanup
```

### Router-owned socket writes

| Stage                     |                                   Router may write? | Format                                             |
| ------------------------- | --------------------------------------------------: | -------------------------------------------------- |
| Unmatched route           |                                               ✅ Yes | HTTP `404 Not Found`                               |
| Middleware failure        |                                               ✅ Yes | HTTP `<status> <message>`                          |
| Handshake failure         |                                                ❌ No | Handshake dependency writes                        |
| After connection creation | ⚠️ Catch block may still write on synchronous throw | HTTP-style write may be inappropriate post-upgrade |

> Warning
> After the handshake writes `101 Switching Protocols`, HTTP-style error responses are no longer a clean WebSocket close strategy. Route handlers should catch their own setup errors and use `ws.close()`.

---

## 11. `head` Buffer Propagation Contract

The router does not read, clone, validate, or mutate `head`.

It passes the same `head` reference through:

```txt
HTTP server upgrade event
  │
  ▼
ExpressSkin._handleUpgrade(req, socket, head)
  │
  ├─ middleware(req, socket, head, next)
  ├─ handleUpgrade(req, socket, head, options)
  └─ new WebSocketConnection(socket, head, extensions, options)
```

### Connection behavior

The connection constructor processes `head` when present:

```js
if (head && head.length > 0) {
  this.receiver.process(head);
}
```

### Operational guidance

Middleware should not consume or mutate `head` unless it intentionally controls leftover upgrade bytes. Mutating `head` can affect downstream frame processing.

---

## 12. Receiver Dependency Boundary

`ExpressSkin` does not import `FrameReceiver`, but `WebSocketConnection` does.

Visible connection behavior:

```js
this.receiver = new FrameReceiver();
this.socket.on('data', (chunk) => this.receiver.process(chunk));
```

Visible receiver responsibilities include:

| Receiver responsibility         | Behavior                                                                 |
| ------------------------------- | ------------------------------------------------------------------------ |
| TCP chunk buffering             | Appends chunks to internal buffer.                                       |
| Header parsing                  | Reads FIN, RSV1, opcode, mask bit, and length.                           |
| Client masking requirement      | Emits `Protocol Error: Client frame not masked` when mask bit is absent. |
| Extended payload length parsing | Supports 16-bit and 64-bit lengths.                                      |
| Payload limit check             | Rejects 64-bit payload length above `MAX_PAYLOAD`.                       |
| XOR unmasking                   | Applies masking key to payload bytes.                                    |
| Frame emission                  | Emits `{ fin, rsv1, opcode, payload }`.                                  |

### Router boundary

The router does not know about receiver states, opcodes, masking keys, payload lengths, or unmasking. Those are downstream protocol concerns.

---

## 13. Connection Message Boundary

The connection layer emits messages after frame handling.

Visible connection behavior:

```js
if (opcode === OPCODES.TEXT) {
  this.emit('message', output.toString('utf8'), false);
} else {
  this.emit('message', output, true);
}
```

### Handler usage

Route handlers should listen to connection events:

```js
router.ws('/ws/raw', (ws, req) => {
  ws.on('message', (message, isBinary) => {
    if (isBinary) {
      ws.send(message);
      return;
    }

    ws.send(`echo: ${message}`);
  });
});
```

### Router boundary

`ExpressSkin` does not emit `message`, decode text, validate JSON, or enforce an application message schema.

---

## 14. Compression Runtime Boundary

The router forwards `compress` to handshake. The handshake returns an extension string. The connection uses the extension string.

```txt
router option: compress
  │
  ▼
handleUpgrade()
  │
  ├─ no compression → ''
  └─ permessage-deflate → 'permessage-deflate'
       │
       ▼
WebSocketConnection.isCompressed
```

### Inbound compressed message path

Visible connection behavior:

| Stage                                       | Owner                                               |
| ------------------------------------------- | --------------------------------------------------- |
| RSV1 is parsed                              | `FrameReceiver`                                     |
| RSV1 checked against negotiated compression | `WebSocketConnection`                               |
| Compressed payload decompressed             | `decompressMessage()` through `WebSocketConnection` |
| Decompression failure                       | Close with `1007 Invalid Frame Payload Data`        |

### Outbound compressed message path

Visible connection behavior:

| Stage                             | Owner                                    |
| --------------------------------- | ---------------------------------------- |
| `ws.send(data, options)`          | `WebSocketConnection`                    |
| Compression decision              | `_shouldCompress(payload, options)`      |
| Async compression                 | `compressMessage()`                      |
| RSV1 set on frame                 | `sendFrame(opcode, payload, compressed)` |
| Ordering during async compression | Outgoing queue                           |

### Router boundary

`ExpressSkin` does not call `compressMessage()` or `decompressMessage()` and does not decide which messages should be compressed.

---

## 15. Heartbeat Boundary

`ExpressSkin` forwards:

```js
heartbeatIntervalMs: this.options.heartbeatIntervalMs
```

The connection layer creates the heartbeat interval:

```js
this._heartbeatInterval = setInterval(
  () => this.ping(),
  options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_MS
);
```

Visible connection heartbeat behavior:

| Behavior                      | Owner                 |
| ----------------------------- | --------------------- |
| Default heartbeat interval    | `WebSocketConnection` |
| Sends ping payload `hrtbt`    | `WebSocketConnection` |
| Tracks `_alive`               | `WebSocketConnection` |
| Terminates when not alive     | `WebSocketConnection` |
| Emits `ping` on received ping | `WebSocketConnection` |
| Emits `pong` on received pong | `WebSocketConnection` |

### Router boundary

The router does not start timers, send ping frames, check pong frames, or terminate dead sockets. It only forwards the option.

---

## 16. Backpressure Boundary

`ExpressSkin` forwards:

```js
outgoingHighWaterMark: this.options.outgoingHighWaterMark
```

The connection layer uses:

```js
this._outQueueMaxBytes = options.outgoingHighWaterMark ?? DEFAULT_OUT_QUEUE_MAX_BYTES;
```

Visible connection behavior:

| Behavior                 | Owner                                    |
| ------------------------ | ---------------------------------------- |
| Outgoing queue           | `WebSocketConnection`                    |
| Queue byte accounting    | `WebSocketConnection`                    |
| Default queue cap        | `WebSocketConnection`                    |
| Close on queue overflow  | `WebSocketConnection`                    |
| Close code on overflow   | `1013`                                   |
| Close reason on overflow | `Backpressure: outgoing buffer overflow` |
| `drain` event emission   | `WebSocketConnection`                    |

### Handler pattern

```js
router.ws('/ws/feed', (ws) => {
  ws.on('drain', () => {
    console.log('connection drain');
  });

  ws.on('close', (code, reason) => {
    console.log('closed:', code, reason);
  });
});
```

### Router boundary

The router does not inspect queue size, throttle sends, or emit drain events.

---

## 17. Close Lifecycle Boundary

The connection layer owns WebSocket close behavior after construction.

Visible connection behaviors include:

| Action                      | Connection behavior                                                             |
| --------------------------- | ------------------------------------------------------------------------------- |
| `close(code, reason)`       | Emits close, attempts close frame, ends socket, schedules termination fallback. |
| `terminate()`               | Destroys socket and emits abnormal close if needed.                             |
| socket `end` or `close`     | Calls `cleanup()`.                                                              |
| socket `error`              | Calls `cleanup(err)`.                                                           |
| receiver error              | Closes with `1002 Protocol Error` and cleans up.                                |
| cleanup without prior close | Emits `1006 Abnormal Closure`.                                                  |

### Router boundary

The router does not send close frames. Middleware failures happen before WebSocket upgrade and therefore use HTTP responses, not WebSocket close frames.

---

## 18. Exact Error Ownership Matrix

| Error or response                                 | Owner                 | Notes                                        |
| ------------------------------------------------- | --------------------- | -------------------------------------------- |
| `HTTP/1.1 404 Not Found`                          | `ExpressSkin`         | No route matched.                            |
| `HTTP/1.1 401 Unauthorized`                       | `ExpressSkin`         | Middleware/caught error without status code. |
| `HTTP/1.1 403 Forbidden` from middleware          | `ExpressSkin`         | Middleware error had `statusCode = 403`.     |
| `HTTP/1.1 400 Bad Request`                        | `handleUpgrade()`     | Invalid method/header/key.                   |
| `HTTP/1.1 426 Upgrade Required`                   | `handleUpgrade()`     | WebSocket version not `13`.                  |
| Handshake origin `403 Forbidden`                  | `handleUpgrade()`     | Origin missing or not allowlisted.           |
| `Protocol Error: Client frame not masked`         | `FrameReceiver`       | Client-to-server frame missing mask bit.     |
| `1002 Protocol Error`                             | `WebSocketConnection` | Receiver/protocol-level issue.               |
| `1002 Protocol Error: Compression not negotiated` | `WebSocketConnection` | RSV1 set without negotiated compression.     |
| `1007 Invalid Frame Payload Data`                 | `WebSocketConnection` | Decompression failure.                       |
| `1009 Message Too Large`                          | `WebSocketConnection` | Fragmented message exceeds max payload.      |
| `1013 Backpressure: outgoing buffer overflow`     | `WebSocketConnection` | Outgoing queue exceeds cap.                  |
| `1006 Abnormal Closure`                           | `WebSocketConnection` | Cleanup without prior close emission.        |

---

## 19. Delegation Pitfalls

### 19.1 Debugging handshake failures in the router

Bad assumption:

```txt
"ExpressSkin rejected my Sec-WebSocket-Version."
```

Correct boundary:

```txt
ExpressSkin forwarded the request.
handleUpgrade() rejected the version.
```

### 19.2 Expecting compression to happen in the router

Bad assumption:

```txt
"compress: true means ExpressSkin compresses messages."
```

Correct boundary:

```txt
compress: true allows handshake negotiation.
WebSocketConnection handles compressed frames after negotiation.
```

### 19.3 Expecting heartbeat to happen in middleware

Bad assumption:

```txt
"Router middleware controls ping/pong."
```

Correct boundary:

```txt
Middleware runs before handshake.
Heartbeat runs after connection construction.
```

### 19.4 Expecting event protocol behavior on raw connection

Bad assumption:

```js
router.ws('/ws', (ws) => {
  ws.emit('chat', { text: 'hello' });
});
```

Correct raw behavior:

```js
router.ws('/ws', (ws) => {
  ws.send(JSON.stringify(['chat', { text: 'hello' }]));
});
```

Use the event/realtime modules for event packets and acknowledgements.

---

## 20. Boundary Testing Strategy

Test the router and its dependencies at the right layer.

| Test goal                      | Recommended layer                                 |
| ------------------------------ | ------------------------------------------------- |
| Route match and `404`          | Router unit test                                  |
| Middleware order               | Router unit test                                  |
| Middleware error response      | Router unit test                                  |
| Invalid WebSocket headers      | Handshake boundary/integration test               |
| Origin allowlist failure       | Handshake integration test                        |
| Compression negotiation header | Handshake integration test                        |
| Message echo                   | Connection integration test through route handler |
| Client masking failure         | Receiver/connection test                          |
| Backpressure overflow          | Connection test                                   |
| Heartbeat behavior             | Connection test                                   |
| Event acks/rooms               | Event/realtime tests                              |

### Minimal router boundary test

```js
router.ws(
  '/ws/private',
  (req, socket, head, next) => {
    const err = new Error('Forbidden');
    err.statusCode = 403;
    next(err);
  },
  () => {}
);
```

Expected router response:

```txt
HTTP/1.1 403 Forbidden
Connection: close
```

### Minimal handshake boundary test

Send a matched route request without WebSocket headers.

Expected dependency response:

```txt
HTTP/1.1 400 Bad Request
Connection: close
```

---

## 21. Operational Debugging by Ownership

When a production issue occurs, identify the owner before changing code.

```txt
Is the client seeing 404?
  → ExpressSkin route matching

Is the client seeing 401/403 with middleware wording?
  → ExpressSkin middleware failure

Is the client seeing 400/426/handshake 403?
  → handleUpgrade()

Did the socket open and then close?
  → WebSocketConnection or application handler

Are messages malformed or missing?
  → Handler protocol or WebSocketConnection

Are acks/rooms/namespaces missing?
  → Wrong module; use event/realtime layer
```

---

## 22. Integration Checklist

Before integrating `ExpressSkin` with the core stack, verify:

| Check                                  | Expected                                                              |
| -------------------------------------- | --------------------------------------------------------------------- |
| Exact route is registered              | `router.ws('/ws/path', handler)`                                      |
| Middleware completes                   | Every middleware calls `next()` or `next(err)`                        |
| WebSocket request is valid             | `GET`, `Upgrade: websocket`, `Connection: Upgrade`, key, version `13` |
| Origin matches when configured         | `req.headers.origin` exactly matches one allowed origin               |
| Compression is intentional             | `compress: true` only when desired                                    |
| Client requests compression if needed  | `Sec-WebSocket-Extensions` includes `permessage-deflate`              |
| Heartbeat setting is intentional       | `heartbeatIntervalMs` configured or default accepted                  |
| Backpressure cap is intentional        | `outgoingHighWaterMark` configured or default accepted                |
| Handler uses raw connection API        | `ws.send()`, `ws.on('message')`, `ws.close()`                         |
| Event protocol expectations are absent | Or handled by adjacent modules                                        |

---

## 23. Maintainer Checklist for Dependency Changes

If `handleUpgrade()` changes, review router documentation for:

| Handshake change                 | Router documentation impact                |
| -------------------------------- | ------------------------------------------ |
| New option consumed              | Options forwarding section                 |
| New failure response             | Troubleshooting and error ownership matrix |
| New extension negotiation result | Extension string contract                  |
| Origin policy changes            | Security and deployment sections           |
| Version policy changes           | Compatibility sections                     |

If `WebSocketConnection` changes, review router documentation for:

| Connection change               | Router documentation impact      |
| ------------------------------- | -------------------------------- |
| Constructor signature changes   | Connection construction contract |
| New required options            | Router option forwarding         |
| New close code/reason           | Troubleshooting matrix           |
| Heartbeat defaults change       | Performance/deployment sections  |
| Backpressure behavior changes   | Operational runbooks             |
| Message event signature changes | Route handler examples           |

If `FrameReceiver` changes, review router documentation for:

| Receiver change                 | Router documentation impact        |
| ------------------------------- | ---------------------------------- |
| Masking behavior changes        | Security/troubleshooting notes     |
| Payload length behavior changes | Error ownership matrix             |
| Frame event shape changes       | Connection boundary documentation  |
| RSV handling changes            | Compression boundary documentation |

---

## 24. Source-Derived Integration Summary

```txt
ExpressSkin constructor
  └─ attaches upgrade listener

Upgrade event
  └─ ExpressSkin._handleUpgrade(req, socket, head)

Route stage
  ├─ _matchRoute(req.url)
  └─ 404 + destroy if unmatched

Middleware stage
  ├─ global middleware
  ├─ route middleware
  └─ next() / next(err)

Handshake stage
  ├─ handleUpgrade(req, socket, head, this.options)
  ├─ validates method/header/version/origin
  ├─ writes 101 or failure response
  └─ returns extension string or null

Connection stage
  ├─ new WebSocketConnection(socket, head, extensions, {
  │     heartbeatIntervalMs,
  │     outgoingHighWaterMark
  │   })
  ├─ receiver parses frames
  ├─ connection emits messages
  ├─ connection handles heartbeat/close/backpressure
  └─ route.handler(ws, req)
```

---

## 25. Chapter 16 Key Guarantees

✅ Confirmed:

* `ExpressSkin` imports `handleUpgrade()` and `WebSocketConnection`.
* The router delegates HTTP Upgrade validation to `handleUpgrade()`.
* The router passes the full `this.options` object to `handleUpgrade()`.
* `allowedOrigins` and `compress` are interpreted by the handshake dependency, not by the router.
* `handleUpgrade()` returns `null` on failure and an extension string on success.
* The router constructs `WebSocketConnection` only after a non-`null` handshake result.
* The router passes `socket`, `head`, negotiated `extensions`, `heartbeatIntervalMs`, and `outgoingHighWaterMark` into `WebSocketConnection`.
* `WebSocketConnection` owns frame parsing, message emission, heartbeat, close lifecycle, compression runtime behavior, and backpressure.
* `FrameReceiver` owns client frame masking validation and frame decoding.
* Route handlers receive a core `WebSocketConnection`, not an event-protocol socket.

❌ Not implemented in this module:

* HTTP Upgrade validation.
* `Sec-WebSocket-Accept` generation.
* WebSocket version checks.
* Origin header comparison.
* Extension header negotiation.
* Compression/decompression.
* Frame parsing.
* Mask validation.
* Fragment reassembly.
* Heartbeat timers.
* Outbound queueing.
* WebSocket close frame lifecycle.
* Event acknowledgements, rooms, namespaces, Redis relay, WebRTC signaling, or STUN.

⚠️ Needs verification outside this file:

* Package-level public export path.
* Minimum Node.js version.
* Any future constructor signature changes in `WebSocketConnection`.
* Any future option semantics in `handleUpgrade()`.
* Any higher-level wrapper that changes lifecycle or ownership behavior.

---

Reply: “Begin Chapter 17” to continue.
