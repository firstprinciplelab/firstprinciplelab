# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 12 — Events, Observers, Dispatcher Integration, and Error Reference**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/client.js`
> Source status: Current source verified for this chapter. 

`TransactionChain` has a lightweight observability path rather than its own `EventEmitter` interface. Transaction events can be delivered to an observer callback, an observer object, listeners on the supplied client, and an application dispatcher. The same event can be delivered through several paths in a deterministic order.

Errors use the exported `TransactionChainError` class for target-created transaction failures. Redis errors, client errors, pool errors, slot-calculation errors, native JavaScript errors, and callback errors remain distinct unless a documented transaction path wraps them.

---

# **1. Observability Scope**

The target defines exactly these event names:

```txt
transaction:queued
transaction:exec:start
transaction:exec:success
transaction:exec:abort
transaction:exec:error
transaction:discard
transaction:lease:acquired
transaction:lease:released
transaction:lease:error
```

No event constants are exported. Event names are string contracts implemented by the current source.

The module does not define:

```txt
transaction:created
transaction:watch
transaction:watch:success
transaction:watch:error
transaction:unwatch
transaction:timeout
transaction:reset
transaction:clone
transaction:clear
transaction:dispose
transaction:retry
transaction:error
```

A timeout or AbortSignal failure can appear through `transaction:exec:error`, but there is no separate transaction timeout or abort event.

---

# **2. `TransactionChain` Is Not an EventEmitter**

`TransactionChain` does not extend `EventEmitter` and does not expose a transaction-local `.on()` registration API.

Because the constructor returns a dynamic command-capturing Proxy, this is not an event subscription:

```js
tx.on('transaction:exec:success', handler);
```

Unless an existing `on` property has been added externally, the Proxy interprets `on` as a dynamic Redis command and queues:

```js
[
  'ON',
  'transaction:exec:success',
  handler,
]
```

The same warning applies to unknown names such as:

```js
tx.emit(...);
tx.addEventListener(...);
```

Use one of the supported delivery mechanisms instead:

```txt
transaction option observer
transaction option events
supplied client EventEmitter listeners
```

The current `RawNodeRedis` client extends Node.js `EventEmitter`, so client listeners can receive transaction events when the transaction’s observability gate is enabled. 

---

# **3. Observability Options**

The relevant constructor options are:

| Option       | Normalized default | Activation rule                               | Purpose                                                          |
| ------------ | -----------------: | --------------------------------------------- | ---------------------------------------------------------------- |
| `observable` |            `false` | Enabled only when the value is exactly `true` | Enables event processing, including delivery to client listeners |
| `observer`   |             `null` | Any truthy supplied value is retained         | Function or object receiving transaction events                  |
| `events`     |             `null` | Any truthy supplied value is retained         | Application dispatcher receiving `redis:`-prefixed event names   |

The internal event gate is equivalent to:

```js
if (
  !options.observable &&
  !options.observer &&
  !options.events
) {
  return;
}
```

## **3.1 Activation matrix**

| Configuration           |          Observer path |                         Client-listener path |          Dispatcher path |
| ----------------------- | ---------------------: | -------------------------------------------: | -----------------------: |
| No relevant options     |               Disabled |                                     Disabled |                 Disabled |
| `observable: true` only | No observer configured | Enabled when matching client listeners exist | No dispatcher configured |
| `observer` only         |                Enabled |    Also eligible when client listeners exist | No dispatcher configured |
| `events` only           | No observer configured |    Also eligible when client listeners exist |                  Enabled |
| All three               |                Enabled |                                      Enabled |                  Enabled |

> **Client listeners alone do not activate events**
>
> Attaching `redis.on('transaction:exec:success', ...)` is insufficient when `observable` is false and neither `observer` nor `events` is configured.

Use:

```js
const tx = redis.multi({
  observable: true,
});
```

when client listeners are the only event destination.

---

# **4. Event-Delivery Architecture**

For every `_emit()` call that passes the activation gate, delivery occurs in this order:

```txt
construct one payload object
          │
          ▼
1. observer function or observer object method
          │
          ▼
2. matching listener(s) on the supplied client
          │
          ▼
3. application dispatcher with "redis:" prefix
```

Conceptually:

```txt
TransactionChain event
       │
       ├──► observer(event, payload)
       │
       ├──► observer[event](payload)
       │       or observer[strippedName](payload)
       │
       ├──► client.emit(event, payload)
       │
       └──► events.dispatch("redis:" + event, payload)
                 or
            events.emit("redis:" + event, payload)
```

The paths are additive. Supplying an observer does not disable matching client listeners or the dispatcher.

---

# **5. Base Event Payload**

Every event begins with this base shape:

```js
{
  id,
  transactionId,
  commandCount,
  watchedKeysCount,
  keySlots,
}
```

| Field              | Type             | Meaning                                                                  |
| ------------------ | ---------------- | ------------------------------------------------------------------------ |
| `id`               | Number           | Current transaction ID                                                   |
| `transactionId`    | Number           | Same value as `id`                                                       |
| `commandCount`     | Number           | Current `pipeline.length`, unless the event call explicitly overrides it |
| `watchedKeysCount` | Number           | Current local watched-key count, unless explicitly overridden            |
| `keySlots`         | Array of numbers | Safely calculated distinct slots, or `[]` when none can be reported      |

## **5.1 Payload merge order**

The target creates the payload with:

```js
const payload = {
  id: tx.id,
  transactionId: tx.id,
  commandCount: tx.pipeline.length,
  watchedKeysCount: tx._watchedKeys.length,
  keySlots: tx._safeSlots(),
  ...eventSpecificFields,
};
```

Event-specific fields take precedence over the base values.

For example, `transaction:discard` explicitly reports:

```js
{
  commandCount: 0,
  watchedKeysCount: 0,
  keySlots: [],
}
```

even though the same values would normally be calculated from current state.

## **5.2 `keySlots` is a best-effort summary**

Slot calculation is wrapped by the target’s non-throwing safe-slot helper.

An empty array can mean:

```txt
the transaction has no discovered keys
or
at least one key could not be converted or processed
```

It is not a definitive “keyless transaction” indicator.

## **5.3 Payloads do not include command data**

The built-in event calls do not include:

```txt
command arrays
command arguments
Redis values
raw watched keys
raw key hints
routeKey
MULTI reply
QUEUED replies
EXEC results
error object
error message
error cause
```

The events can still expose operational metadata:

```txt
transaction ID
command count
watched-key count
cluster slot numbers
lease ID
lease role
error code
duration
```

The `redact` transaction option does not transform event payloads. That option belongs to `preview()` behavior.

## **5.4 Payload object is shared and mutable**

One payload object is created and passed sequentially to every destination.

It is not:

```txt
frozen
deep-cloned
copied per listener path
protected against mutation
```

A synchronous observer can modify the payload before the supplied client and dispatcher receive it:

```js
observer(event, payload) {
  payload.customField = 'added-by-observer';
}
```

The client-listener and dispatcher paths can then see that added field.

Treat event payloads as read-only even though the source does not enforce immutability.

---

# **6. Observer Function**

## **6.1 Signature**

```js
observer(event, payload)
```

Example configuration:

```js
const tx = redis.multi({
  observer(event, payload) {
    console.log(event, payload.transactionId);
  },
});
```

| Parameter       | Meaning                                                             |
| --------------- | ------------------------------------------------------------------- |
| `event`         | Original transaction event name, such as `'transaction:exec:start'` |
| `payload`       | Base payload plus event-specific fields                             |
| Return value    | Ignored                                                             |
| Promise awaited | No                                                                  |

## **6.2 Synchronous exception isolation**

The function invocation is wrapped in `try`/`catch`.

```js
observer() {
  throw new Error('observer failure');
}
```

A synchronous error thrown by the observer is swallowed and does not, by itself, fail the transaction operation.

## **6.3 Asynchronous observer caveat**

The return value is ignored. The target does not apply:

```js
await observer(...);
Promise.resolve(observer(...)).catch(...);
```

Therefore, an async observer rejection is not handled by `TransactionChain`:

```js
const tx = redis.multi({
  observer: async () => {
    throw new Error('async observer failure');
  },
});
```

The transaction does not wait for that Promise. The rejected Promise must be handled inside the observer to avoid an unhandled rejection:

```js
const tx = redis.multi({
  observer(event, payload) {
    void reportEvent(event, payload).catch((error) => {
      console.error('Observer reporting failed:', error);
    });
  },
});
```

---

# **7. Observer Object**

Instead of a function, `observer` can be an object whose properties correspond to event names.

## **7.1 Method resolution**

The target checks two keys in this order:

```js
observer[originalEventName]
observer[eventNameWithoutFirstTransactionPrefix]
```

For:

```txt
transaction:exec:success
```

the checked properties are:

```js
observer['transaction:exec:success']
observer['exec:success']
```

## **7.2 Supported object keys**

| Original event               | Short observer key |
| ---------------------------- | ------------------ |
| `transaction:queued`         | `queued`           |
| `transaction:exec:start`     | `exec:start`       |
| `transaction:exec:success`   | `exec:success`     |
| `transaction:exec:abort`     | `exec:abort`       |
| `transaction:exec:error`     | `exec:error`       |
| `transaction:discard`        | `discard`          |
| `transaction:lease:acquired` | `lease:acquired`   |
| `transaction:lease:released` | `lease:released`   |
| `transaction:lease:error`    | `lease:error`      |

Example:

```js
const tx = redis.multi({
  observer: {
    'transaction:queued'(payload) {
      console.log('Queued:', payload.commandCount);
    },

    'exec:success'(payload) {
      console.log('Completed:', payload.transactionId);
    },

    'lease:error'(payload) {
      console.error('Lease release error:', payload.errorCode);
    },
  },
});
```

## **7.3 Invocation signature**

Object methods receive only the payload:

```js
method(payload)
```

They do not receive the event name as a second parameter.

## **7.4 Method receiver**

The selected function is assigned to a local variable and invoked as:

```js
fn(payload);
```

It is not invoked with the observer object as its receiver.

Do not depend on:

```js
this === observer
```

Use closures or arrow functions when observer state is needed:

```js
const state = {
  completed: 0,
};

const observer = {
  'exec:success': () => {
    state.completed++;
  },
};
```

## **7.5 Exact-name precedence**

The original event-name property is selected first.

If that property contains a truthy non-function value, the short-name fallback is not selected:

```js
const observer = {
  'transaction:exec:success': true,
  'exec:success': (payload) => {
    // Not selected because the first property was truthy.
  },
};
```

Use functions or omit the exact-name property.

## **7.6 Guard boundary**

The chosen method invocation is inside `try`/`catch`, so a synchronous method throw is swallowed.

Property lookup occurs before that invocation guard. Avoid getters that throw:

```js
const observer = {
  get ['transaction:exec:start']() {
    throw new Error('getter failure');
  },
};
```

Such an accessor error is not protected by the method-invocation `try` block.

As with a function observer, a returned Promise is not awaited or given a rejection handler.

---

# **8. Supplied Client EventEmitter Path**

When the transaction event path is active, the target checks whether its supplied client has:

```txt
listeners()
emit()
listenerCount()
```

The executable capability check explicitly verifies `listeners` and `emit`; it then calls `listenerCount(event)`.

When the matching listener count is greater than zero, the target invokes:

```js
client.emit(event, payload);
```

## **8.1 Event name and payload**

The client receives the original event name:

```js
redis.on('transaction:exec:success', (payload) => {
  console.log(payload.transactionId);
});
```

It does not receive the `redis:` prefix used by the dispatcher.

## **8.2 Client-listener activation**

```js
const tx = redis.multi({
  observable: true,
});
```

is required when no observer or dispatcher was supplied.

Alternatively, supplying `observer` or `events` also enables the event gate, making matching client listeners eligible.

## **8.3 No-listener optimization**

The target checks:

```js
client.listenerCount(event) > 0
```

before calling `emit()`.

When there is no listener for that exact event, the client event is not emitted.

## **8.4 Listener exception behavior**

The `client.emit()` call is wrapped in `try`/`catch`.

A synchronous exception from a client listener does not propagate through the transaction operation.

A Promise returned by an async listener is not awaited or handled by `TransactionChain`.

## **8.5 Custom-client compatibility**

The supplied client need not be a `RawNodeRedis` instance, but partial EventEmitter emulation can be unsafe.

This object passes the initial check but lacks the method subsequently called:

```js
const client = {
  listeners() {},
  emit() {},
  // listenerCount() is missing.
};
```

A custom client exposing `listeners()` and `emit()` should also provide a compatible `listenerCount()` function.

---

# **9. Application Dispatcher**

The `events` option can provide one of two interfaces:

```js
dispatcher.dispatch(name, payload)
dispatcher.emit(name, payload)
```

## **9.1 Event-name prefix**

Dispatcher events are prefixed with:

```txt
redis:
```

Examples:

| Transaction event            | Dispatcher event                   |
| ---------------------------- | ---------------------------------- |
| `transaction:queued`         | `redis:transaction:queued`         |
| `transaction:exec:start`     | `redis:transaction:exec:start`     |
| `transaction:exec:success`   | `redis:transaction:exec:success`   |
| `transaction:exec:abort`     | `redis:transaction:exec:abort`     |
| `transaction:exec:error`     | `redis:transaction:exec:error`     |
| `transaction:discard`        | `redis:transaction:discard`        |
| `transaction:lease:acquired` | `redis:transaction:lease:acquired` |
| `transaction:lease:released` | `redis:transaction:lease:released` |
| `transaction:lease:error`    | `redis:transaction:lease:error`    |

## **9.2 `dispatch()` takes precedence**

When both methods exist:

```js
dispatcher.dispatch
dispatcher.emit
```

the target uses `dispatch()`.

## **9.3 Dispatcher Promise handling**

The `dispatch()` return value is normalized through:

```js
Promise.resolve(
  dispatcher.dispatch(name, payload),
).catch(() => {});
```

Consequences:

* A synchronous `dispatch()` throw is swallowed.
* A returned rejected Promise is caught.
* Dispatcher completion is not awaited by the transaction.
* Dispatcher failure does not reject `exec()`, `discard()`, or command capture.

## **9.4 Dispatcher `emit()` handling**

When no `dispatch()` function exists and `emit()` is available, the target calls:

```js
dispatcher.emit(name, payload);
```

inside `try`/`catch`.

A synchronous throw is swallowed. Any Promise-like behavior implemented behind `emit()` is not explicitly awaited.

---

# **10. Delivery Timing and Ordering**

For one event, synchronous delivery order is:

```txt
observer
client listener(s)
dispatcher invocation
```

The transaction does not wait for:

```txt
observer-returned Promise
client-listener-returned Promise
dispatcher.dispatch() completion
```

A dispatcher’s `dispatch()` function is called before `_emit()` returns, but its asynchronous completion is detached.

This can produce the following timing:

```txt
observer starts
observer returns Promise
client listeners run
dispatcher starts
transaction continues
observer Promise later settles
dispatcher Promise later settles
```

---

# **11. Complete Event Table**

| Event                        | When it is invoked                                                  | Event-specific fields              | Local state at invocation        | Important exclusions                |
| ---------------------------- | ------------------------------------------------------------------- | ---------------------------------- | -------------------------------- | ----------------------------------- |
| `transaction:queued`         | After `command()` appends one command                               | None beyond base fields            | Usually `building` or `watching` | No command name or arguments        |
| `transaction:exec:start`     | After state becomes `executing`, before stored controls are awaited | None beyond base fields            | `executing`                      | Not emitted by empty fast path      |
| `transaction:exec:success`   | After a fulfilled non-null `EXEC` result is recorded                | `durationMs`, `aborted: false`     | `executed`                       | No result values                    |
| `transaction:exec:abort`     | After `EXEC` resolves to `null`                                     | `durationMs`, `aborted: true`      | `executed`                       | Abort is not emitted as an error    |
| `transaction:exec:error`     | After the main transaction-phase catch marks the chain failed       | `durationMs`, `errorCode`          | `failed`                         | No error object, message, or cause  |
| `transaction:discard`        | After controls settle and optional `UNWATCH` succeeds               | Base counts explicitly set to zero | `discarded`                      | Not emitted when discard fails      |
| `transaction:lease:acquired` | After a lease yields a truthy client or resource                    | `leaseId`, `role`                  | Depends on operation             | Not emitted for acquisition failure |
| `transaction:lease:released` | After `lease.release()` fulfills                                    | `leaseId`, `destroyed`             | Depends on lifecycle             | `destroyed` is the request flag     |
| `transaction:lease:error`    | When `lease.release()` rejects                                      | `leaseId`, `errorCode`             | Depends on lifecycle             | Release rejection is not rethrown   |

---

# **12. `transaction:queued`**

This event is invoked after `command()` successfully appends a command.

It applies to:

```txt
command(name, ...args)
dynamic Proxy commands
typed helpers that call command()
```

Examples include:

```js
tx.command('SET', key, value);
tx.zadd(key, score, member);
tx.set(key, value);
tx.incr(key);
```

It is not invoked by:

```txt
raw()
add()
direct pipeline mutation
```

## **12.1 Payload**

```js
{
  id,
  transactionId,
  commandCount,
  watchedKeysCount,
  keySlots,
}
```

The command itself is deliberately absent.

## **12.2 Failure timing**

The event occurs only after:

* Mutable-state validation succeeds.
* Command-limit validation succeeds.
* Command-name normalization succeeds.
* The command enters `pipeline`.

An observer or dispatcher cannot prevent the queue append by returning a value.

---

# **13. `transaction:exec:start`**

The start event occurs after:

```js
tx._state = 'executing';
```

but before:

```js
await tx._awaitControl();
```

The sequence is:

```txt
client and terminal-state checks
pre-aborted signal check
empty fast-path check
same-slot validation
state = executing
transaction:exec:start
await WATCH / UNWATCH controls
```

## **13.1 Not emitted for preflight failures**

No start event is invoked when execution rejects because of:

```txt
TX_CLIENT_MISSING_SEND_COMMAND
TX_ALREADY_EXECUTED
TX_ALREADY_DISCARDED
pre-aborted signal
TX_CLUSTER_CROSS_SLOT
supporting slot-calculation error
```

## **13.2 Empty execution exception**

A transaction with no commands and no watched keys returns through the empty fast path without invoking:

```txt
transaction:exec:start
transaction:exec:success
```

## **13.3 Control failure exception**

If a stored `WATCH` or `UNWATCH` Promise rejects:

* `transaction:exec:start` may already have been delivered.
* `transaction:exec:error` is not delivered by that path.
* State remains `executing`.
* The main execution catch is not entered.

---

# **14. `transaction:exec:success`**

This event occurs after:

```txt
EXEC reply collection fulfills
results !== null
executed flag becomes true
state becomes executed
lastResult is assigned
```

Its event-specific fields are:

```js
{
  durationMs,
  aborted: false,
}
```

The event occurs before the optional transaction lease is released.

## **14.1 Meaning of success**

Success means only:

```js
results !== null
```

The target does not inspect individual elements inside the final result array.

If the delegated client fulfills `EXEC` with:

```js
[
  'OK',
  new Error('command failed'),
]
```

the transaction still uses:

```txt
transaction:exec:success
```

because the outer result is not `null`.

---

# **15. `transaction:exec:abort`**

This event occurs when:

```js
results === null
```

The chain has already been updated to:

```txt
state          executed
isExecuted()   true
isAborted()    true
lastResult()   null
```

Its event-specific payload is:

```js
{
  durationMs,
  aborted: true,
}
```

This is the optimistic-lock conflict event.

It is not:

```txt
an AbortSignal event
a timeout event
a generic transaction error
```

The optional lease is released normally after the event.

---

# **16. `transaction:exec:error`**

The error event is invoked only from the main `exec()` catch covering the transaction reply-collection phase.

Before the event:

```txt
failed flag      true
state            failed
lastError        original caught error
leaseDirty       true
```

The payload adds:

```js
{
  durationMs,
  errorCode,
}
```

`errorCode` comes from the error that will be thrown to the caller:

* An existing `TransactionChainError` retains its code.
* Any other error is wrapped as `TX_EXEC_FAILED`.

## **16.1 Paths that produce the event**

Examples include:

```txt
MULTI Promise rejection
queued-command Promise rejection
EXEC Promise rejection
TX_TIMEOUT from the local execution race
TX_ABORTED from the local execution race
TX_LEASE_ACQUIRE_FAILED during transaction-phase sending
other delegated failures caught by the main execution try
```

## **16.2 Paths that do not produce the event**

The event is not invoked for:

```txt
preflight client validation
already-executed or already-discarded checks
initial signal-aborted check
same-slot preflight failure
stored-control rejection before the main try
nested Error values inside a fulfilled EXEC result array
discard failure
lease release failure
```

## **16.3 Error object is omitted**

The payload contains only the selected error code.

To inspect the actual rejected error, use the caller’s `catch` block:

```js
try {
  await tx.exec();
} catch (error) {
  console.error(error.code, error.cause);
}
```

`tx.lastError()` can also contain the original caught main-phase error, but it is not a complete record of every possible transaction failure.

---

# **17. `transaction:discard`**

The discard event occurs only after:

1. The pipeline has been cleared.
2. State has become `discarded`.
3. Stored controls have fulfilled.
4. `UNWATCH` has fulfilled when locally watched keys existed.
5. The local watched-key array has been cleared.

Its effective payload is:

```js
{
  id,
  transactionId,
  commandCount: 0,
  watchedKeysCount: 0,
  keySlots: [],
}
```

## **17.1 No event for repeated discard**

When `_discarded` is already true, `discard()` returns the local value:

```js
'OK'
```

without invoking another `transaction:discard` event.

## **17.2 No event for discard failure**

If a stored control or cleanup `UNWATCH` rejects:

* `discard()` rejects with `TX_DISCARD_FAILED`.
* The lease is marked dirty.
* `transaction:discard` is not invoked.
* There is no `transaction:discard:error` event.

---

# **18. Lease Events**

## **18.1 `transaction:lease:acquired`**

Invoked after:

```js
lease.client || lease.resource
```

produces a truthy execution client.

Payload additions:

```js
{
  leaseId: lease.id,
  role: lease.role || 'transaction',
}
```

The event occurs before the command that required the execution target is delegated.

Depending on the first isolated operation, local state can be:

```txt
building
watching
executing
discarded
```

No fixed state field is included.

There is no lease-acquisition error event. An acquisition failure is exposed through Promise rejection.

## **18.2 `transaction:lease:released`**

Invoked after:

```js
await lease.release({
  destroy: requestedDestroy,
});
```

fulfills.

Payload additions:

```js
{
  leaseId: lease.id,
  destroyed: requestedDestroy,
}
```

The `destroyed` field means that destructive release was requested by the transaction. It is not confirmation of the pool’s final resource disposition.

## **18.3 `transaction:lease:error`**

Invoked when `lease.release()` rejects.

Payload additions:

```js
{
  leaseId: lease.id,
  errorCode: releaseError?.code,
}
```

The release error is swallowed by `_releaseLease()` after this event path. It does not:

* Reject an otherwise successful `exec()`.
* Replace the execution error already being thrown.
* Set `lastError()`.
* Change transaction state.
* Reattach the lease.
* Provide the error object in the event payload.

Without an enabled event destination, the release failure has no target-level caller-visible signal.

---

# **19. Event Timelines**

## **19.1 Successful transaction without isolation**

```txt
transaction:queued
transaction:queued
transaction:exec:start
transaction:exec:success
```

## **19.2 Successful isolated transaction**

```txt
transaction:queued
transaction:exec:start
transaction:lease:acquired
transaction:exec:success
transaction:lease:released
```

Lease acquisition can occur earlier when `watch()` or `unwatch()` initiates an immediate control command.

## **19.3 Optimistic-lock conflict**

```txt
transaction:exec:start
transaction:exec:abort
transaction:lease:released        when a lease exists
```

## **19.4 Main execution failure**

```txt
transaction:exec:start
transaction:lease:acquired        when acquisition succeeds first
transaction:exec:error
transaction:lease:released        when dirty release succeeds
```

The release event can report:

```js
destroyed: true
```

when the default destructive error cleanup is used.

## **19.5 Release failure**

```txt
transaction:exec:success
transaction:lease:error
```

The transaction can still resolve successfully because lease release failure is not rethrown.

## **19.6 Discard**

```txt
transaction:discard
transaction:lease:released        when a lease exists
```

---

# **20. Event-Delivery Example**

The following example uses an EventEmitter-compatible local client and performs no network access.

```js
import { EventEmitter } from 'node:events';

import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

class RecordingClient extends EventEmitter {
  constructor() {
    super();

    this.options = {
      roles: {
        enabled: false,
      },
    };

    this.sent = [];
  }

  sendCommand(args) {
    this.sent.push(args.slice());

    const name = String(args[0]).toUpperCase();

    if (name === 'MULTI') {
      return Promise.resolve('OK');
    }

    if (name === 'EXEC') {
      return Promise.resolve(['OK']);
    }

    return Promise.resolve('QUEUED');
  }
}

const deliveryOrder = [];
const client = new RecordingClient();

client.on('transaction:queued', (payload) => {
  deliveryOrder.push(`client:${payload.commandCount}`);
});

client.on('transaction:exec:success', (payload) => {
  deliveryOrder.push(
    `client:success:${payload.transactionId}`,
  );
});

const dispatcher = {
  emit(name, payload) {
    deliveryOrder.push(
      `dispatcher:${name}:${payload.transactionId}`,
    );
  },
};

const tx = new TransactionChain(client, {
  isolate: false,
  observable: true,

  observer(event, payload) {
    deliveryOrder.push(
      `observer:${event}:${payload.transactionId}`,
    );
  },

  events: dispatcher,
});

try {
  tx.set('account:{42}:status', 'ready');

  const results = await tx.exec();

  console.log(results);
  // ['OK']

  console.log(client.sent);
  // [
  //   ['MULTI'],
  //   ['SET', 'account:{42}:status', 'ready'],
  //   ['EXEC']
  // ]

  console.log(deliveryOrder);
} finally {
  await tx.dispose();
}
```

For each event that reaches all configured destinations, synchronous invocation order is:

```txt
observer
client listener
dispatcher
```

The exact `deliveryOrder` list also depends on which client event names have matching listeners.

---

# **21. Dispatcher Example**

```js
import {
  TransactionChain,
} from './src/redis/skins/fluent/transaction.js';

const dispatched = [];

const dispatcher = {
  async dispatch(name, payload) {
    dispatched.push({
      name,
      transactionId: payload.transactionId,
      commandCount: payload.commandCount,
    });
  },
};

const client = {
  options: {
    roles: {
      enabled: false,
    },
  },

  sendCommand(args) {
    const name = String(args[0]).toUpperCase();

    if (name === 'MULTI') {
      return Promise.resolve('OK');
    }

    if (name === 'EXEC') {
      return Promise.resolve(['OK']);
    }

    return Promise.resolve('QUEUED');
  },
};

const tx = new TransactionChain(client, {
  isolate: false,
  events: dispatcher,
});

try {
  tx.set('account:{42}:status', 'ready');

  await tx.exec();

  console.log(dispatched.map((entry) => entry.name));
  // The list can include:
  // redis:transaction:queued
  // redis:transaction:exec:start
  // redis:transaction:exec:success
} finally {
  await tx.dispose();
}
```

`exec()` does not await completion of `dispatcher.dispatch()`. The dispatch function is invoked, and its returned Promise receives a rejection handler.

---

# **22. `TransactionChainError`**

## **22.1 Signature**

```js
new TransactionChainError(
  message,
  options = {},
)
```

## **22.2 Classification**

| Aspect                      | Contract                                       |
| --------------------------- | ---------------------------------------------- |
| API classification          | Module export                                  |
| Base class                  | `Error`                                        |
| Package-public reachability | Not established by the current source baseline |
| Default code                | `'TX_ERROR'`                                   |
| Used by target operations   | Yes                                            |
| Redis server error class    | No                                             |

## **22.3 Properties**

```js
{
  name,
  message,
  code,
  transactionId,
  command,
  commandIndex,
  cause,
  detail,
}
```

| Property        | Source behavior                                |   |             |
| --------------- | ---------------------------------------------- | - | ----------- |
| `name`          | Always `'TransactionChainError'`               |   |             |
| `message`       | Passed to the base `Error` constructor         |   |             |
| `code`          | `options.code                                  |   | 'TX_ERROR'` |
| `transactionId` | Supplied transaction ID, otherwise `undefined` |   |             |
| `command`       | Associated command name or value when supplied |   |             |
| `commandIndex`  | Supplied command index, otherwise `undefined`  |   |             |
| `cause`         | Underlying error when supplied                 |   |             |
| `detail`        | Structured detail when supplied                |   |             |

## **22.4 `commandIndex` status**

The property exists on every `TransactionChainError`, but no current `TransactionChain` error-construction path populates it.

It therefore remains:

```js
undefined
```

for all target-created errors in the current source.

## **22.5 `detail` status**

The current target populates `detail` for the local cross-slot error:

```js
{
  expectedSlot,
  actualSlot,
  keyIndex,
  key,
}
```

Other current target-created errors normally leave `detail` undefined.

## **22.6 Direct helper errors versus chain-associated errors**

Some module-level validation helpers construct `TransactionChainError` directly:

```js
new TransactionChainError(message, {
  code: 'TX_INVALID_COMMAND',
});
```

Those errors do not receive a transaction ID.

Errors created through the instance’s internal error factory receive:

```js
transactionId: tx.id
```

Consequently, not every `TX_INVALID_COMMAND` has `transactionId`.

---

# **23. Error-Propagation Mental Model**

```txt
local synchronous API
      │
      ├─ local validation failure
      │      └─► synchronous TransactionChainError
      │
      └─ immediate control send
             └─► Promise retained for later barrier

async transaction API
      │
      ├─ preflight failure
      │      └─► rejected Promise, usually no state change
      │
      ├─ stored-control failure
      │      └─► original rejection passes through
      │
      ├─ main MULTI / commands / EXEC failure
      │      ├─ existing TransactionChainError preserved
      │      └─ other error wrapped as TX_EXEC_FAILED
      │
      ├─ discard cleanup failure
      │      └─► wrapped as TX_DISCARD_FAILED
      │
      └─ lease release failure
             └─► transaction:lease:error; not rethrown
```

---

# **24. Throw Versus Rejection**

## **24.1 Synchronous APIs**

These APIs can throw synchronously:

```txt
command()
raw()
add()
dynamic Proxy command calls
typed command helpers
watch()
unwatch()
key()
keys(...) in mutation mode
slot()
slotInfo()
assertSameSlot()
clear()
clone()
reset()
```

`reset()` does not intentionally create a transaction error, but native errors remain possible if visible state has been externally corrupted.

## **24.2 Async APIs**

These APIs expose failures through rejected Promises:

```txt
watchNow()
unwatchNow()
exec()
discard()
retryOnAbort()
dispose()
[Symbol.asyncDispose]()
```

Even when an async method executes a `throw` before its first `await`, callers receive a rejected Promise.

## **24.3 Non-awaited control APIs**

`watch()` and `unwatch()` return the Proxy before delegated Redis work settles.

A delegated failure does not reject the returned Proxy. It is retained in the control-Promise ledger and can later be observed by:

```txt
watchNow()
unwatchNow()
non-empty or watched exec()
discard()
```

A no-op rejection handler is attached to each immediate control Promise to avoid an otherwise-unobserved rejection while it waits in that ledger.

---

# **25. Source-Backed Error-Code Summary**

| Code                             | Primary trigger                                                                | Exposure                                                      | State effect                         | Cause                   |
| -------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------- | ------------------------------------ | ----------------------- |
| `TX_ERROR`                       | Default code when `TransactionChainError` is constructed without another code  | Directly constructed error                                    | None inherently                      | Optional                |
| `TX_INVALID_COMMAND`             | Command name, command-array shape, helper flattening, or command-limit failure | Synchronous throw                                             | None                                 | No                      |
| `TX_WATCH_FAILED`                | `watch()` receives no non-nullish key                                          | Sync throw from `watch()`; rejected Promise from `watchNow()` | None                                 | No                      |
| `TX_CLUSTER_CROSS_SLOT`          | Discovered keys calculate to different slots                                   | Sync throw directly; rejected Promise through `exec()`        | Preflight leaves prior state         | No; structured `detail` |
| `TX_ABORTED`                     | AbortSignal is already aborted or aborts during execution race                 | Rejected Promise                                              | Preflight: unchanged; race: `failed` | No                      |
| `TX_TIMEOUT`                     | Local transaction timer wins execution race                                    | Rejected Promise                                              | `failed`                             | No                      |
| `TX_EXEC_FAILED`                 | Non-transaction error caught in main execution phase                           | Rejected `exec()` Promise                                     | `failed`                             | Yes                     |
| `TX_ALREADY_EXECUTED`            | Reuse or discard after execution                                               | Sync throw or rejected Promise                                | None                                 | No                      |
| `TX_ALREADY_DISCARDED`           | Mutation or execution after discard                                            | Sync throw or rejected Promise                                | None                                 | No                      |
| `TX_DISCARD_FAILED`              | Stored control or cleanup `UNWATCH` rejects during discard                     | Rejected Promise                                              | Remains `discarded`                  | Yes                     |
| `TX_LEASE_INVALID`               | Acquired lease has no truthy `client` or `resource`                            | Normally becomes nested cause                                 | Phase-dependent                      | No                      |
| `TX_LEASE_ACQUIRE_FAILED`        | Role acquisition rejects or lease is invalid                                   | Rejected Promise                                              | Phase-dependent                      | Yes                     |
| `TX_CLIENT_MISSING_SEND_COMMAND` | `exec()` or `discard()` client preflight lacks `sendCommand()`                 | Rejected Promise                                              | None                                 | No                      |
| `TX_INVALID_STATE`               | Ordinary mutation while executing or after failure                             | Synchronous throw                                             | None                                 | No                      |

---

# **26. `TX_ERROR`**

`TX_ERROR` is the fallback code of `TransactionChainError`:

```js
const error = new TransactionChainError(
  'Application-defined transaction error',
);

console.log(error.code);
// 'TX_ERROR'
```

No current built-in `TransactionChain` operation intentionally uses `TX_ERROR`; built-in paths supply a more specific code.

---

# **27. `TX_INVALID_COMMAND`**

`TX_INVALID_COMMAND` covers several independent local-validation failures.

## **27.1 Exact messages**

```txt
Redis command name must not be empty.

Transaction command must be a non-empty array.

HSET flat array must contain an even number of items.

HSET object form expects object, Map, or flat field/value array.

XADD pair arrays must contain [field, value].

XADD flat array must contain an even number of items.

XADD fields must be object, Map, pair array, or flat array.

Transaction command limit exceeded (<limit>).
```

## **27.2 Metadata differences**

| Trigger                    | `transactionId`        | `command`                  |
| -------------------------- | ---------------------- | -------------------------- |
| Empty command name         | `undefined`            | `undefined`                |
| Invalid raw command array  | `undefined`            | `undefined`                |
| HSET structured-form error | `undefined`            | `'HSET'`                   |
| XADD structured-form error | `undefined`            | `'XADD'`                   |
| `command()` limit exceeded | Current transaction ID | Derived input command name |
| `raw()` limit exceeded     | Current transaction ID | Normalized command name    |

All these errors occur before Redis transaction execution. They do not dirty or release a lease.

---

# **28. `TX_WATCH_FAILED`**

Exact message:

```txt
watch() requires at least one key.
```

It occurs after the watch-key input is normalized and found empty.

Rejected examples include:

```js
tx.watch();
tx.watch([]);
tx.watch(null, undefined);
```

The check occurs before:

* Keys are appended.
* State changes to `watching`.
* A route key is selected.
* A lease is acquired.
* `WATCH` is sent.

Exposure:

```txt
watch()      synchronous throw
watchNow()   rejected Promise
```

---

# **29. `TX_CLUSTER_CROSS_SLOT`**

Exact message:

```txt
Transaction keys must hash to the same Redis Cluster slot.
```

The error includes:

```js
error.detail = {
  expectedSlot,
  actualSlot,
  keyIndex,
  key,
};
```

It also includes the transaction ID.

## **29.1 Direct validation**

```js
tx.assertSameSlot();
```

throws synchronously.

## **29.2 Automatic execution validation**

```js
await tx.exec();
```

rejects before state becomes `executing`.

The error is not wrapped as `TX_EXEC_FAILED` because it occurs before the main execution catch.

## **29.3 Resource caveat**

A prior `watch()` can already have acquired a lease or sent Redis control work before the local cross-slot validation occurs.

The cross-slot rejection does not dirty or release that existing lease. Application cleanup remains necessary.

---

# **30. `TX_ABORTED`**

`TX_ABORTED` has two exact messages:

```txt
Transaction was aborted before execution.
Transaction was aborted.
```

## **30.1 Preflight abort**

When the signal is already aborted at the initial `exec()` check:

```txt
state unchanged
no MULTI created by this exec path
lease not dirtied
transaction:exec:error not emitted
```

## **30.2 Race-time abort**

When the signal aborts during the local execution race:

```txt
state = failed
lastError = TX_ABORTED error
lease marked dirty
transaction:exec:error invoked
lease released or destroyed in finally
```

A signal can also become aborted between the initial check and creation of the race Promise. In that case, the message can still be:

```txt
Transaction was aborted before execution.
```

while the rejection is processed by the main execution catch.

## **30.3 Redis cancellation**

`TX_ABORTED` is a local JavaScript rejection. It does not prove that commands already admitted to the client or Redis were canceled.

Delivery or execution can be ambiguous after transaction commands have begun.

---

# **31. `TX_TIMEOUT`**

Exact message pattern:

```txt
Transaction timed out after <ms>ms.
```

It occurs only when the local transaction timeout is positive and its timer wins the race.

The main catch then performs:

```txt
state = failed
lastError = timeout error
leaseDirty = true
transaction:exec:error with errorCode TX_TIMEOUT
```

The timeout error is already a `TransactionChainError`, so it is rethrown without conversion to `TX_EXEC_FAILED`.

The timeout does not:

```txt
withdraw socket writes
remove Redis commands
send DISCARD
prove EXEC did not execute
roll back server effects
```

---

# **32. `TX_EXEC_FAILED`**

A non-`TransactionChainError` caught in the main transaction execution phase is wrapped as:

```txt
TX_EXEC_FAILED
```

The message is:

```js
originalError.message ||
'Transaction execution failed.'
```

The original error is attached as:

```js
error.cause
```

## **32.1 Main-phase behavior**

Before the wrapper is thrown:

```txt
state       failed
lastError   original error
leaseDirty  true
```

This distinction matters:

```js
try {
  await tx.exec();
} catch (error) {
  console.log(error.code);
  // 'TX_EXEC_FAILED'

  console.log(error.cause);
  // Original delegated error.

  console.log(tx.lastError());
  // Also the original delegated error, not the wrapper.
}
```

## **32.2 Not used for existing transaction errors**

These existing `TransactionChainError` codes are preserved when caught in the main execution phase:

```txt
TX_ABORTED
TX_TIMEOUT
TX_LEASE_ACQUIRE_FAILED
other TransactionChainError instances
```

## **32.3 Not used before the main try**

A control-Promise rejection occurring before the main execution `try` passes through unchanged rather than being wrapped as `TX_EXEC_FAILED`.

---

# **33. `TX_ALREADY_EXECUTED`**

There are two exact messages.

Ordinary reuse guard:

```txt
Transaction has already been executed. Use clone() or reset().
```

Discard-specific guard:

```txt
Cannot discard a transaction that has already executed.
```

The code can arise from:

```txt
command capture after execution
key-hint mutation after execution
clear() after execution
watch() or unwatch() after execution
a second exec()
discard() after execution
```

Exposure depends on API type:

```txt
synchronous API   synchronous throw
async API         rejected Promise
```

State and resource fields are not changed by this rejection.

---

# **34. `TX_ALREADY_DISCARDED`**

Exact message:

```txt
Transaction has already been discarded. Use clone() or reset().
```

The error can arise from:

```txt
ordinary command mutation after discard
key-hint mutation after discard
watch() or unwatch() after discard
exec() after discard
clear() after discard
```

A second direct call to `discard()` is different. It is idempotent in the current implementation and resolves with:

```js
'OK'
```

rather than creating `TX_ALREADY_DISCARDED`.

---

# **35. `TX_DISCARD_FAILED`**

A discard attempt first:

```txt
clears pipeline
sets discarded flag
sets state to discarded
```

It then waits for stored controls and optionally sends `UNWATCH`.

If that try block rejects, the target throws:

```txt
TX_DISCARD_FAILED
```

The message comes from the underlying error or falls back to:

```txt
Transaction discard failed.
```

The underlying error is attached as `cause`.

## **35.1 State after failure**

```txt
state          discarded
isDiscarded()  true
pipeline       empty
leaseDirty     true
```

`lastError()` is not updated by `discard()`.

The finally block releases the lease and normally requests destruction when `destroyLeaseOnError` remains enabled.

## **35.2 Errors outside the discard try**

These failures occur before the discard catch and are not wrapped as `TX_DISCARD_FAILED`:

```txt
TX_CLIENT_MISSING_SEND_COMMAND
TX_ALREADY_EXECUTED
```

---

# **36. `TX_LEASE_INVALID`**

Exact message:

```txt
Transaction connection pool returned an invalid lease.
```

It occurs when the acquired lease has neither:

```js
lease.client
```

nor:

```js
lease.resource
```

The invalid-lease error is created inside the lease-acquisition Promise chain. The same chain immediately catches it and wraps it as:

```txt
TX_LEASE_ACQUIRE_FAILED
```

Therefore, callers normally observe:

```js
error.code === 'TX_LEASE_ACQUIRE_FAILED'
error.cause?.code === 'TX_LEASE_INVALID'
```

`TX_LEASE_INVALID` is source-visible but normally nested rather than top-level.

---

# **37. `TX_LEASE_ACQUIRE_FAILED`**

A role-acquisition failure is wrapped as:

```txt
TX_LEASE_ACQUIRE_FAILED
```

The message comes from the acquisition error or falls back to:

```txt
Failed to acquire transaction connection.
```

The underlying error is attached as `cause`.

## **37.1 Phase-dependent behavior**

| Acquisition phase                 | Resulting state and wrapping                                                           |
| --------------------------------- | -------------------------------------------------------------------------------------- |
| `watchNow()` acquisition          | Promise rejects; local state normally remains `watching`                               |
| Non-awaited `watch()` acquisition | Failure remains in stored control Promise                                              |
| `exec()` stored-control barrier   | Rejection passes through; state remains `executing`; no `transaction:exec:error`       |
| Main transaction-phase sending    | Main catch preserves `TX_LEASE_ACQUIRE_FAILED`, sets state `failed`, and dirties lease |
| `discard()` cleanup               | Wrapped again as `TX_DISCARD_FAILED`                                                   |
| `dispose()` cleanup `UNWATCH`     | Swallowed; lease marked dirty                                                          |

No `transaction:lease:error` event is emitted for acquisition failure. That event is limited to release failure.

---

# **38. `TX_CLIENT_MISSING_SEND_COMMAND`**

Exact message:

```txt
TransactionChain requires a client with sendCommand(args).
```

The explicit client assertion is used by:

```txt
exec()
discard()
```

Both are async methods, so callers receive a rejected Promise.

The check occurs before their main lifecycle state changes or cleanup `finally` blocks.

## **38.1 Immediate controls use a different path**

`watch()` and `unwatch()` do not call this explicit assertion.

When their delegated `_send()` path receives an unusable client, it can reject with a native or delegated error rather than `TX_CLIENT_MISSING_SEND_COMMAND`. That rejection is retained in the control ledger.

---

# **39. `TX_INVALID_STATE`**

There are two exact messages:

```txt
Cannot mutate a transaction while it is executing.

Cannot mutate a failed transaction. Use reset() or clone().
```

The full mutable-state guard is used by:

```txt
command()
raw()
add()
typed command helpers
dynamic Proxy commands
key()
keys(...) with arguments
clear()
```

It is not used by every public method.

In particular:

```txt
watch()
unwatch()
exec()
reset()
clone()
inspection methods
```

do not use the full mutable-state guard.

`TX_INVALID_STATE` does not itself change state or resource ownership.

---

# **40. Delegated and External Errors**

Not every failure associated with a transaction is a `TransactionChainError`.

Possible delegated categories include:

```txt
Redis reply errors
command-policy errors
command-encoding errors
connection errors
pool errors
slot-calculation errors
custom-client errors
native JavaScript conversion errors
application callback errors
```

## **40.1 Main execution phase**

A delegated non-transaction error caught during main transaction execution becomes the `cause` of `TX_EXEC_FAILED`.

## **40.2 Control phase**

A delegated error from immediate `WATCH` or `UNWATCH` can pass through unchanged through a control barrier.

## **40.3 Discard phase**

A delegated error from control waiting or cleanup `UNWATCH` becomes the `cause` of `TX_DISCARD_FAILED`.

## **40.4 Slot calculation**

Errors thrown by the supporting slot utility are not converted to `TransactionChainError` by `slot()`, `slotInfo()`, or `assertSameSlot()`.

## **40.5 Redis errors inside final results**

When the delegated client fulfills `EXEC` with an array containing one or more `Error` objects, `TransactionChain` does not create an error or reject solely because of those elements.

Applications requiring all commands to succeed must inspect the final result array.

---

# **41. Error Events Versus Promise Rejections**

The event names containing `error` are ordinary transaction event names:

```txt
transaction:exec:error
transaction:lease:error
```

They are not Node.js’s special bare event:

```txt
error
```

`TransactionChain` never emits a bare `error` event.

| Failure                             |                    Caller rejection | Transaction event          |
| ----------------------------------- | ----------------------------------: | -------------------------- |
| Main transaction-phase failure      |                                 Yes | `transaction:exec:error`   |
| Optimistic `EXEC === null`          |                                  No | `transaction:exec:abort`   |
| Lease release failure               |                                  No | `transaction:lease:error`  |
| Lease acquisition failure           |                                 Yes | No dedicated lease event   |
| WATCH failure                       | Eventually, through awaited barrier | No dedicated event         |
| UNWATCH failure                     | Eventually, through awaited barrier | No dedicated event         |
| Discard failure                     |                                 Yes | No discard-error event     |
| Cross-slot preflight failure        |                                 Yes | No execution event         |
| Invalid queued command              |                          Sync throw | No event                   |
| Error element inside `EXEC` results |               No envelope rejection | `transaction:exec:success` |

---

# **42. Error-Handling Example**

```js
import {
  TransactionChain,
  TransactionChainError,
} from './src/redis/skins/fluent/transaction.js';

const client = {
  options: {
    roles: {
      enabled: false,
    },
  },

  sendCommand() {
    return Promise.resolve('OK');
  },
};

const invalid = new TransactionChain(client, {
  isolate: false,
});

try {
  invalid.raw([]);
} catch (error) {
  if (
    error instanceof TransactionChainError &&
    error.code === 'TX_INVALID_COMMAND'
  ) {
    console.error({
      code: error.code,
      transactionId: error.transactionId,
      command: error.command,
      message: error.message,
    });
  } else {
    throw error;
  }
}

const aborted = new TransactionChain(client, {
  isolate: false,
});

const controller = new AbortController();
controller.abort();

try {
  await aborted.exec({
    signal: controller.signal,
  });
} catch (error) {
  if (
    error instanceof TransactionChainError &&
    error.code === 'TX_ABORTED'
  ) {
    console.error({
      code: error.code,
      transactionId: error.transactionId,
      state: aborted.state(),
    });
  } else {
    throw error;
  }
} finally {
  await aborted.dispose();
}
```

Behavior:

* `raw([])` throws synchronously.
* Its module-level validation error has no transaction ID.
* `exec()` returns a rejected Promise for the pre-aborted signal.
* The preflight abort leaves state as `building`.
* No Redis command is sent by the aborted execution path.

---

# **43. Observability and Error Safety Guidance**

| Concern                               | Current behavior                                        |
| ------------------------------------- | ------------------------------------------------------- |
| Event activation                      | Requires `observable`, `observer`, or `events`          |
| Client listeners only                 | Require `observable: true`                              |
| Transaction-local `.on()`             | ❌ Not implemented; Proxy can interpret it as a command  |
| Observer function                     | Receives `(event, payload)`                             |
| Observer object                       | Receives `payload` through exact or shortened event key |
| Observer receiver                     | Not bound to the observer object                        |
| Synchronous observer throw            | Swallowed                                               |
| Async observer rejection              | Not handled by the target                               |
| Client `emit()` throw                 | Swallowed                                               |
| Async client-listener rejection       | Not handled by the target                               |
| Dispatcher `dispatch()` rejection     | Caught                                                  |
| Dispatcher completion                 | Not awaited                                             |
| Dispatcher prefix                     | `redis:`                                                |
| Payload cloning                       | One mutable object is shared among delivery paths       |
| Raw command values in built-in events | Not included                                            |
| Raw keys in built-in events           | Not included                                            |
| Slot numbers                          | Included                                                |
| Error object in execution event       | Not included                                            |
| Error code in execution event         | Included                                                |
| Lease release error                   | Event only; not rethrown                                |
| Lease acquisition error event         | ❌ Not implemented                                       |
| WATCH/UNWATCH events                  | ❌ Not implemented                                       |
| Generic transaction error event       | ❌ Not implemented                                       |

---

# **44. Events and Error Invariants**

1. `TransactionChain` is not an `EventEmitter`.
2. Calling an unknown `.on()` property can queue an `ON` command.
3. The event gate is disabled unless `observable`, `observer`, or `events` is active.
4. Client listeners alone require `observable: true`.
5. Observer delivery occurs before client and dispatcher delivery.
6. An observer function receives event name and payload.
7. An observer object method receives only the payload.
8. Exact observer event keys take precedence over shortened keys.
9. Object observer methods are not called with the observer as receiver.
10. Synchronous observer invocation errors are swallowed.
11. Observer-returned Promises are not awaited or given rejection handlers.
12. Client event names retain the `transaction:` prefix.
13. Dispatcher event names receive the additional `redis:` prefix.
14. `dispatch()` takes precedence over dispatcher `emit()`.
15. Dispatcher Promise rejection is caught.
16. Dispatcher completion does not delay the transaction.
17. One mutable payload object is shared among delivery paths.
18. Every payload starts with transaction ID, counts, and safe slot summary.
19. Event-specific fields can override base payload fields.
20. Built-in events omit command arrays and result values.
21. `transaction:queued` is invoked by `command()` paths, not `raw()` or `add()`.
22. The empty execution fast path emits no execution event.
23. `transaction:exec:start` occurs before stored controls are awaited.
24. A control rejection can leave only the start event.
25. Non-null final results use `transaction:exec:success`.
26. `EXEC === null` uses `transaction:exec:abort`.
27. Nested Error results do not automatically use `transaction:exec:error`.
28. The main execution catch uses `transaction:exec:error`.
29. `transaction:discard` occurs only after successful discard cleanup.
30. Lease acquisition failure has no dedicated event.
31. Lease release failure uses `transaction:lease:error` and is not rethrown.
32. `TransactionChainError` is a module export extending `Error`.
33. `TX_ERROR` is its default code.
34. `commandIndex` exists but is not populated by current target operations.
35. Some direct `TX_INVALID_COMMAND` errors have no transaction ID.
36. `_error()`-created errors carry the transaction ID.
37. `TX_EXEC_FAILED` wraps only non-transaction errors caught in the main execution phase.
38. `lastError()` stores the original main-phase error, not necessarily the wrapper thrown to the caller.
39. `TX_DISCARD_FAILED` leaves the chain discarded and attaches its underlying cause.
40. `TX_LEASE_INVALID` normally appears as the cause of `TX_LEASE_ACQUIRE_FAILED`.
41. `TX_ABORTED` and `TX_TIMEOUT` are local errors and do not cancel admitted Redis work.
42. Preflight errors do not enter the main execution cleanup path.
43. Control-phase errors do not enter the main execution catch.
44. Redis, client, pool, slot, native, and callback errors remain distinct unless a documented wrapper applies.

Reply: “Begin Chapter 13” to continue.
