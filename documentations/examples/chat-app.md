You are the Lead Architect and Principal Maintainer of RawNode.

Using the **latest uploaded versions** of the following files as the authoritative source of truth:

* `rawnode-src-routes-full-code.txt`
* `rawnode-src-ws-full-code.txt`
* `rawnode-resources-assets-js-rawnode-ws-client-full-code.txt`
* `rawnode-resources-assets-js-reactive-full-code.txt`
* `routes/ws.js`
* `ChatController.js`
* `Controller.js`
* `WebSocketServiceProvider.js`
* `UnifiedServerServiceProvider.js`
* `ViewServiceProvider.js`
* `config/importmap.js`
* the current RawMongo source code
* the current HTTP routing, view, configuration, foundation, and service-provider implementations

implement a **complete, production-grade real-time chat application** inside the RawNode framework.

Do not merely describe or prototype the application. Produce the complete implementation, including every required backend, database, HTTP, WebSocket, frontend-routing, reactive-state, view, asset, migration, configuration, test, and integration file.

# Primary Goal

The application must prove, through a realistic end-to-end feature, that the following RawNode systems work together correctly:

1. RawNode Unified Server
2. HTTP and WebSocket traffic on the same host and port
3. WebSocket upgrade path and namespace handling
4. Backend WebSocket routing
5. Backend WebSocket controllers and middleware
6. Required acknowledgements and structured errors
7. RawSocketClient connection management
8. RawSocketClient frontend routing
9. RawNode Reactive and `domx`
10. Browser import maps
11. RawNode View with `.rnv` layouts and pages
12. RawMongo persistence
13. Room membership and broadcasting
14. Reconnection and state recovery
15. Graceful startup and shutdown
16. Observability, diagnostics, and error handling

The final result should feel like a polished, modern chat product rather than a minimal WebSocket demonstration.

# Non-Negotiable Constraints

* Use the current uploaded implementations, not remembered or older versions.
* Inspect the relevant source files before proposing code.
* Preserve all existing public APIs and current behavior.
* Do not break the existing `/chat` namespace, route names, acknowledgements, controllers, providers, or client-routing APIs.
* Extend the current implementation additively whenever possible.
* Use modern ESM syntax exclusively.
* Use primitive Node.js and existing RawNode modules only.
* Do not install additional npm packages.
* Bootstrap may be used only as browser-facing CSS and JavaScript. Prefer Bootstrap 5.3 assets through a CDN or already-vendored static files; do not install Bootstrap through npm.
* Use RawMongo for all persistent chat data.
* Use asynchronous, non-blocking operations throughout.
* Do not use synchronous filesystem operations in request, socket, message, or rendering paths.
* Do not create a second WebSocket server or a second TCP listener.
* The chat application must run through the existing Unified Server and existing WebSocket runtime.
* Respect the configured WebSocket upgrade path, expected to be `/realtime` unless the current configuration says otherwise.
* Respect the existing WebSocket namespace `/chat`.
* Use import-map aliases that actually exist in `config/importmap.js`. Do not invent aliases without adding them correctly to the import map.
* Do not use unsafe `innerHTML` rendering for user-generated chat content.
* Do not return pseudocode, abbreviated implementations, or comments such as “implementation omitted.”

# Import Map Integration

The chat layout must render the framework import map before loading application modules:

```html
<!doctype html>
<html lang="{{ lang || 'en' }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">

    <title>@yield('title', title || 'RawNode Chat')</title>

    @importmap
    @importmapPreload(['#reactivity', '#domx', '#ws-client'])

    <link rel="stylesheet" href="{{ asset('css/chat/app.css') }}">
    <script type="module" src="{{ asset('js/chat/app.js') }}"></script>
</head>
<body>
    <div id="rn-chat-layout">
        <main id="app" tabindex="-1">
            @yield('content')
        </main>
    </div>
</body>
</html>
```

The exact preload aliases must be verified against the real import-map configuration and adjusted when necessary.

Browser code should be able to use native imports such as:

```js
import domx from '#domx';
```

It should also import RawNode Reactive, RawSocketClient, and the frontend WebSocket router through their real configured aliases.

# Existing WebSocket Contract

Preserve and expand the existing backend contract:

```js
Ws.namespace('/chat', {
  name: 'ws.chat.',
}, () => {
  Ws.connection([ChatController, 'connected'])
    .name('connected');

  Ws.command('room:join', [ChatController, 'join'])
    .name('room.join')
    .ack({
      mode: 'required',
      timeoutMs: 5_000,
    })
    .maxPayload('16kb');

  Ws.command('message:send', [ChatController, 'send'])
    .name('message.send')
    .ack({
      mode: 'required',
      timeoutMs: 5_000,
    })
    .maxPayload('64kb');

  Ws.outbound('chat:ready')
    .name('ready')
    .maxPayload('8kb');

  Ws.outbound('message:new')
    .name('message.new')
    .maxPayload('64kb');

  Ws.disconnect([ChatController, 'disconnected'])
    .name('disconnected');
});
```

Extend it with a coherent production chat protocol rather than replacing it.

# Required Product Features

Implement at least the following capabilities.

## Identity and Connection

* Guest identity with a validated display name
* Optional integration with the current authenticated RawNode user when available
* Stable client identifier for reconnection
* Socket identifier and user identifier exposed through `chat:ready`
* Online, reconnecting, offline, and failed connection states
* Automatic reconnection with bounded exponential backoff and jitter
* Restoration of the previously active room after reconnection
* Duplicate-listener protection during reconnects
* Clean teardown during page unload or application disposal

## Rooms

* Default `general` room
* List available rooms
* Create a room
* Join a room
* Leave a room
* Switch between rooms
* Room member count
* Room presence updates
* Recently active rooms
* Validation of room names and descriptions
* Protection against joining nonexistent, disabled, or unauthorized rooms

## Messages

* Persist messages with RawMongo
* Load recent message history when a room is joined
* Cursor-based pagination for older messages
* Send messages with required acknowledgements
* Generate or accept an idempotency key for message submission
* Prevent accidental duplicate messages after retries or reconnects
* Edit messages
* Delete messages using a soft-delete strategy
* Broadcast new, edited, and deleted messages
* Track message delivery state on the client:

  * pending
  * acknowledged
  * delivered
  * failed
* Retry failed messages safely
* Keep client-generated temporary IDs until server acknowledgement
* Preserve message ordering
* Display timestamps
* Distinguish the current user’s messages
* Render deleted-message placeholders

## Typing and Presence

* Typing started
* Typing stopped
* Automatic typing timeout
* Multiple users typing
* User joined
* User left
* User disconnected
* Presence snapshot when entering a room
* Bounded and throttled typing traffic

## Read State

* Mark a room as read
* Broadcast read-state updates where appropriate
* Track unread counts per room
* Clear unread count when the active room is viewed

## User Interface

Create a polished Bootstrap-based responsive interface with:

* desktop and mobile layouts
* left room/sidebar panel
* room search
* active-room header
* connection-status indicator
* online-member count
* scrollable message timeline
* date separators
* message composer
* send button
* typing indicator
* empty state
* initial loading skeleton
* history-loading indicator
* reconnecting banner
* error toast or alert region
* room-creation modal
* user-profile or display-name modal
* message action menu for editing and deleting
* responsive off-canvas room list on smaller screens
* accessible labels, keyboard navigation, focus states, and ARIA live regions
* RawNode branding without making the interface look like a framework diagnostics page

Add a small optional diagnostics drawer showing:

* Unified Server connection
* WebSocket path
* namespace
* socket ID
* active room
* reconnect attempt
* messages sent
* messages received
* acknowledgements
* last round-trip time

This drawer should make it easy to prove that each RawNode layer is operating correctly.

# RawMongo Persistence

Create an appropriate persistence model using RawMongo.

At minimum, implement:

* `ChatRoom`
* `ChatMessage`

Add another model such as `ChatMembership`, `ChatReadState`, or `ChatPresence` only when it provides a clear benefit.

Use the actual RawMongo model conventions found in the uploaded source. Do not assume Mongoose-style APIs unless RawMongo supports them.

Create migrations or schema definitions with production-oriented indexes, including:

## Chat rooms

* unique normalized room identifier or slug
* active/disabled state
* creation timestamp
* recent activity timestamp

## Chat messages

* unique message ID
* room and creation-time compound index
* sender index
* idempotency-key uniqueness within the correct scope
* soft-delete fields
* edited timestamp
* cursor-pagination index

Use bounded queries and cursor pagination. Never load an entire room’s message history into memory.

# Backend Architecture

Use a clear separation similar to:

```text
app/
├── Http/
│   └── Controllers/
│       └── ChatPageController.js
├── WebSocket/
│   ├── Controllers/
│   │   └── ChatController.js
│   ├── Middleware/
│   │   ├── ResolveChatIdentity.js
│   │   ├── ChatRateLimit.js
│   │   └── ValidateChatRoom.js
│   └── Services/
│       ├── ChatService.js
│       ├── ChatPresenceService.js
│       └── ChatProtocolSerializer.js
├── Models/
│   ├── ChatRoom.js
│   └── ChatMessage.js
└── Services/
    └── ChatApplicationService.js

database/
└── migrations/
    ├── create_chat_rooms_collection.js
    └── create_chat_messages_collection.js

resources/
├── views/
│   ├── layouts/
│   │   └── chat.rnv
│   └── chat/
│       ├── index.rnv
│       └── partials/
│           ├── sidebar.rnv
│           ├── header.rnv
│           ├── messages.rnv
│           └── composer.rnv
└── assets/
    ├── css/
    │   └── chat/
    │       └── app.css
    └── js/
        └── chat/
            ├── app.js
            ├── bootstrap.js
            ├── config.js
            ├── state/
            │   └── ChatStore.js
            ├── controllers/
            │   ├── ChatController.js
            │   ├── RoomController.js
            │   └── ConnectionController.js
            ├── routes/
            │   └── ws.js
            ├── services/
            │   ├── ChatSocketService.js
            │   ├── MessageQueue.js
            │   └── NotificationService.js
            └── views/
                └── ChatView.js
```

Adjust this structure to the real conventions supported by the current project. Explain every deviation.

# Backend WebSocket Routes

Expand the `/chat` namespace with a coherent set of routes such as:

## Commands from browser to server

* `room:list`
* `room:create`
* `room:join`
* `room:leave`
* `message:history`
* `message:send`
* `message:edit`
* `message:delete`
* `typing:start`
* `typing:stop`
* `room:read`

Use required acknowledgements for operations where the client must know whether the operation succeeded.

Apply appropriate payload limits, timeouts, validation schemas, middleware, route names, metadata, and rate limits.

## Outbound events from server to browser

* `chat:ready`
* `room:list`
* `room:joined`
* `room:left`
* `room:created`
* `presence:snapshot`
* `presence:joined`
* `presence:left`
* `message:history`
* `message:new`
* `message:updated`
* `message:deleted`
* `typing:update`
* `room:read`
* `chat:error`

Register every outbound event through the backend router when required by the current route system.

# Frontend WebSocket Routing

Do not attach all inbound socket handlers directly inside `app.js`.

Use the RawSocketClient frontend-routing system and mirror the backend’s outbound protocol with frontend routes.

Create browser-side route declarations for events such as:

```js
ClientWs.namespace('/chat', () => {
  ClientWs.event('chat:ready', [ConnectionController, 'ready']);
  ClientWs.event('room:joined', [RoomController, 'joined']);
  ClientWs.event('presence:snapshot', [RoomController, 'presence']);
  ClientWs.event('message:history', [ChatController, 'history']);
  ClientWs.event('message:new', [ChatController, 'received']);
  ClientWs.event('message:updated', [ChatController, 'updated']);
  ClientWs.event('message:deleted', [ChatController, 'deleted']);
  ClientWs.event('typing:update', [ChatController, 'typing']);
  ClientWs.event('chat:error', [ConnectionController, 'error']);
});
```

The exact API must be taken from the uploaded RawSocketClient routing source. Do not invent method names or signatures.

Demonstrate:

* client controller dispatch
* frontend middleware
* route-level payload limits
* route acknowledgements where supported
* route names
* route inspection or diagnostics
* clean route compilation
* listener disposal
* prevention of duplicate route registration

# Reactive State

Use RawNode Reactive for application state.

Create a centralized chat store containing at least:

* connection state
* current user
* active room
* room collection
* message collections keyed by room
* presence keyed by room
* typing users keyed by room
* unread counts
* pending messages
* pagination cursors
* errors
* diagnostics counters

Use the actual reactive primitives supported by the uploaded implementation.

Use `domx` for safe DOM selection, event delegation, and DOM utilities where appropriate:

```js
import domx from '#domx';
```

Avoid unnecessary full-page rerenders. Update only the affected room, message, counter, typing indicator, or connection-state region.

Batch related state changes where the reactive implementation supports batching.

# HTTP and Views

Add the HTTP route required to render the chat page, for example:

```text
GET /chat
```

Use the current RawNode HTTP router and controller conventions.

Create:

* `resources/views/layouts/chat.rnv`
* `resources/views/chat/index.rnv`
* reusable `.rnv` partials where supported
* chat CSS
* browser entry module
* any required import-map additions

The page must load through RawNode View and must not require a separate frontend build process.

# Security and Abuse Protection

Implement:

* payload-size limits
* message-length limits
* display-name limits
* room-name limits
* server-side validation
* output escaping
* blocked prototype keys where relevant
* room authorization hook
* per-socket message rate limiting
* per-socket room-creation rate limiting
* bounded typing events
* idempotent sends
* origin enforcement through the existing WebSocket configuration
* redaction of sensitive information in logs
* structured client-safe errors
* generic production error messages
* detailed development diagnostics
* prevention of arbitrary HTML injection
* prevention of clients impersonating another sender
* prevention of clients selecting arbitrary server-generated IDs or timestamps

Do not trust browser-supplied user IDs, socket IDs, creation timestamps, authorization state, or delivery state.

# Performance and Non-Blocking Requirements

* All RawMongo operations must be awaited and bounded.
* Use projections where supported.
* Use cursor pagination rather than offsets for message history.
* Avoid per-message database connection creation.
* Reuse existing services and database clients.
* Avoid synchronous serialization or expensive scans in socket hot paths.
* Use bounded in-memory maps and queues.
* Add cleanup for disconnected clients, stale typing state, and temporary message state.
* Respect WebSocket backpressure behavior exposed by the current implementation.
* Do not broadcast oversized or unvalidated payloads.
* Avoid repeatedly serializing the same payload for each recipient when the WebSocket API supports shared broadcasts.
* Do not add unbounded EventEmitter listeners.
* Ensure reconnection does not duplicate handlers.
* Use `AbortSignal` or existing cancellation facilities for operations that can outlive a socket.

# Observability

Add structured logs and metrics for:

* connections
* disconnections
* active sockets
* room joins
* room leaves
* messages accepted
* messages rejected
* messages broadcast
* acknowledgement latency
* database latency
* reconnect attempts
* duplicate idempotency hits
* validation failures
* rate-limit rejections
* unexpected route errors

Use the existing RawNode logger, events, metrics, diagnostics, and provider facilities where available.

Do not expose private message contents or authentication credentials in metrics or logs.

# Failure Handling

The implementation must correctly handle:

* MongoDB unavailable during boot
* MongoDB unavailable during message submission
* WebSocket connection failure
* acknowledgement timeout
* user reconnecting during a pending send
* duplicate send after reconnect
* invalid room
* unauthorized room
* deleted room
* malformed payload
* oversized payload
* rate-limit violation
* message edit by a different user
* message delete by a different user
* client receiving an unknown event
* graceful server shutdown
* browser tab closing
* stale typing state
* route-controller exception

# Required Tests

Use the existing RawNode test utilities or `node:test`. Do not install a testing dependency.

Implement tests covering:

1. Backend route compilation
2. `/chat` namespace registration
3. Required acknowledgement behavior
4. Room joining and leaving
5. Message persistence
6. Message history pagination
7. Message broadcasting
8. Message edit authorization
9. Message delete authorization
10. Idempotent message submission
11. Payload limits
12. Validation failures
13. Rate limiting
14. Presence cleanup
15. Typing timeout cleanup
16. Frontend route compilation
17. Frontend controller dispatch
18. Reconnection without duplicate listeners
19. Pending-message reconciliation
20. Unified Server serving HTTP and WebSocket on the same port
21. Graceful shutdown without leaked listeners, timers, sockets, or database handles

# Validation and Acceptance Criteria

The completed implementation is acceptable only when all of the following can be demonstrated:

* Visiting `/chat` renders the `.rnv` application.
* The page loads Bootstrap, the RawNode import map, RawNode Reactive, `domx`, and RawSocketClient.
* The browser connects through the configured Unified Server port.
* The browser upgrades through the configured WebSocket path.
* The socket enters namespace `/chat`.
* `chat:ready` is processed through frontend routing.
* Joining `general` uses the backend `room:join` route.
* The join command returns a required acknowledgement.
* Sending a message uses `message:send`.
* The message is persisted through RawMongo.
* The sender reconciles its pending message using the acknowledgement.
* Other room members receive `message:new`.
* The event is dispatched through the frontend router and frontend controller.
* Reloading the browser restores recent room history.
* Opening two browser tabs demonstrates real-time messaging and presence.
* Disconnecting and reconnecting does not duplicate listeners or messages.
* HTTP and WebSocket traffic use the same host and port.
* The server shuts down without warnings, leaked handles, or `MaxListenersExceededWarning`.

# Required Response Structure

Produce the implementation using exactly this structure:

## 1. Current-System Findings

Summarize the relevant APIs discovered in the uploaded files:

* backend route API
* backend controller request/response API
* RawSocketClient API
* frontend-routing API
* import-map aliases
* Unified Server bindings
* RawMongo model and migration conventions
* RawNode View conventions

Clearly identify any compatibility issue found before implementation.

## 2. Final Directory Structure

Show the complete resulting chat-application tree before presenting code.

## 3. Protocol Contract

Provide a table containing:

* direction
* namespace
* event or command
* acknowledgement policy
* payload limit
* controller action
* broadcast target
* persistence behavior

## 4. Database Design

Explain the models, fields, indexes, pagination strategy, idempotency strategy, and retention policy.

## 5. Backend Implementation

Provide all backend files and modifications.

## 6. Frontend Implementation

Provide all browser routes, controllers, state, services, views, CSS, and bootstrap code.

## 7. Import Map and View Integration

Show all required import-map and `.rnv` integration changes.

## 8. Configuration

Provide every required configuration and `.env.example` addition without exposing secrets.

## 9. Tests

Provide the complete test files.

## 10. Run and Verification Procedure

Provide exact commands and browser steps needed to run and verify the application.

## 11. Acceptance Checklist

Map each acceptance criterion to the file or test that proves it.

# Mandatory Code-Change Format

For every modification to an existing file, use this exact format:

**File**: `path/to/file.js`

**Anchor**: Locate this exact line or block:

```js
// exact existing source
```

**Action**: Replace it with:

or:

**Action**: Insert before it:

or:

**Action**: Insert after it:

**Payload**:

```js
// complete production-ready code
```

For every new file, use:

**File**: `path/to/new/file.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
// complete production-ready file
```

Never use line numbers.

Never use vague placement instructions such as “near the top,” “inside the class,” or “around this method.”

Every anchor must be copied exactly from the current uploaded source.

# Final Quality Standard

The result must be:

* fully functional
* production-oriented
* enterprise-ready
* zero-backend-dependency
* ESM-native
* non-blocking
* bounded under load
* secure by default
* observable
* reconnect-safe
* idempotent
* testable
* visually polished
* consistent with current RawNode conventions

The purpose is not merely to build a chat page. The purpose is to create a convincing integration showcase proving that RawNode Unified, HTTP, WebSocket, backend routing, frontend WebSocket routing, RawSocketClient, RawNode Reactive, `domx`, RawNode View, import maps, service providers, and RawMongo operate together as one cohesive framework.
