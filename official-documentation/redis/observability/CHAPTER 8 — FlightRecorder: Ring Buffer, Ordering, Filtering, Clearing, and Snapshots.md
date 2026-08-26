# **RawNode Redis — Observability Documentation**

## **CHAPTER 8 — `FlightRecorder`: Ring Buffer, Ordering, Filtering, Clearing, and Snapshots**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Chapter focus: `src/redis/observability/FlightRecorder.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter. 

# **1. Introduction**

`FlightRecorder` is RawNode Redis Observability’s bounded, in-memory diagnostic-history component.

It retains a configurable number of recent records in an array-backed ring buffer and exposes them in newest-first order.

Its public API is:

```js
new FlightRecorder(options = {})

record(type, data = null)
recent(limit = this.size, predicate = null)
clear()
snapshot(limit = Math.min(this.size, 100))
```

Each successful record contains:

```js
{
  sequence,
  type,
  at,
  data,
}
```

The outer event object is shallow-frozen. Its `data` value is retained as supplied and is not cloned or recursively frozen.

`FlightRecorder` does not:

* Persist records.
* Write log files.
* Export records over a network.
* Emit `EventEmitter` events.
* Apply a data schema.
* Redact sensitive values.
* Expire records by age.
* Create Redis commands.
* Open a Redis connection.

> **Core operating model**
>
> Callers explicitly append diagnostic records. The recorder retains up to its configured record count, overwrites the oldest retained record when full, and returns newly allocated arrays containing references to the retained event objects.

---

# **2. What Problem Does `FlightRecorder` Solve?**

Aggregate metrics can report how often something happened, but they generally cannot reconstruct the order and selected details of the most recent operations.

## **2.1 Challenge 1 — Counters do not explain recent history**

A metric may report:

```txt
command_errors_total = 12
```

That value does not identify:

* Which errors happened most recently.
* Their ordering.
* Their associated command names.
* Their selected diagnostic details.
* Their correlation context.

A short event history can retain those details without requiring a persistent logging backend.

## **2.2 Challenge 2 — An unrestricted event array can grow indefinitely**

This pattern has no built-in retention bound:

```js
const history = [];

history.push(event);
```

A long-lived process can accumulate an unbounded number of entries.

`FlightRecorder` instead stores records in a fixed-capacity ring when configured with a valid positive integer limit.

## **2.3 Challenge 3 — Operators usually need the newest events first**

During failure investigation, the most recent event is commonly the most relevant.

The recorder returns:

```txt
newest
next newest
...
oldest retained
```

It does not require callers to reverse a chronological array.

## **2.4 Challenge 4 — Diagnostic filtering should not alter retained history**

Callers may need only records matching a condition, such as:

```txt
command errors
timeouts
pipeline events
one command name
one request context
```

`recent()` accepts an optional predicate and builds a filtered result without deleting nonmatching retained records.

---

# **`FlightRecorder` addresses these concerns with a small bounded-history model.**

## **✓ Fixed-capacity retention**

When full, the next record replaces the oldest retained slot.

## **✓ Monotonically increasing record sequence under normal successful calls**

Each successful `record()` assigns the next sequence number.

## **✓ Newest-first retrieval**

`recent()` walks backward from the most recently written slot.

## **✓ Optional predicate filtering**

The result limit applies to accepted matches rather than merely to the first inspected entries.

## **✓ Explicit clearing**

`clear()` removes the recorder’s retained history while preserving sequence continuity.

## **✓ Pull-based snapshots**

No output is generated until `recent()` or `snapshot()` is called.

---

# **3. Responsibility Boundary**

| Capability                            | Status                              |
| ------------------------------------- | ----------------------------------- |
| Bounded record-count retention        | ✅ **Confirmed by current source**   |
| Ring-buffer overwrite                 | ✅ **Confirmed by current source**   |
| Newest-first retrieval                | ✅ **Confirmed by current source**   |
| Predicate filtering                   | ✅ **Confirmed by current source**   |
| Shallow-frozen event wrappers         | ✅ **Confirmed by current source**   |
| Sequence tracking                     | ✅ **Confirmed by current source**   |
| Snapshot generation                   | ✅ **Confirmed by current source**   |
| Explicit history clearing             | ✅ **Confirmed by current source**   |
| Durable persistence                   | ❌ **Not implemented**               |
| File output                           | ❌ **Not implemented**               |
| Network export                        | ❌ **Not implemented**               |
| Time-based retention                  | ❌ **Not implemented**               |
| Byte-based retention limit            | ❌ **Not implemented**               |
| Deep cloning                          | ❌ **Not implemented**               |
| Deep freezing                         | ❌ **Not implemented**               |
| Automatic sensitive-data redaction    | ❌ **Not implemented**               |
| Event-name registration or validation | ❌ **Not implemented**               |
| EventEmitter notifications            | ❌ **Not implemented**               |
| Per-record deletion                   | ❌ **Not implemented**               |
| Search indexing                       | ❌ **Not implemented**               |
| Cross-process aggregation             | ❌ **Not implemented**               |
| Automatic Redis instrumentation       | ❌ **Not implemented by this class** |

The current high-level client explicitly calls its observability recorder from selected code paths. That is client integration, not automatic interception implemented by `FlightRecorder`.

---

# **4. Exports and Stability**

`FlightRecorder.js` defines both a named and a default component-module export:

```js
export class FlightRecorder
export default FlightRecorder
```

The observability entrypoint re-exports the named class:

```js
export {
  FlightRecorder,
} from './FlightRecorder.js';
```

`FlightRecorder` is also reachable through the current package root and the declared `rawnode-redis/observability` subpath. 

## **4.1 Recommended package import**

```js
import {
  FlightRecorder,
} from 'rawnode-redis/observability';
```

The observability entrypoint has no default export.

This is not supported:

```js
import FlightRecorder from 'rawnode-redis/observability';
```

## **4.2 Export matrix**

| Export                 | Kind       | Entrypoint re-exported? |                  Package-public? | Stability                |
| ---------------------- | ---------- | ----------------------: | -------------------------------: | ------------------------ |
| Named `FlightRecorder` | Class      |                     Yes |                              Yes | Package-public class     |
| Component default      | Same class |                      No | No declared package deep subpath | Component-module default |

## **4.3 Public instance API**

| Member       | Kind   | Purpose                                      | Returns                       | Side effects                                   | Stability           |
| ------------ | ------ | -------------------------------------------- | ----------------------------- | ---------------------------------------------- | ------------------- |
| `record()`   | Method | Appends one diagnostic record                | Frozen event object or `null` | Mutates ring state when enabled                | Public instance API |
| `recent()`   | Method | Retrieves newest-first records               | New array                     | None to normal recorder state                  |                     |
| `clear()`    | Method | Removes retained records                     | `undefined`                   | Replaces backing array; resets cursor and size |                     |
| `snapshot()` | Method | Returns recorder metadata and recent records | New snapshot object           | Allocates result objects/array                 |                     |

## **4.4 Visible but unstable fields**

| Field      | Runtime value | Purpose                            | Stability            |
| ---------- | ------------- | ---------------------------------- | -------------------- |
| `limit`    | Number        | Configured ring capacity           | Visible but unstable |
| `enabled`  | Boolean       | Whether `record()` accepts entries | Visible but unstable |
| `items`    | Array         | Ring-buffer backing storage        | Visible but unstable |
| `cursor`   | Number        | Next write position                | Visible but unstable |
| `size`     | Number        | Current retained record count      | Visible but unstable |
| `sequence` | Number        | Last assigned sequence number      | Visible but unstable |

These fields are directly accessible JavaScript properties, but direct mutation can break ring ordering, capacity, or retrieval invariants.

Use the public methods and snapshot fields rather than mutating them.

---

# **5. Core Mental Model**

A recorder maintains four pieces of ring state:

```txt
items      fixed-capacity array of retained event references
cursor     array index where the next event will be written
size       number of currently retained events
sequence   last assigned record sequence
```

## **5.1 Ring-buffer flow**

```txt
record(type, data)
       │
       ├─ disabled?
       │     └─► return null
       │
       ├─► increment sequence
       ├─► build shallow-frozen event
       ├─► write event at items[cursor]
       ├─► advance cursor modulo limit
       ├─► grow size until size === limit
       └─► return event
```

## **5.2 Capacity example**

For a recorder with:

```js
{
  limit: 4,
}
```

after four records:

```txt
items
index:    0    1    2    3
record:   A    B    C    D

cursor:   0
size:     4
```

The next record, `E`, overwrites `A`:

```txt
items
index:    0    1    2    3
record:   E    B    C    D

cursor:   1
size:     4
```

The newest-first view is:

```txt
E
D
C
B
```

The array’s physical order is not the public retrieval order.

## **5.3 State relationship**

Under normal public-method use:

```txt
0 <= size <= limit
```

and, when enabled:

```txt
0 <= cursor < limit
```

When `size < limit`, the recorder is still filling available slots.

When:

```txt
size === limit
```

every new record replaces the oldest retained entry.

---

# **6. Construction**

## **6.1 Signature**

```js
new FlightRecorder(options = {})
```

## **6.2 Constructor options**

| Option         | Raw default | Precedence                               | Computed behavior                                                                         | Meaning                                     |
| -------------- | ----------- | ---------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------- |
| `limit`        | `undefined` | Preferred when not `null` or `undefined` | Converted with `Number()`, falsy numeric result becomes `0`, then clamped to at least `0` | Record-count capacity                       |
| `historyLimit` | `undefined` | Used only when `limit` is nullish        | Same conversion as `limit`                                                                | Compatibility/fallback capacity name        |
| `enabled`      | `undefined` | Independent flag                         | Enabled unless exactly `false`, and only when computed `limit > 0`                        | Controls whether `record()` retains records |

The exact limit expression is:

```js
Math.max(
  0,
  Number(
    options.limit ??
    options.historyLimit ??
    512
  ) || 0,
);
```

The exact enable expression is:

```js
options.enabled !== false &&
this.limit > 0
```

## **6.3 Default construction**

```js
import {
  FlightRecorder,
} from 'rawnode-redis/observability';

const flight = new FlightRecorder();
```

The resulting initial state is equivalent to:

```txt
limit:    512
enabled:  true
items:    Array(512)
cursor:   0
size:     0
sequence: 0
```

No record object is created during construction.

## **6.4 Configured construction**

```js
const flight = new FlightRecorder({
  limit: 128,
});
```

This creates a ring with capacity for 128 event references.

## **6.5 `historyLimit` fallback**

```js
const flight = new FlightRecorder({
  historyLimit: 128,
});

console.log(flight.snapshot().limit);
// 128
```

`historyLimit` is used only when `limit` is `null` or `undefined`.

```js
const flight = new FlightRecorder({
  limit: 0,
  historyLimit: 128,
});

console.log(flight.snapshot().limit);
// 0
```

Because `0` is not nullish, it takes precedence over `historyLimit`.

## **6.6 Disabled construction**

```js
const flight = new FlightRecorder({
  enabled: false,
  limit: 128,
});

console.log(flight.snapshot());
// {
//   enabled: false,
//   limit: 128,
//   size: 0,
//   sequence: 0,
//   recent: []
// }
```

A positive-capacity array is still allocated.

`enabled: false` disables recording; it does not force the limit to zero.

## **6.7 Zero-capacity construction**

```js
const flight = new FlightRecorder({
  limit: 0,
});

console.log(flight.snapshot());
// {
//   enabled: false,
//   limit: 0,
//   size: 0,
//   sequence: 0,
//   recent: []
// }
```

A zero limit always makes the recorder disabled, even when:

```js
enabled: true
```

is supplied.

---

# **7. Exact Limit Conversion**

The constructor does not validate that `limit` is already a positive integer.

JavaScript numeric conversion and native array-length rules apply.

## **7.1 Common conversion outcomes**

| Supplied value                | Computed `limit` | Result                                       |
| ----------------------------- | ---------------: | -------------------------------------------- |
| Omitted                       |            `512` | Enabled by default                           |
| `undefined`                   |            `512` | Default capacity                             |
| `null` with no `historyLimit` |            `512` | Nullish fallback                             |
| `0`                           |              `0` | Disabled                                     |
| `'0'`                         |              `0` | Disabled                                     |
| `false`                       |              `0` | Disabled                                     |
| `''`                          |              `0` | Disabled                                     |
| `NaN`                         |              `0` | Disabled                                     |
| `-5`                          |              `0` | Clamped to zero                              |
| `'32'`                        |             `32` | Enabled                                      |
| `true`                        |              `1` | One-record capacity                          |
| `'invalid'`                   |              `0` | `Number()` becomes `NaN`, then fallback zero |
| `Infinity`                    |       `Infinity` | Native array construction fails              |
| `2.5`                         |            `2.5` | Native array construction fails              |

## **7.2 Positive non-integer values**

The source does not round or floor the computed capacity.

A positive fractional value reaches:

```js
new Array(this.limit);
```

and causes a native `RangeError` because it is not a valid array length.

```js
new FlightRecorder({
  limit: 2.5,
});
// Native RangeError
```

## **7.3 Excessive or infinite values**

Values that are not valid native array lengths can also cause a native `RangeError`.

No RawNode Redis-specific error wrapper is applied.

## **7.4 Conversion failures**

`Number()` can throw for some unusual values, such as a symbol or an object whose numeric-conversion hook throws.

Those exceptions propagate synchronously.

## **7.5 Predictable configuration**

Use a non-negative integer for deterministic construction:

```js
new FlightRecorder({
  limit: 256,
});
```

The module itself does not enforce an application configuration schema.

---

# **8. Internal Ring State**

## **8.1 `items`**

`items` is the ring’s backing array.

When `limit > 0`, construction uses:

```js
new Array(limit)
```

When the limit is zero:

```js
[]
```

The array initially contains empty slots rather than event objects.

## **8.2 `cursor`**

`cursor` identifies the next write position.

After a successful record:

```js
cursor = (cursor + 1) % limit;
```

When the cursor reaches the end of the array, it wraps to zero.

## **8.3 `size`**

`size` represents the number of currently retained records.

It increments until:

```js
size === limit
```

and then remains at the limit while older entries are overwritten.

## **8.4 `sequence`**

`sequence` is incremented before each normal event object is completed:

```js
sequence: ++this.sequence
```

It is not constrained by ring capacity.

For example:

```txt
limit:    10
size:     10
sequence: 100000
```

is valid after many successful recordings.

The recorder may retain only the ten most recent events while reporting the last assigned sequence as `100000`.

---

# **9. `record(type, data = null)`**

## **9.1 Signature**

```js
record(type, data = null)
```

## **9.2 Purpose**

Creates and appends one event when recording is enabled.

## **9.3 Parameters**

| Parameter | Default           | Behavior                                                                           |
| --------- | ----------------- | ---------------------------------------------------------------------------------- |
| `type`    | No formal default | Falsy values become `'event'`; truthy values are converted with `String()`         |
| `data`    | `null`            | Stored exactly as supplied; explicit `undefined` also activates the default `null` |

## **9.4 Return value**

When enabled, `record()` returns the stored event object:

```js
{
  sequence,
  type,
  at,
  data,
}
```

When disabled, it returns:

```js
null
```

## **9.5 Event creation**

```js
const flight = new FlightRecorder({
  limit: 10,
});

const event = flight.record(
  'command:start',
  {
    command: 'GET',
  },
);

console.log(event);
// {
//   sequence: 1,
//   type: 'command:start',
//   at: <Date.now() value>,
//   data: {
//     command: 'GET'
//   }
// }
```

## **9.6 Event shape**

| Field      | Type   | Meaning                              |
| ---------- | ------ | ------------------------------------ |
| `sequence` | Number | Assigned sequence number             |
| `type`     | String | Normalized event type                |
| `at`       | Number | Timestamp captured with `Date.now()` |
| `data`     | Any    | Caller-supplied data value           |

## **9.7 Type normalization**

The method uses:

```js
String(type || 'event')
```

Examples:

| Supplied `type`   | Stored `type`                                 |
| ----------------- | --------------------------------------------- |
| `'command:start'` | `'command:start'`                             |
| `''`              | `'event'`                                     |
| `undefined`       | `'event'`                                     |
| `null`            | `'event'`                                     |
| `false`           | `'event'`                                     |
| `0`               | `'event'`                                     |
| `NaN`             | `'event'`                                     |
| `true`            | `'true'`                                      |
| `42`              | `'42'`                                        |
| `{}`              | `'[object Object]'` under ordinary conversion |

No allowed-type registry or naming convention is enforced.

## **9.8 Disabled behavior**

```js
const flight = new FlightRecorder({
  enabled: false,
});

const result = flight.record(
  'command:start',
  {
    command: 'GET',
  },
);

console.log(result);
// null

console.log(flight.snapshot().size);
// 0

console.log(flight.snapshot().sequence);
// 0
```

A disabled call performs no sequence increment, event allocation, or ring mutation.

## **9.9 Return identity**

The object returned by `record()` is the same object retained in the ring.

```js
const event = flight.record('operation', {
  state: 'started',
});

console.log(
  flight.recent(1)[0] === event,
);
// true
```

---

# **10. Event Immutability and Data Ownership**

The event wrapper is created through:

```js
Object.freeze({
  sequence,
  type,
  at,
  data,
});
```

## **10.1 The outer event is frozen**

```js
const event = flight.record('operation', {
  state: 'started',
});

console.log(Object.isFrozen(event));
// true
```

Its top-level properties cannot be successfully reassigned, added, or deleted.

## **10.2 `data` is not frozen**

```js
const data = {
  state: 'started',
};

const event = flight.record(
  'operation',
  data,
);

console.log(Object.isFrozen(event));
// true

console.log(Object.isFrozen(event.data));
// false
```

## **10.3 `data` is retained by reference**

```js
const data = {
  state: 'started',
};

const event = flight.record(
  'operation',
  data,
);

data.state = 'complete';

console.log(event.data.state);
// 'complete'
```

`FlightRecorder` does not create a point-in-time deep archive.

## **10.4 Nested references remain live**

```js
const detail = {
  attempts: [],
};

flight.record('retry', {
  detail,
});

detail.attempts.push(1);

console.log(
  flight.recent(1)[0].data.detail.attempts,
);
// [1]
```

The event wrapper is frozen, but every nested reference under `data` remains governed by the caller’s own objects.

## **10.5 Primitive data**

Primitive data values are stored directly:

```js
flight.record('status', 'ready');
flight.record('count', 3);
flight.record('flag', true);
flight.record('empty', null);
```

No object cloning is involved.

---

# **11. Ring Overwrite Behavior**

Once the retained count reaches `limit`, the next event replaces the oldest slot.

```js
const flight = new FlightRecorder({
  limit: 3,
});

flight.record('A');
flight.record('B');
flight.record('C');
flight.record('D');

console.log(
  flight.recent().map((event) => event.type),
);
// ['D', 'C', 'B']
```

`A` is no longer retained by the recorder.

## **11.1 Overwrite does not reset sequence**

The sequence values are:

```txt
A → 1
B → 2
C → 3
D → 4
```

The retained ring contains:

```txt
D → 4
C → 3
B → 2
```

## **11.2 Overwritten records may still remain reachable elsewhere**

If application code retained a reference:

```js
const first = flight.record('A');

flight.record('B');
flight.record('C');
flight.record('D');
```

then `first` remains reachable through the application variable even after it is overwritten in the recorder.

Ring overwrite removes the recorder’s reference. It does not invalidate or erase other references.

---

# **12. Ordering Guarantees**

`recent()` orders records by ring insertion order, not by sorting timestamps.

```txt
latest successful ring write
        │
        ▼
earlier successful ring write
        │
        ▼
oldest retained write
```

## **12.1 Newest-first ordering**

```js
const flight = new FlightRecorder({
  limit: 10,
});

flight.record('first');
flight.record('second');
flight.record('third');

console.log(
  flight.recent().map((event) => event.type),
);
// ['third', 'second', 'first']
```

## **12.2 Ordering does not depend on `at`**

Two records may receive the same `Date.now()` value.

A system-clock adjustment may also make a later event’s `at` value less than an earlier event’s timestamp.

`recent()` still follows ring insertion order.

## **12.3 Sequence is the insertion-oriented identifier**

Under normal successful recording:

```txt
larger sequence → later record
```

The implementation does not sort by sequence during retrieval because ring position already defines the retained order.

---

# **13. `recent(limit = this.size, predicate = null)`**

## **13.1 Signature**

```js
recent(
  limit = this.size,
  predicate = null,
)
```

## **13.2 Purpose**

Returns a new newest-first array containing up to the computed number of matching retained events.

## **13.3 Return value**

```js
FlightRecorderEvent[]
```

The returned array is new.

The event objects inside it are existing retained references.

## **13.4 Basic use**

```js
const recent = flight.recent(2);

console.log(
  recent.map((event) => event.type),
);
// Two newest retained types.
```

## **13.5 Default limit**

When omitted, the default parameter is:

```js
this.size
```

Therefore:

```js
flight.recent()
```

returns all retained events.

## **13.6 Limit computation**

The exact expression is:

```js
Math.max(
  0,
  Math.min(
    this.size,
    Number(limit) || this.size,
  ),
);
```

This coercion creates several non-obvious edge behaviors.

---

# **14. Exact `recent()` Limit Behavior**

Assume the recorder currently contains five records.

| Supplied limit | Computed behavior                        | Maximum result count |                    |     |
| -------------- | ---------------------------------------- | -------------------: | ------------------ | --- |
| Omitted        | Uses current `size`                      |                  `5` |                    |     |
| `undefined`    | Default parameter uses `size`            |                  `5` |                    |     |
| `2`            | Normal finite limit                      |                  `2` |                    |     |
| `'2'`          | Numeric conversion                       |                  `2` |                    |     |
| `10`           | Clamped to `size`                        |                  `5` |                    |     |
| `Infinity`     | Clamped to `size`                        |                  `5` |                    |     |
| `0`            | `Number(0)                               |                      | size`becomes`size` | `5` |
| `'0'`          | Numeric zero becomes `size`              |                  `5` |                    |     |
| `false`        | Numeric zero becomes `size`              |                  `5` |                    |     |
| `null`         | Numeric zero becomes `size`              |                  `5` |                    |     |
| `''`           | Numeric zero becomes `size`              |                  `5` |                    |     |
| `NaN`          | Falsy numeric result becomes `size`      |                  `5` |                    |     |
| `'invalid'`    | Converts to `NaN`, then becomes `size`   |                  `5` |                    |     |
| `-1`           | Clamped upward to zero                   |                  `0` |                    |     |
| `-Infinity`    | Clamped upward to zero                   |                  `0` |                    |     |
| `1.5`          | Not rounded; loop can accept two matches |                  `2` |                    |     |
| `0.5`          | Not rounded; loop can accept one match   |                  `1` |                    |     |

## **14.1 The `recent(0)` edge**

This call does **not** return an empty array when records are retained:

```js
const all = flight.recent(0);
```

Because numeric zero falls through the `|| this.size` expression, it requests the full retained size.

To request no results, a negative limit can be used:

```js
const none = flight.recent(-1);

console.log(none);
// []
```

This is the exact current behavior, not a special documented zero-result mode.

## **14.2 Fractional limits**

The implementation does not floor a fractional positive limit.

Because result-array lengths are integers, the loop can append until the integer length is no longer less than the fractional maximum.

In practice, positive fractional limits behave like a ceiling, bounded by the retained size.

---

# **15. Predicate Filtering**

## **15.1 Predicate signature**

A predicate is used only when:

```js
typeof predicate === 'function'
```

The call shape is:

```js
predicate(event)
```

No index or recorder argument is supplied.

## **15.2 Filtering by type**

```js
const flight = new FlightRecorder({
  limit: 20,
});

flight.record('command:start', {
  command: 'GET',
});

flight.record('command:error', {
  command: 'SET',
});

flight.record('command:error', {
  command: 'GET',
});

const errors = flight.recent(
  10,
  (event) => event.type === 'command:error',
);

console.log(
  errors.map((event) => event.data.command),
);
// ['GET', 'SET']
```

The result remains newest-first among matching events.

## **15.3 The limit counts accepted matches**

Suppose the newest records are:

```txt
success
error
success
error
```

This call:

```js
flight.recent(
  2,
  (event) => event.type === 'error',
);
```

continues scanning until it finds two matching events or exhausts the retained history.

The limit does not mean “inspect only two newest events.”

## **15.4 Non-function predicates are ignored**

```js
const records = flight.recent(
  10,
  {
    type: 'command:error',
  },
);
```

The object is not interpreted as a query.

All records up to the computed limit are returned.

## **15.5 Predicate errors propagate**

```js
flight.recent(
  10,
  () => {
    throw new Error('filter failed');
  },
);
// Throws synchronously.
```

The recorder does not catch, wrap, or convert the predicate exception.

Retained history is not cleared by that failure.

## **15.6 Predicate side effects**

The predicate is application code and may have side effects.

`FlightRecorder` does not enforce purity.

Mutating the recorder itself from inside a predicate can interfere with the active scan and is not a supported pattern.

---

# **16. `recent()` Return Ownership**

## **16.1 The result array is new**

```js
const first = flight.recent();
const second = flight.recent();

console.log(first === second);
// false
```

Changing one result array does not alter the ring:

```js
const recent = flight.recent();

recent.length = 0;

console.log(flight.snapshot().size);
// Retained size is unchanged.
```

## **16.2 Event objects are shared references**

```js
const first = flight.recent(1);
const second = flight.recent(1);

console.log(first[0] === second[0]);
// true
```

## **16.3 Event data is shared**

```js
const recent = flight.recent(1);

recent[0].data.state = 'changed';

console.log(
  flight.recent(1)[0].data.state,
);
// 'changed'
```

The new result array is not a deep snapshot.

---

# **17. `clear()`**

## **17.1 Signature**

```js
clear()
```

## **17.2 Purpose**

Removes all records currently retained by the recorder.

## **17.3 Exact state changes**

```js
this.items = this.limit
  ? new Array(this.limit)
  : [];

this.cursor = 0;
this.size = 0;
```

## **17.4 Preserved state**

`clear()` does not change:

```txt
limit
enabled
sequence
```

## **17.5 Return value**

`clear()` has no explicit return statement.

It returns:

```js
undefined
```

## **17.6 Basic example**

```js
const flight = new FlightRecorder({
  limit: 10,
});

flight.record('first');
flight.record('second');

console.log(flight.snapshot().size);
// 2

flight.clear();

console.log(flight.snapshot());
// {
//   enabled: true,
//   limit: 10,
//   size: 0,
//   sequence: 2,
//   recent: []
// }
```

## **17.7 Sequence continuity after clear**

```js
flight.clear();

const next = flight.record('after-clear');

console.log(next.sequence);
// 3
```

`clear()` begins a new retained-history window, not a new recorder identity.

## **17.8 Existing references survive clear**

```js
const event = flight.record('operation', {
  state: 'started',
});

const result = flight.recent();

flight.clear();

console.log(event.type);
// 'operation'

console.log(result[0] === event);
// true
```

Clearing removes the recorder’s current ring references.

It does not revoke objects already returned to application code.

## **17.9 No secure erase**

`clear()` replaces the backing array.

It does not:

* Overwrite nested data objects.
* Clear external references.
* Scrub strings from memory.
* Reset sequence.
* Provide cryptographic deletion guarantees.

---

# **18. `snapshot(limit = Math.min(this.size, 100))`**

## **18.1 Signature**

```js
snapshot(
  limit = Math.min(this.size, 100),
)
```

## **18.2 Purpose**

Returns recorder metadata together with a newest-first recent-event array.

## **18.3 Return shape**

```js
{
  enabled,
  limit,
  size,
  sequence,
  recent,
}
```

## **18.4 Field matrix**

| Field      | Type    | Meaning                             |
| ---------- | ------- | ----------------------------------- |
| `enabled`  | Boolean | Current recording-enable field      |
| `limit`    | Number  | Configured record capacity          |
| `size`     | Number  | Number of events currently retained |
| `sequence` | Number  | Last assigned sequence number       |
| `recent`   | Array   | Newest-first event-reference array  |

## **18.5 Default recent-event count**

When called with no argument:

```js
flight.snapshot()
```

the method supplies:

```js
Math.min(this.size, 100)
```

to `recent()`.

Under normal non-empty state, the snapshot therefore includes at most 100 events by default.

The `size` field still reports the complete retained count.

```txt
size:   512
recent: 100 entries
```

is valid.

## **18.6 Explicit larger snapshot**

```js
const snapshot = flight.snapshot(250);
```

This can include up to 250 retained events, bounded by `size`.

## **18.7 Explicit zero edge**

Because `snapshot()` delegates to `recent(limit)`, this call:

```js
flight.snapshot(0);
```

returns all retained events when `size > 0`.

It does not return an empty `recent` array.

## **18.8 Negative limit**

```js
const snapshot = flight.snapshot(-1);

console.log(snapshot.recent);
// []
```

The metadata still reports the actual retained `size`.

## **18.9 Snapshot clone boundary**

| Value                     | Newly allocated? | Reference behavior               |
| ------------------------- | ---------------: | -------------------------------- |
| Top-level snapshot object |              Yes | Independent wrapper              |
| `recent` array            |              Yes | Independent array                |
| Event objects in `recent` |               No | Existing frozen event references |
| Event `data`              |               No | Existing value/reference         |
| Primitive metadata fields |  Copied by value | Independent primitives           |

A snapshot is not a deep immutable archive.

---

# **19. Snapshot Example**

```js
import {
  FlightRecorder,
} from 'rawnode-redis/observability';

const flight = new FlightRecorder({
  limit: 3,
});

flight.record('command:start', {
  command: 'GET',
});

flight.record('command:complete', {
  command: 'GET',
  outcome: 'resolved',
});

const snapshot = flight.snapshot();

console.log(snapshot);
// {
//   enabled: true,
//   limit: 3,
//   size: 2,
//   sequence: 2,
//   recent: [
//     {
//       sequence: 2,
//       type: 'command:complete',
//       at: <number>,
//       data: {
//         command: 'GET',
//         outcome: 'resolved'
//       }
//     },
//     {
//       sequence: 1,
//       type: 'command:start',
//       at: <number>,
//       data: {
//         command: 'GET'
//       }
//     }
//   ]
// }
```

The two event objects in `snapshot.recent` are the retained event references.

---

# **20. Integration with `RedisObservability`**

`RedisObservability` either retains an injected `FlightRecorder` instance or creates one from the facade’s top-level options.

```js
this.flight =
  options.flight instanceof FlightRecorder
    ? options.flight
    : new FlightRecorder(options);
```

## **20.1 Default-created recorder**

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability = new RedisObservability({
  limit: 128,
});

console.log(observability.flight.snapshot().limit);
// 128
```

## **20.2 Explicit injection**

```js
import {
  FlightRecorder,
  RedisObservability,
} from 'rawnode-redis/observability';

const flight = new FlightRecorder({
  limit: 64,
});

const observability = new RedisObservability({
  flight,
});

console.log(observability.flight === flight);
// true
```

The facade does not clear or replace the injected recorder.

## **20.3 `RedisObservability.record()`**

The facade creates a data wrapper:

```js
{
  context: this.current(),
  ...payload,
}
```

and delegates it to:

```js
this.flight.record(type, data);
```

The facade does not return the event object.

```js
const result = observability.record(
  'operation:start',
  {
    operation: 'lookup',
  },
);

console.log(result);
// undefined
```

Retrieve the record through:

```js
observability.flight.recent(1);
```

## **20.4 Context attachment**

```js
await observability.run(
  {
    requestId: 'req-42',
  },
  async () => {
    observability.record('operation:start', {
      operation: 'lookup',
    });
  },
);

const [event] = observability.flight.recent(1);

console.log(event.data.context);
// {
//   requestId: 'req-42'
// }
```

The context value is retained by reference.

## **20.5 Payload context override**

The payload is spread after the initial current-context field.

A payload property named `context` replaces it:

```js
observability.run(
  {
    requestId: 'active-context',
  },
  () => {
    observability.record('operation', {
      context: {
        source: 'payload',
      },
    });
  },
);

console.log(
  observability.flight.recent(1)[0].data.context,
);
// {
//   source: 'payload'
// }
```

## **20.6 Combined facade snapshot**

`RedisObservability.snapshot()` calls:

```js
this.flight.snapshot()
```

without an explicit limit.

The flight section therefore uses the recorder’s default snapshot limit of at most 100 recent events.

---

# **21. Current `RawNodeRedis` Integration**

The current high-level client owns a `RedisObservability` facade internally and exposes selected recorder operations through:

```js
client.diagnostics()
```

The returned object contains:

```js
{
  recent: (limit) => this._observability.flight.recent(limit),
  snapshot: () => this._observability.snapshot(),
  clear: () => this._observability.flight.clear(),
}
```

This is a public delegation around an underscore-prefixed internal observability field. 

## **21.1 `diagnostics().recent(limit)`**

```js
const recent = client
  .diagnostics()
  .recent(20);
```

This delegates only the `limit` argument.

It does not expose `FlightRecorder.recent()`’s predicate parameter.

Use a directly owned `FlightRecorder` for predicate filtering through the public class API.

## **21.2 `diagnostics().snapshot()`**

```js
const snapshot = client
  .diagnostics()
  .snapshot();
```

This returns the combined `RedisObservability` snapshot:

```js
{
  metrics,
  flight,
  context,
}
```

It is not a flight-only snapshot.

## **21.3 `diagnostics().clear()`**

```js
client
  .diagnostics()
  .clear();
```

This delegates to `FlightRecorder.clear()` and returns `undefined`.

Sequence remains unchanged.

## **21.4 Client-recorded event categories**

The current `RawNodeRedis` implementation explicitly records selected events from areas including:

| Category             | Current examples                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| Connection           | `connection:error`                                                                              |
| Command lifecycle    | `command:start`, `command:committed`, `command:rejected`, `command:error`, `command:late-reply` |
| Timeout and abort    | `command:timeout`, `command:abort`                                                              |
| Admission and policy | `command:denied`, `command:expired-before-commit`                                               |
| Pending replies      | `pending:underflow`                                                                             |
| Pipelines            | `pipeline:start`, `pipeline:success`, `pipeline:rejected`, `pipeline:expired-before-commit`     |
| Tombstone pressure   | `tombstone:pressure`                                                                            |
| Client lifecycle     | `client:close`, `client:disconnect`, `close:drain-failed`                                       |

These names are supplied by the current client integration.

They are not predefined or validated by `FlightRecorder`.

## **21.5 Current client enable-option consequence**

The current client constructs its facade with a final `enabled` value derived from:

```js
options.observability?.metrics !== false
```

For the default-created recorder, setting:

```js
{
  observability: {
    metrics: false,
  },
}
```

therefore disables both the default `RedisMetrics` registry and the default `FlightRecorder`.

This is a current client-construction interaction, not a rule inside the `FlightRecorder` constructor itself.

---

# **22. Lifecycle and State**

`FlightRecorder` has no external-resource lifecycle.

```txt
construct
   │
   ├─► compute limit
   ├─► compute enabled
   ├─► allocate backing array
   └─► initialize cursor, size, sequence
   │
   ▼
empty recorder
   │
   ├─► record()
   │      ├─ append while below capacity
   │      └─ overwrite oldest when full
   │
   ├─► recent()
   │      └─ allocate newest-first result array
   │
   ├─► snapshot()
   │      └─ allocate metadata wrapper + recent array
   │
   └─► clear()
          ├─ replace backing array
          ├─ cursor = 0
          ├─ size = 0
          └─ preserve sequence
```

## **22.1 No terminal state**

The class defines no:

```txt
close()
destroy()
dispose()
stop()
```

A recorder remains usable after `clear()`.

## **22.2 No aggregate facade cleanup**

`RedisObservability` does not automatically clear its recorder.

Applications must call:

```js
observability.flight.clear();
```

or the current client delegation:

```js
client.diagnostics().clear();
```

when clearing retained history is required.

## **22.3 Garbage collection**

Overwritten or cleared events become eligible for garbage collection only when no other references remain.

The module does not control garbage-collection timing.

---

# **23. Events**

## **Not Applicable**

`FlightRecorder` does not extend `EventEmitter`.

It emits no runtime notification when:

* A record is stored.
* A record is overwritten.
* A record is filtered.
* History is cleared.
* A snapshot is taken.

The term “event” in this chapter refers to stored diagnostic record objects, not emitted Node.js events.

---

# **24. Redis Request and Reply Behavior**

## **Not Applicable**

`FlightRecorder` performs no Redis operation.

```txt
caller
  │
  ▼
FlightRecorder.record()
  │
  ▼
local JavaScript array
```

There is no:

* Redis command.
* RESP frame.
* Redis server reply.
* Parser result.
* Socket ownership.
* Pending command.
* Redis error reply.

---

# **25. Error Contract**

`FlightRecorder` defines no custom error class, code, or message.

All failures are synchronous JavaScript failures.

## **25.1 Error matrix**

| Operation                    | Possible origin                                                                | Behavior                                |
| ---------------------------- | ------------------------------------------------------------------------------ | --------------------------------------- |
| `new FlightRecorder(null)`   | Property access on `null`                                                      | Native synchronous error                |
| Constructor limit conversion | `Number()` on unusual value                                                    | Original synchronous error propagates   |
| Backing-array construction   | Invalid positive array length                                                  | Native `RangeError`                     |
| `record()` type conversion   | `String()` or custom primitive conversion                                      | Original synchronous error propagates   |
| `recent()` limit conversion  | `Number(limit)`                                                                | Original synchronous error propagates   |
| `recent()` predicate         | Caller predicate throws                                                        | Same exception propagates               |
| `snapshot()`                 | Delegated `recent(limit)` conversion or predicate-independent state corruption | Synchronous error may propagate         |
| Direct internal mutation     | Broken ring invariants                                                         | Native JavaScript behavior; unsupported |

## **25.2 Sequence advancement before type conversion**

The event object evaluates its properties in source order:

```js
{
  sequence: ++this.sequence,
  type: String(type || 'event'),
  ...
}
```

An unusual truthy type whose string conversion throws can increment `sequence` before the event is stored.

```js
const flight = new FlightRecorder();

const invalidType = {
  [Symbol.toPrimitive]() {
    throw new Error('type conversion failed');
  },
};

try {
  flight.record(invalidType);
} catch {}

console.log(flight.snapshot().size);
// 0

console.log(flight.snapshot().sequence);
// 1
```

A later successful record can therefore have sequence `2` even though it is the first retained event.

Under normal string-like event types, successful records receive consecutive sequence values.

## **25.3 Predicate failures do not alter history**

```js
const before = flight.snapshot().size;

try {
  flight.recent(
    10,
    () => {
      throw new Error('predicate failure');
    },
  );
} catch {}

console.log(flight.snapshot().size === before);
// true
```

## **25.4 No Promise rejection**

All APIs are synchronous.

No method returns a Promise.

## **25.5 No error event**

Because the class is not an `EventEmitter`, failures are never emitted as `error` events.

---

# **26. Concurrency and Process Scope**

## **26.1 Synchronous operations**

`record()`, `recent()`, `clear()`, and `snapshot()` complete synchronously.

On one JavaScript event-loop thread, each method finishes before another asynchronous callback can execute.

## **26.2 Shared-instance ordering**

Multiple asynchronous operations can write to the same recorder.

The resulting order reflects the actual order in which their synchronous `record()` calls execute.

```txt
operation A calls record()
operation B calls record()
operation A calls record()
```

produces sequence order:

```txt
A1
B1
A2
```

Async operation start order alone does not determine recorder order.

## **26.3 No locks**

The class defines no:

```txt
mutex
lock
transaction
atomic batch
reservation
```

API.

## **26.4 No cross-process sharing**

Separate Node.js processes retain separate recorder instances.

The class does not:

* Use shared memory.
* Send IPC messages.
* Aggregate workers.
* Persist records.
* Replicate history.

## **26.5 No worker-thread aggregation**

A recorder is not automatically shared between worker threads.

Explicit application-level transfer would be required.

---

# **27. Performance Characteristics**

## **27.1 `record()`**

Under normal valid state, appending one event performs a fixed number of operations:

* Increment sequence.
* Convert the type.
* Read `Date.now()`.
* Allocate one event object.
* Freeze the outer event.
* Write one array slot.
* Advance one cursor.
* Possibly increment size.

Ring insertion does not scan retained events.

Its ring-position update is constant with respect to retained record count.

## **27.2 `recent()`**

`recent()` scans backward through retained slots.

Worst-case work is proportional to `size`.

Predicate filtering may require scanning every retained event to find the requested number of matches.

The method also allocates a result array containing accepted references.

## **27.3 `snapshot()`**

`snapshot()`:

1. Allocates one top-level object.
2. Calls `recent(limit)`.
3. Allocates the recent-event result array.

The default snapshot usually scans and returns at most 100 records, but an explicit falsy limit such as `0` causes `recent()` to request the full retained size.

## **27.4 `clear()`**

`clear()` replaces the backing array and resets two numeric fields.

It does not explicitly loop over and null every old slot.

Any allocation and garbage-collection behavior beyond the source-level assignment is JavaScript-engine behavior.

## **27.5 Overwrite behavior**

Once the ring is full, record count remains bounded by `limit`.

No growing event array is created during continued recording.

## **27.6 No background cost**

The class creates no:

```txt
interval
timeout
worker
socket
polling loop
export task
```

Work occurs only when an API is called.

> No benchmark result is established by this subsystem. Measure instrumentation overhead, series cardinality, snapshot cost, formatter allocations, retained flight-record data, and AsyncLocalStorage impact in the deployment environment.

---

# **28. Memory Characteristics**

## **28.1 Record count is bounded**

With a valid positive integer limit and normal public-method use:

```txt
retained event count <= limit
```

## **28.2 Memory size is not bounded by count alone**

Each event may retain arbitrary `data`.

A one-record recorder can retain a large object graph:

```js
const flight = new FlightRecorder({
  limit: 1,
});

flight.record('large', {
  payload: veryLargeObject,
});
```

The limit constrains record count, not:

* Object-graph size.
* String length.
* Buffer size.
* Array length.
* Nested-map size.
* External resources referenced by application objects.

## **28.3 External references extend lifetime**

Values returned by:

```txt
record()
recent()
snapshot()
```

may remain reachable after ring overwrite or `clear()`.

## **28.4 Sequence does not consume ring slots**

`sequence` is one numeric field regardless of record count.

It is not an array of historical sequence values.

## **28.5 Disabled positive-capacity instances still allocate an array**

```js
new FlightRecorder({
  enabled: false,
  limit: 10_000,
});
```

still constructs an array with length `10_000`.

Use:

```js
limit: 0
```

when no ring capacity should be allocated.

---

# **29. Security and Privacy**

## **29.1 No automatic redaction**

`FlightRecorder` stores the supplied `data` value.

It does not remove:

```txt
passwords
access tokens
authorization headers
Redis credentials
session identifiers
personal data
full command arguments
application payloads
```

## **29.2 Context can be retained**

When used through `RedisObservability.record()`, the active context reference is attached by default.

That context may remain reachable until:

* Its event is overwritten or cleared.
* No `recent()` or snapshot result retains the event.
* No other application reference retains the context.

## **29.3 Shallow freezing is not a security boundary**

A frozen event wrapper does not make nested data trusted, immutable, or safe to expose.

## **29.4 Snapshot consumers receive data references**

Code receiving a snapshot can read nested event data and may mutate caller-owned objects referenced from those events.

## **29.5 Predicate code is caller-controlled**

A filtering predicate can inspect all scanned retained events.

Only trusted application code should receive direct access when records may contain sensitive values.

## **29.6 Clearing is not secure deletion**

`clear()` removes current recorder references but does not erase values held elsewhere.

## **29.7 Application-owned exposure**

Any diagnostics endpoint that returns `recent()` or `snapshot()` output must implement its own:

```txt
authentication
authorization
redaction
access logging
transport protection
response-size controls
```

Those controls are not implemented by `FlightRecorder`.

---

# **30. Runtime and Compatibility**

`FlightRecorder.js` directly imports no Node.js built-ins.

It uses standard JavaScript operations:

```txt
Array
Number
Math
Object.freeze
String
Date.now
```

The current package uses ESM and declares:

```txt
Node.js >= 20.0.0
```

## **30.1 Runtime matrix**

| Requirement           | Status                                  |
| --------------------- | --------------------------------------- |
| ESM support           | Required by current package             |
| Node.js runtime       | Required by package contract            |
| Redis server          | Not required                            |
| Redis connection      | Not required                            |
| `AsyncLocalStorage`   | Not required by `FlightRecorder` itself |
| `node:perf_hooks`     | Not required by `FlightRecorder` itself |
| Browser compatibility | Not established by the package          |
| Worker-thread sharing | Not implemented                         |
| Cross-process sharing | Not implemented                         |

The class can be constructed without any Redis client.

---

# **31. Focused Usage Patterns**

## **31.1 Retain a bounded diagnostic trail**

```js
import {
  FlightRecorder,
} from 'rawnode-redis/observability';

const flight = new FlightRecorder({
  limit: 100,
});

flight.record('operation:start', {
  operation: 'cache-read',
});

flight.record('operation:complete', {
  operation: 'cache-read',
  outcome: 'resolved',
});

const recent = flight.recent(10);

console.log(recent);
```

### State effect

```txt
size increases by 2
sequence increases by 2
cursor advances by 2
```

### Cleanup

```js
flight.clear();
```

### Limitation

Record data remains in process and is retained by reference.

---

## **31.2 Filter recent error-like records**

```js
const errors = flight.recent(
  20,
  (event) => event.type.endsWith(':error'),
);
```

### Return shape

```js
[
  {
    sequence,
    type,
    at,
    data,
  },
]
```

### Limitation

The predicate runs synchronously and may scan the complete retained history.

---

## **31.3 Use a one-record last-event slot**

```js
const latestOnly = new FlightRecorder({
  limit: 1,
});

latestOnly.record('first');
latestOnly.record('second');

console.log(
  latestOnly.recent().map((event) => event.type),
);
// ['second']
```

### State effect

```txt
size remains 1
sequence becomes 2
first record is overwritten
```

---

## **31.4 Preserve sequence across operational clearing**

```js
const flight = new FlightRecorder({
  limit: 10,
});

flight.record('before-clear');

flight.clear();

const after = flight.record('after-clear');

console.log(after.sequence);
// 2
```

### Limitation

There is no public sequence-reset operation.

---

## **31.5 Pair the recorder with async context**

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability = new RedisObservability({
  limit: 100,
});

await observability.run(
  {
    requestId: 'req-42',
  },
  async () => {
    observability.record('operation:start', {
      operation: 'lookup',
    });
  },
);

const [event] = observability.flight.recent(1);

console.log(event.data.context);
// {
//   requestId: 'req-42'
// }
```

### Limitation

The context is retained by reference and is not deeply cloned.

---

# **32. Common Semantic Traps**

| Assumption                                     | Actual behavior                                             |
| ---------------------------------------------- | ----------------------------------------------------------- |
| `recent(0)` returns no records                 | It returns up to the full retained size when nonempty       |
| `snapshot(0)` has an empty `recent` array      | It delegates to `recent(0)` and returns all retained events |
| `clear()` resets sequence                      | Sequence is preserved                                       |
| Event freezing makes `data` immutable          | Only the outer event wrapper is frozen                      |
| `recent()` returns copied events               | It returns a new array containing retained event references |
| `snapshot()` is a deep archive                 | Event and data references are reused                        |
| Capacity limits memory in bytes                | It limits record count only                                 |
| Disabled recording avoids all allocation       | A positive-capacity backing array is still constructed      |
| `historyLimit` overrides `limit: 0`            | `limit: 0` takes precedence because it is not nullish       |
| Fractional constructor limits are rounded      | They can cause a native `RangeError`                        |
| Fractional recent limits are rounded down      | They can return the mathematical ceiling number of matches  |
| Event order is sorted by timestamp             | It follows ring insertion order                             |
| `FlightRecorder` emits events                  | It stores event-shaped objects but emits nothing            |
| The class automatically records Redis activity | A caller or current client integration must call it         |
| Clearing securely erases all event data        | Existing external references remain valid                   |

---

# **33. Confirmed Limitations**

| Limitation                            | Consequence                                                       |
| ------------------------------------- | ----------------------------------------------------------------- |
| Record-count limit only               | Retained `data` may still consume substantial memory              |
| No persistence                        | History is lost when the process exits                            |
| No time-based expiration              | A low-activity old record can remain until overwritten or cleared |
| No byte-size policy                   | Large payload references are accepted                             |
| No deep clone                         | Later caller mutations may appear in retained records             |
| No deep freeze                        | Nested values remain mutable                                      |
| No redaction                          | Sensitive values must be removed before recording                 |
| No event schema                       | Arbitrary type strings and data shapes are accepted               |
| No type registry                      | Misspelled event names are stored normally                        |
| No per-record removal                 | Only overwrite and full clear are available                       |
| No sequence reset                     | Sequence continues after `clear()`                                |
| `recent(0)` edge                      | Zero means full retained size when nonempty                       |
| `snapshot(0)` edge                    | Explicit zero returns all retained records                        |
| Fractional result limits              | Positive fractions can return a ceiling-sized result              |
| Invalid positive array lengths        | Construction can throw native `RangeError`                        |
| Predicate failures propagate          | Filtering can throw synchronously                                 |
| Snapshot is shallow                   | Event and data references are reused                              |
| External references survive overwrite | Overwriting does not invalidate returned events                   |
| No aggregate export                   | The class does not write files or send records                    |
| No HTTP diagnostics endpoint          | Exposure belongs to application code                              |
| No EventEmitter API                   | Writes and overwrites cannot be observed through listeners        |
| No cross-process aggregation          | Every process retains independent history                         |
| No worker-thread aggregation          | Explicit application coordination is required                     |
| No close/destroy method               | The recorder owns no external resource lifecycle                  |
| Direct fields are mutable             | External mutation can corrupt ring invariants                     |

---

# **34. API Summary**

```js
import {
  FlightRecorder,
} from 'rawnode-redis/observability';

const flight = new FlightRecorder({
  limit: 128,
});

// Append and receive the stored event.
const event = flight.record(
  'command:start',
  {
    command: 'GET',
  },
);

// Newest-first retrieval.
const recent = flight.recent(20);

// Newest-first filtered retrieval.
const errors = flight.recent(
  20,
  (item) => item.type === 'command:error',
);

// Recorder metadata plus at most 100 events by default.
const snapshot = flight.snapshot();

// Clear retained events while preserving sequence.
flight.clear();

console.log({
  event,
  recent,
  errors,
  snapshot,
});
```

The recorder’s operating model is:

```txt
explicit record()
      │
      ▼
shallow-frozen event wrapper
      │
      ▼
fixed-capacity ring slot
      │
      ├─► newest-first recent()
      ├─► optional predicate filtering
      ├─► metadata snapshot()
      └─► clear retained history
```

`FlightRecorder` provides bounded, process-local diagnostic history without persistence, deep immutability, automatic redaction, network export, or Redis I/O.

Reply: “Begin Chapter 9” to continue.
