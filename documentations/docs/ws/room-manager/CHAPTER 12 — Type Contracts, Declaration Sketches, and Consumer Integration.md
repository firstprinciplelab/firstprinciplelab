# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 12 — Type Contracts, Declaration Sketches, and Consumer Integration**

## *(Production-Grade, Enterprise-Level Documentation)*

> Note
> Some previously uploaded files may no longer be available through the file-search index. This chapter relies on the `RoomManager` source behavior already established in Chapters 1–11. Re-upload the source bundle if future chapters need fresh index-based validation.

# **1. Chapter Summary**

This chapter translates the JavaScript implementation of `RoomManager` into practical type contracts for consumers, adapter authors, and maintainers. The source module itself is JavaScript, not TypeScript. The declarations and interfaces below are documentation aids only; they describe the behavior proven by the implementation without adding new runtime APIs.

`RoomManager` stores local rooms as `Map` entries, stores members in `Set` instances, and broadcasts raw messages through `socket.rawSend(message)`.

---

# **2. Runtime Source Contract**

The actual runtime contract is:

```js
export class RoomManager {
  constructor() {
    this.rooms = new Map(); // room -> Set<EventSocket>
  }

  join(room, socket) {
    if (!this.rooms.has(room)) this.rooms.set(room, new Set());
    this.rooms.get(room).add(socket);
  }

  leave(room, socket) {
    if (!this.rooms.has(room)) return;
    const set = this.rooms.get(room);
    set.delete(socket);
    if (set.size === 0) this.rooms.delete(room);
  }

  leaveAll(socket) {
    for (const [room, set] of this.rooms) {
      if (set.has(socket)) {
        set.delete(socket);
        if (set.size === 0) this.rooms.delete(room);
      }
    }
  }

  has(room, socket) {
    const set = this.rooms.get(room);
    return !!set && set.has(socket);
  }

  size(room) {
    const set = this.rooms.get(room);
    return set ? set.size : 0;
  }

  members(room) {
    const set = this.rooms.get(room);
    return set ? Array.from(set) : [];
  }

  allRooms() {
    return Array.from(this.rooms.keys());
  }

  broadcast(room, message, senderSocket = null) {
    const set = this.rooms.get(room);
    if (!set) return;

    for (const socket of set) {
      if (senderSocket && socket === senderSocket) continue;
      socket.rawSend(message);
    }
  }
}
```

The rest of this chapter describes type-level representations of that runtime behavior.

---

# **3. Minimal Type Model**

A minimal TypeScript-style model is:

```ts
type RoomKey = unknown;

interface RoomSocket {
  rawSend(message: unknown): unknown;
}

declare class RoomManager {
  rooms: Map<RoomKey, Set<RoomSocket>>;

  constructor();

  join(room: RoomKey, socket: RoomSocket): void;
  leave(room: RoomKey, socket: RoomSocket): void;
  leaveAll(socket: RoomSocket): void;

  has(room: RoomKey, socket: RoomSocket): boolean;
  size(room: RoomKey): number;
  members(room: RoomKey): RoomSocket[];
  allRooms(): RoomKey[];

  broadcast(
    room: RoomKey,
    message: unknown,
    senderSocket?: RoomSocket | null
  ): void;
}
```

> Important
> This is a documentation sketch. The actual source does not enforce `RoomSocket` at join time. A non-socket object can be added and will only fail later if `broadcast()` tries to call a missing `rawSend()` method.

---

# **4. Practical `.d.ts` Declaration Sketch**

If a consumer wants type declarations for the JavaScript module, this is the closest source-faithful shape:

```ts
export type RoomKey = unknown;

export interface RoomLikeSocket {
  rawSend(message: unknown): unknown;
}

export declare class RoomManager<
  TSocket extends RoomLikeSocket = RoomLikeSocket,
  TRoom = RoomKey
> {
  rooms: Map<TRoom, Set<TSocket>>;

  constructor();

  join(room: TRoom, socket: TSocket): void;
  leave(room: TRoom, socket: TSocket): void;
  leaveAll(socket: TSocket): void;

  has(room: TRoom, socket: TSocket): boolean;
  size(room: TRoom): number;
  members(room: TRoom): TSocket[];
  allRooms(): TRoom[];

  broadcast(
    room: TRoom,
    message: unknown,
    senderSocket?: TSocket | null
  ): void;
}
```

## **Why `unknown` for `message`?**

`RoomManager` forwards `message` unchanged:

```js
socket.rawSend(message);
```

It does not require the message to be a string, `Buffer`, object, array, or JSON packet. The accepted message type is determined by the stored socket’s `rawSend()` implementation.

---

# **5. Stricter Application-Level Type Model**

Application code usually knows more than `RoomManager` does. For example, most event-layer usage uses string room names and serialized event packets.

```ts
type AppRoom = string;
type EventPacket = string;

interface AppEventSocket {
  id: string;
  rawSend(message: EventPacket): boolean | void;
}

type AppRoomManager = RoomManager<AppEventSocket, AppRoom>;
```

Example usage:

```ts
const rooms: AppRoomManager = new RoomManager<AppEventSocket, AppRoom>();

const socket: AppEventSocket = {
  id: 'socket-1',
  rawSend(message) {
    console.log(message);
    return true;
  }
};

rooms.join('lobby', socket);

rooms.broadcast(
  'lobby',
  JSON.stringify(['server:notice', { text: 'hello' }])
);
```

This stricter type model is an application convention. The runtime module itself does not validate that room keys are strings or that messages are strings.

---

# **6. Type Contract for Room Keys**

## **Runtime Behavior**

`RoomManager` accepts the `room` argument directly as a JavaScript `Map` key.

That means these are all valid at runtime:

```js
rooms.join('lobby', socket);
rooms.join(42, socket);
rooms.join(Symbol.for('room'), socket);
rooms.join({ name: 'lobby' }, socket);
```

## **Recommended Consumer Type**

For most application code:

```ts
type RoomName = string;
```

Recommended naming helpers:

```ts
type TenantId = string;
type UserId = string;
type ProjectId = string;

function tenantLobbyRoom(tenantId: TenantId): RoomName {
  return `tenant:${tenantId}:lobby`;
}

function userRoom(userId: UserId): RoomName {
  return `user:${userId}`;
}

function projectRoom(projectId: ProjectId): RoomName {
  return `project:${projectId}`;
}
```

## **Why Prefer Strings**

| Reason               | Explanation                                      |
| -------------------- | ------------------------------------------------ |
| Predictable lookup   | Same string value resolves to the same `Map` key |
| Easier logging       | Room names can be printed and searched           |
| Safer metrics        | Room names can be counted and grouped            |
| Easier authorization | Prefixes can encode tenant/project/user scope    |

Object room keys are reference-based:

```js
const a = { name: 'lobby' };
const b = { name: 'lobby' };

rooms.join(a, socket);

rooms.has(a, socket); // true
rooms.has(b, socket); // false
```

---

# **7. Type Contract for Sockets**

## **Minimum Runtime Shape**

The only method `RoomManager.broadcast()` calls is:

```js
socket.rawSend(message);
```

So the minimum socket-like shape is:

```ts
interface RoomLikeSocket {
  rawSend(message: unknown): unknown;
}
```

## **Common Event-Layer Shape**

A higher-level socket may include more fields:

```ts
interface EventLayerSocket {
  id: string;
  nsp?: string;
  connected?: boolean;
  rawSend(message: string | Buffer): boolean | void;
}
```

> Note
> `RoomManager` does not read `id`, `nsp`, `connected`, or any metadata field. These are useful to application code and adjacent modules, not to the manager itself.

## **Invalid Runtime Shape**

This object can be joined:

```js
rooms.join('lobby', { id: 'bad' });
```

But broadcasting can fail:

```js
rooms.broadcast('lobby', 'hello');
// Runtime error because rawSend is missing
```

Use a guard before joining when using direct `RoomManager` access:

```ts
function isRoomLikeSocket(value: unknown): value is RoomLikeSocket {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { rawSend?: unknown }).rawSend === 'function'
  );
}
```

---

# **8. Type Contract for Messages**

`RoomManager` does not define a message protocol.

## **Runtime-Permitted Message Values**

```js
rooms.broadcast('room', 'plain string');
rooms.broadcast('room', JSON.stringify(['event', { ok: true }]));
rooms.broadcast('room', Buffer.from('binary'));
rooms.broadcast('room', { custom: 'object' });
rooms.broadcast('room', ['event', { ok: true }]);
```

The message is passed unchanged to `rawSend()`.

## **Application-Level Event Packet Type**

For event-layer usage:

```ts
type EventName = string;
type EventData = unknown;
type AckId = number;

type EventEnvelope =
  | [EventName, EventData]
  | [EventName, EventData, AckId];

type SerializedEventEnvelope = string;
```

Example packet creator:

```ts
function eventPacket(event: string, data: unknown): SerializedEventEnvelope {
  return JSON.stringify([event, data]);
}
```

Then:

```ts
rooms.broadcast('lobby', eventPacket('chat:message', { text: 'hello' }));
```

> Important
> Packet creation is outside `RoomManager`. The manager does not call `JSON.stringify()`.

---

# **9. Generic Type Examples**

## **9.1 String Rooms, String Messages**

```ts
interface StringSocket {
  id: string;
  rawSend(message: string): void;
}

const rooms = new RoomManager<StringSocket, string>();
```

Usage:

```ts
rooms.join('lobby', socket);
rooms.broadcast('lobby', JSON.stringify(['notice', { ok: true }]));
```

## **9.2 Numeric Room IDs**

Runtime allows this because `Map` keys can be numbers:

```ts
const rooms = new RoomManager<RoomLikeSocket, number>();

rooms.join(1001, socket);
rooms.broadcast(1001, 'hello');
```

This is valid as a typed convention, although string room names are usually easier to operate.

## **9.3 Symbol Room Keys**

Runtime allows symbols:

```ts
const INTERNAL_ROOM = Symbol('internal-room');

const rooms = new RoomManager<RoomLikeSocket, symbol>();

rooms.join(INTERNAL_ROOM, socket);
rooms.broadcast(INTERNAL_ROOM, 'internal notice');
```

Use with care. Symbol keys are harder to expose in logs and metrics.

---

# **10. Method-Level Type Details**

## **10.1 `constructor()`**

```ts
constructor()
```

| Type Detail | Value                             |
| ----------- | --------------------------------- |
| Parameters  | None                              |
| Return      | `RoomManager` instance            |
| Initializes | `rooms: Map<TRoom, Set<TSocket>>` |
| Throws      | No explicit source-level throw    |

---

## **10.2 `join(room, socket)`**

```ts
join(room: TRoom, socket: TSocket): void
```

| Type Detail        | Value                                    |
| ------------------ | ---------------------------------------- |
| `room`             | Room key                                 |
| `socket`           | Socket object to store                   |
| Return             | `void`                                   |
| Runtime validation | None                                     |
| State change       | Creates missing room set and adds socket |

Important:

```ts
rooms.join('lobby', socket); // returns void, not this
```

---

## **10.3 `leave(room, socket)`**

```ts
leave(room: TRoom, socket: TSocket): void
```

| Type Detail  | Value                                    |
| ------------ | ---------------------------------------- |
| `room`       | Room key                                 |
| `socket`     | Exact socket reference to remove         |
| Return       | `void`                                   |
| Missing room | No-op                                    |
| State change | Removes socket and deletes room if empty |

---

## **10.4 `leaveAll(socket)`**

```ts
leaveAll(socket: TSocket): void
```

| Type Detail  | Value                                      |
| ------------ | ------------------------------------------ |
| `socket`     | Exact socket reference to remove           |
| Return       | `void`                                     |
| Scan scope   | Every room in the manager                  |
| State change | Removes socket from all matching room sets |

---

## **10.5 `has(room, socket)`**

```ts
has(room: TRoom, socket: TSocket): boolean
```

| Type Detail  | Value                                       |
| ------------ | ------------------------------------------- |
| Return       | `true` if exact socket reference is in room |
| Missing room | `false`                                     |
| Comparison   | `Set.has(socket)`                           |

---

## **10.6 `size(room)`**

```ts
size(room: TRoom): number
```

| Type Detail  | Value        |
| ------------ | ------------ |
| Return       | Member count |
| Missing room | `0`          |
| Side effects | None         |

---

## **10.7 `members(room)`**

```ts
members(room: TRoom): TSocket[]
```

| Type Detail            | Value                     |
| ---------------------- | ------------------------- |
| Return                 | Snapshot array of sockets |
| Missing room           | `[]`                      |
| Live set returned?     | No                        |
| Socket objects cloned? | No, references are copied |

---

## **10.8 `allRooms()`**

```ts
allRooms(): TRoom[]
```

| Type Detail        | Value                              |
| ------------------ | ---------------------------------- |
| Return             | Snapshot array of room keys        |
| Missing rooms      | Empty array when registry is empty |
| Live map returned? | No                                 |

---

## **10.9 `broadcast(room, message, senderSocket = null)`**

```ts
broadcast(
  room: TRoom,
  message: unknown,
  senderSocket?: TSocket | null
): void
```

| Type Detail    | Value                                   |
| -------------- | --------------------------------------- |
| `room`         | Target room key                         |
| `message`      | Raw value forwarded to `rawSend()`      |
| `senderSocket` | Optional exact socket reference to skip |
| Return         | `void`                                  |
| Missing room   | No-op                                   |
| Error behavior | `rawSend()` errors propagate            |

---

# **11. Interface Contract for Custom Adapters**

Custom adapters that extend `RoomManager` should preserve this interface:

```ts
interface RoomAdapter<TSocket, TRoom, TMessage = unknown> {
  join(room: TRoom, socket: TSocket): void;
  leave(room: TRoom, socket: TSocket): void;
  leaveAll(socket: TSocket): void;

  has(room: TRoom, socket: TSocket): boolean;
  size(room: TRoom): number;
  members(room: TRoom): TSocket[];
  allRooms(): TRoom[];

  broadcast(
    room: TRoom,
    message: TMessage,
    senderSocket?: TSocket | null
  ): void;
}
```

Adapter authors should keep:

```ts
broadcast(room, message, senderSocket = null): void
```

compatible with the base class, even if the adapter also performs relay or instrumentation.

---

# **12. Subclass Typing Pattern**

```ts
class InstrumentedRoomManager<
  TSocket extends RoomLikeSocket,
  TRoom = string
> extends RoomManager<TSocket, TRoom> {
  broadcastCount = 0;

  broadcast(room: TRoom, message: unknown, senderSocket: TSocket | null = null): void {
    this.broadcastCount += 1;
    super.broadcast(room, message, senderSocket);
  }
}
```

## **Compatibility Rules**

| Rule                                                   | Reason                                                           |
| ------------------------------------------------------ | ---------------------------------------------------------------- |
| Keep the same method names                             | `EventSocket` delegates by name                                  |
| Keep `broadcast()` argument order                      | Callers pass `room`, `message`, `senderSocket`                   |
| Keep sender default compatible                         | Base default is `null`                                           |
| Preserve local delivery                                | Call `super.broadcast()` unless intentionally replacing behavior |
| Do not make methods async without a compatibility plan | Base methods return `void`                                       |

---

# **13. Wrapper Typing Pattern**

A wrapper can enforce stricter application rules without changing the base class.

```ts
class StringRoomManager<TSocket extends RoomLikeSocket> {
  constructor(private readonly inner = new RoomManager<TSocket, string>()) {}

  join(room: string, socket: TSocket): void {
    this.inner.join(this.normalize(room), socket);
  }

  leave(room: string, socket: TSocket): void {
    this.inner.leave(this.normalize(room), socket);
  }

  leaveAll(socket: TSocket): void {
    this.inner.leaveAll(socket);
  }

  has(room: string, socket: TSocket): boolean {
    return this.inner.has(this.normalize(room), socket);
  }

  size(room: string): number {
    return this.inner.size(this.normalize(room));
  }

  members(room: string): TSocket[] {
    return this.inner.members(this.normalize(room));
  }

  allRooms(): string[] {
    return this.inner.allRooms();
  }

  broadcast(room: string, message: unknown, senderSocket: TSocket | null = null): void {
    this.inner.broadcast(this.normalize(room), message, senderSocket);
  }

  private normalize(room: string): string {
    if (room.length < 1 || room.length > 128) {
      throw new RangeError('invalid room length');
    }

    return room;
  }
}
```

This wrapper changes application behavior by validating rooms, but it does not alter `RoomManager` itself.

---

# **14. Chainability Type Boundary**

`RoomManager` mutating methods are not chainable.

This is invalid:

```ts
rooms
  .join('lobby', socket)
  .broadcast('lobby', 'hello');
```

`join()` returns `void`.

Correct:

```ts
rooms.join('lobby', socket);
rooms.broadcast('lobby', 'hello');
```

Higher-level `EventSocket.join(room)` may return `this`, but that chainability is not part of `RoomManager`.

---

# **15. Type-Safe Sender Exclusion**

Sender exclusion requires the same object reference.

```ts
const alice = makeSocket('alice');
const clone = makeSocket('alice');

rooms.join('lobby', alice);

rooms.broadcast('lobby', 'hello', clone);
```

`alice` receives the message because `clone !== alice`.

A type-safe helper can reduce mistakes:

```ts
function broadcastExcept<TSocket extends RoomLikeSocket, TRoom>(
  rooms: RoomManager<TSocket, TRoom>,
  room: TRoom,
  message: unknown,
  sender: TSocket
): void {
  rooms.broadcast(room, message, sender);
}
```

This helper does not change runtime behavior. It only makes the sender argument explicit.

---

# **16. Safe Runtime Guards**

Because JavaScript does not enforce types at runtime, direct users may add guards.

## **16.1 Room Name Guard**

```ts
function assertRoomName(room: unknown): asserts room is string {
  if (typeof room !== 'string') {
    throw new TypeError('room must be a string');
  }

  if (room.length < 1 || room.length > 128) {
    throw new RangeError('room length must be between 1 and 128 characters');
  }

  if (!/^[a-zA-Z0-9:_-]+$/.test(room)) {
    throw new Error('room contains unsupported characters');
  }
}
```

## **16.2 Socket Guard**

```ts
function assertRoomSocket(value: unknown): asserts value is RoomLikeSocket {
  if (
    typeof value !== 'object' ||
    value === null ||
    typeof (value as { rawSend?: unknown }).rawSend !== 'function'
  ) {
    throw new TypeError('socket must provide rawSend(message)');
  }
}
```

## **16.3 Guarded Join**

```ts
function guardedJoin(
  rooms: RoomManager<RoomLikeSocket, string>,
  room: unknown,
  socket: unknown
): void {
  assertRoomName(room);
  assertRoomSocket(socket);

  rooms.join(room, socket);
}
```

> Note
> These guards are application-level patterns. The source module does not include them.

---

# **17. Compatibility With JavaScript Consumers**

JavaScript consumers can use JSDoc annotations for editor support.

```js
/**
 * @typedef {{ rawSend(message: unknown): unknown }} RoomLikeSocket
 */

/**
 * @type {import('./src/ws/skins/events/room-manager.js').RoomManager}
 */
const rooms = new RoomManager();
```

A local JSDoc-friendly wrapper:

```js
/**
 * @param {RoomManager} rooms
 * @param {string} room
 * @param {RoomLikeSocket} socket
 */
function joinRoom(rooms, room, socket) {
  rooms.join(room, socket);
}
```

This adds editor guidance but does not change runtime behavior.

---

# **18. Consumer Mistakes Types Can Prevent**

| Mistake                                 | Type Strategy                                     |
| --------------------------------------- | ------------------------------------------------- |
| Passing object room keys accidentally   | Type rooms as `string`                            |
| Joining non-socket objects              | Require `rawSend(message)` in socket interface    |
| Expecting `join()` to be chainable      | Method returns `void`                             |
| Passing sender by socket ID             | Require `senderSocket` to be socket object        |
| Passing unencoded event arrays          | Type broadcast message as `string` in app wrapper |
| Assuming `members()` returns a `Set`    | Type return as `TSocket[]`                        |
| Assuming `allRooms()` returns live keys | Type return as `TRoom[]`                          |
| Assuming broadcast is async             | Type return as `void`                             |

---

# **19. Consumer Mistakes Types Cannot Prevent Alone**

| Mistake                              | Why Types Are Not Enough           |
| ------------------------------------ | ---------------------------------- |
| Unauthorized room join               | Requires runtime authorization     |
| Cross-tenant room collision          | Requires naming policy             |
| Stale sockets after disconnect       | Requires cleanup flow              |
| Broken `rawSend()` implementation    | Requires runtime testing           |
| `rawSend()` throws                   | Requires error policy              |
| Broadcast to wrong namespace manager | Requires integration discipline    |
| Assuming cross-node delivery         | Requires adapter/deployment choice |
| Distributed presence assumptions     | Requires separate presence system  |

---

# **20. Recommended Declaration Comments**

If maintaining a `.d.ts` file, include comments that preserve the module’s boundaries:

```ts
export interface RoomLikeSocket {
  /**
   * Sends a raw message. RoomManager does not serialize, validate,
   * buffer, retry, or catch errors from this call.
   */
  rawSend(message: unknown): unknown;
}

export declare class RoomManager<
  TSocket extends RoomLikeSocket = RoomLikeSocket,
  TRoom = unknown
> {
  /**
   * Local in-memory room registry.
   * Keys are room identifiers. Values are sets of socket object references.
   */
  rooms: Map<TRoom, Set<TSocket>>;

  /**
   * Adds socket to room, creating the room set if needed.
   */
  join(room: TRoom, socket: TSocket): void;

  /**
   * Removes socket from room. Deletes the room if it becomes empty.
   */
  leave(room: TRoom, socket: TSocket): void;

  /**
   * Removes socket from every local room.
   */
  leaveAll(socket: TSocket): void;

  /**
   * Returns true only when the exact socket object is in the room.
   */
  has(room: TRoom, socket: TSocket): boolean;

  /**
   * Returns the local member count for room, or 0 if missing.
   */
  size(room: TRoom): number;

  /**
   * Returns a snapshot array of local room members.
   */
  members(room: TRoom): TSocket[];

  /**
   * Returns a snapshot array of local room keys.
   */
  allRooms(): TRoom[];

  /**
   * Sends message to all local room members, optionally excluding
   * the exact senderSocket object reference.
   */
  broadcast(room: TRoom, message: unknown, senderSocket?: TSocket | null): void;
}
```

---

# **21. Type Contract Summary**

| Runtime Feature     | Type Representation                             |                                       |
| ------------------- | ----------------------------------------------- | ------------------------------------- |
| Local room registry | `Map<TRoom, Set<TSocket>>`                      |                                       |
| Room key            | Generic `TRoom`, often `string` in apps         |                                       |
| Socket member       | `TSocket extends { rawSend(message): unknown }` |                                       |
| Raw message         | `unknown` unless app narrows it                 |                                       |
| Join return         | `void`                                          |                                       |
| Leave return        | `void`                                          |                                       |
| Membership check    | `boolean`                                       |                                       |
| Members list        | `TSocket[]` snapshot                            |                                       |
| Room list           | `TRoom[]` snapshot                              |                                       |
| Broadcast return    | `void`                                          |                                       |
| Sender exclusion    | `TSocket                                        | null`, object-reference runtime check |

---

# **22. Final Guidance**

Use broad types when describing the raw module:

```ts
RoomManager<RoomLikeSocket, unknown>
```

Use stricter types at the application boundary:

```ts
RoomManager<AppEventSocket, string>
```

Keep validation, authorization, serialization, presence, backpressure, and distributed relay outside the base type contract unless the source module is intentionally changed. The type declarations should document what `RoomManager` actually does: local membership management and raw broadcast through `rawSend()`.

Reply: “Begin Chapter 13” to continue.
