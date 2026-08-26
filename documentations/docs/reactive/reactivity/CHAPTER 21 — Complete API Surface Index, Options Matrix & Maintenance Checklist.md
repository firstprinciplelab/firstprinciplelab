# **RawNode Reactive — `resources/assets/js/reactive/libs/reactivity.js` Documentation**

## **CHAPTER 21 — Complete API Surface Index, Options Matrix & Maintenance Checklist**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **21.1 Purpose**

This chapter is the **single-module API index** for `resources/assets/js/reactive/libs/reactivity.js`.

It consolidates the full export surface into a reference you can use when:

* auditing public APIs before a release
* writing TypeScript declarations
* checking backwards compatibility
* building tests around runtime behavior
* documenting integration points for renderer/component/router layers

This chapter covers **only** exports from `reactivity.js`.

---

# **21.2 Export Categories**

The module exports a broad set of APIs, but they group naturally into nine categories:

| Category                    | APIs                                                                                                                                                                                                                       |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core primitives             | `signal`, `effect`, `computed`, `memo`                                                                                                                                                                                     |
| Scheduler/control           | `batch`, `startTransition`, `nextTick`, `createScheduler`                                                                                                                                                                  |
| Scopes/lifecycle/context    | `effectScope`, `onScopeDispose`, `onCleanup`, `createLifecycle`, `createContext`, `provide`, `useContext`, `use`                                                                                                           |
| Proxy reactivity            | `reactive`, `shallowReactive`, `readonly`, `shallowReadonly`, `markRaw`, `toRaw`, `isReactive`, `isReadonly`, `isProxy`, `isShallow`, `isShallowRef`                                                                       |
| Ref ergonomics              | `ref`, `shallowRef`, `customRef`, `triggerRef`, `toRef`, `toRefs`, `proxyRefs`, `reactiveRefs`, `shallowReactiveRefs`                                                                                                      |
| Collection ref wrappers     | `proxyMapRefs`, `proxySetRefs`, `proxyCollectionRefs`, `reactiveMapRefs`, `reactiveSetRefs`                                                                                                                                |
| Watchers                    | `watchEffect`, `watch`, `watchPostEffect`, `watchSyncEffect`                                                                                                                                                               |
| Compatibility aliases/hooks | `createSignal`, `createEffect`, `createMemo`, `isSignal`, `isRef`, `unref`, `toValue`, `useState`, `useReducer`, `useRef`, `useMemo`, `useCallback`, `useEffect`, `useLayoutEffect`, `useTransition`, `useTransitionState` |
| Dev/instrumentation         | `install`, `inspect`, `graphSnapshot`, `markDirty`, `getActiveSignalsSnapshot`, `restoreSignals`                                                                                                                           |

---

# **21.3 Full Export Index**

| Export                     | Type     | Category          | Purpose                                                               | Stability   |                |             |
| -------------------------- | -------- | ----------------- | --------------------------------------------------------------------- | ----------- | -------------- | ----------- |
| `batch`                    | function | Scheduler/control | Defers scheduling until a batch completes                             | ✅ Confirmed |                |             |
| `computed`                 | function | Core primitive    | Creates a lazy cached derived value                                   | ✅ Confirmed |                |             |
| `createContext`            | function | Context           | Creates a stack-backed context object                                 | ✅ Confirmed |                |             |
| `createEffect`             | alias    | Compatibility     | Alias of `effect`                                                     | ✅ Confirmed |                |             |
| `createLifecycle`          | function | Lifecycle         | Creates mount/unmount/error callback registry                         | ✅ Confirmed |                |             |
| `createMemo`               | alias    | Compatibility     | Alias of `memo`                                                       | ✅ Confirmed |                |             |
| `createScheduler`          | function | Scheduler/control | Legacy scheduler wrapper with `.schedule(fn)`                         | ✅ Confirmed |                |             |
| `createSignal`             | alias    | Compatibility     | Alias of `signal`                                                     | ✅ Confirmed |                |             |
| `customRef`                | function | Ref ergonomics    | Creates a custom ref using `track` / `trigger`                        | ✅ Confirmed |                |             |
| `effect`                   | function | Core primitive    | Creates a tracked side effect and returns a disposer                  | ✅ Confirmed |                |             |
| `effectScope`              | function | Scopes            | Groups reactive disposers/cleanups                                    | ✅ Confirmed |                |             |
| `getActiveSignalsSnapshot` | function | Dev/snapshot      | Reads all named signals from registry                                 | ✅ Confirmed |                |             |
| `graphSnapshot`            | function | Dev/debug         | Returns lightweight graph debug info                                  | ✅ Confirmed |                |             |
| `inspect`                  | function | Dev/debug         | Best-effort type inspection for node-like values                      | ✅ Confirmed |                |             |
| `install`                  | function | Plugins           | Installs instrumentation plugin                                       | ✅ Confirmed |                |             |
| `isProxy`                  | function | Proxy helpers     | Checks `isReactive(v)                                                 |             | isReadonly(v)` | ✅ Confirmed |
| `isReactive`               | function | Proxy helpers     | Detects reactive proxy flag                                           | ✅ Confirmed |                |             |
| `isReadonly`               | function | Proxy helpers     | Detects readonly proxy flag                                           | ✅ Confirmed |                |             |
| `isRef`                    | function | Ref helpers       | Broad ref-like detection                                              | ✅ Confirmed |                |             |
| `isShallow`                | function | Proxy/ref helpers | Detects shallow refs or shallow proxies                               | ✅ Confirmed |                |             |
| `isShallowRef`             | function | Ref helpers       | Detects shallow refs                                                  | ✅ Confirmed |                |             |
| `isSignal`                 | function | Signal helpers    | Detects callable signal shape                                         | ✅ Confirmed |                |             |
| `markDirty`                | function | Dev/debug         | Best-effort scheduler poke                                            | ✅ Confirmed |                |             |
| `markRaw`                  | function | Proxy helpers     | Marks object to skip proxying                                         | ✅ Confirmed |                |             |
| `memo`                     | function | Core primitive    | Lightweight wrapper around `computed()`                               | ✅ Confirmed |                |             |
| `nextTick`                 | function | Scheduler/control | Resolves after scheduler idle, or next microtask if idle              | ✅ Confirmed |                |             |
| `onCleanup`                | function | Cleanup           | Registers cleanup on current consumer                                 | ✅ Confirmed |                |             |
| `onScopeDispose`           | function | Scopes            | Registers cleanup on current effect scope                             | ✅ Confirmed |                |             |
| `peek`                     | function | Tracking control  | Reads callable value without dependency tracking                      | ✅ Confirmed |                |             |
| `provide`                  | function | Context           | Pushes value onto context stack                                       | ✅ Confirmed |                |             |
| `proxyCollectionRefs`      | function | Collection refs   | Routes Map/Set to ref-unwrapping wrapper                              | ✅ Confirmed |                |             |
| `proxyMapRefs`             | function | Collection refs   | Opt-in Map value ref unwrapping                                       | ✅ Confirmed |                |             |
| `proxyRefs`                | function | Ref ergonomics    | Shallow object wrapper for get-unwrapping/write-through               | ✅ Confirmed |                |             |
| `proxySetRefs`             | function | Collection refs   | Opt-in Set iteration ref unwrapping                                   | ✅ Confirmed |                |             |
| `reactive`                 | function | Proxy reactivity  | Deep reactive proxy for plain objects/arrays and instrumented Map/Set | ✅ Confirmed |                |             |
| `reactiveMapRefs`          | function | Collection refs   | `proxyMapRefs(reactive(new Map(iterable)))`                           | ✅ Confirmed |                |             |
| `reactiveRefs`             | function | Ref ergonomics    | `proxyRefs(reactive(target))`                                         | ✅ Confirmed |                |             |
| `reactiveSetRefs`          | function | Collection refs   | `proxySetRefs(reactive(new Set(iterable)))`                           | ✅ Confirmed |                |             |
| `readonly`                 | function | Proxy reactivity  | Deep readonly proxy                                                   | ✅ Confirmed |                |             |
| `ref`                      | function | Ref ergonomics    | Vue-like callable ref with object auto-reactivity                     | ✅ Confirmed |                |             |
| `restoreSignals`           | function | Dev/snapshot      | Restores named signals from object snapshot                           | ✅ Confirmed |                |             |
| `shallowReactive`          | function | Proxy reactivity  | Root-level reactive proxy                                             | ✅ Confirmed |                |             |
| `shallowReactiveRefs`      | function | Ref ergonomics    | `proxyRefs(shallowReactive(target))`                                  | ✅ Confirmed |                |             |
| `shallowReadonly`          | function | Proxy reactivity  | Root-level readonly proxy                                             | ✅ Confirmed |                |             |
| `shallowRef`               | function | Ref ergonomics    | Ref that does not deep-wrap assigned objects                          | ✅ Confirmed |                |             |
| `signal`                   | function | Core primitive    | Creates callable reactive value cell                                  | ✅ Confirmed |                |             |
| `startTransition`          | function | Scheduler/control | Runs callback while new effects default to low priority               | ✅ Confirmed |                |             |
| `toRaw`                    | function | Proxy helpers     | Returns raw target if value is a proxy                                | ✅ Confirmed |                |             |
| `toRef`                    | function | Ref ergonomics    | Creates writable computed view of `obj[key]`                          | ✅ Confirmed |                |             |
| `toRefs`                   | function | Ref ergonomics    | Converts enumerable object keys to `toRef()` refs                     | ✅ Confirmed |                |             |
| `toValue`                  | alias    | Ref helpers       | Alias of `unref`                                                      | ✅ Confirmed |                |             |
| `triggerRef`               | function | Ref helpers       | Calls `.trigger()` on ref-like value when present                     | ✅ Confirmed |                |             |
| `unref`                    | function | Ref helpers       | Unwraps ref-like values                                               | ✅ Confirmed |                |             |
| `untrack`                  | function | Tracking control  | Runs callback without dependency tracking                             | ✅ Confirmed |                |             |
| `use`                      | alias    | Context           | Alias of `useContext`                                                 | ✅ Confirmed |                |             |
| `useCallback`              | function | React-like helper | `useMemo(() => fn, deps, opts)`                                       | ✅ Confirmed |                |             |
| `useContext`               | function | Context           | Reads top context value or default                                    | ✅ Confirmed |                |             |
| `useEffect`                | function | React-like helper | Dependency-array watcher or low-priority fine-grained effect          | ✅ Confirmed |                |             |
| `useLayoutEffect`          | function | React-like helper | Sync/high effect or sync dependency-array watcher                     | ✅ Confirmed |                |             |
| `useMemo`                  | function | React-like helper | Computed wrapper that reads dependency list                           | ✅ Confirmed |                |             |
| `useReducer`               | function | React-like helper | Signal state with reducer dispatcher                                  | ✅ Confirmed |                |             |
| `useRef`                   | function | React-like helper | Non-reactive `{ current }` box                                        | ✅ Confirmed |                |             |
| `useState`                 | function | React-like helper | Signal state tuple                                                    | ✅ Confirmed |                |             |
| `useTransition`            | function | React-like helper | Pending signal + transition wrapper settled by `nextTick`             | ✅ Confirmed |                |             |
| `useTransitionState`       | function | React-like helper | `"idle" / "pending"` transition signal                                | ✅ Confirmed |                |             |
| `watch`                    | function | Watchers          | Explicit source watcher with old/new values                           | ✅ Confirmed |                |             |
| `watchEffect`              | function | Watchers          | Auto-tracked effect wrapper with cleanup argument                     | ✅ Confirmed |                |             |
| `watchPostEffect`          | function | Watchers          | `watchEffect` preset with `flush: "post"`                             | ✅ Confirmed |                |             |
| `watchSyncEffect`          | function | Watchers          | `watchEffect` preset with `flush: "sync"`                             | ✅ Confirmed |                |             |

---

# **21.4 Core Primitive Option Tables**

## **21.4.1 `signal(initial, opts?)` options**

| Option   | Type                         |                       Default | Meaning                      | Notes                                                               |
| -------- | ---------------------------- | ----------------------------: | ---------------------------- | ------------------------------------------------------------------- |
| `equals` | `(next, current) => boolean` | strict equality via `a === b` | Suppresses updates when true | Called before storing next value                                    |
| `name`   | `string`                     |                   `undefined` | Names the signal node        | If string, the getter is stored in the global named signal registry |

### Behavior notes

* `signal()` returns a callable getter.
* The getter has:

  * `.set(next)`
  * `.trigger()`
  * `.value` getter/setter
  * ref flags: `__v_isRef`, `__rn_isRef`
  * non-enumerable `._node`
* `.set(next)` accepts either:

  * direct value
  * updater function `(current) => next`
* `.trigger()` force-notifies subscribers without changing stored value.

---

## **21.4.2 `effect(fn, deps?, opts?)` options**

| Option     | Type                                    |                                                  Default | Meaning                     | Notes                                           |
| ---------- | --------------------------------------- | -------------------------------------------------------: | --------------------------- | ----------------------------------------------- |
| `name`     | `string`                                |                                              `undefined` | Debug name for effect node  | Useful for plugin logs                          |
| `priority` | `"high" \| "normal" \| "low" \| string` | `"low"` inside `startTransition()`, otherwise `"normal"` | Scheduler lane priority     | Unknown strings route to normal lane internally |
| `sync`     | `boolean`                               |                                                  `false` | Run immediately on creation | If false, effect is scheduled                   |
| `onError`  | `(err) => void`                         |                                              `undefined` | Error callback              | Used by shared error funnel                     |

### Behavior notes

* `effect()` returns a disposer function.
* The disposer has non-enumerable `._node`.
* If `fn()` returns a function, it becomes the cleanup.
* Cleanup runs before re-run and on dispose.
* Previous dependencies are unsubscribed before each re-run.
* Effects created inside an active `effectScope()` are auto-registered in that scope.

> Warning
> `sync: true` makes the initial run immediate. Subsequent updates still flow through the engine’s scheduling/invalidation path.

---

## **21.4.3 `computed(getterOrObject, deps?, opts?)` options**

| Option      | Type      |     Default | Meaning                          | Notes                                              |
| ----------- | --------- | ----------: | -------------------------------- | -------------------------------------------------- |
| `name`      | `string`  | `undefined` | Debug name for computed node     | Useful for plugin logs                             |
| `keepAlive` | `boolean` |     `false` | Keep subscribed even when unused | Prevents auto-detach when there are no subscribers |

### Accepted signatures

```js
computed(() => value)
```

```js
computed({
  get() {
    return value;
  },
  set(next) {
    // write-through behavior
  }
})
```

### Behavior notes

* Computeds are lazy.
* They cache `_value` until `_dirty === true`.
* If writable, the returned getter has `.set(v)` and writable `.value`.
* The getter has:

  * `._isComputed === true`
  * `.stop()`
  * ref flags
  * non-enumerable `._node`
* Computeds created in a scope register `.stop()` into that scope.

---

# **21.5 Scheduler & Watch Option Tables**

## **21.5.1 `watchEffect(fn, opts?)` options**

| Option    | Type                                  |     Default | Meaning                | Notes                                            |
| --------- | ------------------------------------- | ----------: | ---------------------- | ------------------------------------------------ |
| `flush`   | `"pre" \| "post" \| "sync" \| string` |     `"pre"` | Maps to priority/sync  | `"pre"` → high, `"post"` → low, otherwise normal |
| `sync`    | `boolean`                             |     `false` | Force sync initial run | Also true when `flush === "sync"`                |
| `onError` | `(err) => void`                       | `undefined` | Error callback         | Passed into underlying `effect()`                |

### Behavior notes

* `watchEffect(fn)` tracks reads inside `fn`.
* `fn` receives `onCleanup(cb)`.
* If `fn` returns a function, it is registered as cleanup.
* Returns a stop/dispose function.

---

## **21.5.2 `watch(source, cb, opts?)` options**

| Option      | Type                                  |              Default | Meaning                       | Notes                                                      |
| ----------- | ------------------------------------- | -------------------: | ----------------------------- | ---------------------------------------------------------- |
| `flush`     | `"pre" \| "post" \| "sync" \| string` |              `"pre"` | Scheduler mode                | `"post"` defers callback with `nextTick(job)`              |
| `sync`      | `boolean`                             |              `false` | Force sync initial effect run | Also true when `flush === "sync"`                          |
| `deep`      | `boolean`                             | computed from source | Enables deep traversal        | Defaults true for non-array, non-ref, non-function objects |
| `equals`    | `(a, b) => boolean`                   |          `Object.is` | Change comparator             | Array sources compare per element                          |
| `immediate` | `boolean`                             |              `false` | Run callback on initial value | Initial old value is `undefined`                           |
| `once`      | `boolean`                             |              `false` | Stop after callback runs once | Stops after `job()` executes                               |
| `onError`   | `(err) => void`                       |          `undefined` | Error callback                | Used by shared error funnel                                |

### Source behavior

| Source shape   | How it is read                          |
| -------------- | --------------------------------------- |
| `Array`        | Each item is read through `_readSource` |
| `function`     | Called directly                         |
| ref-like value | Unwrapped with `unref`                  |
| anything else  | Used as-is                              |

---

## **21.5.3 `nextTick(fn?)` behavior**

| Parameter | Type       |     Default | Meaning                                          |
| --------- | ---------- | ----------: | ------------------------------------------------ |
| `fn`      | `function` | `undefined` | Optional callback to run before Promise resolves |

### Behavior notes

* Always returns a `Promise`.
* If scheduler has no queued work and is not flushing, resolves on next microtask.
* Otherwise queues callback into `_nextTickQ`.
* `_nextTickQ` drains when the scheduler reaches idle.

---

# **21.6 Proxy & Ref Wrapper Option Tables**

## **21.6.1 `ref(value, opts?)` options**

| Option   | Type                |     Default | Meaning        | Notes                           |
| -------- | ------------------- | ----------: | -------------- | ------------------------------- |
| `equals` | `(a, b) => boolean` | `Object.is` | Equality check | Injected unless provided        |
| `name`   | `string`            | `undefined` | Signal name    | Passed to underlying `signal()` |

### Behavior notes

* Initial object values are wrapped with `reactive()`.
* Assigned object values are also wrapped with `reactive()`.
* Returns callable ref with `.value`.

---

## **21.6.2 `shallowRef(value, opts?)` options**

| Option   | Type                |     Default | Meaning                     |
| -------- | ------------------- | ----------: | --------------------------- |
| `equals` | `(a, b) => boolean` | `Object.is` | Equality check              |
| `name`   | `string`            | `undefined` | Passed to underlying signal |

### Behavior notes

* Does not deep-wrap objects.
* Decorated with shallow flags:

  * `__rn_isShallowRef`
  * `__v_isShallow`

---

## **21.6.3 `proxyMapRefs(map, opts?)` options**

| Option         | Type      | Default | Meaning                                     | Notes                                                     |
| -------------- | --------- | ------: | ------------------------------------------- | --------------------------------------------------------- |
| `shallow`      | `boolean` | `false` | Disable value unwrapping when true          | Applies to `.get()`, iteration, `.forEach()`              |
| `writeThrough` | `boolean` |  `true` | Write into existing ref on `.set(k, value)` | Only when existing value is ref-like and new value is not |

### Behavior notes

* Returns input unchanged if raw value is not a `Map`.
* Caches wrapper per passed map.
* Preserves chaining by returning wrapper from `.set()`.

---

## **21.6.4 `proxySetRefs(set, opts?)` options**

| Option    | Type      | Default | Meaning                            |
| --------- | --------- | ------: | ---------------------------------- |
| `shallow` | `boolean` | `false` | Disable value unwrapping when true |

### Behavior notes

* Returns input unchanged if raw value is not a `Set`.
* Unwraps during:

  * iteration
  * `values()`
  * `keys()`
  * `entries()`
  * `forEach()`
* Does **not** alter identity semantics for `.has()` / `.delete()`.

---

# **21.7 Lifecycle & Context Reference**

## **21.7.1 `effectScope(detached = false)`**

### Signature

```js
effectScope(detached = false)
```

### Returns

A scope object:

```js
{
  active: true,
  run(fn) {},
  stop() {},
  _record(dispose) {}
}
```

### Behavior notes

* If `detached !== true`, the new scope is owned by the current active scope.
* `scope.run(fn)` makes it the active scope while `fn` executes.
* `scope.stop()`:

  1. stops disposables in reverse order
  2. then runs scope-level cleanups in reverse order
* Effects/computeds created inside a scope auto-register disposers.

---

## **21.7.2 `createLifecycle()` returned API**

```js
const lifecycle = createLifecycle();
```

| Method           | Type            | Purpose                           |
| ---------------- | --------------- | --------------------------------- |
| `onMount(fn)`    | function        | Registers mount callback          |
| `onUnmount(fn)`  | function        | Registers unmount callback        |
| `onError(fn)`    | function        | Registers error callback          |
| `_runMount()`    | internal runner | Runs registered mount callbacks   |
| `_runUnmount()`  | internal runner | Runs registered unmount callbacks |
| `_runError(err)` | internal runner | Runs registered error callbacks   |

> Note
> `createLifecycle()` does not decide when mounting/unmounting happens. Higher-level component/runtime layers call the internal runners.

---

## **21.7.3 Context API**

```js
const ctx = createContext(defaultValue);
provide(ctx, value);
useContext(ctx);
```

| API                           | Behavior                           |
| ----------------------------- | ---------------------------------- |
| `createContext(defaultValue)` | Returns `{ _default, _stack: [] }` |
| `provide(ctx, value)`         | Pushes value onto `ctx._stack`     |
| `useContext(ctx)`             | Returns top stack value or default |
| `use`                         | Alias of `useContext`              |

> Warning
> There is no exported pop/unprovide helper. If you use context in scoped execution, pop manually in `finally`.

```js
const UserCtx = createContext(null);

function withUser(user, fn) {
  provide(UserCtx, user);
  try {
    return fn();
  } finally {
    UserCtx._stack.pop();
  }
}
```

---

# **21.8 Dev / Instrumentation Reference**

## **21.8.1 `install(plugin)` accepted shapes**

### Object plugin

```js
install({
  onSignalSet(payload) {}
});
```

### Factory plugin

```js
install((api) => ({
  onIdle(payload) {}
}));
```

### Returns

```js
() => void
```

An uninstall function.

---

## **21.8.2 Plugin hook list**

| Hook               | Payload                   |
| ------------------ | ------------------------- |
| `onSignalCreate`   | `{ node }`                |
| `onSignalSet`      | `{ node, next, forced? }` |
| `onEffectSchedule` | `{ task, lane }`          |
| `onEffectRun`      | `{ node }`                |
| `onEffectDispose`  | `{ node }`                |
| `onComputeStart`   | `{ node }`                |
| `onComputeEnd`     | `{ node }`                |
| `onIdle`           | `{ at }`                  |
| `onError`          | `err`                     |

### Important error nuance

Plugin hook errors are swallowed. If a plugin hook throws, the runtime attempts to call that plugin’s own `onError(error, { hook, payload })`.

Runtime computation errors also call the global plugin hook `onError`, but the plugin receives only the error object.

---

## **21.8.3 `inspect(nodeLike)`**

Returns a lightweight object.

| Input                   | Possible result        |
| ----------------------- | ---------------------- |
| signal function         | `{ type: "signal" }`   |
| computed function       | `{ type: "computed" }` |
| effect-node-like object | `{ type: "effect" }`   |
| unknown                 | `{}`                   |

---

## **21.8.4 `graphSnapshot()`**

Returns:

```js
{
  approx: "Signals/Computeds/Effects are weak-tracked; use plugins for deep inspection."
}
```

This is intentionally not a live graph dump.

---

## **21.8.5 `markDirty(nodeLike)`**

A best-effort debug helper.

### Behavior

* Schedules a microtask flush.
* Does not directly mutate the passed node.
* Does not guarantee recomputation unless something is already pending/dirty.

---

# **21.9 Named Signal Snapshot Reference**

## **21.9.1 Registering a named signal**

```js
const theme = signal("dark", { name: "ui.theme" });
```

If `opts.name` is a string, the signal getter is registered globally.

## **21.9.2 Snapshot**

```js
const snapshot = getActiveSignalsSnapshot();
```

Returns a plain object:

```js
{
  "ui.theme": "dark"
}
```

## **21.9.3 Restore**

```js
restoreSignals(snapshot);
```

Behavior:

* Ignores invalid/non-object snapshots.
* Iterates object entries.
* If a registered signal exists for a key and has `.set`, calls `.set(value)`.

> Warning
> Do not restore snapshots from untrusted input without validation. This mutates live reactive state.

---

# **21.10 Upgrade / Regression Checklist**

Use this checklist when changing `reactivity.js`.

## **21.10.1 Core primitive compatibility**

* [ ] `signal()` still returns callable getter.
* [ ] `signal.set(next)` still accepts value or updater function.
* [ ] `signal.trigger()` still force-notifies.
* [ ] `signal.value` getter/setter still works.
* [ ] `signal(..., { name })` still registers in named signal registry.
* [ ] `effect()` still returns disposer.
* [ ] `effect()` cleanup still runs before re-run and on dispose.
* [ ] `computed()` remains lazy.
* [ ] Writable computed signature `{ get, set }` still works.
* [ ] `memo()` remains a wrapper over `computed()`.

## **21.10.2 Scheduler compatibility**

* [ ] Lane strings still map as expected: `"high"`, `"normal"`, `"low"`.
* [ ] Queues still dedupe tasks.
* [ ] `nextTick()` still resolves after scheduler idle when work exists.
* [ ] `batch()` still defers scheduling until outermost exit.
* [ ] `startTransition()` still makes newly-created effects default to low priority.

## **21.10.3 Proxy compatibility**

* [ ] `reactive()` still proxies plain objects/arrays and Map/Set.
* [ ] Exotic objects still return unchanged unless intentionally changed.
* [ ] `markRaw()` still skips proxying.
* [ ] `toRaw()` still unwraps proxy targets without tracking.
* [ ] Reactive object properties still unwrap refs except array numeric indices.
* [ ] Ref write-through still works for object properties, except array numeric indices.
* [ ] `readonly()` writes remain no-op rather than throwing.

## **21.10.4 Watch compatibility**

* [ ] `watchEffect()` still accepts cleanup argument.
* [ ] `watch()` callback still receives `(newVal, oldVal, onInvalidate)`.
* [ ] `watch()` callback still runs inside `untrack()`.
* [ ] `watch(..., { flush: "post" })` still uses `nextTick(job)`.
* [ ] `watch(..., { once: true })` still stops after first callback.
* [ ] Deep watch still traverses arrays, objects, Maps, and Sets.

## **21.10.5 Compatibility layer**

* [ ] `ref()` still deep-wraps object values.
* [ ] `shallowRef()` still does not deep-wrap.
* [ ] `customRef()` still exposes `track` / `trigger`.
* [ ] `toRef()` still uses writable computed with `keepAlive: true`.
* [ ] `isRef({ value })` behavior is intentionally broad or explicitly migrated.
* [ ] React-like hooks still map to documented primitives.

## **21.10.6 Instrumentation**

* [ ] Plugin hook names are unchanged or migration is documented.
* [ ] Plugin errors still cannot break runtime.
* [ ] `onIdle` still fires when queues drain.
* [ ] `_node` non-enumerable debug properties still exist if devtools depend on them.

---

# **21.11 Recommended Test Matrix**

A production module like this should have tests for the following behavior groups.

## **Core graph tests**

```js
signal -> effect rerun
signal -> computed -> effect rerun
computed lazy cache
computed writable setter
effect cleanup before rerun
effect disposer unsubscribe
```

## **Scheduler tests**

```js
default async effect scheduling
sync initial effect
batch coalescing
nextTick after pending work
startTransition low-priority default
createScheduler schedule(fn)
```

## **Proxy tests**

```js
reactive object get/set/delete
nested reactive object
array index behavior
ownKeys iteration tracking
readonly write no-op
markRaw skip
toRaw unwrap
```

## **Map/Set tests**

```js
Map get/has/set/delete/clear
Map keys vs values iteration invalidation
Set add/has/delete/clear
Set identity warning in dev
proxyMapRefs get/iteration/writeThrough
proxySetRefs iteration unwrapping
```

## **Watch tests**

```js
watchEffect cleanup
watch signal source
watch function source
watch array source
watch immediate
watch once
watch deep object
watch flush post
watch callback untracked
watch onInvalidate cleanup
```

## **Compatibility tests**

```js
ref object auto-reactive
shallowRef no deep reactivity
customRef track/trigger
triggerRef force notify
toRef get/set/defaultValue
toRefs enumerable keys
useState functional init
useReducer dispatch
useEffect deps mode untracked callback
useEffect no-deps fine-grained mode
useTransition pending clears after nextTick
```

---

# **21.12 Summary**

This chapter gives you the maintenance-grade map of `reactivity.js`:

* every export grouped by purpose
* all major option objects in one place
* lifecycle/context/devtool reference
* snapshot/restore behavior
* upgrade and regression testing checklist

For implementation teams, this is the chapter to keep open while changing the module. It helps preserve the engine’s core identity:

> **callable signals, lazy computeds, scoped effects, cooperative scheduling, Vue-grade proxy semantics, and opt-in compatibility helpers — all inside one zero-dependency module.**

---

# 🎉 **CHAPTER 21 COMPLETE**

Reply: **“Begin Chapter 22”** to continue.
