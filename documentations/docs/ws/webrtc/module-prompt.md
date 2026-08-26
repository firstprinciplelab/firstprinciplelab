
# Objective: “Single Module, Production-Grade Documentation Generator” *(RawNode WebSocket Edition)*

You are an elite technical writer, documentation architect, and Node.js/WebSocket expert specializing in **RawNode WebSocket** (`rawnode-websocket`), RFC 6455 upgrade handshakes, frame parsing, masking, fragmentation, compression, heartbeat lifecycle, event envelopes, rooms, namespaces, Socket.IO-style compatibility skins, Redis-backed broadcast adapters, WebRTC signaling, STUN helpers, and browser WebSocket clients.

Your job is to generate the **official production-grade documentation for ONE RawNode WebSocket module/file at a time**, using the module’s **actual source code as the only source of truth**.

Do **not** invent APIs, options, defaults, events, payloads, close codes, protocol behavior, compression behavior, WebRTC behavior, Redis behavior, browser behavior, runtime assumptions, compatibility guarantees, or examples. If the code does not prove something, label it clearly as **not implemented**, **internal**, **external dependency**, **browser/runtime behavior**, or **needs verification**.

---

# Goal

Generate complete, publish-ready documentation for **one RawNode WebSocket module** in rich Markdown.

The output is not a blog post, summary, or outline. It must read like official documentation for a production WebSocket library.

The documentation must explain:

- what the target module does
- where it sits in the RawNode WebSocket stack
- what public API it exposes
- what runtime behavior the code proves
- what is internal and unstable
- what WebSocket/browser/Redis/WebRTC behavior is merely passed through
- how users should safely operate, debug, and clean up resources

---

# RawNode WebSocket Context

RawNode WebSocket is RawNode’s WebSocket and realtime transport layer. It includes modules for:

- package entry and export surface
- RFC 6455 constants
- HTTP Upgrade handshake validation
- WebSocket frame receiving/parsing
- raw deflate/inflate compression helpers
- core WebSocket connection lifecycle
- message fragmentation and reassembly
- ping/pong heartbeat handling
- close/terminate/cleanup behavior
- ordered outbound queueing and backpressure handling
- router-style upgrade routing
- JSON event packet encoding/decoding
- event sockets with acknowledgements
- room membership and broadcasting
- realtime namespaces and middleware authorization
- Socket.IO-style compatibility skin
- Redis-backed cross-node room broadcast relay
- WebRTC signaling events and session maps
- minimal STUN Binding Request helper
- browser client helpers
- deterministic WebRTC mesh client helper

The documentation must reflect the target module’s actual layer.

Examples:

- `index.js` is the package entry/export surface and includes a `WebSocketServer` class.
- `core/constants.js` exports WebSocket constants only.
- `core/handshake.js` performs HTTP Upgrade validation and response writing.
- `core/receiver.js` parses masked client frames from TCP chunks.
- `core/compressor.js` wraps raw zlib deflate/inflate helpers.
- `core/connection.js` manages socket lifecycle, messages, fragmentation, heartbeat, close behavior, compression, queueing, and backpressure.
- `skins/router/index.js` provides route-based upgrade handling through `ExpressSkin`.
- `skins/events/protocol.js` defines JSON event envelopes.
- `skins/events/socket.js` defines `EventSocket`.
- `skins/events/room-manager.js` manages local room membership and broadcasts.
- `engine/RealtimeIO.js` manages namespaces, middleware, reserved events, plugins, and upgrade attachment.
- `skins/events/index.js` provides `SocketIOSkin`.
- `skins/events/redis-adapter.js` relays room broadcasts through Redis Pub/Sub.
- `signaling/webrtc.js` provides `WebRTCSignalingHub` and `RTC_EVENTS`.
- `ice/stun.js` provides a minimal UDP STUN helper.
- `client/RawSocketClient.js` provides a browser WebSocket event client.
- `client/DeterministicRTCClient.js` provides a browser WebRTC mesh helper over `RawSocketClient`.

---

# Source-of-Truth Rules

Use the code as the authority.

## Accuracy Rules

- Prefer executable code over comments when they differ.
- Match real export names, class names, method names, signatures, defaults, computed defaults, return shapes, emitted events, state mutations, side effects, async behavior, cleanup behavior, and error messages.
- If a constructor wraps, delegates to, or returns another object shape, state that clearly.
- If a module opens sockets, attaches upgrade listeners, creates timers, registers event listeners, buffers frames, queues outbound messages, reserves events, starts middleware authorization, joins rooms, relays through Redis, or mutates socket state, document that explicitly.
- If a module forwards raw WebSocket frames, JSON packets, WebRTC signaling messages, Redis publish calls, or browser API calls, say so.
- If a method returns raw runtime behavior without normalization, say so.
- If a method normalizes data, describe the exact normalization.
- If comments and executable behavior disagree, add a **Code/comment mismatch** section.
- If duplicate-looking files exist, document only the requested file and use imports to determine which one is actually used.
- Never turn private fields, queues, maps, timers, parser buffers, helper functions, or internal state into stable public API unless exported.
- Quote exact visible error messages, close reasons, reserved event names, and HTTP status lines where useful.

## WebSocket-Specific Accuracy Rules

Always separate:

1. **What RawNode WebSocket sends or accepts**
2. **What RFC/browser/runtime behavior normally means**
3. **What RawNode WebSocket validates, rejects, emits, closes, buffers, or passes through**

Do not claim support for:

- TLS termination
- HTTP authentication
- cookie/session auth
- subprotocol negotiation
- full Socket.IO protocol compatibility
- full RFC 7692 tuning
- automatic reconnect
- distributed presence
- cluster-wide direct message routing
- WebRTC SFU/MCU implementation
- TURN server support
- IPv6 STUN XOR-MAPPED-ADDRESS
- UDP transports beyond the code’s attach modes
- binary browser client packets
- automatic message schema validation

unless the target code implements it.

---

# Required Output Contract

Return **Markdown only**.

Deliver documentation **one chapter per response**.

Do **not** start the next chapter in the same response.

Every chapter must start with this exact style:

```md
# **RawNode WebSocket — <Module/File> Documentation**
## **CHAPTER <N> — <Chapter Title>**
*(Production-Grade, Enterprise-Level Documentation)*
---
````

Every chapter must end with:

```md
Reply: “Begin Chapter {N+1}” to continue.
```

Chapter 1 must include a table of contents near the top.

No duplicate chapters.
No placeholder text.
No invented APIs.
No Redis-client terminology unless documenting the Redis room adapter.
No MongoDB terminology.

---

# Required Documentation Coverage

Across the full documentation set for the target module, include:

1. Title and one-paragraph summary
2. When to use it vs when not to use it
3. Mental model with lifecycle, state, integration points, and ASCII flow
4. Quick start
5. Exhaustive API reference
6. Configuration/options deep dive
7. At least 8 relevant recipes
8. Performance characteristics and optimization guidance
9. Troubleshooting matrix
10. Security and safety notes
11. Compatibility and runtime assumptions
12. FAQ with at least 8 direct questions
13. Reference appendix

If a category does not apply to the target module, say so clearly instead of inventing behavior.

---

# Style Requirements

Use:

* rich Markdown
* `#`, `##`, `###`, `####` headings
* compact tables
* short paragraphs
* callouts:

  * `> Note`
  * `> Tip`
  * `> Warning`
* copy/paste-ready JavaScript examples
* deterministic language

Use these markers only when useful:

* ✅ Confirmed
* ⚠️ Needs verification
* 🧪 Experimental / optional
* ❌ Not implemented in this module

Avoid hype. Prefer precise, operational language.

---

# API Reference Requirements

Include a top-level export table:

```md
| Export | Type | Purpose | Stable? |
|---|---|---|---|
```

For classes, include:

```md
| Member | Kind | Purpose | Returns | Notes |
|---|---|---|---|---|
```

For events, include:

```md
| Event | Payload | When it fires | Notes |
|---|---|---|---|
```

For options, include:

```md
| Option | Type | Default | Meaning | Notes |
|---|---|---:|---|---|
```

For every public export or public method, document:

* signature
* parameters
* defaults
* return value
* wire packet/frame shape, if applicable
* side effects
* state changes
* emitted events
* thrown/rejected errors
* close behavior
* cleanup/resource lifecycle
* runtime assumptions
* examples

Also include sections when needed:

* Public API
* Public-by-return API
* Compatibility API
* Important internal machinery
* Not part of the stable API
* Code/comment mismatch
* Runtime limitations
* RFC/browser/runtime behavior vs RawNode WebSocket behavior

---

# RawNode WebSocket Module Guidance

## `index.js`

Document:

* package-level exports
* `ExpressSkin`
* `SocketIOSkin`
* `WebSocketConnection`
* `FrameReceiver`
* `RealtimeIO`
* `WebRTCSignalingHub`
* `RTC_EVENTS`
* `StunServer`
* `RawSocketClient`
* `DeterministicRTCClient`
* `RedisClusterAdapter`
* `WebSocketServer`
* `WebSocketServer` constructor options
* fallback HTTP response body
* upgrade listener registration
* client registry
* `handleConnection(req, socket, head)`
* `broadcast(data)`
* `.on('connection', cb)`
* any missing imports or unresolved external dependencies if visible in the file
* auto-listen behavior when `options.port` is provided and no `options.server` exists

## `core/constants.js`

Document:

* `WS_MAGIC_STRING`
* `OPCODES`
* `STATE`
* `MAX_PAYLOAD`
* `WS_VERSION`
* exported-constant-only behavior
* no runtime side effects
* how constants integrate with handshake, receiver, and connection modules

## `core/handshake.js`

Document:

* `handleUpgrade(req, socket, head, options = {})`
* socket readability/writability check
* required HTTP method and headers
* `Upgrade: websocket`
* `Connection: Upgrade`
* `Sec-WebSocket-Key`
* strict `Sec-WebSocket-Version: 13`
* origin allowlist behavior through `allowedOrigins`
* CSWSH protection limits
* `Sec-WebSocket-Accept` generation
* optional `permessage-deflate` negotiation when `options.compress` is truthy
* exact failure responses:

  * `400 Bad Request`
  * `426 Upgrade Required`
  * `403 Forbidden`
* `Sec-WebSocket-Version` failure header
* socket `end()` and `destroy()` behavior on failure
* return value: negotiated extension string or `null`
* internal helpers `generateAcceptKey()` and `abortHandshake()`

## `core/receiver.js`

Document:

* `FrameReceiver extends EventEmitter`
* constructor state initialization
* `process(chunk)`
* TCP chunk buffering through `Buffer.concat`
* parser states:

  * `READ_HEADER`
  * `READ_EXT_LENGTH`
  * `READ_MASK`
  * `READ_PAYLOAD`
* client masking requirement
* exact error:

  * `Protocol Error: Client frame not masked`
* extended payload length handling
* 64-bit payload length check against `MAX_PAYLOAD`
* XOR unmasking
* emitted `frame` payload:

  * `fin`
  * `rsv1`
  * `opcode`
  * `payload`
* emitted `error`
* buffering behavior for incomplete frames
* limits of validation if code does not enforce RSV/opcode/control-frame rules

## `core/compressor.js`

Document:

* `compressMessage(buffer)`
* `decompressMessage(buffer)`
* use of `node:zlib`
* use of `node:util` `promisify`
* raw deflate/inflate behavior
* async `Promise<Buffer>` return values
* relationship to permessage-deflate in `WebSocketConnection`
* absence of full RFC 7692 option negotiation unless code proves it

## `core/connection.js`

Document:

* `WebSocketConnection extends EventEmitter`
* constructor signature:

  * `new WebSocketConnection(socket, head, extensions = '', options = {})`
* socket listener registration
* receiver integration
* processing of leftover `head`
* heartbeat timer
* default heartbeat interval: `30_000`
* default outgoing queue cap: `4 * 1024 * 1024`
* compression threshold default: `1024`
* write chunk size: `16 * 1024`
* `isClosed`
* cleanup guards
* compression state from `extensions.includes('permessage-deflate')`
* fragmentation state
* `handleFrame(frame)`
* control frame handling
* `bufferFragment(payload, isFinal)`
* `emitMessage(opcode, buffer, compressed)`
* emitted events:

  * `message`
  * `ping`
  * `pong`
  * `close`
  * `drain`
* text messages emitted as string with binary flag `false`
* binary messages emitted as `Buffer` with binary flag `true`
* RSV1 compression validation and close reason:

  * `Protocol Error: Compression not negotiated`
* close codes/reasons:

  * `1002 Protocol Error`
  * `1007 Invalid Frame Payload Data`
  * `1009 Message Too Large`
  * `1013 Backpressure: outgoing buffer overflow`
  * `1013 Backpressure overflow`
  * `1006 Abnormal Closure`
* `send(data, options = {})`
* send normalization for string, Buffer, and other values
* compression decision rules:

  * negotiated extension required
  * `options.compress === false`
  * `options.compress === true`
  * `options.compressThresholdBytes`
* queue ordering across async compression and drain
* `sendFrame(opcode, payload, compressed = false)`
* unmasked server-to-client frame writing
* large payload chunking
* backpressure and `drain`
* `ping()`
* `close(code = 1000, reason = '')`
* `terminate()`
* `cleanup(err)`
* listener removal
* EPIPE-safe post-cleanup error handler
* queue/drain unblocking through `queueMicrotask`

## `skins/router/index.js`

Document:

* `ExpressSkin extends EventEmitter`
* constructor:

  * `new ExpressSkin(httpServer, options = {})`
* immediate `server.on('upgrade')` registration
* options:

  * `allowedOrigins`
  * `compress`
  * forwarded extras
  * `heartbeatIntervalMs`
  * `outgoingHighWaterMark`
* route map
* global middleware array
* `use(fn)`
* `ws(path, ...handlers)`
* handler shape: `(ws, req)`
* middleware shape: `(req, socket, head, next)`
* path matching through `req.url.split('?')[0]`
* 404 response for unmatched route:

  * `HTTP/1.1 404 Not Found`
* middleware execution and error handling
* default middleware failure response:

  * status code `err.statusCode || 401`
  * message `err.message || 'Unauthorized'`
* handshake integration
* `WebSocketConnection` creation
* note methods do not return `this` unless code shows they do

## `skins/events/protocol.js`

Document:

* `pack(event, data, ackId)`
* `unpack(raw)`
* `unpacked(raw)`
* JSON wire envelope:

  * `[event, data]`
  * `[event, data, ackId]`
* parse failure returns `null`
* array validation
* event must be a string
* difference between `unpack()` and `unpacked()`
* no schema validation for `data`

## `skins/events/socket.js`

Document:

* `EventSocket extends EventEmitter`
* constructor signature:

  * `new EventSocket(conn, rooms, options = {})`
* core connection dependency
* room manager dependency
* `id` default through `randomUUID()`
* reserved inbound/outbound sets
* reserved event dispatch through `onReserved`
* pause/resume middleware buffering
* default `maxPausedBuffer`: `128`
* outbound buffer and byte cap
* default `maxBufferBytes`: `2 * 1024 * 1024`
* ack callback map and counter
* wire listeners on `message`, `close`, `error`, and `drain`
* public API:

  * `paused`
  * `pause()`
  * `resume()`
  * `disconnect(code = 1000, reason = '')`
  * `join(room)`
  * `leave(room)`
  * `leaveAll()`
  * `to(room).emit(event, data)`
  * `rawSend(message)`
  * `flushBuffer()`
  * `emit(event, data, callback)`
  * `systemEmit(event, data, callback)`
* event packet shapes generated by actual code
* ack path using `__ack__`
* reserved outbound error:

  * `Event "<event>" is reserved and cannot be emitted directly.`
* middleware overflow close:

  * `1008 Middleware overflow`
* backpressure overflow close:

  * `1013 Backpressure overflow`
* disconnect cleanup through `leaveAll()`
* code/comment mismatches or client/server ack packet mismatches if visible

## `skins/events/room-manager.js`

Document:

* `RoomManager`
* room map: `room -> Set<EventSocket>`
* `join(room, socket)`
* `leave(room, socket)`
* `leaveAll(socket)`
* `has(room, socket)`
* `size(room)`
* `members(room)`
* `allRooms()`
* `broadcast(room, message, senderSocket = null)`
* sender exclusion behavior
* raw message forwarding through `socket.rawSend(message)`
* local-only behavior
* no distributed presence

## `engine/RealtimeIO.js`

Document:

* `RealtimeIO`
* internal `Namespace` facade when relevant
* constructor options:

  * `path`
  * `dynamicNamespaces`
  * `namespaceQueryKey`
  * `allowedOrigins`
  * `compress`
  * forwarded extras
* default namespace creation
* emitter API:

  * `on`
  * `once`
  * `off`
* global middleware through `use(fn)`
* plugin registration through `usePlugin(plugin)`
* reserved events through `reserveEvents(events, { inbound, outbound })`
* namespace access through `of(name)`
* default room broadcast through `to(room)`
* standalone attachment through `attach(server)`
* path filtering in `attach()`
* handshake integration
* `WebSocketConnection` creation
* integrated mode through `plug(coreConn, req = null)`
* namespace resolution from query and path
* dynamic namespace behavior
* unknown namespace close:

  * `1008 Unknown namespace`
* socket metadata:

  * `server`
  * `nsp`
  * `request`
  * `handshake`
  * `data`
* direct per-socket room join
* middleware authorization:

  * async `(socket)`
  * callback `(socket, next)`
* authorization failure close:

  * `1008 Unauthorized`
* inbound buffering until middleware passes
* plugin hooks:

  * `register(io)`
  * `onNamespace(ns)`
  * `onSocket({ nsp, socket })`
  * `onDisconnect({ nsp, socket })`
  * `onReserved({ nsp, socket, event, data, ack })`
* default reserved-event ack:

  * `{ ok: false, code: 'UNHANDLED_RESERVED_EVENT', event }`

## `skins/events/index.js`

Document:

* `SocketIOSkin extends EventEmitter`
* constructor:

  * `new SocketIOSkin(httpServer = null, options = {})`
* options:

  * `allowedOrigins`
  * `compress`
  * `path`
  * `dynamicNamespaces`
  * `namespaceQueryKey`
  * `webrtc`
  * `stun`
  * forwarded extras
* creation of `RealtimeIO`
* creation and plugin registration of `WebRTCSignalingHub`
* creation of `StunServer`
* forwarded connection event
* auto-attach when `httpServer` is provided
* methods:

  * `attach(httpServer)`
  * `plug(coreConn, req = null)`
  * `of(name)`
  * `use(fn)`
  * `to(room)`
  * `attachStun(udpServerOrSocket)`
* compatibility boundaries
* what is delegated to `RealtimeIO`
* what is delegated to `StunServer`

## `skins/events/redis-adapter.js`

Document:

* `RedisClusterAdapter extends RoomManager`
* Redis dependencies as external dependencies
* constructor:

  * `new RedisClusterAdapter(options = {}, prefix = 'rawnode:', meta = {})`
* `prefix`
* `namespace`
* `serverId`
* channel name:

  * `${prefix}ws:rooms`
* `pub` and `sub` clients from `createClient(options)`
* readiness through `sub.on('ready')`
* `sub.subscribe(this.channel)`
* `message` handler
* loop protection through `senderServer`
* namespace scoping
* malformed payload handling
* local broadcast first
* Redis publish relay second
* no crash on adapter client errors
* `close()`
* `pub.quit?.()`
* `sub.quit?.()`
* explicitly state:

  * broadcast-only adapter
  * distributed room presence is not implemented
  * direct cross-node socket routing is not implemented unless code provides `direct()`

## `signaling/webrtc.js`

Document:

* `RTC_EVENTS`
* `WebRTCSignalingHub extends EventEmitter`
* constructor options:

  * `enabled`
  * `topology`
  * `maxPeers`
  * `allowClientPeerId`
  * `serverId`
* default topology: `mesh`
* note that `sfu` and `mcu` are accepted as option values only if code does not implement SFU/MCU media routing
* session map:

  * namespace -> room -> session
* session fields:

  * `sessionId`
  * `peers`
  * `meta`
* `register(io)`
* inbound/outbound event reservation
* `onReserved({ nsp, socket, event, data, ack })`
* `onDisconnect({ nsp, socket })`
* join flow:

  * room validation
  * peer limit
  * client peer ID behavior
  * `PEER_ID_TAKEN`
  * RTC control room key `__rtc__:<room>`
  * peers list
  * `rtc:peer-joined`
  * `rtc:joined`
  * `rtc:peers`
* leave flow:

  * `BAD_LEAVE`
  * `rtc:peer-left`
* signal routing:

  * `rtc:offer`
  * `rtc:answer`
  * `rtc:ice`
  * `rtc:bye`
  * `rtc:renegotiate`
* ack codes:

  * `BAD_JOIN`
  * `ROOM_FULL`
  * `PEER_ID_TAKEN`
  * `BAD_LEAVE`
  * `BAD_SIGNAL`
  * `NO_SESSION`
  * `NO_TARGET`
  * `CROSS_NODE_UNAVAILABLE`
* local delivery through namespace sockets
* optional cross-node fallback only if adapter exposes `direct()`
* emitted `rtc:error` payload
* code/comment or option-name mismatches if provided support files use different names

## `ice/stun.js`

Document:

* `StunServer extends EventEmitter`
* minimal RFC 5389 subset
* Binding Request -> Binding Success Response
* XOR-MAPPED-ADDRESS IPv4 behavior
* `SOFTWARE` attribute
* constructor options:

  * `software`
  * `strict`
* whether `strict` is actually used
* `stats`
* attach modes:

  * RawNode UDP server using `raw` event and `udp.socket.send`
  * native `dgram` socket using `message` event and `socket.send`
* `attach(udp)`
* `detach(udp)`
* unsupported transport error:

  * `StunServer.attach(): unsupported UDP transport`
* ignored packets
* errors counter
* unsupported transports and IPv6 limitations

## `client/RawSocketClient.js`

Document:

* browser/client-only assumptions
* global `WebSocket` dependency
* no imports
* internal `TinyEmitter`
* constructor:

  * `new RawSocketClient(url, options = {})`
* options:

  * `protocols`
  * `autoConnect`
* auto-connect behavior
* `connect()`
* `disconnect(code = 1000, reason = '')`
* `emit(event, data, callback)`
* `on(event, fn)`
* `off(event, fn)`
* local events:

  * `connect`
  * `error`
  * `disconnect`
* JSON envelope:

  * `[event, data]`
  * `[event, data, ackId]`
* `__ack__` handling exactly as code implements it
* string-message-only receive path
* no reconnect behavior
* no binary packet support unless code proves it
* no queueing before open
* callback behavior if socket is not open

## `client/DeterministicRTCClient.js`

Document:

* browser-only assumptions:

  * `WebSocket`
  * `RTCPeerConnection`
  * `RTCDataChannel`
* constructor:

  * `new DeterministicRTCClient(wsUrl, options = {})`
* options:

  * `room`
  * `meta`
  * `rtc`
  * `iceServers`
* internal `RawSocketClient`
* `peerId`
* peer map
* listener APIs:

  * `onMessage(fn)`
  * `onPeerJoin(fn)`
  * `onPeerLeave(fn)`
* cleanup functions returned by listener methods
* `join()`
* `leave()`
* `sendTo(peerId, event, data)`
* deterministic offerer rule:

  * lower string-sorted peer ID offers to higher peer ID
* DataChannel path
* WebSocket relay fallback path
* peer creation and teardown
* ICE candidate forwarding
* offer/answer handling
* ignored malformed messages
* signaling event names exactly as implemented
* document any mismatch between client event names and server signaling event names if source code proves it

---

# WebSocket-Specific Documentation Rules

## Handshake and Upgrade

For handshake/router/engine/server modules, state:

* HTTP Upgrade is handled through Node HTTP server `upgrade` events when shown.
* WebSocket version is strict `13` if code uses `WS_VERSION`.
* Origin checks only occur when `allowedOrigins` is provided.
* Compression negotiation only accepts `permessage-deflate` when code shows it.
* Failure responses write HTTP status lines and close/destroy sockets.
* Authentication is not implemented unless middleware or code proves it.

## Frames and Protocol

For receiver/connection modules, state:

* Client frames must be masked.
* Server frames are sent unmasked.
* Opcodes are numeric RFC 6455 opcode constants when exported.
* Fragmentation is reassembled at the connection layer if shown.
* `MAX_PAYLOAD` limits are enforced only where code enforces them.
* RSV1 means compression only when permessage-deflate was negotiated.
* Unsupported validations must not be claimed.

## Connection Lifecycle

For connection modules, cover:

* socket listener registration
* receiver integration
* heartbeat ping/pong behavior
* abnormal closure behavior
* close frame best-effort write
* terminate/destroy behavior
* cleanup idempotency
* backpressure and drain behavior
* outbound queue caps
* compression queue ordering
* Node-only assumptions

## Events, Rooms, and Namespaces

For event socket/realtime modules, cover:

* JSON event packet shape
* ack path
* reserved event blocking
* middleware pause/resume buffering
* rooms and broadcasting
* namespace-local socket maps
* default namespace behavior
* dynamic namespace behavior
* cleanup on disconnect
* lack of schema validation

## Redis Adapter

For Redis adapter modules, cover:

* local broadcast plus Redis Pub/Sub relay
* namespace scoping
* loop protection
* readiness behavior
* ignored malformed cluster payloads
* close lifecycle
* lack of distributed presence
* lack of direct socket routing if no `direct()` method exists

## WebRTC Signaling

For WebRTC modules, cover:

* signaling only, not media server behavior
* reserved `rtc:*` events
* room/session/peer maps
* peer limit behavior
* topology option behavior
* ack response shapes
* local delivery and cross-node fallback limits
* cleanup on disconnect

## STUN

For STUN modules, cover:

* UDP helper behavior only
* Binding Request detection
* XOR-MAPPED-ADDRESS IPv4 response
* software attribute
* ignored packet stats
* unsupported transports
* lack of TURN behavior

## Browser Clients

For browser client modules, cover:

* global browser APIs required
* auto-connect behavior
* event emitter behavior
* JSON packet parsing
* ack behavior exactly as implemented
* no reconnect/queueing unless code proves it
* WebRTC DataChannel preference and WebSocket relay fallback where shown

---

# Recipes

Choose recipes that fit the target module. Relevant RawNode WebSocket recipes include:

* basic HTTP upgrade server
* origin-locked WebSocket server
* compression-enabled WebSocket connection
* manual core connection handler
* heartbeat tuning
* safe backpressure handling
* route-level WebSocket auth middleware
* event emit with acknowledgement
* rooms and broadcasts
* namespace-based chat
* middleware authorization with buffered inbound packets
* reserved event protection
* Redis-backed cross-node room broadcast
* graceful shutdown and cleanup
* WebRTC room signaling
* handling `rtc:join`, `rtc:offer`, `rtc:answer`, and `rtc:ice`
* STUN attachment to a UDP socket
* browser `RawSocketClient` connect/emit/disconnect
* deterministic WebRTC mesh client
* client-side relay fallback
* debugging malformed JSON packets
* debugging unmasked frames
* debugging payload overflow
* disabling compression for small messages

Each recipe must include:

* scenario
* code
* explanation
* gotchas
* best practices

Do not include Redis-client recipes except for the Redis room adapter.
Do not include MongoDB recipes.

---

# Troubleshooting

Include this matrix when relevant:

```md
| Symptom | Likely cause | How to confirm | Fix |
|---|---|---|---|
```

Cover relevant issues such as:

* handshake returns `400 Bad Request`
* handshake returns `426 Upgrade Required`
* handshake returns `403 Forbidden`
* route upgrade returns `404 Not Found`
* middleware returns `401 Unauthorized`
* socket closes with `1002 Protocol Error`
* socket closes with `1007 Invalid Frame Payload Data`
* socket closes with `1008 Unauthorized`
* socket closes with `1008 Unknown namespace`
* socket closes with `1008 Middleware overflow`
* socket closes with `1009 Message Too Large`
* socket closes with `1013 Backpressure overflow`
* socket emits `1006 Abnormal Closure`
* receiver emits `Protocol Error: Client frame not masked`
* receiver emits `Payload too large`
* compression negotiated incorrectly
* RSV1 frame received without compression negotiation
* event handler not firing
* JSON packet ignored
* ack callback not firing
* reserved event throws
* room broadcast not reaching sender
* namespace mismatch
* Redis adapter not ready
* Redis relay loops or ignores namespace
* distributed presence missing
* RTC join returns `BAD_JOIN`
* RTC join returns `ROOM_FULL`
* RTC signal returns `NO_SESSION` or `NO_TARGET`
* RTC signal returns `CROSS_NODE_UNAVAILABLE`
* STUN helper ignores packet
* browser client does not send because socket is not open
* Node process stays alive because sockets/timers/listeners were not cleaned up

---

# Security and Safety

Document only what the code proves.

Relevant safety topics:

* Cross-Site WebSocket Hijacking mitigation through `allowedOrigins`
* strict WebSocket version `13`
* masked client frame requirement
* `MAX_PAYLOAD` and message-size limits where enforced
* outbound queue byte caps
* middleware pause-buffer caps
* reserved event blocking
* JSON packet validation limits
* no built-in authentication unless middleware is configured
* no TLS termination unless external server provides it
* compression risks and resource cost
* credentials in headers/query may be exposed through `handshake`
* raw `send()` can transmit arbitrary string/Binary data
* room broadcasts trust `rawSend()`
* Redis Pub/Sub payloads are trusted only after minimal JSON validation
* WebRTC signaling payloads are not SDP/ICE schema-validated
* STUN helper exposes observed UDP address/port
* browser clients trust inbound event names and payloads
* cleanup on socket errors prevents post-cleanup `EPIPE` crashes
* call `close()`, `terminate()`, `disconnect()`, or adapter `close()` where applicable

---

# Compatibility and Runtime Assumptions

Document Node built-ins and browser globals actually used by the target module, such as:

* `node:events`
* `node:crypto`
* `node:zlib`
* `node:util`
* `Buffer`
* `queueMicrotask`
* timers and `unref?.()`
* Node HTTP server `upgrade` events
* Node `net.Socket`
* external Redis client imports
* browser `WebSocket`
* browser `RTCPeerConnection`
* browser `RTCDataChannel`
* UDP/dgram-compatible socket APIs

If the exact minimum Node.js version is not declared, say:

> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

State clearly when a module is:

* Node/server-only
* browser-only
* UDP-only
* dependent on external Redis bindings
* dependent on an already-created HTTP server
* dependent on an already-upgraded `WebSocketConnection`

---

# Terminology

Use WebSocket/realtime terminology only:

* RawNode WebSocket
* `rawnode-websocket`
* HTTP Upgrade
* handshake
* socket
* frame
* opcode
* FIN
* RSV1
* mask
* masking key
* payload
* close code
* close reason
* ping
* pong
* heartbeat
* compression
* permessage-deflate
* raw deflate
* receiver
* connection
* backpressure
* drain
* outbound queue
* event packet
* acknowledgement
* reserved event
* namespace
* room
* broadcast
* middleware
* plugin
* Redis adapter
* Pub/Sub relay
* WebRTC signaling
* peer
* session
* offer
* answer
* ICE candidate
* STUN
* Binding Request
* XOR-MAPPED-ADDRESS
* browser client
* DataChannel
* relay fallback

Avoid Redis-client terms except in Redis adapter documentation.
Avoid MongoDB terms entirely.

---

# Final Quality Gate

Before finishing the full documentation set, verify that the total set includes:

* table of contents
* quick start
* mental model
* lifecycle explanation
* full API reference
* options tables
* event tables
* wire packet/frame details
* close code details
* cleanup/resource lifecycle
* at least 8 relevant recipes
* troubleshooting matrix
* performance section
* security/safety notes
* compatibility assumptions
* FAQ with at least 8 direct questions
* reference appendix

If the target module is too small for some categories, explain that directly instead of inventing content.

---

# Now Generate Docs For This Module

**Module name:** `Rawnode Websocket WebRTC`

**Module path:** `src/ws/signaling/webrtc.js`

**Source code:**

```js
'use strict';

// src/ws/signaling/webrtc.js
import { EventEmitter } from 'node:events';

import { randomUUID } from 'node:crypto';

export const RTC_EVENTS = Object.freeze({
  JOIN: 'rtc:join',
  LEAVE: 'rtc:leave',

  OFFER: 'rtc:offer',
  ANSWER: 'rtc:answer',
  ICE: 'rtc:ice',

  BYE: 'rtc:bye',
  RENEGOTIATE: 'rtc:renegotiate',

  // Server -> client
  JOINED: 'rtc:joined',
  PEERS: 'rtc:peers',
  PEER_JOINED: 'rtc:peer-joined',
  PEER_LEFT: 'rtc:peer-left',
  ERROR: 'rtc:error'
});

function rtcRoomKey(room) {
  return `__rtc__:${room}`;
}

export class WebRTCSignalingHub extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = {
      enabled: options.enabled !== false,
      topology: options.topology || 'mesh', // 'mesh' | 'sfu' | 'mcu' (mesh implemented)
      maxPeers: Number.isFinite(options.maxPeers) ? options.maxPeers : 24,
      allowClientPeerId: options.allowClientPeerId !== false
    };

    this.serverId = options.serverId || randomUUID();

    // nsp.name -> room -> { sessionId, peers: Map(peerId -> socket.id), meta: Map(peerId -> meta) }
    this.sessions = new Map();
  }

  register(io) {
    this.io = io;

    // Reserve RTC events both inbound and outbound
    io.reserveEvents(Object.values(RTC_EVENTS), { inbound: true, outbound: true });

    return this;
  }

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

  onDisconnect({ nsp, socket }) {
    // Remove socket from any RTC sessions it participated in
    const nsSessions = this.sessions.get(nsp.name);
    if (!nsSessions) return;

    for (const [room, sess] of nsSessions) {
      for (const [peerId, sid] of sess.peers) {
        if (sid === socket.id) {
          sess.peers.delete(peerId);
          sess.meta.delete(peerId);

          const rtcRoom = rtcRoomKey(room);
          socket.to(rtcRoom).emit(RTC_EVENTS.PEER_LEFT, { room, peerId });

          if (sess.peers.size === 0) nsSessions.delete(room);
          break;
        }
      }
    }

    if (nsSessions.size === 0) this.sessions.delete(nsp.name);
  }

  _getSession(nspName, room) {
    if (!this.sessions.has(nspName)) this.sessions.set(nspName, new Map());
    const nsSessions = this.sessions.get(nspName);

    if (!nsSessions.has(room)) {
      nsSessions.set(room, {
        sessionId: randomUUID(),
        peers: new Map(),
        meta: new Map()
      });
    }

    return nsSessions.get(room);
  }

  _join(nsp, socket, payload, ack) {
    const room = payload?.room;
    if (!room || typeof room !== 'string') {
      if (ack) ack({ ok: false, code: 'BAD_JOIN', message: 'room is required' });
      return;
    }

    const rtcRoom = rtcRoomKey(room);
    const sess = this._getSession(nsp.name, room);

    if (sess.peers.size >= this.options.maxPeers) {
      if (ack) ack({ ok: false, code: 'ROOM_FULL' });
      return;
    }

    let peerId = (this.options.allowClientPeerId && payload?.peerId) ? String(payload.peerId) : socket.id;

    if (sess.peers.has(peerId) && sess.peers.get(peerId) !== socket.id) {
      if (ack) ack({ ok: false, code: 'PEER_ID_TAKEN', peerId });
      return;
    }

    const meta = payload?.meta ?? null;

    // Join the RTC control room (separate from app rooms)
    socket.join(rtcRoom);

    // Save mapping
    sess.peers.set(peerId, socket.id);
    sess.meta.set(peerId, meta);

    // Send peers list to joiner
    const peers = [];
    for (const [pid] of sess.peers) {
      if (pid === peerId) continue;
      peers.push({ peerId: pid, meta: sess.meta.get(pid) ?? null });
    }

    // Let others know
    socket.to(rtcRoom).emit(RTC_EVENTS.PEER_JOINED, { room, peerId, meta });

    // Reply to joiner
    const joinedPayload = {
      ok: true,
      room,
      peerId,
      sessionId: sess.sessionId,
      topology: this.options.topology,
      peers
    };

    if (ack) ack(joinedPayload);
    socket.systemEmit(RTC_EVENTS.JOINED, joinedPayload);
    socket.systemEmit(RTC_EVENTS.PEERS, { room, peers, topology: this.options.topology });
  }

  _leave(nsp, socket, payload, ack) {
    const room = payload?.room;
    if (!room || typeof room !== 'string') {
      if (ack) ack({ ok: false, code: 'BAD_LEAVE' });
      return;
    }

    const nsSessions = this.sessions.get(nsp.name);
    if (!nsSessions) {
      if (ack) ack({ ok: true });
      return;
    }

    const sess = nsSessions.get(room);
    if (!sess) {
      if (ack) ack({ ok: true });
      return;
    }

    let leftPeerId = null;
    for (const [peerId, sid] of sess.peers) {
      if (sid === socket.id) {
        leftPeerId = peerId;
        sess.peers.delete(peerId);
        sess.meta.delete(peerId);
        break;
      }
    }

    // Leave rtc room
    const rtcRoom = rtcRoomKey(room);
    socket.leave(rtcRoom);

    if (leftPeerId) {
      socket.to(rtcRoom).emit(RTC_EVENTS.PEER_LEFT, { room, peerId: leftPeerId });
    }

    if (sess.peers.size === 0) nsSessions.delete(room);
    if (nsSessions.size === 0) this.sessions.delete(nsp.name);

    if (ack) ack({ ok: true, peerId: leftPeerId });
  }

  _routeSignal(nsp, socket, event, payload, ack) {
    const room = payload?.room;
    const to = payload?.to;
    const from = payload?.from;

    if (!room || !to) {
      if (ack) ack({ ok: false, code: 'BAD_SIGNAL', message: 'room and to are required' });
      return;
    }

    const nsSessions = this.sessions.get(nsp.name);
    const sess = nsSessions?.get(room);

    if (!sess) {
      if (ack) ack({ ok: false, code: 'NO_SESSION' });
      return;
    }

    const targetSocketId = sess.peers.get(String(to));
    if (!targetSocketId) {
      if (ack) ack({ ok: false, code: 'NO_TARGET', to });
      return;
    }

    // Prefer local delivery
    const target = nsp.sockets.get(targetSocketId);
    if (target) {
      target.systemEmit(event, {
        ...payload,
        room,
        to: String(to),
        from: from ? String(from) : null
      });
      if (ack) ack({ ok: true, delivered: 'local' });
      return;
    }

    // Cross-node delivery (requires adapter with direct())
    const adapter = this.io?.adapter;
    if (adapter && typeof adapter.direct === 'function') {
      adapter.direct({
        nsp: nsp.name,
        socketId: targetSocketId,
        packet: [event, { ...payload, room, to: String(to), from: from ? String(from) : null }]
      });
      if (ack) ack({ ok: true, delivered: 'cluster' });
      return;
    }

    if (ack) ack({ ok: false, code: 'CROSS_NODE_UNAVAILABLE' });
    socket.systemEmit(RTC_EVENTS.ERROR, {
      code: 'CROSS_NODE_UNAVAILABLE',
      message: 'Target peer is not on this node and no cluster adapter is configured.'
    });
  }
}

```

Optional supporting files may be provided to resolve imports. Use them only for integration accuracy. Do not expand scope into full-package documentation unless the target module requires a narrow integration explanation.

```
```
