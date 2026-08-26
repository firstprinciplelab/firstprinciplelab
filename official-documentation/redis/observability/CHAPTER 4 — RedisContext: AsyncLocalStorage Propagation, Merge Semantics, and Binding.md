# **RawNode Redis — Observability Documentation**

## **CHAPTER 4 — `RedisContext`: AsyncLocalStorage Propagation, Merge Semantics, and Binding**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Introduction**

`RedisContext` is RawNode Redis Observability’s independent asynchronous-context utility.

It wraps one Node.js `AsyncLocalStorage` instance and adds four behaviors:

* Shallow parent-context merging.
* Child-context precedence.
* Top-level freezing of every stored context.
* Callback binding with context capture.

Its public API is:

```js
new RedisContext()

context.run(value, fn, ...args)
context.enter(value)
context.get()
context.bind(fn, value?)
```

The module also creates and exports one shared instance:

```js
redisContext
```

`RedisContext` is separate from `RedisObservability`.

> **Critical distinction**
>
> `RedisObservability.context` is a raw `AsyncLocalStorage`.
> `RedisContext` is a wrapper that shallow-merges and freezes context objects.

The current high-level `RawNodeRedis.runWithContext()` API delegates to `RedisObservability.run()`, not to `RedisContext.run()`.

Using `RedisContext` therefore requires an explicit import and explicit calls to `RedisContext` or `redisContext`.

---

# **2. What Problem Does `RedisContext` Solve?**

Asynchronous application work often carries metadata such as:

```txt
request ID
operation ID
tenant ID
job ID
correlation ID
component name
diagnostic flags
```

Passing that metadata through every function parameter can make application code repetitive and inconsistent.

Raw `AsyncLocalStorage` solves propagation, but callers still need to decide:

* Whether nested operations replace or inherit parent metadata.
* Which values win when keys overlap.
* Whether the stored top-level object can be reassigned.
* How callbacks capture and re-enter a context.
* Whether each module should create independent storage or share one instance.

## **2.1 Challenge 1 — Nested operations need inherited metadata**

A parent operation may establish:

```js
{
  requestId: 'req-42',
  tenantId: 'tenant-a',
}
```

A nested operation may need to add:

```js
{
  operation: 'cache-read',
}
```

Using raw `AsyncLocalStorage.run()` with only the child object would replace the active store for that callback.

`RedisContext.run()` instead creates:

```js
{
  requestId: 'req-42',
  tenantId: 'tenant-a',
  operation: 'cache-read',
}
```

## **2.2 Challenge 2 — Child metadata needs deterministic precedence**

When parent and child contexts contain the same key, the supplied child context wins.

```txt
parent: { operation: "request" }
child:  { operation: "redis-read" }

result: { operation: "redis-read" }
```

This follows directly from the merge order:

```js
{
  ...parent,
  ...context,
}
```

## **2.3 Challenge 3 — Top-level context reassignment should be constrained**

Mutable top-level metadata can produce inconsistent diagnostics when one function changes fields that another function expects to remain stable.

`RedisContext` freezes each newly merged top-level object before storing it.

The freeze is shallow:

* Top-level properties cannot be reassigned through the frozen object.
* New top-level properties cannot be added.
* Existing top-level properties cannot be deleted.
* Nested objects, arrays, maps, sets, and other referenced values remain mutable.

## **2.4 Challenge 4 — Deferred callbacks need context capture**

A callback may be registered in one execution context and invoked later.

`bind()` returns a wrapper that:

1. Captures a context reference when `bind()` is called.
2. Re-enters the `RedisContext` through `run()` when invoked.
3. Forwards invocation arguments.
4. Returns the original callback’s result.

---

# **`RedisContext` addresses these concerns through a small, explicit wrapper.**

## **✓ Shallow parent inheritance**

`run()` and `enter()` copy the current store’s enumerable properties into a new object.

## **✓ Child precedence**

Supplied context properties overwrite matching parent properties.

## **✓ Top-level freezing**

The merged store is passed through `Object.freeze()`.

## **✓ Bound callback wrappers**

`bind()` returns a reusable function that enters context before calling the supplied callback.

## **✓ Independent or shared storage**

Applications may construct isolated `RedisContext` instances or import the shared `redisContext` singleton.

---

# **3. Responsibility Boundary**

`RedisContext` is narrowly scoped to in-process asynchronous context.

| Capability                         | Status                                |
| ---------------------------------- | ------------------------------------- |
| Asynchronous context storage       | ✅ **Confirmed by current source**     |
| Shallow parent-context merge       | ✅ **Confirmed by current source**     |
| Child-key precedence               | ✅ **Confirmed by current source**     |
| Top-level `Object.freeze()`        | ✅ **Confirmed by current source**     |
| Additional callback arguments      | ✅ **Confirmed by current source**     |
| Bound callback wrapper             | ✅ **Confirmed by current source**     |
| Shared singleton                   | ✅ **Confirmed by current source**     |
| Deep cloning                       | ❌ **Not implemented**                 |
| Deep freezing                      | ❌ **Not implemented**                 |
| Context serialization              | ❌ **Not implemented**                 |
| Automatic request-ID generation    | ❌ **Not implemented**                 |
| OpenTelemetry propagation          | ❌ **Not implemented**                 |
| Network-header propagation         | ❌ **Not implemented**                 |
| Propagation through Redis commands | ❌ **Not implemented**                 |
| Cross-process propagation          | ❌ **Not implemented**                 |
| Worker-thread propagation          | ❌ **Not implemented by this wrapper** |
| Sensitive-data redaction           | ❌ **Not implemented**                 |
| Context expiration                 | ❌ **Not implemented**                 |
| Context schema validation          | ❌ **Not implemented**                 |
| Reset, close, or disable method    | ❌ **Not exported by `RedisContext`**  |
| EventEmitter events                | ❌ **Not implemented**                 |
| Metrics or flight recording        | ❌ **Not implemented**                 |

`RedisContext` does not depend on a Redis connection and does not contact a Redis server.

---

# **4. Exports and Stability**

`RedisContext.js` defines three export forms.

```js
export class RedisContext
export const redisContext = new RedisContext()
export default redisContext
```

## **4.1 Export matrix**

| Export            | Kind                         |   Observability entrypoint |               Package root | Stability                |
| ----------------- | ---------------------------- | -------------------------: | -------------------------: | ------------------------ |
| `RedisContext`    | Class                        |            Named re-export |            Named re-export | Package-public           |
| `redisContext`    | Shared instance              |            Named re-export |            Named re-export | Package-public           |
| Component default | Same `redisContext` instance | Not re-exported as default | Not re-exported as default | Component-module default |

The active package also provides the dedicated subpath:

```txt
rawnode-redis/observability
```

Use named imports:

```js
import {
  RedisContext,
  redisContext,
} from 'rawnode-redis/observability';
```

The observability package subpath has no default export.

This is not supported:

```js
import redisContext from 'rawnode-redis/observability';
```

## **4.2 Public instance surface**

| Member    | Kind     | Purpose                                                  | Returns                      | Stability            |
| --------- | -------- | -------------------------------------------------------- | ---------------------------- | -------------------- |
| `run()`   | Method   | Runs a callback in a merged, frozen context              | Callback result              | Public instance API  |
| `enter()` | Method   | Enters a merged, frozen context without a callback scope | Stored context object        | Public instance API  |
| `get()`   | Method   | Reads the current store                                  | Store or `null`              | Public instance API  |
| `bind()`  | Method   | Creates a context-entering callback wrapper              | Function                     | Public instance API  |
| `storage` | Property | Underlying `AsyncLocalStorage`                           | `AsyncLocalStorage` instance | Visible but unstable |

`storage` is directly assigned and runtime-visible, but the module does not define a supported replacement or direct-mutation contract for it.

Do not rely on direct reassignment such as:

```js
context.storage = anotherStorage;
```

No validation or ownership transition is performed.

---

# **5. Core Mental Model**

A `RedisContext` owns one `AsyncLocalStorage`.

Each `run()` or `enter()` operation follows the same top-level transformation:

```txt
current parent store
        │
        ▼
copy own enumerable parent properties
        │
        ▼
copy own enumerable supplied-context properties
        │
        │ child values replace matching parent values
        ▼
freeze the new top-level object
        │
        ▼
store it through AsyncLocalStorage
```

## **5.1 Composition diagram**

```txt
RedisContext
│
└─ storage: AsyncLocalStorage
   │
   ├─► run(context, fn, ...args)
   │     ├─ read current parent
   │     ├─ shallow-merge parent + context
   │     ├─ freeze merged object
   │     └─ AsyncLocalStorage.run(value, fn, ...args)
   │
   ├─► enter(context)
   │     ├─ read current parent
   │     ├─ shallow-merge parent + context
   │     ├─ freeze merged object
   │     └─ AsyncLocalStorage.enterWith(value)
   │
   ├─► get()
   │     └─ current store or null
   │
   └─► bind(fn, context?)
         └─ wrapper(...args)
              └─ run(capturedContext, fn, ...args)
```

## **5.2 Context-state model**

```txt
no active store
      │
      ├─ run({ a: 1 }, fn)
      │       │
      │       ▼
      │   frozen { a: 1 }
      │       │
      │       ├─ nested run({ b: 2 }, child)
      │       │       │
      │       │       ▼
      │       │   frozen { a: 1, b: 2 }
      │       │
      │       └─ child completes
      │               │
      │               ▼
      │         frozen { a: 1 }
      │
      └─ outer callback completes
              │
              ▼
        no active store
```

Restoration and asynchronous propagation are provided by Node.js `AsyncLocalStorage`.

---

# **6. Construction**

## **6.1 Signature**

```js
new RedisContext()
```

The constructor accepts no options.

## **6.2 Constructor behavior**

```js
constructor() {
  this.storage = new AsyncLocalStorage();
}
```

Each construction allocates one independent `AsyncLocalStorage`.

```js
import {
  RedisContext,
} from 'rawnode-redis/observability';

const first = new RedisContext();
const second = new RedisContext();

console.log(first === second);                 // false
console.log(first.storage === second.storage); // false
```

## **6.3 Initial state**

Construction does not activate a context.

```js
const context = new RedisContext();

console.log(context.get()); // null
```

It does not:

* Open a Redis connection.
* Create a socket.
* Start a timer.
* Start a worker.
* Register an event listener.
* Create a metrics registry.
* Record a diagnostic event.

## **6.4 Independent instances**

Contexts stored in one instance are not visible through another.

```js
const first = new RedisContext();
const second = new RedisContext();

first.run(
  {
    requestId: 'req-42',
  },
  () => {
    console.log(first.get());
    // { requestId: 'req-42' }

    console.log(second.get());
    // null
  },
);
```

---

# **7. The Shared `redisContext` Singleton**

The module creates one shared instance during module evaluation:

```js
export const redisContext = new RedisContext();
```

That same object is the component file’s default export.

## **7.1 Named package import**

```js
import {
  redisContext,
} from 'rawnode-redis/observability';
```

## **7.2 Shared-instance behavior**

Modules that import the same evaluated `redisContext` export use the same `RedisContext` object.

```js
// request-context.js
export {
  redisContext as requestContext,
} from 'rawnode-redis/observability';
```

```js
// handler.js
import {
  requestContext,
} from './request-context.js';

requestContext.run(
  {
    requestId: 'req-42',
  },
  () => {
    console.log(requestContext.get()?.requestId);
    // 'req-42'
  },
);
```

## **7.3 Singleton versus isolated instance**

Use the singleton when multiple modules intentionally need one shared context domain.

Create a new instance when context ownership should be isolated.

```js
import {
  RedisContext,
  redisContext,
} from 'rawnode-redis/observability';

const isolated = new RedisContext();

console.log(isolated === redisContext); // false
```

## **7.4 Import-time allocation**

Importing `RedisContext.js`, directly or through the observability entrypoint, evaluates:

```js
new RedisContext()
```

for `redisContext`.

This allocates one `AsyncLocalStorage` for the shared singleton.

It does not activate a store or perform network I/O.

---

# **8. Exact Merge Algorithm**

Both `run()` and `enter()` use the same algorithm:

```js
const parent = this.storage.getStore() || null;

const value = Object.freeze({
  ...(parent || {}),
  ...(context || {}),
});
```

## **8.1 Merge order**

| Stage | Source              | Precedence                         |
| ----- | ------------------- | ---------------------------------- |
| 1     | Active parent store | Lower                              |
| 2     | Supplied context    | Higher                             |
| 3     | `Object.freeze()`   | Freezes resulting top-level object |

## **8.2 Child values replace parent values**

```js
const context = new RedisContext();

context.run(
  {
    operation: 'request',
    requestId: 'req-42',
  },
  () => {
    context.run(
      {
        operation: 'redis-read',
      },
      () => {
        console.log(context.get());
        // {
        //   operation: 'redis-read',
        //   requestId: 'req-42'
        // }
      },
    );
  },
);
```

## **8.3 `undefined` still overwrites**

The merge does not omit `undefined`, `null`, or empty-string property values.

```js
context.run(
  {
    requestId: 'req-42',
  },
  () => {
    context.run(
      {
        requestId: undefined,
      },
      () => {
        console.log(
          Object.prototype.hasOwnProperty.call(
            context.get(),
            'requestId',
          ),
        );
        // true

        console.log(context.get().requestId);
        // undefined
      },
    );
  },
);
```

There is no special deletion marker.

Supplying `undefined` replaces the parent value with `undefined`; it does not remove the property.

## **8.4 Parent and child objects are not mutated**

The merge creates a new top-level object.

```js
const parentInput = {
  requestId: 'req-42',
};

const childInput = {
  operation: 'GET',
};

context.run(parentInput, () => {
  context.run(childInput, () => {
    const current = context.get();

    console.log(current === parentInput); // false
    console.log(current === childInput);  // false
  });
});
```

## **8.5 Top-level values are copied at entry time**

After `run()` has created the merged store, changing a top-level property on the source object does not change that stored property.

```js
const source = {
  requestId: 'req-42',
};

context.run(source, () => {
  source.requestId = 'req-99';

  console.log(context.get().requestId);
  // 'req-42'
});
```

Nested references are different because the merge is shallow.

---

# **9. Accepted Context Inputs**

The source does not validate that `context` is a plain object.

The expression:

```js
context || {}
```

is spread into a new object.

For predictable behavior, supply an object containing context fields.

## **9.1 Falsy inputs**

These values contribute no child properties because they are replaced with `{}`:

```txt
undefined
null
false
0
-0
0n
NaN
""
```

Example:

```js
context.run(
  null,
  () => {
    console.log(context.get());
    // {}
  },
);
```

The resulting store is still a newly created frozen object.

## **9.2 Truthy objects**

Own enumerable properties are copied.

```js
context.run(
  {
    requestId: 'req-42',
  },
  () => {
    console.log(context.get());
  },
);
```

## **9.3 Arrays and strings**

No custom rejection exists.

JavaScript object-spread behavior applies.

An array contributes enumerable index properties:

```js
context.run(
  ['first', 'second'],
  () => {
    console.log(context.get());
    // {
    //   0: 'first',
    //   1: 'second'
    // }
  },
);
```

A non-empty string contributes enumerable character-index properties.

These input forms are source-permitted but are not a structured context model.

## **9.4 Property-copy behavior**

> ⚠️ **External JavaScript behavior**
>
> Object spread copies own enumerable string and symbol properties. It does not copy inherited or non-enumerable properties. Property getters and proxy traps may execute while values are copied.

A getter that throws causes `run()` or `enter()` to throw synchronously before the context is entered.

---

# **10. Shallow Freeze Semantics**

The merged object is passed to:

```js
Object.freeze(value)
```

## **10.1 What is frozen**

The resulting top-level object is frozen.

```js
context.run(
  {
    requestId: 'req-42',
  },
  () => {
    console.log(Object.isFrozen(context.get()));
    // true
  },
);
```

## **10.2 What is not frozen**

Nested references are not cloned or frozen.

```js
const metadata = {
  stage: 'start',
};

context.run(
  {
    requestId: 'req-42',
    metadata,
  },
  () => {
    const current = context.get();

    console.log(Object.isFrozen(current));          // true
    console.log(Object.isFrozen(current.metadata)); // false

    metadata.stage = 'complete';

    console.log(current.metadata.stage);
    // 'complete'
  },
);
```

The same rule applies to nested:

```txt
objects
arrays
maps
sets
buffers
class instances
functions
```

## **10.3 Reference identity**

Nested values are retained by reference.

```js
const details = {
  region: 'us-east',
};

context.run(
  {
    details,
  },
  () => {
    console.log(context.get().details === details);
    // true
  },
);
```

## **10.4 No deep-immutability guarantee**

`Object.freeze()` does not make the full context graph immutable.

Use the context as a shallow, stable metadata envelope—not as a deep immutable state store.

---

# **11. `run(context, fn, ...args)`**

## **11.1 Signature**

```js
run(context, fn, ...args)
```

## **11.2 Purpose**

Creates a new merged, frozen context and runs `fn` inside it.

The implementation:

1. Validates `fn`.
2. Reads the current store.
3. Shallow-merges parent and supplied context.
4. Freezes the new top-level object.
5. Delegates to `AsyncLocalStorage.run()`.
6. Forwards all additional arguments.

## **11.3 Parameters**

| Parameter |              Required | Meaning                                                 |
| --------- | --------------------: | ------------------------------------------------------- |
| `context` | Required positionally | Context contribution; falsy values contribute no fields |
| `fn`      |                   Yes | Callback to execute                                     |
| `...args` |                    No | Positional arguments forwarded to `fn`                  |

There is no `run(fn)` overload.

This is invalid:

```js
context.run(() => {
  // ...
});
```

In that call, the function occupies the `context` position and `fn` is `undefined`, causing the module’s custom `TypeError`.

## **11.4 Return value**

`run()` returns the callback’s result directly.

| Callback behavior          | `run()` behavior         |
| -------------------------- | ------------------------ |
| Returns a value            | Returns the same value   |
| Returns `undefined`        | Returns `undefined`      |
| Returns a Promise          | Returns that Promise     |
| Throws synchronously       | Same error propagates    |
| Returns a rejected Promise | Returned Promise rejects |

## **11.5 Synchronous example**

```js
import {
  RedisContext,
} from 'rawnode-redis/observability';

const context = new RedisContext();

const result = context.run(
  {
    operation: 'cache-read',
  },
  () => {
    return {
      active: context.get(),
    };
  },
);

console.log(result);
// {
//   active: {
//     operation: 'cache-read'
//   }
// }
```

## **11.6 Async example**

```js
const result = await context.run(
  {
    requestId: 'req-42',
  },
  async () => {
    await Promise.resolve();

    return {
      requestId: context.get()?.requestId,
    };
  },
);

console.log(result);
// {
//   requestId: 'req-42'
// }
```

> ⚠️ **External Node.js behavior**
>
> Propagation through Promise continuations and other asynchronous resources is provided by `AsyncLocalStorage`.

## **11.7 Additional callback arguments**

`run()` forwards `...args` to `fn`.

```js
const result = context.run(
  {
    operation: 'lookup',
  },
  (key, fallback) => {
    return {
      key,
      fallback,
      context: context.get(),
    };
  },
  'session:42',
  null,
);

console.log(result);
// {
//   key: 'session:42',
//   fallback: null,
//   context: {
//     operation: 'lookup'
//   }
// }
```

The context is not automatically passed as a callback argument.

Read it through:

```js
context.get()
```

## **11.8 Nested runs**

Each nested call creates another new frozen object.

```js
context.run(
  {
    requestId: 'req-42',
    tenantId: 'tenant-a',
  },
  () => {
    const outer = context.get();

    context.run(
      {
        operation: 'GET',
      },
      () => {
        const inner = context.get();

        console.log(inner);
        // {
        //   requestId: 'req-42',
        //   tenantId: 'tenant-a',
        //   operation: 'GET'
        // }

        console.log(inner === outer);
        // false
      },
    );

    console.log(context.get() === outer);
    // true
  },
);
```

> ⚠️ **External Node.js behavior**
>
> Restoring the outer store after the nested `run()` callback is handled by `AsyncLocalStorage.run()`.

## **11.9 Side effects**

`run()`:

* Allocates a new top-level object.
* Copies parent and supplied enumerable properties.
* Freezes the new object.
* Temporarily establishes it as the active store for the callback.
* Does not mutate parent or supplied context objects.
* Does not emit an event.
* Does not write metrics or flight records.

## **11.10 Error behavior**

If `fn` is not a function, `run()` synchronously throws:

```txt
TypeError: RedisContext.run(context, fn) requires a function.
```

The module does not catch:

* Exceptions thrown by context getters.
* Exceptions thrown by object-spread proxy traps.
* Errors from `AsyncLocalStorage.run()`.
* Callback exceptions.
* Promise rejections.

---

# **12. `enter(context)`**

## **12.1 Signature**

```js
enter(context)
```

## **12.2 Purpose**

Creates a merged, frozen context and enters it through:

```js
this.storage.enterWith(value)
```

Unlike `run()`, `enter()` does not define a callback boundary.

## **12.3 Return value**

Returns the exact object supplied to `enterWith()`.

```js
const entered = context.enter({
  requestId: 'req-42',
});

console.log(entered === context.get());
// true

console.log(Object.isFrozen(entered));
// true
```

## **12.4 Merge behavior**

`enter()` uses the current store as its parent.

```js
context.enter({
  requestId: 'req-42',
});

context.enter({
  operation: 'GET',
});

console.log(context.get());
// {
//   requestId: 'req-42',
//   operation: 'GET'
// }
```

Each call creates and freezes a new top-level object.

## **12.5 Persistent scope difference**

`enter()` does not automatically restore the previous store.

```txt
run()
  establishes a callback scope
  restores the prior context after that scope

enter()
  changes the active context directly
  provides no wrapper-controlled restoration
```

> ⚠️ **External Node.js behavior**
>
> `AsyncLocalStorage.enterWith()` affects the remainder of the current synchronous execution and subsequent asynchronous work associated with that execution context. Exact propagation is governed by Node.js.

Use `run()` when a clearly bounded callback scope is available.

Use `enter()` only when changing the current execution context without a callback boundary is deliberate.

## **12.6 No custom validation**

`enter()` performs no explicit context-type validation.

Errors caused by:

* Property getters.
* Proxy traps.
* JavaScript object spread.
* `AsyncLocalStorage.enterWith()`.

propagate synchronously.

## **12.7 No automatic cleanup**

The method does not return:

* A disposer.
* A restoration callback.
* An exit function.
* A controller.

The returned value is the stored context object, not a cleanup handle.

---

# **13. `get()`**

## **13.1 Signature**

```js
get()
```

## **13.2 Return value**

Returns:

```txt
the active store
```

or:

```js
null
```

when no truthy store is active.

The implementation is:

```js
this.storage.getStore() || null;
```

## **13.3 Outside a context**

```js
const context = new RedisContext();

console.log(context.get());
// null
```

## **13.4 Inside `run()`**

```js
context.run(
  {
    requestId: 'req-42',
  },
  () => {
    console.log(context.get());
    // {
    //   requestId: 'req-42'
    // }
  },
);
```

## **13.5 Return-by-reference behavior**

`get()` does not clone the active store.

```js
context.run(
  {
    requestId: 'req-42',
  },
  () => {
    const first = context.get();
    const second = context.get();

    console.log(first === second);
    // true
  },
);
```

The returned top-level object is frozen because public `run()` and `enter()` freeze every value they store.

Nested values remain shared references.

## **13.6 No historical lookup**

`get()` returns only the store active in the current execution context.

After a bounded `run()` completes:

```js
context.run(
  {
    requestId: 'req-42',
  },
  () => {
    console.log(context.get()?.requestId);
    // 'req-42'
  },
);

console.log(context.get());
// null
```

`RedisContext` does not retain previous contexts as history.

---

# **14. `bind(fn, context = this.get())`**

## **14.1 Signature**

```js
bind(fn, context = this.get())
```

## **14.2 Purpose**

Returns a wrapper that invokes `fn` through `RedisContext.run()`.

The implementation is equivalent to:

```js
const capturedContext = context;

return (...args) => {
  return this.run(
    capturedContext || {},
    fn,
    ...args,
  );
};
```

`RedisContext.bind()` is its own wrapper implementation. It does not delegate to a Node.js `AsyncLocalStorage.bind()` method.

## **14.3 Parameters**

| Parameter         | Required | Meaning                                         |
| ----------------- | -------: | ----------------------------------------------- |
| `fn`              |      Yes | Callback to wrap                                |
| `context`         |       No | Context reference captured for later invocation |
| Default `context` |        — | Result of `this.get()` when `bind()` is called  |

## **14.4 Return value**

Returns a new function:

```js
(...args) => callbackResult
```

The returned wrapper:

* Accepts any positional arguments.
* Calls `run()`.
* Returns the callback’s result.
* Returns a Promise when the callback returns a Promise.
* Can be invoked more than once.

## **14.5 Default context is captured at bind time**

```js
let bound;

context.run(
  {
    requestId: 'req-42',
  },
  () => {
    bound = context.bind(() => {
      return context.get()?.requestId;
    });
  },
);

console.log(bound());
// 'req-42'
```

The default parameter:

```js
context = this.get()
```

is evaluated when `bind()` is called, not when the returned wrapper executes.

## **14.6 Captured context is merged with invocation context**

The captured context is supplied to `run()` when the wrapper executes.

`run()` then reads the context active at invocation time as its parent.

The effective order is:

```txt
invocation-time parent
        │
        ▼
captured bind context
        │
        ▼
captured values win matching keys
```

### Capture and invocation matrix

| Context captured by `bind()`    | Context active at invocation | Effective callback context             |
| ------------------------------- | ---------------------------- | -------------------------------------- |
| `{ requestId: "A" }`            | None                         | `{ requestId: "A" }`                   |
| `{ requestId: "A" }`            | `{ tenantId: "B" }`          | `{ tenantId: "B", requestId: "A" }`    |
| `{ requestId: "A" }`            | `{ requestId: "B" }`         | `{ requestId: "A" }`                   |
| `null`                          | `{ requestId: "B" }`         | `{ requestId: "B" }`                   |
| Explicit `{ operation: "GET" }` | `{ requestId: "B" }`         | `{ requestId: "B", operation: "GET" }` |

## **14.7 Example: merging captured and invocation contexts**

```js
let bound;

context.run(
  {
    requestId: 'captured-request',
    source: 'captured',
  },
  () => {
    bound = context.bind(() => {
      return context.get();
    });
  },
);

const result = context.run(
  {
    tenantId: 'tenant-a',
    source: 'invocation',
  },
  () => bound(),
);

console.log(result);
// {
//   tenantId: 'tenant-a',
//   requestId: 'captured-request',
//   source: 'captured'
// }
```

The captured `source` wins because it is supplied as the child context to `run()`.

## **14.8 Binding with no active context**

When `bind()` is called outside an active context, its default captured value is `null`.

The wrapper later calls:

```js
run({}, fn, ...args)
```

That empty child context does not remove an invocation-time parent.

```js
const bound = context.bind(() => {
  return context.get();
});

const result = context.run(
  {
    requestId: 'req-invocation',
  },
  () => bound(),
);

console.log(result);
// {
//   requestId: 'req-invocation'
// }
```

> **Important semantic detail**
>
> Binding while no context is active does not permanently bind the callback to “no context.” The callback still inherits the context active when it is invoked.

## **14.9 Explicit context is captured by reference**

An explicit object is not copied or frozen when `bind()` is called.

It is copied later, each time the wrapper invokes `run()`.

```js
const supplied = {
  requestId: 'req-1',
};

const bound = context.bind(
  () => context.get()?.requestId,
  supplied,
);

supplied.requestId = 'req-2';

console.log(bound());
// 'req-2'
```

Each invocation creates a new merged, frozen top-level store.

## **14.10 Captured nested references remain mutable**

When the default context comes from `get()`, its top-level object is frozen, but nested values are still shared.

```js
const details = {
  stage: 'created',
};

let bound;

context.run(
  {
    details,
  },
  () => {
    bound = context.bind(() => {
      return context.get()?.details.stage;
    });
  },
);

details.stage = 'updated';

console.log(bound());
// 'updated'
```

## **14.11 Argument forwarding**

```js
const bound = context.bind(
  (command, key) => {
    return {
      command,
      key,
      context: context.get(),
    };
  },
  {
    component: 'cache',
  },
);

console.log(bound('GET', 'session:42'));
// {
//   command: 'GET',
//   key: 'session:42',
//   context: {
//     component: 'cache'
//   }
// }
```

## **14.12 Callback receiver**

The wrapper forwards positional arguments but does not explicitly preserve the receiver used to invoke the wrapper.

There is no:

```js
fn.apply(dynamicThis, args)
```

or:

```js
thisArg
```

parameter.

Bind an object method explicitly when its receiver matters:

```js
const worker = {
  prefix: 'cache',

  handle(key) {
    return `${this.prefix}:${key}`;
  },
};

const bound = context.bind(
  worker.handle.bind(worker),
  {
    operation: 'lookup',
  },
);

console.log(bound('session:42'));
// 'cache:session:42'
```

## **14.13 Error behavior**

If `fn` is not a function, `bind()` synchronously throws:

```txt
TypeError: RedisContext.bind(fn) requires a function.
```

Errors from the wrapped callback occur when the returned wrapper is invoked.

The wrapper does not catch:

* Synchronous callback exceptions.
* Promise rejections.
* Errors from context merging.
* Errors delegated from `AsyncLocalStorage.run()`.

## **14.14 Function identity**

Every call to `bind()` creates a new wrapper function.

```js
function handler() {}

const first = context.bind(handler);
const second = context.bind(handler);

console.log(first === second);
// false
```

Retain the returned wrapper when function identity is required by an external API.

---

# **15. `run()` and `bind()` Return Semantics**

Neither method forces Promise behavior.

## **15.1 Synchronous result**

```js
const bound = context.bind(
  (value) => value * 2,
  {
    operation: 'double',
  },
);

console.log(bound(21));
// 42
```

## **15.2 Promise result**

```js
const bound = context.bind(
  async (value) => {
    await Promise.resolve();
    return value * 2;
  },
  {
    operation: 'double',
  },
);

console.log(await bound(21));
// 42
```

## **15.3 Rejection propagation**

```js
const bound = context.bind(
  async () => {
    throw new Error('operation failed');
  },
);

try {
  await bound();
} catch (error) {
  console.error(error.message);
  // 'operation failed'
}
```

`RedisContext` does not translate callback errors into RawNode Redis error types.

---

# **16. Concurrent Async Operations**

A single `RedisContext` can be used by multiple concurrent execution paths.

```js
const first = context.run(
  {
    requestId: 'req-1',
  },
  async () => {
    await Promise.resolve();

    return context.get()?.requestId;
  },
);

const second = context.run(
  {
    requestId: 'req-2',
  },
  async () => {
    await Promise.resolve();

    return context.get()?.requestId;
  },
);

console.log(await Promise.all([first, second]));
// ['req-1', 'req-2']
```

> ⚠️ **External Node.js behavior**
>
> Async-resource association, propagation, and isolation are implemented by Node.js `AsyncLocalStorage`.

`RedisContext` does not add:

* Locks.
* Queues.
* Worker synchronization.
* Cross-thread transfer.
* Cross-process messaging.

## **16.1 Shared nested references remain shared**

Async context isolation does not clone nested application objects.

```js
const shared = {
  count: 0,
};

await Promise.all([
  context.run({ shared }, async () => {
    shared.count++;
  }),

  context.run({ shared }, async () => {
    shared.count++;
  }),
]);

console.log(shared.count);
// 2
```

`Object.freeze()` protects the top-level context envelope, not the referenced mutable object.

---

# **17. `RedisContext.run()` Compared with `RedisObservability.run()`**

Both APIs use `AsyncLocalStorage`, but their semantics differ.

| Behavior                      | `RedisContext.run()`                   | `RedisObservability.run()`               |
| ----------------------------- | -------------------------------------- | ---------------------------------------- |
| Storage owner                 | `RedisContext.storage`                 | `RedisObservability.context`             |
| Storage type                  | Raw `AsyncLocalStorage` behind wrapper | Raw `AsyncLocalStorage` exposed directly |
| Parent merge                  | Yes                                    | No                                       |
| Merge type                    | Shallow object spread                  | Not applicable                           |
| Child precedence              | Yes                                    | Not applicable                           |
| New top-level object          | Yes                                    | No for truthy context                    |
| Top-level freeze              | Yes                                    | No                                       |
| Nested clone                  | No                                     | No                                       |
| Nested freeze                 | No                                     | No                                       |
| Falsy context                 | Merged as empty object                 | Replaced with empty object               |
| Additional callback arguments | Yes                                    | No facade parameter                      |
| Custom callback validation    | Yes                                    | No                                       |
| Accessor                      | `get()`                                | `current()`                              |
| Shared singleton              | `redisContext`                         | None                                     |
| Current high-level client use | Not used by `runWithContext()`         | Used by `runWithContext()`               |

## **17.1 Replacement versus merge**

`RedisObservability.run()`:

```js
this.context.run(context || {}, fn);
```

Nested calls replace the active store for the nested callback.

`RedisContext.run()`:

```js
Object.freeze({
  ...parent,
  ...context,
});
```

Nested calls inherit parent fields and override conflicts.

## **17.2 Reference behavior**

With `RedisObservability.run()`, a truthy context object is stored directly.

With `RedisContext.run()`, a new shallow copy is stored.

```txt
RedisObservability.run(source, fn)
  current() === source

RedisContext.run(source, fn)
  get() !== source
```

## **17.3 Independent storage domains**

The two APIs do not automatically share state.

```js
import {
  RedisContext,
  RedisObservability,
} from 'rawnode-redis/observability';

const mergedContext = new RedisContext();
const observability = new RedisObservability();

mergedContext.run(
  {
    requestId: 'req-42',
  },
  () => {
    console.log(mergedContext.get());
    // { requestId: 'req-42' }

    console.log(observability.current());
    // null
  },
);
```

## **17.4 Current `RawNodeRedis` integration**

The current high-level client implements:

```js
runWithContext(context, handler) {
  return this._observability.run(context, handler);
}
```

It does not delegate to `redisContext` or create a `RedisContext`.

Consequently, this client call uses raw replacement semantics:

```js
await redis.runWithContext(
  {
    requestId: 'req-42',
  },
  handler,
);
```

It does not gain `RedisContext`’s merge or top-level-freeze behavior.

Use `RedisContext` explicitly when those semantics are required.

---

# **18. Using `RedisContext` with RawNode Redis Work**

`RedisContext` does not automatically attach metadata to Redis commands, metrics, or flight records.

It can wrap application-owned Redis work:

```js
import {
  createClient,
  RedisContext,
} from 'rawnode-redis';

const redis = createClient({
  autoConnect: false,
  lazyConnect: true,
});

const applicationContext = new RedisContext();

redis.on('error', (error) => {
  console.error(error);
});

try {
  await redis.connectAsync();

  const result = await applicationContext.run(
    {
      requestId: 'req-42',
      operation: 'redis-get',
    },
    async () => {
      const active = applicationContext.get();

      console.log(active.requestId);
      // 'req-42'

      return redis.sendCommand([
        'GET',
        'session:42',
      ]);
    },
  );

  console.log(result);
  // Redis reply shape is controlled by the current client/parser configuration.
} finally {
  await redis.close();
}
```

The context remains local to application execution.

It is not:

* Added to the Redis command.
* Sent to the Redis server.
* Included in Redis keys.
* Added automatically to `RedisObservability.record()`.
* Exported as a metric label.
* Propagated to other processes.

---

# **19. Lifecycle and Resource Ownership**

## **19.1 Instance lifecycle**

```txt
new RedisContext()
      │
      ├─► allocate AsyncLocalStorage
      │
      ▼
usable immediately
      │
      ├─► run()
      ├─► enter()
      ├─► get()
      └─► bind()
```

There is no wrapper-level terminal state.

## **19.2 No lifecycle methods**

`RedisContext` defines no:

```txt
close()
destroy()
reset()
clear()
disable()
dispose()
```

The module also defines no asynchronous cleanup contract.

## **19.3 Underlying storage visibility**

`storage` exposes the underlying `AsyncLocalStorage` object.

That visibility does not establish direct lifecycle manipulation as a stable `RedisContext` API.

Calling underlying methods or replacing `storage` can bypass the wrapper’s:

* Merge behavior.
* Freeze behavior.
* Error validation.
* Future implementation boundary.

Treat `storage` as visible but unstable.

## **19.4 Singleton lifetime**

`redisContext` remains reachable while its loaded module instance remains reachable.

`RedisContext` itself does not clear active async associations or release captured callback contexts through an explicit API.

Ordinary garbage collection and async-resource lifetime are external Node.js behavior.

---

# **20. Error Contract**

`RedisContext` defines exactly two custom error messages.

| Error                                                | Origin   | Trigger                    | Behavior                |
| ---------------------------------------------------- | -------- | -------------------------- | ----------------------- |
| `RedisContext.run(context, fn) requires a function.` | `run()`  | `typeof fn !== 'function'` | Synchronous `TypeError` |
| `RedisContext.bind(fn) requires a function.`         | `bind()` | `typeof fn !== 'function'` | Synchronous `TypeError` |

## **20.1 Invalid `run()` callback**

```js
try {
  context.run(
    {
      requestId: 'req-42',
    },
    null,
  );
} catch (error) {
  console.log(error instanceof TypeError);
  // true

  console.log(error.message);
  // 'RedisContext.run(context, fn) requires a function.'
}
```

## **20.2 Invalid `bind()` callback**

```js
try {
  context.bind(null);
} catch (error) {
  console.log(error instanceof TypeError);
  // true

  console.log(error.message);
  // 'RedisContext.bind(fn) requires a function.'
}
```

## **20.3 Other synchronous failures**

The module does not catch errors from:

* Context property getters.
* Proxy operations during object spread.
* `Object.freeze()`.
* `AsyncLocalStorage.run()`.
* `AsyncLocalStorage.enterWith()`.

These are ordinary JavaScript or external Node.js failures.

## **20.4 Callback failures**

| Callback failure                        | Exposed behavior                                             |
| --------------------------------------- | ------------------------------------------------------------ |
| Synchronous throw                       | Same exception propagates from `run()` or bound wrapper      |
| Promise rejection                       | Returned Promise rejects                                     |
| Thenable rejection                      | Delegated return behavior                                    |
| RawNode Redis rejection inside callback | Same rejection propagates unless application code catches it |

## **20.5 No error events**

`RedisContext` is not an `EventEmitter`.

It emits no:

```txt
error
context
enter
exit
bind
```

events.

---

# **21. Performance Characteristics**

## **21.1 `get()`**

`get()` performs one `AsyncLocalStorage.getStore()` call and a falsy-to-`null` conversion.

It does not allocate a context copy.

## **21.2 `run()` and `enter()`**

Each call allocates one new top-level object.

Their JavaScript-level work is proportional to the number of enumerable top-level properties copied from:

```txt
parent context
supplied context
```

Each call then freezes that new object.

Nested values are not traversed, cloned, or frozen.

## **21.3 `bind()`**

Calling `bind()` allocates one closure.

Each wrapper invocation additionally performs the full `run()` path:

* Reads the invocation-time parent.
* Creates a new merged object.
* Freezes it.
* Enters it with `AsyncLocalStorage.run()`.

## **21.4 Context size**

Large numbers of top-level properties increase merge and freeze work.

Large nested objects are not traversed, but their references can extend the lifetime of larger object graphs.

## **21.5 AsyncLocalStorage cost**

The runtime cost of asynchronous propagation is primarily controlled by Node.js `AsyncLocalStorage`.

> No benchmark result is established by this subsystem. Measure instrumentation overhead, series cardinality, snapshot cost, formatter allocations, retained flight-record data, and AsyncLocalStorage impact in the deployment environment.

---

# **22. Security and Privacy**

## **22.1 No automatic redaction**

`RedisContext` stores the fields supplied by application code.

It does not detect or remove:

```txt
passwords
Redis credentials
access tokens
session secrets
authorization headers
personal information
private command payloads
```

## **22.2 Bound callbacks retain context references**

A bound function closes over its captured context reference.

```js
const sensitive = {
  token: 'do-not-store-here',
};

const bound = context.bind(
  () => context.get(),
  sensitive,
);
```

As long as `bound` remains reachable, `sensitive` can remain reachable through the closure.

## **22.3 Nested values remain mutable**

Top-level freezing does not protect nested sensitive values from mutation.

It also does not produce an immutable audit record.

## **22.4 `enter()` can associate later work with unintended context**

Because `enter()` has no callback boundary or restoration handle, an incorrectly placed call can affect later work associated with the same execution context.

Use `run()` for bounded operations whenever possible.

## **22.5 No trust boundary**

A frozen top-level object does not make its contents trusted.

Context values remain application-provided data and should not be used as authorization decisions merely because they came from `RedisContext`.

## **22.6 No external propagation**

Async context remains in process.

It is not automatically transferred through:

* Redis command arguments.
* Pub/Sub messages.
* Stream entries.
* HTTP headers.
* Worker messages.
* Process IPC.
* Network requests.

Explicit application code is required for every external propagation boundary.

---

# **23. Runtime and Compatibility**

`RedisContext.js` directly imports:

```txt
node:async_hooks
```

The current package declares:

```txt
ES modules
Node.js >= 20.0.0
```

## **23.1 Runtime assumptions**

| Requirement           | Status                              |
| --------------------- | ----------------------------------- |
| Node.js runtime       | Required                            |
| `AsyncLocalStorage`   | Required                            |
| ESM import/export     | Used by package                     |
| Redis server          | Not required for context operations |
| Browser support       | Not established                     |
| Worker-thread sharing | Not implemented                     |
| Cross-process sharing | Not implemented                     |

The module itself uses no:

```txt
node:net
node:tls
node:events
node:worker_threads
node:fs
```

---

# **24. Core Usage Patterns**

## **24.1 Request-scoped metadata**

```js
import {
  redisContext,
} from 'rawnode-redis/observability';

async function handleRequest(requestId) {
  return redisContext.run(
    {
      requestId,
      component: 'api',
    },
    async () => {
      await Promise.resolve();

      return {
        context: redisContext.get(),
      };
    },
  );
}

console.log(await handleRequest('req-42'));
// {
//   context: {
//     requestId: 'req-42',
//     component: 'api'
//   }
// }
```

## **24.2 Nested operation metadata**

```js
await redisContext.run(
  {
    requestId: 'req-42',
    tenantId: 'tenant-a',
  },
  async () => {
    await redisContext.run(
      {
        operation: 'redis-get',
      },
      async () => {
        console.log(redisContext.get());
        // {
        //   requestId: 'req-42',
        //   tenantId: 'tenant-a',
        //   operation: 'redis-get'
        // }
      },
    );
  },
);
```

## **24.3 Bound deferred callback**

```js
let onComplete;

redisContext.run(
  {
    requestId: 'req-42',
  },
  () => {
    onComplete = redisContext.bind(
      (status) => {
        return {
          status,
          requestId: redisContext.get()?.requestId,
        };
      },
    );
  },
);

console.log(onComplete('done'));
// {
//   status: 'done',
//   requestId: 'req-42'
// }
```

## **24.4 Explicit bound operation context**

```js
const processCacheResult = redisContext.bind(
  (result) => {
    return {
      result,
      context: redisContext.get(),
    };
  },
  {
    component: 'cache',
    operation: 'read-result',
  },
);

console.log(processCacheResult({ found: true }));
// {
//   result: {
//     found: true
//   },
//   context: {
//     component: 'cache',
//     operation: 'read-result'
//   }
// }
```

## **24.5 Controlled use of `enter()`**

```js
const context = new RedisContext();

const entered = context.enter({
  processRole: 'worker',
});

console.log(entered);
// {
//   processRole: 'worker'
// }

console.log(context.get() === entered);
// true
```

This call provides no restoration controller. Its scope follows `AsyncLocalStorage.enterWith()` behavior.

## **24.6 Isolated context domains**

```js
const requestContext = new RedisContext();
const auditContext = new RedisContext();

requestContext.run(
  {
    requestId: 'req-42',
  },
  () => {
    auditContext.run(
      {
        auditId: 'audit-7',
      },
      () => {
        console.log(requestContext.get());
        // { requestId: 'req-42' }

        console.log(auditContext.get());
        // { auditId: 'audit-7' }
      },
    );
  },
);
```

---

# **25. Common Semantic Traps**

| Symptom or assumption                                          | Actual behavior                                                      |
| -------------------------------------------------------------- | -------------------------------------------------------------------- |
| Nested context replaced parent fields                          | `RedisContext.run()` merges parent and child                         |
| Child cannot change a parent key                               | Child values overwrite matching parent values                        |
| `Object.freeze()` freezes all nested data                      | Only the top-level merged object is frozen                           |
| Source context object becomes frozen                           | A new merged object is frozen; the source object is not              |
| `get()` returns a copy                                         | It returns the active store reference                                |
| `bind()` reads context when invoked                            | Its default context is captured when `bind()` is called              |
| Bound context completely replaces invocation context           | Invocation parent is merged first; captured context is merged second |
| Binding outside context forces an empty context                | Invocation-time parent context still participates                    |
| `enter()` restores the prior context automatically             | The wrapper implements no restoration                                |
| `RedisContext` is used by `RawNodeRedis.runWithContext()`      | The client delegates to `RedisObservability.run()`                   |
| `redisContext` and `new RedisContext()` share storage          | Every new instance owns separate storage                             |
| Component default export is available from the package subpath | The package observability entrypoint provides named exports only     |
| A frozen context is safe for secrets                           | No redaction or trust boundary exists                                |
| Context travels with Redis commands                            | Context remains in process unless application code propagates it     |

---

# **26. Confirmed Limitations**

| Limitation                                  | Consequence                                                        |
| ------------------------------------------- | ------------------------------------------------------------------ |
| Shallow merge only                          | Nested objects are not recursively combined                        |
| Shallow freeze only                         | Nested values remain mutable                                       |
| No context schema                           | Any enumerable keys may be stored                                  |
| No context deletion operation               | Child values can overwrite but no dedicated delete marker exists   |
| Falsy context becomes empty contribution    | `null`, `false`, `0`, and `''` do not become stored values         |
| Truthy non-object values are not rejected   | JavaScript object-spread semantics apply                           |
| No history                                  | Completed contexts cannot be queried later                         |
| No snapshot method                          | `get()` exposes the current store reference                        |
| No reset/close/disable wrapper method       | Context lifecycle follows the instance and Node.js async resources |
| `enter()` has no restoration handle         | Scope must be managed through execution structure                  |
| `bind()` retains captured references        | Bound callbacks can extend context-data lifetime                   |
| Bound context merges over invocation parent | Captured fields win matching invocation fields                     |
| No receiver forwarding contract             | Bind object methods explicitly when `this` matters                 |
| No automatic Redis integration              | Context is not attached to commands or replies                     |
| No metrics or flight integration            | Call observability APIs separately                                 |
| No redaction                                | Sensitive values must be excluded by callers                       |
| No cross-process propagation                | Every process has independent context state                        |
| No worker-thread propagation                | Explicit worker-message propagation is required                    |
| No events                                   | Context changes cannot be observed through an event API            |
| No browser support                          | The implementation directly depends on `node:async_hooks`          |

---

# **27. API Summary**

```js
import {
  RedisContext,
  redisContext,
} from 'rawnode-redis/observability';

// Isolated context domain.
const isolated = new RedisContext();

const result = await isolated.run(
  {
    requestId: 'req-42',
  },
  async (command, key) => {
    const current = isolated.get();

    const bound = isolated.bind(
      () => isolated.get(),
      {
        operation: 'bound-operation',
      },
    );

    return {
      command,
      key,
      current,
      boundContext: bound(),
    };
  },
  'GET',
  'session:42',
);

console.log(result);

// Shared package instance.
redisContext.enter({
  component: 'shared-context',
});
```

The class’s operating model is:

```txt
read parent
    │
    ▼
shallow-merge supplied context
    │
    ▼
freeze new top-level object
    │
    ▼
propagate through AsyncLocalStorage
```

`RedisContext` provides explicit local context composition without deep immutability, persistence, external propagation, automatic Redis instrumentation, or lifecycle management.

Reply: “Begin Chapter 5” to continue.
